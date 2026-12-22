import mongoose, { type Model, Schema } from "mongoose";
import { BOOKING_STATUSES, type BookingEntity } from "../types/booking.js";

const bookingSchema = new Schema<BookingEntity>(
  {
    serviceId: {
      type: Schema.Types.ObjectId,
      ref: "Service",
      required: true,
    },
    vendorId: {
      type: String,
      required: true,
    },
    customerId: {
      type: String,
      required: true,
    },
    eventDate: {
      type: Date,
      required: true,
      validate: {
        validator: (date: Date) =>
          date instanceof Date &&
          date.getUTCHours() === 0 &&
          date.getUTCMinutes() === 0 &&
          date.getUTCSeconds() === 0 &&
          date.getUTCMilliseconds() === 0,
        message: "Event date must be normalized to midnight UTC.",
      },
    },
    eventLocation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 200,
    },
    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    status: {
      type: String,
      enum: BOOKING_STATUSES,
      required: true,
      default: "Pending",
    },
  },
  { timestamps: true }
);

bookingSchema.index(
  { customerId: 1, serviceId: 1, eventDate: 1 },
  {
    unique: true,
    name: "active_customer_service_event_unique",
    partialFilterExpression: {
      status: { $in: ["Pending", "Accepted"] },
    },
  }
);
bookingSchema.index({ customerId: 1, status: 1, eventDate: -1 });
bookingSchema.index({ vendorId: 1, status: 1, eventDate: -1 });

export const Booking =
  (mongoose.models.Booking as Model<BookingEntity> | undefined) ??
  mongoose.model<BookingEntity>("Booking", bookingSchema);
