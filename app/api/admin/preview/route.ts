import { adminAccess } from "@/lib/server/auth";
import { nearbyResponse } from "@/lib/server/nearby";
import { localPreviewEnabled } from "@/lib/server/preview";
import { findDirection } from "@/lib/server/routes";

const headers = { "Cache-Control": "private, no-store" };

async function handle(request: Request) {
  try {
    if (!localPreviewEnabled(request.headers)) return new Response(null, { status: 404, headers });
    const { status } = await adminAccess(request.headers);
    if (status !== 200) return new Response(null, { status, headers });
    if (request.method === "POST") return nearbyResponse(request, "preview");

    const id = new URL(request.url).searchParams.get("directionId");
    if (!id || id.length > 200 || id.includes("\0")) return new Response(null, { status: 400, headers });
    const feature = await findDirection(id, "preview");
    if (!feature) return new Response(null, { status: 404, headers });
    return Response.json(feature, { headers: { ...headers, "Content-Type": "application/geo+json" } });
  } catch {
    return new Response(null, { status: 503, headers });
  }
}

export { handle as GET, handle as POST };
