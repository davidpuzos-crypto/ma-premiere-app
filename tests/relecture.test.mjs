// La relecture (relecture.js, relecture-fr.js, emprunts.js) : des calculs seuls, sur des textes écrits pour ces essais.
// Aucune donnée réelle, rien n'est envoyé nulle part : les demandes en ligne passent par un faux réseau.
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

// ── Un document à comparer ───────────────────────────────────────
{
  const book = E.bookOf('Les rues.pdf', ['Un autre début. La ville se lit comme un livre que chacun recommence.', 'À l’école, l’œuvre d’un élève n’est jamais tout à fait finie quand sonne la cloche du soir et que les couloirs se vident.']);
  const find = (...kids) => { const d = doc(...kids); const blocks = R.blocksOf(d); return E.shared(blocks, book).map(r => [r.kind, r.why, ...marked(d, blocks, r)]); };
  assert.deepEqual(find(p('Je crois que la ville se lit comme un livre que chacun recommence, au fond.')), [['file', 'Ces 10 mots se trouvent aussi dans « Les rues.pdf ».', 'la ville se lit comme un livre que chacun recommence']]);
  assert.deepEqual(find(p('La ville se lit comme un livre que voici.')), [], 'huit mots ne suffisent pas');
  // Accents, majuscules, apostrophes, ligature et note au milieu ne cachent rien ; un mot changé n'en fait qu'un seul passage
  assert.deepEqual(find(p('A L\'ECOLE, l\'oeuvre d\'un élève', note('Voir.'), ' n\'est jamais tout à fait achevée quand sonne la cloche du soir et que les couloirs se vident, dit-elle.')), [['file', 'Ces 22 mots se trouvent aussi dans « Les rues.pdf ».', 'A L\'ECOLE, l\'oeuvre d\'un élève¤ n\'est jamais tout à fait achevée quand sonne la cloche du soir et que les couloirs se vident']]);
  // Un ou deux mots de la phrase voisine, communs par hasard, n'en sont pas ; sauf si, sans eux, il ne reste pas neuf mots
  const [LINE, SO] = ['La ville se lit comme un livre que chacun recommence', 'Ces 10 mots se trouvent aussi dans « Les rues.pdf ».'];
  assert.deepEqual(find(p(`C'était un autre début. ${LINE}. À l'aube, elle se vide.`)), [['file', SO, LINE]]);
  assert.deepEqual(find(p(`Elle écrit : « ${LINE}. » À l'aube, elle se vide.`)), [['quote', SO, LINE]]);
  assert.deepEqual(find(p('Tous disent que chacun recommence. À l\'école, l\'œuvre d\'un élève n\'est pas lue.')).map(r => r[1]), ['Ces 9 mots se trouvent aussi dans « Les rues.pdf ».']);
  // Entre guillemets : avec sa source, rien ; sans, c'est la source qui manque
  assert.deepEqual(find(p('Elle écrit : « La ville se lit comme un livre que chacun recommence » (Vasseur, 2019).')), []);
  assert.deepEqual(find(p('Elle écrit : « La ville se lit comme un livre que chacun recommence ».'))[0].slice(0, 2), ['quote', 'Ces 10 mots se trouvent aussi dans « Les rues.pdf ».']);
  assert.equal(E.wordsOf('L\'été, aujourd\'hui : 12 élèves').map(x => x.w).join(' '), 'ete aujourd hui 12 eleves');
}

