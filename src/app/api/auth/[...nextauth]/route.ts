import type { NextRequest } from "next/server";

import { handlers } from "@/auth";
import { oauthErrorRedirect } from "@/lib/oauth-callback";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const location = oauthErrorRedirect(
    request.nextUrl,
    (name) => request.cookies.get(name)?.value,
  );
  if (location) {
    // Relative on purpose: behind the proxy the request's own origin is the
    // container's, not the public one.
    return new Response(null, {
      status: 302,
      headers: { Location: location, "Cache-Control": "no-store" },
    });
  }
  return handlers.GET(request);
}

export const { POST } = handlers;
