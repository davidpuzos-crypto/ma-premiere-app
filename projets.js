/* ============================================================
   PROJETS — plusieurs écrits dans le même compte (une thèse et un roman, un mémoire puis un rapport)
   Chaque projet a son plan, ses pages, son journal, ses documents suivis et sa mise en page. Ce qui tient à la
   personne reste commun : ses jours d'écriture, ses défis, son temps d'écriture, ses pauses et ses rendez-vous.

   Où cela se range. Le compte tient dans un seul document. Le premier projet y garde la place qu'il a toujours
   eue, en tête du document ; les suivants sont rangés dans « projects », un bloc par projet :
       { chapters, activity, journal…, daily, pauses, time…, proj, shown, gone, projects: { m3x…: { chapters, … } } }
   Qui n'a qu'un écrit ne voit donc aucune différence, ni dans la page ni dans ses données.
     • proj   le dernier projet ouvert : c'est lui que retrouve un autre appareil ;
     • shown  celui dont la promo voit l'avancement (vide : le premier) ;
     • gone   le premier projet a été supprimé : sa place attend le prochain.

   La première partie du module est pure (testée dans tests/core.test.mjs), la seconde dessine les onglets du
   tableau de bord et la fenêtre « Mes projets ». Ce qui touche à la base reste dans app.js.
============================================================ */
import { writtenOn, reworkedOn, cutOn, isActiveDay, hasJoker } from './core.js';
import { wordsFor } from './work.js';

export const FIRST = 'main';
export const MAX_PROJECTS = 12;
/** Au-delà, le document du compte approcherait la taille que la base accepte (1 Mo). */
export const MAX_BYTES = 800000;

/** Ce qui appartient à un projet. Tout le reste est commun. */
export const PROJECT_FIELDS = [
  'workType', 'chapters', 'startDate', 'milestones', 'documentTitle', 'deadline', 'deadlineMonth', 'marginDays', 'marginSet', 'dueFrom', 'dailyGoal',
  'introLast', 'meetWeeks', 'activity', 'rework', 'cuts', 'journal', 'trackedSince', 'docFiles', 'docIgnore', 'syncLog', 'report',
];
/** Les réglages de l'éditeur propres au projet ; où sont gardés les textes et la typographie valent pour tous. */
const WRITER_OWN = ['on', 'asked', 'layout', 'own', 'off', 'moves', 'cite', 'cover'];
const ACCOUNT_ONLY = ['projects', 'proj', 'shown', 'gone'];

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const pick = (o, keys) => { const out = {}; for (const k of keys) if (o[k] !== undefined) out[k] = o[k]; return out; };
const drop = (o, keys) => { const out = {}; for (const [k, v] of Object.entries(o)) if (!keys.includes(k)) out[k] = v; return out; };

export const isProjectId = id => typeof id === 'string' && (id === FIRST || /^[a-z0-9]{6,24}$/.test(id));

/** Les projets du compte, du plus ancien au plus récent (leurs identifiants commencent par leur date de création). */
export function projectIds(account) {
  const a = isObj(account) ? account : {};
  const more = Object.keys(isObj(a.projects) ? a.projects : {}).filter(id => id !== FIRST && isProjectId(id) && isObj(a.projects[id])).sort();
  return a.gone === true && more.length ? more : [FIRST, ...more];
}

/** Celui qu'on retrouve en ouvrant le Journal. */
export function lastOpen(account) {
  const ids = projectIds(account);
  return account && ids.includes(account.proj) ? account.proj : ids[0];
}

/** Les données d'un projet, réunies avec celles de la personne : ce que l'application lit comme un compte à un seul projet. */
export function openRaw(account, id) {
  const a = isObj(account) ? account : {};
  const common = drop(a, ACCOUNT_ONLY);
  if (id === FIRST) return common;
  const p = (isObj(a.projects) && a.projects[id]) || {};
  return {
    ...drop(common, [...PROJECT_FIELDS, 'lastDocImport']),
    ...pick(p, PROJECT_FIELDS),
    writer: { ...drop(isObj(a.writer) ? a.writer : {}, WRITER_OWN), ...pick(isObj(p.writer) ? p.writer : {}, WRITER_OWN) },
  };
}

