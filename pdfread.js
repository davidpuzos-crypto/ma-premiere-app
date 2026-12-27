/* ============================================================
   PDF — lecture du fichier
   Le fichier est lu sur l'appareil par PDF.js (Mozilla, licence
   Apache 2.0), embarqué dans vendor/pdfjs et chargé seulement
   quand on ouvre un PDF. On en tire un modèle simple (pages,
   lignes de texte, signets, titres balisés) que pdfdoc.js analyse.

   Un gros PDF (des centaines de pages, des dizaines de Mo d'images)
   est lu par morceaux : seules les parties utiles au texte sont
   chargées, pas les images. Une exception : une page qui n'a qu'un
   titre, pour savoir si elle porte une image ou si elle est vide.
============================================================ */
import { linesFromItems, analyzePdfModel } from './pdfdoc.js';
import { countWords, BARE_WORDS } from './outline.js';

const LIB_URL = './vendor/pdfjs/pdf.min.js';
const WORKER_URL = './vendor/pdfjs/pdf.worker.min.js';
const RANGE_FROM = 24 * 1024 * 1024;   // au-delà, lecture par morceaux
// Taille des morceaux. Sur le disque, de gros morceaux : chaque demande coûte un aller-retour, et un PDF dont le
// texte est entrelacé d'images en réclame des centaines (mesuré : 28 s avec 256 Ko, 3 s avec 4 Mo, pour 83 Mo).
// Par le réseau, plus petits : on évite de télécharger des images pour rien.
const FILE_CHUNK = 4 * 1024 * 1024;
const NET_CHUNK = 1024 * 1024;

