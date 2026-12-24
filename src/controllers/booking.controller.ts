import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import type { AuthenticatedUser } from "../types/auth.js";
import {
  adminBookingQuerySchema,
  bookingIdParamsSchema,
  bookingListQuerySchema,
  createBookingSchema,
  emptyBookingBodySchema,
} from "../validators/booking.validator.js";
import type { createAuth } from "../lib/auth.js";
import {
  cancelCustomerBooking,
  createCustomerBooking,
  getCustomerBooking,
  listAdminBookings,
  getVendorBooking,
  listCustomerBookings,
  listVendorBookings,
  transitionVendorBooking,
  transitionAdminBooking,
} from "../services/booking.service.js";

type Auth = ReturnType<typeof createAuth>;

const parseInput = <T>(
  schema: z.ZodType<T>,
  value: unknown,
  res: Response
): T | undefined => {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return undefined;
  }
  return parsed.data;
};

const getAuthenticatedUser = (
  req: Request,
  res: Response
): AuthenticatedUser | undefined => {
  if (!req.auth) {
    res.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Authentication required." },
    });
    return undefined;
  }
  return req.auth;
};

const parseBookingId = (
  req: Request,
  res: Response
): string | undefined => {
  const params = parseInput(bookingIdParamsSchema, req.params, res);
  if (!params) {
    return undefined;
  }
  return params.id;
};

export const postCustomerBooking = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const customer = getAuthenticatedUser(req, res);
    if (!customer) {
      return;
    }
    const input = parseInput(createBookingSchema, req.body, res);
    if (!input) {
      return;
    }
    const booking = await createCustomerBooking(auth, customer, input);
    res.status(201).json({ success: true, data: booking });
  };

export const getCustomerBookingList: RequestHandler = async (req, res) => {
  const customer = getAuthenticatedUser(req, res);
  if (!customer) {
    return;
  }
  const query = parseInput(bookingListQuerySchema, req.query, res);
  if (!query) {
    return;
  }
  const bookings = await listCustomerBookings(customer.id, query);
  res.status(200).json({ success: true, data: bookings });
};

export const getCustomerBookingById: RequestHandler = async (req, res) => {
  const customer = getAuthenticatedUser(req, res);
  if (!customer) {
    return;
  }
  const id = parseBookingId(req, res);
  if (!id) {
    return;
  }
  const booking = await getCustomerBooking(id, customer);
  res.status(200).json({ success: true, data: booking });
};

export const patchCustomerBookingCancellation: RequestHandler = async (
  req,
  res
) => {
  const customer = getAuthenticatedUser(req, res);
  if (!customer) {
    return;
  }
  const id = parseBookingId(req, res);
  if (!id) {
    return;
  }
  const emptyBody = parseInput(emptyBookingBodySchema, req.body, res);
  if (!emptyBody) {
    return;
  }
  const booking = await cancelCustomerBooking(id, customer);
  res.status(200).json({ success: true, data: booking });
};

export const getVendorBookingList = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const vendor = getAuthenticatedUser(req, res);
    if (!vendor) {
      return;
    }
    const query = parseInput(bookingListQuerySchema, req.query, res);
    if (!query) {
      return;
    }
    const bookings = await listVendorBookings(auth, vendor.id, query);
    res.status(200).json({ success: true, data: bookings });
  };

export const getVendorBookingById = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const vendor = getAuthenticatedUser(req, res);
    if (!vendor) {
      return;
    }
    const id = parseBookingId(req, res);
    if (!id) {
      return;
    }
    const booking = await getVendorBooking(auth, id, vendor);
    res.status(200).json({ success: true, data: booking });
  };

const transitionVendorBookingHandler = (
  status: "Accepted" | "Rejected"
): RequestHandler => async (req, res) => {
  const vendor = getAuthenticatedUser(req, res);
  if (!vendor) {
    return;
  }
  const id = parseBookingId(req, res);
  if (!id) {
    return;
  }
  const emptyBody = parseInput(emptyBookingBodySchema, req.body, res);
  if (!emptyBody) {
    return;
  }
  const booking = await transitionVendorBooking(id, vendor, status);
  res.status(200).json({ success: true, data: booking });
};

export const patchVendorBookingAcceptance =
  transitionVendorBookingHandler("Accepted");
export const patchVendorBookingRejection =
  transitionVendorBookingHandler("Rejected");

export const getAdminBookingList = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const query = parseInput(adminBookingQuerySchema, req.query, res);
    if (!query) {
      return;
    }
    const bookings = await listAdminBookings(auth, query);
    res.status(200).json({ success: true, data: bookings });
  };

const transitionAdminBookingHandler = (
  status: "Accepted" | "Rejected"
): RequestHandler => async (req, res) => {
  const admin = getAuthenticatedUser(req, res);
  if (!admin) {
    return;
  }
  const id = parseBookingId(req, res);
  if (!id) {
    return;
  }
  const emptyBody = parseInput(emptyBookingBodySchema, req.body, res);
  if (!emptyBody) {
    return;
  }
  const booking = await transitionAdminBooking(id, admin, status);
  res.status(200).json({ success: true, data: booking });
};

export const patchAdminBookingAcceptance =
  transitionAdminBookingHandler("Accepted");
export const patchAdminBookingRejection =
  transitionAdminBookingHandler("Rejected");
