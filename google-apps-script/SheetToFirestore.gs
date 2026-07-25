/**
 * Terra Vista CRM — Google Sheet → Firestore auto-sync
 * ----------------------------------------------------
 * Runs on Google's servers (independent of the mobile/web app). Whenever new
 * rows are added to any tab of the leads sheet, it detects the Name / Phone /
 * Email columns per tab (regardless of their order), de-duplicates against
 * Firestore, round-robin assigns each lead to an Executive, writes it to the
 * `leads` collection and (best effort) sends the assigned Executive an Expo
 * push notification. By default every tab is imported (see CONFIG.SHEET_NAMES /
 * CONFIG.EXCLUDE_SHEETS), so newly added tabs sync automatically.
 *
 * SETUP — see google-apps-script/README.md for the full walkthrough. In short:
 *   1. Fill in the CONFIG block below (project id + service account).
 *   2. Run `setup` once (authorise + install the trigger).
 *   3. Add a row to the sheet and watch it appear in the app.
 */

/* ============================= CONFIG ============================= */
var CONFIG = {
  // Firebase project id (Firebase console → Project settings → General).
  FIREBASE_PROJECT_ID: 'teravistacrm',

  // Service account with Firestore access (see README step 1).
  SERVICE_ACCOUNT_EMAIL: 'firebase-adminsdk-fbsvc@teravistacrm.iam.gserviceaccount.com',

  // SECURITY: the private key is NOT stored here. Put it in Script Properties
  // (Project Settings → Script Properties) under the key
  // `SERVICE_ACCOUNT_PRIVATE_KEY`, pasted exactly from -----BEGIN PRIVATE KEY-----
  // through -----END PRIVATE KEY----- (with the \n parts). Never commit the key.
  SERVICE_ACCOUNT_PRIVATE_KEY: '',

  // Spreadsheet ID (the long code in the sheet URL between /d/ and /edit).
  // REQUIRED for a STANDALONE script (created at script.google.com). Leave ''
  // only if this script is bound inside the sheet (Extensions → Apps Script).
  SHEET_ID: '1ID8poZoICGb6qHZkBDXcDWmIZG07PZ58h2lfDFrk37o',

  // OPTIONAL: additional spreadsheet files (different links) to also import from.
  // Leave empty ([]) for just SHEET_ID. Every tab of every listed workbook is
  // scanned, and tabs added later (3rd, 4th, …) are picked up AUTOMATICALLY — no
  // reconfiguration needed. Dedup is global so the same lead across files won't
  // double-import.
  //
  // To IGNORE a workbook's existing backlog (sync only rows added afterwards), also
  // add its id to BASELINE_ON_FIRST_SIGHT below.
  SHEET_IDS: [
    // '1CdD30haQEfMWtuAr31k4FDUPynz6n7Nr7jadbWkIy9g', // Sheet 2
  ],

  // Spreadsheet ids (a subset of SHEET_ID / SHEET_IDS) whose EXISTING rows should
  // be ignored. The first time the sync sees each tab (it has no crm_synced column
  // yet) it marks every current row as synced WITHOUT importing them, then syncs
  // only rows added afterwards. This applies to the tabs present today AND any tab
  // added later (3rd, 4th, …) — new tabs are baselined automatically on first sight.
  // Requires edit access; a flagged workbook without it is skipped entirely (its
  // backlog is never imported). Leave a workbook OUT to import ALL of its rows
  // (the default, e.g. the Meta Ads SHEET_ID).
  BASELINE_ON_FIRST_SIGHT: [
    // '1CdD30haQEfMWtuAr31k4FDUPynz6n7Nr7jadbWkIy9g', // Sheet 2
  ],

  // Which tabs to import from (applies to every workbook above). Leave
  // SHEET_NAMES empty ([]) to import EVERY tab (so newly added tabs like
  // Sheet2/Sheet3 sync automatically). Set to restrict, e.g. ['Sheet1', 'Sheet2'].
  SHEET_NAMES: [],

  // Tab names to always skip, even when importing all tabs (e.g. summary/config
  // tabs that don't hold leads). Case-insensitive.
  EXCLUDE_SHEETS: [],

  // true if the first row is a header (column labels). If your sheet has no
  // header row, set this to false.
  HAS_HEADER: true,

  // Exact header names for the ONLY three columns we import. Match your sheet's
  // header text (case/spacing/underscores don't matter). Every other column in
  // the sheet is ignored. Leave a value '' to auto-detect that one by keyword.
  // For Meta Ads exports, use the exact column names.
  COLUMNS: {
    NAME: 'full_name',
    PHONE: 'phone_number',
    EMAIL: 'email',
  },

  // How often the time-driven trigger runs, in minutes (1 = near real-time).
  TRIGGER_MINUTES: 1,

  // Header name of the marker column the script adds to each tab to record which
  // rows have been synced. Only rows without a value here are processed, so the
  // sync scales to any number of leads (already-synced rows are skipped in-memory,
  // with no Firestore reads). The script owns this column — don't edit it by hand.
  SYNC_MARKER_COLUMN: 'crm_synced',

  // If a run finds more than this many un-synced rows at once (initial backfill,
  // or the marker column was cleared), it loads the whole leadIndex once to dedup
  // in memory instead of one lookup per row. Below it, per-row lookups are cheaper.
  BULK_DEDUP_THRESHOLD: 200,
};
/* ================================================================= */

var FS_BASE = 'https://firestore.googleapis.com/v1/projects/' +
  CONFIG.FIREBASE_PROJECT_ID + '/databases/(default)/documents';

// Remove any existing syncNewLeads triggers.
function disableTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncNewLeads') ScriptApp.deleteTrigger(t);
  });
}

