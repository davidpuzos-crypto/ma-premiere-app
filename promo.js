/* ============================================================
   LA PROMO — le volet communautaire
   Chacun choisit d'y apparaître, sous pseudonyme. Sont publiés :
   le pseudonyme, le type d'écrit, la discipline et l'année
   (facultatives), une courte présentation, l'avancement en
   pourcentage, les pages de la semaine, la série, le calendrier de
   régularité, et ce que l'on décide d'écrire dans le fil.
   Écrire à plusieurs (salons, rendez-vous) est dans ensemble.js.
   Ne sont jamais publiés : le nom, l'adresse email, le titre du
   travail, le plan, le texte, les notes privées.

   Deux états, selon les règles de sécurité en place (firestore.rules) :
   · la promo d'origine (fiches, classement, notes partagées) ;
   · le fil (publications, réactions, réponses, salles par type
     d'écrit, abonnements, modération), dès que ses règles sont
     publiées. On n'y classe personne : à dix, un objectif commun. Le moteur du fil est dans social.js ; ici, la page.
   Tant qu'aucune règle n'autorise la collection « profiles », tout
   le volet reste invisible.
============================================================ */
import * as FS from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { todayKey, isDayKey, diffDays, addDays, dayKey, clamp } from './core.js';
import { isoWeek, gradeFor, promoLead, rankTitle, randomPseudonym, postIdea, typo, sayOf } from './humour.js';
import { initials } from './visuals.js';
import { wordsFor } from './work.js';
import { onScreen, screenNow } from './ecran.js';
import { createSocial, KINDS, TAGS, LIMITS, SHOWN, ago, agoShort, cleanText, timeOfReply } from './social.js';
import { createEnsemble } from './ensemble.js';
import { sayRoom } from './salons.js';
import { createPortraits, createFrame, openPhoto } from './portraits.js';

const { doc, getDoc, getDocFromServer, setDoc, updateDoc, deleteDoc, collection, getDocs, query, orderBy, limit } = FS;

const MAX_NOTES = 8;
const LIST_TTL = 60000;       // la liste est relue au plus une fois par minute
const LINE_TTL = 30 * 60000;            // la ligne du tableau de bord : relue au plus une fois par demi-heure
const LINE_DAYS = 14;                   // au-delà, ce n'est plus une nouvelle
const WAIT_DAYS = 7;                    // une question sans réponse reste en tête du fil, le temps que quelqu'un la voie
const CROWD = 10;                       // à partir de dix personnes qui écrivent dans la semaine, un objectif commun
const PUBLISH_DELAY = 4000;   // les statistiques sont publiées après quelques secondes de calme
const FEED_TTL = 60000;       // le fil aussi
const NEWS_TTL = 120000;
const POLL = 120000;          // y a-t-il du nouveau ? une question toutes les deux minutes, promo ouverte
const ONLINE_BEAT = 5 * 60000;          // je me montre en ligne : ma fiche le redit toutes les cinq minutes
const ROOM_KEY = 'jdb_promo_room';
const INTRO_KEY = 'jdb_promo_intro';    // « Me présenter », refermé sans suite : on ne le redemande pas
const FRESH = 14;                       // jours pendant lesquels un membre « vient d'arriver »
const TAG_LABEL = Object.fromEntries(TAGS);
/** Le nom des salles dans leur rangée : court, sur une ligne. */
const ROOM_SHORT = { '': 'Tout le monde', rapport: 'Rapports', subs: 'Abonnements' };
const REPORT_WHY = ['Insulte ou harcèlement', 'Publicité ou démarchage', 'Photo ou texte choquant ou illégal', 'Données personnelles', 'Autre raison'];

const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
/** Un extrait : coupé entre deux mots, et cela se voit. */
const excerpt = (v, n) => { const t = cut(v, 4000); return t.length <= n ? t : `${t.slice(0, n).replace(/\s+\S*$/, '').replace(/[\s,;:.]+$/, '')}…`; };
const numIn = (v, min, max) => clamp(Number.isFinite(Number(v)) ? Number(v) : 0, min, max);
const capFirst = t => (t ? t[0].toUpperCase() + t.slice(1) : '');
const plural = (n, one, many) => `${n}\u00A0${n > 1 ? many : one}`;
const inPages = (n, say) => `${say(n)}\u00A0${n >= 2 ? 'pages' : 'page'}`;
/** « du mémoire », « de la thèse » : le pourcentage dit de quoi il parle. */
const ofKind = kind => wordsFor(kind).titleOf.replace(/^Titre /, '');
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
/** La photo d'une salle (dossier photos/) : une par type d'écrit, une pour tout le monde. */
const photo = kind => `photos/${KINDS.includes(kind) ? kind : 'promo'}`;
/** Une teinte par membre, toujours la même : dans une discussion, on suit qui parle sans relire les noms. */
const tone = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 5; };
const wait = ms => new Promise(r => setTimeout(r, ms));
/** Le lundi de cette semaine, en jour : « 2026-12-21 ». */
const mondayKey = () => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return dayKey(d); };

/** Une fiche lue dans Firestore est une donnée extérieure : on la remet au propre. */
export function cleanProfile(id, d) {
  if (!d || typeof d !== 'object') return null;
  // L'identifiant sert dans des liens et des boutons : seuls les identifiants de compte ordinaires sont admis
  if (!/^[A-Za-z0-9_-]{1,128}$/.test(String(id))) return null;
  const name = cut(d.name, 30);
  if (name.length < 2) return null;
  const heat = {};
  if (d.heat && typeof d.heat === 'object') {
    for (const [k, v] of Object.entries(d.heat).slice(0, 120)) {
      if (isDayKey(k) && Number(v) > 0) heat[k] = numIn(v, 0, 99);
    }
  }
  const notes = (Array.isArray(d.notes) ? d.notes : []).slice(0, MAX_NOTES).map(n => ({
    d: isDayKey(n && n.d) ? n.d : null,
    t: cut(n && n.t, 240),
    p: numIn(n && n.p, 0, 99),
  })).filter(n => n.d && n.t);
  return {
    id: String(id),
    name,
    field: cut(d.field, 30),
    year: numIn(d.year, 0, 6),
    pct: Math.round(numIn(d.pct, 0, 100)),
    week: cut(d.week, 10),
    shown: !!cut(d.week, 10),          // sans semaine, la personne garde son avancement pour elle (voir snapshotOf)
    weekPages: Math.round(numIn(d.weekPages, 0, 300) * 10) / 10,
    streak: Math.round(numIn(d.streak, 0, 9999)),
    heat,
    notes,
    joinedAt: cut(d.joinedAt, 30),
    updatedAt: cut(d.updatedAt, 30),
    // Une fiche d'avant le fil n'a pas de type d'écrit : le Journal ne suivait alors que des thèses
    kind: KINDS.includes(d.kind) ? d.kind : 'these',
    bio: cut(d.bio, LIMITS.bio),
    cg: d.cg === 1,
    ph: Number.isSafeInteger(d.ph) && d.ph > 0 ? d.ph : 0,             // le numéro de sa photo (voir portraits.js)
  };
}

const YEARS = ['', '1re année', '2e année', '3e année', '4e année', '5e année', '6e année et plus'];
/** « Histoire · 3e année », et le type d'écrit devant quand la promo en réunit plusieurs. */
export function profileMeta(p, withKind = false) {
  return [withKind ? wordsFor(p.kind).Short : '', p.field, p.kind === 'these' ? (YEARS[p.year] || '') : ''].filter(Boolean).join(' · ');
}

/**
 * ctx : { db, user(), stats(), kind(), visible(), setView(v), heatmap(heat, weeks),
 *         ui: { esc, fmt1, relDay, setText, setHTML, toast, openModal, closeModal, icon },
 *         onChange(available, member, canShare), onLine(),
 *         chrono : le chrono du jour, pour écrire à plusieurs (voir « clock » dans ensemble.js) }
 */
