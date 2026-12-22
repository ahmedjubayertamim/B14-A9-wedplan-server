import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  deleteAdminService,
  getAdminServiceList,
  patchAdminServiceStatus,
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
  router.get("/", getAdminServiceList);
  router.patch("/:id/status", patchAdminServiceStatus(auth));
  router.delete("/:id", deleteAdminService);

  return router;
};
