/* ============================================================
   CITATIONS — la partie « éditeur » (write.js)
   Dans un texte enregistré, une citation est du texte ordinaire qui porte la marque « cite » (paper.js) : une version du
   Journal qui ne la connaît pas en garde les mots. Dans l'éditeur, c'est un bloc d'un seul tenant, le nœud « citation » :
   il se sélectionne, se déplace et s'efface entier, et rien ne s'écrit dedans. On passe de l'un à l'autre à la lecture
   (citesToNodes) et à l'écriture (citesToMarks) ; la référence, elle, est la même chaîne des deux côtés (attrs.csl).

   Son texte vient du style de citation : il peut être recalculé (reciteOn). La mise en forme que l'on a donnée à la citation
   entière (police, gras, surlignage…) est portée par le bloc en plus de l'être par son texte : elle reste alors en place.
============================================================ */
import { DOMSerializer, Fragment, NodeSelection, Plugin, PluginKey, Slice, TextSelection, closeHistory, isHistoryTransaction } from './vendor/prosemirror/pm.js';
import * as P from './paper.js';

/* ------------------------------------------------------------
   DANS LE SCHÉMA
------------------------------------------------------------ */
const citeDom = x => ['span', { class: 'wr-cite', 'data-csl': x.attrs.csl }, 0];
export const citeNode = {
  citation: {
    group: 'inline', content: 'text*', inline: true, atom: true, attrs: { csl: {} },
    // Sert au presse-papiers : recopiée ailleurs dans ses textes, une citation reste une citation
    parseDOM: [{ tag: 'span.wr-cite', getAttrs: dom => { const csl = P.cleanCsl(dom.dataset.csl); return csl ? { csl } : false; } }],
    toDOM: citeDom,
  },
};
/** La marque des textes enregistrés. L'éditeur ne la rencontre que si un bloc n'a pas pu être fait. */
export const citeMark = { cite: { attrs: { csl: {} }, inclusive: false, toDOM: citeDom } };

/* ------------------------------------------------------------
   DU TEXTE ENREGISTRÉ À L'ÉDITEUR, ET RETOUR
------------------------------------------------------------ */
/* Ce que l'on donne à une citation entière. L'italique, les exposants et les petites capitales viennent d'ordinaire de son style. */
const WHOLE = /^(link|font|size|color|strong|underline|strike|highlight)$/;
const marksOf = n => (n && n.marks) || [];
const wears = (n, mark) => marksOf(n).some(m => JSON.stringify(m) === JSON.stringify(mark));
const isEm = m => m.type === 'em';

/** Un texte enregistré (JSON) → celui de l'éditeur, une citation par bloc. Rend le même objet s'il n'en contient aucune. */
export function citesToNodes(node) {
  if (!node || !Array.isArray(node.content)) return node;
  const content = [];
  const made = [];               // où sont les blocs que l'on vient de faire
  let open = null;               // celui dont on lit les morceaux
  let changed = false;
  for (const c of node.content) {
    const ref = c && c.type === 'text' && marksOf(c).find(m => m.type === 'cite');
    if (!ref) {
      const next = citesToNodes(c);
      if (next !== c) changed = true;
      content.push(next);
      open = null;
      continue;
    }
    if (!open || open.attrs.csl !== ref.attrs.csl) {
      open = { type: 'citation', attrs: { csl: ref.attrs.csl }, content: [] };
      made.push(content.push(open) - 1);
    }
    open.content.push({ ...c, marks: c.marks.filter(m => m !== ref) });
  }
  for (const i of made) {
    const { content: texts } = content[i];
    // L'italique n'est pas celui du style quand le texte d'à côté est en italique aussi
    const slanted = [content[i - 1], content[i + 1]].some(n => marksOf(n).some(isEm));
    const own = marksOf(texts[0]).filter(m => (WHOLE.test(m.type) || (slanted && isEm(m))) && texts.every(t => wears(t, m)));
    if (own.length) content[i].marks = own;
  }
  return changed || made.length ? { ...node, content } : node;
}

/** Le texte de l'éditeur (JSON) → celui que l'on enregistre, mesure et exporte. Rend le même objet s'il n'a aucune citation. */
export function citesToMarks(node) {
  if (!node || !Array.isArray(node.content)) return node;
  let changed = false;
  const content = node.content.flatMap(c => {
    const next = c && c.type === 'citation' ? P.citeTexts(c) : citesToMarks(c);
    if (next !== c) changed = true;
    return next;
  });
  return changed ? { ...node, content } : node;
}

