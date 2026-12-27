/* ============================================================
   PARTIES — quelle partie du document est quelle partie du plan

   Un document relié est relu tous les jours, et il bouge : un titre change, une partie s'ajoute, une autre s'en va.
   pairUp dit où va, dans le plan, chaque partie du document. Elle la reconnaît, dans cet ordre :
     1. à son titre, tel que le document le portait à la dernière lecture (docKey et docFile, notés sur la partie) ;
     2. à un titre voisin (« Méthode », devenu « Méthodologie et terrain ») ;
     3. à son texte : les phrases de l'ancienne partie se retrouvent sous un autre titre ;
     4. à sa place : entre les deux mêmes voisines, une partie a disparu et une autre est apparue.
   Où que la personne l'ait rangée dans son plan, ses pages la suivent.

   carry porte ensuite les pages dans le plan. C'est le document qui les dit : une partie qu'il n'a plus repasse à zéro,
   une partie qu'il a en plus entre au plan, à sa place. Jamais deux fois les mêmes pages. rebuild, lui, refait le plan
   d'après le document : au tout début, ou quand la personne change de découpage.

   rows, le document : [{ title, include, pages, pg, target, map, children: [{ title, include, pages, pg, target, map }] }]
     include  suivie, ou laissée de côté ; pg : ses pages, en nombre entier ; target : l'objectif si elle entre au plan
     map      la partie du plan où elle va ; '' : une partie de plus (ou comptée dans un chapitre qui n'est pas découpé)
     set      choisie à la main, dans l'aperçu : on n'y touche plus ; locked : ce fichier est ce chapitre, c'est entendu
     shy      retirée du plan par la personne : elle n'y revient que si son titre y est, jamais par son texte ni par sa place
     moved    le document vient de la changer de chapitre, et le plan la rangeait comme lui : elle en change aussi (rehome)
     lead     la sous-partie qui reçoit le texte placé entre le titre du chapitre et sa première section (leadOf) ; own : les
              pages de ce texte, quand le chapitre les garde lui-même
     at       après carry ou rebuild : la partie du plan où sont ses pages
     label    son nom au plan, quand son titre dirait autre chose (outline.js) ; elle se reconnaît toujours à son titre
   Une partie du plan dont docFile est ce document en reçoit ses pages ; docKey : son titre là-bas, si elle en a un.

   Logique pure, testée dans tests/parties.test.mjs.
============================================================ */

import { normalizeTitle, titleScore, distribute } from './core.js';
import { find, usualPlace, join, resettle, placeSub } from './plan.js';

const SAME = 0.55;       // en deçà, deux titres ne se ressemblent pas assez
const KEPT = 0.4;        // la part du texte retrouvée qui suffit à dire « c'est la même partie »
const OTHER = 0.1;       // celle en dessous de laquelle c'en est une autre
const SOME = 25;         // mots communs qu'il faut pour en juger : « à compléter » se retrouve partout
const ENOUGH = 80;       // et longueur qu'il faut, des deux côtés, pour conclure que c'en est une autre
/* Ceux-là reviennent dans chaque chapitre : d'un chapitre à l'autre, ils ne disent rien. */
export const COMMON = /^((introduction|conclusion|synthese|bilan|preambule|transition|resume)( generale?| partielle?| du chapitre)?|presentation|discussion|sources|notes)$/;

/** Deux textes (likeness, dans prints.js) sont-ils la même partie ? */
export const sameText = t => !!t && t.same >= SOME && Math.max(t.kept, t.from) >= KEPT;

const tenth = v => Math.round((Number(v) || 0) * 10) / 10;
const keyOf = n => normalizeTitle(n.title);
const kidsOf = r => r.children.filter(c => c.include);
const cut = t => String(t || '').trim().slice(0, 300);
/** Le nom d'une partie au plan : son titre, ou label (« Partie II. La ville, introduction » : le texte placé avant le premier chapitre de cette partie). t : son titre d'avant. */
const nameOf = (n, t = n.title) => cut(n.label ? n.label.replace(n.title, () => t) : t);
/** Toutes les parties du plan : chaque chapitre, puis ses sous-parties. */
export const partsOf = chapters => chapters.flatMap(ch => [ch, ...ch.subsections]);
const pagesOf = p => (p.subsections && p.subsections.length ? p.subsections.reduce((s, x) => s + (x.writtenPages || 0), 0) : p.writtenPages || 0);
const isLeaf = p => !(p.subsections && p.subsections.length);
/** Les mots d'un titre, sans leur terminaison ; et deux titres dont l'un dit tout ce que dit l'autre. */
const roots = t => new Set(normalizeTitle(t).split(' ').filter(w => w.length > 3).map(w => w.slice(0, 8).replace(/s$/, '')));
const sameRoot = (v, w) => v === w || (Math.min(v.length, w.length) >= 5 && (v.startsWith(w) || w.startsWith(v)));      // « Méthodo », « Intro », « Biblio »
const akin = (a, b) => { const [x, y] = [[...roots(a)], [...roots(b)]].sort((p, q) => p.length - q.length); return x.length > 0 && x.every(w => y.some(v => sameRoot(v, w))); };

