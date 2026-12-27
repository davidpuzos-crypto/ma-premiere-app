/* ============================================================
   FAUX SERVICES — HAL, Wikipédia et OpenAlex, joués par quelques documents inventés
   Pour les essais de la recherche en ligne (plagiat.test.mjs et e2e.cjs) : mêmes adresses, mêmes demandes, mêmes réponses que les
   vrais, et rien ne sort de la machine. Les textes sont fabriqués ici, mot après mot : aucun n'est de quelqu'un d'autre.
============================================================ */
import assert from 'node:assert/strict';

const VOCABULARY = Object.fromEntries(Object.entries({
  who: 'marchands meuniers bateliers tisserands potiers bergers libraires charpentiers vignerons drapiers cordiers teinturiers verriers tonneliers porteurs passeurs saisonniers colporteurs forgerons greffiers',
  how: 'patients prudents silencieux méfiants fatigués généreux obstinés discrets bavards pressés prospères endettés voisins anciens étrangers réputés solitaires habiles matinaux inquiets',
  does: 'surveillaient comptaient échangeaient réparaient transportaient négociaient préparaient rangeaient refusaient réclamaient observaient partageaient mesuraient cachaient vendaient remplaçaient nettoyaient empruntaient rassemblaient dispersaient',
  so: 'souvent parfois toujours rarement ensemble lentement secrètement jadis prudemment volontiers',
  some: 'plusieurs quelques certaines',
  what: 'étoffes barriques lanternes semences poteries mesures charrettes balances fourrures épices voiles tuiles monnaies clôtures récoltes couvertures cordes faïences enclumes quenouilles',
  like: 'humides précieuses abîmées lourdes rares colorées fragiles incomplètes oubliées minuscules coûteuses rapiécées solides poussiéreuses modestes volumineuses brillantes usées parfumées ordinaires',
  by: 'derrière devant dans sous vers',
  one: 'chaque cette une',
  where: 'halle rivière chapelle citadelle fontaine scierie grange taverne frontière vallée passerelle bibliothèque auberge carrière clairière jetée muraille ruelle tannerie digue',
  old: 'étroite délabrée paisible sombre lointaine fortifiée abandonnée bruyante isolée familière venteuse pavée inondée fleurie escarpée discrète rustique ombragée fréquentée silencieuse',
  when: 'pendant avant après depuis durant',
  time: 'moissons foires inondations vendanges disettes processions enchères gelées veillées tempêtes',
}).map(([k, v]) => [k, v.split(' ')]));
/** Un hasard qui redonne toujours la même suite. */
export function dice(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), a | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Un paragraphe inventé d'environ n mots : des phrases de quinze mots, qui n'ont jamais cinq mots de suite en commun, ou presque. */
export function invent(rnd, n) {
  const one = k => VOCABULARY[k][Math.floor(rnd() * VOCABULARY[k].length)];
  let s = '';
  while (s.split(' ').length < n) s += `${s ? ' ' : ''}Les ${['who', 'how', 'does', 'so', 'some', 'what', 'like', 'by', 'one', 'where', 'old', 'when', 'some', 'time'].map(one).join(' ')}.`;
  return s;
}
/** Quelques mots remplacés au hasard (share : leur part), comme quelqu'un qui retouche. */
export const retouch = (text, share, rnd) => text.split(' ').map(w => (rnd() < share && /^\p{Ll}{3,}$/u.test(w) ? 'fabuleux terrible lointain curieux immense timide'.split(' ')[Math.floor(rnd() * 6)] : w)).join(' ');

