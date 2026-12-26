/* ============================================================
   LA BARRE D'OUTILS de l'éditeur — boutons, petits menus, panneaux (write.js)
   Une seule description des commandes (TOOLS) pour toutes les barres : celle du texte, et celles d'un tableau, d'une image
   et d'une citation, qui n'apparaissent que quand on y est.

   Tout tient sur une ligne, notes et images comprises. Sur un grand écran, la police, la taille et les couleurs ont leur
   bouton ; ailleurs elles se réunissent sous « Aa », les alignements et les listes sous un seul bouton (classes l et s).

   Au téléphone (env.hand()), huit commandes, chacune avec son nom, juste au-dessus du clavier : la barre d'une seule
   ligne au ras du clavier est la plus rapide à utiliser. Ce qu'un bouton ouvre prend place entre le texte et elle : rien
   ne recouvre la ligne qu'on écrit, et rien ne tremble quand le texte défile.

   La mise en forme des mots ne touche que ceux qui sont sélectionnés (schema.js) ; la police de tout le texte se choisit
   dans « Mise en page ».
============================================================ */
import {
  CellSelection, redo, undoDepth, redoDepth, isInTable, mergeCells, splitCell, deleteTable,
} from './vendor/prosemirror/pm.js';
import * as P from './paper.js';
import * as T from './tables.js';
import * as F from './figures.js';
import {
  N, M, schema, blockStyle, alignAt, ancestor, faceAt, linkAt, markActive, toggle, setStyle, setAlign, setFace, setMark,
  toggleList, indent, clearFormat, insertLeaf,
} from './schema.js';
import { insertFootnote, noteView } from './footnotes.js';
import { citeAt } from './cites.js';

const MAC = typeof navigator !== 'undefined' && /Mac|iP(hone|ad|od)/.test(navigator.platform || '');
const keyText = k => (MAC ? k.replace('Ctrl+Alt+', '⌥⌘').replace('Ctrl+Maj+', '⇧⌘').replace('Ctrl+', '⌘') : k);
const STYLES = [['p', 'Texte'], ['h1', 'Titre 1'], ['h2', 'Titre 2'], ['h3', 'Titre 3'], ['quote', 'Citation']];
const ALIGN_NAMES = { left: 'à gauche', center: 'centré', right: 'à droite', justify: 'justifié' };

// Ce qu'un clavier français n'a pas, ou cache bien
const SIGNS = [
  ['Majuscules accentuées', 'À Â Ç É È Ê Ë Î Ï Ô Ù Û Œ Æ'],
  ['Ponctuation', '« » “ ” ‘ – — … • · § ¶ † ‡ ° № ª º'],
  ['Calcul', '± × ÷ ≠ ≈ ≤ ≥ < > ∞ √ ∑ ½ ¼ ¾ ‰ ¹ ² ³'],
  ['Flèches et signes', '→ ← ↔ ↑ ↓ ⇒ € £ $ © ® ™'],
  ['Lettres grecques', 'α β γ δ ε θ λ μ π ρ σ τ φ χ ψ ω Δ Σ Ω'],
];

/**
 * env : view() → l'éditeur ou null, locked() → pourquoi on ne peut pas écrire, sheet() → la feuille (paper.sheetOf),
 *       addImages(), swapImage(),
 *       titles() → le panneau des titres du texte, act(nom, …) : les actions de write.js, icon(nom), esc(texte),
 *       full() → le texte prend-il tout l'écran (téléphone, tablette) ?, hand() → et la barre est-elle en bas (téléphone) ?,
 *       small() → l'écran est-il trop étroit pour écrire sur une page A4 ?, sight() : la place vient de changer, garder la
 *       ligne qu'on écrit sous les yeux.
 */
