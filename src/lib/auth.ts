import { collection, doc, getDoc, runTransaction, setDoc } from 'firebase/firestore';
import { db, auth, firebaseEnabled } from './firebase';
import { createUserWithEmailAndPassword, GoogleAuthProvider, linkWithCredential, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup, signOut, updatePassword, updateProfile, type AuthCredential, type User } from 'firebase/auth';
import { isAdminIdentity } from './adminIdentity';
export { ADMIN_EMAIL } from './adminIdentity';

export type AppUser = { uid: string; email: string; name: string; photoUrl?: string; coverUrl?: string; isAdmin: boolean; blocked?: boolean; academicLevel?: number };

async function mapUser(user: User): Promise<AppUser> {
  const token = await user.getIdTokenResult();
  let academicLevel: number | undefined;
  let coverUrl: string | undefined;
  let blocked = false;
  const isAdmin = isAdminIdentity(user.email, user.emailVerified, token.claims.admin);
  if (db) {
    const profile = await getDoc(doc(db, 'users', user.uid));
    academicLevel = Number(profile.data()?.academicLevel || 0) || undefined;
    coverUrl = typeof profile.data()?.coverUrl === 'string' ? profile.data()?.coverUrl : undefined;
    blocked = Boolean(profile.data()?.blocked);
  }
  return {
    uid: user.uid,
    email: user.email ?? '',
    name: user.displayName ?? user.email?.split('@')[0] ?? 'طالب',
    photoUrl: user.photoURL ?? undefined,
    coverUrl,
    isAdmin,
    blocked,
    academicLevel,
  };
}

export class GoogleLinkRequiredError extends Error {
  readonly code = 'auth/account-exists-with-different-credential';
  constructor(readonly email: string, readonly credential: AuthCredential) {
    super('يوجد حساب بهذا البريد وكلمة مرور. أدخل كلمة المرور مرة واحدة لربط حساب قوقل به دون إنشاء حساب جديد.');
    this.name = 'GoogleLinkRequiredError';
  }
}

export function authErrorMessage(error: unknown): string {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code || '') : '';
  const messages: Record<string, string> = {
    'auth/popup-closed-by-user': '',
    'auth/cancelled-popup-request': '',
    'auth/popup-blocked': 'المتصفح حظر نافذة قوقل. اسمح بالنوافذ المنبثقة لهذا الموقع ثم حاول مرة أخرى.',
    'auth/operation-not-allowed': 'المتابعة بقوقل غير مفعّلة بعد في إعدادات المنصة. تابع بالبريد الإلكتروني حاليًا.',
    'auth/account-exists-with-different-credential': 'يوجد حساب بهذا البريد بطريقة دخول أخرى. سجّل الدخول بالبريد وكلمة المرور لربط قوقل به.',
    'auth/credential-already-in-use': 'حساب قوقل هذا مرتبط بحساب آخر بالفعل.',
    'auth/invalid-credential': 'بيانات الدخول غير صحيحة. راجع البريد وكلمة المرور وحاول مرة أخرى.',
    'auth/user-not-found': 'لا يوجد حساب بهذا البريد. أنشئ حسابًا جديدًا أو راجع البريد.',
    'auth/wrong-password': 'كلمة المرور غير صحيحة.',
    'auth/email-already-in-use': 'يوجد حساب بهذا البريد بالفعل. سجّل الدخول بدل إنشاء حساب جديد.',
    'auth/weak-password': 'كلمة المرور ضعيفة. استخدم 6 أحرف على الأقل.',
    'auth/invalid-email': 'اكتب بريدًا إلكترونيًا صحيحًا.',
    'auth/user-disabled': 'تم تعطيل هذا الحساب. تواصل مع إدارة المنصة.',
    'auth/too-many-requests': 'محاولات كثيرة في وقت قصير. انتظر قليلًا ثم حاول مرة أخرى.',
    'auth/network-request-failed': 'تعذر الاتصال بالشبكة. راجع اتصالك وحاول مرة أخرى.',
    'auth/provider-already-linked': 'حساب قوقل مرتبط بحسابك بالفعل.',
    'auth/unauthorized-domain': 'نطاق الموقع غير مصرّح له بتسجيل الدخول بقوقل بعد. تابع بالبريد الإلكتروني.',
    'auth/user-mismatch': 'بيانات الدخول لا تطابق الحساب الحالي. سجّل الخروج وحاول مرة أخرى.',
    'auth/requires-recent-login': 'لأمان حسابك، سجّل الدخول من جديد ثم أعد المحاولة.',
  };
  if (code in messages) return messages[code];
  if (error instanceof Error && error.message === '') return '';
  if (error instanceof Error && /[\u0600-\u06FF]/.test(error.message)) return error.message;
  return 'حدث خطأ أثناء تسجيل الدخول. حاول مرة أخرى.';
}

