import { afterEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  requireIdentity: vi.fn(),
  requireActiveSubscription: vi.fn(),
  getAdminApp: vi.fn(),
}));
const quotaMocks = vi.hoisted(() => ({ consumePdfExamGeneration: vi.fn() }));
const firestoreMocks = vi.hoisted(() => ({ getFirestore: vi.fn() }));

vi.mock('./_auth.js', () => authMocks);
vi.mock('./_pdfExamQuota.js', () => quotaMocks);
vi.mock('firebase-admin/firestore', () => firestoreMocks);

import handler from './generate-exam.js';

function response() {
  const result: { statusCode?: number; body?: unknown } = {};
  return {
    result,
    status(code: number) { result.statusCode = code; return this; },
    json(value: unknown) { result.body = value; },
  };
}

const question = {
  text: 'ما الوظيفة الأساسية للمعلومة الواردة في المصدر؟',
  type: 'single',
  options: ['الخيار أ', 'الخيار ب', 'الخيار ج', 'الخيار د'],
  correct: [0],
  explanation: 'الإجابة مستندة إلى النص التجريبي.',
  source: 'صفحة 1',
};

function generatedText() {
  return JSON.stringify({ questions: [question] });
}

function configureAuthorizedRequest() {
  authMocks.requireIdentity.mockResolvedValue({ uid: 'student-1', isAdmin: false });
  authMocks.requireActiveSubscription.mockResolvedValue(undefined);
  authMocks.getAdminApp.mockResolvedValue({});
  firestoreMocks.getFirestore.mockReturnValue({});
  quotaMocks.consumePdfExamGeneration.mockResolvedValue({
    allowed: true,
    remaining: 4,
    resetAt: '2026-12-16T00:00:00.000Z',
  });
  vi.stubEnv('GEMINI_API_KEY', '');
  vi.stubEnv('AI_PROVIDER_TIMEOUT_MS', '5000');
}

const request = {
  method: 'POST',
  headers: { authorization: 'Bearer valid-test-token' },
  body: { sourceText: 'نص مصدر تجريبي موثوق.', questionCount: 1, difficulty: 'easy' },
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe('generate-exam Gemini-only routing', () => {
  it('generates the exam through Gemini when Gemini returns a valid exam', async () => {
    configureAuthorizedRequest();
    vi.stubEnv('GEMINI_API_KEY', 'gemini-unit-test-key');
    vi.stubEnv('GEMINI_MODEL', 'gemini-test-model');

    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      return new Response(JSON.stringify({
        candidates: [{ content: { parts: [{ text: generatedText() }] } }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    const res = response();
    await handler(request, res as never);

    expect(res.result.statusCode).toBe(200);
    expect(res.result.body).toMatchObject({
      exam: { questions: [question], difficulty: 'easy' },
      generatedBy: 'gemini-test-model',
      ownerUid: 'student-1',
      remainingAttempts: 4,
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('/models/gemini-test-model:generateContent');
  });

  it('does not fall back to another provider when Gemini fails', async () => {
    configureAuthorizedRequest();
    vi.stubEnv('GEMINI_API_KEY', 'gemini-unit-test-key');

    const calls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      calls.push(url);
      return new Response(JSON.stringify({ error: { message: 'temporary upstream failure' } }), { status: 503 });
    });

    const res = response();
    await handler(request, res as never);

    expect(res.result.statusCode).toBe(503);
    expect(res.result.body).toEqual({ error: 'تعذر إنشاء الاختبار حالياً. حاول مرة أخرى بعد قليل.' });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('generativelanguage.googleapis.com');
  });

  it('requires a Gemini API key and does not call any provider without it', async () => {
    configureAuthorizedRequest();
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const res = response();
    await handler(request, res as never);

    expect(res.result.statusCode).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
