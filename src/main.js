import * as F from './ftt.js';
import * as E from './e2e.js';
const $ = s => document.querySelector(s), esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const fmt = v => v ? new Intl.DateTimeFormat('de-DE', { dateStyle: 'short', timeStyle: 'short' }).format(new Date(v)) : '';
const ic = n => `<span class="ms">${n}</span>`, KEY = 'msd-session';
const S = { route: 'login', hist: [], wide: false, base: 'https://meineschule.digital', school: '', token: '', info: null, profile: null, list: [], sel: null, det: null, q: '', tab: 0, chat: null, msgs: [], reply: null, rcp: [], err: '', loading: false, hip: 0, lim: false, reuse: true, man: false, pending: null };
const SECS = [['chats', 'Chats', 'chat_bubble'], ['home', 'Home', 'home'], ['personen', 'Personen', 'group'], ['medien', 'Medien', 'description'], ['kalender', 'Kalender', 'calendar_month'], ['stundenplan', 'Stundenplan', 'calendar_view_week'], ['infopoint', 'InfoPoint', 'school'], ['fundsachen', 'Fundsachen', 'inventory_2']];
let tt, timer; const toast = (t, e) => { const x = $('#toast'); x.textContent = t; x.className = 'toast show' + (e ? ' err' : ''); clearTimeout(tt); tt = setTimeout(() => x.className = 'toast', 3500); };
const guard = f => async (...a) => { try { return await f(...a); } catch (e) { toast(e.message || 'Fehler', 1); } };

async function http(url, o = {}) {
  const h = { Accept: 'application/json', ...(S.token && { Authorization: 'Bearer ' + S.token }), ...o.headers }; let body = o.body;
  if (body && !(body instanceof FormData) && typeof body !== 'string') { h['Content-Type'] = 'application/json'; body = JSON.stringify(body); }
  let r; try { r = await fetch(url, { ...o, headers: h, body }); } catch (e) { logApi(o.method || 'GET', url, 0, body, String(e)); throw new Error(navigator.onLine === false ? 'Keine Internetverbindung.' : 'Verbindung blockiert (CORS?). Der Server muss die Herkunft dieser Seite erlauben.'); }
  if (o.blob) { logApi(o.method || 'GET', url, r.status, body, '‹Binärdaten›'); if (r.status === 401 && await tryReauth(o, url)) return http(url, { ...o, _retry: 1 }); if (!r.ok) throw new Error(r.status + ' ' + r.statusText); return r.blob(); }
  const d = (r.headers.get('content-type') || '').includes('json') ? await r.json().catch(() => null) : await r.text().catch(() => null);
  logApi(o.method || 'GET', url, r.status, body, d);
  if (r.status === 401 && await tryReauth(o, url)) return http(url, { ...o, _retry: 1 });
  if (!r.ok) { const e = new Error(r.status + ' ' + r.statusText); e.data = d; throw e; } return d;
}
const app = (c, a = '', o) => http(`${S.base}/Api/v1.0/App/${encodeURIComponent(S.school)}/${c}${a ? '/' + a : ''}`, o);
const root = p => `${S.base}/${encodeURIComponent(S.school)}/${p}`;
/* Chat-Liste: Hilfs-Chats der Datei-als-Text-Funktion (Name ⟦MSDF-CH:<chatId>⟧) werden gemerkt, ungelesen markiert und ausgeblendet */
S.shadow = new Map();
const idx = async (qs = '') => { const all = await app('Messenger', 'Index' + qs) || [], out = [];
  for (const c of all) { const m = F.shadowMainId(c.name); if (!m) { if (c.contentTeaser) c.contentTeaser = E.isMsg(c.contentTeaser) ? E.LABEL : F.teaser(c.contentTeaser); out.push(c); continue; }
    (S.shadow.get(m) || S.shadow.set(m, new Set()).get(m)).add(c.id); if (c.unReadCount) app('Messenger', `Chat/${c.id}/MarkAsRead`, { method: 'POST', body: {} }).catch(() => { }); }
  return out; };
const students = () => S.info?.students || S.info?.Students || [];
const dl = guard(async (url, name) => { const a = document.createElement('a'); a.href = URL.createObjectURL(await http(url, { blob: true })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); });

/* ---------- Navigation ---------- */
function nav(r, anim = 'fade', back) { if (!back && S.route !== r) S.hist.push(S.route); S.route = r; S.anim = anim; if (SECS.some(s => s[0] === r)) openSec(r); else draw(); }
const goBack = () => { if (S.route === 'newchat') S.edit = null; if (S.route === 'person') { if (S.pfStack.length) { const s = S.pfStack.pop(); S.pf = s.pf; S.pfd = s.d; S.anim = ''; draw(); return; } if (location.hash.startsWith('#/profil')) history.replaceState(history.state, '', location.href.split('#')[0]); S.link = null; } const p = S.hist.pop() || 'chats'; S.anim = 'fade'; nav(p, 'fade', true); };
const isSec = () => SECS.some(s => s[0] === S.route);
/* ---------- Rendering ---------- */
const title = i => i.name || i.creatorUserDisplayName || i.title || 'Unbenannt';
const range = i => [fmt(i.from || i.created), i.to && fmt(i.to)].filter(Boolean).join(' – ');
const today = () => new Date(new Date().setHours(0, 0, 0, 0)), ts = i => new Date(i.to || i.from || i.created || 0);
const LI = { chats: i => [i.isInfoChannel ? 'campaign' : 'forum', title(i), i.contentTeaser || '', i.unReadCount], personen: i => ['person', i.displayName, i.studentClass || ''], medien: i => ['description', i.name, [mcat(i) !== NOCAT && mcat(i), i.creatorUserDisplayName, range(i)].filter(Boolean).join(' · ')], kalender: i => ['event', i.name, `${new Date(i.from || i.created).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit' })} · ${new Date(i.from || i.created).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })} Uhr`], infopoint: i => ['person', i.displayName || i.name, i.studentClass || ''] };
const searchBar = (ph, extra = '') => `<div class="search"><span class="ms">search</span><input id="q" placeholder="${ph}" value="${esc(S.q)}" autocomplete="off">${extra}</div>`;
const shell = (t, body, o = {}) => `<div class="shell ${S.wide && !mob() ? 'wide' : ''}"><nav class="rail ${mob() && S.navfit ? 'fit' : ''}"><div class="bar rail-bar" style="padding:0 0 0 4px;background:none"><button class="ib" data-a="wide" aria-label="Menü">${ic(S.wide ? 'menu_open' : 'menu')}</button></div>${railDests()}</nav><div class="main ${S.anim || 'fade'}"><header class="bar">${o.left || ''}<h1>${t}</h1>${o.acts || ''}${meBtn()}</header>${body}</div></div>`;
/* HIP */
const loginV = () => `<form class="login fade" id="login"><h1>MSD Client</h1><div class="card"><h3>Sicher angemeldet bleiben</h3><p>Zugangsdaten gehen direkt an den gewählten Server. Standardmäßig bleibt nur das Sitzungs-Token bis zum Schließen des Tabs erhalten; mit „Angemeldet bleiben“ werden sie verschlüsselt auf diesem Gerät gespeichert.</p></div>
${[['lBase', 'Server', 'dns', S.base, 'Voreingestellt: https://meineschule.digital'], ['lUser', 'Benutzername / E-Mail', 'person', S.prefUser || ''], ['lPass', 'Passwort', 'lock', '', ''], ['lTfa', '2FA-Code (falls nötig)', 'key', '', 'Nur bei aktivierter Zwei-Faktor-Authentifizierung']].map(([id, l, i, v, s]) => `<div><div class="tf ld"><span class="ms">${i}</span><input id="${id}" placeholder=" " value="${esc(v)}" type="${id === 'lPass' ? 'password' : 'text'}" autocomplete="off"><label>${l}</label></div>${s ? `<small style="padding:4px 16px;display:block;color:var(--on-surface-variant);font-size:12px">${s}</small>` : ''}</div>`).join('')}
${S.pending ? `<div class="tf"><select id="lSchool">${S.pending.map(s => `<option value="${esc(s.tag || s.Tag)}">${esc(s.name || s.Name)}</option>`).join('')}</select><label>Schule</label></div>` : ''}${sw('remember', 'Angemeldet bleiben (verschlüsselt auf diesem Gerät)', S.remember)}<div class="err">${esc(S.err)}</div><button class="btn f" id="lGo">${ic('login')}${S.pending ? 'Starten' : 'Anmelden'}</button></form>`;
const profilV = () => { const p = S.profile || {}, id = p.userId || p.UserId || '', sc = (p.schools || p.Schools || []).map(s => `${s.name || s.Name} (${s.tag || s.Tag})`).join(', ');
  return `<div class="main right" style="height:100dvh"><header class="bar"><button class="ib" data-a="back" aria-label="Zurück">${ic('arrow_back')}</button><h1>Profil</h1></header><div class="content"><div class="form"><div class="card" data-a="tapname" style="height:140px;justify-content:center;cursor:pointer;user-select:none;-webkit-user-select:none"><div style="display:flex;align-items:center;gap:16px">${avatar(meUid(), p.displayName || p.DisplayName, 72)}<div><h3 style="font-size:22px">${esc(p.displayName || p.DisplayName || 'Benutzer')}</h3><p>Dein Konto</p></div></div></div><div class="list"><button class="li" data-a="copyid"><span class="ic">${ic('fingerprint')}</span><span class="tx"><div class="h">User-ID</div><div class="s">Eindeutige Kennung deines Kontos</div></span>${ic('content_copy')}</button><div class="li"><span class="ic">${ic('school')}</span><span class="tx"><div class="h">Schulen</div><div class="s">${esc(sc || '–')}</div></span></div></div>${linkCard()}${themeCard()}${avCard()}${ftCard()}${e2cardH()}${navCard()}${appCard()}${credCard()}${ntCard()}${ttCard()}${S.debug ? dbgCard() : ''}<div class="grp"><button class="btn o" style="flex:1" data-a="web">Profil im Web bearbeiten</button><button class="btn t" style="flex:1" data-a="logout">Abmelden</button></div></div></div></div>`; };
