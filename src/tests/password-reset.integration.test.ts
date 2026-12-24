import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import test, { after } from "node:test";
import express from "express";
import { toNodeHandler } from "better-auth/node";
import { memoryAdapter } from "better-auth/adapters/memory";

process.env.NODE_ENV = "test";
process.env.CLIENT_URL = "http://localhost:3000";
process.env.MONGODB_URI =
  "mongodb://127.0.0.1:27017/wedplan_password_reset_test_only";
process.env.MONGODB_DB_NAME = "wedplan_password_reset_test_only";
process.env.BETTER_AUTH_SECRET =
  "isolated-password-reset-test-secret-never-used-outside-tests-12345";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.RESEND_API_KEY = "re_test_key";
process.env.RESEND_FROM_EMAIL = "no-reply@example.com";
process.env.ADMIN_NAME = "";
process.env.ADMIN_EMAIL = "";
process.env.ADMIN_PASSWORD = "";

const portProbe = createServer();
await new Promise<void>((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});
const address = portProbe.address();
if (!address || typeof address === "string") {
  throw new Error("Unable to reserve a local port for password reset tests.");
}
const port = address.port;
await new Promise<void>((resolve, reject) => {
  portProbe.close((error) => error ? reject(error) : resolve());
});

const baseURL = `http://127.0.0.1:${port}`;
process.env.BETTER_AUTH_URL = baseURL;

type ResendMessage = {
  from: string;
  to: string[];
  subject: string;
  html: string;
  text: string;
};

const originalFetch = globalThis.fetch;
const resendMessages: ResendMessage[] = [];
let resendShouldFail = false;

globalThis.fetch = async (input, init) => {
  const requestUrl = input instanceof Request ? input.url : input.toString();
  if (requestUrl === "https://api.resend.com/emails") {
    if (resendShouldFail) {
      return new Response("provider failure", { status: 500 });
    }
    resendMessages.push(JSON.parse(String(init?.body)) as ResendMessage);
    return new Response(JSON.stringify({ id: "test-email-id" }), {
      status: 201,
      headers: { "content-type": "application/json" },
    });
  }

  return originalFetch(input, init);
};

const [
  { createAuth },
  { createApp },
  { env, envSchema },
  { buildPasswordResetEmail, PASSWORD_RESET_TOKEN_TTL_SECONDS },
  { sendPasswordResetEmail, isPasswordResetEmailConfigured },
] = await Promise.all([
  import("../lib/auth.js"),
  import("../app.js"),
  import("../config/env.js"),
  import("../modules/email/password-reset-email.js"),
  import("../modules/email/password-reset-email.service.js"),
]);

const createMemoryDatabase = () => ({
  user: [] as Record<string, unknown>[],
  account: [] as Record<string, unknown>[],
  session: [] as Record<string, unknown>[],
  verification: [] as Record<string, unknown>[],
  jwks: [] as Record<string, unknown>[],
  rateLimit: [] as Record<string, unknown>[],
});

const database = createMemoryDatabase();
const auth = createAuth({
  baseURL,
  database: memoryAdapter(database),
  secret: process.env.BETTER_AUTH_SECRET,
});
const app = createApp(auth);
const server = app.listen(port, "127.0.0.1");
await new Promise<void>((resolve, reject) => {
  server.once("error", reject);
  server.once("listening", resolve);
});

