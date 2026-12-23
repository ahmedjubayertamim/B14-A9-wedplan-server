import type Stripe from "stripe";

import { getStripe } from "../../config/stripe.js";

import {
  activatePremiumPayment,
} from "./payment-activation.service.js";

const getStripeId = (
  value: string | { id: string } | null | undefined
): string | null => {
  if (!value) return null;

  return typeof value === "string"
    ? value
    : value.id;
};

export const processCheckoutPayment = async (
  event: Stripe.Event,
  checkoutSession: Stripe.Checkout.Session
) => {
  const stripe = getStripe();

  // Retrieve authoritative payment information.
  const checkout = await stripe.checkout.sessions.retrieve(
    checkoutSession.id
  );

  if (
    checkout.mode !== "subscription" ||
    checkout.status !== "complete" ||
    checkout.payment_status !== "paid"
  ) {
    throw new Error("Checkout payment is not completed.");
  }

  const metadata = checkout.metadata;

  const transactionId = metadata?.transactionId;
  const vendorId = metadata?.vendorId;
  const plan = metadata?.plan;

  if (
    !transactionId ||
    !vendorId ||
    plan !== "premium" ||
    checkout.client_reference_id !== vendorId
  ) {
    throw new Error("Invalid Checkout metadata.");
  }

  const subscriptionId = getStripeId(
    checkout.subscription
  );

  const customerId = getStripeId(
    checkout.customer
  );

  const invoiceId = getStripeId(
    checkout.invoice
  );

  if (!subscriptionId || !customerId || !invoiceId) {
    throw new Error("Missing Stripe payment references.");
  }

  // Retrieve the current subscription state.
  const subscription =
    await stripe.subscriptions.retrieve(subscriptionId);

  if (
    subscription.metadata.transactionId !== transactionId ||
    subscription.metadata.vendorId !== vendorId ||
    subscription.metadata.plan !== "premium" ||
    getStripeId(subscription.customer) !== customerId
  ) {
    throw new Error("Subscription metadata mismatch.");
  }

  // Retrieve and verify the initial paid invoice.
  const invoice = await stripe.invoices.retrieve(
    invoiceId
  );

  const invoiceSubscriptionId = getStripeId(
    invoice.parent?.subscription_details?.subscription
  );

  if (
    invoice.status !== "paid" ||
    invoice.billing_reason !== "subscription_create" ||
    getStripeId(invoice.customer) !== customerId ||
    invoiceSubscriptionId !== subscriptionId ||
    invoice.amount_paid !== checkout.amount_total ||
    invoice.currency !== checkout.currency
  ) {
    throw new Error("Stripe invoice verification failed.");
  }

  const paidAt = invoice.status_transitions.paid_at;

  if (!paidAt || invoice.amount_paid <= 0) {
    throw new Error("Invalid invoice payment information.");
  }

  // Use the verified paid invoice's billing period.
  const invoiceLine = invoice.lines.data[0];

  if (
    invoice.lines.has_more ||
    invoice.lines.data.length !== 1 ||
    !invoiceLine
  ) {
    throw new Error("Unexpected Premium invoice items.");
  }

  const periodEnd = invoiceLine.period.end;

  if (
    !Number.isFinite(periodEnd) ||
    periodEnd <= paidAt
  ) {
    throw new Error("Invalid subscription expiry.");
  }

  // Pass verified payment and subscription information
  // to the atomic activation service.
  return activatePremiumPayment({
    eventId: event.id,
    eventType: event.type,

    transactionId,
    vendorId,

    stripeSessionId: checkout.id,

    stripeSubscriptionId: subscriptionId,

    stripeCustomerId: customerId,

    stripeInvoiceId: invoice.id,

    stripeSubscriptionStatus: subscription.status,

    amount: invoice.amount_paid,

    currency: invoice.currency,

    paidAt: new Date(paidAt * 1000),

    subscriptionExpiresAt: new Date(
      periodEnd * 1000
    ),
  });
};