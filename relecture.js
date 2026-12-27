/* ============================================================
   RELECTURE — ce qui se remarque dans le style d'un texte
   Calculs seuls : ni écran (relire.js), ni réseau. Le texte est lu sur l'appareil, et ce que l'on en dit n'est gardé nulle part.
   (Les emprunts, l'autre moitié de la relecture : emprunts.js.)

   Ce n'est pas un détecteur. Ces règles aident à écrire mieux ; elles ne disent jamais qui a écrit, et rien de ce qu'elles
   rendent ne doit le laisser croire : ni pourcentage, ni note, ni verdict.

   Comment on lit : chaque paragraphe est découpé en phrases, et l'on y cherche les formules de relecture-fr.js (study). Des
   phrases qui se suivent font un passage d'environ 150 mots. Deux familles différentes dans un passage, il est à relire ;
   trois, il est très passe-partout. Une formule très rare chez qui écrit soi-même se signale seule, une formule courante
   jamais.

   Un paragraphe que rien n'a changé n'est pas relu : ce que l'on en sait est gardé, par son texte.

   Une remarque, d'où qu'elle vienne (ces règles, emprunts.js, un jour peut-être une autre source), a toujours cette forme :
     { kind, from: [bloc, place], to: [bloc, place], marks: [[bloc, début, fin]], title, why, tip, keep, mute }
     from, to   le passage dont on parle ; marks : les mots en cause. Un bloc est un rang dans blocksOf(), une place une lettre.
     title, why, tip   ce qui est vu, pourquoi, quoi faire
     keep       les nombres à retenir pour « Je garde » (l'empreinte des phrases en cause : jamais leur texte)
     mute       les formules à retenir pour « Ne plus signaler »
============================================================ */
import { normalizeTitle } from './core.js';
import { sentencePrint } from './prints.js';
import { chars } from './remplacer.js';
import { LETTERS, RULES } from './relecture-fr.js';

export const PASSAGE = 150;      // mots d'un passage : des phrases entières, on s'arrête à la première qui dépasse
export const SHORTEST = 40;      // la fin d'un chapitre en a moins : en dessous, rien ne s'y accumule vraiment
const KEPT = 4000;               // paragraphes dont on garde la lecture

const HOLE = '\ufffc';           // une note, une citation : elles tiennent leur place, on ne lit pas ce qu'elles contiennent

/* ------------------------------------------------------------
   DU TEXTE DE L'ÉDITEUR À DES PARAGRAPHES
------------------------------------------------------------ */
const isBreak = n => n.type.name === 'hard_break';
/** Sous un tel titre, des références ou une table : pas des phrases. */
const LISTS = /^((biblio|webo|sito|filmo)graph|(references|sources)$|references |sources (et references|primaires|secondaires|imprimees|manuscrites)|sommaire|table (des|of)|liste des|index)/;

/** Un résumé : le détecteur d'IA s'y trompe bien plus qu'ailleurs, et ne le lit pas. « Résumé des résultats », « En résumé » n'en sont pas un. */
const BRIEF = /^(?:executive summary|(?:mon |le |english |extended )?(?:resumes?|abstracts?|summary)(?: (?:et|and|in|en|de|du|des|la|le|l|ma|mon|cette|ce|these|memoire|rapport|stage|projet|article|etude|recherche|francais|anglais|english|general|long|court|etendu|substantiel|executif|analytique|vulgarise|abstracts?|summary|resumes?|mots?|cles?|keywords?|key|words|signes|caracteres|\d+))*)$/;
const WITHIN = /^(?:contexte|objectifs?|buts?|(?:materiels?|patients?)(?: et methodes?)?|methodes?|resultats?|discussion|conclusions?|mots cles|keywords|background|aims?|objectives?|methods?|results)$/;     // ses petits titres à lui
const BRIEFLY = 850;             // mots : au-delà, ce n'est plus un résumé, c'est que le titre suivant n'a pas été vu
/** Où l'on est dans un résumé : de son titre au titre suivant, même d'un rang plus bas (dans un PDF, un « Résumé » mieux classé que les chapitres les emporterait tous). */
function briefs(title) {
  let [left, rank] = [0, 0];
  const opens = (own, level = 0) => { if (own && !(left > 0 && level > rank && WITHIN.test(own))) [left, rank] = BRIEF.test(own) ? [BRIEFLY, level] : [0, 0]; };
  opens(title);
  return { opens, holds: text => { const n = countOf(text); const on = left > 0 && n <= left; left = on ? left - n : 0; return on; } };
}
/** Ses notes et ses citations : [[place, longueur, ce qu'on y lit]]. */
const notesIn = node => { const out = []; node.forEach((n, at) => { if (/^(?:footnote|citation)$/.test(n.type.name)) out.push([at, n.nodeSize, n.textContent]); }); return out; };

