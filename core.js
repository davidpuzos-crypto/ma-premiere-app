/* ============================================================
   CORE — logique pure (sans DOM ni Firebase)
   Dates locales, historique d'écriture, rythme, échéance,
   rétroplanning, normalisation des titres.
   Tout ce qui est ici est testable indépendamment de l'interface.
============================================================ */

/* ------------------------------------------------------------
   DATES — clés "AAAA-MM-JJ" en heure LOCALE
   (toISOString() donne la date UTC : à 00h30 à Paris, on
   serait encore « hier ». On évite donc toute conversion UTC.)
------------------------------------------------------------ */
export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function todayKey() { return dayKey(new Date()); }

export function isDayKey(k) {
  if (typeof k !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(k)) return false;
  const d = parseDay(k);
  return !isNaN(d) && dayKey(d) === k;
}

export function parseDay(k) {
  const [y, m, d] = String(k).split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(k, n) {
  const d = parseDay(k);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

/** Nombre de jours entre a et b (b − a). Robuste aux changements d'heure. */
export function diffDays(a, b) {
  return Math.round((parseDay(b) - parseDay(a)) / 86400000);
}

/** Jour de la semaine (0 = dimanche … 6 = samedi), comme Date.getDay(). */
export function weekday(k) { return parseDay(k).getDay(); }

/** Lundi de la semaine contenant k (semaine à la française). */
export function mondayOf(k) { return addDays(k, -((weekday(k) + 6) % 7)); }

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
function daySet(arr) {
  const s = new Set((Array.isArray(arr) ? arr : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6));
  return s.size ? s : new Set(ALL_DAYS);
}

/* ------------------------------------------------------------
   PÉRIODES HORS RÉDACTION — terrain, colloque, formation, congés…
   state.pauses = [{ from, to, kind }] (dates incluses).
   Pendant ces périodes on n'attend pas de pages : elles ne comptent
   ni dans les jours d'écriture restants (le rythme à tenir se
   recalcule), ni contre la série.
------------------------------------------------------------ */
export const PAUSE_KINDS = {
  terrain: 'Terrain', colloque: 'Colloque', formation: 'Formation', cours: 'Enseignement',
  examens: 'Examens, partiels', travail: 'Travail, emploi',
  conges: 'Congés', sante: 'Santé', autre: 'Autre',
};

/** Périodes valides, triées et fusionnées quand elles se chevauchent : [[from, to]]. */
export function pauseRanges(pauses) {
  const list = (Array.isArray(pauses) ? pauses : [])
    .filter(p => p && isDayKey(p.from) && isDayKey(p.to) && p.to >= p.from)
    .map(p => [p.from, p.to])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const out = [];
  for (const r of list) {
    const last = out[out.length - 1];
    if (last && r[0] <= addDays(last[1], 1)) { if (r[1] > last[1]) last[1] = r[1]; }
    else out.push([r[0], r[1]]);
  }
  return out;
}

/** La période hors rédaction qui couvre ce jour, ou null. */
export function pauseOn(pauses, k) {
  for (const p of Array.isArray(pauses) ? pauses : []) {
    if (p && isDayKey(p.from) && isDayKey(p.to) && p.from <= k && k <= p.to) return p;
  }
  return null;
}

function plainWritingDays(from, to, wd) {
  if (to < from) return 0;
  const n = diffDays(from, to) + 1;
  const fullWeeks = Math.floor(n / 7);
  let count = fullWeeks * wd.size;
  let k = addDays(from, fullWeeks * 7);
  for (let i = 0; i < n % 7; i++) {
    if (wd.has(weekday(k))) count++;
    k = addDays(k, 1);
  }
  return count;
}

/** Nombre de jours d'écriture entre from et to inclus, hors périodes sans rédaction. plus : les jours cochés en plus de la semaine type (plusDays). */
export function countWritingDays(from, to, writingDays, pauses, plus = []) {
  if (to < from) return 0;
  const wd = daySet(writingDays);
  let count = plainWritingDays(from, to, wd);
  for (const [a, b] of pauseRanges(pauses)) {
    const lo = a > from ? a : from;
    const hi = b < to ? b : to;
    if (hi >= lo) count -= plainWritingDays(lo, hi, wd);
  }
  return Math.max(0, count) + plus.filter(k => from <= k && k <= to).length;
}

/** Date du n-ième jour d'écriture à partir de from (inclus), n ≥ 1, hors périodes sans rédaction. */
export function nthWritingDay(from, n, writingDays, pauses, plus = []) {
  const wd = daySet(writingDays);
  const more = new Set(plus);
  const ranges = pauseRanges(pauses);
  const paused = k => ranges.some(r => r[0] <= k && k <= r[1]);
  let k = from;
  let c = 0;
  for (let i = 0; i < 6000; i++) {
    if ((wd.has(weekday(k)) && !paused(k)) || more.has(k)) {
      c++;
      if (c >= n) return k;
    }
    k = addDays(k, 1);
  }
  return k;
}

/** Jours calendaires hors rédaction entre from et to inclus. */
export function pausedDays(from, to, pauses) {
  let n = 0;
  for (const [a, b] of pauseRanges(pauses)) {
    const lo = a > from ? a : from;
    const hi = b < to ? b : to;
    if (hi >= lo) n += diffDays(lo, hi) + 1;
  }
  return n;
}

/* ------------------------------------------------------------
   SÉANCES — ce qui est prévu un jour donné
   La semaine type : state.writingDays, state.sessionTime, state.sessionMinutes, et l'horaire propre
   à un jour (state.slots = [[jour, 'HH:MM', minutes]]).
   Une séance posée à une date précise (state.sessions = [{ d, t, m }]) passe devant : un autre horaire
   ce jour-là, ou une séance en plus un jour où l'on n'écrit pas d'habitude.
   Un jour dont on a retiré la séance est une période sans rédaction d'un seul jour (state.pauses) : on
   n'attend rien de lui, ni pour le rythme à tenir ni pour la série.
   Tant que personne n'a demandé de séances (state.sessionsOn), la semaine type n'en prévoit aucune : ses jours
   servent au rythme à tenir, et rien ne s'annonce à une heure que l'on n'a pas choisie.
------------------------------------------------------------ */
const isHour = t => typeof t === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

/** Horaire habituel d'un jour de la semaine : [heure, minutes]. */
export function slotOf(state, wd) {
  const own = (Array.isArray(state.slots) ? state.slots : []).find(x => x[0] === wd);
  return own ? [own[1], own[2]] : [state.sessionTime, state.sessionMinutes];
}

/** La séance posée exprès ce jour-là, ou null. */
export function datedSession(state, k) {
  return (Array.isArray(state.sessions) ? state.sessions : []).find(x => x && x.d === k && isHour(x.t)) || null;
}

/** La séance prévue ce jour-là : { time, minutes, own }, ou null. own : posée à cette date, hors de la semaine type. */
export function sessionOn(state, k) {
  const own = datedSession(state, k);
  if (own) return { time: own.t, minutes: own.m, own: true };
  if (state.sessionsOn === false || !daySet(state.writingDays).has(weekday(k)) || pauseOn(state.pauses, k)) return null;
  const [time, minutes] = slotOf(state, weekday(k));
  return { time, minutes, own: false };
}

/* ------------------------------------------------------------
   LES JOURS OÙ L'ON ÉCRIT, un par un
   La semaine type (state.writingDays), moins les pauses, plus les jours cochés exprès : state.extraDays
   = ['AAAA-MM-JJ'], sans heure, et les séances posées à une date. Un jour coché compte pour le rythme à
   tenir ; il ne compte jamais contre la série, puisqu'on n'écrit pas ce jour-là d'habitude.
------------------------------------------------------------ */
const usualDay = (state, k) => daySet(state.writingDays).has(weekday(k)) && !pauseOn(state.pauses, k);
const chosenDays = state => [...(Array.isArray(state.extraDays) ? state.extraDays : []), ...(Array.isArray(state.sessions) ? state.sessions : []).map(x => x && x.d)].filter(isDayKey);

/** Les jours d'écriture en plus de la semaine type, dans l'ordre. */
export function plusDays(state) {
  return [...new Set(chosenDays(state))].filter(k => !usualDay(state, k)).sort();
}
/** Écrit-on ce jour-là ? */
export function worksOn(state, k) {
  return usualDay(state, k) || chosenDays(state).includes(k);
}

/** Coche ou décoche un jour d'écriture. s, modifié sur place : { writingDays, pauses, extraDays, sessions }. */
export function toggleDay(s, k) {
  if (worksOn(s, k)) {
    s.extraDays = (s.extraDays || []).filter(x => x !== k);
    s.sessions = (s.sessions || []).filter(x => x.d !== k);
    if (usualDay(s, k)) s.pauses = [...(s.pauses || []), { from: k, to: k, kind: 'autre' }].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
    return false;
  }
  s.pauses = (s.pauses || []).filter(p => !(p.from === k && p.to === k && p.kind === 'autre'));      // une vraie pause (congés, terrain…) reste : on y écrit ce jour-là
  if (!usualDay(s, k)) s.extraDays = [...new Set([...(s.extraDays || []), k])].sort();
  return true;
}

/** Jours cochés, remis d'aplomb : uniques, dans l'ordre, sans ceux d'il y a plus de deux mois. */
export function cleanDays(list, today = todayKey()) {
  const old = addDays(today, -60);
  return [...new Set((Array.isArray(list) ? list : []).filter(k => isDayKey(k) && k >= old))].sort().slice(-400);
}

/** L'heure à proposer pour ses séances : celle déjà choisie, sinon celle où l'on commence d'habitude, sinon maintenant, puisqu'on est là. */
export function likelyHour(state, now = new Date()) {
  if (state.sessionsOn !== false) { const d = [1, 2, 3, 4, 5, 6, 0].find(x => daySet(state.writingDays).has(x)); return slotOf(state, d === undefined ? 1 : d)[0]; }
  const starts = Object.keys(state.time || {}).sort().slice(-14).map(k => (state.time[k] || [])[0] / 60).filter(Number.isFinite).sort((a, b) => a - b);
  const at = starts.length > 2 ? Math.round(starts[Math.floor(starts.length / 2)] / 30) : Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30);
  const half = clamp(at, 14, 44);                                  // entre 7 h et 22 h
  return `${String(Math.floor(half / 2)).padStart(2, '0')}:${half % 2 ? '30' : '00'}`;
}

/** Prochaine séance (celle d'aujourd'hui tant qu'elle n'est ni passée ni déjà faite) : { day, time, minutes }, ou null. */
export function nextSession(state, now = new Date(), done = false) {
  const today = dayKey(now);
  const mins = now.getHours() * 60 + now.getMinutes();
  for (let i = 0; i < 90; i++) {
    const k = addDays(today, i);
    const s = sessionOn(state, k);
    if (!s) continue;
    const [h, mi] = s.time.split(':').map(Number);
    if (i === 0 && (done || mins > h * 60 + mi + s.minutes)) continue;   // la séance du jour est passée, ou réussie
    return { day: k, time: s.time, minutes: s.minutes };
  }
  return null;
}

/** La plus courte et la plus longue séance que l'on peut se donner, en minutes. */
export const SESSION_MIN = 10;
export const SESSION_MAX = 480;

/** Séances posées à une date, remises d'aplomb : une par jour, dans l'ordre, sans les très anciennes. */
export function cleanSessions(list, today = todayKey()) {
  const seen = new Map();
  const old = addDays(today, -60);
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== 'object' || !isDayKey(x.d) || !isHour(x.t) || x.d < old) continue;
    const m = Math.round(Number(x.m));
    seen.set(x.d, { d: x.d, t: x.t, m: Number.isFinite(m) ? Math.min(SESSION_MAX, Math.max(SESSION_MIN, m)) : 90 });
  }
  return [...seen.values()].sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-400);
}

