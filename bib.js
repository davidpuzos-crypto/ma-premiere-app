/* ============================================================
   LA MISE EN FORME DES CITATIONS — ce qu'il y a à calculer, quand, et ce que l'on en fait
   Une citation garde la fiche de sa source ; son texte, lui, dépend du style choisi, de sa place dans le livre (Ibid., [3],
   2020a) et des autres. Tout se calcule donc ensemble, dans un ouvrier (cite-worker.js) qui ne se charge, avec le moteur et
   un style, que si un texte cite.

   Rien ici ne touche à l'écran ni à l'éditeur : sources.js décide quand calculer, cites.js remet chaque texte à sa place.
============================================================ */
import { cslData, urisOf } from './paper.js';
import { normalizeTitle } from './core.js';

/* ------------------------------------------------------------
   LES CINQ STYLES
------------------------------------------------------------ */
const ENGINE = './vendor/citeproc/2.5.0/citeproc_commonjs.js';
const CSL_DIR = './vendor/csl/2026-12/';          // un fichier changé change de dossier : ceux-ci sont gardés d'une version à l'autre (sw.js)

/**
 * id : ce que retient le projet (state.writer.cite.style). file : le fichier, et le nom du style chez Zotero. notes : chaque
 * citation est une note de bas de page. numbers : la bibliographie suit l'ordre du texte. noPage : la page citée n'y paraît pas.
 * named : l'auteur y est nommé dans le texte, et peut donc y être de trop (« Dupont (2020) a montré… »).
 */
export const STYLES = [
  { id: 'apa-fr', file: 'universite-de-montreal-apa', named: true, name: 'APA', like: '(Dupont, 2020, p. 45)', who: 'psychologie, gestion, sciences sociales' },
  { id: 'iso690', file: 'iso690-author-date-fr', named: true, name: 'ISO 690', like: '(Dupont 2020, p. 45)', who: '' },
  { id: 'notes', file: 'universite-libre-de-bruxelles-histoire', notes: true, name: 'Notes en bas de page', like: 'J. Dupont, La relecture des mémoires, Lyon, Éditions du Lac, 2020, p. 45. Puis : Ibid.', who: 'histoire, lettres, droit' },
  { id: 'ieee', file: 'ieee', numbers: true, name: 'Numéros', like: '[1]', who: 'informatique, ingénierie' },
  { id: 'vancouver', file: 'nlm-citation-sequence', numbers: true, noPage: true, name: 'Numéros', like: '(1)', who: 'santé (Vancouver)' },
];
export const styleOf = id => STYLES.find(s => s.id === id) || null;
/** L'adresse d'un style, telle que Zotero l'écrit dans un document Word ; et le style que demande un document, s'il est des nôtres. */
export const styleUrl = s => `http://www.zotero.org/styles/${s.file}`;
export const styleAsked = word => (word && (!word.locale || /^fr/i.test(word.locale)) && STYLES.find(s => styleUrl(s) === word.style)) || null;

/* ------------------------------------------------------------
   UNE FICHE EN CLAIR
------------------------------------------------------------ */
const TYPES = {
  book: 'Livre', chapter: 'Chapitre', 'article-journal': 'Article', 'article-magazine': 'Magazine', 'article-newspaper': 'Presse', article: 'Prépublication',
  thesis: 'Thèse ou mémoire', report: 'Rapport', webpage: 'Page web', 'post-weblog': 'Blog', post: 'Message', 'paper-conference': 'Communication', speech: 'Présentation',
  manuscript: 'Manuscrit', interview: 'Entretien', personal_communication: 'Lettre', legislation: 'Loi', bill: 'Projet de loi', legal_case: 'Décision de justice', hearing: 'Audition',
  motion_picture: 'Film', broadcast: 'Émission', song: 'Enregistrement', graphic: 'Image', map: 'Carte', patent: 'Brevet', software: 'Logiciel', dataset: 'Données',
  entry: 'Notice', 'entry-dictionary': 'Dictionnaire', 'entry-encyclopedia': 'Encyclopédie',
};
export const bare = s => String(s === undefined || s === null || typeof s === 'object' ? '' : s).replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const authors = d => [].concat(d.author || d.editor || d.director || d.translator || []).filter(p => p && typeof p === 'object');
export const people = d => authors(d)
  .map(p => bare(p.literal) || [[p['non-dropping-particle'], p.family].map(bare).filter(Boolean).join(' '), bare(p.given)].filter(Boolean).join(', ')).filter(Boolean);
