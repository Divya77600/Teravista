import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth, db } from '../../firebaseConfig';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc, setDoc, deleteDoc, query, collection, getDocs, where } from 'firebase/firestore';
import { registerAndSavePushToken } from '../services/notifications';
import { migrateLegacyUserDocs } from '../services/firestoreService';

// Guarantee a canonical users/{uid} document exists. The Firestore security
// rules resolve isAdmin()/isExecutive() via get(users/{request.auth.uid}), so
// the doc id must equal the auth UID. Legacy docs were created with addDoc
// (random id + a `uid` field), which the rules can't resolve — self-heal here.
const ensureCanonicalUserDoc = async (currentUser) => {
  const uid = currentUser.uid;
  const canonicalRef = doc(db, 'users', uid);
  const canonicalSnap = await getDoc(canonicalRef);

  if (canonicalSnap.exists()) {
    const data = canonicalSnap.data();
    if (!data.role) {
      await setDoc(canonicalRef, { role: 'Admin' }, { merge: true });
      data.role = 'Admin';
    }
    return { id: uid, ...data };
  }

  // No canonical doc yet — carry over a legacy doc's data if one exists.
  const legacy = await getDocs(query(collection(db, 'users'), where('uid', '==', uid)));
  const legacyData = legacy.empty ? null : legacy.docs[0].data();

  // No canonical doc AND no legacy doc → this auth account was never provisioned
  // as internal team. It's a Channel Partner mid-registration (its
  // channelPartners/{uid} doc isn't visible yet) or an account created outside the
  // Register flow. Do NOT auto-create an Admin users doc — defaulting unknown users
  // to Admin is a privilege-escalation risk. Resolve to a null role and let the
  // navigator surface an "unprovisioned" state. Existing users are unaffected:
  // anyone who has logged in before already has a persisted users doc, handled by
  // the canonicalSnap.exists() branch above.
  if (!legacyData) {
    return { id: uid, role: null, unprovisioned: true };
  }

  // Migrate a legacy random-id doc to the canonical users/{uid} path, preserving
  // its stored role. If a legacy doc somehow has no role, leave it null rather than
  // inventing Admin.
  const data = {
    totalLeadsAssigned: 0,
    leadsClosed: 0,
    leadsWon: 0,
    leadsLost: 0,
    ...legacyData,
    uid,
    email: currentUser.email,
    name: legacyData.name || currentUser.email?.split('@')[0] || 'User',
    role: legacyData.role || null,
  };
  if (!legacyData.createdAt) data.createdAt = new Date();

  await setDoc(canonicalRef, data, { merge: true });
  return { id: uid, ...data };
};

// Locate a Channel Partner record for this user, handling both the canonical
// channelPartners/{uid} doc (new registrations) and legacy random-id docs that
// carry a `uid` field (old registrations). Self-heals legacy docs to the
// canonical path so the security rules' isChannelPartner() (exists check) works.
// Returns the CP data, or null if the user is not a Channel Partner.
const findChannelPartner = async (uid) => {
  // Only read the canonical channelPartners/{uid} document. A collection query
  // (where uid == ...) is rejected by the security rules for non-admins — the
  // channelPartners read rule allows only isAdmin() or owning that exact doc —
  // so attempting it throws permission-denied on every Admin/Executive login.
  // New registrations are keyed by uid, so getDoc is sufficient.
  const canonicalSnap = await getDoc(doc(db, 'channelPartners', uid));
  if (!canonicalSnap.exists()) {
    return null;
  }
  const data = canonicalSnap.data();

  // A Channel Partner must NOT have a users/{uid} document — an earlier buggy
  // login may have created one with role 'Admin', which would wrongly satisfy
  // isAdmin() in the security rules. Remove it (allowed: auth.uid == userId).
  try {
    const strayRef = doc(db, 'users', uid);
    const straySnap = await getDoc(strayRef);
    if (straySnap.exists()) {
      await deleteDoc(strayRef);
      console.log('Removed stray users doc for Channel Partner', uid);
    }
  } catch (e) {
    console.log('Stray users cleanup skipped:', e?.message);
  }

  return data;
};