/** L'inverse : ce qu'il faut écrire dans le document du compte pour enregistrer ce projet, chaque chose à sa place. */
export function closeRaw(flat, id) {
  if (id === FIRST) return { ...flat };
  const w = isObj(flat.writer) ? flat.writer : {};
  return {
    ...drop(flat, [...PROJECT_FIELDS, 'writer']),
    writer: drop(w, WRITER_OWN),
    projects: { [id]: { ...pick(flat, PROJECT_FIELDS), writer: pick(w, WRITER_OWN) } },
  };
}

/** Le document du compte après cette écriture (la copie que l'on garde en mémoire). */
export function overlay(account, payload) {
  const a = isObj(account) ? account : {};
  const out = { ...a, ...payload };
  if (payload.projects) out.projects = { ...(isObj(a.projects) ? a.projects : {}), ...payload.projects };
  if (payload.projects && isObj(payload.writer)) out.writer = { ...(isObj(a.writer) ? a.writer : {}), ...payload.writer };
  return out;
}

/**
 * Le document du compte en entier, à partir de ses projets : parts = [{ id, flat }] (l'état de chacun, prêt à être
 * enregistré), cur = celui qui est ouvert, et dont les réglages communs font foi (here, s'il n'est pas dans la liste) ; none = un projet vide.
 */
export function joinRaw(parts, cur, none, here = parts.find(p => p.id === cur).flat) {
  const first = parts.find(p => p.id === FIRST);
  const own = first ? first.flat : none;
  const more = parts.filter(p => p.id !== FIRST);
  return {
    ...here,
    ...pick(own, PROJECT_FIELDS),
    writer: { ...drop(here.writer, WRITER_OWN), ...pick(own.writer, WRITER_OWN) },
    ...(more.length ? { projects: Object.fromEntries(more.map(p => [p.id, closeRaw(p.flat, p.id).projects[p.id]])) } : {}),
    ...(first ? {} : { gone: true }),
  };
}

/** Les champs à remplacer en entier (« tout remettre comme avant ») : ceux de ce projet et ceux de la personne, jamais les autres projets. */
export function fieldPaths(payload) {
  const out = [];
  for (const k of Object.keys(payload)) {
    if (payload[k] === undefined) continue;              // la base refuse un champ annoncé et absent
    if (k === 'projects') out.push(...Object.keys(payload.projects).map(id => `projects.${id}`));
    else if (k === 'writer' && payload.projects) out.push(...Object.keys(payload.writer).map(x => `writer.${x}`));
    else out.push(k);
  }
  return out;
}

/** Rien n'y a été fait : un projet créé puis quitté aussitôt ne laisse pas de trace. */
/** Rien n'est encore rangé au plan : pas de chapitre, ou seulement celui que l'éditeur a ouvert d'office et où rien n'est écrit. */
export const blankPlan = chapters => !chapters.length
  || (chapters.length === 1 && chapters[0].auto === true && !chapters[0].subsections.length && !(chapters[0].writtenPages > 0));
export const isBlank = s => blankPlan(s.chapters) && !s.documentTitle && !s.deadline && !Object.keys(s.activity).length && !Object.keys(s.journal).length && !Object.keys(s.docFiles).length;

export function totalsOf(chapters) {
  let total = 0;
  let written = 0;
  for (const ch of chapters) {
    for (const x of ch.subsections.length ? ch.subsections : [ch]) { total += x.targetPages || 0; written += x.writtenPages || 0; }
  }
  return { total, written: Math.round(written * 10) / 10 };
}

/**
 * Le nom court d'un projet : son titre jusqu'aux deux-points, sinon « Ma thèse », « Mon livre ».
 * Deux projets du même nom se numérotent, sauf un écrit de groupe à côté du sien : « Les ponts (groupe) ». list : [{ id, title, type, blank, team }], dans l'ordre.
 */
