import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import test, { after } from "node:test";
import mongoose from "mongoose";
import { memoryAdapter } from "better-auth/adapters/memory";
import { MongoMemoryReplSet } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.PORT = "5000";
process.env.CLIENT_URL = "http://localhost:3000";
process.env.MONGODB_DB_NAME = "wedplan_services_test";
process.env.BETTER_AUTH_SECRET =
  "isolated-service-test-secret-never-used-outside-tests-123456";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.ADMIN_NAME = "";
process.env.ADMIN_EMAIL = "";
process.env.ADMIN_PASSWORD = "";

const replicaSet = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
});
process.env.MONGODB_URI = replicaSet.getUri("wedplan_services_test");

const portProbe = createServer();
await new Promise<void>((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});
const address = portProbe.address();
if (!address || typeof address === "string") {
  throw new Error("Unable to reserve a local port for service tests.");
}
const port = address.port;
await new Promise<void>((resolve, reject) => {
  portProbe.close((error) => error ? reject(error) : resolve());
});

const baseURL = `http://127.0.0.1:${port}`;
process.env.BETTER_AUTH_URL = baseURL;
await mongoose.connect(process.env.MONGODB_URI);

const [
  { createAuth },
  { createApp },
  { initializeAdmin },
  { Service },
  { VendorServiceCounter },
] = await Promise.all([
  import("../lib/auth.js"),
  import("../app.js"),
  import("../services/admin-initializer.js"),
  import("../models/service.model.js"),
  import("../models/vendor-service-counter.model.js"),
]);

await Promise.all([Service.init(), VendorServiceCounter.init()]);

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

const apiURL = `${baseURL}/api`;
const authURL = `${baseURL}/api/auth`;
const cookieFrom = (response: Response): string =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");

const register = async (
  name: string,
  role: "customer" | "vendor"
): Promise<{ id: string; token: string }> => {
  const suffix = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const registration = await fetch(`${authURL}/sign-up/email`, {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      name,
      email: `${role}-${suffix}@example.com`,
      password: "ServiceTest8Password",
      role,
    }),
  });
  assert.equal(registration.status, 200);
  const registrationData = await registration.json() as {
    user: { id: string };
  };
  const cookie = cookieFrom(registration);
  const tokenResponse = await fetch(`${authURL}/token`, {
    headers: {
      origin: "http://localhost:3000",
      cookie,
    },
  });
  assert.equal(tokenResponse.status, 200);
  const tokenData = await tokenResponse.json() as { token: string };
  return { id: registrationData.user.id, token: tokenData.token };
};

const adminCredentials = {
  name: "Service Test Admin",
  email: "service-test-admin@example.com",
  password: "ServiceAdmin8Password",
};
await initializeAdmin(auth, adminCredentials);
const adminLogin = await fetch(`${authURL}/sign-in/email`, {
  method: "POST",
  headers: {
    origin: "http://localhost:3000",
    "content-type": "application/json",
  },
  body: JSON.stringify({
    email: adminCredentials.email,
    password: adminCredentials.password,
  }),
});
assert.equal(adminLogin.status, 200);
const adminTokenResponse = await fetch(`${authURL}/token`, {
  headers: {
    origin: "http://localhost:3000",
    cookie: cookieFrom(adminLogin),
  },
});
assert.equal(adminTokenResponse.status, 200);
const adminToken = (await adminTokenResponse.json() as { token: string }).token;

const serviceInput = (
  serviceName: string,
  overrides: Record<string, unknown> = {}
) => ({
  serviceName,
  category: "Photography & Videography",
  description: `Professional wedding services from ${serviceName}.`,
  price: 1200,
  location: "Dhaka",
  images: ["https://images.example.test/service.jpg"],
  ...overrides,
});

const apiRequest = (
  path: string,
  options: {
    token?: string;
    method?: string;
    body?: unknown;
  } = {}
) =>
  fetch(`${apiURL}${path}`, {
    method: options.method ?? (options.body ? "POST" : "GET"),
    headers: {
      ...(options.token
        ? { authorization: `Bearer ${options.token}` }
        : {}),
      ...(options.body ? { "content-type": "application/json" } : {}),
    },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });

const createService = async (
  vendorToken: string,
  input: Record<string, unknown>
): Promise<{ id: string; response: Response; data: Record<string, unknown> }> => {
  const response = await apiRequest("/vendor/services", {
    token: vendorToken,
    body: input,
  });
  const data = await response.json() as Record<string, unknown>;
  const service = data.data as { _id?: string } | undefined;
  return { id: service?._id ?? "", response, data };
};

const approveService = (id: string) =>
  apiRequest(`/admin/services/${id}/status`, {
    token: adminToken,
    method: "PATCH",
    body: { status: "Approved" },
  });

const resetServices = async (): Promise<void> => {
  await Promise.all([Service.deleteMany({}), VendorServiceCounter.deleteMany({})]);
};

after(async () => {
  await new Promise<void>((resolve, reject) => {
    (server as Server).close((error) => error ? reject(error) : resolve());
  });
  await mongoose.disconnect();
  await replicaSet.stop();
});

test("vendor creation validates input and assigns owner and Pending status", async () => {
  await resetServices();
  const vendor = await register("Service Owner", "vendor");

  const massAssignment = await createService(
    vendor.token,
    serviceInput("Untrusted Status", {
      vendorId: "another-user",
      status: "Approved",
      subscriptionPlan: "premium",
    })
  );
  assert.equal(massAssignment.response.status, 400);

  const created = await createService(
    vendor.token,
    serviceInput("Pending Studio")
  );
  assert.equal(created.response.status, 201);
  assert.equal((created.data.data as { vendorId: string }).vendorId, vendor.id);
  assert.equal((created.data.data as { status: string }).status, "Pending");
  assert.equal((created.data.data as { isActive: boolean }).isActive, true);

  const invalidImage = await createService(
    vendor.token,
    serviceInput("Invalid Image", { images: ["javascript:alert(1)"] })
  );
  assert.equal(invalidImage.response.status, 400);
});

test("public listing filters approved active services and supports query, sorting, and pagination", async () => {
  await resetServices();
  const vendor = await register("Listing Vendor", "vendor");
  const customer = await register("Listing Customer", "customer");
  const first = await createService(
    vendor.token,
    serviceInput("Studio Cedar", { price: 300, location: "Dhaka North" })
  );
  const second = await createService(
    vendor.token,
    serviceInput("Studio Amber", {
      price: 100,
      category: "Wedding Venues",
      location: "Chattogram",
    })
  );
  const inactive = await createService(
    vendor.token,
    serviceInput("Studio Hidden", { price: 50 })
  );
  for (const service of [first, second, inactive]) {
    assert.equal((await approveService(service.id)).status, 200);
  }
  assert.equal(
    (await apiRequest(`/vendor/services/${inactive.id}/availability`, {
      token: vendor.token,
      method: "PATCH",
      body: { isActive: false },
    })).status,
    200
  );

  const page = await apiRequest(
    "/services?search=Studio&sort=price_asc&page=1&limit=1"
  );
  const pageData = await page.json() as {
    data: {
      items: Array<{ serviceName: string }>;
      pagination: { total: number; page: number; limit: number };
    };
  };
  assert.equal(pageData.data.pagination.total, 2);
  assert.equal(pageData.data.items[0]?.serviceName, "Studio Amber");
  assert.equal(pageData.data.pagination.page, 1);
  assert.equal(pageData.data.pagination.limit, 1);

  const category = await apiRequest(
    "/services?category=Wedding%20Venues&location=chattogram"
  );
  const categoryData = await category.json() as {
    data: { items: Array<{ serviceName: string }> };
  };
  assert.deepEqual(
    categoryData.data.items.map((service) => service.serviceName),
    ["Studio Amber"]
  );

  // Public can view approved/active service details.
  const publicDetail = await apiRequest(`/services/${first.id}`);
  assert.equal(publicDetail.status, 200);
  assert.equal(
    (await apiRequest(`/services/not-an-id`, { token: customer.token })).status,
    400
  );
  assert.equal(
    (await apiRequest(
      "/services/000000000000000000000001",
      { token: customer.token }
    )).status,
    404
  );
  assert.equal(
    (await apiRequest(`/services/${inactive.id}`, {
      token: customer.token,
    })).status,
    404
  );
  assert.equal(
    (await apiRequest("/services?limit=500")).status,
    400
  );
});

