import { afterEach, describe, expect, it, vi } from 'vitest';

const authMocks = vi.hoisted(() => ({
  requireIdentity: vi.fn(),
  requireActiveSubscription: vi.fn(),
  getAdminApp: vi.fn(),
}));
const quotaMocks = vi.hoisted(() => ({ consumePdfExamGeneration: vi.fn() }));
vi.mock('./_auth.js', () => authMocks);
vi.mock('./_pdfExamQuota.js', () => quotaMocks);

import handler from './generate-exam.js';

function response() {
  const result: { statusCode?: number; body?: unknown } = {};
  return {
    result,
    status(code: number) { result.statusCode = code; return this; },
    json(value: unknown) { result.body = value; },
  };
}

const request = { method: 'POST', headers: { authorization: 'Bearer valid-token' }, body: { sourceText: 'private PDF text', questionCount: 10 } };

afterEach(() => vi.clearAllMocks());

describe('generate-exam subscription authorization', () => {
  it('rejects a user without an active subscription before quota or AI work', async () => {
    authMocks.requireIdentity.mockResolvedValue({ uid: 'student-1', isAdmin: false });
    authMocks.requireActiveSubscription.mockRejectedValue(new Error('Active subscription required.'));
    const res = response();

    await handler(request, res as never);

    expect(res.result.statusCode).toBe(403);
    expect(res.result.body).toEqual({ error: 'إنشاء الاختبارات متاح بعد تفعيل اشتراك ساري.' });
    expect(quotaMocks.consumePdfExamGeneration).not.toHaveBeenCalled();
    expect(authMocks.getAdminApp).not.toHaveBeenCalled();
  });

  it('fails closed when the server cannot verify subscription status', async () => {
    authMocks.requireIdentity.mockResolvedValue({ uid: 'student-1', isAdmin: false });
    authMocks.requireActiveSubscription.mockRejectedValue(new Error('Firestore temporarily unavailable.'));
    const res = response();

    await handler(request, res as never);

    expect(res.result.statusCode).toBe(503);
    expect(res.result.body).toEqual({ error: 'تعذر التحقق من الاشتراك حالياً.' });
    expect(quotaMocks.consumePdfExamGeneration).not.toHaveBeenCalled();
  });
});