export function projectNames(list) {
  const names = {};
  const seen = new Map();
  for (const p of list) {
    const head = String(p.title || '').split(/\s*[:.?!]\s+|\s*\u00A0[:?!]\s*/)[0].trim();
    const base = head.length >= 3 ? head : String(p.title || '').trim() || (p.team ? 'Notre travail' : p.blank && !p.type ? 'Nouveau projet' : wordsFor(p.type).my);
    const ours = `${base} (groupe)`;
    const key = p.team && seen.has(base) && !seen.has(ours) ? ours : base;
    const n = (seen.get(key) || 0) + 1;
    seen.set(key, n);
    names[p.id] = n > 1 ? `${key} ${n}` : key;
  }
  return names;
}

/**
 * Ce qui a été fait dans les autres projets, jour par jour. La série, l'agenda et la fiche de la promo sont ceux de
 * la personne : une journée passée sur le roman compte aussi quand on regarde la thèse.
 * others : [{ id, name, s: état }]. Renvoie null s'il n'y a pas d'autre projet, sinon
 * { since, days: { jour: { w: pages écrites, x: écrites ou retravaillées, on: journée active, j: joker, by: [{ name, w }] } } }
 */
export function elsewhereOf(others) {
  if (!others.length) return null;
  let since = '';
  const days = {};
  for (const { name, s } of others) {
    if (s.trackedSince && (!since || s.trackedSince < since)) since = s.trackedSince;
    // Le temps d'écriture est commun : il ne doit pas rendre active une journée où ce projet-là n'a pas bougé
    const own = { activity: s.activity, rework: s.rework, cuts: s.cuts, journal: s.journal };
    for (const k of new Set([...Object.keys(s.activity), ...Object.keys(s.rework), ...Object.keys(s.cuts), ...Object.keys(s.journal)])) {
      const on = isActiveDay(own, k);
      const j = hasJoker(s.journal, k);
      if (!on && !j) continue;
      const w = Math.max(0, writtenOn(own, k));
      const d = days[k] || (days[k] = { w: 0, x: 0, on: false, j: false, by: [] });
      d.w = Math.round((d.w + w) * 100) / 100;
      d.x = Math.round((d.x + w + reworkedOn(own, k)) * 100) / 100;
      d.on = d.on || on;
      d.j = d.j || j;
      if (w >= 0.05 || reworkedOn(own, k) > 0 || cutOn(own, k) > 0) d.by.push({ name, w });
    }
  }
  return { since, days };
}

