/* ============================================================
   FINIR À TEMPS — la fenêtre de la date de rendu
   Trois réponses : quand rendre, combien de temps avant avoir tout écrit, quels jours on peut écrire.
   Le nombre de pages par jour d'écriture s'affiche à mesure, et reste visible pendant qu'on coche.
   Rien n'est enregistré avant le bouton « Enregistrer ».
   Et « Voir mes options », quand la date demande bien plus que ce qu'on écrit : trois façons d'y arriver.
   Les calculs sont dans core.js (duePlan, toggleDay, waysOut), et testés.
============================================================ */
import {
  todayKey, dayKey, isDayKey, parseDay, addDays, diffDays, mondayOf, spanWords, frDate, sayDate,
  proofDays, duePlan, waysOut, worksOn, toggleDay, STEEP, MARGINS,
} from './core.js';
import { WEEK, WD_NAMES, WD_LETTERS, fillBlock, placeExtras, sayDays, setWritingDays } from './agenda.js';

const NB = '\u00A0';
const MONTHS = Array.from({ length: 12 }, (_, i) => new Date(2026, i, 1).toLocaleDateString('fr-FR', { month: 'long' }));
const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const monthOf = k => k.slice(0, 7);
const shiftMonth = (m, n) => { const d = parseDay(m + '-01'); return monthOf(dayKey(new Date(d.getFullYear(), d.getMonth() + n, 1))); };
const monthEnd = (y, m) => dayKey(new Date(y, m + 1, 0));
const sayMonth = m => { const d = parseDay(m + '-01'); return `${cap(MONTHS[d.getMonth()])} ${d.getFullYear()}`; };
const sayDay = (k, today = todayKey()) => frDate(k, { weekday: 'long', day: 'numeric', month: 'long', ...(k.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) });

/** « le jour même », « une semaine avant », « 10 jours avant ». */
const sayMargin = n => (n === 0 ? 'le jour même' : n === 1 ? 'la veille' : n === 7 ? 'une semaine avant' : n === 56 ? '2 mois avant' : n % 7 ? `${n} jours avant` : `${n / 7} semaines avant`);

const FEW = 0.45;        // en dessous, un jour ne demande pas même une demi-page : on en écrit une, moins souvent

/**
 * Ce qu'il faut tenir, ramené à la journée : ['1,4', 'page par jour d\'écriture'], ou ['une demi-page', '2 jours sur 5']
 * quand la part de chaque jour serait trop petite pour vouloir dire quelque chose ; ou ['une demi-page', 'toutes les 3 semaines'].
 * À un jour près, « par jour » se dit mieux que « 6 jours sur 7 ». days : jours d'écriture par semaine.
 */
export function dayPace(perDay, perWeek, days, fmt1) {
  if (perDay >= FEW && fmt1(perDay) === fmt1(0.5)) return ['une demi-page', 'par jour d\'écriture'];
  if (perDay >= FEW) return [fmt1(perDay), `${Math.round(perDay * 10) / 10 >= 2 ? 'pages' : 'page'} par jour d'écriture`];
  const times = Math.max(1, Math.ceil((perWeek || 0) * 2 - 0.05));
  const weeks = perWeek > 0 ? Math.round(0.5 / perWeek) : 1;
  if (weeks > 1) return ['une demi-page', `toutes les ${weeks}${NB}semaines`];
  return ['une demi-page', times === 1 ? 'par semaine' : times >= (days > 3 ? days - 1 : days) ? 'par jour d\'écriture' : `${times}${NB}jours sur${NB}${days}`];
}

/**
 * Ce que change au rythme un plan plus long, une pause ou un jour d'écriture de plus : « Il faut 1,2 page par jour d'écriture au
 * lieu de 1. » ; et, là où l'on vient de parler de pages (short), « Il en faut 1,2 par jour au lieu de 1. »
 * was, now : { perDay, perWeek, days } avant et maintenant, vides quand il n'y a pas de date, ou plus rien à écrire. days : les jours
 * d'écriture par semaine, s'ils ont changé entre-temps. « Une demi-page » par jour peut cacher un vrai écart : il se dit alors en
 * semaines. '' si rien ne change à l'écran. week : toujours en semaines, comme le tableau de bord d'un groupe (chacun y a ses jours).
 */
