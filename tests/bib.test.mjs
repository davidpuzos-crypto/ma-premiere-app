// Mise en forme des citations (bib.js, cite-worker.js, et leur remise en place dans cites.js), avec le vrai moteur et les vrais styles.
// Lancé par core.test.mjs, ou seul : node tests/bib.test.mjs
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import * as B from '../bib.js';
import * as K from '../cites.js';
import * as P from '../paper.js';
import * as S from '../schema.js';
import { EditorState, NodeSelection, Slice, TextSelection, Transform, history, redo, undo } from '../vendor/prosemirror/pm.js';
import { citeur } from './citeur.mjs';

const run = citeur();
const m = (type, attrs) => (attrs ? { type, attrs } : { type });
const t = (text, ...marks) => (marks.length ? { type: 'text', text, marks } : { type: 'text', text });
const p = (...content) => ({ type: 'paragraph', attrs: { align: null }, ...(content.length ? { content } : {}) });
const h = (text, level = 1) => ({ type: 'heading', attrs: { level, id: null, align: null }, content: [t(text)] });
const note = (...content) => ({ type: 'footnote', content });
const bib = (...content) => ({ type: 'paragraph', attrs: { align: null, bib: true }, content });
const doc = (...content) => P.cleanDoc({ type: 'doc', content });

const BOOKS = {
  A: { type: 'book', title: 'La relecture des mémoires', author: [{ family: 'Dupont', given: 'Jeanne' }], issued: { 'date-parts': [[2020]] }, publisher: 'Éditions du Lac', 'publisher-place': 'Lyon' },
  B: { type: 'article-journal', title: 'Écrire à deux', author: [{ family: 'Martin', given: 'Paul' }, { family: 'Roux', given: 'Lina' }], issued: { 'date-parts': [[2018]] }, 'container-title': 'Revue des méthodes', volume: '3', page: '1-9' },
  C: { type: 'book', title: 'Lire <i>Phèdre</i> & « après »', author: [{ family: 'Dupont', given: 'Jeanne' }], issued: { 'date-parts': [[2020]] }, publisher: 'PUF', 'publisher-place': 'Paris' },
};
const uri = key => `http://zotero.org/users/1/items/${key}`;
const src = (key, more = {}, data = BOOKS[key]) => ({ id: `u1-${key}`, uris: [uri(key)], itemData: { id: `u1-${key}`, ...data }, ...more });
let made = 0;
const csl = (...items) => JSON.stringify({ citationID: `n${++made}`, properties: {}, citationItems: items.map(i => (typeof i === 'string' ? src(i) : i)) });
const page = (key, locator) => src(key, { locator, label: 'page' });
const cite = (ref, text = '(…)', ...marks) => t(text, ...marks, m('cite', { csl: ref }));
// On compare des textes que l'on peut lire : les espaces insécables du moteur en espaces simples, l'italique entre étoiles, les petites capitales entre barres
const tidy = s => s.replace(/[\u00A0\u202F]/g, ' ');
const plain = runs => runs && tidy(runs.map(x => x.text).join(''));
const show = runs => runs && tidy(runs.map(x => (x.marks || []).reduce((s, k) => ({ em: `*${s}*`, smallcaps: `|${s}|` }[k.type] || `${k.type}(${s})`), x.text)).join(''));
const make = (list, style, more = {}) => B.format(B.jobOf(list.map(c => (typeof c === 'string' ? { csl: c, note: 0 } : c)), more.fresh), B.styleOf(style), { run });

/* ---------- les fichiers embarqués sont ceux de leurs auteurs ---------- */
for (const dir of ['citeproc', 'csl']) {
  const at = file => new URL(`../vendor/${dir}/${file}`, import.meta.url);
  const prints = [...readFileSync(at('LISEZMOI.md'), 'utf8').matchAll(/^([0-9a-f]{64}) {2}(\S+)$/gm)];
  assert.ok(prints.length >= (dir === 'csl' ? 6 : 1));
  for (const [, sum, file] of prints) assert.equal(createHash('sha256').update(readFileSync(at(file))).digest('hex'), sum, `${dir}/${file} : modifié`);
}
const source = readFileSync(new URL('../bib.js', import.meta.url), 'utf8');
const cslDir = /CSL_DIR = '([^']+)'/.exec(source)[1];
for (const s of B.STYLES) {
  const xml = readFileSync(new URL(`../${cslDir}${s.file}.csl`, import.meta.url), 'utf8');
  assert.equal(/<id>([^<]+)<\/id>/.exec(xml)[1], B.styleUrl(s), `${s.id} : l'adresse que l'on donne à Zotero`);
  assert.equal(/class="note"/.test(xml), !!s.notes, `${s.id} : en note ou dans le texte`);
}
assert.equal(B.styleAsked({ style: 'http://www.zotero.org/styles/ieee', locale: 'fr-FR' }).id, 'ieee');
assert.equal(B.styleAsked({ style: 'http://www.zotero.org/styles/ieee', locale: 'en-US' }), null, 'un texte en anglais garde ses mots');
for (const w of [null, undefined, {}, { style: 'http://www.zotero.org/styles/apa', locale: 'fr-FR' }]) assert.equal(B.styleAsked(w), null, 'un autre style : rien n\'est remis en forme');

/* ---------- ce que leurs licences demandent de dire est dit, dans la fenêtre « Confidentialité » ---------- */
{
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const entry = title => (html.split(`<dt>${title}</dt>`)[1] || '').split('</dd>')[0];
  const said = title => entry(title).replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim();
  assert.equal(said('Les citations'), 'Elles sont mises en forme avec citeproc-js, © 2009-2019 Frank Bennett, licence CPAL 1.0. Code source sous licence CPAL 1.0 : github.com/juris-m/citeproc-js. Styles et langue : projet Citation Style Language (citationstyles.org), licence CC BY-SA 3.0.');
  for (const url of ['https://github.com/juris-m/citeproc-js', 'https://citationstyles.org']) assert.ok(entry('Les citations').includes(`<a href="${url}" target="_blank" rel="noopener noreferrer">`), url);
  // Et ce que relier Zotero veut dire : la clé, à qui l'on parle, ce qui reste ici
  for (const word of ['seulement de lire', 'api.zotero.org', 'adresse IP', 'n\'est envoyé à personne', '« Oublier Zotero »', 'n\'y est pas affilié']) assert.ok(said('Zotero (facultatif)').includes(word), word);
}