/* ============================================================
   LA PAGE : les onglets du tableau de bord (à partir de deux projets) et la fenêtre « Mes projets »
   ctx, donné par app.js :
     list()                [{ id, name, type, written, total, deadline, blank, on, team }], le projet ouvert porte on ; team : combien ils sont, dans un groupe
     open(id, stay), add(), remove(id)      stay : on change de projet depuis « Mes textes », et l'on y reste
     shown()               le projet que voit la promo, ou null si la question ne se pose pas ; show(id)
     ui                    esc, fmt1, typo, icon, openModal, closeModal
============================================================ */
export function createProjects(ctx) {
  const { esc, fmt1, typo, icon, openModal, closeModal } = ctx.ui;
  const tabs = () => document.getElementById('pjTabs');
  /** Les onglets : un par projet, rien quand il n'y en a qu'un. Les mêmes sur le tableau de bord et sur « Mes textes ». */
  const tabsHTML = list => (list.length < 2 ? '' : list.map(p => `<button type="button" class="pj-tab${p.on ? ' on' : ''}" data-pj="open" data-v="${p.id}"${p.on ? ' aria-current="true"' : ''} title="${esc(p.name)}"><span>${esc(p.name)}</span></button>`).join('')
    + `<button type="button" class="pj-more" data-pj="window" aria-label="Gérer mes projets" title="Gérer mes projets">${icon('more')}</button>`);
  const body = () => document.getElementById('pjBody');

  function render() {
    const box = tabs();
    if (!box) return;
    const list = ctx.list();
    const many = list.length > 1;
    box.classList.toggle('hidden', !many);
    const html = tabsHTML(list);
    if (box._html !== html) {
      const had = box.contains(document.activeElement);
      box._html = html;
      box.innerHTML = html;
      const on = box.querySelector('.pj-tab.on');
      if (on) { box.scrollLeft = Math.max(0, on.offsetLeft - 40); if (had) on.focus({ preventScroll: true }); }
    }
    const menu = document.getElementById('pjMenu');         // au menu à partir de deux ; le premier de plus se demande dans les Réglages
    if (menu) menu.classList.toggle('hidden', list.length < 2);
    if (isOpen()) draw();
  }

  const isOpen = () => { const m = document.getElementById('pjModal'); return !!m && !m.classList.contains('hidden'); };

  function draw() {
    const list = ctx.list();
    const mine = list.filter(p => !p.team);              // la promo ne montre que mes projets à moi, et l'un d'eux ne s'efface que s'il m'en reste un autre
    const many = mine.length > 1;
    const shown = ctx.shown();
    const line = p => {
      const what = p.team ? (p.team > 1 ? `Groupe de ${p.team}` : 'Travail de groupe') : wordsFor(p.type).Short;
      if (!p.total) return `${what} · plan à faire`;
      return `${what} · ${fmt1(p.written)} p. sur ${fmt1(p.total)}`;
    };
    body().innerHTML = typo(`<ul class="pj-list">${list.map(p => `<li class="pj-row${p.on ? ' on' : ''}">
        <button type="button" class="pj-open" data-pj="open" data-v="${p.id}"${p.on ? ' aria-current="true"' : ''}>
          <span class="pj-name">${esc(p.name)}</span><span class="pj-sub">${esc(line(p))}</span></button>
        ${p.on ? `<span class="pj-on">${icon('check', 'ic-sm')}ouvert</span>` : ''}
        ${p.team ? `<button type="button" class="pj-del pj-quit" data-pj="remove" data-v="${p.id}" aria-label="Quitter « ${esc(p.name)} »">Quitter</button>`
          : many ? `<button type="button" class="pj-del" data-pj="remove" data-v="${p.id}" aria-label="Supprimer « ${esc(p.name)} »" title="Supprimer">${icon('trash')}</button>` : ''}</li>`).join('')}</ul>
      <div class="pj-new"><button type="button" class="btn btn-neutral" data-pj="add">${icon('plus', 'ic-sm')}Nouveau projet</button>${ctx.teams() ? `
        <button type="button" class="btn btn-neutral" data-pj="team">${icon('users', 'ic-sm')}Travail de groupe</button>
        <button type="button" class="link-btn" data-pj="code">J'ai un code</button>` : ''}</div>
      ${many && shown ? `<div class="form-group pj-shown"><label class="form-label" for="pjShown">Avancement montré à la promo</label>
        <select id="pjShown" class="form-control" data-pj="shown">${mine.map(p => `<option value="${p.id}"${p.id === shown ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>` : ''}`);
  }

  function openWindow() { draw(); openModal('pjModal'); }

  function act(e) {
    const el = e.target.closest('[data-pj]');
    if (!el || el.tagName === 'SELECT') return;
    const v = el.dataset.v;
    if (el.dataset.pj === 'window') openWindow();
    else if (el.dataset.pj === 'open') { closeModal('pjModal'); ctx.open(v, !!el.closest('#viewWrite')); }
    else if (el.dataset.pj === 'add') { closeModal('pjModal'); ctx.add(); }
    else if (el.dataset.pj === 'team' || el.dataset.pj === 'code') { closeModal('pjModal'); ctx.team(el.dataset.pj); }
    else if (el.dataset.pj === 'remove') ctx.remove(v);
  }

  tabs().addEventListener('click', act);
  document.getElementById('viewWrite').addEventListener('click', act);
  body().addEventListener('click', act);
  body().addEventListener('change', e => { if (e.target.dataset.pj === 'shown') ctx.show(e.target.value); });
  return { render, openWindow, tabs: () => tabsHTML(ctx.list()) };
}
