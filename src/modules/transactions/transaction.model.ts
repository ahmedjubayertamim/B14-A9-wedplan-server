import { Schema, model } from "mongoose";

import {
  TRANSACTION_STATUSES,
  type ITransaction,
} from "./transaction.types.js";

const transactionSchema = new Schema<ITransaction>(
  {
    vendorId: {
      type: String,
      required: true,
      trim: true,
      index: true,
    },

    plan: {
      type: String,
      enum: ["premium"],
      required: true,
      default: "premium",
    },

    amount: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: "Amount must be a positive integer.",
      },
    },

    currency: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      match: /^[a-z]{3}$/,
    },

    stripeSessionId: {
      type: String,
      unique: true,
      sparse: true,
    },

    stripeSubscriptionId: {
      type: String,
      index: true,
    },

    stripePaymentIntentId: {
      type: String,
      unique: true,
      sparse: true,
    },

    stripeCustomerId: {
      type: String,
      index: true,
    },

    // Prevent duplicate invoice transactions
    stripeInvoiceId: {
      type: String,
      unique: true,
      sparse: true,
    },

    // Track Stripe subscription lifecycle
    stripeSubscriptionStatus: {
      type: String,
      enum: [
        "incomplete",
        "incomplete_expired",
        "trialing",
        "active",
        "past_due",
        "canceled",
        "unpaid",
        "paused",
      ],
    },

    // Track permanently terminated subscriptions
    stripeSubscriptionTerminatedAt: {
      type: Date,
    },

    // Track the latest processed lifecycle event time
    stripeLastEventCreatedAt: {
      type: Date,
    },

    status: {
      type: String,
      enum: TRANSACTION_STATUSES,
      default: "Pending",
      required: true,
      index: true,
    },

    paidAt: {
      type: Date,
    },

    subscriptionExpiresAt: {
      type: Date,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "transactions",
  }
);

// Vendor transaction history
transactionSchema.index({
  vendorId: 1,
  createdAt: -1,
});

// Admin transaction filtering
transactionSchema.index({
  status: 1,
  createdAt: -1,
});

// Prevent concurrent duplicate Pending checkouts
transactionSchema.index(
  {
    vendorId: 1,
    plan: 1,
  },
  {
    unique: true,
    partialFilterExpression: {
      status: "Pending",
    },
    name: "unique_pending_vendor_checkout",
  }
);

export const Transaction = model<ITransaction>(
  "Transaction",
  transactionSchema
);