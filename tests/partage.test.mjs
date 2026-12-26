// Un projet de groupe, d'un écran à l'autre (partage.js) : des appareils simulés, un serveur en mémoire, un réseau lent, des coupures.
// Aucune donnée réelle, rien n'est envoyé nulle part.
import assert from 'node:assert/strict';
import { createCommun } from '../commun.js';
import { createPartage, isGroupId } from '../partage.js';
import * as G from '../groupes.js';

const T = '2026-12-28';
const GID = 'gabcdefghij0123456789'.slice(0, 20);
const copy = v => JSON.parse(JSON.stringify(v === undefined ? null : v));
const tenth = v => Math.round(v * 10) / 10;

/** Un serveur : chaque client a une file vers lui, une file de lui ; le temps n'avance que quand on le demande (tick). */
function world(raw, seats, seed = 1) {
  let x = seed * 48271 % 2147483647;
  const rnd = n => { x = x * 48271 % 2147483647; return x % n; };
  const w = { raw: copy(raw), own: copy(seats), clients: [], rnd };
  w.client = u => {
    const c = { u, up: [], down: [], online: true, view: null, own: copy(w.own[u]), cb: null, mine: null, probe: async () => true };
    // Ce que voit l'appareil : ce que le serveur a dit en dernier, avec ce qui n'est pas encore confirmé. Une somme qui attend part de ce
    // que l'appareil voyait en l'envoyant (from) : tant qu'elle n'est pas confirmée, ce que les autres y ajoutent ne se voit pas (le SDK fait ainsi)
    const at = (r, path) => path.reduce((x, k) => (x || {})[k], r) || 0;
    const seen = () => c.up.filter(j => !j.tx).reduce((r, j) => G.applied(r, j.ops.map((o, i) => (o.op === 'inc' ? { ...o, op: 'set', v: j.from[i] + o.v } : o))), c.view);
    const show = () => { if (c.cb && c.view) c.cb.data(copy(seen()), { cache: !c.online, wait: c.up.some(j => !j.tx) }); };
    c.recv = () => { if (!c.online || c.shut || !c.down.length) return; const m = c.down.shift(); c.view = m.raw; if (m.ack) c.up.shift(); show(); if (m.done) m.done(m.out); };
    c.serve = () => {
      if (!c.online) return;
      const j = c.up.find(y => !y.sent);
      if (!j) return;
      j.sent = true;
      let out = 'ok';
      if (j.key && !G.same((w.raw.docFiles || {})[j.key] || null, j.was || null)) out = 'other';
      else if (j.first && G.hasPlan(w.raw)) out = j.key ? 'plan' : 'other';
      else w.raw = G.applied(w.raw, j.ops);
      // La réponse d'une transaction et le document qui la contient ne prennent pas le même chemin : elle arrive parfois avant lui (early)
      const early = !!j.tx && (c.early || w.rnd(2) === 1);
      if (early) { c.up.splice(c.up.indexOf(j), 1); j.done(out); }
      for (const d of w.clients) d.down.push({ raw: copy(w.raw), ack: d === c && !early, done: d === c && !early ? j.done : null, out });
    };
    // Le réseau coupé, puis revenu : les réponses en route sont perdues, et ce qui n'est pas confirmé repart, même si la base l'a déjà
    c.cut = () => { c.down = [{ raw: copy(w.raw) }]; for (const j of c.up) if (j.sent) { j.sent = false; c.lost = (c.lost || 0) + (j.tx ? 0 : 1); } };
    c.commun = {
      probe: async () => true,
      watchMine: cb => { c.mine = cb; cb([{ id: GID, own: copy(c.own) }], { cache: false }); return () => {}; },
      // shut : la base refuse tout ; il reste la copie de l'appareil
      watch: (id, place, cb) => {
        c.cb = cb;
        if (c.shut) { if (c.view) cb.data(copy(c.view), { cache: true, wait: false }); cb.lost(c.shut); return () => {}; }
        c.view = copy(w.raw); show(); return () => { c.cb = null; };
      },
      send: (id, ops) => { if (c.shut) return Promise.reject(Object.assign(new Error('commun/denied'), { why: 'denied' })); const now = seen(); c.up.push({ ops: copy(ops), from: ops.map(o => (o.op === 'inc' ? at(now, o.path) : 0)) }); Promise.resolve().then(show); return Promise.resolve(); },
      sendOwn: async (id, ops) => { c.own = G.applied(c.own, copy(ops)); },
      keepOwn: async (id, o) => { c.own = { ...c.own, ...copy(o) }; },
      count: (id, key, was, ops, first) => new Promise(done => { c.up.push({ tx: true, key, was: copy(was), ops: copy(ops), first, done }); }),
      // Un premier plan se pose tout de suite, ou pas du tout : sans réseau, la base le dit. slow : il arrive, mais la réponse vient trop tard
      pose: (id, ops) => {
        const late = Promise.reject(Object.assign(new Error('commun/offline'), { why: 'offline' }));
        late.catch(() => {});
        if (!c.online) return late;
        return new Promise(done => { c.up.push({ tx: true, first: true, ops: copy(ops), done }); if (c.slow) done(late); });
      },
      keepInvite: async (code, inv) => { w.invite = copy(inv); }, keepCard: async () => {},
    };
    w.clients.push(c);
    return c;
  };
  return w;
}

