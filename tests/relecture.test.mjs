// La relecture (relecture.js, relecture-fr.js, emprunts.js) : des calculs seuls, sur des textes écrits pour ces essais.
// Aucune donnée réelle, rien n'est envoyé nulle part. La recherche en ligne a ses essais : plagiat.test.mjs.
import assert from 'node:assert/strict';
import * as R from '../relecture.js';
import { RULES } from '../relecture-fr.js';
import { schema } from '../schema.js';

const t = (text, ...marks) => schema.text(text, marks.map(m => schema.marks[m].create()));
const p = (...kids) => schema.nodes.paragraph.create(null, kids.map(k => (typeof k === 'string' ? t(k) : k)));
const h = (text, level = 1) => schema.nodes.heading.create({ level }, t(text));
const note = text => schema.nodes.footnote.create(null, t(text));
const cite = text => schema.nodes.citation.create({ csl: { citationItems: [{ id: 'x', itemData: { id: 'x', title: 'Essai' } }] } }, t(text));
const doc = (...kids) => schema.nodes.doc.create(null, kids);
const line = text => [{ pos: 0, text, kind: 'p' }];
/** Les mots soulignés par une remarque, retrouvés à leur place dans le document lui-même (¤ : une note, une citation). */
const marked = (d, blocks, r) => r.marks.map(([i, a, b]) => {
  const s = blocks[i].text.slice(a, b);
  if (!s.includes('\ufffc')) assert.equal(d.textBetween(blocks[i].pos + 1 + a, blocks[i].pos + 1 + b), s);
  return s.replace(/\ufffc+/g, '¤');
});
const read = (d, more) => { const blocks = R.blocksOf(d); return R.remarksOf(blocks, more).map(r => [r.title, ...marked(d, blocks, r)]); };

// Du texte sans rien à signaler, pour donner sa longueur à un passage : des faits, des noms
const PLAIN = 'Le registre de 1743 donne trois noms, dont celui de Marie Vasseur. Elle vend des grains rue Haute, puis du sel. Son frère tient les comptes jusqu\'en mars. ';
const FILL = PLAIN.repeat(3).trim();

// ── Les phrases ──────────────────────────────────────────────────
{
  const cut = s => R.sentencesOf(s).map(([a, b]) => s.slice(a, b));
  assert.deepEqual(cut('Une phrase. Une autre ! Et la troisième ? Oui…'), ['Une phrase.', 'Une autre !', 'Et la troisième ?', 'Oui…']);
  assert.deepEqual(cut('Selon M. Dupont, cf. p. 12, J.-C. Martin et A. Weber écrivent. Puis rien.'), ['Selon M. Dupont, cf. p. 12, J.-C. Martin et A. Weber écrivent.', 'Puis rien.']);
  assert.deepEqual(cut('Il dit : « Venez. » Elle vient. Vers 3.5 Paris'), ['Il dit : « Venez. »', 'Elle vient.', 'Vers 3.5 Paris']);
  assert.deepEqual(cut('Un point.\ufffc Un autre. \ufffc La suite.'), ['Un point.\ufffc', 'Un autre.', '\ufffc La suite.'], 'l\'appel de note reste avec sa phrase');
  assert.deepEqual(cut('sans majuscule. ici non plus'), ['sans majuscule. ici non plus']);
  assert.deepEqual(cut('Une ligne\nune autre'), ['Une ligne', 'une autre'], 'un saut de ligne coupe toujours');
  assert.deepEqual(cut('…'), []);
  assert.equal(R.countOf('Aujourd\'hui, vingt-deux élèves'), 4);
}

