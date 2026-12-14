export async function getAdminApp() {
  const { cert, getApps, getApp, initializeApp } = await import('firebase-admin/app');
  if (getApps().length) return getApp();
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = normalizeFirebasePrivateKey(process.env.FIREBASE_PRIVATE_KEY);
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Firebase Admin is not configured on the server.');
  }
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}

export function normalizeFirebasePrivateKey(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let key = raw.trim();
  if (!key) return undefined;
  if ((key.startsWith('"') && key.endsWith('"')) || (key.startsWith("'") && key.endsWith("'"))) {
    key = key.slice(1, -1).trim();
  }
  if (key.startsWith('{')) {
    try {
      const parsed = JSON.parse(key) as { private_key?: unknown };
      if (typeof parsed.private_key === 'string') key = parsed.private_key;
    } catch {
      // Keep the original string; Firebase Admin will report invalid key material.
    }
  }
  return key
    .replace(/\\\\r\\\\n/g, '\n')
    .replace(/\\r\\n/g, '\n')
    .replace(/\\\\n/g, '\n')
    .replace(/\\n/g, '\n')
    .replace(/\r\n/g, '\n')
    .trim();
}

export type VerifiedIdentity = { uid: string; isAdmin: boolean };
const ADMIN_EMAIL = 'knozsupport@gmail.com';

export async function requireIdentity(req: { headers?: Record<string, string | string[] | undefined> }): Promise<VerifiedIdentity> {
  const raw = req.headers?.authorization;
  const authorization = Array.isArray(raw) ? raw[0] : raw;
  if (!authorization?.startsWith('Bearer ')) throw new Error('Authentication required.');
  const { getAuth } = await import('firebase-admin/auth');
  const decoded = await getAuth(await getAdminApp()).verifyIdToken(authorization.slice(7));
  const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
  return { uid: decoded.uid, isAdmin: decoded.admin === true || email === ADMIN_EMAIL };
}

export async function requireActiveSubscription(uid: string) {
  const { getFirestore } = await import('firebase-admin/firestore');
  const snapshot = await getFirestore(await getAdminApp()).doc(`subscriptions/${uid}`).get();
  if (!snapshot.exists) throw new Error('Active subscription required.');
  const data = snapshot.data() as { status?: unknown; endsAt?: unknown };
  const endsAt = data.endsAt instanceof Date
    ? data.endsAt.getTime()
    : data.endsAt && typeof data.endsAt === 'object' && 'toMillis' in data.endsAt && typeof (data.endsAt as { toMillis?: unknown }).toMillis === 'function'
      ? (data.endsAt as { toMillis: () => number }).toMillis()
      : new Date(String(data.endsAt || '')).getTime();
  if (data.status !== 'active' || !Number.isFinite(endsAt) || endsAt < Date.now()) throw new Error('Active subscription required.');
}
