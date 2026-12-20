export type SubscriptionPlan = {
  months: number;
  title: string;
  duration: string;
  amount: number;
  amountLabel: string;
};

export const SUBSCRIPTION_PLANS: SubscriptionPlan[] = [
  { months: 1, title: 'شهري', duration: 'شهر واحد', amount: 15_000, amountLabel: '15,000 ج.س' },
  { months: 3, title: 'ربع سنوي', duration: '3 أشهر', amount: 30_000, amountLabel: '30,000 ج.س' },
  { months: 6, title: 'نصف سنوي', duration: '6 أشهر', amount: 50_000, amountLabel: '50,000 ج.س' },
  { months: 12, title: 'سنوي', duration: '12 شهراً', amount: 80_000, amountLabel: '80,000 ج.س' },
];

export function getSubscriptionPlan(months: number) {
  return SUBSCRIPTION_PLANS.find(plan => plan.months === months) || SUBSCRIPTION_PLANS[0];
}
