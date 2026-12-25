/* ============================================================
   GROUPES — un écrit à plusieurs : tout ce qui se calcule

   Un écrit de groupe est un projet comme un autre (projets.js), avec le même tableau de bord et le même plan. Ce qui est
   commun vient d'un document partagé, groups/{id} ; ce qui tient à la personne (son journal, ses textes, ses jours
   d'écriture) reste dans son compte. Le document partagé :
       { v                                                  la forme de ces données : une application plus ancienne n'y écrit pas
         documentTitle, workType, deadline, marginDays…     le travail à rendre
         m: { place: { n: prénom, at, out } }               les personnes : une place est un prénom, elle existe avant tout compte
         k: { place: empreinte }, by, code, course          qui a pris la sienne, qui mène, l'invitation, le cours (commun.js, règles)
         p: { partie: { up, o, title, targetPages, writtenPages, who: { place: true }, due, review…, gone, into } }
         days: { 'AAAA-MM-JJ': { place: pages } }           qui a écrit, quel jour ; « _ » : on ne sait pas qui
         t: { id: { n, who, d, ok, o } }                    ce qui ne se compte pas en pages : la page de garde, le dépôt…
         steps: { id: { n, d } }, meet                      les dates, et l'heure, que le groupe se donne
         docFiles, docIgnore, w }                           le document suivi pour tous, les textes écrits ici, leur mise en page
   Aucun compte n'y est nommé : un prénom ne mène pas au pseudonyme de la promo.

   Le plan y est une table, et non une liste. Chaque appareil n'envoie que ce qu'il a changé, champ par champ : deux
   personnes au même moment ne s'effacent pas. Les pages s'ajoutent (« une de plus »), elles ne se remplacent pas : deux
   « + » en font deux, même hors connexion. Quand un même titre est changé des deux côtés, le dernier envoyé l'emporte.
   Une partie supprimée est seulement retirée (gone) : la page que quelqu'un y ajoutait au même moment n'est pas perdue, et on
   peut la remettre. Fusionnée, elle dit avec laquelle (into) : les pages arrivées en retard la suivent.

   Trois états se comparent toujours : base, le dernier reçu ; mine, celui de cet écran ; theirs, celui qui arrive.
       changes(base, mine)         ce qu'il faut envoyer
       merge(base, mine, theirs)   ce que l'écran doit montrer, sans rien perdre de ce qui n'est pas encore parti
       revert(after, before, now)  « Annuler » : défaire mon geste, et lui seul

   Ce module est pur : ni base, ni écran (commun.js parle à la base, equipe.js dessine).
============================================================ */
import { isDayKey, addDays, diffDays, countWritingDays, plusDays, schedule, proofDays, writeOrder, isSidePart, forecast } from './core.js';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const round = (v, n) => Math.round((Number(v) || 0) * n) / n;
const tenth = v => round(v, 10);
const cents = v => round(v, 100);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const okId = id => /^[A-Za-z0-9_-]{1,40}$/.test(id);
const okPlace = u => typeof u === 'string' && /^[a-z][a-z0-9]{1,23}$/.test(u);

/** La forme des données : un groupe plus récent que l'application se lit, mais ne s'écrit pas. */
export const VERSION = 1;
export const MAX_MEMBERS = 12;
/** Des pages lues dans le document commun, dans une partie que personne n'a prise. */
export const NOBODY = '_';
const STATES = ['sent', 'revise', 'ok'];       // où en est une partie : écrite et à relire, à reprendre, relue

/** Deux valeurs identiques, quel que soit l'ordre des champs. */
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isObj(a) || !isObj(b)) return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(x => x in b && same(a[x], b[x]));
}

/* ------------------------------------------------------------
   LIRE — un document partagé, remis d'aplomb
------------------------------------------------------------ */
function cleanHead(r) {
  const deadline = isDayKey(r.deadline) ? r.deadline : null;
  const margin = Number.isFinite(r.marginDays) ? Math.max(0, Math.min(180, Math.round(r.marginDays))) : null;
  return {
    documentTitle: str(r.documentTitle, 200),
    workType: str(r.workType, 12),
    deadline,
    deadlineMonth: r.deadlineMonth === true && !!deadline,
    marginDays: margin,
    marginSet: margin !== null,
    dueFrom: deadline && isDayKey(r.dueFrom) ? r.dueFrom : '',
    startDate: isDayKey(r.startDate) ? r.startDate : null,
    trackedSince: isDayKey(r.trackedSince) ? r.trackedSince : null,
    introLast: r.introLast !== false,
    help: isDayKey(r.help) ? r.help : '',            // le groupe demande un point à son enseignant·e, depuis ce jour
  };
}

/** Un ensemble, tenu en table ({ clé: true }) : deux personnes qui y ajoutent chacune la leur y sont toutes les deux. */
function cleanSet(raw, ok, max) {
  const keys = Array.isArray(raw) ? raw : isObj(raw) ? Object.keys(raw).filter(k => raw[k] === true) : [];
  return Object.fromEntries([...new Set(keys)].filter(ok).sort().slice(0, max).map(k => [k, true]));
}
const some = o => Object.keys(o).length > 0;

/** Une partie du plan ; null si elle n'a pas de titre : ce n'en est pas une. */
function cleanPart(x) {
  if (!isObj(x) || typeof x.title !== 'string' || !x.title.trim()) return null;
  const o = {
    up: typeof x.up === 'string' && okId(x.up) ? x.up : '',
    o: Number.isFinite(x.o) ? x.o : 1e6,
    title: x.title.slice(0, 300),
    targetPages: Math.max(0, Math.min(9999, Math.round(Number(x.targetPages)) || 0)),
    writtenPages: Math.max(0, tenth(x.writtenPages)),
  };
  const who = cleanSet(x.who, okPlace, MAX_MEMBERS);
  if (some(who)) o.who = who;
  if (isDayKey(x.due)) o.due = x.due;
  if (STATES.includes(x.review)) {
    o.review = x.review;
    if (isDayKey(x.reviewDate)) o.reviewDate = x.reviewDate;
    if (okPlace(x.reviewBy)) o.reviewBy = x.reviewBy;
  }
  for (const k of ['moved', 'auto', 'autoT']) if (x[k] === true) o[k] = true;
  if (typeof x.was === 'string' && x.was.trim() && x.was !== o.title) o.was = x.was.slice(0, 300);
  if (typeof x.docKey === 'string' && x.docKey) o.docKey = x.docKey.slice(0, 300);
  if (typeof x.docFile === 'string' && x.docFile) o.docFile = x.docFile.slice(0, 100);
  for (const k of o.docFile ? ['docWords', 'docPages'] : []) if (Number.isFinite(x[k]) && x[k] >= 0) o[k] = tenth(x[k]);
  const ex = cleanSet(x.ex, okId, 200);
  if (some(ex)) o.ex = ex;
  if (isObj(x.gone) && isDayKey(x.gone.d)) {
    o.gone = { by: okPlace(x.gone.by) ? x.gone.by : '', d: x.gone.d };
    if (typeof x.into === 'string' && okId(x.into)) o.into = x.into;
  }
  return o;
}

