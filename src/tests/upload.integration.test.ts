import assert from "node:assert/strict";
import { createServer } from "node:net";
import test, { after } from "node:test";
import { memoryAdapter } from "better-auth/adapters/memory";
import { MAX_IMAGE_UPLOAD_BYTES } from "../modules/uploads/upload.middleware.js";

// Isolated test environment
process.env.NODE_ENV = "test";
process.env.PORT = "5000";
process.env.CLIENT_URL = "http://localhost:3000";

process.env.MONGODB_URI =
  "mongodb://127.0.0.1:27017/wedplan_upload_test_only";

process.env.MONGODB_DB_NAME =
  "wedplan_upload_test_only";

process.env.BETTER_AUTH_SECRET =
  "isolated-upload-test-secret-never-used-in-production-123456";

process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.ADMIN_NAME = "";
process.env.ADMIN_EMAIL = "";
process.env.ADMIN_PASSWORD = "";

process.env.IMGBB_API_KEY = "mock-imgbb-test-key";

// Reserve a local test port
const portProbe = createServer();

await new Promise<void>((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});

const address = portProbe.address();

if (!address || typeof address === "string") {
  throw new Error("Unable to reserve test port.");
}

const port = address.port;

await new Promise<void>((resolve, reject) => {
  portProbe.close((error) =>
    error ? reject(error) : resolve()
  );
});

const baseURL = `http://127.0.0.1:${port}`;

process.env.BETTER_AUTH_URL = baseURL;

// Import after environment configuration
const { createAuth } = await import("../lib/auth.js");
const { createApp } = await import("../app.js");

// Isolated Better Auth database
const auth = createAuth({
  baseURL,

  database: memoryAdapter({
    user: [],
    account: [],
    session: [],
    verification: [],
    jwks: [],
    rateLimit: [],
  }),

  secret: process.env.BETTER_AUTH_SECRET,
});

const app = createApp(auth);
const server = app.listen(port, "127.0.0.1");

await new Promise<void>((resolve, reject) => {
  server.once("error", reject);
  server.once("listening", resolve);
});

// Test endpoints
const uploadURL = `${baseURL}/api/uploads/image`;
const authURL = `${baseURL}/api/auth`;

let userJWT = "";
let uploadCalls = 0;

// Preserve original fetch
const originalFetch = globalThis.fetch;

// Mock ImgBB requests only
globalThis.fetch = async (input, init) => {
  const url =
    typeof input === "string"
      ? input
      : input instanceof URL
        ? input.href
        : input.url;

  if (url === "https://api.imgbb.com/1/upload") {
    uploadCalls++;

    assert.equal(init?.method, "POST");
    assert.ok(init?.body instanceof FormData);

    assert.equal(
      init.body.get("key"),
      "mock-imgbb-test-key"
    );

    assert.ok(init.body.get("image"));

    return new Response(
      JSON.stringify({
        success: true,
        data: {
          id: "test-image-id",
          url: "https://i.ibb.co/test/image.png",
          display_url:
            "https://i.ibb.co/test/image.png",
        },
      }),
      {
        status: 200,
        headers: {
          "content-type": "application/json",
        },
      }
    );
  }

  return originalFetch(input, init);
};

// Valid PNG fixture
const validPNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jP1sAAAAASUVORK5CYII=",
  "base64"
);

// Create multipart image request
const createImageForm = (
  buffer: Buffer,
  mimeType = "image/png",
  fileName = "test.png"
): FormData => {
  const form = new FormData();

  const blob = new Blob(
    [new Uint8Array(buffer)],
    { type: mimeType }
  );

  form.append("image", blob, fileName);

  return form;
};

// Cleanup
after(async () => {
  globalThis.fetch = originalFetch;

  await new Promise<void>((resolve, reject) => {
    server.close((error) =>
      error ? reject(error) : resolve()
    );
  });
});

