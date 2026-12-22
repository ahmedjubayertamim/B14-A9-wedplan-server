import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  getAdminUserById,
  getAdminUserList,
  patchAdminUserBlocked,
} from "../controllers/admin-user.controller.js";
import {
  createRequireAuth,
  requireAdmin,
} from "../middleware/auth.middleware.js";

type Auth = ReturnType<typeof createAuth>;

export const createAdminUserRouter = (auth: Auth): Router => {
  const router = Router();
  const requireAuth = createRequireAuth(auth);

  router.use(requireAuth, requireAdmin);
  router.get("/", getAdminUserList(auth));
  router.get("/:id", getAdminUserById(auth));
  router.patch("/:id/block", patchAdminUserBlocked(auth));

  return router;
};
