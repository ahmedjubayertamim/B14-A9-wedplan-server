import mongoose, { type Model, Schema } from "mongoose";
import type { VendorServiceCounterEntity } from "../types/service.js";

const vendorServiceCounterSchema = new Schema<VendorServiceCounterEntity>(
  {
    vendorId: {
      type: String,
      required: true,
      unique: true,
    },
    activeServiceCount: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
  },
  { versionKey: false }
);

export const VendorServiceCounter =
  (mongoose.models.VendorServiceCounter as
    | Model<VendorServiceCounterEntity>
    | undefined) ??
  mongoose.model<VendorServiceCounterEntity>(
    "VendorServiceCounter",
    vendorServiceCounterSchema
  );
