/* ============================================================
   PASSAGES — quand le plan change, le texte suit

   Dans le texte d'un chapitre, chaque sous-partie du plan est un titre de premier niveau et ce qui le suit. Déplacer une
   sous-partie vers un autre chapitre, en faire un chapitre, ou l'inverse, déplace donc un passage d'un texte à un autre.
   Ici, rien que des fonctions sur des textes enregistrés (l'arbre JSON) : elles en rendent de nouveaux, sans toucher aux
   anciens. Refaire un déplacement déjà fait ne change rien : un appareil peut s'arrêter au milieu, ou deux s'y mettre
   ensemble, sans qu'un passage se perde ni se retrouve en double. write.js les enregistre.
============================================================ */

import { meetHeads, paras, plain, skeleton, printsOf, imagesOf, count } from './paper.js';
import { find, partsIn, rows } from './plan.js';
import * as Texts from './texts.js';       // en bloc : une page restée à la version d'avant doit pouvoir lire ce fichier, et se recharger (write.js)

const isHead = n => !!n && n.type === 'heading' && !!n.attrs && n.attrs.level === 1;
/** Le titre d'une partie, de n'importe quel niveau : il porte son identifiant, même quand elle n'est plus au plan. */
const isMark = n => !!n && n.type === 'heading' && !!n.attrs && !!n.attrs.id;
const isBlank = n => n.type === 'paragraph' && !(n.content && n.content.length);
/** Quelque chose y est écrit, au-delà des titres des parties. */
const said = blocks => blocks.some(n => !isBlank(n) && !isMark(n));
const blank = () => ({ type: 'paragraph', attrs: { align: null } });
const docOf = content => ({ type: 'doc', content: content.length ? content : [blank()] });
const heading = (id, title) => ({ type: 'heading', attrs: { level: 1, id, align: null }, content: title ? [{ type: 'text', text: title }] : [] });
const notesIn = n => (n.content || []).filter(c => c.type === 'footnote');
/** Les mêmes blocs dans le même ordre. L'identifiant d'un titre ne compte pas : le texte le reçoit de toute façon à son ouverture. */
const alike = (a, b) => { const key = l => JSON.stringify(l.map(n => (n.type === 'heading' ? { ...n, attrs: { ...n.attrs, id: null } } : n))); return key(a) === key(b); };
/** Un texte où rien n'est écrit : un paragraphe vide, et c'est tout. */
export const isEmptyDoc = doc => !doc || !(doc.content || []).some(n => !isBlank(n));
/** Les parties du plan dont ce texte porte les titres, d'après leur identifiant ; et own, le sien, s'il n'est pas vide : il est le passage de son chapitre. */
export const idsIn = (doc, own = '') => [...(own && !isEmptyDoc(doc) ? [own] : []), ...((doc && doc.content) || []).filter(isMark).map(n => n.attrs.id)];

/** Les titres d'un texte reliés à des parties du plan : [{ at, id, title }], dans l'ordre du texte ; title : son nouveau nom, s'il a changé au plan. */
function linked(content, parts) {
  const ids = new Set(parts.map(p => p.id));
  const at = content.map((n, i) => (isHead(n) || (isMark(n) && ids.has(n.attrs.id)) ? i : -1)).filter(i => i >= 0);
  const met = meetHeads(at.map(i => ({ title: plain(content[i])[0].trim(), id: content[i].attrs.id || '' })), parts);
  return at.map((i, k) => ({ at: i, ...met[k] })).filter(h => h.id);
}

/** Ce texte, où chaque titre dit de quelle partie il est : un texte enregistré avant d'avoir rencontré le plan ne les connaît qu'à leur nom. */
export function marked(doc, parts) {
  if (isEmptyDoc(doc)) return doc;
  const met = new Map(linked(doc.content, parts).filter(h => doc.content[h.at].attrs.id !== h.id).map(h => [h.at, h.id]));
  return met.size ? { ...doc, content: doc.content.map((n, i) => (met.has(i) ? { ...n, attrs: { ...n.attrs, id: met.get(i) } } : n)) } : doc;
}

/** Les titres d'un passage descendent d'un cran quand il en reçoit un au-dessus d'eux (1), ou remontent quand il le perd (-1). */
function shift(blocks, by) {
  const top = Math.min(...blocks.filter(n => n.type === 'heading').map(n => n.attrs.level));       // Infinity : aucun titre
  if (by > 0 ? top !== 1 : top < 2 || top > 3) return blocks;
  return blocks.map(n => (n.type === 'heading' ? { ...n, attrs: { ...n.attrs, level: Math.min(3, Math.max(1, n.attrs.level + by)) } } : n));
}

