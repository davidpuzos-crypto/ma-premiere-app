// Tests des règles de sécurité (firestore.rules) sur l'émulateur local de Firestore.
// Projet de démonstration : aucune donnée réelle, rien n'est envoyé à Firebase.
//
//   cd tests && npm install && npm run rules
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertSucceeds, assertFails } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, deleteDoc, collection, getDocs, query, orderBy, limit, updateDoc, setLogLevel, where, writeBatch, serverTimestamp, deleteField, Timestamp, FieldPath, getCountFromServer, increment } from 'firebase/firestore';
setLogLevel('silent');

const RULES = process.env.RULES || fileURLToPath(new URL('../firestore.rules', import.meta.url));
const env = await initializeTestEnvironment({
  projectId: 'demo-jdb',
  firestore: { rules: fs.readFileSync(RULES, 'utf8'), host: '127.0.0.1', port: Number(process.env.FIRESTORE_PORT || 8089) },
});
const alice = env.authenticatedContext('alice').firestore();
const bob = env.authenticatedContext('bob').firestore();
const anon = env.unauthenticatedContext().firestore();

let n = 0;
const ok = async (label, p) => { await assertSucceeds(p); n++; console.log('  autorisé  ·', label); };
const no = async (label, p) => { await assertFails(p); n++; console.log('  refusé    ·', label); };

const profile = (over = {}) => ({
  v: 1, name: 'Plan B', field: 'Histoire', year: 3, pct: 41, week: '2026-S48', weekPages: 8.5, streak: 3,
  heat: { '2026-11-24': 2, '2026-11-25': 1.5 }, notes: [{ d: '2026-11-25', t: 'Une page, mais une vraie.', p: 1 }],
  joinedAt: '2026-11-01T10:00:00.000Z', updatedAt: '2026-11-25T10:00:00.000Z', ...over,
});

console.log('\nJournal privé');
await ok('je lis et j\'écris mon journal', setDoc(doc(alice, 'users/alice/thesis/main'), { chapters: [], documentTitle: 'Secret' }));
await ok('mise à jour partielle (merge) de mon journal', setDoc(doc(alice, 'users/alice/thesis/main'), { activity: { '2026-11-25': 1 } }, { merge: true }));
await ok('je relis mon journal', getDoc(doc(alice, 'users/alice/thesis/main')));
await no('quelqu\'un d\'autre ne lit pas mon journal', getDoc(doc(bob, 'users/alice/thesis/main')));
await no('quelqu\'un d\'autre n\'écrit pas dans mon journal', setDoc(doc(bob, 'users/alice/thesis/main'), { x: 1 }, { merge: true }));
await no('sans compte : journal illisible', getDoc(doc(anon, 'users/alice/thesis/main')));
await no('sans compte : liste des journaux illisible', getDocs(collection(anon, 'users')));
await no('connecté : pas de liste des comptes', getDocs(collection(bob, 'users')));

