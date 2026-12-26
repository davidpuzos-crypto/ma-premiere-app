// Les écrits de groupe dans la base (commun.js), face à l'émulateur de Firestore et aux vraies règles de sécurité.
// Projet de démonstration : aucune donnée réelle, rien n'est envoyé à Firebase.
//
//   cd tests && npm install && npm run commun
import zlib from 'node:zlib';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import * as F from 'firebase/firestore';
F.setLogLevel('silent');

const COMMUN = process.env.COMMUN || fileURLToPath(new URL('../commun.js', import.meta.url));
const { createCommun, markOf } = await import(COMMUN);
const G = await import(new URL('./groupes.js', new URL(COMMUN, 'file://')));
const RULES = process.env.RULES || fileURLToPath(new URL('../firestore.rules', import.meta.url));
const env = await initializeTestEnvironment({
  projectId: 'demo-jdb-commun',
  firestore: { rules: fs.readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: Number(process.env.FIRESTORE_PORT || 8089) },
});
await env.clearFirestore();
const admin = async fn => { let out; await env.withSecurityRulesDisabled(async ctx => { out = await fn(ctx.firestore()); }); return out; };
const T = '2026-12-28';
const C = {};
const db = {};
for (const u of ['lea', 'hugo', 'ines', 'tom', 'prof']) { db[u] = env.authenticatedContext(u).firestore(); C[u] = createCommun({ fs: F, db: db[u], uid: () => u, wait: 8000 }); }
const nobody = createCommun({ fs: F, db: env.unauthenticatedContext().firestore(), uid: () => null });
const why = async p => { try { await p; return 'ok'; } catch (e) { return e.why || String(e); } };
const until = async (fn, ms = 6000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise(r => setTimeout(r, 25)); } return false; };
let n = 0;
const step = label => { n++; console.log('  ·', label); };

/** Un appareil qui suit le groupe, comme le fera l'application : dernier reçu, dernier montré, et l'envoi de ce qui a changé. */
function device(u, id, place) {
  const d = { state: null, base: null, last: null, lost: '', n: 0 };
  d.shared = () => (d.last = G.toShared(d.state, place, d.last, T));
  d.show = x => { d.state = { ...(d.state || { writer: {}, chapters: [], group: {} }), ...G.fromShared(x, d.state || { chapters: [], group: {} }, place) }; d.last = x; };
  d.stop = C[u].watch(id, place, {
    data: raw => { d.show(d.base ? G.merge(d.base, d.shared(), raw) : G.cleanShared(raw)); d.base = raw; d.n++; },
    lost: w => { d.lost = w; },
  });
  d.send = () => { const ops = G.changes(d.base, d.shared()); d.base = G.applied(d.base, ops); return C[u].send(id, ops); };
  d.part = x => { const l = G.leaves(d.state.chapters).find(y => y.id === x); return l && (l.ss || l.ch); };
  d.plus = (x, v) => { d.part(x).writtenPages += v; d.state.activity[T] = (d.state.activity[T] || 0) + v; G.noteOn(d.state, x, v, T); };
  return d;
}
const total = d => G.leaves(d.state.chapters).reduce((a, l) => a + l.written, 0);

console.log('\nLes écrits de groupe sont-ils ouverts ?');
assert.equal(await C.lea.probe(), true);
assert.equal(await nobody.probe(), true, 'une invitation se lit sans compte');
{
  const closed = createCommun({ fs: { ...F, getDoc: () => Promise.reject(Object.assign(new Error(), { code: 'permission-denied' })) }, db: db.lea, uid: () => 'lea' });
  assert.equal(await closed.probe(), false);
  const cut = createCommun({ fs: { ...F, getDoc: () => Promise.reject(Object.assign(new Error(), { code: 'unavailable' })) }, db: db.lea, uid: () => 'lea' });
  assert.equal(await cut.probe(), null, 'sans réseau, on ne sait pas');
}
assert.equal(await markOf('secret-de-lea'), await markOf('secret-de-lea'));
step('ouverts, fermés tant que les règles ne sont pas posées, ou on ne sait pas');

console.log('\nCréer, inviter, entrer');
const m = {};
const [pl, ph, pi] = G.addPeople(m, ['Léa', 'Hugo', 'Inès']);
const shared = G.cleanShared({ documentTitle: 'Enquête sur le tri', workType: 'rapport', deadline: '2027-01-29', m,
  p: { a: { title: 'Introduction', targetPages: 2, o: 1 }, b: { title: 'Terrain', targetPages: 6, o: 2, who: { [ph]: true }, due: '2027-01-10' }, c: { title: 'Analyse', targetPages: 6, o: 3, who: { [pi]: true } } } });
