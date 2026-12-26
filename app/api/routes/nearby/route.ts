import { nearbyResponse } from "@/lib/server/nearby";

export function POST(request: Request) {
  return nearbyResponse(request, "public");
}
