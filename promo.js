/* ============================================================
   LA PROMO — le volet communautaire
   Chacun·e choisit d'y apparaître, sous pseudonyme. Sont publiés :
   le pseudonyme, le type d'écrit, la discipline et l'année
   (facultatives), une courte présentation, l'avancement en
   pourcentage, les pages de la semaine, la série, le calendrier de
   régularité, et ce que l'on décide d'écrire dans le fil.
   Ne sont jamais publiés : le nom, l'adresse email, le titre du
   travail, le plan, le texte, les notes privées.

   Deux états, selon les règles de sécurité en place (firestore.rules) :
   · la promo d'origine (fiches, classement, notes partagées) ;
   · le fil (publications, réactions, réponses, salles par type
     d'écrit, abonnements, modération), dès que ses règles sont
     publiées. Le moteur du fil est dans social.js ; ici, la page.
   Tant qu'aucune règle n'autorise la collection « profiles », tout
   le volet reste invisible.
============================================================ */
import * as FS from "https://www.gstatic.com/firebasejs/10.8.1/firebase-firestore.js";
import { todayKey, isDayKey, diffDays, clamp } from './core.js';
import { isoWeek, gradeFor, promoLead, rankTitle, randomPseudonym } from './humour.js';
import { initials } from './visuals.js';
import { wordsFor } from './work.js';
import { createSocial, KINDS, TAGS, REACTIONS, LIMITS, ago, cleanText } from './social.js';

const { doc, getDoc, setDoc, deleteDoc, collection, getDocs, query, orderBy, limit } = FS;

const MAX_NOTES = 8;
const LIST_TTL = 60000;       // la liste est relue au plus une fois par minute
const PUBLISH_DELAY = 4000;   // les statistiques sont publiées après quelques secondes de calme
const FEED_TTL = 60000;       // le fil aussi
const NEWS_TTL = 120000;
const POLL = 60000;           // y a-t-il du nouveau ? une question par minute, promo ouverte
const ROOM_KEY = 'jdb_promo_room';
const TAG_LABEL = Object.fromEntries(TAGS);
const REPORT_WHY = ['Insulte ou harcèlement', 'Publicité ou démarchage', 'Contenu illégal ou choquant', 'Données personnelles', 'Autre raison'];

