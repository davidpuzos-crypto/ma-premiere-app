// Écrits de groupe (groupes.js) : partager un plan sans rien perdre, se le répartir, se donner des dates.
import assert from 'node:assert/strict';
import * as G from '../groupes.js';
import * as Plan from '../plan.js';
import { proofDays, diffDays, addDays } from '../core.js';

const T = '2026-12-28';
const clone = x => JSON.parse(JSON.stringify(x));
const members = (...names) => Object.fromEntries(names.map((n, i) => [n.toLowerCase(), { n, at: `2026-12-0${i + 1}` }]));
const project = (chapters, more = {}) => ({ documentTitle: 'Dossier', workType: 'rapport', deadline: '2027-01-18', introLast: true, chapters, activity: {}, writer: {},
  writingDays: [1, 2, 3, 4, 5], pauses: [], extraDays: [], sessions: [], group: { id: 'g', by: 'lea', me: 'lea', m: members('Lea', 'Hugo', 'Ines'), days: {}, steps: {} }, ...more });
const ch = (id, title, target, written = 0, subs = []) => ({ id, title, targetPages: target, writtenPages: written, expanded: true, subsections: subs.map(([i, t, n, w = 0]) => ({ id: i, title: t, targetPages: n, writtenPages: w })) });
const total = s => Math.round(G.leaves(s.chapters).reduce((a, l) => a + l.written, 0) * 10) / 10;
const daysum = s => Math.round(Object.values(G.teamDays(s)).reduce((a, v) => a + v, 0) * 100) / 100;
const bare = () => ({ off: {}, own: {}, moves: [] });

/** Un appareil : ce qu'il montre (state), le dernier état reçu (base), et ce qu'il envoie. */
function device(me, server, from) {
  const d = { me, base: null, last: null, state: { ...clone(from), chapters: [], activity: {} } };
  d.shared = () => (d.last = G.toShared(d.state, me, d.last, T));
  d.show = shared => { d.state = { ...d.state, ...G.fromShared(shared, d.state, me) }; d.last = shared; };
  d.get = raw => {
    d.show(d.base ? G.merge(d.base, d.shared(), raw) : G.cleanShared(raw));
    d.base = clone(raw);
  };
  d.ops = () => {
    const ops = clone(G.changes(d.base, d.shared()));
    d.base = G.applied(d.base, ops);
    return ops;
  };
  /** Un geste qu'on pourra annuler : la copie d'avant, celle d'après. */
  d.can = fn => { const before = d.shared(); fn(d); const after = d.shared(); return () => { const r = G.revert(before, after, d.shared(), me, T); d.show(r.shared); return r.kept; }; };
  d.part = id => { const l = G.leaves(d.state.chapters).find(x => x.id === id); return l && (l.ss || l.ch); };
  d.get(server);
  return d;
}
/** Deux personnes changent le même plan sans se voir, puis tout arrive. */
function together(chapters, a, b, more) {
  const start = project(chapters, more);
  let server = clone(G.toShared(start, 'lea'));
  const A = device('lea', server, start);
  const B = device('hugo', server, start);
  a(A); b(B);
  const ops = [A.ops(), B.ops()];
  for (const list of ops) server = G.applied(server, list);
  A.get(server); B.get(server);
  assert.deepEqual(G.cleanShared(A.base), G.cleanShared(B.base));
  assert.deepEqual(A.state.chapters, B.state.chapters, 'les deux écrans montrent le même plan');
  assert.deepEqual([A.ops(), B.ops()], [[], []], 'et n\'ont plus rien à dire');
  return { s: A.state, server, ops, A, B };
}
const plus = (d, id, n, day = T) => { const p = d.part(id); p.writtenPages = Math.round((p.writtenPages + n) * 10) / 10; d.state.activity[day] = (d.state.activity[day] || 0) + n; };

// ── Le plan devient une table, et redevient le même plan ──
{
  const s = project([ch('a', 'Introduction', 2), ch('b', 'Enquête', 10, 0, [['b1', 'Terrain', 4, 1.5], ['b2', 'Résultats', 6]]), ch('c', 'Conclusion', 2)]);
  s.chapters[1].writtenPages = 1.5;                        // un reste d'avant le découpage, que l'application n'additionne pas
  G.give(s.chapters, 'b2', 'who', ['hugo', 'lea']);
  const shared = G.toShared(s, 'lea');
  assert.deepEqual(Object.keys(shared.p), ['a', 'b', 'c', 'b1', 'b2']);
  assert.deepEqual([shared.p.b.writtenPages, shared.p.b1.writtenPages, shared.p.b1.up, shared.p.b2.who], [0, 1.5, 'b', { hugo: true, lea: true }]);
  const back = G.fromShared(shared, s, 'lea');
  assert.deepEqual(back.chapters.map(c => [c.id, c.title, c.subsections.map(x => [x.id, x.writtenPages, x.who])]), [['a', 'Introduction', []], ['b', 'Enquête', [['b1', 1.5, undefined], ['b2', 0, ['hugo', 'lea']]]], ['c', 'Conclusion', []]]);
  assert.deepEqual(G.changes(shared, G.toShared({ ...s, ...back }, 'lea', shared)), [], 'relire son propre plan n\'envoie rien');
  assert.equal(total({ chapters: back.chapters }), 1.5);
  const { moves, ...w } = shared.w;
  assert.deepEqual(moves, []);
  assert.ok(!JSON.stringify({ ...shared, w }).includes('['), 'aucune liste dans le document (sauf les passages en route) : tout y est en tables, qui se fondent');
}
// Déplacer un chapitre n'envoie que lui
{
  const s = project(['a', 'b', 'c', 'd', 'e'].map(i => ch(i, `Partie ${i}`, 5)));
  const base = G.toShared(s, 'lea');
  Plan.placeChapter(s.chapters, 'e', 1);
  const ops = G.changes(base, G.toShared(s, 'lea', base));
  assert.deepEqual(ops.map(x => x.path), [['p', 'e', 'o']]);
  assert.deepEqual(G.chaptersOf(G.cleanShared(G.applied(base, ops)).p).map(c => c.id), ['a', 'e', 'b', 'c', 'd']);
  assert.deepEqual(G.ranks(['x', 'y', 'z'], () => NaN), { x: 1, y: 2, z: 3 });
  assert.deepEqual(G.ranks(['a', 'n', 'b'], id => ({ a: 1, b: 1.000001 }[id])), { a: 1, n: 2, b: 3 }, 'plus de place : on renumérote');
}

