import { getAdminApp, requireActiveSubscription, requireIdentity } from './_auth.js';
import { safeExternalExamUrl } from '../src/lib/externalExam.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined> };
type Response = { status: (code: number) => Response; json: (value: unknown) => void; setHeader?: (name: string, value: string) => void };
type ExternalExamDocument = { id: string; data: () => Record<string, unknown> };

function send(res: Response, status: number, body: unknown) {
  res.setHeader?.('Cache-Control', 'private, no-store, max-age=0');
  return res.status(status).json(body);
}

export function normalizePublicExternalExam(item: ExternalExamDocument) {
  const data = item.data();
  const url = safeExternalExamUrl(data.url);
  if (!url || data.published !== true) return null;
  const academicLevel = Number(data.academicLevel);
  return {
    id: item.id,
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : 'امتحان خارجي',
    description: typeof data.description === 'string' ? data.description.trim() : '',
    url,
    academicLevel: Number.isInteger(academicLevel) && academicLevel >= 1 && academicLevel <= 6 ? academicLevel : 1,
    published: true,
  };
}

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'GET') return send(res, 405, { error: 'Method not allowed.' });

  let identity;
  try {
    identity = await requireIdentity(req);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Authentication failed.';
    return send(res, message === 'Authentication required.' ? 401 : 403, { error: message });
  }

  try {
    await requireActiveSubscription(identity.uid);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Subscription verification failed.';
    const status = message === 'Active subscription required.' ? 403 : 503;
    return send(res, status, { error: status === 403 ? 'الامتحانات متاحة بعد تفعيل اشتراك ساري.' : 'تعذر التحقق من الاشتراك حالياً.' });
  }

  try {
    const { getFirestore } = await import('firebase-admin/firestore');
    const snapshot = await getFirestore(await getAdminApp()).collection('externalExams').where('published', '==', true).get();
    const exams = snapshot.docs.map(doc => normalizePublicExternalExam({ id: doc.id, data: () => doc.data() })).filter((exam): exam is NonNullable<typeof exam> => exam !== null);
    exams.sort((a, b) => a.academicLevel - b.academicLevel || a.title.localeCompare(b.title, 'ar'));
    return send(res, 200, { exams });
  } catch {
    return send(res, 503, { error: 'تعذر تحميل الامتحانات الخارجية حالياً.' });
  }
}
