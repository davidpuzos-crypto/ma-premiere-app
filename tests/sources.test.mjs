// Les sources d'un texte (sources.js) : ce qui suit le style, quand, et ce que l'on exporte. Le moteur et les styles sont les vrais ;
// l'éditeur est réduit à son état (les gestes à l'écran sont dans e2e.cjs). Lancé par core.test.mjs, ou seul : node tests/sources.test.mjs
import assert from 'node:assert/strict';
import * as P from '../paper.js';
import { citesToMarks } from '../cites.js';
import { toNode } from '../schema.js';
import { createSources } from '../sources.js';
import { EditorState, NodeSelection, TextSelection, closeHistory, history, redo, undo } from '../vendor/prosemirror/pm.js';
import { citeur } from './citeur.mjs';

const engine = citeur();
const t = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
const p = (...content) => ({ type: 'paragraph', attrs: { align: null }, content: content.map(c => (typeof c === 'string' ? t(c) : c)) });
const h = text => ({ type: 'heading', attrs: { level: 1, id: null, align: null }, content: [t(text)] });
const note = (...content) => ({ type: 'footnote', content: content.map(c => (typeof c === 'string' ? t(c) : c)) });
const doc = (...content) => P.cleanDoc({ type: 'doc', content });
const book = (key, family, year, title, more = {}) => ({ id: `u1-${key}`, uris: [`http://zotero.org/users/1/items/${key}`], itemData: { id: `u1-${key}`, type: 'book', title, author: [{ family, given: 'Jeanne' }], issued: { 'date-parts': [[year]] }, ...more } });
const PONTS = book('PONTS234', 'Dupont', 2020, 'Les ponts');
const CABLES = book('CABLES23', 'Martin', 2019, 'Les câbles');
const PILES = book('PILES234', 'Roux', 2021, 'Les piles');
let made = 0;
const csl = (items, properties = {}) => JSON.stringify({ citationID: `c${String(++made).padStart(7, '0')}`, properties, citationItems: [].concat(items) });
const cite = (items, text = '(ancien)', properties) => t(text, { type: 'cite', attrs: { csl: csl(items, properties) } });

/** Un texte en clair : <une citation>, {une note}. */
const line = n => (n.type === 'text' ? ((n.marks || []).some(m => m.type === 'cite') ? `<${n.text}>` : n.text) : n.type === 'footnote' ? `{${(n.content || []).map(line).join('')}}` : (n.content || []).map(line).join(''));
const lines = d => d.content.map(b => line(b).replace(/></g, '').replace(/[\u00A0\u202F]/g, ' '));

/** Des morceaux de texte (un aperçu), en clair. */
const said = runs => runs.map(x => x.text).join('').replace(/\u00A0/g, ' ');

/** Un livre sur un bureau : chapters, [[id, titre, texte]…] ; open, celui qui est ouvert. */
function desk(chapters, { open = chapters[0][0], cite = {}, zotero = null } = {}) {
  const texts = new Map(chapters.map(([id, , d]) => [id, d && { doc: d }]).filter(([, r]) => r));
  const d = { conf: { ...cite }, log: [], runs: 0, reads: 0, down: false, open, texts };
  d.view = { state: null, dispatch(tr) { d.view.state = d.view.state.apply(tr); }, focus() {} };
  d.show = id => { d.open = id; d.view.state = EditorState.create({ doc: toNode(texts.get(id).doc), plugins: [history()] }); };
  d.show(open);
  d.s = createSources({
    conf: () => d.conf, save: more => { d.conf = { ...d.conf, ...more }; },
    chapters: () => chapters.map(([id, title]) => ({ id, title })), all: async () => { d.reads++; return new Map(texts); }, ready: async () => {},
    here: () => (d.locked ? null : { id: d.open, doc: d.view.state.doc }), view: () => d.view,
    rewrite: async (id, build, save) => {
      const tr = id === d.open && build(d.view.state.tr);
      if (!tr || !tr.docChanged) return false;
      d.view.dispatch(tr.setMeta('addToHistory', false));
      d.log.push(save ? 'enregistré' : 'affiché');
      return true;
    },
    zotero: async linked => (linked && d.unlinked ? null : zotero), toast: text => { d.log.push(text); },
    run: async job => { d.runs++; if (d.down) throw new Error('le moteur n\'est pas là'); return engine(job); },
  });
  d.lines = () => lines(citesToMarks(d.view.state.doc.toJSON()));
  d.at = text => { let at = -1; d.view.state.doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text.includes(text)) at = pos + n.text.indexOf(text) + text.length; }); d.view.dispatch(d.view.state.tr.setSelection(TextSelection.create(d.view.state.doc, at))); };
  d.type = (text, where) => { if (where) d.at(where); d.view.dispatch(d.view.state.tr.insertText(text)); };
  d.pick = (i = 0) => { const all = []; d.view.state.doc.descendants((n, pos) => { if (n.type.name === 'citation') all.push(pos); }); d.view.dispatch(d.view.state.tr.setSelection(NodeSelection.create(d.view.state.doc, all[i]))); };
  d.took = () => { const { log } = d; d.log = []; return log; };
  return d;
}
const BOOK = () => [
  ['c1', 'Introduction', doc(p('Un début ', cite(PILES), '.'))],
  ['c2', 'Les ponts', doc(p('Un fait ', cite({ ...PONTS, locator: '45', label: 'page' }), ' puis un autre ', cite(CABLES), '.'), p('Une fin', note('Voir ', cite(PILES), ' aussi.'), '.'))],
  ['c3', 'Vide', null],
];

