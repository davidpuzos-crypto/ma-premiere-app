/* ============================================================
   Le plan suit le document : chaque partie reconnue, ses pages comptées une seule fois (parties.js).
   Lancé avec les autres :  node tests/core.test.mjs      Seul :  node tests/parties.test.mjs
============================================================ */
import assert from 'node:assert/strict';
import { pairUp, carry, leadOf, rebuild, recall, rehome, tellApart } from '../parties.js';
import * as Plan from '../plan.js';
import { normalizeTitle } from '../core.js';

let n = 0;
const newId = () => `n${++n}`;
const F = 'memoire.docx';
/** Une partie du plan : 'Titre=pages/prévues', liée au document sauf si le titre commence par « ~ ». */
const part = (spec, id) => {
  const [, loose, title, w = '0', t = '10'] = /^(~?)([^=/]+)(?:=([\d.]+))?(?:\/(\d+))?$/.exec(spec);
  return { id, title, targetPages: Number(t), writtenPages: Number(w), ...(loose ? {} : { docKey: normalizeTitle(title), docFile: F }) };
};
/** Un plan : ['Introduction=3', ['Méthode', 'Terrain=4', 'Entretiens=2']] ; ses parties ont pour identifiant leur rang : c1, c2, s1… */
const planOf = (...specs) => {
  let s = 0;
  return specs.map((x, i) => {
    const [head, ...subs] = [].concat(x);
    return { ...part(head, `c${i + 1}`), expanded: true, subsections: subs.map(y => part(y, `s${++s}`)) };
  });
};
/** Un document, écrit pareil ; « ! » devant un titre : laissé de côté. */
const node = spec => {
  const [, off, title, p = '0', t = '10'] = /^(!?)([^=/]+)(?:=([\d.]+))?(?:\/(\d+))?$/.exec(spec);
  return { title, include: !off, pages: Number(p), pg: Math.round(Number(p)), target: Number(t), map: '' };
};
const docOf = (...specs) => specs.map(x => { const [head, ...kids] = [].concat(x); return { ...node(head), children: kids.map(node) }; });
/** Le texte placé avant la première section d'un chapitre ('Méthode=3' devant ses sections) va à celle que dit leadOf, ou reste au chapitre. */
const opening = (plan, rows) => {
  for (const r of rows) {
    const kids = r.children.filter(c => c.include), own = Math.round(r.pages);
    r.lead = leadOf(plan, r, own);
    r.own = kids.length && !r.lead ? own : 0;
    for (const c of kids) c.pg = Math.round(c.pages) + (c === r.lead ? own : 0);
    r.pg = kids.length ? kids.reduce((s, c) => s + c.pg, r.own) : own;
  }
};
/** Le plan, en clair. */
const show = chapters => chapters.map(c => `${c.title}${c.subsections.length ? ` [${c.subsections.map(s => `${s.title} ${s.writtenPages}`).join(', ')}]` : ` ${c.writtenPages}`}`).join(' | ');
const written = chapters => chapters.reduce((s, c) => s + (c.subsections.length ? c.subsections.reduce((a, x) => a + x.writtenPages, 0) : c.writtenPages), 0);
/** Lit le document d'aujourd'hui dans le plan. */
const read = (plan, rows, opts = {}) => {
  pairUp(plan, rows, { file: F, ...opts });
  rehome(plan, rows, opts.past || null, opts.still);
  opening(plan, rows);
  const out = carry(plan, rows, { file: F, newId, ...opts });
  return { plan, rows, out, how: rows.flatMap(r => [r, ...r.children]).map(x => x.how).join(' ') };
};
const names = l => l.map(x => x.title || `${x.from} > ${x.to}`);
/** Ce qu'une lecture retient de chaque partie du document, comme le fait l'application (docxText) : son titre, son chapitre (at), et celui du plan où il allait (home). */
const asRead = rows => {
  const list = rows.flatMap(r => [{ n: r, r: null }, ...r.children.map(c => ({ n: c, r }))]);
  return list.map(({ n, r }, i) => ({ i, n, title: n.title, up: r ? r.title : '', at: r ? list.findIndex(x => x.n === r) : -1, home: (r && r.include && r.at) || '' }));
};

