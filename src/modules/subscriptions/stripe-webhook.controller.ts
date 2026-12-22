import type { RequestHandler } from "express";

import {
  getStripe,
  getStripeWebhookSecret,
} from "../../config/stripe.js";

export const handleStripeWebhook: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const signature = req.headers["stripe-signature"];

    // Validate Stripe signature header
    if (typeof signature !== "string") {
      res.status(400).json({
        success: false,
        error: {
          code: "MISSING_STRIPE_SIGNATURE",
          message: "Stripe signature is required.",
        },
      });

      return;
    }

    // Stripe requires the original raw request body
    if (!Buffer.isBuffer(req.body)) {
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_WEBHOOK_BODY",
          message: "Raw webhook body is required.",
        },
      });

      return;
    }

    const stripe = getStripe();
    const webhookSecret = getStripeWebhookSecret();

    let event;

    // Verify webhook authenticity
    try {
      event = stripe.webhooks.constructEvent(
        req.body,
        signature,
        webhookSecret
      );
    } catch {
      res.status(400).json({
        success: false,
        error: {
          code: "INVALID_STRIPE_SIGNATURE",
          message: "Webhook signature verification failed.",
        },
      });

      return;
    }

    // Payment event processing will be added next.
    // Do not acknowledge unprocessed payment events.
    res.status(503).json({
      success: false,
      error: {
        code: "WEBHOOK_PROCESSING_NOT_READY",
        message: "Webhook processing is not ready.",
      },
    });
  } catch (error) {
    next(error);
  }
};