// ── Les règles ───────────────────────────────────────────────────
{
  assert.equal(RULES.length, 12);
  for (const r of RULES) {
    assert.ok(r.few && ((r.alone || []).length === 0 || (r.name && r.why && r.tip)), r.id);
    for (const s of [r.name, r.why, r.tip, r.few].filter(Boolean)) {
      assert.ok(!/[–—]| - /.test(s), `${r.id} : pas de tiret dans « ${s} »`);
      assert.ok(!/\bIA\b|intelligence|robot|machine|humain|détect|%|faute|erreur|mauvais/i.test(s), `${r.id} : « ${s} » ne dit pas qui a écrit, et ne reproche rien`);
      assert.ok(s.length < 80, `${r.id} : « ${s} » tient en une ligne`);
    }
  }
  const says = (s, all = false) => R.study(s).flatMap(l => l.hits).filter(x => all || x.alone).map(x => `${x.rule.id} : ${s.slice(x.a, x.b)}`);
  // Une par famille, avec les signes que pose l'éditeur : apostrophe courbe, espace insécable, majuscule
  assert.deepEqual(says('Bonjour [votre nom], voici le texte.'), ['reste-de-chatbot : [votre nom]']);
  assert.deepEqual(says('L’école joue ainsi un rôle crucial ici.'), ['importance-annoncee : joue ainsi un rôle crucial']);
  assert.deepEqual(says('La loi change, renforçant ainsi la cohésion du groupe.'), ['fin-de-phrase-ajoutee : renforçant ainsi la cohésion du groupe']);
  assert.deepEqual(says('Elle S’impose comme une évidence.'), ['verbe-de-parade : S’impose comme']);
  assert.deepEqual(says('DANS UN MONDE OÙ tout change'), ['entree-passe-partout : DANS UN MONDE OÙ']);
  assert.deepEqual(says('C’est bien plus qu’une ville.'), ['fausse-opposition : bien plus qu’une']);
  assert.deepEqual(says('Il est important de noter que la porte ferme.'), ['consigne-impersonnelle : Il est important de noter']);
  assert.deepEqual(says('En résumé, la porte ferme.'), ['conclusion-toute-prete : En résumé']);
  assert.deepEqual(says('Un quartier vibrant.'), ['ton-de-brochure : vibrant']);
  assert.deepEqual(says('Certains y voient un signe.'), ['qui-le-dit : Certains y voient']);
  assert.deepEqual(says('Il change durablement.'), ['mots-a-tout-faire : durablement']);
  assert.deepEqual(says('Des grains, du sel et des étoffes de laine.', true), ['trois-par-trois : Des grains, du sel et des']);
  // Les mots sont entiers, et ce qui a un autre sens reste tranquille
  assert.deepEqual(says('Une subtilité, un temps indéfini, une opportuniste, des perspectivistes.', true), []);
  assert.deepEqual(says('L’empreinte carbone du village.', true), []);
  assert.deepEqual(says('Une corde vibrante, une plaque vibrant à 50 hertz, une actrice qui incarne ce rôle : on navigue entre les pages.', true), []);
  assert.deepEqual(says('Un vibrant hommage, qui incarne un choix. Il faut naviguer dans cette incertitude.'), ['ton-de-brochure : vibrant', 'verbe-de-parade : incarne', 'verbe-de-parade : naviguer dans cette']);
  assert.deepEqual(says('Elle répond, assurant que la porte est fermée.', true), []);
  assert.deepEqual(says('Il ouvre la porte, permettant à chacun de sortir tout en offrant de l’air.'), []);
}

// ── Les remarques : une rare seule, une courante jamais, deux familles, trois ─────
{
  const remarks = (s, more) => R.remarksOf(line(s), more).map(r => [r.title, ...r.marks.map(([, a, b]) => s.slice(a, b))]);
  assert.deepEqual(remarks(`${FILL} Il a un visage fascinant.`), [['Mot qui vante', 'fascinant']]);
  assert.deepEqual(remarks(`${FILL} De nos jours, la rue est calme.`), [], 'une formule courante ne se signale jamais seule');
  assert.deepEqual(remarks(`De nos jours, la rue est calme. ${FILL} C'est un tournant décisif.`), [['Un décor très général et une importance annoncée', 'De nos jours', 'tournant décisif']]);
  const three = `De nos jours, la rue est calme. ${FILL} C'est un tournant décisif, loin d'être le premier.`;
  const [r] = R.remarksOf(line(three));
  assert.equal(r.title, 'Un décor très général, une importance annoncée et un détour par le contraire');
  assert.match(r.why, /très passe-partout/);
  assert.deepEqual([r.kind, r.from, r.to], ['style', [0, 0], [0, three.length]]);
  // Il en faut deux ou trois pour certaines familles
  assert.deepEqual(remarks(`De nos jours, la porte demeure fermée. ${FILL}`), []);
  assert.equal(remarks(`De nos jours, la porte demeure fermée et renforce la peur. ${FILL}`).length, 1);
  // Dans un texte de quelques lignes, rien ne s'accumule vraiment
  assert.deepEqual(remarks('De nos jours, la rue est calme. C\'est un tournant décisif.'), []);
  // Un reste de copier-coller se montre à part, même dans un passage à relire
  assert.deepEqual(remarks(`De nos jours, [votre nom] range. ${FILL} C'est un tournant décisif.`).map(x => x[0]), ['Un décor très général et une importance annoncée', 'Reste de copier-coller']);
  // Une source, et « de nombreuses études » n'est plus une source sans nom
  assert.equal(remarks(`De nos jours, de nombreuses études le disent. ${FILL}`).length, 1);
  assert.equal(remarks(`De nos jours, de nombreuses études le disent (Vasseur, 2019). ${FILL}`).length, 0);

  // « Je garde » : ces phrases-là ne comptent plus, même déplacées ; retouchées, elles comptent de nouveau
  const kept = new Set(r.keep);
  assert.ok(r.keep.length === 2 && r.keep.every(n => Number.isInteger(n)), 'des nombres, pas de texte');
  assert.deepEqual(remarks(three, { kept }), []);
  assert.deepEqual(remarks(`Une phrase de plus au début. ${three}`, { kept }), []);
  assert.deepEqual(remarks(three.replace('le premier', 'le dernier'), { kept }).length, 1);
  // « Ne plus signaler » : l'expression, avec ses autres formes ; les autres restent
  const muted = R.mutedKeys(['importance-annoncee tournant décisif']);
  assert.equal(R.remarksOf(line(three), { muted })[0].title, 'Un décor très général et un détour par le contraire');
  assert.deepEqual(remarks(`${FILL} Elle joue un rôle crucial, ils joueront un rôle crucial.`, { muted: R.mutedKeys(['importance-annoncee jouent un rôle crucial']) }), []);
  assert.deepEqual(remarks(`${FILL} La loi change, renforçant la cohésion.`, { muted: R.mutedKeys(['fin-de-phrase-ajoutee renforçant']) }), []);
  assert.equal(R.remarksOf(line(`${FILL} La loi change, renforçant la cohésion.`))[0].mute[0], 'fin-de-phrase-ajoutee renforçant');
}