export const yearOf = d => {
  const i = d.issued || {};
  const y = Array.isArray(i['date-parts']) && i['date-parts'][0] && i['date-parts'][0][0];
  return String(y || (/\b\d{4}\b/.exec(bare(i.raw) || bare(i.literal)) || [''])[0]);
};
/** Une fiche en clair, pour une liste : { who: 'Dupont, Jeanne', year: '2020', title, what: 'Livre · Éditions du Lac' }. Chaque champ peut être vide. */
export function describe(data) {
  const d = data || {};
  const who = people(d);
  return {
    who: who.length > 2 ? `${who[0]} et al.` : who.join(' et '),
    year: yearOf(d),
    title: bare(d.title) || 'Sans titre',
    what: [TYPES[d.type] || 'Document', bare(d['container-title']) || bare(d.publisher) || bare(d['event-title'])].filter(Boolean).join(' · '),
  };
}

/** Une citation écrite sans le moteur, en attendant qu'il réponde : (Dupont, 2020, p. 45 ; Martin et Roux, 2018). */
export function rough(items) {
  const name = p => bare(p.literal) || [p['non-dropping-particle'], p.family || p.given].map(bare).filter(Boolean).join(' ');
  return `(${items.map(i => {
    const d = i.itemData || {};
    const who = authors(d).map(name).filter(Boolean);
    const page = bare(i.locator);
    return [who.length > 2 ? `${who[0]} et al.` : who.join(' et ') || bare(d.title) || 'Sans titre', yearOf(d), page && `${i.label && i.label !== 'page' ? '' : 'p. '}${page}`].filter(Boolean).join(', ');
  }).join(' ; ')})`;
}

/* ------------------------------------------------------------
   LES CITATIONS D'UN TEXTE
------------------------------------------------------------ */
const kids = n => (Array.isArray(n.content) ? n.content : (n.content && n.content.content) || []);
const nameOf = n => (typeof n.type === 'string' ? n.type : n.type.name);
const refOf = n => {
  const name = nameOf(n);
  if (name === 'citation') return n.attrs.csl;
  const m = name === 'text' && (n.marks || []).find(x => nameOf(x) === 'cite');
  return m ? m.attrs.csl : '';
};
/**
 * Les citations d'un chapitre, dans l'ordre : { cites: [{ csl, note }], notes }. inNotes : pour un style à notes, note est le rang de la
 * note où la citation se trouve, ou se trouvera (placeCites, cites.js), et notes le nombre de notes du chapitre ; sinon tout est à 0,
 * et une note ajoutée ailleurs ne change rien. Vaut pour un texte enregistré comme pour celui de l'éditeur.
 */
export function citesOf(doc, inNotes = false) {
  const cites = [];
  let notes = 0;
  const walk = (node, note) => {
    let open = '';                       // les morceaux d'une même citation se suivent
    let shared = 0;                      // des citations qui se suivent dans le texte partagent leur note
    for (const c of kids(node)) {
      const csl = refOf(c);
      const name = nameOf(c);
      if (csl) {
        if (csl !== open || name === 'citation') {
          if (inNotes && !note && nameOf(node) !== 'figure') shared = shared || ++notes;
          cites.push({ csl, note: note || shared });
        }
      } else {
        if (name !== 'text' || c.text.trim()) shared = 0;
        if (name === 'footnote' && inNotes) { notes++; walk(c, notes); } else walk(c, note);
      }
      open = csl;
    }
  };
  walk(doc, 0);
  return { cites, notes };
}

