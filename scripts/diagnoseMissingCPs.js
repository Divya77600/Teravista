const { db } = require('../firebaseConfig');
const { collection, getDocs, getDoc, doc } = require('firebase/firestore');

/**
 * Diagnostic script to identify:
 * 1. CPs with missing channelPartners documents
 * 2. Orphaned cpLeads (leads from deleted CPs)
 * 3. Auth users who might be CPs but have no document
 */

async function diagnoseMissingCPs() {
  try {
    console.log('=== DIAGNOSING MISSING CP DOCUMENTS ===\n');

    // 1. Get all cpLeads to find which channelPartnerIds exist
    console.log('Step 1: Checking cpLeads for channelPartnerIds...');
    const cpLeadsSnapshot = await getDocs(collection(db, 'cpLeads'));
    const cpLeadPartnerIds = new Set();
    cpLeadsSnapshot.forEach(doc => {
      const data = doc.data();
      if (data.channelPartnerId) {
        cpLeadPartnerIds.add(data.channelPartnerId);
      }
    });
    console.log(`Found ${cpLeadPartnerIds.size} unique channelPartnerIds in cpLeads`);

    // 2. Check which of these have actual channelPartners documents
    console.log('\nStep 2: Checking which channelPartnerIds have documents...');
    const missingCPDocs = [];
    const existingCPDocs = [];
    
    for (const cpId of cpLeadPartnerIds) {
      const cpDoc = await getDoc(doc(db, 'channelPartners', cpId));
      if (cpDoc.exists()) {
        existingCPDocs.push({ id: cpId, ...cpDoc.data() });
      } else {
        missingCPDocs.push(cpId);
      }
    }

    console.log(`\n✓ Existing channelPartners documents: ${existingCPDocs.length}`);
    console.log(`✗ Missing channelPartners documents: ${missingCPDocs.length}`);

    if (missingCPDocs.length > 0) {
      console.log('\nMissing channelPartnerIds (these CPs cannot submit leads):');
      missingCPDocs.forEach(id => {
        // Count how many leads this orphaned CP has
        const leadCount = cpLeadsSnapshot.docs.filter(
          doc => doc.data().channelPartnerId === id
        ).length;
        console.log(`  - ${id} (${leadCount} orphaned leads)`);
      });
    }

    // 3. Get all existing channelPartners to show current state
    console.log('\nStep 3: Listing all existing channelPartners...');
    const allCPSnapshot = await getDocs(collection(db, 'channelPartners'));
    console.log(`Total channelPartners documents in Firestore: ${allCPSnapshot.size}`);
    allCPSnapshot.forEach(doc => {
      const data = doc.data();
      console.log(`  - ${data.name} (ID: ${doc.id}, Status: ${data.status || 'unknown'})`);
    });

    // 4. Summary
    console.log('\n=== SUMMARY ===');
    console.log(`Total unique channelPartnerIds in cpLeads: ${cpLeadPartnerIds.size}`);
    console.log(`channelPartners documents that exist: ${existingCPDocs.length}`);
    console.log(`channelPartners documents missing: ${missingCPDocs.length}`);
    
    if (missingCPDocs.length > 0) {
      console.log('\n⚠️  ACTION REQUIRED:');
      console.log('The following CPs have leads but no channelPartners document.');
      console.log('They cannot submit new leads until their documents are restored.');
      console.log('\nTo restore, you need to recreate the channelPartners documents');
      console.log('with the correct IDs and data for each missing CP.');
    } else {
      console.log('\n✓ No missing channelPartners documents detected.');
    }

    process.exit(0);
  } catch (error) {
    console.error('Error during diagnosis:', error);
    process.exit(1);
  }
}

diagnoseMissingCPs();
