import "server-only";
import { getPrisma } from "@/lib/server/db";
import { needsReviewDetails } from "@/lib/direction";

export async function listRoutes() {
  const db = getPrisma("admin");
  const publishedCounts = db.publishedBoarding.groupBy({ by: ["directionId"], _count: { pointId: true } });
  const [routes, published] = await db.$transaction([
    db.route.findMany({
      orderBy: { code: "asc" },
      include: {
        directions: {
          orderBy: { label: "asc" },
          select: {
            id: true, label: true, destination: true,
            boardings: {
              orderBy: { sequence: "asc" },
              select: { point: { select: { name: true, boardingSide: true } } },
            },
          },
        },
      },
    }),
    publishedCounts,
  ], { isolationLevel: "RepeatableRead" });

  const counts = new Map(published.map((row) => [row.directionId, row._count.pointId]));
  return routes.map((route) => ({
    ...route,
    verifiedOn: route.verifiedOn?.toISOString().slice(0, 10) ?? null,
    directions: route.directions.map((direction) => ({
      ...direction, publicStops: counts.get(direction.id) ?? 0,
      needsDetails: needsReviewDetails(route.code, direction, direction.boardings.map(({ point }) => point.boardingSide)),
    })),
    published: route.directions.reduce((sum, direction) => sum + (counts.get(direction.id) ?? 0), 0),
  }));
}

export type InventoryRoute = Awaited<ReturnType<typeof listRoutes>>[number];

function validText(value: unknown, limit: number): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= limit && !value.includes("\0");
}

export function parseChange(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const { action, code, name, source } = value as Record<string, unknown>;
  if (!validText(code, 40)) return null;
  if (action === "deactivate") return { action, code: code.trim() } as const;
  if (action !== "create" && action !== "edit") return null;
  if (!validText(name, 160) || !validText(source, 500)) return null;
  return { action, code: code.trim(), name: name.trim(), source: source.trim() } as const;
}

export async function changeRoute(change: NonNullable<ReturnType<typeof parseChange>>) {
  const db = getPrisma("admin");
  const where = { code: change.code };
  if (change.action === "deactivate") {
    await db.route.update({ where, data: { active: false } });
    return;
  }
  const details = { name: change.name, source: change.source };
  if (change.action === "create") {
    await db.route.create({ data: { ...where, ...details, active: false } });
    return;
  }
  // Material edits always withdraw the route until a separate review.
  await db.route.update({ where, data: { ...details, active: false, verifiedOn: null } });
}
