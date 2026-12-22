import Stripe from "stripe";
import { env } from "./env.js";

let stripeClient: Stripe | undefined;

export const getStripe = (): Stripe => {
  const secretKey = env.STRIPE_SECRET_KEY?.trim();

  if (!secretKey) {
    throw new Error(
      "Stripe secret key is not configured."
    );
  }

  if (!stripeClient) {
    stripeClient = new Stripe(secretKey, {
      maxNetworkRetries: 2,
      timeout: 20000,
    });
  }

  return stripeClient;
};

export const getStripeWebhookSecret = (): string => {
  const webhookSecret =
    env.STRIPE_WEBHOOK_SECRET?.trim();

  if (!webhookSecret) {
    throw new Error(
      "Stripe webhook secret is not configured."
    );
  }

  return webhookSecret;
};