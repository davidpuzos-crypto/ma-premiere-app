/* ============================================================
   TABLEAUX — la partie « écran » des tableaux de l'éditeur (write.js)
   Les nœuds du schéma, l'affichage (largeur des colonnes, que l'on règle en tirant un filet à la souris), les
   commandes (insérer, lignes, colonnes, ligne de titre, clavier). Ce qu'un tableau vaut en mots et en pages, ses
   exports et ses imports sont dans paper.js ; ce qui est collé depuis Word, un tableur ou le web, dans paste.js.

   Un tableau se pose au niveau du texte, jamais dans une liste, une citation ou un autre tableau. Ses cellules
   contiennent des paragraphes et des listes. Le moteur (sélection de cellules, fusion, réparation) est
   prosemirror-tables, réuni avec ProseMirror dans vendor/prosemirror.
============================================================ */
import {
  TextSelection, CellSelection, TableMap, isInTable, selectedRect, goToNextCell, addRowAfter, addRowBefore,
  addColumnAfter, addColumnBefore, deleteRow, deleteColumn, deleteTable,
} from './vendor/prosemirror/pm.js';
import { gridOf, MAX_COLS, MAX_CELLS } from './paper.js';

const GRIP = 5;                   // distance, en pixels, à laquelle un filet se laisse attraper
const MIN_COL = 34;               // largeur en dessous de laquelle on ne resserre plus une colonne
const PICK_ROWS = 6;              // le quadrillage où l'on choisit la taille d'un nouveau tableau
const PICK_COLS = 8;

/* ------------------------------------------------------------
   SCHÉMA
------------------------------------------------------------ */
export const whole = (v, max) => Math.max(1, Math.min(max, Math.round(Number(v)) || 1));

/** Les largeurs portées par une cellule (une par colonne couverte), ou null. */
function widthsIn(dom, span) {
  const w = (dom.getAttribute('data-w') || '').split(',').map(Number);
  return w.length === span && w.every(x => x > 0) ? w.map(x => whole(x, 5000)) : null;
}

const cellSpec = (tag, role) => ({
  content: '(paragraph | bullet_list | ordered_list)+', tableRole: role, isolating: true,
  attrs: { colspan: { default: 1 }, rowspan: { default: 1 }, colwidth: { default: null } },
  parseDOM: [{
    tag,
    getAttrs: dom => {
      const colspan = whole(dom.getAttribute('colspan'), 40);
      return { colspan, rowspan: whole(dom.getAttribute('rowspan'), 1000), colwidth: widthsIn(dom, colspan) };
    },
  }],
  toDOM: ({ attrs: a }) => [tag, {
    ...(a.colspan > 1 ? { colspan: a.colspan } : {}), ...(a.rowspan > 1 ? { rowspan: a.rowspan } : {}),
    ...(a.colwidth ? { 'data-w': a.colwidth.join(',') } : {}),
  }, 0],
});

export const tableNodes = {
  table: {
    content: 'table_row+', tableRole: 'table', isolating: true,
    parseDOM: [{ tag: 'table' }],
    // Sert au presse-papiers (à l'écran, voir TableView) : collé dans Word ou un courriel, le tableau garde ses filets
    toDOM: () => ['table', { border: '1', style: 'border-collapse:collapse;width:100%' }, ['tbody', 0]],
  },
  table_row: { content: '(table_cell | table_header)*', tableRole: 'row', parseDOM: [{ tag: 'tr' }], toDOM: () => ['tr', 0] },
  table_cell: cellSpec('td', 'cell'),
  table_header: cellSpec('th', 'header_cell'),
};

