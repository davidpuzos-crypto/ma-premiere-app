// Fondre deux textes partis du même (fusion.js) : chacun a continué de son côté, rien ne se perd, rien ne se double.
//   node tests/fusion.test.mjs       (RUNS=5000 : plus d'histoires au hasard ; FUSION=… : un autre fichier)
import assert from 'node:assert/strict';
const { weave } = await import(process.env.FUSION || new URL('../fusion.js', import.meta.url).href);
const { cleanDoc } = await import('../paper.js');

const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks: marks.map(m => (typeof m === 'string' ? { type: m } : m)) } : {}) });
const p = (x, attrs = {}) => { const content = (Array.isArray(x) ? x : x ? [t(x)] : []); return { type: 'paragraph', attrs: { align: null, ...attrs }, ...(content.length ? { content } : {}) }; };
const h = (x, level = 1, id = null) => ({ type: 'heading', attrs: { level, id, align: null }, content: [t(x)] });
const ul = (...x) => ({ type: 'bullet_list', content: x.map(k => ({ type: 'list_item', content: Array.isArray(k) ? k : [p(k)] })) });
const pic = (id, w = 100, legend = '') => ({ type: 'figure', attrs: { id, w, align: null, nw: 800, nh: 600, alt: '' }, ...(legend ? { content: [t(legend)] } : {}) });
const table = (...rows) => ({ type: 'table', content: rows.map(r => ({ type: 'table_row', content: r.map(x => ({ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [p(x)] })) })) });
const all = list => list.map(x => (typeof x === 'string' ? p(x) : x));
const said = n => (n.text || (n.content || []).map(said).join(n.type === 'footnote' ? '' : ' '));
const says = list => list.map(b => (b.type === 'paragraph' || b.type === 'heading' ? (b.content || []).map(said).join('') : (b.content || []).map(said).join(' | ')));
const mix = (base, mine, theirs) => { const r = weave(all(base), all(mine), all(theirs)); assert.ok(!r.whole, 'la fusion tient'); return [says(r.blocks), r.clash]; };
const is = (base, mine, theirs, want, clash, why) => assert.deepEqual(mix(base, mine, theirs), [want, clash], why);

const A = 'Le tri des déchets commence à la maison.';
const B = 'Les familles interrogées habitent toutes le même quartier.';
const C = 'La collecte passe deux fois par semaine.';
const N = 'Une seconde enquête portera sur les commerces.';
const M = 'Les entretiens ont été menés entre octobre et décembre.';
const [A2, B2, B3] = ['Le tri des déchets commence toujours à la maison.', 'Les familles interrogées habitent presque toutes le même quartier.', 'Les vingt familles interrogées habitent toutes le même quartier.'];

/* ---------- des paragraphes entiers ---------- */
is([A, B], [A, B], [A, B], [A, B], 0, 'personne n\'a rien changé');
is([A, B], [A, B, N], [A, B], [A, B, N], 0, 'j\'ai écrit la suite');
is([A, B], [A, B], [A, M, B], [A, M, B], 0, 'le groupe a écrit au milieu');
is([A, B], [A, B, N], [A, M, B], [A, M, B, N], 0, 'chacun de son côté');
is([A, B], [A, B, N], [A, B, M], [A, B, M, N], 0, 'deux suites au même endroit : la leur, puis la mienne');
is([A, B], [A, B, N], [A, B, N], [A, B, N], 0, 'le même ajout deux fois ne compte qu\'une');
is([A], [A, N, B], [A, M, N, C], [A, M, N, C, B], 0, 'un ajout en commun, entouré des autres');
is([], [N], [M], [M, N], 0, 'deux débuts');
is([''], [N], [M], [M, N], 0, 'deux débuts sur une page blanche');
is([], [h('Le terrain'), N], [h('Le terrain'), M], ['Le terrain', M, N], 0, 'deux débuts sous le même titre');
is([A, B, C], [A2, B, C], [A, B2, C], [A2, B2, C], 0, 'deux paragraphes voisins, un chacun');
is([A, B, C], [A, B2, C], [A, B3, C], [A, B3, C], 1, 'la même phrase : celle du groupe reste, et cela se sait');
is([A, B, C], [A, B2, C], [A, B2, C], [A, B2, C], 0);
is([A, B, C], [A, B2, N, C], [A, B, M, C], [A, B2, M, N, C], 0, 'corrigé d\'un côté, complété des deux');
is([A, B, C], [A, C], [A, B, C, N], [A, C, N], 0, 'un paragraphe retiré, un autre ajouté');
is([A, B, C], [A, B2, C], [A, C], [A, C], 1, 'corrigé ici, retiré là-bas');
is([A, B, C], [A, C], [A, B2, C], [A, B2, C], 1, 'retiré ici, corrigé là-bas');

