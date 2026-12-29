import { NextRequest, NextResponse } from "next/server";

import { NO_AI_REQUEST_HEADER, hasNoAiPrefix, stripNoAiPrefix } from "@/lib/no-ai/no-ai-route";
import { resolveLegacyCreatorRedirect } from "@/rules/route-helpers";

const GAME_LIST_PATHNAMES = new Set(["/games", "/2024/games"]);
const SESSION_COOKIE_NAME = /^(__Secure-)?authjs\.session-token(\.\d+)?$/;

// Гість отримує статичний лендинг; із сесійною кукою та сама адреса веде на динамічний список кампаній.
function findSignedInPathname(request: NextRequest, pathname: string): string | null {
  if (!GAME_LIST_PATHNAMES.has(pathname)) return null;
  const hasSession = request.cookies.getAll().some((cookie) => SESSION_COOKIE_NAME.test(cookie.name));
  return hasSession ? `${pathname}/mine` : null;
}

export function middleware(request: NextRequest) {
  const legacyCreatorPathname = resolveLegacyCreatorRedirect(request.nextUrl.pathname);
  if (legacyCreatorPathname) {
    const target = request.nextUrl.clone();
    target.pathname = legacyCreatorPathname;
    return NextResponse.redirect(target, 308);
  }

  const isNoAi = hasNoAiPrefix(request.nextUrl.pathname);
  const pathname = isNoAi ? stripNoAiPrefix(request.nextUrl.pathname) : request.nextUrl.pathname;
  const target = request.nextUrl.clone();
  target.pathname = findSignedInPathname(request, pathname) ?? pathname;

  if (!isNoAi) {
    return target.pathname === pathname ? NextResponse.next() : NextResponse.rewrite(target);
  }

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(NO_AI_REQUEST_HEADER, "1");

  const response = NextResponse.rewrite(target, { request: { headers: requestHeaders } });
  // `/no-ai/…` duplicates every public URL; only the canonical one belongs in the index.
  response.headers.set("x-robots-tag", "noindex, follow");

  return response;
}

export const config = {
  matcher: ["/no-ai", "/no-ai/:path*", "/char", "/games", "/2024/games"],
};