export const DOCS_LINK = /zotero\.org\/google-docs\//;      // celui que Google Docs met sur chaque citation de Zotero : il ne mène à rien

/**
 * Ce que l'on colle ou dépose : chaque citation y prend un numéro à elle, puisque c'est par lui qu'on la retrouve. Une entrée
 * de la bibliographie, recopiée ailleurs, y est un paragraphe ordinaire (ownBib). inNote : on colle dans une note, et la
 * citation y restera quel que soit le style (onlyCites). Une citation de Google Docs n'est plus que ses mots.
 */
export function renewCites(slice, inNote = false) {
  const ofDocs = m => m.type.name === 'link' && DOCS_LINK.test(m.attrs.href);
  let found = false;
  const renew = (list, own) => {
    const out = [];
    list.forEach(n => {
      const d = n.type.name === 'citation' && P.cslData(n.attrs.csl);
      if (d) {
        found = true;
        out.push(n.type.create({ csl: JSON.stringify({ ...d, citationID: P.randomId(), properties: own ? d.properties : { ...d.properties, inNote: inNote || undefined } }) }, n.content, n.marks));
      } else if (n.attrs.bib) { found = true; out.push(n.type.create({ ...n.attrs, bib: false }, renew(n.content, own), n.marks)); }
      else if (n.isText && n.marks.some(ofDocs)) { found = true; out.push(n.mark(n.marks.filter(m => !ofDocs(m)))); }
      else out.push(n.isLeaf ? n : n.copy(renew(n.content, own || n.type.name === 'footnote')));      // une note collée entière : rien n'y change
    });
    return Fragment.fromArray(out);
  };
  const content = renew(slice.content);
  return found ? new Slice(content, slice.openStart, slice.openEnd) : slice;
}

/* ------------------------------------------------------------
   REMETTRE EN FORME
------------------------------------------------------------ */
/** Une citation dont le texte ne se recalcule pas : il a été retouché à la main, ou l'une de ses sources est venue sans fiche. */
export function isFixed(csl) {
  const d = P.cslData(csl);
  const p = (d && d.properties) || {};
  return !d || !!(p.custom || p.dontUpdate || p.plainCitation) || d.citationItems.some(i => !i.itemData);
}

/**
 * Le nouveau texte de certaines citations : texts est une Map, citationID → [{ type: 'text', text, marks }] ; refs, au besoin, leur
 * nouvelle référence (une fiche corrigée dans Zotero), citationID → csl. tr part du texte tel qu'il est à cet instant (la
 * transaction d'un texte ouvert, la Transform d'un texte fermé) et rien n'y change hors de ces blocs.
 */
export function reciteOn(tr, texts, refs = new Map()) {
  const { doc } = tr;
  const at = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== 'citation') return true;
    const d = P.cslData(node.attrs.csl);
    if (d) at.unshift({ node, pos, csl: P.cleanCsl(refs.get(d.citationID)) || node.attrs.csl, list: (texts.get(d.citationID) || []).filter(t => t.text) });
    return false;
  });
  for (const { node, pos, csl, list } of at) {
    if (csl !== node.attrs.csl) tr.setNodeAttribute(pos, 'csl', csl);
    if (!list.length || isFixed(csl)) continue;          // jamais une citation vide
    const content = Fragment.from(list.map(t => {
      const text = doc.type.schema.nodeFromJSON({ type: 'text', text: t.text, marks: t.marks });
      return text.mark([...text.marks, ...node.marks].reduce((set, m) => m.addToSet(set), []));
    }));
    if (!content.eq(node.content)) tr.replaceWith(pos + 1, pos + 1 + node.content.size, content);
  }
  return tr;
}

