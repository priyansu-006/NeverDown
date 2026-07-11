import test from "node:test";
import assert from "node:assert/strict";

import { getAuthEntryHref, isProtectedAppPath, normalizeNextPath } from "../src/lib/auth-flow.js";

test("protected app paths include dashboard and adjacent workspace routes", () => {
  assert.equal(isProtectedAppPath("/dashboard"), true);
  assert.equal(isProtectedAppPath("/dashboard/incident/123"), true);
  assert.equal(isProtectedAppPath("/incidents"), true);
  assert.equal(isProtectedAppPath("/settings"), true);
  assert.equal(isProtectedAppPath("/"), false);
  assert.equal(isProtectedAppPath("/auth"), false);
});

test("auth entry href preserves safe in-app redirects only", () => {
  assert.equal(getAuthEntryHref("/dashboard"), "/auth?next=%2Fdashboard");
  assert.equal(getAuthEntryHref("https://evil.example"), "/auth?next=%2Fdashboard");
  assert.equal(normalizeNextPath("//evil.example"), "/dashboard");
});