const sw = (id, l, on) => `<div class="sw ${on ? 'on' : ''}" data-a="sw" data-v="${id}" role="switch" tabindex="0" aria-checked="${!!on}"><span>${l}</span><i></i></div>`;
/* ---------- Actions ---------- */
Object.assign(S, { cats: [], cat: '', known: new Map(), scanned: new Set(), edit: null, emo: null, mq: '', find: false, all: false, hipFull: false, hipTab: '', lim: false, reuse: true, editAuthors: [] });
let st; const imgCache = new Map();
const EMO_R = ['👍', '😂', '❤️', '🙏', '👎', '😢', '😠'], VOTE_K = /vote|reaction|emoji/i;
const EMO = '😀 😃 😄 😁 😆 😅 😂 🙂 😉 😊 😍 🥰 😘 😎 🤔 😐 😴 😢 😭 😡 🤯 😱 🤗 🙄 👍 👎 👏 🙏 💪 👋 🤝 👌 🎉 🎂 ❤️ 💙 💚 🔥 ⭐ ✅ ❌ ❓ ❗ 📚 ✏️ 🎒 🏫 ⏰ 🌟'.split(' ');
const catOf = c => S.cats.find(x => x.id === c.categoryId) || c.category, tagH = k => k?.name ? `<span class="tag">${esc(k.name)}</span>` : '';
const hl = t => { t = String(t ?? ''); if (!S.mq) return esc(t); return t.split(new RegExp('(' + S.mq.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi')).map((p, i) => i % 2 ? `<mark>${esc(p)}</mark>` : esc(p)).join(''); };
const chatQs = () => { const q = new URLSearchParams(); if (S.q.trim()) q.set('searchquery', S.q.trim()); if (S.cat) q.set('category', S.cat); return q.size ? '?' + q : ''; };
const loadChats = async () => { S.list = await idx(chatQs()); };

/* bekannte Kontakte (wie im Original) */
const rec = v => { const [key, text = ''] = String(v).split(/=(.*)/s); return { key: key.trim(), text }; }, fill = v => { const { key, text } = rec(v); return `${key}=${text || S.known.get(key) || ''}`; };
function addKnown(key, text) { if (!key) return; key = key.trim(); if (text || !S.known.has(key)) S.known.set(key, text || S.known.get(key) || ''); }
const addRec = v => { const { key, text } = rec(v); addKnown(key, text); };
async function resolveNames() { const ids = [...S.known].filter(([k, t]) => !t && /^U:USER:[0-9a-f-]{36}$/i.test(k)).map(([k]) => k.slice(7)); for (let i = 0; i < ids.length; i += 100) { try { (await app('App', 'Users', { method: 'POST', body: ids.slice(i, i + 100) }) || []).forEach(u => addKnown(`U:USER:${u.id}`, u.displayname || u.displayName)); } catch (e) { break; } } }
async function harvest() { try { students().forEach(s => addKnown(`P:STUDENT:${s.id}`, s.displayName)); const chats = await idx(); chats.forEach(c => addKnown(c.creatorUserId && `U:USER:${c.creatorUserId}`, c.creatorUserDisplayName)); const todo = chats.filter(c => !S.scanned.has(c.id)); let n = 0; await Promise.all([0, 1, 2, 3].map(async () => { while (n < todo.length) { const c = todo[n++]; try { ((await app('Messenger', `Chat/${c.id}/Info`))?.recipients || []).forEach(addRec); S.scanned.add(c.id); } catch (e) { } } })); for (const s of students().slice(0, 10)) { try { learnStudent(await app('School', `Student/${encodeURIComponent(s.id)}`)); } catch (e) { } } await resolveNames(); } catch (e) { } }

/* Liste */
/* Medien laden: Standardliste + je Kategorie (analog zu den Chats: Index?category=ID), zusammengeführt nach ID und mit Kategorie versehen. Fehlende/abweichende Endpunkte werden toleriert. */
const asList = d => Array.isArray(d) ? d : Array.isArray(d?.items) ? d.items : Array.isArray(d?.Items) ? d.Items : [];
async function loadMedia() { const [base, cats] = await Promise.all([app('Media', 'Index'), app('Media', 'Categories').catch(() => [])]), list = asList(base), seen = new Map(list.map(x => [String(x.id), x]));
  S.mcats = asList(cats).filter(c => c && c.id != null && c.name);
  await Promise.all(S.mcats.map(async c => { let r = []; try { r = asList(await app('Media', 'Index?category=' + encodeURIComponent(c.id))); } catch (e) { } for (const x of r) { const k = String(x.id), o = seen.get(k); if (o) { if (!o._mcat) o._mcat = c.name; } else { x._mcat = c.name; seen.set(k, x); list.push(x); } } }));
  return list; }
/* Medien: Kategorie eines Eintrags (je nach API-Antwort Objekt, Name oder ID) */
const NOCAT = 'Ohne Kategorie', mcat = i => { if (i._mcat) return i._mcat; const c = i.category ?? i.mediaCategory ?? i.categorie; let n = typeof c === 'string' ? c : c?.name ?? c?.displayName ?? c?.title; if (!n) n = i.categoryName ?? i.categoryDisplayName ?? i.categoryTitle; if (!n && (i.categoryId ?? c?.id) != null) n = (S.mcats || []).find(x => String(x.id) === String(i.categoryId ?? c?.id))?.name; return String(n ?? '').trim() || NOCAT; };
const mediaTabs = () => { const cs = [...new Set([...S.list.map(mcat), ...(S.mcats || []).map(c => c.name)])].sort((a, b) => a === NOCAT ? 1 : b === NOCAT ? -1 : a.localeCompare(b, 'de')); return [['Alle', () => 1], ...(cs.length > 1 || cs[0] !== NOCAT ? cs.map(n => [n, i => mcat(i) === n]) : [])]; };
const tabs = () => S.route === 'chats' ? [['Alle', () => 1], ['Infokanäle', i => i.isInfoChannel || /infokanal/i.test(`${i.name || ''} ${i.contentTeaser || ''}`)], ['Gepinnt', i => i.isPinned]] : S.route === 'medien' ? mediaTabs() : S.route === 'kalender' ? [['Alle', () => 1], ...[...new Set(S.list.map(i => i.category?.name).filter(Boolean))].sort().map(n => [n, i => i.category?.name === n])] : null;
const relDay = d => { const n = Math.round((new Date(d).setHours(0, 0, 0, 0) - today()) / 864e5); return n === 0 ? 'Heute' : n === 1 ? 'Morgen' : n > 1 && n < 15 ? `in ${n} Tagen` : n < 0 ? 'vorbei' : ''; };
const rows = () => { const q = S.q.toLowerCase(), t = tabs()?.[S.tab]; const R = S.list.map((it, i) => [it, i]).filter(([it]) => (S.route === 'chats' || !q || JSON.stringify(LI[S.route] ? LI[S.route](it) : [it.name, it.location, it.text]).toLowerCase().includes(q)) && (!t || t[1](it))); if (S.route === 'kalender') R.sort((a, b) => new Date(a[0].from || a[0].created) - new Date(b[0].from || b[0].created)); return R; };
const chipInner = () => (tabs() || []).map((t, k) => `<button class="chip ${k === S.tab ? 'on' : ''}" data-a="tab" data-v="${k}">${k === S.tab ? ic('check') : ''}${esc(t[0])}</button>`).join('');
const chipRow = () => tabs() && tabs().length > 1 ? `<div class="chips" id="chips">${chipInner()}</div>` : '';
const catSel = () => S.cats.length ? `<div class="tf"><select id="cat"><option value="">Alle Kategorien</option>${S.cats.map(c => `<option value="${c.id}" ${String(S.cat) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select><label>Kategorie</label><span class="ms" style="left:auto;right:12px;pointer-events:none">arrow_drop_down</span></div>` : '';
const listHtml = () => { if (S.loading) return loadingH(); const R = rows(); if (!R.length) return '<div class="empty">Keine Einträge.</div>'; let last = '';
  return R.map(([it, i]) => { const on = S.sel === i || (S.chat && S.chat.id === it.id) ? ' on' : '';
    if (S.route === 'chats') { const un = it.unReadCount; return `<button class="li${on}${un ? ' unread' : ''}" data-a="pick" data-v="${i}"><span class="ic ${it.isPinned ? 'pin' : ''}">${ic(it.isPinned ? 'push_pin' : /infokanal/i.test(it.contentTeaser || '') ? 'campaign' : 'forum')}</span><span class="tx"><div class="h">${esc(title(it))}</div><div class="s">${esc(it.contentTeaser || '')}</div>${tagH(catOf(it))}</span>${un ? `<span class="badge">${un}</span>` : ''}</button>`; }
    if (S.route === 'kalender') { const d = new Date(it.from || it.created), g = d.toLocaleDateString('de-DE', { month: 'long', year: 'numeric' }), tm = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' }), h = g !== last ? `<div class="gh">${g}</div>` : ''; last = g;
      return h + `<button class="li${on}" data-a="pick" data-v="${i}"><span class="ic dayb"><b>${d.getDate()}</b><small>${d.toLocaleDateString('de-DE', { weekday: 'short' })}</small></span><span class="tx"><div class="h">${esc(it.name)}</div><div class="s">${[tm !== '00:00' ? tm + ' Uhr' : 'Ganztägig', it.location, it.category?.name].filter(Boolean).map(esc).join(' · ')}</div></span><span class="rel">${relDay(d)}</span></button>`; }
    const [icon, h, s] = LI[S.route](it); return `<button class="li${on}" data-a="pick" data-v="${i}"><span class="ic">${ic(icon)}</span><span class="tx"><div class="h">${esc(h)}</div><div class="s">${esc(s)}</div></span></button>`; }).join(''); };
function draw() {
  const r = S.route, A = $('#app'); let h = '';
  if (r === 'login') h = loginV(); else if (r === 'profil') h = profilV(); else if (r === 'person') h = personV(); else if (r === 'share') h = shareV(); else if (r === 'newchat') h = newchatV(); else if (r === 'home') h = homeV(); else if (r === 'infopoint') h = infoV(); else if (r === 'fundsachen') h = lostV(); else if (r === 'stundenplan') h = ttV();
  else { const ch = r === 'chats'; h = shell(SECS.find(s => s[0] === r)[1], `<div class="content"><div class="split ${detOpen() ? 'det' : ''}"><div class="left" style="width:${ch ? 400 : 380}px">${ch ? `<div style="display:flex;gap:8px;align-items:center">${searchBar('Chats durchsuchen')}<button class="ib f" style="width:56px;height:56px" data-a="newchat" aria-label="Neuer Chat">${ic('add')}</button></div>${catSel()}` : searchBar({ personen: 'Person suchen …', medien: 'Medien durchsuchen …', kalender: 'Termine suchen …' }[r])}${chipRow()}<div class="list ${r === 'kalender' ? 'cal' : ''}" id="list">${listHtml()}</div></div><div class="box" id="detail">${detailHtml()}</div></div></div>`); }
  const oc = document.querySelector('.main>.content');
  if (S.drawn === r && oc && r !== 'login' && r !== 'share') { const tp = document.createElement('template'); tp.innerHTML = h; const nc = tp.content.querySelector('.main>.content'); if (nc) { oc.className = nc.className; oc.innerHTML = nc.innerHTML; bind(); if (r === 'chats' && S.chat) { const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight; } S.anim = ''; return; } }
  A.innerHTML = h; S.drawn = r; bind(); if (mob()) $('.rail .dest.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }); if (r === 'chats' && S.chat) { const m = $('#msgs'); if (m) m.scrollTop = m.scrollHeight; } S.anim = '';
}
const drawList = () => { const l = $('#list'); if (l) l.innerHTML = listHtml(); syncSplit(); };
const mqCount = () => { const n = $('#mqc'); if (n) n.textContent = S.mq ? `${visible().length} Treffer${S.all ? '' : ' …'}` : ''; };
const drawDetail = b => { const d = $('#detail'); if (!d) return; const k = $('#msgs'), keep = k ? k.scrollHeight - k.scrollTop : 0; d.innerHTML = detailHtml(); bind(); const n = $('#msgs'); if (n) n.scrollTop = b ? n.scrollHeight : n.scrollHeight - keep; mqCount(); syncSplit(); };
async function openSec(r) {
  S.sel = S.det = S.chat = null; S.dpush = false; S.dload = false; S.q = ''; S.tab = 0; S.list = []; S.loading = true; S.mq = ''; S.find = false; clearInterval(timer); draw();
  await guard(async () => {
    const L = { chats: async () => (await loadChats(), S.list), home: async () => (S.info = await app('School', 'Index'), []), personen: async () => (S.info = await app('School', 'Index'), students()), medien: loadMedia, kalender: () => app('Calendar', 'Index'),
      infopoint: async () => { const d = await app('HIP', 'Index'); return d?.students || d?.Students || []; }, fundsachen: () => app('LostAndFound', 'Index'), stundenplan: async () => (S.info = await app('School', 'Index'), students()) };
    S.list = await L[r]() || [];
  })();
  S.loading = false; if (S.route !== r) return; if (r === 'stundenplan') { ttInit(); return; } if (r === 'home') ttHomeLoad(); if (r === 'infopoint' && S.list[0]) { await pick(0); return; } if (r === 'kalender' && rows().length && !mob()) { await pick(rows()[0][1]); return; } if (r === 'chats') timer = setInterval(tick, 20000); draw();
}
const tick = guard(async () => { if (document.hidden || S.route !== 'chats') return; await loadChats(); drawList(); if (S.chat && S.msgs.length) { const id = S.chat.id, el = $('#msgs'), near = el.scrollHeight - el.scrollTop < el.clientHeight + 120, f = await e2dec(id, await app('Messenger', `Chat/${id}/ItemsAfter/${S.msgs.at(-1).id}?maxitems=1000`) || []), cur = await app('Messenger', `Chat/${id}/Items?page=1&pagesize=30`) || []; if (S.chat?.id !== id) return; let ch = f.length > 0;
  cur.forEach(n => { const m = S.msgs.find(x => x.id === n.id); if (!m) return; const b = JSON.stringify(reacts(m)); Object.keys(m).filter(k => VOTE_K.test(k) && !(k in n)).forEach(k => delete m[k]); Object.keys(n).filter(k => VOTE_K.test(k)).forEach(k => m[k] = n[k]); delete m._my; if (JSON.stringify(reacts(m)) !== b) ch = true; });
  if (f.length) { S.msgs.push(...f); markRead(); } if (ch) renderMsgs(near); } });

/* Detail */
function detailHtml() {
  const r = S.route; if (S.dload) return `<div class="dh mobonly">${mbk()}</div>${loadingH()}`; if (r === 'chats') return chatV(); if (!S.det) return '<div class="empty">Wähle einen Eintrag aus der Liste.</div>'; const d = S.det, it = S.list[S.sel] || {};
  const head = (t, s, a = '') => `<div class="dh">${mbk()}<div class="t"><b>${esc(t)}</b><span>${esc(s)}</span></div>${a}${S.debug ? `<button class="ib" data-a="rawdet" title="Rohdaten (Debug)">${ic('data_object')}</button>` : ''}</div>`;
  if (r === 'personen') { const rk = p => p.userId ? `U:USER:${p.userId}=${p.userDisplayName || p.displayName}` : `P:${p.type}:${p.id}=${p.displayName}`;
    const prow = (p, sub, icon) => `<div class="li" data-a="pf" data-o="${esc(JSON.stringify({ kind: 'person', id: p.id, type: p.type, userId: p.userId, name: p.displayName }))}" style="cursor:pointer">${S.av && p.userId ? avatar(p.userId, p.displayName, 40, icon) : `<span class="ic">${ic(icon)}</span>`}<span class="tx"><div class="h">${esc(p.displayName)}</div><div class="s">${esc(sub || p.type || '')}</div></span><button class="ib" data-a="chatWith" data-r="${esc(rk(p))}" aria-label="Schreiben">${ic('chat')}</button></div>`;
    const sec = (ti, info, icon, kindL, force) => { const seen = new Set(), ds = info?.details || [], list = Array.isArray(info) ? [{ persons: info }] : info ? (kindL === 'Fach' ? [...ds, info] : [info, ...ds]) : [];
      const rows = list.flatMap(e => [...(e.persons || []).filter(p => p && !seen.has(p.id) && seen.add(p.id)).map(p => prow(p, e.displayName, icon))]).filter(Boolean);
      return rows.length ? `<div class="gh" style="padding-left:20px">${ti}</div><div class="list" style="flex:none;padding:0 16px">${rows.join('')}</div>` : ''; };
    const body = sec('Fachlehrer', d.subjectInfo, 'school', 'Fach', false) + sec('Klasse', d.studentClassInfo, 'groups', 'Klasse', true) + sec('Gruppen', d.studentGroupInfo, 'groups', 'Gruppe', true) + sec('Eltern', d.parents, 'family_restroom', '', false) + sec('Weitere', d.partners, 'person', '', false);
    return head(d.displayName, `Klasse ${d.studentClass || it.studentClass || '–'}`, `<div class="grp"><button class="btn f" data-a="chatWith" data-r="${esc(`P:STUDENT:${d.id}=${d.displayName}`)}">Chat starten</button><button class="btn t" data-a="go" data-v="infopoint">Fehlzeiten</button><button class="btn t" data-a="pf" data-o="${esc(JSON.stringify({ kind: 'student', id: d.id, userId: d.userId, name: d.displayName }))}">Profil</button></div>`) + `<div style="overflow:auto;padding-bottom:16px;flex:1">${body || '<div class="empty">Keine zugeordneten Personen.</div>'}</div>`; }
  if (r === 'medien') return head(d.name, `${d.creatorUserDisplayName || ''} · ${range(d)}`, `<div class="grp"><button class="btn f" data-a="openMedia">Öffnen</button><button class="btn t" data-a="share">Teilen</button></div>`) + `<div style="padding:0 20px 16px;overflow:auto;white-space:pre-wrap">${rich(d.content, false)}<div style="margin-top:12px"><button class="btn o" style="height:40px" data-a="like">${ic(d.liked ? 'favorite' : 'favorite_border')}${d.liked ? 'Like entfernen' : 'Gefällt mir'} (${d.likeCount || 0})</button> ${d.confirmReceive && !d.isConfirmed ? '<button class="btn f" style="height:40px" data-a="confirm">Empfang bestätigen</button>' : ''}</div>${(d.attachments || []).map(a => { const n = (a.mediaFileName || 'Anhang') + (a.mediaExtension || ''); return `<div class="li" style="margin-top:8px"><span class="ic">${ic('attach_file')}</span><span class="tx"><div class="h">${esc(n)}</div><div class="s">${esc(a.mediaSize || '')}</div></span><button class="ib" data-a="dlm" data-id="${a.id}" data-n="${esc(n)}">${ic('download')}</button></div>`; }).join('')}</div>`;
  if (r === 'kalender') { const b = (v, l) => `<button class="btn ${d.confirmAnswer === v ? 'f' : 'o'}" style="height:40px" data-a="ans" data-v="${v}">${l}</button>`; return head(d.name || it.name, `${range(d)}${d.location ? ' · ' + d.location : ''}`) + `<div style="padding:0 20px 16px;white-space:pre-wrap">${tagH(d.category || it.category)}<p>${rich(d.text || 'Keine Beschreibung.', false)}</p>${d.confirmReceive ? `<div class="grp" style="margin-top:16px">${b(1, 'Zusagen')}${b(2, 'Absagen')}${b(0, 'Keine Antwort')}</div>` : ''}</div>`; }
  return '';
}

/* Chat */
/* Reaktionen lesen (tolerant gegenüber dem Antwortformat) */
const meId = () => String(S.profile?.userId || S.profile?.UserId || '').toLowerCase();
function reacts(m) {
  const map = new Map(), add = (e, n, mine, who) => { if (typeof e !== 'string' || !e.trim()) return; e = e.trim(); const o = map.get(e) || { e, n: 0, mine: false, who: [] }; o.n += n; o.mine = o.mine || mine; if (who) o.who.push(who); map.set(e, o); };
  const item = x => { if (typeof x === 'string') return add(x, 1, false, ''); if (x && typeof x === 'object') { const uid = String(x.userId ?? x.creatorUserId ?? x.user?.id ?? '').toLowerCase(); add(x.vote ?? x.emoji ?? x.reaction ?? x.value ?? x.text ?? x.key, Number(x.count ?? x.voteCount ?? x.total ?? 1) || 1, !!(x.isFromMe ?? x.isMine ?? x.mine ?? x.own ?? x.isOwn ?? x.self) || (!!uid && uid === meId()), x.userDisplayName || x.creatorUserDisplayName || x.displayName || x.name || ''); } };
  for (const [k, v] of Object.entries(m)) { if (!VOTE_K.test(k) || k === 'vote' || k[0] === '_' || v == null || typeof v === 'boolean' || typeof v === 'number') continue;
    if (Array.isArray(v)) v.forEach(item); else if (typeof v === 'object') { const es = Object.entries(v); if (es.length && es.every(([, y]) => typeof y === 'number' || Array.isArray(y))) es.forEach(([e, y]) => { const arr = Array.isArray(y) ? y : []; add(e, Array.isArray(y) ? y.length : y, arr.some(u => String(u?.userId ?? u?.id ?? u).toLowerCase() === meId()), arr.map(u => typeof u === 'object' ? u.userDisplayName || u.displayName || '' : '').filter(Boolean).join(', ')); }); else item(v); } else item(v); }
  if (typeof m.vote === 'string' && m.vote.trim()) { const o = map.get(m.vote.trim()); if (o) o.mine = true; else add(m.vote, 1, true, ''); }
  if ('_my' in m) { map.forEach((o, e) => { if (o.mine) { o.n--; o.mine = false; if (o.n <= 0) map.delete(e); } }); if (m._my) { const o = map.get(m._my); if (o) { o.n++; o.mine = true; } else add(m._my, 1, true, ''); } }
  return [...map.values()];
}
const myOf = m => reacts(m).find(r => r.mine)?.e;
const reactH = m => { const R = reacts(m); return R.length ? `<div class="reacts">${R.map(r => `<button class="react ${r.mine ? 'mine' : ''}" ${r.mine ? `data-a="vote" data-e=""` : EMO_R.includes(r.e) ? `data-a="vote" data-e="${r.e}"` : 'data-a="react"'} data-id="${m.id}" title="${esc(r.who.join(', ') || (r.mine ? 'Deine Reaktion' : ''))}">${esc(r.e)}${r.n > 1 ? ` <small>${r.n}</small>` : ''}</button>`).join('')}</div>` : ''; };
/* LoadingIndicator (Shape-Morphing in Container-Kreis) */
const LSH = [[9, .12], [5, .11], [2, .17], [12, .13], [4, .12], [8, .15], [3, .09]], lr = (s, th) => 1 + s[1] * Math.cos(s[0] * th);
const lod = (size = 48) => `<span class="lod" role="status" aria-label="Lädt" style="--s:${size}px"><svg viewBox="-24 -24 48 48" aria-hidden="true"><circle r="24"/><path/></svg></span>`, loadingH = () => `<div class="empty">${lod(48)}</div>`;
function lodTick(t) {
  const ps = document.querySelectorAll('.lod path'); if (!ps.length) return; if (matchMedia('(prefers-reduced-motion:reduce)').matches) t = 0;
  const k = t / 700, i = Math.floor(k) % LSH.length, g = Math.min(1, (k - Math.floor(k)) / .72), x = g - 1, s = 1 + 2.70158 * x * x * x + 1.70158 * x * x, A = LSH[i], B = LSH[(i + 1) % LSH.length], rot = t / 1100; let d = '';
  for (let j = 0; j <= 96; j++) { const th = j / 96 * Math.PI * 2, r = 15.5 * ((1 - s) * lr(A, th) + s * lr(B, th)), a = th + rot; d += (j ? 'L' : 'M') + (Math.cos(a) * r).toFixed(2) + ' ' + (Math.sin(a) * r).toFixed(2); }
  ps.forEach(p => p.setAttribute('d', d + 'Z'));
}
requestAnimationFrame(function L(t) { lodTick(t); requestAnimationFrame(L); });
/* Mobil: Master-Detail */
const mob = () => matchMedia('(max-width:720px)').matches, MD = ['chats', 'personen', 'medien', 'kalender'];
const detOpen = () => MD.includes(S.route) && S.sel != null, syncSplit = () => { const s = document.querySelector('.split'); if (s) s.classList.toggle('det', detOpen()); };
const mbk = () => `<button class="ib mback" data-a="closedet" aria-label="Zurück">${ic('arrow_back')}</button>`;
const mobPush = r => { if (mob() && !S.dpush && MD.includes(r)) { history.pushState({ d: 1 }, ''); S.dpush = true; } };
function closeDetailNow() { S.sel = null; S.chat = null; S.det = null; S.dload = false; S.reply = S.att = null; S.find = false; S.mq = ''; drawList(); drawDetail(); }
matchMedia('(max-width:720px)').addEventListener('change', () => { S.drawn = null; draw(); });
const visible = () => S.mq ? S.msgs.filter(m => `${m.content || ''} ${m.creatorUserDisplayName || ''} ${m.attachmentName || ''}`.toLowerCase().includes(S.mq)) : S.msgs;
const msgsHtml = () => visible().map(m => `<div class="msg ${m.isFromMe ? 'me' : ''}">${m.isFromMe ? '' : m.creatorUserId ? `<button class="avbtn" data-a="pf" data-o="${uo(m.creatorUserId, m.creatorUserDisplayName)}" aria-label="Profil">${avatar(m.creatorUserId, m.creatorUserDisplayName, 36)}</button>` : avatar('', m.creatorUserDisplayName, 36)}<div class="mc"><div class="card">${m.replyToMessage ? `<div class="q">${esc(F.teaser(m.replyToMessage.content) || 'Anhang')}</div>` : ''}${bodyH(m)}<p>${m.isFromMe || !m.creatorUserId ? hl(m.isFromMe ? 'Du' : m.creatorUserDisplayName || 'Unbekannt') : `<span class="who" data-a="pf" data-o="${uo(m.creatorUserId, m.creatorUserDisplayName)}">${hl(m.creatorUserDisplayName || 'Unbekannt')}</span>`} · ${m.enc === 1 ? '🔒 ' : m.enc === 2 ? '⚠ ' : ''}${fmt(m.created)}</p>${S.debug ? `<p class="dbgid">id ${esc(m.id)} · user ${esc(m.creatorUserId || '–')}</p>` : ''}${reactH(m)}</div>${S.emo === String(m.id) ? `<div class="emojis">${EMO_R.map(e => `<button class="${myOf(m) === e ? 'on' : ''}" data-a="vote" data-id="${m.id}" data-e="${e}">${e}</button>`).join('')}${myOf(m) ? `<button data-a="vote" data-id="${m.id}" data-e="" title="Reaktion entfernen">✕</button>` : ''}</div>` : ''}<div class="acts"><button class="ib" data-a="react" data-id="${m.id}" aria-label="Reagieren">${ic('add_reaction')}</button><button class="ib" data-a="reply" data-id="${m.id}" aria-label="Antworten">${ic('reply')}</button>${F.isFileMessage(m.content) ? `<button class="ib" data-a="ftdel" data-id="${m.id}" aria-label="Ganze Datei löschen" title="Ganze Datei löschen">${ic('delete_sweep')}</button>` : ''}${S.debug ? `<button class="ib" data-a="rawmsg" data-id="${m.id}" aria-label="Rohdaten">${ic('data_object')}</button>` : ''}${m.canDelete || m.isFromMe || S.chat.isOwner ? `<button class="ib" data-a="delmsg" data-id="${m.id}" aria-label="Löschen">${ic('delete')}</button>` : ''}</div></div></div>`).join('') || `<div class="empty">${S.mq ? 'Keine Treffer.' : 'Noch keine Nachrichten.'}</div>`;
const renderMsgs = bottom => { const el = $('#msgs'); if (!el) return; const keep = el.scrollHeight - el.scrollTop; el.innerHTML = msgsHtml(); mqCount(); el.scrollTop = bottom ? el.scrollHeight : S.mq ? 0 : el.scrollHeight - keep; };
function chatV() {
  const c = S.chat; if (!c) return '<div class="empty">Wähle einen Chat aus der Liste.</div>';
  const a = (n, v, t, on) => `<button class="ib ${on ? 'sel' : ''}" data-a="${n}" title="${t}" aria-label="${t}">${ic(v)}</button>`;
  return `<div class="dh">${mbk()}<div class="t"><b>${esc(title(c))}</b><span>${c.canPost === false ? 'Schreiben nicht erlaubt' : c.isOwner ? 'Du bist Besitzer' : ''}</span>${tagH(catOf(c))}</div><div class="grp"><span id="e2btn">${e2btnH()}</span>${a('chatinfo', 'info', 'Chat-Info')}${S.debug ? a('rawchat', 'data_object', 'Rohdaten (Debug)') : ''}${a('findmsg', 'search', 'Im Verlauf suchen', S.find)}${a('editchat', 'edit', 'Chat bearbeiten')}${a('older', 'history', 'Ältere Nachrichten')}${a('mute', 'notifications_off', 'Stumm schalten', c.isSilent)}${a('pin', 'push_pin', 'Anheften', c.isPinned)}${c.isOwner ? a('delchat', 'delete', 'Chat löschen') : ''}</div></div>
<div id="e2b">${e2banner()}</div><div class="comp ${S.find ? '' : 'hidden'}" id="msearch"><div class="search" style="flex:1"><span class="ms">search</span><input id="mq" placeholder="In diesem Chat suchen …" value="${esc(S.mq)}" autocomplete="off"><span id="mqc"></span></div></div><div class="msgs" id="msgs">${msgsHtml()}</div>
${c.canPost === false ? '' : `${S.reply || S.att ? `<button class="chip on" style="margin:0 16px;align-self:flex-start;border-radius:8px;flex:none" data-a="clearchip">${S.reply ? 'Antwort an ' + esc(S.reply.creatorUserDisplayName || '') : ''} ${S.att ? ic('attach_file') + esc(S.att.name) : ''} ${ic('close')}</button>` : ''}<div class="emopanel hidden" id="emoP">${EMO.map(e => `<button type="button" data-a="emoins" data-e="${e}">${e}</button>`).join('')}</div><form class="comp" id="comp"><div class="grp"><button type="button" class="ib t" data-a="emo" aria-label="Emoji wählen">${ic('sentiment_satisfied')}</button><button type="button" class="ib t" data-a="attach" aria-label="Anlage hinzufügen">${ic('attach_file')}</button>${S.ftOn ? `<button type="button" class="ib t" data-a="attachT" aria-label="Datei als Text senden" title="Datei als Text senden (experimentell)">${ic('text_snippet')}</button>` : ''}</div><div class="tf f"><input id="msg" placeholder=" " autocomplete="off"><label>Nachricht schreiben …</label></div><button class="ib f" style="width:56px;height:56px" aria-label="Senden">${ic('send')}</button><input type="file" id="file" class="hidden"><input type="file" id="fileT" class="hidden"></form>`}`;
}
const markRead = async () => { const ids = S.msgs.filter(m => !m.isRead).map(m => m.id); await app('Messenger', `Chat/${S.chat.id}/MarkAsRead`, { method: 'POST', body: ids.length ? { ids } : {} }); S.msgs.forEach(m => m.isRead = true); const c = S.list.find(x => x.id === S.chat.id); if (c) c.unReadCount = 0; drawList(); };
const openChat = async c => { S.chat = null; S.dload = true; drawList(); drawDetail(); try { const ch = await app('Messenger', `Chat/${c.id}`); S.msgs = await e2dec(c.id, await app('Messenger', `Chat/${c.id}/Items?page=1&pagesize=30`) || []); S.chat = ch; } catch (e) { S.dload = false; drawDetail(); throw e; } S.dload = false; S.reply = S.att = null; S.mq = ''; S.find = false; S.all = false; S.emo = null; S.msgs.forEach(m => addKnown(m.creatorUserId && `U:USER:${m.creatorUserId}`, m.creatorUserDisplayName)); drawList(); drawDetail(true); await markRead(); ftRestore(); e2init(S.chat); };
const loadAll = guard(async () => { if (!S.chat || S.all || S.busy) return; S.busy = 1; try { for (let n = 0; n < 100 && !S.all && S.mq; n++) { const o = await e2dec(S.chat.id, await app('Messenger', `Chat/${S.chat.id}/ItemsBefore/${S.msgs[0]?.id || ''}`) || []); if (!o.length) S.all = true; else { S.msgs = [...o, ...S.msgs]; renderMsgs(); } } } finally { S.busy = 0; renderMsgs(); } });
const send = guard(async () => { const content = $('#msg').value; if (!S.chat || (!content.trim() && !S.att)) return; const b = { content }, cid = S.chat.id; if (content && e2s(cid).want && E2.pend.get(e2k(cid))?.changed) return toast('Der Schlüssel deines Gegenübers hat sich geändert – bitte zuerst in den Verschlüsselungs-Details prüfen.', 1); if (content && e2on(cid)) b.content = await e2enc(cid, content); if (S.att) b.tempId = S.att.tempId; if (S.reply) b.replyToMessageId = S.reply.id; const m = await app('Messenger', `Chat/${cid}/Create`, { method: 'POST', body: b }); S.att = S.reply = null; if (m) { await e2dec(cid, [m]); S.msgs.push(m); } drawDetail(true); $('#msg')?.focus(); loadChats().then(drawList); });
const tog = async (ep, p) => { const v = !S.chat[p]; await app('Messenger', `Chat/${S.chat.id}/${ep}`, { method: 'POST', body: { [p]: v } }); S.chat[p] = v; const c = S.list.find(x => x.id === S.chat.id); if (c) c[p] = v; drawDetail(); drawList(); };
const startChat = guard(async (rcp, name = null, reuse = true, lim = false) => { const c = await app('Messenger', 'Chat/Create', { method: 'POST', body: { recipients: rcp, name, useExisting: reuse, authorsLimited: lim } }); if (S.sh && !S.sh.loading) { try { await shareSend(c.id); toast('Geteilter Inhalt gesendet.'); } catch (x) { toast('Senden fehlgeschlagen: ' + x.message, 1); } await clearShare(); S.sh = null; } S.hist = []; S.route = 'chats'; S.anim = 'fade'; await openSec('chats'); await openChat(c); });

/* Home */
const homeV = () => { const L = S.info?.links || S.info?.Links || [], n = S.info?.name || S.info?.Name || '', C = [['kalender', 'event', 'Nächste Klausuren', 'Termine und Klausuren im Kalender'], ['infopoint', 'school', 'Fehlzeiten', 'Fehltage und Fehlstunden im InfoPoint'], ['chats', 'chat_bubble', 'Chats', 'Nachrichten und Infokanäle'], ['fundsachen', 'inventory_2', 'Fundsachen', 'Fundbüro der Schule'], ['medien', 'description', 'Medien', 'Dokumente und Formulare'], ['profil', 'account_circle', 'Mein Konto', 'Profil, Schule und Abmelden']];
  const hr = new Date().getHours(), g = hr < 11 ? 'Guten Morgen' : hr < 18 ? 'Guten Tag' : 'Guten Abend', host = u => { try { return new URL(u).host; } catch (e) { return u || ''; } };
  return shell('Home', `<div class="content"><div><div style="font:700 28px/36px Roboto">${g}</div><div style="font-size:16px;color:var(--on-surface-variant)">${new Date().toLocaleDateString('de-DE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${n ? ' · ' + esc(n) : ''}</div></div>${ttHomeCard()}<div class="grid">${C.map(c => `<button class="card" data-a="go" data-v="${c[0]}">${ic(c[1])}<h3>${c[2]}</h3><p>${c[3]}</p></button>`).join('')}</div>${S.loading ? `<div class="empty">${lod(40)}</div>` : L.length ? `<div style="font:500 20px/28px Roboto;margin-top:8px">Weblinks der Schule</div><div class="list" style="flex:none">${L.map((l, k) => `<button class="li" data-a="link" data-k="${k}"><span class="ic">${ic('link')}</span><span class="tx"><div class="h">${esc(l.title || l.Title || 'Link')}</div><div class="s">${esc(host(l.url || l.Url))}</div></span>${ic('open_in_new')}</button>`).join('')}</div>` : ''}</div>`); };

/* InfoPoint (Auswertung wie im Original) */
const HC = { abs: 'Fehlzeiten', rem: 'Bemerkungen', grd: 'Noten', hw: 'Hausaufgaben', les: 'Unterricht', plan: 'Stundenplan', oth: 'Weitere' };
function hipParse(html) {
  const doc = new DOMParser().parseFromString(String(html || ''), 'text/html'), out = [], clean = s => s.replace(/\s+/g, ' ').trim(), HEAD = /^(H[1-6]|STRONG|B|LEGEND|SUMMARY|DT)$/;
  let ph = '', pl = '';
  doc.body.querySelectorAll('table,h1,h2,h3,h4,h5,h6,strong,b,legend,summary,dt,p,div,span,li').forEach(el => {
    if (el.tagName !== 'TABLE') { const ct = el.closest('table'); if (ct && !ct.querySelector('table')) return; if (!HEAD.test(el.tagName) && el.children.length) return; const x = clean(el.textContent); if (x && x.length <= 100) { if (HEAD.test(el.tagName)) ph = x; else pl = x; } return; }
    const t = el; if (t.querySelector('table')) return;
    const rs = [...t.querySelectorAll('tr')].map(r => [...r.children].filter(c => /^t[hd]$/i.test(c.tagName)).map(c => clean(c.textContent))).filter(r => r.some(Boolean)); if (!rs.length) { ph = pl = ''; return; }
    let old = t.querySelector('caption')?.textContent || '', e = t.previousElementSibling, n = 0; while (!old && e && n++ < 3) { const x = clean(e.textContent); if (x && x.length < 80) old = x; e = e.previousElementSibling; }
    let ti = clean(t.querySelector('caption')?.textContent || '') || ph || pl; ph = pl = '';
    if (rs.length > 1 && rs[0].length === 1 && rs[1].length > 1) ti = rs.shift()[0];
    const head = rs[0], hs = head.join(' ').toLowerCase(), s = (old + ' ' + hs).toLowerCase(), body = rs.slice(1).filter(r => r.join('|') !== head.join('|'));
    const cls = /hausaufg/.test(hs) ? 'hw' : /stundenplan/i.test(old) ? 'plan' : /fehl|absenz|abwesen|entschuldigt/.test(s) ? 'abs' : /bemerk|vermerk/.test(s) ? 'rem' : /note|zensur/.test(s) ? 'grd' : /unterricht|inhalt/.test(s) ? 'les' : 'oth', sig = head.join('|'), p = out.at(-1);
    if (p && p.cls === cls && p.sig === sig && (!ti || ti === p.title)) p.rows.push(...body); else out.push({ title: ti, head, rows: body, cls, sig });
  }); return out;
}
function hipDoc(html) {
  const d = new DOMParser().parseFromString(String(html), 'text/html'); d.querySelectorAll('script,style,link,base,iframe,object,embed,form,input,button,video,audio').forEach(n => n.remove());
  d.querySelectorAll('*').forEach(n => [...n.attributes].forEach(a => { const k = a.name.toLowerCase(); if (k.startsWith('on') || k === 'style' || k === 'srcdoc' || (k === 'href' && !/^(https?:|mailto:|#)/i.test(a.value.trim()))) n.removeAttribute(a.name); }));
  d.querySelectorAll('a[href]').forEach(a => { a.target = '_blank'; a.rel = 'noopener noreferrer'; });
  return `<!doctype html><meta charset=utf-8><base target=_blank><style>body{margin:0;padding:20px;background:#fff;font:15px/1.45 system-ui,sans-serif;color:#17202a}table{border-collapse:collapse;width:100%}th,td{border:1px solid #9aa5b1;padding:.4em;text-align:left;vertical-align:top}th{background:#edf1f5}img{max-width:100%}</style>${d.body.innerHTML}`;
}
const hrsOf = s => { if (/ganz/i.test(s)) return 0; const m = /(\d+)\.?\s*(?:bis|-|–)\s*(\d+)/i.exec(s); return m ? Math.abs(+m[2] - +m[1]) + 1 : /\d+\.?\s*Std/i.test(s) ? 1 : 0; };
const tblH = ts => ts.map(t => `${t.title ? `<h3 class="th">${esc(t.title)}</h3>` : ''}<div class="tbl"><table><thead><tr>${t.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${t.rows.map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`).join('') || '<div class="empty">Keine Einträge.</div>';
function hipBody(d, P, k) {
  if (k === 'orig') { const x = (d.contentCompact || d.ContentCompact || d.content || d.Content); return (x ? `<iframe sandbox="allow-popups allow-popups-to-escape-sandbox" title="Home.InfoPoint" srcdoc="${esc(hipDoc(x))}"></iframe>` : '<div class="empty">Keine Inhalte geliefert.</div>'); }
  const ts = P.filter(t => t.cls === k);
  if (k !== 'abs') return tblH(ts);
  return absView(ts);
}
const dateRe = /\b\d{1,2}\.\d{1,2}\.(?:\d{4}|\d{2})\b/;
function absSegs(txt) {
  return txt.split(/\s*,\s*/).filter(Boolean).map(p => { const un = /un-?entschuldigt|nicht entschuldigt/i.test(p), st = un ? 'Unentschuldigt' : /entschuldigt/i.test(p) ? 'Entschuldigt' : '';
    if (/^\s*(ganzer\s+)?tag\b/i.test(p) || /ganz/i.test(p)) return { d: 1, un, st };
    const m = /(\d+)\.?\s*(?:bis|-|–)\s*(\d+)/i.exec(p); if (m) return { a: +m[1], b: +m[2], un, st };
    const s = /(\d+)\.?\s*(?:Std|Stunde)/i.exec(p); if (s) return { a: +s[1], b: +s[1], un, st }; return { raw: p, un, st }; });
}
function absText(segs) {
  const g = []; segs.filter(s => s.a != null).sort((x, y) => x.a - y.a).forEach(s => { const l = g.at(-1); if (l && l.st === s.st && s.a <= l.b + 1) l.b = Math.max(l.b, s.b); else g.push({ a: s.a, b: s.b, st: s.st }); });
  const f = st => st ? ` (${st})` : '';
  return [...segs.filter(s => s.d).map(s => `Ganzer Tag${f(s.st)}`), ...g.map(x => `${x.a === x.b ? `${x.a}. Std.` : `${x.a}. bis ${x.b}. Std.`}${f(x.st)}`), ...segs.filter(s => s.raw).map(s => s.raw)].join(', ');
}
function absView(ts) {
  const all = ts.flatMap(t => t.rows), ent = [], days = [0, 0], hrs = [0, 0];
  all.forEach(r => { const di = r.findIndex(c => dateRe.test(c)); if (di < 0) return; const segs = absSegs(r.filter((c, i) => i !== di && c && !/^[-–—]+$/.test(c)).join(', '));
    segs.forEach(s => { if (s.d) days[+s.un]++; else if (s.a != null) hrs[+s.un] += s.b - s.a + 1; }); ent.push({ day: dateRe.exec(r[di])[0], text: absText(segs) }); });
  const nums = l => { const r = all.find(r => new RegExp('^' + l, 'i').test(String(r[0] || '').trim())), n = r ? r.slice(1).map(x => parseInt(x, 10)).filter(Number.isFinite) : []; return n.length >= 2 ? n : null; };
  const td = nums('Fehltag') || days, th = nums('Fehlstunde') || hrs, stat = (n, l) => `<div class="card"><h3>${n}</h3><p>${l}</p></div>`;
  return `<div class="stats">${stat(td[0], td[0] === 1 ? 'Fehltag entschuldigt' : 'Fehltage entschuldigt')}${stat(td[1], 'Fehltage unentschuldigt')}${stat(th[0], 'Fehlstunden entschuldigt')}${stat(th[1], 'Fehlstunden unentschuldigt')}</div><b style="font-size:20px">Fehlzeiten</b>` +
    (ent.length ? `<div class="list" style="flex:none">${ent.map(x => `<div class="li"><span class="ic">${ic('event_busy')}</span><span class="tx"><div class="h">${esc(x.day)}</div>${x.text ? `<div class="s wrap">${esc(x.text)}</div>` : ''}</span></div>`).join('')}</div>` : '<div class="empty">Keine Fehlzeiten eingetragen.</div>');
}
function infoV() {
  const d = S.det; let body = loadingH(), tb = '';
  if (d) { const P = d._p || (d._p = hipParse(d.content || d.Content || d.contentCompact || d.ContentCompact)), ks = ['abs', 'rem', ...Object.keys(HC).slice(2).filter(k => P.some(t => t.cls === k)), 'orig']; if (!ks.includes(S.hipTab)) S.hipTab = ks[0]; tb = `<div class="tabs">${ks.map(k => `<button class="tab ${k === S.hipTab ? 'on' : ''}" data-a="hiptab" data-v="${k}">${HC[k] || 'Original'}</button>`).join('')}</div>`; body = hipBody(d, P, S.hipTab); }
  return shell('InfoPoint', `<div class="content"><div class="tf" style="flex:none;max-width:360px"><select id="person">${S.list.map((s, i) => `<option value="${i}" ${i === S.sel ? 'selected' : ''}>${esc((s.displayName || s.name) + (s.studentClass ? ` (${s.studentClass})` : ''))}</option>`).join('') || '<option>–</option>'}</select><label>Person</label><span class="ms" style="left:auto;right:12px;pointer-events:none">arrow_drop_down</span></div>${S.debug ? `<button class="btn t" style="height:40px;align-self:flex-start" data-a="rawdet">${ic('data_object')}Rohdaten</button>` : ''}${tb}${body}</div>`);
}

/* Fundsachen */
const imgUrl = async (id, w) => { const k = id + w; if (!imgCache.has(k)) imgCache.set(k, URL.createObjectURL(await http(root(`LostAndFound/Image/${encodeURIComponent(id)}?w=${w}`), { blob: true }))); return imgCache.get(k); };
const loadImg = async (el, id, w) => { try { el.innerHTML = `<img src="${await imgUrl(id, w)}" alt="">`; } catch (e) { el.innerHTML = ic('broken_image'); } };
const lostGrid = () => S.loading ? loadingH() : rows().map(([it, i]) => `<button class="card ${it.hasAttachment ? '' : 'noimg'}" data-a="pick" data-v="${i}">${it.hasAttachment ? `<div class="ph" data-img="${esc(it.id)}">${lod(40)}</div>` : ''}<div class="tx"><h3>${esc(title(it))}</h3><p>${esc(it.location || 'Kein Fundort')}</p></div></button>`).join('') || '<div class="empty">Keine Fundsachen.</div>';
const lostV = () => shell('Fundsachen', `<div class="content"><div style="max-width:560px;flex:none">${searchBar('Fundsachen durchsuchen …')}</div><div class="lgrid" id="lgrid">${lostGrid()}</div></div>`);
function openLost(it) {
  const dg = document.createElement('dialog'); dg.className = 'dlg'; dg.innerHTML = `<h2>${esc(title(it))}</h2><div class="sub">${ic('place')} ${esc(it.location || 'Kein Fundort')}</div>${it.hasAttachment ? `<div class="ph big">${lod(48)}</div>` : ''}${it.text ? `<p style="white-space:pre-wrap">${rich(it.text, false)}</p>` : ''}${S.debug ? `<details><summary>Rohdaten (Debug)</summary><pre class="raw">${esc(pj(it))}</pre></details>` : ''}<div class="grp" style="justify-content:flex-end"><button class="btn x" data-close>Schließen</button></div>`;
  document.body.append(dg); dg.onclick = e => { if (e.target === dg || e.target.closest('[data-close]')) dg.close(); }; dg.onclose = () => dg.remove(); dg.showModal(); const p = dg.querySelector('.ph'); if (p) loadImg(p, it.id, 1024);
}

/* Neuer Chat / Bearbeiten */
const newchatV = () => `<div class="main up" style="height:100dvh"><header class="bar"><button class="ib" data-a="back" aria-label="Schließen">${ic('close')}</button><h1>${S.edit ? 'Chat bearbeiten' : 'Neuer Chat'}</h1><button class="ib" data-a="go" data-v="profil">${ic('account_circle')}</button></header><div class="content"><form class="form" id="ncf">${S.sh && !S.sh.loading ? `<div class="card" style="background:var(--tertiary-container);color:var(--on-tertiary-container)"><p style="color:inherit">Der geteilte Inhalt wird nach dem Erstellen in den Chat gesendet.</p></div>` : ''}<div class="tf"><input id="cName" placeholder=" " value="${esc(S.cname || '')}"><label>Name (optional)</label></div><b style="font-size:16px">Empfänger</b><div class="search"><span class="ms">search</span><input id="rq" placeholder="Name, Klasse oder Rolle suchen …" autocomplete="off"></div><div class="list" id="rres" style="flex:none;max-height:45dvh"></div><div class="pk" id="rsel">${rsel()}</div><button type="button" class="btn x" data-a="man">${ic('add')}Manuell per ID hinzufügen</button>${S.man ? `<div class="tf"><input id="mid" placeholder=" "><label>ID oder U:USER:{id}=Name</label></div><button type="button" class="btn t" data-a="addman">Hinzufügen</button>` : ''}${S.edit ? '' : sw('reuse', 'Bestehenden Einzelchat wiederverwenden', S.reuse)}${sw('lim', 'Nur Chat-Ersteller darf schreiben', S.lim)}<div class="err">${esc(S.err)}</div><div class="grp"><button type="button" class="btn o" style="flex:1" data-a="back">Abbrechen</button><button class="btn f" style="flex:1">${S.edit ? 'Speichern' : 'Erstellen'}</button></div></form></div></div>`;
/* Aktionen */
const pick = guard(async i => {
  const it = S.list[i], r = S.route; S.sel = i; mobPush(r); syncSplit(); if (r === 'chats') return openChat(it); if (r === 'fundsachen') return openLost(it);
  const G = { personen: () => app('School', `Student/${encodeURIComponent(it.id)}`), medien: () => app('Media', `Detail/${it.id}?lang=`), kalender: () => app('Calendar', `Detail/${it.id}?lang=`), infopoint: () => app('HIP', `Student/${encodeURIComponent(it.id)}`) };
  S.det = null; S.dload = r !== 'infopoint'; if (r === 'infopoint') { S.hipTab = ''; draw(); } else { drawList(); drawDetail(); } let d; try { d = await G[r](); } catch (e) { S.dload = false; drawDetail(); throw e; } S.dload = false; if (S.sel !== i) return; S.det = r === 'infopoint' ? { ...d } : d; if (r === 'medien') prefetchShare(S.det); if (r === 'personen') learnStudent(d); if (r === 'infopoint') draw(); else { drawList(); drawDetail(); }
});
const ACT = {
  theme: (e, d) => { try { localStorage.setItem('msd-theme', d.v); } catch (x) { } applyTheme(d.v); mfSync(); document.querySelectorAll('.swc').forEach(b => { const on = b.dataset.v === d.v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.querySelector('.dot').innerHTML = on ? ic('check') : ''; }); },
  chatinfo: () => chatInfo(), tapname: () => { S.taps++; clearTimeout(S.tapT); S.tapT = setTimeout(() => S.taps = 0, 2000); if (S.taps >= 7) { S.taps = 0; dbgSet(!S.debug); } else if (S.taps >= 3) toast(`Noch ${7 - S.taps}× tippen, um den Debug-Modus ${S.debug ? 'zu deaktivieren' : 'zu aktivieren'}`); },
  dbgopen: () => openDbg(), dbgoff: () => dbgSet(false), dbgclear: () => { S.log = []; renderDbg(); }, dtab: (e, d) => { S.dtab = d.v; renderDbg(); },
  dbgcopy: async () => { await navigator.clipboard.writeText(S.dtab === 'log' ? pj(S.log, 400000) : ctxRows().map(r => r.join(': ')).join('\n')); toast('Kopiert.'); },
  rawchat: () => showJson('Chat – Rohdaten', { chat: S.chat, info: S.cinfoFor === S.chat?.id ? S.cinfo : '(Chat-Info noch nicht geladen)', eigeneUserId: S.profile?.userId }), rawmsg: (e, d) => showJson('Nachricht – Rohdaten', S.msgs.find(m => String(m.id) === d.id)), rawdet: () => showJson('Detail – Rohdaten', S.det || S.list[S.sel]),
  more: () => openMore(),
  gadd: (e, d) => { const inp = e.target.closest('.tx')?.querySelector('input'), v = (inp?.value || '').trim().replace(/:+$/, ''), id = String(d.gid); if (!v) return toast('Bitte Key-Präfix eingeben, z. B. SG:STUDENT', 1); const key = v.toLowerCase().includes(id.toLowerCase()) ? v : `${v}:${id}`; if (!/^[A-Za-z]+(:[^=\s:]+)+$/.test(key)) return toast('Ungültiger Key (Format z. B. SG:STUDENT:{id})', 1); if (!S.rcp.some(x => canon(rec(x).key) === canon(key))) S.rcp.push(`${key}=${d.n}`); $('#rsel').innerHTML = rsel(); $('#rres').innerHTML = ''; $('#rq').value = ''; toast('Gruppe nur für diesen Chat hinzugefügt.'); },
  pf: (e, d) => { let o; try { o = JSON.parse(d.o); } catch (x) { return; } openPerson(o); },
  pfkey: (e, d) => openPerson(fromKey(d.k, d.n || S.known.get(d.k))),
  pflogin: () => nav('login'), rawpf: () => showJson('Profil – Rohdaten', { pf: S.pf, daten: S.pfd }),
  copytxt: async (e, d) => { await navigator.clipboard.writeText(d.t); toast(/^https?:/.test(d.t) ? 'Link kopiert.' : 'Kopiert.'); },
  copylink: async () => { await navigator.clipboard.writeText(myLink()); toast('Link kopiert.'); },
  sharelink: async () => { const u = myLink(); if (navigator.share) { try { await navigator.share({ title: 'Mein MSD-Profil', url: u }); } catch (x) { if (x.name !== 'AbortError') throw x; } } else { await navigator.clipboard.writeText(u); toast('Link kopiert.'); } },
  zoom: async () => { const o = S.pf; if (!o?.userId || !S.token) return; if (!S.av) return toast('Profilbilder sind in den Einstellungen deaktiviert.'); const u = await avBig(o.userId); if (!u) return toast('Kein Profilbild vorhanden.'); openZoom(u, o.name || ''); },
  install: async () => { const p = S.ip; if (!p) return; p.prompt(); await p.userChoice; S.ip = null; if (S.route === 'profil') draw(); },
  reload: () => location.reload(),
  checkupd: async () => { const reg = await navigator.serviceWorker?.getRegistration(); if (!reg) return toast('Kein Service Worker aktiv (nur über https verfügbar).', 1); toast('Suche nach Updates …'); await reg.update(); setTimeout(() => reg.active?.postMessage({ type: 'GETV' }), 1500); setTimeout(() => { if (!$('#upd')) toast('Du nutzt die aktuelle Version.'); }, 2800); },
  credclear: async () => { await clearCred(); S.credStored = false; toast('Gespeicherte Anmeldung gelöscht.'); draw(); },
  credsave: async () => { try { await saveCred(S.cred); S.credStored = true; toast('Anmeldung verschlüsselt gespeichert.'); draw(); } catch (e) { toast('Speichern nicht möglich (nur über https).', 1); } },
  ttprev: () => ttShift(-7), ttnext: () => ttShift(7), tttoday: () => ttInit(),
  ttview: (e, d) => { S.ttView = d.v; draw(); }, ttday: (e, d) => { S.ttDay = d.v; draw(); }, ttd: (e, d) => ttDetail(d.day, +d.i, +d.k), ttnote: (e, d) => ttNote(d.day), ttmine: (e, d) => { S.ttMine = d.v === '1'; draw(); },
  ttretry: () => { S.ttFail = null; S.ttCache.clear(); S.ttOpts = null; ttInit(); }, ttweb: () => webOpen('schedule'), ttraw: () => showJson('Stundenplan – Rohdaten', { ansicht: S.ttSel, optionen: S.ttOpts, woche: S.ttRaw }),
  ttproxysave: () => { const v = ($('#ttProxy')?.value || '').trim(); if (v && !/^https:\/\/|^http:\/\/localhost/i.test(v)) return toast('Bitte eine https-Adresse angeben.', 1); S.ttProxy = v.replace(/\/$/, ''); lsSet('msd-ttproxy', S.ttProxy); S.ttCache.clear(); S.ttFail = null; S.ttOpts = null; toast(v ? 'Proxy gespeichert.' : 'Proxy entfernt.'); },
  ttproxytest: async () => { const v = ($('#ttProxy')?.value || '').trim(); if (!v) return toast('Keine Proxy-Adresse eingetragen.', 1); try { const r = await fetch(v), j = await r.json(); toast(j?.ok ? 'Proxy erreichbar.' : 'Antwort unerwartet.', !j?.ok); } catch (e) { toast('Proxy nicht erreichbar (Adresse/CORS prüfen).', 1); } },
  closedet: () => closeDetailNow(),
  nttest: async () => { if ('Notification' in window && Notification.permission === 'default') await Notification.requestPermission(); if (!ntOn()) return toast('Benachrichtigungen sind nicht erlaubt.', 1); await notify('MSD Client', 'So sehen Benachrichtigungen aus.', './#/home', 'test'); },
  shnew: () => ACT.newchat(),
  shtog: (e, d) => { const s = S.sh.sel; s.has(d.id) ? s.delete(d.id) : s.add(d.id); $('#shl').innerHTML = shList(); shUpdate(); },
  shgo: async () => { const sh = S.sh; if (!sh || sh.busy || !shCan()) return; sh.busy = true; shUpdate(); const ids = [...sh.sel]; let n = 0;
    try { for (const id of ids) { toast(`Sende ${++n}/${ids.length} …`); await shareSend(id); } } catch (x) { sh.busy = false; shUpdate(); throw x; }
    toast(ids.length > 1 ? `An ${ids.length} Chats gesendet.` : 'Gesendet.'); await clearShare(); S.sh = null; if (ids.length === 1) await applyDeep({ chat: ids[0] }); else { S.hist = []; nav('chats'); } }, shcancel: async () => { await clearShare(); S.sh = null; S.hist = []; nav('chats'); },
  wide: () => { S.wide = !S.wide; document.querySelector('.shell').classList.toggle('wide', S.wide); document.querySelector('[data-a=wide] .ms').textContent = S.wide ? 'menu_open' : 'menu'; },
  go: (e, d) => nav(d.v, d.v === 'profil' ? 'right' : 'fade'), back: goBack, newchat: () => { S.edit = null; S.rcp = []; S.err = ''; S.cname = ''; S.man = false; S.lim = false; S.reuse = true; nav('newchat', 'up'); },
  tab: (e, d) => { S.tab = +d.v; $('#chips').innerHTML = chipInner(); drawList(); }, pick: (e, d) => pick(+d.v),
  chatWith: (e, d) => { S.edit = null; S.rcp = [d.r]; S.err = ''; S.man = false; S.cname = ''; S.lim = false; S.reuse = true; nav('newchat', 'up'); }, hiptab: (e, d) => { S.hipTab = d.v; draw(); },
  findmsg: () => { S.find = !S.find; $('#msearch').classList.toggle('hidden', !S.find); e_sel(); if (S.find) $('#mq').focus(); else { S.mq = ''; $('#mq').value = ''; renderMsgs(true); } },
  older: async () => { const o = await e2dec(S.chat.id, await app('Messenger', `Chat/${S.chat.id}/ItemsBefore/${S.msgs[0]?.id || ''}`) || []); if (!o.length) { S.all = true; return toast('Alle Nachrichten geladen.'); } S.msgs = [...o, ...S.msgs]; renderMsgs(); },
  editchat: async () => { const d = await app('Messenger', `Chat/${S.chat.id}/Edit`); (d.recipients || []).concat(d.authors || []).forEach(addRec); await resolveNames(); S.edit = S.chat.id; S.cname = d.name || ''; S.lim = !!d.authorsLimited; S.rcp = (d.recipients || []).map(fill); S.editAuthors = d.authors || []; S.err = ''; S.man = false; nav('newchat', 'up'); },
  mute: () => tog('Mute', 'isSilent'), pin: () => tog('Pin', 'isPinned'),
  delchat: async () => { if (!confirm(`Chat „${title(S.chat)}“ löschen?`)) return; await app('Messenger', `Chat/${S.chat.id}`, { method: 'DELETE' }); toast('Chat gelöscht.'); openSec('chats'); },
  reply: (e, d) => { S.reply = S.msgs.find(m => String(m.id) === d.id); drawDetail(); $('#msg')?.focus(); }, clearchip: () => { S.reply = S.att = null; drawDetail(); },
  delmsg: async (e, d) => { if (!confirm('Nachricht löschen?')) return; const r = await app('Messenger', `Chat/${S.chat.id}/Delete`, { method: 'POST', body: { ids: [d.id] } }); if (r === true || r?.value === true) { S.msgs = S.msgs.filter(m => String(m.id) !== d.id); renderMsgs(); } },
  react: (e, d) => { S.emo = S.emo === d.id ? null : d.id; renderMsgs(); },
  vote: async (e, d) => { const m = S.msgs.find(x => String(x.id) === d.id); await app('Messenger', `Chat/${S.chat.id}/Vote/${d.id}`, { method: 'POST', body: { vote: d.e || null } }); m.vote = d.e || null; m._my = d.e || null; S.emo = null; renderMsgs(); },
  emo: () => $('#emoP').classList.toggle('hidden'), emoins: (e, d) => { const t = $('#msg'), s = t.selectionStart ?? t.value.length; t.setRangeText(d.e, s, t.selectionEnd ?? s, 'end'); t.focus(); }, attach: () => $('#file').click(),
  att: (e, d) => dl(root(`Messenger/Chat/${S.chat.id}/Download/${d.id}`), d.n), dlm: (e, d) => dl(root(`Media/Download/${d.id}`), d.n),
  openMedia: () => { const a = S.det.attachments?.[0]; if (a) dl(root(`Media/Download/${a.id}`), (a.mediaFileName || 'Dokument') + (a.mediaExtension || '')); else toast('Dieses Medium hat keinen Anhang.'); },
  share: async () => {
    const d = S.det, at = d.attachments || [];
    if (!at.length) { const tx = `${d.name}\n${d.content || ''}`.trim(); if (navigator.share) { try { await navigator.share({ title: d.name, text: tx }); } catch (e) { if (e.name !== 'AbortError') throw e; } } else { await navigator.clipboard.writeText(tx); toast('Text in die Zwischenablage kopiert.'); } return; }
    if (!d._files) { toast('Datei wird vorbereitet …'); d._files = shareFiles(d); } const files = await d._files;
    if (navigator.canShare?.({ files })) { try { await navigator.share({ files, title: d.name }); } catch (e) { if (e.name === 'NotAllowedError') toast('Datei ist jetzt bereit – bitte erneut auf „Teilen“ tippen.'); else if (e.name !== 'AbortError') throw e; } return; }
    files.forEach(f => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }); toast('Teilen von Dateien wird hier nicht unterstützt – die Datei wurde heruntergeladen.');
  },
  like: async () => { await app('Media', `ToggleLike/${S.det.id}`, { method: 'POST', body: {} }); S.det.liked = !S.det.liked; S.det.likeCount = Math.max(0, (S.det.likeCount || 0) + (S.det.liked ? 1 : -1)); drawDetail(); },
  confirm: async () => { await app('Media', `Confirm/${S.det.id}`, { method: 'POST', body: {} }); S.det.isConfirmed = true; drawDetail(); },
  ans: async (e, d) => { await app('Calendar', `Confirm/${S.det.id}`, { method: 'POST', body: { answer: +d.v } }); S.det.confirmAnswer = +d.v; drawDetail(); toast('Rückmeldung gespeichert.'); },
  link: (e, d) => { const l = (S.info.links || S.info.Links)[+d.k], u = new URL(l.url || l.Url); if (!/^https?:$/.test(u.protocol)) throw new Error('Ungültiger Link'); open(u.href, '_blank', 'noopener,noreferrer'); },
  man: () => { S.man = !S.man; S.cname = $('#cName')?.value; draw(); }, addman: () => { const l = $('#mid').value.trim(), m = /^([0-9a-f-]{36})\s*[=,;]?\s*(.*)$/i.exec(l); let v; if (m) v = `U:USER:${m[1]}=${m[2]}`; else if (/^\w+:\w+:\S+/.test(l)) v = l.includes('=') ? l : l + '='; else return toast('Ungültige ID', 1); addRec(v); if (S.rcp.some(x => canon(rec(x).key) === canon(rec(v).key))) return toast('Bereits ausgewählt.'); S.rcp.push(fill(v)); $('#mid').value = ''; $('#rsel').innerHTML = rsel(); resolveNames().then(() => { S.rcp = S.rcp.map(fill); const r = $('#rsel'); if (r) r.innerHTML = rsel(); }); },
  rm: (e, d) => { S.rcp.splice(+d.v, 1); $('#rsel').innerHTML = rsel(); }, add: (e, d) => { const r = rec(d.v); { const it = S.itemOf.get(canon(r.key)); if (S.rcp.some(x => { const c = canon(rec(x).key); return c === canon(r.key) || it?.alts.some(a => canon(a.key) === c); })) return toast('Diese Person ist bereits ausgewählt.'); } addRec(d.v); S.rcp.push(d.v); $('#rsel').innerHTML = rsel(); $('#rres').innerHTML = ''; $('#rq').value = ''; },
  sw: (e, d) => { if (d.v === 'ntChat' || d.v === 'ntCal') return ntToggle(e, d.v); S[d.v] = !S[d.v]; e.target.closest('.sw').classList.toggle('on', S[d.v]); if (d.v === 'e2auto') lsSet('msd-e2e-auto', S.e2auto ? '1' : '0'); if (d.v === 'ftOn') { lsSet('msd-ftt', S.ftOn ? '1' : '0'); if (S.chat) drawDetail(); } if (d.v === 'navfit') { try { localStorage.setItem('msd-navfit', S.navfit ? '1' : '0'); } catch (x) { } } if (d.v === 'av') { try { localStorage.setItem('msd-avatars', S.av ? '1' : '0'); } catch (x) { } if (!S.av) { avCache.forEach(async pr => { const u = await pr; if (u) URL.revokeObjectURL(u); }); avCache.clear(); avBigCache.forEach(async pr => { const u = await pr; if (u) URL.revokeObjectURL(u); }); avBigCache.clear(); } draw(); } },
  copyid: async () => { await navigator.clipboard.writeText(S.profile?.userId || S.profile?.UserId || ''); toast('User-ID kopiert.'); },
  web: () => webOpen('account/profile'),
  logout: async () => { try { await clearCred(); await idb.del('seen'); } catch (e) { } sessionStorage.removeItem(KEY); clearInterval(timer); location.reload(); },
};
const e_sel = () => document.querySelector('[data-a=findmsg]')?.classList.toggle('sel', S.find);
document.addEventListener('submit', e => { e.preventDefault(); const f = e.target; if (f.id === 'comp' && !f.onsubmit) send(); }, false);
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b && ACT[b.dataset.a]) guard(ACT[b.dataset.a])(e, b.dataset); });
/* ---------- Dateien als Text (experimentell) + Bilder im Chat ---------- */
const ftLs = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } };
Object.assign(S, { ftOn: ftLs('msd-ftt', '0') === '1', ftMb: +ftLs('msd-ftt-mb', F.DEF_MAX_MB) || F.DEF_MAX_MB, ftCp: +ftLs('msd-ftt-cp', F.DEF_PART_CP) || F.DEF_PART_CP, ftMode: ftLs('msd-ftt-mode', 'auto'), ft: new Map() });
const FT_MB = [1, 2, 5, 10, 20, 50, 100], FT_CP = [500, 1500, 5000, 20000, 50000, 100000, 200000, 500000, 1000000, 3000000];
const ftCard = () => `<div class="card" style="background:var(--surface-container)"><h3>Dateien als Text (experimentell)</h3>${sw('ftOn', 'Dateien als Text senden', S.ftOn)}<p>Empfangen funktioniert immer – nur das Senden ist optional. Die Dateiteile liegen in einem unsichtbaren Hilfs-Chat; im Chat erscheint nur ein Verweis. Kompatibel mit der Android-App.</p>
<div class="tf"><select id="ftMb">${FT_MB.map(v => `<option value="${v}"${v === S.ftMb ? ' selected' : ''}>${v} MB</option>`).join('')}</select><label>Maximale Dateigröße</label></div>
<div class="tf"><select id="ftCp">${FT_CP.map(v => `<option value="${v}"${v === S.ftCp ? ' selected' : ''}>${v.toLocaleString('de-DE')} Zeichen (≈ ${Math.max(1, Math.round(v * 2.5 / 1024)).toLocaleString('de-DE')} KB)</option>`).join('')}</select><label>Zeichen pro Nachricht</label></div>
<div class="tf"><select id="ftMode"><option value="auto"${S.ftMode === 'auto' ? ' selected' : ''}>Automatisch (Datensparmodus → wenig Daten)</option><option value="chars"${S.ftMode === 'chars' ? ' selected' : ''}>Wenig Zeichen (ca. +57 % Daten)</option><option value="bytes"${S.ftMode === 'bytes' ? ' selected' : ''}>Wenig Daten (ca. +26 %, mehr Zeichen)</option></select><label>Kodierung</label></div>
<div class="grp"><button class="btn o" style="flex:1" data-a="fttest">Übertragung testen (im geöffneten Chat)</button></div></div>`;
document.addEventListener('change', e => { if (e.target.id === 'ftMb') { S.ftMb = +e.target.value; try { localStorage.setItem('msd-ftt-mb', S.ftMb); } catch (x) { } } if (e.target.id === 'ftMode') { S.ftMode = e.target.value; try { localStorage.setItem('msd-ftt-mode', S.ftMode); } catch (x) { } } if (e.target.id === 'ftCp') { S.ftCp = +e.target.value; try { localStorage.setItem('msd-ftt-cp', S.ftCp); } catch (x) { } } });

const kbs = n => n >= 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';
const IMG_RE = /\.(jpe?g|png|gif|webp|heic|avif|bmp)$/i, extOf = n => (String(n).split('.').pop() || '').toLowerCase();
const mimeOf = n => MIME[extOf(n)] || (extOf(n) === 'svg' ? 'image/svg+xml' : 'application/octet-stream');
const ftOf = id => { let v = S.ft.get(id); if (!v) S.ft.set(id, v = { st: 'idle' }); return v; };
const ftKey = id => `ft:${S.school}:${id}`;
const blobUrls = new Map(), fileUrl = (id, f) => { const v = ftOf(id); return v.url ||= URL.createObjectURL(new Blob([f.data], { type: mimeOf(f.name) })); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const retry = async f => { let w = 1500, err; for (let i = 0; i < 4; i++) { try { return await f(); } catch (e) { err = e; if (i < 3) { await sleep(w); w *= 2; } } } throw err; };

/* Inline-Bilder: Blob je Anhang, lazy per IntersectionObserver */
const chatImg = (cid, aid) => { const k = cid + '/' + aid; if (!blobUrls.has(k)) blobUrls.set(k, http(root(`Messenger/Chat/${cid}/Download/${aid}`), { blob: true }).then(b => URL.createObjectURL(b.type && b.type !== 'application/octet-stream' ? b : new Blob([b], { type: 'image/jpeg' }))).catch(e => { blobUrls.delete(k); throw e; })); return blobUrls.get(k); };
const imgIO = new IntersectionObserver(es => es.forEach(en => { if (!en.isIntersecting) return; imgIO.unobserve(en.target); const el = en.target, box = $('#msgs'), near = box && box.scrollHeight - box.scrollTop - box.clientHeight < 240;
  chatImg(el.dataset.cid, el.dataset.att).then(u => { if (!el.isConnected) return; el.innerHTML = `<img src="${u}" alt="${esc(el.dataset.n)}">`; el.classList.add('ok'); const i = el.firstChild; const fix = () => { if (near && box) box.scrollTop = box.scrollHeight; }; i.complete ? fix() : i.addEventListener('load', fix, { once: true }); })
    .catch(() => { if (el.isConnected) el.innerHTML = `<button class="chip" data-a="att" data-id="${esc(el.dataset.att)}" data-n="${esc(el.dataset.n)}">${ic('broken_image')}${esc(el.dataset.n)} – laden fehlgeschlagen</button>`; }); }), { rootMargin: '300px' });
let imgT; new MutationObserver(() => { cancelAnimationFrame(imgT); imgT = requestAnimationFrame(() => document.querySelectorAll('.mimg[data-att]:not([data-seen])').forEach(el => { el.dataset.seen = 1; imgIO.observe(el); })); }).observe(document.body, { childList: true, subtree: true });

const refCard = (m, r) => { const v = ftOf(r.id), sub = `${kbs(r.bytes)} · ${r.total} ${r.total === 1 ? 'Teil' : 'Teile'}`, head = `<div class="ftc"><span class="ic">${ic('description')}</span><span class="tx"><div class="h">${esc(r.name)}</div><div class="s">${sub}${v.st === 'load' ? ` · lädt ${v.have || 0}/${r.total}` : v.st === 'err' ? ` · ${esc(v.msg || 'Fehler')}` : ''}</div></span></div>`;
  if (v.st === 'load') return head + `<div class="ftp"><i style="width:${Math.round(100 * (v.have || 0) / r.total)}%"></i></div>`;
  if (v.st === 'done') { const img = IMG_RE.test(v.file.name) ? `<img class="ftimg" data-a="zoomft" data-id="${esc(r.id)}" src="${fileUrl(r.id, v.file)}" alt="">` : ''; return head + img + `<div class="grp"><button class="btn t" data-a="ftsave" data-id="${esc(r.id)}">${ic('download')}Speichern</button><button class="btn o" data-a="ftopen" data-id="${esc(r.id)}">${ic('open_in_new')}Öffnen</button></div>`; }
  return head + `<div class="grp"><button class="btn t" data-a="ftload" data-m="${esc(m.id)}">${ic(v.st === 'err' ? 'refresh' : 'download')}${v.st === 'err' ? 'Erneut versuchen' : 'Datei laden'}</button></div>`; };
const partCard = (m, p) => { const v = ftOf(p.id); return `<div class="ftc"><span class="ic">${ic('description')}</span><span class="tx"><div class="h">Datei als Text · Teil ${p.idx} von ${p.total}</div><div class="s">${v.st === 'err' ? esc(v.msg) : 'Dateiteil im Chat'}</div></span></div>${p.idx === p.total ? (v.st === 'done' ? `<div class="grp"><button class="btn t" data-a="ftsave" data-id="${esc(p.id)}">${ic('download')}Speichern</button><button class="btn o" data-a="ftopen" data-id="${esc(p.id)}">${ic('open_in_new')}Öffnen</button></div>` : `<div class="grp"><button class="btn t" data-a="ftpart" data-id="${esc(p.id)}">${ic('download')}Datei zusammensetzen</button></div>`) : ''}`; };
const bodyH = m => { const c = m.content || '';
  if (F.isFileMessage(c)) { const r = F.parseRef(c); if (r) return refCard(m, r); const p = F.parsePart(c); if (p) return partCard(m, p); }
  const img = m.hasAttachment && IMG_RE.test(m.attachmentName || '');
  return `${c ? `<h3>${rich(c)}</h3>` : ''}${img ? `<div class="mimg" data-cid="${esc(S.chat.id)}" data-att="${esc(m.attachmentId)}" data-n="${esc(m.attachmentName || 'Bild')}" data-a="zoomimg" role="button" aria-label="Bild vergrößern">${lod(32)}</div>` : m.hasAttachment ? `<button class="chip" data-a="att" data-id="${m.attachmentId}" data-n="${esc(m.attachmentName || 'Anhang')}">${ic('attach_file')}${hl(m.attachmentName || 'Anhang')}</button>` : ''}`; };

/* Hilfs-Chats finden / anlegen */
const shadowIds = async (cid, refresh) => { const k = String(cid).toLowerCase(); if (refresh || !S.shadow.get(k)?.size) await idx(); return [...(S.shadow.get(k) || [])]; };
const ensureShadow = async c => { const ids = await shadowIds(c.id); if (ids.length) return ids[0];
  const info = await app('Messenger', `Chat/${c.id}/Info`), me = 'U:USER:' + meUid(), rcp = infoMembers(info).filter(x => x.key !== me).map(x => `${x.key}=${x.text || S.known.get(x.key) || ''}`); if (!rcp.length) throw new Error('Keine Empfänger');
  const n = await app('Messenger', 'Chat/Create', { method: 'POST', body: { recipients: rcp, name: F.shadowName(c.id), useExisting: false, authorsLimited: false } }), k = String(c.id).toLowerCase(); (S.shadow.get(k) || S.shadow.set(k, new Set()).get(k)).add(n.id); return n.id; };
/* Teile einer Datei in einem Chat suchen (neueste zuerst, Seiten à 10) */
async function scan(chatId, id, total, cb, found = new Map(), ids = []) { for (let p = 1; p <= 500 && found.size < total; p++) { const it = await app('Messenger', `Chat/${chatId}/Items?page=${p}&pagesize=10`) || []; if (!it.length) break; for (const x of it) { const pp = F.parsePart(x.content); if (pp && pp.id === id) { found.set(pp.idx, pp); ids.push(x.id); } } cb?.(found.size); if (it.length < 10) break; } return { found, ids }; }

const ftSave = (name, data) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([data], { type: mimeOf(name) })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); };
const ftRedraw = () => { const el = $('#msgs'); if (el) { const k = el.scrollHeight - el.scrollTop; el.innerHTML = msgsHtml(); el.scrollTop = el.scrollHeight - k; } };
const ftDone = (id, f) => { const v = ftOf(id); v.st = 'done'; v.file = f; delete v.url; idb.set(ftKey(id), f).catch(() => { }); };
const ftRestore = async () => { for (const m of S.msgs) { const r = F.parseRef(m.content); if (r && ftOf(r.id).st === 'idle') { try { const f = await idb.get(ftKey(r.id)); if (f?.data) { ftDone(r.id, f); } } catch (e) { } } } ftRedraw(); };

Object.assign(ACT, {
  ftload: async (e, d) => { const m = S.msgs.find(x => String(x.id) === d.m), r = F.parseRef(m?.content); if (!r) return; const v = ftOf(r.id), cid = S.chat.id; v.st = 'load'; v.have = 0; ftRedraw();
    try { const found = new Map(); for (const x of S.msgs) { const p = F.parsePart(x.content); if (p?.id === r.id) found.set(p.idx, p); }
      const sh = await shadowIds(cid, true); if (!sh.length && found.size < r.total) throw new Error('Dateiteile nicht gefunden');
      for (const sid of sh) { if (found.size >= r.total) break; await scan(sid, r.id, r.total, n => { v.have = Math.max(found.size, n); ftRedraw(); }, found); }
      const a = await F.unpack(F.assemble([...found.values()])); if (a.state === 'missing') throw new Error(`nur ${a.have} von ${a.total} Teilen gefunden`); if (a.state === 'broken') throw new Error('beschädigt (Prüfsumme stimmt nicht)');
      ftDone(r.id, { name: a.name, data: a.data }); } catch (x) { v.st = 'err'; v.msg = x.message || 'Laden fehlgeschlagen'; } if (S.chat?.id === cid) ftRedraw(); },
  ftpart: async (e, d) => { const parts = S.msgs.map(x => F.parsePart(x.content)).filter(p => p?.id === d.id), v = ftOf(d.id); if (!parts.length) return; const a = await F.unpack(F.assemble(parts)); if (a.state === 'missing') { v.st = 'err'; v.msg = `Nur ${a.have} von ${a.total} Teilen geladen – ältere Nachrichten nachladen`; ftRedraw(); return; } if (a.state === 'broken') { v.st = 'err'; v.msg = 'Beschädigt (Prüfsumme)'; ftRedraw(); return; } ftDone(d.id, { name: a.name, data: a.data }); ftRedraw(); },
  ftsave: (e, d) => { const f = ftOf(d.id).file; if (f) ftSave(f.name, f.data); },
  ftopen: (e, d) => { const f = ftOf(d.id).file; if (!f) return; if (/^(image\/|text\/|application\/pdf)/.test(mimeOf(f.name))) window.open(fileUrl(d.id, f), '_blank', 'noopener'); else ftSave(f.name, f.data); },
  zoomft: (e, d) => { const f = ftOf(d.id).file; if (f) zoom(fileUrl(d.id, f), f.name, () => ftSave(f.name, f.data)); },
  zoomimg: async (e, d) => { const el = e.target.closest('.mimg'); if (!el?.classList.contains('ok')) return; const u = await chatImg(el.dataset.cid, el.dataset.att); zoom(u, el.dataset.n, () => ACT.att(null, { id: el.dataset.att, n: el.dataset.n }), () => window.open(u, '_blank', 'noopener')); },
  attachT: () => $('#fileT')?.click(),
  ftdel: async (e, d) => { const m = S.msgs.find(x => String(x.id) === d.id), r = F.parseRef(m?.content), p = r ? null : F.parsePart(m?.content), id = r?.id || p?.id, total = r?.total || p?.total; if (!id) return;
    if (!confirm('Ganze Datei löschen?\nAlle Teile (auch im Hilfs-Chat) und der Verweis werden gelöscht, soweit du sie löschen darfst.')) return; toast('Lösche Datei …'); const cid = S.chat.id, del = async (chat, ids) => { for (let i = 0; i < ids.length; i += 50) await app('Messenger', `Chat/${chat}/Delete`, { method: 'POST', body: { ids: ids.slice(i, i + 50) } }); };
    for (const sid of await shadowIds(cid, true)) { const { ids } = await scan(sid, id, total); if (ids.length) await del(sid, ids); }
    const mine = S.msgs.filter(x => F.parseRef(x.content)?.id === id || F.parsePart(x.content)?.id === id).map(x => x.id); if (!r) { const { ids } = await scan(cid, id, total); ids.forEach(i => mine.includes(i) || mine.push(i)); }
    if (mine.length) await del(cid, mine); const set = new Set(mine.map(String)); S.msgs = S.msgs.filter(x => !set.has(String(x.id))); S.ft.delete(id); idb.del(ftKey(id)).catch(() => { }); renderMsgs(); toast('Datei gelöscht.'); },
  fttest: () => ftTest()
});

/* Bild-Zoom */
function zoom(url, name, save, open) { const dg = document.createElement('dialog'); dg.className = 'dlg imgz'; dg.innerHTML = `<div class="zbar"><b>${esc(name)}</b><span><button class="ib" data-z="save" aria-label="Speichern" title="Speichern">${ic('download')}</button>${open ? `<button class="ib" data-z="open" aria-label="In neuem Tab öffnen" title="In neuem Tab öffnen">${ic('open_in_new')}</button>` : ''}<button class="ib" data-close aria-label="Schließen">${ic('close')}</button></span></div><div class="zbox"><img src="${url}" alt="${esc(name)}"></div>`;
  document.body.append(dg); const img = dg.querySelector('img'); dg.onclick = e => { const z = e.target.closest('[data-z]')?.dataset.z; if (z === 'save') save(); else if (z === 'open') open(); else if (e.target.closest('[data-close]') || e.target === dg) dg.close(); else if (e.target === img) img.classList.toggle('big'); }; dg.onclose = () => dg.remove(); dg.showModal(); }

/* Senden */
const ftSend = guard(async f => { if (!S.chat) return; const cid = S.chat.id, safe = f.name.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_') || 'datei';
  if (f.size > S.ftMb * 1048576) return toast(`Datei zu groß (Einstellung: höchstens ${S.ftMb} MB).`, 1);
  const raw = new Uint8Array(await f.arrayBuffer()), pk = await F.pack(raw), data = raw; let parts; try { const nc = navigator.connection, few = S.ftMode === 'bytes' || (S.ftMode === 'auto' && !!(nc && (nc.saveData || nc.type === 'cellular'))); parts = F.encode(safe, pk.data, S.ftCp, null, pk.deflated, few); } catch (e) { return toast('Zu wenig Arbeitsspeicher für diese Datei.', 1); }
  if (parts.length > F.MAX_PARTS) return toast(`Das wären ${parts.length} Nachrichten – erlaubt sind ${F.MAX_PARTS}. Erhöhe „Zeichen pro Nachricht“ im Profil.`, 1);
  if (!confirm(`„${safe}“ (${kbs(f.size)}) als Text senden?\n\n${parts.length} Nachrichten${pk.deflated ? ` (komprimiert auf ${kbs(pk.data.length)})` : ''}, die in einem unsichtbaren Hilfs-Chat liegen; im Chat erscheint nur ein Verweis. Nutzer der Original-App sehen den Hilfs-Chat und unlesbaren Text.\nExperimentell.`)) return;
  let target; try { target = await ensureShadow(S.chat); } catch (e) { target = cid; toast('Hilfs-Chat nicht möglich – sende im selben Chat.', 1); await sleep(1200); }
  const id = F.parsePart(parts[0]).id; for (let i = 0; i < parts.length; i++) { toast(`Sende Teil ${i + 1} von ${parts.length} …`); const m = await retry(() => app('Messenger', `Chat/${target}/Create`, { method: 'POST', body: { content: parts[i] } })); if (target === cid && m && S.chat?.id === cid) S.msgs.push(m); }
  if (target !== cid) { const m = await app('Messenger', `Chat/${cid}/Create`, { method: 'POST', body: { content: F.refMessage(id, parts.length, data.length, safe) } }); if (m && S.chat?.id === cid) S.msgs.push(m); }
  ftDone(id, { name: safe, data }); if (S.chat?.id === cid) renderMsgs(true); loadChats().then(drawList); toast('Datei gesendet.'); });

/* Test: Zeichen & maximale Nachrichtenlänge */
function ftTest() { if (!S.chat) return toast('Öffne zuerst einen Chat, in dem du schreiben darfst.', 1); const cid = S.chat.id; if (!confirm('Der Test sendet echte Testnachrichten in diesen Chat und löscht sie wieder. Mitglieder können kurz Benachrichtigungen erhalten. Fortfahren?')) return;
  const dg = document.createElement('dialog'); dg.className = 'dlg'; dg.innerHTML = '<h2>Übertragung testen</h2><div class="grp"><button class="btn f" data-t="c">Zeichentest</button><button class="btn f" data-t="a">Alle Zeichen</button><button class="btn f" data-t="l">Längentest</button></div><pre class="raw" id="ftlog" style="max-height:50vh;overflow:auto;white-space:pre-wrap"></pre><div class="grp" style="justify-content:flex-end"><button class="btn x" data-close>Schließen</button></div>'; document.body.append(dg); const log = t => { const l = dg.querySelector('#ftlog'); l.textContent += t + '\n'; l.scrollTop = l.scrollHeight; };
  const probe = async text => { let m; try { m = await app('Messenger', `Chat/${cid}/Create`, { method: 'POST', body: { content: text } }); } catch (e) { return { ok: false, why: 'abgelehnt: ' + (e.message || e) }; } let back = m?.content; try { await sleep(400); back = (await app('Messenger', `Chat/${cid}/Items?page=1&pagesize=15`) || []).find(x => x.id === m.id)?.content ?? back; } catch (e) { } try { await app('Messenger', `Chat/${cid}/Delete`, { method: 'POST', body: { ids: [m.id] } }); } catch (e) { } return { ok: back === text, back }; };
  const CL = [['Steuerzeichen', '\u0000\u0001\u0007\u001f\u007f\u0080\u009f'], ['Zeilenumbrüche', '\r\n  '], ['Unsichtbar', '​‍⁠﻿‮'], ['Nichtzeichen', '￾￿﷐'], ['Private Use', '\u{f0000}\u{10fffd}'], ['Höhere Ebenen', '\u{1f600}\u{20000}\u{10ffff}'], ['Sonderzeichen', '<>&"\'\\'], ['Randleerzeichen', ' x ']];
  dg.onclick = async e => { if (e.target === dg || e.target.closest('[data-close]')) return dg.close(); const t = e.target.closest('[data-t]')?.dataset.t; if (!t) return; dg.querySelectorAll('[data-t]').forEach(b => b.disabled = true);
    try { if (t === 'a') { const bad = []; let probes = 0, abort = false; const chunk = (a, b) => { let s = ''; for (let c = a; c < b; c++) if (c < 0xD800 || c > 0xDFFF) s += String.fromCodePoint(c); return s; };
        const check = async (a, b) => { if (abort || (a >= 0xD800 && b <= 0xE000)) return; if (probes >= 700) { abort = true; return; } probes++; if ((await probe('A' + chunk(a, b) + 'Z')).ok) return; if (b - a <= 1) { bad.push(a); return; } const mid = (a + b) >> 1; await check(a, mid); await check(mid, b); };
        for (let i = 0, n = 0; i < 0x110000 && !abort; i += 20000, n++) { await check(i, Math.min(0x110000, i + 20000)); if (n % 8 === 7) log(`… bis U+${Math.min(0x110000, i + 20000).toString(16).toUpperCase()} geprüft (${bad.length} Abweichungen)`); await sleep(200); }
        if (abort) log('✗ Abgebrochen: zu viele Abweichungen.'); if (!bad.length && !abort) log('✓ Alle 1 112 064 Unicode-Zeichen kamen unverändert zurück.'); else { const r = []; let s0 = -1, pv = -2; for (const c of [...bad, Infinity]) { if (c !== pv + 1) { if (s0 >= 0) r.push(s0 === pv ? 'U+' + s0.toString(16).toUpperCase() : `U+${s0.toString(16).toUpperCase()}–U+${pv.toString(16).toUpperCase()}`); s0 = c; } pv = c; } log(`✗ Verändert werden ${bad.length} Zeichen: ${r.slice(0, 40).join(', ')}`); } log(`Fertig (${probes} Testnachrichten).`); }
      else if (t === 'c') { for (const [n, s] of CL) { const r = await probe('A' + s + 'Z'); log(`${r.ok ? '✓' : '✗'} ${n}${r.ok ? '' : ' – ' + (r.why || 'verändert')}`); } log('Fertig.'); }
      else { const mk = n => `${F.START}test.1.1${F.HEAD_END}${[...Array(n)].map(() => String.fromCodePoint(0x4e00 + Math.floor(Math.random() * 0x5000))).join('')}${F.END}`; let lo = 0, hi = 0, n = 1500; while (n <= 3200000) { const r = await probe(mk(n)); log(`${n.toLocaleString('de-DE')} Zeichen: ${r.ok ? '✓' : '✗ ' + (r.why || 'verändert')}`); if (r.ok) { lo = n; n *= 2; } else { hi = n; break; } }
        while (hi && hi - lo > Math.max(50, lo / 40)) { const mid = Math.floor((lo + hi) / 2), r = await probe(mk(mid)); log(`${mid.toLocaleString('de-DE')} Zeichen: ${r.ok ? '✓' : '✗'}`); r.ok ? lo = mid : hi = mid; }
        log(hi ? `Limit ≈ ${lo.toLocaleString('de-DE')} Zeichen. Empfehlung: ${Math.min(200000, Math.floor(lo * .9)).toLocaleString('de-DE')} pro Nachricht.` : `Kein Limit bis ${lo.toLocaleString('de-DE')} Zeichen gefunden.`); } } catch (x) { log('Fehler: ' + x.message); } dg.querySelectorAll('[data-t]').forEach(b => b.disabled = false); };
  dg.onclose = () => dg.remove(); dg.showModal(); }

/* ---------- Ende-zu-Ende-Verschlüsselung (nur 1:1-Chats), Protokoll: docs/e2e.md ---------- */
const E2 = { id: null, st: {}, pend: new Map(), av: new Map(), lr: new Map(), loaded: null };
S.e2auto = ftLs('msd-e2e-auto', '1') === '1';
const e2k = id => String(id).toLowerCase(), e2s = id => E2.st[e2k(id)] || { want: false, pw: false, cur: null, keys: {}, ver: false, seen: null }, e2on = id => { const s = e2s(id); return !!(s.want && s.pw && s.cur); };
const e2load = () => E2.loaded ||= (async () => { const u = meUid(); E2.st = (await idb.get('e2:chats:' + u).catch(() => null)) || {}; E2.id = await idb.get('e2:id:' + u).catch(() => null);
  if (E2.id?.priv?.extractable) { try { E2.id = await E.lockIdentity(E2.id); await idb.set('e2:id:' + u, E2.id); } catch (e) { } } })();
/* Neuer Schlüssel: gespeichert wird nur die nicht exportierbare Variante; das einmalige Geheimnis dient ausschließlich dem Backup-Angebot (e2offer) und wird danach gelöscht. */
const e2create = async () => { const g = await E.newIdentityWithSecret(); E2.id = g.id; await idb.set('e2:id:' + meUid(), g.id); e2offer(g.secret, g.id.pub); return g.id; };
const e2ident = async () => { await e2load(); if (!E2.id) await (E2.mk ||= e2create().finally(() => { E2.mk = null; })); return E2.id; };
/** Einmaliges Backup-Angebot direkt nach dem Erzeugen: danach existiert das Geheimnis nirgends mehr (der gespeicherte Schlüssel ist nicht exportierbar). */
function e2offer(secret, pub) { const wipe = () => secret.fill(0);
  const dg = e2dialog('<h2>Schlüssel-Backup erstellen?</h2><p>Dein neuer Schlüssel wird in diesem Browser <b>nicht exportierbar</b> gespeichert. Das ist sicherer, aber: Gehen die Browserdaten verloren, sind deine verschlüsselten Nachrichten unlesbar. Ein Backup kannst du <b>nur jetzt</b> anlegen – danach nie wieder.</p><div class="tf"><input id="e2p1" type="password" placeholder=" " autocomplete="new-password"><label>Passwort (mind. 8 Zeichen)</label></div><div class="tf"><input id="e2p2" type="password" placeholder=" " autocomplete="new-password"><label>Passwort wiederholen</label></div><div class="grp"><button class="btn f" id="e2go">Backup erstellen</button></div><div id="e2out" hidden><div class="tf"><textarea id="e2t" rows="4" readonly placeholder=" "></textarea><label>Backup-Text (MSDFKEY1…)</label></div><div class="grp"><button class="btn o" id="e2cp">Kopieren</button><button class="btn o" id="e2sv">Als Datei speichern</button></div><p class="s">Bewahre Text und Passwort getrennt und sicher auf. Wer beides hat, kann deine verschlüsselten Chats lesen. Das Fenster erst schließen, wenn das Backup gesichert ist.</p></div>'), $$ = q => dg.querySelector(q);
  dg.querySelector('[data-close]').textContent = 'Kein Backup – Schließen'; dg.addEventListener('close', wipe);
  const ok = () => !$$('#e2out').hidden || confirm('Ohne Backup schließen? Du kannst später keines mehr erstellen.');
  dg.addEventListener('cancel', e => { if (!ok()) e.preventDefault(); });
  dg.onclick = e => { if (e.target.closest('[data-close]') && ok()) dg.close(); };
  $$('#e2go').onclick = async () => { const p1 = $$('#e2p1').value, p2 = $$('#e2p2').value; if (p1.length < 8) return toast('Das Passwort braucht mindestens 8 Zeichen.', 1); if (p1 !== p2) return toast('Die Passwörter stimmen nicht überein.', 1);
    const b = $$('#e2go'); b.disabled = true; try { $$('#e2t').value = await E.backupFor(secret, pub, p1); $$('#e2out').hidden = false; $$('#e2p1').value = $$('#e2p2').value = ''; dg.querySelector('[data-close]').textContent = 'Schließen'; toast('Backup erstellt.'); } catch (e) { toast(e.message || 'Fehler', 1); } b.disabled = false; };
  $$('#e2cp').onclick = async () => { const t = $$('#e2t'); try { await navigator.clipboard.writeText(t.value); toast('In die Zwischenablage kopiert.'); } catch (e) { t.select(); document.execCommand?.('copy'); toast('Kopiert – oder Text manuell markieren.'); } };
  $$('#e2sv').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([$$('#e2t').value], { type: 'text/plain' })); a.download = 'MSD-Schluessel-Backup.txt'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 3000); }; }
const e2set = async (id, patch) => { await e2load(); E2.st[e2k(id)] = { ...e2s(id), ...patch }; await idb.set('e2:chats:' + meUid(), E2.st); e2ui(); };
const e2keys = id => new Map(Object.entries(e2s(id).keys).map(([f, p]) => [f, E.unb64u(p)]));
const e2enc = async (cid, text) => { const s = e2s(cid), peer = E.unb64u(s.keys[s.cur]); return E.encrypt(await e2ident(), peer, cid, text); };
const e2dec = async (cid, list) => { if (!list.some(m => E.isMsg(m.content) || E.isMsg(m.replyToMessage?.content))) return list; await e2load(); const me = await e2ident(), keys = e2keys(cid);
  for (const m of list) { if (E.isMsg(m.content)) { try { m.content = await E.decrypt(me, keys, cid, m.content); m.enc = 1; } catch (e) { m.content = '🔒 Nachricht kann nicht entschlüsselt werden (Schlüssel fehlt).'; m.enc = 2; } } const q = m.replyToMessage; if (q && E.isMsg(q.content)) { try { q.content = await E.decrypt(me, keys, cid, q.content); } catch (e) { q.content = E.LABEL; } } }
  return list; };
const e2is11 = async c => { const k = e2k(c.id); if (!E2.av.has(k)) { try { const me = ('U:USER:' + meUid()).toLowerCase(), o = infoMembers(await app('Messenger', `Chat/${c.id}/Info`)).filter(x => x.key.toLowerCase() !== me); E2.av.set(k, o.length === 1 && /^U:USER:/i.test(o[0].key)); } catch (e) { return false; } } return E2.av.get(k); };
const e2publish = async (c, flag) => { const sid = await ensureShadow(c); await app('Messenger', `Chat/${sid}/Create`, { method: 'POST', body: { content: E.keyMsg((await e2ident()).pub, flag) } }); };
const e2accept = async (cid, pub, annId) => { const f = await E.fp(pub), s = e2s(cid); await e2set(cid, { cur: f, keys: { ...s.keys, [f]: E.b64u(pub) }, pw: true, want: true, ver: s.cur === f ? s.ver : false, seen: annId }); E2.pend.delete(e2k(cid)); };
/** Neueste Ankündigung des Gegenübers auswerten; true = wir müssen jetzt selbst zusagen */
const e2onAnn = async (cid, ann, annId) => { await e2load(); const f = await E.fp(ann.pub), s = e2s(cid), k = e2k(cid);
  if (!ann.flag) { if (s.pw && s.cur === f) await e2set(cid, { pw: false }); if (s.seen !== annId) await e2set(cid, { seen: annId }); E2.pend.delete(k); return false; }
  if (s.cur === f) { if (!s.pw) await e2set(cid, { pw: true }); E2.pend.delete(k); return false; }
  if (!s.cur && (s.want || (S.e2auto && s.seen !== annId))) { await e2accept(cid, ann.pub, annId); return !s.want; }
  if (s.seen === annId) return false; E2.pend.set(k, { pub: ann.pub, changed: !!s.cur, annId }); e2ui(); return false; };
const e2sync = async c => { if (!c || !(await e2is11(c))) return; const k = e2k(c.id); let sid = S.shadow.get(k)?.size ? [...S.shadow.get(k)][0] : null;
  if (!sid && Date.now() - (E2.lr.get(k) || 0) > 60000) { E2.lr.set(k, Date.now()); sid = (await shadowIds(c.id, true))[0]; }
  if (!sid) { if (!e2s(c.id).want) return; sid = await ensureShadow(c); }
  const it = await app('Messenger', `Chat/${sid}/Items?page=1&pagesize=10`) || [], a = it.find(x => !x.isFromMe && E.parseKey(x.content)); if (!a) return; const was = e2on(c.id);
  if (await e2onAnn(c.id, E.parseKey(a.content), String(a.id))) await e2publish(c, true);
  if (S.chat?.id === c.id && !was && e2on(c.id)) { const id = c.id; S.msgs = await e2dec(id, await app('Messenger', `Chat/${id}/Items?page=1&pagesize=30`) || []); renderMsgs(true); } };
let e2T; const e2init = async c => { clearInterval(e2T); if (!c) return; try { if (!(await e2is11(c)) || S.chat?.id !== c.id) return; await e2load(); e2ui(); await e2sync(c); e2ui(); e2T = setInterval(() => { if (document.hidden || S.chat?.id !== c.id) return; e2sync(c).catch(() => { }); }, 12000); } catch (e) { } };
const e2banner = () => { const c = S.chat; if (!c || !E2.av.get(e2k(c.id))) return ''; const s = e2s(c.id), p = E2.pend.get(e2k(c.id)), n = esc(title(c)); let t, w = false;
  if (p?.changed) { t = `⚠ Der Schlüssel von ${n} hat sich geändert. Prüfe die Sicherheitsnummer, bevor du weiter verschlüsselt schreibst.`; w = true; } else if (p) t = `${n} möchte Ende-zu-Ende verschlüsselt schreiben.`;
  else if (s.want && !s.pw) t = `Warte darauf, dass ${n} die Verschlüsselung aktiviert. Bis dahin werden Nachrichten unverschlüsselt gesendet.`; else if (!s.want && s.pw && s.cur) t = `${n} hat die Verschlüsselung aktiviert. Deine Nachrichten werden unverschlüsselt gesendet.`; else return '';
  return `<div class="e2b ${w ? 'warn' : ''}"><span>${t}</span><span class="grp">${p ? `<button class="btn t" data-a="e2acc">${p.changed ? 'Neuen Schlüssel akzeptieren' : 'Aktivieren'}</button><button class="btn t" data-a="e2dec">Ablehnen</button>` : ''}<button class="btn t" data-a="e2dlg">Details</button></span></div>`; };
const e2btnH = () => S.chat && E2.av.get(e2k(S.chat.id)) ? `<button class="ib ${e2on(S.chat.id) ? 'sel' : ''}" data-a="e2dlg" title="Verschlüsselung" aria-label="Verschlüsselung">${ic(e2on(S.chat.id) ? 'lock' : 'lock_open')}</button>` : '';
const e2ui = () => { const c = S.chat; if (!c) return; const b = $('#e2b'); if (b) b.innerHTML = e2banner(); const t = $('#e2btn'); if (t) t.innerHTML = e2btnH(); };
const e2cardH = () => `<div class="card" style="background:var(--surface-container)"><h3>Verschlüsselung (experimentell)</h3><p>Ende-zu-Ende-Verschlüsselung gibt es nur in Chats mit genau einer weiteren Person, die ebenfalls diese Web-App oder die Android-App nutzt. Einschalten im Chat über das Schloss; die andere Seite wird automatisch umgestellt.</p>${sw('e2auto', 'Anfragen automatisch annehmen', S.e2auto)}<p id="e2fp" class="s">Mein Schlüssel: …</p><div class="grp"><button class="btn o" data-a="e2imp">Schlüssel-Backup einspielen</button><button class="btn o" data-a="e2reset">Neuen Schlüssel erzeugen</button></div><p>Dein Schlüssel ist in diesem Browser gegen Auslesen gesperrt und kann nicht exportiert werden. Ein Backup kannst du nur direkt beim Erzeugen eines neuen Schlüssels anlegen – ohne Backup sind die Nachrichten verloren, wenn die Browserdaten gelöscht werden. Ein Backup aus der Android-App spielst du hier ein, um auf beiden Geräten dieselben Chats zu lesen.</p></div>`;
const e2dialog = html => { const dg = document.createElement('dialog'); dg.className = 'dlg'; dg.innerHTML = html + '<div class="grp" style="justify-content:flex-end;margin-top:12px"><button class="btn x" data-close>Schließen</button></div>'; document.body.append(dg); dg.onclick = e => { if (e.target === dg || e.target.closest('[data-close]')) dg.close(); }; dg.onclose = () => dg.remove(); dg.showModal(); return dg; };
Object.assign(ACT, {
  e2dlg: async () => { const c = S.chat; if (!c) return; await e2load(); const s = e2s(c.id), me = await e2ident(), peer = s.cur && s.keys[s.cur] ? E.unb64u(s.keys[s.cur]) : null, sn = peer ? await E.safety(me.pub, peer) : null;
    const dg = e2dialog(`<h2>🔒 Verschlüsselung</h2><p>${esc(e2on(c.id) ? `Aktiv: Deine Textnachrichten an ${title(c)} sind Ende-zu-Ende verschlüsselt.` : s.want ? `Angefordert – ${title(c)} hat noch nicht zugestimmt.` : `Aus. Wenn du sie einschaltest und ${title(c)} dieselbe Funktion nutzt, wird automatisch umgestellt.`)}</p>${sw('e2want', 'Verschlüsselt schreiben', s.want)}${sn ? `<h3>Sicherheitsnummer</h3><p style="font:600 18px monospace">${sn}</p><p class="s">Vergleiche diese Nummer mit ${esc(title(c))} über einen anderen Weg (persönlich, Telefon). Stimmt sie überein, kann niemand dazwischen sitzen.</p>${sw('e2ver', 'Als geprüft markieren', s.ver)}` : ''}<p class="s">Dein Schlüssel: ${await E.fp(me.pub)}</p><p class="s">Verschlüsselt werden nur Textnachrichten. Anhänge und „Dateien als Text“ bleiben unverschlüsselt. Absender und Länge einer Nachricht bleiben sichtbar.</p>`);
    dg.addEventListener('click', async e => { const w = e.target.closest('.sw'); if (!w) return; const on = !w.classList.contains('on'); w.classList.toggle('on', on); w.setAttribute('aria-checked', on);
      try { if (w.dataset.v === 'e2want') { if (on) { await e2set(c.id, { want: true }); await e2publish(c, true); await e2sync(c); } else { await e2set(c.id, { want: false }); await e2publish(c, false).catch(() => { }); } } else if (w.dataset.v === 'e2ver') await e2set(c.id, { ver: on }); } catch (x) { toast(x.message || 'Fehler', 1); } e2ui(); }, true); },
  e2acc: async () => { const c = S.chat, p = E2.pend.get(e2k(c.id)); if (!p) return; await e2accept(c.id, p.pub, p.annId); await e2publish(c, true); const id = c.id; S.msgs = await e2dec(id, await app('Messenger', `Chat/${id}/Items?page=1&pagesize=30`) || []); renderMsgs(true); e2ui(); },
  e2dec: async () => { const c = S.chat, p = E2.pend.get(e2k(c.id)); if (p) await e2set(c.id, { seen: p.annId }); E2.pend.delete(e2k(c.id)); e2ui(); },
  e2imp: () => { const dg = e2dialog('<h2>Backup einspielen</h2><div class="tf"><textarea id="e2t" rows="3" placeholder=" "></textarea><label>Backup-Text (MSDFKEY1…)</label></div><div class="tf"><input id="e2p" type="password" placeholder=" "><label>Passwort</label></div><div class="grp"><button class="btn f" id="e2go">Einspielen</button></div><p class="s">Ersetzt deinen Schlüssel in diesem Browser; bisherige Verschlüsselungs-Einstellungen gehen verloren.</p>');
    dg.querySelector('#e2go').onclick = async () => { try { const id = await E.importBackup(dg.querySelector('#e2t').value, dg.querySelector('#e2p').value); await e2load(); E2.id = id; E2.st = {}; E2.pend.clear(); await idb.set('e2:id:' + meUid(), id); await idb.set('e2:chats:' + meUid(), {}); toast('Schlüssel eingespielt.'); dg.close(); e2fp(); } catch (e) { toast(e.message || 'Fehler', 1); } }; },
  e2reset: async () => { if (!confirm('Neuen Schlüssel erzeugen?\nAlle bisher verschlüsselten Nachrichten und die Verschlüsselung in allen Chats gehen verloren. Dein Gegenüber bekommt eine Warnung wegen des geänderten Schlüssels.')) return; await e2load(); E2.st = {}; E2.pend.clear(); await idb.set('e2:chats:' + meUid(), {}); await e2create(); toast('Neuer Schlüssel erzeugt.'); e2fp(); }
});
const e2fp = async () => { const el = $('#e2fp'); if (el) el.textContent = 'Mein Schlüssel: ' + await E.fp((await e2ident()).pub); };
new MutationObserver(() => { if ($('#e2fp') && !$('#e2fp').dataset.done) { $('#e2fp').dataset.done = 1; e2fp(); } }).observe(document.body, { childList: true, subtree: true });

document.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('.sw')) { e.preventDefault(); e.target.click(); } if (e.key === 'Escape' && (S.route === 'newchat' || S.route === 'profil' || (S.route === 'person' && S.token)) && !document.querySelector('dialog[open]')) goBack(); });
function bind() {
  const q = $('#q'); if (q) q.oninput = () => { S.q = q.value; clearTimeout(st); st = setTimeout(guard(async () => { if (S.route === 'chats') await loadChats(); if (S.route === 'fundsachen') { $('#lgrid').innerHTML = lostGrid(); bind(); } else drawList(); }), 250); };
  const cat = $('#cat'); if (cat) cat.onchange = guard(async () => { S.cat = cat.value; await loadChats(); drawList(); });
  document.querySelectorAll('#lgrid [data-img]').forEach(e => loadImg(e, e.dataset.img, 480));
  const c = $('#comp'); if (c) { c.onsubmit = e => { e.preventDefault(); send(); }; $('#fileT') && ($('#fileT').onchange = e => { const f = e.target.files[0]; e.target.value = ''; if (f) ftSend(f); }); $('#file').onchange = guard(async e => { const f = e.target.files[0]; if (!f) return; const tempId = [...crypto.getRandomValues(new Uint8Array(40))].map(b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b % 36]).join(''), fd = new FormData(); fd.append('file', f, f.name); toast('Lade Anhang hoch …'); await app('Messenger', `Chat/${S.chat.id}/Upload/${tempId}`, { method: 'POST', body: fd }); S.att = { tempId, name: f.name }; drawDetail(); toast('Anhang bereit'); }); }
  const mq = $('#mq'); if (mq) { let t; mq.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.mq = mq.value.trim().toLowerCase(); renderMsgs(!S.mq); if (S.mq) loadAll(); }, 250); }; }
  const p = $('#person'); if (p) p.onchange = () => pick(+p.value);
  const rq = $('#rq'); if (rq) { loadIndex().then(() => { const q2 = $('#rq'); if (q2 && q2.value.trim()) q2.oninput(); }); let t; rq.oninput = () => { clearTimeout(t); t = setTimeout(guard(async () => { const term = rq.value.trim(); if (!term) { $('#rres').innerHTML = ''; return; } const lc = term.toLowerCase(), hit = x => `${x.text || ''} ${x.key} ${x.information || ''}`.toLowerCase().includes(lc), local = () => [...S.rindex, ...[...S.known].map(([key, text]) => ({ key, text })), ...groupItems()].filter(hit); showRes(dedupe(local()));
    try { const api = flatKT(await app('School', `SearchRecipients/${encodeURIComponent(term)}`) || []); api.forEach(x => addKnown(x.key, x.text)); if (rq.value.trim() === term) showRes(dedupe([...api, ...local()])); } catch (e) { } }), 250); }; }
  const nf = $('#ncf'); if (nf) nf.onsubmit = guard(async e => { e.preventDefault(); S.cname = $('#cName').value; if (!S.rcp.length) { S.err = 'Mindestens ein Empfänger ist nötig.'; draw(); return; } const name = S.cname.trim() || null;
    if (S.edit) { const id = S.edit; await app('Messenger', `Chat/${id}/Edit`, { method: 'PATCH', body: { id, recipients: S.rcp, name, authorsLimited: S.lim, authors: S.lim ? S.editAuthors : [] } }); S.edit = null; S.hist = []; S.route = 'chats'; await openSec('chats'); await openChat({ id }); toast('Chat gespeichert.'); }
    else await startChat(S.rcp, name, S.reuse, S.lim); });
  const l = $('#login'); if (l) l.onsubmit = login;
}

