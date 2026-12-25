// La liaison avec Zotero (zotero.js), contre une bibliothèque simulée. Lancé par core.test.mjs, ou seul : node tests/zotero.test.mjs
import assert from 'node:assert/strict';
import { describe } from '../bib.js';
import * as Z from '../zotero.js';
import stub from './stubs/zotero.cjs';

const { createZoteroApi, someRefs } = stub;
const KEY = 'EssaiSansValeur123456789';

/** Un appareil, avec ou sans compte : store garde ce qui survit à un rechargement. */
function device(api, { store = { keep: null, disk: new Map() }, cloud = new Map(), account = false, uid = 'u1' } = {}) {
  const writes = [];
  const naps = [];
  let time = Date.parse('2026-12-24T10:00:00Z');
  const z = Z.createZotero({
    uid, db: {}, inAccount: () => account, call: api.fetch,
    fs: {
      doc: (db, ...p) => p.join('/'),
      getDoc: async p => { writes.push(`lu ${p}`); return { exists: () => cloud.has(p), data: () => cloud.get(p) }; },
      setDoc: async (p, d) => { writes.push(`écrit ${p}`); cloud.set(p, structuredClone(d)); },
      deleteDoc: async p => { writes.push(`effacé ${p}`); cloud.delete(p); },
    },
    keep: { get: () => store.keep, set: v => { store.keep = v; }, del: () => { store.keep = null; } },
    disk: {
      get: async k => structuredClone(store.disk.get(k)), put: async r => { store.puts = (store.puts || 0) + 1; store.disk.set(r.k, structuredClone(r)); },
      wipe: async of => { for (const k of [...store.disk.keys()]) if (k.startsWith(of)) store.disk.delete(k); },
    },
    now: () => time, sleep: async ms => { naps.push(ms); time += ms; },
  });
  return { z, store, cloud, writes, naps, later: ms => { time += ms; } };
}
const refused = (p, code, message) => assert.rejects(p, e => { assert.equal(e.code, code); assert.equal(e.message, message === undefined ? Z.MESSAGES[code] : message); return true; });
const asked = api => api.requests.map(r => (r.query.format ? `${r.query.format}${r.query.start !== undefined ? ` ${r.query.start}` : ''}${r.query.itemKey ? ` ×${r.query.itemKey.split(',').length}` : ''}` : r.path));

/* ---------- la clé que l'on colle, et les adresses des deux gestes ---------- */
assert.equal(Z.keyIn(KEY), KEY);
assert.equal(Z.keyIn(`  ${KEY}\n`), KEY);
assert.equal(Z.keyIn(`${KEY.slice(0, 12)} \n${KEY.slice(12)}`), KEY, 'coupée en deux lignes');
assert.equal(Z.keyIn(`Votre clé : ${KEY}.`), KEY, 'collée avec ce qui l\'entoure');
for (const bad of ['', null, 'abc', KEY.slice(1), `${KEY}4`, 'https://www.zotero.org/settings/keys/new', `${KEY.slice(0, 23)}é`]) assert.equal(Z.keyIn(bad), '', String(bad));
assert.equal(new URL(Z.LOGIN_URL).host, 'www.zotero.org');
assert.deepEqual(Object.fromEntries(new URL(Z.KEY_URL).searchParams), { name: 'Le Journal de Bord', library_access: '1', notes_access: '0', write_access: '0', all_groups: 'none' }, 'lecture seule, sans les notes ni les groupes');

/* ---------- relier : ce qui peut ne pas aller ---------- */
{
  const api = createZoteroApi({ items: 3 });
  const { z, store, writes } = device(api);
  assert.equal(await z.open(), null);
  await refused(z.connect('pas une clé'), 'form');
  assert.equal(api.requests.length, 0, 'une clé mal formée ne part pas');
  await refused(z.connect('A'.repeat(24)), 'refused');
  api.down = true;
  await refused(z.connect(KEY), 'offline');
  api.down = false;
  api.access = { user: { notes: true } };
  await refused(z.connect(KEY), 'library');
  api.access = {};
  await refused(z.connect(KEY), 'library');
  assert.deepEqual([store.keep, store.disk.size, writes], [null, 0, []], 'rien n\'est gardé d\'une clé qui ne convient pas');
  api.turns.push({ status: 200, body: '<html>Bienvenue sur le wifi de la gare</html>' });
  await refused(z.connect(KEY), 'offline', Z.MESSAGES.offline);
}

