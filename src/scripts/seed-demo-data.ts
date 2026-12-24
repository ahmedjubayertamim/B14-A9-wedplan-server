import "dotenv/config";
import { ObjectId, type Db } from "mongodb";
import mongoose from "mongoose";

import {
  closeAuthDatabase,
  connectAuthDatabase,
  getAuthDatabase,
} from "../config/auth-database.js";
import { env } from "../config/env.js";
import { createAuth } from "../lib/auth.js";
import { Booking } from "../models/booking.model.js";
import { Transaction } from "../modules/transactions/transaction.model.js";
import { Service } from "../models/service.model.js";
import { VendorServiceCounter } from "../models/vendor-service-counter.model.js";
import {
  DEMO_BOOKINGS,
  DEMO_CUSTOMERS,
  DEMO_SERVICES,
  DEMO_USERS,
  DEMO_VENDORS,
  demoActiveServiceCount,
  demoSeedObjectId,
  type DemoBooking,
  type DemoPasswordGroup,
  type DemoService,
  type DemoUser,
} from "./demo-seed-data.js";

const USER_COLLECTION = "user";
const ACCOUNT_COLLECTION = "account";
const SERVICE_COLLECTION = Service.collection.name;
const BOOKING_COLLECTION = Booking.collection.name;
const COUNTER_COLLECTION = VendorServiceCounter.collection.name;
const TRANSACTION_COLLECTION = Transaction.collection.name;

type UserDocument = {
  _id: ObjectId;
  email: string;
  name: string;
  role: string;
  businessName?: string;
  image?: string | null;
  isBlocked?: boolean;
  subscriptionPlan?: string;
  subscriptionExpiresAt?: Date | null;
};

type ServiceDocument = {
  _id: ObjectId;
  vendorId: string;
  serviceName: string;
  category: string;
  description: string;
  price: number;
  location: string;
  images: string[];
  status: string;
  isActive: boolean;
  deletedAt?: Date | null;
};

type BookingDocument = {
  _id: ObjectId;
  serviceId: ObjectId;
  vendorId: string;
  customerId: string;
  eventDate: Date;
  eventLocation: string;
  message: string;
  status: string;
};

type CounterDocument = {
  vendorId: string;
  activeServiceCount: number;
};

type SeedPlan = {
  userIds: Map<string, string>;
  missingUsers: DemoUser[];
  missingServices: DemoService[];
  missingBookings: DemoBooking[];
  missingCounters: DemoUser[];
  adminAccountsFound: number;
  conflicts: string[];
  snapshot: Record<string, number>;
  existingSeedRecords: {
    vendors: number;
    customers: number;
    services: number;
    bookings: number;
    vendorServiceCounters: number;
  };
  indexesReady: boolean;
};

type DemoPasswords = Record<DemoPasswordGroup, string>;

const serviceObjectId = (service: DemoService): ObjectId =>
  new ObjectId(demoSeedObjectId("service", service.key));

const bookingObjectId = (booking: DemoBooking): ObjectId =>
  new ObjectId(demoSeedObjectId("booking", booking.key));

const dateIsUtcMidnight = (date: Date): boolean =>
  date instanceof Date &&
  Number.isFinite(date.getTime()) &&
  date.getUTCHours() === 0 &&
  date.getUTCMinutes() === 0 &&
  date.getUTCSeconds() === 0 &&
  date.getUTCMilliseconds() === 0;

const dateAtUtcOffset = (daysFromNow: number): Date => {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + daysFromNow);
  return date;
};

const daysAgoDate = (daysAgo: number): Date =>
  new Date(Date.now() - daysAgo * 24 * 60 * 60 * 1000);

const sameStrings = (left: readonly string[], right: readonly string[]): boolean =>
  left.length === right.length &&
  left.every((value, index) => value === right[index]);

const readField = (record: object, field: string): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

const hasExpectedUserProfile = (
  document: UserDocument,
  expected: DemoUser
): boolean => {
  const imageMatches = (document.image ?? "") === expected.image;
  const subscriptionMatches =
    (document.subscriptionPlan ?? "free") ===
    (expected.subscriptionPlan ?? "free");
  const premiumActive =
    expected.subscriptionPlan !== "premium" ||
    (document.subscriptionExpiresAt instanceof Date &&
      document.subscriptionExpiresAt.getTime() > Date.now());

  return (
    document.name === expected.name &&
    document.role === expected.role &&
    (document.businessName ?? "") === (expected.businessName ?? "") &&
    imageMatches &&
    document.isBlocked === false &&
    subscriptionMatches &&
    premiumActive
  );
};

