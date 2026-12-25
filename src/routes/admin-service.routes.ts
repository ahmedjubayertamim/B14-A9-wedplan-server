import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  deleteAdminService,
  getAdminServiceList,
  patchAdminService,
  patchAdminServiceAvailability,
  patchAdminServiceStatus,
  postAdminService,
} from "../controllers/service.controller.js";
import {
  createRequireAuth,
  requireAdmin,
} from "../middleware/auth.middleware.js";

type Auth = ReturnType<typeof createAuth>;

export const createAdminServiceRouter = (auth: Auth): Router => {
  const router = Router();
  const requireAuth = createRequireAuth(auth);

  router.use(requireAuth, requireAdmin);
  router.get("/", getAdminServiceList(auth));
  router.post("/", postAdminService(auth));
  router.patch("/:id", patchAdminService(auth));
  router.patch("/:id/availability", patchAdminServiceAvailability(auth));
  router.patch("/:id/status", patchAdminServiceStatus(auth));
  router.delete("/:id", deleteAdminService);

  return router;
};