// ── Deux personnes au même moment ──
{
  const plan = () => [ch('a', 'Introduction', 4, 1), ch('b', 'Enquête', 10, 3), ch('c', 'Conclusion', 2)];
  // Deux « + » en font deux, et chaque personne garde sa journée
  let r = together(plan(), A => plus(A, 'b', 1), B => plus(B, 'b', 2));
  assert.deepEqual([total(r.s), G.teamDays(r.s)[T]], [7, 3]);
  assert.deepEqual([r.A.state.activity[T], r.B.state.activity[T], r.A.state.group.days[T].hugo], [1, 2, 2]);
  // L'une renomme, l'autre déplace et change la date de rendu : tout reste
  r = together(plan(), A => { A.part('b').title = 'Notre enquête'; }, B => { Plan.placeChapter(B.state.chapters, 'b', 0); B.state.deadline = '2027-01-20'; });
  assert.deepEqual([r.s.chapters.map(c => c.title), r.s.deadline], [['Notre enquête', 'Introduction', 'Conclusion'], '2027-01-20']);
  // « Je la prends », à deux au même moment : les deux y sont, et chacune le voit
  r = together(plan(), A => G.give(A.state.chapters, 'b', 'who', ['lea']), B => G.give(B.state.chapters, 'b', 'who', ['hugo']));
  assert.deepEqual(r.s.chapters[1].who, ['hugo', 'lea']);
  // Un prénom ajouté de chaque côté, une tâche, une étape : rien ne s'efface
  r = together(plan(), A => { G.addPeople(A.state.group.m, ['Sami'], '2026-12-28T10:00:00.000Z', () => 'psami'); A.state.group.t = { t1: { n: 'Page de garde', who: { lea: true }, o: 1 } }; },
    B => { G.addPeople(B.state.group.m, ['Zoé'], '2026-12-28T10:00:00.000Z', () => 'pzoe'); B.state.group.steps = { e1: { n: 'Premiers jets', d: '2027-01-08' } }; });
  assert.deepEqual([G.placesOf(r.s.group.m).map(u => r.s.group.m[u].n), Object.keys(r.s.group.t), r.s.group.steps.e1.d], [['Lea', 'Hugo', 'Ines', 'Sami', 'Zoé'], ['t1'], '2027-01-08']);
  // L'une découpe un chapitre pendant que l'autre y ajoute deux pages : elles restent dans le total
  r = together(plan(), A => Plan.split(A.state.chapters, 'b', ['Terrain', 'Résultats'], (() => { let n = 0; return () => `n${++n}`; })()), B => plus(B, 'b', 2));
  assert.deepEqual([total(r.s), r.s.chapters[1].subsections.length], [6, 2]);
  plus(r.A, 'n2', 1);
  assert.deepEqual(r.A.ops().map(x => [x.path.join('.'), x.v]), [['p.n2.writtenPages', 1], [`days.${T}.lea`, 1]]);
  // Les deux la découpent en même temps : ses pages ne comptent pas deux fois
  r = together(plan(), A => Plan.add(A.state.chapters, { id: 'x1', title: 'Terrain', target: 5 }, { in: 'b' }), B => Plan.add(B.state.chapters, { id: 'y1', title: 'Le terrain', target: 5 }, { in: 'b' }));
  assert.deepEqual([total(r.s), r.s.chapters[1].subsections.length], [4, 2]);
  // Une partie fusionnée pendant qu'on y écrivait : la page suit, et celle qui la reprend se souvient d'elle
  r = together(plan(), A => Plan.merge(A.state.chapters, bare(), 'c'), B => plus(B, 'c', 1));
  assert.deepEqual([r.s.chapters.map(c => c.id), total(r.s), r.s.chapters[1].ex], [['a', 'b'], 5, ['c']]);
  // Le chapitre est supprimé pendant qu'on lui ajoutait une sous-partie : elle devient un chapitre, rien ne se perd
  r = together([ch('a', 'Un', 4), ch('b', 'Deux', 6, 0, [['b1', 'Deux un', 6, 2]])], A => { A.state.chapters.splice(1, 1); }, B => Plan.add(B.state.chapters, { id: 'b2', title: 'Deux deux', target: 3 }, { in: 'b' }));
  assert.deepEqual(r.s.chapters.map(c => c.id), ['a', 'b2']);
  // Deux « − » sur une seule page : zéro, puis le « + » suivant fait bien une page
  r = together([ch('a', 'Un', 4, 1)], A => plus(A, 'a', -1), B => plus(B, 'a', -1));
  assert.equal(total(r.s), 0);
  plus(r.A, 'a', 1);
  const next = G.applied(r.server, r.A.ops());
  assert.equal(G.cleanShared(next).p.a.writtenPages, 1);
  // Rangées l'une sous l'autre au même moment : aucune ne disparaît
  r = together([ch('a', 'Un', 4), ch('b', 'Deux', 6)], A => Plan.toSub(A.state.chapters, 'b', 'a', () => 'n1'), B => Plan.toSub(B.state.chapters, 'a', 'b', () => 'n2'));
  assert.deepEqual(G.leaves(r.s.chapters).filter(l => 'ab'.includes(l.id)).length, 2);
}
// ── Une partie retirée pendant qu'on y écrivait : ses pages l'attendent, et on peut la remettre ──
{
  const r = together([ch('a', 'Introduction', 4, 1), ch('b', 'Enquête', 10, 3), ch('c', 'Conclusion', 2)], A => { A.state.chapters.splice(1, 1); }, B => plus(B, 'b', 2));
  assert.deepEqual([r.s.chapters.map(c => c.id), total(r.s), G.teamDays(r.s)[T]], [['a', 'c'], 1, 2]);
  assert.deepEqual(G.goneOf(G.cleanShared(r.server)), [{ id: 'b', title: 'Enquête', pages: 5, by: 'lea', d: T }]);
  // Hugo la remet
  const shared = r.B.shared();
  delete shared.p.b.gone;
  r.B.show(G.cleanShared(shared));
  const ops = r.B.ops();
  assert.deepEqual(ops.map(x => [x.path.join('.'), x.op]), [['p.b.gone', 'del']]);
  r.A.get(G.applied(r.server, ops));
  assert.deepEqual([r.A.state.chapters.map(c => c.id), total(r.A.state)], [['a', 'b', 'c'], 6]);
}
// Des fusions croisées au même moment : aucune page ne manque, aucune partie ne disparaît avec l'autre
{
  const four = () => [ch('a', 'Un', 4), ch('b', 'Deux', 4, 1), ch('c', 'Trois', 4), ch('d', 'Quatre', 4)];
  const start = project(four());
  let server = clone(G.toShared(start, 'lea'));
  const C = device('ines', server, start);
  const A = device('lea', server, start); const B = device('hugo', server, start);
  Plan.merge(A.state.chapters, bare(), 'b');               // Deux rejoint Un
  Plan.merge(B.state.chapters, bare(), 'c');               // Trois rejoint Deux
  plus(C, 'c', 2);                                         // et Inès, hors connexion, écrivait dans Trois
  for (const d of [A, B, C]) server = G.applied(server, d.ops());
  for (const d of [A, B, C]) d.get(server);
  for (const d of [A, B, C]) assert.deepEqual([d.state.chapters.map(x => x.id), total(d.state), daysum(d.state), d.state.chapters[0].ex], [['a', 'd'], 3, 2, ['b', 'c']]);
  // A dans B et B dans A
  const raw = clone(G.toShared(project(four()), 'lea'));
  Object.assign(raw.p.a, { gone: { by: 'lea', d: T }, into: 'b' });
  Object.assign(raw.p.b, { gone: { by: 'hugo', d: T }, into: 'a' });
  const seen = G.cleanShared(raw);
  assert.deepEqual([G.chaptersOf(seen.p).map(x => [x.id, x.writtenPages]), seen.p.b.into], [[['a', 1], ['c', 0], ['d', 0]], 'a']);
  const D = device('lea', raw, start);
  plus(D, 'a', 1);
  const fixed = G.applied(raw, D.ops());
  assert.ok(!fixed.p.a.gone && !fixed.p.a.into, 'démêlé pour de bon au premier envoi');
  assert.equal(total({ chapters: G.chaptersOf(G.cleanShared(fixed).p) }), 2);
}

