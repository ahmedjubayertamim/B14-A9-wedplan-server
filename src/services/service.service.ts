import mongoose, {
  type ClientSession,
  type HydratedDocument,
} from "mongoose";
import type { createAuth } from "../lib/auth.js";
import { Service } from "../models/service.model.js";
import { VendorServiceCounter } from "../models/vendor-service-counter.model.js";
import type { AuthenticatedUser, SubscriptionPlan } from "../types/auth.js";
import type {
  ServiceCategory,
  ServiceEntity,
  ServiceStatus,
} from "../types/service.js";
import { isResourceOwner } from "../utils/resource-ownership.js";
import { HttpError } from "../utils/http-error.js";
import type {
  AdminServiceQuery,
  CreateAdminServiceInput,
  CreateServiceInput,
  PublicServiceQuery,
  UpdateServiceInput,
  VendorServiceQuery,
} from "../validators/service.validator.js";

type Auth = ReturnType<typeof createAuth>;
type ServiceDocument = HydratedDocument<ServiceEntity>;
type ServiceQueryFilter = {
  vendorId?: string;
  serviceName?: { $regex: string; $options: "i" };
  category?: ServiceCategory;
  location?: { $regex: string; $options: "i" };
  status?: ServiceStatus;
  isActive?: boolean;
  deletedAt?: Date | null;
};

const FREE_ACTIVE_SERVICE_LIMIT = 3;

const isEligible = (service: Pick<ServiceEntity, "status" | "isActive">) =>
  service.status === "Approved" && service.isActive;

const readField = (record: object, field: string): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000;

const isValidPremium = (
  plan: SubscriptionPlan,
  expiresAt: Date | null
): boolean =>
  plan === "premium" &&
  expiresAt instanceof Date &&
  expiresAt.getTime() > Date.now();

const ensureCounterExists = async (vendorId: string): Promise<void> => {
  if (await VendorServiceCounter.exists({ vendorId })) {
    return;
  }
  const activeServiceCount = await Service.countDocuments({
    vendorId,
    status: "Approved",
    isActive: true,
    deletedAt: null,
  }).exec();
  try {
    await VendorServiceCounter.updateOne(
      { vendorId },
      { $setOnInsert: { activeServiceCount } },
      { upsert: true }
    );
  } catch (error) {
    if (!isDuplicateKeyError(error)) {
      throw error;
    }
  }
};

const adjustActiveCount = async (
  vendorId: string,
  delta: 1 | -1,
  plan: SubscriptionPlan,
  expiresAt: Date | null,
  session: ClientSession
): Promise<void> => {
  const filter: {
    vendorId: string;
    activeServiceCount?: { $lt: number } | { $gt: number };
  } = { vendorId };

  if (delta === 1 && !isValidPremium(plan, expiresAt)) {
    filter.activeServiceCount = { $lt: FREE_ACTIVE_SERVICE_LIMIT };
  } else if (delta === -1) {
    filter.activeServiceCount = { $gt: 0 };
  }

  const counter = await VendorServiceCounter.findOneAndUpdate(
    filter,
    { $inc: { activeServiceCount: delta } },
    { returnDocument: "after", session }
  );

  if (counter) {
    return;
  }

  if (delta === 1) {
    throw new HttpError(
      409,
      "ACTIVE_SERVICE_LIMIT_REACHED",
      "This vendor has reached the active service limit for the Free plan."
    );
  }

  throw new Error(`Active service counter is inconsistent for vendor ${vendorId}.`);
};

const withTransaction = async <T extends object>(
  operation: (session: ClientSession) => Promise<T>
): Promise<T> => {
  const session = await mongoose.startSession();

  try {
    const result = await session.withTransaction(() => operation(session));
    if (result === undefined) {
      throw new Error("The service transaction completed without a result.");
    }
    return result;
  } finally {
    await session.endSession();
  }
};