const readIndexes = async (
  db: Db,
  names: Set<string>,
  collectionName: string
) => {
  if (!names.has(collectionName)) {
    return [];
  }
  return db.collection(collectionName).listIndexes().toArray();
};

export const inspectSeedPlan = async (db: Db): Promise<SeedPlan> => {
  const names = new Set(
    (await db.listCollections({}, { nameOnly: true }).toArray()).map(
      ({ name }) => name
    )
  );
  const count = async (collectionName: string): Promise<number> =>
    names.has(collectionName)
      ? db.collection(collectionName).estimatedDocumentCount()
      : 0;

  const [users, accounts, services, bookings, counters, transactions] =
    await Promise.all([
      count(USER_COLLECTION),
      count(ACCOUNT_COLLECTION),
      count(SERVICE_COLLECTION),
      count(BOOKING_COLLECTION),
      count(COUNTER_COLLECTION),
      count(TRANSACTION_COLLECTION),
    ]);

  const expectedEmails = DEMO_USERS.map((user) => user.email);
  const existingUsers = names.has(USER_COLLECTION)
    ? await db
        .collection<UserDocument>(USER_COLLECTION)
        .find({ email: { $in: expectedEmails } })
        .toArray()
    : [];
  const usersByEmail = new Map(
    existingUsers.map((user) => [user.email, user])
  );
  const credentialAccounts =
    existingUsers.length > 0 && names.has(ACCOUNT_COLLECTION)
      ? await db
          .collection<{ userId: ObjectId }>(ACCOUNT_COLLECTION)
          .find({
            userId: { $in: existingUsers.map((user) => user._id) },
            providerId: "credential",
          })
          .project({ userId: 1 })
          .toArray()
      : [];
  const credentialUserIds = new Set(
    credentialAccounts.map(({ userId }) => userId.toHexString())
  );

  const conflicts: string[] = [];
  const userIds = new Map<string, string>();
  const missingUsers: DemoUser[] = [];

  for (const expected of DEMO_USERS) {
    const existing = usersByEmail.get(expected.email);
    if (!existing) {
      missingUsers.push(expected);
      continue;
    }

    if (!hasExpectedUserProfile(existing, expected)) {
      conflicts.push("A reserved demo email belongs to a different account.");
      continue;
    }
    if (!credentialUserIds.has(existing._id.toHexString())) {
      conflicts.push("A reserved demo account has no password credential.");
      continue;
    }
    userIds.set(expected.key, existing._id.toHexString());
  }

  const serviceIds = DEMO_SERVICES.map(serviceObjectId);
  const existingServices = names.has(SERVICE_COLLECTION)
    ? await db
        .collection<ServiceDocument>(SERVICE_COLLECTION)
        .find({ _id: { $in: serviceIds } })
        .toArray()
    : [];
  const servicesById = new Map(
    existingServices.map((service) => [service._id.toHexString(), service])
  );
  const missingServices: DemoService[] = [];

  for (const expected of DEMO_SERVICES) {
    const existing = servicesById.get(
      demoSeedObjectId("service", expected.key)
    );
    if (!existing) {
      missingServices.push(expected);
      continue;
    }

    const expectedVendorId = userIds.get(expected.vendorKey);
    if (
      !expectedVendorId ||
      existing.vendorId !== expectedVendorId ||
      existing.serviceName !== expected.serviceName ||
      existing.category !== expected.category ||
      existing.description !== expected.description ||
      existing.price !== expected.price ||
      existing.location !== expected.location ||
      !sameStrings(existing.images, expected.images) ||
      existing.status !== expected.status ||
      existing.isActive !== expected.isActive ||
      existing.deletedAt != null
    ) {
      conflicts.push("A deterministic demo service ID has different data.");
    }
  }

  const demoVendorIds = DEMO_VENDORS.map((vendor) =>
    userIds.get(vendor.key)
  ).filter((id): id is string => Boolean(id));
  const expectedServiceIds = new Set(
    DEMO_SERVICES.map((service) => demoSeedObjectId("service", service.key))
  );

  if (demoVendorIds.length > 0 && names.has(SERVICE_COLLECTION)) {
    const ownedServices = await db
      .collection<{ _id: ObjectId }>(SERVICE_COLLECTION)
      .find({ vendorId: { $in: demoVendorIds } })
      .project({ _id: 1 })
      .toArray();
    if (
      ownedServices.some(
        ({ _id }) => !expectedServiceIds.has(_id.toHexString())
      )
    ) {
      conflicts.push("A demo vendor already has an unmarked service.");
    }
  }

  const existingCounters =
    demoVendorIds.length > 0 && names.has(COUNTER_COLLECTION)
      ? await db
          .collection<CounterDocument>(COUNTER_COLLECTION)
          .find({ vendorId: { $in: demoVendorIds } })
          .toArray()
      : [];
  if (
    existingCounters.some(
      (counter) =>
        counter.activeServiceCount !==
        demoActiveServiceCount(
          DEMO_VENDORS.find((v) => userIds.get(v.key) === counter.vendorId)
            ?.key ?? ""
        )
    )
  ) {
    conflicts.push("A demo vendor service counter is inconsistent.");
  }
  if (existingCounters.length > demoVendorIds.length) {
    conflicts.push("Duplicate demo vendor service counters were found.");
  }

  const bookingIds = DEMO_BOOKINGS.map(bookingObjectId);
  const existingBookings = names.has(BOOKING_COLLECTION)
    ? await db
        .collection<BookingDocument>(BOOKING_COLLECTION)
        .find({ _id: { $in: bookingIds } })
        .toArray()
    : [];
  const bookingsById = new Map(
    existingBookings.map((booking) => [booking._id.toHexString(), booking])
  );
  const missingBookings: DemoBooking[] = [];

  for (const expected of DEMO_BOOKINGS) {
    const existing = bookingsById.get(
      demoSeedObjectId("booking", expected.key)
    );
    if (!existing) {
      missingBookings.push(expected);
      continue;
    }

    const expectedServiceId = demoSeedObjectId(
      "service",
      expected.serviceKey
    );
    const expectedCustomerId = userIds.get(expected.customerKey);
    const expectedService = DEMO_SERVICES.find(
      (service) => service.key === expected.serviceKey
    );
    const expectedVendorId = expectedService
      ? userIds.get(expectedService.vendorKey)
      : undefined;

    if (
      !expectedCustomerId ||
      !expectedVendorId ||
      existing.serviceId.toHexString() !== expectedServiceId ||
      existing.customerId !== expectedCustomerId ||
      existing.vendorId !== expectedVendorId ||
      !dateIsUtcMidnight(existing.eventDate) ||
      existing.eventLocation !== expected.eventLocation ||
      existing.message !== expected.message ||
      existing.status !== expected.status
    ) {
      conflicts.push("A deterministic demo booking ID has different data.");
    }
  }

  const demoCustomerIds = DEMO_CUSTOMERS.map((customer) =>
    userIds.get(customer.key)
  ).filter((id): id is string => Boolean(id));
  const expectedBookingIds = new Set(
    DEMO_BOOKINGS.map((booking) => demoSeedObjectId("booking", booking.key))
  );
  const ownerIds = [...demoVendorIds, ...demoCustomerIds];

  if (ownerIds.length > 0 && names.has(BOOKING_COLLECTION)) {
    const ownedBookings = await db
      .collection<{ _id: ObjectId }>(BOOKING_COLLECTION)
      .find({
        $or: [
          { vendorId: { $in: demoVendorIds } },
          { customerId: { $in: demoCustomerIds } },
        ],
      })
      .project({ _id: 1 })
      .toArray();
    if (
      ownedBookings.some(
        ({ _id }) => !expectedBookingIds.has(_id.toHexString())
      )
    ) {
      conflicts.push("A demo account already has an unmarked booking.");
    }
  }

  const [bookingIndexes, counterIndexes, adminAccountsFound] = await Promise.all([
    readIndexes(db, names, BOOKING_COLLECTION),
    readIndexes(db, names, COUNTER_COLLECTION),
    names.has(USER_COLLECTION)
      ? db.collection(USER_COLLECTION).countDocuments({ role: "admin" })
      : 0,
  ]);
  const indexesReady =
    bookingIndexes.some(
      (index) =>
        index.name === "active_customer_service_event_unique" &&
        index.unique === true
    ) &&
    counterIndexes.some(
      (index) => index.name === "vendorId_1" && index.unique === true
    );

  const missingCounters = DEMO_VENDORS.filter((vendor) => {
    const vendorId = userIds.get(vendor.key);
    return (
      !vendorId ||
      !existingCounters.some(
        (counter) => counter.vendorId === vendorId
      )
    );
  });

  return {
    userIds,
    missingUsers,
    missingServices,
    missingBookings,
    missingCounters,
    conflicts,
    snapshot: {
      users,
      accounts,
      services,
      bookings,
      vendorServiceCounters: counters,
      transactions,
    },
    existingSeedRecords: {
      vendors: DEMO_VENDORS.filter((user) => userIds.has(user.key)).length,
      customers: DEMO_CUSTOMERS.filter((user) => userIds.has(user.key)).length,
      services: DEMO_SERVICES.length - missingServices.length,
      bookings: DEMO_BOOKINGS.length - missingBookings.length,
      vendorServiceCounters: DEMO_VENDORS.length - missingCounters.length,
    },
    adminAccountsFound,
    indexesReady,
  };
};