// Test 1: Authentication required
test("upload rejects unauthenticated requests", async () => {
  const response = await fetch(uploadURL, {
    method: "POST",
    body: createImageForm(validPNG),
  });

  assert.equal(response.status, 401);
  assert.equal(uploadCalls, 0);
});

// Test 2: Register and obtain JWT
test("authenticated user receives a valid JWT", async () => {
  const registration = await fetch(
    `${authURL}/sign-up/email`,
    {
      method: "POST",

      headers: {
        origin: "http://localhost:3000",
        "content-type": "application/json",
      },

      body: JSON.stringify({
        name: "Upload Test Vendor",
        email: "upload-test@example.com",
        password: "Wedding8Password",
        role: "vendor",
      }),
    }
  );

  assert.equal(registration.status, 200);

  const cookie = registration.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .filter(Boolean)
    .join("; ");

  assert.ok(cookie);

  const tokenResponse = await fetch(
    `${authURL}/token`,
    {
      headers: {
        origin: "http://localhost:3000",
        cookie,
      },
    }
  );

  assert.equal(tokenResponse.status, 200);

  const data = await tokenResponse.json() as {
    token: string;
  };

  userJWT = data.token;

  assert.ok(userJWT);
});

// Test 3: Valid image upload
test("authenticated user can upload a valid image", async () => {
  const response = await fetch(uploadURL, {
    method: "POST",

    headers: {
      authorization: `Bearer ${userJWT}`,
    },

    body: createImageForm(validPNG),
  });

  assert.equal(response.status, 201);

  const result = await response.json() as {
    success: boolean;
    data: {
      id: string;
      url: string;
    };
  };

  assert.equal(result.success, true);

  assert.equal(
    result.data.url,
    "https://i.ibb.co/test/image.png"
  );

  assert.equal(uploadCalls, 1);
});

// Test 4: Missing image
test("upload rejects missing image files", async () => {
  const response = await fetch(uploadURL, {
    method: "POST",

    headers: {
      authorization: `Bearer ${userJWT}`,
    },

    body: new FormData(),
  });

  assert.equal(response.status, 400);
  assert.equal(uploadCalls, 1);
});

// Test 5: Unsupported file type
test("upload rejects unsupported MIME types", async () => {
  const response = await fetch(uploadURL, {
    method: "POST",

    headers: {
      authorization: `Bearer ${userJWT}`,
    },

    body: createImageForm(
      Buffer.from("This is a text file."),
      "text/plain",
      "test.txt"
    ),
  });

  assert.equal(response.status, 400);
  assert.equal(uploadCalls, 1);
});

// Test 6: Fake image
test("upload rejects fake image content", async () => {
  const response = await fetch(uploadURL, {
    method: "POST",

    headers: {
      authorization: `Bearer ${userJWT}`,
    },

    body: createImageForm(
      Buffer.from("This is not a real PNG image."),
      "image/png",
      "fake.png"
    ),
  });

  assert.equal(response.status, 415);
  assert.equal(uploadCalls, 1);
});

// Test 7: File size limit
test("upload rejects files larger than 4 MB", async () => {
  const oversizedFile = Buffer.alloc(
    MAX_IMAGE_UPLOAD_BYTES + 1
  );

  const response = await fetch(uploadURL, {
    method: "POST",

    headers: {
      authorization: `Bearer ${userJWT}`,
    },

    body: createImageForm(oversizedFile),
  });

  assert.equal(response.status, 413);
  assert.equal(uploadCalls, 1);
});

// Test 8: Rate limiting
test("upload enforces per-user rate limiting", async () => {
  let rateLimited = false;

  for (let index = 0; index < 21; index++) {
    const response = await fetch(uploadURL, {
      method: "POST",

      headers: {
        authorization: `Bearer ${userJWT}`,
      },

      body: new FormData(),
    });

    if (response.status === 429) {
      rateLimited = true;
      break;
    }

    assert.equal(response.status, 400);
  }

  assert.equal(rateLimited, true);
  assert.equal(uploadCalls, 1);
});