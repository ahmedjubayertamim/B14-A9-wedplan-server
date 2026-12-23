import type { RequestHandler } from "express";
import { z } from "zod";
import type { createAuth } from "../lib/auth.js";
import { Transaction } from "../modules/transactions/transaction.model.js";

type Auth = ReturnType<typeof createAuth>;

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12),
  status: z.enum(["Pending", "Succeeded", "Failed", "Cancelled", "Expired"]).optional(),
  vendorId: z.string().trim().min(1).optional(),
});

const readField = (record: object, field: string): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

export const getAdminTransactions = (auth: Auth): RequestHandler => async (req, res) => {
  const parsed = querySchema.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ success: false, error: { code: "VALIDATION_ERROR", message: "Invalid query parameters." } });
    return;
  }
  const { page, limit, status, vendorId } = parsed.data;
  const filter: Record<string, unknown> = {};
  if (status) filter.status = status;
  if (vendorId) filter.vendorId = vendorId;

  const [items, total] = await Promise.all([
    Transaction.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean().exec(),
    Transaction.countDocuments(filter).exec(),
  ]);

  const { internalAdapter } = await auth.$context;
  const vendorIds = [...new Set(items.map((t) => t.vendorId))];
  const vendorEntries = await Promise.all(vendorIds.map(async (id) => {
    const user = await internalAdapter.findUserById(id);
    if (!user) return [id, null] as const;
    return [id, {
      id,
      name: String(readField(user, "name") ?? ""),
      email: String(readField(user, "email") ?? ""),
      businessName: typeof readField(user, "businessName") === "string" ? readField(user, "businessName") : null,
    }] as const;
  }));
  const vendorMap = new Map(vendorEntries);

  res.status(200).json({
    success: true,
    data: {
      items: items.map((t) => ({
        id: String(t._id),
        vendorId: t.vendorId,
        vendor: vendorMap.get(t.vendorId) ?? null,
        plan: t.plan,
        amount: t.amount,
        currency: t.currency,
        status: t.status,
        stripeSessionId: t.stripeSessionId ?? null,
        stripeSubscriptionId: t.stripeSubscriptionId ?? null,
        paidAt: t.paidAt ?? null,
        subscriptionExpiresAt: t.subscriptionExpiresAt ?? null,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      })),
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    },
  });
};