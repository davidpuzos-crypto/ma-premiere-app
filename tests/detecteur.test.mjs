// Le détecteur (decoupe.js, detecteur-jetons.js, detecteur-modele.js, levelOf de detecteur.js) : des calculs seuls, sur des textes
// écrits pour ces essais. Le modèle lui-même s'essaie dans un navigateur : tests/detecteur.chromium.cjs.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as D from '../decoupe.js';
import { openTokens } from '../detecteur-jetons.js';
import * as M from '../detecteur-modele.js';
import { levelOf, DETECTOR_SIZE } from '../detecteur.js';
import { SMOOTH, ROUGH, REFERENCED, LONG } from './detecteur.textes.mjs';

const p = text => ({ text, kind: 'p' });
const h = text => ({ text, kind: 'h' });
const slice = (blocks, x) => blocks.slice(x.from[0], x.to[0] + 1).map((b, i, all) => b.text.slice(i ? 0 : x.from[1], i === all.length - 1 ? x.to[1] : undefined));
/** Une phrase de n mots, sans rien de particulier. */
const line = (n, k = 0) => 'Le ' + Array.from({ length: n - 2 }, (_, i) => ['registre', 'porte', 'trois', 'noms', 'de', 'la', 'rue', 'haute', 'et', 'du', 'port'][(i + k) % 11]).join(' ') + ' neuf.';
const para = (words, k = 0) => p(Array.from({ length: Math.round(words / 20) }, (_, i) => line(20, i + k)).join(' '));

// ── Le nettoyage ─────────────────────────────────────────────────
{
  const c = D.cleaned;
  assert.equal(c('Le mot est ancien (Dupont, 2003, p. 12), il a changé.'), 'Le mot est ancien, il a changé.');
  assert.equal(c('Le mot est ancien (voir l\'annexe (page 3)) et rare [12].'), 'Le mot est ancien et rare.');
  assert.equal(c('Une note ici\ufffc, une autre ailleurs12. Et la rue de 25 m2.'), 'Une note ici, une autre ailleurs. Et la rue de 25 m2.');
  assert.equal(c('Il dit « oui, demain » et sort.'), 'Il dit "oui, demain" et sort.');
  assert.equal(c('Il écrit « je ne reviendrai pas avant que la neige ait fondu sur la route » et sort.'), 'Il écrit et sort.');
  assert.equal(c('L’eau  coule — vite – trop\u00a0; c’est “court”…'), 'L\'eau coule – vite – trop ; c\'est "court"...');
  assert.equal(c('**Un titre gras** et *un mot* penché.'), 'Un titre gras et un mot penché.');
  // une référence en plus ou en moins ne change rien à ce que lit le modèle
  const bare = 'Les salles ont changé de forme, et les lecteurs avec elles.';
  assert.equal(c('Les salles ont changé de forme (Martin et Petit, 2019), et les lecteurs avec elles [3, p. 7].'), c(bare));
  // une parenthèse jamais refermée, des guillemets jamais refermés : le texte reste, ou s'arrête, sans erreur
  assert.equal(c('Une parenthèse (jamais refermée, dans une phrase.'), 'Une parenthèse (jamais refermée, dans une phrase.');
  assert.doesNotThrow(() => c('« Une citation qui commence et qui ne finit pas dans ce paragraphe, comme il arrive'));
  assert.equal(c(''), '');
}

