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
  demoSeedObjectId,
} from "../scripts/demo-seed-data.js";
import { SERVICE_CATEGORIES } from "../types/service.js";

test("demo seed defines the requested roles, categories, and service mix", () => {
  assert.equal(DEMO_VENDORS.length, 6);
  assert.equal(DEMO_CUSTOMERS.length, 4);
  assert.equal(
    DEMO_USERS.some((user) => String(user.role) === "admin"),
    false
  );
  assert.equal(DEMO_SERVICES.length, 18);

  for (const category of new Set(DEMO_SERVICES.map((service) => service.category))) {
    assert.equal(
      DEMO_SERVICES.filter((service) => service.category === category).length,
      3
    );
  }
  assert.deepEqual(
    [...new Set(DEMO_SERVICES.map((service) => service.category))].sort(),
    [...SERVICE_CATEGORIES].sort()
  );

  assert.equal(
    DEMO_SERVICES.filter((service) => service.status === "Approved").length,
    6
  );
  assert.equal(
    DEMO_SERVICES.filter((service) => service.status === "Pending").length,
    6
  );
  assert.equal(
    DEMO_SERVICES.filter((service) => service.status === "Rejected").length,
    6
  );
});

test("demo bookings cover each status and only reference approved services", () => {
  assert.equal(DEMO_BOOKINGS.length, 8);

  for (const status of ["Pending", "Accepted", "Rejected", "Cancelled"]) {
    assert.equal(
      DEMO_BOOKINGS.filter((booking) => booking.status === status).length,
      2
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
    const imageUrl = new URL(service.image);
    assert.equal(imageUrl.protocol, "https:");
    await new Service({
      _id: demoSeedObjectId("service", service.key),
      vendorId: "demo-vendor-id",
      serviceName: service.serviceName,
      category: service.category,
      description: service.description,
      price: service.price,
      location: service.location,
      images: [service.image],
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
