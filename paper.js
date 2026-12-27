/* ============================================================
   LA FEUILLE — un texte écrit dans le Journal, hors du navigateur
   Tout ce qui se calcule sur un texte de l'éditeur (« Écrire ») :
   mots, signes, pages, plan, empreintes, export (Word, Markdown,
   HTML, texte brut) et import (Word, Markdown, texte brut).

   Un texte est un arbre { type, attrs, content, marks, text } : le
   format JSON de ProseMirror, celui dans lequel il est enregistré.
     blocs   paragraph { align, ind }, heading { level 1..3, id, align },
             blockquote [paragraph+], bullet_list / ordered_list
             { order } [list_item+], list_item [paragraph, bloc*],
             table [table_row [table_cell ou table_header
             { colspan, rowspan, colwidth } [paragraphes, listes]]],
             figure { id, w, align, nw, nh, alt } [légende : text*],
             scene_break, page_break
     ligne   text (marks), hard_break, footnote [text*]
     marques link { href }, font { name }, size { z }, color { c },
             strong, em, underline, strike, sup, sub, highlight { color }

   Une image n'est pas dans l'arbre : figure n'en garde que
   l'identifiant, la place et la légende ; les octets sont gardés à
   part (images.js) et remis à l'export dans book.images.

   Les pages sont celles d'une feuille A4 mise en page comme le
   ferait Word (pages.js) : le compte ne dépend ni de l'écran ni des
   polices installées, il est le même sur tous les appareils.

   Logique pure (sauf fromDocx, qui lit du XML avec le navigateur),
   testée dans tests/core.test.mjs.
============================================================ */
import { countWords } from './outline.js';
import { layoutPages, fontOf, textWidth, A4 } from './pages.js';
import { printer } from './prints.js';
import { titleScore } from './core.js';
import { openZip, makeZip } from './zip.js';

/* ------------------------------------------------------------
   MISE EN PAGE — ce que l'utilisateur règle
------------------------------------------------------------ */
/**
 * Les polices proposées portent le nom qu'elles ont dans Word : le fichier exporté s'ouvre avec la bonne. Un téléphone
 * ou une tablette ne les a pas toutes : le site déclare alors sous le même nom un équivalent libre, de mêmes chasses
 * quand il existe (polices.css). `alt` : ce que prend un autre logiciel, dans une page exportée.
 */
export const FACES = [
  { name: 'Times New Roman', group: 'Classiques', alt: 'Times, "Liberation Serif", Tinos, serif' },
  { name: 'Garamond', group: 'Classiques', alt: '"EB Garamond", "Adobe Garamond Pro", Georgia, serif' },
  { name: 'Georgia', group: 'Classiques', alt: 'Gelasio, "Times New Roman", serif' },
  { name: 'Cambria', group: 'Classiques', alt: 'Caladea, Georgia, serif' },
  { name: 'Arial', group: 'Modernes', alt: 'Helvetica, "Liberation Sans", Arimo, sans-serif' },
  { name: 'Calibri', group: 'Modernes', alt: 'Carlito, "Segoe UI", Arial, sans-serif' },
  { name: 'Verdana', group: 'Modernes', alt: '"DejaVu Sans", Geneva, sans-serif' },
  { name: 'Courier New', group: 'Machine à écrire', alt: 'Courier, "Liberation Mono", Cousine, monospace' },
  { name: 'Atkinson Hyperlegible', group: 'Lecture facilitée', alt: 'Verdana, Arial, sans-serif' },
  { name: 'OpenDyslexic', group: 'Lecture facilitée', alt: 'Verdana, Arial, sans-serif' },
];
export const FONTS = FACES.map(f => f.name);
export const SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36];
/** Couleurs du texte (la première : celle du papier imprimé, sans marque) et du surligneur (la première : jaune). */
export const INKS = [['', 'Noir'], ['5F6368', 'Gris'], ['B3261E', 'Rouge'], ['B45309', 'Orange'], ['2E7D32', 'Vert'], ['1565C0', 'Bleu'], ['6A3FA0', 'Violet'], ['AD1457', 'Rose']];
export const HILITES = [['', 'Jaune', 'FFF3A3'], ['green', 'Vert', 'CFEFC7'], ['blue', 'Bleu', 'CBE6FA'], ['pink', 'Rose', 'FBD5E5']];
export const LINES = [1, 1.15, 1.5, 2];
export const MARGINS = [2, 2.5, 3];
export const LAYOUT = { font: 'Times New Roman', size: 12, line: 1.5, margin: 2.5, para: 'space', align: 'justify' };

/** Une mise en page sûre, quoi qu'on ait enregistré. kind : type d'écrit (un livre s'écrit avec des alinéas). */
export function cleanLayout(l, kind = '') {
  const d = { ...LAYOUT, para: kind === 'livre' ? 'indent' : 'space' };
  const o = l && typeof l === 'object' ? l : {};
  const pick = (v, list, fb) => (list.includes(v) ? v : fb);
  return {
    font: pick(o.font, FONTS, d.font),
    size: pick(Number(o.size), SIZES, d.size),
    line: pick(Number(o.line), LINES, d.line),
    margin: pick(Number(o.margin), MARGINS, d.margin),
    para: pick(o.para, ['space', 'indent'], d.para),
    align: pick(o.align, ['justify', 'left'], d.align),
  };
}

/** La pile CSS d'une police. */
export function fontStack(name) {
  const f = FACES.find(x => x.name === name) || FACES[0];
  return `"${f.name}", ${f.alt}`;
}

const CM = 28.3465;
export const INDENT = 35.4; // alinéa, et chaque cran de retrait : 1,25 cm
export const MAX_IND = 8;
const QUOTE_IN = 28.35;     // citation : 1 cm de retrait de chaque côté
const LIST_IN = 36;         // liste : 1,27 cm par niveau, puce dans le retrait
const CELL_LIST = 14;       // liste dans une cellule : un retrait plus court
const TABLE_LINE = 'A6A6A6'; // filets des tableaux et fond de leur ligne de titre, les mêmes partout (écran, impression, Word)
const TABLE_HEAD = 'F2F2F2';
const SUP = 0.65;           // exposants, indices, appels de note
const CAPS = 0.8;           // petites capitales : des majuscules, à cette part de la taille du texte

/** Les styles de la feuille, en points : ils servent au compte des pages, à l'écran, à l'impression et au .docx. */
export function sheetOf(layout) {
  const L = cleanLayout(layout);
  const z = L.size;
  const gap = L.para === 'space' ? Math.round(z * 0.5) : 0;
  const m = Math.round(L.margin * CM * 10) / 10;
  return {
    layout: L,
    font: L.font,
    page: { ...A4, mt: m, mb: m, ml: m, mr: m },
    body: { z, lv: L.line, sb: 0, sa: gap, fi: L.para === 'indent' ? INDENT : 0, jc: L.align === 'justify' ? 'both' : 'left' },
    title: { z: z + 8, lv: 1.15, sb: 0, sa: 24, b: true },
    h1: { z: z + 4, lv: 1.15, sb: 18, sa: 8, b: true },
    h2: { z: z + 2, lv: 1.15, sb: 14, sa: 6, b: true },
    h3: { z, lv: 1.15, sb: 12, sa: 4, b: true, i: true },
    quote: { z: z - 1, lv: L.line > 1.15 ? 1.15 : 1, sb: 6, sa: 6, il: QUOTE_IN, ir: QUOTE_IN },
    item: { z, lv: L.line, sb: 0, sa: gap },
    note: { z: z - 2, lv: 1 },
    scene: { z, lv: L.line, sb: 12, sa: 12 },
    // Une entrée de la bibliographie reprise de Word : retrait suspendu, jamais justifiée
    bib: { z, lv: L.line, sb: 0, sa: 8, il: 36, fi: -36 },
    // Tableau : un point de moins que le corps, interligne serré, un peu d'air autour du texte de chaque cellule
    cell: { z: Math.max(9, z - 1), lv: 1.15 },
    table: { sb: 6, sa: 10, px: 5.4, py: 3 },
    // Image : centrée sauf choix contraire, sa légende dessous, en plus petit
    figure: { sb: 10, sa: 12, gap: 5 },
    caption: { z: Math.max(8, z - 2), lv: 1 },
  };
}

/** Place d'une image sur la feuille, en points : la part de la largeur choisie, sans jamais dépasser une page. */
export function figSize(S, a) {
  const full = S.page.w - S.page.ml - S.page.mr;
  const tall = (S.page.h - S.page.mt - S.page.mb) * 0.86;
  const ratio = a && a.nw > 0 && a.nh > 0 ? a.nh / a.nw : 0.66;
  let w = full * Math.max(MIN_W, Math.min(100, Number(a && a.w) || 100)) / 100;
  if (w * ratio > tall) w = tall / ratio;
  return { w, h: w * ratio, pct: Math.round((w / full) * 1000) / 10 };
}
export const MIN_W = 10;     // largeur minimale d'une image, en % du texte

/* ------------------------------------------------------------
   NETTOYAGE — un texte enregistré redevient un arbre sûr
------------------------------------------------------------ */
const MARK_ORDER = ['link', 'font', 'size', 'color', 'strong', 'em', 'underline', 'strike', 'sup', 'sub', 'highlight', 'smallcaps', 'cite'];
const ALIGNS = ['left', 'center', 'right', 'justify'];
export const IMG_ID = /^[a-z0-9]{8,40}$/;
const MAX_DEPTH = 6;
// Caractères que ni XML ni l'éditeur n'acceptent
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

/** Un lien que l'on peut suivre sans risque (http, https, courriel), ou ''. */
export function safeHref(href) {
  const h = String(href || '').trim().slice(0, 2000);
  return /^(https?:\/\/|mailto:)[^\s<>"']+$/i.test(h) ? h : '';
}

/* ------------------------------------------------------------
   CITATIONS — dans un texte enregistré, une citation est du texte ordinaire qui porte la marque « cite » : une version du
   Journal qui ne la connaît pas en garde les mots. Son attribut csl est une chaîne, le JSON que Zotero range dans Word :
     { citationID, properties, citationItems: [{ id, uris, itemData, locator, label, prefix, suffix… }] }
   properties.plainCitation n'y est que si le texte affiché a été retouché à la main : c'est alors celui que Zotero avait
   écrit. (Dans l'éditeur, une citation est un seul bloc : voir cites.js.)
------------------------------------------------------------ */
/** La référence d'une citation, ouverte, ou null si elle est illisible. */
export function cslData(csl) {
  try {
    const d = JSON.parse(csl);
    return d && Array.isArray(d.citationItems) && d.citationItems.length && d.citationItems.every(i => i && typeof i === 'object') ? d : null;
  } catch { return null; }
}

let lastCsl = '';               // les morceaux d'une même citation se suivent : on ne la relit pas à chacun
/** La référence que porte la marque, telle quelle, ou '' si elle est illisible. Rien de plus n'est exigé : une version à venir peut y ranger autre chose. */
export function cleanCsl(v) {
  if (typeof v !== 'string' || !v || v.length > 200000) return '';
  if (v !== lastCsl) { if (!cslData(v)) return ''; lastCsl = v; }
  return v;
}

export const randomId = (n = 8) => Array.from({ length: n }, () => 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'[Math.floor(Math.random() * 62)]).join('');
const shortHash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return (h >>> 0).toString(36); };

/** Les adresses d'une source. Zotero n'en reprend pas une sans adresse : à défaut on en fait une, la même pour la même fiche. */
export function urisOf(item) {
  const own = [].concat(item.uris || item.uri || []).filter(u => typeof u === 'string' && u);
  return own.length || !item.itemData ? own : [`urn:ref:${shortHash(JSON.stringify({ ...item.itemData, id: 0 }))}`];
}

/** Un bloc citation de l'éditeur → son texte, chaque morceau portant la marque et la mise en forme posée sur le bloc entier. */
export function citeTexts(node) {
  const own = [...(node.marks || []).filter(m => m.type !== 'cite'), { type: 'cite', attrs: { csl: (node.attrs && node.attrs.csl) || '' } }];
  const texts = (Array.isArray(node.content) ? node.content : []).filter(t => t && t.type === 'text' && t.text);
  return (texts.length ? texts : [{ type: 'text', text: '(…)' }])          // jamais de citation sans texte : elle disparaîtrait
    .map(t => ({ ...t, marks: [...(t.marks || []).filter(m => !own.some(o => o.type === m.type)), ...own] }));
}

function cleanMarks(marks) {
  const out = [];
  const seen = new Set();
  for (const m of Array.isArray(marks) ? marks : []) {
    const t = m && m.type;
    if (!MARK_ORDER.includes(t) || seen.has(t)) continue;
    const a = m.attrs || {};
    if (t === 'link') {
      const href = safeHref(a.href);
      if (!href) continue;
      out.push({ type: 'link', attrs: { href } });
    } else if (t === 'font') {
      if (!FONTS.includes(a.name)) continue;
      out.push({ type: 'font', attrs: { name: a.name } });
    } else if (t === 'size') {
      const z = Math.round(Number(a.z) * 2) / 2;
      if (!(z >= 6 && z <= 72)) continue;
      out.push({ type: 'size', attrs: { z } });
    } else if (t === 'color') {
      const c = String(a.c || '').toUpperCase();
      if (!/^[0-9A-F]{6}$/.test(c) || c === '000000') continue;
      out.push({ type: 'color', attrs: { c } });
    } else if (t === 'highlight') out.push({ type: 'highlight', attrs: { color: HILITES.some(h => h[0] && h[0] === a.color) ? a.color : null } });
    else if (t === 'cite') {
      const csl = cleanCsl(a.csl);
      if (!csl) continue;
      out.push({ type: 'cite', attrs: { csl } });
    }
    else out.push({ type: t });
    seen.add(t);
  }
  if (seen.has('sup') && seen.has('sub')) return out.filter(m => m.type !== 'sub');
  return out.sort((a, b) => MARK_ORDER.indexOf(a.type) - MARK_ORDER.indexOf(b.type));
}

const sameMarks = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);

function cleanInline(list, inNote = false) {
  const out = [];
  // Un bloc citation de l'éditeur n'a rien à faire ici ; s'il y arrive, ses mots et sa référence restent
  for (const n of (Array.isArray(list) ? list : []).flatMap(x => (x && x.type === 'citation' ? citeTexts(x) : [x]))) {
    if (!n || typeof n !== 'object') continue;
    if (n.type === 'text') {
      let text = typeof n.text === 'string' ? n.text.replace(CONTROL, '') : '';
      if (inNote) text = text.replace(/[\r\n]+/g, ' ');
      if (!text) continue;
      const marks = cleanMarks(n.marks);
      const prev = out[out.length - 1];
      if (prev && prev.type === 'text' && sameMarks(prev.marks, marks)) prev.text += text;
      else out.push(marks.length ? { type: 'text', text, marks } : { type: 'text', text });
    } else if (n.type === 'hard_break' && !inNote) out.push({ type: 'hard_break' });
    else if (n.type === 'footnote' && !inNote) {
      const content = cleanInline(n.content, true);
      out.push(content.length ? { type: 'footnote', content } : { type: 'footnote' });
    }
  }
  return out;
}

const withContent = (node, content) => (content.length ? { ...node, content } : node);
const alignOf = n => (n.attrs && ALIGNS.includes(n.attrs.align) ? n.attrs.align : null);
const indOf = n => Math.max(0, Math.min(MAX_IND, Math.round(Number(n.attrs && n.attrs.ind)) || 0));

function cleanBlock(n, depth) {
  if (!n || typeof n !== 'object') return [];
  const kids = Array.isArray(n.content) ? n.content : [];
  switch (n.type) {
    case 'paragraph': {
      const ind = depth ? 0 : indOf(n);        // le retrait se règle au niveau du texte ; dans une liste, c'est celui de la liste
      const attrs = ind ? { align: alignOf(n), ind } : { align: alignOf(n) };
      const inline = cleanInline(kids);
      // Une entrée de la bibliographie automatique : du texte seul. Une note, elle, vient de la personne
      if (!depth && n.attrs && n.attrs.bib && inline.length && !inline.some(x => x.type === 'footnote')) attrs.bib = true;
      return [withContent({ type: 'paragraph', attrs }, inline)];
    }
    case 'heading': {
      const level = Math.max(1, Math.min(3, Math.round(Number(n.attrs && n.attrs.level)) || 1));
      const id = n.attrs && typeof n.attrs.id === 'string' ? n.attrs.id.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) : '';
      return [withContent({ type: 'heading', attrs: { level, id: id || null, align: alignOf(n) } }, cleanInline(kids).filter(x => x.type !== 'hard_break'))];
    }
    case 'blockquote': {
      // Une citation ne contient que des paragraphes : tout le reste y est ramené
      const paras = [];
      for (const k of kids) for (const b of cleanBlock(k, depth + 1)) paras.push(...flatParas(b));
      return paras.length ? [{ type: 'blockquote', content: paras }] : [];
    }
    case 'bullet_list':
    case 'ordered_list': {
      if (depth >= MAX_DEPTH) return kids.flatMap(k => cleanBlock(k, depth)).flatMap(flatParas);
      const items = [];
      for (const li of kids) {
        if (!li || li.type !== 'list_item') continue;
        const inner = (Array.isArray(li.content) ? li.content : []).flatMap(k => cleanBlock(k, depth + 1));
        // Un élément de liste commence toujours par un paragraphe
        if (!inner.length || inner[0].type !== 'paragraph') inner.unshift({ type: 'paragraph', attrs: { align: null } });
        items.push({ type: 'list_item', content: inner });
      }
      if (!items.length) return [];
      if (n.type === 'bullet_list') return [{ type: 'bullet_list', content: items }];
      const order = Math.max(1, Math.min(9999, Math.round(Number(n.attrs && n.attrs.order)) || 1));
      return [{ type: 'ordered_list', attrs: { order }, content: items }];
    }
    case 'list_item':
      return kids.flatMap(k => cleanBlock(k, depth));
    case 'table': {
      const blocks = cleanTable(n);
      // Un tableau se pose au niveau du texte : dans une liste, une citation ou une autre cellule, il devient des paragraphes
      return depth > 0 ? blocks.flatMap(flatParas).filter(b => b.content) : blocks;
    }
    case 'figure': {
      const a = n.attrs || {};
      const caption = cleanInline(kids).filter(x => x.type === 'text');
      const fig = withContent({
        type: 'figure',
        attrs: {
          id: IMG_ID.test(String(a.id || '')) ? a.id : '', w: between(a.w || 100, MIN_W, 100), align: a.align === 'left' || a.align === 'right' ? a.align : null,
          nw: between(a.nw, 1, 20000), nh: between(a.nh, 1, 20000), alt: String(a.alt || '').replace(CONTROL, '').slice(0, 300),
        },
      }, caption);
      // Sans image connue, ou dans une liste, une citation, une cellule : il reste la légende
      return fig.attrs.id && depth === 0 ? [fig] : flatParas(fig);
    }
    case 'scene_break':
    case 'horizontal_rule':
      return [{ type: 'scene_break' }];
    case 'page_break':
      return [{ type: 'page_break' }];
    default:
      return [];
  }
}

/** Les paragraphes d'un bloc, sans sa structure (pour ce qui n'accepte que des paragraphes). */
function flatParas(b) {
  if (b.type === 'paragraph') return [b];
  if (b.type === 'heading') return [withContent({ type: 'paragraph', attrs: { align: null } }, b.content || [])];
  if (b.type === 'figure') return b.content ? [{ type: 'paragraph', attrs: { align: null }, content: b.content }] : [];
  if (b.type === 'scene_break' || b.type === 'page_break') return [];
  return (b.content || []).flatMap(flatParas);
}

/* Un tableau trop grand pour être manié dans l'éditeur (une feuille de tableur entière) reste lisible en paragraphes */
export const MAX_COLS = 40;
export const MAX_CELLS = 4000;
const emptyPara = () => ({ type: 'paragraph', attrs: { align: null } });
const isList = b => b.type === 'bullet_list' || b.type === 'ordered_list';
const between = (v, a, b) => Math.max(a, Math.min(b, Math.round(Number(v)) || a));

/** Une cellule contient des paragraphes et des listes de paragraphes ; le reste y est ramené. */
const forCell = b => (isList(b) ? [{ ...b, content: b.content.map(li => ({ ...li, content: li.content.flatMap(forCell) })) }] : flatParas(b));

