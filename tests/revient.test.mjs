/* ============================================================
   Un document qui revient : une ancienne version donnée par erreur, puis la bonne ; du texte coupé un jour et remis un autre ; et la date
   à laquelle un fichier a été enregistré, quand il arrive par un mail (prints.js, core.js, docx.js, pdfread.js).
   Lancé avec les autres :  node tests/core.test.mjs      Seul :  node tests/revient.test.mjs
============================================================ */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as P from '../prints.js';
import { readSince } from '../core.js';
import { savedIn } from '../docx.js';
import { pdfDate } from '../pdfread.js';
import { openZip } from '../zip.js';

const doc = paras => { const p = P.printer(); paras.forEach((t, i) => p.add(t, i)); return p.done(); };
// Un rang écrit en lettres (les chiffres ne comptent pas dans une empreinte) : chaque phrase est unique
const rank = i => { let t = ''; do { t = String.fromCharCode(97 + (i % 26)) + t; i = Math.floor(i / 26); } while (i > 0); return t; };
const mk = (n, tag) => Array.from({ length: n }, (_, i) => `Phrase ${tag} numéro ${rank(i)} qui compte dix mots tout rond.`);
const base = mk(40, 'socle');       // quarante phrases de dix mots
const said = back => back.map(b => [b.cut.day, b.words]);

// ── Coupé un jour, remis un autre : ce n'est pas écrit de nouveau, et l'on sait de quel jour cela vient ──
{
  const cuts = [];
  const v1 = doc(base), v0 = doc(base.slice(0, 30)), v2 = doc([...base, ...mk(4, 'neuve')]);
  P.keepCut(cuts, '2026-12-17', v1, v0);                       // jeudi, l'ancienne version par erreur : dix phrases en moins
  assert.deepEqual([cuts.length, cuts[0].day, cuts[0].led.size], [1, '2026-12-17', 10]);
  P.keepCut(cuts, '2026-12-18', v0, doc(base.slice(2, 30)));   // vendredi, deux vraies coupes
  assert.deepEqual(said(P.wordsBack(cuts, v0, v2)), [['2026-12-17', 100]], 'lundi, la bonne : cent mots reviennent, quarante sont écrits');
  assert.deepEqual(cuts.map(c => c.led.size), [0, 2], 'le registre du jeudi est soldé, pas celui du vendredi');
  assert.deepEqual(P.wordsBack(cuts, v0, v2), [], 'une fois, pas deux');
  // Un document remplacé par un autre : son départ se note à part, aucune journée n'y a rien perdu
  P.keepCut(cuts, '2026-12-18', v1, v0, true);
  assert.deepEqual(cuts.map(c => [c.day, !!c.out, c.led.size]), [['2026-12-17', false, 0], ['2026-12-18', false, 2], ['2026-12-18', true, 10]]);

  // Coupées à deux jours : le plus récent d'abord ; jamais plus de mots que ce que la lecture a gagné
  const twice = [];
  P.keepCut(twice, '2026-12-01', doc(base.slice(0, 5)), doc([]));
  P.keepCut(twice, '2026-12-05', doc(base.slice(3, 8)), doc([]));
  assert.deepEqual(said(P.wordsBack(twice, doc([]), doc(base.slice(0, 8)))), [['2026-12-05', 50], ['2026-12-01', 30]]);
  P.keepCut(twice, '2026-12-09', doc(base.slice(0, 5)), doc([]));
  assert.deepEqual(said(P.wordsBack(twice, doc([]), doc(base.slice(0, 5)), 20)), [['2026-12-09', 20]]);

  // De très grosses coupes : les plus anciennes s'oublient, celle du jour reste
  const big = [];
  for (const [i, tag] of ['une', 'deux', 'trois'].entries()) P.keepCut(big, `2026-12-0${i + 1}`, doc(mk(9000, tag)), doc([]));
  assert.deepEqual(big.map(c => c.day), ['2026-12-02', '2026-12-03']);
}

