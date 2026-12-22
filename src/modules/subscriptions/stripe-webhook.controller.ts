import type { RequestHandler } from "express";

import {
  getStripe,
  getStripeWebhookSecret,
} from "../../config/stripe.js";

import {
  processCheckoutPayment,
} from "./stripe-webhook.service.js";

export const handleStripeWebhook: RequestHandler = async (
  req,
  res,
  next
) => {
  try {
    const signature = req.headers["stripe-signature"];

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

    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const checkout = event.data.object;

        if (checkout.mode !== "subscription") {
          res.status(200).json({
            received: true,
            ignored: true,
          });

          return;
        }

        // Delayed payment methods must finish payment
        // before Premium can be activated.
        if (checkout.payment_status !== "paid") {
          res.status(200).json({
            received: true,
            awaitingPayment: true,
          });

          return;
        }

        const result = await processCheckoutPayment(
          event,
          checkout
        );

        res.status(200).json({
          received: true,
          data: result,
        });

        return;
      }

      // These payment lifecycle events will be
      // implemented in the next step.
      case "checkout.session.expired":
      case "checkout.session.async_payment_failed":
      case "invoice.paid":
      case "invoice.payment_failed":
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        res.status(503).json({
          success: false,
          error: {
            code: "WEBHOOK_EVENT_NOT_READY",
            message: "Event processing is not ready.",
          },
        });

        return;
      }

      default: {
        res.status(200).json({
          received: true,
          ignored: true,
        });
      }
    }
  } catch (error) {
    next(error);
  }
};