// Le moteur du fil de la promo (social.js) face à l'émulateur de Firestore, avec les vraies règles de sécurité.
// Projet de démonstration : aucune donnée réelle, rien n'est envoyé à Firebase.
//
//   cd tests && npm install && npm run social
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import * as F from 'firebase/firestore';
F.setLogLevel('silent');

const SOCIAL = process.env.SOCIAL || fileURLToPath(new URL('../social.js', import.meta.url));
const { createSocial, LIMITS, timeOfPost, postIdAt, sittingId, cleanText } = await import(SOCIAL);
const { callText, sittingText, rdvText, present, sittings } = await import(new URL('./salons.js', new URL(SOCIAL, 'file://')));
const RULES = process.env.RULES || fileURLToPath(new URL('../firestore.rules', import.meta.url));
const env = await initializeTestEnvironment({
  projectId: 'demo-jdb',
  firestore: { rules: fs.readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: Number(process.env.FIRESTORE_PORT || 8089) },
});
await env.clearFirestore();
const admin = async fn => { let out; await env.withSecurityRulesDisabled(async ctx => { out = await fn(ctx.firestore()); }); return out; };

const NAMES = { carol: 'Page Blanche', dave: 'Ibid.', erin: 'Erratum', frank: 'Sic', zoe: 'Zoé' };
const KINDS = { carol: 'memoire', dave: 'these', erin: 'livre', frank: 'rapport' };
const dbs = {};
const S = {};
for (const who of Object.keys(NAMES)) {
  dbs[who] = env.authenticatedContext(who).firestore();
  S[who] = createSocial({ fs: F, db: dbs[who], uid: () => who });
}
const profileOf = who => ({ name: NAMES[who], kind: KINDS[who] });
const fiche = (who, over = {}) => ({
  v: 2, name: NAMES[who], field: 'Histoire', year: 0, pct: 41, week: '2026-S52', weekPages: 8.5, streak: 3, heat: {}, notes: [],
  joinedAt: '2026-12-01T10:00:00.000Z', updatedAt: '2026-12-23T10:00:00.000Z', kind: KINDS[who], cg: 1, ...over,
});
for (const who of ['carol', 'dave', 'erin', 'frank']) await F.setDoc(F.doc(dbs[who], 'profiles', who), fiche(who));
await admin(a => F.setDoc(F.doc(a, 'admins/erin'), {}));
/** Le temps passe : on recule l'heure du dernier envoi (sinon il faudrait attendre trente secondes entre deux essais). */
const later = who => admin(a => F.updateDoc(F.doc(a, `profiles/${who}/meta/rate`), { pa: F.Timestamp.fromMillis(Date.now() - 90000), ca: F.Timestamp.fromMillis(Date.now() - 90000) }).catch(() => {}));
const code = async p => { try { await p; return 'ok'; } catch (e) { return e.code || String(e); } };
let n = 0;
const step = label => { n++; console.log('  ·', label); };

console.log('\nLe fil est-il ouvert ?');
assert.equal(await S.zoe.probe(), true);
assert.equal(await createSocial({ fs: F, db: env.unauthenticatedContext().firestore(), uid: () => null }).probe(), false);
step('ouvert pour une personne connectée, fermé sans compte');

console.log('\nPublier, lire');
const p1 = await S.carol.publish({ text: '  Trois pages aujourd\'hui.\r\n\r\n\r\n\r\nEt une idée de plan.  ', tag: 'victoire', stats: { pct: 41.4, p: 3, streak: 6 }, profile: profileOf('carol') });
assert.equal(p1.text, 'Trois pages aujourd\'hui.\n\nEt une idée de plan.');
assert.deepEqual(p1.stats, { pct: 41, pages: 3, streak: 6 });
assert.ok(Math.abs(p1.at - Date.now()) < 5000);
step('une publication, avec son étiquette et l\'avancée jointe');
assert.equal(await code(S.carol.publish({ text: 'Trop vite.', profile: profileOf('carol') })), 'social/too-fast');
try { await S.carol.publish({ text: 'Trop vite.', profile: profileOf('carol') }); } catch (e) { assert.ok(e.wait > 0 && e.wait <= 31, `attente annoncée : ${e.wait}`); }
step('deux publications coup sur coup : refus côté appareil, avec le temps à attendre');
assert.equal(await code(S.carol.publish({ text: '   \n ', profile: profileOf('carol') })), 'social/empty');
assert.equal(await code(S.zoe.publish({ text: 'Sans fiche.', profile: { name: 'Zoé', kind: 'these' } })), 'social/denied');
assert.equal(await code(S.dave.publish({ text: 'Sous un autre nom.', profile: { name: 'Page Blanche', kind: 'these' } })), 'social/denied');
step('texte vide, personne sans fiche, nom d\'emprunt : refusés');
await later('dave');
// Accents et émojis : la limite de 600 se compte en caractères, comme l'affiche le compteur de la page
const accents = 'é'.repeat(600);
const p2 = await S.dave.publish({ text: accents, tag: 'astuce', profile: profileOf('dave') });
assert.equal(p2.text.length, 600);
await later('dave');
const emojis = '📚'.repeat(300);
const p2b = await S.dave.publish({ text: emojis, profile: profileOf('dave') });
assert.equal(p2b.text, emojis);
assert.equal(cleanText('a'.repeat(599) + '📚', 600), 'a'.repeat(599), 'un émoji n\'est pas coupé en deux');
step('600 caractères accentués, 300 émojis : acceptés tels quels');
await later('erin');
const p3 = await S.erin.publish({ text: 'Chapitre 4 terminé. Enfin.', tag: 'victoire', profile: profileOf('erin') });
await later('frank');
const p4 = await S.frank.publish({ text: 'Comment rédigez-vous une annexe ?', tag: 'question', profile: profileOf('frank') });

