/* MSD Client – Service Worker. Zwischenspeicher nur für die App selbst (und Schriften), nie für API-Antworten. */
const V = '__BUILD__', CACHE = 'msd-app-' + V, FONTS = 'msd-fonts-v1';
const abs = p => new URL(p, self.registration.scope).href, INDEX = abs('index.html');
const SHELL = ['index.html', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'].map(abs);

self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await Promise.all(SHELL.map(async u => { try { const r = await fetch(u, { cache: 'reload' }); if (!r.ok) throw new Error(r.status); await c.put(u, r); } catch (err) { if (u === INDEX) throw err; } }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('msd-app-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
  for (const c of await self.clients.matchAll({ type: 'window' })) c.postMessage({ type: 'VERSION', v: V });
})()));

self.addEventListener('message', e => { if (e.data?.type === 'GETV') e.source?.postMessage({ type: 'VERSION', v: V }); });

async function swr(name, r) {
  const c = await caches.open(name), hit = await c.match(r);
  const net = fetch(r).then(res => { if (res.ok || res.type === 'opaque') c.put(r, res.clone()); return res; }).catch(() => null);
  return hit || (await net) || new Response('', { status: 504 });
}
async function navFetch() {
  const c = await caches.open(CACHE);
  const net = fetch(INDEX, { cache: 'no-store' }).then(async res => { if (!res.ok) throw new Error(res.status); const b = await res.blob(), mk = () => new Response(b, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); c.put(INDEX, mk()); return mk(); });
  try { return await Promise.race([net, new Promise((_, rej) => setTimeout(rej, 4000))]); }
  catch (err) { return (await c.match(INDEX)) || net.catch(() => new Response('Offline – bitte Internetverbindung prüfen.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } })); }
}
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method === 'POST' && u.href === abs('share-target')) return e.respondWith(shareIn(r));
  if (r.method !== 'GET') return;
  if (/(^|\.)fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) return e.respondWith(swr(FONTS, r));
  if (u.origin !== location.origin) return;
  if (u.pathname.endsWith('/manifest.webmanifest')) return e.respondWith(manifestFetch(r));
  if (r.mode === 'navigate') return e.respondWith(navFetch());
  if (SHELL.includes(u.origin + u.pathname)) e.respondWith(swr(CACHE, r));
});

