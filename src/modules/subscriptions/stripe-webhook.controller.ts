import type { RequestHandler } from "express";

import {
  getStripe,
  getStripeWebhookSecret,
} from "../../config/stripe.js";

import {
  processCheckoutPayment,
} from "./stripe-webhook.service.js";

import {
  processCheckoutFailure,
} from "./checkout-lifecycle.service.js";

import {
  processSubscriptionRenewal,
} from "./subscription-renewal.service.js";

import {
  synchronizeSubscriptionStatus,
  processRenewalFailure,
} from "./subscription-status.service.js";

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

      case "checkout.session.expired": {
        const result = await processCheckoutFailure(
          event.data.object,
          "Expired"
        );

        res.status(200).json({
          received: true,
          data: result,
        });

        return;
      }

      case "checkout.session.async_payment_failed": {
        const result = await processCheckoutFailure(
          event.data.object,
          "Failed"
        );

        res.status(200).json({
          received: true,
          data: result,
        });

        return;
      }

      case "invoice.paid": {
        const result = await processSubscriptionRenewal(
          event,
          event.data.object
        );

        res.status(200).json({
          received: true,
          data: result,
        });

        return;
      }

      case "invoice.payment_failed": {
        const result = await processRenewalFailure(
          event,
          event.data.object
        );

        res.status(200).json({
          received: true,
          data: result,
        });

        return;
      }

      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const result = await synchronizeSubscriptionStatus(
          event,
          event.data.object.id
        );

        res.status(200).json({
          received: true,
          data: result,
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