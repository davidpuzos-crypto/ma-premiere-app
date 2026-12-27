/* ============================================================
   LE TYPE D'ÉCRIT — thèse, mémoire, rapport, livre, ou autre chose.
   Le Journal est né pour les thèses ; il sert à tout ce qui s'écrit
   sur la durée. Ce module porte ce qui change d'un type à l'autre :
   les mots de l'interface, le nom de l'échéance, la personne qui
   relit, les activités hors rédaction, les modèles de plan.

   Sans choix (compte d'avant la 6.0), ce sont les mots de la thèse :
   rien ne change pour celles et ceux qui étaient déjà là.
   Module pur : aucun accès à la page.
============================================================ */

export const WORK_TYPES = ['these', 'memoire', 'rapport', 'livre', 'autre'];
export const isWorkType = t => typeof t === 'string' && WORK_TYPES.includes(t);
/** Le type effectif : celui choisi, sinon la thèse. */
export const workOf = t => (isWorkType(t) ? t : 'these');

/* L'échéance ne porte pas le même nom partout : on dépose une thèse, on rend un mémoire, on se fixe une
   échéance pour un livre. Chaque forme est écrite en entier : pas de grammaire calculée, pas d'accord raté. */
const DEADLINES = {
  depot: {
    n: 'dépôt', N: 'Dépôt', on: 'dépôt prévu le', the: 'le dépôt', The: 'Le dépôt', date: 'date de dépôt', Date: 'Date de dépôt',
    myDate: 'ma date de dépôt', yourDate: 'votre date de dépôt', aimed: 'Dépôt visé', aimedFor: 'la période visée pour mon dépôt', period: 'Période visée pour le dépôt',
    inf: 'déposer', ask: 'Quand déposez-vous\u00A0?', keep: 'tenir votre dépôt', saved: 'Date de dépôt enregistrée',
  },
  rendu: {
    n: 'rendu', N: 'Rendu', on: 'rendu prévu le', the: 'le rendu', The: 'Le rendu', date: 'date de rendu', Date: 'Date de rendu',
    myDate: 'ma date de rendu', yourDate: 'votre date de rendu', aimed: 'Rendu visé', aimedFor: 'la période visée pour mon rendu', period: 'Période visée pour le rendu',
    inf: 'rendre', ask: 'Quand rendez-vous votre travail\u00A0?', keep: 'tenir votre date de rendu', saved: 'Date de rendu enregistrée',
  },
  echeance: {
    n: 'échéance', N: 'Échéance', on: 'échéance le', the: 'l\'échéance', The: 'L\'échéance', date: 'échéance', Date: 'Échéance',
    myDate: 'mon échéance', yourDate: 'votre échéance', aimed: 'Échéance visée', aimedFor: 'la période que je vise', period: 'Période visée',
    inf: 'finir', ask: 'Quand voulez-vous avoir fini\u00A0?', keep: 'tenir votre échéance', saved: 'Échéance enregistrée',
  },
};

/* La personne qui relit : une direction de thèse ou de mémoire, un tuteur ou une tutrice de stage,
   des premières lectures pour un livre. sentLabel : où est un chapitre envoyé ; youLabel : le même, dans le bilan qu'elle reçoit. */
