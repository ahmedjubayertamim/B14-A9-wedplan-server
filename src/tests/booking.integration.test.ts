import assert from "node:assert/strict";
import { createServer, type Server } from "node:net";
import test, { after } from "node:test";
import mongoose from "mongoose";
import { memoryAdapter } from "better-auth/adapters/memory";
import { MongoMemoryReplSet } from "mongodb-memory-server";

process.env.NODE_ENV = "test";
process.env.PORT = "5000";
process.env.CLIENT_URL = "http://localhost:3000";
process.env.MONGODB_DB_NAME = "wedplan_bookings_test";
process.env.BETTER_AUTH_SECRET =
  "isolated-booking-test-secret-never-used-outside-tests-123456";
process.env.GOOGLE_CLIENT_ID = "";
process.env.GOOGLE_CLIENT_SECRET = "";
process.env.ADMIN_NAME = "";
process.env.ADMIN_EMAIL = "";
process.env.ADMIN_PASSWORD = "";

const replicaSet = await MongoMemoryReplSet.create({
  replSet: { count: 1 },
});
process.env.MONGODB_URI = replicaSet.getUri("wedplan_bookings_test");

const portProbe = createServer();
await new Promise<void>((resolve, reject) => {
  portProbe.once("error", reject);
  portProbe.listen(0, "127.0.0.1", resolve);
});
const address = portProbe.address();
if (!address || typeof address === "string") {
  throw new Error("Unable to reserve a local port for booking tests.");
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
  { Booking },
  { Service },
  { VendorServiceCounter },
] = await Promise.all([
  import("../lib/auth.js"),
  import("../app.js"),
  import("../services/admin-initializer.js"),
  import("../models/booking.model.js"),
  import("../models/service.model.js"),
  import("../models/vendor-service-counter.model.js"),
]);

await Promise.all([
  Booking.init(),
  Service.init(),
  VendorServiceCounter.init(),
]);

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

let registrationNumber = 0;
const register = async (
  name: string,
  role: "customer" | "vendor"
): Promise<{ id: string; token: string }> => {
  registrationNumber += 1;
  const registration = await fetch(`${authURL}/sign-up/email`, {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      name,
      email: `${role}-booking-${registrationNumber}@example.com`,
      password: "BookingTest8Password",
      role,
    }),
  });
  assert.equal(registration.status, 200);
  const registrationData = await registration.json() as {
    user: { id: string };
  };
  const tokenResponse = await fetch(`${authURL}/token`, {
    headers: {
      origin: "http://localhost:3000",
      cookie: cookieFrom(registration),
    },
  });
  assert.equal(tokenResponse.status, 200);
  const tokenData = await tokenResponse.json() as { token: string };
  return { id: registrationData.user.id, token: tokenData.token };
};

const adminCredentials = {
  name: "Booking Test Admin",
  email: "booking-test-admin@example.com",
  password: "BookingAdmin8Password",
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
      ...(options.body !== undefined
        ? { "content-type": "application/json" }
        : {}),
    },
    ...(options.body !== undefined
      ? { body: JSON.stringify(options.body) }
      : {}),
  });

const futureDate = (offsetDays = 1): string => {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString().slice(0, 10);
};

const serviceInput = (serviceName: string) => ({
  serviceName,
  category: "Photography & Videography",
  description: `Wedding services supplied by ${serviceName}.`,
  price: 1800,
  location: "Dhaka",
  images: ["https://images.example.test/booking-service.jpg"],
});

const createApprovedService = async (
  vendor: { id: string; token: string },
  serviceName = "Booking Test Studio"
): Promise<string> => {
  const created = await apiRequest("/vendor/services", {
    token: vendor.token,
    body: serviceInput(serviceName),
  });
  assert.equal(created.status, 201);
  const createdData = await created.json() as {
    data: { _id: string };
  };
  const serviceId = createdData.data._id;
  const approved = await apiRequest(`/admin/services/${serviceId}/status`, {
    token: adminToken,
    method: "PATCH",
    body: { status: "Approved" },
  });
  assert.equal(approved.status, 200);
  return serviceId;
};

const bookingInput = (
  serviceId: string,
  overrides: Record<string, unknown> = {}
) => ({
  serviceId,
  eventDate: futureDate(),
  eventLocation: "Dhaka",
  message: "Please share your wedding photography availability.",
  ...overrides,
});

