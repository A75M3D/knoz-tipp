export async function getAdminApp() {
  const { cert, getApps, getApp, initializeApp } = await import('firebase-admin/app');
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
  const { getAuth } = await import('firebase-admin/auth');
  const decoded = await getAuth(await getAdminApp()).verifyIdToken(authorization.slice(7));
  return { uid: decoded.uid, isAdmin: decoded.admin === true };
}

export async function requireActiveSubscription(uid: string) {
  const { getFirestore } = await import('firebase-admin/firestore');
  const snapshot = await getFirestore(await getAdminApp()).doc(`subscriptions/${uid}`).get();
  if (!snapshot.exists) throw new Error('Active subscription required.');
  const data = snapshot.data() as { status?: unknown; endsAt?: unknown };
  const endsAt = data.endsAt instanceof Date ? data.endsAt.getTime() : new Date(String(data.endsAt || '')).getTime();
  if (data.status !== 'active' || !Number.isFinite(endsAt) || endsAt < Date.now()) throw new Error('Active subscription required.');
}