const getLiveVendorPlan = async (
  auth: Auth,
  vendorId: string
): Promise<{ plan: SubscriptionPlan; expiresAt: Date | null }> => {
  const { internalAdapter } = await auth.$context;
  const user = await internalAdapter.findUserById(vendorId);

  if (!user || readField(user, "role") !== "vendor") {
    throw new HttpError(
      409,
      "VENDOR_UNAVAILABLE",
      "The service owner is not an available Vendor account."
    );
  }

  if (readField(user, "isBlocked") === true) {
    throw new HttpError(
      409,
      "VENDOR_UNAVAILABLE",
      "The blocked Vendor cannot publish services."
    );
  }

  const plan = readField(user, "subscriptionPlan");
  const expiration = readField(user, "subscriptionExpiresAt");

  return {
    plan: plan === "premium" ? "premium" : "free",
    expiresAt: expiration instanceof Date ? expiration : null,
  };
};

const escapedRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const searchFilter = (
  search?: string,
  location?: string
): Pick<ServiceQueryFilter, "serviceName" | "location"> => {
  const filter: Pick<ServiceQueryFilter, "serviceName" | "location"> = {};

  if (search) {
    filter.serviceName = { $regex: escapedRegex(search), $options: "i" };
  }

  if (location) {
    filter.location = { $regex: escapedRegex(location), $options: "i" };
  }

  return filter;
};

const publicSort = (
  sort: PublicServiceQuery["sort"]
): Record<string, 1 | -1> => {
  if (sort === "price_asc") {
    return { isFeatured: -1, price: 1, _id: 1 };
  }
  if (sort === "price_desc") {
    return { isFeatured: -1, price: -1, _id: 1 };
  }
  return { isFeatured: -1, createdAt: -1, _id: -1 };
};

const paginatedResult = <T>(
  items: T[],
  total: number,
  page: number,
  limit: number
) => ({
  items,
  pagination: {
    page,
    limit,
    total,
    pages: Math.ceil(total / limit),
  },
});

export const listPublicServices = async (
  auth: Auth,
  query: PublicServiceQuery
) => {
  const filter: ServiceQueryFilter = {
    status: "Approved",
    isActive: true,
    deletedAt: null,
    ...searchFilter(query.search, query.location),
  };
  if (query.category) {
    filter.category = query.category;
  }

  const [services, total] = await Promise.all([
    Service.find(filter)
      .sort(publicSort(query.sort))
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean()
      .exec(),
    Service.countDocuments(filter).exec(),
  ]);

  return paginatedResult(
    await attachProviderInfo(auth, services),
    total,
    query.page,
    query.limit
  );
};

export const listFeaturedServices = async (auth: Auth) => {
  const services = await Service.find({
    status: "Approved",
    isActive: true,
    deletedAt: null,
  })
    .sort({ createdAt: -1, _id: -1 })
    .limit(6)
    .lean()
    .exec();
  return attachProviderInfo(auth, services);
};

const getSafeVendorInfo = async (
  auth: Auth,
  vendorId: string,
  providerType: "vendor" | "platform" = "vendor"
) => {
  if (providerType === "platform") {
    return {
      id: vendorId,
      name: "WedPlan",
      image: null,
      businessName: "WedPlan",
      role: "admin" as const,
      providerType,
    };
  }

  const { internalAdapter } = await auth.$context;
  const user = await internalAdapter.findUserById(vendorId);
  if (
    !user ||
    readField(user, "role") !== "vendor" ||
    readField(user, "isBlocked") === true
  ) {
    return null;
  }
  const name = readField(user, "name");
  const image = readField(user, "image");
  const businessName = readField(user, "businessName");
  return {
    id: vendorId,
    name: typeof name === "string" ? name : "",
    image: typeof image === "string" ? image : null,
    businessName: typeof businessName === "string" ? businessName : null,
    role: "vendor" as const,
    providerType,
  };
};

