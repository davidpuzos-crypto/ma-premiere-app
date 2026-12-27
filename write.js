/* ============================================================
   ÉCRIRE — l'éditeur de texte du Journal
   Un texte par chapitre du plan, écrit ici. Chargé à la demande (premier passage sur l'onglet « Écrire »).

   Le moteur d'édition est ProseMirror (vendor/prosemirror). Tout ce qui se calcule sur le texte (mots, pages,
   export, import) est dans paper.js ; l'enregistrement et les versions dans texts.js, les images dans images.js.
   Ce fichier fait le lien avec l'écran : la page « Mes textes », la feuille et ses repères de page, l'enregistrement,
   le suivi, la recherche, les versions, les fenêtres. À côté de lui :
     schema.js     ce qu'un texte peut contenir et les commandes qui le changent
     toolbar.js    la barre d'outils et ses petits menus
     tables.js, figures.js, footnotes.js    les tableaux, les images, les notes de bas de page à l'écran
     cites.js, sources.js    les citations à l'écran ; ce qui les tient à jour, chargé quand un style est choisi
     citer.js      la fenêtre « Citer une source », chargée quand on l'ouvre
     paste.js      ce qui est collé depuis un autre logiciel
     passages.js   ce que devient un texte quand le plan change
     relire.js     la barre « Relecture » (relecture.js, relecture-fr.js, emprunts.js, plagiat.js), chargée quand on s'en sert
     trace.js      la feuille « Comment ce texte s'est écrit », chargée quand on la demande

   Le suivi : quand la personne l'a choisi, les pages du plan et le journal du jour viennent de ce qui est
   écrit ici. Le repère est le texte tel qu'il était à la première ouverture du jour : ce qui s'y ajoute est
   « écrit », ce qui change « retravaillé », ce qui disparaît « coupé » (prints.js). Importer un fichier ou
   restaurer une version ne compte pas comme de l'écriture.
============================================================ */
import {
  EditorState, Plugin, TextSelection, NodeSelection, EditorView, Decoration, DecorationSet, baseKeymap, keymap,
  history, closeHistory, undo, redo, liftListItem, sinkListItem, inputRules, undoInputRule, dropCursor, gapCursor, search,
  findNext, findPrev, setSearchState, tableEditing, CellSelection, chainCommands, Mapping, Transform,
} from './vendor/prosemirror/pm.js';
import * as P from './paper.js';
import * as T from './tables.js';
import * as F from './figures.js';
import { schema, N, M, toNode, toggle, enter, setStyle, setAlign, indent, insertLeaf, hardBreak, typoRules, AUTO } from './schema.js';
import { FootnoteView, insertFootnote, enterNote, noteView, outsideNote } from './footnotes.js';
import { citesToMarks, reciteOn, renewCites, citeViews, citeEvents, dropBlock, enterCite, ownBib, pastCite, typePastCite, whileAway, wholeCites } from './cites.js';
import { createToolbar } from './toolbar.js';
import { createLeaves } from './leaves.js';
import { ACCEPT } from './images.js';
import { cleanPaste, fitCell } from './paste.js';
import { comparePrints } from './prints.js';
import * as Swap from './remplacer.js';
import * as core from './core.js';
import * as Plan from './plan.js';
import * as Passages from './passages.js';
import * as Texts from './texts.js';
import { PAUSE } from './stylo.js';
import { weave } from './fusion.js';
import { onScreen } from './ecran.js';

// Une page restée ouverte pendant la mise à jour a gardé d'anciens fichiers en mémoire : cet éditeur-ci ne peut pas
// s'ouvrir avec eux. Elle se recharge alors d'elle-même (le compteur est celui de la réparation d'app.js).
function renewPage() {
  const n = Number(sessionStorage.getItem('jdb_heal') || 0);
  if (n < 2) { sessionStorage.setItem('jdb_heal', String(n + 1)); location.reload(); }
  throw new Error('Mise à jour en cours : la page va se recharger.');
}
const { titleScore, isSidePart } = core;
const { movedAt, latest: lastMoves } = Texts;
if (!isSidePart || !movedAt || !P.citeTexts) renewPage();

const IDLE_SAVE = 700;            // enregistrement sur l'appareil après la dernière frappe
const IDLE_CITE = 700;            // les citations suivent, elles aussi, un instant après
const CITE_WAIT = 4000;           // les numéros dépendent des textes qui arrivent du compte : elles les attendent, pas plus longtemps
const IDLE_TRACK = 12000;         // suivi et envoi au compte après une pause
const MAX_TRACK = 120000;         // … ou toutes les deux minutes d'écriture continue
const SNAP_EVERY = 10 * 60000;    // une version automatique toutes les dix minutes d'écriture
const CUT_WORDS = 25;             // un passage de cette longueur qui disparaît : le texte d'avant entre dans les versions
const HANDOVER = 10000;           // de retour du réseau sans rien taper : la place ne se garde que ce temps, quelqu'un d'autre l'attend peut-être pour envoyer son texte
const SESSION_GAP = 5 * 60000;    // au-delà de cinq minutes sans frappe, le moment d'écriture est terminé
const ID_RE = /^[A-Za-z0-9_-]{1,60}$/;
const SWAP = 'jdb-swap';          // un « Tout remplacer », ou son annulation : lequel
const QUIET = 'jdb-quiet';        // ce que l'éditeur ajuste de lui-même (titres repris du plan) : ni écriture, ni temps passé

/* ------------------------------------------------------------
   LE CURSEUR À L'ÉCRAN — jamais sous la barre d'outils, les compteurs ou le clavier du téléphone

   Sur un ordinateur, la page défile et les barres se collent à ses bords. Sur un téléphone ou une tablette, le texte
   ouvert prend tout l'écran visible, clavier ouvert ou non (ecran.js) : ses barres ne bougent pas, et seul le texte
   défile, dans son cadre (#wrScroll).
------------------------------------------------------------ */
const HAND = window.matchMedia('(max-width: 899px), (pointer: coarse)');
const THIN = window.matchMedia('(max-width: 899px)');         // la barre d'outils passe en bas, près des pouces
/** Le cadre où défile le texte, en plein écran ; null quand c'est la page qui défile. */
const pane = () => (document.documentElement.classList.contains('wr-full') ? document.getElementById('wrScroll') : null);
const hand = () => !!pane() && THIN.matches;
/** Ce que les barres de l'éditeur couvrent en haut et en bas de ce qui défile, en pixels. */
function covered() {
  if (pane()) return { top: 0, bottom: 0 };             // en plein écran, rien ne passe par-dessus son cadre
  const box = id => { const el = document.getElementById(id); return el && el.getClientRects().length ? el.getBoundingClientRect() : null; };
  const [bar, status, ...tools] = ['wrTop', 'wrStatus', 'wrTbar', 'wrIbar', 'wrCbar'].map(box);       // la barre du tableau, de l'image ou de la citation flotte sous la première
  const all = window.innerHeight;
  let bottom = status ? Math.max(0, all - status.top) : 0;
  // Mode concentration : la ligne qu'on écrit reste vers le milieu, la feuille monte sous elle
  if (document.body.classList.contains('wr-focus')) bottom = Math.max(bottom, all * 0.45);
  return { top: Math.max(0, bar ? bar.bottom : 0, ...tools.map(t => (t ? t.bottom : 0))), bottom };
}
/** Le haut et le bas de la partie de l'écran où l'on voit le texte. */
function frame() {
  const p = pane();
  if (p) { const r = p.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }
  const c = covered();
  return { top: c.top, bottom: window.innerHeight - c.bottom };
}
const slid = () => { const p = pane(); return p ? p.scrollTop : window.scrollY; };
const slideTo = y => { const p = pane(); if (p) p.scrollTop = y; else window.scrollTo(0, y); };
const slideBy = dy => slideTo(slid() + dy);
/** Fait défiler juste ce qu'il faut pour que cet élément du texte se voie. */
function bringTo(el) {
  const f = frame();
  const r = el.getBoundingClientRect();
  if (r.bottom > f.bottom - 12) slideBy(r.bottom - f.bottom + 22);
  else if (r.top < f.top + 8) slideBy(r.top - f.top - 22);
}
const IN_SIGHT = {
  scrollThreshold: { left: 0, right: 0, get top() { return covered().top; }, get bottom() { return covered().bottom + 18; } },       // la ligne en cours ne colle pas à la barre
  scrollMargin: { left: 5, right: 5, get top() { return covered().top + 14; }, get bottom() { return covered().bottom + 34; } },
};

/* ------------------------------------------------------------
   L'ÉCRAN
------------------------------------------------------------ */
const HEAD_PAGES = 'Pages de début';      // chapitre qui reçoit ce qui précède le premier titre d'un fichier importé
const KIND_LABEL = { save: 'Enregistré par vous', auto: 'Automatique', open: 'À l\'ouverture', cut: 'Avant un passage retiré', restore: 'Avant une restauration', import: 'Avant un import', plan: 'Avant un changement du plan', replace: 'Avant un remplacement', other: 'Autre appareil', named: 'Version nommée' };

/**
 * host : ce que l'appli prête à l'éditeur.
 *   uid, dev, texts (texts.js), images (images.js), space (dans un écrit de groupe : le groupe), crew (écrire à plusieurs : { me, name(place), who(id), say(places), rank(), take(id) }, ou null),
 *   chapters(), away(ch) (il est dans un autre projet), bookTitle(), retitle(titre), bookName() (« Mon mémoire »), kind(), conf() (state.writer, modifiable),
 *   author(), sign(nom) : le nom, le même que celui du bilan ; coverEx() : un exemple de ligne sous le nom ; onPaper(nom) : celui du PDF, le temps d'une impression,
 *   saveConf(), today() → 'AAAA-MM-JJ', day() → { done, goal } pages du jour, linked() → nom du document suivi ou '',
 *   openDoc() : la fenêtre du document suivi (Word, Google Docs…),
 *   pages(chId, parts, total) : les pages du plan viennent du texte ; keepPages(chId, keep) : ce qui était noté avant
 *   reste acquis et le texte s'y ajoute (ou non) ; credit(net, rework, cut, jour, partie) : journal du jour ; time(a, b) : un moment
 *   d'écriture ; addChapter(title, id?, en tête ?) → id ; renameChapter(id, title) ; renameSub(id, title) ;
 *   titlesMet(ids), orderMet(chId) : le texte a suivi les titres, ou l'ordre, du plan ; online() ;
 *   planOpen() : la fenêtre du plan est ouverte ; settled() : enregistre le plan tout de suite ; leaving() : le même, quand la page disparaît ; fresh() → true quand
 *   le plan d'ici est celui du compte, 'busy' : à redemander, false : pas de réponse ;
 *   ui { esc, fmt1, fmtInt, toast, openModal, closeModal, icon, downloadBlob }
 */
