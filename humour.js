/* ============================================================
   HUMOUR — tout ce qui fait sourire, au même endroit
   Pour ajouter une blague : une ligne dans la bonne liste.
   Ton : pince-sans-rire, tendre, jamais moqueur. On rit avec
   celles et ceux qui écrivent, pas d'eux.

   Chaque type d'écrit a son humour : la thèse garde le sien, intact ;
   le mémoire, le rapport et le livre ont leurs propres phrases, en plus
   de celles qui valent pour tout le monde (voir « LE TYPE D'ÉCRIT »).
============================================================ */
import { workOf, wordsFor } from './work.js';

/* ============================================================
   MOTIVATIONAL QUOTES
============================================================ */
export const QUOTES = [
  // Classiques de motivation
  "Un voyage de mille lieues commence par un seul pas. Et une thèse par une seule page. 💪",
  "La persévérance est la clé du succès — chaque mot compte !",
  "Votre futur vous regardera écrire ces lignes avec fierté. Continuez ! ✨",
  "Une thèse se mange comme un éléphant : une bouchée à la fois. 🐘",
  "Le secret du succès ? Commencer. Le reste, c'est de la persévérance.",
  "Chaque page écrite est une victoire. Célébrez-les toutes ! 🏆",
  "L'expertise n'est pas le point de départ, c'est la destination. Vous y êtes presque !",
  "Rome ne s'est pas faite en un jour, mais ils posaient des briques tous les jours. 🏛️",
  "La thèse que vous écrivez aujourd'hui, c'est le livre dont vous serez fier(e) demain. 📚",
  "Il n'y a pas de vent favorable pour qui ne sait où il va. Vous, vous savez ! 🧭",
  "Le talent fait ce qu'il peut, la volonté fait ce qu'elle veut. Vous avez les deux ! 💡",
  "Chaque chapitre fini est une montagne franchie. Regardez derrière vous ! ⛰️",
  "La rédaction, c'est 1 % d'inspiration et 99 % de tasses de café. ☕ Vous gérez !",
  "Ne comptez pas les jours, faites que chaque jour compte. 📅",
  // Humour doctorat
  "Si Word plante, c'est le signe qu'il faut aller boire un café. ☕ Revenez plus fort.",
  "Votre bibliographie fait peur à vos amis. C'est bon signe. 📖",
  "Écrire 3 pages aujourd'hui, c'est 3 de moins pour demain. Mathématiques du doctorat. 🔢",
  "Votre chat pense aussi que vous travaillez bien. Il dort sur le clavier pour le prouver. 🐱",
  "La soutenance, c'est le boss final. Mais vous avez tous les chapitres pour vous entraîner. 🎮",
  "Un·e doctorant·e sans café, c'est comme une thèse sans bibliographie : ça tient pas. ☕",
  "Les données ne mentent pas. Parfois elles se trompent juste un peu. 📊",
  "Votre état de l'art est si complet que vous connaissez des articles que leurs auteurs ont oubliés. 🧐",
  "Réviser pour la 17e fois le même chapitre, c'est de la discipline. Pas de l'obsession. Promis. 🔄",
  "La procrastination, c'est votre cerveau qui dit 'je réfléchis encore'. Juste 5 minutes. ⌚",
  "Chaque note de bas de page est une preuve d'amour pour votre sujet. 💛",
  "'En cours de rédaction' est le statut le plus honorable qui soit. Portez-le avec fierté. ✒️",
  "Votre thèse va changer le monde. Même si personne ne le sait encore sauf vous. 🌍",
  "Un paragraphe par jour éloigne le burn-out pour toujours. (Presque.) 🧘",
  "Votre directeur·trice dit 'à retravailler' ? Traduction : 'vous êtes sur la bonne voie !'. 🛤️",
  "Si Hemingway pouvait écrire avec une gueule de bois, vous pouvez écrire après une réunion de labo. 💪",
  "Le Wi-Fi de la BU est lent, mais pas autant que le temps entre deux relectures. ⏳",
  "Votre introduction sera parfaite après la soutenance. C'est une loi universelle. 😌",
  "Chaque 'ctrl+S' est un petit acte de courage. Sauvegardez souvent, écrivez toujours. 💾",
  "La thèse, c'est un marathon. Aujourd'hui vous posez un pied devant l'autre. C'est suffisant. 🏃",

  // Directeurs de thèse fantômes
  "Mon directeur a répondu à mon mail en moins d'un mois. Je note ça dans mes percées historiques. 📬",
  "Le directeur de thèse est comme le yéti : on entend parler de lui, on cherche sa trace, mais on le voit rarement. 🦶",
  "Réponse du directeur après 3 semaines : 'Intéressant.' 11 mois de travail. 'Intéressant.' 🙂",
  "Mon directeur est en conférence à Barcelone, puis Lisbonne, puis Tokyo. La thèse, elle, attend à Paris. ✈️",
  "J'ai posé une question à mon directeur en septembre. Sa réponse est attendue pour le prochain printemps. 🌸",
  "'On se voit la semaine prochaine ?' — dit mon directeur. C'était il y a 6 semaines. 📅",
  "Mon directeur m'a lu 40 pages. Retour : 'Pas mal.' Je vis de ce 'pas mal' depuis 3 mois. 🫶",

  // La famille et les proches qui ne comprennent rien
  "'C'est pour quand tu auras un vrai travail ?' — ma mère, chaque repas de Noël depuis 3 ans. 🍗",
  "'Et ça sert à quoi exactement ?' — question posée par 100 % de la famille à 100 % des repas. 🍽️",
  "'Tu fais encore tes études ? À ton âge !' — tata Monique, inchangée depuis le début du doctorat. 👵",
  "J'ai expliqué ma thèse à mes parents. Ils m'ont conseillé de passer le concours de la fonction publique. 📋",
  "'T'es chercheur·se ? Tu cherches quoi ?' Bonne question, tonton. Très bonne question. 🔍",
  "Tout le monde pense que vous 'êtes encore à l'école'. Personne ne sait que vous portez le monde de la recherche sur vos épaules. 🌍",
  "'Donc t'es payé(e) pour lire des livres ?' Oui. Non. En fait, c'est compliqué. 📚",

  // Doctorants et l'IA
  "L'IA a rédigé le plan en 3 secondes. J'ai passé 3 semaines à comprendre pourquoi c'était faux. 🤖",
  "ChatGPT invente des références bibliographiques. Moi j'invente des délais de rendu. On est pareils. 📖",
  "L'IA m'a conseillé d'aller prendre l'air pour débloquer mes idées. Elle n'a pas complètement tort. 🌳",
  "Mon directeur a lu mon dernier chapitre : 'C'est très bien écrit.' Merci. Vraiment merci. 😇",
  "Avec l'IA on écrit 10 pages en 1h. Les corriger prend 3 jours. C'est ce qu'on appelle le progrès. 📝",
  "L'IA fait le résumé. Moi je fais la souffrance. C'est la collaboration humain-machine dans toute sa splendeur. 🤝",
  "Utiliser l'IA pour une thèse, c'est comme utiliser un GPS : c'est vous qui conduisez, mais parfois il dit n'importe quoi. 🗺️",

  // Rentre dedans (mais marrant)
  "Les 5 étapes du doctorat : enthousiasme, doute, panique, déni, soutenance. Vous en êtes où ? 📍",
  "Votre hypothèse de départ a survécu 6 mois. C'est bien. Les chercheurs expérimentés tiennent 3. 💀",
  "Si votre thèse était une startup, elle serait en 'pivot permanent' depuis 2 ans. C'est une feature, pas un bug. 🔄",
  "Vous avez supprimé 40 pages de travail ? Bien. L'élagage fait partie du processus. Pleurez quand même, c'est normal. 🌿",
  "La thèse, c'est 4 ans à répondre à des questions que personne ne vous a posées. Bienvenue dans la recherche. 🎓",
  "Le syndrome de l'imposteur ? C'est juste votre cerveau qui n'a pas encore reçu le mémo que vous êtes brillant(e). 🧠",
  "Votre introduction sera parfaite le lendemain de la soutenance. C'est une loi de la nature. 🌌",
];