const apiURL = `${baseURL}/api/auth`;
const callAuth = (
  path: string,
  options: {
    body?: Record<string, unknown>;
    cookie?: string;
    method?: string;
  } = {}
): Promise<Response> =>
  fetch(`${apiURL}${path}`, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: {
      origin: "http://localhost:3000",
      ...(options.body ? { "content-type": "application/json" } : {}),
      ...(options.cookie ? { cookie: options.cookie } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });

const cookieFrom = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");

const requestReset = async (
  email: string,
  redirectTo = "http://localhost:3000/reset-password"
) => {
  const response = await callAuth("/request-password-reset", {
    body: { email, redirectTo },
  });
  assert.equal(response.status, 200);
  return response.json() as Promise<{ status: boolean; message: string }>;
};

const extractToken = (message: ResendMessage): string => {
  const callbackLink = message.text.match(/Reset your password: (\S+)/)?.[1];
  assert.ok(callbackLink);
  const callback = new URL(callbackLink);
  assert.equal(callback.origin, baseURL);
  assert.match(callback.pathname, /^\/api\/auth\/reset-password\//);
  const callbackURL = callback.searchParams.get("callbackURL");
  assert.equal(callbackURL, "http://localhost:3000/reset-password");

  return callback.pathname.split("/").pop() ?? "";
};

after(async () => {
  globalThis.fetch = originalFetch;
  await new Promise<void>((resolve, reject) => {
    (server as Server).close((error) => error ? reject(error) : resolve());
  });
});

test("SMTP environment variables are validated as a complete group", () => {
  const base = {
    NODE_ENV: "test",
    CLIENT_URL: "http://localhost:3000",
    MONGODB_URI: "mongodb://127.0.0.1:27017/test",
    BETTER_AUTH_SECRET: "test-secret",
    BETTER_AUTH_URL: baseURL,
  };

  assert.equal(
    envSchema.safeParse({ ...base, SMTP_HOST: "smtp.gmail.com" }).success,
    false
  );
  assert.equal(
    envSchema.safeParse({
      ...base,
      SMTP_HOST: "smtp.gmail.com",
      SMTP_PORT: "465",
      SMTP_USER: "sender@example.com",
      SMTP_PASS: "app-password-placeholder",
      SMTP_FROM: "no-reply@example.com",
    }).success,
    true
  );
});

test("branded reset email includes WedPlan, instructions, expiration, security notice, and frontend URL", () => {
  assert.equal(PASSWORD_RESET_TOKEN_TTL_SECONDS, 30 * 60);

  const built = buildPasswordResetEmail({
    user: { email: "hello@example.com", name: "A & B" },
    url: `${baseURL}/reset-password/abc123?callbackURL=${encodeURIComponent("http://localhost:3000/reset-password")}`,
  });

  assert.equal(built.subject, "Reset your WedPlan password");
  assert.match(built.html, /WedPlan/);
  assert.match(built.html, /Reset Password/);
  assert.match(built.html, /expires in 30 minutes/);
  assert.match(built.html, /did not request a password reset/);
  assert.match(built.html, /A &amp; B/);
  assert.doesNotMatch(built.html, /A & B/);
  assert.match(
    decodeURIComponent(built.text),
    /http:\/\/localhost:3000\/reset-password/
  );
});

test("password reset revokes sessions, preserves role/subscription, and invalidates old password", async () => {
  resendMessages.length = 0;

  const signUp = await callAuth("/sign-up/email", {
    body: {
      name: "Reset Vendor",
      email: "reset-vendor@example.com",
      password: "OldVendorPassword9",
      role: "vendor",
      businessName: "Reset Studio",
    },
  });
  assert.equal(signUp.status, 200);
  const userId = (await signUp.json() as { user: { id: string } }).user.id;

  const { internalAdapter } = await auth.$context;
  await internalAdapter.updateUser(userId, {
    role: "vendor",
    subscriptionPlan: "premium",
  });

  const login = await callAuth("/sign-in/email", {
    body: {
      email: "reset-vendor@example.com",
      password: "OldVendorPassword9",
    },
  });
  assert.equal(login.status, 200);
  const existingCookie = cookieFrom(login);

  const sessionBefore = await callAuth("/get-session", {
    cookie: existingCookie,
  });
  assert.equal(
    (await sessionBefore.json() as { user?: { id: string } }).user?.id,
    userId
  );

  await requestReset("reset-vendor@example.com");
  assert.equal(resendMessages.length, 1);
  const token = extractToken(resendMessages[0]!);

  const reset = await callAuth("/reset-password", {
    body: { newPassword: "NewVendorPassword8", token },
  });
  assert.equal(reset.status, 200);

  const sessionAfter = await callAuth("/get-session", {
    cookie: existingCookie,
  });
  const sessionAfterData = await sessionAfter.json() as {
    user?: { id: string } | null;
  };
  assert.equal(sessionAfterData?.user ?? null, null);

  const liveUser = (await internalAdapter.findUserById(userId)) as {
    role?: string;
    subscriptionPlan?: string;
  } | null;
  assert.equal(liveUser?.role, "vendor");
  assert.equal(liveUser?.subscriptionPlan, "premium");

  const oldPasswordLogin = await callAuth("/sign-in/email", {
    body: {
      email: "reset-vendor@example.com",
      password: "OldVendorPassword9",
    },
  });
  assert.notEqual(oldPasswordLogin.status, 200);

  const newPasswordLogin = await callAuth("/sign-in/email", {
    body: {
      email: "reset-vendor@example.com",
      password: "NewVendorPassword8",
    },
  });
  assert.equal(newPasswordLogin.status, 200);

  const tokenReuse = await callAuth("/reset-password", {
    body: { newPassword: "ReusedPassword9", token },
  });
  assert.equal(tokenReuse.status, 400);
});

test("missing, invalid, and expired reset tokens are rejected", async () => {
  const missingToken = await callAuth("/reset-password", {
    body: { newPassword: "ValidPassword9" },
  });
  assert.equal(missingToken.status, 400);

  const invalidToken = await callAuth("/reset-password", {
    body: { newPassword: "ValidPassword9", token: "not-a-real-token" },
  });
  assert.equal(invalidToken.status, 400);

  const { internalAdapter } = await auth.$context;
  await internalAdapter.createVerificationValue({
    identifier: "reset-password:expired-test-token",
    value: "some-user-id",
    expiresAt: new Date(Date.now() - 60_000),
  });

  const expiredToken = await callAuth("/reset-password", {
    body: { newPassword: "ValidPassword9", token: "expired-test-token" },
  });
  assert.equal(expiredToken.status, 400);

  const expiredCallback = await fetch(
    `${apiURL}/reset-password/expired-test-token?callbackURL=${encodeURIComponent("http://localhost:3000/reset-password")}`,
    { redirect: "manual", headers: { origin: "http://localhost:3000" } }
  );
  assert.ok(expiredCallback.status >= 300 && expiredCallback.status < 400);
  const location = new URL(expiredCallback.headers.get("location") ?? "");
  assert.equal(location.origin, "http://localhost:3000");
  assert.equal(location.pathname, "/reset-password");
  assert.equal(location.searchParams.get("error"), "INVALID_TOKEN");
});

test("reset password validation enforces server-side password rules", async () => {
  resendMessages.length = 0;
  await requestReset("reset-vendor@example.com");
  const token = extractToken(resendMessages[0]!);

  for (const weakPassword of [
    "short9A",
    "alllowercase9",
    "ALLUPPERCASE9",
    "a".repeat(129),
  ]) {
    const response = await callAuth("/reset-password", {
      body: { newPassword: weakPassword, token },
    });
    assert.equal(response.status, 400);
  }
});

test("blocked users cannot regain protected access after a password reset", async () => {
  resendMessages.length = 0;

  const signUp = await callAuth("/sign-up/email", {
    body: {
      name: "Blocked Customer",
      email: "blocked-reset@example.com",
      password: "BlockedPassword9",
      role: "customer",
    },
  });
  assert.equal(signUp.status, 200);
  const userId = (await signUp.json() as { user: { id: string } }).user.id;

  const login = await callAuth("/sign-in/email", {
    body: {
      email: "blocked-reset@example.com",
      password: "BlockedPassword9",
    },
  });
  assert.equal(login.status, 200);
  const cookie = cookieFrom(login);

  const { internalAdapter } = await auth.$context;
  await internalAdapter.updateUser(userId, { isBlocked: true });

  await requestReset("blocked-reset@example.com");
  const token = extractToken(resendMessages[0]!);
  const reset = await callAuth("/reset-password", {
    body: { newPassword: "UnblockedAttempt8", token },
  });
  assert.equal(reset.status, 200);

  const signIn = await callAuth("/sign-in/email", {
    body: {
      email: "blocked-reset@example.com",
      password: "UnblockedAttempt8",
    },
  });
  assert.equal(signIn.status, 403);

  // Password reset revokes the old session, and the blocked state prevents
  // any new session from accessing protected APIs.
  const protectedApi = await fetch(`${baseURL}/api/me`, {
    headers: { cookie },
  });
  assert.ok(
    protectedApi.status === 401 || protectedApi.status === 403,
    `Expected blocked user to be denied, got ${protectedApi.status}`
  );

  await internalAdapter.updateUser(userId, { isBlocked: false });
});

test("Google-only account can adopt a password via reset without changing role", async () => {
  resendMessages.length = 0;

  const { internalAdapter } = await auth.$context;
  const googleUser = await internalAdapter.createUser(
    {
      email: "google-only@example.com",
      name: "Google Only",
      emailVerified: true,
      role: "customer",
      isBlocked: false,
      subscriptionPlan: "premium",
    },
    { method: "oauth", oauth: { providerId: "google" } }
  );
  await internalAdapter.createAccount({
    userId: googleUser.id,
    accountId: "google-subject-123",
    providerId: "google",
  });
  await internalAdapter.updateUser(googleUser.id, {
    subscriptionPlan: "premium",
  });

  const unknownEmailResponse = await requestReset("nobody@example.com");
  await requestReset("google-only@example.com");
  assert.equal(resendMessages.length, 1);
  const token = extractToken(resendMessages[0]!);

  const reset = await callAuth("/reset-password", {
    body: { newPassword: "AdoptedPassword9", token },
  });
  assert.equal(reset.status, 200);

  const signIn = await callAuth("/sign-in/email", {
    body: {
      email: "google-only@example.com",
      password: "AdoptedPassword9",
    },
  });
  assert.equal(signIn.status, 200);

  const updatedUser = (await internalAdapter.findUserById(googleUser.id)) as {
    role?: string;
    subscriptionPlan?: string;
  } | null;
  assert.equal(updatedUser?.role, "customer");
  assert.equal(updatedUser?.subscriptionPlan, "premium");
  const accounts = await internalAdapter.findAccounts(googleUser.id);
  assert.equal(
    accounts.some(
      (account) =>
        account.providerId === "google" &&
        account.accountId === "google-subject-123"
    ),
    true
  );
  assert.equal(
    (await internalAdapter.findCredentialAccount(googleUser.id)) !== null,
    true
  );
  assert.ok(unknownEmailResponse.message);
});

test("reset failures never leak tokens or reset URLs into logs", async () => {
  resendMessages.length = 0;
  const originalConsoleError = console.error;
  const logged: string[] = [];
  console.error = (...args: unknown[]) => {
    logged.push(args.map((arg) => String(arg)).join(" "));
  };

  try {
    await requestReset("reset-vendor@example.com");
    const token = extractToken(resendMessages[0]!);
    resendShouldFail = true;
    await sendPasswordResetEmail({
      user: { email: "reset-vendor@example.com", name: "Reset Vendor" },
      url: `${baseURL}/reset-password/${token}?callbackURL=${encodeURIComponent("http://localhost:3000/reset-password")}`,
    });
  } catch {
    // Expected provider failure.
  } finally {
    resendShouldFail = false;
    console.error = originalConsoleError;
  }

  const combinedLog = logged.join("\n");
  assert.doesNotMatch(combinedLog, /reset-password\//);
  assert.doesNotMatch(combinedLog, /callbackURL/);
});

test("request-password-reset is rate-limited with database-backed storage", async () => {
  const isolatedDb = createMemoryDatabase();
  const isolatedAuth = createAuth({
    baseURL,
    database: memoryAdapter(isolatedDb),
    secret: process.env.BETTER_AUTH_SECRET,
    rateLimit: {
      enabled: true,
      storage: "database",
      window: 10,
      max: 100,
      customRules: {
        "/request-password-reset": { window: 900, max: 2 },
      },
    },
  });

  const isolatedApp = express();
  isolatedApp.all("/api/auth/{*any}", toNodeHandler(isolatedAuth));
  const isolatedServer = isolatedApp.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    isolatedServer.once("error", reject);
    isolatedServer.once("listening", resolve);
  });
  const isolatedAddress = isolatedServer.address();
  assert.ok(isolatedAddress && typeof isolatedAddress !== "string");

  try {
    const sendRequest = () =>
      fetch(
        `http://127.0.0.1:${isolatedAddress.port}/api/auth/request-password-reset`,
        {
          method: "POST",
          headers: {
            origin: "http://localhost:3000",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            email: "rate-limit@example.com",
            redirectTo: "http://localhost:3000/reset-password",
          }),
        }
      );

    assert.equal((await sendRequest()).status, 200);
    assert.equal((await sendRequest()).status, 200);
    assert.equal((await sendRequest()).status, 429);
  } finally {
    await new Promise<void>((resolve, reject) => {
      isolatedServer.close((error) => error ? reject(error) : resolve());
    });
  }
});

test("unconfigured email provider still returns identical generic responses", async () => {
  const originalConsoleError = console.error;
  const originalKey = env.RESEND_API_KEY;
  const originalFrom = env.RESEND_FROM_EMAIL;

  env.RESEND_API_KEY = undefined;
  env.RESEND_FROM_EMAIL = undefined;
  console.error = () => {};

  try {
    assert.equal(isPasswordResetEmailConfigured(), false);
    const known = await requestReset("reset-vendor@example.com");
    const unknown = await requestReset("nonexistent-reset@example.com");
    assert.deepEqual(known, unknown);
    assert.match(known.message, /If this email exists in our system/i);
  } finally {
    env.RESEND_API_KEY = originalKey;
    env.RESEND_FROM_EMAIL = originalFrom;
    console.error = originalConsoleError;
  }
});
