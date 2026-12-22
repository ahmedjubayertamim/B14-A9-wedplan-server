import mongoose, {
  Types,
  type HydratedDocument,
} from "mongoose";
import type { createAuth } from "../lib/auth.js";
import { Booking } from "../models/booking.model.js";
import { Service } from "../models/service.model.js";
import type { AuthenticatedUser } from "../types/auth.js";
import type { BookingEntity } from "../types/booking.js";
import type { ServiceEntity } from "../types/service.js";
import { isResourceOwner } from "../utils/resource-ownership.js";
import { HttpError } from "../utils/http-error.js";
import type {
  BookingListQuery,
  CreateBookingInput,
} from "../validators/booking.validator.js";

type Auth = ReturnType<typeof createAuth>;
type BookingRecord = BookingEntity & { _id: Types.ObjectId };
type BookingDocument = HydratedDocument<BookingEntity>;
type ServiceRecord = ServiceEntity & { _id: Types.ObjectId };

const ACTIVE_BOOKING_STATUSES = ["Pending", "Accepted"] as const;

const readField = (record: object, field: string): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

const isDuplicateKeyError = (error: unknown): boolean =>
  typeof error === "object" &&
  error !== null &&
  "code" in error &&
  error.code === 11000;

const objectId = (id: string, label: string): Types.ObjectId => {
  if (!mongoose.isValidObjectId(id)) {
    throw new HttpError(400, `INVALID_${label}_ID`, `Invalid ${label} ID.`);
  }
  return new Types.ObjectId(id);
};

const formatService = (service: ServiceRecord | null) => {
  if (!service) {
    return null;
  }
  return {
    id: String(service._id),
    serviceName: service.serviceName,
    category: service.category,
    description: service.description,
    price: service.price,
    location: service.location,
    images: service.images,
    status: service.status,
    isActive: service.isActive,
    deletedAt: service.deletedAt,
  };
};

const formatBooking = (booking: BookingRecord | BookingDocument) => ({
  id: String(booking._id),
  serviceId: String(booking.serviceId),
  vendorId: booking.vendorId,
  customerId: booking.customerId,
  eventDate: booking.eventDate.toISOString().slice(0, 10),
  eventLocation: booking.eventLocation,
  message: booking.message,
  status: booking.status,
  createdAt: booking.createdAt,
  updatedAt: booking.updatedAt,
});

const getServiceDetails = async (
  serviceIds: Types.ObjectId[]
): Promise<Map<string, ServiceRecord>> => {
  if (serviceIds.length === 0) {
    return new Map<string, ServiceRecord>();
  }

  const services = await Service.find({
    _id: { $in: serviceIds },
  })
    .select(
      "_id serviceName category description price location images status isActive deletedAt"
    )
    .lean<ServiceRecord[]>()
    .exec();

  return new Map(services.map((service) => [String(service._id), service]));
};

const getSafeCustomerDetails = async (
  auth: Auth,
  customerIds: string[]
) => {
  const { internalAdapter } = await auth.$context;
  const uniqueIds = [...new Set(customerIds)];
  const customers = await Promise.all(
    uniqueIds.map(async (customerId) => {
      const user = await internalAdapter.findUserById(customerId);
      if (!user) {
        return [customerId, null] as const;
      }

      const name = readField(user, "name");
      const image = readField(user, "image");
      return [
        customerId,
        {
          id: customerId,
          name: typeof name === "string" ? name : "",
          image: typeof image === "string" ? image : null,
        },
      ] as const;
    })
  );
  return new Map(customers);
};

