// Écrire à plusieurs dans un texte (stylo.js) : la place, et la fusion de deux textes partis du même.
//   node tests/stylo.test.mjs
import assert from 'node:assert/strict';
const { createPens, weave, LIFE } = await import(process.env.STYLO || new URL('../stylo.js', import.meta.url).href);

/* ---------- fondre deux textes ---------- */
const p = text => ({ type: 'paragraph', content: text ? [{ type: 'text', text }] : [] });
const h = text => ({ type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text }] });
const says = list => list.map(b => (b.content[0] ? b.content[0].text : ''));
const mix = (base, mine, theirs) => { const r = weave(...[base, mine, theirs].map(l => l.map(x => (typeof x === 'string' ? p(x) : x)))); return [says(r.blocks), r.clash]; };

const A = 'Le tri des déchets commence à la maison.';
const B = 'Les familles interrogées habitent toutes le même quartier.';
const C = 'La collecte passe deux fois par semaine.';
const N = 'Une seconde enquête portera sur les commerces.';
const M = 'Les entretiens ont été menés entre octobre et décembre.';
assert.deepEqual(mix([A, B], [A, B], [A, B]), [[A, B], 0], 'personne n\'a rien changé');
assert.deepEqual(mix([A, B], [A, B, N], [A, B]), [[A, B, N], 0], 'j\'ai écrit la suite');
assert.deepEqual(mix([A, B], [A, B], [A, M, B]), [[A, M, B], 0], 'le groupe a écrit au milieu');
assert.deepEqual(mix([A, B], [A, B, N], [A, M, B]), [[A, M, B, N], 0], 'chacun de son côté');
assert.deepEqual(mix([A, B], [A, B, N], [A, B, M]), [[A, B, M, N], 0], 'deux suites au même endroit : la leur, puis la mienne');
assert.deepEqual(mix([A, B], [A, B, N], [A, B, N]), [[A, B, N], 0], 'le même ajout deux fois ne compte qu\'une');
assert.deepEqual(mix([], [N], [M]), [[M, N], 0], 'deux débuts');
assert.deepEqual(mix([], [h('Le terrain'), p(N)], [h('Le terrain'), p(M)]), [['Le terrain', M, N], 0], 'deux débuts sous le même titre');
const A2 = 'Le tri des déchets commence toujours à la maison.';
const B2 = 'Les familles interrogées habitent presque toutes le même quartier.';
const B3 = 'Les vingt familles interrogées habitent toutes le même quartier.';
assert.deepEqual(mix([A, B, C], [A2, B, C], [A, B2, C]), [[A2, B2, C], 0], 'deux paragraphes voisins, un chacun');
assert.deepEqual(mix([A, B, C], [A, B2, C], [A, B3, C]), [[A, B3, C], 1], 'le même paragraphe : celui du groupe reste, et cela se sait');
assert.deepEqual(mix([A, B, C], [A, B2, C], [A, B2, C]), [[A, B2, C], 0]);
assert.deepEqual(mix([A, B, C], [A, B2, N, C], [A, B, M, C]), [[A, B2, M, N, C], 0], 'corrigé d\'un côté, complété des deux');
assert.deepEqual(mix([A, B, C], [A, C], [A, B, C, N]), [[A, C, N], 0], 'un paragraphe retiré, un autre ajouté');
assert.deepEqual(mix([A, B, C], [A, B2, C], [A, C]), [[A, C], 1], 'corrigé ici, retiré là-bas');
assert.deepEqual(mix([A, B, C], [A, C], [A, B2, C]), [[A, B2, C], 1], 'retiré ici, corrigé là-bas');
assert.deepEqual(mix([A, B, C], [C, A, B], [A, B, C, N])[1], 0, 'un paragraphe déplacé');
{
  // Au hasard : ce que chacun a ajouté se retrouve, dans l'ordre, et rien ne se perd de ce que le groupe a
  let seed = 7;
  const rnd = n => { seed = (seed * 48271) % 2147483647; return Math.floor(seed / 2147483647 * n); };
  const word = () => 'abcdefghijklmnopqrstuvwxyz'.split('').sort(() => rnd(3) - 1).slice(0, 4 + rnd(4)).join('');
  const phrase = tag => `${tag} ${Array.from({ length: 6 + rnd(8) }, word).join(' ')}`;
  let clashes = 0;
  for (let run = 0; run < 1500; run++) {
    const base = Array.from({ length: rnd(9) }, (_, i) => phrase(`b${i}`));
    const change = who => {
      const out = [...base];
      let n = 0;
      for (let k = rnd(4); k > 0; k--) {
        const at = rnd(out.length + 1);
        const kind = rnd(4);
        if (kind < 2) out.splice(at, 0, phrase(`${who}${n++}`));
        else if (at < out.length && kind === 2) out[at] += ` ${who}corrige`;
        else if (at < out.length) out.splice(at, 1);
      }
      return out;
    };
    const [mine, theirs] = [change('moi'), change('eux')];
    const [out, clash] = mix(base, mine, theirs);
    const mark = JSON.stringify({ base, mine, theirs, out }, null, 1);
    if (clash) clashes++;
    // Tout ce que le groupe a ajouté est là ; tout ce que j'ai ajouté aussi
    for (const [who, list] of [['eux', theirs], ['moi', mine]]) {
      const added = list.filter(x => new RegExp(`^${who}\\d`).test(x)).map(x => x.split(' ')[0]);
      assert.deepEqual(out.filter(x => new RegExp(`^${who}\\d`).test(x)).map(x => x.split(' ')[0]), added, mark);
    }
    if (!clash) for (const x of [...mine, ...theirs]) if (/corrige/.test(x)) assert.ok(out.some(y => y.split(' ')[0] === x.split(' ')[0] && x.split(' ').filter(w => /corrige/.test(w)).every(w => y.includes(w))), mark);
    assert.deepEqual(mix(base, base, theirs), [theirs, 0], 'sans rien de moi, c\'est le leur');
    assert.deepEqual(mix(base, mine, base), [mine, 0], 'sans rien d\'eux, c\'est le mien');
  }
  assert.ok(clashes > 20 && clashes < 700, `des désaccords, mais pas partout : ${clashes}`);
}
{
  const long = Array.from({ length: 1500 }, (_, i) => p(`Paragraphe numéro ${i}, avec quelques mots pour faire vrai.`));
  const t = performance.now();
  const r = weave(long, [...long.slice(0, 700), p(N), ...long.slice(700)], [...long.slice(0, 20), p(M), ...long.slice(21)]);
  assert.deepEqual([r.blocks.length, r.clash], [1501, 0]);
  assert.ok(performance.now() - t < 1500, `un très long texte : ${Math.round(performance.now() - t)} ms`);
}

