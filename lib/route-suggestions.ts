import type { Coordinate } from "./direction";

export type Network = {
  verified: false;
  paths: { code: string; coordinates: Coordinate[] }[];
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
};

// Project the Cebu catalog into a local plane centered on the pin. The search
// radius is at most 2 km. Test segments, since vertices may be far apart.
export function nearbySuggestions(network: Network, pin: Coordinate, radius: number): RouteSuggestion[] {
  const meters = Math.PI * 6371008.8 / 180;
  const east = meters * Math.cos(pin[1] * Math.PI / 180);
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
    for (let i = 1; i < coordinates.length; i++) {
      const a = coordinates[i - 1], b = coordinates[i];
      const x = (a[0] - pin[0]) * east, y = (a[1] - pin[1]) * meters;
      const dx = (b[0] - a[0]) * east, dy = (b[1] - a[1]) * meters;
      const lengthSquared = dx * dx + dy * dy;
      const t = lengthSquared ? Math.max(0, Math.min(1, -(x * dx + y * dy) / lengthSquared)) : 0;
      route.distanceMeters = Math.min(route.distanceMeters, Math.hypot(x + t * dx, y + t * dy));
    }
  }

  // Prefer the nearest mapped stop within range, even if a line passes closer.
  for (const stop of network.stops) {
    const [lng, lat] = stop.coordinates;
    const distance = Math.hypot((lng - pin[0]) * east, (lat - pin[1]) * meters);
    if (distance > radius) continue;
    for (const code of stop.codes) {
      const route = matches.get(code);
      if (!route || (route.stop && route.distanceMeters <= distance)) continue;
      route.stop = stop;
      route.distanceMeters = distance;
    }
  }
  return [...matches.values()].filter((route) => route.distanceMeters <= radius)
    .sort((a, b) => a.distanceMeters - b.distanceMeters || a.routeCode.localeCompare(b.routeCode));
}
