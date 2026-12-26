import { findDirection } from "@/lib/server/routes";
import { homepageScope } from "@/lib/server/preview";

const headers = { "Cache-Control": "no-store" };

export async function GET(request: Request, { params }: RouteContext<"/api/directions/[id]">) {
  const { id } = await params;
  try {
    const feature = id.includes("\0") ? null : await findDirection(id, homepageScope(request.headers));
    if (!feature) {
      return Response.json({ error: "Direction not found." }, { status: 404, headers });
    }
    return Response.json(feature, {
      headers: { ...headers, "Content-Type": "application/geo+json" },
    });
  } catch {
    return Response.json({ error: "Direction unavailable." }, { status: 503, headers });
  }
}
