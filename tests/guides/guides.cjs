// Pages guides du site (référencement) : /memoire/, /these/, /rapport-de-stage/, /retroplanning/, la page 404 et le plan du site.
// Des pages fixes, lisibles sans JavaScript, qui répondent aux recherches des étudiant·es et mènent à l'application.
// Le texte des pages est ici ; leur style dans /guides.css. Après une modification :
//
//   node tests/guides/guides.cjs        → memoire/index.html, these/index.html, rapport-de-stage/index.html,
//                                          retroplanning/index.html, 404.html, sitemap.xml
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..', '..');
const SITE = 'https://lejournaldebord.org';
const UPDATED = '2026-12-01';   // date de dernière mise à jour des pages (plan du site)

/* ---------- Typographie ---------- */
// Espace insécable avant : ; ? ! » et après «, à la française ; nb : '&nbsp;' en HTML, '\u00A0' dans les données structurées
const fr = (s, nb = '&nbsp;') => s.replace(/ ([:;?!»])/g, `${nb}$1`).replace(/« /g, `«${nb}`);
const text = s => fr(s, '\u00A0').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, '\u00A0').replace(/\s+/g, ' ').trim();
const esc = s => s.replace(/&(?!nbsp;)/g, '&amp;').replace(/"/g, '&quot;');

/* ---------- Les guides ---------- */
const GUIDES = {
  memoire: { path: '/memoire/', name: 'Rédiger son mémoire', blurb: 'Planning, plan et suivi des pages pour un mémoire de licence, de master ou d\'école.' },
  these: { path: '/these/', name: 'Rédiger sa thèse', blurb: 'Rétroplanning, rythme et suivi du manuscrit jusqu\'au dépôt.' },
  rapport: { path: '/rapport-de-stage/', name: 'Rapport de stage', blurb: 'Un plan qui tient la route, et un rapport rendu à l\'heure.' },
  retroplanning: { path: '/retroplanning/', name: 'Calculateur de rétroplanning', blurb: 'Combien de pages par jour pour finir à temps : le calcul en dix secondes.' },
};
const related = self => `<div class="g-related">${Object.entries(GUIDES).filter(([k]) => k !== self)
  .map(([, g]) => `<a href="${g.path}"><b>${fr(g.name)}</b><span>${fr(g.blurb)}</span></a>`).join('')}</div>`;

/** L'étagère en petit : un livre par partie, surligné à hauteur de ce qui est écrit (décoratif). */
const shelf = (pct, written, total, books) => `<div class="g-demo" aria-hidden="true">
      <div class="g-demo-top"><span class="g-pct">${pct}&nbsp;%</span><span class="g-meta"><b>${written}</b> pages rédigées sur ${total}<br><span class="g-chip">dans les temps</span></span></div>
      <div class="g-books">${books.map(([t, h, p]) => `<span style="--h:${h}px;--p:${p}"><i></i><em>${t}</em></span>`).join('')}</div>
      <div class="g-board"></div>
    </div>`;

const steps = list => `<ol class="g-steps">${list.map(s => `<li>${fr(s)}</li>`).join('')}</ol>`;

/* ---------- Le gabarit ---------- */
function page(o) {
  const url = SITE + o.path;
  const ld = {
    '@context': 'https://schema.org',
    '@graph': [
      { '@type': 'WebPage', '@id': url, url, name: text(o.title), description: text(o.description), inLanguage: 'fr',
        isPartOf: { '@id': SITE + '/#site' }, dateModified: UPDATED },
      { '@type': 'BreadcrumbList', itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Le Journal de Bord', item: SITE + '/' },
        { '@type': 'ListItem', position: 2, name: text(o.crumb), item: url },
      ] },
      ...(o.faq ? [{ '@type': 'FAQPage', mainEntity: o.faq.map(([q, a]) => ({ '@type': 'Question', name: text(q), acceptedAnswer: { '@type': 'Answer', text: text(a) } })) }] : []),
    ],
  };
  const cta = o.cta ? `<div class="g-cta-row"><a class="g-btn" href="${o.ctaHref}">${fr(o.cta)}</a><span class="g-note">${fr('Gratuit, sans publicité. Votre document est lu sur votre appareil.')}</span></div>` : '';
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${fr(o.title)}</title>
  <meta name="description" content="${esc(fr(o.description))}">
  <link rel="canonical" href="${url}">
  <meta name="robots" content="index, follow, max-image-preview:large">
  <meta property="og:type" content="article">
  <meta property="og:site_name" content="Le Journal de Bord">
  <meta property="og:locale" content="fr_FR">
  <meta property="og:url" content="${url}">
  <meta property="og:title" content="${esc(fr(o.title))}">
  <meta property="og:description" content="${esc(fr(o.description))}">
  <meta property="og:image" content="${SITE}/image-partage.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="theme-color" content="#F5EFE3">
  <link rel="icon" type="image/png" href="/icon-192.png">
  <link rel="apple-touch-icon" href="/icon-192.png">
  <link rel="preload" href="/fonts/fraunces-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/fonts/dm-sans-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/guides.css">
  <script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body>
<header class="g-top">
  <a class="g-brand" href="/"><img src="/icon-192.png" alt="" width="36" height="36">Le Journal de Bord</a>
  <a class="g-btn small" href="${o.ctaHref || '/'}">Ouvrir le Journal</a>
</header>
<main>
  <nav class="g-crumbs" aria-label="Fil d'Ariane"><a href="/">Le Journal de Bord</a> <span aria-hidden="true">›</span> ${fr(o.crumb)}</nav>
  <section class="g-hero">
    <p class="g-kicker">${fr(o.kicker)}</p>
    <h1>${fr(o.h1)}</h1>
    <p class="g-lead">${fr(o.lead)}</p>
    ${cta}
    ${o.demo || ''}
  </section>
${o.body}
${o.faq ? `  <section class="g-faq">
    <h2>Questions fréquentes</h2>
    ${o.faq.map(([q, a]) => `<details><summary>${fr(q)}</summary><p>${fr(a)}</p></details>`).join('\n    ')}
  </section>` : ''}
  <section>
    <h2>Les autres guides</h2>
    ${related(o.key)}
  </section>
${o.final ? `  <section class="g-final">
    <h2>${fr(o.final[0])}</h2>
    <p>${fr(o.final[1])}</p>
    <a class="g-btn" href="${o.ctaHref}">${fr(o.cta)}</a>
  </section>` : ''}
</main>
<footer>
  <p><a href="/">Le Journal de Bord</a> · gratuit, sans publicité, vos données restent privées</p>
  <p>Guides&nbsp;: <a href="/memoire/">mémoire</a> · <a href="/these/">thèse</a> · <a href="/rapport-de-stage/">rapport de stage</a> · <a href="/retroplanning/">rétroplanning</a></p>
</footer>
${o.script || ''}</body>
</html>
`;
}

const FREE = ['Le Journal de Bord est-il vraiment gratuit ?', 'Oui : pas d\'abonnement, pas de publicité, pas de revente de données. Il suffit d\'un compte, avec une adresse email ou Google.'];
const PRIVATE = ['Mon texte est-il envoyé quelque part ?', 'Non. Le fichier est lu dans votre navigateur. Seuls les titres de vos parties et vos nombres de pages sont enregistrés dans votre compte.'];
const PHONE = ['Ça marche sur téléphone ?', 'Oui, sur téléphone, tablette et ordinateur, sans rien installer. Vous pouvez aussi l\'ajouter à votre écran d\'accueil, comme une application.'];

/* ---------- Mémoire ---------- */
const memoire = page({
  key: 'memoire', path: GUIDES.memoire.path, crumb: 'Rédiger son mémoire',
  title: 'Rédiger son mémoire : planning, suivi des pages et date de rendu',
  description: 'Mémoire de licence, de master ou d\'école : fixez votre date de rendu, suivez vos pages et sachez chaque semaine si vous êtes dans les temps. Gratuit, sans publicité.',
  kicker: 'Mémoire de licence, de master ou d\'école',
  h1: 'Rédiger son mémoire sans perdre le <span class="hl">fil</span>',
  lead: 'Un mémoire, ce sont quelques dizaines de pages à écrire en plus des cours, du stage ou du travail. Le plus dur n\'est pas d\'écrire une page : c\'est de savoir, chaque semaine, si l\'on est dans les temps. Le Journal de Bord vous le dit.',
  cta: 'Suivre mon mémoire gratuitement', ctaHref: '/?type=memoire',
  demo: shelf(58, 29, 50, [['Introduction', 92, 100], ['Revue de littérature', 140, 90], ['Méthodologie', 116, 72], ['Résultats', 150, 34], ['Discussion', 108, 8], ['Conclusion', 88, 0]]),
  body: `  <section>
    <h2>Avant d'écrire : trois choses à fixer</h2>
    <h3>${fr('1. La date de rendu, et une marge pour relire')}</h3>
    <p>${fr('Notez la date officielle, puis retirez une à deux semaines : la relecture, la mise en page, l\'impression ou le dépôt en ligne prennent toujours plus de temps que prévu. Votre vraie échéance, c\'est la fin de l\'écriture.')}</p>
    <h3>2. Le nombre de pages attendu</h3>
    <p>${fr('Il varie beaucoup d\'une formation à l\'autre : vérifiez les consignes de votre établissement, ou demandez à votre directeur ou directrice de mémoire. Ce nombre devient votre objectif total.')}</p>
    <h3>3. Un plan, même provisoire</h3>
    <p>${fr('Introduction, revue de littérature, méthodologie, résultats, discussion, conclusion : c\'est le plan classique d\'un mémoire de recherche. Un mémoire professionnel ou un mémoire d\'école suit souvent sa propre trame : partez des consignes, vous ajusterez en route.')}</p>
  </section>
  <section>
    <h2>Écrire un peu, mais souvent</h2>
    <p>${fr('Un mémoire s\'écrit rarement en un week-end héroïque. Ce qui marche, c\'est un rythme régulier : quelques séances par semaine, à heures fixes, avec un objectif de pages par séance. Divisez les pages qui restent par les jours d\'écriture qui restent : vous obtenez votre rythme à tenir. Notre <a href="/retroplanning/">calculateur de rétroplanning</a> le fait en dix secondes.')}</p>
    <ul>
      <li>${fr('Commencez par la partie la plus facile (souvent la méthodologie ou la présentation du terrain), pas forcément par l\'introduction.')}</li>
      <li>${fr('Gardez l\'introduction et la conclusion pour la fin : elles se réécrivent de toute façon quand le reste est là.')}</li>
      <li>${fr('Notez chaque page écrite : voir l\'avancement monter est le meilleur remède au découragement.')}</li>
    </ul>
  </section>
  <section class="g-card">
    <h2>Ce que fait le Journal de Bord pour votre mémoire</h2>
    ${steps([
      'Déposez votre document (Word, LibreOffice, PDF, LaTeX) ou liez votre Google Doc : le Journal retrouve vos parties et compte vos pages, avec la pagination de votre traitement de texte.',
      'Indiquez votre date de rendu : il calcule combien de pages écrire par jour d\'écriture, et ajuste ce rythme quand vous prenez de l\'avance ou du retard.',
      'Une page écrite, un geste : le bouton « +1 page », ou une synchro de votre document. La date de fin estimée avance sous vos yeux.',
      'Vos séances d\'écriture dans Google Agenda ou dans votre agenda habituel, et un bilan d\'une page à montrer à votre directeur ou directrice.',
    ])}
  </section>`,
  faq: [
    FREE,
    ['Mon mémoire est dans Google Docs, ça marche ?', 'Oui. Partagez le document en lecture avec « Tous les utilisateurs disposant du lien », puis collez ce lien dans le Journal : il relit votre mémoire tout seul à chaque synchro, avec le nombre exact de pages.'],
    PRIVATE,
    ['Et si je n\'ai pas encore de plan ?', 'Partez du modèle « Mémoire de Master », ou tapez vos parties une par ligne. Vous pourrez tout changer ensuite, et le Journal répartit l\'objectif de pages entre les parties.'],
    PHONE,
  ],
  final: ['Votre mémoire mérite mieux qu\'un fichier « version finale 3 ».', 'Un plan, des pages qui se comptent toutes seules, et une date de fin qui se rapproche à chaque séance.'],
});

/* ---------- Thèse ---------- */
const these = page({
  key: 'these', path: GUIDES.these.path, crumb: 'Rédiger sa thèse',
  title: 'Rédiger sa thèse : rétroplanning, rythme et suivi du manuscrit',
  description: 'Doctorant·es : le Journal de Bord compte les pages de votre manuscrit, calcule à quel rythme vous finirez et vous dit si vous tiendrez le dépôt. Gratuit, sans publicité.',
  kicker: 'Doctorat',
  h1: 'Rédiger sa thèse, une page <span class="hl">après l\'autre</span>',
  lead: 'Des centaines de pages, écrites sur des mois, en même temps que tout le reste. Le Journal de Bord compte les pages de votre manuscrit, calcule la date de votre dernière page à votre rythme réel, et vous dit si vous tiendrez le dépôt.',
  cta: 'Suivre ma thèse gratuitement', ctaHref: '/?type=these',
  demo: shelf(62, 186, 300, [['Introduction', 96, 100], ['État de l\'art', 140, 88], ['Méthodologie', 120, 70], ['Résultats', 150, 46], ['Discussion', 124, 18], ['Conclusion', 92, 0]]),
  body: `  <section>
    <h2>Le rétroplanning d'une thèse</h2>
    <p>${fr('Partez de la soutenance visée et remontez le temps. Le manuscrit doit être déposé nettement avant, pour laisser aux rapporteurs le temps de le lire : vérifiez le calendrier de votre école doctorale. Retirez encore les relectures de votre direction et la mise en forme. Ce qui reste, c\'est votre temps d\'écriture.')}</p>
    <p>${fr('Divisez les pages qui restent par les semaines d\'écriture : c\'est votre rythme à tenir. Le <a href="/retroplanning/">calculateur de rétroplanning</a> le fait pour vous, et le Journal le recalcule chaque jour d\'après votre vitesse réelle.')}</p>
  </section>
  <section>
    <h2>Tenir sur la durée</h2>
    <ul>
      <li>${fr('Un rythme régulier vaut mieux que des sprints : quelques pages par semaine, toutes les semaines.')}</li>
      <li>${fr('Déclarez vos périodes sans rédaction (terrain, colloque, congés) : le rythme à tenir se recalcule sur les autres jours, sans culpabilité.')}</li>
      <li>${fr('Faites relire au fil de l\'eau : notez quand un chapitre part chez votre direction, et relancez poliment quand il y reste trop longtemps.')}</li>
      <li>${fr('Gardez de quoi sourire : la thèse est un marathon, pas un concours de souffrance.')}</li>
    </ul>
  </section>
  <section class="g-card">
    <h2>Ce que fait le Journal de Bord pour votre thèse</h2>
    ${steps([
      'Déposez votre manuscrit (Word, LibreOffice, PDF, LaTeX ou projet Overleaf en .zip) ou liez votre Google Doc : chapitres retrouvés, pages comptées avec la vraie pagination.',
      'La date de votre dernière page, calculée à votre rythme réel, et le verdict : dans les temps, ou en retard, et de combien.',
      'Votre vélocité en pages par semaine, sa tendance, votre record, et ce que rapporte une page écrite aujourd\'hui.',
      'Un bilan d\'une page pour le comité de suivi individuel (CSI) ou votre direction, et vos séances d\'écriture dans votre agenda.',
    ])}
    <p>${fr('Et pour tenir : la note de bas de page du jour et le bingo du doctorant, une nouvelle grille chaque lundi, la même pour tout le monde.')}</p>
  </section>`,
  faq: [
    ['Combien de pages par jour pour finir sa thèse ?', 'Tout dépend des pages qui restent et du temps disponible : divisez les unes par l\'autre, en comptant seulement vos jours d\'écriture. Le Journal fait ce calcul chaque jour, et le corrige quand votre rythme change.'],
    ['Ma thèse est en LaTeX sur Overleaf, ça marche ?', 'Oui. Déposez le PDF compilé pour un nombre de pages exact, ou le projet en .zip pour suivre vos chapitres : le Journal lit \\chapter, \\section, \\input et \\include.'],
    ['Le Journal remplace-t-il mon traitement de texte ou Zotero ?', 'Non. Il ne modifie jamais votre document : il le lit pour compter vos pages, et vous aide à tenir le rythme.'],
    PRIVATE,
    FREE,
  ],
  final: ['Une thèse s\'écrit page par page. Autant les compter.', 'Votre avancement, votre rythme et votre date de fin, sur un seul bureau. Avec ce qu\'il faut d\'humour pour tenir jusqu\'à la soutenance.'],
});

/* ---------- Rapport de stage ---------- */
const rapport = page({
  key: 'rapport', path: GUIDES.rapport.path, crumb: 'Rapport de stage',
  title: 'Rapport de stage : plan, planning de rédaction et suivi des pages',
  description: 'BTS, BUT, licence, master ou école : un plan de rapport de stage qui tient la route, un planning de rédaction et des pages comptées toutes seules. Gratuit, sans publicité.',
  kicker: 'Bac pro, BTS, BUT, licence, master, école',
  h1: 'Rapport de stage : le rédiger sans tout faire <span class="hl">la dernière semaine</span>',
  lead: 'Le stage se termine, le rapport commence. Ou l\'inverse. Le Journal de Bord vous aide à planifier votre rapport dès le début du stage, à suivre vos pages, et à le rendre à l\'heure.',
  cta: 'Suivre mon rapport gratuitement', ctaHref: '/?type=rapport',
  demo: shelf(48, 12, 25, [['Introduction', 84, 100], ['La structure d\'accueil', 118, 90], ['Missions réalisées', 150, 40], ['Analyse', 128, 10], ['Conclusion', 84, 0]]),
  body: `  <section>
    <h2>Un plan de rapport de stage qui tient la route</h2>
    <p>${fr('La plupart des rapports suivent une trame proche de celle-ci. Les consignes de votre formation passent avant tout le reste : vérifiez-les d\'abord.')}</p>
    <ol>
      <li>${fr('<b>Introduction</b> : le contexte, l\'objectif du stage, l\'annonce du plan.')}</li>
      <li>${fr('<b>La structure d\'accueil</b> : son activité, son organisation, le service où vous étiez.')}</li>
      <li>${fr('<b>Les missions réalisées</b> : ce que vous avez fait, avec quels outils, pour quels résultats.')}</li>
      <li>${fr('<b>L\'analyse</b> : les difficultés, les solutions trouvées, les compétences acquises, votre regard critique.')}</li>
      <li>${fr('<b>La conclusion</b> : le bilan du stage, et la suite de votre parcours.')}</li>
    </ol>
    <p>${fr('Ajoutez les remerciements, le sommaire, la bibliographie et les annexes selon les consignes. Ce plan existe tout prêt dans le Journal : c\'est le modèle « Rapport de stage ».')}</p>
  </section>
  <section>
    <h2>Écrire pendant le stage, pas après</h2>
    <ul>
      <li>${fr('Prenez des notes chaque semaine : vos missions, des chiffres, des anecdotes. Elles deviendront vos meilleures pages.')}</li>
      <li>${fr('Rédigez la présentation de la structure d\'accueil dès les premières semaines : c\'est la partie la plus simple à écrire tôt.')}</li>
      <li>${fr('Visez la fin de l\'écriture une à deux semaines avant le rendu, pour relire et faire relire.')}</li>
    </ul>
  </section>
  <section class="g-card">
    <h2>Ce que fait le Journal de Bord pour votre rapport</h2>
    ${steps([
      'Choisissez le modèle « Rapport de stage » ou déposez votre document : les parties et les pages se remplissent toutes seules.',
      'Indiquez la date de rendu : le Journal calcule combien de pages écrire par jour d\'écriture.',
      'Notez vos pages d\'un geste, et regardez la date de fin estimée se rapprocher.',
      'Planifiez vos séances d\'écriture dans votre agenda, avec un rappel.',
    ])}
  </section>`,
  faq: [
    ['Combien de pages pour un rapport de stage ?', 'Cela dépend de votre formation et de la durée du stage : les consignes de votre établissement font foi. Indiquez ce nombre comme objectif total dans le Journal, il le répartit entre les parties.'],
    ['Je suis au lycée ou en BTS, ça marche aussi ?', 'Oui. Le Journal convient à tout document long à rendre à une date précise, du lycée aux études supérieures.'],
    ['Faut-il installer quelque chose ?', 'Non, tout se passe dans le navigateur, sur téléphone comme sur ordinateur.'],
    FREE,
  ],
  final: ['Le stage, c\'est fait. Le rapport, c\'est maintenant.', 'Un plan prêt à remplir, vos pages comptées toutes seules, et une date de fin qui se rapproche.'],
});

/* ---------- Rétroplanning (calculateur) ---------- */
const calcScript = `<script>
// Le calculateur : tout se passe dans le navigateur, rien n'est envoyé ni enregistré
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var DAY = 864e5;
  var fmt = function (v) { return v.toLocaleString('fr-FR', { maximumFractionDigits: 1 }); };
  var longDate = function (d) { return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); };
  var key = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var pages = function (v) { return fmt(v) + (v < 2 ? '\\u00A0page' : '\\u00A0pages'); };
  // Un exemple pour commencer : 60 pages, 12 écrites, rendu dans neuf semaines
  var today = new Date(); today.setHours(0, 0, 0, 0);
  if (!$('due').value) $('due').value = key(new Date(today.getTime() + 63 * DAY));
  function compute() {
    var total = Math.max(0, Number($('total').value) || 0);
    var done = Math.max(0, Number($('done').value) || 0);
    var margin = Math.max(0, Math.round(Number($('margin').value) || 0));
    var days = Array.prototype.slice.call(document.querySelectorAll('input[name="jour"]:checked')).map(function (c) { return Number(c.value); });
    var out = $('result');
    if (!total || !$('due').value) { out.innerHTML = '<p>Indiquez au moins votre objectif de pages et votre date de rendu.</p>'; return; }
    var rest = Math.max(0, total - done);
    if (!rest) { out.innerHTML = '<span class="big">Tout est écrit.</span><p class="quip">Il ne reste qu\\u2019à relire. Et à respirer.</p>'; return; }
    var end = new Date($('due').value + 'T00:00:00'); end = new Date(end.getTime() - margin * DAY);
    var n = 0;
    for (var d = new Date(today); d <= end; d = new Date(d.getTime() + DAY)) if (days.indexOf(d.getDay()) >= 0) n++;
    if (!days.length) { out.innerHTML = '<p>Cochez au moins un jour d\\u2019écriture.</p>'; return; }
    if (!n) { out.innerHTML = '<span class="big">Plus de jour d\\u2019écriture avant la fin visée.</span><p class="quip">Réduisez la marge, ajoutez des jours, ou parlez-en à votre direction. Une date, ça se négocie.</p>'; return; }
    var perDay = rest / n, perWeek = perDay * days.length;
    var quip = perDay <= 0.5 ? 'Confortable\\u00A0: une page tous les deux jours laisse le temps de réfléchir (et de relire).'
      : perDay <= 1.5 ? 'Tenable\\u00A0: une bonne séance par jour d\\u2019écriture suffit.'
      : perDay <= 3 ? 'Soutenu\\u00A0: protégez vos séances d\\u2019écriture comme des rendez-vous.'
      : 'Sportif. Rien d\\u2019impossible, mais c\\u2019est aujourd\\u2019hui qu\\u2019on commence.';
    out.innerHTML = '<span class="big">' + pages(perDay) + ' par jour d\\u2019écriture</span>'
      + '<p>Soit ' + pages(perWeek) + ' par semaine. Il reste ' + pages(rest) + ' à écrire en ' + n + ' jour' + (n > 1 ? 's' : '') + ' d\\u2019écriture, jusqu\\u2019au ' + longDate(end) + (margin ? ' (votre rendu moins ' + margin + ' jour' + (margin > 1 ? 's' : '') + ' de marge)' : '') + '.</p>'
      + '<p class="quip">' + quip + '</p>';
  }
  document.getElementById('calc').addEventListener('input', compute);
  document.getElementById('calc').addEventListener('change', compute);
  compute();
})();
</script>
`;
const dayBoxes = [[1, 'L', 'lundi'], [2, 'M', 'mardi'], [3, 'M', 'mercredi'], [4, 'J', 'jeudi'], [5, 'V', 'vendredi'], [6, 'S', 'samedi'], [0, 'D', 'dimanche']]
  .map(([v, l, n]) => `<label><input type="checkbox" name="jour" value="${v}"${v >= 1 && v <= 5 ? ' checked' : ''} aria-label="${n}"><span>${l}</span></label>`).join('');
const retro = page({
  key: 'retroplanning', path: GUIDES.retroplanning.path, crumb: 'Calculateur de rétroplanning',
  title: 'Rétroplanning : combien de pages par jour pour finir à temps ?',
  description: 'Calculateur gratuit : indiquez vos pages restantes, votre date de rendu et vos jours d\'écriture, et voyez combien de pages écrire par jour pour votre mémoire, thèse ou rapport.',
  kicker: 'Calculateur gratuit',
  h1: 'Combien de pages par jour pour <span class="hl">finir à temps</span> ?',
  lead: 'Indiquez ce qu\'il vous reste à écrire et votre date de rendu. Le calcul tient compte de vos jours d\'écriture et d\'une marge pour relire. Mémoire, thèse, rapport de stage ou dossier : ça marche pour tout.',
  ctaHref: '/',
  body: `  <section class="g-card">
    <h2>Votre rétroplanning</h2>
    <form id="calc" class="g-calc" onsubmit="return false">
      <label>Objectif total (pages)<input type="number" id="total" min="1" inputmode="numeric" value="60"></label>
      <label>Pages déjà écrites<input type="number" id="done" min="0" inputmode="numeric" value="12"></label>
      <label>Date de rendu<input type="date" id="due"></label>
      <label>Marge pour relire (jours)<input type="number" id="margin" min="0" inputmode="numeric" value="14"></label>
      <fieldset>
        <legend>Mes jours d'écriture</legend>
        <div class="g-days">${dayBoxes}</div>
      </fieldset>
    </form>
    <div class="g-result" id="result" aria-live="polite"><noscript><p>${fr('Le calculateur a besoin de JavaScript. Le calcul à la main : pages restantes ÷ jours d\'écriture restants.')}</p></noscript></div>
    <p class="g-note" style="margin-top:14px">${fr('Rien n\'est envoyé ni enregistré : le calcul se fait dans votre navigateur.')}</p>
  </section>
  <section>
    <h2>Comment le calcul est fait</h2>
    <p>${fr('La fin de l\'écriture, c\'est votre date de rendu moins la marge. Entre aujourd\'hui et cette date, on compte vos jours d\'écriture, et seulement eux. Le rythme à tenir, ce sont les pages restantes divisées par ces jours.')}</p>
    <p>${fr('Le <a href="/">Journal de Bord</a> fait ce calcul pour vous chaque jour, et va plus loin : il estime la date de votre dernière page d\'après votre vitesse réelle, et vous dit combien de jours vous gagnez en écrivant une page de plus.')}</p>
  </section>
  <section>
    <h2>Bien choisir sa marge</h2>
    <p>${fr('La relecture, la mise en page, la bibliographie, l\'impression ou le dépôt en ligne : tout ce qui vient après la dernière page prend du temps. Comptez une à deux semaines pour un mémoire ou un rapport, davantage pour une thèse, surtout si votre direction doit relire le tout.')}</p>
  </section>`,
  faq: [
    ['Faut-il compter les week-ends ?', 'Seulement si vous écrivez vraiment le week-end. Mieux vaut un rythme un peu plus élevé en semaine qu\'un planning qui compte sur des dimanches imaginaires.'],
    ['Et si je prends du retard ?', 'Refaites le calcul : le rythme à tenir augmente un peu. Dans le Journal de Bord, il se recalcule tout seul, chaque jour.'],
    ['Mes données sont-elles enregistrées ?', 'Non. Ce calculateur fonctionne dans votre navigateur et n\'envoie rien.'],
  ],
  final: ['Le calcul, c\'est fait. Reste à tenir le rythme.', 'Le Journal de Bord compte vos pages dans votre document et recalcule votre rythme chaque jour. Gratuitement.'],
  cta: 'Suivre mon rythme dans le Journal',
  script: calcScript,
});
// Le calculateur n'a pas de bouton en haut de page : l'appel est à la fin
const retroPage = retro.replace(/\s*<div class="g-cta-row">.*?<\/div>\n/s, '\n');

/* ---------- Page 404 ---------- */
const notFound = `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page introuvable · Le Journal de Bord</title>
  <meta name="robots" content="noindex">
  <link rel="icon" type="image/png" href="/icon-192.png">
  <link rel="stylesheet" href="/guides.css">
