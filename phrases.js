/* ============================================================
   LES PHRASES — tout ce que le Journal dit pour faire sourire. Rien que des textes :
   c'est humour.js qui choisit laquelle, et quel jour.

   Où ranger une phrase ? D'abord pour qui : « tous », ou un type d'écrit (these, memoire,
   rapport, livre, autre). Ensuite à quel moment.
     toujours   à n'importe quelle étape
     depart     rien n'est écrit                    milieu     du quart aux trois quarts
     debut      les premières pages                 fin        la dernière ligne droite
     relecture  tout est écrit
     ecriture   tant qu'il reste des pages à écrire : partout, sauf en relecture
     texte      dès qu'il y a des pages : partout, sauf au départ
     retour     plus une page depuis une semaine    bientot    l'échéance est dans les trois semaines
     courage    la date est serrée, ou passée : on encourage, sans plaisanter et sans parler de retard
   Une ligne dans la bonne liste, et c'est fait. Dans « tous », rien qui ne parle que d'université.

   Ton : pince-sans-rire, tendre, jamais moqueur. On rit avec celles et ceux qui écrivent, pas d'eux.
   Court : 150 signes pour une note, 75 pour une image, 50 pour une case de bingo. Ni tiret ni émoji.
============================================================ */

/* ============================================================
   LES NOTES DE BAS DE PAGE — celle du jour, sous le tableau de bord
============================================================ */
export const NOTES = {
  tous: {
    toujours: [
      "La rédaction, c'est 1 % d'inspiration et 99 % de tasses de café.",
      "Ne comptez pas les jours. Le Journal s'en charge.",
      "Si l'ordinateur plante, c'est un signe : allez boire un café. Puis vérifiez la sauvegarde.",
      "Votre chat pense que vous travaillez bien. Il dort sur le clavier pour le prouver.",
      "La procrastination, c'est votre cerveau qui dit « je réfléchis encore ». Donnez-lui cinq minutes. Pas six.",
      "Chaque « Ctrl+S » est une petite prière. Faites-la souvent.",
      "L'IA m'a conseillé d'aller prendre l'air pour débloquer mes idées. Elle n'a pas complètement tort.",
      "Avec l'IA, on écrit dix pages en une heure. Les corriger prend trois jours. C'est ce qu'on appelle le progrès.",
      "Écrire avec l'IA, c'est conduire avec un GPS : vous tenez le volant, et parfois il dit de tourner dans le lac.",
      "Personne n'a jamais regretté d'avoir écrit une page. Pour le tiroir rangé à la place, les avis divergent.",
      "Les bonnes idées viennent sous la douche. Le carnet, lui, est resté dans la cuisine.",
      "Le silence est précieux. Un téléphone dans une autre pièce aussi.",
      "Quarante onglets ouverts, un seul utile. Vous savez lequel.",
      "Échéance (n. f.) : date à partir de laquelle on commence vraiment.",
      "Version finale (loc.) : nom du fichier juste avant « version finale 2 ».",
      "Reformuler (v.) : réécrire la même phrase jusqu'à ce qu'elle se rende.",
      "Vacances (n. f. pl.) : période où l'on culpabilise dans un cadre agréable.",
      "Pause (n. f.) : moment où arrivent les meilleures idées, loin de tout clavier.",
      "Clavier (n. m.) : objet que l'on nettoie surtout les jours où l'on devrait écrire.",
      "Motivation (n. f.) : arrive en général dix minutes après le début. Rarement avant.",
      "Correcteur orthographique (n. m.) : collègue sûr de lui, qui a tort une fois sur trois.",
    ],
    ecriture: [
      "Dans six mois, vous vous remercierez d'avoir écrit aujourd'hui.",
      "Écrire trois pages aujourd'hui, c'est trois de moins demain. Voilà pour les mathématiques.",
      "Un paragraphe par jour, et le texte avance même les jours sans.",
      "« J'écris demain » est une phrase complète, mais ce n'est pas un chapitre.",
      "Parler de son texte à table ne compte pas comme une page. Dommage, on aurait fini.",
      "Une phrase bancale se répare. Une phrase absente, beaucoup moins.",
      "On a rarement le temps d'écrire. On écrit quand même, et le temps s'arrange.",
    ],
    depart: [
      "Le secret ? Commencer. Le reste, c'est de la persévérance et du thé.",
      "Il n'y a pas de vent favorable pour qui ne sait où il va. Vous, vous avez un plan. Provisoire, mais un plan.",
      "La première phrase n'a pas besoin d'être bonne. Elle a besoin d'être écrite.",
      "On peut commencer par le milieu. Personne ne vérifiera.",
      "Page blanche (n. f.) : page qui attend. Elle n'est pas pressée, elle.",
      "Écrivez une phrase que vous effacerez demain. C'est déjà une phrase.",
      "L'IA a fait un plan en trois secondes. Comprendre pourquoi il était faux a pris trois semaines.",
      "Commencer mal est permis. Dans la phrase, c'est « commencer » le mot important.",
      "Le bureau est rangé, les crayons sont taillés, le thé est chaud. Il ne reste plus qu'une chose à faire.",
      "Titre provisoire (n. m.) : titre définitif qui l'ignore encore.",
      "Dix lignes aujourd'hui, et vous ne pourrez plus jamais dire que vous n'avez pas commencé.",
      "Demain (adv.) : jour idéal pour commencer, depuis toujours.",
    ],
    debut: [
      "Chaque page écrite est une victoire. Même la page 3. Surtout la page 3.",
      "Les premières pages sont les plus lentes. Ensuite, on sait où sont les virgules.",
      "La page d'hier est très bien. N'y touchez plus, écrivez celle d'aujourd'hui.",
      "Relire le début, c'est tentant. Écrire la suite, c'est mieux.",
      "Vous avez déjà écrit plus de pages que la plupart des gens qui « ont un projet d'écriture ».",
      "Un texte long, c'est plein de petits textes courts qui se suivent.",
      "Premier jet (n. m.) : version que personne ne lira, et sans laquelle il n'y aura rien à lire.",
      "Vous avez un début. Beaucoup de projets s'arrêtent juste avant.",
      "Élan (n. m.) : ce que l'on prend en écrivant, jamais en attendant.",
      "Le plan va changer. C'est même à ça qu'on reconnaît un plan.",
      "Un trou dans le texte ? Écrivez « à compléter » et continuez. Tout le monde fait ça.",
      "Au début, on compte les lignes. Bientôt, vous compterez les chapitres.",
    ],
    milieu: [
      "Rome ne s'est pas faite en un jour, mais on y posait des briques tous les jours.",
      "Un chapitre fini est une montagne franchie. Retournez-vous deux secondes : la vue est belle.",
      "« En cours de rédaction » est un statut très honorable. Portez-le avec fierté.",
      "Le milieu est long. C'est sa définition.",
      "Vous connaissez votre texte mieux que quiconque. C'est pour ça qu'il vous agace.",
      "On ne voit plus le début, pas encore la fin. C'est exactement là qu'on avance.",
      "Milieu (n. m.) : endroit où l'on se demande qui a eu cette idée. C'était vous, et elle était bonne.",
      "Vous avez le droit de sauter le passage qui coince. Il sera encore là demain, et vous serez plus loin.",
      "Les jours sans inspiration donnent les mêmes pages que les autres. À la relecture, on ne voit pas la différence.",
      "Un jour, cette partie aura l'air d'avoir été facile.",
      "Plateau (n. m.) : ce que l'on prend pour une panne, et qui est en fait une route.",
      "Personne n'applaudit au milieu d'un chapitre. On devrait.",
      "Vous n'êtes pas en panne, vous êtes au milieu. Ça se ressemble beaucoup.",
    ],
    fin: [
      "Relire pour la dix-septième fois le même chapitre, c'est de la discipline. Pas de l'obsession. Promis.",
      "Vous avez coupé quatre pages ? C'est encore du travail. Pleurez un peu, c'est permis.",
      "Il reste beaucoup moins à écrire que ce que vous avez déjà écrit. Relisez cette phrase.",
      "Dernière ligne droite (loc.) : ligne qui fait encore quelques virages.",
      "Fini vaut mieux que parfait. « Parfait » n'a jamais rien rendu à l'heure.",
      "C'est toujours près de la fin qu'on trouve d'excellentes idées pour le début. Notez-les, et continuez.",
      "Écrivez la fin, même vite. Un texte qui a une fin se corrige beaucoup mieux.",
      "Vous avez déjà écrit des choses plus difficiles que ce qui reste.",
      "Presque (adv.) : mot préféré des gens qui ont presque fini.",
      "On ne vous demande plus « tu commences quand ? » mais « c'est bientôt fini ? ». C'est un progrès.",
      "Gardez cette nouvelle idée pour un autre texte. Celui-ci est presque plein.",
    ],
    relecture: [
      "Relecture (n. f.) : activité consistant à découvrir une coquille dans le titre.",
      "Lire à voix haute : la méthode qui attrape les phrases trop longues, et un peu les voisins.",
      "Laissez reposer deux jours. Comme la pâte, et pour les mêmes raisons.",
      "Vous trouverez une coquille juste après l'envoi. Tout le monde en trouve une. Elle est prévue.",
      "C'est écrit. Ce qui reste s'appelle des détails, même quand ils sont nombreux.",
      "Cherchez le mot que vous répétez toujours. Il y en a toujours un. « Toujours », par exemple.",
      "Relisez en partant de la dernière partie : pour une fois, elle aura droit à un œil frais.",
      "Faites relire par quelqu'un d'autre. Vous, vous lisez ce que vous vouliez écrire.",
      "Point final (n. m.) : signe de ponctuation le plus difficile à placer.",
      "Enlever une virgule, puis la remettre : c'est le signe que le texte est prêt.",
      "Vous pouvez dire « j'ai fini d'écrire ». Essayez à voix haute, ça fait du bien.",
      "Police, marges, numéros de page : c'est le moment. Enfin le moment.",
    ],
    retour: [
      "Le texte n'a pas bougé. Il n'a ni rancune, ni agenda.",
      "On ne rattrape pas deux semaines. On écrit dix lignes, et on est de nouveau dedans.",
      "Relisez la dernière page, corrigez une phrase. Voilà, vous avez repris.",
      "Reprendre (v.) : commencer, mais avec de l'avance.",
      "L'absence se termine à la première phrase. C'est rapide, finalement.",
      "Pas besoin d'expliquer où vous étiez. Le Journal n'a rien demandé.",
      "La culpabilité n'a jamais écrit une ligne. Vous, si.",
      "Vos pages sont toutes là. On les a gardées au chaud.",
      "Dix minutes suffisent pour aujourd'hui. Demain sera déjà plus facile.",
      "Tous les textes longs ont des trous dans leur calendrier. Personne ne les voit à la lecture.",
    ],
    courage: [
      "Une page aujourd'hui vaut mieux que dix pages promises pour dimanche.",
      "La partie la plus facile d'abord : elle donne l'élan pour les autres.",
      "Un passage imparfait se corrige. Il suffit qu'il existe.",
      "Vingt-cinq minutes, le téléphone dans une autre pièce : c'est déjà une vraie séance.",
      "Ce qui est écrit est écrit. Personne ne vous reprendra ces pages.",
      "Un texte plus court et fini vaut mieux qu'un long texte en attente.",
      "Dites à quelqu'un ce que vous écrirez aujourd'hui. À deux, on s'y tient mieux.",
      "Arrêtez-vous au milieu d'une idée : demain, vous saurez par où commencer.",
      "Relisez votre dernière phrase : elle sait souvent quelle est la suivante.",
      "Dix lignes comptent. Elles comptent même un peu plus les jours difficiles.",
    ],
    bientot: [
      "La date approche. Elle a toujours fait ça, mais maintenant ça se voit.",
      "D'abord ce qui manque, ensuite ce qui pourrait être plus beau. Dans cet ordre, ça passe.",
      "Une partie courte et finie vaut mieux qu'une partie brillante et absente.",
      "Gardez une marge pour l'impression ou l'envoi. Les machines sentent la peur.",
      "Ce n'est plus le moment de changer de plan. L'ancien était très bien, d'ailleurs.",
      "Panique (n. f.) : énergie de très bonne qualité, à brancher directement sur le clavier.",
      "Dormez. Les pages écrites à 3 h se réécrivent à 10 h.",
      "Faites la liste de ce qui manque. Elle est plus courte sur le papier que dans votre tête.",
    ],
  },

  these: {
    toujours: [
      "Un doctorat sans café, c'est comme une thèse sans bibliographie : ça ne tient pas.",
      "Chaque note de bas de page est une preuve d'amour pour votre sujet.",
      "Le Wi-Fi de la BU est lent, mais pas autant que le temps entre deux relectures.",
      "La direction de thèse est comme le yéti : on en parle beaucoup, on cherche sa trace, on la voit rarement.",
      "Ma direction a répondu à mon mail en moins d'un mois. Je note ça dans mes percées historiques.",
      "Votre direction est en conférence à Barcelone, puis à Lisbonne, puis à Tokyo. La thèse, elle, attend ici.",
      "Question posée à ma direction en septembre. Réponse attendue pour le prochain printemps.",
      "« On se voit la semaine prochaine ? » C'était il y a six semaines.",
      "« C'est pour quand, un vrai travail ? » Question servie à chaque repas de Noël, entre le plat et la bûche.",
      "« Et ça sert à quoi, exactement ? » Question posée par 100 % de la famille à 100 % des repas.",
      "« Tu fais encore tes études ? À ton âge ! » Tata Monique, inchangée depuis le début du doctorat.",
      "« Tu fais de la recherche ? Et tu cherches quoi ? » Bonne question, tonton. Très bonne question.",
      "« Donc on te paie pour lire des livres ? » Oui. Non. En fait, c'est compliqué.",
      "Tout le monde croit que vous êtes encore à l'école. C'est presque vrai, mais avec des impôts.",
      "Les cinq étapes du doctorat : enthousiasme, doute, panique, déni, soutenance. Vous en êtes où ?",
      "Le syndrome de l'imposteur ? Votre cerveau n'a pas encore reçu le mémo. Il était pourtant en copie.",
      "L'IA invente des références. Moi, des dates de dépôt. On se comprend.",
      "Comité de suivi (n. m.) : réunion annuelle où l'on jure que, cette fois, le calendrier est réaliste.",
      "Directeur, directrice (n.) : personne très disponible entre deux colloques.",
      "Note de bas de page (n. f.) : lieu où vivent les meilleures idées et les plus longues phrases.",
      "Financement (n. m.) : durée officielle de la thèse. À ne pas confondre avec sa durée réelle.",
      "Séminaire (n. m.) : lieu où l'on apprend à hocher la tête avec profondeur.",
      "Article (n. m.) : chapitre de thèse qui a réussi.",
      "Zotero (n. pr.) : logiciel que l'on promet d'utiliser correctement à la prochaine thèse.",
      "Colloque (n. m.) : trois jours de voyage pour quinze minutes de parole et une très bonne question.",
      "Appel à communications (n. m.) : ce qui tombe toujours la semaine où l'on écrivait enfin.",
    ],
    ecriture: [
      "On peut écrire après une réunion de labo. Pas longtemps, pas très bien, mais on peut.",
    ],
    depart: [
      "Un voyage de mille lieues commence par un seul pas. Et une thèse par une seule page.",
      "La thèse, c'est quatre ans à répondre à des questions que personne ne vous a posées. Bienvenue.",
      "J'ai expliqué ma thèse à mes parents. Ils m'ont conseillé de passer un concours.",
      "Problématique (n. f.) : question que l'on formule en dernier et que l'on présente en premier.",
      "Cadrage (n. m.) : période où tout semble possible. Profitez-en, prenez des photos.",
      "Lire encore un article avant d'écrire : le piège est aussi vieux que l'article.",
      "Votre sujet ne tient pas en une phrase ? Rassurez-vous, il a quatre ans pour y arriver.",
      "Hypothèse (n. f.) : certitude en sursis.",
    ],
    debut: [
      "Une thèse se mange comme un éléphant : une bouchée à la fois.",
      "Votre état de l'art est si complet que vous citez des articles oubliés par ceux qui les ont écrits.",
      "Votre hypothèse de départ a survécu six mois. Félicitations, la moyenne est plus basse.",
      "État de l'art (n. m.) : art de citer deux cents personnes pour expliquer qu'on n'est d'accord avec aucune.",
      "Terrain (n. m.) : endroit où la réalité refuse poliment de confirmer l'hypothèse.",
      "Corpus (n. m.) : ce qui était « presque constitué » il y a deux ans.",
      "Première année : celle où l'on change de sujet. Deuxième année : celle où l'on change de plan.",
      "Vos premières pages sont chez votre direction. Elles sont entre de bonnes mains, ou dans une bonne pile.",
    ],
    milieu: [
      "Votre bibliographie fait peur à vos amis. C'est bon signe.",
      "La soutenance, c'est l'épreuve finale. Vous avez tous les chapitres pour vous entraîner.",
      "Les données ne mentent pas. Parfois, elles se trompent juste un peu.",
      "Votre direction écrit « à retravailler » ? Traduction : vous êtes sur la bonne voie.",
      "La thèse, c'est un marathon. Aujourd'hui, un pied devant l'autre. Ça suffit.",
      "Onze mois de travail, trois semaines d'attente. Réponse : « Intéressant. »",
      "Quarante pages envoyées. Retour : « Pas mal. » On peut vivre trois mois sur un « pas mal ».",
      "Changer de question tous les six mois : ailleurs, on dit « pivot ». Ici, on dit « recherche ».",
      "Votre thèse aura un jour sa place sur une étagère. Choisissez déjà l'étagère.",
      "Vous ne racontez plus votre sujet pendant les repas. C'est le signe que vous le maîtrisez.",
      "Bibliographie (n. f.) : liste des livres que l'on aurait aimé avoir le temps de lire.",
      "Résultats (n. m. pl.) : ce que l'on a trouvé en cherchant autre chose.",
      "Un article vient de paraître sur votre sujet exact. Il dit autre chose. Ils disent toujours autre chose.",
    ],
    fin: [
      "Votre introduction sera parfaite le lendemain de la soutenance. C'est une loi de la nature.",
      "Votre thèse va changer le monde. Même si personne ne le sait encore, à part vous.",
      "Plan (n. m.) : document provisoire depuis le premier jour, définitif la veille du dépôt.",
      "Annexes (n. f. pl.) : là où reposent en paix trois mois de travail.",
      "L'expertise n'est pas le point de départ, c'est la destination. Vous y êtes presque.",
      "Discussion (n. f.) : chapitre où l'on se répond à soi-même, avec des références.",
      "Rapporteur n° 2 (n. m.) : lecteur qui, lui, a trouvé la page 214.",
      "Bientôt, on ne vous demandera plus « ça avance ? » mais « et maintenant ? ». Savourez.",
    ],
    relecture: [
      "Soutenance (n. f.) : trois heures pour résumer cinq ans à cinq personnes, dont deux ont tout lu.",
      "Résumé (n. m.) : exercice consistant à faire tenir cinq ans en 1 700 signes, espaces comprises.",
      "Pot de thèse (n. m.) : seule partie de la soutenance dont tout le monde se souvient.",
      "Il reste la bibliographie à vérifier. Toute la bibliographie. Mettez de la musique.",
      "Remerciements (n. m. pl.) : seules pages que toute la famille lira.",
      "Vous connaissez ce texte par cœur. Le jury, lui, va le découvrir. C'est un avantage.",
      "Dépôt (n. m.) : clic de trois secondes, préparé pendant quatre ans.",
      "Personne au monde n'en sait autant que vous sur votre sujet. C'est presque officiel.",
    ],
  },

  memoire: {
    toujours: [
      "Un stage, des cours, un mémoire, une vie. Choisissez-en trois.",
      "Le binôme de BU est une institution : on ne se parle pas, on se surveille, on avance.",
      "« Tu le rends quand, ton mémoire ? » La question préférée de celles et ceux qui n'en écrivent pas.",
      "« Et ça sert à quoi, exactement ? » Question posée par 100 % de la famille à 100 % des repas.",
      "Votre direction de mémoire a écrit « à préciser » dans la marge. Elle n'a pas précisé quoi.",
      "Le Wi-Fi de la BU est lent, mais pas autant que la réponse à votre dernier mail.",
      "L'IA invente des références. Moi, des dates de rendu. On se comprend.",
      "Le syndrome de l'imposteur ? Votre cerveau n'a pas encore reçu le mémo. Il était pourtant en copie.",
      "Mémoire (n. m.) : document que l'on porte en soi pendant un an et que le jury lit en une soirée.",
      "Directeur, directrice de mémoire (n.) : personne qui suit douze mémoires et se souvient très bien du vôtre.",
      "Stage (n. m.) : période où l'on n'écrit pas son mémoire, pour de très bonnes raisons.",
      "Séminaire (n. m.) : lieu où l'on apprend à hocher la tête avec profondeur.",
      "Note de bas de page (n. f.) : lieu où vivent les meilleures idées et les plus longues phrases.",
      "Groupe de messages de la promo (n. m.) : endroit où tout le monde est en retard. Donc tout va bien.",
      "Partiels (n. m. pl.) : excellente raison de ne pas écrire, deux fois par an.",
      "Zotero (n. pr.) : logiciel que l'on découvre la veille du rendu.",
      "Place à la BU (n. f.) : chose rare, que l'on réserve d'un simple pull posé sur une chaise.",
    ],
    depart: [
      "Un mémoire se mange comme un éléphant : une bouchée à la fois. Un éléphant de taille raisonnable, disons.",
      "La problématique tient en une phrase. La trouver prend trois mois. C'est le tarif normal.",
      "« J'ai presque fini mon plan » est une phrase qui a déjà servi.",
      "Plan détaillé (n. m.) : promesse faite en janvier.",
      "Vous avez un sujet. Il paraît que c'était le plus long à choisir.",
      "Ouvrez le document, écrivez « Introduction ». Voilà, le mémoire existe.",
      "Lire encore un article avant d'écrire : le piège est aussi vieux que l'article.",
    ],
    debut: [
      "Cadre théorique (n. m.) : cadre dans lequel on n'a pas encore mis le tableau.",
      "Les partiels sont passés. Le mémoire, lui, attendait sagement son tour.",
      "Vous avez cité trois personnes dans le même paragraphe. Elles ne se seraient jamais parlé autrement.",
      "Revue de littérature (n. f.) : art de résumer trente articles en ayant l'air de les avoir tous lus.",
      "Vingt lignes par jour, et le rendu devient une formalité. Une longue formalité.",
      "Votre direction a validé le plan. Vous avez donc le droit de le changer.",
    ],
    milieu: [
      "Le mémoire est dû en juin. En mai, on découvre que juin arrive vite.",
      "Entretien (n. m.) : quarante minutes d'échange, six heures de retranscription.",
      "Les données ne mentent pas. Parfois, elles se trompent juste un peu.",
      "Votre hypothèse ne tient plus ? Félicitations, c'est un résultat.",
      "Méthodologie (n. f.) : partie où l'on explique que tout était prévu.",
      "Quelqu'un de votre promo aurait déjà fini. C'est une rumeur. C'est toujours une rumeur.",
      "Vous savez enfin expliquer votre sujet en deux phrases. Personne n'en demande une troisième.",
      "Votre bibliographie s'allonge. Vos soirées aussi.",
    ],
    fin: [
      "Quatre-vingts pages, annexes non comprises. Les annexes, elles, comprennent tout.",
      "Votre introduction sera parfaite le lendemain du rendu. C'est une loi universelle.",
      "Un mémoire fini vaut mieux qu'un mémoire parfait. Les deux n'ont jamais été vus ensemble.",
      "Relire son mémoire, c'est découvrir quelqu'un qui écrivait à 2 h du matin.",
      "Annexes (n. f. pl.) : là où reposent en paix trois semaines de travail.",
      "Conclusion (n. f.) : partie où l'on « ouvre », juste au moment de fermer.",
      "Date de rendu (n. f.) : horizon qui avance vers vous sans prévenir.",
    ],
    relecture: [
      "Normes de présentation (n. f. pl.) : document de huit pages lu la veille du rendu.",
      "Remerciements (n. m. pl.) : seule page que tout le monde lira.",
      "La soutenance dure vingt minutes. Votre sujet, lui, vous le connaissez par cœur.",
      "Le sommaire automatique se met à jour d'un clic. Ou il se venge.",
      "Reliure (n. f.) : moment où l'on découvre que la page 12 est à l'envers.",
      "La bibliographie : les dates, les italiques, les points. Puis allez marcher.",
      "Résumé (n. m.) : dix lignes écrites en dernier et lues en premier.",
      "Jury (n. m.) : quelques personnes qui ont surtout envie que ça se passe bien.",
    ],
  },

  rapport: {
    toujours: [
      "Un dossier rendu à l'heure est un dossier commencé en avance. Vous êtes là : c'est bon signe.",
      "« Ce stage m'a beaucoup apporté » : phrase vraie, mais qui ne fait pas une page.",
      "Décrire ses missions sans écrire « diverses tâches » : tout l'art du rapport.",
      "Rapport de stage (n. m.) : récit de deux mois, rédigé en deux soirs.",
      "Missions (n. f. pl.) : ce que l'on a fait, raconté comme si c'était prévu.",
      "Convention de stage (n. f.) : seul document signé à temps.",
      "Tuteur, tutrice (n.) : personne à qui l'on promet un brouillon pour vendredi.",
      "Réunion (n. f.) : endroit où l'on a surtout appris où était la machine à café.",
      "Machine à café (n. f.) : véritable siège social de l'entreprise.",
      "Polyvalence (n. f.) : mot qui veut dire que l'on a aussi changé le toner.",
      "Compétence (n. f.) : chose que l'on savait faire sans savoir que ça s'appelait comme ça.",
      "Travail de groupe (n. m.) : dossier dont une seule personne connaît le mot de passe.",
      "Mail professionnel (n. m.) : trois lignes, quarante minutes.",
    ],
    ecriture: [
      "Une page par jour, et le rapport est bouclé avant la panique. C'est mathématique.",
    ],
    depart: [
      "Un rapport de stage se rédige pendant le stage. C'est ce que tout le monde dit après.",
      "Vous avez tenu un carnet pendant le stage ? Non. Personne. C'est normal.",
      "Commencez par présenter la structure : vous la connaissez mieux que son propre site.",
      "La page de garde est prête ? Alors le plus joli est fait. Passons au reste.",
      "Racontez une journée type, comme à quelqu'un qui n'y connaît rien. Voilà votre premier brouillon.",
      "Consignes (n. f. pl.) : deux pages qui évitent d'en réécrire dix. Relisez-les.",
    ],
    debut: [
      "« Présentation de l'entreprise » : la partie la plus facile à écrire, donc la plus longue.",
      "L'organigramme est en page 4. Vous y avez passé une après-midi.",
      "Structure d'accueil (n. f.) : entreprise dont on découvre l'histoire le jour où il faut l'écrire.",
      "Vingt pages hors annexes. On commence donc par les annexes.",
      "Notez tout ce que vous avez fait, même le plus petit. C'est là que se cachent les missions.",
      "Organigramme (n. m.) : dessin où l'on cherche sa propre case. Elle n'y est pas.",
    ],
    milieu: [
      "Vous en êtes au cœur du rapport. Et la personne qui sait tout là-dessus, c'est vous.",
      "Un exemple précis vaut trois phrases sur « l'esprit d'équipe ».",
      "Difficulté rencontrée (n. f.) : catastrophe de mars, racontée calmement en juin.",
      "Dites ce que vous avez raté, puis ce que vous avez compris. C'est la partie qu'on lit vraiment.",
      "Analyse (n. f.) : moment où « j'ai fait » devient « j'ai compris ».",
      "La première moitié est faite. La seconde connaît maintenant le chemin.",
      "« En entreprise, il faut s'adapter » : vrai, vague, à remplacer par un exemple.",
    ],
    fin: [
      "La conclusion s'écrit en dernier. L'introduction aussi, en réalité.",
      "Le rapport est à rendre lundi. Le dimanche soir est un moment très productif.",
      "Bilan personnel (n. m.) : partie où l'on apprend que l'on a « gagné en autonomie ».",
      "Annexes (n. f. pl.) : seule partie du rapport qui grossit sans effort.",
      "Il ne manque que l'ouverture. Non, pas « l'avenir nous le dira ».",
      "Encore une partie, et vous pourrez parler d'autre chose que de ce stage.",
    ],
    relecture: [
      "Les remerciements : première page du rapport, dernière chose à laquelle on pense.",
      "Le sommaire automatique fait gagner une heure. Apprendre à le faire en prend deux. Faites-le quand même.",
      "Sommaire (n. m.) : document provisoire jusqu'à l'impression.",
      "Vérifiez l'orthographe des noms de famille. Puis vérifiez-la encore.",
      "Votre tuteur ou votre tutrice lira le rapport. Enfin, l'introduction et la conclusion.",
      "Agrandir les marges ne trompe personne. Personne n'a jamais cessé d'essayer.",
      "Lisez seulement les titres, à la suite : ils doivent raconter le stage à eux seuls.",
    ],
  },

  livre: {
    toujours: [
      "« Et il parle de quoi, ton livre ? » Vous avez trois phrases. Elles changent chaque semaine.",
      "Relire à voix haute : la méthode la plus sûre pour inquiéter ses voisins et améliorer ses dialogues.",
      "Les gens qui publient des livres ont un secret : ils les ont finis.",
      "Votre carnet d'idées est plein. Votre manuscrit en est jaloux.",
      "Vous avez ouvert le manuscrit, relu la veille, changé une virgule. C'est une séance.",
      "Entendu dans le bus, noté sur le téléphone : un dialogue de sauvé.",
      "Inspiration (n. f.) : visiteuse qui passe surtout pendant que l'on travaille.",
      "Personnage secondaire (n. m.) : celui qui finit par voler le livre.",
      "Adverbe (n. m.) : mot que l'on retire, généralement.",
      "Manuscrit (n. m.) : fichier que l'on sauvegarde à trois endroits et que l'on n'ouvre à aucun.",
      "Recherches (n. f. pl.) : ce que l'on dit faire quand on regarde des vidéos de bateaux depuis une heure.",
    ],
    ecriture: [
      "Un roman s'écrit une page à la fois. Les jours fastes, deux.",
      "Écrire souvent, même peu. Les livres finis sont faits de « même peu ».",
      "« J'attends l'inspiration » est le nom poli d'une pause. Elle arrive plus vite quand on écrit.",
      "Personne n'attend ce livre. C'est une liberté immense, et une excellente raison de se fixer une échéance.",
      "Mille mots aujourd'hui. Ou cent. Cent, c'est déjà cent de plus qu'hier.",
    ],
    depart: [
      "Le premier jet a le droit d'être mauvais. Sa seule obligation, c'est d'exister.",
      "Incipit (n. m.) : première phrase, écrite en dernier.",
      "Commencez par la scène que vous avez envie d'écrire. Le chapitre 1 attendra.",
      "Le titre viendra. En attendant, « Roman_v1.docx » fait très bien l'affaire.",
      "Cette histoire attend dans votre tête depuis des années. Elle a hâte de prendre l'air.",
      "Synopsis (n. m.) : exercice consistant à dire en une page ce que l'on n'a pas encore écrit en trois cents.",
    ],
    debut: [
      "Vos personnages n'en font qu'à leur tête. C'est bon signe : ils existent.",
      "On ne corrige pas une page blanche. On corrige très bien une page ratée.",
      "Le chapitre 1 a été réécrit sept fois. Le chapitre 12 attend son tour, sans rancune.",
      "Un personnage vient de changer de prénom. Prévenez le chapitre 2.",
      "Le ton hésite encore ? Donnez-lui trois pages, il se détendra.",
      "Prologue (n. m.) : chapitre que l'on écrit en premier et que l'on coupe en dernier.",
    ],
    milieu: [
      "Le milieu du livre est un marécage. Tout le monde le traverse. On en sort par la page suivante.",
      "Quand une scène s'endort, faites entrer quelqu'un.",
      "Vos personnages se parlent sans vous. Notez vite.",
      "Supprimer un chapitre entier, c'est encore écrire. Ça fait mal, mais c'est écrire.",
      "Intrigue secondaire (n. f.) : histoire qui devait tenir en deux pages.",
      "Vous savez enfin de quoi parle votre livre. Ce n'était pas du tout prévu.",
      "Cohérence (n. f.) : ce qui manque au personnage qui s'assoit deux fois de suite.",
      "Le plan disait autre chose ? Le plan n'avait pas encore rencontré vos personnages.",
    ],
    fin: [
      "Vous connaissez la fin, vos personnages aussi. Il ne reste qu'à les y conduire.",
      "Un jour, quelqu'un lira cette phrase sans savoir qu'elle vous a coûté une matinée.",
      "Dénouement (n. m.) : moment où l'on retrouve tous les fils laissés au chapitre 3.",
      "On met toujours deux chapitres de trop pour dire au revoir. On coupera plus tard.",
      "Épilogue (n. m.) : façon élégante de ne pas finir tout de suite.",
      "La fin résiste ? Écrivez trois fins. L'une des trois saura se faire remarquer.",
    ],
    relecture: [
      "Réécriture (n. f.) : ce que l'on appelle écrire, à partir de la deuxième fois.",
      "Bêta-lecteur, bêta-lectrice (n.) : personne courageuse à qui l'on dit « sois honnête » en espérant le contraire.",
      "Laissez le manuscrit deux semaines dans un tiroir. Il en ressort avec des défauts tout neufs.",
      "Cherchez « soudain » dans votre texte. Voilà votre après-midi.",
      "Quatrième de couverture (n. f.) : dix lignes plus difficiles que le livre.",
      "Vous avez écrit un livre. Relisez cette phrase autant de fois que nécessaire.",
      "Premier cercle (n. m.) : les trois personnes qui liront avant tout le monde. Choisissez-en une qui dit la vérité.",
    ],
  },

  autre: {
    toujours: [
      "Votre texte ne rentre dans aucune case. C'est même celle que vous avez cochée.",
      "« Tu écris quoi, en fait ? » Vous avez le droit de répondre « c'est une longue histoire ».",
      "Brouillon (n. m.) : texte qui a encore tous les droits.",
      "Lecteur, lectrice (n.) : personne qui ne saura jamais combien de temps ce paragraphe a pris.",
      "Idée (n. f.) : chose très claire jusqu'au moment où on l'écrit.",
      "Carnet (n. m.) : objet que l'on achète neuf à chaque projet, l'ancien étant à moitié vide.",
      "Synonymes (n. m. pl.) : on entre pour un mot, on ressort vingt minutes plus tard.",
      "Paragraphe (n. m.) : idée qui a trouvé un logement.",
    ],
    ecriture: [
      "Un texte long se finit comme il a commencé : une page après l'autre.",
      "On n'écrit jamais « quand on aura le temps ». On écrit aujourd'hui, un peu.",
      "Une page par semaine, et dans un an vous en aurez cinquante-deux. C'est déjà un petit livre.",
      "Écrire, c'est surtout réécrire. Mais il faut bien commencer par écrire.",
    ],
    depart: [
      "Le plus dur est d'ouvrir le document. C'est fait.",
      "Dites à voix haute ce que vous voulez raconter, puis écrivez exactement ça.",
      "Pour qui écrivez-vous ? Pensez à une seule personne, et parlez-lui.",
      "Commencez par ce que vous savez déjà. Le reste suivra, vexé d'avoir été oublié.",
      "Le sujet est trop vaste ? Prenez-le par le coin le plus intéressant.",
    ],
    debut: [
      "Le plan est provisoire. Le texte aussi, jusqu'au dernier jour.",
      "Votre texte a une voix, maintenant. Laissez-la parler avant de la corriger.",
      "Trois pages, c'est déjà trop long pour un mail. C'est donc que vous écrivez.",
      "Introduction (n. f.) : ce que l'on écrit en premier et que l'on remplace en dernier.",
      "Les premières pages servent à trouver le ton. Les suivantes, à s'en servir.",
    ],
    milieu: [
      "Le texte commence à savoir où il va. Suivez-le un moment.",
      "Digression (n. f.) : passage préféré de la personne qui écrit.",
      "Vous avez assez de pages pour vous perdre dedans. C'est donc un vrai texte.",
      "Une partie résiste ? Racontez-la d'abord à quelqu'un, puis notez ce que vous avez dit.",
      "Transition (n. f.) : phrase chargée de faire croire que tout était prévu.",
    ],
    fin: [
      "Chute (n. f.) : dernière phrase. On la cherche partout, elle est souvent trois lignes plus haut.",
      "Le texte est presque là. Ne lui ajoutez pas une aile, finissez le toit.",
      "On peut couper le meilleur passage s'il ne sert à rien. Gardez-le dans un coin, il resservira.",
      "Il manque une fin. Vous l'avez déjà en tête, elle attend son tour.",
      "Encore quelques pages, et vous pourrez parler de ce texte au passé.",
    ],
    relecture: [
      "Titre (n. m.) : trois mots, trois semaines.",
      "Enlevez une phrase par page. Personne ne la réclamera.",
      "Donnez-le à lire à quelqu'un qui dit la vérité. Gentiment, si possible.",
      "Publier (v.) : appuyer sur un bouton après l'avoir regardé pendant une heure.",
      "Vous l'avez fait. Le texte existe, du premier mot au dernier.",
    ],
  },
};

