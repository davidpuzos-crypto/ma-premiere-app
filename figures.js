/* ============================================================
   IMAGES — la partie « écran » des images de l'éditeur (write.js)
   Le nœud du schéma, l'affichage (l'image à sa taille, que l'on règle en tirant son coin, sa légende dessous), les
   commandes. Ce qu'une image prend de place sur la page et ses exports sont dans paper.js ; ses octets, dans images.js.

   Une image se pose au niveau du texte, jamais dans une liste, une citation ou un tableau. Elle est sélectionnée d'un
   clic ou d'un toucher : la barre qui apparaît règle sa taille et sa place.
============================================================ */
import { TextSelection, NodeSelection } from './vendor/prosemirror/pm.js';
import { MIN_W, IMG_ID } from './paper.js';

/** Les trois tailles proposées, en % de la largeur du texte. */
export const WIDTHS = [['Petite', 35], ['Moyenne', 60], ['Grande', 100]];

const num = (v, a, b, fb) => { const n = Math.round(Number(v)); return n >= a && n <= b ? n : fb; };

export const figureNode = {
  figure: {
    content: '(text | citation)*', draggable: true, isolating: true,
    attrs: { id: {}, w: { default: 100 }, align: { default: null }, nw: { default: 4 }, nh: { default: 3 }, alt: { default: '' } },
    parseDOM: [{
      tag: 'figure[data-img]', contentElement: dom => dom.querySelector('figcaption') || dom,
      getAttrs: dom => {
        const d = dom.dataset;
        return IMG_ID.test(d.img || '') && {
          id: d.img, w: num(d.w, MIN_W, 100, 100), align: d.a === 'left' || d.a === 'right' ? d.a : null,
          nw: num(d.nw, 1, 20000, 4), nh: num(d.nh, 1, 20000, 3), alt: (d.alt || '').slice(0, 300),
        };
      },
    }],
    // Sert au presse-papiers (à l'écran, voir FigureView) : l'image recopiée ailleurs dans ses textes est la même
    toDOM: ({ attrs: a }) => ['figure', { 'data-img': a.id, 'data-w': a.w, 'data-nw': a.nw, 'data-nh': a.nh, ...(a.align ? { 'data-a': a.align } : {}), ...(a.alt ? { 'data-alt': a.alt } : {}) }, ['figcaption', 0]],
  },
};

/* ------------------------------------------------------------
   À L'ÉCRAN
------------------------------------------------------------ */
const views = new Set();

/** Les images à l'écran se remettent à jour : reload les redemande (image arrivée, réseau revenu), sinon elles se redimensionnent. */
export function repaintFigures(reload = false) {
  for (const v of views) { v.paint(); if (reload && !v.img.src) v.load(); }
}

