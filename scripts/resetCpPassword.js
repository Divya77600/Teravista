/**
 * Reset a user's password via the Firebase Admin SDK (service account).
 *
 * Unlike the client app, the Admin SDK can act on ANY account in the project,
 * so this works for Channel Partners, Executives and Admins alike.
 *
 * ── SETUP (already done in this folder) ───────────────────────────────
 *   serviceAccount.json present, `firebase-admin` installed.
 *
 * ── USAGE ─────────────────────────────────────────────────────────────
 * A) Generate a password-reset LINK (recommended — the user sets their own
 *    password; you never handle it). Prints a link you can send them:
 *        node resetCpPassword.js naveenjain@comparenest.com
 *
 * B) Set a NEW password DIRECTLY (you choose it, then tell the user).
 *    Password must be at least 6 characters:
 *        node resetCpPassword.js naveenjain@comparenest.com 'TempPass#2026'
 */

const { initializeApp, cert } = require('firebase-admin/app');
const { getAuth } = require('firebase-admin/auth');
const serviceAccount = require('./teravistacrm-firebase-adminsdk-fbsvc-aec4fdf1b3.json');

initializeApp({ credential: cert(serviceAccount) });
const auth = getAuth();

async function main() {
  const email = process.argv[2];
  const newPassword = process.argv[3];

  if (!email) {
    console.error('Usage: node resetCpPassword.js <email> [newPassword]');
    process.exit(1);
  }

  // Confirm the account exists first, and show who we're touching.
  let userRecord;
  try {
    userRecord = await auth.getUserByEmail(email);
  } catch (e) {
    if (e.code === 'auth/user-not-found') {
      console.error(`No Firebase Auth account found for ${email}.`);
      console.error('Double-check the exact login email (it must match Authentication → Users).');
    } else {
      console.error('Lookup failed:', e.message);
    }
    process.exit(1);
  }

  console.log('Account found:');
  console.log('  uid:      ', userRecord.uid);
  console.log('  email:    ', userRecord.email);
  console.log('  disabled: ', userRecord.disabled);
  console.log('  provider: ', userRecord.providerData.map((p) => p.providerId).join(', ') || '(none)');
  console.log('');

  if (newPassword) {
    // Mode B: set the password directly.
    if (newPassword.length < 6) {
      console.error('New password must be at least 6 characters.');
      process.exit(1);
    }
    await auth.updateUser(userRecord.uid, { password: newPassword });
    console.log(`✅ Password updated for ${email}.`);
    console.log('   Share it with the user securely and ask them to change it after logging in.');
  } else {
    // Mode A: generate a reset link the user can open to set their own password.
    const link = await auth.generatePasswordResetLink(email);
    console.log('✅ Password reset link generated. Send this to the user:');
    console.log('');
    console.log(link);
    console.log('');
    console.log('   The link opens a Firebase-hosted page where they set a new password.');
  }
}

main()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('Error:', e.message);
    process.exit(1);
  });
