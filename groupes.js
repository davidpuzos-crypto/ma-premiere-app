/* ============================================================
   GROUPES — un écrit à plusieurs : tout ce qui se calcule

   Un écrit de groupe est un projet comme un autre (projets.js), avec le même tableau de bord et le même plan. Ce qui est
   commun vient d'un document partagé, groups/{id} ; ce qui tient à la personne (son journal, ses textes, ses jours
   d'écriture) reste dans son compte. Le document partagé :
       { v                                                  la forme de ces données : une application plus ancienne n'y écrit pas
         documentTitle, workType, deadline, marginDays…     le travail à rendre, et le jour où tout doit être écrit
         m: { place: { n: prénom, at } }                    les personnes : une place est un prénom, elle existe avant tout compte
         k: { place: empreinte }, code, course              les places reliées à un compte, l'invitation, le cours (commun.js, règles)
         p: { partie: { up, o, title, targetPages, writtenPages, who: { place: true }, due, review…, gone, into } }
         days: { 'AAAA-MM-JJ': { partie: pages } }          ce que chaque partie a gagné, quel jour ; « _ » : on ne sait pas laquelle
         t: { id: { n, who, d, ok, o } }                    ce qui ne se compte pas en pages : la bibliographie, le dépôt…
         meet                                               l'heure que le groupe se donne pour écrire ensemble
         docFiles, docIgnore, w,                            le document suivi pour tous, les textes écrits ici, leur mise en page
         x: { envoi: 1 } }                                  2 : un envoi refait par le réseau, compté deux fois (partage.js l'en retire)
   Aucun compte n'y est nommé : un prénom ne mène pas au pseudonyme de la promo. Personne n'y commande : tout membre change le plan,
   ajoute un prénom ou libère une place. Et personne n'y est compté : dans un document commun, on ne sait pas qui a écrit une
   page ; on sait quelle partie elle fait avancer, et c'est cela qui s'écrit.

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
import { isDayKey, addDays, diffDays, mondayOf, proofDays, aimPassed, writeOrder, isSidePart, forecast, endHolds, writtenWeek, sayDate, frDate, spanWords, distribute } from './core.js';
import { blankPlan } from './projets.js';
export { noteOn } from './core.js';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const round = (v, n) => Math.round((Number(v) || 0) * n) / n;
const tenth = v => round(v, 10);
const cents = v => round(v, 100);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const okId = id => /^[A-Za-z0-9_-]{1,40}$/.test(id);
const okKey = k => /^[A-Za-z0-9_-]{1,100}$/.test(k);      // un document suivi : l'identifiant d'un Google Doc a quarante-quatre signes
const okPlace = u => typeof u === 'string' && /^[a-z][a-z0-9]{1,23}$/.test(u);

/** La forme des données : un groupe plus récent que l'application se lit, mais ne s'écrit pas. */
export const VERSION = 1;
export const MAX_MEMBERS = 12;
const NOWHERE = '_';                           // des pages dont on ne sait pas quelle partie elles font avancer
const STATES = ['sent', 'ok'];                 // où en est une partie : écrite, à relire ; relue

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
    link: pageLink(r.link),                          // le document commun, quand le Journal ne sait pas le lire : il s'ouvre d'un geste
  };
}

/** L'adresse d'une page que chaque personne du groupe pourra ouvrir (https), trouvée dans ce qui a été collé ; '' s'il n'y en a pas. */
export function pageLink(raw) {
  const m = /https:\/\/[^\s<>"']+/i.exec(typeof raw === 'string' ? raw : '');
  if (!m) return '';
  try {
    const u = new URL(m[0].replace(/[),.;]+$/, ''));
    return u.hostname.includes('.') && !u.username && !u.password && u.href.length <= 600 ? u.href : '';
  } catch { return ''; }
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
  const short = {};
  for (const [up, list] of kidsOf(p)) {
    if (!up) continue;
    let rest = pages[up];
    pages[up] = 0;
    for (const id of list) {
      pages[id] = tenth(pages[id] + rest);
      rest = Math.min(0, pages[id]);
      if (!rest) break;
      pages[id] = 0;
    }
    if (rest < 0) short[up] = -rest;
  }
  for (const id of Object.keys(p)) {
    p[id].writtenPages = Math.max(0, tenth(pages[id]));
    if (tenth(pages[id]) < 0) short[id] = -tenth(pages[id]);
  }
  return { p, short };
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

/** Une tâche tient en 80 signes (le champ du tableau de bord aussi, index.html), et un groupe en garde quarante. */
export const JOB_SIGNS = 80, MAX_JOBS = 40;
function cleanTask(x) {
  if (!isObj(x) || !str(x.n, JOB_SIGNS).trim()) return null;
  const who = cleanSet(x.who, okPlace, MAX_MEMBERS);
  return { n: str(x.n, JOB_SIGNS).trim(), o: Number.isFinite(x.o) ? x.o : 1e6, ...(some(who) ? { who } : {}), ...(isDayKey(x.d) ? { d: x.d } : {}), ...(isDayKey(x.ok) ? { ok: x.ok } : {}) };
}

/** Une personne : son prénom, et quand elle a été ajoutée. */
const cleanPerson = x => (isObj(x) && str(x.n, 30).trim() ? { n: str(x.n, 30).trim(), at: str(x.at, 30) } : null);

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
    const list = Object.entries(by).filter(([id, v]) => okId(id) && cents(v)).map(([id, v]) => [id, cents(v)]);
    if (list.length) out[k] = Object.fromEntries(list);
  }
  return out;
}

/** Les textes écrits ici sont au groupe : quels chapitres se comptent d'après leur texte (own), les pages écrites ailleurs (off), et leur mise en page. */
const WRITER = ['layout', 'cite', 'cover', 'on', 'asked', 'own', 'off', 'moves'];
/**
 * Les passages qui n'ont pas encore rejoint leur place (writer.moves, voir plan.js) sont une liste à l'écran. Dans le groupe, chacun a sa case
 * et son rang (o) : deux passages déplacés au même moment par deux personnes y sont tous les deux. had : les cases d'avant, qui gardent leur rang.
 */
const moveKey = m => (m.as ? `${m.id}-as` : m.id);
function movesOut(list, had = {}) {
  let [last, before] = [-1, ''];
  return Object.fromEntries((Array.isArray(list) ? list : []).filter(m => isObj(m) && typeof m.id === 'string').slice(0, 400).map(m => {
    const k = moveKey(m);
    const o = had[k] ? had[k].o : -1;
    last = o > last || (o === last && k > before) ? o : last + 1;        // le même rang pour deux, posés au même moment : leur nom les départage (movesIn)
    before = k;
    return [k, { ...m, o: last }];
  }));
}
const movesIn = table => Object.entries(table).sort(([a, x], [b, y]) => x.o - y.o || (a < b ? -1 : 1)).map(([, { o, ...m }]) => m);      // eslint-disable-line no-unused-vars
const cleanWriter = raw => {
  const w = isObj(raw) ? raw : {};
  return {
    layout: isObj(w.layout) ? w.layout : {}, cite: isObj(w.cite) ? w.cite : {}, cover: isObj(w.cover) ? w.cover : { on: null, line: '' },
    on: typeof w.on === 'boolean' ? w.on : null, asked: w.asked === true,
    own: cleanTable(w.own, x => (typeof x === 'boolean' ? x : null), 400, okId),
    off: cleanTable(w.off, x => (tenth(x) > 0 ? tenth(x) : null), 400, okId),
    moves: cleanTable(w.moves, x => (isObj(x) && typeof x.id === 'string' ? { ...x, o: Number(x.o) || 0 } : null), 400, okId),
  };
};

/** Ce que partagent les membres, tel qu'il se compare et se montre. */
export function cleanShared(raw) {
  const r = isObj(raw) ? raw : {};
  const m = cleanTable(r.m, cleanPerson, 40, okPlace);
  const { p, short } = cleanParts(r.p);
  const t = cleanTable(r.t, cleanTask, MAX_JOBS, okId);
  // Un prénom retiré n'est plus à côté de rien
  for (const x of [...Object.values(p), ...Object.values(t)]) {
    if (!x.who) continue;
    x.who = cleanSet(x.who, u => !!m[u], MAX_MEMBERS);
    if (!some(x.who)) delete x.who;
  }
  return {
    ...cleanHead(r), m, p, days: evened(cleanDays(r.days), short), t, meet: cleanMeet(r.meet),
    docFiles: cleanTable(r.docFiles, x => (isObj(x) ? x : null), 40, okKey),
    docIgnore: cleanSet(r.docIgnore, k => k.length > 0 && k.length <= 300, 200),
    w: cleanWriter(r.w),
  };
}

/**
 * Deux personnes ont retiré la même page au même instant : la partie serait à moins un. Elle se lit zéro, et la page de trop est rendue au
 * jour où on l'a retirée : la somme des jours reste le total. short : ce qui manque à chaque partie.
 */
function evened(days, short) {
  const last = Object.keys(days).sort().reverse();
  for (const [id, n] of Object.entries(short)) {
    const at = last.find(k => days[k][id] < 0);
    const [k, key] = at ? [at, id] : [last[0], NOWHERE];
    if (k) days[k][key] = cents((days[k][key] || 0) + n);
  }
  return cleanDays(days);
}