export function createPromo(ctx) {
  const { db, ui } = ctx;
  const { esc, fmt1 } = ui;
  const $ = id => document.getElementById(id);
  let available = null;   // null = pas encore su, true / false
  let mode = null;        // 'v1' : la promo d'origine ; 'v2' : le fil est ouvert
  let modeSure = false;
  let me = null;          // ma fiche (brute, telle que publiée) ou null
  let list = [];
  let listAt = 0;
  let lastPublished = '';
  let timer = null;
  let myCheers = 0;
  let readyResolve;
  let ready = new Promise(r => { readyResolve = r; });

  // Le fil
  let room = '';          // '' : tout le monde ; un type d'écrit ; 'subs' : mes abonnements
  let pane = 'fil';       // 'fil' | 'members'
  // lead : les questions sans réponse mises en tête ; sent : ce que je viens de publier ; top : la plus récente au chargement
  const noFeed = (key = null, loading = false) => ({ key, posts: [], lead: [], sent: [], top: '', last: '', more: false, at: 0, error: false, loading });
  let feed = noFeed();
  let feedReq = 0;
  let moreBusy = false;
  const lists = new Map();     // publication → ses réponses déjà lues (la discussion se rouvre aussitôt)
  const lasts = new Map();     // publication → { key, reply } : l'aperçu de sa dernière réponse
  const drafts = new Map();    // publication → réponse commencée, pas encore envoyée
  let talk = null;             // la discussion ouverte : { id, post, list (ou null), sure, sending, stop }
  let composing = false;       // le champ « Publier » est déplié
  let eye = null;              // ce qui entre à l'écran : aperçus à lire, suite du fil à charger
  let tag = '';
  let admin = false;
  const fans = new Map();      // qui m'encourage, cette semaine ou depuis ma dernière visite : membre → pseudonyme
  let news = null;
  let newsAt = 0;
  let poll = null;
  let menuPost = null;
  let menuReply = null;
  let reportOf = null;
  let modList = [];
  let busy = false;
  let wish = null;             // ce que l'on faisait quand il a fallu rejoindre la promo : un cœur, une réponse, suivre quelqu'un
  const without = new Set();   // les chiffres que je ne joins pas à la publication en cours
  let line = null;             // la publication annoncée d'une ligne sur le tableau de bord
  let lineAt = 0;
  let pulse = null;            // « je suis là », quand j'ai choisi de me montrer en ligne
  const names = new Map();     // les noms des membres croisés dans un salon et absents de la liste
  const stamps = new Map();    // et le numéro de leur photo

  const uid = () => { const u = ctx.user(); return u ? u.uid : null; };
  const social = createSocial({ fs: FS, db, uid, api: ctx.api });
  const ref = id => doc(db, 'profiles', id);
  const portraits = createPortraits({ fs: FS, db, uid, shown: showFace,
    stampOf: id => (id === uid() ? (me && me.ph) || 0 : (list.find(p => p.id === id) || { ph: stamps.get(id) }).ph || 0) });
  const week = () => isoWeek().id;
  const weekPagesOf = p => (p.week === week() ? p.weekPages : 0);
  const v2 = () => mode === 'v2';
  /** Publier, réagir, répondre, suivre : il faut une fiche et la charte acceptée. */
  const canWrite = () => v2() && !!me && me.cg === 1;
  const notify = () => ctx.onChange(available === true, !!me, v2() ? canWrite() : !!me, v2());
  const muted = () => (v2() ? social.state().muted : {});
  const isMuted = id => has(muted(), id);
  const following = () => (v2() ? social.state().following : {});
  const follows = id => has(following(), id);
  const online = () => typeof navigator === 'undefined' || navigator.onLine !== false;
  const lsGet = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignoré */ } };
  const warn = e => console.warn('Promo :', e);

  /* ---------- Disponibilité et ma fiche ---------- */

  function reset() {
    clearTimeout(timer);
    clearInterval(poll); poll = null;
    available = null; mode = null; modeSure = false; me = null; list = []; listAt = 0; lastPublished = ''; myCheers = 0; fans.clear();
    room = ''; pane = 'fil'; feed = noFeed(); feedReq++; without.clear();
    if (talk) talk.sure = false;   // on s'en va : plus rien à retenir
    ui.closeModal('talkModal'); closeTalk(); lists.clear(); lasts.clear(); drafts.clear(); composing = false;
    tag = ''; admin = false; news = null; newsAt = 0; menuPost = null; menuReply = null; reportOf = null; modList = []; busy = false;
    wish = null; line = null; lineAt = 0;
    clearInterval(pulse); pulse = null; names.clear(); stamps.clear();
    portraits.reset(); frame.clear();
    social.reset();
    ensemble.reset();
    document.querySelectorAll('[data-view="promo"]').forEach(b => b.classList.remove('has-news'));
    ready = new Promise(r => { readyResolve = r; });
  }

  /** Le fil est-il ouvert (ses règles sont-elles publiées) ? Sinon, la promo reste celle d'origine. */
  async function findMode(id) {
    let open = null;
    try { open = await social.probe(); } catch { open = null; }
    if (uid() !== id) return;
    mode = open === true ? 'v2' : 'v1';
    modeSure = open !== null;
    if (!v2()) return;
    try { await social.loadMine(); } catch (e) { warn(e); }
    if (uid() !== id) return;
    const st = social.state();
    // Un appareil resté sur l'ancienne version a pu réécrire ma fiche sans ces champs : on les lui rend
    if (me && me.cg !== 1 && st.cg) me = { ...me, cg: 1 };
    if (me && !me.bio && st.bio) me = { ...me, bio: st.bio };
    if (me) {
      const ph = await portraits.settle(me.ph || 0, st.ph);
      if (uid() !== id) return;
      if (me) me = { ...me, ph };
    }
    const saved = lsGet(ROOM_KEY);
    room = KINDS.includes(saved) || saved === 'subs' ? saved : '';
    social.isAdmin().then(a => { if (uid() === id) { admin = a; renderSide(); if (a) readReports(); } });
  }

  /** À la connexion : la promo est-elle ouverte (règles en place) ? Suis-je inscrit·e ? */
  async function init() {
    const id = uid();
    if (!id) return;
    try {
      const snap = await getDoc(ref(id));
      if (uid() !== id) return;
      available = true;
      me = snap.exists() ? snap.data() : null;
    } catch (e) {
      if (uid() !== id) return;
      // « permission-denied » : la collection n'est pas (encore) autorisée. Hors ligne : on réessaiera.
      available = e && e.code === 'permission-denied' ? false : null;
    }
    if (available === true) {
      await findMode(id);
      if (uid() !== id) return;
      if (me) { publishSoon(); loadMyCheers(); loadNews(false); }
      if (v2()) { ensemble.start(); pulse = setInterval(alive, ONLINE_BEAT); }
    }
    notify();
    readyResolve(available === true);
    loadLine();
  }

  /** Je me montre en ligne : ma fiche dit que je suis là, tant que le Journal est sous mes yeux ou que j'écris dans un salon. */
  function alive() {
    if (canWrite() && social.state().online && online() && (!document.hidden || ctx.chrono.room())) social.beat().catch(warn);
  }

  /** Mon avancement gardé pour moi : une fiche sans semaine ni chiffres, que les règles admettent comme les autres. */
  const NO_STATS = { pct: 0, weekPages: 0, streak: 0, heat: {} };
  const keepsQuiet = base => !!base && base.week === '';

  function snapshotOf(base) {
    const quiet = keepsQuiet(base);
    const s = quiet ? NO_STATS : ctx.stats();
    const snap = {
      v: 1,
      name: cut(base.name, 30),
      field: cut(base.field, 30),
      year: numIn(base.year, 0, 6),
      pct: s.pct,
      week: quiet ? '' : week(),
      weekPages: s.weekPages,
      streak: s.streak,
      heat: s.heat,
      notes: (Array.isArray(base.notes) ? base.notes : []).slice(0, MAX_NOTES),
      joinedAt: base.joinedAt || new Date().toISOString(),
    };
    // Les règles d'origine refusent tout champ en plus : ceux du fil ne partent que s'il est ouvert
    if (v2()) {
      snap.v = social.state().online ? SHOWN : 2;
      snap.kind = ctx.kind();
      const bio = cut(base.bio, LIMITS.bio);
      if (bio) snap.bio = bio;
      if (base.cg === 1) snap.cg = 1;
      if (base.ph > 0 && portraits.open()) snap.ph = base.ph;
    }
    return snap;
  }

  /** @param {boolean} chosen la fiche vient d'être réglée ici même : ce choix-là fait foi */
  async function publishNow(chosen = false) {
    clearTimeout(timer);
    const id = uid();
    if (!id || !me || available !== true) return false;
    let data = snapshotOf(me);
    let sig = JSON.stringify(data);
    if (sig === lastPublished) return true;
    try {
      if (chosen !== true) {
        // Le serveur, pas la copie de l'appareil : hors ligne, elle peut montrer ce qu'on a caché ailleurs
        const [there] = await Promise.all([getDocFromServer(ref(id)), v2() ? social.loadMine(true) : null]);
        if (uid() !== id || !me) return false;
        if (!there.exists()) { me = null; lastPublished = ''; notify(); return false; }        // promo quittée ailleurs : on ne recrée rien
        const quiet = there.data().week === '' || (v2() && social.state().quiet);
        const ph = v2() ? await portraits.settle(there.data().ph || 0, social.state().ph) : 0;
        if (uid() !== id || !me) return false;
        me = { ...me, week: quiet ? '' : week(), ph };
        data = snapshotOf(me);
        sig = JSON.stringify(data);
      }
      data.updatedAt = new Date().toISOString();
      try { await setDoc(ref(id), data); } catch (e) {
        // Des règles d'avant la photo ont été remises : la fiche part sans elle, plutôt que de ne plus partir du tout
        if (!data.ph || !e || e.code !== 'permission-denied') throw e;
        delete data.ph; portraits.shut();
        await setDoc(ref(id), data);
      }
      lastPublished = sig;
      me = data;
      const i = list.findIndex(p => p.id === id);
      const clean = cleanProfile(id, data);
      if (clean) { if (i >= 0) list[i] = clean; else list.unshift(clean); }
      return true;
    } catch (e) {
      warn(e);
      return false;
    }
  }

  /**
   * « Je le garde pour moi » part tout de suite, sans attendre le serveur : Firestore garde l'envoi même sans réseau,
   * et updateDoc ne recrée jamais une fiche retirée ailleurs.
   */
  function hideNow() {
    me = { ...me, week: '' };
    lastPublished = '';
    if (v2()) social.saveQuiet(true).catch(warn);
    updateDoc(ref(uid()), { ...NO_STATS, week: '', updatedAt: new Date().toISOString() }).catch(warn);
    $('promoStats').checked = ticked = false;
  }

  /**
   * Le choix « montrer ou garder » tel qu'il est maintenant sur le compte : un autre appareil a pu le changer.
   * Faux quand le serveur n'a pas répondu.
   */
  async function refreshChoice() {
    const id = uid();
    if (!id || !me || available !== true) return false;
    try {
      const [there] = await Promise.all([getDocFromServer(ref(id)), v2() ? social.loadMine(true) : null]);
      if (uid() !== id || !me || !there.exists()) return false;
      const quiet = there.data().week === '' || (v2() && social.state().quiet);
      me = { ...me, week: quiet ? '' : week() };
      return true;
    } catch (e) { warn(e); return false; }
  }

  /** Appelé à chaque changement de mes chiffres : publication groupée, sans urgence. */
  function publishSoon() {
    if (!me || available !== true) return;
    clearTimeout(timer);
    timer = setTimeout(publishNow, PUBLISH_DELAY);
  }

  /* ---------- Ma fiche : rejoindre, modifier, quitter ---------- */

  /** Il faut d'abord rejoindre la promo, ou accepter sa charte ; le geste reprend ensuite là où il s'était arrêté. */
  function joinFirst(go, why = '') {
    if (me) openCharter();
    else { if (why) ui.toast(why, ''); openProfile(); }
    wish = go;
  }
  /** C'est fait : la discussion ouverte le sait aussitôt, et le geste en attente s'accomplit. */
  function joined(go) {
    render();
    if (talk) renderTalk();
    if (go) go();
  }

  function profileLink() {
    return `${location.origin}${location.pathname}?p=${encodeURIComponent(uid() || '')}`;
  }

  function openProfile() {
    if (available !== true) return;
    // Rien n'est écrit à sa place : la salle, les mots et le pseudonyme dépendent de la réponse
    if (!me && ctx.asks()) { showMenu('Qu\'écrivez-vous\u00A0?', KINDS.map(k => [`kind-${k}`, 'pencil', wordsFor(k).label, ''])); return; }
    const kind = ctx.kind();
    const w = wordsFor(kind);
    $('ppName').value = me ? me.name : randomPseudonym('', kind, list.map(p => p.name));
    $('ppField').value = me ? (me.field || '') : '';
    $('ppField').placeholder = w.fieldEx;
    ui.setText('ppFieldLbl', w.field);
    $('ppYear').value = me && me.year ? String(me.year) : '';
    $('ppYearGroup').classList.toggle('hidden', kind !== 'these');
    $('ppBioGroup').classList.toggle('hidden', !v2());
    $('ppBio').value = me ? (me.bio || '') : '';
    $('ppKindRow').classList.toggle('hidden', !v2());
    ui.setText('ppKind', w.room);
    touched = false;
    showProgress(me ? !keepsQuiet(me) : null);
    need('');
    $('ppCharterRow').classList.toggle('hidden', !v2() || (!!me && me.cg === 1));
    $('ppCharter').checked = false;
    $('ppMore').open = !!me;      // pour entrer, un pseudonyme suffit
    frame.clear(); renderPhoto();
    if (canWrite()) portraits.probe().then(renderPhoto);
    ui.setText('ppTitle', me ? 'Ma fiche dans la promo' : 'Rejoindre la promo');
    ui.setText('ppSave', me ? 'Enregistrer' : 'Rejoindre');
    $('ppLeave').classList.toggle('hidden', !me);
    $('ppLink').value = me ? profileLink() : '';
    renderMuted();
    ui.openModal('promoModal');
    // On montre le choix du compte, sans toucher à ce qui vient d'être choisi ici
    if (me) refreshChoice().then(() => { if (!touched && me) showProgress(!keepsQuiet(me)); });
  }

  /** Montrer son avancement, ou le garder pour soi : la question est posée à l'entrée, et la réponse se change ici. */
  let showing = null;
  let touched = false;      // la réponse a été touchée dans la fenêtre ouverte : elle fait foi
  let ticked = false;       // « Joindre mon avancée » cochée par le Journal, pas par la personne
  function showProgress(v) {
    showing = v;
    document.querySelectorAll('#ppShow .seg-btn').forEach(b => {
      const on = v !== null && b.dataset.show === (v ? '1' : '0');
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    });
    ui.setText('ppShowHint', v === null ? 'À vous de choisir. Vous pourrez changer d\'avis.'
      : v ? 'Les membres voient votre pourcentage, vos pages de la semaine, vos jours de suite et votre calendrier.'
      : 'Personne ne voit vos chiffres. Vous publiez, répondez et encouragez comme tout le monde.');
    $('ppLinkRow').classList.toggle('hidden', !me || v === false);        // une fiche sans chiffres n'a rien à montrer à la famille
    if (v !== null) need('');
  }

  /* ---- Ma photo ---- */

  const frame = createFrame($('ppFrame'), $('ppZoom'));
  /** Ma photo telle qu'on la verra ; ou celle que je viens de choisir, à cadrer. Pour entrer dans la promo, on n'en parle pas encore. */
  function renderPhoto() {
    const on = canWrite() && portraits.open();
    $('ppPhoto').classList.toggle('hidden', !on || frame.on());
    $('ppFrameRow').classList.toggle('hidden', !on || !frame.on());
    if (!on) return;
    const has = me.ph > 0;
    ui.setHTML('ppFace', face(uid(), cut($('ppName').value, 30) || me.name));
    ui.setText('ppPick', has ? 'Changer de photo' : 'Ajouter une photo');
    $('ppDrop').classList.toggle('hidden', !has);
  }
  async function pickPhoto(file) {
    if (!file) return;
    let p;
    try { p = await openPhoto(file); }
    catch (e) { warn(e); ui.toast('Cette image ne se lit pas ici. Essayez une photo en JPEG ou en PNG.', 'warn', { duration: 8000 }); return; }
    frame.set(p);
    renderPhoto();
    $('ppFrame').focus({ preventScroll: true });
    $('ppFrameRow').scrollIntoView({ block: 'nearest' });
  }
  function unpickPhoto() { frame.clear(); renderPhoto(); $('ppPick').focus({ preventScroll: true }); }
  /** Retirée tout de suite, partout ; ma fiche, elle, reste. Sans réseau, Firestore garde l'envoi, comme pour « Je le garde pour moi ». */
  async function dropPhoto() {
    const ph = me.ph;
    const off = !online();
    const show = v => { if (me) me = { ...me, ph: v }; lastPublished = ''; renderPhoto(); render(); };
    const sent = portraits.remove();
    show(0);
    if (off) ui.toast('Photo retirée. Les autres ne la verront plus dès le retour du réseau.', '', { duration: 8000 });
    try { await sent; if (!off) ui.toast('Photo retirée.', ''); }
    catch (e) { warn(e); show(ph); ui.toast('Impossible de retirer la photo pour le moment. Réessayez dans un instant.', 'warn'); }
  }

  /** Ce qui manque pour entrer : dit juste à côté, et montré du doigt. */
  function need(id, msg = '') {
    document.querySelectorAll('#promoModal .need').forEach(e => e.classList.remove('need'));
    ui.setText('ppNeed', msg);
    $('ppNeed').classList.toggle('hidden', !msg);
    if (!id) return;
    const row = $(id);
    row.classList.add('need');
    row.after($('ppNeed'));
    row.scrollIntoView({ block: 'center' });
    row.querySelector('input, .seg-btn').focus({ preventScroll: true });
  }

  function renderMuted() {
    const m = Object.entries(muted());
    $('ppMutedRow').classList.toggle('hidden', !m.length);
    ui.setHTML('ppMuted', m.map(([id, name]) =>
      `<li><span>${esc(name || 'Membre masqué')}</span> <button type="button" class="link-btn" onclick="promoDo('unmute', '${esc(id)}')">Réafficher</button></li>`).join(''));
  }

  function rollPseudonym() {
    const input = $('ppName');
    input.value = randomPseudonym(input.value, ctx.kind(), list.map(p => p.name));
    renderPhoto();                       // sans photo, les initiales suivent
  }

  async function saveProfile() {
    const name = cut($('ppName').value, 30);
    if (name.length < 2) { ui.toast('Choisissez un pseudonyme (2 caractères au moins).', 'warn'); return; }
    const joining = !me;
    const accepting = v2() && !(me && me.cg === 1);
    if (joining && showing === null) { need('ppShow', 'Montrer votre avancement, ou le garder pour vous\u00A0? Choisissez, et c\'est fini.'); return; }
    if (accepting && joining && !$('ppCharter').checked) { need('ppCharterRow', 'Cochez cette case pour rejoindre la promo.'); return; }
    const hiding = !joining && touched && showing === false;
    if (hiding) hideNow();
    if (!joining) {
      // Retirée depuis un autre appareil : « Enregistrer » ne la recrée pas. Sans réponse du serveur, rien ne s'écrit.
      let gone;
      try { gone = !(await getDocFromServer(ref(uid()))).exists(); }
      catch (e) {
        warn(e);
        ui.toast(hiding ? 'C\'est noté : votre avancement ne sera plus montré, dès que le réseau répondra.'
          : online() ? 'Impossible d\'enregistrer votre fiche pour le moment.' : 'Vous êtes hors ligne : la promo attend le réseau.', 'warn', { duration: 8000 });
        return;
      }
      if (gone) {
        me = null; lastPublished = '';
        ui.closeModal('promoModal');
        notify(); render();
        ui.toast('Votre fiche a été retirée sur un autre appareil. Rejoignez la promo pour en refaire une.', 'warn', { duration: 8000 });
        return;
      }
    }
    const chosen = joining || touched;        // sinon le choix du compte reste, même fait ailleurs
    const before = me;
    me = {
      ...(me || {}),
      name,
      field: cut($('ppField').value, 30),
      year: ctx.kind() === 'these' ? numIn($('ppYear').value, 0, 6) : 0,
      week: showing === false ? '' : week(),
    };
    if (v2()) {
      me.bio = cut($('ppBio').value, LIMITS.bio);
      if (accepting && $('ppCharter').checked) me.cg = 1;
    }
    lastPublished = '';
    // Noté avant la fiche, sans l'attendre : si l'appli se ferme avant la réponse, le choix n'est pas perdu
    if (chosen && !hiding && v2()) social.saveQuiet(showing === false).catch(warn);
    $('ppSave').disabled = true;
    let photoKept = true;
    if (frame.on()) {
      try { me.ph = await portraits.save(await frame.cut()); frame.clear(); }
      catch (e) { warn(e); photoKept = false; }
    }
    const ok = await publishNow(chosen);
    $('ppSave').disabled = false;
    if (!ok) {
      me = before;
      ui.toast('Impossible d\'enregistrer votre fiche pour le moment.', 'warn');
      return;
    }
    if (v2()) {
      // Une copie privée de l'accord et de la présentation : elle survit à un appareil resté sur l'ancienne version
      try {
        if (me.cg === 1 && !social.state().cg) await social.acceptCharter();
        if ((me.bio || '') !== social.state().bio) await social.saveBio(me.bio || '');
      } catch (e) { warn(e); }
    }
    // Des chiffres désormais gardés pour soi ne partent pas avec un message préparé avant
    if (keepsQuiet(me) && !keepsQuiet(before)) { $('promoStats').checked = false; ticked = false; }
    if (!photoKept) {
      // La fiche est à jour, la photo attend dans son cadre : on peut la renvoyer d'ici
      notify(); render();
      ui.toast('Fiche enregistrée, mais la photo n\'est pas partie. Réessayez dans un instant.', 'warn', { duration: 8000 });
      return;
    }
    const go = wish;
    ui.closeModal('promoModal');
    notify();
    ui.toast(joining ? `${name}, bienvenue dans la promo.` : 'Fiche mise à jour.', 'success');
    joined(canWrite() || !v2() ? go : null);
    if (joining && v2()) { loadFeed({ force: true }); offerPhoto(); }
  }

  /** La charte : à accepter pour les membres d'avant le fil, à relire pour les autres. */
  function openCharter() {
    const toAccept = v2() && !!me && me.cg !== 1;
    $('chAccept').classList.toggle('hidden', !toAccept);
    $('chAgeRow').classList.toggle('hidden', !toAccept);
    $('chAge').checked = false;
    ui.openModal('charterModal');
  }
  async function acceptCharter() {
    if (!v2() || !me) return;
    if (!$('chAge').checked) { ui.toast('Cochez la case pour confirmer que vous avez 15 ans ou plus.', 'warn'); $('chAge').focus(); return; }
    const before = me;
    me = { ...me, cg: 1 };
    lastPublished = '';
    if (!await publishNow()) { me = before; ui.toast('Impossible d\'enregistrer pour le moment.', 'warn'); return; }
    try { await social.acceptCharter(); } catch (e) { warn(e); }
    const go = wish;
    ui.closeModal('charterModal');
    notify();
    ui.toast('Charte acceptée. Le fil est à vous.', 'success');
    joined(go);
  }

  /** Les encouragements que j'ai envoyés ne sont notés nulle part de mon côté : on les cherche sur chaque fiche. */
  async function takeBackCheers(id) {
    const targets = [];
    try { (await getDocs(collection(db, 'profiles'))).forEach(d => { if (d.id !== id) targets.push(d.id); }); }
    catch (e) { if (e && e.code === 'permission-denied') return; throw e; }       // promo fermée : rien à reprendre
    for (let i = 0; i < targets.length; i += 10) {
      await Promise.all(targets.slice(i, i + 10).map(async t => {
        const sent = doc(db, 'profiles', t, 'cheers', id);
        if ((await getDoc(sent)).exists()) await deleteDoc(sent);
      }));
    }
  }

  /** Supprime ma fiche, ce que j'ai laissé dans le fil, les encouragements reçus et envoyés. Lève une erreur si quelque chose est resté. */
  async function purge() {
    const id = uid();
    if (!id || available === false) return;
    clearTimeout(timer);
    await ensemble.camOff();
    if (ctx.chrono.room()) ctx.chrono.exit();
    // Sans savoir si le fil est ouvert, on ne peut pas affirmer que tout est parti : on s'en assure d'abord
    if (!modeSure) await findMode(id);
    if (!modeSure) throw new Error('Promo : le fil ne répond pas');
    if (v2()) {
      const out = await social.purge();
      if (out.failed) throw new Error('Promo : tout n\'a pas pu être retiré du fil');
    }
    await takeBackCheers(id);
    await portraits.wipe();
    try { await deleteDoc(ref(id)); }
    catch (e) { if (e && e.code === 'permission-denied') return; throw e; } // promo fermée : rien à supprimer
    // Les encouragements reçus partent avec la fiche (au mieux : la fiche, elle, est déjà supprimée)
    try {
      const snap = await getDocs(collection(db, 'profiles', id, 'cheers'));
      const gone = [];
      snap.forEach(d => gone.push(deleteDoc(doc(db, 'profiles', id, 'cheers', d.id))));
      await Promise.all(gone);
    } catch (e) { warn(e); }
    me = null; lastPublished = ''; myCheers = 0; fans.clear(); news = null;
    list = list.filter(p => p.id !== id);
    feed.posts = feed.posts.filter(p => p.uid !== id);
  }

  async function leave() {
    const id = uid();
    if (!id || !me) return;
    if (!online()) { ui.toast('Pas de réseau : rien n\'a été supprimé. Recommencez quand il sera revenu.', 'warn', { duration: 8000 }); return; }
    if (!confirm(v2()
      ? 'Quitter la promo ?\n\nVotre fiche, vos publications, vos réponses et vos réactions seront supprimées. Votre journal, lui, ne change pas.'
      : 'Quitter la promo ?\n\nVotre fiche et vos notes partagées seront supprimées. Votre journal, lui, ne change pas.')) return;
    $('ppLeave').disabled = true;
    try {
      await purge();
    } catch (e) {
      warn(e);
      ui.toast('Impossible de tout supprimer pour le moment. Réessayez dans un instant.', 'warn');
      return;
    } finally { $('ppLeave').disabled = false; }
    ui.closeModal('promoModal');
    notify();
    ui.toast('Vous avez quitté la promo. Votre fiche est supprimée.', '');
    render();
    if (v2()) loadFeed({ force: true });         // mes réponses et mes cœurs, sous les publications des autres
  }

  async function copyLink() {
    const link = profileLink();
    try {
      await navigator.clipboard.writeText(link);
      ui.toast('Lien copié. Il s\'ouvre sans compte.', 'success');
    } catch {
      const input = $('ppLink');
      if (input) { input.focus(); input.select(); }
      ui.toast('Sélectionnez le lien pour le copier.', '');
    }
  }

  /* ---------- Publier ---------- */

  const myProfile = () => ({ name: me.name, kind: me.kind || 'these' });

  /** Pourquoi cela n'a pas marché, dit simplement. */
  function whyNot(e, what) {
    const code = e && e.code;
    const isReply = what === 'reply';
    if (code === 'social/too-fast') {
      const gap = isReply ? LIMITS.replyGap : LIMITS.postGap;
      const wait = Math.max(1, Math.min(gap, Number(e.wait) || gap));
      return `${isReply ? 'Une réponse' : 'Une publication'} toutes les ${gap} secondes : encore ${wait}\u00A0s.`;
    }
    if (code === 'social/daily-cap') return isReply ? `${LIMITS.repliesPerDay} réponses par jour : la suite demain.` : `${LIMITS.postsPerDay} publications par jour : la suite demain.`;
    if (code === 'social/gone') return 'Cette publication n\'existe plus.';
    if (code === 'social/full') return `Cette publication a atteint ${LIMITS.repliesPerPost} réponses.`;
    if (code === 'social/denied') return 'Refusé par la promo. Rechargez la page ; si cela se répète, votre accès au fil a peut-être été suspendu.';
    return online() ? 'Impossible pour le moment. Réessayez dans un instant.' : 'Vous êtes hors ligne : la promo attend le réseau.';
  }

  /** La nouvelle publication prend sa place en tête du fil (si la salle affichée est la sienne). */
  function addToFeed(p) {
    if (!p || feed.key === null) return;
    if (KINDS.includes(room) && room !== p.kind) return;
    if (!feed.posts.some(x => x.id === p.id)) feed.posts.unshift(p);
    feed.sent.unshift(p.id);
    renderFeed();
    flash(p.id);
  }

  /**
   * Avant d'écrire dans le fil : ma fiche publiée porte bien mon pseudonyme et mon type d'écrit
   * (les règles comparent). Rend false, et dit pourquoi, quand ce n'est pas possible.
   */
  async function readyToWrite() {
    if (!me) { ui.toast('Rejoignez la promo pour participer au fil.', ''); openProfile(); return false; }
    if (me.cg !== 1) { openCharter(); return false; }
    if (!online()) { ui.toast('Vous êtes hors ligne : la promo attend le réseau.', 'warn'); return false; }
    if (await publishNow()) return true;
    ui.toast('Impossible de joindre la promo pour le moment.', 'warn');
    return false;
  }

  async function post() {
    const input = $('promoText');
    if (!v2()) {
      const t = cut(input.value, 240);
      if (!t) { input.focus(); return; }
      const notes = me && me.notes;
      if (await addNote(t, 0)) { input.value = ''; ui.toast('Publié dans le fil de la promo.', 'success'); }
      else {
        // Annoncée comme refusée : elle ne partira pas plus tard. Une note du journal, elle, attend le réseau.
        if (me) me = { ...me, notes };
        ui.toast('Publication impossible pour le moment.', 'warn');
      }
      return;
    }
    const text = cleanText(input.value, LIMITS.post);
    if (!text) { input.focus(); return; }
    if (busy) return;
    busy = true;
    $('promoSend').disabled = true;
    try {
      if (!await readyToWrite()) return;
      if (ticked && $('promoStats').checked) {         // cochée d'avance : le choix a pu changer depuis, ou ailleurs
        // Sans réponse du serveur, rien ne le garantit : le message part sans les chiffres
        if (!await refreshChoice() || keepsQuiet(me)) $('promoStats').checked = false;
      }
      const stats = $('promoStats').checked ? Object.fromEntries(figures().map(([k, v]) => [k, v])) : null;
      const p = await social.publish({ text, tag, stats, profile: myProfile() });
      input.value = '';
      tag = '';
      composing = false;
      $('promoStats').checked = ticked = false;
      without.clear();
      if (document.activeElement === input) input.blur();
      renderComposer();
      addToFeed(p);
      ui.toast('Publié dans le fil.', 'success');
    } catch (e) {
      warn(e);
      ui.toast(whyNot(e, 'post'), 'warn');
    } finally { busy = false; $('promoSend').disabled = false; }
  }

  /**
   * Une note du journal partagée avec la promo (case cochée dans « J'ai écrit »).
   * Fil ouvert : une publication « Séance », avec les pages du jour, sauf si l'on garde son avancement pour soi.
   * Promo d'origine : une note sur ma fiche.
   */
  async function addNote(text, pages) {
    if (v2()) {
      if (!canWrite() || !cleanText(text, LIMITS.post)) return false;
      try {
        lastPublished = '';                   // relire le compte : le choix a pu changer ailleurs
        if (!await publishNow()) throw new Error('fiche');
        const s = ctx.stats();
        const stats = keepsQuiet(me) ? null : { pct: s.pct, p: numIn(pages, 0, 300), streak: s.streak > 1 ? s.streak : 0 };
        addToFeed(await social.publish({ text, tag: 'seance', stats, profile: myProfile() }));
        return true;
      } catch (e) {
        warn(e);
        ui.toast(`La note est dans votre journal, mais pas dans le fil. ${whyNot(e, 'post')}`, 'warn', { duration: 8000 });
        return false;
      }
    }
    const t = cut(text, 240);
    if (!t || !me || available !== true) return false;
    me = { ...me, notes: [{ d: todayKey(), t, p: numIn(pages, 0, 99) }].concat(me.notes || []).slice(0, MAX_NOTES) };
    lastPublished = '';
    const ok = await publishNow();
    if (ok) render();
    return ok;
  }

  async function removeNote(index) {
    if (!me || !Array.isArray(me.notes) || !me.notes[index]) return;
    const before = me;
    me = { ...me, notes: me.notes.filter((_, i) => i !== index) };
    lastPublished = '';
    const ok = await publishNow();
    if (!ok && me) me = before;
    render();
    ui.toast(ok ? 'Note retirée du fil.' : 'Impossible de retirer la note pour le moment.', ok ? '' : 'warn');
  }

  /** Signaler une note partagée (les notes d'avant le fil). */
  async function report(targetId, index) {
    const id = uid();
    const p = list.find(x => x.id === targetId);
    if (!id || !p) return;
    if (!confirm('Signaler ce message à la personne qui gère Le Journal de Bord ?')) return;
    try {
      await setDoc(doc(db, 'reports', `${id}_${targetId}_${Date.now()}`), {
        by: id, target: targetId, name: p.name, text: (p.notes[index] && p.notes[index].t) || '', at: new Date().toISOString(),
      });
      ui.toast('Signalement envoyé. Merci.', 'success');
    } catch (e) {
      warn(e);
      ui.toast('Signalement impossible pour le moment.', 'warn');
    }
  }

  /* ---------- Encouragements ---------- */

  /** Compte mes encouragements de la semaine et annonce, une seule fois, ceux que je n'ai pas encore vus. */
  async function loadMyCheers() {
    const id = uid();
    if (!id) return;
    try {
      const snap = await getDocs(collection(db, 'profiles', id, 'cheers'));
      if (uid() !== id) return;
      const seenKey = 'jdb_cheers_seen_' + id;
      const seen = lsGet(seenKey);
      let n = 0;
      let newest = seen;
      const fresh = [];
      snap.forEach(d => {
        const c = d.data() || {};
        const at = cut(c.at, 30);
        if (c.w === week()) n++;
        if (c.w === week() || at > seen) fans.set(d.id, cut(c.name, 30) || 'Quelqu\'un');
        if (at && at > seen) { fresh.push({ id: d.id, name: cut(c.name, 30) || 'Quelqu\'un' }); if (at > newest) newest = at; }
      });
      myCheers = n;
      renderMe();
      if (fresh.length) {
        lsSet(seenKey, newest);
        const [a, b] = fresh.map(f => f.name);
        const name = fresh.length === 1 ? a : fresh.length === 2 ? `${a} et ${b}` : `${a}, ${b} et ${fresh.length - 2} autre${fresh.length > 3 ? 's' : ''}`;
        ui.announce('', '', { key: 'cheers', duration: 8000, card: { face: face(fresh[0].id, a), name, text: `vous encourage${fresh.length > 1 ? 'nt' : ''}. La promo croit en vous (elle, au moins).` } });
      }
    } catch (e) { warn(e); }
  }

  async function cheer(targetId) {
    const id = uid();
    if (!id || targetId === id) return;
    if (!me) { joinFirst(() => cheer(targetId), 'Rejoignez la promo pour encourager les autres.'); return; }
    try {
      await setDoc(doc(db, 'profiles', targetId, 'cheers', id), { w: week(), at: new Date().toISOString(), name: cut(me.name, 30) });
      ui.toast('Encouragement envoyé. Ça compte plus qu\'on ne croit.', 'success');
      document.querySelectorAll(`[data-cheer="${CSS.escape(targetId)}"]`).forEach(b => { b.textContent = 'Encouragé·e cette semaine'; b.disabled = true; });
    } catch (e) {
      warn(e);
      ui.toast('Encouragement impossible pour le moment.', 'warn');
    }
  }

  /* ---------- Une ligne sur le tableau de bord : ce qui s'est dit depuis ma dernière visite ---------- */

  const SEEN_KEY = () => `jdb_fil_vu_${uid()}`;
  const TOLD_KEY = () => `jdb_fil_dit_${uid()}`;      // les publications déjà montrées sur le tableau de bord : { identifiant: jour }
  /** Une question, un coup de mou, et personne n'a encore répondu. */
  const waits = p => !p.replies && !p.room && (p.tag === 'question' || p.tag === 'mou') && p.uid !== uid() && !isMuted(p.uid)
    && social.now() - p.at < WAIT_DAYS * 86400000;
  /** Ce que l'on m'a répondu et que je n'ai pas lu : sous une de mes publications, ou dans une discussion où j'ai parlé. */
  const unread = () => (news ? news.items : []).filter(it => it.replies > 0 && it.post && !isMuted(it.post.uid)
    && social.now() - timeOfReply(it.post.lc) < LINE_DAYS * 86400000).sort((a, b) => timeOfReply(b.post.lc) - timeOfReply(a.post.lc))[0] || null;
  /** La réponse à annoncer, avec ses mots : { it, r }, ou null (pas encore lue ici, ou de moi). */
  function heard() {
    const it = unread();
    const got = it ? lasts.get(it.post.id) : null;
    const r = got && got.key === lastKey(it.post) ? got.reply : null;
    return r && r.uid !== uid() && !isMuted(r.uid) ? { it, r } : null;
  }
  async function loadHeard() {
    const it = unread();
    if (it) await loadLast(it.post);
    ctx.onLine();
  }
  /**
   * La publication la plus récente que je n'ai pas vue : une question qui attend d'abord, et de préférence de quelqu'un
   * qui écrit la même chose que moi. Rien de nouveau, rien à l'écran. Cinq lectures au plus, une fois par demi-heure.
   */
  async function loadLine() {
    const id = uid();
    if (!v2() || !id || ctx.visible() || Date.now() - lineAt < LINE_TTL) return;
    lineAt = Date.now();
    loadNews(false);
    try {
      const { posts } = await social.feed({ n: 5 });
      if (uid() !== id || ctx.visible()) return;
      const since = Math.max(Number(lsGet(SEEN_KEY())) || 0, social.now() - LINE_DAYS * 86400000);
      // Un salon en cours a sa propre annonce ; terminé, il n'est plus une nouvelle
      const fresh = posts.filter(p => p.uid !== id && !isMuted(p.uid) && p.at > since && !(p.room && p.room.type === 'now'));
      // Une publication ne se montre qu'une journée : le lendemain, une autre, ou rien
      const today = todayKey();
      let told = {};
      try { told = JSON.parse(lsGet(TOLD_KEY()) || '{}') || {}; } catch { /* illisible : on repart de rien */ }
      const free = fresh.filter(p => !told[p.id] || told[p.id] === today);
      const near = l => l.find(p => p.kind === ctx.kind()) || l[0];
      line = free.find(p => told[p.id]) || near(free.filter(waits)) || near(free) || null;
      if (line && !told[line.id]) lsSet(TOLD_KEY(), JSON.stringify(Object.fromEntries([...Object.entries(told).slice(-19), [line.id, today]])));
    } catch (e) { warn(e); }
    ctx.onLine();
  }
  /** Une réponse reçue. */
  function heardLine() {
    const h = v2() && me ? heard() : null;
    if (!h) return null;
    const { post: p } = h.it;
    const toMe = h.it.type === 'post' || h.r.text.includes(`@${me.name}`);
    const did = !toMe ? 'a continué la discussion' : h.it.type !== 'post' || !p.room ? 'vous a répondu' : p.room.type === 'rdv' ? 'a répondu à votre rendez-vous' : 'a écrit dans votre salon';
    return { key: h.r.id, name: (byId(h.r.uid) || h.r).name, says: true, text: `${did} : ${h.r.text}`, icon: 'bubble', go: () => goTo(p.id) };
  }
  /** Une publication du fil. */
  function feedLine() {
    if (!line) return null;
    const p = line;
    // « Marge à gauche » a l'air d'une fonction du site : on dit d'abord que c'est quelqu'un. Son pseudonyme est sur sa publication
    const how = p.room ? 'propose' : p.tag === 'question' ? 'demande' : p.tag === 'mou' ? 'a un coup de mou' : 'raconte';
    return { key: ensemble.NEWS, name: 'Quelqu\'un', says: true, text: `${how}, dans la promo : « ${textOf(p).trim()} »`, icon: 'bubble', go() { ctx.setView('promo'); openTalk(p.id); } };
  }
  /** Ce que j'ai fermé aujourd'hui sur le tableau de bord : on n'y revient que demain. */
  const SHUT_KEY = () => `jdb_ligne_${uid()}`;
  const shutToday = () => { try { const x = JSON.parse(lsGet(SHUT_KEY()) || '{}'); return x.day === todayKey() && Array.isArray(x.keys) ? x.keys : []; } catch { return []; } };
  function hush(key) {
    const keys = shutToday();
    if (!keys.includes(key)) lsSet(SHUT_KEY(), JSON.stringify({ day: todayKey(), keys: [...keys, key] }));
    ctx.onLine();
  }
  /** Une seule ligne, la plus pressée : le salon qui vient de finir, mon rendez-vous, une réponse reçue, un salon ouvert, le rendez-vous du jour, le fil. */
  function homeLine() {
    const { over, soon, open: on, day } = ensemble.lines;
    const shut = uid() ? shutToday() : [];
    for (const f of [over, soon, heardLine, on, day, feedLine]) {
      const l = f();
      if (l && !shut.includes(l.key)) return { close: () => hush(l.key), ...l };
    }
    return null;
  }
  /** La promo est à l'écran : ce qui s'y trouve n'est plus nouveau. */
  function sawFeed() {
    lsSet(SEEN_KEY(), String(social.now()));
    line = null;
    lineAt = 0;
    ctx.onLine();
  }

  /* ---------- La page « La promo » ---------- */

  async function loadList(force) {
    if (available !== true) return;
    if (!force && Date.now() - listAt < LIST_TTL && list.length) return;
    try {
      const snap = await getDocs(query(collection(db, 'profiles'), orderBy('updatedAt', 'desc'), limit(100)));
      const out = [];
      snap.forEach(d => { const p = cleanProfile(d.id, d.data()); if (p) out.push(p); });
      list = out;
      listAt = Date.now();
      placeFaces();
    } catch (e) {
      warn(e);
      if (!list.length) ui.setHTML('promoRank', '<li class="promo-empty">Impossible de joindre la promo pour le moment.</li>');
    }
  }

  /** Puis-je mettre une photo ? L'invitation sous le champ le dit alors. */
  function offerPhoto() { if (canWrite() && !me.ph) portraits.probe().then(() => { if (me) renderMe(); }); }

  async function open() {
    if (available !== true) return;
    if (!modeSure) { await findMode(uid()); notify(); }
    pane = 'fil';
    render();
    showRoom();
    await loadList(false);
    render();
    showRoom();
    if (v2()) {
      ui.unsay('salon');                       // les salons ouverts sont en tête du fil
      if (ctx.visible()) ensemble.watch(true);
      loadFeed();
      loadNews(false);
      sawFeed();
      offerPhoto();
      if (!poll) poll = setInterval(peek, POLL);
    }
    if (me) loadMyCheers();
  }

  function mine() {
    const id = uid();
    if (!me || !id) return null;
    const quiet = keepsQuiet(me);
    return cleanProfile(id, { ...me, ...(quiet ? NO_STATS : ctx.stats()), week: quiet ? '' : week(), ...(v2() ? { kind: ctx.kind() } : {}) });
  }

  function everyone() {
    const id = uid();
    const m = mine();
    const others = list.filter(p => p.id !== id);
    return m ? [m, ...others] : others;
  }
  const byId = id => (id === uid() ? mine() : list.find(p => p.id === id)) || null;
  /** Qui est dans la salle affichée ? */
  function inRoom(p) {
    if (!v2() || !room) return true;
    if (room === 'subs') return p.id === uid() || follows(p.id);
    return p.kind === room;
  }

  /** Des membres que la liste ne contient pas : leur nom arrive un peu après, et ce qui l'attendait se redessine. */
  async function fetchNames(uids) {
    const missing = uids.filter(u => !byId(u) && !names.has(u)).slice(0, 12);
    if (!missing.length) return;
    missing.forEach(u => names.set(u, ''));
    await Promise.all(missing.map(async u => {
      try { const s = await getDoc(ref(u)); const p = s.exists() ? cleanProfile(u, s.data()) : null; names.set(u, p ? p.name : ''); stamps.set(u, p ? p.ph : 0); } catch (e) { warn(e); }
    }));
    ensemble.named();
  }

  /** Le visage d'un membre : sa photo s'il en a mis une, ses initiales sinon (et le temps qu'elle arrive), sur sa teinte. */
  const photoTag = id => { const at = portraits.url(id); return at ? `<img src="${at}" alt="" />` : ''; };
  const face = (id, name, cls = '') => `<span class="avatar tone-${tone(id)}${cls}" data-face="${esc(id)}" aria-hidden="true">${esc(initials(name))}${photoTag(id)}</span>`;
  /** Sans compte, on ne voit pas de photo. */
  const plainFace = (id, name, cls = '') => `<span class="avatar tone-${tone(id)}${cls}" aria-hidden="true">${esc(initials(name))}</span>`;
  /** Une photo arrive, change ou s'en va : partout où ce visage est à l'écran. */
  function showFace(id) {
    const tag = photoTag(id);
    for (const el of document.querySelectorAll(`[data-face="${CSS.escape(id)}"]`)) {
      const img = el.querySelector('img');
      if (img) img.remove();
      if (tag) el.insertAdjacentHTML('beforeend', tag);
    }
  }
  /** La liste des membres dit qui a une photo : les visages déjà à l'écran la prennent. */
  function placeFaces() {
    for (const id of new Set([...document.querySelectorAll('[data-face]')].map(el => el.dataset.face))) if (portraits.url(id)) showFace(id);
  }

  function renderMe() {
    const el = $('promoMe');
    if (!el) return;
    const m = mine();
    $('promoJoin').classList.toggle('hidden', !!m);
    $('promoCompose').classList.toggle('hidden', !(v2() ? canWrite() : m));
    el.classList.toggle('hidden', !m);
    if (!m) return;
    ui.setHTML('promoFace', face(m.id, m.name) + (canWrite() && portraits.open() && !me.ph ? `<span class="face-add" aria-hidden="true">${ui.icon('plus')}</span>` : ''));
    $('promoFace').setAttribute('aria-label', canWrite() && portraits.open() && !me.ph ? 'Ma fiche : ajouter une photo' : 'Ma fiche');
    // Ni photo ni présentation : une invitation, une fois, que l'on referme
    $('promoIntro').classList.toggle('hidden', !canWrite() || !!me.ph || !!me.bio || !!lsGet(INTRO_KEY));
    ui.setText('promoIntroT', `${portraits.open() ? 'Une photo et deux lignes sur vous' : 'Deux lignes sur vous'}\u00A0: on répond plus volontiers à quelqu'un qu'à des initiales.`);
    ui.setText('promoIntroGo', portraits.open() ? 'Me présenter, avec ma photo' : 'Me présenter en deux lignes');
    const cheers = myCheers > 0 ? ` · ${myCheers} encouragement${myCheers > 1 ? 's' : ''} cette semaine` : '';
    el.innerHTML = `<div class="pm-top">${face(m.id, m.name)}
        <div><div class="pm-who">${esc(m.name)}</div>
        <div class="pm-stats">${m.shown ? `${m.pct}\u00A0% · ${fmt1(m.weekPages)} p. cette semaine${m.streak > 1 ? ` · ${m.streak} jours de suite` : ''}` : 'Avancement gardé pour vous'}${cheers}</div></div></div>
      <div class="pm-links">
        <button type="button" class="link-btn" onclick="openPromoProfile()">Ma fiche</button>
        ${m.shown ? '<button type="button" class="link-btn" onclick="copyProfileLink()">Copier le lien de ma fiche</button>' : ''}
        ${v2() ? '<button type="button" class="link-btn" onclick="promoDo(\'charter\')">La charte</button>' : ''}
      </div>`;
  }

  /** La colonne de côté : la modération, pour qui en a la charge. */
  function renderSide() {
    const el = $('promoMod');
    if (el) el.classList.toggle('hidden', !(v2() && admin));
    ui.setText('pmWait', modList.length ? plural(modList.length, 'signalement à lire', 'signalements à lire') : 'Rien à lire.');
  }

  /** Les salles, chacune avec sa photo, son nom et combien on y est. */
  function renderRooms(all) {
    $('promoRooms').classList.toggle('hidden', !v2());
    if (!v2()) return;
    const counts = { '': all.length, subs: me ? Object.keys(following()).length : 0 };
    for (const p of all) counts[p.kind] = (counts[p.kind] || 0) + 1;
    // Tout le monde, puis la mienne, puis les personnes que je suis ; les autres salles après
    const kind = ctx.kind();
    const rooms = ['', kind, ...(counts.subs ? ['subs'] : []), ...KINDS.filter(k => k !== kind && counts[k])];
    if (!rooms.includes(room)) room = '';
    ui.setHTML('promoRooms', rooms.map(k => [k, ROOM_SHORT[k] || wordsFor(k).room, counts[k] || 0]).map(([k, label, n]) =>
      `<button type="button" class="room${room === k ? ' active' : ''}" aria-pressed="${room === k}" onclick="promoDo('room', '${k}')">
        <span class="room-ph">${k === 'subs' ? ui.icon('users') : `<img src="${photo(k)}-s.webp" srcset="${photo(k)}-s.webp 240w, ${photo(k)}-t.webp 480w" sizes="(max-width: 1179px) 62px, 168px" alt="" width="240" height="240" loading="lazy" decoding="async" />`}</span>
        <span class="room-t"><span class="room-name">${esc(label)}</span>${n ? ` <span class="room-n">${k === 'subs' ? plural(n, 'suivi', 'suivis') : plural(n, 'membre', 'membres')}</span>` : ''}</span></button>`).join(''));
  }
  /** Sur téléphone la rangée des salles défile : celle où l'on est reste sous les yeux. */
  function showRoom() {
    const row = $('promoRooms');
    const on = row && row.querySelector('.room.active');
    if (on && row.scrollWidth > row.clientWidth) row.scrollLeft = on.offsetLeft - (row.clientWidth - on.offsetWidth) / 2;
  }

  /** En haut de la page : la photo de la salle, son nom, qui s'y trouve. */
  function renderCover(all) {
    const inKind = v2() && KINDS.includes(room);
    ui.setText('promoTitle', inKind ? wordsFor(room).room : v2() && room === 'subs' ? 'Abonnements' : 'La promo');
    const img = $('promoPhoto');
    const src = `${photo(inKind ? room : '')}.webp`;
    if (img.getAttribute('src') !== src) img.setAttribute('src', src);
    const pages = all.reduce((s, p) => s + weekPagesOf(p), 0);
    const who = v2() && room === 'subs' ? plural(Object.keys(following()).length, 'membre suivi', 'membres suivis') : plural(all.length, 'membre', 'membres');
    // « 7 membres » mène à la liste, et ramène au fil
    ui.setHTML('promoFacts', [
      v2() ? `<button type="button" class="cover-link" aria-pressed="${pane === 'members'}" onclick="promoDo('pane', '${pane === 'members' ? 'fil' : 'members'}')">${who}</button>` : who,
      pages > 0 ? `<span>${inPages(pages, fmt1)} ${pages >= 1.95 ? 'écrites' : 'écrite'} cette semaine</span>` : '',
    ].filter(Boolean).join(v2() ? ' ' : ' · '));
    renderTogether();
  }
  /** Le bouton « Écrire ensemble » : il ramène au salon quand on y est. */
  function renderTogether() {
    const b = $('promoTogether');
    b.classList.toggle('hidden', !canWrite());
    ui.setText('promoTogetherTxt', ctx.chrono.room() ? 'Revenir au salon' : 'Écrire ensemble');
  }

  /** Le champ « Publier » : une ligne au repos, ses outils quand on s'en sert. */
  function renderComposer() {
    const input = $('promoText');
    const open = !v2() || composing;
    input.maxLength = v2() ? LIMITS.post : 240;
    $('promoCompose').classList.toggle('open', open);
    $('promoTools').classList.toggle('hidden', !v2() || !open);
    $('promoSend').classList.toggle('hidden', !open);
    $('promoCharter').classList.toggle('hidden', !(v2() && me && me.cg !== 1));
    input.placeholder = postIdea(todayKey());
    grow(input);
    if (!v2()) return;
    document.querySelectorAll('#promoTags .tag-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tag === tag);
      b.setAttribute('aria-pressed', String(b.dataset.tag === tag));
    });
    ui.setText('promoCount', `${input.value.length}\u00A0/\u00A0${LIMITS.post}`);
    $('promoCount').classList.toggle('hidden', input.value.length < LIMITS.post * 0.8);   // utile quand la place vient à manquer
    ui.setHTML('promoAs', me ? `Publié sous le nom <b>${esc(me.name)}</b>` : '');
    if (open) { renderFigures(); composerInSight(); }
  }
  /** Ce qui part avec « Joindre mon avancée » : chaque chiffre qui dit quelque chose, sauf ceux que j'ai retirés. */
  const allFigures = () => {
    const s = ctx.stats();
    return [
      ['pct', s.pct, s.pct > 0 && `${s.pct}\u00A0% ${ofKind(ctx.kind())}`],
      ['p', s.todayPages, s.todayPages > 0 && `+${inPages(s.todayPages, fmt1)} aujourd'hui`],
      ['streak', s.streak, s.streak > 1 && `${s.streak} jours de suite`],
    ].filter(f => f[2]);
  };
  const figures = () => allFigures().filter(([k]) => !without.has(k));
  function renderFigures() {
    const box = $('promoStats');
    $('promoStatsRow').classList.toggle('hidden', !allFigures().length);
    const list = box.checked ? figures() : [];
    $('promoFigures').classList.toggle('hidden', !list.length);
    ui.setHTML('promoFigures', list.map(([k, , text]) => `<button type="button" class="fig" aria-label="Ne pas joindre : ${text}" onclick="promoDo('drop', '${k}')">${text}${ui.icon('x')}</button>`).join(''));
  }
  /** Un chiffre que je ne veux pas joindre. Le dernier retiré, il n'y a plus rien à joindre. */
  function dropFigure(k) {
    without.add(k);
    ticked = false;
    if (!figures().length) { $('promoStats').checked = false; without.clear(); }
    renderFigures();
    $('promoStats').focus({ preventScroll: true });
  }
  /** Un champ de texte qui prend la hauteur de ce qu'on y écrit. */
  function grow(t) {
    t.style.height = 'auto';
    if (t.scrollHeight) t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`;
  }
  function compose(on) {
    if (on === composing || !v2()) return;
    // Un clic ailleurs ne replie que ce qui est vide
    if (!on && ($('promoText').value.trim() || tag)) return;
    composing = on;
    renderComposer();
  }

  /** Un texte proposé d'ailleurs (« Défi réussi… ») : posé dans le champ, à relire avant de publier. */
  function draft(text, t = '', stats = false) {
    if (!v2()) return;
    if (pane !== 'fil') act('pane', 'fil');
    const el = $('promoText');
    // Qui garde ses chiffres pour soi ne trouve jamais la case cochée d'avance : elle reste à toucher
    if (!el.value.trim()) {
      el.value = text;
      tag = t;
      if (stats) {
        const box = $('promoStats');
        without.clear();
        box.checked = ticked = !keepsQuiet(me);
        if (ticked) refreshChoice().then(() => { if (ticked && keepsQuiet(me)) { box.checked = ticked = false; renderComposer(); } });
      }
    }
    composing = true;
    renderComposer();
    el.focus({ preventScroll: true });
    el.setSelectionRange(el.value.length, el.value.length);
    $('promoCompose').scrollIntoView({ block: 'center' });
  }

  function render() {
    if (available !== true || !$('promoRank')) return;
    const id = uid();
    const everybody = v2() ? everyone().filter(p => !isMuted(p.id)) : everyone();        // une personne masquée ne se voit ni ne se compte
    renderRooms(everybody);
    const all = everybody.filter(inRoom);
    renderCover(all);
    renderMe();
    renderSide();
    renderComposer();
    renderBell();
    // Fil ouvert : chaque publication est une carte ; dans la promo d'origine, les notes tiennent dans une seule
    $('paneFil').classList.toggle('card', !v2());
    $('paneFil').classList.toggle('open-feed', v2());
    $('viewPromo').dataset.pane = v2() ? pane : 'all';
    $('paneFil').classList.toggle('hidden', v2() && pane !== 'fil');
    $('paneRank').classList.toggle('hidden', v2());
    $('paneMembers').classList.toggle('hidden', !(v2() && pane === 'members'));
    if (v2()) { renderMembers(all); renderFeed(); return; }

    renderRank(all, id);
    ui.setHTML('promoFeed', notesHTML(all, id)
      || '<p class="promo-empty">Le fil est encore vide. Une astuce, une petite victoire, un coup de mou : tout se partage.</p>');
  }

  /** La promo d'origine : les pages de la semaine, des plus nombreuses aux moins nombreuses. Le fil, lui, ne classe personne. */
  function renderRank(all, id) {
    ui.setText('promoWeek', `semaine ${isoWeek().week}`);
    ui.setText('promoLead', promoLead(all.length, all.reduce((s, p) => s + weekPagesOf(p), 0), 'these'));
    const ranked = all.filter(p => p.shown);
    const active = ranked.filter(p => weekPagesOf(p) > 0).sort((a, b) => weekPagesOf(b) - weekPagesOf(a) || b.streak - a.streak);
    const idle = ranked.filter(p => !(weekPagesOf(p) > 0));
    const max = active.length ? weekPagesOf(active[0]) : 1;
    ui.setHTML('promoRank', active.length
      ? active.slice(0, 30).map((p, i) => {
        const title = rankTitle(i + 1, weekPagesOf(p), 'these');
        const meta = profileMeta(p);
        return `<li><button type="button" class="rank-item${i === 0 ? ' top1' : ''}${p.id === id ? ' me' : ''}" onclick="openFellow('${esc(p.id)}')">
            <span class="rk-pos" aria-hidden="true">${i + 1}</span>
            ${face(p.id, p.name)}
            <span class="rk-who"><span class="rk-name">${esc(p.name)}${p.id === id ? ' (vous)' : ''}</span>${meta ? `<span class="rk-meta">${esc(meta)}</span>` : ''}${title ? `<span class="rk-title">${title}</span>` : ''}</span>
            <span class="rk-pages">+${fmt1(weekPagesOf(p))}\u00A0p.</span>
            <span class="rk-bar meter"><span class="meter-fill" style="width:${Math.round((weekPagesOf(p) / max) * 100)}%"></span></span>
          </button></li>`;
      }).join('')
      : '<li class="promo-empty">Personne n\'a encore noté de page cette semaine. La première place est à prendre.</li>');
    ui.setHTML('promoIdle', idle.length
      ? 'En réflexion cette semaine : ' + idle.slice(0, 14).map(p =>
        `<button type="button" onclick="openFellow('${esc(p.id)}')">${esc(p.name)}${p.id === id ? ' (vous)' : ''}</button>`).join(', ')
        + (idle.length > 14 ? ` et ${idle.length - 14} autres.` : (/\.$/.test(idle[idle.length - 1].name) ? '' : '.')) // « Et al. » apporte son point
      : '');
  }

  /** Les notes partagées sur les fiches (la promo d'origine), les plus récentes d'abord. */
  function notesHTML(all, id) {
    const notes = [];
    for (const p of all) p.notes.forEach((n, i) => notes.push({ p, n, i }));
    notes.sort((a, b) => (a.n.d < b.n.d ? 1 : a.n.d > b.n.d ? -1 : 0));
    return notes.slice(0, 40).map(({ p, n, i }) => noteHTML(p, n, i, id)).join('');
  }

  function noteHTML(p, n, i, id) {
    const own = p.id === id;
    const actions = own
      ? `<button type="button" class="link-btn" onclick="removePromoNote(${i})">Retirer</button>`
      : `<button type="button" class="link-btn" data-cheer="${esc(p.id)}" onclick="cheerFellow('${esc(p.id)}')">Encourager</button>
         <button type="button" class="link-btn" onclick="reportNote('${esc(p.id)}', ${i})">Signaler</button>`;
    return `<article class="feed-item">
        <div class="fd-head">${ui.relDay(n.d)} · <button type="button" onclick="openFellow('${esc(p.id)}')">${esc(p.name)}${own ? ' (vous)' : ''}</button>${n.p ? ` · +${fmt1(n.p)} p.` : ''}</div>
        <p class="fd-text">${esc(n.t)}</p>
        <div class="fd-actions">${actions}</div>
      </article>`;
  }

  function followBtn(target, cls) {
    const on = follows(target);
    return `<button type="button" class="btn btn-neutral ${cls}" data-follow="${esc(target)}" aria-pressed="${on}" onclick="promoDo('follow', '${esc(target)}')">${on ? 'Abonné·e' : 'Suivre'}</button>`;
  }

  /**
   * Ce que l'on écrit ensemble, sans classer personne. À dix, un objectif commun : la dizaine de pages au-dessus de ce
   * que les mêmes membres ont fait la semaine d'avant. Les deux semaines se lisent dans leur calendrier, déjà là (aucune
   * lecture de plus) : il compte les pages écrites et les pages relues, d'un côté comme de l'autre.
   */
  function crewHTML(all) {
    const writers = all.filter(p => p.shown && weekPagesOf(p) > 0);
    if (writers.length < 2) return '';
    const said = `<p>${writers.length} membres ont écrit cette semaine.</p>`;
    const monday = mondayKey();
    const did = (from, to) => Math.round(all.filter(p => p.shown).reduce((s, p) => s + Object.entries(p.heat).reduce((t, [d, n]) => (d >= from && d < to ? t + n : t), 0), 0) * 10) / 10;
    const last = did(addDays(monday, -7), monday);
    if (writers.length < CROWD || last < 10) return said;
    const goal = (Math.floor(last / 10) + 1) * 10;
    const done = did(monday, addDays(monday, 7));
    const left = goal - done;
    return `${said}<div class="meter" role="img" aria-label="${Math.min(100, Math.round(done / goal * 100))} % de l'objectif commun"><div class="meter-fill" style="width:${Math.min(100, Math.round(done / goal * 100))}%"></div></div>
      <p>${left > 0.04 ? `Objectif commun : ${goal} pages écrites ou relues d'ici dimanche. Encore ${inPages(Math.round(left * 10) / 10, fmt1)}, à nous tous.` : `Objectif commun atteint : ${goal} pages écrites ou relues, à nous tous.`}</p>`;
  }

  const isFresh = p => { const d = p.joinedAt.slice(0, 10); return isDayKey(d) && diffDays(d, todayKey()) < FRESH; };
  function renderMembers(all) {
    const id = uid();
    const sorted = [...all].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
    ui.setHTML('promoCrew', typo(crewHTML(all)));
    ui.setHTML('promoMembers', sorted.length ? sorted.map(p => `<li class="member">
        <button type="button" class="member-main" onclick="openFellow('${esc(p.id)}')">
          ${face(p.id, p.name)}
          <span class="member-who"><span class="member-name">${esc(p.name)}${p.id === id ? ' (vous)' : ''}</span>
            <span class="member-meta">${esc([profileMeta(p, true), isFresh(p) ? 'vient d\'arriver' : ''].filter(Boolean).join(' · '))}</span>${p.bio ? `<span class="member-bio">${esc(p.bio)}</span>` : ''}</span>
        </button>
        ${p.id !== id && canWrite() ? followBtn(p.id, 'btn-sm') : ''}
      </li>`).join('') : `<li class="promo-empty">${room === 'subs' ? 'Vous ne suivez encore personne. Le bouton « Suivre » est sur chaque fiche.' : 'Personne dans cette salle pour l\'instant.'}</li>`);
  }

  /* ---------- Le fil ---------- */

  async function loadFeed({ more = false, force = false } = {}) {
    if (!v2()) return;
    const key = room;
    if (!more && !force && feed.key === key && !feed.error && Date.now() - feed.at < FEED_TTL) { renderFeed(); return; }
    if (more && (moreBusy || !feed.more)) return;
    const req = ++feedReq;
    if (more) moreBusy = true;
    else if (feed.key !== key) { feed = noFeed(key, true); renderFeed(); }
    try {
      const after = more ? feed.last : '';
      const r = key === 'subs'
        ? await social.feedOf(Object.keys(following()).concat(uid() || []), { after })
        : await social.feed({ room: key, after });
      if (req !== feedReq) return;
      const posts = more ? feed.posts.concat(r.posts.filter(p => !feed.posts.some(x => x.id === p.id))) : r.posts;
      // Une fois choisies, les questions en tête n'en bougent plus tant que le fil n'est pas relu : rien ne saute sous le doigt
      const lead = more ? feed.lead : posts.filter(waits).sort((a, b) => (b.kind === ctx.kind()) - (a.kind === ctx.kind())).slice(0, 2).map(p => p.id);
      feed = { ...noFeed(key), posts, lead, sent: more ? feed.sent : [], top: more ? feed.top : (posts[0] || {}).id || '', last: r.last, more: r.more, at: Date.now() };
      if (!more) $('promoNew').classList.add('hidden');
    } catch (e) {
      warn(e);
      if (req !== feedReq) return;
      feed = { ...feed, key, error: true, loading: false, at: 0 };
    } finally { if (more) moreBusy = false; }
    renderFeed();
  }

  function refresh() {
    $('promoNew').classList.add('hidden');
    $('paneFil').scrollIntoView({ block: 'start' });
    loadFeed({ force: true });
  }

  /**
   * Y a-t-il du nouveau en tête du fil ? (deux lectures toutes les deux minutes, promo affichée, onglet visible et aucune
   * fenêtre devant : un salon y reste ouvert une heure) Ni mes propres publications, ni un salon : il s'annonce lui-même, en haut.
   */
  async function peek() {
    tick();
    if (!v2() || !ctx.visible() || document.hidden || document.querySelector('.modal-overlay:not(.hidden)') || pane !== 'fil' || room === 'subs' || feed.key !== room || feed.error || feed.loading) return;
    const key = room;
    try {
      const { posts } = await social.feed({ room, n: 2 });
      if (feed.key !== key) return;
      const isNew = p => p.uid !== uid() && !isMuted(p.uid) && !(p.room && p.room.type === 'now') && (!feed.top || p.id < feed.top) && !feed.posts.some(x => x.id === p.id);
      if (posts.some(isNew)) $('promoNew').classList.remove('hidden');
    } catch { /* la prochaine fois */ }
  }

  /** Un message tel qu'il s'affiche : jamais interprété, et ses « ? » ne passent pas seuls à la ligne. */
  const say = text => esc(typo(text));
  const nameOf = p => { const prof = byId(p.uid); return prof ? prof.name : p.name; };
  /** Le texte d'une publication, tel qu'on le cite : un rendez-vous s'y lit sans son fuseau. */
  const textOf = p => (p.room ? sayRoom(p) : p.text);
  const when = at => `<time data-at="${at}" title="${esc(ago(at, social.now()))}">${esc(agoShort(at, social.now()))}</time>`;
  /** L'heure des publications avance avec la montre, sans relire le fil. */
  function tick() {
    document.querySelectorAll('#viewPromo [data-at], #talkModal [data-at]').forEach(t => {
      const s = agoShort(Number(t.dataset.at), social.now());
      if (t.textContent !== s) t.textContent = s;
    });
  }

  const likeLabel = p => `${p.mine ? 'Retirer mon cœur' : 'Mettre un cœur'}${p.total ? ` (${p.total})` : ''}`;
  const talkLabel = p => (p.replies ? `Ouvrir la discussion : ${plural(p.replies, 'réponse', 'réponses')}` : 'Répondre');
  /** Deux gestes, et deux seulement : le cœur et la bulle. */
  const gestures = p => `<div class="post-foot">
      ${p.room ? '' : `<button type="button" class="post-like${p.mine ? ' on' : ''}" data-like="${p.id}" aria-pressed="${!!p.mine}" aria-label="${likeLabel(p)}" onclick="promoDo('like', '${p.id}')">${ui.icon('heart')}<span class="n">${p.total || ''}</span></button>`}
      <button type="button" class="post-talk" data-talk="${p.id}" aria-label="${talkLabel(p)}" onclick="promoDo('talk', '${p.id}', true)">${ui.icon('bubble')}<span class="n">${p.replies || ''}</span></button>
    </div>`;

  function headHTML(p) {
    const own = p.uid === uid();
    const name = nameOf(p);
    const label = p.room ? ensemble.labelOf(p) : TAG_LABEL[p.tag];
    return `<header class="post-head">
        <button type="button" class="post-avatar" onclick="openFellow('${esc(p.uid)}')" aria-label="Fiche ${esc(sayOf(name))}">${face(p.uid, name)}</button>
        <div class="post-who">
          <p class="post-by"><button type="button" class="post-name" onclick="openFellow('${esc(p.uid)}')">${esc(name)}${own ? ' (vous)' : ''}</button> <span class="post-in">dans <button type="button" class="post-room" onclick="promoDo('room', '${p.kind}')">${esc(wordsFor(p.kind).room)}</button></span></p>
          <p class="post-meta">${label ? `<span class="post-tag tag-${p.tag}">${label}</span> · ` : ''}${when(p.at)}</p>
        </div>
        <button type="button" class="post-more" aria-label="Autres actions pour cette publication" onclick="promoDo('menu', '${p.id}')">${ui.icon('more')}</button>
      </header>`;
  }
  function statsHTML(p) {
    const st = p.stats ? [
      p.stats.pct ? `${p.stats.pct}\u00A0% ${ofKind(p.kind)}` : '',
      p.stats.pages ? `+${inPages(p.stats.pages, fmt1)}` : '',
      p.stats.streak > 1 ? `${p.stats.streak} jours de suite` : '',
    ].filter(Boolean) : [];
    return st.length ? `<p class="post-stats">${st.map(s => `<span>${s}</span>`).join('')}</p>` : '';
  }

  /** La dernière réponse, en bulle, sous la publication : on voit qu'on se parle, et un geste ouvre la suite. */
  function lastHTML(p) {
    // Une question que personne n'a relevée : la bulle vide est la mienne, le champ s'ouvre prêt à écrire
    if (!p.replies && waits(p)) {
      const m = me ? mine() : null;
      return `<button type="button" class="post-last ask" onclick="promoDo('talk', '${p.id}', 'now')">
        ${m ? face(m.id, m.name, ' avatar-sm') : `<span class="avatar avatar-sm">${ui.icon('pencil')}</span>`}
        <span class="bubble"><span class="bubble-t">${p.tag === 'question' ? 'Une piste, même courte\u00A0?' : 'Dites-lui un mot'}</span></span>
      </button>`;
    }
    if (!p.replies) return '';
    const got = lasts.get(p.id);
    const r = got && got.key === lastKey(p) ? got.reply : undefined;
    if (r === null || (r && isMuted(r.uid))) return p.replies > 1 || r === null ? `<button type="button" class="post-last bare" onclick="promoDo('talk', '${p.id}')"><span class="post-all">${plural(p.replies, 'réponse', 'réponses')}</span></button>` : '';
    const name = r ? (byId(r.uid) || r).name : '';
    return `<button type="button" class="post-last" aria-label="${talkLabel(p)}" onclick="promoDo('talk', '${p.id}')">
        ${r ? face(r.uid, name, ' avatar-sm') : '<span class="avatar avatar-sm"></span>'}
        <span class="bubble">${r ? `<b>${esc(name)}</b><span class="bubble-t">${say(r.text)}</span>` : '<span class="bubble-t wait">…</span>'}</span>
        ${p.replies > 1 ? `<span class="post-all">Voir les ${p.replies} réponses</span>` : ''}
      </button>`;
  }
  const lastKey = p => `${p.lc}/${p.replies}`;

  function postHTML(p) {
    return `<article class="post${p.uid === uid() ? ' mine' : ''}" data-post="${p.id}">
        ${headHTML(p)}
        <div class="post-body" onclick="promoDo('tap', '${p.id}', event)">
          ${p.room ? typo(ensemble.cardHTML(p)) : `<p class="post-text">${say(p.text)}</p>
          <button type="button" class="link-btn post-full hidden" onclick="promoDo('full', '${p.id}')">Lire la suite</button>
          ${statsHTML(p)}`}
        </div>
        ${gestures(p)}
        ${lastHTML(p)}
      </article>`;
  }

  /** Un texte long s'arrête à quelques lignes ; « Lire la suite » n'apparaît que s'il en reste. */
  function clampTexts(root) {
    root.querySelectorAll('.post-body').forEach(b => {
      const t = b.querySelector('.post-text');
      if (t) b.querySelector('.post-full').classList.toggle('hidden', t.classList.contains('all') || t.scrollHeight <= t.clientHeight + 4);
    });
  }
  function fullText(id) {
    const el = document.querySelector(`#promoFeed [data-post="${id}"] .post-text`);
    if (el) { el.classList.add('all'); clampTexts(el.closest('.post')); }
  }

  /** Ce qui entre à l'écran : l'aperçu de la dernière réponse d'une publication, la suite du fil. */
  function watchScreen() {
    if (eye) { eye.disconnect(); eye = null; }
    if (typeof IntersectionObserver === 'undefined') { feed.posts.forEach(loadLast); return; }
    eye = new IntersectionObserver(seen => {
      for (const e of seen) {
        if (!e.isIntersecting) continue;
        if (e.target.id === 'promoMore') { loadFeed({ more: true }); continue; }
        eye.unobserve(e.target);
        loadLast(postOf(e.target.dataset.post));
      }
    }, { rootMargin: '300px 0px' });
    document.querySelectorAll('#promoFeed .post').forEach(el => {
      const p = postOf(el.dataset.post);
      if (p && p.replies && (lasts.get(p.id) || {}).key !== lastKey(p)) eye.observe(el);
    });
    // (après un échec, la suite attend un geste : pas de nouvel essai en boucle)
    if (feed.more && !feed.error) eye.observe($('promoMore'));
  }
  async function loadLast(p) {
    if (!p || !p.replies) return;
    const key = lastKey(p);
    const got = lasts.get(p.id);
    if (got && got.key === key) return;
    lasts.set(p.id, { key, reply: undefined });
    let reply = null;
    try { reply = await social.lastReply(p); }
    catch (e) { warn(e); }
    if (!lasts.has(p.id)) return;
    lasts.set(p.id, { key, reply });
    paintLast(p);
  }
  function paintLast(p) {
    const el = document.querySelector(`#promoFeed [data-post="${p.id}"]`);
    if (!el) return;
    const old = el.querySelector('.post-last');
    if (old) old.remove();
    el.insertAdjacentHTML('beforeend', lastHTML(p));
  }

  function renderFeed() {
    const el = $('promoFeed');
    if (!el || !v2()) return;
    const shown = feed.posts.filter(p => !isMuted(p.uid) && !ensemble.hides(p));
    // Puis ce que je viens de publier, et les questions que personne n'a relevées ; le reste, du plus récent au plus ancien
    const first = [...feed.sent, ...feed.lead].map(id => shown.find(p => p.id === id)).filter(Boolean);
    let html = [...new Set([...first, ...shown])].map(postHTML).join('');
    if (!html) {
      const empty = feed.loading || feed.key === null ? 'Lecture du fil…'
        : feed.error ? 'Impossible de lire le fil pour le moment. <button type="button" class="link-btn" onclick="promoDo(\'refresh\')">Réessayer</button>'
          : room === 'subs' ? 'Rien ici pour l\'instant. Suivez des membres (bouton « Suivre » sur leur fiche) : leurs publications arriveront dans cette salle.'
            : canWrite() ? 'Le fil est encore vide ici. Une petite victoire, une question, un coup de mou : lancez-vous.' : me ? 'Le fil est encore vide ici. Acceptez la charte pour écrire la première publication.' : 'Le fil est encore vide ici. Rejoignez la promo pour écrire la première publication.';
      html = `<p class="promo-empty feed-empty">${empty}</p>`;
    }
    // Arrivé au bout du fil : les notes partagées du temps d'avant restent lisibles
    if (!feed.more && !feed.loading && !feed.error && feed.key !== null && room !== 'subs') {
      const old = notesHTML(everyone().filter(inRoom).filter(p => !isMuted(p.id)), uid());
      if (old) html += `<div class="feed-old"><h3 class="feed-sep">Avant le fil</h3>${old}</div>`;
    }
    const long = new Set([...el.querySelectorAll('.post-text.all')].map(t => t.closest('.post').dataset.post));
    // On écrit en ce moment : c'est en tête, à part des publications, quelle que soit la salle affichée
    el.innerHTML = ensemble.feedHTML() + html;
    long.forEach(fullText);
    clampTexts(el);
    $('promoMore').classList.toggle('hidden', !feed.more);
    watchScreen();
  }

  /** Une seule publication à réafficher : le reste du fil ne bouge pas. */
  function renderPost(id) {
    const p = postOf(id);
    const el = document.querySelector(`#promoFeed [data-post="${id}"]`);
    if (!p || !el) { if (feed.posts.includes(p)) renderFeed(); return; }
    const all = !!el.querySelector('.post-text.all');
    const buttons = '.post-foot button, .post-last, .post-name, .post-more';
    const at = el.contains(document.activeElement) ? [...el.querySelectorAll(buttons)].indexOf(document.activeElement) : -1;
    el.outerHTML = postHTML(p);
    const now = document.querySelector(`#promoFeed [data-post="${id}"]`);
    if (all) fullText(id);
    clampTexts(now);
    if (at >= 0) { const b = now.querySelectorAll(buttons)[at]; if (b) b.focus({ preventScroll: true }); }
    if ((lasts.get(id) || {}).key !== lastKey(p)) loadLast(p);
  }
  function flash(id) {
    const el = document.querySelector(`#promoFeed [data-post="${id}"]`);
    if (!el) return;
    el.classList.add('flash');
    setTimeout(() => el.classList.remove('flash'), 1600);
  }

  function dropFromFeed(id) {
    feed.posts = feed.posts.filter(p => p.id !== id);
    if (news) news = { ...news, items: news.items.filter(it => !it.post || it.post.id !== id) };
    lists.delete(id); lasts.delete(id); drafts.delete(id);
    if (talk && talk.id === id) ui.closeModal('talkModal');
    renderFeed();
  }

  /** La publication, où qu'elle soit affichée : dans le fil, ou ouverte par un lien. */
  const postOf = id => feed.posts.find(x => x.id === id) || ensemble.listed(id) || (talk && talk.id === id ? talk.post : null);

  /* ---------- Le cœur ---------- */

  function paintLike(p, pop) {
    document.querySelectorAll(`[data-like="${p.id}"]`).forEach(b => {
      b.classList.toggle('on', !!p.mine);
      b.classList.toggle('pop', !!pop && !!p.mine);
      b.setAttribute('aria-pressed', String(!!p.mine));
      b.setAttribute('aria-label', likeLabel(p));
      b.querySelector('.n').textContent = p.total || '';
    });
  }
  async function like(id) {
    const p = postOf(id);
    if (!p) return;
    if (!canWrite()) { joinFirst(() => { const x = postOf(id); if (x && !x.mine) like(id); }, 'Rejoignez la promo : votre cœur sera posé ensuite.'); return; }
    const before = { mine: p.mine, reactions: { ...p.reactions }, total: p.total };
    // Un cœur, ou rien. Les « Courage » et « Merci » d'avant comptent comme des cœurs ; le mien se retire de même.
    const next = p.mine ? '' : 'b';
    if (p.mine) p.reactions[p.mine]--; else p.reactions.b++;
    p.mine = next;
    p.total = p.reactions.b + p.reactions.c + p.reactions.m;
    paintLike(p, true);
    try { await social.react(id, next); }
    catch (e) {
      warn(e);
      if (e && e.code === 'social/gone') { ui.toast(whyNot(e), ''); dropFromFeed(id); return; }
      Object.assign(p, before);
      paintLike(p);
      ui.toast(whyNot(e), 'warn');
    }
  }

  /* ---------- La discussion : une publication, ses réponses en bulles, le champ en bas ---------- */

  const wide = () => typeof matchMedia === 'function' && matchMedia('(hover: hover) and (pointer: fine)').matches;

  /** Un geste sur le texte ouvre la discussion, sauf si l'on était en train de le sélectionner. */
  function tap(id, e) {
    if (e && e.target.closest('button, a')) return;
    if (String(getSelection())) return;
    openTalk(id);
  }

  async function openTalk(id, writing = false, atEnd = false) {
    let p = postOf(id);
    if (!p) { try { p = await social.getPost(id); } catch (e) { warn(e); } }
    if (!p) {
      const r = ctx.chrono.room();
      ui.toast(!online() ? 'Vous êtes hors ligne : la promo attend le réseau.' : r && r.id === id ? 'L\'annonce de ce salon n\'est plus là. Votre chrono, lui, continue.' : 'Cette publication n\'existe plus.', '');
      return;
    }
    closeTalk();
    const known = lists.get(id);
    talk = { id, post: p, list: known || (p.replies ? null : []), sure: false, sending: null, stop: null, atEnd };
    renderTalk();
    ui.openModal('talkModal');
    const box = $('tkText');
    box.value = drafts.get(id) || '';
    grow(box);
    $('tkBody').scrollTop = 0;
    if (atEnd && known) toEnd();
    if (writing && (wide() || writing === 'now') && canWrite()) box.focus({ preventScroll: true });
    ensemble.talkOpened();
    listen(talk);
  }

  /** La discussion ouverte se met à jour toute seule : les réponses des autres arrivent pendant qu'on lit. */
  function listen(t) {
    t.stop = social.watch(t.id, {
      post(p) {
        if (talk !== t) return;
        if (!p) {
          const r = ctx.chrono.room();
          ui.toast(r && r.id === t.id ? 'L\'annonce de ce salon n\'est plus là. Votre chrono, lui, continue.' : t.post.room ? 'Ce salon vient de fermer.' : 'Cette publication vient d\'être supprimée.', '');
          ensemble.dropped(t.post);
          dropFromFeed(t.id);
          return;
        }
        // Le compteur ne recule pas pendant que ma réponse part
        Object.assign(t.post, p);
        paintLike(t.post);
        paintCount(t.post);
        if (t.post.room) ensemble.talkChanged(t.post);
      },
      replies(list, sure) {
        if (talk !== t) return;
        // L'appareil n'en connaît qu'une partie : en ligne, on attend la liste entière
        if (!sure && !t.sure && list.length < t.post.replies && online()) return;
        const had = t.sure;
        const before = t.list ? t.list.length : 0;
        const low = nearEnd();
        t.list = list;
        t.sure = t.sure || sure;
        lists.set(t.id, list);
        if (sure) t.post.replies = list.length;
        renderReplies();
        paintCount(t.post);
        if (!had) { if (t.atEnd) toEnd(); }
        else if (list.length > before) { if (low) toEnd(); else $('tkNew').classList.remove('hidden'); }
        if (sure && !t.read) { t.read = true; markTalk(t); }
      },
      async error(e) {
        warn(e);
        if (talk !== t || t.list) return;
        // Pas d'écoute possible : une lecture simple
        try { t.list = await social.replies(t.id); lists.set(t.id, t.list); }
        catch (x) { warn(x); t.failed = true; }
        if (talk === t) renderReplies();
      },
    });
  }

  /** Ce que j'ai lu n'est plus une nouveauté. */
  async function markTalk(t, joined = false) {
    if (!me) return;
    try {
      const changed = await social.sawTalk(t.post, { joined });
      if (changed && news) { news = { ...news, items: news.items.filter(it => !it.post || it.post.id !== t.id) }; renderBell(); ctx.onLine(); }
    } catch (e) { warn(e); }
  }

  function closeTalk() {
    const t = talk;
    if (!t) return;
    talk = null;
    if (t.stop) t.stop();
    const box = $('tkText');
    if (box) { const v = box.value; if (v.trim()) drafts.set(t.id, v); else drafts.delete(t.id); }
    const m = $('talkModal');
    if (m) { m.style.top = ''; m.style.height = ''; m.style.bottom = ''; }
    // Le fil reprend ce que la discussion a changé : compteurs, dernière réponse
    if (t.list && t.sure) lasts.set(t.id, { key: lastKey(t.post), reply: t.list.length ? t.list[t.list.length - 1] : null });
    // La dernière réponse était à l'écran : elle est lue, même si le serveur n'a pas eu le temps de confirmer
    if (t.sure || (t.list || []).some(r => r.id === t.post.lc)) markTalk(t);
    if (ensemble.live().concat(feed.posts).some(p => p.id === t.id)) renderPost(t.id);
    if (t.post.room) ensemble.talkClosed();
  }

  function renderTalk() {
    const p = talk.post;
    const salon = p.room && p.room.type === 'now';       // son en-tête, avec le chrono, est dans ensemble.js
    ui.setText('tkTitle', p.room ? (p.room.type === 'rdv' ? 'Rendez-vous d\'écriture' : 'Salon d\'écriture') : wordsFor(p.kind).room);
    $('tkPost').classList.toggle('hidden', !!salon);
    ui.setHTML('tkPost', salon ? '' : `${headHTML(p)}${p.room ? typo(ensemble.cardHTML(p)) : `<p class="post-text all">${say(p.text)}</p>`}${statsHTML(p)}${gestures(p)}`);
    if (!salon) { $('tkText').placeholder = 'Votre réponse'; $('tkText').setAttribute('aria-label', 'Votre réponse'); }
    const can = canWrite();
    $('tkForm').classList.toggle('hidden', !can);
    $('tkJoin').classList.toggle('hidden', can);
    if (!can) ui.setHTML('tkJoin', `<button type="button" class="link-btn" onclick="promoDo('joinTalk')">${me ? 'Acceptez la charte' : 'Rejoignez la promo'}</button> pour répondre.`);
    $('tkNew').classList.add('hidden');
    renderReplies();
  }
  function paintCount(p) {
    document.querySelectorAll(`[data-talk="${p.id}"]`).forEach(b => { b.querySelector('.n').textContent = p.replies || ''; b.setAttribute('aria-label', talkLabel(p)); });
  }

  /** « @Marge Patiente » ressort dans le texte, quand la personne est dans la discussion. */
  function withMentions(text, names) {
    const safe = say(text);
    if (!names.length || !text.includes('@')) return safe;
    const alt = names.map(n => say(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
    return safe.replace(new RegExp(`@(?:${alt})(?![\\wÀ-ÿ])`, 'g'), m => `<b class="at">${m}</b>`);
  }

  function renderReplies() {
    const t = talk;
    if (!t) return;
    const id = uid();
    if (t.list === null) {
      ui.setHTML('tkReplies', `<li class="tk-wait">${t.failed ? 'Impossible de lire les réponses pour le moment.' : 'Lecture des réponses…'}</li>`);
      return;
    }
    const shown = t.list.filter(r => !isMuted(r.uid));
    const names = [...new Set([nameOf(t.post), ...shown.map(r => (byId(r.uid) || r).name)])];
    let prev = null;
    let html = shown.map(r => {
      const own = r.uid === id;
      const name = (byId(r.uid) || r).name;
      // Deux réponses de suite de la même personne se lisent d'un trait
      const again = prev && prev.uid === r.uid && r.at - prev.at < 5 * 60000;
      prev = r;
      return `<li class="tk-r${own ? ' own' : ''}${again ? ' again' : ''}" data-reply="${r.id}">
          ${own ? '' : `<button type="button" class="tk-face" onclick="openFellow('${esc(r.uid)}')" aria-label="Fiche ${esc(sayOf(name))}">${face(r.uid, name, ' avatar-sm')}</button>`}
          <div class="tk-b">
            <div class="bubble">${own || again ? '' : `<button type="button" class="tk-name" onclick="openFellow('${esc(r.uid)}')">${esc(name)}${r.uid === t.post.uid ? ' <span class="tk-op">a lancé la discussion</span>' : ''}</button>`}<p class="bubble-t">${withMentions(r.text, names)}</p></div>
            <p class="tk-meta">${when(r.at)}${!own && canWrite() ? ` · <button type="button" onclick="promoDo('answer', '${r.id}')">Répondre</button>` : ''} <button type="button" class="tk-more" aria-label="${own ? 'Autres actions pour ma réponse' : `Autres actions pour la réponse de ${esc(name)}`}" onclick="promoDo('replyMenu', '${r.id}')">${ui.icon('more')}</button></p>
          </div>
        </li>`;
    }).join('');
    const s = t.sending;
    if (s && !shown.some(r => r.uid === id && r.text === s.text && r.at >= s.at - 2000)) {
      html += `<li class="tk-r own sending"><div class="tk-b"><div class="bubble"><p class="bubble-t">${withMentions(s.text, names)}</p></div><p class="tk-meta">Envoi…</p></div></li>`;
    }
    if (!html) html = `<li class="tk-wait"${t.post.room ? ' data-quiet' : ''}>${t.post.room ? typo(ensemble.quietText(t.post)) : canWrite() ? 'Personne n\'a encore répondu. Un mot suffit.' : 'Personne n\'a encore répondu.'}</li>`;
    ui.setHTML('tkReplies', html);
  }

  const nearEnd = (more = 0) => { const b = $('tkBody'); return b.scrollHeight - b.scrollTop - b.clientHeight < 90 + more; };
  function toEnd() {
    const b = $('tkBody');
    b.scrollTop = b.scrollHeight;
    $('tkNew').classList.add('hidden');
  }

  /** On écrit à la promo sur un téléphone : le message et son bouton « Publier » restent au-dessus du clavier. */
  function composerInSight() {
    const box = $('promoCompose');
    const s = screenNow();
    if (!s.kb || !box.contains(document.activeElement)) return;
    const r = box.getBoundingClientRect();
    const hidden = r.bottom + 10 - (s.top + s.h);
    if (hidden > 0) window.scrollBy(0, Math.min(hidden, r.top - s.top - 10));
  }

  /** Le clavier du téléphone vient de s'ouvrir : on lisait les dernières réponses, on les a encore sous les yeux. */
  function boardMoved(s, was) {
    if (s.kb && !was.kb) requestAnimationFrame(composerInSight);
    if (talk && !$('talkModal').classList.contains('hidden') && s.h < was.h && nearEnd(was.h - s.h)) toEnd();
  }

  /** « Répondre » sous une bulle : le nom de la personne est déjà écrit. */
  function answer(cid) {
    const r = talk && talk.list && talk.list.find(x => x.id === cid);
    if (!r) return;
    const box = $('tkText');
    const at = `@${(byId(r.uid) || r).name} `;
    if (!box.value.includes(at.trim())) box.value = at + box.value;
    grow(box);
    box.focus();
    box.setSelectionRange(box.value.length, box.value.length);
  }

  async function reply() {
    const t = talk;
    const box = $('tkText');
    if (!t || t.sending) return;
    const text = cleanText(box.value, LIMITS.reply);
    if (!text) { box.focus(); return; }
    // La réponse s'affiche aussitôt ; elle part pendant ce temps
    t.sending = { text, at: social.now() };
    box.value = '';
    drafts.delete(t.id);
    grow(box);
    renderReplies();
    toEnd();
    const giveBack = () => {
      t.sending = null;
      if (talk === t) { if (!box.value.trim()) { box.value = text; grow(box); } renderReplies(); } else if (!drafts.has(t.id)) drafts.set(t.id, text);
    };
    try {
      if (!await readyToWrite()) { giveBack(); return; }
      let r;
      try { r = await social.reply(t.id, text, myProfile()); }
      catch (e) {
        // Deux réponses coup sur coup : la seconde attend son tour, sans rien demander
        if (!e || e.code !== 'social/too-fast' || !(e.wait <= LIMITS.replyGap + 1)) throw e;
        await wait(e.wait * 1000 + 200);
        r = await social.reply(t.id, text, myProfile());
      }
      t.sending = null;
      const list = lists.get(t.id) || t.list || [];
      if (r && !list.some(x => x.id === r.id)) { t.list = list.concat(r); lists.set(t.id, t.list); }
      t.post.replies = Math.max(t.post.replies, (t.list || []).length);
      if (r) t.post.lc = r.id;
      if (talk === t) { renderReplies(); paintCount(t.post); toEnd(); }
      else { lasts.set(t.id, { key: lastKey(t.post), reply: r }); if (feed.posts.some(p => p.id === t.id)) renderPost(t.id); }
      markTalk(t, true);
    } catch (e) {
      warn(e);
      giveBack();
      ui.toast(whyNot(e, 'reply'), 'warn');
      if (e && e.code === 'social/gone') dropFromFeed(t.id);
    }
  }

  async function dropReply(r) {
    const t = talk;
    if (!t || !r) return;
    if (!confirm(r.uid === uid() ? 'Supprimer votre réponse ?' : `Supprimer la réponse ${sayOf(r.name)} ?`)) return;
    try {
      await social.removeReply(t.id, r.id, { own: r.uid === uid() });
      if (t.list) { t.list = t.list.filter(x => x.id !== r.id); lists.set(t.id, t.list); t.post.replies = t.list.length; }
      t.post.lc = r.id;
      if (talk === t) { renderReplies(); paintCount(t.post); }
    } catch (e) {
      warn(e);
      ui.toast('Suppression impossible pour le moment.', 'warn');
    }
  }

  /* ---------- Le menu d'une publication, celui d'une réponse ---------- */

  function showMenu(title, items) {
    ui.setText('poTitle', title);
    ui.setHTML('poList', items.map(([a, ic, label, cls]) =>
      `<button type="button" class="cm-item ${cls}" onclick="promoDo('menuDo', '${a}')">${ui.icon(ic)}<span>${esc(label)}</span></button>`).join(''));
    ui.openModal('postMenuModal');
  }

  function replyMenu(cid) {
    const r = talk && talk.list && talk.list.find(x => x.id === cid);
    if (!r) return;
    menuPost = null; menuReply = r;
    const own = r.uid === uid();
    const name = nameOf(r);
    const items = own ? [] : [['profile', 'cap', `Voir la fiche ${sayOf(name)}`, ''], ['report', 'flag', 'Signaler cette réponse', ''], ['mute', 'x', `Masquer ${name}`, '']];
    if (own) items.push(['delete', 'trash', 'Supprimer ma réponse', 'cm-danger']);
    else if (talk.post.uid === uid() || admin) items.push(['delete', 'trash', 'Supprimer cette réponse', 'cm-danger']);
    if (admin && !own) items.push(['ban', 'alert', `Exclure ${name}`, 'cm-danger']);
    showMenu(own ? 'Ma réponse' : name, items);
  }

  function postMenu(id) {
    const p = postOf(id);
    if (!p) return;
    menuPost = p; menuReply = null;
    const own = p.uid === uid();
    const name = nameOf(p);
    const items = [];
    if (own) items.push(['delete', 'trash', 'Supprimer ma publication', 'cm-danger']);
    else {
      if (canWrite()) items.push(['follow', 'users', follows(p.uid) ? `Ne plus suivre ${name}` : `Suivre ${name}`, '']);
      items.push(['profile', 'cap', `Voir la fiche ${sayOf(name)}`, '']);
      items.push(['report', 'flag', 'Signaler cette publication', '']);
      items.push(['mute', 'x', `Masquer ${name}`, '']);
      if (admin) {
        items.push(['delete', 'trash', 'Supprimer (modération)', 'cm-danger']);
        items.push(['ban', 'alert', `Exclure ${name}`, 'cm-danger']);
      }
    }
    showMenu(own ? 'Ma publication' : name, items);
  }

  async function menuDo(action) {
    const p = menuPost || menuReply;
    const r = menuPost ? null : menuReply;
    ui.closeModal('postMenuModal');
    if (action.startsWith('kind-')) { ctx.setKind(action.slice(5)); openProfile(); return; }
    if (!p) return;
    if (action === 'profile') { openFellow(p.uid); return; }
    if (action === 'follow') { follow(p.uid, nameOf(p)); return; }
    if (action === 'report') { openReport({ target: p.uid, name: p.name, text: textOf(p), ...(r ? { post: talk ? talk.id : '', c: r.id } : { post: p.id }) }); return; }
    if (action === 'mute') { mute(p.uid, nameOf(p)); return; }
    if (action === 'ban') { ban(p.uid, nameOf(p)); return; }
    if (action !== 'delete') return;
    if (r) { dropReply(r); return; }
    if (!confirm(p.uid === uid() ? 'Supprimer votre publication et ses réponses ?' : `Supprimer la publication ${sayOf(p.name)} et ses réponses ?`)) return;
    try {
      await social.removePost(p.id);
      ensemble.dropped(p);
      dropFromFeed(p.id);
      ui.toast('Publication supprimée.', '');
    } catch (e) {
      warn(e);
      ui.toast('Suppression impossible pour le moment.', 'warn');
    }
  }

  /* ---------- Suivre, masquer ---------- */

  function paintFollow(target) {
    const on = follows(target);
    document.querySelectorAll(`[data-follow="${CSS.escape(target)}"]`).forEach(b => { b.textContent = on ? 'Abonné·e' : 'Suivre'; b.setAttribute('aria-pressed', String(on)); });
  }

  async function follow(target, name) {
    if (!canWrite()) { joinFirst(() => { if (!follows(target)) follow(target, name); }, 'Rejoignez la promo pour suivre des membres.'); return; }
    const prof = byId(target);
    const label = name || (prof && prof.name) || 'ce membre';
    try {
      if (follows(target)) {
        await social.unfollow(target);
        ui.toast(`${label} n'est plus dans vos abonnements.`, '');
      } else {
        await social.follow(target, label, me.name);
        ui.toast(`Vous suivez ${label}, qui le saura. Ses publications arrivent dans « Abonnements ».`, 'success');
      }
    } catch (e) {
      warn(e);
      ui.toast(e && e.code === 'social/too-many' ? `Vous suivez déjà ${LIMITS.following} membres : c'est le maximum.` : 'Impossible pour le moment.', 'warn');
      return;
    }
    paintFollow(target);
    renderRooms(everyone());
    if (room === 'subs') { render(); loadFeed({ force: true }); }
  }

  /** quiet : depuis son image, dans un salon. Le geste s'annule d'un bouton, on ne pose pas de question, et le salon reste ouvert. */
  async function mute(target, name, quiet = false) {
    if (!quiet && !confirm(`Masquer ${name} ?\n\nVous ne verrez plus ses publications ni ses réponses. ${name} n'en saura rien. Pour revenir en arrière : « Ma fiche », en bas.`)) return false;
    try { await social.mute(target, name); }
    catch (e) { warn(e); ui.toast('Impossible pour le moment.', 'warn'); return false; }
    ensemble.seen();
    ensemble.muted(target).catch(warn);
    if (!quiet) ui.toast(`${name} est masqué·e.`, '');
    if (!quiet && talk && talk.post.uid === target) ui.closeModal('talkModal'); else renderReplies();
    render();
    return true;
  }
  async function unmute(target) {
    try { await social.unmute(target); }
    catch (e) { warn(e); ui.toast('Impossible pour le moment.', 'warn'); return; }
    ensemble.seen();
    renderMuted();
    renderReplies();
    render();
  }

  /* ---------- Signaler ---------- */

  function openReport(what) {
    reportOf = what;
    ui.setText('rpWhat', what.post || what.c ? `« ${excerpt(what.text, 140)} »` : `La fiche ${sayOf(what.name)}`);
    $('rpDetail').value = '';
    ui.setHTML('rpWhy', REPORT_WHY.map((w, i) =>
      `<label class="check-row"><input type="radio" name="rpWhy" value="${i}" /> ${esc(w)}</label>`).join(''));
    ui.openModal('reportModal');
  }
  async function sendReport() {
    const what = reportOf;
    if (!what) return;
    const picked = document.querySelector('#rpWhy input:checked');
    const detail = cut($('rpDetail').value, 200);
    const why = [picked ? REPORT_WHY[Number(picked.value)] : 'Autre raison', detail].filter(Boolean).join(' : ');
    try {
      await social.report({ ...what, why });
      ui.closeModal('reportModal');
      ui.toast('Signalement envoyé. Merci : il sera examiné.', 'success');
    } catch (e) {
      warn(e);
      ui.toast('Signalement impossible pour le moment.', 'warn');
    }
  }
  function reportProfile(id) {
    const p = byId(id);
    if (!p) return;
    ui.closeModal('fellowModal');
    openReport({ target: p.id, name: p.name, text: p.bio || p.name });
  }

  /* ---------- Pour vous : ce qui s'est passé depuis la dernière visite ---------- */

  let newsRead = null;       // la lecture en cours : l'ouverture la demande deux fois, pour la cloche et pour la ligne du tableau de bord
  function loadNews(force) {
    const id = uid();
    if (!v2() || !me || !id || (!force && news && Date.now() - newsAt < NEWS_TTL)) return Promise.resolve();
    if (newsRead && newsRead.id === id) return newsRead.done;
    const read = newsRead = { id };
    read.done = social.activity().then(got => {
      if (uid() !== id) return;
      // Une personne masquée qui me suit : lu, mais pas annoncé
      news = { ...got, all: got.items, items: got.items.filter(it => it.type !== 'follow' || !isMuted(it.uid)) };
      newsAt = Date.now();
      renderBell();
      loadHeard();
    }).catch(warn).finally(() => { if (newsRead === read) newsRead = null; });
    return read.done;
  }
  function renderBell() {
    const bell = $('promoBell');
    if (!bell) return;
    const n = (news ? news.items.length : 0) + modList.length;
    bell.classList.toggle('hidden', !(v2() && me));
    const badge = $('promoBellN');
    badge.textContent = n > 9 ? '9+' : String(n);
    badge.classList.toggle('hidden', !n);
    bell.setAttribute('aria-label', n ? `Pour vous : ${plural(n, 'nouveauté', 'nouveautés')}` : 'Pour vous : rien de nouveau');
    document.querySelectorAll('[data-view="promo"]').forEach(b => b.classList.toggle('has-news', n > 0));
  }
  async function openNews() {
    await loadNews(true);
    const items = news ? news.items : [];
    const felt = it => (!it.post.room ? plural(it.reactions, 'cœur', 'cœurs')
      : it.post.room.type === 'rdv' ? plural(it.reactions, 'personne vient', 'personnes viennent') : `${plural(it.reactions, 'personne a écrit', 'personnes ont écrit')} avec vous`);
    const parts = it => [it.reactions ? felt(it) : '', it.replies ? plural(it.replies, 'réponse', 'réponses') : ''].filter(Boolean).join(' et ');
    const about = it => `«\u00A0${say(excerpt(textOf(it.post), 70))}\u00A0»`;
    let html = items.map(it => (it.type === 'follow'
      ? `<button type="button" class="news-item" onclick="closeModal('newsModal'); openFellow('${esc(it.uid)}')">${face(it.uid, it.name, ' avatar-sm')}<span><b>${esc(it.name)}</b> suit maintenant vos publications</span></button>`
      : it.type === 'talk'
        ? `<button type="button" class="news-item" onclick="promoDo('goto', '${it.post.id}')">${ui.icon('bubble')}<span><b>${plural(it.replies, 'réponse', 'réponses')} de plus</b> dans la discussion ${about(it)}</span></button>`
        : `<button type="button" class="news-item" onclick="promoDo('goto', '${it.post.id}')">${ui.icon(it.replies ? 'bubble' : it.post.room ? 'users' : 'heart')}<span><b>${parts(it)}</b> ${it.post.room ? 'pour' : 'sur'} ${about(it)}</span></button>`)).join('');
    html += [...fans].map(([c, name]) => `<button type="button" class="news-item" onclick="closeModal('newsModal'); openFellow('${esc(c)}')">${face(c, name, ' avatar-sm')}<span><b>${esc(name)}</b> vous encourage</span></button>`).join('');
    if (!html) html = '<p class="promo-empty">Rien de nouveau depuis votre dernière visite. Le fil, lui, continue.</p>';
    if (modList.length) html += `<button type="button" class="news-item" onclick="promoDo('mod')">${ui.icon('flag')}<span><b>${plural(modList.length, 'signalement', 'signalements')}</b> à lire</span></button>`;
    const foot = [];
    if (news && news.followers) foot.push(plural(news.followers, 'abonné·e', 'abonné·es'));
    ui.setHTML('nwList', html);
    ui.setText('nwFoot', foot.join(' · '));
    ui.openModal('newsModal');
    if (items.length) {
      try { await social.markSeen({ ...news, items: news.all }); news = { ...news, items: [], all: [] }; } catch (e) { warn(e); }
      renderBell();
      ctx.onLine();
    }
  }
  /** Depuis « Pour vous » ou la modération : la discussion s'ouvre directement, sur ses dernières réponses. */
  async function goTo(id) {
    ui.closeModal('newsModal');
    ui.closeModal('modModal');
    ctx.setView('promo');
    await openTalk(id, false, true);
  }

  /* ---------- Modération (pour qui en a la charge) ---------- */

  function renderMod() {
    // Les identifiants des signalements sont libres : les boutons ne portent que leur rang dans la liste
    ui.setHTML('mdList', modList.length ? modList.map((r, i) => `<article class="mod-item">
        <div class="fd-head">${esc(r.at.slice(0, 10))} · <button type="button" onclick="closeModal('modModal'); openFellow('${esc(r.target)}')">${esc(r.name || 'Membre')}</button>${r.cam ? ' · sa caméra, dans un salon' : r.c ? ' · une réponse' : r.post ? ' · une publication' : ' · une fiche ou une note'}</div>
        <p class="fd-text">${esc(r.text) || '<i>Sans texte</i>'}</p>
        ${r.why ? `<p class="mod-why">Motif : ${esc(r.why)}</p>` : ''}
        <div class="fd-actions">
          ${r.post ? `<button type="button" class="link-btn" onclick="promoDo('goto', '${r.post}')">Voir${r.cam ? ' le salon' : ''}</button>
          ${r.cam ? '' : `<button type="button" class="link-btn" onclick="promoDo('modDrop', ${i})">Supprimer ${r.c ? 'la réponse' : 'la publication'}</button>`}`
    : `<button type="button" class="link-btn" onclick="closeModal('modModal'); openFellow('${esc(r.target)}')">Voir la fiche</button>`}
          <button type="button" class="link-btn" onclick="promoDo('modDismiss', ${i})">Classer</button>
          <button type="button" class="link-btn" onclick="promoDo('modBan', ${i})">Exclure</button>
        </div>
      </article>`).join('') : '<p class="promo-empty">Aucun signalement en attente.</p>');
  }
  async function openMod() {
    if (!admin) return;
    ui.closeModal('newsModal');
    ui.setHTML('mdList', '<p class="promo-empty">Lecture des signalements…</p>');
    ui.openModal('modModal');
    if (!await readReports()) ui.setHTML('mdList', '<p class="promo-empty">Impossible de lire les signalements pour le moment.</p>');
  }
  /** Les signalements qui attendent : leur nombre se lit sur la carte « Modération » et sur la cloche. */
  async function readReports() {
    try { waiting(await social.reports()); return true; } catch (e) { warn(e); return false; }
  }
  function waiting(l) { modList = l; renderMod(); renderSide(); renderBell(); }
  async function modDismiss(i) {
    const r = modList[i];
    if (!r) return;
    try { await social.dismissReport(r.id); waiting(modList.filter(x => x !== r)); }
    catch (e) { warn(e); ui.toast('Impossible pour le moment.', 'warn'); }
  }
  async function modDrop(i) {
    const r = modList[i];
    if (!r || !r.post) return;
    if (!confirm(r.c ? 'Supprimer cette réponse ?' : 'Supprimer cette publication et ses réponses ?')) return;
    try {
      if (r.c) {
        await social.removeReply(r.post, r.c, { own: false });
        const p = feed.posts.find(x => x.id === r.post);
        const known = lists.get(r.post);
        if (known) lists.set(r.post, known.filter(x => x.id !== r.c));
        if (p) { p.replies = Math.max(0, p.replies - 1); p.lc = r.c; }
        renderFeed();
      } else {
        await social.removePost(r.post);
        dropFromFeed(r.post);
      }
      ui.toast('Supprimé.', '');
    } catch (e) {
      warn(e);
      ui.toast('Suppression impossible (déjà supprimé ?). Vous pouvez classer le signalement.', 'warn');
      return;
    }
    await modDismiss(modList.indexOf(r));
  }
  async function ban(target, name, fromReport) {
    if (!admin || target === uid()) return;
    const why = prompt(`Exclure ${name || 'ce membre'} du fil ?\n\nSa fiche est retirée ; il ou elle ne peut plus publier, répondre ni réagir. Motif (gardé avec l'exclusion) :`, 'Contenu contraire à la charte');
    if (why === null) return;
    try {
      await social.ban(target, why);
      social.cutCams(target).catch(warn);                              // après l'exclusion : elle ne se rallume plus
      portraits.wipe(target).catch(warn);
      if (confirm('Membre exclu. Retirer aussi ses publications du fil ?')) {
        await social.removePostsOf(target);
        feed.posts = feed.posts.filter(p => p.uid !== target);
      }
      list = list.filter(p => p.id !== target);
      render();
      ui.toast('Membre exclu.', '');
    } catch (e) { warn(e); ui.toast('Exclusion impossible pour le moment.', 'warn'); return; }
    if (fromReport) await modDismiss(modList.indexOf(fromReport));
  }
  async function cutPhoto(target) {
    if (!admin || !confirm('Retirer la photo de ce membre ?\n\nSa fiche reste, avec ses initiales.')) return;
    try { await portraits.remove(target); }
    catch (e) { warn(e); ui.toast('Impossible pour le moment.', 'warn'); return; }
    stamps.set(target, 0);
    const p = list.find(x => x.id === target);
    if (p) p.ph = 0;
    showFace(target);
    ui.toast('Photo retirée.', '');
    modList.forEach((r, i) => { if (r.target === target && !r.post) modDismiss(i); });
  }
  function modBan(i) {
    const r = modList[i];
    if (r) ban(r.target, r.name, r);
  }

  /* ---------- Fiche d'un membre ---------- */

  function sheetHTML(p, { guest, own }) {
    const feedOpen = !guest && v2();
    const meta = profileMeta(p, feedOpen || p.kind !== 'these');
    const wkPages = weekPagesOf(p);
    const notes = p.notes.slice(0, 5).map(n =>
      `<article class="feed-item"><div class="fd-head">${ui.relDay(n.d)}${n.p ? ` · +${fmt1(n.p)} p.` : ''}</div><p class="fd-text">${esc(n.t)}</p></article>`).join('');
    const actions = guest ? '' : `<div class="modal-actions">
        ${own ? '<button type="button" class="btn btn-primary" onclick="closeModal(\'fellowModal\'); openPromoProfile()">Modifier ma fiche</button>'
    : `${feedOpen && canWrite() ? followBtn(p.id, '') : ''}<button type="button" class="btn btn-primary" data-cheer="${esc(p.id)}" onclick="cheerFellow('${esc(p.id)}')">Encourager</button>`}
      </div>`;
    const more = feedOpen && !own ? `<p class="fw-more">
        <button type="button" class="link-btn" onclick="promoDo('reportProfile', '${esc(p.id)}')">Signaler cette fiche</button>
        <button type="button" class="link-btn" onclick="closeModal('fellowModal'); promoDo('mute', '${esc(p.id)}')">Masquer ce membre</button>
        ${admin && p.ph ? `<button type="button" class="link-btn" onclick="promoDo('cutPhoto', '${esc(p.id)}')">Retirer sa photo</button>` : ''}
        ${admin ? `<button type="button" class="link-btn" onclick="closeModal('fellowModal'); promoDo('ban', '${esc(p.id)}')">Exclure</button>` : ''}
      </p>` : '';
    return `<div class="fw-cover"><img src="${photo(p.kind)}.webp" alt="" width="1200" height="480" decoding="async" /></div>
      ${(guest ? plainFace : face)(p.id, p.name, ' fw-face')}
      <p class="kicker fw-kicker">${guest ? 'Fiche partagée' : `${esc(capFirst(wordsFor(p.kind).who))} de la promo`}</p>
      <h2 class="fw-name" id="fwName">${esc(p.name)}</h2>
      <p class="fw-meta">${esc(meta)}</p>
      ${p.bio && !guest ? `<p class="fw-bio">${esc(p.bio)}</p>` : ''}
      ${p.shown ? `<p class="fw-pct">${p.pct}\u00A0%</p>
      <div class="meter fw-meter"><div class="meter-fill" style="width:${p.pct}%"></div></div>
      <p class="grade fw-grade">${esc(gradeFor(p.pct, p.kind))}</p>` : own ? '<p class="fw-quiet">Vous gardez votre avancement pour vous.</p>' : ''}
      <div class="fw-stats">
        ${p.shown ? `<span><b>${fmt1(wkPages)}</b> p. cette semaine</span>${p.streak > 1 ? `
        <span><b>${p.streak}</b> jours de suite</span>` : ''}` : ''}
        <span class="fw-cheers" id="fwCheers"></span>
        <span class="fw-cheers" id="fwFollowers"></span>
      </div>
      ${p.shown ? `<div class="heatmap fw-heat">${ctx.heatmap(p.heat, 12)}</div>` : ''}
      ${feedOpen ? '<div class="fw-notes fw-posts hidden" id="fwPosts"></div>' : ''}
      ${notes ? `<div class="fw-notes">${notes}</div>` : ''}
      ${more}${actions}`;
  }

  async function openFellow(targetId) {
    const id = uid();
    let p = targetId === id ? mine() : list.find(x => x.id === targetId);
    if (!p) {
      try {
        const snap = await getDoc(ref(targetId));
        p = snap.exists() ? cleanProfile(targetId, snap.data()) : null;
      } catch (e) { warn(e); }
    }
    if (!p) { ui.toast('Cette fiche n\'existe plus.', ''); return; }
    stamps.set(p.id, p.ph);
    ui.setHTML('fellowSheet', sheetHTML(p, { guest: false, own: targetId === id }));
    $('fellowSheet').dataset.of = targetId;
    ui.openModal('fellowModal');
    const stillOpen = () => $('fellowSheet').dataset.of === targetId && !$('fellowModal').classList.contains('hidden');
    // La liste a pu dater : partie depuis, sa fiche se referme ; photo retirée ou changée, elle suit
    if (targetId !== id) getDoc(ref(targetId)).then(s => {
      const now = s.exists() ? cleanProfile(targetId, s.data()) : null;
      if (!now) { if (stillOpen()) { ui.closeModal('fellowModal'); ui.toast('Cette fiche n\'existe plus.', ''); } return; }
      if (now.ph !== p.ph) { p.ph = now.ph; stamps.set(targetId, now.ph); showFace(targetId); }
    }).catch(warn);
    try {
      const snap = await getDocs(collection(db, 'profiles', targetId, 'cheers'));
      let n = 0;
      let byMe = false;
      snap.forEach(d => { if ((d.data() || {}).w === week()) { n++; if (d.id === id) byMe = true; } });
      if (!stillOpen()) return;
      const el = $('fwCheers');
      if (el && n) el.innerHTML = `<b>${n}</b> encouragement${n > 1 ? 's' : ''}`;
      if (byMe) document.querySelectorAll('#fellowSheet [data-cheer]').forEach(b => { b.textContent = 'Encouragé·e cette semaine'; b.disabled = true; });
    } catch (e) { /* le compteur est un plus : sans lui, la fiche reste lisible */ }
    if (!v2()) return;
    social.followerCount(targetId).then(n => {
      const el = $('fwFollowers');
      if (el && n && stillOpen()) el.innerHTML = `<b>${n}</b> abonné·e${n > 1 ? 's' : ''}`;
    });
    try {
      const r = await social.feedOf([targetId], { n: 3 });
      const el = $('fwPosts');
      if (!el || !stillOpen() || !r.posts.length) return;
      el.innerHTML = '<h3 class="box-title">Dernières publications</h3>' + r.posts.map(x =>
        `<button type="button" class="feed-item fw-post" onclick="closeModal('fellowModal'); promoDo('talk', '${x.id}')"><span class="fd-head">${esc(ago(x.at, social.now()))}${TAG_LABEL[x.tag] && !x.room ? ` · ${TAG_LABEL[x.tag]}` : ''}</span><span class="fd-text">${say(textOf(x))}</span></button>`).join('');
      el.classList.remove('hidden');
    } catch (e) { /* idem */ }
  }

  /** Lien de fiche ouvert sans être connecté·e : la fiche s'affiche au-dessus du formulaire. */
  async function showGuest(targetId) {
    const el = $('guestProfile');
    if (!el || !targetId) return;
    try {
      const snap = await getDoc(ref(targetId));
      const p = snap.exists() ? cleanProfile(targetId, snap.data()) : null;
      if (!p || !p.shown) return;
      el.innerHTML = sheetHTML(p, { guest: true, own: false })
        + `<p class="guest-cta">Vous écrivez aussi ${esc(wordsFor(p.kind).a)} ? Ouvrez votre journal, c'est gratuit.</p>`;
      el.classList.remove('hidden');
    } catch (e) { /* fiche indisponible : l'accueil s'affiche normalement */ }
  }

  /* ---------- Écrire à plusieurs (ensemble.js) ---------- */

  const ensemble = createEnsemble({
    social, clock: ctx.chrono,
    me: uid, canWrite, isOpen: v2, showing: () => ctx.visible(),
    joinFirst, ready: readyToWrite, profile: () => myProfile(), publish: publishNow,
    who: u => { const p = byId(u); return p ? p.name : names.get(u) || ''; },
    need: fetchNames, face, isMuted, whyNot, admin: () => admin,
    token: async () => { const u = ctx.user(); return u && u.getIdToken ? u.getIdToken() : ''; },
    mute: (u, name) => mute(u, name, true), unmute, report: what => openReport({ ...what, text: 'Sa caméra, dans un salon d\'écriture', c: 'camera' }),
    find: postOf, add: addToFeed, drop: dropFromFeed,
    redraw() { if (ctx.visible()) { renderTogether(); renderFeed(); } ctx.onLine(); },
    line: () => ctx.onLine(), shut: key => shutToday().includes(key), hush,
    talk: { id: () => (talk ? talk.id : ''), post: () => (talk ? talk.post : null), open: id => openTalk(id), toEnd,
      quiet: () => { const el = talk && !talk.sending && $('tkReplies').querySelector('.tk-wait[data-quiet]'); if (el) el.textContent = typo(ensemble.quietText(talk.post)); } },
    get: lsGet, set: lsSet, ui,
  });

  /* ---------- Les gestes du fil, appelés depuis la page ---------- */

  function setRoom(r) {
    if (talk) { ui.closeModal('talkModal'); pane = 'fil'; }
    room = KINDS.includes(r) || r === 'subs' ? r : '';
    lsSet(ROOM_KEY, room);
    render();
    showRoom();
    loadFeed();
  }
  function setPane(p) {
    pane = p === 'members' ? p : 'fil';
    render();
    const top = $('viewPromo').querySelector('.promo-sheet');
    if (top.getBoundingClientRect().top < 0) top.scrollIntoView({ block: 'start' });
  }
  function setTag(t) {
    tag = tag === t ? '' : t;
    renderComposer();
  }
  const nameIn = id => { const p = byId(id); return p ? p.name : 'ce membre'; };

  const ACTIONS = {
    show: v => { touched = true; showProgress(v); },
    choosePhoto: () => $('ppFile').click(), unpickPhoto, dropPhoto, cutPhoto,
    noIntro: () => { lsSet(INTRO_KEY, '1'); renderMe(); },
    room: setRoom, pane: setPane, tag: setTag, drop: dropFigure, count: renderComposer,
    refresh, more: () => loadFeed({ more: true }), peek,
    compose, like, talk: openTalk, tap, full: fullText, answer, reply, toEnd, reportProfile,
    menu: postMenu, replyMenu, menuDo, follow: id => follow(id),
    mute: id => mute(id, nameIn(id)), unmute, ban: id => ban(id, nameIn(id)),
    joinTalk: () => joinFirst(() => { if (wide()) $('tkText').focus({ preventScroll: true }); }),
    bring: () => ensemble.send('La promo', 'Viens écrire dans la promo : on s\'y encourage, sous pseudonyme.', `${location.origin}${location.pathname}#promo`),
    sendReport, charter: openCharter, acceptCharter, news: openNews, goto: goTo,
    mod: openMod, modDismiss, modDrop, modBan,
    together: () => { if (ctx.chrono.room()) ensemble.back(); else ensemble.act('hall'); },
    salon: (name, v) => ensemble.act(name, v),
  };
  $('ppFile').addEventListener('change', e => { const f = e.target.files[0]; e.target.value = ''; pickPhoto(f); });
  $('ppName').addEventListener('input', renderPhoto);
  $('promoModal').addEventListener('modal-close', () => frame.clear());
  // La discussion : le champ s'ajuste, Entrée envoie (à l'ordinateur ; au téléphone, elle va à la ligne)
  $('tkText').addEventListener('input', e => { grow(e.target); });
  $('tkText').addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && wide()) { e.preventDefault(); reply(); }
  });
  $('tkBody').addEventListener('scroll', () => { if (talk && nearEnd()) $('tkNew').classList.add('hidden'); }, { passive: true });
  $('talkModal').addEventListener('modal-close', closeTalk);
  // Fenêtre refermée sans rejoindre : le geste est abandonné avec elle
  // (la charte, lue depuis « Rejoindre la promo », se referme sur elle : le geste attend toujours)
  for (const m of ['promoModal', 'charterModal']) $(m).addEventListener('modal-close', () => { if ($('promoModal').classList.contains('hidden')) wish = null; });
  onScreen(boardMoved);
  // Le champ « Publier » s'ouvre quand on y entre, se replie quand on en sort sans rien avoir écrit
  $('promoText').addEventListener('focus', () => compose(true));
  $('promoStats').addEventListener('change', () => { ticked = false; without.clear(); renderFigures(); });      // touchée : la réponse est la sienne
  // (au clic, et non à l'appui : la page ne bouge pas sous le doigt pendant le geste)
  document.addEventListener('click', e => { if (composing && e.target.isConnected && !$('promoCompose').contains(e.target)) compose(false); });

  /** Un geste de la page, par son nom (les boutons du fil n'ont que des noms et des identifiants). */
  function act(name, ...args) {
    return has(ACTIONS, name) ? ACTIONS[name](...args) : undefined;
  }

  return {
    init, reset, open, render, openProfile, rollPseudonym, saveProfile, leave, purge, copyLink,
    addNote, post, draft, removeNote, report, cheer, openFellow, showGuest, publishSoon, act,
    /** La ligne du tableau de bord : { name, text, icon, go, act: { label, go } (facultatif), close(), says (la phrase continue après le nom, sans virgule) }, ou null. */
    line: homeLine,
    /** On quitte la page (ou on n'y est pas) : plus d'écoute en direct, une ligne à jour. */
    refreshLine() { ensemble.watch(false); loadLine(); },
    /** Le salon d'écriture : { back(), leave(), showing(), ended(fin), over() (la fin, tant que l'on n'y a pas répondu), invited(id), openInvite(), pending(), camOff() }. */
    salon: { back: ensemble.back, leave: () => ensemble.leave(), showing: ensemble.showing, ended: ensemble.finished, over: ensemble.over, beside: ensemble.beside, crew: ensemble.crew, invited: ensemble.invited, openInvite: ensemble.openInvite, pending: ensemble.pending, camOff: ensemble.camOff,
      meets: ensemble.meets, openRdv: ensemble.openRdv, crew: ensemble.crew },
    isAvailable: () => available === true,
    isMember: () => !!me,
    canShare: () => (v2() ? canWrite() : !!me),
    hasFeed: v2,
    isUnknown: () => available === null,   // pas encore su (hors ligne au démarrage) : à redemander
    whenReady: () => ready,
  };
}