/* ---------- les cinq styles, au signe près ---------- */
{
  const list = [csl(page('A', '45')), csl(page('A', '46')), csl('B'), csl(src('A', { 'suppress-author': true }), src('B', { locator: '12-14', label: 'page' }))];
  const expect = {
    'apa-fr': [['(Dupont, 2020, p. 45)', '(Dupont, 2020, p. 46)', '(Martin et Roux, 2018)', '(2020; Martin et Roux, 2018, p. 12‑14)'],
      ['Dupont, J. (2020). *La relecture des mémoires*. Éditions du Lac.', 'Martin, P. et Roux, L. (2018). Écrire à deux. *Revue des méthodes*, *3*, 1‑9.']],
    iso690: [['(Dupont 2020, p. 45)', '(Dupont 2020, p. 46)', '(Martin, Roux 2018)', '(2020; Martin, Roux 2018, p. 12‑14)'],
      ['DUPONT, Jeanne, 2020. *La relecture des mémoires*. Lyon : Éditions du Lac.', 'MARTIN, Paul et ROUX, Lina, 2018. Écrire à deux. *Revue des méthodes*. 2018. Vol. 3, pp. 1‑9.']],
    notes: [['J. |Dupont|, *La relecture des mémoires*, Lyon, Éditions du Lac, 2020, p. 45.', '*Ibid.*, p. 46.', 'P. |Martin| et L. |Roux|, « Écrire à deux », *Revue des méthodes*, vol. 3, 2018, pp. 1‑9.',
      '*La relecture des mémoires*, *op. cit.* ; P. |Martin| et L. |Roux|, « Écrire à deux », *art. cit.*, pp. 12‑14.'],
    ['|Dupont|, J., *La relecture des mémoires*, Lyon, Éditions du Lac, 2020.', '|Martin|, P. et |Roux|, L., « Écrire à deux », *Revue des méthodes*, vol. 3, 2018, pp. 1‑9.']],
    ieee: [['[1, p. 45]', '[1, p. 46]', '[2]', '[1], [2, p. 12‑14]'],
      ['[1]\tJ. Dupont, *La relecture des mémoires*. Lyon: Éditions du Lac, 2020.', '[2]\tP. Martin et L. Roux, « Écrire à deux », *Revue des méthodes*, vol. 3, p. 1‑9, 2018.']],
    vancouver: [['(1)', '(1)', '(2)', '(1,2)'],
      ['1.\tDupont J. La relecture des mémoires. Lyon: Éditions du Lac; 2020.', '2.\tMartin P, Roux L. Écrire à deux. Revue des méthodes. 2018;3:1‑9.']],
  };
  for (const s of B.STYLES) {
    const r = await make(list.map((x, i) => ({ csl: x, note: s.notes ? i + 1 : 0 })), s.id);
    assert.deepEqual(r.texts.map(show), expect[s.id][0], s.id);
    assert.deepEqual(r.entries.map(e => show(e.runs)), expect[s.id][1], `${s.id} : bibliographie`);
    assert.equal(r.missing, 0);
  }
  // Deux ouvrages du même auteur, la même année ; un titre qui a son propre italique, un & et des guillemets
  const twice = await make([csl('A'), csl('C')], 'apa-fr');
  assert.deepEqual(twice.texts.map(plain), ['(Dupont, 2020a)', '(Dupont, 2020b)']);
  assert.equal(show(twice.entries[1].runs), 'Dupont, J. (2020b). *Lire *Phèdre* & « après »*. PUF.', 'l\'italique d\'un titre s\'inverse dans un titre en italique');
  assert.deepEqual((await make([csl('A')], 'apa-fr')).texts.map(plain), ['(Dupont, 2020)'], 'seul, il perd sa lettre');
}

/* ---------- le style que demande un fichier Word ---------- */
{
  const at = (style, noteType = 0, locale = 'fr-FR') => ({ style: style && `http://www.zotero.org/styles/${style}`, locale, noteType });
  const id = s => s && s.id;
  // Repris d'office : l'un des cinq, à l'adresse exacte, et en français
  for (const s of B.STYLES) assert.deepEqual([id(B.styleAsked(at(s.file))), id(B.styleAsked(at(s.file, 0, 'en-US')))], [s.id, null], s.id);
  // Proposé seulement : celui des cinq qui lui ressemble ; rien en cas de doute
  for (const [word, expected] of [
    [at('apa'), 'apa-fr'], [at('apa-6th-edition', 0, 'en-US'), 'apa-fr'], [at('universite-de-montreal-apa'), 'apa-fr'], [at('iso690-author-date-en'), 'iso690'], [at('ieee-with-url'), 'ieee'], [at('elsevier-vancouver'), 'vancouver'],
    [at('iso690-note-cs', 1), 'notes'], [at('chicago-fullnote-bibliography', 1), 'notes'], [at('universite-de-lausanne-histoire', 2), 'notes'], [at('iso690-full-note-fr'), 'notes'],
    [at('iso690-numeric-fr'), null], [at('apa-numeric-superscript'), null], [at('vancouver-author-date'), null], [at('modern-language-association'), null], [at('capacity'), null], [at(''), null], [{}, null], [null, null], [undefined, null],
  ]) assert.equal(id(B.styleLike(word)), expected, JSON.stringify(word));
}

/* ---------- le dépôt et la cote d'une archive ---------- */
{
  const REG = { type: 'manuscript', title: 'Registre des délibérations', archive: 'Archives départementales', archive_location: '3 E 412', issued: { 'date-parts': [[1742]] } };
  assert.equal(B.heldAt(REG), 'Archives départementales, 3 E 412');
  assert.equal(B.heldAt({ type: 'personal_communication', 'call-number': 'AB XIX 1234' }), 'AB XIX 1234');
  for (const d of [{ ...REG, type: 'book' }, { type: 'article-journal', archive: 'JSTOR' }, { type: 'manuscript', title: 'Sans cote' }, null]) assert.equal(B.heldAt(d), '');
  // Ce que dit la fenêtre « Citer » est vrai : le style des notes ne les écrit pas. S'il change, elle n'a plus à le dire
  const { texts } = await make([csl(src('D', {}, REG))], 'notes');
  assert.equal(plain(texts[0]), 'Registre des délibérations, 1742.');
}