// ── Déjà dans le document, sans être suivi : une partie retirée du plan, puis réunie à sa voisine ──
{
  const [own, off] = [doc(base.slice(0, 10)), doc(base.slice(10, 20))];
  assert.equal(P.printWords(P.alreadyThere(off, own, doc([...base.slice(0, 20), ...mk(2, 'neuve')]))), 100);
  assert.equal(P.printWords(P.alreadyThere(off, doc(base), doc(base))), 0, 'déjà suivie : rien à ajouter');
  assert.equal(P.printWords(P.alreadyThere(off, own, doc(base.slice(0, 20)), [], off)), 0, 'la même phrase écrite ailleurs, et toujours en annexe : elle est nouvelle');
  assert.equal(P.printWords(P.alreadyThere(off, own, doc(base.slice(0, 20)), [], doc(base.slice(15, 20)))), 50, 'la moitié seulement a quitté l\'annexe');
  assert.equal(P.printWords(P.alreadyThere(off, own, doc(base.slice(0, 20)), [{ led: new Map([[doc([base[10]]).h[0], { n: 1, w: 10 }]]) }])), 90, 'coupée un autre jour : c\'est au registre de le dire');
}

// ── Un autre appareil n'a pas le registre : le journal des lectures dit que ce texte a déjà été lu, mot pour mot ──
{
  const e = (f, d, more = {}) => ({ t: `${d}T10:00`, d, k: 'doc', f, u: 0, b: 0, ...more });
  const log = [e('aa', '2026-12-14'), e('bb', '2026-12-15'), e('old', '2026-12-17', { u: 6 }), e('zz', '2026-12-18', { k: 'autre' }), e('cc', '2026-12-18')];
  assert.deepEqual(readSince(log, 'bb', 'doc').map(x => x.f), ['cc', 'old'], 'de la plus récente à la plus ancienne, et de ce document seulement');
  assert.equal(readSince(log, 'cc', 'doc'), null, 'la dernière lecture elle-même');
  assert.equal(readSince(log, 'neuf', 'doc'), null, 'un texte jamais lu');
  assert.equal(readSince([], 'aa', 'doc'), null);
  assert.equal(readSince(log, '', 'doc'), null);
}

// ── Quand ce texte a-t-il été enregistré ? Un fichier venu d'un mail porte la date de son téléchargement ──
{
  const at = iso => new Date(iso).getTime();
  const core = s => `<cp:coreProperties><dcterms:created xsi:type="dcterms:W3CDTF">2020-01-01T00:00:00Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${s}</dcterms:modified></cp:coreProperties>`;
  assert.equal(savedIn(core('2026-12-17T16:03:22Z')), at('2026-12-17T16:03:22Z'));
  assert.equal(savedIn('<office:meta><meta:creation-date>2020-01-01T10:00:00</meta:creation-date><dc:date>2026-12-17T18:12:45.123456789</dc:date></office:meta>'), at('2026-12-17T18:12:45.123'), 'LibreOffice : l\'heure d\'ici, au milliardième');
  assert.deepEqual([savedIn(core('')), savedIn(core('hier')), savedIn(core('1980-01-01T00:00:00Z')), savedIn(null), savedIn('<a/>')], [null, null, null, null, null]);
  const zip = await openZip(readFileSync(new URL('fixtures/these.docx', import.meta.url)));
  assert.equal(savedIn(await zip.text('docProps/core.xml')), at('2026-11-25T14:25:05.657Z'));
  assert.equal(pdfDate('D:20270126140300+01\'00\''), at('2027-01-26T13:03:00Z'));
  assert.equal(pdfDate('D:20270126140300Z'), at('2027-01-26T14:03:00Z'));
  assert.equal(pdfDate('D:20270126140300-05\'30'), at('2027-01-26T19:33:00Z'));
  assert.equal(pdfDate('D:20270126140300'), new Date(2027, 0, 26, 14, 3, 0).getTime());
  assert.equal(pdfDate('20270126'), new Date(2027, 0, 26).getTime());
  assert.deepEqual(['', null, 'jeudi', 'D:19700101000000Z'].map(pdfDate), [null, null, null, null]);
}
console.log('revient.test.mjs : un document qui revient, et sa date OK');
