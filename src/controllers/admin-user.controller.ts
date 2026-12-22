import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import type { createAuth } from "../lib/auth.js";
import {
  adminUserBlockSchema,
  adminUserIdParamsSchema,
  adminUserQuerySchema,
} from "../validators/admin-user.validator.js";
import {
  getAdminUser,
  listAdminUsers,
  setAdminUserBlocked,
} from "../services/admin-user.service.js";

type Auth = ReturnType<typeof createAuth>;

const parseInput = <T>(
  schema: z.ZodType<T>,
  value: unknown,
  res: Response
): T | undefined => {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    res.status(400).json({
      success: false,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed.",
        details: parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return undefined;
  }
  return parsed.data;
};

const parseUserId = (
  req: Request,
  res: Response
): string | undefined => {
  const params = parseInput(adminUserIdParamsSchema, req.params, res);
  return params?.id;
};

export const getAdminUserList = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const query = parseInput(adminUserQuerySchema, req.query, res);
    if (!query) {
      return;
    }
    const result = await listAdminUsers(auth, query);
    res.status(200).json({ success: true, data: result });
  };

export const getAdminUserById = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const userId = parseUserId(req, res);
    if (!userId) {
      return;
    }
    const user = await getAdminUser(auth, userId);
    res.status(200).json({ success: true, data: user });
  };

export const patchAdminUserBlocked = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const userId = parseUserId(req, res);
    if (!userId) {
      return;
    }
    const body = parseInput(adminUserBlockSchema, req.body, res);
    if (!body) {
      return;
    }
    const user = await setAdminUserBlocked(auth, userId, body.blocked);
    res.status(200).json({ success: true, data: user });
  };