// ── « Rien de vérifiable » : un passage entier sans un fait, jamais ailleurs ─────
{
  const EMPTY = 'La question de la transmission occupe une place centrale dans la réflexion sur les formes de la vie sociale. Elle engage la manière dont les groupes se pensent, se racontent et se maintiennent dans la durée. Le passage du savoir ne se fait pas sans perte, et cette perte est aussi une ressource. Les gestes changent, les mots glissent, les usages se déplacent. Ce qui demeure est moins un contenu qu\'une attitude, une façon de se tenir devant ce qui a été reçu. La mémoire travaille, elle choisit, elle oublie, et ce travail est lui-même une forme de fidélité. Il faut alors penser ensemble la continuité et la rupture, sans chercher à les réconcilier trop vite. La tension qui en vient donne à la transmission sa forme propre, et fait de chaque héritage une question ouverte. Le reste est affaire de patience, de regard et de temps, dans un mouvement qui ne se referme pas et que chaque groupe reprend à sa manière, avec ses moyens.';
  assert.ok(R.countOf(EMPTY) >= 150);
  const title = (d, more) => R.remarksOf(R.blocksOf(d, more && more.chapter), more).map(r => r.title);
  const it = 'Rien de vérifiable dans ce passage';
  assert.deepEqual(title(doc(p(EMPTY))), [it]);
  assert.deepEqual(title(doc(p(EMPTY)), { tale: true }), [], 'un livre raconte : rien à vérifier');
  for (const chapter of ['Introduction', 'Conclusion générale', 'Résumé']) assert.deepEqual(title(doc(p(EMPTY)), { chapter }), [], chapter);
  assert.deepEqual(title(doc(h('Conclusion', 2), p(EMPTY))), []);
  for (const fact of ['En 1743, tout change.', 'Les travaux de Vasseur le montrent.', 'Elle parle de « perte sèche ».', 'Il y en a trois.', 'Par exemple, le tri du courrier.', 'Nous y reviendrons.']) assert.deepEqual(title(doc(p(`${EMPTY} ${fact}`.replace('Le reste est affaire de patience, de regard et de temps, dans', `${fact} Le reste est dans`)))), [], fact);
  assert.deepEqual(title(doc(p(t(EMPTY.slice(0, 300)), note('Une source.'), t(EMPTY.slice(300))))), [], 'une note est une source');
  assert.deepEqual(title(doc(p(EMPTY.split('Elle engage')[0]), p(`Elle engage${EMPTY.split('Elle engage')[1]}`))), [it], 'deux paragraphes, un seul passage');
  // « Je garde », « Ne plus signaler »
  const [r] = R.remarksOf(R.blocksOf(doc(p(EMPTY))));
  assert.deepEqual(title(doc(p(EMPTY)), { kept: new Set(r.keep) }), []);
  assert.deepEqual(title(doc(p(EMPTY)), { muted: R.mutedKeys(r.mute) }), []);
  assert.equal(R.isFrench(line(EMPTY)), true);
  assert.equal(R.isFrench(line('The question of transmission is central to any reflection on social life and on the way groups think about themselves. '.repeat(8))), false);
}

