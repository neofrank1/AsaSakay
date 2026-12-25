import { Prisma } from "@/generated/prisma/client";
import { adminAccess, authOrigin } from "@/lib/server/auth";
import { changeRoute, listRoutes, parseChange } from "@/lib/server/admin-routes";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function handle(request: Request) {
  try {
    const access = await adminAccess(request.headers);
    if (access.status !== 200) {
      return json({ error: access.status === 401 ? "Sign in required." : "Admin access required." }, access.status);
    }
    if (request.method !== "POST") return json(await listRoutes());
    if (request.headers.get("origin") !== authOrigin()) return json({ error: "Invalid origin." }, 403);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return json({ error: "JSON required." }, 415);
    }
    const change = parseChange(await request.json().catch(() => null));
    if (!change) return json({ error: "Check the route code, name and source." }, 400);
    await changeRoute(change);
    return json({ code: change.code }, change.action === "create" ? 201 : 200);
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2002") return json({ error: "This route code already exists." }, 409);
      if (error.code === "P2025") return json({ error: "Route not found." }, 404);
    }
    return json({ error: "Route inventory unavailable." }, 503);
  }
}

export const GET = handle;
export const POST = handle;
