import { initializeApp } from 'firebase/app';
import { initializeAuth, getReactNativePersistence, getAuth, browserLocalPersistence } from 'firebase/auth';
import { getFirestore } from 'firebase/firestore';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
// import { getStorage } from 'firebase/storage'; // Storage skipped for now

// Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBRSKtNSsY78MdFK9rb4v-dqaub3Y5EWQM",
  authDomain: "teravistacrm.firebaseapp.com",
  projectId: "teravistacrm",
  // storageBucket: "teravistacrm.firebasestorage.app", // Storage skipped for now
  messagingSenderId: "181373276622",
  appId: "1:181373276622:web:69a04ffa087e8c54e81b9f",
  measurementId: "G-1D18KR0HDZ"
};

const app = initializeApp(firebaseConfig);

// Use platform-specific auth initialization
let auth;
if (Platform.OS === 'web') {
  // For web, use default auth without persistence to avoid logout issues
  auth = getAuth(app);
} else {
  // For mobile, use React Native persistence with AsyncStorage
  auth = initializeAuth(app, {
    persistence: getReactNativePersistence(AsyncStorage)
  });
}

const db = getFirestore(app);
// const storage = getStorage(app); // Storage skipped for now

export { auth, db }; // export { auth, db, storage };