/** Ce qui ne change qu'en entrant ou en partant : { id, v, here: { place: true }, code, course }. here : les places reliées à un compte. */
export function teamFrom(raw, id) {
  const r = isObj(raw) ? raw : {};
  return { id, v: Number.isInteger(r.v) ? r.v : VERSION, here: cleanSet(Object.keys(isObj(r.k) ? r.k : {}), okPlace, MAX_MEMBERS), code: str(r.code, 12), course: str(r.course, 12) };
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

/** Ce groupe a-t-il un plan ? raw : le document reçu, ou ce que l'écran a de commun. */
export const hasPlan = raw => !blankPlan(chaptersOf(cleanParts(isObj(raw) ? raw.p : null).p));

/** Les parties retirées du plan, de la plus récente à la plus ancienne : [{ id, title, pages, by, d }]. Fusionnées, elles n'y sont pas. */
export const goneOf = shared => Object.keys(shared.p).filter(id => shared.p[id].gone && seat(shared.p, id) === id)
  .map(id => ({ id, title: shared.p[id].title, pages: shared.p[id].writtenPages, by: shared.p[id].gone.by, d: shared.p[id].gone.d }))
  .sort((a, b) => (a.d < b.d ? 1 : a.d > b.d ? -1 : a.id < b.id ? -1 : 1));

/**
 * Ce que quelqu'un d'autre vient de retirer du plan, et qui me concerne : une partie à mon nom, ou une où l'on a noté des pages d'ici (noted :
 * partie → pages). Un chapitre part avec ses sous-parties : cela ne fait qu'une question. was, now : cleanShared, avant et après.
 * [{ id, ids, title, by, pages, noted }], ids : tout ce qui serait à remettre ; pages : celles qui y étaient ; noted : celles d'ici, avec celles
 * des parties qu'on y avait réunies.
 */
export function cutsOf(was, now, me, noted = {}) {
  const left = Object.keys(was.p).filter(id => !was.p[id].gone && now.p[id] && now.p[id].gone && now.p[id].gone.by !== me && seat(now.p, id) === id);
  if (!left.length) return [];
  const mine = leaves(chaptersOf(was.p)).filter(l => l.who.includes(me)).map(l => l.id);
  return left.filter(id => !left.includes(was.p[id].up)).map(id => {
    const ids = [id, ...left.filter(x => was.p[x].up === id)];
    const sum = (list, f) => Math.max(0, tenth(list.reduce((s, x) => s + f(x), 0)));
    const here = Object.keys(noted).filter(x => was.p[x] && ids.includes(seat(was.p, x)));
    return { id, ids, title: now.p[id].title, by: now.p[id].gone.by, pages: sum(ids, x => now.p[x].writtenPages || 0), noted: sum(here, x => noted[x]) };
  }).filter(x => x.noted || x.ids.some(id => mine.includes(id)));
}
/** Le plan (chapters) avec ces parties de nouveau à leur place, leurs pages, leurs prénoms et leur date. shared : ce que l'écran a de commun. */
export function putBack(chapters, shared, ids) {
  const p = partsOf(chapters, shared.p);
  for (const id of ids) if (p[id]) p[id] = { ...p[id], gone: null };
  return chaptersOf(cleanParts(p).p, Object.fromEntries(chapters.map(c => [c.id, c.expanded])));
}

/**
 * Ce que l'écran a de commun avec les autres. me : ma place ; day : aujourd'hui, pour dire quand une partie a été retirée. was : ce que
 * cette fonction a rendu la fois d'avant (ou ce qui a été montré depuis). À demander juste avant de retirer une partie : les pages qu'on
 * vient d'y noter, et qui ne sont pas encore parties, y restent.
 */
export function toShared(state, me, was = null, day = '') {
  const g = state.group || {};
  const w = state.writer || {};
  return cleanShared({
    ...state, days: daysOf(state), m: g.m, t: g.t, meet: g.meet, p: partsOf(state.chapters, was ? was.p : {}, me, day),
    w: { ...Object.fromEntries(WRITER.map(k => [k, w[k]])), moves: movesOut(w.moves, was ? was.w.moves : {}) },
  });
}
/** Les pages de chaque jour, partie par partie. C'est le calendrier (activity) qui a raison : ce qu'il compte sans qu'on sache où est « _ ». */
function daysOf(state) {
  const at = (state.group && state.group.days) || {};
  const act = state.activity || {};
  const out = {};
  for (const k of new Set([...Object.keys(at), ...Object.keys(act)])) {
    const by = { ...(at[k] || {}) };
    const rest = cents((act[k] || 0) - Object.values(by).reduce((s, v) => s + v, 0));
    if (rest) by[NOWHERE] = cents((by[NOWHERE] || 0) + rest);
    out[k] = by;
  }
  return out;
}
/** Les champs de l'écran, d'après ce qui est commun. Le calendrier est celui du groupe. */
export function fromShared(shared, state, me) {
  const { p, days, m, t, meet, w, docIgnore, ...head } = shared;
  const activity = {};
  for (const [k, by] of Object.entries(days)) { const n = cents(Object.values(by).reduce((s, v) => s + v, 0)); if (n) activity[k] = n; }
  return {
    ...head, activity, docIgnore: Object.keys(docIgnore),
    chapters: chaptersOf(p, Object.fromEntries((state.chapters || []).map(c => [c.id, c.expanded]))),
    writer: { ...(state.writer || {}), ...w, moves: movesIn(w.moves) },
    group: { ...(state.group || {}), me, m, days, t, meet },
  };
}

/* ------------------------------------------------------------
   ENVOYER ET RECEVOIR — champ par champ
------------------------------------------------------------ */
const SET = 'set';       // le dernier envoyé l'emporte
const SUM = 'sum';       // cela s'ajoute
const all = (names, how) => Object.fromEntries(names.map(k => [k, how]));
const FORM = { of: {
  ...all(['documentTitle', 'workType', 'deadline', 'deadlineMonth', 'marginDays', 'marginSet', 'dueFrom', 'startDate', 'trackedSince', 'introLast', 'help', 'link', 'meet'], SET),
  m: { each: { whole: true, of: all(['n', 'at'], SET) } },
  p: { each: { whole: true, of: {                         // whole : une partie se crée d'un bloc
    ...all(['up', 'o', 'title', 'targetPages', 'due', 'review', 'reviewDate', 'reviewBy', 'moved', 'auto', 'autoT', 'was', 'docKey', 'docFile', 'docWords', 'docPages', 'gone', 'into'], SET),
    who: { each: SET }, ex: { each: SET }, writtenPages: SUM,
  } } },
  days: { each: { each: SUM } },
  t: { each: { whole: true, of: { ...all(['n', 'o', 'd', 'ok'], SET), who: { each: SET } } } },
  docFiles: { each: SET },
  docIgnore: { each: SET },
  w: { of: { ...all(['layout', 'cite', 'cover', 'on', 'asked'], SET), own: { each: SET }, off: { each: SUM }, moves: { each: SET } } },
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

/** Une seule écriture par champ : ce qui s'ajoute à un changement déjà prévu s'y fond, et ce qui change en entier remplace ce qu'on y changeait en détail. */
export function fold(ops, more) {
  for (const x of more) {
    const over = ops.find(o => o.op !== 'inc' && o.path.length <= x.path.length && o.path.every((k, i) => k === x.path[i]));
    const twin = ops.find(o => o.op === 'inc' && x.op === 'inc' && same(o.path, x.path));
    if (twin) twin.v = cents(twin.v + x.v);
    else if (!over) {
      for (const o of ops.filter(o => o.path.length > x.path.length && x.path.every((k, i) => k === o.path[i]))) ops.splice(ops.indexOf(o), 1);
      ops.push(x);
    }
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
  const seen = cleanShared(raw);
  const p = isObj(raw && raw.p) ? raw.p : {};
  if (!diff(FORM, seen, mine, [], []).length) return [];
  // Deux chapitres rangés l'un sous l'autre au même moment : ce que l'écran en a fait s'écrit, sans quoi rien ne se rangerait plus dessous
  const mend = Object.keys(seen.p).filter(id => { const { up } = p[id]; return !seen.p[id].gone && up !== seen.p[id].up && seen.p[up] && !seen.p[up].gone; });
  let ops = mend.map(id => ({ path: ['p', id, 'up'], op: 'set', v: seen.p[id].up }));
  // D'abord ce qui se range (une partie déplacée, retirée, remise), puis ce qui se compte : les pages se lisent là où elles sont rangées.
  // Une partie retirée emporte parfois des pages qui se montraient ailleurs : on vérifie, et on complète.
  for (const kind of [x => x.op !== 'inc', () => true]) for (let i = 0; i < 5; i++) {
    const more = diff(FORM, cleanShared(applied(raw, ops)), mine, [], []).filter(kind);
    if (!more.length) break;
    ops = fold(ops, more);
  }
  ops = ops.filter(o => o.op !== 'inc' || o.v);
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
      if (form === SET || !n) return n;
      // Une partie que j'avais ajoutée, et que quelqu'un a changée depuis, reste ; les pages que mon geste y avait mises retournent d'où elles venaient
      return { ...n, ...Object.fromEntries(Object.keys(form.of).filter(k => form.of[k] === SUM).map(k => [k, back(SUM, (b || {})[k], (a || {})[k], n[k], [])])) };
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
/** Une partie écrite, ou relue : ses pages prévues sont celles qu'elle a. */
export const isWritten = (x, ch = null) => STATES.includes(x.review || (ch && ch.review) || '');
/** Les parties où l'on écrit. Une sous-partie suit son chapitre (qui, pour quand, écrite) tant qu'elle n'a rien à elle. */
export function leaves(chapters) {
  const row = (ch, ss) => {
    const x = ss || ch;
    const written = tenth(x.writtenPages);
    const said = isWritten(x, ch);
    const plan = x.targetPages || 0;
    const done = said || (plan > 0 && written >= plan);
    const target = done ? written : plan;
    return { id: x.id, ch, ss, title: x.title, said, plan, target, written, left: done ? 0 : Math.max(0, tenth(target - written)), done, review: x.review || ch.review || '',
      who: (x.who && x.who.length ? x.who : ch.who) || [], due: x.due || ch.due || '' };
  };
  return chapters.flatMap(ch => (ch.subsections.length ? ch.subsections.map(ss => row(ch, ss)) : [row(ch, null)]));
}

/** Les pages prévues et écrites d'un plan de groupe. Une partie finie compte pour les pages qu'elle a : plus longue que prévu, elle ne cache pas
 *  ce qui manque ailleurs. écrites + à écrire = total ; tant que rien n'est prévu nulle part, il n'y a pas de total. */
export function sums(chapters) {
  const list = leaves(chapters);
  const some = list.some(l => l.plan > 0 || l.said);
  return { total: some ? tenth(list.reduce((s, l) => s + Math.max(l.target, l.written), 0)) : 0, written: tenth(list.reduce((s, l) => s + l.written, 0)) };
}

/* ------------------------------------------------------------
   NOTRE DOCUMENT — un seul texte, que l'appareil de chacun·e relit
------------------------------------------------------------ */
/** Juste avant une lecture : ce qu'a chaque partie, et ce que les documents relus là (keys) lui donnaient. Le reste, noté à la main, est mis de côté le temps de lire. */
export function beforeReading(chapters, keys) {
  const was = new Map();
  for (const l of leaves(chapters)) {
    const x = l.ss || l.ch;
    const doc = keys.includes(x.docFile) && Number.isFinite(x.docPages) ? x.docPages : 0;
    was.set(l.id, { has: l.written, doc });
    x.writtenPages = doc;
  }
  return was;
}

/**
 * Juste après : une partie a les pages que le document lui donne, et celles qu'on y a notées à la main sans qu'il les ait encore. Quand il
 * grandit, ce sont elles qu'il rattrape d'abord : une page notée, puis retrouvée, ne compte qu'une fois. Une partie qu'il n'a pas, ou qu'il
 * n'a plus, garde ce qui y est noté. was : beforeReading ; covered : les parties que ce document porte.
 */
export function afterReading(chapters, key, was, covered) {
  const hand = (old, now) => Math.max(0, tenth(old.has - old.doc) - Math.max(0, now - old.doc));
  for (const l of leaves(chapters)) {
    const x = l.ss || l.ch;
    const now = covered.has(l.id) ? tenth(x.writtenPages) : 0;
    x.writtenPages = tenth(now + hand(was.get(l.id) || { has: 0, doc: 0 }, now));
    if (covered.has(l.id)) x.docPages = now;
  }
  // Un chapitre que ce document vient de découper : ce qu'on y avait noté à la main reste avec ses morceaux
  for (const ch of chapters) {
    if (!ch.subsections.length || !was.has(ch.id)) continue;
    const more = hand(was.get(ch.id), tenth(ch.subsections.reduce((n, s) => n + s.writtenPages, 0)));
    const last = [...ch.subsections].reverse().find(s => s.writtenPages > 0) || ch.subsections[0];
    if (more) last.writtenPages = tenth(last.writtenPages + more);
  }
}

/**
 * Les pages qu'une lecture donne à une partie, au dixième près. Ce qu'on écrit avant elle la décale un peu : tant que ses mots ne disent
 * pas la même chose que la mise en page, elle garde les siennes. was : ce qu'elle avait à la lecture d'avant, { pages, words }, ou null.
 */
export function pagesRead(pages, words, was) {
  const now = tenth(pages);
  const slid = was && Math.abs(now - was.pages) < (now >= 3 ? 1 : 0.5) && Math.sign(tenth(now - was.pages)) !== Math.sign(words - was.words);
  return slid ? was.pages : now;
}

/**
 * Ce qu'une lecture a fait gagner à chaque partie : [[partie, pages]]. moved : le plan a changé de forme, des pages sont passées d'une
 * partie à l'autre sans que rien ne s'écrive ; il ne reste que ce que le total a gagné, réparti entre celles qui ont grandi.
 */
export function gained(had, now, moved = false) {
  const list = [...new Set([...had.keys(), ...now.keys()])].map(id => [id, tenth((now.get(id) || 0) - (had.get(id) || 0))]).filter(([, n]) => n);
  if (!moved) return list;
  const net = tenth(list.reduce((n, [, v]) => n + v, 0));
  const same = list.filter(([, v]) => v * net > 0);
  return distribute(Math.round(Math.abs(net) * 10), same.map(([, v]) => Math.abs(v))).map((n, i) => [same[i][0], (Math.sign(net) * n) / 10]).filter(([, n]) => n);
}

/** Quelqu'un d'autre vient de relire ce document : on lui laisse trois minutes avant de s'en charger. f : sa fiche ; at : maintenant. */
export const justRead = (f, me, at) => !!f && !!f.by && f.by !== me && at - f.t >= 0 && at - f.t < 180000;
/** Devant le même document au même moment, chaque personne attend son tour pour le relire : son rang parmi les places reliées à un compte. */
export const turnOf = group => Math.max(0, placesOf(group.m).filter(u => group.here && group.here[u]).indexOf(group.me));

/** Les pages d'une partie notées à la main, que le document suivi n'a pas encore. */
export const handOf = x => (x.docFile && Number.isFinite(x.docPages) ? Math.max(0, tenth((x.writtenPages || 0) - x.docPages)) : 0);

/** Personne ne s'en charge, rien n'y est écrit ni daté : une partie que l'on peut retirer sans rien prendre à personne. */
export function spare(state, id) {
  const list = leaves(state.chapters).filter(l => l.id === id || l.ch.id === id);
  return list.every(l => !l.who.length && !l.due && !l.review && l.written < 0.05);
}

/** Écrit un champ d'une partie (who, due, review) : posé sur un chapitre, il vaut pour toutes ses sous-parties. v vide : l'enlever. */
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

/** Les personnes du groupe, dans l'ordre où elles ont été ajoutées. */
export const placesOf = m => Object.keys(m || {}).sort((a, b) => (m[a].at < m[b].at ? -1 : m[a].at > m[b].at ? 1 : a < b ? -1 : 1));
export const nameOf = (m, u) => (m && m[u] && m[u].n) || '';
/** Une place neuve. Au hasard : quelqu'un du dehors peut s'en faire une sans connaître les autres. */
export function newPlace(bytes = crypto.getRandomValues(new Uint8Array(8))) {
  return 'p' + [...bytes].map(b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
}
/** Ajoute des prénoms à la liste, l'un après l'autre ; un prénom déjà là n'est pas ajouté deux fois. Renvoie leurs places. */
export function addPeople(m, list, now = new Date().toISOString(), place = newPlace) {
  const t = Date.parse(now);
  return list.map(x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 30).trim()).filter(Boolean).map((n, i) => {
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

const EVERY = [0, 1, 2, 3, 4, 5, 6];
/** Le projet vu par le groupe : sans les jours d'écriture ni les pauses de personne. C'est lui que lit le bandeau. */
export const teamState = state => ({ ...state, rework: {}, cuts: {}, writingDays: EVERY, daysFrom: [], pauses: [], extraDays: [], sessions: [], dailyGoal: null, elsewhere: null });

/** Les pages des parties d'une personne, jour par jour. Une partie à plusieurs se partage ; celles qui l'ont rejointe la suivent. */
export function paceOf(state, u) {
  const share = {};
  const put = (id, who) => { if (who.includes(u)) share[id] = 1 / who.length; };
  for (const ch of state.chapters) if (ch.subsections.length) put(ch.id, ch.who || [...new Set(ch.subsections.flatMap(ss => ss.who || []))]);      // notées avant qu'il soit découpé
  for (const l of leaves(state.chapters)) for (const id of [l.id, ...((l.ss || l.ch).ex || [])]) put(id, l.who);
  const out = {};
  for (const [k, by] of Object.entries(state.group.days || {})) for (const [id, v] of Object.entries(by)) if (share[id]) out[k] = cents((out[k] || 0) + v * share[id]);
  return out;
}

/** Où en sont les parties de chaque personne : [{ id, name, me, here, parts, target, written, left, done }], dans l'ordre d'arrivée. here : elle a un compte. */
export function peopleOf(state) {
  const g = state.group;
  const list = leaves(state.chapters);
  return placesOf(g.m).map(id => {
    const parts = list.filter(l => l.who.includes(id));
    const sum = f => tenth(parts.reduce((s, l) => s + f(l) / l.who.length, 0));       // à plusieurs, chaque personne compte sa part des pages
    return { id, name: nameOf(g.m, id), me: id === g.me, here: !!(g.here && g.here[id]), parts, target: sum(l => l.target), written: sum(l => Math.min(l.written, l.target)), left: sum(l => l.left), done: parts.length > 0 && parts.every(l => l.done) };
  });
}

/** Ce qui n'a pas de prénom, et qui n'est pas écrit. */
export const freeParts = state => leaves(state.chapters).filter(l => !l.done && !l.who.length);

/**
 * Le même travail, pour moi : la copie que je garde en quittant le groupe. Le plan et ses pages, mes notes ; ni prénoms, ni dates de chacun,
 * ni document commun. Le calendrier n'y garde que mes pages.
 */
export function soloOf(state) {
  const { group, ...x } = state;
  const part = ({ who, due, review, reviewDate, reviewBy, docKey, docFile, docWords, docPages, ...p }) => p;      // eslint-disable-line no-unused-vars
  return { ...x, activity: paceOf(state, group.me), docFiles: {}, docIgnore: [], syncLog: [], link: '', chapters: state.chapters.map(c => ({ ...part(c), subsections: c.subsections.map(part) })),
    writer: { ...(state.writer || {}), on: null, asked: false, own: {}, off: {}, moves: [] } };
}

const isLast = l => writeOrder(l.ch.title) > 0 || writeOrder(l.title) > 0;      // l'introduction et la conclusion s'écrivent une fois le reste écrit
/**
 * Ma part : { parts, next, left, by, late, done }, ou null si rien n'est à mon nom. end : le jour où le groupe veut avoir tout écrit ; il vaut
 * pour les parties qui n'ont pas de date à elles. next : la partie en cours (la date la plus proche, puis l'ordre du plan ; l'introduction
 * et la conclusion après les autres), avec les personnes qui s'en chargent aussi (with). late : sa date à elle est passée.
 */
export function myShare(state, today, end = '') {
  const { me } = state.group;
  const parts = leaves(state.chapters).filter(l => l.who.includes(me)).map(l => ({ ...l, by: l.due || end, with: l.who.filter(u => u !== me) }));
  if (!parts.length) return null;
  const rank = l => `${l.by || '9'}${state.introLast && isLast(l) ? 1 : 0}`;
  const todo = parts.filter(l => !l.done).sort((a, b) => (rank(a) < rank(b) ? -1 : rank(a) > rank(b) ? 1 : 0));
  const next = todo[0] || null;
  return { parts, next, left: tenth(todo.reduce((s, l) => s + l.left, 0)), by: next ? next.by : '', late: !!next && !!next.due && next.due < today, done: !next };
}

/** Le jour où tout doit être écrit : la date de rendu, moins le temps gardé pour relire. x : l'état de l'écran, ou ce qui est commun. */
export const endOf = (x, today) => (x.deadline ? addDays(x.deadline, -proofDays({ ...teamState(x), group: x.group || {} }, today)) : '');
/** Ce jour-là, une fois passé : tout était à finir pour lui, et ne l'est pas. '' tant qu'il tient. */
export const endPassed = (x, today) => aimPassed({ ...teamState(x), group: x.group || {} }, today);

/**
 * La prévision du groupe : celle de ses pages à tous, sauf la date de fin. Un groupe a fini quand ses dernières parties sont écrites, pas
 * quand la moyenne le dit : les pages de Léa n'avancent pas la partie de Hugo.
 */
export function teamForecast(state, totals, today) {
  const team = teamState(state);
  const fc = forecast(team, totals, today);
  if (!fc.projectedEnd) return fc;
  let end = '';
  const some = Object.keys(state.group.here || {}).length > 0;
  for (const x of peopleOf(state)) {
    if (!x.left || (some && !x.here)) continue;      // qui n'est jamais entré n'a pas de rythme à soi : ses pages suivent celui du groupe
    const own = forecast({ ...team, activity: paceOf(state, x.id), startDate: null }, { total: x.target, written: x.written }, today).roughEnd;
    if (own && own > end) end = own;
  }
  if (!end || end <= fc.projectedEnd) return fc;
  const later = diffDays(fc.projectedEnd, end);
  const out = { ...fc, projectedEnd: end, gainPerPage: null, gainToday: 0 };
  if (fc.margin === null) return out;
  out.margin = fc.margin - later;
  out.slack = fc.slack - later;
  const near = Math.max(Math.floor(fc.proof / 5), Math.round(diffDays(today, end) * 0.03));
  if (fc.status === 'ontrack' || fc.status === 'behind') out.status = out.margin >= -near ? 'ontrack' : 'behind';
  out.late = out.status === 'behind' && out.slack < 0;
  if (!endHolds(team, fc.pace, fc.written, today, end)) Object.assign(out, { projectedEnd: null, margin: null, slack: null });
  return out;
}

/* ------------------------------------------------------------
   LE TABLEAU DE BORD D'UN GROUPE — ce qui s'y lit, calculé ici pour s'essayer sans écran
------------------------------------------------------------ */
/** Une partie est dite écrite (« sent »), relue (« ok »), ou de nouveau en cours (''). Dit d'un chapitre, cela vaut pour ses sous-parties. */
export function mark(state, id, v, today) {
  return give(state.chapters, id, 'review', v) && give(state.chapters, id, 'reviewDate', v ? today : '') && give(state.chapters, id, 'reviewBy', v ? state.group.me : '');
}
const nbsp = '\u00A0';
const quote = t => `«${nbsp}${t}${nbsp}»`;
/** Un titre qui doit tenir sur un bouton ou dans un message : coupé, cela se voit. */
const short = t => (t.length > 40 ? `${t.slice(0, 39).trimEnd()}…` : t);
/** Une date proche se dit sans son année. */
export const nearly = (d, today) => sayDate(d, Math.abs(diffDays(today, d)) < 300 ? d : today);
/** « le 29 janvier », ou « en janvier 2027 » quand on ne connaît que le mois. state : un écrit, ou la fiche d'un groupe (readCard). */
export const dueOn = (state, today) => (state.deadlineMonth ? `en ${sayDate(state.deadline, today, true)}` : `le ${nearly(state.deadline, today)}`);
/** « 2 parties », « 1 personne ». */
const few = (n, one, many = one + 's') => `${n}${nbsp}${n > 1 ? many : one}`;
/** « Vous et Hugo » ; au-delà de deux, « Hugo et 2 autres ». */
export function sayWho(state, who) {
  const { m, me } = state.group;
  const names = [...(who.includes(me) ? ['Vous'] : []), ...placesOf(m).filter(u => u !== me && who.includes(u)).map(u => nameOf(m, u))];
  return names.length > 2 ? `${names[0]} et ${names.length - 1}${nbsp}autres` : sayNames(names);
}
/** Ce que contient le plan, en trois morceaux : [{ k, text }]. k : 'team' mène aux personnes, 'free' à ce qui est à prendre. */
export function headOf(state) {
  const list = leaves(state.chapters);
  const n = placesOf(state.group.m).length;
  const free = freeParts(state).length;
  return [{ k: '', text: few(list.length, 'partie') }, { k: 'team', text: n > 1 ? few(n, 'personne') : 'inviter les autres' }, ...(free ? [{ k: 'free', text: `${few(free, 'partie')} à prendre` }] : [])];
}
/**
 * Ce qui se lit au bout d'une ligne du plan : { text, is, mine, late }. is : 'free' (à prendre), 'sent' (écrite, à relire), 'ok' (relue) ou ''.
 * Un chapitre découpé réunit ses sous-parties. late : sa date à elle est passée.
 */
export function whoOf(state, id, today) {
  const ch = state.chapters.find(c => c.id === id || c.subsections.some(s => s.id === id));
  if (!ch) return { text: '', is: '', mine: false, late: false };
  const list = leaves([ch]).filter(l => ch.id === id || l.id === id);
  const who = [...new Set(list.flatMap(l => l.who))];
  const names = sayWho(state, who);
  const open = list.filter(l => !l.done);
  const out = { text: names, is: '', mine: who.includes(state.group.me), late: false };
  if (!open.length) {
    const is = list.every(l => l.review === 'ok') ? 'ok' : list.every(l => l.review) ? 'sent' : '';
    const word = { ok: 'relu', sent: `à${nbsp}relire`, '': '' }[is];
    return { ...out, is, text: !word ? names || 'Écrit' : names ? `${names}, ${word}` : word[0].toUpperCase() + word.slice(1) };
  }
  const free = open.filter(l => !l.who.length).length;
  if (free) return { ...out, is: names ? '' : 'free', text: names ? `${names}, ${free}${nbsp}à${nbsp}prendre` : `À${nbsp}prendre` };
  const due = open.every(l => l.due === open[0].due) ? open[0].due : '';
  const far = due && Math.abs(diffDays(today, due)) >= 300 ? { year: 'numeric' } : {};       // comme nearly : l'année ne se dit que de loin
  return due ? { ...out, text: `${names}, ${frDate(due, { day: 'numeric', month: 'short', ...far }).replace(/ /g, nbsp)}`, late: due < today } : out;
}
/**
 * La fiche d'une partie ou d'une tâche, ou null si elle n'est plus là :
 *   { job, title, who, mixed, due, end, done, review, target, written, left, subs }
 * end : le jour où le groupe veut avoir tout écrit. Un chapitre découpé réunit ses sous-parties (subs : combien) ; quand elles n'ont pas
 * toutes les mêmes personnes, mixed, et who reste vide.
 */
export function sheetOf(state, id, today) {
  const end = endOf(state, today);
  const x = state.group.t[id];
  if (x) return { job: true, title: x.n, who: Object.keys(x.who || {}), mixed: false, due: x.d || '', end: jobDue(state, { n: x.n, d: '' }, end), hand: 0, done: !!x.ok, review: '', target: 0, written: 0, left: 0, subs: 0 };
  const ch = state.chapters.find(c => c.id === id || c.subsections.some(s => s.id === id));
  if (!ch) return null;
  const list = leaves([ch]).filter(l => ch.id === id || l.id === id);
  const sum = k => tenth(list.reduce((n, l) => n + l[k], 0));
  const key = l => l.who.slice().sort().join();
  const mixed = list.some(l => key(l) !== key(list[0]));
  return { job: false, title: ch.id === id ? ch.title : list[0].title, who: mixed ? [] : list[0].who, mixed, due: list.every(l => l.due === list[0].due) ? list[0].due : '', end, hand: tenth(list.reduce((n, l) => n + handOf(l.ss || l.ch), 0)),
    done: list.every(l => l.done), review: list.every(l => l.review === 'ok') ? 'ok' : list.every(l => l.review) ? 'sent' : '', target: sum('target'), written: sum('written'), left: sum('left'), subs: ch.id === id ? ch.subsections.length : 0 };
}
/** Ce qu'il me reste à finir, et pour quand : mes parties, puis mes tâches. own : à une date à elle, et non à celle du groupe. */
export function mineToDo(state, today) {
  const { me } = state.group;
  const end = endOf(state, today) || '';
  return [
    ...leaves(state.chapters).filter(l => !l.done && l.who.includes(me)).map(l => ({ id: l.id, title: l.title, due: l.due })),
    ...tasksOf(state.group.t).filter(x => !x.ok && x.who.includes(me)).map(x => ({ id: x.id, title: x.n, due: jobDue(state, x, '') })),
  ].map(x => ({ id: x.id, title: x.title, by: x.due || end, own: !!x.due && x.due !== end })).filter(x => x.by);
}
/** Dans « Modifier notre plan » : qui s'en charge, et pour quand. */
export function sayCharge(state, id, today) {
  const x = sheetOf(state, id, today);
  if (!x) return '';
  if (x.mixed) {
    const free = freeParts(state).filter(l => l.ch.id === id).length;
    return free ? `${few(free, 'sous-partie est', 'sous-parties sont')} encore à prendre.` : 'Chaque sous-partie a sa personne.';
  }
  const due = x.due && !x.done ? `pour le ${nearly(x.due, today)}` : '';
  return x.who.length ? `Qui s'en charge : ${sayWho(state, x.who).replace(/^Vous/, 'vous')}${due && `, ${due}`}.` : `Qui s'en charge : personne pour l'instant.${due && ` À finir ${due}.`}`;
}
/** Les prénoms de qui s'occupe de cette partie (d'un chapitre découpé : de toutes ses sous-parties), dans l'ordre du groupe. */
export function namesOn(state, id) {
  const ch = state.chapters.find(c => c.id === id || c.subsections.some(s => s.id === id));
  if (!ch) return '';
  const who = leaves([ch]).filter(l => ch.id === id || l.id === id).flatMap(l => l.who);
  return sayNames(placesOf(state.group.m).filter(u => who.includes(u)).map(u => nameOf(state.group.m, u)));
}
/** Des pages de plus sur une partie qui n'est pas à moi : le dire, ce n'est peut-être pas la bonne ligne. null si elle est à moi. take : personne ne l'a prise. */
export function sayMore(state, id, n) {
  const l = leaves(state.chapters).find(x => x.id === id);
  if (!l || l.who.includes(state.group.me)) return null;
  const title = quote(short(l.title));
  return l.who.length ? { text: `${sayPages(n)} de plus pour ${sayWho(state, l.who)}, sur ${title}.` } : { text: `${title} : ${sayPages(n)} de plus. Personne ne s'en charge encore.`, take: true };
}
/** Ma partie en cours : celle que j'ai touchée en dernier (at), sinon la première à finir. */
const nowOf = (share, at) => share.parts.find(p => p.id === at && !p.done) || share.next;
/**
 * La carte « Aujourd'hui » d'un groupe : ma partie en cours et ce qu'il m'en reste, ou ce qu'il y a de mieux à faire.
 *   { is, val: [pages, 'pages sur 14'] | null, head, pct, text, go, also }
 * go : le bouton de la carte, also : le lien au bout de la phrase ; { do, id, label } ou null. do : 'page' (une de plus), 'take' (s'en charger),
 * 'read' (une partie à relire), 'said' (la dire écrite), 'date' (une autre date).
 */
export function dayOf(state, today, at = '') {
  const { me } = state.group;
  const end = endOf(state, today);
  const list = leaves(state.chapters);
  const by = d => (d >= today ? `, pour le ${nearly(d, today)}` : '');      // une date passée ne se dit plus comme si elle venait
  const out = { is: '', val: null, head: '', pct: 0, text: '', go: null, also: null };
  // Quelqu'un d'autre relit mieux que soi
  const read = list.filter(l => l.done && l.review === 'sent');
  const toRead = read.find(l => !l.who.includes(me)) || read[0];
  const reading = toRead && { do: 'read', id: toRead.id, label: `Relire ${quote(short(toRead.title))}` };
  const readSaid = () => `${quote(toRead.title)}${toRead.who.length ? `, par ${sayWho(state, toRead.who)},` : ''} attend une relecture.`;
  const free = freeParts(state);
  const take = free.length ? { do: 'take', id: free.length === 1 ? free[0].id : '', label: free.length === 1 ? 'La prendre' : 'Choisir une partie' } : null;
  const freeSaid = () => `À prendre : ${sayNames(free.slice(0, 3).map(sayFree))}${free.length > 3 ? '…' : '.'}`;
  if (list.length && list.every(l => l.done)) {
    const due = !state.deadline || state.deadline < today ? '' : ` À rendre ${dueOn(state, today)}.`;
    const unread = list.filter(l => l.review !== 'ok');
    return { ...out, is: 'all', head: 'Tout est écrit', pct: 100, go: reading || null,
      text: unread.length ? `Il reste à relire ${unread.length === list.length ? 'l\'ensemble, d\'une traite' : unread.length > 3 ? `${quote(unread[0].title)}, ${quote(unread[1].title)} et ${unread.length - 2}${nbsp}autres` : listed(unread.map(l => l.title))}.${due}` : `Tout est relu.${jobsLeft(state)}${due}` };
  }
  const share = myShare(state, today, end);
  if (!share) {
    return { ...out, is: 'none', head: jobOf(state, today) ? 'Pas encore de partie' : 'Rien à votre nom', go: take || reading || null,
      text: free.length ? freeSaid() : `Chaque partie à écrire a déjà quelqu'un. ${reading ? readSaid() : 'Pour vous y mettre à deux, touchez un prénom dans le plan.'}` };
  }
  const p = nowOf(share, at);
  if (!p) {
    // Toutes mes pages y sont, mais personne ne sait encore que c'est fini
    const full = share.parts.find(x => !x.review);
    if (full) {
      return { ...out, is: 'full', val: [full.written, `${full.written >= 2 ? 'pages' : 'page'} sur ${num(full.plan)}`], pct: 100, text: `${quote(full.title)} a toutes ses pages.`,
        go: { do: 'said', id: full.id, label: 'C\'est écrit' }, also: null };
    }
    const left = tenth(list.reduce((s, l) => s + l.left, 0));
    return { ...out, is: 'done', head: 'Votre part est écrite', pct: 100, go: toRead && !toRead.who.includes(me) ? reading : take,
      text: toRead && !toRead.who.includes(me) ? readSaid() : free.length ? freeSaid() : left > 0 ? `Le reste avance : encore ${sayPages(left)}${by(end)}.` : 'Le reste avance.' };
  }
  const now = myDay(state, today);
  const pre = now >= 0.05 ? `${sayPages(now)} aujourd'hui. ` : '';
  const near = p.target > 0 && p.written >= p.target * 0.75;
  const late = !!p.due && p.due < today;
  const todo = share.parts.filter(x => !x.done);
  const soon = tenth(todo.filter(x => x.by && x.by <= p.by).reduce((s, x) => s + x.left, 0));      // ce qu'il faut finir ce jour-là, ou avant
  // Le nombre en grand est celui de la partie : ce qui s'y ajoute se nomme, sinon le compte paraît faux
  const more = todo.filter(x => x.id !== p.id);
  const and = more.length === 1 ? `Avec ${quote(short(more[0].title))}, il` : `Avec vos ${few(more.length, 'autre partie', 'autres parties')}, il`;
  const both = todo.filter(x => x.with.length);
  const pals = [...new Set(both.flatMap(x => x.with))];
  const joint = tenth(both.reduce((s, x) => s + x.left, 0));                                        // les pages d'une partie à deux sont comptées entières : cela se dit
  const dont = joint > 0 && joint < share.left ? `, dont ${num(joint)} ${pals.length === 1 ? `avec ${nameOf(state.group.m, pals[0])}` : 'à plusieurs'}` : '';
  const pair = p.with.length ? (p.with.length === 1 ? `Avec ${nameOf(state.group.m, p.with[0])}, il` : `À ${p.with.length + 1}, il`) : 'Il';
  const text = late ? `${pre}La date de ${quote(p.title)} est passée.${p.left > 0 ? ` Il y reste ${sayPages(p.left)} à écrire.` : ''}`
    : !(p.target > 0) ? `${pre}Donnez-lui un nombre de pages dans le plan : vous verrez ce qu'il en reste.`
    : todo.length > 1 ? `${pre}${and} vous reste ${sayPages(share.left)}${by(p.by) && soon < share.left ? `, dont ${num(soon)} pour le ${nearly(p.by, today)}` : dont + by(p.by)}.`
    : `${pre}${pair} vous reste ${sayPages(p.left)}${by(p.by)}.`;
  return { ...out, is: late ? 'late' : 'on', val: [p.written, `${p.written >= 2 ? 'pages' : 'page'}${p.target > 0 ? ` sur ${num(p.target)}` : ''}`], pct: p.target > 0 ? Math.min(100, (p.written / p.target) * 100) : 0, text,
    go: { do: 'page', id: p.id, label: '+1 page' }, also: near ? { do: 'said', id: p.id, label: 'C\'est écrit' } : late ? { do: 'date', id: p.id, label: 'Choisir une autre date' } : null };
}
/** Ce qui reste à faire quand tout est écrit : « Reste à faire : Bibliographie, Dépôt du fichier. » */
function jobsLeft(state) {
  const list = tasksOf(state.group.t).filter(x => !x.ok).map(x => x.n);
  return list.length ? ` Reste à faire : ${list.slice(0, 4).join(', ')}${list.length > 4 ? '…' : '.'}` : '';
}
/** Rendre le travail se fait le jour du rendu, pas le jour où tout est écrit. */
const isHandIn = n => /^(d[ée]p[oô]t|d[ée]poser|remise|remettre|rendre|envoi|envoyer)(?![a-zà-ÿ])/i.test(n);
/** Pour quand est une tâche : sa date à elle, le jour du rendu s'il s'agit de rendre, sinon comme tout le travail. */
const jobDue = (state, x, end) => x.d || (isHandIn(x.n) && state.deadline && !state.deadlineMonth ? state.deadline : end);
/** Ce qui est à mon nom et ne se compte pas en pages : { id, text }, ou null. */
export function jobOf(state, today) {
  const { me } = state.group;
  const mine = tasksOf(state.group.t).filter(x => !x.ok && x.who.includes(me)).sort((a, b) => ((a.d || '9') < (b.d || '9') ? -1 : 1));
  if (!mine.length) return null;
  const also = leaves(state.chapters).some(l => l.who.includes(me));       // en plus d'une partie
  return { id: mine[0].id, text: `${also ? 'Aussi à' : 'À'} vous : ${sayNames(mine.slice(0, 2).map(x => x.n))}${mine.length > 2 ? '…' : ''}${mine.length === 1 && jobDue(state, mine[0], '') >= today ? `, pour le ${nearly(jobDue(state, mine[0], ''), today)}` : ''}` };
}
/** Un travail de moins de deux mois : la date « à ce rythme » y saute trop pour se lire en grand ; elle est derrière « Détail ». */
export const isShort = (state, today) => !!state.deadline && diffDays(state.dueFrom || state.trackedSince || today, state.deadline) <= 62;
const COUNT = ['', '', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze'];
/** Le rythme du groupe en une ligne : { label, fact, sub }. Une semaine se compare à ce qu'il en faut par semaine ; quand il en reste moins d'une, on dit ce qui reste. */
export function paceLine(state, fc, today) {
  const team = teamState(state);
  const now = writtenWeek(team, today);
  const before = writtenWeek(team, addDays(mondayOf(today), -1));
  const days = fc.writingEnd ? diffDays(today, fc.writingEnd) : 99;
  const need = tenth(fc.need || 0);
  const by = fc.writingEnd ? nearly(fc.writingEnd, today) : '';
  const rest = days < 7 && fc.remaining > 0 ? `il en reste ${num(fc.remaining)}${days < 0 ? '' : days === 0 ? ' à écrire aujourd\'hui' : ` d'ici le ${by}`}` : '';
  if (now < 0.05 && before < 0.05) {
    const n = placesOf(state.group.m).length;
    return { label: 'Rythme à tenir', fact: rest ? sayPages(fc.remaining) : need > 0 ? `${sayPages(need)} par semaine` : '', sub: rest ? (days < 0 ? 'à écrire' : days === 0 ? 'aujourd\'hui' : `d'ici le ${by}`) : n > 1 && need > 0 ? `à vous ${COUNT[n] || n}` : '' };
  }
  return { label: 'Notre rythme', fact: now >= 0.05 ? `${sayPages(now)} cette semaine` : `${sayPages(before)} la semaine dernière`, sub: rest || (need > 0 ? `il en faut ${num(need)} par semaine pour finir à temps` : '') };
}
/** Ce que le groupe a écrit un jour, partie par partie : { n, parts: [{ id, title, n }] }. title vide : on ne sait pas laquelle. */
export function dayParts(state, k) {
  const home = {};                             // une partie réunie à une autre la suit
  for (const x of state.chapters.flatMap(ch => [ch, ...ch.subsections])) for (const id of [x.id, ...(x.ex || [])]) home[id] = x;
  const sum = {};
  for (const [id, v] of Object.entries(state.group.days[k] || {})) { const at = home[id] ? home[id].id : ''; sum[at] = cents((sum[at] || 0) + v); }
  const parts = Object.keys(sum).filter(id => Math.abs(sum[id]) >= 0.05).map(id => ({ id, title: id ? home[id].title : '', n: tenth(sum[id]) })).sort((a, b) => b.n - a.n);
  return { n: tenth(state.activity[k]), parts };
}
/** Ce que mes parties ont gagné ce jour-là. Une page se compte par partie : à deux dessus, elle en vaut toujours une. */
export const myDay = (state, k) => Math.max(0, tenth(dayParts(state, k).parts.reduce((s, x) => s + (whoOf(state, x.id, k).mine ? x.n : 0), 0)));
/** Où en est le travail, en parties : « 2 parties écrites sur 6 ». */
export function sayDoneParts(state) {
  const list = leaves(state.chapters);
  const n = list.filter(l => l.done).length;
  return !list.length ? '' : n === list.length ? 'Tout est écrit' : n ? `${few(n, 'partie écrite', 'parties écrites')} sur ${list.length}` : `${few(list.length, 'partie')} à écrire`;
}
/**
 * Derrière « Détail » : d'où vient le nombre à tenir. Il vaut pour toute la semaine, et ce qui reste change avec chaque page : les deux ne se
 * mettent pas dans la même phrase, on croirait à une erreur.
 */
export function sayPace(state, fc, today) {
  const by = fc.writingEnd ? nearly(fc.writingEnd, today) : '';
  if (!(fc.need > 0 && fc.remaining > 0 && by)) return [];
  const days = diffDays(today, fc.writingEnd);
  const week = days >= 7 && tenth(fc.need) > 0;
  return [`${week ? `${sayPages(fc.need)} par semaine : le rythme pour tout écrire d'ici le ${by}. Il se refait chaque lundi, d'après ce qui reste.`
    : `Il reste ${sayPages(fc.remaining)} ${days ? `d'ici le ${by}` : 'à écrire aujourd\'hui'}.`}${fc.proof > 0 ? ` Le groupe garde ensuite ${spanWords(fc.proof)} pour relire : cela se règle avec « Modifier », à côté de la date.` : ''}`];
}
/** Une étape franchie à plusieurs. */
export const sayStep = ms => ({ 25: 'Un quart du travail est écrit.', 50: 'La moitié du travail est écrite.', 75: 'Les trois quarts sont écrits.', 100: 'Tout est écrit. Reste à relire l\'ensemble, d\'une traite.' }[ms] || '');
/** Dans « Détail », pour un travail court : la date à ce rythme, et ce qu'elle vaut. Avant trois semaines de suivi, elle ne vaut rien : une bonne semaine la contredirait. */
export function sayGuess(fc, today) {
  if (!fc.projectedEnd || (fc.pace && fc.pace.tracked < 21)) return '';
  const near = Math.max(2, Math.round(diffDays(today, fc.projectedEnd) / 3));
  return `À ce rythme, la dernière page serait écrite vers le ${nearly(fc.projectedEnd, today)}, à ${spanWords(near)} près. C'est un pronostic, pas une promesse.`;
}
/** Ce qui a changé sans moi, en une ligne : « Depuis mardi : 3 pages de plus sur « Contexte ». « Méthode », c'est écrit. » news : newsOf ; since : le jour de ma dernière visite. */
export function sayNews(news, since, state, today) {
  // La ligne reste là pendant que le reste change : un prénom effacé depuis, ou une date passée, ne s'y dit plus
  const who = (x, one, many) => { const l = x.who.map(u => nameOf(state.group.m, u)).filter(Boolean); return l.length ? `${sayNames(l)} ${l.length > 1 ? many : one}` : ''; };
  const say = {
    deadline: () => (!state.deadline ? 'il n\'y a plus de date de rendu' : state.deadline >= today ? `on rend ${dueOn(state, today)}` : ''),
    doc: () => 'votre document commun est relié, les pages s\'y comptent toutes seules',
    link: () => 'votre document commun s\'ouvre maintenant d\'un geste',
    due: x => (x.d >= today ? `${quote(x.title)} est à finir pour le ${nearly(x.d, today)}` : ''),
    done: x => `${quote(x.title)}, c'est écrit`,
    taken: x => { const w = who(x, 'prend', 'prennent'); return w && `${w} ${quote(x.title)}`; },
    in: x => { const w = who(x, 'est', 'sont'); return w && `${w} dans le groupe`; },
    pages: x => `${sayPages(x.n)} de plus${x.parts.length === 1 ? ` sur ${quote(x.parts[0].title)}` : ''}`,
    plan: x => (x.added && !x.gone ? `${few(x.added, 'partie')} de plus dans le plan` : 'le plan a changé'),
  };
  const own = news.filter(x => x.k === 'mine');
  const mine = !own.length ? '' : `${own.length > 3 ? few(own.length, 'partie') : listed(own.map(x => x.title))} ${own.length > 1 ? 'sont' : 'est'} à votre nom`;
  const list = [...news.filter(x => x.k === 'deadline').map(say.deadline), mine, ...news.filter(x => say[x.k] && x.k !== 'deadline').map(x => say[x.k](x))].filter(Boolean);
  if (!list.length) return '';
  const n = since ? diffDays(since, today) : 0;
  const from = n === 1 ? 'Depuis hier' : n > 1 && n < 7 ? `Depuis ${frDate(since, { weekday: 'long' })}` : n >= 7 ? `Depuis le ${nearly(since, today)}` : 'Du nouveau';
  return `${from} : ${list.slice(0, 3).map((t, i) => (i ? t[0].toUpperCase() + t.slice(1) : t)).join('. ')}.`;
}

/** « Hugo a pris « Contexte » aussi. Vous êtes deux sur cette partie. » id : une partie ou une tâche à mon nom ; who : les places qui viennent de m'y rejoindre. */
export function sayBoth(state, id, who) {
  const { m, t } = state.group;
  const part = state.chapters.flatMap(ch => [ch, ...ch.subsections]).find(x => x.id === id);
  if (!part && !t[id]) return '';
  const all = part ? part.who || [] : Object.keys(t[id].who || {});
  return `${sayNames(who.map(u => nameOf(m, u)))} ${who.length > 1 ? 'ont' : 'a'} pris ${quote(part ? part.title : t[id].n)} aussi. Vous êtes ${COUNT[all.length] || all.length} sur cette ${part ? 'partie' : 'tâche'}.`;
}
/** « Léa a retiré « Enquête » du plan. Vous y aviez noté 2 pages. » cuts : cutsOf, au moins une. */
export function sayCuts(cuts, m) {
  const sum = k => tenth(cuts.reduce((s, x) => s + x[k], 0));
  const one = cuts.length === 1;
  const by = cuts.every(x => x.by === cuts[0].by) ? nameOf(m, cuts[0].by) : '';
  const what = sayNames([...cuts.slice(0, 3).map(x => quote(x.title)), ...(cuts.length > 3 ? [few(cuts.length - 3, 'autre')] : [])]);
  const head = by || one ? `${by || 'Quelqu\'un'} a retiré ${what} du plan` : `${what} ne sont plus dans le plan`;
  if (sum('noted')) return `${head}. Vous y aviez noté ${sayPages(sum('noted'))}.`;
  const pages = sum('pages');
  return pages ? `${head}, avec ${pages < 2 ? '' : one ? 'ses ' : 'leurs '}${sayPages(pages)}.` : `${head}. ${one ? 'Elle était' : 'Elles étaient'} à votre nom.`;
}

/* ------------------------------------------------------------
   SE RÉPARTIR — une proposition présentable telle quelle
------------------------------------------------------------ */
/** Ce qu'on oublie la veille du rendu : proposé d'office, sans pages. */
export const USUAL_TASKS = ['Bibliographie', 'Mise en page', 'Dépôt du fichier'];
/**
 * Un prénom pour chaque partie et chaque tâche qui n'en a pas : { p: { id: [places] }, t: { id: [place] } }. Chaque personne reçoit des
 * parties qui se suivent, aussi égales que possible en pages, en comptant tout ce qui est à son nom, déjà écrit ou non ; une partie qui pèse plus d'une part et
 * demie se prend à deux ou plus. L'introduction va avec la conclusion, sauf si les parts en deviennent nettement moins égales. Les tâches
 * vont à qui a le moins de pages. Seule dans le groupe, une personne n'a rien à répartir.
 */
export function split(state) {
  const { m, t } = state.group;
  const all = placesOf(m);
  if (all.length < 2) return { p: {}, t: {} };
  const open = leaves(state.chapters).filter(l => !l.done);
  const size = l => Math.max(0.5, l.left || l.target || 1);
  const free = open.filter(l => !l.who.length);
  const taken = leaves(state.chapters).filter(l => l.who.length);
  const whole = l => Math.max(size(l), l.target, l.written);
  const share = (free.reduce((s, l) => s + size(l), 0) + taken.reduce((s, l) => s + whole(l), 0)) / all.length;
  const ends = free.filter(l => isLast(l) || isSidePart(l.title));
  const body = free.filter(l => !ends.includes(l));
  const attempt = together => {
    const load = Object.fromEntries(all.map(u => [u, 0]));
    const p = {};
    const put = (l, u, v) => { p[l.id] = [...(p[l.id] || []), u]; load[u] += v; };
    const least = (not = []) => all.filter(u => !not.includes(u)).sort((a, b) => load[a] - load[b] || all.indexOf(a) - all.indexOf(b))[0];
    for (const l of taken) for (const u of l.who) load[u] += whole(l) / l.who.length;
    // Des blocs qui se suivent : la somme des carrés est la plus petite quand les parts sont les plus égales
    const cut = l => (size(l) > share * 1.5 ? Math.min(all.length, Math.max(2, Math.round(size(l) / share))) : 1);
    const bits = body.flatMap(l => Array.from({ length: cut(l) }, () => ({ l, v: size(l) / cut(l) })));
    const n = bits.length;
    const upTo = [0];
    for (const b of bits) upTo.push(upTo[upTo.length - 1] + b.v);
    const clash = (a, b) => { for (let i = a + 1; i < b; i++) if (bits[i].l === bits[i - 1].l) return true; return false; };       // deux morceaux d'une même partie vont à deux personnes
    let best = [{ cost: 0, cuts: [] }];
    for (let i = 1; i <= n; i++) best[i] = null;
    for (const u of all) {
      const next = [];
      for (let i = 0; i <= n; i++) {
        next[i] = null;
        for (let k = i; k >= 0; k--) {
          if (clash(k, i)) break;
          if (!best[k]) continue;
          const cost = best[k].cost + (load[u] + upTo[i] - upTo[k]) ** 2;
          if (!next[i] || cost < next[i].cost - 1e-9) next[i] = { cost, cuts: [...best[k].cuts, i] };
        }
      }
      best = next;
    }
    let from = 0;
    best[n].cuts.forEach((to, x) => { for (const b of bits.slice(from, to)) put(b.l, all[x], b.v); from = to; });
    const pair = together ? ends.filter(isLast) : [];
    if (pair.length) { const u = least(); for (const l of pair) put(l, u, size(l)); }
    for (const l of ends.filter(x => !pair.includes(x)).sort((a, b) => size(b) - size(a))) put(l, least(), size(l));
    // Moins de parties que de personnes : les plus longues se partagent, personne ne reste sans rien
    for (const u of all.filter(x => !load[x])) {
      const at = open.map(l => ({ l, who: p[l.id] || l.who })).sort((a, b) => size(b.l) / b.who.length - size(a.l) / a.who.length)[0];
      if (!at) break;
      const was = size(at.l) / at.who.length;
      const now = size(at.l) / (at.who.length + 1);
      for (const v of at.who) load[v] += now - was;
      p[at.l.id] = at.who;
      put(at.l, u, now);
    }
    const v = Object.values(load);
    return { p, load, least, gap: Math.max(...v) - Math.min(...v) };
  };
  const [one, two] = [attempt(true), attempt(false)];
  const { p, load, least } = one.gap <= two.gap + 1 ? one : two;
  const tasks = {};
  for (const x of tasksOf(t)) if (!x.ok && !x.who.length) { const u = least(); tasks[x.id] = [u]; load[u] += 1; }
  return { p, t: tasks };
}

/** Ce qui revient à chaque personne : [{ id, name, me, pages, tasks, done }]. pages : ce qu'il lui reste à écrire ; une partie à deux compte pour moitié. done : ses parties sont écrites. */
export function loadsOf(state) {
  const jobs = tasksOf(state.group.t).filter(x => !x.ok);
  return peopleOf(state).map(({ id, name, me, left, done }) => ({ id, name, me, pages: left, tasks: jobs.filter(x => x.who.includes(id)).length, done }));
}

/* ------------------------------------------------------------
   PRÉPARER UN GROUPE — sur l'appareil, avant qu'il n'existe pour les autres
   Le brouillon : { step, title, type, deadline, margin, m: { place: { n, at } }, me, rows: [{ id, up, title, target, written }], t, who, at }.
   who : { partie ou tâche: [places] }, ce que l'écran a proposé et ce qu'on y a changé.
------------------------------------------------------------ */
/** Un plan pour commencer : changer des titres est plus court que partir de rien. */
export const FIRST_PLAN = [['Introduction', 2], ['Première partie', 6], ['Deuxième partie', 6], ['Troisième partie', 6], ['Conclusion', 2]];
export const MAX_PARTS = 80;

/** Où s'ajoute une ligne : avant la conclusion, si le plan finit par elle. */
export function placeIn(rows) {
  const at = rows.map((r, i) => i).filter(i => !rows[i].up).pop();
  return at !== undefined && writeOrder(rows[at].title) > 0 && at > 0 ? at : rows.length;
}
/** Le plan est encore celui qu'on a proposé : personne n'y a touché. */
export const untouched = rows => rows.length === FIRST_PLAN.length && rows.every((r, i) => !r.up && r.title === FIRST_PLAN[i][0] && r.target === FIRST_PLAN[i][1] && !r.written);

/** Les lignes d'un brouillon, d'après un plan déjà fait : les chapitres, et sous chacun ses sous-parties. */
export const rowsFrom = chapters => chapters.flatMap(ch => [{ x: ch, up: '' }, ...ch.subsections.map(x => ({ x, up: ch.id }))])
  .map(({ x, up }) => ({ id: x.id, up, title: x.title, target: x.targetPages || 0, written: tenth(x.writtenPages) })).slice(0, MAX_PARTS);

/** Un brouillon relu sur l'appareil, remis d'aplomb ; null si ce n'en est pas un. */
export function readDraft(raw) {
  if (!isObj(raw) || !Array.isArray(raw.rows)) return null;
  const m = cleanTable(raw.m, cleanPerson, MAX_MEMBERS, okPlace);
  const rows = raw.rows.filter(x => isObj(x) && okId(String(x.id || ''))).slice(0, MAX_PARTS)
    .map(x => ({ id: x.id, up: str(x.up, 40), title: str(x.title, 300), target: Math.max(0, Math.min(9999, Math.round(Number(x.target)) || 0)), written: Math.max(0, tenth(x.written)) }));
  const known = u => !!m[u];
  return {
    step: [1, 2, 3].includes(raw.step) ? raw.step : 1, title: str(raw.title, 200), type: str(raw.type, 12), deadline: isDayKey(raw.deadline) ? raw.deadline : '',
    hand: raw.hand === true, margin: Number.isFinite(raw.margin) ? Math.max(0, Math.min(180, Math.round(raw.margin))) : null, me: known(raw.me) ? raw.me : '', name: str(raw.name, 30), others: str(raw.others, 400),
    m, rows, t: cleanTable(raw.t, cleanTask, MAX_JOBS, okId), from: str(raw.from, 24), at: str(raw.at, 30), link: pageLink(raw.link),
    who: Object.fromEntries(Object.entries(isObj(raw.who) ? raw.who : {}).filter(([id, l]) => okId(id) && Array.isArray(l)).map(([id, l]) => [id, l.filter(known)])),
  };
}
/** Le même, tel qu'il sera partagé : un état, comme celui de l'écran. Une ligne sans titre n'est pas une partie. */
export function draftState(d, today) {
  const rows = d.rows.filter(r => r.title.trim());
  const who = id => (d.who[id] && d.who[id].length ? { who: d.who[id].slice() } : {});
  const node = r => ({ id: r.id, title: r.title.trim(), targetPages: r.target, writtenPages: r.written });
  const chapters = rows.filter(r => !rows.some(x => x.id === r.up)).map(r => {
    const subs = rows.filter(x => x.up === r.id);
    return { ...node(r), ...(subs.length ? {} : who(r.id)), expanded: true, subsections: subs.map(x => ({ ...node(x), ...who(x.id) })) };
  });
  return {
    documentTitle: d.title.trim(), workType: d.type, deadline: d.deadline || null, deadlineMonth: false, marginDays: d.margin, marginSet: d.margin !== null,
    dueFrom: d.deadline ? today : '', startDate: today, trackedSince: today, introLast: true, chapters, activity: {}, docFiles: {}, docIgnore: [], writer: {},
    group: { me: d.me, m: d.m, here: { [d.me]: true }, days: {}, t: Object.fromEntries(Object.entries(d.t).map(([id, x]) => { const { who: _, ...y } = x; return [id, { ...y, ...(d.who[id] && d.who[id].length ? { who: Object.fromEntries(d.who[id].map(u => [u, true])) } : {}) }]; })) },
  };
}

/* ------------------------------------------------------------
   PARTIR, LIBÉRER UNE PLACE — ce qui change dans le document, à lire sur la base au moment de le faire
------------------------------------------------------------ */
/**
 * Une personne quitte le groupe, ou l'on retire son prénom : il s'efface, et ses parties redeviennent à prendre. Les pages, comptées à la
 * partie, restent. keep : seul le compte est détaché ; le prénom et ses parties attendent son retour (un autre compte, une erreur).
 */
export function freeing(raw, place, { keep = false } = {}) {
  const ops = [{ path: ['k', place], op: 'del' }];
  if (keep) return ops;
  ops.push({ path: ['m', place], op: 'del' });
  for (const f of ['p', 't']) for (const [id, x] of Object.entries(isObj(raw[f]) ? raw[f] : {})) if (isObj(x) && isObj(x.who) && place in x.who) ops.push({ path: [f, id, 'who', place], op: 'del' });
  return ops;
}

/* ------------------------------------------------------------
   CE QUI SE VOIT DU DEHORS — l'invitation, la fiche d'un cours
------------------------------------------------------------ */
const MAX_ROWS = 120;
/** Les lignes du plan, telles qu'on les montre à qui n'est pas dans le groupe : [{ i, t, u, n, w, d, k, r }] (u : une sous-partie ; n : pages prévues ; k : écrite ; r : relue). */
const rowsOf = (chapters, name) => chapters.flatMap(ch => [ch, ...ch.subsections].map(x => {
  const l = x === ch && ch.subsections.length ? null : leaves([ch]).find(y => y.id === x.id);
  return { i: x.id, t: x.title.slice(0, 200), ...(x === ch ? {} : { u: 1 }), ...(l ? { n: l.said ? l.written : l.plan, w: l.who.slice(0, MAX_MEMBERS).map(name), d: l.due, ...(l.done ? { k: 1 } : {}), ...(l.review === 'ok' ? { r: 1 } : {}) } : {}) };
})).slice(0, MAX_ROWS);
const taskRows = (t, name) => tasksOf(t).map(x => ({ i: x.id, n: x.n, w: x.who.map(name), d: x.d, ...(x.ok ? { k: 1 } : {}) }));

/**
 * L'invitation : ce que voit qui a reçu le lien, avant d'avoir un compte. Le plan, les prénoms, les dates ; pas les pages déjà écrites, ni le
 * lien du document. team : teamFrom. Elle est au nom de la première personne entrée, toujours la même, qui que ce soit qui l'ait changée.
 */
export function inviteOf(shared, team, today) {
  const as = u => u;
  const host = placesOf(shared.m).find(u => team.here[u]);
  return {
    v: VERSION, g: team.id, n: host ? nameOf(shared.m, host).slice(0, 30) : '', t: shared.documentTitle, w: shared.workType, d: shared.deadlineMonth ? '' : shared.deadline || '', e: endOf(shared, today), ...(team.course ? { c: team.course } : {}),
    m: Object.fromEntries(placesOf(shared.m).map((u, i) => [u, { n: shared.m[u].n, o: i, ...(team.here[u] ? { here: true } : {}) }])),
    p: rowsOf(chaptersOf(shared.p), as), x: taskRows(shared.t, as),
  };
}
const cleanRow = x => (isObj(x) && typeof x.t === 'string' && x.t.trim() ? { id: typeof x.i === 'string' && okId(x.i) ? x.i : '', title: x.t.slice(0, 200), sub: x.u === 1, pages: Math.max(0, Math.min(9999, tenth(x.n))),
  who: (Array.isArray(x.w) ? x.w : []).filter(u => typeof u === 'string').map(u => u.slice(0, 30)).slice(0, MAX_MEMBERS), due: isDayKey(x.d) ? x.d : '', done: x.k === 1, read: x.r === 1 } : null);
const cleanRows = l => (Array.isArray(l) ? l : []).slice(0, MAX_ROWS).map(cleanRow).filter(Boolean);
const cleanJobs = l => cleanRows((Array.isArray(l) ? l : []).slice(0, MAX_JOBS).map(x => (isObj(x) ? { ...x, t: x.n, n: 0 } : null)));
/** L'invitation reçue, remise d'aplomb ; null si ce n'en est pas une. */
export function readInvite(raw) {
  if (!isObj(raw) || raw.shut || typeof raw.g !== 'string' || !/^[A-Za-z0-9]{6,40}$/.test(raw.g)) return null;         // shut : le code a changé (renew, dans commun.js)
  const m = cleanTable(raw.m, x => (isObj(x) && str(x.n, 30).trim() ? { n: str(x.n, 30).trim(), here: x.here === true, o: Number(x.o) || 0 } : null), 40, okPlace);
  return { id: raw.g, by: str(raw.n, 30).trim(), title: str(raw.t, 200).trim(), type: str(raw.w, 12), deadline: isDayKey(raw.d) ? raw.d : '', end: isDayKey(raw.e) ? raw.e : '', course: str(raw.c, 12),
    people: Object.keys(m).map(id => ({ id, name: m[id].n, here: m[id].here, o: m[id].o })).sort((a, b) => a.o - b.o || (a.id < b.id ? -1 : 1)),
    rows: cleanRows(raw.p), tasks: cleanJobs(raw.x) };
}
/** La part d'une personne, d'après l'invitation : { rows, tasks, pages, by }. by : la date la plus proche. */
export function shareIn(inv, place) {
  const name = u => (inv.people.find(p => p.id === u) || { name: '' }).name;
  const mine = l => l.filter(x => x.who.includes(place) && !x.done).map(x => ({ ...x, with: x.who.filter(u => u !== place).map(name).filter(Boolean) }));
  const list = mine(inv.rows);
  return { rows: list, tasks: mine(inv.tasks), pages: tenth(list.reduce((s, x) => s + x.pages, 0)), by: list.map(x => x.due || inv.end).filter(Boolean).sort()[0] || '' };
}

/** Ce qui ne se compte pas en pages, dans l'ordre : [{ id, n, who, d, ok }]. */
export const tasksOf = t => Object.keys(t || {}).sort((a, b) => t[a].o - t[b].o || (a < b ? -1 : 1)).map(id => ({ id, n: t[id].n, who: Object.keys(t[id].who || {}), d: t[id].d || '', ok: t[id].ok || '' }));

/** Le dernier jour où des pages ont été comptées. */
export const lastDay = state => Object.entries(state.activity || {}).reduce((a, [k, v]) => (v > 0 && k > a ? k : a), '');

/**
 * La fiche d'un groupe pour l'enseignant·e : le travail, les prénoms, qui fait quoi et pour quand, ce qui est écrit, le dernier jour où cela a
 * avancé. Ni le document, ni un nombre de pages à côté d'un prénom. mo : de la date de rendu, on ne connaît que le mois (dueOn le dit).
 */
export function cardOf(state, today) {
  const { m, t } = state.group;
  const name = u => nameOf(m, u);
  return { t: state.documentTitle.slice(0, 200), w: state.workType, d: state.deadline || '', ...(state.deadline && state.deadlineMonth ? { mo: 1 } : {}), e: endOf(state, today), m: placesOf(m).map(name), a: lastDay(state), ...(state.help ? { h: state.help } : {}), p: rowsOf(state.chapters, name).map(({ n, ...x }) => x), x: taskRows(t, name) };
}
export function readCard(raw) {
  const s = isObj(raw) && isObj(raw.s) ? raw.s : {};
  const day = v => (isDayKey(v) ? v : '');
  return { title: str(s.t, 200).trim(), type: str(s.w, 12), deadline: day(s.d), deadlineMonth: s.mo === 1 && !!day(s.d), end: day(s.e), people: (Array.isArray(s.m) ? s.m : []).slice(0, 40).map(n => str(n, 30)).filter(Boolean), last: day(s.a), help: day(s.h), rows: cleanRows(s.p), tasks: cleanJobs(s.x) };
}
/**
 * Faut-il regarder ce groupe ? Trois raisons, et pas d'autre : il demande un point ; une date est passée depuis deux jours et il manque
 * quelque chose ; rien n'a bougé depuis deux semaines. Renvoie { why: 'help' | 'due' | 'still' | '', rows, days }.
 */
export function needsEye(card, today) {
  if (card.help && diffDays(card.help, today) <= 21) return { why: 'help', rows: [], days: diffDays(card.help, today) };
  const open = card.rows.filter((r, i) => !r.done && !(card.rows[i + 1] && card.rows[i + 1].sub && !r.sub));      // un chapitre découpé n'est pas une partie
  const due = r => r.due || card.end;
  const late = open.filter(r => due(r) && addDays(due(r), 2) <= today);
  const over = card.deadline && card.deadline < today;
  if (late.length && !over) return { why: 'due', rows: late, days: diffDays(late.map(due).sort()[0], today) };
  if (card.last && open.length && !over && diffDays(card.last, today) >= 14) return { why: 'still', rows: [], days: diffDays(card.last, today) };
  return { why: '', rows: [], days: 0 };
}

/* ------------------------------------------------------------
   QUOI DE NEUF, QUI A FAIT QUOI
------------------------------------------------------------ */
/**
 * Ce qui a changé depuis ma dernière visite et que je n'ai pas fait, le plus important d'abord. was et now : cleanShared ; seats : les places
 * reliées à un compte, avant et maintenant ; asked : les parties retirées dont on parle déjà (cutsOf). Une partie qui vient d'être écrite
 * n'annonce pas ses pages en plus. [{ k: 'deadline' | 'doc' | 'link' | 'mine' | 'due' | 'done' | 'taken' | 'in' | 'pages' | 'plan', … }]
 */
export function newsOf(was, now, me, today, seats = [{}, {}], asked = []) {
  const out = [];
  if (!was) return out;
  if (was.deadline !== now.deadline || was.deadlineMonth !== now.deadlineMonth) out.push({ k: 'deadline', d: now.deadline });
  if (!some(was.docFiles) && some(now.docFiles)) out.push({ k: 'doc' });
  else if (now.link && now.link !== was.link) out.push({ k: 'link' });
  const [a, b] = [was, now].map(x => new Map(leaves(chaptersOf(x.p)).map(l => [l.id, l])));
  const before = l => a.get(l.id);
  const others = [];
  for (const l of b.values()) {
    const old = before(l);
    if (!l.who.includes(me)) { others.push(l); continue; }
    if (l.done) continue;
    if (!old || !old.who.includes(me)) out.push({ k: 'mine', id: l.id, title: l.title });
    else if (l.due && l.due !== old.due) out.push({ k: 'due', id: l.id, title: l.title, d: l.due });
  }
  const wrote = others.filter(l => l.done && before(l) && !before(l).done);
  for (const l of wrote) out.push({ k: 'done', id: l.id, title: l.title, who: l.who });
  for (const l of others) if (!l.done && l.who.length && before(l) && !before(l).who.length) out.push({ k: 'taken', id: l.id, title: l.title, who: l.who });
  const came = placesOf(now.m).filter(u => u !== me && seats[1][u] && !seats[0][u]);
  if (came.length) out.push({ k: 'in', who: came });
  const pages = {};
  for (const [k, by] of Object.entries(now.days)) if (k <= today) for (const [id, v] of Object.entries(by)) { const n = v - ((was.days[k] || {})[id] || 0); if (n) pages[id] = cents((pages[id] || 0) + n); }
  const grew = others.filter(l => !wrote.includes(l)).map(l => ({ id: l.id, title: l.title, n: tenth([l.id, ...((l.ss || l.ch).ex || [])].reduce((s, id) => s + (pages[id] || 0), 0)) })).filter(x => x.n > 0).sort((x, y) => y.n - x.n);
  if (grew.length) out.push({ k: 'pages', parts: grew, n: tenth(grew.reduce((s, x) => s + x.n, 0)) });
  const had = (x, id) => !!x.p[id] && !x.p[id].gone;              // un chapitre dont les sous-parties s'en vont était déjà au plan
  const added = [...b.keys()].filter(id => !had(was, id)).length;
  const gone = [...a.keys()].filter(id => !had(now, id) && !asked.includes(id)).length;
  if (a.size && (added || gone)) out.push({ k: 'plan', added, gone });
  return out;
}

/**
 * Mes propres gestes ne me sont pas annoncés : ce qui part d'ici vers le groupe (ops) entre aussi dans la copie de ma dernière visite, { s, k }.
 * Rend ce qu'il faut y changer dans mon document, champ par champ. raw : le document du groupe, à présent. Ce que je viens de toucher, je l'ai
 * vu : une partie arrivée ou revenue entre-temps y entre telle qu'elle est, un chapitre sans les sous-parties que quelqu'un en a retirées.
 */
export function ownSteps(copy, ops, raw) {
  const had = (copy.s && copy.s.p) || {};
  const p = raw.p || {};
  const lives = (at, id) => !!at[id] && !at[id].gone;
  return ops.reduce((out, o) => {
    const [f, id] = o.path;
    if (f === 'x') return out;                             // la case d'un envoi (partage.js)
    if (f !== 'p' || o.path.length < 3) return fold(out, [{ ...o, path: ['copy', ...(f === 'k' ? [] : ['s']), ...o.path] }]);
    fold(out, Object.keys(had).filter(x => had[x].up === id && lives(had, x) && p[x] && p[x].gone).map(x => ({ path: ['copy', 's', 'p', x, 'gone'], op: 'set', v: p[x].gone })));
    if (had[id] && (lives(had, id) || !lives(p, id))) return fold(out, [{ ...o, path: ['copy', 's', ...o.path] }]);
    return p[id] ? fold(out, [{ path: ['copy', 's', 'p', id], op: 'set', v: p[id] }]) : out;
  }, []);
}

/** Qui a fait quoi, à la fin : [{ id, name, parts: [{ id, title, with: [prénoms] }], tasks }]. En mots, sans compter les pages de personne. */
export function creditsOf(state) {
  const { m, t } = state.group;
  const list = leaves(state.chapters).filter(l => l.written > 0 || l.done);
  const jobs = tasksOf(t).filter(x => x.ok);
  return placesOf(m).map(id => ({
    id, name: nameOf(m, id),
    parts: list.filter(l => l.who.includes(id)).map(l => ({ id: l.id, title: l.title, with: l.who.filter(u => u !== id).map(u => nameOf(m, u)) })),
    tasks: jobs.filter(x => x.who.includes(id)).map(x => x.n),
  }));
}

/* ------------------------------------------------------------
   DIRE AU GROUPE — un message toujours prêt, à envoyer là où le groupe se parle déjà
------------------------------------------------------------ */
const num = v => String(tenth(v)).replace('.', ',');
/** « 1,9 page », « 2 pages » : le pluriel suit le nombre tel qu'il se lit. */
export const sayPages = v => `${num(v)}\u00A0page${Math.abs(tenth(v)) >= 2 ? 's' : ''}`;
/** « Hugo », « Hugo et Inès », « Hugo, Inès et Sami ». */
export const sayNames = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} et ${list[list.length - 1]}`);
/** Une partie à prendre, et ce qu'il y reste : « Bilan (3 pages) ». */
const sayFree = l => (l.left > 0 ? `${l.title} (${sayPages(l.left)})` : l.title);
const quoted = title => (title ? `« ${title} »` : 'notre travail');
const listed = list => sayNames(list.map(t => `« ${t} »`));
/** « Vous 4 pages et 3 tâches, Hugo 7, Inès a fini, Sami rien » : si les parts sont égales, cela se lit d'un coup. */
export const sayLoads = loads => loads.map(x => {
  const jobs = x.tasks ? `${x.tasks} tâche${x.tasks > 1 ? 's' : ''}` : '';
  const pages = x.pages > 0 ? (x === loads.find(y => y.pages > 0) ? sayPages(x.pages) : num(x.pages)) : '';
  return `${x.me ? 'Vous' : x.name} ${[pages, jobs].filter(Boolean).join(' et ') || (x.done ? `${x.me ? 'avez' : 'a'} fini` : 'rien')}`;
}).join(', ');
/** « à rendre le 18 janvier » ; rien sans date, ni une fois qu'elle est passée : un message n'annonce que ce qui vient. */
const toHand = (state, today) => (state.deadline && state.deadline >= today ? `à rendre ${dueOn(state, today)}` : '');
/** Le message qui porte l'invitation : ce qui est proposé, et que tout peut encore changer. word : rapport, mémoire… ; link : son adresse ;
 *  mine : je viens de créer ce groupe. Plus tard, on ne sait plus qui a posé le plan : le message ne le dit pas. */
export function sayInvite(state, today, word, link, code, mine = false) {
  const pages = sums(state.chapters).total;
  const list = leaves(state.chapters);
  const free = freeParts(state).length;
  const [plan, empty] = mine ? ['J\'ai posé le plan de', 'J\'ai ouvert un groupe pour'] : ['Voici le plan de', 'Voici le groupe de'];
  const about = `${list.length ? plan : empty} notre ${word}${state.documentTitle ? ` « ${state.documentTitle} »` : ''}`;
  const facts = [pages > 0 ? sayPages(pages) : '', toHand(state, today)].filter(Boolean).join(', ');
  const now = !list.length ? 'Le plan reste à faire.' : list.every(l => l.done) ? 'Tout est écrit.' : free ? `Il reste ${free > 1 ? 'des parties' : 'une partie'} à prendre.` : 'Chaque partie a un prénom, et tout peut encore changer.';
  return `${about}${facts ? ` : ${facts}` : ''}. ${now} Pour voir, sans compte : ${link} (code ${sayCode(code)})`;
}
/** Ce qui est à quelqu'un, et avec qui : « Introduction (avec Inès) et Mise en page ». share : shareIn ; q : comment écrire un titre. */
export const sayMine = (share, q = t => t) => sayNames([...share.rows, ...share.tasks].map(x => `${q(x.title)}${x.with && x.with.length ? ` (avec ${sayNames(x.with)})` : ''}`));
/** La part de quelqu'un, en une phrase : « « Introduction » (avec Inès) et « Conclusion », 5 pages, pour le 18 janvier ». */
export const sayShare = (share, today) => [sayMine(share, t => `« ${t} »`), share.pages > 0 ? sayPages(share.pages) : '', share.by >= today ? `pour le ${nearly(share.by, today)}` : ''].filter(Boolean).join(', ');
/** Ce qu'on répond à qui a proposé le plan. */
export const sayYes = (share, today) => `Ça me va pour ${sayShare(share, today)}.`;
export const sayRather = (share, title, link, free = false) => (share.rows.length ? `Je préférerais « ${title} »${free ? ', encore à prendre,' : ''} à ${listed(share.rows.map(x => x.title))}. ${free ? 'Ça vous va' : 'Quelqu\'un échange avec moi'} ? ${link}` : `Je veux bien prendre « ${title} ». Ça vous va ? ${link}`);
/** Une partie, ou une tâche, qui a sa date à elle la dit : « Conclusion (31 décembre) ». more : ce qu'il y reste. */
const dated = (title, due, end, today, more = '') => { const x = [more, due && due !== end && due >= today ? nearly(due, today) : ''].filter(Boolean).join(', '); return x ? `${title} (${x})` : title; };
/** « Tout est à finir pour le 7 janvier. », « Le reste… » quand une partie a une autre date, '' quand toutes en ont une. */
function sayEnd(open, end, today, all = 'Tout est à finir') {
  const own = open.filter(l => l.due && l.due !== end).length;
  return end >= today && (!open.length || own < open.length) ? `${own ? 'Le reste est à finir' : all} pour le ${nearly(end, today)}.` : '';
}
/** Juste après la répartition : qui fait quoi. */
export function sayPlan(state, today) {
  const { m, t } = state.group;
  const end = endOf(state, today);
  const open = leaves(state.chapters).filter(l => !l.done);
  const jobs = tasksOf(t).filter(x => !x.ok).map(x => ({ who: x.who, n: dated(x.n, jobDue(state, x, ''), end, today) }));
  const list = placesOf(m).map(u => [nameOf(m, u), [...open.filter(l => l.who.includes(u)).map(l => dated(l.title, l.due, end, today)), ...jobs.filter(x => x.who.includes(u)).map(x => x.n)]]).filter(x => x[1].length);
  const free = [...open.filter(l => !l.who.length).map(l => dated(l.title, l.due, end, today)), ...jobs.filter(x => !x.who.length).map(x => x.n)];
  return [`Qui fait quoi dans ${quoted(state.documentTitle)} :`, ...list.map(([n, x]) => `${n} : ${x.join(', ')}`), ...(free.length ? [`À prendre : ${free.join(', ')}`] : []),
    [sayEnd(open, end, today), 'Rien n\'est figé, on peut encore changer.'].filter(Boolean).join(' ')].join('\n');
}
/** Une partie vient d'être finie : le groupe l'apprend, et sait quoi faire ensuite. */
export function sayDone(state, id, link) {
  const l = leaves(state.chapters).find(x => x.id === id);
  const ch = state.chapters.find(c => c.id === id);
  const open = leaves(state.chapters).filter(x => !x.done);
  const left = tenth(open.reduce((s, x) => s + x.left, 0));
  const n = l ? l.written : ch ? sums([ch]).written : 0;
  const rest = !open.length ? 'Tout est écrit !' : !(left > 0) ? `Il nous reste ${few(open.length, 'partie')} à écrire.` : n > 0 ? `Il nous en reste ${num(left)}.` : `Il nous reste ${sayPages(left)}.`;
  return `« ${(l || ch || { title: '' }).title} », c'est écrit${n > 0 ? ` : ${sayPages(n)}` : ''}. ${rest} Quelqu'un peut relire ? ${link}`;
}
/** Ensuite : où en est le travail, et ce qui reste à prendre. Sans prénom à côté de ce qui manque. */
export function sayWhere(state, totals, today) {
  const end = endOf(state, today);
  const list = leaves(state.chapters);
  const say = (word, l) => (l.length ? [`${word} : ${l.map(x => (x.done ? x.title : dated(x.title, x.due, end, today))).join(', ')}`] : []);
  const open = list.filter(l => !l.done);
  const free = freeParts(state);
  const hand = toHand(state, today);
  const count = totals.total > 0 ? `${sayPages(totals.written)} sur ${num(totals.total)}` : totals.written > 0 ? `déjà ${sayPages(totals.written)}` : '';      // jamais « 0 page sur 0 »
  return [`${state.documentTitle || 'Notre travail'}${hand && `, ${hand}`}${count && ` : ${count}`}.`,
    ...say('Écrit', list.filter(l => l.done)), ...say('En cours', open.filter(l => l.who.length && l.written > 0)), ...say('Pas commencé', open.filter(l => l.who.length && !l.written)),
    ...(free.length ? [`À prendre : ${free.map(l => dated(l.title, l.due, end, today, l.left > 0 ? sayPages(l.left) : '')).join(', ')}`] : []),
    ...(list.length && !open.length ? [jobsLeft(state).trim()] : [sayEnd(open, end, today, 'À finir')])].filter(Boolean).join('\n');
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
  const link = /[?&](?:groupe|cours|c)=([A-Za-z0-9]+)/.exec(t);
  const c = (link ? link[1] : t).toUpperCase().replace(/[\s.\u2010-\u2015-]+/g, '');
  return c.length === 8 && [...c].every(x => SIGNS.includes(x)) ? c : '';
}
export const sayCode = c => `${c.slice(0, 4)} ${c.slice(4)}`;
