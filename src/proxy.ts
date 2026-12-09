import { type NextRequest } from "next/server";
import { updateSession } from "../supabase/middleware";

export async function proxy(request: NextRequest) {
  return await updateSession(request);
}

export const config = {
  matcher: [
    /*
     * Match page navigation paths while excluding static assets, PWA workers, and API routes.
     */
    "/((?!_next/static|_next/image|favicon\\.ico|manifest\\.json|sw\\.js|workbox-.*\\.js|api/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|woff2?|txt|xml)$).*)",
  ],
};