let all = await S.zoe.feed();
assert.deepEqual(all.posts.map(p => p.id), [p4.id, p3.id, p2b.id, p2.id, p1.id], 'les plus récentes d\'abord');
assert.equal(all.more, false);
assert.deepEqual((await S.zoe.feed({ room: 'memoire' })).posts.map(p => p.id), [p1.id]);
assert.deepEqual((await S.zoe.feed({ room: 'these' })).posts.map(p => p.id), [p2b.id, p2.id]);
assert.deepEqual((await S.zoe.feed({ room: 'autre' })).posts, []);
step('le fil général et les salles par type d\'écrit');
const pg1 = await S.zoe.feed({ n: 2 });
const pg2 = await S.zoe.feed({ n: 2, after: pg1.last });
const pg3 = await S.zoe.feed({ n: 2, after: pg2.last });
assert.deepEqual([pg1, pg2, pg3].map(p => p.posts.map(x => x.id)), [[p4.id, p3.id], [p2b.id, p2.id], [p1.id]]);
assert.deepEqual([pg1.more, pg2.more, pg3.more], [true, true, false]);
const room2 = await S.zoe.feed({ room: 'these', n: 1 });
assert.deepEqual((await S.zoe.feed({ room: 'these', n: 1, after: room2.last })).posts.map(p => p.id), [p2.id]);
step('le fil se lit page par page');
// Y a-t-il du nouveau ? Les deux dernières suffisent (promo.js, peek)
assert.deepEqual((await S.zoe.feed({ n: 2 })).posts.map(p => p.id), [p4.id, p3.id]);
assert.equal((await S.zoe.feed({ room: 'memoire', n: 2 })).posts[0].id, p1.id);
assert.equal((await S.zoe.getPost(p1.id)).name, 'Page Blanche');
assert.equal(await S.zoe.getPost(postIdAt(Date.now())), null);

console.log('\nRéagir');
await S.dave.react(p1.id, 'b');
await S.erin.react(p1.id, 'c');
await S.frank.react(p1.id, 'b');
await S.carol.react(p1.id, 'm');
let seen = await S.dave.getPost(p1.id);
assert.deepEqual(seen.reactions, { b: 2, c: 1, m: 1 });
assert.equal(seen.mine, 'b');
await S.dave.react(p1.id, 'c');
seen = await S.dave.getPost(p1.id);
assert.deepEqual([seen.reactions, seen.mine], [{ b: 1, c: 2, m: 1 }, 'c']);
await S.frank.react(p1.id, '');
assert.deepEqual((await S.frank.getPost(p1.id)).reactions, { b: 0, c: 2, m: 1 });
assert.equal(await code(S.zoe.react(p1.id, 'b')), 'social/denied');
assert.equal(await code(S.dave.react(postIdAt(Date.now()), 'b')), 'social/gone');
step('Bravo, Courage, Merci : une réaction par personne, modifiable, retirable');

console.log('\nRépondre');
const r1 = await S.dave.reply(p1.id, 'Bravo, vraiment.', profileOf('dave'));
assert.equal(r1.text, 'Bravo, vraiment.');
assert.equal(await code(S.dave.reply(p1.id, 'Encore.', profileOf('dave'))), 'social/too-fast');
const r2 = await S.erin.reply(p1.id, 'Le plus dur est fait.', profileOf('erin'));
const r3 = await S.carol.reply(p1.id, 'Merci à vous deux.', profileOf('carol'));
assert.deepEqual((await S.zoe.replies(p1.id)).map(r => [r.id, r.name]), [[r1.id, 'Ibid.'], [r2.id, 'Erratum'], [r3.id, 'Page Blanche']]);
assert.equal((await S.zoe.getPost(p1.id)).replies, 3);
assert.equal(await code(S.zoe.reply(p1.id, 'Sans fiche.', { name: 'Zoé' })), 'social/denied');
await later('frank');
assert.equal(await code(S.frank.reply(postIdAt(Date.now()), 'Dans le vide.', profileOf('frank'))), 'social/gone');
await admin(a => F.updateDoc(F.doc(a, 'posts', p4.id), { nc: LIMITS.repliesPerPost }));
await later('dave');
assert.equal(await code(S.dave.reply(p4.id, 'Une de trop.', profileOf('dave'))), 'social/full');
await admin(a => F.updateDoc(F.doc(a, 'posts', p4.id), { nc: 0 }));
step('des réponses dans l\'ordre, le compteur à jour, les refus expliqués');