export const summarize = (plan: SeedPlan, mode: "dry-run" | "apply") => ({
  mode,
  target: {
    runtimeEnvironment: env.NODE_ENV,
    databaseName: env.MONGODB_DB_NAME,
  },
  currentCollectionCounts: plan.snapshot,
  existingSeedRecords: plan.existingSeedRecords,
  proposedInserts: {
    admins: 0,
    vendors: plan.missingUsers.filter((user) => user.role === "vendor").length,
    customers: plan.missingUsers.filter((user) => user.role === "customer")
      .length,
    services: plan.missingServices.length,
    bookings: plan.missingBookings.length,
    vendorServiceCounters: plan.missingCounters.length,
    stripePayments: 0,
  },
  proposedServiceMix: {
    approvedActive: plan.missingServices.filter(
      (service) => service.status === "Approved" && service.isActive
    ).length,
    approvedInactive: plan.missingServices.filter(
      (service) => service.status === "Approved" && !service.isActive
    ).length,
    pending: plan.missingServices.filter(
      (service) => service.status === "Pending"
    ).length,
    rejected: plan.missingServices.filter(
      (service) => service.status === "Rejected"
    ).length,
  },
  adminAccountsFound: plan.adminAccountsFound,
  transactions: {
    existing: plan.snapshot.transactions,
    succeededStripePaymentsCreated: 0,
    modified: false,
  },
  applyPreflight: {
    conflicts: plan.conflicts.length,
    bookingAndCounterIndexesReady: plan.indexesReady,
  },
});

