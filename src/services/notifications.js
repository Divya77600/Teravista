import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import { collection, query, where, getDocs, updateDoc } from 'firebase/firestore';
import { db } from '../../firebaseConfig';

// Show notifications while the app is in the foreground too.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

const getProjectId = () =>
  Constants?.expoConfig?.extra?.eas?.projectId ||
  Constants?.easConfig?.projectId ||
  '774ccd03-c01b-45f5-94ff-eb9d18b1a48a';

/**
 * Ask for permission and return the Expo push token for this device.
 * Returns null on a simulator/emulator or when permission is denied.
 */
export const registerForPushNotificationsAsync = async () => {
  if (!Device.isDevice) {
    console.log('Push notifications require a physical device.');
    return null;
  }

  // Android needs a notification channel for heads-up notifications.
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync('default', {
      name: 'Default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#007AFF',
    });
  }

  const { status: existing } = await Notifications.getPermissionsAsync();
  let finalStatus = existing;
  if (existing !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }
  if (finalStatus !== 'granted') {
    console.log('Push notification permission not granted.');
    return null;
  }

  try {
    const tokenResponse = await Notifications.getExpoPushTokenAsync({
      projectId: getProjectId(),
    });
    return tokenResponse.data;
  } catch (error) {
    console.error('Error getting Expo push token:', error);
    return null;
  }
};

/**
 * Persist the push token on the user's Firestore document (matched by uid),
 * so the backend can send pushes to this executive.
 */
export const savePushToken = async (uid, token) => {
  if (!uid || !token) return;
  try {
    const snapshot = await getDocs(query(collection(db, 'users'), where('uid', '==', uid)));
    if (!snapshot.empty) {
      await updateDoc(snapshot.docs[0].ref, {
        expoPushToken: token,
        pushTokenPlatform: Platform.OS,
      });
      console.log('Saved push token for user', uid);
    }
  } catch (error) {
    console.error('Error saving push token:', error);
  }
};

/**
 * Register for push and save the token in one call. Safe to call on every login.
 */
export const registerAndSavePushToken = async (uid) => {
  const token = await registerForPushNotificationsAsync();
  if (token) {
    await savePushToken(uid, token);
  }
  return token;
};