const AuthContext = createContext();

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [userRole, setUserRole] = useState(null);
  const [loading, setLoading] = useState(true);
  const [userData, setUserData] = useState(null);
  const [isInitialized, setIsInitialized] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      console.log('Auth state changed. Current user:', currentUser?.email);
      console.log('isInitialized:', isInitialized);
      
      if (currentUser) {
        // We're about to resolve the role via async Firestore lookups. Mark as
        // loading so the navigator shows a spinner instead of briefly defaulting
        // to the Executive dashboard while userRole is still null.
        setLoading(true);
        setUser(currentUser);

        try {
          // First check if user is a Channel Partner (canonical or legacy doc).
          const cpData = await findChannelPartner(currentUser.uid);

          if (cpData) {
            // User is a Channel Partner
            console.log('Channel Partner data retrieved:', cpData);

            setUserRole('ChannelPartner');
            setUserData({
              uid: currentUser.uid,
              email: currentUser.email,
              role: 'ChannelPartner',
              name: cpData.name,
              phone: cpData.phone,
              company: cpData.company,
              status: cpData.status,
              ...cpData
            });
          } else {
            // Admin/Executive. The security rules look up users/{uid} by doc id
            // (isAdmin()/isExecutive()), so we must guarantee a canonical
            // users/{currentUser.uid} document exists. Legacy docs were created
            // with random ids (addDoc) and a `uid` field, which the rules can't
            // resolve — so self-heal on login.
            const data = await ensureCanonicalUserDoc(currentUser);
            console.log('User data retrieved:', data, 'role:', data.role);

            setUserRole(data.role);
            setUserData(data);

            // Register this device for push. Executives receive "lead assigned"
            // notifications; Admins receive "new CP lead / new CP registered"
            // notifications (sent server-side by the Apps Script). Background.
            if (data.role === 'Executive' || data.role === 'Admin') {
              registerAndSavePushToken(currentUser.uid).catch((e) =>
                console.log('Push registration failed:', e?.message)
              );
            }

            // Once an admin is signed in (and thus passes isAdmin() in the
            // rules), clean up any remaining legacy user docs so the whole
            // collection converges to canonical users/{uid}. Fire-and-forget.
            if (data.role === 'Admin') {
              migrateLegacyUserDocs().catch((e) =>
                console.log('User doc migration skipped:', e?.message)
              );
            }
          }
        } catch (error) {
          console.error('Error fetching user data:', error);
          console.error('Error details:', error.code, error.message);
          // On permission errors, still set user but with null role
          // This allows logout to work even if Firestore permissions are misconfigured
          setUserRole(null);
          setUserData(null);
        }
      } else if (isInitialized) {
        // Only clear auth state if we're properly initialized and user is actually null
        // This prevents transient auth state loss during keyboard interactions
        console.log('User logged out (intentional)');
        setUser(null);
        setUserRole(null);
        setUserData(null);
      } else {
        console.log('No current user during initialization, not clearing state');
      }
      
      // Mark as initialized after first auth state check
      setIsInitialized(true);
      setLoading(false);
    });

    return unsubscribe;
  }, []);

  const logout = async () => {
    try {
      console.log('Starting logout process...');
      // Attendance check-out is now an explicit, in-range button press on the
      // dashboard — no longer recorded automatically on logout.
      await signOut(auth);
      console.log('Firebase signOut successful');
      // Clear local state immediately
      setUser(null);
      setUserRole(null);
      setUserData(null);
      setIsInitialized(false);
      console.log('Local state cleared');
    } catch (error) {
      console.error('Error logging out:', error);
      throw error;
    }
  };

  const value = {
    user,
    userRole,
    userData,
    loading,
    logout,
    setUserRole,
    setUserData
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
};
