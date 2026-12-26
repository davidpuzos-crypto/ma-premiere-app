/* ============================================================
   EMPRUNTS — ce qu'un texte doit à d'autres (l'autre moitié de la relecture)
   Calculs et demandes seuls : l'écran est dans relire.js, la forme d'une remarque en tête de relecture.js.

   Sur l'appareil :
     unsourced()   les citations entre guillemets que ne suit aucune source
     twice()       les phrases déjà écrites ailleurs dans le même travail
     shared()      les suites de mots communes avec un document que la personne donne à comparer
   En ligne, seulement quand la personne le demande, après avoir vu ce qui part :
     extracts()    quelques suites de neuf mots, les plus rares du texte
     search()      HAL (thèses, mémoires, articles déposés en France), puis Wikipédia en français
   Rien d'autre ne part : ni le nom, ni le titre, ni le texte entier. Rien de ce qui revient n'est gardé.

   Ce n'est pas l'analyse d'une université : les livres récents, le reste du Web et les travaux d'étudiants jamais publiés
   n'y sont pas. Ne rien trouver ne prouve donc rien, et aucun pourcentage n'est donné.
============================================================ */
import { countOf, low, plain, quotesIn, sentencesOf, study } from './relecture.js';
import { sentencePrint } from './prints.js';

const HOLE = '\ufffc';
export const RUN = 9;             // une suite de neuf mots en commun n'arrive presque jamais par hasard
const QUOTED = 8;                 // une citation plus courte est souvent une expression

const LONG = 90;                  // un titre de thèse fait parfois quatre lignes : son début suffit à le reconnaître
const quoted = title => `« ${title.length > LONG ? `${title.slice(0, LONG).replace(/\s+\S*$/, '')}…` : title} »`;

/* ------------------------------------------------------------
   LES CITATIONS SANS SOURCE
------------------------------------------------------------ */
// Une parenthèse avec un nom ou un nombre, un numéro entre crochets, une note, une citation Zotero, « ibid. »
const SOURCE = /\([^()]*(?:\d|\p{Lu})[^()]*\)|\[\d[^\]]{0,40}\]|\ufffc|(?:^|[^\p{L}])(?:[Ii]bid|[Oo]p\. ?cit|[Ii]d\.)/u;
const NUMBER = /^[.,]?\s?\d{1,3}(?![\d\p{L}])/u;           // l'appel d'une note devenue du texte ordinaire

