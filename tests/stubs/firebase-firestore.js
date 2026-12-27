// Bouchon Firestore : stockage dans localStorage, sémantique proche de Firestore (fusion, lots atomiques,
// requêtes simples, valeurs spéciales comme serverTimestamp ou increment).
// Par défaut, comme en production avant l'ouverture de la promo : seules les données privées « users/… » sont autorisées.
//   window.__fbConfig.team = true     simule les règles des écrits de groupe (le groupe, son invitation) ; mute : les groupes refusent de répondre
//   window.__fbConfig.promo = true    simule les règles de la promo d'origine (fiches, encouragements, signalements)
//   window.__fbConfig.social = true   simule les règles du fil (publications, réponses, réactions, abonnements, modération)
//   window.__fbConfig.cams = true     et celles des caméras d'un salon ; sans quoi elles sont refusées, comme avant d'être posées
//   window.__fbConfig.ici = true      et celles des personnes présentes (signes de vie, objectifs) ; de même
// window.__fbRelay(changements), si un essai le donne : ce que cette page vient d'écrire, pour le rejouer chez une autre personne
// Les règles simulées ici ne remplacent pas les vraies : celles-ci sont testées sur l'émulateur (rules.test.mjs,
// social.test.mjs). Elles reprennent ce qui dépend de l'application : qui écrit quoi, avec quoi, dans le même envoi.
const KEY = '__fbstore';
const subs = new Map(); // chemin d'un document -> [ {next} ]
const lists = [];       // les listes écoutées : { q, next, error }
const writes = [];
const reads = [];       // ce que l'application a lu sur le « serveur » (un document compte pour un, comme sur la facture)
const known = new Set();   // les documents déjà passés par cet appareil : getDocFromCache les retrouve
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function save(s) { localStorage.setItem(KEY, JSON.stringify(s)); }

export class Timestamp {
  constructor(seconds, nanoseconds) { this.seconds = seconds; this.nanoseconds = nanoseconds; }
  static fromMillis(ms) { return new Timestamp(Math.floor(ms / 1000), Math.round((ms - Math.floor(ms / 1000) * 1000) * 1e6)); }
  static now() { return Timestamp.fromMillis(Date.now()); }
  toMillis() { return this.seconds * 1000 + Math.round(this.nanoseconds / 1e6); }
  toDate() { return new Date(this.toMillis()); }
}
export class FieldPath { constructor(...segments) { this.segments = segments; } }
class Op { constructor(kind, v) { this.kind = kind; this.v = v; } }
export const serverTimestamp = () => new Op('ts');
export const deleteField = () => new Op('del');
export const increment = n => new Op('inc', n);
export const arrayUnion = (...v) => new Op('union', v);
export const arrayRemove = (...v) => new Op('remove', v);
export const documentId = () => ({ kind: 'documentId' });

/** Des octets (les textes de l'éditeur sont compressés) : rangés en base 64 dans la fausse base. */
export class Bytes {
  constructor(b64) { this.b64 = b64; }
  static fromBase64String(s) { return new Bytes(s); }
  static fromUint8Array(u8) { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return new Bytes(btoa(s)); }
  toBase64() { return this.b64; }
  toUint8Array() { return Uint8Array.from(atob(this.b64), c => c.charCodeAt(0)); }
}
const isSpecial = v => v instanceof Bytes || v instanceof Op || v instanceof Timestamp || v instanceof FieldPath;
function isMap(v) { return v && typeof v === 'object' && !Array.isArray(v) && !isSpecial(v); }
let _now = 0;   // l'heure du serveur pour l'envoi en cours (la même pour toutes ses écritures)
const serverNow = () => _now || Date.now();
/** Une valeur telle qu'elle sera rangée : valeurs spéciales résolues, le reste copié. */
function enc(v, prev) {
  if (v instanceof Timestamp) return { __ts: v.toMillis() };
  if (v instanceof Bytes) return { __bytes: v.toBase64() };
  if (v instanceof Op) {
    if (v.kind === 'ts') return { __ts: serverNow() };
    if (v.kind === 'inc') return (typeof prev === 'number' ? prev : 0) + v.v;
    if (v.kind === 'union') { const base = Array.isArray(prev) ? prev.slice() : []; for (const x of v.v) if (!base.includes(x)) base.push(x); return base; }
    if (v.kind === 'remove') return (Array.isArray(prev) ? prev : []).filter(x => !v.v.includes(x));
    throw Object.assign(new Error('deleteField() can only be used with update() and set() with {merge:true}'), { code: 'invalid-argument' });
  }
  if (Array.isArray(v)) return v.map(x => enc(x));
  if (isMap(v) && !(v instanceof Date)) {
    const out = {};
    for (const [k, x] of Object.entries(v)) if (x !== undefined) out[k] = enc(x);
    return out;
  }
  return v === undefined ? undefined : JSON.parse(JSON.stringify(v));
}
/** set(…, { merge: true }) : les cartes non vides fusionnent en profondeur, le reste remplace. */
function deepMerge(a, b) {
  const out = isMap(a) ? { ...a } : {};
  for (const [k, v] of Object.entries(b)) {
    if (v === undefined) continue;
    if (v instanceof Op && v.kind === 'del') { delete out[k]; continue; }
    out[k] = isMap(v) && !(v instanceof Date) && Object.keys(v).length ? deepMerge(out[k], v) : enc(v, out[k]);
  }
  return out;
}
/** update() : chaque chemin reçoit sa valeur, qui remplace ce qui s'y trouvait. */
function applyUpdate(prev, pairs) {
  const out = JSON.parse(JSON.stringify(prev));
  for (const [segs, v] of pairs) {
    let o = out;
    for (const s of segs.slice(0, -1)) { if (!isMap(o[s])) o[s] = {}; o = o[s]; }
    const leaf = segs[segs.length - 1];
    if (v instanceof Op && v.kind === 'del') delete o[leaf];
    else o[leaf] = enc(v, o[leaf]);
  }
  return out;
}
function pairsOf(args) {
  const segs = f => (f instanceof FieldPath ? f.segments : String(f).split('.'));
  if (args.length === 1 && isMap(args[0])) return Object.entries(args[0]).map(([k, v]) => [segs(k), v]);
  const out = [];
  for (let i = 0; i + 1 < args.length; i += 2) out.push([segs(args[i]), args[i + 1]]);
  return out;
}
/** Ce que l'application lit : les horodatages redeviennent des objets Timestamp. */
function revive(v) {
  if (Array.isArray(v)) return v.map(revive);
  if (v && typeof v === 'object') {
    if (typeof v.__ts === 'number' && Object.keys(v).length === 1) return Timestamp.fromMillis(v.__ts);
    if (typeof v.__bytes === 'string' && Object.keys(v).length === 1) return new Bytes(v.__bytes);
    const out = {};
    for (const [k, x] of Object.entries(v)) out[k] = revive(x);
    return out;
  }
  return v;
}

