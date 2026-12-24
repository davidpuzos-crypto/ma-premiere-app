/* ============================================================
   SALONS — écrire à plusieurs, chacun chez soi, sur le même chrono
   Que des calculs : ni page, ni base, ni horloge (l'heure est toujours donnée). Testé dans tests/core.test.mjs.

   Un salon est une publication du fil comme une autre (étiquette « Séance ») : sa première phrase dit ce qu'il est,
   et son heure est celle du départ. Rien de neuf côté base, donc rien à changer dans les règles de sécurité, et une
   version plus ancienne du site montre simplement la phrase. Trois phrases :
     « Salon d'écriture : 1 h, c'est parti. … »                  ouvert à l'instant
     « Salon d'écriture : 1 h, au rendez-vous de Marge Patiente. »  la séance d'un rendez-vous régulier
     « Rendez-vous d'écriture : tous les jours à 9 h (Europe/Paris), pendant 1 h. … »  le rendez-vous lui-même

   Y être, c'est y réagir : 'c' j'y suis (ou je viens, pour un rendez-vous), 'm' j'y ai écrit et je suis parti·e.
   La séance d'un rendez-vous a un identifiant que tout le monde calcule pareil : la première personne qui arrive la
   publie, les suivantes la trouvent. L'hôte n'a pas besoin d'être là.
============================================================ */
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
/** Ce que publie « Proposer un rendez-vous ». time : minutes depuis minuit, à l'heure de zone. */
export const rdvText = ({ days, time, len, zone }) =>
  `${RDV}${sayDays(days)} à ${plain(fmtHour(hhmm(time)))} (${zone}), pendant ${plain(fmtDuration(len))}. Qui vient ?`;

/**
 * Ce que dit une publication, si c'est un salon : { type: 'now', start, end, len, of } (of : l'hôte du rendez-vous,
 * ou '') ou { type: 'rdv', days, time, len, zone }. null : une publication ordinaire.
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
  const days = daysOf(m[1]);
  const time = Number(m[2]) * 60 + Number(m[3] || 0);
  const len = lengthOf(m[5]);
  if (!days || !len || Number(m[2]) > 23 || Number(m[3] || 0) > 59 || !isZone(m[4])) return null;
  return { type: 'rdv', days, time, len, zone: m[4] };
}

/** La même chose, dite à qui la lit : sans le fuseau, qui ne sert qu'au calcul. */
export const sayRoom = post => post.text.replace(/ \([A-Za-z0-9_+\-/]{2,40}\)(?=, pendant )/, '');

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

/** Les prochaines séances d'un rendez-vous, celle qui est en cours comprise : leurs heures de début. */
export function sittings(r, now, n = 1) {
  const out = [];
  const today = Math.floor(wall(r.zone, now) / DAY) * DAY;
  for (let i = -1; i < 16 && out.length < n; i++) {
    const day = today + i * DAY;
    if (!r.days.includes(new Date(day).getUTCDay())) continue;
    const start = instant(r.zone, day, r.time);
    if (start + r.len * MIN > now) out.push(start);
  }
  return out;
}

/** Le rendez-vous à l'heure de qui le lit : { days, time: 'HH:MM' }, d'après les sept prochains jours. */
export function atMyTime(r, now) {
  const next = sittings(r, now, 7).filter(t => t < now + 7 * DAY + r.len * MIN);
  const days = [...new Set(next.map(t => new Date(t).getDay()))].sort();
  const first = new Date(next[0]);
  return { days, time: hhmm(first.getHours() * 60 + first.getMinutes()) };
}

/**
 * Où en est un rendez-vous : { start, state } de sa prochaine séance.
 *   'far' plus tard   'soon' dans dix minutes ou moins   'open' commencée, on peut encore l'ouvrir   'late' commencée sans
 *   qu'on puisse encore l'ouvrir (on la rejoint seulement si quelqu'un l'a fait)
 */
export function rdvNow(r, now) {
  const start = sittings(r, now)[0];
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

/** Un salon terminé où personne n'est venu et où rien ne s'est dit : le fil l'oublie. */
export const forgotten = (post, now) => !!post.room && post.room.type === 'now' && now >= post.room.end && wroteIn(post) < 2 && !post.replies;
