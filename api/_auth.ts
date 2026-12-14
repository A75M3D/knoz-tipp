import { cert, getApps, getApp, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';

export function getAdminApp() {
  if (getApps().length) return getApp();
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
  if (!projectId || !clientEmail || !privateKey) {
    throw new Error('Firebase Admin is not configured on the server.');
  }
  return initializeApp({ credential: cert({ projectId, clientEmail, privateKey }) });
}

export type VerifiedIdentity = { uid: string; isAdmin: boolean };

export async function requireIdentity(req: { headers?: Record<string, string | string[] | undefined> }): Promise<VerifiedIdentity> {
  const raw = req.headers?.authorization;
  const authorization = Array.isArray(raw) ? raw[0] : raw;
  if (!authorization?.startsWith('Bearer ')) throw new Error('Authentication required.');
  const decoded = await getAuth(getAdminApp()).verifyIdToken(authorization.slice(7));
  return { uid: decoded.uid, isAdmin: decoded.admin === true };
}

export async function requireActiveSubscription(uid: string) {
  const snapshot = await getFirestore(getAdminApp()).doc(`subscriptions/${uid}`).get();
  if (!snapshot.exists) throw new Error('Active subscription required.');
  const data = snapshot.data() as { status?: unknown; endsAt?: unknown };
  const endsAt = data.endsAt instanceof Date ? data.endsAt.getTime() : new Date(String(data.endsAt || '')).getTime();
  if (data.status !== 'active' || !Number.isFinite(endsAt) || endsAt < Date.now()) throw new Error('Active subscription required.');
}
