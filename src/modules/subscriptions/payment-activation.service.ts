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
  stripeSubscriptionId?: string;
  stripeSubscriptionTransactionId?: string;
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
  stripeInvoiceId: string;
  stripeSubscriptionStatus: string;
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
      // Prevent duplicate Stripe event processing.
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
        throw new Error(
          "Payment amount or currency mismatch."
        );
      }

      if (
        transaction.stripeSessionId &&
        transaction.stripeSessionId !==
          payment.stripeSessionId
      ) {
        throw new Error(
          "Stripe Checkout Session mismatch."
        );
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
        transaction.stripeInvoiceId &&
        transaction.stripeInvoiceId !==
          payment.stripeInvoiceId
      ) {
        throw new Error("Stripe invoice mismatch.");
      }

      if (
        transaction.status !== "Pending" &&
        transaction.status !== "Succeeded"
      ) {
        throw new Error(
          "Invalid payment transaction status."
        );
      }

      const now = new Date();

      const recordProcessedEvent = async () => {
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
      };

      // Prevent duplicate invoice transactions.
      const existingInvoice = await transactions.findOne(
        {
          stripeInvoiceId: payment.stripeInvoiceId,

          _id: {
            $ne: transaction._id,
          },
        },
        { session }
      );

      if (existingInvoice) {
        throw new Error(
          "Stripe invoice is already assigned to another transaction."
        );
      }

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

      // Permanent termination always takes priority.
      const isPermanentlyTerminated =
        Boolean(
          transaction.stripeSubscriptionTerminatedAt
        ) ||
        transaction.stripeSubscriptionStatus ===
          "canceled" ||
        transaction.stripeSubscriptionStatus ===
          "incomplete_expired" ||
        payment.stripeSubscriptionStatus ===
          "canceled" ||
        payment.stripeSubscriptionStatus ===
          "incomplete_expired";

      const isSubscriptionActive =
        payment.stripeSubscriptionStatus === "active";

      const hasDifferentSubscription =
        Boolean(vendor.stripeSubscriptionId) &&
        vendor.stripeSubscriptionId !==
          payment.stripeSubscriptionId;

      // A different current subscription may only be
      // replaced by a newer original Checkout transaction.
      let canReplaceSubscription =
        !hasDifferentSubscription;

      if (
        hasDifferentSubscription &&
        vendor.stripeSubscriptionTransactionId &&
        ObjectId.isValid(
          vendor.stripeSubscriptionTransactionId
        )
      ) {
        const currentTransaction =
          await transactions.findOne(
            {
              _id: new ObjectId(
                vendor.stripeSubscriptionTransactionId
              ),
              vendorId: payment.vendorId,
              plan: "premium",
              stripeSubscriptionId:
                vendor.stripeSubscriptionId!,
            },
            { session }
          );

        if (currentTransaction) {
          const currentTerminated =
            Boolean(
              currentTransaction.stripeSubscriptionTerminatedAt
            ) ||
            currentTransaction.stripeSubscriptionStatus ===
              "canceled" ||
            currentTransaction.stripeSubscriptionStatus ===
              "incomplete_expired";

          canReplaceSubscription =
            currentTerminated &&
            transaction.createdAt.getTime() >
              currentTransaction.createdAt.getTime();
        }
      }

      // Legacy Vendors without an explicit subscription ID.
      if (!vendor.stripeSubscriptionId) {
        const newerPayment =
          await transactions.findOne(
            {
              vendorId: payment.vendorId,
              plan: "premium",
              status: "Succeeded",

              stripeSubscriptionId: {
                $exists: true,
                $ne: payment.stripeSubscriptionId,
              },

              createdAt: {
                $gt: transaction.createdAt,
              },
            },
            { session }
          );

        if (newerPayment) {
          canReplaceSubscription = false;
        }
      }

      const canActivatePremium =
        transaction.status === "Pending" &&
        !isPermanentlyTerminated &&
        transaction.stripeSubscriptionStatus !==
          "unpaid" &&
        isSubscriptionActive &&
        canReplaceSubscription &&
        payment.subscriptionExpiresAt > now;

      let activated = false;

      if (canActivatePremium) {
        const userUpdate = await users.updateOne(
          {
            _id: vendor._id,
            role: "vendor",
          },
          {
            $set: {
              subscriptionPlan: "premium",

              stripeSubscriptionId:
                payment.stripeSubscriptionId,

              stripeSubscriptionTransactionId:
                payment.transactionId,

              subscriptionExpiresAt:
                payment.subscriptionExpiresAt,

              updatedAt: now,
            },
          },
          { session }
        );

        if (userUpdate.matchedCount !== 1) {
          throw new Error(
            "Vendor subscription update failed."
          );
        }

        activated = true;
      }

      // Record the verified payment even when the
      // subscription is no longer eligible for activation.
      const paymentFields: Partial<ITransaction> = {
        stripeSessionId:
          payment.stripeSessionId,

        stripeSubscriptionId:
          payment.stripeSubscriptionId,

        stripeCustomerId:
          payment.stripeCustomerId,

        stripeInvoiceId:
          payment.stripeInvoiceId,

        updatedAt: now,
      };

      if (transaction.status === "Pending") {
        paymentFields.status = "Succeeded";

        paymentFields.paidAt = payment.paidAt;

        paymentFields.subscriptionExpiresAt =
          payment.subscriptionExpiresAt;
      }

      if (!transaction.stripeSubscriptionStatus) {
        paymentFields.stripeSubscriptionStatus =
          payment.stripeSubscriptionStatus;
      }

      if (
        isPermanentlyTerminated &&
        !transaction.stripeSubscriptionTerminatedAt
      ) {
        paymentFields.stripeSubscriptionTerminatedAt =
          now;
      }

      // Update the same original transaction used by
      // the subscription lifecycle service.
      const transactionUpdate =
        await transactions.updateOne(
          {
            _id: transaction._id,
            status: transaction.status,
          },
          {
            $set: paymentFields,
          },
          { session }
        );

      if (transactionUpdate.matchedCount !== 1) {
        throw new Error(
          "Payment transaction update failed."
        );
      }

      await recordProcessedEvent();

      return {
        processed: true,
        duplicate: false,
        activated,
        permanentlyTerminated:
          isPermanentlyTerminated,
      };
    });
  } catch (error) {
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