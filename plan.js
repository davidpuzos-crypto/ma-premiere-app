/* ============================================================
   PLAN — changer son plan sans rien perdre

   Les opérations sur la liste des chapitres : ajouter, renommer, déplacer, découper, transformer un chapitre en
   sous-partie et l'inverse, fusionner, retirer. Elles changent la liste sur place, ne touchent ni à l'écran ni à la base, et
   gardent deux règles : les pages déjà écrites ne changent jamais de total, seul « retirer » en enlève ; et déplacer
   une partie ne change pas non plus le total des pages prévues. Dans un écrit de groupe, une troisième : une partie qui
   change de place garde qui s'en charge, pour quand, et où elle en est.

   Chacune rend { ok, moves, pass } :
     moves  quels passages de l'éditeur doivent suivre, [{ id, from, was, lead }] : la partie ; le chapitre dont le texte
            contient son passage ('' : elle vient d'être créée) ; le titre qu'elle y porte ; lead : ce que ce texte dit avant
            son premier titre est à elle aussi (elle est la première d'un chapitre découpé). passages.js les déplace.
     pass   [[a, b]] : ce qui était noté sur la partie a l'est maintenant sur la partie b.
   Fusionnée, une partie quitte le plan, et son passage ira finir celui d'une autre (into ; voir merge et follow).
============================================================ */

import { distribute, normalizeTitle, normalizeFull } from './core.js';

const MAX = 300;                       // longueur d'un titre
const cleanTitle = t => String(t || '').replace(/\s+/g, ' ').trim().slice(0, MAX);
const tenth = v => Math.round((Number(v) || 0) * 10) / 10;
const pages = v => Math.max(1, Math.min(9999, Math.round(Number(v)) || 1));
const planned = v => Math.max(0, Math.min(9999, Math.round(Number(v)) || 0));       // un chapitre vidé de ses sous-parties n'a rien de prévu
const NO = { ok: false, moves: [], pass: [] };
const done = (moves = [], pass = []) => ({ ok: true, moves, pass });
/** Le passage d'une partie quitte le texte où il est, sous le titre qu'il y porte. */
const leaves = (x, from, lead = false) => ({ id: x.id, from, was: x.was || x.title, ...(lead ? { lead: true } : {}) });

/** Où se trouve une partie : { ch, i } pour un chapitre, { ch, i, ss, j } pour une sous-partie, null si elle n'y est pas. */
export function find(chapters, id) {
  for (let i = 0; i < chapters.length; i++) {
    const ch = chapters[i];
    if (ch.id === id) return { ch, i, ss: null, j: -1 };
    const j = ch.subsections.findIndex(s => s.id === id);
    if (j >= 0) return { ch, i, ss: ch.subsections[j], j };
  }
  return null;
}

const targetOf = ch => (ch.subsections.length ? ch.subsections.reduce((s, x) => s + (x.targetPages || 0), 0) : ch.targetPages || 0);
const writtenOf = ch => tenth(ch.subsections.length ? ch.subsections.reduce((s, x) => s + (x.writtenPages || 0), 0) : ch.writtenPages || 0);

/** Les pages prévues en tout. */
export const totalOf = chapters => Math.round(chapters.reduce((s, ch) => s + targetOf(ch), 0));

/** Le plan à plat, comme on le lit : [{ id, level, title, target, written, n }], n étant son numéro (« 2 », « 2.1 »). */
export function rows(chapters) {
  const out = [];
  chapters.forEach((ch, i) => {
    out.push({ id: ch.id, level: 0, title: ch.title, target: targetOf(ch), written: writtenOf(ch), subs: ch.subsections.length, n: `${i + 1}` });
    ch.subsections.forEach((s, j) => out.push({ id: s.id, level: 1, title: s.title, target: s.targetPages || 0, written: tenth(s.writtenPages), subs: 0, n: `${i + 1}.${j + 1}` }));
  });
  return out;
}

/* Écrits de groupe (groupes.js) : qui s'en charge, pour quand, où elle en est. Un chapitre découpé peut le dire une seule fois pour ses
   sous-parties : celle qui n'a rien à elle le suit. Celle qui le quitte emporte donc ce qu'il disait d'elle, et celle qui arrive n'en prend rien. */
const CHARGE = [['who'], ['due'], ['review', 'reviewDate', 'reviewBy']];
const has = (x, k) => !!x[k] && x[k].length > 0;
/** Ce chapitre le dit-il pour ses sous-parties ? Sans reviewBy, c'est la relecture de qui écrit seul : elle ne concerne que lui. */
const speaks = (ch, k) => !!ch && has(ch, k) && (k !== 'review' || !!ch.reviewBy);
const put = (x, keys, from) => { for (const k of keys) if (from[k]) x[k] = Array.isArray(from[k]) ? from[k].slice() : from[k]; };
/** Ce qui suit une partie qui change de place : ce qu'elle porte et, si l'on dit quel chapitre elle quitte, ce qu'il disait pour elle. */
function charge(x, ch = null) {
  const out = {};
  for (const keys of CHARGE) {
    const from = has(x, keys[0]) ? x : speaks(ch, keys[0]) ? ch : null;
    if (from) put(out, keys, from);
  }
  return out;
}
/** Des parties arrivent dans ce chapitre. Ce qu'il disait et qu'elles ne disent pas, chacune des siennes le garde, et lui ne le dit plus. */
function settle(ch, more) {
  for (const keys of CHARGE) {
    if (!speaks(ch, keys[0]) || more.every(x => has(x, keys[0]))) continue;
    for (const s of ch.subsections) if (!has(s, keys[0])) put(s, keys, ch);
    for (const k of keys) delete ch[k];
  }
}
/**
 * Une partie neuve entre dans un chapitre. Elle revient à qui s'en charge déjà, et pour la même date, si c'est partout pareil. Et elle est à
 * écrire, même quand tout le reste est écrit.
 */