const ensureWriteApproval = (): void => {
  if (process.env.DEMO_SEED_WRITE_APPROVED !== "YES") {
    throw new Error(
      "Apply requires DEMO_SEED_WRITE_APPROVED=YES after the target and counts are approved."
    );
  }
  if (
    process.env.DEMO_SEED_EXPECTED_DATABASE !== env.MONGODB_DB_NAME
  ) {
    throw new Error(
      "Apply requires DEMO_SEED_EXPECTED_DATABASE to exactly match MONGODB_DB_NAME."
    );
  }
  if (
    env.NODE_ENV === "production" &&
    process.env.DEMO_SEED_ALLOW_PRODUCTION_WRITES !== "YES"
  ) {
    throw new Error(
      "Production apply also requires DEMO_SEED_ALLOW_PRODUCTION_WRITES=YES."
    );
  }
};

const resolveDemoPasswords = (): DemoPasswords => {
  const groups: DemoPasswordGroup[] = ["vendor", "customer"];
  const envNames: Record<DemoPasswordGroup, string> = {
    vendor: "DEMO_VENDOR_PASSWORD",
    customer: "DEMO_CUSTOMER_PASSWORD",
  };
  const passwords = {} as DemoPasswords;

  for (const group of groups) {
    const value = process.env[envNames[group]];
    if (
      !value ||
      value.length < 8 ||
      value.length > 128 ||
      !/[a-z]/.test(value) ||
      !/[A-Z]/.test(value)
    ) {
      throw new Error(
        `Set ${envNames[group]} to a password meeting the existing Better Auth rules.`
      );
    }
    passwords[group] = value;
  }

  return passwords;
};