/* ---------- le texte ouvert suit le style, et tout ce qui bouge ---------- */
{
  const d = desk(BOOK(), { open: 'c2' });
  // Sans style choisi, les citations restent comme elles sont, et le moteur ne se charge pas
  assert.equal(await d.s.check(true), false);
  assert.deepEqual([d.runs, d.reads, d.lines()[0], d.log], [0, 0, 'Un fait <(ancien)> puis un autre <(ancien)>.', []]);

  // Des numéros : ils se suivent d'un chapitre à l'autre. Choisir un style l'enregistre dans le texte ouvert
  assert.equal(await d.s.setStyle('ieee'), true);
  assert.deepEqual(d.lines(), ['Un fait <[2, p. 45]> puis un autre <[3]>.', 'Une fin{Voir <[1]> aussi.}.']);
  assert.deepEqual([d.took(), d.conf.style, d.runs, d.reads], [['enregistré'], 'ieee', 1, 1]);
  // Un mot de plus : rien ne se recalcule, rien n'est relu
  d.type(' notable', 'Un fait');
  assert.equal(await d.s.check(), false);
  assert.deepEqual([d.runs, d.reads, d.took()], [1, 1, []]);

  // Citer : au curseur, une espace avant ; le texte provisoire laisse aussitôt sa place au bon
  d.at('Une fin');
  assert.equal(await d.s.insert([{ item: PONTS }, { item: { id: 'sans fiche' } }]), false, 'une source sans fiche ne se cite pas');
  assert.equal(await d.s.insert([{ item: PONTS, page: 'chap. 2' }, { item: CABLES, alone: true }]), true);
  assert.deepEqual([d.lines()[1], d.runs, d.took()], ['Une fin <[2, Chap. 2], [3]>{Voir <[1]> aussi.}.', 2, ['affiché']]);
  d.type(' bien');
  assert.equal(d.lines()[1], 'Une fin <[2, Chap. 2], [3]> bien{Voir <[1]> aussi.}.', 'on continue juste après elle');
  // La choisir, changer la page, changer la source, puis la retirer
  assert.equal(d.s.current(), null);
  d.pick(2);
  const now = d.s.current();
  assert.deepEqual([now.list.map(x => [x.who, x.title, x.page, x.alone]), now.fixed], [[['Dupont, Jeanne', 'Les ponts', 'chap. 2', false], ['Martin, Jeanne', 'Les câbles', '', true]], false]);
  const id = () => P.cslData(d.view.state.selection.node.attrs.csl).citationID;
  const was = id();
  assert.equal(await d.s.change([{ ...now.list[0], page: ' pp. 7-9 ' }]), true);
  assert.deepEqual([d.lines()[1], id()], ['Une fin <[2, p. 7‑9]> bien{Voir <[1]> aussi.}.', was]);
  assert.deepEqual(P.cslData(d.view.state.selection.node.attrs.csl).citationItems[0].locator, '7-9');
  await d.s.change([{ item: d.s.current().list[0].item, page: '' }]);
  assert.equal(d.lines()[1], 'Une fin <[2]> bien{Voir <[1]> aussi.}.');
  assert.equal(d.s.remove(), true);
  assert.equal(d.lines()[1], 'Une fin bien{Voir <[1]> aussi.}.');
  assert.equal(d.s.remove(), false, 'plus rien n\'est choisi');

  // Un autre chapitre cite moins, ou le plan change d'ordre : les numéros suivent à la vérification complète, pas avant
  await d.s.check();
  d.took();
  d.texts.set('c1', { doc: doc(p('Un début sans source.')) });
  assert.equal(await d.s.check(), false);
  assert.equal(await d.s.check(true), true);
  assert.deepEqual([d.lines(), d.took()], [['Un fait notable <[1, p. 45]> puis un autre <[2]>.', 'Une fin bien{Voir <[3]> aussi.}.'], ['affiché']]);
}

