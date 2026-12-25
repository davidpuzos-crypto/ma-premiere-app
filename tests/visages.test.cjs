// Le moteur des caméras (visages.js) dans un vrai navigateur : de vraies liaisons WebRTC, une caméra factice, et une base
// tenue par ce script (les cartes et le courrier d'un salon). Aucun réseau extérieur : les appareils se trouvent sur la machine.
//
//   node tests/visages.test.cjs                 tout (trois minutes : une page fermée d'un coup met du temps à se remarquer)
//   ONLY="six" node tests/visages.test.cjs      un seul essai (extrait du titre)
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert/strict');

/** Playwright installé dans le projet, ou à défaut celui de la machine (npm root -g). */
function loadPlaywright() {
  try { return require('playwright'); } catch { /* pas installé ici */ }
  const root = require('child_process').execSync('npm root -g').toString().trim();
  return require(path.join(root, 'playwright'));
}
const { chromium } = loadPlaywright();
const ROOT = path.join(__dirname, '..');

/** La page d'une personne : le moteur, sa caméra, et une boîte aux lettres qui passe par ce script. */
const PAGE = `<!doctype html><meta charset="utf-8"><title>Essai</title><script type="module">
import { createVisages, openCamera } from '/visages.js';
const me = new URLSearchParams(location.search).get('me');
const T = window.T = { pcs: [], cuts: [], asked: [], masked: new Set(), mail: null };
// T.blind : cette personne a modifié son navigateur, elle regarde sans envoyer son image
class RTC extends RTCPeerConnection {
  constructor(c) { super(c); T.pcs.push(this); }
  addTrack(t, s) { return T.blind ? this.addTransceiver('video', { direction: 'recvonly' }).sender : super.addTrack(t, s); }
}
// Pendant qu'un réglage du débit se pose, le navigateur refuse le suivant. Cet instant est bref : ici, il dure, et ne se rate plus
const setP = RTCRtpSender.prototype.setParameters, busy = new WeakSet();
RTCRtpSender.prototype.setParameters = async function (p) {
  if (busy.has(this)) throw new DOMException('un réglage est en cours', 'InvalidStateError');
  busy.add(this);
  try { await setP.call(this, p); await new Promise(r => setTimeout(r, 150)); } finally { busy.delete(this); }
};
const gum = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
navigator.mediaDevices.getUserMedia = c => { T.asked.push(c); return gum(c); };
const base = (op, a = {}) => window.base(op, { me, ...a });
const box = {
  enter: n => base('enter', { n }), leave: () => base('leave'), unsend: uid => base('unsend', { uid }), drop: (uid, n) => base('drop', { uid, n }),
  send: (uid, kind, m) => base('send', { uid, kind, ...m }), take: (from, kind) => base('take', { from, kind }),
  read(fn) { T.mail = fn; return () => { T.mail = null; }; },
};
const v = T.v = createVisages({ me, box, ice: [], RTC, allowed: uid => !T.masked.has(uid), cut: why => T.cuts.push(why) });
T.start = async () => v.start(T.cam = await openCamera());
/** Ce que l'on voit : « lea live 320x240 », et si l'image bouge vraiment. */
T.see = () => v.faces().map(f => f.uid + ' ' + f.state).join(', ');
T.moving = async uid => {
  const f = v.faces().find(x => x.uid === uid); if (!f || !f.stream) return null;
  const el = document.createElement('video'); el.muted = true; el.srcObject = f.stream; await el.play();
  const at = () => (el.getVideoPlaybackQuality ? el.getVideoPlaybackQuality().totalVideoFrames : 0);
  const a = at(); for (let i = 0; i < 60 && at() < a + 3; i++) await new Promise(r => setTimeout(r, 100));
  return { size: el.videoWidth + 'x' + el.videoHeight, moves: at() >= a + 3, sound: f.stream.getAudioTracks().length };
};
T.rates = () => T.pcs.filter(p => p.connectionState === 'connected').flatMap(p => p.getSenders().map(s => s.getParameters().encodings[0].maxBitrate));
window.ready = true;
</script>`;

let browser, url;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/**
 * Un salon : ses cartes, son courrier, et ce que tout cela aurait coûté. broken(a, b) : ces deux réseaux ne se laissent
 * pas relier. away(nom, true) : cette personne n'a plus de réseau ; ce qu'elle envoie attend son retour, sauf une carte.
 */
