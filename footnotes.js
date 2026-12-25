/* ============================================================
   NOTES DE BAS DE PAGE — la partie « écran » (write.js)
   Un appel numéroté dans le texte ; la note s'ouvre dessous dans un petit cadre, où l'on écrit, puis « Terminer ».
   Sur un téléphone, elle s'ouvre au-dessus de la barre d'outils : sous l'appel, le clavier la couvrirait.
   La numérotation vient du navigateur (compteur CSS) ; ce que les notes prennent sur la page et leurs exports sont
   dans paper.js.
============================================================ */
import { EditorState, EditorView, TextSelection, NodeSelection, StepMap, chainCommands, deleteSelection, keymap, undo, redo, inputRules, undoInputRule } from './vendor/prosemirror/pm.js';
import { N, M, toggle, typoRules } from './schema.js';
import { citeAt, citeEvents, citeViews, dropBlock, enterCite, renewCites, typePastCite, whileAway, wholeCites } from './cites.js';

let openNote = null;               // la note ouverte sous son appel

/** Le curseur entre dans la note ouverte. Tant qu'il n'y est pas, l'appel est sélectionné : une lettre tapée le remplacerait. */
export function enterNote() {
  const inner = openNote && openNote.inner;
  if (!inner) return false;
  if (!inner.hasFocus()) inner.focus();
  return true;
}

/** L'éditeur de la note ouverte, ou null : la barre d'outils met en forme ce qui y est sélectionné. */
export const noteView = () => (openNote ? openNote.inner : null);

/** Elle s'en va tout entière : la citation qu'on en retire y était seule. */
export const dropNote = () => { if (openNote) openNote.drop(); };

/** Une note est ouverte et cet élément n'en fait pas partie. */
export const outsideNote = el => !!openNote && !openNote.dom.contains(el) && !(openNote.box && openNote.box.contains(el));

export function insertFootnote(state, dispatch) {
  const { $to } = state.selection;
  if (!$to.parent.inlineContent || [N.footnote, N.figure, N.citation].includes($to.parent.type)) return false;
  if (dispatch) {
    const tr = state.tr.insert($to.pos, N.footnote.create());
    dispatch(tr.setSelection(NodeSelection.create(tr.doc, $to.pos)));
    enterNote();                    // tout de suite : on peut taper la note sans attendre
  }
  return true;
}

