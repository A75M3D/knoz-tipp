import { describe, expect, it } from 'vitest';
import { consumeFreePdfExamTrial, consumePdfExamGeneration, PDF_EXAM_GENERATION_LIMIT, PDF_EXAM_GENERATION_WINDOW_MS, pdfExamQuotaFromTimestamps, readFreePdfExamTrial, type QuotaDocumentReference, type QuotaDocumentSnapshot, type QuotaTransaction } from './_pdfExamQuota.js';

class MemoryQuotaStore {
  private values = new Map<string, Record<string, unknown>>();
  private queue: Promise<unknown> = Promise.resolve();
  doc(path: string): QuotaDocumentReference { return { path }; }
  async get(reference: QuotaDocumentReference): Promise<QuotaDocumentSnapshot> {
    const value = this.values.get(reference.path);
    return { exists: Boolean(value), data: () => value };
  }
  runTransaction<T>(work: (transaction: QuotaTransaction) => Promise<T>): Promise<T> {
    const result = this.queue.then(() => work({
      get: reference => this.get(reference),
      set: (reference, value, options) => {
        const existing = this.values.get(reference.path) || {};
        this.values.set(reference.path, options?.merge ? { ...existing, ...value } : value);
      },
    }));
    this.queue = result.then(() => undefined, () => undefined);
    return result;
  }
}

const now = Date.UTC(2026, 11, 14, 12, 0, 0);

describe('PDF exam generation quota', () => {
  it('allows three requests and rejects the fourth during the rolling one-hour window', async () => {
    const store = new MemoryQuotaStore();
    for (let index = 0; index < PDF_EXAM_GENERATION_LIMIT; index += 1) {
      const result = await consumePdfExamGeneration(store, 'student-a', now + index);
      expect(result.allowed).toBe(true);
      expect(result.remaining).toBe(PDF_EXAM_GENERATION_LIMIT - index - 1);
    }
    const blocked = await consumePdfExamGeneration(store, 'student-a', now + 10);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.resetAt).toBe(new Date(now + PDF_EXAM_GENERATION_WINDOW_MS).toISOString());
  });

  it('releases exactly the expired timestamp after one hour', () => {
    const quota = pdfExamQuotaFromTimestamps(Array.from({ length: PDF_EXAM_GENERATION_LIMIT }, (_, index) => now + index), now + PDF_EXAM_GENERATION_WINDOW_MS);
    expect(quota.used).toBe(PDF_EXAM_GENERATION_LIMIT - 1);
    expect(quota.remaining).toBe(1);
    expect(quota.resetAt).toBeNull();
  });

  it('keeps requests in the last 24 hours and isolates usage by authenticated UID', async () => {
    const store = new MemoryQuotaStore();
    await consumePdfExamGeneration(store, 'student-a', now);
    const studentB = await consumePdfExamGeneration(store, 'student-b', now);
    expect(studentB.remaining).toBe(PDF_EXAM_GENERATION_LIMIT - 1);
    const studentA = await consumePdfExamGeneration(store, 'student-a', now + PDF_EXAM_GENERATION_WINDOW_MS - 1);
    expect(studentA.remaining).toBe(PDF_EXAM_GENERATION_LIMIT - 2);
  });

  it('serializes concurrent requests so at most three are allowed', async () => {
    const store = new MemoryQuotaStore();
    const results = await Promise.all(Array.from({ length: 6 }, () => consumePdfExamGeneration(store, 'student-a', now)));
    expect(results.filter(result => result.allowed)).toHaveLength(3);
    expect(results.filter(result => !result.allowed)).toHaveLength(3);
  });

  it('reports one free trial when its document is absent and marks it used afterward', async () => {
    const store = new MemoryQuotaStore();
    expect(await readFreePdfExamTrial(store, 'student-a')).toEqual({ trialUsed: false, trialAvailable: true });
    expect((await consumeFreePdfExamTrial(store, 'student-a')).allowed).toBe(true);
    expect(await readFreePdfExamTrial(store, 'student-a')).toEqual({ trialUsed: true, trialAvailable: false });
  });

  it('allows only one concurrent free-trial consumption per UID', async () => {
    const store = new MemoryQuotaStore();
    const results = await Promise.all(Array.from({ length: 4 }, () => consumeFreePdfExamTrial(store, 'student-a')));
    expect(results.filter(result => result.allowed)).toHaveLength(1);
    expect(results.filter(result => !result.allowed)).toHaveLength(3);
  });

  it('does not affect the regular subscriber quota', async () => {
    const store = new MemoryQuotaStore();
    await consumeFreePdfExamTrial(store, 'student-a');
    const quota = await consumePdfExamGeneration(store, 'student-a', now);
    expect(quota.allowed).toBe(true);
    expect(quota.remaining).toBe(PDF_EXAM_GENERATION_LIMIT - 1);
  });
});
