import { webcrypto } from 'node:crypto'; import assert from 'node:assert'; globalThis.crypto ??= webcrypto;
import * as E from '../src/e2e.js';
const V = {"aPkcs8": "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQgcDpJYoA2UZ59E5mEx4TyUj7a-Ash5OG_TUO5l6b2NGehRANCAAQc6nGhmGILLSzCyHcPRAdYF2RmJ9g_0-j2BR2OMyi0ajLD219wFH962r6Npt6zqhvHMidjQgbyaEadiU-XsE8k", "aPub": "BBzqcaGYYgstLMLIdw9EB1gXZGYn2D_T6PYFHY4zKLRqMsPbX3AUf3ravo2m3rOqG8cyJ2NCBvJoRp2JT5ewTyQ", "bPkcs8": "MIGHAgEAMBMGByqGSM49AgEGCCqGSM49AwEHBG0wawIBAQQg86CXVldJeLHCxW2TmEzKNcXV-7GiOQq0XBfekyechXehRANCAATa2HmOW4zlmn2ZNY9UrYMLEQZKb7lu-U6uSjDWIKTgChX-8toD2ltmIAlfYyprZNLRrKnJDoOpZ4vvZONQOquy", "bPub": "BNrYeY5bjOWafZk1j1StgwsRBkpvuW75Tq5KMNYgpOAKFf7y2gPaW2YgCV9jKmtk0tGsqckOg6lni-9k41A6q7I", "msg": "🔒 Verschlüsselte Nachricht\n⟦MSDF-E2E:1.alJnVI3l.h8jnxuD5.AAECAwQFBgcICQoLDA0OD2RlZmdoaWprbG1ub7E53aIkKPEkpCupGZMzXgjMYow8pExJwiBsgMW_XqjtI7aB⟧", "bk": "MSDFKEY1.AAECAwQFBgcICQoLDA0ODw.ZGVmZ2hpamtsbW5v.c6MkxhWUO8zC_9YGMcW2UtKUgI-XGaMn59_u9R2eoCcJ13o2ZuSvtR4s6QnD6YEzHAga0ItwxjQe9nY4U54ltmPdeX5L0yEx_dN22GRM2it3sjOxgSNq9WxI_ak0UCwJqo_OoywHmvvwq6ZjMfbaHLKvC7Q52s4sURMOCWqkcKQxmD8brwomiaPgXbMJbiCcwSXyWNEwePzb3riaqgq_eupWKGt4pKnpoNWz6huskZmaJXEbVyML2Yi-I0AwJr21aYnE2HvdRgsdysE42XN1AXQuFJfe00qThP9Iqw", "safety": "2588 FD5D 023C 263B 3659 FD81", "fpA": "alJnVI3l"};
const A = await E.importIdentity(E.unb64u(V.aPkcs8), E.unb64u(V.aPub)), B = await E.importIdentity(E.unb64u(V.bPkcs8), E.unb64u(V.bPub));
const fa = await E.fp(A.pub), fb = await E.fp(B.pub); assert.equal(fa, V.fpA);
// Vektor: von A an B, mit festem Salt/Nonce – B und A müssen entschlüsseln können, Ausgabe muss exakt stimmen
const salt = Uint8Array.from({ length: 16 }, (_, i) => i), nonce = Uint8Array.from({ length: 12 }, (_, i) => 100 + i);
assert.equal(await E.encrypt(A, B.pub, 'AB12-cd', 'Hallo Welt ✓ 😀', salt, nonce), V.msg);
assert.equal(await E.decrypt(B, new Map([[fa, A.pub]]), 'ab12-CD', V.msg), 'Hallo Welt ✓ 😀');
assert.equal(await E.decrypt(A, new Map([[fb, B.pub]]), 'AB12-cd', V.msg), 'Hallo Welt ✓ 😀');   // Absender kann eigene Nachricht lesen
await assert.rejects(E.decrypt(B, new Map([[fa, A.pub]]), 'anderer-chat', V.msg));              // an Chat gebunden
await assert.rejects(E.decrypt(B, new Map(), 'ab12-cd', V.msg));                                 // Schlüssel unbekannt
const bad = V.msg.slice(0, -8) + (V.msg.slice(-8, -7) === 'A' ? 'B' : 'A') + V.msg.slice(-7); await assert.rejects(E.decrypt(B, new Map([[fa, A.pub]]), 'ab12-cd', bad)); // manipuliert
assert.equal(await E.safety(A.pub, B.pub), V.safety); assert.equal(await E.safety(B.pub, A.pub), V.safety);
const k = E.parseKey(E.keyMsg(A.pub, true)); assert(k.flag && E.b64u(k.pub) === V.aPub); assert.equal(E.parseKey('⟦MSDF-KEY:1.AAAA.1⟧'), null);
const x = await E.encrypt(A, B.pub, 'c1', 'x'.repeat(5000)); assert.equal((await E.decrypt(B, new Map([[fa, A.pub]]), 'c1', x)).length, 5000); assert(E.isMsg(x) && !E.isMsg('hallo'));
const imp = await E.importBackup(V.bk, 'geheim'); assert.equal(await E.fp(imp.pub), fa); await assert.rejects(E.importBackup(V.bk, 'falsch'));
assert.equal(await E.decrypt(B, new Map([[fa, A.pub]]), 'ab12-cd', await E.encrypt(imp, B.pub, 'ab12-cd', 'aus Backup')), 'aus Backup');
console.log('e2e ok');