// ── Ce qui ne se relit pas, et des places exactes au milieu des notes et des citations ─────
{
  const F = 'un quartier fascinant';
  assert.deepEqual(read(doc(p(`C'est ${F}.`))), [['Mot qui vante', 'fascinant']]);
  assert.deepEqual(read(doc(p(`Elle écrit : « C'est ${F}. »`), p(`Il répond “${F}” et "${F}".`))), [], 'entre guillemets');
  assert.deepEqual(read(doc(p(`Une mesure de 3" puis ${F}.`))), [['Mot qui vante', 'fascinant']], 'un guillemet seul ne cache rien');
  const quote = schema.nodes.blockquote.create(null, [p(`C'est ${F}.`)]);
  const figure = schema.nodes.figure.create(null, t(`Figure 1. ${F}`));
  assert.deepEqual(read(doc(quote, h(`Un titre et ${F}`), figure, p('Une note.', note(`Voir ${F}.`)))), [], 'citation longue, titre, légende, note');
  const bib = schema.nodes.paragraph.create({ bib: true }, t(`Vasseur. ${F}.`));
  assert.deepEqual(read(doc(p('Un.'), bib, h('Bibliographie'), p(F), h('Ouvrages', 2), p(F), h('Suite'), p(F))), [['Mot qui vante', 'fascinant']], 'une bibliographie va jusqu\'au titre suivant du même niveau');
  assert.deepEqual(R.remarksOf(R.blocksOf(doc(p(F)), 'Bibliographie')), []);
  const list = schema.nodes.bullet_list.create(null, [schema.nodes.list_item.create(null, [p(`C'est ${F}.`)])]);
  assert.deepEqual(read(doc(list)), [['Mot qui vante', 'fascinant']]);
  // Les places : une note et une citation au milieu, un saut de ligne, des mots en gras coupés en morceaux
  const d = doc(h('Le marché'), p('Avant.', note('Une note, et des mots.'), ' De nos jours', cite('(Vasseur, 2019)'), ', la rue est calme. ', FILL, schema.nodes.hard_break.create(), 'C’est un tour', t('nant déc', 'strong'), 'isif pour la ville', note('Voir.'), '.'));
  assert.deepEqual(read(d), [['Un décor très général et une importance annoncée', 'De nos jours', 'tournant décisif']]);
  // Un titre commence un autre passage : une formule de chaque côté, rien ne s'accumule
  assert.deepEqual(read(doc(p(`De nos jours, la rue est calme. ${FILL}`), h('Suite', 2), p(`C'est un tournant décisif. ${FILL}`))), []);
  assert.equal(read(doc(p(`De nos jours, la rue est calme. ${FILL}`), p('C\'est un tournant décisif.'))).length, 1, 'deux paragraphes, un seul passage');
}

// ── Un paragraphe que rien n'a changé n'est pas relu ─────────────
{
  const s = `Une phrase que l'on garde. ${FILL}`;
  assert.equal(R.study(s), R.study(`Une phrase ${'que l\'on garde.'} ${FILL}`), 'le même texte, la même lecture');
  assert.notEqual(R.study(s), R.study(`${s} Un mot.`));
}
console.log('relecture : le style OK');

