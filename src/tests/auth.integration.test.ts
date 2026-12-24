import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import test, { after } from "node:test";
import express from "express";
import { memoryAdapter } from "better-auth/adapters/memory";
import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

process.env.NODE_ENV = "test";
process.env.PORT = "5000";
process.env.CLIENT_URL = "http://localhost:3000";
process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/wedplan_auth_test_only";
process.env.MONGODB_DB_NAME = "wedplan_auth_test_only";
process.env.BETTER_AUTH_SECRET =
  "isolated-test-secret-that-is-never-used-outside-tests-123456";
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
  throw new Error("Unable to reserve a local port for auth tests.");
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

globalThis.fetch = async (input, init) => {
  const requestUrl = input instanceof Request ? input.url : input.toString();
  if (requestUrl === "https://api.resend.com/emails") {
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
  { createRequireAuth, requireAdmin },
  { errorHandler },
  { initializeAdmin },
  { isResourceOwner },
  { envSchema },
  { oauthRoleFromServerContext, oauthRoleSchema },
] = await Promise.all([
  import("../lib/auth.js"),
  import("../app.js"),
  import("../middleware/auth.middleware.js"),
  import("../middleware/error.middleware.js"),
  import("../services/admin-initializer.js"),
  import("../utils/resource-ownership.js"),
  import("../config/env.js"),
  import("../validators/auth.validator.js"),
]);

const createMemoryDatabase = () => ({
  user: [],
  account: [],
  session: [],
  verification: [],
  jwks: [],
  rateLimit: [],
});

const auth = createAuth({
  baseURL,
  database: memoryAdapter(createMemoryDatabase()),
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

let vendorId = "";
let vendorCookie = "";
let vendorJWT = "";
let customerId = "";
let customerCookie = "";
let customerJWT = "";
let adminId = "";
let adminCookie = "";
let adminJWT = "";

after(async () => {
  globalThis.fetch = originalFetch;
  await new Promise<void>((resolve, reject) => {
    (server as Server).close((error) => error ? reject(error) : resolve());
  });
});

test("isolated auth instance leaves Google OAuth optional", () => {
  assert.equal("google" in (auth.options.socialProviders ?? {}), false);
});

test("Google credentials must be configured as a pair", () => {
  const requiredEnvironment = {
    NODE_ENV: "test",
    CLIENT_URL: "http://localhost:3000",
    MONGODB_URI: "mongodb://127.0.0.1:27017/wedplan_auth_test_only",
    MONGODB_DB_NAME: "wedplan_auth_test_only",
    BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
    BETTER_AUTH_URL: baseURL,
  };

  assert.equal(envSchema.safeParse(requiredEnvironment).success, true);
  assert.equal(
    envSchema.safeParse({
      ...requiredEnvironment,
      GOOGLE_CLIENT_ID: "test-client-id",
    }).success,
    false
  );
  assert.equal(
    envSchema.safeParse({
      ...requiredEnvironment,
      GOOGLE_CLIENT_ID: "test-client-id",
      GOOGLE_CLIENT_SECRET: "test-client-secret",
    }).success,
    true
  );
  assert.equal(
    envSchema.safeParse({
      ...requiredEnvironment,
      RESEND_API_KEY: "test-key",
    }).success,
    false
  );
  assert.equal(
    envSchema.safeParse({
      ...requiredEnvironment,
      RESEND_API_KEY: "test-key",
      RESEND_FROM_EMAIL: "no-reply@example.com",
    }).success,
    true
  );
});

test("OAuth sign-in rejects Admin role requests before starting provider flow", async () => {
  const response = await callAuth("/sign-in/social", {
    body: {
      provider: "google",
      callbackURL: baseURL,
      additionalData: { role: "admin" },
    },
  });

  assert.equal(response.status, 400);
});

test("registration validates passwords and rejects Admin role selection", async () => {
  const valid = await callAuth("/sign-up/email", {
    body: {
      name: "Vendor Account",
      email: "vendor-auth-test@example.com",
      password: "Wedding8Password",
      role: "vendor",
    },
  });
  assert.equal(valid.status, 200);
  vendorCookie = cookieFrom(valid);
  const validData = await valid.json() as {
    user: { id: string; role: string };
  };
  vendorId = validData.user.id;
  assert.equal(validData.user.role, "vendor");

  const invalidPassword = await callAuth("/sign-up/email", {
    body: {
      name: "Invalid Password",
      email: "invalid-password@example.com",
      password: "lowercase8",
    },
  });
  assert.equal(invalidPassword.status, 400);

  const adminSignup = await callAuth("/sign-up/email", {
    body: {
      name: "Public Admin",
      email: "public-admin@example.com",
      password: "Wedding8Password",
      role: "admin",
    },
  });
  assert.equal(adminSignup.status, 400);

  const invalidEmail = await callAuth("/sign-up/email", {
    body: {
      name: "Invalid Email",
      email: "not-an-email",
      password: "Wedding8Password",
    },
  });
  assert.equal(invalidEmail.status, 400);
});

test("email login creates a session and Better Auth issues a verifiable JWT", async () => {
  const login = await callAuth("/sign-in/email", {
    body: {
      email: "vendor-auth-test@example.com",
      password: "Wedding8Password",
    },
  });
  assert.equal(login.status, 200);
  vendorCookie = cookieFrom(login);

  const session = await callAuth("/get-session", {
    cookie: vendorCookie,
  });
  assert.equal(session.status, 200);
  const sessionData = await session.json() as {
    user: { id: string; role: string };
  };
  assert.equal(sessionData.user.id, vendorId);
  assert.equal(sessionData.user.role, "vendor");

  const tokenResponse = await callAuth("/token", {
    cookie: vendorCookie,
  });
  assert.equal(tokenResponse.status, 200);
  const tokenData = await tokenResponse.json() as { token: string };
  vendorJWT = tokenData.token;

  const remoteJwks = createRemoteJWKSet(new URL(`${apiURL}/jwks`));
  const verified = await jwtVerify(vendorJWT, remoteJwks, {
    issuer: baseURL,
    audience: baseURL,
    algorithms: ["EdDSA"],
  });
  assert.equal(verified.payload.sub, vendorId);

  const profile = await fetch(`${baseURL}/api/me`, {
    headers: { authorization: `Bearer ${vendorJWT}` },
  });
  assert.equal(profile.status, 200);
  const profileData = await profile.json() as {
    data: { id: string; role: string };
  };
  assert.equal(profileData.data.id, vendorId);
  assert.equal(profileData.data.role, "vendor");
});

test("JWT middleware rejects missing, malformed, and expired tokens", async () => {
  const missing = await fetch(`${baseURL}/api/me`);
  assert.equal(missing.status, 401);

  const invalid = await fetch(`${baseURL}/api/me`, {
    headers: { authorization: "Bearer not-a-jwt" },
  });
  assert.equal(invalid.status, 401);

  const expiredResult = await auth.api.signJWT({
    body: {
      payload: {
        sub: vendorId,
        exp: Math.floor(Date.now() / 1000) - 30,
      },
    },
  });
  const expired = await fetch(`${baseURL}/api/me`, {
    headers: { authorization: `Bearer ${expiredResult.token}` },
  });
  assert.equal(expired.status, 401);

  for (const claims of [
    { iss: "https://wrong-issuer.example" },
    { aud: "wrong-audience" },
  ]) {
    const invalidClaimToken = await auth.api.signJWT({
      body: {
        payload: {
          sub: vendorId,
          ...claims,
        },
      },
    });
    const invalidClaim = await fetch(`${baseURL}/api/me`, {
      headers: { authorization: `Bearer ${invalidClaimToken.token}` },
    });
    assert.equal(invalidClaim.status, 401);
  }
});

test("authorization uses the database role, not the public role claim", async () => {
  const signup = await callAuth("/sign-up/email", {
    body: {
      name: "Customer Account",
      email: "customer-auth-test@example.com",
      password: "Wedding8Password",
      role: "customer",
    },
  });
  assert.equal(signup.status, 200);
  customerCookie = cookieFrom(signup);
  const signupData = await signup.json() as { user: { id: string } };
  customerId = signupData.user.id;

  const tokenResponse = await callAuth("/token", {
    cookie: customerCookie,
  });
  const tokenData = await tokenResponse.json() as { token: string };
  customerJWT = tokenData.token;

  const adminRoute = await fetch(`${baseURL}/api/admin/check`, {
    headers: { authorization: `Bearer ${customerJWT}` },
  });
  assert.equal(adminRoute.status, 403);

  const forgedRole = await auth.api.signJWT({
    body: {
      payload: {
        sub: customerId,
        role: "admin",
      },
    },
  });
  const forgedRoleResponse = await fetch(`${baseURL}/api/admin/check`, {
    headers: { authorization: `Bearer ${forgedRole.token}` },
  });
  assert.equal(forgedRoleResponse.status, 403);
});

test("Better Auth profile updates permit profile fields but reject privilege changes", async () => {
  const update = await callAuth("/update-user", {
    cookie: vendorCookie,
    body: {
      name: "Updated Vendor",
      image: "https://images.example.com/vendor.png",
      businessName: "WedPlan Vendor",
    },
  });
  assert.equal(update.status, 200);

  for (const body of [
    { role: "admin" },
    { isBlocked: true },
    { subscriptionPlan: "premium" },
    { subscriptionExpiresAt: "2030-01-01T00:00:00.000Z" },
  ]) {
    const response = await callAuth("/update-user", {
      cookie: vendorCookie,
      body,
    });
    assert.equal(response.status, 403);
  }

  for (const body of [{ name: " " }, { unsupportedField: "value" }]) {
    const response = await callAuth("/update-user", {
      cookie: vendorCookie,
      body,
    });
    assert.equal(response.status, 400);
  }

  const profile = await fetch(`${baseURL}/api/me`, {
    headers: { authorization: `Bearer ${vendorJWT}` },
  });
  const profileData = await profile.json() as {
    data: { name: string; businessName: string | null };
  };
  assert.equal(profileData.data.name, "Updated Vendor");
  assert.equal(profileData.data.businessName, "WedPlan Vendor");

  const customerUpdate = await callAuth("/update-user", {
    cookie: customerCookie,
    body: { businessName: "Not a vendor" },
  });
  assert.equal(customerUpdate.status, 200);
});

test("blocked users cannot use protected APIs or create new sessions", async () => {
  const context = await auth.$context;
  await context.internalAdapter.updateUser(vendorId, { isBlocked: true });

  try {
    const protectedResponse = await fetch(`${baseURL}/api/me`, {
      headers: { authorization: `Bearer ${vendorJWT}` },
    });
    assert.equal(protectedResponse.status, 403);

    const blockedLogin = await callAuth("/sign-in/email", {
      body: {
        email: "vendor-auth-test@example.com",
        password: "Wedding8Password",
      },
    });
    assert.equal(blockedLogin.status, 403);
  } finally {
    await context.internalAdapter.updateUser(vendorId, { isBlocked: false });
  }
});

test("database and JWKS failures reach centralized 500 handling", async () => {
  const context = await auth.$context;
  const originalFindUser = context.internalAdapter.findUserById;

  context.internalAdapter.findUserById = async () => {
    throw new Error("test database outage");
  };

  try {
    const databaseFailure = await fetch(`${baseURL}/api/me`, {
      headers: { authorization: `Bearer ${vendorJWT}` },
    });
    assert.equal(databaseFailure.status, 500);
  } finally {
    context.internalAdapter.findUserById = originalFindUser;
  }

  const jwksFailureApp = express();
  const failResolver: JWTVerifyGetKey = async () => {
    throw new Error("test JWKS outage");
  };
  jwksFailureApp.get(
    "/protected",
    createRequireAuth(auth, failResolver),
    (_req, res) => res.sendStatus(204)
  );
  jwksFailureApp.use(errorHandler);

  const failureServer = jwksFailureApp.listen(0, "127.0.0.1");
  await new Promise<void>((resolve, reject) => {
    failureServer.once("error", reject);
    failureServer.once("listening", resolve);
  });
  const failureAddress = failureServer.address();
  assert.ok(failureAddress && typeof failureAddress !== "string");

  try {
    const jwksFailure = await fetch(
      `http://127.0.0.1:${failureAddress.port}/protected`,
      { headers: { authorization: `Bearer ${vendorJWT}` } }
    );
    assert.equal(jwksFailure.status, 500);
  } finally {
    await new Promise<void>((resolve, reject) => {
      failureServer.close((error) => error ? reject(error) : resolve());
    });
  }
});

test("Admin initialization is idempotent and refuses to promote existing users", async () => {
  const credentials = {
    name: "Bootstrap Admin",
    email: "bootstrap-admin@example.com",
    password: "SecureAdmin8Password",
  };

  assert.equal(await initializeAdmin(auth, credentials), "created");
  assert.equal(
    await initializeAdmin(auth, credentials),
    "already-initialized"
  );
  await assert.rejects(
    initializeAdmin(auth, {
      ...credentials,
      password: "A Different8Password",
    }),
    /already belongs to a different account/
  );

  const context = await auth.$context;
  const admin = await context.internalAdapter.findUserByEmail(
    credentials.email,
    { includeAccounts: true }
  );
  assert.ok(admin);
  adminId = admin.user.id;
  assert.equal(
    Object.getOwnPropertyDescriptor(admin.user, "role")?.value,
    "admin"
  );

  await context.internalAdapter.createUser(
    {
      name: "Existing Customer",
      email: "existing-customer@example.com",
      emailVerified: true,
    },
    { method: "test" }
  );
  await assert.rejects(
    initializeAdmin(auth, {
      ...credentials,
      email: "existing-customer@example.com",
    }),
    /already belongs to a different account/
  );

  const login = await callAuth("/sign-in/email", {
    body: {
      email: credentials.email,
      password: credentials.password,
    },
  });
  assert.equal(login.status, 200);
  adminCookie = cookieFrom(login);
  const tokenResponse = await callAuth("/token", {
    cookie: adminCookie,
  });
  const tokenData = await tokenResponse.json() as { token: string };
  adminJWT = tokenData.token;
  const adminRoute = await fetch(`${baseURL}/api/admin/check`, {
    headers: { authorization: `Bearer ${adminJWT}` },
  });
  assert.equal(adminRoute.status, 200);
});

test("Admin user listing, details, blocking, session revocation, and unblocking are protected", async () => {
  const adminRequest = (
    path: string,
    options: { method?: string; body?: unknown; token?: string } = {}
  ) => fetch(`${baseURL}/api/admin/users${path}`, {
    method: options.method ?? (options.body ? "PATCH" : "GET"),
    headers: {
      ...(options.token ?? adminJWT
        ? { authorization: `Bearer ${options.token ?? adminJWT}` }
        : {}),
      ...(options.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
    },
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {}),
  });

  const list = await adminRequest(
    "?search=vendor-auth-test&searchField=email&role=vendor&page=1&limit=1"
  );
  assert.equal(list.status, 200);
  const listData = await list.json() as {
    data: {
      items: Array<Record<string, unknown> & { id: string; isBlocked: boolean }>;
      pagination: { page: number; limit: number; total: number };
    };
  };
  assert.equal(listData.data.pagination.total, 1);
  assert.equal(listData.data.pagination.limit, 1);
  assert.equal(listData.data.items[0]?.id, vendorId);
  assert.equal(listData.data.items[0]?.isBlocked, false);
  assert.equal("password" in (listData.data.items[0] ?? {}), false);
  assert.equal("accounts" in (listData.data.items[0] ?? {}), false);

  const details = await adminRequest(`/${vendorId}`);
  assert.equal(details.status, 200);
  const detailData = await details.json() as {
    data: { id: string; role: string; email: string };
  };
  assert.equal(detailData.data.id, vendorId);
  assert.equal(detailData.data.role, "vendor");
  assert.equal(detailData.data.email, "vendor-auth-test@example.com");
  assert.equal((await adminRequest("/missing-user")).status, 404);
  assert.equal((await adminRequest("?limit=1000")).status, 400);
  assert.equal((await adminRequest("?role=superadmin")).status, 400);
  assert.equal((await adminRequest("/", { token: customerJWT })).status, 403);

  const blocked = await adminRequest(`/${vendorId}/block`, {
    method: "PATCH",
    body: { blocked: true },
  });
  assert.equal(blocked.status, 200);
  const blockedData = await blocked.json() as {
    data: { isBlocked: boolean };
  };
  assert.equal(blockedData.data.isBlocked, true);

  const blockedFilter = await adminRequest("?role=vendor&blocked=true");
  const blockedList = await blockedFilter.json() as {
    data: { pagination: { total: number }; items: Array<{ id: string }> };
  };
  assert.equal(blockedList.data.pagination.total, 1);
  assert.equal(blockedList.data.items[0]?.id, vendorId);

  const protectedAPI = await fetch(`${baseURL}/api/me`, {
    headers: { authorization: `Bearer ${vendorJWT}` },
  });
  assert.equal(protectedAPI.status, 403);
  const revokedSession = await callAuth("/get-session", { cookie: vendorCookie });
  assert.equal(revokedSession.status, 200);
  assert.equal(await revokedSession.json(), null);

  const blockAdmin = await adminRequest(`/${adminId}/block`, {
    method: "PATCH",
    body: { blocked: true },
  });
  assert.equal(blockAdmin.status, 403);

  const unblocked = await adminRequest(`/${vendorId}/block`, {
    method: "PATCH",
    body: { blocked: false },
  });
  assert.equal(unblocked.status, 200);
  const unblockedData = await unblocked.json() as {
    data: { isBlocked: boolean };
  };
  assert.equal(unblockedData.data.isBlocked, false);
  const stillRevoked = await callAuth("/get-session", { cookie: vendorCookie });
  assert.equal(stillRevoked.status, 200);
  assert.equal(await stillRevoked.json(), null);
});

test("resource ownership compares the resource owner with verified identity", () => {
  assert.equal(isResourceOwner("customer-id", { id: "customer-id" }), true);
  assert.equal(isResourceOwner("other-id", { id: "customer-id" }), false);
  assert.equal(isResourceOwner("customer-id", undefined), false);
});

test("password reset emails are sent securely and reset tokens are single-use", async () => {
  resendMessages.length = 0;
  const redirectTo = "http://localhost:3000/reset-password";

  const request = await callAuth("/request-password-reset", {
    body: {
      email: "vendor-auth-test@example.com",
      redirectTo,
    },
  });
  assert.equal(request.status, 200);
  const requestData = await request.json() as { message: string };
  assert.match(requestData.message, /exists in our system/i);
  assert.equal(resendMessages.length, 1);
  assert.deepEqual(resendMessages[0]?.to, ["vendor-auth-test@example.com"]);

  const resetLink = resendMessages[0]?.text.match(
    /Reset your password: (https?:\/\/\S+)/
  )?.[1];
  assert.ok(resetLink);

  const callback = await fetch(resetLink, { redirect: "manual" });
  assert.ok(callback.status >= 300 && callback.status < 400);
  const callbackLocation = callback.headers.get("location");
  assert.ok(callbackLocation);
  const resetUrl = new URL(callbackLocation);
  assert.equal(resetUrl.origin, "http://localhost:3000");
  assert.equal(resetUrl.pathname, "/reset-password");
  const token = resetUrl.searchParams.get("token");
  assert.ok(token);

  const invalidPassword = await callAuth("/reset-password", {
    body: { newPassword: "weak", token },
  });
  assert.equal(invalidPassword.status, 400);

  const reset = await callAuth("/reset-password", {
    body: { newPassword: "Wedding9NewPassword", token },
  });
  assert.equal(reset.status, 200);

  const login = await callAuth("/sign-in/email", {
    body: {
      email: "vendor-auth-test@example.com",
      password: "Wedding9NewPassword",
    },
  });
  assert.equal(login.status, 200);

  const reusedToken = await callAuth("/reset-password", {
    body: { newPassword: "Wedding10AnotherPassword", token },
  });
  assert.notEqual(reusedToken.status, 200);

  const unknownAccount = await callAuth("/request-password-reset", {
    body: {
      email: "unknown-reset@example.com",
      redirectTo,
    },
  });
  assert.equal(unknownAccount.status, 200);
  assert.deepEqual(await unknownAccount.json(), requestData);
  assert.equal(resendMessages.length, 1);
});

test("OAuth role selection rejects Admin and accepts only public roles", async () => {
  assert.equal(oauthRoleSchema.safeParse("customer").success, true);
  assert.equal(oauthRoleSchema.safeParse("vendor").success, true);
  assert.equal(oauthRoleSchema.safeParse("admin").success, false);
  assert.equal(oauthRoleFromServerContext(undefined), "customer");
  assert.equal(
    oauthRoleFromServerContext({ wedPlanRole: "vendor", role: "admin" }),
    "vendor"
  );
  assert.equal(
    oauthRoleFromServerContext({ wedPlanRole: "admin" }),
    "customer"
  );
});
