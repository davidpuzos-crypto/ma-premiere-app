// Les écrits de groupe dans la base (commun.js), face à l'émulateur de Firestore et aux vraies règles de sécurité.
// Projet de démonstration : aucune donnée réelle, rien n'est envoyé à Firebase.
//
//   cd tests && npm install && npm run commun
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

console.log('\nL\'invitation, les places');
const next = await C.tom.renew(made.id, tom.place);
assert.equal(await C.lea.invitation(made.code), null);
assert.deepEqual([(await C.lea.invitation(next)).title, (await C.lea.invitation(next)).by], ['Enquête sur le tri', 'Tom B.']);
assert.equal(await why(C.ines.join(made.code, { place: pi })), 'closed');
step('une nouvelle invitation ferme l\'ancienne');
{
  const D = device('tom', made.id, tom.place);
  assert.ok(await until(() => D.base));
  await C.hugo.free(made.id, ph, tom.place);
  assert.ok(await until(() => D.lost === 'removed'), `Tom apprend qu'il n'en est plus : ${D.lost}`);
  D.stop();
  const inv = await C.lea.invitation(next);
  assert.ok(!JSON.stringify([await C.lea.once(made.id), inv]).includes('Tom'), 'son prénom ne reste ni dans le groupe, ni dans le lien');
  assert.deepEqual([inv.by, inv.people.map(p => p.name)], ['Hugo', ['Léa', 'Hugo', 'Inès']], 'le lien déjà envoyé marche toujours');
}
step('n\'importe quel membre retire un prénom ; la personne le sait, le lien reste bon');
await C.lea.free(made.id, pl, ph, { keep: true });
{
  const x = await C.lea.invitation(next);
  assert.deepEqual([x.people.find(p => p.id === ph).here, G.shareIn(x, ph).rows.map(r => r.title)], [false, ['Terrain']]);
  assert.deepEqual(await C.hugo.join(next, { place: ph }), { id: made.id, place: ph });
}
step('Hugo a changé de compte : par le même lien, son prénom et ses parties l\'attendaient');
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
assert.equal(await admin(async a => (await F.getDocs(F.collection(a, 'groups', made.id, 'texts', 'a', 'v'))).size + (await F.getDocs(F.collection(a, 'groups', made.id, 'texts'))).size), 0);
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