/** Une application réduite à l'essentiel : un état, un bouton « + », un « Annuler ». keep : ce que garde l'appareil (Map) ; c : le même appareil, page rechargée. */
function app(w, u, keep = null, c = w.client(u)) {
  const a = { c, state: null, typing: false, away: false, lost: '', said: [], both: [], draws: 0, timers: [] };
  const flat = () => copy({ ...a.state, group: undefined });
  const whole = () => a.p.raw(GID, { writer: {}, writingDays: [1, 2, 3, 4, 5], pauses: [], journal: {}, activity: {}, chapters: [] });
  /** Passer à un autre projet, et en revenir. */
  a.leave = () => { a.away = true; };
  a.back = () => { a.away = false; a.state = whole(); };
  a.p = createPartage({ commun: c.commun, later: (fn, ms) => a.timers.push({ fn, ms }), ctx: {
    open: () => (a.away ? null : a.state), busy: () => a.typing, today: () => T, list() {},
    changed(id, first, own) {
      a.draws++;
      if (a.away) return;
      a.state = first ? whole() : a.p.live(id, a.state, flat(), own);
    },
    lost: (id, why, flat) => { a.lost = why; a.copy = flat; }, refused: (id, why) => { a.said.push(why); }, hushed() {}, both: (id, x, who) => { a.both.push(`${x} ${who.map(u => G.nameOf(a.state.group.m, u)).join()}`); },
    ...(keep ? { get: k => keep.get(k) || null, set: (k, v) => { keep.set(k, v); } } : {}),
  } });
  a.save = () => { a.p.touched(GID); a.p.save(GID); };
  a.mark = () => a.p.mark(GID, JSON.stringify(flat()));
  a.undo = m => { const r = a.p.undo(m); a.state = r.flat; a.p.save(GID); return r.kept; };
  a.leaf = id => { const l = G.leaves(a.state.chapters).find(y => y.id === id); return l && (l.ss || l.ch); };
  a.me = w.own[u].p;
  a.add = (id, n) => {
    const x = a.leaf(id);
    x.writtenPages = tenth((x.writtenPages || 0) + n);
    a.state.activity[T] = tenth((a.state.activity[T] || 0) + n);
    G.noteOn(a.state, id, n, T);
  };
  /** Lire le document commun (doc : ses pages, partie par partie) : le texte est là tout de suite, il ne se compte qu'un peu plus tard. */
  a.read = doc => {
    const from = a.p.seen(GID, KEY);
    const text = copy(doc);
    return () => {
      if (a.away || a.typing || !G.same(a.p.seen(GID, KEY), from)) return null;
      const mk = a.mark();
      const had = pagesOf(a), before = G.beforeReading(a.state.chapters, [KEY]), covered = new Set();
      for (const l of G.leaves(a.state.chapters)) {
        const x = l.ss || l.ch;
        if (text[l.id] === undefined) continue;
        Object.assign(x, { writtenPages: text[l.id], docFile: KEY });
        covered.add(l.id);
      }
      G.afterReading(a.state.chapters, KEY, before, covered);
      a.state.docFiles = { [KEY]: { ...a.state.docFiles[KEY], sig: `s${text.v}`, by: a.me } };
      for (const [id, p] of G.gained(had, pagesOf(a))) { G.noteOn(a.state, id, p, T); a.state.activity[T] = tenth((a.state.activity[T] || 0) + p); }
      return a.p.count(GID, KEY, from, mk);
    };
  };
  a.p.start();
  return a;
}
const KEY = `g_${'d'.repeat(44)}`;
const pagesOf = a => new Map(G.leaves(a.state.chapters).map(l => [l.id, l.written]));
const total = a => tenth(G.leaves(a.state.chapters).reduce((s, l) => s + l.written, 0));
const noted = a => tenth(Object.values(a.state.activity).reduce((s, v) => s + v, 0));
const titles = a => a.state.chapters.map(x => x.title).join();
const calm = async w => { for (let i = 0; i < 400; i++) { for (const c of w.clients) { c.online = true; c.serve(); c.recv(); } await null; } };

const m = {};
let n = 0;
const [lea, hugo, ines] = G.addPeople(m, ['Léa', 'Hugo', 'Inès'], '2026-12-20T10:00:00.000Z', () => 'p' + 'abcdefgh'[n++].repeat(8));
const start = G.cleanShared({ documentTitle: 'Enquête', workType: 'rapport', deadline: '2027-01-29', m, p: {
  a: { title: 'Introduction', targetPages: 2, o: 1 }, b: { title: 'Terrain', targetPages: 6, o: 2, who: { [hugo]: true } }, c: { title: 'Analyse', targetPages: 6, o: 3, who: { [ines]: true } } } });
const seats = { lea: { p: lea, at: '1' }, hugo: { p: hugo, at: '1' }, ines: { p: ines, at: '1', journal: { '2026-12-27': [{ p: 1 }] }, shut: { a: true } } };
const raw0 = () => ({ v: 1, k: { [lea]: 'x', [hugo]: 'y', [ines]: 'z' }, code: 'K7MP4XQT', course: '', ...copy(start) });

