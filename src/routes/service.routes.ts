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

  router.get("/featured", getFeaturedServices(auth));
  router.get("/", getPublicServices(auth));
  // Public can view approved/active service details; controller enforces visibility.
  router.get("/:id", getServiceById(auth));

  return router;
};
