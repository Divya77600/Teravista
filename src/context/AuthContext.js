import React, { createContext, useContext, useState, useEffect } from 'react';
import { auth, db } from '../../firebaseConfig';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { doc, getDoc, updateDoc, query, collection, getDocs, where, addDoc } from 'firebase/firestore';
import { registerAndSavePushToken } from '../services/notifications';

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
        setUser(currentUser);
        
        try {
          // Try to get user document by UID (since createUser uses addDoc, not doc with UID)
          const q = query(collection(db, 'users'), where('uid', '==', currentUser.uid));
          const snapshot = await getDocs(q);
          
          if (snapshot.empty) {
            console.log('User document does not exist, creating one with Admin role');
            // Create user document with Admin role
            const newUserRef = await addDoc(collection(db, 'users'), {
              uid: currentUser.uid,
              email: currentUser.email,
              role: 'Admin',
              name: currentUser.email?.split('@')[0] || 'Admin',
              phone: '',
              createdAt: new Date(),
              totalLeadsAssigned: 0,
              leadsClosed: 0,
              leadsWon: 0,
              leadsLost: 0
            });
            console.log('User document created successfully');
            setUserRole('Admin');
            setUserData({ uid: currentUser.uid, email: currentUser.email, role: 'Admin', name: currentUser.email?.split('@')[0] || 'Admin' });
          } else {
            const doc = snapshot.docs[0];
            const data = doc.data();
            console.log('User data retrieved:', data);
            console.log('User role:', data.role);
            
            // If role is missing, set it to Admin
            if (!data.role) {
              console.log('User role is missing, setting to Admin');
              await updateDoc(doc.ref, { role: 'Admin' });
              data.role = 'Admin';
            }
            
            setUserRole(data.role);
            setUserData(data);

            // Register this device for push so the executive receives
            // "lead assigned" notifications. Runs in the background.
            if (data.role === 'Executive') {
              registerAndSavePushToken(currentUser.uid).catch((e) =>
                console.log('Push registration failed:', e?.message)
              );
            }
          }
        } catch (error) {
          console.error('Error fetching user data:', error);
          console.error('Error details:', error.code, error.message);
          // Don't set user to null on error, just set role to null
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
      await signOut(auth);
      // Clear local state immediately
      setUser(null);
      setUserRole(null);
      setUserData(null);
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