/** Où chercher la source d'un passage cité : sa phrase, la suivante, et ce qui l'annonce s'il ouvre une phrase ou un paragraphe. */
function around(blocks, i, q, lines) {
  const s = plain(blocks[i].text);
  const [f, k] = [lines.findIndex(([, b]) => b > q.a), lines.findIndex(([, b]) => b >= q.b)];
  const from = f < 0 ? 0 : s.slice(lines[f][0], q.a).trim() || !f ? lines[f][0] : lines[f - 1][0];
  const to = k < 0 ? s.length : (lines[k + 1] || lines[k])[1];
  const near = [s.slice(from, q.a), s.slice(q.b, to)];
  if (s.slice(q.a, q.b).includes(HOLE)) near.push(HOLE);
  if (NUMBER.test(near[1])) near.push(HOLE);
  const [before, after] = [blocks[i - 1], blocks[i + 1]].map(x => (x && x.kind !== 'h' ? plain(x.text).trim() : ''));
  if (!s.slice(0, q.a).trim() && /[:,]$/.test(before)) near.push(before.slice(-200));
  if (!s.slice(q.b).replace(/[.\s]/g, '') && /^\(/.test(after)) near.push(after.slice(0, 200));
  return near;
}

/** Les passages cités d'un texte : [{ i, a, b, words, sourced }], entre guillemets ou en citation longue (ses paragraphes ensemble : to). */
export function citedIn(blocks) {
  const out = [];
  blocks.forEach(({ text, kind }, i) => {
    if (kind === 'q') {
      const last = out[out.length - 1];
      if (last && last.long && last.to === i - 1) { last.to = i; last.b = text.length; last.words += countOf(text); } else out.push({ i, to: i, a: 0, b: text.length, words: countOf(text), long: true });
      return;
    }
    if (kind !== 'p') return;
    const s = plain(text);
    const lines = sentencesOf(s);
    for (const q of quotesIn(s)) if (!q.open) out.push({ i, to: i, a: q.a, b: q.b, words: countOf(s.slice(q.a, q.b)), sourced: around(blocks, i, q, lines).some(x => SOURCE.test(x)) });
  });
  for (const q of out) {
    if (!q.long) continue;
    const own = blocks.slice(q.i, q.to + 1).map(x => plain(x.text));
    const [before, after] = [blocks[q.i - 1], blocks[q.to + 1]].map(x => (x && x.kind === 'p' ? plain(x.text) : ''));
    const lines = sentencesOf(before);
    const lead = lines.length ? before.slice(lines[lines.length - 1][0]) : '';
    const next = sentencesOf(after)[0];
    // Une épigraphe porte le nom de son auteur sur sa dernière ligne
    const signed = own.length > 1 && countOf(own[own.length - 1]) <= 12 && /\p{Lu}/u.test(own[own.length - 1]);
    q.sourced = signed || own.some(s => SOURCE.test(s)) || SOURCE.test(lead) || (!!next && SOURCE.test(after.slice(...next)));
  }
  return out;
}

const printOf = s => sentencePrint(s.split(HOLE).join(''));

/** Les citations d'au moins huit mots que ne suit aucune source. put : où l'ajouter, juste après les guillemets. */
export function unsourced(blocks, { kept = new Set(), cited = citedIn(blocks) } = {}) {
  return cited.filter(q => !q.sourced && q.words >= QUOTED).map(q => ({
    kind: 'quote', from: [q.i, q.a], to: [q.to, q.b], marks: q.long ? [] : [[q.i, q.a, q.b]], put: [q.to, q.long ? blocks[q.to].text.trimEnd().length : q.b],
    title: 'Citation sans source', why: 'Rien ne dit d\'où elle vient.', tip: 'Ajoutez juste après un auteur et une année, ou une note.',
    keep: [printOf(blocks[q.i].text.slice(q.a, q.i === q.to ? q.b : undefined))], mute: ['citations-sans-source'],
  })).filter(r => !kept.has(r.keep[0]));
}

/* ------------------------------------------------------------
   LES PHRASES ÉCRITES DEUX FOIS
------------------------------------------------------------ */
/** Les phrases d'au moins neuf mots d'un texte, hors guillemets : [{ i, a, b, print }]. */
function linesOf(blocks) {
  const out = [];
  blocks.forEach(({ text, kind }, i) => {
    if (kind !== 'p') return;
    const s = plain(text);
    const quotes = quotesIn(s);
    for (const [a, b] of sentencesOf(s)) {
      if (countOf(s.slice(a, b)) < RUN || quotes.some(q => q.a < b && q.b > a)) continue;
      out.push({ i, a, b, print: printOf(s.slice(a, b)) });
    }
  });
  return out;
}
/** Les autres textes du même travail, à garder le temps de la relecture : Map, empreinte d'une phrase → titre du texte. */
export function linesElsewhere(texts) {
  const out = new Map();
  for (const { title, blocks } of texts) for (const { print } of linesOf(blocks)) if (!out.has(print)) out.set(print, title);
  return out;
}
/** Les phrases qui sont aussi dans un autre texte (elsewhere), ou déjà plus haut dans celui-ci. */
export function twice(blocks, elsewhere, { kept = new Set() } = {}) {
  const out = [];
  const seen = new Set();
  let run = null;                 // des phrases qui se suivent et viennent du même endroit : une seule remarque
  linesOf(blocks).forEach((l, k) => {
    const where = elsewhere.get(l.print) || (seen.has(l.print) ? '' : null);
    seen.add(l.print);
    if (where === null || kept.has(l.print)) return;
    if (run && run.where === where && run.k === k - 1) { run.to = [l.i, l.b]; run.marks.push([l.i, l.a, l.b]); run.keep.push(l.print); run.k = k; return; }
    out.push(run = { where, k, from: [l.i, l.a], to: [l.i, l.b], marks: [[l.i, l.a, l.b]], keep: [l.print] });
  });
  return out.map(({ where, from, to, marks, keep }) => ({
    kind: 'twice', from, to, marks, keep, mute: ['phrases-en-double'],
    title: keep.length > 1 ? `${keep.length} phrases écrites deux fois` : 'Phrase écrite deux fois',
    why: `${keep.length > 1 ? 'Elles sont' : 'Elle est'} ${where ? `aussi dans ${quoted(where)}` : 'déjà plus haut dans ce texte'}.`,
    tip: keep.length > 1 ? 'Gardez-les là où elles servent le mieux.' : 'Gardez-la là où elle sert le mieux.',
  }));
}

/* ------------------------------------------------------------
   UN DOCUMENT À COMPARER
------------------------------------------------------------ */
const fold = w => w.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
/** Les mots d'un texte, sans accents ni majuscules ; « l' », « d' », « qu' » ne comptent pas : [{ w, a, b }]. */
export function wordsOf(text) {
  const out = [];
  for (const m of text.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
    const w = fold(m[0]);
    if (w && !/^(?:[b-df-hj-np-tv-xz]|qu)$/.test(w)) out.push({ w, a: m.index, b: m.index + m[0].length });
  }
  return out;
}

/** « débi- teurs » : un mot qu'un PDF coupait en fin de ligne, remis en un morceau. */
const whole = s => s.replace(/(\p{Ll})[-\u2010\u00AD]\s+(?=\p{Ll})/gu, '$1');
const keyAt = (ids, i) => { let h = 17; for (let k = i; k < i + RUN; k++) h = (Math.imul(h, 1000003) ^ ids[k]) | 0; return h; };
/** Un document prêt à être comparé : ses mots, et où commence chaque suite de neuf. Il ne quitte pas l'appareil et n'est pas gardé. */
export function bookOf(title, texts) {
  const known = new Map();
  const ids = [];
  for (const t of texts) for (const { w } of wordsOf(whole(t))) { if (!known.has(w)) known.set(w, known.size); ids.push(known.get(w)); }
  const at = new Map();
  for (let i = 0; i + RUN <= ids.length; i++) { const k = keyAt(ids, i); if (at.has(k)) at.get(k).push(i); else at.set(k, [i]); }
  return { title, words: ids.length, known, ids, at };
}

const STRAY = 3;                  // d'une phrase à l'autre, « La », « Il est » se suivent souvent par hasard
/** Les suites d'au moins neuf mots qu'un texte partage avec ce document, hors citations dont la source est donnée. */
export function shared(blocks, book, { kept = new Set(), cited = citedIn(blocks) } = {}) {
  const out = [];
  blocks.forEach(({ text, kind }, i) => {
    if (kind !== 'p' && kind !== 'q') return;
    const ws = wordsOf(text);
    const ids = ws.map(({ w }) => (book.known.has(w) ? book.known.get(w) : -1));
    const mine = cited.filter(q => q.i <= i && q.to >= i).map(q => ({ ...q, a: q.long ? 0 : q.a, b: q.long ? text.length : q.b }));
    let firsts = null;                                                    // le premier mot de chaque phrase
    let last = null;
    for (let k = 0; k + RUN <= ids.length;) {
      let long = 0;
      for (const j of book.at.get(keyAt(ids, k)) || []) {
        let n = 0;
        while (k + n < ids.length && ids[k + n] >= 0 && ids[k + n] === book.ids[j + n]) n++;
        long = Math.max(long, n);
      }
      if (long < RUN) { k++; continue; }
      // Un ou deux mots de la phrase d'avant ou de celle d'après sont restés avec : le passage s'en passe, s'il est encore assez long
      firsts = firsts || sentencesOf(plain(text)).map(([s]) => ws.findIndex(w => w.a >= s));
      let [from, to] = [k, k + long];
      for (const x of firsts) if (x > k && x <= k + STRAY && to - x >= RUN) from = x;
      for (const x of firsts) if (x < to && x >= to - STRAY && x - from >= RUN) to = x;
      const [a, b] = [ws[from].a, ws[to - 1].b];
      const inside = mine.find(q => q.a <= a && q.b >= b);
      if (!(inside && inside.sourced) && !mine.some(q => q.sourced && q.a < b && q.b > a)) {
        // Un mot changé au milieu d'un passage repris : c'est le même passage
        if (last && k - last.end <= 4 && last.inside === inside) { last.b = b; last.n += to - from; } else out.push(last = { i, a, b, n: to - from, inside });
        last.end = k + long;
      }
      k += long;
    }
  });
  return out.map(({ i, a, b, n, inside }) => ({
    kind: inside ? 'quote' : 'file', from: [i, a], to: [i, b], marks: [[i, a, b]], put: inside ? [inside.to, inside.long ? blocks[inside.to].text.trimEnd().length : inside.b] : null,
    title: inside ? 'Citation sans source' : 'Passage repris', why: `Ces ${n} mots se trouvent aussi dans ${quoted(book.title)}.`,
    tip: inside ? 'Ajoutez la source juste après.' : 'Si ce n\'est pas de vous, faites-en une citation.', keep: [printOf(blocks[i].text.slice(a, b))], mute: [],
  })).filter(r => !kept.has(r.keep[0]));
}

/* ------------------------------------------------------------
   CE QUI PEUT PARTIR EN LIGNE
------------------------------------------------------------ */
export const MOST = 60;           // extraits, au plus, pour un texte : au-delà, ils s'espacent
const SURE = 6;                   // en dessous de six mots, ce qui entoure un extrait ne confirme rien
const EMPTY = new Set('le la les un une des de du et ou où mais donc or ni car à au aux en dans par pour sur sous avec sans ce cet cette ces se sa son ses leur leurs mon ma mes ton ta tes notre nos votre vos il elle on ils elles je tu nous vous qui que dont quoi ne pas plus est sont été être a ont avait avoir fait comme si y même tout tous toute toutes aussi ainsi entre'.split(' '));
// Des formules que tout le monde écrit : les retrouver ne dirait rien
const COMMON = /cadre (?:théorique|de)|premier temps|second temps|deuxième temps|dernier temps|nous (?:allons|avons|verrons)|il (?:convient|existe|est)|en ce qui concerne|mise? en (?:place|œuvre|évidence)|partie de (?:ce|cette)|point de vue|a pour (?:but|objectif)|permet(?:tent)? de/;
const PLAIN_WORD = /^(?:\p{Ll}{2,}|[aày])$/u;
const sendable = s => plain(s).replace(/["«»“”\\\ufffc]/g, ' ').replace(/\s+/g, ' ').trim();
const ENDS = /[.!?…][»"”)\]]*$/;
/** Les mots qui diront si un extrait vient bien de là : ceux qui le suivent dans sa phrase, sinon ceux d'avant, sinon la phrase d'après. */
function besides(ws, k) {
  const after = ws.slice(k + RUN, k + 2 * RUN);
  const stop = after.findIndex(({ w }) => ENDS.test(w));
  const before = ws.slice(Math.max(0, k - RUN), k);
  let from = before.length;
  while (from && !ENDS.test(before[from - 1].w)) from--;
  return [stop < 0 ? after : after.slice(0, stop + 1), before.slice(from), after, before].find(x => x.length >= SURE) || null;
}

/**
 * Les extraits à chercher : [{ i, a, b, text, next, ahead }]. Un pour cent mots environ, neuf mots de suite dans une même phrase,
 * sans chiffre, ni nom propre, ni ponctuation, ni formule toute faite, les plus rares du texte ; jamais dans une citation dont la
 * source est donnée. next : les mots qui le suivent (ahead : qui le précèdent), envoyés seulement s'il est retrouvé, pour en être sûr.
 */
export function extracts(blocks, { most = MOST } = {}) {
  const often = new Map();
  for (const { text, kind } of blocks) if (kind === 'p') for (const w of low(plain(text)).match(/\p{L}+/gu) || []) often.set(w, (often.get(w) || 0) + 1);
  const cited = citedIn(blocks).filter(q => q.sourced);
  const all = [];
  let words = 0;
  blocks.forEach(({ text, kind }, i) => {
    if (kind !== 'p') return;
    const ws = [...text.matchAll(/[^\s\ufffc]+/g)].map(m => ({ w: m[0], a: m.index, b: m.index + m[0].length }));
    const fine = ws.map(({ w }) => PLAIN_WORD.test(w));
    const stock = study(text).flatMap(line => line.hits);
    for (let k = 0; k + RUN <= ws.length; k++) {
      let ok = true;
      for (let j = k; ok && j < k + RUN; j++) ok = fine[j] && (j === k || text.slice(ws[j - 1].b, ws[j].a) === ' ');
      if (!ok) continue;
      const [a, b] = [ws[k].a, ws[k + RUN - 1].b];
      const own = ws.slice(k, k + RUN).map(x => x.w);
      const more = besides(ws, k);
      if (!more || COMMON.test(own.join(' ')) || [...stock, ...cited.filter(q => q.i === i)].some(x => x.a < b && x.b > a)) continue;
      const rare = own.reduce((sum, w) => sum + (EMPTY.has(w) ? 0 : Math.min(w.length, 12) / 8 / Math.sqrt(often.get(w) || 1)), 0);
      all.push({ at: words + k, rare, i, a, b, text: own.join(' '), next: sendable(text.slice(more[0].a, more[more.length - 1].b)), ahead: more[0].a < a });
    }
    words += ws.length;
  });
  const n = Math.min(most, Math.max(1, Math.round(words / 100)));
  const out = [];
  for (let k = 0; k < n; k++) {
    const here = all.filter(x => x.at >= k * words / n && x.at < (k + 1) * words / n && !out.some(y => y.text === x.text || (y.i === x.i && y.b > x.a && y.a < x.b)));
    if (here.length) out.push(here.reduce((best, x) => (x.rare > best.rare ? x : best)));
  }
  return out.map(({ i, a, b, text, next, ahead }) => ({ i, a, b, text, next, ahead }));
}

/* ------------------------------------------------------------
   LA RECHERCHE EN LIGNE
   Deux services qui acceptent les demandes d'une page web, sans clé. Les mots partent dans le corps de la demande, pas dans son
   adresse, sans cookie et sans dire de quelle page l'on vient. Une demande à la fois.
------------------------------------------------------------ */
const HAL = 'https://api.archives-ouvertes.fr/search/';
const WIKI = 'https://fr.wikipedia.org/w/api.php?origin=*';
const GROUP = 10;                 // extraits par demande à HAL ; Wikipédia les veut un par un
const SLOW = 25000;
const PACE = 350;                 // entre deux demandes à Wikipédia
const LONGEST = 60;               // secondes : au-delà, on n'attend pas

/** « Stop » : la personne a touché Arrêter. */
const over = signal => { if (signal && signal.aborted) throw new DOMException('stop', 'AbortError'); };
const pause = (ms, signal) => new Promise((done, no) => {
  if (signal && signal.aborted) { no(new DOMException('stop', 'AbortError')); return; }
  const t = setTimeout(done, ms);
  if (signal) signal.addEventListener('abort', () => { clearTimeout(t); no(new DOMException('stop', 'AbortError')); }, { once: true });
});

async function ask(net, url, body) {
  over(net.signal);
  const one = new AbortController();
  const stop = () => one.abort();
  if (net.signal) net.signal.addEventListener('abort', stop);
  const late = setTimeout(stop, SLOW);
  try {
    const r = await net.fetch(url, { method: 'POST', body: new URLSearchParams(body), signal: one.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (r.status === 429 || r.status === 503) throw Object.assign(new Error('plus tard'), { later: Number(r.headers.get('retry-after')) || 30 });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    const got = await r.json();
    if (got.error) throw new Error(String(got.error.msg || got.error.info || 'refus').slice(0, 120));
    return got;
  } finally {
    clearTimeout(late);
    if (net.signal) net.signal.removeEventListener('abort', stop);
  }
}

const inHal = s => `fulltext_t:"${s}"`;
/** Ce que dit HAL d'un groupe de recherches : pour chacune, les documents où elle se trouve. */
async function halFinds(net, queries) {
  const body = [['q', queries.map(q => `(${q})`).join(' OR ')], ['rows', '50'], ['wt', 'json'],
    ['fl', `uri_s,title_s,authFullName_s,producedDateY_i,${queries.map((q, k) => `f${k}:exists(query($a${k}))`).join(',')}`], ...queries.map((q, k) => [`a${k}`, q])];
  const { response } = await ask(net, HAL, body);
  const docs = (response && response.docs) || [];
  return queries.map((q, k) => docs.filter(d => d[`f${k}`]));
}
const text1 = v => String((Array.isArray(v) ? v[0] : v) || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const httpsOnly = u => (/^https:\/\//.test(String(u || '')) ? String(u) : '');
/** Le plus ancien est sans doute l'original. */
const eldest = docs => docs.slice().sort((x, y) => (x.producedDateY_i || 9999) - (y.producedDateY_i || 9999))[0];
const fromHal = d => {
  const by = (Array.isArray(d.authFullName_s) ? d.authFullName_s : [d.authFullName_s]).filter(Boolean).map(text1);
  return { service: 'HAL', title: text1(d.title_s) || 'Document sans titre', by: by.length > 2 ? `${by[0]} et autres` : by.join(' et '), year: Number(d.producedDateY_i) || 0, url: httpsOnly(d.uri_s) };
};

async function wikiFinds(net, what) {
  const { query } = await ask(net, WIKI, { action: 'query', list: 'search', srsearch: what, srlimit: '3', srprop: '', format: 'json' });
  const [hit] = (query && query.search) || [];
  return hit ? { service: 'Wikipédia', title: text1(hit.title), by: '', year: 0, url: `https://fr.wikipedia.org/wiki/${encodeURIComponent(text1(hit.title).replace(/ /g, '_'))}` } : null;
}

/**
 * Cherche ces extraits dans HAL, puis dans Wikipédia ceux que HAL n'a pas. Un extrait n'est « retrouvé » que si les mots qui le
 * suivent sont dans le même document.
 *   net    { fetch, signal, wait } (wait : pour les essais)
 *   step   ({ service, done, all, wait }) : où l'on en est ; wait, les secondes que le service demande d'attendre
 * Renvoie { found: [{ k, service, title, by, year, url }], asked: { HAL, Wikipédia } (extraits cherchés jusqu'au bout),
 * stopped, offline }. Un service qui ne répond pas n'arrête pas l'autre ; aucun n'est redemandé en boucle.
 */
export async function search(list, net, step = () => {}) {
  const wait = net.wait || pause;
  const out = { found: [], asked: { HAL: 0, 'Wikipédia': 0 }, stopped: false, offline: false };
  const waited = new Set();
  let silent = 0;
  /** Une demande. Refusée parce qu'il y en a trop, elle attend ce que le service demande, une seule fois par recherche. */
  const once = async (at, run) => {
    step(at);
    try { return await run(); } catch (e) {
      if (!e.later || waited.has(at.service) || e.later > LONGEST) throw e;
      waited.add(at.service);
      step({ ...at, wait: e.later });
      await wait(e.later * 1000, net.signal);
      step(at);
      return run();
    }
  };
  const service = async (name, run) => {
    try { await run(); } catch (e) {
      over(net.signal);
      if (e.name === 'TypeError' || e.name === 'AbortError') silent++;                 // pas de réponse du tout : coupure, ou service muet
      console.warn(`Recherche en ligne, ${name} :`, e.message);
    }
  };
  try {
    await service('HAL', async () => {
      for (let k = 0; k < list.length; k += GROUP) {
        const some = list.slice(k, k + GROUP);
        const at = { service: 'HAL', done: k, all: list.length };
        const seen = (await once(at, () => halFinds(net, some.map(x => inHal(x.text))))).map((docs, j) => (docs.length ? some[j] : null)).filter(Boolean);
        if (seen.length) {
          const sure = await once(at, () => halFinds(net, seen.map(x => `${inHal(x.text)} AND ${inHal(x.next)}`)));
          sure.forEach((docs, j) => { if (docs.length) out.found.push({ k: list.indexOf(seen[j]), ...fromHal(eldest(docs)) }); });
        }
        out.asked.HAL += some.length;
      }
    });
    await service('Wikipédia', async () => {
      const left = list.filter((x, k) => !out.found.some(f => f.k === k));
      out.asked['Wikipédia'] = list.length - left.length;                              // déjà retrouvés : inutile d'y revenir
      for (const [n, { text, next }] of left.entries()) {
        const at = { service: 'Wikipédia', done: n, all: left.length };
        if (n) await wait(PACE, net.signal);
        if (await once(at, () => wikiFinds(net, `"${text}"`))) {
          const sure = await once(at, () => wikiFinds(net, `"${text}" "${next}"`));
          if (sure) out.found.push({ k: list.indexOf(left[n]), ...sure });
        }
        out.asked['Wikipédia']++;
      }
    });
  } catch (e) {
    if (e.name !== 'AbortError') throw e;
    out.stopped = true;
  }
  out.offline = silent === 2 && !out.asked.HAL && !out.asked['Wikipédia'];
  out.found.sort((x, y) => x.k - y.k);
  return out;
}

/**
 * Les passages retrouvés, en remarques. Le texte a pu changer depuis la recherche : on y cherche de nouveau chaque extrait, et celui
 * qui n'y est plus, ou qui a maintenant ses guillemets et sa source, n'est plus signalé. Des extraits qui se suivent et viennent du
 * même document n'en font qu'une.
 */
export function published(blocks, list, found, { kept = new Set(), cited = citedIn(blocks) } = {}) {
  const out = [];
  let run = null;
  for (const { k, service, title, by, year, url } of found) {
    const { text } = list[k];
    const here = blocks[list[k].i];
    const i = here && here.kind === 'p' && here.text.includes(text) ? list[k].i : blocks.findIndex(x => x.kind === 'p' && x.text.includes(text));
    const print = printOf(text);
    if (i < 0 || kept.has(print)) continue;
    const a = blocks[i].text.indexOf(text);
    const b = a + text.length;
    const inside = cited.find(q => q.i === i && q.a <= a && q.b >= b);
    if (inside && inside.sourced) continue;
    if (run && run.url === url && run.k === k - 1 && run.to[0] <= i && !run.put && !inside) { run.to = [i, b]; run.k = k; run.marks.push([i, a, b]); run.keep.push(print); continue; }
    const who = [by, year || ''].filter(Boolean).join(', ');
    out.push(run = {
      kind: 'web', from: [i, a], to: [i, b], marks: [[i, a, b]], put: inside ? [i, inside.b] : null, keep: [print], mute: [], url, k,
      title: 'Passage déjà publié', why: `Retrouvé dans ${quoted(title)}${who ? `, ${who}` : ''} (${service}).`,
      tip: inside ? 'Ajoutez la source juste après.' : 'Si vous l\'avez repris, mettez-le entre guillemets avec sa source.',
    });
  }
  return out.sort((x, y) => x.from[0] - y.from[0] || x.from[1] - y.from[1]);
}
