import { createHash } from 'node:crypto';
import { getAdminApp, requireIdentity } from './_auth.js';
import { normalizeExamQuestion } from '../src/lib/examDomain.js';
import { validatePublicAnswers } from '../src/lib/examPolicy.js';
import { toMillis } from './_publicExamState.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }
function sameAnswers(a: number[], b: number[]) { return a.length === b.length && a.every((value, index) => value === b[index]); }

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  let identity;
  try { identity = await requireIdentity(req); } catch (error) {
    return send(res, 401, { error: error instanceof Error ? error.message : 'Authentication required.' });
  }
  if (identity.isAdmin) return send(res, 403, { error: 'Student examination endpoint only.' });
  const body = (req.body || {}) as Record<string, unknown>;
  const attemptId = typeof body.attemptId === 'string' ? body.attemptId.trim() : '';
  if (!attemptId || !Array.isArray(body.answers)) return send(res, 400, { error: 'attemptId and answers are required.' });

  try {
    const { getFirestore, FieldValue, Timestamp } = await import('firebase-admin/firestore');
    const firestore = getFirestore(await getAdminApp());
    const attemptRef = firestore.doc(`attempts/${attemptId}`);
    const resultRef = firestore.doc(`results/${attemptId}`);
    const result = await firestore.runTransaction(async (transaction: any) => {
      const [attemptSnapshot, resultSnapshot] = await Promise.all([transaction.get(attemptRef), transaction.get(resultRef)]);
      if (!attemptSnapshot.exists) throw new Error('ATTEMPT_NOT_FOUND');
      const attempt = attemptSnapshot.data() as Record<string, unknown>;
      if (attempt.userId !== identity.uid) throw new Error('ATTEMPT_FORBIDDEN');
      if (resultSnapshot.exists) {
        const saved = resultSnapshot.data() as Record<string, unknown>;
        return { alreadySubmitted: true, result: { resultId: attemptId, attemptNumber: Number(attempt.attemptNumber || 1), score: Number(saved.score ?? saved.percentage ?? 0), percentage: Number(saved.percentage ?? saved.score ?? 0), totalQuestions: Number(saved.totalQuestions || 0), correctAnswersCount: Number(saved.correctAnswersCount || 0), incorrectAnswersCount: Number(saved.incorrectAnswersCount || 0), gradingStatus: 'GRADED', breakdown: Array.isArray(saved.breakdown) ? saved.breakdown : [] } };
      }
      if (attempt.status !== 'STARTED') throw new Error('ATTEMPT_CLOSED');
      const expiresAt = toMillis(attempt.expiresAt);
      if (!expiresAt || Date.now() > expiresAt) throw new Error('ATTEMPT_EXPIRED');
      const examRef = firestore.doc(`exams/${String(attempt.examId || '')}`);
      const examSnapshot = await transaction.get(examRef);
      if (!examSnapshot.exists) throw new Error('EXAM_NOT_FOUND');
      const exam = examSnapshot.data() as Record<string, unknown>;
      if (Number(exam.version || 1) !== Number(attempt.examVersion || 1)) throw new Error('EXAM_VERSION_CHANGED');
      const rawItems = Array.isArray(exam.items) ? exam.items : Array.isArray(exam.questions) ? exam.questions : [];
      const items = rawItems.map(normalizeExamQuestion).filter((item): item is NonNullable<typeof item> => Boolean(item));
      if (!items.length || items.length !== rawItems.length) throw new Error('EXAM_DATA_INVALID');
      const answers = validatePublicAnswers(body.answers, items.map(item => item.options.length), true);
      if (!answers || answers.some((answer, index) => items[index].type !== 'multiple' && answer.length !== 1)) throw new Error('ANSWER_INVALID');

      let correctCount = 0;
      const breakdown = items.map((question, index) => {
        const correct = [...question.correct].sort((a, b) => a - b);
        const answer = answers[index];
        const correctAnswer = sameAnswers(correct, answer);
        if (correctAnswer) correctCount += 1;
        return { question: index + 1, correct: correctAnswer };
      });
      const totalQuestions = items.length;
      const percentage = totalQuestions ? Math.round((correctCount / totalQuestions) * 10000) / 100 : 0;
      const completedAt = Timestamp.now();
      const official = {
        resultId: attemptId,
        attemptId,
        attemptNumber: Number(attempt.attemptNumber || 1),
        studentUid: identity.uid,
        examId: String(attempt.examId),
        examinationVersion: Number(attempt.examVersion || 1),
        difficulty: typeof exam.difficulty === 'string' ? exam.difficulty : 'medium',
        answers,
        totalQuestions,
        correctAnswersCount: correctCount,
        incorrectAnswersCount: totalQuestions - correctCount,
        score: percentage,
        percentage,
        startedAt: attempt.startedAt || null,
        submissionTimestamp: completedAt,
        gradingStatus: 'GRADED',
        breakdown,
        answersHash: createHash('sha256').update(JSON.stringify(answers)).digest('hex'),
        createdAt: FieldValue.serverTimestamp(),
      };
      transaction.create(resultRef, official);
      transaction.update(attemptRef, { status: 'SUBMITTED', answers, submittedAt: completedAt, answersHash: official.answersHash, updatedAt: FieldValue.serverTimestamp() });
      return { alreadySubmitted: false, result: { resultId: attemptId, attemptNumber: official.attemptNumber, score: percentage, percentage, totalQuestions, correctAnswersCount: correctCount, incorrectAnswersCount: totalQuestions - correctCount, gradingStatus: 'GRADED', breakdown } };
    });
    return send(res, 200, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not grade examination.';
    const codes: Record<string, [number, string]> = {
      ATTEMPT_NOT_FOUND: [404, 'المحاولة غير موجودة.'],
      ATTEMPT_FORBIDDEN: [403, 'لا تملك صلاحية هذه المحاولة.'],
      ATTEMPT_CLOSED: [409, 'تم إغلاق هذه المحاولة.'],
      ATTEMPT_EXPIRED: [410, 'انتهى وقت الامتحان.'],
      EXAM_NOT_FOUND: [404, 'نسخة الامتحان غير موجودة.'],
      EXAM_VERSION_CHANGED: [409, 'تغيّرت نسخة الامتحان أثناء المحاولة.'],
      EXAM_DATA_INVALID: [422, 'بيانات الامتحان تحتاج إلى تصحيح.'],
      ANSWER_INVALID: [400, 'أكمل جميع الأسئلة وأرسل اختياراً صالحاً لكل سؤال.'],
    };
    const mapped = codes[message];
    return send(res, mapped?.[0] || 500, { error: mapped?.[1] || 'تعذر تصحيح الاختبار حالياً.' });
  }
}
