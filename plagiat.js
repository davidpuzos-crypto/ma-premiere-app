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
     HAL           les extraits par paquets, puis, dans les seuls documents retrouvés, les mots d'alentour cinq par cinq, de plus en
                   plus loin tant que le bord répond : on sait où l'emprunt commence et finit (HAL ne donne pas le texte de ses
                   documents). Trop peu pour conclure : on relit en décalant de deux mots, et un emprunt très retouché se montre.
                   Deux textes sur le même sujet ont les mêmes expressions : un passage plein de trous ne compte que si la moitié au
                   moins de ce qui est retrouvé est rare dans toute HAL
     Wikipédia     six ou sept suites par demande ; l'article retrouvé est téléchargé et comparé ici, à tout le texte ; un petit
                   passage est cherché une fois encore, pour savoir si plusieurs articles l'ont
     OpenAlex      deux extraits voisins qui doivent se trouver ensemble dans un même document ; on coupe en deux pour savoir où, puis on
                   compte : tous les mots d'entre eux à la fois, sinon par moitiés. Au bout de quelques demandes, on dit « au moins »
   Un serment, un engagement, un article de loi, une définition officielle : tout le monde les recopie. HAL le sait, puisque leurs
   extraits sont dans des dizaines de documents. On le dit à part, sans l'attribuer à personne ni le compter comme retrouvé ; et ce qu'un
   seul document a, juste avant ou juste après, se juge tout seul.

   Ce qui est retenu reste sur l'appareil : les empreintes des morceaux déjà cherchés, celles des passages retrouvés et la référence
   de leur source, jamais le texte. Un morceau inchangé n'est pas cherché deux fois en un mois.

   Ce n'est pas l'analyse d'une université : les livres récents, les sites web et les travaux d'étudiants jamais publiés n'y sont
   pas. Ne rien trouver ne prouve donc rien. Les mesures sont dans le README, « Chercher ce qui est déjà publié ».
============================================================ */
import { low, plain, study } from './relecture.js';
import { alike, besides, bookOf, citedIn, clearly, EMPTY, fold, nearly, quoted, RUN, SOURCED, wordsOf } from './emprunts.js';
import { countWords } from './outline.js';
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
// Un courriel, un compte, une page web. Ce qui leur ressemble (« et/ou », un point sans espace) reste ici aussi : deux mots de moins à chercher
const ADDRESS = /\S*@\S*|(?:[Hh][Tt][Tt][Pp][Ss]?:\/\/|[Ww][Ww][Ww]\.)\S+|\S+\.(?:\p{Ll}{2,}|\p{Lu}{2,})(?![\p{L}\p{N}])\S*|\S*[_/]\S*/gu;

/**
 * Tous les textes donnés, l'un après l'autre : { words, pieces, count } ; count : ses mots, comptés comme dans l'éditeur.
 *   words   [{ w, t, i, a, b, first, hole, stop, gap, name, shy }] : le mot, son texte, son paragraphe et sa place ; ce qui est dans une
 *           citation dont la source est donnée n'y est pas (hole : quelque chose manque juste avant) ; name : dans un nom propre, sans
 *           doute ; shy : ce mot ne part jamais
 *   pieces  [{ from, to, count, print, probes: [{ k, text, el }] }] ; el : une apostrophe s'y trouve, seul HAL la comprend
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
  const count = (a, b) => { let n = 0; for (let k = a; k < b; k++) if (words[k].first || /\s/.test(words[k].gap)) n++; return n; };     // « l'école », « peut-être » : un seul mot
  const close = to => {
    if (to - from >= SHORTEST) pieces.push({ from, to, count: count(from, to), print: sentencePrint(words.slice(from, to).map(x => x.w).join(' ')), probes: probesIn(words, from, to, every, often, stock) });
    from = to;
  };
  words.forEach((x, k) => {
    const n = k - from;
    if (n && (x.t !== words[k - 1].t || (x.first && n >= LEAST) || (x.stop && n >= PIECE) || n >= MOST)) close(k);
  });
  close(words.length);
  return { words, pieces, count: count(0, words.length) };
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
              found: [{ u, n, of, a: [[place, empreinte]], s, h, d, m, l, c }] } ; s : un signe par mot, h : l'empreinte du tout, pour voir
              ce qui a été récrit depuis ; m : plusieurs documents l'ont ; l : il en a au moins n ; c : tout le monde le recopie.
              Des nombres et des références, jamais une phrase.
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
const speaks = (piece, name) => piece.probes.some(q => name === 'HAL' || !q.el);           // a-t-il ici de quoi chercher ?
const done = (memory, piece, name) => { const x = memory.seen[piece.print.toString(36)]; return !!x && !!(x[1] & bit(name)); };
/**
 * Ce qui reste à chercher : { pieces, words, probes, asks, by, days }. probes : combien d'extraits partiraient, à un service au moins ;
 * asks : lesquels ; by : les mots qui restent à chacun, { nom: mots } ; days : depuis quand le reste est cherché (0 : aujourd'hui), null si rien ne l'est.
 */
