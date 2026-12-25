/* ============================================================
   CHRONO — le défi du jour : écrire tant de minutes
   Que des calculs : ni page, ni base, ni horloge (l'heure est toujours donnée). Testé dans tests/core.test.mjs.

   Une seule vérité : le temps d'écriture de la journée, state.time[jour] (voir live.js). L'éditeur et le suivi des
   Google Docs le remplissent tout seuls ; le chrono y ajoute ses moments. Comme c'est une réunion d'intervalles,
   écrire dans l'éditeur pendant que le chrono tourne ne compte pas deux fois.

   Le chrono en cours (state.chrono) tient en quelques repères, pas en secondes : fermer la page, changer d'appareil
   ou perdre le réseau ne le dérègle pas. { day, at, off, goal, from, where, work, rest, dev }
     day    le jour auquel il compte (celui où il a été lancé : passé minuit, il continue de compter pour lui)
     at     depuis quand il tourne, en millisecondes (0 : en pause)
     off    depuis quand il est en pause (0 : il tourne)
     goal   le temps visé pour la journée, en secondes
     from   ce qui était déjà écrit ce jour-là, quand on part pour une durée à soi : le compte montré part alors de zéro
     where  'ici' (l'éditeur du Journal) ou 'ailleurs' (son propre logiciel)
     work, rest   une pause de rest minutes toutes les work minutes (0 : on se met en pause quand on veut)
     dev    l'appareil qui l'a lancé
     room   le salon où l'on écrit avec d'autres, s'il y en a un : { id, name, start, len }. Le chrono est alors commun :
            il ne se met pas en pause, et ses étapes se calculent toutes depuis l'heure de début (voir roomClock)
============================================================ */
import { isDayKey, parseDay, addDays, dayKey, sessionOn, weekday, mondayOf, isExcusedDay, isActiveDay, workedOn, clamp } from './core.js';
import { timeAdd, timeTotal, DAY_MAX } from './live.js';

export const DAILY_CHOICES = [10, 15, 30, 45, 60, 120];
export const WORK_CHOICES = [25, 30, 45, 50, 60, 90];
export const REST_CHOICES = [5, 10, 15, 20];
export const MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 365];
export const ROOM_LENGTHS = [25, 30, 40, 60, 120];  // ce qu'un salon peut durer, en minutes
export const ROOM_CHOICES = [30, 40, 60, 120];      // ce que l'on propose (les salons de vingt-cinq minutes d'avant se lisent toujours)
const MIN = 60000;
const PART = 25;                         // à plusieurs, on écrit vingt-cinq minutes, puis on souffle cinq minutes (Pomodoro)
const BREATH = 5;
const MAX_WON = 800;                     // un peu plus de deux ans de jours réussis
const FORGOTTEN = 3 * 60 * MIN;          // un chrono laissé en pause trois heures est rangé
const AWAY = 10 * MIN;                   // page fermée plus de dix minutes : on n'écrivait plus ici

const oneOf = (v, list, no = 0) => (list.includes(Math.round(Number(v))) ? Math.round(Number(v)) : no);

/** La durée d'un salon proposée d'office : de quoi réussir son défi du jour (minutes ; 0 : pas de défi). */
export const roomFor = minutes => ROOM_CHOICES.find(m => m >= minutes) || ROOM_CHOICES[ROOM_CHOICES.length - 1];

/** Le défi quotidien, remis d'aplomb. won : les jours réussis, dans l'ordre. */
export function cleanDaily(d) {
  const x = d && typeof d === 'object' && !Array.isArray(d) ? d : {};
  const work = oneOf(x.work, WORK_CHOICES);
  return {
    on: x.on === true,
    since: isDayKey(x.since) ? x.since : '',
    where: x.where === 'ailleurs' ? 'ailleurs' : x.where === 'ici' ? 'ici' : '',
    work,
    rest: work ? oneOf(x.rest, REST_CHOICES, 5) : 0,
    sound: x.sound !== false,
    won: [...new Set((Array.isArray(x.won) ? x.won : []).filter(isDayKey))].sort().slice(-MAX_WON),
  };
}

