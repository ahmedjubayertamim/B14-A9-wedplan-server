import type { AuthenticatedUser } from "../types/auth.js";

export const isResourceOwner = (
  resourceOwnerId: string,
  user: Pick<AuthenticatedUser, "id"> | undefined
): boolean => user?.id === resourceOwnerId;