// Une page notée puis la partie retirée, avant tout envoi : la page est encore là quand on la remet
{
  const start = project([ch('a', 'Un', 4), ch('b', 'Deux', 6, 1)]);
  const server = clone(G.toShared(start, 'lea'));
  const A = device('lea', server, start);
  plus(A, 'b', 1);
  A.shared();
  A.state.chapters.splice(1, 1);
  assert.equal(G.goneOf(G.cleanShared(G.applied(server, A.ops())))[0].pages, 2);
}

// ── « Annuler » défait mon geste, et rien que lui ──
{
  const start = project([ch('a', 'Un', 4, 1), ch('b', 'Enquête', 6), ch('c', 'Trois', 5, 2)]);
  const begin = () => { const server = clone(G.toShared(start, 'lea')); return { server, A: device('lea', server, start), B: device('hugo', server, start) }; };
  // Un titre annulé après l'arrivée de deux pages de Hugo : elles restent
  let { server, A, B } = begin();
  let undo = A.can(d => { d.part('a').title = 'Introduction'; });
  server = G.applied(server, A.ops());
  B.get(server); plus(B, 'b', 2); server = G.applied(server, B.ops());
  A.get(server);
  assert.deepEqual(undo(), []);
  server = G.applied(server, A.ops()); B.get(server);
  assert.deepEqual([B.state.chapters[0].title, total(B.state), G.teamDays(B.state)[T]], ['Un', 5, 2]);
  // Mon « + » annulé n'enlève que le mien, avant ou après l'arrivée des autres
  for (const late of [false, true]) {
    ({ server, A, B } = begin());
    undo = A.can(d => plus(d, 'a', 1));
    server = G.applied(server, A.ops());
    plus(B, 'a', 2); server = G.applied(server, B.ops());
    if (late) A.get(server);
    undo();
    server = G.applied(server, A.ops()); A.get(server);
    assert.deepEqual([A.part('a').writtenPages, G.teamDays(A.state)[T], A.state.activity[T]], [3, 2, undefined]);
  }
  // Une suppression annulée rend la partie, avec les pages arrivées entre-temps ; une fusion aussi
  for (const act of [d => d.state.chapters.splice(1, 1), d => Plan.merge(d.state.chapters, bare(), 'b')]) {
    ({ server, A, B } = begin());
    undo = A.can(act);
    server = G.applied(server, A.ops());
    plus(B, 'b', 2); server = G.applied(server, B.ops());
    A.get(server);
    assert.deepEqual(undo(), []);
    server = G.applied(server, A.ops()); A.get(server); B.get(server);
    assert.deepEqual([B.state.chapters.map(x => [x.id, x.title]), total(B.state)], [[['a', 'Un'], ['b', 'Enquête'], ['c', 'Trois']], 5]);
    assert.equal(daysum(B.state), 2);
  }
  // Quelqu'un a changé la même chose depuis : c'est la sienne qui reste, et on le sait
  ({ server, A, B } = begin());
  undo = A.can(d => { d.part('a').title = 'Introduction'; });
  server = G.applied(server, A.ops()); B.get(server);
  B.part('a').title = 'Ouverture'; server = G.applied(server, B.ops()); A.get(server);
  assert.deepEqual([undo(), A.part('a').title, A.ops()], [[['p', 'a', 'title']], 'Ouverture', []]);
  // Une partie que je viens d'ajouter, et où Hugo a déjà écrit, ne s'enlève pas sous ses pieds
  ({ server, A, B } = begin());
  undo = A.can(d => Plan.add(d.state.chapters, { id: 'n', title: 'Neuve', target: 3 }));
  server = G.applied(server, A.ops()); B.get(server); plus(B, 'n', 1); server = G.applied(server, B.ops()); A.get(server);
  assert.deepEqual([undo(), !!A.part('n')], [[['p', 'n']], true]);
}
// Un chapitre découpé puis remis comme avant, pendant qu'un autre appareil écrivait dans sa première partie : la page revient au chapitre
{
  const start = project([ch('a', 'Un', 4, 1), ch('b', 'Deux', 6)]);
  let server = clone(G.toShared(start, 'lea'));
  const A = device('lea', server, start); const B = device('hugo', server, start);
  const undo = A.can(d => Plan.add(d.state.chapters, { id: 'n', title: 'Première', target: 3 }, { in: 'a' }));
  server = G.applied(server, A.ops()); B.get(server);
  assert.deepEqual([B.part('n').writtenPages, total(B.state)], [1, 1]);
  plus(B, 'n', 2);
  undo();
  server = G.applied(server, A.ops()); server = G.applied(server, B.ops());
  A.get(server); B.get(server);
  for (const d of [A, B]) assert.deepEqual([d.state.chapters.map(c => [c.id, c.writtenPages, c.subsections.length]), daysum(d.state)], [[['a', 3, 0], ['b', 0, 0]], 2]);
}
// Ce que cette version ne connaît pas reste dans la base ; ce qui est abîmé ne casse rien
{
  const raw = { v: 1, p: { a: { title: 'Un', o: 1, neuf: 'x', writtenPages: '2,5', who: ['lea', 'x y', '<b>'] }, '__proto__x/y': { title: 'non' }, b: 'cassé', c: { title: '  ' } }, days: { '2026-12-28': { lea: 'x', hugo: 1, _: 0.5, 'A B': 3 }, hier: { lea: 3 } },
    m: { lea: { n: 'Léa' }, 'x\'y': { n: 'non' } }, docFiles: { 'a\');alert(1);(\'': { name: 'x' }, bon: { name: 'y' } }, futur: 1, deadline: 'demain' };
  const c = G.cleanShared(raw);
  assert.deepEqual([Object.keys(c.p), c.days, c.deadline, c.p.a.who, Object.keys(c.m), Object.keys(c.docFiles)], [['a'], { '2026-12-28': { hugo: 1, _: 0.5 } }, null, { lea: true }, ['lea'], ['bon']]);
  const s = { ...project([]), ...G.fromShared(c, project([]), 'lea') };
  s.chapters[0].title = 'Premier';
  const ops = G.changes(raw, G.toShared(s, 'lea', c));
  assert.ok(!ops.some(x => x.path[0] === 'futur' || x.path[2] === 'neuf'));
  assert.equal(G.applied(raw, ops).p.a.neuf, 'x');
  assert.deepEqual(G.teamFrom({ v: 3, by: 'lea', k: { lea: 'abc' }, code: 'K7MP4XQT' }, 'g'), { id: 'g', v: 3, by: 'lea', here: { lea: true }, code: 'K7MP4XQT', course: '' });
}

