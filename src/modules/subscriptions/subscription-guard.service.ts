import { getStripe } from "../../config/stripe.js";

import {
  Transaction,
} from "../transactions/transaction.model.js";

export class ExistingSubscriptionError extends Error {
  constructor() {
    super(
      "An existing Stripe subscription must be resolved before starting a new subscription."
    );

    this.name = "ExistingSubscriptionError";
  }
}

export const ensureNoExistingSubscription = async (
  vendorId: string
): Promise<void> => {
  const stripe = getStripe();

  const subscriptionIds = await Transaction.distinct(
    "stripeSubscriptionId",
    {
      vendorId,
      plan: "premium",

      stripeSubscriptionId: {
        $exists: true,
        $type: "string",
      },
    }
  );

  for (const subscriptionId of subscriptionIds) {
    const subscription =
      await stripe.subscriptions.retrieve(subscriptionId);

    const isTerminated =
      subscription.status === "canceled" ||
      subscription.status === "incomplete_expired";

    if (!isTerminated) {
      throw new ExistingSubscriptionError();
    }
  }
};