/* ============================================================
   MÉTHODES D'ÉCRITURE — des techniques éprouvées, rangées par besoin
   On dit ce qui coince, trois méthodes s'affichent. Chacune : trois gestes, un bouton qui la met en route ici,
   ce qu'on en sait vraiment, et de quoi aller plus loin.
   Rien n'est enregistré. Chaque affirmation vient d'une source qui a été lue, et qui est dans les liens de la
   méthode : ne rien ajouter ici sans l'avoir vérifié (voir README, « Les méthodes d'écriture »).
============================================================ */

/** Ce avec quoi on a du mal, et le nom de l'onglet. */
export const NEEDS = [
  ['commencer', 'Commencer'],
  ['tenir', 'Tenir'],
  ['avancer', 'Avancer'],
  ['relire', 'Relire'],
];

/** Ce que vaut une méthode : des études solides, des résultats partagés, une première étude, ou l'expérience de celles et ceux qui écrivent. */
export const PROOF = { solide: 'Bien étudié', partage: 'Résultats partagés', debut: 'Prometteur', usage: 'Conseil d\'expérience' };

/* Les sources, une seule fois : [titre, qui, adresse, { en: en anglais, pdf: nombre de pages }]. */
const SRC = {
  temps: ['Les défis de la gestion du temps', 'Université Laval', 'https://www.ulaval.ca/espace-etudiant/services-et-ressources/lessai-le-memoire-et-la-these-les-defis-de-la-gestion-du-temps'],
  intentions: ['Implementation Intentions', 'Gollwitzer et Sheeran', 'https://cancercontrol.cancer.gov/sites/default/files/2020-06/goal_intent_attain.pdf', { en: true, pdf: true }],
  pomodoro: ['La technique Pomodoro', 'Thèsez-vous, Université Laval', 'https://web.fse.ulaval.ca/fichiers/site_fse2015/documents/Centre_d_appui_a_la_reussite/Technique_Pomodoro_1.pdf', { pdf: true }],
  pauses: ['L\'étude de 2025 sur les pauses', 'Smits, Wenzel et de Bruin', 'https://doi.org/10.3390/bs15070861', { en: true }],
  pauses2: ['Celle de 2026', 'Göksu, Wiradhany et de Bruin', 'https://doi.org/10.3390/bs16071158', { en: true }],
  reprise: ['La synthèse sur les tâches interrompues', 'Ghibellini et Meier, 2025', 'https://doi.org/10.1057/s41599-025-05000-w', { en: true }],
  belleville: ['Assieds-toi et écris ta thèse, les notes de lecture', 'Université de Liège', 'https://www.recherche.uliege.be/upload/docs/application/pdf/2019-01/assieds-toi_et_ecris_ta_these_genevieve_belleville.pdf', { pdf: true }],
  sword: ['Écrire tous les jours : un mantra démonté', 'Helen Sword, 2016', 'https://doi.org/10.1080/1360144X.2016.1210153', { en: true }],
  obstacles: ['Obstacles à la rédaction', 'Université Laval', 'https://www.ulaval.ca/espace-etudiant/services-et-ressources/obstacles-a-la-redaction-aux-cycles-superieurs'],
  progres: ['La synthèse des 138 études', 'Harkin et ses collègues, 2016', 'https://www.apa.org/pubs/journals/releases/bul-bul0000025.pdf', { en: true, pdf: true }],
  retraites: ['Des groupes de rédaction académique', 'Vincent et Lejot, 2025', 'https://journals.openedition.org/ripes/6157'],
  distance: ['Rédiger ensemble à distance', 'UQAM et HEC Montréal, 2024', 'https://frq.gouv.qc.ca/app/uploads/2024/09/resume_elise-labonte-lemoyne.pdf', { pdf: true }],
  demarrage: ['Techniques de démarrage', 'Université York', 'https://spark.library.yorku.ca/wp-content/themes/glendonits-spark-20151125/resources/Techniques%20de%20demarrage_Final_20160913.pdf', { pdf: true }],
  freewriting: ['Freewriting', 'Université de Southampton', 'https://library.soton.ac.uk/freewriting', { en: true }],
  page: ['Surmonter la page blanche', 'Université Laval', 'https://www.ulaval.ca/espace-etudiant/services-et-ressources/la-redaction-aux-cycles-superieurs-surmonter-le-phenomene-de-la-page-blanche'],
  blocages: ['Les blocages et leurs remèdes', 'Université Purdue', 'https://owl.purdue.edu/owl/general_writing/the_writing_process/writers_block/index.html', { en: true }],
  pardon: ['Le résumé de l\'étude', 'British Psychological Society', 'https://www.bps.org.uk/research-digest/cure-procrastination-forgive-yourself', { en: true }],
  envers: ['Le plan à l\'envers, pas à pas', 'Université du Wisconsin', 'https://writing.wisc.edu/handbook/processandstructure/reverseoutlines/', { en: true }],
  ordre: ['Réorganiser un texte', 'Université de Caroline du Nord', 'https://writingcenter.unc.edu/tips-and-tools/reorganizing-drafts/', { en: true }],
};