export function join(ch, x) {
  const all = (ch.subsections.length ? ch.subsections : [ch]).map(s => charge(s, ch));
  for (const k of ['who', 'due']) if (new Set(all.map(c => [c[k] || ''].flat().sort().join())).size === 1) put(x, [k], all[0]);
  settle(ch, [x]);
}
/**
 * Deux parties n'en font plus qu'une (a et b, ce que rend charge) : qui s'en chargeait s'en charge ensemble, pour la plus proche des deux
 * dates ; elle n'est écrite que si les deux l'étaient, et relue de même.
 */
function pool(a, b) {
  const out = { ...a };
  const who = [...new Set([...(a.who || []), ...(b.who || [])])];
  if (who.length) out.who = who;
  if (b.due && !(a.due <= b.due)) out.due = b.due;
  // Des deux, on garde ce qui fut dit le plus tard ; mais « écrite » passe avant « relue » : tout n'est pas relu
  if (a.reviewBy && b.reviewBy) { if (a.review === b.review ? b.reviewDate > a.reviewDate : a.review === 'ok') put(out, CHARGE[2], b); }
  else if (a.review !== b.review) for (const k of CHARGE[2]) delete out[k];
  return out;
}
/**
 * Le plan vient d'être refait d'après un document (rebuild, parties.js) : list, le nouveau ; old, celui d'avant. Ce qu'on disait d'une
 * partie la suit, même quand c'était son chapitre qui le disait et qu'elle n'y est plus. Celles qui sont neuves rejoignent leur chapitre
 * comme si on les y ajoutait (join), et un chapitre qui n'est plus découpé réunit ce qu'on disait de ses morceaux.
 */
export function resettle(list, old) {
  const was = new Map(old.flatMap(ch => [[ch.id, { x: ch, ch: null }], ...ch.subsections.map(x => [x.id, { x, ch }])]));
  const here = new Set(list.flatMap(ch => [ch.id, ...ch.subsections.map(s => s.id)]));
  for (const ch of list) {
    const me = was.get(ch.id);
    const had = me ? me.x.subsections || [] : [];
    if (me && me.ch) Object.assign(ch, charge(me.x, me.ch));
    const all = ch.subsections;
    if (!all.length) {
      const left = had.filter(s => !here.has(s.id)).map(s => charge(s, me.x));
      const told = left.length ? left.reduce(pool) : null;
      for (const keys of CHARGE) {
        if (!told || (has(ch, keys[0]) && !speaks(ch, keys[0]))) continue;       // la relecture de qui écrit seul reste au chapitre
        for (const k of keys) delete ch[k];
        put(ch, keys, told);
      }
      continue;
    }
    // Les siennes ; il n'était pas découpé : ses morceaux, que le document vient de nommer, le sont aussi
    const own = all.filter(s => { const w = was.get(s.id); return w ? !!w.ch && w.ch.id === ch.id : !!me && !had.length; });
    const came = all.filter(s => was.has(s.id) && !own.includes(s));
    for (const s of came) { const w = was.get(s.id); Object.assign(s, charge(w.x, w.ch)); }
    ch.subsections = own;
    settle(ch, came);
    ch.subsections = [...own, ...came];
    for (const s of all) if (!ch.subsections.includes(s)) { join(ch, s); ch.subsections.push(s); }
    ch.subsections = all;
  }
}

/** Les pages d'un chapitre viennent d'un document (docFile) : celles de ses morceaux aussi, jusqu'à la prochaine lecture. named : sous le même titre. */
const source = (ch, named = false) => ({ ...(ch.docFile ? { docFile: ch.docFile } : {}), ...(named && ch.docKey ? { docKey: ch.docKey } : {}) });

/**
 * Un chapitre va recevoir des sous-parties venues d'ailleurs (more). S'il n'était pas découpé, ce qu'il contient déjà, pages écrites
 * et pages prévues, devient sa première sous-partie, sous un nom que l'on peut changer. S'il n'était que prévu, sans rien d'écrit
 * (keeps : l'éditeur garde-t-il un texte à lui ?), ses pages prévues vont à celles qui arrivent : le total ne bouge pas.
 */
function open(ch, newId, more, keeps) {
  if (ch.subsections.length) { settle(ch, more); return done(); }
  ch.expanded = true;
  const n = planned(ch.targetPages);
  if (tenth(ch.writtenPages) < 0.1 && !CHARGE.some(([k]) => speaks(ch, k)) && !(n && (ch.docKey || keeps(ch.id)))) {
    const has = more.map(x => planned(x.targetPages));
    if (n) distribute(n, has.some(v => v > 0) ? has : has.map(() => 1)).forEach((v, i) => { more[i].targetPages = has[i] + v; });
    ch.targetPages = 0;
    return done();
  }
  const first = { id: newId(), title: cleanTitle(`${ch.title}, début`), targetPages: planned(ch.targetPages), writtenPages: tenth(ch.writtenPages) };
  Object.assign(first, source(ch, true));                              // c'est elle, maintenant, qui porte le texte du chapitre
  ch.subsections.push(first);
  ch.targetPages = 0;
  settle(ch, more);
  return done([leaves(first, ch.id, true)], [[ch.id, first.id]]);
}