/** Des blocs quelconques → ce qu'une cellule accepte (pour ce qu'on y colle). */
export const cellBlocks = list => (Array.isArray(list) ? list : []).flatMap(k => cleanBlock(k, 1)).flatMap(forCell);

/**
 * Un tableau remis d'aplomb : autant de colonnes à chaque rangée (les cases manquantes sont vides), des cellules
 * fusionnées qui ne débordent ni sur leurs voisines ni sous la dernière rangée, une largeur par colonne ou aucune.
 */
function cleanTable(n) {
  const src = (Array.isArray(n.content) ? n.content : []).filter(r => r && r.type === 'table_row');
  const busy = [];               // par colonne : rangées encore couvertes par une cellule du dessus, celle-ci comprise
  const given = [];              // largeur connue de chaque colonne
  let width = 0;
  const rows = src.map((r, i) => {
    const cells = [];
    let c = 0;
    for (const x of Array.isArray(r.content) ? r.content : []) {
      if (!x || (x.type !== 'table_cell' && x.type !== 'table_header')) continue;
      while (busy[c] > 0) c++;
      const a = x.attrs || {};
      let span = between(a.colspan, 1, MAX_COLS);
      for (let k = 1; k < span; k++) if (busy[c + k] > 0) span = k;
      const up = between(a.rowspan, 1, src.length - i);
      if (Array.isArray(a.colwidth)) for (let k = 0; k < span; k++) if (a.colwidth[k] > 0 && !given[c + k]) given[c + k] = between(a.colwidth[k], 1, 5000);
      const content = cellBlocks(x.content);
      cells.push({ c, node: { type: x.type, attrs: { colspan: span, rowspan: up, colwidth: null }, content: content.length ? content : [emptyPara()] } });
      for (let k = 0; k < span; k++) busy[c + k] = up;
      c += span;
    }
    const taken = Array.from(busy, v => v > 0);
    width = Math.max(width, taken.lastIndexOf(true) + 1);
    for (let k = 0; k < busy.length; k++) if (busy[k] > 0) busy[k]--;
    return { cells, taken };
  });
  if (!width) return [];
  if (width > MAX_COLS || width * rows.length > MAX_CELLS) {
    return rows.map(r => withContent(emptyPara(), cleanInline(r.cells.flatMap((x, i) => [...(i ? [{ type: 'text', text: '\t' }] : []),
      ...x.node.content.flatMap(flatParas).flatMap((b, k) => [...(k ? [{ type: 'text', text: ' ' }] : []), ...(b.content || [])])])))).filter(b => b.content);
  }
  const known = given.filter(Boolean);
  const mean = known.length ? Math.round(known.reduce((a, b) => a + b, 0) / known.length) : 0;
  return [{
    type: 'table',
    content: rows.map(({ cells, taken }) => {
      const type = cells.length && cells.every(x => x.node.type === 'table_header') ? 'table_header' : 'table_cell';
      for (let c = 0; c < width; c++) if (!taken[c]) cells.push({ c, node: { type, attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [emptyPara()] } });
      cells.sort((a, b) => a.c - b.c);
      if (mean) for (const x of cells) x.node.attrs.colwidth = Array.from({ length: x.node.attrs.colspan }, (_, k) => given[x.c + k] || mean);
      return withContent({ type: 'table_row' }, cells.map(x => x.node));
    }),
  }];
}

/**
 * Le quadrillage d'un tableau : { cols, widths: [part de chaque colonne, somme 1], rows: [{ head, cells }] }.
 * cells suit les colonnes : { node, col, span, up, head } ; la place prise par une cellule venue du dessus (fusionnée
 * sur plusieurs rangées) y figure aussi, sans texte : { cont: true, col, span }. head : toute la rangée est un titre.
 */
export function gridOf(table) {
  const under = [];              // par colonne : { left: rangées encore couvertes, span }
  const given = [];
  let cols = 0;
  const rows = ((table && table.content) || []).map(r => {
    const cells = [];
    let c = 0;
    const cover = () => { while (under[c] && under[c].left > 0) { const u = under[c]; u.left--; cells.push({ cont: true, node: null, col: c, span: u.span, up: 1, head: false }); c += u.span; } };
    cover();
    for (const cell of r.content || []) {
      const a = cell.attrs || {};
      const span = Math.max(1, a.colspan || 1);
      const up = Math.max(1, a.rowspan || 1);
      if (Array.isArray(a.colwidth)) a.colwidth.forEach((w, k) => { if (w > 0 && !given[c + k]) given[c + k] = w; });
      cells.push({ node: cell, col: c, span, up, head: cell.type === 'table_header' });
      for (let k = 0; k < span; k++) under[c + k] = null;
      under[c] = { left: up - 1, span };
      c += span;
      cover();
    }
    cols = Math.max(cols, c);
    return { cells, head: cells.length > 0 && cells.every(x => x.head) };
  });
  const known = given.filter(w => w > 0);
  const mean = known.length ? known.reduce((a, b) => a + b, 0) / known.length : 1;
  const raw = Array.from({ length: cols }, (_, i) => (given[i] > 0 ? given[i] : mean));
  const all = raw.reduce((a, b) => a + b, 0) || 1;
  return { cols, widths: raw.map(w => w / all), rows };
}

export const emptyDoc = () => ({ type: 'doc', content: [emptyPara()] });

/** Un texte enregistré (ou importé) → un arbre que l'éditeur accepte à coup sûr. */
export function cleanDoc(d) {
  const kids = d && typeof d === 'object' && Array.isArray(d.content) ? d.content : [];
  const content = kids.flatMap(k => cleanBlock(k, 0));
  return content.length ? { type: 'doc', content } : emptyDoc();
}

/** Le squelette d'un chapitre : un titre par sous-partie du plan, relié à elle. */
export function skeleton(subs) {
  const content = [];
  for (const s of subs || []) {
    content.push({ type: 'heading', attrs: { level: 1, id: s.id, align: null }, content: s.title ? [{ type: 'text', text: String(s.title).slice(0, 300) }] : [] });
    content.push({ type: 'paragraph', attrs: { align: null } });
  }
  return content.length ? { type: 'doc', content } : emptyDoc();
}

/* ------------------------------------------------------------
   À PLAT — la suite des paragraphes, avec ce qu'il faut pour les poser
------------------------------------------------------------ */
/**
 * Le texte paragraphe par paragraphe, dans l'ordre :
 *   { kind: 'body' | 'h1' | 'h2' | 'h3' | 'quote' | 'item' | 'table' | 'figure' | 'scene' | 'page', node, depth,
 *     list: 'ul' | 'ol' | '', num, align, ind, bib: true pour une entrée de la bibliographie reprise de Word }
 * C'est aussi l'ordre des blocs de texte dans l'éditeur (paragraphes, titres, tableaux, images, séparateurs). Un
 * tableau compte pour un bloc : ses cellules se lisent avec gridOf, son texte avec paras. Une image aussi : son
 * contenu est sa légende. Accepte aussi une cellule.
 */
export function flat(doc) {
  const out = [];
  const walk = (n, ctx) => {
    if (!n) return;
    switch (n.type) {
      case 'paragraph':
        out.push({
          kind: ctx.quote ? 'quote' : ctx.depth ? 'item' : 'body', node: n, depth: ctx.depth,
          list: ctx.first ? ctx.list : '', num: ctx.first ? ctx.num : 0, align: alignOf(n), ind: ctx.quote || ctx.depth ? 0 : indOf(n),
          ...(n.attrs && n.attrs.bib && !ctx.quote && !ctx.depth ? { bib: true } : {}),
        });
        break;
      case 'heading':
        out.push({ kind: 'h' + Math.max(1, Math.min(3, (n.attrs && n.attrs.level) || 1)), node: n, depth: 0, list: '', num: 0, align: alignOf(n) });
        break;
      case 'blockquote':
        for (const c of n.content || []) walk(c, { ...ctx, quote: true, first: false });
        break;
      case 'bullet_list':
      case 'ordered_list': {
        let k = (n.attrs && n.attrs.order) || 1;
        for (const li of n.content || []) {
          let first = true;
          for (const c of li.content || []) {
            walk(c, { quote: ctx.quote, depth: ctx.depth + 1, list: n.type === 'ordered_list' ? 'ol' : 'ul', num: k, first });
            first = false;
          }
          k++;
        }
        break;
      }
      case 'table': out.push({ kind: 'table', node: n, depth: 0, list: '', num: 0, align: null }); break;
      case 'figure': out.push({ kind: 'figure', node: n, depth: 0, list: '', num: 0, align: alignOf(n) }); break;
      case 'scene_break': out.push({ kind: 'scene', node: n, depth: 0, list: '', num: 0, align: null }); break;
      case 'page_break': out.push({ kind: 'page', node: n, depth: 0, list: '', num: 0, align: null }); break;
      default: break;
    }
  };
  for (const c of (doc && doc.content) || []) walk(c, { quote: false, depth: 0, list: '', num: 0, first: false });
  return out;
}

/** Tous les paragraphes de texte dans l'ordre de lecture, cellules des tableaux et légendes comprises (sans séparateurs ni sauts). */
export function paras(doc) {
  const out = [];
  for (const p of flat(doc)) {
    if (p.kind === 'table') for (const r of p.node.content || []) for (const c of r.content || []) out.push(...paras(c));
    else if (p.kind !== 'scene' && p.kind !== 'page') out.push(p);
  }
  return out;
}

/** Les images d'un texte, dans l'ordre et sans doublon : [identifiant]. */
export function imagesOf(doc) {
  return [...new Set(((doc && doc.content) || []).filter(n => n && n.type === 'figure' && n.attrs && IMG_ID.test(String(n.attrs.id || ''))).map(n => n.attrs.id))];
}

const has = (n, type) => !!n.marks && n.marks.some(m => m.type === type);
const markOf = (n, type, key) => { const m = n.marks && n.marks.find(x => x.type === type); return (m && m.attrs && m.attrs[key]) || ''; };
const hrefOf = n => { const m = (n.marks || []).find(x => x.type === 'link'); return m ? safeHref(m.attrs && m.attrs.href) : ''; };

/** Le texte d'un paragraphe (les notes à part : [texte, [texte de chaque note]]). */
export function plain(node) {
  let text = '';
  const notes = [];
  for (const c of (node && node.content) || []) {
    if (c.type === 'text') text += c.text;
    else if (c.type === 'hard_break') text += '\n';
    else if (c.type === 'footnote') notes.push((c.content || []).map(x => x.text || '').join(''));
  }
  return [text, notes];
}

const isCite = c => c.type === 'text' && has(c, 'cite');
/** Une citation, ou une note qui ne fait que citer : un autre style mettrait l'une à la place de l'autre. */
const citing = c => isCite(c) || (c.type === 'footnote' && (c.content || []).some(isCite) && !(c.content || []).some(x => !isCite(x) && /[^\s;,.]/.test(x.text || '')));
export const HOLE = '\u0001';   // là où elle était ; cleanDoc n'en laisse aucun dans un texte, une page HTML le garde
/** Un paragraphe sans ses citations (celles de ses notes non plus) : ce que l'on a écrit soi-même. */
const uncited = (node, which = citing) => ({ ...node, content: ((node && node.content) || []).map(c => (which(c) ? { type: 'text', text: HOLE } : c.content ? uncited(c, which) : c)) });
/** Tout un texte sans ses citations, avec les mêmes blocs et les mêmes notes : pour en comparer deux versions (voir closed). */
export const uncitedDoc = doc => uncited(doc, isCite);
/** Dans le texte ou en note, une citation ne laisse qu'une espace, et aucune devant une ponctuation : ce sont les mêmes phrases. */
export const closed = s => s.replace(/[^\S\n]*\u0001(?:[^\S\n]|\u0001)*([,.;:!?…)\]}»”]?)/g, (m, end) => end || ' ');

/** Le nom que porte un titre : ses mots, sans la citation qui le suit. C'est lui que l'on compare au plan. */
export function titleOf(node) {
  return ((node && node.content) || []).some(isCite) ? closed(plain(uncited(node))[0]).replace(/\s+/g, ' ').trim() : plain(node)[0].trim();
}
/** Le contenu d'un titre que l'on renomme : le nouveau nom, puis les citations et les notes qu'il avait. */
export function retitled(node, title) {
  const rest = ((node && node.content) || []).filter(c => c.type === 'footnote' || isCite(c));
  return [{ type: 'text', text: rest.length && isCite(rest[0]) ? `${title} ` : title }, ...rest];
}

const SCENE = '* * *';
const BULLETS = ['•', '◦', '▪'];

function signs(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c === 10 || c === 13 || (c >= 0xDC00 && c <= 0xDFFF)) continue;   // retour à la ligne, seconde moitié d'un caractère
    n++;
  }
  return n;
}

/* ------------------------------------------------------------
   MESURE — mots, signes, pages, plan
------------------------------------------------------------ */
function runs(node, st, font, notesOut) {
  const out = [];
  for (const c of (node && node.content) || []) {
    if (c.type === 'text') {
      const small = has(c, 'sup') || has(c, 'sub');
      const z = markOf(c, 'size', 'z') || st.z;
      const ink = { x: c.text, f: markOf(c, 'font', 'name') || font, z: small ? z * SUP : z, b: !!st.b || has(c, 'strong') };
      if (!has(c, 'smallcaps')) out.push(ink);
      else for (const x of c.text.match(/\p{Ll}+|\P{Ll}+/gu) || []) out.push(/^\p{Ll}/u.test(x) ? { ...ink, x: x.toUpperCase(), z: ink.z * CAPS } : { ...ink, x });
    } else if (c.type === 'hard_break') out.push({ k: 'br' });
    else if (c.type === 'footnote' && notesOut) {
      notesOut.push(c);
      out.push({ x: String(notesOut.total + notesOut.length), f: font, z: st.z * SUP });
      out.push({ k: 'fn', n: notesOut.length - 1 });
    }
  }
  return out;
}

const paraBlock = (S, st, extra) => ({ t: 'p', lr: 0, lv: st.lv, sb: st.sb || 0, sa: st.sa || 0, mf: S.font, mz: st.z, ...extra });

/** Le texte d'un paragraphe et ses notes, prêts à poser : { r, notes }. */
function inkOf(node, st, S, counter) {
  const noteNodes = [];
  noteNodes.total = counter.notes;
  const r = runs(node, st, S.font, noteNodes);
  counter.notes += noteNodes.length;
  return {
    r,
    notes: noteNodes.map((nn, i) => [paraBlock(S, S.note, {
      r: [{ x: `${noteNodes.total + i + 1} `, f: S.font, z: S.note.z }, ...runs(nn, S.note, S.font, null)],
    })]),
  };
}

/** Un tableau : la largeur du texte, partagée entre les colonnes ; chaque rangée d'un seul tenant, titre répété. */
function tableOf(p, S, counter) {
  const g = gridOf(p.node);
  const full = S.page.w - S.page.ml - S.page.mr;
  const T = S.table;
  const inCell = (q, head) => {
    const b = paraBlock(S, S.cell, inkOf(q.node, { ...S.cell, b: head }, S, counter));
    if (q.kind === 'item') { b.il = CELL_LIST * q.depth; if (q.list) { b.fi = -CELL_LIST; b.num = true; } }
    return b;
  };
  const repeat = g.rows.length > 1 && g.rows[0].head;
  return {
    t: 'tbl', w: full, fixed: 1,
    rows: g.rows.map((r, i) => ({
      cant: 1, hdr: repeat && !i ? 1 : 0, kn: repeat && !i ? 1 : 0,
      cells: r.cells.map(c => ({
        w: full * g.widths.slice(c.col, c.col + c.span).reduce((a, b) => a + b, 0), up: c.up,
        pl: T.px, pr: T.px, pt: T.py, pb: T.py, blocks: c.cont ? [] : flat(c.node).map(q => inCell(q, c.head)),
      })),
    })),
  };
}

function blockOf(p, S, heads, counter) {
  const font = S.font;
  const para = (st, extra) => paraBlock(S, st, extra);
  if (p.kind === 'page') return para(S.body, { r: [{ k: 'pb' }], sa: 0 });
  if (p.kind === 'scene') return para(S.scene, { r: [{ x: SCENE, f: font, z: S.scene.z }] });
  if (p.kind === 'table') return tableOf(p, S, counter);
  if (p.kind === 'figure') {
    // L'image et sa légende restent ensemble : un seul bloc, la légende sur les lignes qui suivent l'image
    const { w, h } = figSize(S, p.node.attrs);
    const cap = runs(p.node, S.caption, font, null);
    return para(S.caption, {
      lv: 1, mz: S.caption.z, sb: S.figure.sb, sa: S.figure.sa, kl: true,
      r: [{ k: 'img', w, h: h + (cap.length ? S.figure.gap : 0), z: S.caption.z, f: font }, ...(cap.length ? [{ k: 'br' }, ...cap] : [])],
    });
  }
  const st = p.bib ? S.bib : p.kind === 'item' ? S.item : S[p.kind];
  const { r, notes } = inkOf(p.node, st, S, counter);
  const b = para(st, { r, notes });
  // Justifié (sauf alignement choisi à la main) : les titres restent à gauche, les notes suivent le corps
  const just = S.body.jc === 'both';
  if (p.align === 'justify' || (just && !p.align && p.kind[0] !== 'h' && !p.bib)) b.jf = true;
  if (just) for (const n of notes) n[0].jf = true;
  if (p.kind === 'body') { b.fi = p.bib ? st.fi : S.body.fi; if (p.ind) b.il = INDENT * p.ind; else if (p.bib) b.il = st.il; }
  else if (p.kind === 'quote') { b.il = st.il; b.ir = st.ir; }
  else if (p.kind === 'item') {
    b.il = LIST_IN * p.depth;
    b.cs = true; b.st = 'list';
    if (p.list) { b.fi = -LIST_IN / 2; b.num = true; }
  } else {            // titre
    b.kn = true; b.kl = true;
    b.hd = heads.length;
  }
  return b;
}

const round2 = v => Math.round(v * 100) / 100;

/**
 * La mesure d'un texte : { words, chars, notes, pages, blank, total, heads, breaks, empty }.
 *   pages   longueur du texte en pages (2,6 : deux pages pleines et six dixièmes), images comprises. Le plan et la journée
 *           lisent ce même nombre : ce que l'un gagne, l'autre le gagne. Le blanc laissé par un saut de page n'en est pas :
 *           sinon, écrire juste avant lui ne changerait rien.
 *   blank   ce blanc, avant le premier titre
 *   total   nombre de pages entières qu'il occupe
 *   heads   ses titres : [{ level, title, id, at: position en pages, block: rang du paragraphe, off: hauteur non comptée }]
 *           Un titre sous lequel rien n'est encore écrit (ceux du plan sont posés d'office) n'est pas une page écrite :
 *           il est sur la feuille, « pages » ne le compte pas. Un texte fait de seuls titres vaut 0 page.
 *   breaks  où s'ouvre chaque page à partir de la deuxième : [rang du paragraphe, ligne, lignes du paragraphe]
 *           (dans un tableau : la rangée et le nombre de rangées)
 * opts.title : le titre du chapitre, posé en tête comme dans le document exporté.
 */
