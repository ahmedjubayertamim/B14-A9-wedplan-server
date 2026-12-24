import { z } from "zod";

export const signUpInputSchema = z.object({
  password: z
    .string()
    .min(8, "Password must be at least 8 characters long.")
    .max(128, "Password cannot exceed 128 characters.")
    .regex(/[a-z]/, "Password must contain a lowercase letter.")
    .regex(/[A-Z]/, "Password must contain an uppercase letter."),
  role: z.enum(["customer", "vendor"]).default("customer"),
});

const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters long.")
  .max(128, "Password cannot exceed 128 characters.")
  .regex(/[a-z]/, "Password must contain a lowercase letter.")
  .regex(/[A-Z]/, "Password must contain an uppercase letter.");

export const resetPasswordInputSchema = z.object({
  newPassword: passwordSchema,
  token: z.string().min(1, "Password reset token is required."),
}).strict();

export const oauthRoleSchema = z.enum(["customer", "vendor"]);

export const oauthRoleFromServerContext = (
  serverContext: Record<string, unknown> | undefined
): "customer" | "vendor" =>
  serverContext?.wedPlanRole === "vendor" ? "vendor" : "customer";

export const profileUpdateSchema = z.object({
  name: z.string().trim().min(1).max(100).optional(),
  image: z.union([z.url(), z.null()]).optional(),
  businessName: z.string().trim().min(1).max(120).optional(),
}).strict().refine(
  (profile) => Object.keys(profile).length > 0,
  "Provide at least one profile field to update."
);
