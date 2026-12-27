/* ============================================================
   DÉCOUPE — les passages d'un texte que lit le détecteur
   Calculs seuls : ni page, ni réseau, ni autre module. Rien n'est gardé.

   Les seuils du détecteur (detecteur-modele.js) ont été réglés avec CE fichier : la même découpe, le même nettoyage. Changer ici
   une règle change les notes : il faut alors refaire les réglages. D'où VERSION, écrite aussi à côté des seuils.

   passagesOf(blocks) : blocks = [{ text, kind }], comme blocksOf() de relecture.js (kind : 'p' un paragraphe, 'h' un titre,
   'q' une citation longue, autre chose : ignoré ; text a une lettre par place du document, \ufffc pour une note ou une citation).
   Rend [{ from: [bloc, lettre], to: [bloc, lettre], words, text }], dans l'ordre :
     from, to   le passage, du premier au dernier mot (to : juste après la dernière lettre, comme pour slice)
     words      ses mots, comptés dans text
     text       ce que lit le modèle

   Un passage : des paragraphes entiers qui se suivent, de 150 à 400 mots, 200 si possible. Il s'arrête à un titre dès qu'il le
   peut : ce que l'on écrit dans une partie ne change pas les passages des autres. Un paragraphe trop long se coupe entre deux
   phrases. Moins de 150 mots en tout : aucun passage, cela ne se juge pas.

   Ce qui n'est pas lu, parce que ce n'est pas de la personne ou que ce ne sont pas des phrases : titres, citations longues,
   citations entre guillemets de plus de huit mots, parenthèses et crochets (les références y sont), appels de note,
   puces courtes, légendes, bibliographie, passages dans une autre langue. Ni les résumés (brief) : le modèle s'y trompe quatre à six fois plus.
============================================================ */
export const VERSION = 1;
export const SHORTEST = 150;       // mots : en dessous, on ne juge pas
export const LONGEST = 400;        // au-dessus, on coupe
export const AIM = 200;            // assez pour fermer un passage à la fin d'un paragraphe
const QUOTED = 8;                  // une citation plus longue n'est pas lue
const ASIDE = 300;                 // lettres : une parenthèse plus longue est du texte
const HOLE = '\ufffc';

const LETTER = /[\p{L}\p{N}]/u;
/** Les mots : ce que séparent les espaces, s'il y a au moins une lettre ou un chiffre. */
export const wordsIn = s => { let n = 0; for (const w of s.split(/\s+/)) if (LETTER.test(w)) n++; return n; };

