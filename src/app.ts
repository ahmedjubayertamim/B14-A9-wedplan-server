import express from "express";
import cors from "cors";
import helmet from "helmet";
import { toNodeHandler } from "better-auth/node";

import { env } from "./config/env.js";
import { createAuth } from "./lib/auth.js";
import { errorHandler } from "./middleware/error.middleware.js";

import {
  createRequireAuth,
  requireAdmin,
} from "./middleware/auth.middleware.js";

import { createAdminServiceRouter } from "./routes/admin-service.routes.js";
import { createServiceRouter } from "./routes/service.routes.js";
import { createVendorServiceRouter } from "./routes/vendor-service.routes.js";
import { createCustomerBookingRouter } from "./routes/customer-booking.routes.js";
import { createVendorBookingRouter } from "./routes/vendor-booking.routes.js";
import { createAdminBookingRouter } from "./routes/admin-booking.routes.js";
import { createAdminUserRouter } from "./routes/admin-user.routes.js";
import { createAdminTransactionRouter } from "./routes/admin-transaction.routes.js";

import {
  createAdminDashboardRouter,
  createCustomerDashboardRouter,
  createVendorDashboardRouter,
} from "./routes/dashboard.routes.js";

import { createUploadRouter } from "./routes/upload.routes.js";
import { createSubscriptionRouter } from "./routes/subscription.routes.js";
import { createStripeWebhookRouter } from "./routes/stripe-webhook.routes.js";

export const createApp = (auth: ReturnType<typeof createAuth>) => {
  const app = express();
  const requireAuth = createRequireAuth(auth);

  // Security middleware
  app.use(helmet());

  // CORS configuration
  app.use(
    cors({
      origin: env.CLIENT_URL,
      credentials: true,
    })
  );

  // Better Auth routes
  app.all("/api/auth/{*any}", toNodeHandler(auth));

  // Stripe webhook routes
  // Must be registered before JSON body parsing
  app.use(
    "/api/webhooks/stripe",
    createStripeWebhookRouter()
  );

  // Body parsers
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));

  // Health check
  app.get("/api/health", (_req, res) => {
    res.status(200).json({
      success: true,
      message: "WedPlan API is running",
      timestamp: new Date().toISOString(),
    });
  });

  // Authenticated user profile
  app.get("/api/me", requireAuth, (req, res) => {
    res.status(200).json({
      success: true,
      data: req.auth,
    });
  });

  // Admin authorization check
  app.get(
    "/api/admin/check",
    requireAuth,
    requireAdmin,
    (req, res) => {
      res.status(200).json({
        success: true,
        data: req.auth,
      });
    }
  );

  // Service routes
  app.use("/api/services", createServiceRouter(auth));
  app.use("/api/vendor/services", createVendorServiceRouter(auth));
  app.use("/api/admin/services", createAdminServiceRouter(auth));

  // Admin user management routes
  app.use("/api/admin/users", createAdminUserRouter(auth));
  app.use("/api/admin/transactions", createAdminTransactionRouter(auth));

  // Booking routes
  app.use("/api/customer/bookings", createCustomerBookingRouter(auth));
  app.use("/api/vendor/bookings", createVendorBookingRouter(auth));
  app.use("/api/admin/bookings", createAdminBookingRouter(auth));

  // Dashboard routes
  app.use("/api/customer/dashboard", createCustomerDashboardRouter(auth));
  app.use("/api/vendor/dashboard", createVendorDashboardRouter(auth));
  app.use("/api/admin/dashboard", createAdminDashboardRouter(auth));

  // Image upload routes
  app.use("/api/uploads", createUploadRouter(auth));

  // Vendor subscription routes
  app.use(
    "/api/vendor/subscription",
    createSubscriptionRouter(auth)
  );

  // Centralized error handling
  app.use(errorHandler);

  return app;
};