/** Le chrono en cours, ou null s'il n'y en a pas (ou s'il est illisible). */
export function cleanChrono(c) {
  if (!c || typeof c !== 'object' || !isDayKey(c.day)) return null;
  const at = Math.max(0, Math.round(Number(c.at)) || 0);
  const off = at ? 0 : Math.max(0, Math.round(Number(c.off)) || 0);
  const goal = Math.round(Number(c.goal));
  if ((!at && !off) || !Number.isFinite(goal) || goal <= 0) return null;
  const room = cleanRoom(c.room);
  if (c.room && (!room || !at)) return null;              // un salon illisible n'est pas un chrono ordinaire
  const work = room ? 0 : oneOf(c.work, WORK_CHOICES);
  const from = Math.max(0, Math.round(Number(c.from)) || 0);
  return {
    day: c.day, at, off, goal: clamp(goal, 60, DAY_MAX), from: from < goal ? from : 0, where: c.where === 'ailleurs' ? 'ailleurs' : 'ici',
    work, rest: work ? oneOf(c.rest, REST_CHOICES, 5) : 0, dev: String(c.dev || '').slice(0, 40),
    ...(room ? { room } : {}),
  };
}

/** Le salon du chrono, ou null : { id (sa publication), name (qui l'a ouvert), start (ms), len (minutes) }. */
function cleanRoom(r) {
  if (!r || typeof r !== 'object') return null;
  const start = Math.round(Number(r.start));
  const len = r.half === r.id ? 30 : oneOf(r.len, ROOM_LENGTHS);
  if (!/^\d{13}-[a-z0-9]{8}$/.test(String(r.id)) || !(start > 0) || !len) return null;
  return { id: String(r.id), name: String(r.name || '').slice(0, 30), start, len };
}

/**
 * Le chrono tel qu'il s'enregistre. Un appareil resté en 6.4 ne connaît pas les salons de trente minutes : il croirait le
 * chrono illisible, et l'effacerait partout. Il y lit donc vingt-cinq minutes, et half dit de quel salon elles sont trente.
 */
export const packChrono = c => (c && c.room ? { ...c, room: { ...c.room, len: c.room.len === 30 ? 25 : c.room.len, half: c.room.len === 30 ? c.room.id : '' } } : c);

/** Les moments où l'on écrit dans un salon. Une heure et plus : cinq minutes de pause toutes les vingt-cinq ; la dernière partie va jusqu'au bout. */
export function roomSpans({ start, len }) {
  const end = start + len * MIN;
  if (len < 2 * (PART + BREATH)) return [[start, end]];
  const out = [];
  for (let t = start; t < end; t += (PART + BREATH) * MIN) out.push([t, end - t > (PART + BREATH) * MIN ? t + PART * MIN : end]);
  return out;
}

/**
 * Où en est un salon, pour tout le monde pareil : { phase, since, until }.
 *   'wait' pas encore commencé   'work' on écrit   'rest' on souffle   'done' terminé
 */
export function roomClock(room, now) {
  if (now < room.start) return { phase: 'wait', since: 0, until: room.start };
  let last = room.start;
  for (const [a, b] of roomSpans(room)) {
    if (now < a) return { phase: 'rest', since: last, until: a };
    if (now < b) return { phase: 'work', since: a, until: b };
    last = b;
  }
  return { phase: 'done', since: last, until: 0 };
}

const midnight = k => parseDay(k).getTime();

/** La journée de ce chrono est finie : il ne peut plus compter pour elle. */
export const dayOver = (c, now) => now >= midnight(c.day) + DAY_MAX * 1000;

/** Minutes visées ce jour-là : celles de sa séance, sinon la durée habituelle. */
export const goalOf = (state, k) => (sessionOn(state, k) || { minutes: state.sessionMinutes }).minutes;

