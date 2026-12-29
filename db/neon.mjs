import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

export function neonEnvironment({ DIRECT_URL, DB_APP_PASSWORD, DB_ADMIN_PASSWORD }) {
  const invalid = "Provide a direct Neon owner URL with a database name and TLS.";
  if (!DIRECT_URL || !URL.canParse(DIRECT_URL)) throw new Error(invalid);
  const url = new URL(DIRECT_URL);
  const database = decodeURIComponent(url.pathname.slice(1));
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !url.hostname.endsWith(".neon.tech") || url.hostname.split(".")[0].endsWith("-pooler") ||
      !url.username || !url.password || !database || database.includes("/") ||
      !["require", "verify-full"].includes(url.searchParams.get("sslmode"))) {
    throw new Error(invalid);
  }

  const ownerPassword = decodeURIComponent(url.password);
  const passwords = [DB_APP_PASSWORD, DB_ADMIN_PASSWORD];
  if (passwords.some((p) => !p || !/^[a-zA-Z0-9._~-]+$/.test(p)) ||
      new Set([ownerPassword, ...passwords]).size !== 3) {
    throw new Error("Provide distinct URL-safe DB_APP_PASSWORD and DB_ADMIN_PASSWORD in the Neon file.");
  }
  return {
    DB_HOST: url.hostname,
    DB_PORT: url.port || "5432",
    DB_NAME: database,
    DB_USER: decodeURIComponent(url.username),
    DB_PASSWORD: ownerPassword,
    DB_APP_PASSWORD,
    DB_ADMIN_PASSWORD,
    DB_SSL: "true",
  };
}

if (import.meta.main) {
  // Scope cloud credentials to one operation. Never forward them to tests or demo seeds.
  const [file, command, ...args] = process.argv.slice(2);
  const commands = ["db:migrate", "db:migrate:status", "db:drafts", "admin:create"];
  if (!commands.includes(command) || args.length !== (command === "admin:create" ? 2 : 0)) {
    throw new Error(`Usage: npm run db:neon -- <private-env-file> <${commands.join("|")}> [email name]`);
  }
  const settings = neonEnvironment(parseEnv(readFileSync(file, "utf8")));
  console.log(`Neon target ${settings.DB_HOST}/${settings.DB_NAME}`);
  execFileSync("npm", ["run", command, "--", ...args], {
    env: { ...process.env, ...settings },
    stdio: "inherit",
  });
}
