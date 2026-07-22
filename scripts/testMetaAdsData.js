/**
 * Test Meta Ads lead data against sync logic
 */

// Phone normalization function (same as in googleSheetsService)
function normalizePhone(v) {
  const digits = (v || '').replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

// Email validation function
function looksLikeEmail(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || '');
}

// Phone validation function
function looksLikePhone(v) {
  const digits = (v || '').replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

// Test Khyati Desai's data
const testData = {
  rawPhone: 'p:+919867556336',
  rawEmail: 'khyatidesai@gmail.com',
  name: 'Khyati Desai'
};

console.log('=== Testing Khyati Desai Data ===\n');
console.log('Raw Phone:', testData.rawPhone);
console.log('Raw Email:', testData.rawEmail);
console.log('Name:', testData.name);

const normalizedPhone = normalizePhone(testData.rawPhone);
console.log('\nNormalized Phone:', normalizedPhone);
console.log('Phone looks valid:', looksLikePhone(testData.rawPhone));
console.log('Email looks valid:', looksLikeEmail(testData.rawEmail));

console.log('\n=== Analysis ===');
console.log('✓ Phone format: Valid (12 digits with country code)');
console.log('✓ Normalized phone: 9867556336 (10 digits)');
console.log('✓ Email format: Valid');
console.log('✓ Has both phone and email: Yes');

console.log('\n=== Potential Issue ===');
console.log('The data is in Meta Ads export format, not standard Google Sheet format.');
console.log('Column headers are different from expected (full_name, phone_number, email).');
console.log('The Google Apps Script may not be correctly mapping columns from this format.');
console.log('Phone number includes "p:" prefix which might affect detection.');
