import type { Types } from "mongoose";

export const BOOKING_STATUSES = [
  "Pending",
  "Accepted",
  "Rejected",
  "Cancelled",
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface BookingEntity {
  serviceId: Types.ObjectId;
  vendorId: string;
  customerId: string;
  eventDate: Date;
  eventLocation: string;
  message: string;
  status: BookingStatus;
  createdAt: Date;
  updatedAt: Date;
}