/* ---------- les citations d'un livre, dans l'ordre ---------- */
const refs = [csl('A'), csl('B'), csl(page('A', '7')), csl(page('A', '8')), csl('B')];
{
  const one = doc(h('Contexte'), p(t('Un fait '), cite(refs[0], '(Dupont, '), cite(refs[0], 'titre', m('em')), cite(refs[0], ')'), t('.'), note(t('Une note sans citation.'))),
    { type: 'table', content: [{ type: 'table_row', content: [{ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [p(t('Case'), note(t('Voir '), cite(refs[1])))] }] }] });
  const two = doc(p(t('Autre'), note(cite(refs[2])), t(', puis'), note(cite(refs[3])), t('.')),
    { type: 'figure', attrs: { id: 'abcdefgh12345678', w: 60, align: null, nw: 800, nh: 400, alt: '' }, content: [t('D\'après '), cite(refs[4])] });
  const flat = [one, two].flatMap(d => B.citesOf(d).cites);
  assert.deepEqual(flat, refs.map(r => ({ csl: r, note: 0 })), 'une citation en trois morceaux n\'en fait qu\'une ; hors d\'un style à notes, les notes ne comptent pas');
  for (const d of [one, two]) for (const n of [false, true]) assert.deepEqual(B.citesOf(S.toNode(d), n), B.citesOf(d, n), 'le même compte sur un texte ouvert');
  // Un style à notes : chacune a la sienne, celle où elle est déjà ou celle qu'elle aura ; pas dans la légende d'une image
  const notesOf = d => (({ cites, notes }) => [cites.map(c => c.note), notes])(B.citesOf(d, true));
  assert.deepEqual([notesOf(one), notesOf(two)], [[[1, 3], 3], [[1, 2, 0], 2]]);
  const side = doc(p(t('Vu '), cite(refs[0]), t(' '), cite(refs[1]), t(' puis '), cite(refs[2]), t('.')), p(cite(refs[3])));
  assert.deepEqual(notesOf(side), [[1, 1, 2, 3], 3]);
  assert.deepEqual(notesOf(P.cleanDoc(K.citesToMarks(K.placeCites(new Transform(S.toNode(side)), true).doc.toJSON()))), notesOf(side), 'le même compte avant et après leur passage en note');
  const inBook = docs => B.bookCites(docs.map((d, i) => ({ id: 'xy'[i], ...B.citesOf(d, true) })));
  assert.deepEqual(inBook([one, two]).map(c => [c.ch, c.note]), [['x', 1], ['x', 3], ['y', 4], ['y', 5], ['y', 0]]);
  // « Ibid. » d'un chapitre à l'autre, et jamais par-dessus une note qui parle d'autre chose
  const ending = doc(p(t('Fin'), note(cite(refs[0])), t('.')));
  const starting = doc(p(t('Début'), note(cite(refs[2])), t('.')));
  const between = doc(p(t('Milieu'), note(t('Rien à voir.')), t('.')));
  const read = async (...docs) => (await make(inBook(docs), 'notes')).texts.map(plain);
  assert.equal((await read(ending, starting))[1], 'Ibid., p. 7.');
  assert.match((await read(ending, between, starting))[1], /^J\. Dupont, La relecture des mémoires, op\. cit\.,/);
  assert.deepEqual((await make([ending, starting, one].flatMap(d => B.citesOf(d).cites), 'ieee')).texts.map(plain), ['[1]', '[1, p. 7]', '[1]', '[2]'], 'les numéros se suivent');
}

/* ---------- ce qui pourrait arrêter le moteur ---------- */
{
  // Le même numéro sur deux citations, une référence illisible : les autres ne s'en aperçoivent pas
  const same = csl('A');
  const r = await make([same, same, 'illisible', csl('B')], 'ieee');
  assert.deepEqual([...r.texts].map(x => plain(x || [])), ['[1]', '[1]', '', '[2]']);
  // Une source sans fiche garde son texte et son rang ; elle n'est pas dans la bibliographie, et on sait combien manquent
  const blank = csl({ id: 9, uris: [uri('Z')] });
  const lacks = await make([csl('A'), blank, csl('B')], 'ieee');
  assert.deepEqual([...lacks.texts].map(x => x && plain(x)), ['[1]', null, '[3]']);
  assert.deepEqual([lacks.missing, lacks.entries.length], [1, 2]);
  // La même source sans adresse, ou sous l'une de ses deux adresses, ne fait qu'une entrée
  const nude = { id: 4, itemData: { id: 4, ...BOOKS.B } };
  assert.equal((await make([csl(nude), csl({ ...nude, id: 5, itemData: { ...nude.itemData, id: 5 } })], 'apa-fr')).entries.length, 1);
  assert.equal((await make([csl({ ...src('A'), uris: [uri('A'), uri('OLD')] }), csl({ ...src('A'), uris: [uri('OLD')] })], 'apa-fr')).entries.length, 1);
  // Des fiches abîmées, comme il en arrive de vieux documents
  const odd = [{}, { title: 'T' }, { type: 'machin', title: 'T' }, { type: 'book', title: 1984 }, { type: 'book', title: null }, { type: 'book', title: { a: 1 } }, { type: 'book', title: ['a'] }, { type: 'book', title: 'T', author: 'Dupont' },
    { type: 'book', title: 'T', author: [null, {}, { family: 12 }, { family: 'D', given: null }, { literal: 'OCDE' }] }, { type: 'book', title: 'T', issued: null }, { type: 'book', title: 'T', issued: '2020' }, { type: 'book', title: 'T', issued: { 'date-parts': [[null]] } },
    { type: 'book', title: 'T', issued: {}, accessed: { 'date-parts': [] } }, { type: 'article-journal', title: '<b>x</b> <script>alert(1)</script> & <', page: 12, volume: 3 }];
  for (const s of B.STYLES) {
    const w = await make([csl('A'), ...odd.map((o, i) => csl({ id: i, uris: [`urn:${i}`], itemData: { id: i, ...o } })), csl('B')], s.id);
    assert.equal(plain(w.texts[0]).length > 0 && w.texts.length, odd.length + 2, s.id);
    assert.equal(w.missing, 0, s.id);
  }
  assert.equal(plain((await make([csl({ id: 1, itemData: { type: 'book', title: 'T', issued: '2020' } })], 'apa-fr')).texts[0]), '(T, 2020)');
  // Une fiche que rien ne rattrape : elle seule garde son texte
  const hopeless = await make([csl('A'), csl({ id: 1, uris: ['urn:x'], itemData: { type: 'book', title: 'T', author: [{ family: { a: 1 } }] } }), csl('B')], 'ieee');
  assert.deepEqual(hopeless.texts.map(x => x && plain(x)), ['[1]', null, '[3]']);
  assert.equal(hopeless.missing, 1);
  // Ce que rend le moteur devient du texte, jamais du code dans la page
  assert.deepEqual(B.runsOf('  <div class="csl-entry"><i>A <span style="font-style:normal;">B</span></i> &#60;b&#62; &amp; <sup>e</sup><b><i>z</i></b><span class="nocase">!</span></div>\n'),
    [t('A ', m('em')), t('B <b> & '), t('e', m('sup')), t('z', m('strong'), m('em')), t('!')]);
  assert.deepEqual(B.runsOf(''), []);
  assert.deepEqual(B.runsOf('</i>x<br>'), [t('x')]);
}

