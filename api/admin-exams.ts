import { randomUUID } from 'node:crypto';
import { getAdminApp, requireIdentity } from './_auth.js';
import { normalizeExamQuestion, normalizeExamText, validateExam, type Difficulty, type ExamQuestion } from '../src/lib/examDomain.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }
function adminOnly(identity: { isAdmin: boolean }) { if (!identity.isAdmin) throw new Error('ADMIN_REQUIRED'); }

export default async function handler(req: Request, res: Response) {
  let identity;
  try { identity = await requireIdentity(req); adminOnly(identity); } catch (error) { return send(res, error instanceof Error && error.message === 'ADMIN_REQUIRED' ? 403 : 401, { error: error instanceof Error ? error.message : 'Authentication required.' }); }
  const { getFirestore, Timestamp, FieldValue } = await import('firebase-admin/firestore');
  const firestore = getFirestore(await getAdminApp());
  try {
    if (req.method === 'GET') {
      const snapshot = await firestore.collection('exams').orderBy('createdAt', 'desc').limit(200).get();
      return send(res, 200, { exams: snapshot.docs.map(item => ({ id: item.id, ...item.data() })) });
    }
    if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
    const body = (req.body || {}) as Record<string, unknown>;
    const action = typeof body.action === 'string' ? body.action : '';
    if (action === 'register-upload') {
      const fileName = normalizeExamText(body.fileName);
      const documentId = normalizeExamText(body.documentId, randomUUID());
      if (!fileName.toLowerCase().endsWith('.pdf')) return send(res, 400, { error: 'PDF files only.' });
      const since = Timestamp.fromMillis(Date.now() - 24 * 60 * 60 * 1000);
      // The query uses the single-field index and applies the rolling window on the trusted server.
      const allUploads = await firestore.collection('adminUploads').where('adminUid', '==', identity.uid).get();
      const recent = allUploads.docs.filter(upload => {
        const value = upload.data().createdAt;
        const time = value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function'
          ? (value as { toMillis: () => number }).toMillis()
          : new Date(String(value || '')).getTime();
        return Number.isFinite(time) && time >= since.toMillis();
      });
      if (recent.length >= 10) return send(res, 429, { error: 'تم استهلاك حد 10 ملفات خلال آخر 24 ساعة.', remaining: 0 });
      const uploadRef = firestore.collection('adminUploads').doc(documentId);
      await uploadRef.create({ uploadId: documentId, adminUid: identity.uid, documentId, fileName, createdAt: FieldValue.serverTimestamp(), processingStatus: 'UPLOADED' });
      return send(res, 201, { uploadId: documentId, remaining: Math.max(0, 9 - recent.length) });
    }
    if (action === 'delete-upload') {
      const uploadId = typeof body.uploadId === 'string' ? body.uploadId.trim() : '';
      if (!uploadId) return send(res, 400, { error: 'uploadId is required.' });
      const uploadRef = firestore.doc(`adminUploads/${uploadId}`);
      const uploadSnap = await uploadRef.get();
      if (!uploadSnap.exists) return send(res, 404, { error: 'ملف PDF غير موجود.' });
      if (String(uploadSnap.data()?.adminUid || '') !== identity.uid) return send(res, 403, { error: 'لا تملك صلاحية حذف هذا الملف.' });
      await uploadRef.delete();
      return send(res, 200, { ok: true, deleted: uploadId });
    }
    const examId = typeof body.examId === 'string' ? body.examId.trim() : '';
    if (action === 'create') {
      const rawQuestions = Array.isArray(body.questions) ? body.questions : [];
      const questions = rawQuestions.map(normalizeExamQuestion).filter((question): question is ExamQuestion => Boolean(question));
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const difficulty = (body.difficulty === 'easy' || body.difficulty === 'hard' ? body.difficulty : 'medium') as Difficulty;
      const error = questions.length !== rawQuestions.length ? 'بيانات أحد الأسئلة غير صالحة؛ يجب أن تكون النصوص والخيارات قيماً نصية.' : validateExam(title, questions, difficulty);
      if (error) return send(res, 400, { error });
      const id = examId || randomUUID();
      const ref = firestore.doc(`exams/${id}`);
      await ref.create({ examId: id, title, documentId: normalizeExamText(body.documentId), sourceFileName: normalizeExamText(body.sourceFileName), difficulty, status: 'DRAFT', version: 1, questionCount: questions.length, items: questions, createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() });
      return send(res, 201, { id });
    }
    if (!examId) return send(res, 400, { error: 'examId is required.' });
    const ref = firestore.doc(`exams/${examId}`);
    if (action === 'publish' || action === 'unpublish') {
      const snap = await ref.get();
      if (!snap.exists) return send(res, 404, { error: 'الامتحان غير موجود.' });
      const data = snap.data() as Record<string, unknown>;
      const rawItems = Array.isArray(data.items) ? data.items : [];
      const items = rawItems.map(normalizeExamQuestion).filter((question): question is ExamQuestion => Boolean(question));
      const error = items.length !== rawItems.length ? 'بيانات أحد الأسئلة غير صالحة؛ أصلحها قبل النشر.' : validateExam(normalizeExamText(data.title), items, (data.difficulty || 'medium') as Difficulty);
      if (action === 'publish' && error) return send(res, 400, { error });
      await ref.update({ status: action === 'publish' ? 'ACTIVE' : 'INACTIVE', published: action === 'publish', isPublished: action === 'publish', ...(action === 'publish' ? { publishedBy: identity.uid, publishedAt: FieldValue.serverTimestamp() } : {}), updatedAt: FieldValue.serverTimestamp() });
      return send(res, 200, { ok: true, status: action === 'publish' ? 'ACTIVE' : 'INACTIVE' });
    }
    if (action === 'delete') {
      const snap = await ref.get();
      if (!snap.exists) return send(res, 404, { error: 'الامتحان غير موجود.' });
      // Archive instead of physically deleting: attempts/results keep their examId.
      await ref.update({ status: 'DELETED', published: false, isPublished: false, deletedAt: FieldValue.serverTimestamp(), deletedBy: identity.uid, updatedAt: FieldValue.serverTimestamp() });
      return send(res, 200, { ok: true, status: 'DELETED' });
    }
    return send(res, 400, { error: 'Unsupported action.' });
  } catch (error) { return send(res, 500, { error: error instanceof Error ? error.message : 'Admin operation failed.' }); }
}