// ── Les citations sans source ────────────────────────────────────
const E = await import('../emprunts.js');
{
  const Q = '« La ville se lit comme un livre que chacun recommence »';
  const none = d => E.unsourced(R.blocksOf(d)).length;
  const lone = doc(p(`Elle écrit : ${Q}.`));
  const [r] = E.unsourced(R.blocksOf(lone));
  assert.deepEqual([r.kind, r.why, marked(lone, R.blocksOf(lone), r)], ['quote', 'Rien ne dit d\'où elle vient.', [Q]]);
  assert.equal(lone.textBetween(1, 1 + r.put[1]), `Elle écrit : ${Q}`, 'la source se met juste après les guillemets');
  // Tout ce qui est une source, dans la même phrase ou juste après
  for (const [name, d] of Object.entries({
    'une citation Zotero': doc(p(`Elle écrit : ${Q} `, cite('(Vasseur, 2019)'), '.')),
    'une note après le point': doc(p(`Elle écrit : ${Q}.`, note('Vasseur, p. 12.'), ' La suite.')),
    'une note dans les guillemets': doc(p('Elle écrit : « La ville se lit comme un livre que chacun recommence', note('Vasseur.'), ' ».')),
    'un nom et une année': doc(p(`Elle écrit : ${Q} (Vasseur, 2019).`)),
    'un nom sans année': doc(p(`Elle répond : ${Q} (Paul, entretien).`)),
    'la phrase d\'après': doc(p(`${Q}. (Vasseur, 2019, p. 4.) Puis rien.`)),
    'avant, dans la même phrase': doc(p(`Pour Vasseur (2019), ${Q}.`)),
    'la phrase qui l\'annonce': doc(p(`Vasseur (2019) le dit bien. ${Q}.`)),
    'la ligne qui l\'annonce': doc(p('Vasseur (2019) écrit :'), p(`${Q}`)),
    'la ligne d\'après': doc(p(`${Q}`), p('(Vasseur, 2019)')),
    'un numéro entre crochets': doc(p(`Elle écrit : ${Q} [3, p. 12].`)),
    'ibid.': doc(p(`Elle ajoute : ${Q}, ibid., p. 4.`)),
    'l\'appel d\'une note recopiée': doc(p(`Elle écrit : ${Q}12.`)),
    'moins de huit mots': doc(p('Elle écrit : « La ville se lit comme un livre ».')),
  })) assert.equal(none(d), 0, name);
  assert.equal(none(doc(p(`Elle écrit : ${Q}. Une autre phrase. Une troisième (Vasseur, 2019).`))), 1, 'trop loin');
  assert.equal(none(doc(p(`Elle écrit (dans son livre) : ${Q}.`))), 1, 'une parenthèse sans nom ni nombre n\'est pas une source');
  assert.equal(none(doc(p(`Elle écrit : ${Q}.`), h('Suite 2019'), p('(Vasseur, 2019)'))), 1, 'pas par-dessus un titre');
  // Une citation longue : ses paragraphes ensemble
  const long = (...kids) => schema.nodes.blockquote.create(null, kids.map(k => p(k)));
  assert.equal(none(doc(p('Elle poursuit :'), long('La ville se lit comme un livre', 'que chacun recommence sans jamais le finir.'), p('Voilà.'))), 1);
  assert.equal(none(doc(p('Vasseur (2019) poursuit :'), long('La ville se lit comme un livre que chacun recommence.'))), 0);
  assert.equal(none(doc(long('La ville se lit comme un livre que chacun recommence.', 'Marie Vasseur, Les Rues'), p('Voilà.'))), 0, 'une épigraphe signée');
  // « Je garde »
  assert.equal(E.unsourced(R.blocksOf(lone), { kept: new Set(r.keep) }).length, 0);
}

// ── Les phrases écrites deux fois ────────────────────────────────
{
  const [A, B, C] = ['Le registre donne trois noms, dont celui de Marie Vasseur.', 'Elle vend des grains rue Haute, puis du sel et des étoffes.', 'Son frère tient les comptes de la maison jusqu\'au printemps.'];
  const elsewhere = E.linesElsewhere([{ title: 'Le sel', blocks: R.blocksOf(doc(p(`${A} ${B}`), p('Une phrase courte.'))) }]);
  const d = doc(p(`Avant. ${A.replace('trois', 'TROIS ')} ${B}`), p(`${C} Une phrase courte.`), p(C));
  const blocks = R.blocksOf(d);
  const got = E.twice(blocks, elsewhere);
  assert.deepEqual(got.map(r => [r.title, r.why]), [['2 phrases écrites deux fois', 'Elles sont aussi dans « Le sel ».'], ['Phrase écrite deux fois', 'Elle est déjà plus haut dans ce texte.']]);
  assert.deepEqual(marked(d, blocks, got[1]), [C]);
  assert.deepEqual(E.twice(blocks, elsewhere, { kept: new Set(got[0].keep) }).length, 1);
  assert.deepEqual(E.twice(R.blocksOf(doc(p(`Elle écrit : « ${A} »`))), elsewhere), [], 'une citation se reprend');
}

