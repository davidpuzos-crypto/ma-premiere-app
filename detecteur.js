/* ============================================================
   DÉTECTEUR — des passages qui ressemblent à ce qu'écrit une IA
   À ne charger que si la personne s'en sert : import('./detecteur.js'). Tout se calcule sur l'appareil, dans un Worker
   (detecteur-ouvrier.js) ; aucun texte n'est envoyé.

   const D = await openDetector({ base, step, signal });
     base     dossier des fichiers du modèle (par défaut : detecteur/, à côté de ce fichier)
     step     ({ done, total, fetched }) => …   avancement en octets ; fetched : faux si tout était déjà sur l'appareil
     signal   AbortSignal : arrête le téléchargement ou l'ouverture (AbortError)
     light    vrai par défaut : 220 Mo de mémoire ; faux : 450 Mo, et environ 15 % plus vite. Les notes sont les mêmes.
   const passages = passagesOf(blocks);                       decoupe.js ; blocks : blocksOf() de relecture.js
   const notes = await D.score(passages.map(x => x.text), { signal, step });      step(faits, en tout) ; une seconde par passage environ
   D.levelOf(note, words)   'fort', 'relire' ou '' ; words : ceux du passage
   D.close()                libère la mémoire
   D.size                   octets du modèle et de son moteur

   Une note n'est ni une probabilité ni un pourcentage. Un passage « fort » n'est pas la preuve d'un texte d'IA, et un passage sans
   rien n'est pas la preuve d'un texte de la personne : voir chiffres.json, à dire avec chaque résultat.

   Une erreur a un code : 'offline' (les fichiers ne sont pas là et le réseau non plus), 'space' (plus de place sur l'appareil),
   'memory' (pas assez de mémoire), 'old' (navigateur trop ancien : il faut WebAssembly SIMD et les Workers en modules, soit
   Safari 16.4, Chrome 91, Firefox 114, ou plus récent), 'broken' (autre chose, voir message).

   POUR LE BRANCHER, trois choses dans sw.js :
     1. garder le cache du modèle d'une version à l'autre : 'journal-de-bord-detecteur' dans la liste de l'activation ;
     2. laisser passer ses fichiers, sinon ils seraient gardés deux fois : if (/\/detecteur\//.test(url.pathname)) return;
     3. ajouter aux fichiers du site : decoupe.js, detecteur.js, detecteur-jetons.js, detecteur-modele.js, detecteur-ouvrier.js.
============================================================ */
import { BOX, FILES, LEVELS, TOKENS } from './detecteur-modele.js';

export const DETECTOR_SIZE = FILES.reduce((n, f) => n + f.bytes, 0);
export const detectorBase = () => new URL('./detecteur/', import.meta.url).href;

const failed = (code, message) => { const e = new Error(message || code); e.code = code; return e; };
const aborted = () => new DOMException('Arrêté', 'AbortError');

/** Le plus petit programme qui se sert des calculs groupés (SIMD) : refusé, le moteur ne marchera pas. */
const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
let modules = null;
/** Ce navigateur peut-il s'en servir ? Se demande sans rien télécharger. */
export function detectorFits() {
  if (typeof WebAssembly !== 'object' || typeof Worker !== 'function' || typeof caches === 'undefined' || typeof BigInt64Array !== 'function') return false;
  try { if (!WebAssembly.validate(SIMD)) return false; } catch (e) { return false; }
  if (modules === null) {
    modules = false;
    try { new Worker('data:text/javascript,', { get type() { modules = true; return 'module'; } }).terminate(); } catch (e) { /* la question a quand même été posée */ }
  }
  return modules;
}
/** Tout est-il déjà sur l'appareil ? Alors rien ne se télécharge. */
export async function detectorKept(base = detectorBase()) {
  try {
    if (!await caches.has(BOX)) return false;
    const box = await caches.open(BOX);
    const have = new Set((await box.keys()).map(r => r.url));
    return FILES.every(f => have.has(`${new URL(f.path, base).href}?${f.sha256.slice(0, 16)}`));
  } catch (e) { return false; }
}
/** Rend la place : tout ce que le détecteur a gardé sur l'appareil. */
export const forgetDetector = () => caches.delete(BOX);

/** 'fort', 'relire' ou '', d'après la note et le nombre de mots du passage. */
export function levelOf(note, words) {
  let row = LEVELS[0];
  for (const l of LEVELS) if (words >= l.from) row = l;
  return note > row.fort ? 'fort' : note > row.relire ? 'relire' : '';
}

export async function openDetector({ base = detectorBase(), step = null, signal = null, light = true } = {}) {
  if (signal && signal.aborted) throw aborted();
  if (!detectorFits()) throw failed('old', 'navigateur trop ancien');
  const worker = new Worker(new URL('./detecteur-ouvrier.js', import.meta.url), { type: 'module' });
  const waiting = new Map();                                   // les passages demandés : numéro -> { yes, no }
  let last = 0;
  let closed = null;                                           // l'erreur que rend tout ce qui suit la fermeture
  let ready = null;
  let started = false;                                         // le Worker a chargé son code
  const end = e => {
    if (closed) return;
    closed = e;
    worker.terminate();
    if (ready) ready.no(e);
    for (const w of waiting.values()) w.no(e);
    waiting.clear();
  };
  worker.onmessage = ({ data }) => {
    started = true;
    if (data.what === 'step') { if (step && !closed) step({ done: data.done, total: data.total, fetched: data.fetched }); return; }
    if (data.what === 'ready') { ready.yes(); return; }
    if (data.what === 'error' && !data.id) { end(failed(data.code, data.message)); return; }
    const w = waiting.get(data.id);
    if (!w) return;
    waiting.delete(data.id);
    if (data.what === 'note') w.yes(data.note); else w.no(failed(data.code, data.message));
  };
  worker.onerror = e => {
    if (e.preventDefault) e.preventDefault();
    if (!started) end(failed('offline', 'le programme du détecteur ne s\'est pas chargé'));
    else end(failed(/memory|allocat/i.test(e.message || '') ? 'memory' : 'broken', e.message || 'le calcul s\'est arrêté'));
  };
  const stop = () => end(aborted());
  if (signal) signal.addEventListener('abort', stop);
  try {
    await new Promise((yes, no) => {
      ready = { yes, no };
      worker.postMessage({ what: 'open', base: new URL(base, document.baseURI).href, box: BOX, files: FILES, tokens: TOKENS, light });
    });
  } finally { ready = null; if (signal) signal.removeEventListener('abort', stop); }

  return {
    size: DETECTOR_SIZE,
    levelOf,
    /** Les notes des textes, dans l'ordre. Un passage à la fois : environ une seconde pour 200 mots. */
    async score(texts, { signal: sig = null, step: tick = null } = {}) {
      if (closed) throw closed;
      if (sig && sig.aborted) throw aborted();
      const mine = [];
      const quit = () => {
        worker.postMessage({ what: 'drop', ids: mine.filter(id => waiting.has(id)) });
        for (const id of mine) { const w = waiting.get(id); if (w) { waiting.delete(id); w.no(aborted()); } }
      };
      let done = 0;
      const notes = texts.map(text => new Promise((yes, no) => {
        const id = ++last;
        mine.push(id);
        waiting.set(id, { yes: n => { if (tick) tick(++done, texts.length); yes(n); }, no });
        worker.postMessage({ what: 'score', id, text });
      }));
      if (sig) sig.addEventListener('abort', quit);
      try { return await Promise.all(notes); } finally { if (sig) sig.removeEventListener('abort', quit); }
    },
    close() { end(failed('closed', 'détecteur fermé')); },
  };
}
