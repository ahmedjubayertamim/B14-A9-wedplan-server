import { Router } from "express";

import type { createAuth } from "../lib/auth.js";

import {
  createRequireAuth,
  requireVendor,
} from "../middleware/auth.middleware.js";

import {
  createCheckoutSession,
} from "../modules/subscriptions/subscription.controller.js";

import {
  getVendorSubscriptionStatus,
  getVendorTransactions,
} from "../modules/subscriptions/subscription-status.controller.js";

export const createSubscriptionRouter = (
  auth: ReturnType<typeof createAuth>
) => {
  const router = Router();

  router.use(createRequireAuth(auth), requireVendor);

  router.post("/checkout", createCheckoutSession);
  router.get("/status", getVendorSubscriptionStatus);
  router.get("/transactions", getVendorTransactions);

  return router;
};