console.log('\nLa dernière réponse, la discussion en direct');
{
  const post = await S.zoe.getPost(p1.id);
  const last = await S.zoe.lastReply(post);
  assert.deepEqual([last.id, last.name, last.text], [r3.id, 'Page Blanche', 'Merci à vous deux.']);
  assert.equal(await S.zoe.lastReply(await S.zoe.getPost(p2.id)), null, 'personne n\'a répondu : rien à lire');
  step('l\'aperçu du fil montre la dernière réponse');

  const got = { posts: [], lists: [], errors: [] };
  let wake = () => {};
  const until = (ok, what) => new Promise((yes, no) => {
    const late = setTimeout(() => no(new Error(`toujours rien : ${what}`)), 8000);
    wake = () => { if (ok()) { clearTimeout(late); wake = () => {}; yes(); } };
    wake();
  });
  const note = (list, v) => { list.push(v); wake(); };
  const stop = S.zoe.watch(p1.id, { post: p => note(got.posts, p), replies: (l, sure) => note(got.lists, { l, sure }), error: e => note(got.errors, e) });
  const list = () => (got.lists.length ? got.lists[got.lists.length - 1] : { l: [], sure: false });
  const now = () => got.posts[got.posts.length - 1];
  await until(() => list().sure && list().l.length === 3 && now(), 'la discussion');
  assert.deepEqual(list().l.map(r => r.name), ['Ibid.', 'Erratum', 'Page Blanche']);
  await later('erin');
  const live = await S.erin.reply(p1.id, 'Je passe en direct.', profileOf('erin'));
  await until(() => list().l.length === 4 && now().replies === 4, 'la réponse arrivée pendant la lecture');
  assert.deepEqual([list().l[3].id, list().l[3].text], [live.id, 'Je passe en direct.']);
  assert.ok(Math.abs(list().l[3].at - Date.now()) < 8000);
  await S.erin.removeReply(p1.id, live.id, { own: true });
  await until(() => list().l.length === 3 && now().replies === 3, 'la réponse retirée');
  // Le compteur de la publication désigne encore la réponse retirée : on retrouve celle d'avant
  assert.equal(now().lc, live.id);
  assert.equal((await S.zoe.lastReply(now())).id, r3.id);
  step('une réponse arrive, puis repart, sous les yeux de qui lit');

  stop();
  const seenPosts = got.posts.length;
  await S.dave.react(p1.id, 'b');
  await new Promise(r => setTimeout(r, 400));
  assert.equal(got.posts.length, seenPosts, 'fenêtre fermée : plus d\'écoute');
  await S.dave.react(p1.id, 'c');
  assert.deepEqual(got.errors, []);

  // Une publication supprimée pendant qu'on la lit
  await later('frank');
  const gone = await S.frank.publish({ text: 'Je vais changer d\'avis.', profile: profileOf('frank') });
  let out;
  const vanished = new Promise(r => { out = r; });
  const stop2 = S.zoe.watch(gone.id, { post: p => { if (p === null) out(); }, replies() {}, error: out });
  await new Promise(r => setTimeout(r, 300));
  await S.frank.removePost(gone.id);
  assert.equal(await Promise.race([vanished, new Promise(r => setTimeout(() => r('trop long'), 8000))]), undefined);
  stop2();
  const shut = createSocial({ fs: F, db: env.unauthenticatedContext().firestore(), uid: () => null });
  const refused = await new Promise(r => { const s3 = shut.watch(p1.id, { post() {}, replies() {}, error: e => { r(e.code); s3 && s3(); } }); });
  assert.equal(refused, 'permission-denied');
  step('publication supprimée pendant la lecture, lecture sans compte : annoncées');
}

console.log('\nCe qui s\'est passé pour moi');
await S.carol.loadMine();
let act = await S.carol.activity();
const mine1 = act.items.find(i => i.type === 'post' && i.post.id === p1.id);
assert.deepEqual([mine1.reactions, mine1.replies], [2, 3], 'deux réactions reçues (la mienne ne compte pas), trois réponses');
await S.carol.markSeen(act);
act = await S.carol.activity();
assert.deepEqual(act.items, [], 'tout est vu');
await S.frank.react(p1.id, 'm');
await later('frank');
await S.frank.reply(p1.id, 'J\'arrive après la bataille.', profileOf('frank'));
act = await S.carol.activity();
assert.deepEqual(act.items.map(i => [i.type, i.reactions, i.replies]), [['post', 1, 1]]);
const again = createSocial({ fs: F, db: dbs.carol, uid: () => 'carol' });
await again.loadMine();
assert.deepEqual((await again.activity()).items.map(i => [i.reactions, i.replies]), [[1, 1]], 'retenu d\'une session à l\'autre');
step('réactions et réponses reçues depuis la dernière visite');

// Une discussion où j'ai répondu continue sans moi : je l'apprends ; les autres ne m'annoncent rien
{
  await later('dave');
  const mine2 = await S.dave.reply(p1.id, 'Je repasserai lire la suite.', profileOf('dave'));
  await S.dave.loadMine();
  let post = await S.dave.getPost(p1.id);
  assert.equal(await S.dave.sawTalk(post), false, 'simple lecture d\'une discussion où rien n\'est retenu');
  assert.equal(await S.dave.sawTalk(post, { joined: true }), true);
  assert.deepEqual((await S.dave.activity()).items.filter(i => i.type === 'talk'), [], 'ma propre réponse n\'est pas une nouveauté');
  await later('erin');
  const more = await S.erin.reply(p1.id, 'Et moi donc.', profileOf('erin'));
  let got = (await S.dave.activity()).items.filter(i => i.type === 'talk');
  assert.deepEqual(got.map(i => [i.post.id, i.replies]), [[p1.id, 1]]);
  const other = createSocial({ fs: F, db: dbs.dave, uid: () => 'dave' });
  await other.loadMine();
  assert.equal((await other.activity()).items.filter(i => i.type === 'talk').length, 1, 'retenu d\'un appareil à l\'autre');
  // Lue jusqu'au bout : le compteur retombe, une seule fois
  post = await S.dave.getPost(p1.id);
  assert.equal(await S.dave.sawTalk(post), true);
  assert.equal(await S.dave.sawTalk(post), false);
  assert.deepEqual((await S.dave.activity()).items.filter(i => i.type === 'talk'), []);
  assert.deepEqual((await S.erin.activity()).items.filter(i => i.type === 'talk'), [], 'Erin n\'a rien demandé à retenir ici');
  // Sous ma propre publication : la lecture suffit
  post = await S.carol.getPost(p1.id);
  assert.equal(await S.carol.sawTalk(post), true);
  assert.deepEqual((await S.carol.activity()).items.filter(i => i.type === 'post'), []);
  assert.equal(await S.carol.sawTalk(post), false, 'rien n\'est réécrit quand rien n\'a changé');
  await S.dave.removeReply(p1.id, mine2.id, { own: true });
  await S.erin.removeReply(p1.id, more.id, { own: true });
}
step('la suite des discussions où j\'ai répondu');

