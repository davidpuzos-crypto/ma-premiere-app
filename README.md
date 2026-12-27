# Le Journal de Bord

Application web (PWA) pour écrire et voir avancer un texte long, thèse, mémoire, rapport ou livre : https://lejournaldebord.org

Parti pris : peu de fonctions, mais soignées, et toutes sous les yeux. Le bureau de quelqu'un qui écrit sur la durée : le texte en rayon (un livre par chapitre, qui se surligne à mesure qu'on écrit), une saisie en un geste, et un peu d'humour pour tenir.

Deux façons de s'en servir, au choix de chacun·e et sans que l'une l'emporte sur l'autre : garder son document ailleurs (Word, LibreOffice, Google Docs…) et laisser le Journal le suivre sans rien en stocker, ou écrire directement ici, dans l'éditeur.

## Ce que fait l'application

**Pour tous les écrits**

L'arrivée tient en deux questions, une par écran. Qu'écrivez-vous : une thèse, un mémoire, un rapport, un livre ou autre chose. Où en êtes-vous : un document à suivre, un plan à taper ou à coller, un modèle de plan, ou le texte à écrire ici, tout de suite. Le nombre de pages est proposé d'après les usages et se change plus tard ; la date se donne au tableau de bord. Un seul mot de passe à taper, qu'on peut afficher.

Du type d'écrit, `work.js` en tire tout ce qui change : les mots de l'interface (on dépose une thèse, on rend un mémoire, on se fixe une échéance pour un livre), la personne qui relit, les journées sans pages, les modèles de plan. Les phrases suivent : grades, notes du jour, cases du bingo, légendes, pseudonymes (voir « Les phrases »). Le choix se change à tout moment avec la date de dépôt ou de rendu. Un compte d'avant la 6.0, qui n'a rien choisi, garde les mots de la thèse.

**Quatre endroits, et les liens entre eux**

La navigation tient en quatre pages, les mêmes dans la barre latérale (ordinateur) et dans les onglets du bas (téléphone) : « Ma thèse » (ou « Mon mémoire », « Mon livre »…) dit où l'on en est, « Écrire » contient les textes, « Agenda » le temps d'écriture et le calendrier (ce qui est fait, ce qui est prévu), « La promo » les autres. Chacune répond à une question, et une information ne se trouve qu'à un endroit. Le reste (bingo, partage, projets, réglages, aide, compte) est dans le menu. L'aide répond aux questions des premiers jours, chacune avec le bouton qui mène au bon endroit.

On passe de l'une à l'autre là où l'on en a besoin : un chapitre du plan ouvre son texte, la case d'un jour mène à ce jour dans le calendrier, le calendrier ramène au texte ou à la saisie des pages. Chaque page a son adresse (`#ecrire`, `#texte`, `#agenda`, `#promo`) : « Retour » fonctionne, et une page rechargée reste où elle était.

**Ma thèse, mon mémoire, mon livre : le tableau de bord**

