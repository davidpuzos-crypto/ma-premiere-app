/* ============================================================
   AGENDA — un seul calendrier : ce qui est écrit, ce qui est prévu
   La page « Agenda » commence par le temps d'écriture du jour (defis.js). En dessous, le calendrier :
     • le mois : une case par jour. Les jours passés montrent les pages écrites et les défis réussis, les jours
       à venir la séance prévue ; s'y ajoutent les dates (dépôt, rendez-vous…) et les pauses. Au bout de chaque
       ligne, la somme de la semaine ; à côté du mois, la sienne ;
     • sous le mois, ce que l'on ajoute : un rendez-vous, une pause ;
     • le jour choisi : ce qu'on y a noté, ce qui y est prévu, et le geste qui va avec ;
     • mes notes, relues au même endroit.
   Les jours et l'heure des séances se règlent avec le défi (« Régler », dans defis.js).
   « Envoyer vers Google Agenda ou mon téléphone » : Google Agenda (un lien prérempli par événement), ou un fichier .ics qui
   contient tout, pour iPhone, Mac, Outlook et les autres. Les rappels sont ceux de l'agenda choisi.

   Ce module ne connaît ni la base ni le reste de la page : app.js lui donne l'état, l'enregistre et
   redessine ce qui en dépend (voir « ctx »).
============================================================ */
import {
  dayKey, todayKey, isDayKey, parseDay, addDays, diffDays, weekday, mondayOf, frDate,
  nthWritingDay, pauseOn, jokerOn, elsewhereOn, writtenOn, reworkedOn, cutOn,
  slotOf, datedSession, sessionOn, nextSession, likelyHour, cleanSessions, cleanDates, clamp, isPauseKind, partNow, SESSION_MIN, SESSION_MAX, NEAR_END,
} from './core.js';
import { buildICS, googleCalendarUrl, byDay } from './ics.js';
import { shortHash } from './links.js';

const DURATIONS = [30, 45, 60, 90, 120, 180, 240];
export const WD_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
export const WD_LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
export const WEEK = [1, 2, 3, 4, 5, 6, 0];                      // du lundi au dimanche
const NB = '\u00A0';
const tenth = n => Math.round(n * 10) / 10;
const ALARM_TEXT = { 0: 'sans rappel', 10: 'avec un rappel dix minutes avant', 30: 'avec un rappel une demi-heure avant', 60: 'avec un rappel une heure avant', 1440: 'avec un rappel la veille' };
const MAX_PAUSES = 120;

const cap = t => (t ? t[0].toUpperCase() + t.slice(1) : '');
const pad = n => String(n).padStart(2, '0');

/** « 1 h 30 », « 45 min ». */
export const fmtDuration = m => (m >= 60 ? `${Math.floor(m / 60)}${NB}h${m % 60 ? NB + pad(m % 60) : ''}` : `${m}${NB}min`);
/** Une part de travail, comme on la dirait : « une demi-page », « une page et demie », « 0,8 page ». */
export function sayPart(n) {
  const v = tenth(n);
  return { 0.5: 'une demi-page', 1: 'une page', 1.5: 'une page et demie', 2: 'deux pages', 3: 'trois pages' }[v]
    || `${v.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}${NB}${v >= 2 ? 'pages' : 'page'}`;
}
/** « 9 h », « 14 h 30 ». */
export const fmtHour = t => { const [h, mi] = t.split(':').map(Number); return `${h}${NB}h${mi ? NB + pad(mi) : ''}`; };
const fmtMonth = m => cap(frDate(m + '-01', { month: 'long', year: 'numeric' }));
const fmtLong = k => cap(frDate(k, { weekday: 'long', day: 'numeric', month: 'long' }));
const fmtShort = k => frDate(k, { day: 'numeric', month: 'short', ...(k.slice(0, 4) !== todayKey().slice(0, 4) ? { year: 'numeric' } : {}) });
const monthOf = k => k.slice(0, 7);
const shiftMonth = (m, n) => { const d = parseDay(m + '-01'); return monthOf(dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1))); };
const lastDay = m => { const d = parseDay(m + '-01'); return dayKey(new Date(d.getFullYear(), d.getMonth() + 1, 0)); };

/** Les jours d'une semaine, en toutes lettres : « du lundi au vendredi », « lundi et jeudi », « tous les jours ». */
export function sayDays(days) {
  const list = WEEK.filter(d => days.includes(d));
  if (list.length === 7) return 'tous les jours';
  const at = list.map(d => WEEK.indexOf(d));
  if (list.length > 2 && at[at.length - 1] - at[0] === list.length - 1) return `du ${WD_NAMES[list[0]]} au ${WD_NAMES[list[list.length - 1]]}`;
  const n = list.map(d => `le ${WD_NAMES[d]}`);
  return n.length > 1 ? `${n.slice(0, -1).join(', ')} et ${n[n.length - 1]}` : n[0] || '';
}

/** Les jours d'écriture regroupés par horaire : [{ days, time, minutes }], l'horaire commun en premier. */
export function sessionGroups(state) {
  const groups = [];
  for (const d of WEEK.filter(x => state.writingDays.includes(x))) {
    const [time, minutes] = slotOf(state, d);
    const g = groups.find(x => x.time === time && x.minutes === minutes);
    if (g) g.days.push(d);
    else groups.push({ days: [d], time, minutes });
  }
  return groups;
}

const durOptions = sel => [...new Set([...DURATIONS, sel])].sort((a, b) => a - b).map(m => `<option value="${m}"${m === sel ? ' selected' : ''}>${fmtDuration(m)}</option>`).join('');
/** L'heure et la durée d'une séance. v : un jour de la semaine, une date, ou 'all'. */
export const slotInputs = (time, minutes, v, ids, name) => `<label><span class="ag-lbl">Heure</span><input type="time" class="form-control" ${ids ? `id="${ids[0]}"` : ''} data-set="time" data-v="${v}" value="${time}" required aria-label="Heure${name ? ', ' + name : ''}" /></label>
      <label><span class="ag-lbl">Durée</span><select class="form-control" ${ids ? `id="${ids[1]}"` : ''} data-set="dur" data-v="${v}" aria-label="Durée${name ? ', ' + name : ''}">${durOptions(minutes)}</select></label>`;

/** La séance que la semaine type prévoit ce jour-là, [heure, minutes], ou null : tant qu'on n'en a pas demandé, il n'y en a pas. */
const weekly = (s, k) => (s.sessionsOn !== false && s.writingDays.includes(weekday(k)) && !pauseOn(s.pauses, k) ? slotOf(s, weekday(k)) : null);

/** L'horaire de la semaine type, pour un jour ou pour tous. Le premier horaire est le commun, les autres sont notés par jour. */
export function setSlots(s, v, time, minutes, starting = false) {     // starting : les séances sont annoncées à partir de maintenant
  const slots = {};
  for (let d = 0; d < 7; d++) slots[d] = v === 'all' || Number(v) === d ? [time, minutes] : slotOf(s, d);
  const first = WEEK.find(d => s.writingDays.includes(d));
  const [t0, m0] = slots[first === undefined ? 1 : first];
  s.sessionTime = t0;
  s.sessionMinutes = m0;
  s.slots = v === 'all' ? [] : WEEK.filter(d => slots[d][0] !== t0 || slots[d][1] !== m0).map(d => [d, slots[d][0], slots[d][1]]);
  // Une séance posée à une date, devenue l'horaire habituel de ce jour, n'a plus de raison d'être
  const said = starting ? { ...s, sessionsOn: true } : s;
  s.sessions = (s.sessions || []).filter(x => { const u = weekly(said, x.d); return !(u && u[0] === x.t && u[1] === x.m); });
}

/* Un jour décoché puis recoché le même jour retrouve son passé : sinon deux touches effaceraient les jours manqués */
const dropped = new WeakMap();

/** Les jours de la semaine où l'on écrit. L'horaire commun est celui du premier jour : on le relit après ce changement, sans toucher aux horaires choisis. */
export function setWritingDays(s, days, memo = s) {
  const was = {};
  for (let i = 0; i < 7; i++) was[i] = slotOf(s, i);
  const had = new Set(s.writingDays);
  s.writingDays = [...days].sort((a, b) => a - b);
  // Un jour ajouté compte à partir d'aujourd'hui : les semaines passées ne sont pas rejugées (voir core.js, expects)
  const before = Array.isArray(s.daysFrom) ? s.daysFrom : [];
  const today = todayKey();
  const gone = dropped.get(memo) || {};
  for (const d of had) if (!s.writingDays.includes(d)) gone[d] = { on: today, from: before[d] || '' };
  dropped.set(memo, gone);
  const from = [0, 1, 2, 3, 4, 5, 6].map(d => (!s.writingDays.includes(d) ? '' : had.has(d) ? before[d] || ''
    : gone[d] && gone[d].on === today ? gone[d].from : today));
  s.daysFrom = from.some(Boolean) ? from : [];
  if (!s.slots.length) return;
  const [t0, m0] = was[WEEK.find(y => s.writingDays.includes(y))];
  s.sessionTime = t0;
  s.sessionMinutes = m0;
  s.slots = WEEK.filter(y => was[y][0] !== t0 || was[y][1] !== m0).map(y => [y, was[y][0], was[y][1]]);
}

/** Dès que des séances sont prévues, les jours cochés en plus en ont une aussi, à l'heure habituelle : ils se voient dans le calendrier et partent avec les autres. */
export function placeExtras(s) {
  if (!s.sessionsOn || !s.extraDays.length) return;
  const more = s.extraDays.filter(k => k >= todayKey() && !datedSession(s, k)).map(k => ({ d: k, t: s.sessionTime, m: s.sessionMinutes }));
  s.sessions = cleanSessions([...s.sessions, ...more]);
  s.extraDays = [];
}

/** Remplit un bloc s'il a changé. Un champ en cours de saisie n'est jamais remplacé sous les doigts : le bloc attend. */
export function fillBlock(el, html, force) {
  if (!el || (el._html === html && !force)) return;
  const a = document.activeElement;
  const inside = a && a !== el && el.contains(a) ? a : null;
  if (inside && !force && /^(INPUT|SELECT|TEXTAREA)$/.test(inside.tagName) && inside.type !== 'checkbox') { el._late = true; return; }
  const name = (inside && ['ag', 'df', 'du', 'sl'].find(n => inside.dataset[n])) || '';
  const key = !inside ? '' : inside.id ? '#' + inside.id : name ? `[data-${name}="${inside.dataset[name]}"]${inside.dataset.v !== undefined ? `[data-v="${inside.dataset.v}"]` : ''}` : '';
  el.innerHTML = html;
  el._html = html;
  el._late = false;
  const back = key ? el.querySelector(key) : null;
  if (back) back.focus({ preventScroll: true });
  else if (inside) { const b = el.querySelector('button, input, select'); if (b) b.focus({ preventScroll: true }); }
}

