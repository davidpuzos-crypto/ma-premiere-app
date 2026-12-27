/* ============================================================
   EMPREINTES — ce qui a été écrit, retravaillé et coupé
   Compter les mots d'un document dit de combien il a grandi, pas
   ce qu'on y a fait : réécrire dix pages sans en changer la
   longueur donne zéro, en couper trois donne moins trois.

   À chaque lecture, le document est donc découpé en phrases, et
   chaque phrase réduite à une empreinte : un nombre de 32 bits
   tiré de ses lettres. Deux lectures se comparent empreinte par
   empreinte :
     • une phrase qu'on retrouve n'a pas bougé (ou a été déplacée) ;
     • une phrase nouvelle à la place d'une phrase disparue : le
       passage a été retravaillé ;
     • une phrase nouvelle sans rien en face : elle a été écrite ;
     • une phrase disparue sans rien en face : elle a été coupée.
   Le texte lui-même n'est pas gardé, et les empreintes ne quittent
   pas l'appareil (voir app.js, « Empreintes du document »).

   Logique pure, testée dans tests/core.test.mjs.
============================================================ */

/* Une empreinte ne retient que les lettres : ni la casse, ni les accents, ni la ponctuation, ni les espaces,
   ni les chiffres. Changer une virgule, un guillemet ou une espace insécable n'est donc pas « retravailler »,
   pas plus que la renumérotation des appels de note, des renvois (« figure 3 » devenue « figure 4 ») ou des
   citations numérotées quand on en insère une plus haut. Une césure en fin de ligne (PDF) disparaît aussi.
   Un passage sans aucune lettre (une ligne de chiffres dans un tableau) est reconnu à ses chiffres. */
const NOT_LETTER = /[^\p{L}]+/gu;
const NOT_DIGIT = /[^\p{N}]+/gu;
const MARKS = /\p{M}+/gu;
const WORD = /[\p{L}\p{N}]/u;
// Fin de phrase : ponctuation forte, point-virgule ou deux-points, suivis d'un blanc. Pas de regard en arrière dans l'expression :
// un iPhone d'avant iOS 16.4 refuserait de lire ce fichier, et le site ne démarrerait pas.
const SENTENCE_END = /([.!?…;:])\s+/gu;

const LONG = 60;      // au-delà, une « phrase » sans ponctuation (liste, tableau) est redécoupée
const PIECE_MIN = 12; // … en morceaux d'au moins douze mots, coupés à des mots qui ne dépendent que d'eux-mêmes

