const CACHE_NAME = 'adl2000-v27';

const APP_FILES = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './manifest.json',
  './adllogo.png',
  './adlicon.png'
];


/*
 * =========================================================
 * INSTALL
 * =========================================================
 *
 * cache: 'reload' voorkomt dat de browser bij het installeren
 * van een nieuwe service worker opnieuw een oude HTTP-cache
 * gebruikt voor index.html, app.js of style.css.
 */

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache =>
        Promise.all(
          APP_FILES.map(file =>
            fetch(
              new Request(file, {
                cache: 'reload'
              })
            ).then(response => {
              if (!response.ok) {
                throw new Error(
                  `Bestand kon niet gecachet worden: ${file}`
                );
              }

              return cache.put(
                file,
                response.clone()
              );
            })
          )
        )
      )
  );

  self.skipWaiting();
});


/*
 * =========================================================
 * ACTIVATE
 * =========================================================
 */

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys =>
        Promise.all(
          keys
            .filter(key => key !== CACHE_NAME)
            .map(key => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});



/* =========================================================
   WEB PUSH
   ========================================================= */

self.addEventListener('push', event => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }

  const title = payload.title || 'ADL2000';
  const options = {
    body: payload.body || 'Je hebt een nieuwe melding.',
    icon: payload.icon || './adlicon.png',
    badge: payload.badge || './adlicon.png',
    data: { url: payload.url || './' },
    tag: payload.tag || 'adl2000-notification',
    renotify: Boolean(payload.renotify)
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const targetUrl = new URL(event.notification.data?.url || './', self.location.origin).href;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && 'focus' in client) {
        await client.focus();
        if ('navigate' in client && client.url !== targetUrl) await client.navigate(targetUrl);
        return;
      }
    }
    if (self.clients.openWindow) await self.clients.openWindow(targetUrl);
  })());
});

/*
 * =========================================================
 * FETCH
 * =========================================================
 *
 * Voor dezelfde website gebruiken we network-first met
 * cache: 'no-store'. Daardoor vraagt Android bij online
 * gebruik echt de nieuwste bestanden op.
 *
 * De cache blijft beschikbaar als offline fallback.
 */

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') {
    return;
  }

  const requestUrl =
    new URL(event.request.url);

  const isSameOrigin =
    requestUrl.origin === self.location.origin;

  if (!isSameOrigin) {
    return;
  }

  event.respondWith(
    fetch(
      new Request(
        event.request,
        {
          cache: 'no-store'
        }
      )
    )
      .then(response => {
        if (!response || !response.ok) {
          return response;
        }

        const copy =
          response.clone();

        event.waitUntil(
          caches.open(CACHE_NAME)
            .then(cache =>
              cache.put(
                event.request,
                copy
              )
            )
        );

        return response;
      })
      .catch(async () => {
        const cached =
          await caches.match(
            event.request,
            {
              ignoreSearch: true
            }
          );

        if (cached) {
          return cached;
        }

        if (event.request.mode === 'navigate') {
          return caches.match('./index.html');
        }

        throw new Error(
          'Geen netwerkverbinding en geen cache beschikbaar.'
        );
      })
  );
});
