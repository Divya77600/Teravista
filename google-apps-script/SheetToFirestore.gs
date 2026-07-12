/**
 * Terra Vista CRM — Google Sheet → Firestore auto-sync
 * ----------------------------------------------------
 * Runs on Google's servers (independent of the mobile/web app). Whenever new
 * rows are added to the leads sheet, it detects the Name / Phone / Email columns
 * (regardless of their order), de-duplicates against Firestore, round-robin
 * assigns each lead to an Executive, writes it to the `leads` collection and
 * (best effort) sends the assigned Executive an Expo push notification.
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
  SERVICE_ACCOUNT_EMAIL: 'PASTE_client_email_HERE',
  SERVICE_ACCOUNT_PRIVATE_KEY: 'PASTE_private_key_HERE', // keep the \n characters

  // Spreadsheet ID (the long code in the sheet URL between /d/ and /edit).
  // REQUIRED for a STANDALONE script (created at script.google.com). Leave ''
  // only if this script is bound inside the sheet (Extensions → Apps Script).
  SHEET_ID: '1ID8poZoICGb6qHZkBDXcDWmIZG07PZ58h2lfDFrk37o',

  // Name of the tab that holds the leads. Leave '' to use the first sheet.
  SHEET_NAME: '',

  // true if the first row is a header (column labels). If your sheet has no
  // header row, set this to false.
  HAS_HEADER: true,

  // Exact header names for the ONLY three columns we import. Match your sheet's
  // header text (case/spacing/underscores don't matter). Every other column in
  // the sheet is ignored. Leave a value '' to auto-detect that one by keyword.
  COLUMNS: {
    NAME: 'full_name',
    PHONE: 'phone_number',
    EMAIL: 'email',
  },

  // How often the time-driven trigger runs, in minutes (1 = near real-time).
  TRIGGER_MINUTES: 1,
};
/* ================================================================= */

var FS_BASE = 'https://firestore.googleapis.com/v1/projects/' +
  CONFIG.FIREBASE_PROJECT_ID + '/databases/(default)/documents';

/**
 * One-time setup: authorises the script and installs the time-driven trigger.
 * Run this from the Apps Script editor once.
 */
function setup() {
  // Remove any existing triggers for this function to avoid duplicates.
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'syncNewLeads') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('syncNewLeads')
    .timeBased()
    .everyMinutes(CONFIG.TRIGGER_MINUTES)
    .create();

  // Reset the processed-row cursor so the next run imports existing rows too.
  PropertiesService.getScriptProperties().deleteProperty('lastRow');
  Logger.log('Setup complete. Trigger installed (every %s min).', CONFIG.TRIGGER_MINUTES);

  // Do an immediate first sync.
  syncNewLeads();
}

/**
 * Main entry point — called by the trigger. Imports rows that were added since
 * the last run.
 */
function syncNewLeads() {
  // Open by ID (standalone script) or the bound spreadsheet (Extensions script).
  var ss = CONFIG.SHEET_ID
    ? SpreadsheetApp.openById(CONFIG.SHEET_ID)
    : SpreadsheetApp.getActive();
  var sheet = CONFIG.SHEET_NAME ? ss.getSheetByName(CONFIG.SHEET_NAME) : ss.getSheets()[0];
  if (!sheet) throw new Error('Sheet not found: ' + CONFIG.SHEET_NAME);

  var values = sheet.getDataRange().getValues();
  if (!values.length) return;

  var headerOffset = CONFIG.HAS_HEADER ? 1 : 0;
  var mapping = CONFIG.HAS_HEADER
    ? fillGaps(resolveHeaderMapping(values[0]), values.slice(1))
    : detectContentMapping(values);

  var props = PropertiesService.getScriptProperties();
  var lastRow = parseInt(props.getProperty('lastRow') || String(headerOffset), 10);

  var token = getAccessToken();
  var executives = fetchExecutives(token);
  var imported = 0;

  for (var i = Math.max(lastRow, headerOffset); i < values.length; i++) {
    var lead = extractLead(values[i], mapping);
    if (!lead) continue;                                   // no phone/email → skip
    if (leadExists(token, lead)) continue;                 // duplicate → skip

    var assignedTo = pickExecutiveRoundRobin(token, executives);
    createLead(token, lead, assignedTo);
    if (assignedTo) notifyExecutive(token, assignedTo, lead, executives);
    imported++;
  }

  props.setProperty('lastRow', String(values.length));
  if (imported > 0) Logger.log('Imported %s new lead(s).', imported);

  // Notify admins about new CP leads and new CP registrations.
  notifyAdminsOfNewActivity(token);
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

// Normalise a header for comparison (drop case, spaces, underscores, etc.).
function normHeader(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); }

