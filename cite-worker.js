/* ============================================================
   L'OUVRIER DES CITATIONS — il met en forme toutes les citations d'un livre et sa bibliographie, à côté de la page (bib.js
   l'appelle) : un gros texte lui demande deux à trois secondes sur un téléphone, et la frappe, elle, n'attend pas.
   Il ne lit que des fichiers du site (vendor/citeproc, vendor/csl) : rien n'est envoyé nulle part.

   Ouvrier « classique » : citeproc-js est un script ordinaire, qui finit par « module.exports = CSL ». Il déclare lui-même
   le nom CSL : ne pas le reprendre ici.
============================================================ */
self.module = {};
const files = new Map();                 // adresse → le contenu d'un style, ou celui de la langue

async function read(url) {
  if (!files.has(url)) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url} : ${res.status}`);
    files.set(url, await res.text());
  }
  return files.get(url);
}

/**
 * Tout, d'un coup : les citations dans l'ordre du livre et la bibliographie, { cites: [[numéro, HTML]], entries: [[fiche, HTML]] }.
 * Un moteur neuf à chaque fois, et une copie des citations, qu'il annote : rien ne reste d'un calcul à l'autre. La langue est
 * imposée, sinon le style suit la sienne.
 */
function compute(style, locale, items, citations) {
  const engine = new self.module.exports.Engine({ retrieveLocale: () => locale, retrieveItem: id => items[id] }, style, 'fr-FR', true);
  const cites = engine.rebuildProcessorState(JSON.parse(JSON.stringify(citations)), 'html', []).map(([id, , html]) => [id, html]);
  const list = engine.makeBibliography();
  return { cites, entries: list ? list[1].map((html, i) => [list[0].entry_ids[i][0], html]) : [] };
}

/** Une fiche que le moteur refuse n'empêche pas les autres : elle cède sa place à une fiche vide, et bad la nomme. */
function careful(style, locale, items, citations) {
  try { return compute(style, locale, items, citations); } catch (e) {
    const alone = id => [{ citationID: '1', properties: { noteIndex: 0 }, citationItems: [{ id }] }];
    const bad = Object.keys(items).filter(id => { try { compute(style, locale, items, alone(id)); return false; } catch { return true; } });
    if (!bad.length) throw e;
    return { ...compute(style, locale, { ...items, ...Object.fromEntries(bad.map(id => [id, { id, type: 'book' }])) }, citations), bad };
  }
}

self.onmessage = async ({ data: m }) => {
  let out;
  try {
    if (!self.module.exports) importScripts(m.engine);
    const [style, locale] = await Promise.all([read(m.style), read(m.locale)]);
    out = careful(style, locale, m.items, m.citations);
  } catch (e) { out = { error: String((e && e.message) || e) }; }
  self.postMessage({ n: m.n, ...out });
};