function fnv(str) {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** Les lettres d'un passage, telles qu'elles comptent pour son empreinte. */
export function lettersOf(s) {
  return String(s).normalize('NFKD').replace(MARKS, '').toLowerCase().replace(NOT_LETTER, '');
}

/** Empreinte d'une phrase (0 si elle ne contient ni lettre ni chiffre). */
export function sentencePrint(s, letters = lettersOf(s)) {
  const k = letters || String(s).replace(NOT_DIGIT, '');
  return k ? (fnv(k) || 1) : 0;
}

/* Les lettres des phrases d'une lecture, le temps qu'elle est en mémoire : de quoi reconnaître, dans une phrase nouvelle, celle qu'on
   n'avait pas finie d'écrire. À part des empreintes, elles ne se gardent jamais avec elles. */
const LETTERS = new WeakMap();

/** Parmi ces empreintes, celle de la plus longue phrase dont ces lettres sont la suite (0 : aucune). */
function begunAs(letters, prints) {
  let h = 0x811c9dc5, found = 0;
  for (let i = 0; i < letters.length; i++) { h ^= letters.charCodeAt(i); h = Math.imul(h, 0x01000193); if (prints.has(h >>> 0)) found = h >>> 0; }
  return found;
}

const isWord = tok => !!tok && WORD.test(tok);

/**
 * Découpe un texte en phrases : [[empreinte, mots, lettres], …].
 * Les mots sont comptés comme partout ailleurs (un groupe de caractères sans blanc qui contient une lettre ou
 * un chiffre) : la somme des mots des phrases est le nombre de mots du texte.
 * Un retour à la ligne sépare toujours deux phrases (cellules d'un tableau, lignes d'une liste).
 */
export function sentences(text) {
  const out = [];
  const push = toks => {
    let n = 0;
    for (const t of toks) if (isWord(t)) n++;
    if (!n) return;
    const s = toks.join(' '), letters = lettersOf(s);
    out.push([sentencePrint(s, letters), n, letters]);
  };
  for (const line of String(text || '').split(/[\r\n]+/)) {
    for (const s of line.replace(SENTENCE_END, '$1\n').split('\n')) {
      const toks = s.split(/\s+/).filter(Boolean);
      if (toks.length <= LONG) { push(toks); continue; }
      // Longue suite sans ponctuation : on coupe après les mots dont l'empreinte tombe sur un multiple de huit.
      // Le découpage ne dépend alors que des mots eux-mêmes : insérer une ligne ne décale pas tous les morceaux suivants.
      let from = 0;
      for (let i = 0; i < toks.length; i++) {
        const len = i - from + 1;
        if (len >= LONG || (len >= PIECE_MIN && fnv(lettersOf(toks[i])) % 8 === 0)) { push(toks.slice(from, i + 1)); from = i + 1; }
      }
      if (from < toks.length) push(toks.slice(from));
    }
  }
  return out;
}

/**
 * Collecte les empreintes d'un document au fil de sa lecture.
 * add(texte, partie) : partie = rang du titre sous lequel se trouve le texte (-1 avant le premier titre).
 */
export function printer() {
  const h = [];
  const w = [];
  const seg = [];
  const letters = [];
  return {
    add(text, part = -1) {
      if (!text) return;
      for (const [p, n, l] of sentences(text)) { h.push(p); w.push(Math.min(n, 65535)); seg.push(part); letters.push(l); }
    },
    /** Tout ce qui a été collecté pour « from » passe à « to » (deux titres fusionnés en un seul). */
    move(from, to) { for (let i = seg.length - 1; i >= 0 && seg[i] >= from; i--) if (seg[i] === from) seg[i] = to; },
    done() { const out = { h: Uint32Array.from(h), w: Uint16Array.from(w), seg: Int32Array.from(seg) }; LETTERS.set(out, letters); return out; },
  };
}

/**
 * Les phrases des parties suivies seulement. part[seg + 1] donne le rang de la partie (−1 : hors suivi) ;
 * part[0] vaut pour le texte placé avant le premier titre (seg = −1).
 */
export function pickPrints(p, part) {
  const keep = [];
  for (let i = 0; i < p.h.length; i++) if (part[p.seg[i] + 1] >= 0) keep.push(i);
  const h = new Uint32Array(keep.length), w = new Uint16Array(keep.length), seg = new Int32Array(keep.length);
  keep.forEach((i, n) => { h[n] = p.h[i]; w[n] = p.w[i]; seg[n] = part[p.seg[i] + 1]; });
  const out = { h, w, seg }, letters = LETTERS.get(p);
  if (letters) LETTERS.set(out, keep.map(i => letters[i]));
  return out;
}

/** Deux jeux d'empreintes mis bout à bout. */
export function joinPrints(a, b) {
  const both = (T, x, y) => { const out = new T(x.length + y.length); out.set(x); out.set(y, x.length); return out; };
  const out = { h: both(Uint32Array, a.h, b.h), w: both(Uint16Array, a.w, b.w), seg: both(Int32Array, a.seg, b.seg) };
  if (LETTERS.has(a) && LETTERS.has(b)) LETTERS.set(out, LETTERS.get(a).concat(LETTERS.get(b)));
  return out;
}

/** Nombre de mots couverts par des empreintes. */
export function printWords(p) {
  let n = 0;
  if (p && p.w) for (let i = 0; i < p.w.length; i++) n += p.w[i];
  return n;
}

/** Les phrases d'un passage : m, Map(empreinte → mots), et words, sa longueur. only(partie) : celles de ces parties seulement. */
export function tally(p, only = null) {
  const m = new Map();
  let words = 0;
  for (let i = 0; i < p.h.length; i++) {
    if (only && !only(p.seg ? p.seg[i] : -1)) continue;
    m.set(p.h[i], (m.get(p.h[i]) || 0) + p.w[i]);
    words += p.w[i];
  }
  return { m, words };
}

/**
 * Deux passages (tally) se ressemblent-ils, où que soient leurs phrases ? same : mots communs ; kept : la part du premier qu'on
 * retrouve dans le second ; from : la part du second qui vient du premier ; words et now : leurs longueurs.
 */
export function likeness(a, b) {
  let same = 0;
  const [few, many] = a.m.size <= b.m.size ? [a.m, b.m] : [b.m, a.m];
  for (const [h, n] of few) same += Math.min(n, many.get(h) || 0);
  return { same, kept: a.words ? same / a.words : 0, from: b.words ? same / b.words : 0, words: a.words, now: b.words };
}

/** Identifiant court d'un jeu d'empreintes (pour savoir si deux appareils parlent de la même lecture). */
export function printsId(p) {
  let h = 0x811c9dc5;
  const n = p && p.h ? p.h.length : 0;
  for (let i = 0; i < n; i++) { h ^= p.h[i]; h = Math.imul(h, 0x01000193); h ^= p.w[i]; h = Math.imul(h, 0x01000193); }
  return `${n.toString(36)}-${(h >>> 0).toString(36)}`;
}

/** Une signature par partie (seg) : la même d'une lecture à l'autre tant que son texte n'a pas bougé. */
export function partIds(p) {
  const out = new Map();
  for (let i = 0; i < p.h.length; i++) {
    let h = out.has(p.seg[i]) ? out.get(p.seg[i]) : 0x811c9dc5;
    h ^= p.h[i]; h = Math.imul(h, 0x01000193); h ^= p.w[i]; h = Math.imul(h, 0x01000193);
    out.set(p.seg[i], h >>> 0);
  }
  return out;
}

/** Plus longue sous-suite croissante : rangs des éléments retenus (O(n log n)). */
function longestIncreasing(values) {
  const n = values.length;
  const tails = [];          // tails[k] = rang du plus petit dernier élément d'une suite de longueur k + 1
  const prev = new Int32Array(n).fill(-1);
  for (let i = 0; i < n; i++) {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (values[tails[mid]] < values[i]) lo = mid + 1; else hi = mid; }
    if (lo > 0) prev[i] = tails[lo - 1];
    tails[lo] = i;
  }
  const keep = [];
  for (let i = tails.length ? tails[tails.length - 1] : -1; i >= 0; i = prev[i]) keep.push(i);
  return keep.reverse();
}

