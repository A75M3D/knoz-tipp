import { collection, doc, getDoc, setDoc } from 'firebase/firestore';
import { db, auth, firebaseEnabled } from './firebase';
import { createUserWithEmailAndPassword, onAuthStateChanged, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updatePassword, updateProfile, type User } from 'firebase/auth';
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

export async function signIn(email: string, password: string): Promise<AppUser> {
  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !password) throw new Error('أدخل البريد الإلكتروني وكلمة المرور.');
  if (!firebaseEnabled || !auth) throw new Error('خدمة Firebase غير مهيأة. لا يمكن تسجيل الدخول.');
  const result = await signInWithEmailAndPassword(auth, normalizedEmail, password);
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
  const result = await createUserWithEmailAndPassword(auth, normalizedEmail, password);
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
    const token = await user.getIdTokenResult();
    const isAdmin = isAdminIdentity(user.email, user.emailVerified, token.claims.admin);
    if (!user.emailVerified && !isAdmin) { callback(null); return; }
    callback(await mapUser(user));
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
  await sendPasswordResetEmail(auth, email.trim().toLowerCase());
}

export async function updateUserPhoto(photoUrl: string) {
  if (!auth?.currentUser || !db || !firebaseEnabled) throw new Error('يجب تسجيل الدخول قبل رفع صورة البروفايل.');
  await updateProfile(auth.currentUser, { photoURL: photoUrl });
  await setDoc(doc(db, 'users', auth.currentUser.uid), { photoUrl, updatedAt: new Date().toISOString() }, { merge: true });
}
