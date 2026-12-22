import type { Request, RequestHandler, Response } from "express";
import type { createAuth } from "../lib/auth.js";
import {
  getAdminDashboardStats,
  getCustomerDashboardStats,
  getVendorDashboardStats,
} from "../services/dashboard.service.js";

type Auth = ReturnType<typeof createAuth>;

const unauthorized = (res: Response): void => {
  res.status(401).json({
    success: false,
    error: { code: "UNAUTHORIZED", message: "Authentication required." },
  });
};

export const getCustomerDashboard: RequestHandler = async (req, res) => {
  if (!req.auth) {
    unauthorized(res);
    return;
  }
  const data = await getCustomerDashboardStats(req.auth.id);
  res.status(200).json({ success: true, data });
};

export const getVendorDashboard: RequestHandler = async (req, res) => {
  if (!req.auth) {
    unauthorized(res);
    return;
  }
  const data = await getVendorDashboardStats(req.auth);
  res.status(200).json({ success: true, data });
};

export const getAdminDashboard = (auth: Auth): RequestHandler =>
  async (_req, res) => {
    const data = await getAdminDashboardStats(auth);
    res.status(200).json({ success: true, data });
  };