const assertAuthUserMatches = (
  userRecord: { user: object; accounts: Array<{ providerId: string }> },
  expected: DemoUser
): string => {
  const user = userRecord.user;
  const role = readField(user, "role");
  const isBlocked = readField(user, "isBlocked");
  const subscriptionPlan = readField(user, "subscriptionPlan");
  const id = readField(user, "id");
  const hasCredential = userRecord.accounts.some(
    (account) => account.providerId === "credential"
  );

  if (
    role !== expected.role ||
    isBlocked !== false ||
    subscriptionPlan !== (expected.subscriptionPlan ?? "free") ||
    !hasCredential ||
    typeof id !== "string"
  ) {
    throw new Error(
      "A reserved demo account does not match the expected role and credential state."
    );
  }
  return id;
};

const ensureDemoAccounts = async (passwords: DemoPasswords): Promise<{
  userIds: Map<string, string>;
}> => {
  const auth = createAuth();
  const { internalAdapter } = await auth.$context;
  const userIds = new Map<string, string>();

  for (const expected of DEMO_USERS) {
    const demoPassword = passwords[expected.passwordGroup];
    const existing = await internalAdapter.findUserByEmail(expected.email, {
      includeAccounts: true,
    });
    const createdBySeed = !existing;

    if (!existing) {
      const signup = await auth.api.signUpEmail({
        body: {
          name: expected.name,
          email: expected.email,
          password: demoPassword,
          role: expected.role,
          ...(expected.businessName
            ? { businessName: expected.businessName }
            : {}),
        },
        headers: new Headers({ origin: env.CLIENT_URL }),
      });
      if (!signup.user.id) {
        throw new Error("Better Auth did not return an ID for a demo account.");
      }
    }

    const current = await internalAdapter.findUserByEmail(expected.email, {
      includeAccounts: true,
    });
    if (!current) {
      throw new Error("A demo account could not be read after registration.");
    }

    if (createdBySeed) {
      const updates: Record<string, unknown> = { image: expected.image };
      if (expected.subscriptionPlan === "premium") {
        // Demo subscription state for dashboard testing only. This is NOT
        // activated through a transaction or a fabricated Stripe webhook.
        updates.subscriptionPlan = "premium";
        updates.subscriptionExpiresAt = dateAtUtcOffset(
          expected.subscriptionExpiresInDays ?? 90
        );
      }
      if (Object.keys(updates).length > 0) {
        await internalAdapter.updateUser(current.user.id, updates);
      }
    }

    const updated = await internalAdapter.findUserByEmail(expected.email, {
      includeAccounts: true,
    });
    if (!updated) {
      throw new Error("A demo account could not be read after profile setup.");
    }
    userIds.set(expected.key, assertAuthUserMatches(updated, expected));
  }

  return { userIds };
};

