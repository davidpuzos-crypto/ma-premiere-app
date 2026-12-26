/* ============================================================
   RELECTURE — les formules toutes faites du français (relecture.js s'en sert)
   Douze familles de tournures que l'on trouve partout, donc nulle part chez soi. Pour chacune :
     name, why, tip   ce que l'on en dit quand elle est seule : ce qui est vu, pourquoi, quoi faire
     few              comment on la nomme à côté d'une autre, dans la même phrase
     need             combien de fois il la faut dans un passage pour qu'elle y compte (1 par défaut)
     alone            ces expressions se signalent dès la première fois : très rares chez qui écrit soi-même
     along            celles-ci ne se signalent jamais seules : tout le monde s'en sert, seule leur accumulation se remarque
     not              ces mêmes mots dans leur sens propre, où l'on ne dit rien : une corde vibrante, un acteur qui incarne un rôle
   Les expressions se lisent dans un texte en minuscules, avec des apostrophes droites et des espaces ordinaires. Le signe @
   y tient lieu d'une lettre. Les mots sont entiers : relecture.js vérifie leurs bords lui-même, car un vieil iPhone ne sait
   pas regarder en arrière dans une expression régulière. bare : pas de bords à vérifier.

   Relevées le 25 décembre 2026 en mesurant des textes français, avec l'aide de trois listes publiées, choisies et modifiées
   ici : malherbe et slopcheck-fr (licence MIT), seo-humanizer (© 2026 BlackCat SEO, creativecommons.org/licenses/by/4.0).
   Les liens, et comment mesurer de nouveau : README, « La relecture ». Les tics changent : à revoir deux ou trois fois par an.
============================================================ */

/** Les lettres du français, en minuscules. Toutes celles du monde (\p{L}) demanderaient cinq fois plus de temps au navigateur. */
export const LETTERS = 'a-zß-öø-ÿœ';
/** Une expression par ligne. */
const list = s => s.raw[0].trim().split(/\s*\n\s*/).map(x => x.replace(/@/g, `[${LETTERS}]`));
/** D'un à quatre mots. */
const WORDS = `[${LETTERS}][${LETTERS}'-]*(?: [${LETTERS}][${LETTERS}'-]*){0,3}`;

