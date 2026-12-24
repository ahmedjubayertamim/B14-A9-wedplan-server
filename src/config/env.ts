import { z } from "zod";

const optionalEnvString = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().optional()
);

export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"])
    .default("development"),

  PORT: z.coerce.number().default(5000),

  CLIENT_URL: z.string().url(),

  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),

  MONGODB_DB_NAME: z.string().min(1).default("wedplan"),

  BETTER_AUTH_SECRET: z.string().min(1, "BETTER_AUTH_SECRET is required"),
  BETTER_AUTH_URL: z.string().url(),

  GOOGLE_CLIENT_ID: optionalEnvString,
  GOOGLE_CLIENT_SECRET: optionalEnvString,

  ADMIN_NAME: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().trim().min(1).optional()
  ),
  ADMIN_EMAIL: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string().email().optional()
  ),
  ADMIN_PASSWORD: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.string()
      .min(8)
      .regex(/[a-z]/)
      .regex(/[A-Z]/)
      .optional()
  ),

  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),

  RESEND_API_KEY: optionalEnvString,
  RESEND_FROM_EMAIL: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.email().optional()
  ),

  // Optional SMTP fallback (e.g. Gmail SMTP with an App Password).
  // Use 465 for implicit TLS or 587 for STARTTLS.
  SMTP_HOST: optionalEnvString,
  SMTP_PORT: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.coerce.number().int().min(1).max(65535).optional()
  ),
  SMTP_USER: optionalEnvString,
  SMTP_PASS: optionalEnvString,
  SMTP_FROM: z.preprocess(
    (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
    z.email().optional()
  ),

  IMGBB_API_KEY: z.string().optional(),
}).superRefine((values, ctx) => {
  if (Boolean(values.GOOGLE_CLIENT_ID) !== Boolean(values.GOOGLE_CLIENT_SECRET)) {
    ctx.addIssue({
      code: "custom",
      path: ["GOOGLE_CLIENT_SECRET"],
      message: "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set together.",
    });
  }

  const adminValues = [
    values.ADMIN_NAME,
    values.ADMIN_EMAIL,
    values.ADMIN_PASSWORD,
  ];
  const providedAdminValues = adminValues.filter(Boolean).length;

  if (providedAdminValues !== 0 && providedAdminValues !== adminValues.length) {
    ctx.addIssue({
      code: "custom",
      path: ["ADMIN_EMAIL"],
      message: "ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD must be set together.",
    });
  }

  if (Boolean(values.RESEND_API_KEY) !== Boolean(values.RESEND_FROM_EMAIL)) {
    ctx.addIssue({
      code: "custom",
      path: ["RESEND_FROM_EMAIL"],
      message: "RESEND_API_KEY and RESEND_FROM_EMAIL must be set together.",
    });
  }

  const smtpValues = [
    values.SMTP_HOST,
    values.SMTP_PORT,
    values.SMTP_USER,
    values.SMTP_PASS,
    values.SMTP_FROM,
  ];
  const providedSmtpValues = smtpValues.filter(
    (value) => value !== undefined
  ).length;

  if (
    providedSmtpValues !== 0 &&
    providedSmtpValues !== smtpValues.length
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["SMTP_HOST"],
      message:
        "SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, and SMTP_FROM must be set together.",
    });
  }
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
  console.error("Invalid environment configuration:");
  console.error(parsedEnv.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsedEnv.data;
