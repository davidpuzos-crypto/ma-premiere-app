/* ============================================================
   LE TEXTE DANS L'ÉDITEUR — ce qu'il peut contenir et les commandes qui le changent (write.js, toolbar.js)
   Le schéma est celui de ProseMirror, sur le même arbre que paper.js, sauf les citations : du texte marqué dans un texte
   enregistré, un seul bloc ici (cites.js). Les tableaux ont leur module (tables.js), les images aussi (figures.js), ce
   qui est collé passe d'abord par paste.js.

   Ce qui vient d'ailleurs par le presse-papiers n'apporte ni police ni taille : le texte prend celles de la page. Seuls
   les attributs data-… que l'éditeur écrit lui-même (ou que paste.js pose) sont relus.
============================================================ */
import {
  Schema, TextSelection, NodeSelection, CellSelection, wrapIn, lift, wrapInList, liftListItem, sinkListItem, splitListItem,
  splitBlock, createParagraphNear, liftEmptyBlock, chainCommands, InputRule, wrappingInputRule, textblockTypeInputRule, closeHistory,
} from './vendor/prosemirror/pm.js';
import * as P from './paper.js';
import { tableNodes } from './tables.js';
import { figureNode } from './figures.js';
import { citeNode, citeMark, citesToNodes } from './cites.js';

const NBSP = '\u00A0';
const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;

/* ------------------------------------------------------------
   SCHÉMA
------------------------------------------------------------ */
/** Centré ou à droite : repris d'où qu'il vienne. À gauche ou justifié : seulement si c'est un choix fait ici (data-a). */
const alignOf = dom => { const a = dom.style ? dom.style.textAlign : ''; const own = dom.dataset ? dom.dataset.a : ''; return own === 'left' || own === 'justify' ? own : a === 'center' || a === 'right' ? a : null; };
const indOf = dom => Math.max(0, Math.min(P.MAX_IND, Math.round(Number(dom.dataset && dom.dataset.i)) || 0));
const blockDom = ({ align, ind, bib }) => {
  const css = [align && `text-align:${align}`, ind && `margin-left:min(${P.INDENT * ind}pt,${8 * ind}%)`].filter(Boolean).join(';');
  return { ...(css ? { style: css } : {}), ...(align === 'left' || align === 'justify' ? { 'data-a': align } : {}), ...(ind ? { 'data-i': ind } : {}), ...(bib ? { class: 'bib', 'data-bib': 1 } : {}) };
};
const spanMark = (key, attr, ok, css) => ({
  attrs: { [attr]: {} },
  parseDOM: [{ tag: `span[data-${key}]`, getAttrs: dom => { const v = ok(dom.dataset[key]); return v ? { [attr]: v } : false; } }],
  toDOM: m => ['span', { [`data-${key}`]: m.attrs[attr], style: css(m.attrs[attr]) }, 0],
});