test("featured services return up to six eligible database records", async () => {
  await resetServices();
  const vendor = await register("Featured Vendor", "vendor");
  const context = await auth.$context;
  await context.internalAdapter.updateUser(vendor.id, {
    subscriptionPlan: "premium",
    subscriptionExpiresAt: new Date(Date.now() + 60_000),
  });

  const results = await Promise.all(
    Array.from({ length: 7 }, async (_, index) =>
      createService(
        vendor.token,
        serviceInput(`Featured ${index}`, { price: index + 10 })
      )
    )
  );
  const approvals = await Promise.all(
    results.map((service) => approveService(service.id))
  );
  assert.ok(approvals.every((response) => response.status === 200));

  const featuredResponse = await apiRequest("/services/featured");
  const featuredData = await featuredResponse.json() as {
    data: { services: Array<{ serviceName: string }> };
  };
  assert.equal(featuredData.data.services.length, 6);
  assert.equal(
    await Service.countDocuments({
      status: "Approved",
      isActive: true,
      deletedAt: null,
    }),
    7
  );
});

test("Admin service search, status filtering, and deletion are restricted", async () => {
  await resetServices();
  const vendor = await register("Moderation Vendor", "vendor");
  const approved = await createService(
    vendor.token,
    serviceInput("Moderation Studio A")
  );
  const rejected = await createService(
    vendor.token,
    serviceInput("Moderation Studio B", { category: "Wedding Venues" })
  );

  assert.equal((await approveService(approved.id)).status, 200);
  assert.equal(
    (await apiRequest(`/admin/services/${rejected.id}/status`, {
      token: adminToken,
      method: "PATCH",
      body: { status: "Rejected" },
    })).status,
    200
  );

  const filtered = await apiRequest(
    "/admin/services?search=Moderation%20Studio&status=Rejected&category=Wedding%20Venues",
    { token: adminToken }
  );
  const filteredData = await filtered.json() as {
    data: { items: Array<{ _id: string }> };
  };
  assert.equal(filteredData.data.items.length, 1);
  assert.equal(filteredData.data.items[0]?._id, rejected.id);

  assert.equal(
    (await apiRequest(`/admin/services/${approved.id}`, {
      token: adminToken,
      method: "DELETE",
    })).status,
    200
  );
  const retained = await Service.findById(approved.id).lean().exec();
  assert.ok(retained?.deletedAt instanceof Date);
});

test("Admin-created services are approved, visible, and optionally assigned to Vendors", async () => {
  await resetServices();
  const vendor = await register("Admin Assigned Vendor", "vendor");
  const customer = await register("Admin Service Customer", "customer");
  const adminUser = await (
    await auth.$context
  ).internalAdapter.findUserByEmail(adminCredentials.email);
  assert.ok(adminUser);

  const platformResponse = await apiRequest("/admin/services", {
    token: adminToken,
    body: serviceInput("WedPlan Platform Photography"),
  });
  assert.equal(platformResponse.status, 201);
  const platformData = await platformResponse.json() as {
    data: {
      _id: string;
      vendorId: string;
      createdBy: string;
      providerType: string;
      status: string;
      isActive: boolean;
    };
  };
  assert.equal(platformData.data.vendorId, adminUser.user.id);
  assert.equal(platformData.data.createdBy, adminUser.user.id);
  assert.equal(platformData.data.providerType, "platform");
  assert.equal(platformData.data.status, "Approved");
  assert.equal(platformData.data.isActive, true);

  const publicResponse = await apiRequest(
    "/services?search=WedPlan%20Platform%20Photography"
  );
  assert.equal(publicResponse.status, 200);
  const publicData = await publicResponse.json() as {
    data: {
      items: Array<{
        _id: string;
        providerType: string;
        vendor: { businessName: string };
      }>;
    };
  };
  assert.equal(publicData.data.items.length, 1);
  assert.equal(publicData.data.items[0]?.providerType, "platform");
  assert.equal(publicData.data.items[0]?.vendor.businessName, "WedPlan");
  assert.equal(
    (await apiRequest(`/vendor/services/${platformData.data._id}`, {
      token: vendor.token,
      method: "PATCH",
      body: { serviceName: "Not Owned" },
    })).status,
    403
  );

  assert.equal(
    (await apiRequest(`/admin/services/${platformData.data._id}`, {
      token: adminToken,
      method: "PATCH",
      body: { serviceName: "Updated WedPlan Platform Photography" },
    })).status,
    200
  );
  assert.equal(
    (await apiRequest(`/admin/services/${platformData.data._id}/availability`, {
      token: adminToken,
      method: "PATCH",
      body: { isActive: false },
    })).status,
    200
  );
  const hiddenPlatform = await apiRequest(
    "/services?search=Updated%20WedPlan%20Platform%20Photography"
  );
  assert.equal(
    ((await hiddenPlatform.json()) as {
      data: { pagination: { total: number } };
    }).data.pagination.total,
    0
  );
  assert.equal(
    (await apiRequest(`/admin/services/${platformData.data._id}/availability`, {
      token: adminToken,
      method: "PATCH",
      body: { isActive: true },
    })).status,
    200
  );
  assert.equal(
    (await apiRequest(`/admin/services/${platformData.data._id}`, {
      token: adminToken,
      method: "DELETE",
    })).status,
    200
  );
  assert.ok(
    (await Service.findById(platformData.data._id).lean().exec())?.deletedAt
  );

  const assignedResponse = await apiRequest("/admin/services", {
    token: adminToken,
    body: serviceInput("Admin Assigned Venue", {
      category: "Wedding Venues",
      vendorId: vendor.id,
    }),
  });
  assert.equal(assignedResponse.status, 201);
  const assignedData = await assignedResponse.json() as {
    data: {
      _id: string;
      vendorId: string;
      createdBy: string;
      providerType: string;
      status: string;
    };
  };
  assert.equal(assignedData.data.vendorId, vendor.id);
  assert.equal(assignedData.data.createdBy, adminUser.user.id);
  assert.equal(assignedData.data.providerType, "vendor");
  assert.equal(assignedData.data.status, "Approved");

  for (const token of [vendor.token, customer.token]) {
    assert.equal(
      (await apiRequest("/admin/services", {
        token,
        body: serviceInput("Unauthorized Admin Service"),
      })).status,
      403
    );
  }
});

