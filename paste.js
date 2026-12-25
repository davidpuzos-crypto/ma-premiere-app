/* ============================================================
   COLLER — ce qui vient de Word, de LibreOffice, de Google Docs, d'un tableur ou d'une page web
   Le presse-papiers apporte du HTML propre à chaque logiciel. Avant que l'éditeur le lise, ce module le remet d'aplomb :
   les listes et les notes de bas de page de Word redeviennent des listes et des notes, les commentaires de relecture
   restent dehors, les tableaux arrivent entiers, les images ont leur ligne à elles. Tout se passe sur l'appareil.
============================================================ */
import { Fragment, Slice, isInTable } from './vendor/prosemirror/pm.js';
import { cellBlocks, MAX_COLS, MAX_CELLS } from './paper.js';
import { whole } from './tables.js';
import { citesToNodes, DOCS_LINK } from './cites.js';

const styleOf = el => el.getAttribute('style') || '';
const blank = s => !s.replace(/[\s\u00A0]+/g, '');

/** Remplace un élément par un autre, avec son contenu et ce qui compte dans ses attributs. */
function swap(el, tag) {
  const next = el.ownerDocument.createElement(tag);
  for (const a of el.attributes) if (/^(style|colspan|rowspan|width|data-w)$/.test(a.name)) next.setAttribute(a.name, a.value);
  next.append(...el.childNodes);
  el.replaceWith(next);
  return next;
}

/* ------------------------------------------------------------
   WORD ET LIBREOFFICE
------------------------------------------------------------ */
/** L'appel de note est un lien vers la fin du fragment, où attend le texte de la note : on les réunit. */
function footnotes(doc) {
  const done = new Set();
  for (const a of doc.querySelectorAll('a[href^="#_ftn"], a[href^="#_edn"], a.sdfootnoteanc, a.sdendnoteanc')) {
    const key = a.getAttribute('href').slice(1);
    if (/^_(ftn|edn)ref/.test(key)) continue;                   // le lien de retour, dans la note
    const back = doc.getElementsByName(key)[0] || doc.getElementById(key);
    const note = back && back.closest('div[id], li, p');
    if (!note || note.contains(a)) continue;
    const call = doc.createElement('span');
    call.className = 'wr-fn';
    if (!done.has(note)) {
      back.remove();
      for (const p of note.matches('p') ? [note] : note.querySelectorAll('p')) { if (call.childNodes.length) call.append(' '); call.append(...p.childNodes); }
      if (!call.childNodes.length) call.append(...note.childNodes);
      // Le texte de la note, d'une traite : ni retour à la ligne, ni blanc au bord
      const walk = doc.createTreeWalker(call, NodeFilter.SHOW_TEXT);
      const texts = [];
      while (walk.nextNode()) { walk.currentNode.data = walk.currentNode.data.replace(/[\s\u00A0]*[\r\n\t]+[\s\u00A0]*/g, ' '); texts.push(walk.currentNode); }
      for (const t of texts) { t.data = t.data.replace(/^[\s\u00A0]+/, ''); if (t.data) break; }
      for (const t of texts.reverse()) { t.data = t.data.replace(/[\s\u00A0]+$/, ''); if (t.data) break; }
      done.add(note);
    }
    const sup = a.closest('sup');
    (sup && sup.textContent.trim() === a.textContent.trim() ? sup : a).replaceWith(call);
  }
  for (const n of done) n.remove();
  for (const el of doc.querySelectorAll('[style*="mso-element:footnote-list"], [style*="mso-element:endnote-list"]')) if (blank(el.textContent)) el.remove();
}