/**
 * Où rendre la main au clavier : au bouton d'où l'on vient ; s'il n'est plus là (le bloc s'est redessiné), à celui qui l'a
 * remplacé, sinon au premier bouton du même endroit. Jamais à un champ : au téléphone, le clavier s'ouvrirait tout seul.
 */
export function placeOf(el) {
  if (!el || el === document.body) return () => null;
  const trail = [];
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) trail.push(p);
  const same = el.id ? `#${CSS.escape(el.id)}` : [...el.attributes].filter(a => /^data-|^onclick$/.test(a.name)).map(a => `[${a.name}="${CSS.escape(a.value)}"]`).join('');
  const shown = x => x.isConnected && !x.disabled && x.getClientRects().length > 0 && getComputedStyle(x).visibility !== 'hidden';
  return () => {
    if (shown(el)) return el;
    for (const p of trail) {
      const b = shown(p) && ((same && [...p.querySelectorAll(same)].find(shown)) || [...p.querySelectorAll('button, a[href], summary')].find(shown));
      if (b) return b;
    }
    return null;
  };
}

/** « Aujourd'hui », « demain », « jeudi », « le 14 janv. » */
export function sayWhen(k, today = todayKey()) {
  const gap = diffDays(today, k);
  return gap === 0 ? 'aujourd\'hui' : gap === 1 ? 'demain' : gap > 1 && gap < 7 ? WD_NAMES[weekday(k)] : `le ${fmtShort(k)}`;
}

/**
 * ctx, donné par app.js :
 *   state()                    l'état en cours (modifié ici, enregistré par changed)
 *   changed(soon)              enregistre et redessine (soon : regroupe les enregistrements d'une saisie en cours)
 *   undo()                     retient l'état ; renvoie de quoi le rétablir : undo()(message)
 *   live()                     pages d'une séance suivie en direct, pas encore au journal
 *   forecast(), schedule()     la prévision et les échéances proposées ({ id de chapitre : jour })
 *   level(pages)               le ton d'une case (1 à 4) : le même nombre de pages a toujours la même couleur
 *   seconds(day)               temps d'écriture de ce jour, chrono en cours compris ; won(day) : défi réussi ce jour-là
 *   share(pauses)              ce que la date demande avec ces pauses ; shift(avant, après, comment) : la phrase qui le dit, ou ''
 *   others()                   les autres projets du compte : [{ name, deadline, words }]
 *   words()                    les mots du type d'écrit ; kindName, pauseName, pauseChoices()
 *   today()                    le geste principal du jour : { label, icon, go }
 *   log(mode, day, note)       ouvre « J'ai écrit » sur ce jour (note : le curseur dans la note) ; due() : « Finir à temps » ; deleteNote(day, i) ;
 *   fixDay(day, pages, part)   corrige les pages d'un jour, et avec elles la partie choisie ('' : le plan ne bouge pas) ; fixAim(day) : la partie proposée ;
 *                              fixParts(day) : le choix, [{ id, title, ch }] (vide quand le plan suit un texte) ; fixSaid(…) : ce que cela changera, en une phrase
 *   moveDay(from, to)          les pages d'un jour passent à un autre (ni l'un ni l'autre dans un groupe) ; parts(day) : les parties écrites ce jour-là, [{ title, p }]
 *   deposits()                 l'avancée vient-elle de documents que l'on redépose ?
 *   ui                         esc, fmt1, typo, icon, toast, openModal, workBits, sectionLabel, download
 */