/** Tout un livre : les notes de ses chapitres se suivent, sans quoi « Ibid. » renverrait à la mauvaise. chapters : [{ id, cites, notes }] → [{ ch, csl, note }]. */
export function bookCites(chapters) {
  let before = 0;
  return chapters.flatMap(({ id, cites, notes }) => {
    const out = cites.map(c => ({ ch: id, csl: c.csl, note: c.note && c.note + before }));
    before += notes;
    return out;
  });
}

/* ------------------------------------------------------------
   CE QUE LE MOTEUR REÇOIT, CE QU'IL REND
------------------------------------------------------------ */
const DATES = /^(accessed|available-date|container|event-date|issued|original-date|submitted)$/;
/** Une fiche telle que le moteur l'accepte : un titre qui serait un nombre, une date vide, un auteur sans nom l'arrêteraient net. */
export function sane(data) {
  const out = {};
  for (const [k, v] of Object.entries(data)) {
    if (DATES.test(k)) { if (v) out[k] = typeof v === 'object' ? v : { raw: String(v) }; }
    else if (typeof v === 'string' || typeof v === 'number') out[k] = String(v);
    else if (Array.isArray(v)) {
      const people = v.filter(p => p && typeof p === 'object').map(p => Object.fromEntries(Object.entries(p).filter(([, x]) => x !== null && x !== undefined).map(([a, x]) => [a, typeof x === 'number' ? String(x) : x])));
      if (people.length) out[k] = people;
    }
  }
  return out;
}
const same = (a, b) => JSON.stringify({ ...a, id: 0 }) === JSON.stringify({ ...b, id: 0 });

/**
 * list : [{ csl, note }], dans l'ordre du livre → { items, citations, sources, now }. Chaque citation y a un numéro à elle (deux fois
 * le même, le moteur s'arrête), chaque source une fiche. fresh(adresses) : la fiche telle qu'elle est aujourd'hui dans la
 * bibliothèque, ou null ; c'est elle qui sert, et now dit quelles citations doivent la reprendre : rang → leur nouvelle référence.
 */
export function jobOf(list, fresh = () => null) {
  const items = {};
  const citations = [];
  const sources = {};                    // fiche → { uris, title }, pour la bibliographie
  const now = new Map();
  const known = new Map();               // adresse → fiche : la même source, citée depuis deux documents, n'en fait qu'une
  list.forEach((c, i) => {
    const d = cslData(c.csl);
    if (!d) return;
    let renewed = false;
    const own = d.citationItems.map(it => {
      const uris = urisOf(it);
      const names = uris.length ? uris : [`id:${it.id}`];
      const live = fresh(uris);
      if (live && !same(live, it.itemData)) renewed = true;
      const data = live || it.itemData;
      const id = names.map(u => known.get(u)).find(Boolean) || `r${Object.keys(sources).length + 1}`;
      for (const u of names) known.set(u, id);
      if (!sources[id]) sources[id] = { uris: [], title: '' };
      sources[id].uris.push(...uris.filter(u => !sources[id].uris.includes(u)));
      if (data && !items[id]) { items[id] = { ...sane(data), id }; sources[id].title = String(data.title || ''); }
      const cited = { id };
      for (const k of ['locator', 'label', 'prefix', 'suffix', 'suppress-author', 'author-only']) if (it[k]) cited[k] = it[k];
      return { cited, item: live ? { ...it, itemData: { ...live, id: it.id } } : it };
    });
    if (renewed) now.set(i, JSON.stringify({ ...d, citationItems: own.map(x => x.item) }));
    citations.push({ citationID: String(i), properties: { noteIndex: c.note, ...(d.properties && d.properties.unsorted ? { unsorted: true } : {}) }, citationItems: own.map(x => x.cited) });
  });
  return { items, citations, sources, now };
}