/* ------------------------------------------------------------
   DANS LE TEXTE OU EN NOTE — selon le style
------------------------------------------------------------ */
const isCite = n => !!n && n.type.name === 'citation';
/** Entre une citation et le mot d'à côté, il faut une espace : pas après une parenthèse ouverte, ni avant un point. */
const lead = before => {
  if (!before || (before.isText ? /([\s([“]|\S[-–—/])$/.test(before.text) : before.type.name === 'hard_break')) return '';
  return before.isText && before.text.endsWith('«') ? '\u00A0' : ' ';
};
const follows = after => !!after && after.isText && /^[\p{L}\p{N}(«“]/u.test(after.text);
/** La mise en forme du texte d'à côté qu'une citation prend en y venant. */
const nearBy = marks => marks.filter(m => /^(font|size|color)$/.test(m.type.name));
/** Une note qui ne sert qu'à citer : rien d'autre que des citations, et ce qui les sépare. Celle que la personne a voulue (properties.inNote) reste une note. */
export function onlyCites(note) {
  let cites = 0;
  let more = false;
  note.forEach(n => {
    const d = isCite(n) && P.cslData(n.attrs.csl);
    if (d && !(d.properties && d.properties.inNote)) cites++;
    else if (!n.isText || /[^\s;,.]/.test(n.text)) more = true;
  });
  return cites > 0 && !more;
}
/** Une citation change d'endroit : la taille des lettres est celle de sa nouvelle place, ou celle du texte d'à côté (near). */
const moved = (cite, near = []) => {
  const wear = n => n.mark(near.reduce((set, m) => m.addToSet(set), n.marks.filter(m => m.type.name !== 'size')));
  return wear(cite.copy(Fragment.from(cite.content.content.map(wear))));
};
/**
 * Un style à notes veut chaque citation dans une note de bas de page, les autres la veulent dans le texte. Dans un sens, l'espace
 * d'avant l'appel s'en va, et des citations qui se suivent partagent leur note ; dans l'autre, l'espace revient. Rien d'autre
 * ne bouge : ni une note où quelque chose est écrit, ni une citation là où une note ne va pas (la légende d'une image).
 * at : dans le paragraphe où se trouve cette position seulement.
 */
export function placeCites(tr, inNotes, at = -1) {
  const { schema } = tr.doc.type;
  const { footnote } = schema.nodes;
  const space = marks => schema.text(' ', marks);
  const spaced = cites => cites.flatMap((c, i) => (i ? [space(), c] : [c]));
  const edits = [];
  tr.doc.descendants((block, pos) => {
    if (at >= 0 && (at < pos || at > pos + block.nodeSize)) return false;
    if (!block.isTextblock) return !block.isInline;
    const list = [];
    block.forEach((node, offset, index) => list.push({ node, index, from: pos + 1 + offset, to: pos + 1 + offset + node.nodeSize }));
    const nodeAt = i => (list[i] ? list[i].node : null);
    for (let i = 0; i < list.length; i++) {
      const before = nodeAt(i - 1);
      if (inNotes && isCite(nodeAt(i))) {
        let j = i;
        while (isCite(nodeAt(j + 1)) || (isCite(nodeAt(j + 2)) && nodeAt(j + 1).isText && !nodeAt(j + 1).text.trim())) j += isCite(nodeAt(j + 1)) ? 1 : 2;
        const gap = before && before.isText ? before.text.length - before.text.trimEnd().length : 0;
        // Deux appels collés se liraient comme un seul
        const apart = (...around) => (around.some(n => n && n.type === footnote) ? [space()] : []);
        const note = footnote.create(null, spaced(list.slice(i, j + 1).filter(x => isCite(x.node)).map(x => moved(x.node))));
        if (block.canReplaceWith(list[i].index, list[j].index + 1, footnote)) edits.push([list[i].from, list[j].to, [...apart(before, gap && gap === before.text.length && nodeAt(i - 2)), note, ...apart(nodeAt(j + 1))], gap]);
        i = j;
      } else if (!inNotes && nodeAt(i).type === footnote && onlyCites(nodeAt(i))) {
        const near = before && before.isText ? nearBy(before.marks) : [];
        const cites = [];
        nodeAt(i).forEach(n => { if (isCite(n)) cites.push(moved(n, near)); });
        edits.push([list[i].from, list[i].to, [...(lead(before) ? [schema.text(lead(before), near)] : []), ...spaced(cites), ...(follows(nodeAt(i + 1)) ? [space(near)] : [])]]);
      }
    }
    return false;
  });
  for (const [from, to, content, gap] of edits.reverse()) {
    tr.replaceWith(from, to, content);           // la note prend la place exacte des citations : « Annuler » un collage l'enlève
    if (gap) tr.delete(from - gap, from);
  }
  return tr;
}

/* ------------------------------------------------------------
   CITER, CHANGER, RETIRER — state est celui du texte, ou de la note ouverte (footnotes.js), où que soit le curseur
------------------------------------------------------------ */
const SHORT = /^(etc|cit|ibid|fig|vol|chap|art|sect|dir|trad|coll|prof|suiv|env)$/i;
/** Le point qui finit la phrase juste avant le curseur, avec l'espace d'après : la parenthèse se met avant lui. '' pour le point d'un mot abrégé ou d'une initiale, et dans une citation longue, où elle vient après. */
function stopOf($at) {
  let said = '';
  $at.parent.cut(0, $at.parentOffset).forEach(n => { said = n.isText ? said + n.text : isCite(n) ? ')' : ''; });
  const [, end, stop = ''] = /(\p{L}{3,}|\d{4}|[»”)\]])(\.[ \u00A0]?)$/u.exec(said) || [];
  return SHORT.test(end) || ($at.depth && $at.node(-1).type.name === 'blockquote') ? '' : stop;
}
/**
 * Une citation de plus, au curseur ou juste après ce qui est sélectionné, avec les espaces qu'il faut. Au milieu d'un mot, elle va
 * après lui ; dans le texte, avant le point de la phrase que l'on vient de finir.
 * inNotes : dans une note à elle. Rend la transaction, curseur placé après elle, ou null si rien ne se cite ici.
 */
export function insertCite(state, csl, text, inNotes = false) {
  const { schema, selection } = state;
  let $at = selection.$to.parent.inlineContent ? selection.$to : TextSelection.near(selection.$to).$to;        // une image, un tableau sélectionné : après
  const { nodeBefore: a, nodeAfter: b } = $at;
  if (a && b && a.isText && b.isText && /[\p{L}\p{N}]$/u.test(a.text)) $at = state.doc.resolve($at.pos + /^[\p{L}\p{N}]*/u.exec(b.text)[0].length);
  const stop = inNotes ? '' : stopOf($at);
  $at = state.doc.resolve($at.pos - stop.length);
  if (!$at.parent.inlineContent || !$at.parent.canReplaceWith($at.index(), $at.index(), schema.nodes.citation)) return null;
  const near = nearBy(state.storedMarks || $at.marks());
  const node = schema.nodes.citation.create({ csl }, schema.text(text), near);
  const before = lead($at.nodeBefore) ? [schema.text(lead($at.nodeBefore), near)] : [];
  const tr = state.tr.insert($at.pos, [...before, node, ...(follows($at.nodeAfter) ? [schema.text(' ', near)] : [])]);
  const end = $at.pos + before.length + node.nodeSize;
  tr.setSelection(TextSelection.create(tr.doc, end + stop.length));
  return closeHistory(inNotes && $at.parent.type.name !== 'footnote' ? placeCites(tr, true, end) : tr).scrollIntoView();
}
/** La citation sélectionnée, ou la seule de la note ouverte : { node, pos }, ou null. */
export function citeAt({ doc, selection: s }) {
  if (s instanceof NodeSelection && isCite(s.node)) return { node: s.node, pos: s.from };
  const all = [];
  if (doc.type.name === 'footnote') doc.forEach((node, pos) => { if (isCite(node)) all.push({ node, pos }); });
  return all.length === 1 ? all[0] : null;
}
/** Elle cite autre chose, ou une autre page. */
export function changeCite(state, { node, pos }, csl, text) {
  const tr = state.tr.replaceWith(pos, pos + node.nodeSize, node.type.create({ csl }, state.schema.text(text), node.marks));
  return closeHistory(tr.setSelection(NodeSelection.create(tr.doc, pos)));
}
/** Elle s'en va, avec l'espace qui resterait de trop. */
export function removeCite(state, { node, pos }) {
  const $at = state.doc.resolve(pos);
  const before = $at.nodeBefore;
  const after = state.doc.resolve(pos + node.nodeSize).nodeAfter;
  const from = before && before.isText && / $/.test(before.text) && (!after || (after.isText && /^[\s.,;:!?)\]»”]/.test(after.text))) ? pos - 1 : pos;
  const to = pos + node.nodeSize + (!before && after && after.isText && /^ /.test(after.text) ? 1 : 0);
  return closeHistory(state.tr.delete(from, to)).scrollIntoView();
}

