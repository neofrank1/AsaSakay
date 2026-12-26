import type { NearbyBoarding } from "./server/routes";

// Search returns nearest first. Filtering before grouping keeps the closest
// match for the chosen destination, including a route's return journey.
export function groupBoardings(options: NearbyBoarding[], destination: string) {
  const routes = new Map<string, NearbyBoarding[]>();
  for (const option of options) {
    if (destination && option.destination !== destination) continue;
    const group = routes.get(option.routeCode);
    if (group) group.push(option);
    else routes.set(option.routeCode, [option]);
  }
  return [...routes.values()];
}
