/* ============================================================
   HUMOUR — quelle phrase, pour qui, et quel jour.
   Les textes sont dans phrases.js, rangés par type d'écrit et par étape ; ce module choisit.

   Quatre règles :
   · on ne parle de soutenance qu'à qui en aura une : chaque type d'écrit a ses phrases ;
   · on ne dit pas la même chose à la première page et à la dernière : chaque étape a les siennes ;
   · une phrase ne revient qu'une fois les autres passées (voir deck) ;
   · pas de plaisanterie à côté d'un retard, d'une date passée, ni au retour d'une absence : on encourage, ou l'on se tait.

   Ce qui se partage est le même pour toutes les personnes qui écrivent la même chose et en sont
   au même point : la note du jour, la grille de bingo de la semaine.
   Module pur : aucun accès à la page.
============================================================ */
import { workOf, wordsFor } from './work.js';
import { NOTES, CAPTIONS, DAY_LINES, MILESTONES, PLAIN_MILESTONES, STREAKS, PROGNOSIS, GHOSTS, BINGO, GRADE_STEPS, GRADES, IDEAS, PSEUDONYMS, RANKS } from './phrases.js';

/* ============================================================
   À QUI L'ON PARLE, ET OÙ CETTE PERSONNE EN EST
============================================================ */
let work = 'these';
let moment = { stage: 'depart', back: false, soon: false, hard: false };

export function setWorkType(t) { work = workOf(t); }

export const STAGES = ['depart', 'debut', 'milieu', 'fin', 'relecture'];
/** L'étape, d'après les pages écrites et visées, telles qu'elles se lisent à l'écran : « 80 pages sur 80 », tout est écrit. */
export function stageOf(written, total) {
  if (!(written > 0)) return 'depart';
  if (!(total > 0)) return 'debut';
  if (Math.round(written * 10) >= Math.round(total * 10)) return 'relecture';
  const part = written / total;
  return part >= 0.75 ? 'fin' : part >= 0.25 ? 'milieu' : 'debut';
}
/** back : plus une page depuis une semaine ; soon : l'échéance est dans les trois semaines ; hard : il y a du retard, ou la date est passée. */
export function setMoment({ stage = 'depart', back = false, soon = false, hard = false } = {}) {
  moment = { stage: STAGES.includes(stage) ? stage : 'depart', back: !!back, soon: !!soon, hard: !!hard };
}
export const stageNow = () => moment.stage;

/** Ce qui convient à une étape sans lui être réservé (voir l'en-tête de phrases.js). */
const lasting = stage => ['toujours', ...(stage === 'relecture' ? [] : ['ecriture']), ...(stage === 'depart' ? [] : ['texte'])];
const pick = (shelf, when) => when.flatMap(w => (shelf && shelf[w]) || []);
/** Les phrases d'un recueil : celles de tout le monde, puis celles du type d'écrit, aux moments demandés. */
const from = (book, type, ...when) => pick(book.tous, when).concat(pick(book[workOf(type)], when));

/**
 * Espaces insécables à la française : jamais de « ? », de « : » ni de guillemet fermant
 * seul en début de ligne, jamais de « 10 » séparé de son « h ».
 */
export function typo(text) {
  return String(text || '')
    .replace(/« /g, '«\u00A0')
    .replace(/ »/g, '\u00A0»')
    .replace(/ ([?!:;])/g, '\u00A0$1')
    .replace(/(\d) (h|p\.|%|cm|signes)(?![A-Za-zÀ-ÿ])/g, '$1\u00A0$2')
    .replace(/(\d|1er) (janv|févr|mars|avr|mai|juin|juil|août|sept|oct|nov|déc)/g, '$1\u00A0$2')
    .replace(/(janv|févr|avr|juil|sept|oct|nov|déc)\.\.(?!\.)/g, '$1.')            // « le 28 déc. » en fin de phrase : un seul point
    .replace(/n° /g, 'n°\u00A0');
}
/** « d'Inès », « de Hugo ». Yves s'élide, Yasmine non ; devant un H on garde « de », rien dans le prénom ne dit s'il s'élide. */
export const sayOf = name => (/^(?:[aeiouœæ]|y(?![aeiou]))/i.test(name.normalize('NFD')) ? `d'${name}` : `de ${name}`);