/**
 * Remplit map, et how (d'où vient la réponse : 'same', 'title', 'text', 'place'), sur chaque partie du document ; guess quand la réponse
 * n'est qu'une supposition : plusieurs titres nouveaux pour plusieurs titres disparus, pas en même nombre, et aucun texte pour départager.
 *   file  la clé de ce document
 *   like  (partie du plan, partie du document) → { kept, from, same, words, now } : part de l'ancien texte retrouvée, part
 *         du nouveau qui en vient, mots communs, mots d'avant et de maintenant ; null si cet appareil ne s'en souvient pas
 *   flat  un chapitre du document peut être une sous-partie du plan, et l'inverse : on change de découpage
 *   first ce document est lu pour la première fois
 *   twins les documents qui sont d'autres versions du même texte : leurs parties sont aussi les siennes
 */
export function pairUp(chapters, rows, { file = '', like = null, flat = false, first = false, twins = new Set() } = {}) {
  const used = new Set();
  const mine = p => p.docFile === file || twins.has(p.docFile);
  const own = p => !!p.docKey && mine(p);
  const parts = partsOf(chapters);
  const all = rows.flatMap(r => [r, ...r.children]);
  const times = new Map();             // « Introduction » revient dans chaque chapitre : elle ne se reconnaît qu'à l'intérieur du sien
  for (const n of all) {
    times.set(keyOf(n), (times.get(keyOf(n)) || 0) + 1);
    n.how = '';
    n.guess = false;
    if (!n.locked && !n.set) n.map = '';
    else if (n.map) used.add(n.map);
  }
  const lone = k => times.get(k) === 1;
  const open = n => n.include && !n.map && !n.set && !n.locked;
  const take = (n, p, how) => { n.map = p.id; n.how = how; used.add(p.id); };
  /** Le document a encore ce titre, ailleurs, sur une partie qui n'a pas trouvé la sienne : on ne donne pas celle-ci à une autre. */
  const waiting = p => own(p) && lone(p.docKey) && all.some(n => !n.map && keyOf(n) === p.docKey);
  const known = n => lone(keyOf(n)) && parts.some(p => !used.has(p.id) && own(p) && p.docKey === keyOf(n));
  const text = (p, n) => (like ? like(p, n) : null);
  const another = t => !!t && t.words >= ENOUGH && t.now >= ENOUGH && Math.max(t.kept, t.from) < OTHER;

  /** Ses voisines : la partie reconnue juste avant, et celle juste après. id dit laquelle, ou ''. */
  const around = (l, x, id) => {
    const i = l.indexOf(x);
    let a = '', b = '';
    for (let k = i - 1; k >= 0 && !a; k--) a = id(l[k]);
    for (let k = i + 1; k < l.length && !b; k++) b = id(l[k]);
    return [a, b];
  };
  /** Pour comparer les voisines d'une partie du document (nodes) à celles d'une partie du plan (list). */
  const besides = (nodes, list) => {
    const here = new Set(nodes.map(n => n.map).filter(Boolean));
    return { node: n => around(nodes, n, x => x.map), part: p => around(list, p, x => (here.has(x.id) ? x.id : '')) };
  };

  /** Le titre de la dernière lecture. */
  const same = (nodes, list, only = () => true) => {
    const groups = new Map();
    for (const n of nodes.filter(open)) {
      const k = keyOf(n);
      if (!k || !only(k)) continue;
      if (!groups.has(k)) groups.set(k, { nodes: [], parts: list.filter(x => !used.has(x.id) && own(x) && x.docKey === k) });
      groups.get(k).nodes.push(n);
    }
    const one = g => g.nodes.length === 1 && g.parts.length === 1;
    for (const g of groups.values()) if (one(g)) take(g.nodes[0], g.parts[0], 'same');
    // Un titre qui revient (l'« Introduction » de chaque article) : le texte départage, puis les voisines, puis l'ordre
    const many = [...groups.values()].filter(g => g.parts.length && !one(g));
    if (!many.length) return;
    const side = besides(nodes, list);
    for (const g of many) {
      const pairs = [];
      g.nodes.forEach((n, i) => g.parts.forEach((p, j) => {
        const t = text(p, n), a = side.node(n), b = side.part(p);
        pairs.push([sameText(t) ? t.kept + t.from : 0, (a[0] === b[0]) + (a[1] === b[1]), -Math.abs(i - j), n, p]);
      }));
      pairs.sort((a, b) => b[0] - a[0] || b[1] - a[1] || b[2] - a[2]);
      for (const [, , , n, p] of pairs) if (!n.map && !used.has(p.id)) take(n, p, 'same');
    }
  };
  /** Un titre voisin, du plus ressemblant au moins ressemblant. */
  const near = (nodes, list) => {
    const pairs = [];
    const wait = nodes.filter(open), free = list.filter(p => !used.has(p.id) && !waiting(p));
    // Au premier lien, « Méthodologie » est la « Démarche méthodologique » du plan, si rien d'autre ne lui ressemble
    const lonely = (n, p) => first && !p.docFile && !!p.subsections && !!n.children && akin(n.title, p.title)
      && free.filter(x => akin(n.title, x.title)).length === 1 && wait.filter(x => akin(x.title, p.title)).length === 1;
    for (const n of wait) for (const p of free) {
      if (n.shy && normalizeTitle(p.title) !== keyOf(n)) continue;
      const s = Math.max(titleScore(n.title, p.title), n.label ? titleScore(n.label, p.title) : 0, own(p) ? titleScore(n.title, p.docKey) : 0, lonely(n, p) ? SAME : 0);
      if (s >= SAME) pairs.push([s, n, p]);
    }
    pairs.sort((a, b) => b[0] - a[0] || own(b[2]) - own(a[2]) || pagesOf(b[2]) - pagesOf(a[2]));
    for (const [, n, p] of pairs) if (!n.map && !used.has(p.id)) take(n, p, 'title');
  };
  /** Le même texte sous un autre titre. */
  const moved = (nodes, list) => {
    if (!like) return;
    const pairs = [];
    for (const n of nodes) for (const p of list) { const t = text(p, n); if (sameText(t)) pairs.push([t.kept + t.from, n, p]); }
    pairs.sort((a, b) => b[0] - a[0]);
    for (const [, n, p] of pairs) if (!n.map && !used.has(p.id)) take(n, p, 'text');
  };
  const gone = list => list.filter(p => mine(p) && !used.has(p.id) && !waiting(p));
  const fresh = nodes => nodes.filter(n => open(n) && !n.shy && !known(n));
  /** Renommée : même texte, ou même place. */
  const renamed = (nodes, list) => {
    moved(fresh(nodes), gone(list));
    const side = besides(nodes, list);
    const groups = new Map();
    const at = k => { if (!groups.has(k)) groups.set(k, { nodes: [], parts: [] }); return groups.get(k); };
    for (const n of fresh(nodes)) at(side.node(n).join('|')).nodes.push(n);
    for (const p of gone(list)) at(side.part(p).join('|')).parts.push(p);
    for (const g of groups.values()) {
      if (g.nodes.length === g.parts.length) { g.nodes.forEach((n, i) => { if (!another(text(g.parts[i], n))) take(n, g.parts[i], 'place'); }); continue; }
      // Une partie coupée en deux, deux parties réunies : la plus proche en longueur garde sa place dans le plan
      const pairs = [];
      for (const n of g.nodes) for (const p of g.parts) {
        const a = pagesOf(p), b = n.pages || 0;
        if (!another(text(p, n))) pairs.push([Math.min(a, b) / Math.max(a, b, 0.1), n, p]);
      }
      pairs.sort((a, b) => b[0] - a[0]);
      const many = g.nodes.length > 1 && g.parts.length > 1;
      for (const [, n, p] of pairs) if (!n.map && !used.has(p.id)) { take(n, p, 'place'); n.guess = many && !text(p, n); }
    }
  };

  /** Chaque chapitre reconnu et découpé des deux côtés : ses sous-parties face à celles du plan. */
  const inside = f => { for (const r of rows) { const ch = r.include && r.map && chapters.find(c => c.id === r.map); if (ch && ch.subsections.length) f(r.children, ch.subsections); } };

  if (flat) {
    // Le découpage change : un titre se cherche partout, d'abord à l'identique
    same(rows, chapters);
    inside((a, b) => same(a, b));
    same(all, parts);
    near(rows, chapters);
    inside(near);
    near(all, parts);
    moved(fresh(all), gone(parts));
    return;
  }
  // Un chapitre d'un seul tenant dans le document, découpé au plan, et dont le texte (« Méthode, début ») a changé de chapitre
  for (const r of rows.filter(open)) {
    const k = keyOf(r);
    const its = kidsOf(r).length || !lone(k) ? [] : parts.filter(p => isLeaf(p) && own(p) && p.docKey === k);
    if (its.length === 1 && !chapters.some(ch => ch.docKey === k && ch.subsections.includes(its[0]))) take(r, its[0], 'same');
  }
  // Les chapitres, puis leurs sous-parties : toutes celles dont le titre n'a pas bougé d'abord
  same(rows, chapters);
  near(rows, chapters);
  renamed(rows, chapters);
  inside((a, b) => same(a, b));
  inside(near);
  inside(renamed);
  // Rangée ailleurs dans le plan : passée dans un autre chapitre, devenue un chapitre, ou l'inverse
  const leaves = rows.filter(r => r.include).flatMap(r => { const kids = kidsOf(r); return kids.length ? kids : [r]; });
  same(leaves, parts, lone);
  // Le même titre, seul de son nom des deux côtés, sur une partie qu'aucun titre ne relie : rangée ailleurs, ou coupée puis collée plus loin
  const alone = k => parts.filter(p => normalizeTitle(p.title) === k).length === 1;
  const loose = p => !p.docFile || (mine(p) && !p.docKey);
  for (const n of leaves.filter(open)) {
    const k = keyOf(n);
    const p = k && !COMMON.test(k) && lone(k) && alone(k) && parts.find(x => !used.has(x.id) && loose(x) && isLeaf(x) && normalizeTitle(x.title) === k);
    if (p) take(n, p, 'title');
  }
  moved(fresh(leaves), gone(parts).filter(isLeaf));
}