/* ------------------------------------------------------------
   LA BIBLIOGRAPHIE
------------------------------------------------------------ */
const BIB = new PluginKey('jdb-bib');
const entries = doc => { const out = []; doc.forEach(n => { if (n.attrs.bib && n.textContent) out.push(n.textContent); }); return out; };
/** Les paragraphes de la bibliographie qui ne sont plus une de ses entrées, telle quelle, redeviennent ordinaires. null s'il n'y en a pas. */
function strays(state) {
  const left = [...BIB.getState(state).known];
  const { doc, tr } = state;
  doc.descendants((n, pos, parent) => {
    if (n.attrs.bib) {
      const i = parent === doc ? left.indexOf(n.textContent) : -1;
      if (i < 0) tr.setNodeAttribute(pos, 'bib', false); else left.splice(i, 1);
    }
    return !n.isTextblock;
  });
  return tr.docChanged ? tr : null;
}
/**
 * La bibliographie est refaite d'un bloc, par Zotero dans Word comme ici : rien de ce que l'on écrit soi-même ne doit s'y
 * trouver. Une entrée vidée, coupée, complétée, réunie à un autre paragraphe redevient donc un paragraphe ordinaire. Au pire,
 * elle y sera deux fois. quiet : la marque des changements qui ne viennent pas de la personne. Pendant un mot composé, le
 * paragraphe n'est pas redessiné (Chrome en mélangerait les lettres) : la règle attend la fin du mot.
 */