/* ============================================================
   FUNNY CAPTIONS — image de partage Instagram
   Chaque objet couvre une tranche d'avancement [min, max] (%)
   et contient un tableau de phrases. La logique de sélection
   choisit aléatoirement une phrase dans la bonne tranche.
============================================================ */
export const FUNNY_CAPTIONS = [
  {
    range: [0, 5],
    phrases: [
      "J'ai ouvert le document. C'est un grand pas.",
      "La page blanche me regarde. Je la regarde aussi.",
      "Le titre est provisoire. Ma santé mentale aussi.",
      "Mon directeur de thèse m'a vu aujourd'hui. Il m'a souri. C'est inquiétant.",
      "J'ai déjà lu 3 résumés. Je suis épuisé.",
      "Je suis encore en phase de 'cadrage'. Cadrage de mon lit.",
    ],
  },
  {
    range: [6, 15],
    phrases: [
      "J'ai fait un plan. Il est beau. Il ne sera jamais respecté.",
      "La première sous-section est rédigée. Le monde est à moi.",
      "Je commence à comprendre mon sujet. Un peu. Pas du tout.",
      "J'ai trouvé une référence bibliographique parfaite. Elle est en allemand.",
      "Le café est mon meilleur ami. Et mon seul ami.",
      "Ma thèse n'est pas un sprint, c'est une randonnée. En tongs.",
    ],
  },
  {
    range: [16, 30],
    phrases: [
      "J'écris. Enfin, je tape sur des touches. C'est bon signe.",
      "Ma bibliographie fait 2 pages. C'est plus que ma thèse.",
      "Je ne sais plus si je suis chercheur·se ou ghostwriter pour mon directeur.",
      "J'ai l'impression de creuser une galerie. J'espère qu'il y a de l'or au bout.",
      "Le nombre de pages augmente. Mon amour-propre diminue.",
      "J'ai rêvé que ma thèse était un chat. Elle m'ignorait.",
    ],
  },
  {
    range: [31, 50],
    phrases: [
      "J'ai une citation d'éléphant sur mon écran. Je commence à le détester.",
      "Ma thèse n'avance pas. Elle est comme un chat qui dort. Tout le temps.",
      "J'ai envie de devenir éleveur·se de chèvres. Mais j'ai pas de chèvres.",
      "Mes amis se marient, ont des enfants. J'ai une thèse. Et des cernes.",
      "Je suis au milieu de l'éléphant. C'est sombre.",
      "J'ai peur de mon document Word. Il contient trop de '...'",
    ],
  },
  {
    range: [51, 75],
    phrases: [
      "Je commence à voir la lumière au bout du tunnel. C'est peut-être un train.",
      "J'ai enfin rédigé le 'Cadre Théorique'. Je n'y comprends toujours rien.",
      "Je suis devenu·e expert·e en 'discussion'. Surtout avec moi-même.",
      "Ma thèse est comme un vieux meuble. Elle est bancale, mais je l'aime bien.",
      "J'ai plus de pages rédigées que restantes. C'est de la magie.",
      "J'ai l'impression de courir un marathon. J'ai plus de jambes.",
    ],
  },
  {
    range: [76, 95],
    phrases: [
      "Le document Word est devenu trop gros. J'ai peur qu'il explose.",
      "Mon directeur m'a envoyé un mail. J'ai peur d'ouvrir ma boîte.",
      "J'ai l'impression de relire les mêmes phrases pour la centième fois.",
      "Le dénouement approche. J'ai envie de pleurer. De joie, j'espère.",
      "J'ai une date de fin estimée. J'espère qu'elle est fausse.",
      "Le stress est inversement proportionnel au nombre de pages restantes.",
    ],
  },
  {
    range: [96, 100],
    phrases: [
      "La conclusion est écrite. C'est la fin. Ou le début.",
      "Je n'y crois pas. C'est fini. Enfin presque. Il reste les corrections.",
      "J'ai une thèse. Je suis devenu·e une créature de légende.",
      "L'éléphant est mangé. Il était bon.",
      "C'est fait. Enfin. Je vais pouvoir dormir.",
      "Le document final est prêt. J'ai peur d'appuyer sur 'Envoyer'.",
    ],
  },
];

export function getFunnyCaption(pct) {
  const bucket = FUNNY_CAPTIONS.find(b => pct >= b.range[0] && pct <= b.range[1])
    ?? FUNNY_CAPTIONS[FUNNY_CAPTIONS.length - 1];
  const pool = forWork(bucket.phrases);
  return pool[Math.floor(Math.random() * pool.length)];
}


/* ============================================================
   DICTIONNAIRE DU DOCTORANT — définitions de la note du jour
============================================================ */
export const DICTIONARY = [
  "État de l'art (n. m.) : art de citer deux cents personnes pour expliquer qu'on n'est d'accord avec aucune.",
  "Problématique (n. f.) : question que l'on formule en dernier et que l'on présente en premier.",
  "Terrain (n. m.) : endroit où la réalité refuse poliment de confirmer l'hypothèse.",
  "Comité de suivi (n. m.) : réunion annuelle où l'on jure que, cette fois, le calendrier est réaliste.",
  "Directeur, directrice (n.) : personne très disponible entre deux colloques.",
  "Note de bas de page (n. f.) : lieu où vivent les meilleures idées et les plus longues phrases.",
  "Financement (n. m.) : durée officielle de la thèse. À ne pas confondre avec sa durée réelle.",
  "Soutenance (n. f.) : trois heures pour résumer cinq ans à cinq personnes, dont deux ont tout lu.",
  "Bibliographie (n. f.) : liste des livres que l'on aurait aimé avoir le temps de lire.",
  "Relecture (n. f.) : activité consistant à découvrir une coquille dans le titre.",
  "Plan (n. m.) : document provisoire depuis le premier jour, définitif la veille du dépôt.",
  "Corpus (n. m.) : ce qui était « presque constitué » il y a deux ans.",
  "Pot de thèse (n. m.) : seule partie de la soutenance dont tout le monde se souvient.",
  "Séminaire (n. m.) : lieu où l'on apprend à hocher la tête avec profondeur.",
  "Échéance (n. f.) : date à partir de laquelle on commence vraiment.",
  "Article (n. m.) : chapitre de thèse qui a réussi.",
  "Résumé (n. m.) : exercice consistant à faire tenir cinq ans en 1 700 signes, espaces comprises.",
  "Annexes (n. f. pl.) : là où reposent en paix trois mois de travail.",
  "Hypothèse (n. f.) : certitude en sursis.",
  "Vacances (n. f. pl.) : période où l'on culpabilise dans un cadre agréable.",
  "Rapporteur n° 2 (n. m.) : lecteur qui, lui, a trouvé la page 214.",
  "Zotero (n. pr.) : logiciel que l'on promet d'utiliser correctement à la prochaine thèse.",
  "Version finale (loc.) : nom du fichier juste avant « version finale 2 ».",
  "Reformuler (v.) : réécrire la même phrase jusqu'à ce qu'elle se rende.",
];

