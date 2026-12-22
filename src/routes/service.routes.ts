import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import { createRequireAuth } from "../middleware/auth.middleware.js";
import {
  getFeaturedServices,
  getPublicServices,
  getServiceById,
} from "../controllers/service.controller.js";

type Auth = ReturnType<typeof createAuth>;

export const createServiceRouter = (auth: Auth): Router => {
  const router = Router();
  const requireAuth = createRequireAuth(auth);

  router.get("/featured", getFeaturedServices);
  router.get("/", getPublicServices);
  router.get("/:id", requireAuth, getServiceById);

  return router;
};
