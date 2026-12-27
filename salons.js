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
   publie, les suivantes la trouvent. L'hôte n'a pas besoin d'être là. Passé quatorze minutes, les règles n'acceptent
   plus cet identifiant : qui arrive en retard ouvre un salon à l'heure qu'il est, avec la même phrase, et c'est elle
   qui le fait retrouver (voir lateFor).
============================================================ */
import { isDayKey, dayKey, parseDay, addDays, frDate } from './core.js';
import { sayDays, fmtDuration, fmtHour } from './agenda.js';
import { ROOM_LENGTHS, ROOM_CHOICES } from './chrono.js';

const MIN = 60000;
const DAY = 24 * 60 * MIN;
const NOW = 'Salon d\'écriture : ';
/** Tous les rendez-vous commencent par ces mots : c'est ainsi qu'on les retrouve dans le fil. */
export const RDV = 'Rendez-vous d\'écriture : ';
export const EARLY = 10 * MIN;           // on peut arriver dix minutes avant l'heure
export const LATE = 14 * MIN;            // et ouvrir la séance d'un rendez-vous jusqu'à quatorze minutes après
export const GONE = 12 * MIN;            // sans signe de vie depuis douze minutes, on n'est plus affiché·e parmi les personnes présentes
export const WORTH = 15 * MIN;           // un salon où il reste moins que cela ne se propose plus : autant en ouvrir un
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
 *   'far' plus tard   'soon' dans dix minutes ou moins   'open' commencée, on peut encore l'ouvrir   'late' commencée depuis
 *   quatorze minutes ou plus : on la rejoint, ou l'on en ouvre une plus courte (voir lateLen)   'past' d'un seul jour, et ce jour est passé
 */
export function rdvNow(r, now) {
  const start = r.on ? onceAt(r) : sittings(r, now)[0];
  if (r.on && now >= start + r.len * MIN) return { start, state: 'past' };
  return { start, state: now < start - EARLY ? 'far' : now < start ? 'soon' : now < start + LATE ? 'open' : 'late' };
}

/** Les rendez-vous qui ont lieu ce jour-là (day : 'AAAA-MM-JJ', à l'heure de cet appareil), dans l'ordre : [{ p, start }]. */
export function rdvsOn(rdvs, day) {
  const a = +parseDay(day), z = +parseDay(addDays(day, 1));
  return rdvs.flatMap(p => sittings(p.room, a, 2).filter(t => t >= a && t < z).map(start => ({ p, start }))).sort((x, y) => x.start - y.start);
}

/* ---------- En retard : personne n'a ouvert la séance ---------- */

/** Pour combien de temps on peut encore la commencer : la plus longue durée proposée qui finit à l'heure prévue, trente minutes au moins. */
export const lateLen = (r, start, now) => ROOM_CHOICES.filter(m => now + m * MIN <= start + r.len * MIN).pop() || ROOM_CHOICES[0];
/** Le salon que quelqu'un a ouvert en retard pour cette séance (start) du rendez-vous p, s'il est dans la liste. */
export const lateFor = (rooms, p, start) => rooms.find(x => x.room.of === p.name && x.room.start > start && x.room.start < start + p.room.len * MIN) || null;

/* ---------- Qui est là ---------- */

/**
 * Les personnes présentes (ou inscrites, pour un rendez-vous), l'hôte d'abord. L'hôte en est tant qu'il ou elle n'est pas parti·e.
 * lines : leurs signes de vie, quand on les a lus ({ identifiant: { at } }). Une page fermée n'en donne plus : au bout de GONE,
 * la personne n'est plus dans la liste. Sans signe, ou avec un signe d'avant la séance, on s'en tient à sa réaction.
 */
export function present(post, lines = null, now = 0) {
  const out = post.here.filter(u => u !== post.uid);
  if (!post.went.includes(post.uid)) out.unshift(post.uid);
  const silent = l => !!l && l.at >= post.room.start - EARLY && now - l.at >= GONE;
  return lines ? out.filter(u => !silent(lines[u])) : out;
}
/** Tous les combien donner signe de vie, à n personnes : jamais plus d'une fois toutes les cinq minutes, et moins souvent à beaucoup (chaque signe est lu par toutes). */
export const signEvery = n => Math.min(10, Math.max(5, n)) * MIN;
/** Combien de personnes ont écrit dans ce salon, parties ou restées. */
export const wroteIn = post => new Set([post.uid, ...post.here, ...post.went]).size;

