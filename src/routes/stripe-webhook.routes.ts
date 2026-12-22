import { Router, raw } from "express";

import {
  handleStripeWebhook,
} from "../modules/subscriptions/stripe-webhook.controller.js";

export const createStripeWebhookRouter = () => {
  const router = Router();

  router.post(
    "/",
    raw({
      type: "application/json",
      limit: "1mb",
    }),
    handleStripeWebhook
  );

  return router;
};