const TAGS = { i: 'em', em: 'em', b: 'strong', strong: 'strong', sup: 'sup', sub: 'sub' };
const STYLED = [[/font-variant:\s*small-caps/, 'smallcaps', 1], [/font-variant:\s*normal/, 'smallcaps', 0], [/font-style:\s*normal/, 'em', 0],
  [/font-weight:\s*normal/, 'strong', 0], [/text-decoration:\s*underline/, 'underline', 1], [/text-decoration:\s*none/, 'underline', 0]];
const SIGNS = { amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: '\u00A0' };
const decode = s => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(\w+));/gi, (all, d, x, name) => (d || x ? String.fromCodePoint(parseInt(d || x, d ? 10 : 16)) : SIGNS[name] || all));
/** Le HTML que rend le moteur → des morceaux de texte, comme dans un texte enregistré. Il n'est jamais posé tel quel dans la page. */
export function runsOf(html) {
  const out = [];
  const add = (text, names) => {
    const last = out[out.length - 1];
    const marks = names.map(type => ({ type }));
    if (last && JSON.stringify(last.marks) === JSON.stringify(marks)) last.text += text; else out.push({ type: 'text', text, marks });
  };
  const open = [{ names: [] }];          // les balises où l'on est
  for (const bit of String(html).split(/(<\/?[a-z][^>]*>)/i)) {
    const tag = /^<(\/?)([a-z]+)([^>]*)>$/i.exec(bit);
    const { names } = open[open.length - 1];
    if (!tag) { if (bit && !/^\s*\n\s*$/.test(bit)) add(decode(bit), names); continue; }
    if (tag[1]) { if (open.length > 1 && open.pop().number) add('\t', []); continue; }       // « [1] », puis la source en retrait
    let next = names;
    const set = (name, on) => { next = next.filter(x => x !== name); if (on) next = [...next, name]; };
    if (TAGS[tag[2].toLowerCase()]) set(TAGS[tag[2].toLowerCase()], true);
    for (const [re, name, on] of STYLED) if (re.test(tag[3])) set(name, on);
    open.push({ names: next, number: /csl-left-margin/.test(tag[3]) });
  }
  // Ce que le moteur laisse autour (retours à la ligne, espace finale)
  if (out.length) { out[0].text = out[0].text.trimStart(); out[out.length - 1].text = out[out.length - 1].text.trimEnd(); }
  return out.filter(t => t.text).map(({ marks, ...t }) => (marks.length ? { ...t, marks } : t));
}

/* ---------- l'ouvrier ---------- */
const at = path => new URL(path, import.meta.url).href;
let worker = null;
let asked = 0;
const waiting = new Map();               // numéro de la demande → { resolve, reject, timer }
const settle = (n, out) => {
  const w = waiting.get(n);
  if (!w) return;
  waiting.delete(n);
  clearTimeout(w.timer);
  if (out.error) w.reject(new Error(out.error)); else w.resolve(out);
};
const LONG = 60000;
/** Une demande à l'ouvrier. Il se crée à la première ; s'il tombe, ou ne répond plus, la suivante en crée un autre. */
function ask(job, wait) {
  const drop = why => { if (worker) worker.terminate(); worker = null; for (const n of [...waiting.keys()]) settle(n, { error: why }); };
  if (!worker) {
    worker = new Worker(at('./cite-worker.js'));
    worker.onmessage = ({ data: { n, ...out } }) => settle(n, out);
    worker.onerror = () => drop('l\'ouvrier n\'a pas pu se charger');
  }
  const n = ++asked;
  return new Promise((resolve, reject) => {
    // Pressé (un export), on n'attend plus, mais il finit de charger : la demande suivante en profitera
    waiting.set(n, { resolve, reject, timer: setTimeout(() => (wait < LONG ? settle(n, { error: 'trop long' }) : drop('trop long')), wait) });
    worker.postMessage({ n, ...job });
  });
}

