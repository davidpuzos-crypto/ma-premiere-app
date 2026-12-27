/* ============================================================
   LE FIL DE LA PROMO — publications, réactions, réponses,
   abonnements, signalements, modération.

   La couche de données du réseau, sans aucun accès à la page.
   Les fonctions de Firestore lui sont passées (fs) : le même
   module tourne dans le navigateur et, pour les tests, face à
   l'émulateur avec les vraies règles de sécurité (firestore.rules).

   Ce qui vit où :
     posts/{id}                        une publication (texte, étiquette, avancée jointe,
                                       réactions, nombre de réponses)
     posts/{id}/comments/{cid}         une réponse
                                       (un salon d'écriture est une publication comme une autre : voir salons.js)
     posts/{id}/ici/{uid}              dans un salon : le dernier signe de vie de chacun, son objectif, ce qu'il a écrit
                                       à la fin (voir salle.js)
     posts/{id}/cams/{uid}             dans un salon : qui a allumé sa caméra (voir cameras.js). Son courrier, mail/{de}_{o|a},
                                       porte de quoi relier deux appareils ; il est effacé dès qu'il est lu
     profiles/{uid}/followers/{from}   « from » suit « uid »
     profiles/{uid}/meta/rate          le compteur de rythme (anti-abus), lu par les règles
     reports/{id}                      un signalement
     users/{uid}/social/main           privé : abonnements, membres masqués, ce qui a déjà été vu,
                                       accord sur la charte et sur la caméra
     users/{uid}/social/replies-AAAA-MM, reacts-AAAA-MM
                                       privé : où j'ai répondu et réagi, pour pouvoir tout retirer
                                       le jour où je pars

   Les identifiants de publication commencent par un compte à rebours :
   l'ordre naturel de Firestore donne alors les plus récentes d'abord,
   sans index à créer. Ceux des réponses commencent par l'heure : elles
   se lisent dans l'ordre où elles ont été écrites.
============================================================ */
import { frDate, isDayKey } from './core.js';
import { readRoom, isZone, RDV } from './salons.js';
import { ROOM_LENGTHS } from './chrono.js';

export const KINDS = ['these', 'memoire', 'rapport', 'livre', 'autre'];
export const TAGS = [['victoire', 'Victoire'], ['question', 'Question'], ['astuce', 'Astuce'], ['mou', 'Coup de mou'], ['seance', 'Séance']];
/** Les mêmes limites que dans firestore.rules. */
export const LIMITS = {
  post: 600, reply: 400, bio: 160, report: 300, goal: 140,
  postGap: 30, replyGap: 5, postsPerDay: 20, repliesPerDay: 150, repliesPerPost: 100,
  following: 300, page: 15,
};
const TALKS = 30;   // les discussions suivies (celles où j'ai répondu) : les plus récentes
const CAMS = 8;     // les cartes d'un salon lues à la fois : six places, et de quoi voir qu'il n'y en a plus
const HERE = 100;   // les personnes d'un salon dont on lit la ligne : ce que permettent les règles

const MAX = 9999999999999;
const ID = /^(\d{13})-[a-z0-9]{8}$/;
const UID = /^[A-Za-z0-9_-]{1,128}$/;
const TAG_KEYS = TAGS.map(t => t[0]);
const DAY = 86400000;

function rand8() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  const c = globalThis.crypto;
  if (c && c.getRandomValues) { for (const x of c.getRandomValues(new Uint8Array(8))) out += abc[x % 36]; return out; }
  while (out.length < 8) out += abc[Math.floor(Math.random() * 36)];
  return out;
}
export const postIdAt = (ms, r = rand8()) => String(MAX - Math.floor(ms)).padStart(13, '0') + '-' + r;
export const replyIdAt = (ms, r = rand8()) => String(Math.floor(ms)).padStart(13, '0') + '-' + r;
/** L'identifiant de la séance d'un rendez-vous qui commence à « start » : le même pour tout le monde, sans se parler. */
export const sittingId = (rdvId, start) => postIdAt(start, String(rdvId).slice(14));
export const timeOfPost = id => { const m = ID.exec(String(id)); return m ? MAX - Number(m[1]) : 0; };
export const timeOfReply = id => { const m = ID.exec(String(id)); return m ? Number(m[1]) : 0; };
export const isPostId = id => ID.test(String(id));
export const isUid = id => UID.test(String(id));

/** Coupe sans casser un caractère en deux (émojis). */
function clip(s, n) {
  let out = s.slice(0, n);
  if (/[\uD800-\uDBFF]$/.test(out)) out = out.slice(0, -1);
  return out;
}
/* Caractères de contrôle et marques invisibles de sens d'écriture : ils servent à maquiller un texte, jamais à l'écrire */
// eslint-disable-next-line no-control-regex
const INVISIBLE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\u200C\u200E\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/g;
/** Un texte de publication : sauts de ligne gardés (deux d'affilée au plus), le reste au propre. */
export function cleanText(v, n) {
  return clip(String(v == null ? '' : v)
    .replace(/\r\n?/g, '\n').replace(INVISIBLE, '')
    .replace(/[ \t\u00A0]+\n/g, '\n').replace(/\n{3,}/g, '\n\n')
    .trim(), n).trim();
}
/** Un nom, une ligne : sans saut de ligne ni espaces en trop. */
export function cleanLine(v, n) {
  return clip(String(v == null ? '' : v).replace(INVISIBLE, '').replace(/\s+/g, ' ').trim(), n).trim();
}
const num = (v, min, max) => { const x = Number(v); return Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : null; };

/** Une publication lue dans Firestore est une donnée extérieure : on la remet au propre. */
export function cleanPost(id, d, me) {
  if (!d || typeof d !== 'object' || !ID.test(String(id))) return null;
  const uid = String(d.uid || '');
  const name = cleanLine(d.name, 30);
  const text = cleanText(d.t, LIMITS.post);
  if (!UID.test(uid) || name.length < 2 || !text) return null;
  const reactions = { b: 0, c: 0, m: 0 };
  const who = { b: [], c: [], m: [] };
  let mine = '';
  if (d.r && typeof d.r === 'object') {
    for (const [k, v] of Object.entries(d.r)) {
      if (v !== 'b' && v !== 'c' && v !== 'm') continue;
      reactions[v]++;
      if (UID.test(k)) who[v].push(k);
      if (k === me) mine = v;
    }
  }
  let stats = null;
  if (d.st && typeof d.st === 'object') {
    const pct = num(d.st.pct, 0, 100), pages = num(d.st.p, 0, 300), streak = num(d.st.streak, 0, 9999);
    if (pct !== null || pages !== null || streak !== null) {
      stats = { pct: pct === null ? null : Math.round(pct), pages: pages === null ? null : Math.round(pages * 10) / 10, streak: streak === null ? null : Math.round(streak) };
    }
  }
  const post = {
    id: String(id), uid, name, text,
    kind: KINDS.includes(d.kind) ? d.kind : 'these',
    tag: TAG_KEYS.includes(d.tag) ? d.tag : '',
    at: timeOfPost(id),
    stats, reactions, total: reactions.b + reactions.c + reactions.m, mine,
    replies: Math.round(num(d.nc, 0, LIMITS.repliesPerPost) || 0),
    lc: ID.test(String(d.lc || '')) ? String(d.lc) : '',   // la dernière réponse écrite (ou la dernière supprimée)
  };
  // Un salon d'écriture : qui y est (ou qui viendra), qui y a écrit puis est parti·e
  const room = readRoom(post);
  return room ? { ...post, room, here: who.c, went: who.m } : post;
}

