import { getStripe } from "../../config/stripe.js";
import { env } from "../../config/env.js";
import { PREMIUM_PLAN } from "../../config/subscription.js";
import { Transaction } from "../transactions/transaction.model.js";

import {
  CheckoutAlreadyPendingError,
  isDuplicateKeyError,
} from "./subscription.errors.js";

interface CheckoutVendor {
  id: string;
  email: string;
}

export const createPremiumCheckoutSession = async (
  vendor: CheckoutVendor
) => {
  const stripe = getStripe();

  // Ensure database indexes are initialized
  await Transaction.init();

  // Prevent duplicate pending transactions
  const transaction = await Transaction.create({
    vendorId: vendor.id,
    plan: PREMIUM_PLAN.id,
    amount: PREMIUM_PLAN.amount,
    currency: PREMIUM_PLAN.currency,
    status: "Pending",
  }).catch((error: unknown) => {
    if (isDuplicateKeyError(error)) {
      throw new CheckoutAlreadyPendingError();
    }

    throw error;
  });

  const transactionId = transaction._id.toString();

  const clientURL = env.CLIENT_URL.replace(/\/+$/, "");

  const metadata = {
    transactionId,
    vendorId: vendor.id,
    plan: PREMIUM_PLAN.id,
  };

  // Create Stripe Checkout Session
  const session = await stripe.checkout.sessions.create(
    {
      mode: "subscription",

      customer_email: vendor.email,

      client_reference_id: vendor.id,

      line_items: [
        {
          price_data: {
            currency: PREMIUM_PLAN.currency,
            unit_amount: PREMIUM_PLAN.amount,

            recurring: {
              interval: PREMIUM_PLAN.interval,
            },

            product_data: {
              name: "WedPlan Premium",
              description:
                "Monthly Premium subscription with unlimited active services.",
            },
          },

          quantity: 1,
        },
      ],

      metadata,

      subscription_data: {
        metadata,
      },

      success_url:
        `${clientURL}/payment/success?session_id={CHECKOUT_SESSION_ID}`,

      cancel_url:
        `${clientURL}/payment/cancel`,
    },
    {
      idempotencyKey: `wedplan-checkout-${transactionId}`,
    }
  );

  // Store Stripe session reference
  transaction.stripeSessionId = session.id;

  await transaction.save();

  if (!session.url) {
    throw new Error("Stripe checkout URL is unavailable.");
  }

  return {
    transactionId,
    sessionId: session.id,
    checkoutUrl: session.url,
  };
};