assert.ok(isGroupId(GID) && !isGroupId('main') && !isGroupId('m1x2y3z4a5b6'));
{
  const w = world(raw0(), seats);
  const [L, H, I] = ['lea', 'hugo', 'ines'].map(u => app(w, u));
  await null;
  assert.deepEqual([L.state.documentTitle, L.state.group.me, L.state.group.here[hugo], I.state.chapters[0].expanded, I.state.journal['2026-12-27'].length], ['Enquête', lea, true, false, 1]);
  assert.equal(L.p.news(GID).length, 0, 'première visite : rien de neuf');

  // Deux gestes au même moment ; l'un pendant que l'autre tape un titre
  L.typing = true;
  H.add('b', 2); H.save();
  for (let i = 0; i < 3; i++) { w.clients.forEach(c => { c.serve(); c.recv(); }); await null; }
  assert.equal(total(L), 0, 'rien ne bouge sous les doigts de Léa');
  L.leaf('a').title = 'Introduction générale'; L.typing = false; L.save(); L.p.flush();
  await calm(w);
  for (const a of [L, H, I]) assert.deepEqual([total(a), a.leaf('a').title, noted(a)], [2, 'Introduction générale', 2]);

  // Ce qui n'est qu'à moi ne va pas au groupe
  H.state.journal[T] = [{ p: 2, s: 'b' }]; H.state.dailyGoal = 2; H.save();
  await calm(w);
  assert.deepEqual([H.c.own.dailyGoal, H.c.own.journal[T].length, 'journal' in w.raw, L.state.dailyGoal], [2, 1, false, undefined]);
  // L'autre appareil de Hugo a noté autre chose : seule sa partie à lui change
  H.c.mine([{ id: GID, own: { ...copy(H.c.own), dailyGoal: 3 } }], { cache: false });
  assert.deepEqual([H.state.dailyGoal, total(H)], [3, 2]);

  // « Annuler » ne défait que mon geste
  const k = L.mark();
  L.leaf('b').targetPages = 9; L.leaf('b').title = 'Le terrain'; L.save(); await null;
  await calm(w);
  I.add('c', 1); I.leaf('b').title = 'Sur le terrain'; I.save();
  await calm(w);
  assert.equal(L.undo(k), 1, 'le titre a changé depuis : il reste');
  await calm(w);
  for (const a of [L, H, I]) assert.deepEqual([a.leaf('b').targetPages, a.leaf('b').title, total(a)], [6, 'Sur le terrain', 3]);

  // Le même document lu par deux appareils au même moment
  const read = a => { const was = a.p.seen(GID, 'doc'); const mk = a.mark(); a.add('c', 2); a.state.docFiles = { doc: { name: 'Notre document', at: T, by: a.me } }; return a.p.count(GID, 'doc', was, mk); };
  const both = [read(L), read(H)];
  H.add('b', 1); H.save();                                  // une page notée pendant la lecture n'est ni perdue, ni comptée deux fois
  await calm(w);
  assert.deepEqual((await Promise.all(both)).sort(), ['ok', 'other']);
  await calm(w);
  for (const a of [L, H, I]) assert.deepEqual([total(a), noted(a)], [6, 6], a.c.u);
}

// Changer de projet pendant que la lecture part : rien ne se perd, que le groupe l'ait prise ou qu'un autre l'ait devancée
for (const [first, back, more] of [['lea', false, 1], ['hugo', false, 1], ['lea', true, 1], ['hugo', true, 1], ['lea', true, 0], ['hugo', true, 0], ['lea', false, 0], ['hugo', false, 0]]) {
  const w = world({ ...raw0(), docFiles: { [KEY]: { name: 'Enquête', gdoc: 'd'.repeat(44), at: T, sig: 's0' } } }, seats, 3);
  const [L, H] = ['lea', 'hugo'].map(u => app(w, u));
  await null;
  const doc = { v: 1, a: 1.5, c: 2 };
  const [l, h] = [L.read(doc), H.read(doc)];
  const said = [l(), h()];
  if (more) { L.add('b', 1); L.save(); }                    // notée pendant la lecture, puis on s'en va voir un autre projet
  L.leave();
  if (back) { L.back(); assert.equal(total(L), 3.5 + more, 'de retour avant la réponse : la lecture et la page sont à l\'écran'); }
  (first === 'lea' ? L : H).c.serve();
  await calm(w);
  assert.deepEqual(await Promise.all(said), first === 'lea' ? ['ok', 'other'] : ['other', 'ok']);
  await calm(w);
  if (!back) L.back();
  for (const a of [L, H]) assert.deepEqual([total(a), noted(a), a.leaf('b').writtenPages], [3.5 + more, 3.5 + more, more], `${first} ${back} ${more} ${a.c.u}`);
}

// La base refuse un envoi : un refus passager ne fait rien perdre, un vrai refus se dit
for (const [times, left, said] of [[1, 1, []], [2, 0, ['denied']]]) {
  const w = world(raw0(), seats, 5);
  const L = app(w, 'lea'), H = app(w, 'hugo');
  await calm(w);
  const send = H.c.commun.send, error = console.error;
  let no = times;
  H.c.commun.send = (id, ops) => {
    if (no-- <= 0) return send(id, ops);
    H.c.cb.data(copy(H.c.view), { cache: false });          // l'appareil revient à ce que dit le serveur
    return Promise.reject(Object.assign(new Error('commun/denied'), { why: 'denied' }));
  };
  H.add('b', 1); H.save();
  await null; await null;
  assert.equal(total(H), 0, 'la page n\'est pas au groupe');
  console.error = () => {};
  for (const t of H.timers.filter(x => x.ms === 2500)) t.fn();
  await null; await null; await null;
  console.error = error;
  await calm(w);
  assert.deepEqual([total(L), total(H), noted(L), H.said], [left, left, left, said]);
}