export class FigureView {
  /**
   * env : url(id) → Promise de l'adresse à afficher ('' si l'image n'est pas là), waiting(id) → en cours d'arrivée,
   *       width(attrs) → largeur affichée en %, pick(pos) → la sélectionner.
   */
  constructor(node, view, getPos, env) {
    this.node = node; this.view = view; this.getPos = getPos; this.env = env;
    this.live = 0;                // largeur pendant qu'on tire le coin
    const make = (parent, tag, cls) => { const el = document.createElement(tag); el.className = cls; return parent ? parent.appendChild(el) : el; };
    this.dom = make(null, 'figure', 'wr-fig');
    this.box = make(this.dom, 'div', 'wr-fig-i');
    this.box.contentEditable = 'false';
    this.img = make(this.box, 'img', '');
    this.img.draggable = false;
    this.img.addEventListener('error', () => { this.img.removeAttribute('src'); this.dom.classList.add('lost'); });
    this.note = make(this.box, 'span', 'wr-fig-n');
    this.size = make(this.box, 'span', 'wr-fig-s');
    this.grip = make(this.box, 'span', 'wr-fig-g');
    this.contentDOM = make(this.dom, 'figcaption', '');
    this.box.addEventListener('click', e => { if (e.target !== this.grip && this.view.editable) env.pick(this.getPos()); });
    this.grip.addEventListener('pointerdown', e => this.grab(e));
    views.add(this);
    this.paint();
    this.load();
  }
  paint() {
    const a = this.node.attrs;
    this.box.style.width = `${this.env.width(this.live ? { ...a, w: this.live } : a)}%`;
    this.box.style.aspectRatio = `${a.nw} / ${a.nh}`;
    this.img.alt = a.alt || this.node.textContent;
    this.dom.classList.toggle('to-left', a.align === 'left');
    this.dom.classList.toggle('to-right', a.align === 'right');
    this.dom.classList.toggle('bare', !this.node.content.size);
    this.size.textContent = this.live ? `${this.live} %` : '';
  }
  async load() {
    const { id } = this.node.attrs;
    const cls = this.dom.classList;
    cls.remove('lost');
    cls.add('wait');
    this.note.textContent = 'Chargement…';
    const src = await this.env.url(id).catch(() => '');
    if (!views.has(this) || this.node.attrs.id !== id || (!src && this.env.waiting(id))) return;
    cls.remove('wait');
    cls.toggle('lost', !src);
    this.note.textContent = src ? '' : 'Cette image n\'est pas sur cet appareil.';
    if (src) this.img.src = src; else this.img.removeAttribute('src');
  }
  update(node) {
    if (node.type !== this.node.type) return false;
    const other = node.attrs.id !== this.node.attrs.id;
    this.node = node;
    if (!this.live) this.paint();
    if (other) this.load();
    return true;
  }
  selectNode() { this.dom.classList.add('on'); }
  deselectNode() { this.dom.classList.remove('on'); }
  /** Tirer le coin : l'image change de largeur, ses proportions restent. Centrée, elle grandit des deux côtés à la fois. */
  grab(e) {
    if (e.button || !this.view.editable) return;
    e.preventDefault();
    e.stopPropagation();
    const { align } = this.node.attrs;
    const full = this.dom.getBoundingClientRect().width || 1;
    const from = this.box.getBoundingClientRect().width;
    const k = (align ? 1 : 2) * (align === 'right' ? -1 : 1);
    const at = ev => Math.max(MIN_W, Math.min(100, Math.round((from + (ev.clientX - e.clientX) * k) / full * 100)));
    this.live = at(e);
    const move = ev => { this.live = at(ev); this.paint(); };
    const stop = ev => {
      this.grip.removeEventListener('pointermove', move);
      for (const t of ['pointerup', 'pointercancel']) this.grip.removeEventListener(t, stop);
      const w = this.live;
      this.live = 0;
      if (ev.type === 'pointerup' && w !== this.node.attrs.w && Math.abs(ev.clientX - e.clientX) > 1) this.view.dispatch(this.view.state.tr.setNodeAttribute(this.getPos(), 'w', w));
      else this.paint();
    };
    this.grip.setPointerCapture(e.pointerId);
    this.grip.addEventListener('pointermove', move);
    for (const t of ['pointerup', 'pointercancel']) this.grip.addEventListener(t, stop);
  }
  stopEvent(e) { return e.target === this.grip; }
  ignoreMutation(m) { return m.type !== 'selection' && !this.contentDOM.contains(m.target); }
  destroy() { views.delete(this); }
}

/* ------------------------------------------------------------
   COMMANDES
------------------------------------------------------------ */
/** L'image sélectionnée, ou celle dont on écrit la légende : { node, pos, whole }, sinon null. */
export function figureAt(state) {
  const s = state.selection;
  if (s instanceof NodeSelection) return s.node.type.name === 'figure' ? { node: s.node, pos: s.from, whole: true } : null;
  const { $from, $to } = s;
  if (!$from.depth || $from.node(1).type.name !== 'figure' || !$from.sameParent($to)) return null;
  return { node: $from.node(1), pos: $from.before(1), whole: false };
}