// ── Les personnes : un prénom d'abord, un compte ensuite ──
{
  assert.deepEqual(G.namesIn('Hugo, Inès et Sami'), ['Hugo', 'Inès', 'Sami']);
  assert.deepEqual(G.namesIn('- Hugo\n- Marie-Anne\n• Théo & Zoé\n1. Ali\n!!'), ['Hugo', 'Marie-Anne', 'Théo', 'Zoé', 'Ali']);
  const m = {};
  let n = 0;
  const ids = G.addPeople(m, ['Léa', ' hugo ', 'Inès'], '2026-12-28T10:00:00.000Z', () => `p${++n}x`);
  assert.deepEqual([ids, G.placesOf(m).map(u => m[u].n)], [['p1x', 'p2x', 'p3x'], ['Léa', 'hugo', 'Inès']]);
  assert.deepEqual(G.addPeople(m, ['Hugo', 'INES', 'Sami'], '2026-12-29T10:00:00.000Z', () => `p${++n}x`), ['p2x', 'p3x', 'p4x'], 'un prénom déjà là n\'est pas ajouté deux fois');
  m.p2x.out = '2027-01-02';
  assert.deepEqual([G.placesOf(m).length, G.placesOf(m, true).length, G.nameOf(m, 'p2x'), G.nameOf(m, 'zzz')], [3, 4, 'hugo', 'Une personne partie']);
  assert.match(G.newPlace(), /^p[a-z2-9]{8}$/);
}
// ── À qui vont les pages : la somme est toujours juste ──
{
  const m = members('Lea', 'Hugo', 'Ines');
  assert.deepEqual(G.credit(1, [], 'lea', m), [['lea', 1]], 'à personne : à qui fait le geste');
  assert.deepEqual(G.credit(1.5, [], 'lea', m, true), [['_', 1.5]], 'lue dans le document, à personne : à personne');
  assert.deepEqual(G.credit(1, ['hugo'], 'lea', m), [['hugo', 1]], 'à Hugo : à Hugo');
  assert.deepEqual(G.credit(1, ['hugo', 'lea'], 'lea', m), [['lea', 1]]);
  assert.deepEqual(G.credit(1, ['hugo', 'ines', 'lea'], 'lea', m, true), [['hugo', 0.4], ['ines', 0.3], ['lea', 0.3]]);
  assert.deepEqual(G.credit(0.1, ['hugo', 'lea'], 'lea', m, true), [['hugo', 0.1]]);
  assert.deepEqual(G.credit(1, ['parti'], 'lea', m), [['lea', 1]]);
  assert.deepEqual(G.credit(1, ['hugo'], 'lea', { ...m, hugo: { ...m.hugo, out: T } }), [['lea', 1]]);
}
// Poser un prénom ou une date sur un chapitre vaut pour ses sous-parties ; changer l'une d'elles ne change pas les autres
{
  const s = project([ch('b', 'Enquête', 0, 0, [['b1', 'Terrain', 4], ['b2', 'Résultats', 6]])]);
  G.give(s.chapters, 'b', 'who', ['lea']);
  assert.deepEqual(G.leaves(s.chapters).map(l => l.who), [['lea'], ['lea']]);
  G.give(s.chapters, 'b2', 'who', ['hugo']);
  G.give(s.chapters, 'b1', 'due', '2027-01-04');
  assert.deepEqual(G.leaves(s.chapters).map(l => [l.who, l.due]), [[['lea'], '2027-01-04'], [['hugo'], '']]);
  G.give(s.chapters, 'b1', 'who', []);
  assert.deepEqual([G.leaves(s.chapters).map(l => l.who), G.freeParts(s).map(l => l.id)], [[[], ['hugo']], ['b1']]);
  // Une partie qui change d'étage garde qui s'en charge et sa date
  const t = project([ch('a', 'Un', 4), ch('b', 'Deux', 6)]);
  G.give(t.chapters, 'b', 'who', ['ines']); G.give(t.chapters, 'b', 'due', '2027-01-05');
  Plan.toSub(t.chapters, 'b', 'a', () => 'n');
  assert.deepEqual(G.leaves(t.chapters).find(l => l.id === 'b').who, ['ines']);
  Plan.toChapter(t.chapters, 'b');
  assert.deepEqual([t.chapters[1].who, t.chapters[1].due], [['ines'], '2027-01-05']);
}
// Où en est chacun : les parties à plusieurs se partagent, et la somme des personnes fait le total
{
  const s = project([ch('a', 'Introduction', 2, 2), ch('b', 'Enquête', 10, 4), ch('c', 'Analyse', 8, 1), ch('d', 'Conclusion', 2)]);
  s.group.here = { lea: true };
  G.give(s.chapters, 'a', 'who', ['lea']); G.give(s.chapters, 'b', 'who', ['lea', 'hugo']); G.give(s.chapters, 'c', 'who', ['ines']);
  G.give(s.chapters, 'b', 'due', '2027-01-04'); G.give(s.chapters, 'c', 'due', '2026-12-26');
  s.activity['2026-12-27'] = 2; s.group.days['2026-12-26'] = { hugo: 1, _: 3 };
  const t = G.peopleOf(s, T);
  assert.deepEqual(t.map(x => [x.name, x.target, x.written, x.left, x.here]), [['Lea', 7, 4, 3, true], ['Hugo', 5, 2, 3, false], ['Ines', 8, 1, 7, false]]);
  assert.deepEqual([t[0].next.id, t[2].late.map(l => l.id), t[0].me, t[0].lead], ['b', ['c'], true, true]);
  assert.deepEqual(G.freeParts(s).map(l => l.id), ['d']);
  assert.deepEqual(G.teamDays(s), { '2026-12-27': 2, '2026-12-26': 4 });
  // Ma part d'aujourd'hui : la date la plus pressante décide, en jours où j'écris
  const mine = G.myShare(s, T, '2027-01-10');
  assert.deepEqual([mine.left, mine.next.id, mine.days, mine.perDay, mine.late], [3, 'b', 6, 0.5, false]);
  assert.equal(G.myShare({ ...s, activity: { ...s.activity, [T]: 3 } }, T, '2027-01-10').perDay, 1, 'ce qui est écrit aujourd\'hui compte dans la journée');
  assert.equal(G.myShare(project([ch('a', 'Un', 4)]), T, null), null);
  // Une date passée ne fait pas tout rattraper en deux jours : le reste se répartit jusqu'à la date du groupe
  const late = project([ch('a', 'Un', 8)]);
  G.give(late.chapters, 'a', 'who', ['lea']); G.give(late.chapters, 'a', 'due', '2026-12-20');
  const x = G.myShare(late, T, '2027-01-10');
  assert.deepEqual([x.late, x.due, x.by, x.perDay], [true, '2026-12-20', '2027-01-10', 0.8]);
}
// La fin du groupe est celle de la dernière personne, pas la moyenne
{
  const s = project([ch('a', 'Un', 20, 14), ch('b', 'Deux', 20, 2)], { deadline: '2027-06-30', trackedSince: '2026-11-23' });
  G.give(s.chapters, 'a', 'who', ['lea']); G.give(s.chapters, 'b', 'who', ['hugo']);
  for (let i = 1; i <= 35; i++) { const k = addDays(T, -i); if (i % 5 < 2) s.activity[k] = 1; if (i % 17 === 0) s.group.days[k] = { hugo: 1 }; }
  const all = G.teamForecast(s, { total: 40, written: 16 }, T);
  assert.equal(all.last, 'hugo');
  assert.ok(diffDays(T, all.projectedEnd) > 200, `Hugo avance lentement : ${all.projectedEnd}`);
  assert.equal(all.status, 'behind');
  const even = G.teamForecast({ ...s, chapters: [ch('a', 'Un', 40, 16)] }, { total: 40, written: 16 }, T);
  assert.deepEqual([even.last, even.projectedEnd < all.projectedEnd], ['', true], 'sans prénoms, le rythme de tous');
}

