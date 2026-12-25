/* ============================================================
   LES SOURCES D'UN TEXTE — entre l'éditeur (write.js), la mise en forme (bib.js) et la bibliothèque Zotero (zotero.js)
   Chargé quand un style de citation est choisi, ou quand on veut citer.
     check        les citations du texte ouvert suivent le style et tout ce qui bouge ; les autres chapitres gardent leurs
                  mots d'avant, jusqu'à ce qu'on les ouvre
     forExport    un livre que l'on exporte : toutes ses citations dans le style choisi, et la bibliographie
     le reste     pour la fenêtre « Citer une source » : relier et chercher (library), choisir un style, citer, changer, retirer
   Aucune fenêtre ici, seulement un message quand le style change.
============================================================ */
import { Transform } from './vendor/prosemirror/pm.js';
import * as P from './paper.js';
import * as B from './bib.js';
import { changeCite, citeAt, citesToMarks, insertCite, isFixed, placeCites, reciteOn, removeCite } from './cites.js';
import { dropNote, noteView } from './footnotes.js';
import { toNode } from './schema.js';

const NONE = { cites: [], notes: 0 };
const EXPORT_WAIT = 8000;         // un export n'attend pas le moteur plus longtemps
const ZOTERO_WAIT = 4000;         // ni la bibliothèque
const RETRY = 60000;              // le moteur n'est pas là (hors ligne, jamais chargé) : on ne le redemande pas à chaque frappe
const sleep = ms => new Promise(r => setTimeout(r, ms));

/** Une source choisie ({ item, page, alone }) → ce qu'une citation en garde. page : ce qui est tapé dans « Page » ; si rien n'y a changé, l'endroit reste exactement celui qu'il était. */
function itemOf({ item, page, alone }) {
  const own = { ...item };
  delete own['suppress-author'];
  if (B.placeOf(item) !== B.bare(page)) { delete own.locator; delete own.label; Object.assign(own, B.placeIn(page)); }
  return { ...own, ...(alone ? { 'suppress-author': true } : {}) };
}

/**
 * env : ce que l'éditeur prête.
 *   conf(), save(réglages) : ceux des citations de ce projet (state.writer.cite) ; chapters() : ses chapitres, dans l'ordre du plan ;
 *   here() → { id, doc }, le texte ouvert tel qu'il est à l'écran, ou null s'il ne se modifie pas ici ; view() : son éditeur ;
 *   all() → ceux de l'appareil (texts.js) ; ready() : une promesse, tant que ceux du compte arrivent ;
 *   rewrite(id, build, save) : ne change que des citations (voir write.js) ; zotero(linked) : voir app.js ; toast ;
 *   run : l'ouvrier de bib.js, remplaçable pour les tests
 */
