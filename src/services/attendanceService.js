// Executive attendance via geolocation.
// A check-in is recorded the first time an executive is active for the day AND
// within the office geofence. Check-out is recorded on logout. Login itself is
// never blocked by location — these are silent, best-effort side effects.

import * as Location from 'expo-location';
import { doc, getDoc, setDoc, updateDoc, collection, query, where, orderBy, getDocs, serverTimestamp } from 'firebase/firestore';
import { db } from '../../firebaseConfig';
import { OFFICE_LOCATION } from '../constants/constants';

// Local YYYY-MM-DD (attendance is keyed on the device's local calendar day).
export const localDateStr = (d = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

// Great-circle distance in metres between two lat/lng points.
const distanceMeters = (lat1, lng1, lat2, lng2) => {
  const R = 6371000;
  const toRad = (x) => (x * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
};

const attendanceRef = (uid, date) => doc(db, 'attendance', `${uid}_${date}`);

// Record the executive's first in-range check-in for today. No-op if already
// checked in, if permission is denied, or if out of range. Never throws.
export const recordCheckIn = async (executive) => {
  try {
    const uid = executive?.uid;
    if (!uid) return { status: 'skipped' };

    const date = localDateStr();
    const ref = attendanceRef(uid, date);

    // Already checked in today → don't ask for location again.
    const existing = await getDoc(ref);
    if (existing.exists()) return { status: 'already' };

    const perm = await Location.requestForegroundPermissionsAsync();
    if (perm.status !== 'granted') return { status: 'no-permission' };

    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    const { latitude, longitude } = pos.coords;
    const dist = distanceMeters(latitude, longitude, OFFICE_LOCATION.lat, OFFICE_LOCATION.lng);

    if (dist > OFFICE_LOCATION.radiusM) {
      console.log('Attendance: out of range (', Math.round(dist), 'm) — not recording');
      return { status: 'out-of-range', distance: dist };
    }

    await setDoc(
      ref,
      {
        executiveId: uid,
        executiveName: executive.name || '',
        date,
        loginTime: serverTimestamp(),
        loginLat: latitude,
        loginLng: longitude,
        loginDistanceM: Math.round(dist),
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );
    console.log('Attendance: checked in for', date);
    return { status: 'checked-in' };
  } catch (e) {
    console.log('recordCheckIn skipped:', e?.message);
    return { status: 'error' };
  }
};

// Record logout time on today's record (only if the executive checked in today).
export const recordCheckOut = async (uid) => {
  try {
    if (!uid) return;
    const ref = attendanceRef(uid, localDateStr());
    const snap = await getDoc(ref);
    if (!snap.exists()) return; // never checked in today → nothing to close out
    await updateDoc(ref, { logoutTime: serverTimestamp() });
    console.log('Attendance: checked out');
  } catch (e) {
    console.log('recordCheckOut skipped:', e?.message);
  }
};

// Admin: fetch attendance records on/after `sinceDate` (YYYY-MM-DD), newest first.
export const getAttendanceSince = async (sinceDate) => {
  const q = query(
    collection(db, 'attendance'),
    where('date', '>=', sinceDate),
    orderBy('date', 'desc')
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
};
