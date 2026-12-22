import type { createAuth } from "../lib/auth.js";

export interface AdminBootstrapCredentials {
  name: string;
  email: string;
  password: string;
}

const readField = (record: object, field: string): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

export const initializeAdmin = async (
  auth: ReturnType<typeof createAuth>,
  credentials: AdminBootstrapCredentials
): Promise<"created" | "already-initialized"> => {
  const context = await auth.$context;
  const email = credentials.email.trim().toLowerCase();
  const existing = await context.internalAdapter.findUserByEmail(email, {
    includeAccounts: true,
  });

  if (existing) {
    const credentialAccount = existing.accounts.find(
      (account) => account.providerId === "credential"
    );
    const existingRole = readField(existing.user, "role");
    const passwordHash = credentialAccount
      ? readField(credentialAccount, "password")
      : null;

    if (
      existingRole !== "admin" ||
      typeof passwordHash !== "string" ||
      !await context.password.verify({
        password: credentials.password,
        hash: passwordHash,
      })
    ) {
      throw new Error(
        "The configured Admin email already belongs to a different account."
      );
    }

    return "already-initialized";
  }

  const passwordHash = await context.password.hash(credentials.password);
  const user = await context.internalAdapter.createUser(
    {
      name: credentials.name.trim(),
      email,
      emailVerified: true,
      role: "customer",
      isBlocked: false,
      subscriptionPlan: "free",
    },
    { method: "admin" }
  );

  try {
    await context.internalAdapter.linkAccount({
      userId: user.id,
      providerId: "credential",
      accountId: user.id,
      password: passwordHash,
    });

    await context.internalAdapter.updateUser(user.id, {
      role: "admin",
    });
  } catch (error) {
    try {
      await context.internalAdapter.deleteUser(user.id);
    } catch (cleanupError) {
      console.error("Failed to clean up incomplete Admin initialization:", cleanupError);
    }

    throw error;
  }

  return "created";
};