// Le groupe ne répond pas, ou il est plus récent que ce site : ce qu'on note reste à l'écran et sur l'appareil, et part à sa première réponse, une fois
{
  const w = world(raw0(), seats, 21);
  const keep = new Map();
  const c = w.client('lea'), H = app(w, 'hugo');
  let L = app(w, 'lea', keep, c);
  await calm(w);
  const tick = ms => { for (const t of L.timers.splice(0).filter(x => x.ms <= ms)) t.fn(); };
  c.shut = 'denied';
  c.cb.lost('denied'); assert.equal(L.p.hushed(GID), null, 'un refus passager ne se dit pas');
  tick(1500); assert.equal(L.p.hushed(GID), null);
  tick(4500);
  assert.ok(L.p.hushed(GID).at > 0 && !L.p.hushed(GID).again, 'la copie est datée');
  L.add('b', 2); L.save(); L.add('b', 1); L.save();
  await null; await null; await null;
  assert.deepEqual([total(L), total(H), L.said], [3, 0, []]);
  L.p.stop();
  L = app(w, 'lea', keep, c);                               // la page se recharge, le groupe ne répond toujours pas
  assert.deepEqual([total(L), noted(L)], [3, 3], 'les pages notées sont encore à l\'écran');
  H.add('b', 1); H.save();
  await calm(w);
  c.shut = '';
  L.p.retry(GID);
  await calm(w); await calm(w);
  assert.equal(L.p.hushed(GID), null);
  for (const a of [L, H]) assert.deepEqual([total(a), noted(a)], [4, 4], a.c.u);
  L.p.retry(GID); await calm(w);
  assert.deepEqual([total(H), tenth(w.raw.p.b.writtenPages)], [4, 4], 'une seule fois');

  // Dix secondes sans réponse : on le dit aussi ; elle arrive, on n'en parle plus
  c.online = false; L.p.retry(GID); L.timers.splice(0).filter(x => x.ms === 10000).forEach(t => t.fn());
  assert.ok(L.p.hushed(GID));
  c.online = true; L.p.retry(GID); assert.equal(L.p.hushed(GID), null);

  w.raw.v = 2; H.c.cb.data(copy(w.raw), { cache: false }); c.cb.data(copy(w.raw), { cache: false });
  L.add('b', 1); L.save(); L.add('c', 1); L.save();
  await calm(w);
  assert.deepEqual([total(L), tenth(w.raw.p.b.writtenPages), L.said, L.p.newer(GID)], [6, 4, ['newer', 'newer'], true]);
  L.p.stop(); L = app(w, 'lea', keep, c);
  assert.deepEqual([total(L), tenth(w.raw.p.b.writtenPages)], [6, 4]);
  w.raw.v = 1;                                              // le site est à jour
  L.p.stop(); L = app(w, 'lea', keep, c);
  await calm(w); await calm(w);
  for (const a of [L, H]) assert.deepEqual([total(a), noted(a)], [6, 6], a.c.u);

  // Le groupe s'efface : la copie est mise à l'abri, et rien n'est clos avant la réponse de la personne
  c.cb.lost('gone');
  assert.deepEqual([L.lost, L.p.has(GID), L.copy.documentTitle, c.own.copy.s.p.b.writtenPages, c.own.off], ['gone', false, 'Enquête', 5, undefined]);
  c.mine([{ id: GID, own: copy(c.own) }], { cache: false });
  assert.equal(L.p.knows(GID), false, 'mes notes y changent : on ne le rouvre pas');
  L.p.end(GID, 'gone');
  assert.deepEqual([c.own.off, [...keep.values()].filter(Boolean)], ['gone', []]);
  c.mine([{ id: GID, own: { p: lea, at: '2' } }], { cache: false });
  assert.equal(L.p.has(GID), true, 'revenir par le lien le rouvre');
}

// Le premier plan d'un groupe : deux personnes en posent un au même moment, le premier arrivé reste ; l'autre le voit, et on le lui dit
{
  const none = () => ({ ...raw0(), p: {} });
  const plan = (a, ...titles) => { a.state.chapters = titles.map((title, i) => ({ id: `${a.c.u}${i}`, title, targetPages: 4, writtenPages: 0, expanded: true, subsections: [] })); };
  for (const alone of [false, true]) {
    const w = world(none(), seats, 5);
    const keeps = { lea: new Map(), hugo: new Map() };
    const [L, H] = ['lea', 'hugo'].map(u => app(w, u, keeps[u]));
    await calm(w);
    plan(L, 'Un', 'Deux'); L.save();
    if (!alone) { plan(H, 'Trois', 'Quatre', 'Cinq'); H.state.deadline = '2027-02-01'; H.save(); H.add('hugo0', 2); H.save(); }
    assert.deepEqual([titles(L), titles(H)], ['Un,Deux', alone ? '' : 'Trois,Quatre,Cinq'], 'à l\'écran tout de suite');
    await calm(w); await calm(w);
    for (const a of [L, H]) assert.deepEqual([titles(a), total(a), noted(a)], ['Un,Deux', 0, 0], a.c.u);
    assert.deepEqual([L.said, H.said, Object.keys(w.raw.p).length], [[], alone ? [] : ['plan'], 2]);
    if (!alone) assert.equal(L.state.deadline, '2027-02-01', 'ce qui ne tenait pas au plan est gardé');
    L.add('lea0', 1); L.save(); await calm(w);
    assert.equal(total(H), 1, 'la suite part comme d\'habitude');
    assert.deepEqual(Object.entries(Object.fromEntries(keeps.hugo)).filter(([k, v]) => /attente/.test(k) && v), []);
  }
  // Il est arrivé, sans que l'appareil l'ait su : c'est bien le mien qui est là, et ce qui s'est noté dessus part
  for (const shut of [false, true]) {
    const w = world(none(), seats, 7);
    const keep = new Map();
    const c = w.client('lea');
    let L = app(w, 'lea', keep, c);
    await calm(w);
    c.slow = !shut;
    plan(L, 'Un', 'Deux'); L.save(); c.serve();
    for (let i = 0; i < 5; i++) await null;
    L.add('lea0', 1); L.save();
    if (shut) { L.p.stop(); c.up = []; c.down = []; L = app(w, 'lea', keep, c); }       // page fermée avant la réponse
    await calm(w); await calm(w);
    assert.deepEqual([titles(L), total(L), w.raw.p.lea0.writtenPages, L.said], ['Un,Deux', 1, 1, []]);
  }
  // Hors connexion : il attend sur l'appareil, avec ce qui se note dessus, même page rechargée
  for (const taken of [false, true]) {
    const w = world(none(), seats, 6);
    const keep = new Map();
    const c = w.client('lea'), H = app(w, 'hugo');
    let L = app(w, 'lea', keep, c);
    await calm(w);
    c.online = false;
    plan(L, 'Un', 'Deux'); L.save(); await null; await null;
    L.add('lea1', 2); L.save();
    L.p.stop(); c.up = c.up.filter(j => !j.tx);
    const view = w.raw; w.raw = c.view; L = app(w, 'lea', keep, c); w.raw = view;      // rechargée sans réseau : la copie de l'appareil
    assert.deepEqual([titles(L), total(L)], ['Un,Deux', 2]);
    if (taken) { plan(H, 'Trois'); H.save(); for (let i = 0; i < 9; i++) { H.c.serve(); H.c.recv(); await null; } }
    c.down = [{ raw: copy(w.raw) }];
    await calm(w); await calm(w);
    for (const a of [L, H]) assert.deepEqual([titles(a), total(a), noted(a)], taken ? ['Trois', 0, 0] : ['Un,Deux', 2, 2], a.c.u);
    assert.deepEqual(L.said, taken ? ['plan'] : []);
  }
}

