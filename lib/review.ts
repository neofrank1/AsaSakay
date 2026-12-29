import type { DirectionDraft } from "@/lib/direction";

export type ReviewRecord = {
  key: string;
  title: string;
  source: string;
  verifiedOn: string | null;
  active: boolean;
  uses?: number;
};

export type DirectionReview = {
  draft: DirectionDraft;
  route: ReviewRecord;
  direction: ReviewRecord;
  stops: { point: ReviewRecord; link: ReviewRecord }[];
  today: string;
  version: string;
};

export type Operation = "verify" | "publish" | "deactivate";

export function reviewRecords(review: DirectionReview) {
  return [review.route, review.direction, ...review.stops.flatMap(({ point, link }) => [point, link])];
}

export function isVerified(record: ReviewRecord, today: string) {
  return !!record.verifiedOn && record.verifiedOn <= today;
}

export function reviewTargets(review: DirectionReview, operation: Operation, target: string) {
  const records = reviewRecords(review);
  if (target !== "all") return records.filter((item) => item.key === target);
  if (operation === "verify") return records.filter((item) => !isVerified(item, review.today));
  if (operation === "publish") return records.filter((item) => !item.active);
  return [];
}