console.log('\nFiches de la promo');
await ok('je crée ma fiche', setDoc(doc(alice, 'profiles/alice'), profile()));
await ok('je mets ma fiche à jour', setDoc(doc(alice, 'profiles/alice'), profile({ pct: 42, weekPages: 9.5 })));
await ok('fiche minimale (sans discipline ni année)', setDoc(doc(bob, 'profiles/bob'), (() => { const p = profile({ name: 'Et al.', notes: [], heat: {} }); delete p.field; delete p.year; delete p.joinedAt; delete p.v; return p; })()));
await ok('fiche sans avancement (la personne le garde pour elle)', setDoc(doc(bob, 'profiles/bob'), profile({ name: 'Et al.', week: '', pct: 0, weekPages: 0, streak: 0, heat: {}, notes: [] })));
await ok('une fiche se lit sans compte, par son lien', getDoc(doc(anon, 'profiles/alice')));
await ok('une fiche inexistante se demande sans erreur (sert à savoir si la promo est ouverte)', getDoc(doc(alice, 'profiles/personne')));
await no('sans compte : pas de liste des fiches', getDocs(collection(anon, 'profiles')));
await ok('connecté : liste des fiches, triée et limitée', getDocs(query(collection(bob, 'profiles'), orderBy('updatedAt', 'desc'), limit(100))));
await no('je ne crée pas la fiche de quelqu\'un d\'autre', setDoc(doc(bob, 'profiles/carol'), profile()));
await no('je ne modifie pas la fiche de quelqu\'un d\'autre', setDoc(doc(bob, 'profiles/alice'), profile({ name: 'Piraté' })));
await no('je ne supprime pas la fiche de quelqu\'un d\'autre', deleteDoc(doc(bob, 'profiles/alice')));
await no('sans compte : pas de création de fiche', setDoc(doc(anon, 'profiles/zed'), profile()));
await no('champ non prévu (titre de thèse, email…)', setDoc(doc(alice, 'profiles/alice'), profile({ title: 'Ma thèse', email: 'a@b.fr' })));
await no('pseudonyme trop court', setDoc(doc(alice, 'profiles/alice'), profile({ name: 'A' })));
await no('pseudonyme trop long', setDoc(doc(alice, 'profiles/alice'), profile({ name: 'x'.repeat(31) })));
await no('pseudonyme qui n\'est pas du texte', setDoc(doc(alice, 'profiles/alice'), profile({ name: 12345 })));
await no('pourcentage impossible', setDoc(doc(alice, 'profiles/alice'), profile({ pct: 250 })));
await no('pages de la semaine négatives', setDoc(doc(alice, 'profiles/alice'), profile({ weekPages: -1 })));
await no('pages de la semaine invraisemblables', setDoc(doc(alice, 'profiles/alice'), profile({ weekPages: 5000 })));
await no('discipline trop longue', setDoc(doc(alice, 'profiles/alice'), profile({ field: 'x'.repeat(31) })));
await no('note trop longue', setDoc(doc(alice, 'profiles/alice'), profile({ notes: [{ d: '2026-11-25', t: 'x'.repeat(241), p: 0 }] })));
await no('note avec un champ en trop', setDoc(doc(alice, 'profiles/alice'), profile({ notes: [{ d: '2026-11-25', t: 'ok', p: 0, html: '<b>' }] })));
await no('plus de 8 notes', setDoc(doc(alice, 'profiles/alice'), profile({ notes: Array.from({ length: 9 }, () => ({ d: '2026-11-25', t: 'ok', p: 0 })) })));
await ok('8 notes exactement', setDoc(doc(alice, 'profiles/alice'), profile({ notes: Array.from({ length: 8 }, (_, i) => ({ d: '2026-11-25', t: 'note ' + i, p: i })) })));
await no('calendrier démesuré', setDoc(doc(alice, 'profiles/alice'), profile({ heat: Object.fromEntries(Array.from({ length: 101 }, (_, i) => ['k' + i, 1])) })));
await ok('calendrier de 84 jours', setDoc(doc(alice, 'profiles/alice'), profile({ heat: Object.fromEntries(Array.from({ length: 84 }, (_, i) => ['2026-09-' + i, 1])) })));
await no('champ obligatoire manquant', setDoc(doc(alice, 'profiles/alice'), (() => { const p = profile(); delete p.updatedAt; return p; })()));
await ok('je cache mon avancement par une mise à jour partielle (mise en file sans réseau)', updateDoc(doc(alice, 'profiles/alice'), { week: '', pct: 0, weekPages: 0, streak: 0, heat: {}, updatedAt: '2026-10-01T10:00:00.000Z' }));
await no('mise à jour partielle qui casserait la fiche', updateDoc(doc(alice, 'profiles/alice'), { name: '' }));

console.log('\nEncouragements');
const cheer = { w: '2026-S48', at: '2026-11-25T10:00:00.000Z', name: 'Et al.' };
await ok('j\'encourage quelqu\'un', setDoc(doc(bob, 'profiles/alice/cheers/bob'), cheer));
await ok('je renouvelle mon encouragement la semaine suivante', setDoc(doc(bob, 'profiles/alice/cheers/bob'), { ...cheer, w: '2026-S49' }));
await no('je ne m\'encourage pas moi-même', setDoc(doc(alice, 'profiles/alice/cheers/alice'), cheer));
await no('je n\'encourage pas au nom de quelqu\'un d\'autre', setDoc(doc(bob, 'profiles/alice/cheers/carol'), cheer));
await no('encouragement avec un champ en trop', setDoc(doc(bob, 'profiles/alice/cheers/bob'), { ...cheer, message: 'spam' }));
await no('sans compte : pas d\'encouragement', setDoc(doc(anon, 'profiles/alice/cheers/zed'), cheer));
await ok('connecté : je vois les encouragements d\'une fiche', getDocs(collection(alice, 'profiles/alice/cheers')));
await no('sans compte : encouragements illisibles', getDocs(collection(anon, 'profiles/alice/cheers')));
await ok('la personne encouragée peut effacer un encouragement reçu', deleteDoc(doc(alice, 'profiles/alice/cheers/bob')));
await ok('je réencourage', setDoc(doc(bob, 'profiles/alice/cheers/bob'), cheer));
await ok('je retire mon encouragement', deleteDoc(doc(bob, 'profiles/alice/cheers/bob')));

console.log('\nSignalements');
const report = { by: 'bob', target: 'alice', name: 'Plan B', text: 'message déplacé', at: '2026-11-25T10:00:00.000Z' };
await ok('je signale un message', setDoc(doc(bob, 'reports/bob_alice_1'), report));
await no('je ne signale pas au nom de quelqu\'un d\'autre', setDoc(doc(bob, 'reports/bob_alice_2'), { ...report, by: 'alice' }));
await no('signalement démesuré', setDoc(doc(bob, 'reports/bob_alice_3'), { ...report, text: 'x'.repeat(301) }));
await no('sans compte : pas de signalement', setDoc(doc(anon, 'reports/x'), { ...report, by: 'x' }));
await no('personne ne lit les signalements depuis l\'application', getDoc(doc(bob, 'reports/bob_alice_1')));
await no('personne ne liste les signalements', getDocs(collection(alice, 'reports')));
await no('un signalement ne se modifie pas', setDoc(doc(bob, 'reports/bob_alice_1'), { ...report, text: 'autre' }));
await no('un signalement ne se supprime pas', deleteDoc(doc(bob, 'reports/bob_alice_1')));