async function finalizeGoogleUser(user: User, academicLevel = 1): Promise<AppUser> {
  if (!auth || !db) throw new Error('خدمة Firebase غير مهيأة. لا يمكن تسجيل الدخول.');
  const assertCurrent = () => { if (auth?.currentUser?.uid !== user.uid) throw new Error('تغيّرت جلسة الدخول أثناء العملية. حاول مرة أخرى.'); };
  try {
    assertCurrent();
    const appUser = await mapUser(user);
    assertCurrent();
    if (appUser.blocked && !appUser.isAdmin) throw new Error('تم حظر هذا الحساب من إدارة المنصة. تواصل مع الإدارة.');
    if (!user.emailVerified && !appUser.isAdmin) {
      try { await sendEmailVerification(user); } catch { /* يمكن إعادة الإرسال من شاشة التحقق */ }
      throw new Error('البريد غير مؤكد. أرسلنا رسالة تأكيد، راجع الوارد ثم سجّل الدخول من جديد.');
    }
    const profileRef = doc(db, 'users', user.uid);
    await runTransaction(db, async (transaction) => {
      const profile = await transaction.get(profileRef);
      if (!profile.exists()) {
        transaction.set(profileRef, {
          name: user.displayName?.trim() || user.email?.split('@')[0] || 'طالب',
          email: user.email?.trim().toLowerCase() || '',
          academicLevel: Math.min(6, Math.max(1, Number(academicLevel) || 1)),
          emailVerified: user.emailVerified,
          ...(user.photoURL ? { photoUrl: user.photoURL } : {}),
          updatedAt: new Date().toISOString(),
        });
      }
    });
    assertCurrent();
    return mapUser(user);
  } catch (error) {
    if (auth?.currentUser?.uid === user.uid) { try { await signOut(auth); } catch { /* الجلسة منتهية أصلًا */ } }
    if (error instanceof Error && /[\u0600-\u06FF]/.test(error.message)) throw error;
    throw new Error(authErrorMessage(error));
  }
}

export async function signInWithGoogle(academicLevel = 1): Promise<AppUser> {
  if (!firebaseEnabled || !auth || !db) throw new Error('خدمة Firebase غير مهيأة. لا يمكن تسجيل الدخول.');
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await signInWithPopup(auth, provider);
    return await finalizeGoogleUser(result.user, academicLevel);
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code || '') : '';
    if (code === 'auth/account-exists-with-different-credential') {
      const credential = GoogleAuthProvider.credentialFromError(error as Parameters<typeof GoogleAuthProvider.credentialFromError>[0]);
      const email = String((error as { customData?: { email?: unknown } }).customData?.email || '').trim().toLowerCase();
      if (credential && email) throw new GoogleLinkRequiredError(email, credential);
    }
    const message = authErrorMessage(error);
    const wrapped = new Error(message) as Error & { code?: string };
    if (code) wrapped.code = code;
    throw wrapped;
  }
}

export async function linkGoogleCredential(email: string, password: string, credential: AuthCredential, academicLevel = 1): Promise<AppUser> {
  if (!firebaseEnabled || !auth || !db) throw new Error('خدمة Firebase غير مهيأة. لا يمكن تسجيل الدخول.');
  try {
    const result = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
    const linked = await linkWithCredential(result.user, credential);
    return await finalizeGoogleUser(linked.user, academicLevel);
  } catch (error) {
    const code = typeof error === 'object' && error !== null && 'code' in error ? String((error as { code?: unknown }).code || '') : '';
    if (code === 'auth/provider-already-linked' && auth.currentUser) return finalizeGoogleUser(auth.currentUser, academicLevel);
    if (error instanceof Error && /[\u0600-\u06FF]/.test(error.message) && !(error instanceof GoogleLinkRequiredError)) throw error;
    const wrapped = new Error(authErrorMessage(error)) as Error & { code?: string };
    if (code) wrapped.code = code;
    throw wrapped;
  }
}

