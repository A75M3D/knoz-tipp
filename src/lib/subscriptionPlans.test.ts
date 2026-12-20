import { describe, expect, it } from 'vitest';
import { getSubscriptionPlan, SUBSCRIPTION_PLANS } from './subscriptionPlans';

describe('subscription plans', () => {
  it('defines the requested monthly, quarterly, half-yearly and yearly prices', () => {
    expect(SUBSCRIPTION_PLANS.map(({ months, amount }) => [months, amount])).toEqual([
      [1, 15_000],
      [3, 30_000],
      [6, 50_000],
      [12, 80_000],
    ]);
  });

  it('falls back to the monthly plan for an unsupported duration', () => {
    expect(getSubscriptionPlan(9)).toBe(SUBSCRIPTION_PLANS[0]);
  });
});