/** Où finit le passage du titre k : au titre d'une autre partie ; s'il était passé sous celui d'une autre, au prochain du même niveau. */
function endOf(content, heads, k) {
  const { at } = heads[k];
  const { level } = content[at].attrs;
  const near = level > 1 ? content.findIndex((n, i) => i > at && n.type === 'heading' && n.attrs.level <= level) : -1;
  return Math.min(k + 1 < heads.length ? heads[k + 1].at : content.length, near < 0 ? content.length : near);
}

/** Un passage, morceau par morceau : ce qu'il dit, puis ce que disent les parties retirées du plan qui l'accompagnent, chacune sous son titre. */
function pieces(blocks) {
  const out = [{ id: '', head: [], body: [] }];
  for (const n of blocks) { if (isMark(n)) out.push({ id: n.attrs.id, head: [n], body: [] }); else out[out.length - 1].body.push(n); }
  return out;
}

/**
 * Détache le passage d'une partie : { head : son titre, ou null ; blocks : ce qu'il y a dessous ; rest : le texte sans lui }.
 * lead : ce que le texte dit avant son premier titre est à elle aussi. Null : rien n'est à elle ici.
 * Ce qui vient d'une partie retirée du plan suit ce qu'elle dit elle-même, pour qu'aucun texte ne change de titre.
 */
function take(content, parts, id, lead) {
  const heads = linked(content, parts);
  const first = heads.length ? heads[0].at : content.length;
  const intro = lead && content.slice(0, first).some(n => !isBlank(n)) ? content.slice(0, first) : [];
  const k = heads.findIndex(h => h.id === id);
  if (k < 0 && !intro.length) return null;
  const from = k < 0 ? first : heads[k].at;
  const level = k < 0 ? 1 : content[from].attrs.level;
  const to = k < 0 ? first : endOf(content, heads, k);
  let head = null;
  if (k >= 0) {
    const n = content[from];
    head = { ...n, attrs: { ...n.attrs, id, level: 1 }, ...(heads[k].title ? { content: [{ type: 'text', text: heads[k].title }, ...notesIn(n)] } : {}) };
  }
  const [before, ...gone] = pieces(shift(intro, 1));
  const under = content.slice(head ? from + 1 : from, to);
  const [mine, ...more] = pieces(level > 1 ? shift(under, -1) : under);
  const blocks = [...before.body, ...mine.body, ...[...gone, ...more].flatMap(p => [...p.head, ...p.body])];
  return { head, blocks, rest: [...content.slice(lead ? first : 0, from), ...content.slice(to)] };
}

/** Les parties dont le passage est dans ce texte ; celles qui ont fusionné sans l'avoir encore quitté y ont toujours leur titre. */
const held = (chapters, moves, textId) => [...partsIn(chapters, moves, textId), ...moves.filter(m => m.into && m.from === textId && m.id !== textId).map(m => ({ id: m.id, title: m.was || '' }))];

/** Ces parties, et les autres du plan dont ce texte porte le titre avec leur identifiant (une copie revenue d'un autre appareil) : elles aussi bornent les passages. */
function bounds(chapters, doc, parts) {
  const ids = new Set(isEmptyDoc(doc) ? [] : idsIn(doc));
  return ids.size ? [...parts, ...rows(chapters).filter(r => ids.has(r.id) && !parts.some(p => p.id === r.id))] : parts;
}

/** Pose un passage devant la première des parties qui le suivent au plan et qui est déjà à sa place dans ce texte ; sinon à la fin. */
function put(content, parts, subs, id, blocks, wait) {
  const after = new Set(subs.slice(subs.findIndex(s => s.id === id) + 1).filter(s => !wait.has(s.id)).map(s => s.id));
  const next = linked(content, parts).find(h => after.has(h.id) && isHead(content[h.at]));
  const at = next ? next.at : content.length;
  return [...content.slice(0, at), ...blocks, ...content.slice(at)];
}

