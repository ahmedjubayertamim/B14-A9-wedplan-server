import { ObjectId } from "mongodb";

import {
  getAuthDatabase,
  getAuthMongoClient,
} from "../../config/auth-database.js";

import type {
  ITransaction,
} from "../transactions/transaction.types.js";

import type {
  IStripeEvent,
} from "../transactions/stripe-event.model.js";

import {
  Transaction,
} from "../transactions/transaction.model.js";

import {
  StripeEvent,
} from "../transactions/stripe-event.model.js";

interface VendorRecord {
  _id: ObjectId | string;
  role: string;
  subscriptionPlan: string;
  subscriptionExpiresAt?: Date;
  updatedAt: Date;
}

interface VerifiedPayment {
  eventId: string;
  eventType: string;
  transactionId: string;
  vendorId: string;
  stripeSessionId: string;
  stripeSubscriptionId: string;
  stripeCustomerId: string;
  amount: number;
  currency: string;
  paidAt: Date;
  subscriptionExpiresAt: Date;
}

export const activatePremiumPayment = async (
  payment: VerifiedPayment
) => {
  if (!ObjectId.isValid(payment.transactionId)) {
    throw new Error("Invalid payment transaction ID.");
  }

  if (
    !Number.isFinite(payment.paidAt.getTime()) ||
    !Number.isFinite(
      payment.subscriptionExpiresAt.getTime()
    ) ||
    payment.subscriptionExpiresAt <= payment.paidAt
  ) {
    throw new Error("Invalid subscription billing period.");
  }

  // Ensure database indexes exist before processing.
  await Transaction.createIndexes();
  await StripeEvent.createIndexes();

  const database = getAuthDatabase();
  const client = getAuthMongoClient();

  const users = database.collection<VendorRecord>("user");

  const transactions =
    database.collection<ITransaction>("transactions");

  const events =
    database.collection<IStripeEvent>("stripe_events");

  const session = client.startSession();

  try {
    return await session.withTransaction(async () => {
      // Prevent processing the same Stripe event twice.
      const existingEvent = await events.findOne(
        {
          eventId: payment.eventId,
        },
        { session }
      );

      if (existingEvent) {
        return {
          processed: true,
          duplicate: true,
        };
      }

      const transaction = await transactions.findOne(
        {
          _id: new ObjectId(payment.transactionId),
          vendorId: payment.vendorId,
          plan: "premium",
        },
        { session }
      );

      if (!transaction) {
        throw new Error("Payment transaction not found.");
      }

      if (
        transaction.amount !== payment.amount ||
        transaction.currency !== payment.currency
      ) {
        throw new Error("Payment amount or currency mismatch.");
      }

      if (
        transaction.stripeSessionId &&
        transaction.stripeSessionId !== payment.stripeSessionId
      ) {
        throw new Error("Stripe Checkout Session mismatch.");
      }

      if (
        transaction.stripeSubscriptionId &&
        transaction.stripeSubscriptionId !==
          payment.stripeSubscriptionId
      ) {
        throw new Error("Stripe subscription mismatch.");
      }

      if (
        transaction.stripeCustomerId &&
        transaction.stripeCustomerId !==
          payment.stripeCustomerId
      ) {
        throw new Error("Stripe customer mismatch.");
      }

      if (
        transaction.status !== "Pending" &&
        transaction.status !== "Succeeded"
      ) {
        throw new Error("Invalid payment transaction status.");
      }

      const now = new Date();

      // Find the existing Better Auth Vendor account.
      const possibleIds: Array<ObjectId | string> = [
        payment.vendorId,
      ];

      if (ObjectId.isValid(payment.vendorId)) {
        possibleIds.push(
          new ObjectId(payment.vendorId)
        );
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

      if (vendors.length !== 1 || !vendor) {
        throw new Error(
          "Payment Vendor could not be uniquely identified."
        );
      }

      if (transaction.status === "Pending") {
        // Activate Premium only for a currently valid period.
        if (payment.subscriptionExpiresAt > now) {
          const userUpdate = await users.updateOne(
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
                subscriptionExpiresAt:
                  payment.subscriptionExpiresAt,
              },
            },
            { session }
          );

          if (userUpdate.matchedCount !== 1) {
            throw new Error("Vendor subscription update failed.");
          }
        }

        // Mark the verified payment as successful.
        const transactionUpdate =
          await transactions.updateOne(
            {
              _id: transaction._id,
              status: "Pending",
            },
            {
              $set: {
                status: "Succeeded",

                stripeSessionId:
                  payment.stripeSessionId,

                stripeSubscriptionId:
                  payment.stripeSubscriptionId,

                stripeCustomerId:
                  payment.stripeCustomerId,

                paidAt: payment.paidAt,

                subscriptionExpiresAt:
                  payment.subscriptionExpiresAt,

                updatedAt: now,
              },
            },
            { session }
          );

        if (transactionUpdate.matchedCount !== 1) {
          throw new Error("Payment transaction update failed.");
        }
      }

      // Record the event only after successful processing.
      await events.insertOne(
        {
          eventId: payment.eventId,
          eventType: payment.eventType,
          processedAt: now,
          createdAt: now,
          updatedAt: now,
        },
        { session }
      );

      return {
        processed: true,
        duplicate: false,
      };
    });
  } catch (error) {
    // Handle concurrent delivery of an already processed event.
    const existingEvent = await events.findOne({
      eventId: payment.eventId,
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