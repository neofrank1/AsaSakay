import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { getPrisma } from "@/lib/server/db";
import { DraftConflict, readDirection } from "@/lib/server/directions";
import { isVerified, reviewRecords, reviewTargets } from "@/lib/review";
import { needsReviewDetails } from "@/lib/direction";
import type { DirectionReview, ReviewRecord } from "@/lib/review";

type Status = { active: boolean; verifiedOn: Date | null; source: string };

function record(key: string, title: string, row: Status): ReviewRecord {
  return { key, title, source: row.source, active: row.active,
    verifiedOn: row.verifiedOn?.toISOString().slice(0, 10) ?? null };
}

async function snapshot(tx: Prisma.TransactionClient, id: string): Promise<DirectionReview | null> {
  const draft = await readDirection(id, tx);
  if (!draft) return null;
  const data = await tx.routeDirection.findUniqueOrThrow({
    where: { id },
    include: {
      route: true,
      boardings: {
        orderBy: { sequence: "asc" },
        include: { point: { include: { _count: { select: { boardings: true } } } } },
      },
    },
  });
  const [{ today }] = await tx.$queryRaw<{ today: string }[]>`SELECT CURRENT_DATE::text AS today`;
  const review = {
    draft, today,
    route: record("route", `${draft.code} · ${data.route.name}`, data.route),
    direction: record("direction", `${draft.label} → ${draft.destination}`, data),
    stops: data.boardings.map((link) => ({
      point: {
        ...record(`point:${link.pointId}`, link.point.name, link.point),
        uses: link.point._count.boardings,
      },
      link: record(`link:${link.pointId}`, `Stop ${link.sequence} · ${link.point.name}`, link),
    })),
  };
  // Bind confirmation to the exact map, evidence, stop order and sharing seen by the reviewer.
  const version = createHash("sha256").update(JSON.stringify(review)).digest("hex");
  return { ...review, version };
}

export function readReview(id: string) {
  return getPrisma("admin").$transaction((tx) => snapshot(tx, id), { isolationLevel: "RepeatableRead" });
}

type Change = {
  id: string;
  version: string;
  target: string;
} & (
  | { operation: "verify"; source: string; verifiedOn: string }
  | { operation: "publish" | "deactivate" }
);

export function parseReview(body: Record<string, unknown>): Change | null {
  const { id, version, operation, target, source, verifiedOn } = body;
  if (typeof id !== "string" || !id.trim() || id.length > 200 || id.includes("\0") ||
      typeof version !== "string" || !/^[a-f0-9]{64}$/.test(version) ||
      typeof target !== "string" || !target || target.length > 206 ||
      (operation !== "verify" && operation !== "publish" && operation !== "deactivate")) return null;
  if (operation !== "verify") return { id, version, operation, target };
  if (typeof source !== "string" || !source.trim() || source.length > 500 || source.includes("\0") ||
      typeof verifiedOn !== "string" || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(verifiedOn) ||
      !Number.isFinite(Date.parse(verifiedOn)) || new Date(verifiedOn).toISOString().slice(0, 10) !== verifiedOn) {
    return null;
  }
  return { id, version, operation, target, source: source.trim(), verifiedOn };
}

export function applyReview(change: Change) {
  return getPrisma("admin").$transaction(async (tx) => {
    const { id, version, operation, target } = change;
    const review = await snapshot(tx, id);
    if (!review || review.version !== version) {
      throw new DraftConflict("The inventory changed. Reopen this review before continuing.");
    }
    if (operation !== "deactivate" &&
        needsReviewDetails(review.draft.code, review.draft, review.draft.stops.map((stop) => stop.side))) {
      throw new DraftConflict("Confirm the direction label, destination, boarding points and sides before review.");
    }
    const targets = reviewTargets(review, operation, target);
    if (!targets.length) throw new DraftConflict("No matching records to update.");
    if (operation === "verify") {
      if (change.verifiedOn > review.today) throw new DraftConflict("Use a verification date through today.");
      if (targets.some((row) => row.active || isVerified(row, review.today))) {
        throw new DraftConflict("Only unverified drafts can be verified.");
      }
    } else if (operation === "publish") {
      const required = target === "all" ? reviewRecords(review) : targets;
      if (targets.some((row) => row.active) || required.some((row) => !isVerified(row, review.today))) {
        throw new DraftConflict("Verify each selected record before publication.");
      }
    } else if (targets.some((row) => !row.active)) {
      throw new DraftConflict("This record is already inactive.");
    }

    const data = operation === "verify"
      ? { source: change.source, verifiedOn: new Date(change.verifiedOn), active: false }
      : { active: operation === "publish" };
    const keys = new Set(targets.map((row) => row.key));
    if (keys.has("route")) await tx.route.update({ where: { code: review.draft.code }, data });
    if (keys.has("direction")) await tx.routeDirection.update({ where: { id }, data });
    const selectedIds = (prefix: string) => targets
      .filter((row) => row.key.startsWith(prefix))
      .map((row) => row.key.slice(prefix.length));
    const points = selectedIds("point:");
    const links = selectedIds("link:");
    if (points.length) await tx.boardingPoint.updateMany({ where: { id: { in: points } }, data });
    if (links.length) await tx.routeBoardingPoint.updateMany({
      where: { directionId: id, pointId: { in: links } }, data,
    });
    return snapshot(tx, id);
  }, { isolationLevel: "Serializable" });
}