/**
 * Espaces insécables à la française : jamais de « ? », de « : » ni de guillemet fermant
 * seul en début de ligne, jamais de « 10 » séparé de son « h ».
 */
export function typo(text) {
  return String(text || '')
    .replace(/« /g, '«\u00A0')
    .replace(/ »/g, '\u00A0»')
    .replace(/ ([?!:;])/g, '\u00A0$1')
    .replace(/(\d) (h|p\.|%|cm|signes)(?![A-Za-zÀ-ÿ])/g, '$1\u00A0$2')
    .replace(/n° /g, 'n°\u00A0');
}

/* Les émojis sont retirés à l'affichage : une note de bas de page reste sobre. */
export function plain(text) {
  return typo(String(text || '')
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{23E9}-\u{23FF}\u{2300}-\u{231F}]/gu, '')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+([.…])/g, '$1') // « café ☕. » devient « café. » (l'espace avant « ! » et « ? » est conservée)
    .trim());
}

/* ============================================================
   LE TYPE D'ÉCRIT — thèse (par défaut), mémoire, rapport, livre, autre.
   La thèse garde toutes ses phrases, telles quelles. Les autres types reçoivent :
   · les phrases qui valent pour tout le monde (celles de la thèse, moins ce qui parle de doctorat ;
     pour un rapport ou un livre, moins tout ce qui parle d'université) ;
   · leurs propres phrases (EXTRA_QUOTES, EXTRA_DICTIONARY, BINGO_MORE…).
============================================================ */
let work = 'these';
export function setWorkType(t) { work = workOf(t); }

// Ce qui ne parle qu'aux doctorant·es : « thèse » comme mot (pas « hypothèse »), doctorat, labo, colloque…
const DOCTORAL = /(?:^|[^a-zà-ÿ])th[èe]se|doctora|docteur|thésard|comité de suivi|financement|rapporteur|(?:^|[^a-zà-ÿ])labo|colloque|(?:^|[^A-Za-z])TD(?![A-Za-z])|chercheu|la recherche|pot de |payé|concours|article/i;
// Ce qui ne parle qu'à l'université : direction, soutenance, bibliographie, terrain…
const ACADEMIC = /direct(?:eur|rice|ion)|soutenance|jury|(?:^|[^A-Za-zà-ÿ])BU(?![A-Za-zà-ÿ])|bibliograph|état de l'art|corpus|hypothèse|problématique|zotero|séminaire|terrain|note de bas de page|annexe|cf\. infra|référence|cit(?:é|er) |étudiant|inscription|résumé|données|école|études|dépôt|recherche/i;

/** Les phrases d'une liste qui conviennent à un type d'écrit (toutes, pour une thèse). */
function forWork(pool, type = work) {
  const t = workOf(type);
  if (t === 'these') return pool;
  const light = pool.filter(x => !DOCTORAL.test(x));
  if (t === 'memoire') return light.length ? light : pool;
  const strict = light.filter(x => !ACADEMIC.test(x));
  return strict.length ? strict : light.length ? light : pool;
}

/* Les phrases propres à chaque type d'écrit (elles s'ajoutent à celles qui valent pour tout le monde). */
export const EXTRA_QUOTES = {
  memoire: [
    "Un mémoire se mange comme un éléphant : une bouchée à la fois. Un éléphant de taille raisonnable, disons.",
    "« Tu le rends quand, ton mémoire ? » La question préférée de celles et ceux qui n'en écrivent pas.",
    "Le mémoire est dû en juin. En mai, on découvre que juin arrive vite.",
    "Votre introduction sera parfaite le lendemain du rendu. C'est une loi universelle.",
    "Quatre-vingts pages, annexes non comprises. Les annexes, elles, comprennent tout.",
    "Votre direction de mémoire a écrit « à préciser » dans la marge. Elle n'a pas précisé quoi.",
    "Un stage, des cours, un mémoire, une vie. Choisissez-en trois.",
    "La problématique tient en une phrase. La trouver a pris trois mois.",
    "Les partiels sont passés. Le mémoire, lui, attendait sagement son tour.",
    "« J'ai presque fini mon plan » est une phrase qui a déjà servi.",
    "Relire son mémoire, c'est découvrir une personne qui écrivait à 2 h du matin.",
    "Le binôme de BU est une institution : on ne se parle pas, on se surveille, on avance.",
    "La soutenance dure vingt minutes. On y pense depuis vingt semaines.",
    "Un mémoire fini vaut mieux qu'un mémoire parfait. Les deux n'ont jamais été vus ensemble.",
  ],
  rapport: [
    "Un rapport de stage se rédige pendant le stage. C'est ce que tout le monde dit après.",
    "« Présentation de l'entreprise » : la partie la plus facile à écrire, donc la plus longue.",
    "Vous avez tenu un carnet de bord pendant le stage ? Non. Personne. C'est normal.",
    "Vingt pages hors annexes. On commence donc par les annexes.",
    "Décrire ses missions sans écrire « diverses tâches » : tout l'art du rapport.",
    "L'organigramme est en page 4. Vous y avez passé une après-midi.",
    "Le rapport est à rendre lundi. Dimanche soir est un moment très productif.",
    "Votre tuteur ou votre tutrice relira le rapport. Enfin, l'introduction et la conclusion.",
    "« Ce stage m'a beaucoup apporté » : phrase vraie, mais qui ne fait pas une page.",
    "Une page par jour, et le rapport est bouclé avant la panique. C'est mathématique.",
    "La conclusion s'écrit en dernier. L'introduction aussi, en réalité.",
    "Les remerciements : première page du rapport, dernière chose à laquelle on pense.",
    "Le sommaire automatique fait gagner une heure. Apprendre à le faire en prend deux. Faites-le quand même.",
    "Un dossier rendu à l'heure est un dossier commencé en avance. Vous êtes là : c'est bon signe.",
  ],
  livre: [
    "Un roman s'écrit une page à la fois. Les jours fastes, deux.",
    "Le premier jet a le droit d'être mauvais. C'est même sa seule obligation : exister.",
    "« Et il parle de quoi, ton livre ? » Vous avez trois phrases. Elles changent chaque semaine.",
    "Vos personnages n'en font qu'à leur tête. C'est bon signe : ils existent.",
    "On ne corrige pas une page blanche. On corrige très bien une page ratée.",
    "Le chapitre 1 a été réécrit sept fois. Le chapitre 12 attend son tour, sans rancune.",
    "Écrire tous les jours, même peu. Les livres finis sont faits de « même peu ».",
    "Vous avez ouvert le manuscrit, relu la veille, changé une virgule. C'est une séance.",
    "« J'attends l'inspiration » est le nom poli d'une pause. Elle arrive plus vite quand on écrit.",
    "Le milieu du livre est un marécage. Tout le monde le traverse. On en sort par la page suivante.",
    "Un jour, quelqu'un lira cette phrase sans savoir qu'elle vous a coûté une matinée.",
    "Votre carnet d'idées est plein. Votre manuscrit en est jaloux.",
    "Supprimer un chapitre entier, c'est encore écrire. Ça fait mal, mais c'est écrire.",
    "Le titre viendra. En attendant, « Roman_v4_vrai.docx » fait très bien l'affaire.",
    "Personne n'attend ce livre. C'est une liberté immense, et une excellente raison de se fixer une échéance.",
    "Les auteur·es publié·es ont un secret : ils et elles ont fini.",
    "Mille mots aujourd'hui. Ou cent. Cent, c'est déjà cent de plus qu'hier.",
    "Relire à voix haute : la méthode la plus sûre pour inquiéter ses voisins et améliorer ses dialogues.",
  ],
  autre: [
    "Un texte long se finit comme il a commencé : une page après l'autre.",
    "Le plus dur est d'ouvrir le document. C'est fait.",
    "On n'écrit jamais « quand on aura le temps ». On écrit aujourd'hui, un peu.",
    "Le plan est provisoire. Le texte aussi, jusqu'au dernier jour.",
    "Une page par jour, et dans un an vous aurez un livre. Ou au moins un très gros brouillon.",
    "Écrire, c'est surtout réécrire. Mais il faut bien commencer par écrire.",
  ],
};

