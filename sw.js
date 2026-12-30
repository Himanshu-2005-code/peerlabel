// Keeps PeerLabel's own pages for offline use. It always tries the network first, so a new
// version is never held back, and it never touches requests to other sites.
const CACHE = "peerlabel-v7";
const CORE = ["./", "styles.css", "site.js", "site-actions.js", "js/app.js", "js/motion.js", "vendor/ui/motion-libraries.js", "js/agent-label.js", "js/label.js",
  "js/checks.js", "js/documents.js", "js/reading.js", "js/consent-guard.js", "js/ai-reading.js", "runtime/hocon.js", "runtime/llm.js", "runtime/byok.js", "runtime/model.js", "runtime/provider-error.js", "runtime/provider-http-error.js", "fonts/space-grotesk.woff2", "fonts/inter.woff2", "fonts/plex-mono-500.woff2", "fonts/plex-mono-700.woff2",
  "favicon.svg", "app.webmanifest", "samples/files/pdf-helper-SKILL.md", "samples/files/mcp-setup.json", "samples/walks/agent-manifest.json", "samples/walks/links.json", "samples/walks/city_walks.network.json", "samples/walks-update/agent-manifest.json", "samples/walks-update/links.json", "samples/walks-update/city_walks.network.json", "samples/fares/agent-manifest.json", "samples/fares/links.json", "samples/fares/low_fares.network.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(CORE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((n) => n.startsWith("peerlabel-") && n !== CACHE).map((n) => caches.delete(n))))
    .then(() => self.clients.claim()));
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(fetch(request).then((response) => {
    if (response.ok && response.type === "basic") {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
    }
    return response;
  }).catch(async (error) => {
    // A shared link such as ?check=... opens the same saved page.
    const saved = await caches.match(request, { ignoreSearch: request.mode === "navigate" });
    if (saved) return saved;
    throw error;
  }));
});
