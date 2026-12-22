import "dotenv/config";

import mongoose from "mongoose";
import { createApp } from "./app.js";
import { env } from "./config/env.js";
import { connectDatabase } from "./config/database.js";
import {
  connectAuthDatabase,
  closeAuthDatabase,
} from "./config/auth-database.js";
import { createAuth } from "./lib/auth.js";

const startServer = async (): Promise<void> => {
  try {
    await connectDatabase();
    await connectAuthDatabase();

    const auth = createAuth();
    const app = createApp(auth);

    const server = app.listen(env.PORT, () => {
      console.log(`WedPlan API running on port ${env.PORT}`);
      console.log(`Environment: ${env.NODE_ENV}`);
      console.log("Better Auth initialized successfully.");
    });

    let shuttingDown = false;

    const shutdown = (signal: string): void => {
      if (shuttingDown) return;
      shuttingDown = true;

      console.log(`${signal} received. Shutting down...`);

      server.close(async () => {
        try {
          await Promise.all([
            mongoose.disconnect(),
            closeAuthDatabase(),
          ]);

          console.log("Database connections closed.");
          process.exit(0);
        } catch (error) {
          console.error("Shutdown failed:", error);
          process.exit(1);
        }
      });
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
  } catch (error) {
    console.error("Server startup failed:", error);

    await Promise.allSettled([
      mongoose.disconnect(),
      closeAuthDatabase(),
    ]);

    process.exit(1);
  }
};

void startServer();
