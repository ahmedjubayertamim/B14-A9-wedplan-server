import type { Request, RequestHandler, Response } from "express";
import { z } from "zod";
import type { AuthenticatedUser } from "../types/auth.js";
import { HttpError } from "../utils/http-error.js";
import {
  adminServiceAvailabilitySchema,
  adminServiceQuerySchema,
  adminServiceStatusSchema,
  createAdminServiceSchema,
  createServiceSchema,
  publicServiceQuerySchema,
  serviceAvailabilitySchema,
  serviceIdParamsSchema,
  updateServiceSchema,
  vendorServiceQuerySchema,
} from "../validators/service.validator.js";
import type { createAuth } from "../lib/auth.js";
import {
  createAdminService,
  createVendorService,
  getServiceDetails,
  isValidServiceObjectId,
  listAdminServices,
  listFeaturedServices,
  listPublicServices,
  listVendorServices,
  setAdminServiceAvailability,
  setAdminServiceStatus,
  setVendorServiceAvailability,
  softDeleteAdminService,
  softDeleteVendorService,
  updateAdminService,
  updateVendorService,
} from "../services/service.service.js";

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

const getAuthenticatedUser = (
  req: Request,
  res: Response
): AuthenticatedUser | undefined => {
  if (!req.auth) {
    res.status(401).json({
      success: false,
      error: { code: "UNAUTHORIZED", message: "Authentication required." },
    });
    return undefined;
  }
  return req.auth;
};

const parseServiceId = (
  req: Request,
  res: Response
): string | undefined => {
  const params = parseInput(serviceIdParamsSchema, req.params, res);
  if (!params) {
    return undefined;
  }
  if (!isValidServiceObjectId(params.id)) {
    throw new HttpError(400, "INVALID_SERVICE_ID", "Invalid service ID.");
  }
  return params.id;
};

export const getPublicServices = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const query = parseInput(publicServiceQuerySchema, req.query, res);
    if (!query) {
      return;
    }
    const result = await listPublicServices(auth, query);
    res.status(200).json({ success: true, data: result });
  };

export const getFeaturedServices = (auth: Auth): RequestHandler =>
  async (_req, res) => {
    const services = await listFeaturedServices(auth);
    res.status(200).json({ success: true, data: { services } });
  };

export const getServiceById = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const id = parseServiceId(req, res);
    if (!id) {
      return;
    }
    const service = await getServiceDetails(auth, id, req.auth ?? null);
    res.status(200).json({ success: true, data: service });
  };

export const getVendorServiceList: RequestHandler = async (req, res) => {
  const user = getAuthenticatedUser(req, res);
  if (!user) {
    return;
  }
  const query = parseInput(vendorServiceQuerySchema, req.query, res);
  if (!query) {
    return;
  }
  const result = await listVendorServices(user.id, query);
  res.status(200).json({ success: true, data: result });
};

export const postVendorService: RequestHandler = async (req, res) => {
  const user = getAuthenticatedUser(req, res);
  if (!user) {
    return;
  }
  const input = parseInput(createServiceSchema, req.body, res);
  if (!input) {
    return;
  }
  const service = await createVendorService(user.id, input);
  res.status(201).json({ success: true, data: service });
};

export const patchVendorService: RequestHandler = async (req, res) => {
  const user = getAuthenticatedUser(req, res);
  if (!user) {
    return;
  }
  const id = parseServiceId(req, res);
  if (!id) {
    return;
  }
  const input = parseInput(updateAdminServiceSchema, req.body, res);
  if (!input) {
    return;
  }
  const service = await updateVendorService(id, user, input);
  res.status(200).json({ success: true, data: service });
};

export const deleteVendorService: RequestHandler = async (req, res) => {
  const user = getAuthenticatedUser(req, res);
  if (!user) {
    return;
  }
  const id = parseServiceId(req, res);
  if (!id) {
    return;
  }
  const service = await softDeleteVendorService(id, user);
  res.status(200).json({ success: true, data: service });
};

export const patchVendorServiceAvailability: RequestHandler = async (
  req,
  res
) => {
  const user = getAuthenticatedUser(req, res);
  if (!user) {
    return;
  }
  const id = parseServiceId(req, res);
  if (!id) {
    return;
  }
  const input = parseInput(serviceAvailabilitySchema, req.body, res);
  if (!input) {
    return;
  }
  const service = await setVendorServiceAvailability(id, user, input.isActive);
  res.status(200).json({ success: true, data: service });
};

export const getAdminServiceList = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const query = parseInput(adminServiceQuerySchema, req.query, res);
    if (!query) {
      return;
    }
    const result = await listAdminServices(auth, query);
    res.status(200).json({ success: true, data: result });
  };

export const postAdminService = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const admin = getAuthenticatedUser(req, res);
    if (!admin) {
      return;
    }
    const input = parseInput(createAdminServiceSchema, req.body, res);
    if (!input) {
      return;
    }
    const service = await createAdminService(auth, admin, input);
    res.status(201).json({ success: true, data: service });
  };

export const patchAdminService = (auth: Auth): RequestHandler =>
  async (req, res) => {
  const id = parseServiceId(req, res);
  if (!id) {
    return;
  }
  const input = parseInput(updateAdminServiceSchema, req.body, res);
  if (!input) {
    return;
  }
  const service = await updateAdminService(auth, id, input);
  res.status(200).json({ success: true, data: service });
  };

export const patchAdminServiceAvailability = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const id = parseServiceId(req, res);
    if (!id) {
      return;
    }
    const input = parseInput(adminServiceAvailabilitySchema, req.body, res);
    if (!input) {
      return;
    }
    const service = await setAdminServiceAvailability(
      auth,
      id,
      input.isActive
    );
    res.status(200).json({ success: true, data: service });
  };

export const patchAdminServiceStatus = (auth: Auth): RequestHandler =>
  async (req, res) => {
    const id = parseServiceId(req, res);
    if (!id) {
      return;
    }
    const input = parseInput(adminServiceStatusSchema, req.body, res);
    if (!input) {
      return;
    }
    const service = await setAdminServiceStatus(auth, id, input.status);
    res.status(200).json({ success: true, data: service });
  };

export const deleteAdminService: RequestHandler = async (req, res) => {
  const id = parseServiceId(req, res);
  if (!id) {
    return;
  }
  const service = await softDeleteAdminService(id);
  res.status(200).json({ success: true, data: service });
};


