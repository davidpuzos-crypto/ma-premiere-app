/* ============================================================
   LA RÉPONSE — les mots du tableau de bord
   « Suis-je à l'heure ? », « que faire aujourd'hui ? », « pourquoi ? » : une phrase pour chaque question.
   Les nombres viennent de core.js (forecast, course, standing, weekPlan). Ici, seulement la façon de les dire :
     une échéance se dit avec la date de la personne, jamais avec une estimation au jour près ;
     une estimation se dit avec la précision qu'elle a (roughDate) ;
     aucun zéro n'accuse : une semaine vide ne se chiffre pas, un jour de repos ne demande rien ;
     au retour d'une absence, des faits : ce qui reste et ce qu'il faut, jamais un verdict (comingBack).
   Module pur : aucun accès à la page. Les phrases sont rendues telles quelles (typo() met les espaces à l'affichage).
============================================================ */
import { diffDays, addDays, spanWords, roughDate, sayDate, standing, hasOwnPace, pauseOn, comingBack, writtenRange, sumRange, PACE_DAYS } from './core.js';
import { dayPace } from './rendu.js';

const NB = '\u00A0';
const tenth = v => Math.round(v * 10) / 10;
const fr = v => tenth(v).toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const pageWord = n => (tenth(n) >= 2 ? 'pages' : 'page');
const days = n => `${n}${NB}${n > 1 ? 'jours' : 'jour'}`;
/** « 3 pages », « 0,8 page ». */
export const pagesOf = n => `${fr(n)}${NB}${pageWord(n)}`;
/** Le calendrier n'est pas exact au dixième : trois pages et plus se disent en entier. */
const roundPages = n => pagesOf(n >= 3 ? Math.round(n) : n);
/** Un rythme, en pages : jamais zéro quand il y en a un. */
const rate = n => (n > 0 && tenth(n) < 0.1 ? 'moins de 0,1' : fr(n));
const perWeek = n => `${rate(n)}${NB}${pageWord(n)} par semaine`;
/** Le bouton qui mène aux trois façons d'arriver à temps (rendu.js). */
export const OPTIONS = 'Voir mes options';

/** Une part du jour, comme on la dirait : « une demi-page », « une page », « 0,8 page ». */
export function sayPart(n) {
  const v = tenth(n);
  return { 0.5: 'une demi-page', 1: 'une page', 1.5: 'une page et demie', 2: 'deux pages', 3: 'trois pages' }[v] || pagesOf(v);
}

/** Plus qu'une semaine d'écriture devant soi, ou moins. */
const lastDays = (state, fc) => fc.writingDaysLeft > 0 && fc.writingDaysLeft <= state.writingDays.length;

/** L'échéance de la personne : « le 28 mai », « le 1er mars 2028 » ; « mai 2027 » quand elle n'a donné que le mois. */
function sayDue(state, today) {
  const said = sayDate(state.deadline, today, state.deadlineMonth);
  return state.deadlineMonth ? { at: `en ${said}`, it: said } : { at: `le ${said}`, it: `le ${said}` };
}

/**
 * La phrase en grand, et celle qui la précise.
 *   state, fc, today   comme partout ; words : les mots du type d'écrit (work.js) ; pause : comment nommer la période en cours
 * Renvoie { is, main, sub, go, why } ; go : le bouton à proposer (il mène à « Finir à temps », ou aux options), ou '' ;
 * why : la phrase affirme quelque chose, « Pourquoi ? » a donc une réponse (whyWords).
 */
