import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import { APP_SESSION_COOKIE, normalizeNextPath } from "./src/lib/auth-flow";

export function middleware(request: NextRequest) {
  const hasAppSession = request.cookies.get(APP_SESSION_COOKIE)?.value === "active";
  if (hasAppSession) {
    return NextResponse.next();
  }

  const nextPath = normalizeNextPath(`${request.nextUrl.pathname}${request.nextUrl.search}`);
  const loginUrl = new URL("/auth", request.url);
  loginUrl.searchParams.set("next", nextPath);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/dashboard/:path*", "/incidents/:path*", "/settings/:path*", "/pipelines/:path*", "/monitor/:path*"],
};