// Install a single clean syncNewLeads time trigger.
function enableTrigger() {
  disableTrigger();
  ScriptApp.newTrigger('syncNewLeads')
    .timeBased()
    .everyMinutes(CONFIG.TRIGGER_MINUTES)
    .create();
}

/**
 * One-time setup: authorises the script and installs the time-driven trigger.
 * Run this from the Apps Script editor once.
 *
 * PREREQUISITE: put the service-account private key in Project Settings →
 * Script Properties under `SERVICE_ACCOUNT_PRIVATE_KEY` (it is NOT stored in
 * code). Also enable failure notifications on the trigger (Triggers → ⋮ →
 * "Notify me immediately") so a broken sync surfaces.
 */
function setup() {
  enableTrigger();

  // Clean up obsolete row-cursor properties from the old watermark design.
  var props = PropertiesService.getScriptProperties();
  var all = props.getProperties();
  Object.keys(all).forEach(function (k) {
    if (k === 'lastRow' || k.indexOf('lastRow_') === 0) props.deleteProperty(k);
  });
  Logger.log('Setup complete. Trigger installed (every %s min).', CONFIG.TRIGGER_MINUTES);

  // Do an immediate first sync.
  syncNewLeads();
}

/**
 * Force a clean re-import of ALL sheet leads. Deletes existing sheet-synced leads
 * (and their dedup-index entries), clears the marker column on every tab, then
 * runs a normal sync so every row is imported fresh. Does NOT touch app-created
 * or Channel Partner leads. Use this to fix bad column mapping or data issues.
 */
function forceReimport() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    throw new Error('Another execution is already running. Please wait and try again.');
  }
  try {
    disableTrigger();
    Logger.log('Trigger disabled for force re-import.');

    var token = getAccessToken();
    var tabs = collectSheets();

    // Delete existing SHEET leads + their index entries (paginated). App-created
    // and Channel Partner leads are intentionally left untouched.
    var deleted = 0;
    listAllDocuments(token, 'leads').forEach(function (doc) {
      var f = doc.fields || {};
      var isSheet = (f.syncedFromSheet && f.syncedFromSheet.booleanValue === true) ||
                    (f.source && f.source.stringValue === 'Google Sheet');
      if (!isSheet) return;
      try {
        fsFetch('delete', '/' + relPath(doc.name), null, token);
        deleted++;
        var key = dedupKey({ phone: f.phone ? f.phone.stringValue : '', email: f.email ? f.email.stringValue : '' });
        if (key) {
          try { fsFetch('delete', '/leadIndex/' + encodeURIComponent(key), null, token); } catch (e) {}
        }
      } catch (e) {
        Logger.log('Delete failed for ' + doc.name + ': ' + e.message);
      }
    });
    Logger.log('Deleted ' + deleted + ' sheet lead(s).');

    // Clear the marker column on every tab so all rows are treated as un-synced.
    tabs.forEach(function (sheet) { clearMarkerColumn(sheet); });

    // Re-import fresh through the normal (idempotent, marker-writing) path.
    RUN_DEADLINE = nowMs() + RUN_BUDGET_MS;
    var executives = fetchExecutives(token);
    var imported = 0;
    tabs.forEach(function (sheet) { imported += syncOneSheet(sheet, token, executives); });
    Logger.log('Force re-import complete. Deleted: ' + deleted + ', Imported: ' + imported + '.');
  } finally {
    enableTrigger();
    Logger.log('Trigger re-enabled.');
    lock.releaseLock();
  }
}

/* --------------------- tab selection --------------------- */

// The tabs to import from, applying CONFIG.SHEET_NAMES (allowlist; empty = all
// tabs) and CONFIG.EXCLUDE_SHEETS (always skipped). Both are case-insensitive.
function selectSheets(ss) {
  var only = (CONFIG.SHEET_NAMES || []).map(function (n) { return String(n).toLowerCase().trim(); });
  var skip = (CONFIG.EXCLUDE_SHEETS || []).map(function (n) { return String(n).toLowerCase().trim(); });
  return ss.getSheets().filter(function (sheet) {
    var name = String(sheet.getName()).toLowerCase().trim();
    if (only.length && only.indexOf(name) === -1) return false;
    if (skip.indexOf(name) !== -1) return false;
    return true;
  });
}

// Stable dedup key for a lead: its normalized phone, or 'email:<addr>' when the
// lead has only an email. Matches how leads are registered in leadIndex.
function dedupKey(lead) {
  if (lead.phone) return lead.phone;
  if (lead.email) return 'email:' + String(lead.email).toLowerCase();
  return null;
}

// Firestore document id for a lead = its dedup key. A deterministic id means a
// re-import PATCHes the same doc instead of ever creating a duplicate.
function leadDocId(lead) { return encodeURIComponent(dedupKey(lead)); }

/* --------------------- spreadsheet sources --------------------- */

// Every configured spreadsheet (SHEET_ID + SHEET_IDS), de-duplicated. Falls back
// to the bound spreadsheet when no id is set.
function getConfiguredSpreadsheets() {
  var ids = [];
  if (CONFIG.SHEET_ID) ids.push(CONFIG.SHEET_ID);
  (CONFIG.SHEET_IDS || []).forEach(function (id) { if (id) ids.push(id); });
  if (!ids.length) return [SpreadsheetApp.getActive()];
  var seen = {}, out = [];
  ids.forEach(function (id) {
    if (seen[id]) return;
    seen[id] = true;
    try { out.push(SpreadsheetApp.openById(id)); }
    catch (e) { Logger.log('Cannot open spreadsheet %s: %s', id, e.message); }
  });
  return out;
}

// All lead tabs across every configured spreadsheet (after the name filters).
function collectSheets() {
  var out = [];
  getConfiguredSpreadsheets().forEach(function (ss) {
    selectSheets(ss).forEach(function (sh) { out.push(sh); });
  });
  return out;
}

/* --------------------- Firestore list helpers --------------------- */

