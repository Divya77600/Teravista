// Google Sheets Service for syncing leads
// Fetches leads from a Google Sheet (published as CSV) and syncs them to
// Firestore. Only Name, Phone (Number) and Email are captured, and the columns
// are detected dynamically so sheets with different column orders all work.

import { GOOGLE_SHEETS_CONFIG } from '../config/googleSheetsConfig';

// Convert a normal Google Sheets share/edit URL into a CSV export URL.
// Leaves already-CSV/export URLs untouched.
export const toCsvExportUrl = (url) => {
  if (!url) return null;
  const trimmed = url.trim();

  if (trimmed.includes('/export') || trimmed.includes('format=csv') || trimmed.includes('output=csv')) {
    return trimmed;
  }

  const idMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (!idMatch) return trimmed; // not a recognizable sheet URL; let fetch try as-is

  const sheetId = idMatch[1];
  const gidMatch = trimmed.match(/[#&?]gid=([0-9]+)/);
  const gid = gidMatch ? gidMatch[1] : '0';

  return `https://docs.google.com/spreadsheets/d/${sheetId}/export?format=csv&gid=${gid}`;
};

export const syncLeadsFromGoogleSheet = async (customUrl) => {
  try {
    // Use a user-provided URL when given, otherwise fall back to the config URL.
    const sheetUrl = customUrl ? toCsvExportUrl(customUrl) : GOOGLE_SHEETS_CONFIG.getCurrentUrl();

    // Cache-bust so the poller sees freshly added rows (Google caches exports).
    const bustUrl = sheetUrl + (sheetUrl.includes('?') ? '&' : '?') + '_ts=' + Date.now();

    const response = await fetch(bustUrl);
    if (!response.ok) {
      throw new Error('Failed to fetch data from Google Sheet');
    }

    const csvData = await response.text();
    const leads = parseCSVData(csvData);
    console.log('Parsed leads from sheet:', leads.length);
    return leads;
  } catch (error) {
    console.error('Error syncing from Google Sheet:', error);
    throw error;
  }
};

/* ------------------------------------------------------------------ */
/* CSV parsing + dynamic column detection                              */
/* ------------------------------------------------------------------ */

// Proper CSV parser: handles quoted fields, embedded commas/newlines and
// escaped double-quotes. Returns an array of string arrays (trimmed).
const parseCsvRows = (text) => {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else if (c !== '\r') {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }

  return rows.map(r => r.map(cell => cell.trim()));
};

const looksLikeEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || '');

const looksLikePhone = (v) => {
  const digits = (v || '').replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
};

// Normalise a phone number to bare digits (last 10) for storage + de-duplication.
export const normalizePhone = (v) => {
  const digits = (v || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
};

// Detect Name/Phone/Email columns from a header row by keyword matching.
const detectHeaderMapping = (header) => {
  const map = { name: null, phone: null, email: null };
  header.forEach((raw, idx) => {
    const h = (raw || '').toLowerCase().replace(/[^a-z]/g, '');
    if (map.email === null && /(email|emailid|mail)/.test(h)) map.email = idx;
    else if (map.phone === null && /(phone|mobile|contact|whatsapp|cell|number|mob|tel)/.test(h)) map.phone = idx;
    else if (map.name === null && /(name|customer|client|person|fullname|lead)/.test(h)) map.name = idx;
  });
  return map;
};

// A row is a header if it has recognisable labels and contains no actual
// email/phone values (which would mean it's really a data row).
const isHeaderRow = (header) => {
  const m = detectHeaderMapping(header);
  const hasLabel = m.name !== null || m.phone !== null || m.email !== null;
  const hasData = header.some(c => looksLikeEmail(c) || looksLikePhone(c));
  return hasLabel && !hasData;
};

// Fallback for sheets with no/unclear header: infer columns from the data by
// scoring each column on how many of its values look like emails / phones /
// plain text (names).
const detectContentMapping = (dataRows) => {
  const map = { name: null, phone: null, email: null };
  const colCount = dataRows.reduce((max, r) => Math.max(max, r.length), 0);

  const scores = [];
  for (let c = 0; c < colCount; c++) {
    let email = 0, phone = 0, text = 0, total = 0;
    for (const r of dataRows) {
      const v = r[c];
      if (!v) continue;
      total++;
      if (looksLikeEmail(v)) email++;
      else if (looksLikePhone(v)) phone++;
      else if (/[a-zA-Z]/.test(v)) text++;
    }
    scores.push({ c, email, phone, text, total });
  }

  const ratio = (n, s) => (s.total ? n / s.total : 0);
  const withData = scores.filter(s => s.total > 0);

  const emailCol = [...withData].sort((a, b) => ratio(b.email, b) - ratio(a.email, a))[0];
  if (emailCol && emailCol.email > 0) map.email = emailCol.c;

  const phoneCol = [...withData]
    .filter(s => s.c !== map.email)
    .sort((a, b) => ratio(b.phone, b) - ratio(a.phone, a))[0];
  if (phoneCol && phoneCol.phone > 0) map.phone = phoneCol.c;

  const nameCol = [...withData]
    .filter(s => s.c !== map.email && s.c !== map.phone)
    .sort((a, b) => ratio(b.text, b) - ratio(a.text, a))[0];
  if (nameCol && nameCol.text > 0) map.name = nameCol.c;

  return map;
};

const parseCSVData = (csvText) => {
  const rows = parseCsvRows(csvText).filter(r => r.some(cell => cell !== ''));
  if (rows.length === 0) return [];

  let mapping;
  let dataRows;

  if (isHeaderRow(rows[0])) {
    mapping = detectHeaderMapping(rows[0]);
    dataRows = rows.slice(1);
    // Fill any columns the header didn't identify using content detection.
    if (mapping.name === null || mapping.phone === null || mapping.email === null) {
      const contentMap = detectContentMapping(dataRows);
      mapping.name = mapping.name ?? contentMap.name;
      mapping.phone = mapping.phone ?? contentMap.phone;
      mapping.email = mapping.email ?? contentMap.email;
    }
  } else {
    dataRows = rows;
    mapping = detectContentMapping(dataRows);
  }

  const leads = [];
  for (const r of dataRows) {
    const name = mapping.name != null ? (r[mapping.name] || '').trim() : '';
    const emailRaw = mapping.email != null ? (r[mapping.email] || '').trim() : '';
    const phone = mapping.phone != null ? normalizePhone(r[mapping.phone]) : '';
    const email = looksLikeEmail(emailRaw) ? emailRaw : '';

    // Need at least a phone or email to be a usable lead.
    if (!phone && !email) continue;

    leads.push({
      name: name || 'Unknown',
      email,
      phone,
      source: 'Google Sheet',
      status: 'New',
      syncedFromSheet: true,
    });
  }

  return leads;
};

/* ------------------------------------------------------------------ */
/* De-duplication + Firestore sync                                     */
/* ------------------------------------------------------------------ */

export const checkDuplicateLead = async (existingLeads, newLead) => {
  const newPhone = normalizePhone(newLead.phone);
  const newEmail = (newLead.email || '').toLowerCase().trim();
  return existingLeads.some(lead => {
    const ep = normalizePhone(lead.phone);
    const ee = (lead.email || '').toLowerCase().trim();
    return (newEmail && ee && ee === newEmail) || (newPhone && ep && ep === newPhone);
  });
};

export const syncLeadsToFirestore = async (leads, existingLeads) => {
  const { createLead } = require('./firestoreService');

  // Track duplicates within the sheet itself too (same number twice).
  const synced = [];
  const skipped = [];
  const seen = [...existingLeads];

  for (const lead of leads) {
    if (await checkDuplicateLead(seen, lead)) {
      skipped.push(lead);
      continue;
    }
    try {
      const leadId = await createLead(lead);
      synced.push({ ...lead, id: leadId });
      seen.push(lead);
    } catch (error) {
      console.error('Error syncing lead:', lead.name, error);
    }
  }

  return { synced, skipped, total: leads.length };
};