/** Un chapitre vient de voir partir sa dernière sous-partie, avec ses pages : il redevient une seule partie, vide. */
function close(ch) {
  if (ch.subsections.length) return;
  ch.writtenPages = 0;
  ch.targetPages = 0;
  settle(ch, [{}]);                                                    // il ne parlait que pour elle
}

// Ce qui ferme un écrit (titres normalisés) : un chapitre de plus se met d'habitude avant
const LAST = /^(conclusion|epilogue|postface|bibliograph|references|sources\b|annexe|appendi|glossaire|index\b|resume\b|abstract|remerciement|table des|liste des)/;
const isLast = title => LAST.test(normalizeFull(title)) || LAST.test(normalizeTitle(title));
/** Le rang où va d'habitude un chapitre de plus : avant la conclusion, la bibliographie et les annexes du bout du plan ; à la fin si c'en est une. */
export function usualPlace(chapters, title = '') {
  let i = chapters.length;
  if (!isLast(title)) while (i > 0 && isLast(chapters[i - 1].title)) i--;
  return i;
}

/**
 * Ajoute une partie : après celle qu'on désigne, au même niveau ; { in: id } en fait une sous-partie de ce chapitre ;
 * { index } un chapitre à ce rang ; sinon, un chapitre à la fin.
 */
export function add(chapters, { id, title, target }, at = {}) {
  const t = cleanTitle(title);
  if (!t) return NO;
  const where = at.after ? find(chapters, at.after) : null;
  const into = at.in ? find(chapters, at.in) : where && where.ss ? { ch: where.ch, ss: null } : null;
  if (into) {
    const { ch } = into;
    const first = !ch.subsections.length;
    const ss = { id, title: t, targetPages: pages(target), writtenPages: 0 };
    // Le premier morceau d'un chapitre reprend les pages déjà notées sur lui, et son objectif si l'on n'en donne pas
    if (first) { ss.writtenPages = tenth(ch.writtenPages); if (!(target > 0)) ss.targetPages = pages(ch.targetPages); Object.assign(ss, source(ch)); }
    join(ch, ss);
    ch.subsections.splice(where && where.ss ? where.j + 1 : ch.subsections.length, 0, ss);
    ch.expanded = true;
    delete ch.auto;
    return first ? done([leaves(ss, ch.id, true)], [[ch.id, id]]) : done([{ id, from: '' }]);
  }
  const ch = { id, title: t, expanded: true, targetPages: pages(target), writtenPages: 0, subsections: [] };
  chapters.splice(where ? where.i + 1 : Number.isInteger(at.index) ? Math.max(0, at.index) : chapters.length, 0, ch);
  return done();
}

/** Place un chapitre au rang voulu. */
export function placeChapter(chapters, id, index) {
  const at = find(chapters, id);
  if (!at || at.ss) return NO;
  const [ch] = chapters.splice(at.i, 1);
  chapters.splice(Math.max(0, Math.min(chapters.length, index)), 0, ch);
  return done();
}

/** Place une sous-partie dans un chapitre (le sien ou un autre), au rang voulu ; à la fin si l'on ne dit rien. keeps : voir open. */
export function placeSub(chapters, id, chId, index = Infinity, newId = () => `${id}0`, keeps = () => true) {
  const at = find(chapters, id);
  const to = find(chapters, chId);
  if (!at || !at.ss || !to || to.ss) return NO;
  const from = at.ch;
  const [ss] = from.subsections.splice(at.j, 1);
  let born = done();
  if (to.ch !== from) {
    Object.assign(ss, charge(ss, from));
    born = open(to.ch, newId, [ss], keeps);
    delete ss.autoT;
    close(from);
  }
  const list = to.ch.subsections;
  list.splice(Math.max(0, Math.min(list.length, index)), 0, ss);
  to.ch.expanded = true;
  return done([...born.moves, leaves(ss, from.id)], born.pass);
}

/** Peut-on encore la monter (-1), la descendre (1) ? Une sous-partie reste dans son chapitre : en changer se demande. */
export function canNudge(chapters, id, by) {
  const at = find(chapters, id);
  return !!at && !!(at.ss ? at.ch.subsections[at.j + by] : chapters[at.i + by]);
}
/** Monter ou descendre d'un cran. */
export function nudge(chapters, id, by) {
  if (!canNudge(chapters, id, by)) return NO;
  const at = find(chapters, id);
  return at.ss ? placeSub(chapters, id, at.ch.id, at.j + by) : placeChapter(chapters, id, at.i + by);
}

/** Une sous-partie devient un chapitre, juste après celui qu'elle quitte. */
export function toChapter(chapters, id) {
  const at = find(chapters, id);
  if (!at || !at.ss) return NO;
  const from = at.ch;
  const [ss] = from.subsections.splice(at.j, 1);
  const ch = { ...ss, ...charge(ss, from), expanded: true, subsections: [] };
  close(from);
  delete ch.autoT;
  delete ch.was;
  chapters.splice(at.i + 1, 0, ch);
  return done([leaves(ss, from.id)]);
}