// ── Un résumé, des notes ─────────────────────────────────────────
{
  const names = d => R.blocksOf(d).map(b => [b.text.slice(0, 6), Boolean(b.brief)]);
  assert.deepEqual(names(doc(h('Résumé'), p('Ici, un.'), h('Mots clés', 2), p('Là, deux.'), h('Introduction'), p('Puis, trois.'))), [['Résumé', true], ['Ici, u', true], ['Mots c', true], ['Là, de', true], ['Introd', false], ['Puis, ', false]]);
  // Il finit au titre suivant, même d'un rang plus bas : un « Résumé » mieux classé que les chapitres, dans un PDF, ne les emporte pas. Et il ne dure pas
  assert.deepEqual(names(doc(h('Résumé'), p('Ici, un.'), h('Partie 1', 2), p('Là, deux.'), h('Méthode', 2), p('Puis, trois.'))).map(x => x[1]), [true, true, false, false, false, false]);
  assert.deepEqual(names(doc(h('Résumé'), p(), p('mot '.repeat(500)), p('mot '.repeat(300)), p('mot '.repeat(400)), p('Encore un.'))).map(x => x[1]), [true, true, true, true, false, false]);
  assert.deepEqual(names(doc(h('Résumé'), p('mot '.repeat(1200)), p('Encore un.'))).map(x => x[1]), [true, false, false], 'un paragraphe de quatre pages n\'est pas un résumé');
  for (const title of ['Abstract', 'Résumé de la thèse', 'Résumé en français', 'RÉSUMÉ', 'Résumé / Abstract', 'Summary', 'Résumés', 'Résumé de ma thèse', 'Résumé de mon mémoire', 'Résumé du rapport de stage', 'Résumé (250 mots)', 'Résumé substantiel en français', 'Executive summary', 'Abstract (English)', 'Résumé et mots-clés']) assert.ok(names(doc(h(title), p('Un mot.')))[1][1], title);
  for (const title of ['Résumé des résultats', 'En résumé', 'Résumer un texte', 'Les abstracts', 'Le roman et son résumé', 'Résumé du chapitre', 'Résumé de l\'intrigue', 'Synthèse', 'Abstraction', 'Summary of findings']) assert.ok(!names(doc(h(title), p('Un mot.')))[1][1], title);
  assert.deepEqual(R.blocksFrom([{ text: 'Abstract', kind: 'h', level: 1 }, { text: 'One.', kind: 'p' }, { text: 'Méthode', kind: 'h', level: 1 }, { text: 'Deux.', kind: 'p' }]).map(b => Boolean(b.brief)), [true, true, false, false]);
  // Ce que dit une note se lit à sa place : l'extrait suivi d'une note qui le source n'est pas à signaler
  const [b] = R.blocksOf(doc(p('Il pleut', note('Vasseur, 2011, p. 12.'), ' depuis hier.')));
  assert.equal(b.text.replace(/\ufffc+/g, '¤'), 'Il pleut¤ depuis hier.');
  assert.deepEqual(b.notes.map(([at, , text]) => [at, text]), [[8, 'Vasseur, 2011, p. 12.']]);
}

// ── Un texte copié d'un PDF : les lignes à recoller ──────────────
{
  const lay = (texts, kind = 'p') => { let pos = 0; return texts.map(text => { const b = { pos, text, kind }; pos += text.length + 2; return b; }); };
  const rows = (s, n) => { const out = ['']; for (const w of s.split(' ')) { const row = out[out.length - 1]; if (`${row} ${w}`.length > n) out.push(w); else out[out.length - 1] = row ? `${row} ${w}` : w; } return out; };
  const back = blocks => R.cutLines(blocks).map(([from, to]) => { let s = blocks[from].text; for (let k = from + 1; k <= to; k++) { const [end, head, put] = R.seam(blocks[k - 1].text, blocks[k].text); s = s.slice(0, s.length - end) + put + blocks[k].text.slice(head); } return s; });
  const ONE = 'Le registre de la paroisse donne trois noms, dont celui de la veuve qui vendait des grains rue Haute, puis du sel quand la récolte manquait. Son frère tenait les comptes et les relisait le soir, à voix haute, devant les voisins venus se chauffer.';
  const TWO = 'La suite est moins claire. Un second cahier, plus mince, reprend les mêmes noms dans un autre ordre et n\'en compte plus que deux, sans dire ce que le troisième est devenu.';
  assert.deepEqual(back(lay([...rows(ONE, 70), ...rows(TWO, 70)])), [ONE, TWO]);
  // Un numéro de page au milieu reste seul ; un titre, une liste, un cadre voisin ne se recollent pas
  const [half, rest] = [rows(ONE, 70).slice(0, 2), rows(ONE, 70).slice(2)];
  assert.deepEqual(R.cutLines(lay([...half, '12', ...rest, ...rows(TWO, 70)])).some(([from, to]) => from <= 2 && to >= 2), false);
  // Un en-tête de page revient, aux chiffres près : il reste seul. Une note de bas de page, un point de liste, une sous-partie aussi
  const THREE = 'Personne ne sait qui tenait la plume. L\'écriture change deux fois, au printemps puis à la Toussaint, et les colonnes du prix disparaissent la seconde fois, comme si l\'on avait cessé d\'y croire.';
  assert.deepEqual(back(lay([ONE, TWO, THREE].flatMap((s, k) => [`${k + 11} Les registres d'une paroisse`, ...rows(s, 70)]))), [ONE, TWO, THREE]);
  for (const one of ['29 Barthes le dit déjà, et bien d\'autres que lui avant cette date-là', 'a. le premier point de cette liste, qui prend toute la ligne à lui', '1.2 La méthode suivie pour lire ces registres, année après année', '➢ un point de liste venu de Word, qui prend toute la ligne à lui']) {
    assert.ok(!back(lay([...rows(ONE, 70).slice(0, -1), 'devant les voisins venus se chauffer avec', one, ...rows(TWO, 70)])).some(s => s.includes(one) && !s.startsWith(one)), one);
  }
  // Un texte ordinaire, une liste, des vers : rien
  assert.deepEqual(R.cutLines(lay([ONE, TWO, ONE, TWO, ONE, TWO, ONE])), []);
  assert.deepEqual(R.cutLines(lay(['du pain', 'du sel', 'de la farine', 'des grains', 'un peu de lait', 'des noix', 'une chandelle'])), []);
  assert.deepEqual(R.cutLines(lay(Array.from({ length: 12 }, (_, k) => `- le point numéro ${k} de cette liste, assez long pour faire une ligne`))), []);
  assert.deepEqual(R.cutLines(lay(rows(ONE, 70), 'q')), [], 'une citation longue se laisse');
  assert.deepEqual(R.cutLines([]), []);
  // Un mot coupé perd son trait d'union ; un mot composé le garde
  const glued = (a, b) => { const [end, head, put] = R.seam(a, b); return a.slice(0, a.length - end) + put + b.slice(head); };
  assert.equal(glued('une longue conver-', 'sation du soir'), 'une longue conversation du soir');
  assert.equal(glued('une longue conver\u00ad', 'sation'), 'une longue conversation');
  assert.equal(glued('il viendra peut-', 'être demain'), 'il viendra peut-être demain');
  assert.equal(glued('elle s\'en va, dit-', 'elle enfin'), 'elle s\'en va, dit-elle enfin');
  assert.equal(glued('cette ligne ', ' continue'), 'cette ligne continue');
  for (const s of ['le fonds Saint-|Aubin', 'le Royaume-|Uni', 'de 1914-|1918', 'c\'est-à-|dire', 'vis-à-|vis', 'bien au-|delà', 'les ci-|dessous nommés', 'un ci-|joint', 'son bien-|être', 'là-|bas', 'quatre-vingt-|dix', 'le centre-|ville', 'moi-|même']) assert.equal(glued(...s.split('|')), s.replace('|', ''), s);
  for (const s of ['la moi-|tié', 'les ci-|toyens', 'individuel-|les', 'la va-|leur', 'ce-|lui', 'soi-|gner', 'il est-|imé', 'la ci-|té']) assert.equal(glued(...s.split('|')), s.replace('-|', ''), s);
  // Le texte écrit ce mot ailleurs : il tranche
  const words = R.lexicon(lay(['Une étude socio-économique.', 'Le bienfait et la ville-monde.']));
  assert.deepEqual([R.seam('la socio-', 'économique', words), R.seam('un bien-', 'fait', words), R.seam('la ville-', 'monde', words), R.seam('la ville-', 'monde')].map(x => x[0]), [0, 1, 0, 1]);
}