console.log('\nExclusion (modération)');
await env.withSecurityRulesDisabled(async ctx => { const admin = ctx.firestore(); await setDoc(doc(admin, 'banned/bob'), { reason: 'test' }); await deleteDoc(doc(admin, 'profiles/bob')); });
await no('une personne exclue ne recrée pas sa fiche', setDoc(doc(bob, 'profiles/bob'), profile({ name: 'Et al.' })));
await ok('une personne exclue garde son journal privé', setDoc(doc(bob, 'users/bob/thesis/main'), { chapters: [] }));
await no('la liste d\'exclusion est illisible', getDoc(doc(bob, 'banned/bob')));
await no('la liste d\'exclusion n\'est pas modifiable', deleteDoc(doc(bob, 'banned/bob')));
await ok('les autres ne sont pas concernés', setDoc(doc(alice, 'profiles/alice'), profile()));

console.log('\nTout le reste est fermé');
await no('collection inconnue : lecture', getDoc(doc(alice, 'autre/chose')));
await no('collection inconnue : écriture', setDoc(doc(alice, 'autre/chose'), { a: 1 }));
await no('sous-collection inconnue d\'une fiche', setDoc(doc(alice, 'profiles/alice/secrets/x'), { a: 1 }));

// ══════════════════════════════════════════════════════════════════════
//  Le fil de la promo (version 6) : publications, réactions, réponses,
//  abonnements, rythme, modération
// ══════════════════════════════════════════════════════════════════════
const carol = env.authenticatedContext('carol').firestore();
const dave = env.authenticatedContext('dave').firestore();
const erin = env.authenticatedContext('erin').firestore();   // modératrice
const frank = env.authenticatedContext('frank').firestore();
const zoe = env.authenticatedContext('zoe').firestore();     // connectée, sans fiche
const admin = async fn => { let out; await env.withSecurityRulesDisabled(async ctx => { out = await fn(ctx.firestore()); }); return out; };
const rand = () => Math.random().toString(36).slice(2, 10).padEnd(8, '0');
const postId = (ms = Date.now()) => String(9999999999999 - ms).padStart(13, '0') + '-' + rand();
const replyId = (ms = Date.now()) => String(ms).padStart(13, '0') + '-' + rand();
const dayNo = () => Math.floor(Date.now() / 86400000);
const zero = Timestamp.fromMillis(0);
const NAMES = { carol: 'Page Blanche', dave: 'Ibid.', erin: 'Erratum', frank: 'Sic' };
const KINDS = { carol: 'memoire', dave: 'these', erin: 'livre', frank: 'rapport' };
const member = (who, over = {}) => profile({ v: 2, name: NAMES[who], notes: [], kind: KINDS[who], bio: 'J\'écris, donc je suis en retard.', cg: 1, ...over });

/** Le compteur de rythme après un pas : ce que l'application écrit en même temps qu'une publication ou une réponse. */
async function nextRate(db, who, step, id) {
  const snap = await admin(a => getDoc(doc(a, `profiles/${who}/meta/rate`)));
  const o = snap.exists() ? snap.data() : {};
  const fresh = o.d !== dayNo();
  const base = { d: dayNo(), pn: fresh ? 0 : o.pn || 0, pa: o.pa || zero, lp: o.lp || '', cn: fresh ? 0 : o.cn || 0, ca: o.ca || zero, lc: o.lc || '' };
  return step === 'post' ? { ...base, pn: base.pn + 1, pa: serverTimestamp(), lp: id } : { ...base, cn: base.cn + 1, ca: serverTimestamp(), lc: id };
}
const postData = (who, over = {}) => ({ v: 1, uid: who, name: NAMES[who], kind: KINDS[who], tag: 'victoire', t: 'Trois pages aujourd\'hui.', at: serverTimestamp(), r: {}, nc: 0, ...over });
/** Publier comme le fait l'application : la publication et le compteur de rythme, dans le même envoi. */
async function publish(db, who, over = {}, { id = postId(), rate } = {}) {
  const b = writeBatch(db);
  b.set(doc(db, 'posts', id), postData(who, over));
  b.set(doc(db, `profiles/${who}/meta/rate`), rate || await nextRate(db, who, 'post', id));
  await b.commit();
  return id;
}
/** Répondre : la réponse, le compteur de la publication et le compteur de rythme, dans le même envoi. */
async function reply(db, who, post, over = {}, { cid = replyId(), count = true, rate = true, nc } = {}) {
  const b = writeBatch(db);
  b.set(doc(db, `posts/${post}/comments/${cid}`), { uid: who, name: NAMES[who], t: 'Bravo, vraiment.', at: serverTimestamp(), ...over });
  if (count) b.update(doc(db, 'posts', post), { nc: nc ?? increment(1), lc: cid });
  if (rate) b.set(doc(db, `profiles/${who}/meta/rate`), await nextRate(db, who, 'reply', `${post}/${cid}`));
  await b.commit();
  return cid;
}
/** Le temps passe : on recule l'heure du dernier pas (sinon il faudrait attendre 30 secondes entre deux tests). */
const later = who => admin(a => updateDoc(doc(a, `profiles/${who}/meta/rate`), { pa: Timestamp.fromMillis(Date.now() - 60000), ca: Timestamp.fromMillis(Date.now() - 60000) }));

