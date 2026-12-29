import assert from "node:assert/strict";
import { test } from "node:test";
import { neonEnvironment } from "../neon.mjs";

const settings = {
  DIRECT_URL: "postgresql://owner:p%40ss@ep-example.ap-southeast-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require",
  DB_APP_PASSWORD: "public-test",
  DB_ADMIN_PASSWORD: "admin-test",
};

test("Neon jobs use the direct owner and distinct runtime credentials over TLS", () => {
  assert.deepEqual(neonEnvironment(settings), {
    DB_HOST: "ep-example.ap-southeast-1.aws.neon.tech",
    DB_PORT: "5432",
    DB_NAME: "neondb",
    DB_USER: "owner",
    DB_PASSWORD: "p@ss",
    DB_APP_PASSWORD: "public-test",
    DB_ADMIN_PASSWORD: "admin-test",
    DB_SSL: "true",
  });
});

test("invalid Neon settings fail without using Docker credentials", () => {
  const url = settings.DIRECT_URL;
  for (const DIRECT_URL of [
    undefined, "bad-url", url.replace("example.", "example-pooler."),
    url.replace("neon.tech", "neon.tech.invalid"), url.replace("require", "disable"),
    url.replace("p%40ss", ""), url.replace("neondb", ""),
  ]) {
    assert.throws(() => neonEnvironment({ ...settings, DIRECT_URL }), /direct Neon/);
  }
  for (const DB_ADMIN_PASSWORD of [undefined, "", settings.DB_APP_PASSWORD]) {
    assert.throws(() => neonEnvironment({ ...settings, DB_ADMIN_PASSWORD }), /distinct/);
  }
});