const norm = s => ` ${String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
const holds = (doc, phrase) => (doc.norm || (doc.norm = norm(`${doc.title} . ${doc.text}`))).includes(norm(phrase));
/** OpenAlex : une apostrophe ne sépare pas deux mots, « l'école » en est un seul. */
const joined = s => ` ${(String(s).normalize('NFKD').replace(/\p{M}/gu, '').replace(/[’ʼ]/g, '\'').toLowerCase().match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) || []).join(' ')} `;
const has = (doc, phrase) => (doc.joined || (doc.joined = joined(`${doc.title} . ${doc.text}`))).includes(joined(phrase));
const said = s => (s.match(/"([^"]+)"/g) || []).map(x => x.slice(1, -1));

/** « (T AND (F OR T)) OR F » : vrai ou faux. */
const truth = s => {
  let x = s;
  for (let was = ''; was !== x;) { was = x; x = x.replace(/\(([TF])\)/g, '$1').replace(/([TF]) AND ([TF])/g, (_, a, b) => (a + b === 'TT' ? 'T' : 'F')).replace(/\(([TF](?: OR [TF])+)\)/g, (_, l) => (l.includes('T') ? 'T' : 'F')); }
  assert.match(x, /^[TF](?: OR [TF])*$/, 'une demande bien formée');
  return x.includes('T');
};

/** hal, wiki, alex : [{ id, title, by, year, text }]. Renvoie (adresse, corps) → la réponse, en objet. */
export function fakeServices({ hal = [], wiki = [], alex = [] } = {}) {
  return (url, body) => {
    const u = new URL(url);
    if (/archives-ouvertes/.test(u.host)) {
      const asks = [...body.keys()].filter(k => /^a\d+$/.test(k)).map(k => said(body.get(k))[0]);
      const only = (body.get('fq') || '').match(/\d+/g);
      const docs = hal.filter(d => !only || only.includes(String(d.id))).map(d => ({ d, yes: asks.map(q => holds(d, q)) })).filter(x => x.yes.some(Boolean)).sort((x, y) => y.yes.filter(Boolean).length - x.yes.filter(Boolean).length);
      return { response: { numFound: docs.length, docs: docs.slice(0, Number(body.get('rows'))).map(({ d, yes }) => ({ docid: String(d.id), producedDateY_i: d.year, ...(/title_s/.test(body.get('fl')) ? { title_s: [d.title], authFullName_s: [d.by], uri_s: d.url || `https://hal.science/hal-${d.id}` } : {}), ...Object.fromEntries(yes.map((v, k) => [`f${k}`, v])) })) } };
    }
    if (/wikipedia/.test(u.host)) {
      if (body.get('prop') === 'extracts') { const d = wiki.find(x => x.title === body.get('titles')); return { query: { pages: [d ? { title: d.title, extract: d.text } : { missing: true }] } }; }
      const hits = wiki.map(d => ({ d, q: said(body.get('srsearch')).find(q => holds(d, q)) })).filter(x => x.q);
      return { query: { searchinfo: { totalhits: hits.length }, search: hits.slice(0, 5).map(({ d, q }) => {
        const ws = d.text.split(/\s+/);
        const at = ws.findIndex((w, k) => norm(ws.slice(k, k + q.split(' ').length).join(' ')) === norm(q));
        return { title: d.title, snippet: ws.slice(Math.max(0, at - 8), at + 16).map((w, k) => (k === 8 ? `<span class="searchmatch">${w}</span>` : w)).join(' ') };
      }) } };
    }
    const filter = u.searchParams.get('filter') || '';
    const only = (filter.match(/openalex_id:(\w+)/) || [])[1];
    const what = filter.replace(/^openalex_id:\w+,?/, '').replace('fulltext.search.exact:', '');
    const docs = alex.filter(d => (!only || d.id === only) && (!what || truth(what.replace(/"([^"]+)"/g, (_, q) => (has(d, q) ? 'T' : 'F')))));
    const full = /display_name/.test(u.searchParams.get('select'));
    return { meta: { count: docs.length }, results: docs.slice(0, 5).map(d => ({ id: `https://openalex.org/${d.id}`, ...(full ? { display_name: d.title, publication_year: d.year, authorships: [{ author: { display_name: d.by } }], doi: d.url || null, primary_location: null } : {}) })) };
  };
}