/* Themen-Farben */
const TK = ["primary", "on-primary", "primary-container", "on-primary-container", "secondary", "secondary-container", "on-secondary-container", "tertiary-container", "on-tertiary-container", "surface", "surface-low", "surface-container", "surface-high", "surface-highest", "on-surface", "on-surface-variant", "outline", "outline-variant", "inverse-surface", "inverse-on-surface", "error", "error-container"];
const TH = { purple: { n: 'Lila', l: ['#6750A4'], d: ['#D2BCFC'] }, green: { n: 'Grün', l: '2E6A45 FFFFFF B0F1C2 00210F 516356 D3E8D8 102016 C2E8FF 001E2C F6FBF4 F0F5EE EAF0E8 E4EAE2 DEE4DC 181D18 414941 707972 BFC9C0 2D322D EEF2EB B3261E F9DEDC'.split(' ').map(c => '#' + c), d: '96D5A9 00391C 12512E B1F1C5 B7CBBD 3A4B3F D3E8D8 1E4D54 BBEBF2 101411 181C1A 1C211E 272B28 313633 DEE4E0 BDCAC0 87948B 3E4941 DEE4E0 2D312E F2B8B5 8C1D18'.split(' ').map(c => '#' + c) }, blue: { n: 'Blau', l: '0B57D0 FFFFFF D3E3FD 041E49 5A5C7C DCE2F9 131C2B FFD8EE 2E1125 FAF9FD F3F3FA EEEDF3 E9E8EF E3E2E6 1B1B1F 44474E 74777F C4C6D0 303034 F2F0F4 B3261E F9DEDC'.split(' ').map(c => '#' + c), d: 'C0C2FD 042C71 04409F E0E0FC C3C3E9 424463 E0E0FE 6E334E FFD8E7 131317 1B1B1F 1F1F23 2A2A2E 343439 E2E2E8 C6C5D2 90909C 464651 E2E2E8 303034 F2B8B5 8C1D18'.split(' ').map(c => '#' + c) }, red: { n: 'Rot', l: '984061 FFFFFF FFD9E2 3E001D 74575F F6DDE4 31101D FFDBCA 2C1600 FFF8F8 FCF0F2 F6EBED F3E5E9 EEE0E3 201A1B 524346 847377 D5C2C6 352F30 FAEEEF B3261E F9DEDC'.split(' ').map(c => '#' + c), d: 'FEB1C9 620833 7D2649 FED9E4 DFBEC7 5B3F48 FCDAE3 5E402C FFDBC6 181213 201A1C 241E20 2E282A 393335 E8E1E3 D4C2C7 9D8D91 514347 E8E1E3 352F30 F2B8B5 8C1D18'.split(' ').map(c => '#' + c) }, orange: { n: 'Orange', l: '8B5000 FFFFFF FFDCC2 2C1600 725A44 F6DFC8 271905 D5EDC0 0E2004 FFF8F5 FCF1EA F7ECE4 F3E6DE EDE0D8 211A14 51443B 83746A D6C3B6 362F28 FBEEE5 B3261E F9DEDC'.split(' ').map(c => '#' + c), d: 'FDB976 472A07 683C05 FDDDC1 DEC1A8 59422E FBDDC4 384D25 D2EABA 17130F 1F1B18 231F1C 2D2926 383431 E7E1DD D1C4BA 9A8F85 4F453D E7E1DD 34302C F2B8B5 8C1D18'.split(' ').map(c => '#' + c) } };
const themeGet = () => { try { return localStorage.getItem('msd-theme') || 'purple'; } catch (e) { return 'purple'; } };
function applyTheme(k) {
  if (!TH[k]) k = 'purple'; const r = document.documentElement; if (k === 'purple') delete r.dataset.theme; else r.dataset.theme = k;
  const m = document.querySelectorAll('meta[name=theme-color]'), v = TH[k]; if (m[0]) m[0].content = v.l[9] || '#FEF7FF'; if (m[1]) m[1].content = v.d[9] || '#141317';
}
{ const f = a => a.map((c, i) => `--${TK[i]}:${c}`).join(';'); const st = document.createElement('style'); st.textContent = Object.entries(TH).filter(([, v]) => v.l.length > 1).map(([k, v]) => `:root[data-theme=${k}]{${f(v.l)}}@media(prefers-color-scheme:dark){:root[data-theme=${k}]{${f(v.d)}}}`).join(''); document.head.append(st); applyTheme(themeGet()); }
const themeCard = () => { const cur = themeGet(); return `<div class="card" style="background:var(--surface-container)"><h3>Themen-Farbe</h3><p>Gilt für Hell und Dunkel (folgt der Systemeinstellung).</p><div class="swatches">${Object.entries(TH).map(([k, v]) => `<button class="swc ${k === cur ? 'on' : ''}" data-a="theme" data-v="${k}" aria-pressed="${k === cur}"><span class="dot" style="--l:${v.l[0]};--d:${v.d[0]}">${k === cur ? ic('check') : ''}</span>${v.n}</button>`).join('')}</div></div>`; };
/* Debug, Dialoge, Chat-Info */
Object.assign(S, { debug: (() => { try { return localStorage.getItem('msd-debug') === '1'; } catch (e) { return false; } })(), log: [], dtab: 'ctx', taps: 0, cinfo: null, cinfoFor: null });
const pj = (o, max = 40000) => { let s; if (typeof o === 'string') s = o; else { try { s = JSON.stringify(o, (k, v) => k[0] === '_' ? undefined : v, 2); } catch (e) { s = String(o); } } s = s ?? ''; return s.length > max ? s.slice(0, max) + `\n… (${s.length - max} Zeichen gekürzt)` : s; };
function logApi(m, url, st, req, res) { const red = /CreateToken|OneTimeToken|Token\/Refresh/i.test(url); let rq = req; if (typeof req === 'string') { try { rq = JSON.parse(req); } catch (e) { } } else if (req instanceof FormData) rq = '‹FormData›';
  S.log.push({ t: Date.now(), m, url: url.replace(S.base, ''), s: st, req: red ? '‹ausgeblendet›' : rq, res: red ? '‹ausgeblendet›' : res }); if (S.log.length > 80) S.log.shift(); if (S.debug) renderDbg(); }
