import * as F from '../src/ftt.js'; import assert from 'node:assert';
globalThis.crypto ??= (await import('node:crypto')).webcrypto;
const hex = s => [...s.split('⟧')[1].replace('⟦/MSDF', '')].map(c => c.codePointAt(0).toString(16)).join(' ');
const v1 = F.encode('hallo.txt', new TextEncoder().encode('Hello'), 1500, 'abc123'); assert.equal(v1.length, 1); assert.equal(hex(v1[0]), '0 509 68e16 c746f 2ef47 87c48 65ec6 c77f1 57020 60800');
const v2 = F.encode('a.bin', Uint8Array.from({ length: 10 }, (_, i) => i), 5, 'zz9'); assert.equal(v2.length, 2); assert.equal(hex(v2[0]), '0 a05 61ae6 2716e 10'); assert.equal(hex(v2[1]), '20b04 5060 71009 c60a1 11b00');
const r = F.parseRef(F.refMessage('abc123', 7, 12345, 'Mein Bild.v2 (1).png')); assert.deepEqual(r, { id: 'abc123', total: 7, bytes: 12345, name: 'Mein Bild.v2 (1).png' });
assert.equal(F.refMessage('abc123', 7, 12345, 'Mein Bild.v2 (1).png').split('\n')[1], '⟦MSDF-REF:abc123.7.12345.Mein%20Bild.v2%20%281%29.png⟧'); assert.equal(F.parseRef('⟦MSDF-REF:abc123.7.12345.Mein+Bild.v2+%281%29.png⟧').name, 'Mein Bild.v2 (1).png');
assert.equal(F.shadowMainId(F.shadowName('AB12-CD')), 'ab12-cd'); assert.equal(F.shadowMainId('Klasse 10c'), null);
for (const n of [0, 1, 2, 3, 4, 5, 9, 10, 11, 100, 3749, 3750, 3751, 20000, 300000]) { const d = new Uint8Array(n); crypto.getRandomValues(d.subarray(0, Math.min(n, 65536))); if (n > 5) d.fill(255, 3, 3 + Math.min(n - 3, 50)); const m = F.encode('ä ö.bin', d, 1500).map(F.parsePart).reverse(); const a = F.assemble(m); assert.equal(a.state, 'done'); assert.equal(a.name, 'ä ö.bin'); assert.deepEqual(a.data, d); }
const all = Uint8Array.from({ length: 256 }, (_, i) => i); assert.deepEqual(F.assemble(F.encode('x', all, 7).map(F.parsePart)).data, all);
const m = F.encode('a', new Uint8Array(50), 20).map(F.parsePart); assert.equal(F.assemble(m.slice(1)).state, 'missing'); m[0].payload = 'x' + m[0].payload.slice(1); assert.equal(F.assemble(m).state, 'broken');
const big = new Uint8Array(5e6); crypto.getRandomValues(big.subarray(0, 65536)); console.time('5MB'); const bm = F.encode('b', big, 200000); const ba = F.assemble(bm.map(F.parsePart)); console.timeEnd('5MB'); assert.equal(ba.state, 'done'); assert.equal(F.estimateParts(5e6, 1, 200000), bm.length);
const V3 = [0x0,0x16fe,0x1057,0x23674,0x78f4f,0x350cd,0xca49d,0x75908,0x504d2,0x95954,0xf098e,0x59472,0x68a0,0x308de,0x4baf8,0x20800], p3 = { id: 'v3', idx: 1, total: 1, payload: String.fromCodePoint(...V3) }; const r3 = await F.unpack(F.assemble([p3])); assert.equal(r3.state, 'done'); assert.equal(r3.name, 'r.txt'); assert.equal(new TextDecoder().decode(r3.data), 'Hello, Welt! '.repeat(50));
const txt = new TextEncoder().encode('Lorem ipsum dolor sit amet. '.repeat(2000)), pk = await F.pack(txt); assert(pk.deflated && pk.data.length < txt.length / 5);
const back = await F.unpack(F.assemble(F.encode('t.txt', pk.data, 1500, null, true).map(F.parsePart))); assert.deepEqual(back.data, txt);
const rnd = new Uint8Array(5000); crypto.getRandomValues(rnd); assert.equal((await F.pack(rnd)).deflated, false);
assert.equal((await F.unpack({ state: 'done', deflated: true, data: new Uint8Array([1, 2, 3]) })).state, 'broken');
assert.equal(F.encode('hallo.txt', new TextEncoder().encode('Hello'), 1500, 'abc123', false, true)[0], '⟦MSDF:abc123.1.1.a⟧!!!!%e?Grbb^ig!5@j.,ZMA8iA2(H)⟦/MSDF⟧');
for (const n of [0, 1, 2, 3, 9, 10, 100, 3749, 20000, 70000]) { const d = new Uint8Array(n); crypto.getRandomValues(d.subarray(0, Math.min(n, 65536))); if (n > 5) d.fill(255, 2, Math.min(n, 40)); const ps = F.encode('ä.bin', d, 100, null, false, true).map(F.parsePart).reverse(); assert(ps.every(p => p.ascii && p.payload.length % 3 === 0)); const r = F.assemble(ps); assert.equal(r.state, 'done'); assert.deepEqual(r.data, d); }
assert.equal(F.assemble([F.parsePart('⟦MSDF:abc123.1.1.a⟧!!!!%e?Grbb^ig!5"j.,ZMA8iA2(H)⟦/MSDF⟧')]).state, 'broken'); assert.equal(F.parsePart('⟦MSDF:a.1.1.x⟧!⟦/MSDF⟧'), null);
console.log('ok');
