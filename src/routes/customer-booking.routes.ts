import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  getCustomerBookingById,
  getCustomerBookingList,
  patchCustomerBookingCancellation,
  postCustomerBooking,
} from "../controllers/booking.controller.js";
import {
  createRequireAuth,
  requireCustomer,
} from "../middleware/auth.middleware.js";

type Auth = ReturnType<typeof createAuth>;

export const createCustomerBookingRouter = (auth: Auth): Router => {
  const router = Router();
  const requireAuth = createRequireAuth(auth);

  router.use(requireAuth, requireCustomer);
  router.post("/", postCustomerBooking(auth));
  router.get("/", getCustomerBookingList);
  router.get("/:id", getCustomerBookingById);
  router.patch("/:id/cancel", patchCustomerBookingCancellation);

  return router;
};
