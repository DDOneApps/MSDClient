/* Ende-zu-Ende-Verschlüsselung für 1:1-Chats (v1) – kompatibel mit der Android-App. Spezifikation: docs/e2e.md.
   ECDH P-256 (statisch/statisch) → HKDF-SHA256 (Salt je Nachricht, Info = Chat-ID) → AES-256-GCM. Nur WebCrypto, keine Abhängigkeiten. */
export const MSG_START = '⟦MSDF-E2E:', KEY_START = '⟦MSDF-KEY:', END = '⟧', LABEL = '🔒 Verschlüsselte Nachricht', VER = 'MSDF-E2E-v1';
const enc = new TextEncoder(), dec = new TextDecoder(), subtle = globalThis.crypto.subtle;
export const b64u = b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); s += '='.repeat((4 - s.length % 4) % 4); const r = atob(s), o = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) o[i] = r.charCodeAt(i); return o; };
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let p = 0; for (const x of a) { o.set(x, p); p += x.length; } return o; };
/** Kurz-ID eines öffentlichen Schlüssels (8 Zeichen) */
export const fp = async pubRaw => b64u(new Uint8Array(await subtle.digest('SHA-256', pubRaw)).subarray(0, 6));
/** Sicherheitsnummer für beide Schlüssel (Reihenfolge egal): 6 Gruppen à 4 Hex-Zeichen */
export const safety = async (a, b) => { const [x, y] = [b64u(a), b64u(b)].sort().map(unb64u); const d = new Uint8Array(await subtle.digest('SHA-256', cat(x, y))); return Array.from(d.subarray(0, 12), v => v.toString(16).padStart(2, '0')).join('').toUpperCase().match(/.{4}/g).join(' '); };
/** Erzeugt eine Identität. Der gespeicherte Schlüssel (id.priv) ist NICHT exportierbar. Nur beim Erzeugen entsteht einmalig das PKCS8-Geheimnis (secret), aus dem ein Backup erstellt werden kann – es darf nie gespeichert werden und ist nach dem Backup-Angebot mit .fill(0) zu löschen. */
export const newIdentityWithSecret = async () => { const k = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), secret = new Uint8Array(await subtle.exportKey('pkcs8', k.privateKey)), pub = new Uint8Array(await subtle.exportKey('raw', k.publicKey));
  return { id: await importIdentity(secret, pub), secret }; };
export const newIdentity = async () => (await newIdentityWithSecret()).id;
/** Macht eine (z. B. versehentlich exportierbar gespeicherte) Identität nicht exportierbar */
export const lockIdentity = async id => { if (!id.priv.extractable) return id; const pk = new Uint8Array(await subtle.exportKey('pkcs8', id.priv)); try { return await importIdentity(pk, id.pub); } finally { pk.fill(0); } };
export const importIdentity = async (pkcs8, pub) => ({ priv: await subtle.importKey('pkcs8', pkcs8, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']), pub });
const aesKey = async (me, peerPub, salt, chatId) => { const p = await subtle.importKey('raw', peerPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []), z = await subtle.deriveBits({ name: 'ECDH', public: p }, me.priv, 256), h = await subtle.importKey('raw', z, 'HKDF', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt, info: enc.encode(`${VER}|${String(chatId).toLowerCase()}`) }, h, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']); };
const aad = (chatId, s, r) => enc.encode(`${VER}|${String(chatId).toLowerCase()}|${s}|${r}`);
/** Klartext → Nachrichtentext (me = eigene Identität, peerPub = Rohschlüssel des Gegenübers); salt/nonce nur für Tests */
export async function encrypt(me, peerPub, chatId, text, salt = crypto.getRandomValues(new Uint8Array(16)), nonce = crypto.getRandomValues(new Uint8Array(12))) {
  const s = await fp(me.pub), r = await fp(peerPub), ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce, additionalData: aad(chatId, s, r) }, await aesKey(me, peerPub, salt, chatId), enc.encode(text)));
  return `${LABEL}\n${MSG_START}1.${s}.${r}.${b64u(cat(salt, nonce, ct))}${END}`; }
export const parseMsg = c => { const t = String(c ?? ''), i = t.indexOf(MSG_START); if (i < 0) return null; const e = t.indexOf(END, i); if (e < 0) return null; const h = t.slice(i + MSG_START.length, e).split('.'); if (h.length !== 4 || h[0] !== '1') return null; return { s: h[1], r: h[2], data: h[3] }; };
export const isMsg = c => !!c && String(c).includes(MSG_START);
/** keys: Map<fp, pubRaw> aller bekannten Schlüssel des Gegenübers in diesem Chat. Wirft bei fehlendem Schlüssel / Manipulation. */
export async function decrypt(me, keys, chatId, content) {
  const m = parseMsg(content); if (!m) throw new Error('kein E2E-Format'); const mine = await fp(me.pub); let peer;
  if (m.s === mine) peer = keys.get(m.r); else if (m.r === mine) peer = keys.get(m.s); else throw new Error('Nachricht ist für einen anderen Schlüssel');
  if (!peer) throw new Error('Schlüssel des Gegenübers unbekannt'); const raw = unb64u(m.data); if (raw.length < 16 + 12 + 16) throw new Error('zu kurz');
  return dec.decode(await subtle.decrypt({ name: 'AES-GCM', iv: raw.subarray(16, 28), additionalData: aad(chatId, m.s, m.r) }, await aesKey(me, peer, raw.subarray(0, 16), chatId), raw.subarray(28))); }
/** Schlüsselankündigung im Hilfs-Chat: flag 1 = „ich möchte verschlüsselt schreiben“, 0 = beendet */
export const keyMsg = (pub, flag) => `${KEY_START}1.${b64u(pub)}.${flag ? 1 : 0}${END}`;
export const parseKey = c => { const t = String(c ?? ''), i = t.indexOf(KEY_START); if (i < 0) return null; const e = t.indexOf(END, i); if (e < 0) return null; const h = t.slice(i + KEY_START.length, e).split('.'); if (h.length !== 3 || h[0] !== '1') return null; try { const pub = unb64u(h[1]); if (pub.length !== 65 || pub[0] !== 4) return null; return { pub, flag: h[2] === '1' }; } catch (e) { return null; } };
/** Sicherung der Identität (nur mit exportierbarem PKCS8 – z. B. aus der Android-App): Passwort → PBKDF2-SHA256 (200 000) → AES-GCM. Format: MSDFKEY1.<salt>.<nonce>.<ct> */
export async function importBackup(text, pass) { const [tag, s, n, c] = String(text).trim().split('.'); if (tag !== 'MSDFKEY1') throw new Error('Kein Schlüssel-Backup'); const k = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: unb64u(s), iterations: 200000 }, await subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
  let p; try { p = new Uint8Array(await subtle.decrypt({ name: 'AES-GCM', iv: unb64u(n) }, k, unb64u(c))); } catch (e) { throw new Error('Passwort falsch oder Backup beschädigt'); } const pubLen = p[0]; return importIdentity(p.subarray(1 + pubLen), p.subarray(1, 1 + pubLen)); }
export async function backupFor(pkcs8, pub, pass, salt = crypto.getRandomValues(new Uint8Array(16)), nonce = crypto.getRandomValues(new Uint8Array(12))) { const k = await subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 200000 }, await subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveKey']), { name: 'AES-GCM', length: 256 }, false, ['encrypt']);
  return `MSDFKEY1.${b64u(salt)}.${b64u(nonce)}.${b64u(new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv: nonce }, k, cat(Uint8Array.of(pub.length), pub, pkcs8))))}`; }

