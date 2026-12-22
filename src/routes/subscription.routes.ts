import { Router } from "express";

import type { createAuth } from "../lib/auth.js";

import {
  createRequireAuth,
  requireVendor,
} from "../middleware/auth.middleware.js";

import {
  createCheckoutSession,
} from "../modules/subscriptions/subscription.controller.js";

export const createSubscriptionRouter = (
  auth: ReturnType<typeof createAuth>
) => {
  const router = Router();

  router.post(
    "/checkout",
    createRequireAuth(auth),
    requireVendor,
    createCheckoutSession
  );

  return router;
};