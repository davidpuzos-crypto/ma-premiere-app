/* ============================================================
   VISAGES — se voir travailler : l'image passe en direct d'un appareil à l'autre (WebRTC), sans serveur à nous
   Ni page, ni base : le moteur reçoit une « boîte aux lettres » pour que les appareils se trouvent (celle de Firestore,
   dans social.js ; une boîte locale dans tests/visages.test.cjs). Rien n'est enregistré, le micro n'est jamais demandé.

   Se trouver. Qui allume sa caméra pose une carte dans le salon : qui, depuis quand, et un numéro de séance (une caméra
   rallumée n'est pas la même). La dernière arrivée appelle les présentes ; à égalité, l'ordre des identifiants. Un appel
   tient en deux messages, l'offre (« o ») et la réponse (« a »). Chacun porte tout ce qu'il faut pour se joindre : on
   attend la fin de la collecte des adresses, deux secondes au plus. Un message ne vaut que pour les deux séances qu'il
   nomme et pour l'appel dont il porte le numéro ; il est effacé dès qu'il est lu.

   Quand cela ne va pas :
     · la liaison n'aboutit pas : on essaie une seconde fois, puis on le dit (sans relais, c'est normal une fois sur dix)
     · elle casse (changement de réseau) : l'appelante rappelle. Au plus cinq reprises en deux minutes, ensuite un bouton
     · personne ne répond : la page s'est fermée d'un coup. On retire sa carte (les règles l'acceptent quand un appel y attend depuis 10 s)
     · on se relie, mais aucune image n'est envoyée : on ne regarde pas sans se montrer, la liaison s'arrête là
     · ma carte a disparu : la modération l'a retirée, ou l'on ne me joint plus. Tout s'arrête, et rien ne se rallume seul
     · une personne masquée n'est jamais appelée, et son appel reçoit une réponse vide : pour elle, les deux réseaux ne
       se laissent pas relier. Sans réponse du tout, elle me croirait partie et retirerait ma carte
============================================================ */

export const PLACES = 6;                  // les images d'un salon, la mienne comprise
/** Pour se trouver à travers les box et les réseaux mobiles. Un relais (« turn: ») pourra s'ajouter ici. */
export const ICE = [{ urls: 'stun:stun.cloudflare.com:3478' }, { urls: 'stun:stun.l.google.com:19302' }];
const IMAGE = { width: { ideal: 320 }, height: { ideal: 240 }, frameRate: { ideal: 10 }, facingMode: { ideal: 'user' } };
const LINK_KBPS = 80, ALL_KBPS = 320;     // ce que j'envoie : par personne, et en tout
const GATHER = 2000;                      // la collecte des adresses
const CONNECT = 10000;                    // une liaison qui n'aboutit pas
const ANSWER = 12000;                     // une offre qui reste sans réponse
const PATIENCE = 8000;                    // c'est à l'autre d'appeler : au-delà, j'appelle
const BREATH = 5000;                      // une coupure passagère, une caméra qui se tait un instant
const TRIES = 5, WITHIN = 2 * 60000;      // les reprises d'une liaison
const GHOST = 20000;                      // on ne retire pas la carte de quelqu'un qui vient d'arriver

/** Cet appareil sait-il le faire ? */
export const canSee = () => typeof RTCPeerConnection === 'function' && !!globalThis.navigator && !!navigator.mediaDevices && !!navigator.mediaDevices.getUserMedia;

/** La caméra seule, en petite image. En cas d'échec, « why » dit pourquoi : denied (refusée), none (pas de caméra), busy (déjà prise). */
export async function openCamera(media = navigator.mediaDevices) {
  try { return await media.getUserMedia({ audio: false, video: IMAGE }); }
  catch (e) {
    const n = (e && e.name) || '';
    throw Object.assign(new Error('caméra : ' + n), { why: n === 'NotAllowedError' || n === 'SecurityError' ? 'denied' : n === 'NotFoundError' || n === 'OverconstrainedError' ? 'none' : 'busy' });
  }
}
/** Éteint une caméra pour de bon : le voyant de l'appareil s'éteint aussi. */
export const closeCamera = stream => { if (stream) stream.getTracks().forEach(t => { t.onended = t.onmute = t.onunmute = null; t.stop(); }); };

/** Une description qui annonce une image envoyée : on ne regarde pas sans se montrer. */
const SHOWS = /^a=(sendrecv|sendonly)\r?$/m;
const newSession = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), x => 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36]).join('');
/** L'ordre d'arrivée : la date que la base a posée sur la carte ; à égalité, l'identifiant. */
const before = (a, b) => a.at - b.at || (a.uid < b.uid ? -1 : 1);