export function createWriter(host) {
  if (!host.fresh || !host.zotero || !host.sign || !host.sheet || !host.leaving || !host.texts.behind) renewPage();    // l'app.js d'avant ne sait pas dire si son plan est à jour, où est la bibliothèque Zotero, qui signe, ni imprimer une feuille, ni partir d'un trait ; et son texts.js, s'il est resté chargé, garderait ces textes autrement, ou sans leur repère du jour
  const { texts, images, ui } = host;
  const { pens } = texts;                     // à plusieurs : qui écrit où (stylo.js) ; null seul
  const crew = host.crew || null;
  const [our, ours] = crew ? ['notre', 'nos'] : ['votre', 'vos'];            // le plan et ses pages
  const space = host.space || host.uid;       // à qui sont les repères que cet appareil garde : à moi, ou au groupe
  const { esc, fmt1, fmtInt, toast, openModal, closeModal, icon } = ui;
  const $ = id => document.getElementById(id);
  const conf = () => host.conf();
  const layout = () => P.cleanLayout(conf().layout, host.kind());
  /** Où sont gardés les textes : ceux d'un groupe sont toujours en ligne, avec lui. */
  const vault = () => (crew ? 'account' : conf().store);
  let sheetFor = { k: '', S: null };
  /** Les mesures de la feuille (paper.sheetOf) pour la mise en page en cours. */
  const sheet = () => { const L = layout(); const k = JSON.stringify(L); if (sheetFor.k !== k) sheetFor = { k, S: P.sheetOf(L) }; return sheetFor.S; };
  const lastKey = `jdb_write_ch_${space}`;
  const rescueKey = ch => `jdb_wr_rescue_${space}_${ch}`;      // les toutes dernières frappes d'un onglet qui se ferme
  const placeKey = `jdb_wr_place_${space}`;                    // où l'on en était dans chaque chapitre
  const typedKey = `jdb_wr_typed_${space}`;                    // les textes où l'on a écrit ici, et quand
  const dueKey = ch => `jdb_wr_due_${space}_${ch}`;            // seul : on vient d'y taper, et ses pages ne sont pas encore comptées (l'appli y regarde en s'ouvrant : countLeft)

  let view = null;            // l'éditeur
  let cur = null;             // chapitre ouvert (objet du plan)
  let lastM = null;           // dernière mesure
  let lastDoc = null;         // le texte qu'elle a mesuré
  let dirty = false;          // texte modifié depuis le dernier enregistrement sur l'appareil
  let refused = false;        // l'appareil vient de refuser d'enregistrer
  let pending = false;        // suivi et envoi au compte à faire
  let due = '';               // le texte que dueKey marque
  let ending = false;         // la page se ferme ou passe derrière, et ce qui restait à compter se compte (creditSince)
  let saveT = 0;
  let trackT = 0;
  let paintT = 0;
  let unpainted = 0;          // depuis quand une frappe attend sa remise en page
  let paintCost = 0;          // ce que coûte une remise en page, en millisecondes
  let chase = NaN;            // où en était l'écran à la dernière frappe : il suit le curseur, sauf si on a fait défiler la page depuis
  let countT = 0;
  let seenPages = 0;          // pages du chapitre au dernier passage du suivi (le compteur du jour avance en direct à partir de là)
  let paintedLk = '';         // la mise en page appliquée à l'écran
  let noteList = [];          // chaque note de bas de page, en HTML, dans l'ordre
  let flow = true;            // téléphone : on écrit au fil de l'écran ; sinon la page A4 s'affiche, et l'on y touche pour écrire
  let firstPending = 0;
  let lastSnap = 0;
  let peak = null;            // { doc, w } le texte le plus long depuis la dernière version, et low : le plus court. Leur écart est ce qu'aucune version n'a encore
  let low = 0;
  let gone = null;            // { doc, w } le texte juste avant qu'un geste en ait remplacé ou retiré un gros passage d'un coup
  let wiped = null;           // { id, t, w } : ce texte vient d'être vidé, et la version où il est encore. Le bandeau propose de le remettre
  let span = null;            // moment d'écriture en cours : { a, b }
  let typedAt = 0;            // la dernière frappe : rien ne se déplace sous les doigts (moveOne)
  let saveState = '';
  let shown = false;
  let place = '';             // ce que montre l'onglet : 'lib' (la page « Mes textes ») ou 'text' (la feuille)
  let asked = 0;              // la dernière demande l'emporte : un texte qui finit de s'ouvrir ne chasse pas la page demandée entre-temps
  let wish = false;           // ce qui est demandé pendant que l'éditeur démarre (voir show)
  let up = false;             // il a démarré
  let kept = null;            // le texte tel que le bouton « Enregistrer » l'a gardé en dernier
  let findOpen = false;
  let busy = Promise.resolve();    // les écritures se suivent, jamais deux à la fois
  let wppCache = null;
  let openJson = null;        // le texte tel qu'il s'est ouvert (repère d'un chapitre encore jamais enregistré)
  let drift = [];             // [{ pg, w }] ce que des citations remises en forme ont changé à la longueur du texte depuis son dernier enregistrement (voir rewrite)
  let edited = false;         // la personne a touché à ce texte depuis qu'il est ouvert
  let locked = '';            // pourquoi on ne peut pas écrire : '' | 'check' (le compte est interrogé) | 'tab' (ouvert ailleurs) | 'old' (texte du compte illisible ici) ; à plusieurs, 'pen' (quelqu'un d'autre y écrit) | 'part' (la partie de quelqu'un d'autre : on le dit d'abord)
  let synced = false;         // les textes du compte ont été rapprochés de ceux de l'appareil (une fois par séance)
  let syncing = null;         // ce rapprochement, tant qu'il est en cours
  let settled = null;         // ce que les citations en attendent : sa fin, ou CITE_WAIT si le serveur se tait
  // À plusieurs (voir « écrire à plusieurs », plus bas)
  let grip = '';              // '' je lis | 'ask' je viens de taper, la réponse arrive | 'mine' j'écris | 'off' le réseau ne répond pas : j'écris ici, et tout se fondra
  let claiming = null;        // { id, run } la place que je demande
  let askedAt = 0;            // … depuis quand
  let idleT = 0;
  let libT = 0;
  const LOOK = 60000;                  // sur la page des textes, de quoi suivre ce que les autres sont en train d'écrire
  let ground = null;          // le texte ouvert tel que cet appareil l'a (P.cleanDoc) : ce que l'écran a de plus vient d'être tapé
  let missed = '';            // ce qui est arrivé pendant qu'on demandait la place : sa sorte (heard)
  let parting = Promise.resolve();   // les textes écrits sans réseau partent l'un après l'autre (deliver)
  const waiting = new Set();  // ceux qui attendent que quelqu'un d'autre ait fini
  const unlocked = new Set(); // les parties de quelqu'un d'autre où j'ai dit vouloir écrire
  const offered = new Set();  // celles que personne n'a prises, et dont on m'a proposé de me charger
  /** Ce que je tape compte et part. Seul, toujours. */
  const writing = () => !crew || grip === 'mine' || grip === 'off';
  let ro = null;
  const ac = new AbortController();       // toutes les écoutes posées hors de l'éditeur : retirées d'un coup (destroy)
  const on = (target, type, fn) => target.addEventListener(type, fn, { signal: ac.signal });

  /** Le texte de l'éditeur (ou un morceau) tel qu'il s'enregistre, se mesure et s'exporte. Rien ici ne le lit autrement : à l'écran, une citation est un bloc (cites.js). */
  const docJSON = (node = view.state.doc) => citesToMarks(node.toJSON());
  const queue = fn => { busy = busy.then(fn, fn).catch(e => console.warn('Écrire :', e)); return busy; };
  const chapterOf = id => host.chapters().find(c => c.id === id) || null;
  const formerly = new Map();       // sous-partie → le nom qu'elle portait avant d'être renommée au plan : un texte plus ancien peut encore arriver du compte
  // Le plan range des parties, les textes contiennent leurs passages. Quand il vient de changer, un passage peut être
  // encore dans le texte d'avant : ce qui suit parle du texte tel qu'il est aujourd'hui, pas encore tel que le plan le veut.
  const moves = () => conf().moves || [];
  const partsOf = (id, list = moves()) => Plan.partsIn(host.chapters(), list, id);
  const subsOf = (ch, list) => partsOf(ch.id, list).map(s => ({ id: s.id, title: s.title, was: s.was || formerly.get(s.id) || '', target: s.targetPages }));
  /** Ce chapitre était une sous-partie, et son passage est encore dans ce texte-là ; '' s'il est arrivé. */
  const away = id => { const at = Plan.homeOf(host.chapters(), moves(), id); return at === id ? '' : at; };
  /** Les parties du plan dont ce texte donne les pages : lui-même s'il n'est pas découpé, sinon ses morceaux. */
  const held = ch => {
    const parts = partsOf(ch.id);
    const at = Plan.find(host.chapters(), ch.id);
    if (!at) return parts;
    if (away(ch.id)) return at.ss ? parts : parts.filter(p => !at.ch.subsections.some(x => x.id === p.id));
    return !at.ss && at.ch.subsections.length ? parts : [at.ss || at.ch, ...parts];
  };
  const tracking = () => conf().on === true;
  const tracked = id => tracking() && conf().own[id] === true;
  const owned = ch => tracked(ch.id);
  const undecided = id => conf().own[id] !== true && conf().own[id] !== false;     // compter ce chapitre d'après son texte : pas encore décidé
  let typed = true;           // le texte ouvert a été tapé ici aujourd'hui (ou il est encore vide)
  /** Les textes sont gardés sur un autre appareil : les pages que le plan donne à un chapitre viennent peut-être d'un texte de là-bas. */
  const faraway = () => vault() === 'device' && !!conf().dev && conf().dev !== host.dev;
  /** Ce texte a été tapé ici aujourd'hui (ou ce jour-là) : il n'y avait rien le matin, et moins de la moitié vient d'un collage. */
  const typedHere = (rec, day = host.today()) => !faraway() && (!filled(rec) || (!!rec.base && rec.base.d === day && rec.base.pg <= 0.02 && (rec.base.got || 0) * 2 < rec.w));
  /** Ce qu'on écrit dans l'éditeur compte, ou va compter dès qu'on y écrira. */
  const counting = () => tracking() || (conf().on === null && !host.linked());
  /** Autant de pages dans ce texte qu'au plan, à peu de chose près : c'est le même chapitre, il n'y a rien à demander ni à ajouter. */
  const alike = (had, pages) => had < 0.05 || (pages >= 0.6 && pages > had * 0.6 && pages < Math.max(had + 1, had * 1.6));

  /* ---------- gabarit ---------- */
  function mount(root) {
    root.innerHTML = `
<div class="wr-lib hidden" id="wrLib"></div>
<div class="wr hidden" id="wr">
  <div class="wr-top" id="wrTop">
    <div class="wr-line">
      <button type="button" class="wr-back" onclick="writeDo('library')" aria-label="${crew ? 'Nos' : 'Mes'} textes" title="Tous ${crew ? 'nos' : 'mes'} textes">${icon('chevron-left')}<span>${crew ? 'Nos' : 'Mes'} textes</span></button>
      <button type="button" class="wr-chap" id="wrChap" data-tool="title" aria-expanded="false" aria-controls="wrPop" title="Ce texte et les autres">
        <span class="wr-chap-t" id="wrChapT"></span>${icon('chevron-down', 'ic-sm')}<span class="wr-chap-n" id="wrChapN"></span></button>
      <div class="wr-hist" id="wrHist"></div>
      <button type="button" class="btn btn-neutral btn-sm wr-vers" onclick="writeDo('history')" title="Tout ce qui a été enregistré de ce texte">Versions</button>
      <button type="button" class="wr-btn" data-tool="page" aria-expanded="false" aria-controls="wrPop" aria-label="Autres actions" title="Autres actions">${icon('more')}</button>
      <button type="button" class="btn btn-neutral btn-sm wr-save" id="wrSave" onclick="writeDo('save')" title="Votre texte s'enregistre tout seul. Ce bouton en garde en plus une version, à laquelle vous pourrez revenir.">Enregistrer</button>
    </div>
    <i class="wr-goal" id="wrGoal" aria-hidden="true"></i>
    <div class="wr-clock hidden" id="wrClock"><span id="wrClockT"></span><button type="button" id="wrClockB" onclick="chronoToggle()"></button><button type="button" class="wr-clock-x hidden" id="wrClockX" onclick="chronoHush()" aria-label="Fermer">${icon('x', 'ic-sm')}</button></div>
    <div class="wr-tools" id="wrTools" role="toolbar" aria-label="Mise en forme"></div>
  <div class="wr-find hidden" id="wrFind" role="search">
    <input type="search" id="wrFindQ" class="form-control" placeholder="Rechercher" aria-label="Rechercher dans le texte" autocomplete="off" autocapitalize="off" />
    <input type="text" id="wrFindR" class="form-control" placeholder="Remplacer par" aria-label="Remplacer par" autocomplete="off" autocapitalize="off" />
    <span class="wr-find-n" id="wrFindN" aria-live="polite"></span>
    <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('findPrev')" aria-label="Résultat précédent">↑</button>
    <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('findNext')" aria-label="Résultat suivant">↓</button>
    <button type="button" class="btn btn-neutral btn-sm" data-find="one" onclick="writeDo('replaceOne')">Remplacer</button>
    <button type="button" class="btn btn-neutral btn-sm" data-find="all" onclick="writeDo('replaceAll')" aria-label="Tout remplacer">Tout<span> remplacer</span></button>
    <button type="button" class="wr-btn" onclick="writeDo('find', false)" aria-label="Fermer la recherche">${icon('x')}</button>
  </div>
  <div class="wr-tbar hidden" id="wrTbar" role="toolbar" aria-label="Tableau"></div>
  <div class="wr-tbar hidden" id="wrIbar" role="toolbar" aria-label="Image"></div>
  <div class="wr-tbar hidden" id="wrCbar" role="toolbar" aria-label="Citation"></div>
  <div class="wr-pop hidden" id="wrPop" role="group"></div>
  </div>
  <div class="wr-scroll" id="wrScroll">
  <div class="wr-banner hidden" id="wrBanner"></div>
  <div class="wr-stage" id="wrStage">
    <div class="wr-sheet" id="wrSheet">
      <div class="wr-leaves" id="wrLeaves" aria-hidden="true"></div>
      <div class="wr-doc" id="wrDoc">
        <div class="wr-turns" id="wrTurns" aria-hidden="true"></div>
        <h1 class="wr-title" id="wrTitle"></h1>
        <div id="wrEditor"></div>
      </div>
      <div class="wr-notes hidden" id="wrNotes"></div>
      <div class="wr-tops" id="wrTops" aria-hidden="true"></div>
    </div>
  </div>
  </div>
  <div class="wr-fntray" id="wrFnTray"></div>
  <div class="wr-status" id="wrStatus">
    <button type="button" class="wr-chrono" id="wrChrono" onclick="chronoToggle()"></button>
    <button type="button" class="wr-chrono-x hidden" id="wrChronoX" onclick="chronoHush()" aria-label="Fermer" title="Fermer">${icon('x', 'ic-sm')}</button>
    <span id="wrCount"></span>
    <span class="wr-savedline"><span class="wr-saved" id="wrSaved" role="status" aria-live="polite"></span><span id="wrSavedAt"></span></span>
    <span class="wr-today" id="wrToday"></span>
    <button type="button" class="btn btn-sm wr-flip" id="wrFlip" onclick="writeDo('flip')"></button>
    <button type="button" class="wr-focus-out" onclick="writeDo('focus', false)">Quitter le mode concentration</button>
  </div>
  <input type="file" id="wrImgFile" class="hidden" accept="${ACCEPT}" aria-label="Choisir une image" />
</div>`;
    if (!$('wrVerModal')) document.body.insertAdjacentHTML('beforeend', MODALS);
    bar.build();
    $('wrImgFile').addEventListener('change', e => takeFiles(e.target.files));
    const q = $('wrFindQ');
    q.addEventListener('input', () => applyFind());
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); act(e.shiftKey ? 'findPrev' : 'findNext'); } else if (e.key === 'Escape') act('find', false); });
    $('wrFindR').addEventListener('input', () => applyFind());
    $('wrFindR').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); act('replaceOne'); } else if (e.key === 'Escape') act('find', false); });
    // La fenêtre change de largeur, une police ou une image arrive : les pages se remettent en place
    if (typeof ResizeObserver === 'function') {
      let wide = 0;
      let due = 0;
      ro = new ResizeObserver(() => {
        cancelAnimationFrame(due);
        due = requestAnimationFrame(() => {
          if (!shown || !view || place !== 'text') return;
          const w = $('wrStage').clientWidth;
          if (w && w !== wide) { wide = w; fit(); }
          drawPages();
        });
      });
      ro.observe($('wrStage'));
      ro.observe($('wrEditor'));
    }
    if (document.fonts) on(document.fonts, 'loadingdone', () => { if (shown && place === 'text') drawPages(true); });
    $('wrStage').addEventListener('mousedown', e => {
      if (!view || locked || looking() || e.button || e.target.closest('.wr-text, button')) return;
      e.preventDefault();                                  // dans une marge, entre deux feuilles ou sous le texte : au plus près
      putCursor(leaves.posNear(e.clientX, e.clientY));
      view.focus();
    });
    $('wrStage').addEventListener('click', e => {
      if (crew && view && locked && !looking() && !e.target.closest('button, a') && getSelection().isCollapsed) sayLock();
      if (!view || !looking() || e.target.closest('button')) return;
      e.preventDefault();                                  // un lien ne s'ouvre pas : on vient toucher le texte pour y écrire
      if (getSelection().isCollapsed) flip(true, leaves.posNear(e.clientX, e.clientY));
    });
    // Le clavier du téléphone s'ouvre : la place se réduit, la ligne qu'on écrit reste au-dessus de lui
    const off = onScreen((s, was) => { if (shown && place === 'text' && pane() && s.h < was.h - 40) requestAnimationFrame(keepSight); });
    ac.signal.addEventListener('abort', off);
    on(HAND, 'change', spread);
    // La page se ferme ou passe derrière : ce qui n'est pas compté l'est, et part sans attendre la seconde habituelle (un téléphone peut la fermer sans rien dire)
    const leave = () => {
      const owed = dirty || pending;
      if (owed && !crew) ending = true;
      rescue();
      flush().then(() => { ending = false; if (owed) host.leaving(); });
    };
    on(document, 'visibilitychange', () => { if (!shown) return; if (document.hidden) leave(); else followSoon(true); });
    on(window, 'pagehide', () => { if (shown) leave(); });
    on(window, 'online', () => {              // ce qui attendait le réseau part, ce qui manquait arrive
      synced = false;
      F.repaintFigures(true);
      if (!shown) return;
      if (grip === 'off' && place !== 'text') grip = '';       // sur la page des textes, ce qui attend part sans que j'aie l'air d'y écrire (catchUp)
      if (cur && (!crew || grip === 'off')) { askedAt = 0; pending = true; queue(track).then(() => { syncAll(); recheck(true); }); } else syncAll();
      followSoon(true);
    });
    on(document, 'keydown', e => {
      if (e.key !== 'Escape' || document.querySelector('.modal-overlay:not(.hidden)')) return;
      if (bar.isOpen) bar.close(true);
      else if (document.body.classList.contains('wr-focus')) act('focus', false);
    });
    on(document, 'pointerdown', e => { if (bar.isOpen && !e.target.closest('#wrPop, [aria-expanded="true"]')) bar.close(); });
  }

  /* ---------- barre d'outils ---------- */
  const leaves = createLeaves({ $, view: () => view, sheet });
  const bar = createToolbar({ view: () => view, locked: () => locked, sheet, icon, esc, act: (...a) => act(...a), undo: (...a) => undoIt(...a), redo: (...a) => redoIt(...a), addImages: () => pickImages(), swapImage: () => pickImages(true), titles: titlesPanel, full: () => !!pane(), hand, small: () => leaves.small, sight: () => keepSight(), cites: () => !!(conf().cite || {}).style || refsOf(docJSON()).length > 0 });

  /** Sous le titre : où en est ce texte (en plein écran), ses titres pour y aller directement, et les autres textes. */
  function titlesPanel() {
    const el = document.createElement('div');
    const item = (does, ic, label, cls = '', more = '') => `<button type="button" class="wr-item${cls}" onclick="${does}"${more}>${ic ? `<span class="wr-item-i">${icon(ic)}</span>` : ''}<span class="wr-item-l">${esc(label)}</span></button>`;
    const sep = '<span class="wr-pop-sep" aria-hidden="true"></span>';
    const heads = headings();
    const list = host.chapters();
    const clock = $('wrChrono');
    const parts = [];
    if (pane()) {
      parts.push(`<p class="wr-pop-n">${$('wrCount').innerHTML}</p>${$('wrToday').innerHTML ? `<p class="wr-pop-n">${$('wrToday').innerHTML}</p>` : ''}${$('wrClock').getClientRects().length ? '' : item('writeDo(\'clock\')', clock.querySelector('use').getAttribute('href').slice(3), clock.title)}`);
    }
    if (heads.length) parts.push(`<p class="wr-pop-g">Dans ce texte</p>${heads.map((h, k) => item(`writeDo('goto', ${k})`, '', h.text, ` wr-head l${h.level}`)).join('')}`);
    parts.push(`<p class="wr-pop-g">${crew ? 'Nos' : 'Mes'} textes</p>${list.map((c, i) => item(`writeDo('open', ${i})`, '', c.title, ' wr-head', cur && c.id === cur.id ? ' aria-current="true"' : '')).join('')}${item('writeDo(\'newText\')', 'plus', 'Nouveau texte')}`);
    parts.push(item('writeDo(\'rename\')', 'pencil', 'Renommer ce texte'));
    el.innerHTML = parts.join(sep);
    return el;
  }

  /* ---------- images ---------- */
  const arriving = new Set();     // images collées, dont les octets sont encore en route
  const fetching = [];            // [identifiant, adresse, largeur déjà connue ?]
  let swapId = '';                // l'image que l'on remplace
  let full = false;               // plus de place pour les images dans le compte : on ne le dit qu'une fois
  const touch = () => window.matchMedia('(pointer: coarse)').matches;
  /** La part de la largeur du texte que prend une image de tant de pixels : une petite image garde sa taille. */
  const share = px => { const { w, ml, mr } = sheet().page; return Math.max(P.MIN_W, Math.min(100, Math.round((px * 75) / (w - ml - mr)))); };
  const figureOf = r => ({ id: r.id, nw: r.w, nh: r.h, w: share(r.w) });
  const isImage = f => /^image\//.test(f.type) || /\.(png|jpe?g|gif|webp)$/i.test(f.name || '');
  const whyNot = e => (e && e.message === 'img-big' ? 'Cette image est trop lourde.' : 'Ce fichier n\'est pas une image que votre navigateur sait lire. Essayez en JPEG ou en PNG.');
  function sayFull() {
    if (full) return;
    full = true;
    toast(crew ? 'La place prévue pour les images de ce groupe est pleine. Les nouvelles restent sur cet appareil : les autres ne les voient pas.' : 'La place prévue pour les images dans votre compte est pleine. Les nouvelles images restent sur cet appareil : pensez à exporter votre texte.', 'warn', { duration: 10000 });
  }
  const followImage = r => { r.state.then(st => { if (st === 'full') sayFull(); }); };
  function pickImages(swap = false) {
    const f = swap ? F.figureAt(view.state) : null;
    swapId = f ? f.node.attrs.id : '';
    const input = $('wrImgFile');
    input.multiple = !f;
    input.value = '';
    input.click();
  }
  /** Des images choisies, collées ou déposées : réduites, gardées, puis posées là où l'on est. */
  async function takeFiles(files) {
    const list = [...files].filter(isImage).slice(0, 20);
    const swap = swapId;
    swapId = '';
    if (!files.length || locked || !cur) return;
    if (!list.length) { toast(whyNot(new Error('img-type')), 'warn', { key: 'wr-img', duration: 6000 }); return; }
    const ch = cur.id;
    let wait = null;
    const slow = setTimeout(() => { wait = toast('Ajout de l\'image…', '', { key: 'wr-img', duration: 30000 }); }, 500);
    const got = [];
    let why = null;
    for (const file of list) {
      try { const r = await images.add(file); followImage(r); got.push(figureOf(r)); } catch (e) { console.warn('Images :', e); why = e; }
    }
    clearTimeout(slow);
    if (wait) wait.remove();
    if (why) toast(whyNot(why), 'warn', { key: 'wr-img', duration: 6000 });
    if (!got.length || !view || !cur || cur.id !== ch || locked) return;
    const old = swap ? F.figureAt(view.state) : null;
    if (old && old.node.attrs.id === swap) F.setFigure({ id: got[0].id, nw: got[0].nw, nh: got[0].nh })(view.state, view.dispatch);
    else F.insertFigures(got)(view.state, view.dispatch);
    if (touch()) view.dom.blur(); else view.focus();
  }
  /** Une image trouvée dans ce qui est collé : sa place est retenue tout de suite, ses octets arrivent ensuite. */
  function pastedImage(src, px) {
    if (!/^(data:image\/|https?:\/\/|blob:)/i.test(src)) return null;
    const id = P.newImageId();
    arriving.add(id);
    fetching.push([id, src, px > 0]);
    if (fetching.length === 1) setTimeout(fetchPasted, 0);
    return { id, w: px > 0 ? share(px) : 0 };
  }
  async function fetchPasted() {
    const list = fetching.splice(0);
    const lost = new Set();
    await Promise.all(list.map(async ([id, src, sized]) => {
      try {
        const res = await fetch(src, { credentials: 'omit', referrerPolicy: 'no-referrer' });
        if (!res.ok) throw new Error('img-far');
        const r = await images.add(await res.blob(), id);
        followImage(r);
        arriving.delete(id);
        eachFigure(id, (tr, pos) => { tr.setNodeAttribute(pos, 'nw', r.w).setNodeAttribute(pos, 'nh', r.h); if (!sized) tr.setNodeAttribute(pos, 'w', share(r.w)); });
      } catch (e) { console.warn('Images : collage', e); arriving.delete(id); lost.add(id); }
    }));
    for (const id of lost) eachFigure(id, (tr, pos, node) => tr.delete(pos, pos + node.nodeSize));
    F.repaintFigures(true);
    if (lost.size) lostImages(lost.size);
  }
  const lostImages = n => toast(`${n > 1 ? `${n} images n'ont` : 'Une image n\'a'} pas pu être collée${n > 1 ? 's' : ''}. Ajoutez-${n > 1 ? 'les' : 'la'} avec le bouton « Image », ou importez le fichier Word entier (bouton « … »).`, 'warn', { key: 'wr-img', duration: 9000 });
  /** Agit sur chaque image du texte ouvert qui porte cet identifiant, sans rien ajouter à « Annuler ». */
  function eachFigure(id, fn) {
    if (!view) return;
    const at = [];
    view.state.doc.forEach((node, pos) => { if (node.type === N.figure && node.attrs.id === id) at.unshift([pos, node]); });
    if (!at.length) return;
    const tr = view.state.tr.setMeta('addToHistory', false);
    for (const [pos, node] of at) fn(tr, pos, node);
    view.dispatch(tr);
  }
  const figureEnv = {
    url: id => images.url(id),
    waiting: id => arriving.has(id),
    width: a => P.figSize(sheet(), a).pct,
    pick: pos => { view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos))); if (touch()) view.dom.blur(); else view.focus(); },
  };

  /* ---------- l'éditeur ---------- */
  /**
   * Tab : un cran de plus dans une liste, un retrait au début d'un paragraphe. Ailleurs il ne fait rien, et ne fait jamais
   * quitter le texte par mégarde (Échap, puis Tab, pour en sortir au clavier).
   */
  const tab = by => (st, d, v) => {
    const { $from, empty } = st.selection;
    if ((by > 0 ? sinkListItem : liftListItem)(N.list_item)(st, d, v)) return true;
    if (!empty || !$from.parentOffset) indent(by)(st, d);
    return true;
  };
  /** Retour arrière au début d'un paragraphe en retrait : le retrait diminue d'abord. */
  const unindent = (st, d) => { const { $cursor } = st.selection; return !!$cursor && !$cursor.parentOffset && $cursor.parent.attrs.ind > 0 && indent(-1)(st, d); };
  const align = a => (st, d) => setAlign(a, sheet().layout.align === 'justify' ? 'justify' : 'left')(st, d);
  let tabOut = false;

  let auto = false;             // la dernière frappe vient de changer la forme du paragraphe (une puce, un titre…)
  let plain = false;            // on a refusé une puce : « - » reste un tiret jusqu'à la fin de la séance
  /** « Annuler ». Juste après une puce mise d'office, le tiret et son espace reviennent, et la suite s'écrit normalement. */
  const undoIt = (st, d, v) => {
    if (d && v && turnHere(true)) return true;
    const again = auto;
    if (!undo(st, d)) return false;
    if (d && v) {
      // Tout un passage revient : le laisser sélectionné, c'est l'effacer de nouveau à la touche suivante
      const sel = v.state.selection;
      if (!sel.empty && !(sel instanceof NodeSelection) && !(sel instanceof CellSelection) && !(sel.$from.depth && sel.$from.sameParent(sel.$to))) v.dispatch(v.state.tr.setSelection(TextSelection.near(sel.$to, -1)));
      const { $cursor } = v.state.selection;
      if ($cursor && $cursor.depth === 1 && /^\s*-$/.test($cursor.parent.textContent)) plain = true;
      if (again) v.dispatch(v.state.tr.insertText(' '));
    }
    return true;
  };
  const redoIt = (st, d, v) => (d && v && turnHere(false)) || redo(st, d);

  function plugins() {
    const keys = {
      'Mod-z': undoIt, 'Shift-Mod-z': redoIt, 'Mod-y': redoIt, Backspace: chainCommands(undoInputRule, unindent, dropBlock),
      'Mod-b': toggle(M.strong), 'Mod-i': toggle(M.em), 'Mod-u': toggle(M.underline),
      'Mod-.': toggle(M.sup), 'Mod-,': toggle(M.sub),
      Enter: enter, Tab: tab(1), 'Shift-Tab': tab(-1),
      'Shift-Enter': hardBreak, 'Mod-Enter': insertLeaf(N.page_break),
      'Mod-Alt-0': setStyle('p'), 'Mod-Alt-1': setStyle('h1'), 'Mod-Alt-2': setStyle('h2'), 'Mod-Alt-3': setStyle('h3'),
      'Shift-Mod-l': align('left'), 'Shift-Mod-e': align('center'), 'Shift-Mod-r': align('right'), 'Shift-Mod-j': align('justify'),
      'Mod-Alt-f': insertFootnote, 'Mod-Alt-c': () => { act('cite'); return true; },
      'Mod-k': bar.openLink,
      'Mod-f': () => { act('find', true); return true; },
      'Mod-s': () => { act('save'); return true; },
    };
    return [
      wholeCites(), ownBib(QUIET),
      inputRules({ rules: typoRules(conf().typo !== false, { dash: () => (plain ? '' : conf().typo !== false && host.kind() === 'livre' ? 'replique' : 'puce') }) }),
      keymap(F.figureKeys), keymap(T.tableKeys), keymap(keys), keymap(baseKeymap), history(), dropCursor({ color: 'var(--teal-600)' }), gapCursor(), search(),
      new Plugin({
        // Le texte se termine toujours par un paragraphe : on peut écrire après une image, un tableau ou un saut de page
        appendTransaction(trs, old, state) {
          const last = state.doc.lastChild;
          return last && last.type !== N.paragraph ? state.tr.insert(state.doc.content.size, N.paragraph.create()) : null;
        },
        props: {
          decorations(state) {
            const d = state.doc;
            if (d.childCount === 1 && d.firstChild.type === N.paragraph && !d.firstChild.content.size) {
              return DecorationSet.create(d, [Decoration.node(0, d.firstChild.nodeSize, { class: 'wr-empty', 'data-ph': locked ? 'Rien n\'est encore écrit ici.' : `Écrivez ici. Tout s'enregistre tout seul, et ${ours} pages se comptent pendant que vous avancez.` })]);
            }
            const voids = [];               // une ligne vide se signale : elle aussi doit passer à la page suivante (leaves.js)
            d.descendants((node, pos) => { if (node.isTextblock && !node.content.size && node.type !== N.figure) voids.push(Decoration.node(pos, pos + node.nodeSize, { class: 'wr-void' })); return !node.isTextblock; });
            return DecorationSet.create(d, voids);
          },
        },
      }),
      tableEditing(),             // en dernier : il répond largement aux flèches et à la souris dans un tableau
      ...(reader ? [reader.plugin] : []),         // … avant ce que la relecture souligne, qui ne répond à rien
    ];
  }

  let brought = 0;            // les mots venus d'ailleurs (collés, déposés) depuis le dernier enregistrement : ils n'ont pas été tapés ici
  /** Ce qui se copie d'un texte du Journal porte la marque de l'éditeur : le déplacer d'un chapitre à l'autre, c'est encore écrire ici. */
  function bringIn(slice, data) {
    if (/data-pm-slice/.test((data && data.getData('text/html')) || '')) return;
    brought += (slice.content.textBetween(0, slice.content.size, ' ', ' ').match(/\S+/g) || []).length;
  }
  let pasted = null;          // ce qu'un collage n'a pas pu prendre : des images (fichiers de Word), la source des citations
  function tellPasted() {
    const { lost, cites } = pasted || {};
    pasted = null;
    if (lost) lostImages(lost);
    if (cites) toast(cites === 'word' ? 'Les citations collées sont devenues du texte ordinaire. Pour les garder, importez le fichier Word entier (bouton « … »).' : 'Les citations Zotero de Google Docs sont devenues du texte ordinaire.', 'warn', { key: 'wr-cites', duration: 9000 });
  }
  function makeView() {
    view = new EditorView($('wrEditor'), {
      state: EditorState.create({ doc: toNode(null), plugins: plugins() }),
      nodeViews: {
        footnote: (node, v, getPos) => new FootnoteView(node, v, getPos, { french: () => conf().typo !== false, sight: IN_SIGHT, changed: () => bar.refresh(), tray: () => (pane() && $('wrFnTray')) || null, show: bringTo, cite: edit => act('cite', edit) }),
        table: (node, v, getPos) => new T.TableView(node, v, getPos),
        figure: (node, v, getPos) => new F.FigureView(node, v, getPos, figureEnv),
        ...citeViews,
      },
      transformPastedHTML: html => { const { html: clean, ...left } = cleanPaste(html, pastedImage); pasted = left; return clean; },
      transformPasted: (slice, v) => fitCell(renewCites(slice), v.state),
      handlePaste: (v, e, slice) => {
        const files = e.clipboardData ? [...e.clipboardData.files].filter(isImage) : [];
        let other = false;                   // y a-t-il autre chose que des images dans ce qui est collé ?
        slice.content.descendants(n => { if (n.type === N.figure) return false; if (n.isText ? n.text.trim() : n.type === N.table) other = true; return !other; });
        // Une capture d'écran, ou une image copiée seule : le fichier est là, inutile de le redemander à son adresse. Un
        // tableur, lui, joint toujours une image de ce qu'il copie : elle ne compte pas.
        if (files.length && !other) { pasted = null; for (const [id] of fetching.splice(0)) arriving.delete(id); takeFiles(files); return true; }
        bringIn(slice, e.clipboardData);
        tellPasted();
        return false;
      },
      handleDrop: (v, e, slice, moved) => {
        const files = e.dataTransfer ? [...e.dataTransfer.files] : [];
        if (moved || !files.length) { if (!moved) bringIn(slice, e.dataTransfer); tellPasted(); return false; }
        const at = v.posAtCoords({ left: e.clientX, top: e.clientY });
        if (at) v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(at.pos))));
        if (files.some(isImage)) takeFiles(files); else { act('import'); readImport(files[0]); }
        return true;
      },
      // Une image est sélectionnée : ce qu'on tape est sa légende. Une citation : on écrit à sa suite
      handleTextInput: (v, from, to, text) => F.typeInCaption(v, text) || typePastCite(v, text, from, to),
      createSelectionBetween: (v, $anchor, $head) => F.stayInCaption($anchor, $head),
      attributes: { class: 'wr-text', spellcheck: 'true', lang: 'fr', role: 'textbox', 'aria-multiline': 'true', 'aria-label': 'Texte du chapitre', 'aria-description': 'Échap, puis Tab, pour sortir du texte' },
      ...IN_SIGHT,
      editable: () => !locked && !looking(),
      handleDOMEvents: {
        focus: citeEvents.focus,
        keydown: (v, e) => { if (enterCite(v, e)) { act('cite', true); return true; } citeEvents.keydown(v, e); const out = tabOut && e.key === 'Tab'; tabOut = e.key === 'Escape' || (tabOut && e.key === 'Shift'); return out; },
        // Une image est sélectionnée, et le texte arrive sans passer par une touche (accent composé, émoji, dictée) : dans la légende aussi.
        // Sur Android, Entrée arrive elle aussi par là : dans une légende, on continue d'écrire dessous.
        beforeinput: (v, e) => {
          const enter = e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak';
          if (enter) pastCite(v);
          if (enter ? !F.figureKeys.Enter(v.state, v.dispatch) : e.inputType !== 'insertText' || !e.data || !F.typeInCaption(v, e.data)) return citeEvents.beforeinput(v, e);
          e.preventDefault();
          return true;
        },
        compositionstart: v => { const f = F.figureAt(v.state); if (f && f.whole) F.toCaption(v.state, v.dispatch); else pastCite(v); return false; },
      },
      handleClick: (v, pos, e) => {
        const a = (e.ctrlKey || e.metaKey) && e.target.closest && e.target.closest('a[href]');
        if (a) window.open(a.href, '_blank', 'noopener');
        return !!a;
      },
      // Une note vient de s'ouvrir et le curseur n'y est pas encore : ce qu'on tape va dans la note, pas à sa place
      handleKeyDown: (v, e) => {
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && outsideNote(e.target)) enterNote();
        return false;
      },
      dispatchTransaction(tr) {
        if (auto && tr.docChanged && !tr.getMeta(AUTO)) closeHistory(tr);          // ce qu'on tape après une puce s'annule sans elle
        if (tr.docChanged || tr.selectionSet) auto = !!tr.getMeta(AUTO);
        if (tr.docChanged && !tr.getMeta(QUIET)) noteCut(tr);
        if (tr.docChanged) for (const s of swaps) if (s.live && tr.getMeta(SWAP) !== s) s.map.appendMapping(tr.mapping);
        view.updateState(view.state.apply(tr));
        if (tr.docChanged && tr.getMeta(QUIET)) whileAway(view);
        if (tr.docChanged && !tr.getMeta(QUIET)) { onEdit(tr.scrolledIntoView); recheck(); }
        else if (tr.selectionSet) { clearTimeout(countT); countT = setTimeout(countLine, 120); }
        bar.refresh();
      },
    });
  }

  function setDoc(json) {
    const state = EditorState.create({ doc: toNode(json), plugins: plugins() });
    view.updateState(state);
    bar.refresh();
  }

  /* ---------- un passage retiré se retrouve dans les versions ---------- */
  const wordsIn = s => (s.match(/[\p{L}\p{N}]+/gu) || []).length;
  /** Un geste qui remplace ou retire un gros passage d'un coup (sélection écrasée, collage par-dessus) : le texte d'avant est mis de côté. */
  function noteCut(tr) {
    if (gone) return;
    let n = 0;
    tr.steps.forEach((step, i) => step.getMap().forEach((from, to) => { if (to - from > CUT_WORDS * 2) n += wordsIn(tr.docs[i].textBetween(from, to, ' ', ' ')); }));
    if (n >= CUT_WORDS) { const doc = docJSON(tr.before); gone = { doc, w: P.count(doc).words }; }
  }
  /** On repart de ce texte-là. held : une version le contient déjà (elle vient d'être prise). */
  function afresh(doc, w, held = true) { peak = { doc, w }; low = held ? w : 0; gone = null; }
  /**
   * Après chaque enregistrement : si un gros passage a disparu, d'un coup ou mot à mot, et qu'aucune version ne le contient,
   * le texte d'avant y entre. On retrouve ainsi un paragraphe effacé par erreur, même quand on s'en aperçoit plus tard.
   */
  async function guard(id, doc, w) {
    const was = gone || (peak && peak.w - w >= CUT_WORDS ? peak : null);
    if (was) {
      if (was.w - low >= CUT_WORDS) await texts.keep(id, was.doc, was.w, '', 'cut');
      afresh(doc, w);
    } else if (!peak || w >= peak.w) peak = { doc, w };
    low = Math.min(low, w);
  }

  /** Il n'y a plus ici que des titres, ou trois mots. */
  const bare = doc => !P.imagesOf(doc).length && P.count({ type: 'doc', content: doc.content.filter(n => n.type !== 'heading') }).words <= 3;
  /**
   * Ce texte a été vidé, d'un geste ou petit à petit : la version où il est encore, la plus longue de sa dernière journée. Null s'il
   * dit quelque chose, s'il n'a jamais rien dit, ou si le plan a mis ailleurs ce qu'il disait.
   */
  function wipedOf(rec) {
    if (!rec || !rec.doc || rec.out || !bare(rec.doc)) return null;
    const since = Math.max(0, ...Object.values(rec.mv || {}).filter(m => m.slice(1).includes(rec.ch)).map(m => m[0]));
    const list = (rec.vers || []).filter(v => v.t > since && v.w - rec.w >= CUT_WORDS);
    const last = Math.max(0, ...list.map(v => v.t));
    return list.filter(v => last - v.t < 864e5).sort((a, b) => b.w - a.w || b.t - a.t)[0] || null;
  }
  /** Le bandeau propose de remettre le texte vidé, jusqu'à ce qu'il soit remis, récrit, ou laissé vide exprès. */
  async function seeWiped() {
    const rec = cur && lastM && lastM.pages < 0.5 ? await texts.load(cur.id) : null;
    if (rec && (!cur || cur.id !== rec.ch)) return;
    const v = wipedOf(rec);
    const was = wiped;
    wiped = v && rec.void !== v.id ? { ...v, left: rec.w > 0 } : null;
    if ((was && was.id + was.left) !== (wiped && wiped.id + wiped.left)) banner();
  }

  /* ---------- mesure, enregistrement, suivi ---------- */
  /** Le texte vient de changer. typed : à l'endroit du curseur, que l'écran suit. */
  function onEdit(typed) {
    const t = Date.now();
    typedAt = t;
    dirty = true;
    edited = true;
    if (cur && host.blank()) host.begun(cur.id);          // les premiers mots : ce chapitre ouvert d'office entre au plan pour de bon
    if (!pending) { pending = true; firstPending = t; }
    if (!crew && cur && due !== cur.id) { due = cur.id; try { localStorage.setItem(dueKey(due), '1'); } catch { /* stockage bloqué */ } }
    if (!span || t - span.b > SESSION_GAP) { if (span) host.time(span.a, span.b); span = { a: t, b: t + 20000 }; } else span.b = Math.max(span.b, t);
    setSaved('…');
    if (crew) claim();
    clearTimeout(saveT);
    saveT = setTimeout(() => queue(saveLocal), IDLE_SAVE);
    clearTimeout(trackT);
    trackT = setTimeout(() => queue(track), t - firstPending > MAX_TRACK ? 0 : IDLE_TRACK);
    // Les pages et les compteurs suivent la frappe : tout de suite, ou à la première pause (sans attendre plus d'une demi-seconde) quand le texte est très long
    clearTimeout(paintT);
    if (typed) chase = slid();
    if (!unpainted) unpainted = t;
    paintT = setTimeout(() => {
      unpainted = 0;
      if (!view || !cur) return;
      const follow = leaves.paged && Math.abs(slid() - chase) < 3;
      chase = NaN;
      const start = performance.now();
      measureNow(); paint();
      paintCost = paintCost * 0.6 + (performance.now() - start) * 0.4;
      if (follow) view.dispatch(view.state.tr.scrollIntoView());      // sa ligne a pu passer à la page suivante
    }, Math.max(0, Math.min(paintCost < 14 ? 16 : 180, unpainted + 500 - t)));
  }

  function measureNow() {
    const json = docJSON();
    lastM = P.measure(json, layout(), { title: cur ? cur.title : '' });
    lastDoc = view.state.doc;
    return json;
  }
  /** Les pages se dessinent d'après la mesure du texte affiché ; pas encore mesuré, il le sera dans un instant (onEdit). */
  const drawPages = again => { if (lastM && view && lastDoc === view.state.doc) leaves.draw(lastM, noteList, again); };

  async function saveLocal() {
    // À plusieurs, les premiers mots attendent la réponse : ce texte a peut-être changé, et le repère du jour se prend sur lui (take)
    if (grip === 'ask' && dirty && claiming && cur && claiming.id === cur.id) await Promise.race([claiming.run, new Promise(done => setTimeout(done, 6000))]);
    if (!cur || !dirty) return;
    dirty = false;
    const ch = cur.id;
    if (edited) keepTyped(ch, Date.now());
    try {
      await storeLocal();
      refused = false;
      if (!dirty) localStorage.removeItem(rescueKey(ch));
    } catch (e) {
      // L'appareil refuse d'enregistrer (plus de place, le plus souvent) : on le dit, et on réessaie à la prochaine occasion
      dirty = true;
      refused = true;
      console.warn('Écrire : enregistrement', e);
      setSaved('Pas enregistré : cet appareil refuse');
      toast('Votre texte ne s\'enregistre plus sur cet appareil (plus de place, peut-être). Exportez-le dès maintenant : bouton « … », puis « Exporter ».', 'warn', { key: 'wr-fail', duration: 15000 });
    }
  }
  /**
   * Filet : l'onglet se ferme ou passe derrière alors que les dernières frappes ne sont pas encore enregistrées. La
   * base de l'appareil répond trop tard quand la page disparaît ; ce stockage-ci est immédiat. Repris à l'ouverture.
   */
  function rescue() {
    if (!dirty || !cur || !view || locked) return;
    try { localStorage.setItem(rescueKey(cur.id), JSON.stringify({ at: Date.now(), doc: docJSON(), by: drifted(drift), got: brought, ...(ground ? { from: ground.content } : {}) })); } catch { /* trop long pour ce filet : l'enregistrement normal suit */ }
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
    if (rec && ((rec.at >= left.at && !(crew && left.from)) || JSON.stringify(rec.doc) === JSON.stringify(doc))) return null;     // déjà enregistré par ailleurs ; à plusieurs, ce que le groupe a écrit depuis n'efface pas ces frappes, elles s'y fondent
    const c = P.count(doc);
    // Ces frappes comptent pour le jour où elles ont été faites, à partir du texte d'avant elles
    const base = await dayMark(rec, ch.id, P.skeleton(subsOf(ch)), left.by, core.dayKey(new Date(left.at)));
    const put = await texts.save(ch.id, { doc, w: c.words, c: c.chars, title: ch.title, by: left.by, from: Array.isArray(left.from) ? left.from : null, base, have: (rec || {}).have });
    return left.got && put.base ? texts.patch(ch.id, { base: { ...put.base, got: (put.base.got || 0) + left.got } }) : put;
  }

  /** Ce que des citations remises en forme ont changé, en tout : { pg, w }. */
  const drifted = list => list.reduce((sum, x) => ({ pg: sum.pg + x.pg, w: sum.w + x.w }), { pg: 0, w: 0 });

  async function storeLocal() {
    const json = measureNow();
    const told = drift;
    const by = drifted(told);
    const old = await texts.load(cur.id);
    const base = await dayMark(old, cur.id, openJson || P.emptyDoc(), by);
    const put = await texts.save(cur.id, { doc: json, w: lastM.words, c: lastM.chars, title: cur.title, by, from: ground && ground.content, base, have: (old || {}).have });
    if (crew) ground = P.cleanDoc(json);
    drift = drift.filter(x => !told.includes(x));
    if (brought) {
      const n = brought;
      brought = 0;
      const { base } = await texts.load(cur.id);
      if (base) await texts.patch(cur.id, { base: { ...base, got: (base.got || 0) + n } });
    }
    if (put && put.clash) await putAside(cur.id, json);
    if (put && put.mixed) await follow(put);
    const was = typed;
    typed = typedHere(await texts.load(cur.id));
    if (typed !== was) banner();
    await guard(cur.id, json, lastM.words);
    await seeWiped();
    if ((pending || !told.length) && Date.now() - lastSnap > SNAP_EVERY) { lastSnap = Date.now(); await texts.snapshot(cur.id, 'auto'); afresh(json, lastM.words); }
    setSaved(texts.volatile ? 'Non enregistré : stockage du navigateur indisponible' : vault() === 'account' ? 'Enregistré' : 'Enregistré sur cet appareil');
    paint();
  }

  const layoutKey = () => JSON.stringify(layout());
  const RULE = 5;             // la façon de compter les pages (sans les titres sans texte, ni le blanc des sauts de page ; OpenDyslexic à sa vraie taille) ; un repère d'avant est refait sans toucher au journal
  const called = new Map();   // texte dont le chapitre a quitté le plan → le titre qu'il portait
  const titleOf = id => { const at = Plan.find(host.chapters(), id); return at ? (at.ss || at.ch).title : called.get(id) || ''; };
  const pagesOf = (doc, id, lay = layout()) => P.measure(doc, lay, { title: titleOf(id) }).pages;
  const measureOf = rec => P.measure(rec.doc, layout(), { title: titleOf(rec.ch) });
  const r2 = v => Math.round(v * 100) / 100;

  /**
   * Le repère du jour : le texte tel qu'il était avant d'y toucher aujourd'hui (empreintes, mots, pages).
   * Les pages écrites dans la journée sont l'écart entre la longueur du chapitre et ce repère : le journal
   * et le plan disent donc toujours la même chose.
   */
  function baseFrom(doc, id) {
    return { d: host.today(), p: P.printsOf(doc), w: P.count(doc).words, pg: pagesOf(doc, id), lk: layoutKey(), m: RULE, a: 0, r: 0, c: 0 };
  }
  /**
   * Le repère du jour se prend AVANT la première frappe de la journée : le texte tel qu'il était enregistré, ou, pour
   * un chapitre encore jamais enregistré, tel qu'il s'est ouvert (fresh : vide, ou les titres de ses sous-parties posés
   * d'office, que personne n'a écrits aujourd'hui). Tout ce qui s'y ajoute ensuite compte. Il s'enregistre du même geste
   * que le texte (texts.save) : une page fermée entre les deux laisserait un texte qui ne compterait pour aucun jour.
   * null : ce texte a déjà le sien. by : ce que des citations remises en forme ont changé.
   */
  async function dayMark(old, id, fresh, by, day = host.today()) {
    if (old && old.base && old.base.d === day) return null;
    await settle(old);
    const base = baseFrom(old && old.doc ? old.doc : fresh, id);
    return { ...base, d: day, pg: base.pg + ((by || {}).pg || 0), w: base.w + ((by || {}).w || 0) };
  }
  /** Ce repère est désormais celui de cette fiche. À plusieurs, seulement si le texte du groupe n'est pas arrivé entre-temps : il ferait passer pour à soi ce que les autres y ont écrit. */
  const setBase = (rec, base) => texts.patch(rec.ch, now => (crew && now.have !== rec.have ? {} : { base }));
  /** reset : le texte vient d'être remplacé, le repère se refait sur lui. t dit alors quand : une version gardée avant ne se compare plus à lui. */
  async function ensureBase(rec, reset = false) {
    if (!reset && rec && rec.base && rec.base.d === host.today()) return rebaseLayout(rec.base, rec);        // à l'ouverture, avant la première frappe : après, ce qu'on vient de taper se perdrait dans le repère refait
    if (!reset) await settle(rec);
    const base = { ...baseFrom(rec && rec.doc ? rec.doc : P.emptyDoc(), rec ? rec.ch : ''), ...(reset ? { t: Date.now() } : {}) };
    if (rec) await setBase(rec, base);
    return base;
  }

  /** Ce que le texte a gagné, repris et perdu depuis le repère et qui n'est pas encore au journal : il y entre, au jour du repère. */
  async function creditSince(rec, m) {
    const base = await rebaseLayout(rec.base, rec);
    const prints = P.printsOf(rec.doc);
    const diff = comparePrints(base.p, prints);
    const k = wpp(m);
    // Ce qui est parti dans un autre chapitre n'est pas coupé, et ce qu'on a mis à sa place est écrit, pas repris
    const left = diff.cut + diff.reworked ? await carried(rec, prints) : 0;
    const cut = Math.max(0, diff.cut - left);
    const reworked = Math.max(0, diff.reworked - Math.max(0, left - diff.cut));
    // Pages écrites (coupes déduites) : l'écart de longueur du chapitre ; retravaillé et coupé : en mots, ramenés en pages
    const want = { a: Number.isFinite(base.pg) ? m.pages - base.pg : (m.words - base.w) / k, r: reworked / k, c: cut / k };
    const delta = { a: r2(want.a - base.a), r: r2(want.r - base.r), c: r2(want.c - base.c) };
    if (!delta.a && !delta.r && !delta.c) return;
    host.credit(delta.a, delta.r, delta.c, base.d, rec.ch);
    const next = { ...base, a: r2(base.a + delta.a), r: r2(base.r + delta.r), c: r2(base.c + delta.c) };
    // La page qui se ferme peut être tuée à tout instant : le plan et la journée partent d'un trait, et la marque retient ce qui vient d'être
    // porté. Si la base de l'appareil n'a pas le temps d'enregistrer le repère, makeUp le remettra à jour : ni page perdue, ni page en double
    if (ending && cur && cur.id === rec.ch) {
      applyPlan({ id: rec.ch }, m);
      host.leaving();
      try { localStorage.setItem(dueKey(rec.ch), JSON.stringify({ d: base.d, was: [base.a, base.r, base.c], a: next.a, r: next.r, c: next.c })); } catch { /* stockage bloqué */ }
    }
    await setBase(rec, next);
  }

  /** Les phrases de a que b n'a pas : empreinte → { n : combien de fois, w : ses mots }. */
  function lacking(a, b) {
    const out = new Map();
    a.h.forEach((h, i) => { const x = out.get(h); if (x) x.n++; else out.set(h, { n: 1, w: a.w[i] }); });
    for (const h of b.h) { const x = out.get(h); if (x && --x.n === 0) out.delete(h); }
    return out;
  }
  /**
   * Une scène coupée ici et collée dans un autre chapitre, le même jour, a changé de place : elle n'est ni coupée ni écrite.
   * Renvoie, en mots, ce qui est parti de ce texte depuis son repère et que les autres ont reçu depuis le leur.
   */
  async function carried(rec, prints) {
    const gone = lacking(rec.base.p, prints);
    let words = 0;
    for (const [id, x] of gone.size ? await texts.all() : []) {
      if (id === rec.ch || !chapterOf(id) || !filled(x) || !x.base || x.base.d !== rec.base.d) continue;
      for (const [h, came] of lacking(P.printsOf(x.doc), x.base.p)) {
        const from = gone.get(h);
        const n = from ? Math.min(from.n, came.n) : 0;
        if (n) { words += n * from.w; from.n -= n; }
      }
    }
    return words;
  }
  /** Ce texte a peut-être reçu un passage coupé d'un autre, dont la coupe est déjà au journal : elle en sort. */
  async function uncut(rec) {
    const came = lacking(P.printsOf(rec.doc), rec.base.p);
    for (const x of came.size ? (await texts.all()).values() : []) {
      const b = x.base;
      if (x.ch === rec.ch || !x.doc || !b || b.d !== rec.base.d || !(b.c > 0 || b.r > 0) || !tracked(x.ch) || !chapterOf(x.ch)) continue;
      if ([...lacking(b.p, P.printsOf(x.doc)).keys()].some(h => came.has(h))) await alone([x.ch], () => creditSince(x, measureOf(x)));
    }
  }

  /**
   * Un repère d'un autre jour : ce qui n'avait pas eu le temps d'entrer au journal (onglet fermé d'un coup, minuit passé) est porté à ce jour-là.
   * Ce qui y est entré ne se recompte pas : une scène partie dans un autre chapitre passerait pour coupée, dès que l'autre a son repère d'un jour plus récent (carried).
   */
  async function settle(rec) {
    if (!rec || !rec.base || !rec.doc || rec.base.d === host.today()) return;
    const { a, r, c } = rec.base;
    if (rec.tr === rec.at && (a || r || c)) return;              // tous à zéro : ce texte n'a peut-être commencé à compter que depuis (own)
    const ch = chapterOf(rec.ch);
    if (ch && owned(ch)) await creditSince(rec, P.measure(rec.doc, layout(), { title: ch.title }));
  }

  /** La mise en page a changé depuis le repère (ici ou sur un autre appareil) : les pages du repère suivent, le journal ne bouge pas. */
  async function rebaseLayout(base, rec) {
    const lk = layoutKey();
    // Seule OpenDyslexic se mesurait autrement (4) : là où elle ne sert pas, le repère reste juste, et ce qui n'est pas encore au journal y entrera
    const sound = base.m === RULE || (base.m === 4 && !(base.lk + JSON.stringify(rec.doc)).includes('OpenDyslexic'));
    if ((base.lk === lk && sound) || !Number.isFinite(base.pg)) return base;
    let was = null;
    try { was = base.lk && sound ? pagesOf(rec.doc, rec.ch, P.cleanLayout(JSON.parse(base.lk), host.kind())) : null; } catch { was = null; }
    const now = pagesOf(rec.doc, rec.ch);
    // pg peut devenir négatif : un chapitre écrit en entier aujourd'hui (repère 0) que l'on resserre garde ses pages du jour
    const next = { ...base, lk, m: RULE, pg: was === null ? r2(now - base.a) : r2(base.pg + now - was) };
    await setBase(rec, next);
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

  /** La mesure du texte tel qu'il est enregistré : celle de l'écran, sauf si des citations y ont été remises en forme depuis. */
  const measured = (rec, ch) => (lastM && !drift.length ? lastM : P.measure(rec.doc, layout(), { title: ch.title }));
  /** Les pages du plan et le journal suivent le texte ; le texte part vers le compte. */
  async function track() {
    clearTimeout(trackT);
    if (!cur || locked) return;
    if (dirty) { clearTimeout(saveT); await saveLocal(); }
    if (!pending || !cur) return;
    // À plusieurs, seul ce que j'écris moi-même se compte, et seulement une fois la place à moi
    if (!writing()) { if (grip === 'ask') trackT = setTimeout(() => queue(track), 2000); else pending = false; return; }
    pending = false;
    const back = !!crew && grip === 'off' && host.online();       // écrit sans réseau, et le voilà revenu : les pages attendent que ce texte se soit fondu avec celui du groupe
    const ch = chapterOf(cur.id) || cur;           // l'objet du plan a pu être renouvelé (mise à jour venue d'un autre appareil)
    const rec = await texts.load(ch.id);
    if (!rec) return;
    const m = measured(rec, ch);
    if (span) host.time(span.a, span.b);
    const news = m.empty ? '' : begin(ch, rec);
    if (owned(ch)) {
      await inLedger(async () => {
        const now = crew ? await texts.load(ch.id) : rec;
        if (!now || now.have !== rec.have) return;            // le texte du groupe vient d'arriver : il a déjà été mis de côté ce qui restait à compter (jot)
        const base = await ensureBase(now);
        await creditSince({ ...rec, base }, m);
        await uncut({ ...rec, base });
      });
      tellPlan(ch);
      if (!back) applyPlan(ch, m);
    }
    await texts.patch(ch.id, { tr: rec.at });       // jusqu'où le suivi est passé (repris à l'ouverture si l'onglet se ferme avant)
    counted(ch.id);
    if (back) {
      askedAt = 0;
      await claim();
      if (!cur || cur.id !== ch.id) return;
      clearTimeout(idleT);
      idleT = setTimeout(giveBack, Math.max(1000, HANDOVER - (Date.now() - typedAt)));
    } else seenPages = m.pages + drifted(drift).pg;
    banner();
    paint();
    pushNow(ch.id);
    if (news) tellCounted(ch, news, rec, m);
    if (crew && grip === 'mine' && m.words >= 40 && !offered.has(ch.id) && !crew.who(ch.id).length) {
      offered.add(ch.id);
      toast(`Personne ne s'occupe encore de « ${short(ch.title)} ».`, '', { key: 'wr-take', duration: 9000, action: { label: 'M\'en charger', fn: () => crew.take(ch.id) } });
    }
  }
  /** La marque de ce texte : 1, ou ce que la page venait de porter au journal en se fermant (creditSince) ; null s'il n'en a pas. */
  const owes = id => { try { return JSON.parse(localStorage.getItem(dueKey(id))); } catch { return null; } };
  /** Le suivi est passé sur ce texte : la marque s'en va, sauf si l'on y a déjà retapé. */
  function counted(id) {
    if (cur && cur.id === id && (dirty || pending)) return;
    if (due === id) due = '';
    try { localStorage.removeItem(dueKey(id)); } catch { /* stockage bloqué */ }
  }
  let ledger = Promise.resolve();
  /** À plusieurs, le suivi et l'arrivée du texte des autres peuvent se croiser : un seul des deux tient le journal à la fois. */
  const inLedger = fn => { if (!crew) return fn(); const p = ledger.then(fn); ledger = p.catch(() => {}); return p; };

  /** L'éditeur commence à compter. Qui notait ses pages à la main garde son bouton « +1 page » tant que l'essentiel ne vient pas d'ici (notesByHand, dans core.js). */
  function startCounting() { conf().on = true; conf().asked = !host.noted(); host.moved(); }
  /**
   * Ce qu'on tape ici compte, sans rien demander ; dans un chapitre qui avait déjà des pages au plan, il s'y ajoute. Une question
   * ne reste que pour un texte apporté (collé, importé) ou commencé un autre jour dans un tel chapitre, et pour qui suit un
   * document (question). Venir voir l'éditeur ne suffit pas.
   * Renvoie ce que la personne doit apprendre : 'here' (ses pages venaient d'ailleurs), 'add' (elles s'additionnent), ou ''.
   */
  function begin(ch, rec) {
    const had = planPages(ch);
    if (!undecided(ch.id) || !counting() || (had >= 0.05 && !typedHere(rec, rec.base && rec.tr !== rec.at ? rec.base.d : host.today()))) return '';
    let news = '';
    if (!tracking()) { startCounting(); if (!conf().asked) news = 'here'; }
    if (had >= 0.05) { host.keepPages(ch.id, true, true); news = 'add'; }
    conf().own[ch.id] = true;
    host.saveConf();
    return news;
  }
  function tellCounted(ch, news, rec, m) {
    const add = news === 'add';
    toast(add ? `Ce texte s'ajoute à ce qui était noté pour «\u00A0${short(ch.title)}\u00A0» : ${pagesText(planPages(ch))} en tout.`
      : !typedHere(rec) ? `Ce texte compte maintenant dans ${ours} pages : ${pagesText(m.pages)}.`
        : `Ce que vous écrivez dans l'éditeur compte maintenant dans ${ours} pages.`, 'success',
    { duration: 9000, key: 'wr-count', action: !up ? null : add ? { label: 'Changer', fn: () => act('change', ch.id) } : { label: 'Ne pas compter', fn: () => act('leave', ch.id) } });
  }
  /** Ce texte ne compte plus : la journée et le plan redeviennent ce qu'ils étaient sans lui. Ce qui était noté à la main reste. */
  async function uncount(ch) {
    const rec = await texts.load(ch.id);
    const b = rec && rec.base;
    if (b && (b.a || b.r || b.c)) {
      host.credit(-b.a, -b.r, -b.c, b.d, ch.id);
      await texts.patch(ch.id, { base: { ...b, a: 0, r: 0, c: 0 } });
    }
    host.pages(ch.id, new Map(held(ch).map(x => [x.id, 0])), 0, true);
  }

  /* ---------- des citations remises en forme ---------- */
  let sources = null;         // sources.js, une fois demandé (une promesse)
  let citeT = 0;
  let citeOrder = '';         // le plan et le style, la dernière fois que l'appli a changé sous l'éditeur
  let citeAll = false;        // depuis la dernière fois, autre chose que le texte ouvert a pu bouger
  const loadSources = () => {
    if (!sources) {
      sources = import('./sources.js').then(m => m.createSources({
        conf: () => conf().cite, save: more => { conf().cite = { ...conf().cite, ...more }; host.saveConf(); },
        chapters: () => host.chapters(), all: () => texts.all(), ready: () => settled, view: () => view,
        here: () => (cur && view && place === 'text' && !locked ? { id: cur.id, doc: view.state.doc } : null),
        rewrite, zotero: host.zotero, toast,
      }));
      sources.catch(() => { sources = null; });
    }
    return sources;
  };
  /** Le texte, le plan ou un autre chapitre vient de bouger : un instant après, les citations se mettent d'accord. Sans style choisi, elles restent comme elles sont. */
  function recheck(all = false) {
    citeAll = citeAll || all;
    if (!(conf().cite || {}).style) return;
    clearTimeout(citeT);
    citeT = setTimeout(() => {
      const every = citeAll;
      citeAll = false;
      loadSources().then(s => s.check(every)).catch(e => console.warn('Citations : pas remises en forme,', e.message));
    }, IDLE_CITE);
  }
  /**
   * Des citations changent de texte ou de place : un autre style, un autre numéro. build(tr) l'écrit dans une transaction, sur le
   * chapitre id tel qu'il est à cet instant : le texte n'est jamais remplacé, et rien n'y change pendant un mot que l'on compose
   * (accent, clavier d'un téléphone). Personne n'a rien écrit : ni temps passé, ni version, ni « Annuler », et le journal n'en
   * dit rien, même un jour où l'on a écrit : le repère du jour s'allonge ou se raccourcit d'autant (drift). save : le texte
   * s'enregistre ; sinon seulement si la personne y a déjà touché, et le prochain enregistrement l'emportera. Renvoie false
   * s'il n'y avait rien à changer, ou si ce texte n'est plus là ou pas modifiable ici.
   */
  async function rewrite(id, build, save = false) {
    const composing = () => [view, noteView()].some(v => v && v.composing);
    while (composing()) await new Promise(r => setTimeout(r, 120));
    if (!view || !cur || cur.id !== id || locked || !writing()) return false;
    const tr = build(view.state.tr);
    if (!tr.docChanged) return false;
    if (!lastM || lastDoc !== view.state.doc) measureNow();
    const was = lastM;
    // « Italique » touché juste avant de taper : le choix tient
    view.dispatch(tr.setStoredMarks(view.state.storedMarks).setMeta(QUIET, true).setMeta('addToHistory', false));
    measureNow();
    const by = { pg: lastM.pages - was.pages, w: lastM.words - was.words };
    drift = [...drift, by];
    seenPages += by.pg;
    for (const x of [peak, gone]) if (x) x.w += by.w;        // des citations plus courtes ne sont pas un passage retiré
    low += by.w;
    paint();
    if (save || edited) { dirty = true; queue(keepCites); }
    return true;
  }
  /** Le nouveau texte de certaines citations : une Map, citationID → [{ type: 'text', text, marks }]. */
  const recite = (list, save = true) => (cur ? rewrite(cur.id, tr => reciteOn(tr, list), save) : Promise.resolve(false));
  let citer = null;           // citer.js, une fois demandé (une promesse)
  /**
   * La fenêtre « Citer une source » ; edit : « Modifier » celle que l'on a choisie. Un téléphone n'ouvre son clavier que pendant le
   * toucher : quand on va chercher, le champ le prend tout de suite, avant que citer.js ne soit arrivé.
   */
  function showCite(edit = false, more = false) {
    bar.close();
    if (!citer) {
      const note = () => (noteView() ? enterNote() : insertFootnote(view.state, view.dispatch));
      citer = import('./citer.js').then(m => m.createCiter({ $, on, sources: loadSources, ui: { esc, toast, closeModal, note } }));
      citer.catch(() => { citer = null; });
    }
    let linked = false;
    try { linked = !!localStorage.getItem(`jdb_zotero_${host.uid}`); } catch { /* stockage bloqué */ }
    const find = !edit && !more && linked && !!(conf().cite || {}).style;
    $('wrCiteModal').dataset.at = find ? 'find' : '';
    openModal('wrCiteModal');
    if (find) $('wrCiteQ').focus({ preventScroll: true });
    return citer.then(c => c.open(edit, more)).catch(e => {
      console.warn('Citer :', e);
      closeModal('wrCiteModal');
      toast('Cette fenêtre n\'a pas pu s\'ouvrir. Vérifiez votre connexion, puis réessayez.', 'warn');
    });
  }
  /* ---------- relecture ---------- */
  let reader = null;          // la barre « Relecture » (relire.js), une fois arrivée : plugins() montre ce qu'elle souligne
  let reading = null;         // … dès qu'on l'a demandée (une promesse)
  function loadReader() {
    if (!reading) {
      reading = import('./relire.js').then(m => {
        if (!view) return null;                                      // le compte s'est fermé avant qu'elle n'arrive
        reader = m.createReader({
          uid: host.uid, $, esc, icon, toast, act: (...a) => act(...a), view: () => view, locked: () => !!locked, kind: () => host.kind(),
          here: () => (cur && view && place === 'text' ? { id: cur.id, title: cur.title } : null),
          others: async () => { const all = await texts.all(); return host.chapters().filter(c => c.id !== cur.id && filled(all.get(c.id))).map(c => ({ id: c.id, title: c.title, doc: toNode(P.withPlanTitles(all.get(c.id).doc, subsOf(c))) })); },
          go: id => openChapter(id), frame, slideBy, hand, putCursor, ready,
        });
        view.updateState(view.state.reconfigure({ plugins: [...view.state.plugins, reader.plugin] }));
        return reader;
      });
      reading.catch(() => { reading = null; });
    }
    return reading;
  }
  /** « Signaler pendant que j'écris » est coché sur cet appareil : elle arrive avec le texte. */
  function heedReader() {
    let on = false;
    try { on = localStorage.getItem(`jdb_read_live_${host.uid}`) === '1' || !!localStorage.getItem(`jdb_read_ai_${host.uid}`); } catch { /* stockage bloqué */ }
    if (on && !reader) loadReader().catch(e => console.warn('Relecture :', e));
  }

  /** Ce texte part sur l'appareil et dans le compte, et ses pages suivent au plan. */
  async function keepCites() {
    if (!cur || locked || !writing()) return;
    const ch = chapterOf(cur.id) || cur;
    await saveLocal();
    if (pending) { await track(); return; }           // ce que l'on a écrit avant, lui, attend son passage au journal
    const rec = await texts.load(ch.id);
    if (!rec || dirty) return;
    if (owned(ch)) applyPlan(ch, measured(rec, ch));
    await texts.patch(ch.id, { tr: rec.at });
    pushNow(ch.id);
  }

  /** Les pages que le plan compte pour ce que ce texte contient. */
  const planPages = ch => held(ch).reduce((sum, x) => sum + (Number(x.writtenPages) || 0), 0);
  /** Dans ces pages, celles qui viennent du texte (les autres ont été notées à la main, écrites ailleurs). */
  const textPages = ch => Math.max(0, held(ch).reduce((sum, x) => sum + (Number(x.writtenPages) || 0) - (Number((conf().off || {})[x.id]) || 0), 0));

  /**
   * À l'ouverture, le plan et le texte se remettent d'accord, sans rien porter au journal.
   * Texte présent : ses pages reviennent au plan (chapitre remis après un retrait, par exemple).
   * Texte absent alors que le plan en compte (gardé sur un autre appareil, navigateur vidé) : surtout ne pas remettre
   * ces pages à zéro à la première frappe ; le chapitre redevient « à décider » et le bandeau pose la question.
   */
  function agree(ch, rec, m = lastM) {
    if (!tracking()) return;
    const own = conf().own;
    const has = filled(rec);
    if (own[ch.id] === true && !has && textPages(ch) >= 0.05) {
      if (crew) return;                              // le texte de quelqu'un n'est pas encore arrivé : il dira lui-même ses pages
      own[ch.id] = null; host.saveConf(); return;
    }
    if (own[ch.id] === undefined || own[ch.id] === null) {
      const had = planPages(ch);
      if (!has || (had >= 0.05 && Math.abs(had - m.pages) > 0.15)) return;           // à décider (bandeau), ou rien à compter
      own[ch.id] = true;
      host.saveConf();
    }
    if (own[ch.id] === true && has) applyPlan(ch, m);
  }

  /* ---------- mêmes titres, même ordre que le plan ---------- */
  let names = new Map();                  // sous-partie → le titre qu'elle porte dans le texte, la dernière fois qu'on a regardé
  /** Les titres de premier niveau d'un texte, reliés aux sous-parties de son chapitre : [{ pos, node, title, id, to }]. */
  function headsIn(doc, ch) {
    const out = [];
    doc.forEach((node, pos) => {
      if (node.type === N.heading && node.attrs.level === 1) out.push({ pos, node, title: P.titleOf(docJSON(node)), id: node.attrs.id || '' });
    });
    P.meetHeads(out, subsOf(ch)).forEach((m, i) => { out[i].to = m.id; out[i].next = m.title; });
    return out;
  }
  const heads = () => headsIn(view.state.doc, cur);
  /**
   * Une sous-partie renommée dans le plan l'est aussi dans le texte ouvert. Chaque titre relié reçoit l'identifiant de
   * sa sous-partie : on pourra le renommer dans le texte sans qu'il perde ses pages.
   */
  function meetPlan() {
    if (!cur || !view || locked || !writing() || !subsOf(cur).length) return;
    const tr = view.state.tr.setMeta('addToHistory', false);
    let renamed = false;
    for (const h of heads().reverse()) {              // de la fin vers le début : les positions d'avant ne bougent pas
      if (h.to && h.to !== h.id) tr.setNodeAttribute(h.pos, 'id', h.to);
      if (!h.next) continue;
      renamed = true;
      const kept = [];                                // ses notes et ses citations restent derrière le nouveau nom
      h.node.forEach(n => { if (n.type === N.footnote || n.type === N.citation) kept.push(n); });
      tr.replaceWith(h.pos + 1, h.pos + 1 + h.node.content.size, [schema.text(kept.length && kept[0].type === N.citation ? `${h.next} ` : h.next), ...kept]);
    }
    if (tr.docChanged) view.dispatch(tr.setMeta(QUIET, true));
    const parts = subsOf(cur);
    for (const s of parts) if (s.was) formerly.set(s.id, s.was);
    host.titlesMet(parts.map(s => s.id));
    names = new Map(heads().filter(h => h.to).map(h => [h.to, h.title]));
    if (!renamed) return;
    dirty = true;
    measureNow(); paint();
    queue(keepTitles);
  }
  /** Des titres repris du plan partent sur l'appareil et dans le compte ; un jour où rien n'a été écrit, le journal n'en dit rien. */
  async function keepTitles() {
    if (!cur || locked || !writing()) return;
    const { id } = cur;
    await saveLocal();
    const rec = await texts.load(id);
    if (!rec || dirty) return;
    const b = rec.base;
    if (pending || (b && b.d === host.today() && (b.a || b.r || b.c))) { pending = true; await track(); return; }
    await ensureBase(rec, true);
    await texts.patch(id, { tr: rec.at });
    pushNow(id);
  }
  /** Un titre changé dans le texte change aussi dans le plan (à la pause, comme les pages). */
  function tellPlan(ch) {
    if (!cur || cur.id !== ch.id || !subsOf(ch).length) return;
    for (const h of heads()) {
      if (!h.to || !h.title) continue;
      if (names.has(h.to) && names.get(h.to) !== h.title) { formerly.delete(h.to); host.renameSub(h.to, h.title); }
      names.set(h.to, h.title);
    }
  }

  /** Les passages du texte, un par sous-partie reliée ; un titre que le plan ne connaît pas reste avec le passage d'avant. */
  function passages() {
    const h = heads().filter(x => x.to);
    return h.map((x, i) => ({ id: x.to, from: x.pos, to: i + 1 < h.length ? h[i + 1].pos : view.state.doc.content.size }));
  }
  /** Les mêmes, dans l'ordre du plan, s'il n'est plus celui du texte ; sinon null. */
  function reordered() {
    const now = passages();
    const rank = new Map(subsOf(cur).map((s, i) => [s.id, i]));
    const want = [...now].sort((a, b) => rank.get(a.id) - rank.get(b.id));
    return want.some((p, i) => p !== now[i]) ? { now, want } : null;
  }
  /** Déplace les passages dans l'ordre du plan : un seul geste, qui s'annule comme les autres. Le curseur reste dans sa phrase. */
  function movePassages() {
    const r = reordered();
    if (!r) return;
    const { doc, selection } = view.state;
    const at = selection.head;
    const start = r.now[0].from;
    const nodes = [];
    let head = at;
    let pos = start;
    for (const p of r.want) {
      doc.slice(p.from, p.to).content.forEach(n => nodes.push(n));
      if (at >= p.from && at < p.to) head = pos + at - p.from;
      pos += p.to - p.from;
    }
    const tr = view.state.tr.replaceWith(start, doc.content.size, nodes);
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(head, tr.doc.content.size)))).scrollIntoView();
    view.dispatch(closeHistory(tr));
  }

  /** Les pages de ce texte, partie par partie ; null : il n'en contient qu'une, son chapitre. */
  function shares(ch, m) {
    const lead = new Set(moves().filter(x => x.lead).map(x => x.id));      // le chapitre vient d'être découpé : ce qu'il disait déjà est à son premier morceau
    const subs = subsOf(ch).map(s => (lead.has(s.id) ? { ...s, target: Infinity } : s)).sort((a, b) => lead.has(b.id) - lead.has(a.id));
    if (!subs.length) return null;
    const { parts } = P.shareOut(m, subs);
    return parts.has(ch.id) ? parts : parts.set(ch.id, 0);         // le chapitre lui-même, s'il n'est plus découpé, n'a rien de plus que ces passages
  }
  /** moved : ses pages changent de place, personne n'a rien écrit. */
  function applyPlan(ch, m, moved = false) {
    if (!away(ch.id)) host.pages(ch.id, shares(ch, m), m.pages, moved);
  }

  /**
   * Le texte part vers le compte, sans que rien n'attende ici : un réseau qui ne répond pas ne doit jamais retenir
   * un enregistrement sur l'appareil. La promesse dit seulement que l'envoi a pris sa place dans la file.
   */
  const sending = new Set();
  const tooBig = new Set();
  function pushNow(id) {
    if (vault() !== 'account') return Promise.resolve();
    const tell = s => {
      if (s === 'held') waiting.add(id); else if (s === 'saved') waiting.delete(id);
      if (!cur || cur.id !== id || dirty || pending) return;       // on a écrit depuis, ou changé de chapitre : cet état-là n'est plus le bon
      if (s === 'saved' || s === 'clean') setSaved(crew ? 'Enregistré pour tout le groupe' : 'Enregistré dans votre compte');
      else if (s === 'offline') setSaved('Enregistré ici, envoi au retour du réseau');
      else if (s === 'failed') setSaved(`Enregistré ici, envoi ${crew ? 'au groupe' : 'au compte'} impossible pour l'instant`);
      else if (s === 'held') setSaved('Enregistré sur cet appareil');
      else if (s === 'blocked' && crew) { grip = ''; setLocked('old'); banner(); }
      else if (s === 'too-big') {
        setSaved(`Trop long pour le ${crew ? 'groupe' : 'compte'} : gardé sur cet appareil`);
        if (!tooBig.has(id)) toast(crew ? 'Cette partie est trop longue pour être gardée avec le groupe. Coupez-la en deux dans le plan : elle reste enregistrée sur cet appareil.' : 'Ce chapitre est trop long pour être gardé dans votre compte. Coupez-le en deux chapitres : il reste enregistré sur cet appareil.', 'warn', { duration: 9000 });
        tooBig.add(id);
      }
    };
    const launched = texts.post(id, tell);
    const p = launched.then(r => r.sent || r.state).then(tell, e => console.warn('Écrire : envoi au compte', e)).finally(() => sending.delete(p));
    sending.add(p);
    return launched.then(() => {}, () => {});
  }
  /** Attend que le compte ait tout reçu, ms millisecondes au plus (Ctrl+S, déconnexion). */
  const sent = ms => Promise.race([Promise.all([...sending]).then(() => true), new Promise(resolve => setTimeout(resolve, ms, false))]);

  /* Où l'on en était dans chaque chapitre : on s'y retrouve en le rouvrant */
  let places = {};
  try { places = JSON.parse(localStorage.getItem(placeKey) || '{}') || {}; } catch { places = {}; }
  function keepPlace() {
    if (!cur || !view) return;
    places[cur.id] = view.state.selection.head;
    try { localStorage.setItem(placeKey, JSON.stringify(places)); } catch { /* ignoré */ }
  }
  /* Où l'on a écrit, et quand. Relire un chapitre, y faire entrer un passage ou changer le style des citations n'est pas y écrire */
  function typedMap() { try { return JSON.parse(localStorage.getItem(typedKey) || '{}') || {}; } catch { return {}; } }
  function keepTyped(id, t) {
    const all = { ...typedMap(), [id]: t };
    const last = Object.entries(all).sort((a, b) => b[1] - a[1]).slice(0, 40);
    try { localStorage.setItem(typedKey, JSON.stringify(Object.fromEntries(last))); } catch { /* ignoré */ }
  }
  /** Le chapitre s'ouvre : le haut de la page, ou l'endroit où l'on en était s'il est plus bas. */
  function arrive() {
    slideTo(0);
    const r = view.coordsAtPos(view.state.selection.head);
    if (r.bottom > frame().bottom - 40) bring(0.3);
  }
  /** Amène la ligne du curseur à cette hauteur de l'écran (0 : juste sous les barres). */
  function bring(part) {
    for (let i = 0; i < 2; i++) {             // la barre d'outils se colle en haut en cours de route : la seconde fois tombe juste
      const f = frame();
      slideBy(view.coordsAtPos(view.state.selection.head).top - f.top - 22 - part * (f.bottom - f.top));
    }
  }
  /** La place vient de changer (clavier, petit panneau) : la ligne qu'on écrit reste sous les yeux. */
  function keepSight() {
    if (view && !looking() && view.hasFocus()) view.dispatch(view.state.tr.scrollIntoView());
  }
  /** Sur un ordinateur, on tape tout de suite. Sur un téléphone, le clavier attend qu'on touche le texte : on vient aussi relire. */
  function ready() {
    if (shown && !locked && view && !looking() && !view.hasFocus() && window.matchMedia('(pointer: fine)').matches && !document.querySelector('.modal-overlay:not(.hidden)')) view.focus();
  }

  /** Tout mettre à l'abri tout de suite (changement de chapitre, d'onglet, fermeture). */
  function flush() {
    keepPlace();
    clearTimeout(saveT); clearTimeout(trackT);
    return queue(async () => { await saveLocal(); await track(); if (span) { host.time(span.a, span.b); } });
  }

  /** On s'en va (autre projet, déconnexion, le groupe écrit ailleurs) : ce qui est tapé s'enregistre, la place se rend. ms : attendre aussi, au plus, que tout soit arrivé. */
  function closing(ms = 0) {
    const safe = flush();
    giveBack();
    return ms ? safe.then(() => sent(ms)) : safe;
  }

  const daysAgo = t => Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t).setHours(0, 0, 0, 0)) / 86400000);
  const dateText = (t, opts) => new Date(t).toLocaleDateString('fr-FR', { ...opts, ...(new Date(t).getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) });
  /** « à 14 h 32 », « hier à 18 h 04 », « le 12 déc. à 9 h 15 » */
  const dayText = t => `${daysAgo(t) < 1 ? '' : daysAgo(t) === 1 ? 'hier ' : `le ${dateText(t, { day: 'numeric', month: 'short' })} `}à ${clockText(t)}`;
  /** Le même, sans l'heure au-delà d'hier : dans la liste des textes, le jour suffit. */
  const shortDay = t => (daysAgo(t) < 2 ? dayText(t) : `le ${dateText(t, { day: 'numeric', month: 'short' })}`);
  /** « Aujourd'hui », « Hier », « Lundi 15 décembre » */
  const dayName = t => { const d = dateText(t, { weekday: 'long', day: 'numeric', month: 'long' }); return daysAgo(t) < 1 ? 'Aujourd\'hui' : daysAgo(t) === 1 ? 'Hier' : d[0].toUpperCase() + d.slice(1); };
  const clockText = t => new Date(t).toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit' }).replace(':', '\u00A0h\u00A0');      // jamais coupée en fin de ligne
  function setSaved(text) {
    saveState = text === '…' ? '' : text;
    if (!$('wrSaved')) return;
    // L'heure dit ce qui est fait, pas ce qui reste à faire : « Enregistré ici à 5 h 57, envoi au retour du réseau »
    const [, done, rest] = /^(Enregistré[^,]*)(, .*)?$/.exec(text) || [];
    const at = done ? ` à ${clockText(Date.now())}` : '';
    $('wrSaved').textContent = text === '…' ? 'Modifié' : rest ? done + at + rest : text;
    // Rien à signaler : sur un téléphone, le bouton « Enregistré » suffit
    $('wrStatus').classList.toggle('calm', !text || text === '…' || /^(Enregistré( (sur|dans|pour) .*)?|(Vérification|Lecture).*)$/.test(text));
    $('wrSavedAt').textContent = rest ? '' : at;
    paintSave();
  }
  /**
   * Le bouton dit où en est l'enregistrement, qui se fait tout seul : « Enregistré » dès que les dernières frappes sont
   * à l'abri, « Gardé ici » tant que le réseau manque. Le toucher garde en plus une version, à laquelle on peut revenir.
   */
  function paintSave() {
    const b = $('wrSave');
    if (!b || !view) return;
    const safe = !dirty && !refused && /^(Enregistré|Vérification|Lecture)/.test(saveState);
    const says = !safe ? 'Enregistrer' : /^Enregistré ici/.test(saveState) ? 'Gardé ici' : 'Enregistré';
    if (b.dataset.says === says) return;
    b.dataset.says = says;
    b.classList.toggle('done', safe);
    b.innerHTML = safe ? `${icon('check', 'ic-sm')} <span class="wr-save-t">${says}</span>` : says;
  }
  /**
   * « Enregistrer » : tout part tout de suite (appareil, compte, suivi) et le texte tel qu'il est entre dans les versions,
   * où l'on peut le revoir et le reprendre. L'éditeur enregistre aussi tout seul : ce bouton n'est jamais une obligation.
   */
  async function saveAll() {
    if (!cur || !view) return;
    if (locked) { toast('Ce texte n\'est pas modifiable ici pour l\'instant.', 'warn'); return; }
    bar.close();
    const id = cur.id;
    if (kept && kept.eq(view.state.doc)) { toast('Rien n\'a changé depuis votre dernier enregistrement.', '', { key: 'wr-saved', action: { label: 'Voir les versions', fn: () => act('history') } }); return; }
    if (drift.length) { dirty = true; queue(keepCites); }         // des citations remises en forme à l'écran seulement : elles partent aussi
    await flush();
    if (refused) return;                                  // saveLocal vient de dire pourquoi
    const doc = view.state.doc;
    if (lastM && lastM.empty) {
      if (wipedOf(await texts.load(id))) toast('Cette page est vide. Ce qu\'elle disait est gardé dans les versions.', '', { key: 'wr-saved', action: { label: 'Voir les versions', fn: () => act('history') } });
      else toast('Votre texte est encore vide.', '', { key: 'wr-saved' });
      return;
    }
    await queue(() => texts.snapshot(id, 'save'));
    if (!cur || cur.id !== id) return;
    kept = doc;
    if (!dirty) afresh(docJSON(doc), lastM.words);
    pushNow(id);
    if (!(await sent(2500)) && cur && cur.id === id && !dirty) setSaved('Enregistré ici, envoi en cours');   // un réseau qui ne répond pas
    if (cur && cur.id === id) toast(`${saveState || 'Enregistré'}.`, 'success', { key: 'wr-saved', duration: 5000, action: { label: 'Voir les versions', fn: () => act('history') } });
  }

  /* ---------- affichage ---------- */
  function applyLayout() {
    const L = layout();
    let st = $('wrSheetCss');
    if (!st) { st = document.createElement('style'); st.id = 'wrSheetCss'; document.head.appendChild(st); }
    // Les mêmes règles que le fichier exporté ; celles de l'impression n'ont rien à faire à l'écran
    st.textContent = P.sheetCss(L, '#wrSheet .wr-doc').split('\n').filter(r => !r.startsWith('@')).join('\n');
    paintedLk = layoutKey();
    fit();
    F.repaintFigures();
  }

  /** Sur un téléphone, une page A4 entière tient à l'écran mais on n'y écrit pas : on la regarde, et un toucher ouvre l'écriture. */
  const looking = () => leaves.small && leaves.paged;
  function fit() {
    leaves.fit(flow);
    $('wrFlip').innerHTML = looking() ? `${icon('pencil', 'ic-sm')} Écrire` : `${icon('doc', 'ic-sm')} A4`;
    $('wrFlip').setAttribute('aria-label', looking() ? 'Écrire dans ce texte' : 'Voir les pages A4');
    if (view) view.setProps({ editable: () => !locked && !looking() });
  }
  /** Le curseur à cet endroit, jamais à l'intérieur d'une note ou d'une citation. */
  function putCursor(pos) {
    const { doc, tr } = view.state;
    let $at = doc.resolve(Math.max(0, Math.min(pos, doc.content.size)));
    while ($at.depth && $at.parent.isInline) $at = doc.resolve($at.after());
    view.dispatch(tr.setSelection(TextSelection.near($at, -1)));
  }
  /** Téléphone : de la page A4 à l'écriture (au point touché), et retour. */
  function flip(write, pos = -1) {
    bar.close();
    flow = write;
    fit();
    if (lastDoc !== view.state.doc) measureNow();
    paint();
    if (pos >= 0) putCursor(pos);
    if (write && !locked) view.focus(); else view.dom.blur();
    bar.refresh();
    bring(write ? 0.2 : 0.35);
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
      const c = P.count({ type: 'doc', content: s.ranges.flatMap(r => docJSON(view.state.doc.cut(r.$from.pos, r.$to.pos)).content || []) });
      $('wrCount').innerHTML = `Sélection : ${wordsTxt(c.words)}<span class="wr-chars"> · ${fmtInt(c.chars)} signes</span>`;
      $('wrChapN').textContent = `Sélection : ${plural(c.words, 'mot')}`;
      return;
    }
    const pagesTxt = m.empty ? '0 page' : `${fmt1(m.pages)} page${m.pages >= 1.95 ? 's' : ''}`;
    const h = locked === 'pen' && pens.holder(cur.id);                    // le bandeau défile avec le texte, pas cette ligne
    $('wrChapN').innerHTML = `${h ? `${esc(crew.name(h.place))} écrit` : plural(m.words, 'mot')}<span class="wr-chap-p"> · ${m.empty ? '0' : fmt1(m.pages)}\u00A0p.</span>`;      // en plein écran, sous le titre : la place est comptée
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
    const live = owned(cur) || (counting() && undecided(cur.id) && (typed || planPages(cur) < 0.05)) ? m.pages - seenPages : 0;
    const done = Math.max(0, Math.round((day.done + live) * 10) / 10);
    if (!counting()) el.textContent = '';
    else if (day.goal > 0) el.innerHTML = `Aujourd'hui : <strong>${fmt1(done)}</strong> sur ${fmt1(day.goal)} p.${done > 0 && done >= Math.round(day.goal * 10) / 10 ? ' Objectif atteint.' : ''}`;
    else el.innerHTML = `Aujourd'hui : <strong>${fmt1(done)}</strong> p.`;
    // Les notes, au bas de leur page (ou sous le texte, au fil de l'écran)
    noteList = [];
    for (const p of P.paras(docJSON())) for (const c of (p.node.content || [])) if (c.type === 'footnote') noteList.push(P.htmlInline(c, null).replace(/<\/?a\b[^>]*>/g, ''));        // sans les liens : la toucher l'ouvre
    drawPages();
  }

  function banner() {
    const el = $('wrBanner');
    if (!el || !cur) return;
    const c = conf();
    let html = '';
    if (locked === 'tab') {
      html = `<p><strong>${crew ? 'Cette partie est ouverte' : 'Ce chapitre est ouvert'} dans un autre onglet ou une autre fenêtre de ce navigateur.</strong> Pour écrire ici, fermez-l${crew ? 'a' : 'e'} là-bas : deux onglets s'écraseraient l'un l'autre.</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('retry')">Réessayer</button></div>`;
    } else if (locked === 'old') {
      html = `<p><strong>Le texte de ${crew ? 'cette partie, gardé avec le groupe' : 'ce chapitre, gardé dans votre compte'}, ne peut pas être lu ici.</strong> Rechargez la page ; si cela ne suffit pas, mettez ce navigateur à jour ou ouvrez le Journal sur un autre appareil. Rien n'est effacé.</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('retry')">Réessayer</button></div>`;
    } else if (locked === 'pen') {
      const h = pens.holder(cur.id);
      html = `<p><strong>${h ? esc(crew.name(h.place)) : 'Quelqu\'un'} écrit ici en ce moment.</strong> Ses phrases arrivent à chaque pause, et la place se libère quelques minutes après la dernière.${waiting.has(cur.id) ? ' Ce que vous avez écrit sans réseau s\'y ajoutera ensuite.' : ''}</p>`;
    } else if (locked === 'part') {
      html = `<p><strong>${esc(inCharge(cur.id))} de cette partie.</strong> Vous pouvez la lire, et y écrire aussi.</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('enter')">Écrire ici</button></div>`;
    } else if (wiped) {
      html = `<p><strong>Cette page est ${wiped.left ? 'presque vide' : 'vide'}.</strong> Elle avait ${plural(wiped.w, 'mot')}, gardés ${dayText(wiped.t)}.</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-primary btn-sm" onclick="writeDo('unwipe')">Remettre le texte</button>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('wipeOk')">Laisser ainsi</button></div>`;
    } else if (question()) {
      const { know, ask, answers } = question();
      html = `<p><strong>${know}</strong> ${ask}</p>
        <div class="wr-banner-a">${answers.map(([does, label], i) => `<button type="button" class="btn ${i ? 'btn-neutral' : 'btn-primary'} btn-sm" onclick="${does}">${label}</button>`).join('')}</div>`;
    } else if (cur.moved && !locked && reordered()) {
      html = `<p><strong>${crew ? 'L\'ordre du plan a changé.' : 'Vous avez changé l\'ordre de votre plan.'}</strong> Déplacer aussi les passages de ce texte&nbsp;?</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-primary btn-sm" onclick="writeDo('order', true)">Les déplacer</button>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('order', false)">Laisser le texte ainsi</button></div>`;
    } else if (coming().length) {
      html = lateText(coming());
    } else if (faraway() && !(lastM && !lastM.empty)) {
      html = '<p><strong>Vos textes sont gardés sur un autre appareil.</strong> Ce que vous écrivez ici restera sur celui-ci. Pour les retrouver partout, choisissez «&nbsp;Dans mon compte&nbsp;» sur la page «&nbsp;Mes textes&nbsp;» de l\'appareil qui les contient.</p>';
    } else if (texts.volatile) {
      html = '<p><strong>Ce navigateur ne peut rien garder sur l\'appareil</strong> (navigation privée, peut-être). Exportez votre texte avant de fermer la page.</p>';
    } else if (crew && untold()) {
      html = `<p><strong>Ce texte est à tout le groupe.</strong> Tout le monde peut le lire, et une seule personne y écrit à la fois. Il s'enregistre tout seul.</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('storeOk')">D'accord</button></div>`;
    } else if (!crew && c.store === 'account' && untold()) {
      html = `<p><strong>Votre texte s'enregistre tout seul, dans votre compte.</strong> Personne d'autre n'y a accès. Un passage effacé se retrouve dans «&nbsp;Versions enregistrées&nbsp;».</p>
        <div class="wr-banner-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('storeOk')">D'accord</button>
        <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('store')">Le garder ailleurs</button></div>`;
    }
    el.innerHTML = html;
    el.classList.toggle('hidden', !html);
    el.classList.toggle('ask', /writeDo\('(source|own|order)'/.test(html));
  }
  /** Ce que pose le texte ouvert, s'il pose une question : { know: ce qu'il faut savoir, ask, answers: [ce que fait la réponse, ce qu'elle dit], la plus probable d'abord }. */
  function question() {
    if (crew && !edited) return null;            // c'est à la personne qui apporte ce texte de le dire
    const linked = host.linked();
    if (conf().on === null && linked) {
      return { know: `Vos pages sont comptées dans votre document «&nbsp;${esc(linked)}&nbsp;».`, ask: 'Compter plutôt ce que vous écrivez ici&nbsp;?',
        answers: [["writeDo('source', true)", 'Oui, compter ce que j\'écris ici'], ["writeDo('source', false)", 'Non, garder mon document']] };
    }
    const had = planPages(cur);
    return counting() && undecided(cur.id) && !typed && lastM && lastM.pages > 0 && had >= 0.05 ? howMuch(cur.id, had, lastM.pages) : null;       // des titres seuls ne posent pas de question
  }
  /** Ce que vaut un texte dans un chapitre qui a des pages notées ailleurs. Chaque réponse dit ce qu'elle donne ; un texte presque aussi long que le chapitre EST sans doute le chapitre. */
  function howMuch(id, had, here) {
    const same = here > had * 0.6;
    const does = how => `writeDo('own', '${how}', '${id}')`;
    const only = [does('only'), `${same ? 'Oui' : 'Non'}, ce texte est tout${crew ? 'e la partie' : ' le chapitre'}&nbsp;: ${fmt1(here)}&nbsp;p.`];
    const add = [does('add'), `${same ? 'Non' : 'Oui'}, l'ajouter&nbsp;: ${fmt1(had + here)}&nbsp;p. en tout`];
    return { know: `${crew ? 'Cette partie' : 'Ce chapitre'} compte déjà ${fmt1(had)}&nbsp;p. dans ${our} plan.`, ask: `Le texte écrit ici (${fmt1(here)}&nbsp;p.) ${same ? 'en fait-il partie' : 's\'y ajoute-t-il'}&nbsp;?`,
      answers: [...(same ? [only, add] : [add, only]), [does('no'), 'Ne pas le compter']] };
  }
  /** La même question dans une petite fenêtre : en quittant un texte qui attend encore la réponse, ou pour en changer. */
  function askIn(ch, { know, ask, answers }, open = false) {
    $('wrOwnH').textContent = open ? 'Compter ce texte ?' : ch.title;
    $('wrOwnQ').innerHTML = `<strong>${know}</strong> ${ask}${open ? ' Sans réponse, rien n\'est compté.' : ''}`;
    $('wrOwnA').innerHTML = answers.map(([does, label]) => `<button type="button" onclick="${does}">${label}</button>`).join('');
    $('wrOwnNo').textContent = open ? 'Plus tard' : 'Fermer';
    openModal('wrOwnModal');
  }
  const left = new Set();     // les textes quittés sans avoir répondu : la question ne revient qu'une fois par séance
  function askOnLeaving() {
    if (!cur || !edited || locked || left.has(cur.id)) return;
    const q = question();
    if (!q) return;
    left.add(cur.id);
    askIn(cur, q, true);
  }
  /** Une question attend une réponse au-dessus du texte. */
  const asking = () => $('wrBanner').classList.contains('ask');

  /* ---------- écrire à plusieurs ---------- */
  // Dans un écrit de groupe, tout le monde lit un texte, une seule personne y écrit à la fois, et personne n'a rien à demander : la
  // première frappe prend la place (claim), deux minutes sans taper la rendent (giveBack), les autres voient le texte avancer (heard).
  // Sans réseau on écrit quand même ; au retour, ce qui s'est écrit de part et d'autre se fond (follow, et texts.js). Rien n'est jamais
  // remplacé sans que les deux côtés y soient : si un même paragraphe a changé des deux côtés, celui du groupe reste, et le texte d'ici entre
  // dans les versions. Les pages, elles, ne se comptent que d'après un texte que l'on tient, ou qui vient d'arriver au groupe : qui ne fait
  // que lire ne touche ni au plan ni au journal.
  /** Pourquoi je ne peux pas écrire d'emblée dans ce texte : quelqu'un d'autre y est ('pen'), ou c'est la partie de quelqu'un d'autre ('part'). */
  function lockOf(id) {
    const h = crew && pens.holder(id);
    if (h && !h.me) return 'pen';
    const who = crew ? crew.who(id) : [];
    return who.length && !who.includes(crew.me) && !unlocked.has(id) ? 'part' : '';
  }
  const inCharge = id => { const who = crew.who(id); return `${crew.say(who)} ${who.length > 1 ? 's\'occupent' : 's\'occupe'}`; };
  /** On touche un texte où l'on ne peut pas écrire d'emblée. */
  function sayLock() {
    const h = pens.holder(cur.id);
    if (locked === 'pen' && h) toast(`${crew.name(h.place)} écrit ici en ce moment.`, '', { key: 'wr-pen' });
    else if (locked === 'part') toast(`${inCharge(cur.id)} de cette partie.`, '', { key: 'wr-pen', action: { label: 'Écrire ici', fn: () => act('enter') } });
  }
  /** On tape, ou l'on s'apprête à changer ce texte : la place se demande, une fois. La file (queue) peut attendre la réponse, jamais l'inverse. */
  function claim() {
    if (!crew || !cur) return Promise.resolve();
    clearTimeout(idleT);
    idleT = setTimeout(giveBack, PAUSE);
    if (claiming && claiming.id === cur.id) return claiming.run;
    if (grip === 'mine' && pens.mine(cur.id)) return Promise.resolve();
    if (grip === 'off' && (!host.online() || Date.now() - askedAt < 30000)) return Promise.resolve();
    askedAt = Date.now();
    if (grip !== 'off') grip = 'ask';
    const one = { id: cur.id, run: null };
    claiming = one;
    one.run = take(one.id).catch(e => { console.warn('Écrire : la place', e); if (cur && cur.id === one.id && grip === 'ask') grip = 'off'; }).finally(() => {
      if (claiming === one) claiming = null;
      // Un texte arrivé pendant la demande (heard s'est tu) se montre maintenant
      const kind = missed;
      missed = '';
      if (kind) texts.load(one.id).then(rec => { if (cur && cur.id === one.id) heard({ kind, rec }); });
    });
    return one.run;
  }
  async function take(id) {
    const here = () => !ac.signal.aborted && !!view && !!cur && cur.id === id;
    const got = host.online() ? await pens.take(id) : 'offline';           // sans réseau, on n'attend pas de réponse : ce qui se tape s'enregistre ici tout de suite
    if (!here()) { if (got === 'mine') quit(id); return; }
    if (got === 'offline') { grip = 'off'; return; }
    if (got !== 'mine') { await yieldTo(id, got); return; }
    // La place est à moi. Le texte est d'abord celui que le groupe a en ce moment, ses pages celles du plan de ce moment : ce que je tape part de là
    await jot(id);
    const r = await texts.refresh(id);
    if (here() && r && r.kind === 'blocked') { grip = ''; setLocked('old'); banner(); quit(id); return; }
    if (here() && r && r.rec && r.kind !== 'none') await follow(r.rec);
    await host.fresh();
    const rec = here() ? await texts.load(id) : null;
    if (rec && here() && JSON.stringify(P.cleanDoc(rec.doc)) !== JSON.stringify(ground)) await follow(rec);       // arrivé pendant qu'on lisait le plan
    if (rec) { await ensureBase(rec); await texts.snapshot(id, 'open'); }                   // laissé par quelqu'un d'autre, il entre d'abord dans les versions, à son nom
    if (!here()) { quit(id); return; }
    if (rec && r && chapterOf(id)) agree(chapterOf(id), rec, measureOf(rec));               // la mesure de la fiche : l'écran a déjà mes premiers mots
    grip = 'mine';
    meetPlan();
    banner();
    recheck(true);
  }
  /** Quelqu'un d'autre a pris la place juste avant : son texte revient à l'écran, et ce que je venais de taper se garde. */
  async function yieldTo(id, who) {
    clearTimeout(saveT); clearTimeout(trackT); clearTimeout(idleT);
    const mine = P.cleanDoc(docJSON());
    const w = P.count(mine).words;
    const n = dirty ? w - P.count(ground || P.emptyDoc()).words : 0;
    dirty = false; pending = false; span = null; grip = '';
    try { localStorage.removeItem(rescueKey(id)); } catch { /* stockage bloqué */ }
    setLocked('pen');
    if (ground) morph(ground);
    await jot(id);
    // Les mots mis de côté d'abord : le texte de l'autre personne n'arrivera peut-être que dans un moment, et cette page peut se fermer avant
    if (n >= 3) await texts.keep(id, mine, w, 'Écrit en même temps', 'other', ground || P.emptyDoc());
    const r = await texts.refresh(id);
    const rec = await texts.load(id);
    if (rec && rec.dirty) waiting.add(id);
    if (ac.signal.aborted || !cur || cur.id !== id) return;
    if (r && r.rec && r.kind !== 'none') await follow(r.rec);
    banner(); paint();
    toast(`${crew.name(who) || 'Quelqu\'un'} vient de commencer à écrire ici.${n >= 3 ? ' Vos mots sont gardés dans les versions.' : ''}`, 'warn', { key: 'wr-pen', duration: 8000 });
  }
  /** Un même passage a changé des deux côtés. Celui du groupe reste, le texte d'ici est entré en entier dans les versions : personne n'irait l'y chercher sans qu'on le dise. */
  function sayAside(id) {
    const open = !!cur && cur.id === id && place === 'text';
    toast(`Un passage${open ? '' : ` de « ${short(titleOf(id))} »`} a aussi été changé par quelqu'un d'autre. Le sien reste, le vôtre est gardé dans les versions.`, 'warn',
      { key: 'wr-clash', hold: true, duration: 15000, ...(up && shown ? { action: { label: 'Les voir', fn: () => showHistory(id) } } : {}) });
  }
  const putAside = async (id, doc) => { await texts.keep(id, doc, P.count(doc).words, 'Écrit en même temps'); sayAside(id); };
  if (crew) texts.onClash(sayAside);
  /** Le texte du groupe arrive à l'écran ; ce qu'on vient de taper s'y fond ; le curseur et la page restent où ils en sont. */
  async function follow(rec) {
    for (let i = 0; i < 20 && view && (view.composing || (noteView() && noteView().composing)); i++) await new Promise(done => setTimeout(done, 100));
    if (!view || !cur || cur.id !== rec.ch) return;
    const now = P.cleanDoc(docJSON());
    const from = ground;
    let doc = P.cleanDoc(rec.doc);
    ground = doc;
    let clash = 0;
    if (dirty && from && JSON.stringify(now) !== JSON.stringify(from)) {
      const mix = weave(from.content, now.content, doc.content);
      clash = mix.clash;
      doc = P.cleanDoc({ ...doc, content: mix.blocks });
    }
    morph(doc);
    if (clash) await putAside(rec.ch, now);
  }
  /** Ce que j'ai écrit ici entre au journal avant que ce texte ne se fonde avec celui du groupe : ensuite, on ne saurait plus qui a écrit quoi. */
  const jot = id => inLedger(async () => {
    const rec = await texts.load(id);
    if (!behind(rec)) return;
    await creditSince(rec, measureOf(rec));
    await texts.patch(id, { tr: rec.at });
  });
  /**
   * Les pages de ce texte au plan, tant que la place est à moi : le plan du groupe d'abord, puis elles, puis on attend qu'elles y soient. Compter
   * d'après un plan qui n'a pas répondu ajouterait nos pages à celles de la personne d'avant. Faux : le groupe tarde trop, ce sera pour plus tard.
   */
  async function carryPages(id) {
    const end = Date.now() + 45000;
    for (let first = true; !ac.signal.aborted && host.online() && Date.now() < end; first = false) {
      if (!first) await new Promise(done => setTimeout(done, 1200));
      if (await host.fresh() !== true) continue;
      const rec = await texts.load(id);
      if (ac.signal.aborted || !rec || !tracked(id)) return true;
      applyPlan({ id }, measureOf(rec), true);
      if (await host.settled()) return true;
    }
    return false;
  }
  /** Un texte écrit ici sans réseau, ou pendant que quelqu'un d'autre y était, part vers le groupe ; ses pages suivent une fois qu'il est arrivé. */
  const deliver = id => (parting = parting.then(() => deliverOne(id)).catch(e => { console.warn('Écrire : envoi au groupe', e); return 'failed'; }));
  async function deliverOne(id) {
    const rec = await texts.load(id);
    if (!rec || !(rec.dirty || rec.owe)) { waiting.delete(id); return 'clean'; }
    await jot(id);
    // La place, le temps que le texte puis ses pages arrivent : deux personnes de retour au même instant passent l'une après l'autre, et la seconde compte d'après la première
    await pens.ready();
    if (!pens.mine(id)) {
      const got = pens.holder(id) ? 'held' : await pens.take(id);
      if (got === 'offline') return got;
      if (got !== 'mine') { waiting.add(id); return 'held'; }
    }
    let said = 'failed';
    try {
      // owe : ses pages ne sont pas encore au plan. On s'en souvient, même l'onglet fermé entre les deux : au retour, le texte se remesure
      if (!rec.owe && tracked(id)) await texts.patch(id, { owe: true });
      if (rec.dirty) said = await texts.push(id);
      else { const r = await texts.refresh(id, 6000); said = r && r.kind !== 'blocked' ? 'saved' : 'failed'; }
      if (said === 'held') waiting.add(id); else if (said === 'saved') waiting.delete(id);
      const now = await texts.load(id);
      if (said !== 'saved' || !now || ac.signal.aborted) return said;
      if (cur && cur.id === id && !claiming) { await follow(now); banner(); paint(); }
      return said;
    } finally {
      if (said === 'saved') await letGo(id); else if (!(cur && cur.id === id && (grip || claiming))) await pens.drop(id);
    }
  }
  /** Ce qui attend dans ce navigateur part pour le groupe, que l'éditeur soit à l'écran ou non. Vrai s'il ne reste rien. Seul, voir sendMine. */
  async function sendLeft() {
    if (!crew) return sendMine();
    if (ac.signal.aborted || !host.online()) return false;
    if (!started) { await texts.open(); pens.start(); }
    await catchUp();
    await parting;
    return ![...(await texts.all()).values()].some(r => r.dirty);
  }
  /** Seul : ce qu'un onglet fermé juste après la frappe n'a pas compté l'est, puis ces textes partent pour le compte. */
  async function sendMine() {
    if (!started) await texts.open();
    // Dans l'ordre où l'on ouvre un texte : le filet, ce que le compte en sait (un autre appareil y a peut-être écrit depuis), le suivi, l'envoi
    for (const ch of host.chapters().filter(c => owes(c.id))) await queue(() => alone([ch.id], async () => {
      await takeRescue(ch);
      const r = host.online() ? await texts.refresh(ch.id) : null;
      if (ac.signal.aborted) return;
      if (r) noteRemote(r.kind, true, ch.title);
      await makeUp(ch);
      if (r && r.kind !== 'blocked') pushNow(ch.id);                         // sans réponse du compte, il partira en ouvrant l'éditeur
    }));
    return true;
  }
  /** Rendre la place, une fois le texte et ses pages arrivés. Sinon elle se libérera d'elle-même, six minutes après mon dernier signe. */
  async function letGo(id) {
    const said = await texts.push(id);
    const gone = /^(saved|clean|none)$/.test(said);
    // Les pages avant la place : qui la prend ensuite compte d'après elles
    const there = gone && pens.mine(id) && tracked(id) ? await carryPages(id) : await host.settled();
    if (gone && there) await texts.patch(id, r => (r && r.owe ? { owe: null } : null)); else if (gone && tracked(id)) waiting.add(id);
    if (cur && cur.id === id && (grip || claiming)) return;  // on y écrit de nouveau
    const rec = await texts.load(id);
    if (gone) await pens.drop(id, { rev: rec ? rec.have || 0 : 0, w: rec ? rec.w : 0 });
  }
  /** Ce qui se termine en arrière-plan : la déconnexion l'attend un moment (sent). */
  const underway = run => { const p = run.catch(e => console.warn('Écrire : la place', e)).finally(() => sending.delete(p)); sending.add(p); return p; };
  /** Un texte qui n'est plus à l'écran. */
  const quit = id => underway(letGo(id));
  /** Deux minutes sans taper, ou l'on va voir ailleurs. Rien ne l'attend depuis la file. */
  function giveBack() {
    clearTimeout(idleT);
    if (!crew || !cur || !grip) return;
    const { id } = cur;
    const at = typedAt;
    underway((async () => {
      if (claiming && claiming.id === id) await claiming.run;
      await flush();
      if (cur && cur.id === id) { if (typedAt !== at || grip !== 'mine') return; grip = ''; }
      await letGo(id);
    })());
  }
  /** Avant un geste qui change tout le texte (version remise, import, ordre du plan) : la place d'abord. Faux si quelqu'un d'autre l'a : c'est dit. */
  async function hold() {
    if (!crew) return true;
    if (!cur) return false;
    if (locked) { sayLock(); return false; }
    await claim();
    return writing();
  }
  /** Le texte ouvert vient de changer dans le groupe. */
  async function heard({ kind, rec }) {
    if (kind === 'blocked') { if (cur) { flush(); grip = ''; setLocked('old'); banner(); } return; }
    if (!cur || (rec && rec.ch !== cur.id)) return;
    if (claiming) { missed = kind; return; }                           // la place d'abord (claim)
    if (kind === 'gone') { if (!dirty && !grip) { showText(cur, P.skeleton(subsOf(cur)), null); banner(); paint(); } return; }
    if (!rec) return;
    await follow(rec);
    if (!cur || cur.id !== rec.ch) return;
    if (!dirty) { setSaved('Enregistré'); $('wrSavedAt').textContent = ` ${dayText(rec.at)}`; }
    queue(seeWiped);
    banner(); paint();
    recheck(true);
  }
  /** Quelqu'un vient de se mettre à écrire quelque part, ou de s'arrêter. */
  function crewMoved() {
    if (!crew || ac.signal.aborted) return;
    if (up && cur && ['', 'pen', 'part'].includes(locked)) {
      const { id } = cur;
      const h = pens.holder(id);
      if (h && !claiming && (grip === 'mine' || (grip === 'off' && host.online()))) {
        // La place m'a échappé : longtemps sans réseau, ou ce compte écrit maintenant sur un autre appareil. Ce que j'ai écrit ici attend son tour
        const told = grip === 'mine' && h.me;
        flush().then(() => { grip = ''; clearTimeout(idleT); return deliver(id); }).then(crewMoved);
        if (told) toast('Vous écrivez maintenant sur un autre appareil.', '', { key: 'wr-pen' });
        return;
      }
      const why = grip || claiming ? '' : lockOf(id);
      if (why !== locked) { setLocked(why); if (!why) queue(seeWiped); }          // la place est libre et la page vide : ce que j'y tapais tout à l'heure se remet d'un geste
      if (place === 'text') { banner(); countLine(); }
    }
    for (const id of [...waiting]) if (!pens.holder(id)) deliver(id);
    if (up && place === 'lib' && shown) libSoon(true);
  }
  /**
   * La page des textes se met à jour : dès que le registre bouge (moved), puis chaque minute tant que quelqu'un écrit, puisque le registre ne
   * redit pas chacun de ses envois. Rien n'est redessiné quand rien n'est arrivé.
   */
  function libSoon(moved = false, ms = 1200) {
    clearTimeout(libT);
    libT = setTimeout(async () => {
      if (!shown || place !== 'lib') return;
      const news = moved || !document.hidden ? await gather() : 0;
      if (!shown || place !== 'lib') return;
      if (moved || news) showLibrary(true);
      if (host.chapters().some(ch => pens.holder(ch.id))) libSoon(false, LOOK);
    }, ms);
  }
  /** Ce que les autres ont écrit depuis, dans les textes qui ne sont pas ouverts : avant de les montrer, de les exporter ou de les mesurer tous. Renvoie combien ont changé. */
  async function gather() {
    let n = 0;
    if (!crew || !host.online()) return n;
    for (const id of await texts.behind()) if (!(cur && cur.id === id)) { const r = await texts.refresh(id); if (r && r.kind !== 'none') n++; }
    return n;
  }
  /** fn a ces textes pour elle seule, dans ce navigateur et dans le groupe, tels que le groupe les a. Sinon elle n'est pas appelée : 'tab' (quelqu'un y est) ou 'net'. */
  const holding = (ids, fn) => (!crew ? alone(ids, fn) : alone(ids, async () => {
    const got = [];
    try {
      for (const id of ids) {
        const said = await pens.take(id);
        if (said !== 'mine') return said === 'offline' ? 'net' : 'tab';
        got.push(id);
        await jot(id);
        const r = await texts.refresh(id);
        if (!r || r.kind === 'blocked') return 'net';
      }
      if (await host.fresh() !== true) return 'net';
      return await fn();
    } finally { for (const id of got) quit(id); }
  }));
  /** Quelqu'un d'autre écrit là en ce moment. */
  const begins = ch => { const h = crew && pens.holder(ch.id); return !!h && !h.me; };
  /** Sur la page des textes : qui est à celui-ci. */
  function whoLine(ch) {
    if (!crew) return '';
    const h = pens.holder(ch.id);
    if (h && !h.me) return `<span class="lib-w on">${esc(crew.name(h.place))} écrit en ce moment</span>`;
    const who = crew.who(ch.id);
    return `<span class="lib-w">${who.length ? esc(crew.say(who)) : 'À prendre'}</span>`;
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
      st.freed = prev.freed.then(() => navigator.locks.request(`jdb-text-${space}-${id}`, { ifAvailable: true }, held => {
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
    if (view) view.setProps({ editable: () => !locked && !looking() });
    for (const id of ['wrHist', 'wrTools']) if ($(id)) { $(id).classList.toggle('off', !!locked); $(id).inert = !!locked; }
    $('wrSave').disabled = !!locked;
    bar.refresh();
  }

  function showText(ch, json, rec) {
    openJson = json;
    for (const s of swaps) s.live = false;
    lastM = null; dirty = false; edited = false; pending = false; drift = []; span = null; brought = 0; typed = typedHere(rec); kept = null; names = new Map(); lastSnap = Date.now(); wiped = null;
    $('wrChapT').textContent = ch.title;
    $('wrTitle').textContent = ch.title;
    applyLayout();
    setDoc(json);
    ground = crew ? P.cleanDoc(json) : null;
    // Où l'on en était ; sinon (texte importé, écrit sur un autre appareil), là où il s'arrête. Le texte de quelqu'un d'autre se lit depuis le début
    putCursor(places[ch.id] > 0 ? places[ch.id] : crew && rec && rec.by && rec.by !== pens.me ? 0 : Infinity);
    measureNow();
    seenPages = lastM.pages;
    afresh(json, lastM.words, !!rec);                    // l'ouverture en garde une version ; un chapitre neuf n'en a aucune
    setSaved(rec ? (vault() === 'account' ? 'Enregistré' : 'Enregistré sur cet appareil') : '');
    $('wrSavedAt').textContent = rec ? ` ${dayText(rec.at)}` : '';
    if (findOpen) applyFind();
    heedReader();
  }

  /** Le dernier texte ouvert sur cet appareil. */
  function lastOpen() { try { return localStorage.getItem(lastKey); } catch { return null; } }

  async function openChapter(id, again = false) {
    const ch = chapterOf(id) || host.chapters()[0];
    if (!ch) return;
    const turn = ++asked;
    await flush();
    let rec = await texts.load(ch.id);
    for (let i = 0; (dirty || pending) && i < 4; i++) await flush();        // une frappe pendant le chargement : elle appartient au chapitre qu'on quitte
    if (dirty && cur && cur.id !== ch.id && !confirm(`Ce texte n'a pas pu être enregistré sur cet appareil.\n\nLe quitter quand même ? Ce que vous venez d'y écrire serait perdu.`)) return;
    if (turn !== asked) return;
    // À partir d'ici, plus rien n'attend : le chapitre affiché et le chapitre enregistré changent ensemble
    texts.stopWatch();
    if (crew && (!cur || cur.id !== ch.id)) {              // la place qu'on y tenait se rend
      if (cur && (grip || claiming)) quit(cur.id);
      grip = '';
      claiming = null;
      clearTimeout(idleT);
    }
    cur = ch;
    go('text');
    flow = true;                                      // un texte s'ouvre prêt à écrire ; ses pages A4 se regardent à la demande
    try { localStorage.setItem(lastKey, ch.id); } catch { /* ignoré */ }
    setLocked('check');
    showText(ch, rec && rec.doc ? rec.doc : P.skeleton(subsOf(ch)), rec);
    banner(); paint(); arrive();
    const mine = await queue(() => lockChapter(ch.id, again));
    if (!cur || cur.id !== ch.id) return;            // on a déjà changé de chapitre
    if (!mine) { setLocked('tab'); banner(); return; }
    // Ce texte a pu changer depuis qu'on l'a lu : des frappes laissées par un onglet fermé, un passage que le plan y a fait entrer ou en a sorti
    const now = await takeRescue(ch) || await texts.load(ch.id);
    if (!cur || cur.id !== ch.id) return;
    if (now && (!rec || now.at !== rec.at)) { rec = now; showText(ch, rec.doc, rec); arrive(); }
    // Avant de laisser écrire : le compte a peut-être une version plus récente, écrite sur un autre appareil
    if (vault() === 'account' && host.online()) {
      setSaved(crew ? 'Lecture de la dernière version…' : 'Vérification du compte…');
      if (crew) { await pens.ready(); await jot(ch.id); }
      const r = await texts.refresh(ch.id);
      if (!cur || cur.id !== ch.id) return;
      if (r && r.kind === 'blocked') { setLocked('old'); banner(); setSaved(''); return; }
      if (r && r.kind === 'gone') { rec = null; showText(ch, P.skeleton(subsOf(ch)), null); }
      else if (r && r.kind !== 'none') { rec = r.rec; showText(ch, rec.doc, rec); arrive(); if (!crew) noteRemote(r.kind, true); }
      else setSaved(rec ? 'Enregistré' : '');
    }
    // Le plan a changé et ce chapitre est concerné : le texte s'ouvre déjà tel que le plan le veut, sans faire attendre longtemps
    if (moves().some(m => m.from === ch.id || goal(m.id) === ch.id)) {
      await Promise.race([followPlan(), new Promise(r => setTimeout(r, 4000))]);
      if (!cur || cur.id !== ch.id || !chapterOf(ch.id)) return;
      rec = await texts.load(ch.id);
      if (!cur || cur.id !== ch.id) return;
    }
    setLocked(crew && !grip ? lockOf(ch.id) : '');
    ready();
    if (!crew) agree(ch, rec);
    else if (rec && (rec.dirty || rec.owe)) deliver(ch.id);  // écrit ici sans réseau, et pas encore parti ; ou ses pages pas encore au plan
    if (rec && !crew) {
      await queue(async () => { await makeUp(ch); await ensureBase(await texts.load(ch.id)); });
      if (!cur || cur.id !== ch.id) return;
      queue(() => texts.snapshot(ch.id, 'open'));
      // Quelque chose n'était pas parti (onglet fermé d'un coup, réseau coupé) : le suivi et l'envoi reprennent là
      // De même, un texte tapé ici aujourd'hui qu'on n'avait pas encore décidé de compter
      if (rec.tr !== rec.at || (tracking() && undecided(ch.id) && filled(rec) && typed)) { pending = true; queue(track); }
    }
    if (vault() === 'account') texts.watch(ch.id, onRemote);
    meetPlan();
    if (rec) await seeWiped();
    if (!cur || cur.id !== ch.id) return;
    banner(); paint();
    if (asking() && !dirty) slideTo(0);               // la question d'abord : la ligne où l'on s'était arrêté la laisserait hors de l'écran
    syncAll();
    recheck(true);
    followSoon();
  }

  /**
   * Au premier affichage : ce qu'un onglet fermé d'un coup avait laissé hors du journal dans les autres chapitres que
   * celui qu'on rouvre. Un chapitre ouvert dans un autre onglet est laissé à celui-ci, qui s'en charge.
   */
  async function catchUp() {
    if (crew) {
      if (grip === 'off' && !shown) grip = '';
      for (const rec of (await texts.all()).values()) if ((rec.dirty || rec.owe) && !(cur && cur.id === rec.ch && (grip || claiming))) deliver(rec.ch);
      return;
    }
    for (const ch of host.chapters()) if (owes(ch.id) && !(cur && cur.id === ch.id)) await alone([ch.id], () => makeUp(ch));
    for (const rec of (await texts.all()).values()) if (chapterOf(rec.ch) && !(cur && cur.id === rec.ch) && behind(rec)) await alone([rec.ch], () => tally(rec));
  }
  /**
   * L'onglet s'est fermé juste après la frappe : on fait pour ce texte ce que le suivi aurait fait quelques secondes plus tard (track). Le premier
   * texte d'un chapitre se met à compter, et ses pages vont au jour où elles ont été écrites, même si l'on ne revient que le lendemain.
   */
  async function makeUp(ch) {
    const rec = await takeRescue(ch) || await texts.load(ch.id);
    const left = owes(ch.id);
    if (rec && rec.doc && rec.base && (left || rec.tr !== rec.at)) {
      const { d, was, ...done } = left || {};
      const { a, r, c } = rec.base;
      if (d === rec.base.d && String(was) === String([a, r, c])) { rec.base = { ...rec.base, ...done }; await setBase(rec, rec.base); }
      const m = measureOf(rec);
      const news = m.empty ? '' : begin(ch, rec);
      if (owned(ch)) await tally(rec, m);
      if (news) tellCounted(ch, news, rec, m);
    }
    counted(ch.id);
  }
  const behind = rec => !!rec && (!crew || rec.dirty) && rec.tr !== rec.at && !!rec.base && !!rec.doc && tracked(rec.ch);
  async function tally(rec, m = measureOf(rec)) {
    await creditSince(rec, m);
    await uncut(rec);
    applyPlan({ id: rec.ch }, m);
    await texts.patch(rec.ch, { tr: rec.at });
  }
  /** fn a ces textes pour elle seule : aucun n'est ouvert dans un autre onglet. Sinon elle n'est pas appelée, et la réponse est 'tab'. */
  const alone = (ids, fn) => {
    if (!ids.length || typeof navigator === 'undefined' || !navigator.locks || !navigator.locks.request) return fn();
    return navigator.locks.request(`jdb-text-${space}-${ids[0]}`, { ifAvailable: true }, mine => (mine ? alone(ids.slice(1), fn) : 'tab'));
  };

  /* ---------- le texte suit le plan ---------- */
  // Une partie a changé de place au plan (moves) : son passage la rejoint, un à la fois (moveOne). Le texte où il arrive est
  // enregistré et envoyé avant celui qu'il quitte, et la partie ne sort de la liste d'attente qu'après : une page fermée au
  // milieu reprend là où elle en était, et refaire un déplacement déjà fait ne change rien (passages.js).
  // Tout attend le réseau : sans lui, le plan et les textes d'ici peuvent dater, et un autre appareil s'en être déjà chargé.
  /** Le texte où le plan range ce passage, ou celui de la partie avec qui il a fusionné (into) ; pour une partie retirée du plan, celui où elle a le sien (to), s'il y en a un. */
  const goal = id => {
    const m = moves().find(x => x.id === id) || {};
    const at = Plan.find(host.chapters(), m.into || id);
    return at ? at.ch.id : m.to || '';
  };
  const holds = (rec, x, id) => !!rec && Passages.idsIn(rec.doc, x).includes(id);
  const short = t => (t.length > 40 ? `${t.slice(0, 39)}…` : t);
  let late = new Map();       // partie → ce qui retient son passage dans un autre texte (le bandeau le dit)
  let followT = 0;
  let following = null;       // les passages sont en train de rejoindre leur place
  let tried = { k: '', until: 0 };       // cette liste-là n'a pas pu avancer : inutile d'y revenir avant ce moment
  const listKey = () => JSON.stringify(moves().map(m => [m.id, m.from, goal(m.id)]));
  let shape = '';             // le plan tel qu'on l'a vu : s'il a changé, un autre appareil range peut-être un passage ailleurs (strays)

  /** Bientôt, l'écran d'abord. now : sans attendre, la situation a changé (le réseau revient, une question a sa réponse). */
  function followSoon(now = false) {
    const seen = JSON.stringify(host.chapters().map(c => [c.id, ...c.subsections.map(s => s.id)]));
    if (seen !== shape) { shape = seen; if (!crew) { astray = true; now = true; } }
    if (!now && !moves().length && !astray) return;
    if (now) tried.k = '';
    clearTimeout(followT);
    followT = setTimeout(() => { if (shown) followPlan(); }, Math.max(!crew || grip === 'mine' ? 300 : 5000 + crew.rank() * 12000, tried.k === listKey() ? tried.until - Date.now() : 0));       // à plusieurs, un seul appareil s'en charge : celui qui écrit, sinon chacun son tour
  }
  /** Tous les passages en attente rejoignent leur place, autant que possible. À ne jamais attendre depuis la file (queue). */
  function followPlan() {
    if (following) return following;
    clearTimeout(followT);
    const k = listKey();
    following = followAll().catch(e => { console.warn('Écrire : le texte suit le plan', e); return 30000; }).then(ms => {
      following = null;
      tried = { k, until: Date.now() + ms };
      if (shown) followSoon();
    });
    return following;
  }
  /** Renvoie dans combien de temps recommencer, s'il en reste. */
  async function followAll() {
    if (astray && !strays(await texts.all()).length) astray = false;
    if (!moves().length && !astray) return 0;
    if (faraway()) return 600000;         // les textes sont sur un autre appareil : c'est lui qui s'en charge
    if (host.planOpen()) return 2000;
    const can = host.online() ? await host.fresh() : false;
    if (can === 'busy') return 3000;
    if (!can) { await explain(new Map()); return host.online() ? 8000 : 30000; }        // le réseau revient à peine : le compte répondra bientôt
    // Chaque texte concerné est d'abord celui du compte, une fois par passage dans la liste
    const met = new Map();
    const reach = async ids => {
      const asked = ids.filter(x => !met.has(x));
      const no = await reread(asked);
      for (const x of asked) met.set(x, !no.includes(x));
      return ids.every(x => met.get(x));
    };
    const stuck = astray && !(await mend(reach));                 // un texte du compte n'a pas répondu
    const why = new Map();
    const seen = new Set();
    const run = { came: [], kept: new Set() };                    // ce qui a rejoint sa place, et les textes dont la version d'avant est déjà gardée
    for (let n = 0; n < 500 && !ac.signal.aborted; n++) {
      const m = moves().find(x => !seen.has(`${x.id} ${x.from} ${goal(x.id)}`) && !Passages.waits(host.chapters(), moves(), x));
      if (!m) break;
      const to = goal(m.id);
      const said = await reach([...new Set([to, m.from])].filter(Boolean)) ? await queue(() => moveOne(m, to, run)) : 'net';
      if (said === 'again') continue;
      seen.add(`${m.id} ${m.from} ${to}`);
      why.set(m.id, said === undefined ? 'fail' : said);           // undefined : une erreur, que la file a notée
    }
    if (ac.signal.aborted) return 0;
    if (seen.size) host.settled();
    if (run.came.length && shown) sayMoved(run.came);
    await explain(why);
    if (seen.size && place === 'lib') showLibrary(true);
    if ((astray || postponed) && !stuck) astray = strays(await texts.all()).length > 0;
    const stops = [...why.values()];
    return stops.includes('soon') ? 2000 : astray && !stuck ? 300 : stops.includes('tab') || stops.includes('net') ? 10000 : moves().length || astray ? 30000 : 0;
  }
  /** Ces textes redeviennent ceux du compte, s'il en a de plus récents. Renvoie ceux dont on n'a pas de réponse. */
  async function reread(ids) {
    if (vault() !== 'account') return [];
    const no = await Promise.all(ids.map(async x => {
      if (crew) await jot(x);
      const r = host.online() ? await texts.refresh(x, 8000) : null;
      if (r && r.kind !== 'none' && cur && cur.id === x) onRemote(r);
      return r && r.kind !== 'blocked' ? '' : x;
    }));
    return no.filter(Boolean);
  }
  function sayMoved(came) {
    const far = came.filter(x => x.where || x.into);
    if (!far.length) { if (came.some(x => x.seen)) toast(crew ? 'Nos passages suivent l\'ordre de notre plan.' : 'Vos passages suivent l\'ordre de votre plan.', '', { key: 'wr-moved' }); return; }
    const [x] = far;
    toast(far.length > 1 ? `${far.length} passages ont rejoint leur place, comme dans ${our} plan.`
      : x.into ? `« ${short(x.title)} » suit maintenant « ${short(x.into)} », dans un seul texte.`
      : x.where === x.title ? `« ${short(x.title)} » a maintenant son propre texte, comme dans ${our} plan.`
        : `« ${short(x.title)} » est maintenant dans « ${short(x.where)} », comme dans ${our} plan.`, '', { key: 'wr-moved', duration: 7000 });
  }

  /** Un passage rejoint le texte to, s'il le peut. Dans la file : rien d'autre n'écrit pendant ce temps. Renvoie '' quand c'est fait, sinon ce qui l'a retenu. */
  async function moveOne(m, to, run) {
    const ids = [...new Set([to, m.from])].filter(Boolean);
    const open = cur && ids.includes(cur.id) ? cur.id : '';
    const still = () => goal(m.id) === to && moves().some(x => x.id === m.id && x.from === m.from && x.into === m.into);
    if (!still() || ac.signal.aborted) return 'again';
    if (host.planOpen()) return 'soon';
    if (!to) { conf().moves = moves().filter(x => x.id !== m.id); host.saveConf(); return ''; }        // retirée du plan : son passage reste où il est
    const lent = !!crew && !!open && !grip;                        // la place, le temps de ce geste seulement
    if (open) {
      if (lock.id !== open) return 'again';                        // il est en train de s'ouvrir
      if (!lock.ok || (locked && !['check', 'part'].includes(locked))) return 'tab';
      if (view.composing || Date.now() - typedAt < 1500) return 'soon';
      if (crew) { await claim(); if (grip !== 'mine') return 'tab'; }
      await saveLocal();
      await track();
      if (dirty) return 'soon';
    }
    const said = await holding(ids.filter(x => x !== open), () => (still() ? carry(m, to, ids, open, still, run) : 'again'));
    if (lent) giveBack();
    return said;
  }
  /** La suite de moveOne, quand ces textes sont à nous seuls. */
  async function carry(m, to, ids, open, still, run) {
    const { id, from } = m;
    const far = !!from && from !== to;                             // il change de texte
    const eye = open ? view.state.doc : null;
    const recs = new Map();
    for (const x of ids) {
      if (x !== open) await takeRescue({ id: x, title: titleOf(x) || undefined });
      const rec = await texts.load(x);
      if (rec && rec.title && !chapterOf(x)) called.set(x, rec.title);
      if (x !== open && behind(rec)) await tally(rec);             // ce qui y a été écrit entre au journal avant de changer de place
      recs.set(x, behind(rec) ? await texts.load(x) : rec);
    }
    const rec = x => recs.get(x) || null;
    // Le plan compte des pages dans un texte qui n'est pas ici : il est encore sur un autre appareil
    if (!m.as && !m.to && ids.some(x => tracked(x) && !filled(rec(x)) && !(rec(x) && rec(x).out) && textPages({ id: x }) >= 0.05)) return 'away';
    // Fusionné, il apporte des pages : son texte doit être là, à moins qu'il n'ait déjà fini l'autre (une page fermée au milieu)
    const [seen, ...left] = ((rec(to) || {}).mv || {})[id] || [];
    const been = !!m.into && far && seen > 0 && !left.includes(to);
    if (m.into && far && !been && tracked(from) && (m.p || 0) >= 0.05 && !filled(rec(from))) return 'away';
    for (const x of ids) if (undecided(x) && filled(rec(x))) agree({ id: x }, rec(x), measureOf(rec(x)));
    if (far && tracked(from) && undecided(to) && filled(rec(to))) return 'ask';       // compter ou non le texte où il va : la question d'abord
    const docOf = x => (rec(x) ? rec(x).doc : null);
    let r = Passages.settle(host.chapters(), moves(), m, docOf);
    const back = !m.into && !r.said && lost.get(id);
    if (back) {
      const t = Passages.regain(host.chapters(), m, back, docOf, [...(await texts.all()).values()].map(x => x.doc), new Map([...lost].filter(([x]) => x !== id).map(([x, v]) => [v.name, goal(x)])));
      if (t) r = { texts: [t], found: true };
    }
    const list = [];
    for (const { id: ch, doc } of r.texts) {
      if (!(await texts.fits(doc))) return 'big';
      const n = P.count(doc);
      list.push({ ch, was: rec(ch), doc, w: n.words, c: n.chars, title: titleOf(ch), base: shifted(rec(ch), doc, ch) });
    }
    for (const x of list) if (!run.kept.has(x.ch)) { await texts.snapshot(x.ch, 'plan'); run.kept.add(x.ch); }       // le texte d'avant se retrouve dans les versions
    if (!still() || (open && (dirty || view.composing || !view.state.doc.eq(eye)))) return 'again';
    // Le plan d'abord, avec ce passage encore en attente : si la page se ferme au milieu, les comptes restent justes
    Plan.beforeMove(host.chapters(), conf(), m, r.found && !filled(rec(to)));
    if (list.length) {
      host.settled();
      const mv = (lastMoves(rec(from) && rec(from).mv, rec(to) && rec(to).mv)[m.as || id] || []).slice(1);
      const mine = list.find(x => x.ch === open);
      if (mine) morph(mine.doc);
      const ok = await texts.together(list, (far && r.found) || back ? { ids: [m.as || id, ...(r.along || [])], froms: [...new Set([from, ...mv])].filter(x => x && x !== to).slice(0, 8) } : null)
        .catch(e => { console.warn('Écrire : passage', e); return null; });
      if (!ok) {                                                   // un texte vient de changer, ou l'appareil refuse d'enregistrer : rien n'a bougé
        const saved = mine && await texts.load(open);
        if (saved) onRemote({ kind: 'remote', rec: saved }); else if (mine) showText(cur, P.skeleton(subsOf(cur)), null);
        return ok === null ? 'fail' : 'soon';
      }
      if (mine && crew) ground = P.cleanDoc(mine.doc);
      // Le chapitre d'où il vient a quitté le plan, et ses versions avec lui : son texte entier entre dans celles d'ici
      if (far && !chapterOf(from) && filled(rec(from))) {
        await texts.keep(to, rec(from).doc, rec(from).w, titleOf(from), 'plan');
        const [a, b] = [typedMap()[from] || 0, typedMap()[to] || 0];
        if (a > b) keepTyped(to, a);                               // là où l'on écrivait, c'est ici maintenant
      }
      if (r.spare) {
        await texts.keep(to, r.spare, P.count(r.spare).words, 'Autre appareil');
        toast(`« ${short(titleOf(id))} » a été modifié sur deux appareils. Le texte le plus long est gardé, l'autre est dans l'historique de « ${short(titleOf(to))} ».`, 'warn', { duration: 9000, hold: true });
      }
      for (const x of list) if (x.ch !== open) delete places[x.ch];
    }
    for (const x of ids) await pushNow(x);                         // celui qui reçoit, puis celui qui donne
    // Il est arrivé. Le plan l'a peut-être encore changé de place entre-temps : c'est d'ici, alors, qu'il repartira
    const after = x => (list.find(y => y.ch === x) || rec(x) || {}).doc;
    const all = new Map(ids.filter(after).map(x => [x, P.measure(after(x), layout(), { title: titleOf(x) })]));
    const next = m.into ? '' : goal(id);                           // fusionné, il ne fait plus qu'un avec l'autre : c'est elle qui le portera
    conf().moves = [...moves().filter(x => x.id !== id), ...(next && next !== to && from ? [{ id, from: to }] : [])];
    if (far && m.into) Plan.afterMove(host.chapters(), conf(), m, !r.found ? (been ? m.p || 0 : 0) : from === id ? pagesOf(rec(from).doc, from) : pagesOf({ type: 'doc', content: r.blocks }, to), to);
    else if (far) {
      const own = all.has(to) ? shares({ id: to }, all.get(to)) || new Map([[id, all.get(to).pages]]) : new Map();
      Plan.afterMove(host.chapters(), conf(), m, own.get(id) || 0, to);
      // Aucun titre ne le désignait dans le texte qu'il quitte : tout y reste, et ses pages aussi
      if (!r.found && !m.as && tracked(from) && filled(rec(from)) && !holds({ doc: after(to) }, to, id)) host.pages(to, new Map([[id, 0]]), 0, true);
    }
    for (const x of [...ids].reverse()) if (tracked(x) && all.has(x)) applyPlan({ id: x }, all.get(x), true);
    host.saveConf();
    lost.delete(id);
    if (list.length) recheck(true);                                // les citations de ce passage ont changé de place : leurs numéros, leurs « Ibid. »
    if (far && !r.found) astray = !crew;                           // un autre appareil l'a peut-être mis ailleurs entre-temps
    if (r.found && list.length && !m.as && !m.to) run.came.push(m.into ? { title: m.was || titleOf(id), into: r.said ? titleOf(m.into) : '' } : { title: titleOf(id), where: far ? titleOf(to) : '', seen: !!open && place === 'text' && !m.lead });
    if (open) {
      if (!list.length && !rec(open) && !dirty) showText(cur, P.skeleton(subsOf(cur)), null);         // rien d'écrit ici : seulement les titres du plan
      meetPlan();
      if (place === 'text') { banner(); paint(); }
    }
    return '';
  }
  /** Le repère du jour d'un texte que le plan vient de changer : ce qui y entre ou en sort n'est ni écrit ni coupé ; ce qu'on y a écrit aujourd'hui sans l'avoir encore compté reste à compter. */
  function shifted(was, doc, id) {
    const base = { ...baseFrom(doc, id), t: Date.now() };
    const b = was && was.base;
    return b && b.d === base.d && b.m === base.m && b.lk === base.lk && Number.isFinite(b.pg) ? { ...base, pg: r2(base.pg - (pagesOf(was.doc, id) - b.pg - b.a)), ...(b.got ? { got: b.got } : {}) } : base;
  }
  /** Le texte ouvert change sans que personne ait écrit : les comptes repartent de là. */
  function calmly(tr, json) {
    view.dispatch(tr.setMeta(QUIET, true));
    measureNow();
    seenPages = lastM.pages;
    drift = [];
    kept = null;
    afresh(json, lastM.words);
    if (place === 'text') drawPages();
  }
  /** Le texte ouvert devient celui-ci. Le curseur reste dans sa phrase, et l'écran où il en est. */
  function morph(json) {
    const { doc, selection } = view.state;
    const next = toNode(json);
    const least = Math.min(doc.childCount, next.childCount);
    let a = 0;
    while (a < least && doc.child(a).eq(next.child(a))) a++;
    let z = 0;
    while (z < least - a && doc.child(doc.childCount - 1 - z).eq(next.child(next.childCount - 1 - z))) z++;
    const at = (d, i) => { let n = 0; for (let k = 0; k < i; k++) n += d.child(k).nodeSize; return n; };
    const from = at(doc, a);
    const to = at(doc, doc.childCount - z);
    const nodes = [];
    for (let i = a; i < next.childCount - z; i++) nodes.push(next.child(i));
    const goes = pos => {                                          // où se retrouve ce qui était là
      if (pos <= from) return pos;
      if (pos >= to) return pos + next.content.size - doc.content.size;
      const i = doc.resolve(pos).index(0);
      const k = nodes.findIndex(n => n.eq(doc.child(i)));
      return k < 0 ? from : at(next, a + k) + pos - at(doc, i);
    };
    const tr = view.state.tr.replaceWith(from, to, nodes).setMeta('addToHistory', false);
    tr.setSelection(TextSelection.near(tr.doc.resolve(Math.min(goes(selection.head), tr.doc.content.size))));
    const box = shown && place === 'text' ? view.dom.getBoundingClientRect() : null;
    const top = box && box.top < frame().top ? view.posAtCoords({ left: box.left + box.width / 2, top: frame().top + 24 }) : null;        // la ligne du haut, si l'on a déjà fait défiler
    const y = top ? view.coordsAtPos(top.pos).top : 0;
    calmly(tr, json);
    if (top) slideBy(view.coordsAtPos(Math.min(goes(top.pos), view.state.doc.content.size)).top - y);
  }

  /** Ce qui attend encore, et pourquoi, pour le bandeau : seulement s'il y a bien un passage à faire venir. */
  async function explain(why) {
    const next = new Map();
    for (const m of moves()) {
      const src = m.from && !m.as && !m.to && goal(m.id) && goal(m.id) !== m.from ? await texts.load(m.from) : null;
      if (src && src.title && !chapterOf(m.from)) called.set(m.from, src.title);
      if (filled(src) && Passages.settle(host.chapters(), moves(), m, x => (x === m.from ? src.doc : null)).found) next.set(m.id, why.get(m.id) || 'net');
    }
    late = next;
    if (cur && place === 'text') banner();
  }
  /** Les passages que le plan range dans le texte ouvert, et qui n'y sont pas encore. */
  const coming = () => moves().filter(m => m.from !== cur.id && goal(m.id) === cur.id && late.has(m.id) && late.get(m.id) !== 'soon');
  function lateText(list) {
    const [m] = list;
    const why = late.get(m.id);
    const title = titleOf(m.id) || m.was || '';
    const from = titleOf(m.from) || (m.from === m.id ? title : '');
    const there = host.chapters().findIndex(c => c.id === m.from);
    const when = { net: 'dès que la connexion reviendra', tab: crew ? `quand personne n'écrira plus dans «&nbsp;${esc(from)}&nbsp;»` : `quand «&nbsp;${esc(from)}&nbsp;» ne sera plus ouvert dans un autre onglet` }[why] || 'un peu plus tard';
    if (list.length > 1) return `<p><strong>${list.length} passages de ${our} plan ne sont pas encore ici.</strong> Ils arriveront ${why === 'net' ? when : 'un peu plus tard'}.</p>`;
    return `<p><strong>${from && from !== title ? `«&nbsp;${esc(title)}&nbsp;» est encore dans «&nbsp;${esc(from)}&nbsp;».` : `Le texte de «&nbsp;${esc(title)}&nbsp;» n'est pas encore ici.`}</strong> Il arrivera ${when}.</p>
        ${there >= 0 && why !== 'tab' ? `<div class="wr-banner-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('open', ${there})">Ouvrir «&nbsp;${esc(short(from))}&nbsp;»</button></div>` : ''}`;
  }

  /** Une version enregistrée d'un texte, ou null. Ses titres sont reconnus même si elle date d'avant qu'il ait rencontré le plan : ceux des parties qu'il a, et de celles qui en sont parties. */
  async function versionOf(ch, id) {
    const doc = await texts.version(ch, id).catch(() => null);
    const { mv } = (doc && await texts.load(ch)) || {};
    const left = Object.keys(mv || {}).filter(x => mv[x].slice(1).includes(ch)).map(x => Plan.find(host.chapters(), x)).filter(Boolean).map(at => at.ss || at.ch);
    const here = Plan.partsIn(host.chapters(), moves(), ch);
    return doc && Passages.marked(doc, [...here, ...left.filter(p => !here.some(q => q.id === p.id))]);
  }
  /**
   * Une version d'avant du texte ouvert, dans le plan d'aujourd'hui : un passage que le plan a mis ailleurs depuis y reste, sans
   * copie ici ; un passage qu'il a amené ici depuis, ou qui doit encore en partir, est gardé.
   *   t  quand elle a été prise ; unsure : les textes que le compte n'a pas pu redonner
   * Renvoie { doc, away : les parties qui sont ailleurs }.
   */
  async function versionNow(ch, doc, t, unsure) {
    const { mv } = (await texts.load(ch)) || {};
    const now = docJSON();
    const home = id => Plan.homeOf(host.chapters(), moves(), id);
    const away = [];
    for (const id of Passages.idsIn(doc)) {
      const at = home(id);
      if (!at || at === ch) continue;
      const there = await texts.load(at);
      const said = at === id ? filled(there) : (Passages.apart(there && there.doc, id) || {}).said;
      if (said || (!there && unsure.includes(at))) { doc = Passages.apart(doc, id).rest; away.push(id); }
      else conf().moves = Plan.follow(moves(), [{ id, from: ch }]);          // il n'est plus que dans cette version : il rejoindra sa place
    }
    for (const id of Passages.idsIn(now)) {
      if (home(id) !== ch || Passages.idsIn(doc).includes(id)) continue;
      if (goal(id) !== ch) doc = { ...doc, content: [...doc.content, ...Passages.apart(now, id).all] };
      else if (movedAt(mv, id) > t) ({ doc } = Passages.regain(host.chapters(), { id }, { from: ch, doc: now }, x => (x === ch ? doc : null), [doc]) || { doc });
    }
    return { doc, away: away.filter(id => goal(id) !== ch) };
  }

  /* ---------- un passage en double, ou perdu, à cause d'un autre appareil ---------- */
  // Un téléphone resté hors ligne envoie son texte par-dessus le nôtre sans savoir qu'un passage en était parti, ou y était
  // arrivé. Chaque texte dit lesquels il a vus passer (mv, dans texts.js) : celui qui en ignore un est à remettre d'accord.
  const lost = new Map();     // partie → { from, doc, name } : la version où l'on a retrouvé son passage, sous ce titre-là (name), que plus aucun texte ne contient
  let recall = {};            // ce que les textes repris du compte ont dit des passages déplacés
  const mended = new Set();   // ce qu'on a déjà remis en route, pour ne pas y revenir sans fin
  let astray = !crew;         // à vérifier : une fois par séance, puis quand un texte repris en savait moins, ou plus, que celui d'ici ; à plusieurs, les textes se fondent et rien ne se croise
  texts.onMerge(mv => { recall = lastMoves(recall, mv); mended.clear(); astray = true; if (shown) followSoon(true); });
  let postponed = false;      // l'un des passages à remettre en place attend qu'un autre, de la même partie, soit arrivé
  /** Les passages à remettre en place (passages.js), sauf ceux qu'on a déjà remis en route. Une erreur ici ne doit pas retenir ceux qui attendent. */
  const strays = all => {
    try {
      const list = Passages.strays(host.chapters(), conf(), all, recall, pagesOf).filter(x => !mended.has(`${x.as || x.id} ${x.from}`));
      const free = list.filter((x, i) => !moves().some(m => m.id === x.id) && list.findIndex(y => y.id === x.id) === i);
      postponed = free.length < list.length;
      return free;
    } catch (e) { console.warn('Écrire : passages à remettre en place', e); return []; }
  };
  /** Les remet dans la liste d'attente : ils rejoindront leur place comme les autres. reach : ces textes, tels que le compte les a. Faux s'il n'a pas répondu. */
  async function mend(reach) {
    const first = strays(await texts.all());
    // Avant de dire qu'un passage n'est plus nulle part, on relit tous les textes du plan
    const near = first.some(x => !x.from && !x.there) ? host.chapters().map(c => c.id) : [];
    if (!(await reach([...new Set([...near, ...first.flatMap(x => [x.to, x.from, ...x.move.slice(1)])])].filter(Boolean)))) return false;
    const all = await texts.all();
    const list = strays(all);
    astray = list.length > 0;                                      // une copie de plus, peut-être, dans un autre texte
    for (const { id, as, to, move, from, there, lead, but, gone } of list) {
      const name = as || id;
      mended.add(`${name} ${from}`);
      const froms = move.slice(1);
      let found = from || there ? null : await inVersions(name, to ? [to, ...froms] : froms, move[0]);
      if (found && (as || gone) && Passages.echoed(host.chapters(), found.doc, found.from, name, [...all.values()].map(x => x.doc))) found = null;
      const back = to || (found && chapterOf(found.from) && all.has(found.from) ? found.from : '');           // retirée du plan : le texte qui l'a perdue
      const into = back || froms.find(x => all.has(x)) || '';
      if (found && back) lost.set(id, { ...found, name });
      if (from || (found && back)) conf().moves = [...moves().filter(m => m.id !== id), { id, from: from || froms.find(x => x !== back) || back, ...(lead ? { lead } : {}), ...(but ? { but } : {}), ...(as ? { as } : {}), ...(gone ? { to: back } : {}) }];
      else if (all.has(into)) await texts.patch(into, { mv: lastMoves(all.get(into).mv, { [name]: [move[0] + 1, ...froms.filter(x => x !== into)] }) });        // à sa place, ou introuvable : ce texte le sait désormais, et l'on n'y revient pas à chaque ouverture
    }
    return true;
  }
  /** Ce passage, dans la version la plus récente qui le contient encore. Depuis le moment t où il a changé de texte, tout chapitre a pu le perdre ; avant, seulement ceux-là (ids). */
  async function inVersions(id, ids, t) {
    const list = [];
    for (const x of new Set([...ids, ...host.chapters().map(c => c.id)])) for (const v of await texts.versions(x)) if (v.t >= t || ids.includes(x)) list.push({ from: x, v });
    for (const { from, v } of list.sort((a, b) => b.v.t - a.v.t).slice(0, 40)) {
      const doc = await versionOf(from, v.id);
      const said = doc && Passages.says(host.chapters(), doc, from, id);
      if (said) return { from, doc };
      if (said === false && v.t < t) return null;                  // déjà vide quand il est parti
    }
    return null;
  }

  /** Efface, ici et dans le compte, les images dont plus aucun texte ni aucune version ne se sert. */
  const cleanImages = pics => images.tidy(pics).catch(e => console.warn('Images : ménage', e));
  /** Le même ménage une fois par semaine : les versions qui s'effacent avec le temps laissent aussi des images derrière elles. */
  function weeklyClean() {
    if (crew && crew.rank()) return;             // un seul appareil du groupe s'en charge
    const k = `jdb_wr_clean_${space}`;
    try { if (Date.now() - Number(localStorage.getItem(k) || 0) < 7 * 864e5) return; localStorage.setItem(k, String(Date.now())); } catch { return; }
    cleanImages();
  }
  /** Les textes du compte et ceux de l'appareil se rapprochent, dans les deux sens : une fois par séance, et au retour du réseau. */
  function syncAll() {
    if (vault() === 'device') { weeklyClean(); return; }
    if (vault() !== 'account' || synced || !host.online()) return;
    synced = true;
    let late = false;
    // À plusieurs, ce qui attend ici part d'abord comme il faut (deliver) : au journal, puis au groupe
    const send = rec => (rec.dirty && !(cur && cur.id === rec.ch && (grip || claiming)) ? deliver(rec.ch) : texts.push(rec.ch));
    const run = (crew ? queue(catchUp).then(() => parting).then(() => texts.sync(followPlan, send)) : texts.sync(followPlan)).then(() => { images.sync().then(st => { if (st === 'full') sayFull(); F.repaintFigures(true); weeklyClean(); }, e => console.warn('Images : envoi au compte', e)); },
      e => { synced = false; console.warn('Écrire : textes du compte', e); }).finally(() => { if (syncing !== run) return; syncing = null; if (late) recheck(true); if (shown && place === 'lib') showLibrary(true); });
    syncing = run;
    settled = Promise.race([run, new Promise(r => setTimeout(r, CITE_WAIT)).then(() => { late = true; })]);
  }

  /** title : ce texte n'est pas à l'écran, on dit lequel. */
  function noteRemote(kind, opening = false, title = '') {
    const which = title ? `«\u00A0${short(title)}\u00A0»` : '';
    if (kind === 'kept') toast(`${which || 'Ce chapitre'} a aussi été modifié sur un autre appareil : sa version est gardée dans l'historique.`, 'warn', { duration: 9000, hold: true });
    else if (kind === 'took') toast(`${which ? `${which} : texte` : 'Texte'} mis à jour depuis un autre appareil. Ce que vous aviez écrit ici est gardé dans l'historique.`, 'warn', { duration: 9000, hold: true });
    else if (kind === 'remote' && !opening) toast('Texte mis à jour depuis un autre appareil.', '');
  }

  /** Un autre appareil a modifié le chapitre ouvert. */
  function onRemote(r) {
    if (crew) { heard(r).catch(e => console.warn('Écrire : texte du groupe', e)); return; }
    const { kind, rec } = r;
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
      const mine = docJSON();
      queue(() => texts.keep(ch.id, mine, P.count(mine).words, 'Cet appareil, avant la mise à jour'));
      if (kind === 'remote') toast('Ce que vous veniez de taper ici est gardé dans l\'historique.', 'warn', { duration: 9000, hold: true });
    }
    keepPlace();
    showText(ch, rec.doc, rec);
    queue(async () => {
      const fresh = await texts.load(ch.id);
      if (fresh) await ensureBase(fresh, true);                           // rien de tout cela n'a été écrit ici aujourd'hui
      await seeWiped();
      if (cur && cur.id === ch.id) meetPlan();
    });
    banner(); paint();
    if (kind === 'took' || copied) { pending = true; queue(track); }       // la copie gardée ici part aussi vers le compte
    // Les pages de ce texte viennent avec le compte de l'autre appareil, juste après lui. Les porter tout de suite au plan enverrait d'ici le
    // compte entier, la journée d'avant par-dessus la sienne : on ne le fait que si, un peu plus tard, elles ne sont toujours pas arrivées.
    else trackT = setTimeout(() => { if (cur && cur.id === ch.id && lastM && owned(cur)) applyPlan(cur, lastM); }, 4000);
    recheck(true);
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

  /* ---------- « Mes textes » : tout ce qui est enregistré ---------- */
  let orphans = [];
  let libKey = '';
  const filled = r => !!r && (r.w > 0 || P.imagesOf(r.doc).length > 0);
  const plural = (n, one, many = `${one}s`) => `${fmtInt(n)} ${n >= 2 ? many : one}`;
  const pagesText = v => `${fmt1(v)} page${v >= 1.95 ? 's' : ''}`;
  /** Le texte sur lequel on a travaillé en dernier. */
  /** Le dernier texte où l'on a écrit : ici d'après la frappe, ou depuis sur un autre appareil. Sans rien en savoir, le dernier enregistré. */
  function latest(all) {
    const typed = typedMap();
    const list = host.chapters().filter(ch => filled(all.get(ch.id)));
    const elsewhere = r => { if (crew) return r.by === crew.me && !r.dirty; const from = String(r.line || '').split(':')[0]; return from && from !== host.dev && !r.dirty; };
    const when = ch => { const r = all.get(ch.id); return Math.max(typed[ch.id] || 0, elsewhere(r) ? r.at : 0); };
    const best = by => list.reduce((b, ch) => (by(ch) && (!b || by(ch) > by(b)) ? ch : b), null);
    return best(when) || (crew ? null : best(ch => all.get(ch.id).at));        // à plusieurs, le dernier enregistré est peut-être celui de quelqu'un d'autre
  }
  const sourceText = () => (crew ? 'ce que nous écrivons ici' : tracking() ? 'ce que j\'écris ici' : host.linked() ? `mon document « ${host.linked()} »` : 'ce que je note à la main');

  /** La page « Mes textes » : un texte par chapitre du plan, avec ce qui en est gardé. again : elle est déjà là et se met à jour ; un texte demandé entre-temps passe avant. */
  async function showLibrary(again = false) {
    const turn = again ? asked : ++asked;
    if (cur) await flush();
    if (crew && !again) giveBack();
    if (place === 'text' && !again && turn === asked) askOnLeaving();
    bar.close();
    const all = await texts.all();
    if (turn !== asked || (again && place !== 'lib')) return;
    const list = host.chapters();
    const recs = list.map(ch => all.get(ch.id) || null);
    // Un chapitre retiré du plan ne détruit jamais son texte : il reste ici, à remettre dans le plan ou à supprimer
    const ids = new Set(list.map(c => c.id));
    orphans = [...all.values()].filter(r => !ids.has(r.ch) && filled(r) && ID_RE.test(r.ch) && !(host.away && host.away(r.ch)) && !moves().some(m => m.from === r.ch));
    const last = latest(all);
    // Rien d'écrit ici : on propose la partie où en est le travail, la même que sur le tableau de bord
    const first = Math.max(0, list.findIndex(ch => ch.id === host.atWork()));
    // Sur un appareil neuf, les textes sont encore dans le compte : ne pas laisser croire qu'il n'y en a pas
    const nothing = syncing ? (crew ? 'Recherche des textes du groupe…' : 'Recherche dans votre compte…') : vault() === 'account' && !host.online() ? 'Pas de texte sur cet appareil (hors connexion)' : 'Pas encore de texte';
    // Un chapitre compté ailleurs (document suivi, pages notées à la main) n'est pas un chapitre vide
    const none = ch => (away(ch.id) && filled(all.get(away(ch.id))) ? `Encore dans «&nbsp;${esc(titleOf(away(ch.id)))}&nbsp;»` : planPages(ch) >= 0.05 && !syncing ? `${pagesText(planPages(ch))} ${!tracking() && host.linked() ? 'dans votre document' : `écrite${planPages(ch) >= 1.95 ? 's' : ''} ailleurs`}` : nothing);
    const row = (ch, i) => {
      const r = recs[i];
      const lost = !filled(r) && !!wipedOf(r);                       // vidé : ce qu'il disait se retrouve d'ici
      const n = filled(r) || lost || (crew && r) ? (r.vers || []).length : 0;      // à plusieurs, des mots mis de côté avant même le premier texte
      return `<li class="lib-row${filled(r) ? '' : ' none'}">
        <button type="button" class="lib-open" onclick="writeDo('open', ${i})">
          <span class="lib-t">${esc(ch.title)}</span>
          <span class="lib-m">${filled(r) ? `${plural(r.w, 'mot')}<span data-pages="${i}"></span> · ${shortDay(r.at)}` : begins(ch) ? 'Le texte arrive à la première pause' : lost ? `Vidé ${shortDay(r.at)}` : none(ch)}</span>${whoLine(ch)}</button>
        ${n ? `<button type="button" class="link-btn lib-v" onclick="writeDo('history', ${i})" title="Tout ce qui a été enregistré de ce texte">${plural(n, 'version')}</button>` : ''}
        <button type="button" class="wr-btn" onclick="writeDo('textMenu', ${i})" aria-haspopup="dialog" aria-label="Autres actions pour « ${esc(ch.title)} »" title="Autres actions">${icon('more')}</button></li>`;
    };
    // Même organisation que les autres pages : le contenu à gauche, le geste du moment à droite (en premier sur un téléphone)
    const tabs = host.projectTabs();
    const full = recs.filter(filled);
    const allWords = full.length > 1 ? ` ${plural(full.reduce((s, r) => s + r.w, 0), 'mot')} en tout.` : '';
    $('wrLib').innerHTML = `
      ${tabs ? `<div class="pj-tabs" role="group" aria-label="Mes projets">${tabs}</div>` : ''}
      <header class="page-head lib-h"><div><h1 class="page-title">${crew ? 'Nos' : 'Mes'} textes</h1>
          <p class="page-lead">${crew ? 'Un texte pour chaque partie de notre plan. Tout le monde peut les lire ; une seule personne écrit dans un texte à la fois.' : last || syncing ? `Un texte pour chaque partie de votre plan.${allWords}` : !tracking() && host.linked() ? 'Vous écrivez dans votre document. Pour continuer ici, importez-le : chaque chapitre retrouvera sa place.' : 'Chaque partie de votre plan a son texte. Choisissez par laquelle commencer.'}</p></div>
        <div class="lib-a"><button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('import')">Importer</button>
          ${last ? '<button type="button" class="btn btn-neutral btn-sm" onclick="writeDo(\'export\', \'all\')">Exporter</button>' : ''}</div></header>
      <div class="board lib-board">
        <div class="col-main">
          <div class="lib-main"><ul class="lib-list">${list.map(row).join('')}
            <li class="lib-new"><button type="button" onclick="writeDo('newText')">${icon('plus', 'ic-sm')}Nouveau texte</button></li></ul></div>
          ${orphans.length ? `<div class="lib-out"><h2 class="lib-s">Hors du plan</h2>
          <ul class="lib-list">${orphans.map((r, i) => `<li class="lib-row"><span class="lib-open"><span class="lib-t">${esc(r.title || 'Texte sans titre')}</span><span class="lib-m">${plural(r.w, 'mot')} · ${shortDay(r.at)}</span></span>
            <button type="button" class="btn btn-neutral btn-sm" onclick="writeDo('orphanBack', ${i})">Remettre au plan</button>
            <button type="button" class="wr-btn" onclick="writeDo('orphanDrop', ${i})" aria-label="Supprimer ce texte" title="Supprimer">${icon('trash')}</button></li>`).join('')}</ul></div>` : ''}
        </div>
        <div class="col-side">
          ${last ? goTile('Reprendre', last.title, "'resume'") : !syncing && list.length ? goTile('Écrire', list[first].title, `'open', ${first}`) : ''}
          ${crew ? `<ul class="lib-info">
            <li>Nos textes sont gardés <strong>avec le groupe</strong>.</li>
            <li>Nos pages viennent de <strong>${esc(sourceText())}</strong>. <button type="button" class="link-btn" onclick="writeDo('source')">Changer</button></li>
          </ul>` : conf().store ? `<ul class="lib-info">
            <li>Mes textes sont gardés <strong>${conf().store === 'account' ? 'dans mon compte' : 'sur cet appareil seulement'}</strong>. <button type="button" class="link-btn" onclick="writeDo('store')">Changer</button></li>
            <li>Mes pages viennent de <strong>${esc(sourceText())}</strong>. <button type="button" class="link-btn" onclick="writeDo('source')">Changer</button></li>
          </ul>` : ''}
        </div>
      </div>`;
    libKey = libraryKey();
    if (place !== 'lib') go('lib');
    if (!again) { followSoon(); if (crew) libSoon(); }
    // Les pages demandent de mettre chaque texte en page : elles arrivent juste après, sans retenir l'affichage
    const now = $('wrLib').firstElementChild;
    for (let i = 0; i < list.length; i++) {
      if (!filled(recs[i])) continue;
      await new Promise(r => setTimeout(r, 0));
      if ($('wrLib').firstElementChild !== now) return;       // la page a été redessinée entre-temps
      const el = $('wrLib').querySelector(`[data-pages="${i}"]`);
      if (el) el.textContent = ` · ${pagesText(P.measure(recs[i].doc, layout(), { title: list[i].title }).pages)}`;
    }
  }
  /** Le geste du moment, en grand : reprendre le dernier texte, ou commencer le premier. */
  function goTile(verb, title, what) {
    return `<button type="button" class="lib-go" onclick="writeDo(${what})"><img src="photos/ecrire.webp" alt="" width="900" height="600" loading="lazy" decoding="async">
            <span class="lib-go-b"><span><small>${verb}</small><strong>${esc(title)}</strong></span>${icon('arrow-right')}</span></button>`;
  }
  /** Ce qui, dans l'appli, change la page « Mes textes ». */
  const libraryKey = () => JSON.stringify([host.chapters().map(c => [c.id, c.title, crew ? crew.who(c.id).join() : 0]), vault(), sourceText(), host.projectTabs()]);

  /** Téléphone, tablette : le texte ouvert prend tout l'écran, le reste du site attend derrière. */
  function spread() {
    const full = shown && place === 'text' && HAND.matches;
    if (document.documentElement.classList.contains('wr-full') === full) return;
    bar.close();
    if (full && document.body.classList.contains('wr-focus')) document.body.classList.remove('wr-focus');
    document.documentElement.classList.toggle('wr-full', full);
    if (view && place === 'text') { fit(); drawPages(); }
    bar.refresh();
  }

  /** Passe d'un écran à l'autre : la liste des textes, ou la feuille. */
  function go(where) {
    place = where;
    $('wrLib').classList.toggle('hidden', where !== 'lib');
    $('wr').classList.toggle('hidden', where !== 'text');
    document.body.classList.toggle('wr-open', where === 'text');
    spread();
    if (shown) host.place(where);
    if (where !== 'lib') return;
    document.body.classList.remove('wr-focus');
    if (findOpen) act('find', false, true);
    if (reader) reader.close(true);
    window.scrollTo(0, 0);
  }

  /* ---------- recherche ---------- */
  const hits = q => {
    let n = 0;
    if (q.valid) for (let r = q.findNext(view.state, 0); r && n < 999; r = q.findNext(view.state, r.to)) n++;
    return n;
  };
  function applyFind() {
    const q = Swap.query($('wrFindQ').value);
    view.dispatch(setSearchState(view.state.tr, q));
    const n = hits(q);
    $('wrFindN').textContent = !$('wrFindQ').value ? '' : n ? `${n} résultat${n > 1 ? 's' : ''}` : 'Aucun résultat';
    return n;
  }
  /** La recherche se ferme. Arrêtée dans une note, elle l'ouvre à cet endroit : fermée, la touche suivante l'abîmerait sans qu'on le voie. */
  function leaveFind(quiet) {
    const { from, to, $from, $to } = view.state.selection;
    const holder = $p => { for (let d = $p.depth; d > 0; d--) if ($p.node(d).type === N.footnote) return $p.before(d); return -1; };
    const at = Math.max(holder($from), holder($to));
    if (at >= 0 && (quiet || locked || looking())) putCursor(at);
    if (quiet) return;
    view.focus();
    if (at < 0 || locked || looking()) return;
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)).scrollIntoView());
    const note = noteView();
    if (!note) return;
    const { doc, tr } = note.state;
    const [a, b] = [from, to].map(p => Math.max(0, Math.min(p - at - 1, doc.content.size)));
    const n = doc.nodeAt(a);
    const whole = n && n.type === N.citation && a + n.nodeSize === b;
    note.dispatch(tr.setSelection(whole ? NodeSelection.create(doc, a) : TextSelection.create(doc, a, b)));
    enterNote();
  }
  const newWord = () => (conf().typo === false ? $('wrFindR').value : $('wrFindR').value.replace(/'/g, '’'));
  const UNTOUCHED = 'Rien n\'a été remplacé : ce passage touche une citation ou une note.';
  /** « Remplacer » : le passage sélectionné, puis le suivant se sélectionne ; si aucun ne l'est, le premier après le curseur. */
  function replaceHere() {
    const find = $('wrFindQ').value;
    if (!find || locked) return;
    const { state } = view;
    const { from, to } = state.selection;
    const list = Swap.passages(state.doc, find).filter(x => !x.fixed);
    if (!list.length) { if (applyFind()) toast(UNTOUCHED, ''); return; }
    const i = list.findIndex(x => x.from === from && x.to === to);
    const tr = state.tr;
    const next = i < 0 ? list.find(x => x.from >= from) || list[0] : list[(i + 1) % list.length];
    if (i >= 0) Swap.swapIn(tr, [list[i]], find, newWord());
    tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(next.from, next === list[i] ? -1 : 1), tr.mapping.map(next.to, next === list[i] ? 1 : -1)));
    view.dispatch(tr.scrollIntoView());
    applyFind();
  }

  /* ---------- tout remplacer ---------- */
  // Chaque passage se montre d'abord, dans ce texte et dans les autres ; puis ils changent tous ensemble, ou aucun. Personne
  // ne les a récrits un par un : le journal n'en dit rien. « Annuler » les remet tous, dans tous les textes.
  const SHOWN = 300;          // au-delà, la liste ne se lit plus : la suite est dite d'un mot
  let swap = null;            // ce que montre la fenêtre : { find, by, able, fixed, off }
  let swaps = [];             // les derniers « Tout remplacer » : [{ n, names, texts, done, live, map, busy }], live : le texte ouvert peut encore l'annuler de lui-même

  /** Ce que l'on cherche dans un texte, et dans les titres qu'il ne porte pas lui-même : le sien, et ceux des parties pas encore écrites. */
  function lookIn(ch, rec, find) {
    const here = cur.id === ch.id;
    const doc = !rec || !rec.doc ? null : here ? view.state.doc : toNode(P.withPlanTitles(rec.doc, subsOf(ch)));
    const inText = new Set(doc ? headsIn(doc, ch).map(h => h.to) : []);
    const names = [{ id: ch.id, title: ch.title }, ...subsOf(ch).filter(s => !inText.has(s.id)).map(s => ({ id: s.id, title: s.title, sub: true }))];
    const of = { ch: ch.id, title: ch.title, doc, here, raw: doc ? JSON.stringify(rec.doc) : '' };
    return [...names.flatMap(name => Swap.inTitle(name.title, find).map(x => ({ ...x, name, of }))), ...(doc ? Swap.passages(doc, find) : []).map(x => ({ ...x, of }))];
  }

  /** Ouvre la fenêtre, et renvoie vrai ; ou dit pourquoi il n'y a rien à remplacer. */
  async function openSwap() {
    const find = $('wrFindQ').value;
    const by = newWord();
    if (!cur) return false;
    if (locked) { toast('Ce texte ne peut pas être modifié ici pour l\'instant.', 'warn'); return false; }
    if (!find.trim()) { $('wrFindQ').focus(); return false; }
    const { id } = cur;
    await flush();
    await gather();
    const all = await texts.all();
    if (!cur || cur.id !== id || locked) return false;
    if (dirty) { toast(SWAP_STOP.fail, 'warn', { duration: 7000 }); return false; }
    const found = host.chapters().flatMap(ch => lookIn(ch, all.get(ch.id), find));
    const bare = x => x.name && !Swap.retitled(x.name.title, found.filter(y => y.name === x.name), find, by);         // un titre ne peut pas disparaître
    const able = found.filter(x => !x.fixed && Swap.becomes(x.is, find, by) !== x.is && !bare(x));
    able.forEach((x, k) => { x.k = k; });
    if (!able.length) {
      toast(!found.length ? `« ${short(find)} » n'est dans aucun de ${ours} textes.` : found.every(x => x.fixed) ? UNTOUCHED : 'Rien à changer : c\'est déjà écrit ainsi.', '');
      return false;
    }
    swap = { find, by, able, fixed: found.filter(x => x.fixed), off: new Set() };
    const [near, far] = [able.some(x => x.of.here), able.some(x => !x.of.here)];
    document.querySelector('[name="wrRepIn"][value="all"]').checked = true;
    $('wrRepIn').classList.toggle('hidden', !near || !far);
    const some = able.some(x => x.exact);
    $('wrRepExact').checked = some;
    $('wrRepExactRow').classList.toggle('hidden', !some || able.every(x => x.exact));
    const q = s => `<strong>«\u00A0${esc(short(s))}\u00A0»</strong>`;
    $('wrRepWhat').innerHTML = by ? `${q(find)} devient ${q(by)}.` : `${q(find)} disparaît.`;
    paintSwap();
    openModal('wrRepModal');
    return true;
  }

  const repIn = () => (document.querySelector('[name="wrRepIn"]:checked') || {}).value || 'all';
  /** Les passages dont il est question, là où l'on remplace ; le mot exact seulement, si on l'a voulu. */
  function inQuestion(where = repIn()) {
    const exact = $('wrRepExact').checked;
    return swap.able.filter(x => (where === 'all' || x.of.here) && (!exact || x.exact));
  }
  function paintSwap() {
    const where = repIn();
    const exact = $('wrRepExact').checked;
    const [all, one] = [inQuestion('all'), inQuestion('one')];
    $('wrRepAllD').textContent = `${plural(all.length, 'passage')}, dans ${plural(new Set(all.map(x => x.of)).size, 'texte')}`;
    $('wrRepOne').textContent = `« ${short(cur.title)} » seulement`;
    $('wrRepOneD').textContent = one.length ? plural(one.length, 'passage') : 'Aucun passage';
    const left = exact ? swap.able.filter(x => (where === 'all' || x.of.here) && !x.exact) : [];
    const like = [...new Set(left.map(x => x.word))].slice(0, 2).map(w => `«\u00A0${short(w)}\u00A0»`).join(' et ');
    $('wrRepExactD').textContent = left.length ? `${left.length > 1 ? `${fmtInt(left.length)} autres restent tels quels` : 'Un autre reste tel quel'}, comme ${like}.` : '';
    const rows = where === 'all' ? all : one;
    const named = rows.some(x => !x.of.here);
    let last = null;
    $('wrRepL').innerHTML = rows.slice(0, SHOWN).map(x => {
      const [a, is, z] = Swap.around(x);
      const h = named && x.of !== last ? `<li class="wr-rep-h">${esc(x.of.title)}</li>` : '';
      last = x.of;
      return `${h}<li><label><input type="checkbox" value="${x.k}"${swap.off.has(x.k) ? '' : ' checked'} /> <span>${esc(a)}<strong>${esc(is)}</strong>${esc(z)}${x.at ? `<small>${x.at === 'head' ? 'Titre' : 'Note de bas de page'}</small>` : ''}</span></label></li>`;
    }).join('') + (rows.length > SHOWN ? `<li class="wr-rep-h">Et ${plural(rows.length - SHOWN, 'autre passage', 'autres passages')}</li>` : '');
    $('wrRepL').classList.toggle('hidden', !rows.length);
    $('wrRepL').scrollTop = 0;
    const still = swap.fixed.filter(x => where === 'all' || x.of.here).length;
    $('wrRepNote').textContent = still ? `${still > 1 ? `${fmtInt(still)} passages sont` : 'Un passage est'} dans une citation ou la bibliographie : ce texte vient de sa source, il ne change pas.` : '';
    countSwap();
  }
  function countSwap() {
    const n = inQuestion().filter(x => !swap.off.has(x.k)).length;
    $('wrRepGo').disabled = !n;
    $('wrRepGo').textContent = !n ? 'Aucun passage coché' : `${swap.by ? 'Remplacer' : 'Supprimer'} ${n > 1 ? `les ${fmtInt(n)} passages` : 'ce passage'}`;
  }

  /** Ces passages, en gestes : pour chaque texte et chaque titre, ce qu'il était et ce qu'il devient. */
  function planSwap(list) {
    const { find, by } = swap;
    const names = [...new Set(list.map(x => x.name).filter(Boolean))].map(n => ({ id: n.id, sub: !!n.sub, was: n.title, now: Swap.retitled(n.title, list.filter(x => x.name === n), find, by) })).filter(n => n.now);
    const docs = [...new Set(list.filter(x => !x.name).map(x => x.of))].map(of => {
      const mine = list.filter(x => x.of === of && !x.name);
      const make = tr => Swap.swapIn(tr, mine, find, by);
      return { ch: of.ch, raw: of.raw, was: of.doc, now: make(new Transform(of.doc)).doc, make };
    });
    return { n: list.length, names, texts: docs, done: false, live: true, map: new Mapping() };
  }
  /** Le geste à faire dans le texte ouvert : { tr }, ou { json } s'il a été rouvert depuis ; null s'il n'est plus tel qu'on l'a laissé. */
  function turnOpen(s, x, back) {
    const { state } = view;
    const [here, there] = back ? [x.now, x.was] : [x.was, x.now];
    const same = state.doc.eq(here);
    if (!back && !x.steps) return same ? { tr: closeHistory(x.make(state.tr)) } : null;
    let tr = null;
    if (s.live && same) (back ? undo : redo)(state, t => { tr = t; });
    if (tr && tr.doc.eq(there)) return { tr };
    if (same) return { json: docJSON(there) };
    if (!back || !s.live) return null;
    // On a écrit depuis : chaque passage revient à sa place d'aujourd'hui, et ce qu'on a écrit reste
    const path = new Mapping([...x.steps.map(y => y.step.getMap()), ...s.map.maps]);
    tr = closeHistory(state.tr);
    x.steps.forEach(({ step, doc }, i) => { const inv = step.invert(doc).map(path.slice(i + 1)); if (inv) tr.maybeStep(inv); });
    return tr.docChanged ? { tr } : null;
  }
  /**
   * Remplace tous ces passages, ou aucun ; back : ils reviennent. Dans la file : rien d'autre n'écrit pendant ce temps. Un texte
   * qui a changé depuis garde ses passages remplacés (s.left). Renvoie '' quand c'est fait, sinon ce qui l'a empêché.
   */
  async function turnSwap(s, back) {
    const open = cur && s.texts.some(x => x.ch === cur.id) ? cur.id : '';
    if (open) {
      if (!lock.ok || (locked && locked !== 'part')) return 'tab';
      if (crew) { await claim(); if (grip !== 'mine') return grip === 'off' ? 'net' : 'tab'; }
      await saveLocal();
      await track();
      if (dirty) return 'fail';
    }
    return holding(s.texts.map(x => x.ch).filter(x => x !== open), async () => {
      const list = [];
      const left = [];
      let mine = null;
      for (const x of s.texts) {
        if (x.ch !== open) await takeRescue({ id: x.ch, title: titleOf(x.ch) || undefined });
        let rec = await texts.load(x.ch);
        if (x.ch !== open && behind(rec)) { await tally(rec); rec = await texts.load(x.ch); }
        const go = !rec || !chapterOf(x.ch) ? null : x.ch === open ? turnOpen(s, x, back)
          : JSON.stringify(rec.doc) === (back ? x.put : x.raw) ? { json: docJSON(back ? x.was : x.now) } : null;
        if (!go) { if (!back) return 'again'; left.push(x); continue; }
        const doc = P.cleanDoc(go.tr ? docJSON(go.tr.doc) : go.json);
        if (!(await texts.fits(doc))) return 'big';
        const c = P.count(doc);
        const name = s.names.find(n => n.id === x.ch);
        list.push({ ch: x.ch, was: rec, doc, w: c.words, c: c.chars, title: name ? (back ? name.was : name.now) : titleOf(x.ch), base: shifted(rec, doc, x.ch), x });
        if (x.ch === open) mine = { go, doc, eye: view.state.doc, ch: x };
      }
      if (!back) for (const x of list) await texts.snapshot(x.ch, 'replace');        // le texte d'avant se retrouve dans les versions
      if (mine && (dirty || view.composing || !view.state.doc.eq(mine.eye))) return 'again';
      if (mine) {
        if (!back && !mine.ch.steps) mine.ch.steps = mine.go.tr.steps.map((step, i) => ({ step, doc: mine.go.tr.docs[i] }));
        s.map = new Mapping();
        if (mine.go.tr) calmly(mine.go.tr.setMeta(SWAP, s), mine.doc); else { s.live = false; morph(mine.doc); }
      }
      const ok = list.length ? await texts.together(list).catch(e => { console.warn('Écrire : remplacement', e); return null; }) : true;
      if (!ok) {                                                     // un texte vient de changer, ou l'appareil refuse d'enregistrer : rien n'a bougé
        const saved = mine && await texts.load(open);
        if (saved) onRemote({ kind: 'remote', rec: saved });
        return ok === null ? 'fail' : 'again';
      }
      if (mine && crew) ground = P.cleanDoc(mine.doc);
      for (const { id, sub, was, now } of s.names) {
        if (back && titleOf(id) !== now) continue;                   // renommé depuis
        (sub ? host.renameSub : host.renameChapter)(id, back ? was : now);
        if (!sub && !list.some(x => x.ch === id)) await texts.patch(id, { title: back ? was : now });
      }
      for (const { ch, doc, x } of list) {
        x[back ? 'raw' : 'put'] = JSON.stringify(doc);
        const [a, b] = [back ? x.now : x.was, back ? x.was : x.now].map(d => headsIn(d, { id: ch }));
        a.forEach((h, i) => { if (h.to && b[i] && b[i].title && b[i].title !== h.title) host.renameSub(h.to, b[i].title); });
        if (tracked(ch)) applyPlan({ id: ch }, P.measure(doc, layout(), { title: titleOf(ch) }), true);
        await pushNow(ch);
      }
      if (cur) {
        $('wrChapT').textContent = $('wrTitle').textContent = titleOf(cur.id) || cur.title;
        if (!open && !dirty && !(await texts.load(cur.id))) showText(cur, P.skeleton(subsOf(cur)), null);         // rien d'écrit ici : seulement les titres du plan
        names = new Map(heads().filter(h => h.to).map(h => [h.to, h.title]));
        if (place === 'text') { banner(); paint(); }
      }
      s.done = !back;
      s.left = left;
      return '';
    });
  }
  const SWAP_STOP = {
    tab: crew ? 'Rien n\'a changé : quelqu\'un écrit en ce moment dans un de ces textes. Recommencez un peu plus tard.' : 'Rien n\'a changé : un de ces textes est ouvert dans un autre onglet. Fermez-le, puis recommencez.',
    big: `Rien n'a changé : un de ces textes deviendrait trop long pour ${crew ? 'être gardé avec le groupe' : 'votre compte'}.`,
    net: 'Rien n\'a changé : il faut une connexion pour changer les textes du groupe.',
    fail: 'Rien n\'a changé : cet appareil refuse d\'enregistrer (plus de place, peut-être).',
    again: 'Rien n\'a changé : un de ces textes vient d\'être modifié. Recommencez.',
  };
  /** Le dernier « Tout remplacer » s'annule, ou se refait. */
  async function turnBack(s, back) {
    if (!s || s.busy || s.done !== back) return;
    s.busy = true;
    let why = 'fail';
    await queue(async () => { why = await turnSwap(s, back); });
    s.busy = false;
    if (why) { toast(SWAP_STOP[why] || SWAP_STOP.fail, 'warn', { duration: 7000 }); return; }
    if (place === 'lib') showLibrary(true); else if (findOpen && cur) applyFind();
    if (s.left.length) toast(`« ${short(titleOf(s.left[0].ch))} » a changé depuis : ses passages restent remplacés. Le texte d'avant est dans ses versions.`, 'warn', { duration: 9000 });
    else if (s.texts.length + s.names.length > 1) toast(back ? `Les ${plural(s.n, 'passage')} sont revenus comme avant.` : `${plural(s.n, 'passage')} remplacés de nouveau.`, '');
  }
  /** Annuler (back) ou rétablir, quand le geste à défaire dans ce texte est un « Tout remplacer » : c'est partout, pas seulement ici. */
  function turnHere(back) {
    const live = swaps.filter(s => s.live).map(s => [s, s.texts.find(t => cur && t.ch === cur.id && t.steps)]).filter(([, x]) => x);
    if (live.some(([s]) => s.busy)) return true;
    let next = null;
    if (live.length) (back ? undo : redo)(view.state, tr => { next = tr.doc; });
    if (!next) return false;
    const [s] = live.reverse().find(([y, x]) => y.done === back && view.state.doc.eq(back ? x.now : x.was) && next.eq(back ? x.was : x.now)) || [];
    if (!s) return false;
    turnBack(s, back);
    return true;
  }

  /* ---------- demander un nom ---------- */
  /** Le nom proposé pour un nouveau texte, à la suite de ceux du plan : « Chapitre 4 ». */
  function nextName() {
    const list = host.chapters();
    const said = list.map(c => /^(Chapitre|Partie)\s+(\d+)/i.exec(c.title)).filter(Boolean);
    return said.length ? `${said[said.length - 1][1]} ${Math.max(...said.map(m => Number(m[2]))) + 1}` : `${crew ? 'Partie' : 'Chapitre'} ${list.length + 1}`;
  }
  /** Une petite fenêtre du site, avec une ligne à remplir. Renvoie ce qui est écrit, ou null si l'on referme sans répondre. */
  /** Une question, une ligne à remplir. pages : un nombre de pages prévues est demandé avec ; la réponse est alors { title, pages }. */
  function ask({ title, value = '', hint = '', ok = 'Enregistrer', pages = 0 }) {
    return new Promise(resolve => {
      const box = $('wrAskModal');
      const input = $('wrAskV');
      let answer = null;
      $('wrAskH').textContent = title;
      $('wrAskHint').textContent = hint;
      $('wrAskOk').textContent = ok;
      input.value = value;
      const goal = $('wrAskP');
      $('wrAskPRow').classList.toggle('hidden', !pages);
      goal.value = pages || 1;                       // un champ caché et invalide bloquerait l'envoi
      $('wrAskForm').onsubmit = e => {
        e.preventDefault();
        const text = input.value.trim();
        answer = pages && text ? { title: text, pages: Number(goal.value) || pages } : text;
        closeModal('wrAskModal');
      };
      openModal('wrAskModal');
      const seen = new MutationObserver(() => { if (box.classList.contains('hidden')) { seen.disconnect(); resolve(answer); } });
      seen.observe(box, { attributes: true, attributeFilter: ['class'] });
      input.focus();
      input.select();
    });
  }

  /* ---------- versions ---------- */
  let ver = { ch: '', id: '', doc: null };       // le texte dont on regarde les versions, et celle qu'on a ouverte
  /** Tout ce qui a été enregistré d'un texte, du plus récent au plus ancien. */
  async function showHistory(id = cur ? cur.id : '') {
    const ch = chapterOf(id);
    if (!ch) return;
    if (cur && cur.id === id) await flush();
    for (const t of document.querySelectorAll('.toast[data-key="wr-saved"]')) t.remove();       // il proposait justement d'ouvrir cette liste
    const rec = await texts.load(id);
    const list = await texts.versions(id);
    ver = { ch: id, id: '', doc: null };
    let day = '';
    // Dans un groupe, le prénom dit déjà de qui vient une version écrite « en même temps » : « Autre appareil » n'y ajouterait rien
    const kindOf = v => (crew && v.k === 'other' && v.n ? '' : crew && v.k === 'save' && v.u !== crew.me ? 'Version enregistrée' : KIND_LABEL[v.k] || KIND_LABEL.auto);
    const row = v => {
      const d = dayName(v.t);
      const head = d === day ? '' : `<h3 class="wr-ver-d">${d}</h3>`;
      day = d;
      const more = v.n ? [clockText(v.t), v.k === 'named' ? '' : kindOf(v)].filter(Boolean).join(' · ') : kindOf(v);
      const by = crew && v.u ? crew.name(v.u) : '';
      return `${head}<button type="button" class="wr-ver" onclick="writeDo('verOpen', '${v.id}')"><span class="wr-ver-m"><strong>${esc(v.n || clockText(v.t))}</strong><span>${by ? `${esc(by)} · ` : ''}${more}</span></span><span class="wr-ver-n">${plural(v.w, 'mot')}</span>${icon('chevron-right', 'ic-sm')}</button>`;
    };
    $('wrVerFor').textContent = ch.title;
    $('wrVerList').innerHTML = `${filled(rec) ? `<p class="wr-ver-now"><strong>Texte actuel</strong> : ${plural(rec.w, 'mot')}, enregistré ${dayText(rec.at)}.</p>` : wipedOf(rec) ? `<p class="wr-ver-now"><strong>Texte actuel</strong> : vide. ${crew ? 'Il a été vidé' : 'Vous avez tout effacé'} ${dayText(rec.at)}.</p>` : ''}
      ${list.length ? list.map(row).join('') : '<p class="form-hint">Rien ici pour l\'instant. Chaque fois que vous touchez « Enregistrer », le texte du moment est gardé dans cette liste. Le Journal en garde aussi un toutes les dix minutes d\'écriture.</p>'}
      ${list.length > 1 ? `<p class="wr-ver-ask">On vous demande si ce texte est de vous&nbsp;? <button type="button" class="link-btn" onclick="writeDo('verSheet')">Montrer comment il s'est écrit</button></p>` : ''}`;
    $('wrVerView').classList.add('hidden');
    $('wrVerAll').classList.remove('hidden');
    openModal('wrVerModal');
  }
  async function openVersion(id) {
    if (!/^[a-z0-9]{6,24}$/.test(id)) return;
    const { ch } = ver;
    const doc = await versionOf(ch, id);
    if (!doc) { toast('Cette version n\'est pas disponible sur cet appareil pour l\'instant.', 'warn'); return; }
    const rec = await texts.load(ch);
    const v = (await texts.versions(ch)).find(x => x.id === id);
    ver = { ch, id, doc };
    const c = P.count(doc);
    const diff = c.words - (rec ? rec.w : 0);
    $('wrVerMeta').textContent = `${v ? `${crew && v.u && crew.name(v.u) ? `${crew.name(v.u)} · ` : ''}${v.n ? `${v.n} · ` : ''}${dayName(v.t)}, ${clockText(v.t)} · ` : ''}${plural(c.words, 'mot')} (${diff === 0 ? 'autant que' : `${fmtInt(Math.abs(diff))} de ${diff > 0 ? 'plus' : 'moins'} que`} le texte actuel)`;
    $('wrVerBody').innerHTML = P.toHtmlBody(await withImages({ title: '', chapters: [{ title: '', doc }] }), layout());
    $('wrVerAll').classList.add('hidden');
    $('wrVerView').classList.remove('hidden');
    // Ce que le texte actuel n'a plus est en couleur, et c'est là que la version s'ouvre
    const lost = lostBlocks($('wrVerBody'), doc, rec && rec.doc);
    for (const el of lost) el.classList.add('is-lost');
    $('wrVerLost').classList.toggle('hidden', !lost.length);
    $('wrVerBody').focus();
    $('wrVerBody').scrollTop = lost.length ? lost[0].getBoundingClientRect().top - $('wrVerBody').getBoundingClientRect().top - 24 : 0;
  }
  /** Les paragraphes d'une version (was, affichée dans box) que le texte actuel (now) n'a plus, sans regarder les citations ni les numéros des notes : le style les réécrit tous. Tout est différent : rien à montrer en particulier. */
  function lostBlocks(box, was, now) {
    const inner = 'p:not(.image-manquante),h1,h2,h3,h4,h5,h6,li,td,th,figcaption';
    const blocks = root => [...root.querySelectorAll(inner)].filter(el => !el.querySelector(inner));
    const said = doc => {
      const page = document.createElement('template');
      page.innerHTML = doc ? P.toHtmlBody({ title: '', chapters: [{ title: '', doc: P.uncitedDoc(doc) }] }, layout()) : '';
      for (const el of page.content.querySelectorAll('.appel, .retour')) el.replaceWith(el.className === 'appel' ? P.HOLE : '');
      return blocks(page.content).map(el => P.closed(el.textContent).replace(/\s+/g, ' ').trim());
    };
    const kept = new Set(said(now));
    const had = said(was);
    const lost = blocks(box).filter((el, i) => had[i] && !kept.has(had[i]));
    return lost.length < had.filter(Boolean).length ? lost : [];
  }

  /**
   * Remplace le texte du chapitre sans que cela compte comme de l'écriture.
   * json : le texte qui prend la place de celui-ci, ou de quoi le préparer au dernier moment.
   * whole : le chapitre entier vient d'un fichier (la fiche le retient : ses pages sont celles que le plan compte déjà, pas
   *         des pages en plus).
   * at : l'heure de la version que l'on remet. Gardée aujourd'hui, elle ne contient que le travail d'aujourd'hui et ce qui
   *      était là ce matin : la journée redevient ce qu'elle était alors, et une page effacée puis reprise ne compte pas comme
   *      coupée. Plus ancienne, rien de ce qu'elle contient n'a été écrit aujourd'hui, et ce qui l'a été n'y est plus.
   */
  async function replaceText(json, kind, whole = false, at = 0) {
    if (locked && !crew) { toast('Ce texte n\'est pas modifiable ici pour l\'instant.', 'warn'); return false; }
    if (!(await hold())) return false;
    await flush();
    const ch = cur;
    let same = false;
    kept = null;
    await queue(async () => {
      await texts.snapshot(ch.id, kind);
      clearTimeout(saveT); clearTimeout(trackT);
      const was = await texts.load(ch.id);
      const b = kind === 'restore' && was ? await ensureBase(was) : null;
      same = !!b && at > 0 && daysAgo(at) < 1 && at >= (b.t || 0);
      if (b && !same && tracked(ch.id) && (b.a || b.r || b.c)) host.credit(-b.a, -b.r, -b.c, b.d, ch.id);
      setDoc(typeof json === 'function' ? await json() : json);
      dirty = false; pending = same; drift = [];
      const doc = measureNow();
      if (!same) seenPages = lastM.pages;    // rien de ce texte n'est écrit aujourd'hui : le chiffre du jour, en bas, ne le compte pas non plus
      afresh(doc, lastM.words, kind === 'restore');
      await texts.save(ch.id, { doc, w: lastM.words, c: lastM.chars, title: ch.title });
      if (crew) ground = P.cleanDoc(doc);
      if (!same) await ensureBase(await texts.load(ch.id), true);
      if (whole) await texts.patch(ch.id, { imp: true });
      brought = 0;
      wiped = null;
      typed = typedHere(await texts.load(ch.id));
    });
    if (same) await queue(track);
    const had = planPages(ch);
    if (tracking() && undecided(ch.id) && ((whole && alike(had, lastM.pages)) || Math.abs(had - lastM.pages) <= Math.max(1, lastM.pages * 0.2))) { conf().own[ch.id] = true; host.saveConf(); }
    if (owned(ch)) applyPlan(ch, lastM);
    banner(); paint(); paintSave();
    pushNow(ch.id);
    recheck(true);
    return true;
  }

  /* ---------- import ---------- */
  let imported = null;
  let impCh = '';             // le texte où l'on importe ; '' depuis « Mes textes » : un nouveau texte, ou plusieurs
  function showImport(ch) {
    impCh = ch ? ch.id : '';
    imported = null;
    $('wrImpFile').value = '';
    $('wrImpStep2').classList.add('hidden');
    $('wrImpDoc').classList.toggle('hidden', !!host.linked());       // déjà suivi : il n'y a rien à proposer
    $('wrImpGo').disabled = true;
    openModal('wrImpModal');
  }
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
    imported = { one, parts, images: r.images || [], zotero: r.zotero || null, plan: null, title: one.title || name.replace(/\.[a-z0-9]+$/i, '').replace(/[_\s]+/g, ' ').trim() || 'Texte importé' };
    const lost = r.lost.images || 0;
    const imgs = imported.images.length;
    $('wrImpInfo').innerHTML = `<strong>${esc(name)}</strong> : ${plural(P.count(one.doc).words, 'mot')}${imgs ? `, ${plural(imgs, 'image')}` : ''}.${lost ? ` ${lost > 1 ? `${lost} images ne peuvent` : 'Une image ne peut'} pas être reprise${lost > 1 ? 's' : ''} : format que les navigateurs ne lisent pas.` : ''}${r.lost.gdocs ? ' Ce document vient de Google Docs : ses citations Zotero sont devenues du texte ordinaire.' : ''}`;
    // Plusieurs chapitres dans le fichier : chacun trouve le sien dans le plan, d'après son titre
    const named = parts.filter(p => p.title);
    const opt = (value, title, more = '', on = false) => `<label class="wr-opt"><input type="radio" name="wrImpMode" value="${value}"${on ? ' checked' : ''} /> <span><strong>${title}</strong>${more ? `<span class="wr-opt-d">${more}</span>` : ''}</span></label>`;
    let html = '';
    if (named.length >= 2) {
      const taken = new Set();
      const blank = host.blank();
      imported.plan = parts.map((p, i) => {
        const title = p.title || HEAD_PAGES;      // page de titre, résumé, remerciements… : ce qui précède le premier chapitre
        let best = null;
        let score = 0.6;
        // (le texte ouvert d'office et encore vide ne compte pas : l'import prend sa place)
        for (const ch of blank ? [] : host.chapters()) { if (taken.has(ch.id)) continue; const sc = titleScore(title, ch.title); if (sc > score) { best = ch; score = sc; } }
        if (best) taken.add(best.id);
        // Titre de l'ouvrage, sommaire, bibliographie… : un plan déjà fait n'en a pas voulu, l'import ne les y met pas sans qu'on le demande
        const side = !best && (!p.title || isSidePart(title) || (i === 0 && P.count(p.doc).words < 60));
        return { part: p, title, to: best ? best.id : null, side, none: !!best && Passages.isEmptyDoc(p.doc) };       // none : rien à en reprendre, et rien à effacer ici
      });
      const known = imported.plan.some(x => x.to);
      const where = x => {
        if (x.none) return 'sans texte dans ce fichier';
        if (x.to) { const t = chapterOf(x.to).title; return t === x.part.title ? '' : `dans «&nbsp;${esc(t)}&nbsp;»`; }
        return known && x.side ? `pas dans ${our} plan` : blank ? '' : crew ? 'nouvelle partie' : 'nouveau chapitre';
      };
      html = opt('split', `Un texte par ${crew ? 'partie' : 'chapitre'}`, '', true)
        + `<ul class="wr-parts" id="wrImpParts" aria-label="${crew ? 'Parties' : 'Chapitres'} à importer">${imported.plan.map((x, i) => `<li><label><input type="checkbox" value="${i}"${x.none ? ' disabled' : known && x.side ? '' : ' checked'} /> <span>${esc(x.part.title || HEAD_PAGES)}${where(x) ? ` <small>${where(x)}</small>` : ''}</span></label></li>`).join('')}</ul>`;
    }
    const ch = host.blank() ? null : chapterOf(impCh);
    if (ch) html += opt('replace', `Remplacer le texte de «&nbsp;${esc(ch.title)}&nbsp;»`, 'Le texte actuel est d\'abord gardé dans les versions.', !html) + opt('append', `Ajouter à la fin de «&nbsp;${esc(ch.title)}&nbsp;»`);
    else html += opt('new', `En faire un nouveau texte : «&nbsp;${esc(imported.title)}&nbsp;»`, `Il s'ajoute à la fin de ${our} plan.`, !html);
    $('wrImpModes').innerHTML = html;
    // Les pages venaient d'un document relu : une fois son texte ici, c'est ici qu'on compte, sauf avis contraire
    const doc = !tracking() ? host.linked() : '';
    $('wrImpSrcRow').classList.toggle('hidden', !doc);
    $('wrImpSrc').checked = true;
    if (doc) $('wrImpSrcD').textContent = `Votre document « ${doc} » ne sera plus relu.`;
    $('wrImpDoc').classList.add('hidden');
    $('wrImpStep2').classList.remove('hidden');
    $('wrImpGo').disabled = false;
  }

  /** Les images du fichier entrent dans celles de la personne. Celles que le navigateur ne sait pas lire quittent le texte ; renvoie leur nombre. */
  async function takeImages(list, docs) {
    const bad = new Set();
    for (const { id, bytes, type } of list) {
      try { followImage(await images.add(new Blob([bytes], { type }), id)); } catch (e) { console.warn('Images : import', e); bad.add(id); }
    }
    if (bad.size) for (const d of docs) d.content = d.content.filter(n => !(n.type === 'figure' && bad.has(n.attrs.id)));
    return bad.size;
  }

  /** Les références des citations d'un texte enregistré. */
  const refsOf = n => [...(n.marks || []).filter(m => m.type === 'cite').map(m => m.attrs.csl), ...(n.content || []).flatMap(refsOf)];
  /** « 12 citations Zotero reprises. » : elles restent vivantes, et le message le dit. Chaque citation importée a sa propre référence. */
  function citesKept(docs) {
    const all = [...new Set(docs.flatMap(refsOf))];
    if (!all.length) return '';
    return ` ${plural(all.length, 'citation')}${all.every(c => c.includes('zotero.org/')) ? ' Zotero' : ''} reprise${all.length > 1 ? 's' : ''}.${(conf().cite || {}).style ? ' La bibliographie sera refaite à l\'export.' : ''}`;
  }
  async function applyImport() {
    if (!imported) return;
    const imp = imported;
    const mode = (document.querySelector('input[name="wrImpMode"]:checked') || {}).value || 'new';
    const home = place === 'text' && cur ? cur.id : '';
    const picked = new Set([...document.querySelectorAll('#wrImpParts input:checked')].map(i => Number(i.value)));
    if (mode === 'split' && !picked.size) { toast(`Cochez au moins un${crew ? 'e partie' : ' chapitre'} à importer.`, 'warn'); return; }
    if (imp.plan) imp.plan = imp.plan.filter((x, i) => picked.has(i));
    imported = null;
    closeModal('wrImpModal');
    // Apporter son texte ici, c'est y travailler : le suivi vient de l'éditeur (avec un document lié, la case le demande)
    if (!tracking() && (host.linked() ? $('wrImpSrc').checked : conf().on === null)) { conf().on = true; conf().asked = true; host.moved(); host.saveConf(); }
    if (imp.images.length) toast('Import en cours…', '', { key: 'wr-imp', duration: 60000 });
    const docs = mode === 'split' ? imp.plan.map(x => x.part.doc) : [imp.one.doc];
    const bad = await takeImages(imp.images, docs);
    const said = (text, ok = 'success') => toast(`${text}${citesKept(docs)}${bad ? ` ${plural(bad, 'image')} non reprise${bad > 1 ? 's' : ''}.` : ''} Rien n'est compté comme écrit aujourd'hui.`, ok, { key: 'wr-imp', duration: 8000 });
    // Le style de citation du fichier : l'export le redit à Zotero, qui sans cela le demanderait dans Word
    if (imp.zotero) {
      conf().cite = { ...conf().cite, word: imp.zotero };
      host.saveConf();
      await loadSources().then(s => s.adopt(imp.zotero)).catch(e => console.warn('Import : style de citation', e));       // le sien, si c'est l'un des nôtres et qu'aucun n'est choisi
    }
    const spare = !host.blank() && imp.plan ? new Set(imp.plan.filter(x => x.side)) : new Set();      // sommaire, bibliographie… gardés : ils ne réclament pas de pages en plus
    const blank = host.blank();
    const was = host.planned();
    const add = (...what) => { host.dropBlank(); return host.addChapter(...what); };
    // Des chapitres de plus font un plan plus long : on dit de combien
    const grown = n => (blank || !n ? '' : ` ${crew ? (n > 1 ? `${n} parties ajoutées` : 'Une partie ajoutée') : n > 1 ? `${n} chapitres ajoutés` : 'Un chapitre ajouté'} à ${our} plan${host.planned() > was ? ` : ${plural(host.planned(), 'page')} prévues en tout, au lieu de ${fmtInt(was)}` : ''}.`);
    if (mode === 'split') {
      let n = 0;
      let fresh = 0;
      const made = [];
      const missed = [];
      for (const x of imp.plan) {
        const id = x.to || add(x.title, null, !x.part.title);
        if (!id) continue;
        unlocked.add(id);                                          // importer dans la partie de quelqu'un d'autre, c'est vouloir y écrire
        await openChapter(id);
        if (!cur || cur.id !== id || !(await replaceText(P.cleanDoc(x.part.doc), 'import', true))) { missed.push(titleOf(id) || x.title); continue; }      // ouvert dans un autre onglet, ou quelqu'un y écrit : laissé tel quel
        made.push(id);
        if (!x.to) fresh++;
        if (spare.has(x)) host.aim(id, lastM.pages);
        n++;
      }
      if (blank) host.aims(made);
      if (home && chapterOf(home)) await openChapter(home); else await showLibrary();
      said(`${plural(n, 'texte')} importé${n > 1 ? 's' : ''}.${grown(fresh)}${crew && missed.length ? ` « ${short(missed[0])} »${missed.length > 1 ? ` et ${plural(missed.length - 1, 'autre')} restent tels quels` : ' reste tel quel'} : quelqu'un y écrit.` : ''}`);
      return;
    }
    const id = mode === 'new' ? add(imp.title) : impCh;
    if (!id) return;
    unlocked.add(id);
    if (home !== id || locked === 'part') await openChapter(id);
    if (!cur || cur.id !== id) return;
    const doc = mode === 'append' ? { type: 'doc', content: [...docJSON().content, ...imp.one.doc.content] } : imp.one.doc;
    if (!(await replaceText(P.cleanDoc(doc), 'import', mode !== 'append'))) return;
    if (blank && mode === 'new') host.aims([id]);
    said(`Texte importé.${grown(mode === 'new' ? 1 : 0)}`);
  }

  /* ---------- export ---------- */
  let expCh = '';             // le texte que propose la fenêtre « Exporter » ; '' : tous les textes seulement
  let expTo = '';             // ce qu'on vient y faire : 'send' (envoyer à quelqu'un), 'print' (imprimer) ; '' : exporter, dans le format qu'on veut
  let expCites = [];          // les textes dont la bibliographie partira avec eux
  let expNotes = [];          // les textes qui ont des notes de bas de page
  let expBusy = false;        // un fichier se prépare
  const expOne = () => (document.querySelector('input[name="wrExpScope"]:checked') || {}).value === 'one';
  /** Ce que contiendra le fichier, selon ce qui est choisi : un texte, ou tous, avec leur page de titre. */
  const exportWhat = () => {
    const one = expOne();
    const cover = !one && $('wrExpCover').checked;
    $('wrExpAll').classList.toggle('hidden', one);
    $('wrExpFront').classList.toggle('hidden', !cover);
    $('wrExpFrontT').textContent = [host.bookTitle(), host.author()].filter(Boolean).join(', ') || 'Titre et nom';
    $('wrExpWord').textContent = `Images, tableaux, notes de bas de page${expCites.some(id => !one || id === expCh) ? ', bibliographie' : ''} et numéros de page compris`;
    $('wrExpPdf').textContent = `Choisissez «\u00A0Enregistrer au format PDF\u00A0»\u00A0; ${cover ? `notes en fin de ${crew ? 'partie' : 'chapitre'}, sommaire sans numéros de page` : `les notes sont regroupées en fin de ${crew ? 'partie' : 'chapitre'}`}`;
    $('wrExpHow').textContent = expTo === 'send' ? 'Un fichier Word, à joindre à un message.'
      : expTo === 'print' ? [expNotes.some(id => !one || id === expCh) ? `Les notes seront en fin de ${crew ? 'partie' : 'chapitre'}.` : '', cover ? 'Le sommaire sera sans numéros de page.' : ''].join(' ').trim() : '';
  };
  /** to : « Envoyer à quelqu'un » et « Imprimer » ouvrent la même fenêtre, sans les formats ; avec un seul texte, il n'y a rien à y choisir. */
  async function showExport(ch, to = '') {
    expCh = ch ? ch.id : '';
    expTo = to;
    $('wrExpWhat').classList.toggle('hidden', !ch);
    $('wrExpOne').textContent = ch ? ch.title : '';
    for (const i of document.querySelectorAll('input[name="wrExpScope"]')) i.checked = i.value === (ch ? 'one' : 'all');
    if (to && ch && host.chapters().length === 1) { ACTIONS.exportGo(); return; }
    $('wrExpH').textContent = { send: 'Envoyer à quelqu\'un', print: 'Imprimer' }[to] || 'Exporter';
    for (const id of ['wrExpForms', 'wrExpMore']) $(id).classList.toggle('hidden', !!to);
    $('wrExpGo').classList.toggle('hidden', !to);
    $('wrExpGo').textContent = to === 'print' ? 'Imprimer' : canPass('docx') ? 'Envoyer' : 'Télécharger';
    $('wrExpMore').open = false;
    $('wrExpMiss').textContent = '';
    $('wrExpTodo').checked = false;
    $('wrExpTodoRow').classList.add('hidden');
    $('wrExpTitle').value = host.bookTitle();
    $('wrExpTitle').placeholder = host.bookName();
    $('wrExpName').maxLength = crew ? 200 : 80;                  // un groupe signe de tous ses prénoms
    $('wrExpName').value = host.author();
    $('wrExpLine').value = conf().cover.line;
    $('wrExpLine').placeholder = host.coverEx();
    $('wrExpFront').open = !host.bookTitle() || !host.author();
    $('wrExpCover').checked = !!conf().cover.on;
    expCites = [];
    expNotes = [];
    exportWhat();
    openModal('wrExpModal');
    await gather();
    // Les parties du plan qui n'ont pas de texte ici : on le dit avant, pour ne pas envoyer dix pages en croyant en envoyer trente
    const all = await texts.all();
    const has = c => (cur && cur.id === c.id ? !!lastM && !lastM.empty : filled(all.get(c.id)));
    const none = host.chapters().filter(c => !has(c)).map(c => `« ${c.title} »`);
    // Page de titre et sommaire dès deux textes ; un document importé avec ses pages de début a déjà la sienne
    if (conf().cover.on === null) { $('wrExpCover').checked = host.chapters().length - none.length > 1 && !host.chapters().some(c => c.title === HEAD_PAGES && has(c)); exportWhat(); }
    $('wrExpTodoRow').classList.toggle('hidden', !none.length || none.length === host.chapters().length);
    $('wrExpMiss').textContent = !none.length || none.length === host.chapters().length ? ''
      : none.length === 1 ? `${none[0]} n'a pas encore de texte ici, et n'y sera pas.`
      : `Sans texte ici, ${none.length <= 3 ? `${none.slice(0, -1).join(', ')} et ${none[none.length - 1]}` : `${none[0]} et ${none.length - 1} autres parties`} n'y seront pas.`;
    const those = test => host.chapters().map(c => [c.id, cur && cur.id === c.id && !locked ? docJSON() : (all.get(c.id) || {}).doc]).filter(([, doc]) => doc && test(doc)).map(([id]) => id);
    if (to === 'print') expNotes = those(doc => P.paras(doc).some(p => P.plain(p.node)[1].length));
    if ((conf().cite || {}).style) expCites = those(doc => refsOf(doc).length);
    exportWhat();
  }
  const withImages = async book => ({ ...book, images: await images.many(book.chapters.flatMap(c => P.imagesOf(c.doc))) });
  /**
   * Un texte (id), ou tout le manuscrit. Le texte ouvert est pris à l'écran : même un appareil qui refuse d'enregistrer le laisse sortir.
   * Un style de citation est choisi : toutes les citations le prennent, avec leur bibliographie (sources.js) ; said, list : ce qu'il y a à en dire.
   * todo : les parties encore sans texte y sont nommées, « À écrire ».
   */
  async function bookOf(id, todo = false) {
    if (cur) await flush();
    if (moves().length) await Promise.race([followPlan(), new Promise(r => setTimeout(r, 4000))]);
    await gather();
    const all = await texts.all();
    const docOf = x => (cur && cur.id === x && !locked ? docJSON() : (all.get(x) || {}).doc || null);
    const moved = Passages.settleAll(host.chapters(), moves(), docOf);        // un passage que le réseau retient encore est déjà à sa place dans le fichier
    let chapters = [];
    for (const ch of id ? [chapterOf(id)] : host.chapters()) {
      if (!ch) continue;
      const doc = (moved.has(ch.id) ? moved.get(ch.id) : docOf(ch.id)) || P.emptyDoc();
      chapters.push({ title: ch.title, doc: P.withPlanTitles(P.cleanDoc(doc), subsOf(ch, [])) });
    }
    const { style, word } = conf().cite || {};
    let more = { zotero: word || null, said: '' };
    if (style) {
      let wait = null;
      const slow = setTimeout(() => { wait = toast('Mise en forme de vos citations…', '', { duration: 20000 }); }, 600);
      try { ({ chapters, ...more } = await (await loadSources()).forExport(chapters)); } catch (e) { console.warn('Export : citations', e); }
      clearTimeout(slow);
      if (wait) wait.remove();
    }
    const written = c => filled({ w: P.count(c.doc).words, doc: c.doc });
    const blank = c => ({ title: c.title, todo: true, doc: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: P.TODO }] }] } });
    return withImages({ title: id ? '' : host.bookTitle(), chapters: todo ? chapters.map(c => (written(c) ? c : blank(c))) : chapters.filter(written), ...more });
  }

  /** Les polices d'un manuscrit sont là avant l'impression (elles ne se chargent d'elles-mêmes que lorsqu'on les voit). */
  function fontsReady(book) {
    const names = new Set([layout().font, ...[...JSON.stringify(book.chapters).matchAll(/"type":"font","attrs":\{"name":"([^"]+)"/g)].map(m => m[1])]);
    const all = [...names].flatMap(n => ['', 'bold ', 'italic '].map(st => document.fonts.load(`${st}12px "${n}"`).catch(() => {})));
    return Promise.race([Promise.all(all), new Promise(r => setTimeout(r, 2500))]);
  }

  async function exportAs(fmt) {
    const id = expOne() ? expCh : '';
    const cover = !id && $('wrExpCover').checked;
    const book = await bookOf(id, !id && $('wrExpTodo').checked);
    if (!book.chapters.some(c => !c.todo)) { toast(`Il n'y a pas encore de texte à ${{ send: 'envoyer', print: 'imprimer' }[expTo] || 'exporter'}.`, ''); return; }
    const name = id ? chapterOf(id).title : host.bookTitle() || host.bookName();       // sans titre : « Mon memoire.docx »
    if (cover && !book.title) book.title = host.bookName();       // « Mon rapport » : une page de titre ne porte pas qu'une date
    if (cover) book.cover = { line: conf().cover.line.trim(), date: core.frDate(host.today(), { day: 'numeric', month: 'long', year: 'numeric' }) };
    else if (fmt !== 'md' && fmt !== 'txt') Object.assign(book, { name: book.title, title: '' });        // sans page de titre, il reste dans les propriétés du fichier
    book.author = host.author();
    if (fmt === 'print') {
      closeModal('wrExpModal');
      let box = $('wrPrint');
      if (!box) { box = document.createElement('div'); box.id = 'wrPrint'; document.body.appendChild(box); }
      box.innerHTML = `<style>${P.sheetCss(layout(), '#wrPrint')}</style>${P.toHtmlBody(book, layout())}`;
      document.body.classList.add('wr-printing');
      const done = () => { document.body.classList.remove('wr-printing'); box.innerHTML = ''; window.removeEventListener('afterprint', done); };
      window.addEventListener('afterprint', done);
      await Promise.all([fontsReady(book), ...[...box.querySelectorAll('img')].map(i => i.decode().catch(() => {}))]);
      if (book.said) toast(book.said, 'warn', { duration: 9000 });
      host.onPaper(name);
      window.print();
      return;
    }
    if (await saveFile(fmt, book, name, expTo === 'send')) closeModal('wrExpModal');
  }
  const barred = new Set();   // les formats que ce téléphone a refusés : Chrome, sur Android, ne prend ni les .docx ni les .md, et ne le dit qu'après coup
  /** Un fichier peut-il partir d'ici par le menu d'envoi ? Celui d'un ordinateur ne sert à rien : le fichier s'y joint à un message. */
  const canPass = fmt => { try { return !barred.has(fmt) && touch() && navigator.canShare({ files: [new File(['.'], `a.${fmt}`)] }); } catch { return false; } };
  /** Ouvre le menu d'envoi. 'sent' : parti ; 'kept' : refermé sans envoyer ; '' : refusé. */
  async function pass(fmt, file) {
    try { await navigator.share({ files: [file] }); return 'sent'; } catch (e) {
      if (e && e.name === 'AbortError') return 'kept';
      barred.add(fmt);
      return '';
    }
  }
  /** Le fichier est téléchargé ; send : il part par le menu d'envoi, si ce téléphone le veut bien. Renvoie false quand on a refermé ce menu. */
  async function saveFile(fmt, book, name, send = false) {
    const [type, body] = {
      docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', () => P.toDocx({ zotero: (conf().cite || {}).word, ...book }, layout())],
      md: ['text/markdown;charset=utf-8', () => P.toMarkdown(book)],
      txt: ['text/plain;charset=utf-8', () => P.toText(book)],
      html: ['text/html;charset=utf-8', () => P.toHtml(book, layout())],
    }[fmt];
    const file = P.fileName(name, fmt);
    const blob = new Blob([await body()], { type });
    const said = book.said || book.list || '';
    // Dans un long texte, les coupes de page de Word ne tombent pas toutes comme ici : quelques numéros du sommaire peuvent être faux d'une page
    const fresh = fmt === 'docx' && book.cover && book.chapters.reduce((n, c) => n + P.count(c.doc).words, 0) > 5000
      ? 'Avant de rendre, dans Word\u00A0: clic droit sur le sommaire, puis « Mettre à jour les champs ».' : '';
    const more = [said, fresh].filter(Boolean).join(' ');
    const tone = book.said ? 'warn' : 'success';
    const parcel = canPass(fmt) ? new File([blob], file, { type }) : null;
    // Ce menu ne s'ouvre que juste après un geste : un fichier long à faire est téléchargé, et un second geste l'envoie
    if (send && parcel && (!navigator.userActivation || navigator.userActivation.isActive)) {
      const how = await pass(fmt, parcel);
      if (how === 'sent' && said) toast(said, tone, { duration: 10000 });
      if (how) return how === 'sent';
    }
    ui.downloadBlob(blob, file);
    // Sur un téléphone, un fichier téléchargé se perd : on dit où il est, et on propose de l'envoyer tout de suite
    const there = `« ${file} » est dans vos téléchargements.`;
    const join = `${there} Joignez-le à un message.`;
    if (canPass(fmt)) toast(`${there}${more && ` ${more}`}`, tone, { duration: 12000, action: { label: 'L\'envoyer', fn: async () => { if (!await pass(fmt, parcel)) toast(join, '', { duration: 10000 }); } } });
    else toast(`${send ? join : there}${more && ` ${more}`}`, tone, { duration: more.length > 30 || send ? 10000 : 6000 });
    return true;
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
    // Des mots ont leur propre police ou leur propre taille : ils la gardent, sauf si on le demande
    const { doc } = view.state;
    const own = !!cur && !locked && [M.font, M.size].some(m => doc.rangeHasMark(0, doc.content.size, m));
    $('wrLayAllRow').classList.toggle('hidden', !own);
    $('wrLayAll').checked = false;
    openModal('wrLayModal');
  }
  async function saveLayout() {
    const before = JSON.stringify(layout());
    const typoBefore = conf().typo !== false;
    conf().layout = P.cleanLayout({ font: $('wrLayFont').value, size: Number($('wrLaySize').value), line: Number($('wrLayLine').value), margin: Number($('wrLayMargin').value), para: $('wrLayPara').value, align: $('wrLayAlign').checked ? 'justify' : 'left' }, host.kind());
    conf().typo = $('wrLayTypo').checked;
    host.saveConf();
    closeModal('wrLayModal');
    if ($('wrLayAll').checked) { const { tr, doc } = view.state; view.dispatch(tr.removeMark(0, doc.content.size, M.font).removeMark(0, doc.content.size, M.size)); }
    if (typoBefore !== conf().typo) setDoc(docJSON());
    if (before === JSON.stringify(layout())) return;
    applyLayout();
    await relayout();
    toast(`Mise en page appliquée, ${ours} pages sont recomptées.`, 'success', { duration: 7000 });
  }

  /** La mise en page a changé : les pages de tous les chapitres suivent ; le journal, lui, ne bouge pas (pas un mot n'a été écrit). */
  async function relayout() {
    applyLayout();
    measureNow();               // la mesure en mémoire datait de l'ancienne mise en page : le suivi ne doit pas s'en servir
    if (drift.length) dirty = true;        // leur écart a été mesuré avec l'ancienne : il rejoint le repère du jour avant que celui-ci soit refait
    await flush();
    const ch = cur;
    await queue(async () => {
      const rec = ch ? await texts.load(ch.id) : null;
      if (rec && rec.base && rec.base.d === host.today()) await rebaseLayout(rec.base, rec);
    });
    if (crew) { await gather(); await host.fresh(); }
    const ms = await measureAll();
    for (const c of host.chapters()) { const m = ms.get(c.id); if (m && owned(c)) applyPlan(c, m); }
    if (cur && ch && cur.id === ch.id && lastM) seenPages = lastM.pages;
    paint();
  }

  /** L'état de l'appli a changé sous l'éditeur (un autre appareil, un réglage) : l'écran se remet d'accord. */
  function refresh() {
    if (!view || !shown || !place) return;
    const account = vault() === 'account';
    if (account !== (texts.mode === 'account')) {
      images.setMode(account ? 'account' : 'device');
      texts.setMode(account ? 'account' : 'device').then(() => { if (account && cur) texts.watch(cur.id, onRemote); else texts.stopWatch(); }).catch(e => console.warn('Écrire :', e));
    }
    followSoon();
    if (place === 'lib') { if (libKey !== libraryKey()) showLibrary(true); return; }
    if (!cur || !chapterOf(cur.id)) {                                                    // le chapitre ouvert a quitté le plan
      if (crew && cur) toast(`« ${short(cur.title)} » vient d'être retirée de notre plan. Son texte est gardé, au bas de cette page.`, '', { key: 'wr-take', duration: 9000 });
      showLibrary();
      return;
    }
    const ch = chapterOf(cur.id);
    if (ch !== cur) { cur = ch; }                                                        // même chapitre, objet du plan renouvelé
    if ($('wrTitle').textContent !== cur.title) { $('wrChapT').textContent = cur.title; $('wrTitle').textContent = cur.title; lastM = null; }
    if (paintedLk !== layoutKey()) {
      lastM = null;
      if (crew) { applyLayout(); measureNow(); seenPages = lastM.pages; } else relayout();        // qui a choisi cette mise en page a déjà recompté le plan
    }
    if (partsOf(cur.id).some(s => s.was && s.was !== s.title)) meetPlan();
    // L'ordre du plan, ou le style choisi sur un autre appareil : les numéros suivent
    const order = JSON.stringify([(conf().cite || {}).style, host.chapters().map(c => c.id)]);
    if (citeOrder !== order) { citeOrder = order; recheck(true); }
    banner(); paint();
  }

  /** Reste-t-il à dire où le texte est gardé ? Retenu sur cet appareil jusqu'à ce qu'on ait répondu. */
  const toldKey = `jdb_wr_tell_${space}`;
  const untold = () => { try { return localStorage.getItem(toldKey) === '1'; } catch { return false; } };
  function tell(due) { try { if (due || crew) localStorage.setItem(toldKey, due ? '1' : '0'); else localStorage.removeItem(toldKey); } catch { /* ignoré */ } }        // à plusieurs, « 0 » : c'est dit
  function showStore() {
    const pick = conf().store || 'account';
    document.querySelectorAll('input[name="wrStore"]').forEach(i => { i.checked = i.value === pick; });
    openModal('wrStoreModal');
  }
  async function saveStore() {
    const c = conf();
    const next = (document.querySelector('input[name="wrStore"]:checked') || {}).value === 'device' ? 'device' : 'account';
    const prev = c.store;
    c.store = next;
    c.dev = host.dev;
    host.saveConf();
    tell(false);
    closeModal('wrStoreModal');
    if (place === 'text') banner();
    images.setMode(next);
    host.zotero().then(z => z.keepInAccount()).catch(e => console.warn('Zotero :', e.message));      // sa clé suit les textes
    if (next === 'account') {
      await texts.setMode('account', { all: prev !== 'account' });
      synced = false;
      if (prev !== 'account' && cur && place === 'text') await openChapter(cur.id); else syncAll();
      await texts.persist();
      if (prev) toast(host.online() ? 'Vos textes sont maintenant gardés dans votre compte, en plus de cet appareil.' : 'Vos textes partiront vers votre compte dès le retour du réseau.', 'success');
    } else {
      await texts.setMode('device');
      texts.stopWatch();
      // Un seul message, conseil compris : deux de suite se remplaceraient l'un l'autre
      const care = (await texts.persist()) ? '' : ' Pensez à exporter régulièrement : un navigateur peut effacer ce qu\'il garde quand la place manque ou après une longue absence.';
      const say = (msg, type) => toast(msg + care, type, care ? { duration: 9000 } : {});
      if (prev === 'account' && confirm('Retirer aussi vos textes de votre compte ?\n\nIls restent sur cet appareil. Sur vos autres appareils, ils ne seront plus mis à jour.')) {
        try { await texts.wipeCloud(); await images.wipeCloud(); say('Vos textes ont été retirés de votre compte. Ils restent sur cet appareil.', 'success'); } catch { toast('Vos textes n\'ont pas pu être retirés du compte pour l\'instant. Réessayez en ligne.', 'warn'); }
      } else if (prev) say('Vos textes restent sur cet appareil seulement.', '');
    }
    if (place === 'lib') showLibrary(true); else banner();
  }

  /* ---------- d'où viennent les pages du plan ---------- */
  function showSource() {
    const doc = host.linked();
    const nous = !!crew;
    const now = tracking() ? 'here' : doc ? 'doc' : 'hand';
    const opt = (value, title, more) => `<label class="wr-opt"><input type="radio" name="wrSrc" value="${value}"${value === now ? ' checked' : ''} /> <span><strong>${title}</strong><span class="wr-opt-d">${more}</span></span></label>`;
    $('wrSrcOpts').innerHTML = opt('here', nous ? 'Ce que nous écrivons ici' : 'Ce que j\'écris ici', `Mots et pages sont comptés pendant que vous écrivez.${doc && now !== 'here' ? ' Votre document ne sera plus relu.' : ''}`)
      + opt('doc', doc ? `${nous ? 'Notre' : 'Mon'} document «&nbsp;${esc(doc)}&nbsp;»` : nous ? 'Un document commun, écrit ailleurs' : 'Un document que j\'écris ailleurs', nous ? 'Google Docs, Dropbox… Le Journal le relit et met nos pages à jour.' : 'Word, Google Docs, LibreOffice, LaTeX… Le Journal le relit et met vos pages à jour.')
      + (doc ? '' : opt('hand', nous ? 'Ce que nous notons à la main' : 'Ce que je note à la main', 'Avec le bouton «&nbsp;+ 1 page&nbsp;» de la page d\'accueil.'));
    openModal('wrSrcModal');
  }
  /** Les pages se comptent maintenant ici : un texte qui est déjà son chapitre est compté tel quel, sans question et sans rien porter au journal. */
  async function adopt() {
    const ms = await measureAll();
    for (const ch of host.chapters()) {
      const m = ms.get(ch.id);
      if (!m || m.empty || !undecided(ch.id)) continue;
      const rec = await texts.load(ch.id);
      if (!rec) continue;
      if (typedHere(rec)) { begin(ch, rec); await tally(rec); continue; }
      const had = planPages(ch);
      if (!(Math.abs(had - m.pages) <= 0.15 || (rec.imp ? alike(had, m.pages) : had < 0.05))) continue;       // un texte d'un autre jour et des pages écrites ailleurs : c'est à la personne de dire s'ils s'ajoutent
      await ensureBase(rec, true);
      conf().own[ch.id] = true;
      applyPlan(ch, m);
    }
    host.saveConf();
  }
  async function setSource(here) {
    if (crew) {                                      // l'appli ferme alors l'éditeur : un groupe n'a qu'une source
      if (here) return;
      await flush();
      conf().on = false;
      conf().asked = true;
      host.moved();
      host.saveConf();
      toast('Les textes écrits ici restent gardés avec le groupe.', '', { key: 'wr-src', duration: 7000 });
      return;
    }
    if (here === tracking() && conf().on !== null) return;
    conf().on = here;
    conf().asked = true;
    host.moved();
    if (here) { await flush(); await queue(adopt); }
    toast(here ? 'Le Journal suit maintenant ce que vous écrivez ici.' : 'Votre suivi reste comme avant. Vous pouvez écrire ici librement : rien n\'est compté.', here ? 'success' : '', { duration: 7000 });
    host.saveConf();
    if (cur) {
      await queue(async () => { const rec = await texts.load(cur.id); if (rec && !typedHere(rec)) await ensureBase(rec, true); });
      pending = true;
      queue(track);
    }
    if (place === 'lib') showLibrary(true); else { banner(); paint(); }
  }

  /* ---------- actions (boutons de l'écran) ---------- */
  let menuCh = null;          // le texte dont on a ouvert le petit menu, dans « Mes textes »
  const pick = i => host.chapters()[Number(i)] || null;
  const ACTIONS = {
    retry: () => openChapter(cur.id, true),
    save: saveAll,
    library: () => showLibrary(),
    open: i => { const ch = pick(i); bar.close(); if (ch && !(place === 'text' && cur && ch.id === cur.id)) openChapter(ch.id); },
    clock: () => { bar.close(); host.clock(); },
    resume: async () => openChapter((latest(await texts.all()) || host.chapters()[0]).id),
    last: () => openChapter(lastOpen()),                          // le bouton « Suivant » du navigateur
    goto: k => {
      const h = headings()[Number(k)];
      bar.close();
      if (!h) return;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, h.pos + 1)));
      ready();
      bring(0);
    },
    part: id => {                                                  // le passage d'une sous-partie, depuis le plan
      const h = place === 'text' && !locked ? heads().find(x => x.to === id) : null;
      if (!h) return;
      if (looking()) flip(true);
      const next = view.state.doc.nodeAt(h.pos + h.node.nodeSize);           // au début de son texte ; à la fin du titre s'il n'y en a pas
      const at = next && next.isTextblock && next.type !== N.heading ? h.pos + h.node.nodeSize + 1 : h.pos + h.node.nodeSize - 1;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, at)));
      ready();
      bring(.15);                                                  // le titre reste en vue au-dessus
    },
    rename: async () => {
      const ch = place === 'lib' ? menuCh : cur;
      bar.close();
      closeModal('wrTextModal');
      const title = ch && await ask({ title: 'Renommer ce texte', value: ch.title, hint: `Son titre change aussi dans ${our} plan.` });
      if (!title || !host.renameChapter(ch.id, title)) return;
      if (cur && cur.id === ch.id) { $('wrChapT').textContent = title; $('wrTitle').textContent = title; if (writing()) { dirty = true; queue(saveLocal); } }
      if (place === 'lib') showLibrary(true);
    },
    newText: async () => {
      bar.close();
      const name = nextName();
      const is = await ask({ title: 'Nouveau texte', value: name, hint: `Son titre, à changer quand vous voulez. Il s'ajoute à la fin de ${our} plan.`, ok: 'Commencer', pages: host.likelyPages() });
      if (is === null) return;
      const id = host.addChapter(is ? is.title : name, '', false, false, is ? is.pages : 0);         // un titre effacé : celui qu'on proposait
      if (id) openChapter(id);
    },
    textMenu: async i => {
      menuCh = pick(i);
      if (!menuCh) return;
      const rec = await texts.load(menuCh.id);
      const some = filled(rec);
      $('wrTextH').textContent = menuCh.title;
      for (const el of document.querySelectorAll('#wrTextModal [data-some]')) el.classList.toggle('hidden', !some && !(el.dataset.some === 'vers' && (wipedOf(rec) || (crew && rec && (rec.vers || []).length))));
      const mine = owned(menuCh);
      const hand = planPages(menuCh) - (mine ? textPages(menuCh) : 0);
      $('wrTextOwn').classList.toggle('hidden', !!crew || !some || !counting() || hand < 0.05);
      $('wrTextOwnD').textContent = mine ? `Ce texte, et ${pagesText(hand)} notées à la main` : conf().own[menuCh.id] === false ? 'Ce texte n\'est pas compté' : `Votre plan compte déjà ${pagesText(hand)}`;
      openModal('wrTextModal');
    },
    orphanBack: async i => {
      const r = orphans[Number(i)];
      const id = r && host.addChapter(r.title || 'Texte retrouvé', r.ch);
      if (!id) return;
      await openChapter(id);
      toast(`Ce texte est de nouveau dans ${our} plan.`, 'success');
    },
    orphanDrop: async i => {
      const r = orphans[Number(i)];
      if (r && (chapterOf(r.ch) || moves().some(m => m.from === r.ch))) { showLibrary(true); return; }       // un autre appareil vient de le reprendre au plan, ou d'en attendre un passage
      if (!r || !confirm(`Supprimer définitivement ce texte de ${fmtInt(r.w)} mots et toutes ses versions${crew ? ', pour tout le groupe' : ''} ?\n\n« ${r.title || 'Texte sans titre'} »`)) return;
      // La file avale les erreurs : « null » dit que rien n'a été supprimé (les versions du compte sont restées injoignables)
      const pics = await queue(() => texts.remove(r.ch).catch(e => { console.warn('Suppression du texte :', e); return null; }));
      if (!pics) { toast(`Pour supprimer ce texte${crew ? '' : ' de votre compte'}, il faut une connexion. Réessayez.`, 'warn'); return; }
      cleanImages(pics);
      showLibrary(true);
    },
    find: (on, quiet) => {
      findOpen = on !== false;
      if (findOpen && reader) reader.close(true);
      $('wrFind').classList.toggle('hidden', !findOpen);
      $('wr').classList.toggle('finding', findOpen);
      if (findOpen) { const sel = view.state.doc.textBetween(view.state.selection.from, view.state.selection.to, ' '); if (sel && sel.length < 80) $('wrFindQ').value = sel; applyFind(); $('wrFindQ').focus(); $('wrFindQ').select(); }
      else { $('wrFindQ').value = ''; applyFind(); leaveFind(quiet); }
    },
    relire: what => {                                              // what : 'style' ou 'web', depuis les nombres affichés près du compteur
      if (findOpen) act('find', false, true);
      if (looking()) flip(true);
      return loadReader().then(r => r && r.open(what)).catch(e => { console.warn('Relecture :', e); toast('La relecture n\'a pas pu s\'ouvrir. Vérifiez votre connexion, puis réessayez.', 'warn'); });
    },
    findNext: () => { findNext(view.state, view.dispatch); },
    findPrev: () => { findPrev(view.state, view.dispatch); },
    replaceOne: () => { replaceHere(); },
    replaceAll: () => openSwap(),
    swapWhere: () => { if (swap) paintSwap(); },
    swapPick: (k, on) => { if (!swap) return; if (on) swap.off.delete(Number(k)); else swap.off.add(Number(k)); countSwap(); },
    swapGo: async () => {
      const list = swap ? inQuestion().filter(x => !swap.off.has(x.k)) : [];
      if (!list.length || $('wrRepGo').disabled) return;
      $('wrRepGo').disabled = true;
      const s = planSwap(list);
      swaps = [...swaps.slice(-4), s];
      let why = 'fail';
      await queue(async () => { why = await turnSwap(s, false); });
      if (why) swaps = swaps.filter(x => x !== s);
      closeModal('wrRepModal');
      swap = null;
      if (why === 'again') { if (await openSwap()) toast('Un de ces textes vient de changer : voici la liste à jour.', 'warn'); return; }
      if (why) { toast(SWAP_STOP[why] || SWAP_STOP.fail, 'warn', { duration: 7000 }); return; }
      if (findOpen && cur) applyFind();
      // « Aucun résultat » juste après avoir tout remplacé laisserait croire que rien ne s'est passé
      $('wrFindN').textContent = `${fmtInt(s.n)} remplacé${s.n > 1 ? 's' : ''}`;
      const where = new Set(list.map(x => x.of)).size;
      toast(`${plural(s.n, 'passage')} ${s.n > 1 ? 'remplacés' : 'remplacé'}${where > 1 ? ` dans ${plural(where, 'texte')}` : ''}.`, 'success', { duration: 12000, key: 'wr-swap', action: { label: 'Annuler', fn: () => turnBack(s, true) } });
    },
    note: i => {
      let n = -1;
      let at = -1;
      view.state.doc.descendants((node, pos) => { if (node.type === N.footnote && ++n === Number(i)) at = pos; return at < 0; });
      if (at >= 0 && looking()) flip(true);
      if (at >= 0) { view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, at)).scrollIntoView()); }
    },
    // Sans numéro : le texte ouvert, ou celui du petit menu de « Mes textes »
    history: i => { closeModal('wrTextModal'); const ch = i === undefined ? (place === 'lib' ? menuCh : cur) : pick(i); return ch && showHistory(ch.id); },
    verOpen: openVersion,
    verBack: () => showHistory(ver.ch),
    unwipe: async () => {
      const ch = cur && cur.id;
      const { id } = wiped || {};
      const doc = ch && id ? await versionOf(ch, id) : null;
      if (!doc) { toast('Cette version n\'est pas disponible sur cet appareil pour l\'instant.', 'warn'); return; }
      ver = { ch, id, doc };
      act('verRestore', true);
    },
    wipeOk: async () => {
      if (!cur || !wiped) return;
      await texts.patch(cur.id, { void: wiped.id });
      wiped = null;
      banner();
      ready();
    },
    verRestore: async back => {                                    // back : depuis le bandeau d'un texte vidé
      const { ch, id, doc } = ver;
      if (!doc) return;
      closeModal('wrVerModal');
      if (place !== 'text' || !cur || cur.id !== ch) await openChapter(ch);
      if (!cur || cur.id !== ch) return;
      const { t } = (await texts.versions(ch)).find(v => v.id === id) || { t: 0 };
      const unsure = await reread([...new Set(Passages.idsIn(doc).map(x => Plan.homeOf(host.chapters(), moves(), x)))].filter(x => x && x !== ch));
      let away = [];
      const prepare = async () => { const r = await versionNow(ch, doc, t, unsure); ({ away } = r); return r.doc; };
      if (!cur || cur.id !== ch || !(await replaceText(prepare, 'restore', false, t))) return;
      host.saveConf();
      followSoon(true);
      const [one] = away;
      toast(!one ? (back ? 'Votre texte est revenu.' : 'Version restaurée. Le texte d\'avant est gardé dans les versions.')
        : away.length > 1 ? `Version restaurée. ${away.length} passages restent là où ${our} plan les place.`
          : `Version restaurée. « ${short(titleOf(one))} » ${goal(one) === one ? 'garde son propre texte' : `reste dans « ${short(titleOf(goal(one)))} »`}, comme dans ${our} plan.`, 'success', { duration: 7000 });
    },
    verExport: async () => { if (ver.doc) { const { title } = chapterOf(ver.ch); await saveFile('docx', await withImages({ title: '', author: host.author(), chapters: [{ title, doc: ver.doc }] }), title); } },
    /** « Comment ce texte s'est écrit » : ses versions, sur une feuille à imprimer ou à garder en PDF. */
    verSheet: async () => {
      const { ch } = ver, { title } = chapterOf(ch);
      const [{ rowsOf, sheetOf }, list, rec] = await Promise.all([import('./trace.js'), texts.versions(ch), texts.load(ch)]);
      const said = v => [crew && v.u ? crew.name(v.u) : '', v.n || (/^(cut|restore|import|plan|replace)$/.test(v.k) ? KIND_LABEL[v.k] : '')].filter(Boolean).join(', ');
      const rows = rowsOf(list, filled(rec) ? { t: rec.at, w: rec.w } : null, said);
      const work = host.bookTitle();
      host.sheet(sheetOf({ title, work, name: host.author(), rows, kept: list.length, days: host.daysOn(ch), team: !!crew, today: Date.now() }, esc), `Comment s'est écrit « ${title} »`);
    },
    verName: async () => {
      const { ch, id } = ver;
      const name = id ? await ask({ title: 'Nommer cette version', hint: 'Par exemple « Avant relecture » ou « Version envoyée ».' }) : null;
      if (name === null) return;
      await queue(() => texts.renameVersion(ch, id, name));
      pushNow(ch);
      showHistory(ch);
    },
    verDelete: async () => {
      const { ch, id } = ver;
      if (!id || !confirm(crew ? 'Supprimer cette version pour tout le groupe ? Le texte actuel ne change pas.' : 'Supprimer cette version ? Votre texte actuel ne change pas.')) return;
      const pics = await queue(() => texts.removeVersion(ch, id));
      cleanImages(pics);
      pushNow(ch);
      showHistory(ch);
    },
    import: () => showImport(place === 'text' ? cur : null),
    linkDoc: () => { closeModal('wrImpModal'); host.openDoc(); },
    importHere: () => { closeModal('wrTextModal'); showImport(menuCh); },
    importFile: () => { const f = $('wrImpFile').files[0]; if (f) readImport(f); },
    importGo: applyImport,
    export: (what, to) => { closeModal('wrTextModal'); showExport(what === 'all' ? null : place === 'lib' ? menuCh : cur, to); },
    exportAs,
    exportGo: async () => {
      if (expBusy) return;                           // un second appui, pendant que le fichier se fait
      expBusy = true;
      try { await exportAs(expTo === 'print' ? 'print' : 'docx'); } finally { expBusy = false; }
    },
    exportWhat,
    /** Ce que porte la page de titre. Le titre et le nom sont ceux du projet et du bilan. */
    cover: (what, v) => {
      if (what === 'title') host.retitle(v);
      else if (what === 'name') host.sign(v);
      else { conf().cover = { ...conf().cover, [what]: v }; host.saveConf(); }
      exportWhat();
    },
    layout: showLayout,
    layoutSave: saveLayout,
    store: showStore,
    storeOk: () => { tell(false); banner(); ready(); },
    storeSave: saveStore,
    source: on => { closeModal('wrOwnModal'); return on === undefined ? showSource() : setSource(on === true); },
    sourceSave: async () => {
      const v = (document.querySelector('input[name="wrSrc"]:checked') || {}).value;
      closeModal('wrSrcModal');
      if (v) await setSource(v === 'here');
      if (v === 'doc') host.openDoc();
    },
    /** « Ne pas compter » : ses pages restent notées à la main, et l'éditeur n'est qu'un endroit où écrire. */
    leave: async id => {
      await queue(async () => {
        const ch = chapterOf(id);
        if (ch && owned(ch)) await uncount(ch);
        conf().own[id] = null;
        conf().on = false;
        conf().asked = true;
        host.saveConf();
      });
      if (place === 'lib') showLibrary(true); else { banner(); paint(); ready(); }
      toast('Vos pages restent notées à la main. Vous pouvez écrire ici librement : rien n\'est compté.', '', { duration: 6000 });
    },
    /** Revenir sur ce que compte ce texte : les trois mêmes réponses. */
    change: async (id = menuCh && menuCh.id) => {
      closeModal('wrTextModal');
      await flush();
      const ch = chapterOf(id);
      const rec = ch && await texts.load(id);
      if (!filled(rec)) return;
      askIn(ch, howMuch(id, planPages(ch) - (owned(ch) ? textPages(ch) : 0), measureOf(rec).pages));
    },
    own: async (how, id = cur.id) => {
      const ch = chapterOf(id);
      if (!ch) return;
      closeModal('wrOwnModal');
      const yes = how === 'add' || how === 'only';
      await queue(async () => {
        const rec = await texts.load(id);
        const was = owned(ch);
        if (was && how === 'add') return;                          // déjà le cas : ce qui était noté reste acquis, le texte s'y ajoute
        const had = planPages(ch) - (was ? textPages(ch) : 0);
        const here = typedHere(rec);
        if (was) await uncount(ch);
        host.keepPages(id, how === 'add');
        if (yes && !tracking()) startCounting();
        conf().own[id] = yes;
        host.saveConf();
        if (!filled(rec)) return;
        // « add » : ce qui a été écrit ici aujourd'hui est du neuf, et entre au journal. « only » : ce texte EST le chapitre
        // déjà compté. Tapé ici, il n'a de neuf que ce qui dépasse ; apporté d'ailleurs, rien : le journal repart de là.
        if (how === 'only' && here) { const now = await texts.load(id); await texts.patch(id, { base: { ...now.base, pg: Math.min(had, measureOf(rec).pages) } }); }
        else await ensureBase(rec, how !== 'add');
        if (yes) await tally(await texts.load(id));
        if (cur && cur.id === id) seenPages = lastM.pages;
      });
      if (place === 'lib') showLibrary(true); else { banner(); paint(); ready(); }
      followSoon(true);
      toast(how === 'add' ? `Ce que vous écrivez ici s'ajoute maintenant à ${ours} pages.` : how === 'only' ? `${crew ? 'Cette partie est maintenant comptée' : 'Ce chapitre est maintenant compté'} d'après le texte écrit ici.` : `${crew ? 'Nos pages restent comme elles étaient notées' : 'Vos pages restent comme vous les aviez notées'}. Ce texte n'est pas compté.`, yes ? 'success' : '');
    },
    order: move => {
      if (crew && move && !writing()) { hold().then(ok => { if (ok) act('order', true); }); return; }
      if (looking()) flip(true);
      if (move) movePassages();
      host.orderMet(cur.id);
      banner();
      ready();                                                     // le bouton touché a disparu : le clavier revient au texte (Ctrl+Z annule)
      if (move) toast('Vos passages suivent l\'ordre du plan. « Annuler », dans la barre d\'outils, les remet en place.', 'success', { duration: 7000 });
    },
    /** « Écrire ici », dans la partie de quelqu'un d'autre. */
    enter: () => {
      if (!crew || !cur || locked !== 'part') return;
      unlocked.add(cur.id);
      setLocked(lockOf(cur.id));
      banner();
      ready();
    },
    flip: () => flip(looking()),
    stuck: () => host.stuck(),                                     // « Je bloque » : les méthodes d'écriture
    recite,                                                        // des citations remises en forme
    sources: loadSources,                                          // citer, choisir un style, la bibliothèque Zotero (sources.js)
    cite: (edit, more) => showCite(edit === true, more === true),
    uncite: () => loadSources().then(s => s.remove()),
    refocus: () => { if (view) view.focus(); },                    // on revient d'une fenêtre : le clavier reprend dans le texte
    focus: on => {
      const next = on === undefined ? !document.body.classList.contains('wr-focus') : on === true;
      document.body.classList.toggle('wr-focus', next);
      if (next && looking()) flip(true);
      if (next) toast('Mode concentration. Échap pour en sortir.', '');
      view.focus();
    },
  };
  function act(name, ...args) {
    const fn = ACTIONS[name];
    if (up) return fn && view ? fn(...args) : undefined;
    if (name === 'library') wish = false;            // l'onglet « Écrire » touché pendant le démarrage : « Mes textes », pas le dernier texte
    return undefined;
  }

  /* ---------- cycle de vie ---------- */
  let started = null;
  /**
   * Affiche l'onglet « Écrire » : le texte ouvert dans cette séance, sinon « Mes textes ». direct :
   *   'c3'            le texte de ce chapitre
   *   true            le texte ouvert dans cette séance, sinon le dernier où l'on a écrit
   *   { read: true }  pareil, mais sinon le dernier ouvert : on relit
   *   { last: true, or, at }  le dernier où l'on a écrit, même si l'on vient d'en regarder un autre. Rien d'écrit nulle part : le chapitre or, au titre de sa partie at
   */
  function show(root, direct = false) {
    shown = true;
    wish = direct;
    const first = !started;
    if (first) {
      started = (async () => {
        mount(root);
        makeView();
        await texts.open();
        if (crew) {
          pens.start();
          try { if (localStorage.getItem(toldKey) === null) tell(true); } catch { /* stockage bloqué */ }
          up = true;
          return;
        }
        // Premier texte : il est gardé dans le compte, et le bandeau le dit avant qu'on écrive (banner). Un geste suffit pour en changer.
        const fresh = !conf().store;
        if (fresh) { conf().store = 'account'; conf().dev = host.dev; host.saveConf(); tell(true); }
        const mode = conf().store === 'account' ? 'account' : 'device';
        images.setMode(mode);
        await texts.setMode(mode, { all: fresh });
        up = true;
      })();
    }
    return started.then(async () => {
      direct = wish;
      // Pas encore de plan : on écrit quand même. Le premier texte se crée tout seul (à renommer quand on veut).
      const blank = host.blank();
      if (!host.chapters().length) host.addChapter(host.kind() === 'livre' ? 'Chapitre 1' : 'Introduction', null, false, true);
      const open = place === 'text' && cur && chapterOf(cur.id);
      const big = direct && direct.last ? direct : null;
      const want = typeof direct === 'string' ? chapterOf(direct) : big && open && !edited ? latest(await texts.all()) : null;
      if (want && !(open && cur.id === want.id)) await openChapter(want.id);
      else if (open) { spread(); refresh(); arrive(); ready(); }
      else if (!direct && !blank) { syncAll(); await showLibrary(); }
      else {
        const turn = asked;
        // Premier passage sur cet appareil : le texte en cours est peut-être encore dans le compte
        if (![...(await texts.all()).values()].some(filled)) { syncAll(); await Promise.race([syncing, new Promise(r => setTimeout(r, 4000))]); }
        // On veut retrouver ses phrases, pas une page blanche ouverte par curiosité
        const all = await texts.all();
        const before = chapterOf(lastOpen());
        const wrote = direct && direct.read && before && filled(all.get(before.id)) ? before : latest(all);
        const ch = wrote || (big && chapterOf(big.or)) || before || (crew && chapterOf(host.atWork())) || host.chapters()[0];
        if (turn === asked) await openChapter(ch.id);
        if (big && big.at && ch.id === big.or && !typedMap()[ch.id] && turn + 1 === asked) act('part', big.at);
      }
      if (first) queue(catchUp);
    });
  }

  function hide() {
    if (!shown) return Promise.resolve();
    shown = false;
    document.body.classList.remove('wr-focus');
    spread();
    const from = place;
    if (crew) giveBack();
    return flush().then(() => { if (from === 'text' && !shown) askOnLeaving(); });
  }

  /** Les textes ont changé sous l'éditeur (sauvegarde restaurée) : le chapitre ouvert est relu. */
  function reload() { return !view || !place ? Promise.resolve() : place === 'text' && cur ? openChapter(cur.id) : showLibrary(); }

  /** Le compte se ferme : plus rien ne s'enregistre, plus rien n'écoute. */
  function destroy() {
    shown = false;
    clearTimeout(saveT); clearTimeout(trackT); clearTimeout(paintT); clearTimeout(countT); clearTimeout(citeT); clearTimeout(followT); clearTimeout(idleT); clearTimeout(libT);
    texts.stopWatch();
    if (pens) pens.stop();
    unlockChapter();
    ac.abort();
    if (ro) { ro.disconnect(); ro = null; }
    if (reader) reader.destroy();
    cur = null;
    if (view) { view.destroy(); view = null; }
    images.forget();
    document.body.classList.remove('wr-focus', 'wr-open', 'wr-printing');
    document.documentElement.classList.remove('wr-full');
    const st = $('wrSheetCss');
    if (st) st.remove();
    leaves.destroy();
  }

  return { show, hide, flush, closing, act, reload, refresh, crewMoved, sendLeft, destroy, get current() { return cur && place === 'text' ? cur.id : null; } };
}

