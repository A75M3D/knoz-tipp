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
  vi.stubEnv('OPENROUTER_API_KEY', '');
  vi.stubEnv('OPENROUTER_API_KEY_1', 'openrouter-unit-test-key');
  for (let slot = 2; slot <= 32; slot += 1) {
    vi.stubEnv(`OPENROUTER_API_KEY_${slot}`, '');
  }
  vi.stubEnv('OPENROUTER_MODEL', 'google/gemini-3.5-flash');
  vi.stubEnv('AI_PROVIDER_TIMEOUT_MS', '5000');
  vi.stubEnv('OPENROUTER_CHAIN_TIMEOUT_MS', '10000');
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

describe('generate-exam provider routing', () => {
  it('falls back from a transient Gemini failure to OpenRouter and returns the generated exam', async () => {
    configureAuthorizedRequest();
    vi.stubEnv('GEMINI_API_KEY', 'gemini-unit-test-key');
    vi.stubEnv('GEMINI_MODEL', 'gemini-test-model');

    const calls: Array<{ url: string; authorization: string | null }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const authorization = new Headers(init?.headers).get('Authorization');
      calls.push({ url, authorization });

      if (url.startsWith('https://generativelanguage.googleapis.com/')) {
        return new Response(JSON.stringify({ error: { message: 'temporary upstream failure' } }), { status: 503 });
      }
      if (url === 'https://openrouter.ai/api/v1/chat/completions') {
        return new Response(JSON.stringify({ choices: [{ message: { content: generatedText() } }] }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      throw new Error(`Unexpected provider URL: ${url}`);
    });

    const res = response();
    await handler(request, res as never);

    expect(res.result.statusCode).toBe(200);
    expect(res.result.body).toMatchObject({
      exam: { questions: [question], difficulty: 'easy' },
      generatedBy: 'OpenRouter (google/gemini-3.5-flash)',
      ownerUid: 'student-1',
      remainingAttempts: 4,
    });
    expect(calls).toHaveLength(2);
    expect(calls[0].url).toContain('/models/gemini-test-model:generateContent');
    expect(calls[1]).toEqual({
      url: 'https://openrouter.ai/api/v1/chat/completions',
      authorization: 'Bearer openrouter-unit-test-key',
    });
  });

  it('keeps Gemini as the primary provider when Gemini returns a valid exam', async () => {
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
    });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('/models/gemini-test-model:generateContent');
  });
});