/** Ce que dit ce passage, en mots (all), et ce qui en est déjà dans cet autre (met). */
function within(blocks, other) {
  const a = docOf(blocks);
  const b = docOf(other);
  const p = printsOf(a);
  const has = new Set(printsOf(b).h);
  const pics = new Set(imagesOf(b));
  let all = 0;
  let met = 0;
  p.h.forEach((h, i) => { all += p.w[i]; if (has.has(h)) met += p.w[i]; });
  for (const id of imagesOf(a)) { all += 20; if (pics.has(id)) met += 20; }
  return { all, met };
}
/** Le même passage, écrit sur deux appareils : l'un dit au moins la moitié de l'autre. */
const twin = (a, b) => { const x = within(a, b); const y = within(b, a); return x.met * 2 >= x.all || y.met * 2 >= y.all; };
/** Ses phrases mot pour mot, et ses images. */
function phrases(blocks) {
  const doc = docOf(blocks);
  const said = paras(doc).flatMap(p => { const [text, notes] = plain(p.node); return [text, ...notes]; });
  return [...imagesOf(doc), ...said.flatMap(t => t.replace(/([.!?…;:])\s+/g, '$1\n').split(/\n+/)).map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean)];
}
/** Tout ce que dit ce passage est dans cet autre : le jeter ne perdrait rien. La dernière phrase a pu y être finie. */
function covered(blocks, other) {
  const left = phrases(other);
  return phrases(blocks).every(s => {
    const i = left.includes(s) ? left.indexOf(s) : left.findIndex(x => x.startsWith(s));
    if (i >= 0) left.splice(i, 1);
    return i >= 0;
  });
}
/**
 * Ce qui arrive rejoint ce qui est déjà là : à la place d'un passage vide, ou devant (first) ou derrière lui. Si c'est le même
 * passage, écrit sur deux appareils, un seul reste, le plus long. Renvoie [ce qui reste, l'autre s'il disait encore autre chose].
 */
function join(blocks, there, first) {
  if (!there.some(n => !isBlank(n))) return [blocks];
  if (!blocks.some(n => !isBlank(n))) return [there];
  const come = pieces(blocks);
  const stay = pieces(there);
  if (come.length + stay.length > 2) {                               // chaque morceau rejoint le sien, ou celui qui dit déjà la même chose sous un autre titre
    const mate = q => stay.find(p => p.id === q.id && (q.id || said(p.body))) || (said(q.body) && stay.find(p => said(p.body) && twin(q.body, p.body))) || stay.find(p => p.id === q.id);
    const pairs = new Map(come.map(q => [mate(q) || q, q]));
    const met = new Set(stay.map(p => pairs.get(p)));
    const both = stay.map(p => { const q = pairs.get(p); return { head: p.head, got: q ? join(p.id && !q.id ? shift(q.body, 1) : q.body, p.body, first) : [p.body] }; });
    const more = come.filter(q => !met.has(q) && !covered(q.body, there)).flatMap(q => [...q.head, ...q.body]);
    const all = i => [...both.flatMap(p => [...p.head, ...(p.got[i] || p.got[0])]), ...more];
    return both.some(p => p.got[1]) ? [all(0), all(1)] : [all(0)];
  }
  if (!twin(blocks, there)) return [first ? [...blocks, ...there] : [...there, ...blocks]];
  const [kept, other] = within(blocks, there).all > within(there, blocks).all ? [blocks, there] : [there, blocks];
  return covered(other, kept) ? [kept] : [kept, other];
}

/** Où va ce passage : la place de sa partie au plan, ou de celle avec qui elle a fusionné ; si elle n'y est plus, le texte où elle a le sien (move.to, voir strays). Null : nulle part, il reste où il est. */
const placeOf = (chapters, move) => find(chapters, move.into || move.id) || (move.to ? { ch: { id: move.to, subsections: [] }, ss: null } : null);

/**
 * Ce passage doit-il en laisser passer un autre ? Oui tant que le texte d'où il part, ou celui où il va, n'est pas lui-même
 * arrivé ; et un chapitre entier attend que les parties qui l'ont quitté en soient sorties. Fusionné avec une autre partie,
 * il attend qu'elle soit à sa place, et ceux qui la rejoignent aussi passent dans l'ordre.
 */
export function waits(chapters, moves, move) {
  const at = placeOf(chapters, move);
  if (!at) return false;
  const late = id => moves.some(o => o.id === id && o !== move && !o.as && o.from && o.from !== o.id);
  if (move.into && moves.some((o, i) => !o.as && (o.id === move.into || (o.into === move.into && i < moves.findIndex(x => x.id === move.id && x.into))))) return true;
  return late(move.from) || late(at.ch.id) || (move.from === (move.as || move.id) && at.ch.id !== move.from && moves.some(o => o !== move && o.from === move.from));
}

/** Sans les lignes vides de la fin ; ni, avec both, celles du début. */
function trim(blocks, both = false) {
  let z = blocks.length;
  while (z > 0 && isBlank(blocks[z - 1])) z--;
  let a = 0;
  while (both && a < z && isBlank(blocks[a])) a++;
  return blocks.slice(a, z);
}
/**
 * Le passage d'une partie fusionnée finit celui qui le reçoit (move.into), sans son titre. Mêmes données et même réponse que
 * settle, avec en plus blocks : ce qui est arrivé. Rien n'est comparé : deux scènes qui se ressemblent restent toutes les deux.
 */