export const EXTRA_DICTIONARY = {
  memoire: [
    "Mémoire (n. m.) : document que l'on porte en soi pendant un an et que le jury lit en une soirée.",
    "Date de rendu (n. f.) : horizon qui avance vers vous sans prévenir.",
    "Directeur, directrice de mémoire (n.) : personne qui suit douze mémoires et se souvient très bien du vôtre.",
    "Stage (n. m.) : période où l'on n'écrit pas son mémoire, pour de très bonnes raisons.",
    "Normes de présentation (n. f. pl.) : document de huit pages lu la veille du rendu.",
    "Remerciements (n. m. pl.) : seule page que tout le monde lira.",
    "Plan détaillé (n. m.) : promesse faite en janvier.",
  ],
  rapport: [
    "Rapport de stage (n. m.) : récit de deux mois, rédigé en deux soirs.",
    "Structure d'accueil (n. f.) : entreprise dont on découvre l'histoire le jour où il faut l'écrire.",
    "Missions (n. f. pl.) : ce que l'on a fait, raconté comme si c'était prévu.",
    "Tuteur, tutrice (n.) : personne à qui l'on promet un brouillon pour vendredi.",
    "Annexes (n. f. pl.) : seule partie du rapport qui grossit sans effort.",
    "Bilan personnel (n. m.) : partie où l'on apprend que l'on a « gagné en autonomie ».",
    "Sommaire (n. m.) : document provisoire jusqu'à l'impression.",
    "Convention de stage (n. f.) : seul document signé à temps.",
  ],
  livre: [
    "Premier jet (n. m.) : version que personne ne lira, et sans laquelle il n'y aura rien à lire.",
    "Page blanche (n. f.) : page qui attend. Elle n'est pas pressée, elle.",
    "Bêta-lecteur, bêta-lectrice (n.) : personne courageuse à qui l'on dit « sois honnête » en espérant le contraire.",
    "Incipit (n. m.) : première phrase, écrite en dernier.",
    "Synopsis (n. m.) : exercice consistant à dire en une page ce que l'on n'a pas su dire en trois cents.",
    "Réécriture (n. f.) : ce que l'on appelle écrire, à partir de la deuxième fois.",
    "Manuscrit (n. m.) : fichier que l'on sauvegarde à trois endroits et que l'on n'ouvre à aucun.",
    "Personnage secondaire (n. m.) : celui qui finit par voler le livre.",
    "Point final (n. m.) : signe de ponctuation le plus difficile à placer.",
    "Inspiration (n. f.) : visiteuse qui passe surtout pendant que l'on travaille.",
  ],
  autre: [],
};