// Every document in a collection (paginated). Used by the bulk dedup load and the
// force re-import cleanup.
function listAllDocuments(token, collection) {
  var out = [];
  var pageToken = '';
  do {
    var path = '/' + collection + '?pageSize=300' + (pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : '');
    var res = fsFetch('get', path, null, token);
    (res.documents || []).forEach(function (d) { out.push(d); });
    pageToken = res.nextPageToken || '';
  } while (pageToken);
  return out;
}

// Path relative to /documents for a full Firestore resource name.
function relPath(resourceName) {
  var m = '/documents/';
  var i = resourceName.indexOf(m);
  return i === -1 ? resourceName : resourceName.substring(i + m.length);
}

// All already-synced dedup keys (leadIndex doc ids) as a map. Bulk path only.
function loadLeadKeys(token) {
  var keys = {};
  listAllDocuments(token, 'leadIndex').forEach(function (d) {
    keys[decodeURIComponent(d.name.split('/').pop())] = true;
  });
  return keys;
}

// True if a single dedup key already exists in leadIndex (per-row path).
function leadKeyExists(token, key) {
  try {
    var res = fsFetch('get', '/leadIndex/' + encodeURIComponent(key), null, token);
    return !!(res && res.fields);
  } catch (e) {
    return false; // 404 → not present
  }
}

/* --------------------- marker column --------------------- */

// 1-based marker column on a tab, creating its header if missing. Returns 0 if
// the tab is empty OR the script lacks edit access (read-only Sheets scope /
// view-only sheet) — in which case the caller falls back to index-based dedup.
function ensureMarkerColumn(sheet) {
  if (sheet.getLastRow() === 0) return 0;
  var existing = findMarkerColumn(sheet);
  if (existing) return existing;
  if (!CONFIG.HAS_HEADER) return sheet.getLastColumn() + 1;
  try {
    var col = sheet.getLastColumn() + 1;
    sheet.getRange(1, col).setValue(CONFIG.SYNC_MARKER_COLUMN);
    return col;
  } catch (e) {
    Logger.log('No edit access to "%s" — cannot add the %s column. Falling back to ' +
      'index-based dedup (still correct, but grant edit access for scale). %s',
      sheet.getName(), CONFIG.SYNC_MARKER_COLUMN, e.message);
    return 0;
  }
}

// 1-based marker column if it exists, else 0 (no creation).
function findMarkerColumn(sheet) {
  if (!CONFIG.HAS_HEADER) return 0;
  var lastCol = sheet.getLastColumn();
  if (lastCol === 0) return 0;
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var name = String(CONFIG.SYNC_MARKER_COLUMN).toLowerCase();
  for (var c = 0; c < headers.length; c++) {
    if (String(headers[c]).toLowerCase().trim() === name) return c + 1;
  }
  return 0;
}

// Blank the marker column body on a tab (used by forceReimport).
function clearMarkerColumn(sheet) {
  var col = findMarkerColumn(sheet);
  var lastRow = sheet.getLastRow();
  if (!col || lastRow < 2) return;
  var blanks = [];
  for (var i = 0; i < lastRow - 1; i++) blanks.push(['']);
  sheet.getRange(2, col, lastRow - 1, 1).setValues(blanks);
}

// Stamp the marker column for the given 1-based row numbers (preserving other
// rows' existing values). One range write for large batches. Never throws — a
// write failure (no edit access) just means those rows are re-checked next run
// and deduped against the index, so nothing is lost or duplicated.
function writeMarkers(sheet, col, rowNums, stamp) {
  if (!col || !rowNums.length) return;
  try {
    if (rowNums.length > 50) {
      var min = Math.min.apply(null, rowNums);
      var max = Math.max.apply(null, rowNums);
      var vals = sheet.getRange(min, col, max - min + 1, 1).getValues();
      var mark = {};
      rowNums.forEach(function (r) { mark[r] = true; });
      for (var r = min; r <= max; r++) { if (mark[r]) vals[r - min][0] = stamp; }
      sheet.getRange(min, col, max - min + 1, 1).setValues(vals);
    } else {
      rowNums.forEach(function (r) { sheet.getRange(r, col).setValue(stamp); });
    }
  } catch (e) {
    Logger.log('Could not write markers on "%s": %s', sheet.getName(), e.message);
  }
}

/* --------------------- baseline (ignore existing backlog) --------------------- */

// True if this tab's workbook is flagged in CONFIG.BASELINE_ON_FIRST_SIGHT — i.e.
// its existing rows should be ignored and only rows added later synced.
function isBaselineFirstSight(sheet) {
  var ids = CONFIG.BASELINE_ON_FIRST_SIGHT || [];
  if (!ids.length) return false;
  try { return ids.indexOf(sheet.getParent().getId()) !== -1; }
  catch (e) { return false; }
}

// The spreadsheet targeted by the optional manual baselineSheet2() helper below.
var SECOND_SHEET_ID = '1CdD30haQEfMWtuAr31k4FDUPynz6n7Nr7jadbWkIy9g';

/**
 * OPTIONAL manual helper — usually NOT needed. Workbooks listed in
 * CONFIG.BASELINE_ON_FIRST_SIGHT are baselined automatically the first time the
 * sync sees each tab (today's tabs AND any tab added later), so onboarding needs
 * no manual step. Use this only to (re)baseline a spreadsheet's existing rows on
 * demand, e.g. after clearing the marker column. Stamps every existing data row on
 * every tab WITHOUT importing anything. Idempotent: only stamps rows whose marker
 * cell is still empty.
 *
 * REQUIRES edit access to the spreadsheet (the marker is written into the sheet).
 * If access is missing it logs a ⚠️ and stamps nothing. Never touches Firestore or
 * any other spreadsheet.
 */