function blend(chapters, moves, move, text) {
  const { id, from, into } = move;
  const at = find(chapters, into);
  const src = at && from ? text(from) : null;
  const got = isEmptyDoc(src) ? null : from === id ? { head: null, blocks: src.content, rest: [] }
    : take(src.content, bounds(chapters, src, [...held(chapters, moves, from), ...(move.but || [])]), id, !!move.lead);
  if (!got) return { texts: [], found: false };
  const to = at.ch.id;
  const far = from !== to;
  const base = !far ? got.rest : isEmptyDoc(text(to)) ? [] : text(to).content;
  const notes = got.head ? notesIn(got.head) : [];                     // une note posée sur son titre lui survit
  const by = (at.ss ? 1 : 0) - (from === id ? 0 : 1);                  // ses intertitres prennent le niveau de là où ils arrivent
  const mine = trim([...(notes.length ? [{ ...blank(), content: notes }] : []), ...(by ? shift(got.blocks, by) : got.blocks)], true);
  const add = (a, b) => {
    const there = trim(base.slice(a, b));
    // Un autre appareil l'y a déjà mis, sans avoir pu vider le texte d'où il vient : il n'y entre pas deux fois
    const twice = far && mine.length > 0 && alike(there.slice(-mine.length), mine);
    return twice || !mine.length ? base : [...base.slice(0, a), ...there, ...mine, ...base.slice(b)];
  };
  const heads = at.ss ? linked(base, bounds(chapters, docOf(base), held(chapters, moves, to))) : [];
  const k = heads.findIndex(h => h.id === into);
  let dest;
  if (!at.ss || (base.length && !heads.length && at.j === 0)) dest = add(0, base.length);
  else if (k >= 0) dest = add(heads[k].at + 1, endOf(base, heads, k));
  else {                                                               // celle qui le reçoit n'a pas encore son titre dans ce texte : elle y entre avec lui
    const via = { id: into, from: '~' };
    const doc = docOf([heading(into, at.ss.title), ...(mine.length ? mine : [blank()])]);
    const t = settle(chapters, [via, ...moves.filter(m => m !== move && m.id !== into)], via, x => (x === '~' ? doc : x === to ? docOf(base) : text(x))).texts.find(x => x.id === to);
    dest = t ? t.doc.content : base;
  }
  const along = got.blocks.filter(n => isMark(n) && n.attrs.id !== id && !find(chapters, n.attrs.id)).map(n => n.attrs.id);
  const texts = far ? [{ id: to, doc: docOf(dest) }, { id: from, doc: docOf(got.rest) }] : alike(dest, src.content) ? [] : [{ id: to, doc: docOf(dest) }];
  return { texts, found: true, said: said(mine), blocks: mine, ...(along.length ? { along } : {}) };
}

/**
 * Une partie rejoint, dans les textes, la place que le plan lui donne.
 *   chapters  le plan ; moves : tous les passages en attente (plan.js, follow) ; move : celui-ci
 *   text(id)  le texte d'un chapitre, ou null
 * Renvoie { texts : les textes à enregistrer, [{ id, doc }], celui qui reçoit avant celui qui donne ; found : son passage a été retrouvé ;
 * said : il n'est pas vide ; along : les parties retirées du plan dont le passage l'accompagne ;
 * spare : celui qui reçoit, avec l'autre copie du passage, quand deux appareils y ont écrit chacun de leur côté }.
 */