export const schema = new Schema({
  nodes: {
    doc: { content: '(block | table | figure)+' },
    ...tableNodes,
    ...figureNode,
    ...citeNode,
    paragraph: {
      content: 'inline*', group: 'block', attrs: { align: { default: null }, ind: { default: 0 }, bib: { default: false } },      // bib : une entrée de la bibliographie automatique
      parseDOM: [{ tag: 'p', getAttrs: dom => ({ align: alignOf(dom), ind: indOf(dom), bib: !!(dom.dataset && dom.dataset.bib) }) }],
      toDOM: n => ['p', blockDom(n.attrs), 0],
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
      toDOM: n => ['h' + (n.attrs.level + 1), { 'data-l': n.attrs.level, ...(n.attrs.id ? { 'data-sid': n.attrs.id } : {}), ...blockDom(n.attrs) }, 0],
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
    footnote: { group: 'inline', content: '(text | citation)*', inline: true, atom: true, parseDOM: [{ tag: 'span.wr-fn' }], toDOM: () => ['span', { class: 'wr-fn' }, 0] },
  },
  marks: {
    link: {
      attrs: { href: {} }, inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: dom => { const href = P.safeHref(dom.getAttribute('href')); return href ? { href } : false; } }],
      toDOM: m => ['a', { href: m.attrs.href, rel: 'noopener noreferrer nofollow', target: '_blank' }, 0],
    },
    font: spanMark('font', 'name', v => P.FONTS.includes(v) && v, v => `font-family:${P.fontStack(v).replace(/"/g, '\'')}`),
    size: spanMark('z', 'z', v => { const z = Math.round(Number(v) * 2) / 2; return z >= 6 && z <= 72 && z; }, v => `font-size:${v}pt`),
    color: spanMark('c', 'c', v => P.inkOf6(v), v => `color:#${v}`),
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
    highlight: {
      attrs: { color: { default: null } },
      parseDOM: [{ tag: 'mark', getAttrs: dom => ({ color: P.HILITES.some(h => h[0] && h[0] === dom.dataset.hl) ? dom.dataset.hl : null }) }],
      toDOM: m => ['mark', m.attrs.color ? { 'data-hl': m.attrs.color, style: `background:#${P.HILITES.find(h => h[0] === m.attrs.color)[2]}` } : {}, 0],
    },
    // Demandées par des styles de citation ; de l'extérieur, le presse-papiers n'en apporte pas
    smallcaps: { parseDOM: [{ tag: 'span[data-sc]' }], toDOM: () => ['span', { 'data-sc': 1, style: 'font-variant:small-caps' }, 0] },
    ...citeMark,
  },
});
export const N = schema.nodes;
export const M = schema.marks;

/** Un texte enregistré → un document de l'éditeur (jamais d'erreur : au pire, une page blanche). */
export function toNode(json) {
  const doc = P.cleanDoc(json);
  try { return schema.nodeFromJSON(citesToNodes(doc)); } catch (e) { console.warn('Écrire : citations illisibles', e); }
  try { return schema.nodeFromJSON(doc); } catch (e) { console.warn('Écrire : texte illisible', e); return schema.nodeFromJSON(P.emptyDoc()); }
}

/* ------------------------------------------------------------
   OÙ L'ON EST
------------------------------------------------------------ */
/** Cette mise en forme est-elle en place : sur tous les mots sélectionnés (les blancs ne comptent pas), ou pour la suite de la frappe. */
export const markActive = (state, type) => {
  const { $from, empty, ranges } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks || $from.marks());
  let seen = false;
  let all = true;
  for (const r of ranges) {
    state.doc.nodesBetween(r.$from.pos, r.$to.pos, (n, pos) => {
      if (!n.isText) return all && n.type !== N.footnote;
      if (!n.text.slice(Math.max(0, r.$from.pos - pos), r.$to.pos - pos).trim()) return false;
      seen = true;
      if (!type.isInSet(n.marks)) all = false;
      return false;
    });
  }
  return seen && all;
};
export const ancestor = ($pos, type) => { for (let d = $pos.depth; d > 0; d--) if ($pos.node(d).type === type) return d; return 0; };
const inTable = $pos => $pos.depth > 0 && $pos.node(1).type === N.table;

/** Le style du bloc où se trouve le curseur : 'p' | 'h1' | 'h2' | 'h3' | 'quote'. */
export function blockStyle(state) {
  const { $from } = state.selection;
  if ($from.parent.type === N.heading) return 'h' + $from.parent.attrs.level;
  return ancestor($from, N.blockquote) ? 'quote' : 'p';
}

/** L'alignement réel du bloc où se trouve le curseur ; base : celui de la mise en page. */
export function alignAt(state, base) {
  const { $from } = state.selection;
  const { parent } = $from;
  return parent.attrs.align || (parent.type === N.heading || inTable($from) ? 'left' : parent.type === N.figure ? 'center' : base);
}

/** La police et la taille qu'a ce texte sans rien de réglé à la main ; S : la feuille (paper.sheetOf). */
function plainFace($pos, S) {
  const parent = $pos.parent.type === N.citation ? $pos.node(-1) : $pos.parent;
  const z = parent.type === N.heading ? S['h' + parent.attrs.level].z : parent.type === N.figure ? S.caption.z : parent.type === N.footnote ? S.note.z
    : inTable($pos) ? S.cell.z : ancestor($pos, N.blockquote) ? S.quote.z : S.body.z;
  return { font: S.font, size: z };
}
const FACE_KEY = { font: 'name', size: 'z' };
const faceIn = (marks, what) => { const m = M[what].isInSet(marks); return m ? m.attrs[FACE_KEY[what]] : null; };

