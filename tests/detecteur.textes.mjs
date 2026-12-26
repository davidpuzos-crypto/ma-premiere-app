// Des textes écrits pour ces essais. Aucun ne vient d'un corpus, d'un livre ou d'un site.
const p = text => ({ text, kind: 'p' });
const h = text => ({ text, kind: 'h' });

/** Écrit à la manière d'un robot : ce que l'on obtient en demandant un paragraphe de mémoire à une IA. */
export const SMOOTH = [
  h('1.2 Le rôle des bibliothèques dans la vie étudiante'),
  p('Les bibliothèques universitaires occupent aujourd\'hui une place essentielle dans le parcours des étudiants. Elles ne se limitent plus à la conservation des ouvrages : elles constituent de véritables lieux de vie, d\'échange et d\'apprentissage. En offrant un accès équitable aux ressources documentaires, elles contribuent activement à la réussite académique et à la réduction des inégalités sociales. Cette évolution témoigne d\'une transformation profonde des attentes et des pratiques.'),
  p('Par ailleurs, l\'essor du numérique a considérablement modifié les usages. Les étudiants peuvent désormais consulter des milliers d\'articles à distance, ce qui favorise l\'autonomie et la flexibilité. Toutefois, cette transition soulève également de nouveaux défis, notamment en matière de formation à la recherche documentaire et d\'évaluation critique des sources. Il apparaît donc indispensable d\'accompagner les publics dans l\'appropriation de ces outils.'),
  p('Enfin, il convient de souligner l\'importance de la dimension humaine. Les bibliothécaires jouent un rôle déterminant dans l\'orientation et le conseil, en proposant un accompagnement personnalisé et adapté aux besoins de chacun. Ainsi, la bibliothèque universitaire s\'affirme non seulement comme un espace de savoir, mais aussi comme un acteur clé de l\'inclusion et de l\'innovation pédagogique.'),
];
/** Un carnet, avec ses hésitations, ses chiffres et ses phrases bancales. */
export const ROUGH = [
  h('Mardi, à la bibliothèque'),
  p('Arrivé à 9 h 10, déjà plus une prise de libre au deuxième. Je me suis mis au fond, près du radiateur qui siffle, à côté d\'un type qui dormait sur un code civil. J\'ai compté : sur 64 places, 51 occupées à 9 h 30, et la moitié des gens n\'avaient pas ouvert un seul livre de la bibliothèque. Ils viennent pour le chauffage, le wifi, et parce que chez eux ça crie.'),
  p('La dame de l\'accueil, Mme Tual, m\'a dit qu\'elle faisait surtout la police des sandwichs. « Avant on me demandait des livres, maintenant on me demande le code des toilettes. » Elle rigolait mais pas tant que ça. Elle est là depuis 1998. Elle a connu les fiches en carton, le fichier matières avec les petits tiroirs qui coinçaient, puis le premier catalogue sur écran vert où il fallait taper le nom de l\'auteur sans accent.'),
  p('Donc mon hypothèse de départ, celle du projet rendu en novembre, elle tient mal. Je pensais que les étudiants boudaient les rayons à cause du numérique. En fait beaucoup ne savent pas que les rayons sont en accès libre ; trois sur les huit que j\'ai interrogés croyaient qu\'il fallait demander. À reprendre dans le chapitre 2, et refaire le tableau, parce que là mes catégories ne veulent rien dire.'),
];
/** Un texte de thèse chargé de références, de citations et de notes : ce que le nettoyage doit retirer. */
export const REFERENCED = [
  h('Chapitre 3. Lire en rayon'),
  p('Le libre accès n\'a pas toujours été la règle dans les bibliothèques françaises (Marchal, 1987, p. 45 ; voir aussi Delmas et Roux, 2003). Jusqu\'au début des années 1980, le lecteur remplissait un bulletin et attendait\ufffc. Une enquête de l\'époque note que « la salle de lecture ressemble à une gare où les trains arrivent toujours en retard, et où personne ne se plaint » [12]. Le changement est venu des bâtiments eux-mêmes, plus que d\'une doctrine12.'),
  p('Il faut pourtant se garder d\'une histoire trop simple. Les magasins fermés n\'ont pas disparu, et les rayons ouverts ne montrent qu\'une partie des fonds : un cinquième dans le cas étudié ici (Vauthier, 2011). Le mot « libre » trompe donc un peu. Ce que le lecteur parcourt a été choisi pour lui, rangé selon un plan de classement qu\'il ignore le plus souvent, et désherbé chaque été sans qu\'il le sache.'),
  { text: 'Le rayon est une phrase dont chaque livre serait un mot ; on peut la lire dans les deux sens, mais on ne peut pas en changer l\'ordre sans que tout le monde s\'y perde.', kind: 'q' },
  p('Cette idée d\'un choix caché revient souvent dans les entretiens. Les bibliothécaires en parlent volontiers comme d\'une politique, avec ses critères et ses arbitrages ; les étudiants, eux, la découvrent quand un titre manque. L\'un d\'eux raconte avoir cherché pendant deux semaines un manuel de statistiques parti au pilon. Entre ces deux récits, il y a tout l\'écart que ce chapitre voudrait mesurer, à partir des listes de désherbage de 2009 à 2014.'),
  p('- Marchal'),
  p('Delmas, A. et Roux, B. (2003). Lire debout. Éditions du Fil, Lyon, pp. 12-48.'),
];
/** Un texte de quatre parties, pour les places des passages. */
export const LONG = [
  h('Introduction'), ...ROUGH.slice(1), h('Première partie'), ...SMOOTH.slice(1), h('Deuxième partie'), ...REFERENCED.slice(1),
  h('Conclusion'), p('Il reste à dire ce que je n\'ai pas fait. Je n\'ai pas vu les bibliothèques de quartier, ni les salles des lycées, ni les gens qui n\'entrent jamais.'),
];