/* ============================================================
   L'IMAGE À PARTAGER — la légende, à la première personne. Elle sera lue par des gens qui
   ne connaissent pas le Journal : rien d'allusif.
============================================================ */
export const CAPTIONS = {
  tous: {
    depart: [
      "J'ai ouvert le document. C'est un grand pas.",
      "La page blanche me regarde. Je la regarde aussi.",
      "Le titre est provisoire. Moi aussi.",
      "Mon bureau n'a jamais été aussi bien rangé.",
      "Zéro page, mais une très belle police.",
      "J'ai dit à tout le monde que j'écrivais. Il faut y aller, maintenant.",
    ],
    debut: [
      "J'ai fait un plan. Il est beau. Il ne sera jamais respecté.",
      "La première partie est écrite. Le monde est à moi.",
      "J'écris. Enfin, je tape sur des touches. C'est bon signe.",
      "Ce n'est pas un sprint, c'est une randonnée. En tongs.",
      "Le café est mon coauteur. Il ne relit rien.",
      "J'ai écrit une page. J'en ai parlé à tout le monde.",
    ],
    milieu: [
      "J'ai envie d'élever des chèvres. Je n'ai pas de chèvres.",
      "Je mange un éléphant, une bouchée à la fois. Il est grand.",
      "J'ai peur de mon document. Il contient trop de « à compléter ».",
      "Je vois la lumière au bout du tunnel. C'est peut-être un train.",
      "Mon texte est comme un vieux meuble : bancal, mais je l'aime bien.",
      "Je cours un marathon sur une chaise.",
      "Je creuse une galerie. J'espère qu'il y a de l'or au bout.",
      "Le nombre de pages augmente. Le nombre de cafés aussi.",
    ],
    fin: [
      "J'ai plus de pages écrites que de pages restantes. C'est de la magie.",
      "Le document est devenu très gros. Je lui parle doucement.",
      "Je relis la même phrase pour la centième fois. Elle a gagné.",
      "La fin approche. J'ai envie de pleurer. De joie, j'espère.",
      "J'ai une date de fin. Une vraie. Elle me regarde.",
      "Presque fini. Je le dis depuis trois semaines, mais là, c'est vrai.",
    ],
    relecture: [
      "La conclusion est écrite. C'est la fin. Ou le début.",
      "C'est fini. Enfin presque. Il reste les corrections.",
      "L'éléphant est mangé. Une bouchée à la fois.",
      "C'est fait. Je vais pouvoir dormir.",
      "Le document est prêt. J'ai peur d'appuyer sur « Envoyer ».",
      "Tout est écrit. Je cherche la coquille. Elle me cherche aussi.",
    ],
  },
  these: {
    depart: [
      "Ma direction m'a souri aujourd'hui. C'est inquiétant.",
      "J'ai déjà lu trois résumés. Grosse journée.",
      "Je suis en phase de cadrage. Surtout de mon canapé.",
      "Quatre ans, ça laisse le temps. C'est ce qu'on dit au début.",
    ],
    debut: [
      "Je commence à comprendre mon sujet. Un peu. Pas du tout.",
      "J'ai trouvé la référence parfaite. Elle est en allemand.",
      "Ma bibliographie est plus longue que ma thèse.",
      "J'ai rêvé que ma thèse était un chat. Elle m'ignorait.",
    ],
    milieu: [
      "Mes amis se marient. Moi, j'ai une thèse. Et des cernes.",
      "Le cadre théorique est rédigé. Je n'y comprends toujours rien.",
      "« Alors, cette thèse ? » Alors, elle avance.",
      "Ma thèse et moi, c'est sérieux. On vit ensemble.",
    ],
    fin: [
      "Ma direction a répondu. Je n'ose pas ouvrir le mail.",
      "Je rédige la discussion. Surtout avec moi-même.",
      "On me demande la date de soutenance. J'ai presque une réponse.",
      "Ma thèse pèse plus lourd que mon ordinateur.",
    ],
    relecture: [
      "J'ai une thèse. Me voilà créature de légende.",
      "Je choisis le traiteur du pot de thèse. Chacun ses priorités.",
      "Ma thèse est écrite. Ma famille n'y croyait plus. Moi non plus.",
      "Bientôt la soutenance. Je m'entraîne devant une plante verte.",
    ],
  },
  memoire: {
    depart: [
      "J'ai un sujet de mémoire. Il est large comme l'océan.",
      "J'ai déjà lu trois résumés. Grosse journée.",
      "Je suis en phase de cadrage. Surtout de mon canapé.",
      "J'ai installé Zotero. C'est un début.",
    ],
    debut: [
      "J'ai trouvé la référence parfaite. Elle est en allemand.",
      "Ma bibliographie est plus longue que mon mémoire.",
      "Mon mémoire et moi, on apprend à se connaître.",
      "J'ai une place à la BU. Je n'en bouge plus.",
    ],
    milieu: [
      "Le cadre théorique est rédigé. Je n'y comprends toujours rien.",
      "Je rêve en Times New Roman, taille 12.",
      "Je connais les horaires de la BU par cœur.",
      "Mon mémoire avance. Ma vaisselle, moins.",
    ],
    fin: [
      "Ma direction a répondu. Je n'ose pas ouvrir le mail.",
      "Je rédige la discussion. Surtout avec moi-même.",
      "Mes annexes sont magnifiques. Personne ne les lira.",
      "La soutenance approche. J'ai repassé une chemise, c'est dire.",
    ],
    relecture: [
      "J'ai un mémoire. Et très peu de souvenirs de ce semestre.",
      "Mon mémoire est écrit. Le sommaire, lui, résiste.",
      "Je vais enfin répondre à mes messages de mars.",
      "À imprimer, à relier, à fêter. Dans cet ordre.",
    ],
  },
  rapport: {
    depart: [
      "Le stage est fini. Le rapport commence à me regarder.",
      "Page de garde : terminée. Rapport : bientôt.",
      "J'ai retrouvé mes notes de stage. Trois lignes.",
      "J'ai lu les consignes. Deux fois. Par prudence.",
    ],
    debut: [
      "Je présente l'entreprise. Je la découvre en même temps.",
      "L'organigramme est fait. Je n'y suis pas, mais il est beau.",
      "J'ai transformé « j'ai fait des photocopies » en une demi-page.",
      "Mon rapport a une introduction. Elle est très polie.",
    ],
    milieu: [
      "Je raconte mes missions. On dirait que je dirigeais tout.",
      "J'écris « polyvalence ». Je pense « photocopieuse ».",
      "Mon rapport avance plus vite que l'imprimante du bureau.",
      "J'ai placé « cœur de métier ». Me voilà dans le monde du travail.",
    ],
    fin: [
      "J'écris le bilan. J'ai « gagné en autonomie ».",
      "Plus que la conclusion. Elle ouvrira sur l'avenir, forcément.",
      "Les annexes sont prêtes. Elles font la moitié du poids.",
      "Je découvre que le dimanche soir est très productif.",
    ],
    relecture: [
      "Rapport terminé. J'ai vérifié tous les noms trois fois.",
      "Le sommaire est à jour. Que personne ne touche à rien.",
      "J'ai écrit les remerciements. En plus, c'était sincère.",
      "Mon rapport est écrit. Mon stage a enfin un sens.",
    ],
  },
  livre: {
    depart: [
      "J'écris un livre. Pour l'instant, j'en parle très bien.",
      "J'ai acheté un carnet. Le livre est pratiquement fait.",
      "J'ai la première phrase. Il m'en manque quelques autres.",
      "Mes personnages attendent. Ils ont l'air patients.",
    ],
    debut: [
      "Mon personnage principal a changé de prénom. Deux fois.",
      "Le premier chapitre existe. J'ai prévenu ma famille.",
      "J'ai imaginé la couverture. Il reste le livre.",
      "J'écris dans un café. Tout le monde peut le voir.",
    ],
    milieu: [
      "Mes personnages ne m'obéissent plus. C'était prévu ?",
      "J'ai supprimé un chapitre. On n'en parle pas.",
      "Je traverse le marécage du milieu. J'ai de bonnes bottes.",
      "Mon livre sait des choses que je ne lui ai pas dites.",
    ],
    fin: [
      "Je connais la fin. Je ne dirai rien.",
      "J'ai du mal à quitter mes personnages. Eux aussi, je crois.",
      "Dernier chapitre. J'écris lentement, exprès.",
      "J'ai trouvé la dernière phrase. Il me manque celles d'avant.",
    ],
    relecture: [
      "J'ai écrit un livre. Je me le répète plusieurs fois par jour.",
      "Premier jet terminé. Il paraît que ça commence maintenant.",
      "J'ai cherché « soudain » dans le texte. Quarante-deux fois.",
      "Qui veut lire ? Dites la vérité. Enfin, pas toute.",
    ],
  },
  autre: {
    depart: [
      "J'ai un projet d'écriture. Il a déjà son dossier.",
      "Je sais ce que je veux dire. Il reste à l'écrire.",
      "Tout est dans ma tête. Elle est un peu encombrée.",
    ],
    debut: [
      "Mon texte a commencé. Il prend ses marques.",
      "J'ai écrit trois pages. J'en garde une. C'est une bonne moyenne.",
      "J'ai trouvé le ton. Je ne bouge plus.",
    ],
    milieu: [
      "Mon texte avance. Je le suis de près.",
      "J'écris entre deux choses à faire. C'est fou ce qu'il y a de place.",
      "Trois parties, une digression. La digression est la meilleure.",
    ],
    fin: [
      "Il manque la fin. Je crois que je l'ai dans ma poche.",
      "Je tourne autour de la dernière phrase. Elle fait semblant de dormir.",
      "Encore quelques pages. J'ai déjà prévenu les gens.",
    ],
    relecture: [
      "C'est écrit. Je n'y touche plus. Sauf cette virgule.",
      "Mon texte est fini. Il faut que je le présente à des gens.",
      "Relu à voix haute. Les voisins ont aimé.",
    ],
  },
};

