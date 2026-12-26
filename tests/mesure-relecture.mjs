// Refaire la mesure de la « Relecture » du style (README, « La relecture ») sur des textes à soi. À lancer après avoir touché à
// relecture-fr.js : une formule de plus aide une fois, et se trompe peut-être dix.
//
//   node tests/mesure-relecture.mjs <dossier>
//
// Le dossier contient un sous-dossier par sorte de textes (« memoires », « romans », « ia »…), avec des fichiers .txt : du texte
// seul, un paragraphe par ligne. Rien ne sort de l'ordinateur. Ces textes ne vont jamais dans le dépôt : ils ont des auteurs.
import fs from 'node:fs';
import path from 'node:path';
import { counts, motifsOf, passagesOf, PASSAGE, remarksOf, SHORTEST } from '../relecture.js';
import { RULES } from '../relecture-fr.js';

const root = process.argv[2];
if (!root || !fs.existsSync(root)) { console.error('node tests/mesure-relecture.mjs <dossier de textes>'); process.exit(1); }

const filesIn = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(f => {
  const at = path.join(dir, f.name);
  return f.isDirectory() ? filesIn(at) : /\.txt$/i.test(f.name) ? [at] : [];
});
const share = (n, of) => `${n} sur ${of}${of ? ` (${(100 * n / of).toFixed(1).replace('.', ',')} %)` : ''}`;
const ALONE = new Set(RULES.map(r => r.name));                               // le titre d'une remarque sur une seule formule
const per = (n, words) => (words ? (10000 * n / words).toFixed(1).replace('.', ',') : '0');

const groups = fs.readdirSync(root, { withFileTypes: true }).filter(f => f.isDirectory()).map(f => [f.name, filesIn(path.join(root, f.name))]);
if (!groups.length) groups.push(['tous les textes', filesIn(root)]);

for (const [name, files] of groups) {
  const n = { words: 0, read: 0, two: 0, three: 0, long: 0, vague: 0, alone: 0 };
  const seen = new Map();                                                   // les formules signalées seules, de la plus courante à la plus rare
  for (const file of files) {
    const blocks = fs.readFileSync(file, 'utf8').split(/\r?\n+/).map(text => ({ pos: 0, text, kind: 'p', open: false }));
    for (const p of passagesOf(blocks)) {
      n.words += p.words;
      if (p.words < SHORTEST) continue;
      const families = [...motifsOf(p)].filter(counts).length;
      n.read++;
      if (families > 1) n.two++;
      if (families > 2) n.three++;
      if (p.words >= PASSAGE) n.long++;
    }
    for (const r of remarksOf(blocks)) {
      if (!r.marks.length) { n.vague++; continue; }
      if (!ALONE.has(r.title)) continue;                                     // un passage : compté plus haut
      n.alone++;
      for (const [i, a, b] of r.marks) { const words = blocks[i].text.slice(a, b).toLowerCase(); seen.set(words, (seen.get(words) || 0) + 1); }
    }
  }
  console.log(`\n${name} : ${files.length} textes, ${n.words} mots
  passages à relire (deux familles de formules ou plus) : ${share(n.two, n.read)}, dont trois familles ou plus : ${share(n.three, n.read)}
  « Rien de vérifiable » : ${share(n.vague, n.long)}
  pour 10 000 mots : ${per(n.two, n.words)} passages, ${per(n.alone, n.words)} formules seules`);
  const top = [...seen].sort((x, y) => y[1] - x[1]).slice(0, 12);
  if (top.length) console.log(`  signalées seules : ${top.map(([words, k]) => `${words} (${k})`).join(', ')}`);
}