// Le premier plan vient d'un document, et quelqu'un vient d'en poser un à la main : la lecture n'entre pas, et se défait à l'écran
{
  const w = world({ ...raw0(), p: {} }, seats, 8);
  const [L, H] = ['lea', 'hugo'].map(u => app(w, u));
  await calm(w);
  const mk = L.mark();
  L.state.chapters = [{ id: 'd1', title: 'Du document', targetPages: 9, writtenPages: 5, docFile: KEY, expanded: true, subsections: [] }];
  L.state.docFiles = { [KEY]: { name: 'Enquête', sig: 's1', by: L.me } };
  H.state.chapters = [{ id: 'h1', title: 'À la main', targetPages: 9, writtenPages: 0, expanded: true, subsections: [] }];
  H.save(); H.c.serve();
  const out = L.p.count(GID, KEY, null, mk);
  await calm(w);
  assert.equal(await out, 'plan');
  await calm(w);
  for (const a of [L, H]) assert.deepEqual([a.state.chapters.map(x => x.title).join(), total(a), Object.keys(a.state.docFiles).length], ['À la main', 0, 0], a.c.u);
}

// Une page notée ailleurs arrive entre le départ d'une lecture et sa réponse : ce document-là ne contient pas encore la lecture, il ne s'affiche pas
{
  const w = world({ ...raw0(), docFiles: { [KEY]: { name: 'Enquête', sig: 's0' } } }, seats, 9);
  const [L, H] = ['lea', 'hugo'].map(u => app(w, u));
  await calm(w);
  L.c.early = true;
  const out = L.read({ v: 1, a: 0, b: 4, c: 0 })();
  H.add('a', 1); H.save(); H.c.serve(); L.c.recv();          // le document avec la page de Hugo, avant la lecture
  L.c.serve(); await out;                                    // la réponse, avant le document qui la contient
  assert.deepEqual([total(L), L.leaf('b').writtenPages], [4, 4], 'la lecture ne disparaît pas un instant');
  await calm(w);
  for (const a of [L, H]) assert.deepEqual([total(a), noted(a)], [5, 5], a.c.u);
}

