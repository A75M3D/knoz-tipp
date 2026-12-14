import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, orderBy, query, setDoc, updateDoc, limit, where, type DocumentData } from 'firebase/firestore';
import { db, firebaseEnabled, storage } from './firebase';
import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { getCurrentUserIdToken } from './auth';
import type { Subject } from './data';
import { normalizeExamQuestion, normalizeExamText } from './examDomain';
import { apiErrorMessage } from './apiErrors';
import type { PublicExamAttempt } from './examPolicy';

export type MaterialInput = { name: string; description: string; videoUrl: string; pdfUrl: string; imageUrl: string; lessons: number };
export type CourseAdminInput = { title: string; titleEn: string; courseId: string; description: string; videoUrl: string; pdfLinks: Array<{ title: string; url: string }>; imageUrl: string; totalVideos: number; sortOrder: number; isFree: boolean; academicLevel: number };
export type CourseAdminRecord = CourseAdminInput & { id: string; videos: Array<{ title?: string; duration?: string; url?: string }>; pdfs: Array<{ title?: string; fileUrl?: string }>; isFree?: boolean; academicLevel: number; createdAt?: string; updatedAt?: string };
export type ExamQuestion = { text: string; type: 'single' | 'multiple' | 'true-false'; options: string[]; correct: number[]; explanation?: string; source?: string };
export type ExamInput = { title: string; subject: string; durationMinutes: number; questions: number; maxScore: number; items?: ExamQuestion[] };
export type ExamRecord = ExamInput & { id: string; published?: boolean; createdAt?: string };
export type LeaderboardEntry = { id: string; name: string; avatar?: string; progress: number; score: number; streak: number };
export type LevelLeader = { id: string; name: string; academicLevel: number; percentage: number; avatar?: string };
export type StudentRecord = { id: string; name: string; email: string; academicLevel: number; progress: number; blocked?: boolean; updatedAt?: string };

