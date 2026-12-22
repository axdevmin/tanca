// Service worker de Tanca : rend l'application installable et reçoit les
// notifications push (« c'est à toi de jouer »). Pas de cache hors ligne :
// le jeu a besoin du serveur.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

// Une page hors ligne minimale quand la navigation échoue.
self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(
    fetch(event.request).catch(
      () =>
        new Response(
          '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tanca</title>' +
            '<body style="margin:0;display:grid;place-items:center;height:100vh;background:#0b0b0c;color:#ddd;font:16px system-ui">' +
            '<div style="text-align:center"><p>Pas de connexion.</p><button onclick="location.reload()" style="padding:10px 18px;border-radius:10px;border:0;background:#e3b565;font:inherit">Réessayer</button></div>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } },
        ),
    ),
  );
});

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { body: event.data ? event.data.text() : '' };
  }
  const title = data.title || 'Tanca';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || "C'est à toi de jouer.",
      tag: data.tag || 'tanca',
      renotify: !data.quiet,
      icon: '/icon-192.png',
      badge: '/badge-96.png',
      data: { url: data.url || '/' },
    }),
  );
});

// Un clic ouvre la partie : on réutilise une fenêtre de Tanca si elle existe.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(
    (async () => {
      const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const same = wins.find((w) => w.url === url);
      if (same) return same.focus();
      const any = wins[0];
      if (any) {
        await any.focus();
        // La page s'occupe de la navigation (pas de rechargement).
        any.postMessage({ type: 'open', url });
        return;
      }
      return self.clients.openWindow(url);
    })(),
  );
});