/** Mes dates (rendez-vous, rendu, colloque…), remises d'aplomb et dans l'ordre : [{ d, t, n }], t vide pour la journée entière. */
export function cleanDates(list) {
  const out = [];
  for (const x of Array.isArray(list) ? list : []) {
    if (!x || typeof x !== 'object' || !isDayKey(x.d) || typeof x.n !== 'string') continue;
    const n = x.n.replace(/\s+/g, ' ').trim().slice(0, 120);
    if (n) out.push({ d: x.d, t: isHour(x.t) ? x.t : '', n });
  }
  return out.sort((a, b) => (a.d !== b.d ? (a.d < b.d ? -1 : 1) : a.t < b.t ? -1 : a.t > b.t ? 1 : 0)).slice(-300);
}

/**
 * Ce qui est déjà dans l'agenda de la personne (Google Agenda, iPhone, Outlook…). Le site ne peut pas y regarder :
 * il retient ce qu'elle lui a dit.
 *   d : le jour où ses séances y ont été mises, v : 'google' ou 'fichier'
 *   s : les empreintes de ces séances ; si elles changent ensuite, elles sont de nouveau à envoyer
 *   k : celles des autres événements (rendez-vous, échéance…) et des pauses que le fichier connaissait
 *   w : ce qui est ouvert et attend sa réponse, { d, v, k, n } (n : son nom), ou null
 */
export function cleanSent(raw) {
  const obj = o => (o && typeof o === 'object' && !Array.isArray(o) ? o : {});
  const marks = (l, max) => (Array.isArray(l) ? l : []).filter(x => typeof x === 'string' && /^-?[a-z0-9]{1,8}$/.test(x)).slice(-max);
  const via = v => (v === 'google' || v === 'fichier' ? v : '');
  const o = obj(raw);
  const w = obj(o.w);
  const wk = marks(w.k, 600);
  return {
    d: isDayKey(o.d) ? o.d : '',
    v: via(o.v),
    s: marks(o.s, 220),
    k: marks(o.k, 400),
    w: isDayKey(w.d) && via(w.v) && wk.length ? { d: w.d, v: w.v, k: wk, n: typeof w.n === 'string' ? w.n.slice(0, 200) : '' } : null,
  };
}

/* ------------------------------------------------------------
   HISTORIQUE D'ÉCRITURE
   state.activity = { 'AAAA-MM-JJ': pages nettes écrites ce jour }
   Alimenté à chaque modification des pages rédigées (saisie,
   « J'ai écrit », synchro Word). Les suppressions de chapitres
   ne comptent pas comme des pages « dés-écrites ».
   state.journal  = { 'AAAA-MM-JJ': [ { p, s, n, m } ] }  notes
   state.trackedSince = jour où le suivi a commencé.

   Depuis la 5.2, une synchro sait aussi ce qu'on a fait du texte
   (voir prints.js) :
   state.rework = { jour: pages retravaillées ce jour }
   state.cuts   = { jour: pages coupées ce jour }
   activity reste la variation nette : écrit = activity + cuts.
   Le pronostic suit la variation nette ; la journée, la semaine,
   la série et la promo suivent le travail fourni.
------------------------------------------------------------ */
export function pagesOn(activity, k) {
  const v = Number(activity && activity[k]);
  return Number.isFinite(v) ? v : 0;
}

export function sumRange(activity, from, to) {
  let s = 0;
  for (const [k, v] of Object.entries(activity || {})) {
    if (k >= from && k <= to) s += Number(v) || 0;
  }
  return s;
}

/** Pages écrites ce jour-là : ce qu'on a coupé le même jour ne les efface pas. */
export function writtenOn(state, k) {
  return Math.round((pagesOn(state.activity, k) + Math.max(0, pagesOn(state.cuts, k))) * 100) / 100;
}
/** Pages retravaillées ce jour-là (réécrites sans que le texte s'allonge). */
export function reworkedOn(state, k) { return Math.max(0, pagesOn(state.rework, k)); }
/** Pages coupées ce jour-là. */
export function cutOn(state, k) { return Math.max(0, pagesOn(state.cuts, k)); }
/** Pages travaillées ce jour-là : écrites ou retravaillées. */
export function workedOn(state, k) {
  return Math.round((Math.max(0, writtenOn(state, k)) + reworkedOn(state, k)) * 100) / 100;
}
/**
 * Pages écrites sur une période. Une coupe ne retire rien à ce qui a été écrit ; une correction saisie à la
 * main (« j'avais noté une page de trop »), si : d'où la somme sur la période, plancher à zéro.
 */
export function writtenRange(state, from, to) {
  let cuts = 0;
  for (const [k, v] of Object.entries(state.cuts || {})) if (k >= from && k <= to) cuts += Math.max(0, Number(v) || 0);
  return Math.max(0, Math.round((sumRange(state.activity, from, to) + cuts) * 100) / 100);
}
/**
 * Pages écrites d'un jour à l'autre, telles qu'on les lit : la somme des cases affichées, chacune au dixième. (writtenRange, elle,
 * déduit les corrections qu'une version d'avant avait prises à un autre jour : juste pour un rythme, déroutant sous sept cases.)
 */
export function writtenDays(state, from, to) {
  let n = 0;
  for (let k = from; k <= to; k = addDays(k, 1)) n += Math.round(Math.max(0, writtenOn(state, k)) * 10);
  return n / 10;
}
/** … depuis le lundi. */
export const writtenWeek = (state, today) => writtenDays(state, mondayOf(today), today);
/** Pages retravaillées sur une période. */
export function reworkedRange(state, from, to) {
  let n = 0;
  for (const [k, v] of Object.entries(state.rework || {})) if (k >= from && k <= to) n += Math.max(0, Number(v) || 0);
  return Math.round(n * 100) / 100;
}

export function hasNotes(journal, k) {
  return Array.isArray(journal && journal[k]) && journal[k].some(e => e && (e.p > 0 || !!e.n || !!entryKind(e)));
}

/* Le journal ne note pas que des pages : une journée de terrain, de lecture ou de colloque est une
   journée de thèse. Chaque entrée peut porter un genre (k). Le « joker » est à part : c'est une journée
   qu'on s'accorde, elle ne prolonge pas la série mais ne la casse pas. */
export const ENTRY_KINDS = {
  terrain: 'Terrain', lecture: 'Lectures', analyse: 'Analyse, données', colloque: 'Colloque, séminaire',
  formation: 'Formation', publi: 'Article, publication', cours: 'Enseignement', direction: 'Point avec ma direction',
  // Depuis la 6.0, pour les mémoires, les rapports et les livres (work.js dit lesquelles proposer à qui)
  stage: 'Stage, entreprise', recherche: 'Recherches, documentation', plan: 'Plan, structure',
  relecture: 'Relecture, corrections', examens: 'Cours, examens', atelier: 'Atelier d\'écriture', edition: 'Envois, édition',
  admin: 'Administratif', joker: 'Joker',
};
export const JOKERS_PER_WEEK = 1;

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
export const isPauseKind = k => own(PAUSE_KINDS, k);

/* Le genre voyage deux fois : dans « k », et dans « s » précédé d'un tilde. Les versions d'avant la 4.1
   gardent « s » tel quel mais effacent « k » quand elles réenregistrent le journal : grâce à ce double,
   un appareil resté ouvert en ancienne version ne fait perdre ni la journée de terrain ni le joker. */
export const kindTag = k => '~' + k;

/** Genre d'une entrée du journal ('' pour une entrée ordinaire), lu dans « k » ou, à défaut, dans « s ». */
export function entryKind(e) {
  if (!e) return '';
  if (own(ENTRY_KINDS, e.k)) return e.k;
  const t = typeof e.s === 'string' && e.s[0] === '~' ? e.s.slice(1) : '';
  return own(ENTRY_KINDS, t) ? t : '';
}

export function hasJoker(journal, k) {
  return Array.isArray(journal && journal[k]) && journal[k].some(e => entryKind(e) === 'joker');
}

/** Ce qui a été fait ce jour-là dans les autres projets du compte (state.elsewhere, calculé par projets.js), ou null. */
export const elsewhereOn = (state, k) => (state.elsewhere && state.elsewhere.days[k]) || null;
/** Un joker vaut pour la personne, quel que soit le projet où elle l'a posé. */
export function jokerOn(state, k) { const e = elsewhereOn(state, k); return hasJoker(state.journal, k) || !!(e && e.j); }

/** Jokers posés dans la semaine (du lundi au dimanche) qui contient k. */
export function jokersInWeek(state, k) {
  const monday = mondayOf(k);
  let n = 0;
  for (let i = 0; i < 7; i++) if (jokerOn(state, addDays(monday, i))) n++;
  return n;
}

/** Cinq minutes d'écriture suffisent à faire vivre la journée : la série récompense l'habitude, pas la performance. */
export const ACTIVE_SECONDS = 300;     // à partir de cinq minutes, une journée compte même sans page de plus
export function writingSeconds(state, k) {
  const list = (state.time && state.time[k]) || [];
  let n = 0;
  for (let i = 0; i + 1 < list.length; i += 2) n += Math.max(0, list[i + 1] - list[i]);
  return n;
}

/** Jour travaillé : des pages écrites, retravaillées ou coupées, du temps d'écriture, ou une entrée de journal autre qu'un joker. */
export function isActiveDay(state, k) {
  if (writtenOn(state, k) > 0 || reworkedOn(state, k) > 0 || cutOn(state, k) > 0 || writingSeconds(state, k) >= ACTIVE_SECONDS) return true;
  const other = elsewhereOn(state, k);
  if (other && other.on) return true;
  const arr = state.journal && state.journal[k];
  // Une saisie corrigée jusqu'à zéro, sans un mot, ne dit plus rien de la journée
  return Array.isArray(arr) && arr.some(e => e && entryKind(e) !== 'joker' && (e.p > 0 || !!e.n || !!entryKind(e)));
}

/* ------------------------------------------------------------
   LES PAGES NOTÉES À LA MAIN : chacune a son jour et sa partie
   « +1 page », le plan et « J'ai écrit » laissent au journal, sans rien
   demander, la partie touchée : { p: pages, s: id de la partie }.
   C'est ce qui permet de corriger un jour sans deviner, et de retirer
   une page du plan sans la prendre à une journée qui n'y est pour rien.
   Ce qui vient d'un document ou de l'éditeur n'a pas d'entrée ici. c : les
   pages de cette saisie qu'une lecture du document a déjà trouvées (markFound).
------------------------------------------------------------ */
const hundredth = v => Math.round((Number(v) || 0) * 100) / 100;
const isNoted = e => !!e && e.p > 0 && !entryKind(e);
/** Une saisie réduite : le document n'en a pas trouvé plus qu'il n'en reste. */
const seenAtMost = e => {
  if (!(e.c > e.p)) return e;
  const less = { ...e, c: e.p };
  if (!(e.p > 0)) delete less.c;
  return less;
};