console.log('\nAbonnements');
await S.dave.loadMine();
assert.equal(await S.dave.follow('carol', 'Page Blanche', 'Ibid.'), true);
await S.dave.follow('erin', 'Erratum', 'Ibid.');
assert.equal(await S.dave.follow('dave', 'Ibid.', 'Ibid.'), false, 'on ne se suit pas soi-même');
assert.deepEqual(Object.keys(S.dave.state().following).sort(), ['carol', 'erin']);
assert.equal(await S.zoe.followerCount('carol'), 1);
assert.equal(await code(S.zoe.follow('carol', 'Page Blanche', 'Zoé')), 'social/denied');
const subs = await S.dave.feedOf(Object.keys(S.dave.state().following));
assert.deepEqual(subs.posts.map(p => p.id), [p3.id, p1.id]);
assert.deepEqual((await S.dave.feedOf(['carol'])).posts.map(p => p.id), [p1.id]);
assert.deepEqual((await S.dave.feedOf([])).posts, []);
act = await S.carol.activity();
assert.deepEqual(act.items.filter(i => i.type === 'follow').map(i => [i.uid, i.name]), [['dave', 'Ibid.']]);
assert.equal(act.followers, 1);
await S.carol.markSeen(act);
assert.deepEqual((await S.carol.activity()).items, []);
const dave2 = createSocial({ fs: F, db: dbs.dave, uid: () => 'dave' });
assert.deepEqual(Object.keys((await dave2.loadMine()).following).sort(), ['carol', 'erin'], 'mes abonnements me suivent d\'un appareil à l\'autre');
await S.dave.unfollow('erin');
assert.deepEqual(Object.keys((await dave2.loadMine()).following), ['carol']);
assert.equal(await S.zoe.followerCount('erin'), 0);
step('suivre, ne plus suivre, le fil de mes abonnements');
await S.dave.mute('frank', 'Sic');
assert.deepEqual((await dave2.loadMine()).muted, { frank: 'Sic' });
await S.dave.unmute('frank');
assert.deepEqual((await dave2.loadMine()).muted, {});
step('masquer un membre (réglage privé)');

console.log('\nHorloge de l\'appareil déréglée');
{
  const real = Date.now;
  await later('erin');
  Date.now = () => real() + 3 * 3600000;      // l'appareil avance de trois heures
  try {
    const skew = createSocial({ fs: F, db: dbs.erin, uid: () => 'erin' });
    const p = await skew.publish({ text: 'Mon horloge avance, pas mon manuscrit.', profile: profileOf('erin') });
    Date.now = real;
    assert.ok(Math.abs(timeOfPost(p.id) - Date.now()) < 60000, 'la publication est datée à l\'heure du serveur');
    assert.equal((await S.zoe.feed({ n: 1 })).posts[0].id, p.id, 'et elle prend sa place en tête du fil');
    await admin(a => F.deleteDoc(F.doc(a, 'posts', p.id)));
  } finally { Date.now = real; }
}
step('une horloge fausse de trois heures : remise à l\'heure du serveur, publication acceptée');

console.log('\nSignaler, modérer');
await S.dave.report({ target: 'frank', name: 'Sic', text: p4.text, post: p4.id, why: 'Hors sujet' });
assert.equal(await S.dave.isAdmin(), false);
assert.equal(await S.erin.isAdmin(), true);
assert.equal(await code(S.dave.reports()), 'permission-denied');
const reps = await S.erin.reports();
assert.deepEqual(reps.map(r => [r.target, r.name, r.post, r.why]), [['frank', 'Sic', p4.id, 'Hors sujet']]);
await S.erin.dismissReport(reps[0].id);
assert.deepEqual(await S.erin.reports(), []);
await S.erin.ban('frank', 'Publicité répétée');
await later('frank');
assert.equal(await code(S.frank.publish({ text: 'Je reviens.', profile: profileOf('frank') })), 'social/denied');
assert.equal((await F.getDoc(F.doc(dbs.zoe, 'profiles/frank'))).exists(), false, 'la fiche de la personne exclue est retirée');
assert.equal(await S.erin.removePostsOf('frank'), 1);
assert.equal(await S.zoe.getPost(p4.id), null);
await S.erin.unban('frank');
step('signalement, lecture par la modération, exclusion, retrait des publications');

console.log('\nSupprimer');
await S.erin.removeReply(p1.id, r2.id, { own: true });
assert.deepEqual((await S.zoe.replies(p1.id)).map(r => r.name), ['Ibid.', 'Page Blanche', 'Sic']);
assert.equal((await S.zoe.getPost(p1.id)).replies, 3);
assert.notEqual(await code(S.dave.removePost(p3.id)), 'ok');
assert.ok(await S.zoe.getPost(p3.id), 'on ne supprime pas la publication de quelqu\'un d\'autre');
step('retirer sa réponse ; pas la publication d\'un autre');