/* ---------- « Page » : ce que l'on y tape, ce que l'on y relit ---------- */
{
  const at = async (page, was = {}) => {
    const d = desk([['c1', 'Un', doc(p('Un fait ', cite({ ...PONTS, ...was }), '.'))]], { cite: { style: 'apa-fr' } });
    await d.s.check(true);
    d.pick();
    const [x] = d.s.current().list;
    if (page !== undefined) await d.s.change([{ ...x, page }]);
    const { locator, label } = P.cslData(d.view.state.selection.node.attrs.csl).citationItems[0];
    return { shown: x.page, line: /, 2020(?:, )?(.*)\)>/.exec(d.lines()[0])[1], label, locator };
  };
  // Un nombre sans rien devant est une page, même si la citation renvoyait à autre chose ; et le champ montrait à quoi
  for (const [label, shown, line] of [['chapter', 'chap. 3', 'chap. 3'], ['section', 'sect. 3', 'sect. 3'], ['paragraph', 'paragr. 3', 'paragr. 3'], ['folio', 'fol. 3', 'fo 3'], ['sub verbo', 's. v. 3', 's. v. 3'], ['canon', 'canon 3', undefined]]) {
    const was = { locator: '3', label };
    assert.equal((await at(undefined, was)).shown, shown);
    const kept = await at(shown, was);
    assert.deepEqual([kept.label, kept.locator], [label, '3'], 'laissé tel quel, rien ne change');
    if (line) assert.equal(kept.line, line);
    const page = await at('45', was);
    assert.deepEqual([page.line, page.label], ['p. 45', 'page'], label);
  }
  // Ce que l'on tape
  for (const [text, line, label] of [['45', 'p. 45', 'page'], [' pp. 45 - 47 ', 'p. 45‑47', 'page'], ['p45', 'p. 45', 'page'], ['xii', 'p. xii', 'page'], ['XII-XV', 'p. XII‑XV', 'page'], ['S45', 'p. S45', 'page'], ['45 sq.', 'p. 45 sq.', 'page'],
    ['chapitre 2', 'chap. 2', 'chapter'], ['Ch. 2', 'chap. 2', 'chapter'], ['chap. II, p. 45', 'chap. II, p. 45', 'chapter'], ['section 3', 'sect. 3', 'section'], ['vol. 2', 'vol. 2', 'volume'], ['figure 4', 'fig. 4', 'figure'], ['paragraphe 7', 'paragr. 7', 'paragraph'],
    ['§ 12', '§ 12', 'timestamp'], ['passim', 'passim', 'timestamp'], ['introduction', 'introduction', 'timestamp'], ['tome 2', 'tome 2', 'timestamp'], ['art. 1240', 'art. 1240', 'timestamp'], ['fol. 12 v°', 'fo 12 v°', 'timestamp'], ['page de garde', 'page de garde', 'timestamp'], ['pli 3', 'pli 3', 'timestamp'], ['l. 12', 'l. 12', 'timestamp'], ['v. 3-5', 'v. 3-5', 'timestamp'], ['ill. 4', 'ill. 4', 'timestamp'], ['12:45', '12:45', 'timestamp'], ['', '', undefined]]) {
    const is = await at(text);
    assert.deepEqual([is.line, is.label], [line, label], text);
    if (label === 'timestamp') assert.equal((await at(undefined, { locator: is.locator, label })).shown, text, 'relu tel que tapé');
  }
}