/* ============================================================
   LE TIRAGE — au hasard, mais sans se répéter
============================================================ */
function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
/** Une liste battue comme un jeu de cartes, toujours dans le même ordre pour une même graine : tout y passe avant qu'une phrase revienne. */
function deck(list, seed) {
  const out = list.slice();
  let s = hash(seed) || 1;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}
const at = (list, n) => list[((n % list.length) + list.length) % list.length];
/** Le rang d'un jour ('AAAA-MM-JJ') : deux jours qui se suivent ont deux nombres qui se suivent. */
const dayNumber = k => Math.round(Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10)) / 86400000);

/** « Une autre » : on part d'une phrase au hasard, puis on tourne les pages dans l'ordre du jeu battu. */
function browser() {
  let of = '';
  let i = 0;
  return (list, seed) => {
    if (seed !== of) { of = seed; i = Math.floor(Math.random() * list.length); } else i += 1;
    return at(deck(list, seed), i);
  };
}
const turnNote = browser();
const turnCaption = browser();

/* ============================================================
   LA NOTE DE BAS DE PAGE
============================================================ */
/** Les notes d'un moment : { now } celles de l'étape (ou du retour, ou celles qui encouragent), { always } les autres qui conviennent, s'il y en a. */
export function notesFor({ type = work, stage = moment.stage, back = moment.back, soon = moment.soon, hard = moment.hard } = {}) {
  if (back || hard) return { now: from(NOTES, type, back ? 'retour' : 'courage'), always: [] };
  return {
    now: from(NOTES, type, stage, ...(soon && stage !== 'relecture' ? ['bientot'] : [])),
    always: from(NOTES, type, ...lasting(stage)),
  };
}
/** Ce dont dépend la note du jour, en un mot : s'il change, elle change. */
export const noteKey = () => ['note', work, moment.back ? 'retour' : moment.hard ? 'courage' : moment.stage, moment.soon ? 'bientot' : ''].join('-');

/** La note du jour : une phrase de l'étape un jour sur deux ; après une absence, une phrase de retour ; en retard, de quoi reprendre courage. */
export function footnoteOfDay(day) {
  const { now, always } = notesFor();
  const n = dayNumber(day);
  if (!always.length) return typo(at(deck(now, noteKey()), n));
  return typo(n % 2 ? at(deck(now, noteKey()), (n - 1) / 2) : at(deck(always, `note-${work}-${always.length}`), n / 2));
}

/** « Une autre » : jamais celle qu'on a sous les yeux. */
export function otherFootnote(not) {
  const { now, always } = notesFor();
  const all = now.concat(always);
  let t = typo(turnNote(all, noteKey()));
  if (t === not) t = typo(turnNote(all, noteKey()));
  return t;
}

/** La légende de l'image à partager, selon les pages écrites et visées : une autre à chaque appel. */
export function captionFor(written, total) {
  const stage = stageOf(written, total);
  return typo(turnCaption(from(CAPTIONS, work, stage), ['image', work, stage].join('-')));
}

/* ============================================================
   LES GRADES — le titre honorifique du moment, selon l'avancement
============================================================ */
/** Le titre du moment. type : celui d'une autre personne (sa fiche dans la promo) ; sinon le mien. */
export function gradeFor(pct, type = work) {
  let i = 0;
  GRADE_STEPS.forEach((min, k) => { if (pct >= min) i = k; });
  return GRADES[workOf(type)][i];
}

/** Le grade suivant, avec les mots du type d'écrit : { min, name }, ou null au dernier. */
export function nextGrade(pct, type = work) {
  const min = GRADE_STEPS.find(m => m > pct);
  return min === undefined ? null : { min, name: gradeFor(min, type) };
}

/* ============================================================
   LES PETITES PHRASES — sous l'objectif du jour, aux étapes clés
============================================================ */
const THE = { these: 'La thèse', memoire: 'Le mémoire', rapport: 'Le rapport', livre: 'Le livre', autre: 'Le texte' };