/** Un chapitre devient une sous-partie d'un autre (celui d'avant, sauf choix contraire). S'il était découpé, ses morceaux le suivent, à sa place. */
export function toSub(chapters, id, into = '', newId = () => `${id}0`, keeps = () => true) {
  const at = find(chapters, id);
  if (!at || at.ss) return NO;
  const to = into ? find(chapters, into) : chapters[at.i - 1] ? { ch: chapters[at.i - 1] } : null;
  if (!to || to.ss || to.ch === at.ch) return NO;
  const [ch] = chapters.splice(at.i, 1);
  const parts = ch.subsections.length ? ch.subsections.map(s => Object.assign(s, charge(s, ch)))
    : [{ id: ch.id, title: ch.title, targetPages: planned(ch.targetPages), writtenPages: tenth(ch.writtenPages), ...(ch.ex ? { ex: ch.ex } : {}), ...charge(ch), ...source(ch, true) }];
  for (const s of parts) delete s.autoT;
  const born = open(to.ch, newId, parts, keeps);
  to.ch.subsections.push(...parts);
  to.ch.expanded = true;
  // Le premier morceau emporte aussi ce que le chapitre disait avant son premier titre
  return done([...born.moves, ...parts.map((s, i) => leaves(s, ch.id, s.id !== ch.id && i === 0))], born.pass);
}

/**
 * Découpe un chapitre en morceaux (deux titres au moins) ; son objectif se partage. Ses pages déjà écrites vont au premier ;
 * written : celles des suivants, si on les répartit. Le premier garde le reste, et la somme ne change pas.
 */
export function split(chapters, id, titles, newId, written = []) {
  const at = find(chapters, id);
  const names = titles.map(cleanTitle).filter(Boolean);
  if (!at || at.ss || at.ch.subsections.length || names.length < 2) return NO;
  const { ch } = at;
  const shares = distribute(Math.max(names.length, ch.targetPages || 0), names.map(() => 1));
  let left = tenth(ch.writtenPages);
  const have = names.map((_, i) => { const n = i ? Math.min(left, Math.max(0, tenth(written[i - 1]))) : 0; left = tenth(left - n); return n; });
  have[0] = left;
  ch.subsections = names.map((title, i) => ({ id: newId(), title, targetPages: shares[i], writtenPages: have[i], autoT: true, ...source(ch) }));
  ch.expanded = true;
  delete ch.auto;
  return done(ch.subsections.map((s, i) => (i ? { id: s.id, from: '' } : leaves(s, ch.id, true))), [[ch.id, ch.subsections[0].id]]);
}

export function rename(chapters, id, title) {
  const at = find(chapters, id);
  const t = cleanTitle(title);
  const x = at && (at.ss || at.ch);
  if (!x || !t || t === x.title) return NO;
  x.title = t;
  return done();
}

/** Les pages prévues d'une partie ; celles d'un chapitre découpé se partagent entre ses morceaux, dans les mêmes proportions. */
export function setTarget(chapters, id, n) {
  const at = find(chapters, id);
  if (!at || !(Number(n) > 0)) return NO;
  const x = at.ss || at.ch;
  if (at.ss || !at.ch.subsections.length) { x.targetPages = pages(n); delete x.autoT; return done(); }
  const w = x.subsections.map(s => s.targetPages || 0);
  distribute(Math.max(w.length, pages(n)), w.some(v => v > 0) ? w : w.map(() => 1)).forEach((v, i) => { x.subsections[i].targetPages = Math.max(1, v); });
  x.targetPages = pages(n);                                           // s'il perd un jour ses morceaux, il retrouve ce nombre, pas celui d'avant
  return done();
}

/** Les parties où l'on écrit : { x, ch, told }. told : dite écrite dans un groupe, elle a les pages qu'elle a (groupes.js, leaves), et n'en prend ni n'en cède. */
export const leavesIn = chapters => chapters.flatMap(ch => (ch.subsections.length ? ch.subsections : [ch]).map(x => ({ x, ch, told: speaks(x, 'review') || speaks(ch, 'review') })));

/** Le plus petit nombre de pages auquel fitTotal peut ramener le plan : aucune partie ne descend sous ce qui y est écrit. */
export const leastTotal = chapters => leavesIn(chapters)
  .reduce((s, { x, told }) => { const n = Math.round(x.targetPages || 0); return s + (told ? n : Math.min(n, Math.max(1, Math.ceil(tenth(x.writtenPages))))); }, 0);

/**
 * Ramène le plan à un nombre de pages. Ce qui reste à écrire se partage la différence, chaque partie selon ce qu'il lui
 * reste : aucune ne descend sous ce qui y est écrit, et celles qui sont finies ne bougent pas. hold : les parties dont on
 * vient de choisir les pages ; elles ne changent que si les autres n'y suffisent pas.
 * Rend aussi changed, les parties qui ont changé. ok : false si ce total est hors d'atteinte ; rien n'a bougé.
 */
export function fitTotal(chapters, total, hold = []) {
  const goal = Math.round(total);
  const leaves = leavesIn(chapters);
  const n = l => Math.round(l.x.targetPages || 0);
  const diff = goal - leaves.reduce((s, l) => s + n(l), 0);
  if (!diff || !(goal > 0)) return NO;
  const have = l => tenth(l.x.writtenPages);
  // Ce qu'une partie peut céder ; ce qui lui reste à écrire, si c'est elle qui grandit
  const room = l => (l.told ? 0 : diff < 0 ? Math.max(0, n(l) - Math.max(1, Math.ceil(have(l)))) : l.ch.review === 'ok' ? 0 : Math.max(0, n(l) - have(l)));
  const sets = [leaves.filter(l => !hold.includes(l.x.id)), leaves.filter(l => hold.includes(l.x.id))];
  const plan = new Map();
  let left = Math.abs(diff);
  for (const set of sets) {
    const rooms = set.map(room);
    const most = rooms.reduce((s, v) => s + v, 0);
    const share = diff < 0 ? Math.min(left, most) : most > 0 ? left : 0;
    distribute(share, rooms).forEach((v, i) => { if (v) plan.set(set[i].x, v); });
    left -= share;
  }
  if (left > 0) return NO;
  for (const [x, v] of plan) { x.targetPages = Math.round(x.targetPages || 0) + Math.sign(diff) * v; delete x.autoT; }
  return { ...done(), changed: [...plan.keys()].map(x => x.id) };
}