const made = await C.lea.create(shared, pl, { journal: { [T]: 'Premier jour.' } });
assert.match(made.id, /^g[a-z0-9]{19}$/);
const inv = await nobody.invitation(made.code);
assert.deepEqual([inv.by, inv.title, inv.people.map(p => [p.name, p.here]), G.shareIn(inv, ph).rows.map(r => r.title)], ['Léa', 'Enquête sur le tri', [['Léa', true], ['Hugo', false], ['Inès', false]], ['Terrain']]);
assert.equal(await nobody.invitation('ZZZZZZZZ'), null);
step('Léa crée le groupe ; le lien montre à Hugo sa part, sans compte');
assert.equal(await why(nobody.join(made.code, { place: ph })), 'signin');
assert.equal(await why(C.hugo.join('ZZZZZZZZ', { place: ph })), 'closed');
assert.equal(await why(C.hugo.join(made.code, { place: pl })), 'taken');
assert.equal(await why(C.hugo.join(made.code, { name: '   ' })), 'name');
assert.equal(await why(C.hugo.join(made.code, { name: 'léa' })), 'twin', 'un prénom qui a déjà un compte');
const joined = await C.hugo.join(made.code, { place: ph }, { dailyGoal: 1 });
assert.deepEqual(joined, { id: made.id, place: ph });
assert.deepEqual(await C.hugo.join(made.code, { place: ph }), { id: made.id, place: ph, already: true }, 'le lien rouvert : on y est déjà');
assert.equal(await why(C.tom.join(made.code, { place: ph })), 'taken');
const tom = await C.tom.join(made.code, { name: '  Tom  B. ' });
assert.deepEqual((await C.lea.invitation(made.code)).people.map(p => [p.name, p.here]), [['Léa', true], ['Hugo', true], ['Inès', false], ['Tom B.', true]]);
step('Hugo prend son prénom, Tom ajoute le sien ; une place ne se prend pas deux fois');
{
  let list = null;
  const stop = C.hugo.watchMine(l => { list = l; });
  assert.ok(await until(() => list && list.length === 1));
  assert.deepEqual([list[0].id, list[0].own.p, list[0].own.dailyGoal, 's' in list[0].own], [made.id, ph, 1, false]);
  await C.hugo.keepOwn(made.id, { journal: { [T]: 'Entretien.' } });
  assert.ok(await until(() => list[0].own.journal && list[0].own.p === ph));
  stop();
  step('mes groupes se retrouvent dans mon compte ; la clé ne sort pas du module');
}

console.log('\nÉcrire à plusieurs');
const L = device('lea', made.id, pl); const H = device('hugo', made.id, ph);
assert.ok(await until(() => L.base && H.base));
L.part('a').title = 'Introduction générale'; L.plus('a', 1);
H.plus('b', 2); H.plus('a', 1);
await Promise.all([L.send(), H.send()]);
assert.ok(await until(() => total(L) === 4 && total(H) === 4 && H.part('a').title === 'Introduction générale'), `${total(L)} et ${total(H)}`);
assert.deepEqual([L.state.activity[T], H.state.activity[T], H.state.group.days[T]], [4, 4, { a: 2, b: 2 }]);
step('deux personnes en même temps : les pages s\'ajoutent, le titre reste');
{
  // Deux appareils lisent le même document au même moment : un seul compte
  const was = null;
  const file = { name: 'Le document', at: '2026-12-28T10:00:00.000Z', by: ph };
  const read = d => { d.plus('c', 3); d.state.docFiles = { doc1: file }; return G.changes(d.base, d.shared()); };
  const [a, b] = [read(L), read(H)];
  const out = await Promise.all([C.lea.count(made.id, 'doc1', was, a), C.hugo.count(made.id, 'doc1', was, b)]);
  assert.deepEqual([...out].sort(), ['ok', 'other']);
  const raw = await C.lea.once(made.id);
  assert.equal(raw.p.c.writtenPages, 3);
  L.stop(); H.stop();
  step('le même document relu par deux téléphones ne compte qu\'une fois');
}
{
  // Un groupe encore sans plan. Relu au serveur, on voit celui qui est entré, et lui seul
  const g = await C.lea.create(G.cleanShared({ documentTitle: 'Sans plan', workType: 'rapport', m: shared.m, p: {} }), pl);
  await C.hugo.join(g.code, { place: ph });
  const plan = (id, title) => [{ path: ['p', id], op: 'set', v: { title, targetPages: 4, o: 1 } }];
  const [first, second] = await Promise.all([C.lea.pose(g.id, plan('un', 'Un')), C.hugo.pose(g.id, plan('deux', 'Deux'))]);
  assert.equal(first, !second);
  const read = [...plan('trois', 'Trois'), { path: ['docFiles', 'doc1'], op: 'set', v: { name: 'Le document', at: '2026-12-28T10:00:00.000Z', by: ph } }];
  assert.equal(await C.hugo.count(g.id, 'doc1', null, read, true), 'plan', 'une lecture qui aurait donné son plan au groupe');
  const { raw, wait } = await C.hugo.sure(g.id);
  assert.deepEqual([Object.keys(raw.p), raw.docFiles || {}, wait], [[first ? 'un' : 'deux'], {}, false]);
  // Un envoi d'ici attend sa réponse : le document lu le contient déjà
  const sent = C.lea.send(g.id, [{ path: ['documentTitle'], op: 'set', v: 'Avec un plan' }]);
  const mid = await C.lea.sure(g.id);
  assert.equal(mid.raw.documentTitle, 'Avec un plan');
  await sent;
  assert.deepEqual([(await C.hugo.sure(g.id)).raw.documentTitle, await why(C.prof.sure(g.id))], ['Avec un plan', 'denied']);
  assert.deepEqual([await C.hugo.leave(g.id, ph), await C.lea.leave(g.id, pl), await C.lea.sure(g.id)], ['left', 'erased', null]);
  step('deux premiers plans au même moment : un seul entre ; le groupe se relit au serveur');
}

