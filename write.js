/* ============================================================
   ÉCRIRE — l'éditeur de texte du Journal
   Un texte par chapitre du plan, écrit ici. Chargé à la demande (premier passage sur l'onglet « Écrire »).

   Le moteur d'édition est ProseMirror (vendor/prosemirror). Tout ce qui se calcule sur le texte (mots, pages,
   export, import) est dans paper.js ; l'enregistrement et les versions dans texts.js. Ce fichier fait le lien
   avec l'écran : barre d'outils, notes de bas de page, repères de page, recherche, historique, fenêtres. Ce qui est
   propre aux tableaux (schéma, colonnes, commandes) est dans tables.js ; ce qui est collé passe par paste.js.

   Le suivi : quand la personne l'a choisi, les pages du plan et le journal du jour viennent de ce qui est
   écrit ici. Le repère est le texte tel qu'il était à la première ouverture du jour : ce qui s'y ajoute est
   « écrit », ce qui change « retravaillé », ce qui disparaît « coupé » (prints.js). Importer un fichier ou
   restaurer une version ne compte pas comme de l'écriture.
============================================================ */
import {
  EditorState, Plugin, TextSelection, NodeSelection, CellSelection, EditorView, Decoration, DecorationSet, Schema, StepMap,
  baseKeymap, toggleMark, setBlockType, wrapIn, lift, keymap, history, undo, redo, undoDepth, redoDepth,
  wrapInList, splitListItem, liftListItem, sinkListItem, inputRules, InputRule, wrappingInputRule,
  textblockTypeInputRule, undoInputRule, dropCursor, gapCursor, search, SearchQuery, findNext, findPrev,
  replaceNext, replaceAll, setSearchState, tableEditing, isInTable, mergeCells, splitCell, deleteTable,
} from './vendor/prosemirror/pm.js';
import * as P from './paper.js';
import * as T from './tables.js';
import { cleanPaste, fitCell } from './paste.js';
import { comparePrints } from './prints.js';
import { titleScore } from './core.js';

const NBSP = '\u00A0';
const IDLE_SAVE = 700;            // enregistrement sur l'appareil après la dernière frappe
const IDLE_TRACK = 12000;         // suivi et envoi au compte après une pause
const MAX_TRACK = 120000;         // … ou toutes les deux minutes d'écriture continue
const SNAP_EVERY = 10 * 60000;    // une version automatique toutes les dix minutes d'écriture
const SESSION_GAP = 5 * 60000;    // au-delà de cinq minutes sans frappe, le moment d'écriture est terminé
const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;
const MAC = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform || '');
const keyText = k => (MAC ? k.replace('Ctrl+Alt+', '⌥⌘').replace('Ctrl+', '⌘') : k);

/* ------------------------------------------------------------
   SCHÉMA — ce qu'un texte peut contenir (le même arbre que paper.js)
------------------------------------------------------------ */
const alignOf = dom => { const a = dom.style ? dom.style.textAlign : ''; return a === 'center' || a === 'right' ? a : null; };
const alignDom = a => (a ? { style: `text-align:${a}` } : {});

export const schema = new Schema({
  nodes: {
    doc: { content: '(block | table)+' },
    ...T.tableNodes,
    paragraph: {
      content: 'inline*', group: 'block', attrs: { align: { default: null } },
      parseDOM: [{ tag: 'p', getAttrs: dom => ({ align: alignOf(dom) }) }],
      toDOM: n => ['p', alignDom(n.attrs.align), 0],
    },
    heading: {
      content: 'inline*', group: 'block', defining: true,
      attrs: { level: { default: 1 }, id: { default: null }, align: { default: null } },
      // Les titres du texte : niveau 1 affiché en h2 (le h1 est le titre du chapitre)
      parseDOM: [
        { tag: 'h2[data-l], h3[data-l], h4[data-l]', priority: 60, getAttrs: dom => ({ level: Math.max(1, Math.min(3, Number(dom.dataset.l) || 1)), id: ID_RE.test(dom.dataset.sid || '') ? dom.dataset.sid : null, align: alignOf(dom) }) },
        { tag: 'h1', attrs: { level: 1 } }, { tag: 'h2', attrs: { level: 2 } }, { tag: 'h3', attrs: { level: 3 } },
        { tag: 'h4', attrs: { level: 3 } }, { tag: 'h5', attrs: { level: 3 } }, { tag: 'h6', attrs: { level: 3 } },
      ],
      toDOM: n => ['h' + (n.attrs.level + 1), { 'data-l': n.attrs.level, ...(n.attrs.id ? { 'data-sid': n.attrs.id } : {}), ...alignDom(n.attrs.align) }, 0],
    },
    blockquote: { content: 'paragraph+', group: 'block', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    bullet_list: { content: 'list_item+', group: 'block', parseDOM: [{ tag: 'ul' }], toDOM: () => ['ul', 0] },
    ordered_list: {
      content: 'list_item+', group: 'block', attrs: { order: { default: 1 } },
      parseDOM: [{ tag: 'ol', getAttrs: dom => ({ order: Math.max(1, Number(dom.getAttribute('start')) || 1) }) }],
      toDOM: n => (n.attrs.order === 1 ? ['ol', 0] : ['ol', { start: n.attrs.order }, 0]),
    },
    list_item: { content: 'paragraph block*', defining: true, parseDOM: [{ tag: 'li' }], toDOM: () => ['li', 0] },
    scene_break: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr', { class: 'wr-scene' }] },
    page_break: { group: 'block', parseDOM: [{ tag: 'div.wr-pb' }], toDOM: () => ['div', { class: 'wr-pb' }, ['span', 'Saut de page']] },
    text: { group: 'inline' },
    hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
    footnote: { group: 'inline', content: 'text*', inline: true, atom: true, parseDOM: [{ tag: 'span.wr-fn' }], toDOM: () => ['span', { class: 'wr-fn' }, 0] },
  },
  marks: {
    link: {
      attrs: { href: {} }, inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: dom => { const href = P.safeHref(dom.getAttribute('href')); return href ? { href } : false; } }],
      toDOM: m => ['a', { href: m.attrs.href, rel: 'noopener noreferrer nofollow', target: '_blank' }, 0],
    },
    strong: {
      parseDOM: [
        { tag: 'strong' },
        { tag: 'b', getAttrs: dom => dom.style.fontWeight !== 'normal' && null },       // Google Docs enveloppe tout dans un <b> « normal »
        { style: 'font-weight=400', clearMark: m => m.type.name === 'strong' },
        { style: 'font-weight', getAttrs: v => /^(bold(er)?|[5-9]\d{2,})$/.test(v) && null },
      ],
      toDOM: () => ['strong', 0],
    },
    em: { parseDOM: [{ tag: 'i' }, { tag: 'em' }, { style: 'font-style=italic' }, { style: 'font-style=normal', clearMark: m => m.type.name === 'em' }], toDOM: () => ['em', 0] },
    underline: { parseDOM: [{ tag: 'u' }, { style: 'text-decoration', getAttrs: v => /underline/.test(v) && null }], toDOM: () => ['u', 0] },
    strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }, { tag: 'strike' }, { style: 'text-decoration', getAttrs: v => /line-through/.test(v) && null }], toDOM: () => ['s', 0] },
    sup: { excludes: 'sub', parseDOM: [{ tag: 'sup' }, { style: 'vertical-align=super' }], toDOM: () => ['sup', 0] },
    sub: { excludes: 'sup', parseDOM: [{ tag: 'sub' }, { style: 'vertical-align=sub' }], toDOM: () => ['sub', 0] },
    highlight: { parseDOM: [{ tag: 'mark' }], toDOM: () => ['mark', 0] },
  },
});
const N = schema.nodes;
const M = schema.marks;

/** Un texte enregistré → un document de l'éditeur (jamais d'erreur : au pire, une page blanche). */
function toNode(json) {
  try { return schema.nodeFromJSON(P.cleanDoc(json)); } catch (e) { console.warn('Écrire : texte illisible', e); return schema.nodeFromJSON(P.emptyDoc()); }
}

/* ------------------------------------------------------------
   COMMANDES
------------------------------------------------------------ */
const markActive = (state, type) => {
  const { $from, empty, ranges } = state.selection;
  return empty ? !!type.isInSet(state.storedMarks || $from.marks()) : ranges.some(r => state.doc.rangeHasMark(r.$from.pos, r.$to.pos, type));
};
const ancestor = ($pos, type) => { for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type === type) return d; return 0; };

/** Le style du bloc où se trouve le curseur : 'p' | 'h1' | 'h2' | 'h3' | 'quote'. */
function blockStyle(state) {
  const { $from } = state.selection;
  if ($from.parent.type === N.heading) return 'h' + $from.parent.attrs.level;
  return ancestor($from, N.blockquote) ? 'quote' : 'p';
}

function setStyle(style) {
  return (state, dispatch, view) => {
    const run = cmd => cmd(view.state, view.dispatch);
    if (!dispatch) return true;
    // Sortir d'une citation avant de changer de style
    for (let i = 0; i < 4 && ancestor(view.state.selection.$from, N.blockquote); i++) if (!run(lift)) break;
    if (style === 'quote') { run(setBlockType(N.paragraph)); run(wrapIn(N.blockquote)); }
    else if (style === 'p') run(setBlockType(N.paragraph));
    else run(setBlockType(N.heading, { level: Number(style[1]), id: null }));
    return true;
  };
}

function toggleList(type) {
  return (state, dispatch) => {
    const { $from } = state.selection;
    const d = Math.max(ancestor($from, N.bullet_list), ancestor($from, N.ordered_list));
    if (d && $from.node(d).type === type) return liftListItem(N.list_item)(state, dispatch);
    if (d) { if (dispatch) dispatch(state.tr.setNodeMarkup($from.before(d), type, type === N.ordered_list ? { order: 1 } : null)); return true; }
    return wrapInList(type)(state, dispatch);
  };
}

/** Aligne les paragraphes et les titres touchés par la sélection (dans un tableau : ceux des cellules sélectionnées). */
function alignAll(tr, align) {
  for (const r of tr.selection.ranges) {
    tr.doc.nodesBetween(r.$from.pos, r.$to.pos, (node, pos) => {
      if ((node.type === N.paragraph || node.type === N.heading) && node.attrs.align !== align) tr.setNodeAttribute(pos, 'align', align);
    });
  }
  return tr;
}
const setAlign = align => (state, dispatch) => {
  const tr = alignAll(state.tr, align);
  if (dispatch && tr.docChanged) dispatch(tr);
  return true;
};

/** Le texte redevient ordinaire : ni gras, ni couleur, ni alignement. Les liens et les notes restent. */
function clearFormat(state, dispatch) {
  const tr = alignAll(state.tr, null);
  for (const r of state.selection.ranges) for (const m of Object.values(M)) if (m !== M.link) tr.removeMark(r.$from.pos, r.$to.pos, m);
  if (state.selection.empty) tr.setStoredMarks([]);        // rien de sélectionné : c'est la suite de la frappe qui redevient ordinaire
  if (dispatch) dispatch(tr);
  return true;
}

const insertLeaf = type => (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.depth !== 1) return false;                    // séparateurs et sauts de page : au niveau du texte seulement
  if (dispatch) {
    const empty = $from.parent.content.size === 0;
    let tr = state.tr;
    const at = empty ? $from.before() : $from.after();
    if (empty) tr = tr.replaceWith($from.before(), $from.after(), [type.create(), N.paragraph.create()]);
    else tr = tr.insert(at, [type.create(), N.paragraph.create()]);
    tr = tr.setSelection(TextSelection.create(tr.doc, at + 2));
    dispatch(tr.scrollIntoView());
  }
  return true;
};

const hardBreak = (state, dispatch) => {
  if (!state.selection.$from.parent.type.spec.content.includes('inline')) return false;
  if (dispatch) dispatch(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView());
  return true;
};

function insertFootnote(state, dispatch) {
  const { $to } = state.selection;
  if (!$to.parent.inlineContent || $to.parent.type === N.footnote) return false;
  if (dispatch) {
    const tr = state.tr.insert($to.pos, N.footnote.create());
    dispatch(tr.setSelection(NodeSelection.create(tr.doc, $to.pos)));
    enterNote();                    // tout de suite : on peut taper la note sans attendre
  }
  return true;
}

/** Le lien sous le curseur : { from, to, href } ou null. */
function linkAt(state) {
  const { $from, empty, from, to } = state.selection;
  if (state.selection instanceof CellSelection || state.selection instanceof NodeSelection) return null;
  if (!empty) { let href = ''; state.doc.nodesBetween(from, to, n => { const m = M.link.isInSet(n.marks); if (m && !href) href = m.attrs.href; }); return { from, to, href }; }
  const mark = M.link.isInSet($from.marks());
  if (!mark) return null;
  let a = $from.pos;
  let b = $from.pos;
  const start = $from.start();
  const parent = $from.parent;
  while (a > start && mark.isInSet(parent.nodeAt(a - 1 - start) ? parent.nodeAt(a - 1 - start).marks : [])) a--;
  while (b < $from.end() && parent.nodeAt(b - start) && mark.isInSet(parent.nodeAt(b - start).marks)) b++;
  return { from: a, to: b, href: mark.attrs.href };
}

