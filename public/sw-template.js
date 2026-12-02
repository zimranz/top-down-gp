'use strict';
/* Top-Down GP — the service worker (version 21). The server fills in BUILD and FILES (assets.js) and serves this as
   /sw.js. It keeps one copy of this build's files, so the game opens fast, can be installed as an app, and the
   single-player modes start without a connection. A new build: the new worker fetches the new files, then deletes
   everything kept for the old build. The page itself is always asked from the server first (so an update shows at
   once); the copy kept here is only used without a connection. Online play, accounts and everything else under /api
   and /socket.io always go to the server. */
const BUILD = /*BUILD*/;
const FILES = /*FILES*/;
const CACHE = 'tdgp-' + BUILD;
const FONTS = 'tdgp-fonts';

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (cache) {
    return Promise.all(Object.keys(FILES).map(function (p) {
      // (the versioned name: the browser's own copy can be used if it has the right one)
      return fetch(p + '?v=' + FILES[p], { credentials: 'same-origin' }).then(function (r) {
        if (r.ok) return cache.put(p, r);
      }).catch(function () { /* one file missing: it is fetched when needed */ });
    }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.map(function (k) { if (k !== CACHE && k !== FONTS) return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }).then(function () {
    // tell the open games which build is here now (a game from an older build switches at the home screen)
    return self.clients.matchAll({ type: 'window' }).then(function (cs) { cs.forEach(function (c) { c.postMessage({ k: 'build', build: BUILD }); }); });
  }));
});

self.addEventListener('fetch', function (e) {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // the game's font (Google Fonts): kept for use without a connection, refreshed in the background
  if (url.origin === 'https://fonts.googleapis.com' || url.origin === 'https://fonts.gstatic.com') {
    e.respondWith(caches.open(FONTS).then(function (cache) {
      return cache.match(req).then(function (hit) {
        const net = fetch(req).then(function (r) { if (r.ok || r.type === 'opaque') cache.put(req, r.clone()); return r; });
        if (hit) { net.catch(function () { }); return hit; }
        return net;
      });
    }));
    return;
  }
  if (url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    if (url.pathname !== '/' && url.pathname !== '/index.html') return;
    e.respondWith(fetch(req).catch(function () {
      return caches.open(CACHE).then(function (cache) { return cache.match('/'); }).then(function (r) { return r || Response.error(); });
    }));
    return;
  }
  const want = FILES[url.pathname];
  if (want === undefined || url.pathname === '/') return;
  const v = url.searchParams.get('v');
  if (v && v !== want) return;            // a file of another build: straight from the server
  e.respondWith(caches.open(CACHE).then(function (cache) {
    return cache.match(url.pathname).then(function (hit) { return hit || fetch(req); });
  }));
});
