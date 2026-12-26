/* ============================================================
   LES IMAGES — celles qu'on met dans ses textes (« Écrire »)

   Le texte n'en porte que l'identifiant, la place et la légende (bloc figure, voir paper.js). Les octets vivent ici :
     sur l'appareil    IndexedDB « jdb-images », toujours
     dans le compte    users/{uid}/images/{id}      { v, t, b, w, h, n, at }     si la personne y garde ses textes
                       users/{uid}/images/_index    { s: { id: octets }, t: { id: date } }    ce que ses images occupent
     à plusieurs       groups/{groupe}/images/…     les mêmes (root), avec les textes du groupe

   Une image est réduite avant d'être gardée : la largeur d'une page imprimée n'a pas besoin de plus, et la place gratuite
   du compte est comptée. Le passage par le navigateur retire aussi ce qu'une photo de téléphone dit d'elle (lieu, date).
   Au-delà de la place prévue dans le compte, les images restent sur l'appareil : rien ne se perd, mais un autre appareil
   ne les voit pas, et on le dit.

   Aucune image n'est retirée tant qu'un texte ou une version peut encore s'en servir (texts.imagesUsed). Celles dont plus
   rien ne se sert s'effacent, ici et dans le compte : quand un texte est supprimé, puis de temps en temps (tidy).
   Aucune interface ici : write.js s'en charge.
============================================================ */
import { imageType, newImageId, IMG_ID } from './paper.js';

const DB_NAME = 'jdb-images';
const FORMAT = 1;
const MAX_SIDE = 1600;                 // en pixels : 16 cm imprimés à 250 points par pouce
const GOOD = 260 * 1024;               // ce que pèse une image bien réduite
const MAX_BYTES = 700 * 1024;          // un document Firestore tient 1 Mio
export const BUDGET = 10 * 1024 * 1024;      // par compte, et par groupe
export const ACCEPT = 'image/jpeg,image/png,image/gif,image/webp';     // sans HEIC : l'iPhone convertit alors sa photo tout seul

const KEPT = ['image/png', 'image/jpeg'];

/**
 * L'image sans ce que son fichier dit d'elle (lieu, date, appareil, auteur). Un PNG perd ces notes sans qu'un seul point
 * change : un graphique reste net. Un JPEG qui en porte doit être redessiné, car le sens dans lequel tenir la photo y est
 * écrit aussi : null, comme pour un fichier que l'on ne sait pas parcourir.
 */
