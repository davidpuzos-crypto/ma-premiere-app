/* ============================================================
   GROUPES — un écrit à plusieurs : tout ce qui se calcule

   Un écrit de groupe est un projet comme un autre (projets.js), avec le même tableau de bord et le même plan. Ce qui est
   commun vient d'un document partagé, groups/{id} ; ce qui tient à la personne (sa série, son défi, son journal) reste
   dans son compte. Le document partagé :
       { documentTitle, workType, deadline, marginDays…     le travail à rendre
         by, m: { uid: { n: prénom, at } }                  qui mène, et les membres
         p: { id: { up, o, title, targetPages, writtenPages, who: [uid], due, review… } }
         days: { 'AAAA-MM-JJ': { uid: pages } }             qui a écrit, quel jour
         steps: { id: { n, d } }                            les dates que le groupe se donne
         docFiles, docIgnore, w }                           le document suivi pour tous, les réglages de l'éditeur

   Le plan y est une table, et non une liste. Chaque appareil n'envoie que ce qu'il a changé, champ par champ : deux
   personnes au même moment ne s'effacent pas. Les pages s'ajoutent (« une de plus »), elles ne se remplacent pas : deux
   « + » en font deux, même hors connexion. Quand un même titre est changé des deux côtés, le dernier envoyé l'emporte.

   Trois états se comparent toujours : base, le dernier reçu ; mine, celui de cet écran ; theirs, celui qui arrive.
       changes(base, mine)        ce qu'il faut envoyer
       merge(base, mine, theirs)  ce que l'écran doit montrer, sans rien perdre de ce qui n'est pas encore parti

   Ce module est pur : ni base, ni écran (commun.js parle à la base, equipe.js dessine).
============================================================ */
import { isDayKey, addDays, diffDays, countWritingDays, plusDays, schedule, proofDays, writeOrder, isSidePart } from './core.js';

const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const round = (v, n) => Math.round((Number(v) || 0) * n) / n;
const tenth = v => round(v, 10);
const cents = v => round(v, 100);
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');
const okId = id => /^[A-Za-z0-9_-]{1,40}$/.test(id);
const okUid = u => typeof u === 'string' && /^[A-Za-z0-9_:-]{1,128}$/.test(u);

export const MAX_MEMBERS = 12;
const STATES = ['sent', 'revise', 'ok'];       // où en est une partie : à relire, à reprendre, terminée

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
  };
}

/** Une partie du plan ; null si elle n'a pas de titre : quelqu'un y ajoutait une page pendant qu'un autre la supprimait. */
function cleanPart(x) {
  if (!isObj(x) || typeof x.title !== 'string' || !x.title.trim()) return null;
  const o = {
    up: typeof x.up === 'string' && okId(x.up) ? x.up : '',
    o: Number.isFinite(x.o) ? x.o : 1e6,
    title: x.title.slice(0, 300),
    targetPages: Math.max(0, Math.min(9999, Math.round(Number(x.targetPages)) || 0)),
    writtenPages: Math.max(0, tenth(x.writtenPages)),
  };
  const who = [...new Set((Array.isArray(x.who) ? x.who : []).filter(okUid))].slice(0, MAX_MEMBERS);
  if (who.length) o.who = who;
  if (isDayKey(x.due)) o.due = x.due;
  if (STATES.includes(x.review)) {
    o.review = x.review;
    if (isDayKey(x.reviewDate)) o.reviewDate = x.reviewDate;
  }
  for (const k of ['moved', 'auto', 'autoT']) if (x[k] === true) o[k] = true;
  if (typeof x.was === 'string' && x.was.trim() && x.was !== o.title) o.was = x.was.slice(0, 300);
  if (typeof x.docKey === 'string' && x.docKey) o.docKey = x.docKey.slice(0, 300);
  if (typeof x.docFile === 'string' && x.docFile) o.docFile = x.docFile.slice(0, 100);
  for (const k of o.docFile ? ['docWords', 'docPages'] : []) if (Number.isFinite(x[k]) && x[k] >= 0) o[k] = tenth(x[k]);
  const ex = (Array.isArray(x.ex) ? x.ex : []).filter(id => typeof id === 'string' && okId(id)).slice(-200);
  if (ex.length) o.ex = ex;
  return o;
}

/** La partie qui a repris les pages d'une autre (fusion). */
const heirOf = (p, id) => Object.keys(p).find(i => p[i].ex && p[i].ex.includes(id)) || '';