function baselineExistingRows(spreadsheetId) {
  var ss;
  try { ss = SpreadsheetApp.openById(spreadsheetId); }
  catch (e) { throw new Error('Cannot open spreadsheet ' + spreadsheetId + ' (grant the script edit access): ' + e.message); }

  var stamp = 'baseline ' + new Date().toISOString();
  var tabs = selectSheets(ss);
  if (!tabs.length) { Logger.log('No matching tabs in %s.', spreadsheetId); return; }

  tabs.forEach(function (sheet) {
    var lastRow = sheet.getLastRow();
    var col = ensureMarkerColumn(sheet); // creates the crm_synced header; 0 if no edit access / empty tab
    if (!col) {
      Logger.log('⚠️ "%s": no edit access or empty tab — nothing baselined. Grant Editor access before enabling SHEET_IDS.', sheet.getName());
      return;
    }
    if (lastRow < 2) { Logger.log('"%s": no data rows to baseline.', sheet.getName()); return; }

    // Only stamp rows whose marker cell is currently empty, so a prior baseline /
    // real sync is never disturbed.
    var existing = sheet.getRange(2, col, lastRow - 1, 1).getValues();
    var rowNums = [];
    for (var i = 0; i < existing.length; i++) {
      if (String(existing[i][0]).trim() === '') rowNums.push(i + 2);
    }
    if (!rowNums.length) { Logger.log('"%s": all rows already marked — nothing to do.', sheet.getName()); return; }
    writeMarkers(sheet, col, rowNums, stamp);
    Logger.log('✅ "%s": baselined %s existing row(s) as already-synced.', sheet.getName(), rowNums.length);
  });
  Logger.log('Baseline complete for %s. You may now enable it in CONFIG.SHEET_IDS and Save.', spreadsheetId);
}

// Optional convenience wrapper: manually (re)baseline the second spreadsheet.
function baselineSheet2() {
  baselineExistingRows(SECOND_SHEET_ID);
}

/* --------------------- sync --------------------- */

var RUN_BUDGET_MS = 5 * 60 * 1000; // soft per-run budget (Apps Script hard cap ~6 min)
var RUN_DEADLINE = 0;
function nowMs() { return new Date().getTime(); }

/**
 * Main entry point — called by the trigger. Scans every tab of every configured
 * workbook and imports each row not yet marked as synced.
 *
 * Reliability: a row is imported iff its marker cell is empty, so every un-synced
 * row is examined on every run — there is no position watermark to overshoot.
 * Creation is idempotent (doc id = dedup key), so retries/overlaps never
 * duplicate. A script lock prevents overlapping runs; a soft time budget lets a
 * large backfill span multiple runs safely.
 */
function syncNewLeads() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(0)) { Logger.log('Another sync run is in progress; skipping this tick.'); return; }
  try {
    RUN_DEADLINE = nowMs() + RUN_BUDGET_MS;
    var tabs = collectSheets();
    if (!tabs.length) { Logger.log('No matching tabs to import.'); return; }

    var token = getAccessToken();
    var executives = fetchExecutives(token);

    var imported = 0;
    for (var s = 0; s < tabs.length; s++) imported += syncOneSheet(tabs[s], token, executives);
    if (imported > 0) Logger.log('Imported %s new lead(s) across %s tab(s).', imported, tabs.length);

    // Notify admins about new CP leads and new CP registrations.
    notifyAdminsOfNewActivity(token);
  } finally {
    lock.releaseLock();
  }
}

// Import every un-synced (unmarked) lead row from one tab, marking each processed
// row so it is skipped next time. Returns the count of newly-created leads.
function syncOneSheet(sheet, token, executives) {
  var values = sheet.getDataRange().getValues();
  if (!values.length) return 0;

  var headerOffset = CONFIG.HAS_HEADER ? 1 : 0;
  var mapping = CONFIG.HAS_HEADER
    ? fillGaps(resolveHeaderMapping(values[0]), values.slice(1))
    : detectContentMapping(values);
  if (mapping.name === null && mapping.phone === null && mapping.email === null) {
    Logger.log('Skipping tab "%s": no name/phone/email columns detected.', sheet.getName());
    return 0;
  }

  // Detect a first-ever visit to this tab (no marker column yet) BEFORE creating
  // it, so ignore-backlog workbooks can baseline instead of import.
  var hadMarker = findMarkerColumn(sheet) !== 0;
  var markerCol = ensureMarkerColumn(sheet); // 1-based (0 if empty tab / no edit access)
  var markerIdx = markerCol - 1;             // 0-based index into a row array

  // Ignore-backlog workbooks (CONFIG.BASELINE_ON_FIRST_SIGHT): the first time we
  // see a tab, stamp all current rows as synced and import NOTHING — only rows
  // added afterwards sync. This auto-covers new tabs (3rd, 4th, …) added later.
  if (isBaselineFirstSight(sheet)) {
    if (!markerCol) {
      Logger.log('⚠️ "%s": ignore-backlog workbook but no edit access — skipping so the backlog is NOT imported. Grant Editor access.', sheet.getName());
      return 0;
    }
    if (!hadMarker) {
      var baseStamp = 'baseline ' + new Date().toISOString();
      var baseRows = [];
      for (var b = headerOffset; b < values.length; b++) baseRows.push(b + 1);
      if (baseRows.length) writeMarkers(sheet, markerCol, baseRows, baseStamp);
      Logger.log('First-sight baseline on "%s": marked %s existing row(s), imported 0.', sheet.getName(), baseRows.length);
      return 0;
    }
  }

  // First pass (in-memory, no Firestore): collect un-synced candidate lead rows.
  var candidates = [];
  for (var i = headerOffset; i < values.length; i++) {
    var row = values[i];
    var marked = markerIdx >= 0 && markerIdx < row.length && String(row[markerIdx]).trim() !== '';
    if (marked) continue;
    var lead = extractLead(row, mapping);
    if (!lead) continue;                     // not a lead row (no phone/email)
    candidates.push({ rowNum: i + 1, lead: lead });
  }
  if (!candidates.length) return 0;

  // Dedup source. When markers are unavailable (no edit access) every lead row is
  // a candidate every run, so always load the index once (cheap-ish) rather than a
  // lookup per row. Otherwise use the whole-index load only for big batches.
  var bulk = markerCol === 0 || candidates.length > CONFIG.BULK_DEDUP_THRESHOLD;
  var keySet = bulk ? loadLeadKeys(token) : null;

  var seen = {};                 // dedup within this batch
  var markUpdates = [];          // 1-based rows to stamp as synced
  var stamp = new Date().toISOString();
  var imported = 0;

  for (var j = 0; j < candidates.length; j++) {
    if (nowMs() > RUN_DEADLINE) {
      Logger.log('Time budget reached on "%s"; %s row(s) continue next run.', sheet.getName(), candidates.length - j);
      break;
    }
    var cand = candidates[j];
    var key = dedupKey(cand.lead);
    if (!key || seen[key]) { markUpdates.push(cand.rowNum); continue; }
    seen[key] = true;

    var already = bulk ? !!keySet[key] : leadKeyExists(token, key);
    try {
      if (!already) { createLead(token, cand.lead, executives); imported++; }
      markUpdates.push(cand.rowNum); // mark whether newly created or pre-existing
    } catch (e) {
      // Leave the row unmarked so it retries next run; don't abort the whole tab.
      Logger.log('Import failed for %s on "%s": %s', key, sheet.getName(), e.message);
    }
  }

  writeMarkers(sheet, markerCol, markUpdates, stamp);
  if (imported > 0) Logger.log('  tab "%s": imported %s.', sheet.getName(), imported);
  return imported;
}