export function createSources(env) {
  const style = () => B.styleOf((env.conf() || {}).style);
  let lib = null;                 // la bibliothèque, une fois demandée
  let rest = null;                // les citations des autres chapitres : chapitre → { cites, notes }
  let turn = 1;                   // augmente quand autre chose que le texte ouvert a pu bouger
  let placed = 0;                 // le tour où chaque citation a été mise là où le style la veut
  let moved = false;              // … et si certaines ont changé de place
  let wanted = false;             // la personne vient de changer de style, ou une fiche dans Zotero : le texte ouvert s'enregistre avec
  let later = 0;
  let told = false;               // on a dit qu'une citation attend le réseau pour prendre son style
  const fresh = uris => (lib ? lib.fresh(uris) : null);

  /* ---------- le texte ouvert suit ---------- */
  const count = (doc, is) => (doc ? B.citesOf(doc, !!is.notes) : NONE);
  /** Celles des autres chapitres, gardées tant que rien n'y bouge (now : le tour où la question se pose). */
  async function others(is, now) {
    const all = rest || new Map([...await env.all()].map(([id, rec]) => [id, count(rec.doc, is)]));
    if (now === turn) rest = all;
    return all;
  }
  /** Toutes les citations du livre, dans l'ordre du plan ; doc : le texte ouvert, tel qu'il est ou tel qu'il serait. */
  const bookWith = (all, { id, doc }, is) => B.bookCites(env.chapters().map(c => ({ id: c.id, ...(c.id === id ? count(doc, is) : all.get(c.id) || NONE) })));
  async function read() {
    const now = turn;
    const is = style();
    await env.ready();            // sans les chapitres qui arrivent du compte, les numéros seraient faux
    const was = env.here();
    if (!is || !was || !B.citesOf(was.doc).cites.length) return null;
    const all = await others(is, now);
    const here = env.here();      // ce qui s'est tapé pendant ce temps compte aussi
    if (!here || here.id !== was.id) return null;
    return { id: here.id, turn: now, style: is, list: bookWith(all, here, is), rev: lib ? lib.rev() : 0, fresh };
  }
  /** Dans tr, les textes calculés pour ce chapitre. Une citation changée depuis le calcul attend le suivant. */
  function put(tr, id, list, made) {
    const live = new Set(B.citesOf(tr.doc).cites.map(c => c.csl));
    const texts = new Map();
    const refs = new Map();
    list.forEach((c, i) => {
      const d = c.ch === id && live.has(c.csl) && P.cslData(c.csl);
      if (!d || texts.has(d.citationID)) return;
      texts.set(d.citationID, made.texts[i] || []);
      if (made.now.has(i)) refs.set(d.citationID, made.now.get(i));
    });
    return reciteOn(tr, texts, refs);
  }
  const apply = (asked, made) => env.rewrite(asked.id, tr => {
    if (asked.style.notes) placeCites(tr, true);
    // Une note qui ne fait que citer revient dans le texte à l'ouverture ou quand le style change, pas pendant qu'on écrit la sienne
    else if (placed !== asked.turn && !noteView()) { placeCites(tr, false); placed = asked.turn; }
    if (tr.docChanged) moved = true;
    return put(tr, asked.id, asked.list, made);
  }, wanted);
  const follow = B.createFollow({ read, apply, run: env.run });
  /** Après chaque changement du texte ouvert. all : autre chose a pu bouger (un texte s'ouvre, arrive d'ailleurs, le plan, le style). Échoue si le moteur n'est pas là. */
  function check(all = false) {
    if (all) { turn++; rest = null; later = 0; }
    if (Date.now() < later) return Promise.resolve(false);
    return follow().catch(e => { later = Date.now() + RETRY; throw e; });
  }
  /** Tout de suite, après avoir cité. Sans moteur, la citation garde son texte provisoire : on le dit, une fois. */
  const soon = () => {
    later = 0;
    return check().catch(() => {
      if (!told) env.toast('Pas de connexion. Cette citation prendra votre style quand le réseau revient.', 'warn', { duration: 7000 });
      told = true;
    });
  };
  /** Tout, et ce qui change dans le texte ouvert est enregistré. */
  const renew = () => { wanted = true; return check(true).finally(() => { wanted = false; }); };

  /** Choisir un style, ou en changer. Les autres chapitres le prennent à leur ouverture et à l'export. Faux si le moteur n'a pas pu se charger : ce sera pour plus tard. */
  async function setStyle(id) {
    if (!B.styleOf(id)) return false;
    env.save({ style: id });
    moved = false;
    try { await renew(); } catch {
      env.toast('Pas de connexion. Vos citations prendront ce style quand le réseau revient.', 'warn', { duration: 7000 });
      return false;
    }
    if (moved) env.toast(style().notes ? 'Citations passées en notes de bas de page.' : 'Citations remises dans le texte.', 'success');
    return true;
  }
  /** Un fichier Word vient d'être importé : le style qu'il demande, si c'est l'un des nôtres et que la personne n'a encore rien choisi. */
  function adopt(word) {
    const asked = !style() && B.styleAsked(word);
    if (asked) env.save({ style: asked.id });
  }

  /* ---------- exporter ---------- */
  /** Tous les textes du livre, celui qui est ouvert pris à l'écran : [{ id, doc }]. */
  async function book() {
    const all = await env.all();
    const here = env.here();
    return env.chapters().map(({ id }) => ({ id, doc: here && here.id === id ? here.doc : (all.get(id) || {}).doc })).filter(c => c.doc);
  }
  /** La mise en forme d'un livre : list, puis { texts, entries, missing, now }. */
  async function whole(texts, is, more) {
    const list = B.bookCites(texts.map(({ id, doc }) => ({ id, ...B.citesOf(doc, !!is.notes) })));
    const job = B.jobOf(list, fresh);
    return { list, ...await B.format(job, is, { run: env.run, ...more }), now: job.now };
  }
  /**
   * chapters : [{ title, doc }], ce que l'on exporte. Rend { chapters, zotero, said, list } : une copie où toutes les citations sont dans le
   * style choisi, d'un bout à l'autre, avec leur bibliographie ; ce que Zotero en lira dans Word ; ce qui manque, et sinon ce qu'il en est de
   * la bibliographie. Sans style choisi, sans citation ou sans moteur, les textes partent tels quels : un export n'échoue jamais pour cela.
   * Un chapitre où un autre mot qu'une citation aurait changé part tel quel aussi, lui seul.
   */
  async function forExport(chapters) {
    const is = style();
    const { word } = env.conf() || {};
    const cites = chapters.map(c => B.citesOf(c.doc).cites.length > 0);
    if (!is || !cites.includes(true)) return { chapters, zotero: word || null, said: '' };
    const bibl = (word && word.bibl) || '';
    const zotero = { style: B.styleUrl(is), locale: 'fr-FR', noteType: is.notes ? 1 : 0, bibl };
    try {
      // Une fiche corrigée dans Zotero l'est aussi dans le fichier, si la bibliothèque est reliée ici et répond vite
      if (await env.zotero(true)) { const z = await library(); if (await z.open()) await Promise.race([z.refresh().catch(() => {}), sleep(ZOTERO_WAIT)]); }
      const trs = chapters.map((c, i) => (cites[i] ? placeCites(new Transform(toNode(c.doc)), !!is.notes) : null));
      const made = await whole(chapters.map((c, i) => ({ id: i, doc: trs[i] ? trs[i].doc : c.doc })), is, { wait: EXPORT_WAIT });
      const doubt = [];
      const done = chapters.map((c, i) => {
        if (!trs[i]) return c;
        const doc = P.cleanDoc(citesToMarks(put(trs[i], i, made.list, made).doc.toJSON()));
        if (JSON.stringify(P.printsOf(doc)) === JSON.stringify(P.printsOf(c.doc))) return { ...c, doc };
        doubt.push(c.title);
        return c;
      });
      const r = B.withBibliography(done, made.entries, { numbers: is.numbers, bibl });
      const said = doubt.length ? `Les citations de ${doubt.map(x => `« ${x} »`).join(', ')} sont restées telles quelles : ouvrez ${doubt.length > 1 ? 'ces textes' : 'ce texte'}, puis exportez de nouveau.`
        : made.missing > 1 ? `${made.missing} sources citées n'ont pas de fiche : elles manquent à la bibliographie.`
          : made.missing ? 'Une source citée n\'a pas de fiche : elle manque à la bibliographie.' : '';
      return { chapters: r.chapters, zotero, said, list: r.after ? `Vos sources y suivent ce que vous avez écrit sous « ${r.after} ».` : made.entries.length ? 'Bibliographie comprise.' : '' };
    } catch (e) {
      console.warn('Export : citations telles quelles,', e.message);
      const off = typeof navigator !== 'undefined' && navigator.onLine === false;
      return { chapters, zotero, said: off ? 'Pas de réseau : ni les citations ni la bibliographie n\'ont été mises à jour.' : 'Ni les citations ni la bibliographie n\'ont été mises à jour : réessayez dans un instant.' };
    }
  }

  /* ---------- la fenêtre « Citer une source » ---------- */
  /** La bibliothèque Zotero (zotero.js) : open, connect, refresh, search, recent, forget. Une fiche corrigée là-bas l'est aussi dans le texte. */
  async function library() {
    if (!lib) {
      const z = await env.zotero();
      const then = run => (...args) => run(...args).finally(() => { renew().catch(() => {}); });
      lib = { ...z, connect: then(z.connect), refresh: then(z.refresh) };
    }
    return lib;
  }
  /** Les sources déjà citées, comme un résultat de recherche : celles du texte ouvert d'abord, la dernière en tête. */
  async function cited() {
    const texts = await book();
    const here = env.here();
    const last = c => (here && c.id === here.id ? 1 : 0);
    const seen = new Set();
    const out = [];
    for (const { csl } of texts.sort((a, b) => last(a) - last(b)).flatMap(c => B.citesOf(c.doc).cites).reverse()) {
      for (const i of [...(P.cslData(csl) || { citationItems: [] }).citationItems].reverse()) {
        const uris = P.urisOf(i);
        const data = fresh(uris) || i.itemData;
        if (!data || uris.some(u => seen.has(u))) continue;
        for (const u of uris) seen.add(u);
        out.push({ ...B.describe(data), item: { id: i.id, uris, itemData: data } });
      }
    }
    return out;
  }
  const refOf = (list, properties = {}, citationID = P.randomId()) => JSON.stringify({ citationID, properties, citationItems: list.map(itemOf) });
  const roughOf = csl => B.rough(P.cslData(csl).citationItems);
  /** Le texte où l'on cite : la note ouverte, sinon le chapitre ; null s'il ne se modifie pas ici. */
  const where = () => (env.here() ? noteView() || env.view() : null);
  /**
   * La citation prête à prendre place : { view, tr, csl }. list : [{ item, page, alone }] ; edit : à la place de celle que l'on modifie,
   * sinon au curseur ou après les mots sélectionnés. Un style à notes la met en note, sauf dans une note ou une légende.
   * null si rien ne se cite ici, ou s'il manque une fiche.
   */
  function draft(list, edit) {
    const view = where();
    const inNotes = !!(style() || {}).notes;
    if (!view || !list.length || !list.every(({ item }) => item && item.itemData)) return null;
    const at = edit ? citeAt(view.state) : null;
    if (edit && !at) return null;
    const { citationID, properties } = at ? P.cslData(at.node.attrs.csl) : { properties: { inNote: (view === noteView() && !inNotes) || undefined } };
    const { inNote, unsorted } = properties || {};
    const csl = refOf(list, { inNote, unsorted }, citationID);
    const tr = at ? changeCite(view.state, at, csl, roughOf(csl)) : insertCite(view.state, csl, roughOf(csl), inNotes);
    return tr && { view, tr, csl };
  }
  /** Ce qu'elle donnera là où elle sera, « Ibid. » compris, en morceaux de texte. [] avec un style à numéros, ou sans moteur. */
  async function preview(list, edit = false) {
    const is = style();
    const d = is && !is.numbers ? draft(list, edit) : null;
    if (!d) return [];
    let { doc } = d.tr;
    if (d.view === noteView()) {            // la note ouverte est celle qui est sélectionnée dans le texte
      const { tr, selection: { from, to, node } } = env.view().state;
      doc = tr.replaceWith(from, to, node.copy(doc.content)).doc;
    }
    const { id } = env.here();
    try {
      const all = bookWith(await others(is, turn), { id, doc }, is);
      const { texts } = await B.format(B.jobOf(all, fresh), is, { run: env.run });
      return texts[all.findIndex(c => c.ch === id && c.csl === d.csl)] || [];
    } catch (e) { console.warn('Aperçu :', e.message); return []; }
  }
  async function place(d) {
    if (!d) return false;
    d.view.dispatch(d.tr);
    d.view.focus();
    await soon();
    return true;
  }
  const insert = list => place(draft(list, false));
  /** Elle cite autre chose, ou une autre page. Un texte retouché à la main dans Word redevient celui du style. */
  const change = list => place(draft(list, true));
  /** La citation sélectionnée, ou la seule de la note ouverte : { list, fixed }, ou null. fixed : son texte a été retouché à la main, dans Word. */
  function current() {
    const view = where();
    const at = view && citeAt(view.state);
    if (!at) return null;
    const { csl } = at.node.attrs;
    return { list: P.cslData(csl).citationItems.map(i => ({ ...B.describe(i.itemData), item: i, page: B.placeOf(i), alone: !!i['suppress-author'] })), fixed: isFixed(csl) };
  }
  /** Elle s'en va, et sa note avec elle si rien d'autre n'y est écrit. */
  function remove() {
    const view = where();
    const at = view && citeAt(view.state);
    if (!at) return false;
    const { doc } = view.state;
    if (view === noteView() && !/[\p{L}\p{N}]/u.test(doc.textBetween(0, at.pos) + doc.textBetween(at.pos + at.node.nodeSize, doc.content.size))) dropNote();
    else { view.dispatch(removeCite(view.state, at)); view.focus(); }
    return true;
  }
  /** « Voir la bibliographie » : celle de tout le livre, { list: [des morceaux de texte], missing }. Échoue sans moteur. */
  async function bibliography() {
    const is = style();
    const { entries, missing } = await whole(await book(), is);
    return { list: entries.map(e => e.runs), missing };
  }

  /** Tant qu'aucun n'est choisi : celui des nôtres qui ressemble au style du fichier Word importé, ou null. */
  const wordStyle = () => (style() ? null : B.styleLike((env.conf() || {}).word));

  return { check, forExport, adopt, library, style, wordStyle, setStyle, cited, preview, insert, current, change, remove, bibliography };
}
