export type Coordinate = [longitude: number, latitude: number];

export const unconfirmedDestination = "Destination unconfirmed";
export const unconfirmedSide = "Boarding side unconfirmed";

export function lugarDirectionId(code: string) {
  return `lugar-cebu:${code}`;
}

export function isOsmDirection(id: string | null | undefined) {
  return !!id && /^osm:relation:\d+$/.test(id);
}

export function needsReviewDetails(code: string, direction: {
  id: string | null; label: string; destination: string;
}, sides: string[]) {
  return !sides.length || sides.includes(unconfirmedSide) || direction.destination === unconfirmedDestination ||
    (direction.id === lugarDirectionId(code) && direction.label.startsWith("Lugar.ph ·")) ||
    (isOsmDirection(direction.id) && /^OSM \d+\b/.test(direction.label));
}

export type EditorStop = {
  id: string | null;
  name: string;
  side: string;
  point: Coordinate;
};

export type DirectionDraft = {
  code: string;
  id: string | null;
  revision: string | null;
  label: string;
  destination: string;
  source: string;
  vertices: Coordinate[];
  stops: EditorStop[];
};

function text(value: unknown, limit: number): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= limit && !value.includes("\0");
}

export function coordinate(value: unknown): value is Coordinate {
  return Array.isArray(value) && value.length === 2 && value.every(Number.isFinite) &&
    Math.abs(value[0]) <= 180 && Math.abs(value[1]) <= 90;
}

export function validateDirection(value: unknown): string | null {
  if (!value || typeof value !== "object") return "Missing direction.";
  const { code, id, revision, label, destination, source, vertices, stops } = value as Partial<DirectionDraft>;
  if (!text(code, 40) || !(id === null && revision === null || text(id, 200) && text(revision, 20))) {
    return "Invalid direction reference.";
  }
  if (!text(label, 100) || !text(destination, 160) || !text(source, 500)) {
    return "Enter a direction label, destination and source.";
  }
  if (!Array.isArray(vertices) || vertices.length < 2 || vertices.length > 5000 ||
      !vertices.every(coordinate)) {
    return "Draw a path with 2 to 5,000 valid coordinates.";
  }
  if (vertices.some(([x, y], i) => i > 0 && vertices[i - 1][0] === x && vertices[i - 1][1] === y)) {
    return "Move or remove adjacent path points at the same location.";
  }
  const imported = id === lugarDirectionId(code) || isOsmDirection(id);
  if (!Array.isArray(stops) || (!stops.length && !imported) || stops.length > 300) {
    return "Add between 1 and 300 boarding points.";
  }
  const ids = new Set<string>();
  for (const [index, stop] of stops.entries()) {
    if (!stop || !text(stop.name, 160) || !text(stop.side, 160) || !coordinate(stop.point)) {
      return `Check the name, boarding side and location of stop ${index + 1}.`;
    }
    if (stop.id !== null) {
      if (!text(stop.id, 200) || ids.has(stop.id)) return "Invalid or repeated stop ID.";
      ids.add(stop.id);
    }
  }
  return null;
}
