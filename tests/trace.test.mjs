// « Comment ce texte s'est écrit » (trace.js) : ce que la feuille montre des versions gardées, et rien de plus.
import assert from 'node:assert/strict';
import { rowsOf, curveOf, sheetOf } from '../trace.js';

const at = (day, h, m = 0) => new Date(2026, 10, day, h, m).getTime();
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const v = (t, w, more = {}) => ({ id: 'v' + t, t, w, n: '', k: 'save', ...more });

{ // De la plus ancienne à la plus récente, avec ce qui change d'une ligne à l'autre ; le texte actuel en dernier
  const list = [v(at(5, 18), 900), v(at(3, 14, 5), 320), v(at(3, 15), 320, { k: 'auto' }), v(at(4, 9), 780, { n: 'Avant relecture' })];
  const rows = rowsOf(list, { t: at(7, 10), w: 850 }, x => x.n);
  assert.deepEqual(rows.map(r => [r.w, r.d, r.note]), [[320, 320, ''], [780, 460, 'Avant relecture'], [900, 120, ''], [850, -50, '']], 'une version sans un mot de changé ne dit rien');
  assert.equal(rowsOf(list, { t: at(7, 10), w: 900 }).length, 3, 'le texte actuel est déjà la dernière version');
  assert.equal(rowsOf(list, null).length, 3, 'plus de texte : les versions seules');
  assert.equal(rowsOf([v(at(3, 9), 100), v(at(3, 10), 100, { n: 'Rendu' })], null, x => x.n).length, 2, 'une version nommée reste');
}
{ // Une horloge en retard ne met pas le texte actuel avant ses versions
  const rows = rowsOf([v(at(5, 18), 900)], { t: at(4, 18), w: 950 });
  assert.ok(rows[1].t >= rows[0].t && rows[1].w === 950);
}
{ // Beaucoup de versions : une ligne par jour, sauf celles dont il y a quelque chose à dire
  const list = Array.from({ length: 60 }, (_, i) => v(at(1 + Math.floor(i / 6), 9 + (i % 6)), 100 + i, i === 2 ? { n: 'Début' } : {}));
  const rows = rowsOf(list, null, x => x.n);
  assert.equal(rows.length, 11);
  assert.equal(rows.reduce((n, r) => n + r.d, 0), rows[rows.length - 1].w, 'la somme des lignes fait le texte');
}
{ // La feuille : les faits, dans l'ordre, sans verdict ; rien d'écrit par quelqu'un ne devient du HTML
  const list = [v(at(3, 14, 5), 1320), v(at(3, 16), 1500), v(at(12, 9), 4120)];
  const rows = rowsOf(list, null, x => (x.w === 1500 ? '<b>Jet</b>' : ''));
  const html = sheetOf({ title: 'Introduction <i>', work: 'Les ponts', name: 'Nadia & Tom', rows, kept: 3, days: 9, team: false, today: at(26, 9) }, esc);
  const said = html.replace(/<[^>]*>/g, ' ').replace(/[\s\u00A0\u202F]+/g, ' ');
  assert.match(said, /Nadia &amp; Tom Comment ce texte s.est écrit « Introduction &lt;i> », dans « Les ponts »\. Page faite le 26 novembre 2026\./);
  assert.match(said, /4 120 mots, 3 versions gardées du 3 au 12 novembre 2026 /);
  assert.match(said, /Mon suivi compte 9 journées d.écriture sur ce texte\./);
  assert.match(said, /Mardi 3 novembre 14 h 05 1 320 mots \+ 1 320 16 h 00 1 500 mots \+ 180 &lt;b>Jet&lt;\/b> Jeudi 12 novembre 9 h 00 4 120 mots \+ 2 620/);
  assert.doesNotMatch(html, /<i>|<b>/);
  assert.doesNotMatch(said, /\b(preuve|prouve|ia|humain)\b/i, 'la feuille montre, elle ne conclut pas');
  assert.equal((html.match(/<circle/g) || []).length, 3);
  assert.doesNotMatch(sheetOf({ title: 'A', work: '', name: '', rows, kept: 3, days: 1, today: at(26, 9) }, esc), /journées|dans «|pr-who/);
  const span = (from, to) => /gardées (.*?)</.exec(sheetOf({ title: 'A', rows: rowsOf([v(from, 5), v(to, 9)], null), kept: 2, today: to }, esc))[1].replace(/[\s\u00A0]+/g, ' ');
  assert.equal(span(at(1, 9), at(1, 18)), 'le 1er novembre 2026');
  assert.equal(span(at(1, 9), at(24, 18)), 'du 1er au 24 novembre 2026');
  assert.equal(span(at(3, 9), at(54, 18)), 'du 3 novembre au 24 décembre 2026');
  assert.equal(span(at(3, 9), at(70, 18)), 'du 3 novembre 2026 au 9 janvier 2027');
}
{ // Deux versions ne font pas une courbe ; un texte vidé ne la casse pas ; un seul jour se lit en heures
  assert.equal(curveOf(rowsOf([v(at(3, 9), 10), v(at(4, 9), 20)], null)), '');
  const flat = curveOf(rowsOf([v(at(3, 9), 10), v(at(3, 10), 0), v(at(3, 11), 0, { n: 'x' })], null, x => x.n));
  assert.match(flat, /9.h.00<\/text>/);
  assert.doesNotMatch(flat, /NaN|Infinity/);
}
console.log('✅ trace : la feuille « Comment ce texte s\'est écrit »');
