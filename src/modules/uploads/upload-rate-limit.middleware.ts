import { rateLimit } from "express-rate-limit";

export const uploadRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,

  limit: 20,

  standardHeaders: "draft-8",

  legacyHeaders: false,

  keyGenerator: (req) => {
    return req.auth!.id;
  },

  message: {
    success: false,
    error: {
      code: "UPLOAD_RATE_LIMIT_EXCEEDED",
      message:
        "Too many image uploads. Please try again later.",
    },
  },
});