import assert from "node:assert/strict";
import test from "node:test";
import { signUpInputSchema } from "./auth.validator.js";

test("accepts customer and vendor registration with compliant passwords", () => {
  for (const role of ["customer", "vendor"] as const) {
    const result = signUpInputSchema.safeParse({
      password: "Wedding8",
      role,
    });

    assert.equal(result.success, true);
  }
});

test("defaults an omitted registration role to customer", () => {
  const result = signUpInputSchema.safeParse({
    password: "Wedding8",
  });

  assert.equal(result.success, true);

  if (result.success) {
    assert.equal(result.data.role, "customer");
  }
});

test("rejects admin roles and passwords without required character classes", () => {
  assert.equal(
    signUpInputSchema.safeParse({
      password: "Wedding8",
      role: "admin",
    }).success,
    false
  );
  assert.equal(
    signUpInputSchema.safeParse({
      password: "wedding8",
    }).success,
    false
  );
  assert.equal(
    signUpInputSchema.safeParse({
      password: "WEDDING8",
    }).success,
    false
  );
  assert.equal(
    signUpInputSchema.safeParse({
      password: "Wed8",
    }).success,
    false
  );
});