const cut = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
const numIn = (v, min, max) => clamp(Number.isFinite(Number(v)) ? Number(v) : 0, min, max);
const capFirst = t => (t ? t[0].toUpperCase() + t.slice(1) : '');
const plural = (n, one, many) => `${n}\u00A0${n > 1 ? many : one}`;
const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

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
 *         onChange(available, member, canShare) }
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
  let pane = 'fil';       // 'fil' | 'rank' | 'members'
  let feed = { key: null, posts: [], last: '', more: false, at: 0, error: false, loading: false };
  let feedReq = 0;
  let moreBusy = false;
  const threads = new Map();   // identifiant de publication → { list: réponses, ou null pendant la lecture }
  let tag = '';
  let admin = false;
  let news = null;
  let newsAt = 0;
  let poll = null;
  let menuPost = null;
  let reportOf = null;
  let modList = [];
  let busy = false;

  const uid = () => { const u = ctx.user(); return u ? u.uid : null; };
  const social = createSocial({ fs: FS, db, uid });
  const ref = id => doc(db, 'profiles', id);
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
    available = null; mode = null; modeSure = false; me = null; list = []; listAt = 0; lastPublished = ''; myCheers = 0;
    room = ''; pane = 'fil'; feed = { key: null, posts: [], last: '', more: false, at: 0, error: false, loading: false }; feedReq++;
    threads.clear(); tag = ''; admin = false; news = null; newsAt = 0; menuPost = null; reportOf = null; modList = []; busy = false;
    social.reset();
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
    const saved = lsGet(ROOM_KEY);
    room = KINDS.includes(saved) || saved === 'subs' ? saved : '';
    social.isAdmin().then(a => { if (uid() === id) { admin = a; renderSide(); } });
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
    }
    notify();
    readyResolve(available === true);
  }

  function snapshotOf(base) {
    const s = ctx.stats();
    const snap = {
      v: 1,
      name: cut(base.name, 30),
      field: cut(base.field, 30),
      year: numIn(base.year, 0, 6),
      pct: s.pct,
      week: week(),
      weekPages: s.weekPages,
      streak: s.streak,
      heat: s.heat,
      notes: (Array.isArray(base.notes) ? base.notes : []).slice(0, MAX_NOTES),
      joinedAt: base.joinedAt || new Date().toISOString(),
    };
    // Les règles d'origine refusent tout champ en plus : ceux du fil ne partent que s'il est ouvert
    if (v2()) {
      snap.v = 2;
      snap.kind = ctx.kind();
      const bio = cut(base.bio, LIMITS.bio);
      if (bio) snap.bio = bio;
      if (base.cg === 1) snap.cg = 1;
    }
    return snap;
  }

  async function publishNow() {
    clearTimeout(timer);
    const id = uid();
    if (!id || !me || available !== true) return false;
    const data = snapshotOf(me);
    const sig = JSON.stringify(data);
    if (sig === lastPublished) return true;
    data.updatedAt = new Date().toISOString();
    try {
      await setDoc(ref(id), data);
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

  /** Appelé à chaque changement de mes chiffres : publication groupée, sans urgence. */
  function publishSoon() {
    if (!me || available !== true) return;
    clearTimeout(timer);
    timer = setTimeout(publishNow, PUBLISH_DELAY);
  }

  /* ---------- Ma fiche : rejoindre, modifier, quitter ---------- */

  function profileLink() {
    return `${location.origin}${location.pathname}?p=${encodeURIComponent(uid() || '')}`;
  }

  function openProfile() {
    if (available !== true) return;
    const kind = ctx.kind();
    const w = wordsFor(kind);
    $('ppName').value = me ? me.name : randomPseudonym('', kind);
    $('ppField').value = me ? (me.field || '') : '';
    $('ppYear').value = me && me.year ? String(me.year) : '';
    $('ppYearGroup').classList.toggle('hidden', kind !== 'these');
    $('ppBioGroup').classList.toggle('hidden', !v2());
    $('ppBio').value = me ? (me.bio || '') : '';
    $('ppKindRow').classList.toggle('hidden', !v2());
    ui.setText('ppKind', w.room);
    ui.setText('ppSub', v2()
      ? 'Les autres membres voient votre pseudonyme, votre type d\'écrit, votre avancement en pourcentage, vos pages de la semaine, votre série, votre calendrier de régularité et ce que vous publiez dans le fil. Jamais votre nom, votre adresse, votre sujet ni votre plan.'
      : `Les autres ${w.whos} voient votre pseudonyme, votre avancement en pourcentage, vos pages de la semaine, votre série et votre calendrier de régularité. Jamais votre nom, votre adresse, votre sujet ni votre plan.`);
    $('ppCharterRow').classList.toggle('hidden', !v2() || (!!me && me.cg === 1));
    $('ppCharter').checked = false;
    ui.setText('ppTitle', me ? 'Ma fiche dans la promo' : 'Rejoindre la promo');
    ui.setText('ppSave', me ? 'Enregistrer' : 'Rejoindre');
    $('ppLeave').classList.toggle('hidden', !me);
    $('ppLinkRow').classList.toggle('hidden', !me);
    $('ppLink').value = me ? profileLink() : '';
    renderMuted();
    ui.openModal('promoModal');
  }

  function renderMuted() {
    const m = Object.entries(muted());
    $('ppMutedRow').classList.toggle('hidden', !m.length);
    ui.setHTML('ppMuted', m.map(([id, name]) =>
      `<li><span>${esc(name || 'Membre masqué')}</span> <button type="button" class="link-btn" onclick="promoDo('unmute', '${esc(id)}')">Réafficher</button></li>`).join(''));
  }

  function rollPseudonym() {
    const input = $('ppName');
    input.value = randomPseudonym(input.value, ctx.kind());
  }

  async function saveProfile() {
    const name = cut($('ppName').value, 30);
    if (name.length < 2) { ui.toast('Choisissez un pseudonyme (2 caractères au moins).', 'warn'); return; }
    const joining = !me;
    const accepting = v2() && !(me && me.cg === 1);
    if (accepting && joining && !$('ppCharter').checked) {
      ui.toast('Pour rejoindre la promo, cochez la case de la charte (15 ans ou plus).', 'warn');
      $('ppCharter').focus();
      return;
    }
    const before = me;
    me = {
      ...(me || {}),
      name,
      field: cut($('ppField').value, 30),
      year: ctx.kind() === 'these' ? numIn($('ppYear').value, 0, 6) : 0,
    };
    if (v2()) {
      me.bio = cut($('ppBio').value, LIMITS.bio);
      if (accepting && $('ppCharter').checked) me.cg = 1;
    }
    lastPublished = '';
    const ok = await publishNow();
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
    ui.closeModal('promoModal');
    notify();
    ui.toast(joining ? `Bienvenue dans la promo, ${name}.` : 'Fiche mise à jour.', 'success');
    render();
    if (joining && v2()) loadFeed({ force: true });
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
    ui.closeModal('charterModal');
    notify();
    ui.toast('Charte acceptée. Le fil est à vous.', 'success');
    render();
  }

  /** Supprime ma fiche, ce que j'ai laissé dans le fil et les encouragements reçus. Lève une erreur si quelque chose est resté. */
  async function purge() {
    const id = uid();
    if (!id || available === false) return;
    clearTimeout(timer);
    // Sans savoir si le fil est ouvert, on ne peut pas affirmer que tout est parti : on s'en assure d'abord
    if (!modeSure) await findMode(id);
    if (!modeSure) throw new Error('Promo : le fil ne répond pas');
    if (v2()) {
      const out = await social.purge();
      if (out.failed) throw new Error('Promo : tout n\'a pas pu être retiré du fil');
    }
    try { await deleteDoc(ref(id)); }
    catch (e) { if (e && e.code === 'permission-denied') return; throw e; } // promo fermée : rien à supprimer
    // Les encouragements reçus partent avec la fiche (au mieux : la fiche, elle, est déjà supprimée)
    try {
      const snap = await getDocs(collection(db, 'profiles', id, 'cheers'));
      const gone = [];
      snap.forEach(d => gone.push(deleteDoc(doc(db, 'profiles', id, 'cheers', d.id))));
      await Promise.all(gone);
    } catch (e) { warn(e); }
    me = null; lastPublished = ''; myCheers = 0; news = null;
    list = list.filter(p => p.id !== id);
    feed.posts = feed.posts.filter(p => p.uid !== id);
  }

  async function leave() {
    const id = uid();
    if (!id || !me) return;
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
    renderFeed();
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
      if (await addNote(t, 0)) { input.value = ''; ui.toast('Publié dans le fil de la promo.', 'success'); }
      else ui.toast('Publication impossible pour le moment.', 'warn');
      return;
    }
    const text = cleanText(input.value, LIMITS.post);
    if (!text) { input.focus(); return; }
    if (busy) return;
    busy = true;
    $('promoSend').disabled = true;
    try {
      if (!await readyToWrite()) return;
      const s = ctx.stats();
      const stats = $('promoStats').checked ? { pct: s.pct, p: s.todayPages, streak: s.streak } : null;
      const p = await social.publish({ text, tag, stats, profile: myProfile() });
      input.value = '';
      tag = '';
      $('promoStats').checked = false;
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
   * Fil ouvert : une publication « Séance », avec les pages du jour. Promo d'origine : une note sur ma fiche.
   */
  async function addNote(text, pages) {
    if (v2()) {
      if (!canWrite() || !cleanText(text, LIMITS.post)) return false;
      try {
        if (!await publishNow()) throw new Error('fiche');
        const s = ctx.stats();
        addToFeed(await social.publish({ text, tag: 'seance', stats: { pct: s.pct, p: numIn(pages, 0, 300), streak: s.streak }, profile: myProfile() }));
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
    me = { ...me, notes: me.notes.filter((_, i) => i !== index) };
    lastPublished = '';
    await publishNow();
    render();
    ui.toast('Note retirée du fil.', '');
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
        if (c.w === week()) n++;
        const at = cut(c.at, 30);
        if (at && at > seen) { fresh.push(cut(c.name, 30) || 'Quelqu\'un'); if (at > newest) newest = at; }
      });
      myCheers = n;
      renderMe();
      if (fresh.length) {
        lsSet(seenKey, newest);
        const who = fresh.length === 1 ? `${fresh[0]} vous encourage`
          : fresh.length === 2 ? `${fresh[0]} et ${fresh[1]} vous encouragent`
            : `${fresh[0]}, ${fresh[1]} et ${fresh.length - 2} autre${fresh.length > 3 ? 's' : ''} vous encouragent`;
        ui.toast(`${who}. La promo croit en vous (elle, au moins).`, 'success', { key: 'cheers', duration: 8000 });
      }
    } catch (e) { warn(e); }
  }

  async function cheer(targetId) {
    const id = uid();
    if (!id || targetId === id) return;
    if (!me) { ui.toast('Rejoignez la promo pour encourager les autres.', ''); openProfile(); return; }
    try {
      await setDoc(doc(db, 'profiles', targetId, 'cheers', id), { w: week(), at: new Date().toISOString(), name: cut(me.name, 30) });
      ui.toast('Encouragement envoyé. Ça compte plus qu\'on ne croit.', 'success');
      document.querySelectorAll(`[data-cheer="${CSS.escape(targetId)}"]`).forEach(b => { b.textContent = 'Encouragé·e cette semaine'; b.disabled = true; });
    } catch (e) {
      warn(e);
      ui.toast('Encouragement impossible pour le moment.', 'warn');
    }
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
    } catch (e) {
      warn(e);
      if (!list.length) ui.setHTML('promoRank', '<li class="promo-empty">Impossible de joindre la promo pour le moment.</li>');
    }
  }

  async function open() {
    if (available !== true) return;
    if (!modeSure) { await findMode(uid()); notify(); }
    render();
    await loadList(false);
    render();
    if (v2()) {
      loadFeed();
      loadNews(false);
      if (!poll) poll = setInterval(peek, POLL);
    }
    if (me) loadMyCheers();
  }

  function mine() {
    const id = uid();
    if (!me || !id) return null;
    return cleanProfile(id, { ...me, ...ctx.stats(), week: week(), ...(v2() ? { kind: ctx.kind() } : {}) });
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

  function renderMe() {
    const el = $('promoMe');
    if (!el) return;
    const m = mine();
    $('promoJoin').classList.toggle('hidden', !!m);
    $('promoCompose').classList.toggle('hidden', !(v2() ? canWrite() : m));
    el.classList.toggle('hidden', !m);
    if (!m) return;
    const cheers = myCheers > 0 ? ` · ${myCheers} encouragement${myCheers > 1 ? 's' : ''} cette semaine` : '';
    el.innerHTML = `<div class="pm-top"><span class="avatar" aria-hidden="true">${esc(initials(m.name))}</span>
        <div><div class="pm-who">${esc(m.name)}</div>
        <div class="pm-stats">${m.pct}\u00A0% · ${fmt1(m.weekPages)} p. cette semaine · ${m.streak} jour${m.streak > 1 ? 's' : ''} d'affilée${cheers}</div></div></div>
      <div class="pm-links">
        <button type="button" class="link-btn" onclick="openPromoProfile()">Ma fiche</button>
        <button type="button" class="link-btn" onclick="copyProfileLink()">Copier le lien de ma fiche</button>
        ${v2() ? '<button type="button" class="link-btn" onclick="promoDo(\'charter\')">La charte</button>' : ''}
      </div>`;
  }

  /** La colonne de côté : la modération, pour qui en a la charge. */
  function renderSide() {
    const el = $('promoMod');
    if (el) el.classList.toggle('hidden', !(v2() && admin));
  }

  function renderRooms(all) {
    $('promoRooms').classList.toggle('hidden', !v2());
    $('promoPanes').classList.toggle('hidden', !v2());
    if (!v2()) return;
    const counts = {};
    for (const p of all) counts[p.kind] = (counts[p.kind] || 0) + 1;
    const mineKind = ctx.kind();
    const chips = [['', 'Tout le monde', all.length]];
    for (const k of KINDS) if (counts[k] || k === mineKind) chips.push([k, wordsFor(k).room, counts[k] || 0]);
    if (me) chips.push(['subs', 'Abonnements', Object.keys(following()).length]);
    if (!chips.some(c => c[0] === room)) room = '';
    ui.setHTML('promoRooms', chips.map(([k, label, n]) =>
      `<button type="button" class="room${room === k ? ' active' : ''}" aria-pressed="${room === k}" onclick="promoDo('room', '${k}')">${esc(label)}${n ? ` <span class="room-n">${n}</span>` : ''}</button>`).join(''));
    document.querySelectorAll('#promoPanes .seg-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.pane === pane);
      b.setAttribute('aria-pressed', String(b.dataset.pane === pane));
    });
  }

  function renderComposer() {
    const input = $('promoText');
    input.maxLength = v2() ? LIMITS.post : 240;
    input.rows = v2() ? 3 : 2;
    $('promoTools').classList.toggle('hidden', !v2());
    $('promoCharter').classList.toggle('hidden', !(v2() && me && me.cg !== 1));
    if (!v2()) return;
    document.querySelectorAll('#promoTags .tag-btn').forEach(b => {
      b.classList.toggle('active', b.dataset.tag === tag);
      b.setAttribute('aria-pressed', String(b.dataset.tag === tag));
    });
    ui.setText('promoCount', `${input.value.length}\u00A0/\u00A0${LIMITS.post}`);
  }

  function render() {
    if (available !== true || !$('promoRank')) return;
    const id = uid();
    const everybody = everyone();
    renderRooms(everybody);
    const all = everybody.filter(inRoom);
    const w = isoWeek();
    ui.setText('promoWeek', `semaine ${w.week}`);
    // Avant le fil, la phrase d'accueil reste celle des doctorant·es ; ensuite elle suit la salle
    const roomKind = !v2() ? 'these' : (KINDS.includes(room) ? room : '');
    ui.setText('promoLead', promoLead(all.length, all.reduce((s, p) => s + weekPagesOf(p), 0), roomKind));
    renderMe();
    renderSide();
    renderComposer();
    renderBell();
    $('paneFil').classList.toggle('hidden', v2() && pane !== 'fil');
    $('paneRank').classList.toggle('hidden', v2() && pane !== 'rank');
    $('paneMembers').classList.toggle('hidden', !(v2() && pane === 'members'));

    const active = all.filter(p => weekPagesOf(p) > 0).sort((a, b) => weekPagesOf(b) - weekPagesOf(a) || b.streak - a.streak);
    const idle = all.filter(p => !(weekPagesOf(p) > 0));
    const max = active.length ? weekPagesOf(active[0]) : 1;
    ui.setHTML('promoRank', active.length
      ? active.slice(0, 30).map((p, i) => {
        const title = rankTitle(i + 1, weekPagesOf(p));
        const meta = profileMeta(p, v2() && !KINDS.includes(room));
        return `<li><button type="button" class="rank-item${i === 0 ? ' top1' : ''}${p.id === id ? ' me' : ''}" onclick="openFellow('${esc(p.id)}')">
            <span class="rk-pos" aria-hidden="true">${i + 1}</span>
            <span class="avatar" aria-hidden="true">${esc(initials(p.name))}</span>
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

    if (v2()) { renderMembers(all); renderFeed(); return; }
    ui.setHTML('promoFeed', notesHTML(all, id)
      || '<p class="promo-empty">Le fil est encore vide. Une astuce, une petite victoire, un coup de mou : tout se partage.</p>');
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

  function renderMembers(all) {
    const id = uid();
    const sorted = all.filter(p => !isMuted(p.id)).sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : 0));
    ui.setText('promoMembersSub', plural(sorted.length, 'membre', 'membres'));
    ui.setHTML('promoMembers', sorted.length ? sorted.map(p => `<li class="member">
        <button type="button" class="member-main" onclick="openFellow('${esc(p.id)}')">
          <span class="avatar" aria-hidden="true">${esc(initials(p.name))}</span>
          <span class="member-who"><span class="member-name">${esc(p.name)}${p.id === id ? ' (vous)' : ''}</span>
            <span class="member-meta">${esc(profileMeta(p, true))}</span>${p.bio ? `<span class="member-bio">${esc(p.bio)}</span>` : ''}</span>
          <span class="member-pct">${p.pct}\u00A0%</span>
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
    else if (feed.key !== key) { feed = { key, posts: [], last: '', more: false, at: 0, error: false, loading: true }; renderFeed(); }
    try {
      const after = more ? feed.last : '';
      const r = key === 'subs'
        ? await social.feedOf(Object.keys(following()).concat(uid() || []), { after })
        : await social.feed({ room: key, after });
      if (req !== feedReq) return;
      const posts = more ? feed.posts.concat(r.posts.filter(p => !feed.posts.some(x => x.id === p.id))) : r.posts;
      feed = { key, posts, last: r.last, more: r.more, at: Date.now(), error: false, loading: false };
      if (!more) $('promoNew').classList.add('hidden');
    } catch (e) {
      warn(e);
      if (req !== feedReq) return;
      feed = { ...feed, key, error: true, loading: false, at: 0 };
    } finally { if (more) moreBusy = false; }
    renderFeed();
  }

  /** Y a-t-il du nouveau en tête du fil ? (une lecture par minute, promo affichée et onglet visible) */
  async function peek() {
    if (!v2() || !ctx.visible() || document.hidden || room === 'subs' || feed.key !== room || feed.error || feed.loading) return;
    try {
      const top = await social.newest(room);
      if (top && !feed.posts.some(p => p.id === top) && (!feed.posts.length || top < feed.posts[0].id)) $('promoNew').classList.remove('hidden');
    } catch { /* la prochaine fois */ }
  }

  const nameOf = p => { const prof = byId(p.uid); return prof ? prof.name : p.name; };
  function metaOf(p) {
    const prof = byId(p.uid);
    return [wordsFor(p.kind).Short, prof && prof.field].filter(Boolean).join(' · ');
  }

  function postHTML(p) {
    const id = uid();
    const own = p.uid === id;
    const label = TAG_LABEL[p.tag];
    const st = p.stats ? [
      p.stats.pct !== null ? `${p.stats.pct}\u00A0%` : '',
      p.stats.pages ? `+${fmt1(p.stats.pages)}\u00A0p.` : '',
      p.stats.streak ? `${p.stats.streak} jour${p.stats.streak > 1 ? 's' : ''} d'affilée` : '',
    ].filter(Boolean) : [];
    const open = threads.has(p.id);
    const name = nameOf(p);
    const reacts = REACTIONS.map(([code, text]) =>
      `<button type="button" class="react${p.mine === code ? ' on' : ''}" aria-pressed="${p.mine === code}" data-react="${code}" onclick="promoDo('react', '${p.id}', '${code}')">${text}${p.reactions[code] ? ` <b>${p.reactions[code]}</b>` : ''}</button>`).join('');
    return `<article class="post${own ? ' mine' : ''}" data-post="${p.id}">
        <header class="post-head">
          <button type="button" class="post-avatar" onclick="openFellow('${esc(p.uid)}')" aria-label="Fiche de ${esc(name)}"><span class="avatar" aria-hidden="true">${esc(initials(name))}</span></button>
          <div class="post-who">
            <button type="button" class="post-name" onclick="openFellow('${esc(p.uid)}')">${esc(name)}${own ? ' (vous)' : ''}</button>
            <span class="post-meta">${esc(metaOf(p))} · ${esc(ago(p.at, social.now()))}</span>
          </div>
          <button type="button" class="post-more" aria-label="Autres actions pour cette publication" onclick="promoDo('menu', '${p.id}')">${ui.icon('more')}</button>
        </header>
        ${label ? `<span class="chip post-tag tag-${p.tag}">${label}</span>` : ''}
        <p class="post-text">${esc(p.text)}</p>
        ${st.length ? `<p class="post-stats">${st.map(s => `<span>${s}</span>`).join('')}</p>` : ''}
        <footer class="post-foot">
          <div class="reacts" role="group" aria-label="Réagir">${reacts}</div>
          <button type="button" class="link-btn post-replies" aria-expanded="${open}" onclick="promoDo('thread', '${p.id}')">${p.replies ? plural(p.replies, 'réponse', 'réponses') : 'Répondre'}</button>
        </footer>
        <div class="thread${open ? '' : ' hidden'}">${open ? threadHTML(p) : ''}</div>
      </article>`;
  }

  function threadHTML(p) {
    const th = threads.get(p.id);
    const id = uid();
    const items = !th || th.list === null ? '<p class="thread-wait">Lecture des réponses…</p>'
      : `<ul class="replies">${th.list.filter(r => !isMuted(r.uid)).map(r => {
        const own = r.uid === id;
        const prof = byId(r.uid);
        const name = prof ? prof.name : r.name;
        const drop = own || p.uid === id || admin;
        return `<li class="reply" data-reply="${r.id}">
            <span class="avatar avatar-sm" aria-hidden="true">${esc(initials(name))}</span>
            <div class="reply-body">
              <div class="reply-head"><button type="button" onclick="openFellow('${esc(r.uid)}')">${esc(name)}${own ? ' (vous)' : ''}</button> · ${esc(ago(r.at, social.now()))}</div>
              <p class="reply-text">${esc(r.text)}</p>
              <div class="reply-actions">${drop ? `<button type="button" class="link-btn" onclick="promoDo('dropReply', '${p.id}', '${r.id}')">Supprimer</button>` : ''}${own ? '' : `<button type="button" class="link-btn" onclick="promoDo('reportReply', '${p.id}', '${r.id}')">Signaler</button>`}</div>
            </div>
          </li>`;
      }).join('')}</ul>`;
    const form = canWrite()
      ? `<div class="reply-form">
           <textarea class="form-control" rows="1" maxlength="${LIMITS.reply}" placeholder="Votre réponse" aria-label="Répondre à ${esc(nameOf(p))}" data-reply-input="${p.id}"></textarea>
           <button type="button" class="btn btn-dark btn-sm" onclick="promoDo('reply', '${p.id}')">Répondre</button>
         </div>`
      : `<p class="thread-join"><button type="button" class="link-btn" onclick="${me ? 'promoDo(\'charter\')' : 'openPromoProfile()'}">${me ? 'Acceptez la charte' : 'Rejoignez la promo'}</button> pour répondre.</p>`;
    return items + form;
  }

  /** Ce qui est en cours de saisie dans les réponses survit au réaffichage du fil. */
  function drafts() {
    const out = new Map();
    document.querySelectorAll('#promoFeed [data-reply-input]').forEach(t => { if (t.value) out.set(t.dataset.replyInput, t.value); });
    return out;
  }
  function restore(saved) {
    for (const [id, v] of saved) {
      const t = document.querySelector(`#promoFeed [data-reply-input="${id}"]`);
      if (t) t.value = v;
    }
  }

  function renderFeed() {
    const el = $('promoFeed');
    if (!el || !v2()) return;
    const shown = feed.posts.filter(p => !isMuted(p.uid));
    const saved = drafts();
    ui.setText('promoFeedSub', room === 'subs' ? 'Abonnements' : room ? wordsFor(room).room : '');
    let html = shown.map(postHTML).join('');
    if (!html) {
      html = feed.loading || feed.key === null ? '<p class="promo-empty">Lecture du fil…</p>'
        : feed.error ? '<p class="promo-empty">Impossible de lire le fil pour le moment. <button type="button" class="link-btn" onclick="promoDo(\'refresh\')">Réessayer</button></p>'
          : room === 'subs' ? '<p class="promo-empty">Rien ici pour l\'instant. Suivez des membres (bouton « Suivre » sur leur fiche) : leurs publications arriveront dans cette salle.</p>'
            : `<p class="promo-empty">${canWrite() ? 'Le fil est encore vide ici. Une petite victoire, une question, un coup de mou : lancez-vous.' : me ? 'Le fil est encore vide ici. Acceptez la charte pour écrire la première publication.' : 'Le fil est encore vide ici. Rejoignez la promo pour écrire la première publication.'}</p>`;
    }
    // Arrivé au bout du fil : les notes partagées du temps d'avant restent lisibles
    if (!feed.more && !feed.loading && !feed.error && feed.key !== null && room !== 'subs') {
      const old = notesHTML(everyone().filter(inRoom).filter(p => !isMuted(p.id)), uid());
      if (old) html += `<h3 class="feed-sep">Avant le fil</h3>${old}`;
    }
    el.innerHTML = html;
    restore(saved);
    $('promoMore').classList.toggle('hidden', !feed.more);
  }

  /** Une seule publication à réafficher (réaction, réponse) : le reste du fil ne bouge pas. */
  function renderPost(id) {
    const p = feed.posts.find(x => x.id === id);
    const el = document.querySelector(`#promoFeed [data-post="${id}"]`);
    if (!p || !el) { renderFeed(); return; }
    const saved = drafts();
    el.outerHTML = postHTML(p);
    restore(saved);
  }

  function dropFromFeed(id) {
    feed.posts = feed.posts.filter(p => p.id !== id);
    threads.delete(id);
    renderFeed();
  }

  async function react(id, code) {
    const p = feed.posts.find(x => x.id === id);
    if (!p) return;
    if (!canWrite()) { if (me) openCharter(); else { ui.toast('Rejoignez la promo pour réagir.', ''); openProfile(); } return; }
    const before = { mine: p.mine, reactions: { ...p.reactions }, total: p.total };
    const next = p.mine === code ? '' : code;
    if (p.mine) p.reactions[p.mine]--;
    if (next) p.reactions[next]++;
    p.mine = next;
    p.total = p.reactions.b + p.reactions.c + p.reactions.m;
    renderPost(id);
    try { await social.react(id, next); }
    catch (e) {
      warn(e);
      if (e && e.code === 'social/gone') { ui.toast(whyNot(e), ''); dropFromFeed(id); return; }
      Object.assign(p, before);
      renderPost(id);
      ui.toast(whyNot(e), 'warn');
    }
  }

  async function toggleThread(id, { open = null } = {}) {
    const p = feed.posts.find(x => x.id === id);
    if (!p) return;
    if (threads.has(id) && open !== true) { threads.delete(id); renderPost(id); return; }
    if (threads.has(id)) return;
    threads.set(id, { list: p.replies ? null : [] });
    renderPost(id);
    if (p.replies) {
      try {
        const got = await social.replies(id);
        if (!threads.has(id)) return;
        threads.set(id, { list: got });
        p.replies = got.length;
      } catch (e) {
        warn(e);
        threads.set(id, { list: [] });
        ui.toast('Impossible de lire les réponses pour le moment.', 'warn');
      }
      renderPost(id);
    }
    const t = document.querySelector(`#promoFeed [data-reply-input="${id}"]`);
    if (t && open === null) t.focus({ preventScroll: true });
  }

  async function reply(id) {
    const p = feed.posts.find(x => x.id === id);
    const input = document.querySelector(`#promoFeed [data-reply-input="${id}"]`);
    if (!p || !input) return;
    const text = cleanText(input.value, LIMITS.reply);
    if (!text) { input.focus(); return; }
    if (busy) return;
    busy = true;
    try {
      if (!await readyToWrite()) return;
      const r = await social.reply(id, text, myProfile());
      const th = threads.get(id) || { list: [] };
      th.list = (th.list || []).concat(r);
      threads.set(id, th);
      p.replies = th.list.length;
      if (p.uid === uid()) social.sawOwnReply(id);
      const now = document.querySelector(`#promoFeed [data-reply-input="${id}"]`);
      if (now) now.value = '';
      renderPost(id);
    } catch (e) {
      warn(e);
      ui.toast(whyNot(e, 'reply'), 'warn');
      if (e && e.code === 'social/gone') dropFromFeed(id);
    } finally { busy = false; }
  }

  async function dropReply(id, cid) {
    const p = feed.posts.find(x => x.id === id);
    const th = threads.get(id);
    const r = th && th.list && th.list.find(x => x.id === cid);
    if (!p || !r) return;
    if (!confirm(r.uid === uid() ? 'Supprimer votre réponse ?' : `Supprimer la réponse de ${r.name} ?`)) return;
    try {
      await social.removeReply(id, cid, { own: r.uid === uid() });
      th.list = th.list.filter(x => x.id !== cid);
      p.replies = th.list.length;
      renderPost(id);
    } catch (e) {
      warn(e);
      ui.toast('Suppression impossible pour le moment.', 'warn');
    }
  }

  /* ---------- Le menu d'une publication ---------- */

  function postMenu(id) {
    const p = feed.posts.find(x => x.id === id);
    if (!p) return;
    menuPost = p;
    const own = p.uid === uid();
    const name = nameOf(p);
    const items = [];
    if (own) items.push(['delete', 'trash', 'Supprimer ma publication', 'cm-danger']);
    else {
      if (canWrite()) items.push(['follow', 'users', follows(p.uid) ? `Ne plus suivre ${name}` : `Suivre ${name}`, '']);
      items.push(['profile', 'cap', `Voir la fiche de ${name}`, '']);
      items.push(['report', 'flag', 'Signaler cette publication', '']);
      items.push(['mute', 'x', `Masquer ${name}`, '']);
      if (admin) {
        items.push(['delete', 'trash', 'Supprimer (modération)', 'cm-danger']);
        items.push(['ban', 'alert', `Exclure ${name}`, 'cm-danger']);
      }
    }
    ui.setText('poTitle', own ? 'Ma publication' : name);
    ui.setHTML('poList', items.map(([a, ic, label, cls]) =>
      `<button type="button" class="cm-item ${cls}" onclick="promoDo('menuDo', '${a}')">${ui.icon(ic)}<span>${esc(label)}</span></button>`).join(''));
    ui.openModal('postMenuModal');
  }

  async function menuDo(action) {
    const p = menuPost;
    ui.closeModal('postMenuModal');
    if (!p) return;
    if (action === 'profile') { openFellow(p.uid); return; }
    if (action === 'follow') { follow(p.uid, nameOf(p)); return; }
    if (action === 'report') { openReport({ target: p.uid, name: p.name, text: p.text, post: p.id }); return; }
    if (action === 'mute') { mute(p.uid, nameOf(p)); return; }
    if (action === 'ban') { ban(p.uid, nameOf(p)); return; }
    if (action !== 'delete') return;
    if (!confirm(p.uid === uid() ? 'Supprimer votre publication et ses réponses ?' : `Supprimer la publication de ${p.name} et ses réponses ?`)) return;
    try {
      await social.removePost(p.id);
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
    if (!canWrite()) { if (me) openCharter(); else openProfile(); return; }
    const prof = byId(target);
    const label = name || (prof && prof.name) || 'ce membre';
    try {
      if (follows(target)) {
        await social.unfollow(target);
        ui.toast(`Vous ne suivez plus ${label}.`, '');
      } else {
        await social.follow(target, label, me.name);
        ui.toast(`Vous suivez ${label}. Ses publications arrivent dans « Abonnements ».`, 'success');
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

  async function mute(target, name) {
    if (!confirm(`Masquer ${name} ?\n\nVous ne verrez plus ses publications ni ses réponses. ${name} n'en saura rien. Pour revenir en arrière : « Ma fiche », en bas.`)) return;
    try { await social.mute(target, name); }
    catch (e) { warn(e); ui.toast('Impossible pour le moment.', 'warn'); return; }
    ui.toast(`${name} est masqué·e.`, '');
    render();
  }
  async function unmute(target) {
    try { await social.unmute(target); }
    catch (e) { warn(e); ui.toast('Impossible pour le moment.', 'warn'); return; }
    renderMuted();
    render();
  }

  /* ---------- Signaler ---------- */

  function openReport(what) {
    reportOf = what;
    ui.setText('rpWhat', `« ${cut(what.text, 140)} »`);
    $('rpDetail').value = '';
    ui.setHTML('rpWhy', REPORT_WHY.map((w, i) =>
      `<label class="check-row"><input type="radio" name="rpWhy" value="${i}"${i === 0 ? ' checked' : ''} /> ${esc(w)}</label>`).join(''));
    ui.openModal('reportModal');
  }
  async function sendReport() {
    const what = reportOf;
    if (!what) return;
    const picked = document.querySelector('#rpWhy input:checked');
    const detail = cut($('rpDetail').value, 200);
    const why = [REPORT_WHY[picked ? Number(picked.value) : 0], detail].filter(Boolean).join(' : ');
    try {
      await social.report({ ...what, why });
      ui.closeModal('reportModal');
      ui.toast('Signalement envoyé. Merci : il sera examiné.', 'success');
    } catch (e) {
      warn(e);
      ui.toast('Signalement impossible pour le moment.', 'warn');
    }
  }
  function reportReply(id, cid) {
    const th = threads.get(id);
    const r = th && th.list && th.list.find(x => x.id === cid);
    if (r) openReport({ target: r.uid, name: r.name, text: r.text, post: id, c: cid });
  }
  function reportProfile(id) {
    const p = byId(id);
    if (!p) return;
    ui.closeModal('fellowModal');
    openReport({ target: p.id, name: p.name, text: p.bio || p.name });
  }

  /* ---------- Pour vous : ce qui s'est passé depuis la dernière visite ---------- */

  async function loadNews(force) {
    const id = uid();
    if (!v2() || !me || !id) return;
    if (!force && news && Date.now() - newsAt < NEWS_TTL) return;
    try {
      const got = await social.activity();
      if (uid() !== id) return;
      news = got; newsAt = Date.now();
    } catch (e) { warn(e); return; }
    renderBell();
  }
  function renderBell() {
    const bell = $('promoBell');
    if (!bell) return;
    const n = news ? news.items.length : 0;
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
    const parts = it => [it.reactions ? plural(it.reactions, 'réaction', 'réactions') : '', it.replies ? plural(it.replies, 'réponse', 'réponses') : ''].filter(Boolean).join(' et ');
    let html = items.map(it => (it.type === 'post'
      ? `<button type="button" class="news-item" onclick="promoDo('goto', '${it.post.id}')">${ui.icon('heart')}<span><b>${parts(it)}</b> sur «\u00A0${esc(cut(it.post.text, 70))}\u00A0»</span></button>`
      : `<button type="button" class="news-item" onclick="closeModal('newsModal'); openFellow('${esc(it.uid)}')">${ui.icon('users')}<span><b>${esc(it.name)}</b> suit maintenant vos publications</span></button>`)).join('');
    if (!html) html = '<p class="promo-empty">Rien de nouveau depuis votre dernière visite. Le fil, lui, continue.</p>';
    const foot = [];
    if (news && news.followers) foot.push(plural(news.followers, 'abonné·e', 'abonné·es'));
    if (myCheers) foot.push(`${plural(myCheers, 'encouragement', 'encouragements')} cette semaine`);
    ui.setHTML('nwList', html);
    ui.setText('nwFoot', foot.join(' · '));
    ui.openModal('newsModal');
    if (items.length) {
      try { await social.markSeen(news); news = { ...news, items: [] }; } catch (e) { warn(e); }
      renderBell();
    }
  }
  /** Depuis « Pour vous » ou la modération : aller à une publication, où qu'elle soit dans le fil. */
  async function goTo(id) {
    ui.closeModal('newsModal');
    ui.closeModal('modModal');
    ctx.setView('promo');
    if (room !== '' || pane !== 'fil') { room = ''; pane = 'fil'; lsSet(ROOM_KEY, ''); render(); }
    if (feed.key !== '') await loadFeed();
    if (!feed.posts.some(p => p.id === id)) {
      let p = null;
      try { p = await social.getPost(id); } catch (e) { warn(e); }
      if (!p) { ui.toast('Cette publication n\'existe plus.', ''); return; }
      feed.posts.push(p);
      feed.posts.sort((a, b) => (a.id < b.id ? -1 : 1));
      renderFeed();
    }
    await toggleThread(id, { open: true });
    const el = document.querySelector(`#promoFeed [data-post="${id}"]`);
    if (el) { el.scrollIntoView({ block: 'center' }); el.classList.add('flash'); setTimeout(() => el.classList.remove('flash'), 1600); }
  }

  /* ---------- Modération (pour qui en a la charge) ---------- */

  function renderMod() {
    // Les identifiants des signalements sont libres : les boutons ne portent que leur rang dans la liste
    ui.setHTML('mdList', modList.length ? modList.map((r, i) => `<article class="mod-item">
        <div class="fd-head">${esc(r.at.slice(0, 10))} · <button type="button" onclick="closeModal('modModal'); openFellow('${esc(r.target)}')">${esc(r.name || 'Membre')}</button>${r.c ? ' · une réponse' : r.post ? ' · une publication' : ' · une fiche ou une note'}</div>
        <p class="fd-text">${esc(r.text) || '<i>Sans texte</i>'}</p>
        ${r.why ? `<p class="mod-why">Motif : ${esc(r.why)}</p>` : ''}
        <div class="fd-actions">
          ${r.post ? `<button type="button" class="link-btn" onclick="promoDo('goto', '${r.post}')">Voir</button>
          <button type="button" class="link-btn" onclick="promoDo('modDrop', ${i})">Supprimer ${r.c ? 'la réponse' : 'la publication'}</button>` : ''}
          <button type="button" class="link-btn" onclick="promoDo('modBan', ${i})">Exclure</button>
          <button type="button" class="link-btn" onclick="promoDo('modDismiss', ${i})">Classer</button>
        </div>
      </article>`).join('') : '<p class="promo-empty">Aucun signalement en attente.</p>');
  }
  async function openMod() {
    if (!admin) return;
    ui.setHTML('mdList', '<p class="promo-empty">Lecture des signalements…</p>');
    ui.openModal('modModal');
    try { modList = await social.reports(); }
    catch (e) { warn(e); ui.setHTML('mdList', '<p class="promo-empty">Impossible de lire les signalements pour le moment.</p>'); return; }
    renderMod();
  }
  async function modDismiss(i) {
    const r = modList[i];
    if (!r) return;
    try { await social.dismissReport(r.id); modList = modList.filter(x => x !== r); renderMod(); }
    catch (e) { warn(e); ui.toast('Impossible pour le moment.', 'warn'); }
  }
  async function modDrop(i) {
    const r = modList[i];
    if (!r || !r.post) return;
    if (!confirm(r.c ? 'Supprimer cette réponse ?' : 'Supprimer cette publication et ses réponses ?')) return;
    try {
      if (r.c) {
        await social.removeReply(r.post, r.c, { own: false });
        const th = threads.get(r.post);
        const p = feed.posts.find(x => x.id === r.post);
        if (th && th.list) { th.list = th.list.filter(x => x.id !== r.c); if (p) p.replies = th.list.length; } else if (p && p.replies) p.replies--;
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
  function modBan(i) {
    const r = modList[i];
    if (r) ban(r.target, r.name, r);
  }

  /* ---------- Fiche d'un membre ---------- */

  function sheetHTML(p, { guest, own }) {
    const feedOpen = !guest && v2();
    const meta = profileMeta(p, feedOpen || p.kind !== 'these');
    const today = todayKey();
    const last = p.updatedAt && isDayKey(p.updatedAt.slice(0, 10)) ? diffDays(p.updatedAt.slice(0, 10), today) : null;
    const seen = last === null ? '' : last <= 0 ? 'vu·e aujourd\'hui' : last === 1 ? 'vu·e hier' : `vu·e il y a ${last} jours`;
    const wkPages = weekPagesOf(p);
    const notes = p.notes.slice(0, 5).map(n =>
      `<article class="feed-item"><div class="fd-head">${ui.relDay(n.d)}${n.p ? ` · +${fmt1(n.p)} p.` : ''}</div><p class="fd-text">${esc(n.t)}</p></article>`).join('');
    const actions = guest ? '' : `<div class="modal-actions">
        ${own ? '<button type="button" class="btn btn-neutral" onclick="closeModal(\'fellowModal\'); openPromoProfile()">Modifier ma fiche</button>'
    : `<button type="button" class="btn btn-neutral" data-cheer="${esc(p.id)}" onclick="cheerFellow('${esc(p.id)}')">Encourager</button>${feedOpen && canWrite() ? followBtn(p.id, '') : ''}`}
        <button type="button" class="btn btn-primary" onclick="closeModal('fellowModal')">Fermer</button>
      </div>`;
    const more = feedOpen && !own ? `<p class="fw-more">
        <button type="button" class="link-btn" onclick="promoDo('reportProfile', '${esc(p.id)}')">Signaler cette fiche</button>
        <button type="button" class="link-btn" onclick="closeModal('fellowModal'); promoDo('mute', '${esc(p.id)}')">Masquer ce membre</button>
        ${admin ? `<button type="button" class="link-btn" onclick="closeModal('fellowModal'); promoDo('ban', '${esc(p.id)}')">Exclure</button>` : ''}
      </p>` : '';
    return `<p class="kicker fw-kicker">${guest ? 'Fiche partagée' : `${esc(capFirst(wordsFor(p.kind).who))} de la promo`}</p>
      <h2 class="fw-name" id="fwName">${esc(p.name)}</h2>
      <p class="fw-meta">${esc([meta, seen].filter(Boolean).join(' · '))}</p>
      ${p.bio ? `<p class="fw-bio">${esc(p.bio)}</p>` : ''}
      <p class="fw-pct">${p.pct}\u00A0%</p>
      <div class="meter fw-meter"><div class="meter-fill" style="width:${p.pct}%"></div></div>
      <p class="grade fw-grade">${esc(gradeFor(p.pct, p.kind))}</p>
      <div class="fw-stats">
        <span><b>${fmt1(wkPages)}</b> p. cette semaine</span>
        <span><b>${p.streak}</b> jour${p.streak > 1 ? 's' : ''} d'affilée</span>
        <span class="fw-cheers" id="fwCheers"></span>
        <span class="fw-cheers" id="fwFollowers"></span>
      </div>
      <div class="heatmap fw-heat">${ctx.heatmap(p.heat, 12)}</div>
      ${feedOpen ? '<div class="fw-notes fw-posts hidden" id="fwPosts"></div>' : ''}
      ${notes ? `<div class="fw-notes">${notes}</div>` : ''}
      ${actions}${more}`;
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
    ui.setHTML('fellowSheet', sheetHTML(p, { guest: false, own: targetId === id }));
    $('fellowSheet').dataset.of = targetId;
    ui.openModal('fellowModal');
    const stillOpen = () => $('fellowSheet').dataset.of === targetId && !$('fellowModal').classList.contains('hidden');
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
        `<article class="feed-item"><div class="fd-head">${esc(ago(x.at, social.now()))}${TAG_LABEL[x.tag] ? ` · ${TAG_LABEL[x.tag]}` : ''}</div><p class="fd-text">${esc(x.text)}</p></article>`).join('');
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
      if (!p) return;
      el.innerHTML = sheetHTML(p, { guest: true, own: false })
        + `<p class="guest-cta">Vous écrivez aussi ${esc(wordsFor(p.kind).a)} ? Ouvrez votre journal, c'est gratuit.</p>`;
      el.classList.remove('hidden');
    } catch (e) { /* fiche indisponible : l'accueil s'affiche normalement */ }
  }

  /* ---------- Les gestes du fil, appelés depuis la page ---------- */

  function setRoom(r) {
    room = KINDS.includes(r) || r === 'subs' ? r : '';
    lsSet(ROOM_KEY, room);
    threads.clear();
    render();
    loadFeed();
  }
  function setPane(p) {
    pane = ['fil', 'rank', 'members'].includes(p) ? p : 'fil';
    render();
  }
  function setTag(t) {
    tag = tag === t ? '' : t;
    renderComposer();
  }
  const nameIn = id => { const p = byId(id); return p ? p.name : 'ce membre'; };

  const ACTIONS = {
    room: setRoom, pane: setPane, tag: setTag, count: renderComposer,
    refresh: () => loadFeed({ force: true }), more: () => loadFeed({ more: true }), peek,
    react, thread: id => toggleThread(id), reply, dropReply, reportReply, reportProfile,
    menu: postMenu, menuDo, follow: id => follow(id),
    mute: id => mute(id, nameIn(id)), unmute, ban: id => ban(id, nameIn(id)),
    sendReport, charter: openCharter, acceptCharter, news: openNews, goto: goTo,
    mod: openMod, modDismiss, modDrop, modBan,
  };
  /** Un geste de la page, par son nom (les boutons du fil n'ont que des noms et des identifiants). */
  function act(name, ...args) {
    return has(ACTIONS, name) ? ACTIONS[name](...args) : undefined;
  }

  return {
    init, reset, open, render, openProfile, rollPseudonym, saveProfile, leave, purge, copyLink,
    addNote, post, removeNote, report, cheer, openFellow, showGuest, publishSoon, act,
    isAvailable: () => available === true,
    isMember: () => !!me,
    canShare: () => (v2() ? canWrite() : !!me),
    hasFeed: v2,
    isUnknown: () => available === null,   // pas encore su (hors ligne au démarrage) : à redemander
    whenReady: () => ready,
  };
}