/* ---------- Aligner deux lectures ----------
   Méthode « patience » : les phrases qui ne figurent qu'une fois de chaque côté servent d'ancres (celles qui se
   suivent dans le même ordre) ; entre deux ancres, on recommence sur le passage, où d'autres phrases deviennent
   uniques. Un passage sans ancre possible (phrases répétées : tableaux, listes, formules) est aligné au mieux,
   par plus longue sous-suite commune s'il est court, sinon occurrence par occurrence. */
const LCS_CELLS = 250000;   // taille maximale du tableau d'une plus longue sous-suite commune
const DEPTH_MAX = 40;

/** Ancres d'un passage : [rang dans a, rang dans b] des phrases uniques des deux côtés, dans l'ordre. */
function anchorsOf(ah, bh, a0, a1, b0, b1) {
  const inB = new Map();     // empreinte → rang dans b, ou −1 si elle y figure plusieurs fois
  for (let j = b0; j < b1; j++) inB.set(bh[j], inB.has(bh[j]) ? -1 : j);
  const inA = new Map();
  for (let i = a0; i < a1; i++) inA.set(ah[i], inA.has(ah[i]) ? -1 : i);
  const is = [];
  const js = [];
  for (let i = a0; i < a1; i++) {
    if (inA.get(ah[i]) !== i) continue;
    const j = inB.get(ah[i]);
    if (j === undefined || j < 0) continue;
    is.push(i);
    js.push(j);
  }
  return longestIncreasing(js).map(k => [is[k], js[k]]);
}

