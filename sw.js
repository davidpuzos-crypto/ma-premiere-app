/* ============================================================
   SERVICE WORKER — Le Journal de Bord
   Stratégie : RÉSEAU D'ABORD, cache en secours.
   - En ligne : toujours la dernière version publiée.
   - Réseau lent (> 3,5 s) ou hors ligne : la copie en cache.
   - Les photos (photos/*.webp), le moteur des citations et ses styles (vendor/citeproc, vendor/csl) : reçus une fois,
     quand on en a besoin, puis gardés d'une version à l'autre. Un fichier changé change de nom ou de dossier.

   Relève entre deux versions : cycle de vie standard. Le nouveau
   service worker s'installe en arrière-plan et prend le relais
   quand tous les onglets du site ont été fermés. Pas de
   skipWaiting() ni de clients.claim() : une relève forcée pendant
   qu'une page se charge peut laisser cette page sans réponse
   (constaté en test, sur réseau lent). Comme l'ancien service
   worker sert lui aussi le réseau d'abord, personne ne reste sur
   une vieille version en attendant.

   ⚠️ Changer VERSION à chaque publication (même valeur que
   APP_VERSION dans app.js et data-app-version dans index.html).
============================================================ */

const VERSION = '7.2.0';
const CACHE_NAME = 'journal-de-bord-' + VERSION;
const SHARE_CACHE = 'journal-de-bord-partage';   // document reçu par « Partager », en attente de la page
const PHOTO_CACHE = 'journal-de-bord-photos';    // les photos déjà vues, indépendamment de la version
const CITE_CACHE = 'journal-de-bord-citations';  // le moteur des citations et les styles déjà demandés, de même
const DETECT_CACHE = 'journal-de-bord-detecteur'; // le détecteur d'IA, téléchargé une fois : detecteur.js le remplit et le relit lui-même

const ASSETS_TO_CACHE = [
  './',
  './index.html',
  './style.css',
  './app.js',
  './core.js',
  './outline.js',
  './humour.js',
  './phrases.js',
  './visuals.js',
  './pages.js',
  './zip.js',
  './pdfdoc.js',
  './pdfread.js',
  './links.js',
  './formats.js',
  './prints.js',
  './live.js',
  './work.js',
  './promo.js',
  './portraits.js',
  './social.js',
  './ensemble.js',
  './salons.js', './salle.js',
  './cameras.js', './visages.js',
  './methodes.js',
  './docx.js',
  './agenda.js',
  './rendu.js', './plan.js', './planedit.js', './parties.js', './passages.js', './remplacer.js',
  './defis.js',
  './chrono.js',
  './projets.js',
  './groupes.js', './commun.js', './partage.js', './equipe.js',
  './ecran.js',
  './ics.js',
  './write.js',
  './write.css',
  './leaves.js',
  './polices.css',
  './schema.js',
  './toolbar.js',
  './footnotes.js',
  './figures.js',
  './tables.js',
  './cites.js',
  './bib.js',
  './cite-worker.js',
  './sources.js',
  './zotero.js',
  './citer.js',
  './relire.js',
  './relecture.js',
  './relecture-fr.js',
  './emprunts.js',
  './plagiat.js',
  './detecteur-ecran.js', './detecteur.js', './decoupe.js', './detecteur-modele.js', './detecteur-jetons.js', './detecteur-ouvrier.js',
  './trace.js',
  './paste.js',
  './paper.js',
  './texts.js',
  './stylo.js',
  './fusion.js',
  './images.js',
  './vendor/prosemirror/pm.js',
  './vendor/sortable/Sortable.min.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './fonts/fraunces-latin.woff2',
  './fonts/fraunces-italic-latin.woff2',
  './fonts/dm-sans-latin.woff2',
];

/* --- Installation : pré-cache des fichiers (en contournant le cache HTTP) --- */
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(ASSETS_TO_CACHE.map(u => new Request(u, { cache: 'reload' }))))
  );
});