console.log('\nFiches (version 6) : type d\'écrit, présentation, charte');
await admin(a => setDoc(doc(a, 'admins/erin'), {}));
await ok('fiche avec type d\'écrit, présentation et charte acceptée', setDoc(doc(carol, 'profiles/carol'), member('carol')));
for (const who of ['dave', 'erin', 'frank']) await assertSucceeds(setDoc(doc(env.authenticatedContext(who).firestore(), `profiles/${who}`), member(who)));
await no('type d\'écrit inconnu', setDoc(doc(carol, 'profiles/carol'), member('carol', { kind: 'poeme' })));
await no('présentation trop longue', setDoc(doc(carol, 'profiles/carol'), member('carol', { bio: 'x'.repeat(161) })));
await no('charte : seule la valeur 1 est admise', setDoc(doc(carol, 'profiles/carol'), member('carol', { cg: 2 })));
await no('charte : pas de valeur approximative', setDoc(doc(carol, 'profiles/carol'), member('carol', { cg: true })));
await ok('une fiche d\'avant la version 6 reste valable (site pas encore mis à jour sur un appareil)', setDoc(doc(alice, 'profiles/alice'), profile()));

console.log('\nPublier');
const p1 = await publish(carol, 'carol');
n++; console.log('  autorisé  · je publie (la publication et son compteur de rythme partent ensemble)');
assert.equal((await getDoc(doc(dave, 'posts', p1))).data().t, 'Trois pages aujourd\'hui.');
assert.ok((await getDoc(doc(dave, 'posts', p1))).data().at instanceof Timestamp, 'heure du serveur');
await no('publication sans compteur de rythme', setDoc(doc(dave, 'posts', postId()), postData('dave')));
await no('sans fiche : pas de publication', publish(zoe, 'zoe', { name: 'Zoé', kind: 'these' }));
await no('fiche sans charte acceptée (d\'avant la version 6) : pas de publication', publish(alice, 'alice', { name: 'Plan B', kind: 'these' }));
await no('personne exclue : pas de publication', publish(bob, 'bob', { name: 'Et al.', kind: 'these' }));
await no('sans compte : pas de publication', setDoc(doc(anon, 'posts', postId()), postData('carol')));
await no('pas sous le nom de quelqu\'un d\'autre', publish(dave, 'dave', { name: 'Page Blanche' }));
await no('pas dans la salle d\'un autre type d\'écrit', publish(dave, 'dave', { kind: 'livre' }));
await no('pas au nom d\'un autre compte', publish(dave, 'dave', { uid: 'carol' }));
await no('texte vide', publish(dave, 'dave', { t: '' }));
await no('texte trop long', publish(dave, 'dave', { t: 'x'.repeat(601) }));
await no('étiquette inconnue', publish(dave, 'dave', { tag: 'pub' }));
await no('champ non prévu (lien, image…)', publish(dave, 'dave', { url: 'https://exemple.org' }));
await no('réactions pré-remplies', publish(dave, 'dave', { r: { carol: 'b' } }));
await no('compteur de réponses pré-rempli', publish(dave, 'dave', { nc: 12 }));
await no('heure choisie par l\'appareil (pas celle du serveur)', publish(dave, 'dave', { at: Timestamp.fromMillis(Date.now() + 86400000 * 365) }));
await no('identifiant libre', publish(dave, 'dave', {}, { id: 'ma-publication' }));
await no('identifiant antidaté pour rester en tête du fil', publish(dave, 'dave', {}, { id: postId(Date.now() + 86400000 * 30) }));
await no('identifiant d\'il y a un mois', publish(dave, 'dave', {}, { id: postId(Date.now() - 86400000 * 30) }));
await no('avancée jointe : champ non prévu', publish(dave, 'dave', { st: { pct: 40, title: 'Ma thèse' } }));
await no('avancée jointe : pourcentage impossible', publish(dave, 'dave', { st: { pct: 140 } }));
const p2 = await publish(dave, 'dave', { tag: 'seance', st: { pct: 40, p: 3.5, streak: 6 } });
n++; console.log('  autorisé  · je publie une séance avec mon avancée (pourcentage, pages, série)');
assert.equal((await getDoc(doc(carol, 'posts', p2))).data().st.p, 3.5);

