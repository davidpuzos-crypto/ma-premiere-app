/* L'ouvrier des citations (cite-worker.js), tel qu'il est, hors du navigateur : les tests unitaires s'en servent à la place de Worker. */
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const text = url => readFileSync(new URL(url), 'utf8');
/** Une page de travail comme celle d'un ouvrier, puis run(demande) : le troisième paramètre de format (bib.js). Un ouvrier neuf à chaque appel. */
export function citeur() {
  const answers = new Map();
  const self = { fetch: async url => ({ ok: true, text: async () => text(url) }), console: { log() {}, warn() {}, error() {} } };
  self.self = self;
  const copy = x => JSON.parse(JSON.stringify(x));          // d'un côté à l'autre, tout est recopié, comme par postMessage
  self.postMessage = ({ n, ...out }) => answers.get(n)(copy(out));
  vm.createContext(self);
  self.importScripts = url => vm.runInContext(text(url), self, { filename: url });
  vm.runInContext(readFileSync(new URL('../cite-worker.js', import.meta.url), 'utf8'), self);
  let n = 0;
  return job => new Promise((resolve, reject) => {
    answers.set(++n, out => (out.error ? reject(new Error(out.error)) : resolve(out)));
    self.onmessage({ data: { n, ...copy(job) } });
  });
}