// ── Un document à comparer ───────────────────────────────────────
{
  const book = E.bookOf('Les rues.pdf', ['Un autre début. La ville se lit comme un livre que chacun recommence.', 'À l’école, l’œuvre d’un élève n’est jamais tout à fait finie quand sonne la cloche du soir et que les couloirs se vident.']);
  const find = (...kids) => { const d = doc(...kids); const blocks = R.blocksOf(d); return E.shared(blocks, book).map(r => [r.kind, r.why, ...marked(d, blocks, r)]); };
  assert.deepEqual(find(p('Je crois que la ville se lit comme un livre que chacun recommence, au fond.')), [['file', 'Ces 10 mots se trouvent aussi dans « Les rues.pdf ».', 'la ville se lit comme un livre que chacun recommence']]);
  assert.deepEqual(find(p('La ville se lit comme un livre que voici.')), [], 'huit mots ne suffisent pas');
  // Accents, majuscules, apostrophes, ligature et note au milieu ne cachent rien ; un mot changé n'en fait qu'un seul passage
  assert.deepEqual(find(p('A L\'ECOLE, l\'oeuvre d\'un élève', note('Voir.'), ' n\'est jamais tout à fait achevée quand sonne la cloche du soir et que les couloirs se vident, dit-elle.')), [['file', '22 de ces 23 mots se trouvent aussi dans « Les rues.pdf ».', 'A L\'ECOLE, l\'oeuvre d\'un élève¤ n\'est jamais tout à fait achevée quand sonne la cloche du soir et que les couloirs se vident']]);
  // Un ou deux mots de la phrase voisine, communs par hasard, n'en sont pas ; sauf si, sans eux, il ne reste pas neuf mots
  const [LINE, SO] = ['La ville se lit comme un livre que chacun recommence', 'Ces 10 mots se trouvent aussi dans « Les rues.pdf ».'];
  assert.deepEqual(find(p(`C'était un autre début. ${LINE}. À l'aube, elle se vide.`)), [['file', SO, LINE]]);
  assert.deepEqual(find(p(`Elle écrit : « ${LINE}. » À l'aube, elle se vide.`)), [['quote', SO, LINE]]);
  assert.deepEqual(find(p('Tous disent que chacun recommence. À l\'école, l\'œuvre d\'un élève n\'est pas lue.')).map(r => r[1]), ['Ces 9 mots se trouvent aussi dans « Les rues.pdf ».']);
  // Entre guillemets : avec sa source, rien ; sans, c'est la source qui manque
  assert.deepEqual(find(p('Elle écrit : « La ville se lit comme un livre que chacun recommence » (Vasseur, 2019).')), []);
  assert.deepEqual(find(p('Elle écrit : « La ville se lit comme un livre que chacun recommence ».'))[0].slice(0, 2), ['quote', 'Ces 10 mots se trouvent aussi dans « Les rues.pdf ».']);
  assert.equal(E.wordsOf('L\'été, aujourd\'hui : 12 élèves').map(x => x.w).join(' '), 'ete aujourd hui 12 eleves');
  // Des guillemets autour de mots qui ne sont pas les siens feraient une fausse citation : ils ne se proposent que mot pour mot
  const said = (...kids) => E.shared(R.blocksOf(doc(...kids)), book).map(r => [r.does, r.tip]);
  const EXACT = 'La ville se lit comme un livre que chacun recommence';
  const NEAR = 'À l\'école, l\'œuvre d\'un élève n\'est jamais tout à fait achevée quand sonne la cloche du soir et que les couloirs se vident';
  const FAR = NEAR.replace('sonne', 'résonne').replace('couloirs', 'escaliers').replace('élève', 'enfant');
  assert.deepEqual(said(p(`Avant tout, ${EXACT.replace('La', 'la')}, au fond.`)), [['quote', 'Si ce n\'est pas de vous, faites-en une citation.']]);
  assert.deepEqual(said(p(`${NEAR}, dit-on.`)), [['source', 'Si ce n\'est pas de vous, ajoutez la source, et des guillemets si c\'est mot pour mot.']]);
  // Sa source est déjà là : il ne manque que les guillemets, ou rien si les mots ont assez changé
  assert.deepEqual(said(p(`${EXACT} (Vasseur, 2019).`)), [['quote', 'La source y est ; il manque les guillemets.']]);
  assert.deepEqual(said(p(EXACT, note('Vasseur, 2019, p. 4.'), '.')), [['quote', 'La source y est ; il manque les guillemets.']]);
  assert.deepEqual(said(p(`${NEAR} (Vasseur, 2019).`)), [['quote', 'La source y est. Des guillemets aussi, si c\'est mot pour mot.']]);
  assert.deepEqual(said(p(`${FAR} (Vasseur, 2019).`)), []);
  assert.equal(said(p(`${FAR}.`)).length, 1, 'sans source, il se dit');
  assert.deepEqual(said(p(EXACT, note('Voir Vasseur, p. 4.'), '.')), [['quote', 'La source y est ; il manque les guillemets.']]);
  // Un renvoi, un effectif, un pourcentage ne sont pas une source : le passage se dit, retouché ou non
  for (const aside of ['(voir annexe 3)', '(cf. figure 2)', '(n = 26)', '(12 %)', '(Tableau 3, p. 12)', '(voir le chapitre 2)']) {
    assert.deepEqual(said(p(`${EXACT} ${aside}.`)), [['quote', 'Si ce n\'est pas de vous, faites-en une citation.']], aside);
    assert.equal(said(p(`${FAR} ${aside}.`)).length, 1, aside);
  }
  // Un passage retouché se reconnaît à ses suites de quatre mots, dans le même ordre ; quelques mots communs, épars, n'en sont pas un
  const WELL = 'Les bateliers attendaient la crue depuis trois semaines, assis sur les marches du port, sans parler du prix de la farine ni des nouvelles que rapportaient les colporteurs venus de la montagne.';
  const deep = E.bookOf('Le port', [`Autre chose avant. ${WELL} Autre chose après.`]);
  const touched = text => E.shared(R.blocksOf(doc(p(text))), deep).map(r => r.why);
  assert.deepEqual(touched(WELL.replace('trois', 'quatre').replace('assis', 'installés').replace('farine', 'viande')), ['28 de ces 32 mots se trouvent aussi dans « Le port ».']);
  assert.deepEqual(touched('Depuis trois semaines, les gens du port parlent du prix de la farine. Les colporteurs, eux, sont venus de la montagne avec des nouvelles.'), []);
  assert.deepEqual(touched('Les bateliers attendaient la crue sans rien dire. Ils se taisent encore quand passent les marchands de sel, et la ville entière avec eux.'), []);
}

console.log('relecture : les emprunts OK');
