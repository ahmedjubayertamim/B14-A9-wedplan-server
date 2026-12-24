import { env } from "../../config/env.js";

const RESEND_EMAILS_URL = "https://api.resend.com/emails";

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);

export const sendPasswordResetEmail = async ({
  user,
  url,
}: {
  user: { email: string; name: string };
  url: string;
}): Promise<void> => {
  if (!env.RESEND_API_KEY || !env.RESEND_FROM_EMAIL) {
    throw new Error("Password reset email delivery is not configured.");
  }

  const safeName = escapeHtml(user.name);
  const safeUrl = escapeHtml(url);
  const response = await fetch(RESEND_EMAILS_URL, {
    method: "POST",
    headers: {
      authorization: `Bearer ${env.RESEND_API_KEY}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({
      from: env.RESEND_FROM_EMAIL,
      to: [user.email],
      subject: "Reset your WedPlan password",
      html: `<p>Hi ${safeName},</p><p>We received a request to reset your WedPlan password.</p><p><a href="${safeUrl}">Reset your password</a></p><p>If you did not request this, you can ignore this email.</p>`,
      text: `Hi ${user.name},\n\nWe received a request to reset your WedPlan password.\n\nReset your password: ${url}\n\nIf you did not request this, you can ignore this email.`,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(
      `Password reset email delivery failed with HTTP ${response.status}.`
    );
  }
};
