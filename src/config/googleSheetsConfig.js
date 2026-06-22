// Google Sheets Configuration
// Replace this URL with your actual Google Sheet URL
// The Google Sheet should be published as a web app or use Google Sheets API

export const GOOGLE_SHEETS_CONFIG = {
  // Test Google Sheet URL (replace with your actual test sheet)
  TEST_SHEET_URL: 'https://docs.google.com/spreadsheets/d/1-_M4w3CmEzRAl6N54fObJJwesdsy_hK8IJTHxJcCEbE/export?format=csv&gid=0',
  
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