/** Où se lisent les pages d'une partie : chez elle, ou chez celle qui l'a reprise, de fusion en fusion. */
function seat(p, id) {
  let at = id;
  while (p[at].gone && p[at].into && p[p[at].into]) at = p[at].into;
  return at;
}
/** Deux fusions croisées au même moment (A dans B, B dans A) : la première du plan reste, l'autre l'a rejointe. */
function untie(p) {
  for (const id of Object.keys(p)) {
    const seen = [];
    let at = id;
    while (p[at] && p[at].gone && p[at].into && !seen.includes(at)) { seen.push(at); at = p[at].into; }
    if (!seen.includes(at)) continue;
    const first = seen.slice(seen.indexOf(at)).sort((a, b) => p[a].o - p[b].o || (a < b ? -1 : 1))[0];
    delete p[first].gone;
    delete p[first].into;
  }
}

/** Les parties rangées sous chacune ('' : les chapitres), dans l'ordre du plan. Celles qu'on a retirées n'y sont pas. */
function kidsOf(p) {
  const kids = new Map();
  for (const id of Object.keys(p)) if (!p[id].gone) kids.set(p[id].up, [...(kids.get(p[id].up) || []), id]);
  for (const list of kids.values()) list.sort((a, b) => p[a].o - p[b].o || (a < b ? -1 : 1));
  return kids;
}

/**
 * Le plan n'a que deux étages, et chaque partie y a une place, même quand deux personnes l'ont changé au même moment :
 * dont le chapitre a disparu, elle devient un chapitre ; rangée sous une sous-partie, elle remonte à côté d'elle.
 */
function cleanParts(raw) {
  const p = {};
  const pages = {};
  for (const [id, x] of Object.entries(isObj(raw) ? raw : {})) {
    const part = okId(id) ? cleanPart(x) : null;
    if (part) { p[id] = part; pages[id] = tenth(x.writtenPages); }
  }
  untie(p);
  // Les pages arrivées sur une partie fusionnée entre-temps vont à celle qui l'a reprise
  for (const id of Object.keys(p)) {
    const to = seat(p, id);
    if (to !== id && pages[id]) { pages[to] += pages[id]; pages[id] = 0; }
  }
  const over = id => {
    const up = p[id].up;
    const at = up && p[up] ? seat(p, up) : '';
    return at && at !== id && !p[at].gone ? at : '';
  };
  const home = id => {
    const seen = new Set([id]);
    let at = over(id);
    for (let up = at && over(at); up; up = over(at)) {
      if (seen.has(at)) return '';
      seen.add(at);
      at = up;
    }
    return at === id ? '' : at;
  };
  const ups = Object.keys(p).filter(id => !p[id].gone).map(id => [id, home(id)]);
  for (const [id, up] of ups) p[id].up = up;
  // Le chapitre qu'on découpait pendant qu'un autre y ajoutait une page, ou le découpait aussi : ses sous-parties se partagent la différence
  for (const [up, list] of kidsOf(p)) {
    if (!up) continue;
    let rest = pages[up];
    pages[up] = 0;
    for (const id of list) {
      pages[id] = tenth(pages[id] + rest);
      rest = Math.min(0, pages[id]);
      if (!rest) break;
    }
  }
  for (const id of Object.keys(p)) p[id].writtenPages = Math.max(0, tenth(pages[id]));
  return p;
}

function cleanTable(raw, clean, max, ok = k => k.length <= 128) {
  const out = {};
  for (const [k, x] of Object.entries(isObj(raw) ? raw : {})) {
    const v = k && ok(k) ? clean(x) : null;
    if (v !== null && v !== undefined) out[k] = v;
  }
  const keys = Object.keys(out);
  if (keys.length > max) for (const k of keys.sort().slice(0, keys.length - max)) delete out[k];
  return out;
}
const cleanStep = x => (isObj(x) && isDayKey(x.d) && str(x.n, 80).trim() ? { n: str(x.n, 80).trim(), d: x.d } : null);
export const cleanSteps = raw => cleanTable(raw, cleanStep, 12, okId);

function cleanTask(x) {
  if (!isObj(x) || !str(x.n, 80).trim()) return null;
  const who = cleanSet(x.who, okPlace, MAX_MEMBERS);
  return { n: str(x.n, 80).trim(), o: Number.isFinite(x.o) ? x.o : 1e6, ...(some(who) ? { who } : {}), ...(isDayKey(x.d) ? { d: x.d } : {}), ...(isDayKey(x.ok) ? { ok: x.ok } : {}) };
}

/** Une personne : son prénom, quand elle a été ajoutée, et le jour où elle est partie. */
const cleanPerson = x => (isObj(x) ? { n: str(x.n, 30).trim(), at: str(x.at, 30), ...(isDayKey(x.out) ? { out: x.out } : {}) } : null);

/** L'heure que le groupe se donne pour écrire ensemble. */
function cleanMeet(x) {
  if (!isObj(x) || !/^\d\d:\d\d$/.test(x.time || '')) return null;
  const days = [...new Set((Array.isArray(x.days) ? x.days : []).filter(d => Number.isInteger(d) && d >= 0 && d <= 6))].sort();
  return days.length ? { on: x.on !== false, days, time: x.time, len: Math.max(10, Math.min(180, Math.round(Number(x.len)) || 60)), zone: str(x.zone, 60) } : null;
}

function cleanDays(raw) {
  const out = {};
  for (const [k, by] of Object.entries(isObj(raw) ? raw : {})) {
    if (!isDayKey(k) || !isObj(by)) continue;
    const own = Object.entries(by).filter(([u, v]) => (u === NOBODY || okPlace(u)) && cents(v)).map(([u, v]) => [u, cents(v)]);
    if (own.length) out[k] = Object.fromEntries(own);
  }
  return out;
}

/** Les textes écrits ici sont au groupe : quels chapitres se comptent d'après leur texte (own), les pages écrites ailleurs (off), et leur mise en page. */
const WRITER = ['layout', 'cite', 'cover', 'on', 'asked', 'own', 'off', 'moves'];
const cleanWriter = raw => {
  const w = isObj(raw) ? raw : {};
  return {
    layout: isObj(w.layout) ? w.layout : {}, cite: isObj(w.cite) ? w.cite : {}, cover: isObj(w.cover) ? w.cover : { on: null, line: '' },
    on: typeof w.on === 'boolean' ? w.on : null, asked: w.asked === true,
    own: cleanTable(w.own, x => (typeof x === 'boolean' ? x : null), 400, okId),
    off: cleanTable(w.off, x => (tenth(x) > 0 ? tenth(x) : null), 400, okId),
    moves: Array.isArray(w.moves) ? w.moves.slice(0, 400) : [],
  };
};

/** Ce que partagent les membres, tel qu'il se compare et se montre. */
export function cleanShared(raw) {
  const r = isObj(raw) ? raw : {};
  return {
    ...cleanHead(r),
    m: cleanTable(r.m, cleanPerson, 40, okPlace),
    p: cleanParts(r.p),
    days: evened(cleanDays(r.days), r.p),
    t: cleanTable(r.t, cleanTask, 40, okId),
    steps: cleanSteps(r.steps),
    meet: cleanMeet(r.meet),
    docFiles: cleanTable(r.docFiles, x => (isObj(x) ? x : null), 40, okId),
    docIgnore: cleanSet(r.docIgnore, k => k.length > 0 && k.length <= 300, 200),
    w: cleanWriter(r.w),
  };
}

/**
 * Deux personnes ont retiré la même page au même instant : la partie serait à moins un. Elle se lit zéro, et la page de trop est rendue au
 * dernier jour noté, sans être à personne : la somme des jours reste le total.
 */