/**
 * Ce que chaque partie du document était à la lecture d'avant, sans passer par le plan : une partie que la personne en a retirée,
 * ou qu'elle a laissée de côté, reste la même sous un autre titre. old et now, dans l'ordre du document : [{ title, up }], up étant
 * le titre de son chapitre, '' pour un chapitre. like(o, n) compare leurs textes, un chapitre avec toutes ses sections.
 * Rend Map(partie d'aujourd'hui → { o, how }), how : 'same' (même titre, même chapitre), 'title' (seule de ce nom) ou 'text'.
 */
export function recall(old, now, like = null) {
  const out = new Map(), used = new Set();
  const home = x => normalizeTitle(x.up || '');
  const take = (n, o, how) => { out.set(n, { o, how }); used.add(o); };
  const free = l => l.filter(x => !used.has(x) && !out.has(x));
  for (const n of now) {
    const o = old.find(x => !used.has(x) && !!x.up === !!n.up && keyOf(x) === keyOf(n) && home(x) === home(n));
    if (o) take(n, o, 'same');
  }
  for (const n of free(now)) {
    const k = keyOf(n);
    const alike = l => free(l).filter(x => keyOf(x) === k);
    if (k && alike(old).length === 1 && alike(now).length === 1) take(n, alike(old)[0], 'title');
  }
  if (!like) return out;
  const pairs = [];
  for (const n of free(now)) for (const o of free(old)) { const t = like(o, n); if (sameText(t)) pairs.push([t.kept + t.from, n, o]); }
  pairs.sort((a, b) => b[0] - a[0]);
  for (const [, n, o] of pairs) if (!out.has(n) && !used.has(o)) take(n, o, 'text');
  return out;
}