export function createToolbar(env) {
  const { icon, esc } = env;
  const $ = id => document.getElementById(id);
  const view = () => env.view();
  /** Là où l'on écrit : la note ouverte, sinon le texte. */
  const pen = () => noteView() || view();
  const inside = type => st => !!ancestor(st.selection.$from, type);
  const inFigure = st => !!F.figureAt(st);
  const align = a => (st, dispatch) => setAlign(a, env.sheet().layout.align === 'justify' ? 'justify' : 'left')(st, dispatch);
  const alignNow = st => alignAt(st, env.sheet().layout.align === 'justify' ? 'justify' : 'left');
  const alignTool = (a, label, cap, key) => ({ label, cap, key, ic: `align-${a}`, run: align(a), active: st => alignNow(st) === a, able: st => !inFigure(st) });
  const place = a => ({ run: F.setFigure({ align: a }), active: st => { const f = F.figureAt(st); return !!f && f.node.attrs.align === a; } });
  const width = (label, w) => ({ label, run: F.setFigure({ w }), active: st => { const f = F.figureAt(st); return !!f && f.node.attrs.w === w; } });

  /**
   * Les commandes, par nom (data-tool). mark : une mise en forme ; run : une commande ; menu : un petit menu sous le
   * bouton ; panel : un panneau à la place du menu ; able : utilisable ici ; active : déjà en place ; when : affichée
   * seulement quand elle a un sens ; face(state) : ce que le bouton affiche là où l'on est ; on : 'l' (grand écran) ou
   * 's' (les autres) ou 'h' (téléphone) ; cap : son nom en un mot, écrit sous l'icône au téléphone ; away : ouvre une fenêtre, le curseur y va ;
   * words : la commande porte sur des mots, donc aussi sur ceux d'une note ouverte ; shown() : a-t-elle sa place dans le
   * menu, ici ? ; spare : au téléphone, le bouton n'est là que lorsqu'il sert.
   */
  const words = st => { const f = F.figureAt(st); return !f || !f.whole; };       // une image sélectionnée n'a pas de mots
  const page = (label, ic, ...what) => ({ label, ic, away: true, run: () => env.act(...what) });
  const TOOLS = {
    // Première ligne : le texte ouvert
    title: { label: 'Les titres de ce texte', panel: () => env.titles() },
    page: { label: 'Autres actions', menu: ['versions', 'find', 'relire', 'layout', 'refs', 'sheets', '-', 'send', 'print', 'export', 'import', 'focus', '-', 'stuck'] },
    versions: page('Versions enregistrées', 'clock', 'history'),
    find: { ...page('Rechercher et remplacer', 'search', 'find', true), key: 'Ctrl+F' },
    relire: page('Relecture, IA, plagiat', 'pencil', 'relire'),
    layout: page('Mise en page', 'doc', 'layout'),
    refs: { ...page('Citations et bibliographie', 'book', 'cite', false, true), shown: () => env.cites() },
    send: page('Envoyer à quelqu\'un', 'send', 'export', '', 'send'),
    print: page('Imprimer', 'printer', 'export', '', 'print'),
    export: page('Exporter', 'download', 'export'),
    import: page('Importer un fichier', 'upload', 'import'),
    focus: { ...page('Mode concentration', 'target', 'focus', true), shown: () => !env.full() },
    stuck: page('Je bloque', 'sprout', 'stuck'),
    sheets: { ...page('Voir les pages A4', 'layout', 'flip'), shown: () => env.small() },
    undo: { label: 'Annuler', key: 'Ctrl+Z', ic: 'undo', run: env.undo, able: st => undoDepth(st) > 0 },
    redo: { label: 'Rétablir', key: 'Ctrl+Y', ic: 'redo', run: env.redo, able: st => redoDepth(st) > 0, spare: true },
    styles: { label: 'Style du paragraphe', on: 'h', text: 'T', cap: st => STYLES.find(x => x[0] === blockStyle(st))[1], panel: stylePanel, able: st => !isInTable(st) && !inFigure(st) },
    font: { label: 'Police', on: 'l', field: true, words: true, able: words, panel: fontPanel, face: st => faceAt(st, 'font', env.sheet()) || 'Plusieurs polices' },
    size: { label: 'Taille', on: 'l', field: true, words: true, able: words, panel: sizePanel, face: st => numText(faceAt(st, 'size', env.sheet())) || '…' },
    strong: { label: 'Gras', cap: 'Gras', key: 'Ctrl+B', text: 'G', words: true, able: words, mark: M.strong },
    em: { label: 'Italique', cap: 'Italique', key: 'Ctrl+I', text: 'I', words: true, able: words, mark: M.em },
    underline: { label: 'Souligné', on: 'l', key: 'Ctrl+U', text: 'S', words: true, able: words, mark: M.underline },
    ink: { label: 'Couleur et surligneur', on: 'l', text: 'A', words: true, able: words, panel: inkPanel },
    more: { label: 'Autres mises en forme', on: 'l', text: 'Aa', words: true, able: words, menu: ['strike', 'sup', 'sub', '-', 'clear'] },
    text: { label: 'Police, taille et couleur', cap: 'Police', on: 's', text: 'Aa', words: true, able: words, panel: textPanel },
    strike: { label: 'Barré', text: 'ab', words: true, mark: M.strike },
    sup: { label: 'Exposant', key: 'Ctrl+.', text: 'x<sup>2</sup>', words: true, mark: M.sup },
    sub: { label: 'Indice', key: 'Ctrl+,', text: 'x<sub>2</sub>', words: true, mark: M.sub },
    clear: { label: 'Effacer la mise en forme', ic: 'clear', words: true, run: clearFormat },
    align: { label: 'Alignement et retrait', on: 'l', icon: st => `align-${alignNow(st)}`, menu: ['left', 'center', 'right', 'justify', '-', 'indent', 'outdent'], able: st => !inFigure(st) },
    para: { label: 'Listes, alignement et retrait', cap: 'Liste', on: 's', icon: st => (env.hand() ? 'list-ul' : `align-${alignNow(st)}`), menu: ['ul', 'ol', '-', 'left', 'center', 'right', 'justify', '-', 'indent', 'outdent'], able: st => !inFigure(st) },
    left: alignTool('left', 'Aligner à gauche', 'À gauche', 'Ctrl+Maj+L'),
    center: alignTool('center', 'Centrer', 'Centré', 'Ctrl+Maj+E'),
    right: alignTool('right', 'Aligner à droite', 'À droite', 'Ctrl+Maj+R'),
    justify: alignTool('justify', 'Justifier', 'Justifié', 'Ctrl+Maj+J'),
    indent: { label: 'Augmenter le retrait', cap: 'Retrait +', key: 'Tab', ic: 'indent', run: indent(1), able: indent(1) },
    outdent: { label: 'Diminuer le retrait', cap: 'Retrait −', key: 'Maj+Tab', ic: 'outdent', run: indent(-1), able: indent(-1) },
    ul: { label: 'Liste à puces', cap: 'Puces', on: 'l', ic: 'list-ul', run: toggleList(N.bullet_list), active: inside(N.bullet_list), able: st => !inFigure(st) },
    ol: { label: 'Liste numérotée', cap: 'Numéros', on: 'l', ic: 'list-ol', run: toggleList(N.ordered_list), active: inside(N.ordered_list), able: st => !inFigure(st) },
    note: { label: 'Note de bas de page', key: 'Ctrl+Alt+F', ic: 'footnote', word: 'Note', cap: 'Note', run: insertFootnote, able: insertFootnote },
    image: { label: 'Image', ic: 'image', word: 'Image', cap: 'Image', run: () => env.addImages() },
    insert: { label: 'Insérer', text: 'Insérer', small: 'plus', cap: 'Insérer', menu: ['cite', 'table', 'link', 'quote', 'scene', 'pb', 'signs'] },
    cite: { ...page('Citer une source', 'book', 'cite'), cap: 'Citer une source', key: 'Ctrl+Alt+C', words: true, able: words },
    table: { label: 'Tableau', cap: 'Tableau', ic: 'table', panel: gridPanel, able: st => !isInTable(st) && !inFigure(st) },
    link: { label: 'Lien', cap: 'Lien', key: 'Ctrl+K', ic: 'link', words: true, panel: linkPanel, active: st => { const l = linkAt(st); return !!(l && l.href); }, able: st => !(st.selection instanceof CellSelection) && !inFigure(st) },
    quote: { label: 'Citation longue', cap: 'Citation longue', text: '«\u00A0»', run: (st, d, v) => setStyle(blockStyle(st) === 'quote' ? 'p' : 'quote')(st, d, v), active: st => blockStyle(st) === 'quote', able: st => !isInTable(st) && !inFigure(st) },
    scene: { label: 'Séparateur * * *', cap: 'Séparateur', ic: 'scene', run: insertLeaf(N.scene_break), able: insertLeaf(N.scene_break) },
    pb: { label: 'Saut de page', cap: 'Saut de page', key: 'Ctrl+Entrée', ic: 'pagebreak', run: insertLeaf(N.page_break), able: insertLeaf(N.page_break) },
    signs: { label: 'Caractères spéciaux', cap: 'Signes', text: 'Ω', panel: signsPanel },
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
    // La barre d'une image
    figSize: { label: 'Taille de l\'image', text: 'Taille', menu: ['figS', 'figM', 'figL'] },
    figS: width(...F.WIDTHS[0]), figM: width(...F.WIDTHS[1]), figL: width(...F.WIDTHS[2]),
    figLeft: { label: 'Image à gauche', ic: 'align-left', ...place('left') },
    figCenter: { label: 'Image au centre', ic: 'align-center', ...place(null) },
    figRight: { label: 'Image à droite', ic: 'align-right', ...place('right') },
    figCaption: { label: 'Écrire la légende', text: 'Légende', run: F.toCaption },
    figSwap: { label: 'Remplacer l\'image', text: 'Remplacer', run: () => env.swapImage() },
    figDrop: { label: 'Supprimer l\'image', ic: 'trash', run: F.dropFigure },
    // La barre d'une citation
    citeEdit: { ...page('Modifier la citation', '', 'cite', true), text: 'Modifier' },
    citeDrop: { label: 'Retirer la citation', text: 'Retirer', run: () => env.act('uncite') },
  };
  const BARS = {
    wrHist: ['undo', 'redo'],
    wrTools: ['style', 'styles', 'font', 'size', '-', 'strong', 'em', 'underline', 'ink', 'more', 'text', '-', 'align', 'para', 'ul', 'ol', '-', 'note', 'image', 'insert'],
    wrTbar: ['row', 'col', 'head', 'merge', 'split', '-', 'tableDrop'],
    wrIbar: ['figSize', '-', 'figLeft', 'figCenter', 'figRight', '-', 'figCaption', 'figSwap', 'figDrop'],
    wrCbar: ['citeEdit', 'citeDrop'],
  };
  const numText = v => (v ? String(v).replace('.', ',') : '');
  const titleOf = t => t.label + (t.key ? ` (${keyText(t.key)})` : '');
  const face = t => (t.ic ? icon(t.ic) : t.text ? `<span aria-hidden="true">${t.text}</span>` : '');
  const pressed = t => (t.mark || t.active ? ' aria-pressed="false"' : '');

  function button(name) {
    const t = TOOLS[name];
    const opens = t.menu || t.panel;
    const wide = (t.text && t.text.length > 3 && !t.mark) || t.word ? ' wide' : '';
    return `<button type="button" class="wr-btn wr-t-${name}${wide}${t.on ? ` on-${t.on}` : ''}${t.field ? ' wr-field' : ''}" data-tool="${name}" aria-label="${esc(titleOf(t))}" title="${esc(titleOf(t))}"${pressed(t)}${opens ? ' aria-expanded="false" aria-controls="wrPop"' : ''}>`
      + `${t.icon ? icon('align-left') : t.face ? '<span class="wr-face" aria-hidden="true"></span>' : face(t)}${t.word ? `<span class="wr-word">${t.word}</span>` : ''}${t.small ? icon(t.small, 'wr-small') : ''}${opens ? icon('chevron-down', 'ic-sm') : ''}${t.cap ? `<span class="wr-cap" aria-hidden="true">${typeof t.cap === 'string' ? t.cap : ''}</span>` : ''}</button>`;
  }

  /** Dessine les barres dans la page et pose les écoutes. */
  function build() {
    for (const [bar, names] of Object.entries(BARS)) {
      $(bar).innerHTML = names.map(name => (name === '-' ? '<span class="wr-sep" aria-hidden="true"></span>'
        : name === 'style' ? `<select id="wrStyle" class="wr-style" aria-label="Style du paragraphe" title="Style du paragraphe">${STYLES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select>`
          : button(name))).join('');
    }
    const top = $('wrTop');
    const el = $('wrPop');
    // Un bouton de la barre ne prend pas le curseur au texte. Certains téléphones défont quand même ce qui était
    // sélectionné : les mots le redeviennent, pour que la commande porte sur eux et sur rien d'autre.
    let held = null;
    top.addEventListener('pointerdown', () => { const v = pen(); held = v && !v.state.selection.empty ? { v, doc: v.state.doc, sel: v.state.selection } : null; }, true);
    top.addEventListener('mousedown', e => { if (e.target.closest('button[data-tool], .wr-pop, .wr-clock') && !e.target.closest('input')) e.preventDefault(); });
    top.addEventListener('click', e => {
      const h = held;
      held = null;
      if (h && h.v === pen() && h.v.state.selection.empty && h.v.state.doc === h.doc) h.v.dispatch(h.v.state.tr.setSelection(h.sel));
    }, true);
    top.addEventListener('click', e => {
      const b = e.target.closest('button[data-tool]');
      if (b && view()) use(b.dataset.tool, b, e.detail === 0);
    });
    el.addEventListener('keydown', e => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      const all = [...el.querySelectorAll('.wr-item:not(:disabled)')].filter(b => b.offsetParent);
      const i = all.indexOf(document.activeElement);
      if (i < 0) return;
      e.preventDefault();
      all[(i + (e.key === 'ArrowDown' ? 1 : all.length - 1)) % all.length].focus();
    });
    el.addEventListener('focusout', e => { if (e.relatedTarget && !e.relatedTarget.closest('#wrPop')) close(); });
    $('wrTools').addEventListener('scroll', () => close(), { passive: true });
    $('wrStyle').addEventListener('change', e => { setStyle(e.target.value)(view().state, view().dispatch, view()); view().focus(); });
  }

  /** byKey : le bouton a été actionné au clavier, qui reste alors dans le petit menu. */
  function use(name, btn, byKey) {
    const t = TOOLS[name];
    const v = t.words ? pen() : view();
    if (t.menu || t.panel) {
      const deeper = !!pop && $('wrPop').contains(btn);         // un panneau ouvert depuis un autre : il prend sa place
      if (!deeper && pop && pop.name === name) close(byKey);
      else open(name, deeper ? pop.btn : btn, byKey);
      return;
    }
    const stay = !t.away && !!pop && !!btn && !!btn.closest('.wr-keep');   // on règle souvent plusieurs choses d'un coup
    const from = pop && pop.btn;
    if (!stay) close();
    if (t.away && byKey && from) from.focus();                  // la fenêtre qui s'ouvre y rendra le clavier
    if (t.mark) toggle(t.mark)(v.state, v.dispatch);
    else t.run(v.state, v.dispatch, v);
    if (name !== 'note' && !t.away && !(stay && byKey)) v.focus();
  }

  /* ---------- petits menus et panneaux : sous leur bouton, un seul à la fois ---------- */
  let pop = null;             // { name, btn, byKey, sync }
  function open(name, btn, byKey) {
    close();
    const t = TOOLS[name];
    const el = $('wrPop');
    pop = { name, btn, byKey, sync: null };
    btn.setAttribute('aria-expanded', 'true');
    el.setAttribute('aria-label', t.label);
    if (t.panel) el.replaceChildren(t.panel());
    else {
      el.innerHTML = t.menu.filter(id => id === '-' || !TOOLS[id].shown || TOOLS[id].shown()).map(id => {
        if (id === '-') return '<span class="wr-pop-sep" aria-hidden="true"></span>';
        const x = TOOLS[id];
        return `<button type="button" class="wr-item wr-t-${id}" data-tool="${id}"${pressed(x)}>${face(x) ? `<span class="wr-item-i">${face(x)}</span>` : ''}<span class="wr-item-l">${esc(x.label)}</span>${typeof x.cap === 'string' ? `<span class="wr-item-c" aria-hidden="true">${esc(x.cap)}</span>` : ''}${x.key ? `<kbd>${esc(keyText(x.key))}</kbd>` : ''}</button>`;
      }).join('');
    }
    el.dataset.of = name;
    el.classList.remove('hidden');
    els = null;
    refresh();
    put();
    const input = el.querySelector('input');
    const first = el.querySelector('button:not(:disabled)');
    if (input) { input.focus(); input.select(); } else if (byKey && first) first.focus();
  }
  function put() {
    const el = $('wrPop');
    const on = el.querySelector('.wr-fonts [aria-pressed="true"]');
    el.classList.toggle('from-top', !!pop.btn.closest('.wr-line'));
    // Au téléphone, il prend place au-dessus de la barre, ou descend de la première ligne (write.css)
    if (env.hand()) {
      el.style.top = el.style.left = el.style.maxHeight = '';
      el.scrollTop = on ? Math.max(0, on.offsetTop - 90) : 0;
      env.sight();
      return;
    }
    const top = $('wrTop').getBoundingClientRect();
    const b = pop.btn.getBoundingClientRect();
    const vv = window.visualViewport;
    const seen = vv ? vv.offsetTop + vv.height : window.innerHeight;     // sans le clavier d'une tablette
    el.style.top = `${b.bottom - top.top + 6}px`;
    el.style.maxHeight = `${Math.max(150, seen - b.bottom - 16)}px`;
    el.style.left = `${Math.max(8, Math.min(b.left - top.left, top.width - el.offsetWidth - 8))}px`;
    if (on) el.scrollTop = Math.max(0, on.offsetTop - 90);
  }
  function close(back) {
    if (!pop) return;
    const { btn, byKey } = pop;
    const el = $('wrPop');
    const held = el.contains(document.activeElement);
    pop = null;
    btn.setAttribute('aria-expanded', 'false');
    el.classList.add('hidden');
    el.replaceChildren();
    els = null;
    if (back && held && byKey) btn.focus();       // venu au clavier depuis la barre, on y revient ; sinon, au texte
    else if (back && view()) pen().focus();
  }
  const done = () => { close(); pen().focus(); };
  const make = (cls, html) => { const el = document.createElement('div'); el.className = cls; el.innerHTML = html; return el; };

  /* ---------- police et taille ---------- */
  const forWhat = () => (pen().state.selection.empty ? 'Pour ce que vous allez écrire' : 'Pour les mots sélectionnés');
  const setLook = (what, value) => { const v = pen(); setFace(what, value, env.sheet())(v.state, v.dispatch); refresh(); };
  /** En tête des panneaux : à quoi le choix s'applique, et le chemin vers le réglage de tout le texte (une autre fenêtre). */
  const headRow = () => `<div class="wr-pop-top"><p class="wr-pop-h">${forWhat()}</p><button type="button" class="linklike wr-whole" data-tool="layout">Changer tout le texte</button></div>`;
  const css = name => P.fontStack(name).replace(/"/g, '\'');

  function fontPanel() {
    let group = '';
    const el = make('wr-fonts', `${headRow()}${P.FACES.map(f => {
      const head = f.group === group ? '' : `<p class="wr-pop-g">${f.group}</p>`;
      group = f.group;
      return `${head}<button type="button" class="wr-item" data-font="${f.name}" aria-pressed="false" style="font-family:${css(f.name)}">${f.name}</button>`;
    }).join('')}`);
    el.addEventListener('click', e => { const b = e.target.closest('[data-font]'); if (b) { setLook('font', b.dataset.font); done(); } });
    const now = faceAt(pen().state, 'font', env.sheet());
    for (const b of el.querySelectorAll('[data-font]')) b.setAttribute('aria-pressed', String(b.dataset.font === now));
    return el;
  }

  function sizePanel() {
    const now = faceAt(pen().state, 'size', env.sheet());
    const el = make('wr-sizes', `${headRow()}<div>${P.SIZES.map(z => `<button type="button" data-z="${z}" aria-pressed="${z === now}">${z}</button>`).join('')}</div>`);
    el.addEventListener('click', e => { const b = e.target.closest('[data-z]'); if (b) { setLook('size', Number(b.dataset.z)); done(); } });
    return el;
  }

  /** Le style du paragraphe, au téléphone : chacun s'affiche comme il sera, d'un toucher. */
  function stylePanel() {
    const now = blockStyle(view().state);
    const el = make('wr-styles', STYLES.map(([v, l]) => `<button type="button" class="wr-st-${v}" data-style="${v}" aria-pressed="${v === now}">${l}</button>`).join(''));
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-style]');
      if (!b) return;
      close();
      setStyle(b.dataset.style)(view().state, view().dispatch, view());
      view().focus();
    });
    return el;
  }

  /* ---------- couleurs ---------- */
  const hiKey = m => (m ? m.attrs.color || 'yellow' : 'none');
  const inkRows = () => `<p class="wr-pop-g">Couleur du texte</p><div class="wr-inks">${P.INKS.map(([c, n]) => `<button type="button" data-ink="${c}" aria-label="${n}" title="${n}" aria-pressed="false" style="--c:${c ? `#${c}` : '#1b2526'}"></button>`).join('')}</div>
    <p class="wr-pop-g">Surligneur</p><div class="wr-inks wr-his"><button type="button" data-hi="none" class="none" aria-label="Aucun" title="Aucun" aria-pressed="false"></button>${P.HILITES.map(([k, n, c]) => `<button type="button" data-hi="${k || 'yellow'}" aria-label="${n}" title="${n}" aria-pressed="false" style="--c:#${c}"></button>`).join('')}</div>`;
  function inkClicks(el) {
    el.addEventListener('click', e => {
      const v = pen();
      const b = e.target.closest('[data-ink], [data-hi]');
      if (!b) return;
      if (b.dataset.hi) setMark(M.highlight, b.dataset.hi === 'none' ? null : { color: b.dataset.hi === 'yellow' ? null : b.dataset.hi })(v.state, v.dispatch);
      else setMark(M.color, b.dataset.ink ? { c: b.dataset.ink } : null)(v.state, v.dispatch);
      v.focus();
    });
  }
  /** La couleur et le surligneur là où l'on est (ceux du premier mot d'une sélection). */
  function inkSync(el, st) {
    const { $from, $to, empty } = st.selection;
    const marks = empty ? st.storedMarks || $from.marks() : $from.marksAcross($to) || [];
    const c = M.color.isInSet(marks);
    const h = M.highlight.isInSet(marks);
    for (const b of el.querySelectorAll('[data-ink]')) b.setAttribute('aria-pressed', String(b.dataset.ink === (c ? c.attrs.c : '')));
    for (const b of el.querySelectorAll('[data-hi]')) b.setAttribute('aria-pressed', String(b.dataset.hi === hiKey(h)));
  }
  function inkPanel() {
    const el = make('wr-ink', `<p class="wr-pop-h">${forWhat()}</p>${inkRows()}`);
    inkClicks(el);
    pop.sync = st => inkSync(el, st);
    return el;
  }

  /** « Aa » sur un écran étroit : la police, la taille, les autres mises en forme et les couleurs, d'un seul tenant. */
  function textPanel() {
    const el = make('wr-text-p wr-keep', `${headRow()}
      <div class="wr-row"><button type="button" class="wr-btn wr-field wr-t-font" data-tool="font" aria-label="Police"><span class="wr-face" aria-hidden="true"></span>${icon('chevron-down', 'ic-sm')}</button>
        <span class="wr-step"><button type="button" data-by="-1" aria-label="Texte plus petit">${icon('minus')}</button><output aria-label="Taille"></output><button type="button" data-by="1" aria-label="Texte plus grand">${icon('plus')}</button></span></div>
      <div class="wr-row">${['underline', 'strike', 'sup', 'sub', 'clear'].map(id => `<button type="button" class="wr-btn wr-t-${id}" data-tool="${id}" aria-label="${esc(TOOLS[id].label)}" title="${esc(TOOLS[id].label)}"${pressed(TOOLS[id])}>${face(TOOLS[id])}</button>`).join('')}</div>${inkRows()}`);
    inkClicks(el);
    const size = () => faceAt(pen().state, 'size', env.sheet());
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-by]');
      if (!b) return;
      const now = size() || env.sheet().body.z;
      const next = Number(b.dataset.by) > 0 ? P.SIZES.find(z => z > now) : [...P.SIZES].reverse().find(z => z < now);
      if (next) setLook('size', next);
    });
    pop.sync = st => {
      el.querySelector('.wr-pop-h').textContent = forWhat();
      el.querySelector('output').textContent = numText(size()) || '…';
      inkSync(el, st);
    };
    return el;
  }

  /* ---------- insérer ---------- */
  function gridPanel() {
    return T.sizeGrid((rows, cols) => { close(); T.insertTable(rows, cols)(view().state, view().dispatch); view().focus(); });
  }

  function signsPanel() {
    const el = make('wr-signs', SIGNS.map(([name, list]) => `<p class="wr-pop-g">${name}</p><div>${list.split(' ').map(c => `<button type="button" data-sign="${esc(c)}">${esc(c)}</button>`).join('')}</div>`).join(''));
    el.addEventListener('click', e => {
      const b = e.target.closest('[data-sign]');
      if (!b) return;
      const v = pen();
      if (v.state.selection.$from.parent.inlineContent) v.dispatch(v.state.tr.insertText(b.dataset.sign).scrollIntoView());
      done();
    });
    return el;
  }

  /** L'adresse d'un lien : sur le texte sélectionné, sur le lien où l'on est, ou écrite telle quelle si rien n'est sélectionné. */
  function linkPanel() {
    const v = pen();
    const l = linkAt(v.state);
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
    const drop = () => { if (l) v.dispatch(v.state.tr.removeMark(l.from, l.to, M.link)); done(); };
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
      const { state } = v;
      const { from, to } = l || state.selection;
      const tr = state.tr;
      if (from === to) tr.insert(from, schema.text(input.value.trim(), [mark]));
      else tr.removeMark(from, to, M.link).addMark(from, to, mark);
      v.dispatch(tr);
      done();
    });
    return form;
  }
  /** Ctrl+K : directement l'adresse du lien, sous « Insérer ». */
  function openLink() {
    if (TOOLS.link.able(pen().state)) open('link', $('wrTools').querySelector('[data-tool="insert"]'));
    return true;
  }

  /* ---------- les barres suivent le curseur ---------- */
  let els = null;
  /** Ce qui est en place, ce qui est possible ici, la barre du tableau, de l'image ou de la citation où l'on est. */
  function refresh() {
    const v = view();
    if (!v) return;
    const s = v.state;
    const w = pen().state;          // les mots où l'on est : ceux d'une note ouverte, sinon ceux du texte
    if (!els) els = [...$('wrTop').querySelectorAll('[data-tool]')].map(b => [b, TOOLS[b.dataset.tool]]);
    const free = !env.locked();
    const table = free && isInTable(s);
    const fig = free && inFigure(s);
    const cite = free && !!citeAt(s);                // elle passe avant le tableau ou la légende où elle se trouve
    for (const [id, show] of [['wrTbar', table && !cite], ['wrIbar', fig && !cite], ['wrCbar', cite]]) {
      if ($(id).classList.contains('hidden') !== show) continue;
      $(id).classList.toggle('hidden', !show);
      if (!show && pop && pop.btn.closest(`#${id}`)) close();
    }
    for (const [b, t] of els) {
      if (t.when) b.classList.toggle('hidden', !table || !t.when(s));
      if (t.mark) b.setAttribute('aria-pressed', String(markActive(w, t.mark)));
      else if (t.active) b.setAttribute('aria-pressed', String(!!t.active(t.words ? w : s)));
      if (t.able) { const can = !!t.able(t.words ? w : s); b.disabled = !can; if (t.spare) b.classList.toggle('spare', !can); }
      if (typeof t.cap === 'function') { const el = b.querySelector('.wr-cap'); const txt = t.cap(s); if (el.textContent !== txt) { el.textContent = txt; b.setAttribute('aria-label', `${t.label} : ${txt}`); } }
      if (t.face) { const el = b.querySelector('.wr-face'); const txt = t.face(w); if (el && el.textContent !== txt) el.textContent = txt; }
      if (t.icon) { const el = b.querySelector('use'); const href = `#i-${t.icon(s)}`; if (el.getAttribute('href') !== href) { el.setAttribute('href', href); b.title = env.hand() ? t.label : `${t.label} (${ALIGN_NAMES[alignNow(s)]})`; } }
    }
    $('wrStyle').value = blockStyle(s);
    $('wrStyle').disabled = table || fig;             // un titre ou une citation n'ont pas leur place dans une cellule ou une légende
    if (pop && pop.sync) pop.sync(w);
  }

  return { build, refresh, close, openLink, get isOpen() { return !!pop; } };
}