export async function updateStudentAcademicLevel(uid: string, academicLevel: number) { if (!db || !firebaseEnabled) return false; await setDoc(doc(db, 'users', uid), { academicLevel: Number(academicLevel), updatedAt: new Date().toISOString() }, { merge: true }); return true; }
export async function saveStudentProgress(uid: string, progress: number) { if (!db || !firebaseEnabled) return false; await setDoc(doc(db, 'users', uid), { progress: Number(progress), updatedAt: new Date().toISOString() }, { merge: true }); return true; }
export async function getStudents(): Promise<StudentRecord[]> { if (!db || !firebaseEnabled) return []; const snapshot = await getDocs(collection(db, 'users')); return snapshot.docs.map(item => { const data = item.data() as Record<string, any>; return { id: item.id, name: String(data.name || 'طالب'), email: String(data.email || ''), academicLevel: Number(data.academicLevel || 1), progress: Number(data.progress || 0), blocked: Boolean(data.blocked), updatedAt: data.updatedAt }; }).sort((a, b) => a.name.localeCompare(b.name, 'ar')); }
export async function saveUserProfile(input: { id?: string; name: string; email: string; academicLevel: number; blocked?: boolean }) { if (!db || !firebaseEnabled) throw new Error('Firestore غير متاح حالياً.'); const id = input.id?.trim() || `profile-${Date.now()}`; await setDoc(doc(db, 'users', id), { name: input.name.trim(), email: input.email.trim().toLowerCase(), academicLevel: Number(input.academicLevel) || 1, blocked: Boolean(input.blocked), updatedAt: new Date().toISOString() }, { merge: true }); return id; }
export async function setUserBlocked(uid: string, blocked: boolean) { if (!db || !firebaseEnabled) throw new Error('Firestore غير متاح حالياً.'); await updateDoc(doc(db, 'users', uid), { blocked, updatedAt: new Date().toISOString() }); }
export async function deleteUserProfile(uid: string) { if (!db || !firebaseEnabled) throw new Error('Firestore غير متاح حالياً.'); await deleteDoc(doc(db, 'users', uid)); }
export async function activateStudentSubscription(uid: string, studentName: string, months: number, amount: number) { if (!db || !firebaseEnabled) throw new Error('Firestore غير متاح حالياً.'); const startsAt = new Date(); const endsAt = new Date(startsAt); endsAt.setMonth(endsAt.getMonth() + Number(months)); const invoiceNumber = `KNOZ-${startsAt.toISOString().slice(0,10).replace(/-/g,'')}-${Math.floor(1000 + Math.random() * 9000)}`; const subscription = { userId: uid, studentName, planMonths: Number(months), amount: Number(amount), currency: 'SDG', startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), status: 'active', invoiceNumber, updatedAt: startsAt.toISOString() }; await setDoc(doc(db, 'subscriptions', uid), subscription, { merge: true }); await setDoc(doc(db, 'invoices', invoiceNumber), { ...subscription, issuedAt: startsAt.toISOString(), status: 'paid' }, { merge: true }); return subscription; }
export async function getStudentSubscription(uid: string) { if (!db || !firebaseEnabled) return null; const snapshot = await getDoc(doc(db, 'subscriptions', uid)); return snapshot.exists() ? snapshot.data() : null; }
export type AdminInvoice = { id: string; invoiceNumber: string; studentId: string; studentName: string; planMonths: number; amount: number; currency: string; issuedAt: string; startsAt: string; endsAt: string; status: 'paid' | 'pending' | 'expired' };
export async function getAdminInvoices(): Promise<AdminInvoice[]> { if (!db || !firebaseEnabled) return []; const snapshot = await getDocs(query(collection(db, 'invoices'), orderBy('issuedAt', 'desc'), limit(100))); return snapshot.docs.map((item) => { const data = item.data() as Record<string, any>; return { id: item.id, invoiceNumber: String(data.invoiceNumber || item.id), studentId: String(data.userId || data.studentId || ''), studentName: String(data.studentName || 'طالب'), planMonths: Number(data.planMonths || 1), amount: Number(data.amount || 0), currency: String(data.currency || 'SDG'), issuedAt: String(data.issuedAt || data.updatedAt || new Date().toISOString()), startsAt: String(data.startsAt || data.issuedAt || new Date().toISOString()), endsAt: String(data.endsAt || data.issuedAt || new Date().toISOString()), status: data.status === 'active' ? 'paid' : (data.status === 'pending' ? 'pending' : 'paid') }; }); }
export async function createMaterial(input: MaterialInput) { if (!db || !firebaseEnabled) return false; await addDoc(collection(db, 'materials'), { ...input, lessons: Number(input.lessons), createdAt: new Date().toISOString(), published: true }); return true; }
export async function uploadCourseAsset(courseId: string, file: File, folder: 'covers' | 'pdfs') { if (!storage || !firebaseEnabled) throw new Error('Firebase Storage غير متاح حالياً.'); const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '-'); const fileRef = ref(storage, `courses/${courseId}/${folder}/${Date.now()}-${safeName}`); const result = await uploadBytes(fileRef, file, { contentType: file.type }); return getDownloadURL(result.ref); }
export async function deleteCoursePdf(courseId: string, fileUrl: string) { const token = await getCurrentUserIdToken(); const response = await fetch('/api/admin-content', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ action: 'delete-course-pdf', courseId, fileUrl }) }); const payload = await response.json().catch(() => ({})); if (!response.ok) throw new Error(payload.error || 'تعذر حذف ملف PDF.'); return true; }
export async function getAdminCourses(): Promise<CourseAdminRecord[]> { if (!db || !firebaseEnabled) return []; const snapshot = await getDocs(collection(db, 'courses')); return snapshot.docs.map(item => { const data = item.data() as Record<string, any>; const storedPdfs = Array.isArray(data.pdfs) ? data.pdfs.map((pdf: any) => ({ title: String(pdf.title || 'ملف PDF'), url: String(pdf.fileUrl || pdf.url || '') })) : []; const pdfLinks = storedPdfs.length ? storedPdfs : (data.pdfUrl ? [{ title: `ملخص ${String(data.title || 'الكورس')}`, url: String(data.pdfUrl) }] : []); return { id: item.id, title: String(data.title || 'كورس طبي'), titleEn: String(data.titleEn || ''), courseId: String(data.courseId || item.id), description: String(data.description || ''), videoUrl: String(data.videos?.[0]?.url || data.videoUrl || ''), pdfLinks, imageUrl: String(data.imageUrl || ''), totalVideos: Number(data.totalVideos || data.videos?.length || 0), sortOrder: Number(data.sortOrder || 0), isFree: Boolean(data.isFree), academicLevel: Number(data.academicLevel || data.level || 1), videos: Array.isArray(data.videos) ? data.videos : [], pdfs: Array.isArray(data.pdfs) ? data.pdfs : [], createdAt: data.createdAt, updatedAt: data.updatedAt }; }).sort((a, b) => a.sortOrder - b.sortOrder); }
function courseDocument(input: CourseAdminInput) { const videos = input.videoUrl ? [{ title: 'قائمة محاضرات الكورس', duration: '--:--', url: input.videoUrl }] : []; const pdfs = (input.pdfLinks || []).filter(pdf => pdf.url).map(pdf => ({ title: pdf.title || 'ملف PDF', fileUrl: pdf.url })); return { courseId: input.courseId, title: input.title, titleEn: input.titleEn, description: input.description, imageUrl: input.imageUrl, totalVideos: Number(input.totalVideos), sortOrder: Number(input.sortOrder), isFree: Boolean(input.isFree), academicLevel: Number(input.academicLevel || 0), videos, pdfs, published: true, isPublished: true, updatedAt: new Date().toISOString() }; }
export async function createCourse(input: CourseAdminInput) { if (!db || !firebaseEnabled) throw new Error('Firestore غير متاح حالياً.'); await addDoc(collection(db, 'courses'), { ...courseDocument(input), createdAt: new Date().toISOString() }); return true; }
export async function updateCourse(id: string, input: CourseAdminInput) { if (!db || !firebaseEnabled) throw new Error('Firestore غير متاح حالياً.'); await updateDoc(doc(db, 'courses', id), courseDocument(input)); return true; }
export async function deleteCourse(id: string) { if (!db || !firebaseEnabled) throw new Error('Firestore غير متاح حالياً.'); await deleteDoc(doc(db, 'courses', id)); return true; }
export async function getCourses(): Promise<Subject[]> {
  if (!db || !firebaseEnabled) return [];
  // القراءة العامة يجب أن تطابق شرط Firestore المنشور؛ query بلا where قد
  // تفشل بالكامل عند وجود مستندات غير منشورة، ثم تخفي App.tsx الخطأ كبيانات وهمية.
  // نقرأ الحقل القديم مرةً للتوافق مع السجلات السابقة، على أن يبقى published هو canonical.
  const results = await Promise.allSettled([
    getDocs(query(collection(db, 'courses'), where('published', '==', true))),
    getDocs(query(collection(db, 'courses'), where('isPublished', '==', true))),
  ]);
  const snapshots = results.filter(result => result.status === 'fulfilled').map(result => result.value);
  if (snapshots.length === 0) {
    const failure = results.find(result => result.status === 'rejected');
    throw failure?.reason instanceof Error ? failure.reason : new Error('تعذر تحميل الكورسات المنشورة من Firestore.');
  }
  const docs = new Map(snapshots.flatMap(snapshot => snapshot.docs).map(item => [item.id, item]));
  return Array.from(docs.values()).map((item) => {
    const data = item.data() as Record<string, any>; const videos = Array.isArray(data.videos) ? data.videos : []; const pdfs = Array.isArray(data.pdfs) ? data.pdfs : [];
    return { id: String(data.courseId || item.id), videoUrl: String(data.videoUrl || videos[0]?.url || ''), name: String(data.title || data.name || 'كورس طبي'), en: String(data.titleEn || data.en || ''), lessons: Number(data.totalVideos || data.lessons || videos.length || 0), progress: 0, theme: String(data.theme || 'from-teal-600 to-sky-900'), icon: String(data.icon || '✚'), free: Boolean(data.isFree ?? data.free), academicLevel: Number(data.academicLevel || data.level || 1), imageUrl: data.imageUrl || undefined, lectures: videos.map((video: any, index: number) => ({ url: String(video.url || data.videoUrl || ''), title: String(video.title || `المحاضرة ${index + 1}`), duration: String(video.duration || '--:--') })), pdfs: pdfs.map((pdf: any) => ({ title: String(pdf.title || 'ملف PDF'), url: String(pdf.fileUrl || pdf.url || ''), meta: 'PDF • مادة تعليمية' })) };
  }).filter((course) => course.lessons > 0 || Boolean(course.pdfs?.length)).sort((a, b) => Number(a.academicLevel || 1) - Number(b.academicLevel || 1));
}
export async function createExam(input: ExamInput) { if (!db || !firebaseEnabled) return false; await addDoc(collection(db, 'exams'), { ...input, durationMinutes: Number(input.durationMinutes), questions: Number(input.questions), maxScore: Number(input.maxScore), status: 'DRAFT', createdAt: new Date().toISOString(), published: false, isPublished: false }); return true; }
function normalizePublishedExam(item: { id: string; data: () => DocumentData }): ExamRecord | null {
  const data = item.data() as Record<string, any>;
  const isPublished = data.status === 'ACTIVE' || data.published === true || data.isPublished === true;
  const rawItems = Array.isArray(data.items) ? data.items : [];
  const items = rawItems.map(normalizeExamQuestion).filter((question): question is NonNullable<typeof question> => Boolean(question));
  if (!isPublished || !items.length || items.length !== rawItems.length) return null;
  return {
    id: item.id,
    title: normalizeExamText(data.title, 'امتحان'),
    subject: normalizeExamText(data.subject),
    durationMinutes: Number(data.durationMinutes || 20),
    questions: Number(data.questions || items.length),
    maxScore: Number(data.maxScore || 100),
    items,
    published: true,
    createdAt: String(data.createdAt || ''),
  };
}

