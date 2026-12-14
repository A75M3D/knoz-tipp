import { getAdminApp, requireActiveSubscription, requireIdentity } from './_auth.js';
import { normalizeExamQuestion, normalizeExamText, publicQuestion } from '../src/lib/examDomain.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined> };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }

function dateValue(value: unknown) {
  if (value && typeof value === 'object' && 'toMillis' in value && typeof (value as { toMillis?: unknown }).toMillis === 'function') {
    return (value as { toMillis: () => number }).toMillis();
  }
  const time = new Date(String(value || '')).getTime();
  return Number.isFinite(time) ? time : 0;
}

function isPublishedExam(data: Record<string, unknown>) {
  const status = normalizeExamText(data.status).toUpperCase();
  return status === 'ACTIVE' || status === 'PUBLISHED' || data.published === true || data.isPublished === true;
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
    // Read a bounded set once, then normalize legacy publication fields. This
    // avoids hiding exams created before `status: ACTIVE` became canonical.
    const snapshot = await getFirestore(await getAdminApp()).collection('exams').orderBy('createdAt', 'desc').limit(200).get();
    const exams = snapshot.docs
      .map(item => {
        const data = item.data() as Record<string, unknown>;
        if (!isPublishedExam(data)) return null;
        const rawItems = Array.isArray(data.items) ? data.items : Array.isArray(data.questions) ? data.questions : [];
        const items = rawItems.map(normalizeExamQuestion).filter((question): question is NonNullable<typeof question> => Boolean(question));
        if (!items.length || items.length !== rawItems.length) return null;
        const questionCount = Number(data.questionCount || (typeof data.questions === 'number' ? data.questions : items.length));
        return {
          id: item.id,
          title: normalizeExamText(data.title, 'امتحان'),
          subject: normalizeExamText(data.subject),
          durationMinutes: Number(data.durationMinutes || 20),
          questions: Number.isFinite(questionCount) && questionCount > 0 ? questionCount : items.length,
          maxScore: Number(data.maxScore || 100),
          // Return question text/options only. Correct answers, explanations and PDFs never leave the trusted API.
          items: items.map(publicQuestion),
          createdAt: dateValue(data.createdAt),
        };
      })
      .filter(Boolean)
      .sort((a, b) => (b?.createdAt || 0) - (a?.createdAt || 0));
    return send(res, 200, { exams, syncedAt: new Date().toISOString() });
  } catch (error) {
    return send(res, 500, { error: error instanceof Error ? error.message : 'تعذر تحميل الاختبارات المنشورة.' });
  }
}