const READERS = {
  direction: {
    my: 'ma direction', your: 'votre direction', sentLabel: 'Chez la direction', youLabel: 'Chez vous', sentAt: 'chez la direction', sentTo: 'Envoyé à ma direction',
    meet: 'Point avec ma direction', sendPages: 'Envoyer mes pages à ma direction', pagesTo: 'Mes pages à ma direction',
    sendBody: 'Envoyer à ma direction ce que j\'ai écrit depuis la dernière fois, même imparfait.',
  },
  tuteur: {
    my: 'mon tuteur ou ma tutrice', your: 'votre tuteur ou votre tutrice', sentLabel: 'En relecture', youLabel: 'Chez vous', sentAt: 'en relecture', sentTo: 'Envoyé en relecture',
    meet: 'Point avec mon tuteur ou ma tutrice', sendPages: 'Envoyer mes pages à mon tuteur ou ma tutrice', pagesTo: 'Mes pages à mon tuteur ou ma tutrice',
    sendBody: 'Envoyer à mon tuteur ou ma tutrice ce que j\'ai écrit depuis la dernière fois, même imparfait.',
  },
  lecteurs: {
    my: 'mes premières lectures', your: 'qui vous relit', sentLabel: 'En relecture', youLabel: 'En relecture', sentAt: 'en relecture', sentTo: 'Envoyé en relecture',
    meet: 'Retours de lecture', sendPages: 'Faire lire mes pages', pagesTo: 'Mes pages à faire lire',
    sendBody: 'Faire lire ce que j\'ai écrit depuis la dernière fois, même imparfait.',
  },
};

const WORDS = {
  these: {
    label: 'Une thèse', short: 'thèse', Short: 'Thèse', room: 'Thèses',
    my: 'Ma thèse', myl: 'ma thèse', your: 'votre thèse', a: 'une thèse', titleOf: 'Titre de la thèse', title: 'Titre de votre thèse',
    proj: 'Mon projet de thèse', day: 'Ma journée de thèse', dayLine: 'Une journée de thèse',
    noPages: 'Une thèse, ce n\'est pas que des pages.', advance: 'Ma thèse avance', file: 'these',
    who: 'doctorant·e', whos: 'doctorant·es', among: 'Entre doctorant·es', manuscript: 'manuscrit',
    idle: 'Terrain, lectures, colloque… ou joker', breaks: 'terrain, colloque, congés…', dates: 'Rendez-vous, rendu, colloque…', coverEx: 'Université, direction, année',
    field: 'Discipline', fieldEx: 'ex. Histoire, Biologie…',
    bye: 'Bonne route, et bonne soutenance.', end: 'la soutenance',
    dl: 'depot', reader: 'direction',
  },
  memoire: {
    label: 'Un mémoire', short: 'mémoire', Short: 'Mémoire', room: 'Mémoires',
    my: 'Mon mémoire', myl: 'mon mémoire', your: 'votre mémoire', a: 'un mémoire', titleOf: 'Titre du mémoire', title: 'Titre de votre mémoire',
    proj: 'Mon mémoire', day: 'Ma journée de travail', dayLine: 'Une journée de travail',
    noPages: 'Un mémoire, ce n\'est pas que des pages.', advance: 'Mon mémoire avance', file: 'memoire',
    who: 'étudiant·e', whos: 'étudiant·es', among: 'Entre étudiant·es', manuscript: 'mémoire',
    idle: 'Lectures, terrain, analyse… ou joker', breaks: 'examens, stage, congés…', dates: 'Rendez-vous, rendu, soutenance…', coverEx: 'Université, direction, année',
    field: 'Discipline', fieldEx: 'ex. Droit, Sociologie…',
    bye: 'Bonne route, et bonne soutenance.', end: 'la soutenance',
    dl: 'rendu', reader: 'direction',
  },
  rapport: {
    label: 'Un rapport ou un dossier', short: 'rapport', Short: 'Rapport', room: 'Rapports et dossiers',
    my: 'Mon rapport', myl: 'mon rapport', your: 'votre rapport', a: 'un rapport', titleOf: 'Titre du rapport', title: 'Titre de votre rapport',
    proj: 'Mon rapport', day: 'Ma journée de travail', dayLine: 'Une journée de travail',
    noPages: 'Un rapport, ce n\'est pas que des pages.', advance: 'Mon rapport avance', file: 'rapport',
    who: 'étudiant·e', whos: 'étudiant·es', among: 'Entre étudiant·es', manuscript: 'rapport',
    idle: 'Stage, recherches, plan… ou joker', breaks: 'examens, stage, congés…', dates: 'Rendez-vous, rendu, oral…', coverEx: 'École, entreprise, année',
    field: 'Filière', fieldEx: 'ex. Commerce, Soins infirmiers…',
    bye: 'Bonne route, et bon rendu.', end: 'le rendu',
    dl: 'rendu', reader: 'tuteur',
  },
  livre: {
    label: 'Un livre', short: 'livre', Short: 'Livre', room: 'Livres',
    my: 'Mon livre', myl: 'mon livre', your: 'votre livre', a: 'un livre', titleOf: 'Titre du livre', title: 'Titre de votre livre',
    proj: 'Mon livre', day: 'Ma journée de travail', dayLine: 'Une journée de travail',
    noPages: 'Un livre, ce n\'est pas que des pages.', advance: 'Mon livre avance', file: 'livre',
    who: 'auteur·e', whos: 'auteur·es', among: 'Entre auteur·es', manuscript: 'manuscrit',
    idle: 'Recherches, plan, relecture… ou joker', breaks: 'travail, congés, santé…', dates: 'Rendez-vous, concours, envoi…', coverEx: 'Roman, récit de vie, année…',
    field: 'Genre littéraire', fieldEx: 'ex. Roman noir, Récit de vie…',
    bye: 'Bonne route, et bon point final.', end: 'le point final',
    dl: 'echeance', reader: 'lecteurs',
  },
  autre: {
    label: 'Autre chose', short: 'projet', Short: 'Projet', room: 'Autres écrits',
    my: 'Mon projet', myl: 'mon projet', your: 'votre projet', a: 'un projet', titleOf: 'Titre du projet', title: 'Titre de votre projet',
    proj: 'Mon projet d\'écriture', day: 'Ma journée de travail', dayLine: 'Une journée de travail',
    noPages: 'Écrire, ce n\'est pas que des pages.', advance: 'Mon projet avance', file: 'projet',
    who: 'auteur·e', whos: 'auteur·es', among: 'Entre celles et ceux qui écrivent', manuscript: 'texte',
    idle: 'Recherches, lectures, relecture… ou joker', breaks: 'travail, congés, santé…', dates: 'Rendez-vous, envoi, lecture…', coverEx: 'Un sous-titre, un lieu, une année…',
    field: 'Type de texte', fieldEx: 'ex. Scénario, Blog, Discours…',
    bye: 'Bonne route, et bon point final.', end: 'le point final',
    dl: 'echeance', reader: 'lecteurs',
  },
};

