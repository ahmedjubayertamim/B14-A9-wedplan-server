export class CheckoutAlreadyPendingError extends Error {
  constructor() {
    super("A Premium checkout is already pending.");

    this.name = "CheckoutAlreadyPendingError";
  }
}

export const isDuplicateKeyError = (
  error: unknown
): boolean => {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
};