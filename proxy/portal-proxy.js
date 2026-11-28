/**
 * MSD Client – Portal-Proxy (Referenzimplementierung, UNGETESTET gegen eine echte Schule)
 *
 * Wozu: Der Stundenplan liegt im Web-Portal (/{schule}/schedule) und braucht dort eine Cookie-Anmeldung.
 * Eine Browser-App auf anderer Domain kann diese Cookies nicht verwenden. Dieser Proxy tauscht das
 * EINMAL-TOKEN der App (POST /Api/v1.0/App/App/OneTimeToken) gegen eine Portal-Sitzung, ruft den
 * Stundenplan ab und gibt nur das JSON zurück. Er speichert nichts und loggt nichts.
 *
 * Läuft auf Cloudflare Workers (Module-Syntax). Für Deno Deploy: Deno.serve((r) => worker.fetch(r, env)).
 *
 * Umgebungsvariablen:
 *   ALLOWED_ORIGINS  Adressen, von denen die App geladen wird, z. B. "https://msd.de.cool"
 *   ALLOWED_BASES    erlaubte Portal-Server (Standard: "https://meineschule.digital")
 *
 * Anfrage (POST, JSON): { base, school, token, date, params: { s | cog | t | view }, action?: 'page' }
 *   params.cog ist der NAME der Klasse/Gruppe (z. B. 10c, En1_10_8b), keine ID; alle Parameter leer = Vertretungsübersicht.
 *   action 'page' liefert nur die Auswahlliste (#Selection) der Stundenplan-Seite für die Ansichten.
 *
 * Ablauf (angenommen laut Spec, nicht überall bestätigt):
 *   GET {base}/Account/Login?token=…&inapp=1&returnurl=/{schule}/schedule  -> Set-Cookie (+ Redirects, nur gleiche Origin)
 *   GET {base}/{schule}/schedule?handler=Schedule&date=YYYY-MM-DD&cog=&t=&s={studentId}&view=  -> JSON
 */
const json = (o, status, h) => new Response(JSON.stringify(o), { status, headers: { ...h, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
const list = v => String(v || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);

export default {
  async fetch(req, env) {
    const origin = req.headers.get('Origin') || '', allowed = list(env.ALLOWED_ORIGINS), ok = allowed.includes(origin);
    const cors = { 'Access-Control-Allow-Origin': ok ? origin : 'null', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' };
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    if (req.method === 'GET' && !origin) return json({ ok: true, service: 'msd-portal-proxy', allowedOriginsConfigured: allowed.length }, 200, {}); // Direktaufruf im Browser: nur Statuscheck
    if (!ok) return json({ error: 'origin not allowed', yourOrigin: origin || null, hint: 'ALLOWED_ORIGINS muss exakt der Adresse der App entsprechen, z. B. https://msd.de.cool (ohne / am Ende)' }, 403, cors);
    if (req.method === 'GET') return json({ ok: true, service: 'msd-portal-proxy' }, 200, cors);
    if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405, cors);

    let b; try { b = await req.json(); } catch { return json({ error: 'bad json' }, 400, cors); }
    const bases = list(env.ALLOWED_BASES || 'https://meineschule.digital'), base = String(b.base || '').replace(/\/$/, '');
    if (!bases.includes(base)) return json({ error: 'base not allowed' }, 403, cors);
    const school = String(b.school || ''), token = String(b.token || ''), sid = String(b.studentId || ''), date = /^\d{4}-\d{2}-\d{2}$/.test(b.date) ? b.date : '', page = b.action === 'page', pr = b.params && typeof b.params === 'object' ? b.params : {};
    const qp = k => encodeURIComponent(String(pr[k] ?? (k === 's' ? sid : '')).slice(0, 200));
    if (!/^[\w-]+$/.test(school) || !token || (!page && !date)) return json({ error: 'missing or invalid fields' }, 400, cors);

    const jar = new Map(), origin0 = new URL(base).origin;
    const take = r => { for (const c of (r.headers.getSetCookie?.() || [])) { const kv = c.split(';')[0], i = kv.indexOf('='); if (i > 0) jar.set(kv.slice(0, i).trim(), kv.slice(i + 1)); } };
    const cookie = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    let url = `${base}/Account/Login?token=${encodeURIComponent(token)}&inapp=1&returnurl=${encodeURIComponent('/' + school + '/schedule')}`;
    try {
      for (let i = 0; i < 6; i++) {
        const r = await fetch(url, { redirect: 'manual', headers: { Cookie: cookie(), 'User-Agent': 'msd-client-portal-proxy' } }); take(r);
        const loc = r.headers.get('Location'); if (r.status >= 300 && r.status < 400 && loc) { const nu = new URL(loc, url); if (nu.origin !== origin0) return json({ error: 'cross-origin redirect blocked' }, 502, cors); url = nu.href; continue; } break;
      }
      if (!jar.size) return json({ error: 'no portal session' }, 401, cors);
      if (page) { const hr = await fetch(`${base}/${school}/schedule`, { headers: { Cookie: cookie(), Accept: 'text/html', 'User-Agent': 'msd-client-portal-proxy' }, redirect: 'manual' }), html = await hr.text(), m = /<select[^>]*id="Selection"[\s\S]*?<\/select>/i.exec(html); return json({ selection: m ? m[0] : '', status: hr.status }, 200, cors); }
      const sr = await fetch(`${base}/${school}/schedule?handler=Schedule&date=${date}&cog=${qp('cog')}&t=${qp('t')}&s=${qp('s')}&view=${qp('view')}`, { headers: { Cookie: cookie(), Accept: 'application/json', 'User-Agent': 'msd-client-portal-proxy' }, redirect: 'manual' });
      const text = await sr.text(); if (!sr.ok || /^\s*</.test(text)) return json({ error: 'portal denied', status: sr.status }, 502, cors);
      return new Response(text, { status: 200, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    } catch { return json({ error: 'portal unreachable' }, 502, cors); }
  },
};