test("Admin service assignment cannot bypass the Free Vendor active-service limit", async () => {
  await resetServices();
  const vendor = await register("Admin Assigned Free Vendor", "vendor");

  for (let index = 1; index <= 3; index += 1) {
    const response = await apiRequest("/admin/services", {
      token: adminToken,
      body: serviceInput(`Admin Assigned Free Service ${index}`, {
        vendorId: vendor.id,
      }),
    });
    assert.equal(response.status, 201);
  }

  const overLimit = await apiRequest("/admin/services", {
    token: adminToken,
    body: serviceInput("Admin Assigned Free Service 4", {
      vendorId: vendor.id,
    }),
  });
  assert.equal(overLimit.status, 409);
  assert.equal(
    await Service.countDocuments({
      vendorId: vendor.id,
      status: "Approved",
      isActive: true,
      deletedAt: null,
    }),
    3
  );
});

test("vendor ownership, customer denial, blocked-user rejection, and reapproval are enforced", async () => {
  await resetServices();
  const owner = await register("Owning Vendor", "vendor");
  const otherVendor = await register("Other Vendor", "vendor");
  const customer = await register("Service Customer", "customer");
  const created = await createService(
    owner.token,
    serviceInput("Ownership Studio")
  );

  assert.equal(
    (await apiRequest(`/vendor/services/${created.id}`, {
      token: otherVendor.token,
      method: "PATCH",
      body: { serviceName: "Stolen Service" },
    })).status,
    403
  );
  assert.equal(
    (await apiRequest("/vendor/services", {
      token: customer.token,
      method: "POST",
      body: serviceInput("Customer Cannot Create"),
    })).status,
    403
  );

  const context = await auth.$context;
  await context.internalAdapter.updateUser(owner.id, { isBlocked: true });
  try {
    assert.equal(
      (await apiRequest("/vendor/services", { token: owner.token })).status,
      403
    );
  } finally {
    await context.internalAdapter.updateUser(owner.id, { isBlocked: false });
  }

  assert.equal((await approveService(created.id)).status, 200);
  const edited = await apiRequest(`/vendor/services/${created.id}`, {
    token: owner.token,
    method: "PATCH",
    body: { description: "Updated details requiring moderation." },
  });
  assert.equal(edited.status, 200);
  assert.equal(
    ((await edited.json()) as { data: { status: string } }).data.status,
    "Pending"
  );
  assert.equal(
    (await apiRequest(`/services/${created.id}`, {
      token: customer.token,
    })).status,
    404
  );

  assert.equal(
    (await apiRequest(`/admin/services/${created.id}/status`, {
      token: customer.token,
      method: "PATCH",
      body: { status: "Rejected" },
    })).status,
    403
  );
  assert.equal(
    (await apiRequest(`/admin/services/${created.id}/status`, {
      token: adminToken,
      method: "PATCH",
      body: { status: "Rejected" },
    })).status,
    200
  );
});