export const applySeed = async (
  db: Db,
  initialPlan: SeedPlan
): Promise<void> => {
  ensureWriteApproval();
  const passwords = resolveDemoPasswords();

  if (initialPlan.conflicts.length > 0) {
    throw new Error(
      "Preflight found conflicting demo records; no writes were started."
    );
  }
  if (!initialPlan.indexesReady) {
    throw new Error(
      "Required booking, counter, and transaction unique indexes are missing; no writes were started."
    );
  }

  await mongoose.connect(env.MONGODB_URI, {
    dbName: env.MONGODB_DB_NAME,
    serverSelectionTimeoutMS: 10000,
  });

  await Promise.all([
    Service.init(),
    Booking.init(),
    VendorServiceCounter.init(),
  ]);

  const { userIds } = await ensureDemoAccounts(passwords);

  const plan = await inspectSeedPlan(db);
  if (plan.conflicts.length > 0) {
    throw new Error(
      "Post-registration preflight found conflicting records; catalog writes were not started."
    );
  }

  const serviceDocuments = plan.missingServices.map((service, index) => {
    const vendorId = userIds.get(service.vendorKey);
    if (!vendorId) {
      throw new Error("A demo service has no corresponding vendor account.");
    }
    return {
      _id: demoSeedObjectId("service", service.key),
      vendorId,
      providerType: "vendor",
      createdBy: vendorId,
      serviceName: service.serviceName,
      category: service.category,
      description: service.description,
      price: service.price,
      location: service.location,
      images: [...service.images],
      status: service.status,
      isActive: service.isActive,
      deletedAt: null,
      createdAt: daysAgoDate(120 - index * 3),
      updatedAt: daysAgoDate(120 - index * 3),
    };
  });

  const counterDocuments = plan.missingCounters.map((vendor) => {
    const vendorId = userIds.get(vendor.key);
    if (!vendorId) {
      throw new Error("A demo vendor has no corresponding account.");
    }
    return {
      vendorId,
      activeServiceCount: demoActiveServiceCount(vendor.key),
    };
  });

  const bookingDocuments = plan.missingBookings.map((booking, index) => {
    const customerId = userIds.get(booking.customerKey);
    const service = DEMO_SERVICES.find(
      (candidate) => candidate.key === booking.serviceKey
    );
    const vendorId = service ? userIds.get(service.vendorKey) : undefined;
    if (!customerId || !service || !vendorId) {
      throw new Error(
        "A demo booking has an incomplete account or service reference."
      );
    }
    return {
      _id: demoSeedObjectId("booking", booking.key),
      serviceId: demoSeedObjectId("service", service.key),
      vendorId,
      customerId,
      eventDate: dateAtUtcOffset(booking.daysFromNow),
      eventLocation: booking.eventLocation,
      message: booking.message,
      status: booking.status,
      createdAt: daysAgoDate(30 - index),
      updatedAt: daysAgoDate(30 - index),
    };
  });

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      if (serviceDocuments.length > 0) {
        await Service.insertMany(serviceDocuments, {
          ordered: true,
          session,
          timestamps: false,
        });
      }
      if (counterDocuments.length > 0) {
        await VendorServiceCounter.insertMany(counterDocuments, {
          ordered: true,
          session,
        });
      }
      if (bookingDocuments.length > 0) {
        await Booking.insertMany(bookingDocuments, {
          ordered: true,
          session,
          timestamps: false,
        });
      }
    });
  } finally {
    await session.endSession();
  }

  const completedPlan = await inspectSeedPlan(db);
  console.log(JSON.stringify(summarize(completedPlan, "apply"), null, 2));
};

const printUsage = (): void => {
  console.log(
    "Usage: npm run seed -- [--dry-run | --apply]\n" +
      "Dry-run is the default and performs read-only inspection. Apply requires explicit database and write-approval environment variables as well as demo password variables."
  );
};

export const run = async (argv: string[] = process.argv.slice(2)): Promise<void> => {
  if (argv.includes("--help")) {
    printUsage();
    return;
  }
  if (argv.some((arg) => arg !== "--dry-run" && arg !== "--apply")) {
    throw new Error("Unsupported option. Use --dry-run, --apply, or --help.");
  }
  if (argv.includes("--dry-run") && argv.includes("--apply")) {
    throw new Error("Choose either --dry-run or --apply, not both.");
  }

  const mode = argv.includes("--apply") ? "apply" : "dry-run";
  await connectAuthDatabase();

  try {
    const db = getAuthDatabase();
    const plan = await inspectSeedPlan(db);
    console.log(JSON.stringify(summarize(plan, mode), null, 2));

    if (mode === "dry-run") {
      console.log("Dry-run complete. No database writes were performed.");
      return;
    }

    await applySeed(db, plan);
  } finally {
    await mongoose.disconnect();
    await closeAuthDatabase();
  }
};

const isDirectExecution = (): boolean =>
  typeof process.argv[1] === "string" &&
  /seed-demo-data\.(ts|js)$/.test(process.argv[1]);

if (isDirectExecution()) {
  void run().catch((error: unknown) => {
    const name = error instanceof Error ? error.name : "UnknownError";
    const message =
      error instanceof Error
        ? error.message.replace(
            /mongodb(?:\+srv)?:\/\/[^\s]+/gi,
            "[redacted connection string]"
          )
        : "Unexpected seeding error.";
    console.error(`Demo seed failed (${name}): ${message}`);
    process.exitCode = 1;
  });
}
