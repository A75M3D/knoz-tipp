import { randomUUID } from 'node:crypto';
import { requireActiveSubscription, requireIdentity, getAdminApp } from './_auth.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };

const MAX_STARTS = 5;
const WINDOW_MS = 24 * 60 * 60 * 1000;
const DURATION_FALLBACK = 45;

function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }
function dateValue(value: unknown) { return value instanceof Date ? value.getTime() : typeof value === 'object' && value && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function' ? (value as { toMillis: () => number }).toMillis() : new Date(String(value || '')).getTime(); }

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  let identity;
  try { identity = await requireIdentity(req); } catch (error) { return send(res, 401, { error: error instanceof Error ? error.message : 'Authentication required.' }); }
  if (identity.isAdmin) return send(res, 403, { error: 'Student examination endpoint only.' });
  const body = (req.body || {}) as Record<string, unknown>;
  const examId = typeof body.examId === 'string' ? body.examId.trim() : '';
  if (!examId) return send(res, 400, { error: 'examId is required.' });
  try {
    await requireActiveSubscription(identity.uid);
    const { getFirestore, Timestamp, FieldValue } = await import('firebase-admin/firestore');
    const firestore = getFirestore(await getAdminApp());
    const now = Date.now();
    const attemptId = randomUUID();
    const attemptRef = firestore.doc(`attempts/${attemptId}`);
    const counterRef = firestore.doc(`users/${identity.uid}/examCounters/general`);
    const examRef = firestore.doc(`exams/${examId}`);
    const result = await firestore.runTransaction(async transaction => {
      const [examSnap, counterSnap] = await Promise.all([transaction.get(examRef), transaction.get(counterRef)]);
      if (!examSnap.exists) throw new Error('EXAM_NOT_FOUND');
      const exam = examSnap.data() as Record<string, unknown>;
      if (exam.status !== 'ACTIVE' && exam.published !== true && exam.isPublished !== true) throw new Error('EXAM_NOT_ACTIVE');
      const starts = Array.isArray(counterSnap.data()?.starts) ? counterSnap.data()?.starts.map(value => dateValue(value)).filter(value => Number.isFinite(value) && value > now - WINDOW_MS) : [];
      if (starts.length >= MAX_STARTS) {
        const nextEligibleAt = new Date(Math.min(...starts) + WINDOW_MS).toISOString();
        throw new Error(`LIMIT:${nextEligibleAt}`);
      }
      const duration = Math.max(1, Number(exam.durationMinutes || DURATION_FALLBACK));
      const version = Number(exam.version || 1);
      const startedAt = Timestamp.now();
      const expiresAt = Timestamp.fromMillis(now + duration * 60 * 1000);
      transaction.set(counterRef, { starts: [...starts.map(value => Timestamp.fromMillis(value)), startedAt], updatedAt: FieldValue.serverTimestamp() }, { merge: true });
      transaction.create(attemptRef, { attemptId, userId: identity.uid, examId, examVersion: version, startedAt, expiresAt, status: 'STARTED', submittedAt: null, answersHash: null });
      return { attemptId, exam, version, startedAt: startedAt.toDate().toISOString(), expiresAt: expiresAt.toDate().toISOString() };
    });
    const exam = result.exam;
    const items = Array.isArray(exam.items) ? exam.items : Array.isArray(exam.questions) ? exam.questions : [];
    return send(res, 200, { attemptId: result.attemptId, examId, examVersion: result.version, startedAt: result.startedAt, expiresAt: result.expiresAt, title: String(exam.title || 'امتحان'), difficulty: String(exam.difficulty || 'medium'), items: items.map((item: Record<string, unknown>) => ({ text: String(item.text || ''), type: item.type, options: Array.isArray(item.options) ? item.options.map(String) : [] })) });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not start examination.';
    if (message.startsWith('LIMIT:')) return send(res, 429, { error: 'تم بلوغ حد 5 امتحانات خلال آخر 24 ساعة.', nextEligibleAt: message.slice(6) });
    if (message === 'EXAM_NOT_FOUND') return send(res, 404, { error: 'الامتحان غير موجود.' });
    if (message === 'EXAM_NOT_ACTIVE') return send(res, 403, { error: 'الامتحان غير متاح حالياً.' });
    if (message === 'Active subscription required.') return send(res, 403, { error: 'يلزم اشتراك فعال لبدء الامتحان.' });
    return send(res, 500, { error: message });
  }
}