/**
 * Tous les mots d'un type d'écrit : w.my, w.dl.the, w.reader.sentLabel…
 * Un type inconnu ou vide donne les mots de la thèse.
 */
export function wordsFor(type) {
  const t = workOf(type);
  const w = WORDS[t];
  const dl = DEADLINES[w.dl];
  const reader = READERS[w.reader];
  return {
    ...w, type: t, dl, reader, plan: 'Mon plan', pace: 'Mon rythme', bilan: 'Mon bilan', tell: 'Partager mon avancée', follow: 'Suivre mon document', change: 'Modifier mon plan', more: 'Ajouter un chapitre ou coller un plan', shelf: 'Mes chapitres, rangés comme des livres',
    // Les libellés composés, écrits ici une fois pour toutes (ils servent tels quels dans la page)
    dlN: dl.N,
    sentTo: reader.sentTo,
    sendPages: reader.sendPages,
    report: `Pour ${reader.your}`,
  };
}

/**
 * Les mêmes mots à plusieurs : « Notre mémoire ». Un rapport écrit à plusieurs s'appelle souvent autrement (dossier, exposé, projet) :
 * c'est « notre travail ».
 */
export function teamWords(type) {
  const w = wordsFor(type);
  const n = ['these', 'memoire', 'livre'].includes(w.type) ? w.short : 'travail';
  const ours = t => t.replace(/^m(?:a|on) /, 'notre ').replace(/ m(?:a|on) /, ' notre ').replace('que je vise', 'que nous visons');
  return {
    ...w, team: true, plan: 'Notre plan', pace: 'En moyenne', bilan: 'Notre bilan', tell: 'Partager notre avancée', follow: 'Notre document', change: 'Modifier notre plan', more: 'Ajouter une partie ou coller un plan', shelf: 'Nos parties, rangées comme des livres', my: `Notre ${n}`, myl: `notre ${n}`, your: `votre ${n}`, title: `Titre de votre ${n}`, titleOf: n === 'travail' ? 'Titre du travail' : w.titleOf, advance: `Notre ${n} avance`,
    dl: { ...w.dl, myDate: ours(w.dl.myDate), aimedFor: ours(w.dl.aimedFor) },
  };
}