/**
 * Les sections que le document a changées de chapitre depuis la lecture d'avant, et que le plan rangeait alors comme lui, en changent
 * aussi au plan (moved, pour leadOf et carry). Celles que la personne a rangées autrement restent où elle les a mises.
 *   past       ce que rend recall ; ses parties d'avant disent aussi at, le rang de leur chapitre, et home, celui du plan où il allait
 *   still(id)  ce chapitre du plan ne change pas tout seul
 */
export function rehome(chapters, rows, past, still = () => false) {
  for (const r of rows) {
    const at = r.map ? find(chapters, r.map) : null, up = past ? past.get(r) : null;
    // Un chapitre que le plan ne découpe pas a ses pages prévues à lui : il reste d'un seul tenant. Neuf, ou vidé de ses sections, il les reçoit
    const open = !!past && !!r.include && !r.hush && (!at || (!at.ss && (at.ch.subsections.length > 0 || !at.ch.targetPages) && !still(at.ch.id)));
    for (const c of r.children) {
      const o = open && c.include && c.map && past.has(c) ? past.get(c).o : null;
      const x = o && o.home && !(up && up.o.i === o.at) ? find(chapters, c.map) : null;
      c.moved = !!x && !!x.ss && x.ch.id === o.home && r.map !== o.home && !still(o.home);
    }
  }
}

