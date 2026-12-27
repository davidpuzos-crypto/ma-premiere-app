/* ============================================================
   ENSEMBLE — les salons d'écriture : chaque personne sur son texte, tout le monde sur le même chrono
   Un seul bouton sur la page de la promo, « Écrire ensemble ». Tout le reste est derrière lui :
     • la fenêtre : qui écrit en ce moment, le prochain rendez-vous, ouvrir un salon tout de suite, proposer une autre heure ;
     • le salon, une fois dedans : salle.js ;
     • dans le fil, la carte d'un salon ou d'un rendez-vous ;
     • ailleurs dans le Journal : un message quand un salon s'ouvre, une ligne sur le tableau de bord, mes rendez-vous
       dans le calendrier.
   Qui le veut peut aussi se montrer en train d'écrire, sans micro : cameras.js, chargé en entrant dans un salon.
   Les calculs sont dans salons.js et chrono.js, la base dans social.js. Le chrono qui tourne est celui du défi du
   jour (defis.js) : le temps écrit ici compte pour la journée.
============================================================ */
import { dayKey, todayKey, isDayKey, parseDay, addDays, diffDays, frDate } from './core.js';
import { WEEK, WD_NAMES, WD_LETTERS, fillBlock, fmtDuration, fmtHour, sayDays } from './agenda.js';
import { ROOM_CHOICES, roomFor, roomClock } from './chrono.js';
import {
  callText, sittingText, rdvText, sittings, atMyTime, rdvNow, rdvsOn, lateLen, lateFor, present, wroteIn, forgotten, isZone,
  sayMoment, inviteText, whatNext, EARLY, LATE, WORTH, LONGEST,
} from './salons.js';
import { sittingId, isPostId } from './social.js';
import { buildICS, googleCalendarUrl, byDay } from './ics.js';
import { typo, sayOf } from './humour.js';
import { createSalle, said, hour } from './salle.js';

const MIN = 60000;
const DAY = 24 * 60 * MIN;
const ASK_EVERY = 4 * MIN;           // hors de la promo : une question de temps en temps, pas d'écoute
const RDV_TTL = 5 * MIN;             // les rendez-vous, quand on les regarde
const RDV_DAY = 30 * MIN;            // pour la ligne du tableau de bord : une fois par demi-heure, et seulement les plus proches
const RDV_FEW = 12;
const CREW_TTL = 30 * MIN;           // qui vient à mon rendez-vous : relu de temps en temps pour le tableau de bord
const QUIET = 10 * MIN;              // jamais deux annonces de salon à moins de dix minutes
const SOON = 60 * MIN;               // mon rendez-vous s'annonce une heure avant sur le tableau de bord
const SEEN_WRITING = 300;            // cinq minutes d'écriture : on a vraiment écrit avec les autres
const CLOCK = 'jdb_heure';           // quand l'horloge de cet appareil a été trouvée juste : inutile de la comparer deux fois le même jour
const RDV_AGE = 45 * DAY;  // un rendez-vous où personne ne s'est inscrit s'efface de la liste au bout de ce temps
const PENDING = 'jdb_salon';         // l'invitation ouverte avant d'avoir un compte
const FAR = 90;                      // un rendez-vous d'un seul jour se propose jusqu'à trois mois à l'avance
const WHEN = [['today', 'Aujourd\'hui'], ['tomorrow', 'Demain'], ['date', 'Un autre jour'], ['weekly', 'Chaque semaine']];

const mins = ms => fmtDuration(Math.max(1, Math.ceil(ms / MIN)));
const cap = t => (t ? t[0].toUpperCase() + t.slice(1) : '');
const hhmm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

/**
 * ctx, donné par promo.js :
 *   social                 le moteur du fil
 *   me()                   mon identifiant        canWrite()  ai-je une fiche, et la charte acceptée ?
 *   isOpen()               le fil est-il ouvert ?  showing()  la page de la promo est-elle à l'écran ?
 *   joinFirst(go, why)     rejoindre d'abord ; ready()  ma fiche est prête à publier (dit pourquoi sinon) ; profile()
 *   who(uid)               le nom d'un membre, '' si on ne le connaît pas encore ; need(uids)  va chercher ceux qui manquent
 *   face(uid, nom, cls)    ses initiales ; isMuted(uid) ; whyNot(e)
 *   mute(uid, nom), unmute(uid), report({ target, name, post }), admin()     masquer, signaler, modérer : voir cameras.js
 *   find(id)               la publication, si le fil la montre ; add(publication)  je viens de la publier ; drop(id)  elle n'existe plus
 *   redraw()               le fil, la couverture et la ligne du tableau de bord sont à redessiner
 *   shut(key)              cette ligne du tableau de bord a-t-elle été fermée pour la journée ? hush(key)  la fermer
 *   talk                   la fenêtre de discussion : { open(id), id(), post(), toEnd(), quiet()  le mot d'une discussion vide a changé }
 *   clock                  le chrono (app.js) : { room(), busy(), enter(salon), exit(), text(), canNotify(), askNotify(), notify(texte, nom, go),
 *                          told()  la fin d'un salon se lit-elle déjà sous les yeux (l'éditeur, la ligne du tableau de bord) ? pages(jour) : celles d'un jour ;
 *                          habits()  { time, goal } : l'heure où l'on écrit d'habitude, et la durée de son défi du jour (0 : pas de défi) ;
 *                          log({ day, had })  noter les pages d'une séance, si elles ne se comptent pas toutes seules : { label, go(ensuite) }, ou null }
 *   get(clé), set(clé, valeur)
 *   ui                     esc, icon, toast, announce, unsay, openModal, closeModal, download
 */