/** Ces parties-là ont le droit de rester générales. */
const OPEN = /^(introduction|conclusion|resume|abstract|avant propos|preface|prologue|epilogue|remerciement|dedicace)/;

/**
 * Les blocs d'un texte, dans l'ordre : [{ pos, text, kind, open }]. text a une lettre par position du document : la lettre i
 * se trouve à pos + 1 + i. kind : 'p', à relire ; 'h', un titre ; 'q', une citation longue ; '', ce qui ne se relit pas
 * (image, tableau, bibliographie). open : dans une introduction, une conclusion, un résumé. brief : dans un résumé. notes : ses notes et
 * ses citations, s'il en a. title : celui du chapitre.
 */
export function blocksOf(doc, title = '') {
  const out = [];
  const top = normalizeTitle(title);
  let skip = LISTS.test(top) ? -1 : 0;           // le niveau du titre qui ouvre une bibliographie : elle va jusqu'au suivant de ce niveau
  let open = OPEN.test(top);
  const brief = briefs(top);
  doc.descendants((node, pos, parent) => {
    const { name } = node.type;
    if (name === 'table' || name === 'figure') { out.push({ pos, text: '', kind: '', open }); return false; }
    if (!node.inlineContent) return true;
    const text = chars(node, n => (isBreak(n) ? '\n' : HOLE));
    if (name === 'heading') {
      const own = normalizeTitle(text);
      if (skip >= 0 && (!skip || node.attrs.level <= skip)) skip = LISTS.test(own) ? node.attrs.level : 0;
      brief.opens(own, node.attrs.level);
      open = OPEN.test(top) || OPEN.test(own);
    }
    const notes = notesIn(node);
    out.push({ pos, text, kind: name === 'heading' ? 'h' : skip || node.attrs.bib ? '' : parent.type.name === 'blockquote' ? 'q' : 'p', open, ...(brief.holds(name === 'heading' ? '' : text) ? { brief: true } : {}), ...(notes.length ? { notes } : {}) });
    return false;
  });
  return out;
}

