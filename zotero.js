/* ============================================================
   ZOTERO — la bibliothèque de la personne, lue sur zotero.org

   La personne crée elle-même, sur zotero.org, une clé qui permet seulement de lire sa bibliothèque personnelle. Son
   navigateur la lit directement.
     la clé            sur l'appareil : localStorage « jdb_zotero_{uid} »    { key, userID, username }
                       dans le compte : users/{uid}/private/zotero           la même, si la personne y garde ses textes
     la bibliothèque   sur l'appareil seulement : IndexedDB « jdb-zotero »   { k: '{uid}|users/{userID}', version, next, refs, at }
   La clé part dans un en-tête : jamais dans une adresse, ni dans l'état du compte, ni dans une sauvegarde, ni dans la console.
   Les fiches sont en CSL-JSON, comme dans le champ Zotero d'un document Word (paper.js) et pour la mise en forme (bib.js).
   Aucune interface ici : l'écran montre les messages et choisit quoi citer.
============================================================ */
import { bare, describe, people, yearOf } from './bib.js';

const API = 'https://api.zotero.org';
const DB_NAME = 'jdb-zotero';
const KIND = '-attachment || note';      // ni les fichiers joints ni les notes : seuls, ils passeraient pour des références
const PAGE = 100;                        // par lecture, au plus
const BY_KEY = 50;                       // par lecture de fiches choisies, au plus
const PATIENCE = 60;                     // si Zotero demande d'attendre plus longtemps que cela (en secondes), on s'arrête là
const KEY = /^[A-Za-z0-9]{24}$/;

/* ------------------------------------------------------------
   LES DEUX GESTES, ET CE QU'ON DIT
------------------------------------------------------------ */
/** 1. « Me connecter à zotero.org ». Sans cela, la page de la clé renvoie à la connexion et oublie ses réglages. */
export const LOGIN_URL = 'https://www.zotero.org/user/login';
/** 2. « Créer ma clé » : la page est déjà remplie, lecture seule, bibliothèque personnelle seulement. */
export const KEY_URL = `https://www.zotero.org/settings/keys/new?${new URLSearchParams({ name: 'Le Journal de Bord', library_access: 1, notes_access: 0, write_access: 0, all_groups: 'none' })}`;
/** Où la personne peut supprimer sa clé, une fois Zotero oublié ici. */
export const KEYS_URL = 'https://www.zotero.org/settings/keys';

export const MESSAGES = {
  form: 'Cette clé n\'a pas la bonne forme. Copiez-la de nouveau, en entier.',
  refused: 'Zotero refuse cette clé. Créez-en une nouvelle.',
  offline: 'Pas de connexion. Reliez Zotero quand le réseau revient.',
  library: 'Cette clé ne permet pas de lire votre bibliothèque. Recréez-la en laissant « Allow library access » coché.',
  busy: 'Zotero ne répond pas pour l\'instant. Réessayez dans quelques minutes.',
  cut: 'La lecture s\'est arrêtée avant la fin. Elle reprendra à la prochaine ouverture.',
  // « Compte » depuis Zotero 10, « Synchronisation » avant
  empty: 'Votre bibliothèque est encore vide sur zotero.org. Sur votre ordinateur, dans les Paramètres de Zotero, ouvrez « Compte » (ou « Synchronisation ») et connectez-vous : vos sources arriveront ici.',
};
const nb = n => n.toLocaleString('fr-FR');
export const say = {
  reading: (done, total) => `Lecture de votre bibliothèque : ${nb(done)} sur ${nb(total)}`,
  ready: n => `C'est prêt : ${nb(n)} source${n > 1 ? 's' : ''}.`,
  old: (at, busy) => `${busy ? 'Zotero ne répond pas' : 'Sans réseau'} : recherche dans la bibliothèque lue le ${new Date(at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }).replace(/^1 /, '1er ')}.`,
};
/** Une erreur que l'écran montre telle quelle (message) ; code dit laquelle. */
const fail = (code, message = MESSAGES[code] || '') => Object.assign(new Error(message), { name: 'ZoteroError', code });

