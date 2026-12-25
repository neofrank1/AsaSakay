// Test through TLS and inspect captured logs without printing any log contents.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { request } from "node:https";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import inventory from "../db/inventory/jtransit.json" with { type: "json" };

const compose = (...args) => execFileSync("docker",
  ["compose", "-f", "docker-compose.yml", "-f", "preview/compose.yml", ...args], { encoding: "utf8" });
const address = compose("port", "phone", "443").trim();
const ca = readFileSync(join(homedir(), ".local/state/asasakay/preview/phone.crt"));
const since = new Date().toISOString();

async function check(path, status, data) {
  const body = data && JSON.stringify(data);
  const response = await new Promise((resolve, reject) => {
    const req = request(`https://${address}${path}`, {
      ca, method: body ? "POST" : "GET", timeout: 15000,
      headers: body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {},
    }, resolve);
    req.on("error", reject);
    req.on("timeout", () => req.destroy(new Error("Preview timed out")));
    req.end(body);
  });
  assert.equal(response.statusCode, status, `${path} returned ${response.statusCode}`);
  if (body) assert.match(response.headers["cache-control"] ?? "", /no-store/);
  let content = "";
  for await (const chunk of response) content += chunk;
  return content;
}

assert.match(await check("/", 200), /href="\/routes"/);
const directory = await check("/routes", 200);
assert.match(directory, /Unverified/);
assert.doesNotMatch(directory, /plannerPin/);
const codes = Array.from(directory.matchAll(/<span class="route-code">([^<]+)<\/span>/g), (match) => match[1]);
assert.deepEqual(codes.sort(), inventory.routes.map(({ code }) => code).sort());
for (const path of ["/admin", "/api/admin/routes", "/api/auth/get-session", "/.env", "/routes/admin"]) await check(path, 404);
await check("/api/routes/nearby", 405);
await check("/api/directions/test-01-out", 404);
const probe = { latitude: 10.329718246, longitude: 123.937645813 };
const options = JSON.parse(await check("/api/routes/nearby", 200, probe));
assert.ok(Array.isArray(options));
await check("/api/routes/nearby", 400, { ...probe, radius: -1 });
assert.deepEqual(JSON.parse(await check("/api/routes/nearby", 200, { latitude: 0, longitude: 0.01 })), []);
await wait(1000);
const logs = compose("logs", "--no-color", "--since", since, "phone", "commuter", "db");
for (const coordinate of Object.values(probe)) {
  assert.ok(!logs.includes(String(coordinate)), "A location probe appeared in a service log");
}
console.log("TLS, public endpoints, admin isolation and log checks passed.");
console.log(`Unverified directory listings: ${codes.length}`);
console.log(`Nearby public options at the Mandaue test pin: ${options.length}`);