/* ------------------------------------------------------------
   À L'ÉCRAN — les colonnes à leur largeur, réglables à la souris
------------------------------------------------------------ */
export class TableView {
  constructor(node, view, getPos) {
    this.node = node; this.view = view; this.getPos = getPos;
    this.edge = 0;                // filet sous la souris : à gauche de la colonne de ce rang (0 : aucun)
    this.drag = false;
    this.dom = document.createElement('div');
    this.dom.className = 'wr-table';
    this.table = this.dom.appendChild(document.createElement('table'));
    this.cols = this.table.appendChild(document.createElement('colgroup'));
    this.contentDOM = this.table.appendChild(document.createElement('tbody'));
    this.paint(gridOf(node.toJSON()).widths);
    this.dom.addEventListener('pointermove', e => { if (!this.drag) this.hover(this.edgeAt(e)); });
    this.dom.addEventListener('pointerleave', () => { if (!this.drag) this.hover(0); });
    this.dom.addEventListener('pointerdown', e => this.grab(e));
    this.dom.addEventListener('mousedown', e => { if (this.drag) e.preventDefault(); });
  }
  paint(widths) {
    this.widths = widths;
    while (this.cols.childElementCount > widths.length) this.cols.lastChild.remove();
    while (this.cols.childElementCount < widths.length) this.cols.appendChild(document.createElement('col'));
    widths.forEach((w, i) => { this.cols.children[i].style.width = `${(w * 100).toFixed(2)}%`; });
    this.table.style.setProperty('--wr-cols', String(widths.length));
  }
  update(node) {
    if (node.type !== this.node.type) return false;
    if (node !== this.node) { this.node = node; if (!this.drag) this.paint(gridOf(node.toJSON()).widths); }
    return true;
  }
  /** Le filet entre deux colonnes sous la souris (de 1 à n - 1), ou 0. Au doigt, on fait défiler : rien à attraper. */
  edgeAt(e) {
    if (e.pointerType === 'touch' || !this.view.editable) return 0;
    const cell = e.target.closest ? e.target.closest('td, th') : null;
    if (!cell || !this.table.contains(cell)) return 0;
    const c = cell.getBoundingClientRect();
    if (Math.abs(e.clientX - c.left) > GRIP && Math.abs(e.clientX - c.right) > GRIP) return 0;      // en pleine cellule fusionnée, pas de filet
    const t = this.table.getBoundingClientRect();
    let x = t.left;
    for (let i = 1; i < this.widths.length; i++) { x += this.widths[i - 1] * t.width; if (Math.abs(e.clientX - x) <= GRIP) return i; }
    return 0;
  }
  hover(edge) {
    if (edge === this.edge) return;
    this.edge = edge;
    this.dom.classList.toggle('on-edge', edge > 0);
  }
  /** Tirer un filet : les deux colonnes voisines se partagent la même place, le tableau garde sa largeur. */
  grab(e) {
    const i = e.button === 0 ? this.edgeAt(e) : 0;
    if (!i) return;
    e.preventDefault();                       // ni curseur ni sélection de cellules pendant ce geste
    const from = this.widths.slice();
    const both = from[i - 1] + from[i];
    const full = this.table.getBoundingClientRect().width || 1;
    const min = Math.min(MIN_COL / full, both / 2);
    const start = e.clientX;
    const at = ev => {
      const left = Math.max(min, Math.min(both - min, from[i - 1] + (ev.clientX - start) / full));
      return from.map((w, k) => (k === i - 1 ? left : k === i ? both - left : w));
    };
    this.drag = true;
    this.hover(i);
    const move = ev => this.paint(at(ev));
    const stop = ev => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
      this.drag = false;
      this.hover(0);
      if (ev.type === 'pointerup' && Math.abs(ev.clientX - start) > 1) this.keep(at(ev));
      else this.paint(from);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
  }
  /** Les largeurs choisies s'inscrivent dans chaque cellule : elles survivent à la suppression d'une ligne. */
  keep(widths) {
    const start = this.getPos() + 1;
    const units = widths.map(w => whole(w * 1000, 1000));
    this.view.dispatch(eachCell(this.view.state.tr, this.node, start, (tr, pos, cell, col) => tr.setNodeAttribute(pos, 'colwidth', units.slice(col, col + cell.attrs.colspan))));
  }
  stopEvent(e) { return e.type === 'mousedown' && (this.drag || this.edge > 0); }
  ignoreMutation(m) {
    if (m.type === 'attributes') return m.target === this.dom || m.target === this.table || this.cols.contains(m.target);
    return this.cols.contains(m.target);
  }
}

/** Applique fn à chaque cellule d'un tableau : fn(tr, position, cellule, colonne). */
function eachCell(tr, table, start, fn) {
  const map = TableMap.get(table);
  const seen = new Set();
  map.map.forEach((p, k) => { if (!seen.has(p)) { seen.add(p); fn(tr, start + p, table.nodeAt(p), k % map.width); } });
  return tr;
}

/** La rangée d'un tableau (posé en pos) où tombe une position du texte. */
export function rowAt(table, pos, head) {
  let row = 0;
  table.forEach((r, offset, i) => { if (pos + 1 + offset <= head) row = i; });
  return row;
}

