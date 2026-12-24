import { betterAuth, type BetterAuthOptions } from "better-auth";

import {
  addOAuthServerContext,
  APIError,
  createAuthMiddleware,
  getOAuthState,
} from "better-auth/api";

import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";

import { getAuthDatabase } from "../config/auth-database.js";
import { env } from "../config/env.js";

import {
  oauthRoleSchema,
  oauthRoleFromServerContext,
  profileUpdateSchema,
  resetPasswordInputSchema,
  signUpInputSchema,
} from "../validators/auth.validator.js";
import { sendPasswordResetEmail } from "../modules/email/password-reset-email.service.js";
import { PASSWORD_RESET_TOKEN_TTL_SECONDS } from "../modules/email/password-reset-email.js";

type AuthOverrides = Pick<
  BetterAuthOptions,
  "baseURL" | "database" | "plugins" | "secret" | "rateLimit"
>;

const normalizeRole = (
  value: unknown
): "customer" | "vendor" =>
  value === "vendor" ? "vendor" : "customer";

const readField = (
  record: object,
  field: string
): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

// Account fields that cannot be modified by clients.
const PROTECTED_ACCOUNT_FIELDS = [
  "role",
  "isBlocked",
  "subscriptionPlan",
  "subscriptionExpiresAt",
  "stripeSubscriptionId",
  "stripeSubscriptionTransactionId",
] as const;

// Registration allows role selection but does not
// allow clients to assign subscription privileges.
const PROTECTED_REGISTRATION_FIELDS = [
  "isBlocked",
  "subscriptionPlan",
  "subscriptionExpiresAt",
  "stripeSubscriptionId",
  "stripeSubscriptionTransactionId",
] as const;

