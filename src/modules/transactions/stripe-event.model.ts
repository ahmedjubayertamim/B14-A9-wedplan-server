import { Schema, model } from "mongoose";

export interface IStripeEvent {
  eventId: string;
  eventType: string;
  processedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const stripeEventSchema = new Schema<IStripeEvent>(
  {
    eventId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    eventType: {
      type: String,
      required: true,
      trim: true,
    },

    processedAt: {
      type: Date,
      required: true,
    },
  },
  {
    timestamps: true,
    versionKey: false,
    collection: "stripe_events",
  }
);

export const StripeEvent = model<IStripeEvent>(
  "StripeEvent",
  stripeEventSchema
);