console.log('\nRythme des publications');
await no('deux publications coup sur coup (moins de 30 secondes)', publish(carol, 'carol'));
await later('carol');
const p3 = await publish(carol, 'carol', { tag: 'question', t: 'Combien de pages pour une introduction ?' });
n++; console.log('  autorisé  · une nouvelle publication une fois le délai passé');
await later('carol');
{
  const a = postId(), b2 = postId();
  const batch = writeBatch(carol);
  batch.set(doc(carol, 'posts', a), postData('carol'));
  batch.set(doc(carol, 'posts', b2), postData('carol'));
  batch.set(doc(carol, 'profiles/carol/meta/rate'), await nextRate(carol, 'carol', 'post', a));
  await no('deux publications pour un seul pas de compteur', batch.commit());
}
await no('compteur remis à zéro à la main', setDoc(doc(carol, 'profiles/carol/meta/rate'), { d: dayNo(), pn: 0, pa: zero, lp: '', cn: 0, ca: zero, lc: '' }));
await no('compteur effacé le jour même', deleteDoc(doc(carol, 'profiles/carol/meta/rate')));
await no('compteur de quelqu\'un d\'autre : illisible', getDoc(doc(dave, 'profiles/carol/meta/rate')));
await ok('je lis mon compteur', getDoc(doc(carol, 'profiles/carol/meta/rate')));
await no('compteur avancé sans publication : la date ment', setDoc(doc(carol, 'profiles/carol/meta/rate'), { ...(await nextRate(carol, 'carol', 'post', 'x')), d: dayNo() + 1 }));
await admin(a => updateDoc(doc(a, 'profiles/carol/meta/rate'), { pn: 20, pa: Timestamp.fromMillis(Date.now() - 60000) }));
await no('21e publication de la journée', publish(carol, 'carol'));
await admin(a => updateDoc(doc(a, 'profiles/carol/meta/rate'), { d: dayNo() - 1 }));
const p4 = await publish(carol, 'carol', { tag: '', t: 'Nouveau jour, nouveau compteur.' });
n++; console.log('  autorisé  · le lendemain, le compteur repart');
assert.equal((await getDoc(doc(carol, 'profiles/carol/meta/rate'))).data().pn, 1);

console.log('\nLire le fil');
await ok('connecté : je lis une publication', getDoc(doc(zoe, 'posts', p1)));
await ok('connecté : le fil, les plus récentes d\'abord, sans tri à demander', getDocs(query(collection(zoe, 'posts'), limit(30))));
{
  const snap = await getDocs(query(collection(zoe, 'posts'), limit(30)));
  assert.deepEqual(snap.docs.map(d => d.id), [p4, p3, p2, p1], 'les identifiants à rebours rangent le fil du plus récent au plus ancien');
  const mem = await getDocs(query(collection(zoe, 'posts'), where('kind', '==', 'memoire'), limit(30)));
  assert.deepEqual(mem.docs.map(d => d.id), [p4, p3, p1], 'une salle : le même ordre, sans index');
  const by = await getDocs(query(collection(zoe, 'posts'), where('uid', 'in', ['dave', 'frank']), limit(30)));
  assert.deepEqual(by.docs.map(d => d.id), [p2], 'abonnements : les publications de plusieurs personnes');
}
await ok('les publications d\'une personne', getDocs(query(collection(dave, 'posts'), where('uid', '==', 'carol'), limit(20))));
await no('sans compte : fil illisible', getDocs(query(collection(anon, 'posts'), limit(30))));
await no('sans compte : publication illisible', getDoc(doc(anon, 'posts', p1)));
await no('fil sans limite (aspiration)', getDocs(collection(zoe, 'posts')));
await no('fil par pages de 500', getDocs(query(collection(zoe, 'posts'), limit(500))));

console.log('\nRéagir');
const mine = who => new FieldPath('r', who);
await ok('je réagis (Bravo)', updateDoc(doc(dave, 'posts', p1), mine('dave'), 'b'));
await ok('je change de réaction (Courage)', updateDoc(doc(dave, 'posts', p1), mine('dave'), 'c'));
await ok('une autre personne réagit aussi', updateDoc(doc(erin, 'posts', p1), mine('erin'), 'm'));
assert.deepEqual((await getDoc(doc(carol, 'posts', p1))).data().r, { dave: 'c', erin: 'm' });
await ok('je retire ma réaction', updateDoc(doc(dave, 'posts', p1), mine('dave'), deleteField()));
// Deux réponses arrivent en même temps : chacune avance le compteur d'un cran, aucune n'est refusée
{
  await admin(a => updateDoc(doc(a, 'profiles/erin/meta/rate'), { ca: zero }).catch(() => {}));
  const [x, y] = await Promise.allSettled([reply(dave, 'dave', p2, { t: 'En même temps.' }), reply(erin, 'erin', p2, { t: 'Moi aussi.' })]);
  assert.equal(x.status, 'fulfilled', String(x.reason)); assert.equal(y.status, 'fulfilled', String(y.reason));
  assert.equal((await getDoc(doc(carol, 'posts', p2))).data().nc, 2, 'deux réponses simultanées, compteur à 2');
  n++; console.log('  autorisé  · deux réponses simultanées avancent le compteur chacune d\'un cran');
  await later('dave'); await later('erin');
}
await ok('je réagis à ma propre publication', updateDoc(doc(carol, 'posts', p1), mine('carol'), 'm'));
await no('pas de réaction au nom de quelqu\'un d\'autre', updateDoc(doc(dave, 'posts', p1), mine('frank'), 'b'));
await no('je ne retire pas la réaction de quelqu\'un d\'autre', updateDoc(doc(dave, 'posts', p1), mine('erin'), deleteField()));
await no('réaction inconnue', updateDoc(doc(dave, 'posts', p1), mine('dave'), 'haine'));
await no('pas de texte modifié sous couvert de réaction', updateDoc(doc(dave, 'posts', p1), { 'r.dave': 'b', t: 'Piraté' }));
await no('on ne réécrit pas une publication, même la sienne', updateDoc(doc(carol, 'posts', p1), { t: 'Finalement, dix pages.' }));
await no('on ne change pas l\'auteur', updateDoc(doc(carol, 'posts', p1), { uid: 'dave' }));
await no('sans fiche : pas de réaction', updateDoc(doc(zoe, 'posts', p1), mine('zoe'), 'b'));
await no('personne exclue : pas de réaction', updateDoc(doc(bob, 'posts', p1), mine('bob'), 'b'));
// Après un départ (fiche supprimée) ou une exclusion, on peut encore retirer sa réaction : rien ne reste derrière soi
await admin(a => updateDoc(doc(a, 'posts', p1), { 'r.bob': 'b', 'r.zoe': 'c' }));
await ok('exclu·e : je retire quand même ma réaction', updateDoc(doc(bob, 'posts', p1), mine('bob'), deleteField()));
await ok('sans fiche : je retire quand même ma réaction', updateDoc(doc(zoe, 'posts', p1), mine('zoe'), deleteField()));
await no('sans fiche : mais je n\'en change pas', updateDoc(doc(zoe, 'posts', p3), mine('zoe'), 'm'));
await no('sans compte : pas de réaction', updateDoc(doc(anon, 'posts', p1), { 'r.x': 'b' }));