const attachProviderInfo = async <T extends ServiceEntity>(
  auth: Auth,
  services: T[]
) => {
  const ownerIds = [...new Set(services.map((service) => service.vendorId))];
  const providers = await Promise.all(
    ownerIds.map(async (ownerId) => {
      const service = services.find((candidate) => candidate.vendorId === ownerId);
      return [
        ownerId,
        await getSafeVendorInfo(
          auth,
          ownerId,
          service?.providerType === "platform" ? "platform" : "vendor"
        ),
      ] as const;
    })
  );
  const providerByOwnerId = new Map(providers);
  return services.map((service) => ({
    ...service,
    vendor: providerByOwnerId.get(service.vendorId) ?? null,
  }));
};

export const getServiceDetails = async (
  auth: Auth,
  id: string,
  user: AuthenticatedUser | null
) => {
  const service = await Service.findOne({ _id: id, deletedAt: null }).exec();

  if (!service) {
    throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
  }

  const isPublic = service.status === "Approved" && service.isActive && !service.deletedAt;
  const canView = isPublic || (user && (user.role === "admin" || isResourceOwner(service.vendorId, user)));
  if (!canView) {
    throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
  }

  const vendor = await getSafeVendorInfo(
    auth,
    service.vendorId,
    service.providerType === "platform" ? "platform" : "vendor"
  );
  return { ...service.toObject(), vendor };
};

export const listVendorServices = async (
  vendorId: string,
  query: VendorServiceQuery
) => {
  const filter = { vendorId, deletedAt: null };
  const [services, total] = await Promise.all([
    Service.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean()
      .exec(),
    Service.countDocuments(filter).exec(),
  ]);

  return paginatedResult(services, total, query.page, query.limit);
};

export const createVendorService = (
  vendorId: string,
  input: CreateServiceInput
) =>
  Service.create({
    ...input,
    shortDescription: input.shortDescription ?? "",
    isFeatured: input.isFeatured === true,
    vendorId,
    providerType: "vendor",
    createdBy: vendorId,
    status: "Pending",
    isActive: true,
    deletedAt: null,
  } as any);

export const createAdminService = async (
  auth: Auth,
  admin: AuthenticatedUser,
  input: CreateAdminServiceInput
) => {
  const { vendorId: assignedVendorId, isActive, ...fields } = input;
  const resolvedIsActive = isActive ?? true;
  const payloadBase = {
    ...fields,
    shortDescription: fields.shortDescription ?? "",
    isFeatured: fields.isFeatured === true,
  };

  if (!assignedVendorId) {
    return Service.create({
      ...payloadBase,
      vendorId: admin.id,
      providerType: "platform",
      createdBy: admin.id,
      status: "Approved",
      isActive: resolvedIsActive,
      deletedAt: null,
    } as any);
  }

  const plan = await getLiveVendorPlan(auth, assignedVendorId);
  await ensureCounterExists(assignedVendorId);
  return withTransaction(async (session) => {
    if (resolvedIsActive) {
      await adjustActiveCount(
        assignedVendorId,
        1,
        plan.plan,
        plan.expiresAt,
        session
      );
    }
    const [service] = await Service.create(
      [
        {
          ...payloadBase,
          vendorId: assignedVendorId,
          providerType: "vendor",
          createdBy: admin.id,
          status: "Approved",
          isActive: resolvedIsActive,
          deletedAt: null,
        } as any,
      ],
      { session }
    );
    if (!service) {
      throw new Error("Admin service creation returned no service.");
    }
    return service;
  });
};
export const updateAdminService = async (
  id: string,
  input: UpdateServiceInput
) => {
  const service = await Service.findOne({ _id: id, deletedAt: null }).exec();
  if (!service) {
    throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
  }
  service.set(input);
  return service.save();
};

const findOwnedService = async (
  id: string,
  user: AuthenticatedUser
): Promise<ServiceDocument> => {
  const service = await Service.findOne({ _id: id, deletedAt: null }).exec();

  if (!service) {
    throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
  }

  if (!isResourceOwner(service.vendorId, user)) {
    throw new HttpError(403, "FORBIDDEN", "You do not own this service.");
  }

  return service;
};

