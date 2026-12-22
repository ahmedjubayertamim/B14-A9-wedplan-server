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

  status: TransactionStatus;

  paidAt?: Date;

  subscriptionExpiresAt?: Date;

  createdAt: Date;

  updatedAt: Date;
}