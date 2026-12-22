import { Booking } from "../models/booking.model.js";
import { Service } from "../models/service.model.js";
import type { AuthenticatedUser } from "../types/auth.js";
import type { createAuth } from "../lib/auth.js";

type Auth = ReturnType<typeof createAuth>;
type BookingOwnerField = "customerId" | "vendorId";

const countBookingsByStatus = async (
  ownerField: BookingOwnerField,
  ownerId: string
) => {
  const ownerFilter = { [ownerField]: ownerId };
  const [pending, accepted, rejected, cancelled] = await Promise.all([
    Booking.countDocuments({ ...ownerFilter, status: "Pending" }).exec(),
    Booking.countDocuments({ ...ownerFilter, status: "Accepted" }).exec(),
    Booking.countDocuments({ ...ownerFilter, status: "Rejected" }).exec(),
    Booking.countDocuments({ ...ownerFilter, status: "Cancelled" }).exec(),
  ]);
  return {
    total: pending + accepted + rejected + cancelled,
    pending,
    accepted,
    rejected,
    cancelled,
  };
};

const countVendorServices = async (vendorId: string) => {
  const baseFilter = { vendorId, deletedAt: null };
  const [total, pending, approved, rejected, active, inactive] =
    await Promise.all([
      Service.countDocuments(baseFilter).exec(),
      Service.countDocuments({ ...baseFilter, status: "Pending" }).exec(),
      Service.countDocuments({ ...baseFilter, status: "Approved" }).exec(),
      Service.countDocuments({ ...baseFilter, status: "Rejected" }).exec(),
      Service.countDocuments({ ...baseFilter, isActive: true }).exec(),
      Service.countDocuments({ ...baseFilter, isActive: false }).exec(),
    ]);

  return { total, pending, approved, rejected, active, inactive };
};

export const getCustomerDashboardStats = async (customerId: string) => ({
  bookings: await countBookingsByStatus("customerId", customerId),
});

export const getVendorDashboardStats = async (vendor: AuthenticatedUser) => {
  const [services, bookings] = await Promise.all([
    countVendorServices(vendor.id),
    countBookingsByStatus("vendorId", vendor.id),
  ]);
  const premiumActive =
    vendor.subscriptionPlan === "premium" &&
    vendor.subscriptionExpiresAt !== null &&
    vendor.subscriptionExpiresAt.getTime() > Date.now();

  return {
    services,
    bookings,
    subscription: {
      plan: vendor.subscriptionPlan,
      expiresAt: vendor.subscriptionExpiresAt?.toISOString() ?? null,
      premiumActive,
    },
  };
};

export const getAdminDashboardStats = async (auth: Auth) => {
  const { internalAdapter } = await auth.$context;

  const [
    totalUsers,
    customers,
    vendors,
    admins,
    blockedUsers,
    totalServices,
    pendingServices,
    approvedServices,
    rejectedServices,
    activeServices,
    inactiveServices,
  ] = await Promise.all([
    internalAdapter.countTotalUsers(),
    internalAdapter.countTotalUsers([
      { field: "role", operator: "eq", value: "customer" },
    ]),
    internalAdapter.countTotalUsers([
      { field: "role", operator: "eq", value: "vendor" },
    ]),
    internalAdapter.countTotalUsers([
      { field: "role", operator: "eq", value: "admin" },
    ]),
    internalAdapter.countTotalUsers([
      { field: "isBlocked", operator: "eq", value: true },
    ]),
    Service.countDocuments({ deletedAt: null }).exec(),
    Service.countDocuments({ deletedAt: null, status: "Pending" }).exec(),
    Service.countDocuments({ deletedAt: null, status: "Approved" }).exec(),
    Service.countDocuments({ deletedAt: null, status: "Rejected" }).exec(),
    Service.countDocuments({ deletedAt: null, isActive: true }).exec(),
    Service.countDocuments({ deletedAt: null, isActive: false }).exec(),
  ]);

  return {
    users: {
      total: totalUsers,
      customers,
      vendors,
      admins,
      blocked: blockedUsers,
    },
    services: {
      total: totalServices,
      pending: pendingServices,
      approved: approvedServices,
      rejected: rejectedServices,
      active: activeServices,
      inactive: inactiveServices,
    },
  };
};