/* ---------- la place ---------- */
/** Une base à plusieurs appareils, chacun avec son horloge : off, son retard ou son avance. */
function world() {
  const w = { t: 1e12, pens: new Map(), subs: [], cut: new Set() };
  const say = () => { for (const s of w.subs) if (!w.cut.has(s.who)) s.data([...w.pens].map(([ch, x]) => ({ ch, ...x }))); };
  w.say = say;
  w.timers = [];
  w.go = ms => {
    const end = w.t + ms;
    for (;;) {
      const next = w.timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      w.t = next.at;
      w.timers = w.timers.filter(x => x !== next);
      next.fn();
    }
    w.t = end;
  };
  w.device = (me, dev, off = 0) => {
    const d = { n: 0 };
    const who = me + dev;
    const clock = () => w.t + off;
    d.pens = createPens({
      me, dev, now: clock, changed: () => { d.n++; },
      later: (fn, ms) => { const x = { fn, at: w.t + ms }; w.timers.push(x); return x; }, cancel: x => { w.timers = w.timers.filter(y => y !== x); },
      net: {
        watch: data => { const s = { who, data }; w.subs.push(s); if (!w.cut.has(who)) data([...w.pens].map(([ch, x]) => ({ ch, ...x }))); return () => { w.subs = w.subs.filter(x => x !== s); }; },
        take: async (ch, held) => {
          if (w.cut.has(who)) throw Object.assign(new Error(), { why: 'offline' });
          const pen = w.pens.get(ch);
          if (pen && pen.by && pen.by !== me && held(pen)) return pen;
          const next = { ...pen, by: me, dev, at: clock() };
          w.pens.set(ch, next);
          say();
          return next;
        },
        drop: async (ch, said) => { if (w.cut.has(who)) throw new Error(); const pen = w.pens.get(ch); if (pen && pen.by === me && pen.dev === dev) { w.pens.set(ch, { ...pen, ...said, by: '', at: clock(), last: me }); say(); } },
        forget: async ch => { w.pens.delete(ch); say(); },
      },
    });
    /** Un signe de vie, comme en donne l'envoi d'un texte. */
    d.sign = ch => { w.pens.set(ch, { ...w.pens.get(ch), at: clock() }); say(); };
    d.who = who;
    d.pens.start();
    return d;
  };
  return w;
}
{
  const w = world();
  const [lea, hugo, phone] = [w.device('lea', 'd1'), w.device('hugo', 'd2'), w.device('lea', 'd3')];
  assert.equal(await lea.pens.take('a'), 'mine');
  assert.deepEqual([lea.pens.mine('a'), lea.pens.holder('a'), hugo.pens.holder('a'), phone.pens.holder('a')], [true, null, { place: 'lea', me: false }, { place: 'lea', me: true }]);
  assert.equal(await hugo.pens.take('a'), 'lea', 'une personne à la fois');
  assert.equal(await hugo.pens.take('b'), 'mine', 'mais deux textes, deux personnes');
  await lea.pens.drop('a', { rev: 4, w: 120 });
  assert.deepEqual([hugo.pens.holder('a'), hugo.pens.row('a').rev, hugo.pens.row('a').last], [null, 4, 'lea']);
  assert.equal(await hugo.pens.take('a'), 'mine');
  assert.equal(await phone.pens.take('b'), 'hugo');
  await hugo.pens.drop('b');
  assert.equal(await lea.pens.take('b'), 'mine');
  assert.equal(await phone.pens.take('b'), 'mine', 'mon autre appareil prend la suite sans attendre');
  assert.deepEqual([lea.pens.mine('b'), lea.pens.holder('b')], [false, { place: 'lea', me: true }]);
  await lea.pens.drop('b');
  assert.equal(phone.pens.mine('b'), true, 'rendre ce qu\'on n\'a plus ne prend rien à personne');
}
{
  // Quelqu'un disparaît : six minutes après son dernier signe, la place est libre, et on le sait sans rien toucher
  const w = world();
  const [lea, hugo] = [w.device('lea', 'd1'), w.device('hugo', 'd2')];
  await lea.pens.take('a');
  w.go(4 * 60000);
  lea.sign('a');
  w.go(LIFE - 1000);
  assert.ok(hugo.pens.holder('a'));
  const n = hugo.n;
  w.go(2000);
  assert.deepEqual([hugo.pens.holder('a'), hugo.n > n, lea.pens.mine('a')], [null, true, false]);
  assert.equal(await hugo.pens.take('a'), 'mine');
  assert.equal(await lea.pens.take('a'), 'hugo');
}
{
  // Des horloges fausses, en retard ou en avance : dès qu'on a vu bouger la ligne, c'est la sienne qui compte
  for (const off of [-20 * 60000, 20 * 60000]) {
    const w = world();
    const [lea, hugo] = [w.device('lea', 'd1', off), w.device('hugo', 'd2')];
    await lea.pens.take('a');
    assert.ok(hugo.pens.holder('a'), `décalée de ${off / 60000} minutes`);
    assert.equal(await hugo.pens.take('a'), 'lea');
    w.go(LIFE + 1000);
    assert.equal(hugo.pens.holder('a'), null);
    // Qui arrive après : au pire, six minutes d'attente
    lea.sign('a');
    const ines = w.device('ines', 'd4');
    w.go(LIFE + 1000);
    assert.equal(ines.pens.holder('a'), null);
  }
}
{
  // Hors connexion : on ne sait pas, et on le dit ; au retour, chacun retrouve ce qui est
  const w = world();
  const [lea, hugo] = [w.device('lea', 'd1'), w.device('hugo', 'd2')];
  w.cut.add(hugo.who);
  assert.equal(await hugo.pens.take('a'), 'offline');
  await lea.pens.take('a');
  assert.equal(hugo.pens.holder('a'), null);
  w.cut.delete(hugo.who);
  w.say();
  assert.deepEqual(hugo.pens.holder('a'), { place: 'lea', me: false });
  assert.equal(await hugo.pens.ready(), true);
  await lea.pens.forget('a');
  assert.deepEqual([hugo.pens.row('a'), hugo.pens.rows()], [null, []]);
}
{
  // Une demande refusée dit tout de suite qui est là, sans attendre que le registre arrive de lui-même
  const w = world();
  const [lea, hugo] = [w.device('lea', 'd1'), w.device('hugo', 'd2')];
  w.subs = w.subs.filter(s => s.who !== hugo.who);
  await lea.pens.take('a');
  assert.equal(hugo.pens.holder('a'), null, 'il ne le sait pas encore');
  assert.equal(await hugo.pens.take('a'), 'lea');
  assert.deepEqual(hugo.pens.holder('a'), { place: 'lea', me: false });
}
console.log('stylo.js : écrire à plusieurs dans un texte OK');
