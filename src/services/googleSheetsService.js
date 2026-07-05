// Google Sheets Service for syncing leads
// This service fetches leads from a Google Sheet and syncs them to Firestore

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
    console.log('Starting Google Sheets sync...');

    // Use a user-provided URL when given, otherwise fall back to the config URL.
    const sheetUrl = customUrl ? toCsvExportUrl(customUrl) : GOOGLE_SHEETS_CONFIG.getCurrentUrl();
    console.log('Fetching from URL:', sheetUrl);
    
    // Fetch data from Google Sheet (published as CSV)
    const response = await fetch(sheetUrl);
    if (!response.ok) {
      throw new Error('Failed to fetch data from Google Sheet');
    }
    
    const csvData = await response.text();
    console.log('Fetched CSV data from Google Sheet');
    
    // Parse CSV data
    const leads = parseCSVData(csvData);
    console.log('Parsed leads:', leads);
    
    return leads;
  } catch (error) {
    console.error('Error syncing from Google Sheet:', error);
    throw error;
  }
};

const parseCSVData = (csvText) => {
  // Simple CSV parser
  const lines = csvText.split('\n').filter(line => line.trim());
  if (lines.length < 2) return []; // Need at least header and one data row
  
  const headers = lines[0].split(',').map(h => h.trim().replace(/"/g, ''));
  const leads = [];
  
  for (let i = 1; i < lines.length; i++) {
    const values = lines[i].split(',').map(v => v.trim().replace(/"/g, ''));
    
    if (values.length === headers.length) {
      const lead = {};
      headers.forEach((header, index) => {
        lead[header] = values[index] || '';
      });
      
      // Map to lead structure
      leads.push({
        name: lead.name || lead.Name || `Lead ${i}`,
        email: lead.email || lead.Email || '',
        phone: lead.phone || lead.Phone || '',
        villaType: lead.villaType || lead.villa_type || lead.VillaType || '',
        budget: lead.budget || lead.Budget || '',
        source: 'Google Sheet',
        notes: lead.notes || lead.Notes || '',
        status: 'New',
        syncedFromSheet: true,
        sheetRowId: i
      });
    }
  }
  
  return leads;
};


export const checkDuplicateLead = async (existingLeads, newLead) => {
  // Check if lead already exists based on email and phone
  return existingLeads.some(lead => 
    (lead.email && lead.email === newLead.email) ||
    (lead.phone && lead.phone === newLead.phone)
  );
};

export const syncLeadsToFirestore = async (leads, existingLeads) => {
  const { createLead } = require('./firestoreService');
  
  const syncedLeads = [];
  const skippedLeads = [];
  
  for (const lead of leads) {
    const isDuplicate = await checkDuplicateLead(existingLeads, lead);
    
    if (isDuplicate) {
      console.log('Skipping duplicate lead:', lead.email || lead.phone);
      skippedLeads.push(lead);
    } else {
      try {
        const leadId = await createLead(lead);
        syncedLeads.push({ ...lead, id: leadId });
        console.log('Synced lead:', lead.name);
      } catch (error) {
        console.error('Error syncing lead:', lead.name, error);
      }
    }
  }
  
  return {
    synced: syncedLeads,
    skipped: skippedLeads,
    total: leads.length
  };
};