// Quelqu'un retire du plan une partie qui me concerne : la question reste jusqu'à la réponse, même page fermée
{
  const run = a => { for (const t of a.timers.splice(0)) if (t.ms < 5000) t.fn(); };
  const drop = (a, id) => { a.state.chapters = a.state.chapters.filter(c => c.id !== id); a.save(); };
  const ids = a => a.p.cuts(GID).map(x => `${x.id} ${x.noted}/${x.pages}`);
  const w = world(raw0(), seats, 11);
  const keep = new Map(), c = w.client('hugo');
  let H = app(w, 'hugo', keep, c);
  const L = app(w, 'lea');
  await calm(w);
  // Hors connexion, deux pages sur la partie d'une autre personne ; pendant ce temps, Léa retire celle-là et une à mon nom
  c.online = false; H.add('c', 2); H.save();
  drop(L, 'c'); drop(L, 'a'); await null; L.c.serve();
  assert.deepEqual(ids(H), []);
  await calm(w); run(H); await calm(w);
  assert.deepEqual([ids(H), ids(L), w.raw.p.c.writtenPages, H.p.news(GID)], [['c 2/2'], [], 2, []], 'la page est gardée, et seule la personne concernée est interrogée');
  // La page se ferme, puis se rouvre : la question est toujours là
  const again = async () => { H.p.stop(); c.cb = null; H = app(w, 'hugo', keep, c); await calm(w); run(H); await calm(w); };
  await again(); await again();
  assert.deepEqual(ids(H), ['c 2/2']);
  // « La remettre », puis « Annuler » : la question est de nouveau là, même quand l'écho du premier geste arrive juste après le second
  for (const echo of [false, true]) {
    const mk = H.mark();
    H.state.chapters = G.putBack(H.state.chapters, H.p.shared(GID), ['c']); H.save(); H.p.answered(GID); run(H);
    await calm(w);
    assert.deepEqual([ids(H), titles(L)], [[], 'Terrain,Analyse']);
    const old = copy(w.raw);
    H.undo(mk);
    assert.deepEqual([ids(H), titles(H)], [['c 2/2'], 'Terrain'], 'tout de suite');
    if (echo) c.cb.data(old, { cache: false, wait: false });
    await calm(w); run(H); await calm(w);
    assert.deepEqual([ids(H), ids(L), titles(L), w.raw.p.c.writtenPages], [['c 2/2'], [], 'Terrain', 2]);
  }
  await again();
  // Je la remets : elle revient chez tout le monde, avec ses pages, et personne n'est interrogé
  H.state.chapters = G.putBack(H.state.chapters, H.p.shared(GID), ['c']); H.save(); H.p.answered(GID); run(H);
  await calm(w); run(H); await calm(w);
  assert.deepEqual([ids(H), ids(L), titles(L), total(L), !!w.raw.p.c.gone, H.c.own.copy.q], [[], [], 'Terrain,Analyse', 2, false, undefined]);
  // Une autre partie, à mon nom, retirée pendant que tout est fermé : on me le demande à la visite suivante ; « Laisser », et c'est fini
  H.p.stop(); c.cb = null;
  drop(L, 'b'); await calm(w);
  await again();
  assert.deepEqual([ids(H), H.p.news(GID)], [['b 0/0'], []]);
  H.p.answered(GID); run(H); await calm(w);
  assert.deepEqual(ids(H), []);
  await again();
  assert.deepEqual([ids(H), H.p.news(GID), titles(H)], [[], [], 'Analyse']);
  // Remise par quelqu'un d'autre avant ma réponse : il n'y a plus rien à demander
  drop(L, 'c'); await calm(w); run(H);
  assert.deepEqual(ids(H), ['c 2/2']);
  L.state.chapters = G.putBack(L.state.chapters, L.p.shared(GID), ['c']); L.save(); await calm(w);
  assert.deepEqual(ids(H), []);
}

// Deux personnes prennent la même partie au même moment : chacune apprend que l'autre y est aussi, une fois
{
  const w = world(raw0(), seats, 12);
  const [L, H] = ['lea', 'hugo'].map(u => app(w, u));
  await calm(w);
  const take = (a, id, more = [a.me]) => { if (a.state.group.t[id]) a.state.group.t[id].who = { ...(a.state.group.t[id].who || {}), [a.me]: true }; else G.give(a.state.chapters, id, 'who', [...new Set([...(a.leaf(id).who || []), ...more])]); a.save(); };
  take(L, 'a'); take(H, 'a'); await calm(w);
  assert.deepEqual([L.both, H.both, Object.keys(w.raw.p.a.who).length], [['a Hugo'], ['a Léa'], 2]);
  // Une partie que j'ai depuis longtemps, ou que je prends en voyant que quelqu'un y est : rien à dire à qui la prend
  take(L, 'b'); await calm(w);
  assert.deepEqual([L.both.length, H.both.length], [1, 1]);
  // Prise, puis rendue : la suite ne me regarde plus
  take(L, 'c'); await calm(w); G.give(L.state.chapters, 'c', 'who', [ines]); L.save(); await calm(w); take(H, 'c'); await calm(w);
  assert.deepEqual([L.both.length, H.both.length], [1, 1]);
  L.state.group.t.t1 = { n: 'Bibliographie', o: 1 }; L.save(); await calm(w);
  take(L, 't1'); take(H, 't1'); await calm(w);
  assert.deepEqual([L.both[1], H.both[1]], ['t1 Hugo', 't1 Léa']);
  // Ma tâche, retirée par quelqu'un qui se ravise : elle revient à mon nom, et personne ne m'y a rejoint
  L.state.group.t.t2 = { n: 'Mise en page', o: 2 }; L.save(); await calm(w);
  take(L, 't2'); await calm(w);
  const t2 = structuredClone(H.state.group.t.t2);
  delete H.state.group.t.t2; H.save(); await calm(w);
  assert.equal(L.state.group.t.t2, undefined);
  H.state.group.t.t2 = t2; H.save(); await calm(w);
  assert.deepEqual([Object.keys(L.state.group.t.t2.who), L.both.length, H.both.length], [[lea], 2, 2]);
}