/* ------------------------------------------------------------
   FENÊTRES
------------------------------------------------------------ */
const MODALS = `
<div class="modal-overlay hidden" id="wrTextModal" role="dialog" aria-modal="true" aria-labelledby="wrTextH">
  <div class="modal modal-sheet">
    <h2 id="wrTextH"></h2>
    <div class="wr-menu">
      <button type="button" data-some="vers" onclick="writeDo('history')">Versions enregistrées<span>Revoir ou reprendre un état précédent</span></button>
      <button type="button" data-some onclick="writeDo('export')">Exporter<span>Word, PDF, page web, texte brut</span></button>
      <button type="button" class="hidden" id="wrTextOwn" onclick="writeDo('change')">Ce qui compte<span id="wrTextOwnD"></span></button>
      <button type="button" onclick="writeDo('importHere')">Importer un fichier ici<span>Word, Markdown ou texte brut</span></button>
      <button type="button" onclick="writeDo('rename')">Renommer</button>
    </div>
    <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn btn-neutral" onclick="closeModal('wrTextModal')">Fermer</button></div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrVerModal" role="dialog" aria-modal="true" aria-labelledby="wrVerH">
  <div class="modal">
    <h2 id="wrVerH">Versions enregistrées</h2>
    <p class="modal-sub" id="wrVerFor"></p>
    <div id="wrVerAll">
      <div class="wr-verlist" id="wrVerList"></div>
      <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn btn-neutral" onclick="closeModal('wrVerModal')">Fermer</button></div>
    </div>
    <div class="hidden" id="wrVerView">
      <p class="wr-ver-meta"><button type="button" class="wr-ver-back" onclick="writeDo('verBack')"><svg class="ic ic-sm" aria-hidden="true"><use href="#i-chevron-left"/></svg>Toutes les versions</button><span id="wrVerMeta"></span></p>
      <p class="form-hint wr-ver-lost hidden" id="wrVerLost"><span class="is-lost">En couleur</span>&nbsp;: ce que votre texte actuel n'a plus.</p>
      <div class="wr-verbody" id="wrVerBody" tabindex="-1" aria-label="Texte de cette version"></div>
      <div class="wr-ver-a">
        <button type="button" class="link-btn" onclick="writeDo('verName')">Nommer</button>
        <button type="button" class="link-btn" onclick="writeDo('verExport')">Exporter en Word</button>
        <button type="button" class="link-btn" onclick="writeDo('verDelete')">Supprimer</button>
      </div>
      <div class="modal-actions"><span class="spacer"></span>
        <button type="button" class="btn btn-neutral" onclick="closeModal('wrVerModal')">Fermer</button>
        <button type="button" class="btn btn-primary" onclick="writeDo('verRestore')">Restaurer cette version</button></div>
    </div>
  </div>
</div>

<!-- Citer une source : citer.js la remplit -->
<div class="modal-overlay hidden" id="wrCiteModal" role="dialog" aria-modal="true" aria-labelledby="wrCiteH">
  <div class="modal">
    <button type="button" class="wr-ver-back hidden" id="wrCiteBack" data-do="back"><svg class="ic ic-sm" aria-hidden="true"><use href="#i-chevron-left"/></svg>Retour</button>
    <h2 id="wrCiteH">Citer une source</h2>
    <div class="wr-cite-q"><input type="search" class="form-control" id="wrCiteQ" placeholder="Auteur, titre ou année" aria-label="Chercher une source : auteur, titre ou année" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" enterkeyhint="search" /></div>
    <div id="wrCiteBody"><p class="wr-cite-none">Un instant…</p></div>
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
    <p class="form-hint only-solo" id="wrImpDoc">Vous continuez d'écrire dans Word ou Google Docs&nbsp;? Rien à importer&nbsp;: <button type="button" class="link-btn" onclick="writeDo('linkDoc')">suivez votre document</button>, et vos pages se comptent toutes seules.</p>
    <div class="hidden" id="wrImpStep2">
      <p class="form-hint" id="wrImpInfo"></p>
      <div class="wr-opts" id="wrImpModes" role="radiogroup" aria-label="Où mettre ce texte"></div>
      <label class="wr-opt hidden" id="wrImpSrcRow"><input type="checkbox" id="wrImpSrc" checked /> <span><strong>Compter mes pages d'après ces textes</strong><span class="wr-opt-d" id="wrImpSrcD"></span></span></label>
    </div>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" onclick="closeModal('wrImpModal')">Annuler</button>
      <button type="button" class="btn btn-primary" id="wrImpGo" onclick="writeDo('importGo')">Importer</button>
    </div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrRepModal" role="dialog" aria-modal="true" aria-labelledby="wrRepH">
  <div class="modal">
    <h2 id="wrRepH">Tout remplacer</h2>
    <p class="modal-sub" id="wrRepWhat"></p>
    <div class="wr-opts" id="wrRepIn" role="radiogroup" aria-label="Où remplacer">
      <label class="wr-opt"><input type="radio" name="wrRepIn" value="all" onchange="writeDo('swapWhere')" checked /> <span><strong>Dans tous <span class="only-solo">mes</span><span class="only-team">nos</span> textes</strong><span class="wr-opt-d" id="wrRepAllD"></span></span></label>
      <label class="wr-opt"><input type="radio" name="wrRepIn" value="one" onchange="writeDo('swapWhere')" /> <span><strong id="wrRepOne"></strong><span class="wr-opt-d" id="wrRepOneD"></span></span></label>
    </div>
    <label class="wr-check" id="wrRepExactRow"><input type="checkbox" id="wrRepExact" onchange="writeDo('swapWhere')" checked /> <span>Seulement le mot exact<span class="wr-opt-d" id="wrRepExactD"></span></span></label>
    <ul class="wr-parts" id="wrRepL" aria-label="Passages à remplacer" onchange="writeDo('swapPick', event.target.value, event.target.checked)"></ul>
    <p class="form-hint" id="wrRepNote"></p>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" onclick="closeModal('wrRepModal')">Annuler</button>
      <button type="button" class="btn btn-primary" id="wrRepGo" onclick="writeDo('swapGo')"></button>
    </div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrExpModal" role="dialog" aria-modal="true" aria-labelledby="wrExpH">
  <div class="modal">
    <h2 id="wrExpH">Exporter</h2>
    <div class="wr-opts" id="wrExpWhat" role="radiogroup" aria-label="Quels textes">
      <label class="wr-opt"><input type="radio" name="wrExpScope" value="one" onchange="writeDo('exportWhat')" checked /> <span><strong id="wrExpOne"></strong></span></label>
      <label class="wr-opt"><input type="radio" name="wrExpScope" value="all" onchange="writeDo('exportWhat')" /> <span><strong>Tous <span class="only-solo">mes</span><span class="only-team">nos</span> textes</strong><span class="wr-opt-d">Dans l'ordre du plan, chacun sur une nouvelle page.</span></span></label>
    </div>
    <div id="wrExpAll">
      <p class="form-hint" id="wrExpMiss" role="status"></p>
      <label class="check-row hidden" id="wrExpTodoRow"><input type="checkbox" id="wrExpTodo" /> <span>Les nommer quand même, «&nbsp;à écrire&nbsp;»</span></label>
      <label class="check-row"><input type="checkbox" id="wrExpCover" onchange="writeDo('cover', 'on', this.checked)" /> <span>Page de titre et sommaire</span></label>
      <details id="wrExpFront">
        <summary><span id="wrExpFrontT"></span></summary>
        <div class="wr-front">
          <label for="wrExpTitle">Titre</label><input type="text" id="wrExpTitle" class="form-control" maxlength="200" autocomplete="off" oninput="writeDo('cover', 'title', this.value)" />
          <label for="wrExpName">Nom</label><input type="text" id="wrExpName" class="form-control" maxlength="80" autocomplete="name" oninput="writeDo('cover', 'name', this.value)" />
          <label for="wrExpLine">En plus</label><input type="text" id="wrExpLine" class="form-control" maxlength="160" autocomplete="off" oninput="writeDo('cover', 'line', this.value)" />
        </div>
      </details>
    </div>
    <p class="form-hint" id="wrExpHow"></p>
    <div class="wr-menu" id="wrExpForms">
      <button type="button" onclick="writeDo('exportAs', 'docx')">Word (.docx)<span id="wrExpWord"></span></button>
      <button type="button" onclick="writeDo('exportAs', 'print')">PDF ou impression<span id="wrExpPdf"></span></button>
    </div>
    <details class="pm-adv" id="wrExpMore">
      <summary>Autres formats</summary>
      <div class="wr-menu">
        <button type="button" onclick="writeDo('exportAs', 'txt')">Texte brut (.txt)</button>
        <button type="button" onclick="writeDo('exportAs', 'html')">Page web (.html)</button>
        <button type="button" onclick="writeDo('exportAs', 'md')">Markdown (.md)</button>
      </div>
    </details>
    <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn btn-neutral" onclick="closeModal('wrExpModal')">Fermer</button><button type="button" class="btn btn-primary hidden" id="wrExpGo" onclick="writeDo('exportGo')"></button></div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrSrcModal" role="dialog" aria-modal="true" aria-labelledby="wrSrcH">
  <div class="modal">
    <h2 id="wrSrcH">D'où viennent <span class="only-solo">vos</span><span class="only-team">nos</span> pages&nbsp;?</h2>
    <p class="modal-sub">Une seule source à la fois. Vous pouvez en changer quand vous voulez : ce qui est déjà compté reste.</p>
    <div class="wr-opts" id="wrSrcOpts" role="radiogroup" aria-label="D'où viennent vos pages"></div>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" onclick="closeModal('wrSrcModal')">Annuler</button>
      <button type="button" class="btn btn-primary" onclick="writeDo('sourceSave')">Valider</button>
    </div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrOwnModal" role="dialog" aria-modal="true" aria-labelledby="wrOwnH">
  <div class="modal modal-sheet">
    <h2 id="wrOwnH"></h2>
    <p class="modal-sub" id="wrOwnQ"></p>
    <div class="wr-menu" id="wrOwnA"></div>
    <div class="modal-actions"><span class="spacer"></span><button type="button" class="btn btn-neutral" id="wrOwnNo" onclick="closeModal('wrOwnModal')">Fermer</button></div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrLayModal" role="dialog" aria-modal="true" aria-labelledby="wrLayH">
  <div class="modal">
    <h2 id="wrLayH">Mise en page</h2>
    <p class="modal-sub"><span class="only-solo">Pour tout votre texte, dans tous les chapitres. Vos</span><span class="only-team">Pour tous nos textes, et pour tout le groupe. Nos</span> pages sont comptées sur une feuille A4 mise en page ainsi, la même dans le fichier Word exporté.</p>
    <div class="wr-grid">
      <div class="form-group"><label class="form-label" for="wrLayFont">Police</label><select id="wrLayFont" class="form-control"></select></div>
      <div class="form-group"><label class="form-label" for="wrLaySize">Taille</label><select id="wrLaySize" class="form-control"></select></div>
      <div class="form-group"><label class="form-label" for="wrLayLine">Interligne</label><select id="wrLayLine" class="form-control"></select></div>
      <div class="form-group"><label class="form-label" for="wrLayMargin">Marges</label><select id="wrLayMargin" class="form-control"></select></div>
      <div class="form-group"><label class="form-label" for="wrLayPara">Paragraphes</label>
        <select id="wrLayPara" class="form-control"><option value="space">Séparés par un espace</option><option value="indent">Avec un alinéa (roman, essai)</option></select></div>
    </div>
    <label class="wr-check hidden" id="wrLayAllRow"><input type="checkbox" id="wrLayAll" /> <span>Aussi pour les mots de ce texte dont vous avez changé la police ou la taille à la main</span></label>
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
    <div class="wr-opts" role="radiogroup" aria-label="Où garder vos textes">
      <label class="wr-opt"><input type="radio" name="wrStore" value="account" /> <span><strong>Dans mon compte</strong> (recommandé)
        <span class="wr-opt-d">Vos textes vous suivent sur tous vos appareils et restent à l'abri si celui-ci tombe en panne. Aucun autre membre n'y a accès.</span></span></label>
      <label class="wr-opt"><input type="radio" name="wrStore" value="device" /> <span><strong>Sur cet appareil seulement</strong>
        <span class="wr-opt-d">Rien n'est envoyé. En contrepartie, vos textes n'existent que dans ce navigateur : il peut les effacer (ménage automatique, données du site supprimées). Exportez-les régulièrement, et évitez ce choix sur un ordinateur partagé.</span></span></label>
    </div>
    <p class="form-hint">Dans les deux cas, vos textes ne sont montrés à personne, et la promo ne les voit jamais. <button type="button" class="link-btn" onclick="openPrivacy()">Confidentialité</button></p>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" onclick="closeModal('wrStoreModal')">Annuler</button>
      <button type="button" class="btn btn-primary" onclick="writeDo('storeSave')">Valider</button>
    </div>
  </div>
</div>

<div class="modal-overlay hidden" id="wrAskModal" role="dialog" aria-modal="true" aria-labelledby="wrAskH">
  <form class="modal" id="wrAskForm">
    <h2 id="wrAskH"></h2>
    <input type="text" class="form-control" id="wrAskV" maxlength="160" autocomplete="off" aria-labelledby="wrAskH" aria-describedby="wrAskHint" />
    <p class="form-hint" id="wrAskHint"></p>
    <label class="wr-ask-p hidden" id="wrAskPRow">Pages prévues <input type="number" class="form-control" id="wrAskP" min="1" max="999" inputmode="numeric" /></label>
    <div class="modal-actions">
      <span class="spacer"></span>
      <button type="button" class="btn btn-neutral" onclick="closeModal('wrAskModal')">Annuler</button>
      <button type="submit" class="btn btn-primary" id="wrAskOk"></button>
    </div>
  </form>
</div>`;
