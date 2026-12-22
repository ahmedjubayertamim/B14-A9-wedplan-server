import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  getVendorBookingById,
  getVendorBookingList,
  patchVendorBookingAcceptance,
  patchVendorBookingRejection,
} from "../controllers/booking.controller.js";
import {
  createRequireAuth,
  requireVendor,
} from "../middleware/auth.middleware.js";

type Auth = ReturnType<typeof createAuth>;

export const createVendorBookingRouter = (auth: Auth): Router => {
  const router = Router();
  const requireAuth = createRequireAuth(auth);

  router.use(requireAuth, requireVendor);
  router.get("/", getVendorBookingList(auth));
  router.get("/:id", getVendorBookingById(auth));
  router.patch("/:id/accept", patchVendorBookingAcceptance);
  router.patch("/:id/reject", patchVendorBookingRejection);

  return router;
};