// ── Ce qui peut partir en ligne ──────────────────────────────────
const LONG = 'Les marchands de grains ouvraient leurs boutiques avant le lever du jour et attendaient les premiers charrois venus des plateaux voisins. Les femmes pesaient les sacs, notaient les dettes et surveillaient les mesures que les paysans contestaient souvent à voix haute. Le sel arrivait plus tard, par la rivière, dans des barques plates que les bateliers tiraient depuis le vieux pont. Personne ne parlait vraiment des prix devant les étrangers, mais chacun savait lire les gestes et les silences du voisin. ';
{
  const blocks = R.blocksOf(doc(h('Le marché de Vasseur en 1743'), p(LONG.repeat(3)), p(`Elle écrit : « ${LONG}» (Vasseur, 2019).`), p('Trop court pour en tirer un extrait utile.')));
  const list = E.extracts(blocks);
  const words = blocks.filter(b => b.kind === 'p').reduce((n, b) => n + b.text.split(/\s+/).length, 0);
  assert.ok(list.length >= 2 && list.length <= Math.round(words / 100), `${list.length} extraits pour ${words} mots`);
  for (const x of list) {
    assert.equal(x.text.split(' ').length, 9);
    assert.ok(/^[\p{Ll} ]+$/u.test(x.text), `« ${x.text} » : ni nom propre, ni chiffre, ni ponctuation`);
    assert.equal(blocks[x.i].text.slice(x.a, x.b), x.text);
    assert.equal(x.i, 1, 'jamais dans une citation dont la source est donnée, ni dans un titre');
    assert.ok(x.next.split(' ').length >= 6 && !/["«»]/.test(x.next));
  }
  assert.equal(new Set(list.map(x => x.a)).size, list.length);
  assert.ok(E.extracts(R.blocksOf(doc(p(LONG.repeat(120))))).length <= E.MOST);
  assert.deepEqual(E.extracts(R.blocksOf(doc(p('Une phrase.')))), []);
  assert.deepEqual(E.extracts(R.blocksOf(doc(p()))), []);
}

// ── La recherche en ligne, avec un faux réseau ───────────────────
{
  const blocks = R.blocksOf(doc(p(LONG.repeat(3).slice(0, 700)), p(`${LONG} ${LONG.split('. ').reverse().join('. ')}`), p(LONG.replace(/marchands/g, 'meuniers').replace(/sel/g, 'bois'))));
  const list = E.extracts(blocks);
  assert.ok(list.length >= 3);
  const json = (body, status = 200, head = {}) => ({ ok: status < 400, status, headers: { get: k => head[k] || null }, json: async () => body });
  const doc1 = { title_s: ['Les <i>marchés</i> du plateau', 'The markets'], authFullName_s: ['Marie Vasseur'], producedDateY_i: 2011, uri_s: 'https://theses.hal.science/tel-1' };
  /** Un faux réseau : HAL connaît les extraits de hal, Wikipédia ceux de wiki ; on note tout ce qui part. */
  const net = ({ hal = [], wiki = [], sure = true, before = () => null } = {}) => {
    const n = { sent: [], busy: 0, waits: [], wait: async ms => { n.waits.push(ms); } };
    n.fetch = async (url, o) => {
      assert.equal(++n.busy, 1, 'une demande à la fois');
      await new Promise(r => setTimeout(r, 0));
      n.busy--;
      const body = Object.fromEntries(o.body);
      n.sent.push({ url, body, o });
      const out = before(n.sent.length, url, o);
      if (out) { if (out instanceof Error) throw out; return out; }
      if (/archives-ouvertes/.test(url)) {
        const asked = Object.keys(body).filter(k => /^a\d+$/.test(k));
        const d = { ...doc1 };
        for (const k of asked) d[`f${k.slice(1)}`] = hal.some(x => body[k].includes(x.text)) && (sure || !body[k].includes(' AND '));
        return json({ response: { docs: asked.some((k, j) => d[`f${j}`]) ? [{ ...d, producedDateY_i: 2020, title_s: ['La copie'] }, d] : [] } });
      }
      const hit = wiki.some(x => body.srsearch.includes(x.text)) && (sure || !/" "/.test(body.srsearch));
      return json({ query: { search: hit ? [{ title: 'Marché aux grains' }] : [] } });
    };
    return n;
  };
  // Rien trouvé : seuls les extraits sont partis, dans le corps des demandes, sans cookie ni adresse de la page
  const calm = net();
  const steps = [];
  const none = await E.search(list, calm, x => steps.push(x));
  assert.deepEqual([none.found, none.asked, none.stopped, none.offline], [[], { HAL: list.length, 'Wikipédia': list.length }, false, false]);
  assert.equal(calm.sent.length, 1 + list.length, 'dix extraits par demande à HAL, un par demande à Wikipédia');
  const all = calm.sent.map(x => JSON.stringify(x.body)).join(' ');
  for (const x of list) assert.ok(all.includes(x.text) && !all.includes(x.next), 'la suite d\'un extrait ne part que s\'il est retrouvé');
  for (const { url, o } of calm.sent) {
    assert.ok(['https://api.archives-ouvertes.fr/search/', 'https://fr.wikipedia.org/w/api.php?origin=*'].includes(url), 'aucun mot dans l\'adresse');
    assert.deepEqual([o.method, o.credentials, o.referrerPolicy], ['POST', 'omit', 'no-referrer']);
  }
  assert.deepEqual([steps[0], steps[steps.length - 1]], [{ service: 'HAL', done: 0, all: list.length }, { service: 'Wikipédia', done: list.length - 1, all: list.length }]);

  // Retrouvé : dans HAL (le plus ancien document), puis dans Wikipédia ; ce que HAL connaît n'est pas redemandé
  const both = net({ hal: [list[0]], wiki: [list[1]] });
  const yes = await E.search(list, both);
  assert.deepEqual(yes.found, [
    { k: 0, service: 'HAL', title: 'Les marchés du plateau', by: 'Marie Vasseur', year: 2011, url: 'https://theses.hal.science/tel-1' },
    { k: 1, service: 'Wikipédia', title: 'Marché aux grains', by: '', year: 0, url: 'https://fr.wikipedia.org/wiki/March%C3%A9_aux_grains' }]);
  assert.ok(!both.sent.some(x => /wikipedia/.test(x.url) && x.body.srsearch.includes(list[0].text)));
  const said = E.published(blocks, list, yes.found);
  assert.deepEqual(said.map(r => [r.kind, r.why, r.url]), [['web', 'Retrouvé dans « Les marchés du plateau », Marie Vasseur, 2011 (HAL).', 'https://theses.hal.science/tel-1'], ['web', 'Retrouvé dans « Marché aux grains » (Wikipédia).', 'https://fr.wikipedia.org/wiki/March%C3%A9_aux_grains']]);
  assert.equal(E.published(blocks, list, yes.found, { kept: new Set(said[0].keep) }).length, 1);
  const twin = E.published(blocks, list, [0, 1].map(k => ({ ...yes.found[0], k })));
  assert.deepEqual([twin.length, twin[0].marks.length], [1, 2], 'deux extraits du même document qui se suivent : un seul passage');
  // Le texte a changé depuis la recherche : l'extrait se retrouve à sa nouvelle place ; récrit, ou cité avec sa source, il n'est plus signalé
  const [{ text: nine }] = list;
  const again = (...kids) => { const d = doc(...kids); const b = R.blocksOf(d); return E.published(b, list, [yes.found[0]]).map(r => [r.from, r.put, ...marked(d, b, r)]); };
  assert.deepEqual(again(p('Une phrase de plus.'), p(`Avant, ${nine}, après.`)), [[[1, 7], null, nine]]);
  assert.deepEqual(again(p('Tout a été récrit.')), []);
  assert.deepEqual(again(p(`Elle écrit : « ${nine} » (Vasseur, 2011).`)), []);
  assert.deepEqual(again(p(`Elle écrit : « ${nine} ».`)), [[[0, 15], [0, 17 + nine.length], nine]]);

  // Les mots qui suivent n'y sont pas : une rencontre, pas une reprise
  assert.deepEqual((await E.search(list, net({ hal: [list[0]], wiki: [list[1]], sure: false }))).found, []);

  const { warn } = console;
  console.warn = () => {};
  // Trop de demandes : on attend ce que le service demande, une seule fois ; la deuxième fois, on s'arrête là
  const slow = net({ before: n => (n === 3 ? json({}, 429, { 'retry-after': '12' }) : null) });
  const pauses = [];
  const late = await E.search(list, slow, x => { if (x.wait) pauses.push(x.wait); });
  assert.deepEqual([late.asked['Wikipédia'], pauses, slow.waits.includes(12000)], [list.length, [12], true]);
  const shut = net({ before: (n, url) => (/wikipedia/.test(url) && n > 2 ? json({}, 429, { 'retry-after': '5' }) : null) });
  const half = await E.search(list, shut);
  assert.deepEqual([half.asked, half.stopped, shut.sent.length], [{ HAL: list.length, 'Wikipédia': 1 }, false, 4], 'pas de reprise en boucle');
  // Un service en panne n'arrête pas l'autre (la console le dit : ici, on l'attend)
  assert.deepEqual((await E.search(list, net({ wiki: [list[0]], before: (n, url) => (/archives/.test(url) ? json({}, 500) : null) }))).found.map(f => f.service), ['Wikipédia']);
  assert.deepEqual((await E.search(list, net({ before: (n, url) => (/archives/.test(url) ? json({ error: { msg: 'requête illisible' } }) : null) }))).asked.HAL, 0);
  // Hors ligne
  const off = await E.search(list, net({ before: () => new TypeError('Failed to fetch') }));
  assert.deepEqual([off.offline, off.found, off.asked], [true, [], { HAL: 0, 'Wikipédia': 0 }]);
  // « Arrêter » : tout de suite, et ce qui était trouvé reste
  const c = new AbortController();
  const cut = net({ hal: [list[0]], before: (n, url) => { if (/wikipedia/.test(url)) { c.abort(); return new DOMException('stop', 'AbortError'); } return null; } });
  cut.signal = c.signal;
  const stop = await E.search(list, cut);
  assert.deepEqual([stop.stopped, stop.found.length, cut.sent.length], [true, 1, 3]);
  const c2 = new AbortController();
  const waiting = net({ before: () => json({}, 429, { 'retry-after': '40' }) });
  waiting.signal = c2.signal;
  delete waiting.wait;
  setTimeout(() => c2.abort(), 20);
  const t0 = Date.now();
  assert.equal((await E.search(list, waiting)).stopped, true);
  assert.ok(Date.now() - t0 < 2000, 'même pendant une attente');
  console.warn = warn;
}
console.log('relecture : les emprunts OK');