/* ============================================================
   LA LIGNE DU JOUR — sous l'objectif du jour. {n} : un nombre de jours ; {wd} : le jour de la semaine ;
   {The} : « La thèse », « Le livre »…
============================================================ */
export const DAY_LINES = {
  // Objectif atteint : la phrase commence toujours par « Objectif du jour atteint. »
  reached: {
    toujours: [
      "Vous pouvez refermer votre document la tête haute.",
      "Le reste de la journée vous appartient (en théorie).",
      "Ce qui viendra en plus sera un cadeau.",
      "On peut s'arrêter là. C'est même conseillé.",
      "Votre texte est plus long que ce matin. Lui aussi l'a remarqué.",
    ],
    debut: ["Une page de plus au début, ça se voit tout de suite.", "Le début prend forme."],
    milieu: ["Le milieu vient de raccourcir.", "C'est avec des jours comme celui-ci qu'on en sort."],
    fin: ["Il reste moins qu'hier. C'est tout l'intérêt.", "La fin vient de se rapprocher."],
  },
  // Sous « Jour de repos »
  rest: [
    "{The} aussi a droit à sa pause.",
    "Rien à faire ici, et c'est très bien comme ça.",
    "Les idées, elles, continuent toutes seules.",
  ],
  // Rien d'écrit encore : de quoi oser
  depart: [
    "Dix lignes suffisent pour commencer. Même provisoires.",
    "La première page est la plus dure. Ensuite, on la relit en souriant.",
    "Commencez où vous voulez : personne ne saura dans quel ordre.",
  ],
  // Tout est écrit : on ne demande plus de pages
  relecture: [
    "Place à la relecture : une partie par jour, et c'est vite fait.",
    "Place à la relecture. Commencez par la partie que vous aimez le moins.",
    "Place à la relecture. À voix haute, les phrases trop longues se dénoncent toutes seules.",
  ],
  // Trois jours d'écriture sans une page, puis au bout de deux semaines : on tend la main, sans reproche ni plaisanterie
  gone: [
    "Dernière page notée il y a {n} jours. Dix minutes aujourd'hui, et c'est reparti.",
    "Dernière page notée il y a {n} jours. Une phrase suffit pour reprendre le fil.",
  ],
  long: [
    "Dernière page notée il y a {n} jours. Rien n'est perdu : tout est encore là.",
    "Dernière page notée il y a {n} jours. On reprend où l'on s'était arrêté, même par trois lignes.",
  ],
  streak: [
    "{n} jours de suite. Le prochain n'a besoin que d'une phrase.",
    "{n} jours de suite. Le document commence à vous attendre.",
  ],
};