/**
 * Met en forme : job vient de jobOf → { texts, entries, missing }. texts : pour chaque citation, ses morceaux, ou null si elle garde les
 * siens (une source sans fiche) ; entries : la bibliographie, [{ runs, uris, title }] ; missing : combien de sources n'y sont pas.
 * Échoue si le moteur n'est pas là (hors ligne, jamais chargé) ou n'a pas répondu après wait millisecondes.
 */
export async function format(job, style, { wait = LONG, run = ask } = {}) {
  const items = { ...job.items };
  const lacking = new Set(Object.keys(job.sources).filter(id => !items[id]));
  for (const id of lacking) items[id] = { id, type: 'book', title: '…' };       // elle garde son rang : les autres ne changent pas de numéro
  const { cites, entries, bad = [] } = await run({ engine: at(ENGINE), style: at(`${CSL_DIR}${style.file}.csl`), locale: at(`${CSL_DIR}locales-fr-FR.xml`), items, citations: job.citations }, wait);
  for (const id of bad) lacking.add(id);
  const texts = [];
  const byRank = new Map(job.citations.map(c => [c.citationID, c]));
  for (const [rank, html] of cites) {
    const runs = byRank.get(rank).citationItems.some(i => lacking.has(i.id)) || /CSL STYLE ERROR/.test(html) ? [] : runsOf(html);
    texts[Number(rank)] = runs.length ? runs : null;
  }
  return { texts, missing: lacking.size, entries: entries.filter(([id]) => !lacking.has(id)).map(([id, html]) => ({ runs: runsOf(html), ...job.sources[id] })).filter(e => e.runs.length) };
}

/* ------------------------------------------------------------
   LA BIBLIOGRAPHIE D'UN TEXTE QUE L'ON EXPORTE
------------------------------------------------------------ */
const LIST = /^(sources et |liste des )?(bibliographie|references|ouvrages cites|travaux cites)( (bibliographiques?|citee?s|generale|selective|indicative|sommaire|commentee|et (sources|webographie|sitographie|filmographie)))*$/;
const isList = title => LIST.test(normalizeTitle(title));
const ink = n => (n.type === 'text' ? n.text : kids(n).map(ink).join(''));
const written = nodes => nodes.some(n => /[\p{L}\p{N}]/u.test(ink(n)));
const lastAt = (list, ok) => list.reduce((found, x, i) => (ok(x) ? i : found), -1);
const letters = s => normalizeTitle(String(s).replace(/<[^>]*>/g, '')).replace(/ /g, '');

/**
 * La bibliographie prend sa place dans un livre que l'on exporte : chapters ([{ title, doc }], une copie) → { chapters, kept }.
 * Elle remplace celle qui venait de Word. Sinon elle va sous le titre « Bibliographie » ou « Références » que le texte a déjà ;
 * si quelque chose y est écrit, rien n'y est ajouté, et kept rend ce titre pour qu'on le dise. Sinon, elle forme un chapitre, avant
 * les annexes. bibl : ce qui avait été réglé à la main dans Word (paper.js, cleanBibl) ; les ouvrages retirés de la liste n'y
 * reviennent pas, ceux qui y étaient sans être cités y restent, tels qu'ils étaient.
 */