const cfg = () => window.__fbConfig || {};
const me = () => { try { return (JSON.parse(localStorage.getItem('__fbuser')) || {}).uid || null; } catch { return null; } };
function deny() { const e = new Error('Missing or insufficient permissions.'); e.code = 'permission-denied'; e.name = 'FirebaseError'; return e; }

/* ---------- Règles de sécurité simulées ---------- */
const V1_KEYS = ['v', 'name', 'field', 'year', 'pct', 'week', 'weekPages', 'streak', 'heat', 'notes', 'joinedAt', 'updatedAt'];
const ID = /^[0-9]{13}-[a-z0-9]{8}$/;
const ms = x => (x && typeof x.__ts === 'number' ? x.__ts : 0);
function rateOk(n, o, now) {
  const today = Math.floor(now / 86400000);
  const fresh = (o.d || 0) !== today;
  const keys = ['d', 'pn', 'pa', 'lp', 'cn', 'ca', 'lc'];
  if (Object.keys(n).length !== keys.length || !keys.every(k => k in n)) return false;
  const postStep = ms(n.pa) === now && n.pn === (fresh ? 1 : (o.pn || 0) + 1) && n.pn <= 20 && now > ms(o.pa) + 30000 && typeof n.lp === 'string'
    && n.cn === (fresh ? 0 : (o.cn || 0)) && ms(n.ca) === ms(o.ca) && n.lc === (o.lc || '');
  const replyStep = ms(n.ca) === now && n.cn === (fresh ? 1 : (o.cn || 0) + 1) && n.cn <= 150 && now > ms(o.ca) + 5000 && typeof n.lc === 'string'
    && n.pn === (fresh ? 0 : (o.pn || 0)) && ms(n.pa) === ms(o.pa) && n.lp === (o.lp || '');
  return n.d === today && (postStep || replyStep);
}
/**
 * op : { kind: 'get' | 'list' | 'create' | 'update' | 'delete', path, before, after, limit }
 * env : { before(path), after(path), now } : l'état de la base avant et après l'envoi
 */