// La vraie base prend chaque envoi à son tour : ce qu'elle annonce juste avant date d'avant mon geste. L'écran l'a déjà fait, il ne recule pas
{
  const todo = [], seen = [];                               // ce que l'appareil a à faire, dans l'ordre ; ce que l'écran a reçu
  let here = { t: 'Terrain', n: 1 }, own = { p: 'moi', note: '' }, group = null, mine = null, refuse = null;
  const say = () => { const [g, o] = [copy(here), copy(own)]; setTimeout(() => { if (group) group({ exists: () => true, data: () => g, metadata: {} }); if (mine) mine({ forEach: fn => fn({ id: GID, data: () => o }), metadata: {} }); }, 0); };
  const F = {
    doc: (db, ...path) => path.join('/'), collection: (db, ...path) => path.join('/'), FieldPath: class { constructor(k) { this.k = k; } },
    onSnapshot: (ref, opt, next, error) => { if (ref === `groups/${GID}`) [group, refuse] = [next, error]; else mine = next; return () => { group = null; }; },
    getDoc: async () => ({ exists: () => false }),
    updateDoc: (ref, { k }, v) => { todo.push(() => { if (ref === `groups/${GID}`) here = { ...here, [k]: v }; else own = { ...own, [k]: v }; say(); }); return new Promise(() => {}); },
    getDocFromCache: () => new Promise((ok, no) => { todo.push(() => no(new Error('cette copie ne se lit pas'))); }),
  };
  const go = async () => { for (let i = 0; i < 6; i++) { if (todo.length) todo.shift()(); await new Promise(ok => setTimeout(ok, 1)); } };
  const c = createCommun({ fs: F, db: null, uid: () => 'lea' });
  const follow = () => c.watch(GID, 'moi', { data: raw => seen.push(raw.n), lost: why => seen.push(why) });
  let stop = follow();
  c.watchMine(list => seen.push(list[0].own.note));
  say(); await go();
  assert.deepEqual(seen.splice(0), [1, '']);
  todo.push(say);                                           // la réponse du geste d'avant, au moment où deux autres partent
  c.send(GID, [{ path: ['n'], op: 'set', v: 2 }]); c.send(GID, [{ path: ['n'], op: 'set', v: 3 }]); c.sendOwn(GID, [{ path: ['note'], op: 'set', v: 'lu' }]);
  await go(); await go();
  assert.deepEqual(seen.splice(0), [3, 'lu'], 'ni 1, ni 2, ni la note vide');
  say(); await go();
  assert.deepEqual(seen.splice(0), [3, 'lu'], 'ensuite, tout arrive aussitôt');
  // On quitte ce groupe pendant qu'un envoi part, ou la base le refuse à cet instant : plus rien n'en arrive
  const meanwhile = async end => { c.send(GID, [{ path: ['n'], op: 'set', v: 4 }]); say(); await new Promise(ok => setTimeout(ok, 1)); end(); group = null; await go(); return seen.splice(0).filter(x => x !== 'lu'); };
  assert.deepEqual(await meanwhile(stop), []);
  stop = follow();
  assert.deepEqual(await meanwhile(() => refuse({ code: 'permission-denied' })), ['denied']);
}

// Un envoi dont la réponse s'est perdue repart, et la base ajoute deux fois : ces pages-là s'en vont, celles des autres restent
for (const safe of [false, true]) {
  const w = world(raw0(), seats, 11);
  const [L, H] = ['lea', 'hugo'].map(u => app(w, u, safe ? new Map() : null));
  await calm(w);
  H.add('b', 1); H.save(); await null; await null;
  H.c.serve();                                              // la base l'a…
  H.c.cut();                                                // … mais l'appareil ne le saura pas
  L.add('b', 2); L.save(); H.add('c', 1); H.save();
  await calm(w); await calm(w);
  const n = safe ? 4 : 5;                                   // sans mémoire sur l'appareil, la page de Hugo compte deux fois
  for (const a of [L, H]) assert.deepEqual([total(a), noted(a)], [n, n], `${safe} ${a.c.u}`);
  if (!safe) continue;
  // La correction, à son tour, part deux fois ; puis deux envois à la suite
  for (let turn = 0; turn < 3; turn++) {
    H.add('b', 1); H.save(); await null; H.add('c', 2); H.save(); await null; await null;
    H.c.serve(); H.c.serve(); H.c.cut();
    for (let i = 0; i < 6; i++) { H.c.serve(); H.c.recv(); await null; }
    H.c.serve(); H.c.cut();
    await calm(w); await calm(w);
    for (const a of [L, H]) assert.deepEqual([total(a), noted(a)], [n + 3 * (turn + 1), n + 3 * (turn + 1)], `${turn} ${a.c.u}`);
  }
}

// Des histoires tirées au sort : à la fin, tout le monde voit la même chose, et chaque page notée est comptée une fois
const RUNS = Number(process.env.RUNS || 60);
for (let seed = 1; seed <= RUNS; seed++) {
  const w = world(raw0(), seats, seed);
  const apps = ['lea', 'hugo', 'ines'].map(u => app(w, u));
  const undos = [];
  let nid = 0;
  for (let i = 0; i < 90; i++) {
    const a = apps[w.rnd(3)];
    const ls = G.leaves(a.state.chapters);
    const l = ls.length ? ls[w.rnd(ls.length)] : null;
    const act = w.rnd(12);
    if (act < 4 && l) { const mk = a.mark(); a.add(l.id, 1 + w.rnd(3)); a.save(); undos.push([a, mk]); }
    else if (act === 4) { const mk = a.mark(); a.state.chapters.push({ id: `n${seed}x${nid++}`, title: 'Partie', targetPages: 3, writtenPages: 0, subsections: [], expanded: true }); a.save(); undos.push([a, mk]); }
    else if (act === 5 && l) { l.ss ? (l.ss.title = `T${i}`) : (l.ch.title = `T${i}`); a.save(); }
    else if (act === 6 && a.state.chapters.length > 1) { a.state.chapters.unshift(a.state.chapters.pop()); a.save(); }
    else if (act === 7) a.c.online = !a.c.online;
    else if (act === 8) { a.typing = !a.typing; a.p.flush(); }
    else if (act === 9 && undos.length && w.rnd(2)) { const [b, mk] = undos.pop(); await null; if (!b.typing) b.undo(mk); }
    else if (act === 10) { a.state.documentTitle = `Titre ${i}`; a.save(); }
    for (let j = w.rnd(5); j > 0; j--) { const c = w.clients[w.rnd(3)]; if (w.rnd(2)) c.serve(); else c.recv(); }
    await null;
  }
  for (const a of apps) { a.typing = false; a.p.flush(); }
  await calm(w);
  for (const a of apps) { a.p.flush(); a.save(); }
  await calm(w);
  for (const a of apps) {
    assert.ok(G.same(G.toShared(a.state, a.me, a.p.shared(GID), T), G.cleanShared(w.raw)), `histoire ${seed} : ${a.c.u} ne voit pas la même chose que les autres`);
    const away = tenth(G.goneOf(G.cleanShared(w.raw)).reduce((s, x) => s + x.pages, 0));          // les pages des parties retirées restent avec elles
    assert.equal(tenth(total(a) + away), noted(a), `histoire ${seed} : ${total(a)} pages au plan, ${away} dans des parties retirées, ${noted(a)} notées`);
    assert.deepEqual(a.said, []);
  }
}

