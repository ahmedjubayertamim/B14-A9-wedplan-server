import { Router } from "express";
import type { createAuth } from "../lib/auth.js";
import { createRequireAuth, requireAdmin, requireVendor } from "../middleware/auth.middleware.js";
import { getAdminTransactions } from "../controllers/transaction.controller.js";

export const createAdminTransactionRouter = (auth: ReturnType<typeof createAuth>) => {
  const router = Router();
  router.use(createRequireAuth(auth), requireAdmin);
  router.get("/", getAdminTransactions(auth));
  return router;
};