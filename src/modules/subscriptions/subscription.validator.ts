import { z } from "zod";

export const createCheckoutSessionSchema =
  z.strictObject({
    plan: z.literal("premium"),
  });

export type CreateCheckoutSessionInput =
  z.infer<typeof createCheckoutSessionSchema>;