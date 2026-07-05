import { db, storage } from '../../firebaseConfig';
import { 
  collection, 
  addDoc, 
  getDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  doc, 
  query, 
  where, 
  orderBy,
  onSnapshot,
  serverTimestamp,
  arrayUnion,
  setDoc
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { sendLeadAssignedPush } from './pushSender';

// Convert a createdAt value to milliseconds. Handles Firestore Timestamp
// objects (serverTimestamp), plain {seconds} objects, ISO strings and Dates.
const toMillis = (value) => {
  if (!value) return 0;
  if (typeof value.toDate === 'function') return value.toDate().getTime();
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  const t = new Date(value).getTime();
  return isNaN(t) ? 0 : t;
};

// Pick the next executive uid in round-robin order. Uses a persistent counter
// so new leads are distributed evenly across all executives.
const getNextRoundRobinExecutiveUid = async () => {
  const snap = await getDocs(query(collection(db, 'users'), where('role', '==', 'Executive')));
  const uids = snap.docs
    .map(d => d.data().uid)
    .filter(Boolean)
    .sort(); // stable order across calls
  if (uids.length === 0) return '';

  const counterRef = doc(db, 'meta', 'leadAssignment');
  const counterSnap = await getDoc(counterRef);
  const index = counterSnap.exists() ? (counterSnap.data().index || 0) : 0;

  const chosen = uids[index % uids.length];
  await setDoc(counterRef, { index: index + 1 }, { merge: true });
  return chosen;
};

// Lead Services
export const createLead = async (leadData) => {
  try {
    // Auto-assign new leads to executives in round-robin when no owner is set
    // (e.g. admin manual add without picking one, or Google Sheet imports).
    let assignedTo = leadData.assignedTo;
    if (!assignedTo) {
      assignedTo = await getNextRoundRobinExecutiveUid();
    }

    const leadWithTimestamp = {
      ...leadData,
      assignedTo,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      status: 'New',
      followUpHistory: []
    };
    const docRef = await addDoc(collection(db, 'leads'), leadWithTimestamp);

    // Update the assigned executive's totalLeadsAssigned count
    if (assignedTo) {
      const q = query(collection(db, 'users'), where('uid', '==', assignedTo));
      const snapshot = await getDocs(q);
      if (!snapshot.empty) {
        const userDoc = snapshot.docs[0];
        const currentCount = userDoc.data().totalLeadsAssigned || 0;
        await updateDoc(userDoc.ref, {
          totalLeadsAssigned: currentCount + 1
        });
      }

      // Notify the assigned executive (fire-and-forget)
      sendLeadAssignedPush(assignedTo, leadData);
    }

    return docRef.id;
  } catch (error) {
    console.error('Error creating lead:', error);
    throw error;
  }
};

export const getLead = async (leadId) => {
  try {
    const docRef = doc(db, 'leads', leadId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() };
    }
    return null;
  } catch (error) {
    console.error('Error getting lead:', error);
    throw error;
  }
};

export const getAllLeads = async () => {
  try {
    const q = query(collection(db, 'leads'));
    const snapshot = await getDocs(q);
    const leads = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    // Sort by createdAt in descending order (newest first)
    leads.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    console.log('Fetched all leads:', leads.length);
    return leads;
  } catch (error) {
    console.error('Error getting all leads:', error);
    throw error;
  }
};

export const getAssignedLeads = async (executiveId) => {
  try {
    if (!executiveId) {
      console.warn('getAssignedLeads called with undefined executiveId');
      return [];
    }
    const q = query(
      collection(db, 'leads'), 
      where('assignedTo', '==', executiveId)
    );
    const snapshot = await getDocs(q);
    const leads = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    // Sort by createdAt in descending order (newest first)
    leads.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    console.log('Fetched assigned leads:', leads.length);
    return leads;
  } catch (error) {
    console.error('Error getting assigned leads:', error);
    throw error;
  }
};