/* ---------- la première lecture : par pages, avec l'avancement ---------- */
{
  const api = createZoteroApi({ items: 640 });
  api.add({ title: 'Menu.pdf' }, 'attachment');
  api.add({ title: 'Une note' }, 'note');
  const { z, store, writes } = device(api);
  const seen = [];
  const s = await z.connect(KEY, (a, b) => seen.push(Z.say.reading(a, b).replace(/\s/g, ' ')));
  assert.deepEqual([s.username, s.count, s.whole, s.reading], ['lectrice_essai', 640, true, false]);
  assert.deepEqual(seen, [100, 200, 300, 400, 500, 600, 640].map(n => `Lecture de votre bibliothèque : ${n} sur 640`));
  assert.equal(Z.say.ready(s.count).replace(/\s/g, ' '), 'C\'est prêt : 640 références.');
  assert.deepEqual(asked(api), ['/keys/current', 'csljson 0', 'csljson 100', 'csljson 200', 'csljson 300', 'csljson 400', 'csljson 500', 'csljson 600', 'versions']);
  assert.deepEqual(z.recent(2).map(r => [r.title, r.who, r.year]), [['Ce que lisent les ingénieurs, 640', 'Durieux, Paul', '1999'], ['Tenir un journal, 639', 'Caron, Élodie', '1998']], 'les derniers ajouts d\'abord, sans pièce jointe ni note');
  // La clé : dans un en-tête, et nulle part ailleurs
  for (const r of api.requests) { assert.ok(!r.url.includes(KEY)); assert.deepEqual([r.headers['zotero-api-key'], r.headers['zotero-api-version']], [KEY, '3']); }
  assert.deepEqual(JSON.parse(store.keep), { key: KEY, userID: 4242, username: 'lectrice_essai' });
  assert.deepEqual([...store.disk.keys()], ['u1|users/4242']);
  assert.ok(!JSON.stringify([...store.disk.values()].map(r => [...r.refs])).includes('résumé'), 'les résumés ne prennent pas de place');
  assert.deepEqual(writes, [], 'textes sur l\'appareil seulement : le compte n\'en sait rien');
  assert.equal(JSON.stringify(s).includes(KEY), false);

  /* ---------- plus tard, sur le même appareil : une seule question ---------- */
  const next = device(api, { store });
  api.requests.length = 0;
  store.puts = 0;
  assert.deepEqual([(await next.z.open()).count, api.requests.length], [640, 0], 'ouvrir ne demande rien à zotero.org');
  assert.equal(next.z.fresh([api.uri(api.keys()[0])]), null, 'une copie pas encore vérifiée ne corrige rien');
  assert.equal(next.z.rev(), 0);
  await next.z.refresh();
  assert.deepEqual(asked(api), ['versions'], 'rien de neuf');
  assert.equal(store.puts, 0, 'ni rien de réécrit');
  assert.ok(next.z.rev() > 0);
  // Une fiche corrigée, une nouvelle, une supprimée ; et une pièce jointe, qui ne compte pas
  const [first, second, third] = api.keys();
  api.change(second, { title: 'Titre corrigé' });
  api.remove(third);
  const added = api.add({ type: 'book', title: 'Tout juste ajouté', author: [{ family: 'Nouvel', given: 'Iris' }] });
  api.add({ title: 'scan.pdf' }, 'attachment');
  const rev = next.z.rev();
  api.requests.length = 0;
  const t = await next.z.refresh(() => assert.fail('trop peu pour en parler'));
  assert.deepEqual(asked(api), ['versions', 'csljson ×2']);
  assert.equal(t.count, 640);
  assert.equal(next.z.recent(1)[0].title, 'Tout juste ajouté');
  assert.equal(next.z.fresh([api.uri(second)]).title, 'Titre corrigé');
  assert.equal(next.z.fresh([api.uri(second).replace('4242', 'local/AbC')]).title, 'Titre corrigé', 'citée avant que Zotero ne soit relié à un compte');
  assert.equal(next.z.fresh([api.uri(third)]), null);
  assert.equal(next.z.fresh([api.uri(first).replace('4242', '999')]), null, 'la bibliothèque de quelqu\'un d\'autre');
  assert.equal(next.z.fresh(['urn:x', api.uri(added)]).title, 'Tout juste ajouté');
  assert.notEqual(next.z.rev(), rev);
  // Beaucoup de nouvelles à la fois : par cinquante
  for (const r of someRefs(120)) api.add(r);
  api.requests.length = 0;
  const steps = [];
  await next.z.refresh((a, b) => steps.push([a, b]));
  assert.deepEqual([asked(api), steps], [['versions', 'csljson ×50', 'csljson ×50', 'csljson ×20'], [[50, 120], [100, 120], [120, 120]]]);
  // Sans réseau : la copie sert, et on dit de quand elle date
  api.down = true;
  await refused(next.z.refresh(), 'old', 'Sans réseau : recherche dans la bibliothèque lue le 24 décembre.');
  assert.ok(next.z.search('nouvel').length === 1);
  api.down = false;
  api.turns.push({ status: 503, headers: { 'Retry-After': '600' } });
  await refused(next.z.refresh(), 'old', 'Zotero ne répond pas : recherche dans la bibliothèque lue le 24 décembre.');
  // Une clé supprimée sur zotero.org : on le dit, la copie sert encore
  next.later(700000);
  api.key = 'x'.repeat(24);
  await refused(next.z.refresh(), 'refused');
  assert.equal(next.z.recent(1).length, 1);
}