console.log('\nL\'invitation, les places');
const next = await C.tom.renew(made.id, tom.place);
assert.equal(await C.lea.invitation(made.code), null);
assert.deepEqual([(await C.lea.invitation(next)).title, (await C.lea.invitation(next)).by], ['Enquête sur le tri', 'Léa'], 'toujours au nom de la même personne, qui que ce soit qui change le lien');
assert.equal(await why(C.ines.join(made.code, { place: pi })), 'closed');
// Quelqu'un qui a gardé l'ancien lien ne peut pas le faire mener ailleurs : ceux qui l'ont encore y entreraient
for (const [what, go] of [['l\'effacer', d => F.deleteDoc(d)], ['l\'ouvrir pour un autre groupe', d => F.setDoc(d, { g: 'g0unautregroupe00000', n: 'Tom', t: 'Venez ici' })], ['le rouvrir', d => F.setDoc(d, { g: made.id, n: 'Tom', t: 'Venez ici' })]])
  assert.match(await why(go(F.doc(db.prof, 'invites', made.code))), /permission-denied/, what);
assert.deepEqual(await admin(async a => (await F.getDoc(F.doc(a, 'invites', made.code))).data()), { g: made.id, n: '', t: '', shut: true }, 'il ne dit plus rien du groupe');
step('une nouvelle invitation ferme l\'ancienne, et personne ne la reprend');
{
  const D = device('tom', made.id, tom.place);
  assert.ok(await until(() => D.base));
  await C.hugo.free(made.id, ph, tom.place);
  assert.ok(await until(() => D.lost === 'removed'), `Tom apprend qu'il n'en est plus : ${D.lost}`);
  D.stop();
  const inv = await C.lea.invitation(next);
  assert.ok(!JSON.stringify([await C.lea.once(made.id), inv]).includes('Tom'), 'son prénom ne reste ni dans le groupe, ni dans le lien');
  assert.deepEqual([inv.by, inv.people.map(p => p.name)], ['Léa', ['Léa', 'Hugo', 'Inès']], 'le lien déjà envoyé marche toujours');
}
step('n\'importe quel membre retire un prénom ; la personne le sait, le lien reste bon');
await C.lea.free(made.id, pl, ph, { keep: true });
{
  const x = await C.lea.invitation(next);
  assert.deepEqual([x.people.find(p => p.id === ph).here, G.shareIn(x, ph).rows.map(r => r.title)], [false, ['Terrain']]);
  assert.deepEqual(await C.hugo.join(next, { place: ph }), { id: made.id, place: ph });
}
step('Hugo a changé de compte : par le même lien, son prénom et ses parties l\'attendaient');
// Tom entre sous le prénom d'Inès : il le rend, et choisit le sien. Rien de ce qui l'attendait, elle, ne se perd
await C.tom.join(next, { place: pi });
assert.equal(await C.tom.leave(made.id, pi, true), 'left');
{
  const raw = await C.lea.once(made.id), x = await C.tom.invitation(next);
  assert.deepEqual([!!raw.m[pi], !!raw.k[pi], x.people.find(p => p.id === pi).here, x.by], [true, false, false, 'Léa'], 'le prénom reste, sans compte');
  assert.deepEqual([await why(C.tom.once(made.id)), (await admin(async a => F.getDoc(F.doc(a, 'users/tom/groups', made.id)))).exists()], ['denied', false], 'il n\'y a plus accès, et sa clé est rendue');
  const own = await C.tom.join(next, { name: 'Tom' });
  assert.deepEqual([own.id, own.place === pi], [made.id, false]);
  assert.equal(await C.tom.leave(made.id, own.place), 'left');
}
{
  const alone = await C.tom.create(shared, pl);
  assert.equal(await why(C.tom.leave(alone.id, pl, true)), 'alone', 'le seul compte d\'un groupe ne peut pas en sortir en gardant son prénom');
  assert.deepEqual([await C.tom.leave(alone.id, pl), await C.tom.invitation(alone.code)], ['erased', null]);
}
step('entré sous le prénom de quelqu\'un d\'autre : on le rend, il attend la bonne personne');
await C.lea.free(made.id, pl, pi, { keep: false });
assert.ok(!(await C.lea.once(made.id)).m[pi], 'un prénom sans compte se retire aussi');
{
  const extra = {};
  const [again] = G.addPeople(extra, ['Inès']);
  await C.lea.send(made.id, [{ path: ['m', again], op: 'set', v: extra[again] }, { path: ['p', 'c', 'who', again], op: 'set', v: true }]);
  assert.equal(await C.lea.renew(made.id, pl, false), '');
  assert.equal(await why(C.ines.join(next, { place: again })), 'closed');
  const code = await C.lea.renew(made.id, pl);
  await C.ines.join(code, { place: again });
  Object.assign(made, { code, ines: again });
}
step('le lien se ferme et se rouvre');