function allowed(op, env) {
  const parts = op.path.split('/');
  const uid = me();
  const c = cfg();
  const read = op.kind === 'get' || op.kind === 'list';
  const write = op.kind === 'create' || op.kind === 'update';
  if (parts[0] === 'users') return !!uid && parts[1] === uid;
  if (parts[0] === 'groups' || parts[0] === 'invites') return !!c.team && !!teamOk(op, env, parts, uid);
  if (!c.promo && !c.social) return false;
  const social = !!c.social;
  const banned = () => env.before('banned/' + uid) !== undefined;
  const admin = () => social && !!uid && env.before('admins/' + uid) !== undefined;
  const profile = () => env.before('profiles/' + uid);
  const member = () => social && !!uid && !banned() && !!profile() && profile().cg === 1;
  if (parts[0] === 'profiles') {
    if (parts.length === 2) {
      if (op.kind === 'get') return true;
      if (op.kind === 'list') return !!uid;
      if (op.kind === 'delete') return parts[1] === uid || admin();
      // La modération retire une photo : c'est tout ce qu'elle change à la fiche de quelqu'un d'autre
      if (parts[1] !== uid) return !!c.faces && op.kind === 'update' && admin() && !('ph' in op.after) && Object.keys(op.before).every(k => k === 'ph' || JSON.stringify(op.before[k]) === JSON.stringify(op.after[k])) && Object.keys(op.after).every(k => k in op.before);
      if (social && banned()) return false;
      const keys = social ? V1_KEYS.concat(['kind', 'bio', 'cg'], c.faces ? ['ph'] : []) : V1_KEYS;   // les règles d'origine refusent tout champ en plus
      return Object.keys(op.after).every(k => keys.includes(k)) && (!('cg' in op.after) || op.after.cg === 1);
    }
    if (parts[2] === 'cheers') {
      if (!uid) return false;
      if (read) return true;
      if (write) return parts[3] === uid && parts[1] !== uid;
      return parts[3] === uid || parts[1] === uid;
    }
    if (!social) return false;
    if (parts[2] === 'followers') {
      if (read) return !!uid;
      if (op.kind === 'delete') return parts[3] === uid || parts[1] === uid;
      return parts[3] === uid && parts[1] !== uid && member() && Object.keys(op.after).every(k => k === 'at' || k === 'name');
    }
    if (parts[2] === 'meta' && parts[3] === 'rate') {
      if (op.kind === 'delete') return (parts[1] === uid && op.before && op.before.d < Math.floor(env.now / 86400000)) || admin();
      if (parts[1] !== uid || op.kind === 'list') return false;
      return op.kind === 'get' || rateOk(op.after, op.before || {}, env.now);
    }
    return false;
  }
  if (parts[0] === 'reports') {
    if (op.kind === 'create') {
      const keys = social ? ['by', 'target', 'name', 'text', 'at', 'post', 'c', 'why'] : ['by', 'target', 'name', 'text', 'at'];
      return !!uid && op.after.by === uid && Object.keys(op.after).every(k => keys.includes(k));
    }
    return social && admin() && op.kind !== 'update' && (op.kind !== 'list' || op.limit <= 100);
  }
  if (!social) return false;
  if (parts[0] === 'portraits') {
    if (!c.faces || op.kind === 'list') return false;                       // des règles d'avant la photo : tout est refusé
    if (op.kind === 'get') return !!uid;
    if (op.kind === 'delete') return parts[1] === uid || admin();
    const d = op.after;
    return parts[1] === uid && member() && Object.keys(d).every(k => ['v', 'b', 'at'].includes(k)) && Number.isInteger(d.v) && d.v > 0
      && typeof d.b === 'string' && d.b.length <= 40000 && d.b.startsWith('/9j/') && ms(d.at) === env.now;
  }
  if (parts[0] === 'posts' && parts.length === 2) {
    if (op.kind === 'get') return !!uid;
    if (op.kind === 'list') return !!uid && op.limit <= 100;
    if (op.kind === 'delete') return !!op.before && (op.before.uid === uid || admin());
    if (op.kind === 'create') {
      const d = op.after;
      const rate = env.after(`profiles/${uid}/meta/rate`);
      const at = 9999999999999 - Number(parts[1].slice(0, 13));
      return member() && ID.test(parts[1]) && Math.abs(at - env.now) < 900000
        && d.v === 1 && d.uid === uid && d.name === profile().name && d.kind === (profile().kind || 'these')
        && ['', 'victoire', 'question', 'astuce', 'mou', 'seance'].includes(d.tag)
        && typeof d.t === 'string' && d.t.length >= 1 && d.t.length <= 600 && ms(d.at) === env.now
        && isMap(d.r) && Object.keys(d.r).length === 0 && d.nc === 0
        && Object.keys(d).every(k => ['v', 'uid', 'name', 'kind', 'tag', 't', 'at', 'st', 'r', 'nc'].includes(k))
        && !!rate && rate.lp === parts[1] && ms(rate.pa) === env.now;
    }
    // Mise à jour : une réaction (la mienne seulement) ou le compteur de réponses (avec la réponse, dans le même envoi)
    const b = op.before, a = op.after;
    const changed = [...new Set([...Object.keys(b), ...Object.keys(a)])].filter(k => JSON.stringify(b[k]) !== JSON.stringify(a[k]));
    if (!uid || !changed.length) return !!uid;
    if (changed.every(k => k === 'r')) {
      const rb = b.r || {}, ra = a.r || {};
      const keys = [...new Set([...Object.keys(rb), ...Object.keys(ra)])].filter(k => rb[k] !== ra[k]);
      if (!keys.every(k => k === uid)) return false;
      return !(uid in ra) || (member() && ['b', 'c', 'm'].includes(ra[uid]));
    }
    if (changed.every(k => k === 'nc' || k === 'lc') && ID.test(a.lc || '')) {
      const cp = `posts/${parts[1]}/comments/${a.lc}`;
      if (a.nc === (b.nc || 0) + 1) return a.nc <= 100 && env.before(cp) === undefined && env.after(cp) !== undefined;
      if (a.nc === (b.nc || 0) - 1) return a.nc >= 0 && env.before(cp) !== undefined && env.after(cp) === undefined;
    }
    return false;
  }
  if (parts[0] === 'posts' && parts[2] === 'comments' && parts.length === 4) {
    const postPath = 'posts/' + parts[1];
    if (op.kind === 'get') return !!uid;
    if (op.kind === 'list') return !!uid && op.limit <= 200;
    if (op.kind === 'create') {
      const d = op.after, pb = env.before(postPath), pa = env.after(postPath);
      const rate = env.after(`profiles/${uid}/meta/rate`);
      return member() && ID.test(parts[3]) && Math.abs(Number(parts[3].slice(0, 13)) - env.now) < 900000
        && d.uid === uid && d.name === profile().name && typeof d.t === 'string' && d.t.length >= 1 && d.t.length <= 400 && ms(d.at) === env.now
        && Object.keys(d).length === 4 && !!pb && !!pa && pa.nc === (pb.nc || 0) + 1 && pa.lc === parts[3]
        && !!rate && rate.lc === `${parts[1]}/${parts[3]}` && ms(rate.ca) === env.now;
    }
    if (op.kind === 'delete') {
      if (!uid || !op.before) return false;
      const pb = env.before(postPath);
      if (!pb) return op.before.uid === uid || admin();
      if (!(op.before.uid === uid || pb.uid === uid || admin())) return false;
      const pa = env.after(postPath);
      return !pa || (pa.nc === pb.nc - 1 && pa.lc === parts[3]);
    }
    return false;
  }
  if (parts[0] === 'posts' && parts[2] === 'ici' && c.ici) {
    if (read) return member() && (op.kind === 'get' || op.limit <= 100);
    if (op.kind === 'delete') return parts[3] === uid || admin();
    const d = op.after, room = env.before('posts/' + parts[1]);
    const nb = (k, max) => !(k in d) || (typeof d[k] === 'number' && d[k] >= 0 && d[k] <= max);
    return parts[3] === uid && member() && !!room && room.tag === 'seance' && ms(d.at) === env.now && d.n === profile().name
      && Object.keys(d).every(k => ['at', 'n', 'd', 'si', 'b', 'f', 'mn', 'w', 'p'].includes(k))
      && (!('b' in d) || (typeof d.b === 'string' && d.b.length <= 140)) && nb('mn', 240) && nb('w', 20000) && nb('p', 99);
  }
  if (parts[0] === 'posts' && parts[2] === 'cams' && c.cams) {
    const card = who => env.before(`posts/${parts[1]}/cams/${who}`);
    const open = env.before('config/nocams') === undefined;
    if (parts[4] === 'mail') {
      const fromMe = parts[5] === uid + '_o' || parts[5] === uid + '_a';
      if (read) return parts[3] === uid;
      if (op.kind === 'delete') return parts[3] === uid || fromMe;
      return fromMe && parts[3] !== uid && member() && open && ms(op.after.at) === env.now && (!op.before || ms(op.before.at) < env.now - 3000)
        && typeof op.after.s === 'string' && op.after.s.length <= 20000 && !!card(uid) && !!card(parts[3]);
    }
    if (read) return member() && open && (op.kind === 'get' || op.limit <= 8);
    const mark = !!op.before && 'off' in op.before;                   // la modération a coupé cette caméra
    if (op.kind === 'delete') {
      const call = env.before(`posts/${parts[1]}/cams/${parts[3]}/mail/${uid}_o`);
      return (parts[3] === uid && !mark) || admin() || (member() && !!card(uid) && !!call && ms(call.at) < env.now - 10000);
    }
    const d = op.after, room = env.before('posts/' + parts[1]), word = env.before(`posts/${d.p}${d.c ? '/comments/' + d.c : ''}`);
    if (admin() && Object.keys(d).length === 1 && d.off === true) return true;
    return parts[3] === uid && !mark && member() && open && !!room && (room.uid === uid || (room.r || {})[uid] === 'c') && Object.keys(d).every(k => ['at', 'n', 'y', 'p', 'c'].includes(k)) && ms(d.at) === env.now && /^[a-z0-9]{8}$/.test(d.n) && d.y === 18
      && !!room && room.tag === 'seance' && ms(room.at) > env.now - 3 * 3600000 && !!word && word.uid === uid && ms(word.at) < env.now - 86400000;
  }
  if (parts[0] === 'admins') return op.kind === 'get' && parts[1] === uid;
  if (parts[0] === 'banned') return admin() && (read ? (op.kind !== 'list' || op.limit <= 100) : (op.kind === 'delete' || (op.kind === 'create' && parts[1] !== uid && op.after.by === uid)));
  return false;
}
/** Les écrits de groupe : on y entre par une place, et la clé de cette place est dans mon compte (son empreinte n'est pas recalculée ici). */
function teamOk(op, env, parts, uid) {
  const inside = (at, g) => { const key = uid && at(`users/${uid}/groups/${g}`), d = at('groups/' + g); return !!key && !!d && !!d.k && !!d.k[key.p]; };
  if (parts[0] === 'invites') {
    if (op.kind === 'get' || op.kind === 'list') return op.kind === 'get';
    const g = (op.after || op.before).g, group = env.after('groups/' + g);
    if (op.kind === 'delete') return !group || inside(env.before, g);
    return !!group && group.code === parts[1] && (inside(env.after, g) || inside(env.before, g));
  }
  if (cfg().mute) return false;
  const g = parts[1], b = op.before, a = op.after, was = inside(env.before, g);
  if (parts.length > 2) return was || (parts[2] === 'out' && op.kind === 'get' && !!uid);
  if (op.kind === 'get') return !!uid && (env.before(op.path) === undefined || was);
  if (op.kind === 'create') return Object.keys(a.k).length === 1 && inside(env.after, g);
  if (op.kind === 'delete') return was && Object.keys(b.k).length === 1;
  if (op.kind !== 'update' || a.v < b.v || Object.keys(a).length > 40) return false;
  // Qui est du groupe y change tout, sauf donner une place ; qui entre prend une place libre, avec l'invitation du moment
  const fresh = Object.keys(a.k).filter(p => a.k[p] !== b.k[p]);
  if (was) return !fresh.length;
  const key = env.after(`users/${uid}/groups/${g}`);
  return inside(env.after, g) && fresh.length === 1 && fresh[0] === key.p && !(key.p in b.k) && Object.keys(a.k).length <= 12 && !!b.code && key.c === b.code;
}
function checkRead(kind, path, limit) {
  const s = load();
  if (!allowed({ kind, path, limit: limit == null ? Infinity : limit }, { before: p => s[p], after: p => s[p], now: Date.now() })) throw deny();
}

