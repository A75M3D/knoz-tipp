import { getAdminApp, requireActiveSubscription, requireIdentity } from './_auth.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined> };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }
function dateValue(value: unknown) {
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') return (value as { toMillis: () => number }).toMillis();
  const time = new Date(String(value || '')).getTime();
  return Number.isFinite(time) ? time : 0;
}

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
    const collection = getFirestore(await getAdminApp()).collection('results');
    const snapshots = await Promise.all([
      collection.where('studentUid', '==', identity.uid).limit(1000).get(),
      collection.where('userId', '==', identity.uid).limit(1000).get(),
    ]);
    const byId = new Map(snapshots.flatMap(snapshot => snapshot.docs).map(item => [item.id, item]));
    const results = Array.from(byId.values())
      .map(item => ({ id: item.id, data: item.data() as Record<string, unknown> }))
      .map(({ id, data }) => ({
        id,
        examId: String(data.examId || ''),
        score: Number(data.score ?? data.percentage ?? 0),
        percentage: Number(data.percentage ?? data.score ?? 0),
        totalQuestions: Number(data.totalQuestions || 0),
        correctAnswersCount: Number(data.correctAnswersCount || 0),
        submittedAt: dateValue(data.submissionTimestamp || data.createdAt),
      }))
      .filter(result => result.examId)
      .sort((a, b) => b.submittedAt - a.submittedAt);
    return send(res, 200, { results });
  } catch (error) {
    return send(res, 500, { error: error instanceof Error ? error.message : 'تعذر تحميل درجات الاختبارات.' });
  }
}