function evened(days, p) {
  const short = Object.values(isObj(p) ? p : {}).reduce((s, x) => s + Math.min(0, isObj(x) && Number.isFinite(x.writtenPages) ? x.writtenPages : 0), 0);
  const last = short < 0 ? Object.keys(days).sort().pop() : '';
  if (last) days[last][NOBODY] = cents((days[last][NOBODY] || 0) - short);
  return days;
}

/** Ce qui ne change qu'en entrant, en partant, ou par qui mène : { id, v, by, here: { place: true }, code, course }. here : les places prises par un compte. */
export function teamFrom(raw, id) {
  const r = isObj(raw) ? raw : {};
  return { id, v: Number.isInteger(r.v) ? r.v : VERSION, by: okPlace(r.by) ? r.by : '', here: cleanSet(Object.keys(isObj(r.k) ? r.k : {}), okPlace, MAX_MEMBERS), code: str(r.code, 12), course: str(r.course, 12) };
}

/* ------------------------------------------------------------
   DU PLAN À LA TABLE, ET RETOUR
------------------------------------------------------------ */
/**
 * Les rangs d'une liste. Ceux qui sont encore dans l'ordre ne bougent pas ; une partie déplacée ou ajoutée se glisse entre ses
 * voisines : déplacer un chapitre n'envoie que ce chapitre. known(id) : le rang qu'elle avait, s'il en reste un.
 */
export function ranks(ids, known) {
  const at = ids.map(known);
  const len = [];
  const prev = [];
  let best = -1;
  ids.forEach((id, j) => {
    len[j] = Number.isFinite(at[j]) ? 1 : 0;
    prev[j] = -1;
    if (!len[j]) return;
    for (let i = 0; i < j; i++) {
      const before = len[i] && (at[i] < at[j] || (at[i] === at[j] && ids[i] < id));
      if (before && len[i] >= len[j]) { len[j] = len[i] + 1; prev[j] = i; }
    }
    if (best < 0 || len[j] > len[best]) best = j;
  });
  const keep = new Set();
  for (let j = best; j >= 0; j = prev[j]) keep.add(j);
  const out = {};
  let lo = null;
  for (let j = 0; j < ids.length;) {
    if (keep.has(j)) { out[ids[j]] = lo = at[j]; j++; continue; }
    let k = j;
    while (k < ids.length && !keep.has(k)) k++;
    const hi = k < ids.length ? at[k] : null;
    const n = k - j;
    if (lo !== null && hi !== null && !((hi - lo) / (n + 1) > 1e-6)) return Object.fromEntries(ids.map((id, i) => [id, i + 1]));   // plus de place entre les deux
    for (let i = 0; i < n; i++) out[ids[j + i]] = lo === null && hi === null ? i + 1 : hi === null ? lo + i + 1 : lo === null ? hi - n + i : lo + (hi - lo) * (i + 1) / (n + 1);
    j = k;
  }
  return out;
}

/**
 * Le plan d'un projet, en table. was : la table qu'on avait. Elle sert à ne changer que les rangs qui ont bougé, et à reconnaître ce
 * qui n'est plus au plan : la partie y reste, marquée comme retirée (par qui, quel jour), et avec qui elle a fusionné le cas échéant.
 */
export function partsOf(chapters, was = {}, by = '', day = '') {
  const p = {};
  const put = (list, up) => {
    const o = ranks(list.map(x => x.id), id => (was[id] && !was[id].gone && was[id].up === up ? was[id].o : NaN));
    for (const x of list) {
      const divided = !up && x.subsections.length > 0;       // un chapitre découpé n'a plus de pages à lui
      p[x.id] = cleanPart({ ...x, gone: null, up, o: o[x.id], title: x.title || 'Sans titre', writtenPages: divided ? 0 : x.writtenPages });
    }
  };
  put(chapters, '');
  for (const ch of chapters) put(ch.subsections, ch.id);
  const heir = {};
  for (const id of Object.keys(p)) for (const old of Object.keys(p[id].ex || {})) if (was[old] && !p[old]) heir[old] = id;
  for (const id of Object.keys(was)) {
    if (p[id]) continue;
    p[id] = was[id].gone ? was[id] : { ...was[id], gone: { by: okPlace(by) ? by : '', d: day }, ...(heir[id] ? { into: heir[id], writtenPages: 0 } : {}) };      // celle qui la reprend a déjà ses pages
  }
  // Ce que dit « into », l'autre n'a pas à le redire
  for (const id of Object.keys(p)) {
    if (p[id].gone || !p[id].ex) continue;
    const ex = Object.keys(p[id].ex).filter(old => !(p[old] && seat(p, old) === id));
    const { ex: _, ...x } = p[id];
    p[id] = ex.length ? { ...x, ex: cleanSet(ex, okId, 200) } : x;
  }
  return p;
}

/** Les chapitres du plan. open : { id: déplié ou non }, réglé par chacun. */
export function chaptersOf(p, open = {}) {
  const kids = kidsOf(p);
  const took = {};
  for (const id of Object.keys(p)) if (p[id].gone && p[id].into) { const to = seat(p, id); if (!p[to].gone) took[to] = [...(took[to] || []), id]; }
  const own = id => {
    const { up, o, who, ex, ...x } = p[id];
    const all = [...Object.keys(ex || {}), ...(took[id] || [])].sort();
    return { id, ...x, ...(who ? { who: Object.keys(who) } : {}), ...(all.length ? { ex: all } : {}) };
  };
  return (kids.get('') || []).map(id => ({ ...own(id), expanded: open[id] !== false, subsections: (kids.get(id) || []).map(own) }));
}

/** Les parties retirées du plan, de la plus récente à la plus ancienne : [{ id, title, pages, by, d }]. Fusionnées, elles n'y sont pas. */
export const goneOf = shared => Object.keys(shared.p).filter(id => shared.p[id].gone && seat(shared.p, id) === id)
  .map(id => ({ id, title: shared.p[id].title, pages: shared.p[id].writtenPages, by: shared.p[id].gone.by, d: shared.p[id].gone.d }))
  .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.id < b.id ? -1 : 1));

/**
 * Ce que l'écran a de commun avec les autres. me : ma place ; day : aujourd'hui, pour dire quand une partie a été retirée. was : ce que
 * cette fonction a rendu la fois d'avant (ou ce qui a été montré depuis). À demander juste avant de retirer une partie : les pages qu'on
 * vient d'y noter, et qui ne sont pas encore parties, y restent.
 */
export function toShared(state, me, was = null, day = '') {
  const g = state.group || {};
  const days = {};
  const put = (k, u, v) => { if (!cents(v)) return; if (!days[k]) days[k] = {}; days[k][u] = cents(v); };
  for (const [k, by] of Object.entries(g.days || {})) for (const [u, v] of Object.entries(by)) if (u !== me) put(k, u, v);
  for (const [k, v] of Object.entries(state.activity || {})) put(k, me, v);
  const w = state.writer || {};
  return cleanShared({
    ...state, days, m: g.m, t: g.t, steps: g.steps, meet: g.meet, p: partsOf(state.chapters, was ? was.p : {}, me, day),
    w: Object.fromEntries(WRITER.map(k => [k, w[k]])),
  });
}