function hash(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

/** Toutes les notes d'un type d'écrit : celles qui valent pour lui, puis les siennes. */
export function footnotesFor(type = work) {
  const t = workOf(type);
  const base = forWork(QUOTES.concat(DICTIONARY), t);
  return t === 'these' ? base : base.concat(EXTRA_QUOTES[t] || [], EXTRA_DICTIONARY[t] || []);
}

/** La note de bas de page du jour : la même pour toutes celles et ceux qui écrivent la même chose. */
export function footnoteOfDay(dayKey) {
  const pool = footnotesFor();
  return plain(pool[hash('note-' + dayKey) % pool.length]);
}

export function randomFootnote(not) {
  const pool = footnotesFor();
  let t = not;
  for (let i = 0; i < 6 && t === not; i++) t = plain(pool[Math.floor(Math.random() * pool.length)]);
  return t;
}

/* ============================================================
   GRADES — le titre honorifique du moment, selon l'avancement
============================================================ */
export const GRADES = [
  [0,   "Doctorant·e en phase d'incubation"],
  [1,   "Auteur·e d'une première page (la plus dure)"],
  [10,  'Défricheur·se de problématique'],
  [25,  'Bâtisseur·se de chapitres'],
  [40,  'Résident·e permanent·e de la BU'],
  [50,  'Mi-thésard·e, mi-légende'],
  [65,  'Spécialiste mondial·e de son propre sujet'],
  [80,  'Rédacteur·rice en apnée'],
  [95,  'À une virgule de la soutenance'],
  [100, 'Docteur·e en puissance (restent les corrections)'],
];

// Hors thèse, chaque type d'écrit a ses titres (mêmes paliers)
const GRADES_FOR = {
  memoire: ["Étudiant·e en phase d'incubation", "Auteur·e d'une première page (la plus dure)", 'Défricheur·se de problématique',
    'Bâtisseur·se de chapitres', 'Résident·e permanent·e de la BU', 'Mi-étudiant·e, mi-légende', 'Spécialiste mondial·e de son propre sujet',
    'Rédacteur·rice en apnée', 'À une virgule du rendu', 'Diplômé·e en puissance (restent les corrections)'],
  rapport: ["Stagiaire en phase d'observation", "Auteur·e d'une première page (la plus dure)", "Explorateur·rice de l'organigramme",
    'Bâtisseur·se de parties', 'Archiviste de ses propres missions', 'Mi-stagiaire, mi-légende', "Spécialiste mondial·e de sa structure d'accueil",
    'Rédacteur·rice en apnée', 'À une virgule du rendu', 'Rapport bouclé (restent les annexes)'],
  livre: ["Auteur·e en phase d'incubation", "Auteur·e d'une première page (la plus dure)", 'Dompteur·se de page blanche',
    'Bâtisseur·se de chapitres', 'Habitant·e de son propre manuscrit', 'Mi-auteur·e, mi-légende', 'Seul·e à connaître la fin',
    'Écrivain·e en apnée', 'À une virgule du point final', 'Premier jet terminé (restent les réécritures)'],
  autre: ["Auteur·e en phase d'incubation", "Auteur·e d'une première page (la plus dure)", 'Défricheur·se de plan',
    'Bâtisseur·se de chapitres', 'Habitué·e de la page du matin', 'Mi-auteur·e, mi-légende', 'Spécialiste mondial·e de son propre sujet',
    'Rédacteur·rice en apnée', 'À une virgule de la fin', 'Texte terminé (restent les corrections)'],
};

/** Le titre du moment. type : celui d'une autre personne (sa fiche dans la promo) ; sinon le mien. */
export function gradeFor(pct, type = work) {
  let at = 0;
  GRADES.forEach(([min], i) => { if (pct >= min) at = i; });
  const mine = GRADES_FOR[workOf(type)];
  return mine ? mine[at] : GRADES[at][1];
}

/** Le grade suivant, avec les mots du type d'écrit : { min, name }, ou null au dernier. */
export function nextGrade(pct, type = work) {
  const g = GRADES.find(([min]) => min > pct);
  return g ? { min: g[0], name: gradeFor(g[0], type) } : null;
}

/* ============================================================
   PETITES PHRASES — sous l'objectif du jour, aux étapes clés
============================================================ */
const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

export function todayLine({ done, goal, restDay, idleDays, streak, hasDeadline, weekday }) {
  if (done > 0 && done >= goal) {
    return weekday % 2
      ? 'Objectif du jour atteint. Vous pouvez fermer Word la tête haute.'
      : 'Objectif du jour atteint. Le reste de la journée vous appartient (en théorie).';
  }
  if (restDay) return `Jour de repos. ${{ these: 'La thèse', memoire: 'Le mémoire', rapport: 'Le rapport', livre: 'Le livre' }[work] || 'Le texte'} aussi a droit à son week-end.`;
  if (idleDays >= 14) return `Dernière page notée il y a ${idleDays} jours. On ne juge pas. On note, c'est tout.`;
  if (idleDays >= 4) return `Dernière page notée il y a ${idleDays} jours. Le document ne dit rien, mais il n'en pense pas moins.`;
  if (streak >= 5) return `${streak} jours d'affilée. Ce serait dommage de s'arrêter un ${WEEKDAYS[weekday]}.`;
  return hasDeadline && !(done > 0) ? `Objectif calculé pour ${wordsFor(work).dl.keep}.` : '';   // rien à dire : la jauge suffit
}

export const MILESTONE_LINES = {
  25:  'Premier quart rédigé. Le jury prend note.',
  50:  typo('La moitié est derrière vous. Statistiquement, c\'était la plus dure (source : aucune).'),
  75:  'Trois quarts. On commence à entendre le pot de thèse.',
  100: typo('Dernière page écrite. Restent la relecture, la mise en forme et le dépôt. Mais quand même : bravo.'),
};

const MILESTONES_FOR = {
  memoire: { 75: 'Trois quarts. La soutenance commence à ressembler à une vraie date.',
    100: 'Dernière page écrite. Restent la relecture, la mise en forme et le rendu. Mais quand même : bravo.' },
  rapport: { 25: 'Premier quart rédigé. C\'est noté, et c\'est mérité.', 75: 'Trois quarts. La ligne d\'arrivée est en vue.',
    100: 'Dernière page écrite. Restent la relecture, les annexes et le rendu. Mais quand même : bravo.' },
  livre: { 25: 'Premier quart écrit. Le livre existe un peu plus qu\'hier.', 75: 'Trois quarts. La fin n\'est plus une idée, c\'est un chapitre.',
    100: 'Dernière page écrite. Le premier jet existe : tout le reste n\'est que réécriture. Bravo.' },
  autre: { 25: 'Premier quart rédigé. C\'est noté, et c\'est mérité.', 75: 'Trois quarts. La ligne d\'arrivée est en vue.',
    100: 'Dernière page écrite. Restent la relecture et la mise en forme. Mais quand même : bravo.' },
};

/** La phrase d'un palier (25, 50, 75, 100 %), avec les mots du type d'écrit. */
export function milestoneLine(ms) {
  return typo((MILESTONES_FOR[work] || {})[ms] || MILESTONE_LINES[ms]);
}

export function streakLine(n) {
  const lines = {
    3:  '3 jours d\'affilée. C\'est officiellement une habitude.',
    7:  '7 jours d\'affilée. Même votre direction serait impressionnée (elle ne le dira pas).',
    14: '14 jours d\'affilée. Pensez quand même à voir la lumière du jour.',
    30: '30 jours d\'affilée. Vous êtes devenu·e une légende du labo.',
  };
  if (work !== 'these') {
    if (work !== 'memoire') lines[7] = '7 jours d\'affilée. Une semaine entière : ça s\'appelle une routine.';
    lines[30] = work === 'memoire' ? '30 jours d\'affilée. Vous êtes devenu·e une légende de la BU.' : '30 jours d\'affilée. Un mois sans rater un jour : vous êtes une légende.';
  }
  return lines[n] || `${n} jours d'affilée. Respect.`;
}

/* ============================================================
   LE PRONOSTIC — la petite phrase sous la date de fin estimée
   Elle commente la situation (en avance, en retard, en hausse…)
   sans jamais faire la morale : une date, ça se rattrape.
============================================================ */
export const PROGNOSIS = {
  none: [
    'Le pronostic attend vos premières pages. Lui aussi sait procrastiner.',
    'Pas encore de pronostic : il faut un peu de suivi pour faire une règle de trois.',
    'Deux semaines de suivi, et le Journal osera une date. Pas avant : il a sa déontologie.',
  ],
  early: [
    'Quelques jours de données, c\'est mince. On a vu des articles publiés avec moins.',
    'Pronostic en préparation. Comme un résumé de colloque, il arrivera juste à temps.',
    'Les premiers jours, le Journal observe et ne juge pas. Profitez-en : au doctorat, c\'est rare.',
  ],
  done: [
    'Dernière page écrite. Il reste la bibliographie, mais ça, personne ne le compte.',
    'Rédaction terminée. Vous pouvez dire « soutenance » sans que la voix tremble.',
    'C\'est écrit. Ce qui suit s\'appelle la relecture, et ça se fait avec du thé.',
  ],
  paused: [
    'Période sans rédaction : le pronostic vous attend, sans soupirer.',
    'En pause déclarée. La date ne bouge pas : elle non plus n\'écrit pas en ce moment.',
  ],
  overdue: [
    'La date prévue est passée. Une date, ça se déplace ; une thèse, ça s\'écrit toujours page par page.',
  ],
  gain: [
    'Aujourd\'hui, la fin s\'est rapprochée. Elle fait ça à chaque page.',
    'Journée productive : le calendrier vient de perdre une manche.',
    'Vous venez de gagner des jours de vie après la thèse. On les dit excellents.',
    'Des pages aujourd\'hui. Quelque part, une date de soutenance vient de frémir.',
    'C\'est noté, et la date a bougé. Dans le bon sens, pour une fois qu\'une date fait ça.',
  ],
  soon: [
    'La fin est à portée de semaine. Prévenez la famille : cette fois, c\'est vrai.',
    'Dernière ligne droite. Le crémant du pot de thèse peut aller au frais.',
  ],
  ahead_big: [
    'De l\'avance, et pas qu\'un peu. Ne l\'ébruitez pas, on vous confierait des TD.',
    'À ce rythme, vous aurez le temps de relire. Voire de dormir.',
    'Une avance pareille, c\'est suspect. Le Journal a recompté : c\'est bien vous.',
  ],
  ahead: [
    'Dans les temps. Votre direction va croire à une erreur de calcul.',
    'En avance sur le calendrier. Savourez : c\'est la phrase la plus rare du doctorat.',
    'Dans les temps, avec un peu de marge pour les imprévus. Il y en aura : c\'est une thèse.',
  ],
  exact: [
    'Pile à l\'heure. Les astres ou la méthode, on ne saura jamais.',
  ],
  tight: [
    'À temps, de justesse. La relecture se fera dans le train, comme les meilleures.',
    'Vous arrivez à l\'heure, mais essoufflé·e. Un peu plus chaque semaine, et la relecture respire.',
  ],
  behind_small: [
    'Quelques jours de retard : à l\'échelle d\'une thèse, une note de bas de page.',
    'Un retard de cet ordre se rattrape en deux bonnes semaines. Vous en avez déjà eu.',
    'Presque dans les temps. Il manque un dimanche pluvieux bien employé.',
  ],
  behind: [
    'En retard sur le papier. Bonne nouvelle : le papier, c\'est vous qui l\'écrivez.',
    'Le calendrier râle un peu. Une page aujourd\'hui lui clouerait le bec.',
    'Du retard, oui. Mais une date qui avance à chaque page, ça se négocie.',
  ],
  behind_far: [
    'À ce rythme, le jury aura le temps de changer de coiffure. À vous de le surprendre.',
    'La date paraît loin ? Elle se rapproche dès que vous écrivez une page. Vraiment : essayez.',
    'C\'est loin, mais c\'est une date. Hier encore, c\'était « un jour ».',
  ],
  free: [
    'Une date de fin : vous avez enfin une réponse à « alors, cette thèse ? ».',
    'À ce rythme, la fin existe. C\'est déjà plus que pour beaucoup de thèses.',
    'Notez cette date quelque part. Vos proches voudront des comptes.',
  ],
  far: [
    'C\'est loin. Mais une date lointaine vaut mieux qu\'un « bientôt ».',
    'Rendez-vous lointain, mais ferme. Et il avance à chaque page.',
  ],
  faster: [
    'Vous accélérez. Le document commence à s\'inquiéter.',
    'Rythme en hausse. Quelqu\'un a trouvé son plan.',
    'Ça accélère. À ce train, il faudra bientôt prévenir l\'imprimeur.',
  ],
  slower: [
    'Petit coup de mou. Même les marathoniens marchent aux ravitaillements.',
    'Le rythme baisse. Rien d\'irréversible : la date se rattrape une page à la fois.',
    'Rythme en baisse. Une thèse est une course de fond : on a le droit de reprendre son souffle.',
  ],
};

/* Hors thèse : ces phrases s'ajoutent à celles qui valent pour tout le monde, pour que chaque registre en ait. */
const PROGNOSIS_MORE = {
  early: [
    'Les premiers jours, le Journal observe et ne juge pas. Écrivez, il prend des notes.',
    'Une page ne fait pas un rythme. Deux semaines, si : le pronostic arrive.',
  ],
  done: ['Dernière page écrite. Prenez une minute : ça n\'arrive pas tous les jours.'],
  overdue: ['La date prévue est passée. Une date, ça se déplace ; un texte, ça s\'écrit toujours page par page.'],
  gain: ['Des pages aujourd\'hui. Quelque part, une date de fin vient de frémir.'],
  soon: ['Dernière ligne droite. Vous pouvez commencer à choisir comment fêter ça.'],
  ahead: [
    'Dans les temps. Savourez : la phrase est rare.',
    'Dans les temps, avec un peu de marge pour les imprévus. Il y en aura.',
  ],
  behind_small: ['Quelques jours de retard : à l\'échelle d\'un texte long, une virgule.'],
  free: ['Une date de fin : vous avez enfin une réponse à « alors, ça avance ? ».'],
  slower: ['Rythme en baisse. Écrire est une course de fond : on a le droit de reprendre son souffle.'],
};

/**
 * Les registres qui conviennent à la situation.
 * c : { status, basis, hasEnd, paused, margin, tight, daysToEnd, gainToday, velocity, trend }
 *   status    'done' | 'overdue' | 'ontrack' | 'behind' | 'nopace' | 'none'
 *   margin    jours d'avance (positif) ou de retard (négatif)
 *   tight     on arrive avant l'échéance, mais en mordant sur le temps gardé pour relire
 *   daysToEnd jours d'ici la fin estimée
 *   trend     évolution du rythme en quatre semaines (pages par semaine), ou null
 */
export function prognosisMoods(c) {
  if (c.status === 'done') return ['done'];
  if (c.paused) return ['paused'];
  if (c.basis === 'early') return ['early'];
  if (!c.hasEnd) return ['none'];
  // Le jour où l'on a écrit, on fête : pas de remarque sur le retard
  const happy = c.gainToday > 0;
  const moods = happy ? ['gain'] : [];
  if (c.daysToEnd != null && c.daysToEnd <= 30) moods.push('soon');
  if (c.status === 'ontrack') moods.push(c.margin >= 60 ? 'ahead_big' : c.margin > 0 ? 'ahead' : 'exact');
  else if (!happy) {
    if (c.status === 'overdue') moods.push('overdue');
    else if (c.status === 'behind') moods.push(c.tight ? 'tight' : -c.margin <= 30 ? 'behind_small' : -c.margin <= 180 ? 'behind' : 'behind_far');
    else moods.push(c.daysToEnd > 1095 ? 'far' : 'free');
  }
  if (c.trend != null && c.velocity > 0) {
    const was = Math.max(0.1, c.velocity - c.trend);   // le rythme d'il y a quatre semaines
    if (c.trend >= 0.3 && c.trend / was >= 0.15) moods.push('faster');
    else if (!happy && c.trend <= -0.3 && c.trend / was <= -0.15) moods.push('slower');
  }
  return moods;
}

/** La phrase du jour pour cette situation : la même toute la journée, une autre demain. */
export function prognosisLine(c, dayKey) {
  const moods = prognosisMoods(c);
  const pool = work === 'these' ? moods.flatMap(m => PROGNOSIS[m] || [])
    : moods.flatMap(m => (PROGNOSIS[m] || []).filter(x => !DOCTORAL.test(x) && (work === 'memoire' || !ACADEMIC.test(x))).concat(PROGNOSIS_MORE[m] || []));
  return pool.length ? typo(pool[hash(`fin-${dayKey}-${moods.join('+')}`) % pool.length]) : '';
}

export const GHOST_LINES = [
  "Le yéti n'a toujours pas été aperçu.",
  'Pas de nouvelles, bonnes nouvelles ? Rien n\'est moins sûr.',
  'Votre chapitre fait peut-être le tour des colloques.',
  "Une relance polie n'a jamais fâché personne.",
].map(typo);
/** Les petites phrases d'attente quand un chapitre est chez qui le relit, pour le type d'écrit en cours. */
export const ghostLines = () => (work === 'these' ? GHOST_LINES : forWork(GHOST_LINES).concat(typo('Les bonnes lectures prennent du temps. Les autres aussi.')));

/* ============================================================
   BINGO DU DOCTORANT — neuf cases par semaine, les mêmes pour tous
============================================================ */
export const BINGO = [
  "J'ai rangé mon bureau au lieu d'écrire",
  'Ma direction a répondu « intéressant »',
  'On m\'a demandé « et ça sert à quoi ? »',
  "J'ai changé la police de ma thèse",
  "J'ai relu trois fois la même phrase",
  'Un article fait exactement ma thèse (en mieux)',
  "J'ai écrit « cf. infra » sans savoir où",
  "Word a planté (ou LaTeX n'a pas compilé)",
  "J'ai envisagé d'ouvrir une chèvrerie",
  '« C\'est pour quand, la soutenance ? »',
  "J'ai ouvert Zotero. Puis je l'ai refermé.",
  "J'ai réécrit mon plan (encore)",
  'Un mail commençant par « Suite à notre échange »',
  "J'ai trouvé une coquille dans mon titre",
  "J'ai lu un article jusqu'au bout",
  "J'ai dit « j'avance bien » sans conviction",
  'Une réunion qui aurait pu être un mail',
  "J'ai supprimé plus que je n'ai écrit",
  "J'ai cité quelqu'un que je n'ai pas fini de lire",
  'Ma bibliographie a grossi, pas mon texte',
  "J'ai travaillé le week-end « juste une heure »",
  "J'ai expliqué mon sujet, on a changé de sujet",
  "Séminaire : j'ai hoché la tête sans comprendre",
  'Une note de bas de page plus longue que la page',
  "J'ai trouvé LA référence. Elle est en allemand.",
  "Le Wi-Fi de la BU m'a lâché·e",
  '« On en reparle la semaine prochaine »',
  "J'ai nommé un fichier « version finale 3 »",
  "J'ai compté mes pages au lieu d'en écrire",
  'Syndrome de l\'imposteur avant 10 h',
  'Un café de trop, un paragraphe de moins',
  'Une idée géniale sous la douche (oubliée depuis)',
  "J'ai remis la relecture à demain",
  'Dossier d\'inscription : il manque une pièce',
  'On m\'a présenté·e comme « encore étudiant·e »',
  "J'ai écrit une vraie belle phrase",
];

/** Semaine ISO : { year, week, id: 'AAAA-Sww' } */
export function isoWeek(date = new Date()) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const year = d.getUTCFullYear();
  const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
  return { year, week, id: `${year}-S${String(week).padStart(2, '0')}` };
}