const paginate = <T>(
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

const buildBookingFilter = (
  owner: "customerId" | "vendorId",
  ownerId: string,
  query: BookingListQuery
) => ({
  [owner]: ownerId,
  ...(query.status ? { status: query.status } : {}),
});

export const createCustomerBooking = async (
  auth: Auth,
  customer: AuthenticatedUser,
  input: CreateBookingInput
) => {
  const serviceId = objectId(input.serviceId, "SERVICE");
  const service = await Service.findOne({
    _id: serviceId,
    status: "Approved",
    isActive: true,
    deletedAt: null,
  })
    .select(
      "_id vendorId serviceName category description price location images status isActive deletedAt"
    )
    .lean<ServiceRecord>()
    .exec();

  if (!service) {
    throw new HttpError(
      404,
      "SERVICE_UNAVAILABLE",
      "The selected service is not available for booking."
    );
  }

  if (service.vendorId === customer.id) {
    throw new HttpError(
      403,
      "SELF_BOOKING_NOT_ALLOWED",
      "Vendors cannot book their own services."
    );
  }

  const { internalAdapter } = await auth.$context;
  const vendor = await internalAdapter.findUserById(service.vendorId);
  if (
    !vendor ||
    readField(vendor, "role") !== "vendor" ||
    readField(vendor, "isBlocked") === true
  ) {
    throw new HttpError(
      404,
      "SERVICE_UNAVAILABLE",
      "The selected service is not available for booking."
    );
  }

  const duplicateFilter = {
    customerId: customer.id,
    serviceId,
    eventDate: input.eventDate,
    status: { $in: ACTIVE_BOOKING_STATUSES },
  };
  if (await Booking.exists(duplicateFilter)) {
    throw new HttpError(
      409,
      "ACTIVE_BOOKING_EXISTS",
      "An active booking already exists for this service and event date."
    );
  }

  try {
    const booking = await Booking.create({
      serviceId,
      vendorId: service.vendorId,
      customerId: customer.id,
      eventDate: input.eventDate,
      eventLocation: input.eventLocation,
      message: input.message,
      status: "Pending",
    });

    return {
      ...formatBooking(booking),
      service: formatService(service),
    };
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      throw new HttpError(
        409,
        "ACTIVE_BOOKING_EXISTS",
        "An active booking already exists for this service and event date."
      );
    }
    throw error;
  }
};

const listBookings = async (
  owner: "customerId" | "vendorId",
  ownerId: string,
  query: BookingListQuery
) => {
  const filter = buildBookingFilter(owner, ownerId, query);
  const [bookings, total] = await Promise.all([
    Booking.find(filter)
      .sort({ eventDate: 1, _id: 1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .lean<BookingRecord[]>()
      .exec(),
    Booking.countDocuments(filter).exec(),
  ]);
  return { bookings, total };
};

export const listCustomerBookings = async (
  customerId: string,
  query: BookingListQuery
) => {
  const { bookings, total } = await listBookings("customerId", customerId, query);
  const services = await getServiceDetails(
    bookings.map((booking) => booking.serviceId)
  );
  const items = bookings.map((booking) => ({
    ...formatBooking(booking),
    service: formatService(services.get(String(booking.serviceId)) ?? null),
  }));
  return paginate(items, total, query.page, query.limit);
};

const findCustomerBooking = async (
  id: string,
  customer: AuthenticatedUser
): Promise<BookingRecord> => {
  const booking = await Booking.findById(objectId(id, "BOOKING"))
    .lean<BookingRecord>()
    .exec();
  if (!booking) {
    throw new HttpError(404, "BOOKING_NOT_FOUND", "Booking was not found.");
  }
  if (!isResourceOwner(booking.customerId, customer)) {
    throw new HttpError(403, "FORBIDDEN", "You do not own this booking.");
  }
  return booking;
};

export const getCustomerBooking = async (
  id: string,
  customer: AuthenticatedUser
) => {
  const booking = await findCustomerBooking(id, customer);
  const services = await getServiceDetails([booking.serviceId]);
  return {
    ...formatBooking(booking),
    service: formatService(services.get(String(booking.serviceId)) ?? null),
  };
};

export const cancelCustomerBooking = async (
  id: string,
  customer: AuthenticatedUser
) => {
  const bookingId = objectId(id, "BOOKING");
  const booking = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      customerId: customer.id,
      status: "Pending",
    },
    { $set: { status: "Cancelled" } },
    { returnDocument: "after" }
  )
    .lean<BookingRecord>()
    .exec();

  if (!booking) {
    const existing = await Booking.findById(bookingId)
      .lean<BookingRecord>()
      .exec();
    if (!existing) {
      throw new HttpError(404, "BOOKING_NOT_FOUND", "Booking was not found.");
    }
    if (!isResourceOwner(existing.customerId, customer)) {
      throw new HttpError(403, "FORBIDDEN", "You do not own this booking.");
    }
    throw new HttpError(
      409,
      "BOOKING_STATE_CONFLICT",
      "Only Pending bookings can be cancelled."
    );
  }

  const services = await getServiceDetails([booking.serviceId]);
  return {
    ...formatBooking(booking),
    service: formatService(services.get(String(booking.serviceId)) ?? null),
  };
};