// ── Se répartir ──
{
  const s = project([ch('i', 'Introduction', 2), ch('a', 'Contexte', 5), ch('b', 'Méthode', 5), ch('c', 'Enquête', 0, 0, [['c1', 'Terrain', 4], ['c2', 'Résultats', 6]]), ch('d', 'Discussion', 5), ch('f', 'Conclusion', 2), ch('x', 'Annexes', 1)]);
  const who = G.split(s);
  const load = Object.fromEntries(['lea', 'hugo', 'ines'].map(u => [u, G.leaves(s.chapters).filter(l => who[l.id][0] === u).reduce((a, l) => a + l.target, 0)]));
  assert.equal(Object.keys(who).length, 8, 'chaque partie a un prénom');
  assert.ok(Math.max(...Object.values(load)) - Math.min(...Object.values(load)) <= 4, `des parts proches : ${JSON.stringify(load)}`);
  assert.deepEqual([who.a, who.b, who.c1, who.d], [['lea'], ['lea'], ['hugo'], ['ines']], 'des parties qui se suivent');
  assert.deepEqual(who.i, who.f, 'l\'introduction et la conclusion à la même personne');
  // Ce qui est déjà pris le reste, et compte
  for (const id of ['a', 'b', 'c1']) G.give(s.chapters, id, 'who', ['lea']);
  const rest = G.split(s);
  assert.ok(!rest.a && !rest.c1 && !Object.values(rest).some(w => w.includes('lea')), 'Léa a déjà sa part');
  // Une partie bien plus lourde que les autres se fait à deux
  const big = project([ch('a', 'Un', 3), ch('b', 'Enquête', 14), ch('c', 'Trois', 3), ch('d', 'Quatre', 2)], { group: { ...s.group, m: members('Lea', 'Hugo', 'Ines', 'Sami') } });
  const pair = G.split(big);
  assert.equal(pair.b.length, 3);
  assert.equal(new Set(Object.values(pair).flat()).size, 4, 'et chacun·e a quelque chose à faire');
  // Deux parties pour trois : personne ne reste sans rien
  const w = G.split(project([ch('a', 'Un', 10), ch('b', 'Deux', 8)]));
  assert.deepEqual([w.a.length + w.b.length, new Set([...w.a, ...w.b]).size], [3, 3]);
  assert.deepEqual(G.split(project([])), {});
  assert.deepEqual(G.split(project([ch('a', 'Un', 5)], { group: { me: 'lea', m: members('Lea') } })), {}, 'une seule personne : tout ne lui revient pas d\'office');
}
// ── Des dates à rebours du rendu ──
{
  const at = n => ({ ...project([ch('a', 'Un', 5)]), deadline: addDays(T, n), dueFrom: T });
  const gaps = n => { const s = at(n); const l = G.landmarks(s, T); return l && [l.jets, l.relecture, l.commun, s.deadline].map(k => (k ? diffDays(T, k) : 0)); };
  assert.deepEqual([gaps(10), gaps(21), gaps(42), gaps(5), gaps(2)], [[5, 7, 8, 10], [13, 17, 19, 21], [26, 34, 38, 42], [3, 0, 4, 5], null]);
  assert.equal(proofDays(at(200), T), 28, 'un travail long garde quatre semaines');
  assert.equal(proofDays({ ...at(21), group: null }, T), 4, 'seul, rien ne change');
  const s = project([ch('i', 'Introduction', 2), ch('a', 'Contexte', 4), ch('b', 'Méthode', 4), ch('c', 'Analyse', 9), ch('d', 'Libre', 3), ch('f', 'Conclusion', 2)], { dueFrom: T });
  for (const id of ['a', 'b']) G.give(s.chapters, id, 'who', ['lea']);
  for (const id of ['i', 'f']) G.give(s.chapters, id, 'who', ['ines']);
  G.give(s.chapters, 'c', 'who', ['hugo']);
  const due = G.spreadDates(s, T);
  const { jets } = G.landmarks(s, T);
  assert.deepEqual([due.i, due.f], [jets, jets], 'l\'introduction et la conclusion le jour où tout doit être écrit');
  assert.ok(due.a < due.b && due.b < jets && due.c === due.b && due.d === due.b, `le corps du texte avant, pour tout le monde : ${JSON.stringify(due)}`);
  G.give(s.chapters, 'a', 'due', '2027-01-02');
  assert.ok(!('a' in G.spreadDates(s, T)), 'une date déjà donnée reste');
  assert.deepEqual(G.spreadDates({ ...s, deadline: null }, T), {});
}
// ── Partir : ce qui est fini garde son nom, le reste redevient libre ; la première arrivée prend le relais ──
{
  const s = project([ch('a', 'Un', 4, 4), ch('b', 'Deux', 6, 2), ch('c', 'Trois', 0, 0, [['c1', 'Trois un', 3], ['c2', 'Trois deux', 3]])]);
  for (const id of ['a', 'b', 'c']) G.give(s.chapters, id, 'who', ['lea', 'hugo']);
  s.group.t = { t1: { n: 'Page de garde', who: { lea: true }, o: 1 }, t2: { n: 'Relire', who: { lea: true }, ok: T, o: 2 } };
  const raw = { ...clone(G.toShared(s, 'lea')), by: 'lea', k: { lea: 'x', hugo: 'y' } };
  const after = G.applied(raw, G.freeing(raw, 'lea', T));
  assert.deepEqual([after.by, after.k, after.m.lea.out, after.p.a.who, after.p.b.who, after.p.c.who, after.t.t1.who, after.t.t2.who], ['hugo', { hugo: 'y' }, T, { hugo: true, lea: true }, { hugo: true }, { hugo: true }, {}, { lea: true }]);
  const wiped = G.applied(raw, G.freeing(raw, 'lea', T, { forget: true }));
  assert.ok(!JSON.stringify(wiped.p).includes('lea') && !wiped.m.lea && !JSON.stringify(wiped.t).includes('lea'), 'compte supprimé : son prénom ne reste nulle part');
  assert.deepEqual(G.freeing(raw, 'hugo', T, { keep: true }), [{ path: ['k', 'hugo'], op: 'del' }]);
}
// ── L'invitation : ce que voit qui a reçu le lien, et sa part ──
{
  const s = project([ch('a', 'Introduction', 2), ch('b', 'Enquête', 0, 0, [['b1', 'Terrain', 4, 4], ['b2', 'Résultats', 6]])]);
  G.give(s.chapters, 'b1', 'who', ['hugo']); G.give(s.chapters, 'b2', 'who', ['hugo', 'ines']); G.give(s.chapters, 'b2', 'due', '2027-01-08');
  s.group.t = { t1: { n: 'Page de garde', who: { hugo: true }, d: '2027-01-15', o: 1 } };
  const raw = G.inviteOf(G.toShared(s, 'lea'), G.teamFrom({ by: 'lea', k: { lea: 'x' }, code: 'K7MP4XQT' }, 'gabcdef'), 'lea');
  const inv = G.readInvite(clone(raw));
  assert.deepEqual([inv.id, inv.by, inv.title, inv.deadline, inv.people.map(p => [p.name, p.here])], ['gabcdef', 'Lea', 'Dossier', '2027-01-18', [['Lea', true], ['Hugo', false], ['Ines', false]]]);
  assert.deepEqual(inv.rows.map(r => [r.title, r.sub, r.pages, r.done]), [['Introduction', false, 2, false], ['Enquête', false, 0, false], ['Terrain', true, 4, true], ['Résultats', true, 6, false]]);
  const mine = G.shareIn(inv, 'hugo');
  assert.deepEqual([mine.rows.map(r => [r.title, r.due]), mine.pages, mine.tasks.map(t => [t.title, t.due])], [[['Résultats', '2027-01-08']], 3, [['Page de garde', '2027-01-15']]]);
  assert.ok(!JSON.stringify(raw).includes('undefined') && !Object.values(raw).includes(undefined));
  assert.deepEqual([G.readInvite(null), G.readInvite({ g: 'x/y' }), G.readInvite({ g: 'gabcdef', m: { '<b>': { n: 'x' } }, p: 'non' }).people], [null, null, []]);
}
// ── La fiche d'un cours, et les trois raisons d'aller voir un groupe ──
{
  const s = project([ch('a', 'Un', 4, 1), ch('b', 'Deux', 6)]);
  G.give(s.chapters, 'a', 'who', ['hugo']); G.give(s.chapters, 'a', 'due', '2026-12-26');
  s.group.days = { '2026-12-10': { hugo: 1 } };
  const card = () => G.readCard({ s: clone(G.cardOf(s)) });
  assert.deepEqual([card().people, card().last, card().rows[0].who, card().rows[0].written], [['Lea', 'Hugo', 'Ines'], '2026-12-10', ['Hugo'], 1]);
  assert.ok(!JSON.stringify(G.cardOf(s)).includes('hugo'), 'ni place ni jours de personne');
  assert.deepEqual([G.needsEye(card(), '2026-12-27').why, G.needsEye(card(), T).why, G.needsEye(card(), T).rows[0].title], ['still', 'due', 'Un'], 'une date passée de deux jours');
  G.give(s.chapters, 'a', 'due', '2027-01-08');
  assert.deepEqual([G.needsEye(card(), '2026-12-20').why, G.needsEye(card(), T).why, G.needsEye(card(), T).days], ['', 'still', 18]);
  assert.equal(G.needsEye(G.readCard({ s: G.cardOf(s, '2026-12-27') }), T).why, 'help');
  assert.equal(G.needsEye(G.readCard(null), T).why, '');
}
// ── Quoi de neuf depuis ma dernière visite ; qui a fait quoi ──
{
  const s = project([ch('a', 'Un', 4), ch('b', 'Deux', 6)]);
  const was = clone(G.toShared(s, 'lea'));
  G.give(s.chapters, 'a', 'who', ['hugo']); s.chapters[0].writtenPages = 4; s.group.days = { [T]: { hugo: 4 } };
  G.give(s.chapters, 'b', 'who', ['lea']); s.deadline = '2027-01-20';
  const news = G.newsOf(was, G.toShared(s, 'lea'), 'lea', T, [{ lea: true }, { lea: true, hugo: true }]);
  assert.deepEqual(news.map(x => x.k), ['deadline', 'mine', 'done', 'in', 'pages']);
  assert.deepEqual([news[1].titles, news[2].title, news[3].who, news[4].n], [['Deux'], 'Un', ['hugo'], 4]);
  assert.deepEqual([G.newsOf(was, was, 'lea', T), G.newsOf(null, was, 'lea', T)], [[], []]);
  s.group.t = { t1: { n: 'Page de garde', who: { ines: true }, ok: T, o: 1 } };
  assert.deepEqual(G.creditsOf(s).map(x => [x.name, x.parts.map(p => p.title), x.tasks]), [['Lea', [], []], ['Hugo', ['Un'], []], ['Ines', [], ['Page de garde']]]);
}
// ── Le code pour rejoindre ──
{
  const c = G.newCode();
  assert.match(c, /^[2-9A-HJKMNP-Z]{8}$/);
  assert.equal(G.cleanCode(`https://lejournaldebord.org/?groupe=${c}&x=1`), c);
  assert.deepEqual([G.cleanCode('k7mp 4xqt'), G.cleanCode(' K7MP-4XQT '), G.cleanCode('K7MP4XQ'), G.cleanCode('K7MP4XQ0'), G.cleanCode(null)], ['K7MP4XQT', 'K7MP4XQT', '', '', '']);
  assert.equal(G.sayCode('K7MP4XQT'), 'K7MP 4XQT');
}

