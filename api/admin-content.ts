import { getAdminApp, requireIdentity } from './_auth.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
function send(res: Response, status: number, body: unknown) { return res.status(status).json(body); }

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed.' });
  try {
    const identity = await requireIdentity(req);
    if (!identity.isAdmin) return send(res, 403, { error: 'Administrator claim required.' });
    const body = (req.body || {}) as Record<string, unknown>;
    if (body.action !== 'delete-course-pdf') return send(res, 400, { error: 'Unsupported action.' });
    const courseId = String(body.courseId || '').trim();
    const fileUrl = String(body.fileUrl || '').trim();
    if (!courseId || !fileUrl) return send(res, 400, { error: 'courseId and fileUrl are required.' });
    const { getFirestore, FieldValue } = await import('firebase-admin/firestore');
    const firestore = getFirestore(await getAdminApp());
    const ref = firestore.doc(`courses/${courseId}`);
    const snapshot = await ref.get();
    if (!snapshot.exists) return send(res, 404, { error: 'الكورس غير موجود.' });
    const data = snapshot.data() as Record<string, unknown>;
    const pdfs = Array.isArray(data.pdfs) ? data.pdfs as Array<Record<string, unknown>> : [];
    const next = pdfs.filter(pdf => String(pdf.fileUrl || pdf.url || '') !== fileUrl);
    if (next.length === pdfs.length) return send(res, 404, { error: 'ملف PDF غير موجود.' });
    await ref.update({ pdfs: next, updatedAt: FieldValue.serverTimestamp() });
    return send(res, 200, { ok: true, deleted: fileUrl });
  } catch (error) {
    return send(res, 500, { error: error instanceof Error ? error.message : 'تعذر حذف ملف PDF.' });
  }
}
