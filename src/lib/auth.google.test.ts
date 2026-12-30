import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  signInWithPopup: vi.fn(),
  signInWithEmailAndPassword: vi.fn(),
  linkWithCredential: vi.fn(),
  signOut: vi.fn(),
  onAuthStateChanged: vi.fn(),
  credentialFromError: vi.fn(),
  getDoc: vi.fn(),
  runTransaction: vi.fn(),
  setDoc: vi.fn(),
  doc: vi.fn((_db: unknown, _col: string, uid: string) => ({ uid })),
  auth: { currentUser: null as unknown },
}));

vi.mock('./firebase', () => ({ db: {}, auth: mocks.auth, firebaseEnabled: true }));
vi.mock('./adminIdentity', () => ({ ADMIN_EMAIL: 'admin@example.com', isAdminIdentity: () => false }));
vi.mock('firebase/firestore', () => ({ collection: vi.fn(), doc: mocks.doc, getDoc: mocks.getDoc, setDoc: mocks.setDoc, runTransaction: mocks.runTransaction }));
vi.mock('firebase/auth', () => ({
  createUserWithEmailAndPassword: vi.fn(),
  GoogleAuthProvider: class {
    setCustomParameters = vi.fn();
    static credentialFromError = mocks.credentialFromError;
  },
  linkWithCredential: mocks.linkWithCredential,
  onAuthStateChanged: mocks.onAuthStateChanged,
  sendEmailVerification: vi.fn(),
  sendPasswordResetEmail: vi.fn(),
  signInWithEmailAndPassword: mocks.signInWithEmailAndPassword,
  signInWithPopup: mocks.signInWithPopup,
  signOut: mocks.signOut,
  updatePassword: vi.fn(),
  updateProfile: vi.fn(),
}));

import { authErrorMessage, GoogleLinkRequiredError, linkGoogleCredential, observeAuth, signInWithGoogle } from './auth';

function fakeUser(overrides: Record<string, unknown> = {}) {
  return {
    uid: 'uid-1', email: 'student@example.com', emailVerified: true,
    displayName: 'طالب جديد', photoURL: 'https://example.com/p.png',
    getIdTokenResult: vi.fn(async () => ({ claims: {} })),
    ...overrides,
  };
}
const missingProfile = { exists: () => false, data: () => undefined };
const existingProfile = { exists: () => true, data: () => ({ name: 'قديم', academicLevel: 3 }) };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.currentUser = null;
  mocks.signOut.mockResolvedValue(undefined);
  mocks.setDoc.mockResolvedValue(undefined);
  mocks.runTransaction.mockImplementation(async (_db: unknown, fn: (tx: unknown) => Promise<void>) => fn({ get: mocks.getDoc, set: mocks.setDoc }));
});

describe('signInWithGoogle', () => {
  it('creates users/{uid} once for a new Google student', async () => {
    const user = fakeUser();
    mocks.signInWithPopup.mockImplementation(async () => { mocks.auth.currentUser = user; return { user }; });
    mocks.getDoc.mockResolvedValue(missingProfile);
    const result = await signInWithGoogle(2);
    expect(result.uid).toBe('uid-1');
    expect(mocks.setDoc).toHaveBeenCalledTimes(1);
    expect(mocks.setDoc.mock.calls[0][1]).toMatchObject({ email: 'student@example.com', academicLevel: 2, emailVerified: true });
  });

  it('does not overwrite an existing profile for a returning student', async () => {
    mocks.signInWithPopup.mockImplementation(async () => { const user = fakeUser(); mocks.auth.currentUser = user; return { user }; });
    mocks.getDoc.mockResolvedValue(existingProfile);
    await signInWithGoogle(5);
    expect(mocks.setDoc).not.toHaveBeenCalled();
  });

  it('signs out and refuses a blocked student', async () => {
    mocks.signInWithPopup.mockImplementation(async () => { const user = fakeUser(); mocks.auth.currentUser = user; return { user }; });
    mocks.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ blocked: true }) });
    await expect(signInWithGoogle()).rejects.toThrow('تم حظر هذا الحساب');
    expect(mocks.signOut).toHaveBeenCalled();
    expect(mocks.setDoc).not.toHaveBeenCalled();
  });

  it('surfaces a link-required error for an existing email/password account', async () => {
    const credential = { providerId: 'google.com' };
    mocks.credentialFromError.mockReturnValue(credential);
    mocks.signInWithPopup.mockRejectedValue({ code: 'auth/account-exists-with-different-credential', customData: { email: 'Student@Example.com' } });
    const error = await signInWithGoogle().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GoogleLinkRequiredError);
    expect((error as GoogleLinkRequiredError).email).toBe('student@example.com');
    expect((error as GoogleLinkRequiredError).credential).toBe(credential);
  });

  it('links Google to the existing email account without a duplicate profile', async () => {
    const user = fakeUser();
    mocks.signInWithEmailAndPassword.mockImplementation(async () => { mocks.auth.currentUser = user; return { user }; });
    mocks.linkWithCredential.mockResolvedValue({ user });
    mocks.getDoc.mockResolvedValue(existingProfile);
    const credential = { providerId: 'google.com' } as never;
    await linkGoogleCredential('student@example.com', 'secret1', credential);
    expect(mocks.linkWithCredential).toHaveBeenCalledWith(user, credential);
    expect(mocks.setDoc).not.toHaveBeenCalled();
  });

  it('is silent through the full signInWithGoogle path on popup cancel', async () => {
    mocks.signInWithPopup.mockRejectedValue({ code: 'auth/popup-closed-by-user' });
    const error = await signInWithGoogle().catch((e: unknown) => e) as Error;
    expect(authErrorMessage(error)).toBe('');
  });

  it('translates popup and provider errors to Arabic, silent on cancel', () => {
    expect(authErrorMessage({ code: 'auth/popup-closed-by-user' })).toBe('');
    expect(authErrorMessage({ code: 'auth/popup-blocked' })).toContain('حظر نافذة قوقل');
    expect(authErrorMessage({ code: 'auth/operation-not-allowed' })).toContain('غير مفعّلة بعد');
    expect(authErrorMessage(new Error('raw english failure'))).not.toContain('raw english');
  });
});

describe('observeAuth', () => {
  it('signs out a blocked restored session and reports null', async () => {
    const user = fakeUser();
    mocks.auth.currentUser = user;
    mocks.getDoc.mockResolvedValue({ exists: () => true, data: () => ({ blocked: true }) });
    let listener: ((u: unknown) => Promise<void>) | undefined;
    mocks.onAuthStateChanged.mockImplementation((_auth: unknown, cb: typeof listener) => { listener = cb; return () => undefined; });
    const callback = vi.fn();
    observeAuth(callback);
    await listener?.(user);
    expect(mocks.signOut).toHaveBeenCalled();
    expect(callback).toHaveBeenCalledWith(null);
  });
});
