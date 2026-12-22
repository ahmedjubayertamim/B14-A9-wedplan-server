import type { createAuth } from "../lib/auth.js";
import { HttpError } from "../utils/http-error.js";
import type { AdminUserQuery } from "../validators/admin-user.validator.js";

type Auth = ReturnType<typeof createAuth>;

type UserWhere = {
  field: string;
  operator: "eq" | "contains";
  value: string | boolean;
};

const readField = (record: object, field: string): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

const dateValue = (value: unknown): string | null => {
  if (value instanceof Date && Number.isFinite(value.getTime())) {
    return value.toISOString();
  }
  return null;
};

const formatAdminUser = (user: object) => ({
  id: String(readField(user, "id") ?? ""),
  name: String(readField(user, "name") ?? ""),
  email: String(readField(user, "email") ?? ""),
  image: typeof readField(user, "image") === "string"
    ? readField(user, "image")
    : null,
  role: readField(user, "role"),
  isBlocked: readField(user, "isBlocked") === true,
  businessName: typeof readField(user, "businessName") === "string"
    ? readField(user, "businessName")
    : null,
  subscriptionPlan: readField(user, "subscriptionPlan"),
  subscriptionExpiresAt: dateValue(readField(user, "subscriptionExpiresAt")),
  createdAt: dateValue(readField(user, "createdAt")),
});

const getUser = async (auth: Auth, userId: string) => {
  const { internalAdapter } = await auth.$context;
  const user = await internalAdapter.findUserById(userId);
  if (!user) {
    throw new HttpError(404, "USER_NOT_FOUND", "User account was not found.");
  }
  return { internalAdapter, user };
};

export const listAdminUsers = async (auth: Auth, query: AdminUserQuery) => {
  const { internalAdapter } = await auth.$context;
  const where: UserWhere[] = [];

  if (query.search) {
    where.push({
      field: query.searchField,
      operator: "contains",
      value: query.search,
    });
  }
  if (query.role) {
    where.push({ field: "role", operator: "eq", value: query.role });
  }
  if (query.blocked !== undefined) {
    where.push({ field: "isBlocked", operator: "eq", value: query.blocked });
  }

  const limit = query.limit;
  const offset = (query.page - 1) * limit;
  const [users, total] = await Promise.all([
    internalAdapter.listUsers(
      limit,
      offset,
      { field: "createdAt", direction: "desc" },
      where.length ? where : undefined
    ),
    internalAdapter.countTotalUsers(where.length ? where : undefined),
  ]);

  return {
    items: users.map(formatAdminUser),
    pagination: {
      page: query.page,
      limit,
      total,
      pages: Math.ceil(total / limit),
    },
  };
};

export const getAdminUser = async (auth: Auth, userId: string) => {
  const { user } = await getUser(auth, userId);
  return formatAdminUser(user);
};

export const setAdminUserBlocked = async (
  auth: Auth,
  userId: string,
  blocked: boolean
) => {
  const { internalAdapter, user } = await getUser(auth, userId);
  const role = readField(user, "role");

  if (role === "admin") {
    throw new HttpError(
      403,
      "ADMIN_ACCOUNT_PROTECTED",
      "Admin accounts cannot be blocked or modified through this endpoint."
    );
  }
  if (role !== "customer" && role !== "vendor") {
    throw new HttpError(
      403,
      "USER_ROLE_NOT_MANAGEABLE",
      "Only Customer and Vendor accounts can be managed here."
    );
  }

  if (blocked) {
    await internalAdapter.updateUser(userId, { isBlocked: true });
    await internalAdapter.deleteUserSessions(userId);
  } else {
    await internalAdapter.updateUser(userId, { isBlocked: false });
  }

  const updatedUser = await internalAdapter.findUserById(userId);
  if (!updatedUser) {
    throw new HttpError(404, "USER_NOT_FOUND", "User account was not found.");
  }
  return formatAdminUser(updatedUser);
};