/* Les cases propres à chaque type d'écrit : elles s'ajoutent à celles qui valent pour tout le monde. */
export const BINGO_MORE = {
  memoire: [
    "J'ai changé la police de mon mémoire",
    '« Tu le rends quand, ton mémoire ? »',
    "J'ai relu les normes de présentation (enfin)",
    "J'ai compté les jours avant le rendu",
    'Mon binôme de BU a plus avancé que moi',
    "J'ai révisé un partiel au lieu d'écrire",
    'Ma direction a répondu « à préciser »',
    "J'ai écrit les remerciements avant l'introduction",
    "J'ai mis à jour le sommaire (il a tout cassé)",
    "Un mémoire de l'an dernier fait le mien (en mieux)",
    "J'ai calculé combien de pages par jour il me reste",
    "J'ai promis un plan détaillé pour lundi",
  ],
  rapport: [
    "J'ai écrit « diverses missions »",
    "J'ai refait l'organigramme",
    "J'ai cherché l'histoire de l'entreprise sur son site",
    "J'ai compté les pages hors annexes",
    '« Ce stage m\'a beaucoup apporté »',
    "J'ai commencé par la page de garde",
    'On attend mon brouillon pour vendredi',
    "J'ai écrit le dimanche soir",
    "J'ai agrandi les marges (un peu)",
    "J'ai retrouvé mes notes de stage (trois lignes)",
    "J'ai mis à jour le sommaire (il a tout cassé)",
    "J'ai écrit les remerciements en premier",
    "Une capture d'écran pour gagner une demi-page",
  ],
  livre: [
    "J'ai réécrit la première phrase",
    'Un personnage a changé de prénom',
    'On m\'a demandé « et il parle de quoi ? »',
    "J'ai cherché un titre au lieu d'écrire",
    "J'ai relu au lieu d'avancer",
    "J'ai noté une idée sur mon téléphone à 2 h",
    "J'ai supprimé un chapitre entier",
    "J'ai changé de point de vue narratif",
    "J'ai « fait des recherches » tout l'après-midi",
    "J'ai imaginé la couverture",
    "J'ai préparé mon discours de remerciements",
    'Un dialogue lu à voix haute, seul·e',
    "J'ai écrit dans un café pour faire écrivain·e",
    "Mon plan n'a pas survécu au chapitre 3",
    "J'ai compté mes mots trois fois",
    "Une scène écrite d'une traite",
    "J'ai acheté un nouveau carnet",
    '« Tu écris toujours ton livre ? »',
  ],
  autre: [
    "J'ai cherché un titre au lieu d'écrire",
    "J'ai relu au lieu d'avancer",
    "J'ai changé la police de mon texte",
    '« Alors, ça avance ? »',
    "J'ai écrit le dimanche soir",
    "J'ai acheté un nouveau carnet",
  ],
};