export function paceShift(was, now, days, fmt1, { short = false, must = 'Il faut', week = false } = {}) {
  if (!(now.perDay > 0)) return '';
  if (week) {
    const [a, b] = [fmt1(was.perWeek || 0), fmt1(now.perWeek || 0)];
    return a === b ? '' : `Il en faut ${b} par semaine${was.perWeek > 0 ? ` au lieu de ${a}` : ''}.`;
  }
  const [n, rest] = dayPace(now.perDay, now.perWeek, now.days || days, fmt1);
  if (!(was.perDay > 0)) return `${must} ${n} ${rest}.`;
  const [n0, rest0] = dayPace(was.perDay, was.perWeek, was.days || days, fmt1);
  if (n === n0 && rest.split(' sur')[0] === rest0.split(' sur')[0]) {               // le même nombre à l'écran, à la journée
    const [w0, w] = [was.perWeek || 0, now.perWeek || 0];
    if (!w0 || Math.abs(w - w0) < Math.max(0.25, w0 / 10)) return '';
    return short ? `Il en faut ${fmt1(w)} par semaine au lieu de ${fmt1(w0)}.`
      : `${must} ${fmt1(w)} ${Math.round(w * 10) / 10 >= 2 ? 'pages' : 'page'} par semaine au lieu de ${fmt1(w0)}.`;
  }
  const few = p => p.perDay < FEW;
  if (n === n0) {
    // Une demi-page dans les deux cas : c'est le nombre de jours qui change, « 3 jours sur 5 au lieu de 2 »
    const times = s => (/^\d/.test(s) ? parseInt(s, 10) : 0);
    return `${must} ${n} ${rest} au lieu ${times(rest0) ? `de ${times(rest) ? times(rest0) : rest0}` : `d'une ${rest0}`}.`;
  }
  if (short && !few(now)) return `Il en faut ${fmt1(now.perDay)} par jour au lieu ${few(was) ? `d'${n0} ${rest0}` : `de ${fmt1(was.perDay)}`}.`;
  const before = few(now) !== few(was) ? (few(was) ? `d'${n0} ${rest0}` : `de ${fmt1(was.perDay)} page par jour`)
    : /^\d/.test(n0) ? `de ${n0}${/^\d/.test(n) ? '' : ' page'}` : `d'${n0}`;
  return `${must} ${n} ${rest} au lieu ${before}.`;
}

/**
 * ctx, donné par app.js :
 *   state(), totals()   l'état en cours et ses pages (open : la longueur n'est pas encore choisie) ; words() : les mots du type d'écrit
 *   apply(fields, said) enregistre ces champs, redessine, et propose d'annuler
 *   aim(total)          vise ce nombre de pages : ce qui reste à écrire se partage la différence
 *   ui                  esc, fmt1, typo, icon, toast, openModal, closeModal
 */