/**
 * La sous-partie qui reçoit le texte placé entre le titre d'un chapitre (r, déjà rapproché) et sa première section : la première
 * qui a, ou qui aura, sa place dans ce chapitre au plan. null si elles sont toutes ailleurs : le chapitre garde ce texte, dont own
 * dit les pages. S'il n'est pas au plan et n'a presque rien à lui, on ne l'y met pas pour si peu : ce texte va à la première.
 */
export function leadOf(chapters, r, own = 0) {
  const kids = kidsOf(r);
  if (!kids.length) return null;
  const at = r.map ? find(chapters, r.map) : null;
  const split = !at || (!at.ss && at.ch.subsections.length > 0);       // une section de plus y aura sa place ; sinon, elle est comptée dans le chapitre
  const here = c => {
    if (c.moved) return true;
    const x = c.map ? find(chapters, c.map) : null;
    return x ? !!at && !at.ss && !!x.ss && x.ch.id === at.ch.id : split;
  };
  return kids.find(here) || (at || own >= 0.5 ? null : kids[0]);
}

/** Les pages d'un chapitre que le document ne découpe pas : la répartition faite à la main entre ses morceaux reste, seule la différence bouge. */
function shareIn(subs, pages, current, unit = 1) {
  const now = tenth(subs.reduce((s, x) => s + (x.writtenPages || 0), 0));
  if (now < 0.05) { distribute(Math.round(pages * unit), subs.map(s => s.targetPages || 1)).forEach((v, i) => { subs[i].writtenPages = v / unit; }); return; }
  let d = tenth(pages - now);
  if (d > 0) {
    let k = subs.findIndex(s => s.id === current);
    if (k < 0) {
      k = subs.reduce((last, s, i) => (s.writtenPages > 0 ? i : last), 0);
      if (subs[k].writtenPages >= subs[k].targetPages && subs[k + 1]) k++;             // finie : ce qui s'ajoute est dans la suivante
    }
    subs[k].writtenPages = tenth((subs[k].writtenPages || 0) + d);
  } else {
    for (let k = subs.length - 1; k >= 0 && d < 0; k--) { const n = Math.min(subs[k].writtenPages || 0, -d); subs[k].writtenPages = tenth((subs[k].writtenPages || 0) - n); d = tenth(d + n); }
  }
}

/** Le titre d'une partie reconnue suit celui du document, sauf si la personne l'a écrit autrement dans son plan. was : son titre exact à la dernière lecture. */
const follows = (p, n, was) => (was ? was !== cut(n.title) && [was, nameOf(n, was)].includes(p.title)
  : p.docKey !== keyOf(n) && [p.docKey, normalizeTitle(nameOf(n, p.docKey))].includes(normalizeTitle(p.title)));

/**
 * Porte les pages du document dans le plan, sur place.
 *   seen     partie → son titre exact dans le document à la dernière lecture, si cet appareil s'en souvient
 *   whole    ce document est tout le texte : ce qui était noté ailleurs, sur les parties qu'il n'a pas, n'y est plus compté
 *   but      les documents dont les pages restent, même alors : ils portent leur propre chapitre
 *   current  la partie en cours, qui reçoit ce qui s'ajoute dans un chapitre découpé au plan seulement
 *   names    le plan n'est encore qu'un modèle : ses titres sont des exemples, ceux du document les remplacent
 *   twins    les documents qui sont d'autres versions du même texte (voir pairUp)
 *   unit     1 : les pages se comptent en nombres entiers ; 10 : au dixième (un écrit de groupe)
 *   over     ceux d'entre eux que celui-ci remplace : ce qu'il n'a pas n'y est plus compté non plus
 *   apart    les parties du plan que la personne tient à la main depuis qu'elle les a décochées : déliées, leurs pages restent
 *   newId    donne un identifiant
 * Rend renamed [{ id, from, to, how }], added [{ id, title, pages, target }], gone [{ id, title, pages }], covered (les parties
 * dont ce document dit les pages), cleared [{ id, title, pages }] (ce que whole a retiré), absent [{ id, title }] (ce que
 * le plan a, et pas ce document) et moved [{ id, title, target, from, to }] (les sections passées d'un chapitre à un autre).
 */