/* ---------- une fiche corrigée dans Zotero ---------- */
{
  const older = csl(page('A', '45'));
  const live = { id: 'u1-A', ...BOOKS.A, title: 'La relecture, revue et corrigée' };
  const fresh = uris => (uris.includes(uri('A')) ? live : null);
  const job = B.jobOf([{ csl: older, note: 0 }, { csl: csl('B'), note: 0 }], fresh);
  assert.equal(job.items.r1.title, live.title, 'c\'est elle qui sert');
  assert.deepEqual([...job.now.keys()], [0], 'seule la citation concernée reprend sa fiche');
  const [was, now] = [older, job.now.get(0)].map(x => JSON.parse(x));
  assert.deepEqual(now, { ...was, citationItems: [{ ...was.citationItems[0], itemData: live }] }, 'le reste de la référence ne bouge pas');
  assert.equal(B.jobOf([{ csl: job.now.get(0), note: 0 }], fresh).now.size, 0, 'une fois à jour, plus rien à reprendre');
  // Remise en place : la fiche et le texte, sans toucher au reste ; une citation figée ne reprend que sa fiche
  const fixed = JSON.stringify({ ...was, citationID: 'figee', properties: { custom: 'ma façon' } });
  const root = S.toNode(doc(p(t('Vu '), cite(older, '(vieux)'), t(' et '), cite(fixed, 'ma façon'))));
  const refresh = new Map([[was.citationID, job.now.get(0)], ['figee', JSON.stringify({ ...JSON.parse(fixed), citationItems: now.citationItems })]]);
  const tr = K.reciteOn(new Transform(root), new Map([[was.citationID, [t('(neuf)')]], ['figee', [t('non')]]]), refresh);
  assert.equal(tr.doc.textContent, 'Vu (neuf) et ma façon');
  assert.deepEqual(B.citesOf(tr.doc).cites.map(c => JSON.parse(c.csl).citationItems[0].itemData.title), [live.title, live.title]);
  assert.equal(K.reciteOn(new Transform(tr.doc), new Map([[was.citationID, [t('(neuf)')]]]), refresh).docChanged, false, 'deux fois de suite : rien à changer');
}

/* ---------- dans le texte ou en note ---------- */
{
  const place = (json, notes) => { const tr = K.placeCites(new Transform(S.toNode(json)), notes); tr.doc.check(); return P.cleanDoc(K.citesToMarks(tr.doc.toJSON())); };
  const [a, b] = [csl('A'), csl('B')];
  const inText = doc(h('Contexte'),
    p(t('Un fait '), cite(a, '(Dupont, 2020)'), t('. La suite, et un autre '), cite(b, '(Martin, 2018)'), t(', puis la fin.')),
    p(cite(a, '(Dupont, 2020)'), t(' ouvre ce paragraphe.')),
    { type: 'blockquote', content: [p(t('Un passage repris '), cite(b, '(Martin, 2018)'))] });
  const inNotes = place(inText, true);
  const calls = n => (n.type === 'footnote' ? `{${(n.content || []).map(calls).join('')}}` : n.text || (n.content || []).map(calls).join(''));
  assert.deepEqual(inNotes.content.map(calls), ['Contexte', 'Un fait{(Dupont, 2020)}. La suite, et un autre{(Martin, 2018)}, puis la fin.', '{(Dupont, 2020)} ouvre ce paragraphe.', 'Un passage repris{(Martin, 2018)}'],
    'l\'appel est collé au mot, avant le point');
  assert.deepEqual(place(inNotes, false), inText, 'au retour, chaque espace est à sa place');
  assert.deepEqual(place(inNotes, true), inNotes, 'déjà en note : rien ne bouge');
  assert.deepEqual(place(inText, false), inText);
  // Une espace insécable ou deux espaces avant : l'appel est collé quand même
  assert.equal(calls(place(doc(p(t('Un fait\u00A0 '), cite(a, '(x)'), t('.'))), true)), 'Un fait{(x)}.');
  // Des citations qui se suivent partagent leur note, et en reviennent ensemble
  const pair = doc(p(t('Vu '), cite(a, '(a)'), t(' '), cite(b, '(b)'), t(' partout.')));
  assert.equal(calls(place(pair, true)), 'Vu{(a) (b)} partout.');
  assert.deepEqual(place(place(pair, true), false), pair);
  // Une note où l'on a écrit reste une note, comme celle où l'on a voulu la citation ; une note sans citation aussi
  const kept = JSON.stringify({ ...JSON.parse(a), properties: { inNote: true } });
  const mine = doc(p(t('Vu'), note(t('Voir '), cite(a, '(a)'), t('.')), t(' et'), note(cite(kept, '(a)')), t(' et'), note(t('Rien.')), t('.')));
  assert.deepEqual(place(mine, false), mine);
  assert.equal(calls(place(doc(p(t('Vu'), note(cite(a, '(a)'), t(' ; '), cite(b, '(b)'), t('.')), t('.'))), false)), 'Vu (a) (b).', 'ce qui ne faisait que les séparer s\'en va');
  // Deux appels ne se collent pas l'un à l'autre ; les parenthèses et les mots d'à côté
  assert.equal(calls(place(doc(p(t('Vu'), note(t('Rien.')), t(' '), cite(a, '(a)'), t('.'))), true)), 'Vu{Rien.} {(a)}.');
  assert.equal(calls(place(doc(p(t('Vu ('), note(cite(a, '(a)')), t(') et'), note(cite(b, '(b)')), t('là.'))), false)), 'Vu ((a)) et (b) là.');
  // La légende d'une image n'a pas de notes : la citation y reste
  const pic = doc({ type: 'figure', attrs: { id: 'abcdefgh12345678', w: 60, align: null, nw: 800, nh: 400, alt: '' }, content: [t('D\'après '), cite(a, '(a)')] });
  assert.deepEqual(place(pic, true), pic);
  // La taille est celle de l'endroit, le reste de la mise en forme suit la citation
  const big = doc(p(t('Vu ', m('size', { z: 14 }), m('font', { name: 'Arial' })), cite(a, '(a)', m('size', { z: 14 }), m('font', { name: 'Arial' })), t('.')));
  const small = place(big, true);
  assert.deepEqual(small.content[0].content[1].content[0].marks.map(x => x.type), ['font', 'cite']);
  assert.deepEqual(place(small, false), big);
  // Changer de place n'est pas écrire : ce sont les mêmes phrases, même avant une virgule, dans une phrase très longue ou sans espace après elle
  assert.deepEqual(P.printsOf(inNotes), P.printsOf(inText));
  const words = Array.from({ length: 80 }, (_, i) => 'abcdefghij'[i % 10].repeat(1 + (i % 7))).join(' ');
  for (const [before, after] of [['Selon Dupont et al. ', ', les ponts tiennent. Fin.'], [`${words} mot `, `, ${words}. Fin.`], ['Un fait ', 'montre que. Fin.'], ['« Un fait » ', ' ; la suite. Fin.'], ['Fin. ', ' Début.'], ['Fin. ', '. Début.'], ['Un fait (voir ', ') et la suite.']]) {
    const inline = doc(p(t(before), cite(a, '(2020)'), t(after)));
    const noted = place(inline, true);
    assert.equal(noted.content[0].content[1].type, 'footnote');
    assert.deepEqual(P.printsOf(noted), P.printsOf(inline), before + after);
  }
}