/* ---------- une lecture coupée reprend où elle en était ---------- */
{
  const api = createZoteroApi({ items: 450 });
  const { z, store } = device(api);
  api.turns.push(null, null, null, { cut: true });
  await refused(z.connect(KEY), 'cut');
  assert.equal(z.recent(500).length, 200, 'ce qui est lu sert déjà');
  api.add({ type: 'book', title: 'Ajouté entre deux' });                       // décale les pages suivantes d'un rang
  const next = device(api, { store });
  const s = await next.z.open();
  assert.deepEqual([s.count, s.whole], [200, false]);
  api.requests.length = 0;
  await next.z.refresh();
  assert.deepEqual(asked(api), ['csljson 200', 'csljson 300', 'csljson 400', 'versions', 'csljson ×1']);
  assert.equal(next.z.recent(1000).length, 451, 'aucune ne manque, aucune n\'est en double');
  assert.equal(next.z.recent(1)[0].title, 'Ajouté entre deux');
}

/* ---------- Zotero demande d'attendre ---------- */
{
  const api = createZoteroApi({ items: 250 });
  const { z, naps } = device(api);
  api.turns.push(null, { status: 429, headers: { 'Retry-After': '7' } }, null, { status: 500 });
  assert.equal((await z.connect(KEY)).count, 250);
  assert.deepEqual(naps, [7000, 2000], 'on attend le temps demandé, puis on reprend');
  api.turns.push({ status: 500 }, { status: 500 }, { status: 500 });
  await refused(z.refresh(), 'old', 'Zotero ne répond pas : recherche dans la bibliothèque lue le 24 décembre.');
}

/* ---------- une bibliothèque vide, puis qui se remplit ---------- */
{
  const api = createZoteroApi({ items: 0, version: 0 });
  const { z } = device(api);
  const s = await z.connect(KEY);
  assert.deepEqual([s.count, Z.say.ready(0)], [0, Z.MESSAGES.empty]);
  api.add({ type: 'book', title: 'Le premier' });
  assert.equal((await z.refresh()).count, 1);
  assert.equal(Z.say.ready(1), 'C\'est prêt : 1 référence.');
  // Zotero vient d'être synchronisé, d'un coup, et la lecture se coupe : comme une première fois, ce qui est lu reste, et la suite reprend là
  const big = createZoteroApi({ items: 0 });
  const next = device(big).z;
  await next.connect(KEY);
  for (const r of someRefs(260)) big.add(r);
  big.turns.push(null, { cut: true });
  await refused(next.refresh(), 'cut');
  assert.deepEqual([(await next.open()).count, (await next.open()).whole], [100, false]);
  big.requests.length = 0;
  assert.equal((await next.refresh()).count, 260);
  assert.deepEqual(asked(big), ['csljson 100', 'csljson 200', 'versions']);
}