export function carry(chapters, rows, { file = '', seen = null, whole = false, but = new Set(), current = '', names = false, twins = new Set(), over = new Set(), apart = new Set(), unit = 1, newId } = {}) {
  const out = { renamed: [], added: [], gone: [], covered: new Set(), cleared: [], absent: [], moved: [] };
  const own = p => !!p.docKey && (p.docFile === file || twins.has(p.docFile));
  const linked = partsOf(chapters).filter(p => p.docFile === file || over.has(p.docFile)).map(p => p.id);
  const sum = new Map();               // partie → ses pages
  const shared = new Map();            // chapitre que le document ne découpe pas → ses pages, et son titre là-bas
  const add = (id, n) => sum.set(id, (sum.get(id) || 0) + (n || 0));
  const give = (at, n, pages = n.pg || 0) => {
    if (at.ss || !at.ch.subsections.length) { add((at.ss || at.ch).id, pages); return; }
    const was = shared.get(at.ch.id);
    shared.set(at.ch.id, { n: was ? was.n : n, pages: (was ? was.pages : 0) + pages });
  };
  const link = (p, n) => {
    if (names && !n.locked) p.title = nameOf(n);
    else if (own(p) && !n.locked && follows(p, n, seen && seen.get(p.id))) {
      out.renamed.push({ id: p.id, from: p.title, to: nameOf(n), how: n.how || '' });
      p.title = nameOf(n);
    }
    p.docKey = keyOf(n);
    p.docFile = file;
    out.covered.add(p.id);
    n.at = p.id;
    if (isLeaf(p)) add(p.id, 0);                                       // tout son texte est peut-être rangé ailleurs : elle n'en garde rien
  };
  const born = n => {
    const p = { id: newId(), title: nameOf(n), targetPages: 0, writtenPages: 0, docKey: keyOf(n), docFile: file };
    out.covered.add(p.id);
    n.at = p.id;
    return p;
  };
  const said = (p, n) => { p.targetPages = Math.max(1, n.target || 1); add(p.id, n.pg); out.added.push({ id: p.id, title: p.title, pages: n.pg || 0, target: p.targetPages }); };
  /** Le rang de cette partie : après celle que le document met avant elle, sinon avant celle qu'il met après. */
  const rank = (list, siblings, i, last) => {
    const at = n => (n.include && n.map ? list.findIndex(p => p.id === n.map) : -1);
    for (let k = i - 1; k >= 0; k--) { const j = last && last.k === k ? list.findIndex(p => p.id === last.id) : at(siblings[k]); if (j >= 0) return j + 1; }
    for (let k = i + 1; k < siblings.length; k++) { const j = at(siblings[k]); if (j >= 0) return j; }
    return -1;
  };

  // D'abord, une section que le document a changée de chapitre en change aussi au plan, avec ses pages prévues
  const divided = new Set(chapters.filter(ch => ch.subsections.length).map(ch => ch.id));
  const made = new Map();              // chapitre du document → celui qui entre au plan pour ces sections
  let lastMade = null;
  rows.forEach((r, i) => {
    const kids = r.include ? kidsOf(r).filter(c => c.moved) : [];
    if (!kids.length) return;
    let { ch } = find(chapters, r.map) || {};
    if (!ch) {
      ch = { ...born(r), expanded: true, subsections: [] };
      const j = rank(chapters, rows, i, lastMade);
      chapters.splice(j >= 0 ? j : usualPlace(chapters, ch.title), 0, ch);
      out.added.push({ id: ch.id, title: ch.title, pages: 0, target: 0, split: true });
      made.set(r, ch.id);
      lastMade = { k: i, id: ch.id };
    }
    divided.add(ch.id);
    if (!ch.subsections.length) ch.writtenPages = 0;                   // vidé à une lecture d'avant : son texte d'ouverture va à la première section
    for (const c of kids) {
      const { ch: from, ss } = find(chapters, c.map);
      const k = rank(ch.subsections, r.children, r.children.indexOf(c));
      placeSub(chapters, ss.id, ch.id, k >= 0 ? k : Infinity, newId);
      out.moved.push({ id: ss.id, title: ss.title, target: ss.targetPages || 0, from: from.id, to: ch.id });
    }
  });

  let lastRow = null;
  rows.forEach((r, i) => {
    if (!r.include) return;
    const kids = kidsOf(r);
    let at = find(chapters, r.map || made.get(r)) || null;
    const split = !at || (!at.ss && divided.has(at.ch.id));             // le plan découpe-t-il ce chapitre ?
    const where = kids.map(c => (c.map ? find(chapters, c.map) : null));
    const mine = kids.length && !r.lead ? r.own || 0 : 0;              // son texte d'ouverture, quand toutes ses sections sont rangées ailleurs
    if (!at && (!kids.length || mine > 0 || where.some(x => !x))) {
      const ch = { ...born(r), expanded: true, subsections: [] };
      const j = rank(chapters, rows, i, lastRow);
      chapters.splice(j >= 0 ? j : usualPlace(chapters, ch.title), 0, ch);
      at = { ch, ss: null };
      if (!kids.length) said(ch, r);
      else if (mine > 0 && where.every(Boolean)) said(ch, { ...r, pg: mine });
      else out.added.push({ id: ch.id, title: ch.title, pages: 0, target: 0, split: true });
    } else if (at) {
      link(at.ss || at.ch, r);
      if (!kids.length) give(at, r);
      else if (mine > 0) give(at, r, mine);
    }
    if (at) lastRow = { k: i, id: at.ch.id };
    let lastKid = null;
    kids.forEach((c, j) => {
      if (where[j]) { link(where[j].ss || where[j].ch, c); give(where[j], c); return; }
      if (!split) { add((at.ss || at.ch).id, c.pg); c.at = (at.ss || at.ch).id; return; }          // compté dans son chapitre
      const ss = born(c);
      const k = rank(at.ch.subsections, r.children, r.children.indexOf(c), lastKid);
      join(at.ch, ss);
      at.ch.subsections.splice(k >= 0 ? k : at.ch.subsections.length, 0, ss);
      lastKid = { k: r.children.indexOf(c), id: ss.id };
      said(ss, c);
    });
  });

  for (const [id, pages] of sum) { const x = find(chapters, id); (x.ss || x.ch).writtenPages = tenth(pages); }
  for (const [id, { n, pages }] of shared) {
    const { ch } = find(chapters, id);
    // Ceux dont les pages viennent d'ailleurs (une autre partie, un autre document) n'y prennent pas part
    let free = ch.subsections.filter(s => !sum.has(s.id) && (!s.docFile || s.docFile === file));
    if (!free.length && pages > 0) { const ss = born(n); ss.targetPages = 1; join(ch, ss); ch.subsections.push(ss); out.added.push({ id: ss.id, title: ss.title, pages, target: 1 }); free = [ss]; }
    if (free.length) shareIn(free, pages, current, unit);
    for (const s of free) { s.docFile = file; out.covered.add(s.id); }       // ses pages viennent de ce document, même sans titre à elle
  }

  // Ce qui était dans ce document et n'y est plus
  for (const id of linked) {
    if (out.covered.has(id)) continue;
    const x = find(chapters, id);
    const p = x.ss || x.ch;
    const named = !!p.docKey;
    delete p.docKey;
    delete p.docFile;
    if (!isLeaf(p) || apart.has(id)) continue;                         // ses morceaux répondent pour lui ; ou bien elle est tenue à la main
    if (named || p.writtenPages > 0) out.gone.push({ id, title: p.title, pages: tenth(p.writtenPages) });
    p.writtenPages = 0;
  }
  const away = p => !!p.docFile && p.docFile !== file && (!whole || but.has(p.docFile));
  if (whole) {
    for (const p of partsOf(chapters)) {
      if (out.covered.has(p.id) || away(p)) continue;
      delete p.docKey;
      delete p.docFile;
      if (!isLeaf(p) || !(p.writtenPages > 0)) continue;
      out.cleared.push({ id: p.id, title: p.title, pages: tenth(p.writtenPages) });
      p.writtenPages = 0;
    }
  }
  for (const ch of chapters) {
    const none = p => !out.covered.has(p.id) && !away(p);
    if ([ch, ...ch.subsections].every(none)) out.absent.push({ id: ch.id, title: ch.title });
    else if (ch.subsections.some(s => out.covered.has(s.id))) for (const s of ch.subsections) if (none(s)) out.absent.push({ id: s.id, title: s.title });
  }
  return out;
}

