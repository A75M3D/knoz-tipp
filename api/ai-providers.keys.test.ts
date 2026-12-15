import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateWithOpenRouter } from './_aiProviders.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe('OpenRouter API key slots', () => {
  it('uses the unsuffixed key alongside numbered keys as a fallback pool', async () => {
    vi.stubEnv('OPENROUTER_API_KEY', 'openrouter-base-test-key');
    vi.stubEnv('OPENROUTER_API_KEY_1', 'openrouter-numbered-test-key');
    for (let slot = 2; slot <= 32; slot += 1) {
      vi.stubEnv(`OPENROUTER_API_KEY_${slot}`, '');
    }

    const authorizationHeaders: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_input, init) => {
      authorizationHeaders.push(new Headers(init?.headers).get('Authorization') || '');
      if (authorizationHeaders.length === 1) return new Response('invalid key', { status: 401 });
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"questions":[]}' } }] }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    });

    const result = await generateWithOpenRouter('test prompt', 'test-user', 1);

    expect(authorizationHeaders).toHaveLength(2);
    expect(new Set(authorizationHeaders)).toEqual(new Set([
      'Bearer openrouter-base-test-key',
      'Bearer openrouter-numbered-test-key',
    ]));
    expect(result.text).toBe('{"questions":[]}');
  });
});