/* ---------- deux lectures demandées à la fois ; oublier, ou changer de clé, pendant une lecture ---------- */
{
  const api = createZoteroApi({ items: 300 });
  const { z, store } = device(api);
  await z.connect(KEY);
  api.requests.length = 0;
  const [a, b] = await Promise.all([z.refresh(), z.refresh()]);
  assert.deepEqual([a.count, b.count, api.requests.length], [300, 300, 1]);
  api.slow = 5;
  api.add({ type: 'book', title: 'Un de plus' });
  const late = z.refresh().then(() => 'lue', e => e.code);
  await z.forget();
  assert.equal(await late, 'gone');
  assert.deepEqual([store.keep, store.disk.size, z.recent().length, z.search('ponts').length], [null, 0, 0, 0], 'rien ne revient après l\'oubli');
  // … mais les sources déjà citées se cherchent toujours, sans bibliothèque
  const cited = { title: 'Les ponts', item: { id: 'x', uris: ['http://zotero.org/users/4242/items/PONTS234'], itemData: { type: 'book', title: 'Les ponts' } } };
  assert.deepEqual(z.search('ponts', [cited]), [cited]);
  assert.equal(await z.open(), null);
  const other = createZoteroApi({ items: 2, userID: 77, key: 'Z'.repeat(24), username: 'autre' });
  const two = device({ fetch: (u, i) => (i.headers['Zotero-API-Key'] === KEY ? api : other).fetch(u, i) }, { store });
  const p = two.z.connect(KEY).then(() => 'lue', e => e.code);
  while (!store.keep) await new Promise(r => setTimeout(r, 2));
  const n = await two.z.connect('Z'.repeat(24));
  assert.deepEqual([await p, n.username, n.count], ['gone', 'autre', 2]);
  assert.deepEqual([...store.disk.keys()], ['u1|users/77']);
}

/* ---------- la clé dans le compte, si les textes y sont ---------- */
{
  const api = createZoteroApi({ items: 5 });
  const cloud = new Map();
  const path = 'users/u1/private/zotero';
  const one = device(api, { cloud, account: true });
  await one.z.connect(KEY);
  assert.deepEqual([cloud.get(path).key, Object.keys(cloud.get(path)).sort()], [KEY, ['at', 'key', 'userID', 'username', 'v']]);
  // Un autre appareil la trouve, une seule fois ; la bibliothèque, elle, se lit sur zotero.org
  const two = device(api, { cloud, account: true });
  assert.deepEqual([(await two.z.open()).count, two.writes], [0, [`lu ${path}`]]);
  assert.equal((await two.z.refresh()).count, 5);
  const again = device(api, { cloud, account: true, store: two.store });
  assert.equal((await again.z.open()).count, 5);
  assert.deepEqual(again.writes, []);
  // Un document illisible dans le compte n'est pas une clé
  cloud.set(path, { key: 'court', userID: 'x' });
  assert.equal(await device(api, { cloud, account: true }).z.open(), null);
  // Oublier : l'appareil et le compte ; et quand la personne choisit de tout garder sur l'appareil, la clé quitte le compte
  await one.z.keepInAccount();
  await one.z.forget();
  await new Promise(r => setTimeout(r));
  assert.deepEqual([cloud.size, one.store.keep, one.store.disk.size], [0, null, 0]);
  const gone = device(api, { cloud, store: two.store });
  await gone.z.open();
  cloud.set(path, { key: KEY, userID: 4242 });
  gone.z.keepInAccount();
  assert.equal(cloud.size, 0);
  // Un autre compte sur le même appareil n'y a pas accès
  assert.equal(await device(api, { uid: 'u2' }).z.open(), null);
}

