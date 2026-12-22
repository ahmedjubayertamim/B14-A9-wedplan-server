export const SUBSCRIPTION_PLANS = {
  free: {
    id: "free",
    name: "Free",
    amount: 0,
    currency: "usd",
    maxActiveServices: 3,
    premiumBadge: false,
  },

  premium: {
    id: "premium",
    name: "Premium",
    amount: 1999,
    currency: "usd",
    interval: "month",
    maxActiveServices: null,
    premiumBadge: true,
  },
} as const;

export type SubscriptionPlan =
  keyof typeof SUBSCRIPTION_PLANS;

export const PREMIUM_PLAN =
  SUBSCRIPTION_PLANS.premium;