export function createEnsemble(ctx) {
  const { social, clock, ui } = ctx;
  const { esc, icon } = ui;
  const $ = id => document.getElementById(id);
  const now = () => social.now();
  const warn = e => console.warn('Salons :', e);
  const visible = id => !$(id).classList.contains('hidden');

  let rooms = [];              // les salons du moment (des publications, voir salons.js)
  let roomsAt = 0;
  let rdvs = null;             // les rendez-vous ; null : pas encore lus
  let rdvsAt = 0;
  let rdvsAll = false;         // la liste est entière : le tableau de bord n'en lit que le début
  const crews = new Map();     // les miens, relus un à un pour dire qui y vient : { p, at }
  let stop = null;             // l'écoute en direct, promo affichée
  let view = 'hall';           // ce que montre la fenêtre : 'hall' ; 'plan', proposer une heure ; 'end', un salon fini dont l'annonce n'est plus là
  let len = 0;                 // la durée choisie ; 0 : de quoi réussir son défi du jour
  let plan = null;             // le rendez-vous que l'on prépare : { when, on, days, time, own (l'heure est choisie), len }
  let pick = '';               // le rendez-vous mis en avant : celui que l'on vient d'accepter, de proposer, ou d'ouvrir par un lien
  let cal = false;             // « Ajouter à mon agenda » est déplié
  let all = false;             // les autres rendez-vous aussi
  let more = false;            // et les réglages
  let instead = '';            // le salon déjà ouvert que l'on propose de rejoindre, au lieu d'en ouvrir un second
  let sweep = '';              // mon salon où personne n'est venu : son annonce s'efface quand je referme la fenêtre
  let busy = false;
  let people = null;           // les membres en ligne ; null : pas encore lus
  let peopleAt = 0;
  let clockAt = 0;             // quand l'horloge a été comparée à celle du serveur
  let beat = 0;
  let slow = 0;
  // Les salons et les rendez-vous déjà annoncés sur cet appareil : recharger la page ne les redit pas
  const TOLD = () => `jdb_dit_${ctx.me()}`;
  const told = id => (ctx.get(TOLD()) || '').split(',').includes(id);
  const tellOnce = id => { if (!told(id)) ctx.set(TOLD(), [...(ctx.get(TOLD()) || '').split(',').slice(-30), id].join(',')); };
  let toldAt = 0;
  const quit = new Set();      // les salons quittés avant la fin : on ne m'y rappelle plus

  /* ---------- Les publications ---------- */

  const listed = id => rooms.find(p => p.id === id) || (rdvs || []).find(p => p.id === id) || (crews.get(id) || {}).p || null;
  /** La publication d'un salon : la même partout où elle est affichée. fresh : relue dans la base. */
  async function get(id, fresh = false) {
    const k = listed(id) || ctx.find(id);
    if (k && !fresh) return k;
    const p = await social.getPost(id);
    return p && k ? Object.assign(k, p) : p;
  }
  const inside = p => { const r = clock.room(); return !!r && r.id === p.id; };
  const phaseOf = p => roomClock({ start: p.room.start, len: p.room.len }, now());
  const ended = p => now() >= p.room.end;
  /** Les personnes présentes, moi compris ; jamais celles que j'ai masquées. lines : leurs signes de vie, si on les a lus. */
  const around = (p, lines = p.room.type === 'now' ? salle.linesOf(p.id) : null) => present(p, lines, now()).filter(u => u === ctx.me() || !ctx.isMuted(u));
  /** La salle d'un salon, telle que salle.js la lit. Celle d'un groupe aurait un autre chemin, et rien d'autre à changer. */
  const baseOf = id => ['posts', id];
  const roomOf = p => ({
    id: p.id, base: baseOf(p.id), start: p.room.start, end: p.room.end, len: p.room.len, mine: inside(p), said: p.replies, of: p.room.of ? atWhose(p.room.of) : '',
    here: lines => around(p, lines), wrote: [...new Set([p.uid, ...p.here, ...p.went])].filter(u => u === ctx.me() || !ctx.isMuted(u)),
  });
  /**
   * Les salons où l'on peut entrer maintenant, les plus récents d'abord. Qui ne fait plus signe écrit peut-être dans son
   * logiciel, par-dessus le Journal : on ne dit plus son nom, mais la salle reste ouverte tant que tout le monde n'est pas parti.
   */
  const live = () => rooms.filter(p => !ended(p) && !ctx.isMuted(p.uid) && (around(p, null).length > 0 || inside(p)));
  /** Ma réaction, telle qu'elle vient d'être enregistrée. */
  function mark(p, code) {
    const id = ctx.me();
    for (const x of new Set([p, ctx.find(p.id) || p])) {       // le fil dessine sa propre copie
      x.here = x.here.filter(u => u !== id);
      x.went = x.went.filter(u => u !== id);
      if (code === 'c') x.here.push(id);
      if (code === 'm') x.went.push(id);
      x.mine = code;
    }
  }
  function changed() {
    ctx.redraw();
    renderHall();
    salle.paint();
  }

  /** La liste des salons du moment vient d'arriver. */
  function take(list) {
    const before = rooms;
    rooms = list.map(p => { const k = before.find(x => x.id === p.id); return k ? Object.assign(k, p) : p; });
    const r = clock.room();
    const mine = r && !rooms.some(p => p.id === r.id) && before.find(p => p.id === r.id);
    if (mine) rooms.push(mine);
    for (const p of rooms) { const f = ctx.find(p.id); if (f && f !== p) Object.assign(f, p); }
    roomsAt = Date.now();
    changed();
    rooms.forEach(tell);                         // après : la ligne du tableau de bord le dit peut-être déjà
  }
  /** Y a-t-il un salon ouvert ? Une question toutes les quatre minutes au plus. */
  async function ask(force) {
    const id = ctx.me();
    if (!id || !ctx.isOpen() || stop || (!force && Date.now() - roomsAt < ASK_EVERY)) return;
    roomsAt = Date.now();
    try { const list = await social.sessions(now() - LONGEST); if (ctx.me() === id && !stop) take(list); }
    catch (e) { warn(e); }
  }
  /** Sur la page de la promo, les salons se suivent en direct. */
  function watch(on) {
    if (on && !stop && ctx.isOpen()) stop = social.watchSessions(now() - LONGEST, { rooms: take, error: warn });
    if (!on && stop) { stop(); stop = null; }
    stay();
    if (on) loadRdvs();
  }
  /** Le salon où j'écris, sa fenêtre fermée : sa publication se suit en direct, pour dire à côté du chrono qui est là. */
  let near = '', leaveNear = () => {};
  function stay() {
    const r = ctx.me() && !document.hidden && !stop && ctx.isOpen() ? clock.room() : null;
    const id = r && ctx.talk.id() !== r.id ? r.id : '';
    if (id === near) return;
    leaveNear(); leaveNear = () => {};
    near = id;
    if (id) leaveNear = social.watchPost(id, {
      post(p) { const k = p && p.room && listed(id); if (k) { ctx.need(others(around(Object.assign(k, p))).slice(0, 2)); changed(); } },
      error(e) { near = ''; leaveNear = () => {}; warn(e); },          // au prochain tour, on réessaie
    });
  }
  /** Avec qui j'écris en ce moment, en deux mots : « Tom L. », « 3 personnes » ; '' : je suis seul·e, ou je ne sais pas encore. */
  function beside() {
    const r = clock.room(), p = r && listed(r.id);
    const there = p ? others(around(p)) : [];
    return there.length > 1 ? `${there.length} personnes` : there.length ? ctx.who(there[0]) || '' : '';
  }
  /** Les mêmes, en visages : trois au plus. */
  function crewFaces() {
    const r = clock.room(), p = r && listed(r.id);
    return p ? faces(others(around(p)), 3) : '';
  }
  /** few : pour la ligne du tableau de bord, que tout le monde lit en ouvrant le Journal ; rien si elle est fermée pour la journée. */
  async function loadRdvs({ few = false, force = false } = {}) {
    const id = ctx.me();
    const fresh = rdvs && (few || rdvsAll) && Date.now() - rdvsAt < (few ? RDV_DAY : RDV_TTL);
    if (!id || !ctx.isOpen() || (fresh && !force) || (few && ctx.shut(NEWS))) return;
    rdvsAt = Date.now();
    rdvsAll = !few;
    try {
      const list = await social.rdvs(few ? RDV_FEW : undefined);
      if (ctx.me() !== id || (few && rdvsAll)) return;           // la liste entière a été demandée entre-temps
      const old = now() - RDV_AGE;
      rdvs = list.filter(p => !ctx.isMuted(p.uid) && (p.room.on || p.at > old || p.uid === id || around(p).length > 1));
      forget(list);
      changed();
    } catch (e) { warn(e); if (!rdvs) { rdvs = []; renderHall(); } }
  }
  /** Mes rendez-vous : ceux qui sont passés se rangent ; celui que son hôte a retiré, on ne l'attend plus. */
  async function forget(list) {
    for (const [id, r] of Object.entries(social.state().rdv)) {
      try {
        if (rdvNow(r, now()).state === 'past') { await tidy(id); continue; }
        if (!list.some(p => p.id === id) && !await social.getPost(id)) await called(id, r);
      } catch (e) { warn(e); }
    }
  }
  /** D'un seul jour, et passé : je ne le retiens plus. Le mien quitte aussi le fil, sauf si l'on s'y est parlé. */
  async function tidy(id) {
    await social.keepRdv(id, null);
    const p = await get(id, true);
    if (p && p.uid === ctx.me() && !p.replies) await social.removePost(id);
  }
  /** Son hôte l'a retiré. */
  async function called(id, r) {
    await social.keepRdv(id, null);
    crews.delete(id);
    ui.announce(`Le rendez-vous d'écriture ${sayOf(r.name)} n'a plus lieu.`, '', { key: 'rdv' });
    ctx.line();
  }
  /** Qui vient à ce rendez-vous (le mien) ? Une lecture de temps en temps, quand il est à l'écran hors de la promo. */
  async function crew(id, r) {
    const got = crews.get(id);
    if (Date.now() - (got ? got.at : 0) < CREW_TTL || (rdvs && Date.now() - rdvsAt < RDV_TTL && rdvs.some(p => p.id === id))) return;
    crews.set(id, { p: got ? got.p : null, at: Date.now() });
    const mine = ctx.me();
    try {
      const p = await get(id, true);             // la liste déjà lue s'en trouve à jour aussi
      if (ctx.me() !== mine) return;
      if (!p) { await called(id, r); return; }
      crews.set(id, { p, at: Date.now() });
      await ctx.need(others(present(p)).slice(0, 2));
      ctx.line();
    } catch (e) { warn(e); }
  }

  /* ---------- Entrer, écrire, partir ---------- */

  /** Tout le monde sur la même heure : l'horloge de l'appareil est comparée à celle du serveur, chaque heure ; une fois par jour si elle est juste. */
  async function setClock() {
    if (Date.now() - clockAt < 60 * MIN || Math.abs(Date.now() - Number(ctx.get(CLOCK))) < DAY) return;
    await social.syncClock();
    clockAt = Date.now();
    ctx.set(CLOCK, slip() ? '' : String(clockAt));
  }
  /** L'écart avec l'horloge du serveur, s'il compte. */
  const slip = () => { const ms = now() - Date.now(); return Math.abs(ms) < 5000 ? 0 : ms; };
  /** Un geste à la fois ; s'il échoue, on dit pourquoi. */
  async function once(fn) {
    if (busy) return;
    busy = true;
    renderHall();
    try { await fn(); }
    catch (e) { warn(e); ui.toast(e && e.code === 'social/gone' ? 'Ce salon vient de fermer.' : ctx.whyNot(e), 'warn'); }
    finally { busy = false; changed(); }       // le fil aussi : ses boutons ont été grisés pendant le geste
  }

  /* Se voir travailler (cameras.js). Chargé quand on est dans un salon, si l'appareil sait le faire ; sans lui, le salon est le même. */
  const canSee = typeof RTCPeerConnection === 'function' && !!navigator.mediaDevices && !!navigator.mediaDevices.getUserMedia;
  let cams = null, loading = null;
  const roomNow = () => { const r = clock.room(); return r && { id: r.id, phase: roomClock(r, Date.now()).phase }; };
  function openEyes() {
    if (!canSee) return Promise.resolve(null);
    loading = loading || import('./cameras.js').then(m => {
      cams = cams || m.createCameras({ social, ui, me: ctx.me, admin: ctx.admin, room: roomNow, showing, back, together: salle.together, who: ctx.who, need: ctx.need, names, face: ctx.face, isMuted: ctx.isMuted, mute: ctx.mute, unmute: ctx.unmute, report: ctx.report, token: ctx.token, get: ctx.get, set: ctx.set });
      cams.tick();
      return cams;
    }).catch(e => { warn(e); return null; });          // hors ligne : on réessaie à la prochaine ouverture du salon
    return loading;
  }
  /** Ma caméra se coupe. On laisse à la base le temps d'en effacer la trace, une seconde et demie au plus. */
  const camOff = () => (cams ? Promise.race([cams.off(), new Promise(ok => { setTimeout(ok, 1500); })]) : Promise.resolve());

  /** J'entre : dans un salon ouvert, ou à la séance d'un rendez-vous. */
  function enter(id) {
    const r = clock.room();
    if (r && r.id === id) { back(); return; }
    if (!ctx.canWrite()) { ctx.joinFirst(() => enter(id), 'Rejoignez la promo : votre place dans le salon suit.'); return; }
    once(async () => {
      if (!await ctx.ready()) return;
      await setClock();
      const p = await get(id, true);
      if (!p || !p.room) { ui.toast('Ce salon n\'existe plus.', ''); hall(); return; }
      if (p.room.type === 'rdv') { await sit(p); return; }
      if (ended(p)) { ui.toast('Ce salon est terminé.', ''); hall(); return; }
      await join(p);
    });
  }
  async function join(p) {
    if (clock.room()) await leave(true);
    if (p.uid !== ctx.me() || p.went.includes(p.uid)) { await social.react(p.id, 'c'); mark(p, 'c'); }
    await setClock();
    if (!listed(p.id)) rooms = [p, ...rooms];
    tellOnce(p.id);
    ui.unsay('salon');
    clock.enter({ id: p.id, name: p.name, start: p.room.start - slip(), len: p.room.len });
    ui.closeModal('hallModal');
    changed();
    ctx.talk.open(p.id);
  }

  /**
   * « Ouvrir un salon » : une annonce dans le fil, et le chrono tourne. S'il y en a déjà un où il reste de quoi écrire, on
   * propose d'abord de le rejoindre : deux salons à moitié vides valent moins qu'un. sure : on l'ouvre quand même.
   */
  function launch(minutes, sure) {
    if (!ctx.canWrite()) { ctx.joinFirst(() => launch(minutes, sure), 'Rejoignez la promo : votre salon s\'ouvre ensuite.'); return; }
    once(async () => {
      if (!await ctx.ready()) return;
      await setClock();
      if (!sure) {
        await ask(true);
        const on = live().find(x => x.room.end - now() > WORTH && others(around(x, null)).length);
        if (on) { instead = on.id; len = minutes; if (!visible('hallModal')) hall(); return; }
      }
      const p = await social.publish({ text: callText(minutes), tag: 'seance', profile: ctx.profile() });
      if (p) await join(p);
    });
  }

  /** La séance d'un rendez-vous : la première personne arrivée l'ouvre, les suivantes la trouvent. */
  async function sit(r) {
    await setClock();
    const at = rdvNow(r.room, now());
    const id = sittingId(r.id, at.start);
    let p = await social.getPost(id) || await openedLate(r, at);
    if (!p && (at.state === 'soon' || at.state === 'open')) {
      try { p = await social.publish({ id, text: sittingText(r.room.len, r.name), tag: 'seance', profile: ctx.profile() }); }
      catch (e) {
        if (!e || e.code !== 'social/denied') throw e;
        p = await social.getPost(id);            // quelqu'un vient de l'ouvrir
        if (!p) throw e;
      }
    }
    if (p && !ended(p)) { await join(listed(p.id) || p); return; }
    if (at.state === 'past') ui.toast('Ce rendez-vous est passé.', '');
    hall('hall', r);                             // la fenêtre dit quand il a lieu, ou propose de le commencer en retard
  }
  /** Celle que quelqu'un a commencée en retard : la liste est relue, au cas où ce serait à l'instant. */
  async function openedLate(r, at) {
    if (at.state !== 'late') return null;
    await ask(true);
    return lateFor(rooms.filter(x => !ended(x)), r, at.start);
  }
  /** « Commencer » : personne n'a ouvert la séance, et l'heure est passée. On écrit jusqu'à l'heure prévue, trente minutes au moins. */
  function begin(id) {
    if (!ctx.canWrite()) { ctx.joinFirst(() => begin(id), 'Rejoignez la promo : votre salon s\'ouvre ensuite.'); return; }
    once(async () => {
      if (!await ctx.ready()) return;
      await setClock();
      const r = await get(id);
      const at = r && r.room ? rdvNow(r.room, now()) : null;
      if (!at || at.state !== 'late') return;    // la séance s'est finie pendant que l'on hésitait : la fenêtre se redessine
      const p = await openedLate(r, at) || await social.publish({ text: sittingText(lateLen(r.room, at.start, now()), r.name), tag: 'seance', profile: ctx.profile() });
      if (p) await join(p);
    });
  }

  /** Je pars avant la fin : le temps écrit reste, et l'on sait que j'y étais. */
  async function leave(quiet) {
    const r = clock.room();
    if (!r) return;
    quit.add(r.id);
    const dark = camOff();
    const secs = clock.exit();
    salle.leave();
    if (!quiet) {
      if (ctx.talk.id() === r.id) ui.closeModal('talkModal');
      ui.toast(secs >= 60 ? `Vous avez quitté le salon. ${said(secs)} d'écriture : c'est noté.` : 'Vous avez quitté le salon.', secs >= 60 ? 'success' : '', { key: 'salon' });
    }
    try {
      await dark;                              // avant l'annonce, que « clear » efface peut-être
      const p = await get(r.id, true);
      if (p && p.room && !await clear(p)) {
        const code = p.uid === ctx.me() || secs >= SEEN_WRITING ? 'm' : '';
        await social.react(p.id, code, { noted: !!code });
        mark(p, code);
      }
    } catch (e) { warn(e); }
    changed();
  }
  /** Mon salon, où personne n'est venu et où rien ne s'est dit : son annonce n'a plus lieu d'être. */
  async function clear(p) {
    if (p.uid !== ctx.me() || wroteIn(p) > 1 || p.replies) return false;
    await social.removePost(p.id);
    rooms = rooms.filter(x => x.id !== p.id);
    ctx.drop(p.id);
    return true;
  }

  /** Le chrono est au bout (defis.js). undo : la page était fermée, ce temps peut se retirer. */
  async function finished({ room, secs, won, undo, day, had }) {
    salle.ended({ room, secs, won, day, had });
    const seen = ctx.talk.id() === room.id && !document.hidden;
    const cut = cams && cams.on() ? ' Votre caméra est coupée.' : '';
    const dark = camOff();
    if (cut && seen && !undo) ui.toast(cut.trim(), '', { key: 'cam' });
    changed();
    await dark;
    let p = null;
    try { p = await get(room.id, true); if (p) { await ctx.need(company(p)); salle.company(company(p)); } } catch (e) { warn(e); }
    if (p && p.uid === ctx.me() && wroteIn(p) < 2 && !p.replies) { if (ctx.talk.id() === p.id) sweep = p.id; else { try { await clear(p); p = null; } catch (e) { warn(e); } } }
    ask(true);                                   // de quoi proposer une suite : quelqu'un continue ailleurs, un rendez-vous dans la semaine
    loadRdvs();
    changed();
    const text = `${said(secs)} d'écriture${p && company(p).length ? `, avec ${names(company(p))}` : ''}`;
    if (undo) ui.toast(`Votre salon est terminé : ${text}.${cut}`, '', { key: 'salon', duration: 14000, action: { label: 'Ne pas compter', fn: () => { undo(); salle.drop(); changed(); ui.toast('Ce temps n\'est pas compté.', ''); } } });
    else if (!seen && !clock.told()) ui.toast(`Salon terminé : ${text}.${won ? ' Défi du jour réussi.' : ''}${cut}`, 'success', { key: 'salon', duration: 9000, action: { label: 'Dire où j\'en suis', fn: openEnd } });
    else if (!seen && cut) ui.toast(cut.trim(), '', { key: 'cam' });
  }
  /** La fin du dernier salon : dans sa fenêtre s'il en reste une trace, sinon dans celle des salons. */
  async function openEnd() {
    document.querySelectorAll('#toastBox [data-key="salon"]').forEach(el => el.remove());      // le message qui l'annonçait a fait son temps
    const f = salle.fin();
    const p = f ? await get(f.id).catch(() => null) : null;
    if (p && (wroteIn(p) > 1 || p.replies)) ctx.talk.open(p.id);
    else hall(f ? 'end' : 'hall');
  }
  function talkClosed() {
    const id = sweep;
    sweep = '';
    pulse();
    if (id) get(id, true).then(p => (p ? clear(p) : null)).catch(warn);
  }

  /** Le salon où je suis, d'où que je sois dans le Journal ; s'il vient de finir, ce qu'il reste à en dire. */
  function back() {
    const r = clock.room();
    if (!r) { openEnd(); return; }
    ui.closeModal('hallModal');
    ctx.talk.open(r.id);
  }

  /* ---------- Les rendez-vous ---------- */

  const coming = p => p.uid === ctx.me() || p.here.includes(ctx.me());
  /** « Je viens », ou je ne viens plus. Le salon est déjà ouvert : on y entre. */
  function come(id) {
    if (!ctx.canWrite()) { ctx.joinFirst(() => come(id), 'Rejoignez la promo : votre inscription suit.'); return; }
    const near = listed(id);
    if (near && !coming(near) && ['soon', 'open'].includes(rdvNow(near.room, now()).state)) { enter(id); return; }
    once(async () => {
      if (!await ctx.ready()) return;
      const p = await get(id);
      if (!p) { ui.toast('Ce rendez-vous n\'existe plus.', ''); return; }
      const on = !coming(p);
      await social.react(id, on ? 'c' : '');
      mark(p, on ? 'c' : '');
      await social.keepRdv(id, on ? { name: p.name, ...p.room } : null);
      if (on) hall('hall', p); else ui.toast('C\'est noté : vous n\'y venez plus.', '');
      changed();
    });
  }
  async function cancel(id) {
    const p = await get(id);
    if (!p) return;
    const n = others(present(p)).length;
    if (!confirm(`Retirer ce rendez-vous ?${n > 0 ? `\n\n${n > 1 ? `${n} personnes y viennent` : 'Une personne y vient'} : elle${n > 1 ? 's' : ''} ne le verr${n > 1 ? 'ont' : 'a'} plus.` : ''}`)) return;
    once(async () => {
      await social.removePost(id);
      await social.keepRdv(id, null);
      rdvs = (rdvs || []).filter(x => x.id !== id);
      ctx.drop(id);
      ui.toast('Rendez-vous retiré.', '');
    });
  }
  /** L'heure proposée pour aujourd'hui : celle où l'on écrit d'habitude s'il reste une heure, sinon dans une heure ou deux ; '' : il est trop tard. */
  function todayAt() {
    const usual = clock.habits().time;
    const d = new Date(now());
    const soon = hhmm(new Date(d.getTime() + 60 * MIN));
    if (soon > hhmm(d) && usual > soon) return usual;
    const h = d.getHours() + (d.getMinutes() ? 2 : 1);
    return h < 24 ? `${String(h).padStart(2, '0')}:00` : '';
  }
  /** Une heure à proposer : aujourd'hui s'il est encore temps qu'on la voie, sinon demain. */
  function newPlan() {
    const at = todayAt();
    const today = at && at <= '22:00';
    return { when: today ? 'today' : 'tomorrow', on: '', days: [], time: today ? at : clock.habits().time, own: false, len: Math.max(60, length()) };      // on se déplace pour un rendez-vous : une heure au moins
  }
  /** Ce que l'on prépare, prêt à publier : { room }, ou { wrong, at } : ce qui manque, et où. */
  function planned() {
    const { when, days, time } = plan;
    const on = when === 'today' ? todayKey() : when === 'tomorrow' ? addDays(todayKey(), 1) : when === 'date' ? plan.on : '';
    if (when === 'date' && !(isDayKey(on) && on >= todayKey() && diffDays(todayKey(), on) <= FAR)) return { wrong: 'Choisissez un jour, dans les trois mois.', at: 'hlDate' };
    if (when === 'weekly' && !days.length) return { wrong: 'Choisissez au moins un jour.', at: '' };
    if (!/^\d{2}:\d{2}$/.test(time)) return { wrong: 'Choisissez une heure.', at: 'hlTime' };
    const [h, m] = time.split(':').map(Number);
    const own = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const room = { ...(on ? { on } : {}), days: on ? [] : days, time: h * 60 + m, len: plan.len, zone: own && isZone(own) ? own : 'Europe/Paris' };
    if (on && rdvNow(room, now()).start <= now()) return { wrong: 'Cette heure est déjà passée.', at: 'hlTime' };
    return { room };
  }
  function propose() {
    keepPlan();
    const { room, wrong, at } = planned();
    if (wrong) { ui.toast(wrong, 'warn'); if (at) $(at).focus(); return; }
    if (!ctx.canWrite()) { ctx.joinFirst(() => hall('plan'), 'Rejoignez la promo : vous proposerez ce rendez-vous ensuite.'); return; }
    once(async () => {
      if (!await ctx.ready()) return;
      const p = await social.publish({ text: rdvText(room), tag: 'seance', profile: ctx.profile() });
      if (!p || !p.room) return;
      await social.keepRdv(p.id, { name: p.name, ...p.room });
      ctx.add(p);
      plan = null;
      hall('hall', p);
      ui.toast('Rendez-vous proposé.', 'success');
    });
  }
  /** Le rendez-vous qu'il y a déjà ce jour-là, s'il y en a un : { p, start }. Mieux vaut s'y retrouver que d'en faire deux. */
  function clash() {
    const { room } = planned();
    return room && rdvs ? rdvsOn(rdvs, dayKey(new Date(rdvNow(room, now()).start))).find(x => x.start > now()) || null : null;
  }
  /** « ce soir à 21 h », « demain à 9 h », « lundi à 9 h », « le 3 janvier à 9 h ». */
  function sayStart(ms) {
    const d = new Date(ms);
    const k = dayKey(d);
    const gap = diffDays(todayKey(), k);
    const day = gap === 0 ? (d.getHours() >= 18 ? 'ce soir' : 'aujourd\'hui') : gap === 1 ? 'demain' : gap > 1 && gap < 7 ? WD_NAMES[d.getDay()] : `le ${frDate(k, { day: 'numeric', month: 'long' })}`;
    return `${day} à ${fmtHour(hhmm(d))}`;
  }
  /** Quand : « ce soir à 21 h », ou « du lundi au vendredi à 9 h ». */
  const sayRdv = r => { if (r.on) return sayStart(rdvNow(r, now()).start); const m = atMyTime(r, now()); return `${sayDays(m.days)} à ${fmtHour(m.time)}`; };
  /** Mon prochain rendez-vous : { id, r, name, len, start, state }, ou null. */
  function nextRdv() {
    return Object.entries(social.state().rdv).map(([id, r]) => ({ id, r, name: r.name, len: r.len, ...rdvNow(r, now()) }))
      .filter(x => x.state !== 'late' && x.state !== 'past' && !quit.has(sittingId(x.id, x.start))).sort((a, b) => a.start - b.start)[0] || null;
  }
  const isMine = (id, r) => { const p = listed(id); return p ? p.uid === ctx.me() : r.name === ctx.who(ctx.me()); };
  /** « au rendez-vous de Marge Patiente », ou « à votre rendez-vous » : on ne parle pas de soi par son pseudonyme. */
  const atWhose = (host, mine = host === ctx.who(ctx.me())) => (mine ? 'à votre rendez-vous' : `au rendez-vous ${sayOf(host)}`);
  /** Avec qui : les inscrits que l'on connaît, sinon la personne qui l'a proposé ; '' : c'est le mien, et personne encore. */
  function withWhom(id, r) {
    const p = listed(id) || ctx.find(id);
    const there = p ? others(present(p)) : [];
    return there.length ? names(there) : isMine(id, r) ? '' : r.name;
  }

  const link = id => `${location.origin}${location.pathname}?salon=${id}`;
  /** Le rendez-vous dans son propre agenda : c'est lui qui prévient, même téléphone verrouillé. */
  function eventOf(p) {
    const { start } = rdvNow(p.room, now());
    const next = p.room.on ? start : sittings(p.room, now(), 2).find(t => t > now());
    const about = `Rendez-vous d'écriture ${sayOf(p.name)}, dans Le Journal de Bord. Le salon ouvre dix minutes avant : ${link(p.id)}`;
    const m = atMyTime(p.room, now());
    return { uid: `jdb-r-${p.id}@lejournaldebord.org`, title: 'Écrire ensemble', start: dayKey(new Date(next)), time: m.time, minutes: p.room.len,
      ...(p.room.on ? {} : { rrule: `FREQ=WEEKLY;BYDAY=${byDay(m.days)}` }), description: about, details: about, url: link(p.id), alarms: [{ trigger: '-PT10M', text: 'On écrit ensemble dans dix minutes' }] };
  }
  function saveEvent(id) {
    ui.download(new Blob([buildICS('Écrire ensemble', [eventOf(listed(id))])], { type: 'text/calendar;charset=utf-8' }), 'rendez-vous-ecriture.ics');
    ui.toast('Fichier téléchargé : ouvrez-le, votre agenda propose de l\'ajouter.', 'success', { duration: 6000 });
  }

  /** Le moment, tel qu'une invitation le dit. Elle se lit parfois le lendemain : un jour y a son nom, « demain » y deviendrait faux. */
  function momentOf(r) {
    if (r.type === 'now' && now() >= r.start) return `maintenant, jusqu'à ${hour(r.end)}`;
    if (r.type === 'rdv' && !r.on) return sayMoment(sayRdv(r), r.len);
    const start = r.type === 'now' ? r.start : rdvNow(r, now()).start;
    const d = new Date(start);
    return sayMoment(diffDays(todayKey(), dayKey(d)) === 1 ? `${WD_NAMES[d.getDay()]} à ${hour(start)}` : sayStart(start), r.len);
  }
  /** Une invitation à envoyer comme on veut : le lien mène droit au salon. */
  async function invite(id) {
    const p = await get(id).catch(() => null);
    if (!p || !p.room) return;
    await send('Écrire ensemble', inviteText(momentOf(p.room)), link(id));
  }
  async function send(title, text, url) {
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title, text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text} ${url}`); ui.toast('Invitation copiée. Collez-la dans un message.', 'success'); }
    catch { prompt('Le lien, à copier :', url); }
  }

  /* ---------- Qui est en ligne ---------- */

  const seen = () => social.state().online === true;
  async function loadPeople(force) {
    if (!seen() || (!force && Date.now() - peopleAt < MIN)) return;
    peopleAt = Date.now();
    try { people = (await social.online()).filter(p => !ctx.isMuted(p.uid)); renderHall(); } catch (e) { warn(e); }
  }
  /** On se voit entre membres qui l'ont choisi : pour voir, il faut accepter d'être vu·e. */
  function setSeen(on) {
    if (!ctx.canWrite()) { ctx.joinFirst(() => hall(), 'Rejoignez la promo pour voir qui est en ligne.'); return; }
    once(async () => {
      await social.saveOnline(on);
      people = null;
      peopleAt = 0;
      await ctx.publish();
      if (on) await loadPeople(true);
      ui.toast(on ? 'Les membres qui l\'ont choisi aussi vous voient en ligne, sous votre pseudonyme.' : 'Vous n\'apparaissez plus en ligne.', on ? 'success' : '', { key: 'enligne' });
    });
  }

  /* ---------- Dire qui est là ---------- */

  const others = uids => uids.filter(u => u !== ctx.me() && !ctx.isMuted(u));
  /** Les personnes avec qui j'ai écrit dans ce salon. */
  const company = p => others([...new Set([p.uid, ...p.here, ...p.went])]);
  /** « Marge Patiente », « Marge Patiente et Note de Bas », « Marge Patiente et 3 autres ». On ne demande que les noms qui s'écrivent. */
  function names(uids) {
    ctx.need(uids.slice(0, 2));
    const known = uids.map(u => ctx.who(u)).filter(Boolean);
    if (!known.length) return uids.length > 1 ? `${uids.length} membres` : 'un membre';
    if (uids.length === 1) return known[0];
    if (uids.length === 2 && known.length === 2) return `${known[0]} et ${known[1]}`;
    const n = uids.length - 1;
    return `${known[0]} et ${n > 1 ? `${n} autres` : 'un autre membre'}`;
  }
  /** « Camille et Nour écrivent », « 3 personnes y viennent » : le verbe suit. */
  const verb = (uids, one, many) => (uids.length > 1 ? many : one);
  const faces = (uids, max = 4) => (!uids.length ? '' : `<span class="sl-faces" aria-hidden="true">${uids.slice(0, max).map(u => ctx.face(u, ctx.who(u) || '·', ' avatar-sm')).join('')}</span>`);
  const act = (name, id, text, cls, ic = '') => `<button type="button" class="${cls}" data-sl="${name}"${id ? ` data-v="${esc(id)}"` : ''}${busy ? ' disabled' : ''}>${ic ? icon(ic, 'ic-sm') : ''}${esc(text)}</button>`;

  /* ---------- Une fois dedans : salle.js ---------- */

  const inTalk = () => { const p = ctx.talk.id() ? listed(ctx.talk.id()) || ctx.talk.post() : null; return p && p.room && p.room.type === 'now' ? p : null; };
  const salle = createSalle({
    ...ctx, act, names, openEnd, changed, baseOf, busy: () => busy,
    room: () => { const p = inTalk(); return p && roomOf(p); },
    mine: () => { const r = clock.room(), p = r && listed(r.id); return p && p.room && !ended(p) ? roomOf(p) : null; },
    name: () => (ctx.profile() || {}).name || '', quiet: () => social.state().quiet,
    next(fin) {
      const n = whatNext({ met: fin.met, open: live().filter(p => p.id !== fin.id && others(around(p)).length), rdvs: rdvs || [], me: ctx.me(), now: now() });
      if (n.what === 'join') { const who = others(around(n.p)); return { say: `${cap(names(who))} ${verb(who, 'continue', 'continuent')} ${mins(n.p.room.end - now())}.`, act: act('enter', n.p.id, 'Rejoindre', 'btn btn-primary', 'play') }; }
      if (n.what === 'come') return { say: `${cap(sayStart(n.start))}, on recommence ?`, act: act('come', n.p.id, 'Je viens', 'btn btn-primary') };
      if (n.what === 'plan') return { say: 'Demain à la même heure ?', act: act('replan', '', 'Le proposer', 'btn btn-primary') };
      return { say: n.start ? `Votre prochain rendez-vous : ${sayStart(n.start)}.` : '', act: act('launch', '30', 'Encore 30 min', 'btn btn-primary', 'play') };
    },
  });

  /* ---------- La fenêtre « Salons d'écriture » ---------- */

  const length = () => len || roomFor(clock.habits().goal);
  /** Ouvre la fenêtre, ou change ce qu'elle montre. p : le rendez-vous à mettre en avant, même si la liste ne l'a pas encore. */
  function hall(v = 'hall', p = null) {
    const shown = visible('hallModal');
    view = v;
    if (v === 'plan' && !plan) plan = newPlan();
    if (p) { pick = p.id; cal = false; if (!(rdvs || []).some(x => x.id === p.id)) rdvs = [p, ...(rdvs || [])]; }
    if (inTalk()) ui.closeModal('talkModal');
    renderHall(true);
    if (shown) { $('hallModal').querySelector('.modal').scrollTop = 0; return; }
    ui.openModal('hallModal');
    ask(true);
    loadRdvs({ force: Date.now() - rdvsAt > MIN && (rdvs || []).some(x => x.uid === ctx.me()) });        // j'en tiens un : qui s'y est ajouté ?
    loadPeople();
    pulse();
  }

  const lengths = (sel, name) => `<div class="df-chips" role="radiogroup" aria-label="Combien de temps">${ROOM_CHOICES.map(m =>
    `<button type="button" role="radio" aria-checked="${m === sel}" class="df-chip${m === sel ? ' on' : ''}" data-sl="${name}" data-v="${m}">${fmtDuration(m)}</button>`).join('')}</div>`;

  /** « Camille et Nour écrivent, encore 40 min. », en deux morceaux : qui, puis quoi. */
  function sayLive(p) {
    const there = others(around(p));
    const room = p.uid === ctx.me() ? 'Votre salon' : 'Un salon';          // quand il n'y a personne à nommer
    if (phaseOf(p).phase === 'wait') return [there.length ? cap(names(there)) : room, `${there.length ? `${verb(there, 'est là', 'sont là')}, on` : ''} commence à ${hour(p.room.start)}.`.trim()];
    const left = `encore ${mins(p.room.end - now())}.`;
    if (inside(p)) return ['Vous écrivez', `${there.length ? `avec ${names(there)}, ` : ''}${left}`];
    return there.length ? [cap(names(there)), `${verb(there, 'écrit', 'écrivent')}, ${left}`] : [room, `est ouvert, ${left}`];
  }
  function nowHTML(list, main) {
    return `<section class="hl-now"><h3 class="hl-t">En ce moment</h3><ul class="sl-list">${list.map(p => {
      const [who, what] = sayLive(p);
      const there = others(around(p));
      return `<li class="sl-row">${faces(there.length ? there : around(p), 2)}<span class="sl-who"><b>${esc(who)}</b><span>${esc(what)}</span></span>${inside(p) ? act('back', '', 'Revenir', `btn ${main()}`) : act('enter', p.id, 'Rejoindre', `btn ${main()}`)}</li>`;
    }).join('')}</ul></section>`;
  }

  /** Les rendez-vous à venir, du plus proche au plus lointain. Celui dont le salon est ouvert est déjà plus haut ; celui que l'on a manqué ne se rappelle qu'aux personnes qui y venaient. */
  function upcoming() {
    return (rdvs || []).map(p => ({ p, ...rdvNow(p.room, now()) })).filter(x => {
      if (x.state === 'past' || live().some(r => r.id === sittingId(x.p.id, x.start) || lateFor([r], x.p, x.start))) return false;
      return x.state !== 'late' || coming(x.p) || x.p.id === pick;
    }).sort((a, b) => a.start - b.start);
  }
  /** Tenu par qui, et qui y vient. */
  function sayHost({ p }) {
    const guests = others(present(p)).filter(u => u !== p.uid);
    const often = p.room.on ? '' : `, ${sayDays(atMyTime(p.room, now()).days)}`;
    if (p.uid === ctx.me()) return guests.length ? `Votre rendez-vous${often}. ${cap(names(guests))} y ${verb(guests, 'vient', 'viennent')}.` : `Votre rendez-vous${often}. La promo le voit, et peut s'y ajouter.`;
    if (coming(p)) return `Vous y serez, avec ${names([p.uid, ...guests])}${often}.`;
    return `Tenu par ${p.name}${often}.${guests.length ? ` ${cap(names(guests))} y ${verb(guests, 'vient', 'viennent')} aussi.` : ''}`;
  }
  /** Le prochain rendez-vous, en grand : y venir ; puis deux gestes, et pas plus : le mettre dans son agenda, inviter quelqu'un. */
  function nextHTML(x, rest, main) {
    const title = `<h3 class="hl-t">${x && x.state === 'late' ? 'Le rendez-vous' : 'Le prochain rendez-vous'}</h3>`;
    if (!x) return `<section class="hl-next">${title}<p class="hl-p">${rdvs ? 'Aucun rendez-vous pour l\'instant. Proposez une heure, les autres s\'y ajoutent.' : 'Lecture…'}</p>${rdvs ? `<p class="hl-more">${act('plan', '', 'Proposer une heure', 'link-btn')}</p>` : ''}</section>`;
    const { p, start, state } = x;
    const links = [];
    let html;
    if (state === 'late') {
      html = `<p class="hl-p">Personne n'a ouvert la séance de ${hour(start)}. Vous pouvez commencer maintenant, pour ${fmtDuration(lateLen(p.room, start, now()))}.</p>${act('begin', p.id, 'Commencer', `btn ${main()} btn-lg btn-block`, 'play')}`;
    } else {
      const on = coming(p), open = state !== 'far';
      html = `<p class="hl-big">${esc(cap(sayStart(start)))}, pendant ${fmtDuration(p.room.len)}.</p><p class="hl-p">${esc(sayHost(x))}${on && !open && start - now() < DAY ? ` La salle ouvre à ${hour(start - EARLY)}.` : ''}</p>
        ${open ? act('enter', p.id, 'Rejoindre', `btn ${main()} btn-lg btn-block`, 'play')
    : !on ? act('come', p.id, 'Je viens', `btn ${main()} btn-lg btn-block`)
      : `<div class="hl-two${cal ? ' hl-cal' : ''}">${cal ? calendarsHTML(p) : act('cal', '', 'Ajouter à l\'agenda', 'btn btn-neutral') + act('invite', p.id, 'Inviter quelqu\'un', 'btn btn-neutral')}</div>`}`;
      if (on && !open) links.push(p.uid === ctx.me() ? act('cancel', p.id, 'Retirer ce rendez-vous', 'link-btn') : act('come', p.id, 'Je ne viens plus', 'link-btn'));
      if (on && !open) main();                   // on y vient déjà : plus rien n'appelle ici, ni plus bas
    }
    if (rest.length && !all) links.push(act('all', '', rest.length > 1 ? `Voir les ${rest.length} autres rendez-vous` : 'Voir l\'autre rendez-vous', 'link-btn'));
    return `<section class="hl-next">${title}${html}${links.length ? `<p class="hl-more">${links.join('')}</p>` : ''}
        ${rest.length && all ? `<ul class="sl-list hl-rest">${rest.map(rdvRow).join('')}</ul>` : ''}</section>`;
  }
  function calendarsHTML(p) {
    const google = `<a class="btn btn-neutral" href="${esc(googleCalendarUrl(eventOf(p)))}" target="_blank" rel="noopener noreferrer">Google Agenda</a>`;
    const file = act('file', p.id, 'iPhone, Mac ou Outlook', 'btn btn-neutral');
    return /iphone|ipad|macintosh/i.test(navigator.userAgent) ? file + google : google + file;
  }
  /** Un autre rendez-vous : quand, avec qui, et y venir. */
  function rdvRow(x) {
    const { p, state } = x;
    const go = state !== 'far' ? act('enter', p.id, 'Rejoindre', 'btn btn-neutral btn-sm')
      : p.uid === ctx.me() ? act('cancel', p.id, 'Retirer', 'link-btn') : comeBtn(p);
    return `<li class="sl-row"><span class="sl-who"><b>${esc(cap(sayStart(x.start)))}, ${fmtDuration(p.room.len)}</b><span>${esc(sayHost(x))}</span></span>${go}</li>`;
  }
  const comeBtn = p => `<button type="button" class="btn btn-sm btn-neutral${coming(p) ? ' is-on' : ''}" data-sl="come" data-v="${p.id}" aria-pressed="${coming(p)}"${busy ? ' disabled' : ''}>${coming(p) ? `${icon('check', 'ic-sm')}J'y serai` : 'Je viens'}</button>`;

  function openHTML(main) {
    const p = instead ? live().find(x => x.id === instead) : null;
    if (p) {
      const [who, what] = sayLive(p);
      return `<section class="hl-open"><h3 class="hl-t">Tout de suite</h3><p class="hl-p">Il y a déjà un salon ouvert${others(around(p)).length ? `. ${esc(`${who} ${what}`)}` : `, encore ${mins(p.room.end - now())}.`}</p>
        <div class="hl-two">${act('own', '', 'Ouvrir le mien', 'btn btn-neutral')}${act('enter', p.id, 'Rejoindre', 'btn btn-primary', 'play')}</div></section>`;
    }
    return `<section class="hl-open"><h3 class="hl-t">Tout de suite</h3>${lengths(length(), 'len')}
        ${act('launch', String(length()), 'Ouvrir un salon', `btn ${main()} btn-lg btn-block`, 'play')}
        <p class="form-hint">Qui ouvre le Journal pendant ce temps voit votre salon et peut vous rejoindre. Votre temps compte dans tous les cas.</p></section>`;
  }
  /** Ce qui ne se règle qu'une fois : se montrer en ligne, être prévenu·e. */
  function moreHTML() {
    const on = people || [];
    const list = !seen() ? '' : `<p class="hl-on">${on.length ? `${faces(on.map(x => x.uid), 5)}<span><b>${on.length === 1 ? esc(on[0].name) : `${on.length} membres`}</b> en ligne</span>` : `<span>${people ? 'Pas d\'autre membre en ligne pour l\'instant.' : 'Lecture…'}</span>`}</p>`;
    const row = (name, text, yes) => `<label class="check-row"><input type="checkbox" data-sl-set="${name}"${yes ? ' checked' : ''}${busy ? ' disabled' : ''} /> ${text}</label>`;
    return `<details class="hl-set"${more ? ' open' : ''}><summary>Réglages</summary>
        ${row('seen', 'Me montrer en ligne, et voir qui l\'est', seen())}${list}
        ${clock.canNotify() ? row('tell', 'Me prévenir quand un salon s\'ouvre, même si je suis dans un autre logiciel', tells()) : ''}</details>`;
  }
  function hallHTML() {
    const list = live();
    for (const p of list) if (!inside(p)) salle.look(roomOf(p));
    const next = upcoming();
    const x = next.find(y => y.p.id === pick) || next[0] || null;
    // Un seul bouton appelle : le premier, ou la réponse à « il y a déjà un salon ». Les autres restent à portée, sans insister
    let first = !instead || !list.some(p => p.id === instead);
    const main = () => { const c = first ? 'btn-primary' : 'btn-neutral'; first = false; return c; };
    // Un rendez-vous que l'on m'a montré du doigt (un lien, une carte, « Je viens ») passe devant le salon des autres
    const parts = [() => (list.length ? nowHTML(list, main) : ''), () => nextHTML(x, next.filter(y => y !== x), main)];
    if (x && x.p.id === pick) parts.reverse();
    return `<p class="modal-sub">On écrit en même temps, sur le même chrono, chaque personne sur son texte. Sans micro.</p>
      ${parts.map(f => f()).join('')}
      ${clock.room() ? '' : openHTML(main)}
      <div class="hl-end">${x ? act('plan', '', 'Proposer une autre heure', 'link-btn') : ''}${moreHTML()}</div>`;
  }
  function planHTML() {
    const { when } = plan;
    const days = `<div class="day-chips ag-days hl-days" role="group" aria-label="Quels jours">${WEEK.map(d => {
      const on = plan.days.includes(d);
      return `<button type="button" class="day-chip${on ? ' on' : ''}" data-sl="day" data-v="${d}" aria-pressed="${on}" aria-label="${WD_NAMES[d]}" title="${WD_NAMES[d]}">${WD_LETTERS[d]}</button>`;
    }).join('')}</div>`;
    const date = `<input type="date" class="form-control hl-date" id="hlDate" value="${plan.on}" min="${todayKey()}" max="${addDays(todayKey(), FAR)}" aria-label="Quel jour" required />`;
    return `<p class="modal-sub">On s'y ajoute en un geste. Le salon ouvre tout seul à l'heure dite, même sans vous.</p>
      <fieldset class="df-set"><legend>Quand</legend><div class="df-chips hl-when" role="radiogroup" aria-label="Quand">${WHEN.map(([v, label]) =>
        `<button type="button" role="radio" aria-checked="${v === when}" class="df-chip${v === when ? ' on' : ''}" data-sl="when" data-v="${v}">${label}</button>`).join('')}</div>
        ${when === 'weekly' ? days : when === 'date' ? date : ''}</fieldset>
      <fieldset class="df-set df-hour"><legend>À quelle heure</legend><input type="time" class="form-control" id="hlTime" value="${plan.time}" aria-label="À quelle heure" required /></fieldset>
      <fieldset class="df-set"><legend>Combien de temps</legend>${lengths(plan.len, 'planlen')}</fieldset>
      <div id="hlDo" aria-live="polite">${planDo()}</div>`;
  }
  /** Le rendez-vous que l'on prépare, en une phrase, ou ce qui manque ; et s'il y en a déjà un ce jour-là, on propose d'abord d'y venir. */
  function planDo() {
    const { room, wrong } = planned();
    const x = clash();
    if (x) {
      return `<p class="hl-say">Il y a déjà un rendez-vous ce jour-là, à ${hour(x.start)}.${coming(x.p) ? ' Vous y serez.' : ''}</p>
        <div class="modal-actions">${coming(x.p) ? act('hall', '', 'Retour', 'btn btn-neutral') : ''}${act('propose', '', 'Proposer quand même', 'btn btn-neutral')}${coming(x.p) ? '' : act('come', x.p.id, 'Je viens', 'btn btn-primary')}</div>`;
    }
    return `<p class="hl-say">${esc(wrong || `${cap(sayRdv(room))}, pendant ${fmtDuration(room.len)}.`)}</p>
        <div class="modal-actions">${act('hall', '', 'Retour', 'btn btn-neutral')}${act('propose', '', 'Proposer', 'btn btn-primary')}</div>`;
  }
  /** Un salon où j'étais seul·e : son annonce s'efface, ce qu'il reste à en dire se dit ici. */
  function endedHTML() {
    const { secs, won } = salle.fin();
    return `<p class="modal-sub">${cap(said(secs))} d'écriture.${won ? ' Défi du jour réussi.' : ''}</p>${salle.endHTML()}`;
  }
  function renderHall(force) {
    if (!force && !visible('hallModal')) return;
    if ((view === 'plan' && !plan) || (view === 'end' && !salle.fin())) view = 'hall';
    $('hlTitle').textContent = { hall: 'Salons d\'écriture', plan: 'Proposer une heure', end: 'Salon terminé' }[view];
    fillBlock($('hlBody'), typo({ hall: hallHTML, plan: planHTML, end: endedHTML }[view]()), force);
  }

  const showing = () => { const p = inTalk(); return !!p && inside(p); };
  /** Le salon ou la fenêtre sont ouverts : on suit la seconde. Sinon, rien ne tourne. */
  function pulse() {
    clearTimeout(beat);
    stay();
    if (cams) cams.tick(); else if (showing() && roomNow()) openEyes();
    const talk = !!inTalk();
    salle.paint();
    if (!talk && !visible('hallModal')) return;
    if (visible('hallModal') && view === 'hall') renderHall();
    if (!document.hidden) beat = setTimeout(pulse, talk ? 1000 - (now() % 1000) + 5 : 15000);
  }

  /* ---------- Dans le fil ---------- */

  /**
   * En tête du fil, à part des publications : les salons où l'on écrit en ce moment, et de quoi y entrer d'un geste. Le mien
   * n'y est pas : la barre du bas le dit déjà, partout, et y ramène.
   */
  function feedHTML() {
    const list = live().filter(p => !inside(p));
    if (!list.length) return '';
    return typo(`<section class="sl-now" id="slNow" aria-labelledby="slNowT"><h3 class="hl-t" id="slNowT">En ce moment</h3>
      <ul class="sl-list">${list.slice(0, 3).map(p => {
    const [who, what] = sayLive(p);
    const there = others(around(p));
    return `<li class="sl-row"><button type="button" class="sl-see" onclick="promoDo('talk', '${p.id}')">${faces(there.length ? there : around(p), 3)}<span class="sl-who"><b>${esc(who)}</b> <span>${esc(what)}</span></span></button>${act('enter', p.id, 'Rejoindre', 'btn btn-primary btn-sm')}</li>`;
  }).join('')}</ul>${list.length > 3 ? act('hall', '', `Voir les ${list.length} salons ouverts`, 'link-btn') : ''}</section>`);
  }

  /** Le mot qui remplace l'étiquette « Séance ». */
  const labelOf = p => (p.room.type === 'rdv' ? 'Rendez-vous' : 'Salon');
  /** Le corps de la carte, à la place du texte. */
  function cardHTML(p) {
    if (p.room.type === 'rdv') {
      const there = around(p);
      const at = rdvNow(p.room, now());
      if (at.state === 'past') return `<div class="sl-card done"><p class="sl-line">C'était ${esc(sayRdv(p.room))}, pendant ${fmtDuration(p.room.len)}</p></div>`;
      const open = at.state === 'soon' || at.state === 'open' || rooms.some(x => x.id === sittingId(p.id, at.start) && !ended(x));
      const own = p.uid === ctx.me();
      const go = open ? act('enter', p.id, 'Rejoindre', 'btn btn-primary btn-sm')
        : own ? act('see', p.id, 'Voir', 'btn btn-neutral btn-sm') : comeBtn(p);
      return `<div class="sl-card"><p class="sl-line">${esc(cap(sayRdv(p.room)))}, pendant ${fmtDuration(p.room.len)}</p>
          <div class="sl-row">${faces(there, 3)}<span class="sl-who"><span>${there.length > 1 ? `${there.length} personnes y viennent` : own ? 'Vous y serez.' : 'On s\'y retrouve, chaque personne sur son texte.'}</span></span>${go}</div></div>`;
    }
    const n = wroteIn(p);
    if (ended(p)) return `<div class="sl-card done"><p class="sl-line">${n > 1 ? `${n} personnes ont écrit ensemble` : 'Écrit'} pendant ${fmtDuration(p.room.len)}</p></div>`;
    const there = around(p);
    const k = phaseOf(p);
    const what = k.phase === 'wait' ? `Commence dans ${mins(p.room.start - now())}` : `Encore ${mins(p.room.end - now())}`;
    return `<div class="sl-card live"><p class="sl-line">${p.room.of ? esc(cap(atWhose(p.room.of))) : 'On écrit ensemble'}</p>
        <div class="sl-row">${faces(there, 3)}<span class="sl-who"><b>${what}</b><span>${there.length > 1 ? `${there.length} personnes` : there.length ? 'Une personne' : 'La salle est ouverte'}</span></span>
        ${inside(p) ? act('back', '', 'Revenir', 'btn btn-primary btn-sm') : act('enter', p.id, 'Rejoindre', 'btn btn-primary btn-sm')}</div></div>`;
  }
  /** Le premier mot d'une discussion encore vide. */
  const quietText = p => (p.room.type === 'rdv' ? 'Une question sur ce rendez-vous ? Posez-la ici.' : ended(p) ? 'Rien ne s\'est dit pendant ce salon : on écrivait.' : 'Rien ne s\'est encore dit. Un bonjour suffit.');

  /* ---------- Prévenir ---------- */

  const TELL = 'jdb_salon_notif';
  const tells = () => clock.canNotify() && Notification.permission === 'granted' && ctx.get(TELL) === '1';
  /** Une annonce peut attendre son tour (une fenêtre est ouverte, on écrit) : elle ne se dit plus une fois son heure passée, à l'horloge de cet appareil. */
  const until = ms => ms - slip();
  /** Un salon vient de s'ouvrir : un message, jamais pendant qu'on écrit, jamais deux coup sur coup. */
  function tell(p) {
    if (told(p.id)) return;
    const last = Math.min(p.room.start + 15 * MIN, p.room.end - 10 * MIN);
    const mine = p.room.of && Object.values(social.state().rdv).some(r => r.name === p.room.of);       // « Fermer pour aujourd'hui » vaut aussi ici, sauf pour mes rendez-vous
    if (p.uid === ctx.me() || ctx.isMuted(p.uid) || !ctx.canWrite() || inside(p) || now() > last || !around(p).length || (ctx.shut(NEWS) && !mine)) { tellOnce(p.id); return; }
    if (clock.busy() || Date.now() - toldAt < QUIET) return;      // on y reviendra au prochain passage, s'il est encore temps
    if (!document.hidden && clock.told()) { tellOnce(p.id); return; }
    const [name, text] = !p.room.of ? [p.name, `ouvre un salon d'écriture, pour ${fmtDuration(p.room.len)}.`]
      : [p.room.of === ctx.who(ctx.me()) ? 'Votre rendez-vous d\'écriture' : `Le rendez-vous d'écriture ${sayOf(p.room.of)}`, 'commence.'];
    if (document.hidden) { if (!tells()) return; clock.notify(`${name} ${text}`, 'salon', () => enter(p.id), true); } else if (!ctx.showing()) {
      ui.announce('', '', { key: 'salon', duration: 12000, until: until(last), card: { face: ctx.face(p.uid, p.name), name, text }, action: { label: 'Rejoindre', fn: () => enter(p.id) },
        ...(mine ? {} : { close: () => ctx.hush(NEWS) }) });
    }
    tellOnce(p.id);
    toldAt = Date.now();
  }
  /** Mon rendez-vous approche : dix minutes avant, le salon est ouvert. */
  function remind() {
    const r = ctx.canWrite() && !clock.room() ? nextRdv() : null;
    if (!r || r.state === 'far' || told(`${r.id}/${r.start}`)) return;
    if (clock.busy() && !document.hidden) return;
    tellOnce(`${r.id}/${r.start}`);
    const name = () => `On écrit ensemble${r.start - now() > MIN ? ` dans ${mins(r.start - now())}` : ''}`;
    const text = `${atWhose(r.name, isMine(r.id, r.r))}.`;
    if (document.hidden) clock.notify(`${name()}, ${text}`, 'salon', () => enter(r.id), tells());
    else ui.announce('', '', { key: 'salon', duration: 15000, until: until(r.start + LATE), card: () => ({ face: `<span class="avatar">${icon('users', 'ic-sm')}</span>`, name: name(), text: cap(text) }), action: { label: 'Rejoindre', fn: () => enter(r.id) } });
  }
  /** Toutes les vingt secondes : l'heure des rendez-vous, mon signe de vie, et de temps en temps une question à la base. */
  function minute() {
    if (!ctx.me() || !ctx.isOpen()) return;
    if (document.hidden && !tells()) return;
    remind();
    salle.sign();
    stay();
    if (rooms.some(p => !p.gone && ended(p))) { rooms.forEach(p => { p.gone = ended(p); }); changed(); } else { ctx.line(); repaint(); }
    if (!clock.busy()) { ask(); if (!document.hidden) loadRdvs({ few: true }); }
  }

  /** Les salons du fil : redessinés sur place, sans rien relire. */
  function repaint() {
    const top = $('slNow');
    if (top && !top.contains(document.activeElement)) top.outerHTML = feedHTML();
    document.querySelectorAll('#promoFeed .sl-card').forEach(el => {
      const p = ctx.find(el.closest('[data-post]').dataset.post);
      if (p && p.room && !el.contains(document.activeElement)) el.outerHTML = typo(cardHTML(p));
    });
  }

  /*
   * Les lignes possibles sur le tableau de bord : { key, name, text, icon, go, act: { label, go }, says (la phrase suit le nom, sans virgule) },
   * ou null. promo.js montre la plus pressée ; key : ce que l'on ne montre plus de la journée quand on la ferme. Tout ce que
   * personne n'a demandé a la même : fermé une fois, c'est fermé.
   */
  const ready = () => ctx.isOpen() && ctx.canWrite() && !clock.room();
  const NEWS = 'nouvelles';
  /** Le salon que je viens de finir, tant que je n'ai pas répondu. */
  function lineOver() {
    const o = salle.over();
    return o && { key: '', name: o.text, text: '', says: true, icon: 'check', go: o.go, act: { label: o.act, go: o.go }, close: o.close };
  }
  /** Mon rendez-vous, dans l'heure ou commencé. */
  function lineSoon() {
    const r = ready() ? nextRdv() : null;
    if (!r || r.start - now() >= SOON) return null;
    crew(r.id, r.r);
    const who = withWhom(r.id, r.r), go = () => enter(r.id);
    return { key: `${r.id}/${r.start}`, name: r.start > now() ? `On écrit ensemble dans ${mins(r.start - now())}` : 'On écrit ensemble', text: isMine(r.id, r.r) && who ? `avec ${who}` : atWhose(r.name, isMine(r.id, r.r)), icon: 'users',
      ...(r.state === 'far' ? { go: () => ctx.talk.open(r.id) } : { go, act: { label: 'Rejoindre', go } }) };
  }
  /** Un salon que quelqu'un d'autre a ouvert, de préférence un où l'on sait qui écrit : tout le monde peut y venir. */
  function lineOpen() {
    if (!ctx.isOpen() || clock.room() || ctx.shut(NEWS)) return null;
    const open = live().filter(x => x.uid !== ctx.me() && others(around(x, null)).length);
    const p = open.find(x => others(around(x)).length) || open[0];
    if (!p) return null;
    salle.look(roomOf(p));
    const [name, text] = sayLive(p), there = others(around(p));
    return { key: NEWS, name, text, says: true, icon: 'users', face: faces(there.length ? there : around(p), 1), go: () => ctx.talk.open(p.id), act: { label: 'Rejoindre', go: () => enter(p.id) } };
  }
  /** Le rendez-vous du jour, le plus proche : le mien (le soir, celui de demain aussi), ou celui que quelqu'un propose, où l'on vient d'un geste. */
  function lineDay() {
    if (!ctx.isOpen() || clock.room()) return null;
    const r = ready() ? nextRdv() : null;
    const gap = r ? diffDays(todayKey(), dayKey(new Date(r.start))) : -1;
    const mine = gap >= 0 && gap <= (new Date().getHours() >= 18 ? 1 : 0);
    const x = ctx.shut(NEWS) ? null : rdvsOn(rdvs || [], todayKey()).find(y => !coming(y.p) && !ctx.isMuted(y.p.uid) && now() < y.start + LATE);
    if (x && !(mine && r.start <= x.start)) return { key: NEWS, name: cap(sayStart(x.start)), text: 'on écrit à plusieurs.', icon: 'calendar', go: () => hall('hall', x.p), act: { label: 'Je viens', go: () => come(x.p.id) } };
    if (!mine) return null;
    crew(r.id, r.r);
    const who = withWhom(r.id, r.r);
    return { key: `${r.id}/${r.start}`, name: cap(sayStart(r.start)), text: who ? `vous écrivez avec ${who}` : 'votre rendez-vous d\'écriture', icon: 'calendar', go: () => ctx.talk.open(r.id) };
  }

  /* ---------- Dans le calendrier ---------- */

  /** Mes rendez-vous entre deux jours : [{ id, day, time, len, open (on peut y entrer), who }]. */
  function meets(from, to) {
    if (!ctx.isOpen()) return [];
    const a = Math.max(now(), +parseDay(from));
    const z = +parseDay(addDays(to, 1));
    return Object.entries(social.state().rdv).flatMap(([id, r]) => sittings(r, a, 99, 45).filter(t => t < z).map(t => {
      const d = new Date(t);
      return { id, day: dayKey(d), time: hhmm(d), len: r.len, open: now() >= t - 10 * MIN && !quit.has(sittingId(id, t)), who: withWhom(id, r) };
    }));
  }

  /* ---------- Une invitation reçue ---------- */

  /** Le lien d'un salon, ouvert avant d'avoir un compte ou de s'être connecté·e : on s'en souvient trois heures. */
  function invited(id) {
    if (isPostId(id)) ctx.set(PENDING, JSON.stringify({ id, at: Date.now() }));
  }
  const pending = () => { try { const x = JSON.parse(ctx.get(PENDING) || 'null'); return x && isPostId(x.id) && Date.now() - x.at < 3 * 60 * MIN ? x.id : ''; } catch { return ''; } };
  async function openInvite() {
    const id = pending();
    if (!id || !ctx.isOpen()) return false;
    ctx.set(PENDING, '');
    let p = null;
    try { p = await get(id, true); } catch (e) { warn(e); }
    if (!p || !p.room) { ui.toast('Ce salon n\'existe plus. En voici d\'autres.', ''); hall(); return true; }
    if (p.room.type === 'rdv') {
      const at = rdvNow(p.room, now());
      if (at.state === 'past') { ui.toast('Ce rendez-vous est passé. En voici d\'autres.', ''); hall(); return true; }
      if (coming(p) && (at.state === 'soon' || at.state === 'open')) enter(id); else hall('hall', p);       // rien ne se publie avant un geste
    } else if (ended(p)) { ui.toast('Ce salon est terminé. Le prochain peut être le vôtre.', ''); hall(); } else ctx.talk.open(id);
    return true;
  }

  /* ---------- Les gestes ---------- */

  const DO = {
    ...salle.acts,
    hall: () => hall(), see: id => hall('hall', listed(id) || ctx.find(id)), close: () => ui.closeModal('hallModal'), plan: () => hall('plan'), propose,
    launch: v => launch(Number(v)), own: () => launch(length(), true),
    enter, begin, back, leave: () => leave(), come, cancel, invite, file: saveEvent,
    all: () => { all = true; renderHall(true); },
    cal: () => { cal = true; renderHall(true); },
    len: v => { len = Number(v); renderHall(true); },
    planlen: v => { keepPlan(); plan.len = Number(v); renderHall(true); },
    when: v => {
      keepPlan();
      plan.when = v;
      // Une heure que l'on n'a pas choisie suit le jour : tout à l'heure aujourd'hui, l'heure habituelle les autres jours
      if (!plan.own) plan.time = v === 'today' ? todayAt() : clock.habits().time;
      renderHall(true);
    },
    day: v => {
      keepPlan();
      const d = Number(v);
      plan.days = plan.days.includes(d) ? plan.days.filter(x => x !== d) : [...plan.days, d].sort();
      renderHall(true);
    },
    // « Demain à la même heure ? » : le formulaire est déjà rempli
    replan: () => {
      const f = salle.fin();
      plan = { ...newPlan(), when: 'tomorrow', time: hhmm(new Date(f.start)), own: true, len: ROOM_CHOICES.includes(f.len) ? f.len : 60 };
      hall('plan');
    },
    text: () => { const t = clock.text(); salle.calm(); ui.closeModal('talkModal'); if (t) t.go(); },
    // Noter ses pages, puis revenir à la fin du salon
    log: () => {
      const f = salle.fin(), log = f && clock.log(f);
      ui.closeModal('talkModal');
      ui.closeModal('hallModal');
      if (log) log.go(pages => { salle.addPages(pages); openEnd(); });
    },
  };
  /** Ce qui est écrit dans les champs, avant de redessiner la fenêtre. */
  function keepPlan() {
    const t = $('hlTime'), d = $('hlDate');
    if (t && t.value !== plan.time) { plan.time = t.value; plan.own = true; }
    if (d) plan.on = d.value;
  }
  function onClick(e) {
    const b = e.target.closest('[data-sl]');
    if (b && !b.disabled && DO[b.dataset.sl]) DO[b.dataset.sl](b.dataset.v);
  }
  $('hallModal').addEventListener('click', onClick);
  $('hallModal').addEventListener('modal-close', () => { clearTimeout(beat); plan = null; pick = instead = ''; all = cal = more = false; pulse(); });
  $('hallModal').addEventListener('input', e => {
    if (!plan || !['hlTime', 'hlDate'].includes(e.target.id)) return;
    keepPlan();
    $('hlDo').innerHTML = typo(planDo());
  });
  $('hallModal').addEventListener('change', async e => {
    const { slSet } = e.target.dataset;
    if (slSet === 'seen') setSeen(e.target.checked);
    if (slSet !== 'tell') return;
    const on = e.target.checked && await clock.askNotify();
    e.target.checked = on;
    ctx.set(TELL, on ? '1' : '');
  });
  $('hallModal').addEventListener('toggle', e => { if (e.target.matches('.hl-set')) more = e.target.open; }, true);
  $('tkRoom').addEventListener('click', onClick);
  $('tkBody').addEventListener('click', onClick);
  $('promoFeed').addEventListener('click', onClick);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stay(); else if (ctx.me()) { pulse(); minute(); } });

  return {
    act: (name, v) => (DO[name] ? DO[name](v) : undefined),
    watch, ask, live, listed, meets, cardHTML,
    /** Ce qui peut s'afficher sur le tableau de bord, du plus pressé au moins pressé (promo.js y mêle les réponses reçues et le fil). */
    lines: { over: lineOver, soon: lineSoon, open: lineOpen, day: lineDay }, NEWS,
    /** La même fin, pour l'éditeur : { short, act, go, close }, ou null. */
    over: salle.over,
    /** Un de mes rendez-vous, depuis le calendrier : j'y entre si c'est l'heure, sinon je vois qui y vient. */
    openRdv(id) { const r = social.state().rdv[id]; const at = r ? rdvNow(r, now()).state : ''; if (at && at !== 'far' && at !== 'past') enter(id); else ctx.talk.open(id); },
    crew(id) { const r = social.state().rdv[id]; if (r) crew(id, r); },
    send, labelOf, feedHTML, quietText, finished, back, leave, beside, crew: crewFaces, invited, openInvite, pending: () => !!pending(),
    /** La discussion d'un salon s'ouvre, change, se referme. */
    talkOpened() { if (!cams) loading = null; pulse(); }, talkClosed, talkChanged(p) { const k = listed(p.id); if (k && k !== p) Object.assign(k, p); salle.paint(); },
    /** Une publication supprimée depuis le fil : un salon, un rendez-vous n'est plus à annoncer. */
    dropped(p) {
      if (!p.room) return;
      rooms = rooms.filter(x => x.id !== p.id);
      rdvs = rdvs && rdvs.filter(x => x.id !== p.id);
      crews.delete(p.id);
      if (social.state().rdv[p.id]) social.keepRdv(p.id, null).catch(warn);
    },
    camOff,
    /** Une personne masquée, ou qui ne l'est plus : son image aussi. */
    seen: () => { if (cams) cams.refresh(); },
    /** Une personne masquée : je quitte les rendez-vous qu'elle tient. */
    async muted(target) {
      if (!Object.keys(social.state().rdv).length) return;
      await loadRdvs({ force: true });
      for (const id of Object.keys(social.state().rdv)) {
        const p = await get(id).catch(() => null);
        if (p && p.uid === target) { await social.react(id, '').catch(warn); await social.keepRdv(id, null).catch(warn); }
      }
      changed();
    },
    /** Un nom que l'on cherchait est arrivé. */
    named: () => { salle.named(); if (cams) cams.named(); changed(); },
    /** Le fil n'a pas à montrer deux fois un salon en cours, ni un salon où il ne s'est rien passé. */
    hides: p => !!p.room && (live().some(x => x.id === p.id) || forgotten(p, now()) || (p.room.type === 'now' && !ended(p) && !inside(p) && !around(p, null).length && !p.replies)),
    showing,
    start() {
      clearInterval(slow); slow = setInterval(minute, 20000); ask(true); remind();
      loadRdvs({ few: true }); salle.tidy().catch(warn);
      if (ctx.get('jdb_cam')) openEyes().then(c => c && c.tidy());       // la page s'était fermée caméra allumée
    },
    reset() {
      if (cams) cams.reset();
      watch(false);
      clearTimeout(beat);
      clearInterval(slow);
      rooms = []; roomsAt = 0; rdvs = null; rdvsAt = 0; rdvsAll = false; crews.clear(); len = 0; view = 'hall'; plan = null; pick = instead = sweep = ''; all = cal = more = busy = false;
      people = null; peopleAt = 0; clockAt = 0; toldAt = 0; leaveNear(); leaveNear = () => {}; near = ''; salle.reset();
      ui.closeModal('hallModal');
    },
  };
}
