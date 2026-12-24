import { env } from "../../config/env.js";
import { buildPasswordResetEmail } from "./password-reset-email.js";

const RESEND_EMAILS_URL = "https://api.resend.com/emails";

export const sendPasswordResetViaResend = async ({
  user,
  url,
}: {
  user: { email: string; name?: string | null };
  url: string;
}): Promise<void> => {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    throw new Error("Resend email delivery is not configured.");
  }

  const { subject, html, text } = buildPasswordResetEmail({ user, url });

  const response = await fetch(RESEND_EMAILS_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [user.email],
      subject,
      html,
      text,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(
      `Resend rejected the password reset email (HTTP ${response.status}).`
    );
  }
};
