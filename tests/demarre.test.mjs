// Le site démarre-t-il ? app.js se lit ici jusqu'au bout, puis les fichiers qu'il ne charge qu'au besoin, avec le Firebase des essais et une
// page qui répond à tout sans rien faire. Donner à un autre fichier ce qui n'est écrit que plus bas (« Cannot access … before
// initialization ») arrête tout le site, et aucun essai d'une fonction seule ne le voit. Rien ne sort de la machine.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import * as modules from 'node:module';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const later = [...new Set([...readFileSync(new URL('app.js', root), 'utf8').matchAll(/\bimport\('\.\/([\w-]+\.js)'\)/g)].map(m => m[1]))];

if (process.argv[2] === 'charger') {
  modules.registerHooks({ resolve(name, context, next) {
    const fire = /^https:.*\/firebase-(app|auth|firestore)\.js$/.exec(name);
    return fire ? { url: new URL(`tests/stubs/firebase-${fire[1]}.js`, root).href, format: 'module', shortCircuit: true } : next(name, context);
  } });
  const any = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? () => [][Symbol.iterator]() : k === 'then' ? undefined : any), set: () => true, apply: () => any, construct: () => any });
  const kept = () => { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
  const put = (value, ...names) => { for (const k of names) Object.defineProperty(globalThis, k, { value, configurable: true, writable: true }); };
  put(globalThis, 'window', 'self');
  put(any, 'document', 'history', 'screen', 'visualViewport', 'indexedDB', 'caches', 'matchMedia', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'requestAnimationFrame', 'getSelection', 'getComputedStyle',
    'fetch', 'XMLHttpRequest', 'WebSocket', 'Worker', 'IntersectionObserver', 'ResizeObserver', 'MutationObserver', 'HTMLElement', 'Element', 'Node', 'Image', 'DOMParser');
  put({ onLine: true, userAgent: '', language: 'fr-FR', serviceWorker: any }, 'navigator');
  put(new URL('https://exemple.fr/'), 'location');
  put(kept(), 'localStorage');
  put(kept(), 'sessionStorage');
  sessionStorage.setItem('jdb_heal', '2');                                       // la page et app.js sont de la même version
  for (const f of ['app.js', ...later]) await import(new URL(f, root));
  process.exit(0);
}
if (modules.registerHooks) {
  assert.ok(later.includes('write.js'), 'les fichiers chargés au besoin sont lus aussi');
  const run = spawnSync(process.execPath, [fileURLToPath(import.meta.url), 'charger'], { encoding: 'utf8' });
  assert.equal(run.status, 0, `le site ne démarre pas : ${run.stderr}`);
  console.log(`app.js : le site démarre, et ses ${later.length} fichiers chargés au besoin se lisent OK`);
} else console.log('app.js : le site démarre-t-il ? Non essayé, il faut Node 22.15 ou plus');
