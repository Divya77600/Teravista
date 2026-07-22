// Executive attendance via a manual Check-In / Check-Out button on the dashboard.
// Each in/out is recorded only when the executive is within the office geofence
// (OFFICE_LOCATION.radiusM). Executives may check in/out any number of times per
// day; every recorded event is appended to today's `sessions` array, and the
// latest login/logout times are mirrored to top-level fields for the admin view.

import * as Location from 'expo-location';
import { doc, getDoc, setDoc, updateDoc, arrayUnion, collection, query, where, orderBy, getDocs, serverTimestamp, Timestamp } from 'firebase/firestore';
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

// Resolve the device's current position and its distance to the office.
// Returns { ok: true, latitude, longitude, dist } when in range, otherwise
// { ok: false, status, distance? } with a reason the UI can surface.
const resolveInRangeLocation = async () => {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== 'granted') return { ok: false, status: 'no-permission' };

  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  const { latitude, longitude } = pos.coords;
  const dist = distanceMeters(latitude, longitude, OFFICE_LOCATION.lat, OFFICE_LOCATION.lng);

  if (dist > OFFICE_LOCATION.radiusM) {
    return { ok: false, status: 'out-of-range', distance: dist };
  }
  return { ok: true, latitude, longitude, dist };
};

// Today's attendance state for the dashboard button.
// Returns { checkedIn, loginTime, logoutTime } — checkedIn drives the label.
export const getTodayAttendance = async (uid) => {
  try {
    if (!uid) return { checkedIn: false };
    const snap = await getDoc(attendanceRef(uid, localDateStr()));
    if (!snap.exists()) return { checkedIn: false };
    const data = snap.data();
    return {
      checkedIn: !!data.checkedIn,
      loginTime: data.loginTime || null,
      logoutTime: data.logoutTime || null,
    };
  } catch (e) {
    console.log('getTodayAttendance failed:', e?.message);
    return { checkedIn: false };
  }
};

// Manual check-in. Records the time only when in range. Never throws.
// Returns { status: 'checked-in' | 'out-of-range' | 'no-permission' | 'error', distance? }.
export const recordCheckIn = async (executive) => {
  try {
    const uid = executive?.uid;
    if (!uid) return { status: 'skipped' };

    const loc = await resolveInRangeLocation();
    if (!loc.ok) return { status: loc.status, distance: loc.distance };

    const date = localDateStr();
    const ref = attendanceRef(uid, date);
    // Client timestamp for the session entry (serverTimestamp() is not allowed
    // inside arrayUnion); loginTime top-level still uses the server clock.
    const at = Timestamp.now();

    await setDoc(
      ref,
      {
        executiveId: uid,
        executiveName: executive.name || '',
        date,
        checkedIn: true,
        loginTime: serverTimestamp(),
        loginLat: loc.latitude,
        loginLng: loc.longitude,
        loginDistanceM: Math.round(loc.dist),
        createdAt: serverTimestamp(),
        sessions: arrayUnion({
          type: 'in',
          at,
          lat: loc.latitude,
          lng: loc.longitude,
          distanceM: Math.round(loc.dist),
        }),
      },
      { merge: true }
    );
    console.log('Attendance: checked in for', date);
    return { status: 'checked-in' };
  } catch (e) {
    console.log('recordCheckIn failed:', e?.message);
    return { status: 'error' };
  }
};

// Manual check-out. Records the time only when in range. Never throws.
// Returns { status: 'checked-out' | 'out-of-range' | 'no-permission' | 'error', distance? }.
export const recordCheckOut = async (executive) => {
  try {
    const uid = typeof executive === 'string' ? executive : executive?.uid;
    if (!uid) return { status: 'skipped' };

    const loc = await resolveInRangeLocation();
    if (!loc.ok) return { status: loc.status, distance: loc.distance };

    const date = localDateStr();
    const ref = attendanceRef(uid, date);
    const at = Timestamp.now();

    await setDoc(
      ref,
      {
        executiveId: uid,
        date,
        checkedIn: false,
        logoutTime: serverTimestamp(),
        logoutLat: loc.latitude,
        logoutLng: loc.longitude,
        logoutDistanceM: Math.round(loc.dist),
        sessions: arrayUnion({
          type: 'out',
          at,
          lat: loc.latitude,
          lng: loc.longitude,
          distanceM: Math.round(loc.dist),
        }),
      },
      { merge: true }
    );
    console.log('Attendance: checked out for', date);
    return { status: 'checked-out' };
  } catch (e) {
    console.log('recordCheckOut failed:', e?.message);
    return { status: 'error' };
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