/** Les champs de l'écran, d'après ce qui est commun. Mes pages reviennent dans mon calendrier, celles des autres à côté. */
export function fromShared(shared, state, me) {
  const { p, days, m, t, steps, meet, w, docIgnore, ...head } = shared;
  const activity = {};
  const others = {};
  for (const [k, by] of Object.entries(days)) {
    const { [me]: mine, ...rest } = by;
    if (mine) activity[k] = mine;
    if (Object.keys(rest).length) others[k] = rest;
  }
  return {
    ...head, activity, docIgnore: Object.keys(docIgnore),
    chapters: chaptersOf(p, Object.fromEntries((state.chapters || []).map(c => [c.id, c.expanded]))),
    writer: { ...(state.writer || {}), ...w },
    group: { ...(state.group || {}), me, m, days: others, t, steps, meet },
  };
}

/* ------------------------------------------------------------
   ENVOYER ET RECEVOIR — champ par champ
------------------------------------------------------------ */
const SET = 'set';       // le dernier envoyé l'emporte
const SUM = 'sum';       // cela s'ajoute
const all = (names, how) => Object.fromEntries(names.map(k => [k, how]));
const FORM = { of: {
  ...all(['documentTitle', 'workType', 'deadline', 'deadlineMonth', 'marginDays', 'marginSet', 'dueFrom', 'startDate', 'trackedSince', 'introLast', 'help', 'meet'], SET),
  m: { each: { whole: true, of: all(['n', 'at', 'out'], SET) } },
  p: { each: { whole: true, of: {                         // whole : une partie se crée d'un bloc
    ...all(['up', 'o', 'title', 'targetPages', 'due', 'review', 'reviewDate', 'reviewBy', 'moved', 'auto', 'autoT', 'was', 'docKey', 'docFile', 'docWords', 'docPages', 'gone', 'into'], SET),
    who: { each: SET }, ex: { each: SET }, writtenPages: SUM,
  } } },
  days: { each: { each: SUM } },
  t: { each: { whole: true, of: { ...all(['n', 'o', 'd', 'ok'], SET), who: { each: SET } } } },
  steps: { each: SET },
  docFiles: { each: SET },
  docIgnore: { each: SET },
  w: { of: { ...all(['layout', 'cite', 'cover', 'on', 'asked', 'moves'], SET), own: { each: SET }, off: { each: SUM } } },
} };
const under = (form, k) => form.each || form.of[k];
const names = (form, ...list) => [...new Set(list.flatMap(o => Object.keys(o || {})))].filter(k => under(form, k));

function diff(form, a, b, path, out) {
  if (form === SUM) {
    const v = cents((b || 0) - (a || 0));
    if (v) out.push({ path, op: 'inc', v });
  } else if (form === SET || (form.whole && (a === undefined || b === undefined))) {
    if (b === undefined) { if (a !== undefined) out.push({ path, op: 'del' }); } else if (!same(a, b)) out.push({ path, op: 'set', v: b });
  } else for (const k of names(form, a, b)) diff(under(form, k), (a || {})[k], (b || {})[k], [...path, k], out);
  return out;
}

/** Une seule écriture par champ : ce qui s'ajoute à un changement déjà prévu s'y fond. */
function fold(ops, more) {
  for (const x of more) {
    const over = ops.find(o => o.op !== 'inc' && o.path.length <= x.path.length && o.path.every((k, i) => k === x.path[i]));
    const twin = ops.find(o => o.op === 'inc' && x.op === 'inc' && same(o.path, x.path));
    if (twin) twin.v = cents(twin.v + x.v);
    else if (!over) ops.push(x);
    else if (over.path.length < x.path.length) over.v = applied(over.v || {}, [{ ...x, path: x.path.slice(over.path.length) }]);
    else Object.assign(over, x.op === 'inc' ? { op: 'set', v: cents((over.v || 0) + x.v) } : x);
  }
  return ops;
}

/**
 * Ce qu'il faut envoyer : [{ path: ['p', id, 'title'], op: 'set' | 'inc' | 'del', v }]. raw : le document reçu, tel quel (il
 * peut porter des champs que cette version ne connaît pas : on n'y touche pas).
 */
export function changes(raw, mine) {
  let ops = [];
  for (let i = 0; i < 5; i++) {            // une partie retirée emporte parfois des pages qui se montraient ailleurs : on vérifie, et on complète
    const more = diff(FORM, cleanShared(applied(raw, ops)), mine, [], []);
    if (!more.length) break;
    ops = fold(ops, more);
  }
  if (!ops.length) return ops;
  const p = isObj(raw && raw.p) ? raw.p : {};
  for (const id of Object.keys(p)) {
    if (!cleanPart(p[id])) { if (!mine.p[id]) fold(ops, [{ path: ['p', id], op: 'del' }]); }                   // une page arrivée sur une partie qui n'existe pas
    else if (p[id].gone && mine.p[id] && !mine.p[id].gone && !ops.some(o => o.path[1] === id && o.path[2] === 'gone')) fold(ops, [{ path: ['p', id, 'gone'], op: 'del' }, { path: ['p', id, 'into'], op: 'del' }]);   // deux fusions croisées, démêlées pour de bon
  }
  return ops;
}

function blend(form, base, mine, theirs) {
  if (form === SUM) return cents((mine || 0) + (theirs || 0) - (base || 0));
  if (form === SET) return same(base, mine) ? theirs : mine;
  if (form.whole) {
    if (theirs === undefined) return base === undefined ? mine : undefined;      // créée ici et pas encore partie ; ou supprimée par quelqu'un
    if (mine === undefined) return base === undefined ? theirs : undefined;      // créée par quelqu'un ; ou supprimée ici
  }
  const out = {};
  for (const k of names(form, base, mine, theirs)) {
    const v = blend(under(form, k), (base || {})[k], (mine || {})[k], (theirs || {})[k]);
    if (v !== undefined) out[k] = v;
  }
  return out;
}
/** Ce que l'écran doit montrer quand un état arrive : les changements des autres, par-dessus ce qui n'est pas encore parti d'ici. */
export const merge = (base, mine, theirs) => cleanShared(blend(FORM, cleanShared(base), mine, cleanShared(theirs)));

/**
 * « Annuler ». before et after : ce qui était commun avant et juste après mon geste ; now : à présent. Seul mon geste est défait : ce que
 * les autres ont fait depuis reste. Rend aussi kept : ce qu'une autre personne a changé entre-temps, et qu'on lui laisse.
 */