async function room({ broken = () => false } = {}) {
  const ctx = await browser.newContext({ permissions: ['camera'] });
  const pages = new Map();
  const cards = {}, mail = {}, log = [];
  const cost = { sets: 0, dels: 0 };
  let clock = Date.now();
  const R = { ctx, pages, cards, mail, log, cost, at: null, broken };
  const gone = new Map();
  const tell = () => { const list = Object.values(cards); for (const [me, p] of pages) if (!gone.has(me)) p.evaluate(l => window.T.v.cards(l), list).catch(() => {}); };
  const post = (to, m) => { const p = pages.get(to); if (p && !gone.has(to)) p.evaluate(x => window.T.mail && window.T.mail(x), m).catch(() => {}); };
  R.remove = uid => { delete cards[uid]; tell(); };
  R.away = (me, yes) => {
    if (yes) { let back; const wait = new Promise(ok => { back = ok; }); gone.set(me, { wait, back }); return; }
    const g = gone.get(me); gone.delete(me); g.back(); tell();
    for (const m of Object.values(mail[me] || {})) post(me, m);
  };
  await ctx.exposeBinding('base', async (_, op, a) => {
    await sleep(15);                                    // le temps d'un aller-retour
    const refuse = why => { throw new Error('refusé : ' + why); };
    if (gone.has(a.me)) { if (op === 'enter' || op === 'drop') refuse('pas de réseau'); await gone.get(a.me).wait; }
    if (op === 'enter') { cost.sets++; cards[a.me] = { uid: a.me, at: R.at || (clock += 7), n: a.n }; tell(); }
    else if (op === 'leave') { cost.dels++; delete cards[a.me]; delete mail[a.me]; tell(); }
    else if (op === 'drop') { if (!cards[a.me] || !cards[a.uid] || cards[a.uid].n !== a.n) refuse('sans carte'); cost.dels++; log.push(`${a.me} retire ${a.uid}`); delete cards[a.uid]; tell(); }
    else if (op === 'send') {
      if (!cards[a.uid] || !cards[a.me]) refuse('une carte manque');
      assert.ok(a.s.length < 20000, `un message de ${a.s.length} caractères`);
      assert.doesNotMatch(a.s, /m=audio/, 'jamais de micro');
      cost.sets++; log.push(`${a.me} ${a.kind} ${a.uid}`);
      const s = R.broken(a.me, a.uid) ? a.s.replace(/^a=candidate.*\r\n/gm, '') : a.s;
      const m = { from: a.me, kind: a.kind, s, n: a.n, m: a.m, k: a.k };
      (mail[a.uid] = mail[a.uid] || {})[a.me + a.kind] = m;
      post(a.uid, m); post(a.uid, m);                   // la base montre souvent un message deux fois
    } else if (op === 'take') { const b = mail[a.me] || {}; if (b[a.from + a.kind]) { cost.dels++; delete b[a.from + a.kind]; } }
    else if (op === 'unsend') { const b = mail[a.uid] || {}; for (const k of ['o', 'a']) if (b[a.me + k]) { cost.dels++; delete b[a.me + k]; } }
  });
  R.join = async (...who) => {
    for (const me of who) {
      const p = await ctx.newPage();
      p.on('pageerror', e => { throw e; });
      await p.goto(`${url}essai?me=${me}`);
      await p.waitForFunction(() => window.ready);
      pages.set(me, p);
    }
  };
  R.on = (...who) => Promise.all(who.map(me => pages.get(me).evaluate(() => window.T.start())));
  R.off = me => pages.get(me).evaluate(() => window.T.v.stop());
  R.see = me => pages.get(me).evaluate(() => window.T.see());
  R.until = async (me, want, ms = 15000) => {
    const end = Date.now() + ms; let last;
    do { last = await R.see(me); if (last === want) return; await sleep(80); } while (Date.now() < end);
    assert.equal(last, want, `ce que voit ${me}`);
  };
  R.moving = (me, uid) => pages.get(me).evaluate(u => window.T.moving(u), uid);
  R.left = () => Object.keys(cards).concat(Object.entries(mail).flatMap(([to, b]) => Object.keys(b).map(k => `${to}/${k}`)));
  return R;
}
const live = (...who) => who.map(w => w + ' live').join(', ');

const tests = [];
const test = (name, fn) => tests.push([name, fn]);