/** La clé dans ce que la personne a collé, ou ''. */
export function keyIn(text) {
  const s = String(text || '');
  const whole = s.replace(/\s+/g, '');
  return KEY.test(whole) ? whole : s.split(/[^A-Za-z0-9]+/).find(w => KEY.test(w)) || '';
}

/* ------------------------------------------------------------
   UNE FICHE
------------------------------------------------------------ */
// La bibliothèque nationale range « DL » (dépôt légal) dans la saison : le moteur l'écrirait
const SEASON = /^([1-4]|spring|summer|autumn|fall|winter|printemps|été|automne|hiver)$/i;
function tidyDate(d) {
  const out = { ...d };
  if (Array.isArray(out['date-parts'])) {
    out['date-parts'] = out['date-parts'].map(p => [].concat(p).map(Number).filter(Boolean)).filter(p => p.length);
    if (!out['date-parts'].length) delete out['date-parts'];
  }
  if (out.season !== undefined && !SEASON.test(String(out.season))) delete out.season;
  return out;
}
const HEAVY = ['abstract', 'annote', 'keyword', 'citation-key', 'source', 'shortTitle', 'journalAbbreviation'];     // les deux dernières sont des doubles
/** Une fiche reçue de Zotero, telle qu'on la garde : sans le résumé, avec des dates nettes. */
function tidy(raw, id) {
  const out = { ...raw, id };
  for (const k of HEAVY) delete out[k];
  for (const [k, v] of Object.entries(out)) if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = tidyDate(v);
  return out;
}

