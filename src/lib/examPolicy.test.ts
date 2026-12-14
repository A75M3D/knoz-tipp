import { describe, expect, it } from 'vitest';
import { publicExamAttemptPolicy, validatePublicAnswers, type PublicExamAttempt } from './examPolicy';

function submitted(attemptNumber: number, score: number): PublicExamAttempt {
  return { attemptId: `attempt-${attemptNumber}`, attemptNumber, status: 'SUBMITTED', score, submittedAt: attemptNumber };
}

describe('public exam attempt policy', () => {
  it('does not allow retry after a first result of 70%', () => {
    const state = publicExamAttemptPolicy([submitted(1, 70)]);
    expect(state.canRetry).toBe(false);
    expect(state.canStart).toBe(false);
    expect(state.closed).toBe(true);
  });

  it('does not allow retry after a first result of exactly 50%', () => {
    const state = publicExamAttemptPolicy([submitted(1, 50)]);
    expect(state.canRetry).toBe(false);
    expect(state.canStart).toBe(false);
    expect(state.closed).toBe(true);
  });

  it('allows exactly one retry after a first result of 49%', () => {
    const state = publicExamAttemptPolicy([submitted(1, 49)]);
    expect(state.canRetry).toBe(true);
    expect(state.canStart).toBe(true);
    expect(state.closed).toBe(false);
  });

  it('closes retries after the second attempt regardless of its score', () => {
    const state = publicExamAttemptPolicy([submitted(1, 49), submitted(2, 20)]);
    expect(state.canRetry).toBe(false);
    expect(state.canStart).toBe(false);
    expect(state.closed).toBe(true);
  });

  it('restores the unfinished attempt rather than offering a new start', () => {
    const state = publicExamAttemptPolicy([{ attemptId: 'in-progress', attemptNumber: 1, status: 'STARTED', answers: [[1], []], expiresAt: Date.now() + 60_000 }]);
    expect(state.currentAttempt?.attemptId).toBe('in-progress');
    expect(state.canStart).toBe(false);
    expect(state.canRetry).toBe(false);
  });
});

describe('public answer validation', () => {
  it('accepts partial progress with explicit empty arrays', () => {
    expect(validatePublicAnswers([[1], [], [0, 2]], [4, 4, 4], false)).toEqual([[1], [], [0, 2]]);
  });

  it('rejects missing, empty-on-submit, out-of-range, and duplicate answers', () => {
    expect(validatePublicAnswers([[1]], [4, 4])).toBeNull();
    expect(validatePublicAnswers([[1], []], [4, 4])).toBeNull();
    expect(validatePublicAnswers([[5], [0]], [4, 4])).toBeNull();
    expect(validatePublicAnswers([[1, 1], [0]], [4, 4])).toBeNull();
  });
});
