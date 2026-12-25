import mongoose, { type Model, Schema } from "mongoose";
import {
  SERVICE_CATEGORIES,
  SERVICE_STATUSES,
  type ServiceEntity,
} from "../types/service.js";

const serviceSchema = new Schema<ServiceEntity>(
  {
    vendorId: {
      type: String,
      required: true,
      index: true,
    },
    providerType: {
      type: String,
      enum: ["vendor", "platform"],
      default: "vendor",
      required: true,
    },
    createdBy: {
      type: String,
      default: null,
    },
    serviceName: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    shortDescription: {
      type: String,
      trim: true,
      maxlength: 240,
      default: "",
    },
    category: {
      type: String,
      enum: SERVICE_CATEGORIES,
      required: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 5000,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    location: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },
    images: {
      type: [String],
      required: true,
      validate: {
        validator: (images: string[]) => images.length <= 10,
        message: "A service can have at most 10 images.",
      },
    },
    status: {
      type: String,
      enum: SERVICE_STATUSES,
      required: true,
      default: "Pending",
    },
    isActive: {
      type: Boolean,
      required: true,
      default: true,
    },
    isFeatured: {
      type: Boolean,
      required: true,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

serviceSchema.index({
  status: 1,
  isActive: 1,
  deletedAt: 1,
  createdAt: -1,
});
serviceSchema.index({ category: 1, location: 1, price: 1 });
serviceSchema.index({ serviceName: 1 });

export const Service =
  (mongoose.models.Service as Model<ServiceEntity> | undefined) ??
  mongoose.model<ServiceEntity>("Service", serviceSchema);