// ── Ce qui se lit, ce qui ne se lit pas ──────────────────────────
{
  const [x, ...more] = D.passagesOf(REFERENCED);
  assert.equal(more.length, 0);
  assert.ok(x.words >= 150 && x.words <= 400);
  for (const gone of ['Marchal', 'Vauthier', '[12]', 'gare', 'doctrine12', 'Éditions du Fil', 'Le rayon est une phrase', 'Chapitre 3', '\ufffc']) assert.ok(!x.text.includes(gone), gone);
  for (const kept of ['"libre"', 'attendait.', 'plus que d\'une doctrine.', 'parti au pilon']) assert.ok(x.text.includes(kept), kept);
  assert.equal(x.words, D.wordsIn(x.text));
  // une autre langue, un tableau recopié, des puces courtes : rien
  const english = p('The library is open to every student during the week, and most of them come for the heating rather than for the books that are kept on the shelves. '.repeat(8));
  assert.deepEqual(D.passagesOf([english]), []);
  assert.deepEqual(D.passagesOf(Array.from({ length: 40 }, () => p('Un point de la liste'))), []);
  assert.deepEqual(D.passagesOf([p('12 45,3 78 % 1998 14 25,1 12 % 2003 45 21,7 8 % 2004 '.repeat(30))]), []);
  // l'espagnol partage « de, la, que, en, un, se » avec le français : il ne se lit pas non plus, une phrase citée n'arrête rien
  const spanish = p('La biblioteca de la ciudad se abre por la mañana para los estudiantes, y con el frío del invierno muchos se quedan en la sala hasta la noche, como si la lluvia no fuera a parar. '.repeat(7));
  assert.ok(D.frenchness(spanish.text) >= 0.25, 'le français seul ne l\'écarte pas');
  assert.deepEqual(D.passagesOf([spanish]), []);
  assert.equal(D.passagesOf([p(`${para(160).text} Il dit : como una casa. ${para(60).text}`)]).length, 1);
  // un résumé ne se lit pas : le modèle s'y trompe trop ; ce qui l'entoure, si
  const brief = { ...para(300), brief: true };
  assert.deepEqual(D.passagesOf([h('Résumé'), brief]), []);
  assert.deepEqual(D.passagesOf([h('Résumé'), brief, h('Méthode'), para(200, 3)]).map(x => [x.from[0], x.to[0]]), [[3, 3]]);
  // les sortes de blocs inconnues sont ignorées
  assert.deepEqual(D.passagesOf([{ text: para(300).text, kind: 'code' }, { text: para(300).text, kind: 'q' }]), []);
  assert.deepEqual(D.passagesOf([]), []);
}

// ── Les longueurs ────────────────────────────────────────────────
{
  assert.deepEqual(D.passagesOf([para(140)]), [], 'moins de 150 mots : on ne juge pas');
  assert.deepEqual(D.passagesOf([para(160)]).map(x => x.words), [160]);
  assert.deepEqual(D.passagesOf([para(400)]).map(x => x.words), [400]);
  for (const sizes of [[420], [900], [2000], [60, 60, 60, 60, 60], [100, 390], [390, 100], [180, 380, 20], [40, 1200, 40], [160, 160, 60], [20, 400, 20, 400]]) {
    const blocks = sizes.map((n, k) => para(n, k));
    const out = D.passagesOf(blocks);
    assert.ok(out.length, String(sizes));
    for (const x of out) assert.ok(x.words >= 150 && x.words <= 400, `${sizes} : ${out.map(y => y.words)}`);
    // rien d'oublié, rien de lu deux fois, dans l'ordre
    assert.equal(out.reduce((n, x) => n + x.words, 0), blocks.reduce((n, b) => n + D.wordsIn(b.text), 0), String(sizes));
    out.forEach((x, i) => { if (i) { const y = out[i - 1]; assert.ok(x.from[0] > y.to[0] || (x.from[0] === y.to[0] && x.from[1] > y.to[1] - 1)); } });
    // une coupe dans un paragraphe tombe entre deux phrases
    for (const x of out) { const s = slice(blocks, x); assert.match(s[0], /^Le /); assert.match(s[s.length - 1], /\.$/); }
  }
}