/* ============================================================
   LES ÉTAPES CLÉS — un quart, la moitié, trois quarts, la dernière page
============================================================ */
/* Quand il y a du retard, ou que la date est passée : le fait, et rien d'autre. */
export const PLAIN_MILESTONES = { 25: "Un quart est écrit.", 50: "La moitié est écrite.", 75: "Les trois quarts sont écrits." };
export const MILESTONES = {
  these: {
    25: "Premier quart rédigé. Le jury prend note.",
    50: "La moitié est derrière vous. Statistiquement, c'était la plus dure (source : aucune).",
    75: "Trois quarts. On commence à entendre le pot de thèse.",
    100: "Dernière page écrite. Restent la relecture, la mise en forme et le dépôt. Mais quand même : bravo.",
  },
  memoire: {
    25: "Premier quart rédigé. Votre direction peut dormir tranquille.",
    50: "La moitié. À ce stade, ce n'est plus un projet, c'est un mémoire.",
    75: "Trois quarts. La soutenance commence à ressembler à une vraie date.",
    100: "Dernière page écrite. Restent la relecture, la mise en forme et le rendu. Mais quand même : bravo.",
  },
  rapport: {
    25: "Premier quart rédigé. C'est noté, et c'est mérité.",
    50: "La moitié du rapport. Le stage avait l'air plus court, non ?",
    75: "Trois quarts. La ligne d'arrivée est en vue.",
    100: "Dernière page écrite. Restent la relecture, les annexes et le rendu. Mais quand même : bravo.",
  },
  livre: {
    25: "Premier quart écrit. Le livre existe un peu plus qu'hier.",
    50: "La moitié du livre. Les personnages ont pris leurs aises, vous aussi.",
    75: "Trois quarts. La fin n'est plus une idée, c'est un chapitre.",
    100: "Dernière page écrite. Le premier jet existe : tout le reste n'est que réécriture. Bravo.",
  },
  autre: {
    25: "Premier quart écrit. Ça commence à ressembler à quelque chose.",
    50: "La moitié est écrite. Le texte tient debout tout seul.",
    75: "Trois quarts. La ligne d'arrivée est en vue.",
    100: "Dernière page écrite. Restent la relecture et la mise en forme. Mais quand même : bravo.",
  },
};