/* --------------------- admin notifications --------------------- */

// Poll cpLeads + channelPartners for docs created since the last run and push
// all admins. First run just records the cursor (skips the existing backlog).
function notifyAdminsOfNewActivity(token) {
  try {
    var props = PropertiesService.getScriptProperties();
    var adminTokens = getAdminTokens(token);
    if (!adminTokens.length) return;

    // New CP leads → "<company> added a lead."
    var cpLeadCursor = props.getProperty('cpLeadCursor');
    if (!cpLeadCursor) {
      props.setProperty('cpLeadCursor', new Date().toISOString());
    } else {
      var newLeads = fetchNewDocs(token, 'cpLeads', cpLeadCursor);
      var maxLead = cpLeadCursor;
      for (var i = 0; i < newLeads.length; i++) {
        var f = newLeads[i].document.fields || {};
        var company = f.channelPartnerCompany && f.channelPartnerCompany.stringValue
          ? f.channelPartnerCompany.stringValue
          : (f.channelPartnerName ? f.channelPartnerName.stringValue : 'A Channel Partner');
        sendExpoPush(adminTokens, 'New Lead', company + ' added a lead.');
        var t = f.createdAt ? f.createdAt.timestampValue : null;
        if (t && t > maxLead) maxLead = t;
      }
      props.setProperty('cpLeadCursor', maxLead);
    }

    // New CP registrations → "<name> registered as a Channel Partner."
    var cpRegCursor = props.getProperty('cpRegCursor');
    if (!cpRegCursor) {
      props.setProperty('cpRegCursor', new Date().toISOString());
    } else {
      var newCps = fetchNewDocs(token, 'channelPartners', cpRegCursor);
      var maxReg = cpRegCursor;
      for (var j = 0; j < newCps.length; j++) {
        var cf = newCps[j].document.fields || {};
        var name = cf.name ? cf.name.stringValue : 'A new partner';
        sendExpoPush(adminTokens, 'New Channel Partner', name + ' registered as a Channel Partner.');
        var t2 = cf.createdAt ? cf.createdAt.timestampValue : null;
        if (t2 && t2 > maxReg) maxReg = t2;
      }
      props.setProperty('cpRegCursor', maxReg);
    }
  } catch (e) {
    Logger.log('admin notify skipped: ' + e.message);
  }
}

// Documents in `collectionId` with createdAt > cursor (RFC3339), oldest first.
function fetchNewDocs(token, collectionId, cursorIso) {
  var q = {
    structuredQuery: {
      from: [{ collectionId: collectionId }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'createdAt' },
          op: 'GREATER_THAN',
          value: { timestampValue: cursorIso },
        },
      },
      orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'ASCENDING' }],
      limit: 50,
    },
  };
  var rows = fsFetch('post', ':runQuery', q, token);
  return rows.filter(function (r) { return r.document; });
}

function getAdminTokens(token) {
  var q = { structuredQuery: { from: [{ collectionId: 'users' }], where: fieldFilter('role', 'Admin') } };
  var rows = fsFetch('post', ':runQuery', q, token);
  var tokens = [];
  rows.forEach(function (r) {
    var f = r.document && r.document.fields;
    if (f && f.expoPushToken && f.expoPushToken.stringValue) tokens.push(f.expoPushToken.stringValue);
  });
  return tokens;
}

function sendExpoPush(tokens, title, body) {
  if (!tokens || !tokens.length) return;
  var messages = tokens.map(function (t) {
    return { to: t, sound: 'default', title: title, body: body, priority: 'high', channelId: 'default' };
  });
  try {
    UrlFetchApp.fetch('https://exp.host/--/api/v2/push/send', {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify(messages),
    });
  } catch (e) {
    Logger.log('admin push failed: ' + e.message);
  }
}

/* --------------------- column detection --------------------- */

function looksLikeEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()); }
function looksLikePhone(v) {
  var d = String(v || '').replace(/\D/g, '');
  return d.length >= 7 && d.length <= 15;
}
function normalizePhone(v) {
  var d = String(v || '').replace(/\D/g, '');
  return d.length > 10 ? d.slice(-10) : d;
}