console.log('\nÉcrire à plusieurs : les salons passent par le fil, sans règle de plus');
{
  const uniq = 3 * 3600000;
  await later('carol');
  const salon = await S.carol.publish({ text: callText(60), tag: 'seance', profile: profileOf('carol') });
  assert.equal(salon.room.type, 'now');
  await S.carol.react(salon.id, 'c');
  await S.dave.react(salon.id, 'c');
  await S.erin.react(salon.id, 'c');
  assert.equal(await code(S.zoe.react(salon.id, 'c')), 'social/denied', 'sans fiche ni charte, on n\'entre pas');
  // Erin s'en va après avoir écrit ; Frank n'est pas venu
  await S.erin.react(salon.id, 'm');
  let got = (await S.frank.sessions(Date.now() - uniq)).find(p => p.id === salon.id);
  assert.deepEqual([present(got).sort(), got.went], [['carol', 'dave'], ['erin']]);
  assert.equal((await S.frank.sessions(Date.now() + 60000)).length, 0, 'seulement les salons commencés depuis l\'heure demandée');
  step('ouvrir un salon, y entrer, en partir ; le retrouver parmi ceux du moment');

  // En direct : quelqu'un arrive, tout le monde le voit
  const seen = [];
  const stop = S.frank.watchSessions(Date.now() - uniq, { rooms: l => seen.push(l), error: e => seen.push(e.code) });
  const wait = async (ok, ms = 4000) => { const t = Date.now(); while (!ok() && Date.now() - t < ms) await new Promise(r => setTimeout(r, 40)); return ok(); };
  await wait(() => seen.length);
  await S.dave.react(salon.id, '');
  assert.ok(await wait(() => seen.length > 1 && !present(seen.at(-1).find(p => p.id === salon.id)).includes('dave')), 'son départ se voit aussitôt');
  stop();
  step('la liste des salons du moment suit en direct');

  // Un rendez-vous régulier : on le retrouve parmi des publications ordinaires, on s'y inscrit, on le retient
  await later('dave');
  const r = { days: [0, 1, 2, 3, 4, 5, 6], time: 540, len: 60, zone: 'Europe/Paris' };
  const rdv = await S.dave.publish({ text: rdvText(r), tag: 'seance', profile: profileOf('dave') });
  await later('erin');
  await S.erin.publish({ text: 'Rendez-vous d\'écriture : on en propose un ?', tag: 'seance', profile: profileOf('erin') });
  await S.carol.react(rdv.id, 'c');
  await S.carol.keepRdv(rdv.id, { name: 'Ibid.', ...r });
  const all = await S.frank.rdvs();
  assert.deepEqual(all.map(p => [p.id, p.room, present(p)]), [[rdv.id, { type: 'rdv', ...r }, ['dave', 'carol']]]);
  const again = createSocial({ fs: F, db: dbs.carol, uid: () => 'carol' });
  assert.deepEqual((await again.loadMine()).rdv, { [rdv.id]: { name: 'Ibid.', ...r } });
  await S.carol.keepRdv(rdv.id, null);
  assert.deepEqual((await again.loadMine()).rdv, {});
  step('un rendez-vous régulier se retrouve par ses premiers mots ; s\'y inscrire ; s\'en souvenir');

  // D'un seul jour : ceux qui restent à venir, dans l'ordre, avant ceux de chaque semaine ; les anciens ne se relisent pas
  const dayAt = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const once = async (who, on) => { await later(who); return S[who].publish({ text: rdvText({ on, days: [], time: 1260, len: 30, zone: 'Europe/Paris' }), tag: 'seance', profile: profileOf(who) }); };
  const far = await once('carol', dayAt(9)), near = await once('erin', dayAt(1)), past = await once('dave', dayAt(-4));
  assert.deepEqual((await S.frank.rdvs()).map(p => p.id), [near.id, far.id, rdv.id]);
  assert.deepEqual((await S.frank.rdvs(1)).map(p => p.id), [near.id], 'pour le tableau de bord, les plus proches suffisent');
  const kept = { on: dayAt(1), days: [], time: 1260, len: 30, zone: 'Europe/Paris' };
  assert.deepEqual(near.room, { type: 'rdv', ...kept });
  await S.dave.react(near.id, 'c');
  await S.dave.keepRdv(near.id, { name: 'Erratum', ...near.room });
  assert.deepEqual((await createSocial({ fs: F, db: dbs.dave, uid: () => 'dave' }).loadMine()).rdv, { [near.id]: { name: 'Erratum', ...kept } });
  await S.dave.keepRdv(near.id, null);
  for (const [who, p] of [['carol', far], ['erin', near], ['dave', past]]) await S[who].removePost(p.id);
  step('un rendez-vous d\'un seul jour : les prochains d\'abord, jamais les passés ; s\'en souvenir');

  // Sa séance : la première personne arrivée l'ouvre, la suivante la trouve. Trop tôt, trop tard : refusé
  const soon = Date.now() + 6 * 60000;
  const id = sittingId(rdv.id, soon);
  await later('carol'); await later('erin');
  const open = who => S[who].publish({ id, text: sittingText(60, 'Ibid.'), tag: 'seance', profile: profileOf(who) });
  const both = await Promise.allSettled([open('carol'), open('erin')]);
  assert.deepEqual(both.map(x => x.status).sort(), ['fulfilled', 'rejected'], 'deux personnes arrivent en même temps : une seule publication');
  assert.equal(both.find(x => x.status === 'rejected').reason.code, 'social/denied');
  const sitting = await S.carol.getPost(id);
  assert.deepEqual([sitting.room.start, sitting.room.of], [soon, 'Ibid.']);
  await later('carol');
  assert.equal(await code(S.carol.publish({ id: sittingId(rdv.id, Date.now() + 20 * 60000), text: sittingText(60, 'Ibid.'), tag: 'seance', profile: profileOf('carol') })), 'social/denied');
  assert.equal(await code(S.carol.publish({ id: sittingId(rdv.id, Date.now() - 20 * 60000), text: sittingText(60, 'Ibid.'), tag: 'seance', profile: profileOf('carol') })), 'social/denied');
  assert.ok(sittings(r, Date.now()).length, 'la prochaine séance se calcule');
  step('la séance d\'un rendez-vous s\'ouvre une seule fois, autour de son heure');

  // Tout ceci s'en va comme le reste
  for (const [who, pid] of [['carol', salon.id], ['dave', rdv.id], [sitting.uid, id]]) await S[who].removePost(pid);
  for (const p of (await S.zoe.feedOf(['erin'], {})).posts.filter(x => x.tag === 'seance')) await S.erin.removePost(p.id);
}

console.log('\nEn ligne');
{
  // Dave se montre et il est là ; Erin s'est montrée, mais il y a vingt minutes ; Frank est là, sans se montrer
  const since = m => new Date(Date.now() - m * 60000).toISOString();
  const card = (who, over) => F.setDoc(F.doc(dbs[who], 'profiles', who), fiche(who, over));
  await card('carol', { v: 3, updatedAt: since(90) });
  await card('dave', { v: 3, updatedAt: since(2) });
  await card('erin', { v: 3, updatedAt: since(20) });
  await card('frank', { updatedAt: since(1) });
  assert.deepEqual(await S.frank.online(), [{ uid: 'dave', name: NAMES.dave }]);
  assert.deepEqual(await S.dave.online(), [], 'on ne se compte pas soi-même');
  await S.carol.beat();
  assert.deepEqual((await S.frank.online()).map(p => p.uid), ['carol', 'dave'], 'de retour sur le site : visible');
  await assert.rejects(S.zoe.beat(), 'sans fiche, il n\'y a rien à montrer');
  // Le choix est privé, et suit d'un appareil à l'autre
  const other = () => createSocial({ fs: F, db: dbs.carol, uid: () => 'carol' });
  assert.equal((await other().loadMine()).online, false, 'personne n\'est visible sans l\'avoir choisi');
  await S.carol.saveOnline(true);
  assert.equal((await other().loadMine()).online, true);
  await S.carol.saveOnline(false);
  assert.equal((await other().loadMine()).online, false);
  await assert.rejects(F.getDoc(F.doc(dbs.dave, 'users/carol/social/main')), 'son choix ne se lit pas');
  for (const who of ['carol', 'dave', 'erin', 'frank']) await card(who);
  step('qui est en ligne : seulement les membres qui l\'ont choisi, et qui étaient là il y a moins de dix minutes');
}

