import type { RequestHandler } from "express";

import {
  createCheckoutSessionSchema,
} from "./subscription.validator.js";

import {
  createPremiumCheckoutSession,
} from "./subscription.service.js";

import {
  CheckoutAlreadyPendingError,
} from "./subscription.errors.js";

import {
  ExistingSubscriptionError,
} from "./subscription-guard.service.js";

export const createCheckoutSession: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const parsed = createCheckoutSessionSchema.safeParse(
      req.body
    );

    if (!parsed.success) {
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_SUBSCRIPTION_PLAN",
          message: "A valid Premium plan is required.",
        },
      });

      return;
    }

    if (!req.auth) {
      res.status(401).json({
        success: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Authentication is required.",
        },
      });

      return;
    }

    const vendor = req.auth;

    const hasActivePremium =
      vendor.subscriptionPlan === "premium" &&
      vendor.subscriptionExpiresAt &&
      new Date(vendor.subscriptionExpiresAt).getTime() >
        Date.now();

    if (hasActivePremium) {
      res.status(409).json({
        success: false,
        error: {
          code: "PREMIUM_ALREADY_ACTIVE",
          message:
            "You already have an active Premium subscription.",
        },
      });

      return;
    }

    const checkout = await createPremiumCheckoutSession({
      id: vendor.id,
      email: vendor.email,
    });

    res.status(201).json({
      success: true,
      message: "Checkout session created successfully.",
      data: checkout,
    });
  } catch (error) {
    // Prevent duplicate pending Checkout Sessions
    if (error instanceof CheckoutAlreadyPendingError) {
      res.status(409).json({
        success: false,
        error: {
          code: "CHECKOUT_ALREADY_PENDING",
          message:
            "A Premium checkout is already pending.",
        },
      });

      return;
    }

    // Prevent duplicate Stripe subscriptions
    if (error instanceof ExistingSubscriptionError) {
      res.status(409).json({
        success: false,
        error: {
          code: "EXISTING_STRIPE_SUBSCRIPTION",
          message:
            "Please resolve your existing subscription before starting a new Premium subscription.",
        },
      });

      return;
    }

    next(error);
  }
};