// Normalise a header for comparison (drop case, spaces, but keep underscores for exact matching).
function normHeader(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }

// Resolve the Name/Phone/Email columns. Prefers exact matches against the header
// names in CONFIG.COLUMNS (so only those exact columns are imported and every
// other column is ignored), then falls back to keyword auto-detection for any
// left blank in CONFIG.COLUMNS.
function resolveHeaderMapping(header) {
  var map = { name: null, phone: null, email: null };
  var want = CONFIG.COLUMNS || {};
  
  Logger.log('CONFIG.COLUMNS: ' + JSON.stringify(want));
  Logger.log('Raw headers: ' + JSON.stringify(header));
  
  // First try exact case-insensitive match (preserving underscores)
  header.forEach(function (raw, idx) {
    var h = String(raw || '').toLowerCase().replace(/\s+/g, '');
    if (want.NAME && h === want.NAME.toLowerCase().replace(/\s+/g, '')) {
      map.name = idx;
      Logger.log('Exact match for NAME: "' + raw + '" -> idx ' + idx);
    }
    if (want.PHONE && h === want.PHONE.toLowerCase().replace(/\s+/g, '')) {
      map.phone = idx;
      Logger.log('Exact match for PHONE: "' + raw + '" -> idx ' + idx);
    }
    if (want.EMAIL && h === want.EMAIL.toLowerCase().replace(/\s+/g, '')) {
      map.email = idx;
      Logger.log('Exact match for EMAIL: "' + raw + '" -> idx ' + idx);
    }
  });
  
  // Auto-detect anything not explicitly configured/matched.
  var kw = detectHeaderMapping(header);
  if (map.email === null) {
    map.email = kw.email;
    Logger.log('Auto-detected EMAIL at idx: ' + kw.email);
  }
  if (map.phone === null) {
    map.phone = kw.phone;
    Logger.log('Auto-detected PHONE at idx: ' + kw.phone);
  }
  if (map.name === null) {
    map.name = kw.name;
    Logger.log('Auto-detected NAME at idx: ' + kw.name);
  }
  
  Logger.log('Final mapping: ' + JSON.stringify(map));
  return map;
}

function detectHeaderMapping(header) {
  var map = { name: null, phone: null, email: null };
  header.forEach(function (raw, idx) {
    var h = String(raw || '').toLowerCase().replace(/\s+/g, ''); // Keep underscores for exact matching
    // Prioritize exact Meta Ads column names (with underscores) - these are the actual column names
    if (map.name === null && h === 'full_name') map.name = idx;
    else if (map.phone === null && h === 'phone_number') map.phone = idx;
    else if (map.email === null && h === 'email') map.email = idx;
    // Fallback to normalized keyword matching (remove underscores for pattern matching)
    else {
      var hNorm = h.replace(/_/g, '');
      if (map.email === null && /(email|emailid|mail|e-mail)/.test(hNorm)) map.email = idx;
      else if (map.phone === null && /(phone|mobile|contact|whatsapp|cell|number|mob|tel|p:)/.test(hNorm)) map.phone = idx;
      else if (map.name === null && /(name|customer|client|person|fullname|lead|first_name|last_name)/.test(hNorm)) {
        // Skip generic words and Meta-specific columns that aren't actual name columns
        // Specifically blacklist ad_name, ad_id, adset_name, etc.
        if (!/^(video|image|text|link|url|type|status|campaign|ad|creative|form|field|value|data|info|detail|description|note|comment|message|content|body|subject|title|heading|label|tag|category|group|class|type|kind|sort|order|rank|score|rating|count|number|amount|price|cost|value|date|time|period|duration|frequency|interval|range|limit|quota|budget|spend|cost|revenue|profit|margin|rate|ratio|percent|percentage|growth|change|difference|variance|deviation|average|mean|median|mode|sum|total|count|min|max|range|std|stddev|variance|skew|kurtosis|correlation|covariance|regression|trend|forecast|projection|prediction|estimate|target|goal|objective|metric|kpi|indicator|measure|dimension|attribute|property|characteristic|feature|aspect|element|component|part|segment|section|portion|piece|unit|item|entity|object|thing|instance|example|sample|case|scenario|situation|context|environment|setting|condition|state|status|phase|stage|step|level|degree|extent|scope|scale|size|volume|capacity|quantity|amount|number|count|total|sum|aggregate|combined|overall|total|net|gross|final|last|first|beginning|start|end|finish|complete|done|ready|pending|active|inactive|disabled|enabled|on|off|true|false|yes|no|ok|error|fail|success|warning|info|debug|trace|log|audit|record|history|event|action|activity|operation|process|workflow|task|job|function|method|procedure|routine|algorithm|logic|rule|policy|standard|guideline|requirement|specification|document|file|report|dashboard|chart|graph|table|list|array|collection|set|group|cluster|batch|bundle|package|archive|folder|directory|path|route|url|link|reference|pointer|handle|identifier|key|id|code|token|secret|password|credential|certificate|key|signature|hash|checksum|digest|fingerprint|uuid|guid|oid|sid|pid|tid|uid|aid|bid|cid|did|eid|fid|gid|hid|iid|jid|kid|lid|mid|nid|oid|pid|qid|rid|sid|tid|uid|vid|wid|xid|yid|zid|adname|adid|adsetname|adsetid|campaignname|campaignid|formname|formid|createdtime|isorganic|platform|areyou|whatis|whenare|wouldyou|rm|feedback|leadstatus|zipcode|city|id)$/.test(hNorm)) {
          map.name = idx;
        }
      }
    }
  });
  return map;
}