/* ------------------------------------------------------------
   CE QUI NE SE LIT PAS : des places [début, fin] dans le paragraphe, dans l'ordre
------------------------------------------------------------ */
/** Les citations entre guillemets de plus de huit mots, guillemets compris. Jamais refermée : jusqu'au bout. */
function quotes(s, out) {
  let deep = 0;
  let from = 0;
  const take = (a, b) => { if (wordsIn(s.slice(a, b)) > QUOTED) out.push([a, b]); };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '«' || c === '“' || c === '„') { if (!deep++) from = i; }
    else if ((c === '»' || c === '”') && deep) { if (!--deep) take(from, i + 1); }
    else if (c === '"' && !deep && !LETTER.test(s[i - 1] || '')) {
      const end = s.indexOf('"', i + 1);
      if (end > 0) { take(i, end + 1); i = end; }
    }
  }
  if (deep) take(from, s.length);
}
/** Les parenthèses et les crochets, avec l'espace qui précède. */
function asides(s, out) {
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '(' && s[i] !== '[') continue;
    let deep = 0;
    let end = -1;
    for (let j = i; j < s.length && j <= i + ASIDE; j++) {
      if (s[j] === '(' || s[j] === '[') deep++;
      else if ((s[j] === ')' || s[j] === ']') && !--deep) { end = j + 1; break; }
    }
    if (end < 0) continue;
    let a = i;
    while (/\s/.test(s[a - 1] || '')) a--;
    out.push([a, end]);
    i = end - 1;
  }
}
/** Les appels de note : la place d'une note de l'éditeur, un petit chiffre, un chiffre collé au mot (texte venu d'un PDF). */
function calls(s, out) {
  for (const m of s.matchAll(/\s*\ufffc+/g)) out.push([m.index, m.index + m[0].length]);
  for (const m of s.matchAll(/(\p{L}{3}|[»"”.,;:!?…)])([¹²³⁰⁴-⁹][¹²³⁰⁴-⁹,]*)/gu)) out.push([m.index + m[1].length, m.index + m[0].length]);
  for (const m of s.matchAll(/([a-zà-öø-ÿœæ]{3}|[a-zà-öø-ÿœæ»”"][.!?…]|[»”"])(\d{1,3})(?=[\s.,;:!?)»”"]|$)/g)) out.push([m.index + m[1].length, m.index + m[0].length]);
}
/** Dans un paragraphe à plusieurs lignes, les lignes qui sont des puces ou des bouts de phrase. */
function rows(s, out) {
  if (!s.includes('\n')) return;
  let a = 0;
  for (const row of s.split('\n')) { if (!isProse(row)) out.push([a, a + row.length]); a += row.length + 1; }
}
function holesOf(s) {
  const all = [];
  quotes(s, all); asides(s, all); calls(s, all); rows(s, all);
  all.sort((x, y) => x[0] - y[0] || y[1] - x[1]);
  const out = [];
  for (const [a, b] of all) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b); else out.push([a, b]);
  }
  return out;
}

/* ------------------------------------------------------------
   UNE SEULE FORME : apostrophes, guillemets, tirets, espaces, ligatures. Les mots et leur ordre ne changent pas.
------------------------------------------------------------ */
const LIGATURES = { '\ufb00': 'ff', '\ufb01': 'fi', '\ufb02': 'fl', '\ufb03': 'ffi', '\ufb04': 'ffl', '\ufb05': 'st', '\ufb06': 'st' };
export function tidy(s) {
  return s.normalize('NFC')
    .replace(/[\ufb00-\ufb06]/g, c => LIGATURES[c])
    .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff\ufffc]/g, '')
    .replace(/\s+/g, ' ')
    // la mise en forme restée en lettres : **gras**, *italique*, titres et puces en début de ligne
    .replace(/^ ?(?:#{1,6}|>|[-*+•·▪►➢✓●○◦–—]) +/, '').replace(/\*{2,3}([^*]+)\*{2,3}/g, '$1').replace(/__([^_]+)__/g, '$1').replace(/(^|[^\p{L}\p{N}*])\*([^\s*][^*]*)\*/gu, '$1$2').replace(/`([^`]+)`/g, '$1')
    .replace(/[\u2019\u2018\u02bc\u02b9\u2032\u0060\u00b4\u201b\uff07]/g, '\'').replace(/(^|[^\p{L}])([cdjlmnst]|qu)' +(?=\p{L})/giu, '$1$2\'')
    .replace(/''/g, '"').replace(/[«\u2039] */g, '"').replace(/ *[»\u203a]/g, '"').replace(/[\u201c-\u201f\u2033\uff02]/g, '"')
    .replace(/…/g, '...').replace(/[\u2010\u2011\u00ac]/g, '-').replace(/(\d) ?[\u2012-\u2015\u2212] ?(?=\d)/g, '$1-').replace(/([^ ]) *[\u2012-\u2015\u2212] *(?=[^ \d])/g, '$1 – ').replace(/[\u2012\u2014\u2015\u2212]/g, '–').replace(/([^ ]) - (?=[^ ])/g, '$1 – ')
    // ce que laissent les trous : deux ponctuations qui se suivent, un guillemet vide
    .replace(/"\s*"/g, '').replace(/([,;:]) *(?=[.,;:!?](?: |$))/g, '').replace(/ +/g, ' ')
    .replace(/ +(?=[,.)\]](?:[ ,;:.)"]|$))/g, '').replace(/([([]) +/g, '$1').replace(/([\p{L}\p{N})\]"'%.]) *([;:!?]|[!?]{2,3})(?= |$|[")])/gu, '$1 $2').replace(/(\d) *%/g, '$1 %')
    .trim();
}
/** Ce que lit le modèle, de la lettre a à la lettre b d'un paragraphe. */
function readable(s, a, b, holes) {
  let out = '';
  let at = a;
  for (const [x, y] of holes) { if (y <= a || x >= b) continue; out += s.slice(at, Math.max(at, x)) + ' '; at = Math.max(at, y); }
  return tidy(at < b ? out + s.slice(at, b) : out);
}
/** Le même nettoyage, pour un paragraphe seul. */
export const cleaned = s => readable(s, 0, s.length, holesOf(s));

/* ------------------------------------------------------------
   CE QUI EST UN PARAGRAPHE DE LA PERSONNE, EN FRANÇAIS
------------------------------------------------------------ */
/** Les petits mots du français : ils en font près de la moitié. Une bibliographie en a peu, une autre langue presque pas. */
const SMALL = new Set(('le la les de des du un une et en que qui dans pour par sur au aux ce cette ces se ne pas est sont plus avec il elle on nous vous ils elles mais ou où donc comme son sa ses leur leurs d l qu n s c j m t y a ont été être avoir était étaient cet si je me mon ma mes tu te ton ta tes notre nos votre vos même aussi très peut entre sans sous dont lorsque puis').split(' '));
export function frenchness(s) { const w = s.toLowerCase().match(/\p{L}+/gu) || []; let n = 0; for (const x of w) if (SMALL.has(x)) n++; return w.length ? n / w.length : 0; }
/** L'espagnol partage avec le français « de, la, que, en, un, se » : ce sont ses mots à lui qui le trahissent. */
const SPANISH = new Set('el los las del con por para una como pero más muy este esta'.split(' '));
function spanish(s) { const w = s.toLowerCase().match(/\p{L}+/gu) || []; let n = 0; for (const x of w) if (SPANISH.has(x)) n++; return w.length ? n / w.length : 0; }
const ENDS = /[.!?…]["»”)\s]*$/;
const CAPTION = /^\W*(?:tableau|figure|fig\.|graphique|schéma|source|photo|photographie|carte|illustration|encadré|image|légende|annexe|nb)\s*(?:n°\s*)?\d*\s*[:.–—-]/i;
const ENTRY = /^\W*\p{Lu}[\p{L}'’ -]{1,30},? (?:\p{Lu}\.|\p{Lu}\p{L}+)|^\W*\[?\d{1,3}[\].] /u;      // Nom, P. ; [12]
const PRINTED = /\b(?:1[5-9]|20)\d\d\b[\s\S]*(?:\bpp?\. ?\d|\bvol\b|\bn° ?\d|éd\.|\béditions?\b|\bpresses\b|\bin\b|\bdoi\b|https?:|\d+ ?[-–] ?\d+)|(?:\bpp?\. ?\d|\bvol\b|éd\.|\béditions?\b|\bpresses\b|\bdoi\b|https?:)[\s\S]*\b(?:1[5-9]|20)\d\d\b/i;
/** Des phrases, pas une puce courte ni un bout de ligne. */
function isProse(t) { const n = wordsIn(t); return n >= 12 && (n >= 25 || ENDS.test(t)); }
function isTheirs(raw, text) {
  if (!isProse(text) || CAPTION.test(raw)) return false;
  const fr = frenchness(text);
  if (fr < 0.25 || (fr < 0.36 && wordsIn(raw) < 90 && ENTRY.test(raw) && PRINTED.test(raw))) return false;
  if (spanish(text) > 0.08) return false;
  return (text.match(/\d/g) || []).length / text.length < 0.12;       // un tableau recopié
}

/* ------------------------------------------------------------
   LES PHRASES : seulement les endroits où l'on peut couper un paragraphe trop long
------------------------------------------------------------ */
const ABBREVIATED = new Set('M Mme MM Mlle Dr Pr cf Cf p pp ex etc chap art vol éd ed eds dir fig av op ibid al n no t coll trad s env resp St Ste vs tab sect réf suppl N P'.split(' '));
function stopsOf(s, holes) {
  const out = [];
  let h = 0;
  for (const m of s.matchAll(/\s+/g)) {
    const next = m.index + m[0].length;
    while (h < holes.length && holes[h][1] <= m.index) h++;
    if (h < holes.length && holes[h][0] < m.index && next < holes[h][1]) continue;       // au milieu d'une citation, d'une parenthèse
    let i = m.index - 1;
    while (s[i] === HOLE || /[\d¹²³⁰⁴-⁹]/.test(s[i] || '')) i--;                         // l'appel de note qui suit le point
    if (/[»"”)\]]/.test(s[i] || '')) { i--; if (/\s/.test(s[i] || '')) i--; }
    if (!/[.!?…]/.test(s[i] || '')) continue;
    const [word] = /\p{L}*$/u.exec(s.slice(Math.max(0, i - 6), i));
    if (s[i] === '.' && (ABBREVIATED.has(word) || /^\p{Lu}$/u.test(word))) continue;
    if (/^[«"“'(\[]?\s?[\p{Lu}\d]/u.test(s.slice(next, next + 4))) out.push([m.index, next]);
  }
  return out;
}

/* ------------------------------------------------------------
   LES PASSAGES
------------------------------------------------------------ */
function unitOf(raw, block) {
  const holes = holesOf(raw);
  const text = readable(raw, 0, raw.length, holes);
  if (!isTheirs(raw, text)) return null;
  const a = raw.search(/\S/);
  return { block, raw, holes, a, b: raw.trimEnd().length, text, words: wordsIn(text), head: false };
}
const part = (u, a, b) => { const text = readable(u.raw, a, b, u.holes); return { ...u, a, b, text, words: wordsIn(text), head: a === u.a && u.head }; };
/** Entre deux mots, hors des trous, dans l'ordre. */
function* gapsOf(u) {
  const gap = /\s+/g;
  gap.lastIndex = u.a;
  for (let m = gap.exec(u.raw); m; m = gap.exec(u.raw)) { const [x, y] = [m.index, m.index + m[0].length]; if (y < u.b && !u.holes.some(([a, b]) => a < x && y < b)) yield [x, y]; }
}
/** Coupe un paragraphe entre deux phrases, au plus près de `want` mots, chaque bout ayant de `min` à `max` mots pour le premier. Sans phrase : entre deux mots. */
function split(u, want, min, max) {
  const pick = stops => {
    let best = null;
    for (const [x, y] of stops) {
      if (x <= u.a) continue;
      if (x >= u.b) break;
      const n = wordsIn(readable(u.raw, u.a, x, u.holes));
      if (n > max + 20) break;                                     // plus loin, il y en a encore plus : un paragraphe de cent pages ne se relit pas en entier à chaque coupe
      if (n < min || n > max || n >= u.words) continue;
      if (!best || Math.abs(n - want) < Math.abs(best.n - want)) best = { x, y, n };
    }
    return best;
  };
  u.stops = u.stops || stopsOf(u.raw, u.holes);
  const best = pick(u.stops) || pick(gapsOf(u));
  return best ? [part(u, u.a, best.x), part(u, best.y, u.b)] : null;
}
const sum = units => units.reduce((n, u) => n + u.words, 0);
/** Deux morceaux de 150 à 400 mots avec des paragraphes qui en font trop pour un seul : au bord de paragraphe le plus proche du milieu. */
function halves(units) {
  const total = sum(units);
  const fits = n => n >= SHORTEST && n <= LONGEST && total - n >= SHORTEST && total - n <= LONGEST;
  let best = 0;
  let n = 0;
  let near = Infinity;
  units.forEach((u, i) => { n += u.words; if (i < units.length - 1 && fits(n) && Math.abs(n - total / 2) < near) { near = Math.abs(n - total / 2); best = i + 1; } });
  if (best) return [units.slice(0, best), units.slice(best)];
  n = 0;
  for (let i = 0; i < units.length; i++) {
    const u = units[i];
    if (n + u.words > total / 2) {
      const two = split(u, total / 2 - n, Math.max(1, SHORTEST - n, total - LONGEST - n), Math.min(LONGEST - n, total - SHORTEST - n));
      return two ? [[...units.slice(0, i), two[0]], [two[1], ...units.slice(i + 1)]] : [units];
    }
    n += u.words;
  }
  return [units];
}
function cut(units) {
  const out = [];
  let cur = [];
  let n = 0;
  const close = () => { out.push(cur); cur = []; n = 0; };
  const rest = units.slice();
  while (rest.length) {
    const u = rest.shift();
    if (n + u.words <= LONGEST) { cur.push(u); n += u.words; if (n >= AIM) close(); continue; }
    if (n >= SHORTEST) { close(); rest.unshift(u); continue; }
    const total = n + u.words;                                     // un paragraphe trop long pour la place qui reste : des morceaux de même taille
    const two = split(u, total / Math.max(2, Math.round(total / 270)) - n, Math.max(1, SHORTEST - n), LONGEST - n);
    if (!two) { cur.push(u); close(); continue; }
    cur.push(two[0]); close(); rest.unshift(two[1]);
  }
  if (cur.length) {
    const last = out.pop();
    if (!last) out.push(cur);
    else if (sum(last) + n <= LONGEST) out.push([...last, ...cur]);
    else if (n >= SHORTEST) out.push(last, cur);
    else out.push(...halves([...last, ...cur]));
  }
  return out;
}

export function passagesOf(blocks) {
  const parts = [];                                                // ce qui est sous un titre, ou sous plusieurs si c'est court
  let head = false;
  blocks.forEach((b, i) => {
    if (b.kind === 'h') { head = true; return; }
    if (b.kind !== 'p' || !b.text || b.brief) return;
    const u = unitOf(b.text, i);
    if (!u) return;
    u.head = head;
    head = false;
    const last = parts[parts.length - 1];
    if (!last || (u.head && sum(last) >= SHORTEST)) parts.push([u]); else last.push(u);
  });
  if (parts.length > 1 && sum(parts[parts.length - 1]) < SHORTEST) { const last = parts.pop(); parts[parts.length - 1].push(...last); }
  const out = [];
  for (const units of parts) {
    for (const p of cut(units)) {
      const words = sum(p);
      if (words < SHORTEST) continue;
      const first = p[0];
      const last = p[p.length - 1];
      out.push({ from: [first.block, first.a], to: [last.block, last.b], words, text: p.map(u => u.text).join(' ') });
    }
  }
  return out;
}
