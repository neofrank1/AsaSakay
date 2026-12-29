import { findNearbyBoardings } from "@/lib/server/routes";
import type { SearchScope } from "@/lib/server/routes";

const defaultRadius = 300;
const maxRadius = 2000;

function isCoordinate(value: unknown, limit: number): value is number {
  return typeof value === "number" && Math.abs(value) <= limit;
}

export async function nearbyResponse(request: Request, scope: SearchScope) {
  const headers = { "Cache-Control": scope === "preview" ? "private, no-store" : "no-store" };
  const body: unknown = await request.json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return Response.json({ error: "Expected a JSON object." }, { status: 400, headers });
  }

  const { latitude, longitude, radius = defaultRadius, destination = "" } =
    body as Record<string, unknown>;
  if (!isCoordinate(latitude, 90) || !isCoordinate(longitude, 180)) {
    return Response.json({ error: "Invalid latitude or longitude." }, { status: 400, headers });
  }
  if (typeof radius !== "number" || !(radius > 0 && radius <= maxRadius)) {
    return Response.json(
      { error: `Radius must be positive and at most ${maxRadius} meters.` },
      { status: 400, headers },
    );
  }
  if (typeof destination !== "string" || destination.includes("\0")) {
    return Response.json({ error: "Invalid destination." }, { status: 400, headers });
  }

  try {
    const boardings = await findNearbyBoardings({
      latitude, longitude, radius, destination: destination.trim() || null,
    }, scope);
    return Response.json(boardings, { headers });
  } catch {
    return Response.json({ error: "Nearby search unavailable." }, { status: 503, headers });
  }
}
