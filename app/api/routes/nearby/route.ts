import { nearbyResponse } from "@/lib/server/nearby";
import { homepageScope } from "@/lib/server/preview";

export function POST(request: Request) {
  return nearbyResponse(request, homepageScope(request.headers));
}
