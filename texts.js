/* ============================================================
   LES TEXTES — où vit ce qui est écrit dans l'éditeur (« Écrire »)

   Toujours sur l'appareil (IndexedDB « jdb-texts »), à chaque frappe ou presque : rien n'attend le réseau.
   En plus, si la personne l'a choisi (mode « account »), dans son compte :
     users/{uid}/texts/{chapitre}          { v, body, w, c, at, rev, dev, title, vers: [{ id, t, w, n, k }] }
     users/{uid}/texts/{chapitre}/v/{id}   { t, w, n, k, body }                      (une version gardée)
   body est le texte entier en une chaîne JSON : un seul champ, quelle que soit sa longueur.

   Sur la fiche d'un texte, deux drapeaux : dirty (le texte a changé depuis le dernier envoi) et vd (seule la
   liste des versions a changé). Les deux déclenchent un envoi ; seul dirty compte pour décider d'un conflit,
   sinon une simple version gardée à l'ouverture passerait pour une modification du texte.

   Deux appareils : chaque envoi porte un numéro (rev) et le nom de l'appareil (dev). Quand le compte en sait
   plus que l'appareil, le texte du compte est repris ; si l'appareil avait lui aussi des modifications non
   envoyées (ou si l'autre appareil a écrit par-dessus son envoi), le plus récent des deux reste le texte en
   cours et l'autre est gardé dans l'historique, ici et dans le compte. Rien n'est jamais écrasé sans copie.
   Pour que ce cas reste rare, write.js interroge le compte à l'ouverture d'un chapitre, avant de laisser écrire.

   Aucune interface ici : write.js s'en charge.
============================================================ */
import { cleanDoc } from './paper.js';

const DB_NAME = 'jdb-texts';
const MAX_BODY = 900000;          // un document Firestore tient 1 Mio : au-delà, le texte reste sur l'appareil
export const MAX_VERSIONS = 40;
const DAY = 86400000;

/** Les versions à retirer pour que l'historique reste lisible : tout sur 24 h, une par jour sur un mois, une par semaine ensuite. */
export function thinVersions(list, now = Date.now(), cap = MAX_VERSIONS) {
  const drop = new Set();
  const auto = list.filter(v => v.k !== 'named').sort((a, b) => b.t - a.t);
  const seen = new Set();
  for (const v of auto) {
    const age = now - v.t;
    if (age < DAY) continue;
    const slot = age < 30 * DAY ? 'j' + Math.floor(v.t / DAY) : 's' + Math.floor(v.t / (7 * DAY));
    if (seen.has(slot)) drop.add(v.id); else seen.add(slot);
  }
  // Plafond : les plus anciennes versions automatiques partent d'abord, puis les plus anciennes tout court
  const left = list.filter(v => !drop.has(v.id)).sort((a, b) => a.t - b.t);
  let over = left.length - cap;
  for (const v of left) { if (over <= 0) break; if (v.k !== 'named') { drop.add(v.id); over--; } }
  for (const v of left) { if (over <= 0) break; if (!drop.has(v.id)) { drop.add(v.id); over--; } }
  return [...drop];
}

const cleanVers = list => (Array.isArray(list) ? list : [])
  .filter(v => v && typeof v.id === 'string' && /^[a-z0-9]{6,24}$/.test(v.id) && Number.isFinite(v.t))
  .map(v => ({ id: v.id, t: v.t, w: Math.max(0, Math.round(Number(v.w) || 0)), n: typeof v.n === 'string' ? v.n.slice(0, 80) : '', k: ['named', 'auto', 'open', 'restore', 'import', 'other'].includes(v.k) ? v.k : 'auto' }))
  .slice(0, 200);

const mergeVers = (a, b) => {
  const m = new Map();
  for (const v of [...cleanVers(a), ...cleanVers(b)]) if (!m.has(v.id)) m.set(v.id, v);
  return [...m.values()].sort((x, y) => y.t - x.t);
};

const versionId = t => t.toString(36).padStart(9, '0') + Math.random().toString(36).slice(2, 6).padEnd(4, '0');