function openDlg(html, cls = '') { const dg = document.createElement('dialog'); dg.className = 'dlg ' + cls; dg.innerHTML = html; document.body.append(dg);
  dg.onclick = e => { if (e.target === dg || e.target.closest('[data-close]')) dg.close(); const cp = e.target.closest('[data-copy]'); if (cp) navigator.clipboard.writeText(dg.querySelector(cp.dataset.copy).textContent).then(() => toast('Kopiert.')); };
  dg.onclose = () => dg.remove(); dg.showModal(); return dg; }
const showJson = (ti, o) => openDlg(`<h2>${esc(ti)}</h2><pre class="raw" id="rawj">${esc(pj(o))}</pre><div class="grp" style="justify-content:flex-end"><button class="btn t" data-copy="#rawj">Kopieren</button><button class="btn x" data-close>Schließen</button></div>`, 'wide');
const kv = (k, v) => `<div class="kv"><span>${k}</span><b>${esc(v ?? '–')}</b></div>`;
function ctxRows() { const c = S.chat, who = new Map(); S.msgs.forEach(m => { if (m.creatorUserId) who.set(m.creatorUserId, m.creatorUserDisplayName || ''); });
  const rows = [['Server', S.base], ['Schule (Tag)', S.school], ['Eigene User-ID', S.profile?.userId || S.profile?.UserId], ['Anzeigename', S.profile?.displayName || S.profile?.DisplayName], ['Bereich', S.route], ['Gewählter Eintrag (ID)', S.list[S.sel]?.id], ['Chat-ID', c?.id], ['Chat-Ersteller-ID', c?.creatorUserId], ['Kategorie-ID', c?.categoryId], ['Geladene Nachrichten', c ? S.msgs.length : null], ['Bekannte Kontakte', S.known.size], ['API-Log-Einträge', S.log.length]];
  who.forEach((n, id) => rows.push(['Autor im Chat', `${id}  ${n}`])); if (S.cinfo && S.cinfoFor === c?.id) infoMembers(S.cinfo).forEach(x => rows.push(['Empfänger', `${x.key}  ${x.text}`])); return rows; }