/* ------------------------------------------------------------
   SAISIE — typographie française et raccourcis
------------------------------------------------------------ */
function typoRules(french, inlineOnly = false) {
  const blocks = inlineOnly ? [] : [
    textblockTypeInputRule(/^(#{1,3})\s$/, N.heading, m => ({ level: m[1].length })),
    wrappingInputRule(/^\s*>\s$/, N.blockquote),
    wrappingInputRule(/^\s*([-+*])\s$/, N.bullet_list),
    wrappingInputRule(/^(\d+)[.)]\s$/, N.ordered_list, m => ({ order: Number(m[1]) }), (m, node) => node.childCount + node.attrs.order === Number(m[1])),
    new InputRule(/^\*\*\*$/, (state, m, start) => {
      const $s = state.doc.resolve(start);
      if ($s.depth !== 1 || $s.parent.type !== N.paragraph) return null;
      const tr = state.tr.replaceWith($s.before(), $s.after(), [N.scene_break.create(), N.paragraph.create()]);
      return tr.setSelection(TextSelection.create(tr.doc, $s.before() + 2));
    }),
  ];
  const rules = blocks.concat([new InputRule(/\.\.\.$/, '…'), new InputRule(/--$/, '—')]);
  if (!french) return rules;
  const charBefore = (state, pos) => { const $p = state.doc.resolve(pos); return $p.parentOffset > 0 ? $p.parent.textBetween($p.parentOffset - 1, $p.parentOffset, null, '\ufffc') : ''; };
  return rules.concat([
    // Guillemets : « ouvrant » après un blanc ou en début de ligne, fermant sinon ; l'espace insécable vient avec
    new InputRule(/"$/, (state, m, start, end) => {
      const before = charBefore(state, start);
      if (!before || /[\s\u00A0([{—–-]/.test(before)) return state.tr.insertText('«' + NBSP, start, end);
      return state.tr.insertText(NBSP + '»', start, end);
    }),
    // L'espace devant ; : ! ? devient insécable (elle n'est pas ajoutée à votre place)
    new InputRule(/ ([;:!?»])$/, (state, m, start, end) => state.tr.insertText(NBSP + m[1], start, end)),
    new InputRule(/'$/, '’'),
  ]);
}

/* ------------------------------------------------------------
   LE CURSEUR À L'ÉCRAN — jamais sous la barre d'outils ni sous les compteurs
------------------------------------------------------------ */
/** Ce que les barres de l'éditeur couvrent en haut et en bas de l'écran, en pixels. */
function covered() {
  const all = window.innerHeight;
  const seen = window.visualViewport ? window.visualViewport.height : all;
  const box = id => { const el = document.getElementById(id); return el && el.getClientRects().length ? el.getBoundingClientRect() : null; };
  const [bar, table, status] = ['wrTop', 'wrTbar', 'wrStatus'].map(box);
  let bottom = all - seen > 120 || !status ? 0 : Math.max(0, all - status.top);       // le clavier du téléphone couvre déjà les compteurs
  // Mode concentration : la ligne qu'on écrit reste vers le milieu, la feuille monte sous elle
  if (document.body.classList.contains('wr-focus')) bottom = Math.max(bottom, seen * 0.45);
  return { top: Math.max(0, bar ? bar.bottom : 0, table ? table.bottom : 0), bottom };
}
const IN_SIGHT = {
  scrollThreshold: { left: 0, right: 0, get top() { return covered().top; }, get bottom() { return covered().bottom; } },
  scrollMargin: { left: 5, right: 5, get top() { return covered().top + 14; }, get bottom() { return covered().bottom + 34; } },
};

/* ------------------------------------------------------------
   NOTES DE BAS DE PAGE — un appel dans le texte, la note s'ouvre dessous
------------------------------------------------------------ */
let openNote = null;               // la note ouverte sous son appel

/** Le curseur entre dans la note ouverte. Tant qu'il n'y est pas, l'appel est sélectionné : une lettre tapée le remplacerait. */
function enterNote() {
  const inner = openNote && openNote.inner;
  if (!inner) return false;
  if (!inner.hasFocus()) inner.focus();
  return true;
}

class FootnoteView {
  constructor(node, view, getPos, french) {
    this.node = node; this.outer = view; this.getPos = getPos; this.inner = null; this.french = french;
    this.dom = document.createElement('span');
    this.dom.className = 'wr-fnref';
    this.dom.setAttribute('role', 'button');
    this.dom.setAttribute('aria-label', 'Note de bas de page');
    this.dom.title = 'Note de bas de page : ' + (node.textContent || 'vide');
  }
  selectNode() { this.dom.classList.add('ProseMirror-selectednode'); if (!this.inner) this.open(); }
  deselectNode() { this.dom.classList.remove('ProseMirror-selectednode'); if (this.inner) this.close(); }
  open() {
    const box = this.dom.appendChild(document.createElement('span'));
    box.className = 'wr-fnbox';
    const leave = () => {
      const pos = this.getPos() + this.node.nodeSize;
      this.outer.dispatch(this.outer.state.tr.setSelection(TextSelection.create(this.outer.state.doc, pos)));
      this.outer.focus();
      return true;
    };
    openNote = this;
    this.inner = new EditorView(box, {
      state: EditorState.create({
        doc: this.node,
        plugins: [inputRules({ rules: typoRules(this.french(), true) }), keymap({
          Backspace: undoInputRule,
          'Mod-z': () => undo(this.outer.state, this.outer.dispatch), 'Mod-y': () => redo(this.outer.state, this.outer.dispatch),
          'Shift-Mod-z': () => redo(this.outer.state, this.outer.dispatch),
          'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em), Enter: leave, Escape: leave,
        })],
      }),
      ...IN_SIGHT,
      attributes: { class: 'wr-fnedit', spellcheck: 'true', lang: 'fr', 'aria-label': 'Texte de la note' },
      dispatchTransaction: tr => this.dispatchInner(tr),
      handleDOMEvents: { mousedown: () => { if (this.outer.hasFocus()) this.inner.focus(); } },
    });
    // La note s'ouvre sous son appel, sans sortir de la feuille
    requestAnimationFrame(() => {
      if (!this.inner) return;
      const sheet = this.dom.closest('.wr-sheet');
      if (sheet) {
        const s = sheet.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        const over = b.right - (s.right - 12);
        if (over > 0) box.style.left = `${-Math.min(over, b.left - s.left - 12)}px`;
      }
      if (openNote === this) enterNote();
    });
  }
  close() { if (openNote === this) openNote = null; this.inner.destroy(); this.inner = null; const box = this.dom.querySelector('.wr-fnbox'); if (box) box.remove(); }
  dispatchInner(tr) {
    const { state, transactions } = this.inner.state.applyTransaction(tr);
    this.inner.updateState(state);
    if (tr.getMeta('fromOutside')) return;
    const outerTr = this.outer.state.tr;
    const offset = StepMap.offset(this.getPos() + 1);
    for (const t of transactions) for (const step of t.steps) outerTr.step(step.map(offset));
    if (outerTr.docChanged) this.outer.dispatch(outerTr);
  }
  update(node) {
    if (!node.sameMarkup(this.node)) return false;
    this.node = node;
    this.dom.title = 'Note de bas de page : ' + (node.textContent || 'vide');
    if (this.inner) {
      const state = this.inner.state;
      const start = node.content.findDiffStart(state.doc.content);
      if (start != null) {
        let { a: endA, b: endB } = node.content.findDiffEnd(state.doc.content);
        const overlap = start - Math.min(endA, endB);
        if (overlap > 0) { endA += overlap; endB += overlap; }
        this.inner.dispatch(state.tr.replace(start, endB, node.slice(start, endA)).setMeta('fromOutside', true));
      }
    }
    return true;
  }
  destroy() { if (this.inner) this.close(); }
  stopEvent(event) { return !!this.inner && this.inner.dom.contains(event.target); }
  ignoreMutation() { return true; }
}

/* ------------------------------------------------------------
   L'ÉCRAN
------------------------------------------------------------ */
const STYLES = [['p', 'Texte'], ['h1', 'Titre 1'], ['h2', 'Titre 2'], ['h3', 'Titre 3'], ['quote', 'Citation']];
const HEAD_PAGES = 'Pages de début';      // chapitre qui reçoit ce qui précède le premier titre d'un fichier importé
const KIND_LABEL = { auto: 'Automatique', open: 'À l\'ouverture', restore: 'Avant une restauration', import: 'Avant un import', other: 'Autre appareil', named: 'Version nommée' };

/**
 * host : ce que l'appli prête à l'éditeur.
 *   uid, dev, texts (texts.js), chapters(), bookTitle(), kind(), conf() (state.writer, modifiable), saveConf(),
 *   today() → 'AAAA-MM-JJ', day() → { done, goal } pages du jour, linked() → nom du document suivi ou '',
 *   pages(chId, parts, total) : les pages du plan viennent du texte ; keepPages(chId, keep) : ce qui était noté avant
 *   reste acquis et le texte s'y ajoute (ou non) ; credit(net, rework, cut) : journal du jour ; time(a, b) : un moment
 *   d'écriture ; addChapter(title, id?, en tête ?) → id ; renameChapter(id, title) ; online() ;
 *   ui { esc, fmt1, fmtInt, toast, openModal, closeModal, icon, downloadBlob }
 */
export function createWriter(host) {
  const { texts, ui } = host;
  const { esc, fmt1, fmtInt, toast, openModal, closeModal, icon } = ui;
  const $ = id => document.getElementById(id);
  const conf = () => host.conf();
  const layout = () => P.cleanLayout(conf().layout, host.kind());
  const lastKey = `jdb_write_ch_${host.uid}`;
  const rescueKey = ch => `jdb_wr_rescue_${host.uid}_${ch}`;      // les toutes dernières frappes d'un onglet qui se ferme
  const placeKey = `jdb_wr_place_${host.uid}`;                    // où l'on en était dans chaque chapitre

  let view = null;            // l'éditeur
  let cur = null;             // chapitre ouvert (objet du plan)
  let lastM = null;           // dernière mesure
  let dirty = false;          // texte modifié depuis le dernier enregistrement sur l'appareil
  let pending = false;        // suivi et envoi au compte à faire
  let saveT = 0;
  let trackT = 0;
  let paintT = 0;
  let countT = 0;
  let seenPages = 0;          // pages du chapitre au dernier passage du suivi (le compteur du jour avance en direct à partir de là)
  let paintedLk = '';         // la mise en page appliquée à l'écran
  let firstPending = 0;
  let lastSnap = 0;
  let span = null;            // moment d'écriture en cours : { a, b }
  let saveState = '';
  let shown = false;
  let findOpen = false;
  let busy = Promise.resolve();    // les écritures se suivent, jamais deux à la fois
  let wppCache = null;
  let openJson = null;        // le texte tel qu'il s'est ouvert (repère d'un chapitre encore jamais enregistré)
  let locked = '';            // pourquoi on ne peut pas écrire : '' | 'check' (le compte est interrogé) | 'tab' (ouvert ailleurs) | 'old' (texte du compte illisible ici)
  let synced = false;         // les textes du compte ont été rapprochés de ceux de l'appareil (une fois par séance)
  let ro = null;
  const ac = new AbortController();       // toutes les écoutes posées hors de l'éditeur : retirées d'un coup (destroy)
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: ac.signal });

  const queue = fn => { busy = busy.then(fn, fn).catch(e => console.warn('Écrire :', e)); return busy; };
  const chapterOf = id => host.chapters().find(c => c.id === id) || null;
  const subsOf = ch => (ch.subsections || []).map(s => ({ id: s.id, title: s.title, target: s.targetPages }));
  const tracking = () => conf().on === true;
  const owned = ch => tracking() && conf().own[ch.id] === true;
  const undecided = id => conf().own[id] !== true && conf().own[id] !== false;     // compter ce chapitre d'après son texte : pas encore décidé

  /* ---------- gabarit ---------- */
  function mount(root) {
    root.innerHTML = `
<div class="wr" id="wr">
  <div class="wr-top" id="wrTop">
    <button type="button" class="wr-chap" id="wrChap" onclick="writeDo('chapters')" aria-haspopup="dialog" title="Changer de chapitre">
      <span class="wr-chap-t" id="wrChapT"></span>${icon('chevron-down', 'ic-sm')}</button>
    <div class="wr-hist" id="wrHist"></div>
    <div class="wr-tools" id="wrTools" role="toolbar" aria-label="Mise en forme"></div>
    <div class="wr-side">
      <button type="button" class="wr-btn" onclick="writeDo('menu')" aria-haspopup="dialog" aria-label="Historique, import, export, mise en page" title="Historique, import, export, mise en page">${icon('more')}</button>
    </div>
  <div class="wr-find hidden" id="wrFind" role="search">
    <input type="search" id="wrFindQ" class="form-control" placeholder="Rechercher" aria-label="Rechercher dans le texte" autocomplete="off" />
    <input type="text" id="wrFindR" class="form-control" placeholder="Remplacer par" aria-label="Remplacer par" autocomplete="off" />
    <span class="wr-find-n" id="wrFindN" aria-live="polite"></span>
    <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('findPrev')" aria-label="Résultat précédent">↑</button>
    <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('findNext')" aria-label="Résultat suivant">↓</button>
    <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('replaceOne')">Remplacer</button>
    <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('replaceAll')">Tout remplacer</button>
    <button type="button" class="wr-btn" onclick="writeDo('find', false)" aria-label="Fermer la recherche">${icon('x')}</button>
  </div>
  <div class="wr-tbar hidden" id="wrTbar" role="toolbar" aria-label="Tableau"></div>
  <div class="wr-pop hidden" id="wrPop" role="group"></div>
  </div>
  <div class="wr-banner hidden" id="wrBanner"></div>
  <div class="wr-sheet" id="wrSheet">
    <div class="wr-doc">
      <h1 class="wr-title" id="wrTitle" title="Le titre du chapitre se change dans la liste des chapitres"></h1>
      <div id="wrEditor"></div>
    </div>
    <div class="wr-notes hidden" id="wrNotes"></div>
    <div class="wr-marks" id="wrMarks" aria-hidden="true"></div>
  </div>
  <div class="wr-status" id="wrStatus">
    <span id="wrCount"></span>
    <span class="wr-saved" id="wrSaved" role="status" aria-live="polite"></span>
    <span class="wr-today" id="wrToday"></span>
    <button type="button" class="wr-focus-out" onclick="writeDo('focus', false)">Quitter le mode concentration</button>
  </div>
</div>`;
    if (!$('wrChModal')) document.body.insertAdjacentHTML('beforeend', MODALS);
    buildTools();
    const q = $('wrFindQ');
    q.addEventListener('input', () => applyFind());
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); act(e.shiftKey ? 'findPrev' : 'findNext'); } else if (e.key === 'Escape') act('find', false); });
    $('wrFindR').addEventListener('input', () => applyFind());
    $('wrFindR').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); act('replaceOne'); } else if (e.key === 'Escape') act('find', false); });
    if (typeof ResizeObserver === 'function') { ro = new ResizeObserver(() => { if (shown) drawMarks(); }); ro.observe($('wrSheet')); }
    $('wrSheet').addEventListener('mousedown', e => {
      if (e.target !== e.currentTarget || !view || locked) return;      // dans la marge ou sous le texte
      e.preventDefault();
      const end = view.state.doc.content.size;
      view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(end), -1)));
      view.focus();
    });
    on(document, 'visibilitychange', () => { if (document.hidden && shown) { rescue(); flush(); } });
    on(window, 'pagehide', () => { if (shown) { rescue(); flush(); } });
    on(window, 'online', () => { synced = false; if (shown && cur) { pending = true; queue(track).then(syncAll); } });      // ce qui attendait le réseau part
    on(document, 'keydown', e => {
      if (e.key !== 'Escape' || document.querySelector('.modal-overlay:not(.hidden)')) return;
      if (pop) closePop(true);
      else if (document.body.classList.contains('wr-focus')) act('focus', false);
    });
    on(document, 'pointerdown', e => { if (pop && !e.target.closest('#wrPop, [aria-expanded="true"]')) closePop(); });
  }

  /* ---------- barre d'outils ---------- */
  const inside = type => st => !!ancestor(st.selection.$from, type);
  const aligned = a => st => st.selection.$from.parent.attrs.align === a;
  /**
   * Les commandes, par nom (data-tool). mark : une mise en forme ; run : une commande ; menu : un petit menu qui s'ouvre
   * sous le bouton ; panel : ce qui prend la place du petit menu (taille d'un tableau, adresse d'un lien) ; able :
   * utilisable ici ; active : déjà en place ; when : affichée seulement quand elle a un sens ;
   * small : l'icône qui remplace le mot sur un téléphone ; item : l'icône dans un petit menu, si ce n'est pas la même.
   */
  const TOOLS = {
    undo: { label: 'Annuler', key: 'Ctrl+Z', ic: 'undo', run: undo, able: st => undoDepth(st) > 0 },
    redo: { label: 'Rétablir', key: 'Ctrl+Y', ic: 'redo', run: redo, able: st => redoDepth(st) > 0 },
    strong: { label: 'Gras', key: 'Ctrl+B', text: 'G', mark: M.strong },
    em: { label: 'Italique', key: 'Ctrl+I', text: 'I', mark: M.em },
    underline: { label: 'Souligné', key: 'Ctrl+U', text: 'S', mark: M.underline },
    more: { label: 'Autres mises en forme', text: 'Aa', menu: ['highlight', 'strike', 'sup', 'sub', '-', 'left', 'center', 'right', '-', 'clear'] },
    highlight: { label: 'Surligner', text: 'A', mark: M.highlight },
    strike: { label: 'Barrer', text: 'ab', mark: M.strike },
    sup: { label: 'Exposant', key: 'Ctrl+.', text: 'x<sup>2</sup>', mark: M.sup },
    sub: { label: 'Indice', key: 'Ctrl+,', text: 'x<sub>2</sub>', mark: M.sub },
    left: { label: 'Alignement normal', ic: 'align-left', run: setAlign(null), active: aligned(null) },
    center: { label: 'Centrer', ic: 'align-center', run: setAlign('center'), active: aligned('center') },
    right: { label: 'Aligner à droite', ic: 'align-right', run: setAlign('right'), active: aligned('right') },
    clear: { label: 'Effacer la mise en forme', ic: 'clear', run: clearFormat },
    ul: { label: 'Liste à puces', ic: 'list-ul', run: toggleList(N.bullet_list), active: inside(N.bullet_list) },
    ol: { label: 'Liste numérotée', ic: 'list-ol', run: toggleList(N.ordered_list), active: inside(N.ordered_list) },
    note: { label: 'Note de bas de page', key: 'Ctrl+Alt+F', text: 'Note', item: 'footnote', run: insertFootnote },
    insert: { label: 'Insérer', text: 'Insérer', small: 'plus', menu: ['table', 'note', 'link', '-', 'scene', 'pb'] },
    table: { label: 'Tableau', ic: 'table', panel: sizePanel, able: st => !isInTable(st) },
    link: { label: 'Lien', key: 'Ctrl+K', ic: 'link', panel: linkPanel, active: st => { const l = linkAt(st); return !!(l && l.href); }, able: st => !(st.selection instanceof CellSelection) },
    scene: { label: 'Séparateur * * *', ic: 'scene', run: insertLeaf(N.scene_break), able: insertLeaf(N.scene_break) },
    pb: { label: 'Saut de page', key: 'Ctrl+Entrée', ic: 'pagebreak', run: insertLeaf(N.page_break), able: insertLeaf(N.page_break) },
    // La barre d'un tableau
    row: { label: 'Ligne', text: 'Ligne', menu: ['rowAbove', 'rowBelow', '-', 'rowDrop'] },
    rowAbove: { label: 'Ajouter au-dessus', run: T.rowAbove, able: T.rowAbove },
    rowBelow: { label: 'Ajouter en dessous', run: T.rowBelow, able: T.rowBelow },
    rowDrop: { label: 'Supprimer la ligne', run: T.dropRow },
    col: { label: 'Colonne', text: 'Colonne', menu: ['colBefore', 'colAfter', 'colEven', '-', 'colDrop'] },
    colBefore: { label: 'Ajouter à gauche', run: T.columnBefore, able: T.columnBefore },
    colAfter: { label: 'Ajouter à droite', run: T.columnAfter, able: T.columnAfter },
    colEven: { label: 'Même largeur partout', run: T.evenColumns, able: T.evenColumns },
    colDrop: { label: 'Supprimer la colonne', run: T.dropColumn },
    head: { label: 'Ligne de titre', text: 'Ligne de titre', run: T.toggleHeaderRow, active: T.headerOn },
    merge: { label: 'Fusionner les cellules', text: 'Fusionner', run: mergeCells, when: mergeCells },
    split: { label: 'Scinder la cellule', text: 'Scinder', run: splitCell, when: splitCell },
    tableDrop: { label: 'Supprimer le tableau', ic: 'trash', run: deleteTable },
  };
  const BARS = {
    wrHist: ['undo', 'redo'],
    wrTools: ['style', '-', 'strong', 'em', 'underline', 'more', '-', 'ul', 'ol', '-', 'note', 'insert'],
    wrTbar: ['row', 'col', 'head', 'merge', 'split', '-', 'tableDrop'],
  };
  const SEP = '<span class="wr-sep" aria-hidden="true"></span>';
  const titleOfTool = t => t.label + (t.key ? ` (${keyText(t.key)})` : '');
  const face = t => (t.ic ? icon(t.ic) : t.text ? `<span aria-hidden="true">${t.text}</span>` : '');
  const pressed = t => (t.mark || t.active ? ' aria-pressed="false"' : '');

  function buildTools() {
    for (const [bar, names] of Object.entries(BARS)) {
      $(bar).innerHTML = names.map(name => {
        if (name === '-') return SEP;
        if (name === 'style') return `<select id="wrStyle" class="wr-style" aria-label="Style du paragraphe" title="Style du paragraphe">${STYLES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`;
        const t = TOOLS[name];
        const wide = t.text && t.text.length > 3 && !t.mark ? ' wide' : '';
        return `<button type="button" class="wr-btn wr-t-${name}${wide}" data-tool="${name}" aria-label="${esc(titleOfTool(t))}" title="${esc(titleOfTool(t))}"${pressed(t)}${t.menu ? ' aria-expanded="false" aria-controls="wrPop"' : ''}>${face(t)}${t.small ? icon(t.small, 'wr-small') : ''}${t.menu ? icon('chevron-down', 'ic-sm') : ''}</button>`;
      }).join('');
    }
    const top = $('wrTop');
    // Un bouton de la barre ne prend pas le curseur au texte
    top.addEventListener('mousedown', e => { if (e.target.closest('button[data-tool], .wr-pop') && !e.target.closest('input')) e.preventDefault(); });
    top.addEventListener('click', e => {
      const b = e.target.closest('button[data-tool]');
      if (b && view) useTool(b.dataset.tool, b, e.detail === 0);
    });
    $('wrPop').addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const all = [...$('wrPop').querySelectorAll('.wr-item:not(:disabled)')].filter(b => b.offsetParent);
      const i = all.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
    });
    $('wrPop').addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('#wrPop')) closePop(); });
    $('wrTools').addEventListener('scroll', () => closePop(), { passive: true });
    $('wrStyle').addEventListener('change', e => { setStyle(e.target.value)(view.state, view.dispatch, view); view.focus(); });
  }

  /** byKey : le bouton a été actionné au clavier, qui reste alors dans le petit menu. */
  function useTool(name, btn, byKey) {
    const t = TOOLS[name];
    if (t.menu) { if (pop && pop.name === name) closePop(byKey); else openPop(name, btn, byKey); return; }
    if (t.panel) {
      const el = t.panel();
      $('wrPop').replaceChildren(el);
      toolEls = null;
      placePop();
      const input = el.querySelector('input');
      if (input) { input.focus(); input.select(); } else if (byKey) el.querySelector('button').focus();
      return;
    }
    closePop();
    if (t.mark) toggleMark(t.mark)(view.state, view.dispatch);
    else t.run(view.state, view.dispatch, view);
    if (name !== 'note') view.focus();
  }

  function sizePanel() {
    return T.sizeGrid((rows, cols) => { closePop(); T.insertTable(rows, cols)(view.state, view.dispatch); view.focus(); });
  }

  /** L'adresse d'un lien : sur le texte sélectionné, sur le lien où l'on est, ou écrite telle quelle si rien n'est sélectionné. */
  function linkPanel() {
    const l = linkAt(view.state);
    const form = document.createElement('form');
    form.className = 'wr-link';
    form.noValidate = true;
    form.innerHTML = `<label for="wrLinkQ">Adresse du lien</label>
      <input type="text" inputmode="url" id="wrLinkQ" class="form-control" placeholder="https://" autocomplete="off" autocapitalize="off" spellcheck="false" />
      <p class="wr-link-e" role="alert"></p>
      <div class="wr-link-a">${l && l.href ? `<button type="button" class="btn btn-neutral btn-sm" data-do="drop">Retirer</button>
        <button type="button" class="btn btn-neutral btn-sm" data-do="open" title="Dans le texte : ${MAC ? '⌘' : 'Ctrl'} + clic">Ouvrir</button>` : ''}
        <button type="submit" class="btn btn-primary btn-sm">Appliquer</button></div>`;
    const input = form.querySelector('input');
    input.value = l ? l.href : '';
    const done = () => { closePop(); view.focus(); };
    const drop = () => { if (l) view.dispatch(view.state.tr.removeMark(l.from, l.to, M.link)); done(); };
    form.addEventListener('click', e => {
      const what = e.target.dataset.do;
      if (what === 'drop') drop();
      else if (what === 'open') { window.open(l.href, '_blank', 'noopener'); done(); }
    });
    form.addEventListener('submit', e => {
      e.preventDefault();
      let href = input.value.trim();
      if (!href) { drop(); return; }
      if (!/^[a-z]+:/i.test(href)) href = (href.includes('@') && !href.includes('/') ? 'mailto:' : 'https://') + href;
      const safe = P.safeHref(href);
      if (!safe) { form.querySelector('.wr-link-e').textContent = 'Cette adresse n\'est pas un lien web ou un courriel valide.'; return; }
      const mark = M.link.create({ href: safe });
      const { from, to } = l || view.state.selection;
      const tr = view.state.tr;
      if (from === to) tr.insert(from, schema.text(input.value.trim(), [mark]));
      else tr.removeMark(from, to, M.link).addMark(from, to, mark);
      view.dispatch(tr);
      done();
    });
    return form;
  }

  /* Les petits menus : ils s'ouvrent sous leur bouton, un seul à la fois */
  let pop = null;             // { name, btn, byKey }
  function openPop(name, btn, byKey) {
    closePop();
    const el = $('wrPop');
    pop = { name, btn, byKey };
    btn.setAttribute('aria-expanded', 'true');
    el.setAttribute('aria-label', TOOLS[name].label);
    el.innerHTML = TOOLS[name].menu.map(id => {
      if (id === '-') return '<span class="wr-pop-sep" aria-hidden="true"></span>';
      const t = TOOLS[id];
      return `<button type="button" class="wr-item wr-t-${id}" data-tool="${id}"${pressed(t)}>${face(t) ? `<span class="wr-item-i">${t.item ? icon(t.item) : face(t)}</span>` : ''}<span class="wr-item-l">${esc(t.label)}</span>${t.key ? `<kbd>${esc(keyText(t.key))}</kbd>` : ''}</button>`;
    }).join('');
    el.classList.remove('hidden');
    toolEls = null;
    refreshTools();
    placePop();
    const first = el.querySelector('.wr-item:not(:disabled)');
    if (byKey && first) first.focus();
  }
  function placePop() {
    const el = $('wrPop');
    const top = $('wrTop').getBoundingClientRect();
    const b = pop.btn.getBoundingClientRect();
    const seen = window.visualViewport ? window.visualViewport.height : window.innerHeight;     // sans le clavier du téléphone
    el.style.top = `${b.bottom - top.top + 6}px`;
    el.style.maxHeight = `${Math.max(150, seen - b.bottom - 16)}px`;
    el.style.left = `${Math.max(8, Math.min(b.left - top.left, top.width - el.offsetWidth - 8))}px`;
  }
  function closePop(back) {
    if (!pop) return;
    const { btn, byKey } = pop;
    const held = $('wrPop').contains(document.activeElement);
    pop = null;
    btn.setAttribute('aria-expanded', 'false');
    $('wrPop').classList.add('hidden');
    $('wrPop').replaceChildren();
    toolEls = null;
    if (back && held && byKey) btn.focus();       // venu au clavier depuis la barre, on y revient ; sinon, au texte
    else if (back && view) view.focus();
  }

  let toolEls = null;
  /** Les boutons suivent le curseur : ce qui est en place, ce qui est possible ici, la barre du tableau où l'on est. */
  function refreshTools() {
    if (!view) return;
    const s = view.state;
    if (!toolEls) toolEls = [...$('wrTop').querySelectorAll('[data-tool]')].map(b => [b, TOOLS[b.dataset.tool]]);
    const table = !locked && isInTable(s);
    if ($('wrTbar').classList.contains('hidden') === table) { $('wrTbar').classList.toggle('hidden', !table); if (!table && pop && pop.btn.closest('#wrTbar')) closePop(); }
    for (const [b, t] of toolEls) {
      if (t.when) b.classList.toggle('hidden', !table || !t.when(s));
      if (t.mark) b.setAttribute('aria-pressed', String(markActive(s, t.mark)));
      else if (t.active) b.setAttribute('aria-pressed', String(!!t.active(s)));
      if (t.able) b.disabled = !t.able(s);
    }
    $('wrStyle').value = blockStyle(s);
    $('wrStyle').disabled = table;             // un titre ou une citation n'ont pas leur place dans une cellule
  }

  /* ---------- l'éditeur ---------- */
  /** Tab ne fait jamais quitter le texte par mégarde (Échap, puis Tab, pour en sortir au clavier). En début de paragraphe, on cherche un alinéa. */
  function tabHint(state) {
    const { $from, empty } = state.selection;
    if (empty && $from.parentOffset === 0 && $from.depth === 1 && layout().para !== 'indent') toast('Pour commencer chaque paragraphe par un alinéa : bouton « … », puis « Mise en page ».', '', { key: 'wr-tab', duration: 6000 });
    return true;
  }
  let tabOut = false;

  function plugins() {
    const li = N.list_item;
    const keys = {
      'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo, Backspace: undoInputRule,
      'Mod-b': toggleMark(M.strong), 'Mod-i': toggleMark(M.em), 'Mod-u': toggleMark(M.underline),
      'Mod-.': toggleMark(M.sup), 'Mod-,': toggleMark(M.sub),
      Enter: splitListItem(li), Tab: (st, d, v) => sinkListItem(li)(st, d, v) || tabHint(st), 'Shift-Tab': liftListItem(li),
      'Shift-Enter': hardBreak, 'Mod-Enter': insertLeaf(N.page_break),
      'Mod-Alt-0': setStyle('p'), 'Mod-Alt-1': setStyle('h1'), 'Mod-Alt-2': setStyle('h2'), 'Mod-Alt-3': setStyle('h3'),
      'Mod-Alt-f': insertFootnote,
      'Mod-k': () => { const b = $('wrTools').querySelector('[data-tool="insert"]'); openPop('insert', b); useTool('link', b); return true; },
      'Mod-f': () => { act('find', true); return true; },
      'Mod-s': () => { flush().then(() => sent(1500)).then(() => toast(saveLine() || 'Enregistré.', 'success', { key: 'wr-saved', duration: 1800 })); return true; },
    };
    return [
      inputRules({ rules: typoRules(conf().typo !== false) }),
      keymap(T.tableKeys), keymap(keys), keymap(baseKeymap), history(), dropCursor({ color: 'var(--teal-600)' }), gapCursor(), search(),
      new Plugin({
        // Le texte se termine toujours par un paragraphe : on peut écrire après un séparateur ou un saut de page
        appendTransaction(trs, old, state) {
          const last = state.doc.lastChild;
          return last && last.type !== N.paragraph ? state.tr.insert(state.doc.content.size, N.paragraph.create()) : null;
        },
        props: {
          decorations(state) {
            const d = state.doc;
            if (d.childCount !== 1 || d.firstChild.type !== N.paragraph || d.firstChild.content.size) return null;
            return DecorationSet.create(d, [Decoration.node(0, d.firstChild.nodeSize, { class: 'wr-empty', 'data-ph': 'Écrivez ici. Le Journal compte vos mots et vos pages pendant que vous avancez.' })]);
          },
        },
      }),
      tableEditing(),             // en dernier : il répond largement aux flèches et à la souris dans un tableau
    ];
  }

  function makeView() {
    view = new EditorView($('wrEditor'), {
      state: EditorState.create({ doc: toNode(null), plugins: plugins() }),
      nodeViews: {
        footnote: (node, v, getPos) => new FootnoteView(node, v, getPos, () => conf().typo !== false),
        table: (node, v, getPos) => new T.TableView(node, v, getPos),
      },
      transformPastedHTML: cleanPaste,
      transformPasted: (slice, v) => fitCell(slice, v.state),
      handlePaste: (v, e) => {
        const data = e.clipboardData;
        const html = data ? data.getData('text/html') : '';
        // Un tableur joint toujours une image de ce qu'il copie : elle ne compte que si elle est seule
        const image = data && (html ? /<img/i.test(html) : !data.getData('text/plain') && [...data.files].some(f => f.type.startsWith('image/')));
        if (image) toast('L\'éditeur ne garde pas les images : seul le texte est collé.', '', { key: 'wr-image' });
        return false;
      },
      attributes: { class: 'wr-text', spellcheck: 'true', lang: 'fr', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texte du chapitre', 'aria-description': 'Échap, puis Tab, pour sortir du texte' },
      ...IN_SIGHT,
      editable: () => !locked,
      handleDOMEvents: { keydown: (v, e) => { const out = tabOut && e.key === 'Tab'; tabOut = e.key === 'Escape' || (tabOut && e.key === 'Shift'); return out; } },
      handleClick: (v, pos, e) => {
        const a = (e.ctrlKey || e.metaKey) && e.target.closest && e.target.closest('a[href]');
        if (a) window.open(a.href, '_blank', 'noopener');
        return !!a;
      },
      // Une note vient de s'ouvrir et le curseur n'y est pas encore : ce qu'on tape va dans la note, pas à sa place
      handleKeyDown: (v, e) => {
        if (openNote && e.key.length === 1 && !e.ctrlKey && !e.metaKey && !openNote.dom.contains(e.target)) enterNote();
        return false;
      },
      dispatchTransaction(tr) {
        view.updateState(view.state.apply(tr));
        if (tr.docChanged) onEdit();
        else if (tr.selectionSet) { clearTimeout(countT); countT = setTimeout(countLine, 120); }
        refreshTools();
      },
    });
  }

  function setDoc(json) {
    const state = EditorState.create({ doc: toNode(json), plugins: plugins() });
    view.updateState(state);
    refreshTools();
  }

  /* ---------- mesure, enregistrement, suivi ---------- */
  function onEdit() {
    const t = Date.now();
    dirty = true;
    if (!pending) { pending = true; firstPending = t; }
    if (!span || t - span.b > SESSION_GAP) { if (span) host.time(span.a, span.b); span = { a: t, b: t + 20000 }; } else span.b = Math.max(span.b, t);
    setSaved('…');
    clearTimeout(saveT);
    saveT = setTimeout(() => queue(saveLocal), IDLE_SAVE);
    clearTimeout(trackT);
    trackT = setTimeout(() => queue(track), t - firstPending > MAX_TRACK ? 0 : IDLE_TRACK);
    // Les compteurs suivent la frappe de près (mots, pages, objectif du jour)
    clearTimeout(paintT);
    paintT = setTimeout(() => { if (view && cur) { measureNow(); paint(); } }, 180);
  }

  function measureNow() {
    const json = view.state.doc.toJSON();
    lastM = P.measure(json, layout(), { title: cur ? cur.title : '' });
    return json;
  }

  async function saveLocal() {
    if (!cur || !dirty) return;
    dirty = false;
    const ch = cur.id;
    try {
      await storeLocal();
      if (!dirty) localStorage.removeItem(rescueKey(ch));
    } catch (e) {
      // L'appareil refuse d'enregistrer (plus de place, le plus souvent) : on le dit, et on réessaie à la prochaine occasion
      dirty = true;
      console.warn('Écrire : enregistrement', e);
      setSaved('Pas enregistré : cet appareil refuse');
      toast('Votre texte ne s\'enregistre plus sur cet appareil (plus de place, peut-être). Exportez-le dès maintenant : bouton « … », « Exporter ».', 'warn', { key: 'wr-fail', duration: 15000 });
    }
  }
  /**
   * Filet : l'onglet se ferme ou passe derrière alors que les dernières frappes ne sont pas encore enregistrées. La
   * base de l'appareil répond trop tard quand la page disparaît ; ce stockage-ci est immédiat. Repris à l'ouverture.
   */
  function rescue() {
    if (!dirty || !cur || !view || locked) return;
    try { localStorage.setItem(rescueKey(cur.id), JSON.stringify({ at: Date.now(), doc: view.state.doc.toJSON() })); } catch { /* trop long pour ce filet : l'enregistrement normal suit */ }
  }
  /** Ce qu'un onglet fermé trop vite avait laissé dans le filet. Renvoie la fiche complétée, ou null. */
  async function takeRescue(ch) {
    let left = null;
    try {
      left = JSON.parse(localStorage.getItem(rescueKey(ch.id)) || 'null');
      localStorage.removeItem(rescueKey(ch.id));
    } catch { return null; }
    if (!left || !Number.isFinite(left.at) || !left.doc) return null;
    const rec = await texts.load(ch.id);
    const doc = P.cleanDoc(left.doc);
    if (rec && (rec.at >= left.at || JSON.stringify(rec.doc) === JSON.stringify(doc))) return null;     // déjà enregistré par ailleurs
    const c = P.count(doc);
    return texts.save(ch.id, { doc, w: c.words, c: c.chars, title: ch.title });
  }

  async function storeLocal() {
    const json = measureNow();
    const old = await texts.load(cur.id);
    await texts.save(cur.id, { doc: json, w: lastM.words, c: lastM.chars, title: cur.title });
    // Le repère du jour se prend AVANT la première frappe de la journée : le texte tel qu'il était enregistré, ou, pour
    // un chapitre encore jamais enregistré, tel qu'il s'est ouvert (vide, ou les titres de ses sous-parties posés
    // d'office, que personne n'a écrits aujourd'hui). Tout ce qui s'y ajoute ensuite compte.
    if (!old || !old.base || old.base.d !== host.today()) {
      await settle(old);
      await texts.patch(cur.id, { base: baseFrom(old && old.doc ? old.doc : openJson || P.emptyDoc(), cur.id) });
    }
    if (Date.now() - lastSnap > SNAP_EVERY) { lastSnap = Date.now(); await texts.snapshot(cur.id, 'auto'); }
    setSaved(texts.volatile ? 'Non enregistré : stockage du navigateur indisponible' : 'Enregistré sur cet appareil');
    paint();
  }

  const layoutKey = () => JSON.stringify(layout());
  const titleOf = id => { const ch = chapterOf(id); return ch ? ch.title : ''; };
  const pagesOf = (doc, id, lay = layout()) => P.measure(doc, lay, { title: titleOf(id) }).solid;     // sans le blanc des sauts de page
  const r2 = v => Math.round(v * 100) / 100;

  /**
   * Le repère du jour : le texte tel qu'il était avant d'y toucher aujourd'hui (empreintes, mots, pages).
   * Les pages écrites dans la journée sont l'écart entre la longueur du chapitre et ce repère : le journal
   * et le plan disent donc toujours la même chose.
   */
  function baseFrom(doc, id) {
    return { d: host.today(), p: P.printsOf(doc), w: P.count(doc).words, pg: pagesOf(doc, id), lk: layoutKey(), a: 0, r: 0, c: 0 };
  }
  async function ensureBase(rec, reset = false) {
    if (!reset && rec && rec.base && rec.base.d === host.today()) return rec.base;
    if (!reset) await settle(rec);
    const base = baseFrom(rec && rec.doc ? rec.doc : P.emptyDoc(), rec ? rec.ch : '');
    if (rec) await texts.patch(rec.ch, { base });
    return base;
  }

  /** Ce que le texte a gagné, repris et perdu depuis le repère et qui n'est pas encore au journal : il y entre, au jour du repère. */
  async function creditSince(rec, m) {
    const base = await rebaseLayout(rec.base, rec);
    const diff = comparePrints(base.p, P.printsOf(rec.doc));
    const k = wpp(m);
    // Pages écrites (coupes déduites) : l'écart de longueur du chapitre ; retravaillé et coupé : en mots, ramenés en pages
    const want = { a: Number.isFinite(base.pg) ? m.solid - base.pg : (m.words - base.w) / k, r: diff.reworked / k, c: diff.cut / k };
    const delta = { a: r2(want.a - base.a), r: r2(want.r - base.r), c: r2(want.c - base.c) };
    if (!delta.a && !delta.r && !delta.c) return;
    host.credit(delta.a, delta.r, delta.c, base.d);
    await texts.patch(rec.ch, { base: { ...base, a: r2(base.a + delta.a), r: r2(base.r + delta.r), c: r2(base.c + delta.c) } });
  }

  /** Un repère d'un autre jour : ce qui n'avait pas eu le temps d'entrer au journal (onglet fermé d'un coup, minuit passé) est porté à ce jour-là. */
  async function settle(rec) {
    if (!rec || !rec.base || !rec.doc || rec.base.d === host.today()) return;
    const ch = chapterOf(rec.ch);
    if (ch && owned(ch)) await creditSince(rec, P.measure(rec.doc, layout(), { title: ch.title }));
  }

  /** La mise en page a changé depuis le repère (ici ou sur un autre appareil) : les pages du repère suivent, le journal ne bouge pas. */
  async function rebaseLayout(base, rec) {
    const lk = layoutKey();
    if (base.lk === lk || !Number.isFinite(base.pg)) return base;
    let was = null;
    try { was = base.lk ? pagesOf(rec.doc, rec.ch, P.cleanLayout(JSON.parse(base.lk), host.kind())) : null; } catch { was = null; }
    const now = pagesOf(rec.doc, rec.ch);
    // pg peut devenir négatif : un chapitre écrit en entier aujourd'hui (repère 0) que l'on resserre garde ses pages du jour
    const next = { ...base, lk, pg: was === null ? r2(now - base.a) : r2(base.pg + now - was) };
    await texts.patch(rec.ch, { base: next });
    return next;
  }

  /** Mots par page de ce texte (ceux de la mise en page tant qu'il est court). */
  function wpp(m) {
    if (m.pages >= 2) return m.words / m.pages;
    if (!wppCache || wppCache.k !== JSON.stringify(layout())) {
      const sample = 'La recherche avance par petites touches, et chaque journée de travail ajoute quelques lignes à un texte qui finit par prendre forme sous les yeux de celle ou celui qui l\'écrit. ';
      const doc = { type: 'doc', content: Array.from({ length: 30 }, () => ({ type: 'paragraph', attrs: { align: null }, content: [{ type: 'text', text: sample.repeat(3) }] })) };
      const mm = P.measure(doc, layout());
      wppCache = { k: JSON.stringify(layout()), v: mm.words / mm.pages };
    }
    return wppCache.v;
  }

  /** Les pages du plan et le journal suivent le texte ; le texte part vers le compte. */
  async function track() {
    clearTimeout(trackT);
    if (!cur || locked) return;
    if (dirty) { clearTimeout(saveT); await saveLocal(); }
    if (!pending) return;
    pending = false;
    const ch = chapterOf(cur.id) || cur;           // l'objet du plan a pu être renouvelé (mise à jour venue d'un autre appareil)
    const rec = await texts.load(ch.id);
    if (!rec) return;
    const m = lastM || P.measure(rec.doc, layout(), { title: ch.title });
    if (span) host.time(span.a, span.b);
    if (tracking() && undecided(ch.id) && m.words > 0) {
      // Premier texte de ce chapitre : s'il n'avait encore aucune page au plan, l'éditeur prend la main sans rien demander
      const st = planPages(ch);
      if (st < 0.05) { conf().own[ch.id] = true; host.saveConf(); }
    }
    if (owned(ch)) {
      const base = await ensureBase(rec);
      await creditSince({ ...rec, base }, m);
      applyPlan(ch, m);
    }
    await texts.patch(ch.id, { tr: rec.at });       // jusqu'où le suivi est passé (repris à l'ouverture si l'onglet se ferme avant)
    seenPages = m.solid;
    banner();
    paint();
    pushNow(ch.id);
  }

  const planPages = ch => (ch.subsections && ch.subsections.length ? ch.subsections.reduce((sum, x) => sum + (Number(x.writtenPages) || 0), 0) : Number(ch.writtenPages) || 0);
  /** Dans les pages du plan, celles qui viennent du texte (les autres ont été notées à la main, écrites ailleurs). */
  const textPages = ch => {
    const off = conf().off || {};
    const ids = ch.subsections && ch.subsections.length ? ch.subsections.map(x => x.id) : [ch.id];
    return Math.max(0, planPages(ch) - ids.reduce((sum, id) => sum + (Number(off[id]) || 0), 0));
  };

  /**
   * À l'ouverture, le plan et le texte se remettent d'accord, sans rien porter au journal.
   * Texte présent : ses pages reviennent au plan (chapitre remis après un retrait, par exemple).
   * Texte absent alors que le plan en compte (gardé sur un autre appareil, navigateur vidé) : surtout ne pas remettre
   * ces pages à zéro à la première frappe ; le chapitre redevient « à décider » et le bandeau pose la question.
   */
  function agree(ch, rec) {
    if (!tracking()) return;
    const own = conf().own;
    const has = !!(rec && rec.w > 0);
    if (own[ch.id] === true && !has && textPages(ch) >= 0.05) { own[ch.id] = null; host.saveConf(); return; }
    if (own[ch.id] === undefined || own[ch.id] === null) {
      const had = planPages(ch);
      if (!has || (had >= 0.05 && Math.abs(had - lastM.pages) > 0.15)) return;       // à décider (bandeau), ou rien à compter
      own[ch.id] = true;
      host.saveConf();
    }
    if (own[ch.id] === true && has) applyPlan(ch, lastM);
  }

  function applyPlan(ch, m) {
    const subs = subsOf(ch);
    const parts = subs.length ? P.shareOut(m, subs).parts : null;
    host.pages(ch.id, parts, m.pages, m.words);
  }

  /**
   * Le texte part vers le compte, sans que rien n'attende ici : un réseau qui ne répond pas ne doit jamais retenir
   * un enregistrement sur l'appareil.
   */
  const sending = new Set();
  const tooBig = new Set();
  function pushNow(id) {
    if (conf().store !== 'account') return;
    const tell = s => {
      if (!cur || cur.id !== id || dirty || pending) return;       // on a écrit depuis, ou changé de chapitre : cet état-là n'est plus le bon
      if (s === 'saved' || s === 'clean') setSaved('Enregistré dans votre compte');
      else if (s === 'offline') setSaved('Enregistré ici, envoi au retour du réseau');
      else if (s === 'failed') setSaved('Enregistré ici, envoi au compte impossible pour l\'instant');
      else if (s === 'too-big') {
        setSaved('Trop long pour le compte : gardé sur cet appareil');
        if (!tooBig.has(id)) toast('Ce chapitre est trop long pour être gardé dans votre compte. Coupez-le en deux chapitres : il reste enregistré sur cet appareil.', 'warn', { duration: 9000 });
        tooBig.add(id);
      }
    };
    const p = texts.push(id, tell).then(tell, e => console.warn('Écrire : envoi au compte', e)).finally(() => sending.delete(p));
    sending.add(p);
  }
  /** Attend que le compte ait tout reçu, ms millisecondes au plus (Ctrl+S, déconnexion). */
  const sent = ms => Promise.race([Promise.all([...sending]), new Promise(resolve => setTimeout(resolve, ms))]);

  /* Où l'on en était dans chaque chapitre : on s'y retrouve en le rouvrant */
  let places = {};
  try { places = JSON.parse(localStorage.getItem(placeKey) || '{}') || {}; } catch { places = {}; }
  function keepPlace() {
    if (!cur || !view) return;
    places[cur.id] = view.state.selection.head;
    try { localStorage.setItem(placeKey, JSON.stringify(places)); } catch { /* ignoré */ }
  }
  /** Le chapitre s'ouvre : le haut de la page, ou l'endroit où l'on en était s'il est plus bas. */
  function arrive() {
    window.scrollTo(0, 0);
    const r = view.coordsAtPos(view.state.selection.head);
    if (r.bottom > window.innerHeight - covered().bottom - 40) bring(0.3);
  }
  /** Amène la ligne du curseur à cette hauteur de l'écran (0 : juste sous les barres). */
  function bring(part) {
    for (let i = 0; i < 2; i++) {             // la barre d'outils se colle en haut en cours de route : la seconde fois tombe juste
      const c = covered();
      window.scrollBy(0, view.coordsAtPos(view.state.selection.head).top - c.top - 22 - part * (window.innerHeight - c.top - c.bottom));
    }
  }
  /** Sur un ordinateur, on tape tout de suite. Sur un téléphone, le clavier attend qu'on touche le texte : on vient aussi relire. */
  function ready() {
    if (shown && !locked && view && !view.hasFocus() && window.matchMedia('(pointer: fine)').matches && !document.querySelector('.modal-overlay:not(.hidden)')) view.focus();
  }

  /** Tout mettre à l'abri tout de suite (changement de chapitre, d'onglet, fermeture). */
  function flush() {
    keepPlace();
    clearTimeout(saveT); clearTimeout(trackT);
    return queue(async () => { await saveLocal(); await track(); if (span) { host.time(span.a, span.b); } });
  }

  const saveLine = () => saveState;
  function setSaved(text) { saveState = text === '…' ? '' : text; const el = $('wrSaved'); if (el) el.textContent = text === '…' ? 'Modifié' : text; }

  /* ---------- affichage ---------- */
  function applyLayout() {
    const L = layout();
    const S = P.sheetOf(L);
    let st = $('wrSheetCss');
    if (!st) { st = document.createElement('style'); st.id = 'wrSheetCss'; document.head.appendChild(st); }
    // Les mêmes règles que le fichier exporté ; celles de l'impression n'ont rien à faire à l'écran
    st.textContent = P.sheetCss(L, '#wrSheet .wr-doc').split('\n').filter(r => !r.startsWith('@')).join('\n');
    paintedLk = layoutKey();
    const sheet = $('wrSheet');
    sheet.style.setProperty('--wr-col', `${(S.page.w - S.page.ml - S.page.mr).toFixed(1)}pt`);
    sheet.style.setProperty('--wr-margin', `${S.page.ml.toFixed(1)}pt`);
  }

  /** Les blocs du texte à l'écran, dans l'ordre de paper.flat() : un tableau compte pour un, sans ce qu'il contient. */
  const blockEls = () => [...view.dom.querySelectorAll('p, h2, h3, h4, hr.wr-scene, div.wr-pb, div.wr-table')].filter(el => !el.parentElement.closest('.wr-table'));

  function lineTops(el) {
    const r = document.createRange();
    r.selectNodeContents(el);
    const tops = [];
    for (const rect of r.getClientRects()) {
      if (rect.height < 4) continue;
      if (!tops.length || Math.abs(rect.top - tops[tops.length - 1]) > rect.height * 0.5) tops.push(rect.top);
    }
    return tops.sort((a, b) => a - b);
  }

  /** Les repères de page, posés là où la mise en page A4 ouvre chaque page. */
  function drawMarks() {
    const box = $('wrMarks');
    if (!box || !lastM || !view) return;
    const els = blockEls();
    const sheet = $('wrSheet').getBoundingClientRect();
    let html = '';
    lastM.breaks.forEach(([bi, li, n], i) => {
      const el = els[bi];
      if (!el) return;
      const r = el.getBoundingClientRect();
      let y = r.top;
      if (li > 0 && el.classList.contains('wr-table')) {           // la page tourne entre deux lignes du tableau
        const row = el.querySelectorAll('tr')[li];
        if (row) y = row.getBoundingClientRect().top;
      } else if (li > 0 && n > 0) {
        const tops = lineTops(el);
        if (tops.length === n) y = tops[li];
        else {
          const guess = r.top + (li / n) * r.height;
          y = tops.length ? tops.reduce((best, t) => (Math.abs(t - guess) < Math.abs(best - guess) ? t : best), tops[0]) : guess;
        }
      }
      html += `<div class="wr-mark" style="top:${Math.round(y - sheet.top - 1)}px"><span>page ${i + 2}</span></div>`;
    });
    box.innerHTML = html;
  }

  /** La page où se trouve le curseur. */
  function cursorPage() {
    if (!lastM || !lastM.breaks.length) return 1;
    const head = view.state.selection.head;
    let idx = -1;
    let row = 0;                  // dans un tableau : la ligne où l'on est (elle ne se coupe pas entre deux pages)
    view.state.doc.descendants((node, pos) => {
      if (pos > head) return false;
      if (node.isTextblock || node.type === N.scene_break || node.type === N.page_break || node.type === N.table) { idx++; row = node.type === N.table ? T.rowAt(node, pos, head) : 0; }
      return !node.isTextblock && node.type !== N.table;
    });
    let page = 1;
    for (const [bi, li] of lastM.breaks) if (bi < idx || (bi === idx && li <= row)) page++;
    return page;
  }

  const wordsTxt = n => `<strong>${fmtInt(n)}</strong> mot${n >= 2 ? 's' : ''}`;
  /** Les mots et les pages du chapitre ; quand du texte est sélectionné, ce qu'il compte. */
  function countLine() {
    if (!cur || !view || !lastM) return;
    const m = lastM;
    const s = view.state.selection;
    if (!s.empty && !(s instanceof NodeSelection)) {
      const c = P.count({ type: 'doc', content: s.ranges.flatMap(r => view.state.doc.slice(r.$from.pos, r.$to.pos, true).content.toJSON() || []) });
      $('wrCount').innerHTML = `Sélection : ${wordsTxt(c.words)}<span class="wr-chars"> · ${fmtInt(c.chars)} signes</span>`;
      return;
    }
    const pagesTxt = m.empty ? '0 page' : `${fmt1(m.pages)} page${m.pages >= 1.95 ? 's' : ''}`;
    $('wrCount').innerHTML = `${wordsTxt(m.words)} · <strong>${pagesTxt}</strong><span class="wr-chars"> · ${fmtInt(m.chars)} signes${m.total > 1 ? ` · page ${cursorPage()} sur ${m.total}` : ''}</span>`;
  }

  function paint() {
    if (!cur || !view) return;
    if (!lastM) measureNow();
    const m = lastM;
    countLine();
    const day = host.day();
    const el = $('wrToday');
    // Ce qui est tapé depuis le dernier passage du suivi compte déjà à l'écran : le chiffre du jour avance en direct
    const live = owned(cur) ? m.solid - seenPages : 0;
    const done = Math.max(0, Math.round((day.done + live) * 10) / 10);
    if (!tracking()) el.textContent = '';
    else if (day.goal > 0) el.innerHTML = `Aujourd'hui : <strong>${fmt1(done)}</strong> sur ${fmt1(day.goal)} p.${done >= day.goal ? ' Objectif atteint.' : ''}`;
    else el.innerHTML = `Aujourd'hui : <strong>${fmt1(done)}</strong> p.`;
    // Les notes, rappelées sous le texte
    const notes = [];
    for (const p of P.paras(view.state.doc.toJSON())) for (const c of (p.node.content || [])) if (c.type === 'footnote') notes.push((c.content || []).map(x => x.text || '').join(''));
    const nb = $('wrNotes');
    nb.classList.toggle('hidden', !notes.length);
    nb.innerHTML = notes.length ? `<p class="wr-notes-h">Notes de bas de page</p><ol>${notes.map((t, i) => `<li><button type="button" class="link-btn" onclick="writeDo('note', ${i})">${t ? esc(t) : '<em>Note vide</em>'}</button></li>`).join('')}</ol>` : '';
    drawMarks();
  }

  function banner() {
    const el = $('wrBanner');
    if (!el || !cur) return;
    const c = conf();
    let html = '';
    const linked = host.linked();
    if (locked === 'tab') {
      html = `<p><strong>Ce chapitre est ouvert dans un autre onglet ou une autre fenêtre de ce navigateur.</strong> Pour écrire ici, fermez-le là-bas : deux onglets s'écraseraient l'un l'autre.</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('retry')">Réessayer</button></div>`;
    } else if (locked === 'old') {
      html = `<p><strong>Le texte de ce chapitre, gardé dans votre compte, ne peut pas être lu ici.</strong> Rechargez la page ; si cela ne suffit pas, mettez ce navigateur à jour ou ouvrez le Journal sur un autre appareil. Rien n'est effacé.</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('retry')">Réessayer</button></div>`;
    } else if (c.on === null && linked) {
      html = `<p><strong>Votre suivi vient aujourd'hui de votre document «&nbsp;${esc(linked)}&nbsp;».</strong> Écrire ici n'y change rien tant que vous ne le décidez pas.</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-primary btn-sm" onclick="writeDo('source', true)">Suivre ce que j'écris ici</button>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('source', false)">Garder le suivi sur mon document</button></div>`;
    } else if (tracking() && undecided(cur.id) && lastM && lastM.words > 0 && planPages(cur) >= 0.05) {
      const had = fmt1(planPages(cur));
      html = `<p><strong>Ce chapitre compte déjà ${had}&nbsp;p. dans votre plan.</strong> Comment compter ce que vous écrivez ici (${fmt1(lastM.pages)}&nbsp;p. pour l'instant)&nbsp;?</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-primary btn-sm" onclick="writeDo('own', 'add')">L'ajouter à mes ${had}&nbsp;p.</button>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('own', 'only')">Ce texte est tout le chapitre</button>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('own', 'no')">Ne pas le compter</button></div>`;
    } else if (c.store === 'device' && c.dev && c.dev !== host.dev && !(lastM && lastM.words)) {
      html = '<p><strong>Vos textes sont gardés sur un autre appareil.</strong> Ce que vous écrivez ici restera sur celui-ci. Pour les retrouver partout, choisissez «&nbsp;Dans mon compte&nbsp;» dans le menu, sur l\'appareil qui les contient.</p>';
    } else if (texts.volatile) {
      html = '<p><strong>Ce navigateur ne peut rien garder sur l\'appareil</strong> (navigation privée, peut-être). Exportez votre texte avant de fermer la page.</p>';
    }
    el.innerHTML = html;
    el.classList.toggle('hidden', !html);
  }

  /* ---------- chapitres ---------- */
  /**
   * Un seul onglet écrit dans un chapitre à la fois : deux onglets s'écraseraient l'un l'autre sans le savoir.
   * Le verrou du chapitre ouvert est gardé tant qu'on y reste ; en demander un autre rend le précédent, et la
   * demande suivante attend qu'il soit vraiment rendu (sinon on se bloquerait soi-même).
   */
  let lock = { id: '', p: null, ok: undefined, release: null, dropped: false, freed: Promise.resolve() };
  function unlockChapter() {
    lock.dropped = true;
    if (lock.release) { lock.release(); lock.release = null; }
    lock = { id: '', p: null, ok: undefined, release: null, dropped: false, freed: lock.freed };
  }
  function lockChapter(id, again = false) {
    if (lock.id === id && lock.p && !(again && lock.ok === false)) return lock.p;      // déjà pris, ou en train de l'être
    const prev = lock;
    unlockChapter();
    const st = { id, p: null, ok: undefined, release: null, dropped: false, freed: prev.freed };
    lock = st;
    if (typeof navigator === 'undefined' || !navigator.locks || !navigator.locks.request) { st.ok = true; st.p = Promise.resolve(true); return st.p; }
    st.p = new Promise(resolve => {
      const done = ok => { st.ok = ok; resolve(ok); };
      st.freed = prev.freed.then(() => navigator.locks.request(`jdb-text-${host.uid}-${id}`, { ifAvailable: true }, held => {
        if (!held) { done(false); return undefined; }
        if (st.dropped) { done(false); return undefined; }       // on est déjà passé à un autre chapitre : rendu aussitôt
        done(true);
        return new Promise(free => { st.release = free; });       // gardé tant que le chapitre est ouvert ici
      })).catch(() => { done(true); });
    });
    return st.p;
  }

  function setLocked(why) {
    locked = why;
    if (view) view.setProps({ editable: () => !locked });
    for (const id of ['wrHist', 'wrTools']) if ($(id)) { $(id).classList.toggle('off', !!locked); $(id).inert = !!locked; }
    refreshTools();
  }

  function showText(ch, json, rec) {
    openJson = json;
    lastM = null; dirty = false; pending = false; span = null; lastSnap = Date.now();
    $('wrChapT').textContent = ch.title;
    $('wrTitle').textContent = ch.title;
    applyLayout();
    setDoc(json);
    if (places[ch.id] > 1) {
      const doc = view.state.doc;
      view.dispatch(view.state.tr.setSelection(TextSelection.near(doc.resolve(Math.min(places[ch.id], doc.content.size)), -1)));
    }
    measureNow();
    seenPages = lastM.solid;
    setSaved(rec ? (conf().store === 'account' ? 'Enregistré' : 'Enregistré sur cet appareil') : '');
  }

  async function openChapter(id, again = false) {
    const ch = chapterOf(id) || host.chapters()[0];
    if (!ch) return;
    await flush();
    let rec = await texts.load(ch.id);
    for (let i = 0; (dirty || pending) && i < 4; i++) await flush();        // une frappe pendant le chargement : elle appartient au chapitre qu'on quitte
    if (dirty && cur && cur.id !== ch.id && !confirm('Le texte de ce chapitre n\'a pas pu être enregistré sur cet appareil.\n\nLe quitter quand même ? Ce que vous venez d\'y écrire serait perdu.')) return;
    // À partir d'ici, plus rien n'attend : le chapitre affiché et le chapitre enregistré changent ensemble
    texts.stopWatch();
    cur = ch;
    try { localStorage.setItem(lastKey, ch.id); } catch { /* ignoré */ }
    setLocked('check');
    showText(ch, rec && rec.doc ? rec.doc : P.skeleton(subsOf(ch)), rec);
    banner(); paint(); arrive();
    const mine = await lockChapter(ch.id, again);
    if (!cur || cur.id !== ch.id) return;            // on a déjà changé de chapitre
    if (!mine) { setLocked('tab'); banner(); return; }
    const left = await takeRescue(ch);
    if (!cur || cur.id !== ch.id) return;
    if (left) { rec = left; showText(ch, rec.doc, rec); arrive(); }
    // Avant de laisser écrire : le compte a peut-être une version plus récente, écrite sur un autre appareil
    if (conf().store === 'account' && host.online()) {
      setSaved('Vérification du compte…');
      const r = await texts.refresh(ch.id);
      if (!cur || cur.id !== ch.id) return;
      if (r && r.kind === 'blocked') { setLocked('old'); banner(); setSaved(''); return; }
      if (r && r.kind !== 'none') { rec = r.rec; showText(ch, rec.doc, rec); arrive(); noteRemote(r.kind, true); }
      else setSaved(rec ? 'Enregistré' : '');
    }
    setLocked('');
    ready();
    agree(ch, rec);
    if (rec) {
      await queue(async () => ensureBase(await texts.load(ch.id)));
      if (!cur || cur.id !== ch.id) return;
      queue(() => texts.snapshot(ch.id, 'open'));
      // Quelque chose n'était pas parti (onglet fermé d'un coup, réseau coupé) : le suivi et l'envoi reprennent là
      if (rec.tr !== rec.at) { pending = true; queue(track); }
    }
    if (conf().store === 'account') texts.watch(ch.id, onRemote);
    banner(); paint();
    syncAll();
  }

  /**
   * Au premier affichage : ce qu'un onglet fermé d'un coup avait laissé hors du journal dans les autres chapitres que
   * celui qu'on rouvre. Un chapitre ouvert dans un autre onglet est laissé à celui-ci, qui s'en charge.
   */
  async function catchUp() {
    for (const rec of (await texts.all()).values()) {
      const ch = chapterOf(rec.ch);
      if (rec.tr === rec.at || !rec.base || !rec.doc || !ch || !owned(ch) || (cur && cur.id === rec.ch)) continue;
      const settleOne = async () => {
        const m = P.measure(rec.doc, layout(), { title: ch.title });
        await creditSince(rec, m);
        applyPlan(ch, m);
        await texts.patch(rec.ch, { tr: rec.at });
      };
      if (typeof navigator === 'undefined' || !navigator.locks || !navigator.locks.request) await settleOne();
      else await navigator.locks.request(`jdb-text-${host.uid}-${rec.ch}`, { ifAvailable: true }, held => (held ? settleOne() : undefined));
    }
  }

  /** Les textes du compte et ceux de l'appareil se rapprochent, dans les deux sens : une fois par séance, et au retour du réseau. */
  function syncAll() {
    if (conf().store !== 'account' || synced || !host.online()) return;
    synced = true;
    texts.sync().catch(e => { synced = false; console.warn('Écrire : textes du compte', e); });
  }

  function noteRemote(kind, opening = false) {
    if (kind === 'kept') toast('Ce chapitre a aussi été modifié sur un autre appareil : sa version est gardée dans l\'historique.', 'warn', { duration: 9000 });
    else if (kind === 'took') toast('Texte mis à jour depuis un autre appareil. Ce que vous aviez écrit ici est gardé dans l\'historique.', 'warn', { duration: 9000 });
    else if (kind === 'remote' && !opening) toast('Texte mis à jour depuis un autre appareil.', '');
  }

  /** Un autre appareil a modifié le chapitre ouvert. */
  function onRemote({ kind, rec }) {
    if (kind === 'blocked') { if (cur) { flush(); setLocked('old'); banner(); } return; }
    if (!cur || rec.ch !== cur.id) return;
    noteRemote(kind);
    if (kind === 'kept') { pending = true; queue(track); return; }      // notre texte reste : il repart vers le compte
    // Le texte du compte remplace celui de l'écran. Ce qui était tapé ici et pas encore enregistré a été compté
    // dans la comparaison (texts.js) dès lors que c'était sur l'appareil ; le reste tient en quelques frappes.
    clearTimeout(saveT); clearTimeout(trackT);
    const ch = cur;
    const copied = dirty;
    if (dirty) {
      // Quelques frappes pas encore enregistrées : elles partent dans l'historique avant que l'écran change
      const mine = view.state.doc.toJSON();
      queue(() => texts.keep(ch.id, mine, P.count(mine).words, 'Cet appareil, avant la mise à jour'));
      if (kind === 'remote') toast('Ce que vous veniez de taper ici est gardé dans l\'historique.', 'warn', { duration: 9000 });
    }
    keepPlace();
    showText(ch, rec.doc, rec);
    queue(async () => {
      const fresh = await texts.load(ch.id);
      if (fresh) await ensureBase(fresh, true);                           // rien de tout cela n'a été écrit ici aujourd'hui
      if (cur && cur.id === ch.id && owned(ch)) applyPlan(ch, lastM);
    });
    banner(); paint();
    if (kind === 'took' || copied) { pending = true; queue(track); }       // la copie gardée ici part aussi vers le compte
  }

  /** Toutes les mesures (liste des chapitres, changement de mise en page). */
  async function measureAll() {
    const all = await texts.all();
    const out = new Map();
    for (const ch of host.chapters()) {
      const rec = all.get(ch.id);
      if (cur && ch.id === cur.id && view) { measureNow(); out.set(ch.id, lastM); continue; }
      if (rec && rec.doc) out.set(ch.id, P.measure(rec.doc, layout(), { title: ch.title }));
    }
    return out;
  }

  /** Les titres du chapitre ouvert, dans l'ordre. */
  function headings() {
    const out = [];
    view.state.doc.descendants((n, pos) => {
      if (n.type === N.heading && n.textContent.trim()) out.push({ pos, level: n.attrs.level, text: n.textContent.trim() });
      return !n.isTextblock && n.type !== N.table;
    });
    return out;
  }

  async function showChapters() {
    await flush();
    const ms = await measureAll();
    let words = 0;
    let pages = 0;
    const heads = cur ? headings().map((h, k) => `<button type="button" class="wr-head l${h.level}" onclick="writeDo('goto', ${k})">${esc(h.text)}</button>`).join('') : '';
    const rows = host.chapters().map((ch, i) => {
      const m = ms.get(ch.id);
      if (m) { words += m.words; pages += m.total; }
      return `<div class="wr-chrow"><button type="button" class="wr-ch${cur && ch.id === cur.id ? ' on' : ''}" onclick="writeDo('open', ${i})">
        <span class="wr-ch-t">${esc(ch.title)}</span>
        <span class="wr-ch-n">${m && m.words ? `${fmtInt(m.words)} mots · ${fmt1(m.pages)} p.` : 'Pas encore de texte'}</span></button>
        <button type="button" class="wr-btn" onclick="writeDo('rename', ${i})" aria-label="Renommer « ${esc(ch.title)} »" title="Renommer">${icon('pencil')}</button></div>${cur && ch.id === cur.id ? heads : ''}`;
    }).join('');
    $('wrChList').innerHTML = rows;
    // Un chapitre retiré du plan ne détruit jamais son texte : il reste ici, à rattacher ou à supprimer
    const ids = new Set(host.chapters().map(c => c.id));
    orphans = [...(await texts.all()).values()].filter(r => !ids.has(r.ch) && r.w > 0 && ID_RE.test(r.ch));
    $('wrOrphans').classList.toggle('hidden', !orphans.length);
    $('wrOrphanList').innerHTML = orphans.map((r, i) => `
      <div class="wr-ver">
        <div class="wr-ver-m"><strong>${esc(r.title || 'Texte sans titre')}</strong><span>${fmtInt(r.w)} mots · modifié le ${new Date(r.at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}</span></div>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('orphanBack', ${i})">Remettre dans le plan</button>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('orphanDrop', ${i})">Supprimer</button>
      </div>`).join('');
    $('wrChTotal').textContent = words ? `En tout : ${fmtInt(words)} mots, ${fmtInt(pages)} page${pages >= 2 ? 's' : ''} une fois les chapitres mis bout à bout.` : 'Un texte par chapitre de votre plan. Choisissez celui que vous écrivez.';
    openModal('wrChModal');
  }

  /* ---------- recherche ---------- */
  function query() { return new SearchQuery({ search: $('wrFindQ').value, replace: $('wrFindR').value, caseSensitive: false }); }
  function applyFind() {
    const q = query();
    view.dispatch(setSearchState(view.state.tr, q));
    let n = 0;
    if (q.valid) for (let r = q.findNext(view.state, 0); r && n < 999; r = q.findNext(view.state, r.to)) n++;
    $('wrFindN').textContent = !$('wrFindQ').value ? '' : n ? `${n} résultat${n > 1 ? 's' : ''}` : 'Aucun résultat';
  }

  /* ---------- demander un nom ---------- */
  /** Une petite fenêtre du site, avec une ligne à remplir. Renvoie ce qui est écrit, ou null si l'on referme sans répondre. */
  function ask({ title, value = '', hint = '', ok = 'Enregistrer' }) {
    return new Promise(resolve => {
      const box = $('wrAskModal');
      const input = $('wrAskV');
      let answer = null;
      $('wrAskH').textContent = title;
      $('wrAskHint').textContent = hint;
      $('wrAskOk').textContent = ok;
      input.value = value;
      $('wrAskForm').onsubmit = e => { e.preventDefault(); answer = input.value.trim(); closeModal('wrAskModal'); };
      openModal('wrAskModal');
      const seen = new MutationObserver(() => { if (box.classList.contains('hidden')) { seen.disconnect(); resolve(answer); } });
      seen.observe(box, { attributes: true, attributeFilter: ['class'] });
      input.focus();
      input.select();
    });
  }

  /* ---------- historique ---------- */
  let verPreview = null;
  let orphans = [];
  const when = t => new Date(t).toLocaleString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  async function showHistory() {
    await flush();
    const list = await texts.versions(cur.id);
    verPreview = null;
    $('wrVerView').classList.add('hidden');
    $('wrVerList').classList.remove('hidden');
    $('wrVerList').innerHTML = list.length ? list.map(v => `
      <div class="wr-ver">
        <div class="wr-ver-m"><strong>${esc(v.n || when(v.t))}</strong><span>${v.n ? when(v.t) + ' · ' : ''}${fmtInt(v.w)} mots · ${KIND_LABEL[v.k] || KIND_LABEL.auto}</span></div>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('verOpen', '${v.id}')">Voir</button>
      </div>`).join('') : '<p class="form-hint">Pas encore de version. Le Journal en garde une à chaque ouverture du chapitre, puis toutes les dix minutes d\'écriture. Vous pouvez aussi en nommer une vous-même.</p>';
    openModal('wrVerModal');
  }
  async function openVersion(id) {
    if (!/^[a-z0-9]{6,24}$/.test(id)) return;
    const doc = await texts.version(cur.id, id).catch(() => null);
    if (!doc) { toast('Cette version n\'est pas disponible sur cet appareil pour l\'instant.', 'warn'); return; }
    const v = (await texts.versions(cur.id)).find(x => x.id === id);
    verPreview = { id, doc };
    const c = P.count(doc);
    const diff = c.words - (lastM ? lastM.words : 0);
    $('wrVerList').classList.add('hidden');
    $('wrVerView').classList.remove('hidden');
    $('wrVerMeta').textContent = `${v && v.n ? v.n + ' · ' : ''}${v ? when(v.t) : ''} · ${fmtInt(c.words)} mots (${diff === 0 ? 'autant que' : `${fmtInt(Math.abs(diff))} de ${diff > 0 ? 'plus' : 'moins'} que`} le texte actuel)`;
    $('wrVerBody').innerHTML = P.toHtmlBody({ title: '', chapters: [{ title: '', doc }] });
  }

  /** Remplace le texte du chapitre sans que cela compte comme de l'écriture. */
  async function replaceText(json, kind) {
    if (locked) { toast('Ce chapitre n\'est pas modifiable ici pour l\'instant.', 'warn'); return false; }
    await flush();
    const ch = cur;
    await queue(async () => {
      await texts.snapshot(ch.id, kind);
      clearTimeout(saveT); clearTimeout(trackT);
      setDoc(json);
      dirty = false; pending = false;
      measureNow();
      await texts.save(ch.id, { doc: view.state.doc.toJSON(), w: lastM.words, c: lastM.chars, title: ch.title });
      await ensureBase(await texts.load(ch.id), true);
    });
    const had = planPages(ch);
    if (tracking() && undecided(ch.id) && (had < 0.05 || Math.abs(had - lastM.pages) <= Math.max(1, lastM.pages * 0.2))) { conf().own[ch.id] = true; host.saveConf(); }
    if (owned(ch)) applyPlan(ch, lastM);
    banner(); paint();
    pushNow(ch.id);
    return true;
  }

  /* ---------- import ---------- */
  let imported = null;
  async function readImport(file) {
    const name = file.name || '';
    const ext = (name.match(/\.([a-z0-9]+)$/i) || [])[1] || '';
    let r;
    try {
      if (/^docx$/i.test(ext)) r = await P.fromDocx(await file.arrayBuffer());
      else if (/^(md|markdown)$/i.test(ext)) r = P.fromMarkdown(await file.text());
      else if (/^(txt|text)$/i.test(ext) || file.type === 'text/plain') r = P.fromPlain(await file.text());
      else { toast('Formats lus ici : Word (.docx), Markdown (.md) et texte brut (.txt). Depuis un autre logiciel, enregistrez d\'abord votre texte en .docx.', 'warn', { duration: 8000 }); return; }
    } catch (e) {
      console.warn('Import :', e);
      toast('Ce fichier n\'a pas pu être lu. S\'il vient de Word, enregistrez-le de nouveau en .docx et réessayez.', 'warn', { duration: 8000 });
      return;
    }
    if (!r.content.length) { toast('Ce fichier ne contient pas de texte.', 'warn'); return; }
    const parts = P.asChapters(r.content);
    const one = P.asChapter(r.content);
    imported = { name, one, parts, lost: r.lost, plan: null };
    const words = P.count(one.doc).words;
    const lost = [];
    if (r.lost.images) lost.push(`${r.lost.images} image${r.lost.images > 1 ? 's' : ''} (non reprise${r.lost.images > 1 ? 's' : ''})`);
    $('wrImpInfo').innerHTML = `<strong>${esc(name)}</strong> : ${fmtInt(words)} mots.${lost.length ? ` À savoir : ${lost.join(', ')}.` : ''}`;
    // Plusieurs chapitres dans le fichier : chacun trouve le sien dans le plan, d'après son titre
    const named = parts.filter(p => p.title);
    let split = '';
    if (named.length >= 2) {
      const taken = new Set();
      imported.plan = parts.map(p => {
        const title = p.title || HEAD_PAGES;      // page de titre, résumé, remerciements… : ce qui précède le premier chapitre
        let best = null;
        let score = 0.6;
        for (const ch of host.chapters()) { if (taken.has(ch.id)) continue; const sc = titleScore(title, ch.title); if (sc > score) { best = ch; score = sc; } }
        if (best) taken.add(best.id);
        return { part: p, title, to: best ? best.id : null };
      });
      split = `<label class="wr-opt"><input type="radio" name="wrImpMode" value="split" checked /> <span><strong>Répartir entre mes chapitres</strong> (${named.length} titres trouvés)
        <span class="wr-opt-d">${imported.plan.map(x => `${esc(x.part.title || 'Avant le premier titre')} → ${x.to ? esc(chapterOf(x.to).title) : `<em>nouveau chapitre${x.part.title ? '' : ` «&nbsp;${HEAD_PAGES}&nbsp;»`}</em>`}`).join('<br>')}</span></span></label>`;
    }
    $('wrImpModes').innerHTML = `${split}
      <label class="wr-opt"><input type="radio" name="wrImpMode" value="replace"${split ? '' : ' checked'} /> <span><strong>Remplacer le texte de «&nbsp;${esc(cur.title)}&nbsp;»</strong><span class="wr-opt-d">Le texte actuel est d'abord gardé dans l'historique.</span></span></label>
      <label class="wr-opt"><input type="radio" name="wrImpMode" value="append" /> <span><strong>Ajouter à la fin de «&nbsp;${esc(cur.title)}&nbsp;»</strong></span></label>`;
    $('wrImpStep2').classList.remove('hidden');
  }

  async function applyImport() {
    if (!imported) return;
    const mode = (document.querySelector('input[name="wrImpMode"]:checked') || {}).value || 'replace';
    const imp = imported;
    imported = null;
    closeModal('wrImpModal');
    if (mode === 'split' && imp.plan) {
      const home = cur.id;
      let n = 0;
      for (const x of imp.plan) {
        const id = x.to || host.addChapter(x.title, null, !x.part.title);
        if (!id) continue;
        await openChapter(id);
        if (!cur || cur.id !== id || !(await replaceText(x.part.doc, 'import'))) continue;      // ouvert dans un autre onglet : laissé tel quel
        n++;
      }
      await openChapter(home);
      toast(`${n} chapitre${n > 1 ? 's' : ''} importé${n > 1 ? 's' : ''}. Rien n'est compté comme écrit aujourd'hui : le journal repart de là.`, 'success', { duration: 8000 });
      return;
    }
    const doc = mode === 'append' ? P.cleanDoc({ type: 'doc', content: [...view.state.doc.toJSON().content, ...imp.one.doc.content] }) : imp.one.doc;
    await replaceText(doc, 'import');
    toast('Texte importé. Rien n\'est compté comme écrit aujourd\'hui : le journal repart de là.', 'success', { duration: 8000 });
  }

  /* ---------- export ---------- */
  async function bookOf(scope) {
    await flush();
    if (scope !== 'all') return { title: '', chapters: [{ title: cur.title, doc: view.state.doc.toJSON() }] };
    const all = await texts.all();
    const chapters = [];
    for (const ch of host.chapters()) {
      const rec = all.get(ch.id);
      if (rec && rec.w > 0) chapters.push({ title: ch.title, doc: P.cleanDoc(rec.doc) });
    }
    return { title: host.bookTitle(), chapters };
  }

  async function exportAs(fmt) {
    const scope = (document.querySelector('input[name="wrExpScope"]:checked') || {}).value || 'one';
    const book = await bookOf(scope);
    if (!book.chapters.length) { toast('Il n\'y a pas encore de texte à exporter.', ''); return; }
    const name = scope === 'all' ? (host.bookTitle() || 'manuscrit') : cur.title;
    const L = layout();
    if (fmt === 'docx') ui.downloadBlob(new Blob([await P.toDocx(book, L)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }), P.fileName(name, 'docx'));
    else if (fmt === 'md') ui.downloadBlob(new Blob([P.toMarkdown(book)], { type: 'text/markdown;charset=utf-8' }), P.fileName(name, 'md'));
    else if (fmt === 'txt') ui.downloadBlob(new Blob([P.toText(book)], { type: 'text/plain;charset=utf-8' }), P.fileName(name, 'txt'));
    else if (fmt === 'html') ui.downloadBlob(new Blob([P.toHtml(book, L)], { type: 'text/html;charset=utf-8' }), P.fileName(name, 'html'));
    else if (fmt === 'print') {
      closeModal('wrExpModal');
      let box = $('wrPrint');
      if (!box) { box = document.createElement('div'); box.id = 'wrPrint'; document.body.appendChild(box); }
      box.innerHTML = `<style>${P.sheetCss(L, '#wrPrint')}</style>${P.toHtmlBody(book)}`;
      document.body.classList.add('wr-printing');
      const done = () => { document.body.classList.remove('wr-printing'); box.innerHTML = ''; window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      setTimeout(() => window.print(), 60);
      return;
    }
    closeModal('wrExpModal');
    toast('Fichier exporté.', 'success');
  }

  /* ---------- mise en page, stockage ---------- */
  function showLayout() {
    const L = layout();
    const opts = (list, v, fmt = x => x) => list.map(x => `<option value="${x}"${x === v ? ' selected' : ''}>${fmt(x)}</option>`).join('');
    $('wrLayFont').innerHTML = opts(P.FONTS, L.font);
    $('wrLaySize').innerHTML = opts(P.SIZES, L.size, x => `${x} points`);
    $('wrLayLine').innerHTML = opts(P.LINES, L.line, x => ({ 1: 'Simple', 1.15: '1,15', 1.5: '1,5', 2: 'Double' }[x]));
    $('wrLayMargin').innerHTML = opts(P.MARGINS, L.margin, x => `${String(x).replace('.', ',')} cm`);
    $('wrLayPara').value = L.para;
    $('wrLayAlign').checked = L.align === 'justify';
    $('wrLayTypo').checked = conf().typo !== false;
    openModal('wrLayModal');
  }
  async function saveLayout() {
    const before = JSON.stringify(layout());
    const typoBefore = conf().typo !== false;
    conf().layout = P.cleanLayout({ font: $('wrLayFont').value, size: Number($('wrLaySize').value), line: Number($('wrLayLine').value), margin: Number($('wrLayMargin').value), para: $('wrLayPara').value, align: $('wrLayAlign').checked ? 'justify' : 'left' }, host.kind());
    conf().typo = $('wrLayTypo').checked;
    host.saveConf();
    closeModal('wrLayModal');
    if (typoBefore !== conf().typo) { const json = view.state.doc.toJSON(); setDoc(json); }
    if (before === JSON.stringify(layout())) return;
    applyLayout();
    await relayout();
    toast('Mise en page appliquée. Les pages de votre plan suivent ; votre journal ne change pas.', 'success', { duration: 7000 });
  }

  /** La mise en page a changé : les pages de tous les chapitres suivent ; le journal, lui, ne bouge pas (pas un mot n'a été écrit). */
  async function relayout() {
    applyLayout();
    measureNow();               // la mesure en mémoire datait de l'ancienne mise en page : le suivi ne doit pas s'en servir
    await flush();
    const ch = cur;
    await queue(async () => {
      const rec = ch ? await texts.load(ch.id) : null;
      if (rec && rec.base && rec.base.d === host.today()) await rebaseLayout(rec.base, rec);
    });
    const ms = await measureAll();
    for (const c of host.chapters()) { const m = ms.get(c.id); if (m && owned(c)) applyPlan(c, m); }
    if (cur && ch && cur.id === ch.id && lastM) seenPages = lastM.solid;
    paint();
  }

  /** L'état de l'appli a changé sous l'éditeur (un autre appareil, un réglage) : l'écran se remet d'accord. */
  function refresh() {
    if (!view || !cur || !shown) return;
    const account = conf().store === 'account';
    if (account !== (texts.mode === 'account')) {
      texts.setMode(account ? 'account' : 'device').then(() => { if (account && cur) texts.watch(cur.id, onRemote); else texts.stopWatch(); }).catch(e => console.warn('Écrire :', e));
    }
    if (!chapterOf(cur.id)) { openChapter((host.chapters()[0] || {}).id); return; }     // le chapitre ouvert a quitté le plan
    const ch = chapterOf(cur.id);
    if (ch !== cur) { cur = ch; }                                                        // même chapitre, objet du plan renouvelé
    if ($('wrTitle').textContent !== cur.title) { $('wrChapT').textContent = cur.title; $('wrTitle').textContent = cur.title; lastM = null; }
    if (paintedLk !== layoutKey()) { lastM = null; relayout(); }
    banner(); paint();
  }

  function showStore(first = false) {
    const c = conf();
    const pick = c.store || 'account';
    document.querySelectorAll('input[name="wrStore"]').forEach(i => { i.checked = i.value === pick; });
    $('wrStoreFirst').classList.toggle('hidden', !first);
    $('wrStoreCancel').classList.toggle('hidden', first);
    openModal('wrStoreModal');
  }
  async function saveStore() {
    const c = conf();
    const next = (document.querySelector('input[name="wrStore"]:checked') || {}).value === 'device' ? 'device' : 'account';
    const prev = c.store;
    c.store = next;
    c.dev = host.dev;
    if (c.on === null && !host.linked()) c.on = true;
    host.saveConf();
    closeModal('wrStoreModal');
    if (next === 'account') {
      await texts.setMode('account', { all: prev !== 'account' });
      synced = false;
      if (prev !== 'account' && cur) await openChapter(cur.id);
      await texts.persist();
      if (prev) toast(host.online() ? 'Vos textes sont maintenant gardés dans votre compte, en plus de cet appareil.' : 'Vos textes partiront vers votre compte dès le retour du réseau.', 'success');
    } else {
      await texts.setMode('device');
      texts.stopWatch();
      const kept = await texts.persist();
      if (prev === 'account' && confirm('Retirer aussi vos textes de votre compte ?\n\nIls restent sur cet appareil. Sur vos autres appareils, ils ne seront plus mis à jour.')) {
        try { await texts.wipeCloud(); toast('Vos textes ont été retirés de votre compte. Ils restent sur cet appareil.', 'success'); } catch { toast('Vos textes n\'ont pas pu être retirés du compte pour l\'instant. Réessayez en ligne.', 'warn'); }
      } else if (prev) toast('Vos textes restent sur cet appareil seulement.', '');
      if (!kept) toast('Pensez à exporter régulièrement : un navigateur peut effacer ce qu\'il garde quand la place manque ou après une longue absence.', 'warn', { duration: 9000 });
    }
    banner();
  }

  /* ---------- actions (boutons de l'écran) ---------- */
  const ACTIONS = {
    retry: () => openChapter(cur.id, true),
    chapters: showChapters,
    open: i => { closeModal('wrChModal'); const ch = host.chapters()[Number(i)]; if (ch) openChapter(ch.id); },
    goto: k => {
      const h = headings()[Number(k)];
      closeModal('wrChModal');
      if (!h) return;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, h.pos + 1)));
      ready();
      bring(0);
    },
    rename: async i => {
      const ch = host.chapters()[Number(i)];
      if (!ch) return;
      const title = await ask({ title: 'Renommer le chapitre', value: ch.title });
      if (!title || !host.renameChapter(ch.id, title)) return;
      if (cur && cur.id === ch.id) { $('wrChapT').textContent = ch.title; $('wrTitle').textContent = ch.title; dirty = true; queue(saveLocal); }
      showChapters();
    },
    newChapter: async () => {
      const title = await ask({ title: 'Nouveau chapitre', hint: 'Il s\'ajoute à la fin de votre plan.', ok: 'Créer' });
      if (!title) return;
      const id = host.addChapter(title);
      closeModal('wrChModal');
      if (id) openChapter(id).then(() => view.focus());
    },
    orphanBack: i => {
      const r = orphans[Number(i)];
      if (!r) return;
      const id = host.addChapter(r.title || 'Chapitre retrouvé', r.ch);
      closeModal('wrChModal');
      if (id) openChapter(id).then(() => toast('Le chapitre est de nouveau dans votre plan, avec son texte.', 'success'));
    },
    orphanDrop: async i => {
      const r = orphans[Number(i)];
      if (!r || !confirm(`Supprimer définitivement ce texte de ${fmtInt(r.w)} mots et son historique ?\n\n« ${r.title || 'Texte sans titre'} »`)) return;
      await queue(() => texts.remove(r.ch));
      showChapters();
    },
    menu: () => { $('wrMenuStore').textContent = conf().store === 'device' ? 'Sur cet appareil seulement' : 'Dans mon compte'; $('wrMenuSrc').textContent = tracking() ? 'Ce que j\'écris ici' : host.linked() ? 'Mon document lié' : 'Mes saisies à la main'; openModal('wrMenuModal'); },
    find: on => {
      findOpen = on !== false;
      $('wrFind').classList.toggle('hidden', !findOpen);
      closeModal('wrMenuModal');
      if (findOpen) { const sel = view.state.doc.textBetween(view.state.selection.from, view.state.selection.to, ' '); if (sel && sel.length < 80) $('wrFindQ').value = sel; applyFind(); $('wrFindQ').focus(); $('wrFindQ').select(); }
      else { $('wrFindQ').value = ''; applyFind(); view.focus(); }
    },
    findNext: () => { findNext(view.state, view.dispatch); },
    findPrev: () => { findPrev(view.state, view.dispatch); },
    replaceOne: () => { replaceNext(view.state, view.dispatch); applyFind(); },
    replaceAll: () => { replaceAll(view.state, view.dispatch); applyFind(); },
    note: i => {
      let n = -1;
      let at = -1;
      view.state.doc.descendants((node, pos) => { if (node.type === N.footnote && ++n === Number(i)) at = pos; return at < 0; });
      if (at >= 0) { view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)).scrollIntoView()); }
    },
    history: () => { closeModal('wrMenuModal'); showHistory(); },
    verOpen: openVersion,
    verBack: () => { verPreview = null; $('wrVerView').classList.add('hidden'); $('wrVerList').classList.remove('hidden'); },
    verRestore: async () => {
      if (!verPreview) return;
      const doc = verPreview.doc;
      closeModal('wrVerModal');
      await replaceText(doc, 'restore');
      toast('Version restaurée. Le texte d\'avant est gardé dans l\'historique.', 'success', { duration: 7000 });
    },
    verName: async () => {
      if (!verPreview) return;
      const id = verPreview.id;
      const name = await ask({ title: 'Nommer cette version', hint: 'Par exemple « Envoyé à ma direction ».' });
      if (name === null) return;
      await queue(() => texts.renameVersion(cur.id, id, name));
      pending = true; queue(track);
      showHistory();
    },
    verDelete: async () => {
      if (!verPreview || !confirm('Supprimer cette version de l\'historique ?')) return;
      const id = verPreview.id;
      await queue(() => texts.removeVersion(cur.id, id));
      pending = true; queue(track);
      showHistory();
    },
    keep: async () => {
      closeModal('wrMenuModal');
      const name = await ask({ title: 'Garder cette version', hint: 'Un nom aide à la retrouver, par exemple « Avant relecture ».', ok: 'Garder' });
      if (name === null) return;
      await flush();
      let v = null;
      await queue(async () => { v = await texts.snapshot(cur.id, 'named', name.trim() || 'Version gardée'); });
      pending = true; queue(track);
      toast(v ? 'Version gardée dans l\'historique.' : 'Il n\'y a pas encore de texte à garder.', v ? 'success' : '');
    },
    import: () => { closeModal('wrMenuModal'); imported = null; $('wrImpFile').value = ''; $('wrImpStep2').classList.add('hidden'); openModal('wrImpModal'); },
    importFile: () => { const f = $('wrImpFile').files[0]; if (f) readImport(f); },
    importGo: applyImport,
    export: () => { closeModal('wrMenuModal'); openModal('wrExpModal'); },
    exportAs,
    layout: () => { closeModal('wrMenuModal'); showLayout(); },
    layoutSave: saveLayout,
    store: () => { closeModal('wrMenuModal'); showStore(false); },
    storeSave: saveStore,
    source: async on => {
      closeModal('wrMenuModal');
      if (on === undefined) {       // depuis le menu : on bascule
        on = !tracking();
        if (on && host.linked() && !confirm(`Suivre ce que vous écrivez ici ?\n\nVotre document « ${host.linked()} » ne sera plus relu : les pages de votre plan viendront des textes écrits dans le Journal.`)) return;
      }
      conf().on = on === true;
      if (!conf().on) toast('Votre suivi reste comme avant. Vous pouvez écrire ici librement : rien n\'est compté.', '', { duration: 7000 });
      else toast('Le Journal suit maintenant ce que vous écrivez ici.', 'success');
      host.saveConf();
      await queue(async () => { const rec = await texts.load(cur.id); if (rec) await ensureBase(rec, true); });
      pending = true; queue(track);
      banner(); paint();
    },
    own: async how => {
      const ch = cur;
      const yes = how === 'add' || how === 'only';
      host.keepPages(ch.id, how === 'add');
      conf().own[ch.id] = yes;
      host.saveConf();
      // « add » : les pages déjà notées restent acquises et ce texte s'y ajoute ; ce qui a été écrit ici aujourd'hui est
      // donc bien du neuf, et entre au journal. « only » : ce texte EST le chapitre déjà compté (souvent un texte apporté
      // d'ailleurs) : rien de ce qu'il contient ne compte comme écrit aujourd'hui, le journal repart de là.
      await queue(async () => { const rec = await texts.load(ch.id); if (rec) await ensureBase(rec, how !== 'add'); });
      if (yes) { pending = true; await queue(track); }
      banner(); paint();
      toast(how === 'add' ? 'Ce que vous écrivez ici s\'ajoute maintenant à vos pages.' : how === 'only' ? 'Ce chapitre est maintenant compté d\'après le texte écrit ici.' : 'Vos pages restent comme vous les aviez notées. Ce texte n\'est pas compté.', yes ? 'success' : '');
    },
    focus: on => {
      closeModal('wrMenuModal');
      const next = on === undefined ? !document.body.classList.contains('wr-focus') : on === true;
      document.body.classList.toggle('wr-focus', next);
      if (next) toast('Mode concentration. Échap pour en sortir.', '');
      view.focus();
      requestAnimationFrame(drawMarks);
    },
  };
  function act(name, ...args) { const fn = ACTIONS[name]; if (fn && (view || name === 'storeSave')) return fn(...args); return undefined; }

  /* ---------- cycle de vie ---------- */
  let started = null;
  /** Affiche l'onglet « Écrire ». */
  function show(root) {
    shown = true;
    if (!started) {
      started = (async () => {
        mount(root);
        makeView();
        await texts.open();
        await texts.setMode(conf().store === 'account' ? 'account' : 'device');
      })();
    }
    return started.then(async () => {
      const c = conf();
      if (c.on === null && !host.linked() && c.store) { c.on = true; host.saveConf(); }
      let last = null;
      try { last = localStorage.getItem(lastKey); } catch { /* ignoré */ }
      // Pas encore de plan : on écrit quand même. Le premier chapitre se crée tout seul (à renommer quand on veut).
      if (!host.chapters().length) host.addChapter('Chapitre 1');
      if (!cur || !chapterOf(cur.id)) {
        const first = !cur;
        await openChapter(chapterOf(last) ? last : (host.chapters()[0] || {}).id);
        if (first) queue(catchUp);
      } else { refresh(); arrive(); ready(); }
      if (!c.store) showStore(true);
    });
  }

  function hide() {
    if (!shown) return Promise.resolve();
    shown = false;
    document.body.classList.remove('wr-focus');
    return flush();
  }

  /** Les textes ont changé sous l'éditeur (sauvegarde restaurée) : le chapitre ouvert est relu. */
  function reload() { return cur && view ? openChapter(cur.id) : Promise.resolve(); }

  /** Le compte se ferme : plus rien ne s'enregistre, plus rien n'écoute. */
  function destroy() {
    shown = false;
    clearTimeout(saveT); clearTimeout(trackT); clearTimeout(paintT); clearTimeout(countT);
    texts.stopWatch();
    unlockChapter();
    ac.abort();
    if (ro) { ro.disconnect(); ro = null; }
    cur = null;
    if (view) { view.destroy(); view = null; }
    document.body.classList.remove('wr-focus', 'wr-printing');
    const st = $('wrSheetCss');
    if (st) st.remove();
  }

  return { show, hide, flush, sent, act, reload, refresh, destroy, get current() { return cur ? cur.id : null; } };
}

