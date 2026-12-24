import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  getAdminBookingList,
  patchAdminBookingAcceptance,
  patchAdminBookingRejection,
} from "../controllers/booking.controller.js";
import {
  createRequireAuth,
  requireAdmin,
} from "../middleware/auth.middleware.js";

type Auth = ReturnType<typeof createAuth>;

export const createAdminBookingRouter = (auth: Auth): Router => {
  const router = Router();
  router.use(createRequireAuth(auth), requireAdmin);
  router.get("/", getAdminBookingList(auth));
  router.patch("/:id/accept", patchAdminBookingAcceptance);
  router.patch("/:id/reject", patchAdminBookingRejection);
  return router;
};
