/* ============================================================
   ENSEMBLE — écrire à plusieurs, chacun chez soi, sur le même chrono
   Un seul bouton sur la page de la promo, « Écrire ensemble ». Tout le reste est derrière lui :
     • la fenêtre : les salons du moment, en ouvrir un, les rendez-vous (ce soir, demain ou chaque semaine), qui est en ligne ;
     • le salon : la discussion d'une publication, avec en tête le chrono commun et les personnes présentes ;
     • dans le fil, la carte d'un salon ou d'un rendez-vous ;
     • ailleurs dans le Journal : un message quand un salon s'ouvre, une ligne sur le tableau de bord, mes rendez-vous
       dans le calendrier.
   Qui le veut peut aussi se montrer en train d'écrire, sans micro : cameras.js, chargé en entrant dans un salon.
   Les calculs sont dans salons.js et chrono.js, la base dans social.js. Le chrono qui tourne est celui du défi du
   jour (defis.js) : le temps écrit ici compte pour la journée.
============================================================ */
import { dayKey, todayKey, isDayKey, parseDay, addDays, diffDays, frDate } from './core.js';
import { WEEK, WD_NAMES, WD_LETTERS, fillBlock, fmtDuration, fmtHour, sayDays } from './agenda.js';
import { ROOM_CHOICES, roomFor, roomClock, fmtClock } from './chrono.js';
import { callText, sittingText, rdvText, sittings, atMyTime, rdvNow, present, wroteIn, forgotten, isZone, LONGEST } from './salons.js';
import { sittingId, isPostId } from './social.js';
import { buildICS, googleCalendarUrl, byDay } from './ics.js';
import { typo } from './humour.js';

const MIN = 60000;
const ASK_EVERY = 4 * MIN;           // hors de la promo : une question de temps en temps, pas d'écoute
const RDV_TTL = 5 * MIN;
const CREW_TTL = 30 * MIN;           // qui vient à mon rendez-vous : relu de temps en temps pour le tableau de bord
const QUIET = 10 * MIN;              // jamais deux annonces de salon à moins de dix minutes
const SOON = 60 * MIN;               // mon rendez-vous s'annonce une heure avant sur le tableau de bord
const SEEN_WRITING = 300;            // cinq minutes d'écriture : on a vraiment écrit avec les autres
const RDV_AGE = 45 * 24 * 60 * MIN;  // un rendez-vous où personne ne s'est inscrit s'efface de la liste au bout de ce temps
const PENDING = 'jdb_salon';         // l'invitation ouverte avant d'avoir un compte
const FAR = 90;                      // un rendez-vous d'un seul jour se propose jusqu'à trois mois à l'avance
const WHEN = [['today', 'Aujourd\'hui'], ['tomorrow', 'Demain'], ['date', 'Un autre jour'], ['weekly', 'Chaque semaine']];

