import "server-only";
import { prismaAdapter } from "@better-auth/prisma-adapter";
import { betterAuth } from "better-auth/minimal";
import { getPrisma } from "@/lib/server/db";

export function authOrigin() {
  const baseURL = process.env.BETTER_AUTH_URL;
  if (!baseURL) throw new Error("BETTER_AUTH_URL is required");
  return new URL(baseURL).origin;
}

function createAuth() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32) throw new Error("Set a random BETTER_AUTH_SECRET of at least 32 characters");
  return betterAuth({
    appName: "AsaSakay",
    baseURL: authOrigin(),
    secret,
    database: prismaAdapter(getPrisma("admin"), { provider: "postgresql" }),
    emailAndPassword: { enabled: true, disableSignUp: true, minPasswordLength: 12 },
    session: { expiresIn: 8 * 60 * 60, disableSessionRefresh: true },
    rateLimit: { enabled: true },
    telemetry: { enabled: false },
  });
}

let auth: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  return auth ??= createAuth();
}

export async function adminAccess(headers: Headers) {
  const session = await getAuth().api.getSession({ headers });
  if (!session) return { status: 401 } as const;

  // Recheck the current grant even when a session cookie is still valid.
  const user = await getPrisma("admin").user.findUnique({
    where: { id: session.user.id },
    select: { name: true, isAdmin: true },
  });
  if (!user?.isAdmin) return { status: 403 } as const;
  return { status: 200, name: user.name } as const;
}