/* Les jours d'écriture de suite. Un type d'écrit peut avoir les siens ; sinon, ceux de « tous ». */
export const STREAKS = {
  tous: {
    3: "3 jours de suite. C'est officiellement une habitude.",
    7: "7 jours de suite. Une semaine entière : ça s'appelle une routine.",
    14: "14 jours de suite. Pensez quand même à voir la lumière du jour.",
    21: "21 jours de suite. Votre document vous reconnaît quand vous arrivez.",
    30: "30 jours de suite. Un mois sans rater un jour : on s'incline.",
    50: "50 jours de suite. On devrait vous demander des autographes.",
    75: "75 jours de suite. À ce niveau, c'est la chaise qui vous attend.",
    100: "100 jours de suite. Trois chiffres. Le Journal se lève et applaudit.",
    150: "150 jours de suite. Votre entourage a fini par s'y faire.",
    200: "200 jours de suite. Il faudra bientôt vous étudier.",
    365: "365 jours de suite. Un an. Plus aucune blague, juste du respect.",
  },
  these: {
    7: "7 jours de suite. Même votre direction serait impressionnée (elle ne le dira pas).",
    30: "30 jours de suite. Le labo parle de vous, c'est certain.",
  },
  memoire: {
    7: "7 jours de suite. Même votre direction serait impressionnée (elle ne le dira pas).",
    30: "30 jours de suite. La BU devrait donner votre nom à une chaise.",
  },
};