export function leftIn(book, memory, services = SERVICES, now) {
  const out = { pieces: 0, words: 0, probes: 0, asks: [], by: Object.fromEntries(services.map(s => [s, 0])), days: null };
  for (const p of book.pieces) {
    const late = services.filter(s => speaks(p, s) && !done(memory, p, s));
    if (!late.length) continue;
    out.pieces++;
    out.words += p.count;
    out.asks.push(...(late.includes('HAL') ? p.probes : p.probes.filter(q => !q.el)));
    for (const s of late) out.by[s] += p.count;
  }
  out.probes = out.asks.length;
  const seen = book.pieces.map(p => memory.seen[p.print.toString(36)]).filter(Boolean);
  if (seen.length) out.days = today(now) - Math.min(...seen.map(x => x[0]));
  return out;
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
/** Un signe par mot, parmi soixante-quatre : assez pour voir lesquels ont changé, trop peu pour en deviner un seul. */
const SIGNS = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_';
const signOf = w => SIGNS[sentencePrint(w) % 64];
const printOf = own => sentencePrint(own.map(x => x.w).join(' '));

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
const HALVES = 5;                 // … et pour compter les mots d'un passage, au plus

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
const CROWD = 20;                 // … et dans davantage : tout le monde les recopie, quelle que soit la longueur
const [FEW, HOLED, MUCH] = [20, 25, 60];     // mots retrouvés pour en parler : presque tous d'affilée ; avec des trous ; dans plusieurs documents
const ODD = 2;                    // avec des trous, un mot retrouvé sur deux au moins est dans une suite rare. Mesuré dans HAL : un sur cinq au plus dans un texte à soi, plus de la moitié dans un emprunt
const SAY = 7;                    // … et parmi eux, assez de mots pleins : dans HAL, une rencontre par hasard n'en a jamais plus de quatre ou cinq
const SOME = 8;                   // documents regardés de près pour un même extrait, au plus
const NEAR = 8 * FIVE;            // mots regardés de chaque côté de ce qui a répondu
const AWAY = 3000;                // la connexion est tombée : on regarde de temps en temps si elle est revenue

/** Un mot sur quatre au moins manque entre le début et la fin. */
const holed = p => p.sure * 4 < (p.to - p.from) * 3;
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
 *   net      { fetch, signal, wait, now, lang, online } ; lang : 'fr' ou 'en', la langue de Wikipédia ; online() : y a-t-il une connexion ?
 *   step(s)  où l'on en est : s.services[nom] = { done, all, wait, cut, how }, s.found (passages retrouvés cette fois)
 * wait : secondes avant le prochain essai ; cut : il n'a rien répondu, plutôt que demandé d'attendre.
 * how : '' en cours, 'done' tout est cherché, 'part' le service s'est lassé, 'mute' il ne répond pas, 'spent' sa limite du jour est atteinte.
 * Renvoie { services, found, stopped, offline }.
 */
export async function search(book, memory, net, { services = SERVICES, step = () => {}, keep = () => {} } = {}) {
  const { words, pieces } = book;
  const probes = pieces.flatMap(p => p.probes);
  const wait = net.wait || pause;
  const out = { services: {}, found: 0, stopped: false, offline: false };
  const day = today(net.now);
  const taken = [];                              // ce qui est retrouvé cette fois : inutile de le chercher encore ailleurs
  const heard = new Map();                       // le rang d'un extrait → combien de documents de HAL l'ont
  /** Ce passage est-il à tout le monde ? De ses extraits que HAL a retrouvés, moins d'un sur trois est rare ; all : ceux qu'elle n'a pas comptent aussi. */
  const common = (from, to, all = false) => {
    const own = probes.filter(q => q.k >= from && q.k < to).map(q => heard.get(q.k)).filter(n => n > 0 || (all && n === 0));
    return own.length > 0 && own.filter(n => n <= CROWD).length * 3 < own.length;
  };
  /** Un texte que tout le monde recopie, et ce qu'un seul document a juste avant ou juste après (deux extraits rares de suite, au moins) : chacun à part. */
  const parted = (from, to) => {
    const own = probes.filter(q => q.k >= from && q.k < to && heard.get(q.k) > 0).map(q => ({ k: q.k, rare: heard.get(q.k) <= CROWD }));
    const out = [];
    own.forEach((q, j) => {
      const rare = q.rare && [own[j - 1], own[j + 1]].some(x => x && x.rare);
      const last = out[out.length - 1];
      if (last && last.rare === rare) last.to = q.k + SIX; else out.push({ rare, from: q.k, to: q.k + SIX });
    });
    if (!out.length) return [];
    for (let j = 1; j < out.length; j++) {                                               // de l'un à l'autre : là où commence un paragraphe, sinon une phrase
      const between = Array.from({ length: out[j].from - out[j - 1].to + 1 }, (_, k) => out[j - 1].to + k);
      out[j].from = out[j - 1].to = between.find(k => words[k].first) || between.find(k => words[k].stop) || out[j].from;
    }
    out[0].from = from;
    out[out.length - 1].to = to;
    return out;
  };
  const got = passage => {
    const { from, to, n, of = to - from, many = 1, least, crowd, doc } = passage;
    if (!enough({ many, ...weigh(words.slice(from, to)), ...passage })) return null;
    const mark = anchors(words, from, to);
    const prints = new Set(mark.map(x => x[1]));
    memory.docs[doc.url] = [doc.service, doc.title, doc.by, doc.year];
    // Le même passage, cherché de nouveau, ou écrit deux fois : le plus long des deux. Un petit bout repris ailleurs garde sa place à lui
    const same = memory.found.find(f => f.u === doc.url && Math.min(f.of, of) * 2 > Math.max(f.of, of) && f.a.filter(x => prints.has(x[1])).length * 2 >= Math.min(f.a.length, mark.length));
    const own = words.slice(from, to);
    const one = same && same.s && same.n > n ? Object.assign(same, { d: day }) : { u: doc.url, n, of, a: mark, s: own.map(x => signOf(x.w)).join(''), h: printOf(own), d: day, ...(many >= MANY ? { m: 1 } : {}), ...(least ? { l: 1 } : {}) };
    if (crowd) one.c = 1; else delete one.c;
    if (one !== same) memory.found = memory.found.filter(f => f !== same).concat(one).slice(-KEEP);
    taken.push({ from, to });
    out.found++;
    return one;
  };
  const mark = (all, name, as = name) => {
    for (const p of all) { const k = p.print.toString(36); const x = memory.seen[k] || [day, 0]; memory.seen[k] = [day, (x[0] === day || x[0] > day - MONTH ? x[1] : 0) | bit(as)]; }
    out.services[name].done += all.length * (as !== name ? SHARE : name === 'Wikipédia' ? 1 - SHARE : 1);
    keep();
    step(out);
  };
  let alive = false;                             // un service a répondu : la connexion est bonne
  const offline = () => !!net.online && !net.online();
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
        if (cut && offline()) {                                                         // un tunnel, un Wi-Fi perdu : on attend, sans que cela compte
          me.wait = AWAY / 1000; me.cut = true; step(out);
          while (offline()) await wait(AWAY, net.signal);
          me.wait = n = 0; step(out);
          continue;
        }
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
      if (rare.length && rare.length < all.length) {
        for (const q of all) if (!rare.includes(q)) heard.set(q.k, Infinity);
        all = rare;
        docs = await turn(name, () => halDocs(net, all.map(q => q.text)));
      }
    }
    const hits = all.map((q, k) => ({ k: q.k, docs: docs.filter(d => d[`f${k}`]) }));
    for (const h of hits) heard.set(h.k, h.docs.length);
    for (const p of await tighten(hits.filter(h => h.docs.length), name)) got(p);
  });
  /**
   * « La prise en charge de la dépendance », « l'allongement de l'espérance de vie » : deux textes sur le même sujet partagent ces suites, sans
   * que l'un ait copié l'autre. HAL dit combien de ses documents ont chacune ; un passage à trous où presque tout est courant ne compte pas.
   */
  const telling = async (all, name) => {
    const doubt = all.filter(holed);
    const say = k => words.slice(k, k + FIVE).map(x => low(x.w)).join(' ');
    const usual = new Set();
    for (let asks = [...new Set(doubt.flatMap(p => p.tiles.map(say)))], twice = 0; asks.length && twice < 2; twice++) {
      const again = [];                          // trop de réponses à la fois : des suites courantes en cachent d'autres
      for (const group of packs(asks, x => [halCost(x), 1], ROOM, HALF)) {
        const docs = await turn(name, () => halDocs(net, group));
        group.forEach((x, k) => { if (docs.filter(d => d[`f${k}`]).length > CROWD) usual.add(x); });
        const left = group.filter(x => !usual.has(x));
        if (docs.all > docs.length && left.length < group.length) again.push(...left);
      }
      asks = again;
    }
    const rare = p => new Set([...p.tiles.filter(k => !usual.has(say(k))).flatMap(k => [0, 1, 2, 3, 4].map(j => k + j)), ...p.odd.flatMap(k => [0, 1, 2, 3, 4, 5].map(j => k + j))]).size;
    return all.filter(p => !holed(p) || rare(p) * ODD >= p.sure);
  };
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
    for (const s of spots) [s.lo, s.hi] = [s.from - NEAR, s.to + NEAR];                 // jusqu'où l'on a regardé
    const about = new Map();
    /** Quelque chose a-t-il répondu entre ces deux places ? */
    const told = (s, a, b) => [...s.docs.values()].some(at => { for (let k = a; k < b; k++) if (at.has(k)) return true; return false; });
    /** Des suites de cinq mots, chacune cherchée dans les seuls documents de son endroit. */
    const see = async places => {
      const tiles = [];
      for (const { s, k } of places) if (!s.tried.has(k)) {
        s.tried.add(k);
        for (let j = 0; j < FIVE; j++) s.asked.add(k + j);
        tiles.push({ s, k, text: words.slice(k, k + FIVE).map(x => low(x.w)).join(' ') });
      }
      for (const group of packs(tiles, x => [halCost(x.text), 1], ROOM - 900, HALF)) {
        const only = [...new Set(group.flatMap(x => [...x.s.docs.keys()]))];
        const docs = await turn(name, () => halDocs(net, group.map(x => x.text), { rows: only.length, only, more: ',uri_s,title_s,authFullName_s' }));
        for (const d of docs) about.set(d.docid, d);
        group.forEach(({ s, k }, i) => { for (const d of docs) if (d[`f${i}`]) has(s, d.docid, k, FIVE); });
      }
    };
    /** … bout à bout à partir de ce décalage ; puis plus loin, là où le bord répond. */
    const sift = async (some, shift) => {
      for (let parts = some.map(s => [s, s.lo, s.hi]); parts.length;) {
        await see(parts.flatMap(([s, a, b]) => tilesIn(words, a, b, shift, words[s.from].t).map(k => ({ s, k }))));
        parts = [...new Set(parts.map(([s]) => s))].flatMap(s => {
          const [before, after] = [told(s, s.lo, s.lo + GAP), told(s, s.hi - GAP, s.hi)];
          return [...(before ? [[s, s.lo -= NEAR, s.lo + NEAR]] : []), ...(after ? [[s, s.hi, s.hi += NEAR]] : [])];
        });
      }
    };
    /** Ce que ses documents ont de cet endroit, ou d'une partie. */
    const passages = (s, lo = 0, hi = words.length) => [...s.docs].flatMap(([id, all]) => {
      const d = about.get(id);
      if (!d || !httpsOnly(d.uri_s)) return [];
      const at = new Set([...all].filter(k => k >= lo && k < hi));
      return runsOf(at, s.asked).map(r => {
        const can = k => tilesIn(words, k, k + FIVE, 0, words[r.from].t).length > 0;
        const [a, b] = edges(words, r.from, r.to);
        const [from, to] = [a < r.from && s.tried.has(r.from - 1) ? r.from : a, b > r.to && s.tried.has(r.to + 1 - FIVE) ? r.to : b];   // jusqu'au bout de la phrase, sauf si l'on sait que le document n'a pas ces mots-là
        const rims = [1, 2, 3, 4].flatMap(d => [r.from - d, r.to + d - FIVE]).filter(can);
        const peers = [...s.docs.values()].filter(x => [...x].filter(k => k >= r.from && k < r.to).length * 2 >= r.sure).length;   // ceux qui ont au moins la moitié de ces mots
        const own = hits.filter(h => h.k >= r.from && h.k < r.to).map(h => h.docs.length);                                        // … et ceux qui ont chacun de ses extraits
        const tiles = [...s.tried].filter(k => k >= r.from && k + FIVE <= r.to && [0, 1, 2, 3, 4].every(j => at.has(k + j)));     // ses suites de cinq mots
        const odd = hits.filter(h => h.k >= r.from && h.k + SIX <= r.to && h.docs.length <= CROWD && h.docs.some(x => x.docid === id)).map(h => h.k);     // … et ses extraits que peu de documents ont
        return { s, from, to, peers, tiles, odd, rims, n: r.to - r.from === r.n ? to - from : r.n, sure: r.sure, many: Math.min(...(own.length ? own : [s.many]), peers), ...weigh(words.slice(r.from, r.to).filter((_, j) => at.has(r.from + j))), doc: { service: 'HAL', title: text1(d.title_s) || 'Document sans titre', by: names([].concat(d.authFullName_s || [])), year: Number(d.producedDateY_i) || 0, url: httpsOnly(d.uri_s) } };
      }).filter(p => p.n * (p.n < 2 * FEW ? 3 : 4) >= p.to - p.from);
    });
    await sift(spots, 0);
    // Plus que l'extrait, mais trop peu pour en parler, ou plein de trous : on regarde entre deux suites. Un emprunt retouché s'y montre en entier, une rencontre par hasard non
    const thin = all => !all.length || all.some(holed);
    const unsure = spots.filter(s => [...s.docs.values()].some(at => at.size >= 2 * FIVE) && thin(bestOf(passages(s).filter(enough))));
    if (unsure.length) await sift(unsure, 2);
    await see(spots.flatMap(s => bestOf(passages(s).filter(enough)).flatMap(p => p.rims.map(k => ({ s, k })))));               // où commence-t-il, où finit-il ? Au mot près
    const [own, usual, loud] = [[], [], []];
    for (const p of spots.flatMap(s => passages(s))) if (common(p.from, p.to)) usual.push(p); else if (enough(p)) own.push(p);
    for (const p of usual) taken.push(p);                                                 // inutile de le chercher ailleurs
    const parts = new Map();
    for (const p of usual) for (const x of parted(p.from, p.to)) parts.set(`${x.from} ${x.to}`, { ...x, s: p.s });
    for (const { s, from, to, rare } of parts.values()) for (const p of passages(s, from, to).filter(enough)) {
      if (rare) own.push(p); else if (p.peers >= MANY && !holed(p) && p.sure - p.named >= MUCH) loud.push({ ...p, crowd: true });
    }
    return [...bestOf(await telling(own, name)), ...bestOf(loud)];
  };

  /* --- Wikipédia : l'article retrouvé est comparé ici, à tout le texte --- */
  const small = words.map((x, k) => ({ ...wordsOf(x.w)[0], k })).filter(x => x.w);
  const fromWiki = [];                           // ce qu'elle a retrouvé cette fois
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
          if (!words[p.from].stop) p.from += stray(words, p.from, p.to, 1);
          p.to -= stray(words, p.from, p.to, -1);
          const own = Math.min(p.to - p.from, n < to - from ? Math.round(n * (p.to - p.from) / (to - from)) : p.to - p.from);
          const f = got({ ...p, n: own, many: own - weigh(words.slice(p.from, p.to)).named < MUCH && await stock(p) ? MANY : 1, doc });
          if (f) fromWiki.push({ ...p, f });
        }
      }
    };
    await through(name, rough, pack(items.filter(x => x.far && rough.includes(x.of[0]))), look, FAR);
    await through(name, todo, pack(items.filter(x => !x.far)), look);
  };
  /** Un serment, une définition : Wikipédia les a, et tout le monde les recopie. HAL le sait : ce qu'elle n'a pas encore dit de ces passages lui est demandé. */
  const judge = async () => {
    if (!fromWiki.length || out.services.HAL.how !== 'done') return;
    try {
      const asks = probes.filter(q => !heard.has(q.k) && fromWiki.some(p => q.k >= p.from && q.k < p.to));
      for (const group of packs(asks, q => [halCost(q.text), 1], ROOM, HALF)) {
        const docs = await turn('HAL', () => halDocs(net, group.map(q => q.text)));
        group.forEach((q, k) => heard.set(q.k, docs.filter(d => d[`f${k}`]).length));
      }
    } catch (e) { if (net.signal && net.signal.aborted) throw e; }                       // elle ne répond plus : ce qui est retrouvé reste
    const usual = fromWiki.filter(p => common(p.from, p.to, true));
    if (!usual.length) return;
    const not = new Set(usual.filter(p => p.to - p.from - weigh(words.slice(p.from, p.to)).named < MUCH).map(p => p.f));      // trop court pour en parler
    for (const { f } of usual) f.c = 1;
    out.found -= not.size;
    memory.found = memory.found.filter(f => !not.has(f));
    keep();
    step(out);
  };

  const tied = k => k > 0 && k < words.length && !words[k].first && words[k].gap === '\'';
  /** Une suite de mots telle qu'OpenAlex la lit : « l'école » n'y fait qu'un mot. Vide s'il fallait pour cela un mot qui ne part pas. */
  const asIs = (from, to) => {
    let [a, b] = [from, to];
    while (tied(a)) a--;
    while (tied(b)) b++;
    const own = words.slice(a, b);
    return own.some(x => x.shy) ? '' : own.map((x, j) => `${!j ? '' : tied(a + j) ? '\'' : ' '}${low(x.w)}`).join('');
  };

  /* --- OpenAlex : deux extraits voisins ensemble. Il dit quel document les a, pas où : on cherche l'endroit en coupant en deux --- */
  const alex = (todo, name) => {
    let asks = 0;
    const find = async (what, quick, only) => {
      if (asks++ >= ENOUGH) throw new Error('assez pour cette fois');
      const { results, meta } = await turn(name, () => ask(net, `${ALEX}?${new URLSearchParams({ filter: `${only ? `openalex_id:${only},` : ''}fulltext.search.exact:${what}`, select: 'id', 'per-page': '5' })}`), quick);
      const ids = (results || []).map(x => String(x.id).split('/').pop());
      return Object.assign(ids, { late: !!(meta && meta.timed_out), all: Math.max(ids.length, Number((meta || {}).count) || 0) });
    };
    const q = todo.flatMap(p => p.probes.filter(x => !x.el && !(heard.get(x.k) > CROWD)).map(x => ({ ...x, p })));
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
        /** Jusqu'où va le passage, de ce côté : l'extrait du bord, avec un autre plus loin, puis deux fois plus loin… */
        const reach = async (i, way) => {
          let far = 0;
          for (let d = 1; ; d *= 2) {
            const some = [q[i + way * d], q[i + way * (d + 1)]].filter((x, k) => x && words[x.k].t === words[q[i].k].t && Math.abs(x.k - q[i].k) <= 3 * EVERY * (d + k));
            if (!some.length || !(await find(`"${q[i].text}" AND ${some.length > 1 ? `("${some[0].text}" OR "${some[1].text}")` : `"${some[0].text}"`}`, true, id)).length) return i + way * far;
            far = d;
          }
        };
        /** Combien des mots de ce passage a-t-il ? known : ceux dont on est déjà sûr. */
        const count = async (from, to, known) => {
          const all = tilesIn(words, from, to, 0, words[from].t).map(k => ({ k, text: asIs(k, k + FIVE) })).filter(x => x.text);
          const [at, asked] = [new Set(known), new Set(known)];
          for (const { k } of all) for (let j = 0; j < FIVE; j++) asked.add(k + j);
          const parts = all.length ? [all] : [];
          for (let n = 0; parts.length && n < HALVES && asks < ENOUGH; n++) {
            const some = parts.shift();
            if ((await find(some.map(x => `"${x.text}"`).join(' AND '), true, id)).length) for (const { k } of some) for (let j = 0; j < FIVE; j++) at.add(k + j);
            else if (some.length > 1) parts.push(some.slice(0, some.length >> 1), some.slice(some.length >> 1));
          }
          const runs = runsOf(at, asked);
          const n = runs.length === 1 && runs[0].n === runs[0].to - runs[0].from ? to - from : runs.reduce((sum, r) => sum + r.n, 0);
          return { from, to, n: Math.min(n, to - from), least: parts.length > 0 };
        };
        const spans = [];
        for (let from = 0; from < left.length;) {
          if (from && !(await has(left.slice(from)))) break;
          let [a, b] = [from, left.length - 1];                                           // le premier qui soit de ce document
          while (a < b) { const m = (a + b) >> 1; if (await has(left.slice(a, m + 1))) b = m; else a = m + 1; }
          const [first, last] = [await reach(left[a].i, -1), await reach(left[a].i + 1, 1)];
          const known = [first, left[a].i, left[a].i + 1, last].flatMap(z => Array.from({ length: SIX }, (_, j) => q[z].k + j));
          const { all: many } = await find(left[a].text, true);                           // combien de documents ont les mêmes mots ?
          if (many <= CROWD || q[last].k - q[first].k >= MUCH) spans.push({ ...await count(...edges(words, q[first].k, q[last].k + SIX), known), many, crowd: many > CROWD });
          while (from < left.length && left[from].i <= last) from++;
        }
        const [d] = (await turn(name, () => ask(net, `${ALEX}?${new URLSearchParams({ filter: `openalex_id:${id}`, select: 'id,display_name,publication_year,authorships,doi,primary_location' })}`), true)).results || [];
        const url = d && (httpsOnly((d.primary_location || {}).landing_page_url) || httpsOnly(d.doi) || httpsOnly(d.id));
        if (!url) continue;
        const doc = { service: 'OpenAlex', title: text1(d.display_name) || 'Document sans titre', by: names((d.authorships || []).map(x => (x.author || {}).display_name)), year: Number(d.publication_year) || 0, url };
        for (const s of spans) got({ ...s, sure: s.to - s.from, doc });                    // deux extraits rares si près l'un de l'autre : assez pour en parler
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
  if (['HAL', 'Wikipédia'].every(s => services.includes(s))) later.push(Promise.all(first).then(judge));
  const ends = await Promise.allSettled([...first, ...later]);
  const bad = ends.find(x => x.status === 'rejected');
  if (bad && bad.reason.name !== 'AbortError') throw bad.reason;
  out.stopped = !!bad;
  out.offline = !bad && services.every(s => out.services[s].how === 'mute' && !out.services[s].done);
  keep();
  return out;
}

