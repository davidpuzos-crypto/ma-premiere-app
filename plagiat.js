/* ============================================================
   PLAGIAT — chercher dans ce qui est déjà publié
   Calculs et demandes seuls : l'écran est dans relire.js, ce qui se compare sur l'appareil dans emprunts.js.
   Rien ne part avant que la personne ait dit oui. Un mot à majuscule (le nom d'une personne, d'un lieu), un nombre ou une adresse
   ne part jamais, ni dans un extrait, ni parmi les mots d'alentour.

     readAll()     tout le texte (ou tous les textes du travail), en morceaux d'une centaine de mots, et leurs extraits
     search()      les trois services, chacun à son rythme : un service muet n'arrête pas les autres
     published()   ce qui a été retrouvé, replacé dans le texte tel qu'il est maintenant, en remarques

   Un extrait : six mots de suite, dont trois pleins si possible, un pour quatorze ou vingt mots. Un paragraphe recopié en porte
   plusieurs ; il en reste quand quelques mots ont été changés. Puis on resserre là où quelque chose répond :
     HAL           les extraits par paquets, puis, dans les seuls documents retrouvés, les mots d'alentour cinq par cinq : on sait
                   où l'emprunt commence et finit (HAL ne donne pas le texte de ses documents). Trop peu pour conclure : on relit
                   en décalant de deux mots, et un emprunt très retouché se montre
     Wikipédia     six ou sept suites par demande ; l'article retrouvé est téléchargé et comparé ici, à tout le texte ; un petit
                   passage est cherché une fois encore, pour savoir si plusieurs articles l'ont
     OpenAlex      deux extraits voisins qui doivent se trouver ensemble dans un même document ; on coupe en deux pour savoir où

   Ce qui est retenu reste sur l'appareil : les empreintes des morceaux déjà cherchés, celles des passages retrouvés et la référence
   de leur source, jamais le texte. Un morceau inchangé n'est pas cherché deux fois en un mois.

   Ce n'est pas l'analyse d'une université : les livres récents, les sites web et les travaux d'étudiants jamais publiés n'y sont
   pas. Ne rien trouver ne prouve donc rien. Les mesures sont dans le README, « Chercher ce qui est déjà publié ».
============================================================ */
import { low, plain, study } from './relecture.js';
import { alike, bookOf, citedIn, EMPTY, quoted, RUN, wordsOf } from './emprunts.js';
import { sentencePrint } from './prints.js';

export const SERVICES = ['HAL', 'Wikipédia', 'OpenAlex'];

/* ------------------------------------------------------------
   CE QUI PEUT PARTIR
------------------------------------------------------------ */
const [EVERY, FINER, LONG] = [20, 14, 18000];  // un extrait pour vingt mots ; pour quatorze jusqu'à soixante pages : un mot changé sur cinq en laisse encore
const SIX = 6;                    // à cinq mots, un quart des phrases de tout le monde se retrouvent quelque part ; à six, une sur trente
const [LEAST, PIECE, MOST] = [60, 110, 170];   // un morceau : il finit avec son paragraphe, ou avec une phrase
const SHORTEST = 8;               // un morceau plus court (une ligne seule) ne dit rien
// Ce que vaut un extrait selon ses mots pleins. Trois sur six : assez pour n'être l'expression de personne, et guère plus, car ce sont eux que l'on change en retouchant
const FULL = [0.1, 0.1, 0.35, 1, 0.6, 0.4, 0.4];
// Des formules que tout le monde écrit : les retrouver ne dirait rien
const COMMON = /cadre (?:théorique|de)|premier temps|second temps|deuxième temps|dernier temps|nous (?:allons|avons|verrons)|il (?:convient|existe|est)|en ce qui concerne|mise? en (?:place|œuvre|évidence)|partie de (?:ce|cette)|point de vue|a pour (?:but|objectif)|permet(?:tent)? de/;
const PLAIN_WORD = /^(?:\p{Ll}{2,}|[aày])$/u;
const NAME = 7;
const ELIDED = /^(?:[cdjlmnst]|qu|jusqu|lorsqu|puisqu|quoiqu)$/;
const ADDRESS = /\S*@\S*|(?:https?:\/\/|www\.)\S+|\S+\.(?:fr|com|org|net|eu|edu)(?![\p{L}\p{N}])\S*/giu;      // courriel, compte, page web

/**
 * Tous les textes donnés, l'un après l'autre : { words, pieces, count }.
 *   words   [{ w, t, i, a, b, first, hole, stop, gap, name, shy }] : le mot, son texte, son paragraphe et sa place ; ce qui est dans une
 *           citation dont la source est donnée n'y est pas (hole : quelque chose manque juste avant) ; name : dans un nom propre, sans
 *           doute ; shy : ce mot ne part jamais
 *   pieces  [{ from, to, print, probes: [{ k, text, el }] }] ; el : une apostrophe s'y trouve, seul HAL la comprend
 * texts : [{ blocks }] (relecture.js, blocksOf).
 */