const ofDay = (list, day) => typo(at(list, dayNumber(day)));

/** Le moment ne se prête pas à la plaisanterie : du retard, une date passée, le retour d'une absence. */
const quiet = () => moment.hard || moment.back;
/** L'objectif du jour est atteint. */
export const reachedLine = day => `Objectif du jour atteint. ${ofDay(from({ tous: DAY_LINES.reached }, work, 'toujours', moment.stage), day)}`;
/** Les toutes premières pages. */
export const firstLine = pages => (pages < 2 ? 'Première page écrite. C\'était la plus dure.' : 'Premières pages écrites. Les plus dures sont derrière vous.');

/**
 * La ligne sous l'objectif du jour ; '' quand il n'y a rien à dire : la jauge suffit. day : aujourd'hui.
 * idleDays : jours depuis la dernière page ; missed : combien étaient des jours d'écriture. Qui écrit le mardi et le samedi n'a
 * rien manqué un vendredi. back : « On reprend lundi. », un jour de repos.
 */
export function todayLine({ done, goal, restDay, back = '', idleDays, missed = 0, streak, hasDeadline, day }) {
  const line = (list, n) => ofDay(list, day).replace('{n}', n).replace('{The}', THE[work]);
  if (moment.stage === 'relecture') return line(DAY_LINES.relecture);          // tout est écrit : on ne demande plus de pages
  if (done > 0 && done >= goal) return reachedLine(day);
  if (restDay) return `${back ? `${back} ` : ''}${line(DAY_LINES.rest)}`;
  if (missed >= 3) return line(idleDays >= 14 ? DAY_LINES.long : DAY_LINES.gone, idleDays);
  if (streak >= 5) return line(DAY_LINES.streak, streak);
  if (hasDeadline && !(done > 0)) return `Objectif calculé pour ${wordsFor(work).dl.keep}.`;
  return moment.stage === 'depart' && !(done > 0) ? line(DAY_LINES.depart) : '';
}

/** La phrase d'un palier (25, 50, 75, 100 %), avec les mots du type d'écrit ; dite simplement quand le moment est difficile. */
export const milestoneLine = ms => (quiet() && PLAIN_MILESTONES[ms]) || typo(MILESTONES[work][ms]);

/** Les jours d'écriture de suite. */
export const streakLine = n => (quiet() ? `${n} jours de suite.` : typo((STREAKS[work] || {})[n] || STREAKS.tous[n] || `${n} jours de suite. On s'incline.`));

/** L'attente, quand un chapitre est depuis longtemps chez la personne qui le relit ; aucune quand le moment est difficile. */
export const ghostLines = () => (quiet() ? [] : GHOSTS.tous.concat(GHOSTS[work] || []).map(typo));

/** Dans le champ vide de la promo : de quoi lancer la conversation, selon l'étape. Une autre idée chaque jour. */
export const postIdea = day => typo(at(IDEAS[moment.stage], dayNumber(day)));

/* ============================================================
   LE PRONOSTIC — la petite phrase qui commente la date de fin estimée
============================================================ */
/**
 * Les registres qui conviennent à la situation.
 * c : { status, basis, hasEnd, paused, margin, tight, daysToEnd, gainToday, told, velocity, trend }
 *   status    'done' | 'overdue' | 'ontrack' | 'behind' | 'nopace' | 'none'
 *   margin    jours d'avance (positif) ou de retard (négatif)
 *   tight     on arrive avant l'échéance, mais en mordant sur le temps gardé pour relire
 *   daysToEnd jours d'ici la fin estimée
 *   told      false : la date a bougé, mais on n'en dit rien (rythme pas encore établi, document tout juste relié)
 *   trend     évolution du rythme en quatre semaines (pages par semaine), ou null
 */
