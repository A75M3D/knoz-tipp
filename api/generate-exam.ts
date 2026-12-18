import { getAdminApp, requireActiveSubscription, requireIdentity } from './_auth.js';

type Request = { method?: string; headers?: Record<string, string | string[] | undefined>; body?: unknown };
type Response = { status: (code: number) => Response; json: (value: unknown) => void };
type QuestionType = 'single' | 'multiple' | 'true-false';
type ExamQuestion = { text: string; type: QuestionType; options: string[]; correct: number[]; explanation: string; source?: string };

const MODEL = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const MAX_SOURCE_CHARS = 180_000;
const MAX_QUESTIONS = 50;

function jsonResponse(res: Response, status: number, payload: unknown) {
  res.status(status).json(payload);
}

function parseJson(text: string): { questions?: ExamQuestion[] } {
  const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as { questions?: unknown };
  if (!Array.isArray(parsed.questions)) throw new Error('Gemini returned an invalid question set.');
  const questions = parsed.questions.map((item): ExamQuestion => {
    const value = item as Record<string, unknown>;
    const type = value.type === 'multiple' || value.type === 'true-false' ? value.type : 'single';
    const options = Array.isArray(value.options) ? value.options.map(String).map(option => option.trim()).filter(Boolean) : [];
    const correct = Array.isArray(value.correct) ? value.correct.map(Number) : [Number(value.correct)];
    const expectedOptions = type === 'true-false' ? 2 : 4;
    const validCorrect = (type === 'single' || type === 'true-false' ? correct.length === 1 : correct.length >= 2)
      && correct.every(index => Number.isInteger(index) && index >= 0 && index < expectedOptions)
      && new Set(correct).size === correct.length;
    const validTrueFalse = type !== 'true-false' || (options[0] === 'صحيح' && options[1] === 'خطأ');
    if (!String(value.text || '').trim() || options.length !== expectedOptions || !validCorrect || !validTrueFalse) {
      throw new Error('Gemini returned an invalid question.');
    }
    return {
      text: String(value.text).trim(),
      type,
      options,
      correct,
      explanation: String(value.explanation || '').trim(),
      ...(value.source ? { source: String(value.source).trim() } : {}),
    };
  });
  return { questions };
}

export default async function handler(req: Request, res: Response) {
  if (req.method !== 'POST') return jsonResponse(res, 405, { error: 'Method not allowed.' });

  let identity;
  try {
    identity = await requireIdentity(req);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Authentication failed.';
    return jsonResponse(res, message === 'Authentication required.' ? 401 : 403, { error: message });
  }
  if (!process.env.GEMINI_API_KEY) return jsonResponse(res, 503, { error: 'Gemini is not configured on Vercel yet.' });

  const body = (req.body || {}) as Record<string, unknown>;
  const sourceText = typeof body.sourceText === 'string' ? body.sourceText.trim() : '';
  const requestedQuestions = Number(body.questionCount ?? 10);
  const difficulty = body.difficulty === 'easy' || body.difficulty === 'hard' ? body.difficulty : 'medium';
  if (!sourceText) return jsonResponse(res, 400, { error: 'PDF text is required.' });
  if (sourceText.length > MAX_SOURCE_CHARS) return jsonResponse(res, 413, { error: 'PDF text is too large.' });
  if (!Number.isInteger(requestedQuestions) || requestedQuestions < 1 || requestedQuestions > MAX_QUESTIONS) {
    return jsonResponse(res, 400, { error: `questionCount must be between 1 and ${MAX_QUESTIONS}.` });
  }
  let remainingAttempts: number | null = null;
  let quotaResetAt: string | null = null;
  try {
    const { getFirestore } = await import('firebase-admin/firestore');
    const firestore = getFirestore(await getAdminApp()) as unknown as QuotaFirestore;
    let subscribed = true;
    try {
      await requireActiveSubscription(identity.uid);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Subscription verification failed.';
      if (message !== 'Active subscription required.') return jsonResponse(res, 503, { error: 'تعذر التحقق من الاشتراك حالياً.' });
      subscribed = false;
    }
    if (subscribed) {
      const quota = await consumePdfExamGeneration(firestore, identity.uid);
      if (!quota.allowed) return jsonResponse(res, 429, { error: 'وصلت إلى الحد الأقصى البالغ 3 طلبات لإنشاء اختبار PDF خلال آخر ساعة.', remainingAttempts: 0, resetAt: quota.resetAt });
      remainingAttempts = quota.remaining;
      quotaResetAt = quota.resetAt;
    } else {
      const trial = await consumeFreePdfExamTrial(firestore, identity.uid);
      if (!trial.allowed) return jsonResponse(res, 403, { error: 'انتهت تجربتك المجانية. فعّل اشتراكاً للمتابعة.' });
    }
  } catch {
    // Fail closed: if the server cannot check/record the limit, do not call the AI provider.
    return jsonResponse(res, 503, { error: 'تعذر التحقق من حد إنشاء اختبارات PDF حالياً. حاول مرة أخرى لاحقاً.' });
  }

  const prompt = [
    'You generate medically educational questions strictly from the supplied source text.',
    'Do not use outside knowledge and do not invent unsupported facts.',
    `Generate exactly ${requestedQuestions} distinct questions at ${difficulty} difficulty. Mix question types: single, multiple, and true-false. Single questions have exactly four options and one correct index. Multiple questions have exactly four options and an array of two or more correct indices. True-false questions have exactly two options ["صحيح","خطأ"] and one correct index.`,
    'Include a concise explanation grounded in the source and a page/section reference when present.',
    'Return JSON only in this exact shape: {"questions":[{"text":"...","type":"single|multiple|true-false","options":["..."],"correct":[0],"explanation":"...","source":"..."}]}',
    `SOURCE TEXT:\n${sourceText}`,
  ].join('\n\n');

  try {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { responseMimeType: 'application/json', temperature: 0.35 } }),
    });
    const data = await response.json() as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; error?: { message?: string } };
    if (!response.ok) return jsonResponse(res, response.status >= 500 ? 502 : response.status, { error: data.error?.message || 'Gemini request failed.' });
    const text = data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
    const result = parseJson(text);
    return jsonResponse(res, 200, { exam: { ...result, difficulty }, generatedBy: MODEL, ownerUid: identity.uid, remainingAttempts, quotaResetAt });
  } catch (error) {
    return jsonResponse(res, 502, { error: error instanceof Error ? error.message : 'Could not generate the exam.' });
  }
}
import { consumeFreePdfExamTrial, consumePdfExamGeneration, type QuotaFirestore } from './_pdfExamQuota.js';
