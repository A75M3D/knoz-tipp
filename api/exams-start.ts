import { getAdminApp, requireActiveSubscription, requireIdentity } from './_auth.js';
import { normalizeExamQuestion, normalizeExamText, validateExam, type Difficulty, type ExamQuestion } from '../src/lib/examDomain.js';
import { publicExamAttemptPolicy, type PublicExamAttempt } from '../src/lib/examPolicy.js';
import { ensurePublicExamState, publicAttemptId, toMillis } from './_publicExamState.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }
function isPublished(data: Record<string, unknown>) {
  const status = normalizeExamText(data.status).toUpperCase();
  return status === 'ACTIVE' || status === 'PUBLISHED' || data.published === true || data.isPublished === true;
}
function parseAnswers(value: unknown, length: number): number[][] {
  return Array.from({ length }, (_, index) => {
    const answer = Array.isArray(value) && Array.isArray(value[index]) ? value[index] as unknown[] : [];
    return answer.map(Number).filter(Number.isInteger).sort((a, b) => a - b);
  });
}

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  let identity;
  try {
    identity = await requireIdentity(req);
    if (identity.isAdmin) return send(res, 403, { error: 'Student examination endpoint only.' });
    await requireActiveSubscription(identity.uid);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Authentication required.';
    return send(res, message === 'Active subscription required.' ? 403 : 401, { error: message });
  }

  const body = (req.body || {}) as Record<string, unknown>;
  const examId = typeof body.examId === 'string' ? body.examId.trim() : '';
  const retry = body.retry === true;
  if (!examId || examId.includes('/')) return send(res, 400, { error: 'معرّف الاختبار غير صالح.' });

  try {
    const { getFirestore, Timestamp, FieldValue } = await import('firebase-admin/firestore');
    const firestore = getFirestore(await getAdminApp());
    const { reference: stateRef } = await ensurePublicExamState(firestore, identity.uid, examId);
    const examRef = firestore.doc(`exams/${examId}`);
    const now = Date.now();
    const result = await firestore.runTransaction(async (transaction: any) => {
      const [examSnapshot, stateSnapshot] = await Promise.all([transaction.get(examRef), transaction.get(stateRef)]);
      if (!examSnapshot.exists) throw new Error('EXAM_NOT_FOUND');
      const exam = examSnapshot.data() as Record<string, unknown>;
      if (!isPublished(exam)) throw new Error('EXAM_NOT_ACTIVE');
      const rawItems = Array.isArray(exam.items) ? exam.items : Array.isArray(exam.questions) ? exam.questions : [];
      const items = rawItems.map(normalizeExamQuestion).filter((item): item is ExamQuestion => Boolean(item));
      const title = normalizeExamText(exam.title);
      const difficulty: Difficulty = exam.difficulty === 'easy' || exam.difficulty === 'hard' ? exam.difficulty : 'medium';
      if (!title || !items.length || items.length !== rawItems.length || validateExam(title, items, difficulty)) throw new Error('EXAM_DATA_INVALID');

      const stateData = stateSnapshot.data() as Record<string, unknown> | undefined;
      const storedAttempts = Array.isArray(stateData?.attempts) ? stateData.attempts : [];
      const attemptEntries = storedAttempts.flatMap((entry: unknown, index: number) => {
        if (typeof entry === 'string' && entry) return [{ attemptId: entry, attemptNumber: index + 1 }];
        if (entry && typeof entry === 'object') {
          const data = entry as Record<string, unknown>;
          const id = typeof data.attemptId === 'string' ? data.attemptId : '';
          const number = Number(data.attemptNumber || index + 1);
          if (id && Number.isInteger(number) && number > 0) return [{ attemptId: id, attemptNumber: number }];
        }
        return [];
      }).sort((a: { attemptNumber: number }, b: { attemptNumber: number }) => a.attemptNumber - b.attemptNumber);

      const recordRefs = attemptEntries.map((entry: { attemptId: string; attemptNumber: number }) => ({
        ...entry,
        attemptRef: firestore.doc(`attempts/${entry.attemptId}`),
        resultRef: firestore.doc(`results/${entry.attemptId}`),
      }));
      const snapshots = await Promise.all(recordRefs.map(async (entry: { attemptId: string; attemptNumber: number; attemptRef: any; resultRef: any }) => {
        const [attemptSnapshot, resultSnapshot] = await Promise.all([transaction.get(entry.attemptRef), transaction.get(entry.resultRef)]);
        const attemptData = attemptSnapshot.exists ? attemptSnapshot.data() as Record<string, unknown> : undefined;
        const resultData = resultSnapshot.exists ? resultSnapshot.data() as Record<string, unknown> : undefined;
        const resultScore = Number(resultData?.score ?? resultData?.percentage);
        const status = resultData ? 'SUBMITTED' : normalizeExamText(attemptData?.status).toUpperCase();
        const policyAttempt: PublicExamAttempt = {
          attemptId: entry.attemptId,
          attemptNumber: entry.attemptNumber,
          status: status === 'STARTED' || status === 'SUBMITTED' || status === 'EXPIRED' ? status : 'UNKNOWN',
          startedAt: toMillis(attemptData?.startedAt),
          expiresAt: toMillis(attemptData?.expiresAt),
          submittedAt: toMillis(resultData?.submissionTimestamp || resultData?.createdAt || attemptData?.submittedAt),
          answers: parseAnswers(attemptData?.answers || resultData?.answers, items.length),
          ...(Number.isFinite(resultScore) ? { score: resultScore } : {}),
          totalQuestions: Number(resultData?.totalQuestions || items.length),
          correctAnswersCount: Number(resultData?.correctAnswersCount || 0),
        };
        return { entry, attemptSnapshot, resultSnapshot, policyAttempt };
      }));
      const policy = publicExamAttemptPolicy(snapshots.map(item => item.policyAttempt), now);

      if (policy.currentAttempt) {
        const current = snapshots.find(item => item.entry.attemptId === policy.currentAttempt?.attemptId);
        if (!current) throw new Error('ATTEMPT_STATE_INVALID');
        return {
          attemptId: current.entry.attemptId,
          attemptNumber: current.entry.attemptNumber,
          status: 'STARTED',
          examId,
          title,
          difficulty: normalizeExamText(exam.difficulty, 'medium'),
          examVersion: Number(exam.version || 1),
          startedAt: new Date(policy.currentAttempt.startedAt || now).toISOString(),
          expiresAt: new Date(policy.currentAttempt.expiresAt || now).toISOString(),
          answers: policy.currentAttempt.answers || Array.from({ length: items.length }, () => []),
          items: items.map(item => ({ text: item.text, type: item.type, options: item.options })),
        };
      }

      const hasExpiredStartedAttempt = snapshots.some(item => item.policyAttempt.status === 'STARTED' && (item.policyAttempt.expiresAt || 0) <= now);
      if (hasExpiredStartedAttempt) throw new Error('ATTEMPT_EXPIRED');
      if (policy.canRetry && !retry) throw new Error('RETRY_REQUIRED');
      if (retry && !policy.canRetry) throw new Error('RETRY_NOT_ALLOWED');
      if (!policy.canStart) throw new Error('EXAM_ATTEMPTS_CLOSED');
      if (!stateSnapshot.exists) throw new Error('EXAM_STATE_NOT_READY');

      const attemptNumber = policy.canRetry ? 2 : 1;
      const attemptId = publicAttemptId(identity.uid, examId, attemptNumber);
      const attemptRef = firestore.doc(`attempts/${attemptId}`);
      const resultRef = firestore.doc(`results/${attemptId}`);
      const [duplicateAttempt, duplicateResult] = await Promise.all([transaction.get(attemptRef), transaction.get(resultRef)]);
      if (duplicateAttempt.exists || duplicateResult.exists) throw new Error('ATTEMPT_STATE_INVALID');
      const durationMinutes = Math.min(180, Math.max(1, Number(exam.durationMinutes) || 45));
      const startedAt = Timestamp.fromMillis(now);
      const expiresAt = Timestamp.fromMillis(now + durationMinutes * 60 * 1000);
      transaction.create(attemptRef, {
        attemptId,
        attemptNumber,
        userId: identity.uid,
        examId,
        examVersion: Number(exam.version || 1),
        startedAt,
        expiresAt,
        status: 'STARTED',
        answers: Array.from({ length: items.length }, () => []),
        submittedAt: null,
        answersHash: null,
        updatedAt: FieldValue.serverTimestamp(),
      });
      const nextAttempts = [...attemptEntries, { attemptId, attemptNumber }];
      transaction.set(stateRef, { examId, attempts: nextAttempts, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      return {
        attemptId,
        attemptNumber,
        status: 'STARTED',
        examId,
        title,
        difficulty: normalizeExamText(exam.difficulty, 'medium'),
        examVersion: Number(exam.version || 1),
        startedAt: startedAt.toDate().toISOString(),
        expiresAt: expiresAt.toDate().toISOString(),
        answers: Array.from({ length: items.length }, () => []),
        items: items.map(item => ({ text: item.text, type: item.type, options: item.options })),
      };
    });
    return send(res, 200, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر بدء الاختبار.';
    const errors: Record<string, [number, string]> = {
      EXAM_NOT_FOUND: [404, 'الامتحان غير موجود.'],
      EXAM_NOT_ACTIVE: [403, 'الامتحان غير متاح حالياً.'],
      EXAM_DATA_INVALID: [422, 'بيانات الاختبار تحتاج إلى تصحيح قبل أن يتمكن الطلاب من البدء.'],
      RETRY_REQUIRED: [409, 'النتيجة الأولى أقل من 50%. استخدم زر إعادة المحاولة المتاح لمحاولة واحدة فقط.'],
      RETRY_NOT_ALLOWED: [409, 'لا توجد محاولة إضافية متاحة لهذا الاختبار.'],
      EXAM_ATTEMPTS_CLOSED: [409, 'تم إغلاق المحاولات المتاحة لهذا الاختبار.'],
      ATTEMPT_EXPIRED: [410, 'انتهى وقت المحاولة السابقة ولا يمكن بدء محاولة أخرى.'],
      ATTEMPT_STATE_INVALID: [409, 'تعذر التحقق من حالة المحاولة؛ لم تُنشأ محاولة مكررة.'],
      EXAM_STATE_NOT_READY: [503, 'تعذر تهيئة حالة الاختبار بأمان. حاول مرة أخرى.'],
    };
    const mapped = errors[message];
    return send(res, mapped?.[0] || 500, { error: mapped?.[1] || 'تعذر بدء الاختبار حالياً.' });
  }
}