/**
 * Un plan collé rejoint celui qui existe : ses chapitres prennent la place habituelle d'un chapitre de plus, sauf ceux qui
 * y sont déjà (même titre), qui ne reçoivent que leurs sous-parties nouvelles. Rien n'est remplacé, aucune page ne bouge.
 * Un chapitre qui n'était pas découpé garde son objectif : ses premières sous-parties se le partagent.
 *   more  les chapitres à ajouter, prêts ({ id, title, targetPages, subsections… })
 * Rend aussi fresh : les identifiants de ce qui est arrivé.
 */
export function graft(chapters, more) {
  const same = (list, title) => list.find(x => normalizeTitle(x.title) === normalizeTitle(title));
  const moves = [];
  const pass = [];
  const fresh = [];
  for (const ch of more) {
    const there = same(chapters, ch.title);
    if (!there) { chapters.splice(usualPlace(chapters, ch.title), 0, ch); fresh.push(ch.id, ...ch.subsections.map(s => s.id)); continue; }
    const free = there.subsections.length || !(there.targetPages > 0) ? [] : ch.subsections.filter(s => s.autoT);
    const given = ch.subsections.reduce((n, s) => n + (free.includes(s) ? 0 : s.targetPages || 0), 0);
    distribute(Math.max(free.length, pages(there.targetPages) - given), free.map(() => 1)).forEach((v, i) => { free[i].targetPages = v; });
    for (const s of ch.subsections) {
      if (same(there.subsections, s.title)) continue;
      const r = add(chapters, { id: s.id, title: s.title, target: s.targetPages }, { in: there.id });
      if (free.includes(s)) find(chapters, s.id).ss.autoT = true;
      moves.push(...r.moves);
      pass.push(...r.pass);
      fresh.push(s.id);
    }
  }
  return fresh.length ? { ...done(moves, pass), fresh } : { ...NO, fresh };
}

/**
 * Un plan collé dans un écrit que l'on fait seul : graft, et deux choses de plus.
 *   Tant que rien n'est écrit, le total choisi ne bouge pas : les parties se le partagent, sauf celles dont le collage donne les pages (typed : true).
 *   Quand tous les titres d'ici s'y retrouvent, c'est son plan, collé de nouveau : il prend la place de l'autre, avec son ordre et les pages
 *   qu'il donne. Ce qui était déjà là garde son identifiant, ses pages et son texte. Avant d'avoir rien écrit, un titre peut aussi avoir
 *   changé d'étage, ou en contenir plusieurs, qu'un premier collage avait mis bout à bout.
 *   ctx  { team(), keeps(id) } : dans un groupe, il s'ajoute et c'est tout ; keeps : cette partie a un texte dans l'éditeur
 * Rend aussi whole : il a pris la place de l'autre.
 */
export function paste(chapters, more, ctx) {
  const typed = more.flatMap(ch => [ch, ...ch.subsections].filter(x => x.typed).map(x => ({ x, ch, n: x === ch ? targetOf(ch) : x.targetPages })));
  for (const l of typed) delete l.x.typed;
  if (ctx.team()) return graft(chapters, more);
  const at = (list, x) => list.findIndex(y => normalizeTitle(y.title) === normalizeTitle(x.title));
  const state = () => JSON.stringify(rows(chapters));
  const [was, before] = [totalOf(chapters), state()];
  const bare = leavesIn(chapters).every(({ x, ch }) => !(x.writtenPages > 0 || x.docKey || ch.docKey || ctx.keeps(x.id)));
  // Chaque titre doit se retrouver sur une ligne à lui, ou en tenir plusieurs à lui seul (tout le plan collé, la première fois, sur une seule ligne)
  const text = ` ${normalizeFull(rows(more).map(r => r.title).join(' '))} `;
  const lines = new Set(rows(more).map(r => normalizeTitle(r.title)));
  const spans = x => rows(more).filter(r => ` ${normalizeFull(x.title)} `.includes(` ${normalizeFull(r.title)} `)).length > 1;
  const there = (list, x) => (bare ? lines.has(normalizeTitle(x.title)) || (text.includes(` ${normalizeTitle(x.title)} `) && spans(x)) : at(list, x) >= 0);
  const had = leavesIn(chapters).map(l => l.x.id);
  const unset = chapters.every(ch => ch.autoT && !ch.subsections.length);                           // personne n'a choisi de longueur : rien à tenir
  const kids = ch => (more[at(more, ch)] || ch).subsections;                                       // ce que le collage met dans ce chapitre
  const whole = chapters.length > 0 && chapters.every(ch => there(more, ch) && ch.subsections.every(s => there(kids(ch), s)));
  const { moves, pass, fresh } = graft(chapters, more);
  if (whole) {
    if (bare) {                                                        // ce qui n'est plus à cette place s'en va : il n'y avait que son titre
      chapters.splice(0, chapters.length, ...chapters.filter(ch => at(more, ch) >= 0));
      for (const ch of chapters) {
        const n = targetOf(ch);
        ch.subsections = ch.subsections.filter(s => at(kids(ch), s) >= 0);
        if (!ch.subsections.length) ch.targetPages = n;
        for (const x of [ch, ...ch.subsections]) x.title = (x === ch ? more[at(more, ch)] : kids(ch)[at(kids(ch), x)]).title;
      }
    }
    chapters.sort((a, b) => at(more, a) - at(more, b));
    for (const ch of chapters) {
      ch.subsections.slice().sort((a, b) => at(kids(ch), a) - at(kids(ch), b))
        .forEach((s, j) => { if (ch.subsections[j] !== s) moves.push(...placeSub(chapters, s.id, ch.id, j).moves); });
    }
  }
  const held = [];
  for (const { x, ch, n } of typed) {
    const to = chapters[at(chapters, ch)];
    const mine = to && x !== ch ? to.subsections[at(to.subsections, x)] : to;
    const isNew = !!mine && fresh.includes(mine.id);
    if (!isNew && !(mine && whole)) continue;
    if (!isNew) setTarget(chapters, mine.id, n);
    held.push(mine.id, ...(mine.subsections || []).map(s => s.id));
  }
  // Le même plan, recollé ou mieux rangé, garde son total. Mais des parties en plus s'y ajoutent : les pages choisies à la main ne bougent pas
  // pour elles, et le message dit le nouveau total
  const more2 = fresh.length > 0 && had.every(id => find(chapters, id));
  if (bare && was > 0 && !unset && !more2) {
    const [given, rest] = [true, false].map(v => leavesIn(chapters).filter(l => held.includes(l.x.id) === v));
    if (rest.length) fitTotal(chapters, Math.max(was, given.reduce((n, l) => n + l.x.targetPages, rest.length)), held);
  }
  return state() === before ? { ...NO, fresh: [], whole: false } : { ...done(moves, pass), fresh, whole };
}