function detectContentMapping(rows) {
  var map = { name: null, phone: null, email: null };
  var colCount = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
  var scores = [];
  for (var c = 0; c < colCount; c++) {
    var email = 0, phone = 0, text = 0, total = 0;
    var genericWords = 0;
    for (var r = 0; r < rows.length; r++) {
      var v = rows[r][c];
      if (v === '' || v == null) continue;
      total++;
      var vStr = String(v).toLowerCase();
      if (looksLikeEmail(v)) email++;
      else if (looksLikePhone(v)) phone++;
      else if (/[a-zA-Z]/.test(vStr)) {
        // Check for generic words that shouldn't be names
        if (/^(video|image|text|link|url|type|status|campaign|ad|creative|form|field|value|data|info|detail|description|note|comment|message|content|body|subject|title|heading|label|tag|category|group|class|kind|sort|order|rank|score|rating|count|number|amount|price|cost|date|time|period|duration|frequency|interval|range|limit|quota|budget|spend|revenue|profit|margin|rate|ratio|percent|percentage|growth|change|difference|variance|deviation|average|mean|median|mode|sum|total|min|max|range|std|stddev|variance|skew|kurtosis|correlation|covariance|regression|trend|forecast|projection|prediction|estimate|target|goal|objective|metric|kpi|indicator|measure|dimension|attribute|property|characteristic|feature|aspect|element|component|part|segment|section|portion|piece|unit|item|entity|object|thing|instance|example|sample|case|scenario|situation|context|environment|setting|condition|state|phase|stage|step|level|degree|extent|scope|scale|size|volume|capacity|quantity|amount|true|false|yes|no|ok|error|fail|success|warning|info|debug|trace|log|audit|record|history|event|action|activity|operation|process|workflow|task|job|function|method|procedure|routine|algorithm|logic|rule|policy|standard|guideline|requirement|specification|document|file|report|dashboard|chart|graph|table|list|array|collection|set|group|cluster|batch|bundle|package|archive|folder|directory|path|route|url|link|reference|pointer|handle|identifier|key|id|code|token|secret|password|credential|certificate|key|signature|hash|checksum|digest|fingerprint|uuid|guid|oid|sid|pid|tid|uid|aid|bid|cid|did|eid|fid|gid|hid|iid|jid|kid|lid|mid|nid|oid|pid|qid|rid|sid|tid|uid|vid|wid|xid|yid|zid)$/.test(vStr.replace(/[^a-z]/g, ''))) {
          genericWords++;
        } else {
          text++;
        }
      }
    }
    scores.push({ c: c, email: email, phone: phone, text: text, total: total, genericWords: genericWords });
  }
  var ratio = function (n, s) { return s.total ? n / s.total : 0; };
  var wd = scores.filter(function (s) { return s.total > 0; });
  var ec = wd.slice().sort(function (a, b) { return ratio(b.email, b) - ratio(a.email, a); })[0];
  if (ec && ec.email > 0) map.email = ec.c;
  var pc = wd.filter(function (s) { return s.c !== map.email; })
    .sort(function (a, b) { return ratio(b.phone, b) - ratio(a.phone, a); })[0];
  if (pc && pc.phone > 0) map.phone = pc.c;
  // For name, prefer columns with high text ratio but low generic word ratio
  var nc = wd.filter(function (s) { return s.c !== map.email && s.c !== map.phone && s.genericWords < s.text; })
    .sort(function (a, b) { 
      var aRatio = ratio(a.text, a) - (a.genericWords / a.total);
      var bRatio = ratio(b.text, b) - (b.genericWords / b.total);
      return bRatio - aRatio;
    })[0];
  if (nc && nc.text > 0) map.name = nc.c;
  return map;
}

function fillGaps(mapping, dataRows) {
  if (mapping.name !== null && mapping.phone !== null && mapping.email !== null) return mapping;
  var cm = detectContentMapping(dataRows);
  if (mapping.name === null) mapping.name = cm.name;
  if (mapping.phone === null) mapping.phone = cm.phone;
  if (mapping.email === null) mapping.email = cm.email;
  return mapping;
}

function extractLead(row, mapping) {
  var name = mapping.name != null ? String(row[mapping.name] || '').trim() : '';
  var emailRaw = mapping.email != null ? String(row[mapping.email] || '').trim() : '';
  var phone = mapping.phone != null ? normalizePhone(row[mapping.phone]) : '';
  var email = looksLikeEmail(emailRaw) ? emailRaw : '';
  if (!phone && !email) return null;
  return { name: name || 'Unknown', phone: phone, email: email };
}

/* --------------------- Firestore REST --------------------- */

function getAccessToken() {
  var header = { alg: 'RS256', typ: 'JWT' };
  var now = Math.floor(Date.now() / 1000);
  var claim = {
    iss: CONFIG.SERVICE_ACCOUNT_EMAIL,
    scope: 'https://www.googleapis.com/auth/datastore',
    aud: 'https://oauth2.googleapis.com/token',
    exp: now + 3600,
    iat: now,
  };
  var b64 = function (obj) {
    return Utilities.base64EncodeWebSafe(JSON.stringify(obj)).replace(/=+$/, '');
  };
  var toSign = b64(header) + '.' + b64(claim);
  // The private key lives in Script Properties (not in code). Fall back to CONFIG
  // only if someone hasn't migrated yet. Normalise: \n → newlines, drop CRs, trim.
  var rawKey = PropertiesService.getScriptProperties().getProperty('SERVICE_ACCOUNT_PRIVATE_KEY')
    || CONFIG.SERVICE_ACCOUNT_PRIVATE_KEY;
  var key = String(rawKey || '')
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
    .trim();
  if (key.indexOf('BEGIN PRIVATE KEY') === -1 || key.indexOf('END PRIVATE KEY') === -1) {
    throw new Error('Service account private key not configured. In the Apps Script ' +
      'editor go to Project Settings → Script Properties and add ' +
      '`SERVICE_ACCOUNT_PRIVATE_KEY` with the full key (-----BEGIN PRIVATE KEY----- ' +
      'through -----END PRIVATE KEY-----, including the \\n parts).');
  }
  var sig = Utilities.computeRsaSha256Signature(toSign, key);
  var jwt = toSign + '.' + Utilities.base64EncodeWebSafe(sig).replace(/=+$/, '');
  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/token', {
    method: 'post',
    payload: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: jwt },
    muteHttpExceptions: true,
  });
  var body = JSON.parse(res.getContentText());
  if (!body.access_token) throw new Error('Auth failed: ' + res.getContentText());
  return body.access_token;
}

