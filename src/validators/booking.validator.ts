import { z } from "zod";
import { BOOKING_STATUSES } from "../types/booking.js";

const eventDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Event date must use YYYY-MM-DD.")
  .refine((value) => {
    const date = new Date(`${value}T00:00:00.000Z`);
    return Number.isFinite(date.getTime()) &&
      date.toISOString().slice(0, 10) === value;
  }, "Event date is invalid.")
  .refine(
    (value) => value >= new Date().toISOString().slice(0, 10),
    "Event date cannot be in the past."
  )
  .transform((value) => new Date(`${value}T00:00:00.000Z`));

export const createBookingSchema = z
  .object({
    serviceId: z.string().regex(/^[a-f\d]{24}$/i, "Invalid service ID."),
    eventDate: eventDateSchema,
    eventLocation: z.string().trim().min(2).max(200),
    message: z.string().trim().min(1).max(2000),
  })
  .strict();

export const bookingIdParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid booking ID."),
});

export const bookingListQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    status: z.enum(BOOKING_STATUSES).optional(),
  })
  .strict();

export const adminBookingQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
    status: z.enum(BOOKING_STATUSES).optional(),
    search: z.string().trim().min(1).max(100).optional(),
  })
  .strict();

export const emptyBookingBodySchema = z.preprocess(
  (value) => value === undefined ? {} : value,
  z.object({}).strict()
);

export type CreateBookingInput = z.infer<typeof createBookingSchema>;
export type BookingListQuery = z.infer<typeof bookingListQuerySchema>;
export type AdminBookingQuery = z.infer<typeof adminBookingQuerySchema>;