/* ------------------------------------------------------------
   LES PASSAGES EN ATTENTE — le plan a changé, les textes de l'éditeur pas encore
------------------------------------------------------------ */
const clean = m => ({ id: m.id, from: m.from, ...(m.was ? { was: m.was } : {}), ...(m.lead ? { lead: true } : {}), ...(m.but ? { but: m.but } : {}), ...(m.as ? { as: m.as } : {}), ...(m.to ? { to: m.to } : {}),
  ...(m.into ? { into: m.into, p: tenth(m.p) } : {}) });
/**
 * Les parties dont le passage n'a pas encore rejoint sa place dans les textes de l'éditeur : [{ id, from, … }], from étant
 * le texte où il se trouve ('' : la partie vient d'être créée). De A vers B puis de B vers C, le passage est toujours dans A.
 *   was   l'ancien nom de la partie ; lead : ce que son chapitre disait déjà est à elle
 *   but   [{ id, title }] : des parties retirées du plan entre-temps, dont le passage reste dans ce texte quand celui-ci s'en va
 *   as    dans ce texte, son passage est sous le titre de cette autre partie ; to : elle n'est plus au plan, et son passage est dans ce texte-là.
 *         Tous deux pour une ancienne copie, revenue d'un autre appareil (passages.js, strays) : la partie elle-même n'a pas changé de place
 *   into  fusionnée : elle n'est plus au plan, et son passage ira finir celui de cette partie ; p : les pages qu'il apporte (afterMove)
 */
export function follow(list, moves, pass = []) {
  const out = (list || []).filter(x => !x.as || !moves.some(m => m.id === x.id)).map(clean);
  for (const m of moves) {
    const old = out.find(x => x.id === m.id);
    if (m.into) {                                                      // les passages qui devaient finir le sien iront avec lui, à sa suite
      const rest = out.filter(x => x !== old);
      const i = rest.findIndex(x => x.into === m.id);
      rest.splice(i < 0 ? rest.length : i, 0, clean({ ...(old && old.from ? old : m), into: m.into, p: m.p }));
      out.splice(0, out.length, ...rest.map(x => (x.into === m.id ? { ...x, into: m.into } : x)));
    } else if (!old) out.push(clean(m));
    else if (!old.from && m.from) Object.assign(old, clean(m));        // à peine créée, déjà déplacée : ce qu'elle a pu recevoir est dans le chapitre qu'elle quitte
    else if (m.from && m.from !== old.from && !out.some(x => x.id === m.from)) out.push({ id: m.from, from: m.from });      // elle n'a fait qu'y passer : ce chapitre est à recompter, elle a pu y hériter des pages d'une partie retirée
  }
  for (const [a, b] of pass) for (const x of out) if (x.into === a) x.into = b;
  return out;
}

/** Le texte où se trouve aujourd'hui le passage de cette partie : celui de son chapitre, ou celui qu'il n'a pas encore quitté. */
export function homeOf(chapters, moves, id) {
  const m = (moves || []).find(x => x.id === id && !x.as);
  if (m && m.from) return m.from;
  const at = find(chapters, id);
  return at ? at.ch.id : '';
}

/** Les parties dont le passage est dans ce texte : les sous-parties de son chapitre qui y sont déjà, et celles qui ne l'ont pas encore quitté. */
export function partsIn(chapters, moves, textId) {
  const from = new Map((moves || []).filter(m => m.from && !m.as).map(m => [m.id, m]));
  const ch = chapters.find(c => c.id === textId);
  const here = ch ? ch.subsections.filter(s => !from.has(s.id) || from.get(s.id).from === textId) : [];
  const gone = [...from.values()].filter(m => m.from === textId && m.id !== textId && !here.some(s => s.id === m.id))
    .map(m => { const at = find(chapters, m.id); return at && { ...(at.ss || at.ch), was: m.was || (at.ss || at.ch).was }; }).filter(Boolean);
  return [...here, ...gone];
}