/** La partie du plan qui répond aujourd'hui des pages notées sur celle-ci : elle-même, ou celle qui les a reprises depuis (plan.js, took). */
export function partNow(state, id) {
  const all = (state.chapters || []).flatMap(c => [c, ...(c.subsections || [])]);
  return all.some(p => p.id === id) ? id : (all.find(p => p.ex && p.ex.includes(id)) || { id }).id;
}

/* Dans un écrit de groupe, le détail de chaque jour est commun : state.group.days = { jour: { partie: pages } }, « _ » quand on ne sait pas
   laquelle (groupes.js). Le journal de chacun n'y garde que ses notes. */
/** Des pages de plus ou de moins sur une partie, ce jour-là, que le calendrier (activity) vient de compter. */
export function noteOn(state, id, pages, k) {
  const { days } = state.group;
  if (!days[k]) days[k] = {};
  days[k][id] = hundredth((days[k][id] || 0) + pages);
}

/** Ce qui a été noté à la main ce jour-là, partie par partie, la dernière touchée d'abord : [{ s, p }]. Dans un groupe : tout ce qu'on sait, la plus servie d'abord. */
export function partsOn(state, k) {
  const out = new Map();
  if (state.group) {
    for (const [id, p] of Object.entries(state.group.days[k] || {})) if (id !== '_') { const s = partNow(state, id); out.set(s, hundredth((out.get(s) || 0) + p)); }
    return [...out].filter(([, p]) => p > 0).map(([s, p]) => ({ s, p })).sort((a, b) => b.p - a.p);
  }
  for (const e of [...((state.journal && state.journal[k]) || [])].reverse()) {
    if (!isNoted(e) || !e.s) continue;
    const s = partNow(state, e.s);
    out.set(s, hundredth((out.get(s) || 0) + e.p));
  }
  return [...out].map(([s, p]) => ({ s, p }));
}

/**
 * Les pages de ces derniers jours ont-elles été notées à la main, plutôt qu'écrites dans l'éditeur, ou lues dans un document que
 * l'on redonne au Journal (given) ? On regarde les trois derniers jours où il y en a, sans aujourd'hui. Un jour venu de l'éditeur a
 * son temps d'écriture ; ses pages, comme celles d'un document, n'ont pas de partie (partsOn). Un groupe note à la main tant qu'il n'a
 * pas dit où il écrit.
 */
export function notesByHand(state, today, given = false) {
  if (state.group) return !Object.keys(state.docFiles || {}).length && !(state.writer && state.writer.on);
  const days = Object.keys(state.activity || {}).filter(k => k < today && writtenOn(state, k) > 0).sort().slice(-3);
  const timed = k => given || ((state.time && state.time[k]) || []).length > 0;
  const hand = days.filter(k => !timed(k) || partsOn(state, k).reduce((n, x) => n + x.p, 0) * 2 >= writtenOn(state, k));
  return hand.length * 2 > days.length;
}

/** Des pages écrites (ou retirées) ce jour-là dans une partie dont le texte est dans l'éditeur. Zéro plutôt qu'effacer : l'enregistrement se fait en fusion. */
export function wrotePart(state, k, id, d) {
  if (!d || !id || state.group) return;             // dans un groupe, c'est noteOn qui le dit
  const at = state.wrote[k] || (state.wrote[k] = {});
  at[id] = Math.max(0, hundredth((at[id] || 0) + d));
}

/**
 * Les mêmes pages comptées deux fois dans une partie (notées à la main, puis recopiées dans son texte) : les jours en rendent autant, du
 * plus récent au plus ancien, chacun dans la limite de ce qu'il a pour elle. Le premier jour où elles ont été écrites garde les siennes.
 */
export function giveBack(state, id, pages, from) {
  let left = hundredth(pages);
  for (const k of Object.keys(state.activity).filter(k => k <= from).sort().reverse()) {
    if (left <= 0.004) break;
    const has = ((partsOn(state, k).find(x => x.s === id) || {}).p || 0) + (((state.wrote[k] || {})[id]) || 0);
    const take = hundredth(Math.min(left, has, Math.max(0, writtenOn(state, k))));
    if (!(take > 0)) continue;
    state.activity[k] = hundredth((Number(state.activity[k]) || 0) - take);
    wrotePart(state, k, id, Math.min(0, -take - notePart(state, k, id, -take)));
    left = hundredth(left - take);
  }
}

/**
 * Où sont allées les pages d'un jour : [{ s, n, p }], la partie la plus servie d'abord, au dixième. s : une partie notée à la main ou
 * écrite dans l'éditeur ; n : le nom de celle qu'un document a fait grandir (l'historique des synchros le dit) ; ni l'un ni l'autre :
 * on ne sait pas. Leur somme est le total du jour, tel qu'il s'affiche. Quand les comptes ne tombent pas juste (un jour corrigé
 * depuis, un document qui a gagné ici et perdu là), les parties viennent sans nombre (p: 0).
 */
export function whereOn(state, k) {
  const total = Math.round(Math.max(0, writtenOn(state, k)) * 10);          // en dixièmes de page
  if (!total) return [];
  const by = new Map(partsOn(state, k).map(x => [x.s, x.p]));
  if (!state.group) for (const [s, p] of Object.entries((state.wrote && state.wrote[k]) || {})) by.set(partNow(state, s), (by.get(partNow(state, s)) || 0) + p);
  const out = [...by].filter(([, p]) => p > 0).map(([s, p]) => ({ s, n: '', p }));
  const rest = () => total / 10 - out.reduce((n, x) => n + x.p, 0);
  if (rest() >= 0.15) {
    const read = new Map();
    if (!state.group) for (const e of state.syncLog || []) if (e.d === k && e.a > 0) for (const c of e.c || []) if (c.d > 0) read.set(c.n, (read.get(c.n) || 0) + c.d);
    if (read.size > 1) for (const [n, p] of read) out.push({ s: '', n, p });
    else out.push({ s: '', n: [...read.keys()].join(''), p: rest() });
  }
  const known = x => (x.s || x.n ? 1 : 0);
  out.sort((x, y) => known(y) - known(x) || y.p - x.p);
  if (Math.abs(rest()) > 0.3) return out.filter(known).map(x => ({ ...x, p: 0 }));
  const cut = out.map(x => Math.round(x.p * 10));
  cut[0] += total - cut.reduce((n, x) => n + x, 0);
  return out.map((x, i) => ({ ...x, p: cut[i] / 10 })).filter(x => x.p > 0);
}

/** Pages de ce jour dont la partie n'est pas connue : notées avant la 6.5, ou venues d'un texte. */
export function looseOn(state, k) {
  return Math.max(0, hundredth(writtenOn(state, k) - partsOn(state, k).reduce((n, x) => n + x.p, 0)));
}

/**
 * Au journal d'un jour, des pages de plus (ou de moins) pour une partie. On ne retire pas plus que ce qui y est.
 * quick : notées d'un geste, sur la partie en cours (« +1 page ») ; elles ont pu être écrites dans une autre.
 * Renvoie ce qui a vraiment changé.
 */
export function notePart(state, k, id, diff, t = '', quick = false) {
  const d = hundredth(diff);
  if (!d || !id) return 0;
  if (state.group) {
    const took = Math.max(d, -((partsOn(state, k).find(x => x.s === id) || { p: 0 }).p));
    if (took) noteOn(state, id, took, k);
    return took || 0;
  }
  const list = ((state.journal && state.journal[k]) || []).slice();
  if (d > 0) {
    // Une saisie sans note se complète ; celle qui porte une note garde ses pages à elle
    const i = list.findIndex(e => isNoted(e) && e.s === id && !e.n && !e.q === !quick);
    const e = i >= 0 ? list.splice(i, 1)[0] : { p: 0, s: id, n: '', m: 0, t: '', ...(quick ? { q: 1 } : {}) };
    list.push({ ...e, p: hundredth(e.p + d), t: t || e.t });
    state.journal[k] = list;
    return d;
  }
  let left = -d;
  for (let i = list.length - 1; i >= 0 && left > 0.004; i--) {
    const e = list[i];
    if (!isNoted(e) || partNow(state, e.s) !== id) continue;
    const off = Math.min(left, e.p);
    left = hundredth(left - off);
    list[i] = seenAtMost({ ...e, p: hundredth(e.p - off) });
  }
  if (hundredth(-d - left)) state.journal[k] = list.filter(e => e && (e.p > 0 || e.n || entryKind(e)));   // vidée et sans note, elle s'en va
  return hundredth(d + left);
}

/** Un jour corrigé à la baisse : ses saisies ne disent pas plus de pages que lui. Les dernières cèdent d'abord. */
export function fitParts(state, k) {
  // Dans un groupe, un document relu a pu prendre à une partie ce qu'il donne à une autre : ce qui est en moins compte aussi
  const said = state.group ? Object.entries(state.group.days[k] || {}).filter(([id]) => id !== '_').map(([, p]) => p) : partsOn(state, k).map(x => x.p);
  let over = hundredth(said.reduce((n, p) => n + p, 0) - Math.max(0, writtenOn(state, k)));
  for (const { s, p } of partsOn(state, k)) {
    if (over <= 0.004) break;
    over = hundredth(over + notePart(state, k, s, -Math.min(over, p)));
  }
}

/** Les derniers jours où cette partie a reçu des pages notées à la main, du plus récent au plus ancien : [{ day, p }]. */
export function notedDays(state, id, today, span = 90) {
  const out = [];
  for (let i = 1; i <= span; i++) {
    const day = addDays(today, -i);
    const x = partsOn(state, day).find(y => y.s === id);
    if (x) out.push({ day, p: x.p });
  }
  return out;
}

/** Les pages d'une saisie du jour k que son document n'a pas encore montrées. covers(id, e, k) : cette partie vient-elle de lui (id vide : partie inconnue) ? */
const unseen = (e, covers, k) => (isNoted(e) && covers(e.s || '', e, k) ? Math.max(0, hundredth(e.p - (e.c || 0))) : 0);
/**
 * Jour par jour, du plus ancien au plus récent : ce que les saisies disent de plus que le document (said), et ce que la journée
 * en compte (left). Elle n'en donne pas plus que ce qu'elle a : une version d'avant la baissait sans toucher à ses saisies.
 */
function awaited(state, covers) {
  const days = Object.keys(state.journal || {}).filter(k => isDayKey(k) && Array.isArray(state.journal[k])).sort();
  return days.map(k => {
    const said = hundredth(state.journal[k].reduce((n, e) => n + unseen(e, covers, k), 0));
    return { k, said, left: state.activity && state.activity[k] !== undefined ? Math.min(said, Math.max(0, writtenOn(state, k))) : said };
  }).filter(x => x.said > 0);
}
/**
 * Un document relu contient aussi ce qu'on avait noté à la main en attendant (« +1 page » au téléphone, le fichier sur
 * l'ordinateur) : ces pages ne comptent pas deux fois. Renvoie celles qu'on n'y a pas encore trouvées, à partir du jour from.
 */
export function notedMeanwhile(state, covers, from = '') {
  return hundredth(awaited(state, covers).reduce((n, x) => n + (x.k < from ? 0 : x.left), 0));
}
/**
 * Le document vient d'en montrer autant (pages) : les plus anciennes d'abord. Les autres attendent la lecture qui les aura : on note
 * parfois une page avant d'enregistrer son fichier. Ce qui date d'avant le jour from est tenu pour déjà vu.
 */
