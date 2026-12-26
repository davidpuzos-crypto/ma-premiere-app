/* ============================================================
   COMMUN — les écrits de groupe dans la base

   La couche de données, sans aucun accès à la page : les calculs sont dans groupes.js, les écrans dans equipe.js. Les
   fonctions de Firestore lui sont passées (fs) : le même module tourne dans le navigateur et, pour les tests, face à
   l'émulateur avec les vraies règles de sécurité (firestore.rules).

   Ce qui vit où :
     groups/{groupe}                   le travail commun (la forme est décrite dans groupes.js), et k, les places prises
     groups/{groupe}/texts, images     ce qui s'écrit dans l'éditeur (texts.js, images.js) ; pens/{partie}, qui écrit où (stylo.js)
     groups/{groupe}/…                 ce qui va avec ; out/{place} : une place libérée par quelqu'un d'autre
     invites/{code}                    ce que montre le lien d'invitation, sans compte
     courses/{code}                    un cours ; g/{groupe} la fiche d'un groupe, t/{groupe} la réponse de l'enseignant·e
     users/{compte}/groups/{groupe}    privé : ma place (p), ma clé (s), et tout ce qui, dans ce projet, n'est qu'à moi
     users/{compte}/courses/{cours}    privé : la clé d'un cours que j'ai créé

   Deux sortes d'écritures. Le travail courant (des pages, un titre, un prénom) part tout de suite, et attend le réseau s'il
   manque : send. Tout ce qui touche aux places (créer, entrer, partir, libérer) passe par une transaction : cela se fait
   maintenant, ou cela ne se fait pas ; rien ne reste en attente pour se produire deux jours plus tard.
============================================================ */
import { dayKey } from './core.js';
import { VERSION, MAX_MEMBERS, newCode, newPlace, applied, cleanShared, teamFrom, freeing, inviteOf, readInvite, readCard, hasPlan, same, sameName } from './groupes.js';

const ID = 'abcdefghijklmnopqrstuvwxyz0123456789';
const random = n => [...crypto.getRandomValues(new Uint8Array(n))];
/** Vingt caractères : personne ne tombe dessus par hasard. Les projets du compte ont la même forme d'identifiant. */
const newId = () => 'g' + random(19).map(b => ID[b % 36]).join('');
const newKey = () => random(24).map(b => b.toString(16).padStart(2, '0')).join('');
/** L'empreinte d'une clé, telle que la calculent aussi les règles. */
export async function markOf(key) {
  const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join('');
}

const SUBS = ['texts', 'pens', 'images', 'ici', 'sit', 'out'];      // ce qui peut se trouver sous un groupe, à effacer avec lui
const CHUNK = 400;                                        // la base refuse plus de 500 ajouts d'un coup
const WAIT = 15000;

/** why : 'signin', 'offline', 'closed' (l'invitation n'existe plus), 'taken' (la place est prise), 'twin' (ce prénom a déjà un compte), 'full', 'name', 'gone' (le groupe n'existe plus), 'denied'. */
export function trouble(why, cause) {
  const e = new Error('commun/' + why);
  e.why = why;
  if (cause) e.cause = cause;
  return e;
}
const reason = e => (e && e.why) || { 'permission-denied': 'denied', 'not-found': 'gone', unavailable: 'offline', 'deadline-exceeded': 'offline', unauthenticated: 'signin' }[e && e.code] || 'error';

