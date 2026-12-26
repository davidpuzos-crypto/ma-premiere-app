// Écrire à plusieurs dans un texte (stylo.js) : qui a la place, et quand elle se libère.
//   node tests/stylo.test.mjs
import assert from 'node:assert/strict';
const { createPens, LIFE } = await import(process.env.STYLO || new URL('../stylo.js', import.meta.url).href);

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