/* ---------- la bibliographie d'un export ---------- */
{
  const { entries } = await make([csl('B'), csl('A')], 'apa-fr');
  const put = (chapters, more) => B.withBibliography(chapters, entries, more);
  const said = r => r.chapters.map(c => [c.title, ...c.doc.content.map(n => `${n.attrs && n.attrs.bib ? '§' : ''}${(n.content || []).map(x => x.text || '').join('').slice(0, 24)}`)]);
  const D = '§Dupont, J. (2020). La re';
  const M = '§Martin, P. et Roux, L. (';
  const text = title => ({ title, doc: doc(p(t('Du texte.'))) });
  const before = JSON.stringify([text('Un'), text('Annexe A : questionnaire')]);
  const chapters = JSON.parse(before);
  assert.deepEqual(said(put(chapters)), [['Un', 'Du texte.'], ['Bibliographie', D, M], ['Annexe A : questionnaire', 'Du texte.']], 'avant les annexes');
  assert.equal(JSON.stringify(chapters), before, 'le livre donné ne change pas');
  assert.deepEqual(said(put([text('Un')])), [['Un', 'Du texte.'], ['Bibliographie', D, M]]);
  assert.deepEqual(put([text('Un')]).chapters[1].doc, P.cleanDoc(put([text('Un')]).chapters[1].doc), 'un texte comme les autres');
  // Le chapitre est déjà là, vide : il la reçoit, quel que soit le nom qu'on lui a donné
  const empty = title => ({ title, doc: doc(p()) });
  assert.deepEqual(said(put([text('Un'), empty('5. Références bibliographiques'), text('Annexes')])), [['Un', 'Du texte.'], ['5. Références bibliographiques', D, M], ['Annexes', 'Du texte.']]);
  for (const title of ['BIBLIOGRAPHIE', 'Chapitre 5 : Bibliographie', 'Bibliographie thématique', 'Bibliographie (provisoire)', 'Bibliographie / Sitographie', 'Ma bibliographie', 'Bibliography', 'Works cited', 'Liste des références',
    'Table des références', 'Ouvrages consultés', 'Ouvrages et articles cités', 'Sources et bibliographie', 'Webographie', 'Sitographie', 'Sources']) assert.deepEqual(said(put([text('Un'), empty(title)])), [['Un', 'Du texte.'], [title, D, M]], title);
  assert.equal(put([empty('Références théoriques'), empty('Sources d\'énergie')]).chapters.length, 3, 'ces titres-là sont des chapitres comme les autres');
  assert.deepEqual(said(put([empty('Bibliographie'), empty('Sitographie')])), [['Bibliographie', D, M], ['Sitographie', '']], 'la sitographie seulement s\'il n\'y a rien de mieux');
  // … et même s'il a déjà des sous-titres, une image ou un saut de page
  assert.deepEqual(said(put([{ title: 'Bibliographie', doc: doc(p(), h('Sources', 2), p(), h('Ouvrages', 2), p()) }])), [['Bibliographie', D, M, 'Sources', 'Ouvrages']]);
  const pic = { type: 'figure', attrs: { id: 'abcdefgh12345678', w: 60, align: null, nw: 800, nh: 400, alt: '' } };
  assert.deepEqual(put([{ title: 'Bibliographie', doc: doc({ type: 'page_break' }, pic, p()) }]).chapters[0].doc.content.map(n => n.type), ['page_break', 'figure', 'paragraph', 'paragraph']);
  // Commencé à la main : elle suit ce qui y est écrit, sans les sources qui y sont déjà, et on le dit
  const typed = (title, ...own) => [text('Un'), { title, doc: doc(...own) }];
  const after = put(typed('Bibliographie', h('Archives', 2), p(t('Archives du Morbihan, 3 E 412.')), h('Ouvrages', 2)));
  assert.deepEqual([said(after)[1], after.after], [['Bibliographie', 'Archives', 'Archives du Morbihan, 3 ', 'Ouvrages', D, M], 'Bibliographie']);
  const [mine, theirs] = [p(t('DUPONT (Jeanne), '), t('La relecture des mémoires', m('em')), t(', Lyon, 2020.')), p(t('Dupont, J. (1999). La relecture des mémoires.'))];
  assert.deepEqual(said(put(typed('Bibliographie', mine)))[1], ['Bibliographie', 'DUPONT (Jeanne), La rele', M]);
  assert.deepEqual(said(put(typed('Bibliographie', theirs)))[1], ['Bibliographie', 'Dupont, J. (1999). La re', D, M], 'une autre édition');
  assert.deepEqual(said(put(typed('Bibliographie', mine), { numbers: true }))[1], ['Bibliographie', 'DUPONT (Jeanne), La rele', D, M], 'des numéros : la liste est entière, le texte y renvoie');
  // Un chapitre de ce nom qui cite lui-même est une revue de la littérature, pas une liste
  const review = typed('I. Bibliographie', p(t('On sait '), cite(csl('A'), '(Dupont, 2020)'), t(' que.')));
  assert.deepEqual(said(put(review)).map(c => c[0]), ['Un', 'I. Bibliographie', 'Références bibliographiques']);
  // Un titre dans le texte : sous lui, avant ce qui suit
  assert.deepEqual(said(put([{ title: 'Tout', doc: doc(p(t('Du texte.')), h('Bibliographie'), p(), h('Annexes'), p(t('Suite.'))) }])), [['Tout', 'Du texte.', 'Bibliographie', D, M, 'Annexes', 'Suite.']]);
  assert.deepEqual(said(put([{ title: 'Tout', doc: doc(h('Références'), h('Livres', 2), p(t('À la main.')), h('Annexes'), p(t('Suite.'))) }])), [['Tout', 'Références', 'Livres', 'À la main.', D, M, 'Annexes', 'Suite.']]);
  // Celle qui venait de Word est remplacée ; en plusieurs morceaux, d'un bloc
  const old = [{ title: 'Un', doc: doc(p(t('Du texte.')), bib(t('Ancienne, A.')), bib(t('Vieille, V.')), p(t('Après.')), bib(t('Encore, E.'))) }];
  assert.deepEqual(said(put(old)), [['Un', 'Du texte.', D, M, 'Après.']]);
  // Deux chapitres venus chacun de leur Word, chacun avec la sienne : une seule liste, au chapitre « Bibliographie » du plan, sinon à la dernière place ;
  // le titre et le saut de page qui n'avaient qu'elle sous eux s'en vont avec elle
  const word = (title, ...head) => ({ title, doc: doc(p(t('Du texte.')), ...head, p(), bib(t('Ancienne, A.')), bib(t('Vieille, V.')), p()) });
  const two = [word('Introduction', { type: 'page_break' }, h('Bibliographie')), word('Chapitre 1', h('Ouvrages cités dans ce chapitre'))];
  assert.deepEqual(said(put([...two, empty('Bibliographie'), text('Annexes')])), [['Introduction', 'Du texte.'], ['Chapitre 1', 'Du texte.'], ['Bibliographie', D, M], ['Annexes', 'Du texte.']]);
  assert.deepEqual(said(put(two)), [['Introduction', 'Du texte.'], ['Chapitre 1', 'Du texte.', 'Ouvrages cités dans ce c', '', D, M, '']]);
  assert.deepEqual(said(put([word('Introduction', p(t('Bibliographie'))), text('Bibliographie')])), [['Introduction', 'Du texte.'], ['Bibliographie', 'Du texte.', D, M]], 'un titre écrit sans style de titre');
  const more = { title: 'Introduction', doc: doc(p(t('Du texte.')), h('Bibliographie'), p(t('À lire aussi.')), bib(t('Ancienne, A.')), h('Merci')) };
  assert.deepEqual(said(put([more, empty('Bibliographie')]))[0], ['Introduction', 'Du texte.', 'Bibliographie', 'À lire aussi.', 'Merci'], 'il reste quelque chose sous ce titre : il reste aussi');
  assert.deepEqual(said(put([{ title: 'Liste', doc: doc(bib(t('Ancienne, A.'))) }, empty('Bibliographie')])), [['Liste', ''], ['Bibliographie', D, M]], 'jamais un texte sans aucun paragraphe');
  // Réglée à la main dans Word : un ouvrage ajouté sans être cité y reste, à sa place ; un ouvrage retiré n'y revient pas
  const bibl = JSON.stringify({ uncited: [[uri('N')]], omitted: [[uri('B')]], custom: [] });
  const adjusted = [{ title: 'Un', doc: doc(bib(t('Dupont, J. (2020). '), t('La relecture des mémoires', m('em')), t('.')), bib(t('Colette. (1910). Un livre non cité.'))) }];
  assert.deepEqual(said(put(adjusted, { bibl })), [['Un', '§Colette. (1910). Un livr', D]]);
  assert.deepEqual(said(put(adjusted, { bibl, numbers: true })), [['Un', D, '§Colette. (1910). Un livr']]);
  assert.deepEqual(B.withBibliography(adjusted, []), { chapters: adjusted, after: '' }, 'rien à mettre : celle de Word reste');
}

