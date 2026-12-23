export const TRANSACTION_STATUSES = [
  "Pending",
  "Succeeded",
  "Failed",
  "Cancelled",
  "Expired",
] as const;

export type TransactionStatus =
  (typeof TRANSACTION_STATUSES)[number];

export interface ITransaction {
  vendorId: string;

  plan: "premium";

  amount: number;

  currency: string;

  stripeSessionId?: string;

  stripeSubscriptionId?: string;

  stripePaymentIntentId?: string;

  stripeCustomerId?: string;

  stripeInvoiceId?: string;

  // Stripe subscription lifecycle tracking
  stripeSubscriptionStatus?: string;

  stripeSubscriptionTerminatedAt?: Date;

  stripeLastEventCreatedAt?: Date;

  status: TransactionStatus;

  paidAt?: Date;

  subscriptionExpiresAt?: Date;

  createdAt: Date;

  updatedAt: Date;
}