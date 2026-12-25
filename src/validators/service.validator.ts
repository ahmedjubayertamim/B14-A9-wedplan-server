import { z } from "zod";
import {
  SERVICE_CATEGORIES,
  SERVICE_STATUSES,
} from "../types/service.js";

const imageUrlSchema = z
  .url()
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  }, "Image URLs must use HTTP or HTTPS.");

const serviceFields = {
  serviceName: z.string().trim().min(2).max(120),
  shortDescription: z.string().trim().max(240).optional(),
  category: z.enum(SERVICE_CATEGORIES),
  description: z.string().trim().min(10).max(5000),
  price: z.number().finite().min(0),
  location: z.string().trim().min(2).max(160),
  images: z.array(imageUrlSchema).max(10),
};

// Vendor-facing: vendors cannot mark services as featured or force availability via create/update payload.
export const createServiceSchema = z.object(serviceFields).strict();

export const createAdminServiceSchema = z
  .object({
    ...serviceFields,
    vendorId: z.string().trim().min(1).max(128).optional(),
    isActive: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
  })
  .strict();

export const updateServiceSchema = z
  .object({
    serviceName: serviceFields.serviceName.optional(),
    shortDescription: serviceFields.shortDescription.optional(),
    category: serviceFields.category.optional(),
    description: serviceFields.description.optional(),
    price: serviceFields.price.optional(),
    location: serviceFields.location.optional(),
    images: serviceFields.images.optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one service field to update.",
  });

export const updateAdminServiceSchema = z
  .object({
    serviceName: serviceFields.serviceName.optional(),
    shortDescription: serviceFields.shortDescription.optional(),
    category: serviceFields.category.optional(),
    description: serviceFields.description.optional(),
    price: serviceFields.price.optional(),
    location: serviceFields.location.optional(),
    images: serviceFields.images.optional(),
    isActive: z.boolean().optional(),
    isFeatured: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "Provide at least one service field to update.",
  });

export const serviceAvailabilitySchema = z
  .object({ isActive: z.boolean() })
  .strict();

export const serviceIdParamsSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i, "Invalid service ID."),
});

const paginationFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
};

const publicFilters = {
  search: z.string().trim().min(1).max(100).optional(),
  category: z.enum(SERVICE_CATEGORIES).optional(),
  location: z.string().trim().min(1).max(100).optional(),
  sort: z.enum(["price_asc", "price_desc", "newest"]).default("newest"),
};

export const publicServiceQuerySchema = z.object({
  ...publicFilters,
  ...paginationFields,
}).strict();

export const vendorServiceQuerySchema = z.object({
  ...paginationFields,
}).strict();

export const adminServiceQuerySchema = z.object({
  ...publicFilters,
  ...paginationFields,
  status: z.enum(SERVICE_STATUSES).optional(),
  isActive: z.enum(["true", "false"]).transform((value) => value === "true")
    .optional(),
}).strict();

export const adminServiceStatusSchema = z
  .object({ status: z.enum(["Approved", "Rejected"]) })
  .strict();

export const adminServiceAvailabilitySchema = serviceAvailabilitySchema;

export type CreateServiceInput = z.infer<typeof createServiceSchema>;
export type CreateAdminServiceInput = z.infer<typeof createAdminServiceSchema>;
export type UpdateServiceInput = z.infer<typeof updateServiceSchema>;
export type PublicServiceQuery = z.infer<typeof publicServiceQuerySchema>;
export type VendorServiceQuery = z.infer<typeof vendorServiceQuerySchema>;
export type AdminServiceQuery = z.infer<typeof adminServiceQuerySchema>;

