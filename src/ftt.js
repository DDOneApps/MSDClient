/* Datei-als-Text (FTT v1) – kompatibel mit der Android-App „MeineSchule Expressive“. Spezifikation: docs/file-to-text.md im Repo reversemsd.
   20 Bit je Unicode-Zeichen (U+0000–U+D7FF, U+E000–U+1007FF), Container: Länge(4)·Namenslänge(1)·Name·Daten·CRC32(4). Keine Abhängigkeiten. */
export const START = '⟦MSDF:', HEAD_END = '⟧', END = '⟦/MSDF⟧', REF_START = '⟦MSDF-REF:', SHADOW_PREFIX = '⟦MSDF-CH:';
export const MAX_PARTS = 5000, DEF_PART_CP = 1500, DEF_MAX_MB = 20;
/* „Wenig Daten“-Modus: 87 ASCII-Zeichen (0x21–0x7E ohne " & ' + < > \), je 3 Zeichen = 19 Bit; Header-Feld „.a“ */
const ALPHA = Array.from({ length: 94 }, (_, i) => String.fromCharCode(0x21 + i)).filter(c => !'"&\'+<>\\'.includes(c)).join(''), ALPHA_IDX = new Int16Array(128).fill(-1); for (let i = 0; i < ALPHA.length; i++) ALPHA_IDX[ALPHA.charCodeAt(i)] = i;
const toCp = v => (v < 0xD800 ? v : v + 0x800), fromCp = cp => (cp < 0xD800 ? cp : (cp >= 0xE000 && cp - 0x800 < (1 << 20) ? cp - 0x800 : -1));
let T; export const crc32 = (b, from = 0, to = b.length) => { if (!T) { T = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xEDB88320 : c >>> 1; T[n] = c >>> 0; } } let c = 0xFFFFFFFF; for (let i = from; i < to; i++) c = T[(c ^ b[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const cpStr = (a, from, to) => { let s = ''; for (let i = from; i < to; i += 8192) s += String.fromCodePoint.apply(null, a.subarray(i, Math.min(to, i + 8192))); return s; };

export const estimateParts = (dataBytes, nameBytes, partCp) => Math.max(1, Math.ceil(((9 + Math.min(nameBytes, 200) + dataBytes) * 8 + 19) / 20 / Math.max(1, partCp)));
/* v2: Namenslängen-Byte 0xFE, dann Flags (Bit 0 = Deflate roh), Namenslänge, Name, gespeicherte Daten. Nur wenn es sich lohnt – sonst bleibt es das alte v1-Format. */
const V2 = 0xFE, FLAG_DEFLATE = 1, MAX_INFLATED = 512 * 1024 * 1024;
const pipe = async (bytes, stream, limit = Infinity) => { const r = new Blob([bytes]).stream().pipeThrough(stream).getReader(), out = []; let n = 0; for (;;) { const { done, value } = await r.read(); if (done) break; n += value.length; if (n > limit) { r.cancel(); throw new Error('zu groß'); } out.push(value); } const res = new Uint8Array(n); let o = 0; for (const c of out) { res.set(c, o); o += c.length; } return res; };
/** Rohdaten → { data, deflated }; komprimiert nur, wenn mindestens 3 % (und 16 Byte) gespart werden. Ohne CompressionStream bleibt es unkomprimiert. */
export async function pack(data) { if (data.length < 64 || typeof CompressionStream === 'undefined') return { data, deflated: false }; try { const z = await pipe(data, new CompressionStream('deflate-raw')); if (z.length < data.length * 0.97 && z.length <= data.length - 16) return { data: z, deflated: true }; } catch (e) { } return { data, deflated: false }; }
/** Ergebnis von assemble() fertigstellen (entpackt bei Bedarf). */
export async function unpack(r) { if (r.state !== 'done' || !r.deflated) return r; try { return { ...r, data: await pipe(r.data, new DecompressionStream('deflate-raw'), MAX_INFLATED), deflated: false }; } catch (e) { return { state: 'broken' }; } }
export function encode(name, data, partCp = DEF_PART_CP, id = null, deflated = false, fewBytes = false) {
  let nb = new TextEncoder().encode(name); if (nb.length > 200) nb = nb.slice(0, 200);
  const h = deflated ? 7 : 5, all = new Uint8Array(h + 4 + nb.length + data.length), dv = new DataView(all.buffer);
  dv.setUint32(0, data.length); if (deflated) { all[4] = V2; all[5] = FLAG_DEFLATE; all[6] = nb.length; } else all[4] = nb.length; all.set(nb, h); all.set(data, h + nb.length); dv.setUint32(all.length - 4, crc32(all, 0, all.length - 4));
  id = id || Array.from(crypto.getRandomValues(new Uint8Array(6)), b => 'abcdefghijklmnopqrstuvwxyz0123456789'[b % 36]).join('');
  if (fewBytes) { const sb = []; let buf = 0, bits = 0; const put = v => { sb.push(ALPHA[Math.floor(v / 7569)], ALPHA[Math.floor(v / 87) % 87], ALPHA[v % 87]); };
    for (let i = 0; i < all.length; i++) { buf = (buf << 8) | all[i]; bits += 8; while (bits >= 19) { put((buf >>> (bits - 19)) & 0x7FFFF); bits -= 19; buf &= (1 << bits) - 1; } } if (bits > 0) put((buf << (19 - bits)) & 0x7FFFF);
    const size = Math.max(3, Math.floor(Math.max(3, partCp) / 3) * 3), total = Math.max(1, Math.ceil(sb.length / size)), out = []; for (let i = 0; i < total; i++) out.push(`${START}${id}.${i + 1}.${total}.a${HEAD_END}${sb.slice(i * size, (i + 1) * size).join('')}${END}`); return out; }
  const cps = new Uint32Array(Math.ceil(all.length * 8 / 20)); let n = 0, buf = 0, bits = 0;
  for (let i = 0; i < all.length; i++) { buf = (buf << 8) | all[i]; bits += 8; while (bits >= 20) { cps[n++] = toCp((buf >>> (bits - 20)) & 0xFFFFF); bits -= 20; buf &= (1 << bits) - 1; } }
  if (bits > 0) cps[n++] = toCp((buf << (20 - bits)) & 0xFFFFF);
  const size = Math.max(1, partCp), total = Math.max(1, Math.ceil(n / size)), out = [];
  for (let i = 0; i < total; i++) out.push(`${START}${id}.${i + 1}.${total}${HEAD_END}${cpStr(cps, i * size, Math.min(n, (i + 1) * size))}${END}`);
  return out;
}
export function parsePart(content) {
  const t = String(content ?? '').trim(); if (!t.startsWith(START) || !t.endsWith(END)) return null;
  const he = t.indexOf(HEAD_END, START.length); if (he < 0) return null;
  const h = t.slice(START.length, he).split('.'); if (h.length !== 3 && !(h.length === 4 && h[3] === 'a')) return null;
  const idx = parseInt(h[1], 10), total = parseInt(h[2], 10); if (!(idx >= 1 && total >= 1 && idx <= total)) return null;
  return { id: h[0], idx, total, payload: t.slice(he + 1, t.length - END.length), ascii: h.length === 4 };
}
export function assemble(parts) {
  const total = parts[0].total, by = new Map(parts.map(p => [p.idx, p]));
  if (by.size < total) return { state: 'missing', have: by.size, total };
  const ascii = !!parts[0].ascii, w = ascii ? 19 : 20; let cap = 0; for (const p of by.values()) cap += p.payload.length; const out = new Uint8Array(Math.ceil(cap * 20 / 8) + 8); let o = 0, buf = 0, bits = 0, tri = 0, tn = 0;
  const push = v => { buf = (buf << w) | v; bits += w; while (bits >= 8) { out[o++] = (buf >>> (bits - 8)) & 0xFF; bits -= 8; buf &= (1 << bits) - 1; } };
  for (let i = 1; i <= total; i++) { const p = by.get(i); if (!p || !!p.ascii !== ascii) return { state: 'broken' };
    if (ascii) { for (let k = 0; k < p.payload.length; k++) { const c = p.payload.charCodeAt(k), d = c < 128 ? ALPHA_IDX[c] : -1; if (d < 0) return { state: 'broken' }; tri = tri * 87 + d; if (++tn === 3) { if (tri >= 1 << 19) return { state: 'broken' }; push(tri); tri = 0; tn = 0; } } }
    else for (const ch of p.payload) { const v = fromCp(ch.codePointAt(0)); if (v < 0) return { state: 'broken' }; push(v); } }
  if (tn) return { state: 'broken' };
  if (o < 9) return { state: 'broken' };
  const dv = new DataView(out.buffer), len = dv.getUint32(0), v2 = out[4] === V2; if (v2 && o < 12) return { state: 'broken' };
  const flags = v2 ? out[5] : 0, nl = v2 ? out[6] : out[4], hdr = (v2 ? 7 : 5) + nl, end = hdr + len;
  if (nl > 200 || end + 4 > o || crc32(out, 0, end) !== dv.getUint32(end)) return { state: 'broken' };
  return { state: 'done', name: new TextDecoder().decode(out.subarray(hdr - nl, hdr)), data: out.slice(hdr, end), deflated: !!(flags & FLAG_DEFLATE) };
}
export const shadowName = id => SHADOW_PREFIX + String(id).toLowerCase() + HEAD_END;
export const shadowMainId = name => { const t = String(name ?? '').trim(); return t.startsWith(SHADOW_PREFIX) && t.endsWith(HEAD_END) ? t.slice(SHADOW_PREFIX.length, -1).toLowerCase() || null : null; };
export const refMessage = (id, total, bytes, name) => `📦 ${name} (${Math.floor(bytes / 1024) + 1} KB) – Datei als Text\n${REF_START}${id}.${total}.${bytes}.${encodeURIComponent(name).replace(/[!'()*~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())}${HEAD_END}`;
export function parseRef(content) {
  const c = String(content ?? ''), s = c.indexOf(REF_START); if (s < 0) return null; const e = c.indexOf(HEAD_END, s); if (e < 0) return null;
  const h = c.slice(s + REF_START.length, e).split('.'); if (h.length < 4) return null; const total = parseInt(h[1], 10), bytes = parseInt(h[2], 10); if (isNaN(total) || isNaN(bytes)) return null;
  let name = h.slice(3).join('.'); try { name = decodeURIComponent(name.replace(/\+/g, '%20')); } catch (_) { }
  return { id: h[0], total, bytes, name };
}
export const isFileMessage = c => !!c && (String(c).trimStart().startsWith(START) || String(c).includes(REF_START));
/** Kurztext für Chat-Liste, Zitate und Benachrichtigungen (nie den Rohmarker zeigen). */
export const teaser = c => { const s = String(c ?? ''); if (s.includes(REF_START)) { const r = parseRef(s); return r ? `📦 ${r.name}` : '📦 Datei als Text'; } return s.trimStart().startsWith(START) ? '📦 Datei als Text (Teil)' : s; };