export function markFound(state, covers, pages = Infinity, from = '') {
  let found = pages;
  for (const { k, said, left } of awaited(state, covers)) {
    const now = k < from ? left : Math.min(left, found);
    if (k >= from) found = hundredth(found - now);
    let mark = hundredth(said - left + now);
    state.journal[k] = state.journal[k].map(e => {
      const n = Math.min(mark, unseen(e, covers, k));
      if (!(n > 0)) return e;
      mark = hundredth(mark - n);
      return { ...e, c: hundredth((e.c || 0) + n) };
    });
  }
}

/**
 * Ce qu'un document relu contient de ce qu'on avait noté à la main : ces pages ne comptent pas deux fois. Marque celles qu'il
 * vient de montrer, et rend { found, left } : leur nombre, et ce qu'il n'en a pas ([{ s, day, p }]).
 *   covers(id)  cette partie vient-elle de ce document (id vide : partie inconnue) ?
 *   from(id)    d'où lui viennent ses pages : elle-même, ou son chapitre quand le document ne la nomme pas ; '' si on l'ignore
 *   grown       d'où → de combien de pages ce texte s'est allongé depuis la dernière lecture (Map)
 *   written     les pages écrites depuis, en tout, coupes comprises
 *   since       ce qui date d'avant ce jour est tenu pour déjà vu
 *   day         le jour auquel va cette lecture ; sole : c'est le seul document suivi
 * Une page notée sur une partie précise (le « + » du plan, un nombre tapé) est d'abord cherchée là. Le jour même, elle peut avoir
 * été écrite à côté : la journée ne la compte pas deux fois, et reste ce que le total a gagné. Les jours suivants, elle ne prend
 * rien à ce qui s'écrit ailleurs, et n'attend plus : un document enregistré depuis l'aurait. Notée d'un geste sur la partie en
 * cours (q), ou sans partie, elle peut être partout.
 */
export function matchNotes(state, { covers, from, grown, written, since = '', day = '', sole = true }) {
  const spot = (id, e) => (id && !e.q && covers(id) ? from(id) : '');
  const spots = new Set(Object.values(state.journal || {}).flatMap(a => (Array.isArray(a) ? a : [])).filter(e => unseen(e, covers) > 0).map(e => spot(e.s || '', e)).filter(Boolean));
  let room = Math.max(0, written);
  let hidden = Math.max(0, room - [...grown.values()].reduce((n, v) => n + Math.max(0, v), 0));      // écrites, mais qu'une coupe cache
  let found = 0;
  const take = (is, most) => {
    const n = hundredth(Math.min(notedMeanwhile(state, is, since), most, room));
    markFound(state, is, n, since);
    room = Math.max(0, room - n);
    found = hundredth(found + n);
    return n;
  };
  for (const k of spots) {
    const plus = Math.max(0, grown.get(k) || 0);
    hidden = Math.max(0, hidden - Math.max(0, take((id, e) => spot(id, e) === k, plus + hidden) - plus));
  }
  take((id, e) => covers(id) && !spot(id, e), Infinity);
  take((id, e, k) => k >= day && covers(id), Infinity);
  const left = [];
  for (const k of Object.keys(state.journal || {}).filter(isDayKey).sort()) {
    if (!Array.isArray(state.journal[k])) continue;
    for (const e of state.journal[k]) { const p = unseen(e, covers); if (p > 0) left.push({ s: e.s || '', day: k, p }); }
    if (k < day) state.journal[k] = state.journal[k].map(e => (unseen(e, id => (id ? covers(id) : sole)) > 0 ? { ...e, c: e.p } : e));
  }
  return { found, left };
}

/**
 * Le jour où une lecture faite plus tard a rangé ce qui avait été écrit ce jour-là : { day, p }, ou null. Écrites mardi,
 * lues mercredi, ces pages sont au journal de mercredi : compléter mardi doit les y reprendre, pas les ajouter.
 */
export function creditedLater(state, k) {
  const log = state.syncLog || [];
  for (let i = 0; i < log.length; i++) {
    const e = log[i];
    if (!(e.a > 0) || !(e.d > k)) continue;
    const before = log.slice(0, i).reverse().find(x => x.k === e.k);
    const p = Math.min(e.a, looseOn(state, e.d));
    if (before && before.t.slice(0, 10) <= k && p >= 0.05) return { day: e.d, p: hundredth(p) };
  }
  return null;
}

/**
 * Ce texte (son empreinte, fp) a déjà été lu, mot pour mot : les lectures de ce document faites depuis, de la plus récente à la plus
 * ancienne. null s'il est nouveau, ou si c'est encore la dernière lecture.
 */
export function readSince(log, fp, key) {
  const at = fp ? (log || []).map(e => e.f).lastIndexOf(fp) : -1;
  const since = at < 0 ? [] : log.slice(at + 1).filter(e => e.k === key || e.k === log[at].k);
  return since.length ? since.reverse() : null;
}

/** Ce qu'une synchro a porté à un jour passe à un autre : pages écrites, reprises et coupes. */
export function moveSync(state, e, to) {
  if (e.d === to) return;
  for (const [f, v] of [['activity', e.a], ['rework', e.r], ['cuts', hundredth((e.u || 0) - (e.b || 0))]]) {
    if (!v) continue;
    const least = f === 'activity' ? -Infinity : 0;
    state[f][e.d] = Math.max(least, hundredth(pagesOn(state[f], e.d) - v));
    state[f][to] = Math.max(least, hundredth(pagesOn(state[f], to) + v));
  }
  e.d = to;
}

/**
 * Ce qui a été écrit un jour passe à un autre : pages, reprises, coupes, et les saisies telles quelles (leur partie, et
 * ce qu'un document en a déjà vu). Les notes, et le temps compté au chrono, restent à leur jour. Renvoie false s'il n'y
 * avait rien à déplacer.
 */
export function movePages(state, from, to) {
  if (from === to) return false;
  let moved = false;
  for (const f of ['activity', 'rework', 'cuts']) {
    const v = pagesOn(state[f], from);
    if (!v) continue;
    state[f][to] = hundredth(pagesOn(state[f], to) + v);
    state[f][from] = 0;                  // zéro plutôt qu'effacer : l'enregistrement se fait en fusion
    moved = true;
  }
  const list = (state.journal && state.journal[from]) || [];
  if (list.some(isNoted)) {
    const there = (state.journal[to] || []).slice();
    for (const e of list.filter(isNoted)) {
      const i = there.findIndex(x => isNoted(x) && (x.s || '') === (e.s || '') && !x.n && !x.q === !e.q);
      const c = hundredth((e.c || 0) + (i >= 0 ? there[i].c || 0 : 0));
      if (i >= 0) there[i] = { ...there[i], p: hundredth(there[i].p + e.p), ...(c ? { c } : {}) };
      else there.push({ p: e.p, s: e.s || '', n: '', m: 0, t: '', ...(c ? { c } : {}), ...(e.q ? { q: 1 } : {}) });
    }
    state.journal[to] = there;
    state.journal[from] = list.map(e => (isNoted(e) ? seenAtMost({ ...e, p: 0 }) : e)).filter(e => e && (e.p > 0 || e.n || entryKind(e)));
  }
  for (const [id, p] of Object.entries((state.wrote && state.wrote[from]) || {})) { wrotePart(state, to, id, p); wrotePart(state, from, id, -p); }
  return moved;
}

/** Jour où l'on n'attend rien : joker posé, ou période hors rédaction. */
export function isExcusedDay(state, k) {
  return jokerOn(state, k) || !!pauseOn(state.pauses, k);
}

/** Depuis quand la personne tient son journal, tous projets confondus. */
function trackedFrom(state, today) {
  const here = state.trackedSince || today;
  const there = (state.elsewhere && state.elsewhere.since) || '';
  return there && there < here ? there : here;
}

/** « Ce jour-là était-il un jour d'écriture ? » Un jour de la semaine ajouté depuis (state.daysFrom) ne juge pas ce
    qui le précède : sinon, ajouter le samedi effacerait une série de plusieurs semaines. */
function expects(state, wd) {
  const from = Array.isArray(state.daysFrom) ? state.daysFrom : [];
  return k => wd.has(weekday(k)) && !(from[weekday(k)] && k < from[weekday(k)]);
}
export const dayExpected = (state, k) => expects(state, daySet(state.writingDays))(k);

/**
 * Série de jours d'écriture consécutifs.
 * Les jours hors « jours d'écriture » ne cassent pas la série.
 * Si rien n'est noté aujourd'hui, la série court jusqu'à hier
 * (elle n'est pas encore perdue : il reste la journée).
 */
export function streak(state, today) {
  const wd = daySet(state.writingDays);
  const expected = expects(state, wd);
  const since = trackedFrom(state, today);
  const includesToday = isActiveDay(state, today);
  let k = includesToday ? today : addDays(today, -1);
  let count = 0;
  for (let i = 0; i < 2000 && k >= since; i++) {
    if (isActiveDay(state, k)) count++;
    else if (expected(k) && !isExcusedDay(state, k)) break;
    k = addDays(k, -1);
  }
  return { count, includesToday };
}

/**
 * Un seul jour manqué, et la série est coupée : celui où un joker la rendrait. { day, count }, count étant la série
 * retrouvée ; null si rien ne vaut la peine d'être sauvé, ou si le joker de cette semaine-là est déjà posé.
 */
export function rescue(state, today) {
  // Trois jours en arrière, le temps d'un week-end : ensuite, une autre série a commencé
  for (let k = addDays(today, -1), i = 0; i < 3; k = addDays(k, -1), i++) {
    if (isActiveDay(state, k) || isExcusedDay(state, k) || !dayExpected(state, k)) continue;
    if (jokersInWeek(state, k) >= JOKERS_PER_WEEK) return null;
    const saved = { ...state, journal: { ...state.journal, [k]: [...((state.journal && state.journal[k]) || []), { k: 'joker', p: 0, n: '' }] } };
    const count = streak(saved, today).count;
    return count >= 3 && count - streak(state, today).count >= 2 ? { day: k, count } : null;
  }
  return null;
}

/* ------------------------------------------------------------
   RYTHME ET PRONOSTIC
   « À ce rythme, quand aurai-je fini ? » Le rythme est la moyenne des
   douze dernières semaines finies : les barres qu'on voit sous
   « Détail ». « Mon bilan » reprend ce nombre. Chacun peut refaire le compte.
   * Des semaines entières, du lundi au dimanche. Le rythme ne baisse
     pas parce qu'on est mardi et qu'on n'a rien écrit : il se refait
     le lundi. La semaine en cours compte dès qu'elle le relève.
   * Quand ces douze semaines contiennent peu de pages, on remonte plus
     loin (vingt-six au plus) : une seule page ne doit pas déplacer la
     fin de plusieurs mois.
   * Les périodes sans rédaction (terrain, congés…) ne comptent ni en
     pages ni en jours.
   * Les pages déjà écrites avant le suivi ne gonflent jamais ce rythme.
     Elles servent en attendant, quand on sait depuis quand on écrit.
   Sur des rédactions simulées (irrégulières, avec pannes, reprises et
   sprints), il prédit la fin aussi bien que la moyenne pondérée qu'il
   remplace, et la date affichée change deux fois et demie moins souvent.
------------------------------------------------------------ */
const PACE_WEEKS = 12;       // semaines finies dont on fait la moyenne…
const PACE_MORE = 26;        // … et jusqu'à tant, quand elles contiennent moins de PACE_PAGES pages
const PACE_PAGES = 12;
const PACE_FIRST = 1.5;      // semaines finies à avoir vues avant d'annoncer un rythme et une date
const PACE_PRIOR = 14;       // jours depuis le début de la rédaction, pour en tirer une moyenne en attendant
const FAR = 3650;            // au-delà de dix ans, une date ne veut plus rien dire
export const NEAR_END = 60;  // jours : en deçà, la fin estimée se donne au jour près ; au-delà, au mois, avec sa marge
export const END_MARGIN = 0.3;   // la marge : sur des rédactions simulées, la moitié des fins réelles tombent à moins d'un tiers de la durée annoncée

