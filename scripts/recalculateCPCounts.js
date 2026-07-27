const { db } = require('../firebaseConfig');
const { collection, getDocs, query, where, updateDoc, doc } = require('firebase/firestore');

/**
 * This script recalculates totalLeadsSubmitted for all Channel Partners
 * based on the actual number of cpLeads in the database.
 * Run this once to fix incorrect lead counts.
 */
async function recalculateAllCPCounts() {
  try {
    console.log('Starting CP lead count recalculation...');
    
    // Get all channel partners
    const cpSnapshot = await getDocs(collection(db, 'channelPartners'));
    const partners = cpSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    
    console.log(`Found ${partners.length} channel partners`);
    
    let updatedCount = 0;
    
    for (const partner of partners) {
      // Count actual cpLeads for this partner
      const leadsSnapshot = await getDocs(
        query(collection(db, 'cpLeads'), where('channelPartnerId', '==', partner.uid || partner.id))
      );
      const actualCount = leadsSnapshot.docs.length;
      
      const currentCount = partner.totalLeadsSubmitted || 0;
      
      if (actualCount !== currentCount) {
        console.log(`Updating ${partner.name}: ${currentCount} -> ${actualCount} leads`);
        
        await updateDoc(doc(db, 'channelPartners', partner.id), {
          totalLeadsSubmitted: actualCount
        });
        
        updatedCount++;
      } else {
        console.log(`${partner.name}: count is correct (${actualCount})`);
      }
    }
    
    console.log(`\nRecalculation complete. Updated ${updatedCount} partners.`);
    process.exit(0);
  } catch (error) {
    console.error('Error recalculating CP counts:', error);
    process.exit(1);
  }
}

recalculateAllCPCounts();
