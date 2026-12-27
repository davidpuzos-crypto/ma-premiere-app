// La photo d'un membre (portraits.js), sans navigateur : ce qu'on accepte de la base, ce qu'on y écrit, et quand on la relit.
//   node tests/portraits.test.mjs
import assert from 'node:assert/strict';
import { jpegSize, readPortrait, createPortraits, MAX_TEXT } from '../portraits.js';

let passed = 0;
const test = async (name, fn) => { try { await fn(); passed++; } catch (e) { console.error(`❌ ${name}\n${e.stack}`); process.exit(1); } };
const b64 = u8 => Buffer.from(u8).toString('base64');

/** Un JPEG réduit à ses marques : début, un bloc quelconque, la taille, la fin. */
const jpeg = (w, h, { sof = 0xC0, app = 16, tail = 40 } = {}) => Uint8Array.from([
  0xFF, 0xD8,
  0xFF, 0xE0, app >> 8, app & 255, ...Array(app - 2).fill(0),
  0xFF, sof, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
  0xFF, 0xDA, ...Array(tail).fill(7), 0xFF, 0xD9,
]);

await test('jpegSize : la taille annoncée, ou null', () => {
  assert.deepEqual(jpegSize(jpeg(256, 256)), { w: 256, h: 256 });
  assert.deepEqual(jpegSize(jpeg(1024, 300, { sof: 0xC2, app: 700 })), { w: 1024, h: 300 }, 'progressif, avec un long bloc devant');
  assert.equal(jpegSize(jpeg(256, 256, { sof: 0xC4 })), null, 'une table n\'est pas une taille');
  for (const b of [null, undefined, new Uint8Array(), Uint8Array.from([0xFF, 0xD8]), Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])]) assert.equal(jpegSize(b), null);
  // Des longueurs qui mentent ne font ni boucler ni sortir du fichier
  assert.equal(jpegSize(Uint8Array.from([0xFF, 0xD8, 0xFF, 0xE0, 0xFF, 0xFF, 0, 0, 0, 0, 0, 0, 0, 0])), null);
  assert.equal(jpegSize(Uint8Array.from([0xFF, 0xD8, ...Array(40).fill([0xFF, 0xE1, 0, 0]).flat()])), null);
});

await test('readPortrait : un petit JPEG, rien d\'autre', () => {
  assert.deepEqual([...readPortrait({ v: 1, b: b64(jpeg(256, 256)) })], [...jpeg(256, 256)]);
  const no = [null, undefined, {}, { b: '' }, { b: 12 }, { b: b64('<svg onload="x()"/>') }, { b: '/9j/pas du base 64 !' }, { b: `${b64(jpeg(256, 256))}"><script>` },
    { b: b64(jpeg(1025, 256)) }, { b: b64(jpeg(256, 0)) }, { b: b64(Uint8Array.from([0x47, 0x49, 0x46, 0x38])) }, { b: b64(jpeg(256, 256, { tail: MAX_TEXT })) }];
  no.forEach((d, i) => assert.equal(readPortrait(d), null, `cas ${i}`));
});