export async function signIn(email: string, password: string): Promise<AppUser> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) throw new Error('أدخل البريد الإلكتروني وكلمة المرور.');
  if (!firebaseEnabled || !auth) throw new Error('خدمة Firebase غير مهيأة. لا يمكن تسجيل الدخول.');
  let result;
  try { result = await signInWithEmailAndPassword(auth, normalizedEmail, password); } catch (error) { throw new Error(authErrorMessage(error)); }
  const appUser = await mapUser(result.user);
  if (appUser.blocked && !appUser.isAdmin) {
    await signOut(auth);
    throw new Error('تم حظر هذا الحساب من إدارة المنصة. تواصل مع الإدارة.');
  }
  if (!result.user.emailVerified && !appUser.isAdmin) {
    try { await sendEmailVerification(result.user); } catch { /* يمكن إعادة الإرسال لاحقاً من شاشة التحقق */ }
    await signOut(auth);
    throw new Error('البريد غير مؤكد. أرسلنا رسالة تأكيد جديدة، راجع الوارد والرسائل غير المرغوب فيها ثم اضغط الرابط.');
  }
  return appUser;
}

export async function signUp(name: string, email: string, password: string, academicLevel = 1, photoUrl?: string, coverUrl?: string): Promise<AppUser> {
  const cleanName = name.trim();
  const normalizedEmail = email.trim().toLowerCase();
  if (cleanName.length < 2) throw new Error('اكتب الاسم الكامل.');
  if (!normalizedEmail || password.length < 6) throw new Error('استخدم بريداً صحيحاً وكلمة مرور من 6 أحرف على الأقل.');
  if (!firebaseEnabled || !auth) throw new Error('خدمة Firebase غير مهيأة. لا يمكن إنشاء الحساب.');
  let result;
  try { result = await createUserWithEmailAndPassword(auth, normalizedEmail, password); } catch (error) { throw new Error(authErrorMessage(error)); }
  try {
    await sendEmailVerification(result.user);
    return mapUser(result.user);
  } catch (error) {
    await signOut(auth);
    throw error;
  }
}

/** يُستدعى بعد نجاح تسجيل الدخول ببريد مؤكد فقط؛ قبل ذلك لا يُنشأ ملف users. */
export async function completeVerifiedSignup(name: string, academicLevel = 1): Promise<AppUser> {
  const currentUser = auth?.currentUser;
  const cleanName = name.trim();
  if (!currentUser || !db || !firebaseEnabled) throw new Error('يجب تسجيل الدخول لإكمال إنشاء الحساب.');
  if (!currentUser.emailVerified) throw new Error('أكد بريدك الإلكتروني أولاً قبل إكمال إنشاء الحساب.');
  if (cleanName.length < 2) throw new Error('اكتب الاسم الكامل.');
  await updateProfile(currentUser, { displayName: cleanName });
  await setDoc(doc(db, 'users', currentUser.uid), {
    name: cleanName,
    email: currentUser.email?.trim().toLowerCase() || '',
    academicLevel: Number(academicLevel),
    emailVerified: true,
    updatedAt: new Date().toISOString(),
  }, { merge: true });
  return mapUser(currentUser);
}

export async function updateUserProfileMedia(photoUrl?: string, coverUrl?: string) {
  if (!auth?.currentUser || !db || !firebaseEnabled) throw new Error('يجب تسجيل الدخول قبل حفظ صور الحساب.');
  await updateProfile(auth.currentUser, photoUrl ? { photoURL: photoUrl } : {});
  await setDoc(doc(db, 'users', auth.currentUser.uid), {
    ...(photoUrl ? { photoUrl } : {}),
    ...(coverUrl ? { coverUrl } : {}),
    updatedAt: new Date().toISOString(),
  }, { merge: true });
}