export function bare(b, type) {
  if (type === 'image/jpeg') {
    for (let i = 2; i + 4 < b.length && b[i] === 0xFF;) {
      if (b[i + 1] === 0xE1 || b[i + 1] === 0xED) return null;              // Exif, XMP ; IPTC
      if (b[i + 1] === 0xDA) return b;                                      // l'image commence
      i += 2 + ((b[i + 2] << 8) | b[i + 3]);
    }
    return null;
  }
  const keep = [b.subarray(0, 8)];
  for (let i = 8; i + 12 <= b.length;) {
    const name = String.fromCharCode(b[i + 4], b[i + 5], b[i + 6], b[i + 7]);
    const end = i + 12 + ((b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0);
    if (end > b.length) return null;
    if (!['eXIf', 'iTXt', 'tEXt', 'zTXt', 'tIME'].includes(name)) keep.push(b.subarray(i, end));
    if (name === 'IEND') {
      const out = new Uint8Array(keep.reduce((n, p) => n + p.length, 0));
      keep.reduce((n, p) => { out.set(p, n); return n + p.length; }, 0);
      return out;
    }
    i = end;
  }
  return null;
}

const loadImg = url => new Promise((resolve, reject) => {
  const img = new Image();
  img.onload = () => resolve(img);
  img.onerror = () => reject(new Error('img-type'));
  img.src = url;
});

/** Réduit une image : { bytes, type, w, h }. Lève Error('img-type') si le navigateur ne sait pas la lire. */
export async function shrink(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const type = imageType(bytes);
  const url = URL.createObjectURL(type ? new Blob([bytes], { type }) : blob);
  try {
    const img = await loadImg(url);
    const w = img.naturalWidth || 800;
    const h = img.naturalHeight || 600;
    if (KEPT.includes(type) && Math.max(w, h) <= MAX_SIDE) {
      const plain = bare(bytes, type);
      if (plain && plain.length <= GOOD) return { bytes: plain, type, w, h };
    }
    const photo = type === 'image/jpeg' || type === 'image/webp';
    let k = Math.min(1, MAX_SIDE / Math.max(w, h));
    let q = 0.86;
    let best = null;
    for (let i = 0; i < 7; i++) {
      const cw = Math.max(1, Math.round(w * k));
      const ch = Math.max(1, Math.round(h * k));
      const canvas = document.createElement('canvas');
      canvas.width = cw; canvas.height = ch;
      const g = canvas.getContext('2d');
      if (!g) throw new Error('img-type');
      g.imageSmoothingQuality = 'high';
      const encode = (t, ql) => new Promise(r => { canvas.toBlob(r, t, ql); }).then(async b => (b ? { bytes: new Uint8Array(await b.arrayBuffer()), type: b.type, w: cw, h: ch } : null));
      // Un schéma, une capture : le PNG garde les traits nets. S'il est lourd, c'est une photo : le JPEG prend moins de place.
      const tries = [];
      if (!photo) { g.drawImage(img, 0, 0, cw, ch); tries.push(await encode('image/png')); }
      if (photo || !tries[0] || tries[0].bytes.length > GOOD) {
        g.globalCompositeOperation = 'destination-over';
        if (photo) { g.globalCompositeOperation = 'source-over'; g.drawImage(img, 0, 0, cw, ch); g.globalCompositeOperation = 'destination-over'; }
        g.fillStyle = '#fff'; g.fillRect(0, 0, cw, ch);                      // ce qui était transparent devient blanc, comme la feuille
        tries.push(await encode('image/jpeg', q));
      }
      best = tries.filter(x => x && KEPT.includes(x.type)).sort((a, b) => a.bytes.length - b.bytes.length)[0] || best;
      if (best && best.bytes.length <= (i < 3 ? GOOD * 1.6 : MAX_BYTES)) return best;
      if (i % 2) k *= 0.8; else q = Math.max(0.6, q - 0.09);
    }
    if (best && best.bytes.length <= MAX_BYTES) return best;
    throw new Error('img-big');
  } finally { URL.revokeObjectURL(url); }
}

const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** fs : fonctions de Firestore ; uid : à qui sont les images, sur l'appareil ; root : où, dans la base ; used : () → Promise<Set des identifiants utiles, ou null> ; reduce : remplaçable pour les tests. */
export function createImages({ fs, db, uid, used, root = ['users', uid], reduce = shrink, now = () => Date.now(), budget = BUDGET }) {
  let mode = 'device';
  let idb = null;
  let volatile = false;                 // IndexedDB indisponible : les images ne tiennent que le temps de la page
  const mem = new Map();
  const urls = new Map();               // identifiant → Promise<adresse à afficher>
  const asked = new Map();              // identifiant → demande en cours au compte
  let sizes = null;                     // ce que contient le compte : { id: octets }
  let since = {};                       // et depuis quand : { id: date }
  let swept = false;                    // un nettoyage par séance suffit

  const key = id => `${uid}:${id}`;
  const cloud = id => fs.doc(db, ...root, 'images', id);
  const index = () => cloud('_index');

  /* ---------- sur l'appareil ---------- */
  function open() {
    if (idb || volatile) return Promise.resolve(idb);
    return new Promise(resolve => {
      const none = () => { volatile = true; resolve(null); };
      let req;
      try { req = indexedDB.open(DB_NAME, 1); } catch { none(); return; }
      req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('imgs')) req.result.createObjectStore('imgs', { keyPath: 'k' }); };
      req.onsuccess = () => {
        idb = req.result;
        idb.onversionchange = () => { idb.close(); idb = null; };
        idb.onclose = () => { idb = null; };
        resolve(idb);
      };
      req.onerror = none;
      req.onblocked = none;
    });
  }
  async function tx(rw, ask, inMem) {
    for (let i = 0; ; i++) {
      const d = await open();
      if (!d) return inMem();
      let t;
      try { t = d.transaction('imgs', rw ? 'readwrite' : 'readonly'); } catch (e) { idb = null; if (i) throw e; continue; }
      return new Promise((resolve, reject) => {
        const r = ask(t.objectStore('imgs'));
        t.oncomplete = () => resolve(r ? r.result : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error || new Error('abort'));
      });
    }
  }
  const load = id => tx(false, s => s.get(key(id)), () => mem.get(key(id))).then(r => r || null);
  const store = rec => tx(true, s => s.put(rec), () => { mem.set(rec.k, rec); });
  const drop = id => tx(true, s => s.delete(key(id)), () => { mem.delete(key(id)); });
  const mine = () => tx(false, s => s.getAll(IDBKeyRange.bound(`${uid}:`, `${uid}:\uffff`)), () => [...mem.values()].filter(r => r.k.startsWith(`${uid}:`))).then(l => l || []);
  const mark = async (id, fields) => { const r = await load(id); if (r) await store({ ...r, ...fields }); };

  /* ---------- dans le compte ---------- */
  async function readIndex() {
    const s = await fs.getDoc(index());
    const d = (s.exists() && s.data()) || {};
    sizes = { ...sizes, ...d.s };                      // la place réservée par un envoi en cours reste comptée
    since = { ...since, ...d.t };
  }
  async function room() {
    if (!sizes) await readIndex();
    return budget - Object.values(sizes).reduce((a, n) => a + (Number(n) || 0), 0);
  }
  const note = (id, n, at = 0) => { sizes[id] = n; since[id] = at; return fs.setDoc(index(), { s: { [id]: n }, t: { [id]: at } }, { merge: true }); };

  /**
   * Efface les images dont plus aucun texte ni aucune version ne se sert : combien, ou -1 si l'on n'a pas pu en être sûr
   * (dans le doute, on n'efface rien). sure : celles d'un texte ou d'une version qu'on vient de supprimer. Les autres
   * attendent un peu : une image tout juste insérée n'est peut-être pas encore dans le texte enregistré, une image coupée
   * va peut-être être collée ailleurs, et un autre appareil a peut-être envoyé l'image avant le texte.
   */
  async function sweep(sure = new Set()) {
    if (!used) return -1;
    if (mode === 'account') await readIndex();
    const inCloud = mode === 'account' ? sizes : {};
    if (!Object.values(inCloud).some(x => x > 0) && !(await mine()).length) return 0;      // aucune image : rien à relire
    const keep = await used().catch(e => { console.warn('Images : textes illisibles pour l\'instant', e); return null; });
    if (!keep) return -1;
    const old = (at, hours) => Number(at || 0) < now() - hours * 3600000;
    const out = new Set();
    for (const r of await mine()) if (!keep.has(r.id) && (sure.has(r.id) || (old(r.at, 1) && !urls.has(r.id)))) { await drop(r.id); out.add(r.id); }
    const here = new Set((await mine()).map(r => r.id));
    for (const id of Object.keys(inCloud)) {
      if (!(inCloud[id] > 0) || keep.has(id) || here.has(id) || !(sure.has(id) || old(since[id], 24))) continue;
      await fs.deleteDoc(cloud(id));
      await note(id, 0);
      out.add(id);
    }
    return out.size;
  }
  /** Le même ménage, une fois à la fois. */
  let tidying = null;
  function tidy(ids) {
    const run = (tidying || Promise.resolve()).then(() => sweep(new Set(ids || [])));
    tidying = run.catch(() => {});
    return run;
  }

  /** Envoie une image au compte : 'device' (rien à envoyer), 'saved', 'full' (plus de place) ou 'failed'. */
  async function send(rec) {
    if (mode !== 'account' || !fs.Bytes || rec.up) return rec.up ? 'saved' : 'device';
    try {
      let left = await room();
      if (!sizes[rec.id] && rec.b.length > left && !swept) { swept = true; await sweep(); left = await room(); }
      if (!sizes[rec.id] && rec.b.length > left) return 'full';
      sizes[rec.id] = rec.b.length;                    // réservé tout de suite : plusieurs images peuvent partir ensemble
      await fs.setDoc(cloud(rec.id), { v: FORMAT, t: rec.t, b: fs.Bytes.fromUint8Array(rec.b), w: rec.w, h: rec.h, n: rec.b.length, at: rec.at });
      await note(rec.id, rec.b.length, rec.at);
      await mark(rec.id, { up: true });
      return 'saved';
    } catch (e) { console.warn('Images : envoi au compte', e); return 'failed'; }
  }

  async function fetchOne(id) {
    if (mode !== 'account') return null;
    if (!asked.has(id)) {
      asked.set(id, (async () => {
        try {
          const s = await fs.getDoc(cloud(id));
          const d = s.exists() ? s.data() : null;
          if (!d || Number(d.v) > FORMAT || !d.b || typeof d.b.toUint8Array !== 'function') return null;
          const b = d.b.toUint8Array();
          const t = imageType(b);
          if (!KEPT.includes(t)) return null;
          const rec = { k: key(id), uid, id, t, b, w: Number(d.w) || 0, h: Number(d.h) || 0, at: Number(d.at) || now(), up: true };
          await store(rec);
          return rec;
        } catch (e) { console.warn('Images : lecture du compte', e); return null; } finally { asked.delete(id); }
      })());
    }
    return asked.get(id);
  }

  /* ---------- pour l'éditeur ---------- */
  const rec = async id => (IMG_ID.test(String(id)) ? (await load(id)) || fetchOne(id) : null);

  /** Garde une image (réduite) : { id, w, h, state }. state : Promise de l'envoi au compte. Un id donné (import) est repris. */
  async function add(blob, id = newImageId()) {
    const r = await reduce(blob);
    const one = { k: key(id), uid, id, t: r.type, b: r.bytes, w: r.w, h: r.h, at: now(), up: false };
    await store(one);
    return { id, w: r.w, h: r.h, state: send(one) };
  }

  /** L'adresse à donner à une balise <img>, ou '' si l'image n'est ni ici ni dans le compte (ou pas encore : on peut redemander). */
  function url(id) {
    if (!urls.has(id)) {
      urls.set(id, rec(id).then(r => {
        if (!r) { urls.delete(id); return ''; }
        return URL.createObjectURL(new Blob([r.b], { type: r.t }));
      }, () => { urls.delete(id); return ''; }));
    }
    return urls.get(id);
  }

  /** Les octets de plusieurs images, pour un export : Map(id → { bytes, type }). */
  async function many(ids) {
    const out = new Map();
    for (const id of new Set(ids)) { const r = await rec(id).catch(() => null); if (r) out.set(id, { bytes: r.b, type: r.t }); }
    return out;
  }

  /** Envoie ce qui n'est pas encore dans le compte. Renvoie 'full' si la place manque. */
  async function sync() {
    if (mode !== 'account') return 'device';
    const list = await mine();
    // Effacée du compte par un autre appareil qui n'avait pas encore reçu le texte où elle sert : elle y retourne
    await room();
    const lost = list.filter(r => r.up && !(sizes[r.id] > 0));
    const keep = lost.length && used ? await used().catch(() => null) : null;
    for (const r of lost) if (keep && keep.has(r.id)) { r.up = false; await mark(r.id, { up: false }); }
    let state = 'saved';
    for (const r of list) if (!r.up) { const s = await send(r); if (s !== 'saved') state = s; if (s === 'failed') break; }
    return state;
  }

  /* ---------- sauvegarde, effacement ---------- */
  /** Pour une sauvegarde : { id: { t, w, h, b (base64) } }. */
  async function dump(ids) {
    const out = {};
    for (const id of new Set(ids)) { const r = await rec(id).catch(() => null); if (r) out[id] = { t: r.t, w: r.w, h: r.h, b: b64(r.b) }; }
    return out;
  }
  async function restore(map) {
    let n = 0;
    for (const [id, d] of Object.entries(map && typeof map === 'object' ? map : {})) {
      if (!IMG_ID.test(id) || !d || typeof d.b !== 'string') continue;
      let b = null;
      try { b = unb64(d.b); } catch { continue; }
      const t = imageType(b);
      if (!KEPT.includes(t) || b.length > MAX_BYTES || (await load(id))) continue;
      await store({ k: key(id), uid, id, t, b, w: Number(d.w) || 0, h: Number(d.h) || 0, at: now(), up: false });
      n++;
    }
    return n;
  }
  /** Retire les images du compte (elles restent sur l'appareil). */
  async function wipeCloud() {
    if (root[0] !== 'users') throw new Error('Images : celles d\'un groupe ne s\'effacent pas ainsi');
    await room().catch(() => {});
    for (const id of Object.keys(sizes || {})) await fs.deleteDoc(cloud(id));
    const rest = await fs.getDocs(fs.collection(db, ...root, 'images'));
    for (const d of rest.docs) await fs.deleteDoc(cloud(d.id));
    sizes = {};
    for (const r of await mine()) if (r.up) await store({ ...r, up: false });
  }
  async function wipeLocal() {
    forget();
    for (const r of await mine()) await drop(r.id);
  }
  /** Libère les adresses données à l'écran. */
  function forget() {
    for (const p of urls.values()) p.then(u => { if (u) URL.revokeObjectURL(u); });
    urls.clear();
  }

  return {
    add, url, many, sync, tidy, dump, restore, wipeCloud, wipeLocal, forget,
    setMode: m => { const next = m === 'account' ? 'account' : 'device'; if (next !== mode) { mode = next; sizes = null; since = {}; } },
    get volatile() { return volatile; },
  };
}
