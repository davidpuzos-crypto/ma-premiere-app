/* ============================================================
   EMPRUNTS — ce qu'un texte doit à d'autres, vu depuis l'appareil (l'autre moitié de la relecture)
   Calculs seuls : l'écran est dans relire.js, la forme d'une remarque en tête de relecture.js, la recherche dans ce qui est déjà
   publié dans plagiat.js. Rien ne part d'ici.

     unsourced()   les citations entre guillemets que ne suit aucune source
     twice()       les phrases déjà écrites ailleurs dans le même travail
     shared()      les passages communs avec un document que la personne donne à comparer, même un peu retouchés
     alike()       la comparaison elle-même, qui sert aussi aux articles de Wikipédia que plagiat.js télécharge
     besides()     ce qui est écrit là où se donne la source d'un passage sans guillemets
============================================================ */
import { countOf, low, plain, quotesIn, sentencesOf, study } from './relecture.js';
import { countWords } from './outline.js';
import { sentencePrint } from './prints.js';

const HOLE = '\ufffc';
export const RUN = 9;             // une suite de neuf mots en commun n'arrive presque jamais par hasard
const QUOTED = 8;                 // une citation plus courte est souvent une expression

/** Des mots qui ne disent rien tout seuls : les retrouver ailleurs n'apprend rien. */
export const EMPTY = new Set('le la les un une des de du et ou où mais donc or ni car à au aux en dans par pour sur sous avec sans ce cet cette ces se sa son ses leur leurs mon ma mes ton ta tes notre nos votre vos il elle on ils elles je tu nous vous qui que dont quoi ne pas plus est sont été être a ont avait avoir fait comme si y même tout tous toute toutes aussi ainsi entre'.split(' '));

const LONG = 90;                  // un titre de thèse fait parfois quatre lignes : son début suffit à le reconnaître
export const quoted = title => `« ${title.length > LONG ? `${title.slice(0, LONG).replace(/\s+\S*$/, '')}…` : title} »`;
/** Sans guillemets, mais avec sa source : presque tous ses mots sont ceux du document. Ce n'est plus dit avec des mots à soi. */
export const nearly = (n, of) => n * 10 >= of * 9;
export const SOURCED = { same: 'La source y est ; il manque les guillemets.', nearly: 'La source y est. Des guillemets aussi, si c\'est mot pour mot.' };

/* ------------------------------------------------------------
   LES CITATIONS SANS SOURCE
------------------------------------------------------------ */
// Une parenthèse avec un nom ou un nombre, un numéro entre crochets, une note, une citation Zotero, « ibid. »
const SOURCE = /\([^()]*(?:\d|\p{Lu})[^()]*\)|\[\d[^\]]{0,40}\]|\ufffc|(?:^|[^\p{L}])(?:[Ii]bid|[Oo]p\. ?cit|[Ii]d\.)/u;
const NUMBER = /^[.,]?\s?\d{1,3}(?![\d\p{L}])/u;           // l'appel d'une note devenue du texte ordinaire
// Une vraie référence : un nom avec son année ou sa page, un numéro entre crochets, une adresse, « ibid. ». « (voir annexe 3) », « (n = 26) » n'en sont pas
const CLEAR = /\([^()]*(?!(?:Voir|Cf|Annexe|Fig|Figure|Tableau|Chap|Chapitre|Partie|Section)(?!\p{L}))\p{Lu}[^()]*(?:(?:1[5-9]|20)\d\d(?!\d)|(?:^|[^\p{L}])pp?\. ?\d)[^()]*\)|\p{Lu}[\p{L}\p{M}'-]+(?: et (?:al\.?|\p{Lu}[\p{L}\p{M}'-]+))? \((?:1[5-9]|20)\d\d(?!\d)[^()]*\)|\[\d[^\]]{0,40}\]|https?:\/\/|(?:^|[^\p{L}])(?:[Ii]bid|[Oo]p\. ?cit|[Ii]d\.)/u;
export const clearly = s => CLEAR.test(s);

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