// Resolve the Name/Phone/Email columns. Prefers exact matches against the header
// names in CONFIG.COLUMNS (so only those exact columns are imported and every
// other column is ignored), then falls back to keyword auto-detection for any
// left blank in CONFIG.COLUMNS.
function resolveHeaderMapping(header) {
  var map = { name: null, phone: null, email: null };
  var want = CONFIG.COLUMNS || {};
  var target = {
    name: normHeader(want.NAME),
    phone: normHeader(want.PHONE),
    email: normHeader(want.EMAIL),
  };
  header.forEach(function (raw, idx) {
    var h = normHeader(raw);
    if (target.email && h === target.email) map.email = idx;
    if (target.phone && h === target.phone) map.phone = idx;
    if (target.name && h === target.name) map.name = idx;
  });
  // Auto-detect anything not explicitly configured/matched.
  var kw = detectHeaderMapping(header);
  if (map.email === null) map.email = kw.email;
  if (map.phone === null) map.phone = kw.phone;
  if (map.name === null) map.name = kw.name;
  return map;
}

function detectHeaderMapping(header) {
  var map = { name: null, phone: null, email: null };
  header.forEach(function (raw, idx) {
    var h = String(raw || '').toLowerCase().replace(/[^a-z]/g, '');
    if (map.email === null && /(email|emailid|mail)/.test(h)) map.email = idx;
    else if (map.phone === null && /(phone|mobile|contact|whatsapp|cell|number|mob|tel)/.test(h)) map.phone = idx;
    else if (map.name === null && /(name|customer|client|person|fullname|lead)/.test(h)) map.name = idx;
  });
  return map;
}

function detectContentMapping(rows) {
  var map = { name: null, phone: null, email: null };
  var colCount = rows.reduce(function (m, r) { return Math.max(m, r.length); }, 0);
  var scores = [];
  for (var c = 0; c < colCount; c++) {
    var email = 0, phone = 0, text = 0, total = 0;
    for (var r = 0; r < rows.length; r++) {
      var v = rows[r][c];
      if (v === '' || v == null) continue;
      total++;
      if (looksLikeEmail(v)) email++;
      else if (looksLikePhone(v)) phone++;
      else if (/[a-zA-Z]/.test(String(v))) text++;
    }
    scores.push({ c: c, email: email, phone: phone, text: text, total: total });
  }
  var ratio = function (n, s) { return s.total ? n / s.total : 0; };
  var wd = scores.filter(function (s) { return s.total > 0; });
  var ec = wd.slice().sort(function (a, b) { return ratio(b.email, b) - ratio(a.email, a); })[0];
  if (ec && ec.email > 0) map.email = ec.c;
  var pc = wd.filter(function (s) { return s.c !== map.email; })
    .sort(function (a, b) { return ratio(b.phone, b) - ratio(a.phone, a); })[0];
  if (pc && pc.phone > 0) map.phone = pc.c;
  var nc = wd.filter(function (s) { return s.c !== map.email && s.c !== map.phone; })
    .sort(function (a, b) { return ratio(b.text, b) - ratio(a.text, a); })[0];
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
  // Normalise the key: convert any literal \n to real newlines, drop CRs, trim.
  var key = String(CONFIG.SERVICE_ACCOUNT_PRIVATE_KEY || '')
    .replace(/\\n/g, '\n')
    .replace(/\r/g, '')
    .trim();
  if (key.indexOf('BEGIN PRIVATE KEY') === -1 || key.indexOf('END PRIVATE KEY') === -1) {
    throw new Error('SERVICE_ACCOUNT_PRIVATE_KEY looks incomplete. Paste the whole ' +
      'value from -----BEGIN PRIVATE KEY----- through -----END PRIVATE KEY----- ' +
      '(including the \\n parts), exactly as it appears between the quotes in the JSON.');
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

// Duplicate check via the shared dedup index (leadIndex/{normalizedPhone}).
// Covers every source: main leads, other sheet imports, and CP submissions.
function leadExists(token, lead) {
  if (!lead.phone) return false;
  try {
    var res = fsFetch('get', '/leadIndex/' + encodeURIComponent(lead.phone), null, token);
    return !!(res && res.fields);
  } catch (e) {
    return false; // 404 (not found) or transient error → not a duplicate
  }
}
function fieldFilter(field, value) {
  return { fieldFilter: { field: { fieldPath: field }, op: 'EQUAL', value: fsVal(value) } };
}

function createLead(token, lead, assignedTo) {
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
  fsFetch('post', '/leads', fsFields(doc), token);

  // Register the phone in the shared dedup index (blocks duplicate CP leads).
  if (lead.phone) {
    try {
      fsFetch('patch', '/leadIndex/' + encodeURIComponent(lead.phone), fsFields({
        phone: lead.phone, name: lead.name, email: lead.email, source: 'lead', createdAt: new Date(),
      }), token);
    } catch (e) { Logger.log('leadIndex upsert skipped: ' + e.message); }
  }

  if (assignedTo) {
    // Increment the assigned executive's counter (best effort).
    try {
      var userPath = '/users/' + assignedTo;
      var user = fsFetch('get', userPath, null, token);
      var current = user.fields && user.fields.totalLeadsAssigned
        ? parseInt(user.fields.totalLeadsAssigned.integerValue, 10) : 0;
      fsFetch('patch', userPath + '?updateMask.fieldPaths=totalLeadsAssigned',
        { fields: { totalLeadsAssigned: fsVal(current + 1) } }, token);
    } catch (e) { Logger.log('count update skipped: ' + e.message); }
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