/**
 * Les méthodes, trois par besoin. steps : trois gestes, dits comme on les ferait ; livre : les mêmes gestes pour un
 * roman, un récit, quand l'exemple ne lui va pas ({ rang: phrase }) ; go : ce que fait le bouton (voir methodAct, app.js)
 * et son nom ; proof et know : ce qu'on en sait, sans l'enjoliver ; more : de quoi aller plus loin, le français d'abord.
 */
export const METHODS = [
  {
    id: 'moment', need: 'commencer', name: 'Décider quand et où', line: 'Le moment est choisi d\'avance, il n\'y a plus qu\'à venir.',
    steps: ['Choisissez un jour, une heure et un lieu.', 'Dites-le en une phrase : « À 9 h, à la bibliothèque, j\'ouvre mon texte. »', 'L\'heure venue, faites-le, même pour dix minutes.'],
    go: ['heure', 'Choisir mon heure'], proof: 'solide',
    know: 'Dans 94 études, sur toutes sortes d\'objectifs, décider d\'avance quand, où et comment agir aide nettement à passer à l\'acte.',
    more: ['temps', 'intentions'],
  },
  {
    id: 'tranches', need: 'commencer', name: 'Vingt-cinq minutes, puis une pause', line: 'La méthode Pomodoro : une seule chose, un chrono, un vrai repos.',
    steps: ['Choisissez une seule chose à écrire.', 'Écrivez 25 minutes, puis soufflez 5 minutes.', 'Après trois ou quatre tours, faites une longue pause.'],
    go: ['min25', 'Lancer 25 minutes'], proof: 'partage',
    know: 'Deux études, avec 94 puis 176 étudiant·es, ne trouvent pas qu\'on travaille mieux ainsi qu\'avec des pauses libres. Gardez-la si elle vous aide à vous y mettre.',
    more: ['pomodoro', 'pauses', 'pauses2'],
  },
  {
    id: 'suite', need: 'commencer', name: 'S\'arrêter quand on sait la suite', line: 'Pour ne pas retrouver une page blanche demain.',
    steps: ['Arrêtez-vous avant d\'être à court d\'idées.', 'Là où vous vous arrêtez, notez ce qui vient après, en quelques mots.', 'Demain, commencez par cette ligne.'],
    go: ['suite', 'Ouvrir mon texte'], proof: 'usage',
    know: 'Une synthèse d\'études va dans ce sens : on a tendance à reprendre une tâche laissée en cours.',
    more: ['belleville', 'reprise'],
  },
  {
    id: 'souvent', need: 'tenir', name: 'Un peu, souvent', line: 'Un petit rendez-vous régulier, sans attendre la journée idéale.',
    steps: ['Fixez un temps que vous tiendrez même un mauvais jour : quinze minutes, par exemple.', 'Comptez les séances tenues, pas les pages.', 'Un jour manqué ? Reprenez au suivant, sans rattraper.'],
    go: ['defi', 'Choisir mon défi'], proof: 'partage',
    know: 'Sur 1 323 universitaires, environ sept sur huit n\'écrivent pas tous les jours, et écrire chaque jour n\'annonce pas la réussite. Cherchez le rythme qui vous va, plutôt qu\'une règle.',
    more: ['belleville', 'sword'],
  },
  {
    id: 'noter', need: 'tenir', name: 'Noter où l\'on en est', line: 'Voir le chemin parcouru, au lieu de ce qui reste.',
    steps: ['Après chaque séance, notez ce que vous avez fait, même peu.', 'Une fois par semaine, regardez le chemin parcouru.', 'Dites-le à quelqu\'un qui vous encourage.'],
    go: ['avancee', 'Voir mon avancée'], proof: 'solide',
    know: 'Dans 138 études, suivre ses progrès aide à atteindre son but, surtout quand on les note et qu\'on les dit à d\'autres.',
    more: ['obstacles', 'progres'],
  },
  {
    id: 'ensemble', need: 'tenir', name: 'Écrire avec d\'autres', line: 'Chacun·e son texte, au même moment.',
    steps: ['Donnez-vous rendez-vous, sur place ou à distance.', 'En une phrase, dites ce que vous allez écrire.', 'Écrivez en silence, faites la pause ensemble, racontez à la fin.'],
    go: ['salon', 'Voir les salons'], proof: 'debut',
    know: 'Après trois jours de retraite d\'écriture, la santé psychologique de doctorant·es a progressé, pas celle du groupe qui attendait son tour, et 94 personnes sur 98 étaient contentes de leur travail. Un salon d\'une heure est plus modeste.',
    more: ['retraites', 'distance'],
  },
  {
    id: 'libre', need: 'avancer', name: 'Dix minutes sans s\'arrêter', line: 'L\'écriture libre : la main avance, la critique attend.',
    steps: ['Partez d\'un début de phrase : « Ce que j\'aimerais vraiment que l\'on comprenne, c\'est… »', 'Écrivez dix minutes sans vous arrêter, sans relire ni corriger.', 'Relisez, gardez deux ou trois bonnes idées, laissez le reste.'],
    livre: { 0: 'Partez d\'un début de phrase : « Ce que je veux vraiment raconter, c\'est… »' },
    go: ['min10', 'Lancer dix minutes'], proof: 'usage',
    know: 'Un exercice enseigné dans plusieurs universités, qui ne citent pas d\'étude.',
    more: ['demarrage', 'freewriting'],
  },
  {
    id: 'milieu', need: 'avancer', name: 'Commencer par le milieu', line: 'Rien n\'oblige à écrire dans l\'ordre.',
    steps: ['Choisissez la partie que vous connaissez le mieux.', 'Coupez-la en petits morceaux, un par séance.', 'Gardez l\'introduction pour la fin.'],
    livre: { 0: 'Choisissez la scène que vous avez le plus envie d\'écrire.', 1: 'Notez en une ligne ce qui manque avant et après.', 2: 'Revenez au tout début quand le reste existe.' },
    go: ['partie', 'Choisir une partie'], proof: 'usage',
    know: 'Donné par plusieurs universités, qui ne citent pas d\'étude.',
    more: ['page', 'blocages'],
  },
  {
    id: 'pardon', need: 'avancer', name: 'Se pardonner, et reprendre', line: 'Après plusieurs jours sans écrire, repartir sans se juger.',
    steps: ['Dites-vous que c\'est arrivé, et que cela arrive à tout le monde.', 'Baissez la barre : dix minutes, une phrase, un titre.', 'Arrêtez-vous là si vous voulez : vous avez repris.'],
    go: ['min10', 'Reprendre dix minutes'], proof: 'debut',
    know: 'Une seule étude, avec plus de cent étudiant·es : parmi les personnes qui avaient beaucoup repoussé, celles qui se l\'étaient pardonné l\'ont moins fait avant l\'examen suivant.',
    more: ['pardon'],
  },
  {
    id: 'envers', need: 'relire', name: 'Le plan à l\'envers', line: 'Une ligne par paragraphe, et la structure apparaît.',
    steps: ['Résumez chaque paragraphe en une ligne, à part.', 'Lisez seulement ces lignes, dans l\'ordre.', 'Déplacez, regroupez ou coupez ce qui casse le fil.'],
    livre: { 0: 'Résumez chaque scène en une ligne, à part.' },
    go: ['texte', 'Ouvrir mon texte'], proof: 'usage',
    know: 'Enseigné par des centres d\'écriture universitaires, qui ne citent pas d\'étude.',
    more: ['envers', 'ordre'],
  },
  {
    id: 'passages', need: 'relire', name: 'Trois passages, pas un seul', line: 'Inutile de corriger une phrase que l\'on va couper.',
    steps: ['Laissez reposer le texte quelques jours.', 'Relisez d\'abord les idées et leur ordre, puis les phrases.', 'Gardez l\'orthographe et la mise en page pour la fin.'],
    livre: { 1: 'Relisez d\'abord l\'histoire et son rythme, puis les phrases.' },
    go: ['texte', 'Ouvrir mon texte'], proof: 'usage',
    know: 'C\'est l\'ordre que propose la professeure Geneviève Belleville dans « Assieds-toi et écris ta thèse ».',
    more: ['belleville'],
  },
  {
    id: 'raconter', need: 'relire', name: 'Le raconter à quelqu\'un', line: 'Là où vous hésitez, le texte est à reprendre.',
    steps: ['Trouvez quelqu\'un qui n\'a pas lu votre texte.', 'Racontez-le de mémoire, sans le lire.', 'Notez ses questions, et les moments où vous cherchez vos mots.'],
    go: ['raconter', 'Le raconter à la promo'], proof: 'usage',
    know: 'Donné par un centre d\'écriture universitaire, et dans le livre de la professeure Geneviève Belleville.',
    more: ['belleville', 'ordre'],
  },
];