/* ---------- quand recalculer : une seule règle ---------- */
{
  const jobs = [];
  const fake = async job => { jobs.push(job); if (job.citations.length === 9) throw new Error('hors ligne'); return { cites: job.citations.map((c, i) => [c.citationID, `[${i + 1}]`]), entries: [] }; };
  let state = { style: B.styleOf('ieee'), rev: 0, list: [{ csl: refs[0], note: 0 }, { csl: refs[1], note: 0 }] };
  const applied = [];
  const check = B.createFollow({ read: async () => state, apply: async (a, r) => { applied.push(r.texts.map(plain).join('')); return true; }, run: fake });
  await check();
  assert.deepEqual([jobs.length, applied], [1, ['[1][2]']]);
  // Du texte tapé, la même liste : rien ne se calcule, mais une citation revenue avec « Annuler » reprendrait son texte
  state = { ...state, list: state.list.map(c => ({ ...c })) };
  await check();
  assert.deepEqual([jobs.length, applied.length], [1, 2]);
  // L'ordre, la place, le style, la bibliothèque : chacun suffit
  for (const next of [{ list: [...state.list].reverse() }, { list: [{ csl: refs[0], note: 1 }] }, { style: B.styleOf('apa-fr') }, { rev: 1 }]) { state = { ...state, ...next }; await check(); }
  assert.equal(jobs.length, 5);
  // Rien à mettre en forme : rien ne se charge
  const kept = state;
  state = null;
  assert.equal(await check(), false);
  assert.equal(jobs.length, 5);
  // Le moteur n'est pas là : on le sait, rien n'est remis en place, et la fois suivante réessaie
  state = { ...kept, list: Array(9).fill({ csl: refs[0], note: 0 }) };
  await assert.rejects(check(), /hors ligne/);
  assert.equal(applied.length, 6);
  // Plusieurs demandes à la fois n'en font qu'une ; une demande pendant un calcul attend son tour, et voit ce qui a changé depuis
  state = { ...kept, rev: 2 };
  const before = jobs.length;
  const first = Promise.all([check(), check(), check()]);
  await new Promise(r => setTimeout(r));
  state = { ...state, rev: 3 };
  await Promise.all([first, check(), check()]);
  assert.deepEqual([applied.length, jobs.length - before], [8, 2]);
}