console.log('\nUn cours');
const cours = await C.prof.createCourse({ n: 'Mme Martin', t: 'Enquête de terrain', w: 'rapport', d: '2027-01-29' });
assert.deepEqual([(await nobody.course(cours)).n, 'k' in (await nobody.course(cours)), await nobody.course('ZZZZZZZZ')], ['Mme Martin', false, null]);
await C.prof.editCourse(cours, { d: '2027-02-05' });
assert.deepEqual((await C.prof.courses()).map(c => [c.code, c.d]), [[cours, '2027-02-05']]);
const now = { chapters: G.chaptersOf(G.cleanShared(await C.hugo.once(made.id)).p), documentTitle: 'Enquête sur le tri', workType: 'rapport', deadline: '2027-01-29', activity: { [T]: 1 }, group: { me: ph, m, days: {}, t: {}, here: {} } };
await C.hugo.attach(made.id, cours, G.cardOf(now, T));
let groups = await C.prof.groupsOf(cours);
assert.deepEqual([groups.length, groups[0].card.title, groups[0].card.people, groups[0].card.last], [1, 'Enquête sur le tri', ['Léa', 'Hugo', 'Inès'], T]);
assert.equal(await why(C.prof.once(made.id)), 'denied', 'l\'enseignant·e ne voit que la fiche');
await C.prof.reply(cours, made.id, { d: T, n: 'C\'est vu.' });
assert.equal((await C.lea.replyTo(cours, made.id)).n, 'C\'est vu.');
await C.lea.attach(made.id, '', null);
assert.equal((await C.prof.groupsOf(cours)).length, 0);
await C.lea.attach(made.id, cours, G.cardOf(now, T));
step('la fiche arrive, la réponse aussi, et le groupe peut la retirer');