/* ---------- en notes, puis dans le texte ; « Annuler » ---------- */
{
  const d = desk(BOOK(), { open: 'c2', cite: { style: 'notes' } });
  assert.equal(await d.s.check(true), true);
  assert.deepEqual(d.lines(), ['Un fait{<J. Dupont, Les ponts, 2020, p. 45.>} puis un autre{<J. Martin, Les câbles, 2019.>}.', 'Une fin{Voir <J. Roux, Les piles, op. cit.> aussi.}.']);
  assert.deepEqual(d.took(), ['affiché'], 'ouvrir un texte n\'enregistre rien');
  // Coller une citation dans le texte : elle va en note d'elle-même
  d.type('X', 'Une fin');
  const [first] = d.view.state.doc.firstChild.content.content.filter(n => n.type.name === 'footnote');
  d.view.dispatch(d.view.state.tr.insert(d.view.state.selection.from, first.firstChild));
  await d.s.check();
  assert.match(d.lines()[1], /^Une finX\{<J\. Dupont, .*>\} \{Voir/);
  // « Annuler » l'enlève, même collée après une espace, et « Rétablir » la rend
  const w = desk([['c1', 'Seul', doc(p('Un mot  la fin.'))]], { cite: { style: 'notes' } });
  w.at('Un mot ');
  w.view.dispatch(closeHistory(w.view.state.tr.insert(w.view.state.selection.from, first.firstChild)));
  await w.s.check();
  const [pasted] = w.lines();
  assert.match(pasted, /^Un mot\{<J\. Dupont, .*>\} la fin\.$/);
  undo(w.view.state, w.view.dispatch);
  assert.equal(w.lines()[0], 'Un mot la fin.');
  redo(w.view.state, w.view.dispatch);
  await w.s.check();
  assert.equal(w.lines()[0], pasted);
  d.took();
  // Changer de style le dit seulement si quelque chose a changé de place
  await d.s.setStyle('apa-fr');
  assert.deepEqual(d.lines(), ['Un fait <(Dupont, 2020, p. 45)> puis un autre <(Martin, 2019)>.', 'Une finX <(Dupont, 2020, p. 45)> {Voir <(Roux, 2021)> aussi.}.']);
  assert.deepEqual(d.took(), ['enregistré', 'Citations remises dans le texte.']);
  await d.s.setStyle('iso690');
  assert.deepEqual(d.took(), ['enregistré']);
  await d.s.setStyle('notes');
  assert.deepEqual(d.took(), ['enregistré', 'Citations passées en notes de bas de page.']);
  // Une note que l'on remplit pendant qu'on écrit ne rentre pas dans le texte ; elle y rentre à l'ouverture suivante
  await d.s.setStyle('apa-fr');
  d.took();
  d.at('Un fait');
  d.view.dispatch(d.view.state.tr.insert(d.view.state.selection.from, d.view.state.schema.nodes.footnote.create(null, d.view.state.schema.nodes.citation.create({ csl: csl(CABLES) }, d.view.state.schema.text('(x)')))));
  await d.s.check();
  assert.match(d.lines()[0], /^Un fait\{<\(Martin, 2019\)>\} </);
  await d.s.check(true);
  assert.match(d.lines()[0], /^Un fait <\(Martin, 2019\)> </);

  // « Annuler » rend une citation effacée avec le texte d'avant : elle reprend le bon sans nouveau calcul
  const e = desk(BOOK(), { open: 'c2', cite: { style: 'ieee' } });
  await e.s.check(true);
  e.pick(0);
  e.view.dispatch(e.view.state.tr.deleteSelection());
  await e.s.check();
  assert.equal(e.lines()[0], 'Un fait  puis un autre <[2]>.');
  e.conf.style = 'apa-fr';
  await e.s.check(true);
  undo(e.view.state, e.view.dispatch);
  assert.equal(e.lines()[0], 'Un fait <[2, p. 45]> puis un autre <(Martin, 2019)>.');
  await e.s.check();
  const { runs } = e;
  assert.equal(e.lines()[0], 'Un fait <(Dupont, 2020, p. 45)> puis un autre <(Martin, 2019)>.');
  // Un texte abîmé sans que la liste ait bougé (un italique retiré) : réparé sans rien recalculer
  e.view.dispatch(e.view.state.tr.replaceWith(10, 12, e.view.state.schema.text('??')));
  await e.s.check();
  assert.deepEqual([e.lines()[0], e.runs], ['Un fait <(Dupont, 2020, p. 45)> puis un autre <(Martin, 2019)>.', runs]);
  // Aller et retour : l'espace revient, après un tiret ou un guillemet aussi, et là seulement où il y en avait une
  for (const before of ['mot ', 'mot — ', 'mot – ', 'mot - ', 'mot « ', '— ', 'mot (', 'mot [', 'mot/', 'mot-', 'mot, ']) {
    const r = desk([['c1', 'Seul', doc(p(before, cite(PONTS), '.'))]], { cite: { style: 'apa-fr' } });
    await r.s.check(true);
    const [was] = r.lines();
    await r.s.setStyle('notes');
    assert.equal(r.lines()[0], `${before.trimEnd()}{<J. Dupont, Les ponts, 2020.>}.`);
    await r.s.setStyle('apa-fr');
    assert.equal(r.lines()[0].replace(/\u00A0/g, ' '), was.replace(/\u00A0/g, ' '), before);
  }
}

/* ---------- le curseur est après le point : la parenthèse va avant lui ---------- */
{
  const quote = x => ({ type: 'blockquote', content: [p(x)] });
  for (const [text, at, expected, style = 'apa-fr'] of [
    ['Il classe.', 'classe.', 'Il classe <(Dupont, 2020)>.|'], ['Il classe. ', 'classe. ', 'Il classe <(Dupont, 2020)>. |'], ['Il classe. La suite', 'classe.', 'Il classe <(Dupont, 2020)>.| La suite'],
    ['Paru en 1979.', '1979.', 'Paru en 1979 <(Dupont, 2020)>.|'], ['« Il classe ».', '».', '« Il classe » <(Dupont, 2020)>.|'], ['Il classe.', 'classe.', 'Il classe <[1]>.|', 'ieee'],
    // Le point d'un mot abrégé, d'une initiale ou d'une suite lui reste
    ['Des ponts, etc.', 'etc.', 'Des ponts, etc. <(Dupont, 2020)>|'], ['Selon Dupont et al.', 'al.', 'Selon Dupont et al. <(Dupont, 2020)>|'], ['Vu par J. ', 'J. ', 'Vu par J. <(Dupont, 2020)>|'], ['Il classe...', '...', 'Il classe... <(Dupont, 2020)>|'],
    // Une citation longue a sa parenthèse après son point ; en note, la référence suit la phrase
    [quote('Il classe.'), 'classe.', 'Il classe. <(Dupont, 2020)>|'], ['Il classe.', 'classe.', 'Il classe.{<J. Dupont, Les ponts, 2020.>}|', 'notes'],
  ]) {
    const d = desk([['c1', 'Seul', doc(typeof text === 'string' ? p(text) : text)]], { cite: { style } });
    d.at(at);
    await d.s.insert([{ item: PONTS }]);
    d.type('|');
    assert.equal(d.lines()[0], expected);
  }
  // Une citation est déjà avant le point : la nouvelle la suit
  const d = desk([['c1', 'Seul', doc(p('Il classe ', cite(PONTS), '.'))]], { cite: { style: 'apa-fr' } });
  d.view.dispatch(d.view.state.tr.setSelection(TextSelection.atEnd(d.view.state.doc)));
  await d.s.insert([{ item: CABLES }]);
  assert.equal(d.lines()[0], 'Il classe <(Dupont, 2020)> <(Martin, 2019)>.');
}

/* ---------- sans moteur ---------- */
{
  const d = desk(BOOK(), { open: 'c2' });
  d.down = true;
  assert.equal(await d.s.setStyle('ieee'), false);
  assert.deepEqual([d.conf.style, d.took()], ['ieee', ['Pas de connexion. Vos citations prendront ce style quand le réseau revient.']]);
  // On ne redemande pas à chaque frappe ; citer marche quand même, avec un texte provisoire
  assert.equal(await d.s.check(), false);
  assert.equal(d.runs, 1);
  d.at('Une fin');
  assert.equal(await d.s.insert([{ item: PONTS, page: '12' }]), true);
  assert.equal(d.lines()[1], 'Une fin <(Dupont, 2020, p. 12)>{Voir <(ancien)> aussi.}.');
  assert.deepEqual(d.took(), ['Pas de connexion. Cette citation prendra votre style quand le réseau revient.']);
  d.view.dispatch(d.view.state.tr.setSelection(NodeSelection.create(d.view.state.doc, d.view.state.selection.from - d.view.state.selection.$from.nodeBefore.nodeSize)));
  assert.equal(await d.s.change([{ item: PONTS, page: '13' }]), true);
  assert.equal(await d.s.change([{ item: PONTS, page: '12' }]), true);
  assert.deepEqual(d.took(), [], 'dit une fois, pas à chaque citation');
  assert.deepEqual(await d.s.preview([{ item: PONTS }]), []);
  await assert.rejects(d.s.bibliography());
  await assert.rejects(d.s.check(true));
  d.down = false;
  assert.equal(await d.s.check(), false, 'pas avant une minute');
  assert.equal(await d.s.check(true), true, 'sauf si le réseau revient');
  assert.equal(d.lines()[1], 'Une fin <[2, p. 12]>{Voir <[1]> aussi.}.');
  // Un texte verrouillé, ou plus aucun : rien ne bouge
  d.locked = true;
  assert.deepEqual([await d.s.check(true), await d.s.insert([{ item: PONTS }]), d.s.current(), d.s.remove(), await d.s.change([{ item: PONTS }])], [false, false, null, false, false]);
}

/* ---------- l'aperçu : exactement ce qui sera dans le texte ---------- */
{
  const d = desk([['c1', 'Un', doc(p('Voir ', cite(PONTS), '.'))], ['c2', 'Deux', doc(p('Un fait ', cite(PONTS), ' puis ', cite(CABLES), ' et la suite.'), p('La fin.'))]], { open: 'c2', cite: { style: 'notes' } });
  await d.s.check(true);
  assert.deepEqual(d.lines(), ['Un fait{<Ibid.>} puis{<J. Martin, Les câbles, 2019.>} et la suite.', 'La fin.']);
  const before = JSON.stringify(d.view.state.doc.toJSON());
  // La même source à la suite, à la même page ou à une autre, puis plus loin ; une source jamais citée, avec son italique
  for (const [at, list, expected] of [
    ['et la suite', [{ item: CABLES }], 'Ibid.'], ['et la suite', [{ item: CABLES, page: '47' }], 'Ibid., p. 47.'], ['La fin', [{ item: PONTS, page: '3' }], 'J. Dupont, Les ponts, op. cit., p. 3.'], ['La fin', [{ item: PILES }], 'J. Roux, Les piles, 2021.'],
  ]) {
    d.at(at);
    const { state } = d.view;
    const runs = await d.s.preview(list);
    assert.equal(said(runs), expected);
    assert.equal(JSON.stringify(d.view.state.doc.toJSON()), before, 'l\'aperçu ne touche à rien');
    await d.s.insert(list);
    const note = [];
    d.view.state.doc.descendants(n => { if (n.type.name === 'citation') note.push(n.textContent.replace(/\u00A0/g, ' ')); });
    assert.ok(note.includes(expected), note.join(' | '));
    d.view.state = state;
  }
  assert.ok((await d.s.preview([{ item: PILES }])).some(x => x.text === 'Les piles' && x.marks.some(m => m.type === 'em')), 'avec son italique');
  // « Modifier » : à la place de la citation choisie
  d.pick(0);
  assert.equal(said(await d.s.preview([{ item: PONTS, page: '52' }], true)), 'Ibid., p. 52.');
  assert.equal(said(await d.s.preview([{ item: CABLES }], true)), 'J. Martin, Les câbles, 2019.');
  // Sans endroit où citer, avec un style à numéros : pas d'aperçu
  d.conf.style = 'ieee';
  assert.deepEqual(await d.s.preview([{ item: PILES }]), []);
  d.conf.style = 'notes';
  d.locked = true;
  assert.deepEqual(await d.s.preview([{ item: PILES }]), []);
}

/* ---------- la bibliothèque : une fiche corrigée dans Zotero l'est dans le texte ---------- */
{
  let version = 0;
  const records = new Map();
  const zotero = {
    open: async () => ({ username: 'x' }), connect: async () => { version = 7; return { username: 'x' }; }, refresh: async () => { version++; return { username: 'x' }; },
    fresh: uris => (version ? records.get(uris[0]) || null : null), rev: () => version, search: () => [], recent: () => [], forget: async () => {},
  };
  const d = desk(BOOK(), { open: 'c2', cite: { style: 'apa-fr' }, zotero });
  await d.s.check(true);
  d.took();
  records.set(PONTS.uris[0], { ...PONTS.itemData, author: [{ family: 'Dupond', given: 'Jean' }] });
  const lib = await d.s.library();
  assert.equal(await d.s.library(), lib);
  await lib.connect('…');
  await d.s.check();
  assert.equal(d.lines()[0], 'Un fait <(Dupond, 2020, p. 45)> puis un autre <(Martin, 2019)>.');
  assert.deepEqual(d.took(), ['enregistré'], 'et le texte le garde');
  await lib.refresh();
  await d.s.check();
  assert.deepEqual(d.took(), [], 'rien n\'a changé : rien à enregistrer');
  d.pick(0);
  assert.deepEqual([d.s.current().list[0].who, d.s.current().list[0].page], ['Dupond, Jean', '45'], 'la référence du texte aussi est corrigée');
  // Les sources déjà citées : celles du texte ouvert d'abord, la dernière en tête, chacune une fois, avec la fiche d'aujourd'hui
  d.at('Une fin');
  await d.s.insert([{ item: CABLES }]);
  assert.deepEqual((await d.s.cited()).map(x => `${x.who} ${x.year}`), ['Roux, Jeanne 2021', 'Martin, Jeanne 2019', 'Dupond, Jean 2020']);
  assert.deepEqual((await d.s.cited())[2].item, { id: PONTS.id, uris: PONTS.uris, itemData: { ...PONTS.itemData, author: [{ family: 'Dupond', given: 'Jean' }] } });
  assert.equal(said(await d.s.preview([{ item: PONTS, page: '3' }, { item: CABLES, alone: true }])), '(Dupond, 2020, p. 3; 2019)');
  const { list, missing } = await d.s.bibliography();
  assert.deepEqual([list.map(e => e.map(x => x.text).join('').slice(0, 14)), missing], [['Dupond, J. (20', 'Martin, J. (20', 'Roux, J. (2021'], 0]);
}

/* ---------- exporter ---------- */
{
  const chaps = [
    { title: 'Introduction', doc: BOOK()[0][2] }, { title: 'Les ponts', doc: BOOK()[1][2] }, { title: 'Bibliographie', doc: P.emptyDoc() }, { title: 'Annexe', doc: doc(p('Un tableau.')) },
  ];
  const before = JSON.stringify(chaps);
  const seen = r => r.chapters.map(c => [c.title, ...lines(c.doc)].join(' | '));
  // Sans style choisi : tout part tel quel, avec les réglages du fichier Word d'où vient le texte
  const word = { style: 'http://www.zotero.org/styles/apa', locale: 'fr-FR', noteType: 0, bibl: '' };
  const d = desk(BOOK(), { cite: { word } });
  assert.deepEqual(await d.s.forExport(chaps), { chapters: chaps, zotero: word, said: '' });
  assert.equal(d.runs, 0);

  // Un style : tout le livre, sans avoir rouvert un chapitre, et la bibliographie à sa place dans le plan
  d.conf.style = 'ieee';
  const r = await d.s.forExport(chaps);
  assert.deepEqual(seen(r), ['Introduction | Un début <[1]>.', 'Les ponts | Un fait <[2, p. 45]> puis un autre <[3]>. | Une fin{Voir <[1]> aussi.}.',
    'Bibliographie | [1]\tJ. Roux, Les piles. 2021. | [2]\tJ. Dupont, Les ponts. 2020. | [3]\tJ. Martin, Les câbles. 2019.', 'Annexe | Un tableau.']);
  assert.deepEqual([r.zotero, r.said, r.list, JSON.stringify(chaps), d.log], [{ style: 'http://www.zotero.org/styles/ieee', locale: 'fr-FR', noteType: 0, bibl: '' }, '', 'Bibliographie comprise.', before, []]);
  d.conf.style = 'notes';
  const n = await d.s.forExport(chaps);
  assert.deepEqual(seen(n).slice(0, 2), ['Introduction | Un début{<J. Roux, Les piles, 2021.>}.', 'Les ponts | Un fait{<J. Dupont, Les ponts, 2020, p. 45.>} puis un autre{<J. Martin, Les câbles, 2019.>}. | Une fin{Voir <J. Roux, Les piles, op. cit.> aussi.}.']);
  assert.deepEqual([n.zotero.noteType, JSON.stringify(chaps)], [1, before]);
  // Une citation avant une virgule, après un point : le chapitre, jamais rouvert, passe en notes comme les autres
  const shut = [chaps[0], { title: 'Les ponts', doc: doc(p('Selon Dupont et al. ', cite({ ...PONTS, 'suppress-author': true }, '(2020)'), ', les ponts tiennent.')) }];
  const u = await d.s.forExport(shut);
  assert.deepEqual([seen(u), u.said], [['Introduction | Un début{<J. Roux, Les piles, 2021.>}.', 'Les ponts | Selon Dupont et al.{<Les ponts, 2020.>}, les ponts tiennent.', 'Bibliographie | Dupont, J., Les ponts, 2020. | Roux, J., Les piles, 2021.'], '']);
  // Au moindre doute, un chapitre part tel quel, et lui seul : on dit lequel
  const odd = { type: 'doc', content: [p('Un mot.\u0002 Une fin ', cite(CABLES), '.')] };
  const o = await d.s.forExport([shut[1], { title: 'Les câbles', doc: odd }]);
  assert.deepEqual([o.chapters[1].doc, seen(o)[0], seen(o)[2], o.said], [odd, seen(u)[1], 'Bibliographie | Dupont, J., Les ponts, 2020. | Martin, J., Les câbles, 2019.', 'Les citations de « Les câbles » sont restées telles quelles : ouvrez ce texte, puis exportez de nouveau.']);

  // Ce qu'il y a à dire : quelque chose est déjà écrit sous « Bibliographie » ; une source n'a pas de fiche ; pas de moteur
  d.conf.style = 'apa-fr';
  const mine = chaps.map(c => (c.title === 'Bibliographie' ? { ...c, doc: doc(p('Ma liste à moi.'), p('DUPONT Jeanne, Les ponts, 2020.')) } : c));
  const k = await d.s.forExport(mine);
  assert.deepEqual([k.said, k.list, seen(k)[2]], ['', 'Vos sources y suivent ce que vous avez écrit sous « Bibliographie ».', 'Bibliographie | Ma liste à moi. | DUPONT Jeanne, Les ponts, 2020. | Martin, J. (2019). Les câbles. | Roux, J. (2021). Les piles.']);
  assert.equal(seen(k)[0], 'Introduction | Un début <(Roux, 2021)>.');
  const poor = [{ title: 'Un', doc: doc(p('Sans fiche ', cite({ id: 1, uris: ['http://zotero.org/users/1/items/PERDUE23'] }, '(Perdu, 1999)'), ', avec ', cite(PONTS), '.')) }];
  const lost = await d.s.forExport(poor);
  assert.deepEqual([lost.said, seen(lost)], ['Une source citée n\'a pas de fiche : elle manque à la bibliographie.', ['Un | Sans fiche <(Perdu, 1999)>, avec <(Dupont, 2020)>.', 'Bibliographie | Dupont, J. (2020). Les ponts.']]);
  d.down = true;
  const { warn } = console;
  console.warn = () => {};
  const off = await d.s.forExport(chaps);
  assert.deepEqual([off.chapters, off.said, off.zotero.style], [chaps, 'Ni les citations ni la bibliographie n\'ont été mises à jour : réessayez dans un instant.', 'http://www.zotero.org/styles/universite-de-montreal-apa']);
  console.warn = warn;
}

/* ---------- le style d'un fichier Word importé ---------- */
{
  const word = { style: 'http://www.zotero.org/styles/apa', locale: 'fr-FR' };
  const d = desk(BOOK(), { cite: { word } });
  d.s.adopt(word);
  assert.equal(d.conf.style, undefined, 'ce n\'est pas l\'un des nôtres : les citations gardent leur forme');
  assert.equal(d.s.wordStyle().id, 'apa-fr', 'mais il lui ressemble : à proposer');
  d.s.adopt({ style: 'http://www.zotero.org/styles/ieee', locale: 'fr-FR' });
  assert.deepEqual([d.conf.style, d.s.wordStyle()], ['ieee', null], 'un style choisi, plus rien à proposer');
  d.s.adopt({ style: 'http://www.zotero.org/styles/nlm-citation-sequence', locale: 'fr-FR' });
  assert.equal(d.conf.style, 'ieee', 'celui que l\'on a choisi reste');
  assert.equal(await d.s.setStyle('inconnu'), false);
  assert.equal(d.conf.style, 'ieee');
}

console.log('sources.js : le texte suit le style, citer, exporter tout le livre OK');
