/* Kitaplığım – çevrimdışı önbellek */
var CACHE = 'kitapligim-v0.3.2';
var FILES = ['./', 'index.html', 'css/app.css', 'js/core.js', 'js/db.js', 'js/lookup.js', 'js/scanner.js', 'js/app.js', 'js/store.js', 'js/ocr.js', 'config.js', 'vendor/qrcode.js', 'vendor/firebase/firebase-app-compat.js', 'vendor/firebase/firebase-auth-compat.js', 'vendor/firebase/firebase-firestore-compat.js',
  'vendor/zxing.min.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Uygulama dosyaları: önce ağ (GitHub'a yüklenen güncelleme ve config.js hemen gelsin), ağ yoksa önbellek.
// Büyük kütüphaneler (vendor/): önce önbellek.
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // kitap API'leri ve Firebase doğrudan ağdan
  var put = function (res) {
    if (res && res.ok) { var cp = res.clone(); caches.open(CACHE).then(function (c) { c.put(e.request, cp); }); }
    return res;
  };
  if (u.pathname.indexOf('/vendor/') >= 0) {
    e.respondWith(caches.match(e.request).then(function (r) { return r || fetch(e.request).then(put); }));
    return;
  }
  e.respondWith(new Promise(function (resolve) {
    var done = false;
    var fallback = function () { if (done) return; done = true; caches.match(e.request, { ignoreSearch: true }).then(function (r) { resolve(r || caches.match('index.html')); }); };
    var t = setTimeout(fallback, 3500); // yavaş bağlantıda önbellekten aç
    fetch(e.request).then(function (res) { clearTimeout(t); if (done) { put(res); return; } done = true; resolve(put(res)); }).catch(function () { clearTimeout(t); fallback(); });
  }));
});