export const updateVendorService = async (
  id: string,
  user: AuthenticatedUser,
  input: UpdateServiceInput
) => {
  const service = await findOwnedService(id, user);
  const materialFields = Object.keys(input) as (keyof UpdateServiceInput)[];
  const hasMaterialChange = materialFields.some((field) => {
    const currentValue = service.get(field);
    const nextValue = input[field];
    return Array.isArray(currentValue) && Array.isArray(nextValue)
      ? currentValue.length !== nextValue.length ||
        currentValue.some((value, index) => value !== nextValue[index])
      : currentValue !== nextValue;
  });

  if (!hasMaterialChange) {
    return service;
  }

  const wasEligible = isEligible(service);
  const needsCounter = wasEligible;
  if (needsCounter) {
    await ensureCounterExists(service.vendorId);
  }

  return withTransaction(async (session) => {
    const current = await Service.findOne({
      _id: id,
      vendorId: user.id,
      deletedAt: null,
    }).session(session).exec();
    if (!current) {
      throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
    }

    const eligibleBefore = isEligible(current);
    current.set(input);
    current.status = "Pending";

    if (eligibleBefore) {
      await adjustActiveCount(
        current.vendorId,
        -1,
        user.subscriptionPlan,
        user.subscriptionExpiresAt,
        session
      );
    }

    return current.save({ session });
  });
};

export const setVendorServiceAvailability = async (
  id: string,
  user: AuthenticatedUser,
  isActive: boolean
) => {
  const service = await findOwnedService(id, user);
  if (service.isActive === isActive) {
    return service;
  }

  if (isActive) {
    await ensureCounterExists(service.vendorId);
  }

  return withTransaction(async (session) => {
    const current = await Service.findOne({
      _id: id,
      vendorId: user.id,
      deletedAt: null,
    }).session(session).exec();
    if (!current) {
      throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
    }

    const eligibleBefore = isEligible(current);
    current.isActive = isActive;
    const eligibleAfter = isEligible(current);

    if (!eligibleBefore && eligibleAfter) {
      await adjustActiveCount(
        current.vendorId,
        1,
        user.subscriptionPlan,
        user.subscriptionExpiresAt,
        session
      );
    } else if (eligibleBefore && !eligibleAfter) {
      await adjustActiveCount(
        current.vendorId,
        -1,
        user.subscriptionPlan,
        user.subscriptionExpiresAt,
        session
      );
    }

    return current.save({ session });
  });
};

export const softDeleteVendorService = async (
  id: string,
  user: AuthenticatedUser
) => {
  const service = await findOwnedService(id, user);
  if (isEligible(service)) {
    await ensureCounterExists(service.vendorId);
  }

  return withTransaction(async (session) => {
    const current = await Service.findOne({
      _id: id,
      vendorId: user.id,
      deletedAt: null,
    }).session(session).exec();
    if (!current) {
      throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
    }

    if (isEligible(current)) {
      await adjustActiveCount(
        current.vendorId,
        -1,
        user.subscriptionPlan,
        user.subscriptionExpiresAt,
        session
      );
    }
    current.isActive = false;
    current.deletedAt = new Date();
    return current.save({ session });
  });
};

export const listAdminServices = async (
  auth: Auth,
  query: AdminServiceQuery
) => {
  const filter: ServiceQueryFilter = {
    deletedAt: null,
    ...searchFilter(query.search, query.location),
  };
  if (query.category) {
    filter.category = query.category;
  }
  if (query.status) {
    filter.status = query.status;
  }
  if (query.isActive !== undefined) {
    filter.isActive = query.isActive;
  }

  const [services, total] = await Promise.all([
    Service.find(filter)
      .sort(publicSort(query.sort))
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean()
      .exec(),
    Service.countDocuments(filter).exec(),
  ]);

  return paginatedResult(
    await attachProviderInfo(auth, services),
    total,
    query.page,
    query.limit
  );
};