export function revert(before, after, now, me = '', day = '') {
  const kept = [];
  const back = (form, b, a, n, path) => {
    if (form === SUM) return cents((n || 0) + (b || 0) - (a || 0));
    if (same(a, b)) return n;
    if (form === SET || (form.whole && (a === undefined || b === undefined))) {
      if (same(b, n)) return n;
      if (same(a, n)) return b;
      kept.push(path);
      return n;
    }
    const out = {};
    for (const k of names(form, b, a, n)) {
      const v = back(under(form, k), (b || {})[k], (a || {})[k], (n || {})[k], [...path, k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  };
  const out = back(FORM, before, after, now, []);
  // Une partie que ce geste avait créée est retirée, et non effacée : un autre appareil y ajoute peut-être une page en ce moment
  for (const id of Object.keys(now.p)) if (!before.p[id] && after.p[id] && !out.p[id]) out.p[id] = { ...now.p[id], writtenPages: 0, gone: { by: me, d: day }, ...(now.p[id].up ? { into: now.p[id].up } : {}) };
  return { shared: cleanShared(out), kept };
}

/** Le document après ces changements, comme la base le fera. */
export function applied(raw, ops) {
  const out = { ...raw };
  for (const { path, op, v } of ops) {
    let at = out;
    path.slice(0, -1).forEach(k => { at[k] = isObj(at[k]) ? { ...at[k] } : {}; at = at[k]; });
    const k = path[path.length - 1];
    if (op === 'del') delete at[k];
    else at[k] = op === 'inc' ? (Number(at[k]) || 0) + v : v;
  }
  return out;
}

/* ------------------------------------------------------------
   QUI FAIT QUOI
------------------------------------------------------------ */
/** Les parties où l'on écrit. Une sous-partie suit son chapitre (qui, pour quand, terminé) tant qu'elle n'a rien à elle. */
export function leaves(chapters) {
  const row = (ch, ss) => {
    const x = ss || ch;
    const target = x.targetPages || 0;
    const written = tenth(x.writtenPages);
    const review = (ss && ss.review) || ch.review || '';
    const done = review === 'ok' || (target > 0 && written >= target);
    return { id: x.id, ch, ss, title: x.title, target, written, left: done ? 0 : Math.max(0, tenth(target - written)), done, review,
      who: (x.who && x.who.length ? x.who : ch.who) || [], due: x.due || ch.due || '' };
  };
  return chapters.flatMap(ch => (ch.subsections.length ? ch.subsections.map(ss => row(ch, ss)) : [row(ch, null)]));
}

/** Écrit un champ d'une partie (who, due) : posé sur un chapitre, il vaut pour toutes ses sous-parties. v vide : l'enlever. */
export function give(chapters, id, key, v) {
  const put = (x, val) => { if (val && val.length) x[key] = val; else delete x[key]; };
  for (const ch of chapters) {
    if (ch.id === id) {
      put(ch, v);
      for (const ss of ch.subsections) delete ss[key];
      return true;
    }
    const ss = ch.subsections.find(s => s.id === id);
    if (!ss) continue;
    // Ce que le chapitre disait pour toutes, chacune le garde ; seule celle-ci change
    if (ch[key]) { for (const s of ch.subsections) if (!s[key]) s[key] = ch[key]; delete ch[key]; }
    put(ss, v);
    return true;
  }
  return false;
}

/** Les personnes du groupe, dans l'ordre où elles ont été ajoutées. gone : avec celles qui sont parties. */
export const placesOf = (m, gone = false) => Object.keys(m || {}).filter(u => gone || !m[u].out).sort((a, b) => (m[a].at < m[b].at ? -1 : m[a].at > m[b].at ? 1 : a < b ? -1 : 1));
export const nameOf = (m, u) => (m && m[u] && m[u].n) || 'Une personne partie';
/** Une place neuve. Au hasard : quelqu'un du dehors peut s'en faire une sans connaître les autres. */
export function newPlace(bytes = crypto.getRandomValues(new Uint8Array(8))) {
  return 'p' + [...bytes].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
}
/** Ajoute des prénoms à la liste, l'un après l'autre ; un prénom déjà là n'est pas ajouté deux fois. Renvoie leurs places. */
export function addPeople(m, list, now = new Date().toISOString(), place = newPlace) {
  const t = Date.parse(now);
  return list.map(x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 30)).filter(Boolean).map((n, i) => {
    const old = placesOf(m).find(u => sameName(m[u].n, n));
    if (old) return old;
    const u = place();
    m[u] = { n, at: new Date(t + i).toISOString() };
    return u;
  });
}
const plain = n => String(n || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
export const sameName = (a, b) => !!plain(a) && plain(a) === plain(b);
/** Les prénoms dans ce qu'on a tapé : « Hugo, Inès et Sami », une ligne chacun… */
export const namesIn = text => String(text || '').split(/[,;\n\r/&+]+|\s+et\s+/i).map(x => x.replace(/^[\s\d.)*•–—-]+/, '').replace(/\s+/g, ' ').trim()).filter(x => /\p{L}/u.test(x)).slice(0, MAX_MEMBERS);

/**
 * À qui vont ces pages : [[place, pages]], dont la somme est juste. À qui s'en charge, quel que soit celui ou celle qui appuie sur
 * « + ». Quand la partie n'a personne, ou que j'en fais partie : à qui fait le geste. Un document relu ne dit pas qui écrivait : les
 * pages se partagent entre les personnes en charge, et à défaut ne sont à personne.
 */
export function credit(pages, who, me, m, read = false) {
  const list = (who || []).filter(u => m && m[u] && !m[u].out);
  if (!list.length) return [[read ? NOBODY : me, pages]];
  if (!read && list.includes(me)) return [[me, pages]];
  const part = Math.trunc(pages * 10 / list.length) / 10;       // au dixième de page : la première reçoit ce qui reste
  return list.map((u, i) => [u, cents(i ? part : pages - part * (list.length - 1))]).filter(x => x[1]);
}

/** Les pages du groupe, jour par jour. */
export function teamDays(state) {
  const out = {};
  const add = (k, v) => { const n = cents((out[k] || 0) + v); if (n) out[k] = n; else delete out[k]; };
  for (const [k, v] of Object.entries(state.activity || {})) add(k, v);
  for (const [k, by] of Object.entries((state.group && state.group.days) || {})) for (const v of Object.values(by)) add(k, v);
  return out;
}
/** Les pages d'une personne, jour par jour. */
const daysOf = (state, u) => (u === state.group.me ? state.activity : Object.fromEntries(Object.entries(state.group.days || {}).filter(([, by]) => by[u]).map(([k, by]) => [k, by[u]])));

const EVERY = [0, 1, 2, 3, 4, 5, 6];
/** Le projet vu par le groupe : les pages de tous, sans les jours ni les pauses de personne. C'est lui que lit le bandeau. */
export const teamState = state => ({ ...state, activity: teamDays(state), rework: {}, cuts: {}, writingDays: EVERY, daysFrom: [], pauses: [], extraDays: [], sessions: [], dailyGoal: null, elsewhere: null });

/** Où en est chaque personne : [{ id, name, me, lead, here, parts, target, written, left, next, late, done }], dans l'ordre d'arrivée. here : elle a pris sa place. */
export function peopleOf(state, today) {
  const g = state.group;
  const list = leaves(state.chapters);
  return placesOf(g.m).map(id => {
    const parts = list.filter(l => l.who.includes(id));
    const on = l => l.who.filter(u => g.m[u] && !g.m[u].out).length || 1;       // à plusieurs : chacun·e compte sa part des pages
    const sum = f => tenth(parts.reduce((s, l) => s + f(l) / on(l), 0));
    const todo = parts.filter(l => !l.done).sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0);
    return { id, name: nameOf(g.m, id), me: id === g.me, lead: id === g.by, here: !!(g.here && g.here[id]), parts, target: sum(l => l.target), written: sum(l => Math.min(l.written, l.target || l.written)), left: sum(l => l.left),
      next: todo[0] || null, late: todo.filter(l => l.due && l.due < today), done: parts.length > 0 && !todo.length };
  });
}

/** Ce qui n'a personne : ni prénom, ni personne encore là. */
export const freeParts = state => leaves(state.chapters).filter(l => !l.done && !l.who.some(u => state.group.m[u] && !state.group.m[u].out));

/**
 * Ce que mes dates demandent aujourd'hui : la plus pressante décide. end : le jour où le groupe veut avoir fini d'écrire ; il vaut pour les
 * parties sans date, et pour celles dont la date est passée (la rattraper en deux jours n'aiderait personne).
 * Renvoie null si rien n'est à mon nom, sinon { left, perDay, next, due, by, late, days }.
 */
export function myShare(state, today, end) {
  const { m, me } = state.group;
  const mine = leaves(state.chapters).filter(l => l.who.includes(me)).map(l => ({ ...l, left: l.left / (l.who.filter(u => m[u] && !m[u].out).length || 1) }));
  if (!mine.length) return null;
  const last = [end, state.deadline && addDays(state.deadline, -1)].find(k => k && k >= today) || addDays(today, 2);
  const todo = mine.filter(l => l.left > 0).map(l => ({ ...l, by: l.due && l.due >= today ? l.due : last })).sort((a, b) => (a.by < b.by ? -1 : a.by > b.by ? 1 : (a.due || '9') < (b.due || '9') ? -1 : 1));
  const first = todo[0] || null;
  const out = { left: tenth(todo.reduce((s, l) => s + l.left, 0)), perDay: 0, next: first, due: first ? first.due : '', by: first ? first.by : '', late: !!(first && first.due && first.due < today), days: 0 };
  let sum = Math.max(0, Number(state.activity[today]) || 0);       // les pages d'aujourd'hui font partie de ce que la journée demandait
  for (const l of todo) {
    sum += l.left;
    const days = Math.max(1, countWritingDays(today, l.by, state.writingDays, state.pauses, plusDays(state)));
    if (l === first) out.days = days;
    out.perDay = Math.max(out.perDay, sum / days);
  }
  out.perDay = todo.length ? Math.max(0.5, tenth(out.perDay)) : 0;
  return out;
}

/**
 * La prévision du groupe : celle de ses pages à tous, sauf la date de fin. Un groupe a fini quand la dernière personne a fini, pas quand
 * la moyenne le dit : les pages de Léa n'avancent pas la partie de Hugo. last : la place qui finit la dernière, quand on le sait.
 */
export function teamForecast(state, totals, today) {
  const team = teamState(state);
  const fc = forecast(team, totals, today);
  if (!fc.projectedEnd) return { ...fc, last: '' };
  let end = '';
  let last = '';
  for (const x of peopleOf(state, today)) {
    if (!x.left) continue;
    const own = forecast({ ...team, activity: daysOf(state, x.id), startDate: null }, { total: x.target, written: x.written }, today).projectedEnd;
    if (own && own > end) { end = own; last = x.id; }
  }
  if (!end || end <= fc.projectedEnd) return { ...fc, last: '' };
  const later = diffDays(fc.projectedEnd, end);
  const out = { ...fc, projectedEnd: end, last, gainPerPage: null, gainToday: 0 };
  if (fc.margin === null) return out;
  out.margin = fc.margin - later;
  out.slack = fc.slack - later;
  const near = Math.max(Math.floor(fc.proof / 5), Math.round(diffDays(today, end) * 0.03));
  if (fc.status === 'ontrack' || fc.status === 'behind') out.status = out.margin >= -near ? 'ontrack' : 'behind';
  out.late = out.status === 'behind' && out.slack < 0;
  return out;
}

/* ------------------------------------------------------------
   SE RÉPARTIR — des parts égales, et des dates à rebours du rendu
------------------------------------------------------------ */
const isLast = l => writeOrder(l.ch.title) > 0 || writeOrder(l.title) > 0;      // l'introduction et la conclusion s'écrivent une fois le reste écrit
/**
 * Un prénom pour chaque partie qui n'en a pas : { id: [place] }. Chacun·e reçoit des parties qui se suivent, aussi égales que possible en
 * pages, en comptant ce qui est déjà à son nom. Une partie bien plus lourde que les autres se fait à deux. L'introduction et la
 * conclusion vont à la même personne, avec les annexes à qui en a le moins. Seul·e dans le groupe : rien à proposer.
 */
export function split(state) {
  const { m } = state.group;
  const all = placesOf(m);
  const out = {};
  if (all.length < 2) return out;
  const load = Object.fromEntries(all.map(u => [u, 0]));
  const open = leaves(state.chapters).filter(l => !l.done);
  const size = l => Math.max(0.5, l.left || l.target || 1);
  const here = l => l.who.filter(u => m[u] && !m[u].out);
  for (const l of open) { const on = here(l); for (const u of on) load[u] += size(l) / on.length; }
  const free = open.filter(l => !here(l).length);
  const put = (l, list) => { out[l.id] = list; for (const u of list) load[u] += size(l) / list.length; };
  const least = (n = 1) => [...all].sort((a, b) => load[a] - load[b] || all.indexOf(a) - all.indexOf(b)).slice(0, n);
  const share = open.reduce((s, l) => s + size(l), 0) / all.length;
  const ends = free.filter(l => isLast(l) || isSidePart(l.title));
  const heavy = free.filter(l => !ends.includes(l) && size(l) > share * 1.6);
  for (const l of [...heavy].sort((a, b) => size(b) - size(a))) put(l, least(Math.min(all.length, Math.max(2, Math.round(size(l) / share)))));
  // Des blocs qui se suivent : la somme des carrés est la plus petite quand les parts sont les plus égales
  const body = free.filter(l => !ends.includes(l) && !heavy.includes(l));
  const n = body.length;
  const upTo = [0];
  for (const l of body) upTo.push(upTo[upTo.length - 1] + size(l));
  let best = [{ cost: 0, cuts: [] }];
  for (let i = 1; i <= n; i++) best[i] = null;
  for (const u of all) {
    const next = [];
    for (let i = 0; i <= n; i++) {
      next[i] = null;
      for (let k = 0; k <= i; k++) {
        if (!best[k]) continue;
        const cost = best[k].cost + (load[u] + upTo[i] - upTo[k]) ** 2;
        if (!next[i] || cost < next[i].cost - 1e-9) next[i] = { cost, cuts: [...best[k].cuts, i] };
      }
    }
    best = next;
  }
  let from = 0;
  best[n].cuts.forEach((to, x) => { for (const l of body.slice(from, to)) put(l, [all[x]]); from = to; });
  const both = ends.filter(isLast);
  if (both.length) { const [u] = least(); for (const l of both) put(l, [u]); }
  for (const l of ends.filter(x => !isLast(x)).sort((a, b) => size(b) - size(a))) put(l, least());
  // Moins de parties que de personnes : les plus longues se partagent, personne ne reste sans rien
  for (const u of all.filter(x => !load[x])) {
    const at = open.map(l => ({ l, who: out[l.id] || here(l) })).filter(x => x.who.length).sort((a, b) => size(b.l) / b.who.length - size(a.l) / a.who.length)[0];
    if (!at) break;
    out[at.l.id] = [...at.who, u];
    load[u] = size(at.l) / out[at.l.id].length;
  }
  return out;
}

/**
 * Les étapes d'un travail à plusieurs, à rebours de la date de rendu : { jets, relecture, commun }. Les premiers jets, chacun·e relit une
 * autre partie, le document est réuni ; il reste deux jours au moins dès que l'on en a dix. null s'il n'y a plus la place d'en faire.
 */
export function landmarks(state, today) {
  if (!state.deadline || diffDays(today, state.deadline) < 3) return null;
  const proof = proofDays(state, today);
  if (proof < 1) return null;
  const at = n => addDays(state.deadline, -n);
  const spare = proof < 2 ? 1 : Math.max(proof >= 5 ? 2 : 1, Math.round(proof / 4));
  const join = Math.max(1, Math.round(proof / 4));
  return { jets: at(proof), relecture: spare + join < proof ? at(spare + join) : '', commun: spare < proof ? at(spare) : '' };
}

/**
 * Une date pour chaque partie qui n'en a pas, l'une après l'autre pour chaque personne : { id: jour }. L'introduction et la conclusion
 * viennent après les parties de tout le monde, le jour où tout doit être écrit. Une date déjà choisie ne change jamais.
 */
export function spreadDates(state, today) {
  const at = landmarks(state, today);
  const out = {};
  if (!at || at.jets <= today) return out;
  const { m } = state.group;
  const open = leaves(state.chapters).filter(l => !l.done);
  const ends = open.filter(isLast);
  const span = diffDays(today, at.jets);
  const body = ends.length && ends.length < open.length && span > 2 ? addDays(at.jets, -Math.max(1, Math.round(span * 0.18))) : at.jets;
  const days = diffDays(today, body) + 1;
  const plan = list => schedule(list.map(l => ({ id: l.id, title: '', remaining: Math.max(0.5, l.left) })),
    { writingDays: EVERY, pauses: [], introLast: false }, today, { writingEnd: body, daysLeft: days, writingDaysLeft: days });
  for (const u of placesOf(m)) {
    const when = plan(open.filter(l => l.who.includes(u) && !ends.includes(l)));
    for (const [id, k] of Object.entries(when)) if (!out[id] || out[id] < k) out[id] = k;
  }
  for (const l of open) {
    if (!out[l.id]) out[l.id] = ends.includes(l) ? at.jets : body;
    if (l.due) delete out[l.id];
  }
  return out;
}

/* ------------------------------------------------------------
   PARTIR, LIBÉRER UNE PLACE — ce qui change dans le document, à lire sur la base au moment de le faire
------------------------------------------------------------ */
/**
 * Une place se libère. Ce qui n'est pas fini n'a plus son nom ; ce qu'elle a fini le garde. keep : la personne revient (un autre compte,
 * un prénom choisi par erreur) : son prénom et ses parties l'attendent. forget : son prénom s'efface partout (compte supprimé).
 */
export function freeing(raw, place, day, { keep = false, forget = false } = {}) {
  const x = cleanShared(raw);
  const ops = [{ path: ['k', place], op: 'del' }];
  if (keep) return ops;
  if (forget) ops.push({ path: ['m', place], op: 'del' });
  else if (x.m[place]) ops.push({ path: ['m', place, 'out'], op: 'set', v: day });
  const done = new Set(leaves(chaptersOf(x.p)).filter(l => l.done).flatMap(l => [l.id, l.ch.id]));
  for (const id of Object.keys(x.p)) if (x.p[id].who && x.p[id].who[place] && !(done.has(id) && !forget)) ops.push({ path: ['p', id, 'who', place], op: 'del' });
  for (const id of Object.keys(x.t)) if (x.t[id].who && x.t[id].who[place] && (!x.t[id].ok || forget)) ops.push({ path: ['t', id, 'who', place], op: 'del' });
  const lead = placesOf(x.m).find(u => u !== place && raw.k && raw.k[u]);
  if (raw.by === place && lead) ops.push({ path: ['by'], op: 'set', v: lead });       // la première arrivée prend le relais
  return ops;
}

/* ------------------------------------------------------------
   CE QUI SE VOIT DU DEHORS — l'invitation, la fiche d'un cours
------------------------------------------------------------ */
const MAX_ROWS = 120;
/** Les lignes du plan, telles qu'on les montre à qui n'est pas dans le groupe : [{ i, t, u, n, w, d, k }] (u : une sous-partie ; k : terminée). */
const rowsOf = (chapters, more) => chapters.flatMap(ch => [ch, ...ch.subsections].map(x => {
  const l = x === ch && ch.subsections.length ? null : leaves([ch]).find(y => y.id === x.id);
  return { i: x.id, t: x.title.slice(0, 200), ...(x === ch ? {} : { u: 1 }), ...(l ? { n: l.target, w: l.who.slice(0, MAX_MEMBERS), d: l.due, ...(l.done ? { k: 1 } : {}), ...(more ? more(l) : {}) } : {}) };
})).slice(0, MAX_ROWS);

/** L'invitation : ce que voit qui a reçu le lien, avant d'avoir un compte. team : teamFrom ; me : qui invite. */
export function inviteOf(shared, team, me) {
  return {
    v: VERSION, g: team.id, n: nameOf(shared.m, me).slice(0, 30), t: shared.documentTitle, w: shared.workType, d: shared.deadline || '', ...(team.course ? { c: team.course } : {}),
    m: Object.fromEntries(placesOf(shared.m).map((u, i) => [u, { n: shared.m[u].n, o: i, ...(team.here[u] ? { here: true } : {}) }])),
    p: rowsOf(chaptersOf(shared.p)),
    x: tasksOf(shared.t).map(t => ({ n: t.n, w: t.who, d: t.d, ...(t.ok ? { k: 1 } : {}) })),
  };
}
const cleanRow = x => (isObj(x) && typeof x.t === 'string' ? { id: str(x.i, 40), title: x.t.slice(0, 200), sub: x.u === 1, pages: Math.max(0, Math.min(9999, Math.round(Number(x.n)) || 0)), written: Math.max(0, tenth(x.f)),
  who: (Array.isArray(x.w) ? x.w : []).filter(u => typeof u === 'string').map(u => u.slice(0, 30)).slice(0, MAX_MEMBERS), due: isDayKey(x.d) ? x.d : '', done: x.k === 1, review: STATES.includes(x.r) ? x.r : '' } : null);
const rows = l => (Array.isArray(l) ? l : []).slice(0, MAX_ROWS).map(cleanRow).filter(Boolean);
/** L'invitation reçue, remise d'aplomb ; null si ce n'en est pas une. */
export function readInvite(raw) {
  if (!isObj(raw) || typeof raw.g !== 'string' || !/^[A-Za-z0-9]{6,40}$/.test(raw.g)) return null;
  const m = cleanTable(raw.m, x => (isObj(x) ? { n: str(x.n, 30).trim(), here: x.here === true, o: Number(x.o) || 0 } : null), 40, okPlace);
  return { id: raw.g, by: str(raw.n, 30).trim(), title: str(raw.t, 200).trim(), type: str(raw.w, 12), deadline: isDayKey(raw.d) ? raw.d : '', course: str(raw.c, 12),
    people: Object.keys(m).map(id => ({ id, name: m[id].n, here: m[id].here, o: m[id].o })).sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1)),
    rows: rows(raw.p), tasks: (Array.isArray(raw.x) ? raw.x : []).slice(0, 40).map(x => cleanRow(isObj(x) ? { ...x, t: x.n, n: 0 } : null)).filter(Boolean) };
}
/** La part d'une personne, d'après l'invitation : { rows, tasks, pages }. */
export function shareIn(inv, place) {
  const mine = l => l.filter(x => x.who.includes(place) && !x.done);
  const list = mine(inv.rows);
  return { rows: list, tasks: mine(inv.tasks), pages: tenth(list.reduce((s, x) => s + x.pages / x.who.length, 0)) };
}