/* Teilen-Ziel: Datei(en)/Text zwischenspeichern, dann zur App weiterleiten */
async function shareIn(r) {
  try { const fd = await r.formData(), c = await caches.open('msd-share'); for (const k of await c.keys()) await c.delete(k);
    const files = fd.getAll('files').filter(f => f && typeof f !== 'string'), meta = { title: String(fd.get('title') || ''), text: String(fd.get('text') || ''), url: String(fd.get('url') || ''), files: [] };
    for (let i = 0; i < files.length; i++) { await c.put(abs('share/file-' + i), new Response(files[i], { headers: { 'Content-Type': files[i].type || 'application/octet-stream' } })); meta.files.push({ i, name: files[i].name, type: files[i].type, size: files[i].size }); }
    await c.put(abs('share/meta'), new Response(JSON.stringify(meta), { headers: { 'Content-Type': 'application/json' } }));
  } catch (err) { }
  return Response.redirect(abs('./') + '#/share', 303);
}
/* Benachrichtigung antippen */
self.addEventListener('notificationclick', e => { e.notification.close(); const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil((async () => { const cs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }), c = cs.find(x => x.url.startsWith(self.registration.scope)); if (c) { await c.focus(); c.postMessage({ type: 'OPEN', url }); } else await self.clients.openWindow(url); })()); });
/* Hintergrund-Abfrage (nur Chrome/Edge, Intervall bestimmt der Browser) */
const DB = () => new Promise((res, rej) => { const r = indexedDB.open('msd', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const kget = async k => { const d = await DB(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); };
const kset = async (k, v) => { const d = await DB(); return new Promise((res, rej) => { const q = d.transaction('kv', 'readwrite'); q.objectStore('kv').put(v, k); q.oncomplete = () => res(); q.onerror = () => rej(q.error); }); };
async function bgCheck() {
  const cfg = await kget('cfg'); if (!cfg?.nt || !(cfg.nt.chat || cfg.nt.cal) || Notification.permission !== 'granted') return;
  if ((await self.clients.matchAll({ type: 'window' })).some(c => c.visibilityState === 'visible')) return;
  const key = await kget('ck'), enc = await kget('cred'); if (!key || !enc) return;
  const cred = JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: enc.iv }, key, enc.ct)));
  const lr = await fetch(`${cred.base}/Api/v1.0/Token/CreateToken`, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ userName: cred.user, password: cred.pass, twoFactorCode: null, appId: cfg.appId }) }); if (!lr.ok) return;
  const lj = await lr.json(), tok = lj?.token || lj?.Token; if (!tok) return;
  const api = async p => { const r = await fetch(`${cred.base}/Api/v1.0/App/${encodeURIComponent(cred.school)}/${p}`, { headers: { Authorization: 'Bearer ' + tok, Accept: 'application/json' } }); return r.ok ? r.json() : []; };
  const show = (t, o) => self.registration.showNotification(t, { icon: 'icon-192.png', badge: 'icon-192.png', renotify: true, ...o });
  const seen = (await kget('seen')) || {}; seen.cal ||= {};
  if (cfg.nt.chat) { const list = (await api('Messenger/Index')).filter(c => !String(c.name || '').trim().startsWith('\u27E6MSDF-CH:')), prev = seen.unread; seen.unread = Object.fromEntries(list.map(c => [c.id, c.unReadCount || 0]));
    if (prev) for (const c of list) if ((c.unReadCount || 0) > (prev[c.id] || 0) && !c.isSilent) await show(c.name || c.creatorUserDisplayName || 'Neue Nachricht', { body: String(c.contentTeaser || 'Neue Nachricht').includes('\u27E6MSDF-E2E') ? '🔒 Verschlüsselte Nachricht' : String(c.contentTeaser || 'Neue Nachricht').includes('\u27E6MSDF') ? '📦 Datei als Text' : (c.contentTeaser || 'Neue Nachricht'), tag: 'chat-' + c.id, data: { url: './#/chat/' + c.id } }); }
  if (cfg.nt.cal) { const now = Date.now(), lead = (cfg.nt.lead || 60) * 60000;
    for (const ev of await api('Calendar/Index')) { const t = new Date(ev.from || ev.created).getTime(); if (!t || t < now - 300000 || t - lead > now) continue; const k = ev.id + '@' + ev.from; if (seen.cal[k]) continue; seen.cal[k] = now;
      await show(ev.name, { body: [new Date(t).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) + ' Uhr', ev.location, ev.category?.name].filter(Boolean).join(' · '), tag: 'cal-' + ev.id, data: { url: './#/kalender' } }); } }
  await kset('seen', seen);
}
self.addEventListener('periodicsync', e => { if (e.tag === 'msd-check') e.waitUntil(bgCheck().catch(() => { })); });

/* Manifest dynamisch: Theme-/Hintergrundfarbe aus der Einstellung der App (passt die System-Leiste an) */
async function manifestFetch(r) {
  const c = await caches.open(CACHE); let res;
  try { res = await fetch(r, { cache: 'no-store' }); if (res.ok) c.put(r, res.clone()); } catch (err) { res = await c.match(r); }
  if (!res) return new Response('{}', { status: 404 });
  try { const j = await res.clone().json(), mf = await kget('mf'); if (mf?.theme) { j.theme_color = mf.theme; j.background_color = mf.bg || mf.theme; } return new Response(JSON.stringify(j), { headers: { 'Content-Type': 'application/manifest+json' } }); } catch (err) { return res; }
}
