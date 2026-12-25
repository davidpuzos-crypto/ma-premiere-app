/* ============================================================
   SALONS — écrire à plusieurs, chacun chez soi, sur le même chrono
   Que des calculs : ni page, ni base, ni horloge (l'heure est toujours donnée). Testé dans tests/core.test.mjs.

   Un salon est une publication du fil comme une autre (étiquette « Séance ») : sa première phrase dit ce qu'il est,
   et son heure est celle du départ. Rien de neuf côté base, donc rien à changer dans les règles de sécurité, et une
   version plus ancienne du site montre simplement la phrase. Quatre phrases :
     « Salon d'écriture : 1 h, c'est parti. … »                  ouvert à l'instant
     « Salon d'écriture : 1 h, au rendez-vous de Marge Patiente. »  la séance d'un rendez-vous
     « Rendez-vous d'écriture : tous les jours à 9 h (Europe/Paris), pendant 1 h. … »  un rendez-vous de chaque semaine
     « Rendez-vous d'écriture : 2026-12-25 à 21 h 30 (Europe/Paris), pendant 30 min. … »  un rendez-vous d'un seul jour
   La date est écrite année, mois, jour : rangés par leur texte, les rendez-vous d'un seul jour se suivent dans l'ordre
   et précèdent ceux de chaque semaine. On demande donc ceux qui restent à venir sans relire les anciens.

   Y être, c'est y réagir : 'c' j'y suis (ou je viens, pour un rendez-vous), 'm' j'y ai écrit et je suis parti·e.
   La séance d'un rendez-vous a un identifiant que tout le monde calcule pareil : la première personne qui arrive la
   publie, les suivantes la trouvent. L'hôte n'a pas besoin d'être là.
============================================================ */
import { isDayKey, dayKey, frDate } from './core.js';
import { sayDays, fmtDuration, fmtHour } from './agenda.js';
import { ROOM_LENGTHS } from './chrono.js';

const MIN = 60000;
const DAY = 24 * 60 * MIN;
const NOW = 'Salon d\'écriture : ';
/** Tous les rendez-vous commencent par ces mots : c'est ainsi qu'on les retrouve dans le fil. */
export const RDV = 'Rendez-vous d\'écriture : ';
export const EARLY = 10 * MIN;           // on peut arriver dix minutes avant l'heure
export const LATE = 14 * MIN;            // et ouvrir la séance d'un rendez-vous jusqu'à quatorze minutes après
export const LONGEST = 125 * MIN;        // un salon commencé il y a plus longtemps est forcément terminé

const plain = t => t.replace(/\u00A0/g, ' ');
const lengthOf = said => ROOM_LENGTHS.find(m => plain(fmtDuration(m)) === said) || 0;
/** « du lundi au vendredi » → [1, 2, 3, 4, 5] : les 127 façons de choisir des jours, dites une fois pour toutes. */
let phrases = null;
function daysOf(said) {
  if (!phrases) {
    phrases = new Map();
    for (let mask = 1; mask < 128; mask++) {
      const days = [0, 1, 2, 3, 4, 5, 6].filter(d => mask & (1 << d));
      phrases.set(sayDays(days), days);
    }
  }
  return phrases.get(said) || null;
}
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Ce que publie « Ouvrir un salon ». */
export const callText = len => `${NOW}${plain(fmtDuration(len))}, c'est parti. Qui vient écrire ?`;
/** Ce que publie la première personne arrivée à un rendez-vous. */
export const sittingText = (len, host) => `${NOW}${plain(fmtDuration(len))}, au rendez-vous de ${host}.`;
/** Ce que publie « Proposer un rendez-vous ». on : un seul jour, 'AAAA-MM-JJ' ; sinon days. time : minutes depuis minuit, à l'heure de zone. */
export const rdvText = ({ on, days, time, len, zone }) =>
  `${RDV}${on || sayDays(days)} à ${plain(fmtHour(hhmm(time)))} (${zone}), pendant ${plain(fmtDuration(len))}. Qui vient ?`;

/**
 * Ce que dit une publication, si c'est un salon : { type: 'now', start, end, len, of } (of : l'hôte du rendez-vous,
 * ou '') ou { type: 'rdv', days, time, len, zone } (d'un seul jour : on: 'AAAA-MM-JJ', et days vide). null : une publication ordinaire.
 */
export function readRoom(post) {
  if (!post || post.tag !== 'seance') return null;
  const t = plain(post.text);
  let m = /^Salon d'écriture : ([^,]{2,8}), (?:c'est parti\.|au rendez-vous de (.{2,30})\.$)/.exec(t);
  if (m) {
    const len = lengthOf(m[1]);
    return len && post.at > 0 ? { type: 'now', start: post.at, end: post.at + len * MIN, len, of: m[2] || '' } : null;
  }
  m = /^Rendez-vous d'écriture : (.{4,90}) à (\d{1,2}) h(?: (\d{2}))? \(([A-Za-z0-9_+\-/]{2,40})\), pendant ([^.]{2,8})\./.exec(t);
  if (!m) return null;
  const on = isDayKey(m[1]) ? m[1] : '';
  const days = on ? [] : daysOf(m[1]);
  const time = Number(m[2]) * 60 + Number(m[3] || 0);
  const len = lengthOf(m[5]);
  if (!days || !len || Number(m[2]) > 23 || Number(m[3] || 0) > 59 || !isZone(m[4])) return null;
  return { type: 'rdv', ...(on ? { on } : {}), days, time, len, zone: m[4] };
}

