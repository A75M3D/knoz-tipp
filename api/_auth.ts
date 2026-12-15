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

export function isAdminIdentity(decoded: { admin?: unknown; email?: unknown; email_verified?: unknown }) {
  const email = typeof decoded.email === 'string' ? decoded.email.trim().toLowerCase() : '';
  return decoded.admin === true || (decoded.email_verified === true && email === ADMIN_EMAIL);
}

export async function requireIdentity(req: { headers?: Record<string, string | string[] | undefined> }): Promise<VerifiedIdentity> {
  const raw = req.headers?.authorization;
  const authorization = Array.isArray(raw) ? raw[0] : raw;
  if (!authorization?.startsWith('Bearer ')) throw new Error('Authentication required.');
  const { getAuth } = await import('firebase-admin/auth');
  const decoded = await getAuth(await getAdminApp()).verifyIdToken(authorization.slice(7));
  return { uid: decoded.uid, isAdmin: isAdminIdentity(decoded) };
}

export async function requireActiveSubscription(uid: string) {
  const { getFirestore } = await import('firebase-admin/firestore');
  const snapshot = await getFirestore(await getAdminApp()).doc(`subscriptions/${uid}`).get();
  if (!snapshot.exists) throw new Error('Active subscription required.');
  if (!isActiveSubscriptionData(snapshot.data() as { status?: unknown; startsAt?: unknown; endsAt?: unknown })) throw new Error('Active subscription required.');
}

function timestampMillis(value: unknown): number | null {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    const result = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(result) ? result : null;
  }
  if (typeof value === 'string' || typeof value === 'number') {
    const result = new Date(value).getTime();
    return Number.isFinite(result) ? result : null;
  }
  return null;
}

export function isActiveSubscriptionData(data: { status?: unknown; startsAt?: unknown; endsAt?: unknown }, now = Date.now()) {
  if (data.status !== 'active') return false;
  const startsAt = timestampMillis(data.startsAt);
  const endsAt = timestampMillis(data.endsAt);
  return startsAt !== null && startsAt <= now && endsAt !== null && endsAt > now;
}
