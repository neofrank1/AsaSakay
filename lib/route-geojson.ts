import { coordinate } from "@/lib/direction";
import type { DirectionDraft } from "@/lib/direction";

function field(value: unknown, max: number) {
  if (value == null) return "";
  if (typeof value !== "string" || value.length > max || value.includes("\0")) {
    throw new Error(`Expected text up to ${max} characters.`);
  }
  return value.trim();
}

// Keep feature order within each trip. Never import database IDs or review status.
export function readRouteFile(value: unknown, codes: string[], filename: string) {
  if (!value || typeof value !== "object" || !("type" in value) || value.type !== "FeatureCollection" ||
      !("features" in value) || !Array.isArray(value.features) || !value.features.length) {
    throw new Error("Choose a GeoJSON FeatureCollection with route features.");
  }
  const drafts = new Map<string, DirectionDraft>();
  for (const [index, feature] of value.features.entries()) {
    const properties = feature?.properties;
    const geometry = feature?.geometry;
    const code = field(properties?.code, 40);
    const label = field(properties?.label, 100);
    if (feature?.type !== "Feature" || !codes.includes(code) || !label) {
      throw new Error(`Feature ${index + 1} needs a known route code and direction label.`);
    }
    const key = `${code}/${label}`;
    let draft = drafts.get(key);
    if (!draft) {
      draft = {
        code, label, destination: "", source: `File · ${filename}`, id: null, revision: null, vertices: [], stops: [],
      };
      drafts.set(key, draft);
    }
    const points = geometry?.coordinates;
    if (geometry?.type === "LineString") {
      if (draft.vertices.length) throw new Error(`Multiple paths for ${key}.`);
      if (!Array.isArray(points) || points.length < 2 || points.length > 5000 || !points.every(coordinate)) {
        throw new Error(`Check the path for ${key}. Use 2 to 5,000 longitude, latitude pairs.`);
      }
      draft.vertices = points;
      draft.destination = field(properties.destination, 160);
      draft.source = field(properties.source, 500) || draft.source;
    } else if (geometry?.type === "Point" && coordinate(points)) {
      if (draft.stops.length >= 300) throw new Error(`Too many stops for ${key}. The limit is 300.`);
      draft.stops.push({
        id: null, point: points, name: field(properties.name, 160), side: field(properties.side, 160),
      });
    } else {
      throw new Error(`Check feature ${index + 1}. Use a LineString or Point with longitude, latitude pairs.`);
    }
  }
  return [...drafts.values()];
}
