import type { Request, Response } from "express";

import { createApp } from "./app.js";
import { connectAuthDatabase } from "./config/auth-database.js";
import { connectDatabase } from "./config/database.js";
import { createAuth } from "./lib/auth.js";
import { restoreVercelApiPath } from "./utils/vercel-routing.js";

type App = ReturnType<typeof createApp>;

let appPromise: Promise<App> | undefined;

const initializeApp = async (): Promise<App> => {
  await Promise.all([connectDatabase(), connectAuthDatabase()]);
  return createApp(createAuth());
};

export const serverlessHandler = async (
  req: Request,
  res: Response
): Promise<void> => {
  if (!restoreVercelApiPath(req)) {
    res.status(400).json({
      success: false,
      error: {
        code: "INVALID_API_ROUTE",
        message: "Invalid API route.",
      },
    });
    return;
  }

  if (!appPromise) {
    appPromise = initializeApp().catch((error: unknown) => {
      appPromise = undefined;
      throw error;
    });
  }

  try {
    const app = await appPromise;
    app(req, res);
  } catch (error) {
    console.error("Serverless API initialization failed:", error);
    res.status(500).json({
      success: false,
      error: { message: "Internal server error" },
    });
  }
};
