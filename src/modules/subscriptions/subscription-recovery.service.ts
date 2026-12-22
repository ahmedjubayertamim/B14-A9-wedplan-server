import { getStripe } from "../../config/stripe.js";
import { Transaction } from "../transactions/transaction.model.js";

export const recoverPendingCheckout = async (
  vendorId: string
) => {
  const transaction = await Transaction.findOne({
    vendorId,
    plan: "premium",
    status: "Pending",
  });

  if (!transaction) {
    return null;
  }

  // Do not create another checkout when the
  // previous Stripe session state is unknown.
  if (!transaction.stripeSessionId) {
    return {
      state: "processing" as const,
    };
  }

  const stripe = getStripe();

  const session = await stripe.checkout.sessions.retrieve(
    transaction.stripeSessionId
  );

  // Resume an existing open Checkout Session
  if (session.status === "open" && session.url) {
    return {
      state: "open" as const,
      transactionId: transaction._id.toString(),
      sessionId: session.id,
      checkoutUrl: session.url,
    };
  }

  // Release expired Checkout transactions
  if (session.status === "expired") {
    await Transaction.updateOne(
      {
        _id: transaction._id,
        status: "Pending",
        stripeSessionId: session.id,
      },
      {
        $set: {
          status: "Expired",
        },
      }
    );

    return null;
  }

  // Completed or uncertain sessions must not
  // trigger another payment.
  return {
    state: "processing" as const,
  };
};