/**
 * Une semaine de suivi : { pages, share }. share : la part de semaine qu'elle compte, d'après les jours d'écriture qu'elle contient,
 * hors pauses et depuis le début du suivi. Qui n'écrit que le samedi, et s'absente du lundi au vendredi, n'a rien manqué.
 */
function trackedWeek(state, monday, since, today, ranges, usual) {
  let pages = 0; let share = 0; let seen = 0; let open = 0;
  for (let i = 0; i < 7; i++) {
    const k = addDays(monday, i);
    if (k < since) continue;
    seen++;
    if (ranges.some(r => r[0] <= k && k <= r[1])) continue;
    open++;
    if (usual.has(weekday(k))) share += 1 / usual.size;
    if (k <= today) pages += Number(state.activity && state.activity[k]) || 0;
  }
  if (seen < 7) share = Math.max(share, open / 7);        // un suivi commencé un samedi : deux jours sur sept
  return { pages, share: Math.min(1, share) };
}

/**
 * Rythme d'écriture. Renvoie :
 *  forecast : le rythme retenu, en pages par jour calendaire (sept fois plus par semaine)
 *  basis    : 'recent'  la moyenne des dernières semaines, décrite ci-dessus
 *             'average' le rythme moyen depuis la date de début, tant que le suivi n'a rien à dire
 *             'early'   pas encore assez de recul : ni rythme, ni date à annoncer
 *             'none'    rien pour l'estimer
 *  weeks, pages  les semaines retenues, et ce qu'elles contiennent ; live : la semaine en cours en fait partie
 *  now, share    les pages de la semaine en cours, et la part de semaine qu'elle compte
 *  month    : les quatre dernières semaines, jour pour jour : { pages, rate (par semaine), days } ; null avant une semaine
 *  ready    : le lundi où l'on aura assez de recul ; '' s'il est passé
 *  tracked, average  jours de suivi ; rythme moyen depuis la date de début, par jour
 */
export function pace(state, today, written) {
  const since = state.trackedSince && state.trackedSince <= today ? state.trackedSince : today;
  const tracked = diffDays(since, today) + 1;
  const ranges = pauseRanges(state.pauses);
  const usual = daySet(state.writingDays);
  const week = monday => trackedWeek(state, monday, since, today, ranges, usual);
  const monday = mondayOf(today);
  const current = week(monday);
  const past = [];
  for (let m = addDays(monday, -7), i = 0; addDays(m, 6) >= since && i < 520; m = addDays(m, -7), i++) past.push(week(m));

  // La moyenne d'une suite de semaines, de la plus récente à la plus ancienne
  const mean = list => {
    let weeks = 0; let pages = 0;
    for (const w of list) {
      if (weeks > PACE_WEEKS - 0.01 && (pages >= PACE_PAGES || weeks > PACE_MORE - 0.01)) break;
      weeks += w.share;
      pages += w.pages;
    }
    return { weeks, pages: Math.max(0, pages), rate: weeks > 0 ? Math.max(0, pages / weeks) : 0 };
  };
  const done = mean(past);
  const more = mean([current, ...past]);
  const known = done.weeks >= PACE_FIRST;
  const best = known && done.rate >= more.rate ? done : more;

  let ready = '';
  if (!known) {
    let weeks = done.weeks;
    let m = monday;
    for (let i = 0; i < 160 && weeks < PACE_FIRST; i++, m = addDays(m, 7)) weeks += week(m).share;
    ready = m;
  }

  // Ce qui était déjà écrit, sur les jours écoulés depuis la date de début : jusqu'à dimanche dernier, ou cette semaine comprise si elle le relève
  const startDays = state.startDate && state.startDate < since ? diffDays(state.startDate, today) + 1 : 0;
  const before = startDays ? written - Math.max(0, sumRange(state.activity, since, today)) : 0;
  const toMonday = startDays ? Math.max(0, diffDays(state.startDate, monday)) : 0;
  const atMonday = written - sumRange(state.activity, monday, today);
  const average = startDays && written > 0 ? Math.max(toMonday > 0 ? atMonday / toMonday : 0, written / (toMonday + 7)) : 0;

  let days = 0; let pages = 0;
  for (let i = 0; i < Math.min(28, tracked); i++) {
    const k = addDays(today, -i);
    if (ranges.some(r => r[0] <= k && k <= r[1])) continue;
    days++;
    pages += Number(state.activity && state.activity[k]) || 0;
  }
  const month = days >= 7 ? { pages: Math.max(0, pages), rate: Math.max(0, pages / days * 7), days } : null;

  let basis = 'none';
  if (known && best.rate > 0) basis = 'recent';
  else if (average > 0 && before > 0 && startDays >= PACE_PRIOR) basis = 'average';
  else if (best.rate > 0) basis = 'early';
  return {
    forecast: basis === 'average' ? average : best.rate / 7, basis,
    weeks: best.weeks, pages: best.pages, live: best === more, now: current.pages, share: current.share, month, ready, tracked, average,
  };
}

/* Jours gardés pour relire avant l'échéance, tant que la personne ne les a pas réglés : un cinquième du temps qui restait
   le jour où elle a donné sa date (state.dueFrom), sans dépasser ce que demande ce type d'écrit. À trois semaines d'un rendu,
   on en garde quatre jours, pas vingt et un. Ce temps ne fond pas ensuite : la fin visée ne recule pas de jour en jour.
   Quand il ne laisse plus un seul jour pour écrire, il cède d'un coup, au cinquième de lui-même : trois semaines, puis quatre
   jours, puis un, puis rien. Il en va de même du temps qu'on a réglé : mieux vaut une dernière page que trois semaines pour relire. */
const PROOF_DAYS = { these: 21, memoire: 14, rapport: 7, livre: 21, autre: 7 };
/* À plusieurs, il faut aussi se relire les uns les autres et tout réunir : les premiers jets arrivent vers les trois cinquièmes du
   temps (un repère des guides de travail de groupe, pas une mesure). Trois semaines en gardent huit jours, six semaines seize. */
const groupProof = span => (span < 3 ? 0 : span < 7 ? 2 : Math.min(28, Math.max(span >= 10 ? 5 : 3, Math.round(span * 0.38))));
/** Ce qu'on garderait pour relire si le temps ne manquait pas : ce qu'on a réglé (own), sinon ce que demandait la date le jour où on l'a donnée. */
function proofAsked(state, today, own = state.marginDays) {
  if (Number.isFinite(own)) return own;
  const left = diffDays(today, state.deadline);
  const span = isDayKey(state.dueFrom) && state.dueFrom < today ? diffDays(state.dueFrom, state.deadline) : left;
  return state.group ? groupProof(span) : Math.max(0, Math.min(PROOF_DAYS[state.workType] || PROOF_DAYS.these, Math.floor(span / 5)));
}
export function proofDays(state, today) {
  const own = Number.isFinite(state.marginDays);
  if (!state.deadline) return own ? state.marginDays : 0;
  const left = diffDays(today, state.deadline);
  const plus = plusDays(state);
  // À plusieurs, le jour convenu vaut jusqu'au soir : chaque personne l'a noté. Seul, il cède le matin même, plutôt que de tout demander à cette journée
  const holds = m => (state.group ? m <= left : m < left) && countWritingDays(today, addDays(state.deadline, -m), state.writingDays, state.pauses, plus) > 0;
  let m = proofAsked(state, today);
  if (own && !holds(m)) m = proofAsked(state, today, null);
  while (m > 0 && !holds(m)) m = Math.floor((m + 1) / 5);
  return m;
}
/** Le jour où tout devait être écrit, une fois passé (le temps pour relire vient alors de céder) ; '' tant qu'il tient, ou s'il n'a jamais tenu. */
export function aimPassed(state, today) {
  if (!state.deadline || state.deadline < today) return '';
  const first = addDays(state.deadline, -proofAsked(state, today));
  return first < today && (!isDayKey(state.dueFrom) || first >= state.dueFrom) ? first : '';
}

/**
 * Le jour où la dernière page serait écrite, à ce rythme (p : ce que renvoie pace). La semaine en cours finira au moins comme les
 * autres : la date ne recule pas d'un jour chaque soir sans page, et elle avance dès que la semaine dépasse le rythme. Les périodes
 * sans rédaction à venir la repoussent d'autant. null au-delà de dix ans.
 */
function endAt(state, today, remaining, p) {
  const v = p.forecast;
  if (!(v > 0) || !(remaining > 0)) return null;
  const sunday = addDays(mondayOf(today), 6);
  const coming = Math.max(0, 7 * v * p.share - p.now);        // ce que cette semaine donnera encore, si elle ressemble aux autres
  const after = Math.ceil((remaining - coming) / v - 1e-9);   // les jours qu'il faudra ensuite, à partir de lundi
  let from = addDays(sunday, 1);
  let end;
  if (after > 0) {
    if (!(after < FAR)) return null;
    end = addDays(sunday, after);
  } else {
    from = today;
    end = addDays(today, Math.max(1, Math.ceil(remaining / v)));
    if (end > sunday) end = sunday;
  }
  for (let i = 0; i < 12; i++) {
    const off = pausedDays(from, end, state.pauses);
    if (!off) break;
    from = addDays(end, 1);
    end = addDays(end, off);
  }
  return end;
}

/** Pages de chacune des n dernières semaines (du lundi au dimanche), de la plus ancienne à celle en cours. */
export function weeklyPages(state, today, n = 12) {
  const monday = mondayOf(today);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const from = addDays(monday, -7 * i);
    out.push({ monday: from, pages: Math.round(sumRange(state.activity, from, addDays(from, 6)) * 100) / 100,
      written: writtenRange(state, from, addDays(from, 6)), reworked: reworkedRange(state, from, addDays(from, 6)) });
  }
  return out;
}

/** Une durée en mots, arrondie comme on la dirait : « 5 jours », « 3 semaines », « 27 mois », « 3 ans et demi ». */
export function spanWords(days) {
  const n = Math.max(0, Math.round(Number(days) || 0));
  if (n < 2) return n === 1 ? '1 jour' : 'moins d\'un jour';
  if (n < 14) return `${n} jours`;
  if (n < 60) return `${Math.round(n / 7)} semaines`;
  const months = Math.round(n / 30.44);
  if (months < 36 && months !== 24) return `${months} mois`;
  const half = Math.round((n / 365.25) * 2) / 2;
  return Number.isInteger(half) ? `${half} ans` : `${Math.floor(half)} ans et demi`;
}

