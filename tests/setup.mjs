import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { randomBytes } from "node:crypto";

const { DB_HOST = "127.0.0.1", DB_PORT = "5432", DB_NAME, DB_APP_PASSWORD, DB_ADMIN_PASSWORD } = process.env;
assert.equal(DB_NAME, "asasakay_test", "Use the dedicated asasakay_test database only");
assert.ok(DB_APP_PASSWORD && DB_ADMIN_PASSWORD);
const host = `${DB_HOST}:${DB_PORT}/${DB_NAME}`;
process.env.DATABASE_URL = `postgresql://asasakay_app:${encodeURIComponent(DB_APP_PASSWORD)}@${host}`;
process.env.ADMIN_DATABASE_URL = `postgresql://asasakay_admin:${encodeURIComponent(DB_ADMIN_PASSWORD)}@${host}`;
process.env.BETTER_AUTH_URL = "http://localhost:3000";
process.env.BETTER_AUTH_SECRET = randomBytes(32).toString("hex");

// Resolve the project's TypeScript alias when running handlers outside Next.js.
registerHooks({
  resolve(name, context, next) {
    const url = name.startsWith("@/") ? new URL(`../${name.slice(2)}.ts`, import.meta.url).href : name;
    return next(url, context);
  },
});
