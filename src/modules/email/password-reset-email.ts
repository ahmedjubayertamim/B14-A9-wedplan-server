import { env } from "../../config/env.js";

// Must stay in sync with emailAndPassword.resetPasswordTokenExpiresIn in auth.ts.
export const PASSWORD_RESET_TOKEN_TTL_SECONDS = 30 * 60;

const escapeHtml = (value: string): string =>
  value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);

const expirationLabel = `${PASSWORD_RESET_TOKEN_TTL_SECONDS / 60} minutes`;

export const buildPasswordResetEmail = ({
  user,
  url,
}: {
  user: { email: string; name?: string | null };
  url: string;
}): { subject: string; html: string; text: string } => {
  const displayName =
    typeof user.name === "string" && user.name.trim().length > 0
      ? user.name.trim()
      : "there";

  const safeName = escapeHtml(displayName);
  const safeUrl = escapeHtml(url);
  const safeClientUrl = escapeHtml(env.CLIENT_URL);

  const subject = "Reset your WedPlan password";

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${subject}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#fafaf9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#292524;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color:#fafaf9;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background-color:#ffffff;border:1px solid #e7e5e4;border-radius:16px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px;background-color:#fff1f2;border-bottom:1px solid #fecdd3;text-align:center;">
                <div style="font-size:26px;font-weight:700;color:#881337;letter-spacing:-0.02em;">
                  <span style="color:#e11d48;">&#10084;</span> WedPlan
                </div>
                <p style="margin:6px 0 0;font-size:12px;text-transform:uppercase;letter-spacing:0.12em;color:#9f1239;">
                  Your wedding, beautifully planned
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:32px;">
                <h1 style="margin:0 0 16px;font-size:22px;font-weight:700;color:#1c1917;">
                  Hi ${safeName},
                </h1>
                <p style="margin:0 0 16px;font-size:15px;line-height:24px;color:#44403c;">
                  We received a request to reset the password for your WedPlan account.
                  Click the button below to choose a new password.
                </p>
                <table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0;">
                  <tr>
                    <td style="border-radius:10px;background-color:#e11d48;">
                      <a href="${safeUrl}" style="display:inline-block;padding:14px 28px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">
                        Reset Password
                      </a>
                    </td>
                  </tr>
                </table>
                <p style="margin:0 0 12px;font-size:13px;line-height:22px;color:#57534e;">
                  If the button does not work, copy and paste this link into your browser:
                </p>
                <p style="margin:0 0 20px;word-break:break-all;font-size:12px;line-height:20px;">
                  <a href="${safeUrl}" style="color:#be123c;">${safeUrl}</a>
                </p>
                <div style="border-left:3px solid #fda4af;background-color:#fff7f7;padding:12px 16px;border-radius:6px;">
                  <p style="margin:0 0 6px;font-size:13px;line-height:20px;color:#44403c;">
                    <strong>Link expiration:</strong> This reset link expires in ${expirationLabel} and can only be used once.
                  </p>
                  <p style="margin:0;font-size:13px;line-height:20px;color:#44403c;">
                    <strong>Security notice:</strong> If you did not request a password reset, you can safely ignore this email. Do not forward this link to anyone.
                  </p>
                </div>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background-color:#fafaf9;border-top:1px solid #e7e5e4;text-align:center;font-size:12px;color:#78716c;">
                <p style="margin:0 0 6px;">Sent by WedPlan &middot; <a href="${safeClientUrl}" style="color:#be123c;text-decoration:none;">${safeClientUrl}</a></p>
                <p style="margin:0;">Never share your password or reset link with anyone.</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `Hi ${displayName},`,
    "",
    "We received a request to reset the password for your WedPlan account.",
    "",
    `Reset your password: ${url}`,
    "",
    `This reset link expires in ${expirationLabel} and can only be used once.`,
    "If you did not request a password reset, you can safely ignore this email.",
    "Do not forward this link to anyone.",
    "",
    `WedPlan - ${env.CLIENT_URL}`,
  ].join("\n");

  return { subject, html, text };
};
