import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/server/auth";

// Keep the browser surface limited to the two operations used by /admin.
export async function POST(request: Request) {
  const path = new URL(request.url).pathname;
  if (path !== "/api/auth/sign-in/email" && path !== "/api/auth/sign-out") {
    return new Response(null, { status: 404 });
  }
  return toNextJsHandler(getAuth()).POST(request);
}