/** La police ('font') ou la taille ('size') là où l'on est ; '' quand la sélection en mélange plusieurs. */
export function faceAt(state, what, S) {
  const { $from, empty, ranges } = state.selection;
  if (empty || (state.selection instanceof NodeSelection && state.selection.node.type !== N.citation)) return ($from.parent.isTextblock && faceIn(state.storedMarks || $from.marks(), what)) || plainFace($from, S)[what];
  let seen = null;
  let mixed = false;
  for (const r of ranges) {
    state.doc.nodesBetween(r.$from.pos, r.$to.pos, (n, pos) => {
      if (mixed) return false;
      if (!n.isText) return n.type !== N.footnote;
      const v = faceIn(n.marks, what) || plainFace(state.doc.resolve(pos), S)[what];
      if (seen !== null && seen !== v) mixed = true;
      seen = v;
      return false;
    });
  }
  return mixed ? '' : seen || plainFace($from, S)[what];
}

/** Le passage qui porte cette marque autour du curseur : { from, to, mark } ou null. */
function runAt(state, type) {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock) return null;
  const mark = type.isInSet($from.marks());
  if (!mark) return null;
  const runs = [];              // les morceaux qui la portent et se suivent ; une note ou une citation y est tout entière ou pas du tout
  $from.parent.forEach((n, a) => {
    if (!mark.isInSet(n.marks)) return;
    const last = runs[runs.length - 1];
    if (last && last.b === a) last.b += n.nodeSize; else runs.push({ a, b: a + n.nodeSize });
  });
  const run = runs.find(({ a, b }) => a <= $from.parentOffset && $from.parentOffset <= b);
  return run ? { from: $from.start() + run.a, to: $from.start() + run.b, mark } : null;
}

/** Le lien sous le curseur ou dans la sélection : { from, to, href } ou null. */
export function linkAt(state) {
  const { empty, from, to } = state.selection;
  if (state.selection instanceof CellSelection || state.selection instanceof NodeSelection) return null;
  if (!empty) { let href = ''; state.doc.nodesBetween(from, to, n => { const m = M.link.isInSet(n.marks); if (m && !href) href = m.attrs.href; }); return { from, to, href }; }
  const run = runAt(state, M.link);
  return run ? { from: run.from, to: run.to, href: run.mark.attrs.href } : null;
}

/* ------------------------------------------------------------
   COMMANDES
------------------------------------------------------------ */
/** Les paragraphes et les titres de la sélection changent de nature. Une image au milieu reste une image. */
const setBlocks = (type, attrs = {}) => (state, dispatch) => {
  const tr = state.tr;
  eachBlock(tr, (node, pos) => {
    if (node.type === type && (!attrs.level || node.attrs.level === attrs.level)) return;       // déjà en place : un titre garde le lien avec sa sous-partie
    tr.setBlockType(pos + 1, pos + 1, type, { align: node.attrs.align, ...attrs });
  });
  if (dispatch && tr.docChanged) dispatch(tr.scrollIntoView());
  return tr.docChanged;
};

export function setStyle(style) {
  return (state, dispatch, view) => {
    if (state.selection.$from.parent.type === N.figure || inTable(state.selection.$from) || (state.selection instanceof NodeSelection && state.selection.node.type === N.figure)) return false;
    if (!dispatch) return true;
    const run = cmd => cmd(view.state, view.dispatch);
    // Sortir d'une citation avant de changer de style
    for (let i = 0; i < 4 && ancestor(view.state.selection.$from, N.blockquote); i++) if (!run(lift)) break;
    if (style === 'quote') { run(setBlocks(N.paragraph)); run(wrapIn(N.blockquote)); }
    else if (style === 'p') run(setBlocks(N.paragraph));
    else run(setBlocks(N.heading, { level: Number(style[1]) }));
    return true;
  };
}