const logHtml = () => S.log.slice().reverse().map(e => `<details data-i="${e.t}${e.url}"><summary><span class="st ${!e.s || e.s >= 400 ? 'bad' : ''}">${e.s || 'ERR'}</span> ${e.m} ${esc(e.url)}</summary>${e.req != null && e.req !== '' ? `<div class="lb">Anfrage</div><pre class="raw">${esc(pj(e.req, 8000))}</pre>` : ''}<div class="lb">Antwort</div><pre class="raw">${esc(pj(e.res, 20000))}</pre></details>`).join('') || '<div class="empty">Noch keine Anfragen.</div>';
let dbgDlg;
function renderDbg() { if (!dbgDlg || !dbgDlg.isConnected) return; const open = new Set([...dbgDlg.querySelectorAll('details[open]')].map(d => d.dataset.i)), b = dbgDlg.querySelector('#dbgBody'), sc = b.scrollTop; b.innerHTML = S.dtab === 'log' ? logHtml() : ctxRows().map(([k, v]) => kv(k, v)).join(''); b.querySelectorAll('details').forEach(d => { if (open.has(d.dataset.i)) d.open = true; }); b.scrollTop = sc; dbgDlg.querySelectorAll('.tab').forEach(x => x.classList.toggle('on', x.dataset.v === S.dtab)); const n = dbgDlg.querySelector('[data-v=log]'); if (n) n.textContent = `API-Log (${S.log.length})`; }
function openDbg() { dbgDlg = openDlg(`<h2>Debug</h2><div class="tabs"><button class="tab" data-a="dtab" data-v="ctx">Kontext</button><button class="tab" data-a="dtab" data-v="log">API-Log</button></div><div id="dbgBody" class="dbgbody"></div><div class="grp" style="justify-content:flex-end;flex-wrap:wrap;margin-top:12px"><button class="btn t" data-a="dbgcopy" style="height:40px">Kopieren</button><button class="btn t" data-a="dbgclear" style="height:40px">Log leeren</button><button class="btn o" data-a="dbgoff" style="height:40px">Debug beenden</button><button class="btn x" data-close style="height:40px">Schließen</button></div>`, 'wide'); renderDbg(); }
function syncDbg() { let f = $('#dbgfab'); if (!f) { f = document.createElement('button'); f.id = 'dbgfab'; f.className = 'fab'; f.dataset.a = 'dbgopen'; f.setAttribute('aria-label', 'Debug'); f.innerHTML = ic('bug_report'); document.body.append(f); } f.classList.toggle('hidden', !S.debug); }
function dbgSet(v) { S.debug = v; try { localStorage.setItem('msd-debug', v ? '1' : '0'); } catch (e) { } syncDbg(); if (!v && dbgDlg?.isConnected) dbgDlg.close(); toast(v ? 'Debug-Modus aktiviert' : 'Debug-Modus deaktiviert'); if (S.route === 'profil') draw(); else if ($('#detail')) { drawDetail(); drawList(); } else if (S.route === 'infopoint') draw(); }
const dbgCard = () => `<div class="card" style="background:var(--tertiary-container);color:var(--on-tertiary-container)"><h3>Debug-Modus aktiv</h3><p style="color:inherit">Rohdaten, IDs und API-Log sind sichtbar. Zum Beenden hier deaktivieren oder erneut 7× auf den Namen tippen.</p><div class="grp" style="margin-top:12px;flex-wrap:wrap"><button class="btn t" style="height:40px" data-a="dbgopen">Debug öffnen</button><button class="btn o" style="height:40px;color:inherit" data-a="dbgoff">Deaktivieren</button></div></div>`;
syncDbg();
/* Chat-Info */
const infoMembers = inf => { const a = inf?.recipients || inf?.members || inf?.participants || inf?.users || []; return a.map(x => typeof x === 'string' ? rec(x) : { key: String(x.key ?? x.id ?? x.userId ?? ''), text: x.text ?? x.displayName ?? x.name ?? '' }).filter(x => x.key); };
async function chatInfo() {
  const c = S.chat, dg = openDlg(`<h2>${esc(title(c))}</h2>${loadingH()}`);
  try {
    const inf = await app('Messenger', `Chat/${c.id}/Info`); S.cinfo = inf; S.cinfoFor = c.id; const mem = infoMembers(inf); mem.forEach(x => addKnown(x.key, x.text)); await resolveNames(); const nm = x => x.text || S.known.get(x.key) || x.key, k = catOf(c), au = inf?.authors || [];
    const row = (a, b) => b ? `<div class="kv"><span>${a}</span><b>${esc(b)}</b></div>` : '';
    dg.innerHTML = `<h2>${esc(title(c))}</h2>${tagH(k)}<div style="margin:12px 0">${row('Besitzer', c.isOwner ? 'Du' : c.creatorUserDisplayName || inf?.creatorUserDisplayName)}${row('Erstellt', fmt(c.created || inf?.created))}${row('Schreibrechte', (c.authorsLimited ?? inf?.authorsLimited) ? 'Nur Chat-Ersteller / Autoren' : 'Alle Teilnehmer')}${row('Status', [c.isPinned && 'angeheftet', c.isSilent && 'stumm'].filter(Boolean).join(', '))}</div>
<div class="gh" style="padding-left:0">Teilnehmer (${mem.length})</div><div class="list" style="max-height:40dvh;flex:none">${mem.map(x => `<div class="li" data-a="pfkey" data-close data-k="${esc(x.key)}" data-n="${esc(nm(x))}" role="button" tabindex="0" style="cursor:pointer">${S.av && /^U:USER:/i.test(x.key) ? avatar(x.key.slice(7), nm(x), 40) : `<span class="ic">${ic(/^(U|P):/.test(x.key) ? 'person' : 'groups')}</span>`}<span class="tx"><div class="h">${esc(nm(x))}</div><div class="s">${S.debug ? esc(x.key) : /^U:|^P:/.test(x.key) ? 'Person' : 'Gruppe / Rolle'}</div></span></div>`).join('') || '<div class="empty">Keine Teilnehmer geliefert.</div>'}</div>
${au.length ? `<div class="gh" style="padding-left:0">Autoren (${au.length})</div><div class="list" style="max-height:25dvh;flex:none">${au.map(a => { const x = typeof a === 'string' ? rec(a) : { key: String(a.key ?? a.id), text: a.text ?? a.displayName }; return `<div class="li"><span class="ic">${ic('edit')}</span><span class="tx"><div class="h">${esc(nm(x))}</div></span></div>`; }).join('')}</div>` : ''}
${S.debug ? `<details><summary>Rohdaten (Debug)</summary><pre class="raw">${esc(pj({ chat: c, info: inf }))}</pre></details>` : ''}<div class="grp" style="justify-content:flex-end;margin-top:12px"><button class="btn x" data-close>Schließen</button></div>`;
  } catch (e) { dg.innerHTML = `<h2>${esc(title(c))}</h2><p>Info konnte nicht geladen werden: ${esc(e.message)}</p><div class="grp" style="justify-content:flex-end"><button class="btn x" data-close>Schließen</button></div>`; }
}
/* Profilbilder (GET /Account/Image/{userId}, nicht schulbezogen) */
S.av = (() => { try { return localStorage.getItem('msd-avatars') !== '0'; } catch (e) { return true; } })();
const avCache = new Map(), meUid = () => String(S.profile?.userId || S.profile?.UserId || ''), ini = n => String(n || '?').split(/[\s,]+/).filter(Boolean).slice(0, 2).map(s => s[0].toUpperCase()).join('') || '?';
const avUrl = id => { if (!avCache.has(id)) avCache.set(id, (async () => { for (const w of [96, 48]) { try { const b = await http(`${S.base}/Account/Image/${encodeURIComponent(id)}?w=${w}`, { blob: true }); if (/svg/i.test(b.type) || /<svg|<\?xml/i.test(await b.slice(0, 200).text())) return null; return URL.createObjectURL(b); } catch (e) { if (/^40[134]/.test(e.message)) return null; } } return null; })()); return avCache.get(id); };
const avatar = (id, name, size = 40, icon = '') => S.av ? `<span class="av c${icon ? 0 : [...String(id || name || '')].reduce((a, c) => a + c.charCodeAt(0), 0) % 3}" ${id ? `data-av="${esc(id)}"` : ''} style="--s:${size}px" title="${esc(name || '')}">${icon ? ic(icon) : esc(ini(name))}</span>` : '';
const meBtn = () => S.av && meUid() ? `<button class="ib avb" data-a="go" data-v="profil" aria-label="Profil">${avatar(meUid(), S.profile?.displayName || S.profile?.DisplayName, 36)}</button>` : `<button class="ib" data-a="go" data-v="profil" aria-label="Profil">${ic('account_circle')}</button>`;
const avCard = () => `<div class="card" style="background:var(--surface-container)">${sw('av', 'Profilbilder anzeigen', S.av)}<p>Lädt die Bilder vom Schulserver. Ausgeschaltet werden keine Profilbilder abgerufen.</p></div>`;
function hydrateAv() { if (!S.av) return; document.querySelectorAll('.av[data-av]:not([data-done])').forEach(el => { el.dataset.done = 1; avUrl(el.dataset.av).then(u => { if (u && el.isConnected) el.innerHTML = `<img src="${u}" alt="" loading="lazy">`; }); }); }
let avT; new MutationObserver(() => { cancelAnimationFrame(avT); avT = requestAnimationFrame(hydrateAv); }).observe(document.body, { childList: true, subtree: true });
/* Mobile Navigation: passend zur Bildschirmbreite, Rest unter „Mehr“ */
S.navfit = (() => { try { return localStorage.getItem('msd-navfit') !== '0'; } catch (e) { return true; } })();
const NAVPRIO = ['home', 'chats', 'kalender', 'infopoint', 'stundenplan', 'personen', 'medien', 'fundsachen'];
function navSplit() {
  if (!mob() || !S.navfit) return { direct: SECS, more: [] };
  const fit = Math.floor(document.documentElement.clientWidth / 72); if (SECS.length <= fit) return { direct: SECS, more: [] };
  const keep = new Set(NAVPRIO.slice(0, Math.max(1, fit - 1))); return { direct: SECS.filter(s => keep.has(s[0])), more: SECS.filter(s => !keep.has(s[0])) };
}
const destBtn = ([k, n, i]) => `<button class="dest ${S.route === k ? 'on' : ''}" data-a="go" data-v="${k}"><span class="pill">${ic(i)}<span class="lbl">${n}</span></span><span>${n}</span></button>`;
function railDests() { const { direct, more } = navSplit(); const h = direct.map(destBtn).join('') + (more.length ? `<button class="dest ${more.some(s => s[0] === S.route) ? 'on' : ''}" data-a="more" aria-haspopup="dialog"><span class="pill">${ic('more_horiz')}<span class="lbl">Mehr</span></span><span>Mehr</span></button>` : ''); S.railHtml = h; return h; }
function openMore() { const { more } = navSplit(); if (!more.length) return; openDlg(`<div class="grab"></div><div class="list" style="flex:none">${more.map(([k, n, i]) => `<button class="li ${S.route === k ? 'on' : ''}" data-a="go" data-v="${k}" data-close><span class="ic">${ic(i)}</span><span class="tx"><div class="h">${n}</div></span></button>`).join('')}</div>`, 'sheet'); }
let rsT; addEventListener('resize', () => { clearTimeout(rsT); rsT = setTimeout(() => { const r = document.querySelector('.rail'); if (!r || !mob()) return; const old = S.railHtml, h = railDests(); if (h === old) return; r.querySelectorAll('.dest').forEach(x => x.remove()); r.insertAdjacentHTML('beforeend', h); }, 120); });
const navCard = () => `<div class="card" style="background:var(--surface-container)">${sw('navfit', 'Menüleiste an Bildschirmgröße anpassen', S.navfit)}<p>Nur auf Smartphones: Die untere Leiste zeigt so viele Einträge, wie auf den Bildschirm passen (bevorzugt Home, Chats, Kalender, InfoPoint). Der Rest steht unter „Mehr“. Ausgeschaltet zeigt die Leiste alle Einträge und lässt sich scrollen.</p></div>`;
/* Links in Texten antippbar machen (nur http/https) */
const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;
function rich(text, mark = true) {
  text = String(text ?? ''); const h = mark ? hl : esc; let out = '', last = 0, m; URL_RE.lastIndex = 0;
  while ((m = URL_RE.exec(text))) {
    let u = m[0], tail = ''; const mt = /[.,;:!?)\]}'"»”]+$/.exec(u); if (mt) { u = u.slice(0, -mt[0].length); tail = mt[0]; }
    out += h(text.slice(last, m.index)); const href = /^www\./i.test(u) ? 'https://' + u : u; let ok = false; try { ok = /^https?:$/.test(new URL(href).protocol); } catch (e) { }
    out += (ok ? `<a class="lnk" href="${esc(href)}" target="_blank" rel="noopener noreferrer nofollow">${h(u)}</a>` : h(u)) + h(tail); last = m.index + m[0].length;
  }
  return out + h(text.slice(last));
}
/* Medien teilen: Datei(en) statt Titel */
const MIME = { pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', txt: 'text/plain', csv: 'text/csv', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', zip: 'application/zip' };
const shareFiles = d => Promise.all((d.attachments || []).map(async a => { const n = (a.mediaFileName || 'Anhang') + (a.mediaExtension || ''), b = await http(root(`Media/Download/${a.id}`), { blob: true }), ext = (a.mediaExtension || n.split('.').pop() || '').replace('.', '').toLowerCase(); return new File([b], n, { type: b.type && b.type !== 'application/octet-stream' ? b.type : MIME[ext] || b.type || 'application/octet-stream' }); }));
const prefetchShare = d => { if (navigator.canShare && (d.attachments || []).length && !d._files) { d._files = shareFiles(d); d._files.catch(() => { d._files = null; }); } };
/* Empfänger-Suche: vollständiger Index, Personen-Daten, Duplikate vermeiden */
Object.assign(S, { alias: new Map(), rindex: [], rindexP: null });
const canon = k => { let r = String(k ?? '').trim().toLowerCase(), n = 0; while (S.alias.has(r) && n++ < 20) r = S.alias.get(r); return r; };
const nameKey = x => String(x || '').toLowerCase().replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
const flatKT = (o, out = []) => { if (Array.isArray(o)) o.forEach(x => flatKT(x, out)); else if (o && typeof o === 'object') { if (typeof o.key === 'string' && 'text' in o) out.push({ key: o.key, text: o.text || '', information: o.information || '', source: o.source || '' }); else Object.values(o).forEach(x => flatKT(x, out)); } return out; };
async function loadIndex() { if (S.rindexP) return S.rindexP; S.rindexP = (async () => { try { S.rindex = flatKT(await app('School', 'Recipients')); S.rindex.forEach(x => addKnown(x.key, x.text)); } catch (e) { S.rindexP = null; } })(); return S.rindexP; }
/* Duplikate zusammenfassen, Kennungen wählbar; Gruppen als Empfänger */
Object.assign(S, { groups: new Map(), itemOf: new Map() });
const KT = { TEACHER: 'Lehrkraft', STUDENT: 'Schüler/in', PARENT: 'Elternteil' };
const kindLabel = k => { const m = /^([A-Z]):([^:=]+)/i.exec(k || ''); if (!m) return 'Gruppe / Rolle'; if (/^U$/i.test(m[1])) return 'Nutzer'; if (/^P$/i.test(m[1]) && !/GROUP|CLASS|ROLE|^S[CG]$/i.test(m[2])) return KT[m[2].toUpperCase()] || 'Person'; return 'Gruppe / Rolle'; };
const gkey = (id, name) => { const i = String(id).toLowerCase(); const all = S.rindex.concat([...S.known].map(([key, text]) => ({ key, text }))); let h = all.find(x => !/^u:user:/i.test(x.key) && x.key.toLowerCase().includes(i)); if (!h) { const nk = nameKey(name); h = S.rindex.find(x => !/^(u|p):/i.test(x.key) && nameKey(x.text) === nk); } return h ? h.key : null; };
const groupItems = () => [...S.groups.values()].filter(g => g.kind !== 'Fach').map(g => { const key = g.kind === 'Gruppe' ? `SG:STUDENT:${g.id}` : gkey(g.id, g.name); return key ? { key, text: g.name, information: g.kind } : { key: `GROUP?:${g.id}`, text: g.name, information: g.kind, unresolved: true, gid: g.id }; });
function learnStudent(d) {
  if (!d?.id) return; const link = (a, b) => { const ra = canon(a), rb = canon(b); if (ra !== rb) S.alias.set(rb, ra); }, sk = `P:STUDENT:${d.id}`; addKnown(sk, d.displayName);
  if (d.userId) { const uk = `U:USER:${d.userId}`; addKnown(uk, d.userDisplayName || d.displayName); link(sk, uk); S.pmap.set(canon(sk), d.userId); }
  ['parents', 'partners', 'studentClassInfo', 'studentGroupInfo', 'subjectInfo'].forEach(k => { const info = d[k], ents = Array.isArray(info) ? [{ persons: info }] : info ? [info, ...(info.details || [])] : [];
    ents.forEach(e => { if (e?.id && e.displayName && /^(studentClassInfo|studentGroupInfo)$/.test(k)) S.groups.set(String(e.id).toLowerCase(), { id: e.id, name: e.displayName, kind: k === 'studentClassInfo' ? 'Klasse' : k === 'studentGroupInfo' ? 'Gruppe' : 'Fach' });
      (e?.persons || []).forEach(p => { if (!p?.id) return; const pk = `P:${p.type}:${p.id}`; addKnown(pk, p.displayName); if (p.userId) { const uk = `U:USER:${p.userId}`; addKnown(uk, p.userDisplayName || p.displayName); link(pk, uk); S.pmap.set(canon(pk), p.userId); } }); }); });
}
function dedupe(list) {
  const byKey = new Map(), byName = new Map(), out = [], alt = x => ({ key: x.key, text: x.text, information: x.information, source: x.source }), addAlt = (o, x) => { if (!o.alts.some(a => a.key.toLowerCase() === x.key.toLowerCase())) o.alts.push(alt(x)); };
  for (const x of list) { if (!x?.key) continue; const k = canon(x.key);
    if (byKey.has(k)) { const o = byKey.get(k); addAlt(o, x); if (!o.text && x.text) o.text = x.text; if (!o.information && x.information) o.information = x.information; if (x.text && nameKey(x.text) !== nameKey(o.text)) (o.aka ||= new Set()).add(x.text); continue; }
    const nk = nameKey(x.text), kind = /^u:user:/i.test(x.key) ? 'u' : /^p:/i.test(x.key) ? 'p' : 'o';
    if (nk && kind !== 'o') { const o = byName.get(nk); if (o && o.kind !== kind) { addAlt(o.item, x); byKey.set(k, o.item); if (!o.item.information && x.information) o.item.information = x.information; continue; } if (!o) { const item = { ...x, alts: [alt(x)] }; byName.set(nk, { kind, item }); byKey.set(k, item); out.push(item); continue; } }
    const item = { ...x, alts: [alt(x)] }; byKey.set(k, item); out.push(item); }
  S.itemOf = new Map(); out.forEach(it => it.alts.forEach(a => S.itemOf.set(canon(a.key), it))); return out;
}
const rsel = () => S.rcp.map((v, i) => { const r = rec(v); return `<span class="pc"><span class="pn" data-a="pfkey" data-k="${esc(r.key)}" data-n="${esc(r.text || '')}" style="cursor:pointer"><span>${esc(r.text || S.known.get(r.key) || r.key)}</span><small>${esc(kindLabel(r.key))}${S.debug ? ` · <span class="dbgid">${esc(r.key)}</span>` : ''}</small></span><button class="ib" style="width:28px;height:28px;flex:none" data-a="rm" data-v="${i}" aria-label="Entfernen">${ic('close')}</button></span>`; }).join('') || '<span style="color:var(--on-surface-variant)">Noch niemand ausgewählt.</span>';
function showRes(arr) {
  const have = new Set(S.rcp.map(v => canon(rec(v).key))), ico = k => /^(U|P):/i.test(k) ? 'person' : 'groups';
  const f = arr.filter(x => !x.alts.some(a => have.has(canon(a.key))) && !(x.unresolved && S.rcp.some(v => rec(v).key.toLowerCase().includes(String(x.gid).toLowerCase())))).sort((a, b) => String(a.text || a.key).localeCompare(String(b.text || b.key), 'de')).slice(0, 40);
  const info = x => [x.information, x.alts.length > 1 ? 'mehrere Kennungen – bitte wählen' : kindLabel(x.key), x.aka?.size ? '≙ ' + [...x.aka].join(', ') : ''].filter(Boolean).join(' · ');
  $('#rres').innerHTML = f.map(x => {
    if (x.unresolved) return `<div class="li dis"><span class="ic">${ic('groups')}</span><span class="tx"><div class="h">${esc(x.text)}</div><div class="s wrap">${esc(x.information)} · Empfänger-Key nicht gefunden – nicht auswählbar</div>${S.debug ? `<div class="s wrap dbgid">id ${esc(x.gid)}</div><div class="gadd"><div class="tf"><input placeholder=" " autocomplete="off" autocapitalize="off" spellcheck="false"><label>Key-Präfix, z. B. SG:STUDENT (ID wird ergänzt)</label></div><button type="button" class="btn t" style="height:48px;padding:0 16px" data-a="gadd" data-gid="${esc(x.gid)}" data-n="${esc(x.text)}">Hinzufügen</button></div>` : ''}</span></div>`;
    if (x.alts.length > 1) return `<div class="li multi"><span class="ic">${ic(ico(x.key))}</span><span class="tx"><div class="h">${esc(x.text || x.key)}</div><div class="s wrap">${esc(info(x))}</div><div class="vopts">${[...x.alts].sort((a, b) => /^u:/i.test(b.key) - /^u:/i.test(a.key)).map(a => `<button type="button" class="vb" data-a="add" data-v="${esc(a.key + '=' + (a.text || x.text || ''))}" title="${esc(a.key)}">${esc(kindLabel(a.key))}${S.debug ? `<small>${esc(a.key)}</small>` : ''}</button>`).join('')}</div></span></div>`;
    return `<button type="button" class="li" data-a="add" data-v="${esc(x.key + '=' + (x.text || ''))}"><span class="ic">${ic(ico(x.key))}</span><span class="tx"><div class="h">${esc(x.text || x.key)}</div><div class="s">${esc(info(x))}</div>${S.debug ? `<div class="s wrap dbgid">${esc(x.key)}${x.source ? ' · ' + esc(x.source) : ''}</div>` : ''}</span></button>`; }).join('') || '<div class="empty">Keine Treffer.</div>';
}
/* Profilseiten, Zoom, Profil-Links */
Object.assign(S, { pf: null, pfd: null, link: null, pmap: new Map(), pfStack: [] });
const uo = (id, name) => esc(JSON.stringify({ kind: 'user', userId: id, name }));
const avx = (id, nm, sz, icon) => S.av ? avatar(id, nm, sz, icon) : `<span class="av" style="--s:${sz}px">${icon ? ic(icon) : esc(ini(nm))}</span>`;
const fromKey = (key, name) => { const m = /^([A-Z]+):([^:]+):(.+)$/i.exec(String(key)); if (!m) return { kind: 'recipient', key, name }; const [, a, ty, id] = m;
  if (/^U$/i.test(a)) return { kind: 'user', userId: id, name }; if (/^P$/i.test(a)) { const uid = S.pmap.get(canon(key)); return /^STUDENT$/i.test(ty) ? { kind: 'student', id, userId: uid, name } : { kind: 'person', id, type: ty, userId: uid, name }; }
  if (/^S[GC]$/i.test(a)) return { kind: 'group', id, name, scope: a.toUpperCase(), gkind: a.toUpperCase() === 'SG' ? 'Gruppe' : 'Klasse' }; return { kind: 'recipient', key, name }; };
