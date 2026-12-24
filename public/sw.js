/* GEPL Price Intelligence: service worker.
   It makes the app installable ("Install app" / "Add to Home screen" opens it as its own app, without the browser bar).
   It caches nothing: prices and logins always come live from the server. Without a connection, opening the app shows
   a short "you are offline" page instead of the browser's error page. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;   // everything else goes straight to the network as usual
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Offline</title>' +
    '<body style="font-family:system-ui,sans-serif;padding:40px 24px;text-align:center;color:#0f172a"><h2>You are offline</h2>' +
    '<p>GEPL Price Intelligence needs an internet connection for live prices. Connect and try again.</p>' +
    '<button onclick="location.reload()" style="padding:10px 18px;border-radius:10px;border:0;background:#0F4F31;color:#fff;font-weight:700">Try again</button></body>',
    { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