/* ============================================================
   LES ACTIVITÉS HORS RÉDACTION, par type d'écrit.
   Les genres sont ceux de core.js (ENTRY_KINDS) : ici, lesquels proposer, dans quel ordre, et sous quel nom.
============================================================ */
const KIND_ORDER = {
  these:   ['terrain', 'lecture', 'analyse', 'colloque', 'formation', 'publi', 'cours', 'direction', 'admin'],
  memoire: ['lecture', 'terrain', 'analyse', 'plan', 'relecture', 'examens', 'direction', 'admin'],
  rapport: ['stage', 'lecture', 'analyse', 'plan', 'relecture', 'examens', 'direction', 'admin'],
  livre:   ['recherche', 'lecture', 'plan', 'relecture', 'atelier', 'edition', 'direction', 'admin'],
  autre:   ['recherche', 'lecture', 'plan', 'relecture', 'direction', 'admin'],
};
const KIND_NAMES = {
  memoire: { terrain: 'Terrain, stage' },
  rapport: { lecture: 'Lectures, recherches' },
};

/** Le nom d'une activité pour ce type d'écrit (base : les noms de core.js, passés en argument). */
export function kindLabel(type, k, base) {
  const t = workOf(type);
  if (k === 'direction') return READERS[WORDS[t].reader].meet;
  return (KIND_NAMES[t] && KIND_NAMES[t][k]) || (base && base[k]) || '';
}

/** Les activités proposées dans « Autre travail » : [[genre, nom]], dans l'ordre. */
export function kindChoices(type, base) {
  return KIND_ORDER[workOf(type)].filter(k => base && base[k]).map(k => [k, kindLabel(type, k, base)]);
}

/* Les périodes hors rédaction (PAUSE_KINDS de core.js) : lesquelles proposer. Les congés d'abord : c'est la plus courante, et celle qui est choisie d'avance. */
const PAUSE_ORDER = {
  these:   ['conges', 'terrain', 'colloque', 'formation', 'cours', 'sante', 'autre'],
  memoire: ['conges', 'examens', 'terrain', 'travail', 'sante', 'autre'],
  rapport: ['conges', 'examens', 'terrain', 'travail', 'sante', 'autre'],
  livre:   ['conges', 'travail', 'sante', 'autre'],
  autre:   ['conges', 'travail', 'sante', 'autre'],
};
const PAUSE_NAMES = { memoire: { terrain: 'Stage, terrain' }, rapport: { terrain: 'Stage' } };

export function pauseLabel(type, k, base) {
  const t = workOf(type);
  return (PAUSE_NAMES[t] && PAUSE_NAMES[t][k]) || (base && base[k]) || '';
}
export function pauseChoices(type, base) {
  return PAUSE_ORDER[workOf(type)].filter(k => base && base[k]).map(k => [k, pauseLabel(type, k, base)]);
}

/* ============================================================
   LES MODÈLES DE PLAN, par type d'écrit.
   Les quatre premiers gardent leur place : des boutons et des tests les désignent par leur rang.
============================================================ */
const ch = (title, targetPages) => ({ title, targetPages });