/** Dans le presse-papiers de Word, une liste est une suite de paragraphes avec leur puce ou leur numéro tapés devant. */
function wordLists(doc) {
  for (const el of doc.querySelectorAll('h1 [style*="mso-list:"], h2 [style*="mso-list:"], h3 [style*="mso-list:"], h4 [style*="mso-list:"]')) el.remove();
  let root = null;             // la liste en cours, et ses listes imbriquées (la dernière est la plus profonde)
  let open = [];
  for (const p of doc.querySelectorAll('p[style*="mso-list:"]')) {
    const level = Number((/mso-list:[^;]*\blevel(\d+)/i.exec(styleOf(p)) || [])[1]) || 0;
    const mark = [...p.querySelectorAll('span[style*="mso-list:"]')].find(x => /ignore/i.test(styleOf(x)));
    if (!level || !mark) continue;
    const sign = mark.textContent.replace(/[\s\u00A0]+/g, '');
    const num = /^\(?(\d{1,4}|[a-z]{1,2}|[ivxlc]{1,6})[.)]$/i.exec(sign);
    const tag = num ? 'ol' : 'ul';
    mark.remove();
    if (p.previousElementSibling !== root) { root = null; open = []; }
    open.length = Math.min(open.length, level);
    if (open.length === level && open[level - 1].localName !== tag) open.length = level - 1;       // des puces aux numéros : une autre liste
    if (!open.length) root = null;
    while (open.length < level) {
      const list = doc.createElement(open.length === level - 1 ? tag : 'ul');
      if (list.localName === 'ol' && Number(num[1]) > 1) list.setAttribute('start', num[1]);
      if (!open.length) { p.before(list); root = list; }
      else { const up = open[open.length - 1]; (up.lastElementChild || up.appendChild(doc.createElement('li'))).append(list); }
      open.push(list);
    }
    const li = doc.createElement('li');
    li.append(p);
    open[level - 1].append(li);
  }
}

function fromOffice(doc) {
  // Les commentaires de relecture ne font pas partie du texte
  for (const el of doc.querySelectorAll('[style*="mso-element:comment-list"], [style*="mso-special-character:comment"], .MsoCommentReference')) el.remove();
  footnotes(doc);
  wordLists(doc);
  // LibreOffice numérote le premier élément, pas la liste ; son pied de page suit parfois le texte
  for (const li of doc.querySelectorAll('ol:not([start]) > li[value]:first-child')) li.parentElement.setAttribute('start', li.getAttribute('value'));
  for (const el of doc.querySelectorAll('div[title="footer"], div[title="header"]')) el.remove();
  // Une ligne vide y est écrite avec une espace insécable
  for (const p of doc.querySelectorAll('p')) if (blank(p.textContent) && !p.querySelector('br, img, .wr-fn')) p.replaceChildren();
}

/* ------------------------------------------------------------
   TABLEAUX
------------------------------------------------------------ */
const sizeOf = el => /^([\d.]+)\s*(px|pt|cm|mm|in|%)?$/.exec((el.getAttribute('width') || el.style.width || '').trim());

/** La largeur de chaque colonne d'après le HTML (ramenée à une somme de 1000), ou null : colonnes égales, ou inconnues. */
function widthsOf(table) {
  const first = table.rows[0];
  if (!first) return null;
  const count = [...first.cells].reduce((n, c) => n + c.colSpan, 0);
  const cols = [...table.querySelectorAll('col')].filter(c => c.closest('table') === table).flatMap(c => new Array(c.span || 1).fill([sizeOf(c), 1]));
  const list = cols.length === count && cols.every(c => c[0]) ? cols : [...first.cells].flatMap(c => new Array(c.colSpan).fill([sizeOf(c), c.colSpan]));
  if (count < 2 || list.length !== count || !list.every(([m]) => m && Number(m[1]) > 0 && (m[2] || 'px') === (list[0][0][2] || 'px'))) return null;
  const w = list.map(([m, span]) => Number(m[1]) / span);
  const all = w.reduce((a, b) => a + b, 0);
  return Math.max(...w) - Math.min(...w) <= Math.max(...w) * 0.04 ? null : w.map(x => whole(x / all * 1000, 1000));
}