export function createCommun({ fs: F, db, uid, now = () => new Date(), wait = WAIT }) {
  const me = () => { const u = uid(); if (!u) throw trouble('signin'); return u; };
  const groupRef = g => F.doc(db, 'groups', g);
  const keyRef = g => F.doc(db, 'users', me(), 'groups', g);
  const inviteRef = c => F.doc(db, 'invites', c);
  const courseRef = c => F.doc(db, 'courses', c);
  const cardRef = (c, g) => F.doc(db, 'courses', c, 'g', g);
  const replyRef = (c, g) => F.doc(db, 'courses', c, 't', g);
  const stamp = () => now().toISOString();
  const path = p => new F.FieldPath(...p);
  const args = ops => ops.flatMap(({ path: p, op, v }) => [path(p), op === 'del' ? F.deleteField() : op === 'inc' ? F.increment(v) : v]);

  /** Tout de suite, ou pas du tout. Sans réseau, la base réessaie longtemps : au-delà de quinze secondes, on le dit. */
  async function online(fn, ms = wait) {
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(trouble('offline')), ms); });
    try { return await Promise.race([F.runTransaction(db, fn), late]); } catch (e) { throw e.why ? e : trouble(reason(e), e); } finally { clearTimeout(timer); }
  }
  async function read(ref) {
    try { const s = await F.getDoc(ref); return s.exists() ? s.data() : null; } catch (e) { throw trouble(reason(e), e); }
  }

  /** Les écrits de groupe sont-ils ouverts ? Tant que les règles ne sont pas posées, la base refuse de dire qu'une invitation n'existe pas. */
  async function probe() {
    try { await F.getDoc(inviteRef('ZZZZZZZZ')); return true; } catch (e) { return reason(e) === 'denied' ? false : null; }
  }

  /* ---- Créer, entrer ---- */
  /** shared : cleanShared du travail, avec les prénoms ; place : la mienne. own : ce qui, dans ce projet, n'est qu'à moi. */
  async function create(shared, place, own = {}) {
    const id = newId();
    const code = newCode();
    const s = newKey();
    const raw = { v: VERSION, k: { [place]: await markOf(s) }, code, course: '', ...shared };
    await online(async t => {
      t.set(keyRef(id), { ...own, p: place, s, c: code, at: stamp() });
      t.set(groupRef(id), raw);
      t.set(inviteRef(code), said(raw, id));
    });
    return { id, code, raw };
  }
  /** L'invitation, d'après le groupe tel qu'il sera. */
  const said = (raw, id) => inviteOf(cleanShared(raw), teamFrom(raw, id), dayKey(now()));
  /** Ce que montre un code : readInvite, ou null quand l'invitation n'existe plus. */
  const invitation = async code => readInvite(await read(inviteRef(code)));

  /** Entrer : prendre une place qui attendait (place), ou en ajouter une (name). Renvoie { id, place, already }. */
  async function join(code, { place = '', name = '' }, own = {}) {
    const inv = await invitation(code);
    if (!inv) throw trouble('closed');
    const mine = await read(keyRef(inv.id)).catch(() => null);
    if (mine && await still(inv.id)) return { id: inv.id, place: mine.p, already: true };
    // Un prénom tapé : s'il attendait dans la liste, c'est sa place ; s'il a déjà un compte, deux personnes porteraient le même
    const seat = place ? inv.people.find(p => p.id === place) : inv.people.find(p => sameName(p.name, name));
    if (seat && seat.here) throw trouble(place ? 'taken' : 'twin');
    if (inv.people.filter(p => p.here).length >= MAX_MEMBERS) throw trouble('full');
    const p = seat ? seat.id : newPlace();
    const n = (seat ? seat.name : String(name).replace(/\s+/g, ' ').trim()).slice(0, 30);
    if (!n) throw trouble('name');
    const s = newKey();
    const mark = await markOf(s);
    const { off, copy, ...notes } = mine || {};       // j'y reviens : ce que j'y avais noté pour moi    // eslint-disable-line no-unused-vars
    try {
      await online(async t => {
        t.set(keyRef(inv.id), { ...notes, ...own, p, s, c: code, at: stamp() });
        t.update(groupRef(inv.id), path(['k', p]), mark, ...(seat ? [] : [path(['m', p]), { n, at: stamp() }]));
        t.update(inviteRef(code), path(['m', p]), { n, o: seat ? seat.o : inv.people.length, here: true });
      });
    } catch (e) {
      if (e.why !== 'denied' && e.why !== 'gone') throw e;
      // Refusé : quelqu'un vient de prendre cette place, ou l'invitation vient de changer
      const next = await invitation(code).catch(() => null);
      if (!next) throw trouble('closed', e);
      if (next.people.some(x => x.id === p && x.here)) throw trouble('taken', e);
      throw trouble(next.people.filter(x => x.here).length >= MAX_MEMBERS ? 'full' : 'denied', e);
    }
    return { id: inv.id, place: p };
  }
  /** Ma clé ouvre-t-elle encore ce groupe ? */
  const still = async id => { try { return !!await read(groupRef(id)); } catch { return false; } };

  /* ---- Suivre, envoyer ---- */
  /*
   * Un envoi n'entre dans la copie de l'appareil qu'à son tour, un instant après. Ce que la base annonce entre-temps date d'avant ce geste,
   * que l'écran montre déjà : il reviendrait en arrière, et croirait que quelqu'un l'a défait. Ces annonces attendent donc que l'envoi soit
   * pris (lire la copie de l'appareil passe juste après lui) ; seule la dernière compte.
   */
  let leaving = 0;
  const held = new Map();
  const tell = (key, fn) => { if (leaving) held.set(key, fn); else fn(); };
  function sent(ref, job) {
    leaving++;
    const taken = () => { if (--leaving) return; const list = [...held.values()]; held.clear(); for (const fn of list) fn(); };
    Promise.race([F.getDocFromCache(ref).catch(() => {}), new Promise(ok => setTimeout(ok, 2000))]).then(() => setTimeout(taken, 0));
    return job;
  }
  /** Mes groupes : [{ id, own }], au fil de l'eau. own : le document privé, sans la clé. off : ma place a été libérée ; mes notes m'y attendent, si j'y reviens. */
  function watchMine(data, error) {
    const stop = F.onSnapshot(F.collection(db, 'users', me(), 'groups'), { includeMetadataChanges: true }, snap => tell('', () => {
      const list = [];
      snap.forEach(d => { const { s, ...own } = d.data({ serverTimestamps: 'estimate' }); if (own.p && !own.off) list.push({ id: d.id, own }); });
      data(list, { cache: snap.metadata.fromCache });
    }), e => { held.delete(''); if (error) error(reason(e)); });
    return () => { held.delete(''); stop(); };
  }
  /** Ce qui n'est qu'à moi dans un projet de groupe. Les champs donnés sont remplacés en entier. */
  const keepOwn = (id, own) => sent(keyRef(id), F.setDoc(keyRef(id), own, { mergeFields: Object.keys(own) }));
  /** Le même, champ par champ (changes, dans groupes.js) : mes deux appareils n'écrasent pas leurs journées. */
  const sendOwn = (id, ops) => sent(keyRef(id), F.updateDoc(keyRef(id), ...args(ops))).catch(e => { throw trouble(reason(e), e); });

  /**
   * Le groupe, au fil de l'eau : data(raw, { cache, wait }), cache : la copie de l'appareil, et non la réponse de la base ; wait : un envoi d'ici
   * attend sa réponse. lost('gone' | 'removed' | 'denied' | 'offline') quand on ne le lit plus. La base prévient aussi quand rien n'a changé
   * (includeMetadataChanges) : c'est ainsi que l'on sait qu'elle a répondu.
   */
  function watch(id, place, { data, lost }) {
    let off = false;
    const stop = F.onSnapshot(groupRef(id), { includeMetadataChanges: true }, snap => tell(id, () => {
      if (snap.exists()) data(snap.data(), { cache: snap.metadata.fromCache, wait: snap.metadata.hasPendingWrites });
      else if (!snap.metadata.fromCache) lost('gone');
    }), async e => {
      held.delete(id);
      let why = reason(e);
      if (why === 'denied' && await read(F.doc(db, 'groups', id, 'out', place)).catch(() => null)) why = 'removed';
      if (!off) lost(why);
    });
    return () => { off = true; held.delete(id); stop(); };
  }
  /** Le groupe, une fois. null s'il n'existe plus. */
  const once = id => read(groupRef(id));
  /** Le même, tel que le serveur l'a en ce moment : { raw, wait } (wait : un envoi d'ici attend sa réponse), ou null ; une erreur 'offline' s'il ne répond pas à temps. */
  async function sure(id, ms = 5000) {
    let timer;
    const late = new Promise((_, no) => { timer = setTimeout(() => no(trouble('offline')), ms); });
    try {
      const s = await Promise.race([(F.getDocFromServer || F.getDoc)(groupRef(id)), late]);
      return s.exists() ? { raw: s.data(), wait: s.metadata.hasPendingWrites } : null;
    } catch (e) { throw e.why ? e : trouble(reason(e), e); } finally { clearTimeout(timer); }
  }

  /* ---- Écrire à plusieurs (stylo.js) ---- */
  /** Ce qu'il faut à createPens pour les textes d'un groupe. me : ma place ; dev : cet appareil. Prendre et rendre ne se font que tout de suite. */
  function writers(id, me, dev) {
    const pen = ch => F.doc(db, 'groups', id, 'pens', ch);
    const text = ch => F.doc(db, 'groups', id, 'texts', ch);
    const said = async (t, ch) => { const s = await t.get(pen(ch)); return s.exists() ? s.data() : null; };
    return {
      watch: (data, error) => F.onSnapshot(F.collection(db, 'groups', id, 'pens'), snap => data(snap.docs.map(d => ({ ch: d.id, ...d.data() }))), e => error(reason(e))),
      /** Rend la ligne telle qu'elle est ensuite : à moi, ou à qui écrit déjà là. */
      take: (ch, held) => online(async t => {
        const p = await said(t, ch);
        if (p && p.by && p.by !== me && held(p)) return p;
        const next = { ...p, by: me, dev, at: Date.now() };
        t.set(pen(ch), next);
        return next;
      }, 6000),
      drop: (ch, more) => online(async t => {
        const p = await said(t, ch);
        if (p && p.by === me && p.dev === dev) t.set(pen(ch), { ...p, ...more, by: '', at: Date.now(), last: me });
      }, 6000),
      forget: ch => F.deleteDoc(pen(ch)),
      /**
       * Envoyer un texte. make(celui du groupe, ou null) rend le document à écrire (avec son numéro, rev), la seule liste des versions, null s'il
       * n'y a rien à faire, ou un mot qui dit pourquoi non. sure : la place est à moi, inutile de relire sa ligne ; row : cette ligne ;
       * sign : c'est le moment de redire que je suis là. Rend ce qui a été écrit, le mot, ou 'held' : quelqu'un d'autre écrit là.
       */
      send: (ch, { sure, row, sign, held }, make) => online(async t => {
        const [there, p] = await Promise.all([t.get(text(ch)), sure ? row : said(t, ch)]);
        const out = make(there.exists() ? there.data() : null);
        if (!out || typeof out === 'string') return out;
        if (out.rev === undefined) { t.update(text(ch), out); return out; }
        if (!sure && p && held(p)) return 'held';
        t.set(text(ch), out);
        if (!sure || sign) t.set(pen(ch), { ...p, by: sure ? me : (p && p.by) || '', dev, at: Date.now(), rev: out.rev, w: out.w, last: me });
        return out;
      }),
    };
  }

  /** Envoie des changements (changes, dans groupes.js). Hors connexion, ils partent au retour du réseau. */
  async function send(id, ops) {
    const jobs = [];
    for (let i = 0; i < ops.length; i += CHUNK) jobs.push(sent(groupRef(id), F.updateDoc(groupRef(id), ...args(ops.slice(i, i + CHUNK)))));
    try { await Promise.all(jobs); } catch (e) { throw trouble(reason(e), e); }
  }

  /** Le premier plan d'un groupe : il n'entre que si personne n'en a posé un entre-temps. Vrai s'il est entré. */
  const pose = (id, ops) => online(async t => {
    const snap = await t.get(groupRef(id));
    if (!snap.exists()) throw trouble('gone');
    if (hasPlan(snap.data())) return false;
    t.update(groupRef(id), ...args(ops));
    return true;
  });
  /**
   * Compter une relecture du document commun, une seule fois. was : ce que le groupe savait de ce document quand la lecture a commencé.
   * Si quelqu'un d'autre l'a relu entre-temps, rien n'est écrit : 'other'. first : c'est elle qui donne son plan au groupe ; il en a déjà un : 'plan'.
   */
  async function count(id, key, was, ops, first = false) {
    return online(async t => {
      const snap = await t.get(groupRef(id));
      if (!snap.exists()) throw trouble('gone');
      const files = snap.data().docFiles || {};
      if (!same(files[key] || null, was || null)) return 'other';
      if (first && hasPlan(snap.data())) return 'plan';
      t.update(groupRef(id), ...args(ops));
      return 'ok';
    });
  }

  /** L'invitation tenue à jour (le titre, les prénoms, le plan). Refusée quand le code vient de changer : sans importance. */
  const keepInvite = (code, inv) => F.setDoc(inviteRef(code), inv).catch(() => {});

  /* ---- Partir, libérer une place, changer de lien ---- */
  /**
   * Partir : mon prénom s'efface du groupe et de l'invitation, d'un même envoi. Avec le dernier compte, le groupe s'efface.
   * keep : je m'étais trompé·e de prénom ; il reste, avec ses parties, et attend la bonne personne.
   * Rend 'left', 'erased', 'gone' (il n'existait plus) ou 'out' (ma place était déjà libérée).
   */
  async function leave(id, place, keep = false) {
    for (let i = 0; ; i++) {
      try {
        const res = await online(async t => {
          const snap = await t.get(groupRef(id));
          if (!snap.exists()) { t.delete(keyRef(id)); return 'gone'; }
          const raw = snap.data();
          if (Object.keys(raw.k || {}).length <= 1) { if (keep) throw trouble('alone'); return 'last'; }
          const out = raw.code ? await t.get(inviteRef(raw.code)) : null;
          const ops = freeing(raw, place, { keep });
          t.update(groupRef(id), ...args(ops));
          if (out && out.exists()) t.set(inviteRef(raw.code), said(applied(raw, ops), id));
          t.delete(keyRef(id));
          return 'left';
        });
        if (res !== 'last') return res;
        await erase(id);
        return 'erased';
      } catch (e) {
        // Refusé ne veut pas dire que ma place est déjà libérée : deux personnes sont peut-être en train de partir. On relit.
        if (e.why !== 'denied' || i >= 4) throw e;
        if (await still(id)) continue;
        await F.deleteDoc(keyRef(id));
        return 'out';
      }
    }
  }
  async function erase(id) {
    const raw = await once(id);
    if (raw) {
      for (const sub of SUBS) {
        const list = [];
        // Les images s'effacent d'après leur relevé, sans les recevoir ; ensuite, il n'en reste d'ordinaire plus
        if (sub === 'images') for (const x of Object.keys(((await read(F.doc(db, 'groups', id, sub, '_index'))) || {}).s || {})) await F.deleteDoc(F.doc(db, 'groups', id, sub, x));
        for (const d of (await F.getDocs(F.collection(db, 'groups', id, sub))).docs) {
          if (sub === 'texts') for (const v of (await F.getDocs(F.collection(db, 'groups', id, sub, d.id, 'v'))).docs) list.push(v.ref);
          list.push(d.ref);
        }
        for (let i = 0; i < list.length; i += CHUNK) { const b = F.writeBatch(db); list.slice(i, i + CHUNK).forEach(r => b.delete(r)); await b.commit(); }
      }
      if (raw.course) await F.deleteDoc(cardRef(raw.course, id)).catch(() => {});
      if (raw.course) await F.deleteDoc(replyRef(raw.course, id)).catch(() => {});
    }
    // L'invitation part avec le groupe : jamais l'une sans l'autre
    await online(async t => { if (raw) { t.delete(groupRef(id)); if (raw.code) t.delete(inviteRef(raw.code)); } t.delete(keyRef(id)); });
  }

  /** Tout ce qui est à moi, avant d'effacer mon compte : je quitte chacun de mes groupes, et mes cours s'effacent. S'arrête à la première erreur. */
  async function wipe() {
    for (const d of (await F.getDocs(F.collection(db, 'users', me(), 'groups'))).docs) {
      const { p, off } = d.data();
      if (p && !off) await leave(d.id, p);
      await F.deleteDoc(d.ref);
    }
    for (const c of await courses()) await dropCourse(c.code);
  }

  /** Change ce qui touche aux places, et l'invitation avec : more(raw) rend les changements du groupe ; code : le nouveau, '' pour fermer, undefined pour garder. */
  async function reshape(id, place, more, code) {
    return online(async t => {
      const snap = await t.get(groupRef(id));
      if (!snap.exists()) throw trouble('gone');
      const raw = snap.data();
      const old = code !== undefined && raw.code ? await t.get(inviteRef(raw.code)) : null;
      const ops = [...more(raw, t), ...(code === undefined ? [] : [{ path: ['code'], op: 'set', v: code }])];
      const next = applied(raw, ops);
      if (ops.length) t.update(groupRef(id), ...args(ops));
      if (old && next.code !== raw.code && !(old.exists() && old.data().shut)) t.delete(inviteRef(raw.code));
      if (next.code) t.set(inviteRef(next.code), said(next, id));
      return next.code;
    });
  }
  /**
   * Un autre code : l'ancien lien ne marche plus. on = false : plus personne n'entre. L'ancien code reste pris, vide (shut) : libre, quelqu'un
   * qui n'est plus du groupe pourrait l'ouvrir pour un autre, et le lien déjà envoyé mènerait là. Il se vide avant : après, la base le refuserait.
   */
  async function renew(id, place, on = true) {
    await online(async t => { const { code } = (await t.get(groupRef(id))).data() || {}; if (code) t.set(inviteRef(code), { g: id, n: '', t: '', shut: true }); });
    return reshape(id, place, () => [], on ? newCode() : '');
  }
  /**
   * Libérer la place de quelqu'un. keep : son prénom et ses parties l'attendent, il y revient par le même lien ; sinon, son prénom
   * s'efface et ses parties redeviennent à prendre. Le lien déjà envoyé reste bon.
   */
  const free = (id, place, who, { keep = false } = {}) => reshape(id, place, (raw, t) => {
    if (raw.k && raw.k[who]) t.set(F.doc(db, 'groups', id, 'out', who), { at: stamp(), ...(keep ? { keep: true } : {}) });
    return freeing(raw, who, { keep });
  });

  /* ---- Un cours ---- */
  const course = async code => { const c = await read(courseRef(code)); if (!c) return null; const { k, ...x } = c; return x; };
  async function createCourse(data) {
    const code = newCode();
    const s = newKey();
    const k = await markOf(s);
    await online(async t => { t.set(F.doc(db, 'users', me(), 'courses', code), { s, t: data.t || '', d: data.d || '', at: stamp() }); t.set(courseRef(code), { ...data, k, at: stamp() }); });
    return code;
  }
  const editCourse = (code, data) => online(async t => { t.update(courseRef(code), data); t.update(F.doc(db, 'users', me(), 'courses', code), Object.fromEntries(['t', 'd'].filter(x => x in data).map(x => [x, data[x]]))); });
  /** Mes cours : [{ code, t, d }]. */
  async function courses() {
    const out = [];
    (await F.getDocs(F.collection(db, 'users', me(), 'courses'))).forEach(x => { const { s, ...c } = x.data(); out.push({ code: x.id, ...c }); });
    return out.sort((a, b) => (a.at < b.at ? 1 : -1));
  }
  /** Les groupes d'un cours : [{ id, card, reply }]. */
  async function groupsOf(code) {
    const [cards, replies] = await Promise.all(['g', 't'].map(x => F.getDocs(F.query(F.collection(db, 'courses', code, x), F.limit(200)))));
    const said = Object.fromEntries(replies.docs.map(d => [d.id, d.data()]));
    return cards.docs.map(d => ({ id: d.id, card: readCard(d.data()), reply: said[d.id] || null }));
  }
  const reply = (code, id, data) => F.setDoc(replyRef(code, id), { v: VERSION, at: stamp(), ...data });
  async function dropCourse(code) {
    for (const x of ['t', 'g']) for (const d of (await F.getDocs(F.query(F.collection(db, 'courses', code, x), F.limit(200)))).docs) await F.deleteDoc(d.ref);
    await online(async t => { t.delete(courseRef(code)); t.delete(F.doc(db, 'users', me(), 'courses', code)); });
  }
  /** Rattacher le groupe à un cours, ou l'en détacher (code vide). card : cardOf. */
  async function attach(id, code, card) {
    await online(async t => {
      const snap = await t.get(groupRef(id));
      if (!snap.exists()) throw trouble('gone');
      const was = snap.data().course;
      t.update(groupRef(id), 'course', code || '');
      if (was && was !== code) t.delete(cardRef(was, id));
      if (code) t.set(cardRef(code, id), { v: VERSION, at: stamp(), s: card });
    });
  }
  const keepCard = (id, code, card) => F.setDoc(cardRef(code, id), { v: VERSION, at: stamp(), s: card }).catch(() => {});
  const replyTo = (code, id) => read(replyRef(code, id));

  return { probe, create, invitation, join, watchMine, keepOwn, sendOwn, watch, once, sure, writers, send, pose, count, keepInvite, leave, wipe, renew, free, course, createCourse, editCourse, courses, groupsOf, reply, dropCourse, attach, keepCard, replyTo };
}
