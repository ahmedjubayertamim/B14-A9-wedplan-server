import type { NextFunction, Request, RequestHandler, Response } from "express";
import {
  createRemoteJWKSet,
  jwtVerify,
  type JWTVerifyGetKey,
} from "jose";
import { JOSEError } from "jose/errors";
import { fromNodeHeaders } from "better-auth/node";
import { env } from "../config/env.js";
import type { createAuth } from "../lib/auth.js";
import type {
  AuthenticatedUser,
  SubscriptionPlan,
  UserRole,
} from "../types/auth.js";

type Auth = ReturnType<typeof createAuth>;
type JWKSResolver = JWTVerifyGetKey;

const unauthorized = (res: Response, message = "Authentication required.") =>
  res.status(401).json({
    success: false,
    error: {
      code: "UNAUTHORIZED",
      message,
    },
  });

const forbidden = (res: Response, message: string) =>
  res.status(403).json({
    success: false,
    error: {
      code: "FORBIDDEN",
      message,
    },
  });

const readString = (value: unknown): string | null =>
  typeof value === "string" ? value : null;

const readBoolean = (value: unknown): boolean =>
  typeof value === "boolean" ? value : false;

const readRole = (value: unknown): UserRole =>
  value === "vendor" || value === "admin" ? value : "customer";

const readSubscriptionPlan = (value: unknown): SubscriptionPlan =>
  value === "premium" ? "premium" : "free";

const readField = (record: object, field: string): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

const invalidTokenCodes = new Set([
  "ERR_JOSE_ALG_NOT_ALLOWED",
  "ERR_JOSE_NOT_SUPPORTED",
  "ERR_JWKS_NO_MATCHING_KEY",
  "ERR_JWS_INVALID",
  "ERR_JWS_SIGNATURE_VERIFICATION_FAILED",
  "ERR_JWT_CLAIM_VALIDATION_FAILED",
  "ERR_JWT_EXPIRED",
  "ERR_JWT_INVALID",
]);

const setAuthenticatedUser = (
  req: Request,
  res: Response,
  next: NextFunction,
  id: string,
  liveUser: Record<string, unknown>
) => {
  if (readBoolean(readField(liveUser, "isBlocked"))) {
    forbidden(res, "This account has been blocked.");
    return;
  }

  const liveExpiration = readField(liveUser, "subscriptionExpiresAt");
  const subscriptionExpiresAt =
    liveExpiration instanceof Date
      ? liveExpiration
      : null;

  req.auth = {
    id,
    name: readString(readField(liveUser, "name")) ?? "",
    email: readString(readField(liveUser, "email")) ?? "",
    image: readString(readField(liveUser, "image")),
    role: readRole(readField(liveUser, "role")),
    isBlocked: readBoolean(readField(liveUser, "isBlocked")),
    businessName: readString(readField(liveUser, "businessName")),
    subscriptionPlan: readSubscriptionPlan(
      readField(liveUser, "subscriptionPlan")
    ),
    subscriptionExpiresAt,
  };

  next();
};

export const createRequireAuth = (
  auth: Auth,
  keyResolver: JWKSResolver = createRemoteJWKSet(
    new URL("/api/auth/jwks", env.BETTER_AUTH_URL)
  )
): RequestHandler => async (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  const authorization = req.headers.authorization;

  // Browser cookie session fallback (only when no Bearer token is supplied).
  // Session validity is checked by Better Auth and the live user record is
  // loaded before any role or blocked-account decision is made.
  if (!authorization) {
    try {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(req.headers),
      });
      if (!session?.user?.id) {
        unauthorized(res);
        return;
      }

      const { internalAdapter } = await auth.$context;
      const liveUser = await internalAdapter.findUserById(session.user.id);
      if (!liveUser) {
        unauthorized(res, "User account not found.");
        return;
      }

      setAuthenticatedUser(
        req,
        res,
        next,
        session.user.id,
        liveUser as unknown as Record<string, unknown>
      );
    } catch (error) {
      next(error);
    }
    return;
  }

  if (!authorization.startsWith("Bearer ")) {
    unauthorized(res);
    return;
  }

  const token = authorization.slice("Bearer ".length).trim();

  if (!token) {
    unauthorized(res, "Invalid bearer token.");
    return;
  }

  let payload;

  try {
    ({ payload } = await jwtVerify(token, keyResolver, {
      issuer: env.BETTER_AUTH_URL,
      audience: env.BETTER_AUTH_URL,
      algorithms: ["EdDSA"],
      requiredClaims: ["sub", "exp", "iss", "aud"],
    }));
  } catch (error) {
    if (error instanceof JOSEError && invalidTokenCodes.has(error.code)) {
      unauthorized(res, "Invalid or expired authentication token.");
      return;
    }

    next(error);
    return;
  }

  if (typeof payload.sub !== "string") {
    unauthorized(res, "Invalid token subject.");
    return;
  }

  const { internalAdapter } = await auth.$context;
  const liveUser = await internalAdapter.findUserById(payload.sub);

  if (!liveUser) {
    unauthorized(res, "User account not found.");
    return;
  }

  setAuthenticatedUser(
    req,
    res,
    next,
    payload.sub,
    liveUser as unknown as Record<string, unknown>
  );
};

export const requireRole =
  (...allowedRoles: UserRole[]): RequestHandler =>
  (req: Request, res: Response, next: NextFunction) => {
    if (!req.auth) {
      unauthorized(res);
      return;
    }

    if (!allowedRoles.includes(req.auth.role)) {
      forbidden(res, "You do not have permission to access this resource.");
      return;
    }

    next();
  };

export const requireCustomer = requireRole("customer");
export const requireVendor = requireRole("vendor");
export const requireAdmin = requireRole("admin");