export function toggleList(type) {
  return (state, dispatch) => {
    const { $from } = state.selection;
    const d = Math.max(ancestor($from, N.bullet_list), ancestor($from, N.ordered_list));
    if (d && $from.node(d).type === type) return liftListItem(N.list_item)(state, dispatch);
    if (d) { if (dispatch) dispatch(state.tr.setNodeMarkup($from.before(d), type, type === N.ordered_list ? { order: 1 } : null)); return true; }
    return wrapInList(type)(state, dispatch);
  };
}

/** Chaque paragraphe et chaque titre touchés par la sélection (dans un tableau : ceux des cellules sélectionnées). */
function eachBlock(tr, fn) {
  for (const r of tr.selection.ranges) {
    tr.doc.nodesBetween(r.$from.pos, r.$to.pos, (node, pos) => { if (node.type === N.paragraph || node.type === N.heading) fn(node, pos); });
  }
}

/** align : 'left' | 'center' | 'right' | 'justify' ; base : l'alignement de la mise en page, qui ne s'inscrit pas dans le texte. */
export const setAlign = (align, base) => (state, dispatch) => {
  const tr = state.tr;
  eachBlock(tr, (node, pos) => {
    const own = node.type === N.heading || inTable(state.doc.resolve(pos)) ? 'left' : base;
    const next = align === own ? null : align;
    if (node.attrs.align !== next) tr.setNodeAttribute(pos, 'align', next);
  });
  if (dispatch && tr.docChanged) dispatch(tr);
  return true;
};

/** Un cran de retrait en plus ou en moins : la liste où l'on est, sinon les paragraphes du texte. */
export const indent = by => (state, dispatch) => {
  if (ancestor(state.selection.$from, N.list_item)) return (by > 0 ? sinkListItem : liftListItem)(N.list_item)(state, dispatch);
  const tr = state.tr;
  eachBlock(tr, (node, pos) => {
    if (node.type !== N.paragraph || state.doc.resolve(pos).depth) return;
    const next = Math.max(0, Math.min(P.MAX_IND, node.attrs.ind + by));
    if (next !== node.attrs.ind) tr.setNodeAttribute(pos, 'ind', next);
  });
  if (!tr.docChanged) return false;
  if (dispatch) dispatch(tr);
  return true;
};

/*
 * La mise en forme des mots (gras, police, taille, couleur…) suit une seule règle : ce qui est sélectionné change, et rien
 * d'autre. Sans sélection, le texte déjà écrit ne bouge pas : c'est la suite de la frappe qui la prend.
 */

/** Met ou enlève une mise en forme. Une partie des mots sélectionnés l'a déjà : tous la prennent. */
export const toggle = type => (state, dispatch) => {
  const { empty, ranges, $cursor } = state.selection;
  if (empty && !$cursor) return false;
  const on = markActive(state, type);
  const tr = state.tr;
  if (empty) { if (on) tr.removeStoredMark(type); else tr.addStoredMark(type.create()); }
  else for (const { $from, $to } of ranges) {
    if (on) { tr.removeMark($from.pos, $to.pos, type); continue; }
    // Les blancs au bord n'en sont pas : un double clic prend souvent l'espace qui suit le mot
    const head = $from.nodeAfter && $from.nodeAfter.isText ? /^\s*/.exec($from.nodeAfter.text)[0].length : 0;
    const tail = $to.nodeBefore && $to.nodeBefore.isText ? /\s*$/.exec($to.nodeBefore.text)[0].length : 0;
    const whole = $from.pos + head >= $to.pos - tail;
    tr.addMark($from.pos + (whole ? 0 : head), $to.pos - (whole ? 0 : tail), type.create());
  }
  if (dispatch) dispatch(tr);
  return true;
};