/** La meilleure semaine de tout le suivi : { monday, pages }, ou null. */
export function bestWeek(state) {
  const by = new Map();
  for (const k of Object.keys(state.activity || {})) {
    const v = isDayKey(k) ? writtenOn(state, k) : 0;
    if (!(v > 0)) continue;
    const m = mondayOf(k);
    by.set(m, (by.get(m) || 0) + v);
  }
  let best = null;
  for (const [monday, pages] of by) if (!best || pages > best.pages) best = { monday, pages: Math.round(pages * 100) / 100 };
  return best;
}

/** Le rythme est-il établi ? Quatre semaines de suivi, et une douzaine de pages en mémoire : une seule page n'y change plus grand-chose. */
export const steadyPace = p => p.basis === 'recent' && p.tracked >= 28 && p.pages >= 12;
/**
 * Cette fin estimée tient-elle ? Oui avec un rythme établi, ou pris sur douze semaines. Avant, il faut cinq pages et une fin à moins d'un an : au
 * début, deux pages de plus la ramènent de 2032 à 2029, et ce n'est pas une date.
 */
export function endHolds(state, p, written, today, end) {
  const [weeks, pages] = p.basis === 'average' ? [diffDays(state.startDate, today) / 7, written] : [p.weeks, p.pages];
  return steadyPace(p) || weeks > PACE_WEEKS - 0.01 || (pages >= 5 && diffDays(today, end) < 365);
}

/**
 * Tableau de bord prévisionnel : date de fin estimée, rythme requis pour tenir l'échéance, objectif du jour ; et de quoi donner
 * envie d'écrire :
 *   velocity     rythme en pages par semaine
 *   trend        son évolution en quatre semaines (pages par semaine, positive = on accélère) ; null tant que le recul manque
 *   gainToday    jours gagnés sur la date de fin grâce aux pages d'aujourd'hui (0 si elle n'a pas bougé)
 *   gainPerPage  jours que ferait gagner une page de plus aujourd'hui
 *   toKeep       pages qui restent à écrire d'ici dimanche pour que la semaine ressemble aux autres
 *   morning      ce qui restait à écrire ce matin : perWritingDay = morning / writingDaysLeft, et le compte tombe juste
 *   perWritingDay   ce que la date demande à chaque jour d'écriture, recompté chaque matin
 *   perWeek      ce qu'elle demande à chaque semaine, du lundi au dimanche : le même nombre toute la semaine
 *   need         pages par semaine à mettre en face du rythme : perWeek, ou ce que demande le temps qui reste, selon ce qui s'accorde
 *                avec le statut. À l'écran, le rythme, ce nombre et la date se lisent côte à côte, et doivent dire la même chose
 *   missing      pages par semaine qui manquent pour arriver à l'heure (0 si l'on y est)
 *   proof        jours gardés pour relire : la fin de rédaction visée (writingEnd) est l'échéance moins ces jours
 *   margin       jours d'avance (positif) ou de retard sur la fin de rédaction visée
 *   slack, late  les mêmes sur l'échéance elle-même : c'est ce qu'on dit à l'écran, où les deux dates se lisent côte à côte
 *   status       'none' pas de date · 'done' · 'overdue' · 'nopace' pas encore de rythme · 'ontrack' · 'behind'
 * Sans assez de recul (pace.basis 'early'), il n'y a ni date de fin, ni rythme : seulement ce qu'il faut tenir. Avec un rythme encore jeune,
 * la date attend de tenir (endHolds) : projectedEnd, margin et slack valent null. roughEnd la garde, pour le calcul d'un groupe.
 *   pause        la période sans rédaction en cours aujourd'hui ({ from, to, kind }), ou null
 */
export function forecast(state, totals, today) {
  const total = Math.max(0, totals.total || 0);
  const written = Math.max(0, totals.written || 0);
  const remaining = Math.max(0, total - written);
  const p = pace(state, today, written);
  const res = {
    total, written, remaining, pace: p,
    deadline: state.deadline || null,
    writingEnd: null, daysLeft: null, writingDaysLeft: null,
    morning: remaining, perWritingDay: null, perWeek: null, need: null,
    projectedEnd: null, roughEnd: null, status: 'none', margin: null, slack: null, late: false, proof: 0,
    dailyGoal: 1, goalIsAuto: true,
    velocity: 0, trend: null, gainToday: 0, gainPerPage: null, toKeep: 0, missing: 0,
    pause: pauseOn(state.pauses, today),
  };
  const day = Math.max(0, Number(state.activity && state.activity[today]) || 0);
  if (p.basis !== 'early') {
    res.velocity = p.forecast * 7;
    res.projectedEnd = endAt(state, today, remaining, p);
    res.toKeep = Math.min(remaining, Math.max(0, res.velocity * p.share - p.now));
  }
  if (res.projectedEnd) {
    // Ce que change une page : le même calcul, avec une page de plus aujourd'hui, puis sans les pages d'aujourd'hui
    const variant = delta => {
      const st = { ...state, activity: { ...(state.activity || {}), [today]: day + delta } };
      const w = written + delta;
      return endAt(st, today, Math.max(0, total - w), pace(st, today, w));
    };
    if (remaining > 1) { const e = variant(1); if (e) res.gainPerPage = Math.max(0, diffDays(e, res.projectedEnd)); }
    if (day > 0) { const e = variant(-day); res.gainToday = e ? Math.max(0, diffDays(res.projectedEnd, e)) : 0; }
  }
  if (p.basis === 'recent') {
    // Le rythme tel qu'il était il y a quatre semaines, s'il voulait déjà dire quelque chose
    const then = addDays(today, -28);
    const sinceThen = sumRange(state.activity, addDays(then, 1), today);
    const was = pace(state, then, Math.max(0, written - sinceThen));
    if (was.basis === 'recent') res.trend = (p.forecast - was.forecast) * 7;
  }
  if (total > 0 && remaining <= 0) res.status = 'done';
  if (state.deadline) {
    const count = (a, b) => countWritingDays(a, b, state.writingDays, state.pauses, plusDays(state));
    res.proof = proofDays(state, today);
    res.writingEnd = addDays(state.deadline, -res.proof);
    res.daysLeft = diffDays(today, res.writingEnd) + 1;
    res.writingDaysLeft = count(today, res.writingEnd);
    if (res.status !== 'done') {
      if (res.daysLeft <= 0) {
        res.status = 'overdue';
      } else {
        // Les pages d'aujourd'hui font partie de ce que la journée demandait ; un jour où l'on n'attendait rien, elles allègent les suivants
        res.morning = Math.min(total, remaining + (count(today, today) ? day : 0));
        res.perWritingDay = res.morning / Math.max(1, res.writingDaysLeft);
        res.perWeek = weekShare(state, res, today, count);
        if (res.projectedEnd) {
          res.margin = diffDays(res.projectedEnd, res.writingEnd);
          res.slack = diffDays(res.projectedEnd, state.deadline);
          // Un ou deux jours pris sur trois semaines de relecture, ou une semaine sur un an, ne font pas un retard
          const near = Math.max(Math.floor(res.proof / 5), Math.round(diffDays(today, res.projectedEnd) * 0.03));
          res.status = res.margin >= -near ? 'ontrack' : 'behind';
        } else if (res.velocity > 0) {
          res.margin = res.slack = -FAR;                    // à ce rythme, plus de dix ans : pas de date, mais on sait que cela ne suffit pas
          res.status = 'behind';
        } else {
          res.status = 'nopace';
        }
        res.late = res.status === 'behind' && res.slack < 0;
        const now = remaining / (Math.max(1, res.daysLeft - pausedDays(today, res.writingEnd, state.pauses)) / 7);
        res.need = res.status === 'behind' ? Math.max(res.perWeek, now) : res.status === 'ontrack' ? Math.min(res.perWeek, now) : res.perWeek;
        res.missing = Math.max(0, res.need - res.velocity);
      }
    }
  }
  // Une date qui ne tient pas encore ne se montre pas, ni l'avance qu'on y lirait ; le rythme et ce qu'il en faut se comparent sans elle
  res.roughEnd = res.projectedEnd;
  if (res.projectedEnd && !endHolds(state, p, written, today, res.projectedEnd)) Object.assign(res, { projectedEnd: null, margin: null, slack: null, gainToday: 0, gainPerPage: null });
  if (Number(state.dailyGoal) > 0) {
    res.dailyGoal = Number(state.dailyGoal);
    res.goalIsAuto = false;
  } else if (res.perWritingDay) {
    // Le même chiffre partout, au dixième de page. En dessous d'une demi-page par jour, on vise une demi-page, moins souvent.
    res.dailyGoal = Math.max(0.5, Math.round(res.perWritingDay * 10) / 10);
  }
  return res;
}

/** Le rythme de la personne est-il connu ? Il faut assez de pages notées, ou une date de début. */
export const hasOwnPace = fc => fc.pace.basis !== 'early' && fc.pace.basis !== 'none';
/** Les quatre dernières semaines suffiraient-elles, si elles continuaient ainsi ? (le rythme, lui, regarde plus loin) */
export const lately = fc => (fc.pace.basis === 'recent' && fc.pace.tracked >= 28 && fc.pace.month && fc.need > 0 && fc.pace.month.rate >= fc.need - 0.05 ? fc.pace.month.rate : 0);
/** Le jour d'où se compte ce que la semaine demande : lundi, ou celui où le suivi a commencé, ou la date a été donnée, s'il est plus récent. */
const weekStart = (state, today) => [mondayOf(today), state.trackedSince, state.deadline && state.dueFrom].filter(k => isDayKey(k) && k <= today).sort().pop();

/**
 * Ce que la date demande à chaque semaine : un seul nombre du lundi au dimanche, comme le rythme en face duquel il se lit.
 * La dernière semaine, il se recompte chaque matin : il n'y en a plus d'autre pour rattraper.
 */
function weekShare(state, fc, today, count) {
  const days = state.writingDays.length;
  const at = count(today, fc.writingEnd) <= days ? today : weekStart(state, today);
  const left = Math.min(fc.total, fc.remaining + Math.max(0, sumRange(state.activity, at, today)));   // ce qui restait à écrire ce matin-là
  return left / Math.max(1, count(at, fc.writingEnd)) * days;
}