const createBooking = (
  customerToken: string,
  input: Record<string, unknown>
) =>
  apiRequest("/customer/bookings", {
    token: customerToken,
    body: input,
  });

const bookingIdFrom = async (response: Response): Promise<string> => {
  const data = await response.json() as { data: { id: string } };
  return data.data.id;
};

const resetData = async (): Promise<void> => {
  await Promise.all([
    Booking.deleteMany({}),
    Service.deleteMany({}),
    VendorServiceCounter.deleteMany({}),
  ]);
};

after(async () => {
  await new Promise<void>((resolve, reject) => {
    (server as Server).close((error) => error ? reject(error) : resolve());
  });
  await mongoose.disconnect();
  await replicaSet.stop();
});

test("Customer can create a Pending booking with identity and vendor derived server-side", async () => {
  await resetData();
  const customer = await register("Booking Customer", "customer");
  const vendor = await register("Booking Vendor", "vendor");
  const serviceId = await createApprovedService(vendor);
  const eventDate = futureDate(2);

  const response = await createBooking(customer.token, bookingInput(serviceId, {
    eventDate,
    customerId: "untrusted-customer",
    vendorId: "untrusted-vendor",
    status: "Accepted",
  }));
  assert.equal(response.status, 400);

  const created = await createBooking(
    customer.token,
    bookingInput(serviceId, { eventDate })
  );
  assert.equal(created.status, 201);
  const data = await created.json() as {
    data: {
      id: string;
      customerId: string;
      vendorId: string;
      serviceId: string;
      eventDate: string;
      status: string;
    };
  };
  assert.equal(data.data.status, "Pending");
  assert.equal(data.data.customerId, customer.id);
  assert.equal(data.data.vendorId, vendor.id);
  assert.equal(data.data.serviceId, serviceId);
  assert.equal(data.data.eventDate, eventDate);

  const stored = await Booking.findById(data.data.id).lean().exec();
  assert.ok(stored);
  assert.equal(stored.eventDate.toISOString(), `${eventDate}T00:00:00.000Z`);
});