/** Une police ou une taille ; revenir à celle de la page ne laisse aucune marque. S : la feuille (paper.sheetOf). */
export const setFace = (what, value, S) => (state, dispatch) => {
  const { empty, ranges, $from } = state.selection;
  const mark = M[what].create({ [FACE_KEY[what]]: value });
  const tr = state.tr;
  if (empty) { if (plainFace($from, S)[what] === value) tr.removeStoredMark(M[what]); else tr.addStoredMark(mark); }
  else for (const r of ranges) {
    state.doc.nodesBetween(r.$from.pos, r.$to.pos, (n, pos) => {
      if (!n.isText && n.type !== N.citation) return n.type !== N.footnote;
      const a = Math.max(r.$from.pos, pos);
      const b = Math.min(r.$to.pos, pos + n.nodeSize);
      tr.removeMark(a, b, M[what]);
      if (plainFace(state.doc.resolve(pos), S)[what] !== value) tr.addMark(a, b, mark);
      return false;
    });
  }
  if (dispatch) dispatch(tr);
  return true;
};

/** Entrée : la mise en forme en cours continue au paragraphe suivant, sauf après un titre (et un lien s'arrête là). */
const keepLook = cmd => (state, dispatch, view) => cmd(state, dispatch && (tr => {
  const { $from, $to } = state.selection;
  const marks = $from.parent.type === N.heading ? null : state.storedMarks || ($to.parentOffset ? $from.marks() : null);
  if (marks) tr.ensureMarks(marks.filter(m => m.type !== M.link));
  dispatch(tr);
}), view);
export const enter = chainCommands(keepLook(splitListItem(N.list_item)), createParagraphNear, liftEmptyBlock, keepLook(splitBlock));

/** Une marque sur la sélection, ou sur ce qu'on va taper ; attrs null : on l'enlève. */
export const setMark = (type, attrs) => (state, dispatch) => {
  const { empty, ranges } = state.selection;
  const tr = state.tr;
  if (empty) { if (attrs) tr.addStoredMark(type.create(attrs)); else tr.removeStoredMark(type); }
  else for (const r of ranges) { if (attrs) tr.addMark(r.$from.pos, r.$to.pos, type.create(attrs)); else tr.removeMark(r.$from.pos, r.$to.pos, type); }
  if (dispatch) dispatch(tr);
  return true;
};

/* Ce qu'un style de citation met lui-même en forme : dans une citation, ce n'est pas à effacer. */
const OF_STYLE = [M.em, M.strong, M.underline, M.sup, M.sub, M.smallcaps];
/** Le texte redevient ordinaire : ni gras, ni couleur, ni alignement, ni retrait. Les liens, les notes et les citations restent. */
export function clearFormat(state, dispatch) {
  const tr = state.tr;
  eachBlock(tr, (node, pos) => { for (const [k, v] of [['align', null], ['ind', 0]]) if (k in node.attrs && node.attrs[k] !== v) tr.setNodeAttribute(pos, k, v); });
  for (const { $from, $to } of state.selection.empty ? [] : state.selection.ranges) {
    state.doc.nodesBetween($from.pos, $to.pos, (n, pos, parent) => {
      for (const { type } of n.marks) {
        if (type === M.link || type === M.cite || (parent.type === N.citation && OF_STYLE.includes(type))) continue;
        if (n.type === N.footnote) tr.removeNodeMark(pos, type);        // ses mots, un par un : une citation peut s'y trouver
        else tr.removeMark(Math.max($from.pos, pos), Math.min($to.pos, pos + n.nodeSize), type);
      }
    });
  }
  if (state.selection.empty) tr.setStoredMarks([]);        // rien de sélectionné : c'est la suite de la frappe qui redevient ordinaire
  if (dispatch) dispatch(tr);
  return true;
}

