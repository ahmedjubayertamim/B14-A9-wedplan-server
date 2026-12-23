import type Stripe from "stripe";
import { ObjectId } from "mongodb";

import { getStripe } from "../../config/stripe.js";

import {
  getAuthDatabase,
  getAuthMongoClient,
} from "../../config/auth-database.js";

import {
  Transaction,
} from "../transactions/transaction.model.js";

import {
  StripeEvent,
  type IStripeEvent,
} from "../transactions/stripe-event.model.js";

import type {
  ITransaction,
} from "../transactions/transaction.types.js";

interface VendorRecord {
  _id: ObjectId | string;
  role: string;
  subscriptionPlan: string;
  subscriptionExpiresAt?: Date;
  stripeSubscriptionId?: string;
  updatedAt: Date;
}

const getStripeId = (
  value: string | { id: string } | null | undefined
): string | null => {
  if (!value) return null;

  return typeof value === "string"
    ? value
    : value.id;
};

export const synchronizeSubscriptionStatus = async (
  event: Stripe.Event,
  subscriptionId: string
) => {
  const stripe = getStripe();

  const subscription =
    await stripe.subscriptions.retrieve(subscriptionId);

  const vendorId = subscription.metadata.vendorId;
  const transactionId = subscription.metadata.transactionId;
  const customerId = getStripeId(subscription.customer);

  if (subscription.metadata.plan !== "premium") {
    return {
      processed: false,
      ignored: true,
    };
  }

  if (
    !vendorId ||
    !transactionId ||
    !ObjectId.isValid(transactionId) ||
    !customerId
  ) {
    throw new Error("Invalid subscription metadata.");
  }

  const eventCreatedAt = new Date(
    event.created * 1000
  );

  if (!Number.isFinite(eventCreatedAt.getTime())) {
    throw new Error("Invalid Stripe event timestamp.");
  }

  const isPermanentlyTerminated =
    subscription.status === "canceled" ||
    subscription.status === "incomplete_expired";

  await Transaction.createIndexes();
  await StripeEvent.createIndexes();

  const database = getAuthDatabase();
  const client = getAuthMongoClient();

  const users =
    database.collection<VendorRecord>("user");

  const transactions =
    database.collection<ITransaction>("transactions");

  const events =
    database.collection<IStripeEvent>("stripe_events");

  const session = client.startSession();

  try {
    return await session.withTransaction(async () => {
      const existingEvent = await events.findOne(
        {
          eventId: event.id,
        },
        { session }
      );

      if (existingEvent) {
        return {
          processed: true,
          duplicate: true,
        };
      }

      const originalTransaction =
        await transactions.findOne(
          {
            _id: new ObjectId(transactionId),
            vendorId,
            plan: "premium",
          },
          { session }
        );

      if (!originalTransaction) {
        throw new Error(
          "Subscription transaction not found."
        );
      }

      if (
        originalTransaction.stripeSubscriptionId &&
        originalTransaction.stripeSubscriptionId !==
          subscriptionId
      ) {
        throw new Error("Stripe subscription mismatch.");
      }

      if (
        originalTransaction.stripeCustomerId &&
        originalTransaction.stripeCustomerId !== customerId
      ) {
        throw new Error("Stripe customer mismatch.");
      }

      const now = new Date();

      const recordProcessedEvent = async () => {
        await events.insertOne(
          {
            eventId: event.id,
            eventType: event.type,
            processedAt: now,
            createdAt: now,
            updatedAt: now,
          },
          { session }
        );
      };

      // A permanently terminated subscription cannot
      // return to a non-terminal status.
      if (
        originalTransaction.stripeSubscriptionTerminatedAt &&
        !isPermanentlyTerminated
      ) {
        await recordProcessedEvent();

        return {
          processed: true,
          ignored: true,
          reason: "SUBSCRIPTION_ALREADY_TERMINATED",
        };
      }

      // Ignore older non-terminal lifecycle events.
      const lastEventCreatedAt =
        originalTransaction.stripeLastEventCreatedAt;

      if (
        !isPermanentlyTerminated &&
        lastEventCreatedAt &&
        eventCreatedAt.getTime() <
          lastEventCreatedAt.getTime()
      ) {
        await recordProcessedEvent();

        return {
          processed: true,
          ignored: true,
          reason: "STALE_SUBSCRIPTION_EVENT",
        };
      }

      const lifecycleFields: Partial<ITransaction> = {
        stripeSubscriptionId: subscriptionId,
        stripeCustomerId: customerId,
        stripeSubscriptionStatus: subscription.status,
        updatedAt: now,
      };

      // Preserve the permanent termination marker.
      if (
        isPermanentlyTerminated &&
        !originalTransaction.stripeSubscriptionTerminatedAt
      ) {
        lifecycleFields.stripeSubscriptionTerminatedAt =
          now;
      }

      // Update the original Checkout transaction.
      const lifecycleUpdate =
        await transactions.updateOne(
          {
            _id: originalTransaction._id,
            vendorId,
            plan: "premium",
          },
          {
            $set: lifecycleFields,

            $max: {
              stripeLastEventCreatedAt: eventCreatedAt,
            },
          },
          { session }
        );

      if (lifecycleUpdate.matchedCount !== 1) {
        throw new Error(
          "Subscription lifecycle update failed."
        );
      }

      const shouldDowngrade =
        isPermanentlyTerminated ||
        subscription.status === "unpaid";

      let downgraded = false;

      if (shouldDowngrade) {
        const possibleIds: Array<ObjectId | string> = [
          vendorId,
        ];

        if (ObjectId.isValid(vendorId)) {
          possibleIds.push(new ObjectId(vendorId));
        }

        const vendors = await users
          .find(
            {
              _id: { $in: possibleIds },
              role: "vendor",
            },
            { session }
          )
          .limit(2)
          .toArray();

        const vendor = vendors[0];

        if (!vendor || vendors.length !== 1) {
          throw new Error(
            "Subscription Vendor not found."
          );
        }

        // Prefer the Vendor's explicit subscription ID.
        let ownsCurrentSubscription =
          vendor.stripeSubscriptionId === subscriptionId;

        // Backward compatibility for existing Vendors.
        if (!vendor.stripeSubscriptionId) {
          const latestPayment =
            await transactions.findOne(
              {
                vendorId,
                plan: "premium",
                status: "Succeeded",
              },
              {
                session,
                sort: {
                  subscriptionExpiresAt: -1,
                  paidAt: -1,
                  _id: -1,
                },
              }
            );

          ownsCurrentSubscription =
            latestPayment?.stripeSubscriptionId ===
            subscriptionId;
        }

        // Never downgrade an explicitly different
        // subscription.
        if (ownsCurrentSubscription) {
          const result = await users.updateOne(
            {
              _id: vendor._id,
              role: "vendor",
              subscriptionPlan: "premium",

              $or: [
                {
                  stripeSubscriptionId: subscriptionId,
                },
                {
                  stripeSubscriptionId: {
                    $exists: false,
                  },
                },
              ],
            },
            {
              $set: {
                subscriptionPlan: "free",
                updatedAt: now,
              },

              $min: {
                subscriptionExpiresAt: now,
              },
            },
            { session }
          );

          downgraded = result.modifiedCount === 1;
        }
      }

      // Record the event inside the same transaction.
      await recordProcessedEvent();

      return {
        processed: true,
        duplicate: false,
        subscriptionStatus: subscription.status,
        cancelAtPeriodEnd:
          subscription.cancel_at_period_end,
        permanentlyTerminated:
          isPermanentlyTerminated,
        downgraded,
      };
    });
  } catch (error) {
    const existingEvent = await events.findOne({
      eventId: event.id,
    });

    if (existingEvent) {
      return {
        processed: true,
        duplicate: true,
      };
    }

    throw error;
  } finally {
    await session.endSession();
  }
};

export const processRenewalFailure = async (
  event: Stripe.Event,
  eventInvoice: Stripe.Invoice
) => {
  const stripe = getStripe();

  const invoice = await stripe.invoices.retrieve(
    eventInvoice.id
  );

  const subscriptionId = getStripeId(
    invoice.parent?.subscription_details?.subscription
  );

  if (!subscriptionId || invoice.status === "paid") {
    return {
      processed: false,
      ignored: true,
    };
  }

  return synchronizeSubscriptionStatus(
    event,
    subscriptionId
  );
};