test("Admin platform services are bookable and visible in Admin booking management", async () => {
  await resetData();
  const customer = await register("Platform Booking Customer", "customer");
  const vendor = await register("Platform Booking Vendor", "vendor");
  const adminUser = await (
    await auth.$context
  ).internalAdapter.findUserByEmail(adminCredentials.email);
  assert.ok(adminUser);

  const serviceResponse = await apiRequest("/admin/services", {
    token: adminToken,
    body: serviceInput("WedPlan Platform Wedding Photography"),
  });
  assert.equal(serviceResponse.status, 201);
  const serviceData = await serviceResponse.json() as {
    data: { _id: string; vendorId: string; providerType: string };
  };
  assert.equal(serviceData.data.providerType, "platform");
  assert.equal(serviceData.data.vendorId, adminUser.user.id);

  const created = await createBooking(
    customer.token,
    bookingInput(serviceData.data._id)
  );
  assert.equal(created.status, 201);
  const bookingId = await bookingIdFrom(created);
  const vendorBookings = await apiRequest("/vendor/bookings", {
    token: vendor.token,
  });
  assert.equal(vendorBookings.status, 200);
  assert.equal(
    ((await vendorBookings.json()) as {
      data: { pagination: { total: number } };
    }).data.pagination.total,
    0
  );

  const adminBookings = await apiRequest(
    "/admin/bookings?search=WedPlan%20Platform%20Wedding%20Photography&status=Pending",
    { token: adminToken }
  );
  assert.equal(adminBookings.status, 200);
  const listed = await adminBookings.json() as {
    data: {
      items: Array<{
        id: string;
        service: { providerType: string };
        vendor: { businessName: string };
      }>;
      pagination: { total: number };
    };
  };
  assert.equal(listed.data.pagination.total, 1);
  assert.equal(listed.data.items[0]?.id, bookingId);
  assert.equal(listed.data.items[0]?.service.providerType, "platform");
  assert.equal(listed.data.items[0]?.vendor.businessName, "WedPlan");

  const adminAccepted = await apiRequest(
    `/admin/bookings/${bookingId}/accept`,
    { token: adminToken, method: "PATCH" }
  );
  assert.equal(adminAccepted.status, 200);
  const customerBookings = await apiRequest("/customer/bookings", {
    token: customer.token,
  });
  assert.equal(
    ((await customerBookings.json()) as {
      data: { items: Array<{ status: string }> };
    }).data.items[0]?.status,
    "Accepted"
  );

  const vendorServiceId = await createApprovedService(vendor, "Vendor-Owned Booking");
  const vendorBooking = await createBooking(
    customer.token,
    bookingInput(vendorServiceId, { eventDate: futureDate(2) })
  );
  assert.equal(vendorBooking.status, 201);
  const vendorBookingId = await bookingIdFrom(vendorBooking);
  assert.equal(
    (await apiRequest(`/admin/bookings/${vendorBookingId}/accept`, {
      token: adminToken,
      method: "PATCH",
    })).status,
    403
  );
  assert.equal(
    (await apiRequest(`/vendor/bookings/${vendorBookingId}/accept`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    200
  );
});

test("Booking creation requires a Customer and rejects blocked, Vendor, and Admin callers", async () => {
  await resetData();
  const customer = await register("Access Customer", "customer");
  const vendor = await register("Access Vendor", "vendor");
  const serviceId = await createApprovedService(vendor);

  assert.equal(
    (await createBooking("", bookingInput(serviceId))).status,
    401
  );
  assert.equal(
    (await createBooking(vendor.token, bookingInput(serviceId))).status,
    403
  );
  assert.equal(
    (await createBooking(adminToken, bookingInput(serviceId))).status,
    403
  );

  const context = await auth.$context;
  await context.internalAdapter.updateUser(customer.id, { isBlocked: true });
  try {
    assert.equal(
      (await createBooking(customer.token, bookingInput(serviceId))).status,
      403
    );
  } finally {
    await context.internalAdapter.updateUser(customer.id, { isBlocked: false });
  }
});

test("Booking validation rejects malformed IDs, non-date values, past dates, and mass assignment", async () => {
  await resetData();
  const customer = await register("Validation Customer", "customer");

  assert.equal(
    (await createBooking(
      customer.token,
      bookingInput("not-an-object-id")
    )).status,
    400
  );
  assert.equal(
    (await createBooking(
      customer.token,
      bookingInput("000000000000000000000001")
    )).status,
    404
  );
  assert.equal(
    (await createBooking(
      customer.token,
      bookingInput("000000000000000000000001", {
        eventDate: "2026-02-30",
      })
    )).status,
    400
  );
  assert.equal(
    (await createBooking(
      customer.token,
      bookingInput("000000000000000000000001", {
        eventDate: futureDate(-1),
      })
    )).status,
    400
  );
  assert.equal(
    (await createBooking(
      customer.token,
      bookingInput("000000000000000000000001", {
        eventDate: `${futureDate()}T09:00:00-05:00`,
      })
    )).status,
    400
  );
});

test("Only approved, active, non-deleted services can receive new bookings", async () => {
  await resetData();
  const customer = await register("Availability Customer", "customer");
  const vendor = await register("Availability Vendor", "vendor");

  const pendingResponse = await apiRequest("/vendor/services", {
    token: vendor.token,
    body: serviceInput("Pending Booking Service"),
  });
  const pendingData = await pendingResponse.json() as {
    data: { _id: string };
  };
  assert.equal(
    (await createBooking(
      customer.token,
      bookingInput(pendingData.data._id)
    )).status,
    404
  );

  const inactiveServiceId = await createApprovedService(
    vendor,
    "Inactive Booking Service"
  );
  assert.equal(
    (await apiRequest(
      `/vendor/services/${inactiveServiceId}/availability`,
      {
        token: vendor.token,
        method: "PATCH",
        body: { isActive: false },
      }
    )).status,
    200
  );
  assert.equal(
    (await createBooking(
      customer.token,
      bookingInput(inactiveServiceId)
    )).status,
    404
  );

  const rejectedResponse = await apiRequest("/vendor/services", {
    token: vendor.token,
    body: serviceInput("Rejected Booking Service"),
  });
  const rejectedData = await rejectedResponse.json() as {
    data: { _id: string };
  };
  assert.equal(
    (await apiRequest(
      `/admin/services/${rejectedData.data._id}/status`,
      {
        token: adminToken,
        method: "PATCH",
        body: { status: "Rejected" },
      }
    )).status,
    200
  );
  assert.equal(
    (await createBooking(
      customer.token,
      bookingInput(rejectedData.data._id)
    )).status,
    404
  );
});

test("Blocked Vendors cannot receive new booking requests", async () => {
  await resetData();
  const customer = await register("Blocked Owner Customer", "customer");
  const vendor = await register("Blocked Service Vendor", "vendor");
  const serviceId = await createApprovedService(vendor);
  const context = await auth.$context;

  await context.internalAdapter.updateUser(vendor.id, { isBlocked: true });
  try {
    const unavailable = await createBooking(
      customer.token,
      bookingInput(serviceId)
    );
    assert.equal(unavailable.status, 404);
  } finally {
    await context.internalAdapter.updateUser(vendor.id, { isBlocked: false });
  }

  const availableAgain = await createBooking(
    customer.token,
    bookingInput(serviceId)
  );
  assert.equal(availableAgain.status, 201);
});

test("Customer, Vendor, and Admin dashboard statistics are role-scoped and database-backed", async () => {
  await resetData();
  const customer = await register("Dashboard Customer", "customer");
  const otherCustomer = await register("Other Dashboard Customer", "customer");
  const vendor = await register("Dashboard Vendor", "vendor");
  const otherVendor = await register("Other Dashboard Vendor", "vendor");
  const serviceId = await createApprovedService(vendor, "Dashboard Approved");
  const vendorPendingResponse = await apiRequest("/vendor/services", {
    token: vendor.token,
    body: serviceInput("Dashboard Pending"),
  });
  assert.equal(vendorPendingResponse.status, 201);
  const otherVendorService = await apiRequest("/vendor/services", {
    token: otherVendor.token,
    body: serviceInput("Other Vendor Pending"),
  });
  assert.equal(otherVendorService.status, 201);

  const bookings = await Promise.all([
    createBooking(customer.token, bookingInput(serviceId, {
      eventDate: futureDate(1),
    })),
    createBooking(customer.token, bookingInput(serviceId, {
      eventDate: futureDate(2),
    })),
    createBooking(customer.token, bookingInput(serviceId, {
      eventDate: futureDate(3),
    })),
    createBooking(customer.token, bookingInput(serviceId, {
      eventDate: futureDate(4),
    })),
  ]);
  assert.deepEqual(bookings.map((response) => response.status), [201, 201, 201, 201]);
  const bookingIds = await Promise.all(bookings.map(bookingIdFrom));
  assert.equal(
    (await apiRequest(`/vendor/bookings/${bookingIds[1]}/accept`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    200
  );
  assert.equal(
    (await apiRequest(`/vendor/bookings/${bookingIds[2]}/reject`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    200
  );
  assert.equal(
    (await apiRequest(`/customer/bookings/${bookingIds[3]}/cancel`, {
      token: customer.token,
      method: "PATCH",
    })).status,
    200
  );
  assert.equal(
    (await createBooking(
      otherCustomer.token,
      bookingInput(serviceId, { eventDate: futureDate(5) })
    )).status,
    201
  );

  const authContext = await auth.$context;
  const futureExpiration = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const pastExpiration = new Date(Date.now() - 24 * 60 * 60 * 1000);
  await authContext.internalAdapter.updateUser(vendor.id, {
    subscriptionPlan: "premium",
    subscriptionExpiresAt: futureExpiration,
  });
  await authContext.internalAdapter.updateUser(otherVendor.id, {
    subscriptionPlan: "premium",
    subscriptionExpiresAt: pastExpiration,
  });

  const customerStatsResponse = await apiRequest(
    "/customer/dashboard/stats",
    { token: customer.token }
  );
  assert.equal(customerStatsResponse.status, 200);
  const customerStats = await customerStatsResponse.json() as {
    data: {
      bookings: {
        total: number;
        pending: number;
        accepted: number;
        rejected: number;
        cancelled: number;
      };
    };
  };
  assert.deepEqual(customerStats.data.bookings, {
    total: 4,
    pending: 1,
    accepted: 1,
    rejected: 1,
    cancelled: 1,
  });

  const isolatedCustomerStats = await apiRequest(
    "/customer/dashboard/stats",
    { token: otherCustomer.token }
  );
  const isolatedCustomerData = await isolatedCustomerStats.json() as {
    data: { bookings: { total: number } };
  };
  assert.equal(isolatedCustomerData.data.bookings.total, 1);
  assert.equal(
    (await apiRequest("/customer/dashboard/stats")).status,
    401
  );
  assert.equal(
    (await apiRequest("/vendor/dashboard/stats", {
      token: customer.token,
    })).status,
    403
  );

  const vendorStatsResponse = await apiRequest("/vendor/dashboard/stats", {
    token: vendor.token,
  });
  assert.equal(vendorStatsResponse.status, 200);
  const vendorStats = await vendorStatsResponse.json() as {
    data: {
      services: { total: number; pending: number; approved: number };
      bookings: { total: number; pending: number; accepted: number; rejected: number; cancelled: number };
      subscription: { plan: string; premiumActive: boolean };
    };
  };
  assert.deepEqual(vendorStats.data.services, {
    total: 2,
    pending: 1,
    approved: 1,
    rejected: 0,
    active: 2,
    inactive: 0,
  });
  assert.deepEqual(vendorStats.data.bookings, {
    total: 5,
    pending: 2,
    accepted: 1,
    rejected: 1,
    cancelled: 1,
  });
  assert.equal(vendorStats.data.subscription.plan, "premium");
  assert.equal(vendorStats.data.subscription.premiumActive, true);

  const isolatedVendorStats = await apiRequest("/vendor/dashboard/stats", {
    token: otherVendor.token,
  });
  const isolatedVendorData = await isolatedVendorStats.json() as {
    data: {
      services: { total: number; pending: number };
      bookings: { total: number };
      subscription: { premiumActive: boolean };
    };
  };
  assert.equal(isolatedVendorData.data.services.total, 1);
  assert.equal(isolatedVendorData.data.services.pending, 1);
  assert.equal(isolatedVendorData.data.bookings.total, 0);
  assert.equal(isolatedVendorData.data.subscription.premiumActive, false);
  assert.equal(
    (await apiRequest("/vendor/dashboard/stats")).status,
    401
  );
  assert.equal(
    (await apiRequest("/admin/dashboard/stats", {
      token: customer.token,
    })).status,
    403
  );

  await authContext.internalAdapter.updateUser(otherCustomer.id, {
    isBlocked: true,
  });
  try {
    assert.equal(
      (await apiRequest("/customer/dashboard/stats", {
        token: otherCustomer.token,
      })).status,
      403
    );
    const adminStatsResponse = await apiRequest("/admin/dashboard/stats", {
      token: adminToken,
    });
    assert.equal(adminStatsResponse.status, 200);
    const adminStats = await adminStatsResponse.json() as {
      data: {
        users: {
          total: number;
          customers: number;
          vendors: number;
          admins: number;
          blocked: number;
        };
        services: { total: number; pending: number; approved: number };
        transactions?: unknown;
      };
    };
    assert.equal(
      adminStats.data.users.total,
      await authContext.internalAdapter.countTotalUsers()
    );
    assert.equal(
      adminStats.data.users.customers,
      await authContext.internalAdapter.countTotalUsers([
        { field: "role", operator: "eq", value: "customer" },
      ])
    );
    assert.equal(
      adminStats.data.users.vendors,
      await authContext.internalAdapter.countTotalUsers([
        { field: "role", operator: "eq", value: "vendor" },
      ])
    );
    assert.equal(adminStats.data.users.admins, 1);
    assert.equal(
      adminStats.data.users.blocked,
      await authContext.internalAdapter.countTotalUsers([
        { field: "isBlocked", operator: "eq", value: true },
      ])
    );
    assert.deepEqual(adminStats.data.services, {
      total: 3,
      pending: 2,
      approved: 1,
      rejected: 0,
      active: 3,
      inactive: 0,
    });
    assert.equal("transactions" in adminStats.data, false);
    assert.equal(
      (await apiRequest("/admin/dashboard/stats")).status,
      401
    );
  } finally {
    await authContext.internalAdapter.updateUser(otherCustomer.id, {
      isBlocked: false,
    });
  }
});

test("Database uniqueness prevents duplicate active bookings, including concurrent requests", async () => {
  await resetData();
  const customer = await register("Duplicate Customer", "customer");
  const vendor = await register("Duplicate Vendor", "vendor");
  const serviceId = await createApprovedService(vendor);
  const input = bookingInput(serviceId, { eventDate: futureDate(3) });

  const simultaneous = await Promise.all([
    createBooking(customer.token, input),
    createBooking(customer.token, input),
  ]);
  assert.deepEqual(
    simultaneous.map((response) => response.status).sort(),
    [201, 409]
  );
  const created = simultaneous.find((response) => response.status === 201);
  assert.ok(created);
  const bookingId = await bookingIdFrom(created);
  assert.equal(
    (await apiRequest(`/vendor/bookings/${bookingId}/accept`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    200
  );
  assert.equal(
    (await createBooking(customer.token, input)).status,
    409
  );
  assert.equal(
    await Booking.countDocuments({
      customerId: customer.id,
      serviceId,
      status: { $in: ["Pending", "Accepted"] },
    }).exec(),
    1
  );
});

test("Rejected and Cancelled bookings release the active duplicate constraint", async () => {
  await resetData();
  const customer = await register("Retry Customer", "customer");
  const vendor = await register("Retry Vendor", "vendor");
  const serviceId = await createApprovedService(vendor);
  const input = bookingInput(serviceId, { eventDate: futureDate(4) });

  const first = await createBooking(customer.token, input);
  assert.equal(first.status, 201);
  const firstId = await bookingIdFrom(first);
  assert.equal(
    (await apiRequest(`/customer/bookings/${firstId}/cancel`, {
      token: customer.token,
      method: "PATCH",
    })).status,
    200
  );

  const second = await createBooking(customer.token, input);
  assert.equal(second.status, 201);
  const secondId = await bookingIdFrom(second);
  assert.equal(
    (await apiRequest(`/vendor/bookings/${secondId}/reject`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    200
  );
  assert.equal((await createBooking(customer.token, input)).status, 201);
});

test("Customer and Vendor can access only their own bookings", async () => {
  await resetData();
  const customer = await register("Owner Customer", "customer");
  const otherCustomer = await register("Other Customer", "customer");
  const vendor = await register("Owner Vendor", "vendor");
  const otherVendor = await register("Other Vendor", "vendor");
  const serviceId = await createApprovedService(vendor);
  const created = await createBooking(
    customer.token,
    bookingInput(serviceId)
  );
  const bookingId = await bookingIdFrom(created);

  assert.equal(
    (await apiRequest(`/customer/bookings/${bookingId}`, {
      token: otherCustomer.token,
    })).status,
    403
  );
  assert.equal(
    (await apiRequest(`/customer/bookings/${bookingId}/cancel`, {
      token: otherCustomer.token,
      method: "PATCH",
    })).status,
    403
  );
  assert.equal(
    (await apiRequest(`/vendor/bookings/${bookingId}`, {
      token: otherVendor.token,
    })).status,
    403
  );
  assert.equal(
    (await apiRequest(`/vendor/bookings/${bookingId}/accept`, {
      token: otherVendor.token,
      method: "PATCH",
    })).status,
    403
  );
  assert.equal(
    (await apiRequest("/vendor/bookings", { token: adminToken })).status,
    403
  );
});

test("Vendor acceptance and rejection and Customer cancellation enforce terminal transitions", async () => {
  await resetData();
  const customer = await register("Transition Customer", "customer");
  const vendor = await register("Transition Vendor", "vendor");
  const serviceId = await createApprovedService(vendor);

  const acceptedResponse = await createBooking(
    customer.token,
    bookingInput(serviceId)
  );
  const acceptedId = await bookingIdFrom(acceptedResponse);
  const accepted = await apiRequest(`/vendor/bookings/${acceptedId}/accept`, {
    token: vendor.token,
    method: "PATCH",
  });
  assert.equal(accepted.status, 200);
  assert.equal(
    ((await accepted.json()) as { data: { status: string } }).data.status,
    "Accepted"
  );
  const preservedAccepted = await apiRequest(
    `/customer/bookings/${acceptedId}`,
    { token: customer.token }
  );
  assert.equal(
    ((await preservedAccepted.json()) as { data: { status: string } }).data.status,
    "Accepted"
  );
  assert.equal(
    (await apiRequest(`/vendor/bookings/${acceptedId}/reject`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    409
  );
  assert.equal(
    (await apiRequest(`/customer/bookings/${acceptedId}/cancel`, {
      token: customer.token,
      method: "PATCH",
    })).status,
    409
  );

  const rejectedResponse = await createBooking(
    customer.token,
    bookingInput(serviceId, { eventDate: futureDate(2) })
  );
  const rejectedId = await bookingIdFrom(rejectedResponse);
  assert.equal(
    (await apiRequest(`/vendor/bookings/${rejectedId}/reject`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    200
  );
  assert.equal(
    (await apiRequest(`/customer/bookings/${rejectedId}/cancel`, {
      token: customer.token,
      method: "PATCH",
    })).status,
    409
  );

  const cancelledResponse = await createBooking(
    customer.token,
    bookingInput(serviceId, { eventDate: futureDate(3) })
  );
  const cancelledId = await bookingIdFrom(cancelledResponse);
  assert.equal(
    (await apiRequest(`/customer/bookings/${cancelledId}/cancel`, {
      token: customer.token,
      method: "PATCH",
    })).status,
    200
  );
  assert.equal(
    (await apiRequest(`/vendor/bookings/${cancelledId}/accept`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    409
  );
});

test("Concurrent Vendor decisions and Customer cancellation allow only one transition", async () => {
  await resetData();
  const customer = await register("Race Customer", "customer");
  const vendor = await register("Race Vendor", "vendor");
  const serviceId = await createApprovedService(vendor);

  const decisionBooking = await createBooking(
    customer.token,
    bookingInput(serviceId)
  );
  const decisionId = await bookingIdFrom(decisionBooking);
  const decisions = await Promise.all([
    apiRequest(`/vendor/bookings/${decisionId}/accept`, {
      token: vendor.token,
      method: "PATCH",
    }),
    apiRequest(`/vendor/bookings/${decisionId}/reject`, {
      token: vendor.token,
      method: "PATCH",
    }),
  ]);
  assert.deepEqual(
    decisions.map((response) => response.status).sort(),
    [200, 409]
  );

  const cancelBooking = await createBooking(
    customer.token,
    bookingInput(serviceId, { eventDate: futureDate(2) })
  );
  const cancelId = await bookingIdFrom(cancelBooking);
  const competingTransitions = await Promise.all([
    apiRequest(`/customer/bookings/${cancelId}/cancel`, {
      token: customer.token,
      method: "PATCH",
    }),
    apiRequest(`/vendor/bookings/${cancelId}/accept`, {
      token: vendor.token,
      method: "PATCH",
    }),
  ]);
  assert.deepEqual(
    competingTransitions.map((response) => response.status).sort(),
    [200, 409]
  );
});

test("Service soft deletion preserves booking history and does not cancel pending bookings", async () => {
  await resetData();
  const customer = await register("History Customer", "customer");
  const vendor = await register("History Vendor", "vendor");
  const serviceId = await createApprovedService(vendor, "Historical Service");
  const acceptedResponse = await createBooking(
    customer.token,
    bookingInput(serviceId)
  );
  const acceptedId = await bookingIdFrom(acceptedResponse);
  assert.equal(
    (await apiRequest(`/vendor/bookings/${acceptedId}/accept`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    200
  );
  const pendingResponse = await createBooking(
    customer.token,
    bookingInput(serviceId, { eventDate: futureDate(2) })
  );
  const pendingId = await bookingIdFrom(pendingResponse);

  assert.equal(
    (await apiRequest(`/vendor/services/${serviceId}`, {
      token: vendor.token,
      method: "DELETE",
    })).status,
    200
  );
  assert.equal(
    (await createBooking(customer.token, bookingInput(serviceId))).status,
    404
  );

  const customerHistory = await apiRequest(
    `/customer/bookings/${pendingId}`,
    { token: customer.token }
  );
  assert.equal(customerHistory.status, 200);
  const historyData = await customerHistory.json() as {
    data: {
      status: string;
      service: { id: string; deletedAt: string | null };
    };
  };
  assert.equal(historyData.data.status, "Pending");
  assert.equal(historyData.data.service.id, serviceId);
  assert.ok(historyData.data.service.deletedAt);

  const accepted = await apiRequest(`/vendor/bookings/${pendingId}/accept`, {
    token: vendor.token,
    method: "PATCH",
  });
  assert.equal(accepted.status, 200);
  assert.equal(
    ((await accepted.json()) as { data: { status: string } }).data.status,
    "Accepted"
  );
  const preservedAccepted = await apiRequest(
    `/customer/bookings/${acceptedId}`,
    { token: customer.token }
  );
  assert.equal(
    ((await preservedAccepted.json()) as { data: { status: string } }).data.status,
    "Accepted"
  );
});

test("Vendor booking views include safe customer and service details with pagination and status filters", async () => {
  await resetData();
  const customer = await register("Visible Customer", "customer");
  const vendor = await register("List Vendor", "vendor");
  const serviceId = await createApprovedService(vendor, "List Service");
  const first = await createBooking(
    customer.token,
    bookingInput(serviceId, { eventDate: futureDate(2) })
  );
  const second = await createBooking(
    customer.token,
    bookingInput(serviceId, { eventDate: futureDate(3) })
  );
  const secondId = await bookingIdFrom(second);
  assert.equal(
    (await apiRequest(`/vendor/bookings/${secondId}/accept`, {
      token: vendor.token,
      method: "PATCH",
    })).status,
    200
  );

  const customerPage = await apiRequest(
    "/customer/bookings?status=Pending&page=1&limit=1",
    { token: customer.token }
  );
  const customerPageData = await customerPage.json() as {
    data: {
      items: Array<{ status: string; service: { serviceName: string } }>;
      pagination: { total: number; limit: number };
    };
  };
  assert.equal(customerPageData.data.pagination.total, 1);
  assert.equal(customerPageData.data.pagination.limit, 1);
  assert.equal(customerPageData.data.items[0]?.status, "Pending");
  assert.equal(customerPageData.data.items[0]?.service.serviceName, "List Service");

  const vendorPage = await apiRequest(
    "/vendor/bookings?status=Accepted&page=1&limit=1",
    { token: vendor.token }
  );
  const vendorPageData = await vendorPage.json() as {
    data: {
      items: Array<{
        status: string;
        customer: { id: string; name: string; image: string | null };
        service: { serviceName: string };
      }>;
      pagination: { total: number };
    };
  };
  assert.equal(vendorPageData.data.pagination.total, 1);
  assert.equal(vendorPageData.data.items[0]?.status, "Accepted");
  assert.equal(vendorPageData.data.items[0]?.customer.id, customer.id);
  assert.equal(vendorPageData.data.items[0]?.customer.name, "Visible Customer");
  assert.equal(vendorPageData.data.items[0]?.service.serviceName, "List Service");
  assert.equal(
    "email" in (vendorPageData.data.items[0]?.customer ?? {}),
    false
  );

  assert.equal(
    (await apiRequest("/customer/bookings?limit=1000", {
      token: customer.token,
    })).status,
    400
  );
  assert.equal((await apiRequest("/vendor/bookings")).status, 401);
  assert.equal(
    (await apiRequest("/vendor/bookings", {
      token: customer.token,
    })).status,
    403
  );
  assert.equal(
    (await apiRequest("/customer/bookings", {
      token: vendor.token,
    })).status,
    403
  );
  assert.equal(
    (await apiRequest("/customer/bookings/not-an-id", {
      token: customer.token,
    })).status,
    400
  );
  assert.equal(
    (await apiRequest("/customer/bookings/000000000000000000000001", {
      token: customer.token,
    })).status,
    404
  );
  assert.equal((await apiRequest("/customer/bookings/not-an-id", {
    token: customer.token,
  })).status, 400);
});

test("Self-booking is rejected even when the owner identity has Customer authorization", async () => {
  await resetData();
  const owner = await register("Self Booking Owner", "vendor");
  const serviceId = await createApprovedService(owner, "Self Booking Service");
  const context = await auth.$context;
  await context.internalAdapter.updateUser(owner.id, { role: "customer" });
  try {
    assert.equal(
      (await createBooking(owner.token, bookingInput(serviceId))).status,
      403
    );
  } finally {
    await context.internalAdapter.updateUser(owner.id, { role: "vendor" });
  }
});