/* ---------- citer, changer, retirer ---------- */
{
  const [a, b] = [csl('A'), csl('B')];
  const open = (json, find, all = '') => {               // le curseur avant ces signes, ou tous ces mots sélectionnés
    const state = EditorState.create({ doc: S.toNode(json) });
    let pos = -1;
    state.doc.descendants((n, x) => { if (pos < 0 && n.isText && n.text.includes(find)) pos = x + n.text.indexOf(find); });
    return state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos, pos + all.length)));
  };
  const seen = state => state.doc.content.content.map(function ink(n) { return n.type.name === 'citation' ? `<${n.textContent}>` : n.type.name === 'footnote' ? `{${n.content.content.map(ink).join('')}}` : n.isText ? n.text : n.content.content.map(ink).join(''); }).join('/');
  const typed = (state, text = '|') => seen(state.apply(state.tr.insertText(text)));       // où est le curseur : ce qu'on tape s'y met
  const put = (state, notes) => state.apply(K.insertCite(state, b, '(neuf)', notes));
  const say = text => doc(p(t(text)));
  // Dans le texte : les espaces qu'il faut, le curseur juste après
  for (const [text, at, inText, inNote] of [
    ['Un fait. Un autre.', '.', 'Un fait <(neuf)>|. Un autre.', 'Un fait{<(neuf)>}|. Un autre.'],
    ['Un fait .', ' .', 'Un fait <(neuf)>| .', 'Un fait{<(neuf)>}| .'],
    ['Un fait et la suite', ' et', 'Un fait <(neuf)>| et la suite', 'Un fait{<(neuf)>}| et la suite'],
    ['Un fait et la suite', 'et', 'Un fait <(neuf)>| et la suite', 'Un fait{<(neuf)>}| et la suite'],
    ['Un fait (voir )', ')', 'Un fait (voir <(neuf)>|)', 'Un fait (voir{<(neuf)>}|)'],
    ['« Un passage »', 'Un', '« <(neuf)>| Un passage »', '«{<(neuf)>}| Un passage »'],
    ['Tout au début', 'Tout', '<(neuf)>| Tout au début', '{<(neuf)>}| Tout au début'],
    ['Un fait. Un autre.', 'ait', 'Un fait <(neuf)>|. Un autre.', 'Un fait{<(neuf)>}|. Un autre.'],       // au milieu d'un mot : après lui
  ]) {
    assert.equal(typed(put(open(say(text), at), false)), inText);
    assert.equal(typed(put(open(say(text), at), true)), inNote);
  }
  // Des mots sélectionnés : elle se place après eux, et ils restent
  assert.equal(typed(put(open(say('Un fait notable.'), 'fait', 'fait notable'), false)), 'Un fait notable <(neuf)>|.');
  // Après une autre citation, une espace ; un style à notes les réunit dans la même note, sans toucher aux autres paragraphes
  const two = doc(p(t('Vu '), cite(a, '(a)'), t('.')), p(t('Plus loin '), cite(a, '(a)'), t('.')));
  assert.equal(seen(put(open(two, '.'), false)), 'Vu <(a)> <(neuf)>./Plus loin <(a)>.');
  assert.equal(seen(put(open(two, '.'), true)), 'Vu{<(a)> <(neuf)>}./Plus loin <(a)>.');
  // La police et la taille d'à côté, pas le lien ni l'italique
  const styled = put(open(doc(p(t('Un fait', m('size', { z: 14 }), m('em'), m('link', { href: 'https://exemple.fr' })))), 'Un', 'Un fait'), false);
  assert.deepEqual(P.cleanDoc(K.citesToMarks(styled.doc.toJSON())).content[0].content.map(x => [x.text, (x.marks || []).map(k => k.type)]), [['Un fait', ['link', 'size', 'em']], [' ', ['size']], ['(neuf)', ['size', 'cite']]]);
  // Dans la légende d'une image, pas de note ; une image sélectionnée : dans le paragraphe d'après
  const pic = doc({ type: 'figure', attrs: { id: 'abcdefgh12345678', w: 60, align: null, nw: 800, nh: 400, alt: '' }, content: [t('Légende')] }, p(t('Suite.')));
  assert.equal(seen(put(open(pic, 'L', 'Légende'), true)), 'Légende <(neuf)>/Suite.');
  const whole = EditorState.create({ doc: S.toNode(pic) });
  assert.equal(seen(put(whole.apply(whole.tr.setSelection(NodeSelection.create(whole.doc, 0))), false)), 'Légende/<(neuf)> Suite.');
  // Dans une note ouverte, le texte est celui de la note
  const inside = EditorState.create({ doc: S.N.footnote.create(null, S.schema.text('Voir')) });
  const noted = put(inside.apply(inside.tr.setSelection(TextSelection.create(inside.doc, 4))), true);
  assert.equal(noted.doc.textContent, 'Voir (neuf)');
  assert.deepEqual([K.citeAt(noted).pos, K.citeAt(inside)], [5, null], 'la seule citation d\'une note ouverte : c\'est d\'elle qu\'on parle');

  // La changer : même place, même mise en forme, encore sélectionnée
  const bold = open(doc(p(t('Vu '), cite(a, '(a)', m('strong')), t('.'))), 'Vu');
  assert.equal(K.citeAt(bold), null);
  const held = bold.apply(bold.tr.setSelection(NodeSelection.create(bold.doc, 4)));
  const other = held.apply(K.changeCite(held, K.citeAt(held), b, '(b)'));
  assert.deepEqual([seen(other), K.citeAt(other).node.attrs.csl, K.citeAt(other).node.marks[0].type.name], ['Vu <(b)>.', b, 'strong']);
  // La retirer : l'espace de trop part avec elle
  for (const [content, left] of [
    [[t('Un fait '), cite(a, '(a)'), t('.')], 'Un fait.'], [[t('Un fait '), cite(a, '(a)'), t(' et la suite')], 'Un fait et la suite'], [[t('Un fait '), cite(a, '(a)')], 'Un fait'],
    [[cite(a, '(a)'), t(' ouvre')], 'ouvre'], [[t('(voir '), cite(a, '(a)'), t(')')], '(voir)'], [[t('mot '), cite(a, '(a)'), t('suite')], 'mot suite'], [[t('Seul'), cite(a, '(a)'), t(' mot')], 'Seul mot'],
  ]) {
    const s = EditorState.create({ doc: S.toNode(doc(p(...content))) });
    let at = null;
    s.doc.descendants((node, pos) => { if (node.type === S.N.citation) at = { node, pos }; });
    assert.equal(seen(s.apply(K.removeCite(s, at))), left);
  }

  // Coller : un numéro neuf ; dans une note, elle y restera, dans le texte ce souhait ne vaut plus ; une note entière garde le sien
  const kept = JSON.stringify({ ...JSON.parse(a), properties: { inNote: true, unsorted: true } });
  const paste = (json, inNote) => { const out = []; K.renewCites(new Slice(S.toNode(doc(p(...json))).content, 0, 0), inNote).content.descendants(n => { if (n.type === S.N.citation) out.push(JSON.parse(n.attrs.csl)); }); return out; };
  assert.deepEqual([paste([cite(a)], true), paste([cite(kept)], false), paste([note(cite(kept))], false), paste([note(cite(a))], true)].map(([d]) => d.properties), [{ inNote: true }, { unsorted: true }, { inNote: true, unsorted: true }, {}]);
  assert.notEqual(paste([cite(a)], false)[0].citationID, JSON.parse(a).citationID);

  // Le texte d'une citation tant que le moteur n'a pas répondu
  const three = { ...BOOKS.B, author: [...BOOKS.B.author, { family: 'Collas', given: 'Zoé' }] };
  assert.deepEqual([[page('A', '45')], [src('B')], [src('A', { locator: '3', label: 'chapter' }), src('T', {}, three)], [src('S', {}, { title: 'Sans <i>auteur</i>' })], [src('W', {}, { author: [{ literal: 'OCDE' }], issued: { raw: 'mai 2019' } })], [{ id: 'x' }]].map(B.rough),
    ['(Dupont, 2020, p. 45)', '(Martin et Roux, 2018)', '(Dupont, 2020, chap. 3 ; Martin et al., 2018)', '(Sans auteur)', '(OCDE, 2019)', '(Sans titre)']);
}

