import nodemailer from "nodemailer";

import { env } from "../../config/env.js";
import { buildPasswordResetEmail } from "./password-reset-email.js";

export type SmtpConfig = {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
};

export const getSmtpConfig = (): SmtpConfig | null => {
  if (
    !env.SMTP_HOST ||
    !env.SMTP_PORT ||
    !env.SMTP_USER ||
    !env.SMTP_PASS ||
    !env.SMTP_FROM
  ) {
    return null;
  }

  return {
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    user: env.SMTP_USER,
    pass: env.SMTP_PASS,
    from: env.SMTP_FROM,
  };
};

// Short timeouts keep serverless invocations from hanging on SMTP handshakes.
const SMTP_TIMEOUT_MS = 8_000;

export const sendPasswordResetViaSmtp = async ({
  user,
  url,
}: {
  user: { email: string; name?: string | null };
  url: string;
}): Promise<void> => {
  const config = getSmtpConfig();

  if (!config) {
    throw new Error("SMTP email delivery is not configured.");
  }

  const { subject, html, text } = buildPasswordResetEmail({ user, url });

  const transport = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.port === 465,
    auth: {
      user: config.user,
      pass: config.pass,
    },
    pool: false,
    maxConnections: 1,
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
    tls: {
      minVersion: "TLSv1.2",
    },
  });

  try {
    await transport.sendMail({
      from: config.from,
      to: user.email,
      subject,
      html,
      text,
    });
  } finally {
    transport.close();
  }
};
