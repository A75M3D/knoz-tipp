import { createHash } from 'node:crypto';
import { getAdminApp, requireIdentity } from './_auth.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }
function normalizedAnswers(value: unknown): number[][] { return Array.isArray(value) ? value.map(answer => Array.isArray(answer) ? answer.map(Number).filter(Number.isInteger).sort((a, b) => a - b) : []) : []; }
function sameAnswers(a: number[], b: number[]) { return a.length === b.length && a.every((value, index) => value === b[index]); }

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  let identity;
  try { identity = await requireIdentity(req); } catch (error) { return send(res, 401, { error: error instanceof Error ? error.message : 'Authentication required.' }); }
  const body = (req.body || {}) as Record<string, unknown>;
  const attemptId = typeof body.attemptId === 'string' ? body.attemptId.trim() : '';
  const answers = normalizedAnswers(body.answers);
  if (!attemptId || !answers.length) return send(res, 400, { error: 'attemptId and answers are required.' });
  try {
    const { getFirestore, FieldValue, Timestamp } = await import('firebase-admin/firestore');
    const firestore = getFirestore(await getAdminApp());
    const attemptRef = firestore.doc(`attempts/${attemptId}`);
    const resultRef = firestore.doc(`results/${attemptId}`);
    const result = await firestore.runTransaction(async transaction => {
      const [attemptSnap, resultSnap] = await Promise.all([transaction.get(attemptRef), transaction.get(resultRef)]);
      if (!attemptSnap.exists) throw new Error('ATTEMPT_NOT_FOUND');
      const attempt = attemptSnap.data() as Record<string, unknown>;
      if (attempt.userId !== identity.uid) throw new Error('ATTEMPT_FORBIDDEN');
      if (resultSnap.exists) return { alreadySubmitted: true, result: resultSnap.data() };
      if (attempt.status !== 'STARTED') throw new Error('ATTEMPT_CLOSED');
      const expiresAt = attempt.expiresAt && typeof attempt.expiresAt === 'object' && 'toMillis' in attempt.expiresAt ? (attempt.expiresAt as { toMillis: () => number }).toMillis() : new Date(String(attempt.expiresAt || '')).getTime();
      if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) throw new Error('ATTEMPT_EXPIRED');
      const examSnap = await transaction.get(firestore.doc(`exams/${String(attempt.examId)}`));
      if (!examSnap.exists) throw new Error('EXAM_NOT_FOUND');
      const exam = examSnap.data() as Record<string, unknown>;
      const items = (Array.isArray(exam.items) ? exam.items : Array.isArray(exam.questions) ? exam.questions : []) as Array<Record<string, unknown>>;
      if (answers.length !== items.length) throw new Error('ANSWER_COUNT_INVALID');
      let correctCount = 0;
      const breakdown = items.map((question, index) => {
        const correct = Array.isArray(question.correct) ? question.correct.map(Number).sort((a, b) => a - b) : [];
        const answer = answers[index] || [];
        const correctAnswer = sameAnswers(correct, answer);
        if (correctAnswer) correctCount += 1;
        return { question: index + 1, correct: correctAnswer };
      });
      const totalQuestions = items.length;
      const percentage = totalQuestions ? Math.round((correctCount / totalQuestions) * 10000) / 100 : 0;
      const completedAt = Timestamp.now();
      const official = { resultId: attemptId, attemptId, studentUid: identity.uid, examId: String(attempt.examId), examinationVersion: Number(attempt.examVersion || 1), difficulty: String(exam.difficulty || 'medium'), answers, totalQuestions, correctAnswersCount: correctCount, incorrectAnswersCount: totalQuestions - correctCount, score: percentage, percentage, startedAt: attempt.startedAt || null, submissionTimestamp: completedAt, gradingStatus: 'GRADED', breakdown, answersHash: createHash('sha256').update(JSON.stringify(answers)).digest('hex'), createdAt: FieldValue.serverTimestamp() };
      transaction.create(resultRef, official);
      transaction.update(attemptRef, { status: 'SUBMITTED', submittedAt: completedAt, answersHash: official.answersHash, updatedAt: FieldValue.serverTimestamp() });
      return { alreadySubmitted: false, result: { resultId: attemptId, score: percentage, percentage, totalQuestions, correctAnswersCount: correctCount, incorrectAnswersCount: totalQuestions - correctCount, gradingStatus: 'GRADED', breakdown } };
    });
    return send(res, 200, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not grade examination.';
    const codes: Record<string, [number, string]> = { ATTEMPT_NOT_FOUND: [404, 'المحاولة غير موجودة.'], ATTEMPT_FORBIDDEN: [403, 'لا تملك صلاحية هذه المحاولة.'], ATTEMPT_CLOSED: [409, 'تم إغلاق هذه المحاولة.'], ATTEMPT_EXPIRED: [410, 'انتهى وقت الامتحان.'], EXAM_NOT_FOUND: [404, 'نسخة الامتحان غير موجودة.'], ANSWER_COUNT_INVALID: [400, 'عدد الإجابات لا يطابق عدد الأسئلة.'] };
    const mapped = codes[message];
    return send(res, mapped?.[0] || 500, { error: mapped?.[1] || message });
  }
}