test('Deux personnes : la dernière arrivée appelle, l\'image passe dans les deux sens, sans son, et rien ne reste', async () => {
  const R = await room();
  await R.join('lea', 'tom');
  await R.on('lea');
  assert.equal(await R.see('lea'), '', 'seule : aucune case vide');
  const t = Date.now();
  await R.on('tom');
  await Promise.all([R.until('lea', live('tom')), R.until('tom', live('lea'))]);
  const took = Date.now() - t;
  assert.deepEqual(await R.moving('lea', 'tom'), { size: '320x240', moves: true, sound: 0 });
  assert.deepEqual(await R.moving('tom', 'lea'), { size: '320x240', moves: true, sound: 0 });
  assert.deepEqual(R.log, ['tom o lea', 'lea a tom'], 'une offre, une réponse');
  const asked = await R.pages.get('tom').evaluate(() => window.T.asked);
  assert.equal(asked.length, 1);
  assert.equal(asked[0].audio, false, 'le micro n\'est pas demandé');
  assert.deepEqual(Object.values(asked[0].video).filter(x => !x || !('ideal' in x)), [], 'aucune contrainte ferme : un vieil appareil fait ce qu\'il peut');
  await sleep(200);
  assert.deepEqual(R.left(), ['lea', 'tom'], 'le courrier lu est effacé : l\'adresse IP ne reste pas dans la base');
  // Léa s'en va : Tom le voit aussitôt, sa caméra à lui reste
  await R.off('lea');
  await R.until('tom', '', 1500);
  assert.equal(await R.pages.get('lea').evaluate(() => window.T.cam.getTracks().every(x => x.readyState === 'ended')), true, 'le voyant s\'éteint');
  assert.equal(await R.pages.get('tom').evaluate(() => window.T.v.on()), true);
  await R.off('tom');
  await sleep(100);
  assert.deepEqual(R.left(), []);
  assert.deepEqual(R.cost, { sets: 4, dels: 4 });
  await R.ctx.close();
  return `se voir : ${took} ms`;
});

test('Six personnes d\'un coup : chacune voit les cinq autres ; la septième n\'a pas de place ; le prix est celui prévu', async () => {
  const R = await room();
  const who = ['ada', 'bea', 'cid', 'dan', 'eve', 'fay'];
  await R.join(...who, 'gus');
  R.at = 1700000000000;                                 // toutes à la même milliseconde : l'ordre des identifiants départage
  const t = Date.now();
  await R.on(...who);
  for (const me of who) await R.until(me, live(...who.filter(w => w !== me)), 25000);
  const took = Date.now() - t;
  assert.deepEqual((await Promise.all(who.map(me => R.moving(me, who.find(w => w !== me))))).filter(x => !x || !x.moves), []);
  assert.deepEqual(R.cost, { sets: 36, dels: 30 }, 'six cartes, quinze liaisons de deux messages');
  await sleep(1000);
  assert.deepEqual(await Promise.all(who.map(me => R.pages.get(me).evaluate(() => window.T.rates()))), who.map(() => Array(5).fill(64000)), '320 kb/s en tout, chez tout le monde');
  R.at = null;
  await R.on('gus');
  await R.pages.get('gus').waitForFunction(() => window.T.cuts[0] === 'full');
  await sleep(300);
  assert.equal(R.cards.gus, undefined, 'sa carte est retirée');
  assert.equal(await R.pages.get('gus').evaluate(() => window.T.v.on()), false);
  for (const me of who) assert.equal(await R.see(me), live(...who.filter(w => w !== me)), 'les autres n\'ont rien vu');
  // Deux s'en vont : la place se libère, et le débit se partage entre moins de monde
  await R.off('bea'); await R.off('cid');
  await R.until('ada', live('dan', 'eve', 'fay'), 2000);
  await R.pages.get('ada').waitForFunction(() => window.T.rates().every(x => x === 80000));
  await R.on('gus');
  for (const me of ['ada', 'dan', 'eve', 'fay']) await R.until(me, live(...['ada', 'dan', 'eve', 'fay', 'gus'].filter(w => w !== me)));
  for (const me of ['ada', 'dan', 'eve', 'fay', 'gus']) await R.off(me);
  await sleep(200);
  assert.deepEqual(R.left(), []);
  await R.ctx.close();
  return `se voir à six : ${took} ms`;
});

