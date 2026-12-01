/* Offline cache for hosted web builds (ignored on file:// and desktop shells). */
"use strict";

const CACHE_NAME = "beast-and-crimson-v0.11.4";
const cachingAudio = new Set();

async function rangeResponse(req, cached) {
  const buf = await cached.arrayBuffer();
  const total = buf.byteLength;
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!m) return new Response(buf, { status: 200, headers: cached.headers });
  const start = Number(m[1]);
  const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
  if (start < 0 || start > end || start >= total) {
    return new Response("", { status: 416, headers: { "Content-Range": `bytes */${total}` } });
  }
  const headers = new Headers(cached.headers);
  headers.set("Content-Range", `bytes ${start}-${end}/${total}`);
  headers.set("Content-Length", String(end - start + 1));
  headers.set("Accept-Ranges", "bytes");
  return new Response(buf.slice(start, end + 1), { status: 206, statusText: "Partial Content", headers });
}

function cacheFullAsset(url) {
  if (cachingAudio.has(url)) return Promise.resolve();
  cachingAudio.add(url);
  return fetch(new Request(url, { mode: "same-origin" }))
    .then((res) => (res && res.status === 200 && res.type === "basic"
      ? caches.open(CACHE_NAME).then((cache) => cache.put(url, res))
      : null))
    .catch(() => {})
    .finally(() => { cachingAudio.delete(url); });
}
const CORE_SHELL = [
  "./",
  "./index.html",
  "./style.css",
  "./manifest.webmanifest",
  "./assets/manifest.js",
  "./assets/art/crest.png",
  "./assets/art/menu-offense.png",
  "./assets/art/menu-defense.png",
  "./assets/art/menu-greed.png",
  "./assets/fonts/CinzelDecorative-Bold.woff",
  "./assets/fonts/Cinzel-Variable.woff",
  "./assets/fonts/EBGaramond-Variable.woff",
  "./assets/fonts/EBGaramond-Italic-Variable.woff",
  "./src/errors.js",
  "./src/data.js",
  "./src/core.js",
  "./src/intro.js",
  "./src/intro-scene.js",
  "./src/audio.js",
  "./src/battle.js",
  "./src/ui.js",
  "./src/ui-intro.js",
  "./src/ui-menu.js",
  "./src/ui-campaign.js",
  "./src/ui-warband.js",
  "./src/ui-battle.js",
  "./src/ui-settings.js",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.headers.has("range")) {
    event.respondWith(
      caches.match(req.url).then((cached) => {
        if (cached) return rangeResponse(req, cached);
        event.waitUntil(cacheFullAsset(req.url));
        return fetch(req);
      })
    );
    return;
  }
  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.status === 200 && res.type === "basic") {
          const copy = res.clone();
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(req, copy)));
        }
        return res;
      });
    })
  );
});