function parseBody(body) {
  try { return cleanDoc(JSON.parse(body)); } catch { return null; }
}

export function createTexts({ fs, db, uid, dev, now = () => Date.now() }) {
  let mode = 'device';
  let idb = null;
  let volatile = false;                 // IndexedDB indisponible : les textes ne tiennent que le temps de la page
  const mem = { docs: new Map(), vers: new Map() };
  let unwatch = null;
  let watched = null;                   // le chapitre ouvert : { ch, cb }
  let chain = Promise.resolve();        // les reprises depuis le compte se suivent, jamais deux à la fois
  const serial = fn => { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; };

  const dk = ch => `${uid}:${ch}`;
  const vk = (ch, id) => `${uid}:${ch}:${id}`;
  // Une version gardée sur l'appareil (k est la clé de la base : la nature de la version s'appelle ici kind)
  const verRec = (ch, v, body) => ({ k: vk(ch, v.id), uid, ch, id: v.id, t: v.t, w: v.w, n: v.n, kind: v.k, body });
  const cloudDoc = ch => fs.doc(db, 'users', uid, 'texts', ch);
  const cloudVer = (ch, id) => fs.doc(db, 'users', uid, 'texts', ch, 'v', id);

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
      req.onsuccess = () => { idb = req.result; idb.onversionchange = () => { idb.close(); idb = null; }; resolve(true); };
      req.onerror = () => { volatile = true; resolve(false); };
      req.onblocked = () => { volatile = true; resolve(false); };
    });
  }
  const tx = (store, rw, fn) => open().then(ok => {
    if (!ok || !idb) return fn(null);
    return new Promise((resolve, reject) => {
      let out;
      let t;
      try { t = idb.transaction(store, rw ? 'readwrite' : 'readonly'); } catch (e) { reject(e); return; }
      t.oncomplete = () => resolve(out);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error('abort'));
      const r = fn(t.objectStore(store));
      if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
      else out = r;
    });
  });
  const get = (store, key) => tx(store, false, s => (s ? s.get(key) : mem[store].get(key))).then(v => v || null);
  const put = (store, val) => tx(store, true, s => { if (s) s.put(val); else mem[store].set(val.k, val); });
  const del = (store, key) => tx(store, true, s => { if (s) s.delete(key); else mem[store].delete(key); });
  const range = (store, prefix) => tx(store, false, s => {
    if (!s) return [...mem[store].values()].filter(v => v.k.startsWith(prefix));
    return s.getAll(IDBKeyRange.bound(prefix, prefix + '\uffff'));
  }).then(v => v || []);

  const load = ch => get('docs', dk(ch));
  const store = rec => put('docs', rec).then(() => rec);

  /** Enregistre le texte en cours sur l'appareil. */
  async function save(ch, { doc, w, c, title }) {
    const old = await load(ch);
    const rec = { ...(old || { rev: 0, vers: [] }), k: dk(ch), uid, ch, doc, w, c, at: now(), dirty: true };
    if (typeof title === 'string') rec.title = title.slice(0, 300);   // pour retrouver un texte dont le chapitre a quitté le plan
    return store(rec);
  }

  /** Change un champ annexe de la fiche (repère du jour, etc.) sans toucher au texte. */
  async function patch(ch, fields) {
    const old = await load(ch);
    if (!old) return null;
    return store({ ...old, ...fields });
  }

  /* ---------- versions ---------- */
  async function snapshot(ch, kind = 'auto', name = '') {
    const rec = await load(ch);
    if (!rec || !rec.doc || !(rec.w > 0)) return null;
    const body = JSON.stringify(rec.doc);
    const last = (rec.vers || [])[0];
    if (last && kind !== 'named') {
      // Inutile de garder deux fois le même texte
      const prev = await get('vers', vk(ch, last.id));
      if (prev && prev.body === body) return null;
    }
    const t = now();
    const v = { id: versionId(t), t, w: rec.w, n: String(name || '').trim().slice(0, 80), k: kind };
    await put('vers', verRec(ch, v, body));
    let vers = mergeVers([v], rec.vers);
    const gone = thinVersions(vers, t);
    for (const id of gone) await del('vers', vk(ch, id));
    vers = vers.filter(x => !gone.includes(x.id));
    await store({ ...rec, vers, vd: rec.vd || mode === 'account' });
    if (mode === 'account' && body.length <= MAX_BODY) {
      fs.setDoc(cloudVer(ch, v.id), { t: v.t, w: v.w, n: v.n, k: v.k, body }).catch(() => {});
      for (const id of gone) fs.deleteDoc(cloudVer(ch, id)).catch(() => {});
    }
    return v;
  }

  const versions = ch => load(ch).then(rec => cleanVers(rec && rec.vers));

  /** Garde dans l'historique une copie d'un texte donné (ce qui était à l'écran quand le compte a pris le dessus). */
  async function keep(ch, doc, w, name) {
    const rec = await load(ch);
    if (!rec) return null;
    const t = now();
    const v = { id: versionId(t), t, w: Math.max(0, Math.round(Number(w) || 0)), n: String(name || '').trim().slice(0, 80), k: 'other' };
    const body = JSON.stringify(doc);
    await put('vers', verRec(ch, v, body));
    await store({ ...rec, vers: mergeVers([v], rec.vers), vd: rec.vd || mode === 'account' });
    if (mode === 'account' && body.length <= MAX_BODY) fs.setDoc(cloudVer(ch, v.id), { t: v.t, w: v.w, n: v.n, k: v.k, body }).catch(() => {});
    return v;
  }

  /** Le texte d'une version : sur l'appareil, sinon dans le compte. */
  async function version(ch, id) {
    const local = await get('vers', vk(ch, id));
    if (local) return parseBody(local.body);
    if (mode !== 'account') return null;
    const snap = await fs.getDoc(cloudVer(ch, id));
    if (!snap.exists()) return null;
    const d = snap.data();
    if (typeof d.body !== 'string') return null;
    await put('vers', verRec(ch, { id, t: d.t, w: d.w, n: d.n || '', k: d.k }, d.body));
    return parseBody(d.body);
  }

  async function renameVersion(ch, id, name) {
    const rec = await load(ch);
    if (!rec) return;
    const n = String(name || '').trim().slice(0, 80);
    const vers = cleanVers(rec.vers).map(v => (v.id === id ? { ...v, n, k: n ? 'named' : v.k === 'named' ? 'auto' : v.k } : v));
    await store({ ...rec, vers, vd: rec.vd || mode === 'account' });
    const local = await get('vers', vk(ch, id));
    if (local) await put('vers', { ...local, n });
    if (mode === 'account') fs.setDoc(cloudVer(ch, id), { n, k: n ? 'named' : 'auto' }, { merge: true }).catch(() => {});
  }

  async function removeVersion(ch, id) {
    const rec = await load(ch);
    if (rec) await store({ ...rec, vers: cleanVers(rec.vers).filter(v => v.id !== id), vd: rec.vd || mode === 'account' });
    await del('vers', vk(ch, id));
    if (mode === 'account') fs.deleteDoc(cloudVer(ch, id)).catch(() => {});
  }

  /* ---------- dans le compte ---------- */
  /**
   * Envoie le texte au compte s'il a changé. Renvoie 'device' (rien à envoyer : mode appareil), 'clean', 'too-big',
   * 'offline' (parti dès le retour du réseau) ou une promesse résolue en 'saved' | 'failed'.
   */
  async function push(ch) {
    if (mode !== 'account') return 'device';
    const rec = await load(ch);
    if (!rec || !(rec.dirty || rec.vd)) return 'clean';
    const body = JSON.stringify(rec.doc);
    if (body.length > MAX_BODY) return 'too-big';
    const rev = (rec.rev || 0) + 1;
    const sentAt = rec.at;
    const ids = list => cleanVers(list).map(v => v.id + v.n).join(' ');
    const sentVers = ids(rec.vers);
    const write = fs.setDoc(cloudDoc(ch), { v: 1, body, w: rec.w, c: rec.c, at: rec.at, rev, dev, title: rec.title || '', vers: cleanVers(rec.vers).slice(0, MAX_VERSIONS) });
    // Le numéro est pris tout de suite : un second envoi avant la réponse du serveur porte le suivant
    await store({ ...rec, rev });
    const done = write.then(async () => {
      const cur = await load(ch);
      // Ce qui a changé pendant l'envoi (texte ou versions) reste à envoyer
      if (cur) await store({ ...cur, dirty: cur.at === sentAt ? false : cur.dirty, vd: ids(cur.vers) === sentVers ? false : cur.vd });
      return 'saved';
    }, () => 'failed');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'offline';
    return done;
  }

  /**
   * Reprend ce que le compte sait de ce chapitre. Renvoie { kind, rec } :
   * 'none' rien de neuf · 'first' premier texte de ce chapitre ici · 'remote' le texte du compte remplace celui de
   * l'appareil (qui était à jour) · 'kept' les deux avaient changé, celui de l'appareil reste, l'autre est dans
   * l'historique · 'took' les deux avaient changé, celui du compte est repris, celui de l'appareil est dans l'historique.
   */
  async function mergeNow(ch, d) {
    const local = await load(ch);
    if (!d || typeof d.body !== 'string' || !Number.isFinite(d.rev)) return { kind: 'none', rec: local };
    const remote = parseBody(d.body);
    if (!remote) return { kind: 'none', rec: local };
    const vers = mergeVers(local && local.vers, d.vers);
    const fresh = {
      k: dk(ch), uid, ch, doc: remote, w: Math.round(Number(d.w) || 0), c: Math.round(Number(d.c) || 0), at: Number(d.at) || now(),
      rev: d.rev, dirty: false, vd: false, vers, base: null, title: typeof d.title === 'string' ? d.title.slice(0, 300) : '',
    };
    if (!local) return { kind: 'first', rec: await store(fresh) };
    const lrev = local.rev || 0;
    if (JSON.stringify(local.doc) === d.body) {
      // Le même texte : on ne retient que le numéro et la liste des versions
      if (d.rev > lrev || vers.length !== cleanVers(local.vers).length) return { kind: 'none', rec: await store({ ...local, rev: Math.max(lrev, d.rev), vers }) };
      return { kind: 'none', rec: local };
    }
    if (!(local.w > 0)) return { kind: 'remote', rec: await store({ ...fresh, rev: Math.max(lrev, d.rev) }) };   // rien à perdre ici
    if (d.dev === dev && d.rev <= lrev) return { kind: 'none', rec: local };      // l'écho d'un de nos propres envois
    if (d.rev > lrev && !local.dirty) return { kind: 'remote', rec: await store(fresh) };
    const tag = `${d.dev || ''}:${d.rev}:${Number(d.at) || 0}`;
    if (local.seen === tag) return { kind: 'none', rec: local };                 // ce conflit-là est déjà réglé
    // Les deux ont changé (ou un autre appareil a écrit par-dessus notre envoi) : le plus récent reste le texte
    // en cours, l'autre entre dans l'historique, sur l'appareil et dans le compte
    const t = now();
    const rev = Math.max(lrev, d.rev);
    const keepLocal = (local.at || 0) >= (Number(d.at) || 0);
    const v = keepLocal
      ? { id: versionId(t), t, w: fresh.w, n: 'Autre appareil', k: 'other' }
      : { id: versionId(t), t, w: local.w, n: 'Cet appareil, avant la mise à jour', k: 'other' };
    const body = keepLocal ? d.body : JSON.stringify(local.doc);
    await put('vers', verRec(ch, v, body));
    if (mode === 'account' && body.length <= MAX_BODY) fs.setDoc(cloudVer(ch, v.id), { t: v.t, w: v.w, n: v.n, k: v.k, body }).catch(() => {});
    const all = mergeVers([v], vers);
    if (keepLocal) return { kind: 'kept', rec: await store({ ...local, rev, vers: all, dirty: true, seen: tag }) };
    // Le texte repris est celui du compte : seul l'historique (la copie de ce qui était ici) reste à envoyer
    return { kind: 'took', rec: await store({ ...fresh, rev, vers: all, vd: true, seen: tag }) };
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
    try {
      const snap = await Promise.race([fs.getDoc(cloudDoc(ch)), late]);
      if (!snap || !snap.exists()) return snap ? { kind: 'none', rec: await load(ch) } : null;
      return await serial(() => mergeNow(ch, snap.data()));
    } catch (e) {
      console.warn('Textes : lecture du compte', e);
      return null;
    } finally { clearTimeout(timer); }
  }

  /** Suit le chapitre ouvert : ce qu'un autre appareil envoie arrive ici (cb reçoit { kind, rec }). */
  function watch(ch, cb) {
    stopWatch();
    watched = { ch, cb };
    if (mode !== 'account') return;
    let alive = true;
    const off = fs.onSnapshot(cloudDoc(ch), { includeMetadataChanges: false }, snap => {
      if (!alive || snap.metadata.hasPendingWrites || !snap.exists()) return;
      merge(ch, snap.data()).catch(e => console.warn('Textes : mise à jour depuis le compte', e));
    }, e => console.warn('Textes : écoute du compte', e));
    unwatch = () => { alive = false; off(); };
  }
  function stopWatch() { watched = null; if (unwatch) { unwatch(); unwatch = null; } }

  /**
   * Les deux sens, une fois par séance : ce que le compte a de plus récent arrive sur l'appareil, ce que
   * l'appareil a de non envoyé part vers le compte. Renvoie le nombre de textes repris.
   */
  async function sync() {
    if (mode !== 'account') return 0;
    const snap = await fs.getDocs(fs.collection(db, 'users', uid, 'texts'));
    let n = 0;
    for (const d of snap.docs) {
      const r = await merge(d.id, d.data());
      if (r.kind !== 'none') n++;
    }
    for (const rec of (await all()).values()) if ((rec.dirty || rec.vd) && rec.w > 0) await push(rec.ch);
    return n;
  }

  /** Les textes présents sur l'appareil : Map(chapitre → fiche). */
  async function all() {
    const out = new Map();
    for (const rec of await range('docs', `${uid}:`)) out.set(rec.ch, rec);
    return out;
  }

  /** Passe d'un mode à l'autre. Vers le compte : tout ce qui est sur l'appareil y est envoyé. */
  async function setMode(next, { sync = false } = {}) {
    mode = next === 'account' ? 'account' : 'device';
    if (!sync || mode !== 'account') return;
    for (const rec of (await all()).values()) {
      if (!(rec.w > 0)) continue;
      await store({ ...rec, dirty: true });
      await push(rec.ch);
    }
  }

  /** Retire les textes du compte (ils restent sur l'appareil). */
  async function wipeCloud() {
    const snap = await fs.getDocs(fs.collection(db, 'users', uid, 'texts'));
    for (const d of snap.docs) {
      const vs = await fs.getDocs(fs.collection(db, 'users', uid, 'texts', d.id, 'v'));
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

  /** Supprime le texte d'un chapitre retiré du plan, partout. */
  async function remove(ch) {
    const rec = await load(ch);
    for (const v of await range('vers', `${uid}:${ch}:`)) await del('vers', v.k);
    await del('docs', dk(ch));
    if (mode === 'account') {
      for (const v of cleanVers(rec && rec.vers)) fs.deleteDoc(cloudVer(ch, v.id)).catch(() => {});
      fs.deleteDoc(cloudDoc(ch)).catch(() => {});
    }
  }

  /** Demande au navigateur de ne pas effacer les textes quand la place manque. */
  async function persist() {
    try { return !!(navigator.storage && navigator.storage.persist && await navigator.storage.persist()); } catch { return false; }
  }

  return {
    open, load, save, patch, snapshot, keep, versions, version, renameVersion, removeVersion,
    push, merge, refresh, watch, stopWatch, sync, all, setMode, wipeCloud, wipeLocal, remove, persist,
    get mode() { return mode; },
    get volatile() { return volatile; },
  };
}