export async function getPublishedExams(): Promise<ExamRecord[]> {
  if (!db || !firebaseEnabled) return [];
  // status is the authoritative field. The legacy flags remain in the fallback
  // queries so older published records continue to appear during migration.
  const results = await Promise.allSettled([
    getDocs(query(collection(db, 'exams'), where('status', '==', 'ACTIVE'), limit(100))),
    getDocs(query(collection(db, 'exams'), where('published', '==', true), limit(100))),
    getDocs(query(collection(db, 'exams'), where('isPublished', '==', true), limit(100))),
  ]);
  const snapshots = results.filter(result => result.status === 'fulfilled').map(result => result.value);
  if (!snapshots.length) throw new Error('تعذر تحميل الامتحانات المنشورة من Firestore.');
  const docs = new Map(snapshots.flatMap(snapshot => snapshot.docs).map(item => [item.id, item]));
  return Array.from(docs.values()).map(normalizePublishedExam).filter((exam): exam is ExamRecord => Boolean(exam));
}

export async function getPublishedExamsForStudent() {
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/student-exams', { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
  const payload = await response.json().catch(() => ({})) as { exams?: unknown; error?: unknown };
  if (!response.ok) throw new Error(apiErrorMessage(payload.error, 'تعذر تحميل الاختبارات المنشورة.'));
  return Array.isArray(payload.exams) ? payload.exams as ExamRecord[] : [];
}