export function prognosisMoods(c) {
  if (c.status === 'done') return ['done'];
  if (c.paused) return ['paused'];
  if (c.basis === 'early') return ['early'];
  if (!c.hasEnd) return ['none'];
  // Le jour où l'on a écrit, on fête : pas de remarque sur la date
  const happy = c.gainToday > 0;
  const moods = happy && c.told !== false ? ['gain'] : [];
  if (c.daysToEnd != null && c.daysToEnd <= 30) moods.push('soon');
  if (c.status === 'ontrack') moods.push(c.margin >= 60 ? 'ahead_big' : c.margin > 0 ? 'ahead' : 'exact');
  else if (!happy) {
    if (c.status === 'overdue') moods.push('overdue');
    else if (c.status === 'behind') moods.push(c.tight ? 'tight' : -c.margin <= 30 ? 'behind_small' : -c.margin <= 180 ? 'behind' : 'behind_far');
    else moods.push(c.daysToEnd > 1095 ? 'far' : 'free');
  }
  if (c.trend != null && c.velocity > 0) {
    const was = Math.max(0.1, c.velocity - c.trend);   // le rythme d'il y a quatre semaines
    if (c.trend >= 0.3 && c.trend / was >= 0.15) moods.push('faster');
    else if (!happy && c.trend <= -0.3 && c.trend / was <= -0.15) moods.push('slower');
  }
  return moods;
}

/** Les phrases possibles pour ces registres, avec les mots du type d'écrit. */
export const prognosisPool = moods => moods.flatMap(m => from(PROGNOSIS, work, m)).map(typo);

/** La phrase du jour pour cette situation : la même toute la journée, une autre demain. */
export function prognosisLine(c, day) {
  const moods = prognosisMoods(c);
  const pool = prognosisPool(moods);
  return pool.length ? at(deck(pool, ['fin', work, ...moods].join('-')), dayNumber(day)) : '';
}

/* ============================================================
   LE BINGO DE LA SEMAINE
============================================================ */
/** Semaine ISO : { year, week, id: 'AAAA-Sww' } */
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return { year, week, id: `${year}-S${String(week).padStart(2, '0')}` };
}

/** Les cases possibles : { all } pour tout le monde, { mine } pour ce type d'écrit, { now } celles de l'étape. */
export function bingoCases(type = work, stage = moment.stage) {
  return { all: pick(BINGO.tous, lasting(stage)), mine: pick(BINGO[workOf(type)], [...lasting(stage), stage]), now: BINGO.tous[stage] };
}

/** Le rang d'une semaine ('AAAA-Sww') : deux semaines qui se suivent ont deux nombres qui se suivent, d'une année à l'autre aussi. */
function weekNumber(id) {
  const jan4 = dayNumber(id.slice(0, 4) + '-01-04');       // toujours dans la semaine 1
  return Math.floor((jan4 + 3) / 7) + +id.slice(6);        // le 1er janvier 1970 était un jeudi : (n + 3) / 7 change le lundi
}

/** Les neuf cases de la semaine : le même tirage pour celles et ceux qui écrivent la même chose et en sont au même point. */
export function bingoGrid(weekId, type = work, stage = moment.stage) {
  const t = workOf(type);
  const n = weekNumber(weekId);      // les cases ne reviennent qu'une fois les autres passées
  const take = (list, k, seed) => { const d = deck(list, seed); return Array.from({ length: k }, (_, i) => at(d, n * k + i)); };
  const { all, mine, now } = bingoCases(t, stage);
  const cells = [...take(all, 2, 'bingo'), ...take(mine, 4, 'bingo-' + t), ...take(now, 3, 'bingo-' + stage)];
  return deck(cells, ['bingo', weekId, t, stage].join('-')).map(typo);
}

/** Le nom du bingo, selon ce que l'on écrit. */
export function bingoTitle(type = work) {
  return { these: 'Le bingo de la thèse', memoire: 'Le bingo du mémoire', rapport: 'Le bingo du rapport', livre: 'Le bingo de l\'écrivain·e' }[workOf(type)] || 'Le bingo de la rédaction';
}

const BINGO_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

