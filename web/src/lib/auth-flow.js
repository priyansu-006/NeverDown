export const APP_SESSION_COOKIE = "neverdown_app_session";

const DEFAULT_PROTECTED_PATH = "/dashboard";
const PROTECTED_PATH_PREFIXES = ["/dashboard", "/incidents", "/settings", "/pipelines", "/monitor"];

export function normalizeNextPath(pathname = DEFAULT_PROTECTED_PATH) {
  if (!pathname.startsWith("/") || pathname.startsWith("//")) {
    return DEFAULT_PROTECTED_PATH;
  }
  return pathname;
}

export function isProtectedAppPath(pathname = "/") {
  return PROTECTED_PATH_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function getAuthEntryHref(nextPath = DEFAULT_PROTECTED_PATH) {
  return `/auth?next=${encodeURIComponent(normalizeNextPath(nextPath))}`;
}
