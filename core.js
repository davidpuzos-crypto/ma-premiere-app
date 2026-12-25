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

/** Le jour en deçà duquel un jour coché ne sert plus : deux mois, ou le départ du calendrier qui le compte encore (since). */
const oldest = (today, since) => [addDays(today, -60), since].filter(isDayKey).sort()[0];
/** Jours cochés, remis d'aplomb : uniques, dans l'ordre, sans les anciens. */
export function cleanDays(list, today = todayKey(), since = '') {
  const old = oldest(today, since);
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
export function cleanSessions(list, today = todayKey(), since = '') {
  const seen = new Map();
  const old = oldest(today, since);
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
   Ce qui vient d'un document ou de l'éditeur n'a pas d'entrée ici. c: 1 dit
   qu'une lecture du document contenait déjà ces pages (notedMeanwhile).
------------------------------------------------------------ */
const hundredth = v => Math.round((Number(v) || 0) * 100) / 100;
const isNoted = e => !!e && e.p > 0 && !entryKind(e);

/** Ce qui a été noté à la main ce jour-là, partie par partie, la dernière touchée d'abord : [{ s, p }]. */
export function partsOn(state, k) {
  const out = new Map();
  for (const e of [...((state.journal && state.journal[k]) || [])].reverse()) {
    if (isNoted(e) && e.s) out.set(e.s, hundredth((out.get(e.s) || 0) + e.p));
  }
  return [...out].map(([s, p]) => ({ s, p }));
}

/** Pages de ce jour dont la partie n'est pas connue : notées avant la 6.5, ou venues d'un texte. */
export function looseOn(state, k) {
  return Math.max(0, hundredth(writtenOn(state, k) - partsOn(state, k).reduce((n, x) => n + x.p, 0)));
}

/**
 * Au journal d'un jour, des pages de plus (ou de moins) pour une partie. On ne retire pas plus que ce qui y est.
 * Renvoie ce qui a vraiment changé.
 */
export function notePart(state, k, id, diff, t = '') {
  const d = hundredth(diff);
  if (!d || !id) return 0;
  const list = ((state.journal && state.journal[k]) || []).slice();
  if (d > 0) {
    // Une saisie sans note se complète ; celle qui porte une note garde ses pages à elle, comme celle qu'un document a déjà montrée
    const i = list.findIndex(e => isNoted(e) && e.s === id && !e.n && !e.c);
    const e = i >= 0 ? list.splice(i, 1)[0] : { p: 0, s: id, n: '', m: 0, t: '' };
    list.push({ ...e, p: hundredth(e.p + d), t: t || e.t });
    state.journal[k] = list;
    return d;
  }
  let left = -d;
  for (let i = list.length - 1; i >= 0 && left > 0.004; i--) {
    const e = list[i];
    if (!isNoted(e) || e.s !== id) continue;
    const off = Math.min(left, e.p);
    left = hundredth(left - off);
    list[i] = { ...e, p: hundredth(e.p - off) };
  }
  if (hundredth(-d - left)) state.journal[k] = list.filter(e => e && (e.p > 0 || e.n || entryKind(e)));   // vidée et sans note, elle s'en va
  return hundredth(d + left);
}

/** Un jour corrigé à la baisse : ses saisies ne disent pas plus de pages que lui. Les dernières cèdent d'abord. */
export function fitParts(state, k) {
  let over = hundredth(partsOn(state, k).reduce((n, x) => n + x.p, 0) - Math.max(0, writtenOn(state, k)));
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

/**
 * Un document relu contient aussi ce qu'on avait noté à la main en attendant (« +1 page » au téléphone, le fichier sur
 * l'ordinateur) : ces pages ne comptent pas deux fois. Renvoie leur nombre, à partir du jour from ; mark les pointe, et
 * elles ne serviront plus. covers(id) : cette partie vient-elle du document (id vide : partie inconnue) ?
 * Une journée ne donne pas plus que ce qu'elle compte : une version d'avant la baissait sans toucher à ses saisies.
 */
export function notedMeanwhile(state, covers, from = '', mark = false) {
  let n = 0;
  for (const [k, arr] of Object.entries(state.journal || {})) {
    if (!isDayKey(k) || k < from || !Array.isArray(arr)) continue;
    const mine = e => isNoted(e) && !e.c && covers(e.s || '');
    if (!arr.some(mine)) continue;
    const said = arr.reduce((p, e) => p + (mine(e) ? e.p : 0), 0);
    n += state.activity && state.activity[k] !== undefined ? Math.min(said, Math.max(0, writtenOn(state, k))) : said;
    if (mark) state.journal[k] = arr.map(e => (mine(e) ? { ...e, c: 1 } : e));
  }
  return hundredth(n);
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
      const i = there.findIndex(x => isNoted(x) && x.s === e.s && !x.n && !x.c === !e.c);
      if (i >= 0) there[i] = { ...there[i], p: hundredth(there[i].p + e.p) };
      else there.push({ p: e.p, s: e.s || '', n: '', m: 0, t: '', ...(e.c ? { c: 1 } : {}) });
    }
    state.journal[to] = there;
    state.journal[from] = list.map(e => (isNoted(e) ? { ...e, p: 0 } : e)).filter(e => e && (e.p > 0 || e.n || entryKind(e)));
  }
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

/** Meilleure série jamais réalisée (pour le bilan). */
export function bestStreak(state, today) {
  const wd = daySet(state.writingDays);
  const expected = expects(state, wd);
  const since = trackedFrom(state, today);
  let best = 0;
  let cur = 0;
  for (let k = since, i = 0; k <= today && i < 5000; k = addDays(k, 1), i++) {
    if (isActiveDay(state, k)) { cur++; best = Math.max(best, cur); }
    else if (expected(k) && k !== today && !isExcusedDay(state, k)) cur = 0;
  }
  return best;
}

/* ------------------------------------------------------------
   RYTHME ET PRONOSTIC
   « À ce rythme, quand aurai-je fini ? » Tout dépend de ce qu'on
   appelle le rythme. Une simple moyenne des quatre dernières
   semaines varie trop : une page écrite la fait bondir, la même
   page qui sort de la fenêtre un mois plus tard fait reculer la
   date de fin d'un coup, sans raison apparente. Sur des rédactions
   simulées (irrégulières, avec pannes et sprints), c'est aussi elle
   qui prédit le moins bien.
   On prend donc une moyenne où chaque jour pèse moitié moins que
   huit semaines plus tard : les dernières semaines comptent le
   plus, les anciennes s'effacent en douceur. Les périodes sans
   rédaction (terrain, congés…) ne comptent ni en pages ni en jours.
   Quand on écrit peu, huit semaines contiennent trop peu de pages :
   une seule ferait bondir la date de plusieurs mois. La mémoire
   s'allonge alors (jusqu'à trente-deux semaines) pour garder une
   trentaine de pages « en mémoire » : sur les mêmes simulations, les
   à-coups sont divisés par deux sans rien perdre en justesse. Dès
   qu'on écrit davantage, elle redevient courte et réactive.
   Le rythme d'avant le suivi (pages déjà écrites depuis la date de
   début) sert de point de départ, puis s'efface de la même façon.
------------------------------------------------------------ */
const PACE_HALF_LIFE = 56;   // demi-vie de la mémoire, en jours, quand on écrit assez
const PACE_HALF_MAX = 224;   // demi-vie la plus longue, quand on écrit peu
const PACE_PAGES = 30;       // pages qu'on cherche à garder « en mémoire »
const PACE_PRIOR = 28;       // poids, en jours, du rythme d'avant le suivi au premier jour
export const PACE_DAYS = 14; // jours de suivi avant d'annoncer une date de fin…
const PACE_FEW = 4;          // … s'ils contiennent au moins ces pages ; sinon, le double

/**
 * Rythme d'écriture (pages par jour calendaire).
 *  forecast : le rythme retenu pour le pronostic (moyenne pondérée décrite ci-dessus)
 *  basis    : 'recent'  d'après les pages notées ces dernières semaines
 *             'average' surtout d'après le rythme moyen depuis la date de début (suivi encore jeune)
 *             'early'   pas encore assez de recul : ni rythme, ni date à annoncer
 *             'none'    rien pour l'estimer
 *  recent   : moyenne brute des 28 derniers jours (ou depuis le début du suivi)
 *  half     : demi-vie de la mémoire utilisée (jours)
 *  pages    : pages « en mémoire » (plus il y en a, plus le rythme est établi)
 * Les pages déjà écrites avant le suivi ne gonflent jamais le rythme.
 */
export function pace(state, today, written) {
  const since = state.trackedSince && state.trackedSince <= today ? state.trackedSince : today;
  const tracked = diffDays(since, today) + 1;
  const win = Math.max(1, Math.min(28, tracked));
  const recentPages = sumRange(state.activity, addDays(today, -(win - 1)), today);
  const recent = Math.max(0, recentPages / win);
  const priorStart = !!state.startDate && state.startDate < since;
  const startDays = priorStart ? Math.max(1, diffDays(state.startDate, today) + 1) : 0;
  const average = priorStart && written > 0 ? written / startDays : 0;

  // Les jours de suivi, du plus récent au plus ancien, sans les périodes sans rédaction. Les sept jours d'une semaine se partagent
  // entre les jours d'écriture : qui n'écrit que le samedi a le même rythme le vendredi et le dimanche
  const ranges = pauseRanges(state.pauses);
  const usual = daySet(state.writingDays);
  const ages = [];
  const pages = [];
  const parts = [];
  for (let age = 0, max = Math.min(tracked, PACE_HALF_MAX * 4); age < max; age++) {
    const k = addDays(today, -age);
    if (ranges.length && ranges.some(r => r[0] <= k && k <= r[1])) continue;
    ages.push(age);
    pages.push(Number(state.activity && state.activity[k]) || 0);
    parts.push(usual.has(weekday(k)) ? 7 / usual.size : 0);
  }
  // Rythme d'avant le suivi : les pages qui existaient déjà, sur les jours écoulés depuis la date de début
  let n0 = 0;
  let before = 0;
  if (priorStart && written > 0) {
    const trackedPages = Math.max(0, sumRange(state.activity, since, today));
    before = Math.max(0, written - trackedPages) / Math.max(1, diffDays(state.startDate, since));
    if (before > 0) n0 = PACE_PRIOR * Math.pow(0.5, (tracked - 1) / PACE_HALF_LIFE);
  }
  // Moyenne pondérée pour une demi-vie donnée : { wp : pages en mémoire, wd : jours en mémoire }, depuis aujourd'hui (0) ou hier (1)
  const weigh = (half, since0 = 0) => {
    const span = Math.max(365, half * 4);
    let wp = before * n0;
    let wd = n0;
    for (let i = ages[0] < since0 ? 1 : 0; i < ages.length && ages[i] < span; i++) {
      const w = Math.pow(0.5, ages[i] / half);
      wd += w * parts[i];
      wp += w * pages[i];
    }
    return { wp, wd, half };
  };
  // La mémoire la plus courte qui garde assez de pages
  let m = weigh(PACE_HALF_LIFE);
  if (m.wp < PACE_PAGES && tracked > PACE_HALF_LIFE) {
    const long = weigh(PACE_HALF_MAX);
    if (long.wp < PACE_PAGES) m = long;
    else {
      let lo = PACE_HALF_LIFE;
      let hi = PACE_HALF_MAX;
      for (let i = 0; i < 10; i++) {
        const mid = (lo + hi) / 2;
        if (weigh(mid).wp >= PACE_PAGES) hi = mid; else lo = mid;
      }
      m = weigh(hi);
    }
  }
  // La journée n'est pas finie : elle ne compte que si elle relève le rythme
  const rate = x => (x.wd > 0 ? Math.max(0, x.wp / x.wd) : 0);
  const forecast = Math.max(rate(m), rate(weigh(m.half, 1)));
  // Assez de recul pour annoncer une date ? Deux semaines de suivi et quelques pages, ou un mois ; ou bien les pages
  // d'avant, quand on sait depuis quand on écrit. Sinon (« early »), une seule page déplacerait la fin de plusieurs mois.
  const enough = tracked >= PACE_DAYS * 2 || (tracked >= PACE_DAYS && m.wp >= PACE_FEW);
  const known = before > 0 && startDays >= PACE_DAYS;
  let basis = 'none';
  if (forecast > 0) basis = known && (n0 > m.wd - n0 || !enough) ? 'average' : enough ? 'recent' : 'early';
  return { recent, recentWindow: win, tracked, average, forecast, basis, half: Math.round(m.half), pages: Math.max(0, m.wp) };
}

/* Jours gardés pour relire avant l'échéance, tant que la personne ne les a pas réglés : un cinquième du temps qui restait
   le jour où elle a donné sa date (state.dueFrom), sans dépasser ce que demande ce type d'écrit. À trois semaines d'un rendu,
   on en garde quatre jours, pas vingt et un. Ce temps ne fond pas ensuite : la fin visée ne recule pas de jour en jour.
   Quand il ne laisse plus un seul jour pour écrire, il cède d'un coup, au cinquième de lui-même : trois semaines, puis quatre
   jours, puis un, puis rien. Il en va de même du temps qu'on a réglé : mieux vaut une dernière page que trois semaines pour relire. */
const PROOF_DAYS = { these: 21, memoire: 14, rapport: 7, livre: 21, autre: 7 };
export function proofDays(state, today) {
  const own = Number.isFinite(state.marginDays) ? state.marginDays : null;
  if (!state.deadline) return own ?? 0;
  const left = diffDays(today, state.deadline);
  const plus = plusDays(state);
  const holds = m => m < left && countWritingDays(today, addDays(state.deadline, -m), state.writingDays, state.pauses, plus) > 0;
  if (own !== null && holds(own)) return own;
  const span = isDayKey(state.dueFrom) && state.dueFrom < today ? diffDays(state.dueFrom, state.deadline) : left;
  let m = Math.max(0, Math.min(PROOF_DAYS[state.workType] || PROOF_DAYS.these, Math.floor(span / 5)));
  while (m > 0 && !holds(m)) m = Math.floor((m + 1) / 5);
  return m;
}

/** Date à laquelle la dernière page serait écrite, à ce rythme (pages par jour) ; les périodes sans rédaction à venir la repoussent. */
function endAt(state, today, remaining, perDay) {
  if (!(perDay > 0) || !(remaining > 0)) return null;
  const days = Math.ceil(remaining / perDay);
  if (!(days < 36500)) return null;                       // plus d'un siècle : autant dire jamais
  let end = addDays(today, days);
  for (let i = 0, from = today; i < 12; i++) {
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

/** Une durée en mots, arrondie comme on la dirait : « 5 jours », « 3 semaines », « 14 mois », « 2 ans et demi ». */
export function spanWords(days) {
  const n = Math.max(0, Math.round(Number(days) || 0));
  if (n < 2) return n === 1 ? '1 jour' : 'moins d\'un jour';
  if (n < 14) return `${n} jours`;
  if (n < 60) return `${Math.round(n / 7)} semaines`;
  const months = Math.round(n / 30.44);
  if (months < 24) return `${months} mois`;
  const half = Math.round((n / 365.25) * 2) / 2;
  return Number.isInteger(half) ? `${half} ans` : `${Math.floor(half)} ans et demi`;
}

/**
 * Tableau de bord prévisionnel : date de fin estimée, rythme requis pour tenir l'échéance,
 * statut (dans les temps / en retard), objectif du jour ; et de quoi donner envie d'écrire :
 *   velocity     rythme en pages par semaine
 *   trend        son évolution en quatre semaines (pages par semaine, positive = on accélère) ; null avant six semaines de suivi
 *   gainToday    jours gagnés sur la date de fin grâce aux pages d'aujourd'hui (0 si rien écrit)
 *   gainPerPage  jours que ferait gagner une page de plus aujourd'hui
 *   missing      pages par semaine qui manquent pour arriver à l'heure (0 si l'on y est)
 *   proof        jours gardés pour relire : la fin de rédaction visée (writingEnd) est l'échéance moins ces jours
 *   margin       jours d'avance (positif) ou de retard sur la fin de rédaction visée
 *   slack, late  les mêmes sur l'échéance elle-même : c'est ce qu'on dit à l'écran, où les deux dates se lisent côte à côte
 * Sans assez de recul (pace.basis 'early'), il n'y a ni date de fin, ni rythme, ni verdict : seulement ce qu'il faut tenir.
 *   pause        la période sans rédaction en cours aujourd'hui ({ from, to, kind }), ou null
 * before : la prévision précédente, si elle est du même jour et du même projet (course s'en sert pour dire ce qui a changé).
 */
export function forecast(state, totals, today, before = null) {
  const total = Math.max(0, totals.total || 0);
  const written = Math.max(0, totals.written || 0);
  const remaining = Math.max(0, total - written);
  const p = pace(state, today, written);
  const res = {
    day: today, total, written, remaining, pace: p,
    deadline: state.deadline || null,
    writingEnd: null, daysLeft: null, writingDaysLeft: null,
    perWritingDay: null, perWeek: null,
    projectedEnd: null, status: 'none', margin: null, slack: null, late: false, proof: 0,
    dailyGoal: 1, goalIsAuto: true,
    velocity: 0, trend: null, gainToday: 0, gainPerPage: null, missing: 0,
    pause: pauseOn(state.pauses, today),
  };
  if (p.basis !== 'early') {
    res.velocity = p.forecast * 7;
    res.projectedEnd = endAt(state, today, remaining, p.forecast);
  }
  if (res.projectedEnd) {
    // Ce que change une page : le même calcul, avec une page de plus aujourd'hui, puis sans les pages d'aujourd'hui
    const day = Number(state.activity && state.activity[today]) || 0;
    const variant = delta => {
      const st = { ...state, activity: { ...(state.activity || {}), [today]: day + delta } };
      const w = written + delta;
      return endAt(st, today, Math.max(0, total - w), pace(st, today, w).forecast);
    };
    if (remaining > 1) { const e = variant(1); if (e) res.gainPerPage = Math.max(0, diffDays(e, res.projectedEnd)); }
    if (day > 0) { const e = variant(-day); res.gainToday = e ? Math.max(0, diffDays(res.projectedEnd, e)) : 0; }
  }
  if (p.tracked >= 42 && p.forecast > 0) {
    // Le rythme tel qu'on l'aurait calculé il y a quatre semaines (il faut alors déjà deux semaines de suivi pour qu'il veuille dire quelque chose)
    const then = addDays(today, -28);
    const sinceThen = sumRange(state.activity, addDays(then, 1), today);
    res.trend = (p.forecast - pace(state, then, Math.max(0, written - sinceThen)).forecast) * 7;
  }
  if (total > 0 && remaining <= 0) res.status = 'done';
  if (state.deadline) {
    res.proof = proofDays(state, today);
    res.writingEnd = addDays(state.deadline, -res.proof);
    res.daysLeft = diffDays(today, res.writingEnd) + 1;
    res.writingDaysLeft = countWritingDays(today, res.writingEnd, state.writingDays, state.pauses, plusDays(state));
    if (res.status !== 'done') {
      if (res.daysLeft <= 0) {
        res.status = 'overdue';
      } else {
        if (!res.projectedEnd) res.status = 'nopace';
        else {
          res.margin = diffDays(res.projectedEnd, res.writingEnd);
          // Un ou deux jours pris sur trois semaines de relecture ne font pas un retard
          res.status = res.margin >= -Math.floor(res.proof / 5) ? 'ontrack' : 'behind';
          res.slack = diffDays(res.projectedEnd, state.deadline);
          res.late = res.slack < 0;
        }
      }
    }
  }
  res.course = res.status === 'done' || !(res.daysLeft > 0) ? null : course(state, { total, written, writingEnd: res.writingEnd }, today, before);
  if (res.status !== 'done' && res.daysLeft > 0) {
    res.perWritingDay = dueShare(state, res, today).each;
    res.perWeek = res.perWritingDay * state.writingDays.length;
    res.missing = Math.max(0, res.perWeek - res.velocity);
  }
  if (Number(state.dailyGoal) > 0) {
    res.dailyGoal = Number(state.dailyGoal);
    res.goalIsAuto = false;
  } else if (res.perWritingDay) {
    // Le même chiffre partout, au dixième de page. En dessous d'une demi-page par jour, on vise une demi-page, moins souvent.
    res.dailyGoal = Math.max(0.5, Math.round(res.perWritingDay * 10) / 10);
  }
  return res;
}

/* ------------------------------------------------------------
   LE CALENDRIER — « suis-je en retard ? », dès le premier jour
   Un rythme met des semaines à s'établir, et une seule page le fait
   bouger. Le calendrier, lui, se lit tout de suite : le jour où l'on
   fixe sa date, on trace une ligne droite, d'un jour d'écriture à
   l'autre, entre ce qui est écrit et la dernière page. Chaque jour a
   sa part. On est à l'heure tant qu'on tient cette ligne ; sinon, on
   a tant de pages d'avance, ou de retard.
   state.route :
     from   le jour où la ligne a été tracée
     gap    l'avance (positive) ou le retard qu'on avait ce matin-là
     total, days, end, on, left   l'objectif, les jours d'écriture, la
            fin, les jours de la semaine d'alors, et ce qui restait à
            écrire. La part d'un jour en vient : elle ne bouge plus
     was    le dernier changement, pour pouvoir le dire, ou null :
            { d: le jour, k: 'total' | 'end' | 'days', a: avant, b: après, p: la part d'un jour avant }
     o      la ligne telle qu'elle était avant les changements du jour, avec ce qu'on lisait alors (f : jours d'écriture qui
            restaient, p : la part d'un jour) ; null le reste du temps
     late   en retard, le matin où elle a été tracée
     kept   la personne a vu ses options et choisi de garder sa date (waysOut) : on la juge sur ce qu'elle écrit depuis, plus sur
            ses semaines d'avant ; again : elle l'a fait deux fois de suite
   Seules les pages notées font bouger l'écart. Quand autre chose
   change (un chapitre de plus, des congés, ses jours), la ligne
   repart d'aujourd'hui :
     ce qui est passé reste compté comme ce jour-là, avec sa semaine
     et sa part ; changer ses jours n'invente donc aucun retard
     ce qui allège (moins de pages, plus de jours) se prend d'abord
     sur le retard, ce qui alourdit sur l'avance ; le reste change la
     part de chaque jour. Un changement ne creuse jamais l'écart
     on repart toujours de la ligne du matin (o) : dix retouches le
     même jour n'en font qu'une, et revenir au départ n'en fait aucune
------------------------------------------------------------ */
const cents = v => Math.round(v * 100) / 100;
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
/** Le calendrier relu dans la base, ou null : un enregistrement abîmé ne doit rien faire dire. */
export function cleanRoute(r) {
  if (!isObj(r) || !isDayKey(r.from) || !isDayKey(r.end) || ![r.gap, r.total, r.days].every(Number.isFinite)) return null;
  const w = r.was;
  const fine = isObj(w) && isDayKey(w.d) && ['total', 'end', 'days'].includes(w.k) && Number.isFinite(w.p) && [w.a, w.b].every(w.k === 'end' ? isDayKey : Number.isFinite);
  const on = Array.isArray(r.on) ? [...new Set(r.on.filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
  const o = isObj(r.o) ? cleanRoute({ ...r.o, o: null }) : null;
  const num = v => (Number.isFinite(v) ? v : null);
  return {
    from: r.from, gap: r.gap, total: r.total, days: r.days, end: r.end, on: on.length ? on : null, left: num(r.left), late: r.late === true,
    o: o ? { ...o, f: num(r.o.f), p: num(r.o.p) } : null,
    was: fine ? { d: w.d, k: w.k, a: w.a, b: w.b, p: w.p } : null, kept: r.kept === true, again: r.again === true,
  };
}
/**
 * before : la prévision d'avant, si elle est du même jour. Les nombres d'avant sont alors ceux que la personne a lus : une semaine
 * de maladie notée après coup, par exemple, ne se devine pas dans l'enregistrement.
 */
export function course(state, { total, written, writingEnd }, today, before = null) {
  if (!writingEnd || !(total > 0)) return null;
  const usual = [...daySet(state.writingDays)].sort();
  const yesterday = addDays(today, -1);
  const did = (a, b) => (b < a ? 0 : sumRange(state.activity, a, b));
  const now = did(today, today);
  const left = total - written + now;                                                             // ce qui restait à écrire ce matin
  const ahead = countWritingDays(today, writingEnd, usual, state.pauses, plusDays(state));        // les jours d'écriture qui restent
  const then = r => ({ ...state, writingDays: r.on });
  const gone = r => countWritingDays(r.from, yesterday, r.on, state.pauses, plusDays(then(r)));   // ceux qui sont passés depuis
  const part = r => (r.days > 0 ? Math.max(0, r.left + r.gap) / r.days : 0);                      // la part d'un jour d'écriture
  const owed = r => r.gap + did(r.from, yesterday) - part(r) * gone(r);                           // l'écart ce matin
  // Une semaine sautée ne fait pas un retard : elle se rattrape sans y penser. Quand la fin approche, la tolérance se resserre
  const loose = (each, days) => Math.max(1, each * Math.min(usual.length, days / 10));
  /**
   * Était-on en retard ce matin ? Entre la tolérance et sa moitié, la réponse d'avant tient encore : elle ne vacille pas. On remonte
   * donc, de matin en soir, jusqu'au dernier moment où elle était nette.
   */
  const wasLate = r => {
    const each = part(r);
    let gap = owed(r);
    let days = r.days - gone(r);
    const clear = () => { const most = loose(each, days); return cents(gap) < -cents(most) || cents(gap) > -cents(most / 2); };
    for (let k = today; !clear(); ) {
      if (k <= r.from) return r.late;
      k = addDays(k, -1);
      if (worksOn(then(r), k)) { gap += each; days++; if (clear()) break; }         // la veille au soir, avant que sa part ne soit due
      gap -= did(k, k);
    }
    return cents(gap) < -cents(loose(each, days));
  };
  const draw = (gap, more) => ({ from: today, gap: cents(gap), total: cents(total), days: ahead, end: writingEnd, on: usual, left: cents(left), late: false, o: null, was: null, kept: false, again: false, ...more });

  let route = null;
  const known = cleanRoute(state.route);
  if (known && known.from <= today) {
    const line = known.from === today && known.o ? known.o : known;
    route = { ...line, on: line.on || usual, left: line.left === null ? line.total - written + did(line.from, today) : line.left, o: null };
  } else if (known && known.from === addDays(today, 1)) route = draw(known.gap, { late: known.late, was: known.was, kept: known.kept, again: known.again });   // tracée hier soir, plus à l'est
  if (!route) route = draw(0);
  if (route.total !== cents(total) || route.end !== writingEnd || String(route.on) !== String(usual) || route.days !== gone(route) + ahead
    || Math.abs(left + did(route.from, yesterday) - route.left) >= 1) {
    const { f: f0, p: p0, ...old } = route;
    const f = f0 ?? (before ? before.writingDaysLeft : Math.max(0, old.days - gone(old)));
    const p = p0 ?? (before && before.perWritingDay !== null ? before.perWritingDay : Math.max(0, old.left - did(old.from, yesterday)) / Math.max(1, f));
    const held = owed(old);
    const would = part(old) * ahead - left;                 // l'écart que l'ancienne part donnerait avec ce qui reste et les jours qui restent
    const k = old.total !== cents(total) ? 'total' : old.end !== writingEnd ? 'end' : 'days';
    const [a, b] = k === 'total' ? [old.total, cents(total)] : k === 'end' ? [old.end, writingEnd] : [f, ahead];
    route = draw(held > 0 ? clamp(would, 0, held) : clamp(would, held, 0), {
      late: wasLate(old), o: { ...old, f, p: cents(p) }, was: a === b ? old.was : { d: today, k, a, b, p: cents(p) }, kept: old.kept, again: old.again,
    });
  } else { delete route.f; delete route.p; }

  const each = part(route);
  const morning = owed(route);
  const share = worksOn(state, today) ? each : 0;
  // La journée n'est pas finie : tant que sa part n'est pas écrite, on n'est pas en retard pour autant ; et l'avance commence après elle
  const gap = now <= 0 || morning + now < 0 ? morning + now : Math.max(0, morning, morning + now - share);
  const most = loose(each, ahead);
  const late = cents(gap) < -cents(most) || (cents(gap) <= -cents(most / 2) && wasLate(route));
  // De quoi refaire le compte : d'où l'on part, l'écart ce jour-là, les jours d'écriture passés, ce qu'ils demandaient. Le jour d'un
  // changement, c'est la ligne d'avant qui explique l'écart : la nouvelle n'a encore rien vécu
  const told = route.o && route.from === today ? route.o : route;
  return {
    route, due: cents(written - now - morning), gap: cents(gap), share: cents(each), loose: cents(most),
    is: late ? 'late' : gap >= Math.max(1, each) ? 'ahead' : 'ontime',           // l'avance se dit dès qu'elle dépasse la part d'un jour : elle ne fait de mal à personne
    gone: gone(route), since: { from: told.from, gap: told.gap, gone: gone(told), asked: cents(part(told) * gone(told)) },
  };
}

/** Le rythme de la personne est-il connu ? Il faut assez de pages notées, ou une date de début. */
export const hasOwnPace = fc => fc.pace.basis !== 'early' && fc.pace.basis !== 'none';
/** … et vient-il de ses semaines, et non d'une moyenne depuis ses débuts ? Alors seulement, on peut en juger. Qui s'y met après un mois
 * sans rien noter n'a pas d'habitudes : le premier matin ne lui dit pas que son rythme ne suffira pas. */
export const knowsHabits = fc => fc.pace.basis === 'recent' && fc.pace.pages >= PACE_FEW;
/**
 * Revient-on d'une longue absence ? Plus de quatorze jours sans rien noter (une période sans rédaction, elle, est prévue), puis au plus
 * une semaine de reprise. Ces jours-là, on dit ce qui reste et ce qu'il faut : juger le rythme d'avant ne sert à personne.
 * Tant que rien n'a jamais été noté, l'absence se compte depuis le début du suivi, ou depuis le jour où la date a été donnée.
 */
export const AWAY_DAYS = 14;
export function comingBack(state, today) {
  let back = today;
  for (let i = 6; i > 0; i--) if (isActiveDay(state, addDays(today, -i))) { back = addDays(today, -i); break; }
  let last = '';
  for (const f of ['activity', 'rework', 'cuts', 'journal', 'time']) for (const k of Object.keys(state[f] || {})) if (k < back && k > last && isActiveDay(state, k)) last = k;
  if (!last) last = [state.trackedSince, state.dueFrom].filter(k => isDayKey(k) && k <= back).sort().pop() || '';
  return !!last && diffDays(last, back) - pausedDays(addDays(last, 1), back, state.pauses) > AWAY_DAYS;
}

/** Une vraie période sans rédaction. Un jour retiré de sa semaine n'en est pas une : il ne change rien à l'avancée. */
const longPause = p => !!p && p.from !== p.to;

/**
 * Où j'en suis, en une réponse, la même partout. fc : la prévision (forecast).
 *   is     'empty'   aucune page visée           'done'    tout est écrit
 *          'pause'   période sans rédaction      'nodate'  pas de date de rendu
 *          'past'    la date de rendu est passée 'nodays'  aucun jour d'écriture d'ici là
 *          'short'   les habitudes n'y suffiront pas : il faudrait plus du double
 *          'late' · 'ontime' · 'ahead'           d'après le calendrier (course)
 *   gap    pages d'avance (positives) ou de retard, sur le calendrier
 *   need   pages par semaine qu'il faut désormais ; real, celles qu'on écrit (null : pas assez de recul)
 *   sure   ces pages par semaine viennent de ses dernières semaines (knowsHabits)
 *   far    même en comptant ses quatre dernières semaines, on écrit moins de la moitié de ce qu'il faut. Pour en juger, il faut
 *          connaître ses habitudes, ou dix jours d'écriture passés sur ce calendrier
 *   near   ce qu'il faut est à portée : d'après ses habitudes quand on les connaît, sinon une journée d'écriture ordinaire (STEEP)
 *   day    pages par jour d'écriture désormais ; plan, celles du départ
 */
export function standing(state, fc, today) {
  const c = fc.course;
  const real = hasOwnPace(fc) ? fc.velocity : null;
  const out = { is: 'nodate', gap: c ? c.gap : 0, need: fc.perWeek, real, sure: knowsHabits(fc), day: fc.perWritingDay, plan: c ? c.share : null };
  const as = is => ({ ...out, is });
  if (!(fc.total > 0)) return as('empty');
  if (fc.status === 'done') return as('done');
  if (longPause(fc.pause)) return as('pause');
  if (!state.deadline) return out;
  if (state.deadline < today || !(fc.daysLeft > 0)) return as('past');
  if (!(fc.writingDaysLeft > 0) || !c) return as('nodays');
  // Les derniers jours, une page ou deux par jour se trouvent toujours : les habitudes n'ont plus rien à en dire
  const sprint = fc.writingDaysLeft <= state.writingDays.length && fc.perWritingDay <= 2;
  out.far = (out.sure || c.gone >= 10) && !sprint && Math.max(real || 0, fc.pace.recent * 7) < fc.perWeek / 2;
  out.near = sprint || (out.sure ? !out.far : fc.perWritingDay <= STEEP);
  // En retard, et ses habitudes n'y suffiront pas. De même quand le calendrier vient d'être tracé : il dit « à l'heure » par
  // construction, et les habitudes, quand on les connaît, en disent plus. Sauf si la personne vient de choisir de garder sa date ;
  // la deuxième fois de suite, cela ne vaut que pour la journée
  const chose = c.route.kept && !(c.route.again && c.route.from < today);
  if (out.far && fc.late && fc.remaining > 1 && (c.is === 'late' || (c.is === 'ontime' && c.gone < 10 && !chose))) return as('short');
  return as(c.is);
}

/** Le jour d'où se compte ce que la semaine demande : lundi, ou celui où le suivi a commencé, ou la date a été donnée, s'il est plus récent. */
const weekStart = (state, today) => [mondayOf(today), state.trackedSince, state.deadline && state.dueFrom].filter(k => isDayKey(k) && k <= today).sort().pop();
/** Ce qui restait à écrire le matin du jour « day ». */
const leftOn = (state, fc, day, today) => Math.min(fc.total, fc.remaining + Math.max(0, sumRange(state.activity, day, today)));

/**
 * Ce que la date demande à chaque jour d'écriture : { at, left, each }, à partir du jour « at », où il restait « left » pages.
 * Un seul nombre du lundi au dimanche : « 3,7 pages par semaine » et « 3,7 pages à écrire cette semaine » disent la même chose, et
 * une journée creuse ne change pas la suivante. La dernière semaine, il se recompte chaque matin : il n'y en a plus d'autre pour rattraper.
 */
function dueShare(state, fc, today) {
  const count = (a, b) => countWritingDays(a, b, state.writingDays, state.pauses, plusDays(state));
  const at = count(today, fc.writingEnd) <= state.writingDays.length ? today : weekStart(state, today);
  const left = leftOn(state, fc, at, today);
  return { at, left, each: left / Math.max(1, count(at, fc.writingEnd)) };
}

/**
 * La semaine en cours (du lundi au dimanche) : la semaine pour juger, la journée pour agir.
 *   goal   pages à écrire cette semaine : la part de ses jours d'écriture (dueShare). Elle ne bouge pas pendant qu'on écrit.
 *          Ce qui a été écrit avant que la date ne soit donnée y est compté pour ce que c'est.
 *   done   pages écrites cette semaine, la somme des cases affichées (writtenDays) ; left, ce qui reste à faire
 *   today  ce que demande aujourd'hui : la part d'un jour, jamais plus pour rattraper, jamais plus que ce que la semaine
 *          attend encore ; 0 quand elle est faite, à un quart de page près, ou si l'on n'écrit pas ce jour-là
 * Sans date de rendu, l'objectif réglé à la main (ou une page) sur les jours d'écriture ; null s'il n'y a rien à viser.
 */
export function weekPlan(state, fc, today) {
  if (!(fc.total > 0) || fc.status === 'done' || longPause(fc.pause)) return null;
  const monday = mondayOf(today);
  const sunday = addDays(monday, 6);
  const plus = plusDays(state);
  const count = (a, b) => countWritingDays(a, b, state.writingDays, state.pauses, plus);
  const start = weekStart(state, today);
  if (fc.goalIsAuto && state.deadline && !(fc.writingEnd >= start)) return null;
  const { at, left, each } = !fc.goalIsAuto || !state.deadline ? { at: start, left: leftOn(state, fc, start, today), each: fc.goalIsAuto ? 1 : fc.dailyGoal }
    : dueShare(state, fc, today);
  const last = state.deadline && fc.writingEnd < sunday ? fc.writingEnd : sunday;
  const goal = writtenDays(state, monday, addDays(at, -1)) + Math.min(left, each * count(at, last));
  const done = writtenDays(state, monday, today);
  const earlier = writtenDays(state, monday, addDays(today, -1));
  const share = Math.max(0.5, Math.round(each * 10) / 10);
  const open = Math.max(0, goal - earlier);
  return { goal: hundredth(goal), done: hundredth(done), left: hundredth(Math.max(0, goal - done)),
    today: worksOn(state, today) && open >= Math.min(0.25, left) && open > 0 ? Math.min(share, Math.max(0.1, Math.round(open * 10) / 10)) : 0 };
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
/** Une date estimée, dite avec la précision qu'elle a : « en 2030 », « fin 2028 », « en mai 2027 », « la semaine du 12 janvier ». */
export function roughDate(day, today) {
  const n = diffDays(today, day);
  const [y, m] = day.split('-').map(Number);
  if (n > 730) return `en ${y}`;
  if (n > 180) return `${m <= 4 ? 'début' : m <= 8 ? 'mi' : 'fin'}${m > 4 && m <= 8 ? '-' : ' '}${y}`;
  if (n > 42) return `en ${MONTHS[m - 1]}${String(y) !== today.slice(0, 4) ? ` ${y}` : ''}`;
  return `la semaine du ${sayDate(mondayOf(day), day)}`;
}

/* ------------------------------------------------------------
   FINIR À TEMPS — une date, un temps pour relire, des jours où l'on
   peut écrire : combien de pages par jour d'écriture ?
   state porte les réponses en cours (elles ne sont pas forcément
   enregistrées). Renvoie { is, end, proof, days, pages, perDay, tip } :
     is    'none' pas de date · 'past' date passée · 'empty' aucune page visée · 'done' tout est écrit
           'nodays' aucun jour d'écriture d'ici là · 'ok'
     tip   quand la journée est lourde, ce qui l'allégerait le plus simplement :
           { day, perDay } un jour de plus par semaine, sinon { margin, perDay } moins de temps pour relire
------------------------------------------------------------ */
export const MARGINS = [0, 1, 3, 7, 14, 21, 28, 42, 56];
export const STEEP = 3;           // pages par jour d'écriture : au-delà, la journée est lourde
export function duePlan(state, totals, today) {
  const at = extra => forecast({ ...state, dailyGoal: null, ...extra }, totals, today);
  const fc = at({});
  const out = { is: 'ok', end: fc.writingEnd, proof: fc.proof, days: fc.writingDaysLeft || 0, pages: fc.remaining, perDay: null, perWeek: fc.perWeek, tip: null };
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
     keep    { perWeek }            garder la date et les pages : le nombre qu'on lit déjà sur le tableau de bord
     later   { perWeek, deadline }  deux fois moins par semaine, et rendre plus tard, à la fin d'un mois
     fewer   { perWeek, total }     deux fois moins par semaine, et viser moins de pages
     real    pages par semaine écrites ces temps-ci (null : pas assez de recul) ; sure : elles viennent de ses dernières semaines
   later et fewer valent null quand ils ne soulageraient presque rien, ou mèneraient trop loin.
   totals.least : le plus petit objectif possible, chaque partie gardant au moins ce qu'elle contient.
------------------------------------------------------------ */
export function waysOut(state, totals, today) {
  const at = (over = {}, t = totals) => forecast({ ...state, dailyGoal: null, ...over }, t, today);
  const now = at();
  if (!state.deadline || !(now.perWritingDay > 0) || !(now.writingDaysLeft > 0)) return null;
  const real = hasOwnPace(now) ? now.velocity : null;
  const out = { keep: { perWeek: now.perWeek }, later: null, fewer: null, real, sure: knowsHabits(now) };
  // La moitié de l'effort, à la demi-page près ; jamais moins que ce qu'on écrit déjà
  const pace = Math.max(0.5, Math.round(now.perWeek) / 2, Math.ceil((real || 0) * 2) / 2);
  if (pace > now.perWeek * 0.8) return out;
  const day = pace / state.writingDays.length;
  const proof = state.marginSet && Number.isFinite(state.marginDays) ? state.marginDays : now.proof;
  const end = addDays(nthWritingDay(today, Math.ceil(now.remaining / day), state.writingDays, state.pauses, plusDays(state)), proof);
  const [y, m] = end.split('-').map(Number);
  const deadline = dayKey(new Date(y, m, 0));
  // Comme la fenêtre « Finir à temps » le proposera : une date nouvelle compte d'aujourd'hui, et le temps pour relire avec elle, sauf s'il a été réglé
  if (diffDays(today, deadline) < 3650) out.later = { deadline, perWeek: at({ deadline, deadlineMonth: true, dueFrom: today }).perWeek };
  const written = Math.max(0, now.total - now.remaining);
  const step = now.total >= 60 ? 5 : 1;
  const total = Math.round((written + day * now.writingDaysLeft) / step) * step;
  if (total >= Math.max(written + 1, totals.least || 0) && total <= now.total * 0.95) out.fewer = { total, perWeek: at({}, { ...totals, total }).perWeek };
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
const SIDE_PART = /^(bibliograph|references|sources\b|annexe|appendi|table des|sommaire|index\b|remerciement|acknowledg|resume\b|abstract|glossaire|liste des|sigles|abreviation|dedicace|avant propos|preface|notes\b)/;
/** Bibliographie, sommaire, annexes, remerciements… : une partie laissée de côté par défaut quand un document fait le plan. */
export const isSidePart = title => SIDE_PART.test(normalizeTitle(title));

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

/* ------------------------------------------------------------
   PLAN SAISI OU COLLÉ — une ligne par partie
   Sous-partie : ligne décalée, précédée d'une puce ou d'un tiret,
   ou numérotée à deux niveaux (« 1.2 … »).
   Objectif facultatif en fin de ligne : « (30) », « 30 p », « 30 pages ».
   Les pointillés et numéros de page d'une table des matières
   collée telle quelle sont ignorés. Un nombre après une tabulation
   est un numéro de page s'ils montent de ligne en ligne, et un
   objectif sinon (deux colonnes d'un tableur).
   Retourne [{ title, target, subs: [{ title, target }] }]
------------------------------------------------------------ */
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
  const out = [];
  let cur = null;
  for (const l of lines) {
    if (l.depth >= 3) continue; // « 1.1.1 » : trop fin pour le suivi
    const sub = !!cur && (l.depth === 2 || l.indent > base || (mixedBullets && l.bullet));
    if (sub) cur.subs.push({ title: l.title, target: l.target });
    else { cur = { title: l.title, target: l.target, subs: [] }; out.push(cur); }
  }
  return out;
}