// ── D'un style à l'autre, sur des textes tirés au hasard : pas un mot, pas une citation de perdus ──
{
  let seed = 7;
  const rnd = n => { seed = (seed * 1103515245 + 12345) % 2147483648; return Math.floor((seed / 2147483648) * n); };
  const pick = list => list[rnd(list.length)];
  const some = (n, make) => Array.from({ length: 1 + rnd(n) }, make);
  const word = () => t(pick(['un', 'pont ', '(voir ', '« ', ' fin.', 'et, ', '—', '1920', ' ', '  ']), ...pick([[], [], [m('em')], [m('size', { z: 14 })]]));
  const cited = inNote => { const d = JSON.parse(csl('A')); if (inNote) d.properties.inNote = true; return cite(JSON.stringify(d), `(${d.citationID})`, ...pick([[], [m('em')]])); };
  const inline = () => some(6, () => pick([word, word, () => cited(false), () => cited(false), () => note(...some(3, () => pick([word, () => cited(!rnd(3)), () => cited(false)])())), () => ({ type: 'hard_break' })])());
  const block = () => pick([() => p(...inline()), () => p(...inline()), () => ({ type: 'bullet_list', content: [{ type: 'list_item', content: [p(...inline())] }] }), () => ({ type: 'blockquote', content: [p(...inline())] }),
    () => ({ type: 'figure', attrs: { id: 'a1b2c3d4e5f6a7b8', w: 60, nw: 80, nh: 40 }, content: some(4, () => pick([word, () => cited(false)])()) })])();
  const words = node => { let s = ''; node.descendants(n => { if (n.type === S.N.citation) return false; if (n.isText) s += n.text; return true; }); return s.replace(/[\s;,.]/g, ''); };
  const typed = node => words(node).split('ZZ').length - 1;
  const sources = node => { const l = []; node.descendants(n => { if (n.type === S.N.citation) l.push(n.attrs.csl + n.textContent); return n.type !== S.N.citation; }); return l; };
  for (let i = 0; i < 400; i++) {
    const start = S.toNode(doc(...some(3, block)));
    let state = EditorState.create({ doc: start, plugins: [history()] });
    const apply = tr => { state = state.apply(tr); };
    const same = (what, zz) => { state.doc.check(); assert.deepEqual([words(state.doc).replaceAll('ZZ', ''), sources(state.doc), typed(state.doc)], [words(start), sources(start), zz], `texte ${i}, ${what} : ${start}`); };
    const turn = notes => apply(K.placeCites(state.tr, notes).setMeta('addToHistory', false));
    for (const [zz, notes] of [true, false, true, false].entries()) {
      turn(notes);
      same(notes ? 'en notes' : 'dans le texte', zz);
      assert.equal(K.placeCites(state.tr, notes).docChanged, false, `texte ${i} : une fois suffit`);
      const spots = [];
      state.doc.descendants((n, pos) => { if (n.isTextblock && n.type !== S.N.footnote) spots.push(pos + 1); return !n.isTextblock; });
      apply(state.tr.insertText('ZZ', pick(spots)));
      same('puis une frappe', zz + 1);
    }
    turn(true);
    while (undo(state, apply));
    same('tout annulé', 0);
    while (redo(state, apply));
    same('tout rétabli', 4);
  }
}
console.log('bib.js : cinq styles, notes ou texte, bibliographie, quand recalculer OK');
