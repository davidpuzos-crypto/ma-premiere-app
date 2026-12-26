// Écrits de groupe (groupes.js) : partager un plan sans rien perdre, se le répartir, se donner des dates.
import assert from 'node:assert/strict';
import * as G from '../groupes.js';
import * as Plan from '../plan.js';
import { proofDays, diffDays, addDays, sayDate, aimPassed } from '../core.js';

const T = '2026-12-28';
const clone = x => JSON.parse(JSON.stringify(x));
const members = (...names) => Object.fromEntries(names.map((n, i) => [n.toLowerCase(), { n, at: `2026-12-0${i + 1}` }]));
const project = (chapters, more = {}) => ({ documentTitle: 'Dossier', workType: 'rapport', deadline: '2027-01-18', introLast: true, chapters, activity: {}, writer: {},
  writingDays: [1, 2, 3, 4, 5], pauses: [], extraDays: [], sessions: [], group: { id: 'g', me: 'lea', m: members('Lea', 'Hugo', 'Ines'), days: {}, t: {}, here: {} }, ...more });
const ch = (id, title, target, written = 0, subs = []) => ({ id, title, targetPages: target, writtenPages: written, expanded: true, subsections: subs.map(([i, t, n, w = 0]) => ({ id: i, title: t, targetPages: n, writtenPages: w })) });
const total = s => Math.round(G.leaves(s.chapters).reduce((a, l) => a + l.written, 0) * 10) / 10;
const daysum = s => Math.round(Object.values(s.activity).reduce((a, v) => a + v, 0) * 100) / 100;
const bare = () => ({ off: {}, own: {}, moves: [] });
const flat = s => s.replace(/[\u00A0\u202F]/g, ' ');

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
const plus = (d, id, n, day = T) => { const p = d.part(id); p.writtenPages = Math.round((p.writtenPages + n) * 10) / 10; d.state.activity[day] = (d.state.activity[day] || 0) + n; G.noteOn(d.state, id, n, day); };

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
  assert.ok(!JSON.stringify(shared).includes('['), 'aucune liste dans le document : tout y est en tables, qui se fondent');
}
// Deux sous-parties changent de chapitre au même moment : le texte des deux suivra (writer.moves)
{
  const start = [ch('a', 'Méthode', 6, 0, [['s1', 'Entretiens', 3], ['s2', 'Chiffres', 3], ['s3', 'Limites', 2]]), ch('b', 'Résultats', 4, 0, [['b1', 'Portraits', 2]]), ch('c', 'Discussion', 4, 0, [['c1', 'Débat', 2]])];
  const go = (id, to) => d => { const r = Plan.placeSub(d.state.chapters, id, to, 0); assert.ok(r.ok); d.state.writer = { ...d.state.writer, moves: Plan.follow(d.state.writer.moves, r.moves, r.pass) }; };
  const { A, B, server } = together(start, go('s1', 'b'), go('s2', 'c'), { writer: { on: true, asked: true } });
  const waits = d => d.state.writer.moves.map(m => `${m.id}<${m.from}`).sort();
  assert.deepEqual([waits(A), waits(B)], [['s1<a', 's2<a'], ['s1<a', 's2<a']]);
  assert.deepEqual(A.state.chapters.map(c => c.subsections.map(x => x.id)), [['s3'], ['s1', 'b1'], ['s2', 'c1']]);
  // L'un arrive à sa place pendant qu'un troisième part : aucun des deux gestes ne défait l'autre, et l'ordre reste celui des gestes
  A.state.writer.moves = A.state.writer.moves.filter(m => m.id !== 's1');
  go('s3', 'b')(B);
  let last = server;
  for (const ops of [A.ops(), B.ops()]) last = G.applied(last, ops);
  A.get(last); B.get(last);
  assert.deepEqual([waits(A), waits(B)], [['s2<a', 's3<a'], ['s2<a', 's3<a']]);
  assert.deepEqual([A.ops(), B.ops()], [[], []]);
  // Un passage peut attendre deux fois : à sa place, et dans une ancienne copie (as)
  A.state.writer.moves = [{ id: 's1', from: 'a', as: 's2' }, ...A.state.writer.moves, { id: 's1', from: 'c' }];
  last = G.applied(last, A.ops()); B.get(last);
  assert.deepEqual(B.state.writer.moves, A.state.writer.moves);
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
  // Deux « + » en font deux, et la journée du groupe dit quelle partie a avancé
  let r = together(plan(), A => plus(A, 'b', 1), B => { plus(B, 'b', 2); plus(B, 'a', 0.5); });
  assert.deepEqual([total(r.s), r.A.state.activity[T], r.B.state.activity[T], r.A.state.group.days[T]], [7.5, 3.5, 3.5, { b: 3, a: 0.5 }]);
  // Un changement qui ne dit pas quelle partie (un ancien écran, un import) compte quand même dans la journée
  r = together(plan(), A => { A.state.activity[T] = 2; }, B => plus(B, 'b', 1));
  assert.deepEqual([r.s.activity[T], r.s.group.days[T]], [3, { b: 1, _: 2 }]);
  // L'une renomme, l'autre déplace et change la date de rendu : tout reste
  r = together(plan(), A => { A.part('b').title = 'Notre enquête'; }, B => { Plan.placeChapter(B.state.chapters, 'b', 0); B.state.deadline = '2027-01-20'; });
  assert.deepEqual([r.s.chapters.map(c => c.title), r.s.deadline], [['Notre enquête', 'Introduction', 'Conclusion'], '2027-01-20']);
  // « Je la prends », à deux au même moment : les deux y sont, et chacune le voit
  r = together(plan(), A => G.give(A.state.chapters, 'b', 'who', ['lea']), B => G.give(B.state.chapters, 'b', 'who', ['hugo']));
  assert.deepEqual(r.s.chapters[1].who, ['hugo', 'lea']);
  // Un prénom ajouté de chaque côté, une tâche, une heure pour écrire : rien ne s'efface
  r = together(plan(), A => { G.addPeople(A.state.group.m, ['Sami'], '2026-12-28T10:00:00.000Z', () => 'psami'); A.state.group.t = { t1: { n: 'Page de garde', who: { lea: true }, o: 1 } }; },
    B => { G.addPeople(B.state.group.m, ['Zoé'], '2026-12-28T10:00:00.000Z', () => 'pzoe'); B.state.group.meet = { on: true, days: [4, 1], time: '18:00', len: 60 }; });
  assert.deepEqual([G.placesOf(r.s.group.m).map(u => r.s.group.m[u].n), Object.keys(r.s.group.t), r.s.group.meet.days], [['Lea', 'Hugo', 'Ines', 'Sami', 'Zoé'], ['t1'], [1, 4]]);
  // L'une découpe un chapitre pendant que l'autre y ajoute deux pages : elles restent dans le total
  r = together(plan(), A => Plan.split(A.state.chapters, 'b', ['Terrain', 'Résultats'], (() => { let n = 0; return () => `n${++n}`; })()), B => plus(B, 'b', 2));
  assert.deepEqual([total(r.s), r.s.chapters[1].subsections.length], [6, 2]);
  plus(r.A, 'n2', 1);
  assert.deepEqual(r.A.ops().map(x => [x.path.join('.'), x.v]), [['p.n2.writtenPages', 1], [`days.${T}.n2`, 1]]);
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
  assert.deepEqual([total(r.s), daysum(r.s)], [0, -1], 'et une seule page de moins dans la journée');
  plus(r.A, 'a', 1);
  const next = G.applied(r.server, r.A.ops());
  assert.deepEqual([G.cleanShared(next).p.a.writtenPages, G.cleanShared(next).days], [1, {}]);
  // Le chapitre est découpé pendant que l'autre en retire plus de pages que sa première partie n'en a : la seconde n'en perd pas deux fois
  r = together([ch('b', 'Deux', 6, 3)], A => { Plan.split(A.state.chapters, 'b', ['Un', 'Deux'], (() => { let n = 0; return () => `n${++n}`; })()); A.part('n1').writtenPages = 1; A.part('n2').writtenPages = 2; }, B => plus(B, 'b', -2));
  assert.deepEqual([total(r.s), daysum(r.s)], [1, -2]);
  // Rangées l'une sous l'autre au même moment : aucune ne disparaît
  r = together([ch('a', 'Un', 4), ch('b', 'Deux', 6)], A => Plan.toSub(A.state.chapters, 'b', 'a', () => 'n1'), B => Plan.toSub(B.state.chapters, 'a', 'b', () => 'n2'));
  assert.deepEqual(G.leaves(r.s.chapters).filter(l => 'ab'.includes(l.id)).length, 2);
  // et l'on peut encore ranger quelque chose dessous
  Plan.add(r.A.state.chapters, { id: 'n9', title: 'Dedans', target: 2 }, { in: 'a' });
  const sorted = G.applied(r.server, r.A.ops());
  assert.equal(G.cleanShared(sorted).p.n9.up, 'a');
  assert.deepEqual(r.A.ops(), []);
}
// ── Une partie retirée pendant qu'on y écrivait : ses pages l'attendent, et on peut la remettre ──
{
  const r = together([ch('a', 'Introduction', 4, 1), ch('b', 'Enquête', 10, 3), ch('c', 'Conclusion', 2)], A => { A.state.chapters.splice(1, 1); }, B => plus(B, 'b', 2));
  assert.deepEqual([r.s.chapters.map(c => c.id), total(r.s), r.s.activity[T]], [['a', 'c'], 1, 2]);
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
// Un chapitre retiré, puis remis pendant qu'on corrige sa seule sous-partie, devenue un chapitre : chacun garde ses pages
{
  const start = project([ch('a', 'Un', 4), ch('n', 'Neuve', 4, 2)]);
  const raw = clone(G.toShared(start, 'lea'));
  Object.assign(raw.p.a, { writtenPages: 4, gone: { by: 'hugo', d: T } });
  raw.p.n.up = 'a';
  const A = device('lea', raw, start);
  assert.deepEqual(A.state.chapters.map(x => [x.id, x.writtenPages]), [['n', 2]]);
  const back = A.shared();
  delete back.p.a.gone;
  A.show(G.cleanShared(back));
  plus(A, 'n', -1);
  const next = G.applied(raw, A.ops());
  assert.deepEqual([Object.fromEntries(Object.entries(G.cleanShared(next).p).map(([k, x]) => [k, x.writtenPages])), A.ops()], [{ a: 4, n: 1 }, []]);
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
  assert.deepEqual([B.state.chapters[0].title, total(B.state), B.state.activity[T]], ['Un', 5, 2]);
  // Mon « + » annulé n'enlève que le mien, avant ou après l'arrivée des autres
  for (const late of [false, true]) {
    ({ server, A, B } = begin());
    undo = A.can(d => plus(d, 'a', 1));
    server = G.applied(server, A.ops());
    plus(B, 'a', 2); server = G.applied(server, B.ops());
    if (late) A.get(server);
    undo();
    server = G.applied(server, A.ops()); A.get(server);
    assert.deepEqual([A.part('a').writtenPages, A.state.activity[T], A.state.group.days[T]], [3, 2, { a: 2 }]);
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
  // Le premier morceau d'un chapitre découpé avait repris ses pages : il reste, et elles ne comptent pas deux fois
  ({ server, A, B } = begin());
  undo = A.can(d => Plan.add(d.state.chapters, { id: 'n', title: 'Neuve', target: 3 }, { in: 'c' }));
  server = G.applied(server, A.ops()); B.get(server); plus(B, 'n', 1); server = G.applied(server, B.ops()); A.get(server);
  assert.deepEqual([undo(), A.part('n').writtenPages, total(A.state)], [[['p', 'n']], 3, 4]);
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
  assert.deepEqual(G.teamFrom({ v: 3, k: { lea: 'abc' }, code: 'K7MP4XQT' }, 'g'), { id: 'g', v: 3, here: { lea: true }, code: 'K7MP4XQT', course: '' });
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
  assert.deepEqual([G.placesOf(m).length, G.nameOf(m, 'p2x'), G.nameOf(m, 'zzz')], [4, 'hugo', '']);
  assert.match(G.newPlace(), /^p[a-z2-9]{8}$/);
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
// « C'est écrit » : la partie compte pour finie avec les pages qu'elle a, et le total suit
{
  const s = project([ch('a', 'Introduction', 2, 2), ch('b', 'Enquête', 14, 6.5), ch('c', 'Analyse', 0, 0, [['c1', 'Un', 4, 1], ['c2', 'Deux', 4]])]);
  const row = id => { const l = G.leaves(s.chapters).find(x => x.id === id); return [l.done, l.target, l.left]; };
  assert.deepEqual([row('a'), row('b')], [[true, 2, 0], [false, 14, 7.5]]);
  G.give(s.chapters, 'b', 'review', 'sent');
  G.give(s.chapters, 'c', 'review', 'ok');
  assert.deepEqual([row('b'), row('c1'), row('c2')], [[true, 6.5, 0], [true, 1, 0], [true, 0, 0]]);
  const back = G.fromShared(G.toShared(s, 'lea'), s, 'lea');
  assert.deepEqual([back.chapters[1].review, back.chapters[1].targetPages], ['sent', 14], 'ce qui était prévu reste écrit : « Annuler » n\'a rien à deviner');
}
// Où en sont les parties de chaque personne : à plusieurs, elles se partagent, et la somme des personnes fait le total
{
  const s = project([ch('a', 'Introduction', 2, 2), ch('b', 'Enquête', 10, 4), ch('c', 'Analyse', 8, 1), ch('d', 'Conclusion', 2)]);
  s.group.here = { lea: true };
  G.give(s.chapters, 'a', 'who', ['lea']); G.give(s.chapters, 'b', 'who', ['lea', 'hugo']); G.give(s.chapters, 'c', 'who', ['ines']);
  G.give(s.chapters, 'b', 'due', '2027-01-04');
  assert.deepEqual(G.peopleOf(s).map(x => [x.name, x.target, x.written, x.left, x.here, x.me, x.done]), [['Lea', 7, 4, 3, true, true, false], ['Hugo', 5, 2, 3, false, false, false], ['Ines', 8, 1, 7, false, false, false]]);
  assert.deepEqual(G.freeParts(s).map(l => l.id), ['d']);
  // Ma part : la partie en cours, avec qui, et pour quand
  const mine = G.myShare(s, T, '2027-01-10');
  assert.deepEqual([mine.next.id, mine.next.with, mine.left, mine.by, mine.late, mine.done, mine.parts.length], ['b', ['hugo'], 6, '2027-01-04', false, false, 2]);
  assert.equal(G.myShare(s, '2027-01-05', '2027-01-10').late, true);
  assert.equal(G.myShare(project([ch('a', 'Un', 4)]), T), null);
  // Sans date à elle, une partie suit celle du groupe : ce n'est jamais « ma » date qui est passée
  G.give(s.chapters, 'b', 'due', '');
  assert.deepEqual([G.myShare(s, '2027-01-12', '2027-01-10').by, G.myShare(s, '2027-01-12', '2027-01-10').late], ['2027-01-10', false]);
  // L'introduction vient après le reste, sauf si l'on a dit le contraire ; tout est écrit : il n'y a plus de suivante
  G.give(s.chapters, 'd', 'who', ['ines']);
  const ines = () => G.myShare({ ...s, group: { ...s.group, me: 'ines' } }, T, '2027-01-10');
  assert.equal(ines().next.id, 'c');
  G.give(s.chapters, 'c', 'review', 'sent'); G.give(s.chapters, 'd', 'review', 'ok');
  assert.deepEqual([ines().done, ines().next, ines().left], [true, null, 0]);
}
// La fin du groupe est celle des dernières parties, pas la moyenne
{
  const s = project([ch('a', 'Un', 20, 14), ch('b', 'Deux', 20, 2)], { deadline: '2027-06-30', trackedSince: '2026-11-23' });
  G.give(s.chapters, 'a', 'who', ['lea']); G.give(s.chapters, 'b', 'who', ['hugo']);
  for (let i = 1; i <= 35; i++) for (const [id, on] of [['a', i % 5 < 2], ['b', i % 17 === 0]]) if (on) { const k = addDays(T, -i); s.activity[k] = (s.activity[k] || 0) + 1; G.noteOn(s, id, 1, k); }
  const all = G.teamForecast(s, { total: 40, written: 16 }, T);
  assert.ok(diffDays(T, all.projectedEnd) > 200, `la partie de Hugo avance lentement : ${all.projectedEnd}`);
  assert.equal(all.status, 'behind');
  const even = G.teamForecast({ ...s, chapters: [ch('a', 'Un', 40, 16)] }, { total: 40, written: 16 }, T);
  assert.ok(even.projectedEnd < all.projectedEnd, 'sans prénoms, le rythme de tous');
  // Un chapitre découpé depuis : ce qu'on y avait noté va à qui s'en charge à présent
  const cut = { ...s, chapters: [ch('a', 'Un', 20, 14), ch('b', 'Deux', 0, 0, [['b1', 'Un', 10, 2], ['b2', 'Deux', 10]])] };
  G.give(cut.chapters, 'a', 'who', ['lea']); G.give(cut.chapters, 'b1', 'who', ['hugo']); G.give(cut.chapters, 'b2', 'who', ['hugo']);
  assert.equal(G.teamForecast(cut, { total: 40, written: 16 }, T).projectedEnd, all.projectedEnd);
}

// ── Se répartir ──
{
  const loads = (s, r) => { const out = Object.fromEntries(G.placesOf(s.group.m).map(u => [u, 0])); for (const l of G.leaves(s.chapters)) { const w = r.p[l.id] || l.who; for (const u of w) out[u] += l.left / w.length; } return out; };
  const gap = l => Math.max(...Object.values(l)) - Math.min(...Object.values(l));
  const s = project([ch('i', 'Introduction', 2), ch('a', 'Contexte', 5), ch('b', 'Méthode', 5), ch('c', 'Enquête', 0, 0, [['c1', 'Terrain', 4], ['c2', 'Résultats', 6]]), ch('d', 'Discussion', 5), ch('f', 'Conclusion', 2), ch('x', 'Annexes', 1)]);
  const r = G.split(s);
  assert.equal(Object.keys(r.p).length, 8, 'chaque partie a un prénom');
  assert.ok(gap(loads(s, r)) <= 4, `des parts proches : ${JSON.stringify(loads(s, r))}`);
  assert.deepEqual([r.p.a, r.p.b], [r.p.a, r.p.a], 'des parties qui se suivent');
  assert.deepEqual(r.p.i, r.p.f, 'l\'introduction et la conclusion à la même personne');
  // Ce qui est déjà pris le reste, et compte
  for (const id of ['a', 'b', 'c1']) G.give(s.chapters, id, 'who', ['lea']);
  const rest = G.split(s).p;
  assert.ok(!rest.a && !rest.c1 && !Object.values(rest).some(w => w.includes('lea')), 'Léa a déjà sa part');
  // Une partie bien plus lourde que les autres se fait à plusieurs
  const crew = (...names) => ({ group: { ...s.group, m: members(...names) } });
  const big = project([ch('i', 'Introduction', 3), ch('a', 'Le travail saisonnier en France', 6), ch('b', 'Enquête', 14), ch('c', 'Qui part, et pourquoi', 5), ch('f', 'Conclusion', 3)], crew('Lea', 'Hugo', 'Ines', 'Sami', 'Zoe'));
  const pair = G.split(big);
  assert.ok(pair.p.b.length >= 2 && new Set(pair.p.b).size === pair.p.b.length);
  assert.ok(gap(loads(big, pair)) <= 2, `cinq personnes, 31 pages : ${JSON.stringify(loads(big, pair))}`);
  // Deux parties pour trois : personne ne reste sans rien
  const w = G.split(project([ch('a', 'Un', 10), ch('b', 'Deux', 8)])).p;
  assert.deepEqual([w.a.length + w.b.length, new Set([...w.a, ...w.b]).size], [3, 3]);
  assert.deepEqual([G.split(project([])), G.split(project([ch('a', 'Un', 5)], crew('Lea')))], [{ p: {}, t: {} }, { p: {}, t: {} }], 'une seule personne : tout ne lui revient pas d\'office');
  // Les tâches sans pages vont à qui en a le moins ; ce qui est fait, ou déjà pris, ne bouge pas
  const jobs = project([ch('a', 'Un', 6), ch('b', 'Deux', 6), ch('c', 'Trois', 3)]);
  jobs.group.t = { t1: { n: 'Bibliographie', o: 1 }, t2: { n: 'Mise en page', o: 2 }, t3: { n: 'Dépôt', o: 3, who: { lea: true } }, t4: { n: 'Sommaire', o: 4, ok: T } };
  assert.deepEqual(G.split(jobs).t, { t1: ['ines'], t2: ['ines'] });
  // Qui a déjà écrit sa part n'en reçoit pas une seconde
  const ahead = project([ch('a', 'Un', 8, 8), ch('b', 'Deux', 8), ch('c', 'Trois', 4), ch('d', 'Quatre', 4)]);
  G.give(ahead.chapters, 'a', 'who', ['lea']);
  assert.deepEqual(G.split(ahead).p, { b: ['hugo'], c: ['ines'], d: ['ines'] });
  // Des plans et des groupes tirés au sort : tout est pris, personne sans rien, personne deux fois sur la même partie
  let seed = 7;
  const rnd = n => { seed = seed * 48271 % 2147483647; return seed % n; };
  for (let run = 0; run < 300; run++) {
    const n = 2 + rnd(7);
    const parts = Array.from({ length: 1 + rnd(9) }, (_, i) => ch(`p${i}`, rnd(6) ? `Partie ${i}` : 'Conclusion', rnd(16)));
    const x = project(parts, crew(...'ABCDEFGHI'.slice(0, n)));
    for (const p of parts) if (!rnd(4)) G.give(parts, p.id, 'who', [G.placesOf(x.group.m)[rnd(n)]]);
    const out = G.split(x);
    const got = new Set();
    for (const l of G.leaves(parts)) if (!l.done) { const u = out.p[l.id] || l.who; assert.ok(u.length && new Set(u).size === u.length, `essai ${run} : ${l.id} ${u}`); u.forEach(y => got.add(y)); }
    assert.equal(got.size, n, `essai ${run} : quelqu'un n'a rien`);
  }
}
// ── Une seule date pour tout le monde : celle du rendu, moins le temps de se relire ──
{
  const at = n => ({ ...project([ch('a', 'Un', 5)]), deadline: addDays(T, n), dueFrom: T });
  assert.deepEqual([10, 21, 42, 5, 2].map(n => diffDays(T, G.endOf(at(n), T))), [5, 13, 26, 3, 2]);
  assert.equal(proofDays(at(200), T), 28, 'un travail long garde quatre semaines');
  assert.equal(proofDays({ ...at(21), group: null }, T), 4, 'seul, rien ne change');
  assert.deepEqual([G.endOf({ ...at(21), marginDays: 3 }, T), G.endOf({ ...at(21), deadline: null }, T)], [addDays(T, 18), '']);
  assert.equal(G.endOf(G.toShared(at(21), 'lea'), T), G.endOf(at(21), T), 'la même, lue dans ce qui est commun');
  // Le jour convenu vaut jusqu'au soir ; le lendemain, le temps pour relire cède, et l'on sait dire quel jour est passé
  const s = at(21), day = addDays(T, 13);
  assert.deepEqual([12, 13, 14, 20, 21, 22].map(n => [diffDays(T, G.endOf(s, addDays(T, n))), G.endPassed(s, addDays(T, n))]), [[13, ''], [13, ''], [20, day], [20, day], [21, day], [21, '']]);
  assert.equal(G.endPassed({ ...s, dueFrom: addDays(T, 15) }, addDays(T, 16)), '', 'une date donnée après coup n\'a pas de jour manqué');
  assert.equal(proofDays({ ...s, group: null }, addDays(T, 17)), 1, 'seul, il cède le matin même');
  assert.equal(aimPassed({ ...s, group: null }, addDays(T, 18)), addDays(T, 17));
}
// ── La prévision du groupe ne s'arrête pas à qui n'a pas encore de compte ──
{
  const s = { ...project([ch('a', 'Un', 10, 4), ch('b', 'Deux', 10, 1), ch('c', 'Trois', 10, 5)]), deadline: '2027-06-18', trackedSince: addDays(T, -30), startDate: addDays(T, -30) };
  [['a', 'lea'], ['b', 'hugo'], ['c', 'ines']].forEach(([id, who]) => G.give(s.chapters, id, 'who', [who]));
  for (let i = 1; i < 28; i += 3) { s.activity[addDays(T, -i)] = 1; s.group.days[addDays(T, -i)] = i % 2 ? { a: 1 } : { c: 1 }; }
  s.activity[addDays(T, -21)] = 1; s.group.days[addDays(T, -21)] = { b: 1 };          // une page de Hugo, notée par quelqu'un d'autre
  const end = here => G.teamForecast({ ...s, group: { ...s.group, here } }, G.sums(s.chapters), T).projectedEnd;
  assert.ok(end({ lea: true, hugo: true, ines: true }) > addDays(end({ lea: true, ines: true }), 60), 'une seule page notée à son nom : son rythme n\'en est pas un');
}
// ── Partir : le prénom s'efface, ses parties redeviennent à prendre, les pages restent ──
{
  const s = project([ch('a', 'Un', 4, 4), ch('b', 'Deux', 6, 2), ch('c', 'Trois', 0, 0, [['c1', 'Trois un', 3], ['c2', 'Trois deux', 3]])]);
  for (const id of ['a', 'b', 'c']) G.give(s.chapters, id, 'who', ['lea', 'hugo']);
  s.group.t = { t1: { n: 'Page de garde', who: { lea: true }, o: 1 }, t2: { n: 'Relire', who: { lea: true }, ok: T, o: 2 } };
  s.activity[T] = 6; s.group.days = { [T]: { a: 4, b: 2 } };
  const raw = { ...clone(G.toShared(s, 'lea')), k: { lea: 'x', hugo: 'y' } };
  const after = G.applied(raw, G.freeing(raw, 'lea'));
  assert.ok(!JSON.stringify(after).includes('lea') && !JSON.stringify(after).includes('Lea'), 'son prénom ne reste nulle part');
  assert.deepEqual([after.k, after.p.a.who, after.p.c.who, after.t.t1.who, after.days[T]], [{ hugo: 'y' }, { hugo: true }, { hugo: true }, {}, { a: 4, b: 2 }]);
  assert.deepEqual(G.cleanShared(after).t.t1, { n: 'Page de garde', o: 1 }, 'une tâche sans personne est à prendre');
  assert.deepEqual(G.freeing(raw, 'hugo', { keep: true }), [{ path: ['k', 'hugo'], op: 'del' }]);
  // Un appareil resté hors connexion confie encore une partie à un prénom effacé : elle est à prendre
  const late = G.cleanShared(G.applied(after, [{ path: ['p', 'b', 'who', 'lea'], op: 'set', v: true }, { path: ['p', 'b', 'who', 'hugo'], op: 'del' }]));
  assert.equal(late.p.b.who, undefined);
}
// ── L'invitation : ce que voit qui a reçu le lien, et sa part ──
{
  const s = project([ch('a', 'Introduction', 2), ch('b', 'Enquête', 0, 0, [['b1', 'Terrain', 4, 4], ['b2', 'Résultats', 6]])]);
  G.give(s.chapters, 'b1', 'who', ['hugo']); G.give(s.chapters, 'b2', 'who', ['hugo', 'ines']); G.give(s.chapters, 'b2', 'due', '2027-01-08');
  s.group.t = { t1: { n: 'Page de garde', who: { hugo: true }, d: '2027-01-15', o: 1 } };
  const raw = G.inviteOf(G.toShared(s, 'lea'), G.teamFrom({ k: { lea: 'x' }, code: 'K7MP4XQT' }, 'gabcdef'), T);
  const inv = G.readInvite(clone(raw));
  assert.deepEqual([inv.id, inv.by, inv.title, inv.deadline, inv.people.map(p => [p.name, p.here])], ['gabcdef', 'Lea', 'Dossier', '2027-01-18', [['Lea', true], ['Hugo', false], ['Ines', false]]]);
  assert.deepEqual(inv.rows.map(r => [r.title, r.sub, r.pages, r.done]), [['Introduction', false, 2, false], ['Enquête', false, 0, false], ['Terrain', true, 4, true], ['Résultats', true, 6, false]]);
  // Elle reste au nom de la première personne entrée, qui que ce soit qui ait changé le plan depuis
  const by = k => G.readInvite(clone(G.inviteOf(G.toShared(s, 'ines'), G.teamFrom({ k }, 'gabcdef'), T))).by;
  assert.deepEqual([by({ ines: 'x', hugo: 'y', lea: 'z' }), by({ ines: 'x', hugo: 'y' }), by({ ines: 'x' }), by({})], ['Lea', 'Hugo', 'Ines', '']);
  const mine = G.shareIn(inv, 'hugo');
  assert.deepEqual([mine.rows.map(r => [r.title, r.due, r.with]), mine.pages, mine.by, mine.tasks.map(t => [t.title, t.due])], [[['Résultats', '2027-01-08', ['Ines']]], 6, '2027-01-08', [['Page de garde', '2027-01-15']]], 'les pages du plan, et avec qui');
  assert.equal(G.sayMine(mine), 'Résultats (avec Ines) et Page de garde');
  assert.deepEqual([inv.end, G.shareIn(inv, 'lea').pages], [G.endOf(s, T), 0]);
  // Les pages déjà écrites n'y sont pas ; ce qui est écrit, ou relu, se dit en un mot
  const seen = project([ch('a', 'Un', 10, 3), ch('b', 'Deux', 8, 5)]);
  G.give(seen.chapters, 'b', 'review', 'ok');
  assert.deepEqual(G.readInvite(clone(G.inviteOf(G.toShared(seen, 'lea'), G.teamFrom({}, 'gabcdef'), T))).rows.map(r => [r.pages, r.done, r.read]), [[10, false, false], [5, true, true]]);
  assert.ok(!JSON.stringify(raw).includes('undefined') && !Object.values(raw).includes(undefined));
  assert.deepEqual([G.readInvite(null), G.readInvite({ g: 'x/y' }), G.readInvite({ g: 'gabcdef', m: { '<b>': { n: 'x' } }, p: 'non' }).people], [null, null, []]);
}
// ── La fiche d'un cours, et les trois raisons d'aller voir un groupe ──
{
  const s = project([ch('a', 'Un', 4, 1), ch('b', 'Deux', 6)]);
  G.give(s.chapters, 'a', 'who', ['hugo']); G.give(s.chapters, 'a', 'due', '2026-12-26');
  s.activity = { '2026-12-10': 1 };
  const card = (today = T) => G.readCard({ s: clone(G.cardOf(s, today)) });
  assert.deepEqual([card().people, card().last, card().rows[0].who, card().end], [['Lea', 'Hugo', 'Ines'], '2026-12-10', ['Hugo'], G.endOf(s, T)]);
  assert.ok(!JSON.stringify(G.cardOf(s, T)).includes('hugo') && !card().rows.some(r => r.pages), 'ni place, ni nombre de pages à côté d\'un prénom');
  assert.deepEqual([G.needsEye(card(), '2026-12-27').why, G.needsEye(card(), T).why, G.needsEye(card(), T).rows[0].title], ['still', 'due', 'Un'], 'une date passée de deux jours');
  G.give(s.chapters, 'a', 'due', '2027-01-08');
  assert.deepEqual([G.needsEye(card(), '2026-12-20').why, G.needsEye(card(), T).why, G.needsEye(card(), T).days], ['', 'still', 18]);
  // La date commune passée, sans que tout soit écrit
  s.activity = { [G.endOf(s, T)]: 1 };
  assert.equal(G.needsEye(card(), addDays(G.endOf(s, T), 2)).rows.map(r => r.title).join(), 'Un,Deux');
  s.help = '2026-12-27';
  assert.equal(G.needsEye(card(), T).why, 'help');
  // La date de rendu, ou le mois quand on ne connaît que lui : jamais un jour que personne n'a donné
  const due = () => [card().deadline, card().deadlineMonth, G.dueOn(card(), T).replace(/\u00A0/g, ' ')];
  assert.deepEqual(due(), ['2027-01-18', false, 'le 18 janvier']);
  Object.assign(s, { deadline: '2027-01-31', deadlineMonth: true });
  assert.deepEqual(due(), ['2027-01-31', true, 'en janvier 2027']);
  s.deadline = null;
  assert.deepEqual([card().deadline, card().deadlineMonth], ['', false]);
  assert.equal(G.needsEye(G.readCard(null), T).why, '');
}
// ── Quoi de neuf depuis ma dernière visite ; qui a fait quoi ; ce qu'on dit au groupe ──
{
  const s = project([ch('a', 'Un', 4), ch('b', 'Deux', 6), ch('c', 'Trois', 5)]);
  const was = clone(G.toShared(s, 'lea'));
  G.give(s.chapters, 'a', 'who', ['hugo']); s.chapters[0].writtenPages = 4; s.activity[T] = 4; G.noteOn(s, 'a', 4, T);
  G.give(s.chapters, 'b', 'who', ['lea']); G.give(s.chapters, 'c', 'who', ['ines']); s.deadline = '2027-01-20';
  const news = G.newsOf(was, G.toShared(s, 'lea'), 'lea', T, [{ lea: true }, { lea: true, hugo: true }]);
  assert.deepEqual(news.map(x => x.k), ['deadline', 'mine', 'done', 'taken', 'in'], '« Un » est écrit : ses pages ne s\'annoncent pas en plus');
  assert.deepEqual([news[1].title, news[2].title, news[3].who, news[4].who], ['Deux', 'Un', ['ines'], ['hugo']]);
  const more = clone(s);
  more.chapters[2].writtenPages = 2; more.activity[T] += 2; G.noteOn(more, 'c', 2, T);
  assert.deepEqual(G.newsOf(was, G.toShared(more, 'lea'), 'lea', T).filter(x => x.k === 'pages'), [{ k: 'pages', parts: [{ id: 'c', title: 'Trois', n: 2 }], n: 2 }]);
  assert.deepEqual([G.newsOf(was, was, 'lea', T), G.newsOf(null, was, 'lea', T)], [[], []]);
  // Ce que j'ai fait moi-même, dans ma partie, n'est pas une nouvelle
  const mine = clone(G.toShared(s, 'lea'));
  s.chapters[1].writtenPages = 2; s.activity[T] += 2; G.noteOn(s, 'b', 2, T);
  assert.deepEqual(G.newsOf(mine, G.toShared(s, 'lea'), 'lea', T), []);
  s.group.t = { t1: { n: 'Page de garde', who: { ines: true }, ok: T, o: 1 } };
  assert.deepEqual(G.creditsOf(s).map(x => [x.name, x.parts.map(p => p.title), x.tasks]), [['Lea', ['Deux'], []], ['Hugo', ['Un'], []], ['Ines', [], ['Page de garde']]]);

  // Les messages : tout ce que le groupe doit savoir, sans qu'aucun prénom soit à côté d'un retard ou d'un nombre
  s.group.t.t2 = { n: 'Bibliographie', o: 2 };
  s.chapters.push(ch('d', 'Conclusion', 3));
  const end = G.endOf(s, T);
  assert.deepEqual(G.sayPlan(s, T).split('\n'), ['Qui fait quoi dans « Dossier » :', 'Lea : Deux', 'Ines : Trois', 'À prendre : Conclusion, Bibliographie', `Tout est à finir pour le ${G.nearly(end, T)}. Rien n'est figé, on peut encore changer.`]);
  assert.deepEqual(G.sayWhere(s, { written: 6, total: 18 }, T).replace(/\u00A0/g, ' ').split('\n'), ['Dossier, à rendre le 20 janvier : 6 pages sur 18.', 'Écrit : Un', 'En cours : Deux', 'Pas commencé : Trois', 'À prendre : Conclusion (3 pages)', `À finir pour le ${G.nearly(end, T)}.`]);
  assert.ok(!/Lea|Hugo|Ines/.test(G.sayWhere(s, { written: 6, total: 18 }, T)));
  assert.deepEqual([['Hugo'], ['Hugo', 'Inès'], ['Hugo', 'Inès', 'Sami'], []].map(G.sayNames), ['Hugo', 'Hugo et Inès', 'Hugo, Inès et Sami', '']);
}
// ── Une partie retirée par quelqu'un d'autre : on ne me demande que ce qui me concerne, et elle se remet comme elle était ──
{
  const make = () => {
    const s = project([ch('a', 'Un', 4, 2), ch('b', 'Deux', 0, 0, [['b1', 'Terrain', 4, 3], ['b2', 'Mesures', 5]]), ch('c', 'Trois', 5, 1), ch('d', 'Quatre', 5)]);
    G.give(s.chapters, 'b', 'who', ['lea']); G.give(s.chapters, 'b', 'due', '2027-01-05'); G.give(s.chapters, 'c', 'who', ['ines']);
    return s;
  };
  const s = make(), was = G.toShared(s, 'hugo');
  const without = (...ids) => { const x = make(); for (const id of ids) Plan.remove(x.chapters, x.writer = bare(), id); return G.toShared(x, 'hugo', was, T); };
  const cuts = (now, me, noted) => G.cutsOf(was, now, me, noted);
  const say = (now, me, noted) => flat(G.sayCuts(cuts(now, me, noted), s.group.m));
  const all = without('b', 'c', 'd', 'a');
  assert.deepEqual(cuts(all, 'lea'), [{ id: 'b', ids: ['b', 'b1', 'b2'], title: 'Deux', by: 'hugo', pages: 3, noted: 0 }], 'un chapitre et ses sous-parties : une seule question');
  assert.deepEqual([cuts(all, 'hugo'), cuts(was, 'lea'), cuts(without('d'), 'lea'), cuts(all, 'ines').map(x => x.id)], [[], [], [], ['c']], 'ni ce que j\'ai retiré, ni la partie de quelqu\'un d\'autre');
  assert.deepEqual(cuts(without('b1'), 'lea').map(x => [x.id, x.ids.join()]), [['b1', 'b1']]);
  // Des pages notées d'ici, dans la partie de personne ou de quelqu'un d'autre
  assert.deepEqual(cuts(all, 'lea', { a: 2, c: 0.5, d: 0 }).map(x => [x.id, x.noted]), [['a', 2], ['b', 0], ['c', 0.5]]);
  // Fusionnée avec une autre, elle n'est pas perdue : ses pages y sont
  const x = make(); Plan.merge(x.chapters, x.writer = bare(), 'd');
  assert.deepEqual(cuts(G.toShared(x, 'hugo', was, T), 'lea', { d: 1 }), []);
  // Ce qu'on en dit
  assert.equal(say(all, 'lea'), 'Hugo a retiré « Deux » du plan, avec ses 3 pages.');
  assert.equal(say(without('c'), 'ines'), 'Hugo a retiré « Trois » du plan, avec 1 page.');
  assert.equal(say(without('b2'), 'lea'), 'Hugo a retiré « Mesures » du plan. Elle était à votre nom.');
  assert.equal(say(without('a'), 'lea', { a: 2 }), 'Hugo a retiré « Un » du plan. Vous y aviez noté 2 pages.');
  assert.equal(say(all, 'lea', { a: 2, c: 1, d: 1 }), 'Hugo a retiré « Un », « Deux », « Trois » et 1 autre du plan. Vous y aviez noté 4 pages.');
  const two = clone(cuts(all, 'lea', { a: 1 })); two[1].by = 'ines';
  assert.equal(flat(G.sayCuts(two.map(c => ({ ...c, noted: 0 })), s.group.m)), '« Un » et « Deux » ne sont plus dans le plan, avec leurs 5 pages.');
  assert.equal(flat(G.sayCuts([{ ...two[0], by: 'parti' }], s.group.m)), 'Quelqu\'un a retiré « Un » du plan. Vous y aviez noté 1 page.');
  // Remises : à leur place, avec tout ce qu'elles avaient, sans défaire ce qui a changé depuis
  const less = without('b', 'c');
  const y = { ...make(), ...G.fromShared(less, make(), 'lea') };
  y.chapters.push(ch('e', 'Cinq', 7)); y.chapters[0].title = 'Début';
  const back = G.putBack(y.chapters, less, ['b', 'b1', 'b2']);
  assert.deepEqual(back.map(c => [c.title, c.subsections.map(z => `${z.id} ${z.writtenPages}`).join()]), [['Début', ''], ['Deux', 'b1 3,b2 0'], ['Quatre', ''], ['Cinq', '']]);
  assert.deepEqual([back[1].who, back[1].due], [['lea'], '2027-01-05']);
  assert.ok(less.p.b.gone, 'ce que le groupe sait ne bouge pas tant que rien n\'est envoyé');
  assert.deepEqual(G.goneOf(G.toShared({ ...y, chapters: back }, 'lea', less, T)).map(z => z.id), ['c']);
  // Et la nouvelle « le plan a changé » ne répète pas ce qu'on demande déjà
  assert.deepEqual([G.newsOf(was, all, 'lea', T).map(n => n.k), G.newsOf(was, without('b'), 'lea', T, [{}, {}], ['b', 'b1', 'b2'])], [['plan'], []]);
  // La dernière sous-partie d'un chapitre lui laisse ses pages en partant : celles d'ici comptent encore, et ce chapitre n'est pas une partie de plus
  const last = without('b2', 'b1'), rest = make(); rest.chapters = G.chaptersOf(last.p).filter(c => c.id !== 'b');
  assert.deepEqual(G.newsOf(was, last, 'ines', T).filter(n => n.k === 'plan'), [{ k: 'plan', added: 0, gone: 2 }]);
  assert.deepEqual(G.cutsOf(last, G.toShared(rest, 'hugo', last, T), 'ines', { b1: 2 }).map(c => [c.id, c.ids.join(), c.pages, c.noted]), [['b', 'b', 3, 2]]);
  // Ce que je touche, je l'ai vu : une partie qui est revenue, un chapitre sans la sous-partie qu'on en a retirée
  const touch = id => [{ path: ['p', id, 'title'], op: 'set', v: 'Vu' }];
  const told = (copy, raw, id) => G.applied({ copy: { s: copy } }, G.ownSteps({ s: copy }, touch(id), G.applied(raw, touch(id)))).copy.s.p;
  assert.deepEqual([told(all, was, 'a').a, told(was, without('b1'), 'b').b1.gone, told(was, without('b1'), 'a').b1.gone], [{ ...was.p.a, title: 'Vu' }, { by: 'hugo', d: T }, was.p.b1.gone]);
}
// ── Deux personnes sur la même partie ──
{
  const s = project([ch('a', 'Un', 4), ch('b', 'Deux', 0, 0, [['b1', 'Terrain', 4], ['b2', 'Mesures', 5]])]);
  G.give(s.chapters, 'a', 'who', ['lea', 'hugo']); G.give(s.chapters, 'b1', 'who', ['lea', 'hugo', 'ines']);
  s.group.t = { t1: { n: 'Bibliographie', who: { lea: true, ines: true }, o: 1 } };
  assert.deepEqual([G.sayBoth(s, 'a', ['hugo']), G.sayBoth(s, 'b1', ['hugo', 'ines']), G.sayBoth(s, 't1', ['ines']), G.sayBoth(s, 'z', ['ines'])].map(flat), [
    'Hugo a pris « Un » aussi. Vous êtes deux sur cette partie.', 'Hugo et Ines ont pris « Terrain » aussi. Vous êtes trois sur cette partie.', 'Ines a pris « Bibliographie » aussi. Vous êtes deux sur cette tâche.', '']);
}
// ── Le code pour rejoindre ──
{
  const c = G.newCode();
  assert.match(c, /^[2-9A-HJKMNP-Z]{8}$/);
  assert.equal(G.cleanCode(`https://lejournaldebord.org/?groupe=${c}&x=1`), c);
  assert.equal(G.cleanCode(`https://lejournaldebord.org/groupe/?c=${c}`), c);
  assert.deepEqual([G.cleanCode('k7mp 4xqt'), G.cleanCode(' K7MP-4XQT '), G.cleanCode('K7MP4XQ'), G.cleanCode('K7MP4XQ0'), G.cleanCode(null)], ['K7MP4XQT', 'K7MP4XQT', '', '', '']);
  assert.equal(G.sayCode('K7MP4XQT'), 'K7MP 4XQT');
}

// ── Créer : le brouillon reste sur l'appareil, et se relit même abîmé ──
{
  const rows = G.rowsFrom([ch('a', 'Contexte', 0, 0, [['a1', 'Le pays', 3, 1], ['a2', 'La loi', 4]]), ch('b', 'Enquête', 9, 2)]);
  assert.deepEqual(rows.map(r => [r.up, r.title, r.target, r.written]), [['', 'Contexte', 0, 0], ['a', 'Le pays', 3, 1], ['a', 'La loi', 4, 0], ['', 'Enquête', 9, 2]]);
  const m = members('Lea', 'Hugo', 'Ines');
  const d = G.readDraft({ step: 3, title: 'Les saisons', type: 'rapport', deadline: '2027-01-26', me: 'lea', name: 'Lea', others: 'Hugo, Ines', m, rows, t: { t1: { n: 'Bibliographie', o: 1 } }, at: `${T}T10:00:00Z`, who: { b: ['hugo'] } });
  const st = G.draftState(d, T);
  assert.deepEqual(G.sums(st.chapters), { total: 16, written: 3 });
  // Une partie plus longue que prévu ne cache pas ce qui manque ailleurs : 4 pages au lieu de 2, il en reste deux à écrire
  const more = [ch('a', 'Un', 2, 4), ch('b', 'Deux', 5, 3), ch('c', 'Trois', 1, 1)];
  assert.deepEqual(G.sums(more), { total: 10, written: 8 });
  assert.deepEqual(G.leaves(more).map(l => [l.target, l.left, l.done]), [[4, 0, true], [5, 2, false], [1, 0, true]]);
  assert.deepEqual(G.leaves(st.chapters).map(l => [l.title, l.who]), [['Le pays', []], ['La loi', []], ['Enquête', ['hugo']]]);
  // Un chapitre retiré : ses sous-parties restent, au premier niveau ; une ligne sans titre ne part pas
  const cut = G.draftState({ ...d, rows: [...rows.slice(1), { id: 'z', up: '', title: '  ', target: 5, written: 0 }] }, T);
  assert.deepEqual(cut.chapters.map(c => c.title), ['Le pays', 'La loi', 'Enquête']);
  // Le même état, une fois dans la base et relu
  const back = G.fromShared(G.cleanShared(clone(G.toShared(st, 'lea'))), st, 'lea');
  assert.deepEqual(G.leaves(back.chapters).map(l => [l.title, l.target, l.written, l.who]), G.leaves(st.chapters).map(l => [l.title, l.target, l.written, l.who]));
  // Ce qui n'est pas un brouillon n'en devient pas un ; ce qui est abîmé se lit sans casser
  for (const x of [null, 7, 'texte', []]) assert.equal(G.readDraft(x), null);
  assert.equal(G.readDraft({ step: 2, rows: 'non' }), null);
  const odd = G.readDraft({ step: 9, deadline: 'demain', margin: 'x', m: 4, rows: [], t: null, who: 3 });
  assert.ok(odd.step >= 1 && odd.step <= 3 && odd.deadline === '' && odd.margin === null && !odd.rows.length);
  // Le lien du document commun attend dans le brouillon ; il n'entre pas dans le groupe tant qu'on n'a pas lu le document
  assert.deepEqual([d.link, G.readDraft({ ...d, link: 'https://annuel.framapad.org/p/x' }).link, G.readDraft({ ...d, link: 'javascript:alert(1)' }).link, G.readDraft({ ...d, link: 7 }).link], ['', 'https://annuel.framapad.org/p/x', '', '']);
  assert.equal(G.toShared(G.draftState({ ...d, link: 'https://annuel.framapad.org/p/x' }, T), 'lea').link || '', '');
  assert.deepEqual(G.draftState(odd, T).chapters, []);
}
{
  const plan = G.FIRST_PLAN.map(([title, target], i) => ({ id: `p${i}`, up: '', title, target, written: 0 }));
  assert.equal(plan.reduce((n, r) => n + r.target, 0), 22);
  assert.ok(G.untouched(plan) && !G.untouched([...plan, plan[0]]) && !G.untouched(plan.map(r => ({ ...r, target: 9 }))));
  assert.equal(G.placeIn(plan), 4, 'une partie de plus se range avant la conclusion');
  assert.equal(G.placeIn(plan.slice(0, 4)), 4);
  assert.equal(G.placeIn([]), 0);
}

// ── Ce que chaque personne porte, et ce qu'on s'écrit ──
{
  const st = project([ch('a', 'Un', 6), ch('b', 'Deux', 8, 2), ch('c', 'Trois', 5)]);
  G.give(st.chapters, 'a', 'who', ['lea']);
  G.give(st.chapters, 'b', 'who', ['hugo', 'ines']);
  st.group.t = { t1: { n: 'Bibliographie', o: 1, who: { lea: true } }, t2: { n: 'Mise en page', o: 2 } };
  assert.deepEqual(G.loadsOf(st).map(x => [x.name, x.pages, x.tasks]), [['Lea', 6, 1], ['Hugo', 3, 0], ['Ines', 3, 0]]);
  assert.equal(flat(G.sayLoads(G.loadsOf(st))), 'Vous 6 pages et 1 tâche, Hugo 3, Ines 3');
  const link = 'https://lejournaldebord.org/groupe/?c=K7MP4XQT';
  assert.equal(flat(G.sayInvite(st, T, 'travail', link, 'K7MP4XQT', true)), `J'ai posé le plan de notre travail « Dossier » : 19 pages, à rendre le 18 janvier. Il reste une partie à prendre. Pour voir, sans compte : ${link} (code K7MP 4XQT)`);
  G.give(st.chapters, 'c', 'who', ['ines']);
  assert.match(flat(G.sayInvite(st, T, 'travail', link, 'K7MP4XQT')), /Chaque partie a un prénom, et tout peut encore changer/);
  const inv = G.readInvite(clone(G.inviteOf(G.toShared(st, 'lea'), { ...st.group, id: 'gabcdef' }, T)));
  const mine = G.shareIn(inv, 'ines');
  assert.deepEqual(mine.rows.map(r => r.title), ['Deux', 'Trois']);
  assert.match(flat(G.sayYes(mine, T)), /^Ça me va pour « Deux » \(avec Hugo\) et « Trois », 13 pages, /);
  assert.match(flat(G.sayRather(mine, 'Un', link)), /^Je préférerais « Un » à « Deux » et « Trois »\. Quelqu'un échange avec moi \? https/);
  assert.match(flat(G.sayRather(mine, 'Un', link, true)), /^Je préférerais « Un », encore à prendre, à « Deux » et « Trois »\. Ça vous va \? https/, 'libre : personne avec qui échanger');
}

// ── Un document commun : ce qu'il contient, et ce qu'on a noté à la main, sans jamais compter deux fois ──
{
  const KEY = 'g_1AbcDefGhiJklMnoPqrStuVwxYz0123456789_-AbCdE';
  // Une lecture : la partie avait `was` pages, dont `doc` du document ; il lui en donne maintenant `now`
  const read = (was, doc, now) => {
    const list = [ch('a', 'Un', 10, was)];
    if (doc) Object.assign(list[0], { docFile: KEY, docPages: doc });
    const before = G.beforeReading(list, [KEY]);
    assert.equal(list[0].writtenPages, doc, 'le temps de lire, seules les pages du document sont là');
    Object.assign(list[0], { writtenPages: now, docFile: KEY, docKey: 'un' });
    G.afterReading(list, KEY, before, new Set(['a']));
    return list[0].writtenPages;
  };
  assert.equal(read(5, 3, 3), 5, 'deux pages notées à la main, le document n\'a pas bougé');
  assert.equal(read(5, 3, 4), 5, 'l\'une des deux vient d\'y arriver : elle était déjà comptée');
  assert.equal(read(5, 3, 5), 5, 'les deux y sont');
  assert.equal(read(5, 3, 6), 6, 'et une de plus');
  assert.equal(read(5, 3, 2), 4, 'une page coupée dans le document : les deux notées restent');
  assert.equal(read(2, 3, 3), 3, 'moins que le document : c\'est lui qui dit vrai');
  assert.equal(read(0, 0, 4), 4, 'une partie que ce document ne portait pas');
  assert.equal(read(4, 0, 4), 4, 'notée à la main avant d\'être reliée : une seule fois');
  assert.equal(read(6, 0, 4), 6, 'on y avait noté davantage');
  assert.equal(read(0.3, 0.1, 0.2), 0.3, 'au dixième près');
  // Celles que le document n'a pas gardent leurs pages ; celles qu'il n'a plus, ce qui y a été noté à la main
  const list = [ch('a', 'Un', 5, 2), { ...ch('b', 'Deux', 5, 4), docFile: KEY, docPages: 3 }, ch('c', 'Trois', 8, 0, [['c1', 'Trois un', 4, 1], ['c2', 'Trois deux', 4]])];
  const before = G.beforeReading(list, [KEY]);
  Object.assign(list[1], { writtenPages: 0 });
  Object.assign(list[2].subsections[0], { writtenPages: 3, docFile: KEY });
  G.afterReading(list, KEY, before, new Set(['c1']));
  assert.deepEqual(G.leaves(list).map(l => l.written), [2, 1, 3, 0]);
  assert.equal(list[2].subsections[0].docPages, 3);
  // Un autre document que celui-ci remplace : ses pages ne sont pas « notées à la main »
  {
    const two = [{ ...ch('a', 'Un', 5, 4), docFile: 'g_vieux', docPages: 3 }, { ...ch('b', 'Deux', 5, 2), docFile: 'g_autre', docPages: 2 }];
    const old = G.beforeReading(two, [KEY, 'g_vieux']);
    Object.assign(two[0], { writtenPages: 3.4, docFile: KEY });
    G.afterReading(two, KEY, old, new Set(['a']));
    assert.deepEqual(two.map(c => c.writtenPages), [4, 2], 'une page à la main, dont 0,4 vient d\'arriver ; l\'autre document garde les siennes');
  }
  // Un chapitre découpé par le document : la page notée à la main reste avec ses morceaux
  {
    const c = { ...ch('a', 'Un', 9, 5), docFile: KEY, docPages: 4 };
    const old = G.beforeReading([c], [KEY]);
    c.subsections = [{ id: 'a1', title: 'Un un', targetPages: 5, writtenPages: 3, docFile: KEY }, { id: 'a2', title: 'Un deux', targetPages: 4, writtenPages: 1, docFile: KEY }, { id: 'a3', title: 'Un trois', targetPages: 1, writtenPages: 0 }];
    G.afterReading([c], KEY, old, new Set(['a', 'a1', 'a2']));
    assert.deepEqual(c.subsections.map(s => s.writtenPages), [3, 2, 0]);
    assert.equal(c.subsections[1].docPages, 1);
  }
  // Au dixième : ce qu'on écrit avant une partie la décale un peu, elle garde ses pages tant que ses mots ne bougent pas
  assert.equal(G.pagesRead(3.44, 1000, null), 3.4);
  assert.equal(G.pagesRead(3.6, 1000, { pages: 3.4, words: 1000 }), 3.4, 'rien d\'écrit dedans');
  assert.equal(G.pagesRead(3.3, 1040, { pages: 3.4, words: 1000 }), 3.4, 'quarante mots de plus ne font pas moins de pages');
  assert.equal(G.pagesRead(3.5, 1040, { pages: 3.4, words: 1000 }), 3.5);
  assert.equal(G.pagesRead(3.2, 940, { pages: 3.4, words: 1000 }), 3.2);
  assert.equal(G.pagesRead(4.6, 1000, { pages: 3.4, words: 1000 }), 4.6, 'une grande figure : plus d\'une page, ce n\'est plus un décalage');
  // Ce que chaque partie a gagné ; quand le plan change de forme, seul ce que le total a gagné
  const was = new Map([['a', 5], ['b', 2]]);
  assert.deepEqual(G.gained(was, new Map([['a', 5], ['b', 3.2]])), [['b', 1.2]]);
  assert.deepEqual(G.gained(was, new Map([['a', 4], ['b', 3]])), [['a', -1], ['b', 1]], 'une page est passée de l\'une à l\'autre');
  assert.deepEqual(G.gained(was, new Map([['a1', 3], ['a2', 2], ['b', 2]]), true), [], 'un chapitre découpé : rien n\'a été écrit');
  assert.deepEqual(G.gained(was, new Map([['a1', 4], ['a2', 2], ['b', 2]]), true), [['a1', 0.7], ['a2', 0.3]]);
  assert.deepEqual(G.gained(was, new Map([['b', 3]]), true), [['a', -4]]);
  // Une partie que l'on peut retirer sans rien prendre à personne
  {
    const s = project([ch('a', 'Un', 5), ch('b', 'Deux', 5), ch('c', 'Trois', 5, 1), ch('d', 'Quatre', 5, 0, [['d1', 'Q un', 2], ['d2', 'Q deux', 3]])]);
    G.give(s.chapters, 'b', 'who', ['hugo']);
    assert.deepEqual(['a', 'b', 'c', 'd'].map(id => G.spare(s, id)), [true, false, false, true]);
    G.give(s.chapters, 'd2', 'due', '2027-01-08');
    assert.equal(G.spare(s, 'd'), false);
  }
  assert.equal(G.handOf({ writtenPages: 5, docFile: KEY, docPages: 3 }), 2);
  assert.equal(G.handOf({ writtenPages: 2, docFile: KEY, docPages: 3 }), 0);
  assert.equal(G.handOf({ writtenPages: 5 }), 0);

  // Le lien d'un Google Doc est gardé tel quel, et relié pour tout le groupe
  const s = project([ch('a', 'Un', 5, 2), ch('b', 'Deux', 5)], { docFiles: { [KEY]: { name: 'Notre texte', gdoc: KEY.slice(2), t: 5 } }, docIgnore: [] });
  assert.equal(KEY.length, 46);
  const { s: seen } = together(s.chapters, () => {}, () => {}, { docFiles: s.docFiles, docIgnore: [] });
  assert.deepEqual(Object.keys(seen.docFiles), [KEY], 'la fiche du document arrive chez tout le monde');
  assert.deepEqual(seen.docFiles[KEY], s.docFiles[KEY]);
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