export function measure(doc, layout, opts = {}) {
  const S = sheetOf(layout);
  const list = flat(doc);
  let words = 0;
  let chars = 0;
  let notes = 0;
  for (const p of paras(doc)) {
    const [text, nts] = plain(p.node);
    words += countWords(text);
    chars += signs(text);
    for (const t of nts) { words += countWords(t); chars += signs(t); notes++; }
  }
  const empty = words === 0 && chars === 0 && !list.some(p => p.kind === 'figure');
  const heads = [];
  if (empty) return { words: 0, chars: 0, notes, pages: 0, blank: 0, total: 0, heads, breaks: [], empty: true };

  const blocks = [];
  const lead = opts.title ? 1 : 0;
  if (lead) blocks.push({ t: 'p', lr: 0, lv: S.title.lv, sb: 0, sa: S.title.sa, mf: S.font, mz: S.title.z, kn: true, r: [{ x: String(opts.title), f: S.font, z: S.title.z, b: true }] });
  const counter = { notes: 0 };
  list.forEach((p, i) => {
    const b = blockOf(p, S, heads, counter);
    if (b.hd !== undefined) {
      heads.push({ level: Number(p.kind.slice(1)), title: titleOf(p.node), id: (p.node.attrs && p.node.attrs.id) || '', block: i });
    }
    blocks.push(b);
  });
  // Un peu d'air avant et après chaque tableau
  list.forEach((p, i) => {
    if (p.kind !== 'table') return;
    const at = i + lead;
    const before = blocks[at - 1];
    const after = blocks[at + 1];
    if (before && before.t === 'p' && !(list[i - 1] && list[i - 1].kind === 'page')) before.sa = Math.max(before.sa, S.table.sb);
    if (after && after.t === 'p') after.sb = Math.max(after.sb, S.table.sa);
    else if (after) after.gap = S.table.sa;
  });
  const lay = layoutPages(blocks, heads.length, S.page);
  heads.forEach((h, i) => { h.at = lay.starts[i]; });
  const says = p => p.kind === 'figure' || p.kind === 'table' || (p.kind !== 'scene' && p.kind !== 'page' && plain(p.node).some(x => (Array.isArray(x) ? x.length : x.trim())));
  const full = new Set();                 // les titres qui ont du texte sous eux
  let open = [];
  let rank = -1;
  let written = false;
  for (const p of list) {
    if (/^h\d$/.test(p.kind)) { rank++; open = open.filter(i => heads[i].level < heads[rank].level); open.push(rank); }
    else if (says(p)) { open.forEach(i => full.add(i)); written = true; }
  }
  // Le blanc d'un saut de page revient au titre sous lequel il est
  const blanks = (from, to) => lay.gaps.reduce((sum, [b, v]) => sum + (b >= from && b < to ? v : 0), 0);
  const first = i => (i < heads.length ? heads[i].block + lead : Infinity);
  heads.forEach((h, i) => { h.off = full.has(i) ? blanks(first(i), first(i + 1)) : Math.max(0, (i + 1 < heads.length ? heads[i + 1].at : lay.end) - h.at); });
  const blank = blanks(0, first(0));
  const end = written ? lay.end - blank - heads.reduce((sum, h) => sum + h.off, 0) : 0;
  return {
    words, chars, notes,
    pages: round2(Math.max(0, end)), blank, total: lay.total, heads,
    breaks: lay.breaks.filter(b => b[0] >= lead).map(b => [b[0] - lead, b[1], b[2]]),
    empty: false,
  };
}

/** Mots et signes seulement (rapide : à chaque frappe). */
export function count(doc) {
  let words = 0;
  let chars = 0;
  for (const p of paras(doc)) {
    const [text, nts] = plain(p.node);
    words += countWords(text);
    chars += signs(text);
    for (const t of nts) { words += countWords(t); chars += signs(t); }
  }
  return { words, chars };
}

/**
 * Les pages d'un chapitre réparties entre ses sous-parties du plan.
 *   m     mesure du texte (measure)
 *   subs  [{ id, title, target }] dans l'ordre du plan
 * Un titre de premier niveau est relié à une sous-partie par son identifiant, sinon par son titre. Le texte
 * placé sous un titre non relié va à la sous-partie qui précède ; le texte d'avant le premier titre relié va à
 * la première sous-partie reliée ; sans aucun titre relié, le texte remplit les sous-parties dans l'ordre,
 * chacune jusqu'à son objectif. Une sous-partie qui n'a que son titre reste à 0. Rien ne se perd : la somme est la
 * longueur du texte.
 * Renvoie { parts: Map(id → pages), links: [[rang du titre, id]] }.
 */
export function shareOut(m, subs) {
  const parts = new Map(subs.map(s => [s.id, 0]));
  const links = new Map();
  if (!subs.length || !(m.pages > 0)) return { parts, links: [] };
  const tops = m.heads.map((h, i) => ({ ...h, i })).filter(h => h.level === 1);
  meetHeads(tops, subs).forEach((met, k) => { if (met.id) links.set(tops[k].i, met.id); });
  const hollow = (a, b) => m.heads.slice(a, b).reduce((sum, h) => sum + (h.off || 0), 0);
  const blank = m.blank || 0;
  let loose = tops.length ? Math.max(0, tops[0].at - blank - hollow(0, tops[0].i)) : m.pages;
  const justTitle = tops.length > 0 && tops[0].block === 0;          // avant le premier titre, il n'y a que celui du chapitre
  let last = null;
  let firstLinked = null;
  tops.forEach((h, k) => {
    const next = tops[k + 1];
    const end = next ? next.at : m.pages + blank + hollow(0, m.heads.length);
    const span = Math.max(0, end - h.at - hollow(h.i, next ? next.i : m.heads.length));
    const id = links.get(h.i);
    if (id) { parts.set(id, parts.get(id) + span); last = id; if (!firstLinked && (!justTitle || span > 0.001)) firstLinked = id; }
    else if (last) parts.set(last, parts.get(last) + span);
    else loose += span;
  });
  if (loose > 0) {
    if (firstLinked) parts.set(firstLinked, parts.get(firstLinked) + loose);
    else {
      let rest = loose;
      subs.forEach((s, k) => {
        const room = k === subs.length - 1 ? Infinity : Math.max(0, Number(s.target) || 0);
        const put = Math.min(rest, room);
        parts.set(s.id, parts.get(s.id) + put);
        rest -= put;
      });
    }
  }
  // Arrondi au centième, l'écart reporté sur la plus longue : la somme reste la longueur du texte
  let sum = 0;
  let big = subs[0].id;
  for (const [id, v] of parts) { const r = round2(v); parts.set(id, r); sum += r; if (r > parts.get(big)) big = id; }
  const drift = round2(m.pages - sum);
  if (drift && parts.get(big) + drift >= 0) parts.set(big, round2(parts.get(big) + drift));
  return { parts, links: [...links] };
}

/**
 * Le plan et le texte portent les mêmes titres.
 *   heads  [{ title, id }] les titres de premier niveau du texte, dans son ordre
 *   subs   [{ id, title, was }] les sous-parties du plan ; was : le nom que le texte connaît encore, quand le plan vient d'en changer
 * Relie chaque titre à une sous-partie : par son identifiant, sinon par ressemblance. Renvoie, pour chaque titre,
 * { id: la sous-partie ou '', title: le nouveau nom à lui donner, ou null }.
 */
export function meetHeads(heads, subs) {
  const out = heads.map(() => ({ id: '', title: null }));
  const free = new Map(subs.map(s => [s.id, s]));
  const link = (i, s) => {
    free.delete(s.id);
    // Seul un titre resté à l'ancien nom suit le plan : celui qu'on a changé dans le texte est laissé tranquille
    out[i] = { id: s.id, title: s.was && heads[i].title === s.was && s.title !== s.was ? s.title : null };
  };
  heads.forEach((h, i) => { if (h.id && free.has(h.id)) link(i, free.get(h.id)); });
  heads.forEach((h, i) => {
    if (out[i].id || !h.title) return;
    let best = null;
    let score = 0.6;
    for (const s of free.values()) {
      const sc = s.was === h.title ? 2 : titleScore(h.title, s.title);
      if (sc > score) { best = s; score = sc; }
    }
    if (best) link(i, best);
  });
  return out;
}

/** Un texte enregistré, avec les titres que le plan leur donne aujourd'hui (pour l'exporter sans l'ouvrir). */
export function withPlanTitles(doc, subs) {
  if (!subs.some(s => s.was)) return doc;
  const at = (doc.content || []).map((n, i) => (n.type === 'heading' && n.attrs && n.attrs.level === 1 ? i : -1)).filter(i => i >= 0);
  const met = meetHeads(at.map(i => ({ title: titleOf(doc.content[i]), id: doc.content[i].attrs.id || '' })), subs);
  if (!met.some(m => m.title)) return doc;
  const content = [...doc.content];
  met.forEach((m, k) => { if (m.title) content[at[k]] = { ...content[at[k]], content: retitled(content[at[k]], m.title) }; });
  return { ...doc, content };
}

/**
 * Les empreintes du texte, phrase par phrase (prints.js) : pour dire ce qui a été écrit, retravaillé, coupé. Les citations
 * et la bibliographie n'en sont pas : changer de style les réécrit toutes, sans que personne n'ait écrit.
 */
export function printsOf(doc) {
  const pr = printer();
  for (const p of paras(doc)) {
    if (p.bib) continue;
    const [text, nts] = plain(uncited(p.node));
    pr.add(closed(text), 0);
    for (const t of nts) pr.add(closed(t), 0);
  }
  return pr.done();
}

/* ------------------------------------------------------------
   PAGE DE TITRE ET SOMMAIRE — devant tous les textes, dans Word, à l'impression et en page web
     book.cover  { line, date } : une ligne libre et la date, sous book.title et book.author. Sans lui, rien n'est ajouté
     ch.todo     une partie nommée sans être écrite : son texte est « À écrire »
   Le sommaire descend jusqu'aux titres de deuxième niveau d'un texte : « Titre 1 » à « Titre 3 » de Word.
------------------------------------------------------------ */
const SUMMARY = 'Sommaire';
const COVER = { top: 200, name: 40, gap: 12 };    // blancs de la page de titre, en points : au-dessus du titre, du nom, des autres lignes
export const TODO = 'À écrire';
/** Les paragraphes que le Journal ajoute à un fichier Word se reconnaissent au nom de leur style : relus ici, ce n'est pas du texte. */
const OURS = '(Journal de Bord)';

/** Les lignes du sommaire, dans l'ordre : { level: 1 à 3, title, ch: rang du chapitre, head: rang du titre dans son texte, -1 pour le chapitre }. */
function contentsOf(book) {
  const lines = [];
  const add = (level, title, ch, head) => { if (title) lines.push({ level, title, ch, head }); };
  book.chapters.forEach((c, ch) => {
    add(1, c.title && c.todo ? `${c.title} (${TODO.toLowerCase()})` : c.title, ch, -1);
    flat(c.doc).filter(p => /^h\d$/.test(p.kind)).forEach((p, head) => { if (Number(p.kind[1]) < 3) add(Number(p.kind[1]) + 1, titleOf(p.node), ch, head); });
  });
  return lines;
}
/** L'allure d'une ligne du sommaire ; le titre passe à la ligne avant la colonne des numéros (ir). */
const lineStyle = (S, level) => ({ z: S.body.z, lv: 1.15, sb: level === 1 ? 8 : 2, sa: 0, il: 14 * (level - 1), ir: 30, b: level === 1 });

/**
 * Le sommaire et ses numéros, tels que Word les donnera : la page de titre est la première, le sommaire la suit, puis les chapitres.
 * sized : la mesure de chaque chapitre (measure). Renvoie { front: pages placées avant le premier chapitre, lines: celles de contentsOf, avec page }.
 */
function numbered(book, sized, S) {
  const lines = contentsOf(book);
  const ink = (st, x, more) => paraBlock(S, st, { r: [{ x, f: S.font, z: st.z, b: !!st.b }], ...more });
  const front = 1 + (lines.length ? layoutPages([
    ink(S.title, SUMMARY),
    ...lines.map(l => { const st = lineStyle(S, l.level); return ink(st, l.title, { il: st.il, ir: st.ir }); }),
  ], 0, S.page).total : 0);
  const from = [front];
  sized.forEach((m, i) => from.push(from[i] + m.total));
  return { front, lines: lines.map(l => ({ ...l, page: 1 + from[l.ch] + (l.head < 0 ? 0 : Math.floor(sized[l.ch].heads[l.head].at + 0.001)) })) };
}

/* ------------------------------------------------------------
   EXPORT — texte brut, Markdown, HTML
------------------------------------------------------------ */
/**
 * Un manuscrit à exporter : { title, chapters: [{ title, doc }] }.
 * Texte brut : les paragraphes séparés par une ligne vide, les notes regroupées à la fin de chaque chapitre.
 */
