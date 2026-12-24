import assert from "node:assert/strict";
import test from "node:test";

import { restoreVercelApiPath } from "../utils/vercel-routing.js";

test("restores nested API path and preserves caller query parameters", () => {
  const request = {
    url: "/api/index?__vercel_path=services%2Ffeatured&page=2&sort=newest",
    query: {
      __vercel_path: "services/featured",
      apiPath: "services/featured",
      page: "2",
      sort: "newest",
    },
  };

  assert.equal(restoreVercelApiPath(request), true);
  assert.equal(request.url, "/api/services/featured?page=2&sort=newest");
  assert.deepEqual(request.query, { page: "2", sort: "newest" });
});

test("leaves requests without a Vercel rewrite marker unchanged", () => {
  const request = {
    url: "/api/health?check=ready",
    query: { check: "ready" },
  };

  assert.equal(restoreVercelApiPath(request), true);
  assert.equal(request.url, "/api/health?check=ready");
});

test("rejects ambiguous Vercel rewrite markers", () => {
  const request = {
    url: "/api/index?__vercel_path=services&__vercel_path=admin",
    query: {
      __vercel_path: ["services", "admin"],
      apiPath: ["services", "admin"],
    },
  };

  assert.equal(restoreVercelApiPath(request), false);
  assert.equal(
    request.url,
    "/api/index?__vercel_path=services&__vercel_path=admin"
  );
});
