import { env } from "../../config/env.js";
import { sendPasswordResetViaResend } from "./resend-email.service.js";
import { sendPasswordResetViaSmtp } from "./smtp-email.service.js";

const sanitizeErrorMessage = (error: unknown): string => {
  const message = error instanceof Error ? error.message : "Unknown error";
  let safe = message;

  // Never let a reset URL, token, or credential appear in application logs.
  const secrets = [
    env.RESEND_API_KEY,
    env.SMTP_PASS,
    env.SMTP_USER,
  ].filter((value): value is string => Boolean(value));

  for (const secret of secrets) {
    safe = safe.split(secret).join("[REDACTED]");
  }

  return safe
    .replace(/https?:\/\/\S+/gi, "[URL_REDACTED]")
    .replace(/[?&](token|callbackURL)=[^\s&]+/gi, "[TOKEN_REDACTED]")
    .slice(0, 200);
};

export const isPasswordResetEmailConfigured = (): boolean =>
  Boolean(
    (env.RESEND_API_KEY && env.RESEND_FROM_EMAIL) ||
      (env.SMTP_HOST &&
        env.SMTP_PORT &&
        env.SMTP_USER &&
        env.SMTP_PASS &&
        env.SMTP_FROM)
  );

export const sendPasswordResetEmail = async ({
  user,
  url,
}: {
  user: { email: string; name?: string | null };
  url: string;
}): Promise<void> => {
  try {
    // Prefer the transactional HTTP provider when configured; it is the most
    // reliable option on serverless platforms. SMTP is an optional fallback.
    if (env.RESEND_API_KEY && env.RESEND_FROM_EMAIL) {
      await sendPasswordResetViaResend({ user, url });
      return;
    }

    if (
      env.SMTP_HOST &&
      env.SMTP_PORT &&
      env.SMTP_USER &&
      env.SMTP_PASS &&
      env.SMTP_FROM
    ) {
      await sendPasswordResetViaSmtp({ user, url });
      return;
    }

    throw new Error("Password reset email delivery is not configured.");
  } catch (error) {
    console.error(
      "Password reset email delivery failed:",
      sanitizeErrorMessage(error)
    );
    // Throw a generic message; Better Auth logs failures without the reset URL.
    throw new Error("Password reset email delivery failed.");
  }
};
