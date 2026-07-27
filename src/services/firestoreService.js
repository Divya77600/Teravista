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
  setDoc,
  increment
} from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL, deleteObject } from 'firebase/storage';
import { sendLeadAssignedPush } from './pushSender';
import { normalizePhone } from './googleSheetsService';

/* ------------------------------------------------------------------ */
/* Lead dedup index — leadIndex/{normalizedPhone}                       */
/* A shared registry keyed by normalized phone so every source (main    */
/* leads, CP leads, sheet imports) can be de-duplicated with one getDoc.*/
/* ------------------------------------------------------------------ */

// True if a lead with this phone already exists anywhere in the system.
export const leadExistsByPhone = async (phone) => {
  const norm = normalizePhone(phone);
  if (!norm) return false;
  try {
    const snap = await getDoc(doc(db, 'leadIndex', norm));
    return snap.exists();
  } catch (e) {
    console.log('leadExistsByPhone failed:', e?.message);
    return false; // on error, don't block submission
  }
};

// Register a phone in the dedup index. Fire-and-forget (never throws).
export const upsertLeadIndex = async ({ phone, name, email, source }) => {
  const norm = normalizePhone(phone);
  if (!norm) return;
  try {
    await setDoc(
      doc(db, 'leadIndex', norm),
      { phone: norm, name: name || '', email: email || '', source: source || 'lead', createdAt: serverTimestamp() },
      { merge: true }
    );
  } catch (e) {
    console.log('upsertLeadIndex failed:', e?.message);
  }
};

export const removeLeadIndex = async (phone) => {
  const norm = normalizePhone(phone);
  if (!norm) return;
  try {
    await deleteDoc(doc(db, 'leadIndex', norm));
  } catch (e) {
    console.log('removeLeadIndex failed:', e?.message);
  }
};

// One-time backfill: index every existing lead + CP lead. Admin-only (reads all).
export const backfillLeadIndex = async () => {
  const leadsSnap = await getDocs(collection(db, 'leads'));
  for (const d of leadsSnap.docs) {
    const data = d.data();
    await upsertLeadIndex({ phone: data.phone, name: data.name, email: data.email, source: 'lead' });
  }
  const cpSnap = await getDocs(collection(db, 'cpLeads'));
  for (const d of cpSnap.docs) {
    const data = d.data();
    await upsertLeadIndex({ phone: data.leadPhone, name: data.leadName, email: data.leadEmail, source: 'cpLead' });
  }
  console.log('leadIndex backfill complete:', leadsSnap.size, 'leads +', cpSnap.size, 'cpLeads');
};

// Run the backfill a single time (guarded by a meta flag).
export const runLeadIndexBackfillOnce = async () => {
  try {
    const flagRef = doc(db, 'meta', 'leadIndexBackfill');
    const flag = await getDoc(flagRef);
    if (flag.exists() && flag.data().done) return;
    await backfillLeadIndex();
    await setDoc(flagRef, { done: true, at: serverTimestamp() }, { merge: true });
  } catch (e) {
    console.log('runLeadIndexBackfillOnce skipped:', e?.message);
  }
};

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

  // Persist a rotating counter so leads spread evenly. If the meta doc can't be
  // read/written (e.g. Firestore rules not deployed), fall back to a time-based
  // index so lead creation still succeeds instead of throwing.
  let index = 0;
  try {
    const counterRef = doc(db, 'meta', 'leadAssignment');
    const counterSnap = await getDoc(counterRef);
    index = counterSnap.exists() ? (counterSnap.data().index || 0) : 0;
    await setDoc(counterRef, { index: index + 1 }, { merge: true });
  } catch (e) {
    console.log('Round-robin counter unavailable, using fallback:', e?.message);
    index = Math.floor(Date.now() / 1000);
  }
  return uids[index % uids.length];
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

    // Register the phone in the dedup index (used to block duplicate CP leads).
    await upsertLeadIndex({ phone: leadData.phone, name: leadData.name, email: leadData.email, source: 'lead' });

    // Update the assigned executive's totalLeadsAssigned count. Best-effort —
    // the lead has already been created, so a failure here must not throw.
    if (assignedTo) {
      try {
        const q = query(collection(db, 'users'), where('uid', '==', assignedTo));
        const snapshot = await getDocs(q);
        if (!snapshot.empty) {
          const userDoc = snapshot.docs[0];
          const currentCount = userDoc.data().totalLeadsAssigned || 0;
          await updateDoc(userDoc.ref, {
            totalLeadsAssigned: currentCount + 1
          });
        }
      } catch (e) {
        console.log('totalLeadsAssigned update skipped:', e?.message);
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
    
    // Get regular leads assigned to executive
    const q = query(
      collection(db, 'leads'), 
      where('assignedTo', '==', executiveId)
    );
    const snapshot = await getDocs(q);
    const leads = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data(), source: 'direct' }));
    
    // Get CP leads assigned to executive
    const cpQuery = query(
      collection(db, 'cpLeads'),
      where('assignedTo', '==', executiveId)
    );
    const cpSnapshot = await getDocs(cpQuery);
    const cpLeads = cpSnapshot.docs.map(doc => ({ 
      id: doc.id, 
      ...doc.data(), 
      source: 'channelPartner',
      // Map CP lead fields to match regular lead structure
      name: doc.data().leadName,
      email: doc.data().leadEmail,
      phone: doc.data().leadPhone,
      villaType: doc.data().projectInterest,
      budget: doc.data().budget
    }));
    
    // Combine both lead types
    const allLeads = [...leads, ...cpLeads];
    
    // Sort by createdAt in descending order (newest first)
    allLeads.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    console.log('Fetched assigned leads:', allLeads.length, '(direct:', leads.length, ', CP:', cpLeads.length, ')');
    return allLeads;
  } catch (error) {
    console.error('Error getting assigned leads:', error);
    throw error;
  }
};