/**
 * me : mon identifiant. ice : voir ICE. RTC : la classe des liaisons (remplacée dans les essais).
 * box : { enter(n) pose ma carte, leave() la retire avec mon courrier, unsend(uid) reprend ce que je lui ai laissé,
 *         send(uid, 'o' | 'a', { s, n, m, k }), read(fn) écoute mon courrier et rend de quoi arrêter, take(uid, 'o' | 'a') l'efface,
 *         drop(uid, n) retire la carte de quelqu'un qui n'est plus là }. enter et drop échouent sans réseau : ils n'attendent pas son retour.
 *   Un message lu : { from, kind, s, n, m, k } : la description, la séance de qui écrit, celle de qui lit, le numéro de l'appel.
 * allowed(uid) : est-ce que je veux bien voir cette personne, et qu'elle me voie ?
 * changed() : les images ont bougé (voir faces). cut(raison) : ma caméra s'est coupée sans moi : 'camera' (l'appareil l'a
 *   prise ou arrêtée), 'gone' (ma carte n'est plus là), 'full' (les six places sont prises).
 */
export function createVisages({ me, box, ice = ICE, RTC = globalThis.RTCPeerConnection, allowed = () => true, now = Date.now, changed = () => {}, cut = () => {} }) {
  let stream = null;             // mon image ; null : éteinte
  let n = '';                    // le numéro de ma séance
  let mine = null;               // ma carte, une fois datée par la base
  let stopMail = () => {};
  let turn = Promise.resolve();  // ma carte se pose et se retire dans l'ordre, même si l'on éteint et rallume aussitôt
  const links = new Map();       // identifiant → sa liaison
  const early = new Map();       // du courrier arrivé avant la carte de qui l'envoie
  const read = new Set();        // les messages déjà lus : la base peut les montrer deux fois

  /* ---------- Une liaison ---------- */

  /** Un seul minuteur par liaison : chaque étape remplace l'attente de la précédente. */
  function later(l, ms, fn) { clearTimeout(l.t); l.t = setTimeout(() => { if (links.get(l.uid) === l) fn(); }, ms); }
  function hang(l) {
    clearTimeout(l.t);
    const pc = l.pc;
    l.pc = null; l.out = false; l.stream = null;
    if (pc) { pc.ontrack = pc.onconnectionstatechange = pc.oniceconnectionstatechange = null; pc.close(); }
  }
  function close(l) {
    hang(l);
    links.delete(l.uid);
    if (l.sent) box.unsend(l.uid).catch(() => {});       // ce que j'ai laissé dans sa boîte et qu'elle n'a pas lu
  }
  /** Une ligne neuve : la mienne, avec mon image. */
  function open(l) {
    hang(l);
    const pc = new RTC({ iceServers: ice });
    l.pc = pc; l.go++; l.state = 'wait';
    for (const t of stream.getVideoTracks()) pc.addTrack(t, stream);
    // Son image, et rien d'autre : un son qu'un autre site glisserait dans l'appel n'est pas pris
    pc.ontrack = e => { if (l.pc === pc && e.track.kind === 'video') l.stream = new MediaStream([e.track]); };
    pc.onconnectionstatechange = pc.oniceconnectionstatechange = () => { if (l.pc === pc) moved(l, pc.connectionState || pc.iceConnectionState); };
    return pc;
  }
  function moved(l, state) {
    if (state === 'connected' || state === 'completed') {
      if (!l.stream) { lost(l); return; }
      clearTimeout(l.t);
      l.was = true; l.deaf = 0; l.sent = false; l.state = 'live';
      share(); changed();
    } else if (state === 'disconnected') later(l, BREATH, () => again(l));
    else if (state === 'failed') again(l);
  }
  const gathered = pc => (pc.iceGatheringState === 'complete' ? Promise.resolve() : new Promise(ok => {
    const t = setTimeout(ok, GATHER);
    pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
  }));
  /** Rend vrai quand le message est dans sa boîte. Sinon, l'attente qui suit le verra. */
  function send(l, kind, s, k) { l.sent = true; return box.send(l.uid, kind, { s, n, m: l.n, k }).then(() => true, () => false); }
  /** « Je ne me relie pas » : une réponse sans rien dedans. */
  const refuse = l => send(l, 'a', '', ++l.k);

  async function call(l) {
    const pc = open(l);
    const k = ++l.k;
    changed();
    try {
      await pc.setLocalDescription(await pc.createOffer());
      await gathered(pc);
      if (l.pc !== pc) return;
      l.out = true;
      later(l, ANSWER, () => again(l));                  // mon réseau à moi est peut-être coupé : ce silence ne dit rien d'elle
      const there = await send(l, 'o', pc.localDescription.sdp, k);
      if (there && l.pc === pc && l.out) later(l, ANSWER, () => silent(l));
    } catch { if (l.pc === pc) again(l); }
  }
  /** On m'appelle. Si nous avons appelé en même temps, c'est l'appel de la dernière arrivée qui compte. */
  async function offered(l, msg) {
    if (l.state === 'off') { refuse(l); return; }
    if (l.out && l.call) return;
    if (!SHOWS.test(msg.s)) { refuse(l); lost(l); return; }
    const pc = open(l);
    changed();
    try {
      await pc.setRemoteDescription({ type: 'offer', sdp: msg.s });
      await pc.setLocalDescription(await pc.createAnswer());
      await gathered(pc);
      if (l.pc !== pc) return;
      later(l, CONNECT, () => again(l));
      await send(l, 'a', pc.localDescription.sdp, msg.k);
    } catch { if (l.pc === pc) again(l); }
  }
  async function answered(l, msg) {
    if (l.state === 'off') return;
    if (!msg.s || !SHOWS.test(msg.s)) { l.sent = false; lost(l); return; }
    const pc = l.pc;
    if (!l.out || msg.k !== l.k) return;
    l.out = false; l.sent = false;
    later(l, CONNECT, () => again(l));
    try { await pc.setRemoteDescription({ type: 'answer', sdp: msg.s }); }
    catch { if (l.pc === pc) again(l); }
  }
  /** Mon offre est restée sans réponse : une page ouverte répond toujours. Deux fois, ou après s'être vus : elle n'est plus là. */
  function silent(l) {
    l.deaf++;
    if ((!l.was && l.deaf < 2) || now() - l.since < GHOST) { again(l); return; }
    hang(l); l.state = 'wait'; changed();
    box.drop(l.uid, l.n).catch(() => { if (links.get(l.uid) === l && !l.pc) lost(l); });
  }
  function again(l) {
    hang(l);
    const t = now();
    l.tries = l.tries.filter(x => t - x < WITHIN);
    if (l.tries.length >= TRIES || (!l.was && l.go > 1)) { lost(l); return; }
    l.tries.push(t);
    l.state = 'wait';
    share(); changed();
    if (l.call) call(l); else later(l, PATIENCE, () => call(l));
  }
  function lost(l) { hang(l); l.state = 'fail'; share(); changed(); }

  /** Ce que j'envoie se partage entre les personnes qui me voient. La taille de l'image reste, sa finesse s'adapte. */
  function share() {
    const live = [...links.values()].filter(l => l.pc && l.state === 'live');
    const max = Math.round(Math.min(LINK_KBPS, ALL_KBPS / (live.length || 1)) * 1000);
    for (const l of live) for (const s of l.pc.getSenders()) if (s.track) limit(s, max);
  }
  /** Un réglage après l'autre : pendant qu'il s'en pose un, le navigateur refuse le suivant, et l'ancien débit resterait. */
  const limits = new WeakMap();
  function limit(s, max) {
    const set = () => {
      const p = s.getParameters();
      if (!p.encodings || !p.encodings.length) p.encodings = [{}];
      if (p.encodings[0].maxBitrate === max) return null;
      p.encodings[0].maxBitrate = max;
      p.encodings[0].maxFramerate = 10;
      p.degradationPreference = 'maintain-resolution';
      return s.setParameters(p);
    };
    limits.set(s, (limits.get(s) || Promise.resolve()).then(set).catch(() => {}));      // un navigateur qui ne sait pas règle lui-même
  }

  /* ---------- Le salon ---------- */

  /** Les cartes du salon, telles que la base les tient : [{ uid, at, n }]. À chaque changement. */
  function cards(list) {
    if (!stream) return;
    const all = list.filter(c => c.at > 0).sort(before);
    const own = all.find(c => c.uid === me && c.n === n);
    if (!own) { if (mine) over('gone'); return; }
    mine = own;
    if (all.indexOf(own) >= PLACES) { over('full'); return; }
    const here = all.slice(0, PLACES).filter(c => c.uid !== me);
    for (const l of [...links.values()]) if (!here.some(c => c.uid === l.uid && c.n === l.n)) close(l);
    for (const c of here) {
      if (links.has(c.uid)) continue;
      // call : c'est à moi d'appeler. go, k : les lignes ouvertes, les offres envoyées. deaf : celles restées sans réponse
      const l = { uid: c.uid, n: c.n, at: c.at, call: before(c, mine) < 0, state: 'wait', pc: null, stream: null, go: 0, k: 0, deaf: 0, out: false, sent: false, was: false, tries: [], since: now(), t: 0 };
      links.set(c.uid, l);
      if (!allowed(c.uid)) l.state = 'off';
      else if (l.call) call(l);
      else later(l, PATIENCE, () => call(l));
      for (const kind of ['o', 'a']) { const m = early.get(c.uid + kind); if (m) { early.delete(c.uid + kind); deliver(m); } }
    }
    share(); changed();
  }
  function got(msg) {
    const id = [msg.from, msg.kind, msg.n, msg.m, msg.k, msg.s ? 1 : 0].join(' ');
    box.take(msg.from, msg.kind).catch(() => {});       // même déjà lu : un message qui attend dans ma boîte me ferait passer pour absent·e
    if (read.has(id)) return;
    read.add(id);
    if (stream && msg.m === n) deliver(msg);             // sinon, il était pour une séance d'avant
  }
  function deliver(msg) {
    const l = links.get(msg.from);
    if (!l || l.n !== msg.n) { early.set(msg.from + msg.kind, msg); return; }
    if (msg.kind === 'a') answered(l, msg); else offered(l, msg);
  }

  /** Ma caméra s'arrête, ou se tait plus d'un instant (l'appareil verrouillé, une autre application) : c'est fini, même si elle revient. */
  function tend(track) {
    let since = 0, t = 0;
    const end = () => { clearTimeout(t); if (stream && stream.getTracks().includes(track)) over('camera'); };
    track.onended = end;
    track.onmute = () => { since = now(); clearTimeout(t); t = setTimeout(end, BREATH); };
    track.onunmute = () => { clearTimeout(t); if (since && now() - since > BREATH) end(); since = 0; };
    if (track.readyState === 'ended') end(); else if (track.muted) track.onmute();
  }

  const inTurn = fn => { const p = turn.then(fn); turn = p.catch(() => {}); return p; };
  /** Apparaître dans le salon, avec l'image déjà ouverte par openCamera. Refusé par la base : la caméra s'éteint, et l'erreur est rendue. */
  async function start(s) {
    if (stream) return;
    stream = s; n = newSession(); mine = null;
    const session = n;
    stopMail = box.read(got);
    s.getVideoTracks().forEach(tend);
    try { await inTurn(() => (n === session ? box.enter(session) : null)); }
    catch (e) { if (n === session) stop(true); throw e; }
  }
  /** Tout s'arrête : la caméra, les liaisons, et ce qui en reste dans le salon (gone : ma carte n'y est plus). Rend la promesse du rangement. */
  function stop(gone = false) {
    if (!stream) return turn;
    closeCamera(stream);
    stream = null; n = ''; mine = null;
    stopMail(); stopMail = () => {};
    [...links.values()].forEach(close);
    early.clear(); read.clear();
    if (!gone) inTurn(() => box.leave()).catch(() => {});
    changed();
    return turn;
  }
  /** Une carte à moi d'une autre séance, c'est mon autre appareil : je ne retire pas la sienne. */
  function over(why) { stop(why === 'gone'); cut(why); }

  return {
    start, cards,
    stop: () => stop(),
    on: () => !!stream,
    /** Mon image. */
    own: () => stream,
    /** Les autres, dans l'ordre d'arrivée : state 'wait' (on se relie), 'live' (stream : son image), 'fail' (cela n'aboutit pas). */
    faces: () => [...links.values()].filter(l => l.state !== 'off').sort(before).map(l => ({ uid: l.uid, state: l.state, stream: l.state === 'live' ? l.stream : null })),
    /** « Réessayer » : les liaisons qui n'ont pas abouti repartent de zéro. */
    retry() { for (const l of links.values()) if (l.state === 'fail') { l.tries = []; l.go = 0; l.deaf = 0; call(l); } },
    /** On vient de masquer quelqu'un, ou de cesser de le faire : cela vaut tout de suite, dans les deux sens. */
    refresh() {
      if (!stream) return;
      for (const l of links.values()) {
        const ok = allowed(l.uid);
        if (!ok && l.state !== 'off') { hang(l); l.state = 'off'; refuse(l); }
        else if (ok && l.state === 'off') { l.tries = []; l.go = 0; l.deaf = 0; call(l); }
      }
      share(); changed();
    },
  };
}