/* ------------------------------------------------------------
   D'OÙ VIENNENT SES PAGES — quand la personne compte ce qu'elle écrit dans l'éditeur

   writer.own  { texte : ses pages sont comptées d'après lui, oui ou non } ; writer.off  { partie : pages écrites ailleurs,
   qui s'ajoutent à celles de son texte }. Un passage qui change de texte ne doit ni perdre de pages, ni les compter deux fois.
------------------------------------------------------------ */
/**
 * Avant que le passage d'une partie rejoigne un autre texte. À enregistrer avant de toucher aux textes : si la page se
 * ferme au milieu, les comptes restent justes. bare : rien n'est encore écrit dans le texte où il va.
 * Renvoie vrai si quelque chose a changé.
 */
export function beforeMove(chapters, writer, move, bare) {
  const at = find(chapters, move.into || move.id);
  if (!at || !move.from || move.from === at.ch.id) return false;
  const { own, off } = writer;
  const to = at.ch.id;
  const was = JSON.stringify([own, off]);
  const counted = own[move.from] === true;                            // ses pages viennent de son texte ; sinon, elles sont notées à la main
  const asked = typeof own[to] === 'boolean';
  if (move.into) {
    // Le texte où il arrive est encore vide : il comptera, ou non, comme le sien
    if (!asked && bare && typeof own[move.from] === 'boolean') {
      own[to] = counted;
      if (counted) for (const p of at.ss ? partsIn(chapters, writer.moves, to) : [at.ch]) off[p.id] = tenth(p.writtenPages);
    }
    return JSON.stringify([own, off]) !== was;
  }
  if (!asked && !at.ss && typeof own[move.from] === 'boolean') own[to] = own[move.from];
  if (!asked && at.ss && counted && bare) {
    // Le texte du chapitre commence avec ce passage : les pages déjà notées sur ses autres parties ont été écrites ailleurs
    own[to] = true;
    for (const p of partsIn(chapters, writer.moves, to)) if (p.id !== move.id) off[p.id] = tenth(p.writtenPages);
  }
  const leaf = at.ss || (at.ch.subsections.length ? null : at.ch);
  if (leaf && !counted && own[to] === true) off[leaf.id] = tenth(leaf.writtenPages);
  return JSON.stringify([own, off]) !== was;
}
/** Son passage est arrivé dans le texte to, et mesure tant de pages. Ce qui était noté à la main au-delà de son texte reste acquis. */
export function afterMove(chapters, writer, move, size, to = (find(chapters, move.into || move.id) || { ch: {} }).ch.id) {
  const at = find(chapters, move.into || move.id);
  if (!at || !move.from || move.from === to) return;
  const leaf = at.ss || (at.ch.subsections.length ? null : at.ch);
  if (!leaf) return;
  const { own, off } = writer;
  if (own[to] !== true) { if (off[leaf.id]) off[leaf.id] = 0; }      // le texte où elle arrive n'est pas compté : toutes ses pages sont notées à la main
  else if (move.into) off[leaf.id] = Math.max(0, tenth((off[leaf.id] || 0) - Math.min(move.p || 0, size)));      // son texte les compte, maintenant
  else if (own[move.from] !== true) off[leaf.id] = Math.max(0, tenth((leaf.writtenPages || 0) - size));
}

/**
 * Les pages de cette partie sont-elles comptées d'après un texte de l'éditeur ? Celui où se trouve aujourd'hui son passage,
 * même quand le chapitre où il va n'a pas encore reçu le sien.
 */
export function counted(chapters, writer, id) {
  if (writer.on !== true) return false;
  let text = homeOf(chapters, writer.moves, id);
  for (let i = 0; i < 9; i++) {
    const m = writer.moves.find(x => x.id === text && x.from && x.from !== text);
    if (!m) break;
    text = m.from;
  }
  return writer.own[text] === true;
}

/**
 * Qui garde le passage d'une partie retirée du plan : sa voisine dans le texte où il est (celle d'avant, comme le fera l'éditeur) ;
 * à défaut la première de ce chapitre, dont le passage est encore en route vers ce texte, ou le chapitre lui-même s'il n'en a plus.
 */
function heirOf(chapters, writer, id) {
  const home = homeOf(chapters, writer.moves, id);
  const list = partsIn(chapters, writer.moves, home);
  const i = list.findIndex(p => p.id === id);
  const near = list[i - 1] || list[i + 1];
  const at = find(chapters, near ? near.id : home);
  return at && (at.ss || at.ch.subsections.find(s => s.id !== id) || at.ch);
}

/** Ces parties sortent du plan : les passages qui attendent de quitter le même texte n'emporteront pas les leurs. heir : celle qui les garde, elle, part avec. */
function leave(chapters, writer, parts, heir) {
  const home = new Map(parts.map(p => [p.id, homeOf(chapters, writer.moves, p.id)]));
  writer.moves = writer.moves.map(m => {
    const but = m.from && !(heir && heir.id === m.id) ? parts.filter(p => p.id !== m.id && home.get(p.id) === m.from).map(p => ({ id: p.id, title: p.title })) : [];
    return but.length ? { ...m, but: [...(m.but || []), ...but] } : m;
  });
}

/** Cette partie reprend les pages d'une autre : elle retient son identifiant (ex), pour que les journées passées sachent où elles sont allées (core.js, partNow). */
function took(heir, x) {
  heir.ex = [...new Set([...(heir.ex || []), ...[x, ...(x.subsections || [])].flatMap(p => [...(p.ex || []), p.id])])].slice(-200);
}

/**
 * Retire une partie du plan. Le texte écrit sous son titre reste dans l'éditeur : ses pages vont à la partie qui le garde.
 * La dernière sous-partie d'un chapitre lui rend tout : il redevient une seule partie, avec ses chiffres.
 * Rend aussi heir : la partie qui reçoit ses pages, ou null ; lost : les pages qui quittent le total.
 */
