import { z } from "zod";

export const adminUserIdParamsSchema = z.object({
  id: z.string().trim().min(1).max(128),
});

export const adminUserQuerySchema = z
  .object({
    search: z.string().trim().min(1).max(120).optional(),
    searchField: z.enum(["name", "email"]).default("name"),
    role: z.enum(["customer", "vendor", "admin"]).optional(),
    blocked: z.enum(["true", "false"]).transform((value) => value === "true")
      .optional(),
    page: z.coerce.number().int().min(1).max(100_000).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(12),
  })
  .strict();

export const adminUserBlockSchema = z
  .object({ blocked: z.boolean() })
  .strict();

export type AdminUserQuery = z.infer<typeof adminUserQuerySchema>;
