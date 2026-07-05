import { collection, query, where, getDocs } from 'firebase/firestore';
import { db } from '../../firebaseConfig';

/**
 * Send a "New Lead Assigned" push to an executive by looking up their saved
 * Expo push token and POSTing to the Expo push service directly from the app.
 * No backend / Cloud Function required. The remote push is still delivered by
 * FCM/APNs, so the recipient gets it in foreground, background, or killed state.
 *
 * Fire-and-forget: never throws (assignment must not fail if push fails).
 */
export const sendLeadAssignedPush = async (uid, lead) => {
  try {
    if (!uid) return;

    const snap = await getDocs(query(collection(db, 'users'), where('uid', '==', uid)));
    if (snap.empty) return;

    const token = snap.docs[0].data().expoPushToken;
    if (!token) return;

    const message = {
      to: token,
      sound: 'default',
      title: 'New Lead Assigned',
      body: `${lead?.name || 'A new lead'} has been assigned to you.`,
      data: { screen: 'MyLeads' },
      channelId: 'default',
      priority: 'high',
    };

    await fetch('https://exp.host/--/api/v2/push/send', {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(message),
    });
  } catch (error) {
    console.log('Push send failed:', error?.message);
  }
};
