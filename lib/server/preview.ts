import "server-only";
import { authOrigin } from "@/lib/server/auth";

export function localPreviewEnabled(headers: Headers) {
  if (process.env.NODE_ENV !== "development" || !process.env.BETTER_AUTH_URL) return false;
  const local = new URL(authOrigin());
  return ["localhost", "127.0.0.1", "[::1]"].includes(local.hostname) &&
    headers.get("host") === local.host &&
    (!headers.has("origin") || headers.get("origin") === local.origin);
}

export function homepageScope(headers: Headers) {
  return process.env.LOCAL_ROUTE_DEMO === "true" && localPreviewEnabled(headers) ? "demo" : "public";
}