export const ownBib = quiet => new Plugin({
  key: BIB,
  state: {
    init: (_, { doc }) => ({ known: entries(doc), late: null }),
    apply(tr, was, old, { doc }) {
      const from = tr.getMeta('appendedTransaction') || tr;
      if (tr.getMeta(BIB) || (tr.docChanged && (isHistoryTransaction(from) || from.getMeta(quiet)))) return { known: entries(doc), late: null };
      return tr.docChanged && was.known.length && from.getMeta('composition') !== undefined ? { ...was, late: from } : was;
    },
  },
  appendTransaction(trs, old, state) {
    const { known, late } = BIB.getState(state);
    const tr = known.length && !late && trs.some(t => t.docChanged) ? strays(state) : null;
    return tr && tr.setMeta(BIB, true);
  },
  view() {
    let timer = 0;
    const settle = view => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const { late } = view.isDestroyed ? {} : BIB.getState(view.state);
        if (!late) return;
        if (view.composing) { settle(view); return; }
        view.dispatch((strays(view.state) || view.state.tr).setMeta(BIB, true).setMeta('appendedTransaction', late));       // « Annuler » les reprend ensemble
      }, 120);
    };
    return { update(view) { if (BIB.getState(view.state).late) settle(view); }, destroy() { clearTimeout(timer); } };
  },
});

/* ------------------------------------------------------------
   À L'ÉCRAN
------------------------------------------------------------ */
/** Un bloc sobre, qui ne se retouche pas lettre à lettre : ProseMirror n'y laisse pas entrer le curseur, le lecteur d'écran le nomme. */
class CitationView {
  constructor(node, inner) {
    this.dom = document.createElement('span');
    this.dom.className = 'wr-cite';
    this.dom.setAttribute('role', 'group');
    this.dom.setAttribute('aria-label', 'Citation');
    this.type = node.type;
    this.update(node, null, inner);
  }
  update(node, outer, inner) {
    if (node.type !== this.type) return false;
    if (node !== this.node) {
      // Ce que porte le bloc entier est déjà posé autour de lui (un exposant le serait deux fois)
      const own = Fragment.from(node.content.content.map(t => t.mark(t.marks.filter(m => !m.isInSet(node.marks)))));
      this.dom.replaceChildren(DOMSerializer.fromSchema(node.type.schema).serializeFragment(own));
      this.node = node;
    }
    let found = false;            // un résultat de la recherche s'y trouve
    if (inner) inner.forEachSet(set => { if (set.find().length) found = true; });
    this.dom.classList.toggle('found', found);
    return true;
  }
}
export const citeViews = { citation: (node, view, getPos, outer, inner) => new CitationView(node, inner) };

