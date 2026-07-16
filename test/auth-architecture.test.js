import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const serverSource = await readFile(
  new URL("../server.js", import.meta.url),
  "utf8",
);
const clientSource = await readFile(
  new URL("../public/app.js", import.meta.url),
  "utf8",
);

test("Clerk middleware runs before the protected chat route", () => {
  const clerkMiddlewareIndex = serverSource.indexOf("app.use(clerkMiddleware(");
  const chatGuardIndex = serverSource.indexOf(
    'app.use("/api/chat", requireApiUser)',
  );
  const chatRouteIndex = serverSource.indexOf('app.post("/api/chat"');

  assert.notEqual(clerkMiddlewareIndex, -1);
  assert.notEqual(chatGuardIndex, -1);
  assert.notEqual(chatRouteIndex, -1);
  assert.ok(clerkMiddlewareIndex < chatGuardIndex);
  assert.ok(chatGuardIndex < chatRouteIndex);
});

test("the authenticated actor comes only from Clerk auth state", () => {
  assert.match(serverSource, /const auth = getAuth\(req\)/);
  assert.match(serverSource, /userId: auth\.userId/);
  assert.match(serverSource, /organizationId: auth\.orgId \|\| null/);
  assert.doesNotMatch(serverSource, /userId: req\.body/);
});

test("the workspace stays hidden until Clerk reports a signed-in session", () => {
  const signedInIndex = clientSource.search(/if\s*\(!window\.Clerk\.isSignedIn\)/);
  const revealIndex = clientSource.search(/ui\.workspace\.hidden\s*=\s*false/);

  assert.match(clientSource, /workspace:\s*\$\("workspace"\)/);
  assert.ok(signedInIndex >= 0);
  assert.ok(revealIndex > signedInIndex);
});
