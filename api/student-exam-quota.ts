import { getAdminApp, requireActiveSubscription, requireIdentity } from './_auth.js';
import { readFreePdfExamTrial, readPdfExamQuota, type QuotaFirestore } from './_pdfExamQuota.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined> };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  let identity;
  try {
    identity = await requireIdentity(req);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Authentication required.';
    return send(res, message === 'Authentication required.' ? 401 : 403, { error: message });
  }
  if (identity.isAdmin) return send(res, 403, { error: 'Student quota endpoint only.' });

  try {
    const { getFirestore } = await import('firebase-admin/firestore');
    const firestore = getFirestore(await getAdminApp()) as unknown as QuotaFirestore;
    try {
      await requireActiveSubscription(identity.uid);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Subscription verification failed.';
      if (message !== 'Active subscription required.') return send(res, 503, { error: 'تعذر التحقق من الاشتراك حالياً.' });
      const trial = await readFreePdfExamTrial(firestore, identity.uid);
      return send(res, 200, { used: 0, remaining: 0, resetAt: null, subscribed: false, ...trial });
    }
    const quota = await readPdfExamQuota(firestore, identity.uid);
    return send(res, 200, { ...quota, subscribed: true });
  } catch (error) {
    return send(res, 500, { error: error instanceof Error ? error.message : 'تعذر التحقق من رصيد المحاولات.' });
  }
}