/** Une date en français, telle qu'on l'écrit : « 1er février » (le navigateur dit « 1 février »). d : un jour (AAAA-MM-JJ) ou une date. */
export const frDate = (d, opts) => (typeof d === 'string' ? parseDay(d) : d).toLocaleDateString('fr-FR', opts).replace(/(^|\s)1(?=\s[^\d\s])/, (_, sp) => `${sp}1er`);

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
/** Une date donnée par la personne : « 28 mai », « 1er mars 2028 » ; « mai 2027 » quand elle n'a dit que le mois. */
export function sayDate(day, today, monthOnly = false) {
  const [y, m, d] = day.split('-').map(Number);
  if (monthOnly) return `${MONTHS[m - 1]} ${y}`;
  return `${d === 1 ? '1er' : d} ${MONTHS[m - 1]}${day.slice(0, 4) !== today.slice(0, 4) ? ` ${y}` : ''}`;
}
/* ------------------------------------------------------------
   FINIR À TEMPS — une date, un temps pour relire, des jours où l'on
   peut écrire : combien de pages par jour d'écriture ?
   state porte les réponses en cours (elles ne sont pas forcément
   enregistrées). Renvoie { is, end, proof, days, pages, perDay, tip } :
     is    'none' pas de date · 'past' date passée · 'empty' aucune page visée · 'done' tout est écrit
           'nodays' aucun jour d'écriture d'ici là · 'ok'
     pages ce qui restait à écrire ce matin : pages divisé par days donne perDay ; begun : une partie est déjà écrite aujourd'hui
     tip   quand la journée est lourde, ce qui l'allégerait le plus simplement :
           { day, perDay } un jour de plus par semaine, sinon { margin, perDay } moins de temps pour relire
------------------------------------------------------------ */
export const MARGINS = [0, 1, 3, 7, 14, 21, 28, 42, 56];
export const STEEP = 3;           // pages par jour d'écriture : au-delà, la journée est lourde
export function duePlan(state, totals, today) {
  const at = extra => forecast({ ...state, dailyGoal: null, ...extra }, totals, today);
  const fc = at({});
  const out = { is: 'ok', end: fc.writingEnd, proof: fc.proof, days: fc.writingDaysLeft || 0, pages: fc.morning, begun: fc.morning - fc.remaining >= 0.05, perDay: null, perWeek: fc.perWeek, tip: null };
  if (!state.deadline) return { ...out, is: 'none' };
  if (state.deadline < today) return { ...out, is: 'past' };
  if (!(fc.total > 0)) return { ...out, is: 'empty' };
  if (fc.status === 'done') return { ...out, is: 'done' };
  if (!(fc.daysLeft > 0) || !(fc.writingDaysLeft > 0)) return { ...out, is: 'nodays' };
  out.perDay = fc.perWritingDay;
  if (out.perDay > STEEP) {
    const day = [6, 1, 2, 3, 4, 5, 0].find(d => !state.writingDays.includes(d));       // le samedi d'abord, le dimanche en dernier
    if (day !== undefined) {
      const t = at({ writingDays: [...state.writingDays, day] });
      if (t.perWritingDay < out.perDay - 0.05) out.tip = { day, perDay: t.perWritingDay };
    }
    const margin = MARGINS.filter(m => m < fc.proof).pop();
    if (!out.tip && margin !== undefined) {
      const t = at({ marginDays: margin });
      if (t.perWritingDay < out.perDay - 0.05) out.tip = { margin, perDay: t.perWritingDay };
    }
  }
  return out;
}

/* ------------------------------------------------------------
   VOIR MES OPTIONS — la date demande bien plus que ce qu'on écrit :
   trois façons d'y arriver, chacune avec les pages par semaine
   qu'elle demande vraiment.
     keep    { perWeek }            garder la date et les pages : le nombre qu'on lit déjà sur le tableau de bord (need)
     later   { perWeek, deadline }  deux fois moins par semaine, et rendre plus tard, à la fin d'un mois
     fewer   { perWeek, total }     deux fois moins par semaine, et viser moins de pages
     real    pages par semaine écrites en moyenne (null : pas assez de recul) ; month : ces quatre dernières semaines
   later et fewer valent null quand ils ne soulageraient presque rien, ou mèneraient trop loin.
   totals.least : le plus petit objectif possible, chaque partie gardant au moins ce qu'elle contient.
------------------------------------------------------------ */
export function waysOut(state, totals, today) {
  const at = (over = {}, t = totals) => forecast({ ...state, dailyGoal: null, ...over }, t, today);
  const now = at();
  if (!state.deadline || !(now.perWritingDay > 0) || !(now.writingDaysLeft > 0)) return null;
  const real = hasOwnPace(now) ? now.velocity : null;
  const out = { keep: { perWeek: now.need }, later: null, fewer: null, real, month: now.pace.month ? now.pace.month.rate : null };
  // La moitié de l'effort, à la demi-page près ; jamais moins que ce qu'on écrit déjà
  const pace = Math.max(0.5, Math.round(now.perWeek) / 2, Math.ceil((real || 0) * 2) / 2);
  if (pace > now.perWeek * 0.8) return out;
  const day = pace / state.writingDays.length;
  const proof = state.marginSet && Number.isFinite(state.marginDays) ? state.marginDays : now.proof;
  const end = addDays(nthWritingDay(today, Math.ceil(now.remaining / day), state.writingDays, state.pauses, plusDays(state)), proof);
  const [y, m] = end.split('-').map(Number);
  const deadline = dayKey(new Date(y, m, 0));
  // Comme la fenêtre « Finir à temps » le proposera : une date nouvelle compte d'aujourd'hui, et le temps pour relire avec elle, sauf s'il a été réglé
  if (diffDays(today, deadline) < 3650) out.later = { deadline, perWeek: at({ deadline, deadlineMonth: true, dueFrom: today }).need };
  const written = Math.max(0, now.total - now.remaining);
  const step = now.total >= 60 ? 5 : 1;
  const total = Math.round((written + day * now.writingDaysLeft) / step) * step;
  if (total >= Math.max(written + 1, totals.least || 0) && total <= now.total * 0.95) out.fewer = { total, perWeek: at({}, { ...totals, total }).need };
  return out;
}

/* ------------------------------------------------------------
   RÉTROPLANNING — échéance proposée pour chaque chapitre
   Les pages restantes sont réparties sur les jours d'écriture
   disponibles jusqu'à la fin de rédaction visée. Option :
   introduction et conclusion rédigées en dernier.
   chapters : [{ id, title, remaining }] dans l'ordre du plan
   Retourne { [id]: 'AAAA-MM-JJ' }
------------------------------------------------------------ */
/** L'ordre dans lequel on rédige : le corps (0), puis la conclusion (1), et l'introduction pour finir (2). */
export function writeOrder(title) {
  const t = normalizeTitle(title);
  return /^introduction\b/.test(t) ? 2 : /^conclusion\b/.test(t) ? 1 : 0;
}

export function schedule(chapters, state, today, fc) {
  const out = {};
  if (!fc || !fc.writingEnd || !(fc.daysLeft > 0) || !(fc.writingDaysLeft > 0)) return out;
  let list = chapters.filter(c => c.remaining > 0);
  if (state.introLast !== false) {
    list = [0, 1, 2].flatMap(rank => list.filter(c => writeOrder(c.title) === rank));
  }
  const R = list.reduce((s, c) => s + c.remaining, 0);
  if (R <= 0) return out;
  const W = fc.writingDaysLeft;
  let cum = 0;
  for (const c of list) {
    cum += c.remaining;
    const idx = Math.min(W, Math.max(1, Math.ceil((cum / R) * W)));
    out[c.id] = nthWritingDay(today, idx, state.writingDays, state.pauses, plusDays(state));
  }
  return out;
}

/** Numéro de semaine ISO : 'AAAA-Snn'. */
export function weekId(k) {
  const d = parseDay(k);
  const thursday = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 3 - ((d.getDay() + 6) % 7));
  const jan4 = new Date(thursday.getFullYear(), 0, 4);
  const n = 1 + Math.round(((thursday - jan4) / 86400000 - 3 + ((jan4.getDay() + 6) % 7)) / 7);
  return `${thursday.getFullYear()}-S${String(n).padStart(2, '0')}`;
}

/* ------------------------------------------------------------
   TITRES — normalisation pour rapprocher « Chapitre 2 : État
   de l'art » et « Etat de l’art ».
------------------------------------------------------------ */
function basicNorm(s) {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[’'`´]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPunct(s) {
  return s.replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Titre normalisé SANS la numérotation (« 1.2 », « Chapitre II : », « III. »). */
export function normalizeTitle(s) {
  const t = basicNorm(s);
  const patterns = [
    /^(chapitre|chap\.?|partie|section|article|annexe|livre|titre)\s+(\d+|[ivxlcdm]+)\b\s*[.\-–—:)]?\s*/,
    /^\d+(\.\d+)*\.?\s*[\-–—:)]?\s*/,
    /^[ivxlcdm]+\s*[.\-–—:)]\s*/,
  ];
  for (const re of patterns) {
    if (re.test(t)) {
      const stripped = cleanPunct(t.replace(re, ''));
      if (stripped.length >= 3) return stripped;
      break;
    }
  }
  return cleanPunct(t);
}

// Ce qui entoure le texte sans en être un chapitre (titres normalisés : minuscules, sans accents)
const SIDE_PART = new RegExp(`^(${[
  '(bibliograph|webograph|sitograph|filmograph|appendi|remerciement|acknowledg|preface|dedicace|glossaire|sommaire|avant propos).*',
  '(tables? (des|of)|lists? of (figures|tables|abbreviations|symbols|acronyms|illustrations|publications)|annexes?|abstract|sigles|abreviations|acronymes|serment|permis d imprimer)( .*)?',
  'page de (titre|garde)|(premiere |quatrieme )?(de )?couverture|avertissement( au(x)? lecteurs?)?|lexique|mots? cles|keywords|summary|nomenclature|notations|symboles|(table of )?contents',
  'publications( (de l auteur|et communications|scientifiques|personnelles).*)?',
  '(attestation|declaration|engagement|charte)( (de|du|d|sur))? (non plagiat|anti plagiat|l honneur|originalite|authenticite).*',
  'references( (bibliographiques?|citees?|et (sources|notes)|electroniques))*',
  // « Sources et méthodes », « Notes de terrain », « Résumé des entretiens », « Liste des enquêtés » : du texte, à compter
  'sources( (et (references|bibliographie)|primaires|secondaires|citees|consultees|imprimees|manuscrites|orales))*',
  'notes( (de fin|de bas de page|bibliographiques|et references))?',
  'resumes?( (et mots cles|(en )?(francais|anglais|english)|substantiel|court|long|executif|(de la|de ma) these|(du|de mon) (memoire|rapport)))*',
  'liste des (figures|tableaux|illustrations|images|cartes|graphiques|schemas|encadres|planches|photographies|documents|annexes|sigles|abreviations|acronymes|symboles|notations|publications).*',
  'index( (des |general|thematique|nominum|rerum|locorum|alphabetique).*)?',
].join('|')})$`);
/** Bibliographie, sommaire, annexes, remerciements… : une partie laissée de côté par défaut quand un document fait le plan. */
export const isSidePart = title => SIDE_PART.test(normalizeTitle(title)) || /^annexes? /.test(normalizeFull(title));    // « Annexe 2 : grille d'entretien »

/**
 * Dans un chapitre, la bibliographie ou les annexes qui le ferment, la page de garde ou le sommaire qui l'ouvrent : ce n'est pas du texte
 * non plus. titles : les titres de ses sections, dans l'ordre. Rend, pour chacune, si elle est de celles-là.
 */
const SIDE_END = /^(bibliograph|webograph|sitograph|references?$|references? (bibliographiques?|citees?)|sources et (references|bibliographie)|annexes?\b|appendi|tables? des|liste des (figures|tableaux|illustrations|annexes)|index$|glossaire|lexique$)/;
const SIDE_START = /^(page de (titre|garde)|couverture|remerciement|dedicace|sommaire|tables? des|liste des (figures|tableaux|illustrations|sigles|abreviations)|avertissement$)/;
export function sideSections(titles) {
  const t = titles.map(normalizeTitle);
  const full = titles.map(normalizeFull);
  const out = titles.map(() => false);
  for (let i = t.length - 1; i >= 0 && (SIDE_END.test(t[i]) || /^annexes? /.test(full[i])); i--) out[i] = true;
  for (let i = 0; i < t.length && SIDE_START.test(t[i]); i++) out[i] = true;
  return out;
}

