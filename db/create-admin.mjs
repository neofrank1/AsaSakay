import { randomBytes } from "node:crypto";
import { text } from "node:stream/consumers";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { betterAuth } from "better-auth/minimal";
import { transaction } from "./connection.mjs";

const email = process.argv[2]?.trim().toLowerCase();
const name = process.argv[3]?.trim();
if (!email || !name || process.stdin.isTTY) {
  throw new Error("Supply an email and display name, and pipe the password via stdin. See db/README.md.");
}
const password = (await text(process.stdin)).replace(/\r?\n$/, "");
if (password.length < 12 || password.length > 128 || /[\r\n]/.test(password)) {
  throw new Error("Use a single-line password of 12 to 128 characters.");
}

// This instance exists only in the owner CLI. Never expose its handler over HTTP.
await transaction(async (client) => {
  if (await client.user.findUnique({ where: { email } })) {
    throw new Error("That account already exists. No permissions were changed.");
  }
  const auth = betterAuth({
    database: prismaAdapter(client, { provider: "postgresql" }),
    baseURL: "http://localhost:3000",
    secret: randomBytes(32).toString("hex"),
    emailAndPassword: { enabled: true, autoSignIn: false, minPasswordLength: 12 },
    telemetry: { enabled: false },
  });
  const { user } = await auth.api.signUpEmail({ body: { email, name, password } });
  await client.user.update({ where: { id: user.id }, data: { isAdmin: true } });
});
console.log("Administrator created.");