export function toText(book) {
  const out = [];
  if (book.title) out.push(String(book.title).toUpperCase(), '');
  for (const ch of book.chapters) {
    const notes = [];
    if (ch.title) out.push(ch.title, '');
    for (const p of flat(ch.doc)) {
      if (p.kind === 'page') continue;
      if (p.kind === 'scene') { out.push(SCENE, ''); continue; }
      const inline = (node, br) => {
        let line = '';
        for (const c of node.content || []) {
          if (c.type === 'text') line += c.text;
          else if (c.type === 'hard_break') line += br;
          else if (c.type === 'footnote') { notes.push((c.content || []).map(x => x.text || '').join('')); line += `[${notes.length}]`; }
        }
        return line;
      };
      if (p.kind === 'table') {          // une ligne par rangée, les cellules séparées par une tabulation (se colle dans un tableur)
        for (const r of gridOf(p.node).rows) {
          out.push(r.cells.map(c => (c.cont ? '' : paras(c.node).map(q => inline(q.node, ' ')).join(' ').trim()) + '\t'.repeat(c.span - 1)).join('\t').replace(/\s+$/, ''));
        }
        out.push('');
        continue;
      }
      if (p.kind === 'figure') { out.push(`[Image${p.node.content ? ` : ${inline(p.node, ' ')}` : ''}]`, ''); continue; }
      const line = inline(p.node, '\n');
      const lead = p.list === 'ol' ? `${p.num}. ` : p.list === 'ul' ? '- ' : '';
      out.push('  '.repeat(Math.max(0, p.depth - 1)) + lead + line, '');
    }
    if (notes.length) { out.push('Notes', ''); notes.forEach((t, i) => out.push(`[${i + 1}] ${t}`)); out.push(''); }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

const mdEscape = s => s.replace(/([\\`*_[\]<>])/g, '\\$1');
const MD_ALIGN = { left: '---', center: ':---:', right: '---:' };

/** Un tableau en Markdown. Sans ligne de titre, celle que le format exige reste vide. */
function mdTable(node, notes) {
  const g = gridOf(node);
  const cell = c => (c.cont ? '' : flat(c.node).map(q => (q.list === 'ol' ? `${q.num}. ` : q.list === 'ul' ? '- ' : '')
    + mdInline(q.node, notes).replace(/ *\n/g, '<br>').replace(/\|/g, '\\|')).join('<br>'));
  const line = r => `| ${r.cells.flatMap(c => [cell(c), ...new Array(c.span - 1).fill('')]).join(' | ')} |`;
  const head = g.rows[0].head;
  const body = head ? g.rows.slice(1) : g.rows;
  // L'alignement d'une colonne : celui que toutes ses cellules partagent
  const align = Array.from({ length: g.cols }, (_, k) => {
    const found = new Set(body.flatMap(r => r.cells.filter(c => c.col === k && !c.cont && c.span === 1).flatMap(c => paras(c.node))).filter(q => q.node.content).map(q => q.align || 'left'));
    return found.size === 1 ? [...found][0] : 'left';
  });
  return [head ? line(g.rows[0]) : `|${'  |'.repeat(g.cols)}`, `| ${align.map(a => MD_ALIGN[a]).join(' | ')} |`, ...body.map(line)].join('\n');
}

function mdInline(node, notes) {
  let out = '';
  for (const c of (node && node.content) || []) {
    if (c.type === 'hard_break') { out += '  \n'; continue; }
    if (c.type === 'footnote') {
      if (notes) { notes.push(mdInline(c, null)); out += `[^${notes.length}]`; }
      continue;
    }
    if (c.type !== 'text') continue;
    // Les blancs en bord de passage restent hors des marques : « **gras** suite », jamais « **gras **suite »
    const m = /^(\s*)([\s\S]*?)(\s*)$/.exec(c.text);
    let t = mdEscape(m[2]);
    if (t) {
      if (has(c, 'sup')) t = `<sup>${t}</sup>`;
      if (has(c, 'sub')) t = `<sub>${t}</sub>`;
      if (has(c, 'highlight')) t = `==${t}==`;
      if (has(c, 'strike')) t = `~~${t}~~`;
      if (has(c, 'underline')) t = `<u>${t}</u>`;
      if (has(c, 'em')) t = `*${t}*`;
      if (has(c, 'strong')) t = `**${t}**`;
      const href = hrefOf(c);
      if (href) t = `[${t}](${href.replace(/[()\s]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'))})`;
    }
    out += m[1] + t + m[3];
  }
  return out;
}

/** Markdown : titres en #, notes en [^n], listes, citations. */
export function toMarkdown(book) {
  const out = [];
  if (book.title) out.push(`# ${mdEscape(String(book.title))}`, '');
  const shift = book.title ? 1 : 0;
  let n = 0;
  let pics = 0;
  for (const ch of book.chapters) {
    const notes = [];
    if (ch.title) out.push(`${'#'.repeat(1 + shift)} ${mdEscape(ch.title)}`, '');
    let prevItem = false;
    for (const p of flat(ch.doc)) {
      if (p.kind === 'page') continue;
      const item = p.kind === 'item';
      if (prevItem && !item && out[out.length - 1] !== '') out.push('');
      prevItem = item;
      if (p.kind === 'scene') { out.push(SCENE, ''); continue; }
      if (p.kind === 'figure') { out.push(`![${mdInline(p.node, null).replace(/\n/g, ' ')}](image-${++pics})`, ''); continue; }
      const local = [];
      let text = p.kind === 'table' ? mdTable(p.node, local) : mdInline(p.node, local);
      // La numérotation des notes court sur tout le manuscrit
      text = text.replace(/\[\^(\d+)\]/g, (_, k) => `[^${n + Number(k)}]`);
      local.forEach((t, i) => notes.push(`[^${n + i + 1}]: ${t}`));
      n += local.length;
      if (p.kind === 'table') out.push(text, '');
      else if (p.kind[0] === 'h') out.push(`${'#'.repeat(Number(p.kind[1]) + 1 + shift)} ${text}`, '');
      else if (p.kind === 'quote') out.push(`> ${text.replace(/\n/g, '\n> ')}`, '');
      else if (item) {
        const pad = '    '.repeat(Math.max(0, p.depth - 1));
        out.push(pad + (p.list === 'ol' ? `${p.num}. ` : p.list === 'ul' ? '- ' : '  ') + text.replace(/\n/g, `\n${pad}  `));
      } else out.push(/^(#{1,6}\s|>|[-+]\s|\d+[.)]\s|\|)/.test(text) ? '\\' + text : text, '');
    }
    if (prevItem) out.push('');
    if (notes.length) out.push(...notes, '');
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n';
}

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Le texte d'un paragraphe ou d'une note, avec sa mise en forme. notes : la liste où vont celles qu'on y rencontre, ou null. */
export function htmlInline(node, notes) {
  let out = '';
  for (const c of (node && node.content) || []) {
    if (c.type === 'hard_break') { out += '<br>'; continue; }
    if (c.type === 'footnote') {
      if (notes) {
        notes.push(htmlInline(c, null));
        const k = notes.base + notes.length;
        out += `<sup class="appel"><a id="appel-${k}" href="#note-${k}">${k}</a></sup>`;
      }
      continue;
    }
    if (c.type !== 'text') continue;
    let t = esc(c.text);
    if (has(c, 'highlight')) { const h = hiliteOf(c); t = h[0] ? `<mark style="background:#${h[2]}">${t}</mark>` : `<mark>${t}</mark>`; }
    if (has(c, 'sub')) t = `<sub>${t}</sub>`;
    if (has(c, 'sup')) t = `<sup>${t}</sup>`;
    if (has(c, 'strike')) t = `<s>${t}</s>`;
    if (has(c, 'underline')) t = `<u>${t}</u>`;
    if (has(c, 'em')) t = `<em>${t}</em>`;
    if (has(c, 'strong')) t = `<strong>${t}</strong>`;
    const css = [markOf(c, 'font', 'name') && `font-family:${fontStack(markOf(c, 'font', 'name')).replace(/"/g, '\'')}`, markOf(c, 'size', 'z') && `font-size:${markOf(c, 'size', 'z')}pt`, markOf(c, 'color', 'c') && `color:#${markOf(c, 'color', 'c')}`, has(c, 'smallcaps') && 'font-variant:small-caps'].filter(Boolean).join(';');
    if (css) t = `<span style="${css}">${t}</span>`;
    const href = hrefOf(c);
    if (href) t = `<a href="${esc(href)}">${t}</a>`;
    out += t;
  }
  return out;
}

const hiliteOf = c => HILITES.find(h => h[0] === markOf(c, 'highlight', 'color')) || HILITES[0];

function base64(u8) {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Une image et sa légende en HTML ; les octets sont dans la page. */
function htmlFigure(p, local) {
  const a = p.node.attrs;
  const img = local.images && local.images.get(a.id);
  const { pct } = figSize(local.sheet, a);
  const cap = htmlInline(p.node, local);
  const pic = img ? `<img src="data:${esc(img.type)};base64,${base64(img.bytes)}" alt="${esc(a.alt || '')}" style="width:${pct}%">` : '<p class="image-manquante">[Image]</p>';
  return `<figure${a.align ? ` style="text-align:${a.align}"` : ''}>${pic}${cap ? `<figcaption>${cap}</figcaption>` : ''}</figure>`;
}

/** Un tableau en HTML : colonnes à leur largeur, ligne de titre répétée en haut de chaque page à l'impression. */
function htmlTable(node, local) {
  const g = gridOf(node);
  const cell = (c, first) => {
    const inner = [];
    htmlBlocks(c.node, inner, local);
    const tag = c.head ? 'th' : 'td';
    return `<${tag}${c.head && first ? ' scope="col"' : ''}${c.span > 1 ? ` colspan="${c.span}"` : ''}${c.up > 1 ? ` rowspan="${c.up}"` : ''}>${inner.join('')}</${tag}>`;
  };
  const row = (r, i) => `<tr>${r.cells.filter(c => !c.cont).map(c => cell(c, i === 0)).join('')}</tr>`;
  const rows = g.rows.map(row);
  const top = g.rows.length > 1 && g.rows[0].head && g.rows[0].cells.every(c => c.up === 1) ? 1 : 0;
  return `<table>\n<colgroup>${g.widths.map(w => `<col style="width:${(w * 100).toFixed(2)}%">`).join('')}</colgroup>`
    + `${top ? `\n<thead>${rows[0]}</thead>` : ''}\n<tbody>\n${rows.slice(top).join('\n')}\n</tbody>\n</table>`;
}

/** Les blocs d'un texte (ou d'une cellule de tableau) en HTML, ajoutés à `out` ; `local` reçoit les notes du chapitre. */
function htmlBlocks(doc, out, local) {
  const open = [];           // listes ouvertes : ['ul' | 'ol', …]
  const close = to => { while (open.length > to) out.push(`</li></${open.pop()}>`); };
  let quote = false;
  for (const p of flat(doc)) {
    const inner = p.kind === 'scene' || p.kind === 'page' || p.kind === 'table' || p.kind === 'figure' ? '' : htmlInline(p.node, local);
    const css = [p.align && `text-align:${p.align}`, p.ind && `margin-left:${(INDENT * p.ind).toFixed(1)}pt`].filter(Boolean).join(';');
    const al = `${p.bib ? ' class="bib"' : ''}${css ? ` style="${css}"` : ''}`;
    if (p.kind !== 'quote' && quote) { out.push('</blockquote>'); quote = false; }
    if (p.kind === 'item') {
      if (p.list) {
        if (open.length > p.depth) close(p.depth);
        if (open.length === p.depth && open[open.length - 1] !== p.list) close(p.depth - 1);
        if (open.length === p.depth) out.push('</li><li>');
        while (open.length < p.depth) {
          const start = p.list === 'ol' && p.num > 1 && open.length === p.depth - 1 ? ` start="${p.num}"` : '';
          out.push(`<${p.list}${start}><li>`);
          open.push(p.list);
        }
      }
      out.push(`<p${al}>${inner}</p>`);
      continue;
    }
    close(0);
    if (p.kind === 'quote') { if (!quote) { out.push('<blockquote>'); quote = true; } out.push(`<p${al}>${inner}</p>`); }
    else if (p.kind === 'table') out.push(htmlTable(p.node, local));
    else if (p.kind === 'figure') out.push(htmlFigure(p, local));
    else if (p.kind === 'scene') out.push('<p class="separateur">* * *</p>');
    else if (p.kind === 'page') out.push('<div class="saut-de-page"></div>');
    else if (p.kind[0] === 'h') out.push(`<h${Number(p.kind[1]) + 1}${local.idOf()}${al}>${inner}</h${Number(p.kind[1]) + 1}>`);
    else out.push(`<p${al}>${inner}</p>`);
  }
  close(0);
  if (quote) out.push('</blockquote>');
}

/** Le corps HTML d'un manuscrit (sans <html> ni styles) : sert à l'impression et à la page exportée. */
export function toHtmlBody(book, layout) {
  const out = [];
  const sheet = sheetOf(layout);
  const title = book.title ? `<h1 class="titre-ouvrage">${esc(book.title)}</h1>` : '';
  const id = (ch, head) => (book.cover ? ` id="titre-${ch + 1}${head < 0 ? '' : `-${head + 1}`}"` : '');
  if (book.cover) {
    out.push(`<header class="page-de-titre">${title}${[book.author, book.cover.line, book.cover.date].filter(Boolean).map(x => `<p>${esc(x)}</p>`).join('')}</header>`);
    const lines = contentsOf(book).map(l => `<p class="niveau-${l.level}"><a href="#${id(l.ch, l.head).slice(5, -1)}">${esc(l.title)}</a></p>`);
    if (lines.length) out.push(`<nav class="sommaire">\n<h1>${SUMMARY}</h1>`, ...lines, '</nav>');
  } else if (title) out.push(title);
  const notes = [];
  notes.base = 0;
  for (const [i, ch] of book.chapters.entries()) {
    out.push('<section class="chapitre">');
    if (ch.title) out.push(`<h1${id(i, -1)}>${esc(ch.title)}</h1>`);
    const local = [];
    let head = 0;
    Object.assign(local, { base: notes.base, sheet, images: book.images, idOf: () => id(i, head++) });
    htmlBlocks(ch.doc, out, local);
    if (local.length) {
      out.push('<ol class="notes"' + (local.base ? ` start="${local.base + 1}"` : '') + '>');
      local.forEach((t, i) => { const k = local.base + i + 1; out.push(`<li id="note-${k}">${t} <a class="retour" href="#appel-${k}" aria-label="Retour au texte">↩</a></li>`); });
      out.push('</ol>');
    }
    notes.base += local.length;
    out.push('</section>');
  }
  return out.join('\n');
}

/** Les règles CSS de la feuille (éditeur, impression et page exportée). */
export function sheetCss(layout, scope = 'body') {
  const S = sheetOf(layout);
  const L = S.layout;
  const fam = fontStack(L.font);
  // L'interligne « simple » d'un traitement de texte dépend de la police (1,15 fois le corps en Times ou Arial)
  const lh = v => (v * fontOf(L.font).lh).toFixed(3);
  const h = (st, tag) => `${scope} ${tag}{font-size:${st.z}pt;line-height:${lh(st.lv)};margin:${st.sb}pt 0 ${st.sa}pt;font-weight:bold;${st.i ? 'font-style:italic;' : ''}text-align:left;break-after:avoid;page-break-after:avoid}`;
  return [
    `${scope}{font-family:${fam};font-size:${S.body.z}pt;line-height:${lh(S.body.lv)};color:#000}`,
    `${scope} p{margin:0 0 ${S.body.sa}pt;text-indent:${S.body.fi}pt;text-align:${L.align === 'justify' ? 'justify' : 'left'};orphans:2;widows:2}`,
    `${scope} h1,${scope} h2,${scope} h3,${scope} h4{font-family:inherit}`,                  // à l'impression, l'appli a les siennes
    `${scope} h1{font-size:${S.title.z}pt;line-height:${lh(S.title.lv)};margin:0 0 ${S.title.sa}pt;font-weight:bold;text-align:left}`,
    h(S.h1, 'h2'), h(S.h2, 'h3'), h(S.h3, 'h4'),
    `${scope} blockquote{margin:${S.quote.sb}pt ${QUOTE_IN}pt ${S.quote.sa}pt;font-size:${S.quote.z}pt;line-height:${lh(S.quote.lv)}}`,
    `${scope} blockquote p{text-indent:0}`,
    `${scope} .bib{margin:${S.bib.sb}pt 0 ${S.bib.sa}pt ${S.bib.il}pt;text-indent:${S.bib.fi}pt;text-align:left}`,
    // Les points d'une liste se suivent sans blanc ; il vient après le dernier (« contextualSpacing » dans le fichier Word)
    `${scope} ul,${scope} ol{margin:0 0 ${S.item.sa}pt;padding-left:${LIST_IN}pt}`,
    `${scope} li ul,${scope} li ol{margin:0}`,
    `${scope} li p{margin:0;text-indent:0}`,
    `${scope} table{width:100%;margin:${S.table.sb}pt 0 ${S.table.sa}pt;border-collapse:collapse;table-layout:fixed;font-size:${S.cell.z}pt;line-height:${lh(S.cell.lv)};break-inside:auto}`,
    `${scope} tr{break-inside:avoid;page-break-inside:avoid}`,
    `${scope} td,${scope} th{padding:${S.table.py}pt ${S.table.px}pt;border:0.5pt solid #${TABLE_LINE};vertical-align:top;text-align:left;font-weight:normal;overflow-wrap:break-word}`,
    `${scope} th{background:#${TABLE_HEAD};font-weight:bold;break-after:avoid}`,
    `${scope} td p,${scope} th p{margin:0;text-indent:0;text-align:left}`,
    `${scope} td ul,${scope} td ol,${scope} th ul,${scope} th ol{margin:0;padding-left:${CELL_LIST}pt}`,
    `${scope} .separateur{text-align:center;text-indent:0;margin:${S.scene.sb}pt 0 ${S.scene.sa}pt}`,
    `${scope} .saut-de-page{break-after:page;page-break-after:always}`,
    `${scope} .chapitre{break-before:page;page-break-before:always}`,
    `${scope} .chapitre:first-child{break-before:auto;page-break-before:auto}`,
    `${scope} .titre-ouvrage{font-size:${S.title.z + 4}pt;text-align:center;margin:30% 0 0;break-after:page;page-break-after:always}`,
    `${scope} .page-de-titre{break-after:page;page-break-after:always}`,
    `${scope} .page-de-titre .titre-ouvrage{margin:${COVER.top}pt 0 0;break-after:auto;page-break-after:auto}`,
    `${scope} .page-de-titre p{font-size:${S.body.z + 2}pt;line-height:${lh(1.15)};text-align:center;text-indent:0;margin:${COVER.gap}pt 0 0}`,
    `${scope} .page-de-titre .titre-ouvrage + p{margin-top:${COVER.name}pt}`,
    ...[1, 2, 3].map(n => { const st = lineStyle(S, n); return `${scope} .sommaire .niveau-${n}{line-height:${lh(st.lv)};margin:${st.sb}pt 0 0 ${st.il}pt;text-indent:0;text-align:left${st.b ? ';font-weight:bold' : ''}}`; }),
    `${scope} .sommaire a{color:inherit;text-decoration:none}`,
    `${scope} .appel a{color:inherit;text-decoration:none}`,
    `${scope} .notes{font-size:${S.note.z}pt;line-height:${lh(1)};margin:18pt 0 0;padding:6pt 0 0 ${LIST_IN / 2}pt;border-top:0.5pt solid #000}`,
    `${scope} .notes .retour{text-decoration:none;color:inherit}`,
    `${scope} figure{margin:${S.figure.sb}pt 0 ${S.figure.sa}pt;text-align:center;break-inside:avoid;page-break-inside:avoid}`,
    `${scope} figure img{display:inline-block;max-width:100%;height:auto;vertical-align:bottom}`,
    `${scope} figcaption{margin-top:${S.figure.gap}pt;font-size:${S.caption.z}pt;line-height:${lh(S.caption.lv)}}`,
    `${scope} mark{background:#fff3a3;color:inherit}`,
    `${scope} a{color:#0b4f6c}`,
    // Un navigateur met la moitié du blanc de l'interligne au-dessus de la première ligne d'une page, l'autre sous la dernière ; un traitement
    // de texte, rien. On le rend aux marges : le texte commence et finit au même endroit, et l'impression a autant de pages que le fichier Word
    `@page{size:A4;margin:${(L.margin * 72 / 2.54 - Math.max(0, (S.body.lv - 1) * fontOf(L.font).lh * S.body.z) / 2).toFixed(2)}pt ${L.margin}cm}`,
    `@media print{${scope} .notes .retour{display:none}}`,
    // Word resserre les espaces d'une ligne justifiée pour y loger un mot de plus (voir breakLines, pages.js). Un navigateur ne sait que les
    // étirer : un peu plus étroites au départ (d'un septième, mesuré sur 72 textes), elles donnent autant de lignes
    ...(L.align === 'justify' ? [`@media print{${scope} p{word-spacing:-${(textWidth(' ', L.font, 1) / 7).toFixed(4)}em}${scope} p[class],${scope} p[style*="text-align"],${scope} td p,${scope} th p,${scope} .page-de-titre p{word-spacing:0}}`] : []),
  ].join('\n');
}

/** Le titre d'un fichier, dans ses propriétés : celui de l'ouvrage (book.name, quand il n'est pas imprimé), sinon celui du texte. */
const nameOf = book => book.title || book.name || (book.chapters[0] && book.chapters[0].title) || '';

/** Une page HTML complète, autonome. */
export function toHtml(book, layout) {
  const title = esc(nameOf(book) || 'Texte');
  return `<!DOCTYPE html>\n<html lang="fr">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${title}</title>\n${book.author ? `<meta name="author" content="${esc(book.author)}">\n` : ''}<style>\nbody{max-width:16cm;margin:2.5cm auto;padding:0 1cm}\n${sheetCss(layout)}\n@media print{body{max-width:none;margin:0;padding:0}}\n</style>\n</head>\n<body>\n${toHtmlBody(book, layout)}\n</body>\n</html>\n`;
}

/* ------------------------------------------------------------
   EXPORT — Word (.docx)
------------------------------------------------------------ */
const xml = s => String(s).replace(CONTROL, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tw = pt => Math.round(pt * 20);          // points → vingtièmes de point
const W_NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';

const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006';

/* Dans Word, une citation est un champ : son code (la référence, écrite par Zotero), puis le texte affiché */
const fieldBegin = code => `<w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> ${xml(code)} </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r>`;
const FIELD_END = '<w:r><w:fldChar w:fldCharType="end"/></w:r>';
const CSL_SCHEMA = 'https://github.com/citation-style-language/schema/raw/master/csl-citation.json';
const NO_BIBL = '{"uncited":[],"omitted":[],"custom":[]}';

/**
 * Le code du champ d'une citation, ou '' si Zotero ne pourrait pas la reprendre : elle sort alors en texte ordinaire.
 * Sans « plainCitation », Zotero la remet en forme sans rien demander ; avec (texte retouché à la main), il demande avant.
 */
function zoteroCode(csl, noteIndex) {
  const d = cslData(csl);
  const items = d ? d.citationItems.map(i => ({ ...i, uris: urisOf(i) })) : [];
  if (!items.length || items.some(i => !i.uris.length)) return '';
  return `ADDIN ZOTERO_ITEM CSL_CITATION ${JSON.stringify({ citationID: String(d.citationID || randomId()), properties: { ...d.properties, noteIndex }, citationItems: items, schema: CSL_SCHEMA })}`;
}

// inNote : false dans le corps ; dans une note, son numéro (ou true, hors des notes du texte : légende d'image)
function docxRuns(node, ctx, inNote = false) {
  let out = '';
  let open = '';                 // la citation dont le champ est ouvert
  const close = () => { if (open) { out += FIELD_END; open = ''; } };
  for (const c of (node && node.content) || []) {
    const csl = c.type === 'text' ? markOf(c, 'cite', 'csl') : '';
    if (csl !== open) {
      close();
      const code = csl && zoteroCode(csl, typeof inNote === 'number' ? inNote : 0);
      if (code) { out += fieldBegin(code); open = csl; ctx.cites = true; }
    }
    if (c.type === 'hard_break') { out += '<w:r><w:br/></w:r>'; continue; }
    if (c.type === 'footnote') {
      if (inNote) continue;
      ctx.notes.push(c);
      out += `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteReference w:id="${ctx.notes.length}"/></w:r>`;
      continue;
    }
    if (c.type !== 'text' || !c.text) continue;
    const href = hrefOf(c);
    let rpr = '';
    // L'ordre des éléments est celui du schéma de Word : il refuse un fichier où il n'est pas respecté
    if (href) rpr += '<w:rStyle w:val="Hyperlink"/>';
    const face = xml(markOf(c, 'font', 'name'));
    if (face) rpr += `<w:rFonts w:ascii="${face}" w:hAnsi="${face}" w:cs="${face}"/>`;
    if (has(c, 'strong')) rpr += '<w:b/>';
    if (has(c, 'em')) rpr += '<w:i/>';
    if (has(c, 'smallcaps')) rpr += '<w:smallCaps/>';
    if (has(c, 'strike')) rpr += '<w:strike/>';
    if (has(c, 'color')) rpr += `<w:color w:val="${markOf(c, 'color', 'c')}"/>`;
    if (has(c, 'size')) { const h = Math.round(markOf(c, 'size', 'z') * 2); rpr += `<w:sz w:val="${h}"/><w:szCs w:val="${h}"/>`; }
    // Le surligneur de Word n'a que des couleurs vives. Le jaune est le sien ; les autres gardent leur teinte douce, en trame de fond.
    const hi = has(c, 'highlight') ? hiliteOf(c) : null;
    if (hi && !hi[0]) rpr += '<w:highlight w:val="yellow"/>';
    if (has(c, 'underline')) rpr += '<w:u w:val="single"/>';
    if (hi && hi[0]) rpr += `<w:shd w:val="clear" w:color="auto" w:fill="${hi[2]}"/>`;
    if (has(c, 'sup')) rpr += '<w:vertAlign w:val="superscript"/>';
    else if (has(c, 'sub')) rpr += '<w:vertAlign w:val="subscript"/>';
    // Une tabulation est un élément à part ; le reste du texte garde ses espaces
    const pieces = c.text.split('\t').map(t => (t ? `<w:t xml:space="preserve">${xml(t)}</w:t>` : '')).join('<w:tab/>');
    const run = `<w:r>${rpr ? `<w:rPr>${rpr}</w:rPr>` : ''}${pieces}</w:r>`;
    if (href) {
      let id = ctx.links.indexOf(href);
      if (id < 0) { ctx.links.push(href); id = ctx.links.length - 1; }
      out += `<w:hyperlink r:id="rIdL${id + 1}">${run}</w:hyperlink>`;
    } else out += run;
  }
  close();
  return out;
}

/** Ce qui a été réglé à la main dans la bibliographie de Zotero (ouvrages non cités ajoutés, retirés, entrées corrigées), ou ''. */
export function cleanBibl(v) {
  try {
    const d = JSON.parse(v);
    const kept = Object.fromEntries(['uncited', 'omitted', 'custom'].map(k => [k, Array.isArray(d[k]) ? d[k] : []]));
    const out = JSON.stringify(kept);
    return out !== NO_BIBL && out.length < 20000 ? out : '';
  } catch { return ''; }
}

/** Le style et la langue, là où le module Zotero de Word les lit (docProps/custom.xml), en morceaux de 255 signes au plus. noteType 1 : en bas de page. */
function zoteroCustomXml(z) {
  const data = `<data data-version="3" zotero-version="7.0"><session id="${randomId()}"/><style id="${xml(z.style)}" locale="${xml(z.locale || 'fr-FR')}" hasBibliography="1" bibliographyStyleHasBeenSet="0"/><prefs><pref name="fieldType" value="Field"/>${z.noteType ? '<pref name="noteType" value="1"/>' : ''}</prefs></data>`;
  const props = data.match(/[\s\S]{1,255}/g).map((part, i) => `<property fmtid="{D5CDD505-2E9C-101B-9397-08002B2CF9AE}" pid="${i + 2}" name="ZOTERO_PREF_${i + 1}"><vt:lpwstr>${xml(part)}</vt:lpwstr></property>`).join('');
  return `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">${props}</Properties>`;
}

const JC = { left: 'left', center: 'center', right: 'right', justify: 'both' };
const EMU = 12700;             // unités de Word pour les dessins : 12 700 par point

/** Une image : son paragraphe, puis sa légende. Sans les octets (image restée sur un autre appareil), un mot à sa place. */
function docxFigure(p, ctx, S, gap) {
  const a = p.node.attrs;
  const img = ctx.images && ctx.images.get(a.id);
  const jc = p.align && JC[p.align] ? `<w:jc w:val="${JC[p.align]}"/>` : '';
  const cap = docxRuns(p.node, ctx, true);
  const caption = cap ? `<w:p><w:pPr><w:pStyle w:val="Caption"/>${jc}</w:pPr>${cap}</w:p>` : '';
  // Sans légende, le blanc qu'elle aurait laissé sous elle revient à l'image
  const space = cap ? '' : / w:after=/.test(gap) ? gap : `${(gap || '<w:spacing/>').slice(0, -2)} w:after="${tw(S.figure.sa)}"/>`;
  const head = `<w:pPr><w:pStyle w:val="Figure"/>${cap ? '<w:keepNext/>' : ''}${space}${jc}</w:pPr>`;
  if (!img) return `<w:p>${head}<w:r><w:t>[Image]</w:t></w:r></w:p>${caption}`;
  let k = ctx.pics.indexOf(a.id);
  if (k < 0) { ctx.pics.push(a.id); k = ctx.pics.length - 1; }
  const n = ++ctx.drawn;
  const { w, h } = figSize(S, a);
  const size = `cx="${Math.round(w * EMU)}" cy="${Math.round(h * EMU)}"`;
  const pic = `<pic:pic xmlns:pic="${A_NS}/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="Image ${n}"/><pic:cNvPicPr/></pic:nvPicPr>`
    + `<pic:blipFill><a:blip r:embed="rIdI${k + 1}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext ${size}/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic>`;
  const drawing = `<w:drawing><wp:inline xmlns:wp="${A_NS}/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent ${size}/>`
    + `<wp:docPr id="${n}" name="Image ${n}"${a.alt ? ` descr="${xml(a.alt)}"` : ''}/><wp:cNvGraphicFramePr><a:graphicFrameLocks xmlns:a="${A_NS}/main" noChangeAspect="1"/></wp:cNvGraphicFramePr>`
    + `<a:graphic xmlns:a="${A_NS}/main"><a:graphicData uri="${A_NS}/picture">${pic}</a:graphicData></a:graphic></wp:inline></w:drawing>`;
  return `<w:p>${head}<w:r>${drawing}</w:r></w:p>${caption}`;
}

/**
 * Les blocs d'un texte (ou d'une cellule de tableau) en XML de Word. `cell` : { head } dans une cellule.
 * S sert à donner aux paragraphes qui bordent un tableau l'espace que Word n'a pas pour lui.
 */
function docxBlocks(doc, ctx, S, cell = null) {
  const out = [];
  const list = flat(doc);
  let lastList = null;       // [nature, profondeur] de la liste en cours, pour ne renuméroter qu'au début d'une liste
  const numOf = [];          // numId par profondeur
  let field = false;         // ces entrées de bibliographie sont dans le champ de Zotero
  list.forEach((p, i) => {
    if (p.kind !== 'item') { lastList = null; numOf.length = 0; }
    const prev = list[i - 1];
    const next = list[i + 1];
    if (p.kind === 'page') { out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>'); return; }
    if (p.kind === 'table') {
      // Deux tableaux qui se suivent n'en feraient qu'un dans Word : une ligne vide, à peine visible, les sépare
      if (prev && prev.kind === 'table') out.push(`<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="${tw(S.table.sa)}" w:lineRule="exact"/></w:pPr></w:p>`);
      out.push(docxTable(p.node, ctx, S));
      if (!next) out.push('<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr></w:p>');
      return;
    }
    const st = cell ? S.cell : p.bib ? S.bib : p.kind === 'item' ? S.item : S[p.kind];
    const gapBefore = prev && prev.kind === 'table' && (st.sb || 0) < S.table.sa ? ` w:before="${tw(S.table.sa)}"` : '';
    const gapAfter = next && next.kind === 'table' && (st.sa || 0) < S.table.sb ? ` w:after="${tw(S.table.sb)}"` : '';
    const gap = gapBefore || gapAfter ? `<w:spacing${gapBefore}${gapAfter}/>` : '';
    if (p.kind === 'figure') { out.push(docxFigure(p, ctx, S, gap)); return; }
    if (p.kind === 'scene') { out.push(`<w:p><w:pPr><w:pStyle w:val="Separateur"/>${gap}</w:pPr><w:r><w:t>* * *</w:t></w:r></w:p>`); return; }
    let ppr = '';
    let ind = '';
    let mark = null;           // le signet d'un titre du sommaire
    const bib = q => !cell && !!q && !!q.bib;
    if (bib(p)) { ppr += '<w:pStyle w:val="Bibliography"/>'; ctx.bib = true; }
    else if (cell) ppr += `<w:pStyle w:val="${cell.head ? 'TableauTitre' : 'Tableau'}"/>`;
    else if (p.kind[0] === 'h') { ppr += `<w:pStyle w:val="Heading${Number(p.kind[1]) + 1}"/>`; mark = ctx.markOf(ctx.head++); }
    else if (p.kind === 'quote') ppr += '<w:pStyle w:val="Quote"/>';
    else if (p.kind === 'item') ppr += '<w:pStyle w:val="ListParagraph"/>';
    if (p.kind === 'item') {
      if (p.list) {
        numOf.length = p.depth;
        const fresh = !lastList || lastList[1] < p.depth || numOf[p.depth - 1] === undefined || numOf[p.depth - 1].list !== p.list;
        if (fresh || (p.list === 'ol' && p.num === 1 && lastList && lastList[1] === p.depth && lastList[2] !== p.num - 1)) {
          if (p.list === 'ul') numOf[p.depth - 1] = { list: 'ul', id: 1 };
          else { ctx.lists.push(p.num); numOf[p.depth - 1] = { list: 'ol', id: ctx.lists.length + 1 }; }
        }
        lastList = [p.list, p.depth, p.num];
        ppr += `<w:numPr><w:ilvl w:val="${Math.min(8, p.depth - 1)}"/><w:numId w:val="${numOf[p.depth - 1].id}"/></w:numPr>`;
        if (cell) ind = `<w:ind w:left="${tw(CELL_LIST * p.depth)}" w:hanging="${tw(CELL_LIST)}"/>`;
      } else ind = `<w:ind w:left="${tw((cell ? CELL_LIST : LIST_IN) * p.depth)}"/>`;
    }
    if (p.ind) ind = `<w:ind w:left="${tw(INDENT * p.ind)}"${bib(p) ? ` w:hanging="${tw(-st.fi)}"` : ''}/>`;
    ppr += gap + ind;
    if (p.align && JC[p.align]) ppr += `<w:jc w:val="${JC[p.align]}"/>`;
    // La bibliographie est un seul champ autour des paragraphes qui se suivent, fermé dans un paragraphe à part. Un seul aussi
    // pour tout le fichier : Zotero la remettrait en entier dans chacun. Une ligne écrite au milieu la coupe : la suite est du texte
    let opens = '';
    if (bib(p) && !bib(prev)) {
      field = !ctx.listed;
      ctx.listed = true;
      if (field) opens = fieldBegin(`ADDIN ZOTERO_BIBL ${ctx.bibl || NO_BIBL} CSL_BIBLIOGRAPHY`);
    }
    out.push(`<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${opens}${docxMark(mark, docxRuns(p.node, ctx))}</w:p>`);
    if (field && bib(p) && !bib(next)) out.push(`<w:p>${FIELD_END}</w:p>`);
  });
  return out.join('');
}

/** Un tableau Word : largeurs fixes, rangées d'un seul tenant, ligne de titre répétée en haut de chaque page. */
function docxTable(node, ctx, S) {
  const g = gridOf(node);
  const full = tw(S.page.w - S.page.ml - S.page.mr);
  const edges = g.widths.reduce((a, w) => [...a, a[a.length - 1] + w], [0]).map(x => Math.round(x * full));
  const wide = (col, span) => edges[Math.min(g.cols, col + span)] - edges[col];
  const live = new Map();        // par colonne : la cellule fusionnée vers le bas dont la suite passe par ici est un titre
  const rows = g.rows.map((r, i) => {
    const repeat = i === 0 && r.head && g.rows.length > 1;
    const cells = r.cells.map(c => {
      if (!c.cont) live.set(c.col, c.head);
      const head = c.cont ? live.get(c.col) : c.head;
      const pr = `<w:tcW w:w="${wide(c.col, c.span)}" w:type="dxa"/>${c.span > 1 ? `<w:gridSpan w:val="${c.span}"/>` : ''}`
        + `${c.cont ? '<w:vMerge/>' : c.up > 1 ? '<w:vMerge w:val="restart"/>' : ''}${head ? `<w:shd w:val="clear" w:color="auto" w:fill="${TABLE_HEAD}"/>` : ''}`;
      return `<w:tc><w:tcPr>${pr}</w:tcPr>${c.cont ? '<w:p><w:pPr><w:pStyle w:val="Tableau"/></w:pPr></w:p>' : docxBlocks(c.node, ctx, S, { head: c.head })}</w:tc>`;
    }).join('');
    return `<w:tr><w:trPr><w:cantSplit/>${repeat ? '<w:tblHeader/>' : ''}</w:trPr>${cells}</w:tr>`;
  }).join('');
  return `<w:tbl><w:tblPr><w:tblStyle w:val="Grille"/><w:tblW w:w="${full}" w:type="dxa"/><w:tblLayout w:type="fixed"/></w:tblPr>`
    + `<w:tblGrid>${g.widths.map((_, i) => `<w:gridCol w:w="${wide(i, 1)}"/>`).join('')}</w:tblGrid>${rows}</w:tbl>`;
}

const docxLine = (style, text, more = '') => `<w:p><w:pPr><w:pStyle w:val="${style}"/>${more}</w:pPr><w:r><w:t xml:space="preserve">${xml(text)}</w:t></w:r></w:p>`;
/** Le signet qu'un titre porte pour le sommaire, autour de son texte. */
const docxMark = (mark, inner) => (mark ? `<w:bookmarkStart w:id="${mark.id}" w:name="${mark.name}"/>${inner}<w:bookmarkEnd w:id="${mark.id}"/>` : inner);

/**
 * Le sommaire est un vrai champ de Word, dans son bloc « Table des matières » : « Mettre à jour » le refait d'après les titres. Il est
 * déjà rempli, liens et numéros compris : Word n'a rien à demander à l'ouverture. Le champ se ferme dans sa dernière ligne : un
 * paragraphe de plus, même d'un point, passait seul à la page suivante quand le sommaire remplissait juste la sienne.
 */
function docxContents(lines) {
  const rows = lines.map((l, i) => `<w:p><w:pPr><w:pStyle w:val="TOC${l.level}"/></w:pPr>${i ? '' : fieldBegin('TOC \\o "1-3" \\h \\z \\u')}<w:hyperlink w:anchor="${l.mark.name}" w:history="1">`
    + `<w:r><w:t xml:space="preserve">${xml(l.title)}</w:t></w:r><w:r><w:tab/></w:r>${fieldBegin(`PAGEREF ${l.mark.name} \\h`)}<w:r><w:t>${l.page}</w:t></w:r>${FIELD_END}</w:hyperlink>${i === lines.length - 1 ? FIELD_END : ''}</w:p>`).join('');
  return '<w:sdt><w:sdtPr><w:docPartObj><w:docPartGallery w:val="Table of Contents"/><w:docPartUnique/></w:docPartObj></w:sdtPr><w:sdtContent>'
    + `${docxLine('TOCHeading', SUMMARY, '<w:pageBreakBefore/>')}${rows}</w:sdtContent></w:sdt>`;
}

function docxBody(book, ctx, S) {
  const out = [];
  if (book.title) out.push(docxLine('Title', book.title));
  if (book.cover) {
    [book.author, book.cover.line, book.cover.date].filter(Boolean).forEach((x, i) => out.push(docxLine('PageDeTitre', x, i ? '' : `<w:spacing w:before="${tw(COVER.name)}"/>`)));
    if (ctx.lines.length) out.push(docxContents(ctx.lines));
  }
  let firstChapter = !book.title && !book.cover;
  book.chapters.forEach((ch, i) => {
    ctx.head = 0;
    ctx.markOf = head => (ctx.lines.find(l => l.ch === i && l.head === head) || {}).mark || null;
    if (ch.title) {
      out.push(`<w:p><w:pPr><w:pStyle w:val="Heading1"/>${firstChapter ? '' : '<w:pageBreakBefore/>'}</w:pPr>${docxMark(ctx.markOf(-1), `<w:r><w:t xml:space="preserve">${xml(ch.title)}</w:t></w:r>`)}</w:p>`);
    } else if (!firstChapter) out.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
    firstChapter = false;
    out.push(ch.todo ? docxLine('AEcrire', TODO) : docxBlocks(ch.doc, ctx, S));
  });
  return out.join('');
}

/** Les styles de la page de titre, du sommaire et des parties à écrire. */
function docxCoverStyles(S, { cover, todo }) {
  const style = (id, name, ppr, rpr = '') => `<w:style w:type="paragraph"${/^TOC/.test(id) ? '' : ' w:customStyle="1"'} w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr>${ppr}</w:pPr>${rpr && `<w:rPr>${rpr}</w:rPr>`}</w:style>`;
  const size = z => `<w:sz w:val="${Math.round(z * 2)}"/><w:szCs w:val="${Math.round(z * 2)}"/>`;
  const space = (sb, sa, lv) => `<w:spacing w:before="${tw(sb)}" w:after="${tw(sa)}" w:line="${Math.round(lv * 240)}" w:lineRule="auto"/>`;
  const right = tw(S.page.w - S.page.ml - S.page.mr);
  const line = n => { const st = lineStyle(S, n); return style(`TOC${n}`, `toc ${n}`, `<w:tabs><w:tab w:val="right" w:leader="dot" w:pos="${right}"/></w:tabs>${space(st.sb, st.sa, st.lv)}<w:ind w:left="${tw(st.il)}" w:right="${tw(st.ir)}" w:firstLine="0"/><w:jc w:val="left"/>`, st.b ? '<w:b/>' : ''); };
  return (cover ? style('PageDeTitre', `Page de titre ${OURS}`, `${space(COVER.gap, 0, 1.15)}<w:ind w:firstLine="0"/><w:jc w:val="center"/>`, size(S.body.z + 2))
      + style('TOCHeading', 'TOC Heading', `<w:keepNext/>${space(S.title.sb, S.title.sa, S.title.lv)}<w:ind w:firstLine="0"/><w:jc w:val="left"/>`, `<w:b/>${size(S.title.z)}`) + line(1) + line(2) + line(3) : '')
    + (todo ? style('AEcrire', `${TODO} ${OURS}`, '<w:ind w:firstLine="0"/><w:jc w:val="left"/>', '<w:i/>') : '');
}

function docxStyles(S, bib, more = '') {
  const half = z => Math.round(z * 2);
  const line = lv => Math.round(lv * 240);
  const font = xml(S.font);
  const heading = (id, name, st, lvl) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:spacing w:before="${tw(st.sb)}" w:after="${tw(st.sa)}" w:line="${line(st.lv)}" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="left"/><w:outlineLvl w:val="${lvl}"/></w:pPr><w:rPr><w:b/>${st.i ? '<w:i/>' : ''}<w:sz w:val="${half(st.z)}"/><w:szCs w:val="${half(st.z)}"/></w:rPr></w:style>`;
  return `${XML_HEAD}<w:styles ${W_NS}>`
    + `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:eastAsia="${font}" w:cs="${font}"/><w:kern w:val="0"/><w:sz w:val="${half(S.body.z)}"/><w:szCs w:val="${half(S.body.z)}"/><w:lang w:val="fr-FR" w:eastAsia="fr-FR" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:widowControl/><w:spacing w:after="${tw(S.body.sa)}" w:line="${line(S.body.lv)}" w:lineRule="auto"/>${S.body.fi ? `<w:ind w:firstLine="${tw(S.body.fi)}"/>` : ''}<w:jc w:val="${S.body.jc}"/></w:pPr></w:style>`
    + '<w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>'
    + `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="${tw(COVER.top)}" w:after="0" w:line="${line(1.15)}" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:sz w:val="${half(S.title.z + 4)}"/><w:szCs w:val="${half(S.title.z + 4)}"/></w:rPr></w:style>`
    + heading('Heading1', 'heading 1', S.title, 0) + heading('Heading2', 'heading 2', S.h1, 1) + heading('Heading3', 'heading 3', S.h2, 2) + heading('Heading4', 'heading 4', S.h3, 3)
    + (bib ? `<w:style w:type="paragraph" w:styleId="Bibliography"><w:name w:val="Bibliography"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:spacing w:before="${tw(S.bib.sb)}" w:after="${tw(S.bib.sa)}"/><w:ind w:left="${tw(S.bib.il)}" w:hanging="${tw(-S.bib.fi)}"/><w:jc w:val="left"/></w:pPr></w:style>` : '')
    + `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="${tw(S.quote.sb)}" w:after="${tw(S.quote.sa)}" w:line="${line(S.quote.lv)}" w:lineRule="auto"/><w:ind w:left="${tw(S.quote.il)}" w:right="${tw(S.quote.ir)}" w:firstLine="0"/></w:pPr><w:rPr><w:sz w:val="${half(S.quote.z)}"/><w:szCs w:val="${half(S.quote.z)}"/></w:rPr></w:style>`
    + '<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:ind w:left="720" w:firstLine="0"/><w:contextualSpacing/></w:pPr></w:style>'
    + `<w:style w:type="paragraph" w:styleId="Separateur"><w:name w:val="Séparateur"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:spacing w:before="${tw(S.scene.sb)}" w:after="${tw(S.scene.sa)}"/><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="FootnoteText"><w:name w:val="footnote text"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/></w:pPr><w:rPr><w:sz w:val="${half(S.note.z)}"/><w:szCs w:val="${half(S.note.z)}"/></w:rPr></w:style>`
    + `<w:style w:type="paragraph" w:customStyle="1" w:styleId="Tableau"><w:name w:val="Tableau"/><w:basedOn w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:before="0" w:after="0" w:line="${line(S.cell.lv)}" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="left"/></w:pPr><w:rPr><w:sz w:val="${half(S.cell.z)}"/><w:szCs w:val="${half(S.cell.z)}"/></w:rPr></w:style>`
    + '<w:style w:type="paragraph" w:customStyle="1" w:styleId="TableauTitre"><w:name w:val="Tableau, ligne de titre"/><w:basedOn w:val="Tableau"/><w:qFormat/><w:pPr><w:keepNext/></w:pPr><w:rPr><w:b/></w:rPr></w:style>'
    + '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:uiPriority w:val="99"/><w:semiHidden/><w:unhideWhenUsed/><w:tblPr><w:tblInd w:w="0" w:type="dxa"/><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>'
    + `<w:style w:type="table" w:customStyle="1" w:styleId="Grille"><w:name w:val="Tableau quadrillé"/><w:basedOn w:val="TableNormal"/><w:tblPr><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b => `<w:${b} w:val="single" w:sz="4" w:space="0" w:color="${TABLE_LINE}"/>`).join('')}</w:tblBorders>`
    + `<w:tblCellMar><w:top w:w="${tw(S.table.py)}" w:type="dxa"/><w:left w:w="${tw(S.table.px)}" w:type="dxa"/><w:bottom w:w="${tw(S.table.py)}" w:type="dxa"/><w:right w:w="${tw(S.table.px)}" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>`
    + `<w:style w:type="paragraph" w:customStyle="1" w:styleId="Figure"><w:name w:val="Figure"/><w:basedOn w:val="Normal"/><w:next w:val="Caption"/><w:qFormat/><w:pPr><w:spacing w:before="${tw(S.figure.sb)}" w:after="${tw(S.figure.gap)}" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr></w:style>`
    + `<w:style w:type="paragraph" w:styleId="Caption"><w:name w:val="caption"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepLines/><w:spacing w:before="0" w:after="${tw(S.figure.sa)}" w:line="${line(S.caption.lv)}" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr><w:rPr><w:sz w:val="${half(S.caption.z)}"/><w:szCs w:val="${half(S.caption.z)}"/></w:rPr></w:style>`
    + '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style>'
    + '<w:style w:type="character" w:styleId="Hyperlink"><w:name w:val="Hyperlink"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>'
    + '<w:style w:type="paragraph" w:styleId="Footer"><w:name w:val="footer"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="center"/></w:pPr></w:style>'
    + `${more}</w:styles>`;
}

function docxNumbering(lists) {
  const lvl = (i, fmt, text) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${text}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (i + 1)}" w:hanging="360"/></w:pPr></w:lvl>`;
  const bullets = Array.from({ length: 9 }, (_, i) => lvl(i, 'bullet', BULLETS[i % 3])).join('');
  const fmts = ['decimal', 'lowerLetter', 'lowerRoman'];
  const numbers = Array.from({ length: 9 }, (_, i) => lvl(i, fmts[i % 3], `%${i + 1}.`)).join('');
  let nums = '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>';
  lists.forEach((start, k) => {
    nums += `<w:num w:numId="${k + 2}"><w:abstractNumId w:val="1"/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="${start}"/></w:lvlOverride></w:num>`;
  });
  return `${XML_HEAD}<w:numbering ${W_NS}><w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>${bullets}</w:abstractNum><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${numbers}</w:abstractNum>${nums}</w:numbering>`;
}

/**
 * Le manuscrit en .docx : chaque chapitre sur une nouvelle page, sous un « Titre 1 » ; les titres du texte en
 * « Titre 2 » à « Titre 4 » ; notes de bas de page, listes, citations, images, numéros de page.
 * book.cover, book.author, ch.todo : la page de titre, le sommaire et les parties à écrire (voir plus haut). La page de titre est la
 * première, sans numéro ; les autres portent le leur.
 * book.images : Map(identifiant → { bytes, type }), les images du texte (images.js).
 * book.zotero : { style, locale, noteType, bibl }, les réglages de Zotero que fromDocx avait lus ; sans style connu, Zotero
 * le demandera dans Word, plutôt que de tout remettre dans un style que personne n'a choisi.
 * Renvoie Promise<Uint8Array>.
 */
export async function toDocx(book, layout, now = new Date()) {
  const S = sheetOf(layout);
  const sized = book.chapters.map(ch => measure(ch.doc, layout, { title: ch.title }));
  const contents = book.cover ? numbered(book, sized, S) : { front: book.title ? 1 : 0, lines: [] };
  const ctx = {
    notes: [], links: [], lists: [], images: book.images || null, pics: [], drawn: 0, cites: false, bib: false, listed: false, bibl: cleanBibl(book.zotero && book.zotero.bibl),
    lines: contents.lines.map((l, i) => ({ ...l, mark: { id: i + 1, name: `_Toc${100000001 + i}` } })), head: 0, markOf: null,
  };
  const body = docxBody(book, ctx, S);
  const m = tw(S.page.mt);
  const sect = `<w:sectPr><w:footerReference w:type="default" r:id="rId5"/><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="${m}" w:right="${m}" w:bottom="${m}" w:left="${m}" w:header="708" w:footer="708" w:gutter="0"/>${book.cover ? '<w:titlePg/>' : ''}</w:sectPr>`;
  const document = `${XML_HEAD}<w:document ${W_NS}><w:body>${body || '<w:p/>'}${sect}</w:body></w:document>`;

  const sepPara = kind => `<w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/></w:pPr><w:r><w:${kind}/></w:r></w:p>`;
  let footnotes = `${XML_HEAD}<w:footnotes ${W_NS}><w:footnote w:type="separator" w:id="-1">${sepPara('separator')}</w:footnote><w:footnote w:type="continuationSeparator" w:id="0">${sepPara('continuationSeparator')}</w:footnote>`;
  ctx.notes.forEach((nn, i) => {
    footnotes += `<w:footnote w:id="${i + 1}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r><w:r><w:t xml:space="preserve"> </w:t></w:r>${docxRuns(nn, ctx, i + 1)}</w:p></w:footnote>`;
  });
  footnotes += '</w:footnotes>';

  const footer = `${XML_HEAD}<w:ftr ${W_NS}><w:p><w:pPr><w:pStyle w:val="Footer"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></w:ftr>`;
  const settings = `${XML_HEAD}<w:settings ${W_NS}><w:defaultTabStop w:val="709"/><w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr><w:compat><w:doNotUseHTMLParagraphAutoSpacing/><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="fr-FR"/></w:settings>`;

  const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  let rels = `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">`
    + `<Relationship Id="rId1" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="rId2" Type="${REL}/settings" Target="settings.xml"/>`
    + `<Relationship Id="rId3" Type="${REL}/numbering" Target="numbering.xml"/><Relationship Id="rId4" Type="${REL}/footnotes" Target="footnotes.xml"/>`
    + `<Relationship Id="rId5" Type="${REL}/footer" Target="footer1.xml"/>`;
  ctx.links.forEach((href, i) => { rels += `<Relationship Id="rIdL${i + 1}" Type="${REL}/hyperlink" Target="${xml(href)}" TargetMode="External"/>`; });
  const media = ctx.pics.map((id, i) => { const im = ctx.images.get(id); return [`image${i + 1}.${im.type === 'image/png' ? 'png' : 'jpeg'}`, im.bytes]; });
  media.forEach(([name], i) => { rels += `<Relationship Id="rIdI${i + 1}" Type="${REL}/image" Target="media/${name}"/>`; });
  rels += '</Relationships>';

  // Les totaux, tels que Word les afficherait : le Journal les relit si le fichier lui est redonné à suivre
  let words = 0;
  let chars = 0;
  let pages = contents.front;
  sized.forEach((mm, i) => {
    words += mm.words + countWords(book.chapters[i].title || '');
    chars += mm.chars;
    pages += mm.total;
  });
  const stamp = now.toISOString().replace(/\.\d+Z$/, 'Z');
  const core = `${XML_HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xml(nameOf(book))}</dc:title>${book.author ? `<dc:creator>${xml(book.author)}</dc:creator>` : ''}<dcterms:created xsi:type="dcterms:W3CDTF">${stamp}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${stamp}</dcterms:modified></cp:coreProperties>`;
  const app = `${XML_HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Le Journal de Bord</Application><Pages>${Math.max(1, pages)}</Pages><Words>${words}</Words><Characters>${chars}</Characters></Properties>`;

  const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml';
  const types = `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>`
    + `${media.some(m => /png$/.test(m[0])) ? '<Default Extension="png" ContentType="image/png"/>' : ''}${media.some(m => /jpeg$/.test(m[0])) ? '<Default Extension="jpeg" ContentType="image/jpeg"/>' : ''}`
    + `<Override PartName="/word/document.xml" ContentType="${CT}.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="${CT}.styles+xml"/>`
    + `<Override PartName="/word/settings.xml" ContentType="${CT}.settings+xml"/><Override PartName="/word/numbering.xml" ContentType="${CT}.numbering+xml"/>`
    + `<Override PartName="/word/footnotes.xml" ContentType="${CT}.footnotes+xml"/><Override PartName="/word/footer1.xml" ContentType="${CT}.footer+xml"/>`
    + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/></Types>';
  const root = `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`;

  const prefs = (ctx.cites || ctx.bib) && book.zotero && book.zotero.style ? zoteroCustomXml(book.zotero) : '';

  return makeZip([
    ['[Content_Types].xml', prefs ? types.replace('</Types>', '<Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/></Types>') : types],
    ['_rels/.rels', prefs ? root.replace('</Relationships>', `<Relationship Id="rId4" Type="${REL}/custom-properties" Target="docProps/custom.xml"/></Relationships>`) : root],
    ['word/document.xml', document],
    ['word/_rels/document.xml.rels', rels],
    ['word/styles.xml', docxStyles(S, ctx.bib, docxCoverStyles(S, { cover: !!book.cover, todo: book.chapters.some(ch => ch.todo) }))],
    ['word/settings.xml', settings],
    ['word/numbering.xml', docxNumbering(ctx.lists)],
    ['word/footnotes.xml', footnotes],
    ['word/footer1.xml', footer],
    ['docProps/core.xml', core],
    ['docProps/app.xml', app],
    ...(prefs ? [['docProps/custom.xml', prefs]] : []),
    ...media.map(([name, bytes]) => [`word/media/${name}`, bytes]),
  ], now);
}

/* ------------------------------------------------------------
   IMPORT — texte brut et Markdown
   Les imports rendent { content: [blocs], lost: { images } } ; les titres y gardent leur niveau
   d'origine (1 à 6), ramené ensuite à celui d'un chapitre (asChapter) ou de plusieurs (asChapters).
------------------------------------------------------------ */
const para = (content = [], align = null) => withContent({ type: 'paragraph', attrs: { align } }, content);
const txt = (text, marks) => (marks && marks.length ? { type: 'text', text, marks } : { type: 'text', text });

/** Texte brut : un paragraphe par ligne non vide (ou par bloc séparé d'une ligne vide, si le texte est coupé à la marge). */
export function fromPlain(text) {
  const src = String(text || '').replace(/\r\n?/g, '\n').replace(CONTROL, '');
  const blocks = src.split(/\n{2,}/).map(b => b.trim()).filter(Boolean);
  // Un texte « dur » (lignes coupées à 70-80 signes) : les lignes d'un même bloc forment un paragraphe
  const lines = src.split('\n').filter(l => l.trim());
  const wrapped = lines.length > 8 && blocks.length > 1 && lines.filter(l => l.length > 85).length < lines.length * 0.05
    && lines.filter(l => l.length >= 55).length > lines.length * 0.5;
  const content = [];
  for (const b of blocks) {
    if (/^(\*\s*){3,}$|^-{3,}$|^_{3,}$|^#\s*$/.test(b)) { content.push({ type: 'scene_break' }); continue; }
    if (wrapped) content.push(para([txt(b.replace(/\s*\n\s*/g, ' '))]));
    else for (const l of b.split('\n')) if (l.trim()) content.push(para([txt(l.trim())]));
  }
  return { content, lost: { images: 0 } };
}

function mdSpans(src, notes) {
  const out = [];
  const push = (text, marks) => { if (text) out.push(txt(text, marks)); };
  const re = /(\\[\\`*_[\]<>#~=|])|(\*\*|__)(?=\S)([\s\S]+?)\2|(\*|_)(?=\S)([\s\S]+?)\4(?![\p{L}\p{N}])|~~([\s\S]+?)~~|==([\s\S]+?)==|<u>([\s\S]+?)<\/u>|<sup>([\s\S]+?)<\/sup>|<sub>([\s\S]+?)<\/sub>|\[\^([^\]\s]+)\]|!\[[^\]]*\]\([^)]*\)|\[([^\]]+)\]\(([^)\s]+)(?:\s+"[^"]*")?\)|( {2,}\n|\\\n|<br\s*\/?>)/gu;
  const walk = (s, marks) => {
    let at = 0;
    let m;
    const r = new RegExp(re.source, re.flags);
    while ((m = r.exec(s))) {
      push(s.slice(at, m.index).replace(/\n/g, ' '), marks);
      at = r.lastIndex;
      const add = t => [...marks, { type: t }];
      if (m[1]) push(m[1][1], marks);
      else if (m[2]) walk(m[3], add('strong'));
      else if (m[4]) walk(m[5], add('em'));
      else if (m[6] !== undefined) walk(m[6], add('strike'));
      else if (m[7] !== undefined) walk(m[7], add('highlight'));
      else if (m[8] !== undefined) walk(m[8], add('underline'));
      else if (m[9] !== undefined) walk(m[9], add('sup'));
      else if (m[10] !== undefined) walk(m[10], add('sub'));
      else if (m[11] !== undefined) {
        const body = notes && notes.get(m[11]);
        if (body !== undefined) out.push({ type: 'footnote', content: mdSpans(body, null).filter(x => x.type === 'text') });
      } else if (m[12] !== undefined) {
        const href = safeHref(m[13]);
        walk(m[12], href ? [...marks, { type: 'link', attrs: { href } }] : marks);
      } else if (m[14]) out.push({ type: 'hard_break' });
      else if (/^!\[/.test(m[0]) && notes) notes.images = (notes.images || 0) + 1;
    }
    push(s.slice(at).replace(/\n/g, ' '), marks);
  };
  walk(String(src), []);
  return out;
}

/** Les cellules d'une ligne de tableau Markdown (« \\| » est une barre du texte, pas une séparation). */
function mdCells(line) {
  const out = [''];
  const src = line.trim().replace(/^\|/, '');
  for (let i = 0; i < src.length; i++) {
    if (src[i] === '\\' && src[i + 1] === '|') { out[out.length - 1] += '|'; i++; }
    else if (src[i] === '|') out.push('');
    else out[out.length - 1] += src[i];
  }
  if (out.length > 1 && !out[out.length - 1].trim()) out.pop();
  return out.map(c => c.trim());
}
const MD_RULE = /^\s{0,3}\|?\s*:?-+:?\s*(\|\s*:?-+:?\s*)*\|?\s*$/;

/** Un tableau Markdown : lines[0] est la ligne de titre quand head est vrai ; aligns, l'alignement de chaque colonne. */
function mdTableNode(lines, head, aligns, notes) {
  const grid = lines.map(mdCells);
  const cols = Math.max(...grid.map(r => r.length));
  // Dans une cellule, <br> sépare les paragraphes ; « - » et « 1. » y font une liste
  const inside = (src, align) => {
    const out = [];
    for (const part of src.split(/<br\s*\/?>/i)) {
      const li = /^\s*(?:([-+*])|(\d{1,4})[.)])\s+(.*)$/.exec(part);
      if (!li) { out.push(para(mdSpans(part.trim(), notes), align)); continue; }
      const type = li[1] ? 'bullet_list' : 'ordered_list';
      const item = { type: 'list_item', content: [para(mdSpans(li[3], notes), align)] };
      const last = out[out.length - 1];
      if (last && last.type === type) last.content.push(item);
      else out.push(li[1] ? { type, content: [item] } : { type, attrs: { order: Number(li[2]) || 1 }, content: [item] });
    }
    return out;
  };
  const rows = grid.map((r, i) => ({
    type: 'table_row',
    content: Array.from({ length: cols }, (_, k) => ({ type: head && i === 0 ? 'table_header' : 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: inside(r[k] || '', aligns[k] || null) })),
  }));
  // Une ligne de titre toute vide n'est là que parce que le format l'exige
  if (head && rows.length > 1 && grid[0].every(c => !c)) rows.shift();
  return { type: 'table', content: rows };
}

/** Ce qu'un titre peut contenir : du texte et des notes. */
const forHead = list => list.filter(x => x.type === 'text' || x.type === 'footnote');
/** Les notes d'un titre ou d'une légende qui n'en acceptent pas : leurs appels, dans un paragraphe à eux. [] s'il n'y en a pas. */
const noteLine = list => {
  const notes = (list || []).filter(x => x.type === 'footnote');
  return notes.length ? [para(notes.flatMap((n, i) => (i ? [{ type: 'text', text: ' ' }, n] : [n])))] : [];
};

/** Markdown : titres, emphases, listes (imbriquées), tableaux, citations, notes [^n], séparateurs. */
export function fromMarkdown(text) {
  const src = String(text || '').replace(/\r\n?/g, '\n').replace(CONTROL, '').replace(/^---\n[\s\S]*?\n---\n/, '');
  const notes = new Map();
  const lines = [];
  // Les définitions de notes sortent du texte
  const raw = src.split('\n');
  for (let i = 0; i < raw.length; i++) {
    const m = /^\[\^([^\]\s]+)\]:\s*(.*)$/.exec(raw[i]);
    if (!m) { lines.push(raw[i]); continue; }
    let body = m[2];
    while (i + 1 < raw.length && /^( {2,}|\t)\S/.test(raw[i + 1])) body += ' ' + raw[++i].trim();
    notes.set(m[1], body);
  }
  const content = [];
  const stack = [];           // listes ouvertes : { indent, node }
  let buf = [];
  let quote = [];
  const flushPara = () => {
    if (!buf.length) return;
    const spans = mdSpans(buf.join('\n').replace(/\s+$/, ''), notes);
    buf = [];
    if (!spans.length && !stack.length) return;          // une image seule, par exemple : rien à garder
    const node = para(spans);
    if (stack.length) { const li = stack[stack.length - 1].node.content; li[li.length - 1].content.push(node); } else content.push(node);
  };
  const flushQuote = () => {
    if (!quote.length) return;
    const paras = quote.join('\n').split(/\n\s*\n/).map(q => q.trim()).filter(Boolean).map(q => para(mdSpans(q, notes)));
    quote = [];
    if (paras.length) content.push({ type: 'blockquote', content: paras });
  };
  const closeLists = () => { flushPara(); stack.length = 0; };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*```|^\s*~~~/.test(line)) {          // bloc de code : gardé comme du texte, ligne à ligne
      closeLists(); flushQuote();
      i++;
      while (i < lines.length && !/^\s*```|^\s*~~~/.test(lines[i])) { if (lines[i].trim()) content.push(para([txt(lines[i])])); i++; }
      continue;
    }
    if (!line.trim()) { flushPara(); flushQuote(); continue; }
    const q = /^\s{0,3}>\s?(.*)$/.exec(line);
    if (q) { closeLists(); quote.push(q[1]); continue; }
    flushQuote();
    const h = /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
    if (h) {
      closeLists();
      content.push(withContent({ type: 'heading', attrs: { level: h[1].length, id: null, align: null } }, forHead(mdSpans(h[2], notes))));
      continue;
    }
    // Titre souligné (=== ou ---) sous une ligne de texte
    if (buf.length === 1 && !stack.length && /^\s{0,3}(=+|-+)\s*$/.test(line)) {
      const level = line.trim()[0] === '=' ? 1 : 2;
      content.push(withContent({ type: 'heading', attrs: { level, id: null, align: null } }, forHead(mdSpans(buf[0], notes))));
      buf = [];
      continue;
    }
    if (/^\s{0,3}((\*\s*){3,}|(-\s*){3,}|(_\s*){3,})$/.test(line)) { closeLists(); content.push({ type: 'scene_break' }); continue; }
    // Tableau : des lignes en « | » ; la deuxième, faite de tirets, annonce que la première est un titre
    const ruled = line.includes('|') && MD_RULE.test(lines[i + 1] || '') && /\|/.test(lines[i + 1]) && !buf.length;
    if (ruled || /^\s*\|.*\|\s*$/.test(line)) {
      closeLists();
      const rule = ruled ? mdCells(lines[i + 1]) : [];
      const rows = [line];
      if (ruled) i++;
      while (i + 1 < lines.length && lines[i + 1].trim() && lines[i + 1].includes('|')) rows.push(lines[++i]);
      content.push(mdTableNode(rows, ruled, rule.map(r => (/^:.*:$/.test(r) ? 'center' : /:$/.test(r) ? 'right' : null)), notes));
      continue;
    }
    const li = /^(\s*)([-+*]|\d{1,9}[.)])\s+(.*)$/.exec(line);
    if (li) {
      flushPara();
      const indent = li[1].replace(/\t/g, '    ').length;
      const ordered = /\d/.test(li[2]);
      while (stack.length && stack[stack.length - 1].indent > indent) stack.pop();
      let top = stack[stack.length - 1];
      const type = ordered ? 'ordered_list' : 'bullet_list';
      if (!top || top.indent < indent || top.node.type !== type) {
        if (top && top.indent === indent) { stack.pop(); top = stack[stack.length - 1]; }
        const node = ordered ? { type, attrs: { order: Math.max(1, parseInt(li[2], 10) || 1) }, content: [] } : { type, content: [] };
        if (top) { const items = top.node.content; items[items.length - 1].content.push(node); } else content.push(node);
        stack.push({ indent, node });
      }
      stack[stack.length - 1].node.content.push({ type: 'list_item', content: [] });
      buf = [li[3]];
      continue;
    }
    if (stack.length && !/^\s/.test(line) && !buf.length) stack.length = 0;   // une ligne sans retrait après une ligne vide : la liste est finie
    buf.push(line.replace(/^\s+/, ''));       // les deux espaces de fin de ligne (retour à la ligne) sont gardées
  }
  closeLists();
  flushQuote();
  return { content, lost: { images: notes.images || 0 } };
}

/* ------------------------------------------------------------
   IMPORT — Word (.docx)
------------------------------------------------------------ */
const WNS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const RNS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const kidsOf = (el, name) => { const out = []; for (let c = el && el.firstElementChild; c; c = c.nextElementSibling) if (!name || c.localName === name) out.push(c); return out; };
const kid = (el, name) => { for (let c = el && el.firstElementChild; c; c = c.nextElementSibling) if (c.localName === name) return c; return null; };
const wval = el => (el ? el.getAttributeNS(WNS, 'val') || el.getAttribute('w:val') : null);
const on = el => { if (!el) return false; const v = wval(el); return v === null || !/^(0|false|off|none)$/i.test(v); };

/** La police et la taille écrites dans des propriétés de texte : { f, z } (vide et 0 quand rien n'est dit). */
function faceOf(rPr) {
  const fonts = kid(rPr, 'rFonts');
  return {
    f: (fonts && (fonts.getAttributeNS(WNS, 'ascii') || fonts.getAttribute('w:ascii') || fonts.getAttributeNS(WNS, 'hAnsi') || fonts.getAttribute('w:hAnsi'))) || '',
    z: (Number(wval(kid(rPr, 'sz'))) || 0) / 2,
  };
}

/**
 * La mise en forme ordinaire d'un fichier : la police, la taille et l'alignement qui portent le plus de texte courant.
 * À l'import, seul ce qui s'en écarte est gardé : le reste prend la mise en page choisie dans le Journal.
 */
function docxUsual(body, styles) {
  const chain = (id, get) => { for (let k = 0, x = styles.get(id); x && k < 8; k++) { const v = get(x); if (v) return v; x = styles.get(x.base); } return ''; };
  const tally = [new Map(), new Map(), new Map()];
  const add = (m, key, n) => m.set(key, (m.get(key) || 0) + n);
  for (const p of body.getElementsByTagNameNS(WNS, 'p')) {
    const pPr = kid(p, 'pPr');
    const id = wval(kid(pPr, 'pStyle')) || styles.normal || '';
    const st = styles.get(id) || {};
    if (st.head !== undefined || st.title || st.toc) continue;
    let all = 0;
    for (const r of p.getElementsByTagNameNS(WNS, 'r')) {
      let n = 0;
      for (const t of kidsOf(r, 't')) n += t.textContent.length;
      if (!n) continue;
      const own = faceOf(kid(r, 'rPr'));
      add(tally[0], own.f || chain(id, x => x.face.f) || (styles.face || {}).f || '', n);
      add(tally[1], own.z || chain(id, x => x.face.z) || (styles.face || {}).z || 10, n);
      all += n;
    }
    if (all) add(tally[2], jcOf(wval(kid(pPr, 'jc')) || chain(id, x => x.jc)) || 'left', all);
  }
  const most = m => [...m].sort((a, b) => b[1] - a[1]).map(x => x[0])[0];
  return { f: most(tally[0]) || '', z: most(tally[1]) || 0, jc: most(tally[2]) || 'left' };
}
const jcOf = v => ({ center: 'center', right: 'right', end: 'right', both: 'justify', distribute: 'justify', left: 'left', start: 'left' }[v] || '');

/** Le type d'une image d'après ses premiers octets ('' : format que les navigateurs ne savent pas lire, comme EMF ou TIFF). */
export function imageType(b) {
  if (!b || b.length < 12) return '';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x38) return 'image/gif';
  if (b[0] === 0x42 && b[1] === 0x4D) return 'image/bmp';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}
export function newImageId() {
  const b = new Uint8Array(15);
  globalThis.crypto.getRandomValues(b);
  return [...b].map(x => (x % 36).toString(36)).join('');
}

function docxStyleMap(stylesDoc) {
  const map = new Map();       // styleId → { head: 1..9, quote, toc, title, em, strong }
  if (!stylesDoc) return map;
  for (const st of stylesDoc.getElementsByTagNameNS(WNS, 'style')) {
    const id = st.getAttributeNS(WNS, 'styleId') || st.getAttribute('w:styleId') || '';
    const name = (wval(kid(st, 'name')) || id).toLowerCase();
    const info = {};
    const h = /^(?:heading|titre|überschrift|titolo|título|titulo)\s*(\d)$/.exec(name) || /^heading(\d)$/.exec(id.toLowerCase());
    const lvl = kid(kid(st, 'pPr'), 'outlineLvl');
    if (h) info.head = Number(h[1]);
    else if (lvl && Number(wval(lvl)) < 9 && st.getAttributeNS(WNS, 'type') !== 'character') info.head = Number(wval(lvl)) + 1;
    if (/^(title|titre|titre principal)$/.test(name)) info.title = true;
    if (/quote|citation|block text/.test(name)) info.quote = true;
    if (/^(toc|tm)\s*\d|table des mati|table of contents|^toc heading|en-tête de table/.test(name) || name.endsWith(OURS.toLowerCase())) info.toc = true;
    if (/^(caption|légende|legende)$/.test(name)) info.caption = true;
    if (/^(emphasis|accentuation|emphase)/.test(name)) info.em = true;
    if (/^(strong|élevé|eleve)/.test(name)) info.strong = true;
    if (on(kid(kid(st, 'rPr'), 'smallCaps'))) info.caps = true;
    info.base = wval(kid(st, 'basedOn')) || '';
    info.face = faceOf(kid(st, 'rPr'));
    info.jc = wval(kid(kid(st, 'pPr'), 'jc')) || '';
    if (st.getAttributeNS(WNS, 'type') === 'paragraph' && /^(1|true)$/.test(st.getAttributeNS(WNS, 'default') || '')) map.normal = id;
    map.set(id, info);
  }
  map.face = faceOf(kid(kid(kid(stylesDoc.documentElement, 'docDefaults'), 'rPrDefault'), 'rPr'));
  // Un style « basé sur » un titre en est un aussi
  for (const [, info] of map) {
    let b = info.base;
    for (let k = 0; k < 6 && b && info.head === undefined && !info.quote; k++) {
      const p = map.get(b);
      if (!p) break;
      if (p.head !== undefined) info.head = p.head;
      if (p.quote) info.quote = true;
      b = p.base;
    }
  }
  return map;
}

function docxNumMap(numDoc) {
  const kinds = new Map();     // numId → [nature par niveau] ('ul' | 'ol')
  if (!numDoc) return kinds;
  const abs = new Map();
  for (const a of numDoc.getElementsByTagNameNS(WNS, 'abstractNum')) {
    const levels = [];
    for (const l of kidsOf(a, 'lvl')) {
      const i = Number(l.getAttributeNS(WNS, 'ilvl') || l.getAttribute('w:ilvl') || 0);
      const fmt = wval(kid(l, 'numFmt')) || 'decimal';
      levels[i] = fmt === 'bullet' || fmt === 'none' ? 'ul' : 'ol';
    }
    abs.set(a.getAttributeNS(WNS, 'abstractNumId') || a.getAttribute('w:abstractNumId'), levels);
  }
  for (const n of numDoc.getElementsByTagNameNS(WNS, 'num')) {
    const id = n.getAttributeNS(WNS, 'numId') || n.getAttribute('w:numId');
    kinds.set(id, abs.get(wval(kid(n, 'abstractNumId'))) || []);
  }
  return kinds;
}

/* Les citations d'un fichier Word. Zotero et Mendeley Desktop : le code d'un champ. Mendeley Cite : l'étiquette d'un contrôle de contenu, en base64. */
const CITE_CODE = /^ADDIN (ZOTERO_ITEM|ZOTERO_CITATION|CSL_CITATION)\b/;
const BIBL_CODE = /^ADDIN (ZOTERO_BIBL\b|Mendeley Bibliography CSL_BIBLIOGRAPHY)/;
const MENDELEY_CITE = 'MENDELEY_CITATION_v3_';
const MENDELEY_BIBL = /^MENDELEY_BIBLIOGRAPHY/;
const tagOf = sdt => wval(kid(kid(sdt, 'sdtPr'), 'tag')) || '';
const jsonIn = code => { try { return JSON.parse(code.slice(code.indexOf('{'), code.lastIndexOf('}') + 1)); } catch { return null; } };
const ofMendeley = tag => {
  try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(tag.slice(MENDELEY_CITE.length)), c => c.charCodeAt(0))).replace(/\0+$/, '')); } catch { return null; }
};
/** Deux textes affichés sont-ils le même ? Les espaces et les traits d'union changent de signe entre Word et son fichier. */
const sameInk = (a, b) => { const s = x => String(x).replace(/[\u00AD\u001F]/g, '').replace(/[\u001E\u2010\u2011]/g, '-').replace(/\s+/g, ' ').trim(); return s(a) === s(b); };

/**
 * Une citation lue dans un fichier → { data, auto, rich }, ou null si l'une de ses sources ne pourrait pas être reprise
 * (elle reste alors du texte ordinaire). data : ce que l'on garde, sans les résumés, qui pèsent plus que tout le reste, et
 * sous un numéro neuf (recopiées dans Word, deux citations ont le même) ; auto et rich : le texte que l'outil avait écrit.
 */
function citeFrom(d) {
  if (!d || !Array.isArray(d.citationItems) || !d.citationItems.length) return null;
  const items = [];
  for (const i of d.citationItems) {
    if (!i || typeof i !== 'object') return null;
    const out = {};
    for (const k of ['id', 'itemData', 'locator', 'label', 'prefix', 'suffix', 'suppress-author', 'author-only']) if (i[k] !== undefined) out[k] = i[k];
    if (out.itemData && typeof out.itemData === 'object') { out.itemData = { ...out.itemData }; delete out.itemData.abstract; }
    out.uris = urisOf({ ...i, itemData: out.itemData });
    if (!out.uris.length) return null;
    items.push(out);
  }
  const own = d.properties || {};
  const properties = {};
  for (const k of ['custom', 'dontUpdate', 'unsorted']) if (own[k] !== undefined) properties[k] = own[k];
  return {
    data: { citationID: randomId(), properties, citationItems: items },
    auto: own.plainCitation || (d.mendeley && d.mendeley.plainTextFormattedCitation) || (d.manualOverride && d.manualOverride.citeprocText) || '',
    rich: own.formattedCitation || '',
  };
}

/**
 * Un fichier Word (.docx) → { content, lost, images, zotero }. Les tableaux gardent leurs colonnes, leurs largeurs et leurs
 * cellules fusionnées ; les images leur taille et leur légende ; les zones de texte et les commentaires sont laissés.
 * images : [{ id, bytes, type }], les images citées par les blocs figure, telles que dans le fichier (images.js les
 * réduit avant de les garder). Celles que le navigateur ne sait pas lire sont comptées dans lost.images.
 * Les citations de Zotero et de Mendeley restent des citations. zotero : les réglages du fichier, à rendre à toDocx
 * ({ style, locale, noteType, bibl }, ou null) ; lost.gdocs : celles d'un Google Doc, dont il ne reste que le texte.
 */
export async function fromDocx(buffer) {
  const zip = openZip(buffer);
  const [docXml, stylesXml, notesXml, endXml, numXml, relsXml, custXml] = await Promise.all([
    zip.text('word/document.xml'), zip.text('word/styles.xml'), zip.text('word/footnotes.xml'), zip.text('word/endnotes.xml'),
    zip.text('word/numbering.xml'), zip.text('word/_rels/document.xml.rels'), zip.text('docProps/custom.xml'),
  ]);
  if (!docXml) throw new Error('docx-empty');
  const parser = new globalThis.DOMParser();
  const parse = x => (x ? parser.parseFromString(x, 'application/xml') : null);
  const doc = parse(docXml);
  const body = doc.getElementsByTagNameNS(WNS, 'body')[0];
  if (!body) throw new Error('docx-empty');
  const styles = docxStyleMap(parse(stylesXml));
  const nums = docxNumMap(parse(numXml));
  const usual = docxUsual(body, styles);
  const links = new Map();
  const files = new Map();     // relation → fichier d'image de l'archive
  const relsDoc = parse(relsXml);
  if (relsDoc) for (const r of relsDoc.getElementsByTagName('Relationship')) if (/\/image$/.test(r.getAttribute('Type') || '') && r.getAttribute('TargetMode') !== 'External') files.set(r.getAttribute('Id'), (r.getAttribute('Target') || '').replace(/^\/?(word\/)?/, 'word/'));
  if (relsDoc) for (const r of relsDoc.getElementsByTagName('Relationship')) if (/hyperlink$/.test(r.getAttribute('Type') || '')) links.set(r.getAttribute('Id'), r.getAttribute('Target'));
  // Les notes de bas de page et celles de fin de document : les unes et les autres deviennent des notes de bas de page
  const noteEls = new Map();
  for (const [notes, name] of [[parse(notesXml), 'footnote'], [parse(endXml), 'endnote']]) {
    if (notes) for (const f of notes.getElementsByTagNameNS(WNS, name)) {
      if (f.getAttributeNS(WNS, 'type') || f.getAttribute('w:type')) continue;
      noteEls.set(`${name}Reference ${f.getAttributeNS(WNS, 'id') || f.getAttribute('w:id')}`, f);
    }
  }
  const lost = { images: 0, gdocs: 0 };
  let zotero = zoteroPrefs(parse(custXml));

  // Les images sont lues d'avance : le parcours du texte qui suit est d'une traite
  const kept = new Map();      // fichier → { id, bytes, type }
  let weight = 0;
  for (const name of new Set(files.values())) {
    const bytes = zip.has(name) && zip.size(name) < 40e6 && weight < 150e6 ? await zip.bytes(name) : null;
    const type = imageType(bytes);
    if (!type) continue;
    weight += bytes.length;
    kept.set(name, { id: newImageId(), bytes, type });
  }
  const used = new Set();
  const sect = kid(body, 'sectPr') || body.getElementsByTagNameNS(WNS, 'sectPr')[0];
  const num = (el, name) => (el ? Number(el.getAttributeNS(WNS, name) || el.getAttribute(`w:${name}`)) || 0 : 0);
  const pgW = num(kid(sect, 'pgSz'), 'w') || 11906;
  const textW = Math.max(100, (pgW - num(kid(sect, 'pgMar'), 'left') - num(kid(sect, 'pgMar'), 'right')) / 20);      // largeur du texte, en points
  /** L'image d'un dessin de Word → un bloc figure, ou null. */
  const figureOf = el => {
    const deep = (name, from = el) => { for (const x of from.getElementsByTagName('*')) if (x.localName === name) return x; return null; };
    const blip = deep('blip') || deep('imagedata');
    const img = blip && kept.get(files.get(blip.getAttributeNS(RNS, 'embed') || blip.getAttribute('r:embed') || blip.getAttributeNS(RNS, 'id') || blip.getAttribute('r:id')));
    if (!img) return null;
    const ext = deep('extent');
    let w = ext ? Number(ext.getAttribute('cx')) / EMU : 0;
    let h = ext ? Number(ext.getAttribute('cy')) / EMU : 0;
    if (!w) {
      const shape = deep('shape');
      const css = (shape && shape.getAttribute('style')) || '';
      const pt = k => { const m = new RegExp(`(?:^|;)\\s*${k}:\\s*([\\d.]+)(pt|in|cm|px)?`).exec(css); return m ? Number(m[1]) * ({ in: 72, cm: CM, px: 0.75 }[m[2]] || 1) : 0; };
      w = pt('width'); h = pt('height');
    }
    // Un filet, une puce, une image d'un pixel : rien à garder
    if (w && h && (w < 8 || h < 8)) return null;
    used.add(img);
    const props = deep('docPr');
    const alt = (props && props.getAttribute('descr')) || '';
    return { type: 'figure', attrs: { id: img.id, w: w ? Math.round((w / textW) * 100) : 100, align: null, nw: Math.round((w || 400) * 2), nh: Math.round((h || 300) * 2), alt: /^(image|une image|a picture|picture)\b.*(généré|generated)/i.test(alt) ? '' : alt } };
  };

  const marksOf = (rPr, base, plain = false) => {
    const marks = [...base];
    const add = (t, attrs) => { if (!marks.some(m => m.type === t)) marks.push(attrs ? { type: t, attrs } : { type: t }); };
    if (!rPr) return marks;
    const st = styles.get(wval(kid(rPr, 'rStyle')) || '');
    if (st && st.em) add('em');
    if (st && st.strong) add('strong');
    if (on(kid(rPr, 'b'))) add('strong');
    if (on(kid(rPr, 'i'))) add('em');
    if (on(kid(rPr, 'smallCaps')) || (st && st.caps)) add('smallcaps');
    if (on(kid(rPr, 'strike')) || on(kid(rPr, 'dstrike'))) add('strike');
    const u = kid(rPr, 'u');
    if (u && wval(u) && wval(u) !== 'none') add('underline');
    const va = wval(kid(rPr, 'vertAlign'));
    if (va === 'superscript') add('sup'); else if (va === 'subscript') add('sub');
    const hl = wval(kid(rPr, 'highlight'));
    if (hl && hl !== 'none') add('highlight', { color: /green/i.test(hl) ? 'green' : /cyan|blue/i.test(hl) ? 'blue' : /magenta|red/i.test(hl) ? 'pink' : null });
    else {
      const shd = kid(rPr, 'shd');                                    // la trame de fond : nos couleurs douces, et le surligneur de Google Docs
      const near = shd && hiliteNear(shd.getAttributeNS(WNS, 'fill') || shd.getAttribute('w:fill'));
      if (near) add('highlight', { color: near[0] || null });
    }
    if (!plain && !base.some(m => m.type === 'link')) {
      const ink = inkOf6(wval(kid(rPr, 'color')));
      if (ink) add('color', { c: ink });
      const own = faceOf(rPr);
      if (own.z && own.z !== usual.z) add('size', { z: own.z });
      const name = own.f && own.f.toLowerCase() !== usual.f.toLowerCase() ? FONTS.find(f => f.toLowerCase() === own.f.toLowerCase()) : '';
      if (name) add('font', { name });
    }
    return marks;
  };

  /*
   * Les champs de Word s'ouvrent, puis se ferment, et s'emboîtent : { code, sep, cite, bib }. Avant « separate », c'est le
   * code, qui ne se lit pas ; après, le résultat affiché. cite : { attrs, text… }, la citation dont c'est le texte ;
   * bib : { paras, ended }, la bibliographie, qui court sur plusieurs paragraphes.
   */
  const beginCite = (d, inNote) => {
    const c = citeFrom(d);
    if (!c) return null;
    // Un style qui cite dans le texte, et une citation dans une note : la personne l'y a mise, elle y restera (cites.js, onlyCites)
    if (inNote && zotero && zotero.style && !zotero.noteType) c.data.properties.inNote = true;
    return { ...c, text: '', attrs: { csl: JSON.stringify(c.data) } };
  };
  /** Son texte est lu. S'il n'est plus celui que l'outil avait écrit, on garde ce dernier : Zotero demandera avant de le remettre. */
  const endCite = f => {
    const c = f.cite;
    f.cite = null;
    if (!c || !c.auto || sameInk(c.text, c.auto)) return;
    c.attrs.csl = JSON.stringify({ ...c.data, properties: { ...c.data.properties, ...(c.rich ? { formattedCitation: c.rich } : {}), plainCitation: c.auto } });
  };
  const readField = (f, inNote) => {
    const code = f.code.trim();
    f.sep = true;
    if (CITE_CODE.test(code)) f.cite = beginCite(jsonIn(code), inNote);
    else if (BIBL_CODE.test(code)) {
      f.bib = { paras: [], ended: false };
      const bibl = cleanBibl(JSON.stringify(jsonIn(code)));
      if (bibl) zotero = { style: '', locale: '', noteType: 0, ...zotero, bibl };
    }
    return f;
  };
  const endField = (f, state) => { endCite(f); if (f.bib) { f.bib.ended = true; state.ended = f.bib; } };

  /** Le contenu en ligne d'un paragraphe (ou d'une note). */
  const inline = (el, base, out, state, inNote) => {
    const inField = (f, node) => {
      state.fields.push(f);
      inline(node, base, out, state, inNote);
      if (state.fields.includes(f)) state.fields.splice(state.fields.indexOf(f), 1);
      endField(f, state);
    };
    for (const c of kidsOf(el)) {
      switch (c.localName) {
        case 'r': {
          const all = marksOf(kid(c, 'rPr'), base, inNote);
          const bare = all.filter(m => m.type !== 'smallcaps');
          /** Du texte, dans la citation et la bibliographie où l'on est. Les petites capitales n'y sont reprises que là, où le style les demande. */
          const say = text => {
            const { cite } = state.fields.find(f => f.cite) || {};
            const { bib } = state.fields.find(f => f.bib) || {};
            if (cite) cite.text += text;
            if (text.trim()) { if (bib) state.bib = bib; else state.loose = true; }
            out.push(txt(text, cite ? [...all, { type: 'cite', attrs: cite.attrs }] : bib ? all : bare));
          };
          for (const t of kidsOf(c)) {
            const top = state.fields[state.fields.length - 1];
            if (t.localName === 'fldChar') {
              const ty = t.getAttributeNS(WNS, 'fldCharType') || t.getAttribute('w:fldCharType');
              if (ty === 'begin') state.fields.push({ code: '', sep: false });
              else if (ty === 'separate' && top) readField(top, inNote);
              else if (ty === 'end' && top) { state.fields.pop(); endField(top, state); }
              continue;
            }
            if (t.localName === 'instrText') { if (top && !top.sep) top.code += t.textContent; continue; }
            if (state.fields.some(f => !f.sep)) continue;
            if (t.localName === 't') { if (t.textContent) say(t.textContent); }
            else if (t.localName === 'tab') say('\t');
            else if (t.localName === 'noBreakHyphen') say('\u2011');
            else if (t.localName === 'br' || t.localName === 'cr') {
              const ty = t.getAttributeNS(WNS, 'type') || t.getAttribute('w:type');
              if (ty === 'page') state.pageBreak = true;
              else if (!inNote && !state.fields.some(f => f.cite)) out.push({ type: 'hard_break' });
              else say(' ');
            } else if (/^(foot|end)noteReference$/.test(t.localName) && !inNote) {
              const f = noteEls.get(`${t.localName} ${t.getAttributeNS(WNS, 'id') || t.getAttribute('w:id')}`);
              const content = [];
              if (f) {
                const fields = [];
                kidsOf(f, 'p').forEach((p, i) => {
                  if (i) content.push(txt(' '));
                  inline(p, [], content, { fields }, true);
                  endPara(fields);
                });
              }
              // L'espace que Word met après l'appel de note, en tête de la note
              if (content[0] && content[0].type === 'text') content[0] = { ...content[0], text: content[0].text.replace(/^\s+/, '') };
              out.push({ type: 'footnote', content: content.filter(x => x.type === 'text' && x.text) });
            } else if (t.localName === 'drawing' || t.localName === 'pict' || t.localName === 'object') {
              const fig = inNote ? null : figureOf(t);
              if (fig) out.push(fig); else lost.images++;
            }
          }
          break;
        }
        case 'hyperlink': {
          let href = safeHref(links.get(c.getAttributeNS(RNS, 'id') || c.getAttribute('r:id')) || '');
          // Google Docs : une citation Zotero exportée n'est plus qu'un lien ; on garde le texte et on le signale
          if (/^https:\/\/www\.zotero\.org\/google-docs\//.test(href)) { href = ''; lost.gdocs++; }
          inline(c, href ? [...base, { type: 'link', attrs: { href } }] : base, out, state, inNote);
          break;
        }
        case 'sdt': {
          const tag = tagOf(c);
          if (tag.startsWith(MENDELEY_CITE)) inField({ sep: true, cite: beginCite(ofMendeley(tag), inNote) }, c);
          else if (MENDELEY_BIBL.test(tag)) inField({ sep: true, bib: { paras: [], ended: false } }, c);
          else inline(c, base, out, state, inNote);
          break;
        }
        case 'fldSimple': inField(readField({ code: c.getAttributeNS(WNS, 'instr') || c.getAttribute('w:instr') || '' }, inNote), c); break;
        case 'ins': case 'moveTo': case 'smartTag': case 'sdtContent': case 'customXml': case 'bdo': case 'dir':
          inline(c, base, out, state, inNote);
          break;
        default: break;          // w:del et w:moveFrom (texte supprimé ou déplacé en suivi des modifications), signets, commentaires…
      }
    }
  };
  /** Un paragraphe finit : une citation y finit aussi, et un code de champ resté ouvert (entrée d'index…) ne mange pas la suite. */
  const endPara = fields => { for (const f of fields) { endCite(f); f.sep = true; } };

  let content = [];
  let listStack = [];          // [{ node, level, numId }]
  const closeList = () => { listStack = []; };
  const pushBlock = b => {
    const last = content[content.length - 1];
    if (b.type === 'blockquote' && last && last.type === 'blockquote') last.content.push(...b.content);
    else content.push(b);
  };

  const bodyFields = [];
  const hung = new WeakSet();          // les paragraphes dont seule la première ligne ressort : la forme de toute bibliographie, pas un retrait voulu
  /** Des paragraphes de la bibliographie : marqués une fois sa fin trouvée, sinon tout le reste du document en serait. */
  const markBib = bib => {
    for (const b of bib.paras.splice(0)) {
      b.attrs = { ...b.attrs, align: b.attrs.align === 'left' ? null : b.attrs.align, bib: true };       // à gauche : elle l'est toujours
      if (hung.has(b)) delete b.attrs.ind;
    }
  };
  const paragraph = p => {
    const pPr = kid(p, 'pPr');
    const st = styles.get(wval(kid(pPr, 'pStyle')) || '') || {};
    if (st.toc) return;
    const state = { fields: bodyFields, pageBreak: false };
    const all = [];
    inline(p, [], all, state, false);
    endPara(bodyFields);
    const from = content.length;
    if (on(kid(pPr, 'pageBreakBefore')) && content.length) { closeList(); content.push({ type: 'page_break' }); }
    const jc = jcOf(wval(kid(pPr, 'jc')) || st.jc);
    const align = jc && jc !== usual.jc ? jc : null;
    // Une image est un bloc à elle seule : ce qui la précède dans le paragraphe reste au-dessus, le reste passe dessous
    const figs = all.filter(x => x.type === 'figure');
    if (!figs.length) { textPara(pPr, st, all, align); }
    else {
      let part = [];
      const inked = part2 => part2.some(x => (x.text && x.text.trim()) || x.type === 'footnote');
      for (const x of all) {
        if (x.type !== 'figure') { part.push(x); continue; }
        if (inked(part)) textPara(pPr, st, part, align);
        part = [];
        closeList();
        content.push({ ...x, attrs: { ...x.attrs, align: jc === 'right' ? 'right' : (jc === 'left' || jc === 'justify') && x.attrs.w < 90 ? 'left' : null } });
      }
      if (inked(part)) textPara(pPr, st, part, align);
    }
    // Un paragraphe où l'on a aussi écrit hors du champ reste un paragraphe ordinaire
    if (state.bib && !state.loose) state.bib.paras.push(...content.slice(from).filter(b => b.type === 'paragraph'));
    for (const bib of [state.bib, state.ended]) if (bib && bib.ended) markBib(bib);
    if (state.pageBreak) { closeList(); content.push({ type: 'page_break' }); }
  };

  const textPara = (pPr, st, runsOut, align) => {
    const text = runsOut.map(x => x.text || '').join('');
    // La légende qui suit une image va avec elle
    const above = content[content.length - 1];
    if (st.caption && above && above.type === 'figure' && !above.content && text.trim()) {
      above.content = runsOut.filter(x => x.type === 'text');
      content.push(...noteLine(runsOut));                 // une légende n'a pas de notes : elles passent dessous
      return;
    }
    const numPr = kid(pPr, 'numPr');
    const numId = numPr ? wval(kid(numPr, 'numId')) : null;
    const head = st.title ? 0 : st.head;                 // 0 : le titre de l'ouvrage (voir bookTitle)
    if (head !== undefined && text.trim()) {
      closeList();
      content.push(withContent({ type: 'heading', attrs: { level: head, id: null, align: null } }, forHead(runsOut).map(x => {
        if (x.type !== 'text') return x;
        const marks = (x.marks || []).filter(m => !/^(strong|size|font|color|smallcaps)$/.test(m.type));     // un titre a déjà son style
        return txt(x.text, marks);
      })));
    } else if (numId && numId !== '0' && text.trim()) {
      const level = Math.min(MAX_DEPTH - 1, Number(wval(kid(numPr, 'ilvl')) || 0));
      const kind = (nums.get(numId) || [])[level] === 'ul' ? 'bullet_list' : 'ordered_list';
      while (listStack.length && listStack[listStack.length - 1].level > level) listStack.pop();
      let top = listStack[listStack.length - 1];
      if (top && top.level === level && (top.node.type !== kind || top.numId !== numId)) { listStack.pop(); top = listStack[listStack.length - 1]; }
      if (!top || top.level < level) {
        const node = kind === 'ordered_list' ? { type: kind, attrs: { order: 1 }, content: [] } : { type: kind, content: [] };
        if (top) { const items = top.node.content; items[items.length - 1].content.push(node); } else content.push(node);
        listStack.push({ node, level, numId });
      }
      listStack[listStack.length - 1].node.content.push({ type: 'list_item', content: [para(runsOut, align)] });
    } else if (/^\s*(\*\s*){3,}$|^\s*[#⁂]\s*$/.test(text)) { closeList(); content.push({ type: 'scene_break' }); }
    else if (text.trim() || runsOut.some(x => x.type === 'footnote')) {
      closeList();
      if (st.quote) pushBlock({ type: 'blockquote', content: [para(runsOut)] });
      else {
        const b = para(runsOut, align);
        const left = num(kid(pPr, 'ind'), 'left') || num(kid(pPr, 'ind'), 'start');
        const ind = Math.round(left / tw(INDENT));
        if (ind > 0) b.attrs.ind = Math.min(MAX_IND, ind);
        if (left === num(kid(pPr, 'ind'), 'hanging')) hung.add(b);
        content.push(b);
      }
    }
  };

  const attr = (el, name) => (el ? el.getAttributeNS(WNS, name) || el.getAttribute(`w:${name}`) : null);
  /** Ce que contient une cellule, lu comme le corps du texte. */
  const inside = el => {
    const kept = [content, listStack];
    content = [];
    listStack = [];
    walk(el);
    const got = content;
    [content, listStack] = kept;
    return got;
  };
  const table = tbl => {
    const grid = kidsOf(kid(tbl, 'tblGrid'), 'gridCol').map(c => Number(attr(c, 'w')) || 0);
    const trs = [];
    const rowsOf = el => { for (const c of kidsOf(el)) { if (c.localName === 'tr') trs.push(c); else if (c.localName === 'sdt') rowsOf(kid(c, 'sdtContent')); else if (c.localName === 'customXml' || c.localName === 'ins') rowsOf(c); } };
    rowsOf(tbl);
    const open = [];             // par colonne : la cellule fusionnée vers le bas qui y court
    const rows = trs.map((tr, i) => {
      const trPr = kid(tr, 'trPr');
      const cells = [];
      const blank = n => { if (n > 0) cells.push({ type: 'table_cell', attrs: { colspan: n, rowspan: 1, colwidth: null }, content: [] }); };
      let col = Number(wval(kid(trPr, 'gridBefore'))) || 0;
      blank(col);
      const tcs = [];
      const cellsOf = el => { for (const c of kidsOf(el)) { if (c.localName === 'tc') tcs.push(c); else if (c.localName === 'sdt') cellsOf(kid(c, 'sdtContent')); else if (c.localName === 'customXml' || c.localName === 'ins') cellsOf(c); } };
      cellsOf(tr);
      for (const tc of tcs) {
        const pr = kid(tc, 'tcPr');
        const span = Math.max(1, Math.min(MAX_COLS, Number(wval(kid(pr, 'gridSpan'))) || 1));
        const vm = kid(pr, 'vMerge');
        const down = vm && wval(vm) !== 'restart';
        if (down && open[col]) open[col].attrs.rowspan++;
        else {
          // La largeur utile est celle de la grille du tableau (en vingtièmes de point) ; elle ne sert qu'en proportion
          const w = grid.slice(col, col + span).map(x => Math.round(x / 15));
          const node = { type: 'table_cell', attrs: { colspan: span, rowspan: 1, colwidth: w.length === span && w.every(x => x > 0) ? w : null }, content: inside(tc) };
          cells.push(node);
          for (let k = 0; k < span; k++) open[col + k] = null;
          open[col] = vm ? node : null;
        }
        col += span;
      }
      // Ligne de titre : marquée comme telle dans Word, ou première rangée tout en gras
      const inks = cells.flatMap(c => paras({ content: c.content })).flatMap(q => (q.node.content || []).filter(x => x.type === 'text' && x.text.trim()));
      const bold = i === 0 && trs.length > 1 && inks.length > 0 && inks.every(x => (x.marks || []).some(m => m.type === 'strong'));
      if (i === 0 && trs.length > 1 && (bold || on(kid(trPr, 'tblHeader')))) {
        for (const c of cells) c.type = 'table_header';
        for (const x of inks) if (x.marks) x.marks = x.marks.filter(m => m.type !== 'strong');      // une ligne de titre est déjà en gras
      }
      return { type: 'table_row', content: cells };
    });
    // Colonnes de largeurs égales, ou presque : autant ne rien fixer
    const even = grid.length > 0 && Math.max(...grid) - Math.min(...grid) <= Math.max(...grid) * 0.04;
    if (even) for (const r of rows) for (const c of r.content) c.attrs.colwidth = null;
    return rows.some(r => r.content.length) ? { type: 'table', content: rows } : null;
  };

  const walk = el => {
    for (const c of kidsOf(el)) {
      if (c.localName === 'p') paragraph(c);
      else if (c.localName === 'tbl') {
        closeList();
        const t = table(c);
        if (t) content.push(t);
      } else if (c.localName === 'sdt') {
        const from = content.length;
        walk(kid(c, 'sdtContent'));
        if (MENDELEY_BIBL.test(tagOf(c))) markBib({ paras: content.slice(from).filter(b => b.type === 'paragraph') });
      } else if (c.localName === 'customXml' || c.localName === 'ins' || c.localName === 'moveTo') walk(c);
    }
  };
  walk(body);
  // Un saut de page en toute fin ne sert à rien
  while (content.length && content[content.length - 1].type === 'page_break') content.pop();
  return { content: bookTitle(content), lost, images: [...used], zotero };
}

/** Le style et la langue des citations, lus dans docProps/custom.xml (réglages de Zotero, ou de Mendeley Desktop), ou null. */
function zoteroPrefs(doc) {
  if (!doc) return null;
  const parts = [];
  let mendeley = '';
  for (const p of doc.getElementsByTagName('*')) {
    const name = p.localName === 'property' ? p.getAttribute('name') || '' : '';
    const m = /^ZOTERO_PREF_(\d+)$/.exec(name);
    if (m) parts[Number(m[1]) - 1] = p.textContent;
    else if (name === 'Mendeley Citation Style_1' && /^https?:\/\/www\.zotero\.org\/styles\/\S+$/.test(p.textContent)) mendeley = p.textContent;
  }
  const data = parts.join('');
  if (!data && mendeley) return { style: mendeley, locale: '', noteType: 0 };
  if (data.startsWith('{')) {          // Zotero sait aussi les écrire en JSON (data-version 4)
    try {
      const j = JSON.parse(data);
      return j.style ? { style: j.style.styleID || '', locale: j.style.locale || '', noteType: Number(j.prefs && j.prefs.noteType) || 0 } : null;
    } catch { return null; }
  }
  if (!data.startsWith('<')) return null;
  const x = new globalThis.DOMParser().parseFromString(data, 'application/xml');
  const style = x.getElementsByTagName('style')[0];
  const note = [...x.getElementsByTagName('pref')].find(p => p.getAttribute('name') === 'noteType');
  return style ? { style: style.getAttribute('id') || '', locale: style.getAttribute('locale') || '', noteType: Number(note && note.getAttribute('value')) || 0 } : null;
}

/**
 * Le style « Titre » de Word sert au titre de l'ouvrage : une fois, parfois sur deux lignes. Il passe alors au-dessus des
 * chapitres (niveau 0). Employé à plusieurs endroits, c'est celui des chapitres : ses titres sont de premier niveau.
 */
export function bookTitle(content) {
  const at = content.map((b, i) => (b.type === 'heading' && b.attrs.level === 0 ? i : -1)).filter(i => i >= 0);
  if (!at.length) return content;
  if (at[at.length - 1] - at[0] !== at.length - 1) return content.map((b, i) => (at.includes(i) ? { ...b, attrs: { ...b.attrs, level: 1 } } : b));
  const lines = at.map(i => content[i].content || []);
  const whole = { ...content[at[0]], content: lines.flatMap((l, i) => (i ? [{ type: 'text', text: ' ' }, ...l] : l)) };
  return [...content.slice(0, at[0]), whole, ...content.slice(at[at.length - 1] + 1)];
}

/** Une couleur de texte lue dans un fichier ou une page → six chiffres hexadécimaux, ou '' quand c'est du noir ou presque. */
export function inkOf6(v) {
  const c = String(v || '').replace(/^#/, '').toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(c)) return '';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(c.slice(i, i + 2), 16));
  if (Math.max(r, g, b) < 72 || Math.min(r, g, b) > 236) return '';        // noir, gris très foncé ; blanc : illisible sur la feuille
  return c;
}

/** Le surligneur le plus proche d'une couleur de fond « RRGGBB » (l'une des HILITES), ou null : ni le blanc ni un gris n'en sont un. */
export function hiliteNear(v) {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(v || '').trim());
  if (!m) return null;
  const [r, g, b] = m.slice(1).map(x => parseInt(x, 16));
  const top = Math.max(r, g, b);
  const span = top - Math.min(r, g, b);
  if (span < 26 || top < 110) return null;
  const hue = (top === r ? ((g - b) / span + 6) % 6 : top === g ? (b - r) / span + 2 : (r - g) / span + 4) * 60;
  return HILITES[hue >= 18 && hue < 72 ? 0 : hue >= 72 && hue < 168 ? 1 : hue >= 168 && hue < 262 ? 2 : 3];
}

/* ------------------------------------------------------------
   IMPORT — des blocs importés aux chapitres
------------------------------------------------------------ */
const headText = b => (b.content || []).map(x => x.text || '').join('').trim();
const levelsOf = content => [...new Set(content.filter(b => b.type === 'heading').map(b => b.attrs.level))].sort((a, b) => a - b);

function relevel(content, top) {
  // top : le niveau d'origine qui devient le premier niveau du chapitre
  return content.map(b => (b.type === 'heading' ? { ...b, attrs: { ...b.attrs, level: Math.max(1, Math.min(3, b.attrs.level - top + 1)) } } : b));
}

/**
 * Tout le texte importé dans un seul chapitre : { title, doc }. S'il s'ouvre par un titre seul de son niveau,
 * c'est le titre du chapitre (rendu à part) ; les autres titres descendent d'un cran. Le titre d'un chapitre n'a pas de
 * notes : celles qu'il portait dans le fichier ouvrent son texte.
 */
export function asChapter(content) {
  const levels = levelsOf(content);
  if (!levels.length) return { title: '', doc: cleanDoc({ content }) };
  const top = levels[0];
  const tops = content.filter(b => b.type === 'heading' && b.attrs.level === top);
  const firstIdx = content.findIndex(b => b.type !== 'page_break');
  const first = content[firstIdx];
  if (tops.length === 1 && first === tops[0] && levels.length >= 1 && content.length > 1) {
    const rest = [...noteLine(first.content), ...content.filter((_, i) => i !== firstIdx)];
    return { title: headText(first).slice(0, 300), doc: cleanDoc({ content: relevel(rest, levels[1] || top + 1) }) };
  }
  return { title: '', doc: cleanDoc({ content: relevel(content, top) }) };
}

/**
 * Le texte importé coupé en chapitres, à chaque titre du plus haut niveau : [{ title, doc }].
 * Ce qui précède le premier titre forme un chapitre sans titre (title = ''). Un seul élément quand le texte
 * n'a pas au moins deux titres de ce niveau.
 */
export function asChapters(content) {
  const levels = levelsOf(content);
  const top = levels[0];
  let cutAt = top;
  // Un titre unique au sommet (le titre de l'ouvrage) : les chapitres sont au niveau d'en dessous
  if (levels.length > 1 && content.filter(b => b.type === 'heading' && b.attrs.level === top).length === 1) cutAt = levels[1];
  const count = content.filter(b => b.type === 'heading' && b.attrs.level === cutAt).length;
  if (!levels.length || count < 2) return [asChapter(content)];
  const out = [];
  let cur = { title: '', blocks: [] };
  let above = [];                // ce que portait un titre qui n'entre pas dans le texte : ses notes ouvrent ce qui suit
  for (const b of content) {
    const cut = b.type === 'heading' && b.attrs.level <= cutAt;
    if (cut) above.push(...(b.content || []));
    if (cut && b.attrs.level < cutAt) continue;                 // le titre de l'ouvrage
    if (cut) {
      if (cur.title || cur.blocks.some(x => x.type !== 'page_break')) out.push(cur);
      cur = { title: headText(b).slice(0, 300), blocks: [] };
    }
    cur.blocks.push(...noteLine(above.splice(0)));
    if (!cut) cur.blocks.push(b);
  }
  out.push(cur);
  return out.map(c => {
    const blocks = c.blocks.filter((b, i, a) => !(b.type === 'page_break' && (i === 0 || i === a.length - 1)));
    // « À écrire » : c'est nous qui l'avions mis à l'export. Le style qui le dit s'est perdu en route, les mots suffisent
    const todo = blocks.length === 1 && headText(blocks[0]).trim() === TODO;
    return { title: c.title, doc: todo ? emptyDoc() : cleanDoc({ content: relevel(blocks, cutAt + 1) }) };
  });
}

/** Nom de fichier sûr à partir d'un titre. */
export function fileName(title, ext) {
  const base = String(title || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 _-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'texte';
  return `${base}.${ext}`;
}