export function withBibliography(chapters, entries, { numbers = false, bibl = '' } = {}) {
  const hand = bibl ? JSON.parse(bibl) : { uncited: [], omitted: [] };
  const omitted = new Set(hand.omitted.flat(2));
  const list = entries.filter(e => !e.uris.some(u => omitted.has(u))).map(e => ({ type: 'paragraph', attrs: { align: null, bib: true }, content: e.runs }));
  if (!list.length) return { chapters, kept: '' };
  const put = (at, content) => ({ chapters: chapters.map((c, i) => (i === at ? { ...c, doc: { ...c.doc, content } } : c)), kept: '' });
  const isBib = n => !!(n.attrs && n.attrs.bib);

  const was = chapters.flatMap(c => c.doc.content.filter(isBib));
  if (was.length) {
    if (hand.uncited.length) {
      const cited = entries.map(e => letters(e.title)).filter(Boolean);
      for (const p of was.filter(x => !cited.some(t => letters(ink(x)).includes(t)))) {
        const next = numbers ? -1 : list.findIndex(x => ink(x).localeCompare(ink(p), 'fr', { sensitivity: 'base', ignorePunctuation: true }) > 0);
        list.splice(next < 0 ? list.length : next, 0, p);
      }
    }
    let due = list;                      // toute la liste à la place du premier paragraphe, les autres s'en vont
    return { chapters: chapters.map(c => ({ ...c, doc: { ...c.doc, content: c.doc.content.flatMap(n => { if (!isBib(n)) return [n]; const out = due; due = []; return out; }) } })), kept: '' };
  }

  const own = lastAt(chapters, c => isList(c.title));
  if (own >= 0) return written(chapters[own].doc.content) ? { chapters, kept: chapters[own].title } : put(own, list);
  for (let i = chapters.length - 1; i >= 0; i--) {
    const { content } = chapters[i].doc;
    const at = lastAt(content, n => n.type === 'heading' && isList(ink(n)));
    if (at < 0) continue;
    const more = content.slice(at + 1).findIndex(n => n.type === 'heading' && n.attrs.level <= content[at].attrs.level);
    const end = more < 0 ? content.length : at + 1 + more;
    return written(content.slice(at + 1, end)) ? { chapters, kept: ink(content[at]) } : put(i, [...content.slice(0, at + 1), ...list, ...content.slice(end)]);
  }
  const annex = chapters.findIndex(c => /^annexes?\b/.test(normalizeTitle(c.title)) || /^\s*annexes?\b/i.test(c.title));
  const to = annex < 0 ? chapters.length : annex;
  return { chapters: [...chapters.slice(0, to), { title: 'Bibliographie', doc: { type: 'doc', content: list } }, ...chapters.slice(to)], kept: '' };
}

/* ------------------------------------------------------------
   QUAND RECALCULER — une seule règle
------------------------------------------------------------ */
/**
 * À appeler après chaque changement : la liste des citations du livre (leur ordre, leurs fiches, leur place), le style et la
 * bibliothèque sont comparés à ce qu'ils étaient au dernier calcul. Rien n'a bougé : rien ne se calcule, mais une citation qui a
 * repris un ancien texte (« Annuler », un italique retiré) retrouve le bon.
 *   read() → { style, list, rev, fresh… }, ou null s'il n'y a rien à mettre en forme ici ; rev change avec la bibliothèque
 *   apply(ce que read a rendu, { texts, entries, missing, now }) : remet chaque texte à sa place
 * Les calculs se suivent, jamais deux à la fois. Échoue si le moteur n'est pas là ; la fois suivante réessaie.
 */
export function createFollow({ read, apply, run }) {
  let line = Promise.resolve();
  let next = null;                       // une comparaison attend déjà son tour : elle verra aussi ce qui vient de changer
  let last = null;                       // { style, rev, list, made }
  const still = a => !!last && a.style === last.style && a.rev === last.rev && a.list.length === last.list.length
    && a.list.every((c, i) => c.csl === last.list[i].csl && c.note === last.list[i].note);
  const once = async () => {
    const asked = await read();
    if (!asked) return false;
    if (!still(asked)) {
      const job = jobOf(asked.list, asked.fresh);
      last = { style: asked.style, rev: asked.rev, list: asked.list, made: { ...await format(job, asked.style, { run }), now: job.now } };
    }
    return apply(asked, last.made);
  };
  return () => {
    if (!next) { next = line.then(() => { next = null; return once(); }); line = next.catch(() => {}); }
    return next;
  };
}
