import "dotenv/config";
import { connectAuthDatabase, closeAuthDatabase } from "./src/config/auth-database.js";
import { createAuth } from "./src/lib/auth.js";

const main = async () => {
  await connectAuthDatabase();
  try {
    const auth = createAuth();
    const { internalAdapter, password } = await auth.$context;
    const found = await internalAdapter.findUserByEmail("aj960898@gmail.com", { includeAccounts: true });
    if (!found) {
      console.log("NOT FOUND");
      return;
    }
    console.log("NAME", found.user.name, "ROLE", found.user.role, "IMAGE", found.user.image);
    const cred = found.accounts.find((a) => a.providerId === "credential");
    const hash = cred ? Object.getOwnPropertyDescriptor(cred, "password")?.value : null;
    console.log(
      "HAS_CREDENTIAL",
      Boolean(cred),
      "PASSWORD_MATCHES_REQUESTED",
      typeof hash === "string"
        ? await password.verify({ password: "GOC-jubayer1118@", hash })
        : false
    );
  } finally {
    await closeAuthDatabase();
  }
};

void main();