/* ============================================================
   LE PRONOSTIC — la petite phrase qui commente la date de fin estimée (en avance, plus loin que prévu, en hausse…)
   sans jamais faire la morale ni parler de retard : une date, ça se rattrape. 110 signes au plus.
============================================================ */
export const PROGNOSIS = {
  tous: {
    none: [
      "Le pronostic attend vos premières pages. Lui aussi sait procrastiner.",
      "Pas encore de pronostic : il faut un peu de suivi pour faire une règle de trois.",
      "Deux semaines de suivi, et le Journal osera une date. Pas avant : il a sa déontologie.",
    ],
    early: [
      "Les premiers jours, le Journal observe et ne juge pas. Écrivez, il prend des notes.",
      "Une page ne fait pas un rythme. Deux semaines, si : le pronostic arrive.",
    ],
    done: [
      "Dernière page écrite. Prenez une minute : ça n'arrive pas tous les jours.",
      "C'est écrit. Ce qui suit s'appelle la relecture, et ça se fait avec du thé.",
    ],
    paused: [
      "Période sans rédaction : le pronostic vous attend, sans soupirer.",
      "En pause déclarée. La date ne bouge pas : elle non plus n'écrit pas en ce moment.",
    ],
    overdue: ["La date prévue est passée. Une date, ça se déplace ; un texte, ça s'écrit toujours page par page."],
    gain: [
      "Aujourd'hui, la fin s'est rapprochée. Elle fait ça à chaque bonne semaine.",
      "Journée productive : le calendrier vient de perdre une manche.",
      "C'est noté, et la date a bougé. Dans le bon sens, pour une fois qu'une date fait ça.",
    ],
    soon: [
      "La fin est à portée de semaine. Prévenez la famille : cette fois, c'est vrai.",
      "Dernière ligne droite. Vous pouvez commencer à choisir comment fêter ça.",
    ],
    ahead_big: [
      "À ce rythme, vous aurez le temps de relire. Voire de dormir.",
      "Une avance pareille, c'est suspect. Le Journal a recompté : c'est bien vous.",
    ],
    ahead: [
      "Dans les temps. Savourez : la phrase est rare.",
      "Dans les temps, avec un peu de marge pour les imprévus. Il y en aura.",
    ],
    exact: ["Pile à l'heure. Les astres ou la méthode, on ne saura jamais."],
    tight: [
      "À temps, de justesse. La relecture se fera dans le train, comme les meilleures.",
      "À l'heure, mais à bout de souffle. Un peu plus chaque semaine, et la relecture respire.",
    ],
    behind_small: [
      "À quelques jours près, vous y êtes. À l'échelle d'un texte long, une virgule.",
      "Deux bonnes semaines, et la date repasse du bon côté. Vous en avez déjà eu.",
      "Presque dans les temps. Il manque un dimanche pluvieux bien employé.",
    ],
    behind: [
      "Un peu loin, sur le papier. Bonne nouvelle : le papier, c'est vous qui l'écrivez.",
      "Le calendrier râle un peu. Une bonne semaine lui clouerait le bec.",
      "Une date, ça se négocie : celle-ci avance dès qu'une semaine est meilleure que les autres.",
    ],
    behind_far: [
      "La date paraît loin ? Quelques bonnes semaines la rapprochent de plusieurs mois. Vraiment : essayez.",
      "C'est loin, mais c'est une date. Hier encore, c'était « un jour ».",
    ],
    free: [
      "Une date de fin : vous avez enfin une réponse à « alors, ça avance ? ».",
      "Notez cette date quelque part. Vos proches voudront des comptes.",
    ],
    far: [
      "C'est loin. Mais une date lointaine vaut mieux qu'un « bientôt ».",
      "Rendez-vous lointain, mais ferme. Et il avance à chaque bonne semaine.",
    ],
    faster: [
      "Vous accélérez. Le document commence à s'inquiéter.",
      "Rythme en hausse. Quelqu'un a trouvé son plan.",
      "Ça accélère. À ce train, il faudra bientôt prévenir l'imprimeur.",
    ],
    slower: [
      "Petit coup de mou. Même au marathon, on marche aux ravitaillements.",
      "Le rythme baisse. Rien d'irréversible : la date se rattrape une page à la fois.",
      "Rythme en baisse. Écrire est une course de fond : on a le droit de reprendre son souffle.",
    ],
  },
  these: {
    early: [
      "Quelques jours de données, c'est mince. On a vu des articles publiés avec moins.",
      "Pronostic en préparation. Comme un résumé de colloque, il arrivera juste à temps.",
    ],
    done: [
      "Dernière page écrite. Il reste la bibliographie, mais ça, personne ne le compte.",
      "Rédaction terminée. Vous pouvez dire « soutenance » sans que la voix tremble.",
    ],
    overdue: ["La date prévue est passée. Une date, ça se déplace ; une thèse, ça s'écrit toujours page par page."],
    gain: [
      "Vous venez de gagner des jours de vie après la thèse. On les dit excellents.",
      "Des pages aujourd'hui. Quelque part, une date de soutenance vient de frémir.",
    ],
    soon: ["Dernière ligne droite. Vous pouvez réserver la salle pour le pot de thèse."],
    ahead_big: ["De l'avance, et pas qu'un peu. Ne l'ébruitez pas, on vous confierait des TD."],
    ahead: [
      "Dans les temps. Votre direction va croire à une erreur de calcul.",
      "En avance sur le calendrier. Savourez : c'est la phrase la plus rare du doctorat.",
    ],
    behind_small: ["À quelques jours près, vous y êtes. À l'échelle d'une thèse, une note de bas de page."],
    behind_far: ["À ce rythme, le jury aura le temps de changer de coiffure. À vous de le surprendre."],
    free: [
      "Une date de fin : vous avez enfin une réponse à « alors, cette thèse ? ».",
      "À ce rythme, la fin existe. C'est déjà plus que pour beaucoup de thèses.",
    ],
  },
  memoire: {
    done: ["Dernière page écrite. Il reste la bibliographie, mais ça, personne ne le compte."],
    gain: ["Des pages aujourd'hui. Quelque part, une date de soutenance vient de frémir."],
    soon: ["Dernière ligne droite. Repérez déjà où faire imprimer, tout le monde y va le même jour."],
    ahead_big: ["De l'avance sur un mémoire. Ne le dites pas à votre promo, ça ferait des envieux."],
    ahead: ["Dans les temps. Votre direction va croire à une erreur de calcul."],
    behind_small: ["À quelques jours près, vous y êtes. À l'échelle d'un mémoire, une note de bas de page."],
    behind: ["La date glisse un peu. Comme pour toute la promo, si l'on en croit la promo."],
    free: ["Une date de fin : vous avez enfin une réponse à « tu le rends quand ? »."],
  },
  rapport: {
    done: ["Dernière page écrite. Restent les annexes, qui attendaient ce moment."],
    gain: ["Des pages aujourd'hui. Votre dimanche soir vient de respirer."],
    soon: ["Dernière ligne droite. Vérifiez l'encre de l'imprimante, on ne sait jamais."],
    ahead_big: ["Cette avance, vous pouvez la mettre dans le bilan personnel, à « autonomie »."],
    ahead: ["Dans les temps. Une compétence de plus à noter : « sait tenir un délai »."],
    behind_small: ["À quelques jours près, vous y êtes. À l'échelle d'un rapport, un bon week-end."],
    free: ["Une date de fin : vous pouvez enfin promettre un brouillon pour vendredi."],
  },
  livre: {
    done: ["Dernière page écrite. Le livre existe, même si personne ne le sait encore."],
    gain: ["Des pages aujourd'hui. Vos personnages ont pris l'air."],
    soon: ["Le point final approche. Dites doucement au revoir à tout le monde."],
    ahead_big: ["De l'avance. Vous pourrez la dépenser en réécritures, elles sont gourmandes."],
    ahead: ["Dans les temps. Vos personnages sont étonnamment ponctuels."],
    behind_small: ["À quelques jours près, vous y êtes : le temps d'une scène qui s'étire."],
    free: ["Une date de fin : de quoi répondre à « il sort quand, ton livre ? ». Enfin, presque."],
    slower: ["Le rythme baisse. Vos personnages en profitent pour réfléchir."],
  },
  autre: {
    done: ["Dernière page écrite. Relisez-la une fois, juste pour le plaisir."],
    gain: ["Des pages aujourd'hui. Le projet est de moins en moins « un projet »."],
    soon: ["Dernière ligne droite. Pensez déjà à la première personne qui lira."],
    ahead: ["Dans les temps, et personne ne vous y obligeait. Chapeau."],
    behind_small: ["À quelques jours près, vous y êtes. Votre texte n'a rien remarqué."],
    free: ["Une date de fin. Le projet vient de devenir sérieux."],
  },
};