export function cleanReply(id, d) {
  if (!d || typeof d !== 'object' || !ID.test(String(id))) return null;
  const uid = String(d.uid || '');
  const name = cleanLine(d.name, 30);
  const text = cleanText(d.t, LIMITS.reply);
  if (!UID.test(uid) || name.length < 2 || !text) return null;
  return { id: String(id), uid, name, text, at: timeOfReply(id) };
}

/**
 * La ligne de quelqu'un dans la salle d'un salon : { at, b, mn, p }. at : son dernier signe de vie ; b : son objectif ;
 * mn, p : les minutes et les pages qu'il en dit à la fin (0 : rien dit). null : illisible.
 */
export function cleanHere(d) {
  const x = d && typeof d === 'object' ? d : {};
  const at = millis(x.at);
  return at ? { at, b: cleanLine(x.b, LIMITS.goal), mn: Math.round(num(x.mn, 0, 240) || 0), p: Math.round((num(x.p, 0, 99) || 0) * 10) / 10 } : null;
}

/** « à l'instant », « il y a 12 min », « il y a 3 h », « hier », « il y a 4 j », puis la date. */
export function ago(ms, now = Date.now()) {
  const s = Math.max(0, Math.round((now - ms) / 1000));
  if (s < 60) return 'à l\'instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)}\u00A0min`;
  if (s < 86400) return `il y a ${Math.floor(s / 3600)}\u00A0h`;
  const days = Math.floor(s / 86400);
  if (days === 1) return 'hier';
  if (days < 7) return `il y a ${days}\u00A0j`;
  const d = new Date(ms);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return frDate(d, sameYear ? { day: 'numeric', month: 'long' } : { day: 'numeric', month: 'long', year: 'numeric' });
}

/** La même chose en plus court, pour le fil : « à l'instant », « 12 min », « 3 h », « hier », « 4 j », puis la date. */
export const agoShort = (ms, now = Date.now()) => ago(ms, now).replace(/^il y a /, '');

const millis = x => (x && typeof x.toMillis === 'function' ? x.toMillis() : 0);
const count = v => (Number.isInteger(v) && v > 0 ? v : 0);

/**
 * Le prochain état du compteur de rythme, tel que les règles l'attendent.
 * old : le compteur lu ; step : 'post' | 'reply' ; id : ce que ce pas autorise ; now : millisecondes ;
 * T : { now: serverTimestamp(), zero: Timestamp(0) }.
 * Rend { data } ou { error: 'too-fast', wait } ou { error: 'daily-cap' }.
 */
export function nextRate(old, step, id, now, T) {
  const o = old && typeof old === 'object' ? old : {};
  const day = Math.floor(now / DAY);
  const fresh = o.d !== day;
  const base = {
    d: day,
    pn: fresh ? 0 : count(o.pn), pa: o.pa || T.zero, lp: typeof o.lp === 'string' ? o.lp : '',
    cn: fresh ? 0 : count(o.cn), ca: o.ca || T.zero, lc: typeof o.lc === 'string' ? o.lc : '',
  };
  const post = step === 'post';
  const gap = (post ? LIMITS.postGap : LIMITS.replyGap) * 1000;
  // Une seconde de marge : l'horloge qui décide est celle du serveur
  const wait = Math.ceil((millis(post ? o.pa : o.ca) + gap + 1000 - now) / 1000);
  if ((post ? base.pn : base.cn) >= (post ? LIMITS.postsPerDay : LIMITS.repliesPerDay)) return { error: 'daily-cap' };
  if (wait > 0 && wait <= gap / 1000 + 1) return { error: 'too-fast', wait };
  return { data: post ? { ...base, pn: base.pn + 1, pa: T.now, lp: id } : { ...base, cn: base.cn + 1, ca: T.now, lc: id } };
}

