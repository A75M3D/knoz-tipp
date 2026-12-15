import { describe, expect, it } from 'vitest';
import { isSubscriptionActive, type SubscriptionInvoice } from './subscription';

const now = Date.UTC(2026, 11, 15, 10, 0, 0);
const invoice = (overrides: Partial<SubscriptionInvoice> = {}): SubscriptionInvoice => ({
  id: 'invoice-1', invoiceNumber: 'KNOZ-1', studentId: 'student-1', studentName: 'طالب', planMonths: 1,
  amount: 100, currency: 'SDG', issuedAt: new Date(now - 1000).toISOString(),
  startsAt: new Date(now - 1000).toISOString(), endsAt: new Date(now + 1000).toISOString(), status: 'paid', ...overrides,
});

describe('isSubscriptionActive', () => {
  it('accepts a paid subscription only inside its start/end window', () => {
    expect(isSubscriptionActive(invoice(), now)).toBe(true);
    expect(isSubscriptionActive(invoice({ startsAt: new Date(now + 1).toISOString() }), now)).toBe(false);
    expect(isSubscriptionActive(invoice({ endsAt: new Date(now).toISOString() }), now)).toBe(false);
  });

  it('rejects unpaid and malformed invoices', () => {
    expect(isSubscriptionActive(invoice({ status: 'pending' }), now)).toBe(false);
    expect(isSubscriptionActive(invoice({ startsAt: '' }), now)).toBe(false);
    expect(isSubscriptionActive(invoice({ startsAt: 'invalid' }), now)).toBe(false);
    expect(isSubscriptionActive(invoice({ endsAt: 'invalid' }), now)).toBe(false);
  });
});