function pfLink(uid, name) { const q = new URLSearchParams({ u: uid, n: name || '' }); if (S.base !== 'https://meineschule.digital') q.set('b', S.base); if (S.school) q.set('sc', S.school); const sc = (S.profile?.schools || S.profile?.Schools || []).find(s => (s.tag || s.Tag) === S.school); if (sc) q.set('sn', sc.name || sc.Name); return `${location.href.split('#')[0]}#/profil?${q}`; }
const myLink = () => meUid() ? pfLink(meUid(), S.profile?.displayName || S.profile?.DisplayName || '') : '';
function parseLink() { if (!location.hash.startsWith('#/profil')) return null; const q = new URLSearchParams(location.hash.split('?')[1] || ''), u = q.get('u'); if (!u || !/^[0-9a-f-]{36}$/i.test(u)) return null; let b = q.get('b') || ''; try { b = /^https?:$/.test(new URL(b).protocol) ? b.replace(/\/$/, '') : ''; } catch (e) { b = ''; } return { userId: u, name: (q.get('n') || '').slice(0, 120), base: b, school: q.get('sc') || '', schoolName: (q.get('sn') || '').slice(0, 120) }; }
addEventListener('hashchange', () => { const l = parseLink(); if (!l) return; if (S.token) { S.link = null; openPerson({ kind: 'user', userId: l.userId, name: l.name, school: l.schoolName, srv: l.base }); } else { S.link = l; if (l.base) S.base = l.base; S.route = 'person'; S.pf = { kind: 'user', userId: l.userId, name: l.name, school: l.schoolName, srv: l.base }; S.pfd = {}; S.drawn = null; draw(); } });
const linkCard = () => { const l = myLink(); return l ? `<div class="card" style="background:var(--surface-container)"><h3>Mein Profil-Link</h3><p>Wer den Link öffnet, sieht dein Profil (Name, Nutzer-ID) und kann sich anmelden, um dir einen Chat zu schreiben. Im Link stehen dein Name und deine Nutzer-ID.</p><div class="tf" style="margin-top:12px"><input id="mylink" readonly value="${esc(l)}" placeholder=" " onfocus="this.select()"><label>Link</label></div><div class="grp" style="margin-top:12px"><button class="btn f" style="height:48px" data-a="copylink">Kopieren</button><button class="btn t" style="height:48px" data-a="sharelink">Teilen</button></div></div>` : ''; };
function openPerson(o) { if (S.route === 'person') S.pfStack.push({ pf: S.pf, d: S.pfd }); else S.pfStack = []; S.pf = o; S.pfd = {}; if (S.route === 'person') { S.anim = ''; draw(); } else nav('person', 'right'); if (S.token) loadPf(o); }
async function loadPf(o) {
  const d = S.pfd = {}, up = () => { if (S.pf === o && S.route === 'person') draw(); }, tryP = async (k, f) => { try { d[k] = await f(); } catch (e) { d[k + 'Err'] = e.message; } up(); };
  if (o.kind === 'student' && o.id) await tryP('student', () => app('School', `Student/${encodeURIComponent(o.id)}`));
  if (d.student) { o.userId ||= d.student.userId; o.name ||= d.student.displayName; learnStudent(d.student); }
  if (o.userId) await Promise.all([tryP('user', async () => ((await http(`${S.base}/Api/v1.0/App/App/Users`, { method: 'POST', body: [o.userId] })) || [])[0]), tryP('uinfo', () => app('School', `UserInfo/${o.userId}`))]);
  if (o.kind === 'group') await tryP('members', () => app('School', `Students/${o.scope || 'SG'}/${encodeURIComponent(o.id)}`));
  d._done = true; up();
}
function personV() {
  const o = S.pf || {}, d = S.pfd || {}, pub = !S.token, st = d.student, uid = o.userId || st?.userId, nm = o.name || d.user?.displayname || st?.displayName || 'Unbekannt';
  const kindL = o.kind === 'group' ? o.gkind || 'Gruppe' : o.kind === 'student' ? 'Schüler/in' : o.kind === 'person' ? KT[String(o.type).toUpperCase()] || 'Person' : o.kind === 'recipient' ? 'Empfänger' : 'Nutzer';
  const key = o.kind === 'group' ? (o.scope === 'SG' || o.gkind === 'Gruppe' ? `SG:STUDENT:${o.id}` : '') : o.kind === 'student' ? `P:STUDENT:${o.id}` : o.kind === 'person' ? (uid ? `U:USER:${uid}` : `P:${o.type}:${o.id}`) : o.kind === 'recipient' ? o.key : uid ? `U:USER:${uid}` : '';
  const kvr = (k, v, copy) => v ? `<div class="kv"><span>${k}</span><b>${esc(v)}</b>${copy ? `<button class="ib" style="width:32px;height:32px;margin:-6px 0;flex:none" data-a="copytxt" data-t="${esc(v)}" aria-label="Kopieren">${ic('content_copy')}</button>` : ''}</div>` : '';
  const row = (icon, avId, nm2, sub, obj) => `<div class="li" data-a="pf" data-o="${esc(JSON.stringify(obj))}" style="cursor:pointer">${S.av && avId && !pub ? avatar(avId, nm2, 40, icon) : `<span class="ic">${ic(icon)}</span>`}<span class="tx"><div class="h">${esc(nm2)}</div><div class="s">${esc(sub || '')}</div></span>${ic('chevron_right')}</div>`;
  const secs = st ? [['Eltern', 'parents'], ['Weitere', 'partners'], ['Klasse', 'studentClassInfo'], ['Gruppen', 'studentGroupInfo'], ['Fachlehrer', 'subjectInfo']].map(([ti, k]) => { const info = st[k], ds = info?.details || [], list = Array.isArray(info) ? [{ persons: info }] : info ? (k === 'subjectInfo' ? [...ds, info] : [info, ...ds]) : [], seen = new Set();
    const rows = list.flatMap(e => (e.persons || []).filter(p => p && !seen.has(p.id) && seen.add(p.id)).map(p => row('person', p.userId, p.displayName, e.displayName || KT[String(p.type).toUpperCase()] || p.type, { kind: 'person', id: p.id, type: p.type, userId: p.userId, name: p.displayName }))); return rows.length ? `<div class="gh">${ti}</div><div class="list" style="flex:none">${rows.join('')}</div>` : ''; }).join('') : '';
  const props = (st?.studentProperties || []).map(x => kvr(esc(x.name || ''), String(x.value ?? x.mediaFileName ?? ''))).join('');
  const mem = d.members?.length ? `<div class="gh">Mitglieder (${d.members.length})</div><div class="list" style="flex:none">${d.members.map(s => row('person', '', s.displayName, s.studentClass, { kind: 'student', id: s.id, name: s.displayName })).join('')}</div>` : '';
  const rel = d.uinfo?.relations?.length ? `<div class="gh">Beziehungen</div><div class="pk" style="padding:0 4px">${d.uinfo.relations.map(r => `<span class="pc" style="padding-right:12px">${esc(r)}</span>`).join('')}</div>` : '';
  const school = o.school || (S.token ? S.info?.name || S.school : S.school);
  const hero = uid && !pub ? `<button class="avbtn" data-a="zoom" aria-label="Profilbild vergrößern">${avx(uid, nm, 112, '')}</button>` : avx('', nm, 112, o.kind === 'group' ? 'groups' : '');
  const chat = pub ? `<button class="btn f" style="flex:1" data-a="pflogin">${ic('login')}Anmelden, um zu schreiben</button>` : key ? `<button class="btn f" style="flex:1" data-a="chatWith" data-r="${esc(`${key}=${nm}`)}">${ic('chat')}Chat starten</button>` : `<button class="btn f" style="flex:1" disabled>${ic('chat')}Chat starten</button>`;
  const lnk = uid ? `<button class="btn t" style="flex:1" data-a="copytxt" data-t="${esc(pfLink(uid, nm))}">${ic('link')}Link kopieren</button>` : '';
  return `<div class="main right" style="height:100dvh"><header class="bar">${pub ? '' : `<button class="ib" data-a="back" aria-label="Zurück">${ic('arrow_back')}</button>`}<h1>Profil</h1>${S.debug ? `<button class="ib" data-a="rawpf" aria-label="Rohdaten">${ic('data_object')}</button>` : ''}${pub ? `<button class="btn t" style="height:40px;margin-right:8px" data-a="pflogin">${ic('login')}Anmelden</button>` : ''}</header><div class="content"><div class="form">
<div class="card" style="align-items:center;text-align:center;gap:6px;background:var(--surface-container)">${hero}<h3 style="font-size:24px;line-height:32px;margin-top:8px">${esc(nm)}</h3><p>${esc(kindL)}${school ? ' · ' + esc(school) : ''}</p></div>
<div class="grp" style="flex-wrap:wrap;gap:8px">${chat}${lnk}</div>
${pub ? `<div class="card" style="background:var(--tertiary-container);color:var(--on-tertiary-container)"><p style="color:inherit">Du bist nicht angemeldet. Melde dich an, um das Profilbild zu sehen und einen Chat zu starten. Angezeigt werden nur die Angaben aus dem Link.</p></div>` : ''}
<div class="card" style="background:var(--surface-container)">${kvr('Name', nm)}${kvr('Art', kindL)}${kvr('Klasse', st?.studentClass)}${kvr('Profilbild', d.user ? (d.user.hasImage ? 'Vorhanden' : 'Kein eigenes Bild') : '')}${kvr('Schule', school)}${kvr('Nutzer-ID', uid, true)}${kvr('Schüler-ID', o.kind === 'student' ? o.id : '', true)}${kvr('Person-ID', o.kind === 'person' ? o.id : '', true)}${kvr('Gruppen-ID', o.kind === 'group' ? o.id : '', true)}${S.debug ? kvr('Empfänger-Key', key, true) : ''}${o.srv && S.token && o.srv !== S.base ? kvr('Server laut Link', o.srv) : ''}${props}</div>
${rel}${secs}${mem}${!pub && !d._done ? `<div class="empty" style="padding:16px">${lod(32)}</div>` : ''}</div></div></div>`;
}
const avBigCache = new Map();
const avBig = id => { if (!avBigCache.has(id)) avBigCache.set(id, (async () => { for (const w of [512, 256, 96]) { try { const b = await http(`${S.base}/Account/Image/${encodeURIComponent(id)}?w=${w}`, { blob: true }); if (/svg/i.test(b.type) || /<svg|<\?xml/i.test(await b.slice(0, 200).text())) return null; return URL.createObjectURL(b); } catch (e) { if (/^40[134]/.test(e.message)) return null; } } return null; })()); return avBigCache.get(id); };
function openZoom(url, name) {
  const dg = document.createElement('dialog'); dg.className = 'zoom'; dg.innerHTML = `<button class="ib zc" data-close aria-label="Schließen">${ic('close')}</button><div class="zs"><img src="${url}" alt="${esc(name)}" draggable="false"></div><div class="zn">${esc(name)} · Doppeltippen oder Zwei-Finger-Geste zum Zoomen</div>`;
  document.body.append(dg); const box = dg.querySelector('.zs'), img = box.querySelector('img'), P = new Map(); let sc = 1, tx = 0, ty = 0, d0 = 1, s0 = 1, lt = 0;
  const clamp = () => { const mx = Math.max(0, (img.clientWidth * sc - box.clientWidth) / 2), my = Math.max(0, (img.clientHeight * sc - box.clientHeight) / 2); tx = Math.min(mx, Math.max(-mx, tx)); ty = Math.min(my, Math.max(-my, ty)); if (sc === 1) tx = ty = 0; img.style.transform = `translate(${tx}px,${ty}px) scale(${sc})`; }, zoomTo = s => { sc = Math.min(8, Math.max(1, s)); clamp(); };
  box.onpointerdown = e => { box.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY, e.clientX, e.clientY]); if (P.size === 2) { const [a, b] = [...P.values()]; d0 = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; s0 = sc; } };
  box.onpointermove = e => { const o = P.get(e.pointerId); if (!o) return; P.set(e.pointerId, [e.clientX, e.clientY, o[2], o[3]]); if (P.size === 2) { const [a, b] = [...P.values()]; zoomTo(s0 * Math.hypot(a[0] - b[0], a[1] - b[1]) / d0); } else if (sc > 1) { tx += e.clientX - o[0]; ty += e.clientY - o[1]; clamp(); } };
  box.onpointerup = box.onpointercancel = e => { const o = P.get(e.pointerId); P.delete(e.pointerId); if (o && P.size === 0 && e.type === 'pointerup' && Math.hypot(e.clientX - o[2], e.clientY - o[3]) < 8) { const n = Date.now(); if (n - lt < 300) { zoomTo(sc > 1 ? 1 : 3); lt = 0; } else lt = n; } };
  box.onwheel = e => { e.preventDefault(); zoomTo(sc * (e.deltaY < 0 ? 1.2 : 1 / 1.2)); };
  dg.onclick = e => { if (e.target.closest('[data-close]')) dg.close(); }; dg.onclose = () => dg.remove(); dg.showModal();
}
/* PWA: Installation, Offline-Betrieb, Updates */
const BUILD = '__BUILD__';
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
function showUpdate() { if ($('#upd')) return; const d = document.createElement('div'); d.id = 'upd'; d.className = 'upd'; d.innerHTML = `<span>Neue Version verfügbar</span><button class="btn x" style="height:40px" data-a="reload">Neu laden</button>`; document.body.append(d); }
const appCard = () => { const hasSw = 'serviceWorker' in navigator && location.protocol.startsWith('http'); return `<div class="card" style="background:var(--surface-container)"><h3>App</h3><p>${standalone() ? 'Der MSD Client läuft als installierte App.' : S.ip ? 'Installiere den MSD Client als App: Er startet ohne Browserleiste und lädt auch ohne Internet.' : isIOS() ? 'Zum Installieren: Teilen-Symbol in Safari → „Zum Home-Bildschirm“.' : hasSw ? 'Zum Installieren das Browser-Menü nutzen („App installieren“ oder „Zum Startbildschirm hinzufügen“).' : 'Installation und Offline-Betrieb brauchen eine gehostete Version (https).'}</p><p style="font-size:12px">Version ${esc(BUILD.slice(0, 8))}</p><div class="grp" style="margin-top:12px;flex-wrap:wrap;gap:8px">${S.ip && !standalone() ? `<button class="btn f" style="height:48px" data-a="install">${ic('install_mobile')}Installieren</button>` : ''}${hasSw ? `<button class="btn t" style="height:48px" data-a="checkupd">${ic('refresh')}Nach Updates suchen</button>` : ''}</div></div>`; };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); S.ip = e; if (S.route === 'profil') draw(); });
addEventListener('appinstalled', () => { S.ip = null; toast('App installiert.'); if (S.route === 'profil') draw(); });
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  navigator.serviceWorker.addEventListener('message', e => { if (e.data?.type === 'VERSION' && e.data.v !== BUILD) showUpdate(); if (e.data?.type === 'OPEN') { try { location.hash = new URL(e.data.url).hash; } catch (x) { } } });
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(reg => { const up = () => reg.update().catch(() => { }); setInterval(up, 3600e3); document.addEventListener('visibilitychange', () => { if (!document.hidden) up(); }); navigator.serviceWorker.ready.then(r => r.active?.postMessage({ type: 'GETV' })); }).catch(() => { });
}
/* PWA: verschlüsselte Anmeldung, Benachrichtigungen, Teilen, Deep-Links */
Object.assign(S, { cred: null, credStored: false, tmpCred: null, remember: standalone(), deep: null, sh: null, shq: '', unread: null, prefUser: '', nt: Object.assign({ chat: false, cal: false, lead: 60 }, (() => { try { return JSON.parse(localStorage.getItem('msd-nt') || '{}'); } catch (e) { return {}; } })()) });
const idb = (() => { let p; const open = () => p ||= new Promise((res, rej) => { const r = indexedDB.open('msd', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  return { get: async k => { const d = await open(); return new Promise((res, rej) => { const q = d.transaction('kv').objectStore('kv').get(k); q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); }); },
    set: async (k, v) => { const d = await open(); return new Promise((res, rej) => { const q = d.transaction('kv', 'readwrite'); q.objectStore('kv').put(v, k); q.oncomplete = () => res(); q.onerror = () => rej(q.error); }); },
    del: async k => { const d = await open(); return new Promise((res, rej) => { const q = d.transaction('kv', 'readwrite'); q.objectStore('kv').delete(k); q.oncomplete = () => res(); q.onerror = () => rej(q.error); }); } }; })();
/* Zugangsdaten: AES-GCM, Schlüssel nicht exportierbar (nur in IndexedDB), kein Klartext auf dem Gerät */
async function saveCred(c) { const k = (await idb.get('ck')) || await (async () => { const n = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); await idb.set('ck', n); return n; })(), iv = crypto.getRandomValues(new Uint8Array(12)), ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, k, new TextEncoder().encode(JSON.stringify(c))); await idb.set('cred', { iv, ct }); try { navigator.storage?.persist?.(); } catch (e) { } }
async function loadCred() { try { const k = await idb.get('ck'), d = await idb.get('cred'); if (!k || !d) return null; return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: d.iv }, k, d.ct))); } catch (e) { return null; } }
async function clearCred() { try { await idb.del('cred'); await idb.del('ck'); } catch (e) { } }
async function authenticate(base, u, pw, tfa) {
  const r = await http(`${base}/Api/v1.0/Token/CreateToken`, { method: 'POST', body: { userName: u, password: pw, twoFactorCode: tfa || null, appId: appId() }, _retry: 1 }), token = r?.token || r?.Token; if (!token) throw new Error('Kein Zugriffstoken erhalten.');
  const prev = S.token; S.token = token; try { return { token, profile: await http(`${base}/Api/v1.0/App/App/Profile`, { _retry: 1 }) }; } catch (e) { S.token = prev; throw e; }
}
async function autoLogin(c) { S.base = c.base; const a = await authenticate(c.base, c.user, c.pass, ''); const L = a.profile?.schools || a.profile?.Schools || []; Object.assign(S, { token: a.token, profile: a.profile, cred: c, school: c.school || L[0]?.tag || L[0]?.Tag || '' }); await connect(true); }
async function tryReauth(o, url) { if (o._retry || !S.token || /CreateToken/i.test(url)) return false; return !!(await reauth()); }
function reauth() {
  if (S.rePromise) return S.rePromise;
  return S.rePromise = (async () => {
    if (Date.now() - (S.probeOk || 0) < 10000) return null;
    try { await http(`${S.base}/Api/v1.0/App/App/Profile`, { _retry: 1 }); S.probeOk = Date.now(); return null; } catch (e) { if (!/^401/.test(e.message)) return null; }
    const c = S.cred || (S.cred = await loadCred()); if (!c) { expired(); return null; }
    try { const a = await authenticate(c.base, c.user, c.pass, ''); S.token = a.token; sessionStorage.setItem(KEY, JSON.stringify({ base: S.base, school: S.school, token: S.token })); return a.token; }
    catch (e) { if (/^(400|401|403)/.test(e.message)) { await clearCred(); S.credStored = false; S.cred = null; } if (!/Internet|blockiert/.test(e.message)) expired(c); return null; }
  })().finally(() => { S.rePromise = null; });
}
function expired(c) { if (!S.token || S.expiring) return; S.expiring = 1; S.token = ''; sessionStorage.removeItem(KEY); clearInterval(timer); clearInterval(ntT); S.prefUser = c?.user || ''; S.err = 'Sitzung abgelaufen – bitte neu anmelden.'; S.route = 'login'; S.hist = []; S.drawn = null; draw(); S.expiring = 0; }
const credCard = () => `<div class="card" style="background:var(--surface-container)"><h3>Gespeicherte Anmeldung</h3><p>${S.credStored ? 'Benutzername und Passwort sind verschlüsselt auf diesem Gerät gespeichert. Die App meldet sich damit selbst an, auch wenn die Sitzung abläuft. Der Schlüssel ist nicht auslesbar, schützt aber nicht vor Schadcode auf dieser Seite oder einem entsperrten Gerät.' : 'Nicht gespeichert. Zum Speichern beim Anmelden „Angemeldet bleiben“ aktivieren.'}</p><div class="grp" style="margin-top:12px;flex-wrap:wrap;gap:8px">${S.credStored ? `<button class="btn o" style="height:48px" data-a="credclear">Gespeicherte Anmeldung löschen</button>` : S.cred ? `<button class="btn t" style="height:48px" data-a="credsave">Jetzt speichern</button>` : ''}</div></div>`;
/* Benachrichtigungen */
const ntOn = () => 'Notification' in window && Notification.permission === 'granted';
async function notify(title, body, url, tag) { try { const reg = await navigator.serviceWorker?.getRegistration(); if (reg && ntOn()) return await reg.showNotification(title, { body, icon: 'icon-192.png', badge: 'icon-192.png', tag, renotify: true, data: { url } }); } catch (e) { } try { new Notification(title, { body, icon: 'icon-192.png', tag }); } catch (e) { } }
async function ntSave() { try { localStorage.setItem('msd-nt', JSON.stringify(S.nt)); } catch (e) { } try { await idb.set('cfg', { nt: S.nt, base: S.base, school: S.school, appId: appId() }); } catch (e) { }
  try { const reg = await navigator.serviceWorker?.ready; if (reg?.periodicSync) { if (S.nt.chat || S.nt.cal) await reg.periodicSync.register('msd-check', { minInterval: 15 * 60 * 1000 }); else await reg.periodicSync.unregister('msd-check'); } } catch (e) { } }
