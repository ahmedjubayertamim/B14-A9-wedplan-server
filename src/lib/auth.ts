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
  signUpInputSchema,
} from "../validators/auth.validator.js";

type AuthOverrides = Pick<
  BetterAuthOptions,
  "baseURL" | "database" | "plugins" | "secret"
>;

const normalizeRole = (value: unknown): "customer" | "vendor" =>
  value === "vendor" ? "vendor" : "customer";

const readField = (record: object, field: string): unknown =>
  Object.getOwnPropertyDescriptor(record, field)?.value;

export const createAuth = (overrides: AuthOverrides = {}) => {
  return betterAuth({
    appName: "WedPlan",

    baseURL: overrides.baseURL ?? env.BETTER_AUTH_URL,

    secret: overrides.secret ?? env.BETTER_AUTH_SECRET,

    database: overrides.database ?? mongodbAdapter(getAuthDatabase()),

    emailAndPassword: {
      enabled: true,
      minPasswordLength: 8,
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
      },
    },

    databaseHooks: {
      user: {
        create: {
          before: async (user, context) => {
            let role = "customer";

            if (context?.path === "/sign-up/email") {
              role = normalizeRole(user.role);
            } else if (context?.path.includes("/callback/")) {
              const oauthState = await getOAuthState();
              role = oauthRoleFromServerContext(oauthState?.serverContext);
            }

            return {
              data: {
                ...user,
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

            const user = await context.context.internalAdapter.findUserById(
              session.userId
            );

            if (user && readField(user, "isBlocked") === true) {
              throw new APIError("FORBIDDEN", {
                message: "This account has been blocked.",
              });
            }
          },
        },
      },
    },

    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/update-user") {
          const protectedFields = [
            "role",
            "isBlocked",
            "subscriptionPlan",
            "subscriptionExpiresAt",
          ];

          if (protectedFields.some((field) => ctx.body?.[field] !== undefined)) {
            throw new APIError("FORBIDDEN", {
              message: "Protected account fields cannot be changed.",
            });
          }

          const validation = profileUpdateSchema.safeParse(ctx.body);

          if (!validation.success) {
            throw new APIError("BAD_REQUEST", {
              message: validation.error.issues[0]?.message
                ?? "Profile details are invalid.",
            });
          }

          ctx.body = validation.data;
          return;
        }

        if (ctx.path === "/sign-in/social") {
          const requestedRole = ctx.body?.additionalData?.role;
          const validation = oauthRoleSchema.safeParse(
            requestedRole === undefined ? "customer" : requestedRole
          );

          if (!validation.success) {
            throw new APIError("BAD_REQUEST", {
              message: "OAuth registration role must be customer or vendor.",
            });
          }

          await addOAuthServerContext({
            wedPlanRole: validation.data,
          });
          return;
        }

        if (ctx.path !== "/sign-up/email") {
          return;
        }

        const validation = signUpInputSchema.safeParse(ctx.body);

        if (!validation.success) {
          throw new APIError("BAD_REQUEST", {
            message: validation.error.issues[0]?.message
              ?? "Registration details are invalid.",
          });
        }

        ctx.body.role = validation.data.role;
      }),
    },

    socialProviders: env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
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
          rotationInterval: 30 * 24 * 60 * 60,
        },
        jwt: {
          issuer: env.BETTER_AUTH_URL,
          audience: env.BETTER_AUTH_URL,
          expirationTime: "15m",
          definePayload: (session) => ({
            email: session.user.email,
            role: session.user.role,
            isBlocked: session.user.isBlocked,
            subscriptionPlan: session.user.subscriptionPlan,
          }),
        },
      }),
    ],

    trustedOrigins: [
      env.CLIENT_URL,
    ],
  });
};
