// Écrits de groupe (groupes.js) : partager un plan sans rien perdre, se le répartir, se donner des dates.
import assert from 'node:assert/strict';
import * as G from '../groupes.js';
import * as Plan from '../plan.js';
import { proofDays, diffDays, addDays } from '../core.js';

const T = '2026-12-28';
const clone = x => JSON.parse(JSON.stringify(x));
const members = (...names) => Object.fromEntries(names.map((n, i) => [n.toLowerCase(), { n, at: `2026-12-0${i + 1}` }]));
const project = (chapters, more = {}) => ({ documentTitle: 'Dossier', workType: 'rapport', deadline: '2027-01-18', introLast: true, chapters, activity: {}, writer: {},
  writingDays: [1, 2, 3, 4, 5], pauses: [], extraDays: [], sessions: [], group: { id: 'g', by: 'lea', m: members('Lea', 'Hugo', 'Ines'), days: {}, steps: {} }, ...more });
const ch = (id, title, target, written = 0, subs = []) => ({ id, title, targetPages: target, writtenPages: written, expanded: true, subsections: subs.map(([i, t, n, w = 0]) => ({ id: i, title: t, targetPages: n, writtenPages: w })) });
const total = s => Math.round(G.leaves(s.chapters).reduce((a, l) => a + l.written, 0) * 10) / 10;

