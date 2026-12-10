/* gh1 (10 ديسمبر): فتح فوري — صفحة التطبيق وملفاته بتتفتح من الموبايل على طول، والنسخة الجديدة بتتحدث في الخلفية */
var CACHE = 'ma-factory-shell-v2';
var LIBS = ['https://cdn.jsdelivr.net/npm/@supabase/', 'https://cdn.jsdelivr.net/npm/', 'https://www.gstatic.com/firebasejs/10.12.2/'];
var BASE = '/factory-orders/';
var SHELL = [BASE + 'fast/', BASE + 'config.js', BASE + 'c/cloud-fast.js', BASE + 'c/cloud-supa.js'];
function isShell(u) {
  if (u.origin !== location.origin) return false;
  var p = u.pathname;
  if (p === BASE || p === BASE + 'index.html' || p === BASE + 'fast/' || p === BASE + 'fast/index.html') return 'page';
  if (p === BASE + 'config.js' || p.indexOf(BASE + 'c/') === 0) return 'asset';
  return false;
}
self.addEventListener('install', function (e) { self.skipWaiting(); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k.indexOf('ma-factory-shell-') === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var r = e.request; if (r.method !== 'GET') return;
  var u = new URL(r.url);
  // gh2: مكتبات بنسخة ثابتة (Supabase / Firebase) = من الموبايل على طول، من غير نت
  if (LIBS.some(function (p) { return r.url.indexOf(p) === 0; }) && /@\d|\/\d+\.\d+\.\d+\//.test(r.url)) {
    e.respondWith(caches.open(CACHE).then(function (c) { return c.match(r.url).then(function (hit) { return hit || fetch(r).then(function (res) { if (res && res.ok) c.put(r.url, res.clone()); return res; }); }); }));
    return;
  }
  var kind = isShell(u); if (!kind) return;
  var key = u.origin + u.pathname.replace(/index\.html$/, ''); // الكود (?k=) مش جزء من المفتاح
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(key).then(function (hit) {
      var net = fetch(r.url.split('?')[0] + (kind === 'asset' ? '' : ''), { cache: 'no-cache' }).then(function (res) {
        if (res && res.ok) c.put(key, res.clone());
        return res;
      });
      if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
      return net;
    });
  }));
});
self.addEventListener('notificationclick', function (e) {
  var d = (e.notification && e.notification.data) || {}, m = d.FCM_MSG || d, w = (m.data && m.data.wid) || '';
  if (!w) return;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    list.forEach(function (c) { try { c.postMessage({ maOpen: w }); } catch (x) {} });
  }));
});
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.12.2/firebase-messaging-compat.js');
firebase.initializeApp({ apiKey: 'AIzaSyDx3sNMVlyFrqDurwOEQEPxpadc-JmUA_Q', authDomain: 'marble-factory-orders.firebaseapp.com', projectId: 'marble-factory-orders',
  storageBucket: 'marble-factory-orders.firebasestorage.app', messagingSenderId: '924003405893', appId: '1:924003405893:web:264813354c6903aab5132c' });
firebase.messaging();
