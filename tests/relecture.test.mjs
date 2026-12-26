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
/** Les mots soulignés par une remarque, lus dans le document lui-même. */
const marked = (d, blocks, r) => r.marks.map(([i, a, b]) => d.textBetween(blocks[i].pos + 1 + a, blocks[i].pos + 1 + b, '|', '¤'));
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
