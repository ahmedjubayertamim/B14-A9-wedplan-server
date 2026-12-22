import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  deleteVendorService,
  getVendorServiceList,
  patchVendorService,
  patchVendorServiceAvailability,
  postVendorService,
} from "../controllers/service.controller.js";
import {
  createRequireAuth,
  requireVendor,
} from "../middleware/auth.middleware.js";

type Auth = ReturnType<typeof createAuth>;

export const createVendorServiceRouter = (auth: Auth): Router => {
  const router = Router();
  const requireAuth = createRequireAuth(auth);

  router.use(requireAuth, requireVendor);
  router.get("/", getVendorServiceList);
  router.post("/", postVendorService);
  router.patch("/:id/availability", patchVendorServiceAvailability);
  router.patch("/:id", patchVendorService);
  router.delete("/:id", deleteVendorService);

  return router;
};
