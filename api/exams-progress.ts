import { getAdminApp, requireIdentity } from './_auth.js';
import { normalizeExamQuestion } from '../src/lib/examDomain.js';
import { validatePublicAnswers } from '../src/lib/examPolicy.js';
import { toMillis } from './_publicExamState.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  let identity;
  try { identity = await requireIdentity(req); } catch (error) {
    return send(res, 401, { error: error instanceof Error ? error.message : 'Authentication required.' });
  }
  if (identity.isAdmin) return send(res, 403, { error: 'Student examination endpoint only.' });
  const body = (req.body || {}) as Record<string, unknown>;
  const attemptId = typeof body.attemptId === 'string' ? body.attemptId.trim() : '';
  if (!attemptId) return send(res, 400, { error: 'attemptId is required.' });

  try {
    const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
    const firestore = getFirestore(await getAdminApp());
    const attemptRef = firestore.doc(`attempts/${attemptId}`);
    const attemptSnapshot = await attemptRef.get();
    if (!attemptSnapshot.exists) return send(res, 404, { error: 'المحاولة غير موجودة.' });
    const attempt = attemptSnapshot.data() as Record<string, unknown>;
    if (attempt.userId !== identity.uid) return send(res, 403, { error: 'لا تملك صلاحية هذه المحاولة.' });
    if (attempt.status !== 'STARTED') return send(res, 409, { error: 'تم إغلاق هذه المحاولة.' });
    const expiresAt = toMillis(attempt.expiresAt);
    if (!expiresAt || Date.now() > expiresAt) return send(res, 410, { error: 'انتهى وقت الاختبار.' });

    const examSnapshot = await firestore.doc(`exams/${String(attempt.examId || '')}`).get();
    if (!examSnapshot.exists) return send(res, 404, { error: 'نسخة الامتحان غير موجودة.' });
    const exam = examSnapshot.data() as Record<string, unknown>;
    if (Number(exam.version || 1) !== Number(attempt.examVersion || 1)) return send(res, 409, { error: 'تغيّرت نسخة الاختبار؛ أوقف الحفظ واطلب مساعدة الإدارة.' });
    const rawItems = Array.isArray(exam.items) ? exam.items : Array.isArray(exam.questions) ? exam.questions : [];
    const items = rawItems.map(normalizeExamQuestion).filter((item): item is NonNullable<typeof item> => Boolean(item));
    if (!items.length || items.length !== rawItems.length) return send(res, 422, { error: 'بيانات الاختبار تحتاج إلى تصحيح.' });
    const answers = validatePublicAnswers(body.answers, items.map(item => item.options.length), false);
    if (!answers) return send(res, 400, { error: 'صيغة الإجابات غير صالحة.' });
    if (answers.some((answer, index) => items[index].type !== 'multiple' && answer.length > 1)) return send(res, 400, { error: 'عدد الاختيارات لا يتوافق مع نوع السؤال.' });
    await attemptRef.update({ answers, updatedAt: FieldValue.serverTimestamp() });
    return send(res, 200, { ok: true, savedAt: new Date().toISOString() });
  } catch (error) {
    return send(res, 500, { error: error instanceof Error ? error.message : 'تعذر حفظ التقدم.' });
  }
}