export type StartedPublishedExam = {
  attemptId: string;
  attemptNumber: number;
  examId: string;
  title: string;
  difficulty: string;
  expiresAt: string;
  startedAt: string;
  status: 'STARTED' | 'SUBMITTED';
  answers: number[][];
  result?: { score?: number; percentage?: number; totalQuestions?: number; correctAnswersCount?: number };
  items: Array<{ text: string; type: ExamQuestion['type']; options: string[] }>;
};

export async function startPublishedExam(examId: string, retry = false): Promise<StartedPublishedExam> {
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/exams-start', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ examId, retry }) });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(apiErrorMessage(payload.error, 'تعذر بدء الاختبار.'));
  return payload as StartedPublishedExam;
}

export async function savePublishedExamProgress(attemptId: string, answers: number[][]) {
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/exams-progress', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ attemptId, answers }) });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(apiErrorMessage(payload.error, 'تعذر حفظ تقدم الاختبار.'));
  return true;
}

export async function submitPublishedExam(attemptId: string, answers: number[][]) {
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/exams-submit', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ attemptId, answers }) });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(apiErrorMessage(payload.error, 'تعذر تسليم الاختبار.'));
  return payload as { result?: { score?: number; percentage?: number; totalQuestions?: number; correctAnswersCount?: number } };
}

export type StudentExamResult = { id: string; examId: string; score: number; percentage: number; totalQuestions: number; correctAnswersCount: number; submittedAt: number };

