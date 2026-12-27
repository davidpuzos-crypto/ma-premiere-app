/* ============================================================
   LES TEXTES — où vit ce qui est écrit dans l'éditeur (« Écrire »)

   Toujours sur l'appareil (IndexedDB « jdb-texts »), à chaque frappe ou presque : rien n'attend le réseau.
   En plus, si la personne l'a choisi (mode « account »), dans son compte :
     users/{uid}/texts/{chapitre}          { v, z, w, c, at, rev, dev, was, title, mv, vers: [{ id, t, w, n, k }] }
     users/{uid}/texts/{chapitre}/v/{id}   { t, w, n, k, z }                         (une version gardée)
   z est le texte entier (JSON) compressé : quatre à cinq fois moins de place, et un chapitre tient toujours dans un
   document. Un navigateur qui ne sait pas compresser l'envoie tel quel, dans body. Ce qui ne peut pas être lu ici
   (navigateur trop ancien, format plus récent que cette version du site) n'est jamais remplacé : voir « blocked ».

   Sur la fiche d'un texte, deux drapeaux : dirty (le texte a changé depuis le dernier envoi) et vd (seule la
   liste des versions a changé). Les deux déclenchent un envoi ; seul dirty compte pour décider d'un conflit,
   sinon une simple version gardée à l'ouverture passerait pour une modification du texte.

   Deux appareils : chaque envoi porte un numéro (rev) et le nom de l'appareil (dev). Quand le compte en sait
   plus que l'appareil, le texte du compte est repris ; si l'appareil avait lui aussi des modifications non
   envoyées (ou si l'autre appareil a écrit par-dessus son envoi), le plus récent des deux reste le texte en
   cours et l'autre est gardé dans l'historique, ici et dans le compte. Rien n'est jamais écrasé sans copie.
   Un numéro plus grand ne prouve pas que l'autre avait reçu notre texte : resté sans réseau, il a compté de son côté.
   Chaque envoi dit donc aussi de quels envois il tient compte (was, la « lignée ») : s'il ignore le texte d'ici, celui-ci
   entre dans l'historique.
   Pour que ce cas reste rare, write.js interroge le compte à l'ouverture d'un chapitre, avant de laisser écrire.

   mv { partie du plan : [moment, textes quittés…] } : les passages que le plan a fait entrer dans ce texte, ou en a fait
   sortir (together). Un texte qui n'en sait rien, ou pas le dernier, a été écrit sur un appareil qui l'ignorait encore : ce
   passage y est peut-être resté, ou y manque. onMerge le signale ; write.js le remet à sa place (mend).

   À plusieurs (pens, donné pour un écrit de groupe : voir stylo.js), les mêmes documents, sous groups/{groupe}. Une seule
   personne écrit à la fois dans un texte, et il part d'un seul tenant : seulement si celui du groupe est encore celui d'où
   l'on est parti. Un numéro suffit alors, have, et le texte d'où l'on est parti, ref, gardé tant que le nôtre attend. Les
   appareils de qui ne fait que lire n'ont ni copie ni conflit ; ce qui s'est écrit sans connexion se fond, au retour, dans
   ce que les autres ont fait entre-temps. Un envoi dont la réponse s'est perdue est peut-être arrivé : went le retient, et la
   lignée du texte du groupe (was) dit s'il y est ; ce qu'il a apporté ne compte alors pas une seconde fois. La liste des
   versions a sa vie à elle (vp : celles qu'on a ajoutées ou retirées ici) : elle se complète sans toucher au texte que
   quelqu'un d'autre écrit, et chaque version dit de qui elle est (u).

   Les images ne sont pas ici : le texte n'en porte que l'identifiant (voir images.js).

   Aucune interface ici : write.js s'en charge.
============================================================ */
import { cleanDoc, count, imagesOf, printsOf } from './paper.js';
import { weave } from './fusion.js';
import { comparePrints } from './prints.js';
import { canInflate, canDeflate, inflateRaw, deflateRaw } from './zip.js';

const DB_NAME = 'jdb-texts';
// Forme des textes du compte. Un appareil resté sur une version du site qui ne la connaît pas laisse le texte tel quel.
// 1 : texte simple (lu par toutes les versions) ; 2 : avec tableaux ; 3 : avec images, polices, tailles, couleurs, retraits ;
// 4 : avec des citations, une bibliographie, des petites capitales (une version d'avant en garderait les mots, pas les références)
const FORMAT = 4;
const NEW4 = /"type":"(cite|smallcaps)"|"bib":true/;
// Les noms cherchés sont entre guillemets : jamais dans le texte lui-même, où les guillemets sont échappés
const NEW3 = /"type":"(figure|font|size|color)"|"ind":\d|"align":"(left|justify)"|"color":"[a-z]/;
const formatOf = body => (NEW4.test(body) ? 4 : NEW3.test(body) ? 3 : body.includes('"type":"table"') ? 2 : 1);
/** Un texte a quelque chose à garder : des mots, ou au moins une image. */
const filled = rec => !!rec && (rec.w > 0 || imagesOf(rec.doc).length > 0);
const MAX_BODY = 900000;          // en octets : un document Firestore tient 1 Mio ; au-delà, le texte reste sur l'appareil
const MAX_OPEN = 8e6;             // … et une fois ouvert : dix fois le plus long chapitre qui y tienne
const MAX_BLOCKS = 20000;         // à plusieurs, un texte qui en a plus n'en est pas un : mille pages dans une partie
export const MAX_VERSIONS = 30;
const HOUR = 3600000;
const DAY = 24 * HOUR;
/** Un texte que la rencontre de deux autres a mis de côté : ce qui n'a pas pu entrer dans le texte en cours n'existe plus que là. Deux semaines pour s'en apercevoir. */
const aside = (v, now) => v.k === 'other' && now - v.t < 14 * DAY;

/**
 * Les versions à retirer pour que l'historique reste lisible et léger : tout sur deux heures, une par heure sur la
 * journée, une par jour sur deux semaines, une par semaine ensuite. Dans chaque tranche, une version gardée avec le
 * bouton « Enregistrer » passe avant une version automatique. Les versions nommées restent. Celles prises avant un passage
 * retiré, ou avant un changement du plan, ont leurs propres tranches pendant deux semaines : elles seules contiennent
 * encore ce passage, ou ce texte tel qu'il était. Les textes mis de côté (aside) restent tous, et ne prennent la place d'aucune autre.
 */
export function thinVersions(list, now = Date.now(), cap = MAX_VERSIONS) {
  const drop = new Set();
  const auto = list.filter(v => v.k !== 'named' && !aside(v, now)).sort((a, b) => (b.k === 'save') - (a.k === 'save') || b.t - a.t);
  const seen = new Set();
  for (const v of auto) {
    const age = now - v.t;
    if (age < 2 * HOUR) continue;
    const own = { cut: 'c', plan: 'p', replace: 'r' }[v.k] || '';
    const slot = age < DAY ? own + 'h' + Math.floor(v.t / HOUR) : age < 14 * DAY ? own + 'j' + Math.floor(v.t / DAY) : 's' + Math.floor(v.t / (7 * DAY));
    if (seen.has(slot)) drop.add(v.id); else seen.add(slot);
  }
  // Plafond : les plus anciennes versions automatiques partent d'abord, puis les enregistrements, puis les plus anciennes tout court
  const left = list.filter(v => !drop.has(v.id) && !aside(v, now)).sort((a, b) => a.t - b.t);
  let over = left.length - cap;
  for (const spare of [v => v.k !== 'named' && v.k !== 'save', v => v.k !== 'named', () => true]) {
    for (const v of left) { if (over <= 0) break; if (!drop.has(v.id) && spare(v)) { drop.add(v.id); over--; } }
  }
  for (const v of list.filter(x => aside(x, now)).sort((a, b) => b.t - a.t).slice(cap)) drop.add(v.id);
  return [...drop];
}

