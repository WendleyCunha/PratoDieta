/* Ponto — funciona sem internet: guarda o app e o leitor no celular na primeira vez. */
const CACHE = "ponto-v1";
const ARQ = ["./", "index.html", "app.js", "calc.js", "zip.js", "leitor.js", "manifest.webmanifest", "icone.svg", "icone-192.png", "icone-512.png", "icone-512-mask.png",
  "lib/tesseract.min.js", "lib/worker.min.js", "lib/core/tesseract-core-relaxedsimd-lstm.wasm.js", "lib/core/tesseract-core-simd-lstm.wasm.js", "lib/core/tesseract-core-lstm.wasm.js", "lib/lang/por.traineddata.gz"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ARQ)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("ponto-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  const u = new URL(e.request.url);
  if (u.origin === location.origin && (u.pathname.endsWith("/") || u.pathname.endsWith(".html"))) {   // a tela: tenta a versão nova, sem internet usa a guardada
    e.respondWith(fetch(e.request).then((r) => { const c = r.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); return r; }).catch(() => caches.match(e.request).then((r) => r || caches.match("index.html"))));
    return;
  }
  e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request).then((resp) => {
    if (resp.ok && (u.origin === location.origin || u.hostname.endsWith("gstatic.com") || u.hostname.endsWith("googleapis.com"))) { const c = resp.clone(); caches.open(CACHE).then((x) => x.put(e.request, c)); }
    return resp;
  })));
});