- **Le bandeau** : l'avancement en grand, le grade du moment, puis trois faits sur une ligne : la dernière page à ce rythme, la date de rendu, le rythme en pages par semaine. L'avance se dit ; un retard ne se compte pas, les deux dates se lisent côte à côte. Les deux premières semaines, pas de verdict : seulement les pages à écrire par jour d'écriture et la date à laquelle finir pour garder le temps de relire. Le nombre total de pages se change en le touchant. « Détail » ouvre le calcul, une barre par semaine, et ce que rapporte une page écrite aujourd'hui.
- **Aujourd'hui** : objectif du jour calculé d'après le dépôt, bouton « +1 page » (« Mettre à jour mes pages » quand un document est suivi, « Écrire » quand on écrit ici, qui ramène au texte où l'on a écrit en dernier), qui vise la partie en cours : la dernière où des pages ont été notées, écrites ou lues dans le document. « J'ai écrit » compte par pages entières (une demi-page en dessous d'une page), pour aujourd'hui, hier ou un autre jour, dit d'avance ce qu'il va changer et s'annule. Partout, un nombre que l'on touche se remplace : pas besoin de l'effacer d'abord. Partout où l'on tape des pages écrites, « 400 mots » ou « 2 000 signes » se comprennent ; un nombre seul de plus de 40 pages se demande avant d'être noté (« 400 pages, ou 400 mots ? »). Quand beaucoup de pages arrivent ou partent d'un coup dans le plan, une question évite de fausser la journée : écrites aujourd'hui ou avant ; coupées, ou notées par erreur, et quel jour. La semaine jour par jour, dont la somme est le nombre annoncé, la série, puis une seule ligne pour la suite : un joker à poser pour la veille, le défi du jour, la prochaine séance.
- **Finir à temps** (« Modifier », à côté de la date) : la date du rendu (un jour, ou seulement le mois), le temps gardé pour relire, les jours où l'on écrit. Ces jours se choisissent par jour de la semaine ou un par un sur le calendrier (une semaine de vacances en moins, un samedi en plus). Le Journal répond aussitôt : tant de pages par jour d'écriture, et la date de la dernière page. Si c'est beaucoup, il le dit et propose ce qui aiderait ; si c'est plus que ce que l'on écrit ces temps-ci, « Voir mes options » en montre trois, chacune avec ses pages par semaine : garder la date, rendre plus tard, viser moins de pages. Rien ne change avant « Enregistrer ». Qui n'a pas de date y règle quand même ses jours d'écriture ; ils se touchent aussi dans les réglages.
- **Le texte en rayon** : un livre par chapitre, d'autant plus épais que le chapitre est long, surligné à hauteur de ce qui est écrit. La plante pousse avec la série ; après dix jours sans une page, une araignée s'installe.
- **Le plan** : chapitres et sous-parties, titres en entier, pages écrites et pages prévues. Les nombres se touchent pour être changés. Chaque ligne a son − et son +, assez grands pour le doigt au téléphone : ils notent une page de moins ou de plus. Sur un chapitre qui a des sous-parties, la page va à celle que l'on écrit, et le Journal dit laquelle. Le chapitre en cours dit pour quelle date le finir ; les autres le disent dans « Modifier mon plan ».
- **Modifier mon plan** (« Modifier », à côté de « Mon plan », ou le « ⋯ » d'une partie, qui ouvre la même fenêtre sur elle) : tout ce qui se change est là, au téléphone comme sur ordinateur, et s'enregistre à chaque geste. On touche une partie pour changer son titre, ses pages prévues ou sa place (« Monter », « Descendre », droit à une place, ou en glissant la poignée), en ajouter une juste après, la découper, la mettre dans un autre chapitre ou en faire un chapitre, la fusionner avec celle d'avant (pages prévues, pages écrites et textes ne font plus qu'un, sous un seul titre), ouvrir son texte, noter le statut de relecture (chez la direction, à corriger, validé) avec mail de relance, la supprimer.
  - *Le total prévient* : il reste au bas de la fenêtre, et dit avant même d'ajouter ce que cela change (« 104 pages, 14 de plus », puis « Il en faut 1,4 par jour au lieu de 1,1 » quand une date de rendu est réglée). « Garder 90 pages » le remet : ce qui reste à écrire se partage la différence, sans jamais descendre sous ce qui est écrit, ni toucher d'abord aux nombres qu'on vient de choisir.
  - *Les pages écrites restent écrites* : déplacer une partie ne change ni le total prévu ni le total écrit. Découper un chapitre commencé dit où vont ses pages et laisse les répartir ; un chapitre qui reçoit sa première sous-partie range ce qu'il contenait dans une autre, « …, début ».
  - *Coller un plan* : une ligne par chapitre, les sous-parties en retrait, avec un tiret ou numérotées 2.1 (ou 1, 2 sous des titres I, II), les pages entre parenthèses ou après une virgule. L'aperçu dit ce qui s'ajoute et ce qui est « déjà là » ; un plan collé, ou un modèle, complète le vôtre. Si tous vos titres s'y retrouvent, c'est le vôtre, collé de nouveau : il en prend la place et l'ordre, vos pages restent, « Annuler » le remet. Tant que rien n'est écrit, son total ne bouge pas ; des parties en plus s'y ajoutent avec leurs pages, et le message dit le nouveau total.
  - *Annuler* reprend les gestes un par un, même si l'on a refermé la fenêtre entre-temps, et ne remet que le plan : le temps noté par le chrono reste. Une partie qui a des pages se supprime en deux temps : la fenêtre dit d'abord ce que cela emporte, et « Annuler » reste douze secondes au tableau de bord. Une partie glissée à la souris depuis le tableau de bord revient de même (au doigt, on y fait défiler la page : l'ordre se change dans la fenêtre).
  - *Deux appareils* : entre deux gestes, la fenêtre reçoit ce que l'autre enregistre, au lieu de l'effacer.
- **Le plan et le texte se répondent** : une sous-partie renommée au plan l'est dans le texte de l'éditeur à son ouverture (et dans les exports), un titre changé dans le texte l'est au plan. Une partie déplacée au plan emporte son texte : son passage la rejoint dans l'autre chapitre, une sous-partie qui devient un chapitre a son propre texte, et les passages suivent l'ordre du plan. Le texte d'avant reste dans les versions, et une version restaurée laisse chaque passage là où le plan le range. Sans réseau, ou quand l'autre texte est ouvert dans un autre onglet, le passage attend et l'éditeur le dit. Rien de tout cela ne compte comme de l'écriture, ni comme de la coupe. Une sous-partie retirée du plan laisse son texte où il est ; ses pages passent à la voisine. La question posée avant de supprimer dit combien de mots sont gardés, et où les retrouver.
- **Synchro avec le document** : Word (`.docx`), LibreOffice (`.odt`), PDF (LaTeX, Overleaf, Pages, n'importe quel logiciel), Google Docs et Dropbox (par un lien de partage), LaTeX (`.tex`, plusieurs fichiers ou projet `.zip`), RTF, Typst, Markdown et ses cousins, texte simple, ou texte collé. Tout est lu sur l'appareil, rien n'est envoyé. Le Journal repère à quel niveau de titre sont les chapitres (titre de thèse en « Titre 1 », thèse en parties…), reconnaît les titres à leur mise en forme quand le document n'a pas de styles, propose le plan, et retient les choix faits pour ce document : les fois suivantes, un geste suffit. Les pages sont celles du document (voir « Compter les pages ») et vont au jour où le fichier a été enregistré. Un titre sans texte dessous ne compte pour aucune page. Un document pour tout le manuscrit, ou un par chapitre : au premier lien, une seule question le demande (« tout mon texte » ou « un seul chapitre ») ; on peut à tout moment en changer, ou l'oublier. Ensuite, le plan suit le document : un titre changé garde ses pages, une partie de plus y entre, une partie retirée ne compte plus. Un grand changement se montre d'abord, et l'objectif total ne bouge jamais sans un oui (voir « Le plan suit le document »). Sur Chrome et Edge, un fichier reste lié et se relit tout seul, sans même quitter la fenêtre ; un document lié par son lien se relit tout seul partout, téléphone compris. L'historique des synchros montre ce que chacune a changé, partie par partie, et la dernière s'annule d'un clic. Application installée : « Partager » vers le Journal depuis le téléphone, « Ouvrir avec » sur ordinateur.
- **Écrit, retravaillé, coupé** : à chaque synchro, le Journal compare les phrases du document à celles de la fois précédente et dit ce qui a été écrit, retravaillé et coupé. Les pages écrites restent écrites même si l'on coupe ailleurs le même jour, et une journée passée à réécrire compte dans la série.
- **Suivi en direct d'un Google Doc** : « Ouvrir mon document » ouvre le document dans un autre onglet. Pendant qu'on écrit, le Journal affiche les mots de la séance, ce qu'il reste pour l'objectif du jour, et fait entrer les pages au journal quand on pose le stylo. L'historique garde une ligne par séance, avec ses heures.
- **Méthodes d'écriture** (menu, bouton de la page « Agenda », « Je bloque » dans le menu « ⋯ » d'un texte, aide) : on dit ce qui coince, commencer, tenir, avancer ou relire, et trois méthodes s'affichent. Chacune tient en trois gestes, avec un bouton qui la met en route ici (lancer dix minutes, choisir son heure, ouvrir son texte, voir les salons), ce qu'on en sait vraiment et des liens. Après quatre jours sans écrire, la ligne sous la semaine propose de « Reprendre en douceur ». Rien n'est enregistré.
- **Mon bilan** (dans le menu) : une feuille A4 pour faire le point, à imprimer ou à envoyer à sa direction, à qui relit, à un proche. Son nom, le titre, les pages écrites, et une phrase dans une seule unité : les pages qu'il faut par semaine, celles des quatre dernières semaines et celles des douze dernières ; la dernière semaine, celles qui restent et pour quand. Puis ce qui s'est écrit depuis le dernier bilan parti, les chapitres en relecture et depuis quand, une question si l'on veut, le plan en une ligne par chapitre. Des faits, aucun verdict. L'écran, la feuille et le message disent la même chose ; les notes du mois ne partent que si on le demande. Avec douze chapitres aux longs titres, la feuille se resserre pour n'en faire qu'une (`fitSheet`). Le navigateur ne dit pas si l'on a imprimé ou refermé : un message dit que le prochain bilan comptera à partir d'aujourd'hui, et « Pas remis » revient dessus.
- **Plusieurs projets** (« Ajouter un projet » dans les Réglages ; « Mes projets » au menu dès qu'il y en a deux) : une thèse et un roman, un mémoire puis un rapport. Chacun a son plan, ses pages, son journal, ses documents et ses textes ; les défis, l'agenda et la série sont ceux de la personne. À partir de deux, des onglets au-dessus du tableau de bord passent de l'un à l'autre, et « Aujourd'hui » dit aussi ce qui a été écrit dans les autres. Avec un seul, rien ne change.
- **Un travail de groupe** (« Un travail de groupe » à l'arrivée, « Travail de groupe » dans « Mes projets ») : un rapport de projet, un mémoire à deux, un livre collectif. On le crée en trois écrans, on envoie un lien, et chaque personne voit ses parties avant même d'avoir un compte. C'est ensuite le même tableau de bord qu'un projet à soi, pour tout le monde (voir « Les écrits de groupe »).
- **Hors ligne et multi-appareils** : cache local, synchronisation en temps réel.

**Écrire (l'éditeur, facultatif)**

- **« Mes textes »** : tout ce qui est écrit ici sur une page, un texte par chapitre, avec ses mots, ses pages, sa dernière modification et ses versions enregistrées. En tête, le geste du moment : reprendre le dernier texte, ou écrire le chapitre où en est le travail. On rouvre, on renomme, on en commence un autre. Avec plusieurs projets, les mêmes onglets qu'au tableau de bord passent des textes de l'un à ceux de l'autre.
- **La feuille** : le texte s'écrit sur de vraies feuilles A4, l'une sous l'autre, avec leurs marges, leur numéro et les notes au bas de leur page. Une fenêtre étroite les montre en plus petit. Dix polices, tailles, couleurs, surlignage, gras, italique, souligné, barré, exposant et indice, titres, alignements, retraits, listes, citations, liens, sauts de page, typographie française (espaces insécables, guillemets), rechercher et remplacer, annuler. « Tout remplacer » montre d'abord chaque passage, dans tous les textes et les titres du plan ; on décoche ceux qui doivent rester, et « Annuler » les remet tous. Une mise en forme ne touche que le texte sélectionné ; sans sélection, elle vaut pour ce qu'on tape ensuite. La barre tient sur une ligne : ce qui sert tout le temps est visible, le reste se range sous « Aa » et « Insérer ».
- **Au téléphone** : le texte s'ouvre en grand, plein écran, prêt à écrire ; la page A4 est à deux touches. Les outils tiennent sur une ligne posée sur le clavier (style, gras, italique, liste, note, image, insérer), leurs panneaux s'ouvrent au-dessus de lui, et la ligne en cours reste toujours en vue. Le titre, en haut, ouvre la liste des titres du texte.
- **Notes de bas de page** : un bouton dans la barre. L'appel se numérote tout seul, la note s'écrit dans un cadre sous la ligne, se place en bas de la page à l'impression et devient une vraie note dans Word.
- **Citer depuis Zotero** : « Citer une source », en tête du menu « Insérer » (Ctrl+Alt+C au clavier) et dans une note vide. La première fois, on relie sa bibliothèque, synchronisée avec zotero.org, avec une clé qui permet seulement de lire, et l'on choisit un style sur des exemples (APA, ISO 690, notes en bas de page, IEEE, Vancouver). Ensuite, quatre touchers : on cherche par auteur, titre ou année, on touche la source, on ajoute la page si on veut, « Insérer ». L'aperçu dit exactement ce qui sera écrit, « Ibid. » compris. Toucher une citation propose « Modifier » et « Retirer ». Toutes suivent le style dans le livre entier, et la bibliographie s'ajoute seule au document exporté : au chapitre « Bibliographie » s'il existe, à la suite de ce qu'on y a écrit. « Citations et bibliographie », dans le menu « … » de l'éditeur, change le style et montre la liste avant l'export. La recherche se fait sur l'appareil, réseau ou pas.
- **Citations d'un document Word** (Zotero, Mendeley) : elles restent vivantes. Chacune est un bloc discret, qui s'efface, se déplace et se recopie d'un seul geste, sans perdre sa source ; à l'export en Word, Zotero les retrouve, avec la bibliographie. Si le document demande l'un des cinq styles du site, elles le suivent ensuite d'elles-mêmes ; un style voisin est proposé, sans être appliqué.
- **Montrer comment un texte s'est écrit** : à qui demande si un texte est de soi, une feuille à imprimer ou à envoyer, tirée des versions gardées : les jours, les mots ajoutés, les longs passages collés, les reprises (`trace.js`). Des faits datés, aucune conclusion.
- **Relecture** : dans le menu « … », une petite barre qui reste là pendant que l'on corrige. « Le style » montre une à une les formules toutes faites, avec une piste pour chacune ; « Plagiat » cherche tout le texte, ou tout le travail, dans HAL, Wikipédia et OpenAlex, montre chaque passage retrouvé avec sa source, compare à un document que l'on choisit, et relève les citations sans source et les phrases écrites deux fois. « Détecteur d'IA » signale les passages qui ressemblent à ce qu'écrit une IA, dans un texte, dans tout le travail ou dans un Word ou un PDF, et peut regarder pendant que l'on écrit : il se télécharge une fois (55 Mo) et lit sur l'appareil. Rien ne dit qui a écrit, rien ne part sans un oui, rien n'est enregistré dans le compte ni montré à d'autres.
- **Images** : un bouton dans la barre, coller ou déposer. On règle la taille en tirant un coin ou par trois tailles toutes faites, la place, la légende. Elles sont réduites sur l'appareil et leurs données de prise de vue (lieu, date) retirées.
- **Tableaux** : on choisit la taille, on remplit au clavier (Tab), et une petite barre apparaît tant qu'on est dans le tableau (lignes, colonnes, ligne de titre, fusion, largeurs). Un long tableau passe d'une page à l'autre entre deux lignes, et part en Word avec sa ligne de titre répétée.
- **« Enregistrer » et l'historique** : le texte est enregistré tout seul à chaque pause ; le bouton (ou Ctrl+S) en garde en plus une version. Une version automatique est aussi gardée toutes les dix minutes d'écriture, avant chaque import ou restauration, et quand un long passage est retiré. On peut les nommer, les relire (ce que le texte actuel n'a plus est en couleur, et la version s'ouvre là), les restaurer. Quand il y en a trop, les automatiques partent d'abord. Une page vidée (tout sélectionner, puis une touche de trop) le dit en haut, avec le nombre de mots qu'elle avait, et se remet d'un geste ; « Mes textes » écrit « Vidé à 16 h 38 » et garde ses versions à portée.
- **Le compte juste, pendant qu'on écrit** : mots, pages et objectif du jour. Les pages sont celles d'une feuille mise en page (police, corps, interligne et marges au choix), les mêmes sur tous les appareils. Ce qu'on y tape compte d'office et s'ajoute aux pages notées à la main : le plan et le journal se remplissent tout seuls (écrit, retravaillé, coupé).
- **Où vivent les textes** : dans le compte (ils suivent la personne d'un appareil à l'autre), sauf si l'on préfère l'appareil seulement (rien n'est alors envoyé). Une ligne le dit au premier texte, sans interrompre, et le choix se change à tout moment sous « Mes textes ». À la déconnexion, on peut effacer la copie d'un ordinateur partagé ; rien n'est effacé tant que le compte n'a pas tout reçu.
- **Entrer et sortir** : import et export Word (`.docx`), Markdown et texte, par chapitre ou pour tout le manuscrit ; impression et PDF par le navigateur. Tout exporté, le texte part avec une page de titre (titre, nom, une ligne libre, date) et un sommaire, d'office dès deux chapitres : dans Word, un vrai sommaire, déjà rempli avec les pages que le Journal calcule, et que Word sait remettre à jour (dans un long texte, quelques numéros peuvent être faux d'une page : on dit de le faire avant de rendre) ; à l'impression, sans numéros, puisque le navigateur coupe les pages à sa façon. Les parties encore vides peuvent y être nommées, « À écrire ». Relu par le Journal, ce fichier ne compte que le texte. « Envoyer à quelqu'un » et « Imprimer » sont dans le menu « … » du texte : ce texte ou tous, sans avoir à choisir un format. Au téléphone, le fichier Word part par le menu d'envoi ; là où ce menu ne prend pas les fichiers Word (Chrome sur Android) et à l'ordinateur, il se télécharge, et se joint à un message. Un document déjà suivi que l'on importe ici ne compte pas deux fois : ses chapitres retrouvent leur place, et le suivi passe aux textes. Ce qu'on colle depuis Word, LibreOffice, Google Docs ou un tableur garde ses listes, ses notes, ses tableaux et ses images.
- **Le même texte sur deux appareils** : le second qui ouvre le chapitre est prévenu. Si l'on a écrit des deux côtés, les deux textes se fondent phrase par phrase au retour du réseau (`fusion.js`) ; là où la même phrase a changé des deux côtés, l'autre rédaction reste deux semaines dans les versions, et un message le dit. À plusieurs, voir « Les écrits de groupe ».

**Agenda**

- **Écrire maintenant** : une durée, de 10 minutes à 2 heures, et « Commencer ». Le chrono part et ouvre l'éditeur ou le Google Doc relié, ou laisse la personne dans son logiciel. Dans l'éditeur, on voit ce qui reste (« Encore 18 min ») à côté de « Pause » ; il s'y lance aussi, sans quitter son texte. Ailleurs sur le site, une seule barre dit ce qui est en cours et ce qui reste, posée sur les onglets au téléphone, au pied du menu sur ordinateur : rien ne flotte sur la page, et la carte du jour ne le répète pas. On peut couper, reprendre, régler des pauses régulières. Il suit d'un appareil à l'autre, survit à une page fermée et s'arrête tout seul ; le temps écrit est noté.
- **En faire un défi quotidien** : proposé, jamais imposé, et surtout une fois qu'une séance est finie (« Recommencer demain »). On choisit la durée, les jours et l'heure ; elle est proposée d'après les habitudes (à défaut, l'heure qu'il est). Tant que personne ne l'a demandé, aucune séance n'est annoncée nulle part. Le temps passé à écrire ici ou dans un Google Doc suivi compte aussi, sans rien lancer.
- **Ma semaine et ma série** : un jour réussi se coche, la série additionne les jours d'écriture. Un joker par semaine et les pauses prévues la protègent ; un jour manqué, le joker se propose le lendemain, d'un geste, ici et au tableau de bord. Un défi réussi peut se raconter à la promo, si on le veut.
- **Un seul calendrier** : les jours passés montrent les pages écrites (la couleur suit le nombre : une demi-page, une page, deux pages et plus), les jours à venir les séances prévues, avec leur heure quand elle change de l'habitude. Au bout de chaque ligne, le total de la semaine ; à côté du mois, le sien. S'y ajoutent les rendez-vous, le dépôt et les pauses. Un jour sans rien reste blanc : il ne reproche rien.
- **Le jour choisi** : on touche un jour, son détail s'ouvre (au téléphone, il vient se montrer sous le calendrier, et le mois ne change pas sous le doigt), avec les parties où l'on a écrit et ce qu'on peut y faire : noter ses pages, écrire une note, ajouter une séance. « Corriger » change d'un seul geste le nombre de pages de la journée et celui de la partie, et dit avant ce que cela fera ; « Ces pages sont d'un autre jour » les déplace.
- **Mes séances** (« Régler ») : les jours où l'on écrit, l'heure et la durée. Un jour peut avoir son propre horaire, une séance se déplace ou se retire pour un seul jour. Tout s'enregistre au fil des changements.
- **Pauses** (terrain, colloque, congés…) : avant de l'ajouter, on lit ce qu'elle demandera aux autres jours (« il faudra 0,8 page au lieu de 0,7 »). La série ne casse pas, et rien n'est attendu ces jours-là. Après une semaine ou plus sans rien noter, le tableau de bord demande au retour « C'était une pause ? La noter », les deux dates déjà remplies ; le lendemain, il n'en reparle pas.
- **Mes notes** : les notes du jour et les journées de travail sans pages (terrain, lectures, colloque, plan, recherches… selon le type d'écrit), qui comptent dans la série.
- **Vers Google Agenda ou le téléphone** : un lien prérempli par événement, ou un fichier `.ics` (iPhone, Mac, Outlook), avec rappel. La fenêtre liste ce qui part, séances, rendez-vous et dépôt (ou la période visée, sur tout le mois), et chaque ligne se décoche ; elle rappelle d'enregistrer dans Google, sans prétendre que c'est fait. On peut y joindre les échéances des chapitres, un rappel de synchro et un point régulier avec la personne qui relit.

**La promo et le reste**

- **Bingo de la semaine** (dans la promo, sans avoir à la rejoindre) et note de bas de page du jour (sous « Aujourd'hui ») : les mêmes pour toutes les personnes qui écrivent la même chose et en sont au même point. Une grille ouverte ne change plus de la semaine.
- **Partager** : une image (post carré ou story) de son avancement ou de sa grille de bingo. À l'ordinateur elle se copie ou se télécharge, au téléphone elle part par le menu de partage ; si elle ne peut pas être dessinée, le même message part en mots. « Le dire à la promo » pose une publication dans le champ, à relire avant de l'envoyer. Les étapes qui comptent (25, 50, 75 et 100 %, une série de sept jours ou plus) proposent de partager, dans leur message. Pour la personne qui encadre, une ligne mène à « Mon bilan ».
- **La promo** (facultative, sous pseudonyme, à partir de 15 ans) : un fil avec une salle par type d'écrit, chacune avec sa photo. Une publication (victoire, question, astuce, coup de mou, avec son avancée si l'on veut : les chiffres qui partiront se lisent avant, et se retirent un à un) est une carte : un cœur, une bulle, la dernière réponse en aperçu. Parmi les quinze dernières publications, une question ou un coup de mou que personne n'a relevé depuis moins d'une semaine passe devant, avec une invitation à répondre. La bulle ouvre la discussion, qui se suit en direct, en plein écran sur téléphone ; on y répond à tout le monde ou à une personne, et un brouillon n'est jamais perdu. « Pour vous » rassemble les réponses reçues et la suite des discussions où l'on a écrit. Chaque membre peut se présenter en deux lignes et mettre une photo (soi, un dessin, son chat), proposées une fois sous le champ où l'on écrit, jamais exigées ; sans photo, ses initiales. On s'abonne, on encourage, et chaque fiche se consulte par un lien (sans la photo, si l'on n'est pas connecté). Personne n'est classé : la page dit combien de membres ont écrit cette semaine et, à partir de dix, propose un nombre de pages à atteindre tous ensemble. Chacun·e peut masquer un membre, signaler, supprimer ce qu'il ou elle a écrit, et tout retirer en partant. Tout se lit sans s'inscrire ; un cœur, une réponse ou un abonnement demande un pseudonyme, puis reprend là où l'on en était. Sur le tableau de bord, elle tient en une ligne : un rendez-vous qui approche, une réponse reçue, un salon ouvert, sinon ce qui s'est dit depuis la dernière visite, une question sans réponse d'abord ; et rien s'il n'y a rien. Elle reste invisible tant que les règles de sécurité ci-dessous ne sont pas publiées.
- **Écrire ensemble** (dans la promo) : une seule fenêtre, dans cet ordre : qui écrit en ce moment, le prochain rendez-vous, écrire tout de suite (30 min, 1 h ou 2 h), proposer une autre heure. Le lien d'un rendez-vous le met en premier. Chaque personne est chez elle, sur son texte ; tout le monde suit le même chrono, pauses comprises (cinq minutes toutes les vingt-cinq, au-delà de quarante minutes). Avant d'ouvrir un second salon, ou de proposer un second rendez-vous le même jour, on voit celui qui existe déjà. Une fois dedans, l'écran se repose : le chrono, ce que l'on s'est donné à écrire en titre, les autres et ce qu'elles écrivent, « Ouvrir mon texte » ; la discussion attend la pause, et dit que toute la promo peut la lire. Dans son texte, une ligne dit avec qui l'on écrit et quand vient la pause. Un salon qui s'ouvre s'annonce une seule fois, par une carte claire en haut de l'écran (un visage, un nom, « Rejoindre », une croix), jamais pendant que l'on écrit, ni à qui a fermé la ligne pour la journée. Dans la promo, les salons ouverts tiennent dans un bloc à part, « En ce moment », en tête du fil : ce ne sont pas des publications de plus, et le sien n'y est pas, la barre le dit déjà. Une personne dont la page est fermée ou cachée depuis douze minutes n'est plus nommée ; le salon, lui, reste ouvert tant que tout le monde n'est pas parti. Le temps écrit compte pour le défi du jour. La fin reste affichée dans l'éditeur et sur le tableau de bord jusqu'à ce que l'on y réponde : l'objectif, les pages à noter si rien ne les compte tout seul, ce que l'on a noté ensemble, puis une seule suite. Un salon où personne n'est venu s'efface avec son annonce. Un rendez-vous a lieu ce soir, demain, un autre jour ou chaque semaine (« du lundi au vendredi à 9 h ») : celui du jour tient en une ligne sur le tableau de bord, on y vient d'un geste, on le retrouve dans la page « Agenda » et on l'ajoute à son propre agenda. Son salon ouvre dix minutes avant ; si personne ne l'a ouvert, on le commence en retard. Celui d'un seul jour s'efface une fois passé. Un lien invite quelqu'un, même sans compte. Qui est en ligne ne se voit qu'entre membres qui l'ont tous deux choisi. Sans serveur à nous, rien ne peut sonner sur un téléphone quand le Journal est fermé : c'est l'agenda de la personne qui prévient.
- **Se voir travailler** (dans un salon, facultatif, à partir de deux personnes présentes) : qui le veut allume sa caméra, sans micro, et voit les personnes qui ont allumé la leur, six images au plus. On se voit d'abord seul·e, puis on choisit d'apparaître ; la caméra ne s'allume jamais toute seule, et se coupe avec le chrono. Les images vont d'un appareil à l'autre, rien n'est enregistré. Sans serveur relais, de 5 à 20 % des liaisons n'aboutissent pas : on le dit, et la discussion continue. À partir de 18 ans, vingt-quatre heures après un premier message dans la promo. Rien ne s'affiche tant que les règles ci-dessous ne sont pas publiées.

**Confidentialité et compte** : page d'explication, sauvegarde (plan, journal et textes) et restauration, remise à zéro, suppression du compte.

## Fichiers

| Fichier | Rôle |
| --- | --- |
| `index.html` | Structure de la page, jeu d'icônes (en tête du `<body>`), fenêtres, modèles des images à partager |
| `style.css` | Styles : couleurs et polices en tête de fichier, puis un sommaire des sections |
| `app.js` | Application : connexion, synchronisation, interface |
| `work.js` | Le type d'écrit : mots de l'interface, échéance, personne qui relit, activités, modèles de plan (pur et testé) |
| `methodes.js` | Les méthodes d'écriture : les textes, les sources, et la fenêtre qui les montre (données pures et testées) |
| `projets.js` | Plusieurs écrits dans le même compte : où chacun se range (pur et testé), les onglets du tableau de bord, la fenêtre « Mes projets » |
| `equipe.js` | Les écrits de groupe à l'écran : créer, inviter, se répartir les parties, partir |
| `groupes.js` | Un écrit de groupe : sa forme, ce qui change et se fond quand deux personnes écrivent en même temps, la part et le rythme de chaque partie, la répartition proposée, l'invitation, les messages prêts à envoyer (pur et testé) |
| `commun.js` | Les écrits de groupe dans la base : créer, entrer avec un code, envoyer, libérer une place, partir (aucun accès à la page, testé face aux vraies règles) |
| `partage.js` | Un écrit de groupe d'un écran à l'autre : ce qui arrive, ce qui part, ce qui attend la fin d'une saisie, « Annuler » qui ne défait que mon geste (testé) |
| `groupe/index.html` | Ce qu'ouvre le lien d'invitation : une page qui passe aussitôt la main à l'application, avec le code. Elle existe pour l'aperçu des messageries, qui ne dit ni le titre ni un prénom |
| `defis.js` | En tête de la page « Agenda » : le chrono, le défi du jour, la semaine, les réglages |
| `ecran.js` | La partie de l'écran que le clavier du téléphone laisse visible : l'éditeur, les fenêtres et les champs s'y tiennent, un petit formulaire avec son bouton |
| `chrono.js` | Les calculs du chrono et du défi quotidien : temps écrit, pauses, jours réussis, séries (pur et testé) |
| `rendu.js` | La fenêtre « Finir à temps » : la date du rendu, le temps pour relire, les jours d'écriture, et les pages par jour que cela donne (le calcul est dans `core.js`) |
| `agenda.js` | Le calendrier de la page « Agenda » : le mois et ses totaux, le jour choisi, les séances, les rendez-vous, les pauses, les notes, l'envoi vers Google Agenda ou le téléphone |
| `write.js`, `write.css` | L'éditeur : « Mes textes », la feuille, l'enregistrement, les versions, les fenêtres, le lien avec le suivi. Chargé, avec les modules qui suivent, au premier passage sur « Écrire » |
| `schema.js` | Ce qu'un texte peut contenir, et les commandes qui le changent (styles, polices, alignements, listes) |
| `toolbar.js` | La barre d'outils : une seule description des commandes pour le texte, les tableaux et les images |
| `leaves.js` | À l'écran : les feuilles A4, d'après les pages que `paper.js` calcule (échelle, blancs entre deux pages, notes, numéros, titre de tableau répété) |
| `footnotes.js`, `figures.js`, `tables.js` | À l'écran : les notes de bas de page, les images, les tableaux |
| `cites.js` | Les citations d'un texte : leur bloc à l'écran, ce qui les garde entières au clavier et au téléphone, leur remise en forme, celles que l'on ajoute, change ou retire (testé) |
| `citer.js` | La fenêtre « Citer une source » : relier Zotero, choisir un style, chercher, citer, modifier, réglages. Chargée à la première ouverture |
| `sources.js` | Citer, sans écran : les citations du texte ouvert suivent le style et tout ce qui bouge, celles d'un livre exporté aussi, avec sa bibliographie ; et ce que l'écran appelle pour choisir un style, chercher, citer. Chargé quand un style est choisi (testé) |
| `bib.js`, `cite-worker.js` | La mise en forme : les cinq styles, ce qu'il faut recalculer et quand, la bibliographie. Le calcul se fait à côté de la page (testé) |
| `zotero.js` | La bibliothèque Zotero : relier avec une clé qui permet seulement de lire, lire par pages, tenir à jour, chercher, oublier (testé) |
| `paste.js` | Ce qui est collé dans l'éditeur : listes et notes de Word et de LibreOffice, Google Docs, tableaux d'un tableur ou du web |
| `paper.js` | Tout ce qui se calcule sur un texte de l'éditeur : mots, pages, export et import Word, Markdown et texte, tableaux, images et citations compris, page de titre et sommaire (testé) |
| `texts.js` | L'enregistrement des textes : appareil, compte, versions, conflits entre deux appareils (testé) |
| `stylo.js` | Écrire à plusieurs dans un texte : une personne à la fois, la place qui se prend en tapant et se libère toute seule (pur et testé) |
| `fusion.js` | Deux textes partis du même n'en font plus qu'un, phrase par phrase, et le résultat est relu avant d'être gardé (pur et testé) |
| `passages.js` | Ce que devient un texte quand le plan change : quel passage va dans quel texte, sans perte ni copie (pur et testé) |
| `remplacer.js` | « Tout remplacer » : trouver les passages (mot exact, apostrophes et espaces du clavier), garder leur majuscule et leur mise en forme (pur et testé) |
| `relire.js` | La « Relecture » à l'écran : la barre, une remarque à la fois, le filet dans la marge, ce que l'on garde ou écarte, « Signaler pendant que j'écris », la recherche en ligne qui avance pendant que l'on écrit. Chargée quand on s'en sert |
| `relecture.js` | Ce qui se remarque dans le style d'un texte : ses passages, les formules qui s'y accumulent, ce qui n'est pas lu (calculs seuls, testé) |
| `relecture-fr.js` | Les formules toutes faites du français, rangées en douze familles, avec la raison et la piste de chacune |
| `emprunts.js` | Le plagiat, sur l'appareil : citations sans source, phrases écrites deux fois, comparaison à un document, même retouché (calculs seuls, testé) |
| `plagiat.js` | Le plagiat, en ligne : les extraits d'un texte, les demandes à HAL, à Wikipédia et à OpenAlex, où l'emprunt commence et finit, ce qui a déjà été cherché (aucun accès à la page, testé avec de faux services) |
| `detecteur-ecran.js` | Le détecteur d'IA dans la barre « Relecture » : le télécharger, lire ce qui ne l'est pas encore, dire ce qu'il a vu et ce qu'il vaut, regarder pendant que l'on écrit. Chargé quand on s'en sert |
| `detecteur.js`, `detecteur-ouvrier.js`, `detecteur-jetons.js`, `detecteur-modele.js` | Son calcul, dans un fil à part : ouvrir le modèle, noter un passage, les seuils et la liste des fichiers avec leur empreinte (testé ; avec le vrai modèle : `tests/detecteur.chromium.cjs`) |
| `decoupe.js` | Les passages qu'il lit : 150 à 400 mots, des paragraphes entiers, sans les citations ni les références. Les seuils ont été réglés avec cette découpe : la changer demande de refaire la mesure |
| `detecteur/` | Le modèle (ProseGuard, réduit au français et à 4 bits), son vocabulaire et le moteur ONNX Runtime Web 1.31.1, licences MIT dans `LICENCES.txt` ; `chiffres.json`, tout ce qui a été mesuré. Demandé seulement si l'on s'en sert |
| `trace.js` | « Comment ce texte s'est écrit » : ses versions, leurs dates et leurs mots, sur une feuille à imprimer ou à garder en PDF (pur et testé) |
| `images.js` | L'enregistrement des images : réduction, appareil, compte, place comptée, effacement de celles qui ne servent plus (testé) |
| `polices.css`, `fonts/textes/` | Les polices proposées dans l'éditeur : celle de l'appareil d'abord, sinon un équivalent libre aux mêmes largeurs, demandé seulement si un texte s'en sert (licences dans `fonts/textes/LICENCES.txt`) |
| `vendor/prosemirror/` | ProseMirror (licence MIT), le moteur d'édition, hébergé ici ; versions et commande de fabrication dans son `LISEZMOI.md` |
| `vendor/sortable/`, `vendor/html2canvas/` | SortableJS (glisser-déposer) et html2canvas (dessiner l'image à partager), licence MIT, hébergés ici ; versions et empreintes dans leur `LISEZMOI.md` |
| `core.js` | Logique pure et testée : dates, série, calendrier et rythme, échéance, plan collé |
| `plan.js` | Ce qui se fait à un plan (ajouter, déplacer, découper, fusionner, regrouper, garder le total) sans perdre une page, et ce que les textes doivent suivre (pur et testé) |
| `planedit.js` | La fenêtre « Modifier mon plan » : la liste, les réglages d'une partie, le total qui prévient, « Annuler » (les gestes sont dans `plan.js`) |
| `outline.js` | Du document au plan : niveau de titre des chapitres, parties, lecture du LaTeX et du Markdown (pur et testé) |
| `phrases.js` | Les phrases, rien que des textes : notes du jour, bingo, légendes de l'image, grades, paliers, pronostic, pseudonymes, rangés par type d'écrit et par étape |
| `humour.js` | Quelle phrase dire, à qui et quel jour : l'étape où l'on en est, le tirage sans répétition (pur et testé) |
| `visuals.js` | Dessins générés à partir des données : étagère, plante, cases de la semaine, barres des dernières semaines (pur et testé) |
| `promo.js` | La promo à l'écran : fil, discussions, fiches, membres, charte, modération |
| `portraits.js` | La photo d'un membre : la choisir, la cadrer au doigt, la réduire sur l'appareil, l'enregistrer avec sa fiche, la montrer partout où son visage paraît |
| `ensemble.js` | Les salons d'écriture à l'écran : la fenêtre « Salons d'écriture », entrer et partir, les rendez-vous, l'invitation, les cartes du fil, les lignes du tableau de bord, les annonces |
| `salle.js` | Un salon, une fois dedans : le chrono commun, l'objectif de chaque personne, qui est là, la discussion repliée, la fin et sa suite. Ne connaît qu'un chemin dans la base : une salle qui vivrait ailleurs que dans une publication n'aurait qu'à donner le sien |
| `cameras.js` | « Se voir travailler », à l'écran : la ligne d'un salon et les images, la première fenêtre, l'aperçu, le témoin quand on écrit ailleurs (chargé en entrant dans un salon) |
| `visages.js` | Le moteur des images : les appareils se trouvent par un échange de messages, puis se relient en direct (WebRTC), sans rien enregistrer ni demander le micro |
| `salons.js` | Ce qu'une publication dit d'un salon ou d'un rendez-vous, ses prochaines séances dans le fuseau de chaque personne, qui est là, quelle suite proposer (pur et testé). Un salon est une publication ordinaire ; seules les lignes des personnes présentes et les caméras ont des règles à elles |
| `social.js` | Les données du fil : publications, réactions, réponses, abonnements, signalements (aucun accès à la page, testé face aux vraies règles) |
| `docx.js` | Lecture des documents dans le navigateur : Word (texte, titres et mise en page), LibreOffice, PDF, RTF, projets en plusieurs fichiers, HTML du presse-papiers, texte |
| `pages.js` | La pagination d'un document : chasse des polices, découpe en lignes, remplissage des pages, repères de Word, sauts de page de LibreOffice, PDF de Google Docs (pur et testé) |
| `zip.js` | Ouverture et fabrication des archives (`.docx`, `.odt`, projets zippés) avec le décompresseur du navigateur, sans bibliothèque (pur et testé) |
| `pdfread.js`, `pdfdoc.js` | Lecture d'un PDF (PDF.js, chargé à la demande), puis du texte au plan : signets, titres balisés, mise en forme (`pdfdoc.js` est pur et testé) |
| `links.js` | Les liens de partage : Google Docs, Dropbox, lien direct ; ceux qui ne peuvent pas être lus sont reconnus et expliqués (pur et testé) |
| `formats.js` | Les autres formats : RTF, Typst, Org, AsciiDoc, reStructuredText, projets LaTeX et Typst en plusieurs fichiers (pur et testé) |
| `prints.js` | Les empreintes d'un texte, une par phrase : ce qui a été écrit, retravaillé, coupé ou déplacé entre deux lectures (pur et testé) |
| `parties.js` | Quelle partie d'un document relié est quelle partie du plan, à son titre, à son texte ou à sa place, puis ses pages portées dans le plan : jamais deux fois les mêmes (pur et testé) |
| `live.js` | Le suivi en direct d'un document lié : cadence des relectures, séance d'écriture, mots en attente, moments d'écriture (pur et testé) |
| `vendor/pdfjs/` | PDF.js 4.10.38 (licence Apache 2.0), hébergé ici, chargé seulement quand on dépose un PDF |
| `vendor/citeproc/`, `vendor/csl/` | citeproc-js 2.5.0 (licence CPAL 1.0) et les styles et mots français du projet CSL (CC BY-SA 3.0), tels quels, chargés seulement quand un texte cite et qu'un style est choisi |
| `ics.js` | Le fichier agenda (`.ics`) et les liens de Google Agenda |
| `sw.js` | Service worker (réseau d'abord, cache en secours, sauf les photos et le moteur des citations, gardés une fois reçus ; reçoit aussi les documents envoyés par « Partager ») |
| `manifest.json` | Application installable : raccourci, « Partager » (`share_target`) et « Ouvrir avec » (`file_handlers`) |
| `fonts/` | Polices Fraunces (titres, citations) et DM Sans (interface, chiffres), hébergées ici (licence OFL, voir `fonts/OFL.txt`) |
| `photos/` | Les photos libres de droits (WebP, 60 Ko au plus chacune) ; `CREDITS.md` donne la source, l'auteur et la licence de chacune |
| `firestore.rules` | Règles de sécurité de la base, à publier dans la console Firebase |
| `robots.txt`, `sitemap.xml` | Pour les moteurs de recherche : ce qu'ils peuvent explorer, et la page à indexer (voir « Référencement ») |
| `image-partage.png` | L'aperçu (1200 × 630) quand un lien du site est partagé ; refaite par `tests/referencement/image-partage.cjs` |
| `tests/` | Tests (voir plus bas). Rien dans ce dossier n'est chargé par le site |

## Apparence

Tout se règle en tête de `style.css` : le papier et l'encre, le pétrole (structure, surfaces sombres), le safran (surligneur). Chaque couleur a un rôle et un seul :

- **safran** : l'avancement (jauges, livres de l'étagère) et le bouton principal ;
- **pétrole** : la structure, et les pages dans le temps (cases de la semaine, calendrier) ;
- **vert, terre cuite, bordeaux** : les états (dans les temps, en attente, date passée), toujours accompagnés d'une icône et de mots.

Trois règles gardent l'écran simple : une information n'apparaît qu'une fois, ce qui sert rarement est replié ou dans le menu, et l'on sépare par de l'espace et des traits fins plutôt que par des ombres, des pastilles ou des fonds de couleur. Les tailles de texte (`--f-xs` à `--f-xl`), les arrondis (`--r-sm`, `--r`, `--r-lg`) et l'ombre unique (`--shadow`) sont aussi en tête du fichier : on s'en sert, on n'en invente pas.

**Les photos** sont là pour l'ambiance, à quelques endroits seulement : l'accueil, le choix « Je rédige », la tête de « Mes textes », la note du jour, les salles de la promo, les fenêtres des méthodes et des nouveautés. Ni dans le bandeau d'avancement, ni dans l'agenda, ni autour de la feuille : là, on travaille. Elles ne disent rien de plus que le texte (`alt=""`), se chargent quand on les voit (`loading="lazy"`), et le texte voisin reste lisible si elles manquent. Sans visage ni marque, hébergées ici ; une photo changée prend un nouveau nom, parce que le service worker garde celles qu'il a déjà reçues.

Les icônes sont dessinées dans `index.html` (`<symbol id="i-…">`) et s'emploient ainsi : `<svg class="ic"><use href="#i-home"/></svg>`. Sur ordinateur, les outils sont dans la barre latérale ; sur téléphone, dans le panneau ouvert par l'onglet « Menu ».

## Formats de document

| Source | Comment | Ce qui est reconnu | D'où viennent les pages |
| --- | --- | --- | --- |
| Word | fichier `.docx` | styles Titre 1 à 9, niveaux hiérarchiques, notes, tableaux, images ; sans styles, les titres sont repérés à leur mise en forme (gras, corps, numérotation) | pagination enregistrée par Word (exacte) |
| LibreOffice | fichier `.odt` ou `.fodt` | titres, notes, tableaux ; titres sans styles | sauts de page enregistrés par LibreOffice (exacte) ; sinon nombre de pages du fichier |
| PDF | fichier `.pdf` (LaTeX, Overleaf, Typst, Pages, Word, tout logiciel) | plan lu dans les signets, sinon dans les titres balisés, sinon d'après la mise en forme ; en-têtes et pieds de page écartés | les pages du PDF (exactes) |
| Google Docs | lien de partage, ou téléchargement en `.docx` | titres, notes, tableaux, images | PDF de Google Docs (exacte) si le document est lié ; mise en page simulée s'il est téléchargé |
| Dropbox, lien direct | lien de partage du fichier | selon le format du fichier | selon le format du fichier |
| LaTeX | fichier `.tex`, plusieurs fichiers, projet `.zip` (Overleaf), ou texte collé | `\part`, `\chapter`, `\section`… ; `\input` et `\include` suivis ; commentaires, formules et citations non comptés | densité courante, à corriger une fois (ou déposer le PDF) |
| RTF | fichier `.rtf` | titres par leur style ou leur mise en forme | nombre de pages du fichier, sinon densité |
| Typst, Markdown, Quarto, R Markdown, Org, AsciiDoc, reStructuredText, texte | fichier ou texte collé | titres de chaque syntaxe, lignes « Chapitre 1 », « Partie II », « Introduction », « Conclusion » | densité courante, à corriger une fois |
| Word en ligne, Notion… | copier-coller | titres du presse-papiers (h1 à h6), listes, tableaux | densité courante, à corriger une fois |

Non lus, avec un message qui dit quoi faire : ancien Word `.doc`, Pages, Scrivener, EPUB (exporter en `.docx` ou en PDF), images, tableurs, présentations, archives chiffrées, PDF protégé par un mot de passe. Liens OneDrive, SharePoint, Overleaf et fichiers de Google Drive qui ne sont pas des Google Docs : ils ne peuvent pas être lus depuis un navigateur, le message propose une autre voie.

### Compter les pages

Le nombre de pages n'est pas dans le texte : il dépend de la mise en page. Une moyenne de « mots par page » se trompe facilement de 30 à 50 % (un document en Arial 11 à interligne 1,15 contient presque deux fois plus de texte par page qu'un autre en Times 12 à interligne double). Le Journal prend donc les pages à la meilleure source disponible (`pages.js`) :

1. **La pagination réelle.** Un PDF a ses pages. Word laisse dans le fichier un repère à chaque début de page tel qu'il l'a affiché : on les compte, et l'on sait sur quelle page tombe chaque titre. LibreOffice enregistre de même ses sauts de page. Pour un Google Doc lié, le navigateur télécharge aussi le document en PDF : ses signets donnent la page et la hauteur exactes de chaque titre.
2. **Sinon, une simulation de la mise en page**, lue dans le fichier : format et marges, en-têtes, police et corps de chaque passage (avec la chasse réelle des caractères des polices courantes), interligne, espacements, retraits, lignes veuves et orphelines, titres solidaires, sauts de page, notes de bas de page, images, tableaux, colonnes. Les règles propres à chaque logiciel sont suivies (Google Docs calcule ses interlignes autrement pour les documents créés avant fin 2020).
3. **Sans mise en page à lire** (texte collé, LaTeX, Markdown) : 2 700 signes par page, ce que contient une page de thèse en Times 12, interligne 1,5, marges de 2,5 cm.

Un document dont on a déjà lu les pages exactes garde cette mesure. Quand Google Docs ne donne pas son PDF, ou que le même texte revient dans un format qui ne note pas ses pages, la simulation est mise à l'échelle de la dernière lecture exacte (à défaut de simulation, ses mots par page) : un texte plus long ne perd pas de pages parce qu'il est lu autrement.

Dans tous les cas l'aperçu dit d'où vient le nombre, et un champ « Ce document fait N pages » permet de le corriger : la correction est retenue pour ce document. Les pages de chaque partie sont l'écart entre les positions de deux titres ; elles sont arrondies ensemble, de sorte que leur somme reste le nombre de pages du document.

Une page qui ne porte qu'un titre n'est pas une page écrite (`bareParts`, dans `outline.js`). Quand on prépare son plan dans Word, ou que l'on part du modèle de son université, chaque chapitre vide occupe une page entière : le modèle vierge d'Assas comptait ainsi seize pages « écrites », celui d'Angers quatorze. Une partie sans texte (douze mots au plus, le temps d'un « à rédiger »), sans image ni tableau, compte donc zéro page jusqu'à ce que l'on y écrive ; l'aperçu le dit, et un document déjà suivi l'explique une fois. Le titre d'un chapitre commencé garde sa place, et les documents réels du banc ne changent pas d'un centième de page.

Le journal du jour, lui, suit les mots : changer d'interligne déplace la pagination sans que rien n'ait été écrit.

Dans l'éditeur, où l'on tape sous nos yeux, une seule mesure sert au plan et à la journée : la place du texte et de ses images, sans le blanc que laisse un saut de page ou un titre encore seul sur sa feuille. La journée dit donc exactement ce que le total a gagné. Changer de police ou d'interligne ne compte pas : le repère du matin est remesuré avec la nouvelle mise en page.

Mesuré sur des documents dont la vraie pagination est connue :

- trente documents simulés (cinq Google Docs et leur PDF, vingt-cinq documents rendus par LibreOffice en Times, Arial, Calibri, Cambria et Courier, de l'interligne simple au double, avec notes, tableaux et images) : nombre de pages exact pour vingt-huit, 2 % d'écart pour les deux autres (les plus chargés en images) ;
- vingt thèses réelles en PDF (archive ouverte HAL) : nombre de pages exact pour toutes, mots à 1 % près, plan retrouvé par les signets, les titres balisés ou la mise en forme ;
- quatorze documents LibreOffice : total exact pour tous, titres situés à 0,05 page près ;
- cinq modèles de thèse d'universités, enregistrés par Word : total exact par les repères pour tous. Privés de leurs repères (comme un document exporté par un autre logiciel), trois sont exacts à la simulation, un a une page de trop sur vingt-trois, et le dernier, dont chaque chapitre remplit exactement sa page avant un saut de page, en a trois de trop sur dix-sept.
- quatre-vingts documents fabriqués pour piéger la lecture (7.3 : texte masqué ou supprimé en suivi des modifications, notes de fin, longs tableaux, lignes justifiées, sections), dont LibreOffice donne la vraie pagination : enregistrés en `.odt`, tous exacts (71 avant) ; en `.docx` avec leurs repères, tous exacts ; en `.docx` sans repère, 47 exacts (30 avant), les autres à une page près le plus souvent ;
- cent cinquante PDF d'archives ouvertes (7.3) : aucune page d'écart avec la version d'avant. Sur les cent vingt-quatre qui n'ont pas de signets, cent huit plans sont inchangés, quinze ont moins de faux chapitres (en-têtes répétés, notes de bas de page) et un en a deux de plus. Une bibliographie ou des annexes, même au milieu d'un chapitre, restent à part ;
- dix-neuf mémoires, thèses et modèles réels enregistrés par Word (5.2) : le même total que Word pour tous, contre treize avant. Sur le mémoire dont on a aussi le PDF (108 pages), chaque titre retombe sur sa page : 0,02 page d'écart en moyenne sur 84 titres, contre 3,6 pages avec les repères seuls.

Ce que ces documents réels ont appris, suivi dans `pages.js` (`byMarkers`). Les repères de Word ne couvrent pas toutes les pages : il n'en laisse pas à l'intérieur d'une table des matières ou d'une bibliographie produite par un champ, ni sur une page sans texte, ni sur la page blanche qu'il glisse avant une section qui commence « en page impaire ». Jusqu'à 30 % des pages y échappent. Le Journal compte donc trois choses. D'abord un intervalle par début de page connu : un repère, ou un saut de page ou de section resté sans repère (le repère qui suit un saut dit la même chose que lui, il n'est pas compté deux fois). Ensuite les pages blanches de parité, recalculées avec tout ce qui précède. Enfin, quand Word a enregistré plus de pages que cela (jusqu'à 35 % de plus), les pages manquantes, rendues là où le contenu déborde de la page : sur ce qui ne peut pas porter de repère (lignes de table, paragraphes vides), puis là où il y a des figures ou des tableaux, puis là où le débordement dépasse une demi-page ; le reste va en fin de document. Si la structure donne plus de pages que Word n'en a enregistré, on s'en tient à ses repères. Une section qui commence après un saut de page et un paragraphe vide ne laisse pas de page blanche.

Limite connue : un Google Doc créé avant fin 2020 et simplement téléchargé en `.docx` peut être compté avec un écart (4 % en Arial, jusqu'à 15 % avec une police haute comme Open Sans), parce que le fichier ne dit pas laquelle des deux règles d'interligne de Google s'applique. Le lier par son lien donne la pagination exacte ; sinon, corriger le nombre de pages une fois suffit.

### Lier un document par son lien

Un document partagé en « Tous les utilisateurs disposant du lien » peut être téléchargé par le navigateur sans compte ni serveur intermédiaire (`https://docs.google.com/document/d/…/export?format=docx`, `pdf` ou `txt`). Le Journal garde l'identifiant du document avec le compte (le lien suit donc la personne sur tous ses appareils) et une signature de son texte : à chaque synchro, il télécharge d'abord le texte seul, et ne relit le fichier et le PDF que si quelque chose a changé. Un document non partagé donne un message qui explique le réglage à changer ; qui préfère ne pas partager son document le télécharge en `.docx` et le dépose.

Un fichier Dropbox partagé par lien se lit de la même façon : le Journal remplace l'hôte du lien par celui du téléchargement (`dl.dropboxusercontent.com`, qui accepte la lecture depuis une page web) et garde la clé du lien. Avant de relire le fichier, il n'en demande que l'en-tête (taille, date) : rien n'est téléchargé tant qu'il n'a pas changé, et un gros PDF est lu par morceaux. Le lien est gardé avec le compte, puisqu'il faut pouvoir relire le fichier depuis un autre appareil. Tout autre lien direct en `https` vers un fichier fonctionne si son hébergeur autorise la lecture depuis une page web (GitHub, par exemple). OneDrive, SharePoint, Overleaf et les fichiers de Google Drive qui ne sont pas des Google Docs ne le permettent pas : le lien est reconnu, et le message dit quoi faire à la place.

### Écrit, retravaillé, coupé

Le nombre de pages d'un document ne dit pas tout : une journée passée à réécrire un chapitre ou à couper dix pages laisse le total inchangé, ou le fait baisser. À chaque lecture, `prints.js` garde donc une empreinte par phrase (un nombre calculé sur ses lettres, sans les espaces ni la ponctuation, et son nombre de mots). Comparer deux lectures donne les mots écrits (phrases nouvelles), retravaillés (phrases reprises : une phrase voisine d'une phrase disparue), coupés (phrases disparues) et déplacés (les mêmes phrases ailleurs, qui ne comptent pour rien). Une phrase qu'on n'avait pas finie d'écrire a gardé ses mots : sa suite est écrite, rien n'est retravaillé. Et quand presque chaque phrase reprise a autant de mots qu'avant, à un près, on n'a fait que corriger des fautes : le compte est le même, mais ces pages se disent « relues et corrigées ».

Le journal d'un jour garde trois nombres de pages : `activity` (ce dont le document a grandi), `cuts` (ce qui a été coupé) et `rework` (ce qui a été retravaillé). Les pages écrites du jour sont `activity + cuts` : couper ne les efface pas. Un passage coupé qui revient plus tard dans le même document (annuler, reprendre un ancien fichier) est reconnu et n'est pas compté comme écrit une seconde fois. Un texte coupé puis remis en place le même jour n'est pas compté comme écrit une seconde fois. Dans l'éditeur, une scène (ou un chapitre entier) coupée dans un texte et collée dans un autre n'est ni coupée ni écrite, et remettre une version gardée plus tôt dans la journée rend à la journée ce qu'elle valait alors ; une version d'un autre jour, elle, ne contient rien d'écrit aujourd'hui. Les empreintes restent sur l'appareil (IndexedDB) ; elles ne vont jamais dans le compte, et ne permettent pas de relire le texte. Sur un autre appareil, la première synchro repart du nombre de mots, puis les empreintes prennent le relais.

Vérifié sur cinq thèses réelles en deux versions (arXiv) : pour chaque paire, écrit moins coupé égale la différence du nombre de mots, et les mots écrits concordent avec ceux que trouve une comparaison mot à mot indépendante. Lire une thèse de 150 à 350 pages prend 2 à 9 secondes, la comparer quelques millisecondes.

### Le plan suit le document

Un document change : un titre se précise, un chapitre se découpe, un autre disparaît. `parties.js` retrouve à chaque lecture quelle partie du document est quelle partie du plan, pour que les mêmes pages ne comptent jamais deux fois. Il regarde, dans l'ordre : le titre de la dernière lecture, un titre très proche, le texte (`prints.js` compare les empreintes des phrases : une partie dont le texte est resté est la même, quel que soit son titre), puis la place entre deux parties reconnues.

- **Ce qui se fait tout seul.** Un titre changé suit, sans message. Une partie de plus entre dans le plan, avec des pages prises sur celles qui restent à écrire ailleurs ; une partie retirée du document garde sa ligne, à zéro page, et un message propose de la retirer du plan. Une section que le document change de chapitre en change aussi dans le plan, avec ses pages prévues, et un chapitre coupé en deux l'y est aussi ; celle que l'on a rangée autrement soi-même reste où on l'a mise. Chaque fois, le message dit ce qui a changé, et s'annule.
- **Ce qui se montre d'abord.** Un premier lien, un document qui change de découpage, plus de cinq parties nouvelles d'un coup, plus de deux qui n'y sont plus, ou une forte baisse des pages écrites : l'aperçu s'ouvre, et rien ne bouge tant qu'on n'a pas dit oui. Un premier lien qui ferait nettement baisser le total ne propose pas de réponse : « tout mon texte » dit de combien à combien le plan passerait, et le bouton attend qu'on ait choisi.
- **L'objectif total ne bouge pas.** Les pages prévues d'une partie de plus se prennent sur les autres ; « Viser N pages » propose, dans le message, de les ajouter plutôt au total.
- **Le plan tapé à la main reste le vôtre.** Au premier lien, ses titres sont gardés et le document vient s'y ranger. Si le plan n'est encore qu'un modèle jamais commencé, ses titres étaient des exemples : ceux du document les remplacent.
- **Plusieurs documents.** Une partie suit un seul document à la fois. Un fichier déposé pour un chapitre prend sa place dans le mémoire entier, qui ne la compte plus.
- **Une nouvelle version du même fichier** (« memoire_v2 », « memoire (1) », « memoire 12-03 »). `docKeyOf` (`app.js`) la reconnaît à son texte : la moitié au moins de ce qu'on suivait s'y retrouve. Sur un appareil qui n'a pas les empreintes, il faut le même nom, à la version près, et les mêmes titres. Elle continue alors le document suivi : ce qui est écrit depuis va au jour, le dernier fichier donné est celui qu'on relit, et le message dit lequel il remplace. L'aperçu s'ouvre si elle est plus ancienne que la précédente, ou s'il y manque des parties (un extrait, peut-être). « Tome 2 », « Chapitre 3 » : un autre numéro, un autre texte.

Limite connue : sur un appareil qui n'a jamais lu le document, il n'y a pas d'empreintes auxquelles comparer. Seuls les titres et la place servent alors ; dans le doute, le message le dit et « C'est une autre partie » corrige. Une section qui change de chapitre se voit elle aussi en comparant à la lecture d'avant : si un autre appareil l'a faite, le plan garde l'ancien rangement, sans que les pages y changent. De même dans un groupe, et quand les titres sont devinés à leur mise en forme.

### Chaque page a son jour et sa partie

Une page peut entrer au journal de trois façons : notée à la main, écrite dans l'éditeur, lue dans un document. Quatre règles évitent de la compter deux fois, ou de fausser un jour en corrigeant l'autre.

Le jour d'un fichier déposé est celui de son dernier enregistrement, lu dans le fichier lui-même : un document écrit dimanche et donné mardi compte pour dimanche. Si cette date est plus vieille que la synchro précédente (certains logiciels ne la mettent jamais à jour), c'est celle du fichier sur l'appareil, sinon aujourd'hui (`docxDay`).

1. **Retirer n'est pas couper.** Baisser une partie ne reprend à la journée que ce qu'elle a reçu ce jour-là pour cette partie. Le reste ne change aucun jour : un message le dit et propose de corriger celui de l'erreur, parmi les jours où cette partie a reçu des pages. La semaine affichée est toujours la somme de ses cases.
2. **Noté à la main, puis relu dans le fichier : compté une fois.** Les pages notées depuis la dernière lecture, dans une partie que le document contient, se déduisent de ce que la synchro ajoute au journal (`notedMeanwhile`). Une fois vues, ces saisies portent un repère (`c`) et ne servent plus.
3. **Une page lue après coup peut changer de jour.** Un Google Doc ne dit pas quand il a été écrit : ce que la première lecture d'une journée y trouve va à aujourd'hui, avec un bouton « C'était hier ». Compléter un jour passé reprend les pages au jour où une synchro les avait portées (`creditedLater`), si on les dit déjà dans le document.
4. **Ce qu'on tape dans l'éditeur compte d'office** (`begin`, dans `write.js`). Il s'ajoute aux pages déjà notées pour la partie, et un message le dit, avec de quoi revenir en arrière (« Ne pas compter », « Changer »). Une question ne reste que là où l'éditeur ne peut pas savoir : un texte collé, importé ou commencé un autre jour dans un chapitre qui a déjà des pages, et un document suivi. Elle s'affiche au-dessus du texte et, sans réponse, une fois en le quittant. « Ce qui compte », dans le menu d'un texte, permet d'y revenir. Qui note ses pages à la main garde « +1 page » comme bouton du jour, tant que la plupart de ses derniers jours ne viennent pas de l'éditeur (`notesByHand`). Quand les textes sont gardés sur un autre appareil, la question reste aussi : les pages du plan viennent peut-être de là-bas.

Le calendrier dit où sont allées les pages d'un jour, partie par partie (`whereOn`) : celles notées à la main sont au journal, celles de l'éditeur dans `wrote`, celles d'un document dans l'historique des synchros. La somme des lignes est le total du jour ; quand elle ne peut pas l'être (un jour corrigé depuis), les parties viennent sans nombre.

Ces calculs sont dans `core.js` (section « Les pages notées à la main ») et testés sans navigateur.

### Suivi en direct d'un Google Doc

Pour un Google Doc lié, `live.js` règle la cadence des relectures du texte seul (`export?format=txt`, quelques dizaines de kilo-octets) : toutes les dix secondes pendant qu'on écrit (jusqu'à trente pour un très long document), puis de moins en moins souvent, et toutes les trois minutes quand il ne se passe rien. Le bloc « SUIVI EN DIRECT » d'`app.js` l'habille.

- **La séance.** Elle commence au premier changement et se termine après vingt minutes sans changement. Le bandeau montre les mots écrits, retravaillés et coupés depuis son début, le temps d'écriture, et ce qu'il reste pour l'objectif du jour. L'anneau du jour et les pages de la semaine comptent déjà ces mots, par une estimation (mots divisés par les mots par page du document).
- **Les pages exactes.** Quand le texte ne bouge plus depuis quarante-cinq secondes (et au plus toutes les cinq minutes en écriture continue), le Journal relit le document en entier, avec son PDF : l'estimation laisse place aux vraies pages, portées au jour où le texte a été vu changer pour la dernière fois (une séance de 23 h 58 va au bon jour). À la première lecture d'un nouveau jour, s'il restait des mots à compter, le document est relu sans attendre : ils vont au jour qui en a vu la plus grande part (`pendingDate`), même quand l'ordinateur a été refermé sur les derniers mots et rouvert le lendemain, ou trois jours après.
- **Ce qui n'est pas suivi.** Les parties hors du plan suivi (bibliographie, annexes) ne comptent pas dans les mots de la séance. Un titre changé ou une partie de plus entrent d'eux-mêmes dans le plan ; un grand changement suspend l'entrée des pages, le temps qu'on le regarde : le bandeau et le titre de l'onglet le disent.
- **En arrière-plan.** On écrit dans un autre onglet : le titre de l'onglet du Journal affiche les mots, et un métronome à part (un `Worker`) garde la cadence que le navigateur ralentirait.
- **L'historique.** Une ligne par séance, avec ses heures de début et de fin ; elle s'annule comme une synchro.

Limites connues : entre deux relectures complètes, le chiffre affiché est une estimation ; si le navigateur gèle l'onglet (téléphone verrouillé, économie d'énergie), l'affichage reprend au retour et les pages restent exactes, mais le temps d'écriture observé est sous-estimé ; les parties hors suivi ne sont écartées que sur l'appareil qui a fait la dernière relecture complète ; Google met quelques secondes à publier les changements dans son export.

### Le pronostic : « à ce rythme, dernière page le… »

**Pas de verdict sans recul.** Il faut avoir vu une semaine entière et la moitié d'une autre, hors pauses, ou une rédaction commencée depuis deux semaines avec des pages déjà écrites, pour que le Journal parle de « votre rythme » et annonce une date. Avant, il dit ce qu'il faut viser, le rythme à tenir et la date de la dernière page, et quel jour votre rythme à vous s'affichera.

**Le temps de relire** (`proofDays`) est gardé entre la dernière page et le rendu : un cinquième du temps qui restait le jour où la date a été donnée (`dueFrom`), sans dépasser trois semaines pour une thèse ou un livre, deux pour un mémoire, une pour un rapport ou un dossier. Il se règle dans « Finir à temps ». Le rythme à tenir en tient compte ; l'avance, elle, est l'écart entre les deux dates que l'on lit à l'écran, la dernière page et le rendu.

**Les pages par jour d'écriture** (`dueShare`, `duePlan`) : les pages qui restent, partagées entre les jours d'écriture qui restent, sans les pauses et avec les jours ajoutés un par un (`extraDays`). La part se compte sur ce qui restait le lundi : le même nombre jusqu'au dimanche, sans rien de plus à rattraper après une journée creuse. La dernière semaine, elle se refait chaque matin. Elle s'arrondit au dixième, le même chiffre partout ; en dessous d'une demi-page par jour, l'objectif est d'une demi-page, moins souvent.

**Trois façons d'y arriver** (`waysOut`) : quand la date demande plus que ce que l'on écrit, garder la date, rendre plus tard ou viser moins de pages, chaque fois avec les pages par semaine que cela demande vraiment. Elles se trouvent dans « Finir à temps », jamais sur le tableau de bord. Rien n'est pris sans un geste, tout s'annule.

**Le rythme** (`pace`) est la moyenne des douze dernières semaines finies, du lundi au dimanche : les barres que l'on voit sous « Détail ». « Mon bilan » reprend le même nombre. Chacun peut refaire le compte.

- Il se refait le lundi. Il ne baisse pas parce qu'on est mardi et qu'on n'a rien écrit ; la semaine en cours compte dès qu'elle le relève.
- Quand ces douze semaines contiennent moins de douze pages, on remonte plus loin, jusqu'à vingt-six : une seule page ne doit pas déplacer la fin de plusieurs mois.
- Les périodes sans rédaction ne comptent ni en pages ni en jours, et une semaine se mesure à ses jours d'écriture : qui n'écrit que le samedi, et s'absente du lundi au vendredi, n'a rien manqué.
- Les pages écrites avant le suivi ne gonflent jamais ce rythme. Elles servent en attendant, quand on sait depuis quand on écrit.

Sur deux cent dix rédactions simulées (irrégulières, avec pannes, reprises et sprints), cette moyenne prédit la fin presque aussi bien que le calcul pondéré qu'elle remplace (36 % d'écart médian contre 33 %), et le mois affiché change deux fois et demie moins souvent. À moins de soixante jours, la fin se donne au jour près. Au-delà, elle se donne au mois, avec sa marge (`END_MARGIN`) : un peu moins de la moitié des fins simulées tombent dans cet intervalle, et l'écran le dit (« à 6 mois près »).

« Ce que rapporte une page » est l'écart entre la date calculée et celle qu'on aurait avec une page de plus, ou sans les pages du jour. Tant que le rythme repose sur peu de semaines ou peu de pages (`steadyPace`), ce gain n'est pas chiffré. La tendance compare le rythme à ce qu'il était quatre semaines plus tôt.

### Les phrases

Une note du jour, une grille de bingo, une légende d'image : le Journal parle beaucoup, et il ne dit pas la même chose à tout le monde. `phrases.js` ne contient que des textes, rangés deux fois :

- **pour qui** : `tous`, ou un type d'écrit (`these`, `memoire`, `rapport`, `livre`, `autre`). Rien dans `tous` ne parle que d'université, et rien hors de `these` ne parle de doctorat : un test le vérifie phrase par phrase ;
- **à quel moment** : `depart` (rien n'est écrit), `debut` (jusqu'au quart), `milieu` (jusqu'aux trois quarts), `fin`, `relecture` (tout est écrit), et `toujours`. Deux nuances : `ecriture` vaut partout sauf en relecture, `texte` partout sauf au départ. S'y ajoutent `retour` (plus une page depuis une semaine) et `bientot` (l'échéance est dans les trois semaines).

Pour ajouter une phrase : une ligne dans la bonne liste, 150 signes au plus pour une note, 75 pour une légende, 50 pour une case de bingo, sans tiret ni émoji.

`humour.js` choisit. L'étape vient des pages écrites et visées, telles qu'elles se lisent à l'écran. Chaque liste est battue comme un jeu de cartes, avec la même graine pour tout le monde : une phrase ne revient qu'une fois les autres passées, et deux personnes au même point lisent la même. La note du jour vient de l'étape un jour sur deux ; le bingo prend deux cases pour tout le monde, quatre du type d'écrit et trois de l'étape.

Un jour de repos ou de pause, la carte ne demande rien. « Jour de repos » ne se dit pourtant jamais à qui n'a encore rien écrit et garde les jours que nous supposons (du lundi au vendredi) : la personne qui s'inscrit un samedi est là pour commencer.

Quand tout est écrit, « Aujourd'hui » ne demande plus de pages : la carte dit « Tout est écrit », et « J'ai relu aujourd'hui » note la journée, qui prolonge la série.

### Les méthodes d'écriture

`methodes.js` ne contient que ce qui a été vérifié : chaque phrase de « ce qu'on en sait » vient d'une source lue en entier ou dans son résumé (décembre 2026), et cette source est dans les liens de la méthode. Quatre étiquettes disent ce que cela vaut : « Bien étudié » (des synthèses de dizaines d'études), « Résultats partagés » (les études ne vont pas toutes dans le même sens, et on le dit), « Prometteur » (une ou deux études), « Conseil d'expérience » (transmis par des universités et des livres de méthode).

Pour en ajouter une : lire la source, écrire trois gestes que n'importe qui peut faire (une thèse comme un roman ; `livre` change une phrase quand l'exemple ne va pas à un récit), donner au moins un lien en `https`, en français d'abord. Les tests refusent une méthode sans lien, un texte trop long ou une phrase qui ne parle qu'aux thèses. Une fois par an, ouvrir les liens : une page d'université change parfois d'adresse.

### La relecture

Elle aide à réécrire. **Elle ne dit jamais qui a écrit** : ni pourcentage, ni note, ni « écrit par une IA », ni « passera le détecteur de votre université ». Ni ses règles ni son détecteur n'en sont capables, et les mesures ci-dessous le montrent. Ce qu'elle trouve n'est enregistré nulle part et personne d'autre ne le voit ; ce que l'on garde (« Je garde ») ou écarte (« Ne plus signaler ») se retient sur l'appareil.

- **Le style.** Douze familles de formules, lues par passages d'environ 150 mots. Deux familles différentes dans un passage, il est signalé. Une formule très rare chez qui écrit soi-même (« dans un monde en constante évolution ») l'est toute seule ; une formule courante (« mettre en évidence »), jamais. S'y ajoute « Rien de vérifiable dans ce passage » (ni nombre, ni nom, ni source, ni exemple dans 150 mots), sauf dans un livre, une introduction ou une conclusion. Les citations, les titres, les notes, les légendes, les tableaux et la bibliographie ne sont pas lus. Un paragraphe inchangé ne se relit pas.
- **Le plagiat, sur l'appareil.** Une citation d'au moins huit mots sans source, ni dans sa phrase ni juste après ; la même phrase dans deux textes du travail ; ce que ce texte a en commun avec un PDF, un Word ou un texte que l'on choisit : neuf mots de suite, ou un passage retouché qui garde des suites de quatre mots dans le même ordre.
- **Le plagiat, en ligne.** Seulement si on le demande, et après avoir montré ce qui part (voir plus bas).

**D'où viennent les règles.** Relevées en décembre 2026 en comparant des textes de personnes et des textes d'IA en français, avec l'aide de trois listes publiées : [malherbe](https://github.com/L4inLov3r/malherbe) (licence MIT), [slopcheck-fr](https://github.com/tns-research/slopcheck-fr) (licence MIT) et [seo-humanizer](https://github.com/blackcat-seo/seo-humanizer), © 2026 BlackCat SEO (code sous licence MIT, règles sous licence [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.fr)). Elles ont été choisies, modifiées et reformulées pour le Journal. Aucun texte des recueils n'est dans ce dépôt.

**Ce qu'elles valent.** Sur 3 368 passages écrits avant novembre 2022 (surtout des thèses, des mémoires, des articles et leurs résumés), 1,5 % sont signalés ; sur 349 passages d'étudiants dont le français n'est pas la langue maternelle, aucun ; sur 444 passages d'IA de 2023 à 2026, 22 %, et un seul sur 118 quand l'IA écrit sur le sujet d'un de ces mémoires ou de ces thèses. Un texte sans remarque ne prouve donc rien, un passage signalé non plus. « Rien de vérifiable » se trompe une fois sur cent.

**Refaire la mesure**, après avoir changé une règle, et deux ou trois fois par an (les tics changent) :

```bash
node tests/mesure-relecture.mjs <dossier>
```

Un sous-dossier par sorte de textes, des fichiers `.txt`, un paragraphe par ligne. Les textes de HAL et les réponses publiées de [compar:IA](https://www.data.gouv.fr/datasets/compar-ia) conviennent ; ils restent hors du dépôt. Une formule qui se signale seule ne doit pas revenir plus d'une ou deux fois pour cent mille mots chez les personnes.

#### Chercher ce qui est déjà publié

Tout le texte est lu, ou tout le travail. Un extrait de six mots part pour quatorze mots environ (pour vingt au-delà de soixante pages), jamais pris dans un titre ni dans une citation dont la source est donnée. Trois mots pleins sur six, si possible : assez pour n'être l'expression de personne, et peu à changer pour qui retouche. Là où un document répond, on resserre : les mots d'alentour, cinq par cinq, disent où l'emprunt commence et finit, au mot près. S'il en reste trop peu pour conclure, une seconde lecture décale de deux mots : un emprunt très retouché s'y montre.

**Ce qui part.** Jamais un titre, un nombre, une adresse (courriel, compte, page web, quelle que soit sa fin), ni un mot à majuscule : les noms de personnes et de lieux restent sur l'appareil, et les suites de mots se posent autour d'eux. Un nom tapé sans majuscule ne se reconnaît que s'il en porte une ailleurs dans le texte. Le reste part par petits bouts, et l'écran le dit avant : comme on cherche aussi les mots d'alentour, HAL reçoit la moitié d'un texte où rien n'est retrouvé, et jusqu'à quatre mots sur cinq d'un texte qui contient des emprunts ; Wikipédia et OpenAlex, jusqu'à un tiers. `tests/mesure-plagiat.mjs` compte ce qui part, et ce qui porterait un nom (rien).

**Ce qui compte.** Une vingtaine de mots au moins, presque d'affilée, ou vingt-cinq s'il y a des trous. Quand quatre documents ont les mêmes, il en faut soixante, sans compter les noms propres. Et sept au moins disent quelque chose. Sinon, l'on n'en parle pas : une formule, un titre ou le nom d'une institution se retrouvent partout. Deux textes sur le même sujet ont aussi les mêmes expressions, l'une après l'autre : un passage plein de trous ne compte que si la moitié au moins de ce qui est retrouvé est rare (vingt documents de HAL au plus).

**Ce que tout le monde recopie** (un engagement de non-plagiat, un serment, l'article d'une loi, une définition officielle) se reconnaît à ses extraits : moins d'un sur trois est rare. L'écran le montre à part, « Texte très répandu », sans le compter ni parler de copie : il demande d'où cela vient. Ce qu'un seul document a, juste avant ou juste après, se juge tout seul.

**Ce que l'écran propose.** Des guillemets, seulement si tous les mots y sont : autour de mots changés, ils feraient une fausse citation. Sinon, d'ajouter la source, en note, à la fin de la phrase, dans chaque paragraphe repris (« Ibid. » après la première). Quand la source est déjà dans le paragraphe, il ne manque que les guillemets ; et si plus d'un mot sur dix a changé, il n'y a plus rien à dire. Encore faut-il que ce soit elle : le nom de l'auteur avec l'année ou le prénom, le titre entre guillemets, l'adresse. Un nom de famille seul, qui peut être celui de quelqu'un d'autre, ne suffit pas, et la source d'un paragraphe ne vaut pas pour le suivant. Les noms et les nombres ne partent jamais, donc ne se comparent pas : l'écran demande de vérifier dans le document avant de citer.

- **HAL** cherche une suite exacte de mots dans le texte entier des documents déposés. C'est lui qui trouve l'essentiel.
- **Wikipédia** (en français, en anglais pour un texte en anglais) cherche de même dans tous ses articles. L'article qui répond est comparé au texte sur l'appareil. Un extrait sur quatre passe d'abord, sur tout le texte, puis le reste. Un petit passage que trois articles ont mot pour mot est une formule.
- **OpenAlex** cherche dans des articles et des thèses du monde entier, souvent sans en lire la fin. Il passe après HAL, et ne regarde que ce que HAL n'a pas trouvé. Il ne donne pas le texte de ses documents : on lui demande donc combien des mots s'y trouvent, en quelques fois, et l'écran dit « au moins » quand le compte n'est pas fini.

Sans clé ni compte, une demande à la fois et par service, au rythme que chacun accepte ; un refus fait attendre, puis ralentir. Après une pause ou un arrêt, la recherche reprend où elle en était ; seul le paquet interrompu (quarante-cinq extraits au plus) repart. Se retiennent sur l'appareil, trente jours : l'empreinte des morceaux déjà cherchés, celle de chaque passage retrouvé (un signe par mot, parmi soixante-quatre, pour savoir si on l'a récrit depuis), et la référence de sa source. Jamais une phrase.

**Ce que cela vaut.** Mesuré en décembre 2026 : des passages de 51 thèses, mémoires et articles déposés dans HAL, recopiés au milieu de textes qui n'y sont pas, puis retouchés comme par quelqu'un qui cherche des synonymes : seuls les mots pleins changent. Part des passages retrouvés, dans des textes de dix, cinquante et cent pages :

| Passage recopié | Tel quel | Un mot sur dix changé | Deux sur dix | Trois sur dix |
|---|---|---|---|---|
| 80 mots | 100 % | 77 à 93 % | 33 à 49 % | 3 à 7 % |
| 150 mots | 100 % | 98 à 100 % | 61 à 74 % | 14 à 22 % |
| 300 mots | 100 % | 100 % | 92 à 100 % | 23 à 32 % |

D'un passage retrouvé, le texte souligne presque tout s'il est recopié tel quel (91 à 95 % de ses mots), 82 à 92 % à un mot changé sur dix, 60 à 80 % à deux, un tiers à trois quarts à trois. Rien n'a été retrouvé ailleurs, dans les 293 textes (73 400 mots) où ces passages étaient glissés, tirés plusieurs fois. Ces chiffres viennent de vrais documents, avec un HAL joué sur l'ordinateur (de 40 à 75 passages par case et par longueur ; 26, 132 et 233 demandes à HAL pour dix, cinquante et cent pages). Pour les refaire, après avoir touché à un réglage :

```bash
node tests/mesure-plagiat.mjs <dossier>
```

Le dossier contient « publies » (un fichier `.txt` par document) et « autres » (des textes qui n'y sont pas) ; il reste hors du dépôt.

En vrai, dans HAL, avec les mêmes retouches et 120 passages de 80 et 150 mots : 24 sur 24 à un mot changé sur dix, 27 sur 48 à deux, 4 sur 48 à trois, et rien d'autre. Recopiés tels quels, les 28 passages d'un essai précédent sont tous revenus. Et dans les 293 textes ordinaires (lettres d'étudiants, récits, romans, articles du web : 73 400 mots), HAL n'a retrouvé qu'un passage, et il y est vraiment.

Wikipédia limite les demandes d'un réseau partagé comme celui de l'essai. Sur dix pages lues en entier, elle a rendu les six passages intacts ou à un mot changé sur dix, et 1 sur 3 à deux ; les textes longs restent à mesurer depuis un réseau ordinaire. Avec HAL et OpenAlex, dix pages demandent une petite minute, cinquante pages quatre minutes, cent pages cinq minutes.

**Ce qu'il ne voit pas** : les livres récents, les sites web, la presse, les articles payants, les travaux jamais publiés, les traductions, et un passage récrit de bout en bout. L'écran le dit.

**Essayés, et laissés de côté** : theses.fr, Crossref, DOAJ et Zenodo (des notices, pas de texte) ; CORE, arXiv et infini-gram (refusent un navigateur) ; Google Livres et Semantic Scholar (une clé) ; Gallica, BASE, Érudit et Persée (refusent) ; OpenEdition (pas de recherche ouverte) ; ISTEX (presque rien de plus que HAL) ; Europe PMC (peu de français) ; Internet Archive (lent, non documenté).

### Le détecteur d'IA

Un petit modèle de langue, [ProseGuard](https://huggingface.co/ElderRyan/proseguard) (licence MIT, parti de mmBERT), qui lit un passage et rend une note : à quel point il ressemble aux textes d'IA qu'il a vus. Vocabulaire réduit au français, poids ramenés à 4 bits, il tient en 39 Mo ; avec le moteur de calcul, 55 Mo à télécharger une fois, gardés dans le cache `journal-de-bord-detecteur`, que les mises à jour du site ne vident pas. Il lui faut environ une seconde par passage sur un ordinateur, 220 Mo de mémoire, et Safari 16.4, Chrome 91 ou Firefox 114 au moins. **Aucun texte ne part.**

**Ce qu'il montre.** Trois degrés, jamais un pourcentage : rien à signaler, « un peu », « fort ». Un passage signalé vient avec des pistes qui se vérifient (formules toutes faites, phrases toutes de la même longueur, ni nom ni chiffre) : ce ne sont pas ses raisons, qu'il ne sait pas donner. « Je garde » le fait taire pour ce passage. Il ne juge ni un texte de moins de 150 mots, ni une autre langue que le français, ni un résumé (ce qui suit un titre « Résumé », « Abstract » ou « Summary », jusqu'au titre suivant et 850 mots au plus) : il s'y trompe quatre à six fois plus qu'ailleurs. L'écran dit combien de mots il a lus sur le total, et ce qu'il passe ; arrêté en route, il ne parle que de ce qu'il a lu. Un texte copié d'un PDF arrive coupé à chaque ligne : il le reconnaît et propose de recoller les lignes, d'un geste qui s'annule. Les en-têtes de page, les notes, les listes et les citations restent à part, et le trait d'union d'une fin de ligne se garde ou s'ôte d'après les autres mots du texte. Sur 120 chapitres de dix pages pris dans de vrais PDF : aucun en-tête ni aucune note mêlés au texte, et 10 mots mal recollés sur 489 coupés. Ce qu'il voit n'est ni dans le compte, ni dans « Mon bilan », ni montré à un groupe ou à la promo.

**Ce qu'il vaut** (décembre 2026 ; seuils réglés sur une moitié des documents, taux mesurés sur l'autre ; le détail et les intervalles sont dans `detecteur/chiffres.json`) :

| Textes | Passages | « Fort » | « Fort » ou « un peu » |
|---|---|---|---|
| **Thèses, mémoires, articles d'avant les IA, sans leurs résumés (ce que l'écran annonce)** | 4 149 | 0,2 % | 1,3 % |
| dont ceux tirés après le réglage | 2 278 | 0,2 % | 1,3 % |
| Leurs résumés, que le détecteur ne lit plus | 1 023 | 1,3 % | 5,4 % |
| Livres et romans | 236 | 0,4 % | 4,7 % |
| Étudiants dont le français n'est pas la langue (des rédactions courtes et simples, sur deux sujets) | 167 | aucun | 1,8 % |
| Réponses d'IA de 2025 et 2026, celles qui ont servi à choisir le modèle | 358 | 78 % | 91 % |
| dont celles écrites sur le sujet d'un de ces mémoires | 60 | 62 % | 88 % |
| **D'autres réponses d'IA, de tous genres (celles que l'écran annonce)** | 750 | 60 % | 75 % |
| Texte d'IA à qui l'on a demandé d'écrire comme une personne | 20 | aucun | aucun |
| Texte d'une personne, reformulé par une IA | 30 | 10 % | 33 % |
| Texte d'une personne, corrigé par une IA | 30 | 3 % | 7 % |

Il laisse donc passer un texte d'IA bien retravaillé, souvent même un texte à peine retouché (sur treize passages d'IA signalés, deux seulement le restent sans leurs virgules, six avec une faute dans un mot sur dix), et se trompe quelquefois sur un texte sincère : l'écran le dit au même endroit que le résultat. Le taux de 1,3 % vient de 869 documents ; à 95 %, le vrai est entre 0,9 et 1,7 % (entre 0,1 et 0,4 % pour « fort »). Une relecture indépendante a refait ces chiffres sur des textes que le réglage n'avait pas vus. « Aucun » sur 167 ne promet rien pour un mémoire écrit dans une langue apprise : le vrai taux peut aller jusqu'à 2 %. Essayé dans Firefox 155 et dans WebKit 26.6, le moteur de Safari, sur ordinateur ; pas encore sur un vrai téléphone. L'ouverture demande un instant 280 à 360 Mo de mémoire, puis 190 à 265. Le trafic de GitHub Pages (environ 100 Go par mois) couvre à peu près 1 800 téléchargements par mois.

**Une deuxième version, entraînée en décembre 2026, n'a pas été retenue.** La règle était fixée d'avance : pas plus de fausses alertes, et mieux repérer. Elle repérait mieux les textes d'IA de tous genres, mais beaucoup moins ceux écrits sur le sujet d'un vrai mémoire, et signalait deux copies sincères d'étudiants étrangers sur 167. Il faudrait, pour réussir, des pages universitaires écrites par des IA récentes, et au moins trois cents copies d'étudiants étrangers d'avant 2022.

**Changer de modèle** : remplacer `detecteur/modele.onnx`, puis ses seuils et son empreinte dans `detecteur-modele.js` ; les appareils voient la nouvelle empreinte et proposent de le télécharger.

## Les écrits de groupe

Un travail à plusieurs, sur le même tableau de bord qu'un projet à soi : le même plan, la même date, les mêmes « + ». S'y ajoute ce qui n'existe qu'à plusieurs.

- **Créer** tient en trois écrans : le travail et les prénoms, un plan même provisoire (à taper, à coller, ou repris d'un projet à soi, avec ses pages et ses textes), qui fait quoi. Chaque partie a déjà un prénom, d'un toucher on en change. Rien n'est créé avant le dernier écran, et un brouillon attend trente jours sur l'appareil.
- **Inviter** : un message prêt à envoyer, avec le lien et le code. Qui l'ouvre sans compte voit le plan, choisit son prénom et lit ses parties, puis s'inscrit ou répond seulement au groupe. Douze personnes au plus. « Le changer » donne un nouveau code, et l'ancien lien ne marche plus.
- **Se répartir** : une partie a un ou plusieurs prénoms, ou elle est à prendre. Sa date se calcule d'après celle du rendu et l'ordre du plan ; on peut en choisir une autre. Deux personnes qui prennent la même partie l'apprennent toutes les deux.
- **Compter** : chaque personne note ses pages, ou le groupe relie son document (Google Docs ou Dropbox) et le premier appareil qui ouvre le Journal le relit pour tout le monde. Un lien collé avec le plan, à la création, attend que le groupe existe, puis le document se lit. D'un document que le Journal ne sait pas lire, le groupe garde le lien. Ou bien le groupe écrit ici, et ses pages se comptent d'après ses textes (voir plus bas).
- **Finir** : « C'est écrit », et quelqu'un peut relire. Le total suit ce qui est écrit, pas ce qui était prévu. Ce qui ne se compte pas en pages (la bibliographie, le dépôt) se coche dessous.
- **Partir** : le prénom s'efface, les pages restent, et l'on peut garder une copie du plan et des textes, sans aucun prénom. Quand la dernière personne part, tout est effacé. On peut aussi libérer la place de quelqu'un, qui le lit à sa prochaine visite et peut garder sa dernière copie.

La date, le titre, le plan, le bilan et l'image à partager sont ceux du groupe. Le journal, les notes, les jours d'écriture, le temps du chrono et les défis restent à chaque personne.

### Ce qui ne se fait pas

- **Personne ne mène.** Ni rôle, ni droit à donner : chaque personne change le plan, la date et les prénoms. Deux exceptions, tenues par les règles : on ne prend pas une place déjà reliée à un compte, et l'on ne change pas le prénom de qui a pris la sienne.
- **Personne n'est compté.** Les pages vont à une partie et à un jour, jamais à une personne : dans un document commun, on ne sait pas qui a écrit quoi. Ni classement, ni « qui a fait quoi cette semaine ».
- **Pas de messagerie, pas d'avis par courriel.** « Dire au groupe où on en est » prépare un message à coller là où le groupe se parle déjà.
- **Pas d'écran pour une personne qui enseigne.** Les cours (`courses/…`) et l'heure commune (`meet`) sont prévus dans les données et dans les règles, sans rien à l'écran.
- **Créer, entrer, partir, libérer une place et changer le lien demandent une connexion.** Tout le reste se fait sans réseau et part à son retour.

### Quand deux personnes écrivent en même temps

Le groupe est un seul document. Chaque appareil n'envoie que ce qu'il a changé, champ par champ, et les pages s'ajoutent au lieu de se remplacer : deux « + » en font deux. Trois états se comparent toujours, le dernier reçu, celui de l'écran et celui qui arrive (`changes`, `merge` et `revert` dans `groupes.js`). « Annuler » ne défait que son propre geste.

- **Un envoi refait par le réseau** ne compte qu'une fois. Quand la réponse de la base se perd, l'envoi repart tout seul, et ses pages compteraient double. Chaque envoi qui ajoute quelque chose met donc 1 dans une case à lui (`x`) ; une case qui dit 2 trahit le double, et l'appareil le retire.
- **Une partie retirée** n'est pas effacée (`gone`) : la page que quelqu'un y ajoutait au même moment n'est pas perdue. La personne qui y avait noté des pages lit « Hugo a retiré « Enquête » du plan. Vous y aviez noté 2 pages », avec « La remettre » et « Laisser ».
- **Deux premiers plans au même moment** : un seul reste, et l'autre personne lit « Un plan vient d'être posé par quelqu'un d'autre », avec « Le voir ».
- **Le groupe ne répond pas** (hors ligne, panne) : le Journal montre la dernière copie, avec sa date, et « Réessayer ». Les pages notées entre-temps attendent sur l'appareil et partent à la première réponse.
- **Le groupe est écrit par une version plus récente du site** (`v`) : il se lit, il ne s'écrit pas, et le Journal propose de recharger la page.

### Écrire à plusieurs dans l'éditeur

Chaque partie du plan a un texte, que tout le groupe peut lire : les phrases arrivent chez les autres une douzaine de secondes après chaque pause, et toutes les deux minutes pendant qu'on tape. **Une personne à la fois y écrit** (`stylo.js`) : deux textes tapés au même endroit au même moment ne se fondent jamais proprement, et ne pas le voir coûte plus cher que d'attendre deux minutes.

- **La place se prend en tapant** et se rend toute seule : après deux minutes sans frappe, en changeant de texte ou en fermant l'éditeur. Sans nouvelles depuis six minutes, elle est libre. Il n'y a rien à demander ni à rendre soi-même.
- **« Nos textes »** montre où chaque texte en est et qui écrit. La liste se relit chaque minute tant que quelqu'un écrit et qu'elle est à l'écran, puis ne demande plus rien.
- **Dans la partie de quelqu'un d'autre**, l'éditeur le rappelle et demande un geste de plus (« Écrire ici ») avant la première frappe.
- **Sans réseau**, on lit la dernière copie et l'on peut écrire. Au retour, si quelqu'un a écrit entre-temps, les deux textes se fondent phrase par phrase (`fusion.js`) : ce qu'un seul a changé, ajouté, retiré ou déplacé se retrouve, et rien n'y est deux fois. Là où tous deux ont changé la même phrase, celle du groupe reste et l'autre va dans les versions, avec un message.
- **Reprendre le texte de quelqu'un** en garde d'abord une version, à son nom.
- **Les pages** d'un texte vont à sa partie et au jour, comme celles qu'on note à la main ; seul l'appareil de qui écrit les envoie.
- **Un document commun ou l'éditeur**, jamais les deux : relier un document met l'éditeur du groupe de côté, sans rien effacer.
- **Un texte par chapitre** : si les sous-parties d'un chapitre sont à plusieurs personnes, elles y écrivent à tour de rôle.

Les écrits de groupe attendent la version à jour de `firestore.rules` (étapes 1 et 2 ci-dessous). D'ici là, rien n'en paraît à l'écran.

## Activer « La promo » (une fois, cinq minutes)

1. Ouvrir la [console Firebase](https://console.firebase.google.com/), projet du Journal, **Firestore Database**, onglet **Règles**.
2. Remplacer tout le contenu par celui du fichier [`firestore.rules`](firestore.rules), puis cliquer sur **Publier**.
3. Se donner les outils de modération : dans **Authentication**, copier l'« UID utilisateur » de son propre compte ; dans **Firestore Database**, onglet **Données**, créer la collection `admins` et y ajouter un document dont l'identifiant est cet UID. Il peut rester vide.

À leur prochaine ouverture, les utilisateurs voient apparaître l'onglet « La promo ». Rien à redéployer. **Ne pas ouvrir la promo sans l'étape 3** : un fil ouvert à tous a besoin de quelqu'un qui lit les signalements.

Ces règles font aussi le ménage côté sécurité : le journal et les textes de chaque personne ne sont lisibles que depuis son compte, et tout ce qui n'est pas prévu est fermé. L'éditeur, lui, n'attend rien : il écrit dans l'espace privé du compte, déjà couvert.

Une version 5 encore ouverte dans un onglet continue de fonctionner avec ces règles.

Promo déjà ouverte : deux choses des salons attendent la version à jour de ce fichier. Refaire les étapes 1 et 2 suffit. D'ici là :

- l'objectif que l'on se donne reste sur l'appareil (« Facultatif, pour vous. »), une personne qui a fermé sa page reste affichée jusqu'à la fin, et la fin ne donne pas de total ;
- les caméras (« Se voir travailler ») ne s'affichent pas.

### Ce que la promo montre, et ne montre pas

Une fiche contient : pseudonyme, type d'écrit, présentation, discipline et année (facultatives), et les notes que la personne choisit de partager (8 au plus, 240 caractères chacune). L'avancement (pourcentage, pages de la semaine, série, calendrier de régularité des douze dernières semaines) n'y est que si la personne le montre : « Je le garde pour moi » publie une fiche sans aucun de ces chiffres. Une publication contient le pseudonyme, le type d'écrit, une étiquette, 600 caractères au plus et, si la personne le veut, son avancée du moment.

Jamais : le nom, l'adresse email, le titre du travail, le plan, les textes, les notes privées. Les règles refusent tout autre champ.

### Les garde-fous

- **Pour publier** : une fiche, la charte acceptée et l'âge confirmé (15 ans ou plus). Les règles le vérifient, pas seulement l'interface.
- **Contre les abus** : trente secondes entre deux publications, cinq entre deux réponses, vingt publications et cent cinquante réponses par jour et par personne, cent réponses par publication.
- **Pour allumer sa caméra dans un salon** : être membre, déclarer 18 ans ou plus, et avoir dans la promo un message à soi vieux d'au moins vingt-quatre heures (la carte en porte l'identifiant, les règles vont le lire). Il faut aussi être entré dans le salon, ouvert depuis moins de trois heures. L'image ne passe jamais par la base. Qui n'envoie pas la sienne n'en reçoit aucune : l'application refuse de se relier. Personne ne peut empêcher, en revanche, une image noire ou une capture d'écran.
- **En partant** : quitter la promo ou supprimer son compte retire la fiche, les publications, les réponses, les réactions, les abonnements et ce que l'on a laissé dans les salons (objectif, temps, pages).

### Modérer

Le compte inscrit dans `admins` voit un bouton « Modération » dans la promo : il y lit les signalements, supprime une publication ou une réponse, et exclut un membre (avec ses publications s'il le faut). Le reste se fait à la main dans la console :

- **Signalements** : collection `reports` (auteur du signalement, compte visé, texte signalé, raison).
- **Retirer la photo d'un membre** : ouvrir sa fiche dans la promo, puis « Retirer sa photo ». Sa fiche reste, avec ses initiales ; la personne peut en mettre une autre.
- **Retirer une fiche** : supprimer le document `profiles/{identifiant}`, et `portraits/{identifiant}` s'il existe.
- **Exclure quelqu'un** : créer un document dans la collection `banned`, avec pour identifiant celui du compte, puis supprimer la fiche. La personne garde son journal privé mais ne peut plus rien publier. Pour la réintégrer, supprimer ce document.
- **Couper la caméra de quelqu'un** : dans le salon, « Modérer » (sans avoir à se montrer), ou un toucher sur son image. La personne ne peut pas la rallumer dans ce salon ; « Annuler » le lui permet de nouveau. Exclure quelqu'un de la promo coupe sa caméra dans tous les salons en cours.
- **Couper toutes les caméras** : créer la collection `config` et y ajouter un document dont l'identifiant est `nocams`. Il peut rester vide. Plus personne ne peut allumer sa caméra, et la ligne disparaît des salons à leur prochaine ouverture ; une caméra déjà allumée s'arrête au plus tard à la fin de son salon. Pour les rouvrir, supprimer ce document.

## Données (Firestore)

| Emplacement | Contenu | Qui lit | Qui écrit |
| --- | --- | --- | --- |
| `users/{uid}/thesis/main` | Le journal : plan, pages, dates, notes. Le premier projet occupe la tête du document, les suivants sont dans son champ `projects` (voir l'en-tête de `projets.js`) | la personne | la personne |
| `users/{uid}/texts/{chapitre}` | Le texte d'un chapitre écrit dans l'éditeur, si la personne garde ses textes dans son compte | la personne | la personne |
| `users/{uid}/texts/{chapitre}/v/{id}` | Une version gardée de ce texte (trente au plus par chapitre) | la personne | la personne |
| `users/{uid}/images/{id}` | Une image d'un de ces textes (700 Ko au plus, 10 Mo par compte), et `_index`, la place qu'elles prennent | la personne | la personne |
| `users/{uid}/groups/{groupe}` | Un écrit de groupe, côté privé : la place de la personne (`p`), sa clé (`s`), le code du groupe (`c`), et ce qui n'est qu'à elle dans ce projet (notes, objectif du jour, question du bilan). Une fois par jour, une copie du groupe (`copy`), pour le jour où il ne répondra pas | la personne | la personne |
| `groups/{groupe}` | Un écrit de groupe : titre, plan, dates, prénoms, pages de chaque partie par jour, tâches, document commun (la forme est décrite en tête de `groupes.js`). Aucun compte n'y est nommé | qui en est | qui en est ; qui entre, pour prendre une place libre et rien d'autre |
| `groups/{groupe}/texts/{partie}`, et `…/v/{id}` | Le texte d'une partie, quand le groupe écrit ici, et ses versions : la même forme que dans un compte | qui en est | qui en est |
| `groups/{groupe}/pens/{partie}` | Qui écrit dans ce texte : sa place dans le groupe, l'heure de son dernier signe, le numéro du dernier texte envoyé | qui en est | qui en est |
| `groups/{groupe}/images/{id}` | Les images de ces textes (10 Mo par groupe), et `_index` | qui en est | qui en est |
| `groups/{groupe}/out/{place}` | Une place libérée par quelqu'un d'autre : de quoi le dire à la personne concernée | personnes connectées | qui en est |
| `invites/{code}` | Ce que montre le lien d'invitation : titre, plan, prénoms, dates, tâches. Un seul code par groupe à la fois | tout le monde par le lien, jamais la liste | qui est du groupe |
| `courses/{code}` | Un cours, et la fiche des groupes qui s'y rattachent. Rien ne s'en sert encore à l'écran | tout le monde par le lien ; les fiches, qui a créé le cours et le groupe concerné | qui l'a créé ; un groupe, pour sa fiche |
| `users/{uid}/social/…` | Abonnements, membres masqués, ce qui a déjà été vu, où l'on a répondu et réagi, et les choix « pour moi » ou « en ligne » (un autre appareil les relit avant de republier la fiche) | la personne | la personne |
| `profiles/{uid}` | La fiche publique de la promo | tout le monde par le lien, la liste pour les personnes connectées | la personne |
| `portraits/{uid}` | La photo d'un membre, s'il en met une : un JPEG carré de 256 pixels, redessiné sur son appareil (sans le lieu ni la date du fichier). Sa fiche n'en porte que le numéro, pour ne la relire que si elle change | personnes connectées, une à la fois | la personne ; la modération peut l'effacer |
| `profiles/{uid}/cheers/{from}` | Un encouragement reçu | personnes connectées | celle qui encourage |
| `profiles/{uid}/followers/{from}` | Un abonnement reçu | personnes connectées | celle qui s'abonne |
| `profiles/{uid}/meta/rate` | Le compteur de rythme, contre les abus | la personne | la personne |
| `posts/{id}` | Une publication du fil : texte, étiquette, avancée jointe, réactions, nombre de réponses | personnes connectées | son auteur·e ; chaque membre pour sa propre réaction |
| `posts/{id}/comments/{cid}` | Une réponse | personnes connectées | son auteur·e |
| `posts/{id}/ici/{uid}` | Dans un salon, une personne présente : son dernier signe de vie, l'objectif qu'elle se donne et, à la fin, son temps et ses pages si elle montre son avancement. Effacé quand elle part avant la fin, sinon à une visite suivante, six heures après au plus tôt | les membres | la personne ; la modération peut l'effacer |
| `posts/{id}/cams/{uid}` | Dans un salon, qui a sa caméra allumée : depuis quand, un numéro de séance, les 18 ans déclarés, l'identifiant du message qui prouve l'ancienneté. Ou seulement `off`, quand la modération a coupé cette caméra | les membres | la personne, entrée dans le salon ; la modération. Retiré aussi par une personne présente dont l'appel attend depuis dix secondes : la page s'est fermée d'un coup |
| `posts/{id}/cams/{uid}/mail/{de}_{o ou a}` | De quoi relier deux appareils, dont leur adresse IP. Effacé dès qu'il est lu ; après une page fermée d'un coup, à la visite suivante de l'une des deux personnes | la personne à qui il est écrit | une personne présente, caméra allumée |
| `reports/{id}` | Un signalement | la modération | personnes connectées |
| `config/nocams` | S'il existe, les caméras des salons sont fermées pour tout le monde | personne (les règles seules le regardent) | personne (console seulement) |
| `admins/{uid}` | Les comptes qui modèrent | soi-même (savoir si l'on en est) | personne (console seulement) |
| `banned/{uid}` | Exclusion de la promo | la modération | la modération |

Un texte de l'éditeur est l'arbre JSON de ProseMirror, compressé (`z`, quatre à cinq fois moins de place) ; un navigateur qui ne sait pas compresser l'envoie tel quel (`body`). Il est compressé, pas chiffré : comme toute la base, il est techniquement lisible par qui administre le projet Firebase. La page Confidentialité le dit, et promet que ces textes ne sont pas lus. Un document tient 1 Mio : au-delà (plusieurs centaines de pages dans un seul chapitre), le texte reste sur l'appareil et l'éditeur propose de couper le chapitre en deux.

Le nombre `v` d'un texte dit ce qu'il contient : 1 pour un texte simple, 2 avec des tableaux, 3 avec des images, des polices ou des couleurs, 4 avec des citations, une bibliographie ou des petites capitales. Une version du site qui ne connaît pas ce nombre n'ouvre pas le texte et n'écrit jamais par-dessus. Une citation est du texte ordinaire qui porte une marque `cite` : sa référence y est écrite comme Zotero l'écrit dans Word (`citationID`, `citationItems`, avec la fiche de chaque source). `properties.inNote` dit qu'on l'a voulue dans cette note : elle y reste, même avec un style qui cite dans le texte. Le style choisi est dans `writer.cite` (journal), par projet.

La clé Zotero est dans `users/{uid}/private/zotero` si les textes sont gardés dans le compte, sinon sur l'appareil seulement. Elle ne voyage que dans un en-tête vers api.zotero.org : jamais dans une adresse, le journal ni une sauvegarde. La copie de la bibliothèque (IndexedDB `jdb-zotero`) ne quitte pas l'appareil.

Deux appareils peuvent écrire dans le même chapitre, l'un des deux sans réseau. Chaque envoi porte un numéro (`rev`), le nom de l'appareil (`dev`) et la liste des envois dont il tient compte (`was`). Un appareil qui reçoit un texte écrit sans avoir vu le sien garde les deux : le plus récent reste le texte en cours, l'autre entre dans les versions, avec un message.

Un texte ne porte que l'identifiant de ses images. Elles sont réduites sur l'appareil (1 600 points de large au plus, environ 260 Ko), gardées là, et envoyées au compte si les textes y sont. Quand la place prévue est pleine, les nouvelles restent sur l'appareil et l'éditeur le dit. Une image s'efface, ici et dans le compte, quand plus aucun texte ni aucune version ne s'en sert : aussitôt si l'on vient de supprimer ce texte ou cette version, sinon par un ménage hebdomadaire. Dans le doute (hors ligne, texte illisible, image envoyée depuis moins d'un jour), rien n'est effacé.

Champs du journal : `workType` (le type d'écrit) et `writer` (où sont gardés les textes, si le suivi vient de l'éditeur, la mise en page de la feuille, le style des citations, la page de titre d'un export), `chapters`, `startDate`, `milestones`, `documentTitle`, `updatedAt` (historiques), puis `version`, `deadline`, `deadlineMonth` (seul le mois est visé), `marginDays`, `writingDays`, `extraDays` (jours d'écriture ajoutés un par un), `dailyGoal`, `introLast`, `sessionTime`, `sessionMinutes`, `slots` (horaire propre à un jour de la semaine, une liste d'objets `{ d, t, m }`), `sessions` (séance déplacée ou ajoutée un jour précis, `{ d, t, m }`), `dates` (rendez-vous, `{ d, n, t }`), `alarmMin`, `meetWeeks`, `pauses` (périodes sans rédaction ; une séance retirée est une pause d'un jour), `defis`, `activity` (pages par jour), `journal` (entrées par jour : pages, note, et genre `k` pour une journée de terrain, de lectures… ou un joker ; ce genre est aussi écrit dans `s`, précédé d'un tilde, parce que les versions d'avant la 4.1 gardent `s` mais effacent `k` quand elles réenregistrent le journal), `trackedSince`, `docFiles`, `docIgnore`, `cuts` et `rework` (pages coupées et retravaillées par jour), `wrote` (pages écrites dans l'éditeur, par jour et par partie : `activity` a le total, `wrote` dit où), `time` (moments d'écriture, dans l'éditeur ou observés en direct, par jour : une liste de secondes depuis minuit, début puis fin), `syncLog` (les vingt dernières synchros ou séances : document, jour, heure de début d'une séance, pages portées au journal, mots écrits, retravaillés et coupés, si ce n'étaient que des fautes corrigées, écart par partie), `lastSeenAt`, `appVersion`, `clientId`.

Une fiche de `docFiles` décrit un document synchronisé : nom, date, mots suivis, mots par page de ce document, portée (tout le manuscrit ou un chapitre), niveau de titre des chapitres, et depuis la 4.1 la source de ses pages (`src`), son nombre de pages, la correction éventuelle (`k`), l'identifiant du Google Doc lié (`gdoc`) ou l'adresse du fichier lié (`url`, toujours en `https`), la signature de son contenu (`sig`), et depuis la 6.5 `bare` (les pages qui ne portent qu'un titre n'y sont plus comptées). Jamais le texte.

Firestore refuse un tableau placé directement dans un tableau : toute liste enregistrée est donc une liste de valeurs simples ou d'objets (en 4.1.0, l'horaire propre à un jour était envoyé en tableau de tableaux, ce qui faisait refuser l'enregistrement ; la 5.0 corrige la forme et reprend, depuis la copie locale, ce qui n'avait pas pu être enregistré).

Une place dans un groupe s'ouvre avec une clé tirée au hasard, gardée dans le compte ; le groupe n'en a que l'empreinte (SHA-256), que les règles recalculent. Un prénom ne mène donc ni à un compte, ni à un pseudonyme de la promo.

Les écritures du journal se font en mode `merge` : l'historique d'un appareil n'efface jamais celui d'un autre. Les rares gestes qui retirent une entrée (oublier un document, annuler) réécrivent le journal en entier.

Sur l'appareil (stockage local du navigateur) : quelques réglages (dernière partie travaillée, endroit où l'on s'est arrêté dans chaque texte, type d'écrit, grille de bingo cochée, encouragements déjà annoncés, date de la dernière visite à la promo), une copie de secours du journal, les textes écrits dans l'éditeur et leurs versions (IndexedDB `jdb-texts`, et `jdb-images` pour leurs images : c'est là qu'ils sont enregistrés d'abord, le compte ne vient qu'ensuite), la clé et la copie de la bibliothèque Zotero si on l'a reliée, les empreintes des documents suivis (une par phrase, dans IndexedDB : des nombres, pas le texte), ce que l'on a gardé ou écarté dans la relecture (des empreintes de phrases et des formules), le détecteur d'IA si on l'a téléchargé (55 Mo) et ses notes (un nombre par passage, avec son empreinte), la date, la signature et le nombre de mots de la dernière lecture en direct et, sur Chrome et Edge, le lien vers les fichiers choisis. Un document reçu par « Partager » est gardé dans le cache du navigateur le temps d'être lu, puis effacé. « Supprimer mon compte » efface le tout, et « Se déconnecter » propose d'effacer la copie de l'appareil.

Pour chaque écrit de groupe, l'appareil garde aussi : quand le groupe a répondu pour la dernière fois (`jdb_groupe_lu_…`), ce qui n'a pas pu partir (`jdb_groupe_attente_…`), les envois pas encore vérifiés (`jdb_envois_…`) et les pages notées d'ici, partie par partie, pour redemander une partie retirée (`jdb_groupe_pages_…`). Tout cela s'efface quand on quitte le groupe.

## Tester

```bash
node tests/core.test.mjs
```

Logique pure (dates, série, calendrier et rythme, séances et pauses, joker du lendemain, fichier agenda, plan collé, changements du plan, découpage d'un document en chapitres, titres sans styles, pagination, archives, PDF, liens de partage, autres formats, empreintes (écrit, retravaillé, coupé), suivi en direct, textes et images de l'éditeur, citations (les cinq styles avec le vrai moteur, la bibliothèque Zotero avec une réponse simulée, l'export de tout un livre, les crédits que demandent les licences), relecture (le style, le plagiat sur l'appareil, puis en ligne avec de faux services, `tests/faux-services.mjs`, joués par des documents inventés), phrases du pronostic, dessins de l'étagère, de la semaine et des dernières semaines). Aucune dépendance. `demarre.test.mjs`, dans la même commande, lit `app.js` jusqu'au bout avec une page factice : une erreur qui empêcherait le site de démarrer se voit sans navigateur (Node 22.15 ou plus).

```bash
node tests/e2e.cjs
```

Près de trois cents scénarios dans un vrai navigateur (Playwright) : inscription, arrivée en deux questions, aide, méthodes d'écriture, plan, « Modifier mon plan » au téléphone (ajouter au milieu, renommer, déplacer, glisser du doigt, découper, fusionner, supprimer, coller, garder le total, tout annuler, un autre appareil qui enregistre pendant ce temps), date de rendu et pages par jour, « +1 page », étagère, pronostic et vélocité (ordinateur et téléphone), synchro du document (pages lues dans le fichier, niveaux de titre, titres sans styles, plan refait, chapitre ajouté, nombre de pages corrigé, document oublié, historique et annulation, LibreOffice, PDF, LaTeX, projets en plusieurs fichiers, RTF, copier-coller), fichier lié relu en continu et pages portées au bon jour, Google Doc et Dropbox liés (leurs adresses y sont simulées), Google Doc suivi en direct (horloge du navigateur avancée à la main : séance, objectif en mots, pages exactes, séance de fin de soirée, plan à vérifier, pannes), « Ouvrir avec » et « Partager » (avec le vrai service worker), journée de terrain, joker, pause, défi de la semaine, agenda (ordinateur et téléphone : calendrier, séances, dates, pauses, notes, clavier, Google Agenda, fichier `.ics`), période visée, passage d'une page à l'autre (« Retour », page rechargée), téléphone (onglets, menu), hors ligne, mise à jour entre deux versions, sécurité des données, annonce de mise à jour, promo fermée puis ouverte, lien de fiche, salons d'écriture (la fenêtre, ouvrir, rejoindre, l'objectif avec et sans les règles à jour, la discussion qui attend la pause, le retard, la fin et sa suite, rendez-vous d'un soir ou de chaque semaine, ligne du tableau de bord, lien d'invitation, annonces qui expirent, horloge avancée à la main), bingo, phrases selon l'écrit et l'avancée (un livre sans un mot d'université, texte terminé, première page, retour après une absence), confidentialité et suppression du compte, accessibilité de base (dont le contraste de tous les textes visibles), référencement (`robots.txt`, plan du site, balises de l'accueil, image d'aperçu), photos (créditées, légères, décoratives, et le texte lisible sans elles), éditeur (premier passage, « Enregistrer » et « Mes textes », mise en forme, polices, notes, images, tableaux, collage, citations de Zotero et de Mendeley (y compris face à une version d'avant), style choisi, sources citées, bibliothèque Zotero reliée, cherchée, citée au téléphone et au clavier, hors ligne, puis oubliée, reprise à l'endroit quitté, versions, import et export, suivi, deux appareils, deux onglets, deux comptes, fermeture brutale, hors ligne, ordinateur partagé, téléphone au clavier ouvert), défi du jour et chrono (hors ligne, veille, journée finie, ce qu'un autre appareil a noté entre-temps), plusieurs projets, partage (image, message, panne), fil de la promo (ligne du tableau de bord, geste repris après l'inscription, questions en attente, objectif commun, salles, charte, publications, cœurs, discussions en direct, abonnements, signalements, modération, départ, avancement gardé pour soi même hors ligne ou depuis un autre appareil), ouverture à tous les écrits (du premier écran au tableau de bord, sans un mot de doctorat), débordements sur téléphone de 320 à 414 pixels. Firebase et Zotero y sont remplacés par des bouchons (`tests/stubs`) : aucun compte créé, aucune donnée réelle touchée. Le bouchon de la base refuse ce que la vraie bibliothèque refuse avant tout envoi (un tableau dans un tableau, une fonction), pour qu'une forme de données invalide échoue en test et non en ligne. Pour un seul scénario : `ONLY="Promo ouverte" node tests/e2e.cjs`. Pour aller plus vite, la suite se coupe en parts à lancer en même temps : `PART=1/4 node tests/e2e.cjs`, puis `2/4`, etc.

Sept de ces scénarios suivent un écrit de groupe (« Écrire à plusieurs : … »), avec une seule personne à l'écran : les autres écrivent directement dans la fausse base. `tests/stubs/firebase-firestore.js` en simule les règles (`config.team`) et sait faire taire un groupe (`config.mute`).

```bash
node tests/visages.test.cjs
```

Le moteur des caméras (`visages.js`) dans un vrai Chromium, avec une caméra factice et de vraies liaisons d'une page à l'autre : se voir à deux et à six, ce que cela coûte à la base, une page fermée d'un coup, deux réseaux qui ne se laissent pas relier, une coupure, une personne masquée, une personne qui regarde sans se montrer, une caméra coupée par la modération ou par l'appareil. Trois minutes. Il faut le Chromium complet (`npx playwright install chromium`) : la version allégée n'ouvre pas de caméra.

Les documents de `tests/fixtures` ont une mise en page de thèse (Times New Roman 12, interligne 1,5) ; le nombre de pages attendu dans les tests est celui que LibreOffice leur donne.

```bash
cd tests && npm install && npm run rules
```

Les règles de `firestore.rules` face au vrai moteur de règles, sur l'émulateur local de Firestore (Java requis), puis `social.js` lui-même face à ces règles : publier, répondre, réagir, suivre, signaler, modérer, partir. Si les tests de navigateur ont tourné juste avant, les écritures réellement faites par l'application y sont rejouées.

```bash
cd tests && npm run commun
```

Les écrits de groupe face aux vraies règles : créer, inviter, entrer, envoyer, libérer une place, partir, deux personnes au même moment. Leurs calculs (`groupes.test.mjs`) et le chemin d'un écran à l'autre (`partage.test.mjs`) sont dans `core.test.mjs`, sans dépendance.

## Mentions légales et confidentialité

La fenêtre « Mentions légales » (`#legalModal` dans `index.html`) nomme la personne qui publie, à titre personnel, et les deux hébergeurs, avec leurs adresses et le téléphone de l'hébergeur du site (le numéro que GitHub a déclaré au bureau américain du droit d'auteur : GitHub n'a pas d'assistance par téléphone). La loi (LCEN, article 1-1) permet à une personne qui publie sans activité professionnelle de ne pas afficher son domicile ni son téléphone, à condition d'avoir donné son identité complète à l'hébergeur : vérifier que le compte GitHub qui héberge le site la porte bien. À revoir dès que le site devient une activité (vente, publicité, dons réguliers, société).

La fenêtre « Confidentialité » (`#privacyModal`) dit qui répond des données, ce qui est enregistré, où, pourquoi, combien de temps et les droits de chacun. Elle doit rester vraie : tout ce qui est désormais enregistré dans un compte ou montré aux autres membres s'y ajoute.

## Référencement

Rien de visible dans l'application : tout se passe dans l'en-tête de `index.html` et dans deux fichiers à la racine.

- **L'en-tête de l'accueil** : un titre et une description qui visent le mémoire, la thèse et le rapport de stage ; l'adresse canonique ; l'aperçu quand on partage un lien (`image-partage.png`, en 1200 × 630, pour WhatsApp, LinkedIn, Facebook…) ; des données structurées (`WebSite`, `WebApplication`, gratuite) qui disent aux moteurs ce qu'est le site.
- **`robots.txt`** autorise tout, sauf `/tests/`, et donne l'adresse du plan du site, **`sitemap.xml`**.

Ce qui ne peut se faire que depuis le compte du propriétaire du domaine : déclarer le site dans [Google Search Console](https://search.google.com/search-console) (propriété « Domaine », vérifiée par un enregistrement DNS chez le registraire du domaine, ou « Préfixe d'URL », vérifiée par une balise à ajouter dans l'en-tête de `index.html`), y envoyer `https://lejournaldebord.org/sitemap.xml`, puis demander l'indexation de l'accueil. Bing Webmaster Tools peut ensuite importer le site depuis Search Console.

## Vidéos pour les réseaux sociaux

```bash
node tests/videos/video-1.cjs
```

```bash
node tests/videos/video-2.cjs
```

```bash
node tests/videos/video-3.cjs
```

```bash
node tests/videos/video-4.cjs
```

Chacune fabrique, image par image (façon stop motion, 8 images par seconde), une vidéo verticale de 1080 × 1920 pour les Reels, TikTok et les Stories : le site filmé sur un téléphone avec un compte de démonstration fictif et la base simulée des tests, des légendes sur un papillon adhésif, puis l'adresse du site. La première montre le dépôt de la thèse (chapitres retrouvés, pages comptées, étagère) ; la seconde, sur fond sombre, part de la question du repas de famille (« Et ta thèse, ça avance ? ») et y répond au dessert ; la troisième, sur fond safran, montre la date de fin qui avance à chaque page notée, jusqu'à effacer un retard (compte de démonstration avec cinq mois de suivi) ; la quatrième, sur une page de cahier à grands carreaux, raconte une semaine de thèse comme un journal de bord, une case du bingo par jour, jusqu'au « Bingo », puis la grille complète et l'image à partager (le téléphone y est réglé sur le vendredi 27 novembre 2026, pour retrouver la grille de la semaine 48, celle que racontent les légendes). Le résultat, avec une image de couverture, va dans `tests/.tmp/videos/`. Il faut Playwright et ffmpeg. Relancée après une mise à jour, elle montre la nouvelle version du site. Avec `SHOTS_ONLY=1`, elle s'arrête après les captures du site, pour les vérifier.

La thèse de démonstration (`tests/videos/these-demo.docx`, « Les ponts suspendus en France au XIXe siècle ») est fictive ; `these-demo.py` la refait. La scène où sont composées les images est `tests/videos/scene.html` ; les outils communs (captures, compte de démonstration, composition, encodage) sont dans `tests/videos/commun.cjs`, et chaque vidéo n'est plus qu'un scénario.

## Carrousels pour les réseaux sociaux

```bash
node tests/carrousels/carrousels.cjs
```

Fabrique trois carrousels de slides au format 4:5 (1080 × 1350), celui d'Instagram et de LinkedIn : la présentation du Journal (8 slides), « 5 signes que votre thèse a besoin d'un journal de bord » (7 slides) et le bingo du doctorant de la semaine (6 slides). Le site y est photographié sur un téléphone, avec la thèse de démonstration et le compte de démonstration des vidéos (sans marge avant le dépôt, pour que le verdict se lise directement sur une image fixe), réglé sur le lundi 30 novembre 2026 ; les chiffres des slides sont lus sur l'écran. Pour chaque carrousel, `tests/.tmp/carrousels/` reçoit les PNG numérotés, un PDF (LinkedIn publie les carrousels en document) et un ZIP des PNG (Instagram). `ONLY=bingo` n'en refait qu'un ; `SEMAINE=2026-12-07` fait le bingo d'une autre semaine (n'importe quel jour de cette semaine) ; `REUSE=1` reprend les captures déjà faites, pour retoucher les textes. Le gabarit des slides est `tests/carrousels/slide.html` ; les outils de capture sont ceux des vidéos (`tests/videos/commun.cjs`).

## Publier une nouvelle version

1. Augmenter la version aux trois endroits, avec la même valeur : `VERSION` dans `sw.js`, `APP_VERSION` dans `app.js`, `data-app-version` en tête de `index.html`. Un test vérifie qu'elles concordent.
2. Si la version apporte quelque chose de visible, adapter le texte de « Quoi de neuf ? » (`whatsNewModal`, dans `index.html`). La fenêtre se lit dans le menu et ne s'ouvre jamais d'elle-même : les membres sont peu nombreux, et une annonce à chaque version les lasserait.
3. Si un fichier est ajouté, l'ajouter à `ASSETS_TO_CACHE` dans `sw.js` ; si c'est un module, l'ajouter aussi à la liste `__jdbModules` de `index.html` (elle les demande d'avance, et de nouveau pendant une mise à jour) et à son double en haut de `app.js`. Un test vérifie que les trois listes concordent.
4. Fusionner dans `main`, puis fusionner `main` dans la branche que GitHub Pages publie (`claude/thesis-tracker-spa-Dx6nk`, celle qui contient le fichier `CNAME`). Le site est à jour une minute plus tard.

Le service worker sert toujours la dernière version en ligne ; la copie en cache ne sert que hors ligne ou si le réseau est très lent. Seuls les photos, le moteur des citations et ses styles font exception : reçus une fois, ils sont gardés d'une version à l'autre (un fichier changé doit donc changer de nom ou de dossier). Si, pendant une mise à jour, la page et son script se retrouvent de deux versions différentes, l'application s'en aperçoit, redemande ses fichiers et se recharge toute seule.

## Dépendances externes

- Firebase 10.8.1 (connexion et base de données), chargé depuis `gstatic.com`.
- JSZip, seulement sur un navigateur ancien qui ne sait pas décompresser seul (les autres ouvrent Word et LibreOffice avec `zip.js`, donc aussi hors ligne).
- PDF.js, ProseMirror, SortableJS et html2canvas ne sont pas des dépendances externes : ils sont hébergés avec le site (`vendor/`, détails dans le `LISEZMOI.md` de chaque dossier). Un réseau d'école ou un bloqueur ne peut donc pas les refuser. Tous, sauf SortableJS (glisser-déposer, 45 Ko), sont chargés seulement quand on en a besoin.

Aucune publicité, aucun outil d'analyse tiers, aucune police demandée à un serveur tiers.
