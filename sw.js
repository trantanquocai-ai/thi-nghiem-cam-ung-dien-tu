/* Lưu trang và phông chữ vào máy. Trang: luôn hỏi bản mới trước, mạng chậm quá 4 giây hoặc mất mạng thì dùng bản đã lưu. */
const KHO = 'cam-ung-1', TRANG = ['./', 'ho-tro.js', 'manifest.webmanifest'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(KHO).then(c => c.addAll(TRANG))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(L => Promise.all(L.filter(k => k.startsWith('cam-ung-') && k !== KHO).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const q = e.request, u = new URL(q.url); if (q.method !== 'GET') return;
  const phong = /^fonts\.(googleapis|gstatic)\.com$/.test(u.hostname); if (!phong && u.origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(KHO), khoa = q.mode === 'navigate' ? './' : q, san = await c.match(khoa);
    if (phong && san) return san;
    const mang = fetch(q.mode === 'navigate' ? new Request(q.url, { cache: 'no-cache' }) : phong ? q : new Request(q, { cache: 'no-cache' })).then(r => { if (r.ok || r.type === 'opaque') c.put(khoa, r.clone()); return r; });
    if (!san) return mang;
    mang.catch(() => { });
    return Promise.race([mang.catch(() => san), new Promise(r => setTimeout(r, 4000, san))]);
  })());
});