// ── Au hasard : plusieurs appareils, hors connexion ou non. À la fin, tout le monde voit la même chose et aucune page ne manque ──
{
  let seed = 20261228;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const pick = l => l[Math.floor(rnd() * l.length)];
  for (let run = 0; run < 80; run++) {
    let n = 0;
    const id = () => `x${++n}`;
    const start = project([ch('a', 'Un', 6), ch('b', 'Deux', 8, 0, [['b1', 'Deux un', 4], ['b2', 'Deux deux', 4]]), ch('c', 'Trois', 5), ch('d', 'Quatre', 5)]);
    let server = clone(G.toShared(start, 'lea'));
    const all = ['lea', 'lea', 'hugo', 'ines'].map(u => ({ d: device(u, server, start), wait: [], on: true, undo: [] }));
    let noted = 0;
    const receive = x => x.d.get(x.wait.reduce((raw, ops) => G.applied(raw, ops), clone(server)));
    const flush = x => { while (x.wait.length) server = G.applied(server, x.wait.shift()); };
    for (let i = 0; i < 60; i++) {
      const x = pick(all);
      const s = x.d.state;
      const r = rnd();
      const list = G.leaves(s.chapters);
      if (r < 0.3) { const v = pick([1, 1, 2, 0.5]); const p = pick(list).id; x.undo.push([v, x.d.can(d => plus(d, p, v))]); noted += v; }
      else if (r < 0.36) G.give(s.chapters, pick(list).id, 'who', [pick(['lea', 'hugo', 'ines'])]);
      else if (r < 0.42) Plan.placeChapter(s.chapters, pick(s.chapters).id, Math.floor(rnd() * 4));
      else if (r < 0.46) Plan.add(s.chapters, { id: id(), title: `Neuve ${n}`, target: 3 }, rnd() < 0.5 ? { in: pick(s.chapters).id } : {});
      else if (r < 0.5) Plan.merge(s.chapters, bare(), pick(list).id);
      else if (r < 0.53 && x.undo.length) { const [v, undo] = x.undo.pop(); undo(); noted -= v; }
      else if (r < 0.74) { const ops = x.d.ops(); if (ops.length) x.wait.push(ops); }
      else if (r < 0.8) x.on = !x.on;
      else if (x.on) { flush(x); for (const o of all) if (o.on) receive(o); }
    }
    for (const x of all) { x.wait.push(x.d.ops()); flush(x); }
    for (const x of all) receive(x);
    const seen = x => x.d.state.chapters.map(c => [c.id, c.title, c.who, c.ex, c.subsections]);
    for (const x of all) {
      assert.deepEqual(seen(x), seen(all[0]));
      assert.ok(Math.abs(total(x.d.state) - noted) < 0.05, `essai ${run} : total ${total(x.d.state)}, notées ${noted}`);
      assert.ok(Math.abs(daysum(x.d.state) - noted) < 0.05, `essai ${run} : jours ${daysum(x.d.state)}, notées ${noted}`);
    }
  }
}
console.log('groupes.js : écrire à plusieurs OK');