/**
 * Ce n'était pas la même partie (renamed : { id, from }). Celle du plan reprend son titre, sans pages, prête à écrire ; celle du
 * document entre au plan juste après, avec les siennes. Rend l'identifiant de cette nouvelle partie, ou '' si elle n'est plus là.
 */
export function tellApart(chapters, { id, from }, newId) {
  const at = find(chapters, id);
  if (!at || !isLeaf(at.ss || at.ch)) return '';
  const p = at.ss || at.ch;
  const list = at.ss ? at.ch.subsections : chapters;
  const x = { id: newId(), title: p.title, targetPages: p.targetPages, writtenPages: p.writtenPages, docKey: p.docKey, docFile: p.docFile, ...(at.ss ? {} : { expanded: true, subsections: [] }) };
  p.title = from;
  p.writtenPages = 0;
  delete p.docKey;
  delete p.docFile;
  list.splice(list.indexOf(p) + 1, 0, x);
  return x.id;
}

/**
 * Le plan refait d'après le document : ses parties, dans son ordre. Celles qu'on reconnaît (map) restent les mêmes : leurs
 * journées, leur texte et leur relecture les suivent. Rend chapters, le nouveau plan, et ce que rend carry.
 *   spare  (partie) → vrai si elle ne doit pas disparaître : la personne l'a ajoutée elle-même, ou elle a son texte dans l'éditeur
 *   text   (partie) → vrai si elle a son texte dans l'éditeur
 */
