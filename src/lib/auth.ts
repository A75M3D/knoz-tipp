import { doc, getDoc, setDoc } from 'firebase/firestore';
import { db } from './firebase';
import { createUserWithEmailAndPassword, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signOut, updatePassword, updateProfile, type User } from 'firebase/auth';
import { auth, firebaseEnabled } from './firebase';

export type AppUser = { uid: string; email: string; name: string; photoUrl?: string; isAdmin: boolean; academicLevel?: number };
export const ADMIN_EMAIL = String(import.meta.env.VITE_ADMIN_EMAIL || '').trim().toLowerCase();
const verificationActionSettings = { url: `${window.location.origin}${import.meta.env.BASE_URL}?verified=1`, handleCodeInApp: false };

/** Converts Firebase error codes into clear Arabic messages (the raw message hides the real cause). */
export function friendlyAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
    case 'auth/invalid-email':
      return 'صيغة البريد الإلكتروني غير صحيحة.';
    case 'auth/too-many-requests':
      return 'تم تجاوز عدد المحاولات أو الرسائل المسموح بها. انتظر بضع دقائق ثم حاول مرة أخرى.';
    case 'auth/network-request-failed':
      return 'تعذر الاتصال بالإنترنت. تحقق من الشبكة وحاول مرة أخرى.';
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return 'نطاق الموقع غير مضاف في Firebase (Authentication ← Settings ← Authorized domains). أضف a75m3d.github.io ثم أعد المحاولة.';
    case 'auth/user-disabled':
      return 'هذا الحساب موقوف.';
    default:
      return err instanceof Error && err.message ? err.message : 'حدث خطأ غير متوقع، حاول مرة أخرى.';
  }
}

async function isAdminUser(user: User): Promise<boolean> {
  const token = await user.getIdTokenResult();
  return Boolean(token.claims.admin) || (!!ADMIN_EMAIL && user.email?.toLowerCase() === ADMIN_EMAIL);
}

async function mapUser(user: User): Promise<AppUser> { const token = await user.getIdTokenResult(); let academicLevel: number | undefined; if (db) { const profile = await getDoc(doc(db, 'users', user.uid)); academicLevel = Number(profile.data()?.academicLevel || 0) || undefined; } return { uid: user.uid, email: user.email ?? '', name: user.displayName ?? user.email?.split('@')[0] ?? 'طالب', photoUrl: user.photoURL ?? undefined, isAdmin: Boolean(token.claims.admin) || user.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase(), academicLevel }; }

export async function signIn(email: string, password: string): Promise<AppUser> {
  const normalizedEmail = email.trim().toLowerCase();
  if (firebaseEnabled && auth) {
    let result;
    try {
      result = await signInWithEmailAndPassword(auth, normalizedEmail, password);
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
    // The admin account is exempt from the email-verification gate: access is still enforced by the `admin` claim in firestore.rules.
    if (!result.user.emailVerified && !(await isAdminUser(result.user))) {
      let sendFailure = '';
      try {
        await sendEmailVerification(result.user, verificationActionSettings);
      } catch (err) {
        sendFailure = friendlyAuthError(err);
      }
      await signOut(auth);
      throw new Error(sendFailure ? `البريد غير مؤكد وتعذر إرسال رسالة التأكيد: ${sendFailure}` : 'البريد غير مؤكد. أرسلنا رسالة تأكيد جديدة، راجع الوارد والرسائل غير المرغوب فيها ثم اضغط الرابط.');
    }
    return mapUser(result.user);
  }
  if (normalizedEmail && password.length >= 6) { const demo: AppUser = { uid: 'demo-student', email: normalizedEmail, name: normalizedEmail.split('@')[0], isAdmin: normalizedEmail === ADMIN_EMAIL.toLowerCase() }; localStorage.setItem('knooz-user', JSON.stringify(demo)); return demo; }
  throw new Error('استخدم بريداً صحيحاً وكلمة مرور من 6 أحرف على الأقل.');
}

export async function signUp(name: string, email: string, password: string, academicLevel = 1): Promise<AppUser> { const normalizedEmail = email.trim().toLowerCase(); if (firebaseEnabled && auth) { const result = await createUserWithEmailAndPassword(auth, normalizedEmail, password); await updateProfile(result.user, { displayName: name }); await sendEmailVerification(result.user, verificationActionSettings); if (db) await setDoc(doc(db, 'users', result.user.uid), { name, email: normalizedEmail, academicLevel: Number(academicLevel), emailVerified: false, updatedAt: new Date().toISOString() }, { merge: true }); return mapUser(result.user); } if (!name || !normalizedEmail || password.length < 6) throw new Error('أكمل البيانات واستخدم كلمة مرور من 6 أحرف على الأقل.'); const demo: AppUser = { uid: `demo-${Date.now()}`, email: normalizedEmail, name, isAdmin: normalizedEmail === ADMIN_EMAIL.toLowerCase(), academicLevel: Number(academicLevel) }; localStorage.setItem('knooz-user', JSON.stringify(demo)); return demo; }
export async function resendVerificationEmail() { if (!auth?.currentUser) throw new Error('انتهت جلسة التسجيل، أعد إنشاء الحساب أو سجّل الدخول لإعادة الإرسال.'); await sendEmailVerification(auth.currentUser, verificationActionSettings); }
export async function logOut() { if (firebaseEnabled && auth) await signOut(auth); localStorage.removeItem('knooz-user'); localStorage.removeItem('knooz-admin-session'); }
export function getStoredUser(): AppUser | null { try { return JSON.parse(localStorage.getItem('knooz-user') || 'null') as AppUser | null; } catch { return null; } }

export async function changePassword(password: string) { if (firebaseEnabled && auth?.currentUser) { await updatePassword(auth.currentUser, password); return; } if (password.length < 6) throw new Error('استخدم كلمة مرور من 6 أحرف على الأقل.'); localStorage.setItem('knooz-demo-password-updated', 'true'); }

export async function resetPassword(email: string) { if (!auth || !firebaseEnabled) throw new Error('Firebase Authentication غير متاح حالياً.'); if (!email) throw new Error('اكتب البريد الإلكتروني أولاً.'); try { await sendPasswordResetEmail(auth, email.trim().toLowerCase(), verificationActionSettings); } catch (err) { throw new Error(friendlyAuthError(err)); } }