console.log('\nRépondre');
const c1 = await reply(dave, 'dave', p1);
n++; console.log('  autorisé  · je réponds (la réponse, le compteur de la publication et mon rythme partent ensemble)');
assert.equal((await getDoc(doc(carol, 'posts', p1))).data().nc, 1);
await no('deux réponses coup sur coup (moins de 5 secondes)', reply(dave, 'dave', p1));
await later('dave');
await no('réponse sans mise à jour du compteur', reply(dave, 'dave', p1, {}, { count: false }));
await no('réponse sans compteur de rythme', reply(dave, 'dave', p1, {}, { rate: false }));
await no('compteur gonflé (+2 pour une réponse)', reply(dave, 'dave', p1, {}, { nc: increment(2) }));
await no('compteur avancé sans réponse', updateDoc(doc(dave, 'posts', p1), { nc: 2, lc: replyId() }));
await no('compteur remis à zéro', updateDoc(doc(carol, 'posts', p1), { nc: 0, lc: c1 }));
await no('réponse sous un autre nom', reply(dave, 'dave', p1, { name: 'Erratum' }));
await no('réponse trop longue', reply(dave, 'dave', p1, { t: 'x'.repeat(401) }));
await no('réponse vide', reply(dave, 'dave', p1, { t: '' }));
await no('réponse avec un champ en trop', reply(dave, 'dave', p1, { html: '<b>' }));
await no('réponse à l\'heure de l\'appareil', reply(dave, 'dave', p1, { at: Timestamp.fromMillis(1) }));
await no('identifiant de réponse libre', reply(dave, 'dave', p1, {}, { cid: 'premier' }));
await no('identifiant de réponse antidaté', reply(dave, 'dave', p1, {}, { cid: replyId(Date.now() - 86400000 * 30) }));
await no('sans fiche : pas de réponse', reply(zoe, 'zoe', p1, { name: 'Zoé' }));
await no('personne exclue : pas de réponse', reply(bob, 'bob', p1, { name: 'Et al.' }));
await no('réponse à une publication qui n\'existe pas', reply(dave, 'dave', postId()));
{
  const a = replyId(), b2 = replyId();
  const batch = writeBatch(dave);
  for (const cid of [a, b2]) batch.set(doc(dave, `posts/${p1}/comments/${cid}`), { uid: 'dave', name: NAMES.dave, t: 'Encore.', at: serverTimestamp() });
  batch.update(doc(dave, 'posts', p1), { nc: 2, lc: a });
  batch.set(doc(dave, 'profiles/dave/meta/rate'), await nextRate(dave, 'dave', 'reply', `${p1}/${a}`));
  await no('deux réponses pour un seul pas de compteur', batch.commit());
}
const c2 = await reply(erin, 'erin', p1, { t: 'Le plus dur est fait.' });
const c3 = await reply(frank, 'frank', p1, { t: 'Je prends la suite.' });
n += 2; console.log('  autorisé  · d\'autres personnes répondent');
assert.equal((await getDoc(doc(carol, 'posts', p1))).data().nc, 3);
// Cent réponses au plus par publication
await admin(a => updateDoc(doc(a, 'posts', p3), { nc: 100 }));
await later('dave');
await no('101e réponse à une publication', reply(dave, 'dave', p3));
await admin(a => updateDoc(doc(a, 'posts', p3), { nc: 0 }));
await ok('connecté : je lis les réponses', getDocs(query(collection(zoe, `posts/${p1}/comments`), limit(100))));
assert.deepEqual((await getDocs(query(collection(zoe, `posts/${p1}/comments`), limit(100)))).docs.map(d => d.id), [c1, c2, c3], 'les réponses se lisent dans l\'ordre où elles ont été écrites');
await no('sans compte : réponses illisibles', getDocs(query(collection(anon, `posts/${p1}/comments`), limit(100))));
await no('réponses sans limite', getDocs(collection(zoe, `posts/${p1}/comments`)));

