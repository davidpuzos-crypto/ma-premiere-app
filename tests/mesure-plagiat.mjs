// Refaire la mesure du « Plagiat » en ligne (README, « Chercher ce qui est déjà publié ») sur des textes à soi. À lancer après avoir
// touché à un réglage de plagiat.js : un extrait de plus coûte des demandes, un mot de moins fait parler des formules.
//
//   node tests/mesure-plagiat.mjs <dossier>
//
// Le dossier contient « publies » (un fichier .txt par document : ce que HAL aurait) et « autres » (des textes qui n'y sont pas), un
// paragraphe par ligne. Des passages de « publies » sont recopiés au milieu des « autres », tels quels ou retouchés, puis cherchés
// dans un HAL joué ici. Rien ne sort de l'ordinateur. Ces textes ne vont jamais dans le dépôt : ils ont des auteurs.
import fs from 'node:fs';
import path from 'node:path';
import { EMPTY } from '../emprunts.js';
import { nothingYet, published, readAll, search } from '../plagiat.js';
import { dice, fakeServices } from './faux-services.mjs';

const root = process.argv[2];
const read = name => {
  const dir = path.join(root || '', name);
  return root && fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => /\.txt$/i.test(f)).sort().map(f => fs.readFileSync(path.join(dir, f), 'utf8').split(/\r?\n+/).map(s => s.trim()).filter(Boolean)) : [];
};
const [docs, others] = [read('publies'), read('autres').flat().filter(p => p.split(/\s+/).length > 20)];
const PARTS = [0, 0.1, 0.2, 0.3];
const SIZES = [80, 150, 300];
const long = docs.map((ps, i) => ({ i, words: ps.join(' ').split(/\s+/) })).filter(x => x.words.length > SIZES[2]);
if (!long.length || !others.length) { console.error('node tests/mesure-plagiat.mjs <dossier> : il y faut « publies » (des textes de plus de 300 mots) et « autres »'); process.exit(1); }

const answer = fakeServices({ hal: docs.map((ps, i) => ({ id: i + 1, title: `Document ${i + 1}`, by: '', year: 2000, url: `https://exemple.org/${i + 1}`, text: ps.join(' ') })) });
const rnd = dice(1);
const any = list => list[Math.floor(rnd() * list.length)];
const full = w => w.length > 3 && /^\p{Ll}+[.,;:!?»)]*$/u.test(w) && !EMPTY.has(w.replace(/[.,;:!?»)]+$/, ''));
/** Un passage recopié ; share : la part de ses mots changés. Ce sont des mots pleins, remplacés par d'autres du même document : comme qui cherche des synonymes. */
const loan = (size, share) => {
  const { words } = any(long);
  const at = Math.floor(rnd() * (words.length - size));
  const own = words.slice(at, at + size);
  const [odds, pool] = [share * size / Math.max(1, own.filter(full).length), words.filter(full)];
  return own.map(w => (full(w) && rnd() < odds ? any(pool) : w)).join(' ');
};

for (const [pages, rounds] of [[10, 160], [50, 32], [100, 16]]) {
  const cells = new Map();
  let next = 0;                                                              // chaque taille et chaque retouche, à tour de rôle
  let [words, asks, stray] = [0, 0, 0];
  for (let t = 0; t < rounds; t++) {
    const loans = [];
    for (let sum = 0; ; next++) {                                            // un tiers du texte, au plus
      const [size, share] = [SIZES[next % SIZES.length], PARTS[Math.floor(next / SIZES.length) % PARTS.length]];
      if (sum + size > pages * 100) break;
      loans.push({ size, share, text: loan(size, share) });
      sum += size;
    }
    const own = [];
    for (let left = pages * 300 - loans.reduce((n, x) => n + x.size, 0); left > 0; left -= own[own.length - 1].split(/\s+/).length) own.push(any(others));
    const text = [];
    const every = Math.max(1, Math.floor(own.length / loans.length));
    own.forEach((p, k) => { const x = k % every === 0 && loans[k / every]; if (x) { x.at = text.length; text.push(x.text); } text.push(p); });
    loans.filter(x => x.at === undefined).forEach(x => { x.at = text.length; text.push(x.text, any(others)); });
    const blocks = text.map(s => ({ pos: 0, text: s, kind: 'p', open: false }));
    const memory = nothingYet();
    const book = readAll([{ blocks }]);
    await search(book, memory, { wait: async () => {}, fetch: async (url, o) => { asks++; return { ok: true, status: 200, headers: { get: () => null }, json: async () => answer(url, o.body) }; } }, { services: ['HAL'] });
    const found = published(blocks, memory);
    for (const x of loans) {
      const cell = cells.get(`${x.size} ${x.share}`) || [0, 0];
      cells.set(`${x.size} ${x.share}`, [cell[0] + (found.some(r => r.from[0] <= x.at && r.to[0] >= x.at) ? 1 : 0), cell[1] + 1]);
    }
    stray += found.filter(r => !loans.some(x => r.from[0] <= x.at && r.to[0] >= x.at)).length;
    words += book.count;
  }
  console.log(`\n${pages} pages : ${words} mots en ${rounds} textes, ${Math.round(asks / rounds)} demandes par texte, ${stray} passage(s) retrouvé(s) ailleurs ; environ ${cells.get('80 0')[1]} passages par case`);
  console.log(`  mots changés : ${PARTS.map(p => `${p * 100} %`.padStart(6)).join('')}`);
  for (const size of SIZES) console.log(`  ${String(size).padStart(3)} mots     : ${PARTS.map(p => { const [n, of] = cells.get(`${size} ${p}`); return `${Math.round(100 * n / of)} %`.padStart(6); }).join('')}`);
}