export const RULES = [
  {
    id: 'reste-de-chatbot', bare: true, few: 'un reste de copier-coller',
    name: 'Reste de copier-coller',
    why: 'Ce morceau semble venir d\'une page copiée ou d\'un modèle à remplir.',
    tip: 'Enlevez-le, puis relisez la phrase.',
    alone: list`
      oaicite|contentreference\[|oai_citation|attributableindex|grok_render|\[cite:\s|\[span_\d+\]|turn\d+(?:search|view|news|image|file)\d+|【\d+†|ppl-ai-file-upload
      utm_source=(?:chatgpt\.com|openai|copilot\.com)|referrer=grok\.com
      \*\*[^*\n]{2,120}\*\*|(?:^|\n)#{1,6}\s\S
      \[(?:votre|vos|insérer|indiquer|décrivez|préciser|mentionner|nom (?:de|du|et)|prénom|date d|adresse|ville|titre du)[^\]\n]{0,80}\]|20\d\d-xx-xx
      en tant qu(?:e |')(?:ia|intelligence artificielle|modèle de langage)|j'espère que (?:cela|ceci|ce texte)[^.\n]{0,40}(?:vous|t')|souhaitez-vous que je|dernière mise à jour de mes connaissances|voici (?:une|la) version (?:améliorée|reformulée|corrigée|enrichie)`,
  },
  {
    id: 'importance-annoncee', few: 'une importance annoncée',
    name: 'Importance annoncée',
    why: 'La phrase dit que c\'est important, sans dire en quoi.',
    tip: 'Dites pour qui, ou avec quel effet.',
    alone: list`
      jou@+ (?:@+ )?un rôle crucial`,
    along: list`
      jou@+ (?:@+ )?un rôle cl(?:é|ef)
      jou@+ (?:@+ )?un rôle essentiel
      jou@+ (?:@+ )?un rôle (?:central|fondamental|majeur)
      soulign(?:e|ent|ant|er|é|ée) (?:ainsi |également |aussi )?l'importance
      soulign(?:e|ent|ant|er|é|ée) (?:ainsi |également |aussi )?la nécessité
      rev(?:êt|êtent|êtant) une (?:importance|dimension)
      crucia@+
      piliers?
      pierres? angulaires?
      tournant (?:décisif|majeur|historique)
      marqu@+ (?:@+ )?un (?:véritable )?tournant
      (?:un|de) puissants? (?:levier|leviers|outil|outils|moteur|moteurs|vecteur|vecteurs)
      un véritable (?:levier|atout|défi|enjeu|moteur|pilier|outil)
      enjeux? (?:majeurs?|crucia@+|essentiels?|de taille)
      sans précédent
      plus que jamais
      ouvr@+ (?:@+ )?la voie
      s'inscri@+ (?:@+ )?dans une (?:dynamique|démarche|logique|volonté|tendance)
      met(?:s|t|tent|tant|tre|tait)? en lumière
      met(?:s|t|tent|tant|tre|tait)? en évidence`,
  },
  {
    // « …, renforçant ainsi la cohésion. » : relecture.js regarde la fin de chaque phrase ; ici, ses participes
    id: 'fin-de-phrase-ajoutee', tail: true, few: 'un effet ajouté en fin de phrase',
    name: 'Fin de phrase ajoutée',
    why: 'Ce bout de phrase annonce un effet sans l\'expliquer.',
    tip: 'Coupez-le, ou faites-en une phrase : qui fait quoi, et comment on le sait.',
    alone: list`
      renforçant|garantissant|offrant|contribuant|transformant|créant|rendant|réduisant|assurant(?! qu[e'])`,
    along: list`
      favorisant|facilitant|ouvrant|révélant|témoignant|stimulant|encourageant|soulignant|marquant|reflétant|entraînant|illustrant|mettant
      apportant|consolidant|améliorant|optimisant|générant|confirmant|démontrant|prouvant|rappelant|plaçant|ancrant|redéfinissant|suggérant|enrichissant
      donnant|laissant|provoquant|limitant|participant|valorisant|affirmant|évitant|faisant|conduisant|menant|posant|invitant|incitant`,
  },
  {
    id: 'verbe-de-parade', need: 2, few: 'de grands mots',
    name: 'Grand mot',
    why: 'Un mot plus simple dirait la même chose.',
    tip: 'Essayez « est », « demande », « montre », ou le verbe exact.',
    not: list`
      incarn(?:e|ent) (?:@+ )?(?:rôles?|personnages?)
      navigu@+ (?:@+ ){1,3}(?:sites?|pages?|menus?|fichiers?|documents?|îles?|ports?|mers?|océans?|eaux)`,
    alone: list`
      exig(?:e|ent) une
      émerg(?:e|ent) (?:@+ )?comme
      s'impos(?:e|ent) (?:@+ )?comme
      incarn(?:e|ent)
      navigu(?:er|e|ent|ant) (?:entre|parmi|à travers|dans (?:une?|ce|cet|cette|ces))`,
    along: list`
      façonn@+
      se heurt(?:e|ent) (?:@+ )?(?:à|au|aux)
      renforc(?:e|ent)
      encourag(?:e|ent)
      reflèt(?:e|ent)
      témoign(?:e|ent) (?:@+ )?(?:de|d'|du|des)
      s'impos(?:e|ent)
      constitu(?:e|ent) (?:@+ )?(?:un|une|le|la|l')
      demeur(?:e|ent)
      réside(?:nt)? (?:@+ )?dans
      transcend@+
      explor(?:e|ent)`,
  },
  {
    id: 'entree-passe-partout', few: 'un décor très général',
    name: 'Début passe-partout',
    why: 'Ce début irait à n\'importe quel sujet.',
    tip: 'Commencez par le vôtre : un fait, une date, un cas.',
    alone: list`
      dans un monde (?:en (?:constante|perpétuelle|pleine) (?:évolution|mutation|transformation)|où|en|de plus en plus|toujours)`,
    along: list`
      dans une société (?:où|en|de plus en plus)
      à l'ère (?:de|du|des|d')
      à l'heure où
      à une époque où
      face aux? (?:défis?|enjeux?|urgences?)
      en constante (?:évolution|mutation)
      en perpétuel(?:le)? (?:évolution|mutation|mouvement)
      en pleine (?:mutation|transformation|évolution|expansion)
      depuis (?:toujours|la nuit des temps|l'aube)
      au fil (?:des (?:siècles|décennies|ans|années)|du temps)
      (?:au|du|le) (?:xxi|21) ?e siècle
      (?:sociétés|société|monde) contemporaine?s?
      de nos jours`,
  },
  {
    id: 'fausse-opposition', few: 'un détour par le contraire',
    name: 'Détour par le contraire',
    why: 'La phrase dit d\'abord ce que la chose n\'est pas.',
    tip: 'Dites directement ce qu\'elle est.',
    alone: list`
      (?:ne|n') ?(?:se |s')content@* (?:@+ )?pas
      (?:bien|beaucoup) plus qu'une?
      plus qu'une? simple
      (?:ne|n') ?(?:se |s')résum@* (?:@+ )?pas`,
    along: list`
      (?:ne|n') ?(?:se |s')limit@* (?:@+ )?pas
      (?:ne|n') ?(?:se |s')rédui@* (?:@+ )?pas
      loin d'être
      il ne s'agit (?:pas|plus)(?: @+)? (?:de|d')[^.!?]{3,140}?mais`,
  },
  {
    id: 'consigne-impersonnelle', few: 'une phrase qui insiste',
    name: 'Phrase qui insiste',
    why: 'La phrase insiste, au lieu de dire pourquoi.',
    tip: 'Enlevez l\'annonce, ou donnez la raison.',
    alone: list`
      il est (?:@+ )?important de (?:noter|souligner|rappeler|préciser|comprendre)
      il est (?:donc |ainsi )?crucial (?:de|d'|que)
      il est (?:donc |ainsi )?essentiel (?:de|d'|que)`,
    along: list`
      il est (?:@+ )?important (?:de|d'|que)
      il est (?:indéniable|incontestable) que
      il convient (?:@+ )?(?:de se demander|de s'interroger|de souligner|de noter)`,
  },
  {
    id: 'conclusion-toute-prete', few: 'une formule de fin',
    name: 'Formule de fin',
    why: 'Cette formule pourrait fermer n\'importe quel texte.',
    tip: 'Finissez sur ce que votre travail établit, et sur ce qu\'il laisse ouvert.',
    alone: list`
      en résumé
      malgré (?:ces|ses|ces nombreux) (?:défis|avancées|obstacles|limites|progrès|avantages)
      trouver (?:un|le) (?:@+ )?équilibre
      générations (?:futures|à venir)`,
    along: list`
      en somme
      en définitive
      relev@+ (?:@+ )?(?:les?|ces?|ce|ses|un) (?:@+ )?défis?
      (?:juste|subtil|délicat|fragile) équilibre|équilibre (?:délicat|subtil|fragile|précaire)
      dépendra
      un avenir (?:plus|meilleur)
      pour y répondre`,
  },
  {
    id: 'ton-de-brochure', few: 'un mot qui vante',
    name: 'Mot qui vante',
    why: 'Ce mot donne un avis au lieu de décrire.',
    tip: 'Dites ce qu\'on voit, ou ce qu\'on mesure.',
    not: list`
      (?:cordes?|plaques?|tables?|lames?|poutres?|membranes?|surfaces?|structures?|panneaux?|tiges?|pots?) vibrantes?
      vibrante?s? (?:à|sous|en)`,
    alone: list`
      fascinant(?:e|s|es)?
      captivant(?:e|s|es)?
      vibrant(?:e|s|es)?
      subtil(?:e|s|es|ement)?
      harmonieu(?:x|se|ses|sement)
      (?:riche|simple|clair|fluide|vivant|dynamique)(?:e|s|es)? et (?:varié|efficace|précis|accessible|intuitif|naturel|diversifié|innovant)@*`,
    along: list`
      poignant(?:e|s|es)?
      (?:empreinte|marque|trace) (?:indélébile|durable|profonde)
      empreinte(?! (?:carbone|écologique|digitale|génétique|hydrique|environnementale|énergétique|numérique|magnétique))
      indéniables?`,
  },
  {
    // Une source dans le même passage, et la question ne se pose plus
    id: 'qui-le-dit', unless: true, few: 'une source sans nom',
    name: 'Qui le dit ?',
    why: 'On ne sait pas de qui il s\'agit.',
    tip: 'Donnez un nom, une année, une source.',
    alone: list`
      (?:certains|d'autres) y voient`,
    along: list`
      (?:de nombreuses|plusieurs|de récentes|diverses) (?:études|recherches)
      (?:les|des|de nombreux) (?:experts|spécialistes|observateurs) (?:s'accordent|estiment|affirment|soulignent|considèrent)
      selon (?:les|certains|de nombreux) (?:experts|spécialistes)`,
  },
  {
    id: 'mots-a-tout-faire', need: 3, few: 'des mots très généraux',
    name: 'Mot très général',
    why: 'Ce mot promet sans préciser.',
    tip: 'Dites combien de temps, ou depuis quand.',
    alone: list`
      durablement`,
    along: list`
      défis?
      enjeux?
      opportunités?
      perspectives?
      leviers?
      écosystèmes?
      synergies?
      holistiques?
      résilien@+
      profondément
      véritable
      transformat(?:eur|rice|eurs|rices)
      inédit(?:e|s|es)?
      robustes?|robustesse
      inclusi(?:f|fs|ve|ves|vité|on)`,
  },
  {
    // Le bord gauche est dans l'expression : sans lui, elle serait essayée à chaque lettre
    id: 'trois-par-trois', need: 3, bare: true, few: 'des listes de trois',
    along: [`(?:^|[^${LETTERS}\\d])${WORDS}, ${WORDS},? (?:et|ou) [${LETTERS}]`],
  },
];