/** Un paragraphe par rangée, les cellules séparées par des tabulations : ce que devient une feuille de tableur entière. */
function rowsAsText(doc, table) {
  return [...table.rows].map(r => { const p = doc.createElement('p'); p.textContent = [...r.cells].map(c => c.textContent.replace(/\s+/g, ' ').trim()).join('\t'); return p; });
}

/**
 * Dans une cellule, les titres, les citations et les tableaux imbriqués deviennent des paragraphes (ils casseraient le
 * tableau en deux). La légende passe au-dessus. L'alignement d'une cellule passe à son texte.
 */
function tables(doc) {
  const inCells = sel => doc.querySelectorAll(sel.split(',').flatMap(s => [`td ${s.trim()}`, `th ${s.trim()}`]).join(','));
  for (const t of [...inCells('table')].reverse()) {
    t.replaceWith(...[...t.querySelectorAll('td, th')].map(c => { const d = doc.createElement('div'); d.append(...c.childNodes); return d; }));
  }
  for (const el of inCells('h1, h2, h3, h4, h5, h6, pre')) swap(el, 'p');
  for (const el of inCells('blockquote')) el.replaceWith(...el.childNodes);
  for (const el of inCells('hr')) el.remove();
  for (const el of doc.querySelectorAll('caption')) { const t = el.closest('table'); if (t) t.before(swap(el, 'p')); }
  for (const el of doc.querySelectorAll('thead td')) swap(el, 'th');
  for (const c of doc.querySelectorAll('td, th')) {
    const align = (c.style.textAlign || c.getAttribute('align') || '').toLowerCase();
    if (!/^(right|center)$/.test(align) || c.querySelector('p, ul, ol, div')) continue;
    const p = doc.createElement('p');
    p.style.textAlign = align;
    p.append(...c.childNodes);
    c.append(p);
  }
  for (const t of doc.querySelectorAll('table')) {
    const cols = Math.max(0, ...[...t.rows].map(r => [...r.cells].reduce((n, c) => n + c.colSpan, 0)));
    if (cols > MAX_COLS || cols * t.rows.length > MAX_CELLS) { t.replaceWith(...rowsAsText(doc, t)); continue; }
    const w = t.querySelector('[data-w]') ? null : widthsOf(t);
    let k = 0;
    if (w) for (const c of t.rows[0].cells) { c.setAttribute('data-w', w.slice(k, k + c.colSpan).join(',')); k += c.colSpan; }
  }
}

/* ------------------------------------------------------------
   IMAGES
------------------------------------------------------------ */
const PX = { px: 1, pt: 4 / 3, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 };
/** La largeur affichée d'une image, en pixels (0 : inconnue). */
const pxOf = img => { const m = /^([\d.]+)(px|pt|in|cm|mm)?$/.exec((img.style.width || img.getAttribute('width') || '').trim()); return m ? Number(m[1]) * PX[m[2] || 'px'] : 0; };

/**
 * Une image du presse-papiers est au milieu d'une ligne ; dans l'éditeur elle a la sienne, avec sa légende. image(adresse,
 * pixels) dit sous quel identifiant elle arrivera, ou null si le navigateur ne peut pas la lire (Word ne donne que
 * l'adresse d'un fichier de l'ordinateur). Renvoie le nombre d'images laissées de côté.
 */
