import { describe, expect, it } from 'vitest';
import { isActiveSubscriptionData, isAdminIdentity } from './_auth.js';

const now = Date.UTC(2026, 11, 15, 10, 0, 0);

describe('server-side active subscription policy', () => {
  it('accepts active subscriptions with valid ISO dates, Date values, or Firestore-like timestamps', () => {
    expect(isActiveSubscriptionData({ status: 'active', startsAt: new Date(now - 1000).toISOString(), endsAt: new Date(now + 1000).toISOString() }, now)).toBe(true);
    expect(isActiveSubscriptionData({ status: 'active', startsAt: new Date(now - 1000), endsAt: new Date(now + 1000) }, now)).toBe(true);
    expect(isActiveSubscriptionData({ status: 'active', startsAt: { toMillis: () => now - 1000 }, endsAt: { toMillis: () => now + 1000 } }, now)).toBe(true);
  });

  it.each([
    [{ status: 'pending', endsAt: new Date(now + 1000).toISOString() }],
    [{ status: 'expired', endsAt: new Date(now + 1000).toISOString() }],
    [{ status: 'active', endsAt: new Date(now + 1000).toISOString() }],
    [{ status: 'active', startsAt: '', endsAt: new Date(now + 1000).toISOString() }],
    [{ status: 'active', endsAt: new Date(now).toISOString() }],
    [{ status: 'active', endsAt: new Date(now - 1).toISOString() }],
    [{ status: 'active', startsAt: new Date(now + 1).toISOString(), endsAt: new Date(now + 1000).toISOString() }],
    [{ status: 'active', startsAt: 'not-a-date', endsAt: new Date(now + 1000).toISOString() }],
    [{ status: 'active', startsAt: new Date(now - 1000).toISOString(), endsAt: 'not-a-date' }],
  ])('rejects inactive, not-yet-started, or malformed subscription data', data => {
    expect(isActiveSubscriptionData(data as { status?: unknown; startsAt?: unknown; endsAt?: unknown }, now)).toBe(false);
  });
});

describe('server-side admin identity policy', () => {
  it('requires a verified designated email unless a trusted admin claim is present', () => {
    expect(isAdminIdentity({ email: 'knozsupport@gmail.com', email_verified: false })).toBe(false);
    expect(isAdminIdentity({ email: 'KnozSupport@gmail.com', email_verified: true })).toBe(true);
    expect(isAdminIdentity({ email: 'other@example.com', email_verified: false, admin: true })).toBe(true);
  });
});