const wait = async (what, fn) => { for (let i = 0; i < 100; i++) { if (fn()) return; await new Promise(ok => setTimeout(ok, 50)); } assert.fail('jamais : ' + what); };

console.log('\nDans un salon, une ligne par personne');
{
  await later('erin');
  const salon = await S.erin.publish({ text: callText(60), tag: 'seance', profile: profileOf('erin') });
  const base = ['posts', salon.id];
  const raw = who => admin(a => F.getDoc(F.doc(a, ...base, 'ici', who))).then(d => d.data() || null);
  const seen = {};
  const stops = ['dave', 'frank'].map(who => S[who].watchHere(base, { lines: l => { seen[who] = l; }, error: e => { seen[who] = e.code; } }));
  await wait('une salle sans ligne', () => seen.dave && seen.frank);
  assert.deepEqual([seen.dave, await S.carol.readHere(base)], [{}, {}]);

  // Un signe de vie, un objectif, qui se change et se retire ; un signe seul ne l'efface pas
  await S.carol.sayHere(base, NAMES.carol, { b: 'Une page' });
  await wait('l\'objectif de Carol', () => seen.dave.carol);
  assert.deepEqual({ ...seen.dave.carol, at: 0 }, { at: 0, b: 'Une page', mn: 0, p: 0 });
  assert.ok(Math.abs(seen.dave.carol.at - Date.now()) < 5000, 'daté par le serveur');
  await S.dave.sayHere(base, NAMES.dave);
  await S.carol.sayHere(base, NAMES.carol);
  await wait('Dave', () => seen.frank.dave);
  assert.deepEqual([seen.frank.carol.b, seen.frank.dave.b, (await raw('dave')).b], ['Une page', '', undefined]);
  await S.carol.sayHere(base, NAMES.carol, { b: 'Relire' });
  await S.carol.sayHere(base, NAMES.carol, { b: '' });
  assert.deepEqual(Object.keys(await raw('carol')).sort(), ['at', 'n'], 'retiré, le champ s\'en va');
  step('un signe de vie et un objectif, vus en direct par les autres');

  // La fin : ce que l'on en dit, avec l'objectif
  await S.carol.sayHere(base, NAMES.carol, { b: 'Relire' });
  await S.carol.sayHere(base, NAMES.carol, { mn: 55, p: 1.5 });
  await wait('les pages de Carol', () => seen.dave.carol.p);
  assert.deepEqual({ ...(await S.frank.readHere(base)).carol, at: 0 }, { at: 0, b: 'Relire', mn: 55, p: 1.5 });
  step('à la fin, les minutes et les pages');

  // Ce que les règles refusent
  const no = async (what, p) => assert.equal(await code(p), 'permission-denied', what);
  await no('141 signes', S.dave.sayHere(base, NAMES.dave, { b: 'a'.repeat(141) }));
  await no('sous un autre nom', S.dave.sayHere(base, NAMES.carol));
  await no('sans fiche, rien à écrire', S.zoe.sayHere(base, 'Zoé'));
  await no('ni à lire', S.zoe.readHere(base));
  await no('la ligne de quelqu\'un d\'autre', F.deleteDoc(F.doc(dbs.dave, ...base, 'ici', 'carol')));
  await no('une publication ordinaire n\'est pas une salle', S.dave.sayHere(['posts', p1.id], NAMES.dave));
  const shut = [];
  stops.push(S.zoe.watchHere(base, { lines: () => shut.push('ouvert'), error: e => shut.push(e.code) }));
  await wait('le refus', () => shut.length);
  assert.deepEqual(shut, ['permission-denied']);
  step('trop long, sous un autre nom, sans fiche, à la place d\'un autre : refusé');

  // Partir : ma ligne s'en va ; la liste de mes réactions garde le salon, sans s'écrire deux fois
  const shard = `users/dave/social/reacts-${new Date(salon.at).toISOString().slice(0, 7)}`;
  await S.dave.react(salon.id, 'c');
  const mine = async () => (await admin(a => F.getDoc(F.doc(a, shard)))).data().ids.filter(x => x === salon.id).length;
  assert.equal(await mine(), 1);
  await S.dave.react(salon.id, 'm', { noted: true });
  assert.deepEqual([await mine(), (await S.zoe.getPost(salon.id)).went], [1, ['dave']]);
  await S.carol.leaveHere(base);
  await wait('Carol partie', () => !seen.dave.carol);
  await S.erin.leaveHere(base);                                        // rien à effacer : sans erreur
  assert.deepEqual(Object.keys(await S.frank.readHere(base)), ['dave']);
  step('en partant, on efface sa ligne, et seulement la sienne');

  // Une salle qui ne serait pas une publication : celle d'un écrit de groupe, que seul le groupe voit. Le même code, un autre chemin
  const key = 'cle-de-carol', team = ['groups', 'g-essai', 'salles', 's1'];
  await admin(async a => {
    await F.setDoc(F.doc(a, 'groups/g-essai'), { v: 1, k: { p1: createHash('sha256').update(key).digest('hex') }, m: { p1: { n: 'Camille' } } });
    await F.setDoc(F.doc(a, 'users/carol/groups/g-essai'), { p: 'p1', s: key });
  });
  await S.carol.sayHere(team, 'Camille', { b: 'Relire' });
  assert.deepEqual({ ...(await S.carol.readHere(team)).carol, at: 0 }, { at: 0, b: 'Relire', mn: 0, p: 0 });
  await no('qui n\'est pas du groupe', S.dave.readHere(team));
  await S.carol.leaveHere(team);
  await admin(a => Promise.all(['groups/g-essai', 'users/carol/groups/g-essai'].map(p => F.deleteDoc(F.doc(a, p)))));
  step('les mêmes lignes, dans une salle de groupe : seul le chemin change');

  stops.forEach(f => f());
  // La ligne de Dave reste : elle s'en va avec tout le reste, plus bas
  S.dave.room = salon;
}