export function settle(chapters, moves, move, text) {
  if (move.into) return blend(chapters, moves, move, text);
  const none = { texts: [], found: false };
  const { id, from } = move;
  const name = move.as || id;                                        // le titre sous lequel il est dans le texte d'où il vient
  const at = placeOf(chapters, move);
  if (!at) return none;                                              // retirée du plan entre-temps : son passage reste où il est
  const to = at.ch.id;
  const src = from ? text(from) : null;
  const there = to === from ? src : text(to);
  const was = isEmptyDoc(there) ? [] : there.content;
  const wait = new Set(moves.filter(m => m.id !== id && !m.as).map(m => m.id));

  let got = null;
  if (!isEmptyDoc(src)) {
    const parts = bounds(chapters, src, [...held(chapters, moves, from), ...(move.but || []), ...(find(chapters, name) ? [] : [{ id: name, title: '' }])]);
    if (from === name) {
      if (to === from) return { texts: [], found: true, said: true };        // redevenue le chapitre qu'elle était
      got = { head: null, blocks: at.ss ? shift(src.content, 1) : src.content, rest: [] };
    } else got = take(src.content, parts, name, !!move.lead && (from !== to || !linked(src.content, parts).some(h => h.id === name)));
    if (got && got.head && move.as) got.head = { ...heading(id, at.ss ? at.ss.title : ''), content: [...heading(id, at.ss ? at.ss.title : '').content, ...notesIn(got.head)] };
  }
  const base = got && move.as && from === to ? got.rest : was;       // ce que dit déjà le texte où il arrive
  const out = (dest, spare = null) => {
    const far = got && from !== to;                                  // celui qui reçoit en est, même s'il disait déjà tout : il doit retenir que ce passage y est arrivé
    const texts = alike(dest, was) && !far ? [] : [{ id: to, doc: docOf(dest) }];
    if (far) texts.push({ id: from, doc: docOf(got.rest) });
    const along = got ? got.blocks.filter(n => isMark(n) && n.attrs.id !== id && !find(chapters, n.attrs.id)).map(n => n.attrs.id) : [];
    return { texts, found: !!got, said: !!got && said(got.blocks), ...(along.length ? { along } : {}), ...(spare ? { spare: docOf(spare) } : {}) };
  };

  if (!find(chapters, id)) {                                         // retirée du plan, elle garde son titre dans le texte où elle est
    if (!got || (from === to && !move.as)) return { ...none, found: !!got, said: !!got && said(got.blocks) };
    const k = base.findIndex(n => isMark(n) && n.attrs.id === id);
    if (k < 0) return out([...base, got.head || heading(id, move.was || ''), ...got.blocks]);
    const next = base.findIndex((n, i) => i > k && (isMark(n) || (n.type === 'heading' && base[k].attrs.level > 1 && n.attrs.level <= base[k].attrs.level)));
    const end = next < 0 ? base.length : next;
    return out(...join(got.blocks, base.slice(k + 1, end), false).map(x => [...base.slice(0, k + 1), ...x, ...base.slice(end)]));
  }
  if (!at.ss) {                                                      // elle est un chapitre : son passage en est le texte, et son titre celui du chapitre
    if (!got) return none;
    const notes = got.head ? notesIn(got.head) : [];
    return out(...join([...(notes.length ? [{ ...blank(), content: notes }] : []), ...(from === name ? got.blocks : shift(got.blocks, -1))], base, true));
  }

  const me = { ...at.ss, was: move.was || at.ss.was };
  const parts = held(chapters, moves, to);
  const all = parts.some(p => p.id === id) ? parts : [...parts, me];
  // Celles qui y sont chez elles : ni celles qui doivent encore en partir, ni celles qu'on vient de créer (leur titre viendra à son tour)
  const own = parts.filter(p => at.ch.subsections.some(x => x.id === p.id) && !moves.some(m => m.id === p.id && !m.from));
  const blocks = got && got.blocks.length ? got.blocks : [blank()];
  const mine = [(got && got.head) || heading(id, at.ss.title), ...blocks];
  if (from === to && !move.as) return got ? out(put(got.rest, parts, at.ch.subsections, id, mine, wait)) : none;
  if (!base.length) return got ? out(put(own.length ? skeleton(own).content : [], parts, at.ch.subsections, id, mine, wait)) : none;

  const heads = linked(base, bounds(chapters, docOf(base), all));
  const k = heads.findIndex(h => h.id === id);
  if (k >= 0) {                                                      // son titre est déjà là : son passage aussi, ou bien il l'y rejoint
    if (!got) return none;
    const a = heads[k].at + 1;
    const b = k + 1 < heads.length ? heads[k + 1].at : base.length;
    return out(...join(blocks, base.slice(a, b), false).map(x => [...base.slice(0, a), ...x, ...base.slice(b)]));
  }
  if (!heads.length) {
    if (!got) return none;                                           // un texte sans aucun titre du plan : une partie de plus n'y change rien
    // Ce qui y est déjà écrit appartient à la première de ses parties : elle prend son titre, pour ne pas se fondre dans ce qui arrive
    const first = own.find(p => !wait.has(p.id)) || own[0];
    return out(put(first ? [heading(first.id, first.title), ...shift(base, 1)] : base, all, at.ch.subsections, id, mine, wait));
  }
  return out(put(base, all, at.ch.subsections, id, mine, wait));
}