/** Les trois gestes d'une méthode, avec les mots qui vont à cet écrit. */
export function stepsFor(m, work = '') {
  const own = work === 'livre' && m.livre ? m.livre : {};
  return m.steps.map((s, i) => own[i] || s);
}

/** Les liens d'une méthode : { title, by, url, note } ; note : « en anglais, PDF ». */
export function linksOf(m) {
  return m.more.map(k => {
    const [title, by, url, { en = false, pdf = false } = {}] = SRC[k];
    return { title, by, url, note: [en ? 'en anglais' : '', pdf ? 'PDF' : ''].filter(Boolean).join(', ') };
  });
}

/**
 * Par quoi commencer quand on ouvre la fenêtre sans rien demander : reprendre après une absence, se lancer quand rien
 * n'est écrit, relire quand presque tout l'est, tenir entre les deux. written, target : pages ; idle : jours sans écrire.
 */
export function needFor({ written = 0, target = 0, idle = 0 }) {
  if (written < 1) return 'commencer';
  if (target > 0 && written / target >= 0.9) return 'relire';
  return idle >= 4 ? 'avancer' : 'tenir';
}

/**
 * ctx, donné par app.js :
 *   work()       le type d'écrit ; where() : de quoi choisir le premier onglet, { written, target, idle }
 *   act(name)    ce que fait un bouton : { go, label } (label : un autre nom que celui de la méthode), ou null s'il ne peut rien ici
 *   ui           esc, typo, icon, openModal, closeModal
 */