// ── Rien n'a changé ────────────────────────────────────────────────────────
{
  const r = read(planOf('Introduction=3', ['Méthode', 'Terrain=4', 'Entretiens=2'], 'Conclusion=0'), docOf('Introduction=3', ['Méthode', 'Terrain=5', 'Entretiens=2'], 'Conclusion=0'));
  assert.equal(show(r.plan), 'Introduction 3 | Méthode [Terrain 5, Entretiens 2] | Conclusion 0');
  assert.deepEqual([r.out.renamed, r.out.added, r.out.gone, r.out.cleared], [[], [], [], []]);
  assert.deepEqual([...r.out.covered].sort(), ['c1', 'c2', 'c3', 's1', 's2']);
}
// ── Un titre change ────────────────────────────────────────────────────────
{
  // Au milieu, sous un titre qui n'a plus rien à voir
  let r = read(planOf('Introduction=3', 'Deux cantines à la loupe=8', 'Conclusion=1'), docOf('Introduction=3', 'Enquêter dans deux lieux=9', 'Conclusion=1'));
  assert.equal(show(r.plan), 'Introduction 3 | Enquêter dans deux lieux 9 | Conclusion 1');
  assert.deepEqual(names(r.out.renamed), ['Deux cantines à la loupe > Enquêter dans deux lieux']);
  assert.deepEqual([r.out.renamed[0].how, r.out.added, r.out.gone, r.plan[1].id], ['place', [], [], 'c2']);
  // Le titre d'un chapitre découpé, et celui d'une de ses sous-parties
  r = read(planOf(['Méthode', 'Terrain=4', 'Entretiens=2']), docOf(['Enquête', 'Terrain=4', 'Paroles recueillies=3']));
  assert.equal(show(r.plan), 'Enquête [Terrain 4, Paroles recueillies 3]');
  assert.deepEqual(names(r.out.renamed), ['Méthode > Enquête', 'Entretiens > Paroles recueillies']);
  // La personne lui a donné un autre titre dans son plan : le sien reste, ses pages suivent
  const mine = planOf('Introduction=3', 'Méthode=8', 'Conclusion=1');
  mine[1].title = 'Mon enquête';
  r = read(mine, docOf('Introduction=3', 'Le terrain=9', 'Conclusion=1'));
  assert.equal(show(r.plan), 'Introduction 3 | Mon enquête 9 | Conclusion 1');
  assert.deepEqual([r.out.renamed, r.plan[1].docKey], [[], normalizeTitle('Le terrain')]);
  // Deux chapitres voisins renommés en même temps : dans l'ordre
  r = read(planOf('Introduction=3', 'Un=8', 'Deux=2', 'Conclusion=1'), docOf('Introduction=3', 'Alpha=8', 'Bêta=3', 'Conclusion=1'));
  assert.equal(show(r.plan), 'Introduction 3 | Alpha 8 | Bêta 3 | Conclusion 1');
  assert.deepEqual(r.plan.map(c => c.id), ['c1', 'c2', 'c3', 'c4']);
  // Un titre voisin se reconnaît, même déplacé
  r = read(planOf('Introduction=3', 'Méthodologie=8', 'Résultats=2'), docOf('Introduction=3', 'Résultats=2', 'Méthodologie et terrain=8'));
  assert.deepEqual([show(r.plan), r.how], ['Introduction 3 | Méthodologie et terrain 8 | Résultats 2', 'same  same title'.replace('  ', ' ')]);
  // Seul le numéro change : le plan prend le titre exact du document s'il le connaissait, et ne dit rien sinon
  r = read(planOf('Chapitre 1 : Méthode=8'), docOf('Chapitre 2 : Méthode=8'), { seen: new Map([['c1', 'Chapitre 1 : Méthode']]) });
  assert.equal(show(r.plan), 'Chapitre 2 : Méthode 8');
  r = read(planOf('Chapitre 1 : Méthode=8'), docOf('Chapitre 2 : Méthode=8'));
  assert.deepEqual([show(r.plan), r.out.renamed], ['Chapitre 1 : Méthode 8', []]);
}
// ── Le texte départage ─────────────────────────────────────────────────────
/** like, d'après une table : 'partie>titre' → [part de l'ancien texte retrouvée, part du nouveau qui en vient, mots avant, mots maintenant]. */
const textOf = table => (p, x) => { const t = table[`${p.id}>${x.title}`]; const [kept, from, words, now] = t || [0, 0, 2000, 2000]; return { kept, from, words, now, same: Math.round(kept * words) }; };
{
  // Renommé et déplacé : son texte le dit
  let r = read(planOf('Introduction=3', 'Un=8', 'Deux=2'), docOf('Introduction=3', 'Deux=2', 'Alpha=9'), { like: textOf({ 'c2>Alpha': [0.9, 0.8, 3000, 3400] }) });
  assert.deepEqual([show(r.plan), r.how], ['Introduction 3 | Alpha 9 | Deux 2', 'same same text']);
  // Deux voisins renommés et échangés
  r = read(planOf('Introduction=3', 'Un=8', 'Deux=2'), docOf('Introduction=3', 'Bêta=2', 'Alpha=8'), { like: textOf({ 'c2>Alpha': [0.9, 0.9, 3000, 3000], 'c3>Bêta': [1, 1, 700, 700] }) });
  assert.equal(show(r.plan), 'Introduction 3 | Alpha 8 | Bêta 2');
  // À la même place, mais un tout autre texte : une partie s'en va, une autre arrive
  r = read(planOf('Introduction=3', 'Un=8', 'Conclusion=1'), docOf('Introduction=3', 'Alpha=5', 'Conclusion=1'), { like: textOf({}) });
  assert.deepEqual([show(r.plan), names(r.out.added), names(r.out.gone)], ['Introduction 3 | Alpha 5 | Un 0 | Conclusion 1', ['Alpha'], ['Un']]);
  assert.equal(r.out.gone[0].pages, 8);
  // Trop court pour en juger : la place suffit
  r = read(planOf('Introduction=3', 'Un=0.1', 'Conclusion=1'), docOf('Introduction=3', 'Alpha=0', 'Conclusion=1'), { like: textOf({ 'c2>Alpha': [0, 0, 30, 40] }) });
  assert.deepEqual([names(r.out.renamed), r.out.added], [['Un > Alpha'], []]);
}
// ── « C'est une autre partie » ─────────────────────────────────────────────
{
  let r = read(planOf('Introduction=3/5', 'Un=8/12', 'Conclusion=1'), docOf('Introduction=3', 'Alpha=9', 'Conclusion=1'));
  assert.deepEqual([show(r.plan), r.out.renamed.map(x => x.how)], ['Introduction 3 | Alpha 9 | Conclusion 1', ['place']]);
  assert.ok(r.rows.every(n => !n.guess), 'deux parties réunies : la réponse se tient');
  const id = tellApart(r.plan, r.out.renamed[0], newId);
  assert.equal(show(r.plan), 'Introduction 3 | Un 0 | Alpha 9 | Conclusion 1');
  assert.deepEqual([r.plan[1].id, r.plan[1].targetPages, r.plan[1].docKey, r.plan[2].id, r.plan[2].docKey], ['c2', 12, undefined, id, 'alpha']);
  // À la lecture suivante, chacune est chez elle
  r = read(r.plan, docOf('Introduction=3', 'Alpha=10', 'Conclusion=1'));
  assert.deepEqual([show(r.plan), r.out.renamed, r.out.added], ['Introduction 3 | Un 0 | Alpha 10 | Conclusion 1', [], []]);
  // Une sous-partie ; un chapitre découpé, lui, ne se dédouble pas ; une partie retirée entre-temps non plus
  const p = planOf(['Méthode', 'Terrain=4', 'Paroles=2']);
  tellApart(p, { id: 's2', from: 'Entretiens' }, newId);
  assert.equal(show(p), 'Méthode [Terrain 4, Entretiens 0, Paroles 2]');
  assert.deepEqual([tellApart(p, { id: 'c1', from: 'Enquête' }, newId), tellApart(p, { id: 'zz', from: 'Rien' }, newId)], ['', '']);
}
// ── Le plan n'était qu'un modèle : le document lui donne ses titres ───────
{
  const model = () => planOf('~Introduction et problématique', '~Démarche méthodologique', '~Conclusion');
  const doc = () => docOf('Introduction=2', 'Méthodologie=5', 'Conclusion=1');
  assert.deepEqual(read(model(), doc(), { first: true }).plan.map(c => c.title), ['Introduction et problématique', 'Démarche méthodologique', 'Conclusion'], 'des titres choisis restent');
  const r = read(model(), doc(), { first: true, names: true });
  assert.deepEqual([show(r.plan), r.plan.map(c => c.id), r.out.renamed], ['Introduction 2 | Méthodologie 5 | Conclusion 1', ['c1', 'c2', 'c3'], []]);
}
// ── Un titre abrégé dans le plan, entier dans le document ─────────────────
{
  const both = (plan, doc) => { const r = read(planOf(...plan), docOf(...doc), { first: true }); return [show(r.plan), names(r.out.added)]; };
  assert.deepEqual(both(['~Intro', '~Méthodo', '~Biblio'], ['Introduction=2', 'Méthodologie=5', 'Bibliographie=1']), ['Intro 2 | Méthodo 5 | Biblio 1', []]);
  assert.deepEqual(both(['~Méthodologie', 'Bilan'], ['Méthodo=5', 'Bilan=1']), ['Méthodologie 5 | Bilan 1', []]);
  // Deux parties du document commencent ainsi, ou le début est trop court pour rien dire : on ne devine pas
  assert.deepEqual(both(['Méthodo', 'Bilan'], ['Méthodologie=5', 'Méthodologies comparées=3', 'Bilan=1'])[1].length > 0, true);
  assert.deepEqual(both(['Cas', 'Bilan'], ['Casablanca=5', 'Fin=2', 'Bilan=1'])[1].length > 0, true);
}
// ── Une partie de plus ─────────────────────────────────────────────────────
{
  // Au milieu : à sa place, et les autres ne bougent pas
  let r = read(planOf('Introduction=3', 'Un=8', 'Conclusion=1'), docOf('Introduction=3', 'Un=8', 'Alpha=2/6', 'Conclusion=1'));
  assert.equal(show(r.plan), 'Introduction 3 | Un 8 | Alpha 2 | Conclusion 1');
  assert.deepEqual([r.out.added.map(x => [x.title, x.pages, x.target]), r.out.gone, r.out.renamed], [[['Alpha', 2, 6]], [], []]);
  // Au début, et deux de suite
  r = read(planOf('Un=8', 'Conclusion=1'), docOf('Avant-propos=1', 'Introduction=2', 'Un=8', 'Conclusion=1'));
  assert.equal(show(r.plan), 'Avant-propos 1 | Introduction 2 | Un 8 | Conclusion 1');
  // Dans un chapitre
  r = read(planOf(['Méthode', 'Terrain=4', 'Entretiens=2'], 'Conclusion=1'), docOf(['Méthode', 'Terrain=4', 'Corpus=1', 'Entretiens=2'], 'Conclusion=1'));
  assert.equal(show(r.plan), 'Méthode [Terrain 4, Corpus 1, Entretiens 2] | Conclusion 1');
  // Un chapitre découpé qui arrive
  r = read(planOf('Un=8', 'Conclusion=1'), docOf('Un=8', ['Résultats', 'Avant=2', 'Après=3'], 'Conclusion=1'));
  assert.equal(show(r.plan), 'Un 8 | Résultats [Avant 2, Après 3] | Conclusion 1');
  assert.deepEqual(r.out.added.map(x => [x.title, x.pages, !!x.split]), [['Résultats', 0, true], ['Avant', 2, false], ['Après', 3, false]]);
  // Dans un chapitre que le plan ne découpe pas : ses pages sont celles du chapitre
  r = read(planOf('Un=8', 'Conclusion=1'), docOf(['Un', 'Avant=5', 'Après=4'], 'Conclusion=1'));
  assert.deepEqual([show(r.plan), r.out.added], ['Un 9 | Conclusion 1', []]);
  // Un ajout et un titre changé à côté : la plus proche en longueur est celle qui a changé de titre
  r = read(planOf('Introduction=3', 'Un=8', 'Conclusion=1'), docOf('Introduction=3', 'Alpha=1', 'Bêta=8', 'Conclusion=1'));
  assert.deepEqual([show(r.plan), names(r.out.renamed), names(r.out.added)], ['Introduction 3 | Alpha 1 | Bêta 8 | Conclusion 1', ['Un > Bêta'], ['Alpha']]);
}
// ── Coupée en deux, réunies, supprimée ─────────────────────────────────────
{
  let r = read(planOf('Introduction=3', 'Un=10', 'Conclusion=1'), docOf('Introduction=3', 'Un=4', 'Suite=6', 'Conclusion=1'));
  assert.deepEqual([show(r.plan), written(r.plan)], ['Introduction 3 | Un 4 | Suite 6 | Conclusion 1', 14]);
  r = read(planOf('Introduction=3', 'Un=10', 'Conclusion=1'), docOf('Introduction=3', 'Alpha=4', 'Bêta=6', 'Conclusion=1'));
  assert.deepEqual([show(r.plan), names(r.out.renamed), written(r.plan)], ['Introduction 3 | Alpha 4 | Bêta 6 | Conclusion 1', ['Un > Bêta'], 14]);
  r = read(planOf('Introduction=3', 'Un=10', 'Deux=4', 'Conclusion=1'), docOf('Introduction=3', 'Alpha=14', 'Conclusion=1'));
  assert.deepEqual([written(r.plan), names(r.out.renamed), names(r.out.gone), r.out.gone[0].pages], [18, ['Un > Alpha'], ['Deux'], 4]);
  r = read(planOf('Introduction=3', 'Terrain=4', 'Méthode=10', 'Conclusion=1'), docOf('Introduction=3', 'Méthode et terrain=14', 'Conclusion=1'));
  assert.deepEqual([show(r.plan), names(r.out.gone)], ['Introduction 3 | Terrain 0 | Méthode et terrain 14 | Conclusion 1', ['Terrain']]);
  r = read(planOf('Introduction=3', 'Un=10', 'Conclusion=1'), docOf('Introduction=3', 'Conclusion=1'));
  assert.deepEqual([show(r.plan), names(r.out.gone)], ['Introduction 3 | Un 0 | Conclusion 1', ['Un']]);
  assert.deepEqual([r.plan[1].docKey, r.plan[1].docFile, r.plan[1].targetPages], [undefined, undefined, 10], 'elle reste au plan, avec ses pages prévues');
  // Elle revient : c'est la même
  r = read(r.plan, docOf('Introduction=3', 'Un=10', 'Conclusion=1'));
  assert.deepEqual([show(r.plan), r.out.added, r.plan[1].docFile], ['Introduction 3 | Un 10 | Conclusion 1', [], F]);
  // Un chapitre découpé s'en va : ses morceaux le disent, pas lui
  r = read(planOf('Introduction=3', ['Méthode', 'Terrain=4', 'Entretiens=2']), docOf('Introduction=3'));
  assert.deepEqual([show(r.plan), names(r.out.gone)], ['Introduction 3 | Méthode [Terrain 0, Entretiens 0]', ['Terrain', 'Entretiens']]);
}
// ── Rangée autrement dans le plan ──────────────────────────────────────────
{
  // Une sous-partie passée dans un autre chapitre
  const moved = planOf('Introduction=3', ['Méthode', 'Terrain=4', 'Entretiens=2'], ['Analyse', 'Thèmes=5']);
  moved[2].subsections.push(moved[1].subsections.pop());
  let r = read(moved, docOf('Introduction=3', ['Méthode', 'Terrain=4', 'Entretiens=3'], ['Analyse', 'Thèmes=5']));
  assert.deepEqual([show(r.plan), r.out.added, r.out.gone], ['Introduction 3 | Méthode [Terrain 4] | Analyse [Thèmes 5, Entretiens 3]', [], []]);
  // Une sous-partie devenue un chapitre, puis renommée dans le document
  const alone = planOf('Introduction=3', ['Méthode', 'Terrain=4', 'Entretiens=2']);
  const [out] = alone[1].subsections.splice(1, 1);
  alone.push({ ...out, expanded: true, subsections: [] });
  r = read(alone, docOf('Introduction=3', ['Méthode', 'Terrain=4', 'Entretiens=3']));
  assert.equal(show(r.plan), 'Introduction 3 | Méthode [Terrain 4] | Entretiens 3');
  r = read(alone, docOf('Introduction=3', ['Méthode', 'Terrain=4', 'Paroles=3']), { like: textOf({ 's2>Paroles': [0.95, 0.95, 900, 920] }) });
  assert.deepEqual([show(r.plan), names(r.out.renamed)], ['Introduction 3 | Méthode [Terrain 4] | Paroles 3', ['Entretiens > Paroles']]);
  // Un chapitre devenu une sous-partie
  const inside = planOf('Introduction=3', ['Méthode', 'Terrain=4']);
  const [intro] = inside.splice(0, 1);
  delete intro.subsections; delete intro.expanded;
  inside[0].subsections.unshift(intro);
  r = read(inside, docOf('Introduction=5', ['Méthode', 'Terrain=4']));
  assert.deepEqual([show(r.plan), r.out.added, r.out.gone], ['Méthode [Introduction 5, Terrain 4]', [], []]);
  // Coupée du document, relue sans elle, puis collée dans un autre chapitre : c'est la même, elle ne se dédouble pas
  const cut = planOf('Introduction=3', ['Méthode', 'Terrain=4', 'Entretiens=2'], ['Analyse', 'Thèmes=5']);
  r = read(cut, docOf('Introduction=3', ['Méthode', 'Terrain=4'], ['Analyse', 'Thèmes=5']));
  assert.deepEqual([show(r.plan), names(r.out.gone)], ['Introduction 3 | Méthode [Terrain 4, Entretiens 0] | Analyse [Thèmes 5]', ['Entretiens']]);
  r = read(cut, docOf('Introduction=3', ['Méthode', 'Terrain=4'], ['Analyse', 'Thèmes=5', 'Entretiens=2']));
  assert.deepEqual([show(r.plan), r.out.added], ['Introduction 3 | Méthode [Terrain 4, Entretiens 2] | Analyse [Thèmes 5]', []]);
  // « Conclusion » du chapitre 1 et « Conclusion » du mémoire : le même titre, mais pas la même partie
  r = read(planOf('Introduction=3', ['Méthode', 'Terrain=4', '~Conclusion=1']), docOf('Introduction=3', ['Méthode', 'Terrain=4'], 'Conclusion=2'));
  assert.deepEqual([show(r.plan), names(r.out.added)], ['Introduction 3 | Méthode [Terrain 4, Conclusion 1] | Conclusion 2', ['Conclusion']]);
  // Un chapitre découpé dans le plan seulement : la répartition faite à la main reste, la différence va à la partie en cours
  const mine = () => { const p = planOf(['Résultats', '~Avant=5/6', '~Après=2/6']); return p; };
  assert.equal(show(read(mine(), docOf('Résultats=9'), { current: 's2' }).plan), 'Résultats [Avant 5, Après 4]');
  assert.equal(show(read(mine(), docOf('Résultats=9'), { current: 's1' }).plan), 'Résultats [Avant 7, Après 2]');
  assert.equal(show(read(mine(), docOf('Résultats=7')).plan), 'Résultats [Avant 5, Après 2]');
  assert.equal(show(read(mine(), docOf('Résultats=4')).plan), 'Résultats [Avant 4, Après 0]');
  assert.equal(show(read(planOf(['Résultats', '~Avant=0/6', '~Après=0/6']), docOf('Résultats=4')).plan), 'Résultats [Avant 2, Après 2]');
}
// ── Le document change une section de chapitre : le plan aussi, s'il la rangeait comme lui ──
{
  /** Deux lectures de suite, la seconde après ce que la personne a fait au plan entre-temps ; rend le plan, et ce qui a changé. */
  const twice = (plan, before, after, between = () => {}, still = undefined) => {
    read(plan, before);
    const now = after.flatMap(r => [{ n: r, title: r.title, up: '' }, ...r.children.map(c => ({ n: c, title: c.title, up: r.title }))]);
    const past = new Map([...recall(asRead(before), now)].map(([x, was]) => [x.n, was]));
    between(plan);
    const { out } = read(plan, after, { past, still });
    return { plan, out, says: out.moved.map(x => `${x.title} > ${plan.find(c => c.id === x.to).title}`) };
  };
  const goals = plan => plan.map(c => (c.subsections.length ? c.subsections.map(s => s.targetPages).join('+') : c.targetPages)).join(' ');
  const plan = () => planOf('Introduction=3', ['Revue', 'Auteurs=4/9', 'Politiques=3/7'], ['Résultats', 'Chiffres=5/8', 'Paroles=2/6'], 'Conclusion=1');
  const doc = () => docOf('Introduction=3', ['Revue', 'Auteurs=4', 'Politiques=3'], ['Résultats', 'Chiffres=5', 'Paroles=2'], 'Conclusion=1');
  // Une section passe dans un autre chapitre : à sa place dans le document, avec ses pages prévues
  const over = () => docOf('Introduction=3', ['Revue', 'Auteurs=4'], ['Résultats', 'Chiffres=5', 'Politiques=3', 'Paroles=2'], 'Conclusion=1');
  let r = twice(plan(), doc(), over());
  assert.deepEqual([show(r.plan), goals(r.plan), r.says, r.out.added, r.out.gone], ['Introduction 3 | Revue [Auteurs 4] | Résultats [Chiffres 5, Politiques 3, Paroles 2] | Conclusion 1', '10 9 8+7+6 10', ['Politiques > Résultats'], [], []]);
  // Rangée autrement par la personne, elle reste où elle l'a mise ; un chapitre à ne pas toucher aussi
  r = twice(plan(), doc(), over(), p => { assert.ok(Plan.placeSub(p, 's2', 'c4', 0, newId).ok); });
  assert.deepEqual([show(r.plan), r.says], ['Introduction 3 | Revue [Auteurs 4] | Résultats [Chiffres 5, Paroles 2] | Conclusion [Politiques 3, Conclusion, début 1]', []]);
  r = twice(plan(), doc(), over(), undefined, id => id === 'c3');
  assert.deepEqual([show(r.plan), r.says], ['Introduction 3 | Revue [Auteurs 4, Politiques 3] | Résultats [Chiffres 5, Paroles 2] | Conclusion 1', []]);
  // Un chapitre coupé en deux, en trois : les neufs entrent au plan, dans l'ordre, avec leurs sections ; leur texte d'ouverture va à la première
  const whole = () => planOf('Introduction=3', ['Terrain et méthode', 'Quartier=3/5', 'Personnes=2/5', 'Entretiens=4/9', 'Limites=1/2'], 'Conclusion=1');
  const one = () => docOf('Introduction=3', ['Terrain et méthode', 'Quartier=3', 'Personnes=2', 'Entretiens=4', 'Limites=1'], 'Conclusion=1');
  r = twice(whole(), one(), docOf('Introduction=3', ['Terrain et méthode', 'Quartier=3', 'Personnes=2'], ['Méthode=2', 'Entretiens=4', 'Limites=1'], 'Conclusion=1'));
  assert.deepEqual([show(r.plan), goals(r.plan), r.says, r.out.added.map(x => [x.title, !!x.split])], ['Introduction 3 | Terrain et méthode [Quartier 3, Personnes 2] | Méthode [Entretiens 6, Limites 1] | Conclusion 1', '10 5+5 9+2 10', ['Entretiens > Méthode', 'Limites > Méthode'], [['Méthode', true]]]);
  r = twice(whole(), one(), docOf('Introduction=3', ['Terrain et méthode', 'Quartier=3', 'Personnes=2'], ['Méthode', 'Entretiens=4', 'Grille=1'], ['Bilan', 'Limites=1'], 'Conclusion=1'));
  assert.equal(show(r.plan), 'Introduction 3 | Terrain et méthode [Quartier 3, Personnes 2] | Méthode [Entretiens 4, Grille 1] | Bilan [Limites 1] | Conclusion 1');
  // Deux chapitres échangent leur seule section ; un chapitre perd la sienne, et n'a plus que son texte d'ouverture
  r = twice(planOf(['Un', 'Alpha=4/9'], ['Deux', 'Bêta=3/7']), docOf(['Un', 'Alpha=4'], ['Deux', 'Bêta=3']), docOf(['Un', 'Bêta=3'], ['Deux', 'Alpha=4']));
  assert.deepEqual([show(r.plan), goals(r.plan)], ['Un [Bêta 3] | Deux [Alpha 4]', '7 9']);
  r = twice(planOf(['Un', 'Alpha=6/9'], ['Deux', 'Bêta=3/7']), docOf(['Un=2', 'Alpha=4'], ['Deux', 'Bêta=3']), docOf('Un=2', ['Deux', 'Bêta=3', 'Alpha=4']));
  assert.deepEqual([show(r.plan), goals(r.plan), written(r.plan)], ['Un 2 | Deux [Bêta 3, Alpha 4]', '0 7+9', 9]);
  // Elle y revient (un titre effacé, puis remis) : le plan est comme avant
  r = twice(r.plan, docOf('Un=2', ['Deux', 'Bêta=3', 'Alpha=4']), docOf(['Un=2', 'Alpha=4'], ['Deux', 'Bêta=3']));
  assert.deepEqual([show(r.plan), goals(r.plan), r.out.added, r.out.gone], ['Un [Alpha 6] | Deux [Bêta 3]', '9 7', [], []]);
  // Le plan ne découpe pas ce chapitre : ses pages sont les siennes, et la section garde sa place
  r = twice(planOf(['Revue', 'Auteurs=4', 'Politiques=3'], 'Résultats=5'), docOf(['Revue', 'Auteurs=4', 'Politiques=3'], 'Résultats=5'), docOf(['Revue', 'Auteurs=4'], ['Résultats=5', 'Politiques=3']));
  assert.deepEqual([show(r.plan), r.says], ['Revue [Auteurs 4, Politiques 3] | Résultats 5', []]);
}
// ── Le texte placé avant la première section d'un chapitre ─────────────────
{
  // Il est compté avec la première section, comme on le lit
  let r = read(planOf('Introduction=2', ['Méthode', 'Terrain=4', 'Entretiens=2']), docOf('Introduction=2', ['Méthode=3', 'Terrain=4', 'Entretiens=2']));
  assert.equal(show(r.plan), 'Introduction 2 | Méthode [Terrain 7, Entretiens 2]');
  // Le chapitre n'était pas découpé, il a maintenant une section, et le plan la range déjà ailleurs : son texte à lui ne se perd pas
  r = read(planOf('Introduction=2', 'Méthode=3', 'Terrain=4'), docOf('Introduction=2', ['Méthode=3', 'Terrain=4']));
  assert.deepEqual([show(r.plan), r.out.added, r.out.gone], ['Introduction 2 | Méthode 3 | Terrain 4', [], []]);
  // Un chapitre passé sous un autre dans le document : au plan, chacun garde ses pages
  r = read(planOf('Méthode=3', 'Résultats=5', 'Entretiens=2'), docOf('Résultats=5', ['Entretiens=2', 'Méthode=3']));
  assert.deepEqual([show(r.plan), r.out.added, r.out.gone], ['Méthode 3 | Résultats 5 | Entretiens 2', [], []]);
  // Un chapitre de plus, dont la seule section est déjà au plan : il y entre s'il a du texte à lui, pas pour un titre
  r = read(planOf('Introduction=2', 'Terrain=4'), docOf('Introduction=2', ['Enquête=3', 'Terrain=4']));
  assert.deepEqual([show(r.plan), names(r.out.added)], ['Introduction 2 | Enquête 3 | Terrain 4', ['Enquête']]);
  r = read(planOf('Introduction=2', 'Terrain=4'), docOf('Introduction=2', ['Enquête=0', 'Terrain=4']));
  assert.deepEqual([show(r.plan), r.out.added], ['Introduction 2 | Terrain 4', []]);
}
// ── « Méthode, début » : un chapitre d'un seul tenant dans le document, découpé dans la fenêtre du plan ──
{
  const doc = () => docOf('Introduction=2', 'Méthode=3', 'Terrain=4', 'Résultats=5');
  const cut = () => { const p = planOf('Introduction=2', 'Méthode=3', 'Terrain=4', 'Résultats=5'); assert.ok(Plan.toSub(p, 'c3', 'c2', newId).ok); return p; };
  const start = p => p.flatMap(c => [c, ...c.subsections]).find(x => x.title === 'Méthode, début');
  let r = read(cut(), doc());
  assert.deepEqual([show(r.plan), r.out.added, r.out.gone], ['Introduction 2 | Méthode [Méthode, début 3, Terrain 4] | Résultats 5', [], []]);
  // Ce morceau devient un chapitre, ou change de chapitre : il emporte ses pages, et le document le retrouve, cette fois et les suivantes
  for (const after of [false, true]) {
    let p = cut();
    if (after) read(p, doc());
    assert.ok(Plan.toChapter(p, start(p).id).ok);
    for (let i = 0; i < 3; i++) { r = read(p, doc()); assert.deepEqual([show(r.plan), r.out.added, r.out.gone], ['Introduction 2 | Méthode [Terrain 4] | Méthode, début 3 | Résultats 5', [], []]); }
    p = cut();
    if (after) read(p, doc());
    assert.ok(Plan.placeSub(p, start(p).id, 'c4', 0, newId).ok);
    for (let i = 0; i < 3; i++) { r = read(p, doc()); assert.deepEqual([show(r.plan), r.out.added, r.out.gone], ['Introduction 2 | Méthode [Terrain 4] | Résultats [Méthode, début 3, Résultats, début 5]', [], []]); }
  }
  // Découpé en deux, ou sa première sous-partie ajoutée, puis rangée ailleurs avant toute lecture : jamais comptée deux fois
  const p = planOf('Introduction=2', 'Méthode=3', 'Résultats=5');
  assert.ok(Plan.split(p, 'c2', ['Cadre', 'Outils'], newId, [1]).ok);
  assert.ok(Plan.toChapter(p, p[1].subsections[1].id).ok);
  assert.equal(written(read(p, docOf('Introduction=2', 'Méthode=3', 'Résultats=5')).plan), 10);
}
// ── Retirée du plan, tenue à la main, une autre version du même texte ───────
{
  // Retirée du plan par la personne (shy) : ni son texte ni sa place ne la ramènent sur une autre partie ; son titre, oui
  let rows = docOf('Introduction=3', 'Un=8', 'Annexe technique=4');
  rows[2].shy = true;
  let r = read(planOf('Introduction=3', 'Un=8', '~Ailleurs=0'), rows);
  assert.equal(rows[2].map, '');
  rows = docOf('Introduction=3', 'Un=8', 'Carnet=4');
  rows[2].shy = true;
  r = read(planOf('Introduction=3', 'Un=8', '~Carnet=0'), rows);
  assert.deepEqual([show(r.plan), rows[2].map], ['Introduction 3 | Un 8 | Carnet 4', 'c3']);
  // Décochée à une lecture d'avant (apart) : la personne la tient à la main, ses pages restent, le lien s'en va
  r = read(planOf('Introduction=3', 'Un=8'), docOf('Introduction=3', '!Un=8'), { apart: new Set(['c2']) });
  assert.deepEqual([show(r.plan), r.out.gone, r.plan[1].docFile, r.plan[1].docKey], ['Introduction 3 | Un 8', [], undefined, undefined]);
  // « memoire envoi.docx » : les parties de « memoire.docx » sont aussi les siennes, même sous un titre changé
  const other = planOf('Introduction=3', 'Un=8', 'Deux=5').map(c => ({ ...c, docFile: 'memoire envoi.docx' }));
  r = read(JSON.parse(JSON.stringify(other)), docOf('Introduction=3', 'Un, repris=9', 'Deux=5'), { twins: new Set(['memoire envoi.docx']) });
  assert.deepEqual([show(r.plan), r.out.added, r.plan.map(c => c.docFile)], ['Introduction 3 | Un, repris 9 | Deux 5', [], [F, F, F]]);
  // Il la remplace (over) : le chapitre qu'elle seule avait gardé, sous son ancien titre, ne compte plus une seconde fois
  const twice = [...planOf('Introduction=3', 'Un=8'), ...planOf('Ancien titre=5').map(c => ({ ...c, id: 'c9', docFile: 'memoire v1.docx' }))];
  const v1 = new Set(['memoire v1.docx']);
  r = read(JSON.parse(JSON.stringify(twice)), docOf('Introduction=3', 'Un=9'), { twins: v1, over: v1 });
  assert.deepEqual([show(r.plan), names(r.out.gone), r.plan[2].docFile], ['Introduction 3 | Un 9 | Ancien titre 0', ['Ancien titre'], undefined]);
  r = read(JSON.parse(JSON.stringify(twice)), docOf('Introduction=3', 'Un=9'), { twins: v1 });
  assert.deepEqual([show(r.plan), r.out.gone], ['Introduction 3 | Un 9 | Ancien titre 5', []], 'encore suivie à côté : ses pages restent');
}
// ── Ce qu'une partie du document était à la lecture d'avant, sans passer par le plan ──
{
  const at = (...l) => l.map(([title, up = '']) => ({ title, up }));
  const old = at(['Introduction'], ['Méthode'], ['Terrain', 'Méthode'], ['Bilan', 'Méthode'], ['Analyse'], ['Bilan', 'Analyse']);
  const say = (now, like) => { const out = recall(old, now, like); return now.map(x => { const y = out.get(x); return y ? `${old.indexOf(y.o)} ${y.how}` : '-'; }); };
  assert.deepEqual(say(at(['Introduction'], ['Méthode'], ['Terrain', 'Méthode'], ['Bilan', 'Méthode'], ['Analyse'], ['Bilan', 'Analyse'])), ['0 same', '1 same', '2 same', '3 same', '4 same', '5 same']);
  // Passée dans un autre chapitre, sous le même titre ; un titre qui revient partout ne dit rien
  assert.deepEqual(say(at(['Introduction'], ['Méthode'], ['Analyse'], ['Terrain', 'Analyse'], ['Bilan', 'Introduction'])), ['0 same', '1 same', '4 same', '2 title', '-']);
  // Sous un autre titre : seul son texte la reconnaît
  const now = at(['Introduction'], ['Méthode'], ['Enquêter', 'Méthode']);
  assert.deepEqual(say(now), ['0 same', '1 same', '-']);
  assert.deepEqual(say(now, (o, x) => ({ kept: o.title === 'Terrain' && x.title === 'Enquêter' ? 0.9 : 0, from: 0, same: o.title === 'Terrain' && x.title === 'Enquêter' ? 400 : 0 })), ['0 same', '1 same', '2 text']);
}
// ── Laissée de côté, notée à la main, plusieurs documents ──────────────────
{
  let r = read(planOf('Introduction=3', 'Un=8', '~Carnet=6'), docOf('!Sommaire=2', 'Introduction=3', 'Un=8', '!Bibliographie=4'));
  assert.deepEqual([show(r.plan), r.out.added, r.out.gone], ['Introduction 3 | Un 8 | Carnet 6', [], []], 'ce qui est noté à la main reste');
  r = read(planOf('Introduction=3', 'Un=8', '~Carnet=6'), docOf('Introduction=3', 'Un=8'), { whole: true });
  assert.deepEqual([show(r.plan), r.out.cleared, r.out.absent], ['Introduction 3 | Un 8 | Carnet 0', [{ id: 'c3', title: 'Carnet', pages: 6 }], [{ id: 'c3', title: 'Carnet' }]], 'ce document est tout le texte');
  const two = planOf('Introduction=3', 'Un=8');
  two.push({ ...part('Annexes=7', 'c3'), docFile: 'annexes.docx', expanded: true, subsections: [] });
  r = read(JSON.parse(JSON.stringify(two)), docOf('Introduction=3', 'Un=9'));
  assert.deepEqual([show(r.plan), r.out.gone, r.out.absent], ['Introduction 3 | Un 9 | Annexes 7', [], []], 'un autre document garde ses pages');
  r = read(JSON.parse(JSON.stringify(two)), docOf('Introduction=3', 'Un=9'), { whole: true, but: new Set(['annexes.docx']) });
  assert.deepEqual([show(r.plan), r.out.cleared, r.out.absent], ['Introduction 3 | Un 9 | Annexes 7', [], []], 'même quand celui-ci est tout le texte, si cet autre porte son chapitre');
  r = read(JSON.parse(JSON.stringify(two)), docOf('Introduction=3', 'Un=9'), { whole: true });
  assert.deepEqual([show(r.plan), names(r.out.cleared), r.plan[2].docFile], ['Introduction 3 | Un 9 | Annexes 0', ['Annexes'], undefined], 'il prend la place du précédent');
  // Laissée de côté alors qu'elle était suivie : ses pages ne comptent plus, le plan la garde
  r = read(planOf('Introduction=3', 'Un=8'), docOf('Introduction=3', '!Un=8'));
  assert.deepEqual([show(r.plan), names(r.out.gone)], ['Introduction 3 | Un 0', ['Un']]);
  // Choisie à la main, dans l'aperçu
  const chosen = docOf('Introduction=3', 'Alpha=5');
  chosen[1].map = 'c3'; chosen[1].set = true;
  r = read(planOf('Introduction=3', 'Un=8', '~Trois=0'), chosen);
  assert.deepEqual([show(r.plan), names(r.out.gone), r.plan[2].docKey], ['Introduction 3 | Un 0 | Trois 5', ['Un'], 'alpha']);
  // « Une partie de plus », choisie à la main : rien ne la rattache
  const more = docOf('Introduction=3', 'Alpha=5');
  more[1].set = true;
  r = read(planOf('Introduction=3', 'Un=8'), more);
  assert.deepEqual([show(r.plan), names(r.out.added), names(r.out.gone)], ['Introduction 3 | Alpha 5 | Un 0', ['Alpha'], ['Un']]);
}
// ── Le même titre dans plusieurs chapitres ─────────────────────────────────
{
  // « Introduction » de chaque chapitre : celle d'un chapitre ne prend jamais la place de celle d'un autre
  let r = read(planOf(['Un', 'Introduction=1', 'Corps=4'], ['Deux', 'Corps=5']), docOf(['Un', 'Préambule=1', 'Corps=4'], ['Deux', 'Introduction=2', 'Corps=5'], ['Trois', 'Introduction=1', 'Corps=3']));
  assert.equal(show(r.plan), 'Un [Préambule 1, Corps 4] | Deux [Introduction 2, Corps 5] | Trois [Introduction 1, Corps 3]');
  assert.deepEqual(names(r.out.renamed), ['Introduction > Préambule']);
}
{
  // Une thèse sur articles : « Introduction », « Méthode », « Résultats » reviennent, au même niveau
  const paper = (a, b) => docOf('Synthèse=5', ...a, ...b, 'Conclusion=2');
  const one = ['Introduction=3', 'Méthode=4', 'Résultats=6'], two = ['Introduction=1', 'Méthode=2', 'Résultats=3'];
  let r = read([], paper(one, two));
  const ids = r.plan.map(c => c.id);
  r = read(r.plan, paper(['Introduction=3', 'Méthode=4', 'Résultats=7'], two));
  assert.deepEqual([show(r.plan), r.plan.map(c => c.id)], ['Synthèse 5 | Introduction 3 | Méthode 4 | Résultats 7 | Introduction 1 | Méthode 2 | Résultats 3 | Conclusion 2', ids]);
  // Un article de plus, devant : le texte dit lequel est lequel
  const first = ['Introduction=2', 'Méthode=2', 'Résultats=2'];
  const rows = docOf('Synthèse=5', ...first, ...one, ...two, 'Conclusion=2');
  const was = r.plan.map(c => c.id);
  const like = (p, x) => { const i = was.indexOf(p.id), j = rows.indexOf(x); const hit = i > 0 && j - 3 === i; return { kept: hit ? 1 : 0, from: hit ? 1 : 0, same: hit ? 900 : 0, words: 900, now: 900 }; };
  r = read(r.plan, rows, { like });
  assert.equal(show(r.plan), 'Synthèse 5 | Introduction 2 | Méthode 2 | Résultats 2 | Introduction 3 | Méthode 4 | Résultats 6 | Introduction 1 | Méthode 2 | Résultats 3 | Conclusion 2');
  assert.deepEqual([r.plan.filter(c => was.includes(c.id)).length, names(r.out.added)], [8, ['Introduction', 'Méthode', 'Résultats']]);
  // Un titre changé qui devient le même qu'un autre : chacun garde sa partie, d'après ses voisines
  r = read(planOf('Sources orales=0', 'Enquête=2', 'Terrain=2', 'Sources écrites=6'), docOf('Sources écrites=0', 'Enquête=2', 'Terrain=2', 'Sources écrites=6'));
  assert.deepEqual([show(r.plan), names(r.out.renamed), r.out.added], ['Sources écrites 0 | Enquête 2 | Terrain 2 | Sources écrites 6', ['Sources orales > Sources écrites'], []]);
}
// ── Le plan refait d'après le document ─────────────────────────────────────
{
  const redo = (plan, rows, opts = {}) => { pairUp(plan, rows, { file: F, flat: true, ...opts }); const out = rebuild(plan, rows, { file: F, newId, ...opts }); return { plan: out.chapters, out }; };
  // Un plan tout neuf
  let r = redo([], docOf('!Sommaire=1', 'Introduction=3/6', ['Méthode', 'Terrain=4/8', 'Entretiens=2/5']));
  assert.equal(show(r.plan), 'Introduction 3 | Méthode [Terrain 4, Entretiens 2]');
  assert.deepEqual([r.plan[0].targetPages, r.plan[1].subsections.map(s => s.targetPages), r.plan[1].docFile, r.out.added.length], [6, [8, 5], F, 4]);
  // Un autre découpage : les titres de niveau 2 deviennent les chapitres, et chacun reste le même
  const plan = planOf(['Première partie', 'Terrain=4', 'Entretiens=2'], ['Seconde partie', 'Analyse=5', 'Discussion=1']);
  plan[0].subsections[1].title = 'Mes entretiens';
  r = redo(plan, docOf(['Terrain', 'Lieux=3', 'Gens=1'], 'Entretiens=2', 'Analyse=5', 'Discussion=1'));
  assert.equal(show(r.plan), 'Terrain [Lieux 3, Gens 1] | Mes entretiens 2 | Analyse 5 | Discussion 1');
  assert.deepEqual([r.plan.map(c => c.id), names(r.out.absent)], [['s1', 's2', 's3', 's4'], ['Première partie', 'Seconde partie']]);
  // L'inverse, avec une relecture en cours, et un texte dans l'éditeur que le document n'a pas
  const back = planOf('Terrain=4', 'Entretiens=2', '~Journal de terrain=3');
  back[0].review = 'sent';
  r = redo(back, docOf(['Terrain', 'Lieux=3', 'Gens=1'], ['Recueil', 'Entretiens=2']), { spare: id => id === 'c3' });
  assert.equal(show(r.plan), 'Terrain [Lieux 3, Gens 1] | Recueil [Entretiens 2] | Journal de terrain 3');
  assert.deepEqual([r.plan[0].review, r.plan[1].subsections[0].id, r.out.absent], ['sent', 'c2', []]);
  // Un chapitre fait à la main, que le document vide de ses sous-parties : il s'en va, sauf s'il a son texte dans l'éditeur
  const hand = () => { const p = planOf(['~Première partie', 'Terrain=4', 'Entretiens=2'], '~Annexes=1'); p[0].writtenPages = 9; return p; };
  const all = docOf('Terrain=4', 'Entretiens=2');
  r = redo(hand(), all, { spare: id => /^c/.test(id) });
  assert.equal(show(r.plan), 'Terrain 4 | Entretiens 2 | Annexes 1');
  assert.deepEqual(names(r.out.absent), ['Première partie']);
  r = redo(hand(), all, { spare: id => /^c/.test(id), text: id => id === 'c1' });
  assert.equal(show(r.plan), 'Terrain 4 | Entretiens 2 | Première partie 0 | Annexes 1');
  assert.equal(written(r.plan), 7);
}
// Un plan refait d'après le document : ce qui a été dit de chaque partie reconnue la suit
{
  const node = (title, map = '', kids = []) => ({ title, map, include: true, words: 900, pages: 3, ownPages: kids.length ? 0 : 3, ownWords: kids.length ? 0 : 900, target: 5, segs: [], children: kids });
  const part = (id, title, more = {}, subs = []) => ({ id, title, targetPages: 5, writtenPages: 1, expanded: true, subsections: subs, ...more });
  const plan = [
    part('a', 'Introduction', { who: ['lea'], due: '2027-01-08', review: 'ok', reviewDate: '2026-12-20', reviewBy: 'hugo' }),
    part('b', 'Enquête', {}, [{ id: 'b1', title: 'Terrain', targetPages: 3, writtenPages: 1, who: ['hugo'], ex: ['z'] }, { id: 'b2', title: 'Méthode', targetPages: 3, writtenPages: 0, who: ['ines', 'hugo'] }]),
    part('c', 'Bilan', { who: ['ines'], due: '2027-01-12' }),
  ];
  const rows = [node('Introduction', 'a'), node('Enquête', 'b'), node('Bilan', 'c', [node('Un', ''), node('Deux', '')]), node('Annexes', '')];
  let n = 0;
  const out = rebuild(plan, rows, { file: 'g_x', newId: () => `n${++n}` });
  const at = id => out.chapters.flatMap(c => [c, ...c.subsections]).find(x => x.id === id);
  assert.deepEqual([at('a').who, at('a').due, at('a').review, at('a').reviewDate, at('a').reviewBy], [['lea'], '2027-01-08', 'ok', '2026-12-20', 'hugo']);
  assert.deepEqual(at('b').who, ['hugo', 'ines'], 'un chapitre qui n\'est plus découpé : les personnes de ses morceaux');
  assert.deepEqual([at('c').who, at('c').due], [['ines'], '2027-01-12'], 'un chapitre découpé garde qui s\'en charge');
  assert.ok(at('c').subsections.every(s => !s.who));
  assert.ok(out.chapters.filter(c => c.title === 'Annexes').every(c => !('who' in c) && !('due' in c)));
}
// Même quand le document range une partie ailleurs : ce que son chapitre disait d'elle l'y suit, et rien de ce qu'on dit des autres ne lui vient
{
  const node = (title, map = '', kids = []) => ({ title, map, include: true, words: 900, pages: 3, ownPages: kids.length ? 0 : 3, ownWords: kids.length ? 0 : 900, target: 5, segs: [], children: kids });
  const sub = (id, title, more = {}) => ({ id, title, targetPages: 3, writtenPages: 1, ...more });
  const part = (id, title, more = {}, subs = []) => ({ id, title, targetPages: 5, writtenPages: 1, expanded: true, subsections: subs, ...more });
  const read = by => ({ review: 'ok', reviewDate: '2026-12-20', reviewBy: by });
  const plan = () => [
    part('a', 'Cadre', { who: ['lea'], due: '2027-01-08', ...read('hugo') }, [sub('a1', 'Notions'), sub('a2', 'Lois')]),
    part('b', 'Enquête', { who: ['hugo'] }, [sub('b1', 'Terrain'), sub('b2', 'Récits', { who: ['ines'], due: '2027-01-05' })]),
    part('d', 'Annexes', {}, [sub('d1', 'Guide'), sub('d2', 'Photos')]),
  ];
  const redo = rows => {
    let n = 0;
    const old = plan(), kept = JSON.stringify(old);
    const { chapters } = rebuild(old, rows, { file: 'g_x', newId: () => `n${++n}` });
    assert.equal(JSON.stringify(old), kept, 'le plan d\'avant ne change pas');
    // Ce que l'écran en dit : ce que la partie porte, sinon ce que son chapitre dit pour elle
    const says = {};
    for (const ch of chapters) for (const x of ch.subsections.length ? ch.subsections : [ch]) says[x.title] = [(x.who || ch.who || []).join('+'), x.due || ch.due || '', x.review || ch.review || ''].join(' ').trim();
    return { chapters, says };
  };
  const LEA = 'lea 2027-01-08 ok';
  // « Lois » passe dans « Enquête », « Guide » dans « Cadre », et « Notions » reste
  let r = redo([node('Cadre', 'a', [node('Notions', 'a1'), node('Guide', 'd1')]), node('Enquête', 'b', [node('Terrain', 'b1'), node('Lois', 'a2'), node('Récits', 'b2')]), node('Annexes', 'd', [node('Photos', 'd2')])]);
  assert.deepEqual(r.says, { Notions: LEA, Guide: '', Terrain: 'hugo', Lois: LEA, Récits: 'ines 2027-01-05', Photos: '' });
  // Une section de plus : à qui s'en charge déjà, pour la même date, et à écrire, même quand tout le reste est relu
  r = redo([node('Cadre', 'a', [node('Notions', 'a1'), node('Débats'), node('Lois', 'a2')]), node('Enquête', 'b', [node('Terrain', 'b1'), node('Récits', 'b2'), node('Mesures')]), node('Annexes', 'd', [node('Guide', 'd1'), node('Photos', 'd2')])]);
  assert.deepEqual(r.says, { Notions: LEA, Débats: 'lea 2027-01-08', Lois: LEA, Terrain: 'hugo', Récits: 'ines 2027-01-05', Mesures: '', Guide: '', Photos: '' });
  assert.deepEqual(r.chapters[0].subsections.map(s => s.title), ['Notions', 'Débats', 'Lois'], 'dans l\'ordre du document');
  // Une sous-partie devient un chapitre ; un chapitre devient une sous-partie ; un chapitre n'est plus découpé
  r = redo([node('Lois', 'a2'), node('Cadre', 'a'), node('Terrain', 'b1', [node('Lieux'), node('Gens')]), node('Annexes', 'd', [node('Enquête', 'b'), node('Guide', 'd1')])]);
  assert.deepEqual(r.says, { Lois: LEA, Cadre: LEA, Lieux: 'hugo', Gens: 'hugo', Enquête: 'hugo', Guide: '' });
  // La même chose quand le plan n'est pas refait : une section de plus rejoint les autres sans passer pour relue
  const now = plan();
  let k = 0;
  carry(now, [node('Cadre', 'a', [node('Notions', 'a1'), node('Débats'), node('Lois', 'a2')])], { file: 'g_x', newId: () => `k${++k}` });
  const [cadre] = now;
  assert.deepEqual(cadre.subsections.map(s => [s.title, (s.who || cadre.who).join(), s.due || cadre.due, s.review || cadre.review || '']), [['Notions', 'lea', '2027-01-08', 'ok'], ['Débats', 'lea', '2027-01-08', ''], ['Lois', 'lea', '2027-01-08', 'ok']]);
  // Réunis, ses morceaux ont les personnes de chacun, la plus proche des dates, et ne sont écrits que s'ils l'étaient tous
  r = redo([node('Cadre', 'a'), node('Enquête', 'b'), node('Annexes', 'd')]);
  assert.deepEqual(r.says, { Cadre: LEA, Enquête: 'hugo+ines 2027-01-05', Annexes: '' });
}
console.log('parties.js : chaque partie du document retrouve la sienne OK');