/**
 * Un passage que plus aucun texte ne contient revient à sa place au plan, d'après old, une version écartée du texte from. Ce qui le
 * suivait sous un titre que le plan ignore revient aussi, sauf si un autre texte (all) le dit déjà, ou s'il revient de son côté (own).
 *   move  comme dans la liste d'attente ; back : { from, doc : old } ; text(id) ; all : tous les textes ; own : les parties qui reviennent aussi, Map(partie → le texte où elle va)
 * Renvoie { id : le texte où il revient, doc }, ou null s'il n'y est pas non plus.
 */
export function regain(chapters, { id, as, to }, { from, doc: old }, text, all = [], own = new Map()) {
  const at = placeOf(chapters, { id, to });
  if (!at || isEmptyDoc(old)) return null;
  const name = as || id;
  const got = name === from ? { head: null, blocks: old.content } : take(old.content, bounds(chapters, old, find(chapters, name) ? [] : [{ id: name, title: '' }]), name, false);
  if (!got) return null;
  const [mine, ...more] = pieces(got.blocks);
  const free = more.filter(p => {
    const its = find(chapters, p.id);
    return !(its && (at.ss || its.ch.id !== at.ch.id)) && (!own.has(p.id) || own.get(p.id) === at.ch.id) && !all.some(d => !isEmptyDoc(d) && covered(p.body, d.content));
  });
  const doc = docOf([...(got.head ? [got.head] : []), ...mine.body, ...free.flatMap(p => [...p.head, ...p.body])]);
  if (id === from && at.ch.id === id) return { id, doc };
  const move = { id, from: name === from ? name : '~', ...(as ? { as } : {}), ...(to ? { to } : {}) };       // '~' : un texte qui ne contient que lui
  return settle(chapters, [move, ...[...own.keys()].map(x => ({ id: x, from: '~' }))], move, x => (x === move.from ? doc : text(x))).texts.find(t => t.id !== move.from) || null;
}

/** Ce que dit le passage d'une partie dans le texte home : { words, some } ; some : quelque chose y est, même une image seule. */
export function sizeOf(chapters, moves, doc, home, id) {
  const got = isEmptyDoc(doc) ? null : id === home ? { blocks: doc.content } : take(doc.content, bounds(chapters, doc, held(chapters, moves, home)), id, false);
  const blocks = got ? got.blocks.filter(n => !isMark(n)) : [];
  return { words: count(docOf(blocks)).words, some: said(blocks) };
}

/** Le passage que désigne le titre de cette partie dans un texte : { all : ses blocs ; said : quelque chose y est écrit ; rest : le texte sans lui }, ou null. */
export function apart(doc, id) {
  const content = isEmptyDoc(doc) ? [] : doc.content;
  const got = take(content, content.filter(isMark).map(n => ({ id: n.attrs.id, title: plain(n)[0].trim() })), id, false);
  return got && { all: [got.head, ...got.blocks], said: got.blocks.some(n => !isBlank(n)), rest: docOf(got.rest) };
}
/**
 * Tout le passage d'une partie dans ce texte (from), avec ce qui l'accompagne sous le titre de parties que le plan ignore ; null : il n'y est pas.
 * Un chapitre entier (id est from) : tout, sauf les parties que le plan range ailleurs, avec celles qui sont arrivées ici en les accompagnant (guest).
 */
function told(chapters, doc, from, id, guest = () => false) {
  if (isEmptyDoc(doc)) return null;
  if (id === from) {
    let mine = true;
    return pieces(doc.content).filter(p => {
      const its = p.id && find(chapters, p.id);
      if (its) mine = its.ch.id === from; else if (p.id && !guest(p.id)) mine = true;
      return mine;
    }).flatMap(p => [...p.head, ...p.body]);
  }
  const got = take(doc.content, bounds(chapters, doc, [{ id, title: '' }]), id, false);
  return got && got.blocks;
}
/** Le même : écrit (true), vide (false), ou pas là (null). */
export function says(chapters, doc, from, id) {
  const blocks = told(chapters, doc, from, id);
  return blocks && said(blocks);
}
/** Tout ce qu'il dit lui-même, l'un de ces textes le dit déjà, sous un autre titre : le remettre le doublerait. */
export function echoed(chapters, doc, from, id, docs) {
  const mine = pieces(told(chapters, doc, from, id) || [])[0].body;
  return said(mine) && docs.some(d => !isEmptyDoc(d) && covered(mine, d.content));
}

