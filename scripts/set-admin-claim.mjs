// One-time helper: give (or remove) the `admin` custom claim for an account.
//
// Usage (run from a temporary folder, NOT committed to the app dependencies):
//   npm init -y && npm i firebase-admin
//   set GOOGLE_APPLICATION_CREDENTIALS=path/to/service-account.json   (Windows)
//   export GOOGLE_APPLICATION_CREDENTIALS=path/to/service-account.json (macOS/Linux)
//   node set-admin-claim.mjs admin@example.com            -> grant admin
//   node set-admin-claim.mjs admin@example.com --verify   -> grant admin and mark the email verified
//   node set-admin-claim.mjs admin@example.com --revoke   -> remove admin
//
// The service-account JSON is a secret: never commit it. After running, sign out and
// sign in again so the new claim reaches your ID token.
import { readFileSync } from 'node:fs';
import admin from 'firebase-admin';

const [email, ...flags] = process.argv.slice(2);
const keyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (!email || !keyPath) {
  console.error('Usage: GOOGLE_APPLICATION_CREDENTIALS=<service-account.json> node set-admin-claim.mjs <email> [--verify|--revoke]');
  process.exit(1);
}

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(readFileSync(keyPath, 'utf8'))) });

const user = await admin.auth().getUserByEmail(email.trim().toLowerCase());
const revoke = flags.includes('--revoke');
await admin.auth().setCustomUserClaims(user.uid, { ...(user.customClaims ?? {}), admin: !revoke });
if (flags.includes('--verify') && !user.emailVerified) {
  await admin.auth().updateUser(user.uid, { emailVerified: true });
}
console.log(`${revoke ? 'Removed' : 'Granted'} admin claim for uid ${user.uid}. Sign out and in again to refresh the token.`);
