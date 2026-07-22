const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const serviceAccount = require('./serviceAccount.json');

initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function cleanupDuplicateLeads() {
  console.log('Fetching all leads from Firestore...');
  const snap = await db.collection('leads').get();
  
  if (snap.empty) {
    console.log('No leads found.');
    return;
  }

  const leads = [];
  snap.forEach(doc => {
    const data = doc.data();
    leads.push({
      id: doc.id,
      phone: data.phone,
      name: data.name,
      email: data.email,
      source: data.source,
      createdAt: data.createdAt,
      updatedAt: data.updatedAt
    });
  });

  console.log(`Found ${leads.length} total leads in Firestore`);

  // Group by phone number
  const phoneGroups = {};
  leads.forEach(lead => {
    if (!lead.phone) return;
    if (!phoneGroups[lead.phone]) {
      phoneGroups[lead.phone] = [];
    }
    phoneGroups[lead.phone].push(lead);
  });

  console.log(`Found ${Object.keys(phoneGroups).length} unique phone numbers`);

  // Find duplicates
  const duplicatesToDelete = [];
  let totalDuplicates = 0;

  Object.keys(phoneGroups).forEach(phone => {
    const group = phoneGroups[phone];
    if (group.length > 1) {
      totalDuplicates += group.length - 1;
      // Sort by updatedAt (most recent first)
      group.sort((a, b) => {
        const dateA = a.updatedAt ? a.updatedAt.toDate() : new Date(0);
        const dateB = b.updatedAt ? b.updatedAt.toDate() : new Date(0);
        return dateB - dateA;
      });
      // Keep the first one (most recent), mark others for deletion
      for (let i = 1; i < group.length; i++) {
        duplicatesToDelete.push(group[i]);
      }
    }
  });

  console.log(`Found ${totalDuplicates} duplicate leads to delete`);
  console.log(`Unique leads to keep: ${leads.length - totalDuplicates}`);

  if (duplicatesToDelete.length === 0) {
    console.log('No duplicates found. Exiting.');
    return;
  }

  // Show some examples
  console.log('\nSample duplicates to delete:');
  duplicatesToDelete.slice(0, 5).forEach(lead => {
    console.log(`  Phone: ${lead.phone}, Name: ${lead.name}, ID: ${lead.id}`);
  });

  // Ask for confirmation
  console.log('\nProceeding to delete duplicates...');

  // Delete duplicates in batches
  const batchSize = 100;
  let deletedCount = 0;

  for (let i = 0; i < duplicatesToDelete.length; i += batchSize) {
    const batch = db.batch();
    const batchLeads = duplicatesToDelete.slice(i, i + batchSize);
    
    batchLeads.forEach(lead => {
      batch.delete(db.collection('leads').doc(lead.id));
    });

    await batch.commit();
    deletedCount += batchLeads.length;
    console.log(`Deleted ${deletedCount}/${duplicatesToDelete.length} duplicates`);
  }

  console.log(`\n✓ Cleanup complete. Deleted ${deletedCount} duplicate leads.`);
  console.log(`✓ Remaining unique leads: ${leads.length - deletedCount}`);

  // Also cleanup leadIndex duplicates
  console.log('\nCleaning up leadIndex collection...');
  const indexSnap = await db.collection('leadIndex').get();
  const indexDocs = [];
  indexSnap.forEach(doc => {
    indexDocs.push({ id: doc.id, phone: doc.id });
  });

  console.log(`Found ${indexDocs.length} entries in leadIndex`);
  console.log(`leadIndex should match unique phone count: ${Object.keys(phoneGroups).length}`);

  // leadIndex should only have one entry per phone, and it's keyed by phone
  // So if there are more entries than unique phones, we have duplicates
  if (indexDocs.length > Object.keys(phoneGroups).length) {
    console.log(`Found ${indexDocs.length - Object.keys(phoneGroups).length} extra leadIndex entries`);
    // This shouldn't happen since leadIndex is keyed by phone, but let's check
  } else {
    console.log('leadIndex looks correct (one entry per phone)');
  }
}

cleanupDuplicateLeads().catch(console.error);