/** La même chose, dite à qui la lit : sans le fuseau, qui ne sert qu'au calcul, et avec une date en toutes lettres. */
export const sayRoom = post => post.text.replace(/ \([A-Za-z0-9_+\-/]{2,40}\)(?=, pendant )/, '')
  .replace(/^(Rendez-vous d'écriture : )(\d{4}-\d{2}-\d{2})(?= à )/, (_, a, k) => `${a}le ${frDate(k, { weekday: 'long', day: 'numeric', month: 'long' })}`);

/* ---------- Les heures : un rendez-vous est à neuf heures chez son hôte, et à trois heures à Montréal ---------- */

const clocks = new Map();
function clockIn(zone) {
  if (!clocks.has(zone)) {
    let f = null;
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
    } catch { /* fuseau inconnu de cet appareil */ }
    clocks.set(zone, f);
  }
  return clocks.get(zone);
}
export const isZone = zone => !!clockIn(String(zone));
/** La date et l'heure d'un instant, là-bas, comptées comme si c'était l'heure universelle (en millisecondes). */
function wall(zone, ms) {
  const p = {};
  for (const { type, value } of clockIn(zone).formatToParts(new Date(ms))) p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
}
/** L'instant où il est « time » à minuit + time, ce jour-là, dans ce fuseau (day : minuit de ce jour, compté comme wall). */
function instant(zone, day, time) {
  const want = day + time * MIN;
  let t = want;
  // Deux corrections suffisent, même le jour où l'heure change
  for (let i = 0; i < 2; i++) t += want - wall(zone, t);
  return t;
}

/** Le début d'un rendez-vous d'un seul jour. */
const onceAt = r => instant(r.zone, Date.parse(`${r.on}T00:00:00Z`), r.time);

/** Les prochaines séances d'un rendez-vous, celle qui est en cours comprise : leurs heures de début (chaque semaine : dans les « within » jours qui viennent). */
export function sittings(r, now, n = 1, within = 16) {
  if (r.on) { const t = onceAt(r); return t + r.len * MIN > now ? [t] : []; }
  const out = [];
  const today = Math.floor(wall(r.zone, now) / DAY) * DAY;
  for (let i = -1; i < within && out.length < n; i++) {
    const day = today + i * DAY;
    if (!r.days.includes(new Date(day).getUTCDay())) continue;
    const start = instant(r.zone, day, r.time);
    if (start + r.len * MIN > now) out.push(start);
  }
  return out;
}

/** Le rendez-vous à l'heure de qui le lit : { days, time: 'HH:MM' }, d'après les sept prochains jours ; d'un seul jour : on, 'AAAA-MM-JJ'. */
export function atMyTime(r, now) {
  if (r.on) { const d = new Date(onceAt(r)); return { on: dayKey(d), days: [], time: hhmm(d.getHours() * 60 + d.getMinutes()) }; }
  const next = sittings(r, now, 7).filter(t => t < now + 7 * DAY + r.len * MIN);
  const days = [...new Set(next.map(t => new Date(t).getDay()))].sort();
  const first = new Date(next[0]);
  return { days, time: hhmm(first.getHours() * 60 + first.getMinutes()) };
}

/**
 * Où en est un rendez-vous : { start, state } de sa prochaine séance.
 *   'far' plus tard   'soon' dans dix minutes ou moins   'open' commencée, on peut encore l'ouvrir   'late' commencée sans
 *   qu'on puisse encore l'ouvrir (on la rejoint seulement si quelqu'un l'a fait)   'past' d'un seul jour, et ce jour est passé
 */
export function rdvNow(r, now) {
  const start = r.on ? onceAt(r) : sittings(r, now)[0];
  if (r.on && now >= start + r.len * MIN) return { start, state: 'past' };
  return { start, state: now < start - EARLY ? 'far' : now < start ? 'soon' : now < start + LATE ? 'open' : 'late' };
}

/* ---------- Qui est là ---------- */

/** Les personnes présentes (ou inscrites, pour un rendez-vous), l'hôte d'abord. L'hôte en est tant qu'il ou elle n'est pas parti·e. */
export function present(post) {
  const out = post.here.filter(u => u !== post.uid);
  if (!post.went.includes(post.uid)) out.unshift(post.uid);
  return out;
}
/** Combien de personnes ont écrit dans ce salon, parties ou restées. */
export const wroteIn = post => new Set([post.uid, ...post.here, ...post.went]).size;

/** Un salon terminé où personne n'est venu, un rendez-vous d'un seul jour qui est passé : si rien ne s'y est dit, le fil l'oublie. */
export const forgotten = (post, now) => !!post.room && !post.replies
  && (post.room.type === 'now' ? now >= post.room.end && wroteIn(post) < 2 : rdvNow(post.room, now).state === 'past');