console.log('\nSe voir travailler');
{
  const put = (who, hours, over = {}) => {
    const ms = Date.now() - hours * 3600000, id = postIdAt(ms);
    const d = { v: 1, uid: who, name: NAMES[who], kind: KINDS[who], tag: '', t: 'Bonjour à la promo.', at: F.Timestamp.fromMillis(ms), r: {}, nc: 0, ...over };
    return admin(a => F.setDoc(F.doc(a, 'posts', id), d)).then(() => id);
  };
  // La preuve : une publication d'hier, sinon une réponse d'hier qui existe encore
  assert.equal(await S.dave.oldWord(), null, 'ce qui date d\'aujourd\'hui ne suffit pas');
  const old = await put('dave', 25);
  await put('dave', 24.1);                                 // trop juste : l'identifiant et l'heure du serveur peuvent s'écarter d'un quart d'heure
  assert.deepEqual(await S.dave.oldWord(), { p: old });
  const ms = Date.now() - 26 * 3600000, there = `${String(ms).padStart(13, '0')}-aaaaaaaa`, parted = `${String(ms + 60000).padStart(13, '0')}-bbbbbbbb`;
  await admin(a => F.setDoc(F.doc(a, `posts/${old}/comments/${there}`), { uid: 'carol', name: NAMES.carol, t: 'Bienvenue.', at: F.Timestamp.fromMillis(ms) }));
  await F.setDoc(F.doc(dbs.carol, 'users/carol/social/replies-2020-01'), { refs: ['n/importe', `${old}/${there}`, `${old}/${parted}`] });
  assert.deepEqual(await S.carol.oldWord(), { p: old, c: there }, 'une réponse supprimée ne compte plus');
  step('la preuve : un message à soi d\'il y a vingt-quatre heures, une publication ou une réponse');

  const room = await put('erin', 0.2, { tag: 'seance', t: 'Un salon.', r: { carol: 'c', dave: 'c' } });      // Carol et Dave y sont entrés
  const seen = {}, mails = { carol: [], dave: [] };
  const stops = ['carol', 'dave', 'erin'].map(who => S[who].watchCams(room, { cams: l => { seen[who] = l; }, error: e => { seen[who] = e.code; } }));
  await wait('la liste vide', () => seen.erin && !seen.erin.length);
  const box = { carol: S.carol.camBox(room, await S.carol.oldWord()), dave: S.dave.camBox(room, await S.dave.oldWord()) };
  await box.carol.enter('caro0001'); await box.dave.enter('dave0001');
  await wait('deux cartes, vues de qui n\'a pas allumé la sienne', () => seen.erin.length === 2);
  assert.deepEqual(seen.erin.map(c => [c.uid, c.n]), [['carol', 'caro0001'], ['dave', 'dave0001']]);
  assert.ok(seen.erin.every(c => Math.abs(c.at - Date.now()) < 5000), 'datées par le serveur');
  stops.push(box.carol.read(m => mails.carol.push(m)), box.dave.read(m => mails.dave.push(m)));
  await box.dave.send('carol', 'o', { s: 'offre', n: 'dave0001', m: 'caro0001', k: 1 });
  await wait('l\'offre', () => mails.carol.length);
  assert.deepEqual(mails.carol[0], { from: 'dave', kind: 'o', s: 'offre', n: 'dave0001', m: 'caro0001', k: 1 });
  await box.carol.take('dave', 'o');
  await box.carol.send('dave', 'a', { s: '', n: 'caro0001', m: 'dave0001', k: 1 });
  await wait('la réponse, même vide', () => mails.dave.length);
  assert.deepEqual(mails.dave[0], { from: 'carol', kind: 'a', s: '', n: 'caro0001', m: 'dave0001', k: 1 });
  await box.dave.send('carol', 'o', { s: 'offre', n: 'dave0001', m: 'caro0001', k: 2 });
  await box.dave.unsend('carol');
  assert.equal(await code(box.dave.send('erin', 'o', { s: 'offre', n: 'dave0001', m: 'erin0001', k: 1 })), 'permission-denied', 'Erin n\'a pas allumé la sienne');
  assert.equal((await admin(a => F.getDocs(F.collection(a, `posts/${room}/cams/carol/mail`)))).size, 0);
  step('deux cartes, une offre, une réponse : chaque message est lu, puis effacé');

  assert.equal(await code(box.carol.drop('dave', 'dave0001')), 'permission-denied', 'personne ne l\'a appelé');
  await box.carol.send('dave', 'o', { s: 'offre', n: 'caro0001', m: 'dave0001', k: 2 });
  assert.equal(await code(box.carol.drop('dave', 'dave0001')), 'permission-denied', 'l\'appel vient de partir');
  await admin(a => F.updateDoc(F.doc(a, `posts/${room}/cams/dave/mail/carol_o`), { at: F.Timestamp.fromMillis(Date.now() - 11000) }));
  assert.equal(await code(box.carol.drop('dave', 'uneautre')), 'social/gone', 'sa caméra rallumée n\'est plus la même : on n\'y touche pas');
  await box.carol.drop('dave', 'dave0001');
  await wait('Dave retiré', () => seen.dave.length === 1);
  assert.equal(await code(box.carol.drop('dave', 'dave0001')), 'social/gone');
  await S.dave.tidyCam(room, 'dave0001');
  assert.equal((await admin(a => F.getDocs(F.collection(a, `posts/${room}/cams/dave/mail`)))).size, 0, 'au retour, sa boîte se vide, même si quelqu\'un a déjà retiré sa carte');
  step('qui ne répond plus se retire quand un appel attend depuis dix secondes, et seulement la caméra que l\'on a appelée');

  await box.dave.enter('dave0002');
  await box.dave.send('carol', 'o', { s: 'offre', n: 'dave0002', m: 'caro0001', k: 1 });
  await S.carol.tidyCam(room, 'uneautre');
  await wait('rien de rangé', () => seen.erin.length === 2);
  await S.carol.tidyCam(room, 'caro0001');
  await wait('rangé', () => seen.erin.length === 1);
  assert.equal((await admin(a => F.getDocs(F.collection(a, `posts/${room}/cams/carol/mail`)))).size, 0, 'le courrier resté là part avec');
  await box.carol.enter('caro0009');
  await box.dave.send('carol', 'o', { s: 'offre', n: 'dave0002', m: 'caro0009', k: 2 });
  await S.dave.tidyCam(room, 'dave0002', ['carol', 'nimportequoi/x']);
  assert.equal((await admin(a => F.getDocs(F.collection(a, `posts/${room}/cams/carol/mail`)))).size, 0, 'ce que j\'avais écrit aux autres part aussi');
  await wait('Dave rangé', () => seen.dave.length === 1);
  await box.dave.enter('dave0003');
  await wait('Dave revenu', () => seen.dave.length === 2);
  assert.equal(await S.dave.camBarred(room), false);
  await S.erin.cutCam(room, 'dave');
  await wait('la modération coupe', () => seen.dave.length === 1);
  assert.equal(await S.dave.camBarred(room), true);
  assert.equal(await code(box.dave.enter('dave0004')), 'permission-denied', 'il ne la rallume pas dans ce salon');
  await box.dave.leave();                                             // sans erreur : la marque reste, son courrier s'en va
  assert.equal(await S.dave.camBarred(room), true);
  assert.equal(await code(S.frank.cutCam(room, 'dave')), 'permission-denied');
  await S.erin.uncutCam(room, 'dave');
  await box.dave.enter('dave0005');
  await S.erin.cutCams('dave');
  await wait('exclu : éteinte dans tous les salons en cours', () => seen.dave.length === 1);
  await box.carol.leave();
  step('après une page fermée d\'un coup, on range la sienne et ce que l\'on a écrit ; la modération coupe celle des autres, pour de bon');

  await admin(a => F.setDoc(F.doc(a, 'config/nocams'), {}));
  const shut = [];
  stops.push(S.frank.watchCams(room, { cams: () => shut.push('ouvert'), error: e => shut.push(e.code) }));
  await wait('le refus', () => shut.length);
  assert.deepEqual(shut, ['permission-denied']);
  assert.equal(await code(box.carol.enter('caro0002')), 'permission-denied');
  await admin(a => F.deleteDoc(F.doc(a, 'config/nocams')));
  assert.equal((await S.carol.loadMine(true)).cam, '', 'personne n\'a rien accepté d\'avance');
  await S.carol.acceptCam();
  assert.ok(Math.abs(Date.parse((await createSocial({ fs: F, db: dbs.carol, uid: () => 'carol' }).loadMine()).cam) - Date.now()) < 5000, 'l\'accord suit d\'un appareil à l\'autre');
  step('caméras fermées pour tout le monde : ni liste, ni carte ; l\'accord se retient dans le document privé');

  stops.forEach(f => f());
  await admin(async a => { for (const id of [old, room]) await F.deleteDoc(F.doc(a, 'posts', id)); await F.deleteDoc(F.doc(a, `posts/${old}/comments/${there}`)); });
  await F.deleteDoc(F.doc(dbs.carol, 'users/carol/social/replies-2020-01'));
  for (const p of (await S.zoe.feedOf(['dave'], {})).posts.filter(x => x.text === 'Bonjour à la promo.')) await S.dave.removePost(p.id);
}