export const insertLeaf = type => (state, dispatch) => {
  const { $from } = state.selection;
  if ($from.depth !== 1 || $from.parent.type === N.figure) return false;       // séparateurs et sauts de page : au niveau du texte seulement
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

export const hardBreak = (state, dispatch) => {
  const { parent } = state.selection.$from;
  if (!parent.type.spec.content.includes('inline')) return parent.type === N.figure;      // une légende tient en un paragraphe
  if (dispatch) dispatch(state.tr.replaceSelectionWith(N.hard_break.create()).scrollIntoView());
  return true;
};

/* ------------------------------------------------------------
   SAISIE — typographie française et raccourcis
------------------------------------------------------------ */
/** Ce qui change la forme d'un paragraphe s'annule à part, sans emporter ce qu'on a tapé avant ou après (write.js, undoIt). */
export const AUTO = 'jdb-auto';
const around = (rule, f) => { const { handler } = rule; rule.handler = (...a) => f(() => handler(...a)); return rule; };
const apart = rule => around(rule, run => { const tr = run(); return tr && closeHistory(tr.setMeta(AUTO, true)); });
const onlyIf = (ok, rule) => around(rule, run => (ok() ? run() : null));
/** Du texte d'un seul tenant : ce passage ne franchit le bord d'aucune citation, d'aucune note (l'écraser les ouvrirait). */
export function onePiece(doc, from, to) {
  let ok = doc.resolve(from).sameParent(doc.resolve(to));
  if (ok) doc.nodesBetween(from, to, (n, pos) => { if (pos >= from && n.isInline && !n.isLeaf) ok = false; });
  return ok;
}
/**
 * Une correction ne franchit pas non plus ces bords. Mais une sélection que la frappe remplace peut contenir une note ou une
 * citation entières, ou aller d'un paragraphe à l'autre : seuls comptent ce qui est corrigé avant elle, et ses deux bouts.
 */
const inOnePiece = rule => {
  const { handler } = rule;
  rule.handler = (state, m, start, end) => {
    const { doc, selection: s } = state;
    const from = s.empty ? end : Math.max(start, Math.min(end, s.from));
    const outside = pos => { const $p = doc.resolve(pos); return !$p.depth || !$p.parent.isInline; };
    return onePiece(doc, start, end) || (onePiece(doc, start, from) && outside(from) && outside(end)) ? handler(state, m, start, end) : null;
  };
  return rule;
};
/**
 * Les corrections pendant la frappe. inline : dans une note, rien qui touche au paragraphe.
 * dash() : ce que devient « - » en début de ligne, 'puce', 'replique' (un roman : tiret de dialogue) ou '' (il reste un tiret).
 */
export const typoRules = (french, opts) => rulesFor(french, opts).map(inOnePiece);
function rulesFor(french, { inline = false, dash = () => 'puce' } = {}) {
  const blocks = inline ? [] : [
    textblockTypeInputRule(/^(#{1,3})\s$/, N.heading, m => ({ level: m[1].length })),
    wrappingInputRule(/^\s*>\s$/, N.blockquote),
    onlyIf(() => dash() === 'puce', wrappingInputRule(/^\s*-\s$/, N.bullet_list)),
    wrappingInputRule(/^\s*[+*]\s$/, N.bullet_list),
    wrappingInputRule(/^(\d+)[.)]\s$/, N.ordered_list, m => ({ order: Number(m[1]) }), (m, node) => node.childCount + node.attrs.order === Number(m[1])),
    new InputRule(/^\*\*\*$/, (state, m, start, end) => {
      const $s = state.doc.resolve(start);
      const $e = state.doc.resolve(end);
      if ($s.depth !== 1 || $s.parent.type !== N.paragraph || !$s.sameParent($e)) return null;
      // Tapé devant un paragraphe déjà écrit : celui-ci passe dessous, tel quel
      const below = N.paragraph.create($s.parent.attrs, $s.parent.content.cut($e.parentOffset));
      const tr = state.tr.replaceWith($s.before(), $s.after(), [N.scene_break.create(), below]);
      return tr.setSelection(TextSelection.create(tr.doc, $s.before() + 2));
    }),
  ].map(apart);
  const rules = blocks.concat([onlyIf(() => dash() === 'replique', new InputRule(/^\s*-\s$/, '—' + NBSP)), new InputRule(/\.\.\.$/, '…'), new InputRule(/--$/, '—')]);
  if (!french) return rules;
  const charBefore = (state, pos) => { const n = state.doc.resolve(pos).nodeBefore; return n ? (n.isText ? n.text.slice(-1) : '\ufffc') : ''; };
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