export const PLAN_TEMPLATES = [
  { work: 'these', name: 'Thèse Classique SHS', short: 'Thèse SHS', chapters: [
    ch('Introduction Générale', 15), ch('Revue de la littérature / État de l\'art', 60), ch('Cadre théorique et conceptuel', 50),
    ch('Méthodologie et terrain', 40), ch('Analyse et Résultats', 100), ch('Discussion', 25), ch('Conclusion Générale', 10),
  ] },
  { work: 'these', name: 'Thèse IMRAD', short: 'Thèse IMRAD', chapters: [
    ch('Introduction : Contexte et Objectifs', 15), ch('Matériel et Méthodes', 30), ch('Résultats', 50), ch('Discussion', 45), ch('Conclusion', 10),
  ] },
  { work: 'these', name: 'Thèse par articles', short: 'Thèse par articles', chapters: [
    ch('Introduction Générale de synthèse', 20), ch('Article 1', 20), ch('Article 2', 20), ch('Article 3', 20),
    ch('Discussion Générale', 30), ch('Conclusion Générale', 10),
  ] },
  { work: 'memoire', name: 'Mémoire de Master', short: 'Mémoire de recherche', chapters: [
    ch('Introduction et Problématique', 5), ch('Cadre théorique et Revue de littérature', 25), ch('Démarche méthodologique', 15),
    ch('Présentation et analyse des résultats', 35), ch('Discussion et Limites', 15), ch('Conclusion', 5),
  ] },
  { work: 'rapport', name: 'Rapport de stage', short: 'Rapport de stage', chapters: [
    ch('Introduction', 2), ch('Présentation de la structure d\'accueil', 5), ch('Missions réalisées', 10),
    ch('Analyse et apports du stage', 6), ch('Conclusion et perspectives', 2),
  ] },
  { work: 'memoire', name: 'Mémoire professionnel', short: 'Mémoire professionnel', chapters: [
    ch('Introduction', 4), ch('Contexte et structure d\'accueil', 10), ch('Problématique et cadre d\'analyse', 15),
    ch('Diagnostic et missions', 20), ch('Préconisations', 15), ch('Conclusion', 4),
  ] },
  { work: 'memoire', name: 'Mémoire IMRAD (sciences, santé)', short: 'Mémoire IMRAD', chapters: [
    ch('Introduction', 6), ch('Matériel et méthodes', 10), ch('Résultats', 15), ch('Discussion', 15), ch('Conclusion', 4),
  ] },
  { work: 'rapport', name: 'Rapport d\'alternance', short: 'Rapport d\'alternance', chapters: [
    ch('Introduction', 3), ch('L\'entreprise et son secteur', 8), ch('Mon poste et mes missions', 15),
    ch('Projet principal', 15), ch('Bilan de compétences', 7), ch('Conclusion', 2),
  ] },
  { work: 'rapport', name: 'Dossier en trois parties', short: 'Dossier en trois parties', chapters: [
    ch('Introduction', 2), ch('Première partie', 6), ch('Deuxième partie', 6), ch('Troisième partie', 6), ch('Conclusion', 2),
  ] },
  { work: 'livre', name: 'Roman en trois actes', short: 'Roman en trois actes', chapters: [
    ch('Premier acte : la mise en place', 60), ch('Deuxième acte : les complications', 120), ch('Troisième acte : le dénouement', 60),
  ] },
  { work: 'livre', name: 'Essai', short: 'Essai', chapters: [
    ch('Introduction', 10), ch('Première partie', 45), ch('Deuxième partie', 45), ch('Troisième partie', 45), ch('Conclusion', 10),
  ] },
  { work: 'livre', name: 'Recueil de nouvelles', short: 'Recueil de nouvelles', chapters: [
    ch('Première nouvelle', 20), ch('Deuxième nouvelle', 20), ch('Troisième nouvelle', 20),
    ch('Quatrième nouvelle', 20), ch('Cinquième nouvelle', 20), ch('Sixième nouvelle', 20),
  ] },
  { work: 'autre', name: 'Article scientifique', short: 'Article scientifique', chapters: [
    ch('Introduction', 3), ch('Méthodes', 4), ch('Résultats', 6), ch('Discussion', 5), ch('Conclusion', 1),
  ] },
  { work: 'autre', name: 'Plan en trois parties', short: 'Plan en trois parties', chapters: [
    ch('Introduction', 3), ch('Première partie', 12), ch('Deuxième partie', 12), ch('Troisième partie', 12), ch('Conclusion', 3),
  ] },
];