export const updateLead = async (leadId, leadData) => {
  try {
    const leadRef = doc(db, 'leads', leadId);
    
    // Get the current lead data to check status changes
    const currentLead = await getLead(leadId);
    
    await updateDoc(leadRef, {
      ...leadData,
      updatedAt: serverTimestamp()
    });

    // Notify if the lead was reassigned to a different executive
    if (leadData.assignedTo && leadData.assignedTo !== currentLead?.assignedTo) {
      sendLeadAssignedPush(leadData.assignedTo, { ...currentLead, ...leadData });
    }

    // Update executive's leadsClosed count if status changed to Won or Lost
    if (currentLead && currentLead.assignedTo) {
      const oldStatus = currentLead.status;
      const newStatus = leadData.status;
      
      // If status changed to Won or Lost, increment leadsClosed
      if ((oldStatus !== 'Won' && oldStatus !== 'Lost') && 
          (newStatus === 'Won' || newStatus === 'Lost')) {
        const q = query(collection(db, 'users'), where('uid', '==', currentLead.assignedTo));
        const snapshot = await getDocs(q);
        if (!snapshot.empty) {
          const userDoc = snapshot.docs[0];
          const currentCount = userDoc.data().leadsClosed || 0;
          await updateDoc(userDoc.ref, {
            leadsClosed: currentCount + 1
          });
        }
      }
    }
  } catch (error) {
    console.error('Error updating lead:', error);
    throw error;
  }
};

export const deleteLead = async (leadId) => {
  try {
    await deleteDoc(doc(db, 'leads', leadId));
  } catch (error) {
    console.error('Error deleting lead:', error);
    throw error;
  }
};

export const assignLeadToExecutive = async (leadId, executiveId) => {
  try {
    console.log('Assigning lead', leadId, 'to executive', executiveId);
    const leadRef = doc(db, 'leads', leadId);
    await updateDoc(leadRef, {
      assignedTo: executiveId,
      updatedAt: serverTimestamp()
    });
    console.log('Lead assigned successfully');

    // Update executive's totalLeadsAssigned count
    const q = query(collection(db, 'users'), where('uid', '==', executiveId));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const userDoc = snapshot.docs[0];
      const currentCount = userDoc.data().totalLeadsAssigned || 0;
      await updateDoc(userDoc.ref, {
        totalLeadsAssigned: currentCount + 1
      });
      console.log('Executive count updated to', currentCount + 1);
    } else {
      console.warn('Executive not found with UID:', executiveId);
    }

    // Notify the newly assigned executive (fire-and-forget)
    const leadSnap = await getDoc(leadRef);
    sendLeadAssignedPush(executiveId, leadSnap.exists() ? leadSnap.data() : null);
  } catch (error) {
    console.error('Error assigning lead:', error);
    throw error;
  }
};

