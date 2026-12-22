import { Router } from "express";

import type { createAuth } from "../lib/auth.js";

import {
  createRequireAuth,
} from "../middleware/auth.middleware.js";

import {
  uploadSingleImage,
} from "../modules/uploads/upload.middleware.js";

import {
  uploadImage,
} from "../modules/uploads/upload.controller.js";

import {
  uploadRateLimiter,
} from "../modules/uploads/upload-rate-limit.middleware.js";

export const createUploadRouter = (
  auth: ReturnType<typeof createAuth>
) => {
  const router = Router();

  router.post(
    "/image",
    createRequireAuth(auth),
    uploadRateLimiter,
    uploadSingleImage,
    uploadImage
  );

  return router;
};