/** Les moments d'écriture depuis que le chrono tourne, jusqu'à « until » : [[a, b], …], pauses prévues retirées. */
export function spansOf(c, until) {
  if (!c || !c.at) return [];
  const end = Math.min(until, midnight(c.day) + DAY_MAX * 1000);
  if (end <= c.at) return [];
  if (c.room) return roomSpans(c.room).map(([a, b]) => [Math.max(a, c.at), Math.min(b, end)]).filter(([a, b]) => b > a);
  if (!c.work) return [[c.at, end]];
  const out = [];
  for (let t = c.at; t < end && out.length < 200; t += (c.work + c.rest) * MIN) out.push([t, Math.min(end, t + c.work * MIN)]);
  return out;
}

/** Le temps écrit dans ce salon, jusqu'à « until » : en secondes, pauses retirées. */
export const roomSecs = (c, until) => Math.round(spansOf(c, until).reduce((n, [a, b]) => n + b - a, 0) / 1000);

/** Le temps de la journée du chrono, tel qu'il sera noté si on l'arrête à « until ». */
export function settled(state, c, until) {
  const base = midnight(c.day);
  return spansOf(c, until).reduce((list, [a, b]) => timeAdd(list, (a - base) / 1000, (b - base) / 1000), (state.time && state.time[c.day]) || []);
}

/** À quel instant la journée atteint le temps visé, si le chrono continue ainsi. Infinity : jamais avant la fin de la journée. */
export function reachedAt(state, c) {
  if (!c || !c.at) return Infinity;
  const total = t => timeTotal(settled(state, c, t));
  if (total(c.at) >= c.goal) return c.at;
  let hi = midnight(c.day) + DAY_MAX * 1000;
  if (total(hi) < c.goal) return Infinity;
  let lo = c.at;
  while (hi - lo > 500) { const m = (lo + hi) / 2; if (total(m) >= c.goal) hi = m; else lo = m; }
  return Math.ceil(hi / 1000) * 1000;
}

/**
 * Où l'on en est, maintenant.
 *   phase : 'off'   pas de chrono          'work'  il tourne          'rest'  pause prévue
 *           'pause' mis en pause à la main 'done'  temps visé atteint 'over'  la journée est finie, il s'arrête là
 *           dans un salon : 'wait' il n'a pas commencé, puis 'work', 'rest' et 'done' suivent son horloge à lui
 *   secs  : temps d'écriture de la journée, en secondes ; goal : temps visé, en secondes ; from : ce dont le compte montré part
 *   since : début de la phase ; until : sa fin prévue (0 si on ne sait pas)
 */
export function clockOf(state, now, today = dayKey(new Date(now))) {
  const c = state.chrono;
  if (!c) return { phase: 'off', day: today, secs: timeTotal(state.time && state.time[today]), goal: goalOf(state, today) * 60, from: 0, since: 0, until: 0 };
  const base = { day: c.day, goal: c.goal, from: c.from || 0, where: c.where };
  if (!c.at) return { ...base, phase: 'pause', secs: timeTotal(state.time && state.time[c.day]), since: c.off, until: 0 };
  if (c.room) return { ...base, room: c.room, ...roomClock(c.room, now), secs: timeTotal(settled(state, c, now)) };
  const done = reachedAt(state, c);
  const end = midnight(c.day) + DAY_MAX * 1000;
  if (now >= done) return { ...base, phase: 'done', secs: Math.max(c.goal, timeTotal(settled(state, c, done))), since: done, until: 0 };
  if (now >= end) return { ...base, phase: 'over', secs: timeTotal(settled(state, c, end)), since: end, until: 0 };
  const secs = timeTotal(settled(state, c, now));
  if (c.work) {
    const cycle = (c.work + c.rest) * MIN;
    const n = Math.floor(Math.max(0, now - c.at) / cycle);
    const start = c.at + n * cycle;
    const rest = start + c.work * MIN;
    if (now >= rest) return { ...base, phase: 'rest', secs, since: rest, until: start + cycle };
    return { ...base, phase: 'work', secs, since: start, until: Math.min(done, rest) };
  }
  return { ...base, phase: 'work', secs, since: c.at, until: Math.min(done, end) };
}