/** Plus longue sous-suite commune d'un passage court. */
function lcsPairs(ah, bh, a0, a1, b0, b1, pair) {
  const n = a1 - a0;
  const m = b1 - b0;
  const W = m + 1;
  const t = new Uint16Array((n + 1) * W);   // t[i·W + j] : longueur commune de a[a0+i…] et b[b0+j…]
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      t[i * W + j] = ah[a0 + i] === bh[b0 + j] ? t[(i + 1) * W + j + 1] + 1 : Math.max(t[(i + 1) * W + j], t[i * W + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (ah[a0 + i] === bh[b0 + j]) { pair[b0 + j] = a0 + i; i++; j++; }
    else if (t[(i + 1) * W + j] >= t[i * W + j + 1]) i++;
    else j++;
  }
}

/** Passage long et répétitif : la k-ième occurrence d'un côté va avec la k-ième de l'autre, dans l'ordre. */
function kthPairs(ah, bh, a0, a1, b0, b1, pair) {
  const where = new Map();
  for (let i = a0; i < a1; i++) { const l = where.get(ah[i]); if (l) l.push(i); else where.set(ah[i], [i]); }
  const taken = new Map();
  const is = [];
  const js = [];
  for (let j = b0; j < b1; j++) {
    const l = where.get(bh[j]);
    if (!l) continue;
    const k = taken.get(bh[j]) || 0;
    if (k >= l.length) continue;
    taken.set(bh[j], k + 1);
    is.push(l[k]);
    js.push(j);
  }
  for (const k of longestIncreasing(is)) pair[js[k]] = is[k];
}

/** Pour chaque phrase de b : le rang dans a de la même phrase restée en place, ou −1. Croissant. */
function alignPrints(ah, bh) {
  const pair = new Int32Array(bh.length).fill(-1);
  const todo = [[0, ah.length, 0, bh.length, 0]];
  while (todo.length) {
    let [a0, a1, b0, b1] = todo[todo.length - 1];
    const depth = todo.pop()[4];
    while (a0 < a1 && b0 < b1 && ah[a0] === bh[b0]) pair[b0++] = a0++;
    while (a0 < a1 && b0 < b1 && ah[a1 - 1] === bh[b1 - 1]) pair[--b1] = --a1;
    if (a0 >= a1 || b0 >= b1) continue;
    const anchors = depth < DEPTH_MAX ? anchorsOf(ah, bh, a0, a1, b0, b1) : [];
    if (anchors.length) {
      let pa = a0;
      let pb = b0;
      for (const [i, j] of anchors) {
        pair[j] = i;
        if (i > pa && j > pb) todo.push([pa, i, pb, j, depth + 1]);
        pa = i + 1;
        pb = j + 1;
      }
      if (a1 > pa && b1 > pb) todo.push([pa, a1, pb, b1, depth + 1]);
    } else if ((a1 - a0) * (b1 - b0) <= LCS_CELLS) lcsPairs(ah, bh, a0, a1, b0, b1, pair);
    else kthPairs(ah, bh, a0, a1, b0, b1, pair);
  }
  return pair;
}

/**
 * Ce qui revient. Du texte coupé à une lecture et remis en place à une lecture suivante (un déplacement en deux
 * temps, une suppression annulée) n'a été ni écrit ni coupé. Le « registre » retient les phrases retirées, lecture
 * après lecture : Map(empreinte → { n, w }).
 *   a, b      la lecture précédente et la nouvelle
 *   commit    true : le registre est mis à jour (phrases retirées en plus, phrases revenues en moins) ;
 *             false : simple coup d'œil, le registre ne bouge pas
 * Renvoie le nombre de mots revenus.
 */
export function restoredWords(ledger, a, b, { commit = true } = {}) {
  const A = counts(a);
  const B = counts(b);
  let back = 0;
  if (ledger.size) {
    for (const [h, e] of B) {
      const led = ledger.get(h);
      if (!led) continue;
      const added = e.n - (A.has(h) ? A.get(h).n : 0);
      if (added <= 0) continue;
      const k = Math.min(added, led.n);
      back += k * e.w;
      if (commit) { led.n -= k; if (!led.n) ledger.delete(h); }
    }
  }
  if (commit) {
    for (const [h, e] of A) {
      const gone = e.n - (B.has(h) ? B.get(h).n : 0);
      if (gone <= 0) continue;
      const led = ledger.get(h);
      if (led) led.n += gone;
      else ledger.set(h, { n: gone, w: e.w });
    }
    if (ledger.size > 20000) ledger.clear();     // une coupe énorme : on ne garde pas tout en mémoire
  }
  return back;
}

/** Combien de fois chaque phrase s'y trouve : Map(empreinte → { n, w }). */
function counts(p) {
  const m = new Map();
  for (let i = 0; i < p.h.length; i++) {
    const e = m.get(p.h[i]);
    if (e) e.n++;
    else m.set(p.h[i], { n: 1, w: p.w[i] });
  }
  return m;
}
const surplus = (e, h, A) => e.n - (A.has(h) ? A.get(h).n : 0);

/**
 * Le même registre, sur plusieurs jours : cuts = [{ day, led }], du plus ancien au plus récent. Une ancienne version du fichier donnée par
 * erreur le jeudi, la bonne le lundi : ce qui revient n'a pas été écrit lundi, ni coupé jeudi. Rend, du plus récent au plus ancien, ce qui
 * est revenu de chacun : [{ cut, words }], most mots en tout au plus ; ces phrases quittent le registre.
 */
export function wordsBack(cuts, a, b, most = Infinity) {
  const A = counts(a);
  const more = [];
  for (const [h, e] of counts(b)) { const n = surplus(e, h, A); if (n > 0) more.push({ h, n, w: e.w }); }
  const out = [];
  let room = most;
  for (const cut of cuts.slice().reverse()) {
    let words = 0;
    for (const x of more) {
      const led = x.n > 0 ? cut.led.get(x.h) : null;
      if (!led) continue;
      const k = Math.min(x.n, led.n);
      words += k * x.w;
      x.n -= k;
      led.n -= k;
      if (!led.n) cut.led.delete(x.h);
    }
    words = Math.min(words, room);
    room -= words;
    if (words > 0) out.push({ cut, words });
  }
  return out;
}
/** Ce que b n'a plus entre au registre de ce jour-là. out : un document remplacé par un autre, dont le départ n'a rien retiré à la journée. */
export function keepCut(cuts, day, a, b, out = false) {
  const B = counts(b);
  let cut = cuts.find(c => c.day === day && !c.out === !out);
  for (const [h, e] of counts(a)) {
    const n = surplus(e, h, B);
    if (n <= 0) continue;
    if (!cut) cuts.push(cut = { day, led: new Map(), ...(out ? { out: 1 } : {}) });
    const led = cut.led.get(h);
    if (led) led.n += n;
    else cut.led.set(h, { n, w: e.w });
  }
  // De très grosses coupes : on ne garde pas tout en mémoire, les plus anciennes s'oublient d'abord
  while (cuts.reduce((s, c) => s + c.led.size, 0) > 20000) cuts.shift();
}
/**
 * Les phrases que b a de plus que a, et qui étaient déjà dans le document, là où on ne les suivait pas (rest) : une partie retirée du plan
 * puis réunie à sa voisine, un morceau d'annexe remonté dans un chapitre. Elles n'ont pas été écrites à l'instant. but : les registres des
 * coupes, qui savent mieux ce que devient la journée où elles sont parties. still : ce que l'on ne suit toujours pas ; une phrase qui y est
 * encore n'en est pas partie (la même, écrite ailleurs, est bien nouvelle).
 */
export function alreadyThere(rest, a, b, but = [], still = null) {
  const A = counts(a);
  const [R, S] = [counts(rest), still ? counts(still) : new Map()];
  const more = new Map();
  for (const [h, e] of counts(b)) {
    const n = R.has(h) ? Math.min(surplus(e, h, A), surplus(R.get(h), h, S)) : 0;
    if (n > 0 && !but.some(c => c.led.has(h))) more.set(h, n);
  }
  const keep = [];
  for (let i = 0; more.size && i < rest.h.length; i++) {
    const n = more.get(rest.h[i]) || 0;
    if (n > 0) { keep.push(i); more.set(rest.h[i], n - 1); }
  }
  return { h: Uint32Array.from(keep, i => rest.h[i]), w: Uint16Array.from(keep, i => rest.w[i]), seg: Int32Array.from(keep, i => rest.seg[i]) };
}

/**
 * Compare deux lectures d'un document. a : l'ancienne ({ h, w }), b : la nouvelle ({ h, w, seg }).
 * Renvoie, en mots :
 *   written    écrit : phrases nouvelles, sans phrase disparue au même endroit, et la suite d'une phrase qu'on a finie
 *   reworked   retravaillé : phrases nouvelles qui en remplacent d'autres, au même endroit
 *   mended     … dont corrigé : autant de phrases qu'avant à cet endroit, et celle-ci a autant de mots, à un près
 *   cut        coupé : phrases disparues que rien ne remplace
 *   moved      déplacé : phrases retrouvées ailleurs (ni écrites ni coupées)
 *   kept       resté en place
 *   parts      Map(partie de la nouvelle lecture → { written, reworked, cut })
 *   similar    part de l'ancienne lecture qu'on retrouve dans la nouvelle (0 à 1)
 * written - cut est exactement l'écart du nombre de mots entre les deux lectures.
 */
export function comparePrints(a, b) {
  const na = a && a.h ? a.h.length : 0;
  const nb = b && b.h ? b.h.length : 0;
  const res = { written: 0, reworked: 0, mended: 0, cut: 0, moved: 0, kept: 0, parts: new Map(), similar: na ? 0 : 1 };
  const part = s => { let p = res.parts.get(s); if (!p) { p = { written: 0, reworked: 0, cut: 0 }; res.parts.set(s, p); } return p; };
  const segOf = j => (b.seg && j >= 0 && j < nb ? b.seg[j] : -1);
  if (!na && !nb) return res;

  // 1. Les phrases restées en place
  const inPlace = na && nb ? alignPrints(a.h, b.h) : new Int32Array(nb).fill(-1);
  const usedA = new Uint8Array(na);
  for (let j = 0; j < nb; j++) if (inPlace[j] >= 0) usedA[inPlace[j]] = 1;

  // 2. Les phrases déplacées : disparues d'un endroit, retrouvées telles quelles à un autre
  const lost = new Map();            // empreinte → rangs dans a des phrases qui ne sont plus à leur place
  for (let i = 0; i < na; i++) {
    if (usedA[i]) continue;
    const l = lost.get(a.h[i]);
    if (l) l.push(i); else lost.set(a.h[i], [i]);
  }
  const movedFrom = new Int32Array(nb).fill(-1);
  if (lost.size) {
    const taken = new Map();
    for (let j = 0; j < nb; j++) {
      if (inPlace[j] >= 0) continue;
      const l = lost.get(b.h[j]);
      if (!l) continue;
      const k = taken.get(b.h[j]) || 0;
      if (k >= l.length) continue;
      taken.set(b.h[j], k + 1);
      movedFrom[j] = l[k];
      usedA[l[k]] = 1;
    }
  }

  // 3. Ce qu'on retrouve. Mêmes lettres découpées autrement (« aujourd hui » devenu « aujourd'hui ») :
  //    l'écart de mots est écrit ou coupé.
  let common = 0;
  for (let j = 0; j < nb; j++) {
    const from = inPlace[j] >= 0 ? inPlace[j] : movedFrom[j];
    if (from < 0) continue;
    const was = a.w[from];
    const now = b.w[j];
    common += was;
    if (now !== was) {
      const p = part(segOf(j));
      if (now > was) { p.written += now - was; res.written += now - was; }
      else { p.cut += was - now; res.cut += was - now; }
    }
    if (inPlace[j] >= 0) res.kept += Math.min(was, now); else res.moved += Math.min(was, now);
  }
  let oldWords = 0;
  for (let i = 0; i < na; i++) oldWords += a.w[i];
  res.similar = oldWords ? common / oldWords : 1;

  // 4. Entre deux phrases restées en place : ce qui a disparu d'un côté, ce qui est apparu de l'autre.
  let ia = 0;
  let jb = 0;
  let before = -1;                   // rang (dans b) de la phrase restée en place qui précède le passage
  const letters = b && LETTERS.get(b);
  for (let end = 0; end <= nb; end++) {
    if (end < nb && inPlace[end] < 0) continue;
    const endA = end < nb ? inPlace[end] : na;
    // Une phrase qu'on n'avait pas finie d'écrire ouvre la nouvelle, mot pour mot : ces mots-là sont restés. Ni l'écrit ni le coupé n'en changent
    const begun = new Map();         // rang dans b → les mots qu'elle avait déjà
    if (letters && jb < end) {
      const open = new Map();
      for (let i = ia; i < endA; i++) if (!usedA[i]) open.set(a.h[i], i);
      for (let j = jb; j < end && open.size; j++) {
        const h = movedFrom[j] < 0 ? begunAs(letters[j], open) : 0, i = open.get(h);
        if (!h || a.w[i] > b.w[j]) continue;
        begun.set(j, a.w[i]);
        usedA[i] = 1;
        res.kept += a.w[i];
        open.delete(h);
      }
    }
    let gone = 0;
    const was = [], now = [];        // les mots des phrases disparues, et des nouvelles
    for (let i = ia; i < endA; i++) if (!usedA[i]) { gone += a.w[i]; was.push(a.w[i]); }
    for (let j = jb; j < end; j++) if (movedFrom[j] < 0 && !begun.has(j)) now.push(b.w[j]);
    if (was.length === now.length) was.forEach((n, k) => { if (Math.abs(n - now[k]) < 2) res.mended += Math.min(n, now[k]); });
    // Les phrases nouvelles absorbent d'abord ce qui a disparu au même endroit (retravaillé), le reste est écrit
    let last = -2;
    for (let j = jb; j < end; j++) {
      if (movedFrom[j] >= 0) continue;
      const n = b.w[j] - (begun.get(j) || 0);
      const re = Math.min(n, gone);
      const p = part(segOf(j));
      p.reworked += re; res.reworked += re;
      p.written += n - re; res.written += n - re;
      gone -= re;
      last = segOf(j);
    }
    if (gone > 0) {
      // Rien (ou pas assez) en face : coupé, là où se trouvait le passage
      const at = last !== -2 ? last : before >= 0 ? segOf(before) : end < nb ? segOf(end) : -1;
      part(at).cut += gone;
      res.cut += gone;
    }
    ia = endA + 1;
    jb = end + 1;
    before = end;
  }
  return res;
}