export function createAgenda(ctx) {
  const { esc, fmt1, typo, icon, toast, openModal, workBits, sectionLabel, download } = ctx.ui;
  let root = null;
  let month = '';            // mois affiché, 'AAAA-MM'
  let day = '';              // jour choisi
  let form = '';             // ce qui est ouvert dans le jour choisi : 'session' | 'pages' | 'move'
  let adding = '';           // ce que l'on ajoute sous le calendrier : 'date' | 'pause'
  let span = null;           // la pause déjà remplie, quand on revient après une absence : [premier jour, dernier jour]
  let openDay = '';          // le formulaire dessiné dans le jour choisi, 'jour/form' ; '' : aucun
  let openTool = '';         // celui qui est dessiné sous le calendrier
  let allNotes = false;
  let marks = new Map();     // { jour : [{ kind, text, time }] }

  const st = () => ctx.state();
  const $ = id => document.getElementById(id);

  /* ---------- Ce qu'il y a dans un jour ---------- */

  /** Les dates du calendrier : les siennes, le dépôt, la dernière page à ce rythme, les échéances des chapitres. */
  function readMarks() {
    const s = st();
    const w = ctx.words();
    const today = todayKey();
    marks = new Map();
    const put = (k, m) => { if (!k) return; if (!marks.has(k)) marks.set(k, []); marks.get(k).push(m); };
    if (s.deadline) put(s.deadline, { kind: 'deadline', text: s.deadlineMonth ? w.dl.aimed : w.dl.N });
    for (const o of ctx.others()) put(o.deadline, { kind: 'deadline', other: true, text: `${o.words.dl.N} · ${o.name}` });
    (s.dates || []).forEach((x, i) => put(x.d, { kind: 'date', text: x.n, time: x.t, i }));
    const fc = ctx.forecast();
    // Estimée au mois près quand elle est loin, la dernière page n'a de jour à elle que lorsqu'elle approche
    if (fc && !s.group && fc.remaining > 0 && fc.projectedEnd && fc.projectedEnd > today && diffDays(today, fc.projectedEnd) < NEAR_END) put(fc.projectedEnd, { kind: 'end', text: 'Dernière page, à ce rythme' });
    for (const g of ctx.goals()) put(g.day, { kind: 'chapter', text: g.text, said: g.said });
    // Les rendez-vous d'écriture avec d'autres membres, à venir
    const first = mondayOf(month + '-01');
    for (const m of ctx.meets(first > today ? first : today, addDays(lastDay(month), 6))) put(m.day, { kind: 'meet', text: 'Écrire ensemble', time: m.time, meet: m });
  }

  function look(k) {
    const s = st();
    const today = todayKey();
    const past = k <= today;
    const live = k === today ? ctx.live() : 0;
    const entries = s.journal[k] || [];
    const away = past ? elsewhereOn(s, k) : null;
    return {
      k, today: k === today, past: k < today, away,
      // Tous projets confondus. Au dixième, comme on le lit : une semaine est la somme de ses sept cases
      total: past ? tenth(tenth(Math.max(0, writtenOn(s, k) + live)) + (away ? away.by.reduce((n, x) => n + tenth(x.w), 0) : 0)) : 0,
      written: past ? Math.max(0, Math.round((writtenOn(s, k) + live) * 100) / 100) : 0,
      rework: past ? reworkedOn(s, k) : 0,
      cut: past ? cutOn(s, k) : 0,
      entries,
      kind: entries.find(e => e && e.k && e.k !== 'joker') || null,
      joker: jokerOn(s, k),
      notes: entries.some(e => e && e.n),
      pause: pauseOn(s.pauses, k),
      secs: past ? ctx.seconds(k) : 0,
      won: past && ctx.won(k),
      session: k > today || (k === today && !ctx.won(k)) ? sessionOn(s, k) : null,      // le défi du jour réussi, il n'y a plus rien à faire
      marks: marks.get(k) || [],
    };
  }
  /** Un jour dont on a seulement retiré la séance (une pause d'un jour, sans motif). */
  const isDayOff = p => !!p && p.from === p.to && p.kind === 'autre';

  /* ---------- Le calendrier ---------- */

  /** Une seule marque par case : le dépôt d'abord, puis une date à soi, un rendez-vous d'écriture, une fin de chapitre. */
  const strongest = list => list.find(m => m.kind === 'deadline') || list.find(m => m.kind === 'date') || list.find(m => m.kind === 'meet') || list[0];

  function cellHTML(k) {
    const c = look(k);
    const usual = c.session && weekly(st(), k);
    const cls = ['ag-cell'];
    if (monthOf(k) !== month) cls.push('out');
    if (c.today) cls.push('today');
    if (k === day) cls.push('sel');
    // La couleur dit le nombre écrit dans la case ; une journée de travail sans page a la plus claire
    if (c.total >= 0.05) cls.push('l' + ctx.level(c.total));
    else if (c.rework > 0 || c.kind || c.secs >= 300 || (c.away && c.away.on)) cls.push('l1');
    else if (c.session) cls.push('plan');
    if (c.pause && !isDayOff(c.pause)) {
      cls.push('pause');
      if (k === c.pause.from || weekday(k) === 1) cls.push('p-from');
      if (k === c.pause.to || weekday(k) === 0) cls.push('p-to');
    }
    // Une seule valeur par case : les pages écrites, sinon ce qui a été fait, sinon l'heure d'une séance qui n'est pas à l'heure habituelle
    const val = c.total >= 0.05 ? `<span class="ag-val">${fmt1(c.total)}<span class="ag-u">${NB}p.</span></span>`
      : c.rework > 0 || (c.away && c.away.x > 0) ? `<span class="ag-val ag-ico">${icon('pencil')}</span>`
      : c.kind ? `<span class="ag-val ag-ico">${icon('book')}</span>`
      : c.secs >= 300 ? `<span class="ag-val ag-time">${fmtDuration(Math.floor(c.secs / 60))}</span>`
      : c.joker ? `<span class="ag-val ag-ico">${icon('coffee')}</span>`
      : c.session && !(usual && usual[0] === c.session.time) ? `<span class="ag-val ag-hour">${fmtHour(c.session.time)}</span>` : '';
    const strong = strongest(c.marks);
    const tag = strong ? `<span class="ag-tag ${strong.kind}">${['date', 'chapter', 'meet'].includes(strong.kind) ? '<i></i>' : icon('flag')}<span>${esc(strong.kind === 'meet' ? fmtHour(strong.time) : strong.text)}</span></span>`
      : c.pause && !isDayOff(c.pause) && (k === c.pause.from || weekday(k) === 1) ? `<span class="ag-tag pause"><span>${esc(ctx.pauseName(c.pause.kind))}</span></span>` : '';
    return `<div role="gridcell" aria-selected="${k === day}"><button type="button" class="${cls.join(' ')}" data-ag="day" data-v="${k}" tabindex="${k === day ? 0 : -1}" aria-label="${esc(cellLabel(c))}">`
      + `<span class="ag-num">${Number(k.slice(8))}</span>${c.won || c.notes ? `<span class="ag-marks">${c.won ? icon('check', 'ag-won') : ''}${c.notes ? '<i class="ag-dot"></i>' : ''}</span>` : ''}${val}${tag}</button></div>`;
  }

  /** Une case, dite à voix haute. */
  function cellLabel(c) {
    const bits = [fmtLong(c.k) + (c.today ? ', aujourd\'hui' : '')];
    bits.push(...workBits(c.written, c.rework, c.cut));
    if (c.away) bits.push(...c.away.by.filter(x => x.w >= 0.05).map(x => `${fmt1(x.w)} p. dans ${x.name}`));
    if (c.secs >= 60) bits.push(`${fmtDuration(Math.floor(c.secs / 60))} d'écriture`);
    if (c.won) bits.push('défi réussi');
    if (c.kind) bits.push(ctx.kindName(c.kind.k));
    if (c.joker) bits.push('joker');
    if (c.pause) bits.push(isDayOff(c.pause) ? 'pas de séance' : ctx.pauseName(c.pause.kind));
    if (c.session) bits.push(`séance à ${fmtHour(c.session.time)}`);
    bits.push(...c.marks.map(m => (m.kind === 'chapter' ? `fin visée : ${m.text}` : m.kind === 'meet' ? `écrire ensemble à ${fmtHour(m.time)}` : m.text)));
    if (c.notes) bits.push('une note');
    return bits.join(', ');
  }

  /** Les pages de plusieurs jours : la somme de ce que montrent leurs cases. */
  const sumOf = days => tenth(days.reduce((n, k) => n + look(k).total, 0));
  const saidPages = n => `${fmt1(n)}${NB}${n >= 1.95 ? 'pages' : 'page'}`;

  function headHTML() {
    const days = [];
    for (let k = month + '-01', end = lastDay(month); k <= end; k = addDays(k, 1)) days.push(k);
    const n = sumOf(days);
    const all = days.some(k => { const c = look(k); return c.away && c.away.w >= 0.05; });
    return `<div class="ag-name"><h2 class="card-title ag-month" aria-live="polite">${fmtMonth(month)}</h2>${n >= 0.05 ? `<span class="card-sub">${saidPages(n)}${all ? ', tous projets confondus' : ''}</span>` : ''}</div>
      <div class="ag-title">${month !== monthOf(todayKey()) ? link('now', 'Aujourd\'hui') : ''}<button type="button" class="ag-nav" data-ag="month" data-v="-1" aria-label="Mois précédent">${icon('chevron-left')}</button>
      <button type="button" class="ag-nav" data-ag="month" data-v="1" aria-label="Mois suivant">${icon('chevron-right')}</button></div>`;
  }

  /** Ce que veulent dire les cases : seulement ce qui se voit dans le mois affiché. */
  function legendHTML(days) {
    const s = st();
    const paused = days.some(k => { const p = pauseOn(s.pauses, k); return p && !isDayOff(p); });
    const noted = days.some(k => (s.journal[k] || []).some(e => e && e.n));
    const kinds = new Set(days.map(k => strongest(marks.get(k) || [])).filter(Boolean).map(m => m.kind));
    const key = (cls, text, more = '') => `<span${more}><i class="ag-k ${cls}"></i>${text}</span>`;
    const tel = ' class="only-tel"';                   // sur ordinateur, ces marques ont leur texte dans la case
    return `<p class="ag-legend">${days.some(k => look(k).total >= 0.05) ? key('l3', s.group ? 'vos pages' : 'pages écrites') : ''}${days.some(k => k >= todayKey() && sessionOn(s, k)) ? key('plan', 'séance prévue') : ''}${paused ? key('pause', 'pause') : ''}${days.some(k => k <= todayKey() && ctx.won(k)) ? `<span>${icon('check', 'ag-won')}défi réussi</span>` : ''}${days.some(k => jokerOn(s, k)) ? `<span>${icon('coffee', 'ic-sm')}joker</span>` : ''}${noted ? key('note', 'note') : ''}${
      kinds.has('date') ? key('date', 'rendez-vous', tel) : ''}${kinds.has('meet') ? key('meet', 'écrire ensemble') : ''}${kinds.has('chapter') ? key('chap', s.group ? 'partie à finir' : 'chapitre à boucler', tel) : ''}</p>`;
  }

  function gridHTML() {
    const first = mondayOf(month + '-01');
    const weeks = Math.ceil((diffDays(first, lastDay(month)) + 1) / 7);
    const shown = [];
    let html = `<div class="ag-grid" role="grid" aria-label="${esc(fmtMonth(month))}"><div role="row" class="ag-row7">`
      + WEEK.map(d => `<span role="columnheader" class="ag-wd" aria-label="${WD_NAMES[d]}">${WD_LETTERS[d]}</span>`).join('') + '<span role="columnheader" class="ag-wd ag-sum">Total</span></div>';
    for (let w = 0; w < weeks; w++) {
      const week = Array.from({ length: 7 }, (_, i) => addDays(first, w * 7 + i));
      const n = sumOf(week);
      shown.push(...week);
      html += `<div role="row" class="ag-row7">${week.map(cellHTML).join('')}<span role="gridcell" class="ag-sum"${n >= 0.05 ? ` aria-label="${saidPages(n)} dans la semaine">${fmt1(n)}` : '>'}</span></div>`;
    }
    return `${html}</div><div class="ag-foot">${legendHTML(shown)}</div>`;
  }

  /** Sous le mois : un rendez-vous, une pause, et l'envoi vers son propre agenda. */
  function toolsHTML() {
    const today = todayKey();
    const [from, to] = span || [day >= today ? day : today, ''];
    const end = `<div class="ag-links"><button type="submit" class="btn btn-dark btn-sm">Ajouter</button>${link('add', 'Annuler')}</div></form>`;
    if (adding === 'date') return `<form class="ag-form" data-ag="date-add">
        <label class="form-label" for="agDateName">Un rendez-vous, une échéance</label>
        <input type="text" id="agDateName" class="form-control" maxlength="120" autocomplete="off" placeholder="${esc(ctx.words().dates)}" />
        <div class="ag-slot"><label><span class="ag-lbl">Le</span><input type="date" id="agDateDay" class="form-control" value="${from}" required /></label>
          <label><span class="ag-lbl">À <span class="opt">(facultatif)</span></span><input type="time" id="agDateTime" class="form-control" /></label></div>
        ${end}`;
    if (adding === 'pause') return `<form class="ag-form" data-ag="pause-add">
        <label class="form-label" for="agPauseKind">Une pause</label>
        <select id="agPauseKind" class="form-control">${ctx.pauseChoices().map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select>
        <div class="ag-slot"><label><span class="ag-lbl">Du</span><input type="date" id="agPauseFrom" class="form-control" value="${from}" /></label>
          <label><span class="ag-lbl">Au</span><input type="date" id="agPauseTo" class="form-control" value="${to}" /></label></div>
        <p class="form-hint" id="agPauseSaid" aria-live="polite">Rien n'${to && to < today ? 'était' : 'est'} attendu ces jours-là, et votre série est gardée.</p>
        ${end}`;
    const plus = (v, ic, text, full) => `<button type="button" class="btn btn-neutral btn-sm" data-ag="add" data-v="${v}" aria-label="${full}">${icon(ic, 'ic-sm')}${text}</button>`;
    return `${plus('date', 'plus', 'Rendez-vous', 'Ajouter un rendez-vous')}${plus('pause', 'coffee', 'Pause, congés', 'Pause, congés : en prévoir')}
      <p class="ag-send">${link('export', 'Envoyer vers Google Agenda ou mon téléphone')}</p>${sentHTML()}`;
  }

  /** Ce que la pause demandera aux autres jours, dit avant de l'ajouter. */
  function sayPause() {
    const el = $('agPauseSaid');
    if (!el) return;
    const from = $('agPauseFrom').value;
    const to = $('agPauseTo').value || from;
    const s = st();
    const ok = isDayKey(from) && isDayKey(to) && to >= from && diffDays(from, to) <= 730;
    const more = ok ? ctx.shift(ctx.share(s.pauses), ctx.share([...s.pauses, { from, to, kind: 'autre' }]), { must: 'Le reste du temps, il faudra' }) : '';
    el.textContent = typo(`Rien n'${ok && to < todayKey() ? 'était' : 'est'} attendu ces jours-là, et votre série est gardée.${more ? ` ${more}` : ''}`);
  }

  /* ---------- Le jour choisi ---------- */

  const row = (when, what, act = '', cls = '') => `<li class="ag-row${cls ? ' ' + cls : ''}"><span class="ag-when">${when}</span><div class="ag-what">${what}</div>${act}</li>`;
  const cross = (name, v, label) => `<button type="button" class="je-del" data-ag="${name}" data-v="${esc(String(v))}" title="${esc(label)}" aria-label="${esc(label)}">${icon('x')}</button>`;
  const link = (name, text, v = '') => `<button type="button" class="link-btn" data-ag="${name}"${v !== '' ? ` data-v="${esc(String(v))}"` : ''}>${text}</button>`;

  function dayTitle(k) {
    const gap = diffDays(todayKey(), k);
    const near = gap === 0 ? 'Aujourd\'hui' : gap === 1 ? 'Demain' : gap === -1 ? 'Hier' : '';
    const long = fmtLong(k) + (k.slice(0, 4) !== todayKey().slice(0, 4) ? ' ' + k.slice(0, 4) : '');
    return near ? `<h2 class="card-title">${near}</h2><span class="card-sub">${long.toLowerCase()}</span>` : `<h2 class="card-title">${long}</h2>`;
  }

  /** Corriger un jour : le nombre, la partie d'où viennent les pages, et ce que cela changera, dit avant. Un seul geste. */
  function fixHTML(k, c) {
    const parts = ctx.fixParts(k);
    const aim = ctx.fixAim(k);
    const opt = p => `<option value="${esc(p.id)}"${p.id === aim ? ' selected' : ''}>${esc(p.title.length > 60 ? p.title.slice(0, 59) + '…' : p.title)}</option>`;
    let html = '';
    for (let i = 0; i < parts.length;) {
      let j = i + 1;
      while (parts[i].ch && j < parts.length && parts[j].ch === parts[i].ch) j++;
      const own = parts.slice(i, j).map(opt).join('');
      html += parts[i].ch ? `<optgroup label="${esc(parts[i].ch)}">${own}</optgroup>` : own;
      i = j;
    }
    return `<li class="ag-row ag-edit"><form data-ag="pages-set">
        <label class="form-label" for="agPages">Pages écrites ce jour-là</label>
        <input type="text" id="agPages" class="form-control ag-pages" inputmode="decimal" autocomplete="off" value="${fmt1(Math.max(0, c.written))}" aria-describedby="agFixSaid" />
        ${html ? `<label class="form-label" for="agPart">Dans quelle partie ?</label>
        <select id="agPart" class="form-control">${html}<option value=""${aim ? '' : ' selected'}>Ne pas toucher au plan</option></select>` : ''}
        <p class="form-hint" id="agFixSaid" aria-live="polite">${html ? '' : esc(typo(ctx.fixSaid(k, 0, '')))}</p>
        <div class="ag-links"><button type="submit" class="btn btn-dark btn-sm">Corriger</button>${link('form', 'Annuler')}</div>
        <p class="ag-other">${link('form', 'Ces pages sont d\'un autre jour', 'move')}</p></form></li>`;
  }
  const typedPages = () => { const x = ctx.readLength($('agPages').value); return x ? Math.min(999, x.pages) : null; };
  function sayFix() {
    const el = $('agFixSaid');
    if (!el || !$('agPart')) return;
    const v = typedPages();
    el.textContent = v === null ? '' : typo(ctx.fixSaid(day, v, $('agPart').value));
  }

  /** Écrites hier, comptées aujourd'hui (un document relu le lendemain) : les pages passent au bon jour. */
  function moveHTML(k) {
    return `<li class="ag-row ag-edit"><form data-ag="pages-move">
        <label class="form-label" for="agMoveTo">Ces pages ont été écrites le</label>
        <input type="date" id="agMoveTo" class="form-control ag-date" max="${todayKey()}" value="${addDays(k, -1)}" required />
        <div class="ag-links"><button type="submit" class="btn btn-dark btn-sm">Déplacer</button>${link('form', 'Annuler')}</div></form></li>`;
  }

  function dayHTML() {
    const k = day;
    const s = st();
    const c = look(k);
    const future = !c.past && !c.today;
    const rows = [];

    if (!future) {
      // Ce qui a été fait
      const more = workBits(0, c.rework, c.cut);
      const where = ctx.parts(k);
      // Une note du jour dit déjà sa partie et ses pages, juste au-dessous : ne pas l'écrire deux fois
      const noted = s => c.entries.reduce((n, e) => n + (e && e.n && !e.k && partNow(st(), e.s) === s ? Number(e.p) || 0 : 0), 0);
      const told = [...(where.every(x => x.s && x.p && Math.abs(noted(x.s) - x.p) < 0.06) ? [] : placesOf(where)), ...more];
      // Dans un groupe, le jour est à tout le monde : il se corrige partie par partie, dans le plan
      if (form === 'pages' && !s.group) rows.push(fixHTML(k, c));
      else if (form === 'move' && !s.group) rows.push(moveHTML(k));
      else if (c.written >= 0.05) rows.push(row(`<b>${fmt1(c.written)}${NB}p.</b>`, `${c.written >= 1.95 ? 'écrites' : 'écrite'}${told.map(t => `<small>${esc(t)}</small>`).join('')}`, s.group ? link('team', 'Voir') : link('form', 'Corriger', 'pages'), 'ag-done'));
      else if (more.length) rows.push(row(icon('pencil', 'ic-sm'), esc(cap(more.join(', '))), s.group ? '' : link('form', 'Changer de jour', 'move'), 'ag-done'));
      if (c.away) for (const x of c.away.by) rows.push(row(x.w >= 0.05 ? `<b>${fmt1(x.w)}${NB}p.</b>` : icon('pencil', 'ic-sm'), `${x.w >= 0.05 ? (x.w >= 1.95 ? 'écrites' : 'écrite') : 'Texte repris'}<small>${esc(x.name)}</small>`, '', 'ag-done'));
      if (c.secs >= 60 || c.won) rows.push(row(icon(c.won ? 'check' : 'clock', 'ic-sm'), `${c.secs >= 60 ? `${fmtDuration(Math.floor(c.secs / 60))} d'écriture` : 'Défi réussi'}${c.won && c.secs >= 60 ? '<small>défi réussi</small>' : ''}`, '', c.won ? 'ag-win' : ''));
      c.entries.forEach((e, i) => {
        if (!e || (!e.n && !e.k)) return;
        const meta = [e.p ? `+${fmt1(e.p)}${NB}p.` : '', e.s && !e.k ? sectionLabel(e.s) : ''].filter(Boolean).join(' · ');
        const what = e.k ? (e.k === 'joker' ? 'Supprimer le joker' : 'Supprimer cette journée') : 'Supprimer la note';
        rows.push(row(icon(e.k ? (e.k === 'joker' ? 'coffee' : 'book') : 'note', 'ic-sm'),
          `${e.k ? `<b>${esc(ctx.kindName(e.k))}</b>${e.k === 'joker' ? '<small>Une journée off. Votre série continue ; un joker par semaine.</small>' : ''}` : ''}${e.n ? `<span class="ag-note">${esc(e.n)}</span>` : ''}${meta ? `<small>${esc(meta)}</small>` : ''}`, cross('note-off', i, what)));
      });
    }
    // Ce qui est prévu : l'échéance, ce qui n'a pas d'heure, puis d'heure en heure
    const plan = [];
    const at = (t, html) => plan.push({ t: t || '', html });
    if (c.session) {
      at(c.session.time, form === 'session'
        ? `<li class="ag-row ag-edit"><div class="ag-slot">${slotInputs(c.session.time, c.session.minutes, k, ['agSesTime', 'agSesDur'])}</div>
          <div class="ag-links">${link('session-off', 'Retirer la séance')}${link('form', 'Terminé')}</div></li>`
        : row(fmtHour(c.session.time), `Séance d'écriture<small>${fmtDuration(c.session.minutes)}</small>`, link('form', 'Modifier', 'session')));
    }
    if (c.pause && (future || c.today || !isDayOff(c.pause))) {
      at('', isDayOff(c.pause)
        ? row('', 'Pas de séance ce jour-là')
        : row(icon('coffee', 'ic-sm'), `${esc(ctx.pauseName(c.pause.kind))}<small>${pauseSpan(c.pause)}</small>`, c.pause.to >= todayKey() ? cross('pause-off', s.pauses.indexOf(c.pause), 'Retirer cette pause') : ''));
    }
    for (const m of c.marks) {
      if (m.kind === 'date') at(m.time, row(m.time ? fmtHour(m.time) : icon('bookmark', 'ic-sm'), esc(m.text), cross('date-off', m.i, 'Supprimer ce rendez-vous')));
      else if (m.kind === 'meet') {
        ctx.meet.ask(m.meet.id);
        at(m.time, row(fmtHour(m.time), `${esc(m.text)}<small>${fmtDuration(m.meet.len)}${m.meet.who ? `, avec ${esc(m.meet.who)}` : ''}</small>`, link('meet', m.meet.open ? 'Rejoindre' : 'Voir', m.meet.id)));
      } else if (m.kind === 'chapter') at('', row(icon('flag', 'ic-sm'), `${esc(m.text)}<small>${esc(m.said)}</small>`));
      else if (m.kind === 'deadline') plan.unshift({ t: '', html: row(icon('flag', 'ic-sm'), `<b>${esc(m.text)}</b>`, k === s.deadline && !m.other ? link('due', 'Modifier') : '', 'ag-dead') });
      else at('', row(icon('flag', 'ic-sm'), esc(m.text)));
    }
    rows.push(...plan.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)).map(x => x.html));

    // Le geste du jour, puis ce que l'on peut ajouter
    const plus = (name, v, word, full) => `<button type="button" class="btn btn-neutral btn-sm" data-ag="${name}"${v ? ` data-v="${v}"` : ''} title="${full}" aria-label="${full}">${icon('plus', 'ic-sm')}${word}</button>`;
    const acts = [];
    if (future && !c.session) acts.push(plus('session-on', '', 'Séance', 'Prévoir une séance'));
    if (c.today) acts.push(plus('log', 'note', 'Note', 'Ajouter une note'));
    const t = c.today ? ctx.today() : null;
    const main = t ? `<button type="button" class="btn btn-neutral btn-block" data-ag="go">${t.icon ? icon(t.icon, 'ic-sm') : ''}${esc(t.label)}</button>`
      : c.past ? '<button type="button" class="btn btn-neutral btn-block" data-ag="log">Compléter ce jour</button>' : '';

    return `<div class="card-head">${dayTitle(k)}</div>
      ${rows.length ? `<ul class="ag-list">${rows.join('')}</ul>` : `<p class="ag-empty">${c.today && ctx.todaySaid() ? esc(typo(ctx.todaySaid())) : future || c.today ? 'Rien de prévu.' : 'Rien de noté ce jour-là.'}</p>`}
      ${main || acts.length ? `<div class="ag-acts">${main}${acts.join('')}</div>` : ''}`;
  }

  /** Où sont allées les pages d'un jour : une ligne par partie, avec ses pages dès qu'il y en a plusieurs. */
  function placesOf(where) {
    if (!where.some(x => x.title)) return [];
    if (where.length === 1) return [where[0].title];
    const shown = where.length > 5 ? where.slice(0, 4) : where;
    const others = where.slice(shown.length);
    const line = (p, title) => (p ? `${fmt1(p)}${NB}p. · ${title}` : title);
    return [...shown.map(x => line(x.p, x.title || 'partie non précisée')), ...(others.length ? [line(tenth(others.reduce((n, x) => n + x.p, 0)), `${others.length} autres parties`)] : [])];
  }

  const pauseSpan = p => (p.from === p.to ? `le ${fmtShort(p.from)}` : `du ${fmtShort(p.from)} au ${fmtShort(p.to)}`);

  /* ---------- Mes notes ---------- */

  function notesHTML() {
    const s = st();
    const all = Object.keys(s.journal).filter(k => (s.journal[k] || []).some(e => e && e.n)).sort().reverse();
    if (!all.length) return '';
    const inMonth = all.filter(k => monthOf(k) === month);
    const list = allNotes ? all.slice(0, 200) : inMonth;
    const html = list.map(k => {
      const lines = s.journal[k].filter(e => e && e.n).map(e => {
        const meta = [e.p ? `+${fmt1(e.p)}${NB}p.` : '', e.k ? '' : e.s ? sectionLabel(e.s) : ''].filter(Boolean).join(' · ');
        return `<div class="je-line">${e.k ? `<span class="je-kind">${esc(ctx.kindName(e.k))}</span>` : ''}<span class="je-text">${esc(e.n)}</span>${meta ? `<span class="je-meta">${esc(meta)}</span>` : ''}</div>`;
      }).join('');
      return `<div class="je"><button type="button" class="je-date link-btn" data-ag="goto" data-v="${k}">${esc(cap(frDate(k, { weekday: 'short', day: 'numeric', month: 'short', ...(k.slice(0, 4) !== todayKey().slice(0, 4) ? { year: 'numeric' } : {}) })))}</button><div class="je-notes">${lines}</div></div>`;
    }).join('');
    const rest = all.length > inMonth.length;
    return `<div class="card-head"><h2 class="card-title">Mes notes</h2><span class="card-sub">${allNotes ? `${all.length} jour${all.length > 1 ? 's' : ''}` : fmtMonth(month).toLowerCase()}</span></div>
      ${html || '<p class="ag-empty">Aucune note ce mois-ci.</p>'}
      ${rest ? `<p class="ag-allnotes">${link('all-notes', allNotes ? 'Seulement ce mois-ci' : `Toutes mes notes (${all.length} jour${all.length > 1 ? 's' : ''})`)}</p>` : ''}`;
  }

  /* ---------- L'en-tête ---------- */

  function leadText() {
    const s = st();
    const w = ctx.words();
    const today = todayKey();
    const nx = nextSession(s, new Date(), ctx.won(today) || !!s.chrono);      // le chrono tourne : la séance du jour est commencée
    const bits = [];
    // Un rendez-vous d'écriture compte autant qu'une séance : le premier des deux
    const at = x => x.day + x.time;
    const next = ctx.meets(today, addDays(today, 13)).sort((a, b) => (at(a) < at(b) ? -1 : 1)).reduce((a, b) => (a && at(a) <= at(b) ? a : b), nx);
    if (next) bits.push(`Prochaine séance ${sayWhen(next.day)} à ${fmtHour(next.time)}.`);
    if (s.deadline && s.deadline >= today) {
      const n = diffDays(today, s.deadline);
      bits.push(s.deadlineMonth ? `${w.dl.aimed} en ${frDate(s.deadline, { month: 'long', year: 'numeric' })}.`
        : n === 0 ? `${w.dl.N} aujourd'hui.` : `${w.dl.N} dans ${n}${NB}jour${n > 1 ? 's' : ''}.`);
    }
    return bits.join(' ') || 'Ce que vous avez écrit, ce que vous avez prévu.';
  }

  /* ---------- Affichage ---------- */

  const fill = (id, html, force) => fillBlock($(id), html, force);

  function render(force = '') {
    if (!root || !visible()) return;
    const today = todayKey();
    if (!day) day = today;
    if (!month) month = monthOf(day);
    if (form === 'session' && day < today) form = '';        // une séance ne s'ajoute pas au passé ; des pages s'y corrigent, ou changent de jour
    readMarks();
    const lead = $('agLead');
    if (lead) lead.textContent = typo(leadText());
    fill('agHead', headHTML());
    fill('agGrid', gridHTML());
    // Un formulaire ouvert n'est pas redessiné quand l'heure avance ou qu'un autre jour est touché : ce que l'on y tape reste,
    // et son bouton ne bouge pas sous le doigt
    const now = form && `${day}/${form}`;
    if (!now || now !== openDay || force === 'day') { fill('agDay', dayHTML(), force === 'day'); openDay = now; }
    if (!adding || adding !== openTool || force === 'tools') { fill('agTools', toolsHTML(), force === 'tools'); openTool = adding; }
    const notes = notesHTML();
    $('agNotes').classList.toggle('hidden', !notes);
    fill('agNotes', notes);
  }

  const visible = () => root && !root.classList.contains('hidden');

  function mount(el) {
    if (root === el) return;
    root = el;
    root.innerHTML = `
      <header class="page-head"><div>
        <h1 class="page-title">Agenda</h1>
        <p class="page-lead" id="agLead"></p>
      </div><button type="button" class="btn btn-neutral btn-sm" onclick="openMethods()" title="Des méthodes d'écriture : commencer, tenir, avancer, relire">Méthodes</button></header>
      <div class="board ag-board">
        <div class="col-main">
          <section class="df" id="dfHero" aria-label="Le défi du jour"><img class="df-ph" src="photos/defi.webp" alt="" width="1068" height="708" decoding="async" /><div id="dfBody"></div><p class="visually-hidden" id="dfSay" role="status"></p></section>
          <section class="card ag-cal" aria-label="Le calendrier"><div class="ag-head" id="agHead"></div><div id="agGrid"></div><div class="ag-tools" id="agTools"></div></section>
          <section class="card ag-notes hidden" id="agNotes" aria-label="Mes notes"></section>
        </div>
        <div class="col-side">
          <section class="card df-week hidden" id="dfWeek" aria-label="Ma semaine"></section>
          <section class="card ag-day" id="agDay" aria-label="Le jour choisi"></section>
        </div>
      </div>`;
    root.addEventListener('click', onClick);
    root.addEventListener('change', onChange);
    root.addEventListener('input', e => {
      if (e.target.id === 'agPages' || e.target.id === 'agPart') sayFix();
      if (e.target.id === 'agPauseFrom' || e.target.id === 'agPauseTo') sayPause();
    });
    root.addEventListener('submit', onSubmit);
    root.addEventListener('keydown', onKey);
    root.addEventListener('focusout', () => setTimeout(() => { if (['agDay', 'agTools'].some(id => $(id) && $(id)._late)) render(); }, 0));
  }

  /* ---------- Les gestes ---------- */

  /** stay : le jour est à l'écran, dans le mois affiché ou au bord ; le calendrier ne bouge pas sous le doigt. */
  function pick(k, { focus = false, stay = false } = {}) {
    if (!isDayKey(k)) return;
    const left = !!form && k !== day;
    if (k !== day) form = '';
    day = k;
    if (!stay) month = monthOf(k);
    render(left ? 'day' : '');              // sur certains téléphones, le champ que l'on quitte garde la main : la journée change quand même
    if (focus) { const b = root.querySelector(`.ag-cell[data-v="${k}"]`); if (b) b.focus({ preventScroll: true }); }
  }

  /** Un rendez-vous ou une pause en cours d'ajout : le jour que l'on touche dans le calendrier devient le sien, sans rien effacer. */
  function dated() {
    const f = adding && $(adding === 'date' ? 'agDateDay' : 'agPauseFrom');
    if (!f || (day < todayKey() && !span)) return;
    f.value = day;
    if (adding !== 'pause') return;
    const to = $('agPauseTo');
    if (to.value && to.value < day) to.value = '';
    sayPause();
  }

  /** Ce que la barre du bas couvre de l'écran, au téléphone. */
  function foot() {
    const bar = document.querySelector('.tabbar');
    return bar && bar.getClientRects().length ? bar.offsetHeight : 0;
  }

  /** Un jour demandé d'ailleurs : le calendrier et ce jour-là arrivent ensemble à l'écran, sous la carte du défi. */
  function reveal(smooth = false) {
    const cal = root && root.querySelector('.ag-cal');
    const one = $('agDay');
    if (!cal || !one) return;
    const y = window.scrollY;
    const top = cal.getBoundingClientRect().top + y - 12;
    const box = one.getBoundingClientRect();
    const end = Math.min(box.bottom + y - (window.innerHeight - foot()) + 12, box.top + y - 12);
    window.scrollTo({ top: Math.max(0, top, end), behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
  }

  /** Sur un écran étroit, le jour touché se lit sous le calendrier : on descend juste assez pour le voir, sans faire sortir la case touchée. */
  function peek() {
    const cal = root.querySelector('.ag-cal').getBoundingClientRect();
    const one = $('agDay').getBoundingClientRect();
    const room = window.innerHeight - foot();
    if (one.top + 110 <= room) return;
    const cell = root.querySelector(`.ag-cell[data-v="${day}"]`);
    const by = Math.min(Math.max(cal.top - 12, Math.min(one.bottom + 12, one.top + 170) - room), cell ? cell.getBoundingClientRect().top - 12 : Infinity);
    if (by > 0) window.scrollBy({ top: by, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  /** Une séance à cette date : l'horaire habituel n'a pas besoin d'être noté, un autre l'est. */
  function setSession(k, time, minutes) {
    const s = st();
    const usual = weekly(s, k);
    const rest = (s.sessions || []).filter(x => x.d !== k);
    s.sessions = usual && usual[0] === time && usual[1] === minutes ? rest : cleanSessions([...rest, { d: k, t: time, m: minutes }]);
  }

  const undoable = (text, back) => {
    const restore = ctx.undo();
    return () => toast(text, '', { undo: true, action: { label: 'Annuler', fn: () => restore(back) } });
  };

  const DO = {
    day: v => { pick(v, { stay: true }); dated(); if (!adding) peek(); },
    goto: v => { pick(v); reveal(true); },
    month: v => { month = shiftMonth(month, Number(v)); day = month === monthOf(todayKey()) ? todayKey() : month + '-01'; form = ''; render(); },
    now: () => pick(todayKey()),
    meet: v => ctx.meet.go(v),
    form: v => {
      form = v || '';
      render('day');
      const f = $({ pages: 'agPages', move: 'agMoveTo' }[form] || 'agSesTime');
      if (!form || !f) return;
      f.focus({ preventScroll: true });
      if (form === 'pages') f.select();
      reveal(true);                            // le bouton « Corriger » ne reste pas sous la barre du bas
    },
    go: () => ctx.today().go(),
    log: v => ctx.log('write', day, v === 'note'),
    due: () => ctx.due(),
    team: () => ctx.openDay(day),
    'note-off': v => ctx.deleteNote(day, Number(v)),
    'session-on': () => {
      const s = st();
      const p = pauseOn(s.pauses, day);
      if (isDayOff(p)) s.pauses = s.pauses.filter(x => x !== p);            // une séance retirée revient, à son horaire habituel
      if (!sessionOn(s, day)) setSession(day, ...(s.writingDays.length ? [s.sessionsOn ? s.sessionTime : likelyHour(s), s.sessionMinutes] : [likelyHour(s), 90]));
      form = 'session';
      ctx.changed();
      const f = $('agSesTime');
      if (f) f.focus({ preventScroll: true });
    },
    'session-off': () => {
      const s = st();
      const skip = !!weekly(s, day);           // une séance posée à la main s'enlève sans rien changer d'autre à ce jour
      const say = undoable(skip ? 'Séance retirée. Ce jour-là ne comptera pas dans votre série.' : 'Séance retirée.', 'Séance remise.');
      s.sessions = (s.sessions || []).filter(x => x.d !== day);
      if (skip) addPause(day, day, 'autre');
      form = '';
      ctx.changed();
      say();
    },
    'date-off': v => {
      const s = st();
      const say = undoable('Rendez-vous supprimé.', 'Rendez-vous remis.');
      s.dates = (s.dates || []).filter((x, i) => i !== Number(v));
      ctx.changed();
      say();
    },
    add: (v, days = null) => {
      adding = v || '';
      span = days;
      render('tools');
      const f = $({ date: 'agDateName', pause: 'agPauseKind' }[adding]) || $('agTools').querySelector('button');
      if (f) f.focus({ preventScroll: true });
      if (!adding) return;
      $('agTools').style.scrollMarginBottom = `${foot() + 12}px`;          // « Ajouter » ne reste pas sous la barre du bas
      $('agTools').scrollIntoView({ block: 'nearest' });
    },
    'pause-off': v => {
      const s = st();
      const say = undoable('Pause retirée.', 'Pause remise.');
      s.pauses = s.pauses.filter((x, i) => i !== Number(v));
      ctx.changed();
      say();
    },
    'all-notes': () => { allNotes = !allNotes; render(); },
    export: () => openExport(),
    'sent-yes': () => { confirmSent(); render('tools'); },
  };

  function addPause(from, to, kind) {
    const s = st();
    s.pauses = [...s.pauses, { from, to, kind: isPauseKind(kind) ? kind : 'autre' }]
      .sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0)).slice(-MAX_PAUSES);
  }

  function onClick(e) {
    const b = e.target.closest('button[data-ag]');
    if (!b || !root.contains(b) || b.type === 'submit') return;
    const fn = DO[b.dataset.ag];
    if (fn) fn(b.dataset.v);
  }

  function onChange(e) {
    const el = e.target;
    if (!el.dataset.set) return;
    const v = el.dataset.v;
    const box = el.closest('.ag-slot');
    const time = box.querySelector('[data-set="time"]').value;
    const minutes = clamp(parseInt(box.querySelector('[data-set="dur"]').value, 10) || 90, SESSION_MIN, SESSION_MAX);
    if (!/^\d{2}:\d{2}$/.test(time)) return;             // heure effacée : on garde la précédente
    if (!isDayKey(v)) return;
    setSession(v, time, minutes);
    ctx.changed(true);
  }

  function onSubmit(e) {
    const f = e.target;
    e.preventDefault();
    const s = st();
    if (f.dataset.ag === 'pages-set') {
      const v = typedPages();
      if (v === null) { toast('Indiquez un nombre de pages.', 'warn'); return; }
      const part = $('agPart') ? $('agPart').value : '';
      const set = n => { form = ''; ctx.fixDay(day, n, part); render('day'); };
      if (!ctx.askWords($('agPages').value, n => set(Math.min(999, n)), look(day).written)) set(v);        // « 400 » : des pages, ou des mots ?
      return;
    }
    if (f.dataset.ag === 'pages-move') {
      const to = $('agMoveTo').value;
      if (!isDayKey(to) || to > todayKey()) { toast('Choisissez un jour passé.', 'warn'); return; }
      form = '';
      if (to !== day && ctx.moveDay(day, to)) pick(to);
      else render('day');
      return;
    }
    if (f.dataset.ag === 'date-add') {
      const n = $('agDateName').value.trim();
      const d = $('agDateDay').value;
      if (!n) { $('agDateName').focus(); return; }
      if (!isDayKey(d)) { toast('Indiquez le jour.', 'warn'); return; }
      s.dates = cleanDates([...(s.dates || []), { d, t: $('agDateTime').value, n }]);
      adding = '';
      document.activeElement.blur();
      day = d;
      month = monthOf(d);
      ctx.changed();
      // Le Journal ne sonne pas tout seul : l'agenda du téléphone, lui, prévient
      toast(`Ajouté ${sayWhen(d)} : ${n}`, 'success', d >= todayKey() ? { duration: 9000, action: { label: 'Me le rappeler', fn: () => openExport() } } : {});
    } else if (f.dataset.ag === 'pause-add') {
      const from = $('agPauseFrom').value;
      const to = $('agPauseTo').value || from;
      if (!isDayKey(from) || !isDayKey(to)) { toast('Indiquez le premier jour de la pause.', 'warn'); return; }
      if (to < from) { toast('La fin de la pause vient avant son début.', 'warn'); return; }
      if (diffDays(from, to) > 730) { toast('Cette pause dépasse deux ans.', 'warn'); return; }
      // Ce que la pause demande aux autres jours se redit une fois ajoutée, avec l'avant et l'après
      const before = ctx.share(s.pauses);
      const restore = ctx.undo();
      addPause(from, to, $('agPauseKind').value);
      adding = '';
      document.activeElement.blur();
      day = from;
      month = monthOf(from);
      ctx.changed();
      toast(`Pause ajoutée. ${ctx.shift(before, ctx.share(s.pauses)) || 'Votre série est gardée.'}`, 'success',
        { undo: true, action: { label: 'Annuler', fn: () => restore('Pause retirée.') } });
    }
  }

  function onKey(e) {
    const cell = e.target.closest('.ag-cell');
    if (!cell || e.ctrlKey || e.metaKey || e.altKey) {
      if (e.key === 'Escape' && (form || adding) && e.target.closest('.ag-form, .ag-edit')) {
        e.stopPropagation();
        const back = placeOf(document.activeElement);
        const opener = `[data-ag="add"][data-v="${adding}"]`;          // le bouton qui avait ouvert ce formulaire
        form = '';
        adding = '';
        document.activeElement.blur();
        render();
        const to = $('agTools').querySelector(opener) || back();
        if (to) to.focus({ preventScroll: true });
      }
      return;
    }
    const k = cell.dataset.v;
    const wd = (weekday(k) + 6) % 7;
    const sameDay = n => { const m = shiftMonth(monthOf(k), n); const last = Number(lastDay(m).slice(8)); return `${m}-${pad(Math.min(last, Number(k.slice(8))))}`; };
    const to = {
      ArrowLeft: () => addDays(k, -1), ArrowRight: () => addDays(k, 1), ArrowUp: () => addDays(k, -7), ArrowDown: () => addDays(k, 7),
      Home: () => addDays(k, -wd), End: () => addDays(k, 6 - wd), PageUp: () => sameDay(-1), PageDown: () => sameDay(1),
    }[e.key];
    if (!to) return;
    e.preventDefault();
    pick(to(), { focus: true });
    dated();
  }

  /* ============================================================
     ENVOYER VERS MON AGENDA
     Le site ne voit pas l'agenda de la personne : ouvrir un événement chez Google, ou télécharger un fichier, n'y met
     encore rien. La fenêtre dit donc l'étape qui manque et retient la réponse (calSent, voir core.js) : on sait
     ensuite si les séances y sont, ou si elles ont changé depuis.
  ============================================================ */
  const on = id => { const el = $(id); return !!el && el.checked && !el.disabled; };
  const opened = new Set();                               // les événements ouverts dans Google Agenda depuis cette fenêtre
  const again = new Set();                                // ceux qui y sont déjà, mais que l'on recoche pour les renvoyer
  let fine = null;                                        // ce qui vient d'être confirmé : [en gras, la suite]

  /* ---------- Ce qui y est déjà ---------- */

  const GOOGLE = 'https://calendar.google.com/calendar/';
  const sessionUid = i => (i ? `jdb-sessions-${i}@lejournaldebord.org` : 'jdb-sessions@lejournaldebord.org');
  const sessionRule = g => `FREQ=WEEKLY;BYDAY=${byDay(g.days)}`;
  /** L'empreinte d'un événement : s'il change de jour, d'heure ou de durée, il est de nouveau à envoyer. */
  const markOf = e => shortHash([e.uid, e.rrule ? e.rrule.replace(/;UNTIL=[^;]*/, '') : e.date || e.start, e.time || '', e.minutes || ''].join('|'));
  const pauseMark = p => '-' + shortHash(`${p.from}/${p.to}`);
  const kept = e => { const m = markOf(e); const c = st().calSent; return !again.has(m) && (c.s.includes(m) || c.k.includes(m)); };

  /** Les empreintes des séances telles qu'elles sont réglées aujourd'hui. */
  function sessionMarks() {
    const s = st();
    const today = todayKey();
    return [
      ...(s.sessionsOn ? sessionGroups(s) : []).map((g, i) => markOf({ uid: sessionUid(i), rrule: sessionRule(g), time: g.time, minutes: g.minutes })),
      ...(s.sessions || []).filter(x => x.d >= today).map(x => markOf({ uid: `jdb-s-${x.d}@lejournaldebord.org`, start: x.d, time: x.t, minutes: x.m })),
    ];
  }
  /** Où en sont les séances : '' (jamais envoyées), 'wait' (ouvertes, sans réponse), 'in' (elles y sont) ou 'old' (elles ont changé depuis). */
  function sentState() {
    const c = st().calSent;
    const now = sessionMarks();
    if (!now.length) return '';
    if (now.every(m => c.s.includes(m))) return 'in';
    if (c.w && c.w.k.some(m => now.includes(m))) return 'wait';
    return c.d ? 'old' : '';
  }
  const sentToday = () => st().calSent.d === todayKey();
  const sentOn = () => frDate(st().calSent.d, { day: 'numeric', month: 'long' });
  const sinceSent = () => (sentToday() ? 'aujourd\'hui' : `le ${sentOn()}`);
  const ofSent = () => (sentToday() ? 'd\'aujourd\'hui' : `du ${sentOn()}`);

  /** En une phrase, pour « Régler » (defis.js) : '' tant que rien n'est parti. */
  function sentText() {
    const now = sentState();
    return now === 'in' ? `Elles y sont depuis ${sinceSent()}.` : now === 'old' ? `Elles ont changé depuis l'envoi ${ofSent()} : renvoyez-les.` : '';
  }
  /** L'agenda où sont parties les séances. Celui du Journal s'appelle « Agenda » : on dit toujours lequel. */
  const thereIn = () => (st().calSent.v === 'google' ? 'dans Google Agenda' : 'dans l\'agenda de votre appareil');
  /** Une ligne sous le calendrier. */
  function sentHTML() {
    const now = sentState();
    const c = st().calSent;
    const html = now === 'in' ? `${icon('check', 'ic-sm')}Vos séances sont ${thereIn()} depuis ${sinceSent()}.`
      : now === 'old' ? `Vos séances ont changé depuis l'envoi ${ofSent()}.`
      : now === 'wait' ? `${typo(c.w.v === 'google' ? 'Vos séances sont-elles enregistrées dans Google Agenda ?' : 'Avez-vous ouvert le fichier téléchargé, pour l\'ajouter à votre agenda ?')} ${link('sent-yes', 'Oui')}` : '';
    return html && `<p class="ag-sent">${html}</p>`;
  }

  /** Une pause, ou une séance retirée, que l'autre agenda ne connaît pas : il préviendra quand même ces jours-là. */
  function unknownPause() {
    const s = st();
    const today = todayKey();
    const works = p => { for (let k = p.from < today ? today : p.from, n = 0; k <= p.to && n < 400; k = addDays(k, 1), n++) if (s.writingDays.includes(weekday(k))) return true; return false; };
    return s.pauses.find(p => p.to >= today && !s.calSent.k.includes(pauseMark(p)) && works(p)) || null;
  }
  function stateHTML(now) {
    if (now === 'old') return `<p>${typo(`Vos séances ont changé depuis l'envoi ${ofSent()}. Renvoyez-les, puis supprimez les anciennes ${thereIn()}.`)}</p>`;
    if (now !== 'in') return '';
    const p = unknownPause();
    const google = st().calSent.v === 'google';
    return `<p>${icon('check', 'ic-sm')}<b>Vos séances sont ${thereIn()}</b> depuis ${sinceSent()}.${google ? ` <a href="${GOOGLE}r" target="_blank" rel="noopener noreferrer" aria-label="Ouvrir Google Agenda">L'ouvrir</a>` : ''}</p>${
      !p ? '' : `<p>${typo(isDayOff(p) ? `Il vous préviendra quand même ${pauseSpan(p)}, où vous avez retiré la séance : supprimez-la aussi là-bas.`
        : `Il vous préviendra quand même pendant votre pause, ${pauseSpan(p)} : supprimez-y les séances de ces jours-là.`)}</p>`}`;
  }

  /** Ce qui est ouvert, ou téléchargé : on attend de savoir si c'est dans l'agenda. */
  function wait(v, k, n) {
    st().calSent.w = { d: todayKey(), v, k, n };
    fine = null;
    updateExport();
    ctx.changed(true);
  }
  /** « C'est fait » : ce qui attendait y est. Les séances y sont quand toutes y sont. */
  function confirmSent() {
    const c = st().calSent;
    if (!c.w) return;
    const { v, k } = c.w;
    const now = sessionMarks();
    const mine = k.filter(m => now.includes(m));
    if (mine.length) {
      c.s = [...new Set([...c.s.filter(m => now.includes(m)), ...mine])];
      if (now.every(m => c.s.includes(m))) { c.d = todayKey(); c.v = v; }
      if (v === 'google') c.k = c.k.filter(m => m[0] !== '-');          // une séance de Google revient aussi pendant les pauses
    }
    c.k = [...new Set([...c.k, ...k.filter(m => !now.includes(m))])].slice(-400);
    c.w = null;
    k.forEach(m => again.delete(m));
    fine = !mine.length ? [v === 'google' ? 'C\'est dans Google Agenda.' : 'C\'est ajouté.', ''] : ['Vos séances y sont.', v === 'google' ? 'Google Agenda vous préviendra comme pour vos autres événements.' : ''];
    ctx.changed(true);
  }

  /* ---------- La fenêtre ---------- */

  function openExport() {
    const s = st();
    const w = ctx.words();
    if ($('calAlarm').querySelector(`option[value="${s.alarmMin}"]`)) $('calAlarm').value = String(s.alarmMin);
    const today = todayKey();
    const has = !!s.deadline;
    const planned = s.sessionsOn || (s.sessions || []).some(x => x.d >= today);
    const now = sentState();
    opened.clear();
    again.clear();
    fine = null;
    // Ce qui y est déjà n'est pas recoché : rien n'arrive en double
    $('calState').innerHTML = stateHTML(now);
    $('calState').classList.toggle('hidden', !$('calState').innerHTML);
    $('calIncSessions').checked = planned && now !== 'in';
    $('calSesRow').classList.toggle('hidden', !planned);
    $('calIncDeadline').checked = has && !kept(deadlineEvent());
    $('calDlRow').classList.toggle('hidden', !has);
    $('calIncChapters').checked = false;
    $('calIncChapters').disabled = !has;
    // Chaque date est nommée : on sait ce qui part
    const soon = (s.dates || []).filter(x => x.d >= today);
    const fresh = soon.filter(x => !kept(dateEvent(x)));
    $('calIncDates').checked = fresh.length > 0;
    $('calDatesRow').classList.toggle('hidden', !soon.length);
    const list = fresh.length ? fresh : soon;
    const named = list.slice(0, 3).map(x => `${x.n}, ${sayWhen(x.d)}${x.t ? ` à ${fmtHour(x.t)}` : ''}`);
    $('calDatesLbl').textContent = typo(named.join(' ; ') + (list.length > 3 ? ` ; et ${list.length - 3} autre${list.length > 4 ? 's' : ''}` : ''));
    if (has) $('calDlLbl').textContent = typo(`${w.dl.N} : ${s.deadlineMonth ? frDate(s.deadline, { month: 'long', year: 'numeric' }) : fmtShort(s.deadline)}`);
    $('calSyncLbl').textContent = ctx.deposits()
      ? 'Point d\'étape chaque semaine, pour redéposer mon document'
      : 'Bilan de la semaine, un quart d\'heure après ma dernière séance';
    $('calIncSync').checked = ctx.deposits();
    $('calIncMeet').checked = s.meetWeeks > 0;
    $('calMeetWeeks').value = String(s.meetWeeks || 4);
    $('calOpts').open = false;
    updateExport();
    openModal('calendarModal');
  }

  function options() {
    const alarm = parseInt($('calAlarm').value, 10);
    return { alarm: Number.isFinite(alarm) ? alarm : 10, meet: on('calIncMeet') ? parseInt($('calMeetWeeks').value, 10) || 4 : 0 };
  }

  /** Le rappel et l'envoi à la relecture sont retenus d'une fois sur l'autre. */
  function keepOptions() {
    const s = st();
    const o = options();
    if (s.alarmMin === o.alarm && s.meetWeeks === o.meet) return;
    s.alarmMin = o.alarm;
    s.meetWeeks = o.meet;
    ctx.changed(true);
  }

  function updateExport() {
    const s = st();
    const o = options();
    const ev = events(o);
    const w = s.calSent.w;
    const groups = s.sessionsOn ? sessionGroups(s) : [];
    const single = (s.sessions || []).filter(x => x.d >= todayKey()).map(x => `${sayWhen(x.d)} à ${fmtHour(x.t)}`);
    $('calSummary').textContent = typo(!groups.length ? `Séance${single.length > 1 ? 's' : ''} d'écriture ${single.join(' ; ')}.`
      : groups.length === 1
        ? `Vos séances reviennent chaque semaine, ${sayDays(groups[0].days)} à ${fmtHour(groups[0].time)}.`
        : `Vos séances reviennent chaque semaine : ${groups.map(g => `${sayDays(g.days)} à ${fmtHour(g.time)}`).join(' ; ')}.`);
    // Google Agenda associe un fuseau à l'événement : la fin de la récurrence doit alors être donnée en temps universel
    const url = e => googleCalendarUrl(e.rrule ? { ...e, rrule: e.rrule + 'Z' } : e);
    const g = $('calGoogle');
    const all = [
      ...ev.sessions.map((e, i) => [e, typo(`Séances ${sayDays(groups[i].days)} à ${fmtHour(groups[i].time)}`), '']),
      ...ev.dated.map(e => [e, typo(`Séance du ${fmtShort(e.start)}`), '']),
      ...ev.dates.map(e => [e, typo(`${e.title}, ${fmtShort(e.date || e.start)}`), '']),
      ...(ev.deadline ? [[ev.deadline, typo(s.deadlineMonth ? ev.deadline.short : `${ctx.words().dl.N}, ${fmtShort(s.deadline)}`), 'calGoogleDeadline']] : []),
      ...(ev.sync ? [[ev.sync, ev.sync.short, 'calGoogleSync']] : []),
      ...(ev.meet ? [[ev.meet, typo(`${ctx.words().reader.pagesTo}, toutes les ${o.meet} semaines`), 'calGoogleMeet']] : []),
    ];
    const todo = all.filter(x => !kept(x[0]));
    // Google n'ajoute qu'un événement à la fois : le bouton ouvre le premier qui manque, la liste dit où en sont les autres
    const first = todo[0];
    // Les échéances des chapitres ne partent que par le fichier : cochées seules, elles laissent ce bouton-là
    const file = !!first || ev.chapters.some(e => !kept(e));
    $('calPick').classList.toggle('hidden', !file);
    g.classList.toggle('hidden', !first);
    if (first) { g.href = url(first[0]); g.dataset.name = first[1]; g.dataset.mark = markOf(first[0]); }
    const rows = ['calSesRow', 'calDatesRow', 'calDlRow'].some(id => !$(id).classList.contains('hidden'));
    $('calNone').classList.toggle('hidden', file || !!fine);
    if (!file) $('calNone').textContent = typo(!rows ? 'Rien à envoyer pour l\'instant. Lancez un défi quotidien ou ajoutez un rendez-vous : ils pourront partir d\'ici.'
      : s.calSent.d || s.calSent.k.length ? 'Rien de nouveau à envoyer. Cochez une ligne pour l\'envoyer encore.' : 'Cochez ce que vous voulez envoyer.');

    // L'étape qui manque, puis la confirmation
    const same = w && all.find(x => w.k.includes(markOf(x[0])));
    const byFile = w && w.v === 'fichier';
    const step = !w ? (fine && `<p class="cal-step-ok">${icon('check', 'ic-sm')}<b>${esc(typo(fine[0]))}</b> ${esc(typo([fine[1], !opened.size || !todo.length ? '' : todo.length > 1 ? `Il reste ${todo.length} événements à ouvrir.` : 'Il reste un événement à ouvrir.'].filter(Boolean).join(' ')))}</p>`)
      : `${w.n ? `<p class="cal-step-n">${esc(w.n)}</p>` : ''}<p><b>${typo(byFile ? 'Dernière étape : ouvrez le fichier téléchargé.' : 'Dernière étape, dans Google Agenda : touchez « Enregistrer ».')}</b> ${typo(byFile ? 'Votre agenda propose alors de tout ajouter.' : 'Sans cela, rien n\'y est ajouté.')}</p>
        <div class="cal-step-go"><button type="button" class="btn btn-dark btn-sm" data-cal="saved">C'est fait</button>${byFile ? '<button type="button" class="btn btn-neutral btn-sm" data-cal="file">Télécharger de nouveau</button>'
          : same ? `<a class="btn btn-neutral btn-sm" data-name="${esc(same[1])}" data-mark="${markOf(same[0])}" href="${esc(url(same[0]))}" target="_blank" rel="noopener noreferrer">Rouvrir</a>` : ''}</div>`;
    fillBlock($('calStep'), step || '', true);
    $('calStep').classList.toggle('hidden', !step);

    // Avant de choisir : ce que chacun fait. Un lien vers Google ne peut pas fixer le rappel, c'est l'agenda qui décide
    const inFile = `Les ${s.group ? 'dates de vos parties' : 'échéances des chapitres'} sont dans le fichier, à ouvrir ou à importer d'un coup.`;
    $('calHint').textContent = typo(!file || step ? '' : !first ? inFile
      : `Google Agenda ouvre un événement déjà rempli, et vous prévient comme pour vos autres événements. Le fichier contient tout, ${ALARM_TEXT[o.alarm] || 'avec un rappel'}.`);
    $('calHint').classList.toggle('hidden', !$('calHint').textContent);
    const google = opened.size > 0 || (w && w.v === 'google');
    $('calMore').classList.toggle('hidden', !google || !(all.length > 1 || ev.sessions.some(e => e.exdates.length)));
    $('calGoogleList').innerHTML = all.slice(0, 30).map(([e, label, id]) => (kept(e) ? `<li><span>${icon('check', 'ic-sm')}${esc(label)}</span></li>`
      : `<li><span>${esc(label)}</span><a class="btn btn-neutral btn-sm" ${id ? `id="${id}"` : ''} data-name="${esc(label)}" data-mark="${markOf(e)}" href="${esc(url(e))}" target="_blank" rel="noopener noreferrer">${opened.has(label) ? 'Rouvrir' : 'Ouvrir'}</a></li>`)).join('')
      + (ev.sessions.some(e => e.exdates.length) ? '<li class="cal-gnote"><span>Google garde les séances pendant vos pauses ; le fichier, lui, les saute.</span></li>' : '')
      + (ev.chapters.length ? `<li class="cal-gnote"><span>${inFile}</span></li>` : '');
  }

  /* ---------- Les événements, décrits une fois pour le fichier comme pour les liens Google ---------- */

  const lastWritingDay = today => { const fc = ctx.forecast(); return fc && fc.writingEnd && fc.writingEnd > today ? fc.writingEnd : addDays(today, 365); };
  const titleOf = s => s.documentTitle || ctx.words().myl;

  function dateEvent(x) {
    return {
      uid: `jdb-d-${x.d}-${shortHash(x.n)}@lejournaldebord.org`, title: x.n,
      ...(x.t ? { start: x.d, time: x.t, minutes: 60 } : { date: x.d }),
      description: `Noté dans Le Journal de Bord : ${ctx.url}`, details: `Noté dans Le Journal de Bord : ${ctx.url}`,
      alarms: x.t ? [{ trigger: '-PT60M', text: x.n }] : [{ trigger: '-PT15H', text: `Demain : ${x.n}` }],
    };
  }

  function deadlineEvent() {
    const s = st();
    const w = ctx.words();
    const title = titleOf(s);
    const about = `${s.deadlineMonth ? w.dl.period : w.dl.Date}, suivie dans Le Journal de Bord : ${ctx.url}`;
    const when = frDate(s.deadline, { month: 'long', year: 'numeric' });
    return s.deadlineMonth ? {
      uid: 'jdb-deadline@lejournaldebord.org', title: `${w.dl.aimed} (${when}) : ${title}`, short: `${w.dl.aimed}, ${when}`,
      date: s.deadline.slice(0, 8) + '01', dateEnd: s.deadline, description: about, details: about,
      alarms: [{ trigger: '-P6DT15H', text: `La ${w.dl.period.toLowerCase()} commence dans une semaine` }],
    } : {
      uid: 'jdb-deadline@lejournaldebord.org', title: `${w.dl.N} : ${title}`, date: s.deadline, description: about, details: about,
      alarms: [{ trigger: '-P6DT15H', text: `${w.dl.N} dans une semaine` }, { trigger: '-PT15H', text: `${w.dl.N} demain !` }],
    };
  }

  function events(o) {
    const s = st();
    const w = ctx.words();
    const today = todayKey();
    const url = ctx.url;
    const fc = ctx.forecast();
    const until = lastWritingDay(today);
    const title = titleOf(s);
    const stamp = until.replace(/-/g, '');
    const dared = s.daily.on;
    const log = `${url}?action=${dared ? 'defi' : 'log'}`;
    const said = dared ? `Le défi du jour. Lancez le chrono : ${log}` : `Séance d'écriture. Après la séance, notez vos pages en un clic : ${log}`;
    const alarmOf = text => (o.alarm > 0 ? [{ trigger: o.alarm >= 1440 ? '-P1D' : `-PT${o.alarm}M`, text }] : []);
    const alarms = alarmOf(o.alarm >= 1440 ? 'Séance d\'écriture demain' : `Séance d'écriture dans ${o.alarm} minutes`);
    const mine = on('calIncSessions');
    const groups = mine && s.sessionsOn ? sessionGroups(s) : [];
    const dated = !mine ? [] : (s.sessions || []).filter(x => x.d >= today);
    const sessions = groups.map((g, i) => {
      const start = nthWritingDay(today, 1, g.days, s.pauses);
      // Les jours de pause, et ceux qui ont leur propre séance, sortent de la série
      const exdates = [];
      for (let k = start, n = 0; k <= until && n < 1500 && exdates.length < 400; k = addDays(k, 1), n++) {
        if (g.days.includes(weekday(k)) && (pauseOn(s.pauses, k) || datedSession(s, k))) exdates.push(k);
      }
      return {
        uid: sessionUid(i),
        title: `Écriture : ${title}`, start, time: g.time, minutes: g.minutes, exdates,
        rrule: `${sessionRule(g)};UNTIL=${stamp}T235959`,
        description: said, details: said, url: log, alarms,
      };
    });
    const single = dated.map(x => ({
      uid: `jdb-s-${x.d}@lejournaldebord.org`, title: `Écriture : ${title}`, start: x.d, time: x.t, minutes: x.m,
      description: said, details: said, url: log, alarms,
    }));
    const dates = !on('calIncDates') ? [] : (s.dates || []).filter(x => x.d >= today).map(dateEvent);
    // Le dernier jour d'écriture de la semaine, à la fin de sa séance
    const days = WEEK.filter(d => s.writingDays.includes(d));
    const last = days[days.length - 1];
    const [lt, lm] = slotOf(s, last);
    const [lh, lmi] = lt.split(':').map(Number);
    const endMin = Math.min(1425, lh * 60 + lmi + lm);
    const endTime = `${pad(Math.floor(endMin / 60))}:${pad(endMin % 60)}`;
    let sync = null;
    if (on('calIncSync')) {
      const dep = ctx.deposits();
      const to = dep ? `${url}?action=sync` : url;
      const text = dep
        ? `Déposez votre document (ou collez votre texte) : le Journal calcule vos pages de la semaine. ${to}`
        : `Un quart d'heure pour regarder votre semaine et préparer la suivante. ${to}`;
      sync = {
        uid: 'jdb-sync@lejournaldebord.org',
        title: dep ? 'Point d\'étape : mettre mon Journal de Bord à jour' : 'Bilan de la semaine : mon Journal de Bord',
        short: dep ? 'Point d\'étape de la semaine' : 'Bilan de la semaine',
        start: nthWritingDay(today, 1, [last], s.pauses), time: endTime, minutes: 15,
        rrule: `FREQ=WEEKLY;BYDAY=${byDay([last])};UNTIL=${stamp}T235959`,
        description: text, details: text, url: to,
        alarms: [{ trigger: 'PT0M', text: dep ? 'Point d\'étape : déposer mon document dans le Journal' : 'Bilan de la semaine dans le Journal de Bord' }],
      };
    }
    let meet = null;
    if (o.meet > 0) {
      const text = `${w.reader.sendBody} Mon avancée : ${url}`;
      meet = {
        uid: 'jdb-direction@lejournaldebord.org', title: w.reader.sendPages,
        start: nthWritingDay(addDays(today, 7 * (o.meet - 1)), 1, [last], s.pauses), time: endTime, minutes: 15,
        rrule: `FREQ=WEEKLY;INTERVAL=${o.meet};BYDAY=${byDay([last])};UNTIL=${stamp}T235959`,
        description: text, details: text, url, alarms: [{ trigger: 'PT0M', text: w.reader.sendPages }],
      };
    }
    const deadline = s.deadline && on('calIncDeadline') ? deadlineEvent() : null;
    const chapters = [];
    if (on('calIncChapters')) {
      for (const g of ctx.goals()) {
        chapters.push({
          uid: `jdb-ch-${g.id}@lejournaldebord.org`, title: `${s.group ? 'À finir' : 'Fin visée'} : ${g.text}`, date: g.day,
          description: `${s.group ? 'Pour votre travail de groupe' : 'Échéance proposée pour tenir votre calendrier'}. Suivi : ${url}`, alarms: [{ trigger: '-PT15H' }],
        });
      }
      if (fc && fc.writingEnd && fc.writingEnd > today) {
        chapters.push({
          uid: 'jdb-writing-end@lejournaldebord.org', title: 'Fin de rédaction visée', date: fc.writingEnd,
          description: 'Objectif : manuscrit complet, place à la relecture et à la mise en forme.', alarms: [{ trigger: '-PT15H' }],
        });
      }
    }
    return { sessions, dated: single, dates, sync, meet, deadline, chapters, until };
  }

  function downloadFile() {
    keepOptions();
    const s = st();
    const ev = events(options());
    const list = [...ev.sessions, ...ev.dated, ...ev.dates, ev.sync, ev.meet, ev.deadline, ...ev.chapters].filter(e => e && !kept(e));
    download(new Blob([buildICS('Le Journal de Bord', list)], { type: 'text/calendar;charset=utf-8' }), 'journal-de-bord.ics');
    // Le fichier saute les pauses qu'il connaît
    const known = ev.sessions.length ? s.pauses.filter(p => p.to >= todayKey()).map(pauseMark) : [];
    wait('fichier', [...list.map(markOf), ...known], '');
  }

  /** La fenêtre « Envoyer vers Google Agenda ou mon téléphone » : ses boutons et ses options. */
  function bindExport(box) {
    box.addEventListener('change', e => {
      if (e.target.id === 'calMeetWeeks') $('calIncMeet').checked = true;
      // Une ligne que l'on recoche est à renvoyer, même si elle est déjà partie
      const list = { calIncSessions: ev => [...ev.sessions, ...ev.dated], calIncDates: ev => ev.dates, calIncDeadline: ev => (ev.deadline ? [ev.deadline] : []) }[e.target.id];
      if (list) { fine = null; if (e.target.checked) list(events(options())).map(markOf).forEach(m => again.add(m)); }
      updateExport();
      keepOptions();
    });
    box.addEventListener('click', e => {
      if (e.target.closest('#calFile, [data-cal="file"]')) { downloadFile(); return; }
      if (e.target.closest('[data-cal="saved"]')) {
        confirmSent();
        updateExport();
        ($('calGoogleList').offsetParent && $('calGoogleList').querySelector('a') || box.querySelector('.modal-actions .btn')).focus({ preventScroll: true });
        return;
      }
      const a = e.target.closest(`a[href^="${GOOGLE}render"]`);
      if (!a) return;
      keepOptions();
      const { name, mark } = a.dataset;
      setTimeout(() => { opened.add(name); wait('google', [mark], name); }, 0);        // après l'ouverture : le lien a encore son adresse
    });
  }

  return {
    mount,
    render,
    bindExport,
    openExport,
    sentText,
    reveal,
    /** Montre la page, sur un jour donné ou sur aujourd'hui. */
    show(k) {
      day = isDayKey(k) ? k : todayKey();
      month = monthOf(day);
      form = '';
      adding = '';
      allNotes = false;
      ['agDay', 'agTools', 'agGrid', 'agHead', 'agNotes'].forEach(id => { const el = $(id); if (el) el._html = null; });
      render();
    },
    /** « C'était une pause ? » : le formulaire s'ouvre avec ces deux jours, il ne reste qu'à l'ajouter. */
    askPause(from, to) { pick(from); DO.add('pause', [from, to]); },
    day: () => day,
    /** Un autre jour a commencé : le calendrier resté sur « aujourd'hui » (was, la veille) suit. */
    turnDay(was) {
      if (day !== was || form) return;
      day = todayKey();
      if (month === monthOf(was)) month = monthOf(day);
    },
    reset() { day = ''; month = ''; form = ''; adding = ''; allNotes = false; },
  };
}
