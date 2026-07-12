/**
 * Bulk-change Admin / Executive login emails (Firebase Admin SDK).
 *
 * The Firebase Console can't edit a user's email, so this script does it:
 *  - updates the Firebase AUTHENTICATION email (this is the LOGIN email)
 *  - keeps the Firestore `users` doc `email` field in sync
 *
 * ── SETUP ─────────────────────────────────────────────────────────────
 * 1. In this `scripts/` folder run:  npm init -y && npm install firebase-admin
 * 2. Put your Firebase service-account key file here as `serviceAccount.json`
 *    (Firebase Console → Project settings → Service accounts → Generate new
 *     private key). Keep it private — do NOT commit it.
 *
 * ── USAGE ─────────────────────────────────────────────────────────────
 * A) See all Admin/Executive accounts first (leave CHANGES empty):
 *        node updateUserEmails.js
 *    It prints each account's current email, role and uid.
 *
 * B) Fill in the CHANGES list below (current email → new email), then run:
 *        node updateUserEmails.js
 *    It updates each one and reports success/failure.
 */

const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const { getFirestore } = require('firebase-admin/firestore');
const serviceAccount = require('./serviceAccount.json');

initializeApp({ credential: cert(serviceAccount) });
const auth = getAuth();
const db = getFirestore();

// ─────────────────────────────────────────────────────────────────────
// Fill this in: one entry per account you want to change.
// `current` = the account's CURRENT login email (see the list mode output).
// `next`    = the new login email.
const CHANGES = [
  { current: 'tera@gmail.com',        next: 'tejas@mjrealtyvillas.com' },        // Admin
  { current: 'executive@gmail.com',   next: 'mansi@mjrealtyvillas.com' },        // Executive 1
  { current: 'executive2@gmail.com',  next: 'preetidangwal@mjrealtyvillas.com' }, // Executive 2
  { current: 'executive1@gmail.com',  next: 'sairam@mjrealtyvillas.com' },       // Executive 3
];
// ─────────────────────────────────────────────────────────────────────

// List every Admin/Executive account (from the Firestore `users` collection).
async function listInternalUsers() {
  const snap = await db.collection('users').get();
  const rows = [];
  snap.forEach((doc) => {
    const d = doc.data();
    if (d.role === 'Admin' || d.role === 'Executive') {
      rows.push({ role: d.role, email: d.email || '(none)', uid: d.uid || doc.id, name: d.name || '' });
    }
  });
  rows.sort((a, b) => (a.role + a.name).localeCompare(b.role + b.name));
  console.log(`\nFound ${rows.length} Admin/Executive account(s):\n`);
  rows.forEach((r) => console.log(`  [${r.role}] ${r.name.padEnd(16)} ${r.email.padEnd(34)} uid=${r.uid}`));
  console.log('\nTo change emails, fill in the CHANGES array at the top of this file (current → next) and run again.\n');
}

async function applyChanges() {
  console.log(`\nApplying ${CHANGES.length} email change(s)...\n`);
  for (const c of CHANGES) {
    try {
      const user = await auth.getUserByEmail(c.current);
      await auth.updateUser(user.uid, { email: c.next });      // ← LOGIN email
      await db.collection('users').doc(user.uid).set({ email: c.next }, { merge: true }); // display field
      console.log(`  ✓ ${c.current}  →  ${c.next}`);
    } catch (e) {
      console.error(`  ✗ ${c.current}  →  ${c.next}   (${e.code || e.message})`);
    }
  }
  console.log('\nDone. Log in with the NEW emails (passwords are unchanged).\n');
}

(async () => {
  if (CHANGES.length === 0) {
    await listInternalUsers();
  } else {
    await applyChanges();
  }
  process.exit(0);
})();
