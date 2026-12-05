#!/usr/bin/env bash
# Put the legacy v1 pages next to the new app in app/dist (run from anywhere, after `npm run build`).
#   /            new React app (reads ./data/*.json written by `python -m pp publish`)
#   /classic/    the v1 board exactly as before (web/), including its own slate/stats/kalshi JSON
#   /classic/parlay/  the v1 parlay phone app (it fetches ../slate.json, which /classic/ has)
#   /parlay/     a redirect for phones that installed the old parlay app at /parlay/
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIST="$ROOT/app/dist"
[ -f "$DIST/index.html" ] || { echo "app/dist is missing; run npm run build first" >&2; exit 1; }

rm -rf "$DIST/classic" "$DIST/parlay"
mkdir -p "$DIST/classic" "$DIST/parlay"
cp -R "$ROOT/web/." "$DIST/classic/"

cat > "$DIST/parlay/index.html" <<'HTML'
<!doctype html>
<meta charset="utf-8">
<title>Patel Picks parlays moved</title>
<meta http-equiv="refresh" content="0; url=../#/parlays">
<link rel="canonical" href="../#/parlays">
<p>The parlay builder moved. <a href="../#/parlays">Open it here</a>, or use the <a href="../classic/parlay/">classic parlay app</a>.</p>
HTML

# The old parlay app installed a service worker at /parlay/. Replace it with one that removes itself,
# so phones stop serving the cached old app and follow the redirect above.
cat > "$DIST/parlay/sw.js" <<'JS'
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => {
  e.waitUntil((async () => {
    for (const k of await caches.keys()) if (k.startsWith("parlay")) await caches.delete(k);
    await self.registration.unregister();
    for (const c of await self.clients.matchAll({ type: "window" })) c.navigate(c.url);
  })());
});
JS
echo "assembled: $(du -sh "$DIST" | cut -f1) in app/dist"