/** Un salon terminé où personne n'est venu, un rendez-vous d'un seul jour qui est passé : si rien ne s'y est dit, le fil l'oublie. */
export const forgotten = (post, now) => !!post.room && !post.replies
  && (post.room.type === 'now' ? now >= post.room.end && wroteIn(post) < 2 : rdvNow(post.room, now).state === 'past');

/* ---------- Ce que l'on se donne à écrire, ce que l'on a écrit ---------- */

/** Les objectifs proposés d'un geste ; on peut aussi écrire le sien. */
export const GOALS = ['Une page', 'Un paragraphe', 'Relire'];
/** Le rappel de l'objectif, à la fin : « Vous vouliez écrire une page. » Le sien peut être vaste (« Ma thèse ») : on demande où l'on en est, pas si c'est fini. */
export const sayGoal = b => (b === 'Relire' ? 'Vous vouliez relire.' : GOALS.includes(b) ? `Vous vouliez écrire ${b.toLowerCase()}.` : `« ${b.replace(/[.\s]+$/, '')} » : où en êtes-vous ?`);
/** « 1 page », « 1,5 page », « 4 pages ». */
export const sayPages = n => { const v = Math.round(n * 10) / 10; return `${String(v).replace('.', ',')}\u00A0${v >= 2 ? 'pages' : 'page'}`; };
const COUNT = ['', '', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
/**
 * « À trois, 4 pages notées. » : ce que donnent ensemble les personnes qui ont dit leur temps (mn, en minutes) et leurs
 * pages (p). '' s'il n'y en a pas deux, ou si aucune page n'est notée : un total ne se devine pas.
 */
export function sayTally(lines) {
  const who = lines.filter(l => l.mn > 0);
  const pages = Math.round(who.reduce((n, l) => n + (l.p > 0 ? l.p : 0), 0) * 10) / 10;
  return who.length > 1 && pages > 0 ? `À ${COUNT[who.length] || who.length}, ${sayPages(pages)} ${pages >= 2 ? 'notées' : 'notée'}.` : '';
}

/* ---------- Inviter, continuer ---------- */

const SPAN = { 30: 'une demi-heure', 60: 'une heure', 120: 'deux heures' };
/** « ce soir à 20 h 30, pendant une heure » : le moment d'une invitation. */
export const sayMoment = (when, len) => `${when}, pendant ${SPAN[len] || fmtDuration(len)}`;
/** Ce que l'on envoie pour inviter ; le lien suit. when : « maintenant, jusqu'à 21 h 30 », ou voir sayMoment. */
export const inviteText = when => `J'écris ${when}, chaque personne sur son texte, sans micro. Qui vient ?`;

/**
 * La suite, quand un salon est fini : une seule, la plus logique. met : les personnes avec qui l'on vient d'écrire ;
 * open : les salons ouverts ailleurs ; rdvs : les rendez-vous ; me : mon identifiant.
 *   { what: 'join', p }          l'une d'elles continue dans un autre salon
 *   { what: 'come', p, start }   un rendez-vous dans la semaine, où l'on n'est pas inscrit·e
 *   { what: 'plan' }             on était plusieurs, et rien n'est prévu : demain, à la même heure
 *   { what: 'more', start }      encore trente minutes ; start : mon prochain rendez-vous, s'il est dans la semaine (sinon 0)
 */
export function whatNext({ met, open, rdvs, me, now }) {
  const on = open.find(p => p.room.end - now >= WORTH && present(p).some(u => met.includes(u)));
  if (on) return { what: 'join', p: on };
  const week = rdvs.map(p => ({ p, ...rdvNow(p.room, now) })).filter(x => x.state !== 'late' && x.state !== 'past' && x.start - now < 7 * DAY).sort((a, b) => a.start - b.start);
  const mine = week.find(x => x.p.uid === me || x.p.here.includes(me));
  if (mine) return { what: 'more', start: mine.start };
  if (week.length) return { what: 'come', p: week[0].p, start: week[0].start };
  return met.length ? { what: 'plan' } : { what: 'more', start: 0 };
}