export function rebuild(chapters, rows, { file = '', seen = null, spare = () => false, text = () => false, newId } = {}) {
  const out = { renamed: [], added: [], gone: [], covered: new Set(), cleared: [], absent: [], moved: [], chapters: [] };
  const old = new Map(partsOf(chapters).map(p => [p.id, p]));
  const own = p => !!p.docKey && p.docFile === file;
  // Ce qui suit une partie d'un plan à l'autre : où elle en est, celles qu'elle a reprises et, dans un écrit de groupe, qui s'en charge
  const kept = p => Object.fromEntries(['review', 'reviewDate', 'reviewBy', 'who', 'due', 'ex'].filter(k => p[k]).map(k => [k, p[k]]));
  const make = (n, leaf) => {
    const p = n.map ? old.get(n.map) : null;
    const theirs = p && (!own(p) || !follows(p, n, seen && seen.get(p.id)));        // reconnue, et son titre n'a pas à changer
    const x = { id: p ? p.id : newId(), title: theirs ? p.title : nameOf(n), targetPages: leaf ? Math.max(1, n.target || 1) : 0, writtenPages: leaf ? n.pg || 0 : 0, docKey: keyOf(n), docFile: file };
    out.covered.add(x.id);
    n.at = x.id;
    if (!p) out.added.push({ id: x.id, title: x.title, pages: x.writtenPages, target: x.targetPages, ...(leaf ? {} : { split: true }) });
    else if (x.title !== p.title) out.renamed.push({ id: x.id, from: p.title, to: x.title, how: n.how || '' });
    return p ? { ...x, ...kept(p) } : x;
  };
  for (const r of rows) {
    if (!r.include) continue;
    const kids = kidsOf(r);
    out.chapters.push({ ...make(r, !kids.length), expanded: true, subsections: kids.map(c => make(c, true)) });
  }
  // Ce que le document n'a pas s'en va, sauf ce qui a son texte ailleurs : dans l'éditeur, ou dans un autre document suivi
  const hold = p => !out.covered.has(p.id) && ((!!p.docFile && p.docFile !== file) || spare(p.id));
  for (const ch of chapters) {
    const subs = ch.subsections.filter(hold);
    // Un chapitre dont toutes les sous-parties sont maintenant ailleurs n'a plus rien à lui, sauf son texte dans l'éditeur
    const bare = ch.subsections.length > 0 && !subs.length;
    if (hold(ch) && (!bare || text(ch.id))) { out.chapters.push({ ...ch, subsections: subs, ...(bare ? { targetPages: 0, writtenPages: 0 } : {}) }); continue; }
    if (!out.covered.has(ch.id) && !subs.length) out.absent.push({ id: ch.id, title: ch.title });
    if (!subs.length) continue;
    const to = out.chapters.find(c => c.id === ch.id);
    if (to && to.subsections.length) to.subsections.push(...subs);
    else out.chapters.push(...subs.map(s => ({ ...s, expanded: true, subsections: [] })));
  }
  resettle(out.chapters, chapters);
  return out;
}