function fsFetch(method, path, body, token) {
  var options = {
    method: method,
    headers: { Authorization: 'Bearer ' + token },
    contentType: 'application/json',
    muteHttpExceptions: true,
  };
  if (body) options.payload = JSON.stringify(body);
  var res = UrlFetchApp.fetch(FS_BASE + path, options);
  var text = res.getContentText();
  if (res.getResponseCode() >= 300) throw new Error(method + ' ' + path + ' -> ' + text);
  return text ? JSON.parse(text) : {};
}

// Convert a JS value into a Firestore typed value.
function fsVal(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'number') return { integerValue: String(v) };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fsVal) } };
  return { stringValue: String(v) };
}
function fsFields(obj) {
  var fields = {};
  Object.keys(obj).forEach(function (k) { fields[k] = fsVal(obj[k]); });
  return { fields: fields };
}

function fieldFilter(field, value) {
  return { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: fsVal(value) } };
}

// Register a lead's dedup key in the shared index (phone, or email-based for
// phone-less leads). Blocks duplicate re-imports and duplicate CP leads.
function registerLeadIndex(token, lead) {
  var key = dedupKey(lead);
  if (!key) return;
  try {
    fsFetch('patch', '/leadIndex/' + encodeURIComponent(key), fsFields({
      phone: lead.phone, name: lead.name, email: lead.email, source: 'lead', createdAt: new Date(),
    }), token);
  } catch (e) { Logger.log('leadIndex upsert skipped: ' + e.message); }
}

// Best-effort increment of an executive's assigned-lead counter.
function bumpExecutiveCount(token, uid) {
  try {
    var userPath = '/users/' + uid;
    var user = fsFetch('get', userPath, null, token);
    var current = user.fields && user.fields.totalLeadsAssigned
      ? parseInt(user.fields.totalLeadsAssigned.integerValue, 10) : 0;
    fsFetch('patch', userPath + '?updateMask.fieldPaths=totalLeadsAssigned',
      { fields: { totalLeadsAssigned: fsVal(current + 1) } }, token);
  } catch (e) { Logger.log('count update skipped: ' + e.message); }
}

// Create a lead idempotently: the doc id is the dedup key, so a re-import PATCHes
// the same document rather than creating a duplicate. Assigns round-robin, indexes
// it, and notifies the executive.
function createLead(token, lead, executives) {
  var assignedTo = pickExecutiveRoundRobin(token, executives);
  var doc = {
    name: lead.name,
    email: lead.email,
    phone: lead.phone,
    source: 'Google Sheet',
    status: 'New',
    syncedFromSheet: true,
    assignedTo: assignedTo || null,
    createdAt: new Date(),
    updatedAt: new Date(),
    followUpHistory: [],
  };
  fsFetch('patch', '/leads/' + leadDocId(lead), fsFields(doc), token);
  registerLeadIndex(token, lead);
  if (assignedTo) {
    notifyExecutive(token, assignedTo, lead, executives);
    bumpExecutiveCount(token, assignedTo);
  }
}

/* --------------------- round-robin + push --------------------- */

function fetchExecutives(token) {
  var q = {
    structuredQuery: {
      from: [{ collectionId: 'users' }],
      where: fieldFilter('role', 'Executive'),
    },
  };
  var rows = fsFetch('post', ':runQuery', q, token);
  return rows
    .filter(function (r) { return r.document; })
    .map(function (r) {
      var f = r.document.fields || {};
      return {
        uid: f.uid ? f.uid.stringValue : r.document.name.split('/').pop(),
        name: f.name ? f.name.stringValue : 'Executive',
        expoPushToken: f.expoPushToken ? f.expoPushToken.stringValue : '',
      };
    })
    .sort(function (a, b) { return a.uid < b.uid ? -1 : 1; }); // stable order
}

function pickExecutiveRoundRobin(token, executives) {
  if (!executives.length) return null;
  var counterPath = '/meta/leadAssignment';
  var index = 0;
  try {
    var doc = fsFetch('get', counterPath, null, token);
    index = doc.fields && doc.fields.index ? parseInt(doc.fields.index.integerValue, 10) : 0;
  } catch (e) { index = 0; }
  var chosen = executives[index % executives.length];
  fsFetch('patch', counterPath + '?updateMask.fieldPaths=index',
    { fields: { index: fsVal(index + 1) } }, token);
  return chosen.uid;
}

function notifyExecutive(token, uid, lead, executives) {
  try {
    var exec = executives.filter(function (e) { return e.uid === uid; })[0];
    if (!exec || !exec.expoPushToken) return;
    UrlFetchApp.fetch('https://exp.host/--/api/v2/push/send', {
      method: 'post',
      contentType: 'application/json',
      muteHttpExceptions: true,
      payload: JSON.stringify({
        to: exec.expoPushToken,
        sound: 'default',
        title: 'New Lead Assigned',
        body: (lead.name || 'A new lead') + ' has been assigned to you.',
        data: { screen: 'MyLeads' },
        channelId: 'default',
        priority: 'high',
      }),
    });
  } catch (e) { Logger.log('push skipped: ' + e.message); }
}
