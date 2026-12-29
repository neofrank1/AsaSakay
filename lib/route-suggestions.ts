import type { Coordinate } from "./direction";

export type Network = {
  verified: false;
  paths: { code: string; coordinates: Coordinate[]; stopIndexes?: number[]; toward?: string }[];
  stops: { name: string; codes: string[]; coordinates: Coordinate }[];
  names?: Record<string, string>;
};

export type RouteSuggestion = {
  verified: false;
  routeCode: string;
  name: string;
  paths: Coordinate[][];
  stop?: { name: string; coordinates: Coordinate };
  distanceMeters: number;
  trip?: Trip;
};

export type Trip = {
  path: Coordinate[];
  remaining: number;
};

const meters = Math.PI * 6371008.8 / 180;

function distance(a: Coordinate, b: Coordinate) {
  return meters * Math.hypot((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]);
}

// Project onto segments, keeping the fractional vertex index for travel order.
function project(coordinates: Coordinate[], pin: Coordinate) {
  const east = meters * Math.cos(pin[1] * Math.PI / 180);
  let distance = Infinity;
  let index = 0;
  let point = coordinates[0];
  for (let i = 1; i < coordinates.length; i++) {
    const a = coordinates[i - 1], b = coordinates[i];
    const x = (a[0] - pin[0]) * east, y = (a[1] - pin[1]) * meters;
    const dx = (b[0] - a[0]) * east, dy = (b[1] - a[1]) * meters;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared ? Math.max(0, Math.min(1, -(x * dx + y * dy) / lengthSquared)) : 0;
    const gap = Math.hypot(x + t * dx, y + t * dy);
    if (gap < distance) {
      distance = gap;
      index = i - 1 + t;
      point = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
    }
  }
  return { index, point, distance };
}

export function tripSegment(line: Coordinate[], start: Coordinate, end: Coordinate, radius: number): Trip | undefined {
  const from = project(line, start);
  const to = project(line, end);
  if (from.distance > radius || to.distance > radius || distance(from.point, to.point) < 1) return;
  const first = Math.floor(from.index) + 1;
  const last = Math.ceil(to.index);
  // Only a closed line can continue through its first vertex. Never reverse
  // a one-way path or splice the outbound and return directions together.
  const wrap = to.index < from.index;
  if (wrap && distance(line[0], line[line.length - 1]) > 0) return;
  const between = wrap ? [...line.slice(first, -1), ...line.slice(0, last)] : line.slice(first, last);
  return { path: [from.point, ...between, to.point], remaining: to.distance };
}

function directSuggestions(network: Network, pin: Coordinate, radius: number, end: Coordinate) {
  const matches = new Map<string, RouteSuggestion>();
  const total = (row: RouteSuggestion) => row.distanceMeters + (row.trip?.remaining ?? 0);
  for (const { code, coordinates, stopIndexes, toward } of network.paths) {
    const start = project(coordinates, pin);
    const stops = (stopIndexes ?? []).map((index) => network.stops[index])
      .filter((stop) => distance(pin, stop.coordinates) <= radius)
      .sort((a, b) => distance(pin, a.coordinates) - distance(pin, b.coordinates));
    if (start.distance > radius && !stops.length) continue;
    // A platform assigned to the return trip cannot be used for this path.
    for (const stop of [...stops, undefined]) {
      const trip = tripSegment(coordinates, stop?.coordinates ?? pin, end, radius);
      if (!trip) continue;
      const row: RouteSuggestion = {
        verified: false, routeCode: code, stop, trip, paths: [trip.path],
        name: toward ? `Toward ${toward}` : `${network.names?.[code] ?? code} · Direction unconfirmed`,
        distanceMeters: stop ? distance(pin, stop.coordinates) : start.distance,
      };
      if (total(row) >= distance(pin, end)) continue;
      const existing = matches.get(code);
      if (!existing || total(row) < total(existing)) matches.set(code, row);
      break;
    }
  }
  return [...matches.values()].sort((a, b) => total(a) - total(b) || a.routeCode.localeCompare(b.routeCode));
}

export function nearbySuggestions(network: Network, pin: Coordinate, radius: number, end?: Coordinate): RouteSuggestion[] {
  if (end) return directSuggestions(network, pin, radius, end);
  const matches = new Map<string, RouteSuggestion>();

  for (const { code, coordinates } of network.paths) {
    let route = matches.get(code);
    if (!route) {
      route = {
        verified: false, routeCode: code, name: network.names?.[code] ?? `Jeepney ${code}`,
        paths: [], distanceMeters: Infinity,
      };
      matches.set(code, route);
    }
    route.paths.push(coordinates);
    route.distanceMeters = Math.min(route.distanceMeters, project(coordinates, pin).distance);
  }

  // Prefer the nearest mapped stop within range, even if a line passes closer.
  for (const stop of network.stops) {
    const gap = distance(pin, stop.coordinates);
    if (gap > radius) continue;
    for (const code of stop.codes) {
      const route = matches.get(code);
      if (!route || (route.stop && route.distanceMeters <= gap)) continue;
      route.stop = stop;
      route.distanceMeters = gap;
    }
  }
  return [...matches.values()].filter((route) => route.distanceMeters <= radius)
    .sort((a, b) => a.distanceMeters - b.distanceMeters || a.routeCode.localeCompare(b.routeCode));
}
