import type { RequestHandler } from "express";
import { Transaction } from "../transactions/transaction.model.js";

export const getVendorTransactions: RequestHandler = async (req, res) => {
  if (!req.auth) { res.status(401).json({ success:false, error:{code:"UNAUTHORIZED", message:"Authentication required."}}); return; }
  const page = Math.max(1, Number(req.query.page || 1));
  const limit = Math.min(50, Math.max(1, Number(req.query.limit || 12)));
  const filter = { vendorId: req.auth.id };
  const [items, total] = await Promise.all([
    Transaction.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page-1)*limit).limit(limit).lean().exec(),
    Transaction.countDocuments(filter).exec(),
  ]);
  res.status(200).json({ success:true, data:{ items: items.map(t=>({
    id:String(t._id), plan:t.plan, amount:t.amount, currency:t.currency, status:t.status,
    paidAt:t.paidAt ?? null, subscriptionExpiresAt:t.subscriptionExpiresAt ?? null, createdAt:t.createdAt,
  })), pagination:{ page, limit, total, pages: Math.ceil(total/limit) } } });
};

export const getVendorSubscriptionStatus: RequestHandler = async (req, res) => {
  if (!req.auth) { res.status(401).json({ success:false, error:{code:"UNAUTHORIZED", message:"Authentication required."}}); return; }
  const expiresAt = req.auth.subscriptionExpiresAt;
  const premiumActive = req.auth.subscriptionPlan === "premium" && !!expiresAt && new Date(expiresAt).getTime() > Date.now();
  res.status(200).json({ success:true, data:{ plan:req.auth.subscriptionPlan, expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null, premiumActive } });
};