/* ---------- dans un même paragraphe ---------- */
is([`${A} ${B}`], [`${A2} ${B}`], [`${A} ${B2}`], [`${A2} ${B2}`], 0, 'deux phrases du même paragraphe, une chacun');
is([A, C], [`${A} ${N}`, C], [`${A} ${M}`, C], [`${A} ${M} ${N}`, C], 0, 'deux suites du même paragraphe');
is([A, C], [`${A} ${N}`, C], [A, M, C], [`${A} ${N}`, M, C], 0, 'ma suite, puis leur nouveau paragraphe');
is([A, C], [A, N, C], [`${A} ${M}`, C], [`${A} ${M}`, N, C], 0, 'leur suite, puis le mien');
is(['Le quartier a beau'], ['Le quartier a beaucoup changé.'], ['Le quartier a beaucoup de charme.'], ['Le quartier a beaucoup de charme.'], 1, 'une phrase laissée en route, continuée des deux côtés');
is(['Intro'], ['Intro avec bien des mots, ici et là.'], ['Intro que l\'autre a continuée à sa façon, plus longue.'], ['Intro que l\'autre a continuée à sa façon, plus longue.'], 1);
is([A, `${B} ${C}`], [A], [A, `${B} ${C} ${N}`], [A, N], 0, 'je retire le paragraphe, ils le continuent : leur phrase garde le sien');
is([h('Titre'), `${B} ${C}`], [h('Titre')], [h('Titre'), `${B} ${C} ${N}`], ['Titre', N], 0, 'et ne rejoint pas le titre d\'avant');

/* ---------- couper, joindre, déplacer ---------- */
is([`${A} ${B}`, C], [A, B, C], [`${A} ${B2}`, C], [A, B2, C], 0, 'je coupe en deux, l\'autre corrige');
is([`${A} ${B}`, C], [`${A} ${B} ${N}`, C], [A, B, C], [A, `${B} ${N}`, C], 0, 'l\'autre coupe en deux, je continue');
is([A, B, C], [`${A} ${B}`, C], [A, B2, C], [`${A} ${B2}`, C], 0, 'je joins, l\'autre corrige');
is([A, B, C], [`${A2} ${B}`, C], [`${A} ${B}`, C], [`${A2} ${B}`, C], 0, 'les deux joignent, je corrige aussi');
is([A, B, C], [B, A, C], [A2, B, C], [B, A2, C], 0, 'je déplace, l\'autre corrige : corrigé, à sa nouvelle place');
is([A, B, C], [A2, B, C], [B, A, C], [B, A2, C], 0, 'l\'autre déplace, je corrige');
is([A, B, C, N], [B, A, C, N], [B, C, N, A], [B, C, N, A], 0, 'les deux le déplacent : là où le groupe l\'a mis');
is([A, B, C], [B, C, A], [A, B, C, N], [B, C, N, A], 0, 'je déplace à la fin, l\'autre ajoute à la fin');