function pictures(doc, image) {
  const last = new Map();       // le bloc de texte où elle était → la dernière image posée après lui
  let lost = 0;
  for (const img of doc.querySelectorAll('img')) {
    if (img.closest('figure[data-img]')) continue;                  // copiée depuis l'éditeur lui-même
    const px = pxOf(img);
    const alt = (img.getAttribute('alt') || '').trim();
    if (/^\p{Extended_Pictographic}/u.test(alt) && alt.length < 12) { img.replaceWith(alt); continue; }      // un émoji dessiné par la page
    if (px && px <= 2) { img.remove(); continue; }                  // un point invisible, posé là par un site
    const got = img.closest('table') ? null : image(img.getAttribute('src') || '', px);
    if (!got) { lost++; img.remove(); continue; }
    const fig = doc.createElement('figure');
    for (const [k, v] of [['data-img', got.id], ['data-w', got.w || 100], ['data-alt', alt]]) if (v) fig.setAttribute(k, v);
    const from = img.closest('figure');
    const said = from && from.querySelectorAll('img').length === 1 ? from.querySelector('figcaption') : null;
    if (said) fig.append(said);
    let host = null;
    for (let el = img.parentElement; el && el !== doc.body; el = el.parentElement) if (/^(p|h[1-6]|ul|ol|blockquote|pre|figure|dl)$/.test(el.localName)) host = el;
    if (!host) { img.replaceWith(fig); continue; }
    const before = doc.createRange();
    before.setStart(host, 0);
    before.setEndBefore(img);
    if (blank(before.toString()) && !last.has(host)) host.before(fig);
    else { (last.get(host) || host).after(fig); last.set(host, fig); }
    img.remove();
    if (blank(host.textContent) && !host.querySelector('img, br, .wr-fn')) { if (last.get(host)) last.delete(host); host.remove(); }
  }
  return lost;
}

/**
 * Le HTML du presse-papiers, prêt à être lu par l'éditeur ; lost : le nombre d'images qui n'ont pas pu suivre ; cites :
 * 'word' ou 'gdocs' si des citations s'y trouvaient. Leurs mots restent, mais leur source ne vient pas par le
 * presse-papiers : Word la met dans un commentaire, Google Docs n'en garde qu'un lien (renewCites le défait).
 */
export function cleanPaste(html, image) {
  const office = /\bmso-|class="?Mso|sdfootnote|sdendnote/i.test(html);
  const gdocs = /docs-internal-guid/.test(html);
  const cites = /\bADDIN\s+(ZOTERO_ITEM|CSL_CITATION)\b/.test(html) ? 'word' : DOCS_LINK.test(html) ? 'gdocs' : '';
  if (!office && !gdocs && !/<(table|img)\b/i.test(html)) return { html, lost: 0, cites };
  const doc = new DOMParser().parseFromString(html, 'text/html');
  if (office) fromOffice(doc);
  if (gdocs) {
    // Une ligne vide de Google Docs est un <br> entre deux paragraphes ; le dernier ne représente rien
    for (const br of doc.querySelectorAll('[id^="docs-internal-guid"] > br, body > br')) { if (br.nextElementSibling) swap(br, 'p'); else br.remove(); }
  }
  const lost = pictures(doc, image);
  tables(doc);
  return { html: doc.body.innerHTML, lost, cites };
}

/* ------------------------------------------------------------
   DANS UNE CELLULE
------------------------------------------------------------ */
/**
 * Le curseur est dans un tableau. Un tableau collé seul remplit les cellules (prosemirror-tables) ; tout le reste entre
 * dans la cellule en paragraphes et en listes, pour ne jamais couper le tableau en deux.
 */
export function fitCell(slice, state) {
  if (!isInTable(state)) return slice;
  const kids = [];
  let fits = true;
  slice.content.forEach(n => { if (!n.isTextblock || n.content.size) kids.push(n); });
  if (kids.length === 1 && kids[0].type.spec.tableRole === 'table') return new Slice(Fragment.from(kids[0]), 0, 0);
  if (kids.length && kids.every(n => /^(row|cell|header_cell)$/.test(n.type.spec.tableRole || ''))) return slice;
  slice.content.descendants(n => { if (n.isBlock && !/^(paragraph|bullet_list|ordered_list|list_item)$/.test(n.type.name)) fits = false; return fits; });
  if (fits) return slice;
  return Slice.maxOpen(Fragment.from(cellBlocks(slice.content.toJSON()).map(j => state.schema.nodeFromJSON(citesToNodes(j)))));
}