/** Le même passage dans plusieurs documents : celui qui en a le plus, ou un plus ancien qui l'a presque en entier, sans doute l'original. */
function bestOf(all) {
  const out = [];
  for (const p of all.sort((x, y) => y.n - x.n)) {
    const same = out.find(x => (Math.min(x.to, p.to) - Math.max(x.from, p.from)) * 2 > p.to - p.from);
    if (!same) out.push(p);
    else if (p.n * 10 >= same.n * 9 && (p.doc.year || 9999) < (same.doc.year || 9999) && p.from >= same.from - FIVE && p.to <= same.to + FIVE) out[out.indexOf(same)] = p;
  }
  return out.sort((x, y) => x.from - y.from);
}
/** Un ou deux mots de la phrase voisine (« Les », « Il est ») ne sont dans un passage que par hasard : combien, de ce côté. */
const stray = (words, from, to, way) => { for (let d = 1; d <= 3; d++) { const k = way > 0 ? from + d : to - d; if (words[k] && words[k].stop && to - from - d >= RUN) return d; } return 0; };
/** Un passage commence et finit avec ses phrases, à quelques mots près : on va jusqu'au bout de celle qui est presque entière. */
function edges(words, from, to) {
  const same = k => !!words[k] && words[k].t === words[from].t;
  if (!words[from].stop) {
    const off = stray(words, from, to, 1);
    if (off) from += off; else for (let d = 1; d < FIVE && same(from - d) && !words[from - d + 1].hole; d++) if (words[from - d].stop) { from -= d; break; }
  }
  const off = stray(words, from, to, -1);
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
 * La source de ce document est-elle donnée là ? Un nom ne suffit pas : « Petit à petit » n'est pas de Jean Petit, ni « à Paris » de Robert
 * Paris. Il lui faut son année (à un an près : une thèse se soutient et se dépose souvent à cheval sur deux), ou son prénom juste à côté.
 * Un titre compte entre guillemets ; sans eux, c'est peut-être le sujet du texte. Wikipédia compte dès qu'elle est nommée.
 */
function given(near, [service, title, by, year], url) {
  const s = fold(near);
  const [, id = ''] = /\/([a-z]+-\d{5,})/.exec(url) || [];                                // « tel-00123456 », dans HAL
  if (s.includes(fold(url).replace(/^https?:\/\//, '')) || (id && s.includes(id))) return true;
  if (service === 'Wikipédia') return s.includes('wikipedia');
  const tokens = x => x.match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  const said = tokens(near);
  const dated = year > 0 && said.some(w => /^\d{4}[a-z]?$/.test(w) && Math.abs(parseInt(w, 10) - year) <= 1);
  const named = by.replace(/ et autres$/, '').split(' et ').map(x => tokens(x).map(fold)).some(all => {
    const [first, last] = [all[0], all[all.length - 1]];
    return !!last && last.length > 1 && said.some((w, k) => /^\p{Lu}/u.test(w) && fold(w) === last && (dated || (all.length > 1 && [said[k - 1], said[k + 1]].some(x => x && fold(x) === first))));
  });
  if (named) return true;
  const full = fold(plain(title)).trim();
  return [...plain(near).matchAll(/[«“"]\s*([^«»“”"]+)/g)].map(m => fold(m[1]).trim()).some(q => q === full || (q.length > 11 && (full.startsWith(q) || (full.length > 14 && q.startsWith(full.slice(0, 30))))));
}
/** « (Vasseur, 2011) » tout à la fin d'un passage, « Vasseur (2011) écrit que » au début : cette source, la personne l'a donnée. Elle n'est pas dans le passage. */
function trimmed(text, its) {
  const end = [/\s*\([^()]*$/, /[,;]\s[^.!?(),;]{0,60}\([^()]*$/].map(x => x.exec(text)).find(x => x && its(x[0]));
  const start = /^[^.!?()]{0,60}\([^()]*\)(?:(?:\s+\p{Ll}+){0,3}\s+qu(?:e(?=\s)|['’]))?/u.exec(text);
  return [start && its(start[0]) ? start[0].length : 0, end ? end.index : text.length];
}
/** « Ibid. » renvoie à la note d'avant : elle se lit à sa place. */
function spelled(blocks) {
  let last = '';
  return blocks.map(b => (!b.notes ? b : { ...b, notes: b.notes.map(([at, size, said]) => { if (/^\s*(?:ibid|id\.|idem)/i.test(said)) return [at, size, `${said} ${last}`]; last = said; return [at, size, said]; }) }));
}
/** Un passage ne se coupe pas au milieu d'un mot : « l'école », « peut-être ». Il n'en finit pas non plus sur « l' ». */
function whole(words, blocks, s) {
  const tied = k => k > 0 && k < words.length && words[k].i === words[k - 1].i && words[k].a === words[k - 1].b + 1 && /['’ʼ-]/.test(blocks[words[k].i].text[words[k - 1].b]);
  while (tied(s.from)) { s.from--; s.has.set(s.from, s.has.get(s.from + 1) || 0); }
  while (tied(s.to)) if (ELIDED.test(low(words[s.to - 1].w)) && !tied(s.to - 1)) s.to--; else { s.has.set(s.to, s.has.get(s.to - 1) || 0); s.to++; }
  return s;
}
/** Ce que deux suites de mots ont en commun, dans le même ordre : la plus longue suite d'au moins trois mots, puis ce qu'il y a avant, et après. */
function common3(x0, x1, k0, k1, same, put) {
  let [n, x, k] = [0, 0, 0];
  let was = [];
  for (let i = x0; i < x1; i++) {
    const now = [];
    for (let j = k0; j < k1; j++) if (same(i, j)) { now[j] = (was[j - 1] || 0) + 1; if (now[j] > n) [n, x, k] = [now[j], i + 1 - now[j], j + 1 - now[j]]; }
    was = now;
  }
  if (n < 3) return;
  for (let d = 0; d < n; d++) put(k + d);
  common3(x0, x, k0, k, same, put);
  common3(x + n, x1, k + n, k1, same, put);
}
/**
 * Un passage retenu, dans le texte d'aujourd'hui : { from, to, has } ; has : pour chaque mot que le document a, la part dont on est sûr (une
 * seule pour tout le passage, puisqu'on n'a pas retenu lesquels lui manquaient). Un mot récrit depuis n'y est plus. best : ses suites de cinq
 * mots encore là, { x : leur place dans le passage, k : dans le texte }.
 */
function placed({ n, of, a, s, h }, best, words, signAt) {
  const share = Math.min(1, n / of);
  const has = new Map();
  const list = best.slice().sort((p, q) => p.k - q.k);
  const end = list[list.length - 1];
  let [from, to] = [list[0].k, end.k + FIVE];
  if (!s) {                                                                             // retenu par une version d'avant : on n'en connaît que les suites
    for (let k = from; k < to; k++) has.set(k, share * Math.min(1, list.length / a.length));
    return { from, to, has };
  }
  const put = k => has.set(k, share);
  const same = (x, k) => x >= 0 && x < s.length && !!words[k] && s[x] === signAt(k);
  list.forEach(({ x, k }, j) => {
    for (let d = 0; d < FIVE; d++) put(k + d);
    const next = list[j + 1];
    if (!next) return;
    const [x1, k1] = [x + FIVE, k + FIVE];
    const [dx, dk] = [next.x - x1, next.k - k1];
    const near = dx === dk ? Array.from({ length: dk }, (_, d) => d).filter(d => same(x1 + d, k1 + d)) : [];
    if (near.length * 2 >= dk) { for (const d of near) put(k1 + d); return; }
    let [d, e] = [0, 0];                                                                // des mots en plus ou en moins : depuis chaque bout, puis au milieu
    for (; d < Math.min(dx, dk) && same(x1 + d, k1 + d); d++) put(k1 + d);
    for (; e < Math.min(dx, dk) - d && same(next.x - e - 1, next.k - e - 1); e++) put(next.k - e - 1);
    common3(x1 + d, next.x - e, k1 + d, next.k - e, same, put);
  });
  // Avant la première, après la dernière : tant que l'on reconnaît la suite, trois mots de rang après un mot changé
  for (const way of [-1, 1]) {
    const [x, k] = way < 0 ? [list[0].x, list[0].k] : [end.x + FIVE - 1, to - 1];
    let [run, far] = [0, 0];
    for (let d = 1; d - far <= FIVE + 1 && x + way * d >= 0 && x + way * d < s.length && words[k + way * d]; d++) {
      if (!same(x + way * d, k + way * d)) { run = 0; continue; }
      put(k + way * d);
      if (++run >= 3 || far === d - 1) far = d;
    }
    if (way < 0) from = k - far; else to = k + 1 + far;
    // Des mots en plus ou en moins de ce côté aussi : ce qui en reste, pas plus loin que sa longueur
    const left = way < 0 ? x - far : s.length - 1 - x - far;
    if (left < 3) continue;
    const found = [];
    if (way < 0) common3(0, left, Math.max(0, from - left - 12), from, same, q => found.push(q)); else common3(s.length - left, s.length, to, Math.min(words.length, to + left + 12), same, q => found.push(q));
    for (const q of found) { put(q); from = Math.min(from, q); to = Math.max(to, q + 1); }
  }
  // Mot pour mot, jusqu'au dernier ? Deux mots peuvent avoir le même signe : l'empreinte du tout le dit
  if (has.size === s.length && to - from === s.length && printOf(words.slice(from, to)) !== h) has.delete(from + (s.length >> 1));
  return { from, to, has };
}
/** Combien des mots de ce passage le document a, de cette place à cette autre. */
const sumOf = (s, from = s.from, to = s.to) => { let n = 0; for (let k = from; k < to; k++) n += s.has.get(k) || 0; return n; };
/**
 * Les passages retrouvés, en remarques, dans le texte tel qu'il est maintenant. N'est plus signalé ce qui a ses guillemets et une source ;
 * ni un paragraphe dit autrement, et qui donne la source que voilà ; ni ce que l'on garde (kept), ni ce qui vient d'un document écarté
 * (mute : « doc: » et son adresse). found : ses mots, comptés comme dans l'éditeur, chacun une seule fois ; does : le bon geste, 'quote' (des
 * guillemets) ou 'source' ; notes : la source à ajouter à chaque paragraphe (marks), '' s'il l'a, ou si ce document n'est pas l'original ;
 * note : la première ; crowd : beaucoup de documents ont ce texte, qui n'est donc pas un passage retrouvé. bare : ce qui a été retrouvé là,
 * qu'il y ait encore à en dire ou non.
 */
export function published(blocks, memory, { kept = new Set(), muted = new Set(), cited = citedIn(blocks), bare = false } = {}) {
  if (!memory.found.length) return [];
  const { words } = readWords(blocks);
  const at = new Map();
  for (let k = 0; k + FIVE <= words.length; k++) { const p = printAt(words, k); if (at.has(p)) at.get(p).push(k); else at.set(p, [k]); }
  const signed = [];
  const signAt = k => signed[k] || (signed[k] = signOf(words[k].w));
  const spots = [];
  for (const f of memory.found) {
    if (muted.has(`doc:${f.u}`) || f.a.filter(x => kept.has(x[1])).length * 2 > f.a.length) continue;
    // Les suites de cinq mots retrouvées, à leur place les unes par rapport aux autres
    let seen = f.a.flatMap(([x, p]) => (at.get(p) || []).map(k => ({ x, k, base: k - x })));
    for (;;) {                                                                          // plusieurs fois, si le passage est écrit deux fois
      let best = [];
      for (const { base } of seen) { const near = seen.filter(y => Math.abs(y.base - base) <= 12); if (near.length > best.length) best = near; }
      if (!best.length || best.length * 5 < f.a.length * 2) break;
      spots.push({ ...placed(f, best, words, signAt), u: f.u, m: !!f.m, l: !!f.l, c: !!f.c, a: f.a.map(x => x[1]) });
      seen = seen.filter(y => !best.includes(y));
    }
  }
  spots.sort((x, y) => x.from - y.from || y.to - x.to);
  const loans = [];
  for (const s of spots) {                                                             // la suite du même emprunt
    const last = loans.find(x => x.u === s.u && x.c === s.c && s.from <= x.to + 12 && s.to > x.from - 12);
    if (!last) { loans.push(s); continue; }
    for (const [k, n] of s.has) last.has.set(k, Math.max(n, last.has.get(k) || 0));
    last.to = Math.max(last.to, s.to);
    last.l = last.l || s.l;
    last.a.push(...s.a);
  }
  const out = [];
  for (const s of loans.map(x => ({ ...x, n: sumOf(x), also: new Set() })).sort((x, y) => y.n - x.n)) {
    let same = null;                                                                   // le même passage, trouvé à plusieurs endroits
    for (const x of out) {                                                             // … ou un morceau qu'un meilleur a déjà : un mot ne se compte qu'une fois
      const over = Math.min(x.to, s.to) - Math.max(x.from, s.from);
      if (over <= 0) continue;
      if (over * 2 > s.to - s.from) { same = x; if (s.c && over * 2 > x.to - x.from) x.c = true; break; }
      if (s.to <= x.to || (s.from < x.from && x.from - s.from >= s.to - x.to)) s.to = x.from; else s.from = x.to;
      if (s.to - s.from < RUN) { same = x; break; }
    }
    if (!same) out.push(s); else if (s.u !== same.u) same.also.add(s.u);
  }
  if (bare) return out;
  const texts = out.length ? spelled(blocks) : blocks;
  return out.sort((x, y) => x.from - y.from).map(s => whole(words, blocks, s)).map(s => {
    const [service, title, by, year] = memory.docs[s.u];
    const near = cited.filter(q => q.to >= words[s.from].i && q.i <= words[s.to - 1].i);
    let marks = [];                                                                    // paragraphe par paragraphe, dans des guillemets ou non
    for (let k = s.from; k < s.to; k++) if (s.has.has(k)) {                            // du premier mot que le document a, au dernier
      const { i, a, b } = words[k];
      const q = near.find(x => x.i <= i && x.to >= i && (x.long || (x.a <= a && x.b >= b)));
      const m = marks[marks.length - 1];
      if (m && m.i === i && m.q === q) { m.b = b; m.n = k + 1 - m.k; m.has += s.has.get(k); } else marks.push({ i, a, b, k, n: 1, has: s.has.get(k), q });
    }
    for (const m of marks) if (!m.q) {
      const [a, b] = trimmed(blocks[m.i].text.slice(m.a, m.b), x => given(x, memory.docs[s.u], s.u)).map(x => x + m.a);
      if (a === m.a && b === m.b) continue;
      const left = Array.from({ length: m.n }, (_, d) => m.k + d).filter(k => words[k].a >= a && words[k].b <= b && s.has.has(k));
      if (!left.length) continue;
      Object.assign(m, { k: left[0], a: words[left[0]].a, b: words[left[left.length - 1]].b, n: left[left.length - 1] + 1 - left[0], has: left.reduce((n, k) => n + s.has.get(k), 0) });
    }
    // Entre guillemets, avec sa source : rien à dire. Ni des quelques mots qui relient deux citations (« écrit Vasseur »)
    marks = marks.filter((m, j, all) => (m.q ? !m.q.sourced : m.n >= RUN || ![all[j - 1], all[j + 1]].some(x => x && x.i === m.i && x.q)));
    if (marks.some(m => !m.q)) marks = marks.filter(m => !m.q);
    if (!marks.length) return null;
    const count = () => {
      const of = marks.reduce((n, m) => n + countWords(blocks[m.i].text.slice(m.a, m.b)), 0);
      const [n, has] = [marks.reduce((x, m) => x + m.n, 0), marks.reduce((x, m) => x + m.has, 0)];
      const exact = has > n - 0.01;                                                    // tous, noms et nombres à part : ils ne sont pas comparés
      return { of, exact, some: exact ? of : Math.max(1, Math.min(of - 1, Math.round(has * of / n))) };
    };
    let { of, exact, some } = count();
    if (!of) return null;
    const quote = marks[0].q ? marks[marks.length - 1].q : null;
    // Chaque paragraphe donne-t-il lui-même la source ?
    let said = marks.map(m => { if (quote) return false; const beside = besides(texts, [m.i, m.a], [m.i, m.a, m.b], true); return s.c ? clearly(beside) : given(beside, memory.docs[s.u], s.u); });
    if (said.includes(true) && (s.c || !nearly(some, of))) {                            // dit avec ses mots à soi, et la source est là : c'est ce qu'il faut faire
      marks = marks.filter((m, j) => !said[j]);
      if (!marks.length) return null;
      said = marks.map(() => false);
      ({ of, exact, some } = count());
    }
    const cites = !said.includes(false);
    const [first, last] = [marks[0], marks[marks.length - 1]];
    const who = [by, year || ''].filter(Boolean).join(', ');
    const ref = s.m || s.c ? '' : `${[by, `« ${title} »`, service === 'Wikipédia' ? service : year || '', s.u].filter(Boolean).join(', ')}.`;
    const notes = said.map(x => (x ? '' : ref));
    const these = exact ? `es ${of} mots` : `${some} de ces ${of} mots`;
    return {
      kind: 'web', from: [first.i, first.a], to: [last.i, last.b], marks: marks.map(m => [m.i, m.a, m.b]), url: s.u, name: quoted(title), found: some, keep: [...new Set(s.a)], mute: [`doc:${s.u}`],
      put: quote ? [quote.to, quote.long ? blocks[quote.to].text.trimEnd().length : quote.b] : null, does: !quote && !s.c && (exact || cites) ? 'quote' : 'source',
      notes, note: notes.find(Boolean) || '', crowd: s.c,
      title: quote ? 'Citation sans source' : s.c ? 'Texte très répandu' : 'Passage retrouvé',
      why: s.c ? `Beaucoup de documents ont aussi ${exact ? `c${these}` : these}, dont ${quoted(title)}${who ? `, ${who}` : ''} (${service}).`
        : `${exact ? `C${these}` : `${s.l ? 'Au moins ' : ''}${these}`} sont aussi dans ${quoted(title)}${who ? `, ${who}` : ''} (${service})${s.also.size ? `, et dans ${s.also.size > 1 ? `${s.also.size} autres documents` : 'un autre document'}` : ''}.`,
      tip: s.c ? 'Une loi, un serment, une définition officielle ? Dites d\'où elle vient. Le texte d\'un auteur ? Citez-le.' : cites ? SOURCED[exact ? 'same' : 'nearly'] : s.m ? 'D\'autres documents les ont aussi. Une loi, une définition ? Citez plutôt le texte d\'origine.' : quote ? 'Ajoutez la source juste après.'
        : exact ? 'Repris ? Vérifiez dans le document, puis mettez-les entre guillemets, avec la source.' : 'Repris ? Ajoutez la source, et des guillemets si c\'est mot pour mot.',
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