/** Ce qui ne se compte pas en pages, dans l'ordre : [{ id, n, who, d, ok }]. */
export const tasksOf = t => Object.keys(t || {}).sort((a, b) => t[a].o - t[b].o || (a < b ? -1 : 1)).map(id => ({ id, n: t[id].n, who: Object.keys(t[id].who || {}), d: t[id].d || '', ok: t[id].ok || '' }));

/** Le dernier jour où quelqu'un a noté des pages. */
export const lastDay = state => Object.entries(teamDays(state)).reduce((a, [k, v]) => (v > 0 && k > a ? k : a), '');

/**
 * La fiche d'un groupe pour l'enseignant·e : le travail, les prénoms, qui fait quoi et pour quand, où en est chaque partie, le dernier
 * jour où cela a avancé. Ni le document, ni les pages de chaque personne, ni leurs jours. help : le groupe demande un point.
 */
export function cardOf(state, help = '') {
  const { m } = state.group;
  const name = u => nameOf(m, u);
  return {
    t: state.documentTitle.slice(0, 200), w: state.workType, d: state.deadline || '', m: placesOf(m).map(name), a: lastDay(state), ...(isDayKey(help) ? { h: help } : {}),
    p: rowsOf(state.chapters, l => ({ f: l.written, w: l.who.map(name), ...(l.review ? { r: l.review } : {}) })),
    x: tasksOf(state.group.t).map(t => ({ n: t.n, w: t.who.map(name), d: t.d, ...(t.ok ? { k: 1 } : {}) })),
    l: Object.values(state.group.steps || {}).map(s => ({ n: s.n, d: s.d })),
  };
}
export function readCard(raw) {
  const s = isObj(raw) && isObj(raw.s) ? raw.s : {};
  return { title: str(s.t, 200).trim(), type: str(s.w, 12), deadline: isDayKey(s.d) ? s.d : '', people: (Array.isArray(s.m) ? s.m : []).slice(0, 40).map(n => str(n, 30)).filter(Boolean), last: isDayKey(s.a) ? s.a : '', help: isDayKey(s.h) ? s.h : '',
    rows: rows(s.p), tasks: (Array.isArray(s.x) ? s.x : []).slice(0, 40).map(x => cleanRow(isObj(x) ? { ...x, t: x.n, n: 0 } : null)).filter(Boolean),
    steps: (Array.isArray(s.l) ? s.l : []).slice(0, 12).map(cleanStep).filter(Boolean).sort((a, b) => (a.d < b.d ? -1 : 1)) };
}
/**
 * Faut-il regarder ce groupe ? Trois raisons, et pas d'autre : il demande un point ; une date est passée depuis deux jours et il manque
 * quelque chose ; rien n'a bougé depuis deux semaines. Renvoie { why: 'help' | 'due' | 'still' | '', rows, days }.
 */