// ── Les places ───────────────────────────────────────────────────
{
  const out = D.passagesOf(LONG);
  assert.equal(out.length, 3);
  for (const x of out) {
    const s = slice(LONG, x);
    assert.equal(s[0], s[0].trim());
    // le texte lu est celui de ces places, nettoyé : ses premiers et ses derniers mots
    assert.equal(x.text.split(' ')[0], D.cleaned(s[0]).split(' ')[0]);
    assert.equal(x.text.split(' ').pop(), D.cleaned(s[s.length - 1]).split(' ').pop());
  }
  // un passage ne traverse pas un titre s'il peut faire autrement, et la conclusion trop courte rejoint ce qui la précède
  assert.equal(LONG[out[0].from[0]].text, ROUGH[1].text);
  assert.equal(LONG[out[1].from[0]].text, SMOOTH[1].text);
  assert.equal(LONG[out[2].from[0]].text, REFERENCED[1].text);
  assert.equal(out[2].to[0], LONG.length - 1);
  // écrire dans la première partie ne change pas les passages des autres
  const more = LONG.slice();
  more.splice(2, 0, para(100));
  const again = D.passagesOf(more);
  assert.deepEqual(again.slice(-2).map(x => x.text), out.slice(-2).map(x => x.text));
}

// ── Vite : un livre de 100 000 mots ──────────────────────────────
{
  const book = Array.from({ length: 700 }, (_, i) => (i % 20 ? para(140 + (i % 7) * 20, i) : h(`Chapitre ${i / 20 + 1}`)));
  const t0 = Date.now();
  const out = D.passagesOf(book);
  assert.ok(Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
  assert.ok(out.length > 300);
}

// ── Les seuils ───────────────────────────────────────────────────
{
  assert.equal(M.CUTTING, D.VERSION, 'les seuils ont été réglés avec cette découpe');
  assert.equal(M.LEVELS[0].from, D.SHORTEST);
  for (const [i, l] of M.LEVELS.entries()) { assert.ok(l.fort > l.relire); if (i) assert.ok(l.from > M.LEVELS[i - 1].from); }
  for (const { from, fort, relire } of M.LEVELS) {
    assert.equal(levelOf(fort + .01, from), 'fort');
    assert.equal(levelOf(fort - .01, from), 'relire');
    assert.equal(levelOf(relire + .01, from + 1), 'relire');
    assert.equal(levelOf(relire - .01, from), '');
  }
  assert.equal(levelOf(-9, 400), '');
  assert.equal(levelOf(9, 400), 'fort');
}

// ── Les fichiers du modèle ───────────────────────────────────────
{
  const at = new URL('../detecteur/', import.meta.url);
  assert.equal(DETECTOR_SIZE, M.FILES.reduce((n, f) => n + f.bytes, 0));
  assert.ok(DETECTOR_SIZE <= 60e6, 'soixante mégaoctets en tout');
  for (const f of M.FILES) { assert.ok(f.bytes <= 45e6, f.path); if (fs.existsSync(at)) assert.equal(fs.statSync(new URL(f.path, at)).size, f.bytes, f.path); }
  if (fs.existsSync(at)) {
    const { createHash } = await import('node:crypto');
    for (const f of M.FILES) assert.equal(createHash('sha256').update(fs.readFileSync(new URL(f.path, at))).digest('hex'), f.sha256, f.path);
    const T = openTokens(fs.readFileSync(new URL('mots.txt', at), 'utf8'));
    assert.deepEqual(T.tokensOf(''), [2, 1]);
    const ids = T.tokensOf('Une phrase, puis un signe inconnu : 漢 et 😀.');
    assert.equal(ids[0], 2);
    assert.equal(ids[ids.length - 1], 1);
    assert.ok(ids.every(i => Number.isInteger(i) && i >= 0 && i < T.size));
    assert.deepEqual(T.tokensOf('  Une   phrase, '), T.tokensOf('Une phrase,'));
    // un passage de 400 mots tient dans ce que lit le modèle
    assert.ok(Math.max(...D.passagesOf(LONG).map(x => T.tokensOf(x.text).length / x.words)) * 400 < M.TOKENS);
  }
}
// ── Rien que Safari 15 ne sache lire ─────────────────────────────
for (const f of ['decoupe.js', 'detecteur.js', 'detecteur-jetons.js', 'detecteur-modele.js', 'detecteur-ouvrier.js']) {
  const s = fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
  for (const bad of ['(?<=', '(?<!', '||=', '&&=', '??=', 'findLast', '.at(-', 'structuredClone', 'Object.hasOwn', 'https://', 'http://']) assert.ok(!s.includes(bad), `${f} : ${bad}`);
}
console.log('détecteur : tout va bien');
