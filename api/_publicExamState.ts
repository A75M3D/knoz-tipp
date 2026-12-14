import { createHash } from 'node:crypto';
import { normalizeExamText } from '../src/lib/examDomain.js';

export type StoredPublicAttempt = {
  attemptId: string;
  examId: string;
  attemptNumber: number;
  status: 'STARTED' | 'SUBMITTED' | 'EXPIRED' | 'UNKNOWN';
  startedAt?: number;
  expiresAt?: number;
  submittedAt?: number;
  answers: number[][];
  score?: number;
  totalQuestions?: number;
  correctAnswersCount?: number;
};

export function examStateDocumentId(examId: string) {
  return createHash('sha256').update(examId).digest('hex');
}

export function publicExamStateReference(firestore: any, uid: string, examId: string) {
  return firestore.doc(`users/${uid}/publicExamStates/${examStateDocumentId(examId)}`);
}

export function publicAttemptId(uid: string, examId: string, attemptNumber: number) {
  return createHash('sha256').update(`${uid}:${examId}:${attemptNumber}`).digest('hex');
}

export function toMillis(value: unknown): number | undefined {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : undefined;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    const parsed = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

function asAnswers(value: unknown): number[][] {
  if (!Array.isArray(value)) return [];
  return value.map(item => Array.isArray(item) ? item.map(Number).filter(Number.isInteger).sort((a, b) => a - b) : []);
}

function asResult(data: Record<string, unknown>, id: string) {
  const rawScore = Number(data.score ?? data.percentage);
  return {
    attemptId: normalizeExamText(data.attemptId, id),
    examId: normalizeExamText(data.examId),
    score: Number.isFinite(rawScore) ? rawScore : undefined,
    totalQuestions: Number.isFinite(Number(data.totalQuestions)) ? Number(data.totalQuestions) : undefined,
    correctAnswersCount: Number.isFinite(Number(data.correctAnswersCount)) ? Number(data.correctAnswersCount) : undefined,
    submittedAt: toMillis(data.submissionTimestamp || data.submittedAt || data.createdAt),
    answers: asAnswers(data.answers),
  };
}

/** Read legacy/public records only for the verified UID. This is used to seed
 * the per-user/per-exam state once and to build the student's state response. */
export async function getPublicExamAttemptsForStudent(firestore: any, uid: string): Promise<StoredPublicAttempt[]> {
  const attemptsCollection = firestore.collection('attempts');
  const resultsCollection = firestore.collection('results');
  const [attemptSnapshot, studentResultsSnapshot, legacyResultsSnapshot] = await Promise.all([
    attemptsCollection.where('userId', '==', uid).limit(1000).get(),
    resultsCollection.where('studentUid', '==', uid).limit(1000).get(),
    resultsCollection.where('userId', '==', uid).limit(1000).get(),
  ]);

  const resultByAttemptId = new Map<string, ReturnType<typeof asResult>>();
  for (const resultDoc of [...studentResultsSnapshot.docs, ...legacyResultsSnapshot.docs]) {
    const result = asResult(resultDoc.data() as Record<string, unknown>, resultDoc.id);
    if (result.examId) resultByAttemptId.set(result.attemptId || resultDoc.id, result);
  }

  const attemptRows = new Map<string, { id: string; data: Record<string, unknown> }>();
  for (const attemptDoc of attemptSnapshot.docs) {
    const data = attemptDoc.data() as Record<string, unknown>;
    const examId = normalizeExamText(data.examId);
    if (examId) attemptRows.set(attemptDoc.id, { id: attemptDoc.id, data });
  }

  const resultOnlyIds = new Set<string>();
  for (const [attemptId, result] of resultByAttemptId) {
    if (result.examId && !attemptRows.has(attemptId)) resultOnlyIds.add(attemptId);
  }

  const rows: Array<{ id: string; examId: string; data?: Record<string, unknown>; result?: ReturnType<typeof asResult> }> = [];
  for (const [id, row] of attemptRows) {
    const result = resultByAttemptId.get(id);
    rows.push({ id, examId: normalizeExamText(row.data.examId), data: row.data, result });
  }
  for (const id of resultOnlyIds) {
    const result = resultByAttemptId.get(id);
    if (result) rows.push({ id, examId: result.examId, result });
  }

  const grouped = new Map<string, typeof rows>();
  for (const row of rows) {
    const list = grouped.get(row.examId) || [];
    list.push(row);
    grouped.set(row.examId, list);
  }

  const output: StoredPublicAttempt[] = [];
  for (const [examId, examRows] of grouped) {
    examRows.sort((a, b) => (toMillis(a.data?.startedAt) || a.result?.submittedAt || 0) - (toMillis(b.data?.startedAt) || b.result?.submittedAt || 0));
    examRows.forEach((row, index) => {
      const attemptNumber = Number(row.data?.attemptNumber);
      const rawStatus = String(row.data?.status || (row.result ? 'SUBMITTED' : 'UNKNOWN')).toUpperCase();
      const status: StoredPublicAttempt['status'] = rawStatus === 'STARTED' || rawStatus === 'SUBMITTED' || rawStatus === 'EXPIRED' ? rawStatus : row.result ? 'SUBMITTED' : 'UNKNOWN';
      output.push({
        attemptId: row.id,
        examId,
        attemptNumber: Number.isInteger(attemptNumber) && attemptNumber > 0 ? attemptNumber : index + 1,
        status,
        startedAt: toMillis(row.data?.startedAt),
        expiresAt: toMillis(row.data?.expiresAt),
        submittedAt: row.result?.submittedAt || toMillis(row.data?.submittedAt),
        answers: asAnswers(row.data?.answers || row.result?.answers),
        ...(row.result?.score !== undefined ? { score: row.result.score } : {}),
        ...(row.result?.totalQuestions !== undefined ? { totalQuestions: row.result.totalQuestions } : {}),
        ...(row.result?.correctAnswersCount !== undefined ? { correctAnswersCount: row.result.correctAnswersCount } : {}),
      });
    });
  }
  return output.sort((a, b) => a.examId.localeCompare(b.examId) || a.attemptNumber - b.attemptNumber);
}

function parseStateAttempts(data: Record<string, unknown> | undefined) {
  const value = data?.attempts;
  if (!Array.isArray(value)) return [] as Array<{ attemptId: string; attemptNumber: number }>;
  return value.flatMap((entry, index) => {
    if (typeof entry === 'string' && entry) return [{ attemptId: entry, attemptNumber: index + 1 }];
    if (entry && typeof entry === 'object') {
      const row = entry as Record<string, unknown>;
      const attemptId = typeof row.attemptId === 'string' ? row.attemptId : '';
      const attemptNumber = Number(row.attemptNumber || index + 1);
      if (attemptId && Number.isInteger(attemptNumber) && attemptNumber > 0) return [{ attemptId, attemptNumber }];
    }
    return [];
  });
}

export async function ensurePublicExamState(firestore: any, uid: string, examId: string) {
  const reference = publicExamStateReference(firestore, uid, examId);
  const existing = await reference.get();
  if (existing.exists) return { reference, attempts: parseStateAttempts(existing.data() as Record<string, unknown>) };

  const legacy = (await getPublicExamAttemptsForStudent(firestore, uid)).filter(attempt => attempt.examId === examId);
  const entries = legacy.map((attempt, index) => ({ attemptId: attempt.attemptId, attemptNumber: attempt.attemptNumber || index + 1 }));
  await firestore.runTransaction(async (transaction: any) => {
    const snapshot = await transaction.get(reference);
    if (!snapshot.exists) transaction.create(reference, { examId, attempts: entries, createdAt: new Date(), updatedAt: new Date() });
  });
  const refreshed = await reference.get();
  return { reference, attempts: parseStateAttempts(refreshed.data() as Record<string, unknown> | undefined) };
}
