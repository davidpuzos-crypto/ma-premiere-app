/* ============================================================
   LE JOURNAL DE BORD — application principale
   Modules :
     core.js     logique pure (dates, historique, rythme, échéance)
     outline.js  du document au plan : où sont les chapitres ?
     docx.js     lecture locale des documents (Word, LibreOffice, LaTeX, texte collé)
     defis.js    la page « Agenda », en haut : écrire maintenant, le défi du jour, son chrono, la semaine, les réglages
     ecran.js    la partie visible de l'écran quand le clavier du téléphone est ouvert
     projets.js  plusieurs écrits dans le même compte : où chacun se range, les onglets, « Mes projets »
     equipe.js   les écrits de groupe à l'écran : créer, inviter, se répartir, partir, avec :
       groupes.js    leur forme et leurs calculs : le plan commun, qui s'occupe de quoi, le rythme, l'invitation
       commun.js     la base : créer, entrer, envoyer, libérer une place
       partage.js    d'un écran à l'autre : ce qui arrive, ce qui part, « Annuler » son seul geste
     chrono.js   les calculs du chrono et du défi quotidien
     agenda.js   plus bas sur cette page : le mois, le jour choisi, les pauses, l'envoi vers un autre agenda
     plan.js     changer le plan sans rien perdre : ajouter, déplacer, découper (calculs) ; planedit.js : la fenêtre « Modifier mon plan »
     rendu.js    la fenêtre « Finir à temps » : la date de rendu, les jours où l'on peut écrire, les pages par jour
     ics.js      le fichier et les liens que lisent les autres agendas
     phrases.js  les phrases : notes du jour, bingo, images à partager… par type d'écrit et par étape
     humour.js   laquelle dire, à qui, et quel jour
     visuals.js  les dessins : étagère, plante, cases de la semaine
     pages.js    la pagination d'un document (polices, lignes, pages, PDF de Google Docs)
     zip.js      l'ouverture des archives (docx, odt, projets zippés), sans bibliothèque
     pdfread.js  la lecture des PDF (PDF.js embarqué, chargé à la demande)
     pdfdoc.js   du texte d'un PDF au plan : signets, titres balisés, mise en forme
     links.js    les liens de partage (Google Docs, Dropbox, lien direct)
     formats.js  les autres formats (RTF, Typst, Org, AsciiDoc, projets en plusieurs fichiers)
     prints.js   les empreintes du texte : ce qui a été écrit, retravaillé, coupé
     parties.js  quelle partie d'un document relié est quelle partie du plan, même renommée ou déplacée, et ses pages
     live.js     le suivi en direct d'un Google Doc : séance, rythme des relectures, temps d'écriture
     work.js     le type d'écrit (thèse, mémoire, rapport, livre) : mots, activités, modèles de plan
     methodes.js les méthodes d'écriture : ce qui coince, trois façons de s'y prendre, ce qu'on en sait, des liens
     promo.js    la promo : la page (fil, salles, membres, fiches, modération)
     portraits.js  la photo d'un membre : la lire, l'enregistrer, la cadrer
     social.js   le moteur du fil (publications, réactions, réponses, abonnements, salons)
     ensemble.js écrire à plusieurs : la fenêtre « Salons d'écriture », entrer et partir, les rendez-vous, qui est en ligne
     salle.js    un salon, une fois dedans : le chrono commun, l'objectif de chaque personne, la fin et sa suite
     salons.js   les calculs des salons : ce que dit une publication, les heures d'un rendez-vous, qui est là
     cameras.js, visages.js    se voir travailler dans un salon : l'écran, et les liaisons d'un appareil à l'autre (chargés en y entrant)
     write.js    l'éditeur de texte (page « Écrire »), chargé à la demande avec write.css, polices.css et :
       schema.js     ce qu'un texte peut contenir, et les commandes qui le changent
       toolbar.js    la barre d'outils, ses menus
       leaves.js     les feuilles A4 à l'écran
       footnotes.js, figures.js, tables.js, cites.js    notes de bas de page, images, tableaux, citations
       paste.js      ce qui est collé : Word, LibreOffice, Google Docs, tableur, web
       paper.js      un texte vu comme une feuille : mots, pages, export (Word, Markdown, HTML), import
       texts.js, images.js    où vivent les textes et leurs images : appareil, compte, versions
       stylo.js, fusion.js    écrire à plusieurs : une personne à la fois dans un texte ; deux textes partis du même, fondus phrase par phrase
       sources.js    citer : quand recalculer les citations, celles que l'on ajoute, l'export de tout le livre
       bib.js, cite-worker.js    leur mise en forme et la bibliographie (chargés, comme sources.js, si l'on cite)
       zotero.js     la bibliothèque Zotero de la personne : sa clé, sa lecture, la recherche (chargé si elle la relie)
       citer.js      la fenêtre « Citer une source » (chargée quand on l'ouvre)
       relire.js     la barre « Relecture » (chargée quand on s'en sert), et ses calculs : relecture.js et relecture-fr.js (le style),
                     emprunts.js et plagiat.js (le plagiat)
       detecteur-ecran.js    le détecteur d'IA dans cette barre (chargé quand on s'en sert), et son calcul, sur l'appareil : detecteur.js,
                     decoupe.js, detecteur-jetons.js, detecteur-modele.js, detecteur-ouvrier.js, et le dossier detecteur/ (téléchargé une fois)
       trace.js      « Comment ce texte s'est écrit » : ses versions, sur une feuille à montrer (chargé quand on la demande)
============================================================ */
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.8.1/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  GoogleAuthProvider,
  signInWithPopup,
  signOut,
  deleteUser,
  onAuthStateChanged,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-auth.js";
import {
  initializeFirestore,
  getFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
} from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import * as FS from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";   // le même module, entier : pour texts.js
import {
  dayKey, todayKey, isDayKey, parseDay, addDays, diffDays, weekday, mondayOf, frDate,
  nthWritingDay, pagesOn, hasNotes, streak,
  forecast, lately, NEAR_END, END_MARGIN, percent, weeklyPages, bestWeek, spanWords, schedule, writeOrder, normalizeTitle, normalizeFull, isSidePart, sideSections, afterSources, titleScore, clamp, distribute,
  parsePlanText, PAUSE_KINDS, ENTRY_KINDS, JOKERS_PER_WEEK, pauseOn, pausedDays, jokerOn, jokersInWeek, entryKind, kindTag, isPauseKind,
  isActiveDay, writtenOn, writingSeconds, ACTIVE_SECONDS, dayExpected, plusDays, rescue, elsewhereOn, reworkedOn, cutOn, workedOn, sayDate, sessionOn, nextSession, cleanSessions, cleanDates, cleanDays, cleanSent, worksOn, SESSION_MIN, SESSION_MAX,
} from './core.js';
import { readSince, settle, partNow, partsOn, noteOn, looseOn, whereOn, wrotePart, giveBack, notesByHand, notePart, fitParts, notedDays, movePages, moveSync, markFound, matchNotes, creditedLater, writtenWeek } from './core.js';
import { createAgenda, fmtDuration, fmtHour, placeOf, placeExtras, sayPart, sayWhen, setWritingDays, WEEK, WD_NAMES } from './agenda.js';
import { createDefis } from './defis.js';
import { createDue, dayPace, paceShift } from './rendu.js';
import * as Plan from './plan.js';
import { createPlanEdit } from './planedit.js';
import { createMethods } from './methodes.js';
import {
  createProjects, FIRST, MAX_PROJECTS, MAX_BYTES, PROJECT_FIELDS, projectIds, lastOpen, openRaw, closeRaw, joinRaw, overlay, fieldPaths,
  isBlank, blankPlan, totalsOf, projectNames, elsewhereOf,
} from './projets.js';
import { createCommun } from './commun.js';
import { createPartage, isGroupId } from './partage.js';
import * as Groupe from './groupes.js';
import { buildICS, googleCalendarUrl } from './ics.js';
import { createEquipe } from './equipe.js';
import { watchScreen, keepField } from './ecran.js';
import { packChrono, cleanDaily, cleanChrono, daysOf, secondsOn, goalOf } from './chrono.js';
import { parseDocumentFile, parsePasted, analyzePdf, parseProjectFiles } from './docx.js';
import { parseLink, loneLink, gdocKey, dispositionName, shortHash } from './links.js';
import { buildOutline, countWords } from './outline.js';
import { alreadyThere, comparePrints, joinPrints, keepCut, likeness, partIds, pickPrints, printsId, printWords, tally, wordsBack } from './prints.js';
import { carry, COMMON, leadOf, pairUp, partsOf, rebuild, recall, rehome, tellApart } from './parties.js';
import { LIVE, createWatch, setTracked, feed as liveFeed, failed as liveFailed, markSynced, accountSynced, markTried, needsSync, noteSyncCost, arm as liveArm, touch as liveTouch, isDue, isLive, sessionStats, pendingPages, pendingDate, seenOf, closeIfOver, timeAdd, timeFit, wordsToGoal } from './live.js';
import {
  typo, footnoteOfDay, otherFootnote, noteKey, captionFor, gradeFor, nextGrade, todayLine, reachedLine, firstLine,
  milestoneLine, streakLine, ghostLines, prognosisLine, isoWeek, bingoGrid, bingoScore, bingoTitle,
  setWorkType, setMoment, stageOf, stageNow, STAGES,
} from './humour.js';
import { WORK_TYPES, workOf, wordsFor, teamWords, kindLabel, kindChoices, pauseLabel, pauseChoices, PLAN_TEMPLATES, templatesFor, likelyTotal, likelyChapter, UNITS, perPage, lengthTyped } from './work.js';
import {
  plantSVG, plantImgHTML, plantCaption, spiderSVG, shelfBooksHTML, updateBook, shareShelfHTML,
  weekDaysHTML, paceBarsHTML, initials,
} from './visuals.js';
import { createPromo } from './promo.js';

/* Version de l'application : la même que VERSION dans sw.js et que data-app-version dans index.html */
const APP_VERSION = '7.4.0';
const APP_URL = 'https://lejournaldebord.org/';

/* Garde-fou de mise à jour (son jumeau est dans index.html) : ce script et la page doivent être de la même
   version. Sinon, plutôt que de tourner sur une page qui n'est pas la sienne, il redemande les fichiers au
   serveur et recharge. Deux tentatives au plus par onglet : ensuite on continue tel quel. */
window.__jdbVersion = APP_VERSION;
(function checkPageVersion() {
  const page = document.documentElement.getAttribute('data-app-version');
  try {
    if (page === APP_VERSION) { sessionStorage.removeItem('jdb_heal'); return; }
    const n = Number(sessionStorage.getItem('jdb_heal') || 0);
    if (n >= 2) return;
    sessionStorage.setItem('jdb_heal', String(n + 1));
  } catch { return; }
  window.__jdbHealing = true;
  const files = ['./', 'style.css', 'app.js', 'core.js', 'defis.js', 'chrono.js', 'ecran.js', 'projets.js', 'groupes.js', 'commun.js', 'partage.js', 'equipe.js', 'outline.js', 'humour.js', 'phrases.js', 'visuals.js', 'work.js', 'promo.js', 'portraits.js', 'social.js', 'ensemble.js', 'salle.js', 'salons.js', 'cameras.js', 'visages.js', 'methodes.js', 'docx.js', 'pages.js', 'zip.js', 'pdfdoc.js', 'pdfread.js', 'links.js', 'formats.js', 'prints.js', 'write.js', 'write.css', 'leaves.js', 'polices.css', 'schema.js', 'toolbar.js', 'footnotes.js', 'figures.js', 'tables.js', 'paste.js', 'paper.js', 'texts.js', 'stylo.js', 'fusion.js', 'images.js', 'vendor/prosemirror/pm.js', 'live.js', 'agenda.js', 'rendu.js', 'plan.js', 'planedit.js', 'parties.js', 'passages.js', 'remplacer.js', 'ics.js', 'cites.js', 'sources.js', 'bib.js', 'cite-worker.js', 'zotero.js', 'citer.js', 'relire.js', 'relecture.js', 'relecture-fr.js', 'emprunts.js', 'plagiat.js', 'detecteur-ecran.js', 'detecteur.js', 'decoupe.js', 'detecteur-modele.js', 'detecteur-jetons.js', 'detecteur-ouvrier.js', 'trace.js'];
  Promise.all(files.map(u => fetch(u, { cache: 'reload' }).catch(() => {}))).then(() => location.reload());
  throw new Error('Mise à jour en cours : la page va se recharger.');
})();

/* ============================================================
   FIREBASE INIT
============================================================ */
const firebaseConfig = {
  apiKey:            "AIzaSyDo-mX-UnFsIqtQMHkKQ04_eQEb4Mttqk4",
  authDomain:        "ma-premiere-app-a5638.firebaseapp.com",
  projectId:         "ma-premiere-app-a5638",
  storageBucket:     "ma-premiere-app-a5638.firebasestorage.app",
  messagingSenderId: "986325338106",
  appId:             "1:986325338106:web:bcd00227eee2c9215d0643",
};
const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
auth.languageCode = 'fr'; // emails Firebase (mot de passe oublié…) en français

/* Firestore avec cache local persistant (IndexedDB) :
   l'app fonctionne hors ligne (Wi-Fi de BU capricieux…) et les
   modifications sont envoyées dès le retour de la connexion. */
let db;
try {
  db = initializeFirestore(app, {
    ignoreUndefinedProperties: true,
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
} catch (e) {
  console.warn('Cache local indisponible, mode mémoire :', e);
  db = getFirestore(app);
}

/* ============================================================
   LE TYPE D'ÉCRIT — thèse, mémoire, rapport, livre ou autre chose : les mots de l'interface qui en
   dépendent, et les modèles de plan, viennent de work.js. Sans choix, ce sont ceux de la thèse.
============================================================ */
let _words = null;
/** Les mots du type d'écrit en cours : W().my, W().dl.the, W().reader.sentLabel… */
const W = () => {
  const t = workOf(state.workType);
  if (!_words || _words.type !== t || !!_words.team !== !!state.group) _words = state.group ? teamWords(t) : wordsFor(t);
  return _words;
};
const capFirst = t => (t ? t[0].toUpperCase() + t.slice(1) : '');
const kindName = k => kindLabel(state.workType, k, ENTRY_KINDS);
const pauseName = k => (k !== 'autre' && pauseLabel(state.workType, k, PAUSE_KINDS)) || 'Pause';

/** Met les mots du type de travail partout où ils apparaissent (éléments marqués data-w). */
function applyWork() {
  setWorkType(state.workType);
  const w = W();
  putWords(w);
  // Avant d'avoir dit ce qu'on écrit, l'onglet ne parle pas de thèse
  const fresh = !state.workType && planBlank();
  if (fresh) document.querySelectorAll('[data-view="these"] [data-w="my"]').forEach(el => { el.textContent = 'Accueil'; });
  if (_loaded && !fresh) lsSet(WORK_KEY, w.type);
  document.body.dataset.work = w.type;
  setText('bgTitle', bingoTitle());
  setText('bcTitle', bingoTitle());
}
function putWords(w) {
  document.querySelectorAll('[data-w]').forEach(el => { if (w[el.dataset.w]) el.textContent = w[el.dataset.w]; });
  document.querySelectorAll('[data-w-title]').forEach(el => { if (w[el.dataset.wTitle]) el.title = w[el.dataset.wTitle]; });
  document.getElementById('shelfBooks').setAttribute('aria-label', w.shelf);
  document.getElementById('addChapterInput').placeholder = w.more;
  const t = document.getElementById('document-title');
  if (t) { t.placeholder = `${w.title} (provisoire, comme tous les titres)`; t.setAttribute('aria-label', w.title); }
}
/* Les mots de la dernière visite, le temps que le compte se charge : « Mon livre » ne passe pas par « Accueil » */
const WORK_KEY = 'jdb_work';

/** Je rédige… : choisi au démarrage (ou dans « Réglages »). */
function setWork(t) {
  if (!WORK_TYPES.includes(t) || !requireReady()) return;
  if (state.workType !== t) forgetObTotal();               // cent pages pour un mémoire ne disent rien d'une thèse
  state.workType = t;
  const first = planBlank();
  if (first) state.chapters = [];        // le texte ouvert d'office, vide, renaîtra avec le nom qui convient
  _start = '';
  saveNow();
  render();
  if (location.hash === START_HASH) history.back();
  if (!first) return;
  if (_view === 'write') openWriter(true); else if (_view !== 'promo') showStart();
  openInvitation();
}

// Lien du type « ?type=memoire » : le type d'écrit est proposé d'office à un compte tout neuf
const WORK_HINT = (() => {
  const params = new URLSearchParams(location.search);
  const t = params.get('type');
  if (!params.has('type')) return '';
  params.delete('type');
  const qs = params.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  return WORK_TYPES.includes(t) ? t : '';
})();

/* ============================================================
   CONSTANTES V2
============================================================ */
const REVIEW_LABELS = { sent: 'Chez la direction', revise: 'À corriger', ok: 'Validé' };
const WD_LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
const MONTHS_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const SYNC_KEEP = 20;   // synchros gardées dans l'historique
const SYNC_PARTS = 6;   // parties détaillées pour chacune

/** Une icône du jeu défini en tête de index.html (<symbol id="i-…">). */
function icon(name, cls = '') {
  return `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

/* Stockage local : toujours protégé (navigation privée, stockage bloqué…) */
function lsGet(k) { try { return localStorage.getItem(k); } catch { return null; } }
function lsSet(k, v) { try { localStorage.setItem(k, v); } catch { /* ignoré */ } }

/* ============================================================
   STATE
============================================================ */
function defaultState() {
  return {
    workType: '',            // 'these' | 'memoire' | 'rapport' | 'livre' | 'autre' ; vide : pas encore choisi (mots de la thèse)
    group: null,             // un écrit de groupe : { id, me, m, here, code, course, days, t, meet } (groupes.js, partage.js) ; jamais enregistré d'ici
    chapters: [],
    startDate: null,
    milestones: { 25: false, 50: false, 75: false, 100: false },
    documentTitle: '',
    author: null,            // le nom à mettre en tête du bilan et de la page de titre ; null : jamais demandé (celui du compte, s'il en a un). Jamais dans la promo
    // Mon bilan : le dernier parti et celui d'avant, avec les pages écrites ce jour-là ; la question en attente, et le jour où elle a été imprimée
    report: { at: '', pages: 0, prevAt: '', prevPages: 0, ask: '', asked: '' },
    // Échéance & rythme
    deadline: null,          // date de dépôt / de rendu
    deadlineMonth: false,    // true = seul le mois est visé (deadline = dernier jour de ce mois)
    marginDays: null,        // jours gardés pour relire avant l'échéance ; null : proportionnés au temps qui reste (core.js, proofDays)
    marginSet: false,        // true : réglés à la main
    dueFrom: '',             // le jour où cette date a été donnée : le temps pour relire se compte de là, et ne fond pas tout seul
    route: null,             // le calendrier jusqu'à la dernière page (core.js, course)
    writingDays: [1, 2, 3, 4, 5],
    daysFrom: [],            // par jour de la semaine : depuis quand il compte, s'il a été ajouté après coup
    dailyGoal: null,         // null = automatique
    introLast: true,         // rétroplanning : intro et conclusion à la fin
    sessionsOn: false,       // des séances à heure fixe ont été demandées ; sinon, aucune n'est annoncée
    sessionTime: '09:00',    // séances d'écriture (agenda)
    sessionMinutes: 90,
    slots: [],               // horaire propre à un jour : [[jour, 'HH:MM', minutes]] en mémoire, [{ d, t, m }] dans la base ; les autres jours suivent sessionTime
    alarmMin: 10,            // rappel avant la séance, en minutes (0 = aucun)
    calSent: cleanSent(null), // ce qui est déjà dans l'agenda de la personne (voir core.js)
    meetWeeks: 0,            // rappel « envoyer mes pages à ma direction » toutes les n semaines (0 = non)
    pauses: [],              // périodes hors rédaction : [{ from, to, kind }] ; un jour seul sans motif = la séance de ce jour a été retirée
    extraDays: [],           // jours où l'on écrit en plus de sa semaine, sans heure : ['AAAA-MM-JJ'] (« Finir à temps »)
    sessions: [],            // séances posées à une date : [{ d, t, m }] (un autre horaire ce jour-là, ou une séance en plus)
    dates: [],               // mes dates (rendez-vous, rendu, colloque…) : [{ d, t, n }], t vide pour la journée entière
    defis: { won: [], off: false }, // jusqu'à la 6.4 : les défis de la semaine relevés. Gardés, mais plus proposés
    daily: cleanDaily(null), // le défi quotidien : { on, since, where, work, rest, sound, won: [jours réussis] } (voir chrono.js)
    chrono: null,            // le chrono en cours, ou null (voir chrono.js)
    // Journal
    activity: {},            // { 'AAAA-MM-JJ': pages écrites ce jour, coupes déduites }
    rework: {},              // { 'AAAA-MM-JJ': pages retravaillées ce jour } (mesuré à la synchro, voir prints.js)
    cuts: {},                // { 'AAAA-MM-JJ': pages coupées ce jour }
    wrote: {},               // { 'AAAA-MM-JJ': { partie: pages écrites ce jour-là dans l'éditeur } } (pour dire où, le total est dans activity)
    time: {},                // { 'AAAA-MM-JJ': [début, fin, …] } moments d'écriture suivis en direct, en secondes depuis minuit
    journal: {},             // { 'AAAA-MM-JJ': [ { p, s, n, m, t } ] }
    trackedSince: null,
    // Synchro Word
    docFiles: {},            // { cléFichier: { name, at, inclWords, wpp, scope, level, mtime, size, pv, src, pages, k, gdoc, sig, fp } }
    docIgnore: [],           // parties du document que l'utilisateur a choisi d'ignorer
    link: '',                // à plusieurs : le document commun, quand le Journal ne sait pas le lire
    help: '',                // à plusieurs : depuis quel jour le groupe demande un point à son enseignant·e
    syncLog: [],             // dernières synchros : [{ t, s, k, n, d, a, p, w, c: [{ n: partie, d: pages }], x, r, q, u, b, f, ww, rw, cw }] (voir logSync)
    // Éditeur (onglet « Écrire ») : store = où sont gardés les textes ('' pas encore choisi, 'account', 'device'), dev = l'appareil
    // qui les garde en mode 'device', on = le suivi vient de l'éditeur (null : pas encore décidé), typo = typographie française à la
    // frappe, layout = mise en page (voir paper.js), own = chapitres comptés d'après leur texte ({ id: true | false })
    // off = pages écrites ailleurs avant l'éditeur, qui s'ajoutent au texte ({ id de chapitre ou de sous-partie : pages })
    // gone = chapitres retirés du plan dont le texte reste ici : ce que « Remettre au plan » leur rend ({ id: [pages prévues, pages notées à la main, rang, compté d'après son texte (0 ou 1)] })
    // twin = celles qu'on vient d'y noter, et que le texte va peut-être recevoir à son tour ({ id: [pages du texte, pages notées, jour] })
    // cite = les citations ; word : les réglages de Zotero du dernier fichier Word importé ({ style, locale, noteType, bibl }), rendus à l'export
    // moves = parties dont le passage n'a pas encore rejoint, dans les textes, la place que le plan lui donne (voir plan.js)
    // cover = la page de titre et le sommaire à l'export : on (null : pas encore choisi), line = la ligne libre sous le nom
    writer: { store: '', dev: '', on: null, asked: false, typo: true, layout: {}, own: {}, off: {}, twin: {}, gone: {}, moves: [], cite: {}, cover: { on: null, line: '' } },
  };
}

let state        = defaultState();   // le projet ouvert, avec ce qui est commun à tous (voir projets.js)
let currentUser  = null;     // Firebase User object
let _account     = null;     // le document du compte, tel qu'on le connaît : tous les projets
let _proj        = FIRST;    // le projet ouvert
let _others      = [];       // les autres : [{ id, name, s }], relus à chaque arrivée de données
let _saveTimer   = null;     // debounce timer for Firestore writes
let _authMode    = 'signin'; // 'signin' | 'signup'
let _lastForecast = null;    // dernière prévision calculée (objectif du jour…)

/* Les écrits de groupe : la base (commun.js), et le chemin entre elle et l'écran (partage.js). Leurs fenêtres sont dans equipe.js. */
const commun = createCommun({ fs: FS, db, uid: () => (currentUser ? currentUser.uid : null) });
const partage = createPartage({ commun, ctx: {
  open: id => (_loaded && id === _proj && state.group ? state : null),
  busy: () => isBusy() && !planEdit.idle() && !equipe.idle(),
  today: () => todayKey(),
  changed: (id, first, own) => groupChanged(id, first, own),
  list: () => { if (_loaded) render(); },
  hushed: id => { if (_loaded && id === _proj) renderReviewStrip(); },
  lost: (id, why, flat) => groupLost(id, why, flat),
  refused: (id, why) => groupRefused(id, why),
  both: (id, x, who) => { if (_loaded && id === _proj) announce(Groupe.sayBoth(state, x, who), '', { key: 'eq-both', duration: 9000, action: { label: 'Voir', fn: () => openPart(x) } }); },
  get: lsGet, set: lsSet,
} });

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
function num(v, min = 0) { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(min, n) : min; }
function cleanId(id) { return String(id || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40); }

/** Clé stable d'un fichier (sert de nom de champ : lettres, chiffres, « _ »).
 *  Pour les formats lus depuis toujours, l'extension est retirée de la clé (these.docx → « these ») ; pour les
 *  formats ajoutés ensuite (PDF…), elle y reste (these.pdf → « these_pdf ») : le même manuscrit en .docx et en
 *  .pdf fait deux documents distincts, dont les mots ne se comptent pas de la même façon. */
const DOC_EXT = /\.(docx|odt|tex|ltx|md|markdown|mdown|txt|text|rst)$/i;
/** Extension à retirer d'un nom de fichier pour en faire un titre. */
const NAME_EXT = /\.(docx|docm|dotx|odt|fodt|pdf|rtf|tex|ltx|md|markdown|mdown|qmd|rmd|typ|org|adoc|asciidoc|txt|text|rst|zip|html?)$/i;
const PASTE_NAME = 'Texte collé';

function fileKeyOf(name) {
  return normalizeFull(String(name || '').replace(DOC_EXT, '')).replace(/ /g, '_').slice(0, 100) || 'fichier';
}

/** Données Firestore / JSON → état propre (types vérifiés, identifiants sûrs). */
/** Des pages écrites, au dixième (un texte de l'éditeur s'arrête rarement au bas d'une page). */
const pagesOf = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 10) / 10 : 0; };

/** La fiche d'un document lié, remise d'aplomb : la même à l'écriture et à la relecture (sans quoi « Annuler » croirait que quelqu'un d'autre y a touché). */
const docFile = f => ({
  name: String(f.name || '').slice(0, 200),
  at: isDayKey(f.at) ? f.at : null,
  inclWords: Number.isFinite(f.inclWords) ? Math.max(0, Math.round(f.inclWords)) : null,
  wpp: Number.isFinite(f.wpp) && f.wpp >= 80 && f.wpp <= 1500 ? Math.round(f.wpp) : null,
  scope: typeof f.scope === 'string' ? cleanId(f.scope) : '',
  // Niveau de titre des chapitres choisi pour ce fichier : 'auto', 1 à 9, ou null (synchro d'avant la 3.1)
  level: f.level === 'auto' ? 'auto' : (Number.isInteger(f.level) && f.level >= 1 && f.level <= 9 ? f.level : null),
  mtime: Number.isFinite(f.mtime) ? f.mtime : null,
  size: Number.isFinite(f.size) ? f.size : null,
  // Quand son logiciel l'a enregistré : mtime, lui, est la date du téléchargement pour un fichier venu d'un mail
  ...(Number.isFinite(f.saved) ? { saved: f.saved } : {}),        // absent si le fichier ne le dit pas : « null » serait un changement à envoyer au groupe
  // Depuis la 4.1 : pages lues dans le document (pv = 2). src = d'où vient la pagination,
  // pages = longueur du document, k = correction donnée par l'utilisateur (« il fait N pages »).
  pv: f.pv === 2 ? 2 : null,
  src: ['pdf', 'word', 'meta', 'layout', 'density'].includes(f.src) ? f.src : null,
  pages: Number.isFinite(f.pages) && f.pages >= 0 && f.pages < 100000 ? Math.round(f.pages * 10) / 10 : null,
  k: Number.isFinite(f.k) && f.k >= 0.2 && f.k <= 5 ? f.k : null,
  // cal = pages exactes sur pages simulées, à la dernière lecture exacte : elle règle les lectures qui n'ont que la simulation
  cal: Number.isFinite(f.cal) && f.cal >= 0.6 && f.cal <= 1.6 ? f.cal : null,
  // Google Docs lié : identifiant du document et signature de son texte à la dernière synchro
  gdoc: typeof f.gdoc === 'string' && /^[A-Za-z0-9_-]{20,100}$/.test(f.gdoc) ? f.gdoc : null,
  // Fichier lié par son adresse (Dropbox, lien direct) : toujours en https
  url: typeof f.url === 'string' && /^https:\/\/[^\s<>"']{4,800}$/.test(f.url) ? f.url : null,
  sig: typeof f.sig === 'string' && /^[a-z0-9.]{1,40}$/.test(f.sig) ? f.sig : null,
  // Identifiant des empreintes du texte à la dernière synchro (elles-mêmes restent sur l'appareil qui a lu le document)
  fp: typeof f.fp === 'string' && /^[a-z0-9-]{1,24}$/.test(f.fp) ? f.fp : null,
  // Lu depuis la 6.5 : les pages qui ne portent qu'un titre ne sont plus comptées, et les saisies à la main vues alors sont pointées
  bare: f.bare === 1 ? 1 : null,
  // Des saisies étaient pointées à la dernière lecture : s'il n'en reste aucune, un appareil d'avant la 6.5 les a réécrites
  seen: f.seen === 1 ? 1 : null,
  // Un écrit de groupe : la dernière lecture, à quelle heure et par qui
  ...(Number.isFinite(f.t) ? { t: f.t } : {}), ...(typeof f.by === 'string' && f.by ? { by: cleanId(f.by) } : {}),
});

function normalizeState(d) {
  const s = defaultState();
  if (!isObj(d)) return s;
  // Un écrit de groupe : ce qui suit vient de groupes.js, qui l'a déjà remis d'aplomb
  s.group = isObj(d.group) && isGroupId(d.group.id) ? d.group : null;
  const crew = (x, o) => { if (s.group) for (const k of ['who', 'due', 'review', 'reviewDate', 'reviewBy']) if (x[k]) o[k] = Array.isArray(x[k]) ? x[k].slice() : x[k]; };
  const seen = new Set();
  const uniq = id => { let v = cleanId(id) || uid(); while (seen.has(v)) v = uid(); seen.add(v); return v; };
  const title = (t, fb) => (typeof t === 'string' && t.trim() ? t.slice(0, 300) : fb);
  const docRef = (x, o) => {
    if (typeof x.docKey === 'string' && x.docKey) o.docKey = x.docKey.slice(0, 300);
    if (typeof x.docFile === 'string' && /^[a-z0-9_]{1,100}$/.test(x.docFile)) o.docFile = x.docFile;
    // Les parties dont elle a repris les pages, fusionnées avec elle ou retirées du plan (plan.js, took)
    const ex = (Array.isArray(x.ex) ? x.ex : []).map(cleanId).filter(Boolean).slice(-200);
    if (ex.length) o.ex = ex;
    // Ce que son document lui donnait à la dernière lecture : des mots, et des pages (la main a pu en ajouter depuis)
    for (const k of o.docFile ? ['docWords', 'docPages'] : []) if (Number.isFinite(x[k]) && x[k] >= 0) o[k] = tenth(x[k]);
  };
  const normSs = x => {
    if (!isObj(x)) return null;
    const o = { id: uniq(x.id), title: title(x.title, 'Sans titre'), targetPages: num(x.targetPages), writtenPages: pagesOf(x.writtenPages) };
    if (x.autoT === true) o.autoT = true; // objectif réparti automatiquement, pas encore retouché
    if (typeof x.was === 'string' && x.was.trim() && x.was !== o.title) o.was = x.was.slice(0, 300); // renommée au plan : le nom que son texte porte encore
    docRef(x, o);
    crew(x, o);
    return o;
  };
  s.chapters = (Array.isArray(d.chapters) ? d.chapters : []).map(c => {
    if (!isObj(c)) return null;
    const o = {
      id: uniq(c.id),
      title: title(c.title, 'Sans titre'),
      expanded: c.expanded !== false,
      targetPages: num(c.targetPages),
      writtenPages: pagesOf(c.writtenPages),
      subsections: (Array.isArray(c.subsections) ? c.subsections : []).map(normSs).filter(Boolean),
    };
    if (REVIEW_LABELS[c.review]) {
      o.review = c.review;
      if (isDayKey(c.reviewDate)) o.reviewDate = c.reviewDate;
    }
    if (c.moved === true && o.subsections.length > 1) o.moved = true; // sous-parties déplacées au plan : son texte n'a pas encore suivi
    if (c.auto === true && !o.subsections.length && !o.writtenPages) o.auto = true; // ouvert d'office par l'éditeur, encore vide (planBlank)
    if (c.autoT === true && !o.subsections.length) o.autoT = true; // venu de l'éditeur avant qu'un total soit choisi, pas encore retouché (noTotalYet)
    docRef(c, o);
    crew(c, o);
    return o;
  }).filter(Boolean);
  s.startDate     = isDayKey(d.startDate) ? d.startDate : null;
  s.milestones    = Object.assign({ 25: false, 50: false, 75: false, 100: false }, isObj(d.milestones) ? d.milestones : {});
  s.documentTitle = typeof d.documentTitle === 'string' ? d.documentTitle.slice(0, 200) : '';
  s.author        = typeof d.author === 'string' ? d.author.slice(0, 80) : null;
  if (isObj(d.report)) {
    for (const [at, pages] of [['at', 'pages'], ['prevAt', 'prevPages']]) {
      if (isDayKey(d.report[at])) { s.report[at] = d.report[at]; s.report[pages] = pagesOf(d.report[pages]); }
    }
    if (typeof d.report.ask === 'string') s.report.ask = d.report.ask.slice(0, 600);
    if (isDayKey(d.report.asked)) s.report.asked = d.report.asked;
  }
  s.workType      = WORK_TYPES.includes(d.workType) ? d.workType : '';
  s.deadline      = isDayKey(d.deadline) ? d.deadline : null;
  s.deadlineMonth = d.deadlineMonth === true && !!s.deadline;
  // Trois semaines étaient la valeur de départ de tous les comptes jusqu'à la 6.3 : ce n'est un choix que si marginSet le dit
  if (Number.isFinite(d.marginDays) && (d.marginDays !== 21 || d.marginSet === true)) {
    s.marginDays = clamp(Math.round(d.marginDays), 0, 180);
    s.marginSet = true;
  }
  s.dueFrom = s.deadline && isDayKey(d.dueFrom) ? d.dueFrom : '';
  if (Array.isArray(d.writingDays)) {
    const wd = [...new Set(d.writingDays.filter(x => Number.isInteger(x) && x >= 0 && x <= 6))];
    if (wd.length) s.writingDays = wd;
  }
  s.daysFrom = Array.isArray(d.daysFrom) ? d.daysFrom.slice(0, 7).map(k => (isDayKey(k) ? k : '')) : [];
  s.dailyGoal = Number(d.dailyGoal) > 0 ? Math.min(50, Number(d.dailyGoal)) : null;
  s.introLast = d.introLast !== false;
  s.link = s.group ? Groupe.pageLink(d.link) : '';
  s.help = s.group && isDayKey(d.help) ? d.help : '';
  if (typeof d.sessionTime === 'string' && /^\d{2}:\d{2}$/.test(d.sessionTime)) s.sessionTime = d.sessionTime;
  if (Number.isFinite(d.sessionMinutes)) s.sessionMinutes = clamp(Math.round(d.sessionMinutes), SESSION_MIN, SESSION_MAX);
  if (isObj(d.activity)) {
    for (const [k, v] of Object.entries(d.activity)) {
      if (isDayKey(k) && Number.isFinite(Number(v))) s.activity[k] = Number(v);
    }
  }
  for (const f of ['rework', 'cuts']) {
    if (!isObj(d[f])) continue;
    for (const [k, v] of Object.entries(d[f])) {
      if (isDayKey(k) && Number(v) > 0) s[f][k] = Math.min(9999, Math.round(Number(v) * 100) / 100);
    }
  }
  if (isObj(d.wrote)) {
    for (const [k, at] of Object.entries(d.wrote)) {
      if (!isDayKey(k) || !isObj(at)) continue;
      const clean = Object.entries(at).filter(([, v]) => Number(v) > 0).map(([id, v]) => [id, Math.min(9999, Math.round(Number(v) * 100) / 100)]);
      if (clean.length) s.wrote[k] = Object.fromEntries(clean);
    }
  }
  if (isObj(d.time)) {
    for (const [k, list] of Object.entries(d.time)) {
      if (!isDayKey(k) || !Array.isArray(list)) continue;
      const clean = timeAdd(list.slice(0, 96), 0, 0);
      if (clean.length) s.time[k] = clean.slice(0, 96);
    }
  }
  s.daily = cleanDaily(d.daily);
  // Avant la 6.4, rien ne disait si les séances de 9 h avaient été choisies : un horaire à soi, une durée à soi ou un défi le montrent
  // Et un défi prévoit ses jours : sans séances, chacun d'eux passerait pour un jour de repos
  s.sessionsOn = s.daily.on || (typeof d.sessionsOn === 'boolean' ? d.sessionsOn
    : s.sessionTime !== '09:00' || s.sessionMinutes !== 90 || (Array.isArray(d.slots) && d.slots.length > 0));
  s.chrono = cleanChrono(d.chrono);
  if (isObj(d.journal)) {
    for (const [k, arr] of Object.entries(d.journal)) {
      if (!isDayKey(k) || !Array.isArray(arr)) continue;
      s.journal[k] = arr.filter(isObj).map(e => {
        const kind = entryKind(e);                 // autre travail de thèse, ou joker
        const o = {
          p: Number(e.p) || 0,
          s: kind ? kindTag(kind) : (typeof e.s === 'string' ? e.s : null),
          n: typeof e.n === 'string' ? e.n.slice(0, 500) : '',
          m: clamp(Math.round(Number(e.m) || 0), 0, 5),
          t: typeof e.t === 'string' ? e.t.slice(0, 5) : '',
        };
        if (kind) o.k = kind;
        if (Number(e.c) > 0 && o.p > 0) o.c = Math.min(o.p, Number(e.c));   // pages déjà trouvées dans le document suivi
        if (e.q && o.p > 0) o.q = 1;                                        // notées d'un geste, sur la partie en cours
        return o;
      });
    }
  }
  s.trackedSince = isDayKey(d.trackedSince) ? d.trackedSince : null;
  if (Array.isArray(d.slots)) {
    // Enregistrés sous la forme { d, t, m } ; l'ancienne forme [jour, heure, minutes] (copie locale d'avant la 5.0) est lue aussi
    s.slots = d.slots.map(x => (Array.isArray(x) ? x : isObj(x) ? [x.d, x.t, x.m] : null))
      .filter(x => x && Number.isInteger(x[0]) && x[0] >= 0 && x[0] <= 6 && /^\d{2}:\d{2}$/.test(x[1]) && Number.isFinite(x[2]))
      .map(x => [x[0], x[1], clamp(Math.round(x[2]), SESSION_MIN, SESSION_MAX)]).slice(0, 7);
  }
  if (Number.isFinite(d.alarmMin)) s.alarmMin = clamp(Math.round(d.alarmMin), 0, 1440);
  s.calSent = cleanSent(d.calSent);
  if (Number.isFinite(d.meetWeeks)) s.meetWeeks = clamp(Math.round(d.meetWeeks), 0, 12);
  if (Array.isArray(d.pauses)) {
    s.pauses = d.pauses.filter(p => isObj(p) && isDayKey(p.from) && isDayKey(p.to) && p.to >= p.from)
      .map(p => ({ from: p.from, to: p.to, kind: isPauseKind(p.kind) ? p.kind : 'autre' }))
      .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)).slice(-120);
  }
  s.extraDays = cleanDays(d.extraDays);
  s.sessions = cleanSessions(d.sessions);
  s.dates = cleanDates(d.dates);
  if (isObj(d.defis)) {
    s.defis = {
      won: [...new Set((Array.isArray(d.defis.won) ? d.defis.won : []).filter(w => typeof w === 'string' && /^\d{4}-S\d{2}$/.test(w)))].slice(-120),
      off: d.defis.off === true,
    };
  }
  if (isObj(d.docFiles)) {
    for (const [k, f] of Object.entries(d.docFiles)) {
      if (isObj(f) && /^[a-z0-9_]{1,100}$/.test(k)) s.docFiles[k] = docFile(f);
    }
  } else if (isObj(d.lastDocImport) && d.lastDocImport.name) {
    // Données de la v2.0 : un seul fichier, sans détail
    s.docFiles[fileKeyOf(d.lastDocImport.name)] = docFile({ name: d.lastDocImport.name, at: d.lastDocImport.at });
  }
  // Jusqu'à la 6.4, les morceaux d'un chapitre que le document ne découpait pas ne disaient pas d'où venaient leurs pages
  for (const ch of s.chapters) {
    const f = s.docFiles[ch.docFile];
    if (f && !f.bare && ch.subsections.every(x => !x.docFile)) for (const x of ch.subsections) x.docFile = ch.docFile;
  }
  if (Array.isArray(d.docIgnore)) {
    s.docIgnore = [...new Set(d.docIgnore.filter(x => typeof x === 'string' && x).map(x => x.slice(0, 400)))].slice(0, 300);
  }
  if (Array.isArray(d.syncLog)) {
    const num = v => (Number.isFinite(v) ? Math.round(v * 100) / 100 : 0);
    s.syncLog = d.syncLog.filter(e => isObj(e) && typeof e.t === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(e.t)).map(e => ({
      t: e.t,
      s: typeof e.s === 'string' && /^\d{2}:\d{2}$/.test(e.s) ? e.s : '',   // séance suivie en direct : l'heure de sa première relecture
      k: typeof e.k === 'string' && /^[a-z0-9_]{1,100}$/.test(e.k) ? e.k : '',
      n: String(e.n || '').slice(0, 80),
      d: isDayKey(e.d) ? e.d : e.t.slice(0, 10),
      a: num(e.a),
      p: num(e.p),
      o: e.o ? 1 : 0,                              // trouvé à l'ouverture, dans un document qui ne dit pas de quand
      w: Number.isFinite(e.w) ? Math.round(e.w) : null,
      c: (Array.isArray(e.c) ? e.c : []).filter(x => isObj(x) && typeof x.n === 'string' && Number.isFinite(x.d)).slice(0, SYNC_PARTS).map(x => ({ n: x.n.slice(0, 60), d: num(x.d) })),
      x: ['new', 'plan'].includes(e.x) ? e.x : '',
      // Pages retravaillées et coupées ; empreintes après la synchro ; mots écrits, retravaillés, coupés (null : non mesuré)
      r: Math.max(0, num(e.r)),
      q: e.q ? 1 : 0,                              // retravaillées, ou seulement relues et corrigées
      u: Math.max(0, num(e.u)),
      b: Math.max(0, num(e.b)),
      f: typeof e.f === 'string' && /^[a-z0-9-]{1,24}$/.test(e.f) ? e.f : '',
      ww: Number.isFinite(e.ww) ? Math.max(0, Math.round(e.ww)) : null,
      rw: Number.isFinite(e.rw) ? Math.max(0, Math.round(e.rw)) : 0,
      cw: Number.isFinite(e.cw) ? Math.max(0, Math.round(e.cw)) : 0,
    })).slice(-SYNC_KEEP);
  }
  if (isObj(d.writer)) {
    const w = d.writer;
    s.writer.store = w.store === 'account' || w.store === 'device' ? w.store : '';
    s.writer.dev = typeof w.dev === 'string' && /^[a-z0-9]{6,24}$/.test(w.dev) ? w.dev : '';
    s.writer.on = w.on === true ? true : w.on === false ? false : null;
    s.writer.asked = w.asked === true;
    s.writer.typo = w.typo !== false;
    if (isObj(w.layout)) {
      for (const k of ['font', 'size', 'line', 'margin', 'para', 'align']) {
        const v = w.layout[k];
        if (typeof v === 'string') s.writer.layout[k] = v.slice(0, 40);
        else if (Number.isFinite(v)) s.writer.layout[k] = v;
      }
    }
    // Passages dont la partie a changé de chapitre au plan, et qui n'ont pas encore suivi (voir passages.js)
    s.writer.moves = (Array.isArray(w.moves) ? w.moves : []).filter(m => isObj(m) && cleanId(m.id) && (m.from === '' || cleanId(m.from))).slice(0, 400)
      .map(m => ({ id: m.id, from: m.from, ...(typeof m.was === 'string' && m.was ? { was: m.was.slice(0, 300) } : {}), ...(m.lead === true ? { lead: true } : {}),
        ...(Array.isArray(m.but) ? { but: m.but.filter(p => isObj(p) && cleanId(p.id)).slice(0, 100).map(p => ({ id: p.id, title: String(p.title || '').slice(0, 300) })) } : {}),
        ...(cleanId(m.as) ? { as: m.as } : {}), ...(cleanId(m.to) ? { to: m.to } : {}),
        ...(cleanId(m.into) ? { into: m.into, p: Math.min(9999, Math.max(0, Math.round((Number(m.p) || 0) * 10) / 10)) } : {}) }));
    if (isObj(w.own)) {
      // Un chapitre devenu sous-partie garde sa réponse tant que son texte n'a pas rejoint l'autre
      const ids = new Set([...s.chapters.map(c => c.id), ...s.writer.moves.map(m => m.from)]);
      for (const [k, v] of Object.entries(w.own)) if (ids.has(k) && typeof v === 'boolean') s.writer.own[k] = v;
    }
    if (isObj(w.off)) {
      const leaves = new Set(s.chapters.flatMap(c => [c.id, ...c.subsections.map(x => x.id)]));
      for (const [k, v] of Object.entries(w.off)) if (leaves.has(k) && Number(v) > 0) s.writer.off[k] = Math.min(9999, Math.round(Number(v) * 10) / 10);
    }
    if (isObj(w.gone)) {
      const here = new Set(s.chapters.flatMap(c => [c.id, ...c.subsections.map(x => x.id)]));
      for (const [k, t] of Object.entries(w.gone).slice(-100)) if (cleanId(k) && !here.has(k) && Array.isArray(t) && t.length === 4 && t.every(v => v >= 0 && v <= 9999)) s.writer.gone[k] = t.map(Number);
    }
    if (isObj(w.twin)) {
      for (const [k, t] of Object.entries(w.twin)) if (s.writer.off[k] && Array.isArray(t) && t[0] >= 0 && t[1] > 0 && isDayKey(t[2])) s.writer.twin[k] = [tenth(t[0]), tenth(t[1]), t[2]];
    }
    if (isObj(w.cite)) {
      // Un réglage simple ajouté par une version suivante (le style, par exemple) est gardé tel quel : cet appareil, pas encore à jour, l'effacerait du compte
      for (const [k, v] of Object.entries(w.cite).slice(0, 20)) {
        if (/^[a-z][a-zA-Z0-9]{0,23}$/.test(k) && (typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= 300))) s.writer.cite[k] = v;
      }
      const text = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
      const z = w.cite.word;
      if (isObj(z)) s.writer.cite.word = { style: text(z.style, 200), locale: text(z.locale, 20), noteType: z.noteType ? 1 : 0, bibl: text(z.bibl, 20000) };
    }
    if (isObj(w.cover)) s.writer.cover = { on: typeof w.cover.on === 'boolean' ? w.cover.on : null, line: typeof w.cover.line === 'string' ? w.cover.line.slice(0, 160) : '' };
    // En 6.3, ouvrir l'éditeur suffisait à lui confier le suivi : « +1 page » disparaissait sans qu'une ligne ait été
    // écrite. Sans décision de sa part (asked), ni chapitre compté d'après son texte, ni document suivi, qui notait
    // ses pages à la main les note encore.
    if (s.writer.on === true && !s.writer.asked && !Object.values(s.writer.own).includes(true) && !Object.keys(s.docFiles).length
      && Object.values(s.activity).some(v => v > 0)) s.writer.on = null;
  }
  return s;
}

function serializeState(of = state) {
  const state = of;
  return {
    version:        2,
    workType:       state.workType,
    chapters:       state.chapters,
    startDate:      state.startDate,
    milestones:     state.milestones,
    documentTitle:  state.documentTitle,
    author:         state.author,
    report:         state.report,
    deadline:       state.deadline,
    deadlineMonth:  state.deadlineMonth,
    marginDays:     state.marginDays,
    marginSet:      state.marginSet,
    dueFrom:        state.dueFrom,
    writingDays:    state.writingDays,
    daysFrom:       state.daysFrom,
    dailyGoal:      state.dailyGoal,
    introLast:      state.introLast,
    sessionsOn:     state.sessionsOn,
    sessionTime:    state.sessionTime,
    sessionMinutes: state.sessionMinutes,
    slots:          state.slots.map(x => ({ d: x[0], t: x[1], m: x[2] })),   // jamais de tableau dans un tableau : Firestore le refuse
    alarmMin:       state.alarmMin,
    calSent:        state.calSent,
    meetWeeks:      state.meetWeeks,
    pauses:         state.pauses,
    extraDays:      state.extraDays,
    sessions:       state.sessions,
    dates:          state.dates,
    defis:          state.defis,
    daily:          state.daily,
    chrono:         packChrono(state.chrono),
    activity:       state.activity,
    rework:         state.rework,
    cuts:           state.cuts,
    wrote:          state.wrote,
    time:           state.time,
    journal:        state.journal,
    trackedSince:   state.trackedSince,
    docFiles:       state.docFiles,
    docIgnore:      state.docIgnore,
    syncLog:        state.syncLog,
    writer:         state.writer,
  };
}

/* ============================================================
   PROJETS — ce que le compte range, et ce que l'application en ouvre (voir projets.js)
============================================================ */
/** Installe un état lu dans la base, dans une sauvegarde ou dans la copie d'un « Annuler ». */
function adopt(raw) {
  state = normalizeState(raw);
  readOthers();
}
/** Installe le projet ouvert, tel que le compte (ou le groupe) le connaît. */
function adoptOpen() {
  adopt(rawOf(_proj));
  _common = state.group ? commonOf() : null;
}

/** Les données d'un projet : dans le compte ou, pour un écrit de groupe, celles du groupe réunies aux miennes. */
const rawOf = id => (partage.has(id) ? partage.raw(id, openRaw(_account, id)) : openRaw(_account, id));
/** Mes projets, puis mes écrits de groupe. Qui n'est là que pour un groupe ne voit pas son premier projet, resté vide. */
function allIds() {
  const [solo, team] = [projectIds(_account), partage.ids()];
  const bare = team.length > 0 && solo.length === 1 && solo[0] !== _proj && isBlank(normalizeState(openRaw(_account, solo[0])));
  return [...(bare ? [] : solo), ...team];
}

/** Les autres projets : leurs noms, et ce qu'ils ajoutent à la série, à l'agenda et à la fiche de la promo. Un groupe n'y ajoute que ma part. */
function readOthers() {
  _others = allIds().filter(id => id !== _proj).map(id => ({ id, s: normalizeState(rawOf(id)) }));
  const names = projectNames(projectStates().map(nameable));
  for (const o of _others) o.name = names[o.id];
  state.elsewhere = elsewhereOf(_others.map(o => (o.s.group ? { ...o, s: myView(o.s) } : o)));
}
const nameable = x => ({ id: x.id, title: x.s.documentTitle, type: x.s.workType, blank: !x.s.group && isBlank(x.s), team: !!x.s.group });
/** Un écrit de groupe, vu d'une seule personne : ses pages sont celles de ses parties. La série, les défis et la fiche de la promo la regardent, elle. */
const myView = s => { const activity = Groupe.paceOf(s, s.group.me); return new Proxy(s, { get: (o, k) => (k === 'activity' ? activity : o[k]) }); };
const mine = () => (state.group ? myView(state) : state);
/** Les pages d'un jour, comme elles se disent à la personne. */
const dayPages = day => Math.max(0, writtenOn(mine(), day));
/** Les mêmes, dans les messages du plan : à deux sur une partie, une page de plus en reste une, comme sur la carte « Aujourd'hui ». */
const planDay = day => (state.group ? Groupe.myDay(state, day) : dayPages(day));
/** Cette partie est-elle à moi ? Seul, toujours ; dans un groupe, celles qui portent mon prénom. */
const ownPart = id => !state.group || Groupe.whoOf(state, id, todayKey()).mine;
const myStreak = () => streak(mine(), todayKey());

/** Tous les projets, dans leur ordre de création, celui qui est ouvert compris ; les écrits de groupe après les miens. */
function projectStates() {
  const team = partage.ids();
  const at = id => (id === FIRST ? '' : isGroupId(id) ? `~${String(team.indexOf(id)).padStart(3, '0')}` : id);
  return [{ id: _proj, s: state }, ..._others].sort((a, b) => (at(a.id) < at(b.id) ? -1 : 1));
}

function projectList() {
  const all = projectStates();
  const names = projectNames(all.map(nameable));
  return all.map(({ id, s }) => ({ id, name: names[id], type: workOf(s.workType), deadline: s.deadline, blank: !s.group && isBlank(s), team: s.group ? Groupe.placesOf(s.group.m).length : 0, on: id === _proj, ...(s.group ? Groupe.sums(s.chapters) : totalsOf(s.chapters)) }));
}

/** Ce que l'appareil garde pour un projet porte le nom du compte, suivi de celui du projet à partir du deuxième. */
const scope = (proj = _proj) => (currentUser ? currentUser.uid : '') + (proj === FIRST ? '' : '.' + proj);

/** Celui dont la promo montre l'avancement : le premier, sauf choix contraire. */
function shownProject() {
  const ids = projectIds(_account);
  const id = _account && ids.includes(_account.shown) ? _account.shown : ids[0];
  return id === _proj ? { id, s: state } : _others.find(o => o.id === id) || { id, s: normalizeState(openRaw(_account, id)) };      // jamais un écrit de groupe
}

/** Le document du compte en entier, remis au propre : pour une sauvegarde complète, ou pour en réécrire une. Les écrits de groupe n'y sont pas. */
function wholeAccount() {
  const parts = projectStates().filter(x => !x.s.group).map(x => ({ id: x.id, flat: serializeState(x.s) }));
  const out = joinRaw(parts, _proj, serializeState(defaultState()), serializeState());
  if (parts.length > 1) {
    out.proj = _proj;
    const shown = shownProject().id;
    if (shown !== parts[0].id) out.shown = shown;
  }
  return out;
}

/** Le compte et le projet ouverts maintenant. Une lecture qui aboutit après un changement n'écrit nulle part. */
function stillHere() {
  const at = scope();
  return () => _loaded && !!currentUser && scope() === at;
}

/** Oublie ce qui tenait au projet précédent : suivi en direct, documents liés, éditeur, jour choisi dans l'agenda. */
function resetProject() {
  _linked = [];
  _prints.clear();
  liveReset();
  _pendingReview = null;
  _aside = '';
  Object.assign(_syncState, { at: 0, refused: 0, failed: 0, error: '' });
  _linkChecked.clear();
  _autoSkip.clear();
  _forceReview.clear();
  _shelfShown = false;
  _lastForecast = null;
  _start = '';
  forgetObTotal();
  _obPlan = '';
  const typing = document.getElementById('planText');
  if (typing) typing.value = '';
  dropStaleUndo();
  agenda.reset();
  resetWriter();
}

/** Range le projet ouvert, puis ouvre celui-ci. Un projet resté vide ne laisse pas de trace. */
async function openProject(id, stay = false) {
  if (!requireReady()) return;
  if (id === _proj) { if (!stay) setView('these'); return; }
  const user = currentUser;
  if (_writer) await _writer.closing().catch(e => console.warn('Éditeur :', e));
  if (currentUser !== user || !_loaded || !allIds().includes(id)) return;
  const blank = !state.group && isBlank(state) ? _proj : '';
  if (_saveTimer) saveNow();
  enterProject(id);
  if (blank) eraseProject(blank);
  rememberOpen();
  if (stay) setView('write');
}

/** Le projet ouvert est celui qu'on retrouvera la prochaine fois, ici ou sur un autre appareil. */
function rememberOpen() {
  setDoc(userDocRef(), asRaw({ proj: _proj }, firstMarks()), { merge: true }).catch(e => console.warn('Projet ouvert :', e));
}
/** Ces champs du projet ouvert, rangés à leur place dans le document du compte. */
const asRaw = (patch, own) => (!Object.keys(own).length ? patch : Object.assign(patch, _proj === FIRST ? own : { projects: { [_proj]: own } }));
/**
 * Ce que l'ouverture d'un projet note une fois pour toutes, sans attendre un enregistrement : depuis quand on le suit, et d'où se compte
 * sa date de rendu. Un compte d'avant (6.4.0) n'en a pas : sans cela, le temps gardé pour relire serait recompté chaque jour, et fondrait.
 */
function firstMarks() {
  if (state.group) return {};
  const raw = openRaw(_account, _proj);
  const own = {};
  if (!state.trackedSince) state.trackedSince = todayKey();
  if (!raw.trackedSince) own.trackedSince = state.trackedSince;
  markDue();
  if (state.deadline && !_pendingRemote && raw.deadline === state.deadline && !raw.dueFrom) own.dueFrom = state.dueFrom;
  return own;
}

function enterProject(id) {
  resetProject();
  setView('these', false, true);
  _pendingRemote = null;
  _proj = id;
  if (_account) _account.proj = id;
  adoptOpen();
  if (!state.trackedSince && !state.group) state.trackedSince = todayKey();
  notePlace('', false);
  render();
  syncTitleInput();
  initPrints();
  initLinkedFiles();
  leftSoon(6000);
}

/** Le compte a-t-il la place d'un projet de plus ? more : les données de celui qu'on voudrait y ranger. */
const hasRoom = (more = null) => projectIds(_account).length < MAX_PROJECTS && JSON.stringify([_account, more]).length <= MAX_BYTES;

/** Un projet de plus : le tableau de bord s'ouvre sur « Je rédige… », comme au premier jour. */
async function addProject() {
  if (!requireReady()) return;
  if (!state.group && isBlank(state)) { setView('these'); return; }
  const user = currentUser;
  if (_writer) await _writer.closing().catch(e => console.warn('Éditeur :', e));
  if (currentUser !== user || !_loaded) return;
  if (_saveTimer || !_account) saveNow();
  if (!hasRoom()) {
    toast('Votre compte est plein : supprimez un projet terminé (après l\'avoir exporté) pour en commencer un autre.', 'warn', { duration: 8000 });
    return;
  }
  const id = _account.gone || !allIds().includes(FIRST) ? FIRST : uid();          // la place du premier projet est libre s'il a été supprimé, ou s'il n'a jamais servi
  _account = id === FIRST ? { ..._account, gone: false } : overlay(_account, { projects: { [id]: {} } });
  enterProject(id);
  saveNow(true);
  rememberOpen();
}

/** Un état, tel qu'il se rangerait dans le compte comme un projet de plus. */
const newRaw = s => closeRaw(serializeState(normalizeState({ ...s, group: null })), uid());
/** Range un projet de plus dans le compte, sans l'ouvrir. s : son état. Renvoie son identifiant, ou '' si le compte est plein : à qui appelle de le dire. */
function storeProject(s) {
  const one = newRaw(s);
  const [id] = Object.keys(one.projects);
  if (!hasRoom(one.projects)) return '';
  const bare = _proj !== FIRST && projectIds(_account)[0] === FIRST && isBlank(normalizeState(openRaw(_account, FIRST)));      // le premier projet n'a jamais servi
  const patch = { ...(_account && _account.version >= 2 ? {} : commonOf()), ...(bare ? { gone: true } : {}), ...signed(), projects: one.projects };
  _account = overlay(_account, patch);
  if (_pendingRemote) _pendingRemote = _account;
  setDoc(userDocRef(), patch, { merge: true }).catch(e => console.error('Projet rangé :', e));
  readOthers();
  render();
  return id;
}

/** Les textes d'un projet : un par chapitre, et ceux de chapitres rangés ailleurs au plan que leurs passages n'ont pas encore quittés. */
const textsOf = s => [...new Set([...s.chapters.map(c => c.id), ...s.writer.moves.map(m => m.from).filter(Boolean)])];

/** Supprime un projet : son plan, son journal, ses textes. Les autres, les défis et l'agenda ne bougent pas. */
async function removeProject(id) {
  if (!requireReady()) return;
  if (isGroupId(id)) { equipe.quit(id); return; }
  const list = projectList();
  const p = list.find(x => x.id === id);
  if (!p || list.length < 2) return;
  const s = id === _proj ? state : _others.find(o => o.id === id).s;
  if (!isBlank(s)) {
    if (!confirm(`Supprimer « ${p.name} » ?\n\nSon plan, ses ${fmt1(p.written)} pages notées, son journal et ses textes seront effacés. Vos autres projets, vos défis et votre agenda ne bougent pas.`)) return;
    if (!confirm('Dernière confirmation : ce projet ne pourra pas être retrouvé.\n\nPour en garder une copie, annulez, puis ouvrez Menu et « Exporter une sauvegarde ».')) return;
  }
  const user = currentUser;
  // Les textes d'abord demandés au compte : sans réponse, rien ne s'efface. Ceux qu'un autre projet emploie aussi restent
  let texts = null;
  let there = [];
  const shared = new Set([...(_proj === id || state.group ? [] : textsOf(state)), ..._others.filter(o => o.id !== id && !o.s.group).flatMap(o => textsOf(o.s))]);      // les textes d'un groupe sont avec lui
  const mine = textsOf(s).filter(x => !shared.has(x));
  if (state.writer.store) {
    try {
      texts = await textsStore();
      there = await Promise.all(mine.map(x => texts.versionsThere(x)));
    } catch (e) {
      console.warn('Textes du projet supprimé :', e);
      toast('Pour supprimer ce projet et ses textes de votre compte, il faut une connexion. Réessayez.', 'warn', { duration: 8000 });
      return;
    }
  }
  if (currentUser !== user) return;
  if (id === _proj) {
    if (_writer) await _writer.closing().catch(() => {});
    if (_saveTimer) saveNow();
    enterProject(list.find(x => x.id !== id).id);
    rememberOpen();
  }
  try {
    if (texts) {
      const images = await imagesStore();
      const pics = [];
      for (let i = 0; i < mine.length; i++) pics.push(...await texts.remove(mine[i], there[i]));
      if (pics.length) images.tidy(pics).catch(e => console.warn('Images : ménage', e));
    }
  } catch (e) { console.warn('Textes du projet supprimé :', e); }
  if (currentUser !== user) return;
  eraseProject(id);
  toast(`« ${p.name} » est supprimé.`, '');
}

/** La date et l'auteur d'une écriture, pour que les autres appareils la reprennent. */
function signed() {
  const mark = { updatedAt: new Date().toISOString(), clientId: CLIENT_ID };
  _lastStamp = stampOf(mark);
  return mark;
}

/** Retire un projet du document du compte, et de cet appareil. */
function eraseProject(id) {
  if (!_account || !currentUser) return;
  const patch = _account.shown === id ? { shown: '' } : {};
  if (id === FIRST) {
    // Le premier projet est en tête du document : on vide sa place, et le prochain projet la reprendra
    const none = serializeState(defaultState());
    const data = { ...patch, ...signed(), gone: true, writer: {} };
    for (const f of PROJECT_FIELDS) data[f] = none[f];
    for (const f of ['on', 'asked', 'layout', 'own', 'off', 'moves', 'cite', 'cover']) data.writer[f] = none.writer[f];
    if (_account.lastDocImport) data.lastDocImport = FS.deleteField();
    const { lastDocImport, ...rest } = _account;    // eslint-disable-line no-unused-vars
    _account = { ...rest, ...data, writer: { ...(rest.writer || {}), ...data.writer } };
    delete _account.lastDocImport;
    setDoc(userDocRef(), data, { mergeFields: Object.keys(data).flatMap(k => (k === 'writer' ? Object.keys(data.writer).map(x => `writer.${x}`) : [k])) }).catch(e => console.error('Projet supprimé :', e));
  } else {
    const projects = { ..._account.projects };
    delete projects[id];
    const mark = signed();
    _account = { ..._account, ...patch, ...mark, projects };
    setDoc(userDocRef(), { ...patch, ...mark, projects: { [id]: FS.deleteField() } }, { merge: true }).catch(e => console.error('Projet supprimé :', e));
  }
  const owner = scope(id);
  forgetPrints(owner);
  for (const k of ['jdb_lastSection_' + owner + '_at', ...['jdb_lastSection_', 'jdb_setup_', 'jdb_live_', 'jdb_away_'].map(x => x + owner)]) { try { localStorage.removeItem(k); } catch { /* ignoré */ } }
  if (canLink()) { _linkedAway = _linkedAway.filter(l => (l.proj || FIRST) !== id); saveLinked(); }
  readOthers();
  render();
}

/** Le projet que voit la promo. */
function showProject(id) {
  if (!_account || !projectIds(_account).includes(id)) return;
  _account.shown = id;
  setDoc(userDocRef(), { shown: id }, { merge: true }).catch(e => console.warn('Projet montré :', e));
  promo.publishSoon();
}

/* ============================================================
   AUTH — UI HELPERS
============================================================ */
function authErrorMsg(code) {
  const map = {
    'auth/invalid-email':          'Adresse email invalide.',
    'auth/invalid-credential':     'Email ou mot de passe incorrect. Si vous vous êtes inscrit·e avec Google, utilisez « Continuer avec Google ».',
    'auth/user-not-found':         'Aucun compte trouvé avec cet email.',
    'auth/wrong-password':         'Mot de passe incorrect.',
    'auth/email-already-in-use':   'Cet email est déjà utilisé par un autre compte.',
    'auth/weak-password':          'Mot de passe trop faible (minimum 6 caractères).',
    'auth/operation-not-allowed':  'Méthode de connexion non activée dans Firebase.',
    'auth/popup-blocked':          'Popup bloquée : autorisez les fenêtres popup.',
    'auth/network-request-failed': 'Erreur réseau : vérifiez votre connexion.',
    'auth/too-many-requests':      'Trop de tentatives. Patientez quelques minutes avant de réessayer.',
  };
  return map[code] || 'Une erreur est survenue. Veuillez réessayer.';
}

function showAuthError(msg) {
  const el = document.getElementById('authError');
  el.textContent = msg;
  el.classList.remove('auth-success');
  el.classList.add('show');
  keepField();                     // validé au clavier : l'erreur se lit sans le refermer
}
function showAuthSuccess(msg) {
  const el = document.getElementById('authError');
  el.textContent = msg;
  el.classList.add('show', 'auth-success');
}
function clearAuthError() {
  const el = document.getElementById('authError');
  el.classList.remove('show', 'auth-success');
}
function authBtnLabel() {
  return _authMode === 'signin' ? 'Se connecter' : 'Créer mon compte';
}
function setAuthBtnLoading(on) {
  const btn = document.getElementById('authSubmitBtn');
  btn.disabled    = on;
  btn.textContent = on ? 'Chargement…' : authBtnLabel();
}

/* Fautes de frappe fréquentes dans les adresses email
   (un compte a déjà été créé avec « gmaim.com »…) */
const DOMAIN_FIXES = {
  'gmaim.com': 'gmail.com', 'gmial.com': 'gmail.com', 'gmai.com': 'gmail.com', 'gamil.com': 'gmail.com',
  'gmal.com': 'gmail.com', 'gnail.com': 'gmail.com', 'gmaill.com': 'gmail.com', 'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com', 'gmail.fr': 'gmail.com', 'gmail.om': 'gmail.com', 'gmali.com': 'gmail.com',
  'hotmial.com': 'hotmail.com', 'hotmal.com': 'hotmail.com', 'hotmail.co': 'hotmail.com', 'hotmial.fr': 'hotmail.fr',
  'hotmal.fr': 'hotmail.fr', 'hotmai.fr': 'hotmail.fr', 'yahou.fr': 'yahoo.fr', 'yaho.fr': 'yahoo.fr',
  'yahooo.fr': 'yahoo.fr', 'outlok.fr': 'outlook.fr', 'outlok.com': 'outlook.com', 'orage.fr': 'orange.fr',
  'oange.fr': 'orange.fr', 'wanado.fr': 'wanadoo.fr', 'laposte.fr': 'laposte.net', 'lapost.net': 'laposte.net',
  'icloud.fr': 'icloud.com', 'iclou.com': 'icloud.com', 'iclod.com': 'icloud.com',
};
let _emailSuggestion = null;
let _typoWarnedFor   = null;

function suggestEmail(raw) {
  const m = /^([^@\s]+)@([^@\s]+)$/.exec(String(raw).trim().toLowerCase());
  if (!m) return null;
  const dom = m[2];
  if (DOMAIN_FIXES[dom]) return `${m[1]}@${DOMAIN_FIXES[dom]}`;
  if (/\.con$/.test(dom)) return `${m[1]}@${dom.replace(/\.con$/, '.com')}`;
  if (/^(gmail|icloud)$/.test(dom)) return `${m[1]}@${dom}.com`;
  if (/^(hotmail|yahoo|outlook|orange|free|sfr|wanadoo)$/.test(dom)) return `${m[1]}@${dom}.fr`;
  return null;
}

function checkEmailTypo() {
  const box = document.getElementById('emailSuggest');
  _emailSuggestion = suggestEmail(document.getElementById('authEmail').value);
  if (!_emailSuggestion) { box.classList.add('hidden'); return false; }
  box.innerHTML = `Vouliez-vous dire <button type="button" onclick="applyEmailSuggestion()">${esc(_emailSuggestion)}</button> ?`;
  box.classList.remove('hidden');
  return true;
}

function applyEmailSuggestion() {
  if (!_emailSuggestion) return;
  document.getElementById('authEmail').value = _emailSuggestion;
  document.getElementById('emailSuggest').classList.add('hidden');
  _emailSuggestion = null;
  document.getElementById('authPassword').focus();
}

/* ============================================================
   AUTH — OPERATIONS (exposed to window below)
============================================================ */
function switchAuthTab(mode) {
  _authMode = mode;
  document.getElementById('tabSignin').classList.toggle('active', mode === 'signin');
  document.getElementById('tabSignup').classList.toggle('active', mode === 'signup');
  document.getElementById('authSubmitBtn').textContent = authBtnLabel();
  document.getElementById('forgotPasswordRow').style.display  = mode === 'signin' ? '' : 'none';
  document.getElementById('authPwRule').classList.toggle('hidden', mode !== 'signup');
  document.getElementById('authPassword').autocomplete = mode === 'signup' ? 'new-password' : 'current-password';
  showPassword(false);
  clearAuthError();
}

/** Relire son mot de passe avant de l'envoyer : cela évite de le taper deux fois. */
function showPassword(on = document.getElementById('authPassword').type === 'password') {
  const eye = document.getElementById('authPwEye');
  document.getElementById('authPassword').type = on ? 'text' : 'password';
  eye.textContent = on ? 'Masquer' : 'Afficher';
  eye.setAttribute('aria-label', `${eye.textContent} le mot de passe`);
}

async function handleForgotPassword() {
  const email = document.getElementById('authEmail').value.trim();
  if (!email) {
    showAuthError('Entrez votre adresse email pour recevoir le lien de réinitialisation.');
    return;
  }
  clearAuthError();
  try {
    await sendPasswordResetEmail(auth, email);
    showAuthSuccess('Email de réinitialisation envoyé ! Vérifiez votre boîte mail (et les spams).');
  } catch (e) {
    showAuthError(authErrorMsg(e.code));
  }
}

async function handleAuthSubmit() {
  const email    = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  if (!email || !password) { showAuthError('Veuillez remplir tous les champs.'); return; }
  if (_authMode === 'signup') {
    if (password.length < 6) { showAuthError(authErrorMsg('auth/weak-password')); return; }
    // Faute de frappe probable : on prévient une fois avant de créer le compte
    if (checkEmailTypo() && _typoWarnedFor !== email) {
      _typoWarnedFor = email;
      showAuthError('Vérifiez votre adresse email : elle contient peut-être une faute de frappe.');
      return;
    }
  }
  clearAuthError();
  showPassword(false);          // masqué à l'envoi : le navigateur le reconnaît, et personne ne le lit par-dessus l'épaule
  setAuthBtnLoading(true);
  try {
    if (_authMode === 'signin') {
      await signInWithEmailAndPassword(auth, email, password);
    } else {
      await createUserWithEmailAndPassword(auth, email, password);
    }
    // onAuthStateChanged handles the rest
  } catch (e) {
    if (e.code === 'auth/email-already-in-use') {
      switchAuthTab('signin');
      showAuthSuccess('Vous avez déjà un compte avec cet email : cliquez sur « Se connecter ».');
    } else {
      showAuthError(authErrorMsg(e.code));
    }
  } finally {
    setAuthBtnLoading(false);
  }
}

async function googleSignIn() {
  clearAuthError();
  try {
    await signInWithPopup(auth, new GoogleAuthProvider());
  } catch (e) {
    if (e.code !== 'auth/popup-closed-by-user' && e.code !== 'auth/cancelled-popup-request') {
      showAuthError(authErrorMsg(e.code));
    }
  }
}

async function signOutUser() {
  // Des textes écrits ici ont une copie sur cet appareil : sur un ordinateur partagé, on propose de l'effacer en partant
  let mine = 0;
  if (state.writer.store) { try { mine = (await (await textsStore()).all()).size; } catch { /* éditeur jamais ouvert ici */ } }
  if (!currentUser) return;
  const only = mine > 0 && state.writer.store !== 'account';      // ils ne sont qu'ici : les effacer, ce serait les perdre
  const team = groupsHere(currentUser.uid).length > 0;
  if (!only && (mine || team)) {
    setText('outSay', `${mine ? `Vos textes sont dans votre compte${team ? ', ceux d\'un groupe avec ce groupe' : ''}` : 'Les textes de votre groupe sont gardés avec lui'}. Cet appareil en a aussi une copie, pour pouvoir écrire sans réseau.`);
    document.getElementById('outClean').checked = false;
    openModal('outModal');
    return;
  }
  if (!confirm(only
    ? 'Se déconnecter ?\n\nVos textes sont gardés sur cet appareil seulement : ils y restent, et vous les retrouverez ici en vous reconnectant.'
    : 'Se déconnecter ?')) return;
  await quitAccount();
}

async function quitAccount() {
  // Le texte en cours d'écriture d'abord ; ce qui n'aurait pas eu le temps de partir attend la prochaine connexion
  if (_writer) await _writer.closing(4000).catch(() => {});
  saveAway();
  await promo.salon.camOff();                 // après, le compte ne pourrait plus retirer sa carte du salon
  try { await signOut(auth); return true; }
  catch (e) { toast('Erreur lors de la déconnexion', ''); return false; }
}

/** Le bouton de la fenêtre « Se déconnecter » : avec ou sans la copie gardée sur cet appareil. */
async function leaveDevice() {
  const clean = document.getElementById('outClean').checked;
  closeModal('outModal');
  if (!clean) { await quitAccount(); return; }
  const user = currentUser;
  if (!user) return;
  setDataLoading(true);
  // On n'efface que ce que le compte a bien reçu : les textes, puis le plan et le journal ; et de même pour mes groupes
  let safe = false;
  const rooms = [];
  try {
    if (_writer) await _writer.closing(5000);
    saveAway();
    const stores = [Promise.all([textsStore(), imagesStore()]).then(([texts, images]) => ({ texts, images })), ...groupsHere(user.uid).filter(id => partage.has(id)).map(storesOf)];
    let left = false;
    for (const { texts, images } of await Promise.all(stores)) {
      await withTimeout(texts.sync(), 20000);          // un texte seulement ouvert ici : la version gardée à son ouverture attendait l'envoi suivant
      rooms.push(await withTimeout(images.sync(), 20000));
      if ([...(await texts.all()).values()].some(r => r.dirty || r.vd)) left = true;
    }
    await withTimeout(FS.waitForPendingWrites(db), 5000);
    safe = !left && !rooms.some(r => r === 'full' || r === 'failed');
  } catch { /* pas de réponse du serveur : rien n'est effacé */ }
  if (!safe) {
    setDataLoading(false);
    toast(rooms.includes('full')
      ? 'Certaines images n\'ont plus de place dans votre compte : elles ne sont que sur cet appareil. Rien n\'est effacé et vous restez connecté·e : exportez vos textes d\'abord.'
      : 'Vos dernières modifications ne sont pas encore arrivées dans votre compte. Rien n\'est effacé et vous restez connecté·e : réessayez avec du réseau.', 'warn', { duration: 9000 });
    return;
  }
  const [texts, images] = await Promise.all([textsStore(), imagesStore()]);
  const groups = partage.ids();
  dropWriter();
  await forgetGroups(user.uid).catch(e => console.warn('Textes des groupes :', e));
  stopSync();
  const zotero = await zoteroStore(true).catch(() => null);
  await Promise.all([texts, images, zotero].filter(Boolean).map(s => s.wipeLocal())).catch(() => {});
  forgetDevice(user.uid, groups);
  setDataLoading(false);
  if (!await quitAccount()) return;
  // La copie hors ligne de Firestore s'efface une fois la base fermée ; la page repart de zéro
  try { await FS.terminate(db); await FS.clearIndexedDbPersistence(db); } catch (e) { console.warn('Copie hors ligne :', e); }
  location.reload();
}

/* ============================================================
   UI STATE TRANSITIONS
============================================================ */
function showScreen(id) {
  ['loadingScreen', 'authScreen', 'appScreen'].forEach(s => {
    document.getElementById(s).classList.toggle('hidden', s !== id);
  });
  document.body.classList.toggle('signed-out', id !== 'appScreen'); // hors de l'application, les messages se centrent sur toute la largeur
}

function populateAppHeader(user) {
  const name = user.displayName || user.email || '';
  setText('userEmailMobile', name);
  setText('userAvatar', initials(user.displayName || String(user.email || '').split('@')[0]));
}

/** La note de bas de page du jour : elle suit le type d'écrit, l'étape où l'on en est, et la date. */
let _noteFor = '';
function renderFootnote() {
  const key = [noteKey(), todayKey()].join(' ');
  if (!_loaded || key === _noteFor) return;
  _noteFor = key;
  showFootnote(footnoteOfDay(todayKey()));
}

function setDataLoading(on) {
  document.getElementById('dataLoadingBar').classList.toggle('hidden', !on);
}

/** Tant que les données ne sont pas chargées, l'espace de travail est inactif. */
function setReady(on) {
  document.getElementById('appScreen').classList.toggle('app-loading', !on);
}

function requireReady() {
  if (_loaded) return true;
  toast('Chargement de vos données…', '');
  return false;
}

/* ============================================================
   FIRESTORE — SYNCHRONISATION
   - Écoute en temps réel (onSnapshot) : une modification faite
     sur le téléphone apparaît sur l'ordinateur, et inversement.
   - Aucune écriture tant qu'un état fiable n'est pas chargé :
     un chargement raté ne peut plus écraser le plan existant.
   - Écritures en « merge » : l'historique (activity, journal)
     d'un autre appareil n'est jamais effacé.
============================================================ */
const CLIENT_ID = uid();
/** Les réglages nés avec la 6.4 et la 6.5 : une version d'avant ne les connaît pas, et ne doit pas les effacer. */
const SINCE_64 = ['daily', 'chrono', 'extraDays', 'sessionsOn', 'marginSet', 'calSent', 'daysFrom', 'dueFrom'];
let _loaded        = false;   // état fiable disponible (cache local ou serveur)
let _serverSynced  = false;   // au moins une réponse du serveur reçue
let _lastStamp     = '';      // empreinte du dernier état appliqué / écrit
let _pendingRemote = null;    // modification distante en attente (saisie en cours)
let _unsub         = null;
let _loadTimer     = null;
let _firstLoadAt   = 0;

function userDocRef() { return doc(db, 'users', currentUser.uid, 'thesis', 'main'); }
const stampOf = d => `${(d && d.updatedAt) || ''}|${(d && d.clientId) || ''}`;

/* Filet de sécurité pour la transition v1 → v2 :
   l'ancienne version de l'app (encore en cache sur certains
   appareils jusqu'à leur prochaine ouverture) réécrit le document
   entier sans les champs v2. Chaque appareil garde donc une copie
   locale de ces champs et les restaure si besoin. */
const V2_FIELDS = ['deadline', 'deadlineMonth', 'marginDays', 'marginSet', 'dueFrom', 'writingDays', 'dailyGoal', 'introLast', 'sessionsOn', 'sessionTime',
  'sessionMinutes', 'activity', 'rework', 'cuts', 'time', 'journal', 'trackedSince', 'docFiles', 'docIgnore', 'syncLog', 'slots', 'alarmMin', 'calSent', 'meetWeeks', 'pauses', 'extraDays', 'sessions', 'dates', 'defis', 'daily'];
const backupKey = () => 'jdb_v2_' + (currentUser && currentUser.uid);

function backupV2() {
  if (!currentUser || _proj !== FIRST) return;       // les autres projets sont nés bien après ces versions
  if (!_slotsChecked && lostSlotsBackup()) return;   // copie d'avant la 5.0 à reprendre d'abord : voir recoverLostSlots
  const b = {};
  for (const f of V2_FIELDS) b[f] = state[f];
  b.slots = state.slots.map(x => ({ d: x[0], t: x[1], m: x[2] }));
  lsSet(backupKey(), JSON.stringify(b));
}

/** Renvoie les données complétées par la copie locale si elles viennent d'une ancienne version. */
function withV2Backup(data) {
  if (!data || data.version >= 2 || !Array.isArray(data.chapters) || !data.chapters.length) return { data, restored: false };
  let b = null;
  try { b = JSON.parse(lsGet(backupKey()) || 'null'); } catch { b = null; }
  if (!isObj(b)) return { data, restored: false };
  const merged = { ...data };
  for (const f of V2_FIELDS) {
    if (merged[f] === undefined && b[f] !== undefined && b[f] !== null) merged[f] = b[f];
  }
  if (isObj(b.activity) && isObj(data.activity)) merged.activity = { ...b.activity, ...data.activity };
  if (isObj(b.journal) && isObj(data.journal)) merged.journal = { ...b.journal, ...data.journal };
  const restored = V2_FIELDS.some(f => merged[f] !== data[f]);
  return { data: merged, restored };
}

/* Réparation. En 4.1.0, donner un horaire propre à un jour faisait refuser tous les enregistrements suivants : la
   base n'accepte pas un tableau placé dans un tableau, et l'horaire était envoyé sous cette forme. La copie locale,
   elle, a continué d'être tenue, avec l'horaire sous cette même forme : c'est à cela qu'on la reconnaît (depuis la
   5.0, la copie locale l'écrit en objets). Quand le serveur confirme qu'il n'a pas reçu cet horaire, on le reprend,
   avec les journées du journal notées depuis, sans rien écraser de ce que le serveur connaît. */
let _slotsChecked = false;   // la copie locale a été examinée face aux données du serveur (une fois par ouverture)
function lostSlotsBackup() {
  let b = null;
  try { b = JSON.parse(lsGet(backupKey()) || 'null'); } catch { b = null; }
  return isObj(b) && Array.isArray(b.slots) && b.slots.some(Array.isArray) ? b : null;
}
function recoverLostSlots(server) {
  if (_slotsChecked || !currentUser || _proj !== FIRST) return;
  _slotsChecked = true;
  const b = lostSlotsBackup();
  if (!b) return;
  if (!server || !(server.version >= 2) || (Array.isArray(server.slots) && server.slots.length)) { backupV2(); return; }
  const cur = serializeState();
  adopt({
    ...cur,
    slots: b.slots,
    activity: { ...(isObj(b.activity) ? b.activity : {}), ...cur.activity },
    journal: { ...(isObj(b.journal) ? b.journal : {}), ...cur.journal },
  });
  saveNow();
  render();
  toast('Votre horaire par jour et les journées notées depuis ont été retrouvés sur cet appareil et enregistrés. Vérifiez vos pages par chapitre.', 'success', { duration: 12000 });
}

/**
 * replace : false, on fusionne avec ce que le serveur connaît ; true, ce projet et les réglages communs sont remplacés
 * en entier (« Annuler », sauvegarde relue) ; 'all', tout le document du compte l'est (remise à zéro).
 */
async function _doFirestoreSave(replace = false) {
  _saveTimer = null;
  if (!currentUser || !_loaded) return; // jamais d'écriture sans chargement fiable
  markDue();
  if (state.group && replace !== 'all') { saveGroup(replace); return; }
  _pendingRemote = null;                // la modification locale l'emporte
  const payload = replace === 'all' ? wholeAccount() : closeRaw(serializeState(), _proj);
  payload.updatedAt = new Date().toISOString();
  payload.clientId  = CLIENT_ID;
  if (replace === 'all' && !payload.projects) payload.projects = {};     // « plus aucun autre projet » se dit : voir keepProjects
  if (replace !== 'all' && _proj === FIRST && _account && _account.gone !== undefined) payload.gone = false;
  _lastStamp = stampOf(payload);
  _account = replace === 'all' ? payload : overlay(_account, payload);
  backupV2();
  const mine = _leaving = { at: Date.now(), whole: replace, data: payload };
  try {
    if (replace === 'all') await setDoc(userDocRef(), payload);
    else if (replace) await setDoc(userDocRef(), payload, { mergeFields: fieldPaths(payload) });
    else {
      // En fusion, une table vide remplacerait celle du serveur : on ne l'envoie pas
      const lean = { ...payload };
      if (lean.projects) lean.projects = { [_proj]: { ...lean.projects[_proj] } };
      for (const part of lean.projects ? [lean, lean.projects[_proj]] : [lean]) {
        for (const k of ['activity', 'rework', 'cuts', 'wrote', 'time', 'journal', 'docFiles']) {
          if (isObj(part[k]) && !Object.keys(part[k]).length) delete part[k];
        }
      }
      await setDoc(userDocRef(), lean, { merge: true });
    }
    if (_leaving === mine) { _leaving = null; dropCopy(); }           // le compte l'a reçu
  } catch (e) {
    console.error('Firestore save error:', e);
    if (e.code === 'permission-denied') toast('Sauvegarde refusée par la base de données.', 'warn');
    else if (e.code !== 'unavailable') toast('La sauvegarde a échoué. Vos changements restent sur cet appareil.', 'warn');
  }
}

/** Ce qui, à l'écran, tient à la personne et non au projet : ses jours d'écriture, ses défis, son temps… En copie. */
function commonOf() {
  const { projects, ...common } = closeRaw(serializeState(), _proj);      // eslint-disable-line no-unused-vars
  return JSON.parse(JSON.stringify(common));
}
let _common = null;      // la même chose, telle qu'on l'a lue du compte ou enregistrée la dernière fois

/** Un écrit de groupe s'enregistre à deux endroits : au groupe, ce qui est commun ; dans mon compte, ce qui n'est qu'à moi, et seulement s'il a changé. */
function saveGroup(replace) {
  const now = commonOf();
  const was = _common || {};
  const patch = {};
  for (const k of Object.keys(now)) if (k !== 'writer' && !Groupe.same(now[k], was[k])) patch[k] = now[k];
  const w = Object.keys(now.writer || {}).filter(k => !Groupe.same(now.writer[k], (was.writer || {})[k]));
  if (w.length) patch.writer = Object.fromEntries(w.map(k => [k, now.writer[k]]));
  _common = now;
  if (Object.keys(patch).length) {
    if (!_account || !(_account.version >= 2)) Object.assign(patch, now);        // un compte tout neuf, venu par une invitation
    Object.assign(patch, signed());
    _account = overlay(_account, { ...patch, projects: {} });
    if (_pendingRemote) _pendingRemote = _account;       // ce qui attendait, avec ce qui vient d'être fait ici
    const lean = { ...patch };
    if (!replace) for (const k of ['wrote', 'time']) if (isObj(lean[k]) && !Object.keys(lean[k]).length) delete lean[k];
    setDoc(userDocRef(), lean, replace ? { mergeFields: fieldPaths({ ...lean, projects: {} }) } : { merge: true }).catch(e => console.error('Firestore save error:', e));
  }
  partage.save(_proj);
}

/* Les boutons « Annuler » qui restaurent une copie de l'état ne valent que jusqu'à la
   modification suivante : au-delà, ils effaceraient aussi ce qui a été fait depuis. */
function dropStaleUndo() {
  document.querySelectorAll('#toastBox .toast[data-undo]').forEach(t => t.remove());
  if (_syncUndo) { _syncUndo = null; renderSyncLog(); }
}

function saveNow(replace = false) { dropStaleUndo(); if (state.group) partage.touched(_proj); clearTimeout(_saveTimer); _saveTimer = null; _doFirestoreSave(replace); }
function saveDebounced() { dropStaleUndo(); if (state.group) partage.touched(_proj); clearTimeout(_saveTimer); _saveTimer = setTimeout(() => _doFirestoreSave(false), 900); }

/* Fermer la page dans la seconde qui suit un geste : l'enregistrement part, mais la base de l'appareil n'a pas toujours le temps de le
   recevoir. Ce qui vient de partir est donc aussi posé dans le navigateur, d'un trait ; l'ouverture suivante le reprend si le compte ne l'a
   pas eu, et s'il n'a rien reçu de plus récent. */
let _leaving = null;     // le dernier enregistrement envoyé, tant que le serveur n'a pas répondu : { at, whole, data }
let _found = null;       // ce que l'ouverture vient de reprendre, à enregistrer dès que le serveur aura confirmé qu'il ne l'a pas
const leftKey = () => 'jdb_left_' + (currentUser && currentUser.uid);
const dropCopy = () => { try { localStorage.removeItem(leftKey()); } catch { /* ignoré */ } };
// Ne rien perdre si l'app passe en arrière-plan pendant la temporisation
function saveAway() {
  if (_saveTimer) saveNow();
  if (_leaving && Date.now() - _leaving.at < 8000) lsSet(leftKey(), JSON.stringify({ whole: _leaving.whole, data: _leaving.data }));
  partage.away();
}
/** Le compte tel qu'il a été lu, avec ce que cet appareil n'avait pas eu le temps de lui dire en se fermant. */
function withLeft(data) {
  let left = null;
  try { left = JSON.parse(lsGet(leftKey()) || 'null'); } catch { left = null; }
  if (!left || !isObj(left.data) || !left.data.updatedAt) return data;
  if (data && (data.updatedAt || '') >= left.data.updatedAt) { dropCopy(); return data; }
  _found = { ...left, on: stampOf(data) };
  return overLeft(data, left);
}
const overLeft = (data, { whole, data: mine }) => (whole === 'all' || !data ? mine
  : whole ? { ...data, ...mine, projects: { ...data.projects, ...mine.projects } } : overlay(data, mine));
/** Le serveur a parlé : s'il n'a rien de plus récent, ce qu'on a repris s'enregistre. */
function sayLeft(data) {
  if (!state.group) leftSoon(400);                                                 // ce que le compte vient de dire est à l'écran : ce qu'on avait tapé juste avant de fermer s'y ajoute
  const left = _found;
  if (!left) return;
  _found = null;
  dropCopy();
  if (_saveTimer || _leaving) return;                                              // un geste depuis l'ouverture : il s'enregistre, avec ce qu'on a repris
  if (data && (data.updatedAt || '') >= left.data.updatedAt) return;              // un autre appareil a enregistré depuis : c'est ce qui s'affiche
  if (data && stampOf(data) !== left.on) applyRemote(overLeft(data, left));       // il en savait un peu plus que cet appareil
  saveNow(left.whole);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') saveAway(); });
window.addEventListener('pagehide', saveAway);

function stopSync() {
  if (_unsub) { _unsub(); _unsub = null; }
  clearTimeout(_loadTimer);
  _loaded = false;
  _serverSynced = false;
  _pendingRemote = null;
  _slotsChecked = false;
  _first = null;
  _leaving = null;
  _found = null;
  partage.stop();
  _account = null;
  _proj = FIRST;
  _others = [];
  _linkedAway = [];
  promo.reset();
  defis.reset();
  resetProject();
  setView('these', false, true);
}

function startSync() {
  stopSync();
  _lastStamp = '';
  setDataLoading(true);
  setReady(false);
  renderLoadingState('loading');
  _loadTimer = setTimeout(() => { if (!_loaded) renderLoadingState('slow'); }, 9000);
  partage.start();

  _unsub = onSnapshot(userDocRef(), { includeMetadataChanges: true }, snap => {
    const data = snap.exists() ? keepProjects(snap.data(), snap.metadata) : null;
    const fromServer = !snap.metadata.fromCache;

    if (!_loaded) {
      // Pas de document dans le cache local : on attend le serveur avant de
      // conclure que le compte est vide (sinon on risquerait d'écraser ses données).
      if (!data && !fromServer) return;
      const group = data && isGroupId(data.proj) ? data.proj : '';
      const blank = isBlank(normalizeState(openRaw(data, lastOpen(data))));
      if (group ? !partage.has(group) : blank) {
        // C'est un écrit de groupe qu'on retrouve, ou il n'y a rien d'autre dans ce compte : on l'attend. Ce que le compte répond entre-temps remplace ce qu'il a dit
        const waiting = !!_first;
        _first = { data, fromServer };
        if (!waiting) awaitGroup(group, blank);
        return;
      }
      firstLoad(data, fromServer);
    } else if (data && !snap.metadata.hasPendingWrites) {
      if (data.version >= 2) _account = { ...data, proj: _proj };      // les autres projets ont pu avancer ailleurs
      const st = stampOf(data);
      if (st !== _lastStamp) {
        if (data.clientId === CLIENT_ID) _lastStamp = st;
        else if (!_saveTimer) {
          if (!canReceive(data)) _pendingRemote = data;
          else applyRemote(data);
        }
      }
    }

    if (fromServer) serverSpoke(data);
  }, err => {
    console.error('Firestore listen error:', err);
    setDataLoading(false);
    if (!_loaded) renderLoadingState('error', err && err.code);
    else toast('Synchronisation interrompue : rechargez la page.', 'warn');
  });
}

let _first = null;       // ce que le compte a répondu, en attendant l'écrit de groupe à rouvrir
/** group : celui qu'on avait ouvert en dernier, s'il y en a un ; blank : ce compte n'a pas de projet à soi. */
async function awaitGroup(group, blank) {
  const user = currentUser;
  let at = await partage.settled(group);
  // La liste de mes groupes n'est pas encore là : la question de l'arrivée (« Qu'écrivez-vous ? ») ferait croire que tout est perdu
  if (!at && blank && !partage.listed() && navigator.onLine !== false) at = await partage.settled(group, 13000);
  if (currentUser !== user) return;
  // Le groupe ne vient pas, et il n'y a rien d'autre à montrer : on le dit
  if (!at && _first && blank && (group ? partage.knows(group) : partage.awaited())) { clearTimeout(_loadTimer); renderLoadingState('group'); return; }
  openWaiting();
}
function openWaiting() {
  const f = _first;
  _first = null;
  if (f && !_loaded && currentUser) firstLoad(f.data, f.fromServer);
}

/** Le compte est lu : on ouvre le dernier projet. */
function firstLoad(said, fromServer) {
  const data = withLeft(said);
  _loaded = true;
  clearTimeout(_loadTimer);
  setDataLoading(false);
  const fixed = withV2Backup(data);
  _account = fixed.data;
  _proj = _account && partage.has(_account.proj) ? _account.proj : lastOpen(_account);
  if (!isGroupId(_proj) && partage.ids().length && isBlank(normalizeState(openRaw(_account, _proj)))) [_proj] = partage.ids();      // venu par une invitation : le groupe est tout ce qu'il y a
  adoptOpen();
  _lastStamp = stampOf(said);
  onFirstLoad(!data);
  setTimeout(tidyGroups, 20000);
  leftSoon(8000);
  // Restauration écrite seulement à partir de données confirmées par le serveur
  if (fixed.restored && fromServer) saveNow();
  else if (data && data.version >= 2) backupV2();
  if (fromServer) serverSpoke(said);
}
function serverSpoke(data) {
  if (_serverSynced || !_loaded) return;
  _serverSynced = true;
  sayLeft(data);
  onServerSynced();
  recoverLostSlots(data);
}

/**
 * Un onglet resté sur une version d'avant les projets réécrit tout le document en annulant une modification : les
 * autres projets, qu'il ne connaît pas, disparaîtraient. On les remet d'après ce que cet appareil en sait.
 */
function keepProjects(data, meta) {
  if (!_loaded || !_account || meta.hasPendingWrites || !(data.version >= 2)) return data;
  const kept = {};
  if (!isObj(data.projects) && Object.keys(_account.projects || {}).length) {
    for (const k of ['projects', 'proj', 'shown', 'gone']) if (_account[k] !== undefined) kept[k] = _account[k];
  }
  // Le jour d'où se compte la date de rendu ne vaut que pour cette date, et chaque projet a le sien
  const lost = (now, was) => isObj(now) && isObj(was) && !!was.dueFrom && now.dueFrom === undefined && !!was.deadline && now.deadline === was.deadline;
  for (const k of SINCE_64) if (k !== 'dueFrom' && data[k] === undefined && _account[k] !== undefined && _account[k] !== null) kept[k] = _account[k];
  if (lost(data, _account)) kept.dueFrom = _account.dueFrom;
  for (const [id, was] of Object.entries((isObj(data.projects) && _account.projects) || {})) {
    if (lost(data.projects[id], was)) kept.projects = { ...kept.projects, [id]: { dueFrom: was.dueFrom } };
  }
  // « J'ai choisi où compter mes pages » : sans ce repère, la réparation de la 6.3 referait la question
  const asked = isObj(data.writer) && data.writer.asked === undefined && !!(_account.writer && _account.writer.asked);
  if (asked) kept.writer = { asked: true };
  if (!Object.keys(kept).length) return data;
  console.warn('Remis en place après une écriture d\'une ancienne version :', Object.keys(kept).join(', '));
  setDoc(userDocRef(), kept, { merge: true }).catch(e => console.error('Ancienne version :', e));
  const projects = isObj(data.projects) && kept.projects ? Object.fromEntries(Object.entries(data.projects).map(([id, p]) => [id, { ...p, ...kept.projects[id] }])) : kept.projects;
  return { ...data, ...kept, ...(projects ? { projects } : {}), ...(asked ? { writer: { ...data.writer, asked: true } } : {}) };
}

function isBusy() {
  const a = document.activeElement;
  const blank = a && a.id === 'addJobInput' && !a.value;       // le champ « Ajouter une tâche », vide, garde le curseur : rien ne s'y perd
  if (a && !blank && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.closest('#appScreen, .modal-overlay')) return true;
  return !!document.querySelector('.modal-overlay:not(.hidden)');
}
/**
 * « Modifier mon plan » peut rester ouverte longtemps : entre deux gestes, elle reçoit ce qu'un autre appareil enregistre,
 * que le geste suivant effacerait sinon. Le projet supprimé ailleurs attend, lui, qu'on l'ait refermée.
 */
const canReceive = data => !isBusy() || (planEdit.idle() && (!!state.group || projectIds(data).includes(_proj)));

function applyRemote(data) {
  const fixed = withV2Backup(data);
  _account = { ...fixed.data, proj: _proj };
  _lastStamp = stampOf(data);
  if (!allIds().includes(_proj)) {
    enterProject(allIds()[0]);
    toast('Ce projet a été supprimé sur un autre appareil.', '');
    return;
  }
  adoptOpen();
  // Ce que l'autre appareil vient de porter au journal n'attend plus ici : affiché avec ce qui attend, il compterait deux fois
  for (const [k, w] of _live) { const f = state.docFiles[k]; if (f && f.pv === 2) accountSynced(w, f.sig, Date.now()); }
  dropStaleUndo();                      // un « Annuler » encore affiché effacerait ce que l'autre appareil vient d'enregistrer
  render();
  planEdit.reload(!!state.group);
  syncTitleInput();
  if (fixed.restored) saveNow();
  else if (data.version >= 2) backupV2();
  else if (Date.now() - _firstLoadAt > 6000) toast('Mis à jour depuis un autre appareil.', '');
}

/* ---- Les écrits de groupe : ce que partage.js fait savoir ---- */
/** Quelqu'un a noté une page, pris une partie, changé la date… ou c'est moi, sur un autre appareil. Rien ne bouge sous une saisie : partage.js attend. */
function groupChanged(id, first, own) {
  if (!currentUser) return;
  if (!_loaded) { if (first) Promise.resolve().then(openWaiting); return; }
  if (id !== _proj) {
    // Venu bien après le compte, qui n'a rien d'autre : c'est lui qu'on attendait devant une page blanche
    if (first && !state.group && isBlank(state) && !state.workType && !_start && _view === 'these' && !isBusy()) { enterProject(id); return; }
    readOthers();
    if (isBusy()) projects.render(); else render();
    return;
  }
  if (!state.group) return;
  const blank = planBlank();
  adopt(partage.live(id, state, serializeState(), own));
  if (blank && !planBlank()) {                 // la question « Quel est votre plan ? » vient de disparaître sous les yeux : on dit pourquoi
    _start = '';
    if (location.hash === START_HASH) history.back();
    groupRefused(id, 'plan');
  }
  // Quelqu'un d'autre a vérifié ce document : l'aperçu qui m'attendait n'a plus lieu d'être
  if (_pendingReview && !Groupe.same(partage.seen(id, _pendingReview.key), _pendingReview.from)) _pendingReview = null;
  render();
  planEdit.reload(true);
  syncTitleInput();
}
/** On ne lit plus ce groupe. flat : la dernière copie qu'on en ait ; 'denied', 'offline' : il ne répond pas, et l'appareil n'en a aucune. */
function groupLost(id, why, flat) {
  if (!currentUser) return;
  if (!_loaded) { _lost = [...(_lost || []), [id, why, flat]]; return; }
  if ((why === 'denied' || why === 'offline') && partage.has(id)) return;        // il a répondu entre-temps
  if (_writer && id === _proj && !partage.has(id)) {           // ce que l'on était en train d'écrire se garde d'abord ici
    const w = _writer;
    withTimeout(w.flush(), 3000).catch(() => {}).then(() => { if (_writer === w) dropWriter(); groupLost(id, why, flat); });
    return;
  }
  if (!partage.has(id)) {
    if (id === _proj) enterProject(allIds()[0]);
    else { readOthers(); if (isBusy()) projects.render(); else render(); }
  }
  equipe.lost(id, why, flat);
}
let _lost = null;        // appris avant l'ouverture du compte
function groupRefused(id, why) {
  if (id !== _proj) return;
  if (why === 'plan') dropStaleUndo();          // « Annuler » ne déferait plus rien : le plan posé ici n'y est plus
  equipe.refused(why);
}
/** Le plan, d'où que l'on soit. */
function seePlan() {
  for (const m of document.querySelectorAll('.modal-overlay:not(.hidden)')) closeModal(m.id);
  if (_view !== 'these') setView('these');
  document.getElementById('planCard').scrollIntoView({ block: 'start' });
}

/**
 * Avant de ranger quelque chose que personne n'a demandé (un chrono laissé en route) : le compte tel qu'il est sur
 * le serveur. Ce que cet appareil a en mémoire date peut-être d'hier ; l'écrire tel quel effacerait ce qu'on a fait
 * ailleurs depuis. Une transaction lit toujours le serveur, jamais la copie gardée ici. Rend true (à jour), 'busy'
 * (une saisie est en cours ici) ou false (serveur injoignable).
 */
async function freshAccount() {
  const who = currentUser;
  if (!who || !_loaded || navigator.onLine === false) return false;
  const mine = _lastStamp;
  let data;
  try {
    // La lecture directe du serveur ne voit pas ce que cet appareil garde encore à envoyer : on l'envoie d'abord
    await withTimeout(FS.waitForPendingWrites(db), 8000);
    data = await withTimeout(FS.runTransaction(db, async tx => { const s = await tx.get(userDocRef()); return s.exists() ? s.data() : null; }), 10000);
  } catch { return false; }
  if (currentUser !== who || !_loaded) return false;
  if (_lastStamp !== mine || _saveTimer) return 'busy';   // noté ici pendant la lecture : elle ne le contient pas, on repassera
  if (!data) return true;                             // rien sur le serveur : rien à écraser
  if (data.clientId !== CLIENT_ID && stampOf(data) !== _lastStamp) {
    if (isBusy()) return 'busy';                      // une saisie est en cours ici : on repassera
    _pendingRemote = null;
    applyRemote(keepProjects(data, { hasPendingWrites: false }));
  }
  return true;
}

// Applique une modification distante dès que l'utilisateur a fini de saisir
setInterval(() => {
  if (_pendingRemote && !_saveTimer && canReceive(_pendingRemote)) {
    const d = _pendingRemote;
    _pendingRemote = null;
    applyRemote(d);
  }
  partage.flush();
  turnDay();
}, 1500);

let _shownDay = '';            // le jour que montre l'écran : « aujourd'hui », la semaine et la réponse en dépendent

/** Un autre jour a commencé, page restée ouverte ou téléphone dans la poche : tout se remet à la bonne date, dès que rien n'est en cours de saisie. */
function turnDay() {
  const today = todayKey();
  if (!_loaded || !currentUser || !_shownDay || _shownDay === today || isBusy()) return;
  agenda.turnDay(_shownDay);
  render();
  promo.refreshLine();
}

/** Premier contact avec le serveur : initialisations légères (écritures partielles). */
function onServerSynced() {
  if (!currentUser) return;
  const today = todayKey();
  const patch = asRaw({}, firstMarks());
  const seenKey = 'jdb_seen_' + currentUser.uid;
  if (lsGet(seenKey) !== today) {
    patch.lastSeenAt = today;
    patch.appVersion = APP_VERSION;
    lsSet(seenKey, today);
  }
  if (Object.keys(patch).length) {
    setDoc(userDocRef(), patch, { merge: true }).catch(e => console.warn('lastSeen:', e));
  }
  updateDashboard(); // jalons de progression, désormais vérifiables
}

/** Les petits marqueurs du jour (objectif atteint, palier de série, bingo de la semaine) ne s'accumulent pas. */
function pruneLocalMarks() {
  try {
    const today = todayKey();
    const week = isoWeek().id;
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k) continue;
      const stale = ((k.startsWith('jdb_goal_') || k.startsWith('jdb_streak_')) && !k.endsWith('_' + today))
        || (k.startsWith('jdb_bingo_') && !k.includes('_' + week))
        || k === 'jdb_whatsnew' || k.startsWith('jdb_promo_intro_');       // annonces d'avant la 6.5
      if (stale) localStorage.removeItem(k);
    }
  } catch { /* ignoré */ }
}

function onFirstLoad(isNew) {
  _firstLoadAt = Date.now();
  pruneLocalMarks();
  setReady(true);
  if (isNew && !state.trackedSince) state.trackedSince = todayKey();
  if (WORK_HINT && !state.group && !state.workType && state.chapters.length === 0) { state.workType = WORK_HINT; saveNow(); }
  defis.wake();             // un chrono oublié est rangé avant que la page ne donne signe de vie
  render();
  syncTitleInput();
  if (viewOfHash(location.hash) !== 'these') goPlace(location.hash);   // rechargée : la page rouvre là où l'on était
  else if (location.hash === START_HASH) notePlace('');
  handleUrlAction();
  initPrints();
  initLinkedFiles();
  handleIncoming();
  promo.init();
  for (const x of _lost || []) groupLost(...x);
  _lost = null;
}

function renderLoadingState(kind, code) {
  const c = document.getElementById('chaptersContainer');
  if (!c) return;
  document.getElementById('appScreen').classList.toggle('stuck', kind !== 'loading');
  if (kind === 'loading') {
    c.innerHTML = '<div class="empty-state"><div class="spinner"></div><p>Chargement de votre journal…</p></div>';
  } else if (kind === 'slow') {
    c.innerHTML = `<div class="empty-state"><h3>La connexion est lente…</h3>
      <p>Hors ligne, la toute première ouverture sur un appareil a besoin d'internet. Ensuite, le journal fonctionne même sans réseau.</p>
      <button class="btn btn-primary" onclick="location.reload()">Réessayer</button></div>`;
  } else if (kind === 'group') {
    c.innerHTML = `<div class="empty-state"><h3>Votre groupe ne répond pas pour le moment</h3>
      <p>Son plan et ses pages sont enregistrés. Il s'ouvrira ici dès qu'il répondra.</p>
      <button class="btn btn-primary" onclick="location.reload()">Réessayer</button>
      <button class="btn btn-neutral" onclick="openWaiting()">Ouvrir le Journal sans lui</button></div>`;
  } else {
    const why = code === 'permission-denied'
      ? 'La base de données a refusé l\'accès à vos données.'
      : 'Impossible de joindre la base de données.';
    c.innerHTML = `<div class="empty-state"><h3>Chargement impossible</h3>
      <p>${why} Vos données ne sont pas perdues : réessayez dans un instant.</p>
      <button class="btn btn-primary" onclick="location.reload()">Réessayer</button></div>`;
  }
}

function syncTitleInput() {
  const titleEl = document.getElementById('document-title');
  if (titleEl && document.activeElement !== titleEl) titleEl.value = state.documentTitle || '';
  fitTitle();
}

/** Le champ du titre prend la hauteur de son texte (un titre de thèse tient rarement sur une ligne). */
function fitTitle() {
  const el = document.getElementById('document-title');
  if (!el || el.offsetParent === null) return; // invisible : sa hauteur ne se mesure pas
  el.style.height = 'auto';
  el.style.height = el.scrollHeight + 'px';
}

/* ============================================================
   UTILITIES
============================================================ */
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }

function esc(str) {
  return String(str ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

const NF1 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 });
const NF0 = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 });
function fmt1(n) { return NF1.format(Math.round((Number(n) || 0) * 10) / 10); }
function fmtInt(n) { return NF0.format(Math.round(Number(n) || 0)); }
function plural(n, one, many) { return Math.abs(n) >= 2 ? many : one; }

function formatDateFr(iso) {
  if (!iso) return '—';
  return frDate(iso, { day: 'numeric', month: 'long', year: 'numeric' });
}
function fmtDateShort(k) { return frDate(k, { day: 'numeric', month: 'short', year: 'numeric' }); }
const MONTHS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
function fmtMonthYear(k) { const d = parseDay(k); return `${MONTHS_LONG[d.getMonth()]} ${d.getFullYear()}`; }
function monthEnd(year, month0) { return dayKey(new Date(year, month0 + 1, 0)); }
/** Le dépôt tel qu'on l'a indiqué : une date précise, ou seulement le mois visé. */
function fmtDeadline() { return state.deadlineMonth ? fmtMonthYear(state.deadline) : fmtDateShort(state.deadline); }
function fmtDateLong(k) { return frDate(k, { weekday: 'long', day: 'numeric', month: 'long' }); }
function fmtDue(k) {
  const d = parseDay(k);
  const opts = { day: 'numeric', month: 'short' };
  if (d.getFullYear() !== new Date().getFullYear()) opts.year = 'numeric';
  return frDate(d, opts);
}
function relDay(k) {
  const d = diffDays(k, todayKey());
  if (d === 0) return "Aujourd'hui";
  if (d === 1) return 'Hier';
  const s = frDate(k, { weekday: 'short', day: 'numeric', month: 'short' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function trunc(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n - 1) + '…' : s; }

function setText(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; }
function setHTML(id, val) { const el = document.getElementById(id); if (el) el.innerHTML = val; }

function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/* ============================================================
   CALCULATIONS
============================================================ */
/** Au dixième de page : les pages comptées d'après un texte (éditeur) ont une décimale, et 0,1 + 0,2 ne fait pas 0,3 en machine. */
const tenth = v => Math.round((Number(v) || 0) * 10) / 10;
const totalPages   = () => state.chapters.reduce((s, ch) =>
  ch.subsections.length === 0
    ? s + (ch.targetPages  || 0)
    : s + ch.subsections.reduce((a, ss) => a + (ss.targetPages  || 0), 0), 0);
const writtenIn = chapters => tenth(chapters.reduce((s, ch) =>
  ch.subsections.length === 0
    ? s + (ch.writtenPages || 0)
    : s + ch.subsections.reduce((a, ss) => a + (ss.writtenPages || 0), 0), 0));
const writtenPages = () => writtenIn(state.chapters);
/* Dans un écrit de groupe, une partie finie a les pages qu'elle a, qu'on la dise écrite ou qu'elle les ait toutes : écrites et à écrire font toujours
   le total (groupes.js, leaves). */
const totalIn = chapters => (state.group ? Groupe.sums(chapters).total : Plan.totalOf(chapters));
/** L'objectif d'une partie, tel que son groupe le compte. */
const aimIn = (ch, x) => (state.group ? (Groupe.leaves([ch]).find(l => l.id === x.id) || {}).target || 0 : x.targetPages || 0);
/** Les pages à prévoir pour que l'écran montre ce total : ce qu'on prévoyait dans une partie écrite n'y compte plus. Au plus près : elle a parfois une décimale. */
const toPlan = (total, chapters) => Plan.totalOf(chapters) - Math.round(totalIn(chapters) - total);
/** Le plus petit total possible (plan.js, leastTotal), compté comme à l'écran. */
const leastIn = chapters => Math.round(totalIn(chapters) - Plan.totalOf(chapters) + Plan.leastTotal(chapters));
const totals = () => (state.group ? Groupe.sums(state.chapters) : { total: totalPages(), written: writtenPages() });
/** La prévision du projet ouvert. Un groupe a fini quand ses dernières parties sont écrites, pas quand la moyenne le dit. */
const foresee = (t = totals(), today = todayKey(), s = state) => (s.group ? Groupe.teamForecast(s, t, today) : noLength() ? openEnded(forecast(s, t, today)) : forecast(s, t, today));
/**
 * Commencé dans l'éditeur, sans plan : le total n'est que la longueur proposée aux premiers textes. Tant que la personne n'a pas dit celle
 * du tout, ni la date de fin ni ce qu'il faut écrire par jour ne s'en déduisent (un livre n'est pas fini au bout d'un chapitre) : on la demande.
 */
const noLength = () => !state.group && !planBlank() && noTotalYet();
const openEnded = fc => ({ ...fc, open: true, projectedEnd: null, roughEnd: null, margin: null, slack: null, late: false, need: null, missing: 0, perWritingDay: null, perWeek: null,
  gainToday: 0, gainPerPage: null, dailyGoal: fc.goalIsAuto ? 1 : fc.dailyGoal, status: fc.status === 'overdue' ? 'overdue' : 'none' });

function ssProgress(ss) {
  if (state.group && Groupe.isWritten(ss, state.chapters.find(c => c.subsections.includes(ss)))) return 100;
  return percent(ss.writtenPages, ss.targetPages);
}

function chapterStats(ch) {
  if (state.group) {
    const list = Groupe.leaves([ch]);
    const { total: tP, written: wP } = ch.subsections.length ? Groupe.sums([ch]) : { total: list[0].target, written: list[0].written };
    return { tP, wP, prog: list.length && list.every(l => l.done) ? 100 : percent(wP, tP) };
  }
  if (ch.subsections.length === 0) {
    const tP = ch.targetPages  || 0;
    const wP = ch.writtenPages || 0;
    return { tP, wP, prog: percent(wP, tP) };
  }
  const tP = ch.subsections.reduce((s, ss) => s + (ss.targetPages  || 0), 0);
  const wP = tenth(ch.subsections.reduce((s, ss) => s + (ss.writtenPages || 0), 0));
  return { tP, wP, prog: percent(wP, tP) };
}

const findCh = id => state.chapters.find(c => c.id === id);

/** Parties « feuilles » (sous-parties, ou chapitres sans sous-partie). */
function leafSections() {
  const out = [];
  for (const ch of state.chapters) {
    if (ch.subsections.length) {
      for (const ss of ch.subsections) out.push({ id: ss.id, ch, ss, label: `${ch.title} › ${ss.title}` });
    } else out.push({ id: ch.id, ch, ss: null, label: ch.title });
  }
  return out;
}

function sectionLabel(id) {
  const now = partNow(state, id);
  const leaf = leafSections().find(l => l.id === now);
  return trunc(leaf ? leaf.label : (findCh(now) || { title: '' }).title, 60);      // un chapitre, s'il a été découpé depuis
}

/**
 * Le suivi commence au premier jour noté. Noter un jour d'avant ne le fait reculer que d'un mois au plus : une
 * note posée sur un jour lointain ne doit pas transformer les mois qui suivent en mois sans une page.
 */
function trackFrom(day) {
  if (!state.trackedSince) state.trackedSince = day < addDays(todayKey(), -31) ? todayKey() : day;
  else if (day < state.trackedSince && diffDays(day, state.trackedSince) <= 31) state.trackedSince = day;
}

/** Enregistre des pages écrites (ou retirées) dans le journal du jour. */
function addActivity(delta, day = todayKey()) {
  if (!delta) return;
  trackFrom(day);
  const v = (Number(state.activity[day]) || 0) + delta;
  state.activity[day] = Math.round(v * 100) / 100;
  scheduleJournalRender();
}

/** Pages retravaillées ('rework') ou coupées ('cuts') ce jour-là, mesurées par une synchro. */
function addWork(field, pages, day = todayKey()) {
  if (!(pages > 0)) return;
  trackFrom(day);
  state[field][day] = Math.round(((Number(state[field][day]) || 0) + pages) * 100) / 100;
  scheduleJournalRender();
}

/** « +2,3 p. écrites », « 4,1 p. retravaillées », « 0,5 p. coupée » : ce qu'une journée ou une synchro a fait du texte. mended : on n'a fait que corriger des fautes. */
function workBits(written, reworked, cut, back = 0, mended = false) {
  const s = v => (v >= 1.95 ? 's' : '');
  const say = (v, word) => `${fmt1(v)}\u00A0p. ${word}${s(v)}`;
  const bits = [];
  if (written >= 0.05) bits.push('+' + say(written, 'écrite'));
  else if (written <= -0.05) bits.push('−' + say(-written, 'retirée'));
  if (reworked >= 0.05) bits.push(mended ? `${say(reworked, 'relue')} et corrigée${s(reworked)}` : say(reworked, 'retravaillée'));
  if (cut >= 0.05) bits.push(say(cut, 'coupée'));
  if (back >= 0.05) bits.push(`${say(back, 'remise')} en place`);
  return bits;
}

/** Ce jour-là, n'a-t-on fait que relire et corriger ? L'historique des mises à jour le dit ; s'il ne sait pas tout de ce jour, c'est « retravaillé ». */
function mendedOn(day) {
  const list = state.syncLog.filter(e => e.d === day && e.r > 0);
  return list.length > 0 && list.every(e => e.q) && list.reduce((n, e) => n + e.r, 0) > reworkedOn(state, day) - 0.05;
}

/* Partie « en cours » : la dernière sur laquelle des pages ont été notées.
   C'est elle que vise le bouton « +1 page ». */
const curKey = () => 'jdb_lastSection_' + scope();

function leafProgress(l) { return l.ss ? ssProgress(l.ss) : chapterStats(l.ch).prog; }
function leafTitle(l) { return l.ss ? l.ss.title : l.ch.title; }

/** La dernière partie à avoir reçu des pages : ce que cet appareil a retenu, ou le compte s'il en sait plus (on a écrit depuis sur un autre). */
function lastLeaf() {
  const id = lsGet(curKey()), at = lsGet(curKey() + '_at') || '';
  const e = lastGrown();
  return e && e.at > at ? e.id : id;
}
/** Ce que le compte en a retenu, notes et lectures du document, sur deux mois : { id, at }. */
function lastGrown() {
  let best = null;
  const see = (id, at) => { if (id && (!best || at > best.at)) best = { id, at }; };
  const today = todayKey();
  for (let i = 0; i < 60 && !best; i++) {
    const day = addDays(today, -i);
    for (const e of state.journal[day] || []) if (e.s && e.p > 0) see(e.s, `${day}T${e.t || '00:00'}`);
  }
  const e = state.syncLog.filter(x => x.d === x.t.slice(0, 10) && x.c.some(c => c.d > 0)).pop();
  if (e) {
    const n = normalizeTitle(e.c.find(c => c.d > 0).n);
    const leaf = leafSections().find(l => normalizeTitle(leafTitle(l).slice(0, 60)) === n);
    see(leaf && leaf.id, e.t);
  }
  return best;
}
/** Elle a juste les pages prévues : la page suivante est pour une autre. Au-delà, c'est qu'on continue dedans. Un texte suivi, lui, dit seul où l'on écrit. */
const isFull = l => !tracksText() && leafPages(l) > 0 && Math.abs(leafPages(l) - ((l.ss || l.ch).targetPages || 0)) < 0.05;

/** La dernière touchée, tant qu'elle n'est pas finie ; sinon la dernière commencée et pas finie (on arrive souvent avec un texte entamé) ; sinon la première à écrire. */
function atWork(leaves) {
  const last = lastLeaf();
  return leaves.find(l => l.id === last && !isFull(l))
    || leaves.filter(l => { const p = leafProgress(l); return p > 0 && p < 100; }).pop()
    || leaves.find(l => leafProgress(l) < 100) || null;
}
function currentLeaf() {
  const leaves = leafSections();
  return (state.group && myLeaf(leaves)) || atWork(leaves) || leaves[0] || null;
}
/** Dans un groupe, la partie en cours est une des miennes : la dernière touchée, sinon la première à finir. */
function myLeaf(leaves) {
  const share = myShare();
  if (!share) return null;
  const last = lsGet(curKey());
  const at = share.parts.find(p => p.id === last && !p.done) || share.next;
  return at ? leaves.find(l => l.id === at.id) : null;
}
/** Ce qui est à mon nom dans ce groupe (groupes.js), ou null. */
const myShare = () => (state.group ? Groupe.myShare(state, todayKey(), Groupe.endOf(state, todayKey())) : null);

/** Corriger une journée ne change pas la partie que l'on écrit : celle que visait « +1 page » le reste. */
function keepAim() {
  const at = currentLeaf();
  if (!at) return;
  lsSet(curKey(), at.id);
  lsSet(curKey() + '_at', `${todayKey()}T${nowHHMM()}`);
}
function setCurrentLeaf(id) {
  lsSet(curKey() + '_at', `${todayKey()}T${nowHHMM()}`);
  if (lsGet(curKey()) === id) { renderPrimary(); return; }
  lsSet(curKey(), id);
  renderPrimary();
}

const leafPages = l => Number((l.ss || l.ch).writtenPages) || 0;
const pagesByLeaf = () => new Map(leafSections().map(l => [l.id, leafPages(l)]));

/** Des pages arrivent d'un texte (éditeur, document synchronisé) : la partie en cours est celle qui vient de grandir le plus. */
function followGrowth(before) {
  let best = null, most = 0.04;
  for (const l of leafSections()) {
    const plus = before.has(l.id) ? leafPages(l) - before.get(l.id) : 0;
    if (plus > most) { most = plus; best = l.id; }
  }
  if (best) lsSet(curKey(), best);
}

/* Mise à jour initiale : le jour où l'on crée son plan, les pages saisies
   dans le plan sont « déjà écrites » et ne comptent pas comme le travail du jour
   (sinon : objectif du jour explosé et date de fin fantaisiste dès le premier soir). */
const setupKey = () => 'jdb_setup_' + scope();
function inSetup() { return !!currentUser && lsGet(setupKey()) === todayKey(); }
function startSetup() { lsSet(setupKey(), todayKey()); }
function endSetup() {
  lsSet(setupKey(), '');
  renderSetupBanner();
  toast('C\'est noté. Désormais, chaque page ajoutée compte pour votre journal.', 'success');
}

function renderSetupBanner() {
  const el = document.getElementById('setupBanner');
  if (el) el.classList.toggle('hidden', !(inSetup() && state.chapters.length > 0));
}

/* ============================================================
   TABLEAU DE BORD — mises à jour ciblées, sans tout redessiner
   D'un coup d'œil : où j'en suis (le pourcentage, en grand, et les
   pages), quand j'aurai fini à ce rythme, la date de rendu, à quelle
   vitesse j'écris, que faire aujourd'hui (objectif et bouton).
============================================================ */
function updateDashboard() {
  const t         = totals();
  const today     = todayKey();
  markDue(today);
  const fc        = foresee(t, today);
  _lastForecast   = fc;
  const total     = t.total;
  const written   = t.written;
  const progress  = percent(written, total);
  noteMoment(fc, today);

  // Le chiffre, la piste d'avancement, les pages
  // Un plan dont on n'a pas encore prévu les pages : ce qui est écrit, et de quoi donner son objectif (jamais « 0 % » ni « sur 0 »)
  const open = total <= 0 || (fc.open && written >= total);
  setHeroFigure(progress, open ? `${fmt1(written)}\u00A0${pageWord(written)}` : '');
  showIf('sWritten', !open);
  showIf('sOf', !open);
  const fill = document.getElementById('gaugeFill');
  fill.style.width = progress + '%';
  fill.classList.toggle('zero', progress === 0);
  animNum('sWritten',   fmt1(written));
  setText('sWrittenLbl', open ? `${written >= 1.95 ? 'rédigées' : 'rédigée'} ·` : writtenLabel(written));
  animNum('sTotal',     open ? 'Donner mon objectif' : fmt1(total));
  renderLevel(progress, open ? 0 : total, written);

  renderPrognosis(fc);
  renderVelocity(fc);
  renderDeadline(fc);
  renderToday(fc);
  renderReviewStrip();
  updateDueChips(fc);
  if (state.group) renderWho();
  renderTeamFoot();
  checkMilestones(progress);
  scheduleJournalRender();
  if (typeof onStatsChanged === 'function') onStatsChanged();
}

/** Le jour d'où se compte la date de rendu : celui où on l'a donnée. Il s'enregistre avec la modification suivante : ouvrir la page n'écrit rien. */
function markDue(today = todayKey()) {
  if (!state.deadline) state.dueFrom = '';
  else if (!state.dueFrom) state.dueFrom = today;
}

/** Où en est le texte : la note du jour, les petites phrases, le bingo et la promo en tiennent compte (humour.js). */
function noteMoment(fc, today) {
  const stage = stageOf(fc.written, fc.open ? 0 : fc.total);
  const busy = stage !== 'relecture';
  const left = state.deadline && busy ? diffDays(today, state.deadline) : -1;
  setMoment({ stage, back: busy && !state.group && fc.written > 0 && idleDays(today) >= 7 && missedDays(today) >= 2, soon: left >= 0 && left <= 21, hard: (fc.status === 'behind' && fc.late) || fc.status === 'overdue' });
  renderFootnote();
}
/** Tout ce qui était prévu est écrit : le Journal ne demande plus de pages, il propose de relire. */
const allWritten = () => stageNow() === 'relecture';

/* Le grand chiffre : à la première ouverture, il monte de zéro à sa valeur (une fois, pas à chaque page notée). */
const _figure = { raf: 0, target: -1, shown: false };
const calmMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
const showIf = (id, on) => document.getElementById(id).classList.toggle('hidden', !on);

function setHeroFigure(progress, instead = '') {
  const el = document.getElementById('gaugePct');
  if (!el) return;
  if (instead) {
    cancelAnimationFrame(_figure.raf);
    _figure.raf = 0;
    _figure.target = -1;
    el.textContent = instead;
    return;
  }
  if (_figure.raf && _figure.target === progress) return; // déjà en route vers cette valeur
  cancelAnimationFrame(_figure.raf);
  _figure.raf = 0;
  _figure.target = progress;
  const visible = el.offsetParent !== null;
  if (_figure.shown || !_loaded || !visible || progress <= 0 || calmMotion()) {
    el.textContent = progress + '\u00A0%';
    if (_loaded && visible) _figure.shown = true;
    return;
  }
  _figure.shown = true;
  const t0 = performance.now();
  const step = now => {
    const k = Math.min(1, (now - t0) / 900);
    el.textContent = Math.round(progress * (1 - (1 - k) ** 3)) + '\u00A0%';
    _figure.raf = k < 1 ? requestAnimationFrame(step) : 0;
  };
  _figure.raf = requestAnimationFrame(step);
}

/** Le grade du moment, et ce qu'il reste à écrire avant le suivant. Un groupe n'a pas de grade : il a des parties écrites. */
function renderLevel(progress, total, written) {
  setText('gradeLine', state.group ? typo(Groupe.sayDoneParts(state)) : total > 0 ? gradeFor(progress) : '');
  const next = total > 0 && !state.group ? nextGrade(progress) : null;
  const left = Math.max(0, tenth(total - written));
  const el = document.getElementById('levelNext');
  if (!el) return;
  el.textContent = typo(left > 0 ? `il reste ${fmt1(left)}\u00A0${pageWord(left)}` : '');
  // Le pourcentage affiché est arrondi : le grade tombe dès que l'arrondi atteint son seuil (100 % : à la dernière page, pas avant)
  const need = next ? Math.max(1, Math.ceil((next.min >= 100 ? total : Math.ceil(((next.min - 0.5) / 100) * total)) - written)) : 0;
  el.title = next ? typo(`Le grade suivant, « ${next.name} », dans ${need}\u00A0${pageWord(need)}`) : '';
}

function animNum(id, newVal) {
  const el = document.getElementById(id);
  if (el && el.textContent !== String(newVal)) el.textContent = newVal;
}

/* ---------- Le pronostic : à ce rythme, quand la dernière page sera écrite ---------- */
const _prog = { end: null, gain: 0 };   // ce qui était affiché, pour saluer la date qui avance

/** « demain », « dans 3 semaines », « dans 14 mois ». */
function inWords(days) {
  return days <= 0 ? 'aujourd\'hui' : days === 1 ? 'demain' : `dans ${spanWords(days)}`;
}
/** « 9 jours gagnés », « 6 semaines gagnées », « 3 mois gagnés ». */
function gainedWords(days) {
  const w = spanWords(days);
  return `${w} ${/semaines$/.test(w) ? 'gagnées' : /^1 jour$/.test(w) ? 'gagné' : 'gagnés'}`;
}
/** « de 9 jours », « d'un jour », « de 6 semaines ». */
function byWords(days) {
  return days === 1 ? 'd\'un jour' : `de ${spanWords(days)}`;
}
/** Un rythme en pages par semaine, lisible même quand il est faible (« 0,9 », jamais « < 1 »). */
function fmtPace(v) {
  if (!(v > 0)) return '0';
  return v < 0.05 ? '<\u00A00,1' : fmt1(v);
}
/** « page » ou « pages », d'après le nombre tel qu'il est affiché (1,5 page, 2 pages). */
const pageWord = n => plural(Math.round(n * 10) / 10, 'page', 'pages');
/** « 1 page rédigée », « 12,5 pages rédigées ». */
const writtenLabel = n => (Math.round(n * 10) / 10 >= 2 ? 'pages rédigées' : 'page rédigée');
const writtenWords = n => `${fmt1(n)} ${writtenLabel(n)}`;

/* Tant que le rythme repose sur peu de pages (suivi de moins de quatre semaines, ou moins d'une douzaine de pages
   en mémoire), une seule page déplace la date de plusieurs mois : on l'affiche, mais on ne chiffre pas encore ce
   que « rapporte » une page. */
const steadyPace = p => p.basis === 'recent' && p.tracked >= 28 && p.pages >= 12;

/** Le jour où le rythme de la personne remplacera l'hypothèse : « lundi 11 janvier », ou « dès vos premières pages ». */
function ownPaceWhen(p) {
  if (!state.trackedSince) return 'après deux semaines de suivi';
  if (!p.ready) return 'dès vos premières pages';
  return p.ready === addDays(todayKey(), 1) ? 'demain' : frDate(p.ready, { weekday: 'long', day: 'numeric', month: 'long' });
}

/** Une fin estimée, aussi précise qu'elle peut l'être : le jour quand elle est proche, le mois au-delà. */
const endWords = (day, today) => (diffDays(today, day) < NEAR_END ? fmtDateShort(day) : fmtMonthYear(day));

/** Ce qu'il faut tenir, ramené à la journée : « 1,2 page par jour d'écriture », « une demi-page 3 jours sur 5 ». */
function perDayWords(fc) {
  return dayPace(fc.perWritingDay || 0, fc.perWeek, state.writingDays.length, fmt1).join(' ');
}

/**
 * Moins de sept jours pour finir : un nombre par semaine demanderait plus de pages qu'il n'en reste. On dit alors ce qui reste, et pour quand :
 * { n, by }, comme dans un groupe (groupes.js, paceLine). null le reste du temps.
 */
function lastDays(fc) {
  const today = todayKey();
  if (!(fc.need > 0) || diffDays(today, fc.writingEnd) >= 7) return null;
  return { n: Math.max(0.1, tenth(fc.remaining)), by: fc.writingEnd === today ? 'aujourd\'hui' : `pour le ${sayDate(fc.writingEnd, today)}` };
}

/** Ce que la date demande aujourd'hui, ou avec d'autres pauses : { perDay, perWeek, days }. */
function paceAsked(pauses = state.pauses) {
  const fc = foresee(totals(), todayKey(), { ...state, pauses });
  return { perDay: fc.perWritingDay || 0, perWeek: fc.perWeek || 0, days: state.writingDays.length };
}
/** « Il faut 1,2 page par jour d'écriture au lieu de 1. », ou '' : la même phrase après une pause, un jour de plus ou un plan plus long. */
const shiftWords = (was, now, how) => paceShift(was, now, state.writingDays.length, fmt1, how);

/**
 * À l'heure ? { cls, text }, ou null quand il n'y a rien à en dire. Un retard ne se compte pas : les deux dates sont côte à côte,
 * et la ligne du rythme dit ce qu'il faut pour les faire se rejoindre. On dit à part ce qui reste pour relire.
 */
function verdictOf(fc) {
  if (fc.status === 'done') return state.deadline < todayKey() ? null : { cls: 'ok', text: state.group && Groupe.leaves(state.chapters).every(l => l.review === 'ok') ? 'tout est relu' : 'place à la relecture' };
  if (fc.status === 'overdue') return { cls: 'late', text: state.deadlineMonth ? 'mois passé : à ajuster' : 'date passée : à ajuster' };
  if (!fc.projectedEnd) return null;                                    // pas de date à ce rythme : rien à comparer
  if (fc.status === 'ontrack') return { cls: 'ok', text: fc.margin >= 7 ? `${spanWords(fc.slack)} d'avance` : 'dans les temps' };
  if (fc.status === 'behind' && !fc.late) return { cls: 'warn', text: fc.slack >= 7 ? `à temps, avec ${spanWords(fc.slack)} pour relire` : 'à temps, mais tout juste' };
  return null;
}

function renderPrognosis(fc) {
  const today = todayKey();
  const p = fc.pace;
  const dateEl = document.getElementById('sEndDate');
  if (!dateEl) return;
  const done = fc.status === 'done';
  const short = !!state.group && fc.daysLeft > 0 && Groupe.isShort(state, today);      // à plusieurs et en quelques semaines, la date « à ce rythme » saute trop : elle est derrière « Détail »
  const daysToEnd = fc.projectedEnd ? diffDays(today, fc.projectedEnd) : null;
  let kicker = 'Dernière page, à ce rythme';
  let date = '—';
  let sub = '';     // sous la date : dans combien de temps, et ce que vaut l'estimation
  let hypo = false;
  // Le temps gagné ne se dit qu'avec un rythme établi, et pas le jour où un document a redonné toutes les pages : la date a bougé pour une autre raison
  const gains = fc.gainToday > 0 && steadyPace(p) && !state.syncLog.some(e => e.x && e.t.startsWith(today));
  if (done) {
    kicker = 'Rédaction';
    date = 'Terminée';
    sub = 'la dernière page est écrite';
  } else if (fc.open) {
    kicker = 'Dernière page';
    sub = state.deadline ? 'pour savoir combien écrire par jour' : 'pour estimer votre date de fin';
  } else if (fc.projectedEnd && !short) {
    date = endWords(fc.projectedEnd, today);
    // Le jour où les pages l'ont fait avancer, c'est ce gain qui suit ; sinon la marge, d'autant plus large que la date est loin
    sub = inWords(daysToEnd) + (gains ? ',' : p.basis === 'average' && !state.group ? ', d\'après votre rythme moyen' : daysToEnd >= NEAR_END ? `, à ${spanWords(daysToEnd * END_MARGIN)} près` : '');
  } else if (fc.total > 0 && fc.daysLeft > 0) {
    // Pas encore assez de recul pour parler du rythme de la personne : ce qu'il faut viser, et ce qu'on garde pour relire
    hypo = !state.group;
    const past = state.group ? Groupe.endPassed(state, today) : '';      // le jour convenu est passé : la nouvelle date ne se glisse pas à sa place sans le dire
    kicker = past ? 'Au plus tard le' : 'À finir pour le';
    date = fmtDateShort(fc.writingEnd);
    sub = past ? `le ${Groupe.nearly(past, today)} est passé` : fc.proof > 1 ? `puis ${spanWords(fc.proof)} pour relire` : inWords(diffDays(today, fc.writingEnd));
  } else if (state.group) {
    kicker = 'Dernière page';
    sub = state.deadline || !(fc.total > 0) ? '' : 'donnez une date de rendu : vous saurez combien écrire par semaine';
  } else if (fc.total > 0) {
    // Ni rythme, ni échéance : une hypothèse plutôt qu'un vide, à son objectif du jour, sinon à raison d'une page par jour d'écriture
    hypo = true;
    const aim = state.dailyGoal > 0 ? state.dailyGoal : 1;
    kicker = `Fin, à ${aim === 1 ? 'une' : fmt1(aim)} ${pageWord(aim)} par jour${state.writingDays.length < 7 ? ' d\'écriture' : ''}`;
    date = fmtDateShort(nthWritingDay(today, Math.max(1, Math.ceil(tenth(fc.remaining / aim))), state.writingDays, state.pauses, plusDays(state)));
    sub = `votre date à vous s'affichera ${fc.velocity > 0 ? 'après quelques bonnes semaines' : ownPaceWhen(p)}`;     // un rythme, mais plus de dix ans devant soi : ce n'est pas une date
  }
  setText('sEndKicker', kicker);
  if (!fc.open) dateEl.textContent = date;
  else if (!dateEl.querySelector('button')) dateEl.innerHTML = '<button type="button" class="num-edit" onclick="askTotal()">Quelle longueur en tout\u00A0?</button>';
  dateEl.classList.toggle('is-empty', date === '—' && !fc.open);
  dateEl.classList.toggle('is-hypo', hypo);
  setText('sEndIn', typo(sub));
  // Ce que les pages du jour ont fait gagner (chiffré seulement quand le rythme est établi)
  const gained = !done && gains;
  const gain = document.getElementById('sEndGain');
  if (gain) {
    gain.textContent = gained ? typo(`${gainedWords(fc.gainToday)} aujourd'hui`) : '';
    gain.title = gained ? 'Ce que vos pages d\'aujourd\'hui ont fait gagner sur la date de fin' : '';
  }
  setText('sEndQuip', state.group ? (done ? '' : typo(Groupe.sayGuess(fc, today))) : fc.total > 0 ? prognosisLine({
    status: fc.status, basis: p.basis, hasEnd: !!fc.projectedEnd, paused: !!fc.pause, margin: fc.late ? fc.slack : fc.margin, tight: fc.status === 'behind' && !fc.late,
    daysToEnd, gainToday: fc.gainToday, told: gained, velocity: fc.velocity, trend: fc.trend,
  }, today) : '');

  // La date vient d'avancer grâce aux pages du jour : on le montre
  const moved = gained && _prog.end && fc.projectedEnd && fc.projectedEnd < _prog.end && fc.gainToday > _prog.gain;
  _prog.end = fc.projectedEnd;
  _prog.gain = fc.gainToday;
  if (moved && !calmMotion()) {
    dateEl.classList.remove('bump');
    void dateEl.offsetWidth;
    dateEl.classList.add('bump');
  }
}

/* ---------- La vélocité : une ligne dans le bandeau ; tendance, record, semaines et calcul derrière « Détail » ---------- */
function renderVelocity(fc) {
  const box = document.getElementById('heroPace');
  if (!box) return;
  const today = todayKey();
  const p = fc.pace;
  const v = fc.velocity;
  const last = lastDays(fc);
  const need = last ? 0 : fc.need || 0;
  const done = fc.status === 'done';
  // Rien à montrer : pas de rythme, pas de rythme à tenir (le bloc du dépôt invite déjà à fixer une date)
  const line = state.group ? Groupe.paceLine(state, fc, today) : null;
  const empty = done || fc.total === 0 || (line ? !line.fact : !(v > 0) && !(fc.need > 0));
  box.classList.toggle('hidden', empty);
  if (empty) { setText('paceNow', '—'); setText('paceNeed', '—'); togglePaceHow(false); return; }

  if (line) for (const [id, t] of [['paceFactLbl', line.label], ['paceFact', capFirst(line.fact)], ['paceFactSub', line.sub]]) setText(id, typo(t));
  else renderPaceFact(fc);
  setText('paceNow', v > 0 ? `${fmtPace(v)}\u00A0p./sem.` : '—');
  const tr = document.getElementById('paceTrend');
  const nowEl = document.getElementById('paceNow');
  if (nowEl) nowEl.closest('div').classList.toggle('hidden', !(v > 0));      // pas encore de rythme : la ligne se tait, plutôt qu'un trait à la place du nombre
  if (tr) {
    const t = fc.trend;
    const flat = Math.max(0.15, v * 0.05);   // en dessous, ce n'est pas une tendance
    const dir = t == null ? '' : t >= flat ? 'up' : t <= -flat ? 'down' : 'flat';
    tr.className = 'pace-trend' + (dir ? ' ' + dir : '');
    tr.innerHTML = !dir ? '' : dir === 'flat' ? 'stable' : `${icon('arrow-right')}${t > 0 ? '+' : '−'}${fmt1(Math.abs(t))}`;
    tr.title = dir ? 'Par rapport à il y a quatre semaines' : '';
    if (dir) tr.setAttribute('aria-label', dir === 'flat' ? 'stable depuis quatre semaines' : `${t > 0 ? 'en hausse' : 'en baisse'} de ${fmt1(Math.abs(t))} page par semaine en quatre semaines`);
    else tr.removeAttribute('aria-label');
  }
  setText('paceNeed', last ? `${fmt1(last.n)}\u00A0p. ${last.by}` : need > 0 ? `${fmtPace(need)}\u00A0p./sem.` : '—');
  const needEl = document.getElementById('paceNeed');
  if (needEl) needEl.parentElement.classList.toggle('hidden', !last && !(need > 0));
  // Le record : la meilleure semaine, une fois qu'il y en a quelques-unes à comparer
  const best = p.tracked >= 21 ? bestWeek(state) : null;
  const bestEl = document.getElementById('paceBest');
  if (bestEl) {
    bestEl.parentElement.classList.toggle('hidden', !best);
    bestEl.textContent = best ? `${fmt1(best.pages)}\u00A0p./sem.` : '—';
    bestEl.title = best ? `${state.group ? 'La' : 'Votre'} meilleure semaine : celle du ${fmtDue(best.monday)}` : '';
  }

  // Les semaines : douze au plus, depuis le début du suivi (à partir de trois semaines, sinon il n'y a rien à lire)
  const since = state.trackedSince && state.trackedSince <= today ? state.trackedSince : today;
  const weeks = weeklyPages(state, today, 12).filter(w => addDays(w.monday, 6) >= since).map((w, i, all) => ({
    pages: w.pages,
    now: i === all.length - 1,
    label: i === all.length - 1 ? 'cette semaine' : `semaine du ${fmtDue(w.monday)}`,
    // Le rythme compte ce dont le texte a grandi : on dit ce qui a été écrit et coupé quand les deux diffèrent
    note: w.written - w.pages >= 0.05 ? `${fmt1(w.written)} écrites, ${fmt1(w.written - w.pages)} coupées` : '',
  }));
  setHTML('pacePlot', weeks.length >= 3 ? paceBarsHTML(weeks, need) : '');

  if (state.group) { setHTML('paceLever', ''); setHTML('paceHowTxt', Groupe.sayPace(state, fc, today).map(t => `<p>${typo(esc(t))}</p>`).join('')); return; }

  // Le levier : ce que change une page, et ce qui manque pour arriver à l'heure
  const bits = [];
  const day = pagesOn(state.activity, today);   // ce dont le texte a grandi aujourd'hui : c'est cela qui avance la fin
  const steady = steadyPace(p);
  if (fc.pause) {
    bits.push(`Période sans rédaction jusqu'au ${fmtDue(fc.pause.to)} : ni votre rythme ni la date ne bougent.`);
  } else {
    if (fc.gainToday > 0 && day > 0 && steady) {
      bits.push(day > 1.05
        ? `Vos <b>${fmt1(day)}\u00A0pages</b> d'aujourd'hui ont avancé la fin <b>${byWords(fc.gainToday)}</b>.`
        : `Votre <b>${day < 0.95 ? 'bout de page' : 'page'}</b> d'aujourd'hui a avancé la fin <b>${byWords(fc.gainToday)}</b>.`);
    }
    if (fc.status === 'behind' && fc.missing > 0 && !last) {
      const m = Math.max(0.1, Math.round(fc.missing * 10) / 10);
      bits.push(`Il manque <b>${fmt1(m)}\u00A0${pageWord(m)} par semaine</b> pour ${fc.late ? 'arriver à l\'heure' : 'avoir le temps de relire'}.`);
    } else if (fc.status === 'nopace') {
      bits.push(`Pour ${W().dl.inf} à temps : <b>${perDayWords(fc)}</b>.`);
    }
    if (!(fc.gainToday > 0) && fc.projectedEnd) {
      // La date avance dès que la semaine dépasse le rythme : jusque-là, on dit ce qu'il manque pour le tenir
      // Avec une date à tenir, le nombre de la semaine est déjà dit (« 2,4 suffisent ») : un second, pour une autre question, embrouillerait
      if (fc.toKeep >= 0.05 && need > 0) { /* rien de plus */ }
      else if (fc.toKeep >= 0.05) bits.push(`Encore <b>${fmt1(fc.toKeep)}\u00A0${pageWord(fc.toKeep)} ${weekday(today) === 0 ? 'aujourd\'hui' : 'd\'ici dimanche'}</b> pour une semaine dans votre moyenne ; au-delà, la date avance.`);
      else if (steady && fc.gainPerPage > 0) bits.push(`Une page aujourd'hui, et la fin avance <b>${byWords(fc.gainPerPage)}</b>.`);
    }
  }
  setHTML('paceLever', typo(bits.join(' ')));
  setHTML('paceHowTxt', paceHowHTML(fc));
}

/** Le rythme en une ligne : ce que j'écris par semaine, et ce qu'il en faut. */
function renderPaceFact(fc) {
  const p = fc.pace;
  const v = fc.velocity;
  const need = fc.need || 0;
  const paused = fc.pause ? `en pause jusqu'au ${fmtDue(fc.pause.to)}` : '';
  let label = 'Mon rythme';
  let fact = '';
  let sub = '';
  if (v > 0) {
    const aim = fc.status === 'behind' && !fc.late ? 'avoir le temps de relire' : 'être à l\'heure';
    const same = fmtPace(v) === fmtPace(need);          // au dixième près : deux fois le même nombre ne dirait rien
    const month = lately(fc);
    const last = lastDays(fc);
    fact = `${fmtPace(v)}\u00A0${pageWord(v)} par semaine`;
    if (paused) sub = paused;
    else if (last) sub = `il en reste ${fmt1(last.n)}, à finir ${last.by}`;
    else if (fc.status === 'behind') sub = month ? `${fmtPace(month)} ces quatre dernières semaines : c'est ce qu'il faut` : same ? `à très peu près ce qu'il faut pour ${aim}` : `il en faut ${fmtPace(need)} pour ${aim}`;
    // Quand la fin est tout près, un jour pris sur la relecture suffit à être à l'heure en écrivant un peu moins que ce nombre
    else if (fc.status === 'ontrack' && need > 0) sub = same || need > v ? `juste ce qu'il faut pour ${aim}` : `${fmtPace(need)} ${need >= 2 ? 'suffisent' : 'suffit'} pour ${aim}`;
    else sub = p.basis === 'average' ? 'en moyenne depuis vos débuts' : `en moyenne sur ${Math.round(p.weeks)}\u00A0semaines`;
  } else {
    label = 'Rythme à tenir';
    fact = capFirst(perDayWords(fc));
    const days = state.writingDays.length;
    sub = paused || (fc.perWritingDay >= 0.45 ? (days === 7 ? 'tous les jours' : `${days}\u00A0${plural(days, 'jour', 'jours')} par semaine`) : 'pour être à l\'heure');
  }
  setText('paceFactLbl', label);
  setText('paceFact', typo(fact));
  setText('paceFactSub', typo(sub));
}

/** Ouvre ou referme le détail du rythme : tendance, record, semaines, et comment c'est calculé. */
function togglePaceHow(force) {
  const body = document.getElementById('paceHow');
  const btn = document.getElementById('paceHowBtn');
  if (!body || !btn) return;
  const open = typeof force === 'boolean' ? force : body.classList.contains('hidden');
  body.classList.toggle('hidden', !open);
  btn.setAttribute('aria-expanded', String(open));
  btn.textContent = open ? 'Masquer' : 'Détail';
}

/** Les semaines dont le rythme est la moyenne : « 12 semaines », « 2,4 semaines » (une pause, un suivi commencé un jeudi). */
const weekCount = p => `${fmt1(p.weeks)}\u00A0${Math.round(p.weeks * 10) / 10 >= 2 ? 'semaines' : 'semaine'}`;

/** « Comment c'est calculé » : la règle, avec les chiffres du moment. Chacun peut refaire le compte sur les barres. */
function paceHowHTML(fc) {
  const p = fc.pace;
  const v = fc.velocity;
  const today = todayKey();
  const out = [];
  if (p.basis === 'average') {
    out.push(`<b>Votre rythme</b> est pour l'instant une moyenne depuis le ${formatDateFr(state.startDate)}. Celui de vos dernières semaines prendra le relais ${ownPaceWhen(p)}.`);
  } else if (v > 0) {
    out.push(`<b>Votre rythme</b> est une moyenne : ${fmt1(p.pages)}\u00A0${pageWord(p.pages)} en ${weekCount(p)}${p.live ? ', celle-ci comprise' : ''}, soit ${fmtPace(v)} par semaine. Il se refait chaque lundi, et une bonne semaine le relève aussitôt.`
      + (p.weeks > 12.5 ? ' Vous écrivez par petites touches : le calcul remonte donc au-delà de douze semaines, pour qu\'une seule page ne fasse pas tout basculer.' : ''));
  } else if (!(p.ready && fc.writingEnd && p.ready > fc.writingEnd)) {      // un écrit fini avant : cette attente ne le concerne pas
    out.push(`<b>Votre propre rythme</b> s'affichera ${ownPaceWhen(p)}. Au début, une seule page ferait bouger la date de fin de plusieurs mois : le Journal préfère se taire.`);
  }
  if (fc.projectedEnd && v > 0) {
    const weeks = fc.remaining / v;
    out.push(`La <b>date</b> : il reste ${fmtInt(fc.remaining)}\u00A0${pageWord(fc.remaining)} ; à ${fmtPace(v)}\u00A0${pageWord(v)} par semaine, cela fait ${weeks < 2 ? spanWords(Math.ceil(weeks * 7)) : `${fmtInt(weeks)}\u00A0semaines`}.`
      + (pausedDays(today, fc.projectedEnd, state.pauses) > 0 ? ' Vos périodes sans rédaction à venir la repoussent d\'autant.' : ''));
    out.push('Elle avance dès qu\'une semaine dépasse votre moyenne, et ne se refait sinon que le lundi. Les périodes sans rédaction que vous déclarez ne comptent ni pour ni contre vous.');
    const h = diffDays(today, fc.projectedEnd);
    const span = h < 21 ? 'à quelques jours près' : monthSpan(addDays(today, Math.round(h * (1 - END_MARGIN))), addDays(today, Math.round(h * (1 + END_MARGIN))));
    out.push(`C'est un pronostic, pas une promesse : comptez un tiers de marge, en plus ou en moins. Ici, ${span}.`);
  }
  if (fc.writingEnd && fc.status !== 'done') {
    out.push(`<b>À tenir</b> : ${lastDays(fc) ? 'ce qui reste à écrire, pour finir' : 'le rythme pour écrire la dernière page'} le ${fmtDateShort(fc.writingEnd)}${fc.proof > 0 ? ` et garder ${spanWords(fc.proof)} pour relire avant ${W().dl.the}. Ce temps se règle avec « Modifier », à côté de la date` : ''}.`);
  }
  return out.map(t => `<p>${typo(t)}</p>`).join('');
}

/** « entre mai et novembre 2027 », « entre novembre 2027 et février 2028 », « courant mai 2027 ». */
function monthSpan(a, b) {
  const da = parseDay(a);
  const db = parseDay(b);
  if (da.getFullYear() === db.getFullYear()) {
    if (da.getMonth() === db.getMonth()) return `courant ${fmtMonthYear(b)}`;
    return `entre ${MONTHS_LONG[da.getMonth()]} et ${fmtMonthYear(b)}`;
  }
  return `entre ${fmtMonthYear(a)} et ${fmtMonthYear(b)}`;
}

/** Le dépôt : un champ date tant qu'elle n'est pas fixée, puis le compte à rebours et le verdict. */
function renderDeadline(fc) {
  const el = document.getElementById('dbDeadline');
  if (!el) return;
  if (!state.deadline) {
    const mode = W().dl.ask + (_dlMonth ? ' (mois)' : '');
    if (el.dataset.mode === mode) return; // ne pas recréer le champ pendant la saisie, sauf si le type d'écrit a changé
    el.dataset.mode = mode;
    const now = new Date();
    el.innerHTML = _dlMonth
      ? `<label class="fact-l" for="dlMonth">${W().dl.ask}</label>
      <span class="fact-v dl-set dl-month">
        <select id="dlMonth" aria-label="Mois">${MONTHS_LONG.map((n, i) => `<option value="${i}"${i === (now.getMonth() + 6) % 12 ? ' selected' : ''}>${n}</option>`).join('')}</select>
        <select id="dlYear" aria-label="Année">${Array.from({ length: 9 }, (_, i) => now.getFullYear() + i).map(y => `<option value="${y}"${y === now.getFullYear() + (now.getMonth() >= 6 ? 1 : 0) ? ' selected' : ''}>${y}</option>`).join('')}</select>
      </span>
      <span class="fact-s dl-ok"><button type="button" class="btn btn-primary btn-sm" onclick="setMonthInline()">Enregistrer</button> <button type="button" class="link-btn" onclick="askMonth(false)">Je connais la date</button></span>`
      : `<label class="fact-l" for="dlInline">${W().dl.ask}</label>
      <span class="fact-v dl-set"><input type="date" id="dlInline" min="${addDays(todayKey(), 1)}"
               onchange="setDeadlineInline(this.value)" onblur="setDeadlineInline(this.value, true)"></span>
      <span class="fact-s"><button type="button" class="link-btn" onclick="askMonth(true)">Je ne connais que le mois</button></span>`;
    return;
  }
  _dlMonth = false;
  el.dataset.mode = 'show';
  const quiet = state.group && ['ontrack', 'behind'].includes(fc.status) && Groupe.isShort(state, todayKey());       // sur quelques semaines, une seule journée le ferait changer d'avis
  const { cls, text: verdict } = (!quiet && verdictOf(fc)) || { cls: '', text: '' };
  const left = diffDays(todayKey(), state.deadline);
  const count = left > 1 ? `dans ${fmtInt(left)}\u00A0jours` : left === 1 ? 'demain' : left === 0 ? 'aujourd\'hui' : `il y a ${fmtInt(-left)}\u00A0${plural(-left, 'jour', 'jours')}`;
  const what = state.deadlineMonth ? W().dl.aimedFor : W().dl.myDate;
  el.innerHTML = `<span class="fact-l">${esc(state.deadlineMonth ? W().dl.aimed : W().dl.N)}</span>
    <b class="fact-v dl-when">${esc(typo(fmtDeadline()))}</b>
    <span class="fact-s"><span title="Jours restants avant ${state.deadlineMonth ? 'la fin du mois visé' : esc(W().dl.the)}">${count}${verdict ? ',' : ''}</span>${verdict ? ` <span class="dl-verdict ${cls}">${esc(typo(verdict))}</span>` : ''}</span>
    <button type="button" class="link-btn fact-a" onclick="openDue()" title="Modifier ${esc(what)}">Modifier</button>`;
}

/** On ne connaît parfois que le mois du rendu : deux listes, au même endroit que la date. */
let _dlMonth = false;
function askMonth(on) {
  _dlMonth = on;
  renderDeadline(_lastForecast);
  const field = document.getElementById(on ? 'dlMonth' : 'dlInline');
  if (field) field.focus();
}
function setMonthInline() {
  if (!_loaded) return;
  const end = monthEnd(parseInt(document.getElementById('dlYear').value, 10), parseInt(document.getElementById('dlMonth').value, 10));
  if (!(end > todayKey())) { toast('Ce mois est déjà passé : vérifiez l\'année.', 'warn'); return; }
  setDeadline(end, true);
}

/** Date de dépôt saisie directement sur la page (pas de fenêtre). */
function setDeadlineInline(val, onBlur) {
  if (!val || !_loaded) return;
  // Pendant la frappe de l'année (« 0002 », « 0020 »…), la date est valide mais passée : on attend.
  if (!isDayKey(val) || val <= todayKey()) {
    if (onBlur) toast('Cette date est déjà passée : vérifiez l\'année.', 'warn');
    return;
  }
  if (state.deadline === val && !state.deadlineMonth) return;
  setDeadline(val, false);
}
function setDeadline(day, month) {
  state.deadline = day;
  state.deadlineMonth = month;
  saveNow();
  render();
  openDue();         // la date est notée ; la suite vient avec sa réponse : quels jours, et combien de pages par jour
}

/** « +1 page » change les mots du bandeau : il garde sa hauteur, le bouton placé dessous ne remonte pas sous le doigt. */
function holdHero(on) {
  const hero = document.getElementById('hero');
  hero.style.minHeight = on ? `${hero.offsetHeight}px` : '';
}

/** Nombre de jours depuis la dernière page notée (0 si l'on vient de commencer). */
function idleDays(today) {
  const last = lastWork(today);
  // Une période hors rédaction (terrain, congés…) n'est pas une panne : elle ne fait ni faner la plante ni venir l'araignée
  return last ? Math.max(0, diffDays(last, today) - pausedDays(addDays(last, 1), today, state.pauses)) : 0;
}
/** Parmi eux, ceux où l'on comptait écrire, aujourd'hui non compris : une pause, un joker ou un jour de repos n'en sont pas. */
function missedDays(today) {
  const last = lastWork(today);
  let n = 0;
  for (let k = last ? addDays(last, 1) : today, i = 0; k < today && i < 400; k = addDays(k, 1), i++) if (dayExpected(state, k) && !pauseOn(state.pauses, k) && !jokerOn(state, k)) n++;
  return n;
}
/**
 * Au retour : les jours sans rien de noté avant aujourd'hui, s'ils ont duré au moins une semaine et qu'on y comptait écrire. { from, to } ou null.
 * Qui redonne son document au Journal a pu écrire sans le lui dire : on ne demande rien.
 */
function awayFrom(today) {
  const to = addDays(today, -1);
  const last = lastWork(to);
  if (!last || givesDoc()) return null;
  let from = addDays(last, 1);
  for (const p of state.pauses) if (p.from <= to && p.to >= from) from = addDays(p.to, 1);
  let n = 0;
  for (let k = from, i = 0; k <= to && i < 400; k = addDays(k, 1), i++) if (dayExpected(state, k) && !jokerOn(state, k)) n++;
  return diffDays(from, to) >= 6 && n >= Math.max(2, Math.min(5, state.writingDays.length)) ? { from, to } : null;
}
/** La question vaut pour le jour du retour : le lendemain, on n'y revient pas. */
function askedAway(from, today) {
  const key = `jdb_away_${scope()}`;
  const [was, on] = (lsGet(key) || '').split('|');
  if (was !== from) lsSet(key, `${from}|${today}`);
  return was !== from || on === today;
}
/** Le dernier jour où l'on a écrit, repris, coupé, noté quelque chose ou tenu une séance ; '' s'il n'y en a pas. */
function lastWork(today) {
  const own = mine();
  let last = '';
  for (const f of ['activity', 'rework', 'cuts']) {
    for (const [k, v] of Object.entries(own[f])) if (v > 0 && k > last && k <= today) last = k;
  }
  for (const k of Object.keys(state.journal)) if (hasNotes(state.journal, k) && k > last && k <= today) last = k;
  for (const k of Object.keys(state.time || {})) if (writingSeconds(state, k) >= ACTIVE_SECONDS && k > last && k <= today) last = k;   // chrono, éditeur
  return last;
}

/**
 * Jours écoulés depuis la dernière lecture du document, quand il est temps d'en donner la nouvelle version (une semaine).
 * Ne concerne que celles et ceux qui suivent leur avancée ainsi : pas de fichier lié qui se relit tout seul, ni de pages
 * notées à la main depuis. Une phrase le leur rappelle sous le bouton du jour.
 */
function staleSyncDays(today) {
  if (hasAutoDocs() || writerOn()) return 0;
  let last = '';
  for (const f of Object.values(state.docFiles)) if (f.at && f.at > last) last = f.at;
  if (!last || Object.entries(state.activity).some(([k, v]) => k > last && v > 0)) return 0;
  const d = diffDays(last, today);
  return d >= 7 ? d : 0;
}

/** Bandeau « Aujourd'hui » : objectif du jour, série, semaine, geste principal. */
function renderToday(fc) {
  const today = renderTodayFigures(fc);
  renderPrimary();
  renderNext(today);
  renderNextDate(today);
  renderPromoLine();
  renderInstallHint(today);
}

/**
 * Une ligne sous la semaine, pas plus : le défi du jour ; sinon, après plusieurs jours sans écrire, la pause à noter, ou de quoi reprendre ;
 * sinon la séance prévue, ou l'idée de se donner un défi. Elle mène à « Agenda », ou à la méthode.
 */
let _nextGo = null;
function renderNext(today = todayKey()) {
  const next = document.getElementById('tdNext');
  if (!next) return;
  const team = state.group ? teamNext(today) : null;
  const show = state.group ? !!team : state.chapters.length > 0 && !defis.running();      // en cours : la barre du bas le dit déjà
  next.classList.toggle('hidden', !show);
  if (!show) return;
  let line = team || defis.line();
  // Une série coupée par un seul jour : le joker se propose de lui-même, sauf pendant une séance
  const lost = team || state.chrono ? null : rescue(state, today);
  if (lost) line = { icon: 'coffee', text: `Poser un joker pour ${dayBack(lost.day, today)} et garder vos ${lost.count} jours de suite`, go: () => putJoker(lost.day) };
  // De retour après une semaine ou plus sans rien de noté : c'étaient peut-être des congés. Demandé un seul jour
  const off = team || lost || state.chrono ? null : awayFrom(today);
  if (off && askedAway(off.from, today)) line = { icon: 'coffee', text: 'C\'était une pause ? La noter', go: () => { openAgenda(); agenda.askPause(off.from, off.to); } };
  if (!line && missedDays(today) >= 3) line = { icon: 'sprout', text: 'Reprendre en douceur', go: () => openMethods('avancer', 'pardon') };
  if (!line) {
    const nx = nextSession(state);
    line = nx ? { icon: 'calendar', text: `Prochaine séance ${sayWhen(nx.day, today)} à ${fmtHour(nx.time)}` } : { icon: 'target', text: 'Se donner un défi d\'écriture' };
  }
  const text = typo(line.text);
  if (document.getElementById('tdNextTxt').textContent !== text) setText('tdNextTxt', text);
  document.getElementById('tdNextIc').setAttribute('href', `#i-${line.icon}`);
  _nextGo = line.go || null;
}
function openNext() { if (_nextGo) _nextGo(); else openChrono(); }

/** Le prochain rendez-vous, rendu ou colloque noté dans l'agenda, s'il est dans le mois : une ligne, qui mène à ce jour. */
function nextDate(today = todayKey()) {
  const now = nowHHMM();
  return state.dates.find(x => x.d >= today && diffDays(today, x.d) <= 30 && !(x.d === today && x.t && x.t < now)) || null;
}
function renderNextDate(today = todayKey()) {
  const x = state.chapters.length ? nextDate(today) : null;
  document.getElementById('tdSoon').classList.toggle('hidden', !x);
  if (!x) return;
  const when = diffDays(today, x.d) < 7 ? sayWhen(x.d, today) : `le ${frDate(x.d, { day: 'numeric', month: 'long' })}`;
  setText('tdSoonTxt', typo(`${x.n}, ${when}${x.t ? ` à ${fmtHour(x.t)}` : ''}`));
}
function openNextDate() { const x = nextDate(); openAgenda(x ? x.d : undefined); }

/** Là où se passe ce que l'on a en cours : le salon si l'on y écrit, sinon le défi du jour. */
function openChrono() { if (requireReady()) defis.go(); }

/** La promo, en une ligne, et seulement s'il y a de quoi : un salon ouvert ou fini, le rendez-vous du jour, sinon ce qui s'y est dit. Elle se ferme pour la journée. */
function renderPromoLine() {
  const line = promo.line();
  const show = !!line && state.chapters.length > 0;
  document.getElementById('tdPromo').classList.toggle('hidden', !show);
  if (!show) return;
  const html = `<b>${esc(typo(line.name))}</b>${line.says ? ' ' : ', '}${esc(typo(line.text.replace(/[^\S\u00A0\u202F]+/g, ' ')))}`;      // les espaces insécables restent : « 50 min » ne se coupe pas
  const el = document.getElementById('tdPromoTxt');
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
  el.classList.toggle('whole', !!line.act);
  const face = document.getElementById('tdPromoFace'), ic = document.getElementById('tdPromoIc');
  if (face._html !== (line.face || '')) face.innerHTML = face._html = line.face || '';
  face.classList.toggle('hidden', !line.face);
  ic.parentNode.classList.toggle('hidden', !!line.face);
  ic.setAttribute('href', `#i-${line.icon}`);
  document.getElementById('tdPromoAct').classList.toggle('hidden', !line.act);
  if (line.act) setText('tdPromoAct', typo(line.act.label));
}
/** Cette ligne est-elle sous les yeux ? Au téléphone, il faut souvent descendre pour la voir : un message garde alors son utilité. */
function promoLineSeen() {
  const r = document.getElementById('tdPromo').getBoundingClientRect();
  return r.height > 0 && r.top >= 0 && r.bottom <= innerHeight - 90 && !document.querySelector('.modal-overlay:not(.hidden)');
}
/** what : '' la ligne elle-même ; 'act' son bouton ; 'close' sa croix. */
function openPromoLine(what) {
  const line = promo.line();
  if (!line) setView('promo');
  else if (what === 'close') line.close();
  else if (what === 'act' && line.act) line.act.go();
  else line.go();
}

/** Objectif tenu ? On compare ce qui se lit à l'écran : 0,46 page s'affiche « 0,5 », et « 0,5 sur 0,5 » est un objectif atteint. */
const goalMet = (done, goal) => done > 0 && Math.round(done * 10) >= Math.round(goal * 10);
/** L'objectif du jour, en pages : le même nombre sur la carte, dans l'éditeur et pendant une séance en direct ; 0 un jour de repos, ou quand tout est écrit. */
const dayGoal = () => (_lastForecast && !state.group && !allWritten() && !restsOn(todayKey()) ? _lastForecast.dailyGoal : 0);
/**
 * Jour de repos, ou pause. Jamais pour qui n'a encore rien écrit : du lundi au vendredi, c'est nous qui le supposons, et
 * la personne qui s'inscrit un samedi est là pour commencer.
 */
function restsOn(today) {
  if (worksOn(state, today)) return false;
  const ours = !state.deadline && String(state.writingDays) === String(defaultState().writingDays) && !pauseOn(state.pauses, today);
  return !(ours && !lastWork(addDays(today, -1)));
}

/** Les chiffres du jour : la jauge, la phrase, la série, la semaine. Redessinés seuls pendant une séance en direct. */
function renderTodayFigures(fc) {
  if (state.group) return renderTeamDay();
  const today = todayKey();
  // Pages écrites : ce qu'on a coupé le même jour ne les efface pas. Pendant une séance suivie en direct, s'y
  // ajoutent celles que le journal ne connaît pas encore (elles y entrent à la relecture complète qui suit).
  const live  = livePending();
  _livePendingShown = live;
  const done  = Math.round((writtenOn(state, today) + live) * 100) / 100;
  const rw    = reworkedOn(state, today);
  const ct    = cutOn(state, today);
  const goal  = fc.dailyGoal;
  const over  = allWritten();
  const off   = !over && restsOn(today);                // jour de repos, ou pause : rien n'est demandé, rien ne se compte « sur » quelque chose
  const pause = off ? pauseOn(state.pauses, today) : null;      // un jour coché au milieu d'une pause : on y écrit
  const joker = !over && !off && jokerOn(state, today);
  const none  = !(done >= 0.05);
  const reached = goalMet(done, goal);
  const pct   = reached || over || off ? 100 : goal > 0 ? clamp(done / goal, 0, 1) * 100 : 0;
  setText('tdTitle', 'Aujourd\'hui');
  setHTML('tdVal', none && (over || off || joker) ? `<b>${over ? 'Tout est écrit' : pause ? 'En pause' : off ? 'Jour de repos' : 'Joker posé'}</b>`
    : `<b>${fmt1(Math.max(0, done))}</b> ${pageWord(Math.max(0, done))} ${over || off ? 'aujourd\'hui' : `sur ${fmt1(goal)}`}`);
  document.getElementById('tdVal').classList.toggle('done', reached || over);
  document.getElementById('tdVal').classList.toggle('said', none && (over || off || joker));
  document.getElementById('tdMeter').classList.toggle('hidden', none && (off || joker));
  document.getElementById('tdFill').style.width = `${pct.toFixed(1)}%`;
  setText('tdDate', frDate(today, { weekday: 'long', day: 'numeric', month: 'long' }));
  const s = myStreak();
  const stale = staleSyncDays(today);
  const other = (state.journal[today] || []).find(e => e.k && e.k !== 'joker');
  const back = off && !pause ? nextWriting(today) : '';
  // Une journée passée à reprendre son texte : pas de pages en plus, mais du travail, et il se voit
  const reworkDay = !(done > 0) && (rw > 0 || ct > 0);
  setText('tdSub', reworkDay
    ? typo(`${workBits(0, rw, ct, 0, mendedOn(today)).join(', ')} aujourd'hui. ${rw > 0 ? 'Réécrire, c\'est écrire' : 'Un texte qui maigrit avance aussi'} : la journée compte, la série aussi.`)
    : !reached && pause
    ? typo(`${pauseName(pause.kind)} jusqu'au ${fmtDateShort(pause.to)} : le Journal n'attend pas de pages. Votre série est à l'abri.`)
    : !reached && joker ? `${none ? 'Journée' : 'Joker posé : journée'} off assumée, la série est préservée.`
    : !reached && other && !done ? typo(`${kindName(other.k)} : c'est noté. ${W().dayLine}, même sans une ligne écrite.`)
    : stale && !reached && !over && !off
    ? typo(`Votre document n'a pas été relu depuis ${stale} jours. Donnez-le au Journal : il compte ce que vous avez écrit.`)
    : todayLine({
      done: reached ? Math.max(done, goal) : done, goal,
      restDay: off, back: none && back ? `On reprend ${back}.` : '',
      idleDays: idleDays(today), missed: missedDays(today),
      streak: s.includesToday ? 0 : s.count,
      hasDeadline: !!state.deadline && fc.goalIsAuto && fc.total > 0,
      day: today,
    }));
  document.getElementById('tdRun').classList.toggle('hidden', s.count === 0);      // le premier jour, « 0 jour de suite » ne dirait rien de bon
  setText('tdStreak', s.count);
  setText('tdStreakLbl', plural(s.count, 'jour', 'jours'));
  setText('tdStreakSub', s.includesToday || off || joker ? 'de suite' : 'à prolonger');       // un jour où rien n'est attendu, il n'y a rien à prolonger
  const also = document.getElementById('tdWork');
  if (also) {
    const away = elsewhereOn(state, today);
    const bits = [
      ...(done > 0 ? workBits(0, rw, ct, 0, mendedOn(today)) : []),
      ...(away ? away.by.filter(x => x.w >= 0.05).map(x => `${fmt1(x.w)} ${pageWord(x.w)} dans « ${trunc(x.name, 32)} »`) : []),
    ];
    also.classList.toggle('hidden', !bits.length);
    also.textContent = bits.length ? typo(`Aussi aujourd'hui : ${bits.join(', ')}.`) : '';
  }
  const wk = writtenWeek(state, today) + live;          // la somme des sept cases
  setText('tdWeek', fmt1(wk));
  setText('tdWeekLbl', pageWord(wk));
  setText('tdWeekOf', 'cette semaine');
  renderFound();
  renderLive();
  renderWeek(today, live);
  return today;
}

/* ------------------------------------------------------------
   UN ÉCRIT DE GROUPE — le même tableau de bord. Ce qui s'y dit à plusieurs se calcule dans groupes.js : ma partie en cours et ce qu'il
   m'en reste, un prénom sur chaque ligne du plan, le rythme de tout le groupe. Ni objectif du jour, ni série, ni jour manqué.
------------------------------------------------------------ */
/** Ma partie en cours et ce qu'il m'en reste ; sinon ce qu'il y a de mieux à faire. */
const teamDay = () => Groupe.dayOf(state, todayKey(), lsGet(curKey()) || '');
function renderTeamDay() {
  const today = todayKey();
  const d = teamDay();
  setText('tdTitle', d.val ? 'Votre partie' : 'Aujourd\'hui');          // le nombre en grand est celui de la partie, pas celui du jour
  setHTML('tdVal', d.val ? `<b>${fmt1(d.val[0])}</b> ${esc(typo(d.val[1]))}` : `<b>${esc(typo(d.head))}</b>`);
  document.getElementById('tdVal').classList.toggle('done', d.pct >= 100);
  document.getElementById('tdVal').classList.toggle('said', !d.val);
  showIf('tdMeter', d.is !== 'none');
  document.getElementById('tdFill').style.width = `${d.pct.toFixed(1)}%`;
  setText('tdDate', frDate(today, { weekday: 'long', day: 'numeric', month: 'long' }));
  setHTML('tdSub', esc(typo(d.text)) + (d.also ? ` <button type="button" class="link-btn" onclick="teamAct('${d.also.do}','${d.also.id}')">${esc(typo(d.also.label))}</button>` : ''));
  showIf('tdRun', false);
  const away = elsewhereOn(state, today);
  const bits = away ? away.by.filter(x => x.w >= 0.05).map(x => `${fmt1(x.w)} ${pageWord(x.w)} dans « ${trunc(x.name, 32)} »`) : [];
  showIf('tdWork', bits.length > 0);
  setText('tdWork', bits.length ? typo(`Aussi aujourd'hui : ${bits.join(', ')}.`) : '');
  const wk = writtenWeek(Groupe.teamState(state), today);
  setText('tdWeek', fmt1(wk));
  setText('tdWeekLbl', pageWord(wk));
  setText('tdWeekOf', 'ensemble cette semaine');
  renderFound();
  renderLive();
  // Les sept jours de tout le groupe. Un jour sans page n'y manque à personne ; le toucher dit quelles parties ont avancé
  const monday = mondayOf(today);
  setHTML('weekDays', weekDaysHTML([0, 1, 2, 3, 4, 5, 6].map(i => {
    const k = addDays(monday, i);
    const n = k <= today ? pagesOn(state.activity, k) : 0;              // un jour où l'on a retiré plus de pages qu'on n'en a ajouté en a moins de zéro
    const pages = Math.max(0, n);
    const said = k > today ? '' : n >= 0.05 ? ` : ${fmt1(n)} ${pageWord(n)} ensemble` : n <= -0.05 ? ` : ${fmt1(-n)} ${pageWord(-n)} de moins` : ' : rien de noté';
    return { k, letter: WD_LETTERS[weekday(k)], pages, level: heatLevel(pages), icon: '', today: k === today, plan: false, miss: false, label: typo(fmtDateLong(k) + said) };
  }), 'openTeamDay'));
  return today;
}
/** Sous la semaine : mon défi du jour si j'en ai un, une tâche à mon nom, ma prochaine séance. Sinon, rien. */
function teamNext(today) {
  const own = defis.line();
  if (own) return own;
  const job = Groupe.jobOf(state, today);
  if (job) return { icon: 'list-ul', text: job.text, go: () => equipe.part(job.id) };
  const nx = nextSession(state);
  return nx ? { icon: 'calendar', text: `Prochaine séance ${sayWhen(nx.day, today)} à ${fmtHour(nx.time)}` } : null;
}
/** Le bouton de la carte, ou le lien de sa phrase. */
function teamAct(what, id) {
  if (!requireReady() || !state.group) return;
  if (what === 'said') equipe.said(id);
  else if (what === 'take') { if (id) equipe.take(id); else equipe.split(); }
  else equipe.part(id);
}
/** Au bout d'une ligne du plan : qui s'en charge, pour quand, ou où elle en est. Le toucher ouvre la fiche de la partie. */
function whoHTML(id) {
  if (!state.group) return '';
  const w = Groupe.whoOf(state, id, todayKey());
  const sign = w.is === 'ok' ? 'check' : w.late ? 'clock' : '';
  return `<button type="button" class="pg-who${w.is ? ` is-${w.is}` : ''}${w.mine ? ' mine' : ''}${w.late ? ' late' : ''}" id="who-${id}" onclick="event.stopPropagation(); openPart('${id}')" title="Qui s'en charge, pour quand, où elle en est">${sign ? icon(sign) : ''}<span>${esc(w.text)}</span></button>`;
}
function renderWho() {
  for (const x of state.chapters.flatMap(ch => [ch, ...ch.subsections])) {
    const el = document.getElementById('who-' + x.id);
    if (!el) continue;
    const html = whoHTML(x.id);
    if (el._html !== html) { el.insertAdjacentHTML('afterend', html); el.remove(); const now = document.getElementById('who-' + x.id); if (now) now._html = html; }
  }
}
/** Sous le plan : les tâches qui ne se comptent pas en pages. */
function renderTeamFoot() {
  showIf('teamFoot', !!state.group && state.chapters.length > 0);
  const el = document.getElementById('teamJobs');
  const html = !state.group ? '' : Groupe.tasksOf(state.group.t).map(x => {
    const names = Groupe.sayWho(state, x.who);
    return `<li class="tf-row${x.ok ? ' ok' : ''}"><label><input type="checkbox"${x.ok ? ' checked' : ''} onchange="tickJob('${x.id}', this.checked)" /> <span>${esc(x.n)}</span></label>
      <button type="button" class="pg-who${names || x.ok ? '' : ' is-free'}${x.who.includes(state.group.me) ? ' mine' : ''}" onclick="openPart('${x.id}')" title="Qui s'en charge, pour quand"><span>${names ? esc(names) + (x.d && !x.ok ? `, ${fmtDue(x.d)}` : '') : x.ok ? 'Fait' : 'À\u00A0prendre'}</span></button></li>`;
  }).join('');
  if (el._html !== html) { el._html = html; el.innerHTML = html; }
}
function tickJob(id, on) {
  if (!requireReady() || !state.group || !state.group.t[id]) return;
  if (on) state.group.t[id].ok = todayKey(); else delete state.group.t[id].ok;
  saveNow();
  updateDashboard();
}
function addJob() {
  const input = document.getElementById('addJobInput');
  const n = input.value.replace(/\s+/g, ' ').trim();
  if (!requireReady() || !state.group || !n) { input.focus(); return; }
  const { t } = state.group;
  if (Object.keys(t).length >= Groupe.MAX_JOBS) { toast(`Un groupe garde ${Groupe.MAX_JOBS} tâches au plus. Retirez-en une pour ajouter celle-ci.`, 'warn', { key: 'eq' }); return; }
  t[uid()] = { n: n.slice(0, Groupe.JOB_SIGNS).trim(), o: Math.max(0, ...Object.values(t).map(x => Number(x.o) || 0)) + 1 };
  input.value = '';
  saveNow();
  updateDashboard();
}
/**
 * Entre le bandeau et le plan, une seule ligne : le site trop ancien pour ce groupe, le groupe qui ne répond pas, une partie à moi que quelqu'un
 * a retirée ou, sinon, ce que les autres ont fait depuis ma dernière visite.
 */
function renderTeamNews(el) {
  const [off, old] = [partage.hushed(_proj), partage.newer(_proj)];
  const cuts = off || old ? [] : partage.cuts(_proj);
  const news = off || old || cuts.length ? '' : Groupe.sayNews(partage.news(_proj), partage.since(_proj), state, todayKey());
  const line = old ? { icon: 'alert', text: 'Ce groupe utilise une version plus récente du Journal. Rechargez la page pour continuer.', acts: '<button type="button" class="link-btn" onclick="location.reload()">Recharger</button>' }
    : off ? { icon: 'alert', text: off.again ? 'On redemande au groupe…' : `Le groupe ne répond pas pour le moment. Voici votre dernière copie${sayCopy(off.at)}.`, acts: off.again ? '' : '<button type="button" class="link-btn" onclick="askGroup()">Réessayer</button>' }
    : cuts.length ? { icon: 'users', ask: ' ask', text: Groupe.sayCuts(cuts, state.group.m), acts: `<span class="rv-acts"><button type="button" class="link-btn" onclick="cutsBack()">${cuts.length > 1 ? 'Les' : 'La'} remettre</button><button type="button" class="link-btn" onclick="cutsOut()">Laisser</button></span>` }
    : news ? { icon: 'users', text: news, acts: `<button type="button" class="rv-x" onclick="hushNews()" aria-label="Fermer">${icon('x')}</button>` } : null;
  el.classList.toggle('hidden', !line);
  el.classList.toggle('up', !news);
  el.innerHTML = line ? `<div class="rv-item${line.ask || ''}">${icon(line.icon)}<span class="rv-txt">${esc(typo(line.text))}</span>${line.acts}</div>` : '';
}
/** De quand date la copie que garde l'appareil : « , de 18 h 05 », « , du 12 janvier à 18 h 05 » ; rien si on ne le sait pas. */
const sayCopy = ms => { if (!ms) return ''; const day = dayKey(new Date(ms)); return day === todayKey() ? `, de ${fmtClock(ms)}` : `, du ${Groupe.nearly(day, todayKey())} à ${fmtClock(ms)}`; };
function hushNews() { partage.quiet(_proj); renderReviewStrip(); }
/** « La remettre » : la partie que quelqu'un a retirée reprend sa place, avec ses pages, ses prénoms et sa date. */
function cutsBack() {
  if (!requireReady() || !state.group) return;
  const cuts = partage.cuts(_proj);
  const ids = cuts.flatMap(x => x.ids);
  const snap = snapshotState();
  state.chapters = Groupe.putBack(state.chapters, partage.shared(_proj), ids);
  // Lue dans un document, elle s'y suit de nouveau
  const keys = state.chapters.flatMap(ch => [ch, ...ch.subsections].filter(p => ids.includes(p.id) && p.docFile && p.docKey).flatMap(p => removedKeys(ch, p)));
  state.docIgnore = state.docIgnore.filter(k => !keys.includes(k));
  saveNow();
  partage.answered(_proj);
  render();
  if (cuts.length) toast(cuts.length > 1 ? 'Elles sont de retour dans le plan.' : `« ${trunc(cuts[0].title, 40)} » est de retour dans le plan.`, 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'C\'est annulé.') } });
}
/** « Laisser » : d'accord, elle n'est plus au plan. */
function cutsOut() { partage.answered(_proj); renderReviewStrip(); }
/** « Réessayer » : le groupe est redemandé à la base, sans rien lâcher de ce qui est à l'écran. */
function askGroup() { if (requireReady() && state.group) partage.retry(_proj); }

/** Les sept jours de la semaine en cours : les mêmes cases que dans l'agenda, où elles mènent. */
function renderWeek(today, live = 0) {
  const monday = mondayOf(today);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const k = addDays(monday, i);
    const wd = weekday(k);
    const past = k <= today;
    const pages = past ? Math.max(0, Math.round((writtenOn(state, k) + (k === today ? live : 0)) * 100) / 100) : 0;
    const rework = past ? reworkedOn(state, k) : 0;
    const kind = (state.journal[k] || []).find(e => e.k && e.k !== 'joker');
    const joker = jokerOn(state, k);
    const pause = pauseOn(state.pauses, k);
    const session = k >= today ? sessionOn(state, k) : null;
    const timed = past && writingSeconds(state, k) >= ACTIVE_SECONDS;     // une séance au chrono compte, même sans page de plus
    const said = [...workBits(pages, rework, past ? cutOn(state, k) : 0), timed ? `${fmtDuration(Math.floor(writingSeconds(state, k) / 60))} d'écriture` : '',
      kind ? kindName(kind.k) : '', joker ? 'joker' : '',
      pause ? (pause.from === pause.to && pause.kind === 'autre' ? 'pas de séance' : pauseName(pause.kind)) : '', session ? `séance à ${fmtHour(session.time)}` : ''].filter(Boolean);
    days.push({
      k, letter: WD_LETTERS[wd], pages, level: heatLevel(pages, rework > 0 || kind || timed),
      icon: pages >= 0.05 ? '' : rework > 0 || timed ? 'pencil' : kind ? 'book' : joker ? 'coffee' : '',
      today: k === today, plan: !!session,
      miss: k < today && !pause && !joker && dayExpected(state, k) && !!state.trackedSince && k >= state.trackedSince,
      label: typo(`${fmtDateLong(k)}${said.length ? ' : ' + said.join(', ') : ''}`),
    });
  }
  setHTML('weekDays', weekDaysHTML(days));
}

/** Quand on reprend, après un jour de repos : « demain », « lundi », « le 4 janvier » ; '' si rien n'est prévu d'ici là. */
function nextWriting(today) {
  for (let i = 1; i <= 120; i++) { const k = addDays(today, i); if (worksOn(state, k)) return sayWhen(k, today); }
  return '';
}
/** Ce que la journée demande, en quelques mots : l'agenda le dit quand rien d'autre n'y est noté. */
function todaySaid() {
  const today = todayKey();
  if (state.group) return '';
  if (allWritten()) return 'Place à la relecture.';
  if (!restsOn(today)) return `${capFirst(sayPart(dayGoal()))} à écrire.`;
  const next = nextWriting(today);
  return `Jour de repos.${next ? ` On reprend ${next}.` : ''}`;
}

/**
 * Ce que « Ouvrir mon document » ouvre : le Google Doc de la partie en cours, sinon le premier. À plusieurs, un fichier Dropbox s'ouvre
 * aussi, comme le document que le Journal ne sait pas lire. { key, url, name, read }, ou null.
 */
function mainDoc() {
  if (!_loaded || !currentUser) return null;
  const docs = state.group ? teamDocs() : liveDocs();
  const leaf = docs.length > 1 ? currentLeaf() : null;
  const want = leaf ? ((leaf.ss && leaf.ss.docFile) || leaf.ch.docFile || '') : '';
  const [key, f] = docs.find(([k]) => k === want) || docs[0] || [];
  if (f) return { key, url: docPage(f), name: f.name, read: true };
  return state.group && state.link && !writerOn() ? { key: '', url: state.link, name: linkHost(state.link), read: false } : null;
}
/** Les documents communs que le Journal lit. */
const teamDocs = () => (writerOn() ? [] : linkEntries());
/** Où ouvrir un document lié : la page Google Docs, ou la page de partage du fichier. */
const docPage = f => (f.gdoc ? `https://docs.google.com/document/d/${f.gdoc}/edit` : f.url ? linkPage(f.url) : '');

/** Le geste du jour, nommé de la même façon sur le tableau de bord et dans l'agenda : { label, icon, title, read }. */
/** Le geste du jour ouvre l'éditeur ; pas chez qui note ses pages à la main et vient seulement d'y écrire quelques lignes, sans avoir choisi d'en changer. */
const writesFirst = () => writerOn() && (state.writer.asked || !notesByHand(state, todayKey()));
/** Un document que cet appareil ne sait pas relire seul : on le redonne au Journal, sauf si l'on s'est mis à noter ses pages à la main. */
const givesDoc = () => hasDocFiles() && !hasAutoDocs() && !writerOn();
const givesFirst = () => givesDoc() && !allWritten() && !notesByHand(state, todayKey(), true);
function dayAct() {
  const over = allWritten();
  if (writesFirst()) return { icon: 'pencil', label: over ? 'Relire mon texte' : 'Écrire', title: 'Ouvrir l\'éditeur : le Journal compte ce que vous écrivez' };
  if (state.group && hasAutoDocs()) return { icon: 'sync', label: 'Mettre à jour nos pages', title: 'Relire notre document et compter ce qui y est écrit depuis' };
  if (hasAutoDocs()) return { icon: 'sync', label: 'Mettre à jour mes pages', title: 'Relire mon document et compter ce que j\'ai écrit depuis' };
  if (givesFirst()) return { icon: 'sync', label: 'Mettre à jour mes pages', title: 'Choisir mon document : le Journal le relit et compte ce que j\'ai écrit depuis' };
  if (!over) return { icon: '', label: '+1 page', title: 'Ajouter une page à la partie en cours' };
  // Tout est écrit : une journée passée à relire compte, elle aussi
  const read = (state.journal[todayKey()] || []).some(e => entryKind(e) === 'relecture');
  return { icon: read ? 'check' : '', read, label: read ? 'Relecture notée' : 'J\'ai relu aujourd\'hui', title: 'Noter une journée de relecture : elle compte dans votre série' };
}

/** Geste principal du jour : « +1 page », ou « Mettre à jour mes pages » si un document est lié. */
function renderPrimary() {
  const btn = document.getElementById('tdPrimary');
  const cap = document.getElementById('tdCap');
  if (!btn || !cap) return;
  const leaf = currentLeaf();
  const linked = hasAutoDocs();
  const writes = writesFirst();
  const gives = givesFirst();
  const go = state.group ? teamDay().go : null;
  const usable = state.group ? !!go : linked || (!planBlank() && (!!leaf || writes));
  showIf('tdAct', usable);
  // Les pages viennent du texte ou du document : le « + » du plan n'a plus à s'offrir en couleur, il en ajouterait que personne n'a écrites
  document.getElementById('chaptersContainer').classList.toggle('by-hand', !linked && !writes && !gives);
  markCurrent(leaf);
  renderShelf();
  if (!usable) return;
  const act = !go || go.do === 'page' ? dayAct() : { icon: go.do === 'said' ? 'check' : '', label: typo(go.label), title: '' };
  btn.innerHTML = (act.icon ? icon(act.icon) : '') + `<span>${esc(act.label)}</span>`;
  btn.disabled = !!act.read;
  btn.classList.toggle('is-done', !!act.read);
  btn.title = act.title;
  cap.classList.remove('alert');
  const waits = linked && !!_pendingReview;               // « Du nouveau dans votre document : vérifier » se voit, quel que soit le geste du jour
  cap.classList.toggle('hidden', !!go && !waits && !['page', 'said'].includes(go.do));
  if (go && go.do !== 'page' && !waits) {
    cap.innerHTML = '<u>Noter d\'autres pages</u>';
    cap.title = 'Dans cette partie ou dans une autre';
  } else if (writes || gives) {
    cap.innerHTML = '<u>Noter à la main</u>';
    cap.title = 'Des pages écrites ailleurs, une lecture, une réunion, une note';
  } else if (linked) renderSyncCaption();
  else if (allWritten()) {
    cap.innerHTML = '<u>Noter autre chose</u>';
    cap.title = 'Des pages en plus, une lecture, une réunion, une note';
  } else {
    // « détailler » est souligné : c'est lui qui ouvre la saisie complète (autre partie, plusieurs pages, hier, une note)
    cap.innerHTML = `sur «\u00A0${esc(trunc(leafTitle(leaf), 20))}\u00A0» · <u>détailler</u>`;
    cap.title = 'Autre partie, plusieurs pages, hier, ou une note';
  }
}

/** Repère de la partie en cours (celle que vise « +1 page ») : sa ligne dans le plan. */
function markCurrent(leaf) {
  document.querySelectorAll('.chapter-card.is-current, .subsection.is-current').forEach(e => e.classList.remove('is-current'));
  document.querySelectorAll('.chapter-card.at-work').forEach(e => e.classList.remove('at-work'));
  if (!leaf) return;
  const card = document.getElementById('ch-' + leaf.ch.id);
  if (card) card.classList.add('at-work');
  const row = document.getElementById((leaf.ss ? 'ss-' : 'ch-') + leaf.id);
  if (row) row.classList.add('is-current');
}

/* ============================================================
   L'ÉTAGÈRE — un livre par chapitre, d'autant plus épais que le
   chapitre est long, surligné à hauteur de ce qui est écrit.
   La plante pousse avec la série de jours d'écriture ; après dix
   jours sans une page, une araignée s'installe.
============================================================ */
let _shelfHover = false;
let _shelfShown = false; // à la première ouverture, les livres arrivent vides et se remplissent sous les yeux

function shelfModel() {
  const cur = currentLeaf();
  const sch = _lastForecast ? currentSchedule(_lastForecast) : {};
  return state.chapters.map(ch => {
    const st = chapterStats(ch);
    return {
      id: ch.id, title: ch.title, pct: st.prog, written: st.wP, target: st.tP, status: ch.review || '', statusWord: ch.review === 'sent' ? W().reader.sentAt : '',
      ...(state.group ? bookOf(ch) : {}),
      current: !!cur && cur.ch.id === ch.id, due: sch[ch.id] && !state.group ? fmtDue(sch[ch.id]) : '',
    };
  });
}

/** Dans un groupe, le livre dit qui s'en charge, et où il en est. */
function bookOf(ch) {
  const w = Groupe.whoOf(state, ch.id, todayKey());
  return { status: w.is === 'free' ? '' : w.is, statusWord: w.text, who: w.text };
}

/** « 5 chapitres et 6 sous-parties » : ce que contient le plan, avec ce que l'on y a rangé. */
function planSize(and = ' et ') {
  const n = state.chapters.length;
  const m = state.chapters.reduce((s, c) => s + c.subsections.length, 0);
  return `${n} ${state.group ? plural(n, 'partie', 'parties') : plural(n, 'chapitre', 'chapitres')}${m ? `${and}${m} ${plural(m, 'sous-partie', 'sous-parties')}` : ''}`;
}
function setShelfReadout(text) {
  const el = document.getElementById('shelfReadout');
  if (state.group && !text && state.chapters.length) {
    const html = Groupe.headOf(state).map(x => (x.k ? `<button type="button" class="link-btn" onclick="${x.k === 'free' ? 'openSplit()' : 'openTeam()'}">${esc(x.text)}</button>` : esc(x.text))).join(', ');
    if (el._html !== html) { el._html = html; el.innerHTML = html; }
    return;
  }
  el._html = '';
  const n = state.chapters.length;
  setText('shelfReadout', typo(text || (n ? planSize(', ').replace(/(\d) /g, '$1\u00A0') : '')));   // un nombre ne quitte pas son nom en bout de ligne
}

function renderShelf() {
  const row = document.getElementById('shelfBooks');
  const shelf = document.getElementById('shelf');
  if (!row || !shelf) return;
  const books = shelfModel();
  const slots = [...row.querySelectorAll('.book-slot')];
  // Mêmes chapitres dans le même ordre : on met à jour sur place, le surlignage monte en douceur
  const same = slots.length === books.length && slots.every((s, i) => s.querySelector('.book').dataset.book === books[i].id);
  if (same) slots.forEach((slot, i) => updateBook(slot, books[i]));
  else {
    const visible = row.offsetParent !== null;
    const intro = !_shelfShown && _loaded && visible && !calmMotion();
    row.innerHTML = shelfBooksHTML(books, { base: 146, intro }) + (state.group ? '' : '<span class="shelf-plant" id="shelfPlant"></span>');
    if (intro) requestAnimationFrame(() => requestAnimationFrame(renderShelf)); // à l'image suivante, le surlignage monte
    if (_loaded && visible) _shelfShown = true;
  }
  const today = todayKey();
  const s = myStreak();
  const idle = state.group ? 0 : idleDays(today);
  const wilted = s.count === 0 && idle >= 4;
  const plant = document.getElementById('shelfPlant');
  if (plant) {
    const key = wilted ? 'soif' : String(s.count);
    if (plant.dataset.key !== key) { plant.dataset.key = key; plant.innerHTML = plantSVG(s.count, { wilted }); }
    plant.title = plantCaption(s.count, wilted);
  }
  const spider = shelf.querySelector('.shelf-spider');
  if (idle >= 10 && !spider) shelf.insertAdjacentHTML('beforeend', spiderSVG(40));
  else if (idle < 10 && spider) spider.remove();
  if (!_shelfHover) setShelfReadout();
}

/** Survol ou focus d'un livre : son détail s'écrit au-dessus de l'étagère. Clic : on va à son chapitre. */
function initShelf() {
  const row = document.getElementById('shelfBooks');
  if (!row) return;
  const bookOf = e => (e.target && e.target.closest ? e.target.closest('.book[data-book]') : null);
  const show = e => { const b = bookOf(e); if (b) { _shelfHover = true; setShelfReadout(b.getAttribute('aria-label')); } };
  const hide = () => { _shelfHover = false; setShelfReadout(); };
  row.addEventListener('mouseover', show);
  row.addEventListener('focusin', show);
  row.addEventListener('mouseleave', hide);
  row.addEventListener('focusout', hide);
  row.addEventListener('click', e => { const b = bookOf(e); if (b) goToChapter(b.dataset.book); });
}

function goToChapter(id) {
  const card = document.getElementById('ch-' + id);
  if (!card) return;
  card.scrollIntoView({ behavior: calmMotion() ? 'auto' : 'smooth', block: 'center' });
  card.classList.remove('flash');
  void card.offsetWidth; // relance l'animation
  card.classList.add('flash');
}

function primaryAction() {
  if (!requireReady()) return;
  const go = state.group ? teamDay().go : null;
  if (go && go.do !== 'page') { teamAct(go.do, go.id); return; }
  const leaf = currentLeaf();
  if (writesFirst()) {
    // Là où l'on a écrit en dernier. Rien d'écrit ici encore : la partie en cours, à son titre si elle est vide
    if (allWritten()) setView('write', { read: true });
    else if (!leaf) setView('write', true);
    else setView('write', { last: true, or: leaf.ch.id, at: leaf.ss && !(leafPages(leaf) > 0) ? leaf.ss.id : '' });
  } else if (hasAutoDocs()) syncAll({ manual: true });
  else if (givesFirst()) giveDoc();
  else if (allWritten()) noteReading();
  else { holdHero(true); quickAdd(1); }
}

/** Tout est écrit : la journée passée à relire est notée d'un geste. */
function noteReading() {
  const snap = snapshotState();
  noteKind('relecture', todayKey());
  const s = myStreak();
  toast(`Relecture notée${s.count > 1 ? ` · ${s.count} jours de suite` : ''}`, 'success',
    { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Relecture retirée') } });
  checkDailyGoal();
}

/** Clic sur la légende du bouton : détailler la saisie, ou gérer les fichiers liés. */
function captionAction() {
  if (!requireReady()) return;
  if (_pendingReview && (_pendingReview.known || hasAutoDocs())) openPendingReview();
  else if (writerOn()) openLogModal();
  else if (hasAutoDocs()) openDocxModal();
  else openLogModal();
}

/** Chapitres chez la direction : annotés comme au stylo, avec relance possible. */
function renderReviewStrip() {
  const el = document.getElementById('reviewStrip');
  if (!el) return;
  if (state.group) { renderTeamNews(el); return; }
  el.classList.remove('up');
  const sent = state.chapters.filter(c => c.review === 'sent');
  if (!sent.length) { el.classList.add('hidden'); el.innerHTML = ''; return; }
  const today = todayKey();
  const items = sent.slice(0, 3).map(c => {
    const d = c.reviewDate ? Math.max(0, diffDays(c.reviewDate, today)) : 0;
    const since = d === 0 ? "depuis aujourd'hui" : `depuis ${d} jour${d > 1 ? 's' : ''}`;
    const ghosts = ghostLines();
    const ghost = d >= 21 && ghosts.length ? ` <span class="rv-ghost">${ghosts[d % ghosts.length]}</span>` : '';
    const btn = d >= 10 ? `<button type="button" class="link-btn" onclick="remindSupervisor('${c.id}')">Relancer</button>` : '';
    return `<div class="rv-item">${icon('send')}<span class="rv-txt"><b>${esc(trunc(c.title, 50))}</b> est ${W().reader.sentAt} ${since}.${ghost}</span>${btn}</div>`;
  }).join('');
  el.innerHTML = items + (sent.length > 3 ? `<div class="rv-more">et ${sent.length - 3} autre${sent.length - 3 > 1 ? 's' : ''}…</div>` : '');
  el.classList.remove('hidden');
}

/** Échéances conseillées pour tenir le dépôt, affichées sur chaque chapitre. */
function currentSchedule(fc) {
  const chs = state.chapters.map(c => {
    const s = chapterStats(c);
    return { id: c.id, title: c.title, remaining: c.review === 'ok' ? 0 : Math.max(0, s.tP - s.wP) };
  });
  return schedule(chs, state, todayKey(), fc);
}

function updateDueChips(fc) {
  const sch = currentSchedule(fc);
  // Un seul chapitre : sa date est celle de tout le travail, déjà affichée en haut
  const several = state.chapters.length > 1;
  const others = Object.keys(sch).length > 1;
  for (const c of state.chapters) {
    const el = document.getElementById('due-' + c.id);
    if (!el) continue;
    const k = several && !state.group && sch[c.id];              // dans un groupe, le prénom de la ligne porte sa date
    el.textContent = k ? `à finir ${others && state.introLast !== false && writeOrder(c.title) === 2 ? 'en dernier, ' : ''}pour le ${fmtDue(k)}` : '';
    if (k) el.title = `Pour ${W().dl.keep}, au rythme prévu`; else el.removeAttribute('title');
  }
}

/* ============================================================
   ÉTAPES — quelques mots au bon moment, pas de feu d'artifice
   (sauf le jour où la dernière page est écrite).
============================================================ */
/** Une belle étape se partage tout de suite, ou jamais : le geste est proposé dans le message, sans insister. */
const SHARE_ACTION = { label: 'Partager', fn: () => openShareModal() };

function checkMilestones(progress) {
  // Pas d'annonce (ni d'écriture) sur la base d'un cache local peut-être périmé :
  // on attend la confirmation du serveur (onServerSynced relance la vérification).
  if (!_serverSynced || midNumber()) return;
  // Un nombre corrigé, un plan bien plus long : le palier n'est plus passé, il se fêtera à son heure
  for (const ms of [25, 50, 75, 100]) if (state.milestones[ms] && progress < ms - 5) delete state.milestones[ms];
  const fresh = [25, 50, 75, 100].filter(ms => progress >= ms && !state.milestones[ms]);
  if (!fresh.length) return;
  for (const ms of fresh) state.milestones[ms] = true;
  saveNow();
  const top = fresh[fresh.length - 1];           // plusieurs d'un coup (un document importé) : seule la plus haute se dit
  if (state.group && !partage.since(_proj)) return;             // on vient d'entrer dans un groupe déjà avancé : rien à annoncer
  if (top === 100) launchConfetti(160);
  if (state.group) { announce(Groupe.sayStep(top), 'success', { key: 'step', duration: 9000, action: { label: 'Le dire au groupe', fn: tellGroup } }); return; }
  announce(milestoneLine(top), 'success', { key: 'step', duration: 9000, action: SHARE_ACTION });
}

/** Objectif du jour atteint, paliers de série : une seule annonce par jour. */
function checkDailyGoal() {
  if (!currentUser || !_lastForecast) return;
  const today = todayKey();
  const done = writtenOn(state, today);
  const goalKey = `jdb_goal_${scope()}_${today}`;
  const streakKey = `jdb_streak_${currentUser.uid}_${today}`;
  if (state.group) return;                 // pas d'objectif du jour ni de série dans un écrit de groupe
  const s = streak(state, today);
  const streakStep = s.includesToday && [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365].includes(s.count) && !lsGet(streakKey);
  // Un seul message de félicitations à la fois : le palier de série l'emporte sur l'objectif du jour
  // (déjà visible dans le bandeau « Aujourd'hui »).
  if (goalMet(done, _lastForecast.dailyGoal) && !lsGet(goalKey)) {
    lsSet(goalKey, '1');
    // Rien n'était écrit avant aujourd'hui : c'est la première page qu'on salue. Sur le tableau de bord, la carte dit déjà la suite.
    const first = done >= 0.95 && totals().written <= done + 0.05;
    // Le bon moment pour le dire : la phrase est prête, rien ne part sans relecture
    const tell = !first && promo.hasFeed() && promo.canShare() ? { duration: 8000, action: { label: 'Le dire à la promo', fn: () => tellPromo('Objectif du jour atteint.') } } : {};
    if (!streakStep) announce(first ? firstLine(done) : _view === 'these' ? 'Objectif du jour atteint.' : reachedLine(today), 'success', { key: 'cheer', ...tell });
  }
  if (streakStep) {
    lsSet(streakKey, '1');
    announce(streakLine(s.count), 'success', s.count >= 7 ? { key: 'cheer', duration: 9000, action: SHARE_ACTION } : { key: 'cheer', duration: 6000 });
  }
}

/** Réservé à la toute dernière page : quelques confettis aux couleurs de la maison. */
function launchConfetti(count) {
  if (calmMotion()) return;
  const colors = ['#F0AE3C', '#F3C566', '#2B5654', '#8E2F3C', '#FBF3E2'];
  for (let i = 0; i < count; i++) {
    setTimeout(() => {
      const el  = document.createElement('div');
      const sz  = Math.random() * 7 + 5;
      const dur = Math.random() * 1.8 + 2.4;
      el.style.cssText = `position:fixed;top:-14px;z-index:9999;pointer-events:none;left:${(Math.random() * 100).toFixed(1)}vw;`
        + `width:${sz.toFixed(1)}px;height:${(sz * 0.45).toFixed(1)}px;background:${colors[i % colors.length]};`;
      document.body.appendChild(el);
      el.animate(
        [{ transform: 'translateY(0) rotate(0deg)', opacity: 1 }, { transform: `translateY(105vh) rotate(${360 + Math.random() * 360}deg)`, opacity: 0.2 }],
        { duration: dur * 1000, easing: 'linear' },
      ).onfinish = () => el.remove();
    }, Math.random() * 500);
  }
}

/* ============================================================
   TOAST — message bref, avec action facultative (« Annuler »)
   opts : { key, action: { label, fn }, duration }
   Un seul à la fois : celui qui arrive prend la place du précédent, sauf si celui-ci attend un geste
   (« Annuler ») ou dit ce que devient un texte (hold) ; un message de même « key » remplace toujours le sien. Et un seul « Annuler » : celui
   du dernier geste, sinon on déferait l'avant-dernier et le dernier avec.
============================================================ */
function toast(msg, type, opts = {}) {
  const box = document.getElementById('toastBox');
  const back = !!opts.action && opts.action.label === 'Annuler';
  box.querySelectorAll('.toast').forEach(e => {
    if (!((opts.key && e.dataset.key === opts.key) || (!e.querySelector('.toast-act') && !e.dataset.hold) || (back && e.dataset.back))) return;
    e.remove();
    // Une nouvelle à peine affichée, chassée par le message du geste qui l'a provoquée : elle reprend sa place dans la file
    if (e._news && !opts.news && performance.now() - e._news.at < 500) { _news.unshift(e._news.n); clearTimeout(_newsT); _newsT = setTimeout(tellNext, 900); }
  });
  // Éditeur en plein écran : le message se pose en haut, loin de la ligne que l'on écrit ; en bas tant qu'une question y est affichée
  const ask = document.getElementById('wrBanner');
  box.classList.toggle('low', !!ask && ask.getBoundingClientRect().bottom > 60 + (window.visualViewport ? window.visualViewport.offsetTop : 0));
  const el = document.createElement('div');
  el.className = 'toast ' + (type || '');
  el.setAttribute('role', 'status');
  if (opts.key) el.dataset.key = opts.key;
  if (opts.undo) el.dataset.undo = '1';
  if (back) el.dataset.back = '1';
  if (opts.hold) el.dataset.hold = '1';
  if (opts.news) el.dataset.news = '1';
  if (type === 'success' || type === 'warn') el.insertAdjacentHTML('afterbegin', icon(type === 'warn' ? 'alert' : 'check'));
  const span = document.createElement('span');
  span.textContent = typo(msg); // pas de « : » ni de « ? » rejeté seul à la ligne
  el.appendChild(span);
  if (opts.action) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-act';
    b.textContent = opts.action.label;
    b.onclick = () => { el.remove(); opts.action.fn(); };
    el.appendChild(b);
  }
  box.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, opts.duration || (opts.action ? 7000 : 3200));
  return el;
}

/**
 * Une nouvelle que personne n'a demandée (étape franchie, encouragement reçu, promo ouverte) : elle attend son tour.
 * Jamais deux à la fois, jamais par-dessus une fenêtre ni pendant que l'on écrit en plein écran sur un téléphone.
 * Elle peut donc attendre longtemps : opts.until dit jusqu'à quand elle est vraie (un salon qui s'ouvre), après quoi elle
 * ne se dit plus ; et msg peut être une fonction, qui la formule au moment où elle s'affiche (« dans 4 min »).
 * Quand elle vient de quelqu'un, opts.card (ou une fonction) : { face, name, text } ; voir newsCard. msg ne sert alors à rien.
 */
const _news = [];
let _newsT = null;
function announce(msg, type, opts = {}) {
  const same = opts.key ? _news.findIndex(n => n.opts.key === opts.key) : -1;
  if (same >= 0) _news.splice(same, 1);
  _news.push({ msg, type, opts });
  tellNext();
}
function tellNext() {
  clearTimeout(_newsT);
  for (let i = _news.length - 1; i >= 0; i--) if (_news[i].opts.until <= Date.now()) _news.splice(i, 1);
  if (!_news.length) return;
  const busy = document.querySelector('#toastBox .toast, #newsBox .knock, .modal-overlay:not(.hidden)') || document.documentElement.classList.contains('wr-full');
  if (!busy) {
    const n = _news.shift();
    const now = x => (typeof x === 'function' ? x() : x);
    if (n.opts.card) newsCard(now(n.opts.card), n.opts);
    else toast(now(n.msg), n.type, { ...n.opts, news: true })._news = { n, at: performance.now() };
  }
  if (_news.length) _newsT = setTimeout(tellNext, 900);
}
/**
 * Quelqu'un ouvre un salon, un rendez-vous approche, un encouragement arrive : une carte claire, en haut de l'écran, avec un
 * visage. Rien à voir avec les messages sombres du bas, qui répondent à un geste : elle ne couvre aucun bouton, se ferme d'une
 * croix (opts.close : ce que cela veut dire de plus) et s'en va d'elle-même.
 */
function newsCard({ face, name, text }, opts) {
  const el = document.createElement('div');
  el.className = 'knock';
  el.setAttribute('role', 'status');
  if (opts.key) el.dataset.key = opts.key;
  const [label, title] = opts.close ? ['Fermer pour aujourd\'hui', ' title="Fermer pour aujourd\'hui"'] : ['Fermer', ''];
  el.innerHTML = `${face}<p class="knock-t"><b>${esc(typo(name))}</b> <span>${esc(typo(text))}</span></p>${opts.action ? `<button type="button" class="btn btn-primary btn-sm">${esc(typo(opts.action.label))}</button>` : ''}
    <button type="button" class="tp-x" aria-label="${label}"${title}>${icon('x', 'ic-sm')}</button>`;
  const [x, go] = [...el.querySelectorAll('button')].reverse();
  x.onclick = () => { el.remove(); if (opts.close) opts.close(); };
  if (go) go.onclick = () => { el.remove(); opts.action.fn(); };
  document.getElementById('newsBox').replaceChildren(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, opts.duration || 8000);
}
/** Une nouvelle qui n'est plus vraie (le document a été relu, la lecture annulée) ne se dit plus. */
function unsay(...keys) {
  for (let i = _news.length - 1; i >= 0; i--) if (keys.includes(_news[i].opts.key)) _news.splice(i, 1);
  for (const el of document.querySelectorAll('#toastBox .toast[data-news], #newsBox .knock')) if (keys.includes(el.dataset.key)) el.remove();
}
/** Le bravo que le geste en cours vient de provoquer : son propre message le dit, une seule bulle suffit. '' s'il n'y en a pas, ou s'il a un bouton. */
function takeCheer() {
  const el = document.querySelector('#toastBox .toast[data-news][data-key="cheer"]');
  if (!el || !el._news || el._news.n.opts.action || performance.now() - el._news.at > 500) return '';
  el.remove();
  return el._news.n.msg;
}

/** Charge une bibliothèque du site à la demande (image de partage). */
function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => resolve();
    s.onerror = () => { s.remove(); reject(new Error('script')); };
    document.head.appendChild(s);
  });
}

/* ============================================================
   TABLE DES MATIÈRES — rendu complet
============================================================ */
function render() {
  _shownDay = todayKey();
  applyWork();
  renderChapters();
  renderSetupBanner();
  updateDashboard();
  initSortable(); // must come after renderChapters() so DOM elements exist
  agenda.render();
  defis.render();
  projects.render();
  document.body.classList.toggle('in-group', !!state.group);
  equipe.render();
  fitTitle();
  // L'éditeur ouvert suit l'état de l'appli (plan renommé, réglage changé sur un autre appareil)
  if (_view === 'write') followWriter();
}

/* ============================================================
   L'ARRIVÉE — une question par écran : ce qu'on écrit, où l'on en
   est, puis son plan. L'échéance se demande ensuite, en haut du
   tableau de bord. Rien n'est choisi à la place de la personne.
============================================================ */
const START_HASH = '#debut';   // une étape de l'arrivée : « Retour » ramène à la question d'avant
let _start = '';               // '' : la question en cours ; 'work' : revenir au type d'écrit ; 'plan' : taper son plan ; 'model' : choisir un modèle

const planBlank = () => blankPlan(state.chapters);

function startStep(step) {
  if (!step && location.hash === START_HASH) { history.back(); return; }     // goPlace ramène la question d'avant
  _start = step;
  notePlace(step ? START_HASH : '', !!step);
  showStart();
}
/** L'écran a changé : il se lit depuis le haut, et la lecture reprend à la question. */
function showStart() {
  renderChapters();
  window.scrollTo(0, 0);
  const h = document.querySelector('.onboarding h3');
  if (h) h.focus({ preventScroll: true });
}

/** Le plan existe : on arrive en haut du tableau de bord, là où se pose la question de la date. */
function planReady(opts) {
  _start = '';
  _obPlan = '';
  startSetup();
  saveNow();
  render();
  window.scrollTo(0, 0);
  if (location.hash === START_HASH) history.back();
  toast(`${state.group ? 'Notre' : 'Votre'} plan est prêt : ${planSize()}, ${fmtInt(totals().total)} pages.`, 'success', opts);
}

/** Ce qu'on écrit : les mots, les modèles et l'échéance en dépendent. Rien n'est choisi d'avance. */
const workTiles = () => `
        <div class="ob-tiles" role="group" aria-label="Ce que vous écrivez">${WORK_TYPES.map(t => `
          <button type="button" class="ob-work-btn${state.workType === t ? ' on' : ''}" aria-pressed="${state.workType === t}" onclick="setWork('${t}')"><img src="photos/${t}-t.webp" alt="" width="480" height="360" decoding="async"><span>${esc(wordsFor(t).label)}</span></button>`).join('')}${teams() ? `
          <button type="button" class="ob-work-btn" onclick="openGroup()"><img src="photos/promo-t.webp" alt="" width="480" height="360" decoding="async"><span>Un travail de groupe</span></button>` : ''}
        </div>${teams() ? `
        <p class="ob-code">On vous a envoyé un code de groupe&nbsp;? <button type="button" class="link-btn" onclick="openGroup('code')">Le rejoindre</button></p>` : ''}`;
/** Les écrits de groupe sont ouverts : la base les accepte (les règles sont posées). */
const teams = () => equipe.ready();

function startHTML() {
  const back = `<button type="button" class="link-btn ob-back" onclick="startStep('')">${icon('chevron-left', 'ic-sm')}Retour</button>`;
  const page = (title, lead, body, first = '') => `<div class="empty-state onboarding">${first}
        <h3 tabindex="-1">${title}</h3>
        <p class="ob-lead">${lead}</p>${body}
      </div>`;
  const team = state.group, part = team ? 'partie' : 'chapitre';
  // 1. Ce qu'on écrit
  if (!team && (!state.workType || _start === 'work')) return page('Qu\'écrivez-vous&nbsp;?', promo.salon.pending() ? 'Une question, et votre invitation s\'ouvre.' : 'Deux questions, et c\'est prêt.', workTiles());
  const total = `<div class="ob-total"><label for="obTotal">Quelle longueur en tout, à peu près&nbsp;? <span class="opt">(facultatif)</span></label>
          <span><input type="number" id="obTotal" min="1" inputmode="numeric" placeholder="${_start === 'model' || _obTyped.unit !== 'pages' ? '' : likelyTotal(state.workType)}" value="${_obTyped.n || ''}" oninput="keepObTotal()" aria-describedby="obSays">
          <select id="obUnit" aria-label="En pages, en mots ou en signes" onchange="keepObTotal()">${unitOptions(_obTyped.unit)}</select></span>
          <span class="form-hint" id="obSays">${unitSays(_obTyped.n, _obTyped.unit)}</span></div>`;
  const models = templatesFor(state.workType);
  // 2 bis. Son plan, collé ou tapé
  if (_start === 'plan') return page(team ? 'Notre plan' : 'Votre plan', `Collez-le ou tapez-le, une ligne par ${part}.`, `
        <div id="obType">
          <textarea id="planText" class="form-control" rows="8" aria-label="${team ? 'Notre' : 'Votre'} plan, une ligne par ${part}" aria-describedby="planHint" spellcheck="true"
            onkeydown="planKey(event)" oninput="planTyped(event)" onpaste="handlePlanPaste(event, true)"
            placeholder="${esc([...models[0].chapters.slice(0, 2).map(c => c.title), '   Une sous-partie', '   Une autre', ...models[0].chapters.slice(2, 4).map(c => c.title)].join('\n'))}">${esc(_obPlan)}</textarea>
          <p class="ob-indent"><button type="button" class="btn btn-neutral btn-sm" onpointerdown="event.preventDefault()" onmousedown="event.preventDefault()" onclick="planIndent()">${icon('indent', 'ic-sm')}Sous-partie</button>
            <span class="form-hint" id="planHint">Décale la ligne où vous êtes. <span class="with-keys">Au clavier&nbsp;: Tab (Échap, puis Tab, pour sortir du champ).</span></span></p>
          ${total}
          <button type="button" class="btn btn-primary btn-lg" onclick="createPlanFromText()">Créer ${team ? 'notre' : 'mon'} plan</button>
        </div>`, back);
  // 2 ter. Un modèle : on voit ce qu'il contient avant de le prendre
  if (_start === 'model') return page('Choisissez un modèle', `Vous pourrez renommer, ajouter et retirer des ${part}s.`, `
        ${total}
        <div class="ob-paths ob-choices">${models.map(t => `
          <button type="button" class="ob-path" onclick="applyTemplate(${t.index})">
            <b>${esc(t.short)}</b><small data-tpl="${t.index}">${templateSize(t)}</small>
            <span>${t.chapters.map(c => esc(c.title)).join(' · ')}</span>
          </button>`).join('')}
        </div>`, back);
  // 2. Où l'on en est : quatre départs, à égalité
  const type = workOf(state.workType);
  const list = models.map((t, i) => (i ? t.short.charAt(0).toLowerCase() + t.short.slice(1) : t.short));
  const path = (cls, ico, act, title, text) => `
          <button type="button" class="ob-path ${cls}" onclick="${act}">${icon(ico)}<b>${title}</b><span>${text}</span></button>`;
  const usual = `${esc(list.length > 1 ? `${list.slice(0, -1).join(', ')} ou ${list[list.length - 1]}` : list[0])}&nbsp;: des modèles à adapter.`;
  // À plusieurs : le plan vaut pour tout le monde, et chaque partie aura ensuite un prénom
  if (team) return page('Quel est votre plan&nbsp;?', `Il vaut pour tout le groupe. Chaque partie aura ensuite un prénom et une date. <button type="button" class="link-btn" onclick="openTeam()">Voir le groupe</button>`, `
        <div class="ob-paths">${path('ob-plan', 'list-ul', 'startStep(\'plan\')', 'Nous avons déjà un plan', 'Collez-le ou tapez-le, une ligne par partie.')
          + path('ob-drop', 'link', 'openDocxModal()', 'Nous avons déjà un document', 'Collez son lien&nbsp;: ses parties et leurs pages se remplissent ici toutes seules.')
          + path('ob-model', 'layout', 'startStep(\'model\')', 'Il nous faut un plan', usual)}
        </div>`);
  return page('Où en êtes-vous&nbsp;?', `Vous écrivez ${type === 'autre' ? 'un texte au long cours' : esc(wordsFor(type).label.toLowerCase())}. <button type="button" class="link-btn" onclick="startStep('work')">Changer</button>`, `
        <div class="ob-paths">${path('ob-drop', 'upload', 'openDocxModal()', 'J\'ai déjà un document', 'Word, Google Docs, PDF… Continuez d\'y écrire&nbsp;: vos chapitres et vos pages se remplissent ici tout seuls.')
          + path('ob-plan', 'list-ul', 'startStep(\'plan\')', 'J\'ai déjà un plan', 'Collez-le ou tapez-le, une ligne par chapitre.')
          + path('ob-model', 'layout', 'startStep(\'model\')', 'Il me faut un plan', usual)
          + path('ob-here', 'pencil', 'setView(\'write\')', 'Je veux écrire ici', 'L\'éditeur du Journal s\'ouvre sur une page blanche. Un texte commencé dans Word s\'y importe aussi.')}
        </div>${teams() ? '<p class="ob-code">Vous êtes plusieurs&nbsp;? <button type="button" class="link-btn" onclick="openGroup()">Créer un groupe</button></p>' : ''}`);
}

/** « 6 chapitres, 100 pages » (« 6 parties » dans un groupe) : le total annoncé par la personne l'emporte sur celui du modèle. */
function templateSize(t) {
  const n = t.chapters.length;
  return `${n} ${state.group ? 'parties' : 'chapitres'}, ${fmtInt(_obTotal ? Math.max(n, _obTotal) : t.chapters.reduce((s, c) => s + c.targetPages, 0))}&nbsp;pages`;
}

function renderChapters() {
  const c = document.getElementById('chaptersContainer');
  const empty = planBlank();
  const addRow = document.getElementById('addChapterRow');
  if (addRow) addRow.classList.toggle('hidden', empty);
  // Sans plan, la page de titre n'a rien à dire : on laisse toute la place au démarrage
  const arrived = !empty && document.body.classList.contains('empty-plan') && _view === 'these';
  document.body.classList.toggle('empty-plan', empty);
  if (arrived) window.scrollTo(0, 0);        // le plan vient d'être fait : on commence par le haut du tableau de bord
  updateWordButton();
  // Le plan qu'on tape ne se perd pas : ni sur « Retour », ni quand l'écran se redessine
  const typed = empty && document.getElementById('planText');
  if (typed) _obPlan = typed.value;
  if (empty) { c.innerHTML = startHTML(); return; }
  c.innerHTML = state.chapters.map(ch => buildChapterHTML(ch)).join('');
}

/** Un champ de pages suit la longueur de son nombre (« 6 / 20 p. » comme « 41,5 / 120 p. »). */
function fitNum(input) { input.style.setProperty('--c', Math.max(1, String(input.value).length)); }

/** Le − et le + d'une ligne du plan. call : la fonction et la partie visée, « stepPages('id' ». */
const stepHTML = call => `<button type="button" class="pg-btn" onclick="event.stopPropagation(); ${call},-1)" aria-label="Une page de moins" title="Une page de moins">−</button>
      <button type="button" class="pg-btn plus" onclick="event.stopPropagation(); ${call},1)" aria-label="Une page de plus" title="Une page de plus">+</button>`;

/** Pages rédigées / objectif d'une partie : − et + pour aller vite, saisie directe possible. */
function pagesCtlHTML(leafId, chId, ssId, written, target) {
  const onW = ssId ? `updateWritten('${chId}','${ssId}',this.value)` : `updateChWritten('${chId}',this.value)`;
  const onT = ssId ? `updateTarget('${chId}','${ssId}',this.value)` : `updateChTarget('${chId}',this.value)`;
  const size = v => `style="--c:${String(v).length}"`;
  const w = pagesField(written);
  return `<span class="pages-ctl" onclick="event.stopPropagation(); pagesTap(event)">
      ${whoHTML(leafId)}${stepHTML(`stepPages('${leafId}'`)}
      <input type="text" class="pages-input" id="win-${leafId}" ${size(w)} value="${w}" inputmode="decimal" autocomplete="off" enterkeyhint="done" onkeydown="numKey(event)"
             onfocus="pagesFocus(this)" onblur="pagesBlur(this)" onchange="pagesDone('${leafId}')" oninput="if(pagesOk(this)){${onW}}" title="Pages rédigées" aria-label="Pages rédigées" />
      <span class="pg-sep">/</span>
      <input type="number" class="target-input" ${size(target || 0)} value="${target || 0}" min="1" inputmode="numeric" enterkeyhint="done" onkeydown="numKey(event)"
             onfocus="aimFocus('${leafId}')" onblur="aimBlur(this,'${leafId}')" onchange="aimDone('${leafId}')" oninput="if(this.value){${onT}}" title="Objectif de pages (modifiable)" aria-label="Objectif de pages" />
      <span class="pg-unit">p.</span>
    </span>`;
}

/** Un nombre de pages tel qu'on le tape et qu'on le lit : « 12,5 ». */
const pagesField = v => String(tenth(v || 0)).replace('.', ',');
/** Pendant la frappe : rien que des chiffres et une virgule, ou « 400 mots » ; un champ vidé n'efface rien, on attend la suite. */
function pagesOk(el) {
  const clean = /\d( | ?[a-zé].*)$/i.test(el.value) ? el.value : el.value.replace('.', ',').replace(/[^\d,]/g, '').replace(/(,\d?).*$/, '$1');
  if (clean !== el.value) el.value = clean;
  fitNum(el);
  return /\d/.test(clean);
}
function pagesFocus(el) {
  const leaf = leafSections().find(l => 'win-' + l.id === el.id);
  if (leaf) startTyping(leaf);
}
function pagesBlur(el) {
  const leaf = leafSections().find(l => 'win-' + l.id === el.id);
  if (leaf) { el.value = pagesField((leaf.ss || leaf.ch).writtenPages); fitNum(el); }
  numLeft();
}
/** Entrée valide le nombre et referme le champ : retouché, il se retape en entier, sans rien ajouter à ce qu'on vient d'écrire. */
function numKey(e) { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } }
/** Un nombre du plan est en train d'être tapé : « 1 », puis « 15 ». Rien n'est à fêter avant qu'on ait quitté le champ. */
const midNumber = () => !!document.activeElement && document.activeElement.matches('.pages-ctl input');
function numLeft() {
  const t = totals();
  checkMilestones(percent(t.written, t.total));
  if (!inSetup()) checkDailyGoal();
}

/* Les pages prévues d'une ligne changent le total : on le dit. S'il compte déjà pour quelqu'un (une date, des pages écrites), il se remet d'un
   geste, comme dans « Modifier mon plan ». Plusieurs lignes d'affilée : c'est le total d'avant la première qu'on propose de garder. */
let _aim = null;       // pendant la frappe : { id, total, snap }
let _aims = null;      // les lignes qu'on vient de changer : { total, now, ids, at }
function aimFocus(leafId) { _aim = { id: leafId, total: Math.round(totals().total), snap: snapshotState() }; }
function aimBlur(el, leafId) {
  const leaf = leafById(leafId);
  if (leaf) { el.value = Math.round((leaf.ss || leaf.ch).targetPages || 0); fitNum(el); }
  numLeft();
}
function aimDone(leafId) {
  const was = _aim;
  _aim = null;
  const total = Math.round(totals().total);
  if (!was || was.id !== leafId || total === was.total) return;
  const on = _aims && _aims.now === was.total && Date.now() - _aims.at < 180000 ? _aims : { total: was.total, ids: [] };
  _aims = { total: on.total, ids: [...on.ids, leafId], now: total, at: Date.now() };
  const { total: first, ids } = _aims;
  const d = total - first;
  if (!d) { _aims = null; return; }
  const back = chapters => Plan.fitTotal(chapters, toPlan(first, chapters), ids).ok;
  const can = (!!state.deadline || writtenPages() >= 0.05) && back(JSON.parse(JSON.stringify(state.chapters)));
  toast(`${fmtInt(total)} ${pageWord(total)} en tout, ${fmtInt(Math.abs(d))} de ${d > 0 ? 'plus' : 'moins'}.`, '', { key: 'aim', undo: true, duration: 9000,
    action: !can ? { label: 'Annuler', fn: () => restoreSnapshot(was.snap, 'Objectif rétabli') } : {
      label: `Garder ${fmtInt(first)} ${pageWord(first)}`,
      fn() {
        const snap = snapshotState();
        _aims = null;
        if (!back(state.chapters)) return;
        saveNow();
        render();
        toast(`${fmtInt(first)} ${pageWord(first)} en tout, comme avant : ce qui reste à écrire se partage la différence.`, 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'C\'est annulé.') } });
      },
    } });
}

/** Toucher « / » ou « p. » ouvre le nombre voisin : un chiffre seul est une cible étroite pour un doigt. */
function pagesTap(e) {
  if (e.target.matches('.pg-sep, .pg-unit')) { e.target.previousElementSibling.focus(); return; }
  if (e.target !== e.currentTarget) return;
  // Juste à côté d'un nombre : c'est lui qu'on visait
  const far = el => { const r = el.getBoundingClientRect(); return Math.max(0, r.left - e.clientX, e.clientX - r.right); };
  const [near] = [...e.currentTarget.querySelectorAll('.pages-input, .target-input')].map(el => [el, far(el)]).filter(x => x[1] <= 24).sort((a, b) => a[1] - b[1]);
  if (near) near[0].focus();
}

/** Annotation de statut, comme une mention portée au stylo dans la marge. */
function badgeHTML(ch) {
  if (!ch.review || state.group) return '';
  const d = ch.reviewDate ? Math.max(0, diffDays(ch.reviewDate, todayKey())) : 0;
  const txt = ch.review === 'sent' ? `${W().reader.sentAt}${d ? ` depuis ${d} j` : ''}`
    : ch.review === 'revise' ? 'à corriger' : 'validé';
  const ico = { sent: 'send', revise: 'pencil', ok: 'check' }[ch.review];
  return `<button type="button" class="chip ch-badge st-${ch.review}" title="Changer le statut"
            onclick="event.stopPropagation(); openPlanEdit('${ch.id}')">${icon(ico)}${txt}</button>`;
}

/** Le total d'un chapitre à sous-parties : « 24 / 70 p. ». Les pages s'additionnent ; l'objectif se touche, et se partage entre elles. */
const chPagesHTML = (ch, w, t) => `<button type="button" class="ch-written" title="Noter les pages de ses sous-parties" aria-label="${fmt1(w)} ${pageWord(w)} : noter celles de ses sous-parties"
  onclick="event.stopPropagation(); openSubs('${ch.id}')">${fmt1(w)}</button> / <button type="button" class="ch-total" title="Changer l'objectif de ${state.group ? 'cette partie' : 'ce chapitre'}" aria-label="Objectif : ${fmt1(t)} pages, à modifier"
  onclick="event.stopPropagation(); askTotal('${ch.id}')">${fmt1(t)}</button> p.`;

/** Le titre d'une partie, changé sur place. Il prend les lignes qu'il lui faut : un nom coupé ne dit plus de quoi il s'agit. */
const titleField = (title, save, label) => `<span class="title-box" data-v="${esc(title)}" onclick="event.stopPropagation()"><textarea class="editable" rows="1" maxlength="300" autocomplete="off" enterkeyhint="done"
          oninput="this.parentNode.dataset.v=this.value" onblur="${save}"
          onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur()}" title="Cliquez pour modifier" aria-label="${label}">${esc(title)}</textarea></span>`;
/** La poignée se glisse à la souris ; un simple clic ouvre la partie dans « Modifier mon plan », où « Monter » et « Descendre » font la même chose. */
const gripHTML = (cls, id) => `<span class="${cls}" onclick="event.stopPropagation(); openPlanEdit('${id}')" title="Glisser pour déplacer" aria-hidden="true">${icon('grip')}</span>`;

function buildChapterHTML(ch) {
  const { tP, wP, prog } = chapterStats(ch);
  const isDone   = prog >= 100;
  const hasS     = ch.subsections.length > 0;
  const showBody = hasS ? ch.expanded !== false : _addOpen.has(ch.id);
  // Les pages se règlent sur la ligne, sans rien déplier. Chapitre découpé : elles vont à sa sous-partie en cours
  const pages = hasS
    ? `<span class="pages-ctl">
      ${whoHTML(ch.id)}${stepHTML(`stepChapter('${ch.id}'`)}
      <span class="ch-pages-txt">${chPagesHTML(ch, wP, tP)}</span>
    </span>`
    : pagesCtlHTML(ch.id, ch.id, '', wP, tP);
  return `
<div class="chapter-card${isDone ? ' completed' : ''}${showBody ? ' expanded' : ''}${hasS ? ' has-subs' : ' leaf'}" id="ch-${ch.id}">
  <div class="chapter-header"${hasS ? ` onclick="toggleChapter('${ch.id}')"` : ''}>
    ${gripHTML('ch-drag-handle', ch.id)}
    <div class="toc-main">
      <div class="toc-line">
        ${hasS ? `<button type="button" class="ch-arrow" aria-expanded="${showBody}" aria-label="Montrer les sous-parties de ce chapitre"
                onclick="event.stopPropagation(); toggleChapter('${ch.id}')">${icon('chevron-right')}</button>` : ''}
        ${titleField(ch.title, `updateChTitle('${ch.id}',this.value)`, 'Titre du chapitre')}
        ${pages}
        <span class="ch-pct${isDone ? ' done' : ''}">${prog}\u00A0%</span>
      </div>
      <div class="toc-meta"><span class="ch-badge-slot" id="bd-${ch.id}">${badgeHTML(ch)}</span><span class="due-chip" id="due-${ch.id}"></span></div>
      <div class="meter"><div class="meter-fill ch-progress-fill${isDone ? ' done' : ''}" style="width:${prog}%"></div></div>
    </div>
    ${usesWriter() ? `<button type="button" class="btn-more btn-text" aria-label="Ouvrir le texte de ce chapitre" title="Ouvrir son texte"
            onclick="event.stopPropagation(); openText('${ch.id}')">${icon('pencil')}</button>` : ''}
    <button type="button" class="btn-more" aria-label="Modifier ce chapitre" title="Modifier : titre, pages prévues, place, relecture, suppression"
            onclick="event.stopPropagation(); openPlanEdit('${ch.id}')">${icon('more')}</button>
  </div>
  <div class="chapter-body">
    ${hasS ? `<div class="ss-list" id="ssl-${ch.id}">${ch.subsections.map(ss => buildSsHTML(ss, ch.id)).join('')}</div>` : ''}
    <div class="add-row sub">
      ${icon('plus')}
      <input type="text" class="add-input" maxlength="300" placeholder="Ajouter une sous-partie" aria-label="Nouvelle sous-partie"
             onkeydown="if(event.key==='Enter')addSsInline('${ch.id}',this)" />
      <button type="button" class="add-btn" onclick="addSsInline('${ch.id}',this.previousElementSibling)">Ajouter</button>
    </div>
  </div>
</div>`;
}

function buildSsHTML(ss, chId) {
  const prog   = ssProgress(ss);
  const isDone = prog >= 100;
  return `
<div class="subsection" id="ss-${ss.id}">
  ${gripHTML('ss-drag-handle', ss.id)}
  <div class="toc-main">
    <div class="toc-line">
      ${titleField(ss.title, `updateSsTitle('${chId}','${ss.id}',this.value)`, 'Titre de la sous-partie')}
      ${pagesCtlHTML(ss.id, chId, ss.id, ss.writtenPages, aimIn(findCh(chId), ss))}
      <span class="prog-pct${isDone ? ' done' : ''}" id="pct-${ss.id}">${prog}\u00A0%</span>
    </div>
    <div class="meter"><div class="meter-fill${isDone ? ' done' : ''}" id="bar-${ss.id}" style="width:${prog}%"></div></div>
  </div>
  <button type="button" class="btn-more" title="Modifier : titre, pages prévues, place, suppression" aria-label="Modifier cette sous-partie" onclick="openPlanEdit('${ss.id}')">${icon('more')}</button>
</div>`;
}

/* ============================================================
   JOURNAL — calendrier de régularité et notes
============================================================ */
let _journalRaf = 0;

/** Le journal a changé : l'agenda, s'il est à l'écran, se redessine à l'image suivante. */
function scheduleJournalRender() {
  cancelAnimationFrame(_journalRaf);
  _journalRaf = requestAnimationFrame(() => { agenda.render(); defis.render(); });
}

/** Le ton d'une case : moins d'une demi-page, moins d'une page, moins de deux, deux et plus. Le même nombre a la même couleur tous les jours. */
function heatLevel(p, note) {
  const n = Math.round(p * 10) / 10;
  return n >= 2 ? 4 : n >= 1 ? 3 : n >= 0.5 ? 2 : n > 0 || note ? 1 : 0;
}

/**
 * Le calendrier d'une fiche de la promo : une colonne par semaine, du lundi au dimanche. heat : { jour : pages }.
 * Dessiné en SVG : il garde ses proportions quelle que soit la largeur disponible.
 */
function heatmapHTML(heat, weeks) {
  const today = todayKey();
  const start = addDays(mondayOf(today), -7 * (weeks - 1));
  const C = 11;        // côté d'une case
  const P = C + 2;     // pas (case + espace)
  let cells = '';
  let months = '';
  let lastMonth = -1;
  for (let w = 0; w < weeks; w++) {
    const monday = addDays(start, 7 * w);
    const m = parseDay(monday).getMonth();
    // Le mois qui n'a qu'une ou deux semaines au bord gauche cède la place au suivant (« juinjuil. »)
    const cut = w === 0 && parseDay(addDays(monday, 14)).getMonth() !== m;
    months += `<span>${m !== lastMonth && !cut ? MONTHS_SHORT[m] : ''}</span>`;
    lastMonth = m;
    for (let d = 0; d < 7; d++) {
      const k = addDays(monday, d);
      if (k > today) continue;
      const p = pagesOn(heat, k);
      cells += `<rect class="hm l${heatLevel(p)}${k === today ? ' today' : ''}" x="${w * P}" y="${d * P}" width="${C}" height="${C}" rx="2.5"><title>${fmtDateLong(k)} : ${p > 0 ? `${fmt1(p)} p.` : 'rien'}</title></rect>`;
    }
  }
  return `<div class="hm-months" style="grid-template-columns:repeat(${weeks},1fr)">${months}</div>`
    + `<svg class="hm-grid" viewBox="-1 -1 ${weeks * P} ${7 * P}" role="img" aria-label="Calendrier de régularité des ${weeks} dernières semaines">${cells}</svg>`;
}

function deleteNote(k, i) {
  const arr = state.journal[k];
  if (!arr || !arr[i]) return;
  const snap = snapshotState();
  const copy = arr.map(e => ({ ...e }));
  const wasKind = copy[i].k;
  if (copy[i].p) { copy[i].n = ''; copy[i].m = 0; delete copy[i].k; }
  else copy.splice(i, 1);
  state.journal[k] = copy;
  saveNow();
  updateDashboard();
  agenda.render();
  defis.render();
  toast(wasKind === 'joker' ? 'Joker repris.' : wasKind ? 'Journée retirée du journal.' : 'Note supprimée (les pages restent comptées).', '',
    { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Note rétablie.') } });
}

/* ============================================================
   LE PLAN — chapitres et sous-parties
   Tout se fait sur place : titres modifiables, ajout par une
   simple ligne de saisie, suppression annulable.
============================================================ */
const _addOpen = new Set(); // chapitres sans sous-partie dont la ligne d'ajout est ouverte

function toggleChapter(id) {
  const ch = findCh(id);
  if (!ch) return;
  ch.expanded = ch.expanded === false;
  saveDebounced();
  const card = document.getElementById('ch-' + id);
  if (!card) return;
  card.classList.toggle('expanded', ch.expanded);
  const arrow = card.querySelector('.ch-arrow');
  if (arrow) arrow.setAttribute('aria-expanded', String(ch.expanded));
}

/** Les pages d'un chapitre découpé se notent dans ses sous-parties : toucher son chiffre y mène, prêt à écrire. */
function openSubs(id) {
  const ch = findCh(id);
  if (!ch || !ch.subsections.length) return;
  if (ch.expanded === false) toggleChapter(id);
  const cur = currentLeaf();
  const ss = ch.subsections.find(s => cur && s.id === cur.id) || ch.subsections.find(s => ssProgress(s) < 100) || ch.subsections[0];
  const field = document.getElementById('win-' + ss.id);
  if (field) field.focus();
}

/** Moyenne des objectifs existants, pour proposer un objectif plausible à une nouvelle partie. */
function avgTarget(list, fallback) {
  const v = list.filter(x => x > 0);
  return v.length ? Math.max(1, Math.round(v.reduce((a, b) => a + b, 0) / v.length)) : fallback;
}

/** Restaure un état antérieur (bouton « Annuler »). Dans un écrit de groupe, seul mon geste se défait : ce que les autres ont fait depuis reste. */
function restoreSnapshot(snapshot, msg) {
  let kept = 0;
  if (typeof snapshot === 'string') adopt(JSON.parse(snapshot));
  else {
    const back = partage.undo(snapshot);
    if (!back) return;
    kept = back.kept;
    adopt(back.flat);
  }
  syncTitleInput();
  saveNow(true);
  render();
  if (kept) toast('Annulé, sauf ce que quelqu\'un d\'autre a changé depuis.', '');
  else if (msg) toast(msg, '');
}
const snapshotState = () => (state.group ? partage.mark(_proj, JSON.stringify(serializeState())) : JSON.stringify(serializeState()));

function addChapterInline() {
  if (!requireReady()) return;
  const input = document.getElementById('addChapterInput');
  const title = input.value.replace(/\s+/g, ' ').trim();
  if (!title) { input.focus(); return; }
  if (loneLink(title)) { input.value = ''; takeDocument('', title); return; }
  const snap = snapshotState();
  const was = totals().total;
  const at = Plan.usualPlace(state.chapters, title);
  if (!Plan.add(state.chapters, { id: uid(), title, target: likelyPages() }, { index: at }).ok) return;
  const next = state.chapters[at + 1];
  input.value = '';
  saveNow();
  render();
  document.getElementById('addChapterInput').focus();
  planGrew(`« ${trunc(title, 40)} » ajouté${state.group ? 'e' : ''}${next ? ` avant « ${trunc(next.title, 40)} »` : ''}.`, was, snap);
}
/** Le plan s'est allongé d'ici : on dit où, et de combien. Un total ne grossit pas sans un mot. */
function planGrew(what, was, snap, undone = 'Ajout annulé') {
  const total = totals().total;
  const more = total - was;
  toast(typo(`${what}${more > 0 ? ` ${fmtInt(more)} ${pageWord(more)} de plus au plan, ${fmtInt(total)} en tout.` : ''}`), '',
    { undo: true, duration: 7000, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, undone) } });
}

/** Un plan tient en quelques mots par ligne ; plusieurs centaines de mots en paragraphes, c'est un document. */
function looksLikeDocument(text) {
  const counts = String(text).split(/\r?\n/).filter(l => l.trim()).map(l => l.trim().split(/\s+/).length);
  const total = counts.reduce((a, b) => a + b, 0);
  return total >= 300 && (total / Math.max(1, counts.length) > 12 || Math.max(...counts) > 60);
}

/** Ce qu'on a mis à la place d'un titre ou d'un plan est le document lui-même, ou son lien. */
const isDocument = text => looksLikeDocument(text) || !!loneLink(text);
/** On le lit comme tel : ses titres, ses pages. Un lien s'ouvre dans la fenêtre du document, qui dit ce qui manque pour le lire. */
function takeDocument(html, text) {
  const link = loneLink(text);
  if (!link) { importPasted(html, text); return; }
  if (!requireReady()) return;
  openDocxModal();
  document.getElementById('gdocUrl').value = link;
  linkDocument(link);
}

/** Collage dans le champ « ajouter un chapitre » (plusieurs lignes : tout un plan, qui rejoint le vôtre) ou dans la zone de saisie du plan (inText). */
function handlePlanPaste(e, inText) {
  const text = e.clipboardData ? e.clipboardData.getData('text') : '';
  if (text && isDocument(text)) {
    e.preventDefault();
    takeDocument(e.clipboardData.getData('text/html'), text);
    return;
  }
  if (inText) return; // dans la zone de saisie du plan, un collage ordinaire
  if (!text || !/\n/.test(text.trim())) return; // une seule ligne : collage normal
  const plan = parsePlanText(text);
  if (plan.length < 2 && !(plan[0] && plan[0].subs.length)) return;
  e.preventDefault();
  if (!requireReady()) return;
  const snap = snapshotState();
  const was = totals().total;
  const r = Plan.paste(state.chapters, pastedPlan(text), { team: () => !!state.group, keeps: id => heldOf(id).some });
  if (!r.ok) { toast('Tout est déjà dans votre plan.'); return; }
  planMoved(r);
  saveNow();
  render();
  const n = state.chapters.filter(c => r.fresh.includes(c.id)).length;
  const s = r.fresh.length - n;
  const [what, many] = n ? [`${n} ${state.group ? `partie${n > 1 ? 's' : ''} ajoutée` : `chapitre${n > 1 ? 's' : ''} ajouté`}`, n > 1] : [`${s} sous-partie${s > 1 ? 's' : ''} ajoutée`, s > 1];
  if (r.whole) planGrew('Le plan collé a pris la place du vôtre.', was, snap, 'Votre plan est revenu comme avant.');
  else planGrew(`${what}${many ? 's' : ''}.`, was, snap);
}
/** Un plan collé, prêt à rejoindre le sien (Plan.paste). typed : le collage donne ses pages ; les autres suivent la moyenne de ce qui existe. */
function pastedPlan(text) {
  const plan = parsePlanText(text);
  const chapters = planToChapters(plan, 0);
  plan.forEach((c, i) => {
    const each = c.subs.some(s => s.target);
    if (c.target && !each) chapters[i].typed = true;                    // pour tout le chapitre : ses sous-parties se les partagent
    c.subs.forEach((s, j) => { if (s.target || (c.target && each)) chapters[i].subsections[j].typed = true; });
  });
  return chapters;
}

/** Le poids d'une partie quand on répartit des pages : une introduction ou une conclusion est plus courte qu'un chapitre. */
const partWeight = title => (/^(introduction|conclusion|resume|abstract|avant propos|preface|prologue|epilogue|remerciements|bibliographie|sommaire|annexes?|glossaire)( generale?)?( |$)/.test(normalizeTitle(title)) ? .35 : 1);

/** Plan saisi → chapitres. Les objectifs manquants sont répartis sur l'objectif total ; sans total, ils suivent la moyenne de ce qui existe (among). */
function planToChapters(plan, total, among = state.chapters, type = state.workType) {
  const free = [];
  let fixed = 0;
  const each = avgTarget([...among.map(c => chapterStats(c).tP), ...plan.map(c => c.target)], likelyChapter(type));
  const chapters = plan.map(c => {
    const ch = { id: uid(), title: c.title, expanded: true, targetPages: 0, writtenPages: 0, subsections: [] };
    const w = partWeight(c.title);
    if (c.subs.length) {
      ch.subsections = c.subs.map(s => ({ id: uid(), title: s.title, targetPages: s.target || 0, writtenPages: 0 }));
      const given = ch.subsections.reduce((a, s) => a + s.targetPages, 0);
      const open = ch.subsections.filter(s => !s.targetPages);
      if (c.target > given && open.length) {
        // Objectif donné pour le chapitre : réparti entre ses sous-parties
        distribute(c.target - given, open.map(() => 1)).forEach((v, i) => { open[i].targetPages = Math.max(1, v); });
      }
      for (const s of ch.subsections) {
        if (s.targetPages) fixed += s.targetPages;
        else { s.autoT = true; free.push({ node: s, w: w / ch.subsections.length, fallback: Math.max(1, Math.round(each / 2)) }); }
      }
    } else if (c.target) { ch.targetPages = c.target; fixed += c.target; }
    else free.push({ node: ch, w, fallback: Math.max(1, Math.round(each * w)) });
    return ch;
  });
  if (free.length) {
    const pool = total > fixed ? total - fixed : 0;
    const shares = pool ? distribute(pool, free.map(f => f.w)) : null;
    free.forEach((f, i) => { f.node.targetPages = Math.max(1, shares ? shares[i] : f.fallback); });
  }
  return chapters;
}

/** Les mots d'une page de son document, quand il est suivi : « 40 000 mots » donne alors ses pages à soi. */
const ownWords = () => (Object.values(state.docFiles).filter(f => f.wpp && f.pages >= 5).sort((a, b) => b.pages - a.pages)[0] || { wpp: 0 }).wpp;
const unitPages = (n, unit) => Math.round(n / perPage(unit, ownWords()));
const unitOptions = on => UNITS.map(u => `<option${u === on ? ' selected' : ''}>${u}</option>`).join('');
/** « 120 000 signes » : ce que cela fait en pages, et comment c'est compté. Rien à dire d'un nombre de pages. */
function unitSays(n, unit) {
  if (!(n > 0) || unit === 'pages') return '';
  const pages = Math.max(1, unitPages(n, unit));
  return `Environ ${fmtInt(pages)}\u00A0${plural(pages, 'page', 'pages')}, à ${fmtInt(perPage(unit, ownWords()))} ${unit} par page${unit === 'signes' ? ', espaces comprises' : ''}.`;
}

/** « Quelle longueur en tout » : la réponse vaut pour le plan tapé comme pour les modèles, qui la suivent. */
let _obTotal = 0;                             // en pages
let _obTyped = { n: 0, unit: 'pages' };       // telle qu'on l'a donnée
function forgetObTotal() { _obTotal = 0; _obTyped = { n: 0, unit: 'pages' }; }
let _obPlan = '';          // le plan en train d'être tapé au démarrage
function keepObTotal() {
  const field = document.getElementById('obTotal');
  const n = parseInt(field.value, 10);
  _obTyped = { n: n > 0 ? n : 0, unit: document.getElementById('obUnit').value };
  const pages = _obTyped.n ? Math.max(1, unitPages(_obTyped.n, _obTyped.unit)) : 0;
  _obTotal = pages <= 20000 ? pages : 0;
  if (_obTyped.unit !== 'pages') field.placeholder = '';
  setText('obSays', unitSays(_obTyped.n, _obTyped.unit));
  document.querySelectorAll('[data-tpl]').forEach(el => { el.innerHTML = templateSize(PLAN_TEMPLATES[Number(el.dataset.tpl)]); });
}

/** La ligne du curseur (ou celles de la sélection) devient une sous-partie, ou redevient un chapitre. out : vrai ou faux au clavier, à bascule au bouton. */
function planIndent(out) {
  const t = document.getElementById('planText');
  if (!t) return;
  const [a, b] = [t.selectionStart, t.selectionEnd];
  const from = t.value.lastIndexOf('\n', a - 1) + 1;
  const end = t.value.indexOf('\n', Math.max(a, b - (b > a ? 1 : 0)));
  const old = t.value.slice(from, end < 0 ? t.value.length : end);
  const lines = old.split('\n');
  const less = typeof out === 'boolean' ? out : lines.some(l => l.trim()) && lines.every(l => !l.trim() || /^\s/.test(l));
  const next = lines.map(l => (less ? l.replace(/^(\t| {1,3})/, '') : l.trim() || lines.length === 1 ? `   ${l}` : l)).join('\n');
  t.focus();
  if (next === old) return;
  planInsert(t, from, from + old.length, next);
  if (lines.length > 1) t.setSelectionRange(from, from + next.length);
  else { const at = Math.max(from, a + next.length - old.length); t.setSelectionRange(at, at); }
}
/** Remplace un passage du champ comme si on l'avait tapé : « Annuler » (Ctrl Z) le défait. */
function planInsert(t, from, to, text) {
  t.setSelectionRange(from, to);
  let done = false;
  try { done = text ? document.execCommand('insertText', false, text) : document.execCommand('delete'); } catch { /* navigateur sans cette commande */ }
  if (!done) t.setRangeText(text, from, to, 'end');
}
/** Tab décale la ligne, Maj Tab la ramène ; après Échap, Tab quitte le champ comme partout ailleurs. */
let _planTabOut = false;
function planKey(e) {
  if (e.key === 'Escape') { _planTabOut = true; return; }
  if (e.key === 'Tab' && !_planTabOut && !e.altKey && !e.ctrlKey && !e.metaKey) { e.preventDefault(); planIndent(e.shiftKey); return; }
  if (e.key !== 'Shift') _planTabOut = false;
}
/** À la ligne après une sous-partie : on reste au même niveau (deux fois à la ligne, ou effacer : retour aux chapitres). */
function planTyped(e) {
  const t = e.target;
  const at = t.selectionStart;
  if (e.inputType === 'deleteContentBackward') {
    // Effacer dans le retrait l'enlève d'un cran, sans compter les espaces
    const from = t.value.lastIndexOf('\n', at - 1) + 1;
    const pad = t.value.slice(from, at);
    if (/^ +$/.test(pad) && pad.length % 3) planInsert(t, at - (pad.length % 3), at, '');
    return;
  }
  if (e.inputType !== 'insertLineBreak') return;
  const before = t.value.slice(0, at - 1).split('\n').pop();
  const pad = /^\s*/.exec(before)[0];
  if (pad && before.trim()) planInsert(t, at, at, pad);
}

function createPlanFromText() {
  if (!requireReady()) return;
  const raw = document.getElementById('planText').value;
  if (isDocument(raw)) { takeDocument('', raw); return; }
  const plan = parsePlanText(raw);
  if (!plan.length) { toast(`Écrivez au moins ${state.group ? 'une partie (une ligne par partie)' : 'un chapitre (une ligne par chapitre)'}`, 'warn'); return; }
  // Sans total annoncé : la longueur courante de ce type d'écrit, sauf si le plan donne lui-même des nombres de pages
  const given = plan.some(c => c.target || c.subs.some(x => x.target));
  state.chapters = planToChapters(plan, _obTotal || (given ? 0 : likelyTotal(state.workType)));
  planReady();
}


/**
 * Retire une partie du plan. Ce qui est écrit sous son titre, dans l'éditeur, y reste : ses pages vont à la partie qui le garde.
 * Si un document la portait, il ne la ramènera pas à sa prochaine lecture (removedKeys).
 */
function removePart(id) {
  _addOpen.delete(id);
  const at = Plan.find(state.chapters, id);
  const away = !at ? [] : !at.ss ? [at.ch, ...at.ch.subsections] : at.ch.subsections.length > 1 ? [at.ss] : [];   // la dernière sous-partie rend tout à son chapitre
  const keys = away.filter(p => p.docFile && p.docKey).flatMap(p => removedKeys(at.ch, p));
  // Un chapitre s'en va, son texte reste dans « Mes textes » : de quoi le remettre au plan tel qu'il était (writerAddChapter)
  if (at && !at.ss && !state.group && heldOf(id).some) {
    const { off, gone } = state.writer;
    const { tP, wP } = chapterStats(at.ch);
    const typed = fromText(id);
    gone[id] = [Math.round(tP), tenth(typed ? away.reduce((n, x) => n + (off[x.id] || 0), 0) : wP), at.i, typed ? 1 : 0];
  }
  const out = Plan.remove(state.chapters, state.writer, id);
  if (keys.length) state.docIgnore = [...new Set([...state.docIgnore, ...keys])].slice(-300);
  return out;
}

/** Une partie rejoint celle qui la précède : pages, texte, et la suite du travail si c'était là qu'on écrivait. */
function mergePart(id) {
  _addOpen.delete(id);
  const r = Plan.merge(state.chapters, state.writer, id);
  if (r.ok && lsGet(curKey()) === id) lsSet(curKey(), r.into.id);
  return r;
}

/** Un titre changé dans la liste. Vidé, il revient : une partie a toujours un nom. */
function updateChTitle(id, val) {
  if (renamePart(id, val).ok) { saveNow(); renderPrimary(); }
  else if (!val.trim()) renderChapters();
}

/* ============================================================
   MODIFIER MON PLAN — titres, pages prévues, ordre, découpage, suppression : tout au même endroit (planedit.js)
============================================================ */
/**
 * Le plan vient de changer (plan.js dit ce que le geste emporte). moves : les passages de l'éditeur à déplacer, qu'il
 * rangera dès qu'il s'ouvre ; pass : des pages écrites ailleurs, notées sur une partie, qui suivent celle qui la remplace.
 */
function planMoved({ moves = [], pass = [] }) {
  if (!usesWriter()) return;
  const { writer } = state;
  writer.moves = Plan.follow(writer.moves, moves, pass);
  for (const [a, b] of pass) for (const kept of [writer.off, writer.twin]) if (kept[a]) { kept[b] = kept[a]; kept[a] = 0; }
}
/** Les pages de cette partie sont-elles comptées d'après son texte, dans l'éditeur ? */
const fromText = id => Plan.counted(state.chapters, state.writer, id);

/** Une partie du plan se signale un instant : elle vient de bouger, ou on vient la chercher. */
function flashPart(id) {
  const el = document.getElementById('ss-' + id) || document.getElementById('ch-' + id);
  if (!el) return;
  const r = el.getBoundingClientRect();
  if (r.top < 70 || r.bottom > innerHeight - 90) el.scrollIntoView({ behavior: calmMotion() ? 'auto' : 'smooth', block: 'center' });
  el.classList.remove('flash');
  void el.offsetWidth; // relance l'animation
  el.classList.add('flash');
}

/** Les textes de l'éditeur, relus chaque fois que « Modifier mon plan » s'ouvre ou change : { at (compte et projet), texts, sizeOf }. */
let _held = null;
async function readHeld() {
  if (!usesWriter()) return;
  try {
    const at = scope();
    const [store, { sizeOf }] = await Promise.all([openStores(), import('./passages.js')]);
    const texts = await store.texts.all();
    if (currentUser && scope() === at) _held = { at, texts, sizeOf };
  } catch (e) { console.warn('Plan : textes non relus', e); }
}
/** Ce que l'éditeur garde pour cette partie : { words, some, home }. words : null si le texte est sur un autre appareil, ou pas encore relu. */
function heldOf(id) {
  const home = Plan.homeOf(state.chapters, state.writer.moves, id);
  const rec = usesWriter() && _held && currentUser && _held.at === scope() ? _held.texts.get(home) : null;
  if (!rec || rec.out || (rec.have === 0 && !rec.dirty)) return { words: null, some: fromText(id), home };      // have 0 : dans un groupe, un texte que personne n'a encore envoyé
  return { ..._held.sizeOf(state.chapters, state.writer.moves, rec.doc, home, id), home };
}
/** Ce qu'une suppression emporte, à lire avant de la faire ; vide quand il n'y a rien à perdre (« Annuler » la rattrape). */
function stakeOf(id) {
  // La suppression se fait d'abord sur une copie : la phrase dit exactement ce qui se passera
  const [chapters, writer] = JSON.parse(JSON.stringify([state.chapters, state.writer]));
  const at = Plan.find(chapters, id);
  if (!at) return '';
  const pages = at.ss ? Number(at.ss.writtenPages) || 0 : chapterStats(at.ch).wP;
  const { words, some, home } = heldOf(id);
  const { heir, lost } = Plan.remove(chapters, writer, id);
  if (heir === at.ch) return '';                                     // la dernière sous-partie d'un chapitre lui rend tout
  const its = (one, many) => (words > 1 ? `Ses ${fmtInt(words)}\u00A0mots ${many}` : `Son texte ${one}`);
  if (heir) {
    const to = `ses pages iront à « ${trunc(heir.title, 40)} ».`;
    if (some) return `${its('reste', 'restent')} dans « Écrire »${pages < 0.05 ? '.' : `, et ${to}`}`;
    return pages < 0.05 ? '' : to[0].toUpperCase() + to.slice(1);
  }
  if (lost < 0.05 && !some) return '';
  const gone = lost < 0.05 ? '' : `${fmt1(lost)}\u00A0${pageWord(lost)} ne compter${lost >= 2 ? 'ont' : 'a'} plus dans ${state.group ? 'notre' : 'votre'} total. `;
  if (!some) return `${gone}${state.group ? 'Nos' : 'Vos'} journées, elles, ne changent pas.`;
  const host = at.ss && home !== id ? findCh(home) : null;           // pas compté, mais écrit : son passage reste dans le texte de son chapitre
  if (host) return `${gone}${its('reste', 'restent')} dans le texte de « ${trunc(host.title, 40)} ».`;
  return `${gone}${its('est gardé', 'sont gardés')} : vous ${words > 1 ? 'les' : 'le'} retrouverez dans « Écrire », sous « Hors du plan ».`;
}

/** Remet le plan comme il était, et lui seul : ce qui s'est noté depuis (le temps du chrono, une page écrite dans l'éditeur) reste au journal. */
function restorePlan(snap, msg) {
  if (typeof snap !== 'string') { restoreSnapshot({ ...snap, flat: JSON.stringify(serializeState()) }, msg); return; }
  const { chapters, writer } = JSON.parse(snap);
  restoreSnapshot(JSON.stringify({ ...serializeState(), chapters, writer }), msg);
}

const planEdit = createPlanEdit({
  chapters: () => state.chapters, team: () => !!state.group,
  total: totalIn,
  size(id) {
    if (!state.group) return null;
    const mine = Groupe.leaves(state.chapters).filter(l => l.id === id || l.ch.id === id);
    return { n: tenth(mine.reduce((n, l) => n + l.target, 0)), done: mine.length > 0 && mine.every(l => Groupe.isWritten(l.ss || l.ch, l.ch)) };
  },
  uid, likely: () => likelyPages(),
  snapshot: () => snapshotState(),
  restore: restorePlan,
  changed(what) {
    planMoved(what);
    if (planBlank() === false) for (const ch of state.chapters) delete ch.auto;
    saveDebounced();
    readHeld();
  },
  rename: renamePart,
  remove: removePart,
  merge: mergePart,
  stake: stakeOf,
  keeps: id => heldOf(id).some,
  counted: id => fromText(id),
  // Ce que demande un plan de tant de pages : le même calcul qu'au tableau de bord
  load(total) {
    const fc = foresee({ total, written: totals().written });
    return { dated: !!state.deadline, perDay: fc.perWritingDay || 0, perWeek: fc.perWeek || 0 };
  },
  pace: (was, now) => shiftWords(was, now, { short: true, week: !!state.group }),
  due: id => (state.group ? '' : dueOf(id)),
  who: id => (state.group ? Groupe.sayCharge(state, id, todayKey()) : ''),
  openWho: id => openPart(id),
  openText(id) { const at = Plan.find(state.chapters, id); if (at) openText(at.ch.id, at.ss ? id : ''); },
  review: id => (state.group ? null : { label: 'Relecture', now: (findCh(id) || {}).review || '', all: [['sent', W().reader.sentTo], ['revise', 'À corriger'], ['ok', 'Validé']] }),
  setReview: (id, v) => markReview(id, v),
  remind: id => remindSupervisor(id),
  readPlan: pastedPlan,
  isDocument,
  readDocument: takeDocument,
  templates: () => openTemplateModal(),
  notice: () => planNotice(),
  closed(changed, { said, seen, snap }) {
    if (!changed) return;
    saveNow();
    render();
    if (said) toast(said, '', { undo: true, duration: 12000, action: { label: 'Annuler', fn: () => restorePlan(snap, 'Votre plan est revenu comme avant.') } });
    else if (seen) flashPart(seen);
  },
  ui: { esc, fmtInt, fmt1, typo, icon, toast, openModal, closeModal, calm: () => calmMotion() },
});
/** Ce qu'il y a à finir, pour l'agenda : les chapitres, à l'échéance que le Journal leur propose ; dans un groupe, mes parties et mes tâches, à leur date. */
function goals() {
  if (state.group) return Groupe.mineToDo(state, todayKey()).map(x => ({ id: x.id, text: x.title, day: x.by, said: x.own ? 'à finir pour ce jour-là' : 'à finir, comme tout le travail' }));
  const sch = currentSchedule(_lastForecast || foresee()) || {};
  return state.chapters.filter(c => sch[c.id]).map(c => ({ id: c.id, text: c.title, day: sch[c.id], said: 'fin visée, pour tenir votre échéance' }));
}
/** Pour quand finir ce chapitre, si l'on veut tenir sa date ; '' pour une sous-partie, un chapitre fini, ou sans date. */
function dueOf(id) {
  if (!state.deadline || !findCh(id)) return '';
  const k = currentSchedule(foresee())[id];
  return k ? `À finir d'ici le ${formatDateFr(k)} pour ${W().dl.keep}.` : '';
}
/** Ouvre « Modifier mon plan », sur une partie si on la désigne. */
function openPlanEdit(id = '') {
  if (!requireReady()) return;
  if (planBlank()) { render(); return; }
  readHeld();
  planEdit.open({ id });
}

/** Un plan qui suit un document : l'ordre et les titres se changent plutôt là-bas. */
function planNotice() {
  const f = Object.values(state.docFiles).find(x => x.name);
  if (!f || usesWriter()) return '';
  return `Vos pages viennent de « ${trunc(f.name, 40)} » : elles continueront d'être suivies, même si vous déplacez ou renommez une partie ici.`;
}

/** Donne un autre titre à une partie. Son texte, dans l'éditeur, suivra à son ouverture. */
function renamePart(id, title) {
  const at = Plan.find(state.chapters, id);
  if (!at) return { ok: false };
  const old = (at.ss || at.ch).title;
  const r = Plan.rename(state.chapters, id, title);
  if (r.ok && at.ss && usesWriter()) {
    if (!at.ss.was) at.ss.was = old;
    if (at.ss.was === at.ss.title) delete at.ss.was;
  }
  return r;
}

/** Pose ou retire le statut de relecture d'un chapitre ; la date dit depuis quand on attend. */
function markReview(id, val) {
  const ch = findCh(id);
  if (!ch) return;
  if (!REVIEW_LABELS[val]) { delete ch.review; delete ch.reviewDate; return; }
  if (ch.review !== val) ch.reviewDate = todayKey();
  ch.review = val;
  toast({ ok: 'Chapitre validé. Encadrez ce moment.', sent: 'Chapitre envoyé. Le compteur d\'attente est lancé.', revise: 'Retours reçus. « À corriger » veut dire que vous êtes sur la bonne voie.' }[val], val === 'ok' ? 'success' : '', { key: 'pe' });
}

function remindSupervisor(id) {
  const ch = findCh(id);
  if (!ch) return;
  const when = ch.reviewDate ? `le ${formatDateFr(ch.reviewDate)}` : 'récemment';
  _remind = `Retour sur « ${trunc(ch.title, 90)} »`;
  document.getElementById('rmText').value = typo(`Bonjour,\n\n`
    + `Je vous ai transmis ${when} une partie de mon texte, « ${ch.title} ». Avez-vous eu le temps de la lire ?\n\n`
    + `Vos retours m'aideraient à avancer sur la suite. Si vous préférez en parler de vive voix, je m'adapte à vos disponibilités.\n\n`
    + `Bien cordialement,\n${authorName()}`);
  mailReminder();
  openModal('remindModal');
}
let _remind = '';                                        // l'objet du message
const remindText = () => document.getElementById('rmText').value.trim();
async function copyReminder() {
  try { await navigator.clipboard.writeText(remindText()); closeModal('remindModal'); toast('Message copié. Collez-le où vous voulez.', 'success'); }
  catch { document.getElementById('rmText').select(); toast('La copie n\'a pas marché. Le message est sélectionné : copiez-le à la main.', 'warn'); }
}
/** Le bouton de la messagerie est un vrai lien : il suit ce que l'on corrige dans le message. */
function mailReminder() {
  document.getElementById('rmMail').href = `mailto:?subject=${encodeURIComponent(_remind)}&body=${encodeURIComponent(remindText())}`;
}

/* ============================================================
   SOUS-PARTIES
============================================================ */
/** Une sous-partie de plus découpe son chapitre : elle prend ses pages prévues sur celles qui y restent à écrire, et le total ne bouge pas. */
function addSsInline(chId, input) {
  if (!requireReady() || !input) return;
  const ch = findCh(chId);
  if (!ch) return;
  const title = input.value.trim();
  if (!title) { input.focus(); return; }
  if (loneLink(title)) { input.value = ''; takeDocument('', title); return; }
  const snap = snapshotState();
  const was = totals().total, goal = chapterStats(ch).tP;
  const first = ch.subsections.length === 0;
  const ss = { id: uid(), title: title.slice(0, 300), targetPages: 0, writtenPages: 0, autoT: true };
  if (first) ss.writtenPages = ch.writtenPages || 0; // elle reprend les pages déjà notées sur le chapitre, et son texte
  Plan.join(ch, ss);
  ch.subsections.push(ss);
  planMoved(first ? { moves: [{ id: ss.id, from: ch.id, was: ss.title, lead: true }], pass: [[ch.id, ss.id]] } : { moves: [{ id: ss.id, from: '' }] });
  // Tant qu'aucun objectif n'a été retouché, l'objectif du chapitre est partagé à parts égales
  if (ch.subsections.every(s => s.autoT)) {
    const budget = ch.targetPages > 0 ? ch.targetPages : 10 * ch.subsections.length;
    distribute(budget, ch.subsections.map(() => 1))
      .forEach((v, i) => { ch.subsections[i].targetPages = Math.max(1, v, ch.subsections[i].writtenPages); });
  } else {
    ss.targetPages = avgTarget(ch.subsections.slice(0, -1).map(s => s.targetPages), 10);
  }
  if (goal > 0) Plan.fitTotal([ch], toPlan(goal, [ch]));        // personne n'a choisi son nombre de pages : elle cède comme les autres
  ch.expanded = true;
  _addOpen.delete(chId);
  saveNow();
  render();
  const next = document.querySelector(`#ch-${chId} .add-row.sub .add-input`);
  if (next) next.focus();
  if (totals().total > was) planGrew(`« ${trunc(ss.title, 40)} » ajoutée.`, was, snap);      // un chapitre déjà tout écrit : la suite fait des pages de plus
}

function updateSsTitle(chId, ssId, val) { updateChTitle(ssId, val); }

/* Le texte et le plan se répondent (write.js) : un titre changé dans l'un l'est dans l'autre. */
/** Un titre changé dans le texte : le plan suit, où que soit rangée cette partie (son passage est peut-être encore dans le texte d'avant). */
function writerRenameSub(id, title) {
  const at = Plan.find(state.chapters, id);
  const t = String(title || '').trim().slice(0, 300);
  if (!at || !t) return;
  const x = at.ss || at.ch;
  delete x.was;
  if (x.title === t) return;
  x.title = t;
  saveDebounced();
  writerRenderSoon();
}
/** Le texte porte maintenant les titres que le plan donne à ces parties. */
function writerTitlesMet(ids) {
  const met = ids.map(id => (Plan.find(state.chapters, id) || {}).ss).filter(s => s && s.was);
  if (!met.length) return;
  for (const s of met) delete s.was;
  saveDebounced();
}
/** Le texte a suivi l'ordre du plan, ou la personne a préféré le laisser tel quel. */
function writerOrderMet(chId) {
  const ch = findCh(chId);
  if (!ch || !ch.moved) return;
  delete ch.moved;
  saveDebounced();
}

/* ============================================================
   PAGES — trois façons de les noter, du plus rapide au plus précis :
   « +1 page » (partie en cours), boutons − / + d'une partie,
   ou saisie du total. Chaque variation alimente le journal du jour.
============================================================ */
function _findSs(chId, ssId) {
  const ch = findCh(chId);
  if (!ch) return null;
  const ss = ch.subsections.find(s => s.id === ssId);
  return ss ? { ch, ss } : null;
}

/**
 * Une partie comptée d'après son texte (éditeur) : ce qu'on y ajoute ou retire à la main compte comme des pages écrites
 * ailleurs, qui s'ajoutent au texte. Sans cela, le prochain passage du suivi effacerait la saisie.
 */
function noteManualPages(leaf, delta) {
  if (!delta || !fromText(leaf.id)) return;
  const { id } = leaf;
  const { off, twin } = state.writer;
  const v = tenth((off[id] || 0) + delta);
  off[id] = Math.max(0, v);       // zéro plutôt qu'effacer : l'enregistrement en fusion garderait l'ancienne valeur dans le compte
  if (state.group) return;
  const [text, n] = twin[id] && isFresh(twin[id]) && !caughtUp(leaf, twin[id]) ? twin[id] : [leafFloor(leaf), 0];
  twin[id] = tenth(n + delta) > 0 ? [text, tenth(n + delta), todayKey()] : 0;
}
/* Pages notées à la main puis recopiées : on y pense pendant deux semaines, et quand le texte a grandi d'à peu près autant. */
const isFresh = t => diffDays(t[2], todayKey()) <= 14;
const caughtUp = (leaf, t) => leafFloor(leaf) - t[0] >= t[1] * 0.7;
/** Une partie dont le texte a grandi d'autant de pages qu'on venait d'en noter à la main : c'est peut-être le cahier qu'on y a recopié. { leaf, n } ou null. */
function twiceNoted() {
  if (state.group) return null;
  for (const [id, t] of Object.entries(state.writer.twin)) {
    const leaf = t && isFresh(t) && fromText(id) ? leafById(id) : null;
    const n = leaf ? Math.min(t[1], state.writer.off[id] || 0) : 0;
    if (n >= 0.2 && caughtUp(leaf, t)) return { leaf, n };
  }
  return null;
}
function renderTwice() {
  const x = twiceNoted();
  showIf('tdTwice', !!x);
  if (x) setText('tdTwiceTxt', typo(`Vous aviez noté ${fmt1(x.n)} ${pageWord(x.n)} à la main dans « ${trunc(leafTitle(x.leaf), 40)} ». Est-ce le texte que vous venez d'y mettre ?`));
}
/** « Oui » : le texte compte, la note s'efface, et les jours rendent ce qu'ils avaient en double. « Non » : tout reste, on n'en parle plus. */
function countOnce(yes) {
  const x = twiceNoted();
  if (!x) return;
  const { leaf, n } = x;
  const { off, twin } = state.writer;
  const snap = snapshotState();
  twin[leaf.id] = 0;
  if (yes) {
    const obj = leaf.ss || leaf.ch;
    obj.writtenPages = tenth(obj.writtenPages - n);
    off[leaf.id] = tenth(off[leaf.id] - n);
    giveBack(state, leaf.id, n, todayKey());
  }
  saveNow();
  render();
  const p = leafPages(leaf);
  if (yes) toast(`« ${trunc(leafTitle(leaf), 30)} » : ${fmt1(p)} ${pageWord(p)}, comptée${p >= 1.95 ? 's' : ''} une seule fois.`, 'success',
    { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Les deux comptent de nouveau') } });
}
/** Le plancher d'une partie comptée d'après son texte : on ne descend pas sous les pages du texte (pour en retirer, on coupe dans le texte). */
function leafFloor(leaf) {
  if (!fromText(leaf.id)) return 0;
  const obj = leaf.ss || leaf.ch;
  return Math.max(0, tenth((obj.writtenPages || 0) - (state.writer.off[leaf.id] || 0)));
}
function floorToast(floor) {
  toast(`${fmt1(floor)}\u00A0p. ${floor >= 2 ? 'viennent' : 'vient'} de votre texte : pour en retirer, coupez dans l'éditeur. Pour changer l'objectif, touchez le nombre souligné.`, '', { key: 'floor', duration: 8000 });
}
/** Une saisie de pages : « 12 », « 12,5 » ou « 12.5 », au dixième. « 400 mots » et « 2 000 signes » font les pages de son document (work.js). */
const readLength = raw => lengthTyped(raw, ownWords());
const pagesTyped = raw => (readLength(raw) || { pages: 0 }).pages;
/** Dans « J'ai écrit », « −1 » se comprend : une page à retirer. */
const pagesSigned = raw => { const s = String(raw).trim(); return /^[-−–]/.test(s) ? -pagesTyped(s.slice(1)) || 0 : pagesTyped(s); };

/** Les pages du plan viennent-elles d'un texte (éditeur, document suivi) ? Sinon, elles sont notées à la main. */
const tracksText = () => writerOn() || hasDocFiles();
const leafById = id => leafSections().find(l => l.id === id) || null;

/** Ce qu'une journée peut rendre pour cette partie : ce qu'on y a noté, et ce dont on ignore la partie quand tout se note à la main (dans un groupe, ces pages-là sont peut-être à quelqu'un d'autre). */
const heldOn = (day, id) => tenth((partsOn(state, day).find(x => x.s === id) || { p: 0 }).p + (tracksText() || state.group ? 0 : looseOn(state, day)));

/**
 * Des pages ajoutées ou retirées à la main, portées à une journée. Retirées, on ne reprend à ce jour que ce qu'il avait
 * reçu pour cette partie : le reste date d'un autre jour, ou d'avant le suivi, et aucune journée ne change sans qu'on
 * l'ait demandé. Renvoie ce que la journée a pris (moins que zéro : ce qu'elle a rendu).
 */
function noteDay(leafId, diff, day = todayKey(), quick = false) {
  const took = diff > 0 ? diff : -Math.min(-diff, heldOn(day, leafId));
  if (!took) return 0;
  addActivity(took, day);
  notePart(state, day, leafId, took, day === todayKey() ? nowHHMM() : '', quick);
  return took;
}

/**
 * Une variation de pages dans une partie, à l'écran sans tout redessiner. quick : la partie en cours, sans l'avoir choisie.
 * Renvoie { d: la variation, took: ce que la journée a pris }.
 */
function applyDelta(leaf, delta, count, day = todayKey(), quick = false) {
  const obj  = leaf.ss || leaf.ch;
  const old  = obj.writtenPages || 0;
  const floor = leafFloor(leaf);
  const next = tenth(Math.max(floor, old + delta));
  if (next === old) { if (delta < 0 && floor > 0) floorToast(floor); return { d: 0, took: 0 }; }
  obj.writtenPages = next;
  noteManualPages(leaf, next - old);
  const took = count ? noteDay(leaf.id, tenth(next - old), day, quick) : 0;
  if (next > old) setCurrentLeaf(leaf.id);          // corriger une vieille partie ne change pas celle que l'on écrit
  const input = document.getElementById('win-' + leaf.id);
  if (input && document.activeElement !== input) { input.value = pagesField(next); fitNum(input); }
  if (leaf.ss) _refreshSsBar(leaf.ss);
  _refreshChCard(leaf.ch);
  saveDebounced();
  updateDashboard();
  if (count) checkDailyGoal();
  return { d: tenth(next - old), took };
}

/** Boutons − / + d'une partie du plan. */
function stepPages(leafId, delta) {
  if (!requireReady()) return;
  const leaf = leafById(leafId);
  const { d, took } = leaf ? applyDelta(leaf, delta, !inSetup()) : { d: 0, took: 0 };
  if (d > 0 && !inSetup()) { const back = pageBack(leafId, d, true, todayKey()); if (!saidOther(leaf, d, back)) saidByHand(leaf, back); }
  if (d < 0 && !inSetup()) saidLess(leaf, -d, tenth(-d + took));
}

/** Les mêmes sur un chapitre découpé : sa sous-partie en cours, ou pour retirer, la dernière qui a une page à rendre. Le message la nomme. */
function stepChapter(chId, delta) {
  if (!requireReady()) return;
  const leaves = leafSections().filter(l => l.ch.id === chId);
  if (delta > 0) { addPage(atWork(leaves) || leaves[leaves.length - 1], delta, !inSetup(), true); return; }
  const has = l => leafPages(l) - leafFloor(l) >= 0.05;
  const last = leaves.find(l => l.id === lastLeaf()) || atWork(leaves);      // celle qui vient de recevoir une page la rend, même finie
  const from = last && has(last) ? last : leaves.filter(has).pop() || leaves.filter(l => leafPages(l) > 0).pop();
  if (from) stepPages(from.id, delta);
  else toast(`${state.group ? 'Cette partie' : 'Ce chapitre'} n'a pas encore de page à retirer.`, '', { key: 'quick' });
}

let _less = null;   // { id, n, at } : des « − » de suite sur une partie, et les pages qu'aucune journée n'a rendues
/** Des pages retirées du plan : le message dit ce que deviennent les journées, et permet d'en corriger une. */
function saidLess(leaf, n, rest) {
  const name = `« ${trunc(leafTitle(leaf), 28)} »`;
  if (!ownPart(leaf.id)) {
    _less = null;
    toast(`${name} : ${fmt1(n)} ${pageWord(n)} de moins.`, 'success', { key: 'quick' });
    return;
  }
  if (rest < 0.05) {
    _less = null;
    toast(`−${fmt1(n)} ${pageWord(n)} · ${trunc(leafTitle(leaf), 28)} (aujourd'hui : ${fmt1(planDay(todayKey()))} p.)`, 'success', { key: 'quick' });
    return;
  }
  const again = _less && _less.id === leaf.id && Date.now() - _less.at < 9000 ? _less.n : 0;
  _less = { id: leaf.id, n: tenth(again + rest), at: Date.now() };
  toast(`${name} : ${fmt1(leafPages(leaf))} ${pageWord(leafPages(leaf))}. Vos journées ne changent pas.`, 'success', {
    key: 'quick', action: lessDays(leaf.id, _less.n).length ? { label: 'Corriger un jour', fn() { const all = _less ? _less.n : rest; _less = null; askLess(leaf.id, all); } } : null,
  });
}

/** « +1 page » : un geste, sur la partie en cours. */
function quickAdd(delta = 1) {
  if (!requireReady()) return;
  const leaf = currentLeaf();
  if (!leaf) { toast('Créez d\'abord votre plan.', 'warn'); return; }
  addPage(leaf, delta, true, true);
}
/** Une page de plus dans cette partie : le message dit laquelle, et de quoi l'enlever. */
function addPage(leaf, delta, count = !inSetup(), quick = false) {
  const { d } = applyDelta(leaf, delta, count, todayKey(), quick);
  if (d) saidMore(leaf, d, count);
}
function saidMore(leaf, d, count) {
  const on = todayKey();
  const back = pageBack(leaf.id, d, count, on);
  if (count && saidOther(leaf, d, back)) return;
  const bravo = count ? takeCheer() : '';
  const typed = writerOn() ? looseOn(state, on) : 0;                       // ce que l'éditeur a déjà compté aujourd'hui se dit : la même page ne se note pas deux fois
  const day = count ? ` (aujourd'hui : ${fmt1(planDay(on))} p.${typed >= 0.05 ? `, dont ${fmt1(typed)} dans l'éditeur` : ''})` : '';
  toast(`+${fmt1(d)} ${pageWord(d)} · ${trunc(leafTitle(leaf), 28)}${bravo ? '. ' + bravo : ''}${bravo && typed < 0.05 ? '' : day}`, 'success', {
    key: 'quick', action: { label: 'Annuler', fn: back },
  });
}
/** « Annuler » peut venir après minuit : la page quitte le jour où elle est entrée. */
const pageBack = (leafId, d, count, on) => () => {
  const l = leafById(leafId);
  if (l && applyDelta(l, -d, count, on).d) toast('Page retirée.', '', { key: 'quick' });
};
/** Dans un groupe, des pages de plus sur une partie qui n'est pas à soi : on le dit, ce n'était peut-être pas la bonne ligne. false si elle est à soi. */
function saidOther(leaf, d, back) {
  const other = state.group ? Groupe.sayMore(state, leaf.id, d) : null;
  if (!other) return false;
  toast(other.text, 'success', { key: 'quick', action: other.take ? { label: 'Je la prends', fn: () => equipe.take(leaf.id) } : { label: 'Annuler', fn: back } });
  return true;
}

/** Le texte de cette partie s'écrit ici et se compte tout seul : une page ajoutée d'un « + » vient en plus, et le plan en dirait une de trop sans un mot. */
function saidByHand(leaf, back) {
  const n = fromText(leaf.id) ? state.writer.off[leaf.id] || 0 : 0;
  if (n < 0.05) return;
  toast(`« ${trunc(leafTitle(leaf), 28)} » : ${fmt1(n)} ${pageWord(n)} notée${n >= 2 ? 's' : ''} à la main, en plus de son texte.`, '', { key: 'quick', action: { label: 'Annuler', fn: back } });
}

/**
 * Un nombre de pages tapé dans le plan. Il change à chaque frappe (« 1 », puis « 12 ») : la journée suit l'écart avec ce
 * que la partie comptait avant la saisie, jamais la somme des étapes. C'est la longueur de la partie ; mais « 400 mots », sur
 * une ligne qui en a déjà autant ou davantage, c'est ce qu'on vient d'écrire : ils s'y ajoutent (plus).
 */
let _typing = null;   // { id, day, v: pages avant, held: ce que la journée peut rendre, gave: ce qu'elle a déjà pris, plus }
function startTyping(leaf) {
  _typing = { id: leaf.id, day: todayKey(), v: leafPages(leaf), held: heldOn(todayKey(), leaf.id), gave: 0 };
}
function typePages(leaf, rawVal) {
  const obj = leaf.ss || leaf.ch;
  const old = obj.writtenPages || 0;
  const floor = leafFloor(leaf);
  if (!_typing || _typing.id !== leaf.id || _typing.day !== todayKey()) startTyping(leaf);
  const t = _typing;
  const x = readLength(rawVal) || { pages: 0 };
  t.plus = !!x.unit && x.unit !== 'pages' && x.pages <= t.v;
  const pages = manyOn(leaf, t.v, rawVal) ? t.v : t.plus ? tenth(t.v + x.pages) : x.pages;
  if (pages < floor) floorToast(floor);
  if (Math.max(floor, pages) === old) return;
  obj.writtenPages = Math.max(floor, pages);
  noteManualPages(leaf, obj.writtenPages - old);
  const net = tenth(obj.writtenPages - t.v);
  const count = !inSetup();
  if (count) {
    const take = net >= 0 ? net : -Math.min(-net, t.held);
    const diff = tenth(take - t.gave);
    addActivity(diff, t.day);
    notePart(state, t.day, leaf.id, diff, nowHHMM());
    t.gave = take;
  }
  if (net > 0) setCurrentLeaf(leaf.id);
  if (leaf.ss) _refreshSsBar(leaf.ss);
  _refreshChCard(leaf.ch);
  saveDebounced();                 // la personne tape peut-être encore
  updateDashboard();                // les félicitations attendent qu'on ait quitté le champ (numLeft)
}

function updateWritten(chId, ssId, rawVal) {
  const f = _findSs(chId, ssId);
  if (f) typePages({ id: ssId, ch: f.ch, ss: f.ss }, rawVal);
}

/**
 * Une saisie finie dans le plan, quand elle ne peut pas être le seul travail du jour :
 *   · bien plus de pages que l'objectif du jour : écrites aujourd'hui, ou avant ?
 *   · plus de pages retirées que la journée n'en avait reçu : coupées, ou l'erreur d'un autre jour ?
 * Dans un groupe, on ne le demande pas pour la partie de quelqu'un d'autre : on dit seulement ce qui vient de s'y ajouter.
 */
function pagesDone(leafId) {
  const t = _typing;
  _typing = null;
  const leaf = leafById(leafId);
  if (!leaf || !t || t.id !== leafId || t.day !== todayKey()) return;
  const many = manyOn(leaf, t.v, document.getElementById('win-' + leafId).value);
  if (many) { askMany(leaf, t.v, many); return; }
  const net = tenth(leafPages(leaf) - t.v);
  const lot = !inSetup() && net >= Math.max(5, 3 * ((_lastForecast && _lastForecast.dailyGoal) || 1));
  if (t.plus && net > 0 && !lot) { saidMore(leaf, net, !inSetup()); return; }
  if (inSetup()) return;
  if (net > 0 && saidOther(leaf, net, pageBack(leafId, net, true, todayKey()))) return;
  if (lot) askMore(leafId, net);
  else if (net < 0) {
    const rest = tenth(-net + t.gave);
    if (rest >= 2 && ownPart(leafId)) askLess(leafId, rest);
    else saidLess(leaf, -net, rest);
  }
}

/** Une question, ses réponses en boutons : [{ label, sub, fn }]. fn renvoie ce qu'il faut dire ensuite. Fermée sans répondre, rien ne change ; shut, s'il y a de quoi le dire. */
let _answers = [];
function askPages(title, answers, shut = null) {
  _answers = Object.assign(answers, { shut });
  setText('whenTitle', typo(title));
  setHTML('whenActs', answers.map((a, i) => `<button type="button" class="btn btn-neutral btn-block" onclick="pagesAnswer(${i})"><span>${esc(typo(a.label))}${a.sub ? `<small>${esc(typo(a.sub))}</small>` : ''}</span></button>`).join(''));
  openModal('whenModal');
}
function pagesAnswer(i) {
  const a = _answers[i];
  _answers = [];
  closeModal('whenModal');
  if (!a || !a.fn) return;
  keepAim();
  const say = a.fn();
  saveNow();
  render();
  if (say) say();                  // après l'enregistrement, qui périme les « Annuler » précédents
}

/* Un nombre tapé seul, bien au-delà du travail d'un jour : ce sont peut-être des mots. On le demande, et rien ne s'enregistre avant la réponse. */
const MANY = 40;
const manyTyped = (raw, usual = 0) => { const x = readLength(raw); return x && !x.unit && x.pages > Math.max(MANY, usual) ? x.n : 0; };
const asWords = n => { const p = pagesTyped(`${n} mots`); return `environ ${fmt1(p)} ${pageWord(p)}`; };
/** « 400 pages, ou 400 mots ? » then reçoit le nombre avec son unité. usual : ce que ce jour compte déjà. Renvoie false s'il n'y a rien à demander. */
function askWords(raw, then, usual = 0) {
  const n = manyTyped(raw, usual);
  if (n) askPages(`${fmt1(n)}\u00A0pages, ou ${fmt1(n)}\u00A0mots ?`, [
    { label: `${fmt1(n)} pages`, fn: () => () => then(`${n} pages`) },
    { label: `${fmt1(n)} mots`, sub: asWords(n), fn: () => () => then(`${n} mots`) },
  ]);
  return !!n;
}
/** Un tel nombre sur une ligne du plan, qui avait was pages. Le jour où l'on crée son plan, on y note des chapitres déjà écrits : on ne s'étonne que bien au-delà de ce qui est prévu. */
function manyOn(leaf, was, raw) {
  const n = manyTyped(raw, MANY + was);
  return inSetup() && n <= 2 * ((leaf.ss || leaf.ch).targetPages || 0) ? 0 : n;
}
/** La même question sur une ligne du plan, avec celle du jour. Une ligne s'enregistre pendant la frappe ; celle-ci garde ce qu'elle avait (was) jusqu'à la réponse. */
function askMany(leaf, was, n) {
  const set = inSetup();
  const net = tenth(n - was);
  const add = (p, count) => () => { const l = leafById(leaf.id); if (l) addPage(l, p, count); };
  const words = pagesTyped(`${n} mots`);
  const more = words <= was;                // la partie en a déjà autant, ou davantage : ces mots s'y ajoutent
  askPages(set ? `${fmt1(n)}\u00A0pages, ou ${fmt1(n)}\u00A0mots ?` : `Quand avez-vous écrit ces ${fmt1(net)}\u00A0pages ?`, [
    ...(set ? [{ label: `${fmt1(n)} pages`, fn: () => add(net, false) }] : [{ label: 'Aujourd\'hui', fn: () => add(net, true) }, { label: 'Avant', fn: () => add(net, false) }]),
    { label: `Ce sont ${fmt1(n)} mots${more ? ' de plus' : ''}`, sub: asWords(n), fn: () => add(more ? words : tenth(words - was), !set) },
  ], () => toast('Rien n\'a été compté.', '', { key: 'quick', action: { label: `Compter ${fmt1(net)} pages`, fn: add(net, !set) } }));
}

function askMore(leafId, n) {
  askPages(`Quand avez-vous écrit ces ${fmt1(n)}\u00A0${pageWord(n)} ?`, [
    { label: 'Aujourd\'hui' },
    { label: 'Avant', fn() {
      noteDay(leafId, -n);
      return () => toast(`${fmt1(n)}\u00A0${pageWord(n)} dans votre plan, sans compter pour aujourd'hui.`, 'success');
    } },
  ]);
}

/**
 * Les jours d'où peuvent venir n pages notées par erreur, trois au plus : ceux où cette partie en a reçu au moins autant, puis
 * ceux dont la partie n'est pas connue. Aucun n'en a autant : les derniers jours de cette partie.
 */
function lessDays(leafId, n, max = 3) {
  const today = todayKey();
  const mine = notedDays(state, leafId, today);
  const out = mine.filter(x => x.p >= n - 0.05).slice(0, max);
  for (let i = 1; !tracksText() && !state.group && out.length < max && i <= 30; i++) {
    const day = addDays(today, -i);
    const p = looseOn(state, day);
    if (p >= Math.max(0.05, n - 0.05) && !out.some(x => x.day === day)) out.push({ day, p });
  }
  return out.length ? out : mine.slice(0, max);
}
const theDay = day => (day === addDays(todayKey(), -1) ? 'd\'hier' : `du ${frDate(day, { weekday: 'long', day: 'numeric', month: 'long' })}`);

/** Des pages en moins qu'aujourd'hui n'avait pas ajoutées : d'où viennent-elles ? La personne le dit, le Journal ne devine pas. */
function askLess(leafId, n) {
  const leaf = leafById(leafId);
  if (!leaf) return;
  askPages(`${fmt1(n)}\u00A0${pageWord(n)} de moins : que s'est-il passé ?`, [
    ...lessDays(leafId, n).map(({ day, p }) => ({
      label: `C'était une erreur ${theDay(day)}`, sub: `${fmt1(p)} ${pageWord(p)} notée${p >= 2 ? 's' : ''} ce jour-là`,
      fn() {
        const snap = snapshotState();
        const was = planDay(day);
        noteDay(leafId, -n, day);
        fitParts(state, day);
        return () => toast(`${daySaid(day, was)}.`, 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Journée remise') } });
      },
    })),
    { label: plural(n, 'Je l\'ai coupée aujourd\'hui', 'Je les ai coupées aujourd\'hui'), fn() {
      addActivity(-n);
      if (state.group) noteOn(state, leafId, -n, todayKey());
      addWork('cuts', n);
    } },
    { label: 'Une erreur plus ancienne', sub: 'Vos journées ne changent pas' },
  ]);
}

/** « Hier passe de 3 à 1 page » */
const daySaid = (day, was) => {
  const now = planDay(day);
  const name = day === todayKey() ? 'Aujourd\'hui' : day === addDays(todayKey(), -1) ? 'Hier' : capFirst(frDate(day, { weekday: 'long', day: 'numeric', month: 'long' }));
  return `${name} passe de ${fmt1(was)} à ${fmt1(now)}\u00A0${pageWord(now)}`;
};

/**
 * Les parties que la correction d'un jour peut changer : toutes, quand les pages se notent à la main. Quand le plan suit un
 * texte ou un document, seulement celles que l'on a notées à la main ce jour-là : le reste, lui seul le change.
 */
function fixLeaves(day) {
  const noted = new Set(partsOn(state, day).map(x => x.s));
  return leafSections().filter(l => !tracksText() || (noted.has(l.id) && tenth(leafPages(l) - fixFloor(l)) > 0));
}
/** Ce qu'une correction laisse à cette partie : les pages de son texte, ou celles que son document a comptées. La lecture suivante les y remettrait. */
function fixFloor(l) {
  const x = l.ss || l.ch;
  return Math.max(leafFloor(l), x.docFile && Number.isFinite(x.docPages) ? x.docPages : 0);
}
/** Où sont allées les pages d'un jour, pour l'agenda : [{ s, p, title }]. p: 0, sans nombre ; title vide, on ne sait pas (ou la partie n'est plus au plan). */
function dayParts(day) {
  const by = new Map();
  for (const x of whereOn(state, day)) {
    const at = x.s ? Plan.find(state.chapters, x.s) : null;
    if (state.group && !(at && ownPart(x.s))) continue;      // l'agenda est à moi : les parties des autres sont dans « Le jour », sur le tableau de bord
    const title = at ? (at.ss || at.ch).title : x.n;
    const p = state.group ? x.p / (Groupe.sheetOf(state, x.s, day).who.length || 1) : x.p;      // à plusieurs sur une partie, chacun sa part, comme dans le total du jour
    const same = by.get(title);
    by.set(title, { s: same ? '' : x.s, p: tenth((same ? same.p : 0) + p) });
  }
  return [...by].map(([title, x]) => ({ ...x, title: trunc(title, 40) })).sort((a, b) => !a.title - !b.title);
}
/** La partie d'où viennent sans doute les pages d'un jour : la dernière qu'on y a notée, sinon celle que vise « +1 page ». */
function fixAim(day) {
  const open = fixLeaves(day).filter(l => leafPages(l) > 0);
  const last = partsOn(state, day).map(x => open.find(l => l.id === x.s)).find(Boolean);
  const cur = last || tracksText() ? null : currentLeaf();
  return last || (cur && open.some(l => l.id === cur.id) ? cur : null);
}

/** Ce que la correction d'un jour va faire, dit avant : le plan suit d'un même geste, ou l'on sait pourquoi il ne suit pas. */
function fixSaid(day, value, leafId) {
  const diff = tenth(value - Math.max(0, writtenOn(state, day)));
  const leaf = leafId ? leafById(leafId) : null;
  if (!leaf) return tracksText() && !fixLeaves(day).length ? `Votre plan suit votre ${writerOn() ? 'texte' : 'document'} : il ne change pas.` : 'Votre plan ne change pas.';
  if (!diff) return '';
  const was = leafPages(leaf);
  const next = Math.max(fixFloor(leaf), tenth(was + diff));
  const all = writtenPages();
  return `« ${trunc(leafTitle(leaf), 42)} » passera de ${fmt1(was)} à ${fmt1(next)} ${pageWord(next)}${leafSections().length > 1 ? `, et le total de ${fmt1(all)} à ${fmt1(tenth(all + next - was))}` : ''}.`;
}

/** Un jour corrigé depuis l'agenda : la journée, la semaine, la partie et le total suivent d'un même geste. Dans un groupe, le jour est à tout le monde : on corrige la partie, dans le plan. */
function fixDay(day, value, leafId) {
  if (state.group) return;
  const was = Math.max(0, writtenOn(state, day));
  const diff = Math.round((value - was) * 100) / 100;      // la journée est tenue au centième : au dixième, « 2,02 » corrigé à 0 laisserait 0,02 page, et un jour de plus à la série
  if (!tenth(diff)) return;
  keepAim();
  const snap = snapshotState();
  for (const e of state.syncLog) if (e.d === day) e.o = 0;      // « comptées aujourd'hui. C'était hier » : elle vient de répondre
  const leaf = leafId ? fixLeaves(day).find(l => l.id === leafId) : null;
  let said = '';
  addActivity(diff, day);
  if (leaf) {
    wrotePart(state, day, leaf.id, Math.min(0, diff - notePart(state, day, leaf.id, diff)));
    const obj = leaf.ss || leaf.ch;
    const old = obj.writtenPages || 0;
    obj.writtenPages = Math.max(fixFloor(leaf), tenth(old + diff));
    noteManualPages(leaf, obj.writtenPages - old);
    said = `, « ${trunc(leafTitle(leaf), 28)} » de ${fmt1(old)} à ${fmt1(obj.writtenPages)}`;
  }
  fitParts(state, day);
  saveNow();
  render();
  toast(`${daySaid(day, was)}${said}.${leaf ? '' : ' Votre plan ne change pas.'}`, 'success',
    { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Correction annulée') } });
}

/** Ces pages sont d'un autre jour : elles y passent, sans rien changer au plan ni au total. Dans un groupe, elles ne sont pas toutes à moi. */
function moveDay(from, to) {
  if (state.group || !isDayKey(to) || to > todayKey() || to === from) return false;
  const snap = snapshotState();
  if (!movePages(state, from, to)) return false;
  trackFrom(to);
  for (const e of state.syncLog) if (e.d === from) e.d = to;      // l'historique des synchros dit le même jour
  saveNow();
  render();
  const n = Math.max(0, writtenOn(state, to));
  toast(`${relDay(to)} : ${fmt1(n)}\u00A0${pageWord(n)}. ${relDay(from) === 'Aujourd\'hui' ? 'Aujourd\'hui repart de zéro' : 'Votre plan ne change pas'}.`, 'success',
    { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Pages remises à leur jour') } });
  return true;
}

function updateTarget(chId, ssId, rawVal) {
  const found = _findSs(chId, ssId);
  if (!found) return;
  found.ss.targetPages = Math.max(1, parseInt(rawVal, 10) || 1);
  delete found.ss.autoT; // objectif choisi : il ne sera plus réparti automatiquement
  _refreshSsBar(found.ss);
  _refreshChCard(found.ch);
  saveDebounced();
  updateDashboard();
}

function updateChWritten(chId, rawVal) {
  const ch = findCh(chId);
  if (ch && !ch.subsections.length) typePages({ id: chId, ch, ss: null }, rawVal);
}

function updateChTarget(chId, rawVal) {
  const ch = findCh(chId);
  if (!ch || ch.subsections.length > 0) return;
  ch.targetPages = Math.max(1, parseInt(rawVal, 10) || 1);
  delete ch.autoT;
  _refreshChCard(ch);
  saveDebounced();
  updateDashboard();
}

function _refreshSsBar(ss) {
  const prog   = ssProgress(ss);
  const isDone = prog >= 100;
  const bar  = document.getElementById('bar-' + ss.id);
  const pct  = document.getElementById('pct-' + ss.id);
  const ssEl = document.getElementById('ss-'  + ss.id);
  if (bar)  { bar.style.width = prog + '%'; bar.classList.toggle('done', isDone); }
  if (pct)  { pct.textContent = prog + '\u00A0%'; pct.classList.toggle('done', isDone); }
  if (ssEl) ssEl.classList.toggle('completed', isDone);
}

function _refreshChCard(ch) {
  const { tP, wP, prog } = chapterStats(ch);
  const isDone = prog >= 100;
  const card   = document.getElementById('ch-' + ch.id);
  if (!card) return;
  card.classList.toggle('completed', isDone);
  const fill = card.querySelector('.ch-progress-fill');
  if (fill) { fill.style.width = prog + '%'; fill.classList.toggle('done', isDone); }
  const txt = card.querySelector('.ch-pages-txt');
  if (txt) txt.innerHTML = chPagesHTML(ch, wP, tP);
  // Une page de plus dans une partie finie : son objectif la suit
  if (state.group) for (const x of ch.subsections.length ? ch.subsections : [ch]) {
    const own = document.getElementById('win-' + x.id);
    const aim = own && own.parentElement.querySelector('.target-input');
    if (aim && document.activeElement !== aim) { aim.value = aimIn(ch, x); fitNum(aim); }
  }
  const pct = card.querySelector('.ch-pct');
  if (pct) { pct.textContent = prog + '\u00A0%'; pct.classList.toggle('done', isDone); }
  const slot = document.getElementById('bd-' + ch.id);
  if (slot) slot.innerHTML = badgeHTML(ch);
}

/* ============================================================
   MODAL HELPERS
============================================================ */
const _modalReturn = {}; // l'élément qui avait le focus avant l'ouverture de chaque fenêtre

/** Une nouvelle que l'on n'a pas demandée a été vue : elle ne suit pas dans la page ou la fenêtre d'après. */
const dropNews = () => document.querySelectorAll('#toastBox .toast[data-news]').forEach(t => t.remove());

/** Ouvre une fenêtre : le clavier (et les lecteurs d'écran) y entrent aussitôt. */
function openModal(id) {
  dropNews();
  const m = document.getElementById(id);
  const _modalFresh = m.classList.contains('hidden');
  if (_modalFresh) _modalReturn[id] = placeOf(document.activeElement);
  m.classList.remove('hidden');
  const box = m.querySelector('.modal');
  if (!box) return;
  if (_modalFresh) { m.scrollTop = 0; box.scrollTop = 0; }        // elle se lit depuis le haut, même si on l'avait quittée plus bas
  // Toute fenêtre a sa croix, en haut à droite
  if (!box.querySelector(':scope > .modal-x')) {
    box.insertAdjacentHTML('afterbegin', `<button type="button" class="modal-x" aria-label="Fermer" onclick="closeModal('${id}')">${icon('x')}</button>`);
  }
  box.setAttribute('tabindex', '-1');
  box.focus({ preventScroll: true });
}

/* Un nombre que l'on touche se remplace : tout est sélectionné, sinon le premier chiffre tapé s'ajoute aux autres. Au téléphone,
   le doigt pose le curseur après l'arrivée du focus : on sélectionne donc encore une fois, après lui, sauf si l'on a déjà commencé à
   taper (téléphone lent). Un second toucher place le curseur, tant qu'on n'a rien tapé ; sinon il sélectionne tout de nouveau : on
   revient sur un nombre pour le retaper, et des chiffres ajoutés à ceux d'avant en feraient un autre. */
let _numAt = 0;                     // quand le focus est arrivé ; 0 : on tape déjà, ou le curseur est posé
let _numTyped = false;              // on a tapé depuis la dernière sélection
const isNumField = el => el instanceof HTMLInputElement && ['numeric', 'decimal'].includes(el.inputMode);
document.addEventListener('focusin', e => { if (isNumField(e.target)) { _numAt = performance.now(); _numTyped = false; e.target.select(); } });
document.addEventListener('input', e => { _numAt = 0; if (isNumField(e.target)) _numTyped = true; }, true);
document.addEventListener('click', e => {
  const el = e.target;
  if (!isNumField(el) || document.activeElement !== el) return;
  if (_numTyped) { _numTyped = false; _numAt = performance.now(); }
  if (!_numAt || performance.now() - _numAt > 700) return;
  const again = () => { if (_numAt && document.activeElement === el) el.select(); };
  again();
  setTimeout(() => { again(); _numAt = 0; }, 0);
}, true);                           // avant que la ligne du plan n'arrête le toucher, qui replierait le chapitre

/** Un volet qu'on ouvre dans une fenêtre se montre en entier : rien à faire défiler pour lire la réponse. */
document.addEventListener('click', e => {
  const s = e.target.closest && e.target.closest('.modal summary');
  if (s) setTimeout(() => { if (s.parentElement.open) s.parentElement.scrollIntoView({ block: 'nearest' }); }, 0);
});

/** Ferme une fenêtre et rend le focus à l'endroit d'où l'on venait. */
function closeModal(id) {
  const m = document.getElementById(id);
  if (!m || m.classList.contains('hidden')) return;
  m.classList.add('hidden');
  if (id === 'docxModal') setTimeout(nextQueued, 600);     // d'autres fichiers déposés en même temps attendent leur tour
  const back = _modalReturn[id];
  delete _modalReturn[id];
  const to = back && back();
  if (to) to.focus({ preventScroll: true });
  m.dispatchEvent(new Event('modal-close'));
}

/* Au clavier, un bouton qui disparaît quand on l'actionne (la liste se redessine, la fenêtre se ferme) fait perdre sa place : la touche
   suivante repartirait du haut de la page. On la lui rend, sauf si autre chose l'a prise entre-temps. */
document.addEventListener('click', e => {
  if (e.detail) return;                                                    // à la souris, au doigt
  const b = e.target.closest && e.target.closest('button, a[href], summary');
  if (!b) return;
  const back = placeOf(b);
  const lost = () => { const a = document.activeElement; return !a || a === document.body || !a.isConnected || !a.getClientRects().length; };
  const marks = [60, 400, 1200].map(ms => setTimeout(() => { const to = lost() && back(); if (to) to.focus({ preventScroll: true }); }, ms));
  const off = () => { marks.forEach(clearTimeout); ['keydown', 'pointerdown'].forEach(t => document.removeEventListener(t, off, true)); };
  ['keydown', 'pointerdown'].forEach(t => document.addEventListener(t, off, true));
}, true);

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

document.addEventListener('click', e => {
  if (!e.target.classList.contains('modal-overlay')) return;
  closeModal(e.target.id);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Tab') {
    // Tab reste dans la fenêtre ouverte, au lieu de se promener dans la page derrière
    const open = [...document.querySelectorAll('.modal-overlay:not(.hidden)')].pop();
    if (!open) return;
    const items = [...open.querySelectorAll(FOCUSABLE)].filter(el => el.offsetParent !== null);
    if (!items.length) { e.preventDefault(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const inside = open.contains(document.activeElement);
    if (e.shiftKey && (!inside || document.activeElement === first || document.activeElement === open.querySelector('.modal'))) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && (!inside || document.activeElement === last)) { e.preventDefault(); first.focus(); }
    return;
  }
  if (e.key !== 'Escape') return;
  // Deux fenêtres l'une sur l'autre : Échap referme celle du dessus
  const top = [...document.querySelectorAll('.modal-overlay:not(.hidden)')].pop();
  if (top) closeModal(top.id);
  if (document.getElementById('mobileMenu').classList.contains('open')) toggleMobileMenu();
});

/* ============================================================
   MON PROJET — l'essentiel (type, titre, objectif total), le reste dans « Options avancées ».
   La date de rendu a sa fenêtre, « Finir à temps » (rendu.js).
============================================================ */
function openProjectModal() {
  if (!requireReady()) return;
  document.getElementById('pmName').value = state.documentTitle || '';
  document.getElementById('pmWork').value = state.workType || 'these';
  setHTML('pmMore', `${_others.length ? 'Ces réglages sont ceux de ce projet.' : 'Vous écrivez aussi autre chose\u00A0?'} <button type="button" class="link-btn" onclick="closeModal('projectModal'); openProjects()">${_others.length ? 'Voir mes projets' : 'Ajouter un projet'}</button>`);
  fillProjectDate();
  _pmDays = [...state.writingDays];
  setHTML('pmDays', WEEK.map(d => `<button type="button" class="day-chip${_pmDays.includes(d) ? ' on' : ''}" onclick="pmDay(this, ${d})" aria-pressed="${_pmDays.includes(d)}" title="${WD_NAMES[d]}" aria-label="${WD_NAMES[d]}">${WD_LETTERS[d]}</button>`).join(''));
  const total = Math.round(totals().total);
  document.getElementById('pmTotalRow').classList.toggle('hidden', leafSections().length === 0);
  document.getElementById('pmTotal').value = total || '';
  document.getElementById('pmStart').value = state.startDate || '';
  document.getElementById('pmIntroLast').checked = state.introLast !== false;
  document.getElementById('pmAdv').open = false;
  openModal('projectModal');
}

/** Les jours où j'écris, dans les réglages : ils n'ont pas besoin d'une date, et s'enregistrent avec le reste. */
let _pmDays = [];
function pmDay(b, d) {
  const on = !_pmDays.includes(d);
  if (!on && _pmDays.length === 1) { toast('Gardez au moins un jour d\'écriture.', 'warn'); return; }
  _pmDays = on ? [..._pmDays, d] : _pmDays.filter(x => x !== d);
  b.classList.toggle('on', on);
  b.setAttribute('aria-pressed', on);
}

/** La date et l'objectif du jour, dans les réglages : la date se lit ici, elle se change dans « Finir à temps », qui calcule aussi l'objectif. */
function fillProjectDate() {
  setText('pmDue', state.deadline ? fmtDeadline() : 'pas encore de date');
  setText('pmDueBtn', state.deadline ? 'Modifier' : 'Choisir');
  document.getElementById('pmGoal').value = String(state.dailyGoal || '').replace('.', ',');
  const fc = _lastForecast;
  setText('pmGoalHint', fc && fc.goalIsAuto && state.deadline
    ? `vide, il est automatique (en ce moment ${fmt1(fc.dailyGoal)} p. par jour d'écriture).`
    : `vide, il se calcule d'après ${W().dl.yourDate}.`);
}

/**
 * « … sur 300 » se touche : le total se change là, sans passer par les réglages.
 * chId : l'objectif d'un chapitre découpé, partagé de même entre ses sous-parties.
 */
let _totalFor = '';
let _totalWas = { pages: 0, shown: '' };      // la longueur d'aujourd'hui, et comment la fenêtre l'écrit
function askTotal(chId = '') {
  if (!requireReady() || !leafSections().length) { openProjectModal(); return; }
  const ch = chId ? findCh(chId) : null;
  _totalFor = ch ? ch.id : '';
  setText('totalTitle', ch ? typo(`Quelle longueur pour « ${trunc(ch.title, 60)} » ?`) : 'Quelle longueur en tout\u00A0?');
  const pages = ch ? Math.round(chapterStats(ch).tP) : noLength() ? 0 : Math.round(totals().total);      // une longueur que personne n'a choisie ne se propose pas
  _totalWas = { pages, shown: String(pages || '') };
  document.getElementById('totalInput').value = _totalWas.shown;
  document.getElementById('totalUnit').innerHTML = unitOptions('pages');
  totalSays();
  openModal('totalModal');
  document.getElementById('totalInput').select();
}
function totalSays() {
  const says = unitSays(Number(document.getElementById('totalInput').value), document.getElementById('totalUnit').value);
  setText('totalHint', `${says || 'À peu près suffit.'} ${_totalFor ? 'Ses sous-parties' : state.group ? 'Les parties' : 'Vos chapitres'} se partagent la différence.`);
}
/** Changer d'unité convertit la longueur proposée ; un nombre qu'on vient de taper reste tel quel. */
function convertTotal() {
  const field = document.getElementById('totalInput');
  if (_totalWas.pages && field.value === _totalWas.shown) {
    field.value = _totalWas.shown = String(_totalWas.pages * perPage(document.getElementById('totalUnit').value, ownWords()));
  }
  totalSays();
}
function saveTotal() {
  const n = Number(String(document.getElementById('totalInput').value).replace(',', '.'));
  const total = n > 0 ? Math.max(1, unitPages(n, document.getElementById('totalUnit').value)) : 0;
  if (!total || total > 20000) { toast('Indiquez une longueur.', 'warn'); return; }
  closeModal('totalModal');
  const ch = _totalFor ? findCh(_totalFor) : null;
  if (_totalFor && !ch) return;
  if (total === Math.round(ch ? chapterStats(ch).tP : totals().total) && (ch || !noLength())) return;
  if (Plan.leavesIn(ch ? [ch] : state.chapters).every(l => l.told)) { toast('Tout est écrit : la longueur est celle de ces pages.'); return; }
  const snap = snapshotState();
  const shared = aimTotal(total, ch);
  saveNow();
  render();
  toast(ch ? `« ${trunc(ch.title, 30)} » : ${fmtInt(chapterStats(ch).tP)} pages visées, partagées entre ses sous-parties.` : `Objectif : ${fmtInt(totals().total)} pages. ${shared ? 'Ce qui reste à écrire se partage la différence' : `${state.group ? 'Les parties' : 'Vos chapitres'} suivent en proportion`}.`, 'success',
    { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Objectif rétabli') } });
}

/**
 * Vise tant de pages, en tout ou pour un chapitre découpé : ce qui reste à écrire se partage la différence, et une partie finie ne
 * bouge pas (plan.js, fitTotal). Quand ce nombre est hors d'atteinte (moins que ce qui est écrit), ou que chaque partie a déjà ses
 * pages, toutes suivent en proportion ; renvoie alors false.
 */
function aimTotal(total, ch = null) {
  const chapters = ch ? [ch] : state.chapters;
  for (const c of chapters) delete c.autoT;
  const goal = toPlan(total, chapters);
  if (Plan.fitTotal(chapters, goal).ok) return true;
  if (!state.group || !stretch(total, chapters)) rescaleTargets(goal, chapters);
  return false;
}
/** À plusieurs, une partie compte pour les pages qu'elle a, même au-delà du prévu : on allonge une page après l'autre celle qui est le plus loin de sa proportion, jusqu'au nombre demandé. */
function stretch(total, chapters) {
  const all = Groupe.leaves(chapters).map(l => ({ x: l.ss || l.ch, said: l.said, plan: l.plan, size: Math.max(l.target, l.written) }));
  const rows = all.filter(r => !r.said);
  let now = all.reduce((s, r) => s + r.size, 0);
  if (!rows.length || now >= total) return false;
  const even = rows.every(r => !r.plan);                 // rien de prévu nulle part : à parts égales
  for (const r of rows) r.share = even ? 1 : Math.max(1, r.size);
  while (now < total - 0.5) {
    const r = rows.reduce((a, b) => (b.size / b.share < a.size / a.share ? b : a));
    const next = Math.floor(r.size + 0.01) + 1;
    now += next - r.size;
    r.size = r.x.targetPages = next;
    delete r.x.autoT;
  }
  return true;
}
/** Change un objectif total en gardant les proportions entre ses parties. */
function rescaleTargets(total, chapters) {
  const all = Plan.leavesIn(chapters);
  const leaves = all.filter(l => !l.told).map(l => l.x);
  const weights = leaves.map(x => x.targetPages || 0);
  const rest = total - all.reduce((s, l) => s + (l.told ? l.x.targetPages || 0 : 0), 0);
  distribute(rest, weights.every(w => w === 0) ? leaves.map(() => 1) : weights).forEach((v, i) => { leaves[i].targetPages = Math.max(1, v); });
}

function saveProject() {
  const name     = document.getElementById('pmName').value.trim();
  const start    = document.getElementById('pmStart').value;
  const goalRaw  = document.getElementById('pmGoal').value.trim();
  const totalRaw = document.getElementById('pmTotal').value.trim();
  if (start && !isDayKey(start)) { toast('Date de début invalide', 'warn'); return; }
  if (state.deadline && start && state.deadline <= start) { toast(`${W().dl.The} doit venir après le début de la rédaction`, 'warn'); return; }
  const aim = readLength(goalRaw);
  const goal = !aim ? 0 : aim.unit && aim.unit !== 'pages' ? aim.pages : aim.n;
  if (goalRaw && !(goal > 0)) { toast('Objectif quotidien invalide', 'warn'); return; }
  if (goal > 50) {        // « 500 » : sans doute des mots. L'objectif s'arrête à cinquante pages, mais pas sans le dire
    if (aim.unit) toast('Un objectif du jour va jusqu\'à 50 pages.', 'warn');
    else askPages(`${fmt1(goal)} mots par jour ?`, [
      { label: `Oui, ${fmt1(goal)} mots`, sub: asWords(goal), fn: () => () => { document.getElementById('pmGoal').value = `${goal} mots`; saveProject(); } },
      { label: 'Non, je corrige', sub: 'Un objectif va jusqu\'à 50 pages' },
    ]);
    return;
  }
  const total = totalRaw ? parseInt(totalRaw, 10) : 0;
  if (totalRaw && !(total > 0)) { toast('Objectif total invalide', 'warn'); return; }
  state.documentTitle = name.slice(0, 200);
  const work = document.getElementById('pmWork').value;
  if (WORK_TYPES.includes(work)) state.workType = work;
  if (!state.group) {
    state.startDate  = start || null;
    state.dailyGoal  = goal || null;
    state.introLast  = document.getElementById('pmIntroLast').checked;
  }
  if (total > 0 && total !== Math.round(totals().total)) aimTotal(total);
  if (!state.group && WEEK.some(d => _pmDays.includes(d) !== state.writingDays.includes(d))) { setWritingDays(state, _pmDays); placeExtras(state); }
  saveNow();
  closeModal('projectModal');
  syncTitleInput();
  render();
  toast(state.group ? 'C\'est changé, pour tout le groupe.' : 'Projet mis à jour.', 'success');
}

/* ============================================================
   « J'AI ÉCRIT » — la version détaillée de « +1 page » :
   autre partie, autre quantité, un autre jour, ou une note pour le journal.
============================================================ */
let _logDay = ''; // le jour noté ('' : aujourd'hui)
let _logMode = 'write'; // 'write' : des pages ; 'other' : une journée de travail sans pages (terrain, lectures, colloque…)
let _logKind = '';

/** mode : 'other' pour ouvrir directement sur une journée sans pages. day : un jour passé, choisi dans l'agenda. Renvoie true si elle s'ouvre. */
function openLogModal(mode, day, pages = isDayKey(day) ? '0' : '1') {
  if (!requireReady()) return;
  const leaves = leafSections();
  if (leaves.length) {
    const chosen = currentLeaf().id;
    const option = l => `<option value="${l.id}"${l.id === chosen ? ' selected' : ''}>${esc(trunc(l.ss ? l.ss.title : l.ch.title, 90))}</option>`;
    document.getElementById('logSection').innerHTML = state.chapters.map(ch => {
      const own = leaves.filter(l => l.ch === ch).map(option).join('');
      return ch.subsections.length ? `<optgroup label="${esc(trunc(ch.title, 90))}">${own}</optgroup>` : own;
    }).join('');
  }
  const other = isDayKey(day) && day < todayKey();
  document.getElementById('logPages').value = pages;      // depuis l'agenda, on vient d'abord pour une note
  document.getElementById('logNote').value = '';
  document.getElementById('logShare').checked = false;
  document.getElementById('logInText').checked = !writerOn();     // un carnet se recopie : le texte d'ici ne contient pas encore ces pages
  setText('logInTextLbl', `Déjà dans ${state.group ? 'notre' : 'mon'} ${writerOn() ? 'texte' : 'document'} : seule la journée change`);
  _logKind = '';
  setHTML('logKinds', kindChoices(state.workType, ENTRY_KINDS)
    .map(([k, label]) => `<button type="button" class="kind-chip" role="radio" aria-checked="false" data-kind="${k}" onclick="setLogKind('${k}')">${esc(label)}</button>`).join(''));
  // Sans plan, on ne peut pas encore noter de pages, mais une journée de terrain ou de lectures, si
  document.getElementById('logAlt').classList.toggle('hidden', !leaves.length);
  setLogDay(other ? day : 0);
  setLogMode((mode === 'other' && !state.group) || !leaves.length ? 'other' : 'write');
  logHint();
  openModal('logModal');
  return true;
}

/** « Noter mes pages » au jour de la séance, puis la suite : back reçoit le nombre de pages que l'on vient d'ajouter, quel que soit le jour choisi. */
function noteThen(back, day = todayKey()) {
  const all = () => Object.keys(state.activity).reduce((n, k) => n + writtenOn(state, k), 0);
  const before = all();
  if (!openLogModal('write', day === todayKey() ? '' : day, '1') || typeof back !== 'function') return;
  document.getElementById('logModal').addEventListener('modal-close', () => back(Math.max(0, tenth(all() - before))), { once: true });
}

const logLeaf = () => leafById(document.getElementById('logSection').value);
/** Les pages d'un jour passé sont déjà comptées par le texte suivi : seule la journée est à compléter, le plan ne bouge pas. */
const logInText = () => tracksText() && logDayKey() < todayKey();
const logDayOnly = () => logInText() && document.getElementById('logInText').checked
  && !document.getElementById('logInTextRow').classList.contains('hidden');      // minuit passé, la fenêtre encore ouverte : on s'en tient à ce qu'elle montrait
/** Ces pages, une lecture du document les a déjà comptées un jour suivant : elles en reviennent. { day, p }, ou null. */
const logFrom = n => { const x = n > 0 && !writerOn() ? creditedLater(state, logDayKey()) : null; return x ? { day: x.day, p: Math.min(n, x.p) } : null; };
/** Dans un groupe, un jour complété l'est pour une partie : on dit laquelle, et que le plan ne bouge pas. */
const sayDayOnly = (leaf, n, day) => `${fmt1(Math.abs(n))} ${pageWord(Math.abs(n))} de ${n < 0 ? 'moins' : 'plus'} ${day === addDays(todayKey(), -1) ? 'hier' : 'ce jour-là'} sur « ${trunc(leafTitle(leaf), 42)} ». Notre plan ne change pas.`;
/** Ce que l'enregistrement va changer, avant de le faire : « Méthodologie passera de 12 à 13,5 pages. » */
function logHint() {
  const el = document.getElementById('logHintTxt');
  if (!el) return;
  const leaf = logLeaf();
  const n = pagesSigned(document.getElementById('logPages').value);
  if (_logMode === 'write') setText('logTitle', n < 0 ? 'Retirer des pages' : 'J\'ai écrit');
  setText('logPagesLbl', n < 0 ? 'Pages à retirer' : 'Pages à ajouter');
  document.getElementById('logInTextRow').classList.toggle('hidden', !logInText());
  document.getElementById('logSectionGrp').classList.toggle('hidden', logDayOnly() && !state.group);
  const day = logDayKey();
  const did = dayPages(day);
  if (logDayOnly()) {
    if (state.group) { el.textContent = leaf && n ? typo(sayDayOnly(leaf, n, day)) : ''; return; }
    const then = Math.max(0, tenth(did + n));
    const from = logFrom(n);
    const was = from ? writtenOn(state, from.day) : 0;
    el.textContent = n ? typo(`${relDay(day)} passera de ${fmt1(did)} à ${fmt1(then)} ${pageWord(then)}${from ? `, ${relDay(from.day).toLowerCase()} de ${fmt1(was)} à ${fmt1(was - from.p)}` : ''}. Votre plan ne change pas.`) : '';
    return;
  }
  if (!leaf || !n) { el.textContent = ''; return; }
  const was = (leaf.ss || leaf.ch).writtenPages || 0;
  const next = Math.max(leafFloor(leaf), tenth(was + n));
  const when = day === todayKey() ? 'aujourd\'hui' : day === addDays(todayKey(), -1) ? 'hier' : 'ce jour-là';
  const off = n < 0 && !state.group ? Math.min(tenth(was - next), heldOn(day, leaf.id)) : 0;      // ce que la journée rend : seulement ce qu'elle avait reçu pour cette partie
  el.textContent = typo(`« ${trunc(leafTitle(leaf), 42)} » passera de ${fmt1(was)} à ${fmt1(next)} ${pageWord(next)}${off >= 0.05 ? `, et ${when} de ${fmt1(did)} à ${fmt1(Math.max(0, tenth(did - off)))}` : ''}.`);
}

function setLogMode(mode) {
  _logMode = mode === 'other' ? 'other' : 'write';
  setText('logAltBtn', _logMode === 'write' ? 'Autre chose que des pages ?' : 'Revenir aux pages écrites');
  document.getElementById('logWrite').classList.toggle('hidden', _logMode !== 'write');
  document.getElementById('logOther').classList.toggle('hidden', _logMode !== 'other');
  setText('logTitle', _logMode === 'write' ? 'J\'ai écrit' : W().day);
  setText('logNoteLbl', _logMode === 'write' ? 'Une note pour mon journal' : 'Un mot sur cette journée');
  updateJokerRow();
}

const toggleLogMode = () => setLogMode(_logMode === 'write' ? 'other' : 'write');

function setLogKind(kind) {
  _logKind = entryKind({ k: kind }) && kind !== 'joker' ? kind : '';
  document.querySelectorAll('#logKinds .kind-chip').forEach(b => {
    const on = b.dataset.kind === _logKind;
    b.classList.toggle('on', on);
    b.setAttribute('aria-checked', String(on));
  });
}

/** Le jour noté : 0 (aujourd'hui), -1 (hier), ou une date, jamais à venir. Un jour plus ancien se nomme là où on l'a choisi. */
function setLogDay(d) {
  if (isDayKey(d) && d < '2000') return;      // au clavier, l'année s'écrit chiffre après chiffre
  const today = todayKey();
  _logDay = isDayKey(d) ? (d > today ? today : d) : addDays(today, Number(d) === -1 ? -1 : 0);
  const old = _logDay < addDays(today, -1);
  const date = document.getElementById('logDate');
  date.max = today;
  date.value = old ? _logDay : '';
  date.parentElement.classList.toggle('active', old);
  setText('logDayOther', old ? frDate(_logDay, { weekday: 'short', day: 'numeric', month: 'short', ...(_logDay < addDays(today, -300) ? { year: 'numeric' } : {}) }) : 'Autre jour');
  document.querySelectorAll('#logDaySeg button').forEach(b => {
    const on = addDays(today, Number(b.dataset.day)) === _logDay;
    b.classList.toggle('active', on);
    b.setAttribute('aria-pressed', String(on));
  });
  updateJokerRow();
  logHint();
}

const logDayKey = () => _logDay || todayKey();

/** Le joker : une journée qu'on s'accorde. Il ne prolonge pas la série, il l'empêche de tomber. */
function updateJokerRow() {
  const row = document.getElementById('logJokerRow');
  if (!row) return;
  const day = logDayKey();
  row.classList.toggle('hidden', _logMode !== 'other');
  const used = jokersInWeek(state, day);
  const taken = jokerOn(state, day);
  const busy = isActiveDay(mine(), day);
  const btn = document.getElementById('logJokerBtn');
  btn.disabled = taken || busy || used >= JOKERS_PER_WEEK;
  setText('logJokerHint', taken ? 'Joker déjà posé ce jour-là.'
    : busy ? 'Vous avez travaillé ce jour-là : pas besoin de joker.'
    : used >= JOKERS_PER_WEEK ? 'Joker de la semaine déjà utilisé. Le prochain revient lundi.'
    : 'Une journée pour souffler, sans casser votre série. Un par semaine.');
}

const canJoker = day => !jokerOn(state, day) && !isActiveDay(mine(), day) && jokersInWeek(state, day) < JOKERS_PER_WEEK;

/** Un jour de la semaine écoulée, nommé : « hier », « vendredi ». */
const dayBack = (k, today) => (k === addDays(today, -1) ? 'hier' : frDate(k, { weekday: 'long' }));

function useJoker() { if (requireReady()) putJoker(logDayKey()); }

/** Une journée sans pages, d'un certain genre (lectures, relecture, joker…) : elle entre au journal. */
function noteKind(kind, day, note = '') {
  state.journal[day] = [...(state.journal[day] || []), { p: 0, s: kindTag(kind), n: note, m: 0, t: nowHHMM(), k: kind }];
  trackFrom(day);
  saveNow();
  render();
}

function putJoker(day) {
  if (!canJoker(day)) return;
  const snap = snapshotState();
  closeModal('logModal');
  noteKind('joker', day);
  const n = myStreak().count;
  toast(n > 1 ? `Joker posé : vos ${n} jours de suite sont gardés.` : 'Joker posé : journée off, votre série est préservée.', 'success',
    { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Joker repris.') } });
}

/** Le calendrier du navigateur s'ouvre au premier toucher, même à la souris. */
function pickDate(el) { try { el.showPicker(); } catch (e) { /* le navigateur s'en charge */ } }

/**
 * Par pages entières ; entre une page et zéro, il y a la demi-page. Sous zéro, on retire : jusqu'aux pages qu'a cette partie,
 * sans toucher à celles qui viennent de son texte.
 */
function stepLog(d) {
  const el = document.getElementById('logPages');
  const leaf = logLeaf();
  const floor = leaf ? leafFloor(leaf) : 0;
  const least = leaf ? tenth(floor - ((leaf.ss || leaf.ch).writtenPages || 0)) : 0;
  const was = pagesSigned(el.value);
  const v = Math.max(least, d > 0 ? (was < 0 ? Math.min(0, tenth(was + 1)) : was < 1 ? 1 : tenth(was + 1)) : was > 1 ? tenth(was - 1) : was > 0.5 ? 0.5 : was > 0 ? 0 : tenth(was - 1));
  if (d < 0 && v === least && floor > 0) floorToast(floor);
  el.value = (v < 0 ? '−' : '') + pagesField(Math.abs(v));
  logHint();
}

/** Des pages notées par erreur : la partie et la journée baissent ensemble. La journée ne passe pas sous zéro : le reste datait d'avant. */
function takeBack(leaf, pages, day, note) {
  const obj = leaf.ss || leaf.ch;
  const was = obj.writtenPages || 0;
  const next = Math.max(leafFloor(leaf), tenth(was - pages));
  const less = tenth(was - next);
  if (!less) { if (next > 0) floorToast(next); else toast(`« ${trunc(leafTitle(leaf), 28)} » est déjà à 0 page.`, 'warn'); return; }
  const snap = snapshotState();
  obj.writtenPages = next;
  noteManualPages(leaf, -less);
  const off = -noteDay(leaf.id, -less, day);
  if (note) state.journal[day] = [...(state.journal[day] || []), { p: 0, s: leaf.id, n: note, m: 0, t: nowHHMM() }];
  saveNow();
  closeModal('logModal');
  render();
  toast(`${fmt1(less)} ${pageWord(less)} en moins sur « ${trunc(leafTitle(leaf), 28)} »${!ownPart(leaf.id) ? '' : off ? ', et dans votre journée' : '. Vos journées ne changent pas'}.`, 'success',
    { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Pages remises') } });
}

function nowHHMM() {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

function saveLog() {
  const note  = document.getElementById('logNote').value.trim().slice(0, 240);
  const shareIt = document.getElementById('logShare').checked && promo.canShare();
  const day = logDayKey();
  if (_logMode === 'other') {
    // Une journée de thèse sans pages : elle compte dans le journal et dans la série
    if (!_logKind) { toast('Choisissez ce que vous avez fait', 'warn'); return; }
    closeModal('logModal');
    noteKind(_logKind, day, note);
    const s = myStreak();
    const said = `${kindName(_logKind)} : noté dans votre journal${s.count > 1 ? ` · ${s.count} jours de suite` : ''}`;
    if (shareIt && note) noteToPromo(note, 0, said); else toast(said, 'success');
    checkDailyGoal();
    return;
  }
  const pages = pagesSigned(document.getElementById('logPages').value);
  const leaf  = logLeaf();
  if (!pages && !note) { toast('Indiquez des pages ou une petite note', 'warn'); return; }
  const only = logDayOnly();
  if (pages && !leaf && !only) { toast('Choisissez une partie', 'warn'); return; }
  if (askWords(document.getElementById('logPages').value, said => { document.getElementById('logPages').value = said; saveLog(); })) return;
  if (pages < 0 && !only) { takeBack(leaf, -pages, day, note); return; }
  const snap = snapshotState();
  const from = only ? logFrom(pages) : null;
  if (only && state.group) {
    if (pages) addActivity(notePart(state, day, leaf.id, pages), day);
  } else if (only) {
    // Le texte suivi a ces pages : la journée se complète (ou se corrige), le plan ne bouge pas. Déjà comptées un jour
    // suivant, elles en reviennent ; pas encore lues, l'entrée du journal dira à la prochaine lecture qu'elles sont notées.
    addActivity(Math.max(-Math.max(0, writtenOn(state, day)), pages), day);
    if (from) addActivity(-from.p, from.day);
    else if (pages > 0 && !note) state.journal[day] = [...(state.journal[day] || []), { p: pages, s: null, n: '', m: 0, t: nowHHMM() }];
    fitParts(state, day);
  } else if (pages) {
    if (leaf.ss) leaf.ss.writtenPages = tenth((leaf.ss.writtenPages || 0) + pages);
    else leaf.ch.writtenPages = tenth((leaf.ch.writtenPages || 0) + pages);
    noteManualPages(leaf, pages);
    addActivity(pages, day);
    if (!note || state.group) notePart(state, day, leaf.id, pages, nowHHMM());
  }
  if (note) state.journal[day] = [...(state.journal[day] || []), { p: only && (from || pages < 0) ? 0 : pages, s: leaf && (!only || state.group) ? leaf.id : null, n: note, m: 0, t: nowHHMM() }];
  if (leaf && pages && !only) lsSet(curKey(), leaf.id);
  trackFrom(day);
  saveNow();
  closeModal('logModal');
  render();
  const s = myStreak();
  const said = pages && only && state.group ? sayDayOnly(leaf, pages, day) : pages < 0 ? `${relDay(day)} : ${fmt1(Math.max(0, writtenOn(state, day)))} ${pageWord(Math.max(0, writtenOn(state, day)))}. Votre plan ne change pas.` : pages
    ? `+${fmt1(pages)} ${pageWord(pages)} notée${pages >= 2 ? 's' : ''}${s.count > 1 ? ` · ${s.count} jours de suite` : ''}`
    : 'Note ajoutée à votre journal';
  // Une note partagée avec la promo se retire là-bas : on n'annonce pas d'« Annuler » qui n'en déferait que la moitié
  if (shareIt && note) noteToPromo(note, pages, said);
  else toast(said, 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, pages ? 'Pages retirées' : 'Note retirée') } });
  checkDailyGoal();
}
/** La note part aussi dans la promo : on le dit une fois qu'elle y est, avec de quoi la voir. Si elle n'y va pas, la promo dit pourquoi. */
async function noteToPromo(note, pages, said) {
  const sent = promo.addNote(note, pages);
  if (await Promise.race([sent, new Promise(ok => setTimeout(ok, 4000, null))]) === null) toast(said, 'success');      // le réseau traîne
  if (await sent) toast(`${said.replace(/\.$/, '')}. Votre note est dans la promo.`, 'success', { action: { label: 'Voir', fn: () => setView('promo') } });
  else if (!promo.hasFeed()) toast(said, 'success');
}

/* ============================================================
   AGENDA — la page est dans agenda.js ; ici, ce qu'elle emprunte à l'application.
============================================================ */
const agenda = createAgenda({
  url: APP_URL,
  state: () => mine(),
  changed(soon) { if (soon) saveDebounced(); else saveNow(); render(); },
  undo() { const snap = snapshotState(); return msg => restoreSnapshot(snap, msg); },
  live: () => livePending(),
  forecast: () => _lastForecast || foresee(),
  goals, openDay: k => openTeamDay(k),
  level: pages => heatLevel(pages),
  seconds: day => secondsOn(state, day, Date.now()),
  won: day => state.daily.won.includes(day),
  share: pauses => paceAsked(pauses),
  shift: shiftWords,
  others: () => _others.map(o => ({ name: o.name, deadline: o.s.deadline, words: wordsFor(o.s.workType) })),
  words: () => W(),
  kindName: k => kindName(k),
  pauseName: k => pauseName(k),
  pauseChoices: () => pauseChoices(state.workType, PAUSE_KINDS),
  // Le geste du jour, le même que sur le tableau de bord. À la main, ici, on choisit le nombre ; une relecture déjà notée laisse place à autre chose
  today() {
    if (state.group) return { label: 'Noter mes pages', icon: '', go: () => openLogModal('write') };
    const doc = trackedDoc();
    if (doc) return { label: 'Ouvrir mon document', icon: 'external', go: doc.go };
    const act = dayAct();
    if (act.read) return { label: 'Noter autre chose', icon: '', go: () => openLogModal('other') };
    return act.label === '+1 page' ? { label: 'Noter mes pages', icon: '', go: () => openLogModal('write') } : { ...act, go: primaryAction };
  },
  todaySaid,
  log(mode, day, note) { openLogModal(mode, day); if (note) document.getElementById('logNote').focus({ preventScroll: true }); },
  due: () => openDue(),
  // Mes rendez-vous d'écriture avec la promo ; go(id) : y entrer si c'est l'heure, sinon voir qui y vient
  meets: (from, to) => (currentUser ? promo.salon.meets(from, to) : []),
  meet: { go: id => promo.salon.openRdv(id), ask: id => promo.salon.crew(id) },
  deleteNote: (day, i) => deleteNote(day, i),
  // Corriger un jour : la partie proposée, le choix, ce que cela changera, le geste ; ou le déplacer
  fixAim: day => { const leaf = fixAim(day); return leaf ? leaf.id : ''; },
  fixParts: day => fixLeaves(day).map(l => ({ id: l.id, title: leafTitle(l), ch: l.ss ? l.ch.title : '' })),
  fixSaid, fixDay, moveDay,
  readLength, askWords: (raw, then, usual) => askWords(raw, said => then(pagesTyped(said)), usual),
  parts: dayParts,
  deposits: givesDoc,
  ui: { esc, fmt1, typo, icon, toast, openModal, workBits, sectionLabel, download: downloadBlob },
});
document.getElementById('whenModal').addEventListener('modal-close', () => { const { shut } = _answers; _answers = []; if (shut) shut(); });     // fermée sans répondre : rien ne change
agenda.bindExport(document.getElementById('calendarModal'));

/* ============================================================
   LE TEMPS D'ÉCRITURE — le défi du jour et son chrono sont dans defis.js ; ici, ce qu'ils empruntent à l'application.
============================================================ */
/** Le document suivi, s'il y en a un : le chrono l'ouvre avec lui. */
function trackedDoc() {
  const d = mainDoc();
  return d && { url: d.url, go: () => { window.open(d.url, '_blank', 'noopener'); liveStart(d.key); } };
}

/** Où l'on écrit d'habitude : l'éditeur, sauf si le suivi vient d'un document ou de pages notées à la main. */
const writesHere = () => writesFirst() || (!state.group && !(hasDocFiles() || Object.keys(state.activity).length));

const defis = createDefis({
  state: () => state,
  changed(soon) { if (soon) saveDebounced(); else saveNow(); render(); },
  undo() { const snap = snapshotState(); return msg => restoreSnapshot(snap, msg); },
  fresh: () => freshAccount(),
  current: () => _serverSynced || !!_saveTimer,
  dev: () => deviceId(),
  uid: () => (_loaded && currentUser ? currentUser.uid : ''),
  where: () => (writesHere() ? 'ici' : 'ailleurs'),
  counts: () => tracksText(),
  write: () => setView('write', true),
  open: () => openAgenda(),
  showing: () => _view === 'agenda',
  writing: () => _view === 'write' && document.body.classList.contains('wr-open'),
  doc: () => trackedDoc(),
  pages: day => writtenOn(mine(), day),
  // Les pages d'une séance ; null quand sa journée en a reçu depuis qu'elle a fini (had : ce qu'elle comptait alors)
  log: ({ day, had }) => (hasAutoDocs() ? { label: 'Mettre à jour mes pages', go: () => primaryAction() }
    : writtenOn(mine(), day) > had || allWritten() ? null
    : givesFirst() ? { label: 'Mettre à jour mes pages', go: () => primaryAction() }
    : { label: 'Noter mes pages', go: back => noteThen(back, day) }),
  rereading: () => allWritten(),
  streak: () => myStreak(),
  canJoker: () => canJoker(todayKey()),
  joker: day => putJoker(day || todayKey()),
  // Un jour manqué que le joker peut encore rattraper : { day, count, name } ; null s'il n'y en a pas
  lost() { const today = todayKey(); const x = rescue(mine(), today); return x && { ...x, name: dayBack(x.day, today) }; },
  share: { can: () => promo.hasFeed() && promo.canShare(), go: text => { setView('promo'); promo.draft(text, 'seance'); } },
  // Écrire à plusieurs : le chrono suit celui du salon (ensemble.js)
  room: { open: () => promo.salon.back(), leave: () => promo.salon.leave(), showing: () => promo.salon.showing(), ended: fin => promo.salon.ended(fin), over: () => promo.salon.over(), beside: () => promo.salon.beside(), crew: () => promo.salon.crew() },
  pace: () => paceAsked(),
  shift: shiftWords,
  exportDays: () => agenda.openExport(),
  sent: () => agenda.sentText(),
  title(text) { _chronoTitle = text; renderTitle(); },
  line: () => renderNext(),
  confetti: n => launchConfetti(n),
  get: lsGet, set: lsSet,
  ui: { esc, typo, fmt1, icon, toast, openModal, closeModal },
});

/* ============================================================
   MÉTHODES D'ÉCRITURE — ce qui coince, et comment s'y prendre (methodes.js)
============================================================ */
/** Ce que fait le bouton d'une méthode : { go, label } (label : quand le geste change de nom), ou null s'il n'a rien à ouvrir ici. */
function methodAct(name) {
  const doc = trackedDoc();
  const inText = _view === 'write' && document.body.classList.contains('wr-open');
  const resume = () => _writer.act('refocus');
  // Le chrono part, et l'on se retrouve là où l'on écrit ; ailleurs que dans l'éditeur, devant le chrono
  const minutes = n => ({ go() { defis.launch(n); if (inText) resume(); else if (_view !== 'write' && !defis.inRoom()) openAgenda(); } });
  const text = inText ? { label: 'Revenir à mon texte', go: resume }
    : writesHere() ? { go: () => setView('write', true) }
    : doc ? { label: state.group ? 'Ouvrir notre document' : 'Ouvrir mon document', go: doc.go } : null;
  const acts = {
    min10: () => minutes(10),
    min25: () => minutes(25),
    heure: () => ({ go() { openAgenda(); if (state.daily.on) defis.openSettings(); else defis.ask(); } }),
    defi: () => ({ go() { openAgenda(); if (!state.daily.on) defis.ask(); }, ...(state.daily.on ? { label: 'Voir mon défi' } : {}) }),
    avancee: () => ({ go: () => setView('these') }),
    texte: () => text,
    suite: () => text || { label: 'Ajouter une note', go() { openLogModal('write', todayKey()); document.getElementById('logNote').focus({ preventScroll: true }); } },
    partie: () => ({
      go() {
        const before = _view;
        setView(writesHere() ? 'write' : 'these');
        if (_view !== 'write') document.getElementById('planCard').scrollIntoView({ block: 'start' });
        else if (before !== 'write' && _writer) _writer.act('library');      // « Mes textes », même si un texte était resté ouvert
      },
    }),
    salon: () => (promo.hasFeed() ? { go() { setView('promo'); promo.act('together'); } } : null),
    raconter: () => (!promo.hasFeed() ? null
      : promo.canShare() ? { go() { setView('promo'); promo.draft('Mon texte en trois phrases : '); } } : { label: 'Voir la promo', go: () => setView('promo') }),
  };
  return acts[name]();
}
const methods = createMethods({
  work: () => state.workType,
  where() {
    const me = state.group && Groupe.peopleOf(state).find(x => x.me && x.target > 0);      // dans un groupe : où l'on en est de ses parties
    const t = totals();
    return { written: me ? me.written : t.written, target: me ? me.target : t.total, idle: idleDays(todayKey()) };
  },
  act: methodAct,
  ui: { esc, typo, icon, openModal, closeModal },
});
function openMethods(need, id) { if (requireReady()) methods.open(need, id); }

/* ============================================================
   FINIR À TEMPS — la date de rendu, les jours où l'on peut écrire, les pages par jour (rendu.js)
============================================================ */
const due = createDue({
  state: () => state,
  totals: () => (noLength() ? { ...totals(), total: 0, least: 0, open: true } : { ...totals(), least: leastIn(state.chapters) }),
  need: s => Groupe.teamForecast(s, totals(), todayKey()).need,
  words: () => W(),
  apply(fields, said) {
    const snap = snapshotState();
    if ('deadline' in fields && fields.deadline !== state.deadline) state.dueFrom = fields.deadline ? todayKey() : '';
    Object.assign(state, fields);
    saveNow();
    render();
    fillProjectDate();
    toast(said, 'success', { undo: true, action: { label: 'Annuler', fn: () => { restoreSnapshot(snap, 'Date et jours rétablis'); fillProjectDate(); } } });
  },
  aim(total) {
    const snap = snapshotState();
    const was = totals().total;
    aimTotal(total);
    saveNow();
    render();
    toast(`Objectif : ${fmtInt(totals().total)} pages au lieu de ${fmtInt(was)}.`, 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Objectif rétabli') } });
  },
  ui: { esc, fmt1, typo, icon, toast, openModal, closeModal },
});
function openDue() { if (requireReady()) due.open(); }

/* ============================================================
   PROJETS — les onglets du tableau de bord et la fenêtre « Mes projets » (projets.js)
============================================================ */
const projects = createProjects({
  list: projectList,
  open: openProject,
  add: addProject,
  teams: () => equipe.ready(),
  team: openGroup,
  remove: removeProject,
  shown: () => (promo.isMember() ? shownProject().id : null),
  show: showProject,
  ui: { esc, fmt1, typo, icon, openModal, closeModal },
});
function openProjects() { if (requireReady()) projects.openWindow(); }
/** Écrire à plusieurs : créer un groupe, ou entrer dans celui dont on a reçu le code. */
function openGroup(what) { if (requireReady()) equipe[what === 'code' ? 'code' : 'create'](); }
/** Un code dicté ou écrit au tableau se tape aussi sans compte : le plan se lit d'abord. Proposé seulement une fois les groupes ouverts. */
const openGroupCode = () => equipe.code();
async function offerCode() {
  const open = lsGet('jdb_groupes') || await partage.probe().catch(() => false);
  if (open) lsSet('jdb_groupes', '1');
  if (!currentUser) showIf('authCode', !!open);
}

/* ============================================================
   ÉCRITS DE GROUPE — les écrans sont dans equipe.js ; ici, ce qu'ils empruntent à l'application.
============================================================ */
const equipe = createEquipe({
  commun, partage,
  today: () => todayKey(),
  account: () => (currentUser ? currentUser.uid : ''),
  firstName: () => ((currentUser && currentUser.displayName) || '').trim().split(/\s+/)[0] || '',
  newId: uid,
  type: () => (planBlank() && !state.group ? state.workType : ''),            // demandé juste avant, à un compte tout neuf
  words: wordsFor,
  mine(id) {
    if (!id || id === _proj) return state.group || planBlank() ? null : { id: _proj, s: state };
    const other = _others.find(o => o.id === id && !o.s.group);
    return other ? { id, s: other.s } : null;
  },
  readPlan: (text, type) => planToChapters(parsePlanText(text), 0, [], type), isText: looksLikeDocument, linkHost,
  get: lsGet, set: lsSet,
  current: () => (state.group ? _proj : ''),
  stateOf: id => (id === _proj ? state : (_others.find(o => o.id === id) || {}).s || null),
  read: raw => normalizeState(raw),
  room: s => hasRoom(newRaw(s).projects), store: storeCopy, copy: copyOf, wrote: s => teamWrote(s), sent: sendLeft, texts: textsFor, give: giveTexts,
  forget: id => (currentUser ? forgetGroups(currentUser.uid, [id]).catch(e => console.warn('Textes d\'un groupe quitté :', e)) : null),
  open: id => openProject(id),
  settle: () => { if (_saveTimer) saveNow(); },
  seePlan,
  change(fn, said = '', more = {}) {
    if (!requireReady() || !state.group) return;
    const snap = snapshotState();
    fn(state);
    saveNow();
    render();
    if (said) toast(said, 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'C\'est annulé.') }, ...more });
  },
  edit: id => openPlanEdit(id),
  doc: () => mainDoc(),
  linkDoc: (link = '') => (link ? takeDocument('', link) : openDocxModal()),
  log: day => openLogModal('write', day, '1'),
  remind: ({ id, title, date, details }) => ({
    url: googleCalendarUrl({ title, date, details }),
    save: () => downloadBlob(new Blob([buildICS('Le Journal de Bord', [{ uid: `jdb-partie-${id}@lejournaldebord.org`, title, date, description: details, alarms: [{ trigger: '-PT15H' }] }])], { type: 'text/calendar;charset=utf-8' }), 'a-finir.ics'),
  }),
  ui: { esc, fmt1, typo, icon, toast, openModal, closeModal },
});
/** Dans un écrit de groupe : la fiche d'une partie, les personnes, qui fait quoi, un jour de la semaine, le message prêt. */
const inTeam = fn => (...x) => { if (requireReady() && state.group) fn(...x); };
const openPart = inTeam(id => equipe.part(id));
const openTeam = inTeam(() => equipe.team());
const openSplit = inTeam(() => equipe.split());
const tellGroup = inTeam(() => equipe.tell());
const openTeamDay = inTeam(k => { if (k > todayKey()) openAgenda(k); else equipe.day(k); });

/** Ouvre la page « Agenda », sur un jour donné du calendrier ou, sans jour, sur le temps d'écriture. */
function openAgenda(day) {
  if (!requireReady()) return;
  setView('agenda', day);
}

/* ============================================================
   SYNCHRO DU DOCUMENT — le tracker qui se remplit tout seul
   • 1re fois : un aperçu pour valider les correspondances.
   • Ensuite : un seul geste (fichier déposé n'importe où dans la
     page, ou bouton), sans aperçu tant que rien de nouveau
     n'apparaît dans le document. Toujours annulable.
   • Chrome / Edge sur ordinateur : le fichier reste « lié » à
     l'appareil et le suivi se met à jour au retour sur l'onglet.
   • Google Docs : le document se lie par son lien de partage et se
     relit de lui-même, sur tous les appareils (voir plus bas).
   • Un fichier peut contenir tout le manuscrit ou un seul chapitre.
   • Les pages sont celles du document : pagination réelle quand il
     la donne, mise en page simulée sinon (pages.js).
   Le fichier est lu sur l'appareil : rien n'est envoyé.
============================================================ */
let _dx = null;             // modèle affiché dans l'aperçu
let _linked = [];           // fichiers liés sur cet appareil : [{ key, name, handle }]
let _pendingReview = null;  // synchro automatique qui demande une vérification
let _aside = '';            // ce qu'une relecture a trouvé de nouveau hors du compte (docxAside), tant qu'on ne l'a pas dit
let _syncing = false;
let _lastAutoSync = 0;
// Dernier tour de synchro : heure de la dernière vérification réussie, fichiers à autoriser, liens illisibles
const _syncState = { at: 0, refused: 0, failed: 0, error: '' };
const _autoSkip = new Map(); // synchros annulées : ne pas les rejouer automatiquement
const _forceReview = new Set(); // documents dont on veut revoir le plan à la prochaine lecture

const REVISION_NOTE = 'Relecture et corrections (synchro Word)';
const NEW_CHAPTER = '+';    // portée « ce document est un chapitre de plus »

const canLink = () => typeof window.showOpenFilePicker === 'function' && 'indexedDB' in window;
/** Un téléphone ou une tablette sans souris : on y choisit un fichier par le bouton de tous les sites, il n'y reste pas lié. */
const touchOnly = () => matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches;
const keepsLink = () => canLink() && !touchOnly();
const hasDocFiles = () => Object.keys(state.docFiles).length > 0;
/** Google Docs liés : [[clé, fiche]]. */
/** Documents liés par un lien (Google Docs, Dropbox, lien direct) : relus sur tous les appareils. */
const linkEntries = () => Object.entries(state.docFiles).filter(([, f]) => f.gdoc || f.url);
/** Un document que le Journal sait relire seul : fichier lié sur cet appareil, ou document lié par un lien. */
const hasAutoDocs = () => !writerOn() && (_linked.length > 0 || linkEntries().length > 0);

/* ---------- Points d'entrée ---------- */

function updateWordButton() {
  const b = document.getElementById('wordBtn');
  const c = document.getElementById('wordChange');
  const known = hasDocFiles() || _linked.length > 0;
  // Les pages viennent de l'éditeur : le plan mène aux textes, l'import d'un document reste à côté
  const writes = writerOn();
  if (b) {
    b.textContent = writes ? (state.group ? 'Nos textes' : 'Mes textes') : state.group ? (known ? 'Mettre à jour nos pages' : state.link ? 'Notre document' : 'Suivre notre document') : known ? 'Mettre à jour mes pages' : 'Suivre mon document';
    b.previousElementSibling.querySelector('use').setAttribute('href', writes ? '#i-doc' : known ? '#i-sync' : '#i-upload');
  }
  if (c) {
    c.classList.toggle('hidden', !known && !writes);
    c.textContent = writes ? 'Importer un document' : 'Changer de document';
  }
}

/** Bouton « Word » du plan : le chemin le plus court selon la situation. */
function wordAction() {
  if (!requireReady()) return;
  if (writerOn()) setView('write');
  else if (hasAutoDocs()) syncAll({ manual: true });
  else if (hasDocFiles()) giveDoc();
  else openDocxModal();
}

/** Redonner son document au Journal : le choix du fichier s'ouvre tout de suite ; pour qui colle son texte, la case où le coller. */
function giveDoc() {
  if (!Object.values(state.docFiles).every(f => f.name === PASTE_NAME)) { pickWordFile(); return; }
  openDocxModal();
  document.getElementById('docxPasteBox').open = true;
  document.getElementById('docxPaste').focus();
}

function openDocxModal() {
  if (!requireReady()) return;
  if (_pendingReview && !_pendingReview.known) { openPendingReview(); return; }       // celui qu'on vient de lire attend toujours
  _dx = null;
  showDocxStep(1);
  setDocxError('');
  renderLinkedList();
  document.querySelectorAll('#docxStep1 details[open]').forEach(d => { d.open = false; });
  setText('docxMail', currentUser.email ? `, ${currentUser.email}` : '');
  openModal('docxModal');
}

/** Choix du fichier. Avec Chrome / Edge, on garde une référence pour le relire plus tard. */
async function pickWordFile() {
  if (!requireReady()) return;
  if (keepsLink()) {
    try {
      const handles = await window.showOpenFilePicker({
        types: [{ description: 'Document (Word, LibreOffice, PDF, LaTeX, Markdown, texte)', accept: {
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document': ['.docx', '.docm'],
          'application/vnd.oasis.opendocument.text': ['.odt', '.fodt'],
          'application/pdf': ['.pdf'],
          'application/rtf': ['.rtf'],
          'application/zip': ['.zip'],
          'text/plain': ['.txt', '.tex', '.md', '.qmd', '.rmd', '.typ', '.org', '.adoc', '.rst'],
        } }],
        multiple: true,
      });
      const items = [];
      for (const h of handles) items.push({ file: await h.getFile(), handle: h });
      handleDocxFiles(items);
      return;
    } catch (e) {
      if (e && e.name === 'AbortError') return; // fenêtre fermée par l'utilisateur
      console.warn('Sélecteur de fichiers :', e);
    }
  }
  document.getElementById('docxInput').click();
}

function showDocxStep(n) {
  document.getElementById('docxStep1').classList.toggle('hidden', n !== 1);
  document.getElementById('docxStep2').classList.toggle('hidden', n !== 2);
  const box = document.querySelector('#docxModal .modal');
  if (box) box.scrollTop = 0; // chaque étape se lit depuis le haut
}

function setDocxBusy(on) {
  document.getElementById('docxBusy').classList.toggle('hidden', !on);
  document.getElementById('docxDrop').classList.toggle('hidden', on);
}

/** link : l'erreur vient d'un lien collé, elle se lit juste sous son champ. */
function setDocxError(msg, link = false) {
  for (const id of ['docxError', 'gdocError']) {
    const el = document.getElementById(id);
    const mine = !!msg && (id === 'gdocError') === link;
    el.textContent = mine ? typo(msg) : '';
    el.classList.toggle('hidden', !mine);
  }
  showIf('gdocKeep', false);
}

function showDocxFailure(msg, link = false) {
  showDocxStep(1);
  renderLinkedList();
  setDocxError(msg, link);
  openModal('docxModal');
}

async function handleDocxFile(file, handle = null) {
  if (!file || !requireReady()) return;
  const input = document.getElementById('docxInput');
  if (input) input.value = '';
  _reading++;
  setDocxError('');
  setDocxBusy(true);
  const rank = _fileCount > 1 ? `${_fileCount - _fileQueue.length} sur ${_fileCount} : lecture` : 'Lecture';
  const busy = toast(`${rank} de ${trunc(file.name, 40)}…`, '', { key: 'docx', duration: 300000 });
  // Refermée pendant la lecture, la fenêtre ne se rouvre pas d'elle-même : l'aperçu attend qu'on le demande
  const modal = document.getElementById('docxModal');
  let left = false;
  const leave = () => { left = true; };
  if (!modal.classList.contains('hidden')) modal.addEventListener('modal-close', leave, { once: true });
  try {
    const res = await readDocument(file, readOptions(file.name, busy));
    modal.removeEventListener('modal-close', leave);
    busy.remove();
    routeDocument(res, file, handle, left ? { later: true } : undefined);
  } catch (e) {
    if (e && e.code === 'gdoc-shortcut' && e.link) {
      // Raccourci de Google Drive pour ordinateur : on lie le document qu'il désigne
      busy.remove();
      setDocxBusy(false);
      linkDocument(e.link);
      return;
    }
    console.error('document :', e);
    showDocxFailure(DOC_ERRORS[e && e.code] || 'Lecture impossible de ce fichier.');
  } finally {
    _reading--;
    if (!_fileQueue.length) _fileCount = 0;
    setDocxBusy(false);
    busy.remove();
    setTimeout(nextQueued, 600);
  }
}

/* Plusieurs fichiers d'un coup. S'ils forment un projet (LaTeX : fichier principal et chapitres ; Typst ;
   chapitres Markdown), ils sont assemblés en un seul document. Sinon ce sont des documents distincts
   (un fichier par chapitre) : ils sont lus l'un après l'autre, chacun avec son aperçu s'il en faut un. */
let _fileQueue = [];
let _fileCount = 0;  // documents déposés ensemble : « 1 sur 3 » pendant qu'on les lit
let _reading = 0;    // lectures en cours : la file n'avance pas tant qu'un fichier est encore en train d'être lu

/** list : FileList, ou [{ file, handle }]. */
async function handleDocxFiles(list) {
  const items = [...(list || [])].map(x => (x && x.file ? x : { file: x, handle: null })).filter(x => x.file);
  if (!items.length || !requireReady()) return;
  if (state.group && !items.every(x => /\.gdoc$/i.test(x.file.name))) { onlyOnline(); return; }        // un raccourci de Google Drive donne son lien
  if (items.length === 1) { handleDocxFile(items[0].file, items[0].handle); return; }
  const input = document.getElementById('docxInput');
  setDocxError('');
  let res = null;
  try { [res] = await Promise.all([parseProjectFiles(items.map(x => x.file)), _printsReady]); }
  catch (e) { console.error('projet :', e); showDocxFailure(DOC_ERRORS[e && e.code] || 'Lecture impossible de ces fichiers.'); if (input) input.value = ''; return; }
  if (input) input.value = '';
  if (res) {
    routeDocument(res, { name: `${res.project.main} (projet de ${res.project.files} fichiers)`, lastModified: Math.max(...items.map(x => x.file.lastModified || 0)) || null, size: null }, null,
      { key: fileKeyOf(`projet ${res.project.main}`) });
    return;
  }
  _fileQueue = items.slice(1);
  _fileCount = items.length;
  handleDocxFile(items[0].file, items[0].handle);
}

/** Fichier suivant de la file, dès que la fenêtre de synchro est refermée. */
function nextQueued() {
  if (!_fileQueue.length || !_loaded || !currentUser) { if (!currentUser) _fileQueue = []; return; }
  if (_reading > 0) return;                                  // la lecture en cours relancera la file en finissant
  const modal = document.getElementById('docxModal');
  if (modal && !modal.classList.contains('hidden')) return;
  const next = _fileQueue.shift();
  handleDocxFile(next.file, next.handle);
}

/** Titres du plan actuel : ils aident à situer les parties d'un PDF sans signets. */
const planTitles = () => state.chapters.flatMap(c => [{ title: c.title, level: 1 }, ...c.subsections.map(s => ({ title: s.title, level: 2 }))]);

/** Options de lecture d'un document ; un long PDF dit où il en est dans le message d'attente. */
function readOptions(name, busy) {
  return {
    planTitles: planTitles(),
    onProgress: (done, total) => {
      const sp = busy && busy.querySelector('span');
      if (sp && total > 40) sp.textContent = typo(`Lecture de ${trunc(name, 28)}… page ${done} sur ${total}`);
    },
  };
}

const DOC_ERRORS = {
  'pdf-password': 'Ce PDF est protégé par un mot de passe : le Journal ne peut pas le lire. Exportez-le sans protection, ou déposez le fichier d\'origine.',
  'pdf-broken': 'Ce PDF est illisible (fichier incomplet ou endommagé ?). Exportez-le de nouveau depuis votre logiciel, puis réessayez.',
  'pdf-lib': 'Impossible de charger le lecteur de PDF : vérifiez votre connexion internet, puis réessayez.',
  'pdf-fetch': 'Le PDF n\'a pas pu être téléchargé jusqu\'au bout. Réessayez dans un instant.',
  'old-doc': 'Ce fichier est au format .doc (ancien Word). Ouvrez-le dans Word, puis Fichier > Enregistrer sous > Document Word (.docx), et réessayez.',
  'pages': 'Ce fichier vient de Pages. Dans Pages : Fichier, Exporter vers, PDF (pages exactes) ou Word, puis déposez le fichier obtenu.',
  'not-docx': 'Format non reconnu. Le Journal lit Word (.docx), LibreOffice (.odt), PDF, RTF, LaTeX (.tex, ou le projet en .zip), Markdown, Quarto, Typst et le texte simple. Depuis Google Docs : liez votre document par son lien, ou Fichier, Télécharger, Microsoft Word.',
  'zip-empty': 'Cette archive ne contient pas de document que le Journal sait lire (Word, LibreOffice, PDF, projet LaTeX ou Markdown).',
  'zip-crypt': 'Cette archive est protégée par un mot de passe : le Journal ne peut pas l\'ouvrir.',
  'scriv': 'Ce fichier vient de Scrivener. Dans Scrivener : Fichier, Compiler, au format PDF ou Word (.docx), puis déposez le fichier obtenu.',
  'image': 'Une image ne contient pas de texte lisible. Déposez le fichier de votre manuscrit (Word, LibreOffice, PDF…).',
  'epub': 'Les livres numériques (EPUB) ne sont pas lus. Exportez votre manuscrit en PDF ou en Word (.docx).',
  'not-text': 'Ce fichier est un tableur ou une présentation, pas un document texte.',
  'too-big': 'Ce fichier texte est trop volumineux pour être lu ici.',
  'zip-lib': 'Impossible de charger le lecteur de fichiers : vérifiez votre connexion internet.',
  'bad-xml': 'Le document semble endommagé : ouvrez-le et réenregistrez-le.',
  'gdoc-link': 'Ce lien n\'est pas celui d\'un document Google Docs. Ouvrez votre document, copiez l\'adresse de la page (elle commence par docs.google.com/document), puis collez-la ici.',
  'gdoc-private': 'Ce document n\'est pas partagé. Dans Google Docs : Partager, puis Accès général, « Tous les utilisateurs disposant du lien » (Lecteur suffit). Réessayez ensuite.',
  'gdoc-404': 'Document introuvable : vérifiez le lien (document supprimé ou adresse incomplète ?).',
  'gdoc-busy': 'Google Docs ne répond pas pour le moment. Réessayez dans quelques minutes.',
  'gdoc-slow': 'Google Docs met trop de temps à préparer ce document. Réessayez, ou téléchargez-le (Fichier, Télécharger, Microsoft Word) et déposez le fichier ici.',
  'gdoc-offline': 'Pas de connexion internet : impossible de lire le document Google Docs pour le moment.',
  'link-bad': 'Ce n\'est pas un lien que le Journal sait lire. Collez le lien de partage de votre document Google Docs, ou celui d\'un fichier Dropbox (Partager, puis Copier le lien).',
  'link-http': 'Ce lien commence par « http:// ». Le Journal ne peut lire que des adresses sécurisées (https).',
  'link-folder': 'Ce lien mène à un dossier. Collez plutôt le lien du fichier lui-même : ouvrez le dossier, puis Partager et Copier le lien sur le fichier de votre manuscrit.',
  'link-dropbox': 'Ce lien Dropbox n\'est pas un lien de partage. Dans Dropbox : sur votre fichier, Partager, puis Copier le lien, et collez-le ici.',
  'link-onedrive': 'OneDrive et SharePoint ne laissent pas un site lire un fichier partagé. Sur Chrome ou Edge (ordinateur), choisissez plutôt le fichier dans votre dossier OneDrive : il restera lié et se mettra à jour tout seul. Sinon, déposez-le ici.',
  'link-drive': 'Ce lien mène à un fichier stocké dans Google Drive, pas à un document Google Docs : le Journal ne peut pas le lire directement. Ouvrez-le avec Google Docs (puis collez le lien de ce document), ou téléchargez-le et déposez-le ici.',
  'link-gother': 'Ce lien Google n\'est pas celui d\'un document texte (Google Docs). Ouvrez votre manuscrit dans Google Docs et collez son adresse.',
  'link-overleaf': 'Overleaf ne laisse pas lire un projet par son lien. Dans Overleaf : téléchargez le PDF (pages exactes) et déposez-le ici.',
  'link-private': 'Le Journal n\'a pas pu lire ce lien. Vérifiez qu\'il s\'agit bien d\'un lien de partage ouvert à « toute personne disposant du lien », et que le fichier existe toujours. Certains hébergeurs n\'autorisent pas la lecture depuis un site : dans ce cas, déposez le fichier.',
  'link-404': 'Fichier introuvable à cette adresse : le lien a peut-être été désactivé, ou le fichier déplacé. Copiez de nouveau son lien de partage.',
  'link-busy': 'L\'hébergeur du fichier ne répond pas pour le moment. Réessayez dans quelques minutes.',
  'link-slow': 'Le téléchargement du fichier prend trop de temps. Réessayez, ou déposez le fichier ici.',
  'link-offline': 'Pas de connexion internet : impossible de lire le fichier lié pour le moment.',
  'group-save': 'La lecture n\'a pas pu être enregistrée pour le groupe. Vérifiez votre connexion, puis réessayez.',
  'group-plan': 'Votre document n\'est pas encore relié. Recommencez : ses pages iront dans ce plan.',
  'link-format': 'Ce lien ouvre une page web, pas le fichier lui-même. Collez le lien de partage du fichier (dans Dropbox : Partager, puis Copier le lien).',
};

/** Texte collé (Google Docs, Word, LibreOffice, LaTeX…) : le presse-papiers garde les titres. */
function importPasted(html, text) {
  if (!requireReady()) return;
  if (state.group) { onlyOnline('Un texte collé reste sur votre appareil'); return; }
  setDocxError('');
  let res;
  try { res = parsePasted({ html, text }); }
  catch (e) { console.error('collage :', e); showDocxFailure('Lecture impossible du texte collé.'); return; }
  if (res.totalWords < 30) {
    showDocxFailure('Le texte collé est trop court. Dans votre document : tout sélectionner (Ctrl + A), copier (Ctrl + C), puis coller ici (Ctrl + V).');
    return;
  }
  routeDocument(res, { name: PASTE_NAME, lastModified: null, size: null }, null);
}

function handleDocPaste(e) {
  const cd = e.clipboardData;
  if (!cd) return;
  const html = cd.getData('text/html');
  const text = cd.getData('text/plain');
  if (!html && !text) return;
  e.preventDefault();
  importPasted(html, text);
}

/** Un document vient d'être lu : aperçu la première fois (ou s'il y a du nouveau), sinon mise à jour directe. */
async function routeDocument(res, file, handle, extra) {
  const m = buildDocxModel(res, file, handle, extra);
  if (!m.rows.length && m.planEmpty) {
    if (res.kind === 'pdf') {
      showDocxFailure(res.scanned
        ? `« ${file.name} » fait ${fmtInt(res.totalPages)} pages, mais ne contient pas de texte lisible (pages scannées ?). Déposez plutôt le fichier d'origine, ou un PDF exporté depuis votre logiciel.`
        : `Aucun titre repéré dans « ${file.name} » (${fmtInt(res.totalPages)} pages, ${fmtInt(res.totalWords)} mots) : ce PDF n'a pas de signets, et ses titres ne se distinguent pas du texte. Exportez-le avec ses signets (LaTeX : extension hyperref ; Word : Enregistrer sous, PDF, Options, « Créer des signets à l'aide des titres »), ou déposez le fichier d'origine.`);
      return;
    }
    const how = res.kind === 'docx' || res.kind === 'odt' || res.kind === 'html' || res.kind === 'rtf'
      ? 'Appliquez le style « Titre 1 » à vos chapitres et « Titre 2 » à vos sous-parties, puis réessayez.'
      : 'Commencez vos chapitres par « Chapitre 1 », ou utilisez \\chapter{…} (LaTeX) ou « # Titre » (Markdown), puis réessayez.';
    showDocxFailure(`Aucun titre détecté dans « ${file.name} » (${fmtInt(res.totalWords)} mots). ${how}`);
    return;
  }
  if (!m.clean && extra && extra.later) holdDocxPreview(m);
  else if (!m.clean) openDocxPreview(m);
  else if (await applyDocx(m, true) === 'same') {
    const side = tellAside();
    const out = side || m.was ? '' : leftOut([m.key]);
    toast(m.was ? `« ${trunc(m.name, 30)} » est suivi maintenant, à la place de « ${trunc(m.was, 30)} ». ${side || 'Rien de nouveau dans ce document.'}` : side ? `Relu. ${side}` : `Déjà à jour : rien de nouveau dans ce document.${out && ` ${out}`}`, 'success', { key: 'docx', ...(out ? { duration: 8000 } : {}) });
  }
}

function openDocxPreview(m) {
  _dx = m;
  setDocxError('');
  renderDocxPreview();
  // Le nombre de pages et le niveau des chapitres restent repliés, sauf quand il y a de quoi les vérifier
  const { res } = m;
  document.getElementById('docxMore').open = m.review || m.suggest || m.recount || (m.k !== 1 && !m.scaled) || res.pageSource === 'density' || (res.headingSource === 'layout' && res.kind !== 'pdf');
  showDocxStep(2);
  openModal('docxModal');
}

/** Lu pendant que la personne faisait autre chose : on le dit, et l'aperçu s'ouvre quand elle le veut. */
function holdDocxPreview(m) {
  _pendingReview = m;
  renderPrimary();
  toast(`« ${trunc(m.name, 34)} » est lu : ${fmtInt(Math.max(1, m.res.totalPages))} ${pageWord(m.res.totalPages)}.`, 'success', { key: 'docx', hold: true, duration: 20000, action: { label: 'Voir le plan', fn: openPendingReview } });
}

/** L'aperçu qu'une relecture a mis de côté : il se refait d'après le plan d'aujourd'hui, qui a pu changer depuis. */
function openPendingReview() {
  const old = _pendingReview;
  if (!old) return;
  _pendingReview = null;
  const m = buildDocxModel(old.res, { name: old.name, lastModified: old.mtime, size: old.size }, old.handle, { key: old.key, gdoc: old.gdoc, url: old.url, sig: old.sig, day: old.day, review: old.review, from: state.group ? old.from : undefined });
  if (m.idle) { docxIdle(m); return; }
  openDocxPreview(m);
  renderPrimary();
}

/* ---------- Modèle : rapprocher le document et le plan (parties.js) ---------- */

/** Titre proposé pour le chapitre que forme un document : son titre unique, sinon le nom du fichier. */
function docxDefaultTitle(m) {
  const tops = buildOutline(m.res.segments, m.res.frontWords, 'auto').chapters.filter(c => !isSidePart(c.title));
  const roots = m.res.segments.filter(s => s.level === Math.min(...m.res.segments.map(x => x.level)));
  if (roots.length === 1 && roots[0].title) return roots[0].title;
  if (tops.length === 1) return tops[0].title;
  const base = String(m.name).replace(NAME_EXT, '').replace(/[_-]+/g, ' ').trim();
  return base && m.name !== PASTE_NAME ? base.charAt(0).toUpperCase() + base.slice(1) : 'Nouveau chapitre';
}

/**
 * Devine ce qu'est un fichier inconnu : tout le manuscrit (''), un chapitre du plan (son identifiant)
 * ou un chapitre de plus (NEW_CHAPTER), pour celles et ceux qui rédigent un fichier par chapitre.
 */
function detectScope(res, fileName) {
  if (planBlank()) return '';
  const tops = buildOutline(res.segments, res.frontWords, 'auto').chapters.filter(c => !isSidePart(c.title));
  const known = tops.map(c => state.chapters.filter(ch => titleScore(c.title, ch.title) >= 0.55).sort((a, b) => titleScore(c.title, b.title) - titleScore(c.title, a.title))[0]);
  const base = String(fileName).replace(NAME_EXT, '');
  const named = fileName !== PASTE_NAME; // un texte collé n'a pas de nom qui renseigne
  const perChapter = Object.values(state.docFiles).some(f => f.scope);
  // Un seul chapitre, déjà au plan parmi d'autres, et le nom du fichier le dit : ce fichier est ce chapitre
  if (tops.length === 1 && known[0] && state.chapters.length > 1
    && (perChapter || (named && (titleScore(base, known[0].title) >= 0.55 || /\b(chap|chapitre|chapter|partie|section)/i.test(base))))) return known[0].id;
  if (known.some(Boolean)) return '';
  const secs = buildOutline(res.segments, res.frontWords, 'auto', { single: true }).chapters;
  let best = '';
  let bestScore = 0;
  for (const ch of state.chapters) {
    let score = named && titleScore(base, ch.title) >= 0.55 ? 1.5 : 0;
    score += secs.filter(c => ch.subsections.some(s => titleScore(c.title, s.title) >= 0.55)).length;
    if (score > bestScore) { bestScore = score; best = ch.id; }
  }
  if (bestScore >= 1) return best;
  // Rien ne correspond au plan. Si l'on travaille déjà fichier par chapitre, ou si le fichier se présente
  // comme un chapitre (un seul titre qui coiffe tout, ou son nom le dit), c'est un chapitre de plus.
  const oneTitle = tops.length <= 1;
  const saysChapter = named && tops.length < 3 && /\b(chap|chapitre|chapter|partie|part|section|intro|conclu)/i.test(base);
  return perChapter || oneTitle || saysChapter ? NEW_CHAPTER : '';
}

/* Ce qu'on retient des parties d'un document (docIgnore) : fichier | titre du chapitre, vide pour un chapitre | titre.
   Seule, cette clé dit : décochée par la personne. Précédée de « + » : gardée, alors qu'on la laisserait de côté (bibliographie,
   annexes…) ; de « * » : retirée du plan, où ce document la portait ; de « = » : non comptée à la dernière lecture. */
const ignoreKey = (m, r, c, chapter = '') => `${m.key}|${c ? chapter || (r.locked ? '#' + r.map : normalizeTitle(r.title)) : ''}|${normalizeTitle((c || r).title)}`;
/** Un chapitre renommé dans le document garde les choix faits sous son ancien titre. */
function ignoreKeys(m, r, c) {
  const at = c && !r.locked && r.map ? findCh(r.map) : null;
  const before = at && at.docFile === m.key && at.docKey && at.docKey !== normalizeTitle(r.title) ? [ignoreKey(m, r, c, at.docKey)] : [];
  return [ignoreKey(m, r, c), ...before];
}
const noted = (keys, sign = '') => keys.some(k => state.docIgnore.includes(sign + k));
/** Une partie quitte le plan : ses clés, sous le nom qu'elle a dans son document (« ~ » : dans un chapitre qu'on ne connaît pas). */
function removedKeys(ch, p) {
  const f = state.docFiles[p.docFile];
  const home = ch.docFile === p.docFile && ch.docKey ? ch.docKey : '';
  const at = where => `*${p.docFile}|${where}|${p.docKey}`;
  if (p === ch) return [at('')];
  // « Méthode, début » porte le texte du chapitre lui-même
  return [at(f && f.scope === ch.id ? '#' + ch.id : home || '~'), ...(home === p.docKey ? [at('')] : [])];
}

function defaultInclude(m, r, c) {
  const n = c || r;
  const keys = ignoreKeys(m, r, c);
  if (noted(keys, '+')) return true;
  if (noted(keys)) return false;
  // Décochée, ou suivie, puis renommée ou changée de chapitre : c'est toujours elle
  const was = m.past && m.past.get(n);
  if (was && was.o.why === 'user') return false;
  if (!n.aside) return true;                                            // bibliographie, annexes, page de garde… (buildDocxRows)
  if (m.replace) return false;                                          // un autre découpage : la bibliographie n'est plus dans un chapitre
  if (was && !was.o.why) return true;
  const mine = partsOf(state.chapters).filter(p => p.docFile === m.key && p.docKey);
  if (mine.some(p => p.docKey === normalizeTitle(n.title))) return true;
  // « Annexes », gardée exprès et renommée depuis : c'est toujours elle
  const titles = new Set(m.nodes.map(x => normalizeTitle(x.n.title)));
  return mine.some(p => !titles.has(p.docKey) && isSidePart(p.docKey) && titleScore(n.title, p.docKey) >= SAME_TITLE);
}
const SAME_TITLE = 0.55;   // deux titres assez proches pour être ceux de la même partie

/** La pagination vient-elle du document lui-même (et non d'une estimation) ? */
const exactPages = res => res.pageSource === 'pdf' || res.pageSource === 'word';

/** Ce qui, dans le nom d'un fichier, n'en dit que la version : « memoire_v2 », « memoire (1) », « Copie de memoire », « memoire final 12-03 ». */
const VERSION_WORD = /^(v|ver|version|vf|rev|copie|copy|de|du|of|finale?|def|definiti(f|ve)|corr|corrigee?|relue?|revue?|nouveau|nouvelle|new|ok|bis|ter|draft|brouillon|envoi|v?\d+[a-z]?)$/;
/** … mais le numéro d'un tome ou d'un chapitre en fait un autre texte. */
const PART_WORD = /^(tome|t|vol|volume|livre|partie|part|chapitre|chap|ch|section|annexe|cahier|acte|article|dossier|devoir|m|l|s)$/;
const fileStem = name => normalizeFull(String(name || '').replace(NAME_EXT, '')).replace(/([a-z])(?=\d)/g, '$1 ').split(' ')
  .filter((w, i, all) => !VERSION_WORD.test(w) || (/^\d/.test(w) && i > 0 && PART_WORD.test(all[i - 1]))).join(' ');
/** Deux fichiers dont le texte se lit de la même façon, phrase pour phrase. */
const fileKind = name => (/\.(docx|docm|dotx|odt|fodt|rtf)$/i.test(name) ? 'word' : ((String(name).match(NAME_EXT) || [])[1] || '').toLowerCase());
/**
 * La clé d'un fichier : son nom. On enregistre souvent son texte sous un autre (« memoire_v2 », « memoire (1) », la date du jour) : c'est
 * alors le document déjà suivi dont il reprend le texte, et sa lecture se compare à la précédente. Le dernier donné est celui qu'on suit.
 */
function docKeyOf(name, res) {
  const own = fileKeyOf(name), kind = fileKind(name);
  const files = Object.entries(state.docFiles).filter(([, f]) => !f.gdoc && !f.url && f.name !== PASTE_NAME && fileKind(f.name) === kind);
  if (state.docFiles[own] || !kind || !files.length) return own;
  const same = files.find(([, f]) => fileKeyOf(f.name) === own);
  if (same) return same[0];
  const scope = detectScope(res, name), stem = fileStem(name);
  const now = res.prints ? tally(res.prints) : null;
  const titles = new Set(res.segments.map(s => normalizeTitle(s.title)).filter(Boolean));
  let best = own, most = 0;
  for (const [k, f] of files) {
    if ((f.scope || '') !== scope) continue;
    const alike = !!stem && fileStem(f.name) === stem;
    const base = _prints.get(k);
    let score = 0;
    if (base && now) {
      const l = likeness(tally(base.rest && base.seg ? joinPrints(base, base.rest) : base), now);
      if (l.kept >= 0.5 && (alike || l.from >= 0.5)) score = l.same;
    } else if (alike) {
      // Lu sur un autre appareil : ses titres, qui sont au plan
      const theirs = partsOf(state.chapters).filter(p => p.docFile === k && p.docKey && !COMMON.test(p.docKey));
      const kept = theirs.filter(p => titles.has(p.docKey)).length;
      if (kept >= 2 && kept >= theirs.length * 0.6) score = kept;
    }
    if (score > most) [best, most] = [k, score];
  }
  return best;
}

/**
 * extra : { key, gdoc, sig } pour un document Google Docs (clé stable tirée de son identifiant,
 * signature de son texte pour savoir plus tard s'il a changé) ; quiet et day : relecture demandée par le suivi en direct.
 */
function buildDocxModel(res, file, handle, extra = {}) {
  const key = extra.key || docKeyOf(file.name, res);
  const known = state.docFiles[key] || null;
  const m = {
    key, name: file.name, res, handle: handle || null, known,
    // Le nom sous lequel on le suivait : ce fichier le remplace
    was: known && !known.gdoc && !known.url && fileKind(known.name) && fileKind(file.name) && known.name !== file.name.slice(0, 200) ? known.name : '',
    gdoc: extra.gdoc || (known && known.gdoc) || null, url: extra.url || (known && known.url) || null, sig: extra.sig || null,
    mtime: Number.isFinite(file.lastModified) ? file.lastModified : null,
    size: Number.isFinite(file.size) ? file.size : null,
    // Quand ce texte a été enregistré : la date écrite dans le fichier, si elle est d'avant celle du téléchargement. Un export de Google Docs n'en a pas
    saved: extra.gdoc || (known && known.gdoc) ? null : Math.min(res.savedAt || Infinity, Number.isFinite(file.lastModified) ? file.lastModified : Infinity, Date.now() + 60000),
    k: 1,              // correction du nombre de pages (« ce document fait N pages »)
    wpp: res.wpp,      // mots par page des parties suivies (recalculé à chaque évaluation)
    recount: false,    // document déjà suivi avec l'ancien calcul (mots par page) : on explique le changement
    planEmpty: planBlank(),
    // Niveau de titre des chapitres : celui retenu pour ce fichier, sinon repéré automatiquement.
    // Un fichier synchronisé avant la 3.1 garde son ancien découpage tant qu'on ne le revoit pas.
    level: known ? (known.level || 'legacy') : 'auto',
    // scope : la partie du plan que ce fichier est à lui seul ; whole : il est tout le texte, ce qui était noté ailleurs n'y est plus compté
    scope: '', whole: false, keep: true, newTitle: '', rows: [], totalTarget: 0, out: null, delta: 0,
    count: false, clean: false, replace: false, suggest: false, review: _forceReview.delete(key) || !!extra.review, quiet: !!extra.quiet, most: extra.most || 0, day: extra.day || null,
    // Dans un groupe : ce qu'il savait de ce document quand la lecture a commencé (applyShared), et si quelqu'un l'a demandée
    from: extra.from !== undefined ? extra.from : state.group ? partage.seen(_proj, key) : null, auto: !!extra.auto,
  };
  if (m.saved > Date.now() + 1000) m.saved = null;        // ni l'un ni l'autre ne le dit, ou une horloge en avance
  if (known) {
    if (known.pv === 2) {
      // La correction vaut pour la source de pages avec laquelle elle a été donnée
      if (known.k && known.src === res.pageSource) m.k = known.k;
      // Google Docs n'a pas donné ses pages cette fois, ou le même texte vient d'un logiciel qui ne les note pas : une estimation, à la
      // mesure de la dernière lecture exacte (ce qu'elle disait de la simulation, sinon des mots par page)
      else if (['pdf', 'word'].includes(known.src) && !exactPages(res)) {
        const k = known.cal && res.pageSource === 'layout' ? known.cal * (known.k || 1) : known.wpp && res.totalPages > 0 ? (res.totalWords / known.wpp) / res.totalPages : 0;
        if (k >= 0.4 && k <= 2.5) { m.k = k; m.scaled = true; }
      }
    } else {
      m.recount = true;
      // L'ancien réglage « mots par page » avait été ajusté à la main : on le traduit en nombre de pages
      if (!exactPages(res) && known.wpp && res.legacyWpp && res.totalPages > 0
          && Math.abs(known.wpp - res.legacyWpp) / res.legacyWpp > 0.03) {
        m.k = clamp((res.totalWords / known.wpp) / res.totalPages, 0.4, 2.5);
      }
    }
    // Ce chapitre n'est plus au plan, ou plus sous cette forme : le fichier reste un chapitre, à retrouver
    if (known.scope) m.scope = Plan.find(state.chapters, known.scope) ? known.scope : NEW_CHAPTER;
  } else m.scope = detectScope(res, file.name);
  const body = o => o.chapters.filter(c => !isSidePart(c.title)).length;
  m.autoLevel = buildOutline(res.segments, res.frontWords, 'auto').chapterLevel;
  if (m.level === 'legacy' && !m.scope
      && body(buildOutline(res.segments, res.frontWords, 'legacy')) <= 1
      && body(buildOutline(res.segments, res.frontWords, 'auto')) >= 3) {
    // Ancien découpage manifestement raté (tout le document pris pour un chapitre) : on propose le nouveau
    m.level = 'auto';
    m.suggest = true;
  }
  m.whole = !known && !m.scope && !m.planEmpty;
  buildDocxRows(m);
  if (m.whole && !docxIsWhole(m)) { m.whole = false; evaluateDocx(m); }
  if (m.whole && !docxFollowsPlan(m)) { m.keep = false; evaluateDocx(m); }
  // Pris pour tout le texte, il ferait nettement baisser le total : à la personne de le dire, rien n'est coché d'avance
  if (m.whole && docxNote(m).warn) { m.unsure = true; m.falls = [0, 0]; }        // falls : de combien de pages à combien, redit à chaque dessin
  // Le chapitre de ce fichier a quitté le plan, et ses morceaux n'y sont pas tous : à la personne de dire où il va
  if (known && m.scope === NEW_CHAPTER && m.out && m.out.added.length) { m.review = true; m.clean = false; }
  m.count = !!(known && Number.isFinite(known.inclWords));
  // Une version plus ancienne, prise par erreur dans les téléchargements : les dates écrites dans les deux fichiers le disent, celles des
  // téléchargements à défaut. Certains programmes écrivent toujours la même (2013) : trois ans d'écart ne disent rien
  const [mine, theirs] = known && m.saved && known.saved && known.saved - m.saved < 1100 * 86400000 ? [m.saved, known.saved] : m.was ? [m.mtime, known.mtime] : [];
  m.older = !!(mine && theirs && mine < theirs - 60000 && m.delta && !m.quiet);
  if (m.was && !m.older && m.out && m.out.gone.some(x => x.pages > 0)) {
    // Sous un autre nom, il lui manque des parties : un extrait, peut-être. À la personne de le dire, comme pour un fichier inconnu
    if (key !== fileKeyOf(file.name)) return buildDocxModel(res, file, handle, { ...extra, key: fileKeyOf(file.name) });
    m.clean = false;
  }
  if (m.older) m.clean = false;
  return m;
}

/**
 * Le document suit-il le plan, dont le reste est encore à écrire ? Non si ce plan est un modèle jamais commencé, et que le
 * document a ses propres titres, ou déjà le sien jusqu'à la conclusion : ce qu'il n'a pas n'a plus de raison d'être là.
 */
function docxFollowsPlan(m) {
  const absent = docxSpare(m);
  if (!absent.length || m.out.cleared.length) return true;
  const nodes = m.rows.filter(r => r.include).flatMap(r => [r, ...r.children.filter(c => c.include)]);
  const ends = nodes.some(n => /^conclusion/.test(normalizeTitle(n.title)));
  if (!ends && nodes.some(n => n.map && !/^introduction/.test(normalizeTitle(n.title)))) return true;
  return !absent.every(x => modelTitles().has(normalizeTitle(x.title)) && typeof state.writer.own[x.id] !== 'boolean');
}
/** Ce que le plan a, que ce document n'a pas, et que l'on peut en retirer. Dans un groupe : jamais une partie dont quelqu'un s'occupe, ou déjà commencée. */
const docxSpare = m => (!m.out ? [] : state.group ? m.out.absent.filter(x => Groupe.spare(state, x.id)) : m.out.absent);
/** Les titres des modèles de plan. */
const modelTitles = () => new Set(PLAN_TEMPLATES.flatMap(t => t.chapters.map(c => normalizeTitle(c.title))));
/** Le plan n'est-il encore qu'un modèle, où rien n'a été écrit ni découpé ? */
const planIsModel = () => writtenPages() < 0.05 && !Object.keys(state.docFiles).length && !Object.values(state.writer.own).some(x => typeof x === 'boolean')
  && state.chapters.every(ch => !ch.subsections.length && modelTitles().has(normalizeTitle(ch.title)));

/**
 * Un document vu pour la première fois est-il tout le texte ? Oui, le plus souvent. Non s'il ne reprend presque rien du
 * document suivi jusqu'ici : ils se complètent. Non plus si toutes ses parties sont au plan, et que des pages sont notées
 * ailleurs, sur des parties qu'il n'a pas.
 */
function docxIsWhole(m) {
  if (!m.out) return true;
  if (m.out.beside.length) return false;
  const old = new Set(m.out.instead);                                   // la version d'avant : ce qu'elle seule avait n'est pas écrit ailleurs
  const apart = m.out.cleared.reduce((s, x) => { const at = Plan.find(state.chapters, x.id); return s + (at && old.has((at.ss || at.ch).docFile) ? 0 : x.pages); }, 0);
  return m.out.added.length > 0 || apart < Math.max(1, writtenPages() * 0.15);
}

function buildDocxRows(m) {
  const res = m.res;
  const at = m.scope && m.scope !== NEW_CHAPTER ? Plan.find(state.chapters, m.scope) : null;
  if (m.scope && m.scope !== NEW_CHAPTER && !at) m.scope = '';
  const home = at && (at.ss || at.ch);
  const single = !!m.scope; // le fichier est un chapitre : ses titres de premier niveau en sont les sous-parties
  const o = buildOutline(res.segments, res.frontWords, single ? 'auto' : m.level, { single, frontPages: res.frontPages });
  m.outline = o;
  // Un document suivi que l'on découpe autrement : le plan se refait d'après lui
  m.replace = !!m.known && !m.known.scope && !single && !m.planEmpty && String(m.level) !== String(m.known.level || 'legacy');
  const node = (title, words, pages, segs) => ({ title, words, pages: pages || 0, segs: segs || [], include: true, map: '', target: 0, pg: 0, set: false, asked: false });
  if (single) {
    if (!home && !m.newTitle) m.newTitle = docxDefaultTitle(m).slice(0, 300);
    m.rows = [{
      ...node(home ? home.title : m.newTitle, res.totalWords, res.totalPages, [-1, ...(o.frontSegs || [])]),
      ownWords: o.front, ownPages: o.frontPages, locked: true, map: home ? home.id : '',
      children: o.chapters.map(c => node(c.title, c.words, c.pages, [...c.segs, ...c.children.flatMap(k => k.segs)])),
    }];
  } else {
    m.rows = o.chapters.map(c => ({
      ...node(c.title, c.words, c.pages, c.segs), label: c.label || '', ownWords: c.ownWords, ownPages: c.ownPages || 0,
      children: c.children.map(x => node(x.title, x.words, x.pages, x.segs)),
    }));
  }
  // Ce qui n'est pas du texte (bibliographie, annexes, page de garde…) : laissé de côté tant qu'on ne le coche pas
  let from = o.frontPages || 0;
  const long = Math.max(1, res.totalPages || 0);
  const far = single ? new Set() : afterSources(m.rows.map(r => { const x = { title: r.title, pages: r.pages, at: from / long }; from += r.pages; return x; }));
  m.rows.forEach((r, i) => {
    r.aside = !r.locked && (far.has(i) || isSidePart(r.title));
    const sides = single ? r.children.map(c => isSidePart(c.title)) : sideSections(r.children.map(c => c.title));
    r.children.forEach((c, j) => { c.aside = !r.aside && sides[j]; });         // « Annexes », cochée, l'est avec tout ce qu'elle contient
  });
  docxText(m);
  if (m.planEmpty && !m.totalTarget) {
    for (const r of m.rows) { r.include = r.locked || defaultInclude(m, r); for (const c of r.children) c.include = defaultInclude(m, r, c); }
    const pages = m.rows.filter(r => r.include).reduce((s, r) => s + docxChapterPages(r), 0) * m.k;
    m.totalTarget = likelyTotal(state.workType, pages);
  }
  docxPair(m);
}

const FEW = 8;             // mots nouveaux en deçà desquels un texte lu par une ancienne version est resté le même
/**
 * Le texte de chaque partie du document, suivie ou non (m.nodes, dans son ordre ; m.text), face à la dernière lecture faite sur cet
 * appareil : m.past, ce qu'elle était (recall, dans parties.js) ; m.still, celles dont le texte n'a pas bougé. null : il ne s'en souvient pas.
 * Le texte placé entre le titre d'un chapitre et sa première section est celui du chapitre.
 */
function docxText(m) {
  m.nodes = m.rows.flatMap(r => {
    const title = r.locked ? '' : r.title;
    return [{ n: r, r: null, title, up: '' }, ...r.children.map(c => ({ n: c, r, title: c.title, up: title || '#' }))];
  });
  const part = new Int32Array(m.res.segments.length + 1).fill(-1);    // part[rang du titre + 1] ; -1 : avant le premier chapitre
  m.nodes.forEach((x, i) => { for (const s of x.n.segs) part[s + 1] = i; });
  m.text = m.res.prints ? pickPrints(m.res.prints, part) : null;
  m.past = null;
  m.still = null;
  const base = m.known && m.text ? _prints.get(m.key) : null;
  if (!base || !m.known.fp || base.id !== m.known.fp) return;
  const once = fn => { const memo = new Map(); return i => { if (!memo.has(i)) memo.set(i, fn(i)); return memo.get(i); }; };
  if (!base.names) {
    // Lu pour la dernière fois par la 6.4 : toutes ses phrases ensemble, sans leurs parties
    const all = tally(base);
    m.still = new Set(m.nodes.filter((x, i) => { const t = tally(m.text, s => s === i); return t.words - likeness(t, all).same < FEW; }).map(x => x.n));
    return;
  }
  const text = joinPrints(base, base.rest);
  const old = base.names.map(([title, at, why], i) => ({ i, title, up: at < 0 ? '' : base.names[at][0] || '#', why, id: base.ids[i] || '', at, home: at < 0 ? '' : base.ids[at] || '' }));
  const was = once(i => tally(text, s => s === i || base.names[s][1] === i));
  const now = once(i => tally(m.text, s => s === i || m.nodes[s].r === m.nodes[i].n));
  const index = new Map(m.nodes.map((x, i) => [x, i]));
  m.past = new Map([...recall(old, m.nodes, (o, x) => likeness(was(o.i), now(index.get(x))))].map(([x, p]) => [x.n, p]));
  const [a, b] = [partIds(text), partIds(m.text)];
  m.still = new Set(m.nodes.filter((x, i) => m.past.has(x.n) && a.get(m.past.get(x.n).o.i) === b.get(i)).map(x => x.n));
}
/** Cette partie (un élément de m.nodes) est-elle suivie ? */
const docxOn = x => (x.r ? x.r.include && x.n.include : x.n.include && !x.n.hush);
/** Les clés sous lesquelles cette partie a pu être retirée du plan. */
function goneKeys(m, { n, r }) {
  const title = normalizeTitle(n.title);
  const alone = m.nodes.filter(x => normalizeTitle(x.n.title) === title).length === 1;
  return [...ignoreKeys(m, r || n, r ? n : null), ...(alone ? [`${m.key}|~|${title}`, `${m.key}||${title}`] : [])];
}
/** La personne l'a retirée de son plan : ce document ne la ramène pas, même sous un autre titre. */
function docxRetired(m, x) {
  const was = m.past && m.past.get(x.n);
  if ((was && was.o.why === 'gone') || noted(goneKeys(m, x), '*')) return true;
  // Retirée, puis renommée avant d'être relue
  return !!was && !!was.o.id && !Plan.find(state.chapters, was.o.id)
    && state.docIgnore.some(k => k.startsWith(`*${m.key}|`) && k.endsWith(`|${normalizeTitle(was.o.title)}`));
}
/** La partie du plan où vont ses pages ('' : une partie de plus). Un chapitre que le plan ne découpe pas compte aussi ses sections. */
function docxGoes({ n, r }) {
  if (n.map || !r || !r.map) return n.map;
  const at = Plan.find(state.chapters, r.map);
  return at && (at.ss || !at.ch.subsections.length) ? r.map : '';
}

/**
 * Dit quelles parties du document sont suivies, et retrouve chacune dans le plan (parties.js). Ce qui a été choisi à la main
 * dans l'aperçu (asked : la case ; set : la partie du plan) n'est jamais refait.
 */
function docxPair(m) {
  const plan = m.planEmpty ? [] : state.chapters;
  const known = !!m.known && !m.replace;
  const twins = known ? docxTwins(m) : new Set();
  const pairs = { file: m.key, like: docxLike(m), flat: m.replace, first: !m.known, twins };
  const include = () => {
    for (const r of m.rows) {
      if (!r.locked && !r.asked) r.include = defaultInclude(m, r);
      for (const c of r.children) if (!c.asked) c.include = defaultInclude(m, r, c);
    }
  };
  for (const { n } of m.nodes) { n.off = ''; n.shy = false; n.hush = false; }
  Object.assign(m, { twins, took: new Map(), idle: false, apart: new Set(), dropped: new Set() });
  if (known) for (const x of m.nodes) x.n.shy = !x.n.locked && !x.n.asked && docxRetired(m, x);
  include();
  pairUp(plan, m.rows, pairs);
  if (known) {
    const was = JSON.stringify(m.rows.map(r => r.children.map(c => c.include)));
    include();                                                          // maintenant qu'on sait quel chapitre est lequel
    if (JSON.stringify(m.rows.map(r => r.children.map(c => c.include))) !== was) pairUp(plan, m.rows, pairs);
    const out = (n, why) => { n.include = false; n.off = why; };
    const bare = n => n.words <= countWords(n.title);
    // Découpé au plan, d'un seul tenant dans le document, et le morceau qui portait son texte a été retiré : le chapitre est là, pas ses pages
    const busy = new Set(m.nodes.map(x => x.n.map).filter(Boolean));
    const taken = r => {
      const at = r.children.some(c => c.include) ? null : Plan.find(plan, r.map);
      return !!at && !at.ss && at.ch.subsections.length > 0 && at.ch.subsections.every(s => busy.has(s.id) || (s.docFile && s.docFile !== m.key));
    };
    for (const r of m.rows) {
      const kids = r.children.filter(c => c.include && !c.asked && !c.map);
      if (r.include && r.shy && (!r.map || taken(r))) {
        // Retirée du plan : on ne la remet pas. Ses morceaux rangés dans un autre chapitre, eux, sont toujours suivis
        if (r.children.some(c => c.include && c.map)) { r.hush = true; for (const c of kids) out(c, 'gone'); } else out(r, 'gone');
        continue;
      }
      if (!r.include) continue;
      for (const c of kids) if (c.shy) out(c, 'gone');
      // Un titre que l'on est peut-être en train de taper : il entrera au plan avec son texte
      if (!m.quiet) continue;
      for (const c of kids) if (c.include && bare(c)) out(c, 'typing');
      if (!r.map && !r.locked && !r.children.some(c => c.include) && bare(r)) out(r, 'typing');
    }
    docxShare(m, out);
    docxLeft(m);
    m.took = docxTaken(m);
  }
  docxBefore(m);
  // Une section change de chapitre au plan comme dans le document ; pas quand ses titres sont devinés (une ligne en gras n'est pas toujours un
  // chapitre), ni dans un groupe, où le plan est à tous, ni quand son texte est aussi dans l'éditeur
  const guessed = m.res.headingSource === 'layout' && m.res.kind !== 'pdf';
  rehome(plan, m.rows, known && !guessed && !state.group ? m.past : null, id => typeof state.writer.own[id] === 'boolean');
  for (const r of m.rows) r.lead = docxLead(m, r);
  computeDocxTargets(m);
  evaluateDocx(m);
}

/** Les autres versions de ce texte parmi les documents suivis (« memoire.docx » et « memoire envoi.docx ») : les mêmes titres, ou presque. */
function docxTwins(m) {
  const mine = new Set(m.nodes.filter(x => x.n.include).map(x => normalizeTitle(x.n.title)).filter(Boolean));
  return new Set(Object.keys(state.docFiles).filter(k => {
    if (k === m.key || (state.docFiles[k].scope || '') !== (m.known.scope || '')) return false;
    const theirs = partsOf(state.chapters).filter(p => p.docFile === k && p.docKey);
    const same = theirs.filter(p => mine.has(p.docKey)).length;
    return same >= 2 && same * 2 >= theirs.length && same * 2 >= mine.size;
  }));
}

/**
 * Une partie que deux documents ont (le fichier de ce chapitre et le mémoire entier, deux versions du même texte) n'a qu'une
 * source : sinon, ses pages iraient de l'une à l'autre. C'est le document où son texte a bougé en dernier. Quand celui qu'on lit a
 * changé, il reprend aussi toutes ses parties à une autre version de lui-même, ou à un document plus large que lui.
 * idle : tout ce qu'il contient est suivi ailleurs, et rien n'y a bougé.
 */
function docxShare(m, out) {
  const at = id => Plan.find(state.chapters, id);
  const leaves = id => { const x = at(id); return !x ? [] : x.ss ? [x.ss] : x.ch.subsections.length ? x.ch.subsections : [x.ch]; };
  const other = p => (p.docFile && p.docFile !== m.key && state.docFiles[p.docFile] ? p.docFile : '');
  const holders = x => { const l = leaves(docxGoes(x)).map(other); return l.length && l.every(Boolean) ? [...new Set(l)] : []; };
  const words = m.nodes.filter(x => docxOn(x) && !noted(ignoreKeys(m, x.r || x.n, x.r ? x.n : null), '=')).reduce((s, x) => s + (x.r ? x.n.words : x.n.ownWords), 0);
  const changed = m.still ? m.nodes.some(x => docxOn(x) && !m.still.has(x.n)) : words !== m.known.inclWords;
  const chapters = list => new Set(list.map(x => x.ch.id)).size;
  const alone = chapters(m.nodes.filter(docxOn).map(x => at(x.n.map)).filter(Boolean)) === 1;
  const here = at(m.scope);
  const beats = k => {
    if (!changed || m.twins.has(k)) return changed;
    const there = at(state.docFiles[k].scope);
    if (here && there) return here.ch.id === there.ch.id && (!there.ss || (!!here.ss && here.ss.id === there.ss.id));
    if (here || there) return !!here;
    return alone && chapters(leavesOf(state.chapters).filter(p => p.docFile === k).map(p => at(p.id))) > 1;
  };
  const moved = ({ n, r }) => !!m.still && (!m.still.has(n) || (!!r && r.children.find(c => c.include) === n && !m.still.has(r)));
  const leave = x => {
    const { n, r } = x, by = holders(x);
    if (!by.length || n.locked || n.asked || n.set || (r && r.asked) || moved(x) || by.every(beats)) return;
    out(n, 'other');
  };
  for (const r of m.rows) {
    if (!r.include) continue;
    const kids = r.children.filter(c => c.include);
    if (!kids.length) { leave({ n: r, r: null }); continue; }
    for (const c of kids) leave({ n: c, r });
    if (kids.some(c => c.include)) continue;
    if (r.locked) r.hush = true; else out(r, 'other');              // son texte d'ouverture est aussi dans l'autre document
  }
  m.idle = m.rows.some(r => r.off === 'other' || (r.locked && r.hush)) && !m.nodes.some(docxOn);
  if (!m.idle || !m.review) return;
  // La personne veut revoir ses parties : les suivre ici, c'est ce que son geste peut vouloir dire
  m.idle = false;
  for (const { n } of m.nodes) { if (n.off === 'other') { n.include = true; n.off = ''; } if (n.locked) n.hush = false; }
}

/** Les parties du plan que ce document reprend à d'autres : Map(document qui les comptait → Set(parties)). */
function docxTaken(m) {
  const out = new Map();
  for (const x of m.nodes.filter(docxOn)) {
    const at = Plan.find(state.chapters, docxGoes(x));
    if (!at) continue;
    const whole = !x.r && !x.n.children.some(c => c.include);
    for (const p of at.ss ? [at.ss] : whole ? [at.ch, ...at.ch.subsections] : [at.ch]) {
      if (!p.docFile || p.docFile === m.key || !state.docFiles[p.docFile]) continue;
      if (!out.has(p.docFile)) out.set(p.docFile, new Set());
      out.get(p.docFile).add(p.id);
    }
  }
  return out;
}

/** Les parties du plan suivies de nouveau : leur texte était déjà dans le document, on ne l'y comptait pas. Ce qu'on y a noté à la main entre-temps s'y trouve. */
function docxAgain(m) {
  const out = new Set();
  for (const x of m.nodes.filter(docxOn)) {
    if (!noted(ignoreKeys(m, x.r || x.n, x.r ? x.n : null), '=')) continue;
    const at = Plan.find(state.chapters, docxGoes(x));
    if (!at) continue;
    const whole = !x.r && !x.n.children.some(c => c.include);
    for (const p of at.ss ? [at.ss] : whole ? [at.ch, ...at.ch.subsections] : [at.ch]) if (!p.docFile || p.docFile === m.key || !state.docFiles[p.docFile]) out.add(p.id);
  }
  return out;
}

/**
 * Les parties du plan dont ce document avait les pages, et qu'on n'y suit plus. dropped : décochées à l'instant, leurs pages s'en vont.
 * apart : décochées à une lecture d'avant, la personne les tient à la main depuis ; leurs pages ne sont plus celles du document.
 */
function docxLeft(m) {
  for (const x of m.nodes) {
    if (docxOn(x) || x.n.off || (x.r && x.r.off)) continue;
    const title = normalizeTitle(x.n.title);
    const list = partsOf(state.chapters).filter(p => p.docFile === m.key && p.docKey === title);
    const near = list.filter(p => { const { ch, ss } = Plan.find(state.chapters, p.id); return x.r ? !!ss && ch.docKey === normalizeTitle(x.r.title) : !ss; });
    const p = near[0] || (list.length === 1 ? list[0] : null);
    if (!p) continue;
    const set = x.n.asked || (x.r && x.r.asked) ? m.dropped : m.apart;
    set.add(p.id);
    for (const s of p.subsections || []) if (s.docFile === m.key && (!s.docKey || s.docKey === title)) set.add(s.id);   // découpé au plan seulement
  }
}

/**
 * Ce qui était compté avant cette lecture, pour les parties suivies aujourd'hui : m.before, en mots, et m.old, leurs empreintes.
 * Une partie que l'on cesse de suivre n'a pas été coupée ; une partie que l'on suit de nouveau n'a pas été écrite à l'instant ;
 * une partie reprise à un autre document part du texte que cet autre avait. loose : cet appareil n'a pas ce texte-là.
 */
function docxBefore(m) {
  m.old = null;
  m.loose = false;
  m.before = m.known && Number.isFinite(m.known.inclWords) ? m.known.inclWords : 0;
  if (!m.known || m.replace) return;
  const theirs = [], ids = new Set();
  for (const [k, parts] of m.took) {
    const text = docxCounted(k, parts);
    if (!text) { m.loose = true; continue; }
    theirs.push(text);
    for (const id of parts) ids.add(id);
  }
  const taken = x => ids.has(docxGoes(x)) || (!x.r && x.n.children.some(c => c.include && ids.has(c.map)));
  const from = own => { m.old = [...own, ...theirs].reduce(joinPrints); m.before = printWords(m.old); };
  if (m.past) {
    const base = _prints.get(m.key);
    const now = new Map(m.nodes.filter(x => m.past.has(x.n)).map(x => [m.past.get(x.n).o.i, x]));
    // Disparue du document : coupée, si le plan tient encore ses pages de lui
    const held = id => { const at = Plan.find(state.chapters, id); return !!at && (at.ss || at.ch).docFile === m.key; };
    const kept = base.names.map(([, , why], i) => (now.has(i) ? docxOn(now.get(i)) && !taken(now.get(i)) : !why && held(base.ids[i])));
    const part = Int32Array.from([-1, ...kept.map((k, i) => (k ? i : -1))]);
    const own = [pickPrints(base, part), pickPrints(base.rest, part)];
    from(own);
    // Du texte qu'on ne suivait pas est passé dans une partie suivie (réunie à une partie retirée du plan, reprise d'une annexe) : il n'a pas été écrit à l'instant
    const off = Int32Array.from([-1, ...kept.map((k, i) => (k ? -1 : i))]);
    const still = pickPrints(m.text, Int32Array.from([-1, ...m.nodes.map((x, i) => (docxOn(x) ? -1 : i))]));
    const found = alreadyThere([pickPrints(base, off), pickPrints(base.rest, off)].reduce(joinPrints), m.old, docxFollowed(m), cutsOf(base, todayKey()), still);
    if (found.h.length) from([...own, found]);
    return;
  }
  if (theirs.length && !m.loose && m.nodes.every(x => !docxOn(x) || !docxGoes(x) || taken(x))) { from([]); return; }
  // Cet appareil n'a pas fait la dernière lecture : on s'en tient à ce que le compte a retenu, et aux mots d'aujourd'hui
  m.loose = m.took.size > 0;
  const read = new Set(partsOf(state.chapters).map(p => p.docKey).filter(Boolean));
  const left = (r, c) => (m.known.bare ? noted(ignoreKeys(m, r, c), '=') : !defaultInclude(m, r, c));
  for (const x of m.nodes) {
    const { n, r } = x;
    if (n.off === 'typing' || (r && r.off === 'typing') || n.locked) continue;
    const words = r ? n.words : n.ownWords;
    const was = !(r ? left(r, n) || (!r.locked && left(r, null)) : left(n, null));
    if (docxOn(x)) { if (!was) m.before += words; } else if (was && (n.off || (r && r.off) || read.has(normalizeTitle(n.title)))) m.before -= words;
  }
  m.before = Math.max(0, m.before);
}
/** Le texte de ces parties du plan dans un autre document suivi, à sa dernière lecture ; null si cet appareil ne l'a pas. */
function docxCounted(key, parts) {
  const base = _prints.get(key), f = state.docFiles[key];
  if (!base || !f.fp || base.id !== f.fp) return null;
  if (base.names) return pickPrints(base, Int32Array.from([-1, ...base.ids.map((id, i) => (parts.has(id) ? i : -1))]));
  // Lu par la 6.4, qui ne notait pas quelle phrase est dans quelle partie : tout, ou rien
  const leaves = leavesOf(state.chapters).filter(p => p.docFile === key);
  const pages = leaves.reduce((s, p) => s + (p.writtenPages || 0), 0);
  return leaves.every(p => parts.has(p.id)) && f.wpp && Math.abs(f.inclWords / f.wpp - pages) < 1.5 ? base : null;
}

/**
 * Le texte de chaque partie du document, comparé à celui des parties du plan à la dernière lecture faite sur cet appareil
 * (like, dans parties.js) ; null s'il ne s'en souvient pas.
 */
function docxLike(m) {
  const was = _prints.get(m.key), now = m.res.prints;
  if (!was || !now) return null;
  const before = new Map(), after = new Map();
  const once = (map, k, fn) => { if (!map.has(k)) map.set(k, fn()); return map.get(k); };
  const cur = n => once(after, n, () => { const segs = new Set([n, ...(n.children || [])].flatMap(x => x.segs)); return tally(now, i => segs.has(i)); });
  if (!was.names) {
    // Lu par la 6.4, qui ne notait pas quelle phrase est dans quelle partie : on sait seulement dire qu'un texte n'y était pas
    const all = tally(was);
    const fresh = n => once(before, n, () => { const t = likeness(all, cur(n)); return t.from < 0.1 ? { ...t, kept: 0 } : null; });
    return (p, n) => fresh(n);
  }
  const old = p => once(before, p.id, () => { const ids = new Set([p, ...(p.subsections || [])].map(x => x.id)); return tally(was, i => ids.has(was.ids[i])); });
  return (p, n) => likeness(old(p), cur(n));
}
/** Le titre exact que portait chaque partie du plan dans ce document, si cet appareil a fait la dernière lecture. */
function docxTitles(m) {
  const base = _prints.get(m.key);
  return base && base.titles && m.known && base.id === m.known.fp ? new Map(base.titles) : null;
}

/** La section qui reçoit le texte placé avant elle, sous le titre du chapitre (leadOf, dans parties.js). Plan neuf ou refait : la première. */
const docxLead = (m, r) => (r.hush ? null : m.planEmpty || m.replace ? r.children.find(c => c.include) || null : leadOf(state.chapters, r, r.ownPages * m.k));
/** Ce texte d'ouverture, en mots ou en pages ; rien si le chapitre a quitté le plan et que seuls ses morceaux sont suivis. */
const docxOwn = (r, what) => (r.hush ? 0 : r[what === 'words' ? 'ownWords' : 'ownPages']);
const docxKid = (r, c, what) => c[what] + (r.lead === c ? docxOwn(r, what) : 0);
const docxChapter = (r, what) => docxOwn(r, what) + r.children.filter(x => x.include).reduce((s, x) => s + x[what], 0);
const docxKidWords = (r, c) => docxKid(r, c, 'words');
const docxKidPages = (r, c) => docxKid(r, c, 'pages');
const docxChapterWords = r => docxChapter(r, 'words');
const docxChapterPages = r => docxChapter(r, 'pages');

/** Pages du document où il n'y a encore qu'un titre, parmi les parties suivies : elles ne comptent pas comme écrites. */
function docxBarePages(m) {
  const bare = m.res.bare || [];
  const sum = segs => (segs || []).reduce((s, i) => s + (bare[i] || 0), 0);
  const whole = (c, r) => (r && r.hush ? 0 : sum(c.segs)) + c.children.reduce((s, k, j) => s + (!r || (r.children[j] && r.children[j].include) ? sum(k.segs) : 0), 0);
  const { chapters, frontSegs } = m.outline;
  if (m.scope) {
    const r = m.rows[0];
    return r && r.include ? chapters.reduce((s, c, j) => s + (r.children[j] && r.children[j].include ? whole(c) : 0), sum(frontSegs)) : 0;
  }
  return chapters.reduce((s, c, i) => s + (m.rows[i] && m.rows[i].include ? whole(c, m.rows[i]) : 0), 0);
}

/**
 * Bilan du rapprochement, et des pages en nombres entiers.
 * « clean » : un document déjà suivi, qui n'a rien d'inattendu. Une partie renommée, une de plus, une de moins : le plan
 * suit, et le dit. La lecture s'applique alors sans aperçu.
 */
function evaluateDocx(m) {
  const leaves = [];                                                     // ce qui reçoit des pages ; own : le texte d'ouverture d'un chapitre
  const round = state.group ? tenth : Math.round;
  for (const r of m.rows) {
    const kids = r.children.filter(c => c.include);
    for (const c of r.children) c.pg = round(c.pages * m.k);             // affichage d'une partie ignorée
    r.pg = round(docxChapterPages(r) * m.k);
    r.own = 0;
    if (!r.include) continue;
    if (!kids.length) { leaves.push({ r, n: r, p: docxChapterPages(r) * m.k }); continue; }
    if (!r.lead && docxOwn(r, 'pages') > 0) leaves.push({ r, n: r, p: docxOwn(r, 'pages') * m.k, own: true });
    for (const c of kids) leaves.push({ r, n: c, p: docxKidPages(r, c) * m.k });
  }
  const inclPages = leaves.reduce((s, l) => s + l.p, 0);
  if (state.group) docxTenths(m, leaves); else docxRound(m, leaves, Math.round(inclPages));
  for (const r of m.rows) {
    const kids = r.children.filter(c => c.include);
    if (r.include && kids.length) r.pg = tenth(kids.reduce((s, c) => s + c.pg, r.own));
  }
  m.leaves = leaves;
  m.inclWords = m.rows.filter(r => r.include).reduce((s, r) => s + docxChapterWords(r), 0);
  m.inclPages = inclPages;
  m.bare = Math.round(docxBarePages(m) * m.k);
  m.wpp = inclPages > 0 && m.inclWords > 0 ? m.inclWords / inclPages : (m.res.wpp || 380) / m.k;
  // Le plan tel qu'il sera, sur une copie
  m.out = leaves.length && !m.idle ? docxPlan(m, JSON.parse(JSON.stringify(state.chapters))) : null;
  if (m.out && m.planEmpty) for (const { n } of m.nodes) { const at = Plan.find(m.out.chapters, n.at); if (at) n.target = Plan.totalOf([at.ss ? { ...at.ch, subsections: [at.ss] } : at.ch]); }
  m.delta = m.out ? tenth(writtenIn(m.out.chapters) - writtenPages()) : 0;
  m.clean = m.idle || (!!m.known && !!m.out && !m.planEmpty && !m.replace && !m.review && !m.suggest && !m.recount && docxCalm(m));
}

/**
 * Le total des parties suivies est arrondi une seule fois, puis réparti entre les chapitres, puis dans chacun d'eux : trente
 * petites sections arrondies une à une finiraient par peser dix pages de trop, ou de moins. Une partie dont la longueur n'a
 * pas bougé garde le nombre de pages qu'elle a au plan (settle, dans core.js).
 */
function docxRound(m, leaves, total) {
  const rows = m.rows.map(r => leaves.filter(l => l.r === r)).filter(l => l.length);
  const parts = id => { const at = Plan.find(state.chapters, id); return !at ? [] : at.ss ? [at.ss] : at.ch.subsections.length ? at.ch.subsections : [at.ch]; };
  const fresh = m.planEmpty || m.replace;
  const pages = p => (p.docFile === m.key && Number.isFinite(p.docPages) ? p.docPages : p.writtenPages || 0);     // sans ce qu'on y a noté à la main depuis
  const had = list => { const l = fresh ? [] : [...new Set(list)]; return l.length && l.every(p => p.docFile) ? tenth(l.reduce((s, p) => s + pages(p), 0)) : undefined; };
  const still = l => !!m.still && m.still.has(l.n) && (l.r.lead !== l.n || m.still.has(l.r));
  const goes = l => parts(docxGoes({ n: l.n, r: l.n === l.r ? null : l.r }));
  const sum = list => list.reduce((s, l) => s + l.p, 0);
  const shares = settle(total, rows.map(sum), rows.map(l => had(l.flatMap(goes))), rows.map(l => l.every(still)));
  rows.forEach((list, i) => {
    settle(shares[i], list.map(l => l.p), list.map(l => had(goes(l))), list.map(still)).forEach((v, j) => { const l = list[j]; if (l.own) l.n.own = v; else l.n.pg = v; });
  });
}

/** Les mots de ce morceau du document, tels que ses pages les comptent. */
const docxLeafWords = l => (l.own ? docxOwn(l.r, 'words') : l.n === l.r ? docxChapterWords(l.r) : docxKidWords(l.r, l.n));
/** La correction donnée au nombre de pages, telle qu'elle se garde. */
const docxFix = m => (m.scaled ? m.known.k : Math.abs(m.k - 1) > 0.001 ? Math.round(m.k * 10000) / 10000 : null);
const docxSource = m => (m.scaled ? m.known.src : m.res.pageSource);

/**
 * Dans un écrit de groupe, tout se compte au dixième : on y suit sa partie à soi, et une page écrite plus haut par quelqu'un d'autre ne doit
 * pas la faire bouger (pagesRead, dans groupes.js). Ce qu'il faut savoir de la lecture d'avant est dans le plan commun : quel que soit
 * l'appareil qui lit, il trouve la même chose.
 */
function docxTenths(m, leaves) {
  const fresh = m.planEmpty || m.replace || !m.known || docxSource(m) !== m.known.src || docxFix(m) !== m.known.k;
  const heap = new Map();                                                // une partie du plan → les morceaux du document qui y vont
  for (const l of leaves) {
    const id = docxGoes({ n: l.n, r: l.n === l.r ? null : l.r }) || l;
    heap.set(id, [...(heap.get(id) || []), l]);
  }
  for (const [id, list] of heap) {
    const at = fresh || typeof id !== 'string' ? null : Plan.find(state.chapters, id);
    const x = at && (at.ss || at.ch);
    let was = null;
    if (x && x.docFile === m.key && Number.isFinite(x.docWords)) {
      // Un chapitre découpé au plan seulement : ses pages sont dans ceux de ses morceaux que le document ne nomme pas
      const its = at.ss || !at.ch.subsections.length ? [x] : at.ch.subsections.filter(s => s.docFile === m.key && !Number.isFinite(s.docWords));
      was = { pages: tenth(its.reduce((s, p) => s + (p.docPages || 0), 0)), words: x.docWords };
    }
    const pages = Groupe.pagesRead(list.reduce((s, l) => s + l.p, 0), list.reduce((s, l) => s + docxLeafWords(l), 0), was);
    distribute(Math.round(pages * 10), list.map(l => l.p)).forEach((v, i) => { const l = list[i]; if (l.own) l.n.own = v / 10; else l.n.pg = v / 10; });
  }
}

const NEW_AT_ONCE = 5;     // parties de plus, en une lecture, qui entrent au plan sans qu'on demande
/** Ce que cette lecture change au plan est-il assez clair pour se faire sans demander ? */
function docxCalm(m) {
  const { added, gone, renamed } = m.out;
  const plus = added.filter(x => !x.split).length;
  const lost = gone.filter(x => x.pages > 0);
  // Des titres devinés à leur mise en forme : une ligne en gras de plus n'est pas toujours une partie
  if (m.res.headingSource === 'layout' && m.res.kind !== 'pdf' && (plus || lost.length || renamed.some(x => x.how !== 'same'))) return false;
  if (plus > NEW_AT_ONCE || lost.length > 2) return false;
  if (m.nodes.some(({ n }) => n.guess && n.map)) return false;          // lequel est devenu lequel ? on ne le devine pas dans son dos
  if (m.took.size && m.delta <= -1) return false;                       // une version plus courte que celle qui était comptée : la bonne ?
  if (m.inclWords >= m.before * 0.85) return true;                      // le texte est là : si le plan baisse, c'est qu'il comptait deux fois
  return !(lost.length && m.delta <= -3 && -m.delta >= writtenPages() * 0.15);     // un gros morceau manque : le bon fichier ?
}

/** Les pages prévues de chaque partie qui entre au plan. Le total, lui, ne bouge pas : docxPlan le tient. */
function computeDocxTargets(m) {
  const pg = p => Math.ceil(p * m.k - 1e-6);
  const kidsOf = r => r.children.filter(c => c.include);
  if (m.planEmpty) {
    const leaves = [];
    for (const r of m.rows) {
      if (!r.include) continue;
      const kids = kidsOf(r);
      if (kids.length) kids.forEach(c => leaves.push({ node: c, words: docxKidWords(r, c), pages: docxKidPages(r, c) }));
      else leaves.push({ node: r, words: docxChapterWords(r), pages: docxChapterPages(r) });
    }
    const W = leaves.reduce((s, l) => s + l.words, 0);
    const avg = leaves.length ? W / leaves.length : 0;
    const shares = distribute(Math.max(0, Math.round(m.totalTarget || 0)), leaves.map(l => (W > 0 ? l.words + avg : 1)));
    leaves.forEach((l, i) => { l.node.target = Math.max(1, shares[i], pg(l.pages)); });
    return;
  }
  const chAvg = avgTarget(state.chapters.map(c => chapterStats(c).tP), 20);
  const ssAvg = avgTarget(state.chapters.flatMap(c => c.subsections.map(s => s.targetPages)), Math.max(5, Math.round(chAvg / 4)));
  // Plan refait à partir du document : chaque partie reconnue garde ses pages prévues ; celles d'un chapitre découpé se partagent
  const kept = n => { const at = m.replace && n.map ? Plan.find(state.chapters, n.map) : null; return at ? (at.ss ? at.ss.targetPages || 0 : chapterStats(at.ch).tP) : 0; };
  for (const r of m.rows) {
    const kids = kidsOf(r);
    r.target = kept(r) || Math.max(chAvg, pg(kids.length ? r.ownPages : docxChapterPages(r)));
    const whole = !kids.length || kids.some(kept) ? 0 : kept(r);
    const shares = whole ? distribute(whole, kids.map(c => docxKidWords(r, c) + 1)) : null;
    kids.forEach((c, i) => { c.target = kept(c) || (shares ? Math.max(1, shares[i]) : Math.max(ssAvg, pg(docxKidPages(r, c)))); });
  }
  if (m.replace) return;
  // Plusieurs parties d'un coup ne prennent pas tout le reste : un chapitre de plus vaut un chapitre du plan, une sous-partie de
  // plus, une part du sien. wish : ce qu'elles auraient si elles s'ajoutaient au reste (« Viser N pages »)
  for (const { n } of m.nodes) n.wish = n.target;
  const total = Plan.totalOf(state.chapters);
  const more = m.rows.filter(r => r.include && !r.map && (!kidsOf(r).length || kidsOf(r).some(c => !c.map)));
  const each = Math.round(total / (state.chapters.length + more.length));
  for (const r of m.rows) {
    if (!r.include) continue;
    const plus = kidsOf(r).filter(c => !c.map);
    const at = r.map ? Plan.find(state.chapters, r.map) : null;
    if (at && (at.ss || !at.ch.subsections.length)) continue;
    const share = at ? Math.round(chapterStats(at.ch).tP / (at.ch.subsections.length + plus.length)) : Math.round(each / Math.max(1, kidsOf(r).length));
    if (!at && total > 0) r.target = Math.max(1, Math.min(r.target, each), pg(kidsOf(r).length ? r.ownPages : docxChapterPages(r)));
    if (at || total > 0) for (const c of plus) c.target = Math.max(1, Math.min(c.target, share), pg(docxKidPages(r, c)));
  }
}

const leavesOf = chapters => chapters.flatMap(ch => (ch.subsections.length ? ch.subsections : [ch]));

/**
 * L'objectif total ne bouge pas parce qu'une partie arrive ou s'en va : ce qui reste à écrire se partage la différence.
 * plus : les parties qui viennent d'arriver, à qui l'on ne prend rien tant que les autres peuvent céder. Si le reste du plan
 * n'a plus rien à donner, elles entrent sans pages prévues.
 */
function holdTotal(chapters, was, plus) {
  const now = Plan.totalOf(chapters);
  if (now === was) return;
  if (was > 0 && Plan.leastTotal(chapters) <= was && Plan.fitTotal(chapters, was, now > was ? plus : []).ok) return;
  for (const x of leavesOf(chapters)) if (plus.includes(x.id)) x.targetPages = 0;
  if (was > 0 && Plan.totalOf(chapters) !== was) distribute(was, leavesOf(chapters).map(x => x.targetPages || 0)).forEach((v, i) => { leavesOf(chapters)[i].targetPages = v; });
}

/**
 * Le plan après cette lecture : ses parties, leurs pages, et l'objectif total, qui ne bouge pas. Le même calcul sert à
 * l'aperçu, sur une copie, et pour de bon. Rend ce que rend carry (parties.js), avec chapters, le plan ; instead, les
 * documents dont celui-ci prend la place ; beside, ceux qui restent suivis à côté de lui ; total, l'objectif d'avant ; aim,
 * les pages prévues si les parties de plus s'ajoutaient au reste.
 */
function docxPlan(m, chapters) {
  const total = Plan.totalOf(chapters);
  const opts = { file: m.key, seen: docxTitles(m), newId: uid };
  for (const { n } of m.nodes) n.at = '';
  if (m.planEmpty) {
    const out = rebuild([], m.rows, opts);
    Plan.fitTotal(out.chapters, m.totalTarget);                         // l'objectif tapé, sauf si le texte fait déjà plus
    if (state.group) Groupe.afterReading(out.chapters, m.key, new Map(), out.covered);
    return { ...out, instead: [], beside: [], total: 0, aim: null };
  }
  const others = docxOthers(m, chapters);
  // Dans un groupe, ce qu'on a noté à la main se met de côté le temps de lire : rien ne s'en perd (groupes.js)
  const was = state.group ? Groupe.beforeReading(chapters, [m.key, ...others.instead]) : null;
  const goals = new Map(chapters.map(ch => [ch.id, Plan.totalOf([ch])]));
  let out;
  if (m.replace) {
    // Ce que la personne a ajouté elle-même, ou écrit dans l'éditeur, reste
    const mine = new Set(partsOf(chapters).filter(p => p.docFile !== m.key || typeof state.writer.own[p.id] === 'boolean' || (state.group && !Groupe.spare(state, p.id))).map(p => p.id));
    out = rebuild(chapters, m.rows, { ...opts, spare: id => mine.has(id), text: id => typeof state.writer.own[id] === 'boolean' });
  } else {
    out = carry(chapters, m.rows, { ...opts, whole: m.whole, but: new Set(others.beside), current: state.group ? '' : (currentLeaf() || {}).id || '', unit: state.group ? 10 : 1, names: m.whole && planIsModel(), twins: m.twins, over: new Set(others.instead.filter(k => m.twins.has(k))), apart: m.apart });
    out.chapters = chapters;
    if (m.whole && !m.keep) {
      // Les parties qui ne sont pas dans ce document quittent le plan ; jamais un chapitre qui a son texte dans l'éditeur
      const drop = new Set(docxSpare({ out }).map(x => x.id));
      const text = ch => typeof state.writer.own[ch.id] === 'boolean';
      for (const ch of chapters) if (!text(ch)) ch.subsections = ch.subsections.filter(s => !drop.has(s.id));
      out.chapters = chapters.filter(ch => !drop.has(ch.id) || text(ch));
    }
  }
  if (was) { Groupe.afterReading(out.chapters, m.key, was, out.covered); out.cleared = []; }
  for (const x of out.moved) for (const [id, n] of [[x.from, -x.target], [x.to, x.target]]) if (goals.has(id)) goals.set(id, goals.get(id) + n);      // ses pages prévues l'ont suivie
  const plus = out.added.filter(x => !x.split).map(x => x.id);
  const wish = new Map(m.nodes.filter(x => x.n.at && x.n.wish).map(x => [x.n.at, x.n.wish]));
  const before = new Map(leavesOf(out.chapters).map(x => [x.id, plus.includes(x.id) && wish.get(x.id) ? wish.get(x.id) : x.targetPages || 0]));
  // Une sous-partie de plus prend d'abord sur son chapitre
  for (const ch of out.chapters) if (goals.has(ch.id) && ch.subsections.some(s => plus.includes(s.id))) Plan.fitTotal([ch], goals.get(ch.id), plus);
  holdTotal(out.chapters, total, plus);
  return { ...out, ...others, total, aim: total > 0 && plus.length ? before : null };
}

/**
 * Les autres documents suivis : ceux dont ce document reprend les parties (il les remplace : deux sources pour une même partie,
 * et ses pages iraient de l'une à l'autre), et ceux qui restent à côté. « memoire_v1 », dont il ne reste au plan qu'un morceau
 * que la suite a repris sous un autre titre, a lui aussi été remplacé.
 */
function docxOthers(m, chapters) {
  const taken = new Set();
  for (const x of m.nodes.filter(docxOn)) {
    const at = Plan.find(chapters, docxGoes(x));
    if (!at) continue;
    taken.add((at.ss || at.ch).id);
    const alone = !x.r && (!x.n.children.some(c => c.include) || (!x.n.lead && x.n.own > 0));
    if (!at.ss && alone) for (const s of at.ch.subsections) taken.add(s.id);
  }
  const pages = list => list.reduce((s, p) => s + (p.writtenPages || 0), 0);
  const most = !m.scope && pages(leavesOf(chapters).filter(p => taken.has(p.id))) * 2 >= writtenIn(chapters);
  const instead = [], beside = [];
  for (const [k, f] of Object.entries(state.docFiles)) {
    if (k === m.key) continue;
    const theirs = leavesOf(chapters).filter(p => p.docFile === k);
    if (!theirs.length) continue;
    const past = most && !f.scope && !!f.wpp && pages(theirs) * 2 < f.inclWords / f.wpp;
    (past || theirs.filter(p => taken.has(p.id)).length >= theirs.length * (m.known ? 0.75 : 0.5) ? instead : beside).push(k);
  }
  return { instead, beside };
}

/**
 * Pages à porter au journal du jour : au mot près quand le fichier est déjà connu.
 * On part des mots (et non des pages) : changer d'interligne ou insérer un saut de page
 * déplace la pagination sans que rien n'ait été écrit.
 */
function docxActivityDelta(m) {
  if (docxComparable(m)) {
    if (!m.inclWords && !m.known.inclWords) return m.delta; // PDF sans texte (pages scannées) : on suit les pages
    const grown = Math.round(((m.inclWords - m.before) / m.wpp) * 100) / 100;
    // Des parties reprises à un autre document, dont cet appareil n'a pas le texte : le journal a peut-être déjà leurs pages
    return m.loose && Math.abs(grown - m.delta) >= 0.75 ? Math.max(0, m.delta) : grown;
  }
  // Même document mais autre découpage (plan refait, autre niveau de titre) : rien de comparable, on repart de là
  if (m.known && Number.isFinite(m.known.inclWords)) return 0;
  return m.delta;
}

/** Les parties du plan dont les pages viennent de ce document : id => bool (vide : partie inconnue, oui). */
const docxCovers = m => id => !id || (!!m.out && m.out.covered.has(partNow(state, id)));
/** Des saisies à la main sont-elles déjà pointées comme vues dans ce document ? */
const docxSeen = m => { const covers = docxCovers(m); return Object.values(state.journal).some(a => Array.isArray(a) && a.some(e => e && e.c && covers(e.s || ''))); };
/** Rien ne dit quelles saisies la dernière lecture avait vues (faite avant la 6.5, ou repères perdus) : on s'en tient aux jours suivants. */
const docxSince = m => (m.known && (!m.known.bare || (m.known.seen && !docxSeen(m))) && isDayKey(m.known.at) ? addDays(m.known.at, 1) : '');
/** Les mots que ce document donne à chaque partie du plan : id → mots, celles qu'il ne nomme pas étant comptées avec leur chapitre. null sans le détail du texte. */
function docxWords(m, cur) {
  if (!cur) return null;
  const at = m.nodes.map(x => (docxOn(x) ? (x.n.lead || x.n).at || '' : ''));
  const out = new Map();
  cur.seg.forEach((s, i) => { if (at[s]) out.set(at[s], (out.get(at[s]) || 0) + cur.w[i]); });
  return out;
}
/** Où chercher dans ce document ce qu'on a noté à la main : ce que matchNotes (core.js) demande. words : docxWords ; written : les pages qu'il a de plus. */
function docxNotes(m, words, written, day) {
  const parts = new Map(partsOf(state.chapters).map(p => [p.id, p]));
  const grown = new Map();
  if (words && m.wpp > 0) for (const id of new Set([...m.out.covered, ...words.keys()])) {
    const p = parts.get(id);
    const was = !p ? 0 : p.docFile === m.key && Number.isFinite(p.docWords) ? p.docWords : NaN;
    if (Number.isFinite(was)) grown.set(id, ((words.get(id) || 0) - was) / m.wpp);
  }
  const named = new Set(m.nodes.filter(docxOn).map(x => x.n.at));
  const from = id => {
    const at = Plan.find(state.chapters, id);
    const spot = named.has(id) ? id : at && named.has(at.ch.id) ? at.ch.id : '';
    return grown.has(spot) ? spot : '';
  };
  return { covers: docxCovers(m), from, grown, written, day, since: docxSince(m), sole: Object.keys(state.docFiles).every(k => k === m.key) };
}

/**
 * Jour auquel porter ce qui a été écrit. Un fichier garde la date de son dernier enregistrement : écrit mardi
 * soir et synchronisé mercredi matin, il a été écrit mardi. On s'y fie quand elle tombe entre la synchro
 * précédente et aujourd'hui ; un document lié par un lien n'a pas de date, ce sera aujourd'hui.
 */
function docxDay(m) {
  const today = todayKey();
  // Suivi en direct : le dernier changement de ce texte a été vu tel jour (le Journal était ouvert, la relecture
  // complète n'a pu se faire qu'ensuite : ordinateur refermé, onglet endormi). Ses pages vont à ce jour-là.
  if (m.day && isDayKey(m.day) && m.day < today && m.known && isDayKey(m.known.at) && m.day >= m.known.at && diffDays(m.day, today) <= 7 && dayFits(m)) return m.day;
  if (!m.saved || !m.known || !isDayKey(m.known.at)) return today;
  // D'avant la synchro précédente, la date écrite dans le fichier ne dit pas quand ce texte neuf l'a été : certains programmes ne la
  // mettent jamais à jour. Reste celle du fichier lui-même
  const d = [m.saved, m.mtime].map(t => (Number.isFinite(t) ? dayKey(new Date(t)) : '')).find(k => isDayKey(k) && k >= m.known.at);
  return d && d < today && diffDays(d, today) <= 366 ? d : today;
}

/** Le texte a changé depuis ce jour-là sans que le Journal le voie : s'il y a bien plus de travail qu'il n'en attendait alors, le reste est d'après. */
function dayFits(m) {
  if (!m.most) return true;
  if (m.fits === undefined) {
    const w = docxMeasure(m, docxPrints(m));
    m.fits = (w ? w.written + w.reworked + w.cut : Math.abs(m.inclWords - (m.before || 0))) <= m.most;
  }
  return m.fits;
}

/** « d'aujourd'hui », « d'hier », « du mar. 24 nov. » */
const ofDay = day => (day === todayKey() ? 'd\'aujourd\'hui' : diffDays(day, todayKey()) === 1 ? 'd\'hier' : `du ${relDay(day).toLowerCase()}`);

/** Le décompte de mots de la dernière synchro est-il comparable à celui-ci (même découpage) ? */
function docxComparable(m) {
  return !!m.known && Number.isFinite(m.known.inclWords) && !m.replace
    && String(m.level) === String(m.known.level || 'legacy');
}

/* ---------- Empreintes du document : écrit, retravaillé, coupé ----------
   À chaque synchro, le texte des parties suivies est réduit à une empreinte par phrase (prints.js). Comparées à
   celles de la synchro précédente, elles disent ce qui a été écrit, retravaillé et coupé, là où le nombre de mots
   ne dit que de combien le texte a grandi. Les empreintes restent sur cet appareil (IndexedDB), comme le document
   lui-même ; le compte n'en garde que l'identifiant (docFiles[].fp), pour savoir si un autre appareil a
   synchronisé entre-temps. */
const _prints = new Map();            // clé du document → sa dernière synchro sur cet appareil (docxBase) : { id, words, h, w, … }
let _printsReady = Promise.resolve(); // tenu quand elles sont relues, à l'ouverture
let _printsDb = null;

function printsDb() {
  if (!_printsDb) {
    _printsDb = new Promise((resolve, reject) => {
      const req = indexedDB.open('jdb-prints', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('docs');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    _printsDb.catch(() => { _printsDb = null; });
  }
  return _printsDb;
}

/** Ce qui est gardé sur l'appareil, s'il est entier ; sans le détail des parties quand il est bancal, ou d'avant la 6.5. */
function soundPrints(v) {
  const flat = p => !!p && p.h instanceof Uint32Array && p.w instanceof Uint16Array && p.h.length === p.w.length;
  const parts = p => flat(p) && p.seg instanceof Int32Array && p.seg.length === p.h.length && p.seg.every(i => i >= 0 && i < v.names.length);
  if (!flat(v)) return null;
  const { id, words, h, w } = v;
  const whole = Array.isArray(v.names) && Array.isArray(v.ids) && Array.isArray(v.titles) && v.ids.length === v.names.length
    && v.names.every(n => Array.isArray(n) && typeof n[0] === 'string' && Number.isInteger(n[1]) && n[1] < v.names.length) && parts(v) && parts(v.rest);
  return whole ? v : { id, words, h, w };
}
function initPrints() {
  _prints.clear();
  const owner = scope();
  if (!owner || !('indexedDB' in window)) { _printsReady = Promise.resolve(); return; }
  _printsReady = (async () => {
    try {
      const pdb = await printsDb();
      await new Promise((resolve, reject) => {
        const req = pdb.transaction('docs').objectStore('docs').openCursor(IDBKeyRange.bound(`${owner}:`, `${owner}:\uffff`));
        req.onsuccess = () => {
          const c = req.result;
          if (!c) { resolve(); return; }
          const v = scope() === owner ? soundPrints(c.value) : null;
          if (v) _prints.set(String(c.key).slice(owner.length + 1), v);
          c.continue();
        };
        req.onerror = () => reject(req.error);
      });
    } catch (e) { console.warn('Empreintes :', e); }
  })();
}

/** Retient (ou oublie, val = null) les empreintes d'un document. */
function savePrints(key, val) {
  if (val) _prints.set(key, val); else _prints.delete(key);
  const owner = scope();
  if (!owner || !('indexedDB' in window)) return;
  printsDb().then(pdb => {
    const st = pdb.transaction('docs', 'readwrite').objectStore('docs');
    if (val) st.put(val, `${owner}:${key}`); else st.delete(`${owner}:${key}`);
  }).catch(e => console.warn('Empreintes :', e));
}

/** all : ceux de tous les projets de ce compte. */
function forgetPrints(owner, all = false) {
  if (!owner || !('indexedDB' in window)) return;
  printsDb().then(pdb => {
    const st = pdb.transaction('docs', 'readwrite').objectStore('docs');
    st.delete(IDBKeyRange.bound(`${owner}:`, `${owner}:\uffff`));
    if (all) st.delete(IDBKeyRange.bound(`${owner}.`, `${owner}.\uffff`));
  }).catch(() => {});
}

/** Lit un document ; les empreintes gardées sur cet appareil sont prêtes quand il l'est. */
async function readDocument(file, opts) {
  const [res] = await Promise.all([parseDocumentFile(file, opts), _printsReady]);
  return res;
}

/** Les empreintes des parties suivies ; seg = rang de la partie dans m.nodes. null si le format n'en donne pas, ou qu'elles ne couvrent pas exactement les mots suivis. */
function docxPrints(m) {
  if (!m.text) return null;
  const cur = docxFollowed(m);
  return printWords(cur) === m.inclWords ? cur : null;
}
/** Le texte des parties suivies, tel que cette lecture le donne. */
const docxFollowed = m => pickPrints(m.text, Int32Array.from([-1, ...m.nodes.map((x, i) => (docxOn(x) ? i : -1))]));
/** Ce qui est nouveau dans les parties qui ne comptent pas (une annexe, la bibliographie), en une phrase : '' s'il n'y a rien, ou si cet appareil ne s'en souvient pas. */
function docxAside(m) {
  const base = _prints.get(m.key);
  const names = new Set();
  // Comparé à tout ce que la lecture d'avant avait vu, compté ou non : une partie que l'on vient de retirer du plan n'a rien de nouveau
  for (const [i, p] of base && base.rest && base.seg && m.text ? comparePrints(joinPrints(base, base.rest), pickPrints(m.text, Int32Array.from([-1, ...m.nodes.keys()]))).parts : []) {
    if (!(p.written + p.reworked > 0) || docxOn(m.nodes[i])) continue;
    const { n, r } = m.nodes[i];
    if (n.off !== 'other') names.add(`« ${trunc((r && !r.include ? r : n).title, 28)} »`);      // suivie dans un autre document, elle compte
  }
  if (!names.size) return '';
  return `Ce qui est nouveau est dans ${names.size > 2 ? `${names.size} parties qui` : `${[...names].join(' et ')}, qui`} ne compte${names.size > 1 ? 'nt' : ''} pas dans vos pages.`;
}
/** Relu tout seul, un document n'en a rien dit : on le dit au premier geste, une fois. */
const tellAside = () => { const t = _aside; _aside = ''; return t; };
/**
 * Ce qu'on retient d'une lecture sur cet appareil : les empreintes de ce qui est suivi (h, w, seg) et de ce qui est laissé de côté
 * (rest) ; pour chaque partie du document, son titre, le rang de son chapitre et pourquoi on ne la suit pas (names : '' si on la
 * suit), et la partie du plan où sont ses pages (ids) ; les titres exacts de ces parties (titles).
 */
function docxBase(m, cur, fp) {
  const on = m.nodes.map(docxOn);
  const rank = new Map(m.nodes.map((x, i) => [x.n, i]));
  const why = ({ n, r }, i) => (on[i] ? '' : n.off || (n.hush && 'gone') || (r && (r.off || (!r.include && 'up'))) || (noted([ignoreKey(m, r || n, r ? n : null)]) ? 'user' : 'side'));
  const linked = m.nodes.filter((x, i) => on[i] && x.n.at);
  return {
    id: fp, words: m.inclWords, h: cur.h, w: cur.w, seg: cur.seg,
    rest: pickPrints(m.text, Int32Array.from([-1, ...on.map((k, i) => (k ? -1 : i))])),
    names: m.nodes.map((x, i) => [x.title.trim().slice(0, 300), x.r ? rank.get(x.r) : -1, why(x, i)]),
    ids: m.nodes.map((x, i) => (on[i] ? x.n.at || (x.n.lead && x.n.lead.at) || '' : '')),
    titles: [...linked.filter(x => x.r), ...linked.filter(x => !x.r)].map(x => [x.n.at, x.n.title.trim().slice(0, 300)]),
  };
}

/**
 * Ce que le texte est devenu depuis la dernière lecture, en mots : { written, reworked, cut } ; mended : ce qui est retravaillé n'est, pour
 * les trois quarts au moins, que des fautes corrigées (comparePrints).
 * null quand on ne peut pas le dire (première synchro, autre découpage, empreintes absentes de cet appareil, texte
 * presque entièrement différent) : la synchro s'en tient alors à l'écart du nombre de mots, comme avant la 5.2.
 */
function docxMeasure(m, cur) {
  const { known, old } = m;
  const base = old || _prints.get(m.key);
  if (!cur || !base || !known || !known.fp || m.loose || !docxComparable(m) || (!old && m.before !== known.inclWords)) return null;
  const net = m.inclWords - m.before;
  const d = comparePrints(base, cur);
  if (d.similar < 0.5 && m.before > 400) return null;
  let { written, reworked, cut } = d;
  if (!old && (base.id !== known.fp || base.words !== known.inclWords)) {
    // Un autre appareil a synchronisé ce document entre-temps : on retire ce que ses synchros ont déjà porté au journal
    const log = state.syncLog;
    let at = -1;
    for (let i = log.length - 1; i >= 0 && at < 0; i--) if (log[i].k === m.key && log[i].f === base.id) at = i;
    const since = at < 0 ? [] : log.slice(at + 1).filter(e => e.k === m.key);
    if (!since.length || since.some(e => !e.f || e.ww === null) || since[since.length - 1].f !== known.fp) return null;
    for (const e of since) { written -= e.ww; reworked -= e.rw; cut -= e.cw; }
    reworked = Math.max(0, reworked);
    cut = Math.max(0, cut, -net);
    written = net + cut;
  } else if (written - cut !== net) return null;
  return { written, reworked, cut, mended: d.mended >= d.reworked * 0.75 };
}

/**
 * Les phrases coupées depuis deux mois, jour par jour, gardées avec la lecture (cuts) : [{ day, led: empreinte → { n, w }, out }]. Remises en
 * place plus tard, elles ne sont ni écrites ni coupées. En copie : une lecture annulée rend la précédente telle qu'elle était.
 */
function cutsOf(base, day) {
  const list = base ? base.cuts || (base.cut ? [base.cut] : []) : [];
  return list.filter(c => c && c.led instanceof Map && isDayKey(c.day) && diffDays(c.day, day) <= 60)
    .map(c => ({ ...c, led: new Map([...c.led].map(([h, e]) => [h, { ...e }])) }));
}
/**
 * Ce qui revient avec cette lecture, sans avoir été écrit : [{ day, out, p, words }], day étant le jour où on l'avait coupé, p des pages.
 * out : son départ n'avait rien retiré à une journée. Cet appareil ne s'en souvient pas (une autre lecture est passée, ici ou ailleurs),
 * mais ce texte a déjà été lu mot pour mot : tout ce qu'il a de plus revient.
 */
function docxReturns(m, cuts, { from, cur, meas, fp, grown, cutP, inPages }) {
  const day = d => Math.round(Math.max(0, pagesOn(state.cuts, d)) * 100) / 100;
  const back = meas && from && cur ? wordsBack(cuts, from, cur, meas.written).map(({ cut, words }) => ({
    day: cut.day, out: !!cut.out, words, p: cut.out ? inPages(words) : Math.min(inPages(words), day(cut.day)),
  })) : [];
  const since = back.length || grown <= 0 ? null : readSince(state.syncLog, fp, m.key);
  if (since) {
    let rest = Math.round((grown + cutP) * 100) / 100;
    for (const e of since) {
      const p = Math.min(rest, Math.max(0, Math.round((e.u - e.b) * 100) / 100), day(e.d));
      if (p > 0) { back.push({ day: e.d, out: false, words: 0, p }); rest = Math.round((rest - p) * 100) / 100; }
    }
    if (rest > 0) back.push({ day: '', out: true, words: 0, p: rest });
  }
  return back.filter(b => b.p > 0);
}

/** Un jour où l'on a retravaillé son texte sans l'allonger reste un jour de travail. */
function markRevisionDay(day = todayKey()) {
  const arr = state.journal[day] || [];
  if (arr.some(e => e.n === REVISION_NOTE)) return;
  state.journal[day] = [...arr, { p: 0, s: null, n: REVISION_NOTE, m: 0, t: nowHHMM() }];
  if (!state.trackedSince || day < state.trackedSince) state.trackedSince = day;
}

/** Tout ce que ce fichier contient est suivi dans un autre document, et rien n'y a bougé : on retient seulement qu'il a été relu. */
function docxIdle(m) {
  Object.assign(state.docFiles[m.key], { name: m.name.slice(0, 200), mtime: m.mtime, size: m.size, sig: m.sig || state.docFiles[m.key].sig || null });
  if (m.handle) linkFile(m.key, m.name, m.handle);
  if (m.handle || m.gdoc || m.url) _syncState.at = Date.now();
  if (_pendingReview && _pendingReview.key === m.key) _pendingReview = null;
  liveSynced(m.key, m.sig, null);
  saveNow();
  renderPrimary();
  return 'same';
}

/** On retient ce que la personne a décoché, pour ne plus le lui reproposer, et ce que cette lecture n'a pas compté. */
function docxRecall(m) {
  const ig = new Set(state.docIgnore);
  for (const x of m.nodes) {
    const { n, r } = x;
    if (n.locked || (r && !r.include)) continue;
    const k = ignoreKey(m, r || n, r ? n : null);
    if (docxOn(x)) { ig.delete('=' + k); for (const g of goneKeys(m, x)) ig.delete('*' + g); } else if (n.off !== 'typing') ig.add('=' + k);
    if (n.off || n.hush) continue;                         // laissée de côté sans qu'on l'ait demandé : sa case n'a rien dit
    const byDefault = !!n.aside;
    ig.delete(k);
    ig.delete('+' + k);
    if (!n.include && !byDefault) ig.add(k);
    if (n.include && byDefault) ig.add('+' + k);
  }
  state.docIgnore = [...ig].slice(state.group ? -200 : -300);
}

/** La fiche d'un document qui vient d'être lu. fp : l'identifiant de ses empreintes. */
function docxCard(m, fp) {
  const wpp = Math.round(m.wpp);
  return {
    name: m.name.slice(0, 200), at: todayKey(), inclWords: m.inclWords, wpp: wpp >= 80 && wpp <= 1500 ? wpp : null,
    // Un chapitre de plus : la prochaine fois, ce fichier sera reconnu comme ce chapitre-là
    scope: m.scope === NEW_CHAPTER ? ((m.rows[0] && m.rows[0].at) || (m.known && m.known.scope) || '') : (m.scope || ''),
    level: m.level === 'legacy' ? null : m.level, mtime: m.mtime, size: m.size, ...(m.saved ? { saved: m.saved } : {}),
    pv: 2, src: docxSource(m), k: docxFix(m),
    pages: m.scaled && fp && fp === m.known.fp && m.known.pages ? m.known.pages : Math.round(m.res.totalPages * m.k * 10) / 10,
    cal: exactPages(m.res) && m.res.simPages ? Math.round((m.res.totalPages / m.res.simPages) * 10000) / 10000 : (m.known && m.known.cal) || null,
    gdoc: m.gdoc || null, url: m.url || null, sig: m.sig || null, fp, bare: 1,
  };
}

/**
 * Dans un écrit de groupe, une lecture vaut pour tout le monde : elle entre d'un bloc, et une seule compte, même si quatre appareils lisent
 * le document au même moment (partage.count). Ce qu'on a noté à la main et que le document n'a pas encore reste compté. Rend 'same' quand il
 * n'y a rien de neuf, false quand le serveur n'a pas répondu, true sinon.
 */
async function applyShared(m, quick) {
  const id = _proj, key = m.key;
  const close = () => { _dx = null; if (_pendingReview && _pendingReview.key === key) _pendingReview = null; if (!quick) closeModal('docxModal'); };
  const elsewhere = () => {
    close();
    _syncState.at = Date.now();
    render();
    const f = state.docFiles[key] || {};
    if (!m.auto) toast(`Votre document vient d'être ${m.known ? 'relu' : 'relié'}${f.by && f.by !== state.group.me ? ` par ${Groupe.nameOf(state.group.m, f.by)}` : ''}.`, 'success', { key: 'docx' });
    return true;
  };
  if (!Groupe.same(partage.seen(id, key), m.from)) return elsewhere();
  const snap = snapshotState();
  const had = pagesByLeaf();
  const out = docxPlan(m, state.chapters);
  state.chapters = out.chapters;
  m.out = out;
  const words = new Map();
  for (const l of m.leaves) words.set(l.n.at, (words.get(l.n.at) || 0) + docxLeafWords(l));
  for (const p of partsOf(state.chapters)) if (p.docFile === key) { if (words.has(p.id)) p.docWords = words.get(p.id); else delete p.docWords; }
  // Ses empreintes restent sur cet appareil, une fois la lecture comptée
  const cur = docxPrints(m);
  const fp = cur ? printsId(cur) : null;
  const base = cur ? docxBase(m, cur, fp) : null;
  const olds = out.instead.map(k => [k, _prints.get(k) || null]);
  for (const k of out.instead) letDocGo(k);
  docxRecall(m);
  state.docFiles[key] = docFile({ ...docxCard(m, fp), seen: null, t: Date.now(), by: state.group.me });
  if (!m.known && !m.scope) state.link = '';               // tout le travail est dans un document qui se lit : l'autre lien n'ouvre plus rien d'utile
  // La journée : ce que chaque partie a gagné. Le premier lien n'y met rien, ces pages étaient déjà écrites
  const now = pagesByLeaf();
  const day = docxDay(m);
  const plus = m.known ? Groupe.gained(had, now, had.size !== now.size || [...now.keys()].some(k => !had.has(k))) : [];
  for (const [k, n] of plus) noteOn(state, k, n, day);
  const act = tenth(plus.reduce((s, [, n]) => s + n, 0));
  addActivity(act, day);
  if (!state.trackedSince) state.trackedSince = todayKey();
  const here = stillHere();
  const answer = partage.count(id, key, m.from, snap);       // avant de redessiner : une étape franchie s'enregistre au passage, et la lecture partirait avec elle sans être comptée
  close();
  if (!quick && _view !== 'these') setView('these');
  render();
  updateWordButton();
  const got = await answer;
  if (got !== 'ok') for (const [k, p] of olds) savePrints(k, p);
  if (!here()) return got === 'ok' || got === 'other';
  updateWordButton();
  if (got === 'other') return elsewhere();
  if (got !== 'ok') {
    if (!quick) toast(DOC_ERRORS[got === 'plan' ? 'group-plan' : 'group-save'], 'warn', { key: 'docx', duration: 9000 });
    return false;
  }
  _aside = quick && m.known && !plus.length ? docxAside(m) || _aside : '';
  savePrints(key, base);
  _syncState.at = Date.now();
  liveSynced(key, m.sig, null);
  renderSyncCaption();
  const quiet = ['renamed', 'added', 'gone', 'instead'].every(k => !out[k].length);
  if (!m.known) {
    const pages = tenth(m.leaves.reduce((s, l) => s + (l.own ? l.n.own : l.n.pg), 0));
    toast(`${trunc(m.name, 30)} est relié : ${fmt1(pages)}\u00A0${pageWord(pages)}. Vos pages se mettront à jour toutes seules, pour tout le groupe.`, 'success', {
      key: 'docx', undo: true, duration: 9000, action: { label: 'Annuler', fn: () => { savePrints(key, null); restoreSnapshot(snap, `${trunc(m.name, 30)} n'est plus relié.`); updateWordButton(); } },
    });
    return true;
  }
  if (quick && quiet && !plus.length) return 'same';
  if (!m.auto) toast(`${trunc(m.name, 28)} relu : ${Math.abs(act) >= 0.05 ? `${signedPages(act)} ${day === todayKey() ? 'aujourd\'hui' : relDay(day).toLowerCase()}` : 'tout est à jour'}.`, 'success', { key: 'docx' });
  return true;
}

/** Applique une synchro. quick = sans aperçu (fichier connu, rien d'inattendu). Dans un écrit de groupe, la réponse vient du serveur : c'est une promesse. */
function applyDocx(m, quick) {
  if (!quick) {
    // Le plan a pu changer depuis que l'aperçu est ouvert
    if (m.planEmpty !== planBlank()) { m.planEmpty = planBlank(); buildDocxRows(m); } else docxPair(m);
  }
  if (m.idle) return docxIdle(m);
  if (!m.out) { toast('Sélectionnez au moins une partie', 'warn'); return false; }
  if (state.group) return applyShared(m, quick);
  unsay('docx-plan', 'docx-instead', 'docx-noted');
  const snap = snapshotState();
  const before = writtenPages();
  const parts = partPages();
  const byLeaf = pagesByLeaf();
  const byHand = leavesOf(state.chapters).filter(p => p.docFile === m.key && Number.isFinite(p.docPages)).reduce((n, p) => n + Math.max(0, (p.writtenPages || 0) - p.docPages), 0);
  const pageDelta = m.delta;
  const grown = m.count ? docxActivityDelta(m) : 0;
  const day = docxDay(m);
  const wordsChanged = !m.known || m.before !== m.inclWords;
  // Ce qu'on a fait du texte : pages retravaillées et coupées (en deçà d'une vingtaine de mots, on ne retient rien)
  const cur = docxPrints(m);
  const fp = cur ? printsId(cur) : null;
  const meas = m.count ? docxMeasure(m, cur) : null;
  const inPages = w => { const v = m.wpp > 0 ? Math.round((w / m.wpp) * 100) / 100 : 0; return v >= 0.05 ? v : 0; };
  const reworkP = meas ? inPages(meas.reworked) : 0;
  const mended = !!meas && meas.mended;
  const cutP = meas ? inPages(meas.cut) : grown < 0 ? -grown : 0;       // plus court, sans qu'on sache où : au moins autant a été coupé
  const prevBase = _prints.get(m.key) || null;
  // Un passage coupé plus tôt dans la journée et remis en place : ce n'est pas du texte écrit, et il n'est plus coupé
  const from = m.old || prevBase;
  const cuts = cutsOf(prevBase, day);
  const back = docxReturns(m, cuts, { from, cur, meas, fp, grown, cutP, inPages });
  if (meas && from && cur) keepCut(cuts, day, from, cur);
  const sum = (list, f) => Math.round(list.reduce((s, b) => s + b[f], 0) * 100) / 100;
  const sameDay = back.filter(b => b.day === day && !b.out), late = back.filter(b => !sameDay.includes(b));
  const backW = sum(sameDay, 'words');
  const backP = Math.min(sum(sameDay, 'p'), Math.round(pagesOn(state.cuts, day) * 100) / 100);
  const lateP = sum(late, 'p');                            // coupé un autre jour, ou parti avec un document remplacé : cette journée n'en gagne rien
  // Ce que l'on avait noté à la main avant que le document ne l'ait est déjà au journal, à son jour
  const counted = m.count && docxComparable(m);
  const notes = counted ? docxNotes(m, docxWords(m, cur), Math.max(0, grown + cutP - backP - lateP), day) : null;
  const { found: already, left: unfound } = notes ? matchNotes(state, notes) : { found: 0, left: [] };
  if (!counted) markFound(state, docxCovers(m));
  const again = docxAgain(m);
  if (again.size) markFound(state, id => again.has(id));
  const act = Math.round((grown - already - lateP) * 100) / 100;
  const quiet = ['renamed', 'added', 'gone', 'moved', 'instead'].every(k => !m.out[k].length);
  const same = quick && pageDelta === 0 && grown === 0 && !reworkP && !cutP && quiet;
  _aside = same ? docxAside(m) || _aside : '';

  const out = docxPlan(m, state.chapters);
  state.chapters = out.chapters;
  m.out = out;
  const now = docxWords(m, cur);
  for (const p of partsOf(state.chapters)) {
    if (p.docFile && p.docFile !== m.key) continue;            // suivie dans un autre document
    delete p.docWords;
    delete p.docPages;
    if (p.docFile) Object.assign(p, { docPages: p.writtenPages || 0 }, now ? { docWords: now.get(p.id) || 0 } : {});
  }
  // Les documents que celui-ci remplace ne sont plus suivis
  const linkedBefore = _linked.slice();
  const replaced = out.instead.map(k => ({
    k, name: state.docFiles[k].name, prints: _prints.get(k) || null,
    left: leavesOf(state.chapters).filter(p => p.docFile === k && p.writtenPages > 0).map(p => ({ id: p.id, title: p.title, pages: p.writtenPages })),
  }));
  // Ce que le nouveau document n'a pas de l'ancien : s'il revient (c'était le mauvais fichier), il n'aura pas été écrit deux fois
  if (cur) for (const r of replaced) if (r.prints) keepCut(cuts, day, r.prints, cur, true);
  for (const { k } of replaced) letDocGo(k);
  for (const b of late) if (!b.out) { addActivity(b.p, b.day); state.cuts[b.day] = Math.max(0, Math.round((pagesOn(state.cuts, b.day) - b.p) * 100) / 100); }
  if (grown > 0) followGrowth(byLeaf);   // le premier import n'écrit rien au journal : la partie en cours ne change pas
  if (act) addActivity(act, day);
  addWork('rework', reworkP, day);
  addWork('cuts', cutP, day);
  if (backP > 0) state.cuts[day] = Math.max(0, Math.round((pagesOn(state.cuts, day) - backP) * 100) / 100);
  // Sans mesure (empreintes absentes de cet appareil) : un texte qui a changé sans s'allonger reste un jour de travail
  if (m.count && !meas && wordsChanged && docxComparable(m) && pagesOn(state.activity, day) <= 0) markRevisionDay(day);

  docxRecall(m);
  const lighter = m.known && m.known.pv === 2 && !m.known.bare && !m.replace ? m.bare : 0;   // pages d'un titre seul, comptées jusqu'ici
  state.docFiles[m.key] = { ...docxCard(m, fp), seen: docxSeen(m) ? 1 : null };
  if (cur) {
    const base = { ...docxBase(m, cur, fp), ...(cuts.some(c => c.led.size) ? { cuts: cuts.filter(c => c.led.size) } : {}) };
    const where = b => JSON.stringify([b.ids, b.titles, b.names, b.rest && printsId(b.rest)]);
    if (!prevBase || prevBase.id !== fp || where(prevBase) !== where(base)) savePrints(m.key, base);
  } else if (prevBase) savePrints(m.key, null);
  if (!state.trackedSince) state.trackedSince = todayKey();
  _dx = null;
  if (_pendingReview && _pendingReview.key === m.key) _pendingReview = null;
  const newlyLinked = !!m.handle && canLink() && !_linked.some(l => l.key === m.key);
  if (m.handle || m.gdoc || m.url) _syncState.at = Date.now();   // document relu à l'instant : l'état affiché le dit
  if (m.handle) linkFile(m.key, m.name, m.handle);
  else if (m.was && _linked.some(l => l.key === m.key)) { _linked = _linked.filter(l => l.key !== m.key); saveLinked(); }      // l'ancien fichier, lui, n'est plus relu
  const undo = () => {
    if (m.mtime) _autoSkip.set(m.key, m.mtime);
    else if (m.sig) _autoSkip.set(m.key, m.sig);
    savePrints(m.key, prevBase);
    for (const { k, prints } of replaced) savePrints(k, prints);
    unsay('docx-plan', 'docx-instead', 'docx-noted', 'cheer');
    if (!m.known || m.was || replaced.length) { _linked = linkedBefore; saveLinked(); }
    restoreSnapshot(snap, m.known ? 'Mise à jour annulée' : `${trunc(m.name, 30)} n'est plus relié. Votre plan est revenu comme avant.`);
    updateWordButton();
  };
  // L'historique : ce que cette synchro a changé, partie par partie (rien quand le fichier n'a pas bougé)
  const changes = same ? [] : partChanges(parts);
  const netWords = counted ? m.inclWords - m.before : 0;
  // Pendant une séance suivie en direct, les relectures successives complètent la même ligne (une séance, une ligne)
  const sess = m.quiet && _live.get(m.key) ? _live.get(m.key).session : null;
  const lastLog = state.syncLog[state.syncLog.length - 1];
  const into = sess && sess.log && lastLog && lastLog.t === sess.log.t && lastLog.f === sess.log.f && lastLog.k === m.key
    && lastLog.d === day && !lastLog.x && !m.replace && m.known && lastLog.f === m.known.fp ? lastLog : null;
  // Trouvé à l'ouverture, dans un document qui ne dit pas de quand datent ses pages : peut-être d'hier (renderFound)
  const opened = !sess && !m.saved && !!(m.gdoc || m.url) && !!m.known && m.known.at < todayKey() && day === todayKey();
  const logged = same ? null : logSync(m, {
    day, act, pageDelta, changes, reworkP, mended, cutP, backP, fp, into, opened,
    // En mots : ce qu'un autre appareil devra retirer de sa propre mesure (null : synchro non portée au journal)
    words: !counted ? null : meas ? [meas.written, meas.reworked, meas.cut] : [Math.max(0, netWords), 0, Math.max(0, -netWords)],
  });
  // Le suivi en direct repart de ce texte, avec les chiffres que le journal vient de recevoir
  liveSynced(m.key, m.sig, meas ? { written: Math.max(0, meas.written - backW - sum(late, 'words')), reworked: meas.reworked, cut: meas.cut, back: backW } : null);
  if (sess && logged) sess.log = { t: logged.t, f: logged.f };
  // Le suivi venait de l'éditeur : un document synchronisé à la main redevient la source (une seule à la fois)
  if (writerOn()) {
    state.writer.on = false;
    sourceMoved();
    announce(`Vos pages viennent ${m.known ? 'de nouveau' : 'maintenant'} de votre document. Pour compter ce que vous écrivez ici : « Écrire », puis « Changer » sous la liste de vos textes.`, '', { key: 'src-doc', duration: 12000 });
  }
  saveNow(replaced.length > 0);                            // en entier : en fusion, la fiche d'un document remplacé resterait dans le compte
  if (!quick && _view !== 'these') setView('these');       // « Créer mon plan », de n'importe où : on le voit
  closeModal('docxModal');
  render();
  _syncUndo = logged ? { t: logged.t, fn: undo } : null;   // après l'enregistrement et l'étape franchie (25 %, 50 %…), qui périment les annulations précédentes
  updateWordButton();
  if (lighter > 0) {
    announce(`${lighter > 1 ? `${lighter} pages de « ${trunc(m.name, 28)} » n'ont encore qu'un titre : elles ne comptent` : `Une page de « ${trunc(m.name, 28)} » n'a encore qu'un titre : elle ne compte`} plus comme écrite${lighter > 1 ? 's' : ''}. Dès que vous y écrirez, ${lighter > 1 ? 'elles compteront' : 'elle comptera'}.`, '', { key: 'bare', duration: 12000 });
  }
  if (same) return 'same'; // fichier réenregistré sans changement

  // Les pages vont au jour où le fichier a été enregistré : on le dit quand ce n'est pas aujourd'hui
  const when = day === todayKey() ? 'aujourd\'hui' : `${relDay(day).toLowerCase()}, jour où ${m.day === day ? 'vous l\'avez écrit' : 'le fichier a été enregistré'}`;
  const work = reworkP || cutP || backP || lateP ? workBits(act + cutP - backP, reworkP, cutP, backP + lateP, mended).join(', ') : '';
  const some = Math.abs(act) >= 0.05;                      // en deçà, « +0 p. » ne dirait rien
  const named = m.replace ? [] : out.renamed;
  const detail = m.recount && pageDelta ? `pages recomptées (${fmtInt(before)} → ${fmtInt(before + pageDelta)})${some ? `, ${signedPages(act)} ${when}` : ''}`
    : work ? `${work} ${when}`
    : some ? `${signedPages(act)} ${when}`
    : pageDelta ? signedPages(pageDelta)
    : named.length ? (named.length > 1 ? `${named.length} titres mis à jour` : 'titre mis à jour') : out.moved.length ? 'plan mis à jour' : 'tout est à jour';
  // Où : la partie qui a bougé, ou leur nombre (le détail est dans les mises à jour précédentes)
  const where = m.replace || !m.known ? '' : changes.length === 1 ? ` · ${trunc(changes[0][0], 30)}` : changes.length > 1 ? ` · ${changes.length} parties`
    : named.length === 1 && !some && !work && !pageDelta ? ` · ${trunc(named[0].to, 30)}` : '';
  if (!m.known) {
    // Le premier lien : ce qui vient d'arriver, et la suite, en une phrase
    const pages = tenth(m.rows.filter(r => r.include).reduce((s, r) => s + r.pg, 0));
    const size = `${fmt1(pages)}\u00A0${pageWord(pages)}`;
    const follows = newlyLinked || m.gdoc || m.url;
    toast(follows ? `${trunc(m.name, 30)} est relié : ${size}. ${pages >= 2 ? 'Elles se mettront' : 'Elle se mettra'} à jour ${pages >= 2 ? 'toutes seules' : 'toute seule'}${newlyLinked ? '' : ', sur tous vos appareils'}.`
      : `${trunc(m.name, 30)} : ${size} dans votre plan.`, 'success', { key: 'docx', undo: true, duration: 9000, action: { label: 'Annuler', fn: undo } });
  } else if (!m.quiet) {
    const told = already >= 0.05 ? ` (et ${fmt1(already)} p. déjà notée${already >= 1.95 ? 's' : ''} à la main)` : '';
    toast(`${trunc(m.name, 28)} relu : ${detail}${told}${where}${m.was ? `. Il remplace « ${trunc(m.was, 28)} »` : ''}`, 'success', {
      key: 'docx', undo: true, action: { label: 'Annuler', fn: undo },
    });
  }
  tellPlan(m, out);
  if (notes) tellNoted(unfound, byHand - already, day);
  if (replaced.length && quick) tellInstead(m, replaced, undo);
  if ((act > 0 || reworkP || cutP) && day === todayKey()) checkDailyGoal();
  return true;
}

/* ---------- Le plan suit le document : ce qui a changé se dit, une fois, avec le geste qui le corrige ---------- */

function tellPlan(m, out) {
  if (!m.known || m.replace) return;
  const plus = out.added.filter(x => !x.split);
  const named = out.renamed.filter(x => x.how === 'place');      // reconnue à son titre ou à son texte : rien à dire
  const less = out.gone.filter(x => x.pages > 0);
  const { moved } = out;
  const n = plus.length + named.length + less.length + moved.length;
  if (!n) return;
  const same = out.total > 0 ? ` Votre objectif reste ${fmtInt(out.total)}\u00A0${pageWord(out.total)}.` : '';
  const say = (msg, action) => announce(msg, '', { key: 'docx-plan', duration: action ? 14000 : 9000, ...(action ? { action } : {}) });
  const q = t => `« ${trunc(t, 44)} »`;
  const aim = out.aim ? [...out.aim.values()].reduce((a, b) => a + b, 0) : 0;
  const more = plus.length && aim > out.total ? { label: `Viser ${fmtInt(aim)} pages`, fn: () => docxAim(out.aim, aim) } : null;
  if (moved.length === n && moved.every(x => x.to === moved[0].to)) {
    const at = Plan.find(state.chapters, moved[0].to);
    say(`${n > 1 ? `${n} parties sont` : `${q(moved[0].title)} est`} maintenant dans ${q(at ? at.ch.title : '')}, comme dans votre document.${same}`);
  } else if (n > 1) {
    const s = l => (l.length > 1 ? 's' : '');
    const bits = [plus.length && [plus, 'de plus'], named.length && [named, `renommée${s(named)}`], less.length && [less, 'en moins'], moved.length && [moved, `déplacée${s(moved)}`]].filter(Boolean)
      .map(([l, what], i) => `${l.length} ${i ? '' : `partie${s(l)} `}${what}`);
    say(`Votre plan suit votre document : ${bits.join(', ')}.${same}`, more);
  } else if (named.length) {
    const [x] = named;
    const at = Plan.find(state.chapters, x.id);
    say(`${q(x.from)} s'appelle maintenant ${q(x.to)}, comme dans votre document.`,
      at && (at.ss || !at.ch.subsections.length) ? { label: 'C\'est une autre partie', fn: () => docxApart(m.key, x) } : null);
  } else if (plus.length) {
    say(`${q(plus[0].title)} est maintenant dans votre plan.${same}`, more);
  } else {
    const [x] = less;
    const many = x.pages >= 2;
    const its = many ? `ses ${fmt1(x.pages)} pages` : `sa page${x.pages === 1 ? '' : ` (${fmt1(x.pages)})`}`;
    const drop = !stakeOf(x.id) && !m.dropped.has(x.id) ? { label: 'Retirer du plan', fn: () => docxDrop(x, !m.known.bare) } : null;
    if (m.dropped.has(x.id)) say(`${q(x.title)} n'est plus suivie : ${its} ne compte${many ? 'nt' : ''} plus.`);
    // Son texte a pu passer ailleurs dans le document : le plan n'a rien perdu
    else if (-m.delta < x.pages - 0.5) say(`${q(x.title)} n'est plus dans votre document.`, drop);
    // Jusqu'à la 6.4, une partie renommée ou retirée dans le document restait au plan avec ses pages
    else if (!m.known.bare) say(`${q(x.title)} n'est plus dans votre document, mais ${its} comptai${many ? 'en' : ''}t encore. C'est corrigé.`, drop);
    else say(`${q(x.title)} n'est plus dans votre document : ${its} ne compte${many ? 'nt' : ''} plus.`, drop);
  }
}

/** Des pages notées à la main ne sont pas dans le document : elles sortent du total, et leur jour se corrige d'un geste. left : ce qu'il n'en a pas ; lost : ce que le total en perd. */
function tellNoted(left, lost, day) {
  const mine = left.filter(x => leafById(x.s));
  const n = tenth(Math.min(lost, mine.reduce((s, x) => s + x.p, 0)));
  if (n < 0.5) return;
  const leaf = mine.every(x => x.s === mine[0].s) ? leafById(mine[0].s) : null;
  const [on] = mine;
  const past = leaf && mine.length === 1 && on.day < day;      // enregistré un jour suivant, ce document les aurait
  const many = n >= 2;
  announce(`${leaf ? `« ${trunc(leafTitle(leaf), 34)} » : ` : ''}${fmt1(n)} ${pageWord(n)} notée${many ? 's' : ''} à la main${past ? ` ${on.day === addDays(todayKey(), -1) ? 'hier' : `le ${frDate(on.day, { weekday: 'long', day: 'numeric', month: 'long' })}`}` : ''} ${many ? 'ne sont' : 'n\'est'} pas${past ? '' : ' encore'} dans votre document. Le total suit le document.`, '', {
    key: 'docx-noted', duration: past ? 14000 : 9000,
    ...(past ? { action: { label: 'Corriger ce jour', fn: () => {
      const snap = snapshotState();
      const before = Math.max(0, writtenOn(state, on.day));
      if (!noteDay(leaf.id, -n, on.day)) return;
      fitParts(state, on.day);
      saveNow();
      render();
      toast(`${daySaid(on.day, before)}.`, 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Journée remise') } });
    } } } : {}),
  });
}

/** Un document en remplace un autre, deux versions du même texte : ça se dit, avec ce que l'autre avait en propre et qui compte toujours. */
function tellInstead(m, replaced, undo) {
  const q = t => `« ${trunc(t, 34)} »`;
  const left = replaced.flatMap(x => x.left);
  const pages = tenth(left.reduce((s, x) => s + x.pages, 0));
  const old = replaced.length > 1 ? `${replaced.length} autres documents ne sont plus suivis` : `${q(replaced[0].name)} n'est plus suivi`;
  const rest = !left.length ? '' : left.length > 1 ? ` ${left.length} parties qu'il n'a pas comptent toujours (${fmt1(pages)}\u00A0${pageWord(pages)}).`
    : ` ${q(left[0].title)}, qu'il n'a pas, compte toujours (${fmt1(pages)}\u00A0${pageWord(pages)}).`;
  announce(`${old} : vos pages viennent de ${q(m.name)}.${rest}`, '', {
    key: 'docx-instead', duration: 14000,
    action: left.length === 1 && !stakeOf(left[0].id) ? { label: 'Retirer du plan', fn: () => docxDrop(left[0], true) } : { label: 'Annuler', fn: undo },
  });
}

/** « C'est une autre partie » : celle du plan reprend son titre, sans pages ; celle du document entre au plan juste après. */
function docxApart(key, x) {
  const snap = snapshotState();
  const was = Plan.totalOf(state.chapters);
  const id = tellApart(state.chapters, x, uid);
  if (!id) return;
  holdTotal(state.chapters, was, [id]);
  const base = _prints.get(key);
  const swap = v => (v === x.id ? id : v);
  if (base && base.ids) savePrints(key, { ...base, ids: base.ids.map(swap), titles: base.titles.map(([v, t]) => [swap(v), t]) });
  saveNow();
  render();
  toast(`« ${trunc(x.from, 40)} » reste dans votre plan, à écrire. « ${trunc(x.to, 40)} » est juste après.`, '', {
    undo: true, action: { label: 'Annuler', fn: () => { savePrints(key, base || null); restoreSnapshot(snap, 'Une seule partie, comme avant'); } },
  });
}

/** « Viser 68 pages » : la partie de plus s'ajoute au reste, au lieu de prendre sur lui. */
function docxAim(aim, total) {
  const snap = snapshotState();
  const leaves = leavesOf(state.chapters);
  if (leaves.length === aim.size && leaves.every(x => aim.has(x.id))) for (const x of leaves) x.targetPages = aim.get(x.id);
  else if (!Plan.fitTotal(state.chapters, total).ok) return;
  saveNow();
  render();
  toast(`Votre objectif est maintenant de ${fmtInt(totals().total)} pages.`, '', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Objectif rétabli') } });
}

/** « Retirer du plan » : la partie que le document n'a plus. lower : comptée en double, ses pages prévues s'en vont aussi. */
function docxDrop(x, lower = false) {
  const at = Plan.find(state.chapters, x.id);
  if (!at) return;
  if (!lower && (at.ss || at.ch).writtenPages >= 0.05) { toast(`« ${trunc(x.title, 40)} » a de nouveau des pages : elle reste dans votre plan.`); return; }
  const snap = snapshotState();
  const was = totals().total, goal = Plan.totalOf(state.chapters);
  removePart(x.id);
  if (!lower) holdTotal(state.chapters, goal, []);
  saveNow();
  render();
  const { total } = totals();
  toast(`« ${trunc(x.title, 40)} » n'est plus dans votre plan.${total !== was && total > 0 ? ` Votre objectif : ${fmtInt(total)}\u00A0${pageWord(total)}.` : ''}`, '', {
    undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Partie rétablie') },
  });
}

/* ---------- L'historique des synchros : ce que chacune a changé ---------- */
let _syncUndo = null;   // { t, fn } : annulation de la dernière synchro, tant que rien d'autre n'a été modifié

/** Pages rédigées de chaque partie du plan : Map(id → { title, pages }). */
function partPages() {
  const out = new Map();
  for (const ch of state.chapters) {
    const pages = ch.subsections.length ? ch.subsections.reduce((a, x) => a + (x.writtenPages || 0), 0) : (ch.writtenPages || 0);
    out.set(ch.id, { title: ch.title, pages });
  }
  return out;
}

/** Ce qui a changé depuis « before » : [[titre, pages en plus ou en moins]], les plus gros écarts d'abord. */
function partChanges(before) {
  const out = [];
  for (const [id, now] of partPages()) {
    const was = before.get(id);
    const d = Math.round((now.pages - (was ? was.pages : 0)) * 100) / 100;
    if (d) out.push([now.title, d]);
  }
  return out.sort((x, y) => Math.abs(y[1]) - Math.abs(x[1]));
}

/**
 * Inscrit une synchro dans l'historique (les SYNC_KEEP dernières sont gardées).
 * into : la ligne à compléter au lieu d'en ajouter une (les relectures d'une même séance suivie en direct).
 */
function logSync(m, { day, act, pageDelta, changes, reworkP = 0, mended = false, cutP = 0, backP = 0, fp = null, words = null, into = null, opened = false }) {
  const r2 = v => Math.round(v * 100) / 100;
  let entry = {
    t: `${todayKey()}T${nowHHMM()}`,
    s: '',
    k: m.key,
    n: m.name.slice(0, 80),
    d: day,
    a: Math.round(act * 100) / 100,
    p: Math.round(pageDelta * 100) / 100,
    o: opened ? 1 : 0,
    w: docxComparable(m) ? Math.round(m.inclWords - m.before) : null,
    c: changes.slice(0, SYNC_PARTS).map(c => ({ n: String(c[0]).slice(0, 60), d: c[1] })),
    x: m.replace ? 'plan' : !m.known ? 'new' : '',
    r: reworkP, q: reworkP && mended ? 1 : 0, u: cutP, b: backP, f: fp || '',
    ww: words ? words[0] : null, rw: words ? words[1] : 0, cw: words ? words[2] : 0,
  };
  const log = state.syncLog;
  if (into && log.length && log[log.length - 1] === into) {
    // Les parties : une ligne par partie, ses pages additionnées
    const byPart = new Map(into.c.map(c => [c.n, c.d]));
    for (const c of entry.c) byPart.set(c.n, r2((byPart.get(c.n) || 0) + c.d));
    entry = {
      ...entry,
      s: into.s || into.t.slice(11),
      a: r2(into.a + entry.a), p: r2(into.p + entry.p),
      w: into.w === null || entry.w === null ? null : into.w + entry.w,
      c: [...byPart].filter(([, d]) => d).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, SYNC_PARTS).map(([n, d]) => ({ n, d })),
      r: r2(into.r + entry.r), q: [into, entry].filter(e => e.r).every(e => e.q) ? 1 : 0, u: r2(into.u + entry.u), b: r2(into.b + entry.b),
      ww: into.ww === null || entry.ww === null ? null : into.ww + entry.ww, rw: into.rw + entry.rw, cw: into.cw + entry.cw,
    };
    state.syncLog = [...log.slice(0, -1), entry];
  } else state.syncLog = [...log, entry].slice(-SYNC_KEEP);
  return entry;
}

/** « +2,5 p. », « −1 p. » */
const signedPages = n => `${n > 0 ? '+' : '−'}${fmt1(Math.abs(n))}\u00A0p.`;

/** L'historique, dans la fenêtre « Mon document » : la dernière synchro en clair (annulable), les précédentes dépliables. */
function renderSyncLog() {
  const box = document.getElementById('syncLogBox');
  if (!box) return;
  const log = state.syncLog.slice().reverse();
  box.classList.toggle('hidden', !log.length);
  if (!log.length) { setHTML('syncLogLast', ''); setHTML('syncLogList', ''); return; }
  const clock = hm => `${Number(hm.slice(0, 2))}\u00A0h\u00A0${hm.slice(3)}`;
  const when = e => {
    const day = e.t.slice(0, 10);
    const hm = e.t.slice(11);
    // Une séance suivie en direct : ses relectures tiennent sur une ligne, du début à la fin
    return `${day === todayKey() ? 'aujourd\'hui' : relDay(day).toLowerCase()} ${e.s && e.s !== hm ? `de ${clock(e.s)} à ${clock(hm)}, en direct` : `à ${clock(hm)}`}`;
  };
  const what = e => {
    const bits = [];
    if (e.x === 'plan') bits.push('plan refait');
    else if (e.x === 'new') bits.push('première lecture');
    const work = e.r || e.u || e.b ? workBits(e.a + e.u - e.b, e.r, e.u, e.b, e.q).join(', ') : '';
    if (work) bits.push(`${work} au journal ${ofDay(e.d)}`);
    else if (e.a) bits.push(`${signedPages(e.a)} au journal ${ofDay(e.d)}`);
    else if (e.p) bits.push(`${signedPages(e.p)} sans toucher au journal`);
    if (e.w) bits.push(`${e.w > 0 ? '+' : '−'}${fmtInt(Math.abs(e.w))}\u00A0mots`);
    return bits.join(', ') || 'pages recomptées';
  };
  // Le total vient des mots, au dixième ; les parties, des pages entières du plan. Quand les deux ne font pas le même compte, elles se nomment sans nombre
  const even = e => !!e.x || Math.abs(e.c.reduce((s, c) => s + c.d, 0) - (e.a || e.p)) < 0.05;
  const parts = e => (e.c.length ? `<span class="sl-parts">${even(e) ? e.c.map(c => `${esc(trunc(c.n, 34))}\u00A0: ${signedPages(c.d)}`).join(' ; ') : e.c.map(c => esc(trunc(c.n, 34))).join(', ')}</span>` : '');
  const line = e => `<b>${esc(trunc(e.n, 34))}</b>, ${when(e)} : ${what(e)}.${parts(e)}`;
  const last = log[0];
  const canUndo = _syncUndo && _syncUndo.t === last.t;
  setHTML('syncLogLast', `<span>${typo(line(last))}</span>${canUndo
    ? `<button type="button" class="lk-btn" onclick="undoLastSync()" title="Revenir à l'état d'avant ${last.s ? 'la dernière relecture de cette séance' : 'cette mise à jour'}">${last.s ? 'Annuler la dernière relecture' : 'Annuler cette mise à jour'}</button>` : ''}`);
  const older = log.slice(1);
  document.getElementById('syncLogMore').classList.toggle('hidden', !older.length);
  setText('syncLogCount', `Mises à jour précédentes (${older.length})`);
  setHTML('syncLogList', older.map(e => `<li>${typo(line(e))}</li>`).join(''));
}

function undoLastSync() {
  const u = _syncUndo;
  if (!u) return;
  _syncUndo = null;
  u.fn();
  renderSyncLog();
}

/* ---------- Aperçu (première synchro d'un fichier, ou nouveautés) ---------- */

/** « → Méthodologie » : où va cette partie du document, dans le plan. */
function docxSelect(i, j, now, list, fresh) {
  const opts = list.map(p => `<option value="${p.id}"${p.id === now ? ' selected' : ''}>→ ${esc(trunc(p.title, 42))}</option>`);
  return `<select onchange="docxMap(${i},${j},this.value)" aria-label="Sa place dans votre plan"><option value="">${fresh}</option>${opts.join('')}</select>`;
}

function docxRowHTML(m, node, i, j, r) {
  const isCh = j < 0;
  const words = isCh ? docxChapterWords(node) : docxKidWords(r, node);
  const bare = words > 0 && !(isCh ? docxChapterPages(node) : docxKidPages(r, node));   // rien encore sous le titre
  const kids = isCh ? node.children.filter(c => c.include) : [];
  const place = id => { const at = id ? Plan.find(state.chapters, id) : null; return at && { p: at.ss || at.ch, ch: at.ch, subs: at.ss ? [] : at.ch.subsections }; };
  const at = place(node.map);
  const note = t => `<span class="dx-note">${t}</span>`;
  const ready = m.planEmpty || m.replace;                             // le plan se fait d'après ce document : rien à rapprocher
  const subs = kids.length ? note(`+ ${kids.length} sous-partie${kids.length > 1 ? 's' : ''}`) : '';
  const own = !kids.length || node.own > 0;                          // des pages à elle, et pas seulement celles de ses sous-parties
  const pages = at && own ? `<span class="dx-delta">${fmt1(at.subs.length ? at.subs.reduce((s, x) => s + (x.writtenPages || 0), 0) : at.p.writtenPages)} → <b>${fmt1(kids.length ? node.own : node.pg)}</b> p.</span>` : '';
  let ctl;
  if (!node.include) ctl = `<span class="dx-ign">${{ other: 'suivie dans un autre document', gone: 'retirée de votre plan' }[node.off] || 'laissée de côté'}</span>`;
  else if (ready) ctl = '';
  else if (node.hush) ctl = note('retiré de votre plan') + subs;
  else if (isCh) {
    const extra = !at ? subs : pages + (!kids.length && at.subs.length ? note(`dans ses ${at.subs.length} sous-parties`) : '');
    const list = at && at.p !== at.ch ? [at.p, ...state.chapters] : state.chapters;
    ctl = node.locked ? note(at ? 'ce document' : 'un chapitre de plus') + extra : docxSelect(i, -1, node.map, list, '+ Un chapitre de plus') + extra;
  } else {
    const up = place(r.map);
    if (!at && up && !up.subs.length) ctl = note(`comptée dans « ${esc(trunc(up.p.title, 30))} »`);
    else if (!up && !at) ctl = note('une partie de plus');
    else {
      const list = up ? up.subs : [];
      ctl = docxSelect(i, j, node.map, at && !list.includes(at.p) ? [at.p, ...list] : list, '+ Une partie de plus') + pages;
    }
  }
  return `<div class="dx-row ${isCh ? 'dx-ch' : 'dx-ss'}${node.include ? '' : ' off'}">
    <label class="dx-check"><input type="checkbox" ${node.include ? 'checked' : ''} ${node.locked ? 'disabled' : ''}
      onchange="docxToggle(${i},${j},this.checked)" aria-label="Suivre cette partie"></label>
    <div class="dx-main"><div class="dx-title">${esc(node.label || node.title)}</div><div class="dx-meta">${bare ? 'Titre seul' : `${fmtInt(words)} mot${words > 1 ? 's' : ''}`} · <b>${fmt1(node.pg)} p.</b>${ready && node.include && !kids.length ? ` sur ${fmtInt(node.target)} prévues` : ''}</div></div>
    <div class="dx-map">${ctl}</div>
  </div>`;
}

/** Ce document n'est-il qu'une partie du texte ? C'est la réponse cochée sous « Ce document contient ». */
const docxIsPart = m => !!m.scope || (!m.planEmpty && !m.whole && (!m.known || (!!m.out && leavesOf(state.chapters).some(p => p.writtenPages > 0 && !m.out.covered.has(p.id)))));

/** Ce que le plan va devenir, en deux phrases : ses pages, et l'objectif, qui ne bouge pas. warn : il en perd beaucoup. */
function docxNote(m) {
  const { out } = m;
  const aim = m.planEmpty && out ? Plan.totalOf(out.chapters) : 0;
  if (aim > m.totalTarget) return { text: `Votre texte dépasse déjà cet objectif par endroits : il sera de <b>${fmtInt(aim)} pages</b>.`, warn: false };
  if (m.planEmpty || !out) return { text: '', warn: false };
  const now = writtenPages();
  const moves = Math.abs(m.delta) >= 0.05;
  const mine = tenth(m.rows.filter(r => r.include).reduce((s, r) => s + r.pg, 0));
  const was = tenth(mine - m.delta);                                   // celles que ces pages remplacent
  const n = v => `<b>${fmt1(v)} ${pageWord(v)}</b>`;
  const here = m.scope && Plan.find(state.chapters, m.scope);
  let text = '';
  if (state.group) {
    // À plusieurs, ce qu'on a noté à la main et que le document n'a pas encore reste compté : on dit ce que devient le total
    const inPart = chapters => { const at = Plan.find(chapters, m.scope); return at ? tenth(leavesOf([at.ss ? { ...at.ch, subsections: [at.ss] } : at.ch]).reduce((s, x) => s + (x.writtenPages || 0), 0)) : 0; };
    const [a, b] = here ? [inPart(state.chapters), inPart(out.chapters)] : [now, tenth(now + m.delta)];
    if (Math.abs(b - a) >= 0.05) text = a < 0.05 && !here ? `Votre plan reçoit ${b >= 2 ? 'ces' : 'cette'} ${n(b)}.` : `${here ? `« ${esc(trunc((here.ss || here.ch).title, 44))} »` : 'Votre plan'} passera de <b>${fmt1(a)}</b> à ${n(b)}.`;
    else if (mine >= 0.05 && !m.known) text = `${mine >= 2 ? 'Ces' : 'Cette'} ${n(mine)} ${mine >= 2 ? 'prennent' : 'prend'} la place de celles que vous aviez notées.`;
    if (text && leavesOf(out.chapters).some(x => Groupe.handOf(x) >= 0.05)) text += ' Ce que vous aviez noté à la main et que le document n\'a pas encore reste compté.';
  } else if (here) text = moves ? `« ${esc(trunc((here.ss || here.ch).title, 44))} » passera de <b>${fmt1(was)}</b> à ${n(mine)}.` : '';
  else if (m.scope && was < 0.05) text = `Un chapitre de plus : ${n(mine)}.`;
  else if (m.known && !m.whole) text = moves ? `Votre plan passera de <b>${fmt1(now)}</b> à ${n(tenth(now + m.delta))}.` : '';
  else if (was < 0.05) text = `Votre plan reçoit ${mine >= 2 ? 'ces' : 'cette'} ${n(mine)}.`;
  else if (!moves) text = `Ces ${n(mine)} prennent la place de celles que vous aviez notées.`;
  else text = `Ces ${n(mine)} remplacent les <b>${fmt1(was)}</b> que vous aviez notées.`;
  const old = out.instead.map(k => state.docFiles[k].name);
  if (old.length) text += ` ${old.length > 2 ? `${old.length} autres documents ne seront` : old.map(x => `« ${esc(trunc(x, 34))} »`).join(' et ') + (old.length > 1 ? ' ne seront' : ' ne sera')} plus suivi${old.length > 1 ? 's' : ''}.`;
  if (text && out.total > 0) text += ` Votre objectif reste ${n(out.total)}.`;
  // Beaucoup de pages en moins. Si le document, lui, n'a pas raccourci, c'est que le plan les comptait deux fois
  const lost = -m.delta - out.gone.filter(x => m.dropped.has(x.id)).reduce((s, x) => s + x.pages, 0);
  const long = docxComparable(m) && !m.loose && m.inclWords >= m.before * 0.85;
  const warn = lost >= 3 && lost >= now * 0.15 && !long;
  const twice = long ? tenth(lost - Math.max(0, m.before - m.inclWords) / Math.max(80, m.wpp || 0)) : 0;
  if (twice >= 1 && text) text += ` ${twice >= 2 ? `${fmt1(twice)} pages étaient comptées` : 'Une page était comptée'} deux fois.`;
  if (m.older) text += ` Ce fichier est plus ancien que ${m.was ? `« ${esc(trunc(m.was, 34))} »` : 'celui que vous aviez donné'}${m.known.saved && m.saved ? ` : il a été enregistré le ${fmtDateShort(dayKey(new Date(m.saved)))}, l'autre le ${fmtDateShort(dayKey(new Date(m.known.saved)))}` : ''}.`;
  if (m.unsure) return { text: `Votre plan compte déjà <b>${fmt1(now)} ${pageWord(now)}</b>, ce document en a <b>${fmt1(mine)}</b>. Contient-il tout votre texte, ou une partie seulement ?`, warn };
  if (warn && !m.replace && !(m.whole && m.falls)) text += m.whole ? ' Si ce document n\'est qu\'une partie de votre texte, choisissez « une partie seulement ».' : ' Vérifiez que c\'est le bon document, et qu\'il est complet.';
  return { text, warn };
}

/** « , sans les 3 premières pages, « Bibliographie » ni « Annexes » » : ce que le plan ne compte pas, nommé, le plus gros d'abord. */
function docxLeftOut(m) {
  const fore = (m.outline.frontPages || 0) * m.k;
  const left = new Map();
  const add = n => { const t = trunc(n.title, 28); left.set(t, (left.get(t) || 0) + (n.pg || 0)); };
  for (const r of m.rows) { if (!r.include) add(r); else for (const c of r.children) if (!c.include) add(c); }
  for (const [t, p] of left) if (p < 0.05) left.delete(t);
  const names = [...left.keys()];
  const most = [...left].sort((a, b) => b[1] - a[1]).slice(0, left.size > 3 ? 2 : 3).map(x => x[0]);
  const bits = fore >= 0.5 ? [fore < 1.5 ? 'la première page' : `les ${fmtInt(fore)} premières pages`] : [];
  bits.push(...names.filter(t => most.includes(t)).map(t => `« ${esc(t)} »`));
  const more = names.length - most.length;
  if (more > 0) bits.push(more > 1 ? `${more} autres parties` : 'une autre partie');
  return bits.length ? `, sans ${bits.length > 1 ? `${bits.slice(0, -1).join(', ')} ni ${bits[bits.length - 1]}` : bits[0]}` : '';
}

function renderDocxPreview() {
  const m = _dx;
  if (!m) return;
  const res = m.res;
  const o = m.outline;
  const single = !!m.scope;
  const nCh  = single ? 0 : m.rows.length;
  const nSub = m.rows.filter(r => r.include).reduce((s, r) => s + r.children.filter(c => c.include).length, 0);
  const total = Math.max(1, Math.round(res.totalPages * m.k));
  const found = single
    ? (nSub ? `${nSub} sous-partie${nSub > 1 ? 's' : ''} détectée${nSub > 1 ? 's' : ''}.` : 'Pas de titres : tout le texte est compté pour ce chapitre.')
    : `${nCh} partie${nCh > 1 ? 's' : ''} détectée${nCh > 1 ? 's' : ''}${nSub ? `, ${nSub} sous-partie${nSub > 1 ? 's' : ''}` : ''}.`;
  const kept = tenth(m.rows.filter(r => r.include).reduce((s, r) => s + r.pg, 0));
  const front = !single && kept && kept < total - 0.5 ? ` Comptées dans votre plan : ${fmt1(kept)} ${pageWord(kept)}${docxLeftOut(m)}.` : '';
  const bare = m.bare > 1 ? ` ${m.bare} pages n'ont encore qu'un titre : elles compteront quand vous y écrirez.`
    : m.bare === 1 ? ' Une page n\'a encore qu\'un titre : elle comptera quand vous y écrirez.' : '';
  // « ≈ » quand le nombre de pages est calculé (mise en page simulée, densité) et non lu dans le document
  const firm = res.pageSource === 'pdf' || res.pageSource === 'word' || res.pageSource === 'meta' || (!m.scaled && Math.abs(m.k - 1) > 0.001);
  setHTML('docxSummary', typo(`<b>${esc(m.name)}</b>${m.was ? `, à la place de « ${esc(trunc(m.was, 34))} »` : ''} : ${fmtInt(res.totalWords)} mots, <b>${firm ? '' : '≈ '}${fmtInt(total)} page${total > 1 ? 's' : ''}</b>. ${found}${front}${bare}`));
  const say = docxNote(m);
  const note = document.getElementById('docxTotalNote');
  note.classList.toggle('hidden', !say.text);
  note.classList.toggle('docx-suggest', say.warn);
  note.innerHTML = typo(say.text);
  document.getElementById('docxSuggest').classList.toggle('hidden', !m.suggest);
  document.getElementById('docxRecount').classList.toggle('hidden', !m.recount);
  // Titres repérés à leur mise en forme (document sans styles de titre) : on le dit, le plan est à vérifier
  const guessed = res.headingSource === 'layout' && m.rows.length > 0;
  document.getElementById('docxHeadNote').classList.toggle('hidden', !guessed || res.kind === 'pdf');
  // Un PDF sans signets ni balises : son plan est deviné. Trop de chapitres, le même titre trois fois, ou presque rien à compter, et il est sûrement faux
  const same = m.rows.reduce((l, r) => { const t = normalizeTitle(r.title); return l.set(t, (l.get(t) || 0) + 1); }, new Map());
  const vague = m.rows.length > 25 || [...same.values()].some(n => n > 2) || (total > 20 && m.rows.reduce((s, r) => s + (r.aside ? 0 : r.pg), 0) < total * 0.4);
  document.getElementById('docxPdfNote').classList.toggle('hidden', !guessed || res.kind !== 'pdf' || single || (!!m.known && !vague));
  setHTML('docxPdfNote', typo(`${vague ? 'Ce PDF n\'a pas de signets, et ses titres se distinguent mal du texte : ce plan est sans doute faux.' : 'Ce PDF n\'a pas de signets : ses titres sont repérés à leur mise en forme. Vérifiez-les.'} Avec votre fichier Word, LibreOffice ou Google Docs, le plan est exact.`));

  // D'où vient le nombre de pages, et comment le corriger
  const pagesEl = document.getElementById('docxPages');
  if (document.activeElement !== pagesEl) pagesEl.value = total;
  const lay = res.layout;
  const layTxt = lay && lay.font ? ` (${esc(lay.font)} ${fmt1(lay.size)}${lay.spacing ? `, interligne ${fmt1(lay.spacing)}` : ''}${lay.paper ? `, ${lay.paper === 'Letter' ? 'format Lettre' : lay.paper}` : ''})` : '';
  // Un PDF : d'où vient son plan (signets, titres balisés, mise en forme, titres de votre plan)
  const HEADS = {
    outline: 'plan lu dans ses signets', tags: 'plan lu dans ses titres balisés',
    layout: 'titres repérés d\'après la mise en forme, à vérifier ci-dessous', plan: 'parties situées d\'après les titres de votre plan',
  };
  const SRC = {
    pdf: res.kind === 'pdf' ? `pagination du PDF, exacte${HEADS[res.headingSource] ? ` · ${HEADS[res.headingSource]}` : ''}` : 'pagination de Google Docs, exacte',
    word: res.kind === 'odt' ? 'pagination enregistrée par LibreOffice, exacte' : 'pagination enregistrée par Word, exacte',
    meta: `nombre de pages indiqué par ${res.kind === 'odt' || res.gen === 'libreoffice' ? 'LibreOffice' : 'le fichier'}`,
    layout: `calculé d'après la mise en page${layTxt}`,
    density: 'estimation sans mise en page (une page courante : Times 12, interligne 1,5). Indiquez le vrai nombre de pages de votre document : il sera retenu',
  };
  const corrected = !m.scaled && Math.abs(m.k - 1) > 0.001;
  setHTML('docxPagesHint', corrected
    ? `corrigé par vous, retenu pour ce document · <button type="button" class="linklike" onclick="docxResetPages()">rétablir (${fmtInt(Math.max(1, Math.round(res.totalPages)))})</button>`
    : m.scaled ? 'estimation, à la mesure de la dernière pagination exacte de ce document' : (SRC[res.pageSource] || ''));

  // Tout le texte, ou une partie ? La question ne se pose qu'une fois, ou quand le chapitre de ce fichier a quitté le plan
  const ask = m.planEmpty || !m.known || m.review || m.scope === NEW_CHAPTER;
  const part = docxIsPart(m);
  if (m.falls && m.whole) m.falls = [writtenPages(), tenth(writtenPages() + m.delta)];
  const opt = (v, on, title, sub) => `<label class="dx-mode${on ? ' on' : ''}"><input type="radio" name="docxMode" value="${v}" ${on ? 'checked' : ''} onchange="docxSetMode('${v}')">
      <span><b>${title}</b><small>${sub}</small></span></label>`;
  document.getElementById('docxAsk').classList.toggle('hidden', !ask);
  const [my, My] = state.group ? ['notre', 'Notre'] : ['mon', 'Mon'];
  setHTML('docxModes', !ask ? '' : m.planEmpty
    ? opt('all', !part, `tout ${my} texte`, `Ses chapitres deviennent ${my} plan.`) + opt('part', part, 'un seul chapitre', state.group ? 'Les autres viendront ensuite.' : 'J\'ajouterai les autres ensuite.')
    : opt('all', !part && !m.unsure, `tout ${my} texte`, m.falls ? `${My} plan passera de ${fmt1(m.falls[0])} à ${fmt1(m.falls[1])} ${pageWord(m.falls[1])}.` : `${My} plan suit ce document.`)
      + opt('part', part && !m.unsure, 'une partie seulement', `Le reste de ${my} plan ne change pas.`));
  const chapRow = document.getElementById('docxScopeRow');
  chapRow.classList.toggle('hidden', !ask || !part || m.planEmpty);
  if (!m.planEmpty) {
    const o1 = (v, label) => `<option value="${v}"${v === m.scope ? ' selected' : ''}>${label}</option>`;
    const at = m.scope && Plan.find(state.chapters, m.scope);
    document.getElementById('docxScope').innerHTML = (docxTops(m).length > 1 || !m.scope ? o1('', 'Plusieurs chapitres') : '') + o1(NEW_CHAPTER, 'Un chapitre de plus')
      + (at && at.ss ? [at.ss, ...state.chapters] : state.chapters).map(c => o1(c.id, esc(trunc(c.title, 48)))).join('');
  }
  const titleRow = document.getElementById('docxNewTitleRow');
  titleRow.classList.toggle('hidden', m.scope !== NEW_CHAPTER);
  const titleEl = document.getElementById('docxNewTitle');
  if (m.scope === NEW_CHAPTER && document.activeElement !== titleEl) titleEl.value = m.newTitle;

  // À quel niveau de titre sont les chapitres ? (proposé automatiquement, modifiable, retenu pour ce document)
  const levelRow = document.getElementById('docxLevelRow');
  const showLevel = !single && o.levels.length >= 2;
  levelRow.classList.toggle('hidden', !showLevel);
  if (showLevel) {
    const lv = (v, label) => `<option value="${v}"${String(m.level) === String(v) ? ' selected' : ''}>${label}</option>`;
    document.getElementById('docxLevel').innerHTML =
      (m.known && !m.known.level ? lv('legacy', 'comme la dernière fois') : '')
      + lv('auto', `repérés automatiquement${m.autoLevel ? ` (niveau ${m.autoLevel})` : ''}`)
      + o.levels.map(l => lv(l.level, `les titres de niveau ${l.level} (${l.count})`)).join('');
  }

  document.getElementById('docxTotalRow').classList.toggle('hidden', !m.planEmpty);
  const totEl = document.getElementById('docxTotal');
  if (m.planEmpty && document.activeElement !== totEl) totEl.value = m.totalTarget;

  let html = '';
  m.rows.forEach((r, i) => {
    html += docxRowHTML(m, r, i, -1, null);
    if (r.include) r.children.forEach((c, j) => { html += docxRowHTML(m, c, i, j, r); });
  });
  if (!m.rows.length) {
    html = `<p class="dx-empty">Aucun titre détecté dans ce document. Choisissez « ${m.planEmpty ? 'un seul chapitre' : 'une partie seulement'} » ci-dessus : tout son texte sera compté.</p>`;
  }
  setHTML('docxRows', html);
  document.getElementById('docxRows').classList.toggle('plain', m.planEmpty || m.replace);

  // Ce que le plan a, et pas ce document
  const names = l => l.slice(0, 4).map(x => `« ${esc(trunc(x.title, 40))} »`).join(', ') + (l.length > 4 ? ` et ${l.length - 4} autre${l.length > 5 ? 's' : ''}` : '');
  const absent = docxSpare(m);
  document.getElementById('docxKeepRow').classList.toggle('hidden', !m.whole || !absent.length);
  document.getElementById('docxKeep').checked = m.keep;
  setHTML('docxKeepLbl', typo(`Garder dans ${my} plan ce que ce document n'a pas encore : ${names(absent)}`));
  const gone = m.known && m.out ? m.out.gone.filter(x => x.pages > 0) : [];
  const [aside, lost] = [gone.filter(x => m.dropped.has(x.id)), gone.filter(x => !m.dropped.has(x.id))];
  setHTML('docxMissing', typo(m.replace && absent.length ? `Retirés du plan : ${names(absent)}.`
    : [lost.length ? `N'est plus dans ce document : ${names(lost)}.` : '', aside.length ? `Ses pages ne compteront plus : ${names(aside)}.` : ''].filter(Boolean).join(' ')));

  const grown = m.rows.some(r => r.include) ? docxActivityDelta(m) : 0;
  const already = grown > 0 && docxComparable(m) && m.out ? matchNotes({ ...state, journal: { ...state.journal } }, docxNotes(m, docxWords(m, docxPrints(m)), grown, docxDay(m))).found : 0;
  const delta = Math.round((grown - already) * 100) / 100;
  // Un document vu pour la première fois et plus court que le plan : rien n'a été retiré aujourd'hui, il n'y a rien à noter
  document.getElementById('docxCountRow').classList.toggle('hidden', !!state.group || delta === 0 || (delta < 0 && !docxComparable(m)));
  document.getElementById('docxCount').checked = m.count;
  setText('docxCountLbl', delta < 0 ? `Noter ${fmt1(-delta)} p. de moins dans mon journal ${ofDay(docxDay(m))}` : `Ajouter ${fmt1(delta)} p. à mon journal ${ofDay(docxDay(m))}`);
  setText('docxCountHint', docxComparable(m)
    ? `C'est ce qui a changé depuis la dernière lecture de ce document${already >= 0.05 ? `, sans les ${fmt1(already)}\u00A0p. déjà notées à la main` : ''}.`
    : 'Première lecture de ce document : laissez décoché, ces pages étaient déjà écrites.');
  setText('docxApply', m.scope === NEW_CHAPTER ? 'Ajouter ce chapitre' : `${m.planEmpty ? 'Créer' : 'Mettre à jour'} ${my} plan`);
  document.getElementById('docxApply').disabled = !m.out;
}

function docxNode(i, j) { const r = _dx.rows[i]; return j < 0 ? r : r.children[j]; }

/** Une case ou un nombre a changé : le rapprochement se refait autour de ce qui a été choisi à la main. */
function docxRefresh() {
  const m = _dx;
  if (m.planEmpty && !m.totalTouched) {
    // L'objectif total proposé suit le nombre de pages du document tant qu'on ne l'a pas fixé soi-même
    m.totalTarget = likelyTotal(state.workType, m.rows.filter(r => r.include).reduce((s, r) => s + docxChapterPages(r), 0) * m.k);
  }
  docxPair(m);
  renderDocxPreview();
}

function docxToggle(i, j, on) {
  const node = docxNode(i, j);
  node.include = on;
  node.asked = true;
  docxRefresh();
}

function docxMap(i, j, val) {
  const node = docxNode(i, j);
  node.map = val;
  node.set = true;
  docxRefresh();
}

/** Les chapitres du document, sans la bibliographie ni les annexes. */
function docxTops(m) {
  if (!m.tops) m.tops = buildOutline(m.res.segments, m.res.frontWords, 'auto').chapters.filter(c => !isSidePart(c.title));
  return m.tops;
}

/** « Ce document contient » : 'all', tout mon texte, ou 'part', une partie seulement (scope dit laquelle ; vide : plusieurs chapitres). */
function docxSetMode(mode) {
  if (!_dx) return;
  const m = _dx;
  m.unsure = false;
  if (mode === 'all') m.scope = '';
  else if (m.planEmpty) m.scope = NEW_CHAPTER;
  else m.scope = (m.known && Plan.find(state.chapters, m.known.scope) ? m.known.scope : '') || detectScope(m.res, m.name) || (docxTops(m).length > 1 ? '' : NEW_CHAPTER);
  m.whole = mode === 'all' && !m.planEmpty;
  m.keep = true;
  buildDocxRows(m);
  renderDocxPreview();
}

function docxSetScope(val) {
  if (!_dx) return;
  _dx.scope = val === NEW_CHAPTER || Plan.find(state.chapters, val) ? val : '';
  _dx.whole = false;
  buildDocxRows(_dx);
  renderDocxPreview();
}

/** « Garder dans mon plan ce que ce document n'a pas encore ». */
function docxSetKeep(on) {
  if (!_dx) return;
  _dx.keep = on;
  evaluateDocx(_dx);
  renderDocxPreview();
}

/** Titre du chapitre que ce fichier va créer. */
function docxSetNewTitle(val) {
  if (!_dx || _dx.scope !== NEW_CHAPTER) return;
  const t = String(val || '').trim().slice(0, 300);
  if (!t) return;
  _dx.newTitle = t;
  if (_dx.rows[0]) _dx.rows[0].title = t;
  const el = document.querySelector('#docxRows .dx-ch .dx-title');
  if (el) el.textContent = t;
}

/** Niveau de titre des chapitres : 'auto', 'legacy' (comme avant) ou un numéro de niveau. */
function docxSetLevel(val) {
  if (!_dx) return;
  _dx.level = val === 'auto' || val === 'legacy' ? val : (parseInt(val, 10) || 'auto');
  _dx.suggest = false;
  buildDocxRows(_dx);
  renderDocxPreview();
}

/** « Ce document fait N pages » : la correction est retenue pour ce document et suivra ses prochaines synchros. */
function docxSetPages(val) {
  if (!_dx) return;
  const v = parseFloat(String(val).replace(',', '.'));
  if (!(v >= 1) || !(_dx.res.totalPages > 0)) return;
  _dx.scaled = false;
  _dx.k = clamp(v / _dx.res.totalPages, 0.2, 5);
  if (Math.abs(_dx.k - 1) < 0.001 || Math.round(_dx.res.totalPages) === Math.round(v)) _dx.k = 1;
  docxRefresh();
}

function docxResetPages() {
  if (!_dx) return;
  _dx.k = 1;
  const el = document.getElementById('docxPages');
  if (el) el.value = '';
  docxRefresh();
}

function docxSetTotal(val) {
  if (!_dx) return;
  const v = parseInt(val, 10);
  if (!(v > 0)) return;
  _dx.totalTarget = v;
  _dx.totalTouched = true;
  docxRefresh();
}

function docxCountChanged(on) { if (_dx) _dx.count = on; }
function applyDocxImport() {
  if (!_dx) return;
  if (!_dx.unsure) { applyDocx(_dx, false); return; }
  // Le total baisserait : la question d'abord
  document.getElementById('docxAsk').scrollIntoView({ block: 'center', behavior: calmMotion() ? 'auto' : 'smooth' });
  document.querySelector('#docxModes input').focus({ preventScroll: true });
  toast('Dites d\'abord ce que contient ce document : tout votre texte, ou une partie.', 'warn');
}
function docxBack() { _dx = null; showDocxStep(1); renderLinkedList(); }

/* ---------- Fichiers liés (Chrome / Edge sur ordinateur) ----------
   La référence au fichier est gardée sur cet appareil (IndexedDB).
   Le navigateur redemande l'autorisation de lecture quand il le faut. */

function filesDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open('jdb-files', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('handles');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function filesGet(key) {
  const fdb = await filesDb();
  return new Promise((resolve, reject) => {
    const req = fdb.transaction('handles').objectStore('handles').get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function filesSet(key, val) {
  const fdb = await filesDb();
  return new Promise((resolve, reject) => {
    const tx = fdb.transaction('handles', 'readwrite');
    tx.objectStore('handles').put(val, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

let _linkedAway = [];      // ceux des autres projets, gardés tels quels
function saveLinked() {
  if (!currentUser) return;
  const mine = _proj === FIRST ? _linked : _linked.map(l => ({ ...l, proj: _proj }));
  filesSet(currentUser.uid, mine.concat(_linkedAway)).catch(e => console.warn('Fichiers liés :', e));
}

async function initLinkedFiles() {
  _linked = [];
  _pendingReview = null;
  const owner = scope();
  if (!owner) return;
  await _printsReady;
  if (scope() !== owner) return;
  if (canLink()) {
    try {
      const list = await filesGet(currentUser.uid);
      if (scope() !== owner) return;
      const good = (Array.isArray(list) ? list : []).filter(x => x && x.key && x.handle && typeof x.handle.getFile === 'function');
      _linked = good.filter(x => (x.proj || FIRST) === _proj);
      _linkedAway = good.filter(x => (x.proj || FIRST) !== _proj);
    } catch (e) { console.warn('Fichiers liés :', e); }
  }
  renderPrimary();
  updateWordButton();
  if (hasAutoDocs()) syncAll({ manual: false });
}

function linkFile(key, name, handle) {
  if (!canLink() || !handle || typeof handle.getFile !== 'function') return;
  _linked = _linked.filter(l => l.key !== key).concat([{ key, name, handle }]);
  saveLinked();
  renderPrimary();
  updateWordButton();
}

function unlinkFile(key, silent) {
  _linked = _linked.filter(l => l.key !== key);
  if (_pendingReview && _pendingReview.key === key) _pendingReview = null;
  saveLinked();
  renderPrimary();
  updateWordButton();
  renderLinkedList();
  if (!silent) toast('Fichier délié. Vos pages restent telles quelles.', '');
}

/** « Mes documents » : ceux que le Journal connaît, avec de quoi les resynchroniser, revoir leur plan ou les oublier. */
function renderLinkedList() {
  const box = document.getElementById('linkedBox');
  if (!box) return;
  const linkedKeys = new Set(_linked.map(l => l.key));
  const all = _linked.filter(l => !state.docFiles[l.key]).map(l => [l.key, { name: l.name }]).concat(Object.entries(state.docFiles));
  box.classList.toggle('hidden', all.length === 0);
  const rows = all.map(([k, f]) => {
    const linked = linkedKeys.has(k);
    const remote = !!(f.gdoc || f.url);
    const host = f.url ? linkHost(f.url) : '';
    const kind = f.gdoc ? 'Google Docs' : f.url ? `lié par son lien (${host})` : linked ? 'fichier lié à cet appareil' : f.name === PASTE_NAME ? 'texte collé' : 'fichier';
    const open = docPage(f);
    const when = f.at ? `lu ${relDay(f.at).toLowerCase()}` : 'pas encore lu';
    const pages = f.pages ? ` · ${fmtInt(Math.round(f.pages))} p.` : '';
    return `<div class="lk-item">
      <span class="lk-ico">${icon(remote ? 'link' : 'doc')}</span>
      <span class="lk-main"><span class="lk-name">${esc(trunc(f.name, 44))}</span><span class="lk-meta">${kind} · ${when}${pages}</span></span>
      <span class="lk-acts">
        ${remote || linked ? `<button type="button" class="lk-btn strong" onclick="syncDoc('${k}')">Mettre à jour</button>` : ''}
        <button type="button" class="lk-btn" onclick="reviewDocPlan('${k}')" title="Rouvrir l'aperçu : ce que contient le document, niveau de titre des chapitres, parties ignorées, nombre de pages">Revoir</button>
        ${open ? `<a class="lk-btn" href="${esc(open)}" target="_blank" rel="noopener noreferrer">Ouvrir</a>` : ''}
        <button type="button" class="lk-btn" onclick="forgetDoc('${k}')" title="Le Journal oublie ce document. Vos pages et votre plan restent tels quels.">${remote || linked ? 'Délier' : 'Oublier'}</button>
      </span></div>`;
  });
  // À plusieurs : le document que le Journal ne sait pas lire, dont le groupe garde le lien
  if (state.link) {
    rows.push(`<div class="lk-item"><span class="lk-ico">${icon('external')}</span>
      <span class="lk-main"><span class="lk-name">${esc(linkHost(state.link))}</span><span class="lk-meta">le Journal ne le lit pas : vous notez vos pages</span></span>
      <span class="lk-acts"><a class="lk-btn strong" href="${esc(state.link)}" target="_blank" rel="noopener noreferrer">Ouvrir</a>
        <button type="button" class="lk-btn" onclick="dropLink()">Retirer</button></span></div>`);
    box.classList.remove('hidden');
  }
  setHTML('linkedList', rows.join(''));
  setText('linkedHint', state.group ? (all.length ? 'Relu tout seul dès que quelqu\'un du groupe ouvre le Journal.' : '') : writerOn()
    ? 'Votre suivi vient aujourd\'hui de ce que vous écrivez dans le Journal : ces documents ne sont plus relus. En mettre un à jour ici le remet à la source de votre suivi.'
    : hasAutoDocs()
    ? 'Les documents liés se mettent à jour tout seuls quand vous revenez sur cet onglet.'
    : 'Pour mettre à jour : déposez le fichier dans la page, collez votre texte, ou liez votre document par son lien (Google Docs, Dropbox).');
  setText('docxAddTitle', all.length ? 'Ajouter un document, ou en changer' : 'Où est votre document\u00A0?');
  setText('docxDropHow', keepsLink()
    ? 'Il reste lié : à chaque enregistrement, vos pages se mettent à jour ici toutes seules.'
    : touchOnly() ? 'Sur un ordinateur, avec Chrome ou Edge, il reste lié et vos pages se mettent à jour toutes seules. Ici, vous le choisirez à nouveau.'
    : 'Avec Chrome ou Edge, il resterait lié et vos pages se mettraient à jour toutes seules. Ici, vous le choisirez à nouveau.');
  renderSyncLog();
}

/** Hébergeur d'un fichier lié, pour l'affichage. */
function linkHost(url) {
  try {
    const h = new URL(url).hostname.replace(/^www\./, '');
    const known = [[/dropbox/, 'Dropbox'], [/githubusercontent|github/, 'GitHub'], [/^docs\.google\.com$/, 'Google Docs'], [/^drive\.google\.com$/, 'Google Drive'],
      [/(^|\.)sharepoint\.com$|onedrive|^1drv\.ms$|(^|\.)office\.com$/, 'OneDrive'], [/(^|\.)overleaf\.com$/, 'Overleaf'], [/framapad|mypads\.framapad/, 'Framapad'], [/cryptpad/, 'CryptPad'], [/(^|\.)notion\.(so|site)$/, 'Notion']];
    return (known.find(([re]) => re.test(h)) || [0, h])[1];
  } catch { return 'lien'; }
}

/** Page où ouvrir un fichier lié : pour Dropbox, la page de partage plutôt que le téléchargement. */
function linkPage(url) {
  try {
    const u = new URL(url);
    if (u.hostname === 'dl.dropboxusercontent.com') { u.hostname = 'www.dropbox.com'; u.searchParams.set('dl', '0'); }
    return u.toString();
  } catch { return ''; }
}

/** Un document n'est plus suivi : sa fiche, ses empreintes, ses choix et son lien s'en vont. Le plan et ses pages restent. */
function letDocGo(key) {
  delete state.docFiles[key];
  savePrints(key, null);
  for (const p of partsOf(state.chapters)) if (p.docFile === key) { delete p.docFile; delete p.docKey; delete p.docWords; delete p.docPages; }
  state.docIgnore = state.docIgnore.filter(x => !x.replace(/^[+*=]/, '').startsWith(`${key}|`));
  if (_linked.some(l => l.key === key)) { _linked = _linked.filter(l => l.key !== key); saveLinked(); }
  if (_pendingReview && _pendingReview.key === key) _pendingReview = null;
  _forceReview.delete(key);
}

/** Le Journal oublie un document : le plan et les pages ne bougent pas, mais ils ne sont plus rattachés à lui. */
function forgetDoc(key) {
  if (!requireReady()) return;
  const f = state.docFiles[key];
  const lf = _linked.find(l => l.key === key);
  if (!f && !lf) return;
  const snap = snapshotState();
  const before = _linked.slice();
  const prints = _prints.get(key) || null;
  letDocGo(key);
  saveNow(true); // enregistrement complet : en fusion, une fiche retirée resterait sur le serveur
  render();
  renderLinkedList();
  updateWordButton();
  toast(`${trunc((f || lf).name, 30)} : document ${state.group ? 'délié, pour tout le groupe' : 'oublié'}. Votre plan et vos pages restent tels quels.`, '', {
    undo: true,
    action: { label: 'Annuler', fn: () => {
      _linked = before;
      saveLinked();
      savePrints(key, prints);
      restoreSnapshot(snap, 'Document rétabli');
      renderLinkedList();
      updateWordButton();
    } },
  });
}

/** Synchroniser un document précis de la liste. */
async function syncDoc(key) {
  if (!requireReady()) return;
  closeModal('docxModal');
  await syncAll({ manual: true, only: key });
}

/** « Revoir » un document déjà synchronisé : son aperçu se rouvrira à la prochaine lecture. */
async function reviewDocPlan(key) {
  if (!requireReady()) return;
  _forceReview.add(key);
  const f = state.docFiles[key];
  if (f && f.gdoc) { loadGoogleDoc(f.gdoc, f.name); return; }
  if (f && f.url) { loadLinkedFile(f.url, f.name, key); return; }
  const lf = _linked.find(l => l.key === key);
  if (lf) {
    try {
      let perm = await lf.handle.queryPermission({ mode: 'read' });
      if (perm !== 'granted') perm = await lf.handle.requestPermission({ mode: 'read' });
      if (perm === 'granted') { handleDocxFile(await lf.handle.getFile(), lf.handle); return; }
    } catch (e) { console.warn('Relecture :', e); }
  }
  if (f && f.name === PASTE_NAME) {
    setDocxError('');
    toast('Collez de nouveau votre texte : l\'aperçu du plan s\'ouvrira.', '', { duration: 6000 });
    const box = document.getElementById('docxPaste');
    if (box) box.focus();
    return;
  }
  toast(`Choisissez de nouveau ${f ? trunc(f.name, 30) : 'votre document'} : l'aperçu du plan s'ouvrira.`, '', { duration: 6000 });
  pickWordFile();
}

/* ---------- Documents liés par un lien de partage ----------
   Google Docs : un document partagé « à tous les utilisateurs disposant du lien » peut
   être téléchargé par le navigateur, sans compte ni serveur intermédiaire :
     • en .docx, pour le plan, le texte et la mise en page ;
     • en PDF, dont les signets donnent la page exacte de chaque titre.
   Dropbox (et tout lien direct lisible depuis une page web) : le fichier lui-même
   (Word, LibreOffice, PDF, LaTeX…), relu tel quel.
   On garde dans les données du compte (donc sur tous les appareils) de quoi relire le
   document (identifiant Google, ou adresse du fichier) et une signature légère, pour
   savoir s'il a changé sans tout relire. Voir links.js. */
let _gsyncing = false;
const _linkFail = new Map();    // documents liés illisibles pour l'instant : clé → code d'erreur

/** Ce que l'état affiché sous le bouton doit dire des documents illisibles. Renvoie true s'il a changé. */
function linkFailState() {
  const before = `${_syncState.failed}|${_syncState.error}`;
  for (const k of [..._linkFail.keys()]) if (!state.docFiles[k]) _linkFail.delete(k);
  _syncState.failed = _linkFail.size;
  _syncState.error = _linkFail.size ? [..._linkFail.values()][0] : '';
  return before !== `${_syncState.failed}|${_syncState.error}`;
}
const _linkChecked = new Map(); // document → heure de la dernière vérification automatique
const LINK_EVERY = 3 * 60000;   // au plus une vérification automatique toutes les trois minutes par document

function gdocError(code) {
  const e = new Error(code);
  e.code = code;
  return e;
}

async function gdocFetch(id, format, ms) {
  const ctl = new window.AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(`https://docs.google.com/document/d/${id}/export?format=${format}`, { credentials: 'omit', cache: 'no-store', signal: ctl.signal });
    if (r.status === 404 || r.status === 410) throw gdocError('gdoc-404');
    if (r.status === 429 || r.status >= 500) throw gdocError('gdoc-busy');
    if (!r.ok || /text\/html/i.test(r.headers.get('content-type') || '')) throw gdocError('gdoc-private');
    return r;
  } catch (e) {
    if (e && e.code) throw e;
    // Document non partagé : Google renvoie vers sa page de connexion, que le navigateur refuse de lire
    throw gdocError(e && e.name === 'AbortError' ? 'gdoc-slow' : navigator.onLine === false ? 'gdoc-offline' : 'gdoc-private');
  } finally {
    clearTimeout(timer);
  }
}

/** Signature courte d'un texte (longueur + empreinte) : dit si le document a changé depuis la dernière fois. */
function textSignature(text) {
  return `${text.length.toString(36)}.${shortHash(text)}`;
}

/** Le texte brut d'un Google Doc : léger (moins d'une seconde), c'est lui qu'on relit pour savoir ce qui change. */
async function gdocText(id) {
  const r = await gdocFetch(id, 'txt', 45000);
  return r.text();
}

async function gdocSignature(id) {
  return textSignature(await gdocText(id));
}

/** Lit un Google Doc : renvoie l'analyse, de quoi nommer le document, et la signature de son texte. */
async function readGoogleDoc(id, knownName, knownSig) {
  const [docx, pdf, sig] = await Promise.all([
    gdocFetch(id, 'docx', 120000),
    gdocFetch(id, 'pdf', 150000).then(r => r.arrayBuffer()).catch(e => { console.warn('PDF Google Docs :', e); return null; }),
    knownSig ? Promise.resolve(knownSig) : gdocSignature(id).catch(() => null),
  ]);
  const name = dispositionName(docx.headers.get('content-disposition')).replace(/\.docx$/i, '') || knownName || 'Google Doc';
  const buf = await docx.arrayBuffer();
  // Sans le PDF (document très lourd, délai dépassé), la pagination est simulée d'après la mise en page
  const bytes = buf.byteLength + (pdf ? pdf.byteLength : 0);       // à mesurer avant la lecture, qui peut vider le tampon du PDF
  const res = await readDocument(new File([buf], `${name}.docx`), pdf ? { pdf: new Uint8Array(pdf), planTitles: planTitles() } : { planTitles: planTitles() });
  return { res, file: { name, lastModified: null, size: buf.byteLength }, sig, bytes };
}

/** Requête vers un fichier lié (Dropbox, lien direct). Les refus du navigateur (lien privé, hôte qui n'autorise pas la lecture) donnent « link-private ». */
async function linkFetch(url, method, ms) {
  const ctl = new window.AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  try {
    const r = await fetch(url, { method, credentials: 'omit', cache: 'no-store', signal: ctl.signal });
    if (r.status === 404 || r.status === 410) throw gdocError('link-404');
    if (r.status === 429 || r.status >= 500) throw gdocError('link-busy');
    if (!r.ok) throw gdocError('link-private');
    return r;
  } catch (e) {
    if (e && e.code) throw e;
    throw gdocError(e && e.name === 'AbortError' ? 'link-slow' : navigator.onLine === false ? 'link-offline' : 'link-private');
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Signature légère d'un fichier lié : sa taille, et sa date si le serveur la donne. Elle dit si le fichier
 * a changé sans le télécharger. null quand le serveur ne dit rien (il faudra alors le lire pour le savoir).
 */
async function linkSignature(url) {
  let r;
  try { r = await linkFetch(url, 'HEAD', 30000); }
  catch (e) {
    if (e && (e.code === 'link-404' || e.code === 'link-offline')) throw e;
    return null;                      // certains hôtes refusent HEAD : on lira le fichier
  }
  const len = r.headers.get('content-length');
  const stamp = (r.headers.get('last-modified') || '') + (r.headers.get('etag') || '');
  if (!len && !stamp) return null;
  return `${len || '?'}.${shortHash(stamp)}`;
}

/** Empreinte du contenu d'un fichier téléchargé (quand le serveur ne donne ni taille ni date). */
function bytesSignature(buf) {
  const u8 = new Uint8Array(buf);
  let h = 2166136261;
  for (let i = 0; i < u8.length; i++) { h ^= u8[i]; h = Math.imul(h, 16777619); }
  return `b${u8.length.toString(36)}.${(h >>> 0).toString(36)}`;
}

/** Lit un fichier lié par son adresse. Un PDF est lu par morceaux (seul le texte est téléchargé, pas les images). */
async function readLinkedFile(url, knownName, knownSig, busy) {
  const guess = parseLink(url);
  const urlName = (guess.kind === 'file' && guess.name) || '';
  let sig = knownSig || await linkSignature(url);
  const opts = readOptions(knownName || urlName || 'votre document', busy);
  if (/\.pdf$/i.test(urlName)) {
    const res = await analyzePdf({ url }, opts);
    const size = sig ? parseInt(sig, 10) : null;
    return { res, file: { name: knownName || urlName, lastModified: null, size: Number.isFinite(size) ? size : null }, sig };
  }
  const r = await linkFetch(url, 'GET', 180000);
  const name = dispositionName(r.headers.get('content-disposition')) || knownName || urlName || 'document';
  const type = r.headers.get('content-type') || '';
  const buf = await r.arrayBuffer();
  // Une page web à la place du fichier : lien de consultation, ou partage qui demande de se connecter
  if (/text\/html/i.test(type) && !/\.html?$/i.test(name)) throw gdocError('link-format');
  if (!sig) sig = bytesSignature(buf);
  const res = await readDocument(new File([buf], name, { type }), opts);
  return { res, file: { name, lastModified: null, size: buf.byteLength }, sig };
}

/** Lie (ou relit) un document à partir du lien collé : Google Docs, Dropbox, lien direct. */
async function linkDocument(input) {
  if (!requireReady()) return;
  const el = document.getElementById('gdocUrl');
  const given = typeof input === 'string' ? input : (el ? el.value : '');
  const link = parseLink(given);
  if (link.error) { setDocxError(DOC_ERRORS[link.error] || DOC_ERRORS['link-bad'], true); offerLink(given); return; }
  const ok = link.kind === 'gdoc' ? await loadGoogleDoc(link.id) : await loadLinkedFile(link.url, link.name, link.key);
  if (ok && el) el.value = '';
  if (!ok) offerLink(given);
}

/* À plusieurs, un document que le Journal ne sait pas lire (OneDrive, Overleaf, un Google Doc fermé) reste utile : le groupe garde son lien,
   qui l'ouvre d'un geste, et note ses pages. */
let _unread = '';
function offerLink(given) {
  _unread = state.group ? Groupe.pageLink(given) : '';
  if (!_unread) return;
  const host = linkHost(_unread);
  const could = /^(Google|Dropbox)/.test(host);             // il se lirait s'il était partagé : on dit d'abord comment
  if (!could) setDocxError('');
  setText('gdocKeepTxt', typo(`${could ? 'Ou gardez seulement son lien' : `Le Journal ne sait pas lire un document ${host}. Gardez quand même son lien`} : il s'ouvrira d'un geste pour tout le groupe, et vous noterez vos pages.`));
  showIf('gdocKeep', true);
}
function keepLink() {
  if (!requireReady() || !state.group || !_unread) return;
  const snap = snapshotState();
  state.link = _unread;
  document.getElementById('gdocUrl').value = '';
  closeModal('docxModal');
  saveNow();
  render();
  updateWordButton();
  toast('Votre document s\'ouvrira d\'un geste, pour tout le groupe. Vos pages se notent dans le plan.', 'success', { undo: true, duration: 7000, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Lien retiré.') } });
}
function dropLink() {
  if (!requireReady() || !state.group) return;
  const snap = snapshotState();
  state.link = '';
  saveNow();
  render();
  renderLinkedList();
  updateWordButton();
  toast('Lien retiré, pour tout le groupe. Votre plan et vos pages restent tels quels.', '', { undo: true, action: { label: 'Annuler', fn: () => { restoreSnapshot(snap, 'Lien rétabli.'); renderLinkedList(); updateWordButton(); } } });
}
/** Un fichier de l'appareil, un texte collé : les autres ne pourraient pas les relire. Un groupe suit un document en ligne. */
function onlyOnline(what = 'Ce fichier est sur votre appareil') {
  toast(`${what} : le groupe ne pourrait pas le relire. Mettez-le en ligne, puis collez son lien.`, 'warn', { key: 'docx', duration: 9000, action: { label: 'Coller le lien', fn: openDocxModal } });
}

async function loadGoogleDoc(id, name) {
  setDocxError('');
  setDocxBusy(true);
  const busy = toast('Lecture de votre Google Doc…', '', { key: 'docx', duration: 150000 });
  const from = state.group ? partage.seen(_proj, gdocKey(id)) : undefined;
  try {
    const { res, file, sig } = await readGoogleDoc(id, name);
    if (!currentUser || !_loaded) return false;
    await routeDocument(res, file, null, { key: gdocKey(id), gdoc: id, sig, from });
    return true;
  } catch (e) {
    console.error('Google Docs :', e);
    showDocxFailure(DOC_ERRORS[e && e.code] || 'Lecture impossible de ce document Google Docs.', true);
    return false;
  } finally {
    setDocxBusy(false);
    busy.remove();
  }
}

async function loadLinkedFile(url, name, key) {
  setDocxError('');
  setDocxBusy(true);
  const busy = toast(`Lecture de ${trunc(name || 'votre document', 36)}…`, '', { key: 'docx', duration: 300000 });
  const from = state.group ? partage.seen(_proj, key) : undefined;
  try {
    const { res, file, sig } = await readLinkedFile(url, name, null, busy);
    if (!currentUser || !_loaded) return false;
    await routeDocument(res, file, null, { key, url, sig, from });
    return true;
  } catch (e) {
    console.error('Lien :', e);
    showDocxFailure(DOC_ERRORS[e && e.code] || 'Lecture impossible de ce document.', true);
    return false;
  } finally {
    setDocxBusy(false);
    busy.remove();
  }
}

/**
 * Relit les documents liés par un lien. Tant que la personne n'a rien demandé, on commence par une vérification légère
 * (texte seul pour Google Docs, taille du fichier sinon) : si rien n'a changé depuis la dernière synchro, on s'arrête là.
 * Renvoie le bilan, ou null si rien n'a été tenté.
 */
async function syncRemoteDocs({ manual, only, sigs, quiet, day, most }) {
  const docs = linkEntries().filter(([k]) => !only || k === only);
  if (!docs.length || _gsyncing || !_loaded || !currentUser) return null;
  if (!manual && (isBusy() || navigator.onLine === false)) return null;
  _gsyncing = true;
  const here = stillHere();
  const out = { applied: 0, upToDate: 0, failed: 0, review: null, error: '', bytes: 0, read: false };
  let busy = null;
  let tried = 0;
  try {
    for (const [key, f] of docs) {
      const now = Date.now();
      const from = state.group ? partage.seen(_proj, key) : undefined;
      const given = (sigs && sigs[key]) || null;
      const was = f.sig || '';
      // Un Google Doc est suivi en direct (liveTick) : c'est ce suivi qui décide quand le relire en entier
      if (!manual && f.gdoc && !given) continue;
      if (!manual && !given && now - (_linkChecked.get(key) || 0) < LINK_EVERY) continue;
      if (!manual && state.group && Groupe.justRead(f, state.group.me, now)) continue;
      _linkChecked.set(key, now);
      tried++;
      try {
        // Relu à la demande, un document l'est toujours en entier : ni la taille d'un fichier ni le texte d'un Google Doc ne disent
        // tout (l'interligne, les marges, une image posée changent ses pages sans changer un mot)
        let sig = given;
        if (!sig && f.gdoc) {
          const text = await gdocText(f.gdoc);
          if (!here()) return null;
          sig = textSignature(text);
          liveSeen(key, text, sig);        // le suivi en direct profite de cette lecture
        } else if (!sig) sig = await linkSignature(f.url);
        if (!here()) return null;
        const light = !manual;
        if (light && sig && !_forceReview.has(key) && f.pv === 2 && f.sig && sig === f.sig) { out.upToDate++; _linkFail.delete(key); continue; }
        if (!manual && sig && _autoSkip.get(key) === sig) continue;                // synchro annulée par l'utilisateur
        if (manual && !busy) busy = toast(`Lecture de ${trunc(f.name, 30)}…`, '', { key: 'docx', duration: 300000 });
        const { res, file, sig: read, bytes } = f.gdoc ? await readGoogleDoc(f.gdoc, f.name, sig) : await readLinkedFile(f.url, f.name, sig, busy);
        if (!here()) return null;
        out.bytes += bytes || file.size || 0;
        _linkFail.delete(key);
        if (!f.gdoc && !sig && read && f.pv === 2 && read === f.sig && !_forceReview.has(key)) { out.upToDate++; continue; }
        // Le même texte, relu sans son PDF (Google ne l'a pas donné) : les pages lues sur un PDF valent mieux qu'une estimation
        if (f.gdoc && f.src === 'pdf' && res.pageSource !== 'pdf' && f.pv === 2 && f.sig && (read || sig) === f.sig && !_forceReview.has(key)) { out.upToDate++; continue; }
        const m = buildDocxModel(res, file, null, { key, gdoc: f.gdoc || null, url: f.url || null, sig: read || sig, from, auto: !manual, ...(given ? { quiet, day, most } : {}) });
        if (!m.clean) out.review = m;
        else {
          const r = await applyDocx(m, true);
          if (!here()) return null;
          if (r === 'same') { out.upToDate++; if ((read || sig) !== was) out.read = true; }        // read : le texte a bougé, pas les pages (ou elles étaient déjà notées)
          else if (r) out.applied++;
          else if (state.group) { out.failed++; out.error = 'group-save'; }
        }
      } catch (e) {
        if (!here()) return null;
        console.warn('Synchro du document lié', f.name, e);
        out.failed++;
        out.error = (e && e.code) || (f.gdoc ? 'gdoc-busy' : 'link-busy');
        _linkFail.set(key, out.error);
      }
    }
  } finally {
    _gsyncing = false;
    if (busy) busy.remove();
  }
  return tried ? out : null;
}

/* ============================================================
   SUIVI EN DIRECT — un Google Doc suivi pendant qu'on y écrit
   Le texte du document (export « texte » de Google, moins d'une
   seconde) est relu toutes les dix secondes tant qu'il bouge : le
   Journal montre les mots écrits, retravaillés et coupés depuis le
   début de la séance, le temps d'écriture, et l'objectif du jour
   qui se remplit. Quand on pose le stylo (quarante-cinq secondes
   sans changement), le document est relu en entier : pages exactes,
   chapitre par chapitre, portées au journal. Le rythme et les
   décisions sont dans live.js ; ici, les requêtes et l'affichage.
   Rien d'autre que le navigateur ne lit le document : ni serveur
   du Journal, ni compte Google.
============================================================ */
const LIVE_TICK = 5000;
const _live = new Map();        // clé du document → guet (live.js)
const _liveWait = new Map();    // document pas encore lu (lien privé, hors ligne) : { at: prochain essai, n: échecs }
let _liveBusy = false;
let _liveShown = '';            // ce que montre le bandeau, pour ne redessiner que ce qui change
let _livePendingShown = 0;      // pages en attente comptées dans l'anneau du jour
let _liveArmedUntil = 0;        // « j'ouvre mon document » : le bandeau dit qu'il écoute
let _liveArmedKey = '';
let _liveWorker = null;         // métronome quand l'onglet est en arrière-plan
let _liveCapMinute = 0;
const APP_TITLE = document.title;
let _liveTitle = '';            // ce que le suivi en direct écrit dans le titre de l'onglet
let _chronoTitle = '';          // et le chrono du défi : le premier passe avant, il en dit plus
let _paperTitle = '';           // et ce qui s'imprime : le PDF prend le titre de l'onglet pour nom
function renderTitle() {
  const t = _paperTitle || _liveTitle || (_chronoTitle ? `${_chronoTitle} · Le Journal de Bord` : APP_TITLE);
  if (document.title !== t) document.title = t;
}
/** Le temps d'une impression, l'onglet porte le nom du document : c'est celui que le navigateur propose pour le PDF. */
function titleForPaper(name) {
  const back = () => { window.removeEventListener('afterprint', back); _paperTitle = ''; renderTitle(); };
  _paperTitle = name;
  renderTitle();
  window.addEventListener('afterprint', back);
}
const NFI = new Intl.NumberFormat('fr-FR');

function liveReset() {
  _live.clear();
  _liveWait.clear();
  _linkFail.clear();
  _liveShown = '';
  _livePendingShown = 0;
  _liveArmedUntil = 0;
  _liveTitle = '';
  _chronoTitle = '';
  renderTitle();
  liveMetronome(false);
  const box = document.getElementById('tdLive');
  if (box) { box.innerHTML = ''; box.classList.add('hidden'); }
}

const liveDocs = () => (writerOn() ? [] : Object.entries(state.docFiles).filter(([, f]) => f.gdoc));

/* Le dernier changement vu de chaque document (signature du texte, heure et nombre de mots, jamais le texte) reste sur l'appareil :
   si le Journal est refermé avant la relecture complète, on saura quand même de quel jour datent ces pages. */
const liveSeenKey = () => `jdb_live_${scope()}`;
function liveSeenAll() {
  try {
    const v = JSON.parse(localStorage.getItem(liveSeenKey()) || '{}');
    return isObj(v) ? v : {};
  } catch { return {}; }
}
function liveSeenGet(key) {
  const v = liveSeenAll()[key];
  return v && typeof v.sig === 'string' && Number.isFinite(v.at) ? v : null;
}
function liveSeenSet(key, w) {
  try {
    const all = liveSeenAll();
    all[key] = seenOf(w);
    for (const k of Object.keys(all)) if (!state.docFiles[k]) delete all[k];
    localStorage.setItem(liveSeenKey(), JSON.stringify(all));
  } catch { /* stockage indisponible : on fera sans */ }
}

/** Pages écrites que le journal ne connaît pas encore (séance en cours, entre deux relectures complètes). */
function livePending() {
  if (state.group) return 0;                 // on ne sait pas qui écrit : la journée du groupe attend la relecture
  let p = 0;
  const at = Date.now();
  for (const [key, w] of _live) if (state.docFiles[key] && isLive(w, at)) p += pendingPages(w);
  return Math.max(0, Math.round(p * 100) / 100);
}

/** Le guet à montrer : la séance en cours, sinon le document qu'on attend, sinon la séance finie aujourd'hui. */
function liveFront(at) {
  let best = null;
  for (const [key, w] of _live) {
    const f = state.docFiles[key];
    if (!f || !f.gdoc) continue;
    let mode = '';
    let rank = 0;
    if (isLive(w, at)) { mode = 'live'; rank = 3e15 + w.session.lastChangeAt; }
    else if (_liveArmedUntil > at && (!_liveArmedKey || _liveArmedKey === key)) { mode = 'armed'; rank = 2e15; }
    else if (w.ended && dayKey(new Date(w.ended.endedAt)) === todayKey() && w.ended.written + w.ended.reworked + w.ended.cut > 0) { mode = 'ended'; rank = 1e15 + w.ended.endedAt; }
    if (mode && (!best || rank > best.rank)) best = { key, w, f, mode, rank };
  }
  return best;
}

/**
 * Porte au journal les moments d'écriture de la séance (ajoutés deux fois, ils ne comptent qu'une).
 * Renvoie true si quelque chose a changé (à enregistrer).
 */
function liveCommitTime(w, stats) {
  if (state.group) return false;             // ce temps n'est peut-être pas le mien
  const st = stats || sessionStats(w, Date.now());
  if (!st || !st.spans.length) return false;
  let changed = false;
  for (const [a, b] of st.spans) if (creditTime(a, b)) changed = true;
  if (changed) scheduleJournalRender();
  return changed;
}

/** Suites d'une lecture du texte : séance qui se termine, temps d'écriture à mettre à l'abri. */
function liveNote(key, w, r) {
  let save = false;
  if (r.closed) { save = liveCommitTime(w, r.closed); w.saved = 0; }
  if (r.changed) {
    if (w.session) liveSeenSet(key, w);        // (trouvé après une nuit : on ne sait pas de quand cela date, la veille reste ce qu'on a vu)
    // Toutes les cinq minutes d'écriture, le temps passé est enregistré (une fermeture brutale n'en perd pas plus)
    const st = sessionStats(w, Date.now());
    if (st && st.seconds - (w.saved || 0) >= 300) { w.saved = st.seconds; save = liveCommitTime(w, st) || save; }
  }
  if (save) saveDebounced();
}

/** « +312 mots », « 45 retravaillés », « 12 coupés » */
function liveWords(st) {
  const n = v => NFI.format(v);
  const bits = [];
  if (st.written > 0) bits.push(`+${n(st.written)}\u00A0mot${st.written > 1 ? 's' : ''}`);
  if (st.reworked > 0) bits.push(`${n(st.reworked)} ${st.written > 0 ? '' : `mot${st.reworked > 1 ? 's' : ''} `}retravaillé${st.reworked > 1 ? 's' : ''}`);
  if (st.cut > 0) bits.push(`${n(st.cut)} ${st.written > 0 || st.reworked > 0 ? '' : `mot${st.cut > 1 ? 's' : ''} `}coupé${st.cut > 1 ? 's' : ''}`);
  return bits;
}

/**
 * Les phrases des parties suivies d'un document, telles que cet appareil les a lues à la dernière relecture complète
 * (null quand c'est un autre appareil qui l'a faite) : le guet s'en sert pour ne pas compter la bibliographie.
 */
function liveScope(key) {
  const f = state.docFiles[key];
  const base = _prints.get(key);
  return f && f.fp && base && base.id === f.fp ? { id: base.id, h: base.h, words: base.words } : null;
}

/** Une relecture complète vient d'être portée au journal : le guet repart de ce texte, avec les chiffres du journal. */
function liveSynced(key, sig, exact) {
  const w = _live.get(key);
  if (!w || !sig) return;
  markSynced(w, sig, Date.now(), exact);
  setTracked(w, liveScope(key));
}

/** Une lecture du texte faite ailleurs (synchro à la main) profite au suivi. */
function liveSeen(key, text, sig) {
  const f = state.docFiles[key];
  if (!f || !f.gdoc) return;
  const at = Date.now();
  const w = _live.get(key);
  if (!w) _live.set(key, createWatch({ at, text, sig, syncedSig: f.pv === 2 ? f.sig : null, wpp: f.wpp, seen: liveSeenGet(key), tracked: liveScope(key) }));
  else liveNote(key, w, liveFeed(w, { at, text, sig }));
}

/** Après une synchro à la main : le compte connaît le texte que le guet a sous les yeux. */
function liveAfterManual() {
  const at = Date.now();
  for (const [key, w] of _live) {
    const f = state.docFiles[key];
    if (f && f.pv === 2) { accountSynced(w, f.sig, at); setTracked(w, liveScope(key)); }
  }
  liveRefresh();
}

/** Redessine ce que le suivi en direct change : le bandeau, et les chiffres du jour si des pages sont en attente. */
function liveRefresh() {
  if (_lastForecast && state.chapters.length && livePending() !== _livePendingShown) renderTodayFigures(_lastForecast);
  else renderLive();
}

/** Un document lié ne se lit plus (ou se lit de nouveau) : l'état sous le bouton le dit. */
function liveFail(key, code) {
  if (code) _linkFail.set(key, code);
  else if (!_linkFail.delete(key)) return;
  if (linkFailState()) renderSyncCaption();
}

/**
 * Un tour du suivi : relit le texte des documents dont c'est le moment, et le document entier quand il le faut.
 * force : au retour sur le Journal, on relit sans attendre.
 */
async function liveTick(force = false) {
  if (_liveBusy || !_loaded || !currentUser) return;
  for (const k of [..._live.keys()]) if (!state.docFiles[k] || !state.docFiles[k].gdoc) { _live.delete(k); _liveWait.delete(k); }
  const docs = liveDocs();
  if (!docs.length) { if (_liveShown || _liveTitle) renderLive(); return; }
  if (navigator.onLine === false) { renderLive(); return; }
  _liveBusy = true;
  const mine = stillHere();
  const saver = !!(navigator.connection && navigator.connection.saveData);
  try {
    for (const [key, f] of docs) {
      const visible = document.visibilityState === 'visible';
      const now = Date.now();
      let w = _live.get(key);
      if (w) {
        const soon = force && now - w.lastPollAt >= 4000;
        if (!soon && !isDue(w, { at: now, visible, saver })) continue;
      } else if (!force && now < ((_liveWait.get(key) || {}).at || 0)) continue;
      let text;
      try { text = await gdocText(f.gdoc); }
      catch (e) {
        if (!mine()) return;
        let n;
        if (w) { liveFailed(w, Date.now()); n = w.fails - 1; }
        else {
          n = ((_liveWait.get(key) || {}).n || 0) + 1;
          _liveWait.set(key, { n: Math.min(8, n), at: Date.now() + Math.min(LIVE.BACKOFF_MAX, LIVE.FAST * 2 ** Math.min(8, n)) });
        }
        // Une lecture ratée ne dit rien (réseau qui hoquette) : on ne s'en inquiète qu'à la deuxième de suite
        if (n >= 2) liveFail(key, (e && e.code) || 'gdoc-busy');
        continue;
      }
      if (!mine()) return;
      const cur = state.docFiles[key];
      if (!cur || !cur.gdoc) continue;
      const at = Date.now();
      const sig = textSignature(text);
      _liveWait.delete(key);
      if (!w) {
        w = createWatch({ at, text, sig, syncedSig: cur.pv === 2 ? cur.sig : null, wpp: cur.wpp, seen: liveSeenGet(key), tracked: liveScope(key) });
        w.cost = at - now;
        _live.set(key, w);
        if (_liveArmedUntil > at && (!_liveArmedKey || _liveArmedKey === key)) liveArm(w, at, _liveArmedUntil - at);
      } else liveNote(key, w, liveFeed(w, { at, text, sig, ms: at - now }));
      if (cur.wpp > 0) w.wpp = cur.wpp;
      if (cur.pv === 2) accountSynced(w, cur.sig, at);
      setTracked(w, liveScope(key));
      liveFail(key, '');
      if (w.sig === w.syncedSig) _syncState.at = at;       // vérifié à l'instant : « à jour à 9 h 35 »
      // Le document entier, quand il le faut : pages exactes, chapitre par chapitre, portées au journal
      const waiting = !!_pendingReview && _pendingReview.key === key && _pendingReview.sig === sig;   // l'aperçu qui attend est celui de ce texte
      // À plusieurs, une seule relecture suffit : chaque personne attend son tour, et laisse celle qui vient de lire continuer
      const turn = state.group && w.session ? Groupe.turnOf(state.group) * 15000 : 0;
      if (state.group && Groupe.justRead(cur, state.group.me, at)) continue;
      if (!needsSync(w, at - turn, { visible }) || waiting || isBusy() || _gsyncing || _syncing || _autoSkip.get(key) === sig) continue;
      markTried(w, at);
      liveCommitTime(w);
      const g = await syncRemoteDocs({
        manual: false, only: key, sigs: { [key]: sig },
        quiet: !!w.session,                                 // pendant une séance, le bandeau raconte déjà tout
        day: pendingDate(w) ? dayKey(new Date(pendingDate(w))) : null,
        most: w.most,
      });
      if (!mine()) return;
      const after = state.docFiles[key];
      if (after && after.pv === 2 && after.sig === sig) { markSynced(w, sig, Date.now()); setTracked(w, liveScope(key)); }
      if (g) {
        noteSyncCost(w, { ms: Date.now() - at, bytes: g.bytes });
        syncOutcome(null, g, false);
      }
    }
  } finally {
    _liveBusy = false;
    if (mine()) {
      liveRefresh();
      const minute = Math.floor(_syncState.at / 60000);
      if (minute !== _liveCapMinute) { _liveCapMinute = minute; renderSyncCaption(); }
    }
  }
}

/** On revient sur le Journal : on relit tout de suite, et le guet reprend son rythme d'une lecture par minute. */
function liveWake() {
  const at = Date.now();
  for (const w of _live.values()) liveTouch(w, at);
  liveTick(true);
}

/** On quitte le Journal (souvent pour aller écrire) : le temps d'écriture déjà mesuré est enregistré. */
function liveAway() {
  if (!_loaded || !currentUser) return;
  let save = false;
  for (const w of _live.values()) save = liveCommitTime(w) || save;
  if (save) saveNow();
  renderLive();
}

/** « Ouvrir mon document » : il s'ouvre dans un autre onglet, et le Journal se met à l'écoute. */
function liveStart(key) {
  const at = Date.now();
  _liveArmedUntil = at + LIVE.ARMED;
  _liveArmedKey = key && state.docFiles[key] ? key : '';
  for (const [k, w] of _live) if (!_liveArmedKey || k === _liveArmedKey) liveArm(w, at);
  renderLive();
  setTimeout(() => liveTick(true), 2000);
}

const fmtClock = ms => { const d = new Date(ms); return `${d.getHours()}\u00A0h\u00A0${String(d.getMinutes()).padStart(2, '0')}`; };

/** Le bandeau « En direct » de la carte Aujourd'hui, le lien vers le document, et le titre de l'onglet. */
function renderLive() {
  const box = document.getElementById('tdLive');
  const link = document.getElementById('tdWrite');
  const docs = _loaded && currentUser ? liveDocs() : [];
  // Le geste pour s'y mettre : ouvrir le document
  const mine = mainDoc();
  link.classList.toggle('hidden', !mine);
  if (mine) {
    link.href = mine.url;
    link.dataset.key = mine.key;
    link.title = (state.docFiles[mine.key] || {}).gdoc ? 'Ouvre votre Google Doc dans un nouvel onglet. Le Journal suit ce que vous écrivez, en direct.' : 'S\'ouvre dans un nouvel onglet';
    const label = state.group ? 'Ouvrir notre document' : 'Ouvrir mon document';
    const span = link.querySelector('span');
    if (span.textContent !== label) span.textContent = label;
  }
  if (!box) return;
  const at = Date.now();
  for (const [key, w] of _live) {
    const closed = closeIfOver(w, at);          // séance finie sans nouvelle lecture (onglet resté en arrière-plan)
    if (closed) liveNote(key, w, { closed, changed: false });
  }
  const front = docs.length ? liveFront(at) : null;
  const name = front ? esc(trunc(front.f.name, 26)) : '';
  // Un nouveau titre, une partie déplacée : la relecture complète attend qu'on valide le plan
  const ask = front && _pendingReview && _pendingReview.key === front.key
    ? `
      <p class="live-ask"><span>${esc(typo('Du nouveau dans le plan de votre document : un coup d\'œil, et ces pages entrent au journal.'))}</span>
      <button type="button" class="lk-btn" onclick="captionAction()">Vérifier</button></p>` : '';
  let html = '';
  let title = '';
  if (front && front.mode === 'live') {
    const st = sessionStats(front.w, at);
    const bits = liveWords(st);
    const mins = Math.round(st.seconds / 60);
    const since = `depuis ${fmtClock(st.startedAt)}`;
    // Le chiffre en avant : les mots écrits ; à défaut ce qu'on a retravaillé ou coupé ; à défaut des retouches
    const lead = bits.length ? bits[0] : '';
    const num = lead ? lead.replace(/^(\+?[\d\s\u00A0\u202F]+)/, '<b>$1</b>') : 'Retouches';
    const more = bits.slice(1);
    if (state.group) more.push('on écrit dans votre document');
    else if (mins >= 1) more.push(`${fmtDuration(mins)} d'écriture`);
    // Ce qu'il reste pour l'objectif du jour, en mots : c'est l'unité dans laquelle on écrit
    const goal = state.group ? 0 : dayGoal();
    const done = writtenOn(state, todayKey()) + livePending();
    const toGo = wordsToGoal(goal, done, front.w.wpp);
    // (objectif atteint : la carte le dit déjà juste au-dessus, on ne le répète pas)
    const aim = toGo ? `<p class="live-goal">${esc(typo(`Encore ${fmtInt(toGo)} mots environ pour l'objectif du jour.`))}</p>` : '';
    html = `<p class="live-head"><span class="live-dot on" aria-hidden="true"></span><b>En direct</b><span class="live-doc">${name}</span></p>
      <p class="live-num">${num} <span>${since}</span></p>${more.length ? `
      <p class="live-more">${esc(more.join(' · '))}</p>` : ''}
      ${aim}${ask}`;
    title = `${ask ? 'Plan à vérifier · ' : goal > 0 && done >= goal ? '✓ Objectif du jour · ' : ''}${st.written > 0 ? bits[0].replace(/\u00A0/g, ' ') : 'En direct'} · Le Journal de Bord`;
  } else if (front && front.mode === 'armed') {
    html = `<p class="live-head"><span class="live-dot wait" aria-hidden="true"></span><b>À l'écoute</b><span class="live-doc">${name}</span></p>
      <p class="live-more">${esc(typo('Écrivez dans votre document : vos mots s\'affichent ici au fil de l\'eau.'))}</p>`;
  } else if (front) {
    const st = front.w.ended;
    html = `<p class="live-head"><span class="live-dot" aria-hidden="true"></span><b>Séance terminée</b><span class="live-doc">${name}</span></p>
      <p class="live-more">${esc(typo(state.group ? `${liveWords(st).join(', ')} de ${fmtClock(st.startedAt)} à ${fmtClock(st.endedAt)}.` : `${liveWords(st).join(', ')} en ${fmtDuration(Math.max(1, Math.round(st.seconds / 60)))}.`))}</p>${ask}`;
  }
  if (html !== _liveShown) {
    _liveShown = html;
    box.innerHTML = html;
    box.classList.toggle('hidden', !html);
    box.classList.toggle('is-live', !!front && front.mode === 'live');
  }
  _liveTitle = title;
  renderTitle();
  liveMetronome(!!front && front.mode !== 'ended' && document.visibilityState !== 'visible');
}

/* Un onglet en arrière-plan voit ses minuteries ralenties par le navigateur (jusqu'à une par minute). Pendant une
   séance, un petit métronome à part garde le rythme : c'est justement là, pendant qu'on écrit dans l'autre onglet,
   que le suivi doit tourner. */
function liveMetronome(on) {
  if (on === !!_liveWorker) return;
  if (!on) { _liveWorker.terminate(); _liveWorker = null; return; }
  try {
    const src = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${LIVE_TICK});`], { type: 'text/javascript' }));
    _liveWorker = new window.Worker(src);
    _liveWorker.onmessage = () => liveTick();
    setTimeout(() => URL.revokeObjectURL(src), 30000);
  } catch { _liveWorker = null; }
}

/** Relit tout ce qui peut l'être (fichiers liés à l'appareil, Google Docs), puis dit ce qu'il en est. */
async function syncAll({ manual, only }) {
  if (!_loaded || !currentUser) return;
  if (writerOn() && !manual) return;      // le suivi vient de l'éditeur : les documents liés ne sont plus relus d'office
  const here = stillHere();
  // On revient de son document, qui se relit déjà tout seul, et l'on touche le bouton : on attend cette lecture, plutôt que de ne rien répondre
  if (manual && (_syncing || _gsyncing)) {
    const last = () => JSON.stringify(state.syncLog[state.syncLog.length - 1] || 0);
    const was = last();
    const busy = toast('Lecture de votre document…', '', { key: 'docx', duration: 20000 });
    for (let i = 0; i < 80 && (_syncing || _gsyncing); i++) await new Promise(ok => setTimeout(ok, 250));
    busy.remove();
    if (!here()) return;
    if (last() !== was) {        // ses pages viennent d'être comptées
      if (!document.querySelector('#toastBox .toast')) toast('À jour : les pages de votre document viennent d\'être comptées.', 'success', { key: 'docx' });
      return;
    }
  }
  const a = _linked.length ? await syncLinked({ manual, only }) : null;
  const g = here() ? await syncRemoteDocs({ manual, only }) : null;
  if (!here()) return;
  if (manual) liveAfterManual();
  syncOutcome(a, g, manual);
}

/** Ce que l'on a retiré du plan et que ces documents (keys : tous ceux que l'on suit) contiennent encore : ces pages manquent au total, on dit pourquoi. '' s'il n'y a rien, ou si cet appareil ne les a pas lus. */
function leftOut(keys = [..._linked.map(l => l.key), ...linkEntries().map(([k]) => k)]) {
  const titles = new Map();
  for (const key of new Set(keys)) {
    const out = new Set(state.docIgnore.filter(k => k.startsWith(`*${key}|`)).map(k => k.slice(k.lastIndexOf('|') + 1)));
    for (const [t] of (_prints.get(key) || {}).names || []) if (out.has(normalizeTitle(t))) titles.set(normalizeTitle(t), t);
  }
  const all = [...titles.values()];
  return !all.length ? '' : all.length > 2 ? `${all.length} parties retirées de votre plan n'y comptent pas.`
    : `${all.map(t => `« ${trunc(t, 34)} »`).join(' et ')}, retirée${all.length > 1 ? 's' : ''} de votre plan, ne compte${all.length > 1 ? 'nt' : ''} pas.`;
}

/** Ce qu'un tour de synchro a donné : aperçu à ouvrir ou à signaler, message, état affiché sous le bouton. */
function syncOutcome(a, g, manual) {
  const review = (g && g.review) || (a && a.review) || null;
  if (review && manual) openDocxPreview(review);
  else if (review) _pendingReview = review;
  const applied = (a ? a.applied : 0) + (g ? g.applied : 0);
  if (manual && !review && !applied) {
    if (g && g.failed) toast(DOC_ERRORS[g.error] || 'Lecture impossible du document lié.', 'warn', { key: 'docx', duration: 10000 });
    else if (a && a.refused && !a.upToDate) toast('Autorisez la lecture du fichier : vos pages se mettront à jour.', 'warn');
    else if (a || g) {
      const side = tellAside();
      const out = side ? '' : leftOut();
      toast(side ? `Relu. ${side}` : `${g && g.read ? 'Relu à l\'instant : pas de page de plus à compter.' : 'Déjà à jour : votre document n\'a pas changé.'}${out && ` ${out}`}`, 'success', { key: 'docx', ...(out ? { duration: 8000 } : {}) });
    }
  }
  // Ce que ce tour a donné, pour l'état affiché sous le bouton (un tour qui n'a rien tenté ne dit rien)
  if (a || g) {
    const checked = (a ? a.applied + a.upToDate : 0) + (g ? g.applied + g.upToDate : 0);
    const before = `${_syncState.refused}|${_syncState.failed}`;
    if (a) _syncState.refused = a.refused;
    if (g) linkFailState();
    if (checked) _syncState.at = Date.now();
    if (manual || applied || review || before !== `${_syncState.refused}|${_syncState.failed}`) renderPrimary();
    else renderSyncCaption();
  } else if (manual) renderPrimary();
}

/** Ce qu'une relecture a trouvé à l'ouverture, tant que rien d'autre n'a suivi : écrit aujourd'hui, ou avant ? */
function foundAtOpening() {
  const today = todayKey();
  const out = [];
  for (let i = state.syncLog.length - 1; i >= 0; i--) {
    const e = state.syncLog[i];
    if (!e.o || e.t.slice(0, 10) !== today) break;
    if (e.d === today && e.a >= 0.2) out.push(e);
  }
  return out;
}
function renderFound() {
  renderTwice();
  const list = foundAtOpening();
  const n = list.reduce((s, e) => s + e.a, 0);
  document.getElementById('tdFound').classList.toggle('hidden', !list.length);
  if (list.length) setText('tdFoundTxt', typo(`${fmt1(n)} ${pageWord(n)} de plus depuis votre dernier passage, comptée${n >= 1.95 ? 's' : ''} aujourd'hui.`));
}
function wasYesterday() {
  const list = foundAtOpening();
  if (!list.length) return;
  const snap = snapshotState();
  const day = addDays(todayKey(), -1);
  for (const e of list) moveSync(state, e, day);
  trackFrom(day);
  saveNow();
  render();
  const n = writtenOn(state, day);
  toast(`Hier : ${fmt1(n)}\u00A0${pageWord(n)}.`, 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'Pages remises à aujourd\'hui') } });
}

/** État de la synchro, sous le bouton : document, heure de la dernière vérification, ou ce qui bloque. */
function renderSyncCaption() {
  const cap = document.getElementById('tdCap');
  if (!cap || !hasAutoDocs()) return;
  const put = (text, title, alert = false) => { cap.textContent = typo(text); cap.title = title; cap.classList.toggle('alert', alert); };
  if (_pendingReview && !_pendingReview.known) { put(`${trunc(_pendingReview.name, 24)} est lu : voir le plan`, 'Voir ce que ce document apporte à votre plan', true); return; }
  if (_pendingReview) { put(`Du nouveau dans ${trunc(_pendingReview.name, 24)} : vérifier`, 'Ce document a beaucoup changé : voir ce que devient votre plan', true); return; }
  const names = _linked.map(l => l.name).concat(linkEntries().filter(([k]) => !_linked.some(l => l.key === k)).map(([, f]) => f.name));
  const what = names.length === 1 ? trunc(names[0], 26) : `${names.length} documents liés`;
  if (_syncState.refused) put(`${what} · lecture à autoriser`, 'Touchez « Mettre à jour mes pages » : votre navigateur vous demandera d\'autoriser la lecture du fichier', true);
  else if (_syncState.failed) put(`${what} · lien illisible pour l'instant`, DOC_ERRORS[_syncState.error] || 'Le document lié n\'a pas pu être lu.', true);
  else put(`${what}${_syncState.at ? ` · à jour à ${fmtClock(_syncState.at)}` : ''}`, 'Vérifié tout seul tant que cette page est ouverte. Touchez pour gérer vos documents, ou en changer.');
}

/**
 * Relit les fichiers liés. manual = clic de l'utilisateur (peut demander l'autorisation,
 * ouvre l'aperçu si besoin) ; sinon passage silencieux au retour sur l'onglet.
 */
async function syncLinked({ manual, only }) {
  if (!_linked.length || _syncing || !_loaded || !currentUser) return null;
  if (!manual) {
    if (Date.now() - _lastAutoSync < 15000 || isBusy()) return null;
    _lastAutoSync = Date.now();
  }
  _syncing = true;
  const here = stillHere();
  const out = { applied: 0, upToDate: 0, refused: 0, review: null };
  let retry = false;
  try {
    // 1. Autorisations d'abord, tant que le clic de l'utilisateur est « frais »
    const ready = [];
    for (const lf of _linked.filter(l => !only || l.key === only)) {
      let perm = 'denied';
      try {
        perm = await lf.handle.queryPermission({ mode: 'read' });
        if (perm !== 'granted' && manual) perm = await lf.handle.requestPermission({ mode: 'read' });
      } catch (e) { console.warn('Autorisation :', e); }
      if (perm === 'granted') ready.push(lf);
      else out.refused++;
    }
    // 2. Lecture des fichiers modifiés
    for (const lf of ready) {
      let file;
      try { file = await lf.handle.getFile(); }
      catch (e) {
        if (!here()) return null;
        if (e && e.name === 'NotFoundError') {
          unlinkFile(lf.key, true);
          toast(`${trunc(lf.name, 30)} est introuvable (déplacé ou renommé ?). Choisissez-le à nouveau.`, 'warn', { duration: 7000 });
        }
        continue;
      }
      if (!here()) return null;
      const known = state.docFiles[lf.key];
      if (known && known.pv === 2 && known.mtime === file.lastModified && known.size === file.size) { out.upToDate++; continue; }
      if (!manual) {
        if (known && known.mtime && file.lastModified < known.mtime) continue; // copie plus ancienne que la dernière synchro
        if (_autoSkip.get(lf.key) === file.lastModified) continue;             // synchro annulée par l'utilisateur
      }
      let m;
      try { m = buildDocxModel(await readDocument(file, { planTitles: planTitles() }), file, lf.handle, { key: lf.key }); }
      catch (e) {
        console.warn('Synchro', lf.name, e);
        if (manual) toast(`Lecture impossible de ${trunc(lf.name, 30)}`, 'warn');
        // Fichier tout juste modifié et illisible : il était sans doute en cours d'écriture (un PDF qui se compile…)
        else if (Date.now() - file.lastModified < 20000) retry = true;
        continue;
      }
      if (!here()) return null;
      if (!m.clean) out.review = m;
      else {
        const r = applyDocx(m, true);
        if (r === 'same') out.upToDate++;
        else if (r) out.applied++;
      }
    }
  } finally {
    _syncing = false;
    if (retry) setTimeout(() => { _lastAutoSync = 0; syncAll({ manual: false }); }, 3000);
  }
  return out;
}

/* ---------- Déposer le fichier n'importe où dans la page ---------- */

function initGlobalDrop() {
  const overlay = document.getElementById('dropOverlay');
  if (!overlay) return;
  let depth = 0;
  const hasFiles = e => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files');
  const active = () => _loaded && _view !== 'write' && !document.getElementById('appScreen').classList.contains('hidden');
  window.addEventListener('dragenter', e => {
    if (!hasFiles(e) || !active()) return;
    depth++;
    overlay.classList.add('show');
  });
  window.addEventListener('dragover', e => { if (hasFiles(e) && active()) e.preventDefault(); });
  window.addEventListener('dragleave', e => {
    if (!hasFiles(e)) return;
    depth = Math.max(0, depth - 1);
    if (!depth) overlay.classList.remove('show');
  });
  window.addEventListener('drop', e => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth = 0;
    overlay.classList.remove('show');
    if (!active()) return;
    const files = [...(e.dataTransfer.files || [])];
    const file = files[0];
    if (!file) return;
    if (/\.json$/i.test(file.name)) { toast('Pour restaurer une sauvegarde : Menu, puis « Importer une sauvegarde ».', ''); return; }
    // À demander pendant l'évènement : la référence permettra de relire le fichier plus tard
    const dti = [...(e.dataTransfer.items || [])].filter(it => it.kind === 'file');
    const waits = files.map((f, i) => (canLink() && dti[i] && typeof dti[i].getAsFileSystemHandle === 'function'
      ? dti[i].getAsFileSystemHandle().catch(() => null) : Promise.resolve(null)));
    Promise.all(waits).then(hs => handleDocxFiles(files.map((f, i) => ({ file: f, handle: hs[i] && hs[i].kind === 'file' ? hs[i] : null }))));
  });
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') { turnDay(); syncAll({ manual: false }); liveWake(); if (currentUser && _loaded) promo.refreshLine(); }
  else liveAway();
});
window.addEventListener('focus', () => { syncAll({ manual: false }); liveWake(); });
window.addEventListener('pagehide', liveAway);
window.addEventListener('online', () => { liveTick(true); leftSoon(4000); });
// Le suivi en direct des Google Docs : un tour toutes les cinq secondes, qui ne relit que ce qui est dû (live.js)
setInterval(() => liveTick(), LIVE_TICK);
// Tant que le Journal est à l'écran, il revérifie les documents liés : un fichier enregistré dans Word est pris
// en compte ici en quelques secondes, sans changer de fenêtre. Un fichier lié à l'appareil ne coûte qu'un coup
// d'œil à sa date ; un fichier lié par un lien est revérifié toutes les trois minutes au plus (LINK_EVERY) ; un
// Google Doc a son propre suivi, en direct (liveTick).
const WATCH_EVERY = 20000;
setInterval(() => {
  if (document.visibilityState === 'visible' && _loaded && currentUser && hasAutoDocs()) syncAll({ manual: false });
}, WATCH_EVERY);

/* ============================================================
   EXPORT / IMPORT (JSON portability — independent of Firestore)
============================================================ */
async function exportData() {
  const data = { ...wholeAccount(), exportedAt: new Date().toISOString(), app: 'Le Journal de Bord ' + APP_VERSION };
  const team = projectStates().filter(x => x.s.group);
  let texts = 0;
  const put = (into, all) => {
    if (Object.keys(all.texts || {}).length) { into.texts = all.texts; texts += Object.keys(all.texts).length; }
    if (Object.keys(all.images || {}).length) into.images = all.images;
  };
  // Un écrit de groupe s'y range comme un projet à soi : son plan, ses pages, mes notes
  const solo = (id, s) => { (data.groups = data.groups || {})[id] = closeRaw(serializeState(normalizeState(s)), id).projects[id]; return data.groups[id]; };
  try {
    // Les textes écrits dans l'éditeur font partie de la sauvegarde, avec leurs images
    if (state.writer.store) put(data, await textsBackup());
    for (const { id, s } of team) { const one = await copyOf(s); put(solo(id, one), one); }
  } catch (e) {
    console.error('Sauvegarde des textes :', e);
    if (!confirm('Les textes de l\'éditeur n\'ont pas pu être lus sur cet appareil.\n\nExporter quand même la sauvegarde du plan et du journal, sans les textes ?')) return;
    texts = 0;
    delete data.texts;
    delete data.images;
    for (const { id, s } of team) solo(id, Groupe.soloOf(s));
  }
  downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `sauvegarde-journal-de-bord-${todayKey()}.json`);
  // Ce fichier ne s'ouvre qu'ici : qui veut lire ses textes ailleurs a besoin d'un Word
  toast(texts ? `Sauvegarde exportée, avec ${texts} texte${texts > 1 ? 's' : ''} de l'éditeur. Elle ne se lit qu'ici, avec « Importer une sauvegarde ».` : 'Sauvegarde exportée. Elle ne se lit qu\'ici, avec « Importer une sauvegarde ».', 'success',
    texts ? { duration: 12000, action: { label: `${state.group ? 'Nos' : 'Mes'} textes en Word`, fn: exportTexts } } : { duration: 8000 });
}

/** Une sauvegarde reprise dans un projet alors qu'un autre porte déjà ses identifiants (on l'a copiée) : les siens
    sont renouvelés, sinon les deux projets partageraient leurs textes, et supprimer l'un effacerait ceux de l'autre.
    more : elle ne remplace pas le projet ouvert, elle s'y ajoute ; ses identifiants à lui sont donc pris aussi. */
function freshIds(p, more = false) {
  const taken = new Set([..._others, ...(more ? [{ s: state }] : [])].flatMap(o => [...textsOf(o.s), ...o.s.chapters.flatMap(c => c.subsections.map(x => x.id))]));
  const map = new Map();
  const renew = id => {
    if (!taken.has(id)) return id;
    if (!map.has(id)) map.set(id, uid());
    return map.get(id);
  };
  const keys = o => (isObj(o) ? Object.fromEntries(Object.entries(o).map(([k, v]) => [renew(k), v])) : o);
  const part = c => (isObj(c) ? { ...c, id: renew(c.id), ...(Array.isArray(c.ex) ? { ex: c.ex.map(renew) } : {}), ...(Array.isArray(c.subsections) ? { subsections: c.subsections.map(part) } : {}) } : c);
  const out = { ...p, chapters: p.chapters.map(part) };
  if (isObj(p.writer)) {
    const moves = Array.isArray(p.writer.moves) ? p.writer.moves.map(m => (isObj(m) ? { ...m, id: renew(m.id), from: renew(m.from), ...(Array.isArray(m.but) ? { but: m.but.map(x => (isObj(x) ? { ...x, id: renew(x.id) } : x)) } : {}), ...(m.as ? { as: renew(m.as) } : {}), ...(m.to ? { to: renew(m.to) } : {}), ...(m.into ? { into: renew(m.into) } : {}) } : m)) : [];
    out.writer = { ...p.writer, own: keys(p.writer.own), off: keys(p.writer.off), twin: keys(p.writer.twin), gone: keys(p.writer.gone), moves };
  }
  if (isObj(p.journal)) out.journal = Object.fromEntries(Object.entries(p.journal).map(([d, l]) => [d, Array.isArray(l) ? l.map(e => (isObj(e) && e.s ? { ...e, s: renew(e.s) } : e)) : l]));
  if (isObj(p.docFiles)) out.docFiles = Object.fromEntries(Object.entries(p.docFiles).map(([k, f]) => [k, isObj(f) && f.scope ? { ...f, scope: renew(f.scope) } : f]));
  if (isObj(p.texts)) out.texts = keys(p.texts);
  return out;
}

/** Range un projet de plus dans le compte, avec ses textes s'il en a (texts, images). Renvoie son identifiant, ou '' si le compte est plein. Un texte n'a pas pu être gardé : rien n'est rangé, et c'est une erreur. */
async function storeCopy(p) {
  const one = freshIds(p, true);
  const at = storeProject(one);
  if (!at || !isObj(one.texts) || !Object.keys(one.texts).length) return at;
  try { await putTexts(one.texts, one.images); } catch (e) { eraseProject(at); throw e; }
  return at;
}
/** Les écrits de groupe d'une sauvegarde, l'un après l'autre. Vrai s'ils ont tous trouvé leur place. */
async function storeTeam(list) {
  let all = true;
  for (const g of list) if (!await storeCopy(g)) all = false;
  return all;
}
const FULL = 'Votre compte est plein. Supprimez un projet terminé (après l\'avoir exporté), puis importez de nouveau ce fichier.';
const NO_TEXTS = 'Le plan est restauré, mais pas les textes de l\'éditeur. Réessayez l\'import.';

function importData(input) {
  const file = input.files[0];
  if (!file) return;
  if (!requireReady()) { input.value = ''; return; }
  const reader = new FileReader();
  reader.onload = e => {
    try {
      const p = JSON.parse(e.target.result);
      if (!Array.isArray(p.chapters)) throw new Error('invalid');
      const several = projectIds(p).length > 1 || p.gone === true;
      let restored = p;
      // Les écrits de groupe de cette sauvegarde : ceux où l'on n'est plus reviennent comme des projets à soi
      const team = Object.entries(isObj(p.groups) ? p.groups : {}).filter(([id, g]) => !partage.has(id) && isObj(g) && Array.isArray(g.chapters)).map(([, g]) => g);
      delete p.groups;
      // Une sauvegarde qui n'a que des écrits de groupe : son plan vide ne remplace rien
      if (team.length && !p.chapters.length && !Object.keys(isObj(p.projects) ? p.projects : {}).length) {
        if (!confirm(`Ajouter à vos projets ${team.length > 1 ? `les ${team.length} écrits de groupe` : 'l\'écrit de groupe'} de ce fichier ? Vos projets actuels ne changent pas.`)) return;
        storeTeam(team).then(all => toast(all ? 'Sauvegarde importée : c\'est dans vos projets.' : FULL, all ? 'success' : 'warn', all ? {} : { duration: 9000 }),
          err => { console.error('Textes de la sauvegarde :', err); toast('Les textes de cette sauvegarde n\'ont pas pu être gardés. Réessayez l\'import.', 'warn', { duration: 9000 }); });
        return;
      }
      // Où garder les textes, c'est le choix d'aujourd'hui, pas celui du jour de la sauvegarde
      const { store, dev } = state.writer;
      const chosen = store ? { store, dev } : {};
      if (!confirm(several ? 'Remplacer tous vos projets par ceux de ce fichier ?' : state.group ? 'Ajouter le contenu de ce fichier à vos projets ? Le plan du groupe ne change pas.' : _others.length ? `Remplacer « ${projectList().find(x => x.on).name} » par le contenu de ce fichier ? Vos autres projets ne changent pas.`
        : 'Remplacer votre plan actuel par celui de ce fichier ?')) return;
      if (several) {
        // La sauvegarde d'un compte à plusieurs projets : elle les remet tous
        const { texts, images, exportedAt, app, ...whole } = p;      // eslint-disable-line no-unused-vars
        _account = { ...whole, writer: { ...(isObj(whole.writer) ? whole.writer : {}), ...chosen } };
        enterProject(lastOpen(whole));
        saveNow('all');
      } else if (state.group) {
        restored = freshIds(p);
        const at = storeProject({ ...restored, writer: { ...(isObj(restored.writer) ? restored.writer : {}), ...chosen } });
        if (!at) { toast(FULL, 'warn', { duration: 9000 }); return; }
        enterProject(at);
        rememberOpen();
      } else {
        // Sauvegarde d'une ancienne version : on garde ce qu'elle ne connaissait pas (journal, défis, réglages)
        restored = freshIds(p);
        const now = serializeState();
        adopt({
          // Un repère qui qualifie une valeur de la sauvegarde ne se reprend pas d'aujourd'hui : il se déduit d'elle
          ...Object.fromEntries(SINCE_64.filter(k => restored[k] === undefined
            && !(k === 'marginSet' && restored.marginDays !== undefined)
            && !(k === 'daysFrom' && restored.writingDays !== undefined)
            && !(k === 'sessionsOn' && !now.sessionsOn)
            && k !== 'dueFrom').map(k => [k, now[k]])),
          ...restored,
          activity: isObj(restored.activity) ? restored.activity : state.activity,
          journal: isObj(restored.journal) ? restored.journal : state.journal,
          trackedSince: restored.trackedSince || state.trackedSince,
          writer: { ...(isObj(restored.writer) ? restored.writer : state.writer), ...chosen },
        });
        syncTitleInput();
        saveNow(true);
        render();
      }
      toast('Sauvegarde importée.', 'success');
      const own = isObj(restored.texts) && Object.keys(restored.texts).length ? restoreTexts(restored.texts, restored.images) : Promise.resolve();
      if (team.length) own.then(() => storeTeam(team)).then(all => { if (!all) toast(FULL, 'warn', { duration: 9000 }); }, err => { console.error('Textes de la sauvegarde :', err); toast(NO_TEXTS, 'warn', { duration: 9000 }); });
    } catch { toast('Ce fichier n\'est pas une sauvegarde du Journal.', 'warn'); }
  };
  reader.readAsText(file);
  input.value = '';
}

/* ============================================================
   RESET
============================================================ */
function confirmReset() {
  if (!requireReady()) return;
  if (!confirm(`Effacer TOUTES les données ?\n\n${projectIds(_account).length > 1 ? `Vos ${projectIds(_account).length} projets : chapitres` : 'Chapitres'}, progression, journal, dates : tout sera supprimé.${partage.ids().length ? ' Vos groupes ne sont pas effacés : pour en partir, ouvrez « Le groupe », puis « Quitter ».' : ''}\nCette action est irréversible.`)) return;
  if (!confirm('Dernière confirmation : vraiment tout effacer ?')) return;
  const kept = state.writer;
  resetProject();
  _account = null;
  _proj = FIRST;
  _others = [];
  state = defaultState();
  // Les réglages de l'éditeur restent (où sont gardés les textes, mise en page) : ses textes ne sont pas effacés ici
  Object.assign(state.writer, { store: kept.store, dev: kept.dev, typo: kept.typo, layout: kept.layout, cite: kept.cite });
  state.trackedSince = todayKey();
  readOthers();
  syncTitleInput();
  saveNow('all');
  render();
  toast('Tout est effacé. Une vraie page blanche, cette fois.', '');
}

/* ============================================================
   SUPPRESSION DU COMPTE — droit à l'effacement
   Ordre : la fiche publique, puis le journal, puis le compte lui-même
   (dans l'autre sens, les données resteraient en base sans plus
   personne pour avoir le droit de les effacer).
============================================================ */
const RECENT_LOGIN_MS = 4 * 60 * 1000; // Firebase exige une connexion de moins de 5 minutes pour supprimer un compte

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms))]);
}

/** Retire de cet appareil les réglages dont le nom commence par start et contient part. */
function forgetKeys(start, part) {
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(start) && k.includes(part)) localStorage.removeItem(k);
    }
  } catch { /* ignoré */ }
}
/** Efface ce que cet appareil garde pour ce compte, et pour ses groupes : réglages, copie de secours, fichiers Word liés. */
function forgetDevice(uidToForget, groups = []) {
  for (const part of [uidToForget, ...groups]) forgetKeys('jdb_', part);
  if (canLink()) filesSet(uidToForget, []).catch(() => {});
  forgetPrints(uidToForget, true);
}

/** Ce que deviennent mes groupes quand mon compte s'efface. */
function leavingGroups() {
  const all = partage.ids();
  if (!all.length) return '';
  const alone = all.filter(id => Object.keys(partage.team(id).here).length <= 1).length;
  return `\n\nVous quitterez aussi ${all.length > 1 ? `vos ${all.length} groupes` : 'votre groupe'} : votre prénom en sera effacé, les pages et les textes y resteront.${alone ? ` ${alone > 1 ? `${alone} d'entre eux n'ont` : all.length > 1 ? 'L\'un d\'eux n\'a' : 'Il n\'a'} plus que votre compte : ${alone > 1 ? 'leurs plans et leurs textes s\'effaceront' : 'son plan et ses textes s\'effaceront'} aussi.` : ''}\n\n`;
}

async function deleteAccount() {
  if (!currentUser) return;
  const user = currentUser;
  const byeLine = W().bye;   // lu avant l'effacement : après, le type d'écrit n'est plus connu
  if (!navigator.onLine) { toast('Il faut être en ligne pour supprimer le compte.', 'warn'); return; }
  const last = Date.parse((user.metadata && user.metadata.lastSignInTime) || '');
  if (Number.isFinite(last) && Date.now() - last > RECENT_LOGIN_MS) {
    alert('Par sécurité, supprimer un compte demande une connexion toute récente.\n\nReconnectez-vous, puis choisissez de nouveau « Supprimer mon compte ».');
    await promo.salon.camOff();
    try { await signOut(auth); } catch { /* ignoré */ }
    return;
  }
  if (!confirm('Supprimer définitivement votre compte ?\n\nVotre plan, vos pages, votre journal, les textes écrits dans l\'éditeur, votre fiche dans la promo et ce que vous y avez publié seront effacés.' + leavingGroups() + ' C\'est irréversible.\n\nPour garder une copie : menu, « Exporter une sauvegarde ».')) return;
  const typed = prompt('Dernière vérification : tapez SUPPRIMER pour confirmer.');
  if (String(typed || '').trim().toUpperCase() !== 'SUPPRIMER') { toast('Suppression annulée. Rien n\'a changé.', ''); return; }

  setDataLoading(true);
  clearTimeout(_saveTimer);
  _saveTimer = null;
  const ref = userDocRef();
  const groups = partage.ids();
  try {
    await endWriter();
    await withTimeout(commun.wipe(), 90000);   // mes groupes : mon prénom s'en efface, les pages et les textes y restent
    await withTimeout(promo.purge(), 90000);   // la fiche, et tout ce qui a été laissé dans le fil
    await withTimeout(wipeTexts(), 90000);     // les textes écrits dans l'éditeur, dans le compte et sur cet appareil
    stopSync();
    await withTimeout(deleteDoc(ref), 12000);
  } catch (e) {
    console.error('Suppression des données :', e);
    setDataLoading(false);
    toast('Suppression impossible pour le moment : vérifiez votre connexion et réessayez.', 'warn');
    if (!_unsub) startSync();
    return;
  }
  await withTimeout(forgetGroups(user.uid), 9000).catch(e => console.warn('Textes des groupes :', e));
  forgetDevice(user.uid, groups);
  setDataLoading(false);
  try {
    await deleteUser(user);
    toast(`Compte supprimé. ${byeLine}`, '', { duration: 7000 });
  } catch (e) {
    console.error('Suppression du compte :', e);
    alert(e && e.code === 'auth/requires-recent-login'
      ? 'Vos données sont effacées.\n\nPour supprimer aussi le compte lui-même, reconnectez-vous puis choisissez de nouveau « Supprimer mon compte ».'
      : 'Vos données sont effacées, mais le compte lui-même n\'a pas pu être supprimé. Reconnectez-vous et réessayez.');
    try { await signOut(auth); } catch { /* ignoré */ }
  }
}

/* ============================================================
   DOCUMENT TITLE
============================================================ */
function updateDocumentTitle(val) {
  state.documentTitle = String(val).replace(/\s*\n\s*/g, ' ').slice(0, 200);
  fitTitle();
  saveDebounced();
}

/* ============================================================
   MODÈLES DE PLAN
============================================================ */
function openTemplateModal() {
  if (!requireReady()) return;
  // Les modèles de mon type d'écrit d'abord ; les autres restent à portée de main
  const item = t => `<button type="button" class="cm-item" onclick="applyTemplate(${t.index})"><span>${esc(t.name)}</span> <small>${t.chapters.length} chapitres · ${t.chapters.reduce((n, c) => n + c.targetPages, 0)} pages</small></button>`;
  const mine = templatesFor(state.workType);
  const others = PLAN_TEMPLATES.map((t, index) => ({ ...t, index })).filter(t => t.work !== workOf(state.workType));
  setHTML('tplList', mine.map(item).join('')
    + `<details class="cm-more"><summary>Les modèles des autres types d'écrit</summary>${others.map(item).join('')}</details>`);
  openModal('templateModal');
}

function applyTemplate(idx) {
  const tpl = PLAN_TEMPLATES[idx];
  if (!tpl || !requireReady()) return;
  closeModal('templateModal');
  const wasEmpty = planBlank();
  const n = tpl.chapters.length;
  const own = tpl.chapters.reduce((s, c) => s + c.targetPages, 0);
  // Au départ, le total annoncé l'emporte sur celui du modèle : ses chapitres gardent leurs proportions
  const total = wasEmpty && _obTotal ? Math.max(n, _obTotal) : own;
  const targets = distribute(total, tpl.chapters.map(c => c.targetPages)).map(v => Math.max(1, v));
  const chapters = tpl.chapters.map((ch, i) => ({ id: uid(), title: ch.title, targetPages: targets[i], writtenPages: 0, expanded: true, subsections: [] }));
  const snap = snapshotState();
  if (wasEmpty) {
    state.chapters = chapters;
    planReady({ undo: true, action: { label: 'Annuler', fn: () => {
      lsSet(setupKey(), '');
      restoreSnapshot(snap, 'Modèle retiré');
    } } });
    return;
  }
  // Un plan existe : le modèle le complète, sans une deuxième introduction
  const fresh = chapters.filter(c => !state.chapters.some(x => normalizeTitle(x.title) === normalizeTitle(c.title)));
  if (!fresh.length) { toast('Ses chapitres sont déjà tous dans votre plan.'); return; }
  if (!confirm(`Ajouter le plan « ${tpl.name} » au vôtre ?\n\n${fresh.length} ${plural(fresh.length, 'chapitre', 'chapitres')} de plus, ${Plan.totalOf(fresh)} pages.`)) return;
  const was = totals().total;
  Plan.graft(state.chapters, fresh);
  saveNow();
  render();
  planGrew(`Plan « ${tpl.name} » ajouté.`, was, snap);
}

/* ============================================================
   DRAG & DROP — SortableJS
   L'instance du conteneur de chapitres est créée une seule fois
   (le conteneur persiste) ; celles des sous-parties sont
   recréées à chaque rendu (leurs listes sont régénérées).
============================================================ */
let _chaptersSortable = null;

function initSortable() {
  if (!window.Sortable || matchMedia('(hover: none), (pointer: coarse)').matches) return;        // au doigt, on fait défiler : l'ordre se change dans « Modifier »
  const container = document.getElementById('chaptersContainer');
  if (!container || container.querySelector('.empty-state')) return;

  // Une partie glissée par mégarde revient d'un geste, comme dans « Modifier mon plan »
  let held = '';
  const dropped = el => {
    const snap = held;
    const at = Plan.find(state.chapters, el.id.slice(3));
    if (at) toast(`« ${trunc((at.ss || at.ch).title, 40)} » déplacé.`, '', { undo: true, action: { label: 'Annuler', fn: () => restorePlan(snap, 'Votre plan est revenu comme avant.') } });
  };
  const sortableOpts = {
    onUpdate() { held = snapshotState(); },          // juste avant onEnd, et seulement si l'ordre a changé
    animation:           150,
    ghostClass:          'sortable-ghost',
    dragClass:           'sortable-drag',
    delay:               0,
    fallbackTolerance:   3,
    touchStartThreshold: 3,
    swapThreshold:       0.65,
  };

  if (!_chaptersSortable) {
    _chaptersSortable = new Sortable(container, {
      ...sortableOpts,
      handle: '.ch-drag-handle',
      onEnd(evt) {
        const ch = state.chapters[evt.oldIndex];
        if (evt.oldIndex === evt.newIndex || !ch) return;
        planMoved(Plan.placeChapter(state.chapters, ch.id, evt.newIndex));
        saveDebounced();
        updateDashboard();
        dropped(evt.item);
      },
    });
  }

  state.chapters.forEach(ch => {
    const list = document.getElementById('ssl-' + ch.id);
    if (!list) return;
    new Sortable(list, {
      ...sortableOpts,
      handle: '.ss-drag-handle',
      onEnd(evt) {
        const ss = ((findCh(ch.id) || {}).subsections || [])[evt.oldIndex];
        if (evt.oldIndex === evt.newIndex || !ss) return;
        planMoved(Plan.placeSub(state.chapters, ss.id, ch.id, evt.newIndex, uid, id => heldOf(id).some));
        saveDebounced();
        dropped(evt.item);
      },
    });
  });
}

/* ============================================================
   PARTAGE — une image à publier (post carré ou story)
   Deux cartes possibles : mon avancée, ou ma grille de bingo.
   L'image est préparée d'abord, puis partagée d'un geste :
   Safari exige que navigator.share() suive directement un clic.
============================================================ */
const H2C_URL = './vendor/html2canvas/html2canvas.min.js';
let _shareFormat = 'post';
let _shareMode   = 'progress'; // 'progress' | 'bingo'
let _shareBlob   = null;
let _shareUrl    = null;
let _shareToken  = 0;

function openShareModal(mode) {
  if (!requireReady()) return;
  _shareMode = mode === 'bingo' ? 'bingo' : 'progress';
  setText('shareTitle', _shareMode === 'bingo' ? 'Partager ma grille' : W().tell);
  setText('shareSub', _shareMode === 'bingo'
    ? 'Une image à envoyer à quelqu\'un ou à publier. À comparer sans modération.'
    : 'Une image à envoyer à quelqu\'un ou à publier. Seuls vos chiffres apparaissent, jamais votre sujet.');
  _shareWords = null;
  document.getElementById('shareWords').classList.toggle('hidden', _shareMode === 'bingo' || !!state.group);
  document.getElementById('shareReport').classList.toggle('hidden', _shareMode === 'bingo');
  document.getElementById('sharePromo').classList.toggle('hidden', _shareMode === 'bingo' || !!state.group || !(promo.hasFeed() && promo.canShare()));
  openModal('shareModal');
  setShareFormat(_shareFormat);
}

function setShareFormat(f) {
  _shareFormat = f === 'story' ? 'story' : 'post';
  document.querySelectorAll('#shareSeg .seg-btn').forEach(b => b.classList.toggle('active', b.dataset.format === _shareFormat));
  renderShareImage();
}

/** La phrase de l'image : une autre au hasard, ou aucune. */
let _shareWords = null;
function otherWords(some = true) {
  const { total, written } = totals();
  _shareWords = some ? captionFor(written, total) : '';
  renderShareImage();
}

function fillShareCard() {
  const { total, written } = totals();
  const pct = percent(written, total);
  const today = todayKey();
  const story = _shareFormat === 'story';
  setText('igpPct', pct + '\u00A0%');
  const fill = document.getElementById('igpFill');
  fill.style.width = pct + '%';
  fill.style.display = pct ? '' : 'none';
  setText('igpMessage', total > 0 ? `${writtenWords(written)} sur ${fmt1(total)}` : '');
  setText('igpGrade', state.group ? Groupe.sayDoneParts(state) : gradeFor(pct));
  if (_shareWords === null) _shareWords = state.group ? '' : captionFor(written, total);
  setText('igpFooter', _shareWords);
  const s = state.group ? { count: 0 } : myStreak();      // à plusieurs, pas de jours de suite ni de plante
  const wk = writtenWeek(state, today);
  const bits = [];
  if (s.count >= 2) bits.push(`${s.count} jours de suite`);
  if (wk > 0) bits.push(`+${fmt1(wk)} ${pageWord(wk)} cette semaine`);
  const streakEl = document.getElementById('igpStreak');
  streakEl.textContent = bits.join(' · ');
  streakEl.classList.toggle('hidden', !bits.length);
  // L'étagère, sans les titres : le sujet reste privé
  setHTML('igpShelf', shareShelfHTML(shelfModel(), {
    width: story ? 880 : 900, height: story ? 330 : 190, plant: plantImgHTML(s.count, story ? 190 : 130),
  }));
}

/** Ce que l'appareil sait faire de l'image. Toujours deux boutons au plus : à l'ordinateur on la copie, au téléphone on l'envoie. */
const SHARE_DO = {
  download: ['Télécharger', 'download', 'downloadShareImage()'],
  copy:     ['Copier l\'image', 'copy', 'copyShareImage()'],
  native:   ['Partager…', 'share', 'shareNative()'],
  retry:    ['Réessayer', 'redo', 'renderShareImage()'],
  text:     ['Envoyer un message', 'send', 'shareMessage()'],
};
function shareButtons(names, ready = true) {
  document.getElementById('shareNoWords').classList.toggle('hidden', _shareWords === '');
  setHTML('shareActions', names.map((n, i) => {
    const [label, ic, act] = SHARE_DO[n];
    return `<button type="button" class="btn ${i === names.length - 1 ? 'btn-primary' : 'btn-neutral'}" data-share="${n}" onclick="${act}"${ready ? '' : ' disabled'}>${icon(ic, 'ic-sm')}${label}</button>`;
  }).join(''));
}
function shareWays() {
  const probe = new File([new Blob(['x'], { type: 'image/png' })], 'essai.png', { type: 'image/png' });
  if (navigator.share && navigator.canShare && navigator.canShare({ files: [probe] })) return ['download', 'native'];
  return window.ClipboardItem && navigator.clipboard && navigator.clipboard.write ? ['copy', 'download'] : ['download'];
}

async function renderShareImage() {
  const token = ++_shareToken;
  const preview = document.getElementById('sharePreview');
  preview.innerHTML = '<div class="spinner"></div>';
  shareButtons(shareWays(), false);
  try {
    // Chargé seulement au moment du partage : 200 Ko de moins à chaque ouverture de l'app
    if (!window.html2canvas) await loadScript(H2C_URL);
    if (token !== _shareToken) return;
    const card = document.getElementById(_shareMode === 'bingo' ? 'bingoCard' : 'igPostCard');
    if (_shareMode === 'bingo') fillBingoCard(); else fillShareCard();
    card.classList.toggle('story', _shareFormat === 'story');
    await document.fonts.ready;
    await new Promise(r => setTimeout(r, 150));
    const h = _shareFormat === 'story' ? 1920 : 1080;
    const canvas = await window.html2canvas(card, {
      width: 1080, height: h, scale: 1, useCORS: true, backgroundColor: '#122423', logging: false,
    });
    const blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    if (token !== _shareToken) return; // un autre format a été demandé entre-temps
    if (!blob) throw new Error('image vide');
    _shareBlob = blob;
    if (_shareUrl) URL.revokeObjectURL(_shareUrl);
    _shareUrl = URL.createObjectURL(blob);
    preview.innerHTML = `<img src="${_shareUrl}" alt="Aperçu de l'image à partager" class="${_shareFormat}">`;
    shareButtons(shareWays());
  } catch (err) {
    console.error('Image à partager :', err);
    if (token !== _shareToken) return;
    preview.innerHTML = '<p class="share-err">L\'image n\'a pas pu être préparée. Réessayez, ou envoyez le même message en mots.</p>';
    shareButtons(['text', 'retry']);
  }
}

function shareFileName() {
  const base = _shareMode === 'bingo' ? normalizeTitle(bingoTitle()).replace(/^le /, '').replace(/[^a-z0-9]+/g, '-') : `mon-avancement-${W().file}`;
  return `${base}${_shareFormat === 'story' ? '-story' : ''}.png`;
}

/** Où j'en suis, en une phrase : des chiffres, jamais le sujet. */
function progressText() {
  const { total, written } = totals();
  if (!(total > 0 && written > 0)) return `${state.group ? 'Nous commençons' : 'Je commence'} ${W().myl}.`;
  return typo(`${state.group ? 'Nous en sommes' : 'J\'en suis'} à ${percent(written, total)} % de ${W().myl} : ${fmt1(written)} ${pageWord(written)} sur ${fmt1(total)}.`);
}
/** Le message qui accompagne l'image, ou qui part sans elle. */
const shareText = () => (_shareMode === 'bingo'
  ? `Mon ${bingoTitle().replace(/^Le /, '')} de la semaine. Le vôtre : ${APP_URL}`
  : `${progressText()} ${state.group ? 'Nous suivons notre avancée' : 'Je suis mon avancée'} avec Le Journal de Bord : ${APP_URL}`);

function downloadShareImage() {
  if (!_shareBlob) return;
  downloadBlob(_shareBlob, shareFileName());
  toast('Image téléchargée. Il ne reste qu\'à l\'envoyer ou à la publier.', 'success');
}

async function copyShareImage() {
  if (!_shareBlob) return;
  try {
    await navigator.clipboard.write([new window.ClipboardItem({ 'image/png': _shareBlob })]);
    toast('Image copiée : collez-la dans votre message.', 'success');
  } catch (e) {
    console.warn(e);
    toast('La copie est refusée par ce navigateur : téléchargez l\'image.', 'warn');
  }
}

async function shareNative() {
  if (!_shareBlob) return;
  const file = new File([_shareBlob], shareFileName(), { type: 'image/png' });
  try {
    await navigator.share({ files: [file], text: shareText() });
  } catch (e) {
    if (e && e.name !== 'AbortError') { console.warn(e); downloadShareImage(); }
  }
}

/** Sans image : le message part par le menu de partage du téléphone, ou se copie. */
async function shareMessage() {
  const text = shareText();
  if (navigator.share) {
    try { await navigator.share({ text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); toast('Message copié : collez-le où vous voulez.', 'success'); }
  catch { toast('La copie est refusée par ce navigateur.', 'warn'); }
}

/** « Le dire à la promo » : le message est posé dans le champ, avec l'avancée jointe ; rien ne part sans relecture. */
function tellPromo(said) {
  const same = shownProject().id === _proj;      // l'avancée jointe est celle du projet montré dans la promo
  const { total, written } = totals();
  // Le pourcentage est joint à côté : la phrase, elle, dit les pages
  const text = typeof said === 'string' ? said : total > 0 && written > 0 ? typo(`J'en suis à ${fmt1(written)} ${pageWord(written)} sur ${fmt1(total)}.`) : progressText();
  closeModal('shareModal');
  setView('promo');
  promo.draft(text, 'victoire', same);
}

/* ============================================================
   LE BINGO DE LA SEMAINE — neuf cases, selon ce que l'on écrit et où l'on en est.
   Ouverte, la grille ne change plus de la semaine, même si l'on passe à l'étape suivante.
   (elle et ses cases cochées restent sur l'appareil)
============================================================ */
const bingoKey = () => `jdb_bingo_${(currentUser && currentUser.uid) || 'x'}_${isoWeek().id}_${W().type}`;

/** La grille de la semaine : { stage, cells, ticks }. */
function myBingo() {
  let kept = null;
  try { kept = JSON.parse(lsGet(bingoKey()) || 'null'); } catch { /* illisible : une grille neuve */ }
  const stage = isObj(kept) && STAGES.includes(kept.e) ? kept.e : stageNow();
  const ticks = isObj(kept) && Array.isArray(kept.t) ? kept.t.filter(i => Number.isInteger(i) && i >= 0 && i < 9) : [];
  return { stage, ticks: new Set(ticks), cells: bingoGrid(isoWeek().id, W().type, stage) };
}
const keepBingo = b => lsSet(bingoKey(), JSON.stringify({ e: b.stage, t: [...b.ticks] }));

function openBingo() {
  setText('bgKicker', `Semaine ${isoWeek().week}`);
  keepBingo(myBingo());
  renderBingo();
  openModal('bingoModal');
}

function renderBingo() {
  const { cells, ticks } = myBingo();
  setHTML('bingoGrid', cells.map((t, i) =>
    `<button type="button" class="bingo-cell${ticks.has(i) ? ' on' : ''}" aria-pressed="${ticks.has(i)}" onclick="toggleBingo(${i})">${esc(t)}</button>`).join(''));
  setText('bingoScore', bingoScore([...ticks]).text);
}

function toggleBingo(i) {
  const b = myBingo();
  if (b.ticks.has(i)) b.ticks.delete(i); else b.ticks.add(i);
  keepBingo(b);
  renderBingo();
}

function shareBingo() {
  closeModal('bingoModal');
  openShareModal('bingo');
}

function fillBingoCard() {
  const { cells, ticks } = myBingo();
  setText('bcKicker', `Semaine ${isoWeek().week}`);
  setHTML('bcGrid', cells.map((t, i) => `<div class="bc-cell${ticks.has(i) ? ' on' : ''}">${esc(t)}</div>`).join(''));
  const sc = bingoScore([...ticks]);
  setText('bcScore', `${sc.n} case${sc.n > 1 ? 's' : ''} sur 9${sc.lines ? ' · bingo !' : ''}`);
}

/* ============================================================
   NOTE DE BAS DE PAGE DU JOUR
============================================================ */
function showFootnote(text) {
  setText('crystalQuote', text);
}

function nextQuote() {
  showFootnote(otherFootnote(document.getElementById('crystalQuote').textContent));
}

/* ============================================================
   LES DEUX ESPACES — « Ma thèse » et « La promo »
============================================================ */
let _view = 'these';

/* L'adresse suit l'endroit où l'on est (#ecrire, #texte, #agenda, #promo) : « Retour » ramène d'où l'on vient, et
   recharger la page y laisse. */
const VIEW_HASH = { these: '', write: '#ecrire', agenda: '#agenda', promo: '#promo' };
const TEXT_HASH = '#texte';     // « Écrire », un texte ouvert
let _place = '';                // l'endroit inscrit dans l'adresse
let _arriving = false;          // on arrive dans « Écrire » : la liste ou le texte précise l'adresse, sans ajouter d'étape

const viewOfHash = h => (h === TEXT_HASH ? 'write' : Object.keys(VIEW_HASH).find(v => VIEW_HASH[v] && VIEW_HASH[v] === h) || 'these');

function notePlace(hash, step) {
  if (hash === _place && location.hash === hash) return;
  _place = hash;
  history[step ? 'pushState' : 'replaceState'](null, '', location.pathname + location.search + hash);
}

/** L'endroit demandé par l'adresse : au chargement, et avec les boutons « Retour » et « Suivant » du navigateur. */
function goPlace(hash) {
  const v = viewOfHash(hash);
  if (_start && hash !== START_HASH) { _start = ''; showStart(); }
  if (v === 'write' && _view === 'write' && _writer) _writer.act(hash === TEXT_HASH ? 'last' : 'library');
  else setView(v, hash === TEXT_HASH, true);
  _place = location.hash;
}

window.addEventListener('popstate', () => {
  if (!_loaded || !currentUser) return;
  const win = [...document.querySelectorAll('.modal-overlay:not(.hidden)')].pop();
  const menu = document.getElementById('mobileMenu').classList.contains('open');
  if (!win && !menu) { goPlace(location.hash); return; }
  // « Retour » ferme d'abord ce qui est ouvert par-dessus la page ; on reste où l'on était
  if (win) { if (win.id !== 'eqModal' || !equipe.back()) closeModal(win.id); } else closeMenu();
  history.pushState(null, '', location.pathname + location.search + _place);
});

/**
 * direct : pour « Écrire », le texte en cours tout de suite, sans passer par « Mes textes » (ou l'identifiant d'un
 * chapitre : le sien) ; pour « Agenda », le jour à montrer. quiet : l'adresse est déjà la bonne.
 */
function setView(v, direct = false, quiet = false) {
  const ready = _loaded && !!currentUser;
  const next = v === 'promo' && promo.isAvailable() ? 'promo' : (v === 'write' || v === 'agenda') && ready ? v : 'these';
  const leaving = _view === 'write' && next !== 'write';
  // Déjà là : l'onglet ramène à la liste des textes
  if (next === 'write' && _view === 'write' && _writer && !direct) { closeMenu(); _writer.act('library'); return; }
  const before = _view;
  if (before !== next) { dropNews(); holdHero(false); togglePaceHow(false); }
  _view = next;
  document.getElementById('viewThese').classList.toggle('hidden', _view !== 'these');
  document.getElementById('viewPromo').classList.toggle('hidden', _view !== 'promo');
  document.getElementById('viewWrite').classList.toggle('hidden', _view !== 'write');
  document.getElementById('viewAgenda').classList.toggle('hidden', _view !== 'agenda');
  // La barre latérale (ordinateur) et les onglets du bas (téléphone) suivent
  document.querySelectorAll('[data-view]').forEach(b => {
    b.classList.toggle('active', b.dataset.view === _view);
    if (b.dataset.view === _view) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
  });
  document.body.classList.toggle('view-promo', _view === 'promo');
  document.body.classList.toggle('view-write', _view === 'write');
  document.body.classList.toggle('view-agenda', _view === 'agenda');
  closeMenu();
  window.scrollTo(0, 0);
  _arriving = _view === 'write' && before !== 'write';
  if (!quiet && before !== _view) notePlace(_view === 'write' && direct ? TEXT_HASH : VIEW_HASH[_view], true);
  if (_view === 'promo') promo.open(); else promo.refreshLine();
  if (_view === 'agenda') { const el = document.getElementById('viewAgenda'); agenda.mount(el); defis.mount(el); agenda.show(direct || ''); stickSide(); if (direct) agenda.reveal(); } else if (before === 'agenda') defis.leave();
  if (_view === 'write') openWriter(direct);
  else if (leaving && _writer) _writer.hide().then(() => { if (_loaded) render(); }).catch(e => console.warn('Éditeur :', e));
  if (ready) defis.render();
}

/* ============================================================
   ÉCRIRE — l'éditeur de texte (write.js, texts.js et paper.js, chargés au premier passage sur l'onglet)
   Quand la personne l'a choisi, les pages du plan et le journal du jour viennent de ce qui est écrit ici.
   Une seule source à la fois : tant que c'est l'éditeur, les documents liés ne sont plus relus.
============================================================ */
function writerOn() { return state.writer.on === true; }
/** Les pages viennent d'ailleurs qu'avant : le défi se fait de nouveau là où l'on écrit, pas là où l'on écrivait. */
function sourceMoved() { state.daily.where = ''; }
/** L'éditeur a déjà servi : le plan montre alors le chemin vers chaque texte. */
function usesWriter() { return writerOn() || (!state.group && !!state.writer.store); }
/** Du plan au texte : ouvre l'éditeur sur ce chapitre, au passage d'une de ses sous-parties s'il y en a une. */
function openText(chId, ssId = '') { if (!requireReady()) return; _writeAt = ssId; setView('write', chId || true); }
let _writeAt = '';
/** Mes textes en Word : la page « Écrire », avec la fenêtre d'export ouverte. */
function exportTexts() {
  if (!requireReady()) return;
  if (_view === 'write' && _writer) { _writer.act('export', 'all'); return; }
  _writeExport = true;
  setView('write');
}
let _writeExport = false;
let _texts = null;         // { uid, load } : les textes de ce compte (texts.js)
let _images = null;        // { uid, load } : leurs images (images.js)
let _team = null;          // { id, me, load } : les textes du groupe ouvert, avec leurs images ; ils sont dans le groupe, pas dans le compte
let _zotero = null;        // { uid, load } : la bibliothèque Zotero de la personne (zotero.js)
let _writer = null;        // l'écran « Écrire » du projet ouvert
let _writerFor = '';
let _writerLoad = null;
let _writerTurn = 0;       // change quand l'éditeur se ferme : celui qu'on attendait encore ne s'installera pas
let _writerEnd = null;     // … en train de se fermer (une promesse)
let _writerRender = 0;
let _signed = null;        // { id, v } : le nom tapé à l'export pour ce groupe

/** Un nom stable pour cet appareil (rien de personnel : sert à savoir d'où vient un texte). */
function deviceId() {
  let d = lsGet('jdb_dev');
  if (!d || !/^[a-z0-9]{6,24}$/.test(d)) { d = uid(); lsSet('jdb_dev', d); }
  return d;
}

/** Les textes de ce compte. Une seule réserve par compte, même demandée de deux endroits à la fois. */
function textsStore() {
  const u = currentUser;
  if (!u) return Promise.reject(new Error('Pas de compte ouvert'));
  if (_texts && _texts.uid === u.uid) return _texts.load;
  const load = (async () => {
    const { createTexts } = await import('./texts.js');
    const store = createTexts({ fs: FS, db, uid: u.uid, dev: deviceId() });
    await store.open();
    await store.setMode(state.writer.store === 'account' ? 'account' : 'device');
    return store;
  })();
  _texts = { uid: u.uid, load };
  load.catch(() => { if (_texts && _texts.load === load) _texts = null; });
  return load;
}

/** Leurs images : gardées au même endroit que les textes (appareil ou compte). */
function imagesStore() {
  const u = currentUser;
  if (!u) return Promise.reject(new Error('Pas de compte ouvert'));
  if (_images && _images.uid === u.uid) return _images.load;
  const load = (async () => {
    const [{ createImages }, texts] = await Promise.all([import('./images.js'), textsStore()]);
    const store = createImages({ fs: FS, db, uid: u.uid, used: () => texts.imagesUsed() });
    store.setMode(state.writer.store);
    return store;
  })();
  _images = { uid: u.uid, load };
  load.catch(() => { if (_images && _images.load === load) _images = null; });
  return load;
}

/** Les groupes dont cet appareil garde des textes : une copie, comme pour les miens, qui permet d'écrire sans réseau. */
const groupsHere = u => { try { return (JSON.parse(lsGet(`jdb_wr_groups_${u}`)) || []).filter(isGroupId); } catch { return []; } };
/** Les textes d'un groupe (texts.js), qui écrit où (stylo.js) et les images. me : ma place ; changed() : quelqu'un s'est mis à écrire, ou s'est arrêté. */
async function groupStores(id, me, changed = () => {}) {
  const [{ createPens }, { createTexts }, { createImages }] = await Promise.all([import('./stylo.js'), import('./texts.js'), import('./images.js')]);
  const [root, dev] = [['groups', id], deviceId()];
  const texts = createTexts({ fs: FS, db, uid: id, dev, root, pens: createPens({ net: commun.writers(id, me, dev), me, dev, changed }) });
  await texts.open();
  await texts.setMode('account');
  const images = createImages({ fs: FS, db, uid: id, root, used: () => texts.imagesUsed() });
  images.setMode('account');
  return { texts, images };
}
/** Ceux du groupe ouvert. */
function teamStores() {
  const { id, me } = state.group;
  if (_team && _team.id === id && _team.me === me) return _team.load;
  const u = currentUser.uid;
  if (!groupsHere(u).includes(id)) lsSet(`jdb_wr_groups_${u}`, JSON.stringify([...groupsHere(u), id]));
  const load = groupStores(id, me, () => { if (_writer && _team && _team.load === load) _writer.crewMoved(); });
  _team = { id, me, load };
  load.catch(() => { if (_team && _team.load === load) _team = null; });
  return load;
}
/** Ceux d'un de mes groupes, qu'il soit ouvert ou non. */
const storesOf = id => (_team && _team.id === id ? _team.load : groupStores(id, partage.me(id)));
/** Les textes du projet ouvert, et leurs images : les miens, ou ceux du groupe. */
const openStores = () => (state.group ? teamStores() : Promise.all([textsStore(), imagesStore()]).then(([texts, images]) => ({ texts, images })));
/** Un groupe où je ne suis plus : ce que l'appareil gardait de ses textes s'en va, sauf ce qui n'est jamais parti d'ici. */
async function tidyGroups() {
  const u = currentUser;
  if (!u || !_serverSynced || !partage.listed()) return;
  for (const id of groupsHere(u.uid)) {
    if (partage.knows(id) || equipe.asking(id)) continue;
    try { if (![...(await (await storesOf(id)).texts.all()).values()].some(r => r.dirty || r.vd) && currentUser === u) await forgetGroups(u.uid, [id]); }
    catch (e) { console.warn('Textes d\'un groupe quitté :', e); }
  }
}
/**
 * Ce qui s'est écrit ici pour un groupe sans jamais partir (la page s'est fermée avant le retour du réseau) : le texte, puis ses pages, sans
 * attendre qu'on rouvre « Écrire ». Vrai s'il ne reste rien.
 */
async function sendLeft(id = state.group ? state.group.id : '') {
  if (!id || !currentUser || !groupsHere(currentUser.uid).includes(id)) return true;
  const here = () => !!state.group && state.group.id === id;
  if (_writer && here()) await _writer.closing(5000).catch(() => {});
  const { texts } = await (here() ? teamStores() : storesOf(id));
  const left = async () => [...(await texts.all()).values()].some(r => r.dirty);
  if (!(await left())) return true;
  if (navigator.onLine === false) return false;
  if (!here() || !teamWrites()) { await withTimeout(texts.sync(), 15000).catch(e => console.warn('Textes en attente :', e)); return !(await left()); }
  const had = _writer;
  const w = await loadWriter();
  const all = await withTimeout(w.sendLeft(), 20000).catch(() => false);
  if (all && !had && _writer === w && _view !== 'write') dropWriter();          // il n'était là que pour cela
  return all;
}
/**
 * Seul : la page s'est fermée juste après la frappe, et ce texte n'a pas eu le temps d'être compté (write.js en laisse la marque). Ses pages
 * entrent au plan et au journal dès que l'on revient, sans attendre qu'on rouvre « Écrire ».
 */
async function countLeft() {
  const u = currentUser;
  if (!u || !state.chapters.some(c => lsGet(`jdb_wr_due_${u.uid}_${c.id}`) !== null)) return;
  const had = _writer;
  const w = await loadWriter();
  await withTimeout(w.sendLeft(), 20000).catch(() => false);
  if (!had && _writer === w && _view !== 'write' && !document.getElementById('wr')) dropWriter();          // il n'était là que pour cela
}
let _leftT = 0;
const leftSoon = ms => { clearTimeout(_leftT); _leftT = setTimeout(() => { if (_view !== 'write') (state.group ? sendLeft() : countLeft()).catch(e => console.warn('Textes en attente :', e)); }, ms); };
/** Efface de cet appareil les textes de ces groupes. Les groupes, eux, gardent tout. */
async function forgetGroups(u, ids = groupsHere(u)) {
  for (const id of ids) {
    const { texts, images } = await storesOf(id);
    await texts.wipeLocal();
    await images.wipeLocal();
    forgetKeys('jdb_wr', id);
  }
  lsSet(`jdb_wr_groups_${u}`, JSON.stringify(groupsHere(u).filter(id => !ids.includes(id))));
}

/** Sa bibliothèque Zotero. linked : seulement si elle est déjà reliée sur cet appareil, sinon null, sans rien charger. */
function zoteroStore(linked = false) {
  const u = currentUser;
  if (!u) return Promise.reject(new Error('Pas de compte ouvert'));
  if (_zotero && _zotero.uid === u.uid) return _zotero.load;
  if (linked && !lsGet(`jdb_zotero_${u.uid}`)) return Promise.resolve(null);
  const load = import('./zotero.js').then(m => m.createZotero({ fs: FS, db, uid: u.uid, inAccount: () => state.writer.store === 'account' }));
  _zotero = { uid: u.uid, load };
  load.catch(() => { if (_zotero && _zotero.load === load) _zotero = null; });
  return load;
}

function cssOnce(href) {
  if (document.querySelector(`link[data-lazy="${href}"]`)) return Promise.resolve();
  return new Promise(resolve => {
    const l = document.createElement('link');
    l.rel = 'stylesheet';
    l.href = href;
    l.dataset.lazy = href;
    l.onload = l.onerror = () => resolve();
    document.head.appendChild(l);
  });
}

function loadWriter() {
  const u = currentUser;
  if (_writer && _writerFor === u.uid) return Promise.resolve(_writer);
  if (_writerLoad) return _writerLoad;
  const turn = _writerTurn;
  const load = (async () => {
    const [mod, { texts, images }] = await Promise.all([import('./write.js'), openStores(), cssOnce('write.css'), cssOnce('polices.css')]);
    if (currentUser !== u || turn !== _writerTurn) throw new Error('Un autre projet s\'est ouvert');
    const here = stillHere();
    const team = state.group ? state.group.id : '';
    _writer = mod.createWriter({
      uid: u.uid, dev: deviceId(), texts, images, zotero: zoteroStore, space: team, crew: team ? writerCrew() : null,
      chapters: () => state.chapters,
      away: ch => !team && _others.some(o => !o.s.group && textsOf(o.s).includes(ch)),                 // il est à un autre projet
      bookTitle: () => state.documentTitle || '',
      bookName: () => W().my,
      // Le titre et le nom sont ceux du tableau de bord et du bilan : les changer à l'export les change partout
      retitle(v) { updateDocumentTitle(v); syncTitleInput(); },
      // Un groupe signe de tous ses prénoms ; ce qu'on y change à l'export ne vaut que pour cette fois, et jamais pour les écrits de la personne
      author: () => (team && _signed && _signed.id === team ? _signed.v : signNames()),
      sign(v) { if (team) _signed = { id: team, v: v.slice(0, 200) }; else reportKeep('name', v); },
      coverEx: () => W().coverEx,
      onPaper: titleForPaper, sheet: printSheet,
      /** Les journées où le suivi a compté des pages de ce texte, sous-parties comprises. */
      daysOn(id) {
        const ch = state.chapters.find(c => c.id === id);
        const parts = new Set([id, ...(ch ? ch.subsections.map(s => s.id) : [])]);
        return Object.keys(state.activity).filter(k => whereOn(state, k).some(x => parts.has(x.s))).length;
      },
      projectTabs: () => projects.tabs(),
      kind: () => W().type,
      clock: () => defis.toggle(),
      stuck: () => openMethods('avancer'),
      conf: () => state.writer,
      saveConf() {
        if (team && !teamWrites()) { saveNow(); render(); return; }          // le groupe vient de choisir d'écrire ailleurs : cet écran laisse la place (followWriter)
        saveDebounced();
        renderPrimary();
        renderLive();
      },
      moved: sourceMoved,
      noted: () => Object.values(state.activity).some(v => v > 0),
      today: todayKey,
      day: () => ({ done: dayPages(todayKey()), goal: dayGoal() }),
      // Le document d'où vient le suivi jusqu'ici, s'il y en a un
      linked: () => { const f = Object.values(state.docFiles)[0]; return f ? f.name || 'votre document' : ''; },
      openDoc: openDocxModal,
      // La liste des textes ou la feuille : chacune a son adresse
      place: p => { if (_view === 'write') notePlace(p === 'text' ? TEXT_HASH : VIEW_HASH.write, !_arriving); _arriving = false; defis.render(); },
      pages: writerPages, keepPages: writerKeepPages, credit: writerCredit, time: addWritingTime,
      blank: planBlank, begun: writerBegun, aims: writerAims, aim: writerAim, planned: () => totals().total,
      dropBlank() { if (planBlank()) state.chapters = []; },
      addChapter: writerAddChapter, likelyPages: nextPages, renameChapter: writerRenameChapter,
      atWork: () => { const l = currentLeaf(); return l ? l.ch.id : ''; },
      renameSub: writerRenameSub, titlesMet: writerTitlesMet, orderMet: writerOrderMet,
      planOpen: () => planEdit.isOpen(),
      leaving: saveAway,
      // Ce qui attend part tout de suite ; dans un groupe, la réponse dit quand c'est arrivé
      settled() { if (here()) saveNow(); return team ? withTimeout(FS.waitForPendingWrites(db), 6000).then(() => true, () => false) : null; },
      // Le plan d'ici est-il celui du compte, ou du groupe ? Ce qui attend une seconde pour partir part d'abord
      fresh() { if (_saveTimer) saveNow(); return team ? partage.sure(team) : freshAccount(); },
      online: () => navigator.onLine !== false,
      ui: { esc, fmt1, fmtInt, toast, openModal, closeModal, icon, downloadBlob },
    });
    _writerFor = u.uid;
    return _writer;
  })();
  _writerLoad = load;
  const over = () => { if (_writerLoad === load) _writerLoad = null; };
  load.then(over, over);
  return load;
}
/** Écrire à plusieurs : ma place, le prénom de chacun, qui s'occupe d'un texte (who), comment le dire (say), et mon rang (ce qui ne se fait qu'une fois, chaque appareil le fait à son tour). */
const writerCrew = () => ({
  me: state.group.me,
  name: place => (state.group ? Groupe.nameOf(state.group.m, place) : ''),
  who(id) { const ch = findCh(id); return ch ? [...new Set([ch, ...ch.subsections].flatMap(x => x.who || []))] : []; },
  say: who => (state.group ? Groupe.sayWho(state, who) : ''),
  rank: () => (state.group ? Groupe.turnOf(state.group) : 0),
  take: id => equipe.take(id),
});
/** Le groupe écrit ici, et il a un plan : chaque partie a son texte. */
const teamWrites = () => writerOn() && state.chapters.length > 0;

/** direct : le texte en cours tout de suite, sans passer par la page « Mes textes ». */
function openWriter(direct) {
  const root = document.getElementById('viewWrite');
  if (state.group && !teamWrites()) { renderTeamWrite(); return; }
  // Venu ici sans avoir dit ce qu'on écrit : la question se pose sur place, puis la page s'ouvre
  if (!state.workType && planBlank()) {
    root.innerHTML = `<div class="card ob-first"><div class="onboarding"><h2 class="ob-h">Qu'écrivez-vous&nbsp;?</h2><p class="ob-lead">Une question, et la page est à vous.</p>${workTiles()}</div></div>`;
    return;
  }
  if (!_writer) root.innerHTML = '<p class="wr-wait">Ouverture de l\'éditeur…</p>';
  root._team = '';
  const at = _writeAt;
  const out = _writeExport;
  const turn = _writerTurn;
  _writeAt = '';
  _writeExport = false;
  loadWriter().then(async w => {
    if (_view !== 'write' || turn !== _writerTurn) return;
    await w.show(root, direct);
    if (at && _view === 'write') w.act('part', at);
    if (out && _view === 'write') w.act('export', 'all');
  }).catch(e => {
    if (turn !== _writerTurn) return;            // un autre projet s'est ouvert entre-temps
    console.error('Éditeur :', e);
    if (_view !== 'write') return;
    root.innerHTML = '';
    setView('these');
    toast('L\'éditeur n\'a pas pu s\'ouvrir. Vérifiez votre connexion, puis réessayez.', 'warn');
  });
}

/**
 * « Écrire », dans un groupe, tant qu'il n'écrit pas dans le Journal (teamWrites) : on écrit dans le document commun, là où il est. S'il n'y
 * en a pas encore, la question se pose ici ; si le Journal ne sait pas le lire, il s'ouvre quand même d'un geste.
 */
function renderTeamWrite() {
  const root = document.getElementById('viewWrite');
  const main = mainDoc();
  const go = (d, cls) => `<a class="${cls}" href="${esc(d.url)}" target="_blank" rel="noopener noreferrer" data-key="${esc(d.key)}" onclick="liveStart(this.dataset.key)">`;
  const screen = (title, lead, rest) => `<div class="card ob-first team-write"><div class="onboarding"><h2 class="ob-h">${title}</h2><p class="ob-lead">${lead}</p>${rest}</div></div>`;
  // Une seule source à la fois : le document commun, ou les textes écrits ici
  const change = `<button type="button" class="link-btn" onclick="openDocxModal()">Changer de document</button><button type="button" class="link-btn" onclick="writeTogether()">${teamWrote(state) ? 'Reprendre nos textes ici' : 'Écrire plutôt ici'}</button>`;
  const path = (ico, act, title, text) => `<button type="button" class="ob-path" onclick="${act}">${icon(ico)}<b>${title}</b><span>${text}</span></button>`;
  let html;
  if (main && main.read) {
    const read = state.docFiles[main.key];
    const when = !read.t ? '' : dayKey(new Date(read.t)) === todayKey() ? `Relu à ${fmtClock(read.t)}. ` : `Relu ${relDay(read.at).toLowerCase()}. `;
    // Un document par personne : le mien en grand, les autres dessous
    const rest = teamDocs().filter(([k]) => k !== main.key).map(([key, f]) => {
      const at = f.scope && Plan.find(state.chapters, f.scope);
      return `<div class="lk-item"><span class="lk-ico">${icon('link')}</span><span class="lk-main"><span class="lk-name">${esc(trunc(f.name, 44))}</span>${at ? `<span class="lk-meta">${esc(trunc((at.ss || at.ch).title, 60))}</span>` : ''}</span>
        <span class="lk-acts">${go({ key, url: docPage(f) }, 'lk-btn strong')}Ouvrir</a></span></div>`;
    });
    html = screen(rest.length ? 'Votre groupe écrit dans plusieurs documents' : 'Votre groupe écrit dans un document commun', `« ${esc(trunc(main.name, 60))} » : ${rest.length ? 'ses pages se comptent toutes seules dans votre plan' : 'les pages de chaque partie s\'y comptent toutes seules'}.`,
      `<p class="tw-go">${go(main, 'btn btn-primary btn-lg')}${icon('external')}Ouvrir ${rest.length ? 'ce' : 'notre'} document</a></p>${rest.length ? `<div class="tw-list">${rest.join('')}</div>` : ''}<p class="form-hint tw-more">${when ? `<span>${when.trim()}</span>` : ''}${change}</p>`);
  } else if (main) {
    html = screen('Votre groupe écrit dans un document commun', `Il s'ouvre dans ${esc(main.name)}. Le Journal ne sait pas le lire : après avoir écrit, notez vos pages.`,
      `<p class="tw-go">${go(main, 'btn btn-primary btn-lg')}${icon('external')}Ouvrir notre document</a><button type="button" class="btn btn-neutral btn-lg" onclick="openLogModal()">Noter mes pages</button></p><p class="form-hint tw-more">${change}</p>`);
  } else if (writerOn()) {
    // On écrit ici, mais il n'y a pas encore de parties
    html = screen('Commencez par votre plan', 'Chaque partie aura ensuite son texte, que tout le groupe peut lire.',
      `<p class="tw-go"><button type="button" class="btn btn-primary btn-lg" onclick="setView('these')">Faire notre plan</button></p>`);
  } else {
    html = screen('Où écrivez-vous ensemble&nbsp;?', 'Continuez d\'écrire où vous en avez l\'habitude : le Journal suit.',
      `<div class="ob-paths">${path('link', 'openDocxModal()', 'Dans un document commun', 'Collez son lien. Avec Google Docs ou Dropbox, les pages de chaque partie se comptent toutes seules.')}${path('pencil', 'writeTogether()', teamWrote(state) ? 'Reprendre nos textes ici' : 'Ici, dans le Journal', 'Chaque partie a son texte : tout le monde le lit, une personne y écrit à la fois, et les pages se comptent toutes seules.')}${path('users', 'setView(\'these\')', 'Chaque personne de son côté', 'Vos pages se notent d\'un geste, dans le plan.')}</div>`);
  }
  html = typo(html);
  if (root._team !== html || !root.firstChild) { root.innerHTML = html; root._team = html; }
}

/** Le groupe écrit désormais dans le Journal : chaque partie a son texte. Les pages déjà comptées restent ; un document relié n'est plus relu. */
function writeTogether() {
  if (!requireReady() || !state.group) return;
  const doc = mainDoc();
  if (doc && !confirm(`Écrire dans le Journal, pour tout le groupe ?\n\n${doc.read ? `« ${trunc(doc.name, 60)} » ne sera plus relu. ` : ''}Les pages déjà comptées restent.`)) return;
  const snap = snapshotState();
  state.writer.on = true;
  state.writer.asked = true;
  sourceMoved();
  saveNow();
  render();
  if (doc) toast('Notre groupe écrit maintenant dans le Journal.', 'success', { undo: true, action: { label: 'Annuler', fn: () => restoreSnapshot(snap, 'C\'est annulé.') } });
}

/** L'onglet « Écrire », ouvert, suit l'état de l'appli : plan renommé, réglage changé ailleurs, groupe qui se met à écrire ici, ou qui écrit désormais autre part. */
function followWriter() {
  if (!state.group || teamWrites()) {
    if (_writer) _writer.refresh();
    else if (state.group && !_writerLoad) openWriter(false);
  } else if (_writer) {
    // Ce que l'on tapait part d'abord ; l'éditeur laisse ensuite la place
    if (!_writerEnd) {
      toast('Notre groupe écrit maintenant ailleurs. Les textes écrits ici sont gardés.', '', { key: 'wr-src', duration: 9000 });
      _writerEnd = endWriter().finally(() => { _writerEnd = null; if (_view === 'write' && state.group) followWriter(); });
    }
  } else { if (_writerLoad) dropWriter(); renderTeamWrite(); }
}
/** L'éditeur se ferme, et celui qu'on attendait encore ne s'installera pas. */
function dropWriter() {
  _writerTurn++;
  if (_writer) { try { _writer.destroy(); } catch (e) { console.warn('Éditeur :', e); } }
  _writer = null;
  _writerFor = '';
  _writerLoad = null;
}
/** Le même, une fois le texte ouvert enregistré et les envois en route arrivés (l'un d'eux recréerait un texte juste après sa suppression). */
async function endWriter() {
  const w = _writer;
  if (w) await w.closing(4000).catch(() => {});
  if (_writer === w) dropWriter();
}
/** Le compte ou le projet change : l'éditeur du précédent disparaît avec ses réglages. */
function resetWriter() {
  dropWriter();
  _texts = null;
  _images = null;
  if (_team) _team.load.then(({ texts }) => texts.pens.stop(), () => {});
  _team = null;
  if (_zotero) _zotero.load.then(z => z.close(), () => {});
  _zotero = null;
  clearTimeout(_writerRender);
  document.body.classList.remove('view-write', 'wr-focus', 'wr-open');
  const root = document.getElementById('viewWrite');
  if (root) root.innerHTML = '';
}

function writerRenderSoon() {
  clearTimeout(_writerRender);
  _writerRender = setTimeout(() => { if (_loaded) render(); }, 350);
}

/**
 * Les pages d'un texte reviennent aux parties dont il contient les passages, où que le plan les range aujourd'hui
 * (parts : Map(partie → pages)) ; sans parties, à son chapitre. moved : elles changent de place, personne n'a rien écrit.
 */
function writerPages(chId, parts, total, moved = false) {
  if (total > 0) writerBegun(chId);
  const before = pagesByLeaf();
  let changed = false;
  for (const [id, pages] of parts || [[chId, total]]) {
    const at = Plan.find(state.chapters, id);
    if (!at || (!at.ss && at.ch.subsections.length)) continue;         // retirée entre-temps ; ou découpée, et ce sont ses morceaux qui comptent
    const x = at.ss || at.ch;
    const v = Math.max(0, tenth(pages + (state.writer.off[id] || 0)));
    if ((x.writtenPages || 0) !== v) { x.writtenPages = v; changed = true; }
  }
  if (!changed) return;
  if (!moved) followGrowth(before);
  saveDebounced();
  writerRenderSoon();
}

/**
 * Au moment où l'éditeur prend un chapitre en compte. keep : ce qui était noté au plan (écrit ailleurs, avant) reste
 * acquis et le texte de l'éditeur s'y ajoute ; sinon plus rien n'est gardé, le texte est tout le chapitre.
 * unasked : la personne ne l'a pas dit elle-même. Si le texte finit par faire autant, on lui demandera si c'est le même (twiceNoted).
 */
function writerKeepPages(chId, keep, unasked = false) {
  const ch = findCh(chId);
  if (!ch) return;
  const { off, twin, moves } = state.writer;
  const set = (id, pages) => {
    const v = Math.max(0, Math.round((Number(pages) || 0) * 10) / 10);
    off[id] = keep ? v : 0;            // zéro plutôt qu'effacer : l'enregistrement en fusion garderait l'ancienne valeur dans le compte
    twin[id] = keep && unasked && v > 0 ? [0, v, todayKey()] : 0;
  };
  if (off[ch.id]) off[ch.id] = 0;
  for (const part of Plan.partsIn(state.chapters, moves, chId)) set(part.id, part.writtenPages);     // celles dont le passage est ici aujourd'hui
  if (!ch.subsections.length) set(ch.id, ch.writtenPages);
  saveDebounced();
}

/** Le journal du jour suit l'éditeur : pages écrites (coupes déduites), retravaillées, coupées. Des écarts, positifs ou non. */
function writerCredit(net, reworked, cut, on, id) {
  const day = isDayKey(on) ? on : todayKey();
  if (net) addActivity(net, day);
  if (net && state.group) noteOn(state, id, net, day);
  wrotePart(state, day, id, net + cut);
  for (const [field, v] of [['rework', reworked], ['cuts', cut]]) {
    if (!v) continue;
    if (!state.trackedSince || day < state.trackedSince) state.trackedSince = day;
    const next = Math.max(0, Math.round(((Number(state[field][day]) || 0) + v) * 100) / 100);
    state[field][day] = next;           // zéro compris (enregistrement en fusion)
  }
  saveDebounced();
  writerRenderSoon();
}

/** Un moment d'écriture [a, b] (millisecondes) entre au journal, au jour où il compte (daysOf, dans chrono.js). */
function creditTime(a, b) {
  let changed = false;
  for (const [day, from, to] of daysOf(a, b, state.chrono)) {
    const list = timeFit(timeAdd(state.time[day], from, to));
    if (list.length && JSON.stringify(list) !== JSON.stringify(state.time[day] || [])) { state.time[day] = list; changed = true; }
  }
  return changed;
}

/** Le même, depuis l'éditeur : enregistré dans la foulée. */
function addWritingTime(a, b) {
  const changed = creditTime(a, b);
  if (changed) { scheduleJournalRender(); saveDebounced(); }
  return changed;
}

/** Il y a désormais quelque chose dans le chapitre ouvert d'office : c'est le premier du plan, comme un autre. */
function writerBegun(chId) {
  const ch = findCh(chId);
  if (!ch || !ch.auto) return;
  delete ch.auto;
  saveNow();
  writerRenderSoon();
}

/** Une partie venue d'un import qui ne demande rien de plus (sommaire, bibliographie) : son objectif est ce qu'elle contient déjà. */
function writerAim(id, pages) {
  const ch = findCh(id);
  if (!ch) return;
  ch.targetPages = Math.max(1, Math.ceil(pages - 0.05));
  saveNow();
  writerRenderSoon();
}

/** Des textes importés dans un plan encore vide : leurs objectifs partagent un total plausible, à la mesure de chacun. */
function writerAims(ids) {
  const list = ids.map(findCh).filter(Boolean);
  if (!list.length || list.length !== state.chapters.length) return;
  const pages = list.map(ch => chapterStats(ch).wP);
  const sum = pages.reduce((a, b) => a + b, 0);
  const each = sum / list.length || 1;
  const shares = distribute(likelyTotal(state.workType, sum), list.map((ch, i) => (pages[i] + each) * partWeight(ch.title)));
  list.forEach((ch, i) => { if (!ch.subsections.length) ch.targetPages = Math.max(1, shares[i], Math.ceil(pages[i])); });
  saveNow();
  writerRenderSoon();
}

/**
 * Un chapitre créé depuis l'éditeur. id : celui d'un texte resté sans chapitre, pour le lui rendre ; first : en tête du
 * plan ; auto : ouvert d'office pour qu'on puisse écrire tout de suite. Tant que rien n'y est écrit, le plan est vide.
 */
/** Les pages prévues d'un chapitre de plus : la moyenne des autres, sinon la longueur courante pour ce type d'écrit. */
const likelyPages = () => avgTarget(state.chapters.map(c => chapterStats(c).tP), likelyChapter(state.workType));
/** Que des textes ouverts dans l'éditeur, leurs pages jamais retouchées : personne n'a encore choisi de total, le plan s'allonge avec eux. */
const noTotalYet = () => planBlank() || state.chapters.every(c => c.autoT && !c.subsections.length);
/** Ce qu'on propose à un nouveau texte : sa part du total choisi, dans la limite de ce que les autres ont encore à écrire. */
function nextPages() {
  const { total } = totals();
  const room = total - leastIn(state.chapters);
  return noTotalYet() || room < 1 ? likelyPages() : Math.max(1, Math.round(Math.min(total / (state.chapters.length + 1), room)));
}

/** pages : celles d'un « Nouveau texte ». Un total déjà choisi ne bouge pas pour lui : il prend sur ce qui reste à écrire, et le message propose de viser plus. */
function writerAddChapter(title, id, first = false, auto = false, pages = 0) {
  const t = String(title || '').trim().slice(0, 300);
  if (!t) return null;
  const wanted = cleanId(id);
  const taken = wanted && (findCh(wanted) || state.chapters.some(c => c.subsections.some(x => x.id === wanted)));
  const { gone, off, own } = state.writer;
  const back = wanted && !taken ? gone[wanted] : null;                 // retiré du plan, il y revient : ses pages prévues, celles qu'on y avait notées, sa place
  const ch = {
    id: wanted && !taken ? wanted : uid(), title: t, expanded: true,
    targetPages: pages > 0 ? Math.min(999, Math.round(pages)) : back ? back[0] : likelyPages(), writtenPages: back ? back[1] : 0, subsections: [],
  };
  if (back) {
    if (back[3]) { own[ch.id] = true; off[ch.id] = back[1]; }
    gone[ch.id] = 0;
  }
  const open = noTotalYet();
  const goal = pages > 0 && !open ? Plan.totalOf(state.chapters) : 0;
  // Le nombre proposé est sa part du total choisi : les autres lui font de la place. Un autre nombre, ou un écrit de groupe : il s'ajoute au total
  const share = goal > 0 && !state.group && goal - leastIn(state.chapters) >= 1 && pages === nextPages();
  if (open && (auto || pages > 0)) for (const c of [ch, ...state.chapters]) c.autoT = true;
  if (auto) ch.auto = true;
  else for (const c of state.chapters) delete c.auto;        // le plan commence : celui d'avant en fait partie
  state.chapters.splice(first ? 0 : back ? back[2] : state.chapters.length, 0, ch);
  if (goal > 0) {
    const aims = list => new Map(leavesOf(list).map(x => [x.id, x.targetPages || 0]));
    const grown = totals().total;
    const less = JSON.parse(JSON.stringify(state.chapters));
    holdTotal(less, goal, [ch.id]);
    const [all, held] = [aims(state.chapters), aims(less)];
    if (share) for (const x of leavesOf(state.chapters)) x.targetPages = held.get(x.id);
    const { total } = totals();
    // Une fois le texte ouvert, sans quoi le message recouvrirait la question posée en haut de la première feuille (toast)
    setTimeout(() => toast(`« ${trunc(t, 44)} » est maintenant dans votre plan. ${share ? `Votre objectif reste ${fmtInt(total)}\u00A0${pageWord(total)}, vos autres parties en prévoient un peu moins.`
      : `Votre objectif passe de ${fmtInt(goal)} à ${fmtInt(total)}\u00A0${pageWord(total)}.`}`, '',
      { key: 'wr-new', duration: 9000, action: state.group ? null : share ? { label: `Viser ${fmtInt(grown)} pages`, fn: () => docxAim(all, grown) } : { label: `Garder ${fmtInt(goal)} pages`, fn: () => docxAim(held, goal) } }), 700);
  }
  saveNow();
  writerRenderSoon();
  return ch.id;
}

function writerRenameChapter(id, title) {
  const ch = findCh(id);
  const t = String(title || '').trim().slice(0, 300);
  if (!ch || !t || t === ch.title) return false;
  ch.title = t;
  delete ch.auto;
  saveNow();
  writerRenderSoon();
  return true;
}

/** Les textes de l'éditeur et leurs images, pour la sauvegarde : { texts: { idChapitre: { title, doc } }, images: { id: … } }. */
async function textsBackup() {
  if (_writer) await _writer.flush();
  const [texts, images] = await Promise.all([textsStore(), imagesStore()]);
  if (state.writer.store === 'account' && navigator.onLine !== false) await withTimeout(texts.sync(), 8000).catch(() => {});
  return gather({ texts, images });
}
/** Un groupe a-t-il écrit dans le Journal ? Chaque partie y a alors son texte, gardé avec lui. */
const teamWrote = s => s.writer.on === true || s.writer.asked;
/**
 * La copie d'un groupe, pour moi : son plan et ses pages, et ses textes avec leurs images s'il en a (texts, images, comme dans une sauvegarde).
 * sure : avec ses tout derniers mots, ou une erreur s'il ne répond pas ; sinon, ce que cet appareil en a.
 */
async function copyOf(s, sure = false) {
  const bare = Groupe.soloOf(s);
  if (!teamWrote(s)) return bare;
  const { id } = s.group;
  if (_writer && id === _proj) await _writer.closing(4000).catch(() => {});
  const stores = await storesOf(id);
  if (sure) await withTimeout(stores.texts.sync(), 20000);
  else if (partage.has(id) && navigator.onLine !== false) await withTimeout(stores.texts.sync(), 8000).catch(() => {});
  const kept = await gather(stores);
  const { on, asked, own, off, moves } = s.writer;
  return Object.keys(kept.texts).length ? { ...bare, writer: { ...bare.writer, on, asked, own, off, moves }, ...kept } : bare;
}
/** Les textes d'un de mes projets, pour un groupe qui en naît : ceux de ces parties (ids), leurs images et les réglages d'écriture ; null s'il n'y en a pas. sure : avec ce qu'un autre appareil en a écrit. */
async function textsFor(s, ids, sure = false) {
  if (_writer) await _writer.flush();
  const [texts, images] = await Promise.all([textsStore(), imagesStore()]);
  if (sure && state.writer.store === 'account' && navigator.onLine !== false) await withTimeout(texts.sync(), 8000).catch(() => {});
  const kept = await gather({ texts, images }, ids);
  const { store: _s, dev: _d, typo: _t, ...writer } = s.writer;      // où l'on garde ses textes et ses habitudes de frappe : à soi, pas au groupe
  return Object.keys(kept.texts).length ? { ...kept, writer: { ...JSON.parse(JSON.stringify(writer)), on: true, asked: true } } : null;
}
/** Le groupe les reçoit : tout le monde pourra les lire, et le projet garde les siens. Rien n'y est compté comme écrit aujourd'hui. */
async function giveTexts(id, me, { texts: map, images: pics }) {
  const left = {};
  let full = false;
  try {
    const [{ texts, images }, P] = await Promise.all([state.group && state.group.id === id ? teamStores() : groupStores(id, me), import('./paper.js')]);
    await images.restore(pics);
    for (const [ch, t] of Object.entries(map)) {
      const doc = P.cleanDoc(t.doc);
      const c = P.count(doc);
      let said = '';
      if (await texts.pens.take(ch) === 'mine') {
        await texts.save(ch, { doc, w: c.words, c: c.chars, title: t.title });
        await texts.patch(ch, r => ({ base: null, tr: r.at }));
        said = await texts.push(ch);
        const rec = await texts.load(ch);
        if (said === 'saved') await texts.pens.drop(ch, { rev: rec.have || 0, w: rec.w });
      }
      if (said !== 'saved') left[ch] = t;
    }
    full = await images.sync() === 'full';
    if (_writer && state.group && state.group.id === id) await _writer.reload();
  } catch (e) { console.error('Textes donnés au groupe :', e); Object.assign(left, map); }
  const n = Object.keys(left).length;
  if (n) {
    toast(`${n > 1 ? `${n} textes n'ont` : 'Un texte n\'a'} pas pu rejoindre le groupe. ${n > 1 ? 'Ils restent' : 'Il reste'} dans votre projet.`, 'warn', { key: 'donner', duration: 20000,
      action: { label: 'Réessayer', fn: () => giveTexts(id, me, { texts: left, images: pics }) } });
  } else if (full) toast('Certaines images sont trop lourdes pour le groupe. Elles restent dans votre projet.', 'warn', { key: 'donner', duration: 9000 });
}
/** Les textes d'une réserve et leurs images, comme les garde une sauvegarde. only : ceux-là seulement. */
async function gather({ texts, images }, only = null) {
  const P = await import('./paper.js');
  const out = {};
  const pics = [];
  for (const [id, rec] of await texts.all()) {
    if (only && !only.includes(id)) continue;
    const ids = P.imagesOf(rec.doc);
    if (rec.w > 0 || ids.length) { out[id] = { title: rec.title || '', doc: rec.doc }; pics.push(...ids); }
  }
  return { texts: out, images: await images.dump(pics) };
}

/** Des textes entrent dans mes textes ; ce qu'ils remplacent est gardé dans les versions. Rend combien ont changé quelque chose. */
async function putTexts(map, pics) {
  const [texts, images, P] = await Promise.all([textsStore(), imagesStore(), import('./paper.js')]);
  if (!state.writer.store) {                      // les tout premiers : ils vont dans le compte, comme quand on commence à écrire
    Object.assign(state.writer, { store: 'account', dev: deviceId() });
    saveNow();
    images.setMode('account');
    await texts.setMode('account');
  }
  if (_writer) await _writer.flush();
  await images.restore(pics);
  const some = r => !!r && (r.w > 0 || P.imagesOf(r.doc).length > 0);
  let n = 0;
  let reach = texts.mode === 'account' && navigator.onLine !== false;     // le compte répond-il ?
  for (const [id, t] of Object.entries(map).slice(0, 500)) {
    if (!id || cleanId(id) !== id || !isObj(t)) continue;
    const doc = P.cleanDoc(t.doc);
    const c = P.count(doc);
    if (!some({ w: c.words, doc })) continue;
    // Le compte a peut-être un texte que cet appareil n'a jamais vu : on le reprend d'abord, pour qu'il aille lui
    // aussi dans l'historique au lieu d'être écrasé
    const known = reach ? await texts.refresh(id) : null;
    if (!known) reach = false;                  // pas de réponse : inutile d'attendre autant pour chaque chapitre
    const old = await texts.load(id);
    // Déjà le bon texte. S'il vient d'arriver du compte (le chapitre était vide ici), l'écran doit le montrer aussi
    if (old && JSON.stringify(old.doc) === JSON.stringify(doc)) { if (known && /^(first|remote|took)$/.test(known.kind)) n++; continue; }
    if (some(old)) await texts.snapshot(id, 'import');
    await texts.save(id, { doc, w: c.words, c: c.chars, title: typeof t.title === 'string' ? t.title : '' });
    await texts.patch(id, { base: null });      // rien de tout cela n'a été écrit aujourd'hui
    if (known) texts.push(id).catch(e => console.warn('Textes : envoi au compte', e));   // sinon, à la prochaine ouverture de l'éditeur
    n++;
  }
  if (n && reach) images.sync().catch(e => console.warn('Images : envoi au compte', e));
  if (n && _writer && !state.group) await _writer.reload();
  return n;
}
/** Les textes d'une sauvegarde reviennent dans l'éditeur. */
async function restoreTexts(map, pics) {
  try {
    const n = await putTexts(map, pics);
    if (n) toast(`${n} texte${n > 1 ? 's' : ''} de l'éditeur ${n > 1 ? 'restaurés' : 'restauré'} avec la sauvegarde.`, 'success');
  } catch (e) {
    console.error('Textes de la sauvegarde :', e);
    toast(NO_TEXTS, 'warn', { duration: 9000 });
  }
}

/** Suppression du compte : les textes de l'éditeur, leurs images et la bibliothèque Zotero avec sa clé partent aussi, dans le compte et sur cet appareil. */
async function wipeTexts() {
  await endWriter();
  const stores = await Promise.all([textsStore(), imagesStore(), zoteroStore()]);
  await Promise.all(stores.map(s => s.wipeCloud()));
  await Promise.all(stores.map(s => s.wipeLocal()));
}

/** Ce que je montre à la promo : des chiffres, jamais le contenu. */
function publicStats() {
  const t = totalsOf(shownProject().s.chapters);
  const today = todayKey();
  const pct = percent(t.written, t.total);
  // Les mêmes chiffres que sur mon tableau de bord : pages écrites cette semaine, journées de travail
  // (tous projets confondus : la semaine et la régularité sont celles de la personne)
  const away = state.elsewhere ? state.elsewhere.days : {};
  const there = Object.keys(away).filter(k => k >= mondayOf(today) && k <= today).reduce((n, k) => n + away[k].w, 0);
  const me = mine();                       // dans un écrit de groupe, les pages de mes parties, pas celles des autres
  const weekPages = clamp(Math.round((writtenWeek(me, today) + there) * 10) / 10, 0, 300);
  const heat = {};
  const from = addDays(mondayOf(today), -7 * 11);
  for (const k of new Set([...Object.keys(me.activity), ...Object.keys(state.rework), ...Object.keys(away)])) {
    const v = k >= from && k <= today ? workedOn(me, k) + (away[k] ? away[k].x : 0) : 0;
    if (v > 0) heat[k] = Math.min(99, Math.round(v * 10) / 10);
  }
  const todayPages = clamp(Math.round((writtenOn(me, today) + (away[today] ? away[today].w : 0)) * 10) / 10, 0, 300);
  return { pct, weekPages, todayPages, streak: streak(me, today).count, heat };
}

const promo = createPromo({
  db,
  user: () => currentUser,
  api: { url: 'https://firestore.googleapis.com/v1', root: `projects/${firebaseConfig.projectId}/databases/(default)/documents` },
  stats: publicStats,
  kind: () => workOf(shownProject().s.workType),
  asks: () => !state.workType && planBlank(), setKind: setWork,
  visible: () => _view === 'promo',
  setView: v => { if (_view !== v) setView(v); },
  heatmap: (heat, weeks) => heatmapHTML(heat, weeks),
  ui: { esc, fmt1, relDay, setText, setHTML, toast, announce, unsay, openModal, closeModal, icon, download: downloadBlob },
  chrono: {
    room: () => (state.chrono && state.chrono.room) || null,
    busy: () => !!(state.chrono && state.chrono.at) || (_view === 'write' && document.body.classList.contains('wr-open')),
    enter: room => defis.enter(room),
    exit: () => defis.exit(),
    // Où l'on écrit : dans l'éditeur, ou dans le document suivi
    text() {
      if (state.chrono && state.chrono.where !== 'ici') { const d = trackedDoc(); return d && { label: state.group ? 'Ouvrir notre document' : 'Ouvrir mon document', icon: 'external', go: d.go }; }
      const open = _view === 'write' && document.body.classList.contains('wr-open');
      return { label: open ? 'Revenir à mon texte' : 'Ouvrir mon texte', icon: 'pencil', go: () => { if (!open) setView('write', true); } };
    },
    habits: () => ({ time: state.sessionsOn ? state.sessionTime : '09:00', goal: state.daily.on ? goalOf(state, todayKey()) : 0 }),
    log: fin => defis.pagesLeft(fin),
    pages: day => writtenOn(mine(), day),
    told: () => (_view === 'write' && document.body.classList.contains('wr-open')) || promoLineSeen(),
    canNotify: () => defis.canNotify(), askNotify: () => defis.askNotify(), notify: (text, tag, go, on) => defis.notify(text, tag, go, on),
  },
  // La promo n'apparaît que si elle est ouverte (règles de sécurité en place)
  onChange(available, member, canShare) {
    document.getElementById('viewTabs').classList.toggle('hidden', !available);
    document.getElementById('tabPromo').classList.toggle('hidden', !available);
    document.getElementById('logShareRow').classList.toggle('hidden', !(available && canShare));
    if (!available && _view === 'promo') setView('these');
    else if (available && _view === 'these' && location.hash === VIEW_HASH.promo) goPlace(VIEW_HASH.promo);
    if (_view === 'agenda') defis.render();      // « Le dire à la promo » n'attend que sa réponse
  },
  onLine() { renderPromoLine(); defis.over(); if (_view === 'agenda') agenda.render(); },      // la fin d'un salon se lit aussi dans l'éditeur, mes rendez-vous d'écriture dans le calendrier
});

function onStatsChanged() { promo.publishSoon(); }

// Démarrage hors ligne : on redemande si la promo est ouverte dès que la connexion revient
window.addEventListener('online', () => { if (currentUser && _loaded && promo.isUnknown()) promo.init(); });

/* ============================================================
   MON BILAN — une page pour faire le point : à lire ici, à imprimer, à envoyer
   Ce que veut savoir la personne qui le reçoit, dans l'ordre où elle le lit : où en est le texte, à quel rythme il s'écrit
   et celui qu'il faudrait, ce qui s'est écrit depuis la dernière fois, ce qui attend sa lecture, la question du moment, le
   plan. Une seule unité, aucun verdict : chacun conclut. L'écran, la feuille et le message disent la même chose.
============================================================ */
/** Le nom de la personne : celui qu'elle a donné, sinon celui de son compte. Jamais son adresse. */
function authorName() {
  const name = state.author !== null ? state.author : (currentUser && currentUser.displayName) || '';
  return name.includes('@') ? '' : name.trim();
}

/** Qui signe cet écrit : la personne ou, dans un groupe, tous ses prénoms. */
const signNames = () => (state.group ? Groupe.sayNames(Groupe.placesOf(state.group.m).map(u => Groupe.nameOf(state.group.m, u))) : authorName());

/** Les semaines en toutes lettres : « 2,3 sur 12 » se lirait comme une note. */
const SPELLED = ['', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize',
  'dix-sept', 'dix-huit', 'dix-neuf', 'vingt', 'vingt et une', 'vingt-deux', 'vingt-trois', 'vingt-quatre', 'vingt-cinq', 'vingt-six'];

/**
 * « Il en faut 3,7 par semaine : 3,8 ces quatre dernières semaines, 2,3 sur douze. » Les nombres du tableau de bord, côte à côte.
 * Tant que le Journal n'a pas de rythme à annoncer là-bas, il n'en annonce pas ici ; quand tout est écrit, plus besoin d'en dire un.
 * Les derniers jours : « Il reste 6,5 pages, à finir pour le 6 janvier. »
 */
function paceWords(fc) {
  if (state.group || fc.status === 'done' || !fc.total) return '';      // le bilan d'un groupe dit ce qui est écrit et par qui, pas à quelle vitesse
  const p = fc.pace;
  const last = lastDays(fc);
  if (last) return `Il reste ${fmt1(last.n)}\u00A0${pageWord(last.n)}, à finir ${last.by}.`;
  const rate = v => (v > 0 && v < 0.05 ? 'moins de 0,1' : fmt1(v));
  const weeks = Math.round(p.weeks);
  const said = [];
  const month = p.tracked >= 28 && (p.basis === 'average' || (p.basis === 'recent' && weeks > 4)) ? p.month : null;
  if (month) said.push([month.rate, `ces quatre dernières semaines${month.days < 28 ? ' hors pauses' : ''}`]);
  if (p.basis === 'average') said.push([fc.velocity, `en moyenne depuis le ${formatDateFr(state.startDate)}`]);
  else if (p.basis === 'recent') said.push([fc.velocity, month ? `sur ${SPELLED[weeks] || weeks}` : `en moyenne sur ${SPELLED[weeks] || weeks} semaines`]);
  const words = said.map(([v, over], i) => `${rate(v)}${fc.need || i ? '' : `\u00A0${pageWord(v)} par semaine`} ${over}`).join(', ');
  if (!fc.need) return words && `${capFirst(words)}.`;
  return `Il en faut ${rate(fc.need)} par semaine${words && ` : ${words}`}.`;
}

/** Ce qui s'est écrit et coupé d'un jour à l'autre, et comment le dire : « 19,3 pages écrites, 12,8 coupées » ; '' s'il n'y a rien à en dire. */
function workFrom(from, to) {
  let wrote = 0, cut = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) { wrote += writtenOn(state, d); cut += cutOn(state, d); }
  const said = [[wrote, 'écrite'], [cut, 'coupée']].filter(([n]) => n >= 0.05)
    .map(([n, word], i) => `${fmt1(n)}${i ? '' : `\u00A0${pageWord(n)}`} ${word}${tenth(n) >= 2 ? 's' : ''}`).join(', ');
  return { wrote, cut, said };
}

/** Ce que dit le bilan. mine : à l'écran, pour soi (« Chez la direction ») ; sinon, pour qui le reçoit (« Chez vous »). */
function reportFacts(mine = false) {
  const today = todayKey();
  const w = W();
  const { total, written } = totals();
  const pages = n => `${fmt1(n)}\u00A0${pageWord(n)}`;
  const title = state.documentTitle || w.my;
  const due = !state.deadline ? '' : state.deadlineMonth ? `, ${w.dl.aimed.toLowerCase()} en ${fmtMonthYear(state.deadline)}` : `, ${w.dl.on} ${formatDateFr(state.deadline)}`;
  const fc = foresee({ total, written }, today);
  const reader = mine ? w.reader.sentLabel : w.reader.youLabel;
  const away = new Map();                   // envoyés en relecture : jour → chapitres
  // À plusieurs : les prénoms en tête ; à côté d'une partie, seulement si on le demande, et jamais à côté d'un nombre
  const team = state.group;
  const named = !!team && !!(document.getElementById('rpWho') || {}).checked;
  const parts = state.chapters.map(ch => {
    const { wP, tP } = chapterStats(ch);
    const some = wP >= 0.05;
    if (team) {
      const { review } = Groupe.sheetOf(state, ch.id, today);
      const who = named ? Groupe.namesOn(state, ch.id) : '';
      return { title: who ? `${ch.title} (${who})` : ch.title, some, status: review === 'ok' ? 'relu' : review ? 'à relire' : '',
        pages: some ? `${pages(wP)}${tP > 0 && !review ? ` sur ${fmt1(tP)}` : ''}` : review ? 'écrit' : `${tP > 0 ? `${pages(tP)} ` : ''}à écrire` };
    }
    if (ch.review === 'sent') away.set(ch.reviewDate || '', [...(away.get(ch.reviewDate || '') || []), `${ch.title}${some ? ` (${pages(wP)})` : ''}`]);
    return {
      title: ch.title, some,
      status: ch.review === 'ok' ? 'validé' : ch.review === 'revise' ? 'à corriger' : ch.review === 'sent' ? reader.toLowerCase() : '',
      // Un chapitre validé n'a plus d'objectif : ses pages, et rien d'autre
      pages: ch.review === 'ok' ? (some ? pages(wP) : '') : some ? `${pages(wP)}${tP > 0 ? ` sur ${fmt1(tP)}` : ''}` : `${tP > 0 ? `${pages(tP)} ` : ''}à écrire`,
    };
  });
  // Le même jour, un second envoi ne fait pas un nouveau point : on compte toujours depuis celui d'avant
  const { report } = state;
  const last = report.at && report.at < today ? { at: report.at, pages: report.pages } : report.prevAt && report.prevAt < today ? { at: report.prevAt, pages: report.prevPages } : null;
  const more = last ? tenth(written - last.pages) : 0;
  const field = document.getElementById('rpAsk');
  const since = addDays(today, -30);
  // Le premier bilan n'a pas de point précédent : il part du mois écoulé, ou du premier jour suivi. Les pages coupées sont du travail, elles se disent
  const from = state.trackedSince && state.trackedSince > since ? state.trackedSince : since;
  const month = last || team ? '' : workFrom(from, today).said;
  // Aux suivants, ce qui a été coupé explique l'écart : « 7 pages (18 écrites, 11 coupées) », quand les jours font bien ce compte
  const both = last && !team ? [addDays(last.at, 1), last.at].map(d => workFrom(d, today)).find(x => x.cut >= 0.05 && Math.abs(x.wrote - x.cut - more) < 0.15) : null;
  return {
    title, parts, name: signNames(),
    at: `Point au ${formatDateFr(today)}${due}`,
    file: `Point du ${formatDateFr(today)}, ${title}`,
    count: [fmt1(written), total > 0 ? `${pageWord(written)} sur ${fmt1(total)}` : writtenLabel(written)],
    lines: [
      // Sans dire pourquoi : cela ne regarde pas toujours la personne qui le reçoit
      fc.pause && fc.status !== 'done' && `En pause jusqu'au ${sayDate(fc.pause.to, today)}.`,
      paceWords(fc),
      last && `Depuis le dernier point (${sayDate(last.at, today)}) : ${more > 0 ? pages(more) : more < 0 ? `${pages(-more)} de moins` : 'le même nombre de pages'}${both ? ` (${both.said.replace(/\u00A0pages?/, '')})` : ''}.`,
      month && from < today && `${from === since ? 'Ces trente derniers jours' : `Depuis le ${sayDate(from, today)}`} : ${month}.`,
      ...[...away].map(([day, list]) => `${reader}${day ? ` depuis le ${sayDate(day, today)}` : ''} : ${list.length > 1 ? `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}` : list[0]}.`),
    ].filter(Boolean),
    ask: (field ? field.value : report.ask).trim(),
    notes: team ? [] : Object.keys(state.journal).filter(k => k >= since && k <= today).sort().reverse().flatMap(k => state.journal[k].filter(e => e.n).map(e => [k, e.n])).slice(0, 25),
  };
}

function openReport() {
  if (!requireReady()) return;
  // La question imprimée un autre jour a fait son temps
  if (state.report.asked && state.report.asked < todayKey()) Object.assign(state.report, { ask: '', asked: '' });
  const r = reportFacts(true);
  const text = s => esc(typo(s));
  setHTML('bilanBody', `${state.group ? `<p class="rp-at">${esc(r.name)}</p>` : `
    <label class="form-label" for="rpName">Votre nom <span class="opt">(facultatif)</span></label>
    <input type="text" class="form-control" id="rpName" value="${esc(r.name)}" maxlength="80" autocomplete="name" oninput="reportKeep('name', this.value)">`}
    <p class="rp-title">${esc(r.title)}</p>
    <p class="rp-at">${text(r.at)}</p>
    <p class="rp-count"><b>${r.count[0]}</b> ${text(r.count[1])}</p>
    ${r.lines.map(t => `<p class="rp-line">${text(t)}</p>`).join('\n')}
    <label class="form-label" for="rpAsk">${askLabel()} <span class="opt">(facultatif)</span></label>
    <textarea class="form-control" id="rpAsk" rows="2" maxlength="600" placeholder="Une question, un rendez-vous à demander…" oninput="reportKeep('ask', this.value)">${esc(state.report.ask)}</textarea>
    ${r.parts.length ? `<h3 class="rp-h">${W().plan}</h3>${state.group ? '<label class="check-row rp-join"><input type="checkbox" id="rpWho" onchange="reportWho()"> <span>Dire qui s\'occupe de chaque partie</span></label>' : ''}<ul class="rp-parts" id="rpParts">${reportParts(r)}</ul>` : ''}
    ${r.notes.length ? `<label class="check-row rp-join"><input type="checkbox" id="rpNotes"> <span>Joindre mes notes du mois</span></label>
    <ul class="rp-notes">${r.notes.map(([k, n]) => `<li><small>${esc(relDay(k))}</small>${esc(n)}</li>`).join('')}</ul>` : ''}`);
  const send = canSendText();
  setHTML('blSend', `${icon(send ? 'send' : 'copy', 'ic ic-sm')}${send ? 'Envoyer' : 'Copier'}`);
  openModal('bilanModal');
}
const askLabel = () => (state.group ? 'Notre question' : 'Ma question');
const reportParts = r => r.parts.map(p => `<li${p.some ? '' : ' class="is-none"'}><span>${esc(p.title)}</span><b>${esc(typo(p.pages))}</b>${p.status ? `<small>${esc(capFirst(p.status))}</small>` : ''}</li>`).join('');
/** Avec ou sans les prénoms : la liste se lit telle qu'elle partira. */
function reportWho() { setHTML('rpParts', reportParts(reportFacts(true))); }
/** Un téléphone a son menu d'envoi ; ailleurs, le bilan se copie. */
const canSendText = () => !!navigator.share && window.matchMedia('(pointer: coarse)').matches;
/** Les notes sont pour soi : elles ne partent que si la case est cochée, et elle se décoche d'elle-même à chaque ouverture. */
const withNotes = r => (r.notes.length && (document.getElementById('rpNotes') || {}).checked ? r.notes : []);

/** Le nom et la question se gardent à la frappe : refermer la fenêtre n'efface rien. */
function reportKeep(what, v) {
  if (what === 'name') state.author = v.slice(0, 80);
  else Object.assign(state.report, { ask: v.slice(0, 600), asked: '' });
  saveDebounced();
}

/** Le bilan est parti : le suivant dira ce qui s'est écrit depuis, et la question ne servira pas deux fois. Imprimée, elle reste jusqu'au lendemain. */
function reportGone(printed = false) {
  const { report } = state;
  const today = todayKey();
  if (report.at !== today) Object.assign(report, { prevAt: report.at, prevPages: report.pages });
  Object.assign(report, { at: today, pages: writtenPages() }, printed ? { asked: report.ask ? today : '' } : { ask: '', asked: '' });
  saveDebounced();
}

/** Le bilan en quelques lignes, à coller dans un message. */
function reportText(r) {
  const notes = withNotes(r);
  return [
    ...(r.name ? [r.name] : []), r.title, r.at, '',
    `${r.count.join(' ')}.`, ...r.lines,
    ...(r.ask ? ['', `${askLabel()} : ${r.ask}`] : []),
    ...(r.parts.length ? ['', W().plan, ...r.parts.map(p => `${p.title} : ${(p.status === 'validé' ? [p.status, p.pages] : [p.pages, p.status]).filter(Boolean).join(', ')}`)] : []),
    ...(notes.length ? ['', 'Mes notes du mois', ...notes.map(([k, n]) => `${sayDate(k, todayKey())} : ${n}`)] : []),
  ].map(typo).join('\n');
}
async function sendReport() {
  const r = reportFacts();
  const text = reportText(r);
  if (canSendText()) {
    try { await navigator.share({ title: r.file, text }); reportGone(); return; } catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); reportGone(); toast('Bilan copié. Collez-le dans un message.', 'success'); }
  catch { toast('La copie n\'a pas marché. Imprimez le bilan, ou gardez-le en PDF.', 'warn'); }
}

/** Une feuille à imprimer, ou à garder en PDF sous ce nom. */
function printSheet(html, name) {
  setHTML('printReport', html);
  fitSheet();
  titleForPaper(name);
  setTimeout(() => window.print(), 60);
}

function printReport() {
  if (!requireReady()) return;
  const r = reportFacts();
  const { at, pages, prevAt, prevPages, asked } = state.report;
  printSheet(reportSheet(r), r.file);
  reportGone(true);
  // Le navigateur ne dit pas si l'on a imprimé ou refermé : on dit ce qui a été retenu, avec de quoi revenir dessus
  if (at !== todayKey()) {
    const tell = () => {
      window.removeEventListener('afterprint', tell);
      toast('Votre prochain bilan comptera les pages à partir d\'aujourd\'hui.', '', { duration: 10000, action: { label: 'Pas remis', fn: () => {
        Object.assign(state.report, { at, pages, prevAt, prevPages, asked });
        saveDebounced();
        toast(at ? `C'est noté : il comptera à partir du ${sayDate(at, todayKey())}.` : 'C\'est noté.', '');
      } } });
    };
    window.addEventListener('afterprint', tell);
  }
}

/**
 * Tout tient sur une feuille A4 : avec douze chapitres aux longs titres, les blancs se resserrent, puis les lettres. Si rien n'y
 * suffit (les notes d'un mois), la feuille garde son allure et continue sur une autre.
 */
function fitSheet() {
  const box = document.getElementById('printReport');
  const room = (297 - 2 * 16) / 25.4 * 96 * 0.985;          // la hauteur entre les marges (@page, style.css), en pixels
  for (const how of ['', 'tight', 'tight small', 'tight smaller']) {
    box.className = `sizing ${how}`;
    const fits = box.scrollHeight <= room;
    box.className = how;
    if (fits) return;
  }
  box.className = '';
}

/** La feuille : une page A4, même avec douze chapitres (voir fitSheet). */
function reportSheet(r) {
  const text = s => esc(typo(s));
  const notes = withNotes(r);
  return `
  ${r.name ? `<p class="pr-who">${esc(r.name)}</p>` : ''}
  <h1>${esc(r.title)}</h1>
  <p class="pr-at">${text(r.at)}</p>
  <p class="pr-count">${text(r.count.join(' '))}</p>
  ${r.lines.map(t => `<p>${text(t)}</p>`).join('\n')}
  ${r.ask ? `<h2>${askLabel()}</h2><p class="pr-ask">${esc(r.ask)}</p>` : ''}
  ${r.parts.length ? `<h2>${W().plan}</h2><table class="pr-table"><tbody>${r.parts.map(p => `<tr><th scope="row">${esc(p.title)}</th><td>${text(p.pages)}</td><td>${text(p.status)}</td></tr>`).join('')}</tbody></table>` : ''}
  ${notes.length ? `<h2>Mes notes du mois</h2><ul class="pr-notes">${notes.map(([k, n]) => `<li>${text(`${sayDate(k, todayKey())} : `)}${esc(n)}</li>`).join('')}</ul>` : ''}
  <p class="pr-foot">Généré avec Le Journal de Bord · lejournaldebord.org</p>`;
}

/* ============================================================
   MENU — barre latérale toujours visible sur ordinateur ;
   sur téléphone, un panneau ouvert par l'onglet « Menu ».
============================================================ */
function toggleMobileMenu() {
  const menu    = document.getElementById('mobileMenu');
  const overlay = document.getElementById('mobileOverlay');
  const btn     = document.querySelector('.hamburger-btn');
  const isOpen  = menu.classList.contains('open');
  menu.classList.toggle('open', !isOpen);
  overlay.classList.toggle('show', !isOpen);
  if (btn) btn.setAttribute('aria-expanded', String(!isOpen));
}

/** Exécute une action du menu puis le referme. */
function menuDo(fn) {
  const wasOpen = document.getElementById('mobileMenu').classList.contains('open');
  closeMenu();
  // Sur téléphone, le panneau vient de se refermer : le focus va sur l'onglet « Menu »,
  // c'est là qu'on le retrouvera en fermant la fenêtre qui s'ouvre.
  const btn = document.querySelector('.hamburger-btn');
  if (wasOpen && btn) btn.focus({ preventScroll: true });
  const f = window[fn];
  if (typeof f === 'function') f();
}

function closeMenu() {
  if (document.getElementById('mobileMenu').classList.contains('open')) toggleMobileMenu();
}

/* ============================================================
   NOUVEAUTÉS & ACTIONS PAR URL
============================================================ */
function openWhatsNew() {
  document.getElementById('wnTogether').classList.toggle('hidden', !promo.hasFeed());     // pas un mot des salons tant que la promo est fermée, ni des groupes tant que leurs règles ne sont pas posées
  document.querySelectorAll('.wn-team').forEach(el => el.classList.toggle('hidden', !teams()));
  openModal('whatsNewModal');
}

/** L'aide : les questions des premiers jours, chacune avec le bouton qui mène au bon endroit. */
function openHelp() {
  document.getElementById('helpPromo').classList.toggle('hidden', !promo.isAvailable());
  document.getElementById('helpSalon').classList.toggle('hidden', !promo.hasFeed());
  openModal('helpModal');
  for (const id of ['helpTeam', 'helpTeamSee']) document.getElementById(id).classList.toggle('hidden', !teams());      // pas un mot des groupes tant que leurs règles ne sont pas posées
}
function helpGo(where) {
  closeModal('helpModal');
  if (where === 'reminder') { openAgenda(); agenda.openExport(); }
  else if (where === 'group' || where === 'code') openGroup(where);
  else if (where === 'team') openTeam();
  else if (where === 'defi') openDefi();
  else if (where === 'doc') openDocxModal();
  else if (where === 'due') openDue();
  else if (where === 'privacy') openPrivacy();
  else if (where === 'log') openLogModal();
  else if (where === 'plan') { setView('these'); openPlanEdit(); }
  else if (where === 'methods') openMethods();
  else if (where === 'salon') { setView('promo'); promo.act('together'); }
  else setView(where);
}
/** Le défi du jour ; pour qui n'en a pas encore, ce qu'il propose. */
function openDefi() {
  openAgenda();
  if (!state.daily.on) defis.ask();
}

/** Confidentialité : lisible avant même d'avoir un compte ; les actions sur le compte n'apparaissent que connecté·e. */
function openPrivacy() {
  document.getElementById('pvRights').classList.toggle('hidden', !currentUser);
  openAbove('privacyModal');
}
/** Une page à lire s'ouvre devant la fenêtre d'où l'on vient, et la rend en se fermant : la dernière de la page est au-dessus des autres. */
function openAbove(id) {
  document.body.append(document.getElementById(id));
  openModal(id);
}

/** Mentions légales : qui publie, qui héberge ; lisibles sans compte, depuis l'accueil et le bas de chaque page. */
function openLegal() {
  closeModal('privacyModal');
  openAbove('legalModal');
}

/**
 * Invité·e à écrire avec d'autres (lien ?salon=…) : le salon s'ouvre dès que la promo répond, même si le lien a été
 * suivi avant d'avoir un compte. Tout juste arrivé·e, on dit d'abord ce qu'on écrit : la promo en a besoin.
 */
function openInvitation() {
  if (!promo.salon.pending() || (!state.workType && planBlank())) return;
  promo.whenReady().then(ok => { if (ok) promo.salon.openInvite(); });
}

/** ?action=log (raccourci d'app, rappel d'agenda) ouvre directement « J'ai écrit » ; ?p=… ouvre une fiche, ?salon=… un salon d'écriture. */
function handleUrlAction() {
  const params = new URLSearchParams(location.search);
  const action = params.get('action');
  const fellow = cleanId(params.get('p'));
  const incoming = params.has('shared') || params.has('open');   // document partagé ou ouvert avec l'application : voir handleIncoming
  if (params.has('salon')) promo.salon.invited(params.get('salon'));
  if (params.has('groupe')) equipe.arrive(params.get('groupe'));
  if (!equipe.openPending()) openInvitation();
  if (!action && !fellow && !incoming && !params.has('salon') && !params.has('groupe')) return;
  params.delete('action');
  params.delete('p');
  params.delete('salon');
  params.delete('groupe');
  params.delete('shared');
  params.delete('open');
  const qs = params.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : '') + location.hash);
  if (action === 'log') setTimeout(openLogModal, 300);
  if (action === 'defi') setTimeout(openDefi, 300);          // rappel de l'agenda, raccourci de l'appli : le chrono est là
  if (action === 'sync') setTimeout(openDocxModal, 300);     // point d'étape de l'agenda
  // Lien de fiche ouvert en étant connecté·e : la fiche s'affiche dès que la promo répond
  if (fellow) promo.whenReady().then(ok => { if (ok) promo.openFellow(fellow); });
}

/* ============================================================
   DOCUMENT REÇU D'AILLEURS — application installée
   « Partager » (téléphone) : le service worker met le fichier, ou
   le lien, de côté ; la page le reprend ici.
   « Ouvrir avec » (ordinateur, Chrome ou Edge) : le système remet
   le fichier lui-même, qui reste lié comme s'il avait été choisi.
   Dans les deux cas, rien ne quitte l'appareil.
============================================================ */
const SHARE_CACHE = 'journal-de-bord-partage';   // même nom que dans sw.js
let _launch = null;       // fichiers remis par « Ouvrir avec », en attente du chargement du journal
let _incoming = false;    // une réception est déjà en cours

/** Ce que le service worker a mis de côté : { files, text }, ou null. Lu une seule fois. */
async function takeShared() {
  if (!('caches' in window)) return null;
  try {
    if (!(await caches.has(SHARE_CACHE))) return null;
    const cache = await caches.open(SHARE_CACHE);
    const files = [];
    let text = '';
    for (const req of await cache.keys()) {
      const res = await cache.match(req);
      if (!res) continue;
      if (/\/texte$/.test(new URL(req.url).pathname)) { text = await res.text(); continue; }
      const blob = await res.blob();
      let name = '';
      try { name = decodeURIComponent(res.headers.get('X-Nom') || ''); } catch { /* nom mal encodé */ }
      files.push(new File([blob], name || 'document', { type: blob.type, lastModified: Number(res.headers.get('X-Date')) || Date.now() }));
    }
    await caches.delete(SHARE_CACHE);
    return files.length || text.trim() ? { files, text: text.trim() } : null;
  } catch { return null; }
}

async function handleIncoming() {
  if (!_loaded || !currentUser || _incoming) return;
  _incoming = true;
  try {
    // « Ouvrir avec »
    const handles = _launch;
    _launch = null;
    if (handles && handles.length) {
      await handleDocxFiles(await Promise.all(handles.map(async h => ({ file: await h.getFile(), handle: h }))));
      return;
    }
    // « Partager »
    const shared = await takeShared();
    if (!shared) return;
    if (shared.files.length) { await handleDocxFiles(shared.files); return; }
    // Un lien (Google Docs, Dropbox…) : on le lie ; un texte : on le lit comme un texte collé
    const link = parseLink(shared.text);
    if (!link.error || shared.text.length < 400) { openDocxModal(); await linkDocument(shared.text); }
    else importPasted('', shared.text);
  } catch (e) {
    console.error('Document reçu :', e);
    toast('Ce document n\'a pas pu être ouvert. Choisissez-le depuis « Mon document ».', 'warn');
  } finally {
    _incoming = false;
  }
}

if ('launchQueue' in window && window.launchQueue && typeof window.launchQueue.setConsumer === 'function') {
  window.launchQueue.setConsumer(params => {
    if (!params || !params.files || !params.files.length) return;
    _launch = [...params.files];
    handleIncoming();
  });
}

/* ============================================================
   PWA — INSTALLATION
   - Android/Desktop : intercepte beforeinstallprompt, stocke l'event,
     affiche le bouton ; au clic → .prompt()
   - iOS Safari      : détecte userAgent + standalone absent → affiche
     le bouton ; au clic → ouvre la modale d'instructions
   - appinstalled    : cache définitivement les boutons une fois installé
============================================================ */
let _deferredInstallPrompt = null;

function _showInstallButtons() {
  document.getElementById('btnInstallMobile')?.classList.remove('hidden');
}

function _hideInstallButtons() {
  document.getElementById('btnInstallMobile')?.classList.add('hidden');
  document.getElementById('iosInstallBanner')?.classList.add('hidden');
}

function installApp() {
  if (_deferredInstallPrompt) {
    _deferredInstallPrompt.prompt();
    _deferredInstallPrompt.userChoice.then(result => {
      if (result.outcome === 'accepted') _hideInstallButtons();
      _deferredInstallPrompt = null;
    });
  } else {
    openModal('iosInstallModal');
  }
}

window.addEventListener('beforeinstallprompt', e => {
  e.preventDefault();
  _deferredInstallPrompt = e;
  _showInstallButtons();
});

window.addEventListener('appinstalled', () => {
  _hideInstallButtons();
  _deferredInstallPrompt = null;
});

// iPadOS 13+ signale "Macintosh" dans userAgent : on se base aussi sur maxTouchPoints
const _isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent)
  || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const _isStandalone = window.navigator.standalone === true
  || window.matchMedia('(display-mode: standalone)').matches;

/** Sur un iPhone, le conseil d'installation : dans la page (il ne cache rien), et seulement au bout de quelques jours. */
function renderInstallHint(today = todayKey()) {
  const used = state.chapters.length > 0 && !!state.trackedSince && diffDays(state.trackedSince, today) >= 3;
  document.getElementById('iosInstallBanner').classList.toggle('hidden', !(_isIOS && !_isStandalone && used && !lsGet('iosInstallBannerDismissed')));
}
function dismissIOSBanner() {
  lsSet('iosInstallBannerDismissed', '1');
  renderInstallHint();
}

if (_isIOS && !_isStandalone) _showInstallButtons();

/* ============================================================
   EXPOSE FUNCTIONS TO WINDOW
   (required because <script type="module"> is scoped —
    onclick attributes in HTML need global function references)
============================================================ */
Object.assign(window, {
  chronoToggle: () => defis.toggle(), chronoHush: () => defis.hush(),
  // Éditeur : les boutons de l'onglet « Écrire »
  writeDo: (name, ...args) => (_writer ? _writer.act(name, ...args) : undefined),
  // Auth
  switchAuthTab, handleAuthSubmit, handleForgotPassword, googleSignIn, signOutUser, leaveDevice,
  checkEmailTypo, applyEmailSuggestion,
  // Menu, espaces
  toggleMobileMenu, closeMenu, menuDo, setView,
  // Fenêtres
  openModal, closeModal,
  // Page de titre
  primaryAction, captionAction, askMonth, setMonthInline, setDeadlineInline, togglePaceHow, askTotal, saveTotal, totalSays, convertTotal, nextQuote, liveStart,
  // Projet
  openProjectModal, saveProject, openDue,
  // Table des matières
  toggleChapter, openSubs, updateChTitle, addChapterInline, handlePlanPaste,
  startStep, planIndent, planKey, planTyped, createPlanFromText, endSetup, setWork, showPassword, openHelp, helpGo,
  openPlanEdit, remindSupervisor, copyReminder, mailReminder,
  addSsInline, updateSsTitle,
  // Pages
  stepPages, stepChapter, countOnce, pagesTap, pagesOk, pagesFocus, pagesBlur, pagesDone, numKey, aimFocus, aimBlur, aimDone, pagesAnswer, wasYesterday, keepObTotal, updateWritten, updateTarget, updateChWritten, updateChTarget,
  // Journal
  openLogModal, setLogDay, pickDate, toggleLogMode, setLogKind, useJoker, stepLog, logHint, saveLog,
  // Agenda, textes
  openAgenda, pmDay, openNextDate, openText, openChrono, openNext, openMethods,
  // Écrits de groupe
  openGroup, openGroupCode, openPart, openTeam, openSplit, openTeamDay, tellGroup, reportWho, teamAct, hushNews, cutsBack, cutsOut, askGroup, tickJob, addJob,
  // Synchro Word
  wordAction, openDocxModal, writeTogether, pickWordFile, handleDocxFile, unlinkFile,
  docxToggle, docxMap, docxSetScope, docxSetKeep, docxSetLevel, docxSetMode, docxSetNewTitle, docxSetPages, docxResetPages, docxSetTotal,
  handleDocPaste, reviewDocPlan, linkDocument, keepLink, dropLink, syncDoc, forgetDoc, handleDocxFiles, undoLastSync,
  docxCountChanged, applyDocxImport, docxBack,
  // Titre
  updateDocumentTitle,
  // Modèles de plan
  openTemplateModal, applyTemplate,
  // Données
  exportData, importData, confirmReset, deleteAccount,
  // Partage, bingo, bilan
  openShareModal, setShareFormat, renderShareImage, otherWords, downloadShareImage, copyShareImage, shareNative, shareMessage, tellPromo, openPromoLine, openReport, reportKeep, sendReport, printReport,
  openBingo, toggleBingo, shareBingo, openProjects, openWaiting,
  // La promo
  openPromoProfile: () => promo.openProfile(),
  rollPseudonym: () => promo.rollPseudonym(),
  savePromoProfile: () => promo.saveProfile(),
  leavePromo: () => promo.leave(),
  copyProfileLink: () => promo.copyLink(),
  postToPromo: () => promo.post(),
  promoDo: (name, ...args) => promo.act(name, ...args),
  removePromoNote: i => promo.removeNote(i),
  reportNote: (id, i) => promo.report(id, i),
  cheerFellow: id => promo.cheer(id),
  openFellow: id => promo.openFellow(id),
  // Mises à jour
  openWhatsNew, openPrivacy, openLegal,
  // Installation
  installApp, dismissIOSBanner,
});

initGlobalDrop();
initShelf();
document.getElementById('chaptersContainer').addEventListener('input', e => { if (e.target.matches('.pages-input, .target-input')) fitNum(e.target); });

/* La colonne de droite (aujourd'hui, note du jour, bingo) accompagne le défilement de la page :
   collée en haut si elle tient dans l'écran, par le bas sinon (on la lit jusqu'au bout, puis elle reste là). */
const _sideWatch = 'ResizeObserver' in window ? new window.ResizeObserver(() => stickSide()) : null;
const _sideSeen = new WeakSet();
function stickSide() {
  document.querySelectorAll('.board > .col-side').forEach(col => {
    // Celle de l'agenda n'existe qu'à sa première ouverture : on la suit à partir de là
    if (_sideWatch && !_sideSeen.has(col)) { _sideSeen.add(col); _sideWatch.observe(col); }
    const fits = col.offsetHeight <= window.innerHeight - 40;
    col.classList.toggle('stick-top', fits);
    col.classList.toggle('stick-bottom', !fits);
  });
}
stickSide();
watchScreen();
/* Le clavier d'un téléphone change la hauteur de la page, jamais sa largeur : rien à redessiner dans ce cas. */
const onWider = fn => { let w = window.innerWidth; window.addEventListener('resize', () => { if (window.innerWidth !== w) { w = window.innerWidth; fn(); } }); };
window.addEventListener('resize', stickSide);
onWider(() => holdHero(false));
onWider(fitTitle);

/* Coller son document n'importe où dans la page (hors d'un champ de saisie) : même effet que le déposer.
   En dessous de 150 mots, ce n'est pas un manuscrit : on laisse le navigateur faire. */
document.addEventListener('paste', e => {
  if (!currentUser || !_loaded || _view === 'write') return;
  const t = e.target;
  if (t && t.closest && t.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"]')) return;
  if (document.querySelector('.modal-overlay:not(.hidden):not(#docxModal)')) return;
  const cd = e.clipboardData;
  if (!cd) return;
  const text = cd.getData('text/plain') || '';
  if (text.split(/\s+/).length < 150) return;
  e.preventDefault();
  importPasted(cd.getData('text/html'), text);
});
onWider(() => { if (_loaded) scheduleJournalRender(); });

/* ============================================================
   INIT — driven by Firebase Auth state
============================================================ */
let _lastUid = '';       // le compte affiché en dernier dans cet onglet
const _early = window.__jdbEarly || {};       // ce qu'une première visite a touché sur l'accueil avant que l'application soit prête (index.html)
_authMode = _early.tab || (lsGet('jdb_known') ? 'signin' : 'signup');       // qui vient pour la première fois (d'Instagram…) crée son compte
onAuthStateChanged(auth, (user) => {
  if (user) {
    currentUser = user;
    document.getElementById('appScreen').classList.toggle('new-account', !!_lastUid && _lastUid !== user.uid);
    _lastUid = user.uid;
    lsSet('jdb_known', '1');
    populateAppHeader(user);
    if (WORK_TYPES.includes(lsGet(WORK_KEY))) putWords(wordsFor(lsGet(WORK_KEY)));
    state = defaultState();
    showScreen('appScreen');
    startSync();
  } else {
    stopSync();
    currentUser = null;
    _news.length = 0;
    state = defaultState();
    if (_lastUid) {                                                    // déconnexion, compte supprimé : la personne suivante arrive sur l'accueil
      notePlace('', false);
      lsSet(WORK_KEY, '');
      document.getElementById('authEmail').value    = '';
      document.getElementById('authPassword').value = '';
      document.getElementById('sideAccount').open = false;
    }
    switchAuthTab(_lastUid ? 'signin' : _authMode);
    document.getElementById('authScreen').classList.toggle('returning', !!lsGet('jdb_known')); // déjà venu·e : le formulaire d'abord
    showScreen('authScreen');
    const link = new URLSearchParams(location.search);
    const shared = cleanId(link.get('p'));
    if (shared) promo.showGuest(shared);
    if (link.has('salon')) promo.salon.invited(link.get('salon'));
    document.getElementById('guestSalon').classList.toggle('hidden', !promo.salon.pending());
    document.getElementById('guestPromo').classList.toggle('hidden', location.hash !== '#promo' || !!lsGet('jdb_known'));
    if (link.has('groupe')) equipe.arrive(link.get('groupe'));
    equipe.showGuest();
    setTimeout(() => { if (!currentUser) offerCode(); }, 1500);
    const act = _early.act;
    _early.act = '';
    if (act) window[act]();
  }
});
