import "dotenv/config";
import { connectAuthDatabase, closeAuthDatabase } from "../config/auth-database.js";
import { env } from "../config/env.js";
import { createAuth } from "../lib/auth.js";
import { initializeAdmin } from "../services/admin-initializer.js";

const initialize = async (): Promise<void> => {
  if (!env.ADMIN_NAME || !env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    throw new Error(
      "Set ADMIN_NAME, ADMIN_EMAIL, and ADMIN_PASSWORD in the server environment."
    );
  }

  try {
    await connectAuthDatabase();

    const result = await initializeAdmin(createAuth(), {
      name: env.ADMIN_NAME,
      email: env.ADMIN_EMAIL,
      password: env.ADMIN_PASSWORD,
    });

    console.log(
      result === "created"
        ? "Admin account initialized."
        : "Admin account was already initialized."
    );
  } finally {
    await closeAuthDatabase();
  }
};

void initialize().catch((error: unknown) => {
  console.error("Admin initialization failed:", error);
  process.exitCode = 1;
});