// Follow-up Services
export const addFollowUp = async (leadId, followUpData) => {
  try {
    const leadRef = doc(db, 'leads', leadId);
    const followUpWithTimestamp = {
      ...followUpData,
      createdAt: new Date().toISOString()
    };
    await updateDoc(leadRef, {
      followUpHistory: arrayUnion(followUpWithTimestamp),
      lastFollowUp: serverTimestamp(),
      nextFollowUp: followUpData.nextFollowUpDate || null,
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Error adding follow-up:', error);
    throw error;
  }
};

// User Services
export const createUser = async (userData) => {
  try {
    const userWithTimestamp = {
      ...userData,
      createdAt: serverTimestamp(),
      totalLeadsAssigned: 0,
      leadsClosed: 0,
      leadsWon: 0,
      leadsLost: 0
    };
    const docRef = await addDoc(collection(db, 'users'), userWithTimestamp);
    return docRef.id;
  } catch (error) {
    console.error('Error creating user:', error);
    throw error;
  }
};

export const getUserByUid = async (uid) => {
  try {
    const q = query(collection(db, 'users'), where('uid', '==', uid));
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      return null;
    }
    const doc = snapshot.docs[0];
    return { id: doc.id, ...doc.data() };
  } catch (error) {
    console.error('Error getting user by uid:', error);
    throw error;
  }
};

export const updateUserRole = async (userId, role) => {
  try {
    const userRef = doc(db, 'users', userId);
    await updateDoc(userRef, { role });
  } catch (error) {
    console.error('Error updating user role:', error);
    throw error;
  }
};

export const getAllUsers = async () => {
  try {
    const q = query(collection(db, 'users'), where('role', '==', 'Executive'));
    const snapshot = await getDocs(q);
    const users = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    console.log('Fetched executives:', users.length);
    
    // Calculate actual counts from leads for each executive
    const usersWithActualCounts = await Promise.all(users.map(async (user) => {
      try {
        console.log('Processing executive:', user.name, 'UID:', user.uid);
        // Get assigned leads count
        const assignedQuery = query(collection(db, 'leads'), where('assignedTo', '==', user.uid));
        const assignedSnapshot = await getDocs(assignedQuery);
        const assignedCount = assignedSnapshot.size;
        console.log('Executive', user.name, 'has', assignedCount, 'assigned leads');
        
        // Get closed leads count (Won or Lost) - filter in JavaScript to avoid composite index
        const allAssignedLeads = assignedSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        const closedCount = allAssignedLeads.filter(lead => lead.status === 'Won' || lead.status === 'Lost').length;
        
        return {
          ...user,
          totalLeadsAssigned: assignedCount,
          leadsClosed: closedCount
        };
      } catch (error) {
        console.error('Error calculating counts for user:', user.name, error);
        return user;
      }
    }));
    
    console.log('Fetched executives with actual counts:', usersWithActualCounts.map(u => ({ name: u.name, totalLeadsAssigned: u.totalLeadsAssigned, leadsClosed: u.leadsClosed })));
    return usersWithActualCounts;
  } catch (error) {
    console.error('Error getting all users:', error);
    throw error;
  }
};

export const updateUserPerformance = async (userId, performanceData) => {
  try {
    const userRef = doc(db, 'users', userId);
    await updateDoc(userRef, performanceData);
  } catch (error) {
    console.error('Error updating user performance:', error);
    throw error;
  }
};

// Document Upload Services
export const uploadDocument = async (file, leadId) => {
  try {
    const fileName = `${Date.now()}_${file.name}`;
    const storageRef = ref(storage, `documents/${leadId}/${fileName}`);
    await uploadBytes(storageRef, file);
    const downloadURL = await getDownloadURL(storageRef);
    return {
      name: file.name,
      url: downloadURL,
      uploadedAt: new Date().toISOString()
    };
  } catch (error) {
    console.error('Error uploading document:', error);
    throw error;
  }
};

export const addDocumentToLead = async (leadId, documentData) => {
  try {
    const leadRef = doc(db, 'leads', leadId);
    await updateDoc(leadRef, {
      documents: arrayUnion(documentData),
      updatedAt: serverTimestamp()
    });
  } catch (error) {
    console.error('Error adding document to lead:', error);
    throw error;
  }
};

// Report Services
export const getLeadStatistics = async () => {
  try {
    const snapshot = await getDocs(collection(db, 'leads'));
    const leads = snapshot.docs.map(doc => doc.data());
    
    const stats = {
      total: leads.length,
      new: leads.filter(l => l.status === 'New').length,
      contacted: leads.filter(l => l.status === 'Contacted').length,
      qualified: leads.filter(l => l.status === 'Qualified').length,
      proposal: leads.filter(l => l.status === 'Site Visit').length,
      won: leads.filter(l => l.status === 'Won').length,
      lost: leads.filter(l => l.status === 'Lost').length,
      assigned: leads.filter(l => l.assignedTo).length,
      unassigned: leads.filter(l => !l.assignedTo).length
    };
    
    return stats;
  } catch (error) {
    console.error('Error getting lead statistics:', error);
    throw error;
  }
};

export const getExecutivePerformance = async () => {
  try {
    const snapshot = await getDocs(query(collection(db, 'users'), where('role', '==', 'Executive')));
    const executives = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    
    return executives;
  } catch (error) {
    console.error('Error getting executive performance:', error);
    throw error;
  }
};

export const exportLeadsData = async () => {
  try {
    const snapshot = await getDocs(collection(db, 'leads'));
    const leads = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    
    // Convert to CSV format
    const headers = ['ID', 'Name', 'Email', 'Phone', 'Status', 'Assigned To', 'Created At', 'Updated At'];
    const rows = leads.map(lead => [
      lead.id,
      lead.name,
      lead.email,
      lead.phone,
      lead.status,
      lead.assignedTo || 'Unassigned',
      lead.createdAt?.toDate?.()?.toISOString() || 'N/A',
      lead.updatedAt?.toDate?.()?.toISOString() || 'N/A'
    ]);
    
    const csvContent = [headers, ...rows].map(row => row.join(',')).join('\n');
    return csvContent;
  } catch (error) {
    console.error('Error exporting leads:', error);
    throw error;
  }
};