/* Un texte copié d'un PDF arrive coupé à chaque ligne : une ligne, un paragraphe. */
const STOPS = /[.!?…:;]["»”’)\]\s\ufffc]*$/;
const LOWER = /^\s*["«“'(\[]?\s*\p{Ll}/u;
/** Le début d'un point de liste, d'une sous-partie (« 1.2 Méthode »), d'une note de bas de page (« 29 Barthes ») : la ligne d'avant s'arrête là. */
const LISTED = /^\s*(?:[•·▪●○◦*+–—-]\s|[\uE000-\uF8FF➢➤►▶✓✔❖◆◇■□→⇒‣⁃]|\(?\d{1,3}[.)]\s|\d{1,2}(?:\.\d{1,2})+\.?\s+[\p{Lu}«]|\d{1,3}\s+(?:\p{Lu}|«|https?:|www\.)|\(?[a-z]\)\s|(?:[a-h]|[ivx]{1,4})\.\s+(?!\d))/u;
/** Ces deux paragraphes se touchent-ils, dans le même cadre ? Deux puces d'une liste, non. */
const touching = (a, b) => a.pos >= 0 && a.pos + a.text.length + 2 === b.pos;
/**
 * Les lignes à recoller, en suites : [[premier bloc, dernier bloc]]. Aucune pour un texte ordinaire. Un tel texte se reconnaît à ses
 * lignes de même largeur qui s'arrêtent au milieu d'une phrase, que la suivante continue.
 */
export function cutLines(blocks) {
  const size = b => b.text.trim().length;
  // Un numéro de page reste seul. Un en-tête aussi : il revient de page en page, aux chiffres près
  const same = blocks.map(b => (b.kind === 'p' && size(b) > 8 && /\p{L}{3}/u.test(b.text) ? low(b.text.trim()).replace(/\d+/g, '#') : ''));
  const times = new Map();
  for (const s of same) if (s) times.set(s, (times.get(s) || 0) + 1);
  const line = blocks.map((b, i) => b.kind === 'p' && size(b) > 0 && !/^\W*\d{1,4}\W*$/.test(b.text) && !(times.get(same[i]) > 2));
  const goes = i => line[i] && line[i + 1] && touching(blocks[i], blocks[i + 1]) && !LISTED.test(blocks[i + 1].text);
  const cut = [];
  for (let i = 0; i + 1 < blocks.length; i++) if (goes(i) && !STOPS.test(blocks[i].text) && LOWER.test(blocks[i + 1].text)) cut.push(size(blocks[i]));
  const wide = cut.sort((a, b) => a - b)[cut.length >> 1] || 0;
  if (cut.length < 5 || wide < 30 || wide > 140 || cut.filter(n => Math.abs(n - wide) < wide / 4).length < cut.length * 0.7) return [];
  const full = b => size(b) > wide * 0.85;
  // Une phrase finie au bout d'une ligne : le paragraphe continue si le mot suivant n'y tenait plus
  const most = cut[Math.floor(cut.length * 0.9)];
  const tight = (a, b) => size(a) + 1 + /^\S*/.exec(b.text.trim())[0].length > most;
  const joins = i => goes(i) && size(blocks[i]) < wide * 1.35 && size(blocks[i + 1]) < wide * 1.35
    && (STOPS.test(blocks[i].text) ? tight(blocks[i], blocks[i + 1]) && (full(blocks[i + 1]) || STOPS.test(blocks[i + 1].text)) : full(blocks[i]) || LOWER.test(blocks[i + 1].text));
  const out = [];
  for (let i = 0; i + 1 < blocks.length; i++) {
    if (!joins(i)) continue;
    const last = out[out.length - 1];
    if (last && last[1] === i) last[1]++; else out.push([i, i + 1]);
  }
  return out;
}
/* Un trait d'union au bout d'une ligne : celui d'un mot composé (« au-delà ») reste, celui d'un mot coupé (« conver-sation ») s'en va. « moi-tié »,
   « ci-toyen », « individuel-les » sont des mots coupés : on ne garde le trait que devant ou derrière ce qui ne finit ou ne commence aucun mot. */
const HYPHENED = /^(?:là|quatre|vingt|soixante|quelques|rendez|savoir|demi|semi|quasi|avant|après|arrière|non|centre|mots?|chefs?|grands?|petits?|compte|pseudo)-|^sous-(?!cri|tract|traire)|^ci-(?=après|joint|contre|inclus|gît)|^mi-(?=chemin|temps|parcours)|^socio-(?=[aeéiou])|^faits?-divers|-à-|^week-end/u;
const INVERTED = /^(?:il|elle|on|ils|elles|je|tu|nous|vous|ce|t|là|ci|même|mêmes|y|en|être|delà|dessus|dessous|dedans|dehors|devant|derrière)(?![\p{L}\p{N}])/u;
/** Tous les mots d'un texte, en minuscules : pour savoir s'il écrit ailleurs « bien-être » ou « bienêtre ». */
export const lexicon = blocks => new Set(blocks.flatMap(b => low(b.text).replace(/\u2010/g, '-').match(WORD) || []));
/** Entre deux lignes recollées : ce qui s'ôte à la fin de l'une, au début de l'autre, et ce qui se met à la place. words : lexicon() du texte. */
export function seam(a, b, words = new Set()) {
  const [end] = /\s*$/.exec(a);
  const [head] = /^\s*/.exec(b);
  const one = low(a.slice(0, a.length - end.length)).replace(/\u2010/g, '-');
  const two = b.slice(head.length);
  if (!/[\p{L}\p{N}][-\u00ad]$/u.test(one) || !/^[\p{L}\p{N}]/u.test(two)) return [end.length, head.length, ' '];
  const [whole, cut] = [[end.length, head.length, ''], [end.length + 1, head.length, '']];
  if (/\u00ad$/.test(one)) return cut;
  if (!/^\p{Ll}/u.test(two) || /\p{N}-$/u.test(one)) return whole;                           // « Saint-Aubin », « 1914-1918 »
  const [first] = /[\p{L}\p{N}-]+$/u.exec(one);
  const [next] = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/u.exec(low(two));
  if (words.has(first + next)) return whole;
  if (words.has(first.slice(0, -1) + next)) return cut;
  return /-.*-$/.test(first) || HYPHENED.test(first + next) || INVERTED.test(next) ? whole : cut;
}

/** Un document qui n'est pas dans l'éditeur, [{ text, kind, level }], dans la même forme : ses bibliographies ne se relisent pas non plus. */
export function blocksFrom(items) {
  let skip = 0;
  const brief = briefs('');
  return items.map(({ text, kind, level = 1 }) => {
    const own = kind === 'h' ? normalizeTitle(text) : '';
    if (kind === 'h' && (!skip || level <= skip)) skip = LISTS.test(own) ? level : 0;
    brief.opens(own, level);
    return { pos: -1, text, kind: kind !== 'h' && skip ? '' : kind, open: false, ...(brief.holds(kind === 'h' ? '' : text) ? { brief: true } : {}) };
  });
}

/* ------------------------------------------------------------
   UN PARAGRAPHE
------------------------------------------------------------ */
/** Apostrophes droites, espaces ordinaires, sans changer la longueur : les places restent justes. */
export const plain = s => s.replace(/[’‘ʼ]/g, '\'').replace(/[\u00A0\u202F\u2009]/g, ' ');
/** En minuscules, sans changer la longueur non plus (« İ » en ferait deux lettres). */
export const low = s => { const t = s.toLowerCase(); return t.length === s.length ? t : Array.from(s, c => (c.toLowerCase().length === c.length ? c.toLowerCase() : c)).join(''); };

const WORD = /[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*/gu;
const LETTER = /[\p{L}\p{N}]/u;
export const countOf = s => (s.match(WORD) || []).length;

/** Ce qui est entre guillemets : [{ a, b, open }], guillemets compris. Des guillemets dans des guillemets n'en font qu'un ; open : jamais refermé. */
export function quotesIn(s) {
  const out = [];
  if (!/[«“"]/.test(s)) return out;
  let deep = 0;
  let from = -1;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '«' || c === '“') { if (!deep++) from = i; }
    else if ((c === '»' || c === '”') && deep) { if (!--deep) out.push({ a: from, b: i + 1, open: false }); }
    else if (c === '"' && !deep && !LETTER.test(s[i - 1] || '')) {              // après un chiffre, ce sont des pouces
      const end = s.indexOf('"', i + 1);
      if (end > 0) { out.push({ a: i, b: end + 1, open: false }); i = end; }
    }
  }
  if (deep) out.push({ a: from, b: s.length, open: true });
  return out;
}
/** Ce qui est cité n'est pas de la personne : on le cache, sans déplacer le reste. */
export function unquoted(s) {
  let out = '';
  let at = 0;
  for (const { a, b, open } of quotesIn(s)) { const end = open ? b : b - 1; out += s.slice(at, a + 1) + HOLE.repeat(end - a - 1); at = end; }
  return at ? out + s.slice(at) : s;
}

const SHORT = new Set('M Mme MM Mlle Dr Pr cf p pp ex etc chap art vol éd ed eds dir fig av op ibid al n no t coll trad s env resp St Ste vs tab sect réf suppl N P'.split(' '));
/** Le point en i est celui d'un mot abrégé, d'une initiale, de « J.-C. » : la phrase continue. */
function shortened(s, i) {
  const [word] = /\p{L}*$/u.exec(s.slice(Math.max(0, i - 6), i));
  const next = s.slice(i + 1, i + 3);
  if (word === 'C' && /J\.-?$/.test(s.slice(Math.max(0, i - 4), i - 1))) return true;
  return (SHORT.has(word) && /^\s?\S/.test(next)) || (/^\p{Lu}$/u.test(word) && /^\s?\p{Lu}/u.test(next));
}
const STARTS = /^[«"“'(\[]?\s?[\p{Lu}\d\ufffc]/u;
/** Une phrase finit-elle avant ce blanc (de a à b) et une autre commence-t-elle après ? */
function between(s, a, b) {
  let i = a - 1;
  while (s[i] === HOLE) i--;                                       // l'appel de note qui suit le point
  if (/[»"”)]/.test(s[i])) { i--; if (/\s/.test(s[i])) i--; }
  return /[.!?…]/.test(s[i] || '') && !(s[i] === '.' && shortened(s, i)) && STARTS.test(s.slice(b, b + 4));
}
/** Les phrases d'un paragraphe : [[début, fin]]. */
export function sentencesOf(s) {
  const out = [];
  let from = 0;
  const push = to => { if (/\p{L}/u.test(s.slice(from, to))) out.push([from, to]); };
  for (const m of s.matchAll(/\s+/g)) {
    const end = m.index + m[0].length;
    if (!m[0].includes('\n') && !between(s, m.index, end)) continue;
    push(m.index);
    from = end;
  }
  push(s.length);
  return out;
}

/* Les expressions de relecture-fr.js, prêtes à servir : une seule par famille, dont chaque branche garde son rang. D'abord le sens
   propre (not), sans rang : l'expression le reconnaît, et passe. */
const READY = RULES.filter(r => !r.tail).map(rule => {
  const { not = [], alone = [], along = [] } = rule;
  const all = [...not.map(x => `(?:${x})`), ...[...alone, ...along].map(x => `(${x})`)];
  return { rule, rare: alone.length, re: new RegExp(`(?:${all.join('|')})${rule.bare ? '' : `(?![${LETTERS}\\d])`}`, 'g') };
});
const TAIL = RULES.find(r => r.tail);
const LAST = new RegExp(`,\\s(?:tout en |ainsi |et )?(?:(${TAIL.alone.join('|')})|(${TAIL.along.join('|')}|permettant))(?![${LETTERS}])[^.;!?:]{4,}$`);
/** Une source : une année, un renvoi entre parenthèses, un numéro entre crochets, une note, une citation. */
const SOURCE = /\((?:[^()]*\d{4}[^()]*|cf\.|voir[^()]*)\)|\[\d+\]|\ufffc/;

/** Les formules d'un texte en minuscules : [{ rule, key, a, b, alone }]. key : l'expression qui l'a trouvée. */
function hitsIn(s) {
  const out = [];
  for (const { rule, rare, re } of READY) {
    re.lastIndex = 0;
    for (let m = re.exec(s); m; m = re.exec(s)) {
      const a = m.index + (rule.id === 'trois-par-trois' && !LETTER.test(m[0][0]) ? 1 : 0);    // le blanc d'avant la liste
      if (!rule.bare && LETTER.test(s[a - 1] || '')) { re.lastIndex = a + 1; continue; }       // au milieu d'un mot
      const rank = m.findIndex((x, i) => i && x !== undefined) - 1;
      if (rank < 0) continue;
      let b = m.index + m[0].length;
      while (rule.id === 'trois-par-trois' && LETTER.test(s[b] || '')) b++;                    // le dernier mot, en entier
      out.push({ rule, key: `${rule.id} ${rank}`, a, b, alone: rank < rare });
    }
  }
  return out;
}
/** « …, renforçant ainsi la cohésion » : le bout ajouté à la fin d'une phrase, ou null. */
function tailIn(s, a, b) {
  const text = s.slice(a, b).replace(/[.!?…»"”)\s\ufffc]+$/, '');
  const m = LAST.exec(text);
  if (!m || m[0].slice(0, 26).includes('permettant')) return null;
  return { rule: TAIL, key: `${TAIL.id} ${m[1] || m[2]}`, a: a + m.index + 2, b: a + text.length, alone: !!m[1] };
}

const known = new Map();
/** Un paragraphe lu : ses phrases, [{ a, b, words, hits, source }]. Gardé : le même texte ne se relit pas. */
export function study(text) {
  let got = known.get(text);
  if (got) return got;
  const s = plain(text);
  const small = low(unquoted(s));
  const hits = hitsIn(small);
  got = sentencesOf(s).map(([a, b]) => {
    const tail = tailIn(small, a, b);
    return { a, b, words: countOf(s.slice(a, b)), hits: hits.filter(h => h.a >= a && h.a < b).concat(tail || []).sort((x, y) => x.a - y.a), source: SOURCE.test(low(s.slice(a, b))) };
  });
  if (known.size >= KEPT) known.delete(known.keys().next().value);
  known.set(text, got);
  return got;
}

/* ------------------------------------------------------------
   LES PASSAGES
------------------------------------------------------------ */
/**
 * Des phrases qui se suivent, environ 150 mots : [{ from, to, words, lines: [[bloc, phrase]], solid }]. Un titre en commence un
 * autre. solid : une citation longue, une image ou un tableau s'y trouve.
 */
export function passagesOf(blocks) {
  const out = [];
  let p = null;
  blocks.forEach(({ text, kind }, i) => {
    if (kind === 'h') p = null;
    if (kind !== 'p') { if (p) p.solid = true; return; }
    for (const line of study(text)) {
      if (!p) out.push(p = { from: [i, line.a], to: null, words: 0, lines: [], solid: false });
      p.to = [i, line.b];
      p.words += line.words;
      p.lines.push([i, line]);
      if (p.words >= PASSAGE) p = null;
    }
  });
  return out;
}

/** Les familles présentes dans un passage : Map, règle → ses formules, [{ i, line, hit }]. free(hit, i, line) : celle-ci ne compte pas. */
export function motifsOf({ lines }, free = () => false) {
  const all = new Map();
  for (const [i, line] of lines) for (const hit of line.hits) {
    if (free(hit, i, line)) continue;
    if (!all.has(hit.rule)) all.set(hit.rule, []);
    all.get(hit.rule).push({ i, line, hit });
  }
  if (lines.some(([, line]) => line.source)) for (const r of [...all.keys()]) if (r.unless) all.delete(r);
  return all;
}
/** La famille compte-t-elle dans ce passage ? */
export const counts = ([rule, found]) => found.length >= (rule.need || 1);

/* « Rien de vérifiable » : tout ce qui peut passer pour un nombre, un nom, une source, un exemple ou un avis l'écarte. Mesuré
   sur 2 700 passages écrits par des personnes : un sur cent (README, « La relecture »). */
const FIRM = [
  /[\d«“"\ufffc]/,
  /[^.!?…»"”)\s][»"”)]? ?[(\[]?\s?(?:\p{L}')?\p{Lu}/u,                                                       // une majuscule en cours de phrase
  /\((?:cf\.|voir|p\.)/i,
  /(?:^|[^\p{L}\p{N}])(?:deux|trois|quatre|cinq|six|sept|huit|neuf|dix|onze|douze|treize|quatorze|quinze|seize|vingt|trente|quarante|cinquante|soixante|cent|mille|moitié|tiers|quart|(?:di|douz|quinz|vingt|trent|quarant|cinquant|soixant|cent)aines?|milliers?|millions?|double|triple|premi(?:er|ère)s?|second(?:e|s|es)?|\p{L}+ièmes?)(?!\p{L})/iu,
  /(?:^|[^\p{L}])(?:exemples?|ainsi, |c'est le cas|comme (?:le|la|les|l'|un|une|dans|en)|tel(?:s|le|les)? que?|notamment|à savoir|entre autres|soit |en particulier|surtout|illustr\p{L}+)(?!\p{L})/iu,
  /(?:^|[^\p{L}])(?:je|j'|nous|mon|ma|mes|notre|nos)(?!\p{L})/iu,
];
const FRENCH = /(?:^|[^\p{L}])(?:le|la|les|des|et|est|dans|que|une)(?!\p{L})/giu;
/** La part de petits mots français : un texte écrit dans une autre langue n'en a presque aucun. */
const frenchShare = s => (s.match(FRENCH) || []).length / Math.max(1, countOf(s));

const cut = (blocks, [i, line]) => plain(blocks[i].text).slice(line.a, line.b);
function vague(blocks, p) {
  if (p.words < PASSAGE || p.solid || p.lines.some(([i, line]) => line.source || blocks[i].open)) return false;
  const s = p.lines.map(l => cut(blocks, l)).join(' ');
  return !FIRM.some(re => re.test(s)) && frenchShare(s) > 0.12;
}

/** Est-ce du français ? Une réponse seulement quand il y a de quoi en juger (cent mots). */
export function isFrench(blocks) {
  const s = blocks.filter(b => b.kind === 'p').map(b => plain(b.text)).join(' ');
  return countOf(s) < 100 || frenchShare(s) > 0.06;
}

/* ------------------------------------------------------------
   CE QUE L'ON EN DIT
------------------------------------------------------------ */
/** « un décor très général, de grands verbes et un mot qui vante » */
const listed = names => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}`);
const capital = s => s.charAt(0).toUpperCase() + s.slice(1);
const NOTHING = 'rien-de-verifiable';

/** L'empreinte d'une phrase : elle se retrouve, même déplacée. Son texte n'est pas gardé. */
const printOf = (blocks, i, line) => { if (line.print === undefined) line.print = sentencePrint(blocks[i].text.slice(line.a, line.b)); return line.print; };

/** Les expressions que la personne ne veut plus voir signalées, d'après ce qui en est gardé (« ton-de-brochure fascinant »). */
export function mutedKeys(said) {
  const out = new Set();
  for (const one of said) {
    const id = one.split(' ', 1)[0];
    const words = one.slice(id.length + 1);
    out.add(one);                                                                    // un participe, une famille entière
    // « joue un rôle clé » vaut pour « jouent un rôle clé » : on retient l'expression qui l'avait trouvé
    if (words) for (const h of hitsIn(words)) if (h.rule.id === id) out.add(h.key);
  }
  return out;
}

/**
 * Les remarques sur le style d'un texte, dans l'ordre (leur forme : en tête de ce fichier).
 * kept : les nombres de « Je garde » ; muted : mutedKeys() ; tale : un livre, où rien n'a besoin d'être vérifiable.
 */
export function remarksOf(blocks, { kept = new Set(), muted = new Set(), tale = false } = {}) {
  const out = [];
  const say = (rule, found, i) => (rule.tail ? found.hit.key : rule.bare && !found.hit.alone ? rule.id : `${rule.id} ${low(plain(blocks[i].text)).slice(found.hit.a, found.hit.b)}`);
  const push = (from, to, found, texts) => {
    const all = found.slice().sort((x, y) => x.i - y.i || x.hit.a - y.hit.a);
    out.push({
      kind: 'style', from, to, marks: all.map(({ i, hit }) => [i, hit.a, hit.b]), ...texts,
      keep: [...new Set(all.map(({ i, line }) => printOf(blocks, i, line)))], mute: [...new Set(all.map(f => say(f.hit.rule, f, f.i)))],
    });
  };
  for (const p of passagesOf(blocks)) {
    const motifs = [...motifsOf(p, (hit, i, line) => muted.has(hit.key) || muted.has(hit.rule.id) || kept.has(printOf(blocks, i, line)))];
    const full = p.words >= SHORTEST ? motifs.filter(counts).filter(([rule]) => rule.id !== 'reste-de-chatbot') : [];
    if (full.length > 1) {
      const names = full.map(([rule, found]) => [rule.few, Math.min(...found.map(f => f.i * 1e6 + f.hit.a))]).sort((x, y) => x[1] - y[1]).map(([few]) => few);
      // Avec elles, ce qui se serait signalé seul : une fois ce passage gardé ou écarté, on n'y revient pas
      push(p.from, p.to, motifs.flatMap(m => (full.includes(m) ? m[1] : m[0].id === 'reste-de-chatbot' ? [] : m[1].filter(f => f.hit.alone))), {
        title: capital(listed(names.length > 3 ? [...names.slice(0, 2), 'd\'autres formules'] : names)),
        why: names.length > 2 ? 'Ce passage est très passe-partout.' : 'Des formules que l\'on trouve partout, l\'une près de l\'autre.',
        tip: names.length > 2 ? 'Remplacez ces formules par des faits, des noms, des exemples à vous.' : 'Remplacez-en une par un fait, un nom ou un exemple à vous.',
      });
    }
    // Seules : ce qui reste d'un copier-coller, toujours ; une formule rare, quand le passage n'a rien d'autre
    for (const [rule, found] of motifs) {
      const alone = found.filter(f => f.hit.alone);
      if (!alone.length || (full.length > 1 && rule.id !== 'reste-de-chatbot')) continue;
      const { i, line } = alone[0];
      const last = alone[alone.length - 1];
      push([i, line.a], [last.i, last.line.b], alone, { title: rule.name, why: rule.why, tip: rule.tip });
    }
    if (full.length < 2 && !tale && !muted.has(NOTHING) && vague(blocks, p)) {
      const print = printOf(blocks, ...p.lines[0]);
      if (!kept.has(print)) {
        out.push({ kind: 'style', from: p.from, to: p.to, marks: [], title: 'Rien de vérifiable dans ce passage', why: 'Ni nombre, ni nom, ni source, ni exemple.', tip: 'Ajoutez-en un : c\'est ce que l\'on retiendra.', keep: [print], mute: [NOTHING] });
      }
    }
  }
  return out.sort((x, y) => x.from[0] - y.from[0] || x.from[1] - y.from[1]);
}