export const listVendorBookings = async (
  auth: Auth,
  vendorId: string,
  query: BookingListQuery
) => {
  const { bookings, total } = await listBookings("vendorId", vendorId, query);
  const [services, customers] = await Promise.all([
    getServiceDetails(bookings.map((booking) => booking.serviceId)),
    getSafeCustomerDetails(
      auth,
      bookings.map((booking) => booking.customerId)
    ),
  ]);

  const items = bookings.map((booking) => ({
    ...formatBooking(booking),
    service: formatService(services.get(String(booking.serviceId)) ?? null),
    customer: customers.get(booking.customerId) ?? null,
  }));
  return paginate(items, total, query.page, query.limit);
};

const findVendorBooking = async (
  id: string,
  vendor: AuthenticatedUser
): Promise<BookingRecord> => {
  const booking = await Booking.findById(objectId(id, "BOOKING"))
    .lean<BookingRecord>()
    .exec();
  if (!booking) {
    throw new HttpError(404, "BOOKING_NOT_FOUND", "Booking was not found.");
  }
  if (!isResourceOwner(booking.vendorId, vendor)) {
    throw new HttpError(403, "FORBIDDEN", "You do not own this booking.");
  }
  return booking;
};

export const getVendorBooking = async (
  auth: Auth,
  id: string,
  vendor: AuthenticatedUser
) => {
  const booking = await findVendorBooking(id, vendor);
  const [services, customers] = await Promise.all([
    getServiceDetails([booking.serviceId]),
    getSafeCustomerDetails(auth, [booking.customerId]),
  ]);
  return {
    ...formatBooking(booking),
    service: formatService(services.get(String(booking.serviceId)) ?? null),
    customer: customers.get(booking.customerId) ?? null,
  };
};

export const transitionVendorBooking = async (
  id: string,
  vendor: AuthenticatedUser,
  status: "Accepted" | "Rejected"
) => {
  const bookingId = objectId(id, "BOOKING");
  const booking = await Booking.findOneAndUpdate(
    {
      _id: bookingId,
      vendorId: vendor.id,
      status: "Pending",
    },
    { $set: { status } },
    { returnDocument: "after" }
  )
    .lean<BookingRecord>()
    .exec();

  if (!booking) {
    const existing = await Booking.findById(bookingId)
      .lean<BookingRecord>()
      .exec();
    if (!existing) {
      throw new HttpError(404, "BOOKING_NOT_FOUND", "Booking was not found.");
    }
    if (!isResourceOwner(existing.vendorId, vendor)) {
      throw new HttpError(403, "FORBIDDEN", "You do not own this booking.");
    }
    throw new HttpError(
      409,
      "BOOKING_STATE_CONFLICT",
      "Only Pending bookings can be accepted or rejected."
    );
  }

  return {
    ...formatBooking(booking),
    service: formatService(
      (await getServiceDetails([booking.serviceId])).get(
        String(booking.serviceId)
      ) ?? null
    ),
  };
};
