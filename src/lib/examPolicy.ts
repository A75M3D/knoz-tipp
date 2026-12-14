export type PublicAttemptStatus = 'STARTED' | 'SUBMITTED' | 'EXPIRED' | 'UNKNOWN';
export type PublicExamAttempt = {
  attemptId: string;
  attemptNumber: number;
  status: PublicAttemptStatus;
  startedAt?: number;
  expiresAt?: number;
  submittedAt?: number;
  answers?: number[][];
  score?: number;
  totalQuestions?: number;
  correctAnswersCount?: number;
};

export type PublicExamAttemptPolicy = {
  attempts: PublicExamAttempt[];
  attemptCount: number;
  currentAttempt: PublicExamAttempt | null;
  latestResult: PublicExamAttempt | null;
  canStart: boolean;
  canRetry: boolean;
  closed: boolean;
};

export function publicExamAttemptPolicy(attempts: PublicExamAttempt[], now = Date.now()): PublicExamAttemptPolicy {
  const ordered = [...attempts].sort((a, b) => a.attemptNumber - b.attemptNumber || (a.startedAt || a.submittedAt || 0) - (b.startedAt || b.submittedAt || 0));
  const first = ordered.find(attempt => attempt.attemptNumber === 1) || ordered[0] || null;
  const second = ordered.find(attempt => attempt.attemptNumber === 2) || null;
  const currentAttempt = [...ordered].reverse().find(attempt => attempt.status === 'STARTED' && (!attempt.expiresAt || attempt.expiresAt > now)) || null;
  const latestResult = [...ordered].reverse().find(attempt => attempt.status === 'SUBMITTED' && typeof attempt.score === 'number') || null;
  const attemptCount = ordered.length;
  const canRetry = attemptCount === 1 && Boolean(first && first.status === 'SUBMITTED' && typeof first.score === 'number' && first.score < 50);
  const canStart = attemptCount === 0 || canRetry;
  const closed = attemptCount >= 2 || Boolean(first && first.status === 'SUBMITTED' && typeof first.score === 'number' && first.score >= 50);
  return { attempts: ordered, attemptCount, currentAttempt, latestResult, canStart, canRetry, closed };
}

export function validatePublicAnswers(answers: unknown, optionCounts: number[], requireAll = true): number[][] | null {
  if (!Array.isArray(answers) || answers.length !== optionCounts.length) return null;
  const normalized: number[][] = [];
  for (let index = 0; index < optionCounts.length; index += 1) {
    const value = answers[index];
    const answer = Array.isArray(value) ? value : [];
    if (requireAll && answer.length === 0) return null;
    if (answer.some(option => !Number.isInteger(option) || option < 0 || option >= optionCounts[index])) return null;
    if (new Set(answer).size !== answer.length) return null;
    normalized.push([...answer].sort((a, b) => a - b));
  }
  return normalized;
}
