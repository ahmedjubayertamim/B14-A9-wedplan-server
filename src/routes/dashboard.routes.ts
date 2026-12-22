import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  getAdminDashboard,
  getCustomerDashboard,
  getVendorDashboard,
} from "../controllers/dashboard.controller.js";
import {
  createRequireAuth,
  requireAdmin,
  requireCustomer,
  requireVendor,
} from "../middleware/auth.middleware.js";

type Auth = ReturnType<typeof createAuth>;

export const createCustomerDashboardRouter = (auth: Auth): Router => {
  const router = Router();
  router.use(createRequireAuth(auth), requireCustomer);
  router.get("/stats", getCustomerDashboard);
  return router;
};

export const createVendorDashboardRouter = (auth: Auth): Router => {
  const router = Router();
  router.use(createRequireAuth(auth), requireVendor);
  router.get("/stats", getVendorDashboard);
  return router;
};

export const createAdminDashboardRouter = (auth: Auth): Router => {
  const router = Router();
  router.use(createRequireAuth(auth), requireAdmin);
  router.get("/stats", getAdminDashboard(auth));
  return router;
};