</head>
<body>
<header class="g-top">
  <a class="g-brand" href="/"><img src="/icon-192.png" alt="" width="36" height="36">Le Journal de Bord</a>
  <a class="g-btn small" href="/">Ouvrir le Journal</a>
</header>
<main>
  <section class="g-hero">
    <p class="g-kicker">Erreur 404</p>
    <h1>${fr('Cette page est introuvable. Comme la référence que vous cherchiez <span class="hl">hier soir</span>.')}</h1>
    <p class="g-lead">${fr('Elle a peut-être changé d\'adresse. Le Journal, lui, n\'a pas bougé.')}</p>
    <div class="g-cta-row"><a class="g-btn" href="/">Ouvrir le Journal de Bord</a></div>
  </section>
  <section>
    <h2>Nos guides</h2>
    ${related('')}
  </section>
</main>
</body>
</html>
`;

/* ---------- Écriture ---------- */
const out = { 'memoire/index.html': memoire, 'these/index.html': these, 'rapport-de-stage/index.html': rapport, 'retroplanning/index.html': retroPage, '404.html': notFound };
out['sitemap.xml'] = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
  <url><loc>${SITE}/</loc><lastmod>${UPDATED}</lastmod></url>
${Object.values(GUIDES).map(g => `  <url><loc>${SITE}${g.path}</loc><lastmod>${UPDATED}</lastmod></url>`).join('\n')}
</urlset>
`;
for (const [f, html] of Object.entries(out)) {
  fs.mkdirSync(path.dirname(path.join(ROOT, f)), { recursive: true });
  fs.writeFileSync(path.join(ROOT, f), html);
  console.log(`${f} (${(html.length / 1024).toFixed(1)} Ko)`);
}