/** Les parties rangées sous chacune ('' : les chapitres), dans l'ordre du plan. */
function kidsOf(p) {
  const kids = new Map();
  for (const id of Object.keys(p)) kids.set(p[id].up, [...(kids.get(p[id].up) || []), id]);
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
  const left = [];                                           // les pages arrivées sur une partie qui n'est plus au plan
  for (const [id, x] of Object.entries(isObj(raw) ? raw : {})) {
    const part = okId(id) && cleanPart(x);
    if (part) { p[id] = part; pages[id] = tenth(x.writtenPages); } else if (isObj(x) && tenth(x.writtenPages)) left.push([id, tenth(x.writtenPages)]);
  }
  for (const [id, n] of left) {
    const heir = heirOf(p, id);
    if (heir) pages[heir] += n;                              // fusionnée entre-temps : elles vont à celle qui l'a reprise
  }
  const home = id => {
    const seen = new Set([id]);
    let at = p[id].up;
    if (!at || !p[at]) return '';
    while (p[at].up && p[p[at].up]) {
      if (seen.has(at)) return '';
      seen.add(at);
      at = p[at].up;
    }
    return at === id ? '' : at;
  };
  const ups = Object.keys(p).map(id => [id, home(id)]);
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

function cleanTable(raw, clean, max) {
  const out = {};
  for (const [k, x] of Object.entries(isObj(raw) ? raw : {})) {
    const v = k && k.length <= 128 ? clean(x) : null;
    if (v) out[k] = v;
  }
  const keys = Object.keys(out);
  if (keys.length > max) for (const k of keys.sort().slice(0, keys.length - max)) delete out[k];
  return out;
}
const cleanStep = x => (isObj(x) && isDayKey(x.d) && str(x.n, 80).trim() ? { n: str(x.n, 80).trim(), d: x.d } : null);
export const cleanSteps = raw => cleanTable(raw, cleanStep, 12);

function cleanDays(raw) {
  const out = {};
  for (const [k, by] of Object.entries(isObj(raw) ? raw : {})) {
    if (!isDayKey(k) || !isObj(by)) continue;
    const own = Object.entries(by).filter(([u, v]) => okUid(u) && cents(v)).map(([u, v]) => [u, cents(v)]);
    if (own.length) out[k] = Object.fromEntries(own);
  }
  return out;
}

const WRITER = ['own', 'off', 'moves', 'layout', 'cite', 'cover'];
const cleanWriter = raw => {
  const w = isObj(raw) ? raw : {};
  return { own: isObj(w.own) ? w.own : {}, off: isObj(w.off) ? w.off : {}, moves: Array.isArray(w.moves) ? w.moves : [],
    layout: isObj(w.layout) ? w.layout : {}, cite: isObj(w.cite) ? w.cite : {}, cover: isObj(w.cover) ? w.cover : { on: null, line: '' } };
};

/** Ce que partagent les membres, tel qu'il se compare et se montre. */
export function cleanShared(raw) {
  const r = isObj(raw) ? raw : {};
  return {
    ...cleanHead(r),
    p: cleanParts(r.p),
    days: cleanDays(r.days),
    steps: cleanSteps(r.steps),
    docFiles: cleanTable(r.docFiles, x => (isObj(x) ? x : null), 40),
    docIgnore: (Array.isArray(r.docIgnore) ? r.docIgnore : []).filter(x => typeof x === 'string').slice(0, 200),
    w: cleanWriter(r.w),
  };
}

/** Les membres, et qui mène. Ils ne changent qu'en rejoignant, en partant, ou quand la personne qui mène en décide. */
export function cleanTeam(raw, id) {
  const r = isObj(raw) ? raw : {};
  const m = {};
  for (const [u, x] of Object.entries(isObj(r.m) ? r.m : {})) if (okUid(u) && isObj(x)) m[u] = { n: str(x.n, 30).trim() || 'Sans nom', at: str(x.at, 30) };
  return { id, by: okUid(r.by) ? r.by : '', m, code: str(r.code, 12), course: str(r.course, 12) };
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

/** Le plan d'un projet, en table. was : la table qu'on avait, pour ne changer que les rangs qui ont bougé. */
export function partsOf(chapters, was = {}) {
  const p = {};
  const put = (list, up) => {
    const o = ranks(list.map(x => x.id), id => (was[id] && was[id].up === up ? was[id].o : NaN));
    for (const x of list) {
      const divided = !up && x.subsections.length > 0;       // un chapitre découpé n'a plus de pages à lui
      p[x.id] = cleanPart({ ...x, up, o: o[x.id], title: x.title || 'Sans titre', writtenPages: divided ? 0 : x.writtenPages });
    }
  };
  put(chapters, '');
  for (const ch of chapters) put(ch.subsections, ch.id);
  return p;
}

/** Les chapitres du plan. open : { id: déplié ou non }, réglé par chacun. */
export function chaptersOf(p, open = {}) {
  const kids = kidsOf(p);
  const own = id => { const { up, o, ...x } = p[id]; return { id, ...x }; };
  return (kids.get('') || []).map(id => ({ ...own(id), expanded: open[id] !== false, subsections: (kids.get(id) || []).map(own) }));
}

/** Ce que l'écran a de commun avec les autres. me : la personne ; was : cleanShared du dernier état reçu. */
export function toShared(state, me, was = null) {
  const g = state.group || {};
  const days = {};
  const put = (k, u, v) => { if (!cents(v)) return; if (!days[k]) days[k] = {}; days[k][u] = cents(v); };
  for (const [k, by] of Object.entries(g.days || {})) for (const [u, v] of Object.entries(by)) if (u !== me) put(k, u, v);
  for (const [k, v] of Object.entries(state.activity || {})) put(k, me, v);
  const w = state.writer || {};
  return cleanShared({
    ...state, days, steps: g.steps, p: partsOf(state.chapters, was ? was.p : {}),
    w: Object.fromEntries(WRITER.map(k => [k, w[k]])),
  });
}

/** Les champs de l'écran, d'après ce qui est commun. Mes pages reviennent dans mon calendrier, celles des autres à côté. */
export function fromShared(shared, state, me) {
  const { p, days, steps, w, ...head } = shared;
  const activity = {};
  const others = {};
  for (const [k, by] of Object.entries(days)) {
    const { [me]: mine, ...rest } = by;
    if (mine) activity[k] = mine;
    if (Object.keys(rest).length) others[k] = rest;
  }
  return {
    ...head, activity,
    chapters: chaptersOf(p, Object.fromEntries((state.chapters || []).map(c => [c.id, c.expanded]))),
    writer: { ...(state.writer || {}), ...w },
    group: { ...(state.group || {}), days: others, steps },
  };
}

/* ------------------------------------------------------------
   ENVOYER ET RECEVOIR — champ par champ
------------------------------------------------------------ */
const SET = 'set';       // le dernier envoyé l'emporte
const SUM = 'sum';       // cela s'ajoute
const all = (names, how) => Object.fromEntries(names.map(k => [k, how]));
const FORM = { of: {
  ...all(['documentTitle', 'workType', 'deadline', 'deadlineMonth', 'marginDays', 'marginSet', 'dueFrom', 'startDate', 'trackedSince', 'introLast', 'docIgnore'], SET),
  p: { each: { whole: true, of: {                         // whole : une partie se crée et se supprime d'un bloc
    ...all(['up', 'o', 'title', 'targetPages', 'who', 'due', 'review', 'reviewDate', 'moved', 'auto', 'autoT', 'was', 'docKey', 'docFile', 'docWords', 'docPages', 'ex'], SET),
    writtenPages: SUM,
  } } },
  days: { each: { each: SUM } },
  steps: { each: SET },
  docFiles: { each: SET },
  w: { of: { own: { each: SET }, off: { each: SET }, ...all(['moves', 'layout', 'cite', 'cover'], SET) } },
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
  for (let i = 0; i < 5; i++) {            // une partie supprimée emporte parfois des pages qui se montraient ailleurs : on vérifie, et on complète
    const more = diff(FORM, cleanShared(applied(raw, ops)), mine, [], []);
    if (!more.length) break;
    ops = fold(ops, more);
  }
  if (!ops.length) return ops;
  const p = isObj(raw && raw.p) ? raw.p : {};
  for (const id of Object.keys(p)) if (!cleanPart(p[id]) && !mine.p[id] && !heirOf(mine.p, id)) fold(ops, [{ path: ['p', id], op: 'del' }]);   // le reste d'une partie supprimée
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

/** Les membres, dans l'ordre où ils sont arrivés. */
export const memberIds = m => Object.keys(m || {}).sort((a, b) => (m[a].at < m[b].at ? -1 : m[a].at > m[b].at ? 1 : a < b ? -1 : 1));
export const nameOf = (m, u) => (m && m[u] ? m[u].n : 'Ancien membre');

/**
 * À qui vont les pages d'une partie : [[uid, part]]. À qui s'en charge, quel que soit celui ou celle qui appuie sur « + ».
 * Personne, ou je suis parmi les personnes en charge : à qui fait le geste ; un document relu en crédite chacune à parts égales.
 */
export function creditTo(who, me, m, read = false) {
  const list = (who || []).filter(u => m && m[u]);
  if (!list.length || (!read && list.includes(me))) return [[me, 1]];
  return list.map(u => [u, 1 / list.length]);
}

/** Les pages du groupe, jour par jour. */
export function teamDays(state) {
  const out = {};
  const add = (k, v) => { const n = cents((out[k] || 0) + v); if (n) out[k] = n; else delete out[k]; };
  for (const [k, v] of Object.entries(state.activity || {})) add(k, v);
  for (const [k, by] of Object.entries((state.group && state.group.days) || {})) for (const v of Object.values(by)) add(k, v);
  return out;
}

const EVERY = [0, 1, 2, 3, 4, 5, 6];
/** Le projet vu par le groupe : les pages de tous, sans les jours ni les pauses de personne. C'est lui que lit le bandeau. */
export const teamState = state => ({ ...state, activity: teamDays(state), rework: {}, cuts: {}, writingDays: EVERY, daysFrom: [], pauses: [], extraDays: [], sessions: [], dailyGoal: null, elsewhere: null });

/** Où en est chaque personne : [{ uid, name, lead, parts, target, written, left, next, late, last, done }], dans l'ordre d'arrivée. */
export function teamOf(state, me, today) {
  const g = state.group;
  const list = leaves(state.chapters);
  const lastDay = u => {
    const days = u === me ? Object.keys(state.activity).filter(k => state.activity[k] > 0) : Object.keys(g.days || {}).filter(k => g.days[k][u] > 0);
    return days.sort().pop() || '';
  };
  return memberIds(g.m).map(uid => {
    const parts = list.filter(l => l.who.includes(uid));
    const on = l => l.who.filter(u => g.m[u]).length || 1;       // à plusieurs : chacun compte sa part des pages
    const sum = f => tenth(parts.reduce((s, l) => s + f(l) / on(l), 0));
    const todo = parts.filter(l => !l.done).sort((a, b) => (a.due || '9') < (b.due || '9') ? -1 : (a.due || '9') > (b.due || '9') ? 1 : 0);
    return { uid, name: g.m[uid].n, me: uid === me, lead: uid === g.by, parts, target: sum(l => l.target), written: sum(l => Math.min(l.written, l.target || l.written)), left: sum(l => l.left),
      next: todo[0] || null, late: todo.filter(l => l.due && l.due < today), last: lastDay(uid), done: parts.length > 0 && !todo.length };
  });
}

/** Ce qui n'a personne : ni prénom, ni membre encore là. */
export const freeParts = state => leaves(state.chapters).filter(l => !l.done && !l.who.some(u => state.group.m[u]));

/**
 * Ce que mes dates demandent aujourd'hui : la plus pressante décide. end : le jour où le groupe veut avoir fini d'écrire, pour les
 * parties sans date. Renvoie null si rien n'est à mon nom, sinon { left, perDay, next, due, days }.
 */
export function myShare(state, me, today, end) {
  const g = state.group;
  const mine = leaves(state.chapters).filter(l => l.who.includes(me)).map(l => ({ ...l, left: l.left / (l.who.filter(u => g.m[u]).length || 1) }));
  if (!mine.length) return null;
  const todo = mine.filter(l => l.left > 0).map(l => ({ ...l, by: l.due && l.due >= today ? l.due : l.due || !end || end < today ? addDays(today, 2) : end })).sort((a, b) => (a.by < b.by ? -1 : a.by > b.by ? 1 : 0));
  const out = { left: tenth(todo.reduce((s, l) => s + l.left, 0)), perDay: 0, next: todo[0] || null, due: todo[0] ? todo[0].due : '', days: 0 };
  const done = Math.max(0, Number(state.activity[today]) || 0);
  let sum = done;                                       // les pages d'aujourd'hui font partie de ce que la journée demandait
  for (const l of todo) {
    sum += l.left;
    const days = Math.max(1, countWritingDays(today, l.by, state.writingDays, state.pauses, plusDays(state)));
    if (l === todo[0]) out.days = days;
    out.perDay = Math.max(out.perDay, sum / days);
  }
  out.perDay = todo.length ? Math.max(0.5, tenth(out.perDay)) : 0;
  return out;
}

/* ------------------------------------------------------------
   SE RÉPARTIR — des parts égales, et des dates à rebours du rendu
------------------------------------------------------------ */
/**
 * Donne un nom à chaque partie qui n'en a pas : { id: [uid] }. Chacun reçoit des parties qui se suivent, aussi égales que possible en
 * pages, en comptant ce qu'il a déjà ; l'introduction, la conclusion et les annexes vont ensuite à qui en a le moins. S'il y a moins de
 * parties que de personnes, les plus longues se partagent : personne ne reste sans rien.
 */
export function splitEqually(state) {
  const g = state.group;
  const uids = memberIds(g.m);
  const out = {};
  if (!uids.length) return out;
  const load = Object.fromEntries(uids.map(u => [u, 0]));
  const open = leaves(state.chapters).filter(l => !l.done);
  const size = l => Math.max(0.5, l.left || l.target || 1);
  for (const l of open) { const on = l.who.filter(u => g.m[u]); for (const u of on) load[u] += size(l) / on.length; }
  const free = open.filter(l => !l.who.some(u => g.m[u]));
  const last = l => writeOrder(l.ch.title) > 0 || writeOrder(l.title) > 0 || isSidePart(l.title);
  const body = free.filter(l => !last(l));
  // Des blocs qui se suivent : la somme des carrés est la plus petite quand les parts sont les plus égales
  const n = body.length;
  const upTo = [0];
  for (const l of body) upTo.push(upTo[upTo.length - 1] + size(l));
  let best = [{ cost: 0, cuts: [] }];
  for (let i = 1; i <= n; i++) best[i] = null;
  uids.forEach((u, j) => {
    const next = [];
    for (let i = 0; i <= n; i++) {
      for (let k = 0; k <= i; k++) {
        if (!best[k]) continue;
        const cost = best[k].cost + (load[u] + upTo[i] - upTo[k]) ** 2;
        if (!next[i] || cost < next[i].cost - 1e-9) next[i] = { cost, cuts: [...best[k].cuts, i] };
      }
      if (!next[i]) next[i] = null;
    }
    best = next;
    if (j === uids.length - 1 && best[n]) {
      let from = 0;
      best[n].cuts.forEach((to, x) => { for (const l of body.slice(from, to)) { out[l.id] = [uids[x]]; load[uids[x]] += size(l); } from = to; });
    }
  });
  const least = () => uids.reduce((a, u) => (load[u] < load[a] - 1e-9 ? u : a), uids[0]);
  for (const l of free.filter(last).sort((a, b) => size(b) - size(a))) { const u = least(); out[l.id] = [u]; load[u] += size(l); }
  // Moins de parties que de personnes
  for (const u of uids.filter(x => !load[x])) {
    const mine = open.map(l => ({ l, who: out[l.id] || l.who.filter(x => g.m[x]) })).filter(x => x.who.length).sort((a, b) => size(b.l) / b.who.length - size(a.l) / a.who.length)[0];
    if (!mine) break;
    out[mine.l.id] = [...mine.who, u];
    load[u] = size(mine.l) / out[mine.l.id].length;
  }
  return out;
}

/**
 * Les étapes d'un travail à plusieurs, à rebours de la date de rendu : { jets, relecture, commun }. Les premiers jets, chacun relit une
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

/** Une date pour chaque partie qui n'en a pas (ou pour toutes : over), l'une après l'autre pour chaque personne : { id: jour }. */
export function spreadDates(state, today, over = false) {
  const at = landmarks(state, today);
  const out = {};
  if (!at || at.jets <= today) return out;
  const days = diffDays(today, at.jets) + 1;
  const open = leaves(state.chapters).filter(l => !l.done);
  const plan = list => schedule(list.map(l => ({ id: l.id, title: l.ss && writeOrder(l.title) === 0 ? l.ch.title : l.title, remaining: Math.max(0.5, l.left) })),
    { writingDays: EVERY, pauses: [], introLast: state.introLast }, today, { writingEnd: at.jets, daysLeft: days, writingDaysLeft: days });
  for (const u of memberIds(state.group.m)) {
    const when = plan(open.filter(l => l.who.includes(u)));
    for (const [id, k] of Object.entries(when)) if (!out[id] || out[id] < k) out[id] = k;
  }
  for (const l of open) {
    if (!out[l.id]) out[l.id] = at.jets;
    if (!over && l.due) delete out[l.id];
  }
  return out;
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