function snap(path, pending, fromCache) {
  const d = load()[path];
  return {
    id: path.split('/').pop(),
    ref: { path },
    exists: () => d !== undefined,
    data: () => (d === undefined ? undefined : revive(JSON.parse(JSON.stringify(d)))),
    metadata: { hasPendingWrites: !!pending, fromCache: !!fromCache },
  };
}
function cached(path, d) {
  return { id: path.split('/').pop(), ref: { path }, exists: () => true, data: () => revive(JSON.parse(JSON.stringify(d))), metadata: { hasPendingWrites: false, fromCache: true } };
}
function notify(path, pending) {
  known.add(path);
  if (!refused(path)) (subs.get(path) || []).forEach(s => s.next(snap(path, pending, false)));
  const parent = path.split('/').slice(0, -1).join('/');
  for (const l of lists.slice()) if (l.q.path === parent) l.next(listSnap(run(l.q), pending, false));
}
/** Ma place dans un groupe vient d'être libérée : comme la vraie base, on ne le suit plus, et l'écoute s'arrête sur un refus. */
function refused(path) {
  if (!path.startsWith('groups/')) return false;
  try { checkRead('get', path); return false; } catch (e) { (subs.get(path) || []).splice(0).forEach(s => s.error && s.error(e)); return true; }
}
const listSnap = (docs, pending, fromCache) => ({
  docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn),
  metadata: { hasPendingWrites: !!pending, fromCache: !!fromCache },
});
/** Une lecture sur le serveur : le document est désormais connu de l'appareil. */
function readFrom(path) { reads.push(path); known.add(path); }
window.__fbStore = {
  get: p => load()[p],
  set: (p, d) => { const s = load(); s[p] = d; save(s); },
  del: p => { const s = load(); delete s[p]; save(s); },
  /** Un autre membre écrit (ou supprime) pendant que la page est ouverte : les écoutes sont prévenues. */
  remoteAll(changes) { const s = load(); for (const [p, d] of Object.entries(changes)) { if (d === null) delete s[p]; else s[p] = d; } save(s); for (const p of Object.keys(changes)) notify(p, false); },
  all: () => load(),
  remoteSet(p, d, merge = true) { const s = load(); s[p] = merge ? deepMerge(s[p], d) : d; save(s); notify(p, false); },
  /** Le temps passe pour le compteur de rythme : les derniers envois de cette personne datent d'une minute et demie. */
  later(uid) { const s = load(); const r = s[`profiles/${uid}/meta/rate`]; if (r) { r.pa = { __ts: Date.now() - 90000 }; r.ca = { __ts: Date.now() - 90000 }; save(s); } },
  writes, reads,
  /** Combien d'écoutes sont en cours, en dehors du journal de la personne. */
  listening: () => lists.length + [...subs.entries()].filter(([p, l]) => l.length && !p.startsWith('users/')).length,
};
export function initializeFirestore() { return { kind: 'db' }; }
export function getFirestore() { return { kind: 'db' }; }
/* held : { chemin: données } — ce que le serveur a encore, tant que les écritures de cet appareil attendent d'être envoyées */
export async function waitForPendingWrites() { while (cfg().held) await new Promise(r => setTimeout(r, 50)); await ack(); }
export async function terminate() { window.__fbClosed = true; }
export async function clearIndexedDbPersistence() { localStorage.setItem('__fbcleared', '1'); }
export function persistentLocalCache(o) { return o; }
export function persistentMultipleTabManager() { return {}; }
export function doc(db, ...parts) { return { path: parts.join('/') }; }
export function collection(db, ...parts) { return { path: parts.join('/'), kind: 'collection' }; }
export function orderBy(field, dir = 'asc') { return { kind: 'orderBy', field, dir }; }
export function limit(n) { return { kind: 'limit', n }; }
export function where(field, op, value) { return { kind: 'where', field, op, value }; }
export function startAfter(v) { return { kind: 'startAfter', v }; }
export function startAt(v) { return { kind: 'startAt', v }; }
export function endAt(v) { return { kind: 'endAt', v }; }
export function query(col, ...cons) { return { ...col, cons: (col.cons || []).concat(cons) }; }
/* Ce que la vraie bibliothèque refuse avant tout envoi, et qu'un bouchon trop tolérant laisserait passer en test
   pour échouer en ligne : un tableau placé directement dans un tableau (« Nested arrays are not supported »),
   une fonction, un nom de champ vide. Vérifié face au vrai SDK (10.8.1). Les valeurs undefined sont ignorées,
   comme avec l'option ignoreUndefinedProperties que l'application active. */