export function createMethods(ctx) {
  const { esc, typo, icon, openModal, closeModal } = ctx.ui;
  const box = document.getElementById('methodsModal');
  const tabs = document.getElementById('mtNeeds');
  const list = document.getElementById('mtList');
  let need = '';

  function row(m, open) {
    const a = ctx.act(m.go[0]);
    const links = linksOf(m).map(l => `<li><a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(typo(l.title))}</a> <span>${esc([l.by, l.note].filter(Boolean).join(', '))}</span></li>`).join('');
    return `<details class="help-q mt" name="mt" data-m="${m.id}"${open ? ' open' : ''}>
      <summary><span class="mt-t">${esc(typo(m.name))}<small>${esc(typo(m.line))}</small></span>${icon('chevron-down')}</summary>
      <ol class="mt-steps">${stepsFor(m, ctx.work()).map(s => `<li>${esc(typo(s))}</li>`).join('')}</ol>
      ${a ? `<p class="help-go"><button type="button" class="btn btn-primary btn-sm" data-mt="go" data-v="${m.id}">${esc(typo(a.label || m.go[1]))}</button></p>` : ''}
      <p class="mt-know"><b>${PROOF[m.proof]}.</b> ${esc(typo(m.know))}</p>
      <div class="mt-more"><b>Pour aller plus loin</b><ul>${links}</ul></div>
    </details>`;
  }

  function render(open = '') {
    tabs.innerHTML = NEEDS.map(([id, name]) => `<button type="button" class="seg-btn${id === need ? ' active' : ''}" data-mt="need" data-v="${id}" aria-pressed="${id === need}">${name}</button>`).join('');
    list.innerHTML = METHODS.filter(m => m.need === need).map(m => row(m, m.id === open)).join('');
  }

  box.addEventListener('click', e => {
    const b = e.target.closest('[data-mt]');
    if (!b) return;
    if (b.dataset.mt === 'need') {
      need = b.dataset.v;
      render();
      tabs.querySelector('.active').focus({ preventScroll: true });
      return;
    }
    const a = ctx.act(METHODS.find(m => m.id === b.dataset.v).go[0]);
    closeModal('methodsModal');
    if (a) a.go();
  });

  return {
    /** Ouvre la fenêtre : sur un besoin, une méthode déjà dépliée, ou là où l'on en est de son texte. */
    open(which = '', id = '') {
      need = which || needFor(ctx.where());
      render(id);
      openModal('methodsModal');
      box.querySelector('.modal').scrollTop = 0;
    },
  };
}