export class FootnoteView {
  /** env : french() → typographie française pendant la frappe ; sight : ce que les barres de l'éditeur couvrent ; changed() : la note ou sa sélection a changé ;
      tray() → la place des notes en plein écran sur un téléphone, sinon null ; show(el) : fait défiler le texte jusqu'à lui ;
      cite(edit) : la fenêtre « Citer une source », ou « Modifier » celle qui est ici. */
  constructor(node, view, getPos, env) {
    this.node = node; this.outer = view; this.getPos = getPos; this.inner = null; this.box = null; this.env = env;
    this.dom = document.createElement('span');
    this.dom.className = 'wr-fnref';
    this.dom.setAttribute('role', 'button');
    this.dom.setAttribute('aria-label', 'Note de bas de page');
    this.dom.title = 'Note de bas de page : ' + (node.textContent || 'vide');
  }
  selectNode() { this.dom.classList.add('ProseMirror-selectednode'); if (!this.inner) this.open(); }
  deselectNode() { this.dom.classList.remove('ProseMirror-selectednode'); if (this.inner) this.close(); }
  /** Le curseur revient dans le texte, juste après l'appel. */
  leave() {
    const pos = this.getPos() + this.node.nodeSize;
    this.outer.dispatch(this.outer.state.tr.setSelection(TextSelection.create(this.outer.state.doc, pos)));
    this.outer.focus();
    return true;
  }
  open() {
    const tray = this.env.tray();
    const box = (tray || this.dom).appendChild(document.createElement('span'));
    box.className = 'wr-fnbox';
    this.box = box;
    openNote = this;
    const leave = () => this.leave();
    this.inner = new EditorView(box, {
      state: EditorState.create({
        doc: this.node,
        plugins: [wholeCites(), inputRules({ rules: typoRules(this.env.french(), { inline: true }) }), keymap({
          Backspace: chainCommands(undoInputRule, deleteSelection, dropBlock), Delete: deleteSelection,
          // Tout sélectionner, c'est toute la note : laissé au navigateur, ce serait tout le chapitre, que la touche suivante effacerait
          'Mod-a': ({ doc, tr }, dispatch) => { dispatch(tr.setSelection(TextSelection.create(doc, 0, doc.content.size))); return true; },
          'Mod-z': () => undo(this.outer.state, this.outer.dispatch), 'Mod-y': () => redo(this.outer.state, this.outer.dispatch),
          'Shift-Mod-z': () => redo(this.outer.state, this.outer.dispatch),
          'Mod-b': toggle(M.strong), 'Mod-i': toggle(M.em), 'Mod-u': toggle(M.underline), 'Mod-Alt-c': () => { this.env.cite(); return true; }, Enter: leave, Escape: leave,
        })],
      }),
      ...this.env.sight,
      attributes: { class: 'wr-fnedit', spellcheck: 'true', lang: 'fr', 'aria-label': 'Texte de la note' },
      nodeViews: citeViews,
      transformPasted: slice => renewCites(slice, true),
      handleTextInput: (v, from, to, text) => typePastCite(v, text, from, to),
      dispatchTransaction: tr => this.dispatchInner(tr),
      handleDOMEvents: { ...citeEvents, keydown: (v, e) => { if (!enterCite(v, e)) return citeEvents.keydown(v, e); this.env.cite(true); return true; }, mousedown: () => { if (this.outer.hasFocus()) this.inner.focus(); } },
    });
    const foot = box.appendChild(document.createElement('span'));
    foot.className = 'wr-fnact';
    const button = (where, text, run) => {
      const b = where.appendChild(document.createElement('button'));
      b.type = 'button';
      b.textContent = text;
      b.addEventListener('mousedown', e => e.preventDefault());
      b.addEventListener('click', run);
      return b;
    };
    this.source = button(box, '', () => {
      const { state } = this.inner;
      const edit = !!citeAt(state);
      if (!edit && !state.selection.to) this.inner.dispatch(state.tr.setSelection(TextSelection.atEnd(state.doc)));        // la note vient de s'ouvrir : la source va à la suite de ce qu'elle dit
      this.env.cite(edit);
    });
    this.source.className = 'wr-fnsrc';
    this.sourced();
    button(foot, 'Supprimer la note', () => this.drop());
    button(foot, 'Terminer', leave);
    // La note s'ouvre sous son appel, sans sortir de la feuille
    requestAnimationFrame(() => {
      if (!this.inner) return;
      const sheet = this.dom.closest('.wr-sheet');
      if (tray) this.env.show(this.dom);       // l'appel reste en vue au-dessus
      else if (sheet) {
        const s = sheet.getBoundingClientRect();
        const b = box.getBoundingClientRect();
        const k = s.width / sheet.offsetWidth || 1;          // la feuille peut être réduite à l'écran
        const over = b.right - (s.right - 12);
        if (over > 0) box.style.left = `${-Math.min(over, b.left - s.left - 12) / k}px`;
      }
      if (openNote === this && !document.querySelector('.modal-overlay:not(.hidden)')) enterNote();        // une fenêtre s'est ouverte entre-temps : on y écrit déjà
    });
  }
  /** En haut de la note : « Modifier la citation » choisie, ou la seule qu'elle contient ; « Citer une source » si elle n'en a pas ; rien si l'on ne sait pas laquelle. */
  sourced() {
    const { state } = this.inner;
    const one = !!citeAt(state);
    let some = false;
    state.doc.forEach(n => { some = some || n.type === N.citation; });
    this.source.textContent = one ? 'Modifier la citation' : 'Citer une source';
    this.source.hidden = some && !one;
  }
  drop() {
    const pos = this.getPos();
    this.outer.dispatch(this.outer.state.tr.delete(pos, pos + this.node.nodeSize));
    this.outer.focus();
  }
  close() { if (openNote === this) openNote = null; this.inner.destroy(); this.inner = null; if (this.box) this.box.remove(); this.box = null; }
  dispatchInner(tr) {
    const { state, transactions } = this.inner.state.applyTransaction(tr);
    this.inner.updateState(state);
    this.sourced();
    if (tr.getMeta('fromOutside')) { whileAway(this.inner); return; }
    if (!tr.docChanged) this.env.changed();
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
  stopEvent(event) { return !!this.box && this.box.contains(event.target); }
  ignoreMutation() { return true; }
}