test('Une page fermée d\'un coup : son image s\'en va, puis sa carte ; les autres continuent de se voir', async () => {
  const R = await room();
  await R.join('lea', 'tom', 'zoe');
  await R.on('lea'); await R.on('tom'); await R.on('zoe');
  await R.until('lea', live('tom', 'zoe')); await R.until('tom', live('lea', 'zoe'));
  const t = Date.now();
  const zoe = R.pages.get('zoe'); R.pages.delete('zoe');
  await zoe.close();                                    // ni « Couper », ni adieu : la carte de Zoé reste derrière elle
  await R.until('lea', 'tom live, zoe wait', 20000);
  const gone = Date.now() - t;
  await R.until('lea', live('tom'), 45000); await R.until('tom', live('lea'), 2000);
  const clean = Date.now() - t;
  await sleep(200);
  assert.deepEqual(R.left(), ['lea', 'tom'], 'ni sa carte, ni ce qu\'on lui avait écrit');
  assert.ok(R.log.some(l => / retire zoe$/.test(l)));
  assert.equal((await R.moving('lea', 'tom')).moves, true);
  await R.ctx.close();
  return `image retirée après ${Math.round(gone / 1000)} s, carte après ${Math.round(clean / 1000)} s`;
});

test('Une liaison impossible : l\'initiale tout de suite, deux essais, puis on le dit ; les autres se voient ; « Réessayer »', async () => {
  const R = await room({ broken: (a, b) => [a, b].sort().join() === 'lea,tom' });
  await R.join('lea', 'tom', 'zoe');
  await R.on('zoe'); await R.on('lea'); await R.until('lea', live('zoe'));
  const t = Date.now();
  await R.on('tom');
  await R.until('tom', 'zoe live, lea wait', 5000);     // on sait dès le début qu'elle est là
  await R.until('tom', 'zoe live, lea fail', 40000);
  const said = Date.now() - t;
  await R.until('lea', 'zoe live, tom fail', 15000);
  const tries = R.log.filter(l => /^(tom o lea|lea o tom)$/.test(l)).length;
  assert.equal(tries, 2, 'deux essais, pas plus');
  await sleep(6000);
  assert.equal(R.log.filter(l => /^(tom o lea|lea o tom)$/.test(l)).length, 2, 'et l\'on n\'insiste pas');
  assert.ok(R.cards.lea && R.cards.tom, 'personne ne retire la carte de personne');
  R.broken = () => false;                               // le réseau a changé
  await R.pages.get('lea').evaluate(() => window.T.v.retry());
  await R.until('lea', live('zoe', 'tom')); await R.until('tom', live('zoe', 'lea'));
  await R.ctx.close();
  return `dit après ${Math.round(said / 1000)} s`;
});

test('Une reprise : la liaison casse, elle se refait toute seule, des deux côtés', async () => {
  const R = await room();
  await R.join('lea', 'tom');
  await R.on('lea'); await R.on('tom');
  await R.until('lea', live('tom')); await R.until('tom', live('lea'));
  // La ligne de l'une est coupée sous ses pieds : l'autre s'en aperçoit. Une fois côté appelée, une fois côté appelante
  for (const cutAt of ['lea', 'tom']) {
    const other = cutAt === 'lea' ? 'tom' : 'lea';
    const n = await R.pages.get(other).evaluate(() => window.T.pcs.length);
    await R.pages.get(cutAt).evaluate(() => window.T.pcs[window.T.pcs.length - 1].close());
    await R.pages.get(other).waitForFunction(k => window.T.pcs.length > k, n, { timeout: 40000 });
    await R.until('lea', live('tom'), 20000); await R.until('tom', live('lea'), 20000);
    assert.equal((await R.moving('lea', 'tom')).moves, true);
    assert.equal((await R.moving('tom', 'lea')).moves, true);
  }
  assert.ok(R.cards.lea && R.cards.tom);
  await R.ctx.close();
});