export function readAll(texts) {
  const words = [];
  const stock = new Map();                       // les formules toutes faites, par paragraphe
  texts.forEach(({ blocks }, t) => {
    const cited = citedIn(blocks).filter(q => q.sourced);
    let hole = true;                             // rien ne passe d'un texte à l'autre
    blocks.forEach(({ text, kind }, i) => {
      if (kind !== 'p' && kind !== 'q') return;
      const s = plain(text);
      const off = cited.filter(q => q.i <= i && q.to >= i).map(q => (q.long ? [0, s.length] : [q.a, q.b]));
      if (kind === 'p') stock.set(`${t} ${i}`, study(text).flatMap(line => line.hits));
      const places = [...s.matchAll(ADDRESS)].map(m => [m.index, m.index + m[0].length]);
      let [last, first, name] = [0, true, 0];
      for (const m of s.matchAll(/[\p{L}\p{N}\p{M}]+/gu)) {
        const [a, b] = [m.index, m.index + m[0].length];
        if (off.some(([x, y]) => x < b && y > a)) { hole = true; last = b; continue; }
        const gap = s.slice(last, a);
        const stop = first || /[.!?…]/.test(gap);
        // « Centre national de la recherche scientifique » : une majuscule au milieu d'une phrase, et jusqu'à six mots après elle
        name = !stop && /^\p{Lu}/u.test(m[0]) ? NAME : /^(?:\s+|['-])$/.test(gap) ? name - 1 : 0;
        const small = low(m[0]);
        const shy = (m[0] !== small && !EMPTY.has(small)) || /\p{N}/u.test(m[0]) || places.some(([x, y]) => x < b && y > a);
        words.push({ w: m[0], t, i, a, b, first, hole, stop, gap, name: name > 0, shy });
        [first, hole, last] = [false, false, b];
      }
    });
  });
  const often = new Map();
  const tall = new Map();                        // … et combien de fois avec une majuscule, au milieu d'une phrase
  for (const { w, stop } of words) { const x = low(w); often.set(x, (often.get(x) || 0) + 1); if (w !== x && !stop) tall.set(x, (tall.get(x) || 0) + 1); }
  // Un nom que l'on a tapé une fois sans sa majuscule : il la porte ailleurs
  for (const x of words) if (!x.shy && !EMPTY.has(x.w) && (tall.get(x.w) || 0) * 2 >= often.get(x.w)) x.shy = true;
  const pieces = [];
  const every = words.length > LONG ? EVERY : FINER;
  let from = 0;
  const close = to => {
    if (to - from >= SHORTEST) pieces.push({ from, to, print: sentencePrint(words.slice(from, to).map(x => x.w).join(' ')), probes: probesIn(words, from, to, every, often, stock) });
    from = to;
  };
  words.forEach((x, k) => {
    const n = k - from;
    if (n && (x.t !== words[k - 1].t || (x.first && n >= LEAST) || (x.stop && n >= PIECE) || n >= MOST)) close(k);
  });
  close(words.length);
  return { words, pieces, count: words.length };
}

/** Les extraits d'un morceau : dans chaque coin de texte, six mots de suite qui ne courent pas les rues, dans une même phrase, sans nom propre ni chiffre. */
function probesIn(words, from, to, every, often, stock) {
  const out = [];
  const n = Math.max(1, Math.round((to - from) / every));
  for (let z = 0; z < n; z++) {
    let best = null;
    const end = from + Math.round((z + 1) * (to - from) / n);
    for (let k = Math.max(from + Math.round(z * (to - from) / n), out.length ? out[out.length - 1].k + SIX : 0); k < end && k + SIX <= to; k++) {
      let [rare, full, el, ok] = [0, 0, false, true];
      for (let j = k; ok && j < k + SIX; j++) {
        const { w, gap, stop, hole, shy } = words[j];
        const x = j === k && stop ? low(w) : w;                                        // « Les », « Dans » en tête de phrase
        const small = EMPTY.has(x) || EMPTY.has(low(w));
        const cut = ELIDED.test(x);
        ok = !shy && (cut || PLAIN_WORD.test(x)) && (x === w || small) && (j === k || (!stop && !hole && /^(?:,?\s+|['-])$/.test(gap)));
        if (cut || gap === '\'') el = true;
        if (!small && !cut) { rare += Math.min(w.length, 12) / 8 / Math.sqrt(often.get(low(w)) || 1); full += w.length > 2 ? 1 : 0; }
      }
      if (!ok) continue;
      el = el || (!!words[k + SIX] && words[k + SIX].gap === '\'');
      rare *= (el ? 0.6 : 1) * FULL[full] / Math.max(1, full);                         // sans apostrophe, les trois services le comprennent
      if (!rare || (best && rare <= best.rare)) continue;
      const [a, z1] = [words[k], words[k + SIX - 1]];
      const text = words.slice(k, k + SIX).map(x => low(x.w)).join(' ');
      if (COMMON.test(text) || (stock.get(`${a.t} ${a.i}`) || []).some(h => h.a < z1.b && h.b > a.a)) continue;
      best = { k, text, el, rare };
    }
    if (best) out.push({ k: best.k, text: best.text, el: best.el });
  }
  return out;
}

/* ------------------------------------------------------------
   CE QUI A DÉJÀ ÉTÉ CHERCHÉ
   memory : { seen: { empreinte d'un morceau: [jour, services] }, docs: { adresse: [service, titre, auteurs, année] },
              found: [{ u, n, of, a: [[place, empreinte]] , d }] }. Des nombres et des références, jamais une phrase.
------------------------------------------------------------ */
const MONTH = 30;                 // jours : au-delà, de nouveaux documents ont paru
const KEEP = 400;                 // passages retenus, au plus
const today = now => Math.floor((now || Date.now()) / 864e5);
const FAR = 'Wikipédia, de loin';  // une première lecture, un extrait sur trois ou quatre
const SHARE = 0.3;                // … et ce qu'elle compte dans l'avancée
const bit = name => (name === FAR ? 8 : 1 << SERVICES.indexOf(name));
export const nothingYet = () => ({ seen: {}, docs: {}, found: [] });
/** Une mémoire lue sur l'appareil, remise d'aplomb et débarrassée de ce qui est trop vieux. */
export function remember(raw, now) {
  const out = nothingYet();
  if (!raw || typeof raw !== 'object') return out;
  const old = today(now) - MONTH;
  for (const [k, v] of Object.entries(raw.seen || {})) if (Array.isArray(v) && v[0] > old) out.seen[k] = [Number(v[0]) || 0, Number(v[1]) || 0];
  for (const f of Array.isArray(raw.found) ? raw.found : []) {
    if (!f || !(f.d > old) || !Array.isArray(f.a) || !Array.isArray((raw.docs || {})[f.u])) continue;
    out.found.push(f);
    out.docs[f.u] = raw.docs[f.u];
  }
  out.found = out.found.slice(-KEEP);
  return out;
}
const done = (memory, piece, name) => { const x = memory.seen[piece.print.toString(36)]; return !!x && !!(x[1] & bit(name)); };
/** Ce qui reste à chercher : { pieces, probes, words, days } ; days : depuis quand le reste est cherché (0 : aujourd'hui), null si rien ne l'est. */
export function leftIn(book, memory, services = SERVICES, now) {
  const pieces = book.pieces.filter(p => p.probes.length && services.some(s => !done(memory, p, s)));
  const seen = book.pieces.map(p => memory.seen[p.print.toString(36)]).filter(Boolean);
  return { pieces: pieces.length, probes: pieces.reduce((n, p) => n + p.probes.length, 0), words: pieces.reduce((n, p) => n + p.to - p.from, 0), days: seen.length ? today(now) - Math.min(...seen.map(x => x[0])) : null };
}

/** Un passage se reconnaît à des suites de cinq mots prises de place en place : il se retrouve même si le texte a changé autour, ou un peu dedans. */
const FIVE = 5;
const printAt = (words, k) => sentencePrint(words.slice(k, k + FIVE).map(x => x.w).join(' '));
function anchors(words, from, to) {
  const last = to - from - FIVE;
  const step = Math.max(8, last / 11);
  const out = [];
  for (let x = 0; x < last - 3; x += step) out.push(Math.round(x));
  out.push(Math.max(0, last));
  return out.map(x => [x, printAt(words, from + x)]);
}

/* ------------------------------------------------------------
   LES DEMANDES
   Sans clé, sans cookie, et sans dire de quelle page l'on vient. Chaque service a son rythme, et sait faire attendre.
------------------------------------------------------------ */
const HAL = 'https://api.archives-ouvertes.fr/search/';
const WIKI = lang => `https://${lang}.wikipedia.org/w/api.php?origin=*`;
const ALEX = 'https://api.openalex.org/works';
const PACE = { HAL: 300, 'Wikipédia': 350, OpenAlex: 1050 };       // entre deux demandes, en millièmes de seconde
const SLOW = 30000;
const LONGEST = 90;               // secondes : un service qui demande d'attendre davantage a fini pour aujourd'hui
const TURNS = 4;                  // refus de suite avant de le laisser tranquille
const PATIENCE = 240;             // secondes d'attente en tout, pour un même service
const ENOUGH = 70;                // recherches dans OpenAlex, au plus : il en permet cent par jour et par réseau
const [PAIRS, MOSTLY] = [16, 35]; // paires d'extraits par recherche (davantage, et il répond sans avoir tout regardé) ; recherches pour parcourir le texte, le reste sert à resserrer

/** « Stop » : la personne a touché Pause ou Arrêter. */
const over = signal => { if (signal && signal.aborted) throw new DOMException('stop', 'AbortError'); };
const pause = (ms, signal) => new Promise((ok, no) => {
  if (signal && signal.aborted) { no(new DOMException('stop', 'AbortError')); return; }
  const stop = () => { clearTimeout(t); no(new DOMException('stop', 'AbortError')); };
  const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', stop); ok(); }, ms);
  if (signal) signal.addEventListener('abort', stop, { once: true });
});

async function ask(net, url, body) {
  over(net.signal);
  const one = new AbortController();
  const stop = () => one.abort();
  if (net.signal) net.signal.addEventListener('abort', stop);
  const late = setTimeout(stop, SLOW);
  try {
    const r = await net.fetch(url, { method: body ? 'POST' : 'GET', ...(body ? { body: new URLSearchParams(body) } : {}), signal: one.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (r.status === 429 || r.status === 503) throw Object.assign(new Error('plus tard'), { later: Number(r.headers.get('retry-after')) || -1 });
    if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { cut: r.status >= 500 });      // une panne, souvent d'un instant
    const got = await r.json();
    if (got.error) throw new Error(String(got.error.msg || got.error.info || got.error).slice(0, 120));
    return got;
  } finally {
    clearTimeout(late);
    if (net.signal) net.signal.removeEventListener('abort', stop);
  }
}

const size = s => new URLSearchParams([['', s]]).toString().length;
const text1 = v => String((Array.isArray(v) ? v[0] : v) || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
const httpsOnly = u => (/^https:\/\//.test(String(u || '')) ? String(u) : '');
const names = all => { const by = all.filter(Boolean).map(text1); return by.length > 2 ? `${by[0]} et autres` : by.join(' et '); };

/* --- HAL --- */
const ROOM = 6800;                // octets : HAL refuse une demande de plus de huit mille
const [Q, F] = [16, 40];          // ce qu'ajoute chaque recherche à la question et à la réponse demandée
const HALF = 45;
const MANYDOCS = 300;             // documents rendus par paquet, au plus ; au-delà, une suite de mots courante cache les autres
/** Le texte des documents, et le résumé de ceux qui n'ont pas de fichier. Pour chaque recherche k, les documents disent si elle s'y trouve : f0, f1… */
async function halDocs(net, all, { rows = MANYDOCS, only = null, more = '' } = {}) {
  const { response } = await ask(net, HAL, [['q', `{!bool ${all.map((x, k) => `should=$a${k}`).join(' ')}}`], ['qf', 'fulltext_t abstract_t'], ['rows', String(rows)], ['wt', 'json'],
    ...(only ? [['fq', `docid:(${only.join(' OR ')})`]] : []), ['fl', `docid,producedDateY_i${more},${all.map((x, k) => `f${k}:exists(query($a${k}))`).join(',')}`], ...all.map((x, k) => [`a${k}`, `{!dismax}"${x}"`])]);
  return Object.assign((response && response.docs) || [], { all: (response && response.numFound) || 0 });
}
/** Des paquets qui tiennent dans une demande ; cost(x) : ses octets. */
function packs(list, cost, room, most = Infinity) {
  const out = [];
  let [now, used, count] = [null, 0, 0];
  for (const x of list) {
    const [n, c] = cost(x);
    if (!now || used + n > room || count + c > most) { out.push(now = []); [used, count] = [0, 0]; }
    now.push(x); used += n; count += c;
  }
  return out;
}
const halCost = text => size(text) + Q + F + 26;

/* --- Ce qui est retrouvé dans un document, mot par mot --- */
const GAP = 25;                   // mots sans réponse à l'intérieur d'un passage, au plus : des mots changés, une césure, un pied de page
const UNSAID = 10;                // mots de suite que l'on n'a pas demandés, au plus, pour les croire de ce passage : « Vasseur, Lemoine et Roy (2014) »
const EVERYONE = 10;              // un extrait que tant de documents ont est l'expression de tout le monde
const MANY = 4;                   // les mêmes mots dans tant de documents : une formule, l'article d'une loi, un remerciement
const [FEW, HOLED, MUCH] = [20, 25, 60];     // mots retrouvés pour en parler : presque tous d'affilée ; avec des trous ; dans plusieurs documents
const SAY = 7;                    // … et parmi eux, assez de mots pleins : dans HAL, une rencontre par hasard n'en a jamais plus de quatre ou cinq
const SOME = 8;                   // documents regardés de près pour un même extrait, au plus

/** De quoi en parler ? Sinon c'est une formule, un titre, l'article d'une loi suivi de noms d'institutions. */
const enough = ({ from, to, n, sure = n, many, says, named }) => says >= SAY && (many >= MANY ? sure - named >= MUCH : sure >= (n * 4 >= (to - from) * 3 ? FEW : HOLED));
/**
 * Des mots retrouvés (leurs rangs), en passages : [{ from, to, n, sure }]. sure : ceux-là ; n : avec les noms et les nombres qu'ils
 * entourent, que l'on n'a pas demandés (asked : les rangs de ce qui l'a été).
 */
function runsOf(at, asked) {
  const out = [];
  let now = null;
  for (const k of [...at].sort((x, y) => x - y)) {
    if (!now || k - now.to > GAP) { out.push(now = { from: k, to: k + 1, n: 1, sure: 1 }); continue; }
    let hole = k - now.to;
    for (let j = now.to; j < k; j++) if (hole > UNSAID || asked.has(j)) hole = 0;
    Object.assign(now, { to: k + 1, n: now.n + hole + 1, sure: now.sure + 1 });
  }
  return out;
}
/**
 * Des suites de cinq mots entre deux places d'un même texte, bout à bout : le début de chacune. Aucune n'enjambe une citation ni un
 * mot qui ne part pas ; la dernière recule plutôt que de laisser des mots de côté.
 */
function tilesIn(words, from, to, shift, t) {
  const out = [];
  let a = Math.max(0, from);
  const upTo = b => { let k = a + shift; for (; k + FIVE <= b; k += FIVE) out.push(k); if (k < b && b - a >= FIVE) out.push(b - FIVE); };
  const end = Math.min(to, words.length);
  for (let k = a; k < end; k++) {
    if (words[k].shy || words[k].t !== t) { upTo(k); a = k + 1; } else if (k > a && words[k].hole) { upTo(k); a = k; }
  }
  upTo(end);
  return out;
}

/**
 * Cherche dans les services demandés tout ce qui ne l'a pas encore été.
 *   book     readAll() ; memory : ce que l'on sait déjà, complété à mesure (keep() : le ranger)
 *   net      { fetch, signal, wait, now, lang } ; lang : 'fr' ou 'en', la langue de Wikipédia
 *   step(s)  où l'on en est : s.services[nom] = { done, all, wait, cut, how }, s.found (passages retrouvés cette fois)
 * wait : secondes avant le prochain essai ; cut : il n'a rien répondu, plutôt que demandé d'attendre.
 * how : '' en cours, 'done' tout est cherché, 'part' le service s'est lassé, 'mute' il ne répond pas, 'spent' sa limite du jour est atteinte.
 * Renvoie { services, found, stopped, offline }.
 */
export async function search(book, memory, net, { services = SERVICES, step = () => {}, keep = () => {} } = {}) {
  const { words, pieces } = book;
  const wait = net.wait || pause;
  const out = { services: {}, found: 0, stopped: false, offline: false };
  const day = today(net.now);
  const taken = [];                              // ce qui est retrouvé cette fois : inutile de le chercher encore ailleurs
  const got = passage => {
    const { from, to, n, of = to - from, many = 1, doc } = passage;
    if (!enough({ many, ...weigh(words.slice(from, to)), ...passage })) return;
    const mark = anchors(words, from, to);
    const prints = new Set(mark.map(x => x[1]));
    memory.docs[doc.url] = [doc.service, doc.title, doc.by, doc.year];
    // Le même passage, cherché de nouveau, ou écrit deux fois : le plus long des deux
    const same = memory.found.find(f => f.u === doc.url && f.a.filter(x => prints.has(x[1])).length * 2 >= Math.min(f.a.length, mark.length));
    if (same && same.n > n) same.d = day;
    else memory.found = memory.found.filter(f => f !== same).concat({ u: doc.url, n, of, a: mark, d: day }).slice(-KEEP);
    taken.push({ from, to, url: doc.url });
    out.found++;
  };
  const mark = (all, name, as = name) => {
    for (const p of all) { const k = p.print.toString(36); const x = memory.seen[k] || [day, 0]; memory.seen[k] = [day, (x[0] === day || x[0] > day - MONTH ? x[1] : 0) | bit(as)]; }
    out.services[name].done += all.length * (as !== name ? SHARE : name === 'Wikipédia' ? 1 - SHARE : 1);
    keep();
    step(out);
  };
  let alive = false;                             // un service a répondu : la connexion est bonne
  /** Une demande, à son tour. Refusée parce qu'il y en a trop, elle attend ce que le service demande, puis on ralentit. */
  const turn = async (name, run, quick = false) => {
    const me = out.services[name];
    const early = (me.last || 0) + (quick ? me.pace / 5 : me.pace) - Date.now();
    if (early > 0 && me.last) await wait(early, net.signal);
    for (let n = 1; ; n++) {
      over(net.signal);
      me.last = Date.now();
      try { const got = await run(); me.known = alive = true; return got; } catch (e) {
        over(net.signal);
        const cut = !!e.cut || e.name === 'TypeError' || e.name === 'AbortError';       // pas de réponse du tout
        if (!cut) me.known = alive = true;
        // Ce qu'il demande ; refusée encore, de plus en plus. Un refus de Wikipédia sur trois arrive sans ses en-têtes : la page n'y voit qu'une réponse perdue
        const secs = cut ? (n > 1 ? 12 * n : 4) : e.later > 0 ? Math.max(e.later + 1, n > 1 ? 12 * n : 0) : 12 * n;
        if ((!cut && !e.later) || n >= (me.known || (alive && name === 'Wikipédia') ? TURNS : 2) || secs > LONGEST || (me.idle += secs) > PATIENCE) throw Object.assign(e, { cut });
        if (!cut) me.pace = Math.min(me.pace * 1.6, 3000);
        me.wait = secs; me.cut = cut; step(out);
        await wait(secs * 1000, net.signal);
        me.wait = 0; step(out);
      }
    }
  };

  /** Les demandes d'un service, l'une après l'autre. items : [{ of: [morceaux], … }] ; un morceau est cherché quand tous ses extraits le sont. */
  const through = async (name, todo, groups, run, as = name) => {
    const left = new Map(todo.map(p => [p, 0]));
    for (const x of groups.flat()) for (const p of x.of) left.set(p, left.get(p) + 1);
    const none = todo.filter(p => !left.get(p));                                        // rien ici que ce service comprenne
    if (none.length) mark(none, name, as);
    for (const group of groups) {
      await run(group);
      const ready = [];
      for (const x of group) for (const p of x.of) { left.set(p, left.get(p) - 1); if (!left.get(p)) ready.push(p); }
      if (ready.length) mark(ready, name, as);
    }
  };

  /* --- HAL : par paquets, puis on resserre --- */
  const hal = (todo, name) => through(name, todo, packs(todo.flatMap(p => p.probes.map(q => ({ ...q, of: [p] }))), q => [halCost(q.text), 1], ROOM, HALF), async group => {
    let all = group;
    let docs = await turn(name, () => halDocs(net, all.map(q => q.text)));
    if (docs.all > docs.length) {                                                       // sans les suites que tout le monde écrit
      const rare = all.filter((q, k) => docs.filter(d => d[`f${k}`]).length <= EVERYONE);
      if (rare.length && rare.length < all.length) { all = rare; docs = await turn(name, () => halDocs(net, all.map(q => q.text))); }
    }
    const hits = all.map((q, k) => ({ k: q.k, docs: docs.filter(d => d[`f${k}`]) })).filter(h => h.docs.length);
    for (const p of await tighten(hits, name)) got(p);
  });
  /** Les mots d'alentour, cinq par cinq, dans les documents qui ont répondu : où l'emprunt commence, où il finit, et si c'en est un. */
  const tighten = async (hits, name) => {
    const where = new Map();
    for (const h of hits) for (const { docid } of h.docs) { if (!where.has(docid)) where.set(docid, []); where.get(docid).push(h.k); }
    const near = (d, k) => where.get(d.docid).filter(x => Math.abs(x - k) <= 120).length;
    const spots = [];                                                                   // { from, to, docs : ses documents, et les mots que chacun a, many : combien ont l'extrait }
    for (const h of hits) {
      const rank = h.docs.map(d => ({ d, n: near(d, h.k) })).sort((x, y) => y.n - x.n || (x.d.producedDateY_i || 9999) - (y.d.producedDateY_i || 9999));
      if (rank[0].n < 2 && rank.length > EVERYONE) continue;
      const docs = rank.filter(x => x.n >= Math.min(2, rank[0].n)).slice(0, SOME).map(x => x.d.docid);
      const last = spots[spots.length - 1];
      if (last && h.k - last.to <= 120 && words[h.k].t === words[last.from].t && docs.some(d => last.docs.has(d))) { last.to = h.k + SIX; last.many = Math.min(last.many, h.docs.length); } else spots.push({ from: h.k, to: h.k + SIX, docs: new Map(), many: h.docs.length, tried: new Set(), asked: new Set() });
      const s = spots[spots.length - 1];
      for (const d of docs) if (!s.docs.has(d)) s.docs.set(d, new Set());
    }
    const has = (s, d, k, n) => { const at = s.docs.get(d); if (at) for (let j = 0; j < n; j++) at.add(k + j); };
    for (const s of spots) for (const h of hits) if (h.k >= s.from && h.k < s.to) { for (let j = 0; j < SIX; j++) s.asked.add(h.k + j); for (const { docid } of h.docs) has(s, docid, h.k, SIX); }
    const about = new Map();
    /** Des suites de cinq mots, bout à bout à partir de ce décalage, cherchées dans les seuls documents de l'endroit. */
    const sift = async (some, shift) => {
      const tiles = some.flatMap(s => tilesIn(words, s.from - 8 * FIVE, s.to + 8 * FIVE, shift, words[s.from].t).filter(k => !s.tried.has(k)).map(k => ({ s, k, text: words.slice(k, k + FIVE).map(x => low(x.w)).join(' ') })));
      for (const { s, k } of tiles) { s.tried.add(k); for (let j = 0; j < FIVE; j++) s.asked.add(k + j); }
      for (const group of packs(tiles, x => [halCost(x.text), 1], ROOM - 900, HALF)) {
        const only = [...new Set(group.flatMap(x => [...x.s.docs.keys()]))];
        const docs = await turn(name, () => halDocs(net, group.map(x => x.text), { rows: only.length, only, more: ',uri_s,title_s,authFullName_s' }));
        for (const d of docs) about.set(d.docid, d);
        group.forEach(({ s, k }, i) => { for (const d of docs) if (d[`f${i}`]) has(s, d.docid, k, FIVE); });
      }
    };
    const passages = s => [...s.docs].flatMap(([id, at]) => {
      const d = about.get(id);
      if (!d || !httpsOnly(d.uri_s)) return [];
      return runsOf(at, s.asked).map(r => {
        const [from, to] = edges(words, r.from, r.to);
        const peers = [...s.docs.values()].filter(x => [...x].filter(k => k >= r.from && k < r.to).length * 2 >= r.sure).length;   // ceux qui ont au moins la moitié de ces mots
        return { from, to, n: r.to - r.from === r.n ? to - from : r.n, sure: r.sure, many: Math.min(s.many, peers), ...weigh(words.slice(r.from, r.to).filter((_, j) => at.has(r.from + j))), doc: { service: 'HAL', title: text1(d.title_s) || 'Document sans titre', by: names([].concat(d.authFullName_s || [])), year: Number(d.producedDateY_i) || 0, url: httpsOnly(d.uri_s) } };
      }).filter(p => p.n * (p.n < 2 * FEW ? 3 : 4) >= p.to - p.from);
    });
    await sift(spots, 0);
    // Plus que l'extrait, mais trop peu pour en parler : on regarde entre deux suites. Un emprunt très retouché s'y montre, une rencontre par hasard non
    const unsure = spots.filter(s => [...s.docs.values()].some(at => at.size >= 2 * FIVE) && !passages(s).some(enough));
    if (unsure.length) await sift(unsure, 2);
    return bestOf(spots.flatMap(passages));
  };

  /* --- Wikipédia : l'article retrouvé est comparé ici, à tout le texte --- */
  const small = words.map((x, k) => ({ ...wordsOf(x.w)[0], k })).filter(x => x.w);
  const wiki = async (todo, name) => {
    const api = WIKI(net.lang || 'fr');
    const read = new Set();                      // les articles déjà comparés
    // Un extrait sur trois ou quatre d'abord, sur tout le texte : si le service se lasse avant la fin, un paragraphe recopié a déjà été vu
    const hop = words.length > LONG ? 3 : 4;
    const items = todo.flatMap(p => p.probes.filter(q => !q.el).map((q, i, all) => ({ k: q.k, q: `"${shorter(q.text)}"`, of: [p], far: i % hop === (all.length > 1 ? 1 : 0) })));
    const rough = todo.filter(p => !done(memory, p, FAR));
    const pack = list => packs(list, x => [x.q.length + 4, 1], 294);
    const known = new Map();
    /** Un petit passage dont les mots sont dans trois articles, ou davantage : le titre d'une loi, une devise. */
    const stock = async ({ from, to }) => {
      let [run, best] = [[], []];                // la plus longue suite sans apostrophe : « l'égard » y est un seul mot
      for (let k = from; k < to; k++) {
        const x = low(words[k].w);
        if (words[k].shy || ELIDED.test(x) || words[k].gap === '\'') { run = []; continue; }
        run = words[k].hole ? [x] : [...run, x];
        if (run.length > best.length) best = run;
      }
      const what = best.slice(0, 12).join(' ');
      if (best.length < SIX) return false;
      if (!known.has(what)) known.set(what, ((await turn(name, () => ask(net, api, { action: 'query', list: 'search', srsearch: `"${what}"`, srlimit: '1', srprop: '', format: 'json', formatversion: '2' }))).query || {}).searchinfo || {});
      return known.get(what).totalhits > 2;
    };
    const look = async group => {
      const { query } = await turn(name, () => ask(net, api, { action: 'query', list: 'search', srsearch: group.map(x => x.q).join(' OR '), srlimit: '10', srprop: 'snippet', format: 'json', formatversion: '2' }));
      const here = small.filter(x => x.k >= group[0].k - EVERY && x.k < group[group.length - 1].k + EVERY + SIX);
      for (const { title, snippet } of (query && query.search) || []) {
        if (read.has(title) || longest(here, wordsOf(decode(text1(snippet)))) <= SIX) continue;              // la suite cherchée, et un mot de plus par hasard
        read.add(title);
        const page = await turn(name, () => ask(net, api, { action: 'query', prop: 'extracts', explaintext: '1', redirects: '1', titles: title, format: 'json', formatversion: '2' }));
        const text = (((page.query || {}).pages || [])[0] || {}).extract || '';
        const doc = { service: 'Wikipédia', title: text1(title), by: '', year: 0, url: `https://${net.lang || 'fr'}.wikipedia.org/wiki/${encodeURIComponent(text1(title).replace(/ /g, '_'))}` };
        for (const { from, to, n } of alike(small, bookOf(title, [text]))) for (const p of split(words, small[from].k, small[to - 1].k + 1)) {
          const own = Math.min(p.to - p.from, n < to - from ? Math.round(n * (p.to - p.from) / (to - from)) : p.to - p.from);
          got({ ...p, n: own, many: own - weigh(words.slice(p.from, p.to)).named < MUCH && await stock(p) ? MANY : 1, doc });
        }
      }
    };
    await through(name, rough, pack(items.filter(x => x.far && rough.includes(x.of[0]))), look, FAR);
    await through(name, todo, pack(items.filter(x => !x.far)), look);
  };

  /* --- OpenAlex : deux extraits voisins ensemble. Il dit quel document les a, pas où : on cherche l'endroit en coupant en deux --- */
  const alex = (todo, name) => {
    let asks = 0;
    const find = async (what, quick, only) => {
      if (asks++ >= ENOUGH) throw new Error('assez pour cette fois');
      const { results, meta } = await turn(name, () => ask(net, `${ALEX}?${new URLSearchParams({ filter: `${only ? `openalex_id:${only},` : ''}fulltext.search.exact:${what}`, select: 'id', 'per-page': '5' })}`), quick);
      return Object.assign((results || []).map(x => String(x.id).split('/').pop()), { late: !!(meta && meta.timed_out) });
    };
    const q = todo.flatMap(p => p.probes.filter(x => !x.el).map(x => ({ ...x, p })));
    const close = (x, y) => !!x && !!y && words[x.k].t === words[y.k].t && Math.abs(x.k - y.k) <= 3 * EVERY;
    const pairs = [];
    const hop = Math.max(2, Math.ceil(q.length / (PAIRS * MOSTLY)));                    // un long texte : des paires plus espacées, pour rester dans ce qu'il permet
    for (let i = 0; i + 1 < q.length;) { if (!close(q[i], q[i + 1])) { i++; continue; } pairs.push({ i, text: `("${q[i].text}" AND "${q[i + 1].text}")`, of: [...new Set([q[i].p, q[i + 1].p])] }); i += hop; }
    return through(name, todo, packs(pairs, x => [size(x.text) + 6, 1], 7400, PAIRS), async group => {
      const left = group.filter(({ i }) => !taken.some(y => y.from < q[i + 1].k + SIX && y.to > q[i].k));    // HAL ou Wikipédia l'a déjà
      /** Les documents qui ont l'une de ces paires. Il répond au bout de cinq secondes sans avoir tout regardé (late) : en deux fois, alors. */
      const any = async (some, id) => {
        const ids = await find(some.map(x => x.text).join(' OR '), some.length < 2, id);
        if (!ids.late || some.length < 2 || (id && ids.length)) return ids;
        const half = some.length >> 1;
        return [...new Set([...await any(some.slice(0, half), id), ...await any(some.slice(half), id)])];
      };
      for (const id of (left.length ? await any(left) : []).slice(0, 3)) {
        const has = async some => (await any(some, id)).length > 0;
        /** Jusqu'où va le passage, de ce côté, et en combien de pas : l'extrait du bord, avec un autre plus loin, puis deux fois plus loin… */
        const reach = async (i, way) => {
          let [far, steps] = [0, 0];
          for (let d = 1; ; d *= 2) {
            const some = [q[i + way * d], q[i + way * (d + 1)]].filter((x, k) => x && words[x.k].t === words[q[i].k].t && Math.abs(x.k - q[i].k) <= 3 * EVERY * (d + k));
            if (!some.length || !(await find(`"${q[i].text}" AND ${some.length > 1 ? `("${some[0].text}" OR "${some[1].text}")` : `"${some[0].text}"`}`, true, id)).length) return [i + way * far, steps];
            [far, steps] = [d, steps + 1];
          }
        };
        const spans = [];
        for (let from = 0; from < left.length;) {
          if (from && !(await has(left.slice(from)))) break;
          let [a, b] = [from, left.length - 1];                                           // le premier qui soit de ce document
          while (a < b) { const m = (a + b) >> 1; if (await has(left.slice(a, m + 1))) b = m; else a = m + 1; }
          const [[first, x], [last, y]] = [await reach(left[a].i, -1), await reach(left[a].i + 1, 1)];
          // Tous ses extraits y sont-ils ? Sinon, on ne compte que ceux dont on est sûr. Et combien de documents ont les mêmes mots ?
          const all = q.slice(first, last + 1).map(z => `"${z.text}"`);
          const full = all.length < 3 || (await find(all.join(' AND '), true, id)).length > 0;
          spans.push({ from: q[first].k, to: q[last].k + SIX, n: full ? Infinity : SIX * (2 + x + y), many: (await find(left[a].text, true)).length });
          while (from < left.length && left[from].i <= last) from++;
        }
        const [d] = (await turn(name, () => ask(net, `${ALEX}?${new URLSearchParams({ filter: `openalex_id:${id}`, select: 'id,display_name,publication_year,authorships,doi,primary_location' })}`), true)).results || [];
        const url = d && (httpsOnly((d.primary_location || {}).landing_page_url) || httpsOnly(d.doi) || httpsOnly(d.id));
        if (!url) continue;
        const doc = { service: 'OpenAlex', title: text1(d.display_name) || 'Document sans titre', by: names((d.authorships || []).map(x => (x.author || {}).display_name)), year: Number(d.publication_year) || 0, url };
        for (const s of spans) { const [from, to] = edges(words, s.from, s.to); got({ from, to, n: Math.min(s.n, to - from), many: s.many, doc }); }
      }
    });
  };

  const run = { HAL: hal, 'Wikipédia': wiki, OpenAlex: alex };
  const one = async name => {
    const all = pieces.filter(p => p.probes.length);
    const todo = all.filter(p => !done(memory, p, name));
    const me = out.services[name];
    me.done = all.length - todo.length + (name === 'Wikipédia' ? SHARE * todo.filter(p => done(memory, p, FAR)).length : 0); me.all = all.length;
    step(out);
    try { await run[name](todo, name); me.how = 'done'; me.done = me.all; } catch (e) {
      if (net.signal && net.signal.aborted) throw e;
      me.how = e.later > LONGEST ? 'spent' : e.cut ? 'mute' : 'part';
      console.warn(`Recherche en ligne, ${name} :`, e.message);
    }
    me.wait = 0;
    step(out);
  };
  for (const name of services) out.services[name] = { done: 0, all: 0, wait: 0, cut: false, how: '', pace: PACE[name], idle: 0, known: false };
  // OpenAlex passe après HAL : ce que l'un a trouvé, l'autre l'a presque toujours aussi
  const first = services.filter(s => s !== 'OpenAlex').map(one);
  const later = services.includes('OpenAlex') ? [(first[0] || Promise.resolve()).then(() => one('OpenAlex'))] : [];
  const ends = await Promise.allSettled([...first, ...later]);
  const bad = ends.find(x => x.status === 'rejected');
  if (bad && bad.reason.name !== 'AbortError') throw bad.reason;
  out.stopped = !!bad;
  out.offline = !bad && services.every(s => out.services[s].how === 'mute' && !out.services[s].done);
  keep();
  return out;
}

/** Le même passage dans plusieurs documents : celui qui en a le plus, sinon le plus ancien, qui est sans doute l'original. */
function bestOf(all) {
  const out = [];
  for (const p of all.sort((x, y) => y.n - x.n)) {
    const same = out.find(x => x.from < p.to && x.to > p.from);
    if (!same) out.push(p);
    else if (p.n * 10 >= same.n * 9 && (p.doc.year || 9999) < (same.doc.year || 9999) && p.from >= same.from - FIVE && p.to <= same.to + FIVE) Object.assign(same, { doc: p.doc });
  }
  return out.sort((x, y) => x.from - y.from);
}
/**
 * Un passage commence et finit avec ses phrases, à quelques mots près : on va jusqu'au bout de celle qui est presque entière ; un ou
 * deux mots de la voisine (« Les », « Il est ») ne sont là que par hasard.
 */
function edges(words, from, to) {
  const same = k => !!words[k] && words[k].t === words[from].t;
  const stray = way => { for (let d = 1; d <= 3; d++) { const k = way > 0 ? from + d : to - d; if (words[k] && words[k].stop && to - from - d >= RUN) return d; } return 0; };
  if (!words[from].stop) {
    const off = stray(1);
    if (off) from += off; else for (let d = 1; d < FIVE && same(from - d) && !words[from - d + 1].hole; d++) if (words[from - d].stop) { from -= d; break; }
  }
  const off = stray(-1);
  if (off) return [from, to - off];
  for (let d = 0; d < FIVE; d++) { if (!same(to + d) || words[to + d].stop) return [from, to + d]; if (words[to + d].hole) break; }
  return [from, Math.min(to, words.length)];
}
/** Un passage ne va pas d'un texte à l'autre. */
function split(words, from, to) {
  const out = [];
  for (let k = from; k < to; k++) { if (k === from || words[k].t !== words[k - 1].t) out.push({ from: k, to: k + 1 }); else out[out.length - 1].to = k + 1; }
  return out.filter(p => p.to - p.from >= RUN);
}
/** Les mots qui disent quelque chose : ni petits mots, ni noms propres. */
const weigh = own => ({ says: saying(own), named: own.filter(x => x.name).length });
const saying = own => own.filter(x => x.w.length > 3 && !x.name && /^\p{Ll}/u.test(x.w) && !EMPTY.has(x.w)).length;
/** La plus longue suite de mots commune à deux petits textes. */
function longest(mine, theirs) {
  let best = 0;
  let row = new Array(theirs.length + 1).fill(0);
  for (const { w } of mine) {
    const next = new Array(theirs.length + 1).fill(0);
    for (let j = 0; j < theirs.length; j++) if (theirs[j].w === w) { next[j + 1] = row[j] + 1; if (next[j + 1] > best) best = next[j + 1]; }
    row = next;
  }
  return best;
}
/** Cinq des six mots : Wikipédia est plus petite que HAL, une suite plus courte y suffit, et résiste mieux aux mots changés. */
const shorter = text => { const w = text.split(' '); return (EMPTY.has(w[0]) || (!EMPTY.has(w[w.length - 1]) && w[0].length < w[w.length - 1].length) ? w.slice(1) : w.slice(0, -1)).join(' '); };
const decode = s => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, '\'').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');

/* ------------------------------------------------------------
   CE QUE L'ON EN DIT
------------------------------------------------------------ */
/**
 * Les passages retrouvés, en remarques, dans le texte tel qu'il est maintenant. Celui qui a ses guillemets et sa source n'est plus
 * signalé ; ni celui que l'on garde (kept), ni ce qui vient d'un document écarté (mute : « doc: » et son adresse). found : ses mots.
 */
export function published(blocks, memory, { kept = new Set(), muted = new Set(), cited = citedIn(blocks) } = {}) {
  if (!memory.found.length) return [];
  const { words } = readWords(blocks);
  const at = new Map();
  for (let k = 0; k + FIVE <= words.length; k++) { const p = printAt(words, k); if (at.has(p)) at.get(p).push(k); else at.set(p, [k]); }
  const spots = [];
  for (const f of memory.found) {
    if (muted.has(`doc:${f.u}`) || f.a.filter(x => kept.has(x[1])).length * 2 > f.a.length) continue;
    // Les suites de cinq mots retrouvées, à leur place les unes par rapport aux autres
    let seen = f.a.flatMap(([x, p]) => (at.get(p) || []).map(k => ({ x, k, base: k - x })));
    for (;;) {                                                                          // plusieurs fois, si le passage est écrit deux fois
      let best = [];
      for (const { base } of seen) { const near = seen.filter(y => Math.abs(y.base - base) <= 12); if (near.length > best.length) best = near; }
      if (!best.length || best.length * 5 < f.a.length * 2) break;
      const [from, to] = [Math.min(...best.map(y => y.k)), Math.max(...best.map(y => y.k)) + FIVE];
      spots.push({ from, to, n: Math.min(to - from, f.n < f.of ? Math.round(f.n * (to - from) / f.of) : to - from), u: f.u, a: f.a.map(x => x[1]) });
      seen = seen.filter(y => !best.includes(y));
    }
  }
  spots.sort((x, y) => x.from - y.from || y.to - x.to);
  const whole = [];
  for (const s of spots) {                                                             // la suite du même emprunt
    const last = whole.find(x => x.u === s.u && s.from <= x.to + 12 && s.to > x.from - 12);
    if (last) { const to = Math.max(last.to, s.to); last.n = Math.min(to - last.from, last.n + s.n - Math.max(0, Math.min(last.to, s.to) - s.from)); last.to = to; last.a.push(...s.a); } else whole.push({ ...s, a: s.a.slice() });
  }
  const out = [];
  for (const s of whole.sort((x, y) => y.n - x.n)) {                                    // le même passage, trouvé à plusieurs endroits
    const same = out.find(x => Math.min(x.to, s.to) - Math.max(x.from, s.from) > (s.to - s.from) / 2);
    if (same) { if (s.u !== same.u) same.also.add(s.u); } else out.push({ ...s, also: new Set() });
  }
  return out.sort((x, y) => x.from - y.from).map(s => {
    const [service, title, by, year] = memory.docs[s.u];
    let marks = [];                                                                    // paragraphe par paragraphe : chacun a, ou non, ses guillemets et sa source
    for (let k = s.from; k < s.to; k++) { const { i, a, b } = words[k]; const m = marks[marks.length - 1]; if (m && m[0] === i) { m[2] = b; m[3]++; } else marks.push([i, a, b, 1]); }
    const inside = ([i, a, b]) => cited.find(q => q.i <= i && q.to >= i && (q.long || (q.a <= a && q.b >= b)));
    marks = marks.filter(m => !(inside(m) || {}).sourced);
    const bare = marks.filter(m => !inside(m));
    if (bare.length) marks = bare;
    const of = marks.reduce((n, m) => n + m[3], 0);
    if (!of) return null;
    const [first, last] = [marks[0], marks[marks.length - 1]];
    const quote = bare.length ? null : inside(last);
    const found = Math.max(1, Math.round(s.n * of / (s.to - s.from)));
    const who = [by, year || ''].filter(Boolean).join(', ');
    return {
      kind: 'web', from: [first[0], first[1]], to: [last[0], last[2]], marks: marks.map(m => m.slice(0, 3)), url: s.u, found, keep: [...new Set(s.a)], mute: [`doc:${s.u}`],
      put: quote ? [quote.to, quote.long ? blocks[quote.to].text.trimEnd().length : quote.b] : null,
      note: `${[by, `« ${title} »`, service === 'Wikipédia' ? service : year || '', s.u].filter(Boolean).join(', ')}.`,
      title: quote ? 'Citation sans source' : 'Passage retrouvé',
      why: `${found * 20 < of * 19 ? `${found} de ces ${of} mots` : `Ces ${of} mots`} sont aussi dans ${quoted(title)}${who ? `, ${who}` : ''} (${service})${s.also.size ? `, et dans ${s.also.size > 1 ? `${s.also.size} autres documents` : 'un autre document'}` : ''}.`,
      tip: quote ? 'Ajoutez la source juste après.' : 'Repris ? Mettez-le entre guillemets, avec sa source.',
    };
  }).filter(Boolean);
}
/** Les mots d'un seul texte, citations comprises : un passage retrouvé peut avoir reçu ses guillemets depuis. */
function readWords(blocks) {
  const words = [];
  blocks.forEach(({ text, kind }, i) => {
    if (kind !== 'p' && kind !== 'q') return;
    for (const m of plain(text).matchAll(/[\p{L}\p{N}\p{M}]+/gu)) words.push({ w: m[0], i, a: m.index, b: m.index + m[0].length });
  });
  return { words };
}