console.log('\nSupprimer une réponse, une publication');
const dropReply = (db, post, cid, { count = true } = {}) => (async () => {
  const b = writeBatch(db);
  b.delete(doc(db, `posts/${post}/comments/${cid}`));
  if (count) b.update(doc(db, 'posts', post), { nc: increment(-1), lc: cid });
  return b.commit();
})();
await no('je ne supprime pas la réponse de quelqu\'un d\'autre', dropReply(frank, p1, c1));
await no('suppression sans faire reculer le compteur', dropReply(dave, p1, c1, { count: false }));
await no('compteur qui recule sans suppression', updateDoc(doc(dave, 'posts', p1), { nc: 2, lc: c1 }));
await ok('je supprime ma réponse (le compteur recule)', dropReply(dave, p1, c1));
assert.equal((await getDoc(doc(carol, 'posts', p1))).data().nc, 2);
await ok('l\'auteur·e de la publication retire une réponse reçue', dropReply(carol, p1, c3));
await no('je ne supprime pas la publication de quelqu\'un d\'autre', deleteDoc(doc(dave, 'posts', p1)));
await no('sans compte : pas de suppression', deleteDoc(doc(anon, 'posts', p1)));
{
  const b = writeBatch(carol);
  b.delete(doc(carol, `posts/${p1}/comments/${c2}`));
  b.delete(doc(carol, 'posts', p1));
  await ok('je supprime ma publication, ses réponses partent avec', b.commit());
  assert.equal((await getDoc(doc(dave, 'posts', p1))).exists(), false);
  assert.equal((await getDocs(query(collection(dave, `posts/${p1}/comments`), limit(10)))).size, 0);
}
// Une réponse restée orpheline (publication supprimée sans elle) : son auteur·e peut encore la retirer
await admin(a => setDoc(doc(a, 'posts/0000000000000-orphelin/comments/1700000000000-aaaaaaaa'), { uid: 'dave', name: 'Ibid.', t: 'Seule.', at: Timestamp.now() }));
await no('réponse orpheline : pas par quelqu\'un d\'autre', deleteDoc(doc(frank, 'posts/0000000000000-orphelin/comments/1700000000000-aaaaaaaa')));
await ok('réponse orpheline : son auteur·e la retire', deleteDoc(doc(dave, 'posts/0000000000000-orphelin/comments/1700000000000-aaaaaaaa')));

console.log('\nAbonnements');
const follow = { at: '2026-12-23T10:00:00.000Z', name: 'Ibid.' };
await ok('je m\'abonne à quelqu\'un', setDoc(doc(dave, 'profiles/carol/followers/dave'), follow));
await no('je ne m\'abonne pas à moi-même', setDoc(doc(dave, 'profiles/dave/followers/dave'), follow));
await no('pas d\'abonnement au nom de quelqu\'un d\'autre', setDoc(doc(dave, 'profiles/carol/followers/frank'), follow));
await no('abonnement avec un champ en trop', setDoc(doc(dave, 'profiles/carol/followers/dave'), { ...follow, message: 'spam' }));
await no('sans fiche : pas d\'abonnement', setDoc(doc(zoe, 'profiles/carol/followers/zoe'), follow));
await no('personne exclue : pas d\'abonnement', setDoc(doc(bob, 'profiles/carol/followers/bob'), follow));
await ok('connecté : je compte les abonné·es d\'une fiche', getCountFromServer(collection(erin, 'profiles/carol/followers')));
assert.equal((await getCountFromServer(collection(erin, 'profiles/carol/followers'))).data().count, 1);
await no('sans compte : abonné·es illisibles', getDocs(collection(anon, 'profiles/carol/followers')));
await no('je ne retire pas l\'abonnement de quelqu\'un d\'autre', deleteDoc(doc(frank, 'profiles/carol/followers/dave')));
await ok('la personne suivie retire un·e abonné·e', deleteDoc(doc(carol, 'profiles/carol/followers/dave')));
await ok('je me réabonne', setDoc(doc(dave, 'profiles/carol/followers/dave'), follow));
await ok('je me désabonne', deleteDoc(doc(dave, 'profiles/carol/followers/dave')));