console.log('\nÉcrire à plusieurs dans l\'éditeur');
{
  const { createTexts } = await import(new URL('./texts.js', new URL(COMMUN, 'file://')));
  const { createImages } = await import(new URL('./images.js', new URL(COMMUN, 'file://')));
  const { createPens } = await import(new URL('./stylo.js', new URL(COMMUN, 'file://')));
  const g = made.id;
  const para = text => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  const doc = (...list) => ({ type: 'doc', content: list.map(para) });
  const says = rec => (rec ? rec.doc.content.map(b => (b.content || []).map(x => x.text).join('')) : null);
  const words = d => d.content.reduce((k, b) => k + b.content[0].text.split(' ').length, 0);
  /** L'éditeur d'une personne, sans son écran : sa réserve de textes et le registre des places. */
  const desk = async (u, place, dev, { cut = false } = {}) => {
    const d = { cut, moved: 0 };
    // Une panne de réseau : plus rien ne part ni n'arrive
    // d.deaf : ce qui part arrive bien, mais la réponse se perd
    const F2 = { ...F, runTransaction: (...x) => (d.cut ? new Promise(() => {}) : d.deaf ? F.runTransaction(...x).then(() => new Promise(() => {})) : F.runTransaction(...x)), getDocFromServer: (...x) => (d.cut ? Promise.reject(new Error('hors ligne')) : F.getDocFromServer(...x)), getDocsFromServer: (...x) => (d.cut ? Promise.reject(new Error('hors ligne')) : F.getDocsFromServer(...x)) };
    const net = createCommun({ fs: F2, db: db[u], uid: () => u, wait: 2000 }).writers(g, place, dev);
    d.pens = createPens({ net: { ...net, take: (...x) => (d.cut ? Promise.reject(new Error()) : net.take(...x)) }, me: place, dev, changed: () => { d.moved++; } });
    d.pens.start();
    d.t = createTexts({ fs: F2, db: db[u], uid: g, dev, root: ['groups', g], pens: d.pens });
    await d.t.open();
    await d.t.setMode('account');
    d.write = (ch, x) => d.t.save(ch, { doc: x, w: words(x), c: 0, title: 'Terrain' });
    d.read = async ch => says(await d.t.load(ch));
    await d.pens.ready();
    return d;
  };
  const A = 'Le tri commence à la maison.';
  const B = 'Les familles habitent le même quartier.';
  const D = 'La collecte passe deux fois par semaine.';
  const lea = await desk('lea', pl, 'd1');
  const hugo = await desk('hugo', ph, 'd2');
  assert.equal(await lea.pens.take('b'), 'mine');
  await lea.write('b', doc(A));
  assert.equal(await lea.t.push('b'), 'saved');
  assert.equal((await hugo.t.refresh('b')).kind, 'first');
  assert.deepEqual(await hugo.read('b'), [A]);
  assert.equal(await until(() => hugo.pens.holder('b')), true);
  assert.deepEqual([hugo.pens.holder('b'), await hugo.pens.take('b')], [{ place: pl, me: false }, pl]);
  step('Léa écrit, Hugo lit : une seule personne à la fois');
  await hugo.write('b', doc(A, 'Tapé trop tôt.'));
  assert.equal(await hugo.t.push('b'), 'held', 'rien ne part tant qu\'elle écrit');
  const seen = [];
  lea.t.watch('b', r => seen.push(r.kind));
  await lea.write('b', doc(A, B));
  assert.equal(await lea.t.push('b'), 'saved');
  await lea.pens.drop('b', { rev: (await lea.t.load('b')).have, w: 11 });
  assert.equal(await until(() => !hugo.pens.holder('b')), true);
  assert.deepEqual(await hugo.t.behind(), ['b'], 'le registre dit ce qui a changé, sans charger les textes');
  assert.equal(await hugo.t.push('b'), 'saved');
  assert.deepEqual(await hugo.read('b'), [A, B, 'Tapé trop tôt.'], 'ce qui attendait s\'ajoute à la suite');
  assert.equal(await until(async () => (await lea.read('b')).length === 3), true);
  assert.deepEqual([seen, (await lea.t.load('b')).dirty, (await lea.t.load('b')).by], [['remote'], false, ph]);
  step('la place rendue, ce qui attendait part, à la suite de ce qu\'elle a écrit');
  // La réponse se perd en route : le texte est arrivé, son auteur ne le sait pas, et quelqu'un le continue
  {
    const [Un, Deux] = ['Les loyers ont doublé en dix ans', ' dans le quartier.'];
    assert.equal(await lea.pens.take('e'), 'mine');
    await lea.write('e', doc(A));
    assert.equal(await lea.t.push('e'), 'saved');
    await lea.write('e', doc(A, Un));
    lea.deaf = true;
    assert.equal(await lea.t.push('e'), 'offline');
    lea.deaf = false;
    await lea.pens.drop('e');
    assert.equal(await until(() => hugo.pens.row('e') && !hugo.pens.holder('e')), true);
    assert.equal((await hugo.t.refresh('e')).kind, 'first');
    assert.deepEqual(await hugo.read('e'), [A, Un], 'il était bien arrivé');
    assert.equal(await hugo.pens.take('e'), 'mine');
    await hugo.write('e', doc(A, Un + Deux));
    assert.equal(await hugo.t.push('e'), 'saved');
    await hugo.pens.drop('e', { rev: (await hugo.t.load('e')).have, w: 0 });
    await lea.write('e', doc(A, Un, D));
    assert.equal(await until(() => !lea.pens.holder('e')), true);
    assert.equal(await lea.t.push('e'), 'saved');
    assert.deepEqual([await lea.read('e'), (await lea.t.versions('e')).filter(v => v.k === 'other').length], [[A, Un + Deux, D], 0], 'la phrase continuée n\'y est qu\'une fois, et rien n\'est mis de côté');
    step('une réponse perdue ne double pas le texte');
    // Un téléphone s'éteint sans rendre la place : ce qu'il a envoyé se lit quand même
    assert.equal(await until(async () => (await hugo.t.behind()).includes('e')), true);
    await hugo.t.refresh('e');
    assert.equal(await lea.pens.take('f'), 'mine');
    await lea.write('f', doc(B));
    assert.equal(await until(() => hugo.pens.holder('f')), true);
    assert.deepEqual(await hugo.t.behind(), ['f'], 'elle y écrit : son texte est à relire');
    assert.equal((await hugo.t.refresh('f')).kind, 'none');
    assert.equal(await lea.t.push('f'), 'saved');
    const clock = Date.now;
    try {
      Date.now = () => clock() + 7 * 60000;
      assert.equal(hugo.pens.holder('f'), null);
      assert.deepEqual(await hugo.t.behind(), ['f'], 'une dernière fois, une fois la place libérée');
      assert.equal((await hugo.t.refresh('f')).kind, 'first');
      assert.deepEqual([await hugo.read('f'), await hugo.t.behind()], [[B], []]);
    } finally { Date.now = clock; }
    await lea.pens.drop('f', { rev: (await lea.t.load('f')).have, w: 0 });
    step('un téléphone éteint sans rendre la place : son texte se lit quand même');
    // Un texte fabriqué pour ouvrir sans fin (quelques Ko qui en deviennent des centaines) ne bloque personne
    const bomb = zlib.deflateRawSync(Buffer.alloc(40e6, 32));
    await F.setDoc(F.doc(db.lea, 'groups', g, 'texts', 'piege'), { v: 1, z: F.Bytes.fromUint8Array(new Uint8Array(bomb)), rev: 5, at: 1, w: 1, c: 1, dev: 'x', title: 'T', by: pl, vers: [] });
    const t0 = clock();
    assert.equal((await hugo.t.refresh('piege')).kind, 'blocked');
    assert.ok(clock() - t0 < 3000, `${clock() - t0} ms`);
    await F.deleteDoc(F.doc(db.lea, 'groups', g, 'texts', 'piege'));
    for (const ch of ['e', 'f']) { await lea.t.remove(ch); await lea.pens.forget(ch); await hugo.t.refresh(ch); }
    step('un texte piégé se refuse, sans bloquer la page');
  }
  // Sans connexion, puis de retour
  hugo.cut = true;
  assert.equal(await hugo.pens.take('b'), 'offline');
  await hugo.write('b', doc(A, B, 'Tapé trop tôt.', 'Écrit dans le train.'));
  assert.equal(await hugo.t.push('b'), 'offline');
  assert.equal(await lea.pens.take('b'), 'mine');
  await lea.write('b', doc(A, 'Une phrase de Léa entre les deux.', B, 'Tapé trop tôt.'));
  assert.equal(await lea.t.push('b'), 'saved');
  await lea.pens.drop('b', { rev: (await lea.t.load('b')).have });
  hugo.cut = false;
  assert.equal(await hugo.pens.take('b'), 'mine');
  assert.equal(await hugo.t.push('b'), 'saved');
  assert.deepEqual(await hugo.read('b'), [A, 'Une phrase de Léa entre les deux.', B, 'Tapé trop tôt.', 'Écrit dans le train.']);
  assert.deepEqual((await hugo.t.versions('b')).map(v => v.n), [], 'rien à garder à part : tout y est');
  await hugo.pens.drop('b');
  step('écrit sans connexion : au retour, les deux se fondent');
  // La même phrase des deux côtés : celle du groupe reste, l'autre est dans l'historique, avec le prénom ; ce qui la suit, dans ce paragraphe, se garde
  assert.equal(await until(async () => (await lea.read('b')).length === 5), true);
  hugo.cut = true;
  await hugo.write('b', doc(A, 'Une phrase de Léa entre les deux.', 'Cent familles habitent le même quartier. Hugo le sait.', 'Tapé trop tôt.', 'Écrit dans le train.', D));
  const told = [];
  hugo.t.onClash(ch => told.push(ch));
  await lea.pens.take('b');
  await lea.write('b', doc(A, 'Une phrase de Léa entre les deux.', 'Les vingt familles habitent le même quartier.', 'Tapé trop tôt.', 'Écrit dans le train.'));
  assert.equal(await lea.t.push('b'), 'saved');
  await lea.pens.drop('b', { rev: (await lea.t.load('b')).have });
  hugo.cut = false;
  assert.equal(await hugo.t.push('b'), 'saved');
  assert.deepEqual(await hugo.read('b'), [A, 'Une phrase de Léa entre les deux.', 'Les vingt familles habitent le même quartier. Hugo le sait.', 'Tapé trop tôt.', 'Écrit dans le train.', D]);
  assert.deepEqual(told, ['b'], 'et on le lui dit');
  assert.equal(await until(async () => (await lea.t.versions('b')).length === 1), true);
  const [v] = await lea.t.versions('b');
  assert.deepEqual([v.n, v.u, (await lea.t.version('b', v.id)).content[2].content[0].text], ['Écrit sans connexion', ph, 'Cent familles habitent le même quartier. Hugo le sait.']);
  step('la même phrase changée des deux côtés : rien ne se perd');
  // L'historique : chaque version dit de qui elle est ; en ajouter une ne touche pas au texte que quelqu'un écrit
  await lea.pens.take('b');
  await lea.t.snapshot('b', 'open');
  await lea.write('b', doc(A, D));
  const named = await hugo.t.snapshot('b', 'named', 'Avant la relecture');
  assert.equal(await hugo.t.push('b'), 'saved');
  assert.equal(await lea.t.push('b'), 'saved');
  assert.ok((await hugo.t.load('b')).have < (await lea.t.load('b')).have);
  await hugo.t.refresh('b');
  const list = (await hugo.t.versions('b')).map(x => [x.k, x.u]);
  assert.deepEqual(list, [['named', ph], ['other', ph], ['open', ph]], 'le texte tel que Hugo l\'avait laissé est à lui, à l\'heure de sa dernière phrase');
  await lea.t.renameVersion('b', named.id, 'Relu par Léa');
  await lea.t.removeVersion('b', v.id);
  assert.equal(await lea.t.push('b'), 'saved');
  await hugo.t.refresh('b');
  assert.deepEqual((await hugo.t.versions('b')).map(x => x.n), ['Relu par Léa', '']);
  assert.deepEqual([await hugo.read('b'), (await hugo.t.load('b')).dirty], [[A, D], false]);
  await lea.pens.drop('b');
  step('l\'historique se complète à plusieurs, avec le prénom de chacun·e');
  // Deux envois au même instant, et un appareil de plus
  const phone = await desk('hugo', ph, 'd3');
  await hugo.pens.take('b');
  await hugo.write('b', doc(A, D, B));
  assert.equal(await phone.pens.take('b'), 'mine', 'mon autre appareil prend la suite sans attendre');
  assert.equal(await until(() => hugo.pens.holder('b')), true);
  assert.deepEqual(hugo.pens.holder('b'), { place: ph, me: true });
  await phone.t.refresh('b');
  await phone.write('b', doc('Depuis le téléphone.', A, D));
  const both = await Promise.all([hugo.t.push('b'), phone.t.push('b')]);
  assert.deepEqual(both.sort(), ['held', 'saved']);
  await phone.pens.drop('b');
  assert.equal(await until(() => !hugo.pens.holder('b')), true);
  assert.equal(await hugo.t.push('b'), 'saved');
  assert.deepEqual(await hugo.read('b'), ['Depuis le téléphone.', A, D, B]);
  step('mes deux appareils ne s\'écrasent pas');
  // Le texte du groupe arrive pendant qu'on tape : l'écran montre encore l'ancien (from), la fiche a déjà le nouveau. Rien ne s'écrase
  {
    await lea.t.refresh('b');
    const from = (await lea.t.load('b')).doc.content;
    const type = async (x, more = {}) => { const d = doc(...x); const r = await lea.t.save('b', { doc: d, w: words(d), c: 0, title: 'Terrain', from, ...more }); return [!!r.mixed, !!r.clash, says(r), r.w]; };
    await phone.pens.take('b');
    await phone.write('b', doc('Depuis le téléphone.', 'Une idée de Hugo.', A, D, B));
    assert.equal(await phone.t.push('b'), 'saved');
    assert.equal(await until(async () => (await lea.read('b')).includes('Une idée de Hugo.')), true);      // elle suit ce texte en direct
    const all = ['Depuis le téléphone.', 'Une idée de Hugo.', A, D, B, 'Tapé au même moment.'];
    assert.deepEqual(await type(['Depuis le téléphone.', A, D, B, 'Tapé au même moment.']), [true, false, all, words(doc(...all))], 'sa phrase et la mienne y sont, et les mots sont recomptés');
    // Depuis que l'écran montre cette fiche-là, plus rien à fondre
    const now = (await lea.t.load('b')).doc.content;
    assert.deepEqual((await type([...all, 'La suite.'], { from: now })).slice(0, 2), [false, false]);
    assert.equal(await lea.t.push('b'), 'held', 'elle attend que Hugo rende sa place');
    await phone.pens.drop('b', { rev: (await phone.t.load('b')).have });
    assert.equal(await until(() => !lea.pens.holder('b')), true);
    assert.equal(await lea.t.push('b'), 'saved');
    await lea.t.patch('b', r => ({ tr: r.at }));
    const rec = await lea.t.load('b');
    assert.deepEqual([rec.tr === rec.at, rec.dirty, says(rec)], [true, false, [...all, 'La suite.']], 'un repère se pose d\'après la fiche de cet instant, sans toucher au texte');
    // On remet le texte comme il était, pour la suite
    await lea.write('b', doc('Depuis le téléphone.', A, D, B));
    assert.equal(await lea.t.push('b'), 'saved');
    await hugo.t.refresh('b');
  }
  step('le texte du groupe arrive pendant qu\'on tape : ce qu\'on tape s\'y ajoute');
  for (let i = 0; i < 8; i++) {
    const out = await Promise.all([lea.pens.take('c'), hugo.pens.take('c')]);
    assert.equal(out.filter(x => x === 'mine').length, 1, `une seule place, même au même instant : ${out}`);
    await Promise.all([lea.pens.drop('c'), hugo.pens.drop('c')]);
  }
  step('demandée au même instant, la place ne va qu\'à une personne');
  // Un texte effacé s'efface partout, et peut renaître
  await phone.t.sync();
  assert.deepEqual(await phone.read('b'), ['Depuis le téléphone.', A, D, B]);
  await lea.t.remove('b');
  assert.equal(await until(async () => !(await F.getDocFromServer(F.doc(db.hugo, 'groups', g, 'texts', 'b'))).exists()), true);
  await phone.t.sync();
  assert.deepEqual([await phone.read('b'), (await phone.t.all()).size], [null, 0]);
  await lea.pens.take('b');
  await lea.write('b', doc('Un nouveau départ.'));
  assert.equal(await lea.t.push('b'), 'saved');
  assert.equal((await hugo.t.refresh('b')).kind, 'remote', 'le nouveau passe devant l\'ancien, même sur l\'appareil qui l\'avait gardé');
  assert.deepEqual(await hugo.read('b'), ['Un nouveau départ.']);
  await assert.rejects(lea.t.wipeCloud(), /groupe/, 'on ne vide jamais les textes de tout le groupe');
  step('un texte effacé s\'efface partout ; celui qui le remplace arrive');
  // Les images vont avec le texte ; quelqu'un d'extérieur ne voit rien
  const bytes = n => new Blob([new Uint8Array(n).fill(7)]);
  const pics = u => createImages({ fs: F, db: db[u], uid: g, root: ['groups', g], used: () => lea.t.imagesUsed(), reduce: async b => ({ bytes: new Uint8Array(await b.arrayBuffer()), type: 'image/png', w: 10, h: 10 }) });
  const store = pics('lea');
  store.setMode('account');
  const pic = await store.add(bytes(900));
  assert.equal(await pic.state, 'saved');
  assert.equal((await F.getDoc(F.doc(db.hugo, 'groups', g, 'images', pic.id))).data().n, 900);
  await assert.rejects(store.wipeCloud(), /groupe/);
  assert.equal(await why(F.getDoc(F.doc(db.prof, 'groups', g, 'images', pic.id)).catch(e => { throw Object.assign(e, { why: e.code }); })), 'permission-denied');
  assert.equal(await why(F.getDoc(F.doc(db.prof, 'groups', g, 'texts', 'b')).catch(e => { throw Object.assign(e, { why: e.code }); })), 'permission-denied');
  for (const d of [lea, hugo, phone]) { d.t.stopWatch(); d.pens.stop(); }
  made.pic = pic.id;
  step('les images suivent le texte, et personne d\'autre ne lit ni l\'un ni les autres');
}