// Real-time subscription to all leads (admin views). Calls `callback(leads)`
// on every change and returns an unsubscribe function. Includes both direct leads
// and Channel Partner leads.
export const subscribeToAllLeads = (callback) => {
  let direct = [];
  let cp = [];
  const emit = () => {
    const all = [...direct, ...cp];
    all.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    callback(all);
  };
  
  const unsubDirect = onSnapshot(
    query(collection(db, 'leads')),
    (snap) => { 
      direct = snap.docs.map(d => ({ id: d.id, ...d.data(), source: 'direct' })); 
      emit(); 
    },
    (error) => console.error('subscribeToAllLeads(leads) error:', error)
  );
  
  const unsubCp = onSnapshot(
    query(collection(db, 'cpLeads')),
    (snap) => {
      cp = snap.docs.map(d => ({
        id: d.id,
        ...d.data(),
        source: 'channelPartner',
        name: d.data().leadName,
        email: d.data().leadEmail,
        phone: d.data().leadPhone,
        budget: d.data().budget,
        projectInterest: d.data().projectInterest,
        address: d.data().address,
        notes: d.data().notes,
        status: d.data().status,
        assignedTo: d.data().assignedTo,
        createdAt: d.data().createdAt,
        updatedAt: d.data().updatedAt
      }));
      emit();
    },
    (error) => console.error('subscribeToAllLeads(cpLeads) error:', error)
  );
  
  return () => { unsubDirect(); unsubCp(); };
};

// Real-time subscription to an executive's leads (direct + Channel Partner).
// Returns an unsubscribe function that tears down both listeners.
export const subscribeToAssignedLeads = (executiveId, callback) => {
  if (!executiveId) {
    callback([]);
    return () => {};
  }
  let direct = [];
  let cp = [];
  const emit = () => {
    const all = [...direct, ...cp];
    all.sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
    callback(all);
  };
  const unsubDirect = onSnapshot(
    query(collection(db, 'leads'), where('assignedTo', '==', executiveId)),
    (snap) => { direct = snap.docs.map(d => ({ id: d.id, ...d.data(), source: 'direct' })); emit(); },
    (e) => console.error('subscribeToAssignedLeads(leads) error:', e)
  );
  const unsubCp = onSnapshot(
    query(collection(db, 'cpLeads'), where('assignedTo', '==', executiveId)),
    (snap) => {
      cp = snap.docs.map(d => ({
        id: d.id,
        ...d.data(),
        source: 'channelPartner',
        name: d.data().leadName,
        email: d.data().leadEmail,
        phone: d.data().leadPhone,
        villaType: d.data().projectInterest,
        budget: d.data().budget,
      }));
      emit();
    },
    (e) => console.error('subscribeToAssignedLeads(cpLeads) error:', e)
  );
  return () => { unsubDirect(); unsubCp(); };
};

/* ------------------------------------------------------------------ */
/* Villas                                                              */
/* ------------------------------------------------------------------ */

// Real-time subscription to the villas collection. Calls `callback(villas)` on
// every change and returns an unsubscribe function. Villas are stored one doc
// per villa keyed `villa-<n>`; the screen overlays these onto a 1..86 list, so
// villas that have never been edited simply won't appear here.
export const subscribeToVillas = (callback) => {
  return onSnapshot(
    collection(db, 'villas'),
    (snapshot) => callback(snapshot.docs.map(d => ({ id: d.id, ...d.data() }))),
    (error) => console.error('subscribeToVillas error:', error)
  );
};