function validate(value, path, inArray) {
  const fail = why => { const e = new Error(`Function setDoc() called with invalid data. ${why} (found in ${path || 'document'})`); e.code = 'invalid-argument'; e.name = 'FirebaseError'; throw e; };
  if (typeof value === 'function' || typeof value === 'symbol') fail('Unsupported field value: a function');
  if (isSpecial(value)) {
    if (inArray && value instanceof Op) fail('Field transforms are not supported inside arrays');
    return;
  }
  if (Array.isArray(value)) {
    if (inArray) fail('Nested arrays are not supported');
    value.forEach((v, i) => validate(v, `${path}[${i}]`, true));
  } else if (value && typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null && !(value instanceof Date)) fail(`Unsupported field value: a custom ${value.constructor && value.constructor.name} object`);
    for (const [k, v] of Object.entries(value)) {
      if (!k) fail('Document fields must not be empty');
      validate(v, path ? `${path}.${k}` : k, false);
    }
  }
}

/** Un envoi (une ou plusieurs écritures) : tout passe ou rien ne passe. */
function commit(ops) {
  if (window.__fbDeny) throw deny();
  const before = load();
  const after = { ...before };
  _now = Date.now();
  try {
    const kinds = [];
    for (const op of ops) {
      const prev = after[op.path];
      if (op.type === 'delete') { kinds.push({ kind: 'delete', path: op.path, before: before[op.path] }); delete after[op.path]; continue; }
      if (op.type === 'update') {
        if (prev === undefined) throw Object.assign(new Error('No document to update: ' + op.path), { code: 'not-found', name: 'FirebaseError' });
        after[op.path] = applyUpdate(prev, op.pairs);
      } else if (op.opts && op.opts.merge) after[op.path] = deepMerge(prev, op.data);
      else if (op.opts && op.opts.mergeFields) {
        const next = isMap(prev) ? { ...prev } : {};
        for (const f of op.opts.mergeFields) {
          // « a.b.c » : seul ce champ-là est remplacé (comme la vraie base, un champ annoncé et absent est refusé)
          const keys = f.split('.');
          const leaf = keys.pop();
          let to = next;
          let from = op.data;
          for (const k of keys) { to = to[k] = isMap(to[k]) ? { ...to[k] } : {}; from = isMap(from) ? from[k] : undefined; }
          if (!isMap(from) || from[leaf] === undefined) throw Object.assign(new Error(`Field '${f}' is specified in your field mask but missing from your input data.`), { code: 'invalid-argument', name: 'FirebaseError' });
          if (from[leaf] instanceof Op && from[leaf].kind === 'del') delete to[leaf]; else to[leaf] = enc(from[leaf], to[leaf]);
        }
        after[op.path] = next;
      } else after[op.path] = enc(op.data);
      kinds.push({ kind: before[op.path] === undefined ? 'create' : 'update', path: op.path, before: before[op.path], after: after[op.path] });
    }
    const env = { before: p => before[p], after: p => after[p], now: _now };
    for (const k of kinds) if (!allowed(k, env)) throw deny();
    save(after);
    for (const op of ops) {
      if (op.type === 'delete') writes.push({ path: op.path, deleted: true });
      else writes.push({ path: op.path, data: JSON.parse(JSON.stringify(op.type === 'update' ? after[op.path] : enc(op.dataForLog))), merge: !!(op.opts && op.opts.merge), ...(op.type === 'update' ? { update: true } : {}), ...(ops.length > 1 ? { batch: true } : {}) });
    }
  } finally { _now = 0; }
  if (window.__fbRelay) window.__fbRelay(Object.fromEntries(ops.map(op => [op.path, after[op.path] === undefined ? null : after[op.path]])));
  for (const op of ops) {
    notify(op.path, true);
    // Le vrai SDK ne rappelle pas une écoute ordinaire quand le serveur confirme : quietAck l'imite
    if (!cfg().quietAck) setTimeout(() => notify(op.path, false), 40);
  }
}
/* Pour le relevé des écritures, on garde ce que l'application a envoyé (sans les suppressions de champ) */
const loggable = data => { const out = {}; for (const [k, v] of Object.entries(data)) if (!(v instanceof Op && v.kind === 'del')) out[k] = isMap(v) && !(v instanceof Date) ? loggable(v) : v; return out; };
const setOp = (ref, data, opts) => { validate(data, '', false); return { type: 'set', path: ref.path, data, opts, dataForLog: loggable(data) }; };
const updateOp = (ref, args) => { const pairs = pairsOf(args); pairs.forEach(([, v]) => validate(v, '', false)); return { type: 'update', path: ref.path, pairs }; };