test('Plus de réseau chez soi : on ne prend pas les autres pour parties, et l\'on dit que sa caméra s\'est coupée', async () => {
  const R = await room();
  await R.join('lea', 'tom', 'zoe');
  await R.on('lea'); await R.on('tom'); await R.on('zoe');
  await R.until('lea', live('tom', 'zoe')); await R.until('zoe', live('lea', 'tom'));
  R.away('zoe', true);
  await R.pages.get('zoe').evaluate(() => window.T.pcs.forEach(p => p.close()));
  await R.pages.get('lea').evaluate(() => window.T.pcs.forEach(p => p.close()));       // toutes les lignes tombent, celle de Léa et Tom comprise
  await R.until('tom', live('lea'), 45000); await R.until('lea', live('tom'), 45000);
  assert.deepEqual(Object.keys(R.cards), ['lea', 'tom']);
  assert.deepEqual(R.log.filter(l => /retire/.test(l)).map(l => l.split(' ').pop()), ['zoe'], 'Zoé ne répond plus : sa carte s\'en va, et elle seule');
  await sleep(20000);
  R.away('zoe', false);
  await R.pages.get('zoe').waitForFunction(() => window.T.cuts[0] === 'gone');
  assert.equal(await R.pages.get('zoe').evaluate(() => window.T.cam.getTracks().every(x => x.readyState === 'ended')), true);
  await sleep(500);
  assert.deepEqual(R.left(), ['lea', 'tom']);
  assert.equal(await R.see('lea'), live('tom'));
  await R.ctx.close();
});

test('Ne plus voir quelqu\'un : tout de suite, dans les deux sens, sans que rien ne le dise ; puis le revoir', async () => {
  const R = await room();
  await R.join('lea', 'tom', 'zoe');
  await R.on('lea'); await R.on('tom'); await R.on('zoe');
  await R.until('lea', live('tom', 'zoe')); await R.until('tom', live('lea', 'zoe'));
  await R.pages.get('lea').evaluate(() => { window.T.masked.add('tom'); window.T.v.refresh(); });
  assert.equal(await R.see('lea'), live('zoe'));
  await R.until('tom', 'lea fail, zoe live', 1500);     // la même chose que deux réseaux qui ne se laissent pas relier
  await R.pages.get('tom').evaluate(() => window.T.v.retry());
  await R.until('tom', 'lea wait, zoe live', 3000); await R.until('tom', 'lea fail, zoe live', 5000);
  await sleep(9000);                                    // Léa ne passe pas pour partie : sa carte et ses autres liaisons restent
  assert.deepEqual(await Promise.all(['lea', 'tom', 'zoe'].map(R.see)), [live('zoe'), 'lea fail, zoe live', live('lea', 'tom')]);
  assert.deepEqual(R.left(), ['lea', 'tom', 'zoe']);
  await R.pages.get('lea').evaluate(() => { window.T.masked.delete('tom'); window.T.v.refresh(); });
  await R.until('lea', live('tom', 'zoe')); await R.until('tom', live('lea', 'zoe'));
  // Déjà masquée quand elle arrive : jamais appelée, et elle ne l'apprend pas
  await R.off('tom'); await R.until('lea', live('zoe'), 2000);
  await R.pages.get('lea').evaluate(() => window.T.masked.add('tom'));
  await R.on('tom');
  await R.until('tom', 'lea fail, zoe live');
  assert.equal(await R.see('lea'), live('zoe'));
  await R.ctx.close();
});

test('Qui n\'envoie pas son image n\'en reçoit aucune, qu\'il appelle ou qu\'il réponde ; un message déjà lu ne traîne pas dans la boîte', async () => {
  const R = await room();
  await R.join('lea', 'tom', 'zoe');
  await R.pages.get('tom').evaluate(() => { window.T.blind = true; });
  const got = me => R.pages.get(me).evaluate(() => window.T.pcs.filter(p => p.connectionState === 'connected').length);
  await R.on('lea'); await R.on('tom');                 // le dernier arrivé appelle
  await R.until('lea', 'tom fail', 20000); await R.until('tom', 'lea fail', 20000);
  assert.deepEqual([await got('lea'), await got('tom')], [0, 0]);
  await R.on('zoe');                                    // cette fois, c'est lui qui répond ; les deux autres se voient
  await R.until('zoe', 'lea live, tom fail', 20000); await R.until('lea', 'tom fail, zoe live');
  assert.equal(await got('tom'), 0);
  // Le même message, encore et encore : il s'efface à chaque fois. S'il restait, Léa passerait pour absente et l'on pourrait retirer sa carte
  for (let i = 0; i < 3; i++) {
    await R.pages.get('tom').evaluate(([n, m]) => window.base('send', { me: 'tom', uid: 'lea', kind: 'o', s: 'illisible', n, m, k: 99 }), [R.cards.tom.n, R.cards.lea.n]);
    await sleep(200);
    assert.deepEqual(Object.keys(R.mail.lea || {}), [], `envoi ${i + 1}`);
  }
  assert.equal(await R.see('lea'), 'tom fail, zoe live');
  await R.ctx.close();
});