/** Un appareil : ce qu'il montre (state), le dernier état reçu (base), et ce qu'il envoie. */
function device(me, server, from) {
  const d = { me, base: null, state: { ...clone(from), chapters: [], activity: {} } };
  d.get = raw => {
    const next = d.base ? G.merge(d.base, G.toShared(d.state, me, G.cleanShared(d.base)), raw) : G.cleanShared(raw);
    d.state = { ...d.state, ...G.fromShared(next, d.state, me) };
    d.base = clone(raw);
  };
  d.ops = () => {
    const ops = clone(G.changes(d.base, G.toShared(d.state, me, G.cleanShared(d.base))));
    d.base = G.applied(d.base, ops);
    return ops;
  };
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
  const shared = G.toShared(s, 'lea');
  assert.deepEqual(Object.keys(shared.p), ['a', 'b', 'c', 'b1', 'b2']);
  assert.deepEqual([shared.p.b.writtenPages, shared.p.b1.writtenPages, shared.p.b1.up], [0, 1.5, 'b']);
  const back = G.fromShared(shared, s, 'lea');
  assert.deepEqual(back.chapters.map(c => [c.id, c.title, c.subsections.map(x => [x.id, x.writtenPages])]), [['a', 'Introduction', []], ['b', 'Enquête', [['b1', 1.5], ['b2', 0]]], ['c', 'Conclusion', []]]);
  assert.deepEqual(G.changes(shared, G.toShared({ ...s, ...back }, 'lea', shared)), [], 'relire son propre plan n\'envoie rien');
  assert.equal(total({ chapters: back.chapters }), 1.5);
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
  // L'une découpe un chapitre pendant que l'autre y ajoute deux pages : elles restent dans le total
  r = together(plan(), A => Plan.split(A.state.chapters, 'b', ['Terrain', 'Résultats'], (() => { let n = 0; return () => `n${++n}`; })()), B => plus(B, 'b', 2));
  assert.deepEqual([total(r.s), r.s.chapters[1].subsections.length], [6, 2]);
  plus(r.A, 'n2', 1);
  assert.deepEqual(r.A.ops().map(x => [x.path.join('.'), x.v]), [['p.n2.writtenPages', 1], [`days.${T}.lea`, 1]]);
  // Les deux la découpent en même temps : ses pages ne comptent pas deux fois
  r = together(plan(), A => Plan.add(A.state.chapters, { id: 'x1', title: 'Terrain', target: 5 }, { in: 'b' }), B => Plan.add(B.state.chapters, { id: 'y1', title: 'Le terrain', target: 5 }, { in: 'b' }));
  assert.deepEqual([total(r.s), r.s.chapters[1].subsections.length], [4, 2]);
  // Une partie fusionnée pendant qu'on y écrivait : la page suit
  r = together(plan(), A => Plan.merge(A.state.chapters, { off: {}, own: {}, moves: [] }, 'c'), B => plus(B, 'c', 1));
  assert.deepEqual([r.s.chapters.map(c => c.id), total(r.s)], [['a', 'b'], 5]);
  // Supprimée pendant qu'on y écrivait : elle reste supprimée, et la journée garde la trace du travail
  r = together(plan(), A => { A.state.chapters.splice(1, 1); }, B => plus(B, 'b', 1));
  assert.deepEqual([r.s.chapters.map(c => c.id), G.teamDays(r.s)[T]], [['a', 'c'], 1]);
  assert.ok(!G.cleanShared(r.server).p.b);
  plus(r.A, 'a', 1);
  assert.ok(!G.applied(r.server, r.A.ops()).p.b, 'le reste de la partie supprimée s\'en va au prochain envoi');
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
// « Annuler » ne remet pas en place ce qu'une autre personne a changé entre-temps
{
  const start = project([ch('a', 'Un', 4, 1), ch('b', 'Deux', 6)]);
  let server = clone(G.toShared(start, 'lea'));
  const A = device('lea', server, start);
  const before = clone(A.state);
  plus(A, 'a', 1);
  server = G.applied(server, A.ops());
  const B = device('hugo', server, start);
  plus(B, 'b', 2);
  server = G.applied(server, B.ops());
  A.state = before;                                        // l'annulation part avant que l'ajout de Hugo n'arrive
  server = G.applied(server, A.ops());
  A.get(server);
  assert.deepEqual([total(A.state), G.teamDays(A.state)[T]], [3, 2]);
}
// Ce que cette version ne connaît pas reste dans la base ; ce qui est abîmé ne casse rien
{
  const raw = { p: { a: { title: 'Un', o: 1, neuf: 'x', writtenPages: '2,5' }, '__proto__x/y': { title: 'non' }, b: 'cassé', c: { title: '  ' } }, days: { '2026-12-28': { lea: 'x', hugo: 1 }, hier: { lea: 3 } }, futur: 1, deadline: 'demain' };
  const c = G.cleanShared(raw);
  assert.deepEqual([Object.keys(c.p), c.days, c.deadline], [['a'], { '2026-12-28': { hugo: 1 } }, null]);
  const s = { ...project([]), ...G.fromShared(c, project([]), 'lea') };
  s.chapters[0].title = 'Premier';
  const ops = G.changes(raw, G.toShared(s, 'lea', c));
  assert.ok(!ops.some(x => x.path[0] === 'futur' || x.path[2] === 'neuf'));
  assert.equal(G.applied(raw, ops).p.a.neuf, 'x');
}

// ── À qui vont les pages ──
{
  const m = members('Lea', 'Hugo', 'Ines');
  assert.deepEqual(G.creditTo([], 'lea', m), [['lea', 1]], 'à personne : à qui fait le geste');
  assert.deepEqual(G.creditTo(['hugo'], 'lea', m), [['hugo', 1]], 'à Hugo : à Hugo');
  assert.deepEqual(G.creditTo(['hugo', 'lea'], 'lea', m), [['lea', 1]]);
  assert.deepEqual(G.creditTo(['hugo', 'lea'], 'lea', m, true), [['hugo', 0.5], ['lea', 0.5]], 'un document relu : à parts égales');
  assert.deepEqual(G.creditTo(['parti'], 'lea', m), [['lea', 1]]);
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
  G.give(s.chapters, 'a', 'who', ['lea']); G.give(s.chapters, 'b', 'who', ['lea', 'hugo']); G.give(s.chapters, 'c', 'who', ['ines']);
  G.give(s.chapters, 'b', 'due', '2027-01-04'); G.give(s.chapters, 'c', 'due', '2026-12-26');
  s.activity['2026-12-27'] = 2; s.group.days['2026-12-26'] = { hugo: 1, parti: 3 };
  const t = G.teamOf(s, 'lea', T);
  assert.deepEqual(t.map(x => [x.name, x.target, x.written, x.left]), [['Lea', 7, 4, 3], ['Hugo', 5, 2, 3], ['Ines', 8, 1, 7]]);
  assert.deepEqual([t[0].next.id, t[0].last, t[1].last, t[2].late.map(l => l.id), t[2].last], ['b', '2026-12-27', '2026-12-26', ['c'], '']);
  assert.deepEqual([G.freeParts(s).map(l => l.id), G.nameOf(s.group.m, 'parti')], [['d'], 'Ancien membre']);
  assert.deepEqual(G.teamDays(s), { '2026-12-27': 2, '2026-12-26': 4 });
  // Ma part d'aujourd'hui : la date la plus pressante décide, en jours où j'écris
  const mine = G.myShare(s, 'lea', T, '2027-01-10');
  assert.deepEqual([mine.left, mine.next.id, mine.days, mine.perDay], [3, 'b', 6, 0.5]);
  assert.equal(G.myShare({ ...s, activity: { ...s.activity, [T]: 3 } }, 'lea', T, '2027-01-10').perDay, 1, 'ce qui est écrit aujourd\'hui compte dans la journée');
  assert.equal(G.myShare(project([ch('a', 'Un', 4)]), 'lea', T, null), null);
}

// ── Se répartir ──
{
  const s = project([ch('i', 'Introduction', 2), ch('a', 'Contexte', 5), ch('b', 'Méthode', 5), ch('c', 'Enquête', 0, 0, [['c1', 'Terrain', 4], ['c2', 'Résultats', 6]]), ch('d', 'Discussion', 5), ch('f', 'Conclusion', 2), ch('x', 'Annexes', 1)]);
  const who = G.splitEqually(s);
  const load = Object.fromEntries(['lea', 'hugo', 'ines'].map(u => [u, G.leaves(s.chapters).filter(l => who[l.id][0] === u).reduce((a, l) => a + l.target, 0)]));
  assert.equal(Object.keys(who).length, 8, 'chaque partie a un nom');
  assert.ok(Math.max(...Object.values(load)) - Math.min(...Object.values(load)) <= 3, `des parts proches : ${JSON.stringify(load)}`);
  assert.deepEqual([who.a, who.b, who.c1, who.d], [['lea'], ['lea'], ['hugo'], ['ines']], 'des parties qui se suivent');
  // Ce qui est déjà pris le reste, et compte
  for (const id of ['a', 'b', 'c1']) G.give(s.chapters, id, 'who', ['lea']);
  const rest = G.splitEqually(s);
  assert.ok(!rest.a && !rest.c1 && !Object.values(rest).some(w => w.includes('lea')), 'Léa a déjà sa part');
  // Deux parties pour trois : personne ne reste sans rien
  const few = project([ch('a', 'Un', 10), ch('b', 'Deux', 4)]);
  const w = G.splitEqually(few);
  assert.deepEqual([w.a.length + w.b.length, new Set([...w.a, ...w.b]).size, w.a.length], [3, 3, 2]);
  assert.deepEqual(G.splitEqually(project([])), {});
}
// ── Des dates à rebours du rendu ──
{
  const at = n => ({ ...project([ch('a', 'Un', 5)]), deadline: addDays(T, n), dueFrom: T });
  const gaps = n => { const s = at(n); const l = G.landmarks(s, T); return l && [l.jets, l.relecture, l.commun, s.deadline].map(k => (k ? diffDays(T, k) : 0)); };
  assert.deepEqual([gaps(10), gaps(21), gaps(42), gaps(5), gaps(2)], [[5, 7, 8, 10], [13, 17, 19, 21], [26, 34, 38, 42], [3, 0, 4, 5], null]);
  assert.equal(proofDays(at(200), T), 28, 'un travail long garde quatre semaines');
  assert.equal(proofDays({ ...at(21), group: null }, T), 4, 'seul, rien ne change');
  const s = project([ch('i', 'Introduction', 2), ch('a', 'Contexte', 4), ch('b', 'Méthode', 4), ch('c', 'Analyse', 9), ch('d', 'Libre', 3)], { dueFrom: T });
  for (const id of ['i', 'a', 'b']) G.give(s.chapters, id, 'who', ['lea']);
  G.give(s.chapters, 'c', 'who', ['hugo']);
  const due = G.spreadDates(s, T);
  const { jets } = G.landmarks(s, T);
  assert.ok(due.a < due.b && due.b < due.i && due.i === jets, `l'introduction en dernier : ${JSON.stringify(due)}`);
  assert.deepEqual([due.c, due.d], [jets, jets], 'une seule partie : tout le temps qu\'il y a');
  G.give(s.chapters, 'a', 'due', '2027-01-02');
  assert.ok(!('a' in G.spreadDates(s, T)) && 'a' in G.spreadDates(s, T, true), 'une date déjà donnée reste');
  assert.deepEqual(G.spreadDates({ ...s, deadline: null }, T), {});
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
    const all = ['lea', 'lea', 'hugo', 'ines'].map(u => ({ d: device(u, server, start), wait: [], on: true }));
    let noted = 0;
    const receive = x => x.d.get(x.wait.reduce((raw, ops) => G.applied(raw, ops), clone(server)));
    const flush = x => { while (x.wait.length) server = G.applied(server, x.wait.shift()); };
    for (let i = 0; i < 50; i++) {
      const x = pick(all);
      const s = x.d.state;
      const r = rnd();
      const list = G.leaves(s.chapters);
      if (r < 0.3) { const v = pick([1, 1, 2, 0.5]); plus(x.d, pick(list).id, v); noted += v; }
      else if (r < 0.36) G.give(s.chapters, pick(list).id, 'who', [pick(['lea', 'hugo', 'ines'])]);
      else if (r < 0.42) Plan.placeChapter(s.chapters, pick(s.chapters).id, Math.floor(rnd() * 4));
      else if (r < 0.46) Plan.add(s.chapters, { id: id(), title: `Neuve ${n}`, target: 3 }, rnd() < 0.5 ? { in: pick(s.chapters).id } : {});
      else if (r < 0.7) { const ops = x.d.ops(); if (ops.length) x.wait.push(ops); }
      else if (r < 0.78) x.on = !x.on;
      else if (x.on) { flush(x); for (const o of all) if (o.on) receive(o); }
    }
    for (const x of all) { x.wait.push(x.d.ops()); flush(x); }
    for (const x of all) receive(x);
    for (const x of all) {
      assert.deepEqual(x.d.state.chapters.map(c => [c.id, c.title, c.who, c.subsections]), all[0].d.state.chapters.map(c => [c.id, c.title, c.who, c.subsections]));
      assert.ok(Math.abs(total(x.d.state) - noted) < 0.05, `total ${total(x.d.state)}, notées ${noted}`);
      assert.ok(Math.abs(Object.values(G.teamDays(x.d.state)).reduce((a, v) => a + v, 0) - noted) < 0.05);
    }
  }
}
console.log('groupes.js : écrire à plusieurs OK');
