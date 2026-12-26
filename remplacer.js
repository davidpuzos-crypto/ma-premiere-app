/* ============================================================
   Le Journal de Bord : rechercher et remplacer, dans un texte ou dans tous.

   Sans écran (write.js montre la liste et enregistre) : ce que l'on cherche (query), les passages d'un texte ou d'un titre
   qui le contiennent (passages, inTitle), ce que chacun devient (becomes), et le remplacement lui-même (swapIn, retitled).
============================================================ */
import { SearchQuery } from './vendor/prosemirror/pm.js';
import { schema, N } from './schema.js';

/* L'éditeur écrit une apostrophe courbe, et une espace insécable devant « ? » ou « : » ; au clavier, on cherche avec les
   signes ordinaires. Les unes valent les autres. */
const QUOTES = /['’‘]/g;
const SPACES = /[ \u00A0\u202F]/g;
const plain = s => s.replace(QUOTES, '\'').replace(SPACES, ' ');
const pattern = s => plain(s).replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&').replace(QUOTES, '[\'’‘]').replace(SPACES, '[ \\u00A0\\u202F]');

/** Ce que l'on cherche, pour l'éditeur : majuscules ou non, comme on l'a tapé ou au milieu d'un mot. */
export const query = (search, filter = null) => new SearchQuery({ search: pattern(search), regexp: true, caseSensitive: false, filter });

const up = s => s.toLocaleUpperCase('fr');
const low = s => s.toLocaleLowerCase('fr');
const isCap = c => c !== low(c);
const isSmall = c => c !== up(c);
/** Tout en capitales, comme dans un titre. */
const shouts = s => (s.match(/\p{L}/gu) || []).length > 1 && !isSmall(s);

const LETTER = /[\p{L}\p{N}\p{M}]/u;
// « dit-il » contient bien le mot « dit » ; « Jean-Pierre » n'est pas « Jean », ni « grand-mère » « mère »
const TURNED = /^-(?:t-)?(?:je|tu|ils?|elles?|on|nous|vous|ce|les?|la|lui|leur|moi|toi|y|en|ci|là)(?![\p{L}\p{N}])/iu;
const isWhole = (is, before, after) => (!LETTER.test(is[0]) || !/[\p{L}\p{N}\p{M}]-?$/u.test(before))
  && (!LETTER.test(is[is.length - 1]) || !/^-?[\p{L}\p{N}\p{M}]/u.test(after) || TURNED.test(after));
/** Cherché avec une majuscule, c'est un nom : « marchand » n'est pas « Marchand ». Sans majuscule, les deux conviennent. */
const asTyped = (is, search) => search === low(search) || plain(is) === plain(search) || shouts(is);
const tail = s => (s.match(/[\p{L}\p{N}\p{M}-]*$/u) || [''])[0];
const head = s => (s.match(/^[\p{L}\p{N}\p{M}-]*/u) || [''])[0];

/** exact : le mot entier, avec sa majuscule si on l'a tapée ; word : le mot où il se trouve. */
const one = (is, search, before, after, more) => ({ is, before, after, exact: isWhole(is, before, after) && asTyped(is, search), word: tail(before) + is + head(after), ...more });

/** Le texte d'un bloc, un caractère par position : une note, une citation, un saut de ligne y gardent leur place (sign : par quel signe). */
export function chars(node, sign = () => '\ufffc') {
  let s = '';
  node.forEach(n => { s += n.isText ? n.text : sign(n).repeat(n.nodeSize); });
  return s;
}
/** Ce qu'on en lit, d'un endroit à l'autre : sans les notes. */
function read(node, a, b) {
  let s = '';
  node.forEach((n, at) => {
    if (at + n.nodeSize <= a || at >= b) return;
    if (n.isText) s += n.text.slice(Math.max(0, a - at), b - at);
    else if (n.type === N.citation) s += n.textContent;
    else if (n.type !== N.footnote) s += ' ';
  });
  return s;
}

/**
 * Les passages d'un texte qui contiennent ce que l'on cherche, dans l'ordre : [{ from, to, is, before, after, exact, word, fixed, at }].
 * fixed : le texte d'une citation ou de la bibliographie ; il vient de sa source et ne se remplace pas. at : 'note', 'head' ou ''.
 */
export function passages(doc, search) {
  const re = new RegExp(pattern(search), 'giu');
  const out = [];
  doc.descendants((node, pos) => {
    if (!node.inlineContent) return true;
    const text = chars(node);
    const fixed = node.type === N.citation || !!node.attrs.bib;
    for (const m of text.matchAll(re)) {
      const a = m.index;
      const b = a + m[0].length;
      if (b === a) continue;
      out.push(one(m[0], search, read(node, 0, a), read(node, b, node.content.size), {
        from: pos + 1 + a, to: pos + 1 + b, fixed, at: node.type === N.footnote ? 'note' : node.type === N.heading ? 'head' : '',
        // Un mot supprimé emporte l'une des deux espaces qui l'entouraient
        gap: /\s/.test(text[a - 1] || '') && (b === text.length || /[\s.,)…]/.test(text[b])) ? -1 : !a && /\s/.test(text[b] || '') ? 1 : 0,
      }));
    }
    return true;                       // ses notes et ses citations
  });
  return out.sort((x, y) => x.from - y.from);
}

/** Les mêmes, dans un titre du plan : i, sa place dans le titre. */
export function inTitle(title, search) {
  return [...String(title || '').matchAll(new RegExp(pattern(search), 'giu'))].filter(m => m[0])
    .map(m => one(m[0], search, title.slice(0, m.index), title.slice(m.index + m[0].length), { i: m.index, fixed: false, at: 'head' }));
}

/** Ce que devient un passage : ce qu'on a tapé, avec la majuscule qu'il avait. */
export function becomes(is, search, by) {
  if (!by) return '';
  if (shouts(is) && !shouts(search)) return up(by);
  const [a] = is;
  const [b] = search;
  const [c] = by;
  if (isCap(a) && isSmall(b)) return up(c) + by.slice(c.length);
  if (isSmall(a) && isCap(b)) return low(c) + by.slice(c.length);
  return by;
}

/** Ces passages remplacés, du dernier au premier, chacun avec sa mise en forme. tr : une transaction, ou Transform(doc). */
export function swapIn(tr, list, search, by) {
  for (const x of [...list].sort((a, b) => b.from - a.from)) {
    const text = becomes(x.is, search, by);
    if (text) tr.replaceWith(x.from, x.to, schema.text(text, tr.doc.resolve(x.from).marksAcross(tr.doc.resolve(x.to)) || undefined));
    else tr.delete(x.from + Math.min(0, x.gap), x.to + Math.max(0, x.gap));
  }
  return tr;
}
/** Un titre du plan, ces passages remplacés. */
export function retitled(title, list, search, by) {
  let s = title;
  for (const x of [...list].sort((a, b) => b.i - a.i)) s = s.slice(0, x.i) + becomes(x.is, search, by) + s.slice(x.i + x.is.length);
  return s.replace(/ {2,}/g, ' ').trim();
}

/** Quelques mots autour d'un passage, pour le reconnaître : [avant, lui, après]. */
export function around({ before, is, after }, a = 30, z = 44) {
  const left = before.length > a ? `…${before.slice(-a).replace(/^\S*\s+(?=\S)/, '')}` : before.trimStart();
  const right = after.length > z ? `${after.slice(0, z).replace(/(\S)\s+\S*$/, '$1')}…` : after.trimEnd();
  return [left, is, right];
}