/** Entrée sur une citation sélectionnée : « Modifier ». Au doigt, c'est la barre qui le propose, et la touche passe à la ligne. */
export function enterCite(view, e) {
  const { selection: s } = view.state;
  if (e.key !== 'Enter' || e.isComposing || e.shiftKey || e.ctrlKey || e.altKey || e.metaKey || !(s instanceof NodeSelection) || !isCite(s.node)) return false;
  if (window.matchMedia('(pointer: coarse)').matches) return false;
  e.preventDefault();
  return true;
}
/** Une citation est sélectionnée et l'on tape : on écrit après elle, elle ne disparaît pas sous la première lettre. */
export function pastCite(view) {
  const { selection: s, doc, tr } = view.state;
  if (!(s instanceof NodeSelection) || s.node.type.name !== 'citation') return false;
  view.dispatch(tr.setSelection(TextSelection.create(doc, s.to)));
  return true;
}
/** from, to : la place de ce texte, s'il est déjà venu à l'écran ; ailleurs qu'à la place de la citation, il y reste. */
export function typePastCite(view, text, from, to) {
  const { selection: s } = view.state;
  if (from > s.from || to < s.to || !pastCite(view)) return false;
  view.dispatch(view.state.tr.insertText(text).scrollIntoView());
  return true;
}
/** Retour arrière juste après une citation ou une note : elle part d'un bloc. */
export function dropBlock(state, dispatch) {
  const { $cursor } = state.selection;
  const n = $cursor && $cursor.nodeBefore;
  if (!n || n.isLeaf) return false;
  if (dispatch) dispatch(state.tr.delete($cursor.pos - n.nodeSize, $cursor.pos).scrollIntoView());
  return true;
}
/** La même chose d'un clavier Android : la touche n'y a pas de nom, seule l'intention d'effacer arrive, et ni Chrome ni ProseMirror n'en font rien. */
function rubOut(view, e) {
  const { doc } = view.state;
  if (!dropBlock(view.state)) return false;
  const drop = () => { if (!view.isDestroyed && view.state.doc === doc) dropBlock(view.state, view.dispatch); };
  if (e.cancelable) { e.preventDefault(); drop(); } else setTimeout(drop, 50);
  return true;
}
/**
 * Le texte vient de changer de lui-même pendant que l'on est ailleurs, dans une fenêtre ou un autre champ. Le navigateur y suit sa
 * sélection comme il peut, et l'étend parfois à des mots entiers, que la première lettre tapée remplacerait. Au retour, celle de
 * l'éditeur fait foi (focus, plus bas).
 */
const away = new WeakSet();
export const whileAway = view => { if (!view.hasFocus()) away.add(view); };
/**
 * Avant chaque frappe : une touche, le début d'un mot composé, du texte venu sans touche (dictée, émoji). Le clavier d'un
 * téléphone et les touches mortes (^, ¨) ne disent pas laquelle : si c'était « effacer », la citation part d'un bloc (dropBlock).
 * Le curseur doit avoir bougé avant que le mot ne commence, sinon Chrome en mélange les lettres.
 */
export const citeEvents = {
  focus: view => { if (away.delete(view)) view.focus(); },
  keydown: (view, e) => { if (/^(Enter|Unidentified|Dead|Process)$/.test(e.key) || (e.key.length === 1 && !e.ctrlKey && !e.metaKey)) pastCite(view); },
  compositionstart: view => { pastCite(view); },
  beforeinput: (view, e) => {
    if (e.inputType === 'deleteContentBackward') return rubOut(view, e);
    if (e.inputType !== 'insertText' || !e.data || !typePastCite(view, e.data)) return false;
    e.preventDefault();
    return true;
  },
};

/** Une sélection prend une citation entière ou pas du tout : le bout qui tombe dedans (souris, doigt, recherche) va jusqu'à son bord. */
export const wholeCites = () => new Plugin({
  appendTransaction(trs, old, state) {
    const { doc, tr, selection: s } = state;
    const inside = $p => $p.parent.type.name === 'citation';
    if (!inside(s.$from) && !inside(s.$to)) return null;
    const a = inside(s.$from) ? s.$from.before() : s.from;
    const b = inside(s.$to) ? s.$to.after() : s.to;
    // Dans une note fermée (la recherche y passe), le bloc n'est pas à l'écran : on s'en tient à ses bords
    const hidden = s.$from.depth > 1 && s.$from.node(-1).type.name === 'footnote';
    if (s.$from.sameParent(s.$to) && !hidden) return tr.setSelection(NodeSelection.create(doc, a));
    return tr.setSelection(s.anchor <= s.head ? TextSelection.create(doc, a, b) : TextSelection.create(doc, b, a));
  },
  props: {
    // Un double clic y choisirait l'espace d'à côté, que la frappe suivante effacerait
    handleDoubleClickOn: (view, pos, node, at) => {
      if (node.type.name !== 'citation') return false;
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)));
      return true;
    },
  },
});