// Des pages notées par tout le monde, des coupures au pire moment, des pages rechargées : chacune compte une fois, et une seule
let cuts = 0;
for (let seed = 1; seed <= RUNS; seed++) {
  const full = raw0();                                      // loin de zéro : sous zéro, une note remet d'abord le compte à zéro, et le total n'est plus une simple somme
  for (const id of ['a', 'b', 'c']) full.p[id].writtenPages = 100;
  full.days = { [T]: { a: 100, b: 100, c: 100 } };
  const w = world(full, seats, seed + 3000);
  const keep = ['lea', 'hugo', 'ines'].map(() => new Map());
  const apps = ['lea', 'hugo', 'ines'].map((u, i) => app(w, u, keep[i]));
  await calm(w);
  let sum = 300;
  for (let i = 0; i < 120; i++) {
    const at = w.rnd(3), a = apps[at], act = w.rnd(10);
    if (act < 4) { const n = 1 + w.rnd(3); a.add('abc'[w.rnd(3)], n); sum += n; a.save(); await null; }
    else if (act === 4) { a.leaf('abc'[w.rnd(3)]).title = `T${i}`; a.save(); }
    else if (act === 5) a.c.online = !a.c.online;
    else if (act === 6) { a.typing = !a.typing; a.p.flush(); }
    else if (act === 7) { a.c.cut(); await null; }
    else if (act === 8 && !w.rnd(3)) { a.p.stop(); a.c.cb = null; a.c.cut(); apps[at] = app(w, a.c.u, keep[at], a.c); await null; await null; }
    for (let j = w.rnd(5); j > 0; j--) { const c = w.clients[w.rnd(3)]; if (w.rnd(2)) c.serve(); else c.recv(); }
    await null; await null;
  }
  for (const a of apps) { a.typing = false; a.p.flush(); }
  await calm(w); await calm(w);
  for (const a of apps) assert.deepEqual([total(a), noted(a)], [sum, sum], `coupures ${seed} : ${a.c.u}`);
  cuts += w.clients.reduce((n, c) => n + (c.lost || 0), 0);
}
assert.ok(cuts > RUNS, `${cuts} envois refaits`);

// Le document commun, lu par tout le monde, pendant que l'on note aussi à la main, hors connexion, et que l'on change de projet
for (let seed = 1; seed <= RUNS; seed++) {
  const w = world({ ...raw0(), docFiles: { [KEY]: { name: 'Enquête', gdoc: 'd'.repeat(44), at: T, sig: 's0' } } }, seats, seed + 7000);
  const apps = ['lea', 'hugo', 'ines'].map(u => app(w, u));
  await null;
  const doc = { v: 0, a: 0, b: 0, c: 0 };
  const under = [], out = [];
  for (let i = 0; i < 110; i++) {
    const a = apps[w.rnd(3)];
    const act = w.rnd(10);
    if (act < 2) { doc['abc'[w.rnd(3)]] += (1 + w.rnd(15)) / 10; doc.v++; }
    else if (act === 2) { const k = 'abc'[w.rnd(3)]; doc[k] = tenth(Math.max(0, doc[k] - w.rnd(8) / 10)); doc.v++; }
    else if (act < 5) { if (!a.away) under.push([a, a.read(Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, k === 'v' ? v : tenth(v)])))]); }
    else if (act === 5 && !a.away) { a.add('abc'[w.rnd(3)], (1 + w.rnd(12)) / 10); a.save(); }
    else if (act === 6) a.c.online = !a.c.online;
    else if (act === 7) { a.typing = !a.typing; a.p.flush(); }
    else if (act === 8) { if (a.away) a.back(); else if (!a.typing) a.leave(); }
    if (under.length && w.rnd(2)) { const [x, go] = under.splice(w.rnd(under.length), 1)[0]; const r = x.c.online ? go() : null; if (r) out.push(r); }
    for (let j = w.rnd(5); j > 0; j--) { const c = w.clients[w.rnd(3)]; if (w.rnd(2)) c.serve(); else c.recv(); }
    await null; await null;
  }
  for (const a of apps) { a.typing = false; a.p.flush(); }
  await calm(w);
  await Promise.all(out);
  for (const a of apps) if (a.away) a.back();
  await calm(w);
  const last = Object.fromEntries(Object.entries(doc).map(([k, v]) => [k, tenth(v)]));
  for (const a of apps) { const r = a.read(last)(); await calm(w); await r; await calm(w); }
  for (const a of apps) {
    assert.ok(G.same(G.toShared(a.state, a.me, a.p.shared(GID), T), G.cleanShared(w.raw)), `document ${seed} : ${a.c.u} ne voit pas la même chose que les autres`);
    assert.equal(total(a), noted(a), `document ${seed} : ${total(a)} pages au plan, ${noted(a)} notées`);
    for (const k of 'abc') assert.ok(a.leaf(k).writtenPages >= last[k] - 0.01, `document ${seed} : ${k} a ${a.leaf(k).writtenPages} p., le document ${last[k]}`);
    assert.deepEqual(a.said, []);
  }
}
console.log('partage.js : un groupe d\'un écran à l\'autre OK');