/* ---------- chercher ---------- */
{
  const refs = [
    { type: 'book', title: 'Les câbles porteurs', author: [{ family: 'Lefèvre', given: 'Anne' }], issued: { 'date-parts': [['2019']] }, publisher: 'Éditions du Lac' },
    { type: 'article-journal', title: 'Lefebvre et la ville', author: [{ family: 'Martin', given: 'Paul' }, { family: 'Roux', given: 'Lina' }], issued: { raw: 'vers 2019' }, 'container-title': 'Revue urbaine' },
    { type: 'chapter', title: 'L\'Œuvre à deux', author: [{ family: 'Gogh', given: 'V.', 'non-dropping-particle': 'van' }, { literal: 'OCDE' }, { family: 'Roux', given: 'Lina' }], 'container-title': 'Mélanges' },
    { type: 'webpage', title: 'Consignes <i>de rédaction</i>', issued: { 'date-parts': [[2021]], season: 'DL' }, URL: 'https://exemple.fr' },
    { type: 'inconnu', editor: [{ family: 'Seule', given: null }] },
  ];
  const api = createZoteroApi({ items: refs });
  const { z } = device(api);
  await z.connect(KEY);
  const find = q => z.search(q).map(r => r.title);
  assert.deepEqual(find('lefevre'), ['Les câbles porteurs']);
  assert.deepEqual(find('LEF'), ['Les câbles porteurs', 'Lefebvre et la ville'], 'le nom d\'un auteur passe avant un titre');
  assert.deepEqual(find('2019 roux'), ['Lefebvre et la ville']);
  assert.deepEqual(find('oeuvre'), ['L\'Œuvre à deux']);
  assert.deepEqual(find('van gogh'), ['L\'Œuvre à deux']);
  assert.deepEqual(find('ocde melanges'), ['L\'Œuvre à deux']);
  assert.deepEqual(find('orteur'), ['Les câbles porteurs'], 'au milieu d\'un mot, faute de mieux');
  assert.deepEqual([find('zzz'), find(''), find(' , ')], [[], [], []]);
  assert.equal(z.search('l', [], 1).length, 1);
  // Les sources déjà citées passent devant, sans paraître deux fois, même citées depuis un document d'un autre compte ou jamais synchronisé
  const lefevre = z.search('lefevre')[0];
  const elsewhere = { title: 'Lefort, ailleurs', who: '', year: '', what: 'Livre', item: { id: 'x', uris: ['http://zotero.org/users/99/items/ABCD2345'], itemData: { type: 'book', title: 'Lefort, ailleurs' } } };
  const unsynced = { ...lefevre, title: 'copie du texte', item: { ...lefevre.item, uris: [`http://zotero.org/users/local/Ab1/items/${lefevre.key}`] } };
  assert.deepEqual(z.search('lef', [elsewhere, unsynced]).map(r => r.title), ['Lefort, ailleurs', 'copie du texte', 'Lefebvre et la ville']);
  assert.deepEqual(z.search('ville', [elsewhere, unsynced]).map(r => r.title), ['Lefebvre et la ville']);
  assert.deepEqual([z.recent(9).length, z.recent(9, [elsewhere, unsynced]).map(r => r.title).includes('Les câbles porteurs'), z.recent(9, [elsewhere, unsynced]).length], [5, false, 4]);
  const [web, chap, art] = ['consignes', 'mélanges', 'urbaine'].map(q => z.search(q)[0]);
  assert.deepEqual([web.who, web.year, web.title, web.what], ['', '2021', 'Consignes de rédaction', 'Page web']);
  assert.deepEqual([chap.who, chap.year, chap.what], ['van Gogh, V. et al.', '', 'Chapitre · Mélanges']);
  assert.deepEqual([art.who, art.year, art.what], ['Martin, Paul et Roux, Lina', '2019', 'Article · Revue urbaine']);
  assert.deepEqual(z.search('seule').map(r => [r.who, r.title, r.what]), [['Seule', 'Sans titre', 'Document']]);
  // Ce qu'une citation en garde
  const key = z.search('cables')[0].key;
  assert.deepEqual(z.search('cables')[0].item, { id: `u4242-${key}`, uris: [`http://zotero.org/users/4242/items/${key}`], itemData: { ...refs[0], id: `u4242-${key}`, issued: { 'date-parts': [[2019]] } } });
  assert.deepEqual(web.item.itemData.issued, { 'date-parts': [[2021]] }, '« dépôt légal » n\'est pas une saison');
  for (const odd of [undefined, null, {}, { author: 'Dupont' }, { author: [null, 3] }, { issued: null }, { issued: { 'date-parts': [] } }, { title: { a: 1 } }]) assert.equal(typeof describe(odd).title, 'string');
}
console.log('zotero.js : relier, lire, reprendre, chercher, oublier OK');