/**
 * Comme le vrai Firestore : une écriture s'applique tout de suite sur l'appareil, mais sa promesse n'aboutit qu'une
 * fois le serveur joint. Hors ligne, c'est au retour du réseau ; window.__fbHang simule un réseau qui ne répond pas.
 */
const ack = () => (window.__fbHang ? new Promise(() => {})
  : navigator.onLine === false ? new Promise(r => window.addEventListener('online', () => setTimeout(r, 30), { once: true }))
  : Promise.resolve());
export async function setDoc(ref, data, opts) { commit([setOp(ref, data, opts)]); await ack(); }
export async function updateDoc(ref, ...args) { commit([updateOp(ref, args)]); await ack(); }
export async function deleteDoc(ref) { commit([{ type: 'delete', path: ref.path }]); await ack(); }
export function writeBatch() {
  const ops = [];
  const b = {
    set(ref, data, opts) { ops.push(setOp(ref, data, opts)); return b; },
    update(ref, ...args) { ops.push(updateOp(ref, args)); return b; },
    delete(ref) { ops.push({ type: 'delete', path: ref.path }); return b; },
    async commit() { commit(ops.splice(0)); await ack(); },
  };
  return b;
}
export async function getDoc(ref) {
  if (window.__fbHang) await new Promise(() => {});
  if (cfg().offline) {
    // Le vrai SDK rend alors la copie gardée par l'appareil ; il n'échoue que s'il n'en a pas. kept : cette copie
    if (cfg().kept && cfg().kept[ref.path]) return cached(ref.path, cfg().kept[ref.path]);
    const e = new Error('offline'); e.code = 'unavailable'; throw e;
  }
  checkRead('get', ref.path);
  readFrom(ref.path);
  return snap(ref.path, false, false);
}
/** Le serveur, ou rien : jamais la copie gardée. */
export async function getDocFromServer(ref) {
  if (window.__fbHang) await new Promise(() => {});
  // noServer : « en ligne », mais le serveur ne répond pas
  if (cfg().offline || cfg().noServer || navigator.onLine === false) { const e = new Error('Failed to get document from server.'); e.code = 'unavailable'; throw e; }
  checkRead('get', ref.path);
  readFrom(ref.path);
  return snap(ref.path, false, false);
}
/** Une transaction lit le serveur, jamais la copie de l'appareil ; sans réseau elle échoue. */
export async function runTransaction(db, fn) {
  if (cfg().offline) { const e = new Error('Failed to get document because the client is offline.'); e.code = 'unavailable'; throw e; }
  await new Promise(r => setTimeout(r, cfg().txDelay || cfg().serverDelay || 30));
  const ops = [];
  const out = await fn({
    get: async ref => { checkRead('get', ref.path); readFrom(ref.path); const h = cfg().held; return h && h[ref.path] ? cached(ref.path, h[ref.path]) : snap(ref.path, false, false); },
    set(ref, data, opts) { ops.push(setOp(ref, data, opts)); },
    update(ref, ...args) { ops.push(updateOp(ref, args)); },
    delete(ref) { ops.push({ type: 'delete', path: ref.path }); },
  });
  if (!ops.length) return out;
  if (navigator.onLine === false) throw Object.assign(new Error('offline'), { code: 'unavailable' });
  commit(ops);
  await ack();
  return out;
}
/** Sans réseau et sans rien compter : seulement ce que l'appareil a déjà lu. Comme le vrai SDK, une erreur sinon. */
export async function getDocFromCache(ref) {
  if (!known.has(ref.path)) { const e = new Error('Failed to get document from cache.'); e.code = 'unavailable'; throw e; }
  return snap(ref.path, false, true);
}
/** Deux valeurs d'un même champ, dans l'ordre de Firestore (les horodatages se comparent par leur heure). */
const cmp = v => (v instanceof Timestamp ? v.toMillis() : v);
function run(q) {
  const cons = q.cons || [];
  const lim = cons.find(c => c.kind === 'limit');
  checkRead('list', q.path + '/x', lim ? lim.n : null);
  const s = load();
  const depth = q.path.split('/').length + 1;
  // Sans tri demandé, Firestore range par identifiant
  let docs = Object.keys(s).filter(p => p.startsWith(q.path + '/') && p.split('/').length === depth).sort().map(p => snap(p, false, false));
  for (const c of cons) {
    if (c.kind === 'where') {
      if (c.op === '==') docs = docs.filter(d => d.data()[c.field] === c.value);
      else if (c.op === 'in') docs = docs.filter(d => c.value.includes(d.data()[c.field]));
      else if (c.op === '>') docs = docs.filter(d => typeof cmp(d.data()[c.field]) === typeof cmp(c.value) && cmp(d.data()[c.field]) > cmp(c.value));
      else throw Object.assign(new Error('Bouchon : opérateur non géré ' + c.op), { code: 'invalid-argument' });
    }
    if (c.kind === 'orderBy') {
      const byId = c.field && c.field.kind === 'documentId';
      docs.sort((a, b) => { const x = byId ? a.id : cmp(a.data()[c.field]), y = byId ? b.id : cmp(b.data()[c.field]); return (x > y ? 1 : x < y ? -1 : 0) * (c.dir === 'desc' ? -1 : 1); });
    }
    if (c.kind === 'startAfter') { const v = c.v && c.v.id ? c.v.id : c.v; docs = docs.filter(d => d.id > v); }
    if (c.kind === 'startAt' || c.kind === 'endAt') {
      // La borne porte sur le champ du tri, comprise
      const by = cons.find(x => x.kind === 'orderBy');
      const at = d => (by.field && by.field.kind === 'documentId' ? d.id : cmp(d.data()[by.field]));
      docs = docs.filter(d => (c.kind === 'startAt' ? at(d) >= c.v : at(d) <= c.v));
    }
    if (c.kind === 'limit') docs = docs.slice(0, c.n);
  }
  return docs;
}
/** Comme le vrai SDK : sans réseau, une erreur plutôt que la copie de l'appareil. */
export async function getDocsFromServer(q) {
  if (cfg().offline) { const e = new Error('Failed to get documents from server.'); e.code = 'unavailable'; throw e; }
  return getDocs(q);
}
export async function getDocs(q) {
  if (cfg().listDelay) await new Promise(r => setTimeout(r, cfg().listDelay));       // un serveur lent
  const docs = run(q);
  if (docs.length) docs.forEach(d => readFrom(d.ref.path)); else reads.push(q.path);
  return listSnap(docs, false, false);
}
export async function getCountFromServer(q) {
  const n = run(q).length;
  return { data: () => ({ count: n }) };
}
export function onSnapshot(ref, opts, next, error) {
  if (typeof opts === 'function') { error = next; next = opts; }
  if (ref.kind === 'collection') {
    const l = { q: ref, next, error };
    lists.push(l);
    const stop = () => { const i = lists.indexOf(l); if (i >= 0) lists.splice(i, 1); };
    if (cfg().failListen) { setTimeout(() => { stop(); error({ code: cfg().failListen }); }, 50); return stop; }
    setTimeout(() => {
      if (!lists.includes(l)) return;
      let docs;
      try { docs = run(ref); } catch (e) { stop(); error(e); return; }
      // D'abord ce que l'appareil connaît déjà, puis la réponse du serveur
      next(listSnap(docs.filter(d => known.has(d.ref.path)), false, true));
      if (cfg().offline) return;
      setTimeout(() => {
        if (!lists.includes(l)) return;
        const now = run(ref);
        now.forEach(d => readFrom(d.ref.path));
        next(listSnap(now, false, false));
      }, cfg().serverDelay || 60);
    }, 10);
    return stop;
  }
  const entry = { next, error };
  if (!subs.has(ref.path)) subs.set(ref.path, []);
  subs.get(ref.path).push(entry);
  const c = cfg();
  if (c.failListen) { setTimeout(() => error({ code: c.failListen }), 50); return () => {}; }
  const here = () => (subs.get(ref.path) || []).includes(entry);
  // stale : la copie que l'appareil avait gardée, quand elle date (le serveur, lui, a avancé)
  if (c.cacheFirst) setTimeout(() => { if (here()) next(c.stale && c.stale[ref.path] ? cached(ref.path, c.stale[ref.path]) : snap(ref.path, false, true)); }, 20);
  if (!c.offline) setTimeout(() => { if (here() && !refused(ref.path)) { known.add(ref.path); next(snap(ref.path, false, false)); } }, c.serverDelay || 60);
  return () => { const arr = subs.get(ref.path) || []; const i = arr.indexOf(entry); if (i >= 0) arr.splice(i, 1); };
}