/** Toutes les cases d'un type d'écrit. Celles de la thèse ne changent pas. */
export function bingoCases(type = work) {
  const t = workOf(type);
  return t === 'these' ? BINGO : forWork(BINGO, t).concat(BINGO_MORE[t] || []);
}

/** Les neuf cases de la semaine : le même tirage pour toutes celles et ceux qui écrivent la même chose. */
export function bingoGrid(weekId, type = work) {
  const t = workOf(type);
  const cases = bingoCases(t);
  const idx = cases.map((_, i) => i);
  let seed = hash('bingo-' + weekId + (t === 'these' ? '' : '-' + t)) || 1;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  for (let i = idx.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [idx[i], idx[j]] = [idx[j], idx[i]];
  }
  return idx.slice(0, 9).map(i => typo(cases[i]));
}

/** Le nom du bingo, selon ce que l'on écrit. */
export function bingoTitle(type = work) {
  return { these: 'Le bingo du doctorant', memoire: 'Le bingo du mémoire', rapport: 'Le bingo du rapport', livre: 'Le bingo de l\'écrivain·e' }[workOf(type)] || 'Le bingo de la rédaction';
}

const BINGO_LINES = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

export function bingoScore(ticks) {
  const on = new Set(ticks);
  const lines = BINGO_LINES.filter(l => l.every(i => on.has(i))).length;
  const n = on.size;
  let text;
  if (n === 9) text = `Grille complète. Semaine ${{ these: 'de doctorat', livre: 'd\'écriture' }[work] || 'de rédaction'} parfaitement normale.`;
  else if (lines > 0) text = `Bingo${lines > 1 ? ' (' + lines + ' lignes)' : ''}. Ce n'est pas forcément une bonne nouvelle.`;
  else if (n === 0) text = 'Aucune case. Soit la semaine commence, soit vous mentez.';
  else text = `${n} case${n > 1 ? 's' : ''} sur 9. La semaine n'est pas finie.`;
  return { n, lines, text };
}

