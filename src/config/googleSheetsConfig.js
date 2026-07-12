// Google Sheets Configuration
//
// NOTE: This URL is only used by the OPTIONAL manual "Sync from Google Sheet"
// button, which fetches the sheet's public CSV export from the client and thus
// requires the sheet to be shared "Anyone with the link".
//
// The primary, always-on lead import is handled server-side by the Apps Script
// (google-apps-script/SheetToFirestore.gs), which reads the sheet as its owner
// and works with a PRIVATE sheet — no public sharing needed. See that folder's
// README for setup.

export const GOOGLE_SHEETS_CONFIG = {
  // Test Google Sheet URL (replace with your actual test sheet)
  TEST_SHEET_URL: 'https://docs.google.com/spreadsheets/d/1ID8poZoICGb6qHZkBDXcDWmIZG07PZ58h2lfDFrk37o/export?format=csv&gid=0',
  
  // Production Google Sheet URL (replace with your production sheet)
  PRODUCTION_SHEET_URL: 'https://docs.google.com/spreadsheets/d/YOUR_PRODUCTION_SHEET_ID/export?format=csv',
  
  // Use 'test' for testing, 'production' for live data
  ENVIRONMENT: 'test',
  
  // Get the current URL based on environment
  getCurrentUrl: function() {
    return this.ENVIRONMENT === 'production' ? this.PRODUCTION_SHEET_URL : this.TEST_SHEET_URL;
  },
  
  // Expected column names in the Google Sheet
  COLUMNS: {
    NAME: 'name',
    EMAIL: 'email', 
    PHONE: 'phone',
    VILLA_TYPE: 'villaType',
    BUDGET: 'budget',
    SOURCE: 'source',
    NOTES: 'notes'
  }
};