export function bingoScore(ticks) {
  const on = new Set(ticks);
  const lines = BINGO_LINES.filter(l => l.every(i => on.has(i))).length;
  const n = on.size;
  let text;
  if (n === 9) text = `Grille complète. Semaine ${{ these: 'de doctorat', livre: 'd\'écriture' }[work] || 'de rédaction'} parfaitement normale.`;
  else if (lines > 0) text = `Bingo${lines > 1 ? ' (' + lines + ' lignes)' : ''}. Ce n'est pas forcément une bonne nouvelle.`;
  else if (n === 0) text = 'Aucune case. Soit la semaine commence, soit vous mentez.';
  else text = `${n} case${n > 1 ? 's' : ''} sur 9. La semaine n'est pas finie.`;
  return { n, lines, text };
}

/* ============================================================
   LA PROMO — pseudonymes et petites phrases, par type d'écrit
============================================================ */
export function pseudonymsFor(type = work) {
  const t = workOf(type);
  return PSEUDONYMS.tous.concat(t === 'these' || t === 'memoire' ? PSEUDONYMS.fac : [], PSEUDONYMS[t]);
}

/** taken : les pseudonymes déjà portés. S'ils le sont tous, on en redonne un. */
export function randomPseudonym(not, type = work, taken = []) {
  const used = new Set([not, ...taken].map(p => p.toLowerCase()));
  const all = pseudonymsFor(type);
  const free = all.filter(p => !used.has(p.toLowerCase()));
  const pool = free.length ? free : all.filter(p => p !== not);
  return pool[Math.floor(Math.random() * pool.length)];
}

/* Une salle = celles et ceux qui écrivent la même chose. Sans salle : toute la promo. */
const ROOM_WHO = {
  these: ['1 doctorant·e est inscrit·e', n => `${n} doctorant·es sont inscrit·es`],
  memoire: ['1 personne écrit son mémoire ici', n => `${n} personnes écrivent leur mémoire ici`],
  rapport: ['1 personne écrit son rapport ici', n => `${n} personnes écrivent leur rapport ici`],
  livre: ['1 auteur·e écrit son livre ici', n => `${n} auteur·es écrivent leur livre ici`],
  autre: ['1 personne écrit ici', n => `${n} personnes écrivent ici`],
};
// À quoi ressemble le total de la semaine : [pages, « soit … »]
const ROOM_EQ = { these: [250, 'thèse', 'thèses'], memoire: [80, 'mémoire', 'mémoires'], rapport: [30, 'rapport de stage', 'rapports de stage'], livre: [300, 'roman', 'romans'] };

/**
 * La phrase d'ouverture de la promo. room : le type d'écrit de la salle affichée ('' : tout le monde).
 */
export function promoLead(count, pages, room = '') {
  const all = !room;
  const t = all ? 'autre' : workOf(room);
  if (count === 0) {
    return t === 'these' ? 'La salle des thèses est encore vide. Il faut bien que quelqu\'un allume la lumière.'
      : 'La salle est encore vide. Il faut bien que quelqu\'un allume la lumière.';
  }
  const [one, many] = all ? ['1 personne est inscrite', n => `${n} personnes sont inscrites`] : ROOM_WHO[t];
  const who = count === 1 ? one : many(count);
  const where = t === 'these' || all ? ' dans la promo' : '';
  if (pages <= 0) return typo(`${who}${where}. Aucune page notée cette semaine : tout le monde réfléchit très fort.`);
  const p = Math.round(pages * 10) / 10;
  const eqOf = ROOM_EQ[all ? 'livre' : t];
  const eq = eqOf && pages >= eqOf[0] / 10
    ? ` Soit ${(pages / eqOf[0]).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ${eqOf[pages / eqOf[0] >= 1.95 ? 2 : 1]}, à peu près.`
    : ' C\'est un début, et les débuts comptent.';
  return `${who}${where}. Cette semaine, ${p.toLocaleString('fr-FR')} page${p >= 2 ? 's ont été noircies' : ' a été noircie'}.${eq}`;
}

/** Les trois premières places de la semaine. room : la salle affichée ('' : tout le monde). */
export function rankTitle(rank, pages, room = '') {
  if (!(pages > 0)) return '';
  if (rank === 1) return 'major de promo cette semaine';
  return rank <= 3 ? RANKS[room] || RANKS[''] : '';
}