export const setAdminServiceStatus = async (
  auth: Auth,
  id: string,
  status: Extract<ServiceStatus, "Approved" | "Rejected">
) => {
  if (status === "Approved") {
    const existing = await Service.findOne({ _id: id, deletedAt: null }).exec();
    if (!existing) {
      throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
    }
    if (
      existing.providerType !== "platform" &&
      existing.status !== "Approved" &&
      existing.isActive
    ) {
      await ensureCounterExists(existing.vendorId);
    }
  }

  return withTransaction(async (session) => {
    const service = await Service.findOne({ _id: id, deletedAt: null })
      .session(session)
      .exec();
    if (!service) {
      throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
    }

    const eligibleBefore = isEligible(service);
    if (service.providerType === "platform") {
      service.status = status;
      return service.save({ session });
    }

    if (status === "Approved" && service.isActive) {
      const vendorPlan = await getLiveVendorPlan(auth, service.vendorId);
      if (!eligibleBefore) {
        await adjustActiveCount(
          service.vendorId,
          1,
          vendorPlan.plan,
          vendorPlan.expiresAt,
          session
        );
      }
    } else if (eligibleBefore) {
      await adjustActiveCount(
        service.vendorId,
        -1,
        "free",
        null,
        session
      );
    }

    service.status = status;
    return service.save({ session });
  });
};

export const setAdminServiceAvailability = async (
  auth: Auth,
  id: string,
  isActive: boolean
) => {
  const existing = await Service.findOne({ _id: id, deletedAt: null }).exec();
  if (!existing) {
    throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
  }
  if (existing.isActive === isActive) {
    return existing;
  }

  const isPlatformOwned = existing.providerType === "platform";
  const eligibleBefore = isEligible(existing);
  const eligibleAfter = existing.status === "Approved" && isActive;
  let plan: { plan: SubscriptionPlan; expiresAt: Date | null } | null = null;

  if (!isPlatformOwned && !eligibleBefore && eligibleAfter) {
    plan = await getLiveVendorPlan(auth, existing.vendorId);
    await ensureCounterExists(existing.vendorId);
  } else if (!isPlatformOwned && eligibleBefore && !eligibleAfter) {
    await ensureCounterExists(existing.vendorId);
  }

  return withTransaction(async (session) => {
    const service = await Service.findOne({ _id: id, deletedAt: null })
      .session(session)
      .exec();
    if (!service) {
      throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
    }

    const wasEligible = isEligible(service);
    service.isActive = isActive;
    const isEligibleNow = isEligible(service);

    if (service.providerType !== "platform" && !wasEligible && isEligibleNow) {
      const vendorPlan =
        plan ?? await getLiveVendorPlan(auth, service.vendorId);
      await adjustActiveCount(
        service.vendorId,
        1,
        vendorPlan.plan,
        vendorPlan.expiresAt,
        session
      );
    } else if (
      service.providerType !== "platform" &&
      wasEligible &&
      !isEligibleNow
    ) {
      await adjustActiveCount(
        service.vendorId,
        -1,
        "free",
        null,
        session
      );
    }

    return service.save({ session });
  });
};

export const softDeleteAdminService = async (id: string) => {
  const existing = await Service.findOne({ _id: id, deletedAt: null }).exec();
  if (!existing) {
    throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
  }
  if (
    existing.providerType !== "platform" &&
    isEligible(existing)
  ) {
    await ensureCounterExists(existing.vendorId);
  }

  return withTransaction(async (session) => {
    const service = await Service.findOne({ _id: id, deletedAt: null })
      .session(session)
      .exec();
    if (!service) {
      throw new HttpError(404, "SERVICE_NOT_FOUND", "Service was not found.");
    }

    if (
      service.providerType !== "platform" &&
      isEligible(service)
    ) {
      await adjustActiveCount(
        service.vendorId,
        -1,
        "free",
        null,
        session
      );
    }
    service.isActive = false;
    service.deletedAt = new Date();
    return service.save({ session });
  });
};

export const isValidServiceObjectId = (id: string): boolean =>
  mongoose.isValidObjectId(id);







