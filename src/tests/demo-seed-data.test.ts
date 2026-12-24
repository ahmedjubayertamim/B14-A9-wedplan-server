import assert from "node:assert/strict";
import test from "node:test";
import mongoose from "mongoose";
import { Booking } from "../models/booking.model.js";
import { Service } from "../models/service.model.js";
import {
  DEMO_BOOKINGS,
  DEMO_CUSTOMERS,
  DEMO_SERVICES,
  DEMO_USERS,
  DEMO_VENDORS,
  demoActiveServiceCount,
  demoSeedObjectId,
} from "../scripts/demo-seed-data.js";
import { SERVICE_CATEGORIES } from "../types/service.js";

test("demo seed defines the requested roles, categories, and service mix", () => {
  assert.equal(DEMO_VENDORS.length, 6);
  assert.ok(DEMO_CUSTOMERS.length >= 4);
  assert.equal(
    DEMO_USERS.some((user) => String(user.role) === "admin"),
    false
  );
  assert.ok(DEMO_SERVICES.length >= 15);

  for (const category of SERVICE_CATEGORIES) {
    assert.ok(
      DEMO_SERVICES.some((service) => service.category === category),
      `Missing demo services for ${category}.`
    );
  }
  assert.deepEqual(
    [...new Set(DEMO_SERVICES.map((service) => service.category))].sort(),
    [...SERVICE_CATEGORIES].sort()
  );

  assert.ok(
    DEMO_SERVICES.filter(
      (service) => service.status === "Approved" && service.isActive
    ).length >= 15
  );
  for (const status of ["Pending", "Rejected"]) {
    assert.ok(DEMO_SERVICES.some((service) => service.status === status));
  }
  for (const vendor of DEMO_VENDORS) {
    if (vendor.subscriptionPlan !== "premium") {
      assert.ok(demoActiveServiceCount(vendor.key) <= 3);
    }
  }
});

test("demo bookings cover each status and only reference approved services", () => {
  assert.ok(DEMO_BOOKINGS.length >= 8);

  for (const status of ["Pending", "Accepted", "Rejected", "Cancelled"]) {
    assert.ok(
      DEMO_BOOKINGS.some((booking) => booking.status === status),
      `Missing demo booking status ${status}.`
    );
  }

  const approvedServiceKeys = new Set(
    DEMO_SERVICES
      .filter((service) => service.status === "Approved")
      .map((service) => service.key)
  );
  assert.ok(
    DEMO_BOOKINGS.every((booking) =>
      approvedServiceKeys.has(booking.serviceKey)
    )
  );
  const activeBookingKeys = DEMO_BOOKINGS
    .filter((booking) =>
      booking.status === "Pending" || booking.status === "Accepted"
    )
    .map((booking) =>
      `${booking.customerKey}:${booking.serviceKey}:${booking.daysFromNow}`
    );
  assert.equal(new Set(activeBookingKeys).size, activeBookingKeys.length);
});

test("demo service and booking records satisfy their existing Mongoose schemas", async () => {
  for (const service of DEMO_SERVICES) {
    assert.ok(service.images.length > 0);
    for (const image of service.images) {
      assert.equal(new URL(image).protocol, "https:");
    }
    await new Service({
      _id: demoSeedObjectId("service", service.key),
      vendorId: "demo-vendor-id",
      serviceName: service.serviceName,
      category: service.category,
      description: service.description,
      price: service.price,
      location: service.location,
      images: [...service.images],
      status: service.status,
      isActive: true,
      deletedAt: null,
    }).validate();
  }

  for (const booking of DEMO_BOOKINGS) {
    const eventDate = new Date();
    eventDate.setUTCHours(0, 0, 0, 0);
    eventDate.setUTCDate(eventDate.getUTCDate() + booking.daysFromNow);
    await new Booking({
      _id: demoSeedObjectId("booking", booking.key),
      serviceId: new mongoose.Types.ObjectId(
        demoSeedObjectId("service", booking.serviceKey)
      ),
      vendorId: "demo-vendor-id",
      customerId: "demo-customer-id",
      eventDate,
      eventLocation: booking.eventLocation,
      message: booking.message,
      status: booking.status,
    }).validate();
  }
});

test("demo record identifiers are stable, valid, and unique per namespace", () => {
  const serviceIds = DEMO_SERVICES.map((service) =>
    demoSeedObjectId("service", service.key)
  );
  const bookingIds = DEMO_BOOKINGS.map((booking) =>
    demoSeedObjectId("booking", booking.key)
  );

  assert.equal(new Set(serviceIds).size, DEMO_SERVICES.length);
  assert.equal(new Set(bookingIds).size, DEMO_BOOKINGS.length);
  assert.ok([...serviceIds, ...bookingIds].every((id) => /^[a-f\d]{24}$/.test(id)));
  const firstService = DEMO_SERVICES[0];
  assert.ok(firstService);
  assert.equal(
    demoSeedObjectId("service", firstService.key),
    serviceIds[0]
  );
});