const said = secs => (secs < 60 ? 'moins d\'une minute' : fmtDuration(Math.floor(secs / 60)));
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
 *   talk                   la fenêtre de discussion : { open(id, àLaFin), id(), write(texte), quiet()  le mot d'une discussion vide a changé }
 *   clock                  le chrono (app.js) : { room(), busy(), enter(salon), exit(), text(), canNotify(), askNotify(), notify(texte, nom, go),
 *                          habits()  { time, goal } : l'heure où l'on écrit d'habitude, et la durée de son défi du jour (0 : pas de défi) ;
 *                          log({ day, had })  noter les pages d'une séance, si elles ne se comptent pas toutes seules : { label, go(ensuite) }, ou null }
 *   get(clé), set(clé, valeur)
 *   ui                     esc, icon, toast, announce, openModal, closeModal, download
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
  const crews = new Map();     // les miens, relus un à un pour dire qui y vient : { p, at }
  let stop = null;             // l'écoute en direct, promo affichée
  let view = 'hall';           // ce que montre la fenêtre : 'hall' ; 'plan', proposer un rendez-vous ; 'noted', c'est noté
  let len = 0;                 // la durée choisie ; 0 : de quoi réussir son défi du jour
  let plan = null;             // le rendez-vous que l'on prépare : { when, on, days, time, own (l'heure est choisie), len }
  let noted = null;            // celui auquel on vient de s'inscrire
  let over = null;             // le salon que je viens de finir : { id, secs, won, day, had (pages de ce jour-là, alors), pages (notées depuis ; null : pas encore) }
  let sweep = '';              // mon salon où personne n'est venu : son annonce s'efface quand je referme la fenêtre
  let busy = false;
  let people = null;           // les membres en ligne ; null : pas encore lus
  let peopleAt = 0;
  let clockAt = 0;             // quand l'horloge a été comparée à celle du serveur
  let head = '';               // ce que montre l'en-tête du salon, pour ne redessiner que ce qui change
  let beat = 0;
  let slow = 0;
  const told = new Set();      // les salons et les rendez-vous déjà annoncés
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
  /** Les personnes présentes, moi compris ; jamais celles que j'ai masquées. */
  const around = p => present(p).filter(u => u === ctx.me() || !ctx.isMuted(u));
  /** Les salons où l'on peut entrer maintenant, les plus récents d'abord. */
  const live = () => rooms.filter(p => !ended(p) && !ctx.isMuted(p.uid) && (around(p).length > 0 || inside(p)));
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
    paintHead();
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
    rooms.forEach(tell);
    changed();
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
    if (on) loadRdvs();
  }
  async function loadRdvs(force) {
    const id = ctx.me();
    if (!ctx.isOpen() || (!force && rdvs && Date.now() - rdvsAt < RDV_TTL)) return;
    rdvsAt = Date.now();
    try {
      const list = await social.rdvs();
      if (ctx.me() !== id) return;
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
    ui.announce(`Le rendez-vous d'écriture de ${r.name} n'a plus lieu.`, '', { key: 'rdv' });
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
      await ctx.need(present(p));
      ctx.line();
    } catch (e) { warn(e); }
  }

  /* ---------- Entrer, écrire, partir ---------- */

  /** Tout le monde sur la même heure : l'horloge de l'appareil est comparée une fois à celle du serveur. */
  async function setClock() {
    if (Date.now() - clockAt > 60 * MIN) { await social.syncClock(); clockAt = Date.now(); }
  }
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
      cams = cams || m.createCameras({ social, ui, me: ctx.me, admin: ctx.admin, room: roomNow, showing, back, who: ctx.who, need: ctx.need, names, face: ctx.face, isMuted: ctx.isMuted, mute: ctx.mute, unmute: ctx.unmute, report: ctx.report, token: ctx.token, get: ctx.get, set: ctx.set });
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
    told.add(p.id);
    over = null;
    const late = now() - Date.now();
    clock.enter({ id: p.id, name: p.name, start: p.room.start - (Math.abs(late) < 5000 ? 0 : late), len: p.room.len });
    ui.closeModal('hallModal');
    changed();
    ctx.talk.open(p.id);
  }

  /** « C'est parti » : une annonce dans le fil, et le chrono tourne. */
  function launch() {
    if (!ctx.canWrite()) { ctx.joinFirst(launch, 'Rejoignez la promo : votre salon s\'ouvre ensuite.'); return; }
    once(async () => {
      if (!await ctx.ready()) return;
      await setClock();
      const p = await social.publish({ text: callText(length()), tag: 'seance', profile: ctx.profile() });
      if (p) await join(p);
    });
  }

  /** La séance d'un rendez-vous : la première personne arrivée l'ouvre, les suivantes la trouvent. */
  async function sit(r) {
    await setClock();
    const at = rdvNow(r.room, now());
    const id = sittingId(r.id, at.start);
    let p = await social.getPost(id);
    if (!p && at.state !== 'soon' && at.state !== 'open') {
      ui.toast(at.state === 'past' ? 'Ce rendez-vous est passé.' : at.state === 'late' ? 'Personne n\'a ouvert cette séance, et il est trop tard pour la commencer.' : `Prochaine séance ${sayStart(at.start)}.`, '');
      hall();
      return;
    }
    if (!p) {
      try { p = await social.publish({ id, text: sittingText(r.room.len, r.name), tag: 'seance', profile: ctx.profile() }); }
      catch (e) {
        if (!e || e.code !== 'social/denied') throw e;
        p = await social.getPost(id);            // quelqu'un vient de l'ouvrir
        if (!p) throw e;
      }
    }
    if (p) await join(listed(p.id) || p);
  }

  /** Je pars avant la fin : le temps écrit reste, et l'on sait que j'y étais. */
  async function leave(quiet) {
    const r = clock.room();
    if (!r) return;
    quit.add(r.id);
    const dark = camOff();
    const secs = clock.exit();
    if (!quiet) {
      if (ctx.talk.id() === r.id) ui.closeModal('talkModal');
      ui.toast(secs >= 60 ? `Vous avez quitté le salon. ${said(secs)} d'écriture : c'est noté.` : 'Vous avez quitté le salon.', secs >= 60 ? 'success' : '', { key: 'salon' });
    }
    try {
      await dark;                              // avant l'annonce, que « clear » efface peut-être
      const p = await get(r.id, true);
      if (p && p.room && !await clear(p)) {
        const code = p.uid === ctx.me() || secs >= SEEN_WRITING ? 'm' : '';
        await social.react(p.id, code);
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
    over = { id: room.id, secs, won, day, had, pages: null };
    const seen = ctx.talk.id() === room.id && !document.hidden;
    const cut = cams && cams.on() ? ' Votre caméra est coupée.' : '';
    const dark = camOff();
    if (cut && seen && !undo) ui.toast(cut.trim(), '', { key: 'cam' });
    changed();
    await dark;
    let p = null;
    try { p = await get(room.id, true); if (p) await ctx.need(company(p)); } catch (e) { warn(e); }
    if (p && p.uid === ctx.me() && wroteIn(p) < 2 && !p.replies) { if (ctx.talk.id() === p.id) sweep = p.id; else { try { await clear(p); p = null; } catch (e) { warn(e); } } }
    changed();
    const text = `${said(secs)} d'écriture${p && company(p).length ? `, avec ${names(company(p))}` : ''}`;
    if (undo) ui.toast(`Votre salon est terminé : ${text}.${cut}`, '', { key: 'salon', duration: 14000, action: { label: 'Ne pas compter', fn: () => { undo(); over = null; changed(); ui.toast('Ce temps n\'est pas compté.', ''); } } });
    else if (!seen) ui.toast(`Salon terminé : ${text}.${won ? ' Défi du jour réussi.' : ''}${cut}`, 'success', { key: 'salon', duration: 9000, ...(p ? { action: { label: 'Voir', fn: () => ctx.talk.open(room.id, true) } } : {}) });
  }
  function talkClosed() {
    const id = sweep;
    sweep = '';
    pulse();
    if (id) get(id, true).then(p => (p ? clear(p) : null)).catch(warn);
  }

  /** Le salon où je suis, d'où que je sois dans le Journal. */
  function back() {
    const r = clock.room();
    ui.closeModal('hallModal');
    if (r) ctx.talk.open(r.id);
    else hall();
  }

  /* ---------- Les rendez-vous ---------- */

  const coming = p => p.uid === ctx.me() || p.here.includes(ctx.me());
  function come(id) {
    if (!ctx.canWrite()) { ctx.joinFirst(() => come(id), 'Rejoignez la promo : votre inscription suit.'); return; }
    once(async () => {
      if (!await ctx.ready()) return;
      const p = await get(id);
      if (!p) { ui.toast('Ce rendez-vous n\'existe plus.', ''); return; }
      const on = !coming(p);
      await social.react(id, on ? 'c' : '');
      mark(p, on ? 'c' : '');
      await social.keepRdv(id, on ? { name: p.name, ...p.room } : null);
      if (on) { noted = p; show('noted'); } else ui.toast('Vous n\'y êtes plus attendu·e.', '');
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
      changed();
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
  /** Un rendez-vous à proposer : aujourd'hui s'il est encore temps qu'on le voie, sinon demain. */
  function newPlan() {
    const at = todayAt();
    const today = at && at <= '22:00';
    return { when: today ? 'today' : 'tomorrow', on: '', days: [], time: today ? at : clock.habits().time, own: false, len: length() };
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
    if (!ctx.canWrite()) { ctx.joinFirst(() => { show('plan'); }, 'Rejoignez la promo : vous proposerez ce rendez-vous ensuite.'); return; }
    once(async () => {
      if (!await ctx.ready()) return;
      const p = await social.publish({ text: rdvText(room), tag: 'seance', profile: ctx.profile() });
      if (!p || !p.room) return;
      await social.keepRdv(p.id, { name: p.name, ...p.room });
      rdvs = [p, ...(rdvs || [])];
      ctx.add(p);
      noted = p;
      plan = null;
      show('noted');
      changed();
    });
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
  const atWhose = (host, mine = host === ctx.who(ctx.me())) => (mine ? 'à votre rendez-vous' : `au rendez-vous de ${host}`);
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
    const about = `Rendez-vous d'écriture de ${p.name}, dans Le Journal de Bord. Le salon ouvre dix minutes avant : ${link(p.id)}`;
    const m = atMyTime(p.room, now());
    return { uid: `jdb-r-${p.id}@lejournaldebord.org`, title: 'Écrire ensemble', start: dayKey(new Date(next)), time: m.time, minutes: p.room.len,
      ...(p.room.on ? {} : { rrule: `FREQ=WEEKLY;BYDAY=${byDay(m.days)}` }), description: about, details: about, url: link(p.id), alarms: [{ trigger: '-PT10M', text: 'On écrit ensemble dans dix minutes' }] };
  }
  function saveEvent() {
    ui.download(new Blob([buildICS('Écrire ensemble', [eventOf(noted)])], { type: 'text/calendar;charset=utf-8' }), 'rendez-vous-ecriture.ics');
    ui.toast('Fichier téléchargé : ouvrez-le, votre agenda propose de l\'ajouter.', 'success', { duration: 6000 });
  }

  /** Une invitation à envoyer comme on veut : le lien mène droit au salon. */
  async function invite(id) {
    const p = await get(id).catch(() => null);
    if (!p || !p.room) return;
    // Une invitation se lit parfois le lendemain : la date y est en toutes lettres, pas « ce soir »
    const day = p.room.on ? atMyTime(p.room, now()) : null;
    const text = p.room.type === 'rdv'
      ? `On écrit ensemble ${day ? `${frDate(day.on, { weekday: 'long', day: 'numeric', month: 'long' })} à ${fmtHour(day.time)}` : sayRdv(p.room)}, chacun chez soi, sur le même chrono. Tu viens ?`
      : `J'écris pendant ${fmtDuration(p.room.len)}, avec un chrono partagé. Chacun chez soi, chacun son texte. Tu viens ?`;
    const url = link(id);
    if (navigator.share && matchMedia('(pointer: coarse)').matches) {
      try { await navigator.share({ title: 'Écrire ensemble', text, url }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(`${text} ${url}`); ui.toast('Invitation copiée. Collez-la dans un message.', 'success'); }
    catch { prompt('Le lien du salon, à copier :', url); }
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
  /** « Marge Patiente », « Marge Patiente et Note de Bas », « Marge Patiente et 3 autres ». */
  function names(uids) {
    const known = uids.map(u => ctx.who(u)).filter(Boolean);
    if (known.length < Math.min(2, uids.length)) ctx.need(uids);
    if (!known.length) return uids.length > 1 ? `${uids.length} membres` : 'un membre';
    if (uids.length === 1) return known[0];
    if (uids.length === 2 && known.length === 2) return `${known[0]} et ${known[1]}`;
    const n = uids.length - 1;
    return `${known[0]} et ${n > 1 ? `${n} autres` : 'un autre membre'}`;
  }
  const faces = (uids, max = 4) => `<span class="sl-faces" aria-hidden="true">${uids.slice(0, max).map(u => ctx.face(u, ctx.who(u) || '·', ' avatar-sm')).join('')}</span>`;
  const act = (name, id, text, cls, ic = '') => `<button type="button" class="${cls}" data-sl="${name}"${id ? ` data-v="${esc(id)}"` : ''}${busy ? ' disabled' : ''}>${ic ? icon(ic, 'ic-sm') : ''}${esc(text)}</button>`;

  /* ---------- La fenêtre « Écrire ensemble » ---------- */

  const length = () => len || roomFor(clock.habits().goal);
  function show(v) { view = v; if (v === 'plan' && !plan) plan = newPlan(); if (visible('hallModal')) { renderHall(true); $('hallModal').querySelector('.modal').scrollTop = 0; } else hall(v); }
  function hall(v = 'hall') {
    view = v;
    if (v === 'plan' && !plan) plan = newPlan();
    renderHall(true);
    ui.openModal('hallModal');
    setClock().catch(warn).then(() => { ask(true); renderHall(); });
    loadRdvs();
    loadPeople();
    pulse();
  }

  const lengths = (sel, name) => `<div class="df-chips" role="radiogroup" aria-label="Combien de temps">${ROOM_CHOICES.map(m =>
    `<button type="button" role="radio" aria-checked="${m === sel}" class="df-chip${m === sel ? ' on' : ''}" data-sl="${name}" data-v="${m}">${fmtDuration(m)}</button>`).join('')}</div>`;
  const breaks = m => (m < 60 ? 'D\'une traite, sans pause.' : m === 60 ? 'Avec cinq minutes de pause au milieu.' : 'Avec cinq minutes de pause toutes les vingt-cinq minutes.');

  /** Un salon ouvert : qui y est, ce qu'il reste, et entrer. */
  function roomRow(p) {
    const there = others(present(p));
    const k = phaseOf(p);
    return `<li class="sl-row">${faces(there.length ? there : around(p), 3)}
        <span class="sl-who"><b>${esc(there.length ? cap(names(there)) : 'Votre salon')}</b><span>${k.phase === 'wait' ? `commence dans ${mins(p.room.start - now())}` : `encore ${mins(p.room.end - now())}`}</span></span>
        ${inside(p) ? act('back', '', 'Revenir', 'btn btn-primary btn-sm') : act('enter', p.id, 'Rejoindre', 'btn btn-primary btn-sm')}</li>`;
  }
  function openHTML(more) {
    const off = !seen();
    const on = people || [];
    const line = off ? `<button type="button" class="link-btn" data-sl="seen" data-v="1">Voir qui est en ligne, et y apparaître</button>`
      : `${on.length ? `${faces(on.map(x => x.uid), 5)}<span><b>${on.length === 1 ? esc(on[0].name) : `${on.length} membres`}</b> en ligne</span>` : `<span>${people ? 'Personne d\'autre en ligne pour l\'instant.' : 'Lecture…'}</span>`}
        <button type="button" class="link-btn" data-sl="seen" data-v="">Ne plus me montrer</button>`;
    return `<section class="hl-open"><h3 class="hl-t">${more ? 'Ou en ouvrir un' : 'Ouvrir un salon'}</h3>
        ${lengths(length(), 'len')}
        <p class="form-hint">${breaks(length())}</p>
        ${act('launch', '', 'C\'est parti', `btn ${more ? 'btn-dark' : 'btn-primary'} btn-lg btn-block`, 'play')}
        <p class="form-hint">Les membres présents sont prévenus. Si personne ne vient et qu'aucun message n'y est posté, l'annonce s'efface ; votre temps d'écriture reste compté.</p>
        <p class="hl-on">${line}</p>
      </section>`;
  }
  /** Un rendez-vous : quand, avec qui, et s'y inscrire (ou entrer, si c'est l'heure). */
  function rdvRow(p) {
    const at = rdvNow(p.room, now());
    const sitting = rooms.find(x => x.id === sittingId(p.id, at.start) && !ended(x));
    const open = sitting || at.state === 'soon' || at.state === 'open';
    const own = p.uid === ctx.me();
    const there = others(present(p));
    const who = own ? (there.length ? `votre rendez-vous, avec ${names(there)}` : 'votre rendez-vous') : `avec ${names(there)}`;
    const go = open ? (sitting && inside(sitting) ? act('back', '', 'Revenir', 'btn btn-primary btn-sm') : act('enter', p.id, 'Rejoindre', 'btn btn-primary btn-sm'))
      : own ? act('cancel', p.id, 'Retirer', 'link-btn')
        : `<button type="button" class="btn btn-sm ${coming(p) ? 'btn-neutral is-on' : 'btn-neutral'}" data-sl="come" data-v="${p.id}" aria-pressed="${coming(p)}"${busy ? ' disabled' : ''}>${coming(p) ? `${icon('check', 'ic-sm')}J'y serai` : 'Je viens'}</button>`;
    return `<li class="sl-row"><span class="sl-who"><b>${esc(cap(sayRdv(p.room)))}</b><span>${fmtDuration(p.room.len)}, ${esc(who)}</span></span>${go}</li>`;
  }
  let all = false;
  function rdvHTML() {
    const list = (rdvs || []).map(p => ({ p, at: rdvNow(p.room, now()) })).filter(x => x.at.state !== 'past')
      .sort((a, b) => coming(b.p) - coming(a.p) || a.at.start - b.at.start).map(x => x.p);
    const shown = all ? list : list.slice(0, 5);
    return `<section class="hl-rdv"><h3 class="hl-t">Les rendez-vous</h3>
        ${list.length ? `<ul class="sl-list">${shown.map(rdvRow).join('')}</ul>` : `<p class="form-hint">${rdvs ? 'Ce soir, demain ou chaque semaine : on fixe une heure, et on s\'y retrouve. Il n\'y en a pas encore.' : 'Lecture…'}</p>`}
        ${list.length > shown.length ? '<p class="hl-more"><button type="button" class="link-btn" data-sl="all">Voir les autres</button></p>' : ''}
        <button type="button" class="btn btn-neutral btn-block hl-plan" data-sl="plan">${icon('calendar', 'ic-sm')}Proposer un rendez-vous</button>
      </section>`;
  }
  function hallHTML() {
    const list = live();
    return `<p class="modal-sub">Chacun chez soi, chacun son texte, sur le même chrono.</p>
      ${list.length ? `<section class="hl-now"><h3 class="hl-t">En ce moment</h3><ul class="sl-list">${list.map(roomRow).join('')}</ul></section>` : ''}
      ${clock.room() ? '' : openHTML(list.length > 0)}
      ${rdvHTML()}
      ${clock.canNotify() ? `<label class="check-row hl-tell"><input type="checkbox" data-sl-set="tell"${tells() ? ' checked' : ''} /> Me prévenir quand un salon s'ouvre, même si je suis dans un autre logiciel</label>` : ''}`;
  }
  function planHTML() {
    const { when } = plan;
    const days = `<div class="day-chips ag-days hl-days" role="group" aria-label="Quels jours">${WEEK.map(d => {
      const on = plan.days.includes(d);
      return `<button type="button" class="day-chip${on ? ' on' : ''}" data-sl="day" data-v="${d}" aria-pressed="${on}" aria-label="${WD_NAMES[d]}" title="${WD_NAMES[d]}">${WD_LETTERS[d]}</button>`;
    }).join('')}</div>`;
    const date = `<input type="date" class="form-control hl-date" id="hlDate" value="${plan.on}" min="${todayKey()}" max="${addDays(todayKey(), FAR)}" aria-label="Quel jour" required />`;
    return `<p class="modal-sub">Les membres s'y inscrivent, et le salon ouvre tout seul à l'heure dite, même sans vous.</p>
      <fieldset class="df-set"><legend>Quand</legend><div class="df-chips hl-when" role="radiogroup" aria-label="Quand">${WHEN.map(([v, label]) =>
        `<button type="button" role="radio" aria-checked="${v === when}" class="df-chip${v === when ? ' on' : ''}" data-sl="when" data-v="${v}">${label}</button>`).join('')}</div>
        ${when === 'weekly' ? days : when === 'date' ? date : ''}</fieldset>
      <fieldset class="df-set df-hour"><legend>À quelle heure</legend><input type="time" class="form-control" id="hlTime" value="${plan.time}" aria-label="À quelle heure" required /></fieldset>
      <fieldset class="df-set"><legend>Combien de temps</legend>${lengths(plan.len, 'planlen')}</fieldset>
      <p class="hl-say" id="hlSay" aria-live="polite">${esc(sayPlan())}</p>
      <div class="modal-actions">${act('hall', '', 'Retour', 'btn btn-neutral')}${act('propose', '', 'Proposer', 'btn btn-primary')}</div>`;
  }
  function notedHTML() {
    const e = eventOf(noted);
    const google = `<a class="btn btn-neutral" href="${esc(googleCalendarUrl(e))}" target="_blank" rel="noopener noreferrer">${icon('calendar', 'ic-sm')}Google Agenda</a>`;
    const file = act('file', '', 'iPhone, Mac ou Outlook', 'btn btn-neutral', 'calendar');
    return `<p class="hl-big">${esc(cap(sayRdv(noted.room)))}, pendant ${fmtDuration(noted.room.len)}.</p>
      <p class="modal-sub">Il est dans votre Agenda, et votre tableau de bord le rappelle une heure avant. Le salon ouvre dix minutes avant le début. Pour que votre téléphone vous prévienne, mettez-le aussi dans le sien.</p>
      <div class="hl-cal">${/iphone|ipad|macintosh/i.test(navigator.userAgent) ? file + google : google + file}</div>
      <p class="hl-more"><button type="button" class="link-btn" data-sl="invite" data-v="${noted.id}">Inviter quelqu'un</button></p>
      <div class="modal-actions">${act('close', '', 'Fermer', 'btn btn-primary')}</div>`;
  }
  /** Le rendez-vous que l'on prépare, en une phrase ; ou ce qui manque. */
  function sayPlan() {
    const { room, wrong } = planned();
    return wrong || `${cap(sayRdv(room))}, pendant ${fmtDuration(room.len)}.`;
  }
  function renderHall(force) {
    if (!force && !visible('hallModal')) return;
    if (view === 'plan' && !plan) view = 'hall';
    if (view === 'noted' && !noted) view = 'hall';
    $('hlTitle').textContent = { hall: 'Écrire ensemble', plan: 'Proposer un rendez-vous', noted: noted && noted.uid === ctx.me() ? 'Rendez-vous proposé' : 'C\'est noté' }[view];
    fillBlock($('hlBody'), typo({ hall: hallHTML, plan: planHTML, noted: notedHTML }[view]()), force);
  }

  /* ---------- Le salon : l'en-tête de la discussion ---------- */

  const inTalk = () => { const p = ctx.talk.id() ? listed(ctx.talk.id()) || ctx.talk.post() : null; return p && p.room && p.room.type === 'now' ? p : null; };
  function headHTML(p, k) {
    const r = inside(p);
    const there = others(present(p));
    const mine = over && over.id === p.id ? over : null;
    const done = k.phase === 'done';
    const big = (name, text, ic, id = '') => act(name, id, text, 'btn btn-primary', ic);
    const ghost = (name, text, ic, id = '') => act(name, id, text, 'btn df-ghost', ic);
    let title, sub, acts, more = '';
    if (done) {
      const with_ = company(p);
      const n = wroteIn(p);
      title = mine ? 'C\'est fini' : 'Salon terminé';
      sub = mine ? `${said(mine.secs)} d'écriture${with_.length ? `, avec ${names(with_)}` : ''}.${mine.won ? ' Défi du jour réussi.' : ''}` : n > 1 ? `${n} personnes y ont écrit.` : `${cap(names([p.uid]))} y a écrit.`;
      // Des pages qui ne se comptent pas toutes seules : on les note d'abord, on le raconte ensuite
      const log = mine && mine.pages === null ? clock.log(mine) : null;
      acts = !mine || !ctx.canWrite() ? big('again', 'Ouvrir un salon', 'users')
        : log ? big('log', log.label, 'pencil') + ghost('report', 'Dire ce que j\'ai fait', 'bubble')
          : big('report', 'Dire ce que j\'ai fait', 'bubble') + ghost('again', 'Encore un salon');
      if (log && ctx.canWrite()) more = '<button type="button" class="df-link" data-sl="again">Encore un salon</button>';
    } else if (r) {
      const t = clock.text();
      title = k.phase === 'wait' ? 'On commence bientôt' : k.phase === 'rest' ? 'On souffle' : 'On écrit';
      sub = there.length ? `Avec ${names(there)}.` : 'Vous y êtes. Les autres peuvent arriver jusqu\'à la fin.';
      acts = (t ? big('text', t.label, t.icon) : '') + ghost('invite', 'Inviter', 'share', p.id);
      more = `<button type="button" class="df-link" data-sl="leave">Quitter le salon</button>`;
    } else {
      title = k.phase === 'wait' ? 'Ça commence bientôt' : k.phase === 'rest' ? 'C\'est la pause' : 'On écrit';
      sub = `${there.length ? cap(names(there)) : 'Personne pour le moment'}${p.room.of ? `, ${atWhose(p.room.of)}` : ''}. Il reste ${mins(p.room.end - Math.max(now(), p.room.start))}.`;
      acts = big('enter', 'Rejoindre', 'play', p.id);
    }
    const unit = k.phase === 'wait' ? 'début dans' : k.phase === 'rest' ? 'reprise dans' : k.until < p.room.end ? 'pause dans' : 'fin dans';
    return `<div class="sl-dial df-dial">
        <svg class="df-ring" viewBox="0 0 120 120" aria-hidden="true"><circle class="df-tr" cx="60" cy="60" r="54"/><circle class="df-fi" id="slFill" cx="60" cy="60" r="54" pathLength="100"/></svg>
        <p class="df-num" role="timer" aria-live="off">${done ? `<b id="slNum">${icon('check', 'ic-lg')}</b>${mine ? '' : `<span>${fmtDuration(p.room.len)}</span>`}` : `<span>${unit}</span><b id="slNum"></b>`}</p>
      </div>
      <div class="sl-say"><p class="sl-title">${title}</p><p class="sl-sub">${esc(sub)}</p><div class="df-acts">${acts}</div>${more}</div>`;
  }
  /** Le chrono commun, chaque seconde ; le reste seulement quand quelque chose change. */
  function paintHead() {
    const box = $('tkRoom');
    const p = inTalk();
    box.classList.toggle('hidden', !p);
    $('talkModal').classList.toggle('is-salon', !!p);
    if (!p) { head = ''; return; }
    const k = phaseOf(p);
    const done = k.phase === 'done';
    const key = [p.id, k.phase, inside(p), present(p).join(), wroteIn(p), busy, over && `${over.id}/${over.pages}/${!!clock.log(over)}`, others(present(p)).map(ctx.who).join(), !inside(p) && !done && mins(p.room.end - now())].join('|');
    if (key !== head) {
      head = key;
      box.classList.toggle('is-off', k.phase === 'rest' || k.phase === 'wait');
      fillBlock(box, typo(headHTML(p, k)), true);
      const input = $('tkText');
      const [ask1, label] = done ? ['Qu\'avez-vous écrit ?', 'Un mot sur ce salon'] : k.phase === 'rest' ? ['Alors, ça avance ?', 'Un mot aux autres'] : ['Qu\'allez-vous écrire ?', 'Dire aux autres ce que vous allez écrire'];
      input.placeholder = typo(ask1);
      input.setAttribute('aria-label', label);
      ctx.talk.quiet();
    }
    const left = k.until ? (k.until - now()) / 1000 + 0.99 : 0;
    const num = $('slNum');
    if (!done && num.textContent !== fmtClock(left)) num.textContent = fmtClock(left);
    const part = done ? 1 : k.since ? 1 - left * 1000 / (k.until - k.since) : 0;
    const fill = $('slFill');
    if (!fill.dataset.v) { fill.style.transition = 'none'; fill.dataset.v = '1'; requestAnimationFrame(() => { fill.style.transition = ''; }); }
    fill.style.strokeDashoffset = String(100 - Math.max(0, Math.min(1, part)) * 100);
    fill.style.opacity = part > 0.002 ? '1' : '0';
  }
  const showing = () => { const p = inTalk(); return !!p && inside(p); };
  /** Le salon ou la fenêtre sont ouverts : on suit la seconde. Sinon, rien ne tourne. */
  function pulse() {
    clearTimeout(beat);
    if (cams) cams.tick(); else if (showing() && roomNow()) openEyes();
    const talk = !!inTalk();
    if (talk || head) paintHead();          // la fenêtre se ferme, ou montre une autre discussion : l'en-tête du salon s'en va
    if (!talk && !visible('hallModal')) return;
    if (visible('hallModal') && view === 'hall') renderHall();
    if (!document.hidden) beat = setTimeout(pulse, talk ? 1000 - (now() % 1000) + 5 : 15000);
  }

  /* ---------- Dans le fil ---------- */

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
        : own ? act('hall', '', 'Voir', 'btn btn-neutral btn-sm')
          : `<button type="button" class="btn btn-neutral btn-sm${coming(p) ? ' is-on' : ''}" data-sl="come" data-v="${p.id}" aria-pressed="${coming(p)}">${coming(p) ? `${icon('check', 'ic-sm')}J'y serai` : 'Je viens'}</button>`;
      return `<div class="sl-card"><p class="sl-line">${esc(cap(sayRdv(p.room)))}, pendant ${fmtDuration(p.room.len)}</p>
          <div class="sl-row">${faces(there, 3)}<span class="sl-who"><span>${there.length > 1 ? `${there.length} personnes y viennent` : own ? 'Vous y serez.' : 'On s\'y retrouve, chacun chez soi.'}</span></span>${go}</div></div>`;
    }
    const n = wroteIn(p);
    if (ended(p)) return `<div class="sl-card done"><p class="sl-line">${n > 1 ? `${n} personnes ont écrit ensemble` : 'Écrit'} pendant ${fmtDuration(p.room.len)}</p></div>`;
    const there = around(p);
    const k = phaseOf(p);
    const what = k.phase === 'wait' ? `Commence dans ${mins(p.room.start - now())}` : `Encore ${mins(p.room.end - now())}`;
    return `<div class="sl-card live"><p class="sl-line">${p.room.of ? esc(cap(atWhose(p.room.of))) : 'On écrit ensemble'}</p>
        <div class="sl-row">${faces(there, 3)}<span class="sl-who"><b>${what}</b><span>${there.length > 1 ? `${there.length} personnes` : there.length ? 'Une personne' : 'Personne pour le moment'}</span></span>
        ${inside(p) ? act('back', '', 'Revenir', 'btn btn-primary btn-sm') : act('enter', p.id, 'Rejoindre', 'btn btn-primary btn-sm')}</div></div>`;
  }
  /** Le premier mot d'une discussion encore vide. */
  const quietText = p => (p.room.type === 'rdv' ? 'Une question sur ce rendez-vous ? Posez-la ici.' : ended(p) ? 'Rien ne s\'est dit pendant ce salon : on écrivait.' : 'Dites ce que vous allez écrire, si vous voulez. Une ligne suffit.');

  /* ---------- Prévenir ---------- */

  const TELL = 'jdb_salon_notif';
  const tells = () => clock.canNotify() && Notification.permission === 'granted' && ctx.get(TELL) === '1';
  /** Un salon vient de s'ouvrir : un message, jamais pendant qu'on écrit, jamais deux coup sur coup. */
  function tell(p) {
    if (told.has(p.id)) return;
    const left = p.room.end - now();
    if (p.uid === ctx.me() || ctx.isMuted(p.uid) || !ctx.canWrite() || inside(p) || left < 10 * MIN || now() - p.room.start > 15 * MIN || !around(p).length) { told.add(p.id); return; }
    if (clock.busy() || Date.now() - toldAt < QUIET) return;      // on y reviendra au prochain passage, s'il est encore temps
    const text = p.room.of ? (p.room.of === ctx.who(ctx.me()) ? 'Votre rendez-vous d\'écriture commence.' : `Le rendez-vous d'écriture de ${p.room.of} commence.`) : `${p.name} ouvre un salon d'écriture, pour ${fmtDuration(p.room.len)}.`;
    if (document.hidden) { if (!tells()) return; clock.notify(text, 'salon', () => enter(p.id), true); } else if (!ctx.showing()) {
      ui.announce(text, '', { key: 'salon', duration: 12000, action: { label: 'Rejoindre', fn: () => enter(p.id) } });
    }
    told.add(p.id);
    toldAt = Date.now();
  }
  /** Mon rendez-vous approche : dix minutes avant, le salon est ouvert. */
  function remind() {
    const r = ctx.canWrite() && !clock.room() ? nextRdv() : null;
    if (!r || r.state === 'far' || told.has(`${r.id}/${r.start}`)) return;
    if (clock.busy() && !document.hidden) return;
    told.add(`${r.id}/${r.start}`);
    const wait = r.start - now();
    const text = `On écrit ensemble${wait > MIN ? ` dans ${mins(wait)}` : ''}, ${atWhose(r.name, isMine(r.id, r.r))}.`;
    if (document.hidden) clock.notify(text, 'salon', () => enter(r.id), tells());
    else ui.announce(text, '', { key: 'salon', duration: 15000, action: { label: 'Rejoindre', fn: () => enter(r.id) } });
  }
  /** Toutes les vingt secondes : l'heure des rendez-vous, et de temps en temps une question à la base. */
  function minute() {
    if (!ctx.me() || !ctx.isOpen()) return;
    if (document.hidden && !tells()) return;
    remind();
    if (rooms.some(p => !p.gone && ended(p))) { rooms.forEach(p => { p.gone = ended(p); }); changed(); } else { ctx.line(); repaint(); }
    if (!clock.busy()) ask();
  }

  /** Les cartes de salon du fil : redessinées sur place, sans rien relire. */
  function repaint() {
    document.querySelectorAll('#promoFeed .sl-card').forEach(el => {
      const p = ctx.find(el.closest('[data-post]').dataset.post);
      if (p && p.room && !el.contains(document.activeElement)) el.outerHTML = typo(cardHTML(p));
    });
  }

  /* Trois lignes possibles sur le tableau de bord : { name, text, go }, ou null. promo.js choisit celle qui presse le plus. */
  const ready = () => ctx.isOpen() && ctx.canWrite() && !clock.room();
  /** Mon rendez-vous, dans l'heure ou commencé. */
  function lineSoon() {
    const r = ready() ? nextRdv() : null;
    if (!r || r.start - now() >= SOON) return null;
    crew(r.id, r.r);
    const soon = r.state !== 'far';
    const who = withWhom(r.id, r.r);
    return { name: r.start > now() ? `On écrit ensemble dans ${mins(r.start - now())}` : 'On écrit ensemble', text: isMine(r.id, r.r) && who ? `avec ${who}` : atWhose(r.name, isMine(r.id, r.r)), go: () => (soon ? enter(r.id) : ctx.talk.open(r.id)) };
  }
  /** Un salon que quelqu'un d'autre a ouvert. */
  function lineOpen() {
    const p = ready() ? live().find(x => x.uid !== ctx.me() && others(present(x)).length) : null;
    return p ? { name: names(others(present(p))), text: `dans un salon d'écriture, encore ${mins(p.room.end - now())}`, go: () => ctx.talk.open(p.id) } : null;
  }
  /** Mon rendez-vous, plus tard aujourd'hui ; le soir, celui de demain. */
  function lineLater() {
    const r = ready() ? nextRdv() : null;
    const gap = r ? diffDays(todayKey(), dayKey(new Date(r.start))) : -1;
    if (gap < 0 || gap > (new Date().getHours() >= 18 ? 1 : 0)) return null;
    crew(r.id, r.r);
    const who = withWhom(r.id, r.r);
    return { name: cap(sayStart(r.start)), text: who ? `vous écrivez avec ${who}` : 'votre rendez-vous d\'écriture', go: () => ctx.talk.open(r.id) };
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
      if (coming(p) && (at.state === 'soon' || at.state === 'open')) enter(id); else { if (!(rdvs || []).some(x => x.id === id)) rdvs = [p, ...(rdvs || [])]; hall(); }
    } else if (ended(p)) { ui.toast('Ce salon est terminé. Le prochain peut être le vôtre.', ''); hall(); } else ctx.talk.open(id);
    return true;
  }

  /* ---------- Les gestes ---------- */

  const DO = {
    hall: () => show('hall'), close: () => ui.closeModal('hallModal'), plan: () => show('plan'), propose, launch,
    enter, back, leave: () => leave(), come, cancel, invite, file: saveEvent,
    all: () => { all = true; renderHall(true); },
    len: v => { len = Number(v); renderHall(true); focusOn('len', v); },
    planlen: v => { keepPlan(); plan.len = Number(v); renderHall(true); focusOn('planlen', v); },
    when: v => {
      keepPlan();
      plan.when = v;
      // Une heure que l'on n'a pas choisie suit le jour : tout à l'heure aujourd'hui, l'heure habituelle les autres jours
      if (!plan.own) plan.time = v === 'today' ? todayAt() : clock.habits().time;
      renderHall(true);
      focusOn('when', v);
    },
    day: v => {
      keepPlan();
      const d = Number(v);
      plan.days = plan.days.includes(d) ? plan.days.filter(x => x !== d) : [...plan.days, d].sort();
      renderHall(true);
      focusOn('day', v);
    },
    seen: v => setSeen(!!v),
    text: () => { const t = clock.text(); ui.closeModal('talkModal'); if (t) t.go(); },
    report: () => { ctx.talk.write(`Fini : ${said(over ? over.secs : 0)} d'écriture${over && over.pages > 0 ? `, ${sayPages(over.pages)}` : ''}. `); },
    // Noter ses pages, puis revenir au salon : on y raconte ce que l'on vient d'écrire
    log: () => {
      const log = over && clock.log(over);
      const id = sweep ? '' : ctx.talk.id();             // personne n'est venu : cette annonce s'efface, on n'y revient pas
      ui.closeModal('talkModal');
      if (log) log.go(pages => { if (over && pages > 0) over.pages = pages; if (id) ctx.talk.open(id, true); });
    },
    again: () => { ui.closeModal('talkModal'); hall(); },
  };
  const sayPages = n => `${String(Math.round(n * 10) / 10).replace('.', ',')} ${n >= 2 ? 'pages' : 'page'}`;
  /** Ce qui est écrit dans les champs, avant de redessiner la fenêtre. */
  function keepPlan() {
    const t = $('hlTime'), d = $('hlDate');
    if (t && t.value !== plan.time) { plan.time = t.value; plan.own = true; }
    if (d) plan.on = d.value;
  }
  const focusOn = (name, v) => { const b = $('hlBody').querySelector(`[data-sl="${name}"][data-v="${v}"]`); if (b) b.focus({ preventScroll: true }); };
  function onClick(e) {
    const b = e.target.closest('[data-sl]');
    if (b && !b.disabled && DO[b.dataset.sl]) DO[b.dataset.sl](b.dataset.v);
  }
  $('hallModal').addEventListener('click', onClick);
  $('hallModal').addEventListener('modal-close', () => { clearTimeout(beat); plan = null; noted = null; all = false; pulse(); });
  $('hallModal').addEventListener('input', e => {
    if (!plan || !['hlTime', 'hlDate'].includes(e.target.id)) return;
    keepPlan();
    $('hlSay').textContent = typo(sayPlan());
  });
  $('hallModal').addEventListener('change', async e => {
    if (e.target.dataset.slSet !== 'tell') return;
    const on = e.target.checked && await clock.askNotify();
    e.target.checked = on;
    ctx.set(TELL, on ? '1' : '');
  });
  $('tkRoom').addEventListener('click', onClick);
  $('tkPost').addEventListener('click', onClick);
  $('promoFeed').addEventListener('click', onClick);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ctx.me()) { pulse(); minute(); } });

  return {
    act: (name, v) => (DO[name] ? DO[name](v) : undefined),
    watch, ask, live, listed, meets, cardHTML,
    /** Ce qui peut s'afficher sur le tableau de bord, du plus pressé au moins pressé (promo.js y mêle les réponses reçues). */
    lines: { soon: lineSoon, open: lineOpen, later: lineLater },
    /** Un de mes rendez-vous, depuis le calendrier : j'y entre si c'est l'heure, sinon je vois qui y vient. */
    openRdv(id) { const r = social.state().rdv[id]; const at = r ? rdvNow(r, now()).state : ''; if (at === 'soon' || at === 'open') enter(id); else ctx.talk.open(id); },
    crew(id) { const r = social.state().rdv[id]; if (r) crew(id, r); },
    labelOf, quietText, finished, back, leave, invited, openInvite, pending: () => !!pending(),
    /** La discussion d'un salon s'ouvre, change, se referme. */
    talkOpened() { if (!cams) loading = null; pulse(); }, talkClosed, talkChanged(p) { const k = listed(p.id); if (k && k !== p) Object.assign(k, p); paintHead(); },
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
      await loadRdvs(true);
      for (const id of Object.keys(social.state().rdv)) {
        const p = await get(id).catch(() => null);
        if (p && p.uid === target) { await social.react(id, '').catch(warn); await social.keepRdv(id, null).catch(warn); }
      }
      changed();
    },
    /** Un nom que l'on cherchait est arrivé. */
    named: () => { head = ''; if (cams) cams.named(); changed(); },
    /** Le fil n'a pas à montrer deux fois un salon en cours, ni un salon où il ne s'est rien passé. */
    hides: p => !!p.room && (live().some(x => x.id === p.id) || forgotten(p, now()) || (p.room.type === 'now' && !ended(p) && !inside(p) && !around(p).length && !p.replies)),
    showing,
    start() {
      clearInterval(slow); slow = setInterval(minute, 20000); ask(true); remind();
      if (ctx.get('jdb_cam')) openEyes().then(c => c && c.tidy());       // la page s'était fermée caméra allumée
    },
    reset() {
      if (cams) cams.reset();
      watch(false);
      clearTimeout(beat);
      clearInterval(slow);
      rooms = []; roomsAt = 0; rdvs = null; rdvsAt = 0; crews.clear(); len = 0; view = 'hall'; plan = null; noted = null; over = null; sweep = ''; busy = false;
      people = null; peopleAt = 0; clockAt = 0; head = ''; toldAt = 0; told.clear();
      ui.closeModal('hallModal');
    },
  };
}