/** Ce qu'on lit entre deux places d'un paragraphe, ses notes et ses citations comprises, entre parenthèses. */
function told({ text, notes = [] }, a, b) {
  let [out, k] = ['', a];
  for (const [at, size, said] of notes) if (at >= a && at < b) { out += `${text.slice(k, at)}${HOLE} (${said}) `; k = at + size; }
  return plain(k < b ? out + text.slice(k, b) : out);
}
/**
 * Ce qui est écrit là où se donne la source d'un passage sans guillemets : le reste de sa première et de sa dernière phrase, la note
 * qui suit le point, la ligne qui l'annonce. first, last : ses deux bouts, [paragraphe, début, fin]. Les sources qu'il contient ne
 * comptent pas : recopié, il les a peut-être apportées avec lui. wide : tout le paragraphe, quand on sait quelle source y chercher.
 */
export function besides(blocks, [i, a], [j, , b], wide = false) {
  const [one, two] = [blocks[i], blocks[j]];
  const [start] = (!wide && sentencesOf(plain(one.text)).filter(([x]) => x <= a).pop()) || [0];
  let [, end] = (!wide && sentencesOf(plain(two.text)).find(([, y]) => y >= b)) || [0, two.text.length];
  const [call] = /^\s*\ufffc+/.exec(two.text.slice(end)) || [''];
  end += call.length;
  const near = [told(one, start, a), told(two, b, end)];
  const [before, after] = [blocks[i - 1], blocks[j + 1]].map(x => (x && x.kind !== 'h' ? told(x, 0, x.text.length).trim() : ''));
  if (!one.text.slice(0, a).trim() && /[:,]$/.test(before)) near.push(before.slice(-200));
  if (!two.text.slice(b).replace(/[.\s\ufffc]/g, '') && /^\(/.test(after)) near.push(after.slice(0, 200));
  return near.join(' ').trim();
}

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
export const fold = w => w.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae');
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
const SEED = 4;                   // quatre mots de suite : l'amorce d'un passage, prolongée tant que les mots sont les mêmes
const LEAP = 8;                   // d'une suite à l'autre, huit mots changés au plus : c'est le même passage
const keyAt = (ids, i) => { let h = 17; for (let k = i; k < i + SEED; k++) h = (Math.imul(h, 1000003) ^ ids[k]) | 0; return h; };
/** Un document prêt à être comparé : ses mots, et où commence chaque suite de quatre. Il ne quitte pas l'appareil et n'est pas gardé. */
export function bookOf(title, texts) {
  const known = new Map();
  const ids = [];
  for (const t of texts) for (const { w } of wordsOf(whole(t))) { if (!known.has(w)) known.set(w, known.size); ids.push(known.get(w)); }
  const at = new Map();
  for (let i = 0; i + SEED <= ids.length; i++) { const k = keyAt(ids, i); if (at.has(k)) at.get(k).push(i); else at.set(k, [i]); }
  return { title, words: ids.length, known, ids, at };
}

/**
 * Les passages que ces mots (wordsOf) partagent avec un document : [{ from, to, n }], n mots en commun entre from et to. Neuf mots de
 * suite suffisent. Un passage retouché aussi, si la moitié de ses mots au moins y est encore, par suites de quatre, dans le même ordre,
 * et qu'il en reste assez qui disent quelque chose.
 */
export function alike(words, book) {
  const ids = words.map(({ w }) => (book.known.has(w) ? book.known.get(w) : -1));
  const all = [];
  let live = [];                  // les suites assez proches pour être continuées
  for (let k = 0; k + SEED <= ids.length; k++) {
    if (live.length) live = live.filter(x => x.k + x.n + LEAP >= k);
    for (const j of book.at.get(keyAt(ids, k)) || []) {
      if (k && j && ids[k - 1] >= 0 && ids[k - 1] === book.ids[j - 1]) continue;             // déjà comptée, un mot plus tôt
      let n = 0;
      while (k + n < ids.length && ids[k + n] >= 0 && ids[k + n] === book.ids[j + n]) n++;
      if (n < SEED) continue;
      const one = { k, j, n, from: k, sum: n, most: n };
      for (const x of live) {
        const [here, there] = [k - x.k - x.n, j - x.j - x.n];
        if (here >= 0 && here <= LEAP && there >= 0 && there <= LEAP && x.sum + n > one.sum) { one.sum = x.sum + n; one.from = x.from; one.most = Math.max(x.most, n); }
      }
      all.push(one);
      live.push(one);
    }
  }
  const out = [];
  for (const { k, n, sum, most, ...x } of all.sort((x, y) => y.sum - x.sum)) {
    let [from, to, own] = [x.from, k + n, sum];
    if (most < RUN && (sum < 12 || sum * 2 < to - from || words.slice(from, to).filter(({ w }) => w.length > 3 && !EMPTY.has(w)).length < 6)) continue;
    for (const y of out) {                                               // ce qu'un meilleur passage a déjà pris n'est plus à celui-ci
      if (y.from >= to || y.to <= from) continue;
      if (from < y.from && to <= y.to) { own -= to - y.from; to = y.from; } else if (from >= y.from && to > y.to) { own -= y.to - from; from = y.to; } else own = 0;
    }
    if (own >= RUN) out.push({ from, to, n: own });
  }
  return out.sort((x, y) => x.from - y.from);
}

const STRAY = 3;                  // d'une phrase à l'autre, « La », « Il est » se suivent souvent par hasard
/** Les passages qu'un texte partage avec ce document, hors citations dont la source est donnée. */
export function shared(blocks, book, { kept = new Set(), cited = citedIn(blocks) } = {}) {
  const out = [];
  blocks.forEach(({ text, kind }, i) => {
    if (kind !== 'p' && kind !== 'q') return;
    const mine = cited.filter(q => q.i <= i && q.to >= i).map(q => ({ ...q, a: q.long ? 0 : q.a, b: q.long ? text.length : q.b }));
    const ws = wordsOf(text).map(x => (mine.some(q => q.sourced && q.a < x.b && q.b > x.a) ? { ...x, w: '' } : x));
    const got = alike(ws, book);
    if (!got.length) return;
    const firsts = sentencesOf(plain(text)).map(([s]) => ws.findIndex(w => w.a >= s));       // le premier mot de chaque phrase
    for (let { from, to, n } of got) {
      // Un ou deux mots de la phrase d'avant ou de celle d'après sont restés avec : le passage s'en passe, s'il est encore assez long
      for (const x of firsts) if (x > from && x <= from + STRAY && to - x >= RUN) { n -= x - from; from = x; }
      for (const x of firsts) if (x < to && x >= to - STRAY && x - from >= RUN) { n -= to - x; to = x; }
      let [a, b] = [ws[from].a, ws[to - 1].b];
      const [, l = ''] = /(?:^|[^\p{L}])((?:[cdjlmnst]|(?:jus|lors|puis|quoi)?qu)['’ʼ])$/iu.exec(text.slice(0, a)) || [];
      a -= l.length;                                                                        // « l'enseignement » : le passage ne commence pas au milieu
      const inside = mine.find(q => q.a <= a && q.b >= b);
      const exact = n >= to - from;
      const cites = !inside && clearly(besides(blocks, [i, a], [i, a, b]));
      if (cites && !nearly(n, to - from)) continue;                                         // dit avec ses mots à soi, et une source est là
      const of = countWords(text.slice(a, b));
      out.push({ i, a, b, inside, exact, cites, of, n: exact ? of : Math.max(1, Math.min(of - 1, Math.round(n * of / (to - from)))) });
    }
  });
  return out.map(({ i, a, b, n, of, inside, exact, cites }) => ({
    kind: inside ? 'quote' : 'file', from: [i, a], to: [i, b], marks: [[i, a, b]], put: inside ? [inside.to, inside.long ? blocks[inside.to].text.trimEnd().length : inside.b] : null,
    does: !inside && (exact || cites) ? 'quote' : 'source', title: inside ? 'Citation sans source' : 'Passage repris', why: `${exact ? `Ces ${n} mots` : `${n} de ces ${of} mots`} se trouvent aussi dans ${quoted(book.title)}.`,
    tip: inside ? 'Ajoutez la source juste après.' : cites ? SOURCED[exact ? 'same' : 'nearly'] : `Si ce n'est pas de vous, ${exact ? 'faites-en une citation' : 'ajoutez la source, et des guillemets si c\'est mot pour mot'}.`,
    keep: [printOf(blocks[i].text.slice(a, b))], mute: [],
  })).filter(r => !kept.has(r.keep[0]));
}