export function remove(chapters, writer, id) {
  const at = find(chapters, id);
  if (!at) return { ...NO, heir: null, lost: 0 };
  const { ch, ss } = at;
  const { off } = writer;
  let lost = 0;
  // Un chapitre retiré avec des morceaux dont le passage est encore dans un autre texte : c'est là-bas qu'ils restent, et comptent
  if (!ss) for (const s of [...ch.subsections]) if (homeOf(chapters, writer.moves, s.id) !== id && counted(chapters, writer, s.id)) lost += remove(chapters, writer, s.id).lost;
  const x = ss || ch;
  const had = ss ? tenth(ss.writtenPages) : writtenOf(ch);
  const home = homeOf(chapters, writer.moves, id);
  const text = counted(chapters, writer, id);
  const last = !!ss && ch.subsections.length === 1;
  let heir = text && home !== id && !(last && home === ch.id) ? heirOf(chapters, writer, id) : null;
  leave(chapters, writer, ss ? [ss] : home === id ? ch.subsections : [ch, ...ch.subsections], heir);
  if (ss) ch.subsections.splice(at.j, 1); else chapters.splice(at.i, 1);
  if (last) {
    ch.targetPages = Math.max(ch.targetPages || 0, ss.targetPages || 0);
    ch.writtenPages = 0;
    if (off[ch.id]) off[ch.id] = 0;
    // Qui s'en charge et pour quand aussi ; « c'est écrit », seulement avec ses pages
    const told = charge(ss, ch);
    settle(ch, [{}]);
    for (const keys of heir ? CHARGE.slice(0, 2) : CHARGE) if (speaks(told, keys[0])) put(ch, keys, told);
    if (!heir) heir = ch;
  }
  if (heir) {
    took(heir, x);
    heir.writtenPages = tenth((heir.writtenPages || 0) + had);
    // Celles que son texte ne contient pas restent « écrites ailleurs », sinon l'éditeur les effacerait en le mesurant
    const apart = text && (heir !== ch || home === ch.id) ? tenth(off[x.id]) : had;
    if (apart && counted(chapters, writer, heir.id)) off[heir.id] = tenth((off[heir.id] || 0) + apart);
  } else lost += had;
  if (off[x.id]) off[x.id] = 0;                                      // zéro plutôt qu'effacer : l'enregistrement en fusion garderait l'ancienne valeur dans le compte
  // Ce qui devait finir son passage suit ses pages ; sans personne pour les recevoir, chaque texte reste où il est
  writer.moves = writer.moves.map(m => (m.into === id && heir ? { ...m, into: heir.id } : m)).filter(m => find(chapters, m.into || m.id));
  return { ...done(), heir, lost: tenth(lost) };
}

/** Celle à qui cette partie peut se joindre : celle qui la précède, au même niveau, si aucune des deux n'est découpée ni lue dans un document ; sinon null. */
export function mate(chapters, id) {
  const at = find(chapters, id);
  const p = at && (at.ss ? at.ch.subsections[at.j - 1] : chapters[at.i - 1]);
  return p && [p, at.ss || at.ch].every(x => !x.docFile && !(x.subsections && x.subsections.length)) ? p : null;
}

/**
 * Fusionne une partie avec celle qui la précède (mate) : pages prévues et pages écrites s'ajoutent, et son passage ira finir
 * l'autre, sans garder de titre. Rend aussi into : celle qui reçoit.
 * Dans un écrit de groupe, qui s'en chargeait s'en charge ensemble, pour la plus proche des deux dates ; elle n'est écrite que si les deux
 * l'étaient, et relue de même. Si une seule l'était, on ne prévoit pour elle que les pages qu'elle a : le total ne bouge pas.
 */
export function merge(chapters, writer, id) {
  const into = mate(chapters, id);
  if (!into) return { ...NO, into: null };
  const at = find(chapters, id);
  const x = at.ss || at.ch;
  const { off, moves } = writer;
  const had = tenth(x.writtenPages);
  const from = homeOf(chapters, moves, id);
  const apart = counted(chapters, writer, id) ? tenth(off[id]) : 0;    // écrites ailleurs que dans son texte : elles le restent
  const near = from === homeOf(chapters, moves, into.id);              // les deux passages sont déjà dans le même texte, qui les mesure ensemble
  // Sinon, celui qui la reçoit ne dit pas encore ces pages : elles comptent « ailleurs » jusqu'à ce que son passage arrive
  if (counted(chapters, writer, into.id)) off[into.id] = tenth((off[into.id] || 0) + (near ? apart : had));
  if (off[id]) off[id] = 0;
  took(into, x);
  const [a, b] = [into, x].map(p => charge(p, at.ss ? at.ch : null));
  const both = !!a.reviewBy && !!b.reviewBy;
  const plan = (p, told) => (told.reviewBy && !both ? tenth(p.writtenPages) : p.targetPages || 0);
  into.targetPages = planned(plan(into, a) + plan(x, b));
  into.writtenPages = tenth((into.writtenPages || 0) + had);
  delete into.autoT;
  const c = pool(a, b);
  for (const keys of CHARGE) {
    if (keys.every(k => String(c[k]) === String(a[k]))) continue;      // rien de changé : ce que le chapitre dit pour elle, il continue de le dire
    for (const k of keys) delete into[k];
    put(into, keys, c);
  }
  if (at.ss) at.ch.subsections.splice(at.j, 1); else chapters.splice(at.i, 1);
  return { ...done([{ ...leaves(x, from), into: into.id, p: near ? 0 : tenth(had - apart) }]), into };
}