export async function updateCurrentUserName(name: string) {
  const cleanName = name.trim();
  if (cleanName.length < 2) throw new Error('اكتب اسماً لا يقل عن حرفين.');
  if (!auth?.currentUser || !db || !firebaseEnabled) throw new Error('يجب تسجيل الدخول قبل تعديل الاسم.');
  await updateProfile(auth.currentUser, { displayName: cleanName });
  await setDoc(doc(db, 'users', auth.currentUser.uid), { name: cleanName, updatedAt: new Date().toISOString() }, { merge: true });
}

export async function resendVerificationEmail() {
  if (!auth?.currentUser) throw new Error('انتهت جلسة التسجيل، أعد إنشاء الحساب أو سجّل الدخول لإعادة الإرسال.');
  if (auth.currentUser.emailVerified) throw new Error('هذا البريد مؤكد بالفعل. سجّل الدخول للمتابعة.');
  await sendEmailVerification(auth.currentUser);
}

export async function logOut() {
  if (firebaseEnabled && auth) await signOut(auth);
  localStorage.removeItem('knooz-user');
  localStorage.removeItem('knooz-admin-session');
}

export function getStoredUser(): AppUser | null {
  try { return JSON.parse(localStorage.getItem('knooz-user') || 'null') as AppUser | null; } catch { return null; }
}

export function observeAuth(callback: (user: AppUser | null) => void) {
  if (!auth || !firebaseEnabled) { callback(null); return () => undefined; }
  return onAuthStateChanged(auth, async (user) => {
    if (!user) { callback(null); return; }
    const uid = user.uid;
    try {
      const token = await user.getIdTokenResult();
      if (auth?.currentUser?.uid !== uid) return;
      const isAdmin = isAdminIdentity(user.email, user.emailVerified, token.claims.admin);
      if (!user.emailVerified && !isAdmin) { callback(null); return; }
      const appUser = await mapUser(user);
      if (auth?.currentUser?.uid !== uid) return;
      if (!appUser.isAdmin && db) {
        const profile = await getDoc(doc(db, 'users', uid));
        if (auth?.currentUser?.uid !== uid) return;
        if (!profile.exists()) { callback(null); return; }
      }
      if (appUser.blocked && !appUser.isAdmin) {
        await signOut(auth);
        if (auth?.currentUser?.uid === uid) callback(null);
        return;
      }
      callback(appUser);
    } catch {
      if (auth?.currentUser?.uid === uid) callback(null);
    }
  });
}

export async function getCurrentUserIdToken() {
  if (!auth || !firebaseEnabled) throw new Error('يجب تسجيل الدخول قبل استخدام هذه الخدمة.');
  const firebaseAuth = auth;
  if (firebaseAuth.currentUser) return firebaseAuth.currentUser.getIdToken();
  const user = await new Promise<User | null>((resolve) => {
    let settled = false;
    const unsubscribe = onAuthStateChanged(firebaseAuth, (currentUser) => {
      if (settled) return;
      settled = true;
      unsubscribe();
      resolve(currentUser);
    });
    window.setTimeout(() => {
      if (settled) return;
      settled = true;
      unsubscribe();
      resolve(null);
    }, 10_000);
  });
  if (!user) throw new Error('يجب تسجيل الدخول قبل استخدام هذه الخدمة.');
  return user.getIdToken();
}

export async function changePassword(password: string) {
  if (firebaseEnabled && auth?.currentUser) { await updatePassword(auth.currentUser, password); return; }
  if (password.length < 6) throw new Error('استخدم كلمة مرور من 6 أحرف على الأقل.');
  localStorage.setItem('knooz-demo-password-updated', 'true');
}

export async function resetPassword(email: string) {
  if (!auth || !firebaseEnabled) throw new Error('Firebase Authentication غير متاح حالياً.');
  if (!email.trim()) throw new Error('اكتب البريد الإلكتروني أولاً.');
  try { await sendPasswordResetEmail(auth, email.trim().toLowerCase()); } catch (error) { throw new Error(authErrorMessage(error)); }
}

export async function updateUserPhoto(photoUrl: string) {
  if (!auth?.currentUser || !db || !firebaseEnabled) throw new Error('يجب تسجيل الدخول قبل رفع صورة البروفايل.');
  await updateProfile(auth.currentUser, { photoURL: photoUrl });
  await setDoc(doc(db, 'users', auth.currentUser.uid), { photoUrl, updatedAt: new Date().toISOString() }, { merge: true });
}