/**
 * Ce qui suit la bibliographie est en annexe, même sans le dire (« Grille d'entretien », « Tableaux ») : sauf une partie, un chapitre
 * ou une conclusion, et si ce n'est pas un gros morceau. list : [{ title, pages, at }] dans l'ordre (at : où elle commence, de 0 à 1).
 * Rend l'ensemble des rangs.
 */
const BODY_RE = /^((premiere|deuxieme|troisieme|quatrieme|cinquieme) partie|introduction|conclusion|(chapitre|chapter|partie|part|livre|tome) )/;
export function afterSources(list) {
  const from = list.findIndex(x => x.at > 0.5 && /^(bibliograph|references?( bibliographiques?| citees?)?$|sources et bibliograph)/.test(normalizeTitle(x.title)));
  if (from < 0) return new Set();
  const rest = list.map((x, i) => i).filter(i => i > from && !isSidePart(list[i].title));
  const all = list.reduce((s, x) => s + x.pages, 0);
  if (rest.some(i => BODY_RE.test(normalizeFull(list[i].title)) || BODY_RE.test(normalizeTitle(list[i].title))) || rest.reduce((s, i) => s + list[i].pages, 0) > all * 0.35) return new Set();
  return new Set(rest);
}

/** Titre normalisé AVEC la numérotation (pour distinguer « Article 1 » et « Article 2 »). */
export function normalizeFull(s) { return cleanPunct(basicNorm(s)); }

function tokens(s) { return s.split(' ').filter(Boolean); }

/** Score de ressemblance entre deux titres (0 à 1). */
export function titleScore(a, b) {
  const ka = normalizeTitle(a), kb = normalizeTitle(b);
  const fa = normalizeFull(a), fb = normalizeFull(b);
  if (!fa || !fb) return 0;
  if (fa === fb) return 1;
  if (ka && ka === kb) return 0.95;
  const within = (x, y) => { const [small, big] = x.size <= y.size ? [x, y] : [y, x]; return small.size > 0 && [...small].every(t => big.has(t)) && [...small].some(t => t.length >= 4); };
  if (within(new Set(tokens(fa)), new Set(tokens(fb)))) return 0.8;
  const sa = new Set(tokens(ka)), sb = new Set(tokens(kb));
  if (within(sa, sb)) return 0.75;               // « Chapitre 2 : Méthodologie » et « Méthodologie et terrain »
  const inter = [...sa].filter(t => sb.has(t)).length;
  const union = new Set([...sa, ...sb]).size;
  return union ? (inter / union) * 0.9 : 0;
}

/* ------------------------------------------------------------
   DIVERS
------------------------------------------------------------ */
/** L'avancement, en pour cent. 100 % veut dire « tout est écrit » : tant qu'il manque un dixième de page, c'est 99. */
export function percent(written, total) {
  if (!(total > 0)) return 0;
  const p = Math.max(0, Math.round((written / total) * 100));
  return p < 100 ? p : Math.round(written * 10) >= Math.round(total * 10) ? 100 : 99;
}
export function clamp(v, min, max) { return Math.min(max, Math.max(min, v)); }

/** Répartit un total entier proportionnellement à des poids (somme exacte). */
export function distribute(total, weights) {
  const W = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (!(total > 0) || !weights.length) return weights.map(() => 0);
  const raw = weights.map(w => (W > 0 ? (Math.max(0, w) / W) * total : total / weights.length));
  const out = raw.map(Math.floor);
  let rest = total - out.reduce((s, v) => s + v, 0);
  const order = raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]);
  for (let j = 0; rest > 0 && j < order.length; j++, rest--) out[order[j][1]]++;
  return out;
}

/**
 * La même répartition, quand ces parties avaient déjà un nombre (before) : chacune garde le sien s'il est encore à moins d'une
 * page de sa longueur. La page de différence va d'abord à une partie dont le texte a changé (still : celles où il n'a pas bougé),
 * sauf si elle s'en trouvait fausse d'une demi-page quand une autre, restée sur un vieux nombre, y gagnerait d'être juste.
 * À partir de trois pages, une page et demie passe encore : mieux vaut cela qu'un chapitre qui bouge sans qu'on y ait touché.
 */
export function settle(total, parts, before = [], still = []) {
  const room = p => (p >= 3 ? 1.5 : 1);
  const keeps = i => Number.isInteger(before[i]) && before[i] >= 0 && Math.abs(before[i] - parts[i]) < (still[i] ? room(parts[i]) : 1);
  if (!parts.some((p, i) => keeps(i))) return distribute(total, parts);
  const out = parts.map((p, i) => (keeps(i) ? before[i] : Math.round(p)));
  const gap = total - out.reduce((s, v) => s + v, 0);
  const step = Math.sign(gap);
  // La partie dont le nombre s'éloigne le plus de sa longueur ; changed : parmi celles qui ont changé, et sans trop s'en écarter
  const pick = changed => parts.reduce((far, p, i) => {
    if ((step < 0 && out[i] <= 0) || (changed && (still[i] || Math.abs(out[i] + step - p) >= room(p)))) return far;
    return far < 0 || (p - out[i]) * step > (parts[far] - out[far]) * step ? i : far;
  }, -1);
  for (let rest = Math.abs(gap); rest > 0; rest--) {
    const far = pick(false);
    let i = still.length ? pick(true) : -1;
    if (i < 0 || (far >= 0 && (parts[far] - out[far]) * step > 0.5 && Math.abs(out[i] + step - parts[i]) > 0.5)) i = far;
    if (i < 0) break;
    out[i] += step;
  }
  return out;
}

/* ------------------------------------------------------------
   PLAN SAISI OU COLLÉ — une ligne par partie
   Sous-partie : ligne décalée, précédée d'une puce ou d'un tiret,
   numérotée à deux niveaux (« 1.2 … »), ou dont la numérotation
   repart sous chaque titre (« I, 1, 2, II, 1 »).
   Objectif facultatif en fin de ligne : « (30) », « 30 p », « 30 pages ».
   Les pointillés et numéros de page d'une table des matières
   collée telle quelle sont ignorés. Un nombre après une tabulation
   est un numéro de page s'ils montent de ligne en ligne, et un
   objectif sinon (deux colonnes d'un tableur).
   Retourne [{ title, target, subs: [{ title, target }] }]
------------------------------------------------------------ */
const ROMANS = 'I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX'.split(' ');
/** Quatre façons de numéroter un plan, et le rang qu'un signe y a (0 : aucun). */
const ORDERS = {
  I: s => ROMANS.indexOf(s) + 1,
  A: s => (/^[A-Z]$/.test(s) ? s.charCodeAt(0) - 64 : 0),
  1: s => (/^\d/.test(s) ? Number(s) : 0),
  a: s => (/^[a-z]$/.test(s) ? s.charCodeAt(0) - 96 : 0),
};
/**
 * L'étage de lignes toutes au même bord, d'après leur numérotation. Celle qui se suit d'un bout à l'autre (I, II, III ; sinon A, B, C)
 * est celle des chapitres : 0. Celle qui repart à son début sous un titre est celle de ses parties : 1, puis 2 pour les leurs…
 * null : la numérotation ne dit rien de tel.
 */
function floorsOf(titles) {
  const signs = titles.map(t => (/^([IVX]+|[A-Z]|\d{1,2}|[a-z](?=[.)]))\s*[.)/°:–—-]*\s+\S/.exec(t) || [])[1] || '');
  const top = ['I', 'A'].find(k => { const l = signs.map(ORDERS[k]).filter(Boolean); return l.length > 1 && l.every((n, i) => n === i + 1); });
  if (!top) return null;
  // « A. Questionnaire, B. Grille », seulement après le dernier chiffre romain : des annexes, pas ses parties
  const annex = !signs.some((s, i) => ORDERS.A(s) > 0 && !ORDERS.I(s) && signs.slice(i).some(ORDERS.I));
  const isTop = s => !s || ORDERS[top](s) > 0 || (annex && ORDERS.A(s) > 0);
  const out = [];
  let open = null;                                                      // les numérotations en cours sous ce titre : [façon, rang]
  for (const s of signs) {
    if (isTop(s)) open = [];
    else if (!open) return null;
    else {
      let i = open.length - 1;
      while (i >= 0 && ORDERS[open[i][0]](s) !== open[i][1] + 1) i--;
      if (i >= 0) open = [...open.slice(0, i), [open[i][0], open[i][1] + 1]];       // la suite de l'une d'elles
      else {
        const k = Object.keys(ORDERS).find(x => ORDERS[x](s) === 1 && !open.some(o => o[0] === x));
        if (!k) return null;
        open = [...open, [k, 1]];                                                   // ou le début d'une autre
      }
    }
    out.push(open.length);
  }
  return out;
}
export function parsePlanText(text) {
  const lines = [];
  const rows = String(text || '').split(/\r?\n/).map(raw => {
    const m = /\S(\t+ *(\d{1,4})\s*)$/.exec(raw);
    return m ? [raw.slice(0, -m[1].length), Number(m[2])] : [raw, 0];
  });
  const nums = rows.map(r => r[1]).filter(Boolean);
  const isToc = nums.every((n, i) => !i || n >= nums[i - 1]);
  for (const [raw, num] of rows) {
    if (!raw.trim()) continue;
    const expanded = raw.replace(/\t/g, '    ').replace(/\u00A0/g, ' ');
    const indent = expanded.length - expanded.trimStart().length;
    let line = expanded.trim();
    let bullet = false;
    const mb = /^([-–—•*·◦▪>]+)\s+/.exec(line);
    if (mb) { bullet = true; line = line.slice(mb[0].length); }
    line = line.replace(/\s*[.·…_]{3,}\s*\d+\s*$/, '');
    let target = isToc ? 0 : num;
    const mt = /\s*[([]?\s*(\d{1,3})\s*(?:p\.?|pages?)\s*[)\]]?\s*$/i.exec(line) || /\s*[([]\s*(\d{1,3})\s*[)\]]\s*$/.exec(line);
    if (mt && mt.index > 0) { target = parseInt(mt[1], 10); line = line.slice(0, mt.index).replace(/[\s,;:–—-]+$/, ''); }
    line = line.replace(/\s+/g, ' ');
    if (!line) continue;
    const mnum = /^(\d+(?:\.\d+)*)[.)]?\s+\S/.exec(line);
    const depth = mnum ? mnum[1].split('.').length : 0;
    lines.push({ title: line.slice(0, 300), indent, bullet, depth, target });
  }
  if (!lines.length) return [];
  const base = Math.min(...lines.map(l => l.indent));
  const mixedBullets = lines.some(l => l.bullet) && lines.some(l => !l.bullet);
  const even = lines.filter(l => l.indent === base && !l.bullet && l.depth < 2);
  const floors = floorsOf(even.map(l => l.title)) || [];
  even.forEach((l, i) => { l.floor = floors[i] || 0; });
  const out = [];
  let cur = null;
  let floor = 0;
  for (const l of lines) {
    const under = l.floor === undefined;            // en retrait, à puce ou « 1.1 » : sous la ligne d'avant
    if (!under) floor = l.floor;
    if (l.depth >= 3 || floor > (under ? 0 : 1)) continue; // « 1.1.1 » : trop fin pour le suivi
    const sub = !!cur && (floor === 1 || l.depth === 2 || l.indent > base || (mixedBullets && l.bullet));
    if (sub) cur.subs.push({ title: l.title, target: l.target });
    else { cur = { title: l.title, target: l.target, subs: [] }; out.push(cur); }
  }
  return out;
}