/* L'attente, quand un chapitre est chez la personne qui le relit depuis plus de trois semaines. */
export const GHOSTS = {
  tous: [
    "Pas de nouvelles, bonnes nouvelles ? Rien n'est moins sûr.",
    "Une relance polie n'a jamais fâché personne.",
    "Les bonnes lectures prennent du temps. Les autres aussi.",
  ],
  these: ["Le yéti n'a toujours pas été aperçu.", "Votre chapitre fait peut-être le tour des colloques."],
  memoire: ["Vous n'êtes peut-être que le douzième mémoire de la pile."],
  rapport: ["Il y a peut-être une réunion. Ou douze."],
  livre: ["Votre texte est peut-être sur une table de nuit. C'est un bel endroit."],
  autre: ["Votre texte est peut-être sur une table de nuit. C'est un bel endroit."],
};

/* ============================================================
   LE BINGO DE LA SEMAINE — neuf cases : deux de « tous », quatre du type d'écrit, et trois qui vont avec
   l'étape. Une case raconte ce qui a pu arriver cette semaine-là : pas de sommaire à qui n'a rien écrit.
============================================================ */
export const BINGO = {
  tous: {
    toujours: [
      "J'ai envisagé d'ouvrir une chèvrerie",
      "J'ai dit « j'avance bien » sans conviction",
      "J'ai travaillé le week-end « juste une heure »",
      "Syndrome de l'imposteur avant 10 h",
      "Un café de trop, une idée de moins",
      "Une idée géniale sous la douche (oubliée depuis)",
      "J'ai ouvert le document. Puis le frigo.",
      "Le chat s'est assis sur le clavier",
      "J'ai expliqué mon sujet, on a changé de sujet",
      "« Alors, ça avance ? »",
    ],
    ecriture: [
      "J'ai rangé mon bureau au lieu d'écrire",
      "J'ai écrit une vraie belle phrase",
      "J'ai écrit dix minutes, et ça a suffi",
      "J'ai perdu une phrase avant de la noter",
    ],
    texte: [
      "J'ai relu trois fois la même phrase",
      "J'ai nommé un fichier « version finale 3 »",
      "J'ai supprimé plus que je n'ai écrit",
    ],
    depart: [
      "J'ai choisi la police avant d'écrire",
      "J'ai dit « je m'y mets demain »",
      "J'ai taillé tous mes crayons",
      "J'ai enfin parlé de mon projet à quelqu'un",
      "J'ai trouvé un titre provisoire",
      "J'ai regardé une vidéo sur « comment écrire »",
      "J'ai écrit une toute première phrase",
      "J'ai créé un dossier, puis un sous-dossier",
      "J'ai ouvert un document vide. Il l'est resté.",
      "J'ai trouvé ma première phrase dans la rue",
    ],
    debut: [
      "J'ai relu le début au lieu d'écrire la suite",
      "J'ai réécrit mon plan (encore)",
      "J'ai écrit « à compléter » et j'ai continué",
      "J'ai annoncé mon nombre de pages à quelqu'un",
      "J'ai changé l'ordre des parties",
      "J'ai fêté une toute petite page",
      "J'ai trouvé un mot que j'utilise beaucoup trop",
      "J'ai compté mes pages au lieu d'en écrire",
      "J'ai écrit trois lignes. J'en ai gardé deux.",
      "J'ai dit « ça avance », et c'était vrai",
      "J'ai cherché par quel bout continuer",
      "J'ai relu la page 1. Pour la dixième fois.",
    ],
    milieu: [
      "J'ai oublié ce que je voulais dire",
      "J'ai sauté le passage qui coince",
      "J'ai dit « j'en suis au milieu », les yeux vagues",
      "J'ai trouvé un paragraphe écrit deux fois",
      "J'ai failli tout arrêter. Puis j'ai continué.",
      "J'ai relu une page. Elle était bien.",
      "J'ai déplacé le même passage trois fois",
      "J'ai relu mon plan comme celui d'un inconnu",
      "J'ai dit « plus que la moitié »",
      "J'ai écrit la suite sans relire le début",
      "J'ai trouvé la phrase qui manquait depuis mars",
      "J'ai expliqué où j'en étais. C'était long.",
    ],
    fin: [
      "J'ai dit « j'ai presque fini »",
      "J'ai eu une idée géniale. Beaucoup trop tard.",
      "J'ai relu l'introduction. Aïe.",
      "J'ai compté ce qu'il reste. Deux fois.",
      "J'ai refusé une sortie « pour finir »",
      "J'ai imaginé le jour d'après",
      "J'ai coupé une page que j'aimais bien",
      "J'ai commencé la conclusion. Elle a gagné.",
      "J'ai annoncé une date de fin. À voix haute.",
      "J'ai rouvert un chapitre « terminé »",
      "On m'a demandé « et après ? »",
      "J'ai écrit plus vite que d'habitude",
    ],
    relecture: [
      "J'ai trouvé une coquille dans mon titre",
      "J'ai enlevé une virgule. Je l'ai remise.",
      "J'ai lu tout haut. Les voisins aussi.",
      "Mon sommaire a bougé tout seul",
      "J'ai cherché un mot répété : 48 fois",
      "J'ai remis l'envoi à demain",
      "J'ai dit « c'est fini » à voix haute",
      "J'ai relu la même page sans la voir",
      "J'ai trouvé une phrase sans verbe",
      "J'ai changé un titre. Puis tous les autres.",
      "J'ai fait relire. Bilan : des virgules.",
      "J'ai relu à l'écran, puis sur papier",
    ],
  },
  these: {
    toujours: [
      "Ma direction a répondu « intéressant »",
      "On m'a demandé « et ça sert à quoi ? »",
      "Un article fait exactement ma thèse (en mieux)",
      "« C'est pour quand, la soutenance ? »",
      "J'ai ouvert Zotero. Puis je l'ai refermé.",
      "Un mail commençant par « Suite à notre échange »",
      "J'ai lu un article jusqu'au bout",
      "Une réunion qui aurait pu être un mail",
      "Séminaire : j'ai hoché la tête sans comprendre",
      "J'ai trouvé LA référence. Elle est en allemand.",
      "Le Wi-Fi de la BU m'a lâché·e",
      "« On en reparle la semaine prochaine »",
      "Dossier d'inscription : il manque une pièce",
      "On m'a présenté·e comme « encore étudiant·e »",
    ],
    ecriture: [
      "Ma bibliographie a grossi, pas mon texte",
    ],
    texte: [
      "J'ai changé la police de ma thèse",
      "J'ai écrit « cf. infra » sans savoir où",
      "Word a planté (ou LaTeX n'a pas compilé)",
      "J'ai cité quelqu'un que je n'ai pas fini de lire",
      "Une note de bas de page plus longue que la page",
    ],
    relecture: [
      "Il me manque un numéro de page dans une référence",
      "J'ai réécrit les remerciements (encore)",
      "On m'a demandé ce que je ferai après",
    ],
  },
  memoire: {
    toujours: [
      "« Tu le rends quand, ton mémoire ? »",
      "J'ai compté les jours avant le rendu",
      "J'ai relu les normes de présentation (enfin)",
      "Ma direction a répondu « à préciser »",
      "Un mémoire de l'an dernier fait le mien (en mieux)",
      "Plus une seule place à la BU",
      "J'ai ouvert Zotero. Puis je l'ai refermé.",
      "Quelqu'un de ma promo a déjà fini (paraît-il)",
      "Le Wi-Fi de la BU m'a lâché·e",
    ],
    ecriture: [
      "J'ai révisé un partiel au lieu d'écrire",
      "Mon binôme de BU a plus avancé que moi",
      "J'ai écrit les remerciements avant l'introduction",
      "J'ai calculé mes pages par jour. J'ai refermé.",
      "J'ai trouvé LA référence. Elle est en allemand.",
    ],
    texte: [
      "J'ai changé la police de mon mémoire",
      "J'ai mis à jour le sommaire (il a tout cassé)",
      "J'ai cité quelqu'un que je n'ai pas fini de lire",
    ],
    depart: [
      "J'ai promis un plan détaillé pour lundi",
      "J'ai trouvé une question. J'en ai trouvé huit.",
    ],
    debut: [
      "J'ai promis la première partie pour lundi",
    ],
    relecture: [
      "J'ai cherché où faire relier",
      "J'ai répété mon oral devant un miroir",
      "Il me manque une date dans la bibliographie",
    ],
  },
  rapport: {
    toujours: [
      "J'ai relu les consignes (enfin)",
      "« Et c'était bien, ce stage ? »",
      "J'ai retrouvé mes notes de stage (trois lignes)",
      "J'ai refait l'organigramme",
      "J'ai cherché l'histoire de l'entreprise",
      "J'ai recopié le nom d'un service. Deux fois.",
    ],
    ecriture: [
      "J'ai écrit « diverses missions »",
      "« Ce stage m'a beaucoup apporté »",
      "J'ai commencé par la page de garde",
      "On attend mon brouillon pour vendredi",
      "J'ai écrit un dimanche soir",
      "J'ai écrit les remerciements en premier",
      "J'ai placé « cœur de métier »",
    ],
    texte: [
      "J'ai écrit « autonomie » pour la quatrième fois",
      "J'ai compté les pages hors annexes",
      "J'ai agrandi les marges (un peu)",
      "J'ai mis à jour le sommaire (il a tout cassé)",
      "Une capture d'écran pour gagner une demi-page",
    ],
    relecture: [
      "J'ai vérifié tous les noms de famille",
      "J'ai imprimé. La page 12 est à l'envers.",
      "Les annexes sont plus longues que le rapport",
    ],
  },
  livre: {
    toujours: [
      "On m'a demandé « et il parle de quoi ? »",
      "J'ai noté une idée sur mon téléphone à 2 h",
      "J'ai « fait des recherches » tout l'après-midi",
      "J'ai imaginé la couverture",
      "J'ai préparé mon discours de remerciements",
      "J'ai acheté un nouveau carnet",
      "« Tu écris toujours ton livre ? »",
    ],
    ecriture: [
      "J'ai cherché un titre au lieu d'écrire",
      "J'ai écrit dans un café, pour l'ambiance",
      "Une scène écrite d'une traite",
    ],
    texte: [
      "J'ai réécrit la première phrase",
      "Un personnage a changé de prénom",
      "J'ai supprimé un chapitre entier",
      "J'ai changé de point de vue narratif",
      "J'ai lu un dialogue à voix haute",
      "J'ai compté mes mots trois fois",
      "J'ai retiré un adverbe, courageusement",
    ],
    debut: [
      "Mon plan n'a pas survécu au chapitre 3",
    ],
    milieu: [
      "Un personnage a pris une décision sans moi",
    ],
    relecture: [
      "Quelqu'un lit mon livre. Je fais semblant de rien.",
      "J'ai cherché « soudain » dans tout le livre",
      "J'ai écrit dix versions du résumé",
    ],
  },
  autre: {
    toujours: [
      "« Tu écris quoi, en fait ? »",
      "J'ai acheté un nouveau carnet",
      "J'ai noté une idée sur mon téléphone à 2 h",
      "J'ai changé de chaise. Ça n'a rien changé.",
      "On m'a conseillé un logiciel d'écriture",
      "J'ai trouvé un meilleur titre (pour l'instant)",
    ],
    ecriture: [
      "J'ai cherché un titre au lieu d'écrire",
      "J'ai écrit dans les transports",
      "J'ai écrit un dimanche soir",
      "Un paragraphe écrit d'une traite",
    ],
    texte: [
      "J'ai changé la police de mon texte",
      "J'ai montré une page à quelqu'un",
      "J'ai tout repris du début (encore)",
      "C'est plus long que prévu",
      "J'ai cherché un synonyme pendant vingt minutes",
      "J'ai lu une page à voix haute",
    ],
    fin: [
      "J'ai cherché « comment finir un texte »",
    ],
    relecture: [
      "J'ai demandé un avis. J'en ai eu trois.",
      "J'ai envoyé le mauvais fichier",
    ],
  },
};