export function createDue(ctx) {
  const { esc, fmt1, typo, icon, toast, openModal, closeModal } = ctx.ui;
  const $ = id => document.getElementById(id);
  let d = null;              // les réponses en cours
  let mine = false;          // le temps pour relire vient d'être choisi, dans cette fenêtre
  let month = '';            // mois du calendrier, 'AAAA-MM'
  let one = false;           // le calendrier est ouvert
  let exact = null;          // la date précise, si l'on passe au mois puis qu'on revient
  let same = true;           // rien n'a encore été changé dans cette fenêtre
  let first = null;          // la date et le temps pour relire, tels qu'ils étaient à l'ouverture
  let held = false;          // le temps pour relire est resté celui d'alors, la date ayant reculé : il se retient

  /** Une copie des réglages : on peut tout essayer, rien ne bouge avant « Enregistrer ». */
  function take() {
    const s = ctx.state();
    d = {
      deadline: s.deadline, deadlineMonth: s.deadlineMonth, byMonth: !!s.deadline && s.deadlineMonth, marginDays: 0,
      writingDays: [...s.writingDays], pauses: s.pauses.map(p => ({ ...p })), extraDays: [...s.extraDays], sessions: s.sessions.map(x => ({ ...x })),
    };
    mine = false;
    exact = d.byMonth ? null : d.deadline;
    d.marginDays = suggested();
    first = { deadline: d.deadline, margin: d.marginDays };
    held = false;
    month = monthOf(todayKey());
    one = false;
    same = true;
  }

  const left = () => (d.deadline ? diffDays(todayKey(), d.deadline) : 0);
  /** Les temps de relecture qui tiennent avant le rendu ; celui qui est déjà choisi en fait partie. */
  const margins = () => [...new Set([...MARGINS, d.marginDays])].filter(m => m === 0 || m < left()).sort((a, b) => a - b);
  /** Le temps pour relire avec cette date : celui que la personne a choisi s'il y tient, sinon celui que le Journal calcule. */
  const suggested = () => proofDays({ ...ctx.state(), ...given(), ...(mine ? { marginDays: d.marginDays } : {}) }, todayKey());

  /** La date, et le jour d'où le temps se compte : une date nouvelle compte d'aujourd'hui, comme elle le fera une fois enregistrée. */
  const given = () => { const s = ctx.state(); return { deadline: d.deadline, dueFrom: d.deadline === s.deadline ? s.dueFrom : todayKey() }; };
  const draft = () => ({ ...ctx.state(), ...d, ...given(), marginSet: true });
  const plan = () => duePlan(draft(), ctx.totals(), todayKey());
  const need = () => Math.round(ctx.need(draft()) * 10) / 10;      // dans un groupe : les pages par semaine, comme au tableau de bord

  /* ---------- La fenêtre ---------- */

  function whenHTML() {
    const today = todayKey();
    const w = ctx.words();
    if (!d.byMonth) {
      return `<label class="form-label" for="dueDate">${esc(typo(w.dl.ask))}</label>
        <input type="date" id="dueDate" class="form-control" min="${addDays(today, 1)}" value="${d.deadline && !d.deadlineMonth ? d.deadline : ''}" data-du-set="date" />
        <p class="due-alt"><button type="button" class="link-btn" data-du="mode" data-v="1">Je ne connais que le mois</button>${drop()}</p>`;
    }
    const y0 = parseDay(today).getFullYear();
    const at = parseDay(d.deadline || addDays(today, 183));
    const years = [...new Set([...Array.from({ length: 9 }, (_, i) => y0 + i), at.getFullYear()])].sort((a, b) => a - b);
    return `<span class="form-label" id="dueMonthLbl">${esc(typo(w.dl.ask))}</span>
      <div class="input-row" role="group" aria-labelledby="dueMonthLbl">
        <select id="dueMonth" class="form-control" aria-label="Mois" data-du-set="month">${MONTHS.map((n, i) => `<option value="${i}"${i === at.getMonth() ? ' selected' : ''}>${n}</option>`).join('')}</select>
        <select id="dueYear" class="form-control" aria-label="Année" data-du-set="month">${years.map(y => `<option value="${y}"${y === at.getFullYear() ? ' selected' : ''}>${y}</option>`).join('')}</select>
      </div>
      <p class="due-alt"><button type="button" class="link-btn" data-du="mode" data-v="0">Je connais la date</button>${drop()}</p>`;
  }
  const drop = () => (ctx.state().deadline ? '<button type="button" class="link-btn" data-du="drop">Retirer la date</button>' : '');

  const team = () => !!ctx.state().group;      // un écrit de groupe : une date commune, et rien des jours de chaque personne
  const marginHTML = on => `<label class="form-label" for="dueMargin">${team() ? 'Avoir tout écrit' : 'Je veux avoir tout écrit'}</label>
    <select id="dueMargin" class="form-control" data-du-set="margin"${on ? '' : ' disabled'}>${margins().map(m => `<option value="${m}">${sayMargin(m)}</option>`).join('')}</select>`;
  const endText = p => (p.is === 'none' || p.is === 'past' ? '' : `${cap(sayDay(p.end))}, ${p.proof > 0 ? `puis ${spanWords(p.proof)} pour relire` : 'sans temps pour relire'}.`);

  function daysHTML(p) {
    return `<span class="form-label" id="dueDaysLbl">Les jours où je peux écrire</span>
      <div class="day-chips ag-days" role="group" aria-labelledby="dueDaysLbl">${WEEK.map(x => {
        const on = d.writingDays.includes(x);
        return `<button type="button" class="day-chip${on ? ' on' : ''}" data-du="wd" data-v="${x}" aria-pressed="${on}" title="${WD_NAMES[x]}" aria-label="${WD_NAMES[x]}">${WD_LETTERS[x]}</button>`;
      }).join('')}</div>
      ${!p.end || p.is === 'past' ? '' : `<button type="button" class="link-btn due-one" data-du="one" aria-expanded="${one}">${one ? 'Fermer le calendrier' : 'Cocher les jours un par un'}</button>${one ? calHTML(p) : ''}`}`;
  }

  /** Un mois, un bouton par jour. Les jours gardés pour relire et le jour du rendu s'y voient, sans se cocher. */
  function calHTML(p) {
    const today = todayKey();
    const s = draft();
    const last = monthOf(d.deadline);
    if (month > last) month = last;
    // Le mois en cours commence à cette semaine : les précédentes sont passées
    const first = mondayOf(month === monthOf(today) ? today : month + '-01');
    const weeks = Math.ceil((diffDays(first, monthEnd(...month.split('-').map((x, i) => Number(x) - i))) + 1) / 7);
    let n = 0;
    let cells = WEEK.map(x => `<span class="due-wd" aria-hidden="true">${WD_LETTERS[x]}</span>`).join('');
    for (let i = 0; i < weeks * 7; i++) {
      const k = addDays(first, i);
      if (monthOf(k) !== month) { cells += '<span></span>'; continue; }
      const num = Number(k.slice(8));
      if (k < today) cells += `<span class="due-day past">${num}</span>`;
      else if (k === d.deadline && !d.byMonth && k > p.end) cells += `<span class="due-day dead" title="${esc(ctx.words().dl.N)}">${num}</span>`;
      else if (k > p.end) cells += k <= d.deadline ? `<span class="due-day read">${num}</span>` : `<span class="due-day past">${num}</span>`;
      else {
        const on = worksOn(s, k);
        if (on) n++;
        cells += `<button type="button" class="due-day${on ? ' on' : ''}" data-du="day" data-v="${k}" aria-pressed="${on}" aria-label="${esc(sayDay(k, today))}">${num}</button>`;
      }
    }
    const nav = (v, name, off) => `<button type="button" class="ag-nav" data-du="month" data-v="${v}" aria-label="${name}"${off ? ' disabled' : ''}>${icon(v < 0 ? 'chevron-left' : 'chevron-right')}</button>`;
    return `<div class="due-cal"><div class="due-head">${nav(-1, 'Mois précédent', month <= monthOf(today))}
        <p aria-live="polite"><b>${sayMonth(month)}</b> ${n}${NB}jour${n > 1 ? 's' : ''}</p>${nav(1, 'Mois suivant', month >= last)}</div>
      <div class="due-grid">${cells}</div>
      <p class="form-hint">Touchez un jour pour l'ajouter ou l'enlever.${p.proof > 0 && month >= monthOf(p.end) ? ' <span class="due-key"><i></i>pour relire</span>' : ''}</p></div>`;
  }

  function outHTML(p) {
    const line = t => `<p>${esc(typo(t))}</p>`;
    if (p.is === 'none' && team()) return line('Donnez une date : les pages par semaine s\'affichent ici.');
    if (p.is === 'none') return line(`Donnez une date : vos pages par jour s'affichent ici.${ctx.state().deadline ? '' : ' Sans date, vos jours s\'enregistrent quand même.'}`);
    if (p.is === 'past') return line(d.byMonth ? 'Ce mois est déjà passé : vérifiez l\'année.' : 'Cette date est déjà passée : vérifiez l\'année.');
    if (p.is === 'empty' && ctx.totals().open) return line('Dites aussi la longueur en tout, sur le tableau de bord : vos pages par jour s\'afficheront ici.');
    if (p.is === 'empty') return line(`Donnez un nombre de pages ${team() ? 'aux parties' : 'à vos chapitres'} : le calcul suivra.`);
    if (p.is === 'done') return line('Tout est écrit. Il ne reste plus qu\'à relire.');
    if (team()) {
      const n = need();
      return `<p class="due-n"><b>${esc(fmt1(n))}</b> ${esc(typo(`page${n >= 2 ? 's' : ''} par semaine, pour tout le groupe`))}</p><p>${esc(typo(`${fmt1(Math.round(p.pages * 10) / 10)}${NB}page${p.pages >= 1.95 ? 's' : ''} à écrire, ${spanWords(diffDays(todayKey(), p.end) + 1)} d'ici là.`))}</p>`;
    }
    if (p.is === 'nodays') return line('Aucun jour d\'écriture d\'ici là : ajoutez-en un.');
    const [n, rest] = dayPace(p.perDay, p.perWeek, d.writingDays.length, fmt1);
    const pages = Math.round(p.pages * 10) / 10;
    let html = `<p class="due-n"><b>${esc(cap(n))}</b> ${esc(typo(rest))}</p>
      <p>${esc(typo(p.begun
        ? `Ce matin, il restait ${fmt1(pages)}${NB}page${pages >= 2 ? 's' : ''} et ${p.days}${NB}jour${p.days > 1 ? 's' : ''} d'écriture.`
        : `${fmt1(pages)}${NB}page${pages >= 2 ? 's' : ''} à écrire, ${p.days}${NB}jour${p.days > 1 ? 's' : ''} d'écriture d'ici là.`))}</p>`;
    if (p.perDay > STEEP) {
      html += p.tip ? `<p class="due-tip"><button type="button" class="link-btn" data-du="tip">${esc(typo(p.tip.day !== undefined
        ? `Ajouter le ${WD_NAMES[p.tip.day]} : ${fmt1(p.tip.perDay)} par jour`
        : `${p.tip.margin === 0 ? 'Écrire jusqu\'au dernier jour' : `Avoir tout écrit ${sayMargin(p.tip.margin)}`} : ${fmt1(p.tip.perDay)} par jour`))}</button></p>`
        : `<p class="due-tip">${esc(typo('C\'est beaucoup pour une journée : visez moins de pages, ou demandez un délai.'))}</p>`;
    }
    // La date déjà enregistrée demande plus que ce que l'on écrit : les autres façons d'y arriver sont à un geste
    const w = same ? waysOut(ctx.state(), ctx.totals(), todayKey()) : null;
    if (w && w.real > 0 && (w.later || w.fewer)) html += `<p class="due-tip">${esc(typo(sayReal(w)))} <button type="button" class="link-btn" data-du="ways">Voir mes options</button></p>`;
    return html;
  }

  /** Redessine ce qui dépend des réponses. Le champ où l'on écrit n'est jamais remplacé sous les doigts. */
  function render(all) {
    const p = plan();
    if (all) fillBlock($('dueWhen'), whenHTML(), true);
    fillBlock($('dueRead'), marginHTML(p.is !== 'none' && p.is !== 'past'));
    $('dueMargin').value = String(d.marginDays);
    $('dueEnd').textContent = typo(endText(p));
    fillBlock($('dueDays'), team() ? '' : daysHTML(p));
    fillBlock($('dueOut'), outHTML(p));
    return p;
  }

  /** Le calendrier entier à l'écran : le bas de la fenêtre, qui reste en place, ne doit pas le couvrir. */
  function show() {
    const cal = $('dueDays').querySelector('.due-cal');
    if (!cal) return;
    cal.style.scrollMarginBottom = `${$('dueOut').parentElement.offsetHeight}px`;
    cal.scrollIntoView({ block: 'nearest' });
  }

  /* ---------- Les gestes ---------- */

  function setDate(k, byMonth) {
    d.deadline = k;
    d.deadlineMonth = byMonth;
    d.marginDays = suggested();
    // Rendre plus tard ne demande jamais de finir plus tôt : le temps pour relire, qui avait cédé, ne reprend pas d'un coup les jours gagnés
    if (!mine && k && first.deadline && k > first.deadline && addDays(k, -d.marginDays) <= addDays(first.deadline, -first.margin)) { d.marginDays = first.margin; held = true; } else held = false;
    month = monthOf(todayKey());
  }
  const readMonth = () => monthEnd(Number($('dueYear').value), Number($('dueMonth').value));

  const DO = {
    mode: v => {
      d.byMonth = v === '1';
      render(true);
      if (d.byMonth) setDate(readMonth(), true); else if (d.deadlineMonth) setDate(exact, false);
      render(true);
      $(d.byMonth ? 'dueMonth' : 'dueDate').focus({ preventScroll: true });
    },
    drop: () => {
      const w = ctx.words();
      closeModal('dueModal');
      ctx.apply({ deadline: null, deadlineMonth: false }, `Plus de ${w.dl.date} : votre plan et vos pages ne changent pas.`);
    },
    wd: v => {
      const x = Number(v);
      const on = d.writingDays.includes(x);
      if (on && d.writingDays.length === 1) { toast('Gardez au moins un jour par semaine.', 'warn'); return; }
      d.writingDays = on ? d.writingDays.filter(y => y !== x) : [...d.writingDays, x].sort((a, b) => a - b);
      render();
    },
    one: () => { one = !one; render(); show(); },
    month: v => { month = shiftMonth(month, Number(v)); render(); show(); },
    day: v => { toggleDay(d, v); render(); },
    tip: () => {
      const { tip } = plan();
      if (!tip) return;
      if (tip.day !== undefined) d.writingDays = [...d.writingDays, tip.day].sort((a, b) => a - b);
      else { d.marginDays = tip.margin; mine = true; }
      render();
    },
    ways: () => { closeModal('dueModal'); options(); },
    save: () => save(),
  };

  function onSet(e) {
    const what = e.target.dataset.duSet;
    same = false;
    if (what === 'date') {
      const v = e.target.value;
      if (v && (!isDayKey(v) || v < '1900')) return;            // l'année est en cours de frappe
      exact = v || null;
      setDate(exact, false);
    } else if (what === 'month') setDate(readMonth(), true);
    else if (what === 'margin') { d.marginDays = Number(e.target.value); mine = true; }
    else return;
    render();
  }

  /** Les jours choisis valent pour tout le Journal : les horaires des séances suivent. */
  function daysFields(s) {
    const next = { ...s, slots: s.slots.map(x => [...x]), pauses: d.pauses, extraDays: d.extraDays, sessions: d.sessions };
    setWritingDays(next, d.writingDays, s);
    placeExtras(next);
    return {
      writingDays: next.writingDays, daysFrom: next.daysFrom, slots: next.slots, sessionTime: next.sessionTime, sessionMinutes: next.sessionMinutes,
      pauses: next.pauses, extraDays: next.extraDays, sessions: next.sessions,
    };
  }

  function save() {
    const p = plan();
    const s = ctx.state();
    if (team() && p.is !== 'past' && (p.is !== 'none' || s.deadline)) {
      const n = need();
      closeModal('dueModal');
      ctx.apply({ deadline: d.deadline, deadlineMonth: d.deadlineMonth, marginDays: mine || held ? d.marginDays : s.marginDays, marginSet: mine || held || s.marginSet },
        p.is === 'ok' && n > 0 ? `C'est noté : ${fmt1(n)} page${n >= 2 ? 's' : ''} par semaine pour tout le groupe.` : `${ctx.words().dl.saved}.`);
      return;
    }
    if (p.is === 'none' && !s.deadline && !team()) {            // un texte sans échéance a quand même ses jours
      closeModal('dueModal');
      ctx.apply(daysFields(s), `C'est noté : vous écrivez ${sayDays(d.writingDays)}.`);
      return;
    }
    if (p.is === 'none' || p.is === 'past') {
      toast(p.is === 'past' ? 'Cette date est déjà passée : vérifiez l\'année.' : 'Donnez d\'abord une date.', 'warn');
      const f = $(d.byMonth ? 'dueYear' : 'dueDate');
      if (f) f.focus({ preventScroll: true });
      return;
    }
    const [n, rest] = p.is === 'ok' ? dayPace(p.perDay, p.perWeek, d.writingDays.length, fmt1) : [];
    closeModal('dueModal');
    ctx.apply({
      deadline: d.deadline, deadlineMonth: d.deadlineMonth, marginDays: mine || held ? d.marginDays : s.marginDays, marginSet: mine || held || s.marginSet, dailyGoal: null,
      ...daysFields(s),
    }, n ? `C'est noté : ${n} ${rest}.` : `${ctx.words().dl.saved}.`);
  }

  /* ---------- « Voir mes options » ---------- */

  let ways = null;
  const perWeek = n => `${fmt1(n)}${NB}page${Math.round(n * 10) / 10 >= 2 ? 's' : ''} par semaine`;
  /** Ce que l'on écrit, sans le juger. */
  const sayReal = ({ real, month }) => (!(real > 0) ? '' : `Vous écrivez ${perWeek(real)} en moyenne${month !== null && Math.abs(month - real) >= Math.max(0.2, real * 0.15) ? `, ${fmt1(month)} ces quatre dernières semaines` : ''}.`);
  const sayDue = (k, byMonth) => (byMonth ? sayDate(k, todayKey(), true) : `le ${sayDate(k, todayKey())}`);

  /** Garder la date, rendre plus tard, viser moins de pages : la même mesure partout, pour comparer d'un coup d'œil. */
  function options() {
    const s = ctx.state();
    const totals = ctx.totals();
    ways = waysOut(s, totals, todayKey());
    if (!ways) { open(); return; }
    const { keep, later, fewer } = ways;
    $('waysSub').textContent = typo(sayReal(ways));
    fillBlock($('waysList'), [
      ['keep', `Garder ${sayDue(s.deadline, s.deadlineMonth)}`, keep],
      later && ['later', `Finir en ${sayDue(later.deadline, true)}`, later],
      fewer && ['fewer', `Viser ${fmt1(fewer.total)}${NB}pages au lieu de${NB}${fmt1(totals.total)}`, fewer],
    ].filter(Boolean).map(([v, what, w]) => `<button type="button" class="ob-path" data-way="${v}"><b>${esc(typo(what))}</b><span>${esc(typo(perWeek(w.perWeek)))}</span></button>`).join(''));
    openModal('waysModal');
  }

  const TAKE = {
    keep: s => ctx.apply({ dailyGoal: null }, `On garde ${sayDue(s.deadline, s.deadlineMonth)}.`),
    // Une date de rendu ne se décide pas toujours seul : elle est proposée, et c'est « Enregistrer » qui la prend
    later: () => {
      take();
      setDate(ways.later.deadline, true);
      d.byMonth = true;
      render(true);
      openModal('dueModal');
    },
    fewer: () => ctx.aim(ways.fewer.total),
  };

  function open() {
    take();
    render(true);
    openModal('dueModal');
  }

  $('dueModal').addEventListener('click', e => {
    const b = e.target.closest('[data-du]');
    if (!b || !DO[b.dataset.du]) return;
    if (['mode', 'wd', 'day', 'tip'].includes(b.dataset.du)) same = false;
    DO[b.dataset.du](b.dataset.v);
  });
  $('dueModal').addEventListener('change', onSet);
  $('waysModal').addEventListener('click', e => {
    const b = e.target.closest('[data-way]');
    if (!b) return;
    closeModal('waysModal');
    TAKE[b.dataset.way](ctx.state());
  });

  return { open };
}
