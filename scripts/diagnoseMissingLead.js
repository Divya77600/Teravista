/**
 * Diagnostic script to check why a specific lead isn't syncing
 * Usage: node diagnoseMissingLead.js "Khyati Desai"
 */

const admin = require('firebase-admin');
const serviceAccount = require('/Users/divyanshushukla/Downloads/teravistacrm-firebase-adminsdk-fbsvc-cf60be3427.json');

console.log('Firebase admin module loaded');
console.log('Service account loaded:', typeof serviceAccount);

// Initialize Firebase Admin
try {
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    projectId: 'teravistacrm'
  });
  console.log('Firebase initialized successfully');
} catch (error) {
  console.error('Firebase initialization error:', error.message);
  console.error('Full error:', error);
  process.exit(1);
}

const db = admin.firestore();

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

async function diagnoseLead(leadName) {
  console.log(`\n=== Diagnosing lead: ${leadName} ===\n`);

  try {
    // 1. Check if lead exists in Firestore leads collection
    console.log('1. Checking leads collection...');
    const leadsSnapshot = await db.collection('leads')
      .where('name', '==', leadName)
      .get();
    
    if (leadsSnapshot.empty) {
      console.log('   ❌ Lead NOT found in leads collection');
    } else {
      console.log(`   ✓ Found ${leadsSnapshot.size} lead(s) in leads collection:`);
      leadsSnapshot.forEach(doc => {
        const data = doc.data();
        console.log(`     - ID: ${doc.id}`);
        console.log(`       Name: ${data.name}`);
        console.log(`       Phone: ${data.phone}`);
        console.log(`       Email: ${data.email}`);
        console.log(`       Source: ${data.source}`);
        console.log(`       Status: ${data.status}`);
      });
    }

    // 2. Check if lead exists in cpLeads collection
    console.log('\n2. Checking cpLeads collection...');
    const cpLeadsSnapshot = await db.collection('cpLeads')
      .where('leadName', '==', leadName)
      .get();
    
    if (cpLeadsSnapshot.empty) {
      console.log('   ❌ Lead NOT found in cpLeads collection');
    } else {
      console.log(`   ✓ Found ${cpLeadsSnapshot.size} lead(s) in cpLeads collection:`);
      cpLeadsSnapshot.forEach(doc => {
        const data = doc.data();
        console.log(`     - ID: ${doc.id}`);
        console.log(`       Name: ${data.leadName}`);
        console.log(`       Phone: ${data.leadPhone}`);
        console.log(`       Email: ${data.leadEmail}`);
        console.log(`       Status: ${data.status}`);
      });
    }

    // 3. Check leadIndex for potential duplicates
    console.log('\n3. Checking leadIndex (dedup registry)...');
    const leadIndexSnapshot = await db.collection('leadIndex').get();
    console.log(`   Found ${leadIndexSnapshot.size} entries in leadIndex`);
    
    // Look for similar names
    const similarNames = [];
    leadIndexSnapshot.forEach(doc => {
      const data = doc.data();
      if (data.name && data.name.toLowerCase().includes(leadName.toLowerCase()) ||
          leadName.toLowerCase().includes(data.name.toLowerCase())) {
        similarNames.push({ id: doc.id, ...data });
      }
    });
    
    if (similarNames.length > 0) {
      console.log('   ⚠️  Found similar names in leadIndex:');
      similarNames.forEach(entry => {
        console.log(`     - Phone: ${entry.phone}`);
        console.log(`       Name: ${entry.name}`);
        console.log(`       Email: ${entry.email}`);
        console.log(`       Source: ${entry.source}`);
      });
    } else {
      console.log('   ✓ No similar names found in leadIndex');
    }

    // 4. Get all leads to check for data quality issues
    console.log('\n4. Checking all leads for data quality patterns...');
    const allLeadsSnapshot = await db.collection('leads').get();
    let totalLeads = 0;
    let invalidPhone = 0;
    let invalidEmail = 0;
    let noPhoneOrEmail = 0;

    allLeadsSnapshot.forEach(doc => {
      totalLeads++;
      const data = doc.data();
      
      if (!looksLikePhone(data.phone)) invalidPhone++;
      if (!looksLikeEmail(data.email)) invalidEmail++;
      if (!data.phone && !data.email) noPhoneOrEmail++;
    });

    console.log(`   Total leads: ${totalLeads}`);
    console.log(`   Invalid phone format: ${invalidPhone}`);
    console.log(`   Invalid email format: ${invalidEmail}`);
    console.log(`   No phone or email: ${noPhoneOrEmail}`);

    // 5. Check recent sync activity
    console.log('\n5. Checking for recent sync activity...');
    const recentLeads = await db.collection('leads')
      .orderBy('createdAt', 'desc')
      .limit(5)
      .get();
    
    console.log('   Most recently synced leads:');
    recentLeads.forEach(doc => {
      const data = doc.data();
      console.log(`     - ${data.name} (${data.source}) at ${data.createdAt?.toDate?.() || 'N/A'}`);
    });

    console.log('\n=== Diagnosis Complete ===\n');
    
  } catch (error) {
    console.error('Error during diagnosis:', error);
  }
}

// Get lead name from command line argument
const leadName = process.argv[2];
if (!leadName) {
  console.log('Usage: node diagnoseMissingLead.js "Lead Name"');
  console.log('Example: node diagnoseMissingLead.js "Khyati Desai"');
  process.exit(1);
}

diagnoseLead(leadName);