export function answer(state, fc, today, words, { pause = '' } = {}) {
  const st = standing(state, fc, today);
  const dl = words.dl;
  const c = fc.course;
  const out = (main, sub = '', { go = '', why = false } = {}) => ({ is: st.is, main, sub, go, why });
  const due = state.deadline ? sayDue(state, today) : null;
  const left = state.deadline ? diffDays(today, state.deadline) : 0;
  const near = state.deadlineMonth || left > 30 ? '' : left > 1 ? `, dans ${days(left)}` : left === 1 ? ', demain' : left === 0 ? ', aujourd\'hui' : '';
  const read = fc.proof > 1 ? `, avec ${spanWords(fc.proof)} pour relire` : '';
  const when = due ? `${dl.N} ${due.at}${near || read}.` : '';
  // Le calendrier part d'aujourd'hui, il n'a encore rien à dire. Et quand les habitudes ne sont pas connues : on part, on ne juge pas
  const starts = !!c && c.route.from === today && !c.route.o;
  const fresh = !st.sure && (!c || starts);
  /** Le rythme qu'il faut, et celui qu'on a. La dernière semaine, un rythme ne dit plus rien : ce qui reste, et les jours pour le faire. */
  const both = () => {
    if (lastDays(state, fc)) return `Il reste ${pagesOf(fc.remaining)} à écrire, en ${days(fc.writingDaysLeft)} d'écriture.`;
    const must = `Il faut ${perWeek(st.need)}`;
    if (!(st.real > 0) || !st.sure) return `${must} désormais.`;
    if (st.real >= st.need) return `${must}, vous en écrivez ${rate(st.real)} : continuez ainsi.`;
    return rate(st.real) === rate(st.need) ? `${must} : vous y êtes presque.` : `${must}, vous en écrivez ${rate(st.real)}.`;
  };
  const back = ['short', 'late', 'nodate'].includes(st.is) && comingBack(state, today);
  if (back && due) return out(`Il reste ${roundPages(fc.remaining)} pour ${due.it}.`, lastDays(state, fc) ? `Vous avez ${days(fc.writingDaysLeft)} d'écriture devant vous.` : `Il faut ${perWeek(st.need)} désormais.`,
    { go: st.is === 'short' || st.near === false ? OPTIONS : '', why: true });
  switch (st.is) {
    case 'empty': return out('Votre plan est posé.', 'Combien de pages visez-vous en tout ? Vos parties se les partagent, et le Journal vous dit où vous en êtes.', { go: 'Donner mon objectif' });
    case 'done': return out('Tout est écrit.', left > 1 ? `Il reste ${spanWords(left)} pour relire.` : 'Place à la relecture.');
    case 'pause': return out(`En pause jusqu'au ${sayDate(fc.pause.to, today)}.`, `${pause ? `${pause} : rien` : 'Rien'} n'est attendu d'ici là, et votre série est gardée.`);
    case 'past': return out(state.deadlineMonth ? `${cap(due.it)}, c'est passé.` : `La date du ${sayDate(state.deadline, today)} est passée.`,
      'Une autre date, et on repart.', { go: 'Choisir une autre date' });
    case 'nodays': return out(`Aucun jour d'écriture d'ici ${due.it}.`, 'Choisissez les jours où vous pouvez écrire.', { go: 'Choisir mes jours' });
    // La date a été gardée deux fois de suite, en le sachant : on ne le répète pas, on dit ce qui reste et ce qu'il faut
    case 'short': return out(c.route.again && c.is === 'ontime' ? `Il reste ${roundPages(fc.remaining)} pour ${due.it}.` : `À ce rythme, ${due.it} ne suffira pas.`, both(), { go: OPTIONS, why: true });
    case 'late': return out(`${cap(roundPages(-st.gap))} de retard${st.near ? ', et c\'est rattrapable' : ''}.`, both(), { go: st.near ? '' : OPTIONS, why: true });
    case 'ahead': return out(`${cap(roundPages(st.gap))} d'avance.`, when, { why: true });
    case 'ontime':
      if (starts && c.route.kept) return out('C\'est reparti.', when, { why: !fresh });
      if (fresh) return out('C\'est parti.', when);
      // Le premier jour, il n'y a encore rien à tenir ; mais l'habitude dit déjà si elle suffit
      if (starts) return out(st.real >= st.need ? `Votre rythme suffit pour ${due.it}.` : 'Le compte part d\'aujourd\'hui.', both(), { why: true });
      return out('Vous êtes dans les temps.', when, { why: true });
    default: break;
  }
  // Pas de date : une estimation, dite en gros, dès qu'il y a un rythme
  const give = 'Donner ma date';
  if (back) return out(`Il reste ${roundPages(fc.remaining)} à écrire.`, `Donnez ${dl.yourDate}, et le Journal vous dira combien en écrire par semaine.`, { go: give });
  if (!(st.real > 0) || !fc.projectedEnd) return out(fresh ? 'C\'est parti.' : 'Vous avancez.', `Donnez ${dl.yourDate}, et le Journal vous dira chaque jour si vous êtes à l'heure.`, { go: give });
  const end = roughDate(fc.projectedEnd, today);
  const more = Math.floor(st.real) + 1;                                         // un peu plus que d'habitude : ce que cela changerait
  const then = roughDate(addDays(today, Math.ceil((fc.remaining / more) * 7)), today);
  return out(`À ce rythme, dernière page ${end}.`, `${st.sure ? `Vous écrivez ${perWeek(st.real)}` : `Jusqu'ici, ${perWeek(st.real)} en moyenne`}.${then !== end ? ` À ${pagesOf(more)}, ce serait ${then}.` : ''}`, { go: give, why: true });
}

/**
 * Ce qui a changé sans qu'une page soit écrite (course().route.was) : dit le jour même sous la réponse, avec ce que la journée demande
 * désormais ; et toujours dans « Pourquoi ? » (always). '' quand il n'y a rien à dire.
 */
export function changed(fc, today, { always = false } = {}) {
  const w = fc.course && fc.course.route.was;
  if (!w || (!always && w.d !== today)) return '';
  const total = `votre objectif est passé de ${fr(w.a)} à ${pagesOf(w.b)}`;
  if (w.d !== today) {
    return `Le ${sayDate(w.d, today)}, ${w.k === 'total' ? total : w.k === 'end' ? `la date de la dernière page est passée du ${sayDate(w.a, today)} au ${sayDate(w.b, today)}`
      : `vos jours d'écriture d'ici la fin sont passés de ${w.a} à ${w.b}`}.`;
  }
  const now = fc.perWritingDay || 0;
  if (w.k === 'days' && !w.b) return 'Il n\'y a plus de jour d\'écriture d\'ici la fin.';
  return `${w.k === 'total' ? cap(total) : w.k === 'end' ? `La dernière page est attendue le ${sayDate(w.b, today)} au lieu du ${sayDate(w.a, today)}`
    : `Il y a ${days(w.b)} d'écriture d'ici la fin au lieu de ${w.a}`}${tenth(now) > 0 && tenth(w.p) > 0 && tenth(w.p) !== tenth(now) ? ` : ${sayPart(now)} par jour au lieu de ${fr(w.p)}` : ''}.`;
}

/**
 * La journée : { main, sub, ok, mood }. main tient sur une ligne, dans la colonne étroite comme sur un petit téléphone
 * (28 signes au plus) : le bouton placé dessous ne bouge pas quand elle change. mood : une petite phrase peut suivre (humour.js, dayLine).
 *   target   pages que la journée demande (weekPlan().today) ; 0 : rien, ou rien de fixé
 *   done     pages écrites aujourd'hui ; work : ce qu'on a repris ou coupé (« 2 p. retravaillées »)
 *   over     tout est écrit ; paused : période sans rédaction ; joker ; rest : pas un jour d'écriture ; next : quand on reprend
 *   other    une lecture, une réunion… notée ; full : la semaine a déjà ses pages ; idle : jours sans rien ; first : rien n'est écrit
 */
export function todayWords({ target = 0, done = 0, work = '', over, paused, joker, rest, next = '', other = '', full, idle = 0, first }) {
  const say = (main, sub = '', { ok = false, mood = '' } = {}) => ({ main, sub, ok, mood });
  if (tenth(done) > 0) {
    if (over) return say(`${cap(pagesOf(done))} de plus.`, '', { ok: true });
    if (tenth(done) < tenth(target)) return say(`${cap(pagesOf(done))} sur ${fr(target)}.`);
    return say(rest || paused || full ? `${cap(pagesOf(done))} de plus.` : `C'est fait : ${pagesOf(done)}.`, '', { ok: true, mood: 'reached' });
  }
  if (work) return say('Journée de réécriture.', `${cap(work)}. Réécrire, c'est écrire : la journée compte.`, { ok: true });
  if (over) return say('Place à la relecture.', '', { mood: 'relecture' });
  if (joker) return say('Joker posé.', 'Une journée libre, et votre série est gardée.');
  if (other) return say('C\'est noté.', `${other} : une journée de travail, même sans une ligne écrite.`, { ok: true });
  if (paused) return say('Rien à écrire aujourd\'hui.');
  if (rest) return say('Jour de repos.', next ? `On reprend ${next}.` : '', { mood: 'rest' });
  if (idle >= 7) return say('Vous revoilà.', 'Dix minutes suffisent pour reprendre.');
  if (first) return say('Une demi-page, pour voir.', '', { mood: 'depart' });
  if (full) return say('La semaine est faite.', 'Ce qui vient est en plus.', { ok: true });
  return say(target > 0 ? `${cap(sayPart(target))} à écrire.` : 'Quelques lignes suffisent.');
}

/**
 * La semaine, en quelques mots : « 2 pages sur 4 », « 4 pages à écrire » ; '' s'il n'y a rien à compter. goal, done : en pages.
 * À un quart de page près, elle est faite (comme pour la journée : core.js, weekPlan).
 */
export function weekWords(goal, done) {
  if (!(tenth(done) > 0)) return tenth(goal) > 0 ? `${pagesOf(goal)} à écrire` : '';
  return goal - done >= 0.25 ? `${pagesOf(done)} sur ${fr(goal)}` : pagesOf(done);
}

/** Un écart estimé se dit en gros : « une semaine environ », « 3 semaines environ », « 2 mois environ ». */
const roughSpan = n => `${n < 10 ? 'une semaine' : spanWords(Math.max(14, n))} environ`;

/**
 * Le rythme retenu se souvient de plusieurs mois. Quand les quatre dernières semaines s'en écartent franchement, on le dit : « en ce
 * moment » sonnerait faux à qui n'a rien noté depuis un mois. Une pause posée dans ces semaines les explique déjà.
 */
function sayPace(state, fc, today) {
  const p = fc.pace;
  const lately = p.recent * 7;
  let paused = false;
  for (let i = 0; i < 28 && !paused; i++) paused = !!pauseOn(state.pauses, addDays(today, -i));
  const known = `${cap(perWeek(fc.velocity))} ces derniers mois`;
  if (p.tracked < 56 || paused || (lately > fc.velocity / 2 && lately < fc.velocity * 1.6)) return `${cap(perWeek(fc.velocity))} en ce moment. Les semaines récentes comptent le plus.`;
  if (tenth(lately * 4) < 0.5) return `${known}. Aucune page notée depuis quatre semaines.`;
  return `${known}, ${fr(lately)} ces quatre dernières semaines.`;
}

/**
 * « Pourquoi ? » : le compte, refait avec les nombres du moment. perWeekDays : jours d'écriture par semaine.
 * Renvoie { rows: [[ce que c'est, ce que ça vaut]], notes: [phrases] }.
 */
export function whyWords(state, fc, today, { perWeekDays }) {
  const st = standing(state, fc, today);
  const c = fc.course;
  const p = fc.pace;
  const rows = [];
  const notes = [];
  const known = hasOwnPace(fc) && fc.velocity > 0;
  const going = !['empty', 'done', 'pause', 'past', 'nodays'].includes(st.is);
  if (going && c && st.need > 0) {
    const [n0, rest0] = dayPace(fc.perWritingDay || 0, fc.perWeek, perWeekDays, fr);
    const [n, rest] = tenth(fc.perWritingDay) === 0.5 ? [sayPart(0.5), 'par jour d\'écriture'] : [n0, rest0];
    rows.push(['Ce qu\'il faut', `${lastDays(state, fc) ? cap(n) : `${cap(perWeek(st.need))}, soit environ ${n}`} ${rest}, pour écrire la dernière page le ${sayDate(fc.writingEnd, today)}${fc.proof > 1 ? ` et garder ${spanWords(fc.proof)} pour relire` : ''}.`]);
  }
  if (known) {
    rows.push(['Ce que vous écrivez', st.sure || !state.startDate ? sayPace(state, fc, today)
      : `${cap(perWeek(fc.velocity))} en moyenne depuis le ${sayDate(state.startDate, today)}. Votre suivi est encore jeune : ce nombre va s'affiner.`]);
  }
  else if (going) {
    const wait = PACE_DAYS - p.tracked;
    rows.push(['Ce que vous écrivez', `Votre rythme s'affichera ${!state.trackedSince ? 'après deux semaines de suivi' : wait > 0 ? `dans ${days(wait)}` : p.pages > 0 ? 'après quelques pages de plus' : 'après vos premières pages'}.`]);
  }
  if (going && c && c.since.gone > 0) {
    // Écrites et coupées à part : leur différence, seule, ferait des pages négatives. Et un zéro ne se dit pas
    const { from, gap, gone, asked } = c.since;
    const wrote = writtenRange(state, from, today);
    const cut = wrote - sumRange(state.activity, from, today);
    const said = [[asked, 'attendue'], [wrote, 'écrite'], [cut, 'coupée']].filter(([v]) => tenth(v) > 0)
      .map(([v, word], i) => `${i ? fr(v) : pagesOf(v)} ${word}${tenth(v) >= 2 ? 's' : ''}`);
    const had = Math.abs(gap) >= 0.5 ? ` Vous aviez alors ${roundPages(Math.abs(gap))} ${gap > 0 ? 'd\'avance' : 'de retard'}.` : '';
    // Au retour d'une absence, on ne compte pas ce qui a manqué
    if (tenth(wrote) > 0 || !comingBack(state, today)) {
      rows.push([`Depuis le ${sayDate(from, today)}`, `${[`${days(gone)} d'écriture ${gone > 1 ? 'passés' : 'passé'}`, said.join(', ')].filter(Boolean).join(' : ')}.${had}`]);
      notes.push('Une semaine sautée se rattrape : le Journal ne parle de retard qu\'au-delà. Quand la fin approche, il est moins patient.');
    }
  } else if (going && c) notes.push(`Le compte part d'aujourd'hui : ${pagesOf(fc.remaining)} à écrire, ${days(fc.writingDaysLeft)} d'écriture d'ici là.`);
  const was = changed(fc, today, { always: true });
  if (was) rows.push(['Ce qui a changé', was]);
  if (going && known && fc.projectedEnd) {
    const end = roughDate(fc.projectedEnd, today);
    const over = state.deadline ? diffDays(fc.writingEnd, fc.projectedEnd) : 0;
    const after = over > 0 ? `la dernière page viendrait ${roughSpan(over)} après le ${sayDate(fc.writingEnd, today)}` : '';
    // La réponse dit « dans les temps » et les dernières semaines n'y suffiraient pas : on dit pourquoi les deux sont vrais. À quelques
    // jours près, ce n'est que l'arrondi du calcul : qui tient sa part au mot près n'a rien à se reprocher
    if (after && ['ontime', 'ahead'].includes(st.is)) {
      if (st.sure && over >= 7) notes.push(`Votre calendrier est tenu, mais vos dernières semaines ont été plus légères que ce qu'il faut : à ce rythme, ${after}.`);
    } else if (state.deadline) notes.push(`À ce rythme, ${after || `la dernière page tomberait ${end}`}. C'est un pronostic, pas une promesse.`);
    else notes.push(`Il reste ${pagesOf(fc.remaining)} à écrire : à ce rythme, la dernière tomberait ${end}. C'est un pronostic, pas une promesse.`);
  }
  return { rows, notes };
}