/* ============================================================
   LA PROMO — pseudonymes et petites phrases, par type d'écrit
============================================================ */
export const PSEUDONYMS = [
  'Hypothèse Fragile', 'Corpus Rebelle', 'Annexe Oubliée', 'Terrain Glissant', 'Échantillon Biaisé',
  'Postulat Douteux', 'Variable Cachée', 'Bibliographie Sauvage', 'Chapitre Fantôme', 'Note Infrapaginale',
  'Ibid.', 'Op. cit.', 'Et al.', 'Cf. infra', 'Loc. cit.', 'Rapporteur n° 2', 'Plan Provisoire',
  'Version Finale 3', 'Problématique Mouvante', 'Méthodo Flottante', 'Concept Opératoire', 'Citation Tronquée',
  'Tableau 12', 'Figure 3 bis', 'Guillemet Fermant', 'Point-Virgule', 'Erratum', 'Addendum', 'Sic',
  'Résumé en 1 700 signes', 'Marge de 2,5 cm', 'Interligne 1,5', 'Mot-Clé n° 6', 'Passim',
];

// Ceux qui vont à tout le monde, et ceux de chaque type d'écrit (la thèse et le mémoire gardent la liste d'origine)
const PSEUDONYMS_ALL = ['Plan Provisoire', 'Version Finale 3', 'Guillemet Fermant', 'Point-Virgule', 'Erratum', 'Addendum', 'Sic',
  'Marge de 2,5 cm', 'Interligne 1,5', 'Chapitre Fantôme', 'Virgule Baladeuse', 'Coquille', 'Brouillon n° 4', 'Page 1 sur ?'];
const PSEUDONYMS_FOR = {
  rapport: ['Page de Garde', 'Annexe 7', 'Sommaire Automatique', 'Organigramme Flou', 'Convention Signée', 'Diverses Missions',
    'Machine à Café', 'Badge Visiteur', 'Réunion de 9 h', 'Open Space', 'Bilan Personnel', 'Stagiaire Anonyme'],
  livre: ['Premier Jet', 'Page Blanche', 'Incipit', 'Chapitre Un', 'Personnage Secondaire', 'Narrateur Douteux', 'Point de Vue',
    'Deus ex Machina', 'Ellipse', 'Prologue', 'Épilogue Provisoire', 'Quatrième de Couverture', 'Adverbe de Trop', 'Marque-Page',
    'Synopsis', 'Flash-Back', 'Fin Ouverte', 'Carnet Neuf'],
  autre: ['Premier Jet', 'Page Blanche', 'Carnet Neuf', 'Marque-Page', 'Fin Ouverte', 'Titre Provisoire'],
};

export function pseudonymsFor(type = work) {
  const t = workOf(type);
  return t === 'these' || t === 'memoire' ? PSEUDONYMS : PSEUDONYMS_ALL.concat(PSEUDONYMS_FOR[t] || []);
}

export function randomPseudonym(not, type = work) {
  const pool = pseudonymsFor(type);
  let p = not;
  for (let i = 0; i < 8 && p === not; i++) p = pool[Math.floor(Math.random() * pool.length)];
  return p;
}

/* Une salle = celles et ceux qui écrivent la même chose. Sans salle : toute la promo. */
const ROOM_WHO = {
  these: ['1 doctorant·e est inscrit·e', n => `${n} doctorant·es sont inscrit·es`],
  memoire: ['1 personne écrit son mémoire ici', n => `${n} personnes écrivent leur mémoire ici`],
  rapport: ['1 personne écrit son rapport ici', n => `${n} personnes écrivent leur rapport ici`],
  livre: ['1 auteur·e écrit son livre ici', n => `${n} auteur·es écrivent leur livre ici`],
  autre: ['1 personne écrit ici', n => `${n} personnes écrivent ici`],
};
// À quoi ressemble le total de la semaine : [pages, « soit … »]
const ROOM_EQ = { these: [250, 'thèse', 'thèses'], memoire: [80, 'mémoire', 'mémoires'], rapport: [30, 'rapport de stage', 'rapports de stage'], livre: [300, 'roman', 'romans'] };

/**
 * La phrase d'ouverture de la promo. room : le type d'écrit de la salle affichée ('' : tout le monde).
 * Sans salle et sans personne d'un autre type, on retrouve la phrase d'origine (la salle des doctorants).
 */
export function promoLead(count, pages, room = 'these') {
  const all = !room;
  const t = all ? 'autre' : workOf(room);
  if (count === 0) {
    return t === 'these' ? 'La salle des doctorants est encore vide. Il faut bien que quelqu\'un allume la lumière.'
      : 'La salle est encore vide. Il faut bien que quelqu\'un allume la lumière.';
  }
  const [one, many] = all ? ['1 personne est inscrite', n => `${n} personnes sont inscrites`] : ROOM_WHO[t];
  const who = count === 1 ? one : many(count);
  const where = t === 'these' || all ? ' dans la promo' : '';
  if (pages <= 0) return typo(`${who}${where}. Aucune page notée cette semaine : tout le monde réfléchit très fort.`);
  const p = Math.round(pages * 10) / 10;
  const eqOf = ROOM_EQ[all ? 'livre' : t];
  const eq = eqOf && pages >= eqOf[0] / 10
    ? ` Soit ${(pages / eqOf[0]).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} ${eqOf[pages / eqOf[0] >= 1.95 ? 2 : 1]}, à peu près.`
    : ' C\'est un début, et les débuts comptent.';
  return `${who}${where}. Cette semaine, ${p.toLocaleString('fr-FR')} page${p >= 2 ? 's ont été noircies' : ' a été noircie'}.${eq}`;
}

export function rankTitle(rank, pages) {
  if (!(pages > 0)) return '';
  if (rank === 1) return 'major de promo cette semaine';
  if (rank <= 3) return 'mention très honorable';
  return '';
}