console.log('\nPartir');
assert.equal(await C.lea.leave(made.id, pl), 'left');
{
  const raw = await C.hugo.once(made.id);
  assert.deepEqual([Object.keys(raw.k).sort(), pl in raw.m], [[ph, made.ines].sort(), false]);
  assert.equal(await why(C.lea.once(made.id)), 'denied');
  const inv = await nobody.invitation(made.code);
  assert.ok(!JSON.stringify([raw, inv]).includes('Léa'), 'son prénom s\'efface, même du lien qu\'elle avait envoyé');
  assert.equal(inv.by, 'Hugo');
}
await C.hugo.free(made.id, ph, made.ines, { keep: true });
assert.equal(await C.ines.leave(made.id, made.ines), 'out', 'sa place était déjà libérée');
await C.ines.join(made.code, { place: made.ines });
await F.setDoc(F.doc(db.ines, 'groups', made.id, 'texts', 'a'), { rev: 1 });
await F.setDoc(F.doc(db.ines, 'groups', made.id, 'texts', 'a', 'v', '1'), { t: 1 });
assert.equal(await C.hugo.leave(made.id, ph), 'left');
assert.equal(await C.ines.leave(made.id, made.ines), 'erased');
assert.equal(await admin(async a => (await F.getDocs(F.collection(a, 'groups', made.id, 'texts', 'a', 'v'))).size + (await Promise.all(['texts', 'pens', 'images'].map(x => F.getDocs(F.collection(a, 'groups', made.id, x))))).reduce((k, l) => k + l.size, 0)), 0);
assert.deepEqual([await C.ines.once(made.id), await C.ines.invitation(made.code), (await C.prof.groupsOf(cours)).length], [null, null, 0], 'rien ne reste');
assert.equal(await C.ines.leave(made.id, made.ines), 'gone');
await C.prof.dropCourse(cours);
assert.deepEqual([await nobody.course(cours), await C.prof.courses()], [null, []]);
step('chacun·e part ; avec le dernier compte, tout s\'efface');
for (let i = 0; i < 6; i++) {
  const x = await C.lea.create(shared, pl);
  await C.hugo.join(x.code, { place: ph });
  const out = await Promise.all([C.lea.leave(x.id, pl), C.hugo.leave(x.id, ph)]);
  assert.deepEqual([...out].sort(), ['erased', 'left'], `essai ${i} : ${out}`);
  assert.deepEqual(await admin(async a => [(await F.getDoc(F.doc(a, 'groups', x.id))).exists(), (await F.getDoc(F.doc(a, 'invites', x.code))).exists(), (await F.getDoc(F.doc(a, 'users/lea/groups', x.id))).exists(), (await F.getDoc(F.doc(a, 'users/hugo/groups', x.id))).exists()]), [false, false, false, false]);
}
step('les deux derniers comptes partent en même temps : rien ne reste non plus');

await env.cleanup();
console.log(`\n${n} scénarios : les écrits de groupe se comportent comme prévu.`);
process.exit(0);
