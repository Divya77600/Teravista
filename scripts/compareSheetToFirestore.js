/**
 * Compare Google Sheet leads with Firestore leads to identify missing syncs
 * Usage: node compareSheetToFirestore.js
 */

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const serviceAccount = require('/Users/divyanshushukla/Downloads/teravistacrm-firebase-adminsdk-fbsvc-cf60be3427.json');

// Initialize Firebase Admin
try {
  initializeApp({
    credential: cert(serviceAccount),
    projectId: 'teravistacrm'
  });
  console.log('Firebase initialized successfully');
} catch (error) {
  console.error('Firebase initialization error:', error.message);
  process.exit(1);
}

const db = getFirestore();

// Phone normalization function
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

// Sample Google Sheet data (Meta Ads format from earlier)
const sheetLeads = [
  { name: 'Burhan K', phone: 'p:+918951576852', email: 'khairullaburhanuddin@gmail.com' },
  { name: 'Neha Wahi', phone: 'p:+917725921280', email: 'nehamodi309@gmail.com' },
  { name: 'ĤÁŘIŚĤ _ÑÁiĐỤ', phone: 'p:+918123590994', email: 'harishnaidu279@gmail.com' },
  { name: 'Apurva Amarnath', phone: 'p:+917022250140', email: 'apurvaamarnath721@gmail.com' },
  { name: 'Vinod', phone: 'p:+916366117376', email: 'thanunataraj@gmail.com' },
  { name: 'Rekha@24', phone: 'p:+919945140303', email: 'tushamotors@gmail.com' },
  { name: 'Supriya Gupta', phone: 'p:+917479099555', email: 'supriyagupta11071997@gmail.com' },
  { name: 'Rajesha RS Raju Rampura', phone: 'p:+919845638391', email: 'rajesh.rs@accuratescs.com' },
  { name: 'Sanjay Sharma', phone: 'p:+919973023637', email: 'sanjay_sharma03@yahoo.com' },
  { name: 'Khyati Desai', phone: 'p:+919867556336', email: 'khyatidesai@gmail.com' },
];

async function compareLeads() {
  console.log('\n=== Comparing Google Sheet Leads with Firestore ===\n');

  try {
    // Get all leads from Firestore
    console.log('Fetching all leads from Firestore...');
    const firestoreSnapshot = await db.collection('leads').get();
    const firestoreLeads = [];
    
    firestoreSnapshot.forEach(doc => {
      const data = doc.data();
      firestoreLeads.push({
        id: doc.id,
        name: data.name,
        phone: data.phone,
        email: data.email,
        source: data.source,
        normalizedPhone: normalizePhone(data.phone)
      });
    });

    console.log(`Found ${firestoreLeads.length} leads in Firestore\n`);

    // Compare each sheet lead
    const missingLeads = [];
    const foundLeads = [];

    for (const sheetLead of sheetLeads) {
      const normalizedPhone = normalizePhone(sheetLead.phone);
      const email = sheetLead.email.toLowerCase().trim();
      
      // Check if lead exists in Firestore by phone or email
      const found = firestoreLeads.some(firestoreLead => {
        const firestorePhone = normalizePhone(firestoreLead.phone);
        const firestoreEmail = (firestoreLead.email || '').toLowerCase().trim();
        
        return (normalizedPhone && firestorePhone && normalizedPhone === firestorePhone) ||
               (email && firestoreEmail && email === firestoreEmail);
      });

      if (found) {
        foundLeads.push(sheetLead);
      } else {
        missingLeads.push(sheetLead);
      }
    }

    console.log('=== Results ===\n');
    console.log(`Total sheet leads: ${sheetLeads.length}`);
    console.log(`Found in Firestore: ${foundLeads.length}`);
    console.log(`Missing from Firestore: ${missingLeads.length}\n`);

    if (missingLeads.length > 0) {
      console.log('=== Missing Leads ===\n');
      missingLeads.forEach((lead, index) => {
        console.log(`${index + 1}. ${lead.name}`);
        console.log(`   Phone: ${lead.phone} (normalized: ${normalizePhone(lead.phone)})`);
        console.log(`   Email: ${lead.email}`);
        console.log(`   Phone valid: ${looksLikePhone(lead.phone)}`);
        console.log(`   Email valid: ${looksLikeEmail(lead.email)}`);
        console.log('');
      });
    }

    if (foundLeads.length > 0) {
      console.log('=== Successfully Synced Leads ===\n');
      foundLeads.forEach((lead, index) => {
        console.log(`${index + 1}. ${lead.name} - ${lead.email}`);
      });
      console.log('');
    }

    // Check for potential duplicates in missing leads
    console.log('=== Checking for Duplicate Phone Numbers ===\n');
    const phoneCounts = {};
    sheetLeads.forEach(lead => {
      const normalized = normalizePhone(lead.phone);
      phoneCounts[normalized] = (phoneCounts[normalized] || 0) + 1;
    });
    
    const duplicates = Object.entries(phoneCounts).filter(([phone, count]) => count > 1);
    if (duplicates.length > 0) {
      console.log('Found duplicate phone numbers:');
      duplicates.forEach(([phone, count]) => {
        console.log(`  Phone ${phone}: appears ${count} times`);
      });
    } else {
      console.log('No duplicate phone numbers found in sheet data');
    }

    console.log('\n=== Comparison Complete ===\n');
    
  } catch (error) {
    console.error('Error during comparison:', error);
  }
}

compareLeads();