export function needsEye(card, today) {
  if (card.help && diffDays(card.help, today) <= 21) return { why: 'help', rows: [], days: diffDays(card.help, today) };
  const late = card.rows.filter(r => !r.done && r.due && addDays(r.due, 2) <= today);
  const over = card.deadline && card.deadline < today;
  if (late.length && !over) return { why: 'due', rows: late, days: diffDays(late.reduce((a, r) => (r.due < a ? r.due : a), late[0].due), today) };
  const left = card.rows.some(r => r.pages && !r.done);
  if (card.last && left && !over && diffDays(card.last, today) >= 14) return { why: 'still', rows: [], days: diffDays(card.last, today) };
  return { why: '', rows: [], days: 0 };
}

/* ------------------------------------------------------------
   QUOI DE NEUF, QUI A FAIT QUOI
------------------------------------------------------------ */
/**
 * Ce que les autres ont changé depuis ma dernière visite, le plus important d'abord. was et now : cleanShared ; here : les places prises, avant et
 * maintenant. [{ k: 'deadline' | 'mine' | 'done' | 'in' | 'out' | 'pages' | 'plan', … }]
 */
export function newsOf(was, now, me, today, seats = [{}, {}]) {
  const out = [];
  if (!was) return out;
  if (was.deadline !== now.deadline) out.push({ k: 'deadline', d: now.deadline });
  const [a, b] = [was, now].map(x => new Map(leaves(chaptersOf(x.p)).map(l => [l.id, l])));
  const mine = [...b.values()].filter(l => l.who.includes(me) && !l.done && !(a.get(l.id) && a.get(l.id).who.includes(me)));
  if (mine.length) out.push({ k: 'mine', ids: mine.map(l => l.id), titles: mine.map(l => l.title) });
  const moved = [...b.values()].filter(l => l.who.includes(me) && !l.done && a.get(l.id) && a.get(l.id).who.includes(me) && l.due && l.due !== a.get(l.id).due);
  if (moved.length) out.push({ k: 'due', id: moved[0].id, title: moved[0].title, d: moved[0].due });
  for (const l of b.values()) if (l.done && a.get(l.id) && !a.get(l.id).done && !l.who.includes(me)) out.push({ k: 'done', id: l.id, title: l.title, who: l.who });
  const came = placesOf(now.m).filter(u => u !== me && seats[1][u] && !seats[0][u]);
  if (came.length) out.push({ k: 'in', who: came });
  const left = Object.keys(now.m).filter(u => now.m[u].out && !(was.m[u] && was.m[u].out));
  if (left.length) out.push({ k: 'out', who: left });
  const pages = {};
  for (const [k, by] of Object.entries(now.days)) for (const [u, v] of Object.entries(by)) if (u !== me && u !== NOBODY && k <= today) { const n = v - (((was.days[k] || {})[u]) || 0); if (n) pages[u] = cents((pages[u] || 0) + n); }
  const who = Object.keys(pages).filter(u => pages[u] > 0).sort((x, y) => pages[y] - pages[x]);
  if (who.length) out.push({ k: 'pages', who, n: tenth(who.reduce((s, u) => s + pages[u], 0)), by: pages });
  const added = [...b.keys()].filter(id => !a.has(id)).length;
  const gone = [...a.keys()].filter(id => !b.has(id)).length;
  if (a.size && (added || gone)) out.push({ k: 'plan', added, gone });
  return out;
}