/* ---------- ce qui n'est pas un paragraphe ---------- */
is([ul('un point', 'un autre')], [ul('un point', 'un autre', 'le mien')], [ul('un point', 'un autre', 'le leur')], ['un point | un autre | le leur | le mien'], 0, 'chacun sa puce');
is([ul('un point', 'un autre')], [ul('un point précis', 'un autre')], [ul('un point', 'un autre encore')], ['un point précis | un autre encore'], 0, 'chacun corrige la sienne');
is([ul([p('un point'), ul('dedans')])], [ul([p('un point'), ul('dedans', 'le mien')])], [ul([p('un point'), ul('dedans', 'le leur')], 'une suite')], ['un point dedans le leur le mien | une suite'], 0, 'une liste dans une liste');
is([A, ul('un point', 'un autre')], [A], [A, ul('un point', 'un autre', 'le leur')], [A, 'un point | un autre | le leur'], 1, 'je retire la liste, l\'autre la complète');
is([A, pic('img1'), C], [A, pic('img1', 50), C], [A, pic('img1', 100, 'Une légende'), C], [A, 'Une légende', C], 0, 'une image réduite ici, légendée là-bas');
assert.equal(weave(all([A, pic('img1'), C]), all([A, pic('img1', 50), C]), all([A, pic('img1', 100, 'Une légende'), C])).blocks[1].attrs.w, 50);
is([table(['a', 'b'], ['', ''])], [table(['a', 'b'], ['ma case', ''])], [table(['a', 'b'], ['', 'leur case'])], ['a b | ma case leur case'], 0, 'un tableau rempli à deux');
is([table(['a', 'b'], ['', ''])], [table(['a', 'b'], ['ma case', ''])], [table(['a', 'b'], ['', ''], ['une', 'rangée de plus'])], ['a b |   | une rangée de plus'], 1, 'un tableau qui a changé de forme : celui du groupe');
{
  // Une note, une citation, du gras : la phrase les garde
  const note = { type: 'footnote', content: [t('Voir l\'annexe.')] };
  const base = [p([t('Une phrase '), t('en gras', 'strong'), t('.'), note, t(' Une seconde phrase.')])];
  const mine = [p([t('Une phrase '), t('en gras', 'strong'), t('.'), note, t(' Une seconde phrase, corrigée.')])];
  const theirs = [p([t('Une belle phrase '), t('en gras', 'strong'), t('.'), note, t(' Une seconde phrase.')])];
  const r = weave(base, mine, theirs);
  assert.deepEqual(r, { blocks: [p([t('Une belle phrase '), t('en gras', 'strong'), t('.'), note, t(' Une seconde phrase, corrigée.')])], clash: 0 });
}
{
  // Toute la mise en forme d'un côté, des mots de l'autre ; et la mise en forme des deux côtés : rien ne se double, à aucune longueur
  for (const n of [5, 40, 60, 300]) {
    const say = i => `Remarque ${i} : ${['les loyers montent chaque année', 'la mairie parle de rénover la place', 'les commerces ferment un à un'][i % 3]}. C'est la numéro ${i} de notre enquête.`;
    const base = Array.from({ length: n }, (_, i) => p(say(i)));
    const justify = base.map((_, i) => p(say(i), { align: 'justify' }));
    const arial = base.map((_, i) => p([t(say(i), { type: 'font', attrs: { name: 'Arial' } })]));
    const more = base.map((b, i) => (i === 3 ? p(`${say(3)} Une phrase de plus.`) : b));
    const r = weave(base, justify, more);
    assert.deepEqual([r.clash, says(r.blocks), r.blocks.every(b => b.attrs.align === 'justify')], [0, says(more), true], `${n} paragraphes justifiés, un complété`);
    const q = weave(base, justify, arial);
    assert.deepEqual([q.clash, says(q.blocks), q.blocks.every(b => b.attrs.align === 'justify' && b.content.every(x => x.marks))], [0, says(base), true], `${n} paragraphes, l'un justifie, l'autre change de police`);
    const z = weave(base, base.map((_, i) => p([t(say(i), 'em')])), arial);
    assert.deepEqual([z.clash > 0, z.blocks], [true, arial], 'la même chose changée des deux côtés : le groupe, et on le dit');
    // Tout récrit de part et d'autre
    const other = who => base.map((_, i) => p(`${who} récrit la remarque ${i} avec ${['ses', 'mes', 'nos'][i % 3]} mots ${who}, un par un, ligne ${i}.`));
    const w = weave(base, other('Hugo'), other('Léa'));
    for (const x of says(w.blocks)) assert.equal(says(w.blocks).filter(y => y === x).length, 1);
  }
}

