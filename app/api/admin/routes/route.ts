import { Prisma } from "@/generated/prisma/client";
import { adminAccess, authOrigin } from "@/lib/server/auth";
import { changeRoute, listRoutes, parseChange } from "@/lib/server/admin-routes";
import { DraftConflict, readDirection, saveDirection } from "@/lib/server/directions";
import { applyReview, parseReview, readReview } from "@/lib/server/review";
import { getPrisma } from "@/lib/server/db";
import { importJTransit, jTransitListing } from "@/lib/server/jtransit";
import { validateDirection } from "@/lib/direction";
import type { DirectionDraft } from "@/lib/direction";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

async function handle(request: Request) {
  try {
    const access = await adminAccess(request.headers);
    if (access.status !== 200) {
      return json({ error: access.status === 401 ? "Sign in required." : "Admin access required." }, access.status);
    }
    if (request.method !== "POST") {
      const params = new URL(request.url).searchParams;
      const code = params.get("jtransit");
      if (code !== null) {
        const listing = jTransitListing(code);
        return listing ? json(listing) : json({ error: "Listing not found." }, 404);
      }
      const id = params.get("directionId");
      if (id === null) return json(await listRoutes());
      if (!id || id.length > 200 || id.includes("\0")) return json({ error: "Invalid direction ID." }, 400);
      const direction = params.get("review") === "1" ? await readReview(id) : await readDirection(id);
      return direction ? json(direction) : json({ error: "Direction not found." }, 404);
    }
    if (request.headers.get("origin") !== authOrigin()) return json({ error: "Invalid origin." }, 403);
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
      return json({ error: "JSON required." }, 415);
    }
    const body = await request.json().catch(() => null);
    if (body?.action === "importJTransit") {
      if (Object.keys(body).length !== 1) return json({ error: "Use the saved JTransit inventory." }, 400);
      return json(await importJTransit(getPrisma("admin")));
    }
    if (body?.action === "review") {
      const change = parseReview(body);
      if (!change) return json({ error: "Check the review, source and verification date." }, 400);
      return json(await applyReview(change));
    }
    if (body?.action === "saveDirection") {
      const error = validateDirection(body.draft);
      if (error) return json({ error }, 400);
      const draft = body.draft as DirectionDraft;
      return json({ id: await saveDirection(draft) }, draft.id ? 200 : 201);
    }
    const change = parseChange(body);
    if (!change) return json({ error: "Check the route code, name and source." }, 400);
    await changeRoute(change);
    return json({ code: change.code }, change.action === "create" ? 201 : 200);
  } catch (error) {
    if (error instanceof DraftConflict) return json({ error: error.message }, 409);
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      if (error.code === "P2034") return json({ error: "Concurrent edit. Reload before saving." }, 409);
      if (error.code === "P2010") {
        const adapter = error.meta?.driverAdapterError as { cause?: { originalCode?: string } } | undefined;
        const code = adapter?.cause?.originalCode ?? error.meta?.code;
        if (code === "23505") return json({ error: "Use a distinct label for each direction." }, 409);
        if (code === "23503") return json({ error: "Route not found." }, 404);
        if (code === "23514") return json({ error: "Check your path and stop locations." }, 400);
      }
      if (error.code === "P2002") return json({ error: "This route code already exists." }, 409);
      if (error.code === "P2025") return json({ error: "Route not found." }, 404);
    }
    return json({ error: "Route inventory unavailable." }, 503);
  }
}

export const GET = handle;
export const POST = handle;