const shardOf = (prefix, ms) => { const d = new Date(ms || 0); return `${prefix}-${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };

/** Le document privé, remis au propre. */
export function cleanMine(d) {
  const o = d && typeof d === 'object' ? d : {};
  const following = {};
  if (o.following && typeof o.following === 'object') {
    for (const [k, v] of Object.entries(o.following).slice(0, LIMITS.following)) {
      if (UID.test(k) && v && typeof v === 'object') following[k] = { n: cleanLine(v.n, 30), at: cleanLine(v.at, 30) };
    }
  }
  const muted = {};
  if (o.muted && typeof o.muted === 'object') {
    for (const [k, v] of Object.entries(o.muted).slice(0, 500)) if (UID.test(k)) muted[k] = cleanLine(v, 30);
  }
  const seenPosts = {};
  const sp = o.seen && typeof o.seen === 'object' && o.seen.p && typeof o.seen.p === 'object' ? o.seen.p : {};
  for (const [k, v] of Object.entries(sp).slice(0, 60)) {
    if (ID.test(k) && v && typeof v === 'object') seenPosts[k] = { r: count(v.r), n: count(v.n) };
  }
  const seenTalks = {};
  const tk = o.seen && typeof o.seen === 'object' && o.seen.t && typeof o.seen.t === 'object' ? o.seen.t : {};
  for (const [k, v] of Object.entries(tk).slice(0, TALKS)) {
    if (ID.test(k) && v && typeof v === 'object') seenTalks[k] = { n: count(v.n), at: count(v.at) };
  }
  // Mes rendez-vous d'écriture : une copie, pour les rappeler sans relire le fil
  const rdv = {};
  if (o.rdv && typeof o.rdv === 'object') {
    for (const [k, v] of Object.entries(o.rdv).slice(0, 20)) {
      const on = v && isDayKey(v.on) ? v.on : '';            // d'un seul jour, ou de chaque semaine
      const r = v && typeof v === 'object' ? { name: cleanLine(v.name, 30), ...(on ? { on } : {}), days: on ? [] : Array.isArray(v.days) ? [...new Set(v.days)].filter(d => Number.isInteger(d) && d >= 0 && d <= 6).sort() : [],
        time: Math.round(num(v.time, 0, 1439) || 0), len: Number(v.len), zone: cleanLine(v.zone, 40) } : null;
      if (ID.test(k) && r && (on || r.days.length) && ROOM_LENGTHS.includes(r.len) && isZone(r.zone)) rdv[k] = r;
    }
  }
  return {
    cg: typeof o.cg === 'string' ? cleanLine(o.cg, 30) : '',
    cam: typeof o.cam === 'string' ? cleanLine(o.cam, 30) : '',   // mon accord pour la caméra des salons
    bio: cleanLine(o.bio, LIMITS.bio),
    ph: Number.isSafeInteger(o.ph) && o.ph > 0 ? o.ph : 0,       // le numéro de ma photo, s'il y en a une (portraits.js)
    following, muted, rdv,
    online: o.online === true,       // je me montre quand je suis là, et je vois les autres
    quiet: o.quiet === true,         // mon avancement est pour moi (gardé ici aussi : un ancien onglet ne l'efface pas)
    // p : mes publications ; t : les discussions où j'ai répondu ; f : le dernier abonnement annoncé
    seen: { p: seenPosts, t: seenTalks, f: o.seen && typeof o.seen === 'object' ? cleanLine(o.seen.f, 30) : '' },
  };
}

const ONLINE_FOR = 10 * 60000;
/** Le numéro de version d'une fiche dont la personne veut bien être vue en ligne. */
export const SHOWN = 3;

const fail = (code, extra) => Object.assign(new Error('social/' + code), { code: 'social/' + code }, extra || {});
const denied = e => !!e && e.code === 'permission-denied';

/** Plusieurs tâches de front, sans s'arrêter à la première qui échoue. Rend le nombre d'échecs. */
async function pool(items, size, fn) {
  let i = 0, failed = 0;
  const worker = async () => {
    while (i < items.length) {
      const item = items[i++];
      try { await fn(item); } catch { failed++; }
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
  return failed;
}

/**
 * fs : les fonctions de Firestore (doc, collection, query, where, orderBy, documentId, startAt, startAfter, endAt, limit,
 *      getDoc, getDocFromCache, getDocFromServer, getDocs, getDocsFromServer, onSnapshot, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, serverTimestamp, deleteField, increment,
 *      arrayUnion, arrayRemove, getCountFromServer, FieldPath, Timestamp)
 * db : la base ; uid() : l'identifiant du compte connecté (ou null)
 */
export function createSocial({ fs: F, db, uid, api = null }) {
  let offset = 0;          // écart entre l'horloge de l'appareil et celle du serveur, quand il a fallu le mesurer
  let mine = cleanMine({});
  let mineOf = null;       // à qui appartient « mine »
  let roomFallback = false;
  let inFallback = false;
  let tagFallback = false;

  const me = () => uid();
  const now = () => Date.now() + offset;
  const posts = () => F.collection(db, 'posts');
  const P = id => F.doc(db, 'posts', id);
  const C = (post, cid) => F.doc(db, 'posts', post, 'comments', cid);
  const priv = name => F.doc(db, 'users', me(), 'social', name);
  const rateRef = () => F.doc(db, 'profiles', me(), 'meta', 'rate');
  const stamps = () => ({ now: F.serverTimestamp(), zero: F.Timestamp.fromMillis(0) });

  /** Le fil est-il ouvert (nouvelles règles en place) ? true, false, ou null si l'on n'a pas pu le savoir. */
  async function probe() {
    try { await F.getDocs(F.query(posts(), F.limit(1))); return true; }
    catch (e) { return denied(e) ? false : null; }
  }

  /* ---------- Mon document privé ---------- */

  async function loadMine(fresh = false) {
    const id = me();
    const snap = await (fresh ? F.getDocFromServer : F.getDoc)(priv('main'));
    if (me() !== id) return mine;
    mine = cleanMine(snap.exists() ? snap.data() : {});
    mineOf = id;
    return mine;
  }
  const myState = () => (mineOf === me() ? mine : cleanMine({}));
  async function saveMine(patch) { await F.setDoc(priv('main'), patch, { merge: true }); }

  /** J'accepte la charte (et je déclare avoir 15 ans ou plus). */
  async function acceptCharter() {
    const at = new Date(now()).toISOString();
    await saveMine({ cg: at });
    mine.cg = at; mineOf = me();
    return at;
  }
  async function saveBio(bio) {
    const b = cleanLine(bio, LIMITS.bio);
    await saveMine({ bio: b });
    mine.bio = b;
    return b;
  }

  async function syncClock() {
    try {
      await F.setDoc(priv('main'), { ck: F.serverTimestamp() }, { merge: true });
      const snap = await F.getDoc(priv('main'));
      const ck = snap.exists() ? snap.data().ck : null;
      if (millis(ck)) offset = millis(ck) - Date.now();
    } catch { /* on garde l'horloge de l'appareil */ }
  }

  /* ---------- Lire le fil ---------- */

  async function page(cons, n) {
    const snap = await F.getDocs(F.query(posts(), ...cons, F.limit(n)));
    const list = [];
    let last = '';
    snap.forEach(d => { last = d.id; const p = cleanPost(d.id, d.data(), me()); if (p) list.push(p); });
    return { posts: list, last, more: snap.size >= n };
  }
  const cursor = after => (after ? [F.orderBy(F.documentId()), F.startAfter(after)] : [F.orderBy(F.documentId())]);

  /** Le fil d'une salle (room : '' pour tout le monde, ou un type d'écrit), les plus récentes d'abord. */
  async function feed({ room = '', after = '', n = LIMITS.page } = {}) {
    if (!room) return page(cursor(after), n);
    if (!roomFallback) {
      try { return await page([F.where('kind', '==', room), ...cursor(after)], n); }
      catch (e) { if (!e || e.code !== 'failed-precondition') throw e; roomFallback = true; }
    }
    // Secours (index manquant) : on lit le fil général et on ne garde que la salle demandée
    const out = [];
    let last = after, more = true;
    for (let i = 0; i < 4 && more && out.length < n; i++) {
      const r = await page(cursor(last), 40);
      out.push(...r.posts.filter(p => p.kind === room));
      last = r.last || last; more = r.more;
    }
    return { posts: out, last, more };
  }

  /** Les publications de quelques personnes (mes abonnements, une fiche), les plus récentes d'abord. */
  async function feedOf(uids, { after = '', n = LIMITS.page } = {}) {
    const ids = [...new Set(uids)].filter(isUid);
    if (!ids.length) return { posts: [], last: after, more: false };
    const one = u => page([F.where('uid', '==', u), ...cursor(after)], n);
    let parts;
    if (ids.length === 1) parts = [await one(ids[0])];
    else {
      const chunks = [];
      for (let i = 0; i < ids.length; i += 30) chunks.push(ids.slice(i, i + 30));
      if (!inFallback) {
        try { parts = await Promise.all(chunks.map(c => page([F.where('uid', 'in', c), ...cursor(after)], n))); }
        catch (e) { if (!e || (e.code !== 'failed-precondition' && e.code !== 'invalid-argument')) throw e; inFallback = true; }
      }
      if (!parts) parts = await Promise.all(ids.slice(0, 60).map(one));
    }
    const all = parts.flatMap(p => p.posts).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const list = all.slice(0, n);
    return { posts: list, last: list.length ? list[list.length - 1].id : after, more: all.length > n || parts.some(p => p.more) };
  }

  async function getPost(id) {
    if (!isPostId(id)) return null;
    const snap = await F.getDoc(P(id));
    return snap.exists() ? cleanPost(id, snap.data(), me()) : null;
  }

  /* ---------- Les salons d'écriture (salons.js) ---------- */

  /** Les publications « Séance » depuis « since » : les salons du moment en font partie. */
  const recent = (since, narrow = !tagFallback) => [...(narrow ? [F.where('tag', '==', 'seance')] : []), F.orderBy(F.documentId()), F.endAt(postIdAt(since, 'zzzzzzzz'))];
  const roomsIn = list => list.filter(p => p.room && p.room.type === 'now');
  /** Les séances racontées ou commencées depuis « since » : une lecture chacune, une seule s'il n'y a rien. */
  async function sittings(since) {
    if (!tagFallback) {
      try { return (await page(recent(since), 20)).posts; }
      catch (e) { if (!e || e.code !== 'failed-precondition') throw e; tagFallback = true; }
    }
    return (await page(recent(since), 40)).posts;
  }
  /** Les salons commencés depuis « since ». */
  const sessions = async since => roomsIn(await sittings(since));
  /** La même chose en direct. on : { rooms(liste), error(e) }. Rend la fonction qui arrête l'écoute. */
  function watchSessions(since, on) {
    let alive = true, stop = () => {};
    const start = () => {
      stop = F.onSnapshot(F.query(posts(), ...recent(since), F.limit(tagFallback ? 40 : 20)), s => {
        if (!alive) return;
        const list = [];
        s.forEach(d => { const p = cleanPost(d.id, d.data(), me()); if (p) list.push(p); });
        on.rooms(roomsIn(list));
      }, e => {
        if (!alive) return;
        if (e && e.code === 'failed-precondition' && !tagFallback) { tagFallback = true; start(); return; }
        on.error(e);
      });
    };
    start();
    return () => { alive = false; stop(); };
  }
  /**
   * Les rendez-vous : ils se retrouvent par leurs premiers mots, où qu'ils soient dans le fil. Ceux d'un seul jour commencent
   * par leur date : on part de la veille (il est encore hier quelque part), et ceux d'avant ne sont pas relus. n : combien au
   * plus ; les plus proches viennent d'abord, puis ceux de chaque semaine.
   */
  async function rdvs(n = 60) {
    const from = new Date(now() - 86400000).toISOString().slice(0, 10);
    return (await page([F.orderBy('t'), F.startAt(RDV + from), F.endAt(`${RDV}\uf8ff`)], n)).posts.filter(p => p.room && p.room.type === 'rdv');
  }
  /** Retient (r) ou oublie (null) un rendez-vous dans mon document privé. */
  async function keepRdv(id, r) {
    const kept = r && { name: cleanLine(r.name, 30), ...(r.on ? { on: r.on } : {}), days: r.days, time: r.time, len: r.len, zone: r.zone };
    await saveMine({ rdv: { [id]: kept || F.deleteField() } });
    if (kept) mine.rdv[id] = kept;
    else delete mine.rdv[id];
    mineOf = me();
  }

  /* ---------- La salle : signes de vie, objectifs, ce que l'on a écrit (salle.js) ---------- */

  // base : le chemin de la salle dans la base, ['posts', salon]. Une ligne par personne, écrite par elle seule
  const hereRef = base => F.doc(db, ...base, 'ici', me());
  const linesOf = s => {
    const out = {};
    s.forEach(d => { const l = cleanHere(d.data({ serverTimestamps: 'estimate' })); if (l && UID.test(d.id)) out[d.id] = l; });
    return out;
  };
  const allHere = base => F.query(F.collection(db, ...base, 'ici'), F.limit(HERE));
  /**
   * Les lignes d'une salle, en direct. on : { lines({ identifiant: ligne }), error(e) } ; l'erreur est un refus quand les règles
   * de la base ne les connaissent pas encore. Comme pour les caméras, on ne rend que ce que le serveur confirme.
   * Rend la fonction qui arrête l'écoute.
   */
  function watchHere(base, on) {
    let alive = true;
    const stop = F.onSnapshot(allHere(base), { includeMetadataChanges: true }, s => { if (alive && !s.metadata.fromCache) on.lines(linesOf(s)); }, e => { if (alive) on.error(e); });
    return () => { alive = false; stop(); };
  }
  /** Les mêmes, lues une fois. */
  const readHere = async base => linesOf(await F.getDocsFromServer(allHere(base)));
  /** Je suis là : écrit ou complète ma ligne. name : mon pseudonyme, tel que sur ma fiche ; more : b ('' le retire), mn, p. */
  const sayHere = (base, name, more = {}) => F.setDoc(hereRef(base), { at: F.serverTimestamp(), n: name, ...more, ...(more.b === '' ? { b: F.deleteField() } : {}) }, { merge: true });
  const leaveHere = base => F.deleteDoc(hereRef(base));

  /* ---------- Se voir travailler : les caméras d'un salon (visages.js, cameras.js) ---------- */

  const camRef = (post, who) => F.doc(db, 'posts', post, 'cams', who);
  const mailRef = (post, to, id) => F.doc(db, 'posts', post, 'cams', to, 'mail', id);
  const mailbox = (post, who) => F.query(F.collection(db, 'posts', post, 'cams', who, 'mail'), F.limit(2 * CAMS));

  /** J'accepte de montrer mon travail (et je déclare avoir 18 ans ou plus). */
  async function acceptCam() {
    const at = new Date(now()).toISOString();
    if (mineOf === me()) mine.cam = at;
    await saveMine({ cam: at });
  }
  /**
   * Qui a allumé sa caméra dans ce salon, en direct. on : { cams([{ uid, at, n }]), error(e) } ; l'erreur est un refus quand les
   * règles ne sont pas en place, ou que les caméras sont fermées pour tout le monde. On ne rend que ce que le serveur confirme :
   * la copie de l'appareil garde des cartes parties depuis longtemps. Rend la fonction qui arrête l'écoute.
   */
  function watchCams(post, on) {
    let alive = true;
    const stop = F.onSnapshot(F.query(F.collection(db, 'posts', post, 'cams'), F.orderBy('at'), F.limit(CAMS)), { includeMetadataChanges: true }, s => {
      if (!alive || s.metadata.fromCache) return;
      const list = [];
      s.forEach(d => { const x = d.data() || {}; if (UID.test(d.id) && millis(x.at)) list.push({ uid: d.id, at: millis(x.at), n: String(x.n) }); });
      on.cams(list);
    }, e => { if (alive) on.error(e); });
    return () => { alive = false; stop(); };
  }
  /**
   * Un message à moi dans la promo, écrit il y a au moins vingt-quatre heures : la preuve que les règles demandent pour
   * allumer une caméra. Rend { p } (une publication), { p, c } (une réponse), ou null. Le quart d'heure en plus couvre
   * l'écart permis entre un identifiant, daté par l'appareil, et l'heure du serveur.
   */
  async function oldWord() {
    const id = me(), before = now() - DAY - 15 * 60000;
    const { posts: own } = await page([F.where('uid', '==', id), F.orderBy(F.documentId()), F.startAt(postIdAt(before, '00000000'))], 1);
    if (own.length) return { p: own[0].id };
    const refs = [];
    (await F.getDocs(F.collection(db, 'users', id, 'social'))).forEach(d => {
      const x = d.data() || {};
      if (d.id.startsWith('replies-') && Array.isArray(x.refs)) refs.push(...x.refs.map(r => String(r).split('/')).filter(r => isPostId(r[0]) && timeOfReply(r[1]) && timeOfReply(r[1]) < before));
    });
    // Une réponse a pu partir avec la publication qui la portait : on s'assure qu'elle est encore là, les plus récentes d'abord
    for (const [p, c] of refs.sort((a, b) => timeOfReply(b[1]) - timeOfReply(a[1])).slice(0, 6)) if ((await F.getDoc(C(p, c))).exists()) return { p, c };
    return null;
  }
  /**
   * Ma boîte aux lettres dans un salon, telle que visages.js l'attend. word : voir oldWord. Poser sa carte, retirer celle de
   * quelqu'un : par transaction, qui échoue sans réseau. En file d'attente, une caméra s'annoncerait des heures plus tard.
   */
  function camBox(post, word) {
    const id = me();
    return {
      enter: n => F.runTransaction(db, async t => { t.set(camRef(post, id), { at: F.serverTimestamp(), n, y: 18, ...word }); }),
      leave: () => leaveCam(post, id),
      send: (to, kind, { s, n, m, k }) => F.setDoc(mailRef(post, to, `${id}_${kind}`), { s, n, m, k, at: F.serverTimestamp() }),
      unsend: to => unsend(post, id, to),
      take: (from, kind) => F.deleteDoc(mailRef(post, id, `${from}_${kind}`)),
      drop: (who, n) => F.runTransaction(db, async t => {
        const s = await t.get(camRef(post, who));
        if (!s.exists() || s.data().n !== n) throw fail('gone');
        t.delete(camRef(post, who));
      }),
      read(fn) {
        let alive = true;
        const stop = F.onSnapshot(mailbox(post, id), { includeMetadataChanges: true }, s => {
          if (!alive || s.metadata.fromCache) return;
          s.forEach(d => {
            const x = d.data() || {}, from = d.id.slice(0, -2), kind = d.id.slice(-1);
            if (UID.test(from) && (kind === 'o' || kind === 'a')) fn({ from, kind, s: String(x.s || ''), n: String(x.n), m: String(x.m), k: count(x.k) });
          });
        }, () => { /* sans courrier, les liaisons n'aboutissent pas, et cela se dit */ });
        return () => { alive = false; stop(); };
      },
    };
  }
  /** Ce que j'ai laissé dans la boîte de quelqu'un, et qui n'a pas été lu. */
  const unsend = (post, id, to) => Promise.all(['o', 'a'].map(kind => F.deleteDoc(mailRef(post, to, `${id}_${kind}`))));
  /** Ma carte s'en va, puis le courrier que je n'ai pas lu. La marque de la modération, elle, reste (les règles la gardent). */
  async function leaveCam(post, id) {
    await F.deleteDoc(camRef(post, id)).catch(e => { if (!e || e.code !== 'permission-denied') throw e; });
    const left = [];
    (await F.getDocs(mailbox(post, id))).forEach(d => left.push(d.id));
    await pool(left, 4, x => F.deleteDoc(mailRef(post, id, x)));
  }
  /**
   * Au retour, après une page fermée d'un coup : ma carte d'alors, si c'est bien elle (et pas celle de mon autre appareil),
   * mon courrier, même si quelqu'un a déjà retiré ma carte, et ce que j'avais écrit aux autres (to). Une adresse IP y est peut-être.
   */
  async function tidyCam(post, n, to = []) {
    const id = me();
    if (!isPostId(post) || !id) return;
    let other = false;
    try { const s = await F.getDocFromServer(camRef(post, id)); other = s.exists() && !s.data().off && s.data().n !== n; }
    catch (e) { if (!e || e.code !== 'permission-denied') throw e; }       // les caméras sont fermées : je range quand même ce qui est à moi
    if (!other) await leaveCam(post, id);
    await pool(to.filter(u => UID.test(u) && u !== id), 4, u => unsend(post, id, u));
  }
  /**
   * La page se ferme, et ce qui part d'habitude n'en a plus le temps : ma carte et mes messages (to) s'effacent par un envoi
   * qui lui survit. api : où écrire à la base ; pass : le jeton de mon compte, pris d'avance.
   */
  function farewellCam(post, to, pass) {
    const id = me();
    if (!api || !pass || !id) return;
    const name = r => `${api.root}/${r.path}`;
    const writes = [camRef(post, id), ...to.flatMap(u => ['o', 'a'].map(kind => mailRef(post, u, `${id}_${kind}`)))].map(r => ({ delete: name(r) }));
    fetch(`${api.url}/${api.root}:commit`, { method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${pass}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ writes }) }).catch(() => { /* rangé à la prochaine visite */ });
  }
  /** Modération : coupe la caméra de quelqu'un, qui ne la rallume pas dans ce salon. */
  const cutCam = (post, who) => F.setDoc(camRef(post, who), { off: true });
  const uncutCam = (post, who) => F.deleteDoc(camRef(post, who));
  /** La modération a-t-elle coupé la mienne dans ce salon ? */
  const camBarred = async post => { const s = await F.getDocFromServer(camRef(post, me())); return s.exists() && s.data().off === true; };
  /** Une personne exclue : sa caméra s'éteint dans tous les salons où elle pourrait encore être allumée. */
  async function cutCams(who) { await pool((await sittings(now() - 3 * 3600000)).filter(p => p.tag === 'seance'), 4, p => F.deleteDoc(camRef(p.id, who))); }

  /* ---------- Qui est en ligne : entre membres qui l'ont choisi ---------- */

  /** Je me montre (ou plus). Le choix est privé ; ma fiche porte alors SHOWN (voir promo.js). */
  async function saveOnline(on) {
    await saveMine({ online: !!on });
    mine.online = !!on; mineOf = me();
  }
  /** « Garder pour moi » vaut tout de suite, sans attendre la réponse du serveur. */
  async function saveQuiet(on) { if (mineOf === me()) mine.quiet = !!on; await saveMine({ quiet: !!on }); mine.quiet = !!on; mineOf = me(); }
  /** Je suis là : l'heure de ma fiche, rafraîchie de temps en temps. */
  const beat = () => F.updateDoc(F.doc(db, 'profiles', me()), { updatedAt: new Date(now()).toISOString() });
  /** Les membres actifs depuis dix minutes qui ont choisi de se montrer : [{ uid, name }]. */
  async function online() {
    const since = new Date(now() - ONLINE_FOR).toISOString();
    const snap = await F.getDocs(F.query(F.collection(db, 'profiles'), F.where('updatedAt', '>', since), F.orderBy('updatedAt', 'desc'), F.limit(40)));
    const out = [];
    snap.forEach(d => {
      const x = d.data() || {};
      const name = cleanLine(x.name, 30);
      if (x.v === SHOWN && UID.test(d.id) && d.id !== me() && name.length > 1) out.push({ uid: d.id, name });
    });
    return out;
  }

  /* ---------- Publier, répondre ---------- */

  /**
   * Un envoi soumis au rythme : on lit le compteur, on prépare l'envoi, on l'envoie avec le compteur.
   * Refusé une première fois, on remet l'horloge à l'heure du serveur et on réessaie.
   */
  async function paced(step, build) {
    let last;
    for (let attempt = 0; attempt < 2; attempt++) {
      const snap = await F.getDoc(rateRef());
      const at = now();
      const made = build(at);
      const next = nextRate(snap.exists() ? snap.data() : null, step, made.key, at, stamps());
      if (next.error) throw fail(next.error, { wait: next.wait || 0 });
      const b = F.writeBatch(db);
      made.write(b);
      b.set(rateRef(), next.data);
      try { await b.commit(); return made.result; }
      catch (e) { last = e; if (!denied(e) || attempt) break; await syncClock(); }
    }
    throw denied(last) ? fail('denied') : last;
  }

  /**
   * profile : { name, kind } tels que publiés sur ma fiche. stats : { pct, p, streak } facultatif.
   * id : pour la séance d'un rendez-vous seulement (voir sittingId) ; refusé si quelqu'un l'a déjà ouverte.
   */
  async function publish({ text, tag = '', stats = null, profile, id: fixed = '' }) {
    const t = cleanText(text, LIMITS.post);
    if (!t) throw fail('empty');
    const data = {
      v: 1, uid: me(), name: profile.name, kind: KINDS.includes(profile.kind) ? profile.kind : 'these',
      tag: TAG_KEYS.includes(tag) ? tag : '', t, at: F.serverTimestamp(), r: {}, nc: 0,
    };
    if (stats && typeof stats === 'object') {
      const st = {};
      const pct = num(stats.pct, 0, 100), p = num(stats.p, 0, 300), streak = num(stats.streak, 0, 9999);
      if (pct !== null) st.pct = Math.round(pct);
      if (p !== null && p > 0) st.p = Math.round(p * 10) / 10;
      if (streak !== null && streak > 0) st.streak = Math.round(streak);
      if (Object.keys(st).length) data.st = st;
    }
    return paced('post', at => {
      const id = fixed || postIdAt(at);
      return { key: id, write: b => b.set(P(id), data), result: cleanPost(id, data, me()) };
    });
  }

  async function replies(postId) {
    const snap = await F.getDocs(F.query(F.collection(db, 'posts', postId, 'comments'), F.limit(LIMITS.repliesPerPost + 50)));
    const out = [];
    snap.forEach(d => { const r = cleanReply(d.id, d.data()); if (r) out.push(r); });
    return out;
  }

  /** La dernière réponse d'une publication, pour l'aperçu du fil. Déjà sur l'appareil, elle ne coûte aucune lecture. */
  async function lastReply(post) {
    if (!post.replies) return null;
    if (post.lc) {
      const ref = C(post.id, post.lc);
      let snap = null;
      try { snap = await F.getDocFromCache(ref); } catch { /* pas encore lue ici */ }
      if (!snap || !snap.exists()) snap = await F.getDoc(ref);
      if (snap.exists()) return cleanReply(post.lc, snap.data());
    }
    // « lc » était une réponse supprimée : on demande la plus récente de celles qui restent
    const got = await F.getDocs(F.query(F.collection(db, 'posts', post.id, 'comments'), F.orderBy('at', 'desc'), F.limit(1)));
    let out = null;
    got.forEach(d => { out = cleanReply(d.id, d.data()); });
    return out;
  }

  /** Une seule publication en direct : { post(p, ou null si elle a disparu), error(e) }. Rend la fonction qui arrête l'écoute. */
  function watchPost(postId, on) {
    let alive = true;
    const stop = F.onSnapshot(P(postId), s => {
      if (!alive) return;
      if (s.exists()) { const p = cleanPost(postId, s.data(), me()); if (p) on.post(p); }
      else if (!s.metadata.fromCache) on.post(null);
    }, e => { if (alive) on.error(e); });
    return () => { alive = false; stop(); };
  }

  /**
   * Suivre une discussion en direct : la publication et ses réponses, à chaque changement.
   * on : { post(p, ou null si elle a disparu), replies(liste, sûre), error(e) } ; « sûre » : la liste vient du serveur.
   * Rend la fonction qui arrête l'écoute.
   */
  function watch(postId, on) {
    let alive = true;
    const wrong = e => { if (alive) on.error(e); };
    const a = watchPost(postId, on);
    const b = F.onSnapshot(F.query(F.collection(db, 'posts', postId, 'comments'), F.limit(LIMITS.repliesPerPost + 50)), { includeMetadataChanges: true }, s => {
      if (!alive) return;
      const list = [];
      s.forEach(d => { const r = cleanReply(d.id, d.data()); if (r) list.push(r); });
      on.replies(list, !s.metadata.fromCache);
    }, wrong);
    return () => { alive = false; a(); b(); };
  }

  async function reply(postId, text, profile) {
    const t = cleanText(text, LIMITS.reply);
    if (!t) throw fail('empty');
    if (!isPostId(postId)) throw fail('gone');
    const data = { uid: me(), name: profile.name, t, at: F.serverTimestamp() };
    try {
      return await paced('reply', at => {
        const cid = replyIdAt(at);
        return {
          key: `${postId}/${cid}`,
          write: b => {
            b.set(C(postId, cid), data);
            b.update(P(postId), { nc: F.increment(1), lc: cid });
            b.set(priv(shardOf('replies', at)), { refs: F.arrayUnion(`${postId}/${cid}`) }, { merge: true });
          },
          result: cleanReply(cid, data),
        };
      });
    } catch (e) {
      // Refusé : la publication a peut-être disparu entre-temps, ou atteint son plafond de réponses
      if (e && (e.code === 'social/denied' || e.code === 'not-found')) {
        let post = null;
        try { post = await getPost(postId); } catch { /* on rend l'erreur d'origine */ }
        if (!post) throw fail('gone');
        if (post.replies >= LIMITS.repliesPerPost) throw fail('full');
      }
      throw e;
    }
  }

  /** Retire une réponse (la mienne, ou une réponse reçue sous ma publication, ou en modération). */
  async function removeReply(postId, cid, { own = false, postExists = true } = {}) {
    const b = F.writeBatch(db);
    b.delete(C(postId, cid));
    if (postExists) b.update(P(postId), { nc: F.increment(-1), lc: cid });
    if (own) b.set(priv(shardOf('replies', timeOfReply(cid))), { refs: F.arrayRemove(`${postId}/${cid}`) }, { merge: true });
    await b.commit();
  }

  /** Supprime une publication et ses réponses. */
  async function removePost(postId) {
    const list = await replies(postId);
    const failed = await pool(list, 4, r => removeReply(postId, r.id, { own: r.uid === me() }));
    if (failed) throw fail('partial');
    await F.deleteDoc(P(postId));
  }

  /* ---------- Réagir ---------- */

  /**
   * code : 'b' (Bravo), 'c' (Courage), 'm' (Merci), ou '' pour retirer ma réaction. noted : cette publication est déjà dans
   * la liste de celles où j'ai réagi, et y reste (partir d'un salon) : une écriture au lieu de deux.
   */
  async function react(postId, code, { noted = false } = {}) {
    const set = code === 'b' || code === 'c' || code === 'm';
    const b = F.writeBatch(db);
    b.update(P(postId), new F.FieldPath('r', me()), set ? code : F.deleteField());
    if (!noted) b.set(priv(shardOf('reacts', timeOfPost(postId))), { ids: set ? F.arrayUnion(postId) : F.arrayRemove(postId) }, { merge: true });
    try { await b.commit(); }
    catch (e) {
      if (e && e.code === 'not-found') throw fail('gone');
      if (!denied(e)) throw e;
      // Refusé : la publication a peut-être été supprimée entre-temps
      let post = null;
      try { post = await getPost(postId); } catch { /* on garde le refus */ }
      throw fail(post ? 'denied' : 'gone');
    }
  }

  /* ---------- Abonnements, membres masqués ---------- */

  async function follow(target, targetName, myName) {
    if (!isUid(target) || target === me()) return false;
    if (Object.keys(myState().following).length >= LIMITS.following) throw fail('too-many');
    const at = new Date(now()).toISOString();
    const entry = { n: cleanLine(targetName, 30), at };
    const b = F.writeBatch(db);
    b.set(F.doc(db, 'profiles', target, 'followers', me()), { at, name: cleanLine(myName, 30) });
    b.set(priv('main'), { following: { [target]: entry } }, { merge: true });
    try { await b.commit(); } catch (e) { throw denied(e) ? fail('denied') : e; }
    mine.following[target] = entry; mineOf = me();
    return true;
  }
  async function unfollow(target) {
    if (!isUid(target)) return;
    const b = F.writeBatch(db);
    b.delete(F.doc(db, 'profiles', target, 'followers', me()));
    b.set(priv('main'), { following: { [target]: F.deleteField() } }, { merge: true });
    await b.commit();
    delete mine.following[target];
  }
  async function followerCount(target) {
    try { return (await F.getCountFromServer(F.collection(db, 'profiles', target, 'followers'))).data().count; }
    catch { return null; }
  }
  async function mute(target, name) {
    if (!isUid(target) || target === me()) return;
    await saveMine({ muted: { [target]: cleanLine(name, 30) } });
    mine.muted[target] = cleanLine(name, 30); mineOf = me();
  }
  async function unmute(target) {
    await saveMine({ muted: { [target]: F.deleteField() } });
    delete mine.muted[target];
  }

  /* ---------- Ce qui s'est passé pour moi ---------- */

  /** Réactions et réponses reçues depuis ma dernière visite, suite des discussions où j'ai répondu, nouveaux abonnements. */
  async function activity() {
    const id = me();
    const { seen } = myState();
    const { posts: own } = await page([F.where('uid', '==', id), F.orderBy(F.documentId())], 20);
    const items = [];
    for (const p of own) {
      const s = seen.p[p.id] || { r: 0, n: 0 };
      const reactions = Math.max(0, p.total - (p.mine ? 1 : 0) - s.r);
      const answers = Math.max(0, p.replies - s.n);
      if (reactions || answers) items.push({ type: 'post', post: p, reactions, replies: answers, at: p.at });
    }
    const talks = [];
    const recent = Object.entries(seen.t).sort((a, b) => b[1].at - a[1].at).slice(0, 8);
    await pool(recent, 8, async ([postId, s]) => {
      const p = await getPost(postId);
      if (!p || p.uid === id) return;
      talks.push(p);
      if (p.replies > s.n) items.push({ type: 'talk', post: p, reactions: 0, replies: p.replies - s.n, at: timeOfReply(p.lc) || p.at });
    });
    let followers = 0;
    try {
      // Les nouveaux seulement ; le total se compte à part, sans lire toute la liste
      const [snap, n] = await Promise.all([
        F.getDocs(F.query(F.collection(db, 'profiles', id, 'followers'), F.where('at', '>', seen.f), F.limit(200))),
        followerCount(id),
      ]);
      followers = n || 0;
      snap.forEach(d => {
        const x = d.data() || {};
        const at = cleanLine(x.at, 30);
        if (isUid(d.id) && at && at > seen.f) items.push({ type: 'follow', uid: d.id, name: cleanLine(x.name, 30) || 'Quelqu\'un', at: Date.parse(at) || 0, iso: at });
      });
    } catch { /* les abonnements sont un plus */ }
    items.sort((a, b) => b.at - a.at);
    return { items, posts: own, talks, followers };
  }

  async function saveSeen(seen) {
    // « seen » est remplacé en entier : ce qui est sorti des listes n'y reste pas
    await F.setDoc(priv('main'), { seen }, { mergeFields: ['seen'] });
    mine.seen = seen; mineOf = me();
  }
  /** J'ai vu : on retient où en étaient mes publications, les discussions où j'ai répondu et mes abonné·es. */
  async function markSeen(act) {
    const { seen } = myState();
    const p = {};
    for (const post of act.posts) p[post.id] = { r: post.total - (post.mine ? 1 : 0), n: post.replies };
    const t = { ...seen.t };
    for (const post of act.talks || []) if (t[post.id]) t[post.id] = { n: post.replies, at: t[post.id].at };
    let f = seen.f;
    for (const it of act.items) if (it.type === 'follow' && it.iso > f) f = it.iso;
    await saveSeen({ p, t, f });
  }
  /**
   * J'ai lu cette discussion jusqu'ici. On ne le retient que pour mes publications et pour les discussions où j'ai
   * répondu (joined : je viens de le faire) : les autres n'annoncent rien. Rend vrai s'il y avait quelque chose à retenir.
   */
  async function sawTalk(post, { joined = false } = {}) {
    const { seen } = myState();
    if (post.uid === me()) {
      const r = post.total - (post.mine ? 1 : 0), old = seen.p[post.id];
      if (old ? old.r === r && old.n === post.replies : !r && !post.replies) return false;
      await saveSeen({ ...seen, p: { ...seen.p, [post.id]: { r, n: post.replies } } });
      return true;
    }
    const old = seen.t[post.id];
    if (!joined && (!old || old.n === post.replies)) return false;
    const all = { ...seen.t, [post.id]: { n: post.replies, at: joined ? Math.floor(now()) : old.at } };
    const t = Object.fromEntries(Object.entries(all).sort((a, b) => b[1].at - a[1].at).slice(0, TALKS));
    await saveSeen({ ...seen, t });
    return true;
  }

  /* ---------- Signaler, modérer ---------- */

  async function report({ target, name, text, post = '', c = '', why = '' }) {
    const id = me();
    const data = { by: id, target: String(target), name: cleanLine(name, 30), text: cleanLine(text, LIMITS.report), at: new Date(now()).toISOString() };
    if (post) data.post = String(post).slice(0, 40);
    if (c) data.c = String(c).slice(0, 40);
    if (why) data.why = cleanLine(why, LIMITS.report);
    await F.setDoc(F.doc(db, 'reports', `${id}_${target}_${Date.now()}`), data);
  }

  async function isAdmin() {
    try { return (await F.getDoc(F.doc(db, 'admins', me()))).exists(); }
    catch { return false; }
  }
  async function reports() {
    const snap = await F.getDocs(F.query(F.collection(db, 'reports'), F.limit(50)));
    const out = [];
    snap.forEach(d => {
      const x = d.data() || {};
      if (!isUid(x.target)) return;
      out.push({
        id: d.id, by: cleanLine(x.by, 128), target: String(x.target), name: cleanLine(x.name, 30), text: cleanLine(x.text, LIMITS.report),
        why: cleanLine(x.why, LIMITS.report), at: cleanLine(x.at, 30), post: isPostId(x.post) ? x.post : '', c: isPostId(x.c) ? x.c : '', cam: x.c === 'camera',
      });
    });
    return out.sort((a, b) => (a.at < b.at ? 1 : -1));
  }
  const dismissReport = id => F.deleteDoc(F.doc(db, 'reports', id));
  /** Exclut un membre : plus de publication, de réponse ni de réaction ; sa fiche est retirée. */
  async function ban(target, why = '') {
    await F.setDoc(F.doc(db, 'banned', target), { by: me(), at: new Date(now()).toISOString(), why: cleanLine(why, LIMITS.report) });
    try { await F.deleteDoc(F.doc(db, 'profiles', target)); } catch { /* fiche déjà partie */ }
  }
  const unban = target => F.deleteDoc(F.doc(db, 'banned', target));
  /** Modération : retire les publications d'une personne (cinquante à la fois). Rend le nombre retiré. */
  async function removePostsOf(target) {
    const { posts: list } = await page([F.where('uid', '==', target), F.orderBy(F.documentId())], 50);
    let n = 0;
    for (const p of list) { try { await removePost(p.id); n++; } catch { /* on continue */ } }
    return n;
  }

  /* ---------- Tout retirer (quitter la promo, supprimer son compte) ---------- */

  async function dropReplyRef(ref) {
    const [postId, cid] = String(ref).split('/');
    if (!isPostId(postId) || !isPostId(cid)) return;
    const snap = await F.getDoc(C(postId, cid));
    if (!snap.exists()) return;
    let postExists = false;
    try { postExists = (await F.getDoc(P(postId))).exists(); } catch { /* traité comme disparue */ }
    const b = F.writeBatch(db);
    b.delete(C(postId, cid));
    if (postExists) b.update(P(postId), { nc: F.increment(-1), lc: cid });
    await b.commit();
  }

  /**
   * Retire tout ce que j'ai laissé dans le fil : réponses, réactions, publications, abonnements.
   * Rend { failed } : le nombre d'éléments qui n'ont pas pu être retirés (0 quand tout est parti).
   */
  async function purge() {
    const id = me();
    if (!id) return { failed: 0 };
    let failed = 0;
    const shards = await F.getDocs(F.collection(db, 'users', id, 'social'));
    const refs = [], reacts = [], names = [];
    shards.forEach(d => {
      names.push(d.id);
      const x = d.data() || {};
      if (d.id.startsWith('replies-') && Array.isArray(x.refs)) refs.push(...x.refs);
      if (d.id.startsWith('reacts-') && Array.isArray(x.ids)) reacts.push(...x.ids.filter(isPostId));
    });
    failed += await pool(refs, 5, dropReplyRef);
    await pool(reacts, 5, async postId => {
      // Une publication disparue depuis : rien à retirer
      try { await F.updateDoc(P(postId), new F.FieldPath('r', id), F.deleteField()); }
      catch (e) { if (!e || (e.code !== 'not-found' && !denied(e))) throw e; }
    });
    // Et mes lignes dans les salons où j'ai écrit. Un refus : ces règles ne les connaissent pas, il n'y en a donc aucune
    const dropHere = postId => leaveHere(['posts', postId]).catch(e => { if (!denied(e)) throw e; });
    failed += await pool(reacts, 5, dropHere);
    for (let round = 0; round < 40; round++) {
      const { posts: list } = await page([F.where('uid', '==', id), F.orderBy(F.documentId())], 50);
      if (!list.length) break;
      failed += await pool(list.filter(p => p.room), 3, p => dropHere(p.id));
      const bad = await pool(list, 3, p => removePost(p.id));
      failed += bad;
      if (bad === list.length) break;
    }
    const state = mineOf === id ? mine : cleanMine({});
    await pool(Object.keys(state.following), 5, t => F.deleteDoc(F.doc(db, 'profiles', t, 'followers', id)));
    try {
      const snap = await F.getDocs(F.collection(db, 'profiles', id, 'followers'));
      const ids = [];
      snap.forEach(d => ids.push(d.id));
      await pool(ids, 5, f => F.deleteDoc(F.doc(db, 'profiles', id, 'followers', f)));
    } catch { /* au mieux */ }
    // Le compteur de rythme ne s'efface que le lendemain de la dernière publication (sinon il se remettrait à zéro
    // à la demande) : s'il reste, il ne contient que des nombres et des heures.
    try { await F.deleteDoc(rateRef()); } catch { /* voir ci-dessus */ }
    if (!failed) await pool(names, 5, n => F.deleteDoc(F.doc(db, 'users', id, 'social', n)));
    mine = cleanMine({}); mineOf = null;
    return { failed };
  }

  function reset() { mine = cleanMine({}); mineOf = null; offset = 0; }

  return {
    probe, loadMine, state: myState, acceptCharter, saveBio,
    feed, feedOf, getPost, publish, replies, lastReply, watch, watchPost, reply, removeReply, removePost, react,
    sessions, watchSessions, rdvs, keepRdv, syncClock, saveOnline, saveQuiet, beat, online,
    watchHere, readHere, sayHere, leaveHere,
    acceptCam, watchCams, oldWord, camBox, tidyCam, farewellCam, cutCam, uncutCam, cutCams, camBarred,
    follow, unfollow, followerCount, mute, unmute,
    activity, markSeen, sawTalk,
    report, isAdmin, reports, dismissReport, ban, unban, removePostsOf,
    purge, reset,
    now,
  };
}
