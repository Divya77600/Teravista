const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const serviceAccount = require('./serviceAccount.json');

initializeApp({ credential: cert(serviceAccount) });
const db = getFirestore();

async function cleanupLeadIndex() {
  console.log('Fetching all leads from Firestore...');
  const leadsSnap = await db.collection('leads').get();
  
  const validPhones = new Set();
  leadsSnap.forEach(doc => {
    const data = doc.data();
    if (data.phone) {
      validPhones.add(data.phone);
    }
  });

  console.log(`Found ${validPhones.size} unique phone numbers in leads collection`);

  console.log('Fetching leadIndex collection...');
  const indexSnap = await db.collection('leadIndex').get();
  
  const toDelete = [];
  indexSnap.forEach(doc => {
    const phone = doc.id;
    if (!validPhones.has(phone)) {
      toDelete.push(phone);
    }
  });

  console.log(`Found ${toDelete.length} leadIndex entries to delete (orphaned entries)`);

  if (toDelete.length === 0) {
    console.log('No orphaned leadIndex entries found. Exiting.');
    return;
  }

  // Show examples
  console.log('\nSample orphaned entries:');
  toDelete.slice(0, 5).forEach(phone => {
    console.log(`  Phone: ${phone}`);
  });

  console.log('\nDeleting orphaned leadIndex entries...');
  const batchSize = 100;
  let deletedCount = 0;

  for (let i = 0; i < toDelete.length; i += batchSize) {
    const batch = db.batch();
    const batchPhones = toDelete.slice(i, i + batchSize);
    
    batchPhones.forEach(phone => {
      batch.delete(db.collection('leadIndex').doc(phone));
    });

    await batch.commit();
    deletedCount += batchPhones.length;
    console.log(`Deleted ${deletedCount}/${toDelete.length} orphaned entries`);
  }

  console.log(`\n✓ Cleanup complete. Deleted ${deletedCount} orphaned leadIndex entries.`);
}

cleanupLeadIndex().catch(console.error);
