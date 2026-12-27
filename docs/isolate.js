/* Racket needs SharedArrayBuffer, which browsers only allow on pages served with two headers (COOP and COEP) that
 * GitHub Pages can not send. This file, loaded first by the page, registers itself as a service worker that adds
 * them to every file of the site, and reloads the page. On a server that sends the headers it does nothing.
 * (the method of coi-serviceworker, https://github.com/gzuidhof/coi-serviceworker) */
"use strict";
if (typeof window === "undefined") {
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));
  self.addEventListener("fetch", (event) => {
    const { request } = event;
    if (new URL(request.url).origin !== self.location.origin) return;
    if (request.cache === "only-if-cached" && request.mode !== "same-origin") return;
    event.respondWith(fetch(request).then((response) => {
      if (response.status === 0) return response; // an opaque redirection
      const headers = new Headers(response.headers);
      headers.set("Cross-Origin-Opener-Policy", "same-origin");
      headers.set("Cross-Origin-Embedder-Policy", "require-corp");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }));
  });
} else {
  // `notIsolated` is a promise fulfilled when the page can not be isolated ; app.js then says so.
  const key = "isolation-reloads", limit = 3; // a few reloads , never an endless loop
  const reloads = Number(sessionStorage.getItem(key)) || 0;
  window.notIsolated = new Promise((giveUp) => {
    if (window.crossOriginIsolated) return sessionStorage.removeItem(key);
    if (!window.isSecureContext || !navigator.serviceWorker || reloads >= limit) {
      sessionStorage.removeItem(key); // a reload by the visitor tries again
      return giveUp();
    }
    const loaded = new Promise((resolve) => (document.readyState === "complete" ? resolve() : window.addEventListener("load", resolve)));
    const reload = () => {
      sessionStorage.setItem(key, reloads + 1);
      location.reload();
    };
    // After the event load : a reload during the loading after Ctrl+Shift+R would still ignore the service worker.
    Promise.all([navigator.serviceWorker.register(document.currentScript.src).then(() => navigator.serviceWorker.ready), loaded])
      .then(() => {
        setTimeout(reload, 50);
        setTimeout(reload, 5000); // if this page is still there (Chromium can show it again)
        window.addEventListener("pageshow", (event) => { if (event.persisted) reload(); });
      }).catch(giveUp);
  });
}