const cleanVers = list => (Array.isArray(list) ? list : [])
  .filter(v => v && typeof v.id === 'string' && /^[a-z0-9]{6,24}$/.test(v.id) && v.t > 0 && v.t < 4e12)
  .map(v => ({ id: v.id, t: v.t, w: Math.max(0, Math.round(Number(v.w) || 0)), n: typeof v.n === 'string' ? v.n.slice(0, 80) : '', k: ['named', 'save', 'auto', 'open', 'cut', 'plan', 'replace', 'restore', 'import', 'other'].includes(v.k) ? v.k : 'auto', ...(typeof v.u === 'string' && /^[a-z][a-z0-9]{1,23}$/.test(v.u) ? { u: v.u } : {}) }))
  .slice(0, 200);
/** Celles qui partent avec le texte : autant qu'un historique éclairci peut en garder. */
const listOut = list => cleanVers(list).slice(0, 2 * MAX_VERSIONS);
/** La liste du groupe, avec ce qu'on y a changé ici et qui n'est pas encore parti (vp : version → gardée, ou retirée). */
const withMine = (theirs, { vers, vp } = {}) => {
  const out = new Map(cleanVers(theirs).map(v => [v.id, v]));
  const here = new Map(cleanVers(vers).map(v => [v.id, v]));
  for (const [id, kept] of Object.entries(vp || {})) if (kept && here.has(id)) out.set(id, here.get(id)); else out.delete(id);
  return [...out.values()].sort((x, y) => y.t - x.t);
};

const mergeVers = (a, b) => {
  const m = new Map();
  for (const v of [...cleanVers(a), ...cleanVers(b)]) if (!m.has(v.id)) m.set(v.id, v);
  return [...m.values()].sort((x, y) => y.t - x.t);
};

/** Quand ce passage a changé de texte pour la dernière fois, d'après ce relevé (mv, en tête) ; 0 : il n'en sait rien. */
export const movedAt = (mv, id) => (mv && Array.isArray(mv[id]) && Number(mv[id][0])) || 0;
/** Ce que deux relevés savent à eux deux. */
export const latest = (a, b) => {
  const out = { ...a };
  for (const id of Object.keys(b || {})) if (movedAt(b, id) > movedAt(out, id)) out[id] = b[id];
  return out;
};

const versionId = t => t.toString(36).padStart(9, '0') + Math.random().toString(36).slice(2, 6).padEnd(4, '0');

function parseBody(body) {
  try { return cleanDoc(JSON.parse(body)); } catch { return null; }
}

/* La lignée d'un texte : pour chaque appareil, le dernier de ses envois dont ce texte tient compte (il le contient, ou
   l'historique le garde), « appareil:numéro:heure ». En tête, l'envoi qui correspond au texte d'ici. Elle part avec le
   texte (« was ») : l'appareil qui le reçoit sait si ce qu'il avait envoyé y est, ou si l'autre a écrit sans l'avoir vu. */
const LINE_MAX = 12;
const lineTag = t => { const [who, rev, at] = t.split(':'); return { who, rev: Number(rev) || 0, at: Number(at) || 0, t }; };
function lineOf(...lists) {
  const out = new Map();
  for (const x of lists.filter(Boolean).join(' ').slice(0, 4000).split(' ').map(lineTag)) {
    const old = out.get(x.who);
    if (x.who && (!old || x.at > old.at || (x.at === old.at && x.rev > old.rev))) out.set(x.who, x);
  }
  return [...out.values()].slice(0, LINE_MAX).map(x => x.t).join(' ');
}
/** Cette lignée a-t-elle cet envoi (lineTag), ou un plus récent du même appareil ? text : le même texte envoyé sous un autre numéro convient aussi. */
const lineHas = (line, x, text = false) => String(line || '').split(' ').map(lineTag).some(y => y.who === x.who && ((y.at >= x.at && y.rev >= x.rev) || (text && y.at === x.at)));

