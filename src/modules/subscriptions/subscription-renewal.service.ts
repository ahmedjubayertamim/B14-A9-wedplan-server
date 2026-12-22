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

export const processSubscriptionRenewal = async (
  event: Stripe.Event,
  eventInvoice: Stripe.Invoice
) => {
  const stripe = getStripe();

  const invoice = await stripe.invoices.retrieve(
    eventInvoice.id
  );

  // Initial payments are handled by Checkout.
  if (invoice.billing_reason === "subscription_create") {
    return {
      processed: false,
      ignored: true,
      reason: "INITIAL_CHECKOUT_PAYMENT",
    };
  }

  // Process regular monthly renewal invoices only.
  if (invoice.billing_reason !== "subscription_cycle") {
    return {
      processed: false,
      ignored: true,
      reason: "NOT_SUBSCRIPTION_RENEWAL",
    };
  }

  if (
    invoice.status !== "paid" ||
    invoice.amount_paid <= 0
  ) {
    throw new Error("Renewal invoice is not paid.");
  }

  const subscriptionId = getStripeId(
    invoice.parent?.subscription_details?.subscription
  );

  const customerId = getStripeId(invoice.customer);

  if (!subscriptionId || !customerId) {
    throw new Error("Missing renewal references.");
  }

  const subscription =
    await stripe.subscriptions.retrieve(subscriptionId);

  const transactionId =
    subscription.metadata.transactionId;

  const vendorId =
    subscription.metadata.vendorId;

  if (
    !transactionId ||
    !ObjectId.isValid(transactionId) ||
    !vendorId ||
    subscription.metadata.plan !== "premium" ||
    getStripeId(subscription.customer) !== customerId
  ) {
    throw new Error("Invalid renewal subscription metadata.");
  }

  const invoiceLine = invoice.lines.data[0];

  if (
    !invoiceLine ||
    invoice.lines.has_more ||
    invoice.lines.data.length !== 1
  ) {
    throw new Error("Unexpected renewal invoice items.");
  }

  const paidTimestamp =
    invoice.status_transitions.paid_at;

  const periodEnd = invoiceLine.period.end;

  if (
    !paidTimestamp ||
    !Number.isFinite(periodEnd) ||
    periodEnd <= paidTimestamp
  ) {
    throw new Error("Invalid renewal billing period.");
  }

  const paidAt = new Date(paidTimestamp * 1000);

  const subscriptionExpiresAt =
    new Date(periodEnd * 1000);

  await Transaction.createIndexes();
  await StripeEvent.createIndexes();

  const database = getAuthDatabase();
  const client = getAuthMongoClient();

  const transactions =
    database.collection<ITransaction>("transactions");

  const users =
    database.collection<VendorRecord>("user");

  const events =
    database.collection<IStripeEvent>("stripe_events");

  const session = client.startSession();

  try {
    return await session.withTransaction(async () => {
      const existingEvent = await events.findOne(
        { eventId: event.id },
        { session }
      );

      if (existingEvent) {
        return {
          processed: true,
          duplicate: true,
        };
      }

      const existingInvoice = await transactions.findOne(
        { stripeInvoiceId: invoice.id },
        { session }
      );

      if (existingInvoice) {
        return {
          processed: true,
          duplicate: true,
        };
      }

      // Verify the original successful subscription.
      const originalTransaction =
        await transactions.findOne(
          {
            _id: new ObjectId(transactionId),
            vendorId,
            plan: "premium",
            status: "Succeeded",
            stripeSubscriptionId: subscriptionId,
            stripeCustomerId: customerId,
          },
          { session }
        );

      if (!originalTransaction) {
        throw new Error(
          "Original subscription transaction not found."
        );
      }

      if (
        originalTransaction.amount !== invoice.amount_paid ||
        originalTransaction.currency !== invoice.currency
      ) {
        throw new Error("Renewal amount or currency mismatch.");
      }

      const possibleIds: Array<ObjectId | string> = [
        vendorId,
      ];

      if (ObjectId.isValid(vendorId)) {
        possibleIds.push(new ObjectId(vendorId));
      }

      const vendors = await users.find(
        {
          _id: { $in: possibleIds },
          role: "vendor",
        },
        { session }
      ).limit(2).toArray();

      const vendor = vendors[0];

      if (!vendor || vendors.length !== 1) {
        throw new Error("Renewal Vendor not found.");
      }

      const now = new Date();

      // Do not activate an expired or cancelled
      // subscription from a delayed invoice event.
      if (
        subscription.status === "active" &&
        subscriptionExpiresAt > now
      ) {
        const update = await users.updateOne(
          {
            _id: vendor._id,
            role: "vendor",
          },
          {
            $set: {
              subscriptionPlan: "premium",
              updatedAt: now,
            },

            $max: {
              subscriptionExpiresAt,
            },
          },
          { session }
        );

        if (update.matchedCount !== 1) {
          throw new Error("Subscription renewal failed.");
        }
      }

      // Save a separate transaction for each renewal.
      await transactions.insertOne(
        {
          vendorId,
          plan: "premium",

          amount: invoice.amount_paid,
          currency: invoice.currency,

          stripeInvoiceId: invoice.id,
          stripeSubscriptionId: subscriptionId,
          stripeCustomerId: customerId,

          status: "Succeeded",

          paidAt,
          subscriptionExpiresAt,

          createdAt: now,
          updatedAt: now,
        },
        { session }
      );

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

      return {
        processed: true,
        duplicate: false,
        subscriptionExpiresAt,
      };
    });
  } catch (error) {
    const existingInvoice = await transactions.findOne({
      stripeInvoiceId: invoice.id,
      vendorId,
      stripeSubscriptionId: subscriptionId,
      status: "Succeeded",
    });

    if (existingInvoice) {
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