console.log('\nSignalements et modération');
const rep2 = { by: 'dave', target: 'carol', name: 'Page Blanche', text: 'Nouveau jour, nouveau compteur.', at: '2026-12-23T10:00:00.000Z', post: p4, why: 'Publicité' };
await ok('je signale une publication, avec la raison', setDoc(doc(dave, 'reports/dave_carol_10'), rep2));
await ok('je signale une réponse', setDoc(doc(dave, 'reports/dave_carol_11'), { ...rep2, c: c2 }));
await no('raison démesurée', setDoc(doc(dave, 'reports/dave_carol_12'), { ...rep2, why: 'x'.repeat(301) }));
await no('signalement avec un champ non prévu', setDoc(doc(dave, 'reports/dave_carol_13'), { ...rep2, ip: '1.2.3.4' }));
await no('un membre ne lit pas les signalements', getDocs(query(collection(dave, 'reports'), limit(50))));
await ok('la modération lit les signalements', getDocs(query(collection(erin, 'reports'), limit(50))));
await no('même la modération : pas de lecture sans limite', getDocs(collection(erin, 'reports')));
await ok('la modération classe un signalement', deleteDoc(doc(erin, 'reports/dave_carol_11')));
await ok('je sais si je fais partie de la modération', getDoc(doc(erin, 'admins/erin')));
assert.equal((await getDoc(doc(carol, 'admins/carol'))).exists(), false);
await no('je ne regarde pas qui d\'autre modère', getDoc(doc(carol, 'admins/erin')));
await no('personne ne liste la modération', getDocs(collection(erin, 'admins')));
await no('on ne se nomme pas modérateur·rice', setDoc(doc(carol, 'admins/carol'), {}));
await no('même la modération ne nomme personne depuis l\'application', setDoc(doc(erin, 'admins/dave'), {}));
await later('frank');
const pf = await publish(frank, 'frank', { t: 'Achetez mes pilules.' });
await ok('la modération supprime une publication', deleteDoc(doc(erin, 'posts', pf)));
await later('frank');
const pf2 = await publish(frank, 'frank', { t: 'Encore des pilules.' });
await later('frank');
const cf = await reply(frank, 'frank', p4, { t: 'Pilules !' });
await ok('la modération supprime une réponse (le compteur recule)', dropReply(erin, p4, cf));
await no('un membre n\'exclut personne', setDoc(doc(carol, 'banned/frank'), { by: 'carol', at: '2026-12-23', why: 'spam' }));
await no('la modération ne s\'exclut pas elle-même', setDoc(doc(erin, 'banned/erin'), { by: 'erin', at: '2026-12-23', why: '' }));
await no('exclusion signée d\'un autre nom', setDoc(doc(erin, 'banned/frank'), { by: 'carol', at: '2026-12-23', why: 'spam' }));
await ok('la modération exclut quelqu\'un', setDoc(doc(erin, 'banned/frank'), { by: 'erin', at: '2026-12-23T10:00:00.000Z', why: 'Publicité répétée' }));
await later('frank');
await no('exclu·e : plus de publication', publish(frank, 'frank'));
await no('exclu·e : plus de réaction', updateDoc(doc(frank, 'posts', p4), mine('frank'), 'b'));
await no('exclu·e : fiche figée', setDoc(doc(frank, 'profiles/frank'), member('frank', { name: 'Autre Nom' })));
await ok('exclu·e : le journal privé reste accessible', setDoc(doc(frank, 'users/frank/thesis/main'), { chapters: [] }));
await ok('exclu·e : peut encore supprimer sa fiche et ses publications', deleteDoc(doc(frank, 'posts', pf2)));
await ok('la modération supprime la fiche d\'une personne exclue', deleteDoc(doc(erin, 'profiles/frank')));
await no('un membre ne supprime pas la fiche d\'un autre', deleteDoc(doc(carol, 'profiles/dave')));
await ok('la modération consulte la liste des exclusions', getDocs(query(collection(erin, 'banned'), limit(50))));
await no('un membre ne consulte pas les exclusions', getDoc(doc(carol, 'banned/frank')));
await ok('la modération réintègre quelqu\'un', deleteDoc(doc(erin, 'banned/frank')));
await ok('la modération efface un compteur de rythme resté après un départ', deleteDoc(doc(erin, 'profiles/frank/meta/rate')));
await no('un membre n\'efface pas le compteur d\'un autre', deleteDoc(doc(dave, 'profiles/carol/meta/rate')));

console.log('\nQuitter la promo');
await ok('je supprime ma fiche', deleteDoc(doc(alice, 'profiles/alice')));
assert.equal((await getDoc(doc(anon, 'profiles/alice'))).exists(), false);

// Si les tests de bout en bout ont tourné avant (node tests/e2e.cjs), on rejoue ici, face aux vraies
// règles, les écritures que l'application a réellement faites dans la promo.
const WRITES = fileURLToPath(new URL('./.tmp/promo-writes.json', import.meta.url));
if (fs.existsSync(WRITES)) {
  console.log('\nÉcritures réelles de l\'application (relevées par tests/e2e.cjs)');
  const app = env.authenticatedContext('u_promo').firestore();
  for (const w of JSON.parse(fs.readFileSync(WRITES, 'utf8'))) {
    await ok((w.deleted ? 'suppression ' : 'écriture ') + w.path, w.deleted ? deleteDoc(doc(app, w.path)) : setDoc(doc(app, w.path), w.data, w.merge ? { merge: true } : undefined));
  }
}

await env.cleanup();
console.log(`\n${n} vérifications : les règles se comportent comme prévu.`);