/* --- Activation : à ce moment plus aucune page n'utilise l'ancien service worker,
   ses caches peuvent être supprimés sans risque. --- */
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => ![CACHE_NAME, SHARE_CACHE, PHOTO_CACHE, CITE_CACHE, DETECT_CACHE].includes(k)).map(k => caches.delete(k)));
  })());
});

/* --- Fetch : réseau d'abord, cache en secours --- */
self.addEventListener('fetch', event => {
  const req = event.request;
  const url = new URL(req.url);
  if (url.origin !== location.origin) return; // Firebase, CDN : non interceptés
  // Document envoyé à l'application par le menu « Partager » du téléphone (share_target du manifeste)
  if (req.method === 'POST' && url.searchParams.has('share')) { event.respondWith(receiveShare(req)); return; }
  if (req.method !== 'GET') return;
  if (/\/groupe\//.test(url.pathname)) return;      // le lien d'un groupe : une page de passage, qui ne remplace pas l'application en cache
  if (/\/detecteur\//.test(url.pathname)) return;   // le détecteur d'IA (55 Mo) : detecteur.js s'en occupe
  const box = /\/photos\/[^/]+\.webp$/.test(url.pathname) ? PHOTO_CACHE : /\/vendor\/(citeproc|csl)\//.test(url.pathname) ? CITE_CACHE : '';
  event.respondWith(box ? keptFirst(req, box) : networkFirst(req));
});

/* --- Les photos, le moteur des citations : la copie d'abord. Rien n'est téléchargé d'avance : seulement ce dont on se sert. --- */
async function keptFirst(req, box) {
  const cache = await caches.open(box);
  const kept = await cache.match(req);
  if (kept) return kept;
  try {
    const res = await fetch(req);
    if (res && res.ok && res.type === 'basic') cache.put(req, res.clone());
    return res;
  } catch (e) {
    return Response.error();   // hors ligne : la couleur de fond reste, une citation garde son texte
  }
}

/* --- « Partager » : le fichier (ou le lien) est mis de côté sur l'appareil, puis la page s'ouvre et le reprend.
   Rien n'est envoyé : c'est un passage de relais entre le système et la page. --- */
async function receiveShare(req) {
  try {
    const form = await req.formData();
    await caches.delete(SHARE_CACHE);
    const cache = await caches.open(SHARE_CACHE);
    let n = 0;
    for (const f of form.getAll('doc')) {
      if (!f || typeof f === 'string' || !f.size || n >= 20) continue;
      await cache.put(`./__partage/${n++}`, new Response(f, { headers: {
        'Content-Type': f.type || 'application/octet-stream',
        'X-Nom': encodeURIComponent(f.name || 'document'),
        'X-Date': String(f.lastModified || Date.now()),
      } }));
    }
    const text = ['url', 'text', 'title'].map(k => form.get(k)).filter(v => typeof v === 'string' && v.trim()).join('\n');
    if (text) await cache.put('./__partage/texte', new Response(text.slice(0, 200000), { headers: { 'Content-Type': 'text/plain; charset=utf-8' } }));
  } catch (e) { /* on ouvre quand même l'application */ }
  return Response.redirect('./?shared=1', 303);
}

async function networkFirst(req) {
  const cache = await caches.open(CACHE_NAME);
  const isNav = req.mode === 'navigate';
  const network = fetch(req).then(res => {
    if (res && res.ok && res.type === 'basic') cache.put(isNav ? './' : req, res.clone());
    return res;
  });
  const cached = await cache.match(isNav ? './' : req, { ignoreSearch: true });
  if (!cached) {
    try { return await network; }
    catch (e) { return Response.error(); }
  }
  network.catch(() => {}); // évite une erreur non gérée si le réseau échoue après coup
  const timeout = new Promise(resolve => setTimeout(() => resolve(null), 3500));
  try {
    const res = await Promise.race([network, timeout]);
    return res || cached;
  } catch (e) {
    return cached;
  }
}
