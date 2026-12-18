export const PDF_EXAM_GENERATION_LIMIT = 3;
export const PDF_EXAM_GENERATION_WINDOW_MS = 60 * 60 * 1000;

export type PdfExamQuota = { used: number; remaining: number; resetAt: string | null };
export type QuotaDocumentSnapshot = { exists: boolean; data: () => Record<string, unknown> | undefined };
export type QuotaDocumentReference = { path: string; get?: () => Promise<QuotaDocumentSnapshot> };
export type QuotaTransaction = {
  get: (reference: QuotaDocumentReference) => Promise<QuotaDocumentSnapshot>;
  set: (reference: QuotaDocumentReference, value: Record<string, unknown>, options?: { merge?: boolean }) => void;
};
export type QuotaFirestore = {
  doc: (path: string) => QuotaDocumentReference;
  runTransaction: <T>(work: (transaction: QuotaTransaction) => Promise<T>) => Promise<T>;
  get: (reference: QuotaDocumentReference) => Promise<QuotaDocumentSnapshot>;
};

function timestampMillis(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : null;
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    const result = (value as { toMillis: () => number }).toMillis();
    return Number.isFinite(result) ? result : null;
  }
  if (typeof value === 'string') {
    const result = Date.parse(value);
    return Number.isFinite(result) ? result : null;
  }
  return null;
}

export function activePdfExamRequests(value: unknown, now = Date.now()): number[] {
  if (!Array.isArray(value)) return [];
  const cutoff = now - PDF_EXAM_GENERATION_WINDOW_MS;
  return value.map(timestampMillis).filter((value): value is number => value !== null && value > cutoff && value <= now).sort((a, b) => a - b);
}

export function pdfExamQuotaFromTimestamps(value: unknown, now = Date.now()): PdfExamQuota {
  const active = activePdfExamRequests(value, now);
  const used = Math.min(PDF_EXAM_GENERATION_LIMIT, active.length);
  return {
    used,
    remaining: Math.max(0, PDF_EXAM_GENERATION_LIMIT - used),
    resetAt: used >= PDF_EXAM_GENERATION_LIMIT ? new Date(active[0] + PDF_EXAM_GENERATION_WINDOW_MS).toISOString() : null,
  };
}

/**
 * A single server-side quota document stores only the minimum timestamps needed
 * to enforce the rolling limit. It never stores a PDF, exam, answer, score, or
 * student practice-attempt record. Transaction retries make concurrent calls
 * for the same authenticated UID count atomically.
 */
export async function consumePdfExamGeneration(firestore: QuotaFirestore, uid: string, now = Date.now()) {
  const reference = firestore.doc(`pdfExamUsage/${uid}`);
  return firestore.runTransaction(async transaction => {
    const snapshot = await transaction.get(reference);
    const active = activePdfExamRequests(snapshot.exists ? snapshot.data()?.requestTimestamps : [], now);
    const quota = pdfExamQuotaFromTimestamps(active, now);
    if (quota.remaining === 0) return { allowed: false as const, ...quota };
    const next = [...active, now];
    transaction.set(reference, { requestTimestamps: next.map(value => new Date(value)), updatedAt: new Date(now) }, { merge: true });
    return { allowed: true as const, used: next.length, remaining: PDF_EXAM_GENERATION_LIMIT - next.length, resetAt: next.length >= PDF_EXAM_GENERATION_LIMIT ? new Date(next[0] + PDF_EXAM_GENERATION_WINDOW_MS).toISOString() : null };
  });
}

export async function readPdfExamQuota(firestore: Pick<QuotaFirestore, 'doc' | 'get'>, uid: string, now = Date.now()) {
  const reference = firestore.doc(`pdfExamUsage/${uid}`);
  const snapshot = reference.get ? await reference.get() : await firestore.get(reference);
  return pdfExamQuotaFromTimestamps(snapshot.exists ? snapshot.data()?.requestTimestamps : [], now);
}

export type FreePdfExamTrial = { trialUsed: boolean; trialAvailable: boolean };

export async function readFreePdfExamTrial(firestore: Pick<QuotaFirestore, 'doc' | 'get'>, uid: string): Promise<FreePdfExamTrial> {
  const reference = firestore.doc(`freePdfExamTrials/${uid}`);
  const snapshot = reference.get ? await reference.get() : await firestore.get(reference);
  const trialUsed = Boolean(snapshot.exists && snapshot.data()?.usedAt);
  return { trialUsed, trialAvailable: !trialUsed };
}

export async function consumeFreePdfExamTrial(firestore: QuotaFirestore, uid: string) {
  const reference = firestore.doc(`freePdfExamTrials/${uid}`);
  return firestore.runTransaction(async transaction => {
    const snapshot = await transaction.get(reference);
    if (snapshot.exists && snapshot.data()?.usedAt) return { allowed: false as const };
    transaction.set(reference, { usedAt: new Date() }, { merge: true });
    return { allowed: true as const };
  });
}