/** uid : à qui sont les textes, sur l'appareil ; root : où, dans la base ; pens : à plusieurs, qui écrit où (createPens). */
export function createTexts({ fs, db, uid, dev, now = () => Date.now(), root = ['users', uid], pens = null }) {
  let mode = 'device';
  let idb = null;
  let volatile = false;                 // IndexedDB indisponible : les textes ne tiennent que le temps de la page
  const mem = { docs: new Map(), vers: new Map() };
  let unwatch = null;
  let watched = null;                   // le chapitre ouvert : { ch, cb }
  let told = null;                      // à prévenir quand deux versions ne savent pas la même chose des passages déplacés (onMerge)
  let clashed = null;                   // … et quand, à plusieurs, un texte vient d'être mis de côté (onClash)
  const readAt = new Map();             // à plusieurs : quand chaque texte a été relu dans le groupe pour la dernière fois (behind)
  let chain = Promise.resolve();        // les reprises depuis le compte se suivent, jamais deux à la fois
  const serial = fn => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

  const dk = ch => `${uid}:${ch}`;
  const vk = (ch, id) => `${uid}:${ch}:${id}`;
  // Une version gardée sur l'appareil (k est la clé de la base : la nature de la version s'appelle ici kind)
  const verRec = (ch, v, body) => ({ k: vk(ch, v.id), uid, ch, id: v.id, t: v.t, w: v.w, n: v.n, kind: v.k, ...(v.u ? { u: v.u } : {}), body });
  const cloudAll = () => fs.collection(db, ...root, 'texts');
  const cloudDoc = ch => fs.doc(db, ...root, 'texts', ch);
  const cloudVers = ch => fs.collection(db, ...root, 'texts', ch, 'v');
  const cloudVer = (ch, id) => fs.doc(db, ...root, 'texts', ch, 'v', id);
  // Ce qui part vers le compte part dans l'ordre où on l'a demandé (la compression prend un instant), sans attendre la réponse du serveur
  let lane = Promise.resolve();
  const inLane = fn => { const p = lane.then(fn); lane = p.then(() => {}, () => {}); return p; };
  const blocked = new Set();            // chapitres dont le texte du compte ne peut pas être lu ici : on n'écrit jamais par-dessus

  /* ---------- la forme gardée dans le compte ---------- */
  async function pack(body) {
    if (fs.Bytes && canDeflate()) {
      const u8 = await deflateRaw(new TextEncoder().encode(body));
      return u8.length <= MAX_BODY ? { z: fs.Bytes.fromUint8Array(u8) } : null;
    }
    return new TextEncoder().encode(body).length <= MAX_BODY ? { body } : null;
  }
  /** Le texte (JSON) d'un document du compte, ou null s'il ne peut pas être lu ici. */
  async function unpack(d) {
    if (!d || Number(d.v) > FORMAT) return null;
    if (typeof d.body === 'string') return d.body;
    if (!d.z || typeof d.z.toUint8Array !== 'function' || !canInflate()) return null;
    try { return new TextDecoder().decode(await inflateRaw(d.z.toUint8Array(), MAX_OPEN)); } catch { return null; }
  }

  /* ---------- sur l'appareil ---------- */
  function open() {
    if (idb || volatile) return Promise.resolve(!volatile);
    return new Promise(resolve => {
      let req;
      try { req = indexedDB.open(DB_NAME, 1); } catch { volatile = true; resolve(false); return; }
      req.onupgradeneeded = () => {
        const d = req.result;
        if (!d.objectStoreNames.contains('docs')) d.createObjectStore('docs', { keyPath: 'k' });
        if (!d.objectStoreNames.contains('vers')) d.createObjectStore('vers', { keyPath: 'k' });
      };
      req.onsuccess = () => {
        idb = req.result;
        idb.onversionchange = () => { idb.close(); idb = null; };
        idb.onclose = () => { idb = null; };           // connexion coupée par le navigateur : la prochaine demande la rouvre
        resolve(true);
      };
      req.onerror = () => { volatile = true; resolve(false); };
      req.onblocked = () => { volatile = true; resolve(false); };
    });
  }
  /** Une transaction ; run(null) quand la base est indisponible (les textes vivent alors en mémoire). */
  async function tx(stores, rw, run) {
    for (let i = 0; ; i++) {
      if (!(await open()) || !idb) return run(null);
      let t;
      try { t = idb.transaction(stores, rw ? 'readwrite' : 'readonly'); } catch (e) {
        idb = null;                                    // connexion morte sans prévenir (mise en veille, Safari) : on la rouvre une fois
        if (i) throw e;
        continue;
      }
      return new Promise((resolve, reject) => {
        const box = { out: undefined, fail: null };
        t.oncomplete = () => resolve(box.out);
        t.onerror = () => reject(box.fail || t.error);
        t.onabort = () => reject(box.fail || t.error || new Error('abort'));
        run(t, box);
      });
    }
  }
  const read = (store, ask, inMem) => tx(store, false, (t, box) => {
    if (!t) return inMem();
    const r = ask(t.objectStore(store));
    r.onsuccess = () => { box.out = r.result; };
  });
  const get = (store, key) => read(store, s => s.get(key), () => mem[store].get(key)).then(v => v || null);
  const put = (store, val) => tx(store, true, t => { if (t) t.objectStore(store).put(val); else mem[store].set(val.k, val); });
  const del = (store, key) => tx(store, true, t => { if (t) t.objectStore(store).delete(key); else mem[store].delete(key); });
  const range = (store, prefix) => read(store, s => s.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff')),
    () => [...mem[store].values()].filter(v => v.k.startsWith(prefix))).then(v => v || []);

  const load = ch => get('docs', dk(ch));

  /**
   * Lit et réécrit la fiche d'un texte d'un seul tenant. L'enregistrement d'une frappe, la fin d'un envoi et une
   * reprise du compte peuvent tomber au même moment : lire puis écrire en deux temps laisserait l'un effacer ce que
   * l'autre vient d'enregistrer. fn(fiche ou null, versions) rend la nouvelle fiche, ou null pour ne rien changer ;
   * versions.put / versions.del touchent à l'historique dans le même geste ; NONE efface la fiche. Renvoie la fiche telle qu'elle est ensuite.
   */
  const NONE = {};
  const change = (ch, fn) => tx(['docs', 'vers'], true, (t, box) => {
    const key = dk(ch);
    if (!t) {
      const old = mem.docs.get(key) || null;
      const next = fn(old, { put: r => mem.vers.set(r.k, r), del: k => mem.vers.delete(k) });
      if (next === NONE) { mem.docs.delete(key); return null; }
      if (next) mem.docs.set(key, next);
      return next || old;
    }
    const docs = t.objectStore('docs');
    const vers = t.objectStore('vers');
    const req = docs.get(key);
    req.onsuccess = () => {
      const old = req.result || null;
      let next = null;
      try { next = fn(old, { put: r => vers.put(r), del: k => vers.delete(k) }); } catch (e) { box.fail = e; t.abort(); return; }
      if (next === NONE) { docs.delete(key); box.out = null; return; }
      if (next) docs.put(next);
      box.out = next || old;
    };
    return undefined;
  });

  /** À plusieurs : le texte d'où l'on part, celui que le groupe a, se garde tant que le nôtre attend de partir. */
  const fork = (rec, old) => { if (pens && !(old && old.dirty)) rec.ref = old ? old.doc.content : []; };

  /**
   * Enregistre le texte en cours sur l'appareil. cleanDoc lui donne toujours la même forme : l'éditeur et lui n'écrivent
   * pas les mêmes champs dans le même ordre, et deux textes identiques doivent se reconnaître d'un appareil à l'autre.
   * by : { pg, w }, ce que des citations remises en forme ont changé à sa longueur ; le repère du jour (write.js) bouge d'autant,
   * dans le même geste : cela n'a pas été écrit.
   * base : le repère du jour, quand ce texte n'a pas encore le sien (dayMark, dans write.js) ; à plusieurs, seulement si le texte du groupe n'a pas
   * changé depuis qu'on l'a pris (have) : il ferait passer pour à soi ce que les autres ont écrit.
   * from, à plusieurs : les blocs du texte d'où l'écran est parti. Si la fiche n'est plus celle-là (le texte du groupe est arrivé entre-temps),
   * ce qu'on a tapé s'y fond, dans le même geste : on ne peut pas effacer ce que quelqu'un vient d'écrire. La réponse porte alors mixed (la fiche
   * n'est pas ce que l'écran montre) et clash (un même paragraphe a changé des deux côtés).
   */
  async function save(ch, { doc, w, c, title, by, from = null, base = null, have }) {
    let mix = null;
    const out = await change(ch, old => {
      const rec = { ...(old || { rev: 0, vers: [] }), k: dk(ch), uid, ch, doc: cleanDoc(doc), w, c, at: now(), dirty: true };
      mix = pens && from && old && JSON.stringify(old.doc.content) !== JSON.stringify(from) ? weave(from, rec.doc.content, old.doc.content) : null;
      if (mix) {
        rec.doc = cleanDoc({ type: 'doc', content: mix.blocks });
        const n = count(rec.doc);
        Object.assign(rec, { w: n.words, c: n.chars });
      }
      if (base && !(pens && (old || {}).have !== have)) rec.base = base;
      else if (by && (by.pg || by.w) && rec.base) rec.base = { ...rec.base, pg: rec.base.pg + by.pg, w: rec.base.w + by.w };
      if (typeof title === 'string') rec.title = title.slice(0, 300);   // pour retrouver un texte dont le chapitre a quitté le plan
      fork(rec, old);
      delete rec.out;
      return rec;
    });
    return mix ? { ...out, mixed: true, clash: mix.clash > 0 } : out;
  }

  /**
   * Plusieurs textes changent ensemble, quand un passage va de l'un à l'autre : tous, ou aucun. Chacun doit être resté tel
   * qu'on l'a lu ; sinon rien n'est écrit, et la réponse est false.
   *   list  [{ ch, was : sa fiche telle qu'on l'a lue, ou null ; doc, w, c, title, base : le repère du jour, refait }]
   *   moved  { ids, froms } : la partie du plan dont le passage change de texte, celles qui l'accompagnent, et les textes qu'il a quittés, le dernier en tête
   * Un texte que ce geste vide est marqué (out) : vide exprès, il doit partir vers le compte, et non en être rempli de nouveau.
   */
  const together = (list, moved = null) => tx('docs', true, (t, box) => {
    const stamp = now();
    const asRead = (old, x) => (x.was ? !!old && old.at === x.was.at : !old);
    const next = (old, x) => {
      const rec = { ...(old || { rev: 0, vers: [] }), k: dk(x.ch), uid, ch: x.ch, doc: cleanDoc(x.doc), w: x.w, c: x.c, at: stamp, tr: stamp, base: x.base || null, dirty: true, title: String(x.title || (old && old.title) || '').slice(0, 300) };
      if (moved) rec.mv = latest(rec.mv, Object.fromEntries(moved.ids.map(id => [id, [stamp, ...moved.froms]])));
      fork(rec, old);
      if (filled(rec)) delete rec.out; else rec.out = true;
      return rec;
    };
    if (!t) {
      const olds = list.map(x => mem.docs.get(dk(x.ch)) || null);
      if (!list.every((x, i) => asRead(olds[i], x))) return false;
      list.forEach((x, i) => mem.docs.set(dk(x.ch), next(olds[i], x)));
      return true;
    }
    const docs = t.objectStore('docs');
    const olds = [];
    let seen = 0;
    box.out = false;
    list.forEach((x, i) => {
      const req = docs.get(dk(x.ch));
      req.onsuccess = () => {
        olds[i] = req.result || null;
        if (++seen < list.length || !list.every((y, j) => asRead(olds[j], y))) return;
        list.forEach((y, j) => docs.put(next(olds[j], y)));
        box.out = true;
      };
    });
    return undefined;
  });

  /** Change un champ annexe de la fiche (repère du jour, etc.) sans toucher au texte. fields : les champs, ou de quoi les dire d'après la fiche de cet instant. */
  const patch = (ch, fields) => change(ch, old => (old ? { ...old, ...(typeof fields === 'function' ? fields(old) : fields) } : null));

  /* ---------- versions ---------- */
  const versionOf = (t, w, n, k, u = pens ? pens.me : '') => ({ id: versionId(t), t, w: Math.max(0, Math.round(Number(w) || 0)), n: String(n || '').trim().slice(0, 80), k, ...(u ? { u } : {}) });
  /** La liste a changé ici : elle est à envoyer. À plusieurs, on retient lesquelles : les autres en ajoutent peut-être en ce moment. */
  const listed = (old, ids) => (pens ? { vd: true, vp: { ...old.vp, ...ids } } : { vd: old.vd || mode === 'account' });
  let bodies = Promise.resolve();       // à plusieurs : les versions en route, la liste qui les nomme part après elles
  const sendVersion = (ch, v, body) => {
    if (mode !== 'account') return;
    const go = async () => {
      const p = await pack(body);
      const sent = p && fs.setDoc(cloudVer(ch, v.id), { v: formatOf(body), t: v.t, w: v.w, n: v.n, k: v.k, ...(v.u ? { u: v.u } : {}), ...p }).catch(() => {});
      if (pens && sent) await Promise.race([sent, new Promise(done => { setTimeout(done, 4000); })]);
    };
    const p = pens ? bodies.then(go) : inLane(go);
    if (pens) bodies = p.catch(() => {});
    p.catch(e => console.warn('Textes : version vers le compte', e));
  };
  const dropVersion = (ch, id) => { if (mode === 'account') inLane(() => { fs.deleteDoc(cloudVer(ch, id)).catch(() => {}); }); };

  /** À plusieurs, un texte que personne n'a encore envoyé : sa fiche naît vide (doc : ses titres), pour qu'une version ait où aller. Le texte du groupe la remplit en arrivant. */
  const blankRec = (ch, doc, t) => ({ k: dk(ch), uid, ch, doc: cleanDoc(doc), w: 0, c: 0, at: t, tr: t, have: 0, by: '', dirty: false, ref: null, vers: [], vp: {}, vd: false, mv: {}, base: null, title: '' });
  /** Une version de plus : son texte et sa ligne dans la liste, ensemble. L'historique s'éclaircit au passage. */
  async function addVersion(ch, v, body, from = null) {
    let gone = [];
    const rec = await change(ch, (there, vers) => {
      const old = there || (pens && from ? blankRec(ch, from, v.t) : null);
      if (!old) return null;
      vers.put(verRec(ch, v, body));
      const list = mergeVers([v], old.vers);
      gone = thinVersions(list, v.t).filter(id => id !== v.id);
      for (const id of gone) vers.del(vk(ch, id));
      return { ...old, vers: list.filter(x => !gone.includes(x.id)), ...listed(old, { [v.id]: true, ...Object.fromEntries(gone.map(id => [id, false])) }) };
    });
    if (!rec) return null;
    sendVersion(ch, v, body);
    for (const id of gone) dropVersion(ch, id);
    return v;
  }

  /**
   * Garde une version du texte en cours. Le même texte n'est jamais gardé deux fois de suite, sauf pour lui donner un
   * nom ; « Enregistrer », ou un changement du plan, sur un texte déjà gardé automatiquement : c'est cette version qui le
   * devient (elle ne s'éclaircira plus comme les autres).
   */
  async function snapshot(ch, kind = 'auto', name = '') {
    const rec = await load(ch);
    if (!rec || !rec.doc || !filled(rec)) return null;
    const body = JSON.stringify(rec.doc);
    const last = (rec.vers || [])[0];
    if (last && kind !== 'named') {
      const prev = await get('vers', vk(ch, last.id));
      if (prev && prev.body === body) {
        if (['save', 'plan', 'replace'].includes(kind) && (last.k === 'auto' || last.k === 'open')) await markVersion(ch, last.id, { k: kind });
        return null;
      }
      // Sur un appareil neuf, la dernière version n'est encore que dans le compte : rien d'écrit depuis, pas de copie en plus à l'ouverture
      if (!prev && kind === 'open' && last.t >= rec.at && last.w === Math.round(rec.w)) return null;
    }
    // À plusieurs, le texte tel que quelqu'un d'autre l'a laissé : cette version est la sienne, à l'heure de sa dernière phrase
    if (pens && kind === 'open' && rec.by && rec.by !== pens.me) return addVersion(ch, versionOf(rec.at, rec.w, name, kind, rec.by), body);
    return addVersion(ch, versionOf(now(), rec.w, name, kind), body);
  }

  const versions = ch => load(ch).then(rec => cleanVers(rec && rec.vers));

  /**
   * Garde dans l'historique une copie d'un texte donné (à l'écran quand le compte a pris le dessus, ou d'avant un passage retiré).
   * from, à plusieurs : ce que l'écran montrait avant qu'on n'y tape, pour un texte encore sans fiche ici.
   */
  const keep = (ch, doc, w, name, kind = 'other', from = null) => addVersion(ch, versionOf(now(), w, name, kind), JSON.stringify(cleanDoc(doc)), from);

  /** Le texte d'une version : sur l'appareil, sinon dans le compte. */
  async function version(ch, id) {
    const local = await get('vers', vk(ch, id));
    if (local) return parseBody(local.body);
    if (mode !== 'account') return null;
    const snap = await fs.getDoc(cloudVer(ch, id));
    if (!snap.exists()) return null;
    const d = snap.data();
    const body = await unpack(d);
    if (body === null) return null;
    await put('vers', verRec(ch, { id, t: d.t, w: d.w, n: d.n || '', k: d.k, u: d.u }, body));
    return parseBody(body);
  }

  /** Change le nom ou la nature d'une version, dans la liste, sur l'appareil et dans le compte. */
  async function markVersion(ch, id, fields) {
    const local = await get('vers', vk(ch, id));
    const rec = await change(ch, (old, vers) => {
      if (!old) return null;
      if (local) vers.put({ ...local, ...(fields.n === undefined ? {} : { n: fields.n }), kind: fields.k });
      return { ...old, vers: cleanVers(old.vers).map(v => (v.id === id ? { ...v, ...fields } : v)), ...listed(old, { [id]: true }) };
    });
    if (rec && mode === 'account') inLane(() => { fs.setDoc(cloudVer(ch, id), fields, { merge: true }).catch(() => {}); });
  }
  const renameVersion = (ch, id, name) => {
    const n = String(name || '').trim().slice(0, 80);
    return markVersion(ch, id, { n, k: n ? 'named' : 'save' });
  };

  /** Supprime une version. Renvoie les images qu'elle montrait. */
  async function removeVersion(ch, id) {
    const v = await get('vers', vk(ch, id));           // celle qu'on supprime vient d'être affichée : elle est ici
    await change(ch, (old, vers) => {
      vers.del(vk(ch, id));
      return old ? { ...old, vers: cleanVers(old.vers).filter(v => v.id !== id), ...listed(old, { [id]: false }) } : null;
    });
    dropVersion(ch, id);
    await lane;
    return imagesOf(v && parseBody(v.body));
  }

  /* ---------- dans le compte ---------- */
  /**
   * Envoie le texte au compte s'il a changé. Promesse de l'état final : 'device' (mode appareil, rien à envoyer),
   * 'none' (pas de texte ici), 'clean' (le compte a déjà tout), 'too-big', 'blocked' (le compte contient un texte
   * illisible ici : on n'y touche pas), 'saved' ou 'failed'. Elle attend la réponse du serveur, donc le retour du
   * réseau s'il manque (tell('offline') prévient alors tout de suite) : rien de ce qui enregistre sur l'appareil ne
   * doit attendre après elle.
   */
  async function push(ch, tell = () => {}) {
    const r = await post(ch, tell);
    return r.sent || r.state;
  }
  /**
   * Le même envoi, dont on veut savoir quand il est lancé : il a alors pris sa place dans la file, et ce qu'on enregistre
   * ensuite arrivera après lui, même hors ligne. Renvoie { state }, ou { sent } : la réponse du serveur, à attendre ou non.
   */
  const post = (ch, tell = () => {}) => (mode === 'account' ? inLane(() => (pens ? launchShared : launch)(ch, tell)) : Promise.resolve({ state: 'device' }));
  /** Ce texte tient-il dans un document du compte ? */
  const fits = async doc => mode !== 'account' || !!(await pack(JSON.stringify(cleanDoc(doc))));
  async function launch(ch, tell) {
    if (blocked.has(ch)) return { state: 'blocked' };
    let state = 'none';
    const rec = await change(ch, old => {
      if (!old) return null;
      if (!(old.dirty || old.vd)) { state = 'clean'; return null; }
      state = 'send';
      const rev = (old.rev || 0) + 1;                  // pris tout de suite : un second envoi avant la réponse du serveur porte le suivant
      return { ...old, rev, sent: rev, line: old.dirty ? lineOf(`${dev}:${rev}:${Number(old.at) || 0}`, old.line) : old.line || '' };
    });
    if (state !== 'send') return { state };
    const body = JSON.stringify(rec.doc);
    const packed = await pack(body);
    if (!packed) return { state: 'too-big' };
    const ids = list => cleanVers(list).map(v => v.id + v.n).join(' ');
    const sentAt = rec.at;
    const sentVers = ids(rec.vers);
    const sent = fs.setDoc(cloudDoc(ch), { v: formatOf(body), ...packed, w: rec.w, c: rec.c, at: rec.at, rev: rec.rev, dev, title: rec.title || '', ...(Object.keys(rec.mv || {}).length ? { mv: rec.mv } : {}), vers: listOut(rec.vers), was: rec.line || '' }).then(async () => {
      // Ce qui a changé pendant l'envoi (texte ou versions) reste à envoyer
      await change(ch, cur => (cur ? { ...cur, dirty: cur.at === sentAt ? false : cur.dirty, vd: ids(cur.vers) === sentVers ? false : cur.vd } : null));
      return 'saved';
    }, () => 'failed');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) tell('offline');
    return { sent };       // rangé dans un objet : l'envoi suivant n'attend pas la réponse du serveur
  }

  /**
   * À plusieurs, le texte part d'un seul tenant (pens.send) : si celui du groupe a changé depuis, on le reprend, ce qui s'est écrit ici s'y
   * fond, et l'on renvoie. La réponse est attendue : l'envoi suivant part de celui-ci. États en plus : 'held', quelqu'un d'autre écrit là,
   * le nôtre attend ici ; 'offline', rien ne part sans réseau, et rien ne reste en file.
   */
  async function launchShared(ch, tell) {
    for (let i = 0; i < 4; i++) {
      if (blocked.has(ch)) return { state: 'blocked' };
      const off = typeof navigator !== 'undefined' && navigator.onLine === false;
      if (!off) await bodies;
      const rec = await load(ch);
      if (!rec) return { state: 'none' };
      if (!(rec.dirty || rec.vd)) return { state: 'clean' };
      const body = rec.dirty ? JSON.stringify(rec.doc) : '';
      const packed = rec.dirty ? await pack(body) : {};
      if (!packed) return { state: 'too-big' };
      if (off) { tell('offline'); return { state: 'offline' }; }
      // Ce qui part se retient d'abord : si la réponse se perd, la page fermée ou non, on saura reconnaître ce texte dans celui du groupe (mergeShared)
      if (rec.dirty) await change(ch, cur => (cur ? { ...cur, went: [...(cur.went || []).filter(x => x.at !== rec.at).slice(-3), { at: rec.at, content: rec.doc.content }] } : null));
      let there = null;
      let out;
      try {
        out = await pens.send(ch, d => {
          there = d;
          const vers = listOut(withMine(d && d.vers, rec));
          if (!rec.dirty) return d ? { vers } : null;
          if (d && d.rev !== rec.have) return 'behind';
          // Un texte neuf prend un numéro d'après l'heure : s'il en a remplacé un, effacé entre-temps, il passe devant lui partout
          const rev = d ? d.rev + 1 : Math.floor(now() / 1000);
          return { v: formatOf(body), ...packed, w: rec.w, c: rec.c, at: rec.at, rev, by: pens.me, dev, was: lineOf(`${dev}:${rev}:${rec.at}`, d && typeof d.was === 'string' ? d.was : ''), title: rec.title || '', ...(Object.keys(rec.mv || {}).length ? { mv: rec.mv } : {}), vers };
        });
      } catch (e) {
        if (e.why === 'offline') { tell('offline'); return { state: 'offline' }; }
        console.warn('Textes : envoi au groupe', e);
        return { state: 'failed' };
      }
      if (out === 'held') return { state: 'held' };
      if (out === 'behind') { await merge(ch, there); continue; }
      if (!out) return { state: 'clean' };             // le groupe n'a pas encore ce texte : ces versions-là se rangeront avec lui
      const line = (r, id) => JSON.stringify(cleanVers(r.vers).find(x => x.id === id) || null);
      await change(ch, cur => {
        if (!cur) return null;
        const vp = { ...cur.vp };
        for (const id of Object.keys(rec.vp || {})) if (vp[id] === rec.vp[id] && line(cur, id) === line(rec, id)) delete vp[id];     // parties ; pas celles renommées pendant l'envoi
        const next = { ...cur, vp, vd: Object.keys(vp).length > 0, vers: withMine(out.vers, { vers: cur.vers, vp }) };
        if (!rec.dirty) return next;
        const more = cur.at !== rec.at;                // on a continué d'écrire pendant l'envoi : la suite part de ce qui vient d'arriver
        return { ...next, have: out.rev, by: pens.me, dirty: more, ref: more ? rec.doc.content : null, went: null };
      });
      return { state: 'saved' };
    }
    return { state: 'failed' };
  }

  /**
   * À plusieurs, reprendre le texte du groupe : il l'emporte toujours. Ce qui s'est écrit ici et n'est pas parti s'y fond ('blend') ; si un même
   * paragraphe a changé des deux côtés, celui du groupe reste, et le texte d'ici entre en entier dans l'historique (clash). Sinon, les mêmes
   * réponses que mergeNow : 'none', 'first', 'remote', 'blocked', et 'took' quand il ne reste rien du nôtre.
   */
  async function mergeShared(ch, d) {
    const body = await unpack(d);
    const remote = body !== null && Number.isFinite(d.rev) ? parseBody(body) : null;
    if (!remote || remote.content.length > MAX_BLOCKS) { blocked.add(ch); return { kind: 'blocked', rec: await load(ch) }; }
    blocked.delete(ch);
    let kind = 'none';
    let copy = null;
    const rec = await change(ch, (local, store) => {
      const vers = withMine(d.vers, local || {});
      const fresh = {
        k: dk(ch), uid, ch, doc: remote, w: Math.round(Number(d.w) || 0), c: Math.round(Number(d.c) || 0), at: Number(d.at) || now(), have: d.rev, by: String(d.by || ''),
        dirty: false, ref: null, vers, vp: (local && local.vp) || {}, vd: !!local && !!local.vd, mv: d.mv || {}, base: null, title: typeof d.title === 'string' ? d.title.slice(0, 300) : '',
      };
      fresh.tr = fresh.at;              // rien de ce texte n'est à porter au journal d'ici
      if (!local) { kind = 'first'; return fresh; }
      if (d.rev < (local.have || 0)) return null;                            // une réponse tardive
      if (d.rev === local.have) return JSON.stringify(vers) === JSON.stringify(cleanVers(local.vers)) ? null : { ...local, vers };
      const mine = cleanDoc(local.doc);
      const same = x => JSON.stringify(x) === JSON.stringify(remote);
      if (same(mine)) return { ...local, have: d.rev, by: fresh.by, dirty: false, ref: null, went: null, vers, mv: latest(local.mv, d.mv) };
      if (!local.dirty) { kind = 'remote'; return fresh; }
      // Un de nos envois, dont la réponse n'était pas venue à temps : ce qu'on a écrit depuis en est la suite
      if (fresh.by === pens.me && d.dev === dev) return { ...local, have: d.rev, by: fresh.by, ref: remote.content, went: null, vers };
      // … ou il y est, et quelqu'un a écrit par-dessus : c'est de lui que nos deux textes sont partis
      const got = (local.went || []).filter(x => lineHas(d.was, { who: dev, rev: 0, at: x.at })).pop();
      const mix = weave(got ? got.content : local.ref || [], mine.content, remote.content);
      const doc = cleanDoc({ type: 'doc', content: mix.blocks });
      const n = count(doc);
      kind = same(doc) ? 'took' : 'blend';
      const next = kind === 'took' ? fresh : { ...local, doc, w: n.words, c: n.chars, at: now(), have: d.rev, by: fresh.by, ref: remote.content, went: null, vers, mv: latest(local.mv, d.mv), base: null };
      if (!mix.clash) return next;
      copy = { v: versionOf(now(), local.w, 'Écrit sans connexion', 'other'), body: JSON.stringify(mine) };
      store.put(verRec(ch, copy.v, copy.body));
      return { ...next, vers: [copy.v, ...vers], ...listed(next, { [copy.v.id]: true }) };
    });
    if (copy) { sendVersion(ch, copy.v, copy.body); if (clashed) clashed(ch); }
    return { kind, rec, clash: !!copy };
  }

  /**
   * Reprend ce que le compte sait de ce chapitre. Renvoie { kind, rec } :
   * 'none' rien de neuf · 'first' premier texte de ce chapitre ici · 'remote' le texte du compte remplace celui de
   * l'appareil (qui était à jour) · 'kept' les deux avaient changé, celui de l'appareil reste, l'autre est dans
   * l'historique · 'took' les deux avaient changé, celui du compte est repris, celui de l'appareil est dans l'historique ·
   * 'blocked' le texte du compte ne peut pas être lu ici : rien n'est changé, ni ici ni là-bas.
   */
  async function mergeNow(ch, d) {
    if (pens) return mergeShared(ch, d);
    const body = await unpack(d);
    const remote = body !== null && Number.isFinite(d.rev) ? parseBody(body) : null;
    if (!remote) { blocked.add(ch); return { kind: 'blocked', rec: await load(ch) }; }
    blocked.delete(ch);
    const same = JSON.stringify(remote);
    // De quel envoi il s'agit : quel appareil, quel numéro. « seen » retient le dernier envoi d'ailleurs repris ici, pour
    // qu'une réponse tardive (le même, ou un plus ancien du même appareil) ne passe pas pour une nouvelle modification.
    const tag = `${d.dev || ''}:${d.rev}:${Number(d.at) || 0}`;
    const known = local => {
      const [who, rev, at] = String(local.seen || '').split(':');
      return local.seen === tag || (who !== '' && who === d.dev && d.rev < Number(rev) && (Number(d.at) || 0) <= Number(at))
        || (d.dev !== dev && lineHas(local.line, lineTag(tag)));
    };
    const theirs = lineOf(tag, typeof d.was === 'string' ? d.was : '');      // cet envoi, et ce que l'autre appareil avait reçu avant lui
    let kind = 'none';
    let copy = null;                    // le texte qui entre dans l'historique : { v, body }
    let said = null;                    // ce que les deux versions savent des passages déplacés, si l'une en sait plus que l'autre
    const rec = await change(ch, (local, store) => {
      const vers = mergeVers(local && local.vers, d.vers);
      const hereMv = (local && local.mv) || {};
      const thereMv = d.mv || {};
      const mv = latest(hereMv, thereMv);
      const news = Object.keys(mv).filter(id => movedAt(hereMv, id) !== movedAt(thereMv, id));
      said = news.length ? mv : null;
      // Il n'avait pas reçu notre dernier envoi : les versions que sa liste ignore sont à y remettre
      const unlisted = !!local && typeof d.was === 'string' && vers.length > cleanVers(d.vers).length
        && !theirs.split(' ').map(lineTag).some(x => x.who === dev && x.rev >= (local.sent || 0));
      const fresh = {
        k: dk(ch), uid, ch, doc: remote, w: Math.round(Number(d.w) || 0), c: Math.round(Number(d.c) || 0), at: Number(d.at) || now(),
        rev: d.rev, dirty: false, vd: unlisted, sent: (local && local.sent) || 0, vers, mv: thereMv, base: null, title: typeof d.title === 'string' ? d.title.slice(0, 300) : '',
        seen: tag, line: lineOf(theirs, local && local.line),
      };
      fresh.tr = fresh.at;              // rien de ce texte n'est à porter au journal d'ici
      if (!local) { kind = 'first'; return fresh; }
      const lrev = local.rev || 0;
      if (JSON.stringify(cleanDoc(local.doc)) === same) {
        // Le même texte : on ne retient que le numéro et la liste des versions ; rien de ce texte n'attend plus d'être envoyé
        const seen = d.dev === dev || known(local) ? local.seen : tag;
        const line = d.dev === dev && local.line ? local.line : fresh.line;
        const vd = !!local.vd || unlisted;
        if (d.rev <= lrev && !local.dirty && vers.length === cleanVers(local.vers).length && seen === local.seen && line === local.line && vd === !!local.vd) return null;
        return { ...local, rev: Math.max(lrev, d.rev), dirty: false, vd, vers, mv, seen, line };
      }
      if (!filled(local) && !(local.out && local.dirty)) { kind = 'remote'; return { ...fresh, rev: Math.max(lrev, d.rev) }; }   // rien à perdre ici ; vidé exprès (together), il garde sa place
      if (d.dev === dev && d.rev <= lrev) return null;                       // l'écho d'un de nos propres envois
      if (known(local)) return null;                                         // déjà repris, ou ce conflit-là est déjà réglé
      // L'autre a-t-il écrit après avoir reçu le texte d'ici ? Resté sans réseau, il a pu écrire sur un texte plus ancien : son numéro
      // est plus grand, mais ce qu'on a écrit entre-temps n'y est pas. Sa lignée le dit ; à défaut (une version d'avant), on regarde
      // s'il manque dans son texte des phrases ou des images d'ici
      const follows = () => {
        const head = lineTag(String(local.line || '').split(' ')[0]);
        if (head.at && head.at === local.at && typeof d.was === 'string') return lineHas(theirs, head, true);
        if (d.rev <= lrev) return false;
        const x = comparePrints(printsOf(local.doc), printsOf(remote));
        const there = imagesOf(remote);
        return x.cut + x.reworked === 0 && imagesOf(local.doc).every(id => there.includes(id));
      };
      const newer = !local.dirty && follows();
      // Un appareil resté sur une version d'avant a pu envoyer sa vieille copie : les citations n'y sont plus que des mots.
      // Le texte d'ici, qui a encore ses références, entre alors dans l'historique
      const bare = formatOf(JSON.stringify(local.doc)) === FORMAT && formatOf(same) < FORMAT;
      if (newer && !bare) {
        kind = 'remote';
        const next = { ...fresh, rev: Math.max(lrev, d.rev) };
        if (!news.some(id => movedAt(hereMv, id) > movedAt(thereMv, id))) return next;
        // Écrit là-bas sans savoir qu'un passage était arrivé ici, ou en était parti : ce qui était ici se garde aussi
        copy = { v: versionOf(now(), local.w, 'Cet appareil, avant la mise à jour', 'other'), body: JSON.stringify(local.doc) };
        store.put(verRec(ch, copy.v, copy.body));
        return { ...next, vers: mergeVers([copy.v], vers), vd: true };
      }
      // Les deux ont changé (ou un autre appareil a écrit par-dessus notre envoi) : le plus récent reste le texte
      // en cours, l'autre entre dans l'historique, sur l'appareil et dans le compte
      const rev = Math.max(lrev, d.rev);
      const ours = !newer && (local.at || 0) >= (Number(d.at) || 0);
      copy = ours
        ? { v: versionOf(now(), fresh.w, 'Autre appareil', 'other'), body: same }
        : { v: versionOf(now(), local.w, 'Cet appareil, avant la mise à jour', 'other'), body: JSON.stringify(local.doc) };
      store.put(verRec(ch, copy.v, copy.body));
      const all = mergeVers([copy.v], vers);
      if (ours) { kind = 'kept'; return { ...local, rev, vers: all, dirty: true, seen: tag, line: lineOf(local.line, theirs) }; }
      // Le texte repris est celui du compte : seul l'historique (la copie de ce qui était ici) reste à envoyer
      kind = 'took';
      return { ...fresh, rev, vers: all, vd: true, seen: tag };
    });
    if (copy) sendVersion(ch, copy.v, copy.body);
    if (kind !== 'none' && said && told) told(said);
    return { kind, rec };
  }

  /** La même chose, une reprise à la fois ; l'écran est prévenu quand c'est le chapitre ouvert qui change. */
  function merge(ch, d) {
    return serial(async () => {
      const r = await mergeNow(ch, d);
      if (r.kind !== 'none' && watched && watched.ch === ch) { try { watched.cb(r); } catch (e) { console.warn('Textes : affichage', e); } }
      return r;
    });
  }

  /**
   * Avant de laisser écrire : ce que le compte sait de ce chapitre, demandé au serveur (attente bornée).
   * Renvoie le résultat de la reprise, ou null si le compte n'a pas répondu à temps (hors ligne, réseau lent).
   */
  async function refresh(ch, ms = 2500) {
    if (mode !== 'account') return null;
    let timer;
    const late = new Promise(resolve => { timer = setTimeout(() => resolve(null), ms); });
    const had = pens ? haveOf(ch) : null;
    try {
      const snap = await Promise.race([(pens && fs.getDocFromServer ? fs.getDocFromServer : fs.getDoc)(cloudDoc(ch)), late]);
      if (snap) readAt.set(ch, now());
      if (snap && !snap.exists() && pens) return await vanished(ch, await had);
      if (!snap || !snap.exists()) return snap ? { kind: 'none', rec: await load(ch) } : null;
      return await serial(() => mergeNow(ch, snap.data()));
    } catch (e) {
      console.warn('Textes : lecture du compte', e);
      return null;
    } finally { clearTimeout(timer); }
  }

  /** Le numéro du texte du groupe que l'on a ici. */
  const haveOf = ch => load(ch).then(rec => (rec && rec.have) || 0, () => -1);
  /**
   * À plusieurs : le groupe dit qu'il n'a pas ce texte. Quelqu'un l'a effacé : il s'efface d'ici aussi, sauf s'il contient ce qui n'est pas encore
   * parti, ou des mots mis de côté que le groupe n'a pas. had : le numéro que l'on en avait quand la question est partie. S'il a changé, le texte
   * est arrivé pendant qu'on attendait la réponse, qui est d'avant lui : l'effacer viderait l'écran.
   */
  async function vanished(ch, had) {
    const vers = await range('vers', `${uid}:${ch}:`);
    let gone = false;
    const rec = await change(ch, old => {
      gone = !!old && !!old.have && old.have === had && !old.dirty && !(old.vers || []).some(v => v.k === 'other' && (old.vp || {})[v.id]);
      return gone ? NONE : null;
    });
    if (gone) for (const v of vers) await del('vers', v.k);
    return gone ? { kind: 'gone', rec: null } : { kind: 'none', rec };
  }

  /** Suit le chapitre ouvert : ce qu'un autre appareil envoie arrive ici (cb reçoit { kind, rec }). */
  function watch(ch, cb) {
    stopWatch();
    watched = { ch, cb };
    if (mode !== 'account') return;
    let alive = true;
    const off = fs.onSnapshot(cloudDoc(ch), { includeMetadataChanges: false }, snap => {
      if (!alive || snap.metadata.hasPendingWrites) return;
      if (!snap.exists()) {
        if (pens && !snap.metadata.fromCache) haveOf(ch).then(had => vanished(ch, had)).then(r => { if (alive && r.kind === 'gone') cb(r); }).catch(e => console.warn('Textes : effacé du groupe', e));
        return;
      }
      merge(ch, snap.data()).catch(e => console.warn('Textes : mise à jour depuis le compte', e));
    }, e => console.warn('Textes : écoute du compte', e));
    unwatch = () => { alive = false; off(); };
  }
  function stopWatch() { watched = null; if (unwatch) { unwatch(); unwatch = null; } }

  /**
   * Les deux sens, une fois par séance : ce que le compte a de plus récent arrive sur l'appareil, ce que
   * l'appareil a de non envoyé part vers le compte. Renvoie le nombre de textes repris.
   * between : ce qui reste à remettre en place entre les deux, avant que les textes d'ici ne partent.
   * send(fiche) : qui les envoie ; à plusieurs, l'éditeur s'en charge, pour que leurs pages suivent (deliver, dans write.js).
   */
  async function sync(between = null, send = rec => push(rec.ch)) {
    if (mode !== 'account') return 0;
    const had = pens ? new Map([...(await all())].map(([ch, r]) => [ch, r.have || 0])) : null;
    const snap = await (pens && fs.getDocsFromServer ? fs.getDocsFromServer : fs.getDocs)(cloudAll());
    let n = 0;
    for (const d of snap.docs) {
      readAt.set(d.id, now());
      const r = await merge(d.id, d.data());
      if (r.kind !== 'none') n++;
    }
    if (pens) { const there = new Set(snap.docs.map(d => d.id)); for (const [ch, was] of had) if (!there.has(ch) && (await vanished(ch, was)).kind === 'gone') n++; }
    if (between) await between();
    // Tous les envois partent d'un coup : si le réseau tombe au milieu, ils sont déjà dans la file de Firestore
    const sent = [];
    for (const rec of (await all()).values()) if ((rec.dirty || rec.vd) && (filled(rec) || rec.out)) sent.push(send(rec));
    await Promise.all(sent);
    return n;
  }

  /** Les textes présents sur l'appareil : Map(chapitre → fiche). */
  async function all() {
    const out = new Map();
    for (const rec of await range('docs', `${uid}:`)) out.set(rec.ch, rec);
    return out;
  }

  /**
   * Passe d'un mode à l'autre. all (premier passage vers le compte) : tout ce qui est sur l'appareil est à envoyer.
   * L'envoi lui-même se fait par sync(), qui rapproche d'abord chaque texte de ce que le compte contient déjà.
   */
  async function setMode(next, { all: every = false } = {}) {
    mode = next === 'account' ? 'account' : 'device';
    if (!every || mode !== 'account') return;
    for (const rec of (await all()).values()) if (filled(rec)) await patch(rec.ch, { dirty: true });
  }

  /** Retire les textes du compte (ils restent sur l'appareil). Ceux d'un groupe sont à tout le groupe : jamais d'ici. */
  async function wipeCloud() {
    if (pens) throw new Error('Textes : ceux d\'un groupe ne s\'effacent pas ainsi');
    const snap = await fs.getDocs(cloudAll());
    for (const d of snap.docs) {
      const vs = await fs.getDocs(cloudVers(d.id));
      for (const v of vs.docs) await fs.deleteDoc(cloudVer(d.id, v.id));
      await fs.deleteDoc(cloudDoc(d.id));
    }
    return snap.docs.length;
  }

  /** Retire les textes de l'appareil. */
  async function wipeLocal() {
    stopWatch();
    for (const rec of await range('docs', `${uid}:`)) await del('docs', rec.k);
    for (const v of await range('vers', `${uid}:`)) await del('vers', v.k);
    mem.docs.clear(); mem.vers.clear();
  }

  /** Les versions que le compte garde pour ce chapitre, demandées au serveur : cet appareil ne les a peut-être jamais
      vues. Échoue sans réseau : on n'efface alors rien, plutôt que de laisser des textes orphelins dans le compte. */
  const versionsThere = async ch => (mode === 'account'
    ? (await (fs.getDocsFromServer || fs.getDocs)(cloudVers(ch))).docs.map(d => d.id) : []);

  /** Supprime le texte d'un chapitre retiré du plan, partout, versions comprises. Renvoie les images qu'il montrait.
      there : ses versions dans le compte, si on les a déjà demandées. */
  async function remove(ch, there = null) {
    const listed = there || await versionsThere(ch);
    const rec = await load(ch);
    const pics = new Set(rec && rec.doc ? imagesOf(rec.doc) : []);
    for (const v of await range('vers', `${uid}:${ch}:`)) {
      const doc = parseBody(v.body);
      if (doc) for (const id of imagesOf(doc)) pics.add(id);
      await del('vers', v.k);
    }
    await del('docs', dk(ch));
    for (const id of new Set([...cleanVers(rec && rec.vers).map(v => v.id), ...listed])) dropVersion(ch, id);
    if (mode === 'account') inLane(() => { fs.deleteDoc(cloudDoc(ch)).catch(() => {}); if (pens) pens.forget(ch); });
    await lane;                                        // la suppression est partie : on peut regarder ce qui reste
    return [...pics];
  }

  /**
   * Tous les identifiants d'images dont un texte ou une version a encore besoin, ici et dans le compte.
   * null : une version n'a pas pu être lue. Dans le doute, on ne retire aucune image.
   * Le compte est lu au serveur : hors ligne, la copie locale peut ignorer un texte écrit sur un autre appareil.
   */
  async function imagesUsed() {
    const ids = new Set();
    const add = doc => { for (const id of imagesOf(doc)) ids.add(id); };
    const read1 = async d => { const body = await unpack(d); const doc = body === null ? null : parseBody(body); if (!doc) return false; add(doc); return true; };
    for (const rec of (await all()).values()) add(rec.doc);
    const here = new Set();
    for (const v of await range('vers', `${uid}:`)) { const doc = parseBody(v.body); if (!doc) return null; add(doc); here.add(v.k); }
    if (mode === 'account') {
      const snap = await (fs.getDocsFromServer || fs.getDocs)(cloudAll());
      for (const d of snap.docs) {
        if (!(await read1(d.data()))) return null;
        for (const v of cleanVers(d.data().vers)) {
          if (here.has(vk(d.id, v.id))) continue;
          const one = await (fs.getDocFromServer || fs.getDoc)(cloudVer(d.id, v.id));
          if (one.exists() && !(await read1(one.data()))) return null;
        }
      }
    }
    return ids;
  }

  /** Demande au navigateur de ne pas effacer les textes quand la place manque. */
  async function persist() {
    try { return !!(navigator.storage && navigator.storage.persist && await navigator.storage.persist()); } catch { return false; }
  }

  /**
   * À plusieurs : les textes que le groupe a changés depuis que cet appareil les a lus, d'après le registre, sans en charger un seul. Pendant
   * que quelqu'un écrit, le registre ne redit pas chacun de ses envois (SIGN, dans stylo.js) : son texte est peut-être déjà plus long. Et si son
   * téléphone s'est éteint sans rendre la place, on le relit une dernière fois après qu'elle s'est libérée.
   */
  const behind = async () => {
    const here = await all();
    const busy = r => !!r.by && !(r.by === pens.me && r.dev === dev) && (readAt.get(r.ch) || 0) < r.until;
    return pens.rows().filter(r => r.rev > ((here.get(r.ch) || {}).have || 0) || busy(r)).map(r => r.ch);
  };

  return {
    pens, behind,
    open, load, save, together, patch, snapshot, keep, versions, version, renameVersion, removeVersion,
    push, post, fits, merge, refresh, watch, stopWatch, sync, all, setMode, wipeCloud, wipeLocal, remove, versionsThere, persist, imagesUsed,
    /** fn(mv) : un texte vient d'être repris du compte, et l'une des deux versions ignorait un passage déplacé (mv, en tête). */
    onMerge(fn) { told = fn; },
    /** fn(texte), à plusieurs : un même passage a changé des deux côtés ; celui d'ici est maintenant dans les versions, et là seulement. */
    onClash(fn) { clashed = fn; },
    get mode() { return mode; },
    get volatile() { return volatile; },
  };
}