/** « D:20270126140300+01'00' » : le moment où le PDF a été fait, en millisecondes ; null si ce n'est pas une date. */
export function pdfDate(s) {
  const m = /^(?:D:)?(\d{4})(\d{2})(\d{2})(\d{2})?(\d{2})?(\d{2})?\s*(?:(Z)|([+-])(\d{2})'?(\d{2})?)?/.exec(String(s || '').trim());
  if (!m) return null;
  const [y, mo, d, h, mi, se] = m.slice(1, 7).map(x => Number(x || 0));
  const off = m[8] ? (m[8] === '-' ? -1 : 1) * (Number(m[9]) * 60 + Number(m[10] || 0)) : 0;
  const at = m[7] || m[8] ? Date.UTC(y, mo - 1, d, h, mi, se) - off * 60000 : new Date(y, mo - 1, d, h, mi, se).getTime();
  return at > 946684800000 ? at : null;
}

export class PdfError extends Error {
  constructor(code) { super(code); this.code = code; }
}

let _lib = null;
/** Charge PDF.js (une fois). lib : pour les essais hors navigateur, la bibliothèque déjà chargée. */
export async function pdfLib(lib) {
  if (lib) { _lib = lib; return lib; }
  if (_lib) return _lib;
  try {
    const m = await import(LIB_URL);
    m.GlobalWorkerOptions.workerSrc = new URL(WORKER_URL, import.meta.url).href;
    _lib = m;
  } catch (e) {
    console.warn('PDF.js :', e);
    throw new PdfError('pdf-lib');
  }
  return _lib;
}

function fail(e) {
  if (e instanceof PdfError) return e;
  const name = (e && e.name) || '';
  if (name === 'PasswordException') return new PdfError('pdf-password');
  if (name === 'InvalidPDFException' || name === 'MissingPDFException' || name === 'FormatError') return new PdfError('pdf-broken');
  if (name === 'UnexpectedResponseException' || name === 'AbortException') return new PdfError('pdf-fetch');
  console.warn('PDF :', e);
  return new PdfError('pdf-broken');
}

/** Signets : la liste à plat, avec la page et la hauteur de chaque destination. */
async function readOutline(doc, tree, sizes) {
  const flat = [];
  const walk = (items, level) => {
    for (const it of items || []) {
      if (flat.length >= 5000) return;
      flat.push({ title: String(it.title || ''), level, dest: it.dest });
      if (level < 9) walk(it.items, level + 1);
    }
  };
  walk(tree, 1);
  const out = [];
  for (const it of flat) {
    let dest = it.dest;
    try {
      if (typeof dest === 'string') dest = await doc.getDestination(dest);
      if (!Array.isArray(dest) || !dest.length) continue;
      const ref = dest[0];
      const page = Number.isInteger(ref) ? ref : await doc.getPageIndex(ref);
      if (!(page >= 0 && page < sizes.length)) continue;
      const kind = dest[1] && dest[1].name;
      const top = kind === 'XYZ' ? dest[3] : (kind === 'FitH' || kind === 'FitBH') ? dest[2] : kind === 'FitR' ? dest[5] : null;
      const s = sizes[page];
      const y = Number.isFinite(top) && !s.rot ? Math.max(0, Math.min(s.h, s.y1 - top)) : null;
      out.push({ title: it.title, level: it.level, page, y });
    } catch { /* destination introuvable : signet ignoré */ }
  }
  return out;
}

/** Titres balisés d'une page (PDF accessible) : { identifiant de contenu → { niveau, rang du titre } }.
 *  Un titre sur deux lignes tient en plusieurs morceaux de contenu : ils portent le même rang. */
function taggedHeadings(tree) {
  const ids = new Map();
  let serial = 0;
  const walk = (node, head) => {
    if (!node) return;
    if (node.type === 'content' && node.id) { if (head) ids.set(node.id, head); return; }
    const m = /^H([1-6])?$/.exec(node.role || '');
    const h = m ? { level: m[1] ? +m[1] : 1, n: ++serial } : head;
    for (const c of node.children || []) walk(c, h);
  };
  walk(tree, null);
  return ids;
}

const PICTURE = 142;       // cinq centimètres : en deçà, une image est un logo ou un ornement
const PATHS = 40;          // une carte ou un schéma dessiné : beaucoup de tracés. Un cadre ou un filet : quelques-uns
const LOOK_MAX = 60;       // pages regardées, au plus

/** Cette page porte-t-elle une vraie image, ou un dessin ? Une page qui n'a qu'un titre n'en porte pas. */
async function pictured(lib, doc, i) {
  const { OPS } = lib;
  const page = await doc.getPage(i + 1);
  const { fnArray, argsArray } = await page.getOperatorList();
  const times = (m, t) => [m[0] * t[0] + m[2] * t[1], m[1] * t[0] + m[3] * t[1], m[0] * t[2] + m[2] * t[3], m[1] * t[2] + m[3] * t[3], 0, 0];
  const kept = [];
  let m = [1, 0, 0, 1, 0, 0];
  let paths = 0;
  let found = false;
  for (let k = 0; k < fnArray.length && !found; k++) {
    const f = fnArray[k];
    const a = argsArray[k];
    if (f === OPS.save || f === OPS.paintFormXObjectBegin) {
      kept.push(m);
      if (f === OPS.paintFormXObjectBegin && a && a[0]) m = times(m, a[0]);
    } else if (f === OPS.restore || f === OPS.paintFormXObjectEnd) m = kept.pop() || m;
    else if (f === OPS.transform) m = times(m, a);
    else if (f === OPS.constructPath) paths++;
    else if (f === OPS.paintImageXObject || f === OPS.paintImageMaskXObject || f === OPS.paintInlineImageXObject) {
      found = Math.min(Math.hypot(m[0], m[1]), Math.hypot(m[2], m[3])) >= PICTURE;    // une image se dessine dans un carré d'un point de côté
    }
  }
  page.cleanup();
  return found || paths >= PATHS;
}

/** Les parties qui n'ont qu'un titre, sur une page à elles : celles qui portent une image ne sont pas vides (fig). */
async function lookForPictures(lib, doc, segments, total) {
  const lone = segments.map((s, i) => ({ s, end: i + 1 < segments.length ? segments[i + 1].at : total }))
    .filter(({ s }) => s.pages >= 0.3 && s.pages <= 1.1 && s.words - countWords(s.title) <= BARE_WORDS).slice(0, LOOK_MAX);
  for (const { s, end } of lone) {
    for (let p = Math.floor(s.at); p < Math.min(total, Math.ceil(end)) && !s.fig; p++) {
      if (p + 1 - s.at < 0.1 || end - p < 0.1) continue;                 // à peine une marge de cette page : elle est à la partie d'à côté
      try { s.fig = await pictured(lib, doc, p); } catch { /* page illisible : on s'en tient au texte */ }
    }
  }
}

/**
 * Lit un PDF et renvoie son analyse (voir pdfdoc.js).
 * source : File/Blob, Uint8Array, ArrayBuffer ou { url }
 * opts   : { planTitles, onProgress(pagesLues, total), lib, noOutline, noTags }
 */
export async function readPdfDocument(source, opts = {}) {
  const lib = await pdfLib(opts.lib);
  const params = { isEvalSupported: false, disableFontFace: true, useSystemFonts: false, verbosity: 0, stopAtErrors: false };
  if (source && typeof source.url === 'string') {
    Object.assign(params, { url: source.url, withCredentials: false, rangeChunkSize: NET_CHUNK, disableAutoFetch: true, disableStream: true });
  } else if (source && typeof source.slice === 'function' && typeof source.arrayBuffer === 'function' && source.size > RANGE_FROM) {
    const file = source;
    const transport = new lib.PDFDataRangeTransport(file.size, null);
    transport.requestDataRange = (begin, end) => {
      file.slice(begin, end).arrayBuffer().then(buf => transport.onDataRange(begin, new Uint8Array(buf)), e => console.warn('PDF, lecture partielle :', e));
    };
    Object.assign(params, { range: transport, length: file.size, rangeChunkSize: FILE_CHUNK, disableAutoFetch: true, disableStream: true });
  } else {
    const buf = source instanceof Uint8Array ? source : source instanceof ArrayBuffer ? new Uint8Array(source) : new Uint8Array(await source.arrayBuffer());
    params.data = buf;
  }

  let doc;
  const task = lib.getDocument(params);
  task.onPassword = () => { throw new PdfError('pdf-password'); };
  try { doc = await task.promise; } catch (e) { throw fail(e); }

  try {
    const n = doc.numPages;
    const meta = await doc.getMetadata().catch(() => null);
    const mark = await doc.getMarkInfo().catch(() => null);
    const info = (meta && meta.info) || {};
    const savedAt = pdfDate(info.ModDate) || pdfDate(info.CreationDate);
    const pages = new Array(n);
    const sizes = new Array(n);
    let tags = [];
    let done = 0;
    // Pas de signets, mais un PDF balisé (export de Word) : les titres sont dans les balises de structure
    // (opts.noOutline, opts.noTags : pour les essais, faire comme si le PDF n'en avait pas)
    const tree = opts.noOutline ? null : await doc.getOutline().catch(() => null);
    const withTags = !(tree && tree.length) && !!(mark && mark.Marked) && !opts.noTags;

    // Première passe : taille des pages et texte
    const readPage = async i => {
      const page = await doc.getPage(i + 1);
      const v = page.view || [0, 0, 595.3, 841.9];
      const rot = ((page.rotate || 0) % 360 + 360) % 360;
      const w = v[2] - v[0];
      const h = v[3] - v[1];
      sizes[i] = { w, h, x0: v[0], y1: v[3], rot };
      const tc = await page.getTextContent({ includeMarkedContent: withTags });
      const items = [];
      const marked = withTags ? [] : null;
      let open = [];
      for (const it of tc.items) {
        if (it.type) {
          if (!marked) continue;
          if (it.type === 'beginMarkedContentProps' || it.type === 'beginMarkedContent') open.push(it.id || '');
          else if (it.type === 'endMarkedContent') open.pop();
          continue;
        }
        const t = it.transform || [1, 0, 0, 1, 0, 0];
        const size = it.height || Math.hypot(t[2], t[3]) || 0;
        const item = { str: it.str, x: t[4] - v[0], y: v[3] - t[5], size, w: it.width || 0, eol: !!it.hasEOL };
        items.push(item);
        if (marked && open.length && it.str) marked.push([open[open.length - 1], item]);
      }
      pages[i] = { w, h, lines: linesFromItems(items) };
      if (marked && marked.length) {
        const st = await page.getStructTree().catch(() => null);
        const ids = taggedHeadings(st);
        if (ids.size) {
          const byHead = new Map();
          for (const [id, item] of marked) {
            const hd = ids.get(id);
            if (!hd) continue;
            if (!byHead.has(hd.n)) { if (!item.str.trim()) continue; byHead.set(hd.n, { level: hd.level, text: '', y: item.y - item.size, lastY: item.y }); }
            const acc = byHead.get(hd.n);
            if (acc.text && Math.abs(item.y - acc.lastY) > item.size * 0.5 && !/\s$/.test(acc.text)) acc.text += ' ';
            acc.text += item.str;
            acc.lastY = item.y;
          }
          for (const hd of byHead.values()) pages[i].tags = (pages[i].tags || []).concat([{ title: hd.text.replace(/\s+/g, ' ').trim(), level: hd.level, page: i, y: Math.max(0, hd.y) }]);
        }
      }
      page.cleanup();
      done++;
      if (opts.onProgress && (done % 10 === 0 || done === n)) opts.onProgress(done, n);
    };
    const runAll = async () => {
      let next = 0;
      const worker = async () => { while (next < n) { const i = next++; await readPage(i); } };
      await Promise.all(Array.from({ length: Math.min(6, n) }, worker));
    };
    await runAll();

    const outline = await readOutline(doc, tree, sizes);
    if (withTags) {
      for (const pg of pages) { if (pg.tags) { tags = tags.concat(pg.tags); delete pg.tags; } }
      tags = tags.filter(t => t.title);
    }
    const res = analyzePdfModel({ pages, outline, tags, info }, { planTitles: opts.planTitles });
    if (!res.scanned) await lookForPictures(lib, doc, res.segments, n);
    res.producer = String(info.Producer || info.Creator || '').slice(0, 80);
    res.docTitle = String(info.Title || '').slice(0, 200);
    res.savedAt = savedAt;
    return res;
  } catch (e) {
    throw fail(e);
  } finally {
    try { await doc.destroy(); } catch { /* déjà fermé */ }
  }
}