/** Une base de poche : { chemin : document }, et le journal de ce qui est lu et écrit. */
function pocket(data = {}, { cache = {}, refuse = () => false } = {}) {
  const log = [];
  const snap = d => ({ exists: () => d !== undefined, data: () => d });
  const denied = () => Object.assign(new Error('refusé'), { code: 'permission-denied' });
  const DEL = Symbol('champ retiré');
  const put = (p, d, merge) => { const n = { ...(merge ? data[p] : {}), ...d }; for (const k of Object.keys(n)) if (n[k] === DEL) delete n[k]; data[p] = n; };
  const check = p => { if (refuse(p)) throw denied(); };
  const fs = {
    doc: (_, ...p) => p.join('/'),
    getDocFromCache: async p => { log.push(`copie ${p}`); if (!(p in cache)) throw new Error('absent'); return snap(cache[p]); },
    getDoc: async p => { log.push(`lit ${p}`); check(p); return snap(data[p]); },
    getDocFromServer: async p => { log.push(`base ${p}`); check(p); return snap(data[p]); },
    setDoc: async (p, d, o) => { log.push(`écrit ${p}`); check(p); put(p, d, o && o.merge); },
    deleteDoc: async p => { log.push(`efface ${p}`); check(p); delete data[p]; },
    deleteField: () => DEL,
    serverTimestamp: () => 'maintenant',
    writeBatch: () => {
      const all = [];
      return {
        set: (p, d, o) => all.push([p, () => put(p, d, o && o.merge)]), update: (p, d) => all.push([p, () => put(p, d, true)]), delete: p => all.push([p, () => { delete data[p]; }]),
        commit: async () => { log.push(`ensemble ${all.map(a => a[0]).join(', ')}`); all.forEach(a => check(a[0])); all.forEach(a => a[1]()); },
      };
    },
  };
  return { fs, data, log };
}
const tick = () => new Promise(r => setTimeout(r, 5));
globalThis.URL.createObjectURL = b => `blob:${b.size}`;
globalThis.URL.revokeObjectURL = () => {};

await test('La mienne : photo, fiche et copie privée partent ensemble ; retirée, il n\'en reste rien', async () => {
  const p = pocket({ 'profiles/moi': { name: 'Moi' }, 'users/moi/social/main': { cg: 1 } });
  let stamp = 0;
  const P = createPortraits({ fs: p.fs, db: null, uid: () => 'moi', stampOf: () => stamp, shown() {}, now: () => 1000 });
  assert.equal(P.open(), false);
  assert.equal(await P.probe(), true);
  stamp = await P.save(jpeg(256, 256));
  assert.equal(stamp, 1000);
  assert.deepEqual(p.data, { 'profiles/moi': { name: 'Moi', ph: 1000 }, 'users/moi/social/main': { cg: 1, ph: 1000 }, 'portraits/moi': { v: 1000, b: b64(jpeg(256, 256)), at: 'maintenant' } });
  assert.match(P.url('moi'), /^blob:/, 'affichée sans être relue');
  // Une horloge en retard : le numéro monte quand même, sinon les autres garderaient l'ancienne
  stamp = 5000;
  assert.equal(await P.save(jpeg(200, 200)), 5001);
  await P.remove();
  assert.deepEqual(p.data, { 'profiles/moi': { name: 'Moi' }, 'users/moi/social/main': { cg: 1, ph: 0 } });
  await assert.rejects(P.save(new Uint8Array(MAX_TEXT)), /portrait-big/);
});

await test('Celle des autres : demandée une fois, relue quand son numéro change', async () => {
  const p = pocket({ 'portraits/a': { v: 7, b: b64(jpeg(256, 256)) }, 'portraits/b': { v: 1, b: 'autre chose' } });
  const stamps = { a: 7, b: 1 }, seen = [];
  const P = createPortraits({ fs: p.fs, db: null, uid: () => 'moi', stampOf: id => stamps[id] || 0, shown: id => seen.push(id) });
  assert.deepEqual([P.url('a'), P.url('a'), P.url('b'), P.url('c')], ['', '', '', '']);
  await tick();
  assert.deepEqual(seen.sort(), ['a', 'b']);
  assert.match(P.url('a'), /^blob:/);
  assert.equal(P.url('b'), '', 'pas une photo : ses initiales');
  assert.deepEqual(p.log.filter(l => l.startsWith('lit')), ['lit portraits/a', 'lit portraits/b'], 'et rien pour qui n\'en a pas');
  p.data['portraits/a'] = { v: 8, b: b64(jpeg(100, 100)) }; stamps.a = 8;
  assert.match(P.url('a'), /^blob:/, 'l\'ancienne reste le temps de lire la nouvelle');
  await tick();
  assert.equal(p.log.filter(l => l === 'lit portraits/a').length, 2);
  stamps.a = 0;
  assert.equal(P.url('a'), '', 'retirée');
});