test("Free plan cap applies to approvals and vendor reactivation", async () => {
  await resetServices();
  const vendor = await register("Free Limit Vendor", "vendor");
  const services = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createService(
        vendor.token,
        serviceInput(`Free Limit ${index}`)
      )
    )
  );

  const firstApprovals = await Promise.all(
    services.slice(0, 3).map((service) => approveService(service.id))
  );
  assert.ok(firstApprovals.every((response) => response.status === 200));
  assert.equal((await approveService(services[3]!.id)).status, 409);

  assert.equal(
    (await apiRequest(`/vendor/services/${services[0]!.id}/availability`, {
      token: vendor.token,
      method: "PATCH",
      body: { isActive: false },
    })).status,
    200
  );
  assert.equal((await approveService(services[3]!.id)).status, 200);
  assert.equal(
    (await apiRequest(`/vendor/services/${services[0]!.id}/availability`, {
      token: vendor.token,
      method: "PATCH",
      body: { isActive: true },
    })).status,
    409
  );
});

test("valid Premium is unlimited while expired Premium uses Free limits", async () => {
  await resetServices();
  const context = await auth.$context;
  const premium = await register("Premium Vendor", "vendor");
  await context.internalAdapter.updateUser(premium.id, {
    subscriptionPlan: "premium",
    subscriptionExpiresAt: new Date(Date.now() + 60_000),
  });
  const premiumServices = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createService(
        premium.token,
        serviceInput(`Premium ${index}`)
      )
    )
  );
  const premiumApprovals = await Promise.all(
    premiumServices.map((service) => approveService(service.id))
  );
  assert.ok(premiumApprovals.every((response) => response.status === 200));

  await resetServices();
  const expired = await register("Expired Premium Vendor", "vendor");
  await context.internalAdapter.updateUser(expired.id, {
    subscriptionPlan: "premium",
    subscriptionExpiresAt: new Date(Date.now() - 60_000),
  });
  const expiredServices = await Promise.all(
    Array.from({ length: 4 }, (_, index) =>
      createService(
        expired.token,
        serviceInput(`Expired Premium ${index}`)
      )
    )
  );
  const expiredApprovals = await Promise.all(
    expiredServices.map((service) => approveService(service.id))
  );
  assert.deepEqual(
    expiredApprovals.map((response) => response.status).sort(),
    [200, 200, 200, 409]
  );
});

test("concurrent Admin approvals cannot exceed the Free active service limit", async () => {
  await resetServices();
  const vendor = await register("Concurrent Limit Vendor", "vendor");
  const services = await Promise.all(
    Array.from({ length: 6 }, (_, index) =>
      createService(
        vendor.token,
        serviceInput(`Concurrent ${index}`)
      )
    )
  );

  const approvals = await Promise.all(
    services.map((service) => approveService(service.id))
  );
  assert.equal(
    approvals.filter((response) => response.status === 200).length,
    3
  );
  assert.equal(
    approvals.filter((response) => response.status === 409).length,
    3
  );
  assert.equal(
    await Service.countDocuments({
      vendorId: vendor.id,
      status: "Approved",
      isActive: true,
      deletedAt: null,
    }).exec(),
    3
  );
});

test("service deletion is soft so existing references retain the service record", async () => {
  await resetServices();
  const vendor = await register("Delete Vendor", "vendor");
  const created = await createService(
    vendor.token,
    serviceInput("Retained Reference")
  );

  const deleted = await apiRequest(`/vendor/services/${created.id}`, {
    token: vendor.token,
    method: "DELETE",
  });
  assert.equal(deleted.status, 200);
  const retained = await Service.findById(created.id).lean().exec();
  assert.ok(retained);
  assert.ok(retained.deletedAt instanceof Date);
  assert.equal(
    (await apiRequest("/vendor/services", { token: vendor.token })
      .then((response) => response.json()) as {
        data: { items: unknown[] };
      }).data.items.length,
    0
  );
});