async function ntToggle(e, k) { const el = e.target.closest('.sw'), key = k === 'ntChat' ? 'chat' : 'cal', on = !S.nt[key];
  if (on) { if (!('Notification' in window)) return toast('Benachrichtigungen werden hier nicht unterstützt.', 1); if (Notification.permission === 'default') await Notification.requestPermission(); if (!ntOn()) return toast('Benachrichtigungen sind nicht erlaubt (Browser-Einstellungen prüfen).', 1); }
  S.nt[key] = on; el.classList.toggle('on', on); await ntSave(); S.unread = null; ntStart(); }
document.addEventListener('change', e => { if (e.target.id === 'ntLead') { S.nt.lead = +e.target.value; S.calAt = 0; ntSave(); } });
let ntT; function ntStart() { clearInterval(ntT); if (!S.token || !(S.nt.chat || S.nt.cal)) return; ntCheck(); ntT = setInterval(ntCheck, 30000); }
async function ntCheck() { if (!S.token) return; try { if (S.nt.chat) await ntChats(); if (S.nt.cal) await ntCal(); } catch (e) { } }
async function ntChats() { const list = await idx(), prev = S.unread; S.unread = Object.fromEntries(list.map(c => [c.id, c.unReadCount || 0]));
  const seen = (await idb.get('seen')) || {}; seen.unread = S.unread; await idb.set('seen', seen); if (!prev) return;
  for (const c of list) { const n = c.unReadCount || 0; if (n <= (prev[c.id] || 0) || c.isSilent) continue; if (S.route === 'chats' && S.chat?.id === c.id && !document.hidden) continue;
    if (document.hidden && ntOn()) notify(title(c), c.contentTeaser || 'Neue Nachricht', `./#/chat/${c.id}`, 'chat-' + c.id); else toast(`Neue Nachricht in „${title(c)}“`); } }
async function ntCal() { const now = Date.now(); if (!S.calAt || now - S.calAt > 600000) { S.calEv = await app('Calendar', 'Index') || []; S.calAt = now; }
  const lead = S.nt.lead * 60000, seen = (await idb.get('seen')) || {}; seen.cal ||= {}; let ch = false;
  for (const ev of S.calEv || []) { const t = new Date(ev.from || ev.created).getTime(); if (!t || t < now - 300000 || t - lead > now) continue; const k = ev.id + '@' + ev.from; if (seen.cal[k]) continue; seen.cal[k] = now; ch = true;
    const when = new Date(t).toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }), body = [when + ' Uhr', ev.location, ev.category?.name].filter(Boolean).join(' · ');
    if (document.hidden && ntOn()) notify(ev.name, body, './#/kalender', 'cal-' + ev.id); else toast(`Termin: ${ev.name} – ${when} Uhr`); }
  if (ch) { for (const k of Object.keys(seen.cal)) if (now - seen.cal[k] > 7 * 864e5) delete seen.cal[k]; await idb.set('seen', seen); } }
const ntCard = () => { const perm = 'Notification' in window ? Notification.permission : 'unsupported', pm = { granted: 'erlaubt', denied: 'blockiert (in den Browser-Einstellungen änderbar)', default: 'noch nicht erlaubt', unsupported: 'nicht unterstützt' }[perm];
  return `<div class="card" style="background:var(--surface-container)"><h3>Benachrichtigungen</h3><p>Status: ${pm}. Meldungen erscheinen, solange die App offen ist oder im Hintergrund läuft. Chrome und Edge prüfen zusätzlich gelegentlich im Hintergrund, wenn „Angemeldet bleiben“ aktiv ist. Sofort-Meldungen bei komplett geschlossener App sind ohne Push-Server der Schule nicht möglich.</p>${sw('ntChat', 'Neue Chat-Nachrichten', S.nt.chat)}${sw('ntCal', 'Kalender-Erinnerungen', S.nt.cal)}<div class="tf" style="margin-top:8px"><select id="ntLead">${[[15, '15 Minuten vorher'], [60, '1 Stunde vorher'], [180, '3 Stunden vorher'], [1440, '1 Tag vorher']].map(([v, l]) => `<option value="${v}" ${S.nt.lead === v ? 'selected' : ''}>${l}</option>`).join('')}</select><label>Termin-Erinnerung</label><span class="ms" style="left:auto;right:12px;pointer-events:none">arrow_drop_down</span></div><div class="grp" style="margin-top:12px"><button class="btn t" style="height:48px" data-a="nttest">Test senden</button></div></div>`; };