/** En mots simples, pour chercher : sans accents ni ponctuation. */
const plain = s => bare(s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/* ------------------------------------------------------------
   SUR L'APPAREIL
------------------------------------------------------------ */
/** Les bibliothèques gardées ici, une par compte. Sans stockage (fenêtre privée), elles ne tiennent que le temps de la page. */
function deviceDisk() {
  const mem = new Map();
  let idb = null;
  let volatile = false;
  const open = () => (idb || volatile ? Promise.resolve(idb) : new Promise(resolve => {
    const none = () => { volatile = true; resolve(null); };
    let req;
    try { req = indexedDB.open(DB_NAME, 1); } catch { none(); return; }
    req.onupgradeneeded = () => { if (!req.result.objectStoreNames.contains('libs')) req.result.createObjectStore('libs', { keyPath: 'k' }); };
    req.onsuccess = () => {
      idb = req.result;
      idb.onversionchange = () => { idb.close(); idb = null; };
      idb.onclose = () => { idb = null; };
      resolve(idb);
    };
    req.onerror = none;
    req.onblocked = none;
  }));
  async function tx(rw, ask, inMem) {
    for (let i = 0; ; i++) {
      const d = await open();
      if (!d) return inMem();
      let t;
      try { t = d.transaction('libs', rw ? 'readwrite' : 'readonly'); } catch (e) { idb = null; if (i) throw e; continue; }
      return new Promise((resolve, reject) => {
        const r = ask(t.objectStore('libs'));
        t.oncomplete = () => resolve(r.result);
        t.onerror = t.onabort = () => reject(t.error || new Error('abort'));
      });
    }
  }
  return {
    get: k => tx(false, s => s.get(k), () => mem.get(k)),
    put: rec => tx(true, s => s.put(rec), () => { mem.set(rec.k, rec); }),
    wipe: of => tx(true, s => s.delete(IDBKeyRange.bound(of, `${of}\uffff`)), () => { for (const k of mem.keys()) if (k.startsWith(of)) mem.delete(k); }),
  };
}
const deviceKeep = uid => {
  const at = `jdb_zotero_${uid}`;
  const quiet = run => { try { return run(); } catch { return null; } };
  return { get: () => quiet(() => localStorage.getItem(at)), set: v => quiet(() => localStorage.setItem(at, v)), del: () => quiet(() => localStorage.removeItem(at)) };
};

/* ------------------------------------------------------------
   LA BIBLIOTHÈQUE
------------------------------------------------------------ */
/**
 * fs, db : Firestore ; inAccount() : la personne garde-t-elle ses textes dans son compte ? La clé la suit alors sur ses autres appareils.
 * call, keep, disk, now, sleep : remplaçables pour les tests.
 */
export function createZotero({ fs, db, uid, inAccount = () => false, call = (url, init) => fetch(url, init), keep = deviceKeep(uid), disk = deviceDisk(), now = () => Date.now(), sleep = ms => new Promise(r => setTimeout(r, ms)) }) {
  let link = null;                       // { key, userID, username }
  let copy = null;                       // { version, next, refs: Map(clé → fiche), at } ; next : où reprendre une première lecture, ou null
  let sure = false;                      // la copie a été comparée à zotero.org depuis l'ouverture de la page
  let until = 0;                         // Zotero a demandé de ne rien lire d'ici là
  let reading = null;                    // la lecture en cours : une seule à la fois
  let heard = [];                        // ceux qui en suivent l'avancement
  let last = null;
  const words = new WeakMap();           // fiche → ses mots, pour chercher

  const cloud = () => fs.doc(db, 'users', uid, 'private', 'zotero');
  const clean = d => (d && KEY.test(d.key) && Number.isInteger(d.userID) && d.userID > 0 ? { key: d.key, userID: d.userID, username: bare(d.username).slice(0, 100) } : null);
  const here = () => { try { return clean(JSON.parse(keep.get())); } catch { return null; } };
  const shelf = () => `${uid}|users/${link.userID}`;
  const save = () => disk.put({ k: shelf(), ...copy }).catch(e => console.warn('Zotero : bibliothèque gardée le temps de la page,', e.message));

  /* ---------- lire zotero.org ---------- */
  async function get(path, key, more = {}) {
    for (let i = 0; ; i++) {
      const wait = until - now();
      if (wait > PATIENCE * 1000) throw fail('busy');
      if (wait > 0) await sleep(wait);
      const stop = new AbortController();
      const timer = setTimeout(() => stop.abort(), 45000);
      try {
        const r = await call(API + path, {
          headers: { 'Zotero-API-Version': '3', 'Zotero-API-Key': key, ...more },
          cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: stop.signal,
        }).catch(() => { throw fail('offline'); });
        const n = name => Number(r.headers.get(name)) || 0;
        const again = r.status === 429 || r.status >= 500;
        const pause = n('Backoff') || n('Retry-After') || (again ? 2 + i * 3 : 0);
        if (pause) until = now() + pause * 1000;
        if (r.ok || r.status === 304) return { same: r.status === 304, total: n('Total-Results'), version: n('Last-Modified-Version'), body: r.ok ? await r.json().catch(() => { throw fail('offline'); }) : null };
        if (r.status === 403 || r.status === 404) throw fail('refused');
        if (!again || i > 1) throw fail('busy');
      } finally { clearTimeout(timer); }
    }
  }

  const tell = (done, total) => { last = [Math.min(done, total), total]; for (const f of heard) f(...last); };
  /** Les fiches d'une réponse, rangées par clé. */
  const take = (body, userID, into) => {
    for (const raw of (body && body.items) || []) {
      const key = String((raw && raw.id) || '').split('/').pop();
      if (/^[A-Z0-9]{8}$/.test(key)) into.set(key, tidy(raw, `u${userID}-${key}`));
    }
  };

  /**
   * La première fois, tout, les derniers ajouts d'abord ; ce qui est lu sert déjà pendant que la suite arrive, et une lecture
   * coupée reprend où elle en était. Ensuite, une seule question : qu'est-ce qui a changé ? Le plus souvent, rien.
   */
  async function read() {
    const mine = link;
    const still = () => { if (link !== mine) throw fail('gone'); };                // oubliée, ou reliée à un autre compte, pendant la lecture
    const at = `/users/${mine.userID}/items/top?itemType=${encodeURIComponent(KIND)}&sort=dateAdded&direction=desc`;
    const ask = async (query, more) => { const r = await get(`${at}&${query}`, mine.key, more); still(); return r; };
    if (!copy || !copy.refs.size) copy = { version: 0, next: 0, refs: new Map(), at: 0 };      // vide jusqu'ici : Zotero vient peut-être d'être synchronisé
    let touched = copy.next !== null || now() - copy.at > 86400000;              // au plus une écriture par jour si rien ne change
    try {
      while (copy.next !== null) {
        const r = await ask(`format=csljson&limit=${PAGE}&start=${copy.next}`);
        take(r.body, mine.userID, copy.refs);
        copy.version = copy.version || r.version;
        copy.next = copy.next + PAGE < r.total ? copy.next + PAGE : null;
        tell(copy.next === null ? r.total : copy.next, r.total);
        if (copy.next === null) copy.at = now();
        else if (!(copy.next % (PAGE * 10))) await save();
      }
      const r = await ask('format=versions', { 'If-Modified-Since-Version': String(copy.version) });
      if (!r.same) {
        const theirs = r.body || {};
        const want = Object.keys(theirs).filter(k => !copy.refs.has(k) || theirs[k] > copy.version);
        const fresh = new Map();
        for (let i = 0; i < want.length; i += BY_KEY) {
          take((await ask(`format=csljson&limit=${PAGE}&itemKey=${want.slice(i, i + BY_KEY).join(',')}`)).body, mine.userID, fresh);
          if (want.length > BY_KEY) tell(i + BY_KEY, want.length);
        }
        const refs = new Map([...fresh].filter(([k]) => !copy.refs.has(k)));        // les nouvelles d'abord
        for (const [k, data] of copy.refs) if (k in theirs) refs.set(k, fresh.get(k) || data);
        copy = { ...copy, refs, version: r.version };
        touched = true;
      }
      copy.at = now();
      sure = true;
    } catch (e) {
      if (link !== mine || e.code === 'refused') throw e;
      throw copy.next === null ? fail('old', say.old(copy.at, e.code === 'busy')) : fail('cut');
    } finally {
      if (link === mine && touched) await save();
    }
  }

  /** La bibliothèque, à jour : à appeler à l'ouverture de la fenêtre. onProgress(lues, en tout). Échoue avec un message à montrer ; ce qui est gardé ici sert quand même. */
  function refresh(onProgress) {
    if (!link) return Promise.reject(fail('refused'));
    if (onProgress) { heard.push(onProgress); if (last) onProgress(...last); }
    if (!reading) {
      const one = read().finally(() => { if (reading === one) { reading = null; heard = []; last = null; } }).then(status);
      reading = one;
    }
    return reading;
  }

  /* ---------- relier, oublier ---------- */
  /** Avec le texte collé. Rend l'état une fois la bibliothèque lue ; échoue avec un message à montrer. */
  async function connect(text, onProgress) {
    const key = keyIn(text);
    if (!key) throw fail('form');
    const { body } = await get('/keys/current', key);
    const next = clean({ ...body, key });
    if (!next) throw fail('busy');
    if (!(body.access && body.access.user && body.access.user.library)) throw fail('library');
    if (link && link.userID !== next.userID) { copy = null; sure = false; }
    link = next;
    keep.set(JSON.stringify(link));
    if (inAccount()) keepInAccount();
    reading = null;                      // une lecture lancée avec l'ancienne clé s'arrête d'elle-même
    if (!copy) copy = await saved();
    return refresh(onProgress);
  }
  const saved = async () => {
    const r = await disk.get(shelf()).catch(() => null);
    return r && r.refs instanceof Map ? { version: r.version, next: r.next, refs: r.refs, at: r.at } : null;
  };
  /** Ce qui est déjà relié, ici ou dans le compte : l'état, ou null. Rien n'est lu sur zotero.org. */
  async function open() {
    link = link || here();
    if (!link && inAccount()) {
      const d = await Promise.race([fs.getDoc(cloud()), sleep(5000)]).catch(() => null);
      link = link || clean(d && d.exists && d.exists() && d.data());
      if (link) keep.set(JSON.stringify(link));
    }
    if (link && !copy) { const kept = await saved(); copy = copy || kept; }
    return link ? status() : null;
  }
  const status = () => link && ({ username: link.username, count: copy ? copy.refs.size : 0, whole: !!copy && copy.next === null, at: copy ? copy.at : 0, reading: !!reading });
  /** La clé dans le compte si la personne y garde ses textes, sinon pas : à appeler aussi quand ce choix change. Sans réseau, Firestore le fera à son retour. */
  function keepInAccount() {
    const l = link || here();
    if (!l && inAccount()) return;                 // elle vient peut-être d'un autre appareil
    (inAccount() ? fs.setDoc(cloud(), { v: 1, ...l, at: now() }) : fs.deleteDoc(cloud())).catch(e => console.warn('Zotero : clé du compte,', e.code || e.message));
  }
  /** Le compte se ferme : une lecture en cours s'arrête, rien n'est effacé. */
  function close() { link = null; copy = null; sure = false; }
  async function wipeLocal() {
    close();
    keep.del();
    await disk.wipe(`${uid}|`);
  }
  const wipeCloud = () => fs.deleteDoc(cloud());

  /* ---------- chercher ---------- */
  /** Ce qu'une citation garde d'une référence : son adresse dans la bibliothèque, et sa fiche. */
  const itemOf = (key, data) => ({ id: data.id, uris: [`http://zotero.org/users/${link.userID}/items/${key}`], itemData: data });
  const line = ([key, data]) => ({ key, ...describe(data), item: itemOf(key, data) });
  /** La référence que désigne une adresse, si elle est de cette bibliothèque : sa clé, ou ''. */
  const keyOf = uri => {
    const [, who, key] = /^https?:\/\/(?:www\.)?zotero\.org\/users\/(\d+|local\/[^/]+)\/items\/([A-Z0-9]{8})$/.exec(uri) || [];
    return key && link && (who === String(link.userID) || who.startsWith('local/')) ? key : '';
  };
  /** La bibliothèque, les derniers ajouts d'abord, sans ces sources-là. */
  const others = but => {
    const is = new Set(but.flatMap(x => x.item.uris.map(keyOf)));
    return copy && link ? [...copy.refs].filter(([key]) => !is.has(key)) : [];
  };
  const wordsOf = data => {
    if (!words.has(data)) words.set(data, { names: people(data).map(n => ` ${plain(n)}`), all: ` ${plain([...people(data), yearOf(data), data.title, data['container-title'], data.publisher, data['collection-title']].map(bare).join(' '))}` });
    return words.get(data);
  };
  /**
   * Auteur, titre ou année, dans l'ordre qu'on veut : tous les mots doivent y être. first, les sources déjà citées, passent devant ;
   * puis le nom d'un auteur, puis les derniers ajouts.
   */
  function search(q, first = [], limit = 30) {
    const asked = plain(q).split(' ').filter(Boolean);
    if (!asked.length) return [];
    const all = [...first.map(x => ({ x, data: x.item.itemData })), ...others(first).map(ref => ({ ref, data: ref[1] }))];
    const by = sign => all.filter(({ data }) => asked.every(w => wordsOf(data).all.includes(sign + w)));
    const begin = by(' ');
    const found = begin.length ? begin : by('');                                  // au début d'un mot ; sinon, n'importe où
    const rank = ({ x, data }) => (x ? 0 : wordsOf(data).names.some(n => asked.some(w => n.startsWith(` ${w}`))) ? 1 : 2);
    return found.map(f => [rank(f), f]).sort((a, b) => a[0] - b[0]).slice(0, limit).map(([, { x, ref }]) => x || line(ref));
  }

  return {
    open, connect, refresh, keepInAccount, search, close, wipeLocal, wipeCloud,
    /** Les derniers ajouts, sans les sources de but. */
    recent: (n = 20, but = []) => others(but).slice(0, n).map(line),
    /** Oublier Zotero : la clé et la bibliothèque, sur cet appareil et dans le compte. Les citations restent dans les textes. */
    forget() { const gone = wipeLocal(); wipeCloud().catch(e => console.warn('Zotero : clé restée dans le compte,', e.code || e.message)); return gone; },
    /** La fiche d'aujourd'hui pour une source citée, ou null. Seulement si la bibliothèque vient d'être vérifiée : une vieille copie ne corrige rien. */
    fresh(uris) {
      if (!sure || !copy || !link) return null;
      const key = uris.map(keyOf).find(k => copy.refs.has(k));
      return key ? copy.refs.get(key) : null;
    },
    /** Change quand une fiche a pu changer : c'est ce que regarde le recalcul (bib.js, createFollow). */
    rev: () => (sure && copy ? copy.version : 0),
  };
}