/* ------------------------------------------------------------
   FENÊTRES
------------------------------------------------------------ */
const MODALS = `
<div class="modal-overlay hidden" id="wrChModal" role="dialog" aria-modal="true" aria-labelledby="wrChH">
  <div class="modal">
    <h2 id="wrChH">Mes chapitres</h2>
    <div class="wr-chlist" id="wrChList"></div>
    <p class="form-hint" id="wrChTotal"></p>
    <div class="hidden" id="wrOrphans">
      <p class="form-label">Textes dont le chapitre n'est plus dans le plan</p>
      <div class="wr-verlist" id="wrOrphanList"></div>
    </div>
    <div class="modal-actions">
      <button type="button" class="btn btn-neutral" onclick="writeDo('newChapter')">Nouveau chapitre</button>
      <span class="spacer"></span>
      <button type="button" class="btn btn-primary" onclick="closeModal('wrChModal')">Fermer</button>
    </div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrMenuModal" role="dialog" aria-modal="true" aria-labelledby="wrMenuH">
  <div class="modal modal-sheet">
    <h2 id="wrMenuH">Mon texte</h2>
    <div class="wr-menu">
      <button type="button" onclick="writeDo('history')">Historique des versions<span>Revoir ou reprendre un état précédent</span></button>
      <button type="button" onclick="writeDo('keep')">Garder cette version<span>Lui donner un nom pour la retrouver</span></button>
      <button type="button" onclick="writeDo('find', true)">Rechercher et remplacer</button>
      <button type="button" onclick="writeDo('import')">Importer un texte<span>Word, Markdown ou texte brut</span></button>
      <button type="button" onclick="writeDo('export')">Exporter<span>Word, PDF, Markdown, HTML, texte brut</span></button>
      <button type="button" onclick="writeDo('layout')">Mise en page<span>Police, interligne, marges</span></button>
      <button type="button" onclick="writeDo('focus')">Mode concentration<span>Le texte seul à l'écran</span></button>
      <button type="button" onclick="writeDo('store')">Où sont gardés mes textes<span id="wrMenuStore"></span></button>
      <button type="button" onclick="writeDo('source')">D'où vient mon suivi<span id="wrMenuSrc"></span></button>
    </div>
    <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn btn-neutral" onclick="closeModal('wrMenuModal')">Fermer</button></div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrVerModal" role="dialog" aria-modal="true" aria-labelledby="wrVerH">
  <div class="modal">
    <h2 id="wrVerH">Historique des versions</h2>
    <div class="wr-verlist" id="wrVerList"></div>
    <div class="hidden" id="wrVerView">
      <p class="modal-sub" id="wrVerMeta"></p>
      <div class="wr-verbody" id="wrVerBody" tabindex="0" aria-label="Texte de cette version"></div>
      <div class="modal-actions">
        <button type="button" class="btn btn-neutral" onclick="writeDo('verBack')">Retour</button>
        <button type="button" class="btn btn-neutral" onclick="writeDo('verName')">Nommer</button>
        <button type="button" class="btn btn-neutral" onclick="writeDo('verDelete')">Supprimer</button>
        <span class="spacer"></span>
        <button type="button" class="btn btn-primary" onclick="writeDo('verRestore')">Restaurer cette version</button>
      </div>
    </div>
    <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn btn-neutral" onclick="closeModal('wrVerModal')">Fermer</button></div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrImpModal" role="dialog" aria-modal="true" aria-labelledby="wrImpH">
  <div class="modal">
    <h2 id="wrImpH">Importer un texte</h2>
    <p class="modal-sub">Reprenez ici un texte déjà écrit ailleurs. Le fichier est lu sur votre appareil.</p>
    <div class="form-group">
      <label class="form-label" for="wrImpFile">Fichier Word (.docx), Markdown (.md) ou texte (.txt)</label>
      <input type="file" id="wrImpFile" class="form-control" accept=".docx,.md,.markdown,.txt,text/plain" onchange="writeDo('importFile')" />
    </div>
    <div class="hidden" id="wrImpStep2">
      <p class="form-hint" id="wrImpInfo"></p>
      <div class="wr-opts" id="wrImpModes" role="radiogroup" aria-label="Où mettre ce texte"></div>
      <p class="form-hint">Les titres, le gras, l'italique, les listes, les tableaux, les citations et les notes de bas de page sont repris. Un import ne compte pas comme des pages écrites aujourd'hui.</p>
    </div>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" onclick="closeModal('wrImpModal')">Annuler</button>
      <button type="button" class="btn btn-primary" onclick="writeDo('importGo')">Importer</button>
    </div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrExpModal" role="dialog" aria-modal="true" aria-labelledby="wrExpH">
  <div class="modal">
    <h2 id="wrExpH">Exporter</h2>
    <div class="wr-opts" role="radiogroup" aria-label="Quoi exporter">
      <label class="wr-opt"><input type="radio" name="wrExpScope" value="one" checked /> <span><strong>Ce chapitre</strong></span></label>
      <label class="wr-opt"><input type="radio" name="wrExpScope" value="all" /> <span><strong>Tout le manuscrit</strong><span class="wr-opt-d">Les chapitres dans l'ordre du plan, chacun sur une nouvelle page.</span></span></label>
    </div>
    <div class="wr-menu">
      <button type="button" onclick="writeDo('exportAs', 'docx')">Word (.docx)<span>Titres, notes de bas de page et numéros de page compris</span></button>
      <button type="button" onclick="writeDo('exportAs', 'print')">PDF ou impression<span>Choisissez « Enregistrer au format PDF » ; les notes sont regroupées en fin de chapitre</span></button>
      <button type="button" onclick="writeDo('exportAs', 'md')">Markdown (.md)</button>
      <button type="button" onclick="writeDo('exportAs', 'html')">Page web (.html)</button>
      <button type="button" onclick="writeDo('exportAs', 'txt')">Texte brut (.txt)</button>
    </div>
    <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn btn-neutral" onclick="closeModal('wrExpModal')">Fermer</button></div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrLayModal" role="dialog" aria-modal="true" aria-labelledby="wrLayH">
  <div class="modal">
    <h2 id="wrLayH">Mise en page</h2>
    <p class="modal-sub">Les pages sont comptées sur une feuille A4 mise en page ainsi, la même sur tous vos appareils et dans le fichier Word exporté.</p>
    <div class="wr-grid">
      <div class="form-group"><label class="form-label" for="wrLayFont">Police</label><select id="wrLayFont" class="form-control"></select></div>
      <div class="form-group"><label class="form-label" for="wrLaySize">Corps</label><select id="wrLaySize" class="form-control"></select></div>
      <div class="form-group"><label class="form-label" for="wrLayLine">Interligne</label><select id="wrLayLine" class="form-control"></select></div>
      <div class="form-group"><label class="form-label" for="wrLayMargin">Marges</label><select id="wrLayMargin" class="form-control"></select></div>
      <div class="form-group"><label class="form-label" for="wrLayPara">Paragraphes</label>
        <select id="wrLayPara" class="form-control"><option value="space">Séparés par un espace</option><option value="indent">Avec un alinéa (roman, essai)</option></select></div>
    </div>
    <label class="wr-check"><input type="checkbox" id="wrLayAlign" /> <span>Texte justifié</span></label>
    <label class="wr-check"><input type="checkbox" id="wrLayTypo" /> <span>Typographie française pendant la frappe (« guillemets », espaces insécables, apostrophes)</span></label>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" onclick="closeModal('wrLayModal')">Annuler</button>
      <button type="button" class="btn btn-primary" onclick="writeDo('layoutSave')">Appliquer</button>
    </div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrStoreModal" role="dialog" aria-modal="true" aria-labelledby="wrStoreH">
  <div class="modal">
    <h2 id="wrStoreH">Où garder vos textes&nbsp;?</h2>
    <p class="modal-sub" id="wrStoreFirst">Avant d'écrire, un seul choix. Vous pourrez en changer quand vous voulez, depuis le menu de l'éditeur.</p>
    <div class="wr-opts" role="radiogroup" aria-label="Où garder vos textes">
      <label class="wr-opt"><input type="radio" name="wrStore" value="account" /> <span><strong>Dans mon compte</strong> (recommandé)
        <span class="wr-opt-d">Vos textes vous suivent sur tous vos appareils et restent à l'abri si celui-ci tombe en panne. Aucun autre membre n'y a accès.</span></span></label>
      <label class="wr-opt"><input type="radio" name="wrStore" value="device" /> <span><strong>Sur cet appareil seulement</strong>
        <span class="wr-opt-d">Rien n'est envoyé. En contrepartie, vos textes n'existent que dans ce navigateur : il peut les effacer (ménage automatique, données du site supprimées). Exportez-les régulièrement, et évitez ce choix sur un ordinateur partagé.</span></span></label>
    </div>
    <p class="form-hint">Dans les deux cas, vos textes ne sont montrés à personne, et la promo ne les voit jamais. <button type="button" class="link-btn" onclick="openPrivacy()">Confidentialité</button></p>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" id="wrStoreCancel" onclick="closeModal('wrStoreModal')">Annuler</button>
      <button type="button" class="btn btn-primary" onclick="writeDo('storeSave')">Valider</button>
    </div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrAskModal" role="dialog" aria-modal="true" aria-labelledby="wrAskH">
  <form class="modal" id="wrAskForm">
    <h2 id="wrAskH"></h2>
    <input type="text" class="form-control" id="wrAskV" maxlength="160" autocomplete="off" aria-labelledby="wrAskH" aria-describedby="wrAskHint" />
    <p class="form-hint" id="wrAskHint"></p>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" onclick="closeModal('wrAskModal')">Annuler</button>
      <button type="submit" class="btn btn-primary" id="wrAskOk"></button>
    </div>
  </form>
</div>`;