export async function getStudentExamResults(): Promise<StudentExamResult[]> {
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/student-exam-results', { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
  const payload = await response.json().catch(() => ({})) as { results?: unknown; error?: unknown };
  if (!response.ok) throw new Error(apiErrorMessage(payload.error, 'تعذر تحميل درجات الاختبارات.'));
  return Array.isArray(payload.results) ? payload.results as StudentExamResult[] : [];
}

export type StudentPublicExamState = { attempts: PublicExamAttempt[]; canStart: boolean; canRetry: boolean; closed: boolean; currentAttemptId: string | null; latestResult: PublicExamAttempt | null };
export async function getStudentExamStates(): Promise<Record<string, StudentPublicExamState>> {
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/student-exam-states', { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
  const payload = await response.json().catch(() => ({})) as { states?: unknown; error?: unknown };
  if (!response.ok) throw new Error(apiErrorMessage(payload.error, 'تعذر تحميل حالة الاختبارات.'));
  return payload.states && typeof payload.states === 'object' ? payload.states as Record<string, StudentPublicExamState> : {};
}

export type StudentPdfExamQuota = { used: number; remaining: number; resetAt: string | null };
export async function getStudentPdfExamQuota(): Promise<StudentPdfExamQuota> {
  const token = await getCurrentUserIdToken();
  const response = await fetch('/api/student-exam-quota', { headers: { Accept: 'application/json', Authorization: `Bearer ${token}` } });
  const payload = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Error(apiErrorMessage(payload.error, 'تعذر التحقق من رصيد المحاولات.'));
  return { used: Number(payload.used) || 0, remaining: Math.max(0, Math.min(5, Number(payload.remaining) || 0)), resetAt: typeof payload.resetAt === 'string' ? payload.resetAt : null };
}

export async function saveExamResult(uid: string, examId: string, score: number) { if (!db || !firebaseEnabled) return false; await addDoc(collection(db, 'results'), { userId: uid, examId, score: Number(score), createdAt: new Date().toISOString() }); return true; }
export async function getLeaderboard(): Promise<LeaderboardEntry[]> { if (!db || !firebaseEnabled) return []; const snapshot = await getDocs(query(collection(db, 'leaderboard'), orderBy('progress', 'desc'), limit(10))); return snapshot.docs.map((item) => ({ id: item.id, ...(item.data() as Omit<LeaderboardEntry, 'id'>) })); }
export async function getLevelLeaders(): Promise<LevelLeader[]> { if (!db || !firebaseEnabled) return []; const snapshot = await getDocs(collection(db, 'leaderboard')); const best = new Map<number, LevelLeader>(); snapshot.docs.forEach((item) => { const data = item.data() as Record<string, any>; const level = Number(data.academicLevel ?? data.level ?? 0); const percentage = Number(data.percentage ?? data.generalPercentage ?? data.score ?? data.progress ?? 0); if (level < 1 || level > 6 || !data.name || percentage < 0) return; const candidate: LevelLeader = { id: item.id, name: String(data.name), academicLevel: level, percentage: Math.min(100, percentage), avatar: data.avatar || data.avatarUrl || data.photoUrl || undefined }; if (!best.has(level) || candidate.percentage > best.get(level)!.percentage) best.set(level, candidate); }); return Array.from(best.values()).sort((a, b) => a.academicLevel - b.academicLevel); }
export function average(values: number[]) { return values.length ? Math.round(values.reduce((sum, value) => sum + value, 0) / values.length) : 0; }
export function highest(values: number[]) { return values.length ? Math.max(...values) : 0; }
export function isFirestoreReady() { return firebaseEnabled && Boolean(db); }
export async function getResultStats() { if (!db || !firebaseEnabled) return { average: 0, highest: 0, activeStudents: 0 }; const snapshot = await getDocs(collection(db, 'results')); const scores = snapshot.docs.map((item) => Number(item.data().score ?? 0)).filter((score) => Number.isFinite(score)); return { average: average(scores), highest: highest(scores), activeStudents: new Set(snapshot.docs.map((item) => item.data().userId).filter(Boolean)).size }; }
export function asData<T extends DocumentData>(data: DocumentData) { return data as T; }