export const createAuth = (
  overrides: AuthOverrides = {}
) => {
  return betterAuth({
    appName: "WedPlan",

    baseURL:
      overrides.baseURL ?? env.BETTER_AUTH_URL,

    secret:
      overrides.secret ?? env.BETTER_AUTH_SECRET,

    database:
      overrides.database ??
      mongodbAdapter(getAuthDatabase()),

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: PASSWORD_RESET_TOKEN_TTL_SECONDS,
      // Always registered so request-password-reset returns the same generic
      // response for known and unknown accounts even before email credentials
      // are configured.
      sendResetPassword: sendPasswordResetEmail,
    },

    // Database-backed rate limiting works across serverless instances.
    // Disabled by default in isolated test suites; dedicated security tests
    // explicitly enable it with tight rules.
    rateLimit: overrides.rateLimit ?? {
      enabled: env.NODE_ENV !== "test",
      storage: "database",
      window: 10,
      max: 100,
      customRules: {
        "/request-password-reset": {
          window: 15 * 60,
          max: 5,
        },
        "/reset-password": {
          window: 15 * 60,
          max: 10,
        },
      },
    },

    user: {
      additionalFields: {
        role: {
          type: "string",
          required: true,
          defaultValue: "customer",
          input: true,
        },

        isBlocked: {
          type: "boolean",
          required: true,
          defaultValue: false,
          input: false,
        },

        businessName: {
          type: "string",
          required: false,
          input: true,
        },

        subscriptionPlan: {
          type: "string",
          required: true,
          defaultValue: "free",
          input: false,
        },

        subscriptionExpiresAt: {
          type: "date",
          required: false,
          input: false,
        },

        // Internal Stripe subscription identity.
        stripeSubscriptionId: {
          type: "string",
          required: false,
          input: false,
          returned: false,
        },

        // Original successful Checkout transaction.
        stripeSubscriptionTransactionId: {
          type: "string",
          required: false,
          input: false,
          returned: false,
        },
      },
    },

    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            let role = "customer";

            if (context?.path === "/sign-up/email") {
              role = normalizeRole(user.role);
            } else if (
              context?.path.includes("/callback/")
            ) {
              const oauthState = await getOAuthState();

              role = oauthRoleFromServerContext(
                oauthState?.serverContext
              );
            }

            // Remove protected subscription information
            // before creating a new account.
            const safeUser = { ...user };

            for (
              const field of PROTECTED_REGISTRATION_FIELDS
            ) {
              Reflect.deleteProperty(safeUser, field);
            }

            return {
              data: {
                ...safeUser,

                role,

                isBlocked: false,

                subscriptionPlan: "free",
              },
            };
          },
        },
      },

      session: {
        create: {
          before: async (session, context) => {
            if (!context) {
              return;
            }

            const user =
              await context.context.internalAdapter.findUserById(
                session.userId
              );

            if (
              user &&
              readField(user, "isBlocked") === true
            ) {
              throw new APIError("FORBIDDEN", {
                message:
                  "This account has been blocked.",
              });
            }
          },
        },
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/reset-password") {
          const validation =
            resetPasswordInputSchema.safeParse(ctx.body);

          if (!validation.success) {
            throw new APIError("BAD_REQUEST", {
              message:
                validation.error.issues[0]?.message ??
                "Password details are invalid.",
            });
          }

          ctx.body = validation.data;
          return;
        }

        // Protect account privileges and subscription
        // identity during profile updates.
        if (ctx.path === "/update-user") {
          const hasProtectedFields =
            PROTECTED_ACCOUNT_FIELDS.some(
              (field) =>
                ctx.body?.[field] !== undefined
            );

          if (hasProtectedFields) {
            throw new APIError("FORBIDDEN", {
              message:
                "Protected account fields cannot be changed.",
            });
          }

          const validation =
            profileUpdateSchema.safeParse(ctx.body);

          if (!validation.success) {
            throw new APIError("BAD_REQUEST", {
              message:
                validation.error.issues[0]?.message ??
                "Profile details are invalid.",
            });
          }

          ctx.body = validation.data;

          return;
        }

        // Validate public Google OAuth role selection.
        if (ctx.path === "/sign-in/social") {
          const requestedRole =
            ctx.body?.additionalData?.role;

          const validation =
            oauthRoleSchema.safeParse(
              requestedRole === undefined
                ? "customer"
                : requestedRole
            );

          if (!validation.success) {
            throw new APIError("BAD_REQUEST", {
              message:
                "OAuth registration role must be customer or vendor.",
            });
          }

          await addOAuthServerContext({
            wedPlanRole: validation.data,
          });

          return;
        }

        // Remaining validation applies only to
        // email registration.
        if (ctx.path !== "/sign-up/email") {
          return;
        }

        // Reject attempts to assign protected fields
        // during public registration.
        const hasProtectedRegistrationFields =
          PROTECTED_REGISTRATION_FIELDS.some(
            (field) =>
              ctx.body?.[field] !== undefined
          );

        if (hasProtectedRegistrationFields) {
          throw new APIError("FORBIDDEN", {
            message:
              "Protected account fields cannot be assigned during registration.",
          });
        }

        const validation =
          signUpInputSchema.safeParse(ctx.body);

        if (!validation.success) {
          throw new APIError("BAD_REQUEST", {
            message:
              validation.error.issues[0]?.message ??
              "Registration details are invalid.",
          });
        }

        // Only validated Customer or Vendor roles
        // are accepted during public registration.
        ctx.body.role = validation.data.role;
      }),
    },

    socialProviders:
      env.GOOGLE_CLIENT_ID &&
      env.GOOGLE_CLIENT_SECRET
        ? {
            google: {
              clientId: env.GOOGLE_CLIENT_ID,

              clientSecret: env.GOOGLE_CLIENT_SECRET,

              prompt: "select_account",
            },
          }
        : {},

    plugins: [
      ...(overrides.plugins ?? []),

      jwt({
        jwks: {
          keyPairConfig: {
            alg: "EdDSA",
            crv: "Ed25519",
          },

          rotationInterval:
            30 * 24 * 60 * 60,
        },

        jwt: {
          issuer: env.BETTER_AUTH_URL,

          audience: env.BETTER_AUTH_URL,

          expirationTime: "15m",

          definePayload: (session) => ({
            email: session.user.email,

            role: session.user.role,

            isBlocked: session.user.isBlocked,

            subscriptionPlan:
              session.user.subscriptionPlan,
          }),
        },
      }),
    ],

    trustedOrigins: [
      env.CLIENT_URL,
    ],
  });
};