/* ---------- au hasard ---------- */
{
  // Des paragraphes d'une phrase : ce que chacun a ajouté se retrouve, dans l'ordre où il l'a mis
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
    for (const [who, list] of [['eux', theirs], ['moi', mine]]) {
      const added = list.filter(x => new RegExp(`^${who}\\d`).test(x)).map(x => x.split(' ')[0]);
      assert.deepEqual(out.filter(x => new RegExp(`^${who}\\d`).test(x)).map(x => x.split(' ')[0]), added, mark);
    }
    if (!clash) for (const x of [...mine, ...theirs]) if (/corrige/.test(x)) assert.ok(out.some(y => y.split(' ')[0] === x.split(' ')[0] && x.split(' ').filter(w => /corrige/.test(w)).every(w => y.includes(w))), mark);
  }
  assert.ok(clashes > 20 && clashes < 700, `des désaccords, mais pas partout : ${clashes}`);
}
{
  let seed = Number(process.env.SEED) || 11;
  const rnd = k => { seed = (seed * 48271) % 2147483647; return Math.floor(seed / 2147483647 * k); };
  const word = () => 'abcdefghijklmnopqrstuvwxyz'.split('').sort(() => rnd(3) - 1).slice(0, 4 + rnd(4)).join('');
  let tag = 0;
  const phrase = who => `${who}${tag++} ${Array.from({ length: 4 + rnd(6) }, word).join(' ')}.`;
  // Un texte d'essai : des paragraphes, chacun une liste de phrases ; des listes à puces
  const toBlocks = doc => doc.map(b => (b.list ? ul(...b.list) : p(b.s.join(' '), b.a ? { align: b.a } : {})));
  const copy = x => JSON.parse(JSON.stringify(x));
  const tags = blocks => { const m = new Map(); const txt = JSON.stringify(blocks); for (const [x] of txt.matchAll(/(?:base|moi|eux)\d+/g)) m.set(x, (m.get(x) || 0) + 1); return m; };
  const change = (doc, who) => {
    const d = copy(doc);
    for (let k = rnd(5); k > 0; k--) {
      const i = rnd(d.length + 1);
      const b = d[i];
      const what = rnd(9);
      if (!b || what === 0) d.splice(i, 0, { s: [phrase(who)] });
      else if (b.list) { if (what < 5) b.list.splice(rnd(b.list.length + 1), 0, phrase(who)); else if (what < 7) { const j = rnd(b.list.length); b.list[j] = b.list[j].replace(/\.$/, ` ${who}corrige.`); } else d.splice(i, 1); } else if (what === 1) b.s.splice(rnd(b.s.length + 1), 0, phrase(who));
      else if (what === 2) { const j = rnd(b.s.length); b.s[j] = b.s[j].replace(/\.$/, ` ${who}corrige.`); } else if (what === 3) d.splice(i, 1);
      else if (what === 4 && b.s.length > 1) b.s.splice(rnd(b.s.length), 1);
      else if (what === 5 && b.s.length > 1) { const j = 1 + rnd(b.s.length - 1); d.splice(i, 1, { s: b.s.slice(0, j) }, { s: b.s.slice(j) }); } else if (what === 6 && d[i + 1] && d[i + 1].s) d.splice(i, 2, { s: [...b.s, ...d[i + 1].s] });
      else if (what === 7) { d.splice(i, 1); d.splice(rnd(d.length + 1), 0, b); } else b.a = 'justify';
    }
    return d;
  };
  let [clashes, whole, quiet] = [0, 0, 0];
  const RUNS = Number(process.env.RUNS) || 3000;
  for (let run = 0; run < RUNS; run++) {
    tag = 0;
    const base = Array.from({ length: 1 + rnd(6) }, () => (rnd(6) ? { s: Array.from({ length: 1 + rnd(4) }, () => phrase('base')) } : { list: Array.from({ length: 1 + rnd(3) }, () => phrase('base')) }));
    const [b, m, e] = [base, change(base, 'moi'), change(base, 'eux')].map(toBlocks);
    const r = weave(b, m, e);
    const mark = () => JSON.stringify({ run, base: says(b), mine: says(m), theirs: says(e), out: says(r.blocks), clash: r.clash }, null, 1);
    if (r.clash) clashes++; else quiet++;
    if (r.whole) whole++;
    const [tb, tm, te, tr] = [b, m, e, r.blocks].map(tags);
    for (const [x, k] of tr) assert.ok(k <= Math.max(tm.get(x) || 0, te.get(x) || 0), `${x} y est ${k} fois ${mark()}`);
    for (const x of te.keys()) if (!tb.has(x) || tm.has(x)) assert.ok(tr.has(x), `${x} a disparu ${mark()}`);
    if (!r.clash) {
      for (const x of tm.keys()) if (!tb.has(x)) assert.ok(tr.has(x), `${x}, à moi, a disparu sans un mot ${mark()}`);
      const fixed = list => says(list).join(' ').match(/[^.|]*(?:moi|eux)corrige/g) || [];
      for (const x of [...fixed(m), ...fixed(e)]) assert.ok(says(r.blocks).join(' ').includes(x.trim()), `une correction a disparu : ${x} ${mark()}`);
    }
    assert.deepEqual(cleanDoc({ type: 'doc', content: r.blocks }).content, r.blocks.length ? cleanDoc({ type: 'doc', content: JSON.parse(JSON.stringify(r.blocks)) }).content : [p('')]);
    if (r.blocks.length) assert.deepEqual(r.blocks, cleanDoc({ type: 'doc', content: r.blocks }).content, `une forme que l'éditeur changerait ${mark()}`);
    assert.deepEqual(weave(b, b, e), { blocks: e, clash: 0 });
    assert.deepEqual(weave(b, m, b), { blocks: m, clash: 0 });
    // Le groupe a déjà reçu ma part, sans que je le sache : elle n'y entre pas une seconde fois
    if (!r.clash) {
      const again = tags(weave(b, m, r.blocks).blocks);
      for (const [x, k] of again) assert.ok(k <= Math.max(tr.get(x) || 0, tm.get(x) || 0), `${x} revient ${mark()}`);
    }
  }
  console.log(`fusion.js : ${RUNS} histoires, ${quiet} fondues sans désaccord, ${clashes} avec, ${whole} où le texte du groupe est resté en entier`);
  assert.ok(whole < RUNS / 100, `trop de textes laissés entiers : ${whole}`);
  assert.ok(clashes < RUNS / 4, `trop de désaccords : ${clashes}`);
}
{
  const long = Array.from({ length: 1500 }, (_, i) => p(`Paragraphe numéro ${i}, avec quelques mots pour faire vrai. Et une seconde phrase, la numéro ${i}, qui le suit.`));
  const at = performance.now();
  const r = weave(long, [...long.slice(0, 700), p(N), ...long.slice(700)], [...long.slice(0, 20), p(M), ...long.slice(21)]);
  assert.deepEqual([r.blocks.length, r.clash], [1501, 0]);
  const q = weave(long, long.map(b => ({ ...b, attrs: { align: 'justify' } })), long.map((b, i) => (i % 7 ? b : p(`Récrit, le numéro ${i}. ${says([b])[0]}`))));
  assert.deepEqual([q.blocks.length, q.clash], [1500, 0]);
  const ms = Math.round(performance.now() - at);
  assert.ok(ms < 2500, `un très long texte : ${ms} ms`);
  console.log(`fusion.js : deux fois 1 500 paragraphes en ${ms} ms`);
}
console.log('fusion.js : deux textes partis du même OK');