console.log('\nTout retirer en partant');
// Dave a publié deux fois, répondu sous la publication de Carol, réagi, et suit Carol. Carol le suit aussi.
await S.carol.follow('dave', 'Ibid.', 'Page Blanche');
await later('erin');
await S.erin.reply(p2.id, 'Sous la publication de Dave.', profileOf('erin'));
const out = await S.dave.purge();
assert.deepEqual(out, { failed: 0 });
assert.deepEqual(await S.carol.readHere(['posts', S.dave.room.id]), {}, 'sa ligne dans un salon aussi');
await S.erin.removePost(S.dave.room.id);
assert.deepEqual((await S.zoe.feed()).posts.map(p => p.id), [p3.id, p1.id], 'ses publications sont parties, avec leurs réponses');
assert.equal((await admin(a => F.getDocs(F.collection(a, `posts/${p2.id}/comments`)))).size, 0);
assert.deepEqual((await S.zoe.replies(p1.id)).map(r => r.name), ['Page Blanche', 'Sic'], 'sa réponse est retirée');
const after = await S.zoe.getPost(p1.id);
assert.equal(after.replies, 2, 'le compteur de réponses suit');
assert.deepEqual(after.reactions, { b: 0, c: 1, m: 2 }, 'sa réaction est retirée (restent Erin, Carol, Frank)');
assert.equal(await S.zoe.followerCount('carol'), 0, 'il ne suit plus personne');
assert.equal(await S.zoe.followerCount('dave'), 0, 'et plus personne ne le suit');
assert.equal((await admin(a => F.getDocs(F.collection(a, 'users/dave/social')))).size, 0, 'ses réglages privés du réseau sont effacés');
assert.deepEqual(await S.dave.purge(), { failed: 0 }, 'une seconde fois : rien à retirer, rien qui casse');
assert.deepEqual(await S.zoe.purge(), { failed: 0 }, 'quelqu\'un qui n\'a rien publié');
step('réponses, réactions, publications, abonnements et réglages : tout est retiré');

await env.cleanup();
console.log(`\n${n} scénarios : le fil se comporte comme prévu face aux vraies règles.`);