/* Une longueur se donne en pages, en mots ou en signes (espaces comprises) ; le Journal la tient en pages. Sans document à soi,
   une page de mémoire en Times 12, interligne 1,5 : les 2 700 signes d'un texte collé (docx.js, SIGNS_PER_PAGE), soit 435 mots. */
const PAGE = { pages: 1, mots: 435, signes: 2700 };
export const UNITS = Object.keys(PAGE);
/** Combien de cette unité tient sur une page. words : les mots d'une page du document suivi, quand on les connaît. */
export const perPage = (unit, words = 0) => (words && unit !== 'pages' ? Math.round((words * PAGE[unit]) / PAGE.mots) : PAGE[unit]);
/**
 * Une longueur telle qu'on la tape : « 12 », « 12,5 », « 1 page et demie », « 400 mots », « 2 000 signes ». Rend le nombre lu, l'unité écrite ('' : un
 * nombre seul, donc des pages) et ce que cela fait en pages, au dixième ; null s'il n'y a pas de nombre. words : comme pour perPage.
 */
export function lengthTyped(raw, words = 0) {
  const s = String(raw).toLowerCase().replace(/\s+/g, ' ').trim().replace('1/2', '½');
  const m = /(?:\d{1,3}(?: \d{3})+(?!\d)|\d+)(?:[.,]\d+)?|[.,]\d+/.exec(s);
  const after = m ? s.slice(m.index + m[0].length) : s;
  const unit = m ? { mot: 'mots', sig: 'signes', car: 'signes', p: 'pages' }[(/^ ?(mot|sig|car|p)/.exec(after) || [])[1]] || '' : '';
  const text = unit === 'mots' || unit === 'signes';
  let n = m ? Number((text ? m[0].replace(/[.,](?=\d{3}$)/, '') : m[0]).replace(/ /g, '').replace(',', '.')) : /^une page/.test(s) ? 1 : 0;
  if (/demi|½/.test(after)) n += 0.5;
  if ((!m && !n) || /^[-−–]/.test(s)) return null;
  const pages = Math.round((n / perPage(text ? unit : 'pages', words)) * 10) / 10;
  return { n, unit, pages: text && n ? Math.max(0.1, pages) : pages };
}

/* Combien de pages en tout, quand personne ne l'a dit : la longueur courante du type d'écrit. */
const USUAL_PAGES = { these: 300, memoire: 100, rapport: 30, livre: 240, autre: 40 };
/** Un total plausible : la longueur courante, ou un peu plus que ce qui est déjà écrit si on l'a presque atteinte. */
export function likelyTotal(type, written = 0) {
  const usual = USUAL_PAGES[workOf(type)];
  return usual >= written * 1.1 ? usual : Math.ceil((written * 1.25) / 10) * 10;
}
/** Un chapitre de plus dans un plan encore vide : vingt pages, moins pour un écrit court. */
export const likelyChapter = type => Math.min(20, Math.round(likelyTotal(type) / 5));

/** Les modèles d'un type d'écrit : [{ index, name, short, chapters }], l'index étant le rang dans PLAN_TEMPLATES. */
export function templatesFor(type) {
  const t = workOf(type);
  return PLAN_TEMPLATES.map((tpl, index) => ({ ...tpl, index })).filter(tpl => tpl.work === t);
}
