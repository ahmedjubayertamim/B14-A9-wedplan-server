import type Stripe from "stripe";
import { ObjectId } from "mongodb";

import { getStripe } from "../../config/stripe.js";
import { Transaction } from "../transactions/transaction.model.js";

type CheckoutFailureStatus = "Expired" | "Failed";

export const processCheckoutFailure = async (
  checkoutSession: Stripe.Checkout.Session,
  status: CheckoutFailureStatus
) => {
  const stripe = getStripe();

  const checkout = await stripe.checkout.sessions.retrieve(
    checkoutSession.id
  );

  if (checkout.mode !== "subscription") {
    return {
      processed: false,
      ignored: true,
    };
  }

  const transactionId = checkout.metadata?.transactionId;
  const vendorId = checkout.metadata?.vendorId;
  const plan = checkout.metadata?.plan;

  if (
    !transactionId ||
    !ObjectId.isValid(transactionId) ||
    !vendorId ||
    plan !== "premium" ||
    checkout.client_reference_id !== vendorId
  ) {
    throw new Error("Invalid Checkout metadata.");
  }

  // Never overwrite a successfully paid Checkout.
  if (checkout.payment_status === "paid") {
    return {
      processed: false,
      ignored: true,
    };
  }

  if (
    status === "Expired" &&
    checkout.status !== "expired"
  ) {
    throw new Error("Checkout has not expired.");
  }

  if (
    status === "Failed" &&
    (
      checkout.status !== "complete" ||
      checkout.payment_status !== "unpaid"
    )
  ) {
    throw new Error("Checkout payment failure is not confirmed.");
  }

  const transaction = await Transaction.findOne({
    _id: transactionId,
    vendorId,
    plan: "premium",
  });

  if (!transaction) {
    throw new Error("Payment transaction not found.");
  }

  if (
    transaction.stripeSessionId &&
    transaction.stripeSessionId !== checkout.id
  ) {
    throw new Error("Stripe Checkout Session mismatch.");
  }

  if (transaction.status !== "Pending") {
    return {
      processed: true,
      ignored: true,
      status: transaction.status,
    };
  }

  const result = await Transaction.updateOne(
    {
      _id: transactionId,
      vendorId,
      plan: "premium",
      status: "Pending",

      $or: [
        { stripeSessionId: checkout.id },
        { stripeSessionId: { $exists: false } },
      ],
    },
    {
      $set: {
        status,
        stripeSessionId: checkout.id,
      },
    }
  );

  return {
    processed: true,
    updated: result.modifiedCount === 1,
    requestedStatus: status,
  };
};