/* ------------------------------------------------------------
   COMMANDES
------------------------------------------------------------ */
/** Un nouveau tableau, avec sa ligne de titre : à la place de la ligne vide où l'on est, sinon après le bloc en cours. */
export function insertTable(rows, cols) {
  return (state, dispatch) => {
    if (isInTable(state)) return false;
    if (dispatch) {
      const n = state.schema.nodes;
      const cells = type => Array.from({ length: cols }, () => type.createAndFill());
      const table = n.table.create(null, Array.from({ length: rows }, (_, i) => n.table_row.create(null, cells(i === 0 && rows > 1 ? n.table_header : n.table_cell))));
      const { $to, empty, to } = state.selection;
      const here = empty && $to.depth === 1 && $to.parent.type === n.paragraph && $to.parent.content.size === 0;
      let at = here ? $to.before(1) : $to.depth ? $to.after(1) : to;
      const tr = here ? state.tr.replaceWith(at, $to.after(1), table) : state.tr.insert(at, table);
      // Il reste toujours une ligne pour écrire dessous : au bout du texte, avant un titre, entre deux tableaux
      const next = tr.doc.resolve(at + table.nodeSize).nodeAfter;
      if (!next || next.type !== n.paragraph) tr.insert(at + table.nodeSize, n.paragraph.create());
      const prev = tr.doc.resolve(at).nodeBefore;
      if (prev && prev.type === n.table) { tr.insert(at, n.paragraph.create()); at += 2; }
      dispatch(tr.setSelection(TextSelection.create(tr.doc, at + 4)).scrollIntoView());
    }
    return true;
  };
}

/** La première rangée est-elle une ligne de titre ? */
export function headerOn(state) {
  if (!isInTable(state)) return false;
  let all = true;
  selectedRect(state).table.firstChild.forEach(c => { if (c.type.spec.tableRole !== 'header_cell') all = false; });
  return all;
}
export function toggleHeaderRow(state, dispatch) {
  if (!isInTable(state)) return false;
  if (dispatch) {
    const { table, map, tableStart } = selectedRect(state);
    const type = state.schema.nodes[headerOn(state) ? 'table_cell' : 'table_header'];
    const tr = state.tr;
    for (const p of map.cellsInRect({ left: 0, top: 0, right: map.width, bottom: 1 })) {
      const cell = table.nodeAt(p);
      if (cell.type !== type) tr.setNodeMarkup(tableStart + p, type, cell.attrs);
    }
    dispatch(tr);
  }
  return true;
}

/** Un tableau reste maniable : au-delà de cette taille, il ne serait plus gardé comme un tableau (paper.js). */
const room = (state, rows, cols) => {
  const { map } = selectedRect(state);
  return map.width + cols <= MAX_COLS && (map.width + cols) * (map.height + rows) <= MAX_CELLS;
};
const within = (rows, cols, cmd) => (state, dispatch) => (isInTable(state) && room(state, rows, cols) ? cmd(state, dispatch) : false);
export const rowBelow = within(1, 0, addRowAfter);
/** Pas de ligne au-dessus de la ligne de titre : elle reste la première. */
export const rowAbove = within(1, 0, (state, dispatch) => (headerOn(state) && selectedRect(state).top === 0 ? false : addRowBefore(state, dispatch)));
export const columnBefore = within(0, 1, addColumnBefore);
export const columnAfter = within(0, 1, addColumnAfter);

/** Retirer la dernière ligne ou la dernière colonne retire le tableau. */
const orTable = cmd => (state, dispatch) => (isInTable(state) ? cmd(state, dispatch) || deleteTable(state, dispatch) : false);
export const dropRow = orTable(deleteRow);
export const dropColumn = orTable(deleteColumn);

/** Toutes les colonnes de la même largeur. Sans objet (false) quand elles le sont déjà. */
export function evenColumns(state, dispatch) {
  if (!isInTable(state)) return false;
  const { table, tableStart } = selectedRect(state);
  let set = false;
  table.descendants(c => { if (c.attrs.colwidth) set = true; return !set && c.type.spec.tableRole === 'row'; });
  if (!set) return false;
  if (dispatch) dispatch(eachCell(state.tr, table, tableStart, (tr, pos, cell) => { if (cell.attrs.colwidth) tr.setNodeAttribute(pos, 'colwidth', null); }));
  return true;
}

