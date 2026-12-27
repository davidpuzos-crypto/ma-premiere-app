// Refaire la mesure du « Plagiat » en ligne (README, « Chercher ce qui est déjà publié ») sur des textes à soi. À lancer après avoir
// touché à un réglage de plagiat.js : un extrait de plus coûte des demandes, un mot de moins fait parler des formules.
//
//   node tests/mesure-plagiat.mjs <dossier>
//
// Le dossier contient « publies » (un fichier .txt par document : ce que HAL aurait) et « autres » (des textes qui n'y sont pas), un
// paragraphe par ligne. Des passages de « publies » sont recopiés au milieu des « autres », tels quels ou retouchés, puis cherchés
// dans un HAL joué ici. Rien ne sort de l'ordinateur. Ces textes ne vont jamais dans le dépôt : ils ont des auteurs.
//
// Chaque case : la part des passages retrouvés, puis, pour ceux-là, la part de leurs mots qui est soulignée.
// MESURE="10 40" : seulement dix pages, quarante textes.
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

const wanted = (process.env.MESURE || '').split(' ').map(Number);
for (const [pages, rounds] of wanted.length > 1 ? [wanted] : [[10, 160], [50, 32], [100, 16]]) {
  const cells = new Map();
  let next = 0;                                                              // chaque taille et chaque retouche, à tour de rôle
  let [words, asks, stray, gone, told] = [0, 0, 0, 0, 0];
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
    const sent = new Set();
    await search(book, memory, { wait: async () => {}, fetch: async (url, o) => {
      asks++;
      for (const [k, v] of o.body) if (/^a\d/.test(k)) sent.add(v.replace(/^[^"]*"|"$/g, ''));
      return { ok: true, status: 200, headers: { get: () => null }, json: async () => answer(url, o.body) };
    } }, { services: ['HAL'] });
    const found = published(blocks, memory);
    // Ce qui est parti : des suites de cinq ou six mots, remises à leur place. Aucune ne porte une majuscule, un nombre, une adresse
    const out = new Set();
    for (const n of [5, 6]) for (let k = 0; k + n <= book.words.length; k++) if (sent.has(book.words.slice(k, k + n).map(x => x.w.toLowerCase()).join(' '))) for (let j = 0; j < n; j++) out.add(k + j);
    gone += out.size;
    const named = new Set(book.words.filter(x => x.shy).map(x => x.w.toLowerCase()));
    for (const x of book.words) if (!x.shy) named.delete(x.w.toLowerCase());
    told += [...sent].filter(s => s.split(' ').some(w => named.has(w))).length;
    for (const x of loans) {
      const cell = cells.get(`${x.size} ${x.share}`) || [0, 0, 0];
      const here = found.filter(r => r.from[0] <= x.at && r.to[0] >= x.at).flatMap(r => r.marks.filter(m => m[0] === x.at));
      const under = [...text[x.at].matchAll(/\S+/g)].filter(m => here.some(([, a, b]) => a <= m.index && b >= m.index + 1)).length / x.size;
      cells.set(`${x.size} ${x.share}`, [cell[0] + (here.length ? 1 : 0), cell[1] + 1, cell[2] + under]);
    }
    stray += found.filter(r => !loans.some(x => r.from[0] <= x.at && r.to[0] >= x.at)).length;
    words += book.words.length;
  }
  console.log(`\n${pages} pages : ${words} mots en ${rounds} textes, ${Math.round(asks / rounds)} demandes par texte, ${stray} passage(s) retrouvé(s) ailleurs ; environ ${cells.get('80 0')[1]} passages par case`);
  console.log(`  HAL reçoit ${Math.round(100 * gone / words)} % des mots ; ${told} suite(s) avec un nom, un nombre ou une adresse`);
  console.log(`  mots changés : ${PARTS.map(p => `${p * 100} %`.padStart(12)).join('')}`);
  for (const size of SIZES) console.log(`  ${String(size).padStart(3)} mots     : ${PARTS.map(p => { const [n, of, under] = cells.get(`${size} ${p}`); return `${Math.round(100 * n / of)} (${n ? Math.round(100 * under / n) : 0} %)`.padStart(12); }).join('')}`);
}