await test('La copie de l\'appareil suffit, si c\'est le bon numéro', async () => {
  const old = { v: 7, b: b64(jpeg(256, 256)) };
  const p = pocket({ 'portraits/a': { v: 8, b: b64(jpeg(100, 100)) } }, { cache: { 'portraits/a': old } });
  const stamps = { a: 7 };
  const P = createPortraits({ fs: p.fs, db: null, uid: () => 'moi', stampOf: id => stamps[id], shown() {} });
  P.url('a'); await tick();
  assert.deepEqual(p.log, ['copie portraits/a'], 'rien demandé à la base');
  stamps.a = 8; P.url('a'); await tick();
  assert.deepEqual(p.log.slice(1), ['copie portraits/a', 'lit portraits/a']);
});

await test('Réseau coupé : redemandée plus tard. Autre compte : ce qui arrive en retard est ignoré', async () => {
  let down = true;
  const p = pocket({ 'portraits/a': { v: 7, b: b64(jpeg(256, 256)) } }, { refuse: () => down });
  const seen = [];
  const P = createPortraits({ fs: p.fs, db: null, uid: () => 'moi', stampOf: () => 7, shown: id => seen.push(id) });
  P.url('a'); await tick();
  assert.deepEqual([P.url('a'), seen], ['', []]);
  await tick(); down = false;
  P.url('a'); await tick();
  assert.deepEqual([seen, /^blob:/.test(P.url('a'))], [['a'], true]);
  P.reset(); seen.length = 0;
  P.url('a'); P.reset(); await tick();
  assert.deepEqual(seen, [], 'le compte a changé entre-temps');
});

await test('Ses règles manquent : fermé, sans une erreur ; et quitter la promo marche quand même', async () => {
  const p = pocket({ 'profiles/moi': {} }, { refuse: x => x.startsWith('portraits/') });
  const P = createPortraits({ fs: p.fs, db: null, uid: () => 'moi', stampOf: () => 0, shown() {} });
  assert.equal(await P.probe(), false);
  assert.equal(P.open(), false);
  await P.wipe();
  await assert.rejects(P.save(jpeg(256, 256)));
  assert.deepEqual(p.data, { 'profiles/moi': {} }, 'ni numéro sur la fiche, ni moitié de photo');
});

await test('Ma fiche et ma copie ne disent pas la même chose : la base tranche', async () => {
  const cases = [
    // [ce que dit la fiche, ma copie, la base, numéro gardé, ma copie après]
    [0, 9, { v: 9 }, 9, 9],           // réécrite par une ancienne version du site
    [0, 9, undefined, 0, 0],          // retirée par la modération
    [12, 9, { v: 12 }, 12, 12],       // changée sur un autre appareil
    [9, 9, { v: 9 }, 9, 9],
    [0, 0, undefined, 0, undefined],
  ];
  for (const [said, kept, there, want, after] of cases) {
    const p = pocket({ 'users/moi/social/main': kept ? { ph: kept } : {}, ...(there ? { 'portraits/moi': there } : {}) });
    const P = createPortraits({ fs: p.fs, db: null, uid: () => 'moi', stampOf: () => said, shown() {} });
    assert.equal(await P.settle(said, kept), want, `fiche ${said}, copie ${kept}`);
    await tick();
    assert.equal(p.data['users/moi/social/main'].ph, after);
  }
  // Sans réponse, ma copie fait foi
  const q = pocket({ 'users/moi/social/main': { ph: 9 } }, { refuse: x => x.startsWith('portraits/') });
  assert.equal(await createPortraits({ fs: q.fs, db: null, uid: () => 'moi', stampOf: () => 0, shown() {} }).settle(0, 9), 9);
});

console.log(`✅ portraits : ${passed} essais`);