// ── Au hasard : quoi qu'on change des deux côtés, jamais une page de trop ni de moins ──
{
  let seed = 7;
  const rnd = k => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k; };
  const WORDS = ['Terrain', 'Corpus', 'Débats', 'Méthode', 'Enquête', 'Archives', 'Récits', 'Mesures', 'Limites', 'Portraits', 'Sources orales', 'Cadre', 'Usages', 'Formes', 'Lieux'];
  const title = () => `${WORDS[rnd(WORDS.length)]} ${WORDS[rnd(WORDS.length)].toLowerCase()} ${rnd(90)}`;
  // Les pages du document : chaque partie suivie, avec le texte que les chapitres ont avant leur première section
  const sumOf = rows => rows.filter(r => r.include).flatMap(r => [r, ...r.children.filter(c => c.include)]).reduce((s, x) => s + Math.round(x.pages), 0);
  let travels = 0;
  for (let run = 0; run < 1500; run++) {
    const rows = Array.from({ length: 1 + rnd(6) }, () => ({ ...node(`${title()}=${rnd(12)}`), children: Array.from({ length: rnd(3) ? 0 : 1 + rnd(4) }, () => node(`${title()}=${rnd(8)}`)) }));
    const plan = [];
    read(plan, rows);
    assert.equal(written(plan), sumOf(rows), `première lecture, tirage ${run}`);
    for (let step = 0; step < 5; step++) {
      // La personne range son plan
      if (rnd(3) === 0 && plan.length > 1) { const [c] = plan.splice(rnd(plan.length), 1); plan.splice(rnd(plan.length + 1), 0, c); }
      const cut = plan.filter(c => c.subsections.length > 1);
      if (rnd(4) === 0 && cut.length) { const c = cut[rnd(cut.length)]; const [s] = c.subsections.splice(rnd(c.subsections.length), 1); if (rnd(2)) plan.push({ ...s, expanded: true, subsections: [] }); else (plan.find(x => x !== c && x.subsections.length) || c).subsections.push(s); }
      if (rnd(5) === 0) { const c = plan[rnd(plan.length)]; c.title = `Mon titre ${rnd(99)}`; }
      // … et le découpe dans la fenêtre du plan : ses pages ne changent pas de total
      if (rnd(3) === 0) {
        const had = written(plan), all = plan.flatMap(c => [c, ...c.subsections]), x = all[rnd(all.length)], to = plan[rnd(plan.length)];
        const [act, arg] = [['toSub', to.id], ['toChapter'], ['placeSub', to.id], ['split', ['Un', 'Deux', 'Trois'].slice(rnd(2))], ['add']][rnd(5)];
        if (act === 'add') Plan.add(plan, { id: newId(), title: title(), target: 5 }, { in: to.id });
        else if (act === 'placeSub') Plan.placeSub(plan, x.id, arg, rnd(3), newId);
        else if (act === 'split') Plan.split(plan, x.id, arg, newId, [rnd(4)]);
        else if (act === 'toSub') Plan.toSub(plan, x.id, arg, newId);
        else Plan.toChapter(plan, x.id);
        assert.ok(Math.abs(written(plan) - had) < 0.01, `${act} : ${had} pages avant, ${written(plan)} après`);
      }
      // Le document change ; une section y change de chapitre, un chapitre s'y coupe en deux
      const past = new Map(asRead(rows).map(o => [o.n, { o }]));
      const full = rows.filter(r => r.children.length);
      if (!rnd(3) && full.length) { const r = full[rnd(full.length)], [c] = r.children.splice(rnd(r.children.length), 1), to = rows[rnd(rows.length)].children; to.splice(rnd(to.length + 1), 0, c); }
      if (!rnd(4) && full.length) { const r = full[rnd(full.length)]; rows.splice(rows.indexOf(r) + 1, 0, { ...node(`${title()}=${rnd(6)}`), children: r.children.splice(rnd(r.children.length + 1)) }); }
      for (const r of rows) for (const x of [r, ...r.children]) { x.map = ''; if (!rnd(6)) x.title = title(); if (!rnd(3)) { x.pages = rnd(14); x.pg = x.pages; } x.include = rnd(12) > 0; }
      if (!rnd(3)) rows.splice(rnd(rows.length + 1), 0, { ...node(`${title()}=${rnd(12)}`), children: [] });
      if (!rnd(5) && rows.length > 1) rows.splice(rnd(rows.length), 1);
      if (!rnd(4)) { const r = rows[rnd(rows.length)]; r.children.splice(rnd(r.children.length + 1), 0, node(`${title()}=${rnd(6)}`)); }
      if (!rnd(6)) { const r = rows[rnd(rows.length)]; if (r.children.length) r.children.splice(rnd(r.children.length), 1); }
      const before = JSON.stringify(plan), aims = new Map(plan.flatMap(c => c.subsections.map(s => [s.id, s.targetPages])));
      const { out } = read(plan, rows, { past });
      const where = `tirage ${run}, étape ${step}\n${before}\n${JSON.stringify(rows.map(r => [r.title, r.include, r.pg, r.children.map(c => [c.title, c.include, c.pg])]))}\n${show(plan)}`;
      assert.equal(written(plan), sumOf(rows), where);
      const ids = plan.flatMap(c => [c.id, ...c.subsections.map(s => s.id)]);
      assert.equal(new Set(ids).size, ids.length, `deux fois la même partie, ${where}`);
      assert.ok(plan.every(c => c.title && [c, ...c.subsections].every(p => p.writtenPages >= 0 && p.targetPages >= 0)), where);
      for (const x of out.moved) {
        const { ch, ss } = Plan.find(plan, x.id);
        assert.deepEqual([ch.id, ss.targetPages, ch.writtenPages], [x.to, aims.get(x.id), 0], `passée d'un chapitre à l'autre avec ses pages prévues, ${where}`);
        travels++;
      }
      // Relire le même document ne change rien
      const still = JSON.stringify(plan);
      const again = read(plan, rows.map(r => ({ ...r, map: '', children: r.children.map(c => ({ ...c, map: '' })) }))).out;
      assert.deepEqual([JSON.stringify(plan), again.renamed, again.added, again.gone], [still, [], [], []], `relu, ${where}`);
      assert.ok(out.renamed.length + out.added.length >= 0);
    }
  }
  assert.ok(travels > 300, `${travels} sections ont changé de chapitre`);
}
// ── Le texte placé juste sous le titre d'une grande partie : au plan, ce n'est que son introduction ────────────────────────────────
{
  const doc = title => { const d = docOf('Introduction=3', `${title}=1`, 'Chapitre 3 : Les câbles=5'); d[1].label = `${title}, introduction`; return d; };
  const now = 'Introduction 3 | PARTIE II. Le tablier, introduction 1 | Chapitre 3 : Les câbles 5';
  const r = read([], doc('PARTIE II. Le tablier'));
  assert.equal(show(r.plan), now);
  assert.equal(r.plan[1].docKey, normalizeTitle('PARTIE II. Le tablier'), 'reliée sous le titre que le document lui donne');
  assert.equal(show(rebuild([], doc('PARTIE II. Le tablier'), { file: F, newId }).chapters), now, 'pareil quand le plan se fait d\'après le document');
  // La lecture suivante la reconnaît, et suit un titre qui change ; que cet appareil se souvienne ou non de celui d'avant
  const again = read(r.plan, doc('PARTIE II. Le tablier')).out;
  assert.deepEqual([show(r.plan), again.renamed, again.added, again.gone], [now, [], [], []]);
  for (const seen of [null, new Map([[r.plan[1].id, 'PARTIE II. Le tablier']])]) {
    const next = read(structuredClone(r.plan), doc('PARTIE II. Le pont'), { seen });
    assert.equal(show(next.plan), 'Introduction 3 | PARTIE II. Le pont, introduction 1 | Chapitre 3 : Les câbles 5');
    assert.deepEqual(names(next.out.renamed), ['PARTIE II. Le tablier, introduction > PARTIE II. Le pont, introduction']);
  }
  // Un plan d'avant garde le nom qu'il lui avait donné ; un nom choisi par la personne aussi, même si le document change le sien
  const old = read(planOf('Introduction=3', 'PARTIE II. Le tablier=1', 'Chapitre 3 : Les câbles=5'), doc('PARTIE II. Le tablier'));
  assert.equal(show(old.plan), 'Introduction 3 | PARTIE II. Le tablier 1 | Chapitre 3 : Les câbles 5');
  const mine = structuredClone(r.plan);
  mine[1].title = 'Ouverture';
  assert.equal(read(mine, doc('PARTIE II. Le pont')).plan[1].title, 'Ouverture');
}
// ── Presque tous les titres changés d'un coup, et rien pour comparer les textes (un autre appareil, une autre personne du groupe) ──
{
  const plan = () => planOf('Introduction=2', 'Contexte=3', 'Enquête=4', 'Propositions=1', 'Conclusion=1');
  const r = read(plan(), docOf('Préambule=1', 'Une partie de plus=4', 'Analyse=3', 'Discussion=2'));
  assert.ok(r.rows.filter(n => n.guess).length >= 2, 'on suppose, et on le dit : l\'application demandera');
  // Autant de titres nouveaux que de titres disparus : ils se suivent dans l'ordre, sans hésiter
  const same = read(plan(), docOf('Introduction=2', 'Le contexte général du quartier=3', 'Notre terrain=4', 'Propositions=1', 'Conclusion=1'));
  assert.ok(same.rows.every(n => !n.guess));
  // Le texte départage : plus rien à supposer
  const texts = { Préambule: 'c1', 'Une partie de plus': 'c3', Analyse: 'c2', Discussion: 'c4' };
  const like = (p, n) => (texts[n.title] === p.id ? { kept: 0.9, from: 0.9, same: 400, words: 500, now: 500 } : { kept: 0, from: 0, same: 0, words: 500, now: 500 });
  const sure = read(plan(), docOf('Préambule=2', 'Une partie de plus=4', 'Analyse=3', 'Discussion=1'), { like });
  assert.deepEqual(sure.rows.map(n => [n.map, n.how, n.guess]), [['c1', 'text', false], ['c3', 'text', false], ['c2', 'text', false], ['c4', 'text', false]]);
}

console.log('parties.js : au hasard, jamais une page comptée deux fois OK');