test('Sa caméra coupée sans soi : par la modération, par l\'appareil, par un autre appareil ; elle ne se rallume pas', async () => {
  const R = await room();
  await R.join('lea', 'tom');
  await R.on('lea'); await R.on('tom');
  await R.until('lea', live('tom'));
  const cuts = me => R.pages.get(me).evaluate(() => [window.T.cuts, window.T.v.on(), window.T.cam.getTracks().every(x => x.readyState === 'ended')]);
  // La modération retire sa carte : l'image disparaît pour tout le monde, et sa caméra s'éteint chez elle
  R.remove('tom');
  await R.until('lea', '', 1500);
  assert.deepEqual(await cuts('tom'), [['gone'], false, true]);
  const { dels } = R.cost;
  await sleep(300);
  assert.equal(R.cost.dels, dels, 'rien d\'autre à effacer');
  // L'appareil la fait taire (téléphone verrouillé) : un instant, ce n'est rien ; au-delà, c'est fini
  await R.on('tom'); await R.until('lea', live('tom')); await R.until('tom', live('lea'));
  const mute = on => R.pages.get('tom').evaluate(x => window.T.cam.getVideoTracks()[0].dispatchEvent(new Event(x ? 'mute' : 'unmute')), on);
  await mute(true); await sleep(1500); await mute(false); await sleep(4500);
  assert.equal(await R.see('lea'), live('tom'));
  await mute(true);
  await R.until('lea', '', 7000);
  assert.deepEqual(await cuts('tom'), [['gone', 'camera'], false, true]);
  await mute(false); await sleep(300);
  assert.equal(await R.pages.get('tom').evaluate(() => window.T.v.on()), false, 'elle revient : on ne la rallume pas');
  // Le même compte allume la caméra ailleurs : la nouvelle prend la place, et sa carte n'est pas emportée par l'ancienne
  await R.on('tom'); await R.until('lea', live('tom'));
  const other = await R.ctx.newPage();
  await other.goto(`${url}essai?me=tom`); await other.waitForFunction(() => window.ready);
  const old = R.pages.get('tom'); R.pages.set('tom', other); R.pages.set('tom (avant)', old);
  await other.evaluate(() => window.T.start());
  await old.waitForFunction(() => window.T.cuts[2] === 'gone');
  await R.until('lea', live('tom')); await R.until('tom', live('lea'));
  await sleep(300);
  assert.deepEqual(R.left(), ['lea', 'tom']);
  // Éteindre et rallumer aussitôt : la carte se retire puis se repose, dans cet ordre
  await other.evaluate(async () => { window.T.v.stop(); await window.T.start(); });
  await R.until('lea', live('tom')); await R.until('tom', live('lea'));
  await other.evaluate(async () => { const p = window.T.start; window.T.v.stop(); const q = p(); await new Promise(r => setTimeout(r, 0)); await q; window.T.v.stop(); });
  await R.until('lea', '', 3000); await sleep(300);
  assert.deepEqual(R.left(), ['lea']);
  await R.ctx.close();
});

(async () => {
  const server = http.createServer((q, r) => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/essai') { r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); r.end(PAGE); return; }
    fs.readFile(path.join(ROOT, path.basename(u.pathname)), (e, d) => { r.writeHead(e ? 404 : 200, { 'Content-Type': 'application/javascript; charset=utf-8' }); r.end(e ? '' : d); });
  });
  url = await new Promise(ok => server.listen(0, '127.0.0.1', () => { server.unref(); ok(`http://localhost:${server.address().port}/`); }));
  // Le vrai Chromium sans fenêtre : la version allégée, celle par défaut, ne sait pas ouvrir de caméra
  browser = await chromium.launch({ channel: 'chromium', args: ['--use-fake-device-for-media-stream'] });
  let n = 0;
  for (const [name, fn] of tests) {
    if (process.env.ONLY && !name.includes(process.env.ONLY)) continue;
    const note = await fn();
    n++;
    console.log(`  · ${name}${note ? ` (${note})` : ''}`);
  }
  await browser.close();
  console.log(`\n${n} essais : les caméras se trouvent, se perdent et se retrouvent comme prévu.`);
})().catch(e => { console.error(e); process.exit(1); });
