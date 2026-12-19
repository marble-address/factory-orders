/* gh1 (10 ديسمبر): فتح فوري — صفحة التطبيق وملفاته بتتفتح من الموبايل على طول، والنسخة الجديدة بتتحدث في الخلفية */
/* 11 ديسمبر: الإشعارات بقت Web Push من Supabase (من غير Firebase) */
var CACHE = 'ma-factory-shell-v3';
var MEDIA = 'ma-factory-media-v1'; /* wov1 */
var LIBS = ['https://cdn.jsdelivr.net/npm/@supabase/', 'https://cdn.jsdelivr.net/npm/'];
var BASE = '/factory-orders/';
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
  if (LIBS.some(function (p) { return r.url.indexOf(p) === 0; }) && /@\d|\/\d+\.\d+\.\d+\//.test(r.url)) {
    e.respondWith(caches.open(CACHE).then(function (c) { return c.match(r.url).then(function (hit) { return hit || fetch(r).then(function (res) { if (res && res.ok) c.put(r.url, res.clone()); return res; }); }); }));
    return;
  }
  /* صور الطلبات المصغّرة: اتفتحت مرة = تفتح تاني على طول (الملفات أسماؤها ثابتة ومبتتغيرش) */
  /* wov1 (19 ديسمبر): الصور الأصلية كمان (من غير تصغير Supabase) — صورة أمر التشغيل تتحمّل مرة واحدة وبعدها تفتح من الموبايل */
  if (u.hostname.indexOf('.supabase.co') > 0 && (u.pathname.indexOf('/storage/v1/render/image/public/') === 0 || (u.pathname.indexOf('/storage/v1/object/public/factory-media/') === 0 && /\.(jpe?g|png|webp)$/i.test(u.pathname))) && !r.headers.get('range')) {
    e.respondWith(caches.open(MEDIA).then(function (c) { return c.match(r.url).then(function (hit) { return hit || fetch(r).then(function (res) { if (res && res.ok) c.put(r.url, res.clone()); return res; }); }); }));
    return;
  }
  var kind = isShell(u); if (!kind) return;
  var key = u.origin + u.pathname.replace(/index\.html$/, '');
  e.respondWith(caches.open(CACHE).then(function (c) {
    return c.match(key).then(function (hit) {
      var net = fetch(r.url.split('?')[0], { cache: 'no-cache' }).then(function (res) { if (res && res.ok) c.put(key, res.clone()); return res; });
      if (hit) { e.waitUntil(net.catch(function () {})); return hit; }
      return net;
    });
  }));
});
self.addEventListener('push', function (e) {
  var d = {};
  try { d = e.data ? e.data.json() : {}; } catch (x) { d = { body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    list.forEach(function (c) { try { c.postMessage({ ma: 'push', title: d.title || '', body: d.body || '' }); } catch (x) {} });
    return self.registration.showNotification(d.title || 'تطبيق المصنع', { body: d.body || '', icon: BASE + 'icon-192.png', badge: BASE + 'icon-192.png', tag: d.tag || undefined, data: { wid: d.wid || '', url: d.url || BASE } });
  }));
});
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var d = (e.notification && e.notification.data) || {}, m = d.FCM_MSG || d, w = d.wid || (m.data && m.data.wid) || '';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (list) {
    for (var i = 0; i < list.length; i++) { var c = list[i]; if (c.url.indexOf(BASE) >= 0 && c.url.indexOf('/visits/') < 0) { if (w) try { c.postMessage({ maOpen: w }); } catch (x) {} return c.focus(); } }
    return self.clients.openWindow(BASE + (w ? '?o=' + w : ''));
  }));
});