/**
 * Un téléphone resté hors ligne renvoie son texte, et souvent son plan, par-dessus les nôtres, sans savoir qu'un passage avait
 * changé de texte. Chaque texte dit lesquels il a vus passer (mv, dans texts.js) : de là, ceux qu'il faut remettre en place.
 *   writer  { moves, own, off } ; texts : Map(texte → sa fiche, { doc, mv }) ; known : ce qu'on sait d'autre des passages déplacés ; pages(doc, id)
 * Renvoie [{ id, as, to, move : [moment, textes quittés…], from, there, lead, but, gone }], id, as, lead et but comme dans la liste
 * d'attente (plan.js, follow) ; to : le texte où il va. from : celui où il est resté ; '' : il n'est plus nulle part, ou bien (there)
 * il est à sa place, et seul son texte l'ignore. but : les parties que le plan ignore, et dont le passage reste là. gone : le plan
 * ignore celle-ci même, elle garde son titre dans le texte to ; '' : celui qui l'a perdue.
 */
export function strays(chapters, writer, texts, known, pages) {
  const mv = [...texts.values()].reduce((sum, r) => Texts.latest(sum, r.mv), known || {});
  const out = [];
  const body = x => (isEmptyDoc(texts.get(x).doc) ? [] : texts.get(x).doc.content);
  const there = q => [...texts.keys()].filter(x => idsIn(texts.get(x).doc, x).includes(q));
  const left = q => (mv[q] || []).slice(1);                          // les textes que ce passage a quittés
  const heard = (x, q) => Texts.movedAt((texts.get(x) || {}).mv, q); // le dernier déplacement dont ce texte a entendu parler
  /** Ce passage est arrivé là en dernier. */
  const guest = (x, q) => !!mv[q] && !left(q).includes(x) && heard(x, q) >= mv[q][0];
  /** Ce texte l'a gardé sans savoir qu'il en était parti : une copie d'avant. */
  const stale = (x, q) => !!mv[q] && heard(x, q) < mv[q][0] && (heard(x, q) > 0 || left(q).includes(x));
  const words = (x, q) => told(chapters, texts.get(x).doc, x, q, g => guest(x, g)) || [];
  /** Ce qu'il dit, là où il est arrivé en dernier. */
  const passage = q => { const x = there(q).find(y => guest(y, q)); return x ? words(x, q) : []; };
  const size = (blocks, x) => (said(blocks) ? pages(docOf(blocks), x) : 0);
  /** La place de cette partie au plan, dans un texte qu'on a ici : { x : ce texte, leaf : la partie, words : ce qu'elle y dit }. Un chapitre découpé n'a pas la sienne. */
  const seat = q => {
    const at = find(chapters, q);
    return at && (at.ss || !at.ch.subsections.length) && texts.has(at.ch.id) ? { q, x: at.ch.id, leaf: at.ss || at.ch, words: words(at.ch.id, q) } : null;
  };
  /** Rien n'y est écrit, alors que le plan y compte toujours les pages de ce passage ; et ce n'est pas son propre texte qui est ailleurs. */
  const awaits = (s, blocks) => !said(pieces(s.words)[0].body) && (writer.own || {})[s.x] === true && there(s.q).every(k => k === s.x)
    && s.leaf.writtenPages - (Number((writer.off || {})[s.q]) || 0) - size(s.words, s.x) >= Math.max(0.05, size(blocks, s.x) / 2);
  /** Les autres parties de ce texte que le plan ignore : elles n'en partent pas avec celle-ci, sauf si elles viennent du texte où elle va. */
  const only = (x, id, to) => {
    const l = body(x).filter(n => isMark(n) && n.attrs.id !== id && !find(chapters, n.attrs.id) && !(guest(x, n.attrs.id) && left(n.attrs.id).includes(to)));
    return l.length ? { but: l.map(n => ({ id: n.attrs.id, title: plain(n)[0].trim() })) } : {};
  };
  for (const [id, move] of Object.entries(mv)) {
    if ((writer.moves || []).some(m => m.id === id && !m.as)) continue;
    const at = find(chapters, id);
    const here = there(id);
    // Une copie d'avant de ce qu'une autre partie a reçu depuis, en découpant ce texte : elle la rejoint
    const [y, heir] = here.filter(x => stale(x, id) && (!at || at.ch.id !== x)).map(x => [x, Object.keys(mv).find(z => z !== id && left(z).includes(id) && said(passage(z)) && twin(passage(z), words(x, id)))]).find(p => p[1]) || [];
    if (heir) {
      const its = find(chapters, heir);
      const to = its ? its.ch.id : there(heir).find(x => guest(x, heir));
      if (chapters.some(c => c.id === to)) { out.push({ id: heir, as: id, to, move: mv[heir], from: y, ...(its ? {} : { gone: true }), ...only(y, id, to) }); continue; }
    }
    const home = here.find(x => guest(x, id)) || '';
    const all = passage(id);
    const mine = at || home === id ? all : pieces(all)[0].body;     // ce qui suit sous le titre d'autres parties que le plan ignore n'est pas à elle
    if (!at) {
      // Retirée du plan, elle vit dans le texte où elle est arrivée en dernier : une ancienne copie l'y rejoint
      const old = chapters.some(c => c.id === home) && here.find(x => x !== home && stale(x, id));
      if (old) { out.unshift({ id, to: home, move, from: old, gone: true, ...only(old, id, home) }); continue; }
      if (home ? !said(mine) : here.length || [...texts.keys()].some(x => guest(x, id))) continue;
      // Une partie créée après coup avait reçu le texte d'une autre, et l'avait emmené. Ce plan date d'avant : son texte lui revient,
      // si elle le dit encore (un seul restera), ou si le plan y compte toujours ses pages alors qu'il est vide
      const seats = left(id).map(seat).filter(Boolean);
      const back = seats.find(s => !here.includes(s.x) && heard(s.x, id) < move[0] && said(s.words) && said(mine) && twin(mine, s.words)) || seats.find(s => awaits(s, mine));
      if (back) out.push({ id: back.q, as: id, to: back.x, move, from: home, ...(home && home !== id ? only(home, id, back.x) : {}) });
      else if (!home) out.push({ id, to: '', move, from: '', gone: true });      // plus nulle part : le texte qui l'a perdu le reprendra
      continue;
    }
    const to = at.ch.id;
    const from = here.find(x => x !== to && stale(x, id))
      || ((!here.includes(to) || heard(to, id) < move[0]) && here.find(x => x !== to && guest(x, id)))       // il l'a bien reçu, mais le plan d'un autre appareil le range ailleurs
      || '';
    if (!from) {
      // Une copie d'avant : ce passage y était le texte même du chapitre, sans titre pour le désigner, ou sous un titre que le plan ignore
      const before = left(id).filter(x => x !== to && texts.has(x) && !here.includes(x) && heard(x, id) < move[0] && said(mine));
      const intro = x => { const k = body(x).findIndex(n => isMark(n) && find(chapters, n.attrs.id)); return k < 0 ? body(x) : body(x).slice(0, k); };
      const x = before.find(y => said(intro(y)) && twin(mine, intro(y)));
      if (x) { out.push({ id, to, move, from: x, lead: true }); continue; }
      const [z, p] = before.map(y => [y, pieces(body(y)).find(q => q.id && !find(chapters, q.id) && !mv[q.id] && said(q.body) && twin(mine, q.body))]).find(q => q[1]) || [];
      if (p) { out.push({ id, as: p.id, to, move, from: z, ...only(z, p.id, to) }); continue; }
      // Nulle part : perdu, à moins que le texte où il est arrivé en dernier ne le sache. C'est qu'on l'y a effacé, ou donné à une autre partie
      if ([...texts.keys()].some(k => guest(k, id))) continue;
      if (here.some(k => says(chapters, texts.get(k).doc, k, id))) { out.push({ id, to, move, from: '', there: true }); continue; }
    }
    const old = from ? body(from) : [];
    const stay = from ? only(from, id, to) : {};
    // Ce que l'ancienne copie disait avant son titre était parti avec lui : si ce qui est arrivé le dit déjà, cela n'a pas à rester en double
    const k = from && heard(from, id) < move[0] ? old.findIndex(n => isMark(n) && (find(chapters, n.attrs.id) || (stay.but || []).some(b => b.id === n.attrs.id))) : -1;
    const lead = k > 0 && old[k].attrs.id === id && texts.has(to) && said(old.slice(0, k)) && covered(old.slice(0, k), body(to));
    out.push({ id, to, move, from, ...(lead ? { lead } : {}), ...stay });
  }
  return out;
}

/** Tous les passages en attente rejoignent leur place, en mémoire : pour un export pendant que le réseau manque. Renvoie Map(texte → doc) des textes changés. */
export function settleAll(chapters, moves, text) {
  const docs = new Map();
  let left = [...moves];
  for (let go = true; go && left.length;) {
    go = false;
    for (const m of [...left]) {
      if (waits(chapters, left, m)) continue;
      for (const t of settle(chapters, left, m, id => (docs.has(id) ? docs.get(id) : text(id))).texts) docs.set(t.id, t.doc);
      left = left.filter(x => x !== m);
      go = true;
    }
  }
  return docs;
}