// Fetch a single villa doc (returns null if it has never been saved).
export const getVilla = async (villaId) => {
  const snap = await getDoc(doc(db, 'villas', villaId));
  return snap.exists() ? { id: snap.id, ...snap.data() } : null;
};

// Create/update a single villa (idempotent upsert keyed by villa id).
export const saveVilla = async (villaId, data) => {
  await setDoc(
    doc(db, 'villas', villaId),
    { ...data, updatedAt: serverTimestamp() },
    { merge: true }
  );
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

// CP Lead Services - for Channel Partner leads
export const updateCPLead = async (leadId, leadData) => {
  try {
    const leadRef = doc(db, 'cpLeads', leadId);
    
    // Get the current CP lead data
    const currentLead = await getCPLead(leadId);
    
    await updateDoc(leadRef, {
      ...leadData,
      // Keep both: `lastUpdated` for back-compat, `updatedAt` so the admin
      // dashboard's time-windowed Won/Site-Visit aggregation (which reads
      // updatedAt, like direct leads) counts CP leads too.
      updatedAt: serverTimestamp(),
      lastUpdated: serverTimestamp()
    });

    // Update executive's leadsClosed count if status changed to converted
    if (currentLead && currentLead.assignedTo) {
      const oldStatus = currentLead.status;
      const newStatus = leadData.status;
      
      // If status changed to converted, increment leadsClosed
      if (oldStatus !== 'converted' && newStatus === 'converted') {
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
      
      // Update CP's converted count
      if (newStatus === 'converted') {
        const cpQuery = query(collection(db, 'channelPartners'), where('uid', '==', currentLead.channelPartnerId));
        const cpSnapshot = await getDocs(cpQuery);
        if (!cpSnapshot.empty) {
          const cpDoc = cpSnapshot.docs[0];
          const currentConverted = cpDoc.data().totalLeadsConverted || 0;
          await updateDoc(cpDoc.ref, {
            totalLeadsConverted: currentConverted + 1
          });
        }
      }
    }
  } catch (error) {
    console.error('Error updating CP lead:', error);
    throw error;
  }
};

// Returns true if the auth uid belongs to a Channel Partner account — either a
// canonical channelPartners/{uid} doc, or a legacy random-id doc with a `uid`
// field. Used to keep Channel Partners out of the internal team login.
export const isChannelPartnerAccount = async (uid) => {
  if (!uid) return false;
  // Only read the canonical doc — a collection query on channelPartners is
  // rejected by the security rules for non-admins (see findChannelPartner).
  const canonical = await getDoc(doc(db, 'channelPartners', uid));
  return canonical.exists();
};

export const getCPLead = async (leadId) => {
  try {
    const docRef = doc(db, 'cpLeads', leadId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() };
    }
    return null;
  } catch (error) {
    console.error('Error getting CP lead:', error);
    throw error;
  }
};

// Assign a Channel Partner lead to an executive, mirroring the direct-lead
// flow: bump the executive's assigned count and send them a push notification.
export const assignCPLeadToExecutive = async (leadId, executiveId) => {
  try {
    console.log('Assigning CP lead', leadId, 'to executive', executiveId);
    const leadRef = doc(db, 'cpLeads', leadId);
    await updateDoc(leadRef, {
      assignedTo: executiveId,
      assignedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      lastUpdated: serverTimestamp()
    });

    // Update executive's totalLeadsAssigned count
    const q = query(collection(db, 'users'), where('uid', '==', executiveId));
    const snapshot = await getDocs(q);
    if (!snapshot.empty) {
      const userDoc = snapshot.docs[0];
      const currentCount = userDoc.data().totalLeadsAssigned || 0;
      await updateDoc(userDoc.ref, {
        totalLeadsAssigned: currentCount + 1
      });
    } else {
      console.warn('Executive not found with UID:', executiveId);
    }

    // Notify the newly assigned executive (fire-and-forget). CP leads store the
    // lead's name under leadName, so map it to what sendLeadAssignedPush expects.
    const leadSnap = await getDoc(leadRef);
    const leadData = leadSnap.exists() ? leadSnap.data() : null;
    sendLeadAssignedPush(executiveId, leadData ? { name: leadData.leadName } : null);
  } catch (error) {
    console.error('Error assigning CP lead:', error);
    throw error;
  }
};

export const deleteLead = async (leadId) => {
  try {
    // Grab the phone first so we can free its dedup-index entry after deleting.
    const snap = await getDoc(doc(db, 'leads', leadId));
    const phone = snap.exists() ? snap.data().phone : null;
    await deleteDoc(doc(db, 'leads', leadId));
    if (phone) await removeLeadIndex(phone);
  } catch (error) {
    console.error('Error deleting lead:', error);
    throw error;
  }
};

export const deleteCPLead = async (leadId) => {
  try {
    // Grab the phone and channelPartnerId before deleting so we can clean up.
    const snap = await getDoc(doc(db, 'cpLeads', leadId));
    const phone = snap.exists() ? snap.data().leadPhone : null;
    const channelPartnerId = snap.exists() ? snap.data().channelPartnerId : null;
    
    await deleteDoc(doc(db, 'cpLeads', leadId));
    
    // Clean up dedup index
    if (phone) await removeLeadIndex(phone);
    
    // Decrement the CP's totalLeadsSubmitted counter
    if (channelPartnerId) {
      await updateDoc(doc(db, 'channelPartners', channelPartnerId), {
        totalLeadsSubmitted: increment(-1)
      }).catch((e) => console.log('Failed to decrement totalLeadsSubmitted:', e?.message));
    }
  } catch (error) {
    console.error('Error deleting CP lead:', error);
    throw error;
  }
};

// Recalculate totalLeadsSubmitted for a specific CP based on actual cpLeads in database
export const recalculateCPLeadCount = async (channelPartnerId) => {
  try {
    const cpSnapshot = await getDocs(query(collection(db, 'cpLeads'), where('channelPartnerId', '==', channelPartnerId)));
    const actualCount = cpSnapshot.docs.length;
    
    await updateDoc(doc(db, 'channelPartners', channelPartnerId), {
      totalLeadsSubmitted: actualCount
    });
    
    console.log(`Recalculated lead count for CP ${channelPartnerId}: ${actualCount}`);
    return actualCount;
  } catch (error) {
    console.error('Error recalculating CP lead count:', error);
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
// `collectionName` is 'leads' for direct leads or 'cpLeads' for Channel Partner
// leads — the doc lives in different collections, so the caller passes the right
// one based on the lead's source.
export const addFollowUp = async (leadId, followUpData, collectionName = 'leads') => {
  try {
    const leadRef = doc(db, collectionName, leadId);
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
    // Key the document by the auth UID so the Firestore security rules, which
    // look up users/{request.auth.uid} in isAdmin()/isExecutive(), resolve.
    if (userData.uid) {
      await setDoc(doc(db, 'users', userData.uid), userWithTimestamp);
      return userData.uid;
    }
    const docRef = await addDoc(collection(db, 'users'), userWithTimestamp);
    return docRef.id;
  } catch (error) {
    console.error('Error creating user:', error);
    throw error;
  }
};

// One-time cleanup: re-key any legacy users/{randomId} documents to the
// canonical users/{uid} path and delete the legacy copy. Requires the caller
// to be an Admin (per security rules). Safe to run repeatedly — it's a no-op
// once every doc's id already equals its uid.
export const migrateLegacyUserDocs = async () => {
  const snapshot = await getDocs(collection(db, 'users'));
  let migrated = 0;
  for (const d of snapshot.docs) {
    const data = d.data();
    if (!data.uid || d.id === data.uid) continue; // already canonical
    await setDoc(doc(db, 'users', data.uid), data, { merge: true });
    await deleteDoc(d.ref);
    migrated += 1;
    console.log('Migrated legacy user doc', d.id, '->', data.uid);
  }
  if (migrated > 0) console.log('User doc migration complete:', migrated, 'migrated');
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

export const getAllUsers = async (windowStartMs = null) => {
  try {
    const q = query(collection(db, 'users'), where('role', '==', 'Executive'));
    const snapshot = await getDocs(q);
    const rawUsers = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // De-duplicate by uid. A user may have both a legacy random-id document and
    // a canonical users/{uid} document (created by the login self-heal). Prefer
    // the canonical one (doc id === uid).
    const byUid = new Map();
    for (const u of rawUsers) {
      const key = u.uid || u.id;
      const existing = byUid.get(key);
      if (!existing || u.id === u.uid) byUid.set(key, u);
    }
    const users = Array.from(byUid.values());
    console.log('Fetched executives:', users.length);
    
    // Calculate actual counts from leads for each executive
    const usersWithActualCounts = await Promise.all(users.map(async (user) => {
      try {
        console.log('Processing executive:', user.name, 'UID:', user.uid);
        // Direct leads assigned to this executive.
        const assignedQuery = query(collection(db, 'leads'), where('assignedTo', '==', user.uid));
        const assignedSnapshot = await getDocs(assignedQuery);
        const directLeads = assignedSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        // Channel Partner leads assigned to this executive — included so their
        // follow-ups (Calls / Site Visits) and Won/Lost status count on the
        // dashboard too. Best-effort (needs admin read access).
        let cpLeads = [];
        try {
          const cpSnap = await getDocs(query(collection(db, 'cpLeads'), where('assignedTo', '==', user.uid)));
          cpLeads = cpSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
        } catch (e) {
          console.log('cpLeads aggregation skipped for', user.name, ':', e?.message);
        }

        const allAssignedLeads = [...directLeads, ...cpLeads];
        
        // CP leads carry different timestamp fields than direct leads, so read
        // both: assignment time is `assignedAt` (falls back to createdAt), and
        // the status-change time is `updatedAt` (falls back to `lastUpdated`,
        // which is what older CP leads recorded). This keeps CP leads in the
        // Assigned / Won / Site-Visit counts under Today/Week/Month filters.
        const assignedAtMs = (lead) => toMillis(lead.assignedAt || lead.createdAt);
        const changedAtMs = (lead) => toMillis(lead.updatedAt || lead.lastUpdated);

        // Filter leads by time window if specified (for Assigned count)
        const filteredLeads = windowStartMs == null
          ? allAssignedLeads
          : allAssignedLeads.filter(lead => assignedAtMs(lead) >= windowStartMs);

        const assignedCount = filteredLeads.length;
        console.log('Executive', user.name, 'has', assignedCount, 'assigned leads (incl. CP)');

        // Won = only Won leads, filtered by when status was changed
        const wonLeads = allAssignedLeads.filter(lead => lead.status === 'Won');
        const wonCount = windowStartMs == null
          ? wonLeads.length
          : wonLeads.filter(lead => changedAtMs(lead) >= windowStartMs).length;

        // Site Visits = number of the executive's leads currently at the
        // "Site Visit" status, filtered by when status was changed
        const siteVisitLeads = allAssignedLeads.filter(lead => lead.status === 'Site Visit');
        const siteVisitCount = windowStartMs == null
          ? siteVisitLeads.length
          : siteVisitLeads.filter(lead => changedAtMs(lead) >= windowStartMs).length;
        // Collect the timestamps of "Call" follow-ups from ALL assigned leads
        // (not filtered by lead creation time) so the dashboard can filter
        // call activity by Today / This Week / This Month based on follow-up timestamp.
        const callEvents = [];
        allAssignedLeads.forEach(lead => {
          (lead.followUpHistory || []).forEach(f => {
            if (!f.createdAt) return;
            if (f.type === 'Call') callEvents.push(f.createdAt);
          });
        });

        return {
          ...user,
          totalLeadsAssigned: assignedCount,
          leadsWon: wonCount,
          callsMade: callEvents.length,
          siteVisits: siteVisitCount,
          callEvents
        };
      } catch (error) {
        console.error('Error calculating counts for user:', user.name, error);
        return user;
      }
    }));
    
    console.log('Fetched executives with actual counts:', usersWithActualCounts.map(u => ({ name: u.name, totalLeadsAssigned: u.totalLeadsAssigned, leadsWon: u.leadsWon })));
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
    // Get direct leads
    const snapshot = await getDocs(collection(db, 'leads'));
    const leads = snapshot.docs.map(doc => doc.data());
    
    // Get CP leads
    let cpLeads = [];
    try {
      const cpSnapshot = await getDocs(collection(db, 'cpLeads'));
      cpLeads = cpSnapshot.docs.map(doc => doc.data());
    } catch (e) {
      console.log('cpLeads aggregation skipped for statistics:', e?.message);
    }
    
    // Combine both lead types
    const allLeads = [...leads, ...cpLeads];
    
    const stats = {
      total: allLeads.length,
      new: allLeads.filter(l => l.status === 'New').length,
      hot: allLeads.filter(l => l.status === 'Hot').length,
      cold: allLeads.filter(l => l.status === 'Cold').length,
      warm: allLeads.filter(l => l.status === 'Warm').length,
      siteVisit: allLeads.filter(l => l.status === 'Site Visit').length,
      rnr: allLeads.filter(l => l.status === 'RNR').length,
      won: allLeads.filter(l => l.status === 'Won').length,
      lost: allLeads.filter(l => l.status === 'Lost').length,
      assigned: allLeads.filter(l => l.assignedTo).length,
      unassigned: allLeads.filter(l => !l.assignedTo).length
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