/** Le clavier dans un tableau. À placer avant les autres raccourcis : Tab y passe à la cellule suivante, même dans une liste. */
export const tableKeys = {
  Tab: (state, dispatch) => {
    if (!isInTable(state)) return false;
    if (goToNextCell(1)(state, dispatch)) return true;
    // Dernière cellule : une ligne de plus, et le curseur dans sa première cellule
    if (dispatch && room(state, 1, 0)) {
      const { table, tableStart } = selectedRect(state);
      const row = tableStart + table.content.size;
      addRowAfter(state, tr => dispatch(tr.setSelection(TextSelection.create(tr.doc, row + 3)).scrollIntoView()));
    }
    return true;
  },
  'Shift-Tab': goToNextCell(-1),
  // Au tout début d'un tableau que rien ne précède (haut du chapitre, autre tableau, saut de page) : une ligne au-dessus
  Enter: (state, dispatch) => {
    const { $from, empty } = state.selection;
    if (!empty || !isInTable(state) || $from.depth < 4) return false;
    const before = $from.before(1);
    if ($from.pos !== before + 4) return false;
    const prev = state.doc.resolve(before).nodeBefore;
    if (prev && !prev.isLeaf && prev.type !== state.schema.nodes.table) return false;
    if (dispatch) {
      const tr = state.tr.insert(before, state.schema.nodes.paragraph.create());
      dispatch(tr.setSelection(TextSelection.create(tr.doc, before + 1)).scrollIntoView());
    }
    return true;
  },
  // Tout le tableau sélectionné : retour arrière le retire (Suppr ne fait que vider les cellules)
  Backspace: (state, dispatch) => {
    const s = state.selection;
    return s instanceof CellSelection && s.isRowSelection() && s.isColSelection() ? deleteTable(state, dispatch) : false;
  },
};

/* ------------------------------------------------------------
   CHOISIR LA TAILLE — un quadrillage que l'on survole, touche ou parcourt aux flèches
------------------------------------------------------------ */
export function sizeGrid(pick) {
  const box = document.createElement('div');
  box.className = 'wr-size';
  const say = (r, c) => `${r} ligne${r > 1 ? 's' : ''} × ${c} colonne${c > 1 ? 's' : ''}`;
  box.innerHTML = `<div class="wr-size-g" role="group" aria-label="Taille du tableau">${Array.from({ length: PICK_ROWS * PICK_COLS }, (_, i) =>
    `<button type="button" tabindex="${i ? -1 : 0}" aria-label="${say(Math.floor(i / PICK_COLS) + 1, i % PICK_COLS + 1)}"></button>`).join('')}</div><p class="wr-size-n" aria-hidden="true"></p>`;
  const cells = [...box.querySelectorAll('button')];
  const show = i => {
    const r = Math.floor(i / PICK_COLS);
    const c = i % PICK_COLS;
    cells.forEach((b, k) => { b.classList.toggle('on', i >= 0 && Math.floor(k / PICK_COLS) <= r && k % PICK_COLS <= c); });
    box.lastChild.textContent = i >= 0 ? say(r + 1, c + 1) : 'Choisissez la taille';
  };
  const rank = e => cells.indexOf(e.target.closest('button'));
  box.addEventListener('pointerover', e => { const i = rank(e); if (i >= 0) show(i); });
  box.addEventListener('focusin', e => show(rank(e)));
  box.addEventListener('pointerleave', () => show(cells.indexOf(document.activeElement)));
  box.addEventListener('click', e => { const i = rank(e); if (i >= 0) pick(Math.floor(i / PICK_COLS) + 1, i % PICK_COLS + 1); });
  box.addEventListener('keydown', e => {
    const i = rank(e);
    const step = { ArrowRight: i % PICK_COLS < PICK_COLS - 1 ? 1 : 0, ArrowLeft: i % PICK_COLS ? -1 : 0, ArrowDown: i + PICK_COLS < cells.length ? PICK_COLS : 0, ArrowUp: i >= PICK_COLS ? -PICK_COLS : 0 }[e.key];
    if (i < 0 || step === undefined) return;
    e.preventDefault();
    e.stopPropagation();
    cells[i].tabIndex = -1;
    cells[i + step].tabIndex = 0;
    cells[i + step].focus();
  });
  show(-1);
  return box;
}