/** Temps d'écriture d'un jour, en secondes, chrono en cours compris. */
export function secondsOn(state, k, now) {
  const c = state.chrono;
  if (c && c.at && c.day === k) return clockOf(state, now).secs;
  return timeTotal(state.time && state.time[k]);
}

/**
 * Un chrono retrouvé en ouvrant la page : que faut-il en faire ? seen : dernier signe de vie de la page sur cet
 * appareil (0 : inconnu). Rend { act, at } :
 *   'keep'   rien, il continue     'pause'  la page était fermée depuis « at » : on n'écrivait plus ici
 *   'close'  oublié en pause : on le range, le temps déjà noté reste
 */
export function wakeUp(c, now, seen, dev) {
  if (!c || c.room) return { act: 'keep', at: 0 };        // un salon va à son terme : on y écrit aussi dans son logiciel, téléphone posé
  if (!c.at) return now - c.off > FORGOTTEN ? { act: 'close', at: c.off } : { act: 'keep', at: 0 };
  if (c.where === 'ici' && c.dev === dev && seen > c.at && now - seen > AWAY) return { act: 'pause', at: seen };
  return { act: 'keep', at: 0 };
}

/**
 * À quel jour compte un moment d'écriture [a, b] (millisecondes) : [[jour, début, fin], …], en secondes depuis
 * minuit de ce jour. À cheval sur minuit, il est partagé, sauf si un chrono lancé la veille tourne encore : la
 * soirée reste alors d'un seul tenant.
 */
export function daysOf(a, b, chrono) {
  const out = [];
  for (let from = a; from < b;) {
    const d = new Date(from);
    const k = dayKey(d);
    const start = midnight(k);
    const to = Math.min(b, midnight(addDays(k, 1)));
    const eve = chrono && chrono.day === addDays(k, -1) ? midnight(chrono.day) : 0;
    if (eve && (to - eve) / 1000 <= DAY_MAX) out.push([chrono.day, (from - eve) / 1000, (to - eve) / 1000]);
    else out.push([k, (from - start) / 1000, (to - start) / 1000]);
    from = to;
  }
  return out;
}

/**
 * Les sept jours de la semaine : ce que montre la rangée du défi.
 *   'won' réussi   'part' commencé (ratio)   'plan' prévu   'free' pas d'écriture ce jour-là   'off' joker ou pause   'none' passé, rien
 *   'did' un jour d'écriture sans chrono, ou plus court que prévu : il compte dans la série, et se voit donc rempli
 */
export function weekOf(state, today, now) {
  const first = mondayOf(today);
  const won = new Set(state.daily.won);
  return Array.from({ length: 7 }, (_, i) => {
    const k = addDays(first, i);
    const secs = secondsOn(state, k, now);
    const goal = goalOf(state, k) * 60;
    const planned = !!sessionOn(state, k);
    const s = won.has(k) ? 'won' : secs >= 60 && (k === today || !(workedOn(state, k) > 0)) ? 'part'
      : isActiveDay(state, k) ? 'did'
      : isExcusedDay(state, k) ? 'off'
      : k >= today ? (planned ? 'plan' : 'free') : planned && state.daily.since && k >= state.daily.since ? 'none' : 'free';
    return { k, wd: weekday(k), today: k === today, state: s, secs, ratio: s === 'won' ? 1 : Math.min(0.94, secs / goal) };
  });
}

/** Le prochain palier de la série, et ce qu'il reste. */
export function nextMilestone(count) {
  const at = MILESTONES.find(n => n > count) || (Math.floor(count / 365) + 1) * 365;
  return { at, left: at - count };
}

/** « 35:12 », « 1:05:12 ». */
export function fmtClock(secs) {
  const s = Math.max(0, Math.floor(secs));
  const h = Math.floor(s / 3600);
  const p = n => String(n).padStart(2, '0');
  return h ? `${h}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}` : `${Math.floor(s / 60)}:${p(s % 60)}`;
}