/** Qui a fait quoi, à la fin : [{ id, name, parts: [{ title, with: [prénoms] }], tasks }]. En mots, sans compter les pages de personne. */
export function creditsOf(state) {
  const { m, t } = state.group;
  const list = leaves(state.chapters).filter(l => l.written > 0 || l.done);
  const jobs = tasksOf(t).filter(x => x.ok);
  return placesOf(m, true).map(id => ({
    id, name: nameOf(m, id),
    parts: list.filter(l => l.who.includes(id)).map(l => ({ id: l.id, title: l.title, with: l.who.filter(u => u !== id).map(u => nameOf(m, u)) })),
    tasks: jobs.filter(x => x.who.includes(id)).map(x => x.n),
  })).filter(x => !m[x.id].out || x.parts.length || x.tasks.length);
}

/* ------------------------------------------------------------
   UN CODE POUR REJOINDRE — huit signes sans ambiguïté (ni 0 ni O, ni 1 ni I ni L)
------------------------------------------------------------ */
const SIGNS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export function newCode(bytes = crypto.getRandomValues(new Uint8Array(32))) {
  let out = '';
  for (const b of bytes) if (b < 248 && out.length < 8) out += SIGNS[b % 31];        // 248 = 8 × 31 : aucun signe n'est plus fréquent qu'un autre
  return out.length === 8 ? out : newCode();
}
/** Le code dans ce qu'on a tapé ou collé : le lien entier, « k7mp 4xqt »… '' s'il n'y en a pas. */
export function cleanCode(text) {
  const t = String(text || '');
  const link = /[?&](?:groupe|cours)=([A-Za-z0-9]+)/.exec(t);
  const c = (link ? link[1] : t).toUpperCase().replace(/[\s.\u2010-\u2015-]+/g, '');
  return c.length === 8 && [...c].every(x => SIGNS.includes(x)) ? c : '';
}
export const sayCode = c => `${c.slice(0, 4)} ${c.slice(4)}`;