/* Deep-Links (App-Shortcuts, Benachrichtigungen) */
function parseDeep() { const h = location.hash; let m; if (h === '#/share') return { share: 1 }; if ((m = /^#\/chat\/([0-9a-f-]{36})$/i.exec(h))) return { chat: m[1] }; if ((m = /^#\/(chats|home|personen|medien|kalender|infopoint|stundenplan|fundsachen|neuerchat)$/.exec(h))) return { sec: m[1] }; return null; }
async function applyDeep(d) {
  if (location.hash.startsWith('#/')) history.replaceState(history.state, '', location.href.split('#')[0]);
  if (d.share) { S.sh = { loading: true }; S.hist = []; S.route = 'chats'; nav('share', 'up'); loadShare(); return; }
  if (d.chat) { S.hist = []; S.route = 'chats'; S.anim = 'fade'; await openSec('chats'); const i = S.list.findIndex(c => c.id === d.chat); if (i >= 0) { S.sel = i; mobPush('chats'); await openChat(S.list[i]); } return; }
  if (d.sec === 'neuerchat') { S.route = 'chats'; S.hist = []; ACT.newchat(); return; }
  if (d.sec) { S.hist = []; nav(d.sec); }
}
addEventListener('hashchange', () => { const d = parseDeep(); if (!d) return; if (S.token) applyDeep(d); else S.deep = d; });
/* Teilen-Ziel (Web Share Target): Texte, Bilder, PDFs */
const fsize = n => n > 1e6 ? (n / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1e3)) + ' KB';
async function loadShare() {
  try { const c = await caches.open('msd-share'), base = new URL('./', document.baseURI).href, mr = await c.match(base + 'share/meta'), meta = mr ? await mr.json() : { files: [] }, files = [];
    for (const f of meta.files || []) { const r = await c.match(base + 'share/file-' + f.i); if (!r) continue; const b = await r.blob(), file = new File([b], f.name || 'Datei', { type: f.type || b.type }); file._url = /^image\//.test(file.type) ? URL.createObjectURL(file) : ''; files.push(file); }
    S.sh = { meta, files, sel: new Set(), cap: [meta.title, meta.text, meta.url].filter(Boolean).join('\n') }; } catch (e) { S.sh = { meta: { files: [] }, files: [], sel: new Set(), cap: '' }; }
  try { S.list = await idx(); } catch (e) { S.list = []; }
  if (S.route === 'share') draw();
}
async function clearShare() { try { const c = await caches.open('msd-share'); for (const k of await c.keys()) await c.delete(k); } catch (e) { } S.sh?.files?.forEach(f => f._url && URL.revokeObjectURL(f._url)); }
async function shareSend(id) {
  const text = (S.sh.cap || '').trim(), files = S.sh.files; let first = true;
  if (!files.length) { if (text) await app('Messenger', `Chat/${id}/Create`, { method: 'POST', body: { content: text } }); return; }
  for (const f of files) { const tempId = [...crypto.getRandomValues(new Uint8Array(40))].map(b => 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'[b % 36]).join(''), fd = new FormData(); fd.append('file', f, f.name); await app('Messenger', `Chat/${id}/Upload/${tempId}`, { method: 'POST', body: fd }); await app('Messenger', `Chat/${id}/Create`, { method: 'POST', body: { content: first ? text : '', tempId } }); first = false; }
}
/* Teilen wie bei WhatsApp: Chats auswählen, Nachricht ergänzen, unten rechts senden */
const shCan = () => !!S.sh && S.sh.sel.size > 0 && (S.sh.files.length > 0 || (S.sh.cap || '').trim().length > 0);
const shNames = () => [...S.sh.sel].map(id => { const c = (S.list || []).find(x => x.id === id); return c ? title(c) : ''; }).filter(Boolean).join(', ');
function shUpdate() { const s = $('#shsel'), g = $('#shgo'); if (s && S.sh) s.textContent = S.sh.sel.size ? shNames() : 'Chats auswählen'; if (g) g.toggleAttribute('disabled', !shCan() || !!S.sh?.busy); }
const shList = () => { const q = (S.shq || '').toLowerCase(), sel = S.sh?.sel || new Set(); return `<button class="li" data-a="shnew"><span class="ic">${ic('add')}</span><span class="tx"><div class="h">Neuer Chat …</div></span></button>` + (S.list || []).filter(c => !q || `${title(c)} ${c.contentTeaser || ''}`.toLowerCase().includes(q)).map(c => `<button class="li ${sel.has(c.id) ? 'on' : ''}" data-a="shtog" data-id="${esc(c.id)}"><span class="ic">${ic(c.isPinned ? 'push_pin' : 'forum')}</span><span class="tx"><div class="h">${esc(title(c))}</div><div class="s">${esc(c.contentTeaser || '')}</div></span>${ic(sel.has(c.id) ? 'check_circle' : 'radio_button_unchecked')}</button>`).join(''); };
function shareV() {
  const sh = S.sh, head = `<header class="bar"><button class="ib" data-a="shcancel" aria-label="Abbrechen">${ic('close')}</button><h1>Senden an …</h1></header>`;
  if (!sh || sh.loading) return `<div class="main up" style="height:100dvh">${head}<div class="content">${loadingH()}</div></div>`;
  const prev = sh.files.length ? `<div class="shprev">${sh.files.map(f => f._url ? `<img src="${f._url}" alt="${esc(f.name)}">` : `<div class="shf"><span class="ms">${/pdf/i.test(f.type) ? 'picture_as_pdf' : 'description'}</span><span>${esc(f.name)}</span><small>${fsize(f.size)}</small></div>`).join('')}</div>` : '';
  return `<div class="main up" style="height:100dvh">${head}<div class="content">${prev}<div class="search"><span class="ms">search</span><input id="shq" placeholder="Chat suchen …" value="${esc(S.shq || '')}" autocomplete="off"></div><div class="list" id="shl" style="flex:none">${shList()}</div></div>
<div class="shbar"><div class="shsel" id="shsel">${sh.sel.size ? esc(shNames()) : 'Chats auswählen'}</div><div class="shrow"><div class="tf f"><textarea id="shcap" placeholder=" " rows="1">${esc(sh.cap || '')}</textarea><label>Nachricht hinzufügen …</label></div><button class="ib f shfab" id="shgo" data-a="shgo" aria-label="Senden" ${shCan() ? '' : 'disabled'}>${ic('send')}</button></div></div></div>`;
}
document.addEventListener('input', e => { if (e.target.id === 'shq') { S.shq = e.target.value; const l = $('#shl'); if (l) l.innerHTML = shList(); } else if (e.target.id === 'shcap' && S.sh) { S.sh.cap = e.target.value; shUpdate(); } });
/* Zurück-Taste/-Geste: erst in der App zurück, am Ende zweimal drücken zum Schließen */
function backAction() {
  const dg = [...document.querySelectorAll('dialog[open]')].pop(); if (dg) { dg.close(); return true; }
  if (S.route === 'login' || (S.route === 'person' && !S.token)) return false;
  if (S.route === 'share') { ACT.shcancel(); return true; }
  if (S.route === 'person' || S.route === 'profil' || S.route === 'newchat') { goBack(); return true; }
  if (mob() && detOpen()) { closeDetailNow(); return true; }
  if (S.route !== 'chats' && SECS.some(s => s[0] === S.route)) { S.hist = []; nav('chats'); return true; }
  return false;
}
addEventListener('popstate', e => { if (S.exiting || e.state?.msd === 1) return; if (backAction()) { history.pushState({ msd: 1 }, ''); return; }
  const n = Date.now(); if (S.lastBack && n - S.lastBack < 2000) { S.exiting = true; history.back(); return; } S.lastBack = n; toast('Nochmal zurück, um die App zu schließen'); history.pushState({ msd: 1 }, ''); });
/* System-Leiste (Manifest-Farbe) an das gewählte Theme anpassen – wirkt über den Service Worker */
function mfSync() { requestAnimationFrame(() => { const cs = getComputedStyle(document.documentElement), g = n => cs.getPropertyValue(n).trim(), theme = g('--surface-container'), bg = g('--surface'); if (/^#[0-9a-f]{6}$/i.test(theme)) idb.set('mf', { theme, bg }).catch(() => { }); }); }
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => mfSync());
/* Stundenplan: liegt nur im Web-Portal (Cookie-Anmeldung) – Abruf über Portal-Proxy oder direkt (falls das Portal es erlaubt). Struktur laut Spec bestätigt. */
const lsGet = (k, d) => { try { return localStorage.getItem(k) ?? d; } catch (e) { return d; } }, lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
try { localStorage.removeItem('msd-tttimes'); } catch (e) { }
Object.assign(S, { ttProxy: lsGet('msd-ttproxy', ''), ttCache: new Map(), ttSid: '', ttSel: '', ttOpts: null, ttStrat: {}, ttWeek: null, ttView: '', ttDay: '', ttData: null, ttInfos: {}, ttTimes: [], ttRepl: [], ttRaw: null, ttState: 'idle', ttErr: null, ttFail: null, ttNowKey: '', ttOldProxy: false, ttMine: true, ttQ: '' });
const pad2 = n => String(n).padStart(2, '0'), iso = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`, addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; }, monday = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
const fmtD = d => `${pad2(d.getDate())}.${pad2(d.getMonth() + 1)}.`, WD = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'], WDL = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'], dOf = k => new Date(String(k).slice(0, 10) + 'T00:00:00'), dmy = k => k ? `${fmtD(dOf(k))}${dOf(k).getFullYear()}` : '';
const isoWeek = d => { const x = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())), n = x.getUTCDay() || 7; x.setUTCDate(x.getUTCDate() + 4 - n); return Math.ceil(((x - Date.UTC(x.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7); };
const toMin = s => { const [h, m] = String(s).split(':').map(Number); return h * 60 + m; };
async function webOpen(path) { const t = await http(`${S.base}/Api/v1.0/App/App/OneTimeToken`, { method: 'POST', body: {} }), k = t?.token || t?.Token; if (!k) throw new Error('Kein Einmal-Token erhalten.'); open(`${S.base}/Account/Login?token=${encodeURIComponent(k)}&inapp=1&returnurl=${encodeURIComponent(`/${S.school}/${path}`)}`, '_blank', 'noopener'); }
/* --- Datenmodell (bestätigt): Eintrag st/ct/gt/tt/rm/txt/rix/cancelled; rix >= 0 → replacements[rix] --- */
const flat = v => v == null || v === false ? '' : Array.isArray(v) ? v.map(flat).filter(Boolean).join(', ') : typeof v === 'object' ? Object.values(v).map(flat).filter(Boolean).join(' ') : String(v);
const NEWK = ['newSubject', 'newTeachers', 'newRooms', 'newClassesOrGroups', 'newSubjectId', 'newRoomId', 'newTeacherIds', 'newStudentClassIds', 'newStudentGroupIds'], hasNew = r => NEWK.some(k => { const v = r[k]; return Array.isArray(v) ? v.length : !!v; }), isMove = r => !!(r.newDate || r.newLessonIndex);
const ttTimesOf = j => (j?.startTimes || []).map((s, i, a) => { const m = /^(\d{1,2}):(\d{2})/.exec(String(s)); if (!m) return null; const st = +m[1] * 60 + +m[2], nx = /^(\d{1,2}):(\d{2})/.exec(String(a[i + 1] || '')); let en = st + 45; if (nx) en = Math.min(en, +nx[1] * 60 + +nx[2]); const f = v => `${pad2(Math.floor(v / 60))}:${pad2(v % 60)}`; return { a: f(st), b: f(en) }; });
const ttInfosOf = j => { const o = {}; (j?.infos || []).forEach(x => { if (x?.isActive === false) return; const t = flat(x?.informationPublic); if (t) (o[String(x.date).slice(0, 10)] ||= []).push(t); }); return o; };
/* --- Ansichten (Auswahlliste des Portals) --- */
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', uuml: 'ü', ouml: 'ö', auml: 'ä', Uuml: 'Ü', Ouml: 'Ö', Auml: 'Ä', szlig: 'ß' };
const decEnt = s => String(s).replace(/<[^>]+>/g, '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)) : ENT[e] ?? ENT[e.toLowerCase()] ?? m).trim();
function ttParseOpts(html) {
  const out = [], re = /<optgroup[^>]*label="([^"]*)"[^>]*>([\s\S]*?)<\/optgroup>|<option([^>]*)>([\s\S]*?)<\/option>/gi, opt = (at, tx, g) => ({ value: decEnt((/value="([^"]*)"/i.exec(at) || [, ''])[1]), text: decEnt(tx), sel: /\bselected\b/i.test(at), group: g }); let m;
  while ((m = re.exec(html))) { if (m[1] !== undefined) { const g = decEnt(m[1]); out.push({ label: g, options: [...m[2].matchAll(/<option([^>]*)>([\s\S]*?)<\/option>/gi)].map(x => opt(x[1], x[2], g)) }); } else out.push({ label: '', options: [opt(m[3], m[4], '')] }); }
  return out.filter(g => g.options.length);
}
const ttGroups = () => S.ttOpts?.length ? S.ttOpts : [{ label: 'Schüler', options: students().map(s => ({ value: 's:' + s.id, text: s.displayName || s.name, group: 'Schüler' })) }], ttAllOpts = () => ttGroups().flatMap(g => g.options);
const ttIsRep = () => /vertretung/i.test(ttAllOpts().find(o => o.value === S.ttSel)?.text || '');
/* Parameter laut Spec: s = Schüler-ID, cog = NAME der Klasse/Gruppe, t = Lehrkraft, alles leer = Vertretungsübersicht */
function ttCands(o) {
  const g = o.group || '', P = (/^([A-Za-z]+):/.exec(o.value || '') || [])[1]?.toLowerCase(), id = (o.value || '').replace(/^[A-Za-z]+:/, ''), uniq = a => a.filter((x, i) => a.findIndex(y => JSON.stringify(y) === JSON.stringify(x)) === i);
  if (P === 'v') return uniq([{ view: id }, {}]); if (P === 'cog') return uniq([{ cog: id }, { cog: o.text }]); if (/vertretung/i.test(o.text)) return [{}]; if (P === 's' || /sch[üu]ler/i.test(g)) return [{ s: id }]; if (P === 't' || /lehrer/i.test(g)) return uniq([{ t: o.text }, { t: id }]); return uniq([{ cog: o.text }, { cog: id }]);
}
const ttKey = (p, d) => JSON.stringify(p) + '|' + d;
async function ttPortal(body, getPage) {
  if (S.ttProxy) { const tk = await http(`${S.base}/Api/v1.0/App/App/OneTimeToken`, { method: 'POST', body: {} }), token = tk?.token || tk?.Token; if (!token) throw Object.assign(new Error('Kein Einmal-Token erhalten.'), { code: 'proxy' });
    let r; try { r = await fetch(S.ttProxy, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ base: S.base, school: S.school, token, ...body }) }); } catch (e) { throw Object.assign(new Error('Proxy nicht erreichbar'), { code: 'proxy' }); }
    const tx = await r.text(); let j; try { j = JSON.parse(tx); } catch (e) { j = tx; } logApi('POST', S.ttProxy, r.status, body, j); if (!r.ok) throw Object.assign(new Error('Proxy-Fehler ' + r.status), { code: 'proxy' }); return j; }
  let r; try { r = await fetch(getPage ? `${S.base}/${encodeURIComponent(S.school)}/schedule` : body.url, { credentials: 'include', headers: { Accept: getPage ? 'text/html' : 'application/json' } }); } catch (e) { throw Object.assign(new Error('Portal nicht direkt erreichbar (Cookie/CORS)'), { code: 'direct' }); }
  const tx = await r.text(); if (!r.ok || (!getPage && /^\s*</.test(tx))) throw Object.assign(new Error('Portal-Anmeldung nötig'), { code: 'direct' }); let j = tx; if (!getPage) j = JSON.parse(tx); logApi('GET', r.url || '', r.status, '', getPage ? '(HTML)' : j); return j;
}
async function ttFetch(params, date) {
  const key = ttKey(params, date), hit = S.ttCache.get(key); if (hit && Date.now() - hit.t < 300000) return hit; const q = k => encodeURIComponent(params[k] || '');
  const j = await ttPortal({ params, studentId: params.s || '', date, url: `${S.base}/${encodeURIComponent(S.school)}/schedule?handler=Schedule&date=${date}&cog=${q('cog')}&t=${q('t')}&s=${q('s')}&view=${q('view')}` });
  const e = { t: Date.now(), d: ttDays(j), raw: j, times: ttTimesOf(j), infos: ttInfosOf(j), repl: j?.replacements || [] }; S.ttCache.set(key, e); return e;
}
async function ttFetchSel(opt, date) {
  const cands = ttCands(opt), pre = (opt.group || '') + '|' + (/^([A-Za-z]+):/.exec(opt.value) || [])[1], order = cands.map((_, i) => i), known = S.ttStrat[pre]; if (known != null && known < cands.length) { order.splice(known, 1); order.unshift(known); }
  let firstOk = null, err; for (const i of order) { try { const r = await ttFetch(cands[i], date); if (r.d.some(d => d.slots.some(s => s.entries.length)) || r.repl.length) { S.ttStrat[pre] = i; return r; } firstOk ||= r; } catch (e) { err = e; if (cands.length === 1 || e.code === 'direct') break; } }
  if (firstOk) return firstOk; throw err || new Error('Keine Daten');
}
async function ttLoadOpts() {
  if (S.ttOpts !== null) return; S.ttOpts = [];
  try { const j = await ttPortal({ action: 'page', date: iso(new Date()) }, true); let html = typeof j === 'string' ? j : j?.selection || ''; if (!html && j && typeof j === 'object' && (j.schedule || j.days)) S.ttOldProxy = true; const m = /<select[^>]*id="Selection"[\s\S]*?<\/select>/i.exec(html); S.ttOpts = ttParseOpts(m ? m[0] : html); } catch (e) { S.ttOpts = []; }
  const all = ttAllOpts(); if (!all.some(o => o.value === S.ttSel)) S.ttSel = all.find(o => S.ttSid && o.value === 's:' + S.ttSid)?.value || all.find(o => o.sel)?.value || all[0]?.value || S.ttSel;
}
function ttInit() {
  const st = students(); if (!S.ttSid || !st.some(s => String(s.id) === String(S.ttSid))) S.ttSid = st[0]?.id || ''; if (!S.ttSel && S.ttSid) S.ttSel = 's:' + S.ttSid;
  let d = new Date(); if (d.getDay() === 6) d = addDays(d, 2); if (d.getDay() === 0) d = addDays(d, 1); S.ttWeek = monday(d); S.ttDay = iso(d); S.ttView = S.ttView || (mob() ? 'day' : 'week'); S.ttNowKey = ttNowKey(); S.ttState = 'loading'; draw(); ttLoadOpts().then(() => ttLoadWeek());
}
async function ttLoadWeek() {
  if (!S.ttSel) { S.ttState = 'err'; S.ttErr = { code: 'nostudent' }; draw(); return; } const opt = ttAllOpts().find(o => o.value === S.ttSel) || { value: S.ttSel, text: '', group: '' }, wk = S.ttWeek, sel = S.ttSel; S.ttState = 'loading'; draw();
  try { const r = await ttFetchSel(opt, iso(wk)); if (S.ttWeek !== wk || S.ttSel !== sel) return; Object.assign(S, { ttData: r.d, ttRaw: r.raw, ttTimes: r.times, ttInfos: r.infos, ttRepl: r.repl, ttState: 'ok', ttFail: null }); } catch (e) { if (S.ttWeek !== wk || S.ttSel !== sel) return; S.ttState = 'err'; S.ttErr = { code: e.code, msg: e.message }; S.ttFail = { t: Date.now(), code: e.code }; }
  if (S.route === 'stundenplan') draw();
}
function ttShift(n) { const off = (dOf(S.ttDay).getDay() + 6) % 7; S.ttWeek = addDays(S.ttWeek, n); S.ttDay = iso(addDays(S.ttWeek, Math.min(off, 4))); ttLoadWeek(); }
function ttCurrent(day, times) { const now = new Date().getHours() * 60 + new Date().getMinutes(); let cur = null, next = null; (day?.slots || []).forEach(s => { const t = times?.[s.i]; if (!t || !s.entries.length) return; const a = toMin(t.a), b = toMin(t.b); if (now >= a && now < b) cur = { s, t }; else if (a > now && !next) next = { s, t }; }); return { cur, next }; }
/* Eintrag: Rolle bei Verlegungen (alt/neu) aus replacements[rix] und Position (Tag, Stunde) bestimmen; neue Werte (Fach/Lehrkraft/Raum) anzeigen */
function ttEntry(e, repl, isoD, i) {
  const raw = e && typeof e === 'object' && !Array.isArray(e) ? e : {}, rix = Number.isInteger(raw.rix) ? raw.rix : -1, r = rix >= 0 ? repl?.[rix] || null : null;
  const o = { raw, rix, r, role: '', mv: null, cls: flat(raw.ct), grp: flat(raw.gt), txt: flat(raw.txt), chg: {}, old: { subject: flat(raw.st), teacher: flat(raw.tt), room: flat(raw.rm) } };
  if (r) {
    const d = (a, b) => { const x = flat(r[a]), y = flat(r[b]); if (y && y !== x) o.chg[a] = [x, y]; }; d('subject', 'newSubject'); d('teachers', 'newTeachers'); d('rooms', 'newRooms'); d('classesOrGroups', 'newClassesOrGroups');
    if (isMove(r)) { const n = r.lessons || 1, od = String(r.date || '').slice(0, 10), oi = r.lessonIndex, nd = String(r.newDate || r.date || '').slice(0, 10), ni = r.newLessonIndex || oi; o.chg.move = true;
      if (oi && (nd !== od || ni !== oi)) { o.mv = { od, oi, nd, ni, n }; const p = i + 1, atOld = od === isoD && p >= oi && p < oi + n, atNew = nd === isoD && p >= ni && p < ni + n; o.role = atOld && !atNew ? 'out' : atNew && !atOld ? 'in' : ''; } }
  }
  const useNew = r && o.role !== 'out', pick = (k, base) => useNew && o.chg[k] ? o.chg[k][1] : base;
  o.subject = pick('subject', o.old.subject); o.teacher = pick('teachers', o.old.teacher); o.room = pick('rooms', o.old.room);
  o.cancelled = raw.cancelled === true || raw.cancelled === 'true' || !!(r && !hasNew(r) && !isMove(r)); o.gone = o.cancelled || o.role === 'out'; o.moved = o.role === 'in'; o.changed = !o.gone && rix >= 0;
  o.info = o.role === 'out' ? '' : o.txt || flat(r?.message) || flat(r?.text) || (o.role ? '' : flat(r?.reasonText)) || '';
  if (o.mv) { const m = o.mv, tg = o.role === 'out' ? { d: m.nd, i: m.ni } : { d: m.od, i: m.oi }; o.mvText = `${lessonRange(tg.i, m.n)}. Std.${m.od !== m.nd ? ' · ' + WD[dOf(tg.d).getDay()] + ' ' + fmtD(dOf(tg.d)) : ''}`; }
  o.extra = Object.entries(raw).filter(([k, v]) => !['st', 'ct', 'gt', 'tt', 'rm', 'txt', 'rix', 'cancelled', 'sc', 'tc'].includes(k) && v !== null && v !== '' && typeof v !== 'object').map(([k, v]) => [k, String(v)]); return o;
}
const ttDays = j => { const repl = j?.replacements || []; return (j?.schedule?.days ?? j?.days ?? []).map(d => { const k = String(d.d ?? d.date ?? '').slice(0, 10); return { raw: d, iso: k, slots: (d.l || []).map((s, i) => ({ i, entries: (Array.isArray(s) ? s : Array.isArray(s?.e) ? s.e : []).map(e => ttEntry(e, repl, k, i)) })) }; }).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d.iso)); };
const ttSub = s => { const es = s.entries.filter(e => !e.gone), l = es.length ? es : s.entries; return l.map(e => e.subject || '–').join(' / '); };
const ttStat = e => e.gone ? 'x' : e.moved ? 'm' : e.changed ? 'c' : '', ST_ICON = { x: 'block', m: 'swap_horiz', c: 'edit' };
function ttChanges(days, only) { const isos = new Set(days.map(d => d.iso)), out = []; days.forEach(d => { if (only && d.iso !== only) return; d.slots.forEach(s => s.entries.forEach((e, k) => { if (e.role === 'out' ? !isos.has(e.mv.nd) : (e.cancelled || e.changed)) out.push({ d, s, e, k }); })); }); return out; }
const ttFace = (e, big) => {
  const top = e.grp || e.cls, st = ttStat(e), mvl = e.role === 'out' ? (big ? 'Verlegt nach ' : '→ ') + e.mvText : e.role === 'in' ? (big ? 'Verlegt von ' : '← ') + e.mvText : '', note = e.cancelled ? `Entfall${e.info ? ' · ' + e.info : ''}` : mvl ? mvl + (e.info ? ' · ' + e.info : '') : e.info;
  const body = `${top ? `<span class="tcl">${esc(top)}</span>` : ''}<span class="tsub ${e.chg.subject ? 'hl' : ''}">${esc(e.subject || '–')}</span>${note ? `<span class="tinfo">${esc(note)}</span>` : ''}${e.teacher || e.room ? `<span class="tft"><span class="${e.chg.teachers ? 'hl' : ''}">${esc(e.teacher)}</span><span class="${e.chg.rooms ? 'hl' : ''}">${esc(e.room)}</span></span>` : ''}`;
  return big ? `${st ? `<span class="ms tic">${ST_ICON[st]}</span>` : ''}<span class="tcol">${body}</span>` : body;
};
const ttCell = (e, key, i, k, now, big) => `<button class="tte ${ttStat(e)}${now ? ' now' : ''}${big ? ' big' : ''}" data-a="ttd" data-day="${key}" data-i="${i}" data-k="${k}" title="${esc(e.subject)}">${ttFace(e, big)}</button>`;
function ttLegend(days) { const all = days.flatMap(d => d.slots.flatMap(s => s.entries)), has = f => all.some(f); if (!has(e => e.gone || e.changed)) return ''; return `<div class="ttleg">${has(e => e.changed && !e.moved) ? '<span><i class="c"></i>Änderung</span>' : ''}${has(e => e.moved) ? '<span><i class="m"></i>Verlegt (neu)</span>' : ''}${has(e => e.gone) ? '<span><i class="x"></i>Entfall / verlegt (alt)</span>' : ''}</div>`; }
function ttSummary(days) {
  const only = S.ttView === 'day' ? S.ttDay : '', lab = only ? 'diesem Tag' : 'dieser Woche', g = new Map();
  ttChanges(days, only).forEach(x => { const k = [x.d.iso, x.e.rix, x.e.role, x.e.cancelled, x.e.subject, x.e.teacher, x.e.room].join('|'), o = g.get(k); if (o) o.to = x.s.i; else g.set(k, { ...x, from: x.s.i, to: x.s.i }); });
  const items = [...g.values()]; if (!items.length) return `<div class="ttnone">${ic('check_circle')}Keine Änderungen an ${lab}</div>`;
  const cnt = { x: 0, m: 0, c: 0 }; items.forEach(x => cnt[ttStat(x.e) || 'c']++); const parts = [cnt.x && `${cnt.x} Entfall${cnt.x > 1 ? 'e' : ''}`, cnt.m && `${cnt.m} Verlegung${cnt.m > 1 ? 'en' : ''}`, cnt.c && `${cnt.c} Änderung${cnt.c > 1 ? 'en' : ''}`].filter(Boolean).join(' · ');
  const label = e => e.cancelled ? 'entfällt' : e.role === 'out' ? 'verlegt nach ' + e.mvText : e.role === 'in' ? 'verlegt von ' + e.mvText : 'geändert';
  return `<div class="ttsum"><div class="gh" style="padding:0 4px 8px">Änderungen an ${lab}: ${parts}</div><div class="ttchgs">${items.slice(0, 12).map(x => { const st = ttStat(x.e) || 'c'; return `<button class="ttchg ${st}" data-a="ttd" data-day="${x.d.iso}" data-i="${x.s.i}" data-k="${x.k}"><span class="ms">${ST_ICON[st]}</span><span><b>${WD[dOf(x.d.iso).getDay()]} ${fmtD(dOf(x.d.iso))} · ${lessonRange(x.from + 1, x.to - x.from + 1)}. Std.</b> ${esc(x.e.subject || '–')} <em>${esc(label(x.e))}</em></span></button>`; }).join('')}${items.length > 12 ? `<small>+${items.length - 12} weitere</small>` : ''}</div></div>`;
}
function ttDetail(day, i, k) {
  const d = (S.ttData || []).find(x => x.iso === day), slot = d?.slots[i], e = slot?.entries[k]; if (!e) return; const t = S.ttTimes[i], dt = dOf(day), others = slot.entries.filter((_, n) => n !== k), kvr = (a, b) => b ? `<div class="kv"><span>${esc(a)}</span><b>${esc(b)}</b></div>` : '', r = e.r;
  const fld = (key, plain) => e.role !== 'out' && e.chg[key] ? `${e.chg[key][0] || '–'} › ${e.chg[key][1]}` : plain, m = e.mv, rg = (a, n) => lessonRange(a, n) + '. Std.';
  const move = m ? (e.role === 'out' ? `Verlegt nach ${rg(m.ni, m.n)} (${dmy(m.nd)})` : e.role === 'in' ? `Verlegt von ${rg(m.oi, m.n)} (${dmy(m.od)})` : `${rg(m.oi, m.n)} (${dmy(m.od)}) › ${rg(m.ni, m.n)} (${dmy(m.nd)})`) : '';
  const tg = (bg, fg, tx) => `<span class="tag" style="background:var(${bg});color:var(${fg})">${tx}</span>`, badge = e.cancelled ? tg('--error-container', '--on-surface', 'Entfällt') : e.role === 'out' ? tg('--error-container', '--on-surface', 'Verlegt – ursprünglicher Termin') : e.moved ? tg('--mov', '--on-mov', 'Verlegt – neuer Termin') : e.changed ? tg('--chg', '--on-chg', 'Änderung / Vertretung') : tg('--surface-container', '--on-surface-variant', 'Planmäßig');
  openDlg(`<h2>${esc(e.subject || 'Unterricht')}</h2><div style="margin:6px 0">${badge}${r && flat(r.reasonText) ? ` <span class="tag" style="background:var(--surface-container);color:var(--on-surface-variant)">${esc(flat(r.reasonText))}</span>` : ''}</div>
${kvr('Fach', fld('subject', e.subject))}${kvr('Klasse', e.cls)}${kvr('Gruppe', e.grp)}${kvr('Lehrkraft', fld('teachers', e.teacher))}${kvr('Raum', fld('rooms', e.room))}${kvr('Verlegung', move)}${kvr('Text', e.txt)}${r ? kvr('Mitteilung', flat(r.message)) + kvr('Weiterer Text', flat(r.text)) : ''}${kvr('Tag', `${WDL[dt.getDay()]}, ${dmy(day)}`)}${kvr('Stunde', `${i + 1}. Position im Plan`)}${kvr('Beginn', t ? `${t.a} Uhr (Ende ca. ${t.b})` : '')}${e.extra.map(([a, b]) => kvr(a, b)).join('')}${others.length ? kvr('Weitere Einträge in dieser Stunde', others.map(o => (o.grp || o.cls ? (o.grp || o.cls) + ' ' : '') + o.subject + (o.gone ? ' (Entfall/verlegt)' : '')).join(', ')) : ''}
<p style="font-size:12px;color:var(--on-surface-variant);margin-top:12px">Die Stundennummer ist die Position im vom Portal gelieferten Plan und kann von der Nummerierung deiner Schule abweichen. Das Stundenende ist geschätzt (Beginn + 45 Minuten).</p>${S.debug ? `<details><summary>Rohdaten (Debug)</summary><pre class="raw">${esc(pj({ eintrag: e.raw, ersetzung: r, rolle: e.role }))}</pre></details>` : ''}<div class="grp" style="justify-content:flex-end;margin-top:8px"><button class="btn x" data-close>Schließen</button></div>`);
}
const ttHomeEntry = () => S.ttCache.get(ttKey({ s: S.ttSid }, iso(monday(new Date()))));
const ttNowKey = () => { const he = ttHomeEntry(), days = he?.d || S.ttData || []; return iso(new Date()) + (ttCurrent(days.find(d => d.iso === iso(new Date())), he?.times || S.ttTimes).cur?.s.i ?? '-'); };
function ttGrid(days) {
  const dates = [0, 1, 2, 3, 4, 5].map(n => addDays(S.ttWeek, n)), by = new Map(days.map(d => [d.iso, d])), has = d => (by.get(iso(d))?.slots || []).some(s => s.entries.length), cols = has(dates[5]) ? dates : dates.slice(0, 5); let last = 0;
  cols.forEach(d => (by.get(iso(d))?.slots || []).forEach(s => { if (s.entries.length) last = Math.max(last, s.i + 1); })); if (!last) return '<div class="empty">Für diese Woche liegt kein Stundenplan vor.</div>';
  const today = iso(new Date()), cur = ttCurrent(by.get(today), S.ttTimes).cur?.s.i;
  let h = `<div class="ttgrid" style="--cols:${cols.length}"><div></div>${cols.map(d => { const k = iso(d); return `<div class="tth ${k === today ? 'today' : ''}"><b>${WD[d.getDay()]}</b><small>${fmtD(d)}</small>${(S.ttInfos[k] || []).length ? `<button class="tti" data-a="ttnote" data-day="${k}" aria-label="Hinweise">${ic('info')}</button>` : ''}</div>`; }).join('')}`;
  for (let i = 0; i < last; i++) { const t = S.ttTimes[i]; h += `<div class="ttn">${i + 1}${t ? `<small>${t.a}</small>` : ''}</div>`; cols.forEach(d => { const key = iso(d), slot = by.get(key)?.slots[i]; h += `<div class="ttc ${key === today ? 'td' : ''}">${slot?.entries.length ? slot.entries.map((e, k) => ttCell(e, key, i, k, key === today && cur === i)).join('') : ''}</div>`; }); }
  return h + '</div>';
}
function ttDayView(days) {
  const dates = [0, 1, 2, 3, 4].map(n => addDays(S.ttWeek, n)), d5 = addDays(S.ttWeek, 5); if (days.some(d => d.iso === iso(d5) && d.slots.some(s => s.entries.length))) dates.push(d5); const today = iso(new Date());
  const chips = `<div class="ttdays">${dates.map(d => { const k = iso(d); return `<button class="ttd ${k === S.ttDay ? 'on' : ''} ${k === today ? 'today' : ''}" data-a="ttday" data-v="${k}"><small>${WD[d.getDay()]}</small><b>${d.getDate()}</b>${ttChanges(days, k).length ? '<i class="dot"></i>' : ''}</button>`; }).join('')}</div>`;
  const day = days.find(x => x.iso === S.ttDay), slots = day?.slots || []; let first = -1, last = -1; slots.forEach(s => { if (s.entries.length) { if (first < 0) first = s.i; last = s.i; } }); const cur = S.ttDay === today ? ttCurrent(day, S.ttTimes).cur : null, notes = S.ttInfos[S.ttDay] || [];
  const rows = first < 0 ? '<div class="empty">Kein Unterricht an diesem Tag.</div>' : slots.slice(first, last + 1).map(s => { const t = S.ttTimes[s.i];
    return `<div class="ttrow${cur?.s.i === s.i ? ' now' : ''}"><div class="ttnum"><b>${s.i + 1}</b>${t ? `<small>${t.a}</small>` : ''}</div><div class="ttcol">${s.entries.length ? s.entries.map((e, k) => ttCell(e, S.ttDay, s.i, k, false, true)).join('') : '<div class="ttfree2">Freistunde</div>'}</div></div>`; }).join('');
  return chips + (notes.length ? `<button class="ttnote" data-a="ttnote" data-day="${S.ttDay}">${ic('info')}<span>${esc(notes[0])}${notes.length > 1 ? ` (+${notes.length - 1})` : ''}</span></button>` : '') + `<div class="ttday">${rows}</div>`;
}
/* Vertretungsübersicht (Ansicht „Vertretungen“): replacements[] der ganzen Schule */
const lessonRange = (i, n) => i ? (n > 1 ? `${i}–${i + n - 1}` : `${i}`) : '';
function ttRepRow(r) {
  const n = r.lessons || 1, mv = isMove(r), cancel = !hasNew(r) && !mv, df = (a, b) => { const x = flat(r[a]), y = flat(r[b]); return y && y !== x ? `<span class="rold">${esc(x || '–')}</span> › <b>${esc(y)}</b>` : ''; };
  const move = mv ? `${lessonRange(r.lessonIndex, n)} (${dmy(r.date)}) › <b>${lessonRange(r.newLessonIndex ?? r.lessonIndex, n)} (${dmy(r.newDate ?? r.date)})</b>` : '', msg = flat(r.message) || flat(r.text), kind = cancel ? 'Entfall' : mv ? 'Verlegt' : 'Änderung', rt = flat(r.reasonText);
  const lines = [['Verlegung', move], ['Fach', df('subject', 'newSubject') || esc(flat(r.subject))], ['Lehrkraft', df('teachers', 'newTeachers') || esc(flat(r.teachers))], ['Raum', df('rooms', 'newRooms') || esc(flat(r.rooms))]].filter(x => x[1]);
  return `<div class="rrow ${cancel ? 'x' : 'c'}"><div class="rh"><b>${esc(flat(r.classesOrGroups) || flat(r.newClassesOrGroups))}</b><span>${lessonRange(r.lessonIndex, n) ? lessonRange(r.lessonIndex, n) + '. Std.' : ''}</span><em>${kind}${rt && !/^(Änd\.|Verl\.|Entf\.)$/.test(rt) ? ' · ' + esc(rt) : ''}</em></div>${lines.map(([k, v]) => `<div class="rl"><small>${k}</small><span>${v}</span></div>`).join('')}${msg ? `<div class="rm">${esc(msg)}</div>` : ''}</div>`;
}
const ttMineSet = () => new Set([students().find(s => String(s.id) === String(S.ttSid))?.studentClass, ...ttAllOpts().filter(o => /klasse|gruppe/i.test(o.group || '')).map(o => o.text)].filter(Boolean).map(x => x.toLowerCase()));
function ttRepList() {
  const mineCls = students().find(s => String(s.id) === String(S.ttSid))?.studentClass || '', q = (S.ttQ || '').toLowerCase(), txt = r => [r.classesOrGroups, r.newClassesOrGroups, r.subject, r.newSubject, r.teachers, r.newTeachers, r.rooms, r.newRooms, r.reasonText, r.message].map(flat).join(' ').toLowerCase();
  let rows = (S.ttRepl || []).filter(r => r.isActive !== false); const mine = ttMineSet(); if (S.ttMine && mine.size) rows = rows.filter(r => (flat(r.classesOrGroups) + ',' + flat(r.newClassesOrGroups)).toLowerCase().split(/[,;/]\s*|\s+/).some(x => mine.has(x))); if (q) rows = rows.filter(r => txt(r).includes(q));
  const by = new Map(); rows.forEach(r => { const k = String(r.date || '').slice(0, 10); if (!by.has(k)) by.set(k, []); by.get(k).push(r); });
  const keys = [...new Set([...by.keys(), ...Object.keys(S.ttInfos)])].filter(Boolean).sort(); if (!keys.length) return '<div class="empty">Keine Vertretungen gefunden.</div>';
  return keys.map(k => `<div class="gh" style="padding:12px 4px 4px">${WDL[dOf(k).getDay()]}, ${dmy(k)}</div>${(S.ttInfos[k] || []).map(x => `<div class="ttnote">${ic('info')}<span>${esc(x)}</span></div>`).join('')}${(by.get(k) || []).sort((a, b) => (a.lessonIndex || 0) - (b.lessonIndex || 0)).map(ttRepRow).join('') || '<div class="ttnone" style="padding:4px">Keine Vertretungen</div>'}`).join('');
}
function ttErrCard() {
  const e = S.ttErr || {}; if (e.code === 'nostudent') return '<div class="empty">Mit diesem Konto ist kein Schüler verknüpft.</div>';
  return `<div class="card" style="background:var(--surface-container);gap:8px"><h3>Stundenplan nicht abrufbar</h3><p>Der Stundenplan liegt im Web-Portal der Schule und nutzt dort eine eigene Cookie-Anmeldung (${esc(e.msg || 'unbekannter Fehler')}). Du kannst ihn im Web-Portal ansehen oder einen eigenen Portal-Proxy einrichten (Profil → Stundenplan-Quelle).</p><div class="grp" style="flex-wrap:wrap;gap:8px;margin-top:8px"><button class="btn f" style="height:48px" data-a="ttweb">${ic('open_in_new')}Im Webportal öffnen</button><button class="btn t" style="height:48px" data-a="go" data-v="profil">Einrichten</button><button class="btn o" style="height:48px" data-a="ttretry">Erneut versuchen</button></div></div>`;
}
function ttV() {
  const wk = S.ttWeek || monday(new Date()), v = S.ttView || (mob() ? 'day' : 'week'), days = S.ttData || [], groups = ttGroups(), n = groups.reduce((a, g) => a + g.options.length, 0), rep = ttIsRep(), o = x => `<option value="${esc(x.value)}" ${x.value === S.ttSel ? 'selected' : ''}>${esc(x.text)}</option>`;
  const mineCls = students().find(s => String(s.id) === String(S.ttSid))?.studentClass || '';
  const view = n > 1 ? `<div class="tf" style="flex:1 1 220px;max-width:340px"><select id="ttSel">${groups.map(g => g.label ? `<optgroup label="${esc(g.label)}">${g.options.map(o).join('')}</optgroup>` : g.options.map(o).join('')).join('')}</select><label>Ansicht</label><span class="ms" style="left:auto;right:12px;pointer-events:none">arrow_drop_down</span></div>` : '';
  const bar = `<div class="ttbar">${view}<div class="ttwk"><button class="ib" data-a="ttprev" aria-label="Vorherige Woche">${ic('chevron_left')}</button><b>KW ${isoWeek(wk)} · ${fmtD(wk)}–${fmtD(addDays(wk, 4))}</b><button class="ib" data-a="ttnext" aria-label="Nächste Woche">${ic('chevron_right')}</button></div><button class="chip" data-a="tttoday" style="border-radius:16px;height:36px">Heute</button>${rep ? '' : `<div class="chips"><button class="chip ${v === 'day' ? 'on' : ''}" data-a="ttview" data-v="day">${v === 'day' ? ic('check') : ''}Tag</button><button class="chip ${v === 'week' ? 'on' : ''}" data-a="ttview" data-v="week">${v === 'week' ? ic('check') : ''}Woche</button></div>`}${S.debug ? `<button class="ib" data-a="ttraw" aria-label="Rohdaten">${ic('data_object')}</button>` : ''}</div>${S.ttOldProxy ? '<div class="ttnone">Für die Ansichten bitte portal-proxy.js neu bereitstellen (neue Version).</div>' : ''}`;
  const mineOn = S.ttMine && ttMineSet().size > 0, repBar = rep ? `<div class="ttbar"><div class="chips"><button class="chip ${mineOn ? 'on' : ''}" data-a="ttmine" data-v="1">${mineOn ? ic('check') : ''}Meine Klasse &amp; Gruppen</button><button class="chip ${!mineOn ? 'on' : ''}" data-a="ttmine" data-v="0">${!mineOn ? ic('check') : ''}Alle</button></div><div class="search" style="flex:1 1 200px;height:44px"><span class="ms">search</span><input id="ttq" placeholder="Klasse, Fach, Lehrkraft …" value="${esc(S.ttQ)}" autocomplete="off"></div></div>` : '';
  const body = S.ttState === 'ok' ? (rep ? repBar + `<div id="ttrep">${ttRepList()}</div>` : ttSummary(days) + ttLegend(days) + (v === 'day' ? ttDayView(days) : ttGrid(days))) : S.ttState === 'err' ? ttErrCard() : loadingH();
  return shell('Stundenplan', `<div class="content">${bar}${body}</div>`);
}
function ttNote(day) { const l = S.ttInfos[day] || []; if (!l.length) return; openDlg(`<h2>Hinweise · ${WD[dOf(day).getDay()]} ${fmtD(dOf(day))}</h2>${l.map(n => `<p style="white-space:pre-wrap">${esc(n)}</p>`).join('')}<div class="grp" style="justify-content:flex-end;margin-top:8px"><button class="btn x" data-close>Schließen</button></div>`); }
document.addEventListener('change', e => { if (e.target.id === 'ttSel') { S.ttSel = e.target.value; S.ttData = null; ttLoadWeek(); } });
document.addEventListener('input', e => { if (e.target.id === 'ttq') { S.ttQ = e.target.value; const l = $('#ttrep'); if (l) l.innerHTML = ttRepList(); } });
/* Startseite: Stundenplan-Karte (aktuelle Stunde über die Startzeiten des Portals) */
const ttHomeCard = () => students().length ? `<button class="card ttcard" id="tthome" data-a="go" data-v="stundenplan">${ttHomeInner()}</button>` : '';
function ttHomeInner() {
  const he = ttHomeEntry(), days = he?.d, today = iso(new Date()), wd = new Date().getDay(), head = `<div class="tttitle">${ic('calendar_view_week')}<h3>Stundenplan</h3>${ic('chevron_right')}</div>`;
  if (wd === 0 || wd === 6) return head + '<p>Wochenende – zum Stundenplan der nächsten Woche tippen.</p>';
  if (!days) return head + (S.ttFail ? '<p>Nicht abrufbar – zum Einrichten tippen.</p>' : `<div style="padding:8px 0">${lod(32)}</div>`);
  const day = days.find(d => d.iso === today), les = (day?.slots || []).filter(s => s.entries.length); if (!les.length) return head + '<p>Heute kein Unterricht.</p>';
  const { cur, next } = ttCurrent(day, he.times), ch = ttChanges(days, today).length, canc = s => s.entries.every(e => e.gone), hasT = he.times.length;
  const line = cur ? `Jetzt: <b>${esc(ttSub(cur.s))}</b>${canc(cur.s) ? ' (Entfall)' : ''} · ${cur.s.i + 1}. Std. · bis ca. ${cur.t.b}` : next ? `Als Nächstes: <b>${esc(ttSub(next.s))}</b>${canc(next.s) ? ' (Entfall)' : ''} · ${next.s.i + 1}. Std. · ab ${next.t.a}` : hasT ? 'Heute kein Unterricht mehr.' : `Heute ${les.length} Stunden · ${les[0].i + 1}.–${les.at(-1).i + 1}. Std.`;
  const note = (he.infos[today] || [])[0];
  return head + `<p class="ttline">${line}</p><div class="ttchips">${les.map(s => `<span class="ttchip ${canc(s) ? 'x' : s.entries.some(e => e.moved) ? 'm' : s.entries.some(e => e.changed) ? 'c' : ''}${cur?.s.i === s.i ? ' now' : ''}"><b>${s.i + 1}</b> ${esc(ttSub(s))}</span>`).join('')}</div>${ch ? `<p class="ttchgline">${ic('priority_high')}${ch} Änderung${ch > 1 ? 'en' : ''} heute</p>` : ''}${note ? `<p class="ttnoteline">${ic('info')}${esc(note)}</p>` : ''}`;
}
const ttHomeRefresh = () => { const el = $('#tthome'); if (el) el.innerHTML = ttHomeInner(); };
async function ttHomeLoad() { const st = students(); if (!st.length) return; const sid = S.ttSid || (S.ttSid = st[0].id); if (!(S.ttFail && Date.now() - S.ttFail.t < 600000)) { try { await ttFetch({ s: sid }, iso(monday(new Date()))); S.ttFail = null; } catch (e) { S.ttFail = { t: Date.now(), code: e.code }; } } ttHomeRefresh(); }
setInterval(() => { if (!S.token) return; if (S.route === 'home') ttHomeRefresh(); else if (S.route === 'stundenplan' && S.ttState === 'ok') { const k = ttNowKey(); if (k !== S.ttNowKey) { S.ttNowKey = k; draw(); } } }, 60000);
const ttCard = () => `<div class="card" style="background:var(--surface-container)"><h3>Stundenplan-Quelle</h3><p>Der Stundenplan liegt im Web-Portal der Schule (eigene Cookie-Anmeldung) und lässt sich von einer Browser-App nicht direkt abrufen. Mit einem eigenen kleinen Portal-Proxy (Datei <b>portal-proxy.js</b>) funktioniert es: Er bekommt nur ein einmaliges Token, meldet sich damit am Portal an und speichert nichts.</p><div class="tf" style="margin-top:12px"><input id="ttProxy" placeholder=" " value="${esc(S.ttProxy)}" autocomplete="off" autocapitalize="off" spellcheck="false"><label>Proxy-URL (https://…)</label></div><div class="grp" style="margin-top:12px;flex-wrap:wrap;gap:8px"><button class="btn f" style="height:48px" data-a="ttproxysave">Speichern</button><button class="btn t" style="height:48px" data-a="ttproxytest">Testen</button><button class="btn o" style="height:48px" data-a="ttweb">Im Webportal öffnen</button></div></div>`;
/* ---------- Login ---------- */
const appId = () => sessionStorage.getItem('msd-appid') || (id => (sessionStorage.setItem('msd-appid', id), id))(`MSDAPP:${crypto.randomUUID()}`);
async function login(ev) {
  ev.preventDefault(); const btn = $('#lGo'); S.err = ''; btn.disabled = true; btn.innerHTML = `${lod(28)}Anmelden …`;
  try {
    if (!S.pending) {
      const base = $('#lBase').value.trim().replace(/\/$/, ''), u = $('#lUser').value.trim(), pw = $('#lPass').value; if (!/^https?:\/\//.test(base) || !u || !pw) throw new Error('Server, Benutzername und Passwort sind erforderlich.');
      const a = await authenticate(base, u, pw, $('#lTfa').value.trim()); Object.assign(S, { base, token: a.token, profile: a.profile }); S.tmpCred = { base, user: u, pass: pw }; const L = S.profile.schools || S.profile.Schools || []; if (!L.length) throw new Error('Keine Schule im Profil gefunden.');
      if (L.length > 1) { S.pending = L; draw(); $('#lUser').value = u; return; } S.school = L[0].tag || L[0].Tag;
    } else S.school = $('#lSchool').value;
    S.pending = null; if (S.tmpCred) S.cred = { ...S.tmpCred, school: S.school }; S.tmpCred = null;
    if (S.cred) { if (S.remember) { try { await saveCred(S.cred); S.credStored = true; } catch (x) { S.credStored = false; toast('Anmeldung konnte nicht gespeichert werden (nur über https möglich).', 1); } } else if (S.credStored) { await clearCred(); S.credStored = false; } }
    await connect(true);
  } catch (e) { S.err = (e.data?.twoFactorNeeded || e.data?.TwoFactorNeeded) ? 'Bitte 2FA-Code eingeben und erneut anmelden.' : e.message; const u = $('#lUser')?.value, b = $('#lBase')?.value; draw(); if (b) $('#lBase').value = b; if (u) $('#lUser').value = u; }
}
async function connect(fresh) {
  S.drawn = null; $('#app').innerHTML = `<div class="splash">${lod(64)}</div>`;
  sessionStorage.setItem(KEY, JSON.stringify({ base: S.base, school: S.school, token: S.token }));
  try { [S.cats, S.info] = await Promise.all([app('Messenger', 'Categories').catch(() => []), app('School', 'Index')]); harvest(); if (!S.profile) S.profile = await http(`${S.base}/Api/v1.0/App/App/Profile`); S.hist = []; if (S.nt.chat || S.nt.cal) { ntSave(); ntStart(); } if (S.link) { const l = S.link; S.link = null; S.route = 'chats'; openPerson({ kind: 'user', userId: l.userId, name: l.name, school: l.schoolName, srv: l.base }); } else if (S.deep) { const dp = S.deep; S.deep = null; await applyDeep(dp); } else nav('chats'); }
  catch (e) { sessionStorage.removeItem(KEY); S.token = ''; S.err = 'Verbindung fehlgeschlagen: ' + e.message; S.route = 'login'; draw(); }
}
(async function boot() {
  try { history.replaceState({ msd: 0 }, ''); history.pushState({ msd: 1 }, ''); } catch (e) { } mfSync();
  S.link = parseLink(); S.deep = parseDeep(); const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
  if (saved?.token) { Object.assign(S, saved); connect(); return; }
  $('#app').innerHTML = `<div class="splash">${lod(64)}</div>`; let failed = false; const c = await loadCred(); S.credStored = !!c;
  if (c) { try { await autoLogin(c); return; } catch (e) { failed = true; S.prefUser = c.user; S.base = c.base; if (/^(400|401|403)/.test(e.message)) { await clearCred(); S.credStored = false; S.err = 'Gespeicherte Anmeldung ist nicht mehr gültig – bitte neu anmelden.'; } else if (e.data?.twoFactorNeeded || e.data?.TwoFactorNeeded) S.err = 'Zwei-Faktor-Code nötig – bitte manuell anmelden.'; else S.err = e.message; } }
  if (S.link) { if (S.link.base) S.base = S.link.base; S.route = 'person'; S.pf = { kind: 'user', userId: S.link.userId, name: S.link.name, school: S.link.schoolName, srv: S.link.base }; S.pfd = {}; S.drawn = null; draw(); } else { S.route = 'login'; S.drawn = null; draw(); }
})();