/* ============================================================
   LES GRADES — le titre honorifique du moment. Les paliers sont les mêmes pour tout le monde.
============================================================ */
export const GRADE_STEPS = [0, 1, 10, 25, 40, 50, 65, 80, 95, 100];
export const GRADES = {
  these: ["Doctorant·e en phase d'incubation", "Auteur·e d'une première page (la plus dure)", "Défricheur·se de problématique",
    "Bâtisseur·se de chapitres", "Résident·e permanent·e de la BU", "Mi-thésard·e, mi-légende", "Spécialiste mondial·e de son propre sujet",
    "Rédacteur·rice en apnée", "À une virgule de la soutenance", "Docteur·e en puissance (restent les corrections)"],
  memoire: ["Étudiant·e en phase d'incubation", "Auteur·e d'une première page (la plus dure)", "Défricheur·se de problématique",
    "Bâtisseur·se de chapitres", "Résident·e permanent·e de la BU", "Mi-étudiant·e, mi-légende", "Spécialiste mondial·e de son propre sujet",
    "Rédacteur·rice en apnée", "À une virgule du rendu", "Diplômé·e en puissance (restent les corrections)"],
  rapport: ["Stagiaire en phase d'observation", "Auteur·e d'une première page (la plus dure)", "Explorateur·rice de l'organigramme",
    "Bâtisseur·se de parties", "Archiviste de ses propres missions", "Mi-stagiaire, mi-légende", "Spécialiste mondial·e de sa structure d'accueil",
    "Rédacteur·rice en apnée", "À une virgule du rendu", "Rapport bouclé (restent les annexes)"],
  livre: ["Auteur·e en phase d'incubation", "Auteur·e d'une première page (la plus dure)", "Dompteur·se de page blanche",
    "Bâtisseur·se de chapitres", "Habitant·e de son propre manuscrit", "Mi-auteur·e, mi-légende", "Seul·e à connaître la fin",
    "Écrivain·e en apnée", "À une virgule du point final", "Premier jet terminé (restent les réécritures)"],
  autre: ["Auteur·e en phase d'incubation", "Auteur·e d'une première page (la plus dure)", "Défricheur·se de plan",
    "Bâtisseur·se de chapitres", "Habitué·e de la page du matin", "Mi-auteur·e, mi-légende", "Spécialiste mondial·e de son propre sujet",
    "Rédacteur·rice en apnée", "À une virgule de la fin", "Texte terminé (restent les corrections)"],
};

/* ============================================================
   LA PROMO — de quoi lancer la conversation, les pseudonymes proposés, les titres du classement
============================================================ */
/** Dans le champ vide de la promo : une idée de message, selon l'étape. 30 signes au plus, pour tenir sur une ligne de téléphone. */
export const IDEAS = {
  depart: ["Dites bonjour", "Par où commencer ?", "Présentez-vous"],
  debut: ["Posez une question", "Une page à fêter ?", "Demandez un avis"],
  milieu: ["Posez une question", "Qu'est-ce qui coince ?", "Partagez une astuce"],
  fin: ["Que vous reste-t-il ?", "Une victoire à fêter ?", "Demandez un avis"],
  relecture: ["Fini ? Dites-le !", "Partagez une astuce", "Posez une question"],
};

export const PSEUDONYMS = {
  tous: ['Plan Provisoire', 'Version Finale 3', 'Guillemet Fermant', 'Point-Virgule', 'Erratum', 'Addendum', 'Sic',
    'Marge de 2,5 cm', 'Interligne 1,5', 'Chapitre Fantôme', 'Virgule Baladeuse', 'Coquille', 'Brouillon n° 4', 'Page 1 sur ?'],
  // Ceux de l'université, pour la thèse et le mémoire
  fac: ['Hypothèse Fragile', 'Corpus Rebelle', 'Annexe Oubliée', 'Terrain Glissant', 'Échantillon Biaisé', 'Postulat Douteux',
    'Variable Cachée', 'Bibliographie Sauvage', 'Note Infrapaginale', 'Ibid.', 'Op. cit.', 'Et al.', 'Cf. infra', 'Loc. cit.',
    'Problématique Mouvante', 'Méthodo Flottante', 'Concept Opératoire', 'Citation Tronquée', 'Tableau 12', 'Figure 3 bis',
    'Mot-Clé n° 6', 'Passim'],
  these: ['Rapporteur n° 2', 'Résumé en 1 700 signes'],
  memoire: ['Partiel de Janvier', 'Place à la BU', 'Plan Détaillé', 'Pull sur la Chaise'],
  rapport: ['Page de Garde', 'Annexe 7', 'Sommaire Automatique', 'Organigramme Flou', 'Convention Signée', 'Diverses Missions',
    'Machine à Café', 'Badge Visiteur', 'Réunion de 9 h', 'Open Space', 'Bilan Personnel', 'Stagiaire Anonyme'],
  livre: ['Premier Jet', 'Page Blanche', 'Incipit', 'Chapitre Un', 'Personnage Secondaire', 'Narrateur Douteux', 'Point de Vue',
    'Deus ex Machina', 'Ellipse', 'Prologue', 'Épilogue Provisoire', 'Quatrième de Couverture', 'Adverbe de Trop', 'Marque-Page',
    'Synopsis', 'Flash-Back', 'Fin Ouverte', 'Carnet Neuf'],
  autre: ['Premier Jet', 'Page Blanche', 'Carnet Neuf', 'Marque-Page', 'Fin Ouverte', 'Titre Provisoire', 'Digression', 'Note au Crayon'],
};

/** Deuxième et troisième de la semaine, dans la salle de chaque type d'écrit ('' : tout le monde). */
export const RANKS = {
  '': 'sur le podium', these: 'mention très honorable', memoire: 'mention très bien', rapport: 'félicitations de l\'équipe', livre: 'coup de cœur de la semaine', autre: 'sur le podium',
};
