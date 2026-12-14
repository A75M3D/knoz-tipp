import { getAdminApp, requireActiveSubscription, requireIdentity } from './_auth.js';
import { getPublicExamAttemptsForStudent } from './_publicExamState.js';
import { publicExamAttemptPolicy } from '../src/lib/examPolicy.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined> };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });
  let identity;
  try {
    identity = await requireIdentity(req);
    if (identity.isAdmin) return send(res, 403, { error: 'Student examination endpoint only.' });
    await requireActiveSubscription(identity.uid);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Authentication required.';
    return send(res, message === 'Active subscription required.' ? 403 : 401, { error: message });
  }

  try {
    const { getFirestore } = await import('firebase-admin/firestore');
    const attempts = await getPublicExamAttemptsForStudent(getFirestore(await getAdminApp()), identity.uid);
    const byExam = new Map<string, typeof attempts>();
    for (const attempt of attempts) {
      const list = byExam.get(attempt.examId) || [];
      list.push(attempt);
      byExam.set(attempt.examId, list);
    }
    const states: Record<string, unknown> = {};
    for (const [examId, records] of byExam) {
      const policy = publicExamAttemptPolicy(records);
      states[examId] = {
        attempts: policy.attempts,
        canStart: policy.canStart,
        canRetry: policy.canRetry,
        closed: policy.closed,
        currentAttemptId: policy.currentAttempt?.attemptId || null,
        latestResult: policy.latestResult || null,
      };
    }
    return send(res, 200, { states, syncedAt: new Date().toISOString() });
  } catch (error) {
    return send(res, 500, { error: error instanceof Error ? error.message : 'تعذر تحميل حالة الاختبارات.' });
  }
}