/** Pose des images ([{ id, nw, nh, w… }]) : à la place de la ligne vide où l'on est, sinon après le bloc en cours. */
export function insertFigures(list) {
  return (state, dispatch) => {
    if (!list.length) return false;
    if (dispatch) {
      const n = state.schema.nodes;
      const { $to, empty, to } = state.selection;
      const here = empty && $to.depth === 1 && $to.parent.type === n.paragraph && !$to.parent.content.size;
      const at = here ? $to.before(1) : $to.depth ? $to.after(1) : to;
      const nodes = list.map(a => n.figure.create(a));
      const tr = here ? state.tr.replaceWith(at, $to.after(1), nodes) : state.tr.insert(at, nodes);
      const end = nodes.reduce((sum, x) => sum + x.nodeSize, at);
      if (!tr.doc.resolve(end).nodeAfter) tr.insert(end, n.paragraph.create());         // il reste une ligne pour écrire dessous
      dispatch(tr.setSelection(NodeSelection.create(tr.doc, end - nodes[nodes.length - 1].nodeSize)).scrollIntoView());
    }
    return true;
  };
}

/** Change la taille, la place, la description… de l'image où l'on est. */
export const setFigure = attrs => (state, dispatch) => {
  const f = figureAt(state);
  if (!f) return false;
  if (dispatch) {
    const tr = state.tr;
    for (const [k, v] of Object.entries(attrs)) if (f.node.attrs[k] !== v) tr.setNodeAttribute(f.pos, k, v);
    if (tr.docChanged) dispatch(tr);
  }
  return true;
};

export function dropFigure(state, dispatch) {
  const f = figureAt(state);
  if (!f) return false;
  if (dispatch) {
    const tr = state.tr.delete(f.pos, f.pos + f.node.nodeSize);
    dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(f.pos))).scrollIntoView());
  }
  return true;
}

/** Le curseur passe à la légende, à la fin de ce qui y est déjà. */
export function toCaption(state, dispatch) {
  const f = figureAt(state);
  if (!f) return false;
  if (dispatch) dispatch(state.tr.setSelection(TextSelection.create(state.doc, f.pos + 1 + f.node.content.size)).scrollIntoView());
  return true;
}

/** Une image est sélectionnée et l'on tape : c'est sa légende, l'image ne doit pas disparaître sous la première lettre. */
export function typeInCaption(view, text) {
  const f = figureAt(view.state);
  if (!f || !f.whole) return false;
  const at = f.pos + 1 + f.node.content.size;
  const tr = view.state.tr.insertText(text, at);
  view.dispatch(tr.setSelection(TextSelection.create(tr.doc, at + text.length)).scrollIntoView());
  return true;
}

/**
 * On touche une légende encore vide : des navigateurs sélectionnent aussi le saut de ligne qui la suit, et la première
 * lettre tapée y ferait entrer le paragraphe suivant. Le curseur reste dans la légende. (createSelectionBetween)
 */
export function stayInCaption($anchor, $head) {
  const cap = $anchor.parent;
  const over = cap.type.name === 'figure' && !cap.content.size && $head.depth && !$head.parentOffset && $head.before(1) === $anchor.after(1);
  return over ? TextSelection.create($anchor.doc, $anchor.pos) : null;
}

/** Le clavier autour d'une image. À placer avant les autres raccourcis. */
export const figureKeys = {
  // Entrée : on continue d'écrire dessous
  Enter: (state, dispatch) => {
    const f = figureAt(state);
    if (!f) return false;
    if (dispatch) {
      const { paragraph } = state.schema.nodes;
      const after = f.pos + f.node.nodeSize;
      const next = state.doc.resolve(after).nodeAfter;
      const tr = state.tr;
      if (f.whole || !next || next.type !== paragraph || next.content.size) tr.insert(after, paragraph.create());
      dispatch(tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView());
    }
    return true;
  },
  // Retour arrière au début de la légende, ou juste sous l'image : il la sélectionne ; un second l'enlève
  Backspace: (state, dispatch) => {
    const { $cursor } = state.selection;
    if (!$cursor || $cursor.parentOffset || $cursor.depth !== 1) return false;
    const pos = $cursor.before(1);
    const before = state.doc.resolve(pos).nodeBefore;
    const at = $cursor.parent.type.name === 'figure' ? pos : before && before.type.name === 'figure' ? pos - before.nodeSize : -1;
    if (at < 0) return false;
    if (dispatch) dispatch(state.tr.setSelection(NodeSelection.create(state.doc, at)));
    return true;
  },
};
