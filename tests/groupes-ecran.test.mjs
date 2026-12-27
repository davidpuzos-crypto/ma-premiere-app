// L'écran d'un groupe (groupes.js) : la carte du jour, le bout des lignes du plan, la fiche d'une partie, le rythme, les nouvelles,
// l'invitation, la copie qu'on garde en partant. Chaque phrase se lit ici comme elle s'affiche. Aucune donnée réelle, ni base, ni page.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as G from '../groupes.js';
import * as Plan from '../plan.js';
import * as Core from '../core.js';
import * as Chrono from '../chrono.js';
import { isGroupId } from '../partage.js';
import { WORK_TYPES, wordsFor, teamWords } from '../work.js';
import { typo } from '../humour.js';
import { createEquipe } from '../equipe.js';
import { loneLink } from '../links.js';
const { addDays, diffDays, partsOn, partNow, notePart, fitParts, looseOn } = Core;

const T = '2026-12-28';                      // un lundi
const clone = x => JSON.parse(JSON.stringify(x));
const tenth = v => Math.round(v * 10) / 10;
const flat = s => s.replace(/[\u00A0\u202F]/g, ' ');
/** Des personnes, dans l'ordre où elles sont arrivées : { lea: { n: 'Léa', at } }. Deux prénoms à l'accent près ont chacun leur place : ines, ines2. */
const people = (...names) => names.reduce((m, n, i) => {
  const id = n.normalize('NFD').replace(/[^A-Za-z]/g, '').toLowerCase().slice(0, 12);
  return { ...m, [m[id] ? `${id}2` : id]: { n, at: `2026-12-01T10:00:${String(i).padStart(2, '0')}.000Z` } };
}, {});
const part = (id, title, target, written = 0, more = {}) => ({ id, title, targetPages: target, writtenPages: written, expanded: true, subsections: [], ...more });
const divided = (id, title, subs, more = {}) => ({ ...part(id, title, 0, 0, more), subsections: subs.map(([i, t, n, w = 0, x = {}]) => ({ id: i, title: t, targetPages: n, writtenPages: w, ...x })) });
const by = (...who) => ({ who });
/** Ce qui est à l'écran. Je suis Léa ; on rend le 18 janvier, et tout doit être écrit le 10. */
const screen = (chapters, more = {}, group = {}) => ({ documentTitle: 'Dossier', workType: 'rapport', deadline: '2027-01-18', deadlineMonth: false, marginDays: null, dueFrom: '', startDate: null, trackedSince: '2026-12-01', introLast: true,
  link: '', docFiles: {}, docIgnore: [], syncLog: [], chapters, activity: {}, journal: {}, writer: {}, writingDays: [1, 2, 3, 4, 5], pauses: [], extraDays: [], sessions: [], ...more,
  group: { id: 'g', me: 'lea', m: people('Léa', 'Hugo', 'Inès'), here: { lea: true }, days: {}, t: {}, ...group } });
/** Des pages notées ce jour-là, comme à l'écran : la partie, le calendrier, la journée du groupe. */
const plus = (s, id, n, k = T) => {
  const l = G.leaves(s.chapters).find(x => x.id === id);
  const x = l.ss || l.ch;
  x.writtenPages = tenth(x.writtenPages + n);
  s.activity[k] = Math.round(((s.activity[k] || 0) + n) * 100) / 100;
  G.noteOn(s, id, n, k);
  return s;
};
/** La carte « Aujourd'hui », lue d'une traite : ce qui est en grand, la phrase, [le bouton], (le lien au bout de la phrase). */
const card = (s, today = T, at = '') => {
  const d = G.dayOf(s, today, at);
  return flat([d.val ? `${String(d.val[0]).replace('.', ',')} ${d.val[1]}` : d.head, '|', d.text, d.go ? `[${d.go.label}]` : '', d.also ? `(${d.also.label})` : ''].filter(Boolean).join(' '));
};
/** Le bout d'une ligne du plan : ce qui s'y lit, puis son état, « moi » et « passée ». */
const end = (s, id, today = T) => { const w = G.whoOf(s, id, today); return [flat(w.text), w.is, w.mine ? 'moi' : '', w.late ? 'passée' : ''].filter(Boolean).join(' | '); };
const forecast = (s, today = T) => G.teamForecast(s, G.sums(s.chapters), today);
const pace = (s, today = T) => { const x = G.paceLine(s, forecast(s, today), today); return flat([x.label, x.fact, x.sub].filter(Boolean).join(' | ')); };
const TWELVE = ['Léa', 'Hugo', 'Inès', 'Sami', 'Noé', 'Zoé', 'Ana', 'Tom', 'Eva', 'Max', 'Lou', 'Ida'];

// ── « C'est écrit », « C'est relu », et ce que cela change au total ──
{
  const s = screen([part('a', 'Contexte', 6, 4), divided('b', 'Enquête', [['b1', 'Terrain', 4, 4], ['b2', 'Analyse', 5, 1]]), part('c', 'Bilan', 3)]);
  const told = () => G.leaves(s.chapters).map(l => l.review);
  assert.deepEqual(G.sums(s.chapters), { total: 18, written: 9 });
  assert.equal(G.mark(s, 'a', 'sent', T), true);
  assert.deepEqual([s.chapters[0].review, s.chapters[0].reviewDate, s.chapters[0].reviewBy], ['sent', T, 'lea'], 'on garde le jour, et qui l\'a dit');
  assert.deepEqual(G.sums(s.chapters), { total: 16, written: 9 }, 'dite écrite avec quatre pages sur six : le total du travail suit');
  G.mark(s, 'a', 'ok', addDays(T, 1));
  assert.deepEqual([s.chapters[0].review, s.chapters[0].reviewDate], ['ok', '2026-12-29'], 'relue le lendemain');
  G.mark(s, 'a', '', T);
  assert.deepEqual(s.chapters[0], part('a', 'Contexte', 6, 4), 'remise en cours : il n\'en reste rien, et ses six pages reviennent');
  G.mark(s, 'b', 'sent', T);
  assert.deepEqual(told(), ['', 'sent', 'sent', ''], 'dit d\'un chapitre, cela vaut pour ses sous-parties');
  G.mark(s, 'b2', '', T);
  assert.deepEqual([told(), s.chapters[1].review], [['', 'sent', '', ''], undefined], 'une seule est remise en cours : l\'autre reste écrite');
  assert.equal(G.mark(s, 'partie', 'sent', T), false, 'une partie qui n\'est plus au plan : rien ne change');

  assert.deepEqual(G.sums([]), { total: 0, written: 0 }, 'un plan vide');
  assert.deepEqual(G.sums([part('a', 'Un', 0, 3), part('b', 'Deux', 0)]), { total: 0, written: 3 }, 'des pages écrites avant d\'en avoir prévu');
  assert.deepEqual(G.sums([part('a', 'Un', 1, 0.1), part('b', 'Deux', 1, 0.2)]), { total: 2, written: 0.3 }, 'au dixième, sans suite de zéros');
  assert.deepEqual(G.sums([{ ...divided('b', 'Enquête', [['b1', 'Terrain', 4, 2]]), targetPages: 9, writtenPages: 5 }]), { total: 4, written: 2 }, 'un chapitre découpé n\'a plus de pages à lui');
}

// ── Qui, en quelques mots ──
{
  const s = screen([part('a', 'Contexte', 5, 0, by('lea', 'hugo')), divided('b', 'Enquête', [['b1', 'Terrain', 4, 0, by('ines')], ['b2', 'Analyse', 4]], by('hugo')), part('c', 'Bilan', 3)]);
  const say = (...who) => flat(G.sayWho(s, who));
  assert.deepEqual([say(), say('lea'), say('hugo'), say('hugo', 'lea'), say('ines', 'hugo')], ['', 'Vous', 'Hugo', 'Vous et Hugo', 'Hugo et Inès'], 'moi d\'abord, puis dans l\'ordre du groupe');
  assert.deepEqual([say('ines', 'hugo', 'lea'), say('parti')], ['Vous et 2 autres', ''], 'au-delà de deux, un nombre ; une place effacée ne se dit pas');
  assert.deepEqual(['a', 'b', 'b1', 'b2', 'c', 'partie'].map(id => G.namesOn(s, id)), ['Léa et Hugo', 'Hugo et Inès', 'Inès', 'Hugo', '', ''], 'tous les prénoms d\'une partie, et d\'un chapitre avec ses sous-parties');

  const twelve = screen([part('a', 'Contexte', 24)], {}, { m: people(...TWELVE) });
  G.give(twelve.chapters, 'a', 'who', Object.keys(twelve.group.m));
  assert.deepEqual([end(twelve, 'a'), G.namesOn(twelve, 'a').split(', ').length], ['Vous et 11 autres | moi', 11], 'à douze, la ligne du plan reste courte');
  const twins = screen([part('a', 'Contexte', 5, 0, by('ines', 'ines2'))], {}, { me: 'ines2', m: people('Inès', 'Ines') });
  assert.deepEqual([end(twins, 'a'), G.namesOn(twins, 'a')], ['Vous et Inès | moi', 'Inès et Ines'], 'deux prénoms à l\'accent près restent deux personnes');
  // Un prénom se coupe à trente signes en arrivant ; ensuite, il se lit toujours en entier
  const long = screen([part('a', 'Contexte', 5, 0, { ...by('p1', 'p2'), due: '2027-01-12' }), part('b', 'Bilan', 3, 0, { ...by('p1'), due: '2027-01-12' })], {}, { m: { lea: { n: 'Léa', at: '2026-12-01T10:00:00.000Z' } } });
  let n = 0;
  G.addPeople(long.group.m, ['Marie-Antoinette Joséphine Lu de Brie', 'Jean-Baptiste de la Tour Vertes'], '2026-12-28T10:00:00.000Z', () => `p${++n}`);
  assert.deepEqual([end(long, 'b'), end(long, 'a')], ['Marie-Antoinette Joséphine Lu, 12 janv.', 'Marie-Antoinette Joséphine Lu et Jean-Baptiste de la Tour Verte, 12 janv.']);
}

// ── En tête du plan ──
{
  const head = (chapters, group) => flat(G.headOf(screen(chapters, {}, group)).map(x => x.text).join(', '));
  assert.equal(head([part('a', 'Contexte', 5)], { m: people('Léa') }), '1 partie, inviter les autres, 1 partie à prendre', 'seule, une personne invite les autres');
  assert.equal(head([part('a', 'Contexte', 5, 0, by('lea')), divided('b', 'Enquête', [['b1', 'Terrain', 4], ['b2', 'Analyse', 4]])]), '3 parties, 3 personnes, 2 parties à prendre', 'un chapitre découpé compte pour ses sous-parties');
  assert.equal(head([part('a', 'Contexte', 5, 5), part('b', 'Bilan', 3, 0, { review: 'sent' })]), '2 parties, 3 personnes', 'ce qui est écrit n\'est plus à prendre, même sans prénom');
  assert.deepEqual(G.headOf(screen([part('a', 'Contexte', 5)])).map(x => x.k), ['', 'team', 'free'], 'les personnes et ce qui est à prendre se touchent');
}

// ── Au bout d'une ligne du plan ──
{
  const one = more => screen([part('a', 'Contexte', 5, 2, more)]);
  assert.equal(end(one({}), 'a'), 'À prendre | free');
  assert.equal(end(one(by('hugo')), 'a'), 'Hugo', 'sans date à elle, rien de plus');
  assert.equal(end(one({ ...by('lea'), due: '2027-01-05' }), 'a'), 'Vous, 5 janv. | moi');
  assert.deepEqual([T, '2026-12-29', '2026-12-27'].map(due => end(one({ ...by('hugo'), due }), 'a')), ['Hugo, 28 déc.', 'Hugo, 29 déc.', 'Hugo, 27 déc. | passée'], 'une date n\'est passée que le lendemain');
  assert.deepEqual(['2027-10-23', '2027-10-24', '2028-03-01'].map(due => end(one({ ...by('hugo'), due }), 'a')), ['Hugo, 23 oct.', 'Hugo, 24 oct. 2027', 'Hugo, 1er mars 2028'], 'une date lointaine dit son année');
  assert.ok(!/ 1er mars| mars 2028/.test(G.whoOf(one({ ...by('hugo'), due: '2028-03-01' }), 'a', T).text), 'et ne se coupe pas en deux lignes');
  assert.equal(end({ ...one(by('hugo')), deadline: '2026-12-20' }, 'a'), 'Hugo', 'la date commune passée ne se met au compte de personne');
  assert.deepEqual(['sent', 'ok'].map(review => end(one({ ...by('hugo'), review, due: '2026-12-20' }), 'a')), ['Hugo, à relire | sent', 'Hugo, relu | ok'], 'écrite, sa date ne se dit plus');
  assert.deepEqual(['sent', 'ok'].map(review => end(one({ review }), 'a')), ['À relire | sent', 'Relu | ok'], 'écrite sans prénom');
  assert.deepEqual([end(screen([part('a', 'Contexte', 5, 5)]), 'a'), end(screen([part('a', 'Contexte', 5, 5, by('hugo'))]), 'a')], ['Écrit', 'Hugo'], 'toutes ses pages y sont, personne n\'a encore dit que c\'était fini');
  assert.deepEqual([end(one({}), 'partie'), end(screen([]), 'a')], ['', ''], 'une partie qui n\'est plus au plan');

  // Un chapitre découpé réunit ses sous-parties
  const cut = (...subs) => end(screen([divided('b', 'Enquête', subs.map((x, i) => [`b${i}`, `Terrain ${i}`, 4, 0, x]))]), 'b');
  assert.equal(cut(by('hugo'), by('lea'), {}), 'Vous et Hugo, 1 à prendre | moi');
  assert.equal(cut(by('hugo'), by('lea'), by('ines')), 'Vous et 2 autres | moi');
  assert.equal(cut({}, {}), 'À prendre | free');
  assert.equal(cut({ ...by('hugo'), due: '2027-01-05' }, { ...by('hugo'), due: '2027-01-05' }), 'Hugo, 5 janv.', 'la même date partout');
  assert.equal(cut({ ...by('hugo'), due: '2027-01-05' }, { ...by('hugo'), due: '2027-01-08' }), 'Hugo', 'deux dates : chaque sous-partie dit la sienne');
  assert.equal(cut({ ...by('hugo'), review: 'ok' }, { ...by('ines'), review: 'sent' }), 'Hugo et Inès, à relire | sent', 'il reste quelque chose à relire');
  assert.equal(cut({ ...by('hugo'), review: 'ok' }, { ...by('ines'), review: 'ok' }), 'Hugo et Inès, relu | ok');
  assert.equal(cut({ review: 'ok' }, by('hugo')), 'Hugo', 'écrite sans prénom, elle n\'est pas à prendre');
}

// ── La fiche d'une partie, ou d'une tâche ──
{
  const s = screen([part('a', 'Contexte', 6, 4, { ...by('lea'), due: '2027-01-05', docFile: 'g_doc', docPages: 2.5 }),
    divided('b', 'Enquête', [['b1', 'Terrain', 4, 1, { ...by('hugo'), docFile: 'g_doc', docPages: 0.2 }], ['b2', 'Analyse', 5, 2, by('hugo', 'ines')]]), part('c', 'Bilan', 3)],
  {}, { t: { t1: { n: 'Bibliographie', o: 1, who: { lea: true }, d: '2027-01-15' }, t2: { n: 'Dépôt', o: 2, ok: T } } });
  const sheet = id => { const { end: day, ...x } = G.sheetOf(s, id, T); assert.equal(day, id === 't2' ? '2027-01-18' : '2027-01-10', 'le dépôt se fait le jour du rendu'); return x; };
  assert.deepEqual(sheet('a'), { job: false, title: 'Contexte', who: ['lea'], mixed: false, due: '2027-01-05', hand: 1.5, done: false, review: '', target: 6, written: 4, left: 2, subs: 0 });
  assert.deepEqual(sheet('b'), { job: false, title: 'Enquête', who: [], mixed: true, due: '', hand: 0.8, done: false, review: '', target: 9, written: 3, left: 6, subs: 2 }, 'un chapitre réunit ses sous-parties, dont les personnes ne sont pas les mêmes');
  assert.deepEqual([sheet('b2').who, sheet('b2').hand, sheet('b1').hand], [['hugo', 'ines'], 0, 0.8], 'les pages notées à la main, que le document n\'a pas encore : au dixième, et rien sans document');
  assert.deepEqual([sheet('c').who, sheet('c').mixed, sheet('c').left], [[], false, 3], 'une partie à prendre');
  assert.deepEqual([sheet('t1').job, sheet('t1').title, sheet('t1').who, sheet('t1').due, sheet('t1').done, sheet('t1').hand], [true, 'Bibliographie', ['lea'], '2027-01-15', false, 0]);
  assert.deepEqual([sheet('t2').done, sheet('t2').who], [true, []], 'une tâche faite, sans personne');
  assert.equal(G.sheetOf(s, 'partie', T), null, 'elle n\'est plus dans le plan');
  // Les deux sous-parties à la même personne, puis dites écrites
  G.give(s.chapters, 'b', 'who', ['hugo', 'ines']);
  assert.deepEqual([sheet('b').who, sheet('b').mixed], [['hugo', 'ines'], false]);
  G.give(s.chapters, 'b1', 'who', ['ines', 'hugo']);
  assert.equal(sheet('b').mixed, false, 'les mêmes personnes, dans un autre ordre');
  G.mark(s, 'b', 'sent', T);
  assert.deepEqual([sheet('b').done, sheet('b').review, sheet('b').target, sheet('b').left], [true, 'sent', 3, 0]);
  G.mark(s, 'b1', 'ok', T);
  assert.deepEqual([sheet('b').review, sheet('b1').review], ['sent', 'ok'], 'relu à moitié : le chapitre reste à relire');
  // Sans date de rendu, une partie n'a que la sienne
  assert.equal(G.sheetOf({ ...s, deadline: null }, 'a', T).end, '');
}

// ── Ce qu'il me reste à finir, et pour quand ──
{
  const s = screen([part('a', 'Contexte', 6, 0, { ...by('lea'), due: '2027-01-05' }), part('b', 'Enquête', 6, 0, by('lea', 'hugo')), part('c', 'Bilan', 3, 3, by('lea')), part('d', 'Annexes', 2, 0, by('hugo'))],
    {}, { t: { t1: { n: 'Bibliographie', o: 1, who: { lea: true } }, t2: { n: 'Dépôt', o: 2, who: { lea: true }, d: '2027-01-18' }, t3: { n: 'Sommaire', o: 3, who: { lea: true }, ok: T }, t4: { n: 'Page de garde', o: 4 } } });
  assert.deepEqual(G.mineToDo(s, T), [{ id: 'a', title: 'Contexte', by: '2027-01-05', own: true }, { id: 'b', title: 'Enquête', by: '2027-01-10', own: false }, { id: 't1', title: 'Bibliographie', by: '2027-01-10', own: false }, { id: 't2', title: 'Dépôt', by: '2027-01-18', own: true }],
    'mes parties, puis mes tâches ; ni ce qui est fini, ni ce qui est aux autres');
  assert.deepEqual(G.mineToDo({ ...s, deadline: null }, T).map(x => x.id), ['a', 't2'], 'sans date de rendu, seulement ce qui a la sienne');
  assert.equal(G.mineToDo({ ...s, chapters: [part('a', 'Contexte', 6, 0, { ...by('lea'), due: '2027-01-10' })] }, T)[0].own, false, 'la même date que celle du groupe');
  assert.deepEqual(G.mineToDo(screen([]), T), [], 'rien à mon nom');

  // Dans « Modifier notre plan »
  const charge = id => flat(G.sayCharge(s, id, T));
  assert.deepEqual(['a', 'b', 'c', 'd'].map(charge), ['Qui s\'en charge : vous, pour le 5 janvier.', 'Qui s\'en charge : vous et Hugo.', 'Qui s\'en charge : vous.', 'Qui s\'en charge : Hugo.']);
  assert.equal(charge('partie'), '');
  assert.equal(flat(G.sayCharge(screen([part('a', 'Contexte', 6)]), 'a', T)), 'Qui s\'en charge : personne pour l\'instant.');
  assert.equal(flat(G.sayCharge(screen([part('a', 'Contexte', 6, 0, { due: '2027-01-12' })]), 'a', T)), 'Qui s\'en charge : personne pour l\'instant. À finir pour le 12 janvier.', 'une date, et encore personne');
  const cut = (...subs) => flat(G.sayCharge(screen([divided('b', 'Enquête', subs.map((x, i) => [`b${i}`, `Terrain ${i}`, 4, 0, x])), part('c', 'Bilan', 3)]), 'b', T));
  assert.equal(cut(by('hugo'), by('ines')), 'Chaque sous-partie a sa personne.');
  assert.deepEqual([cut(by('hugo'), {}), cut(by('hugo'), {}, {})], ['1 sous-partie est encore à prendre.', '2 sous-parties sont encore à prendre.'], 'elles n\'ont pas toutes quelqu\'un');
  assert.equal(cut(by('hugo'), { review: 'sent' }), 'Chaque sous-partie a sa personne.', 'écrite sans prénom, elle n\'est plus à prendre');
  assert.equal(cut({}, {}), 'Qui s\'en charge : personne pour l\'instant.');
}

// ── Le nombre de pages, comme il se lit ──
{
  assert.deepEqual([0, 0.5, 1, 1.9, 2, 2.5, 12].map(n => flat(G.sayPages(n))), ['0 page', '0,5 page', '1 page', '1,9 page', '2 pages', '2,5 pages', '12 pages']);
  assert.deepEqual([1.96, 9.2 - 7.2, 1.94, -1, -2].map(n => flat(G.sayPages(n))), ['2 pages', '2 pages', '1,9 page', '-1 page', '-2 pages'], 'le pluriel suit ce qui s\'affiche, pas les décimales qu\'on ne voit pas');
}

// ── Des pages notées sur la partie de quelqu'un d'autre : on le dit, ce n'était peut-être pas la bonne ligne ──
{
  const s = screen([part('a', 'Contexte', 6, 0, by('lea', 'hugo')), part('b', 'Enquête', 6, 0, by('hugo')), part('c', 'Le travail saisonnier dans les vignes du Languedoc', 6, 0, by('hugo', 'ines')), part('d', 'Bilan', 3)]);
  assert.equal(G.sayMore(s, 'a', 1), null, 'ma partie, même partagée');
  assert.deepEqual([G.sayMore(s, 'partie', 1)], [null], 'une partie qui n\'est plus au plan');
  assert.deepEqual([flat(G.sayMore(s, 'b', 1).text), G.sayMore(s, 'b', 1).take], ['1 page de plus pour Hugo, sur « Enquête ».', undefined]);
  assert.equal(flat(G.sayMore(s, 'c', 2.5).text), '2,5 pages de plus pour Hugo et Inès, sur « Le travail saisonnier dans les vignes d… ».', 'un long titre se coupe');
  assert.deepEqual([flat(G.sayMore(s, 'd', 0.5).text), G.sayMore(s, 'd', 0.5).take], ['« Bilan » : 0,5 page de plus. Personne ne s\'en charge encore.', true], 'à prendre : on le propose');
}

// ── « Aujourd'hui » : ma partie en cours, et ce qu'il m'en reste ──
{
  const mine = (target, written, more = {}, ...others) => screen([part('a', 'Contexte', target, written, { ...by('lea'), ...more }), ...others]);
  assert.equal(card(mine(6, 2)), '2 pages sur 6 | Il vous reste 4 pages, pour le 10 janvier. [+1 page]');
  assert.equal(card(mine(1, 0)), '0 page sur 1 | Il vous reste 1 page, pour le 10 janvier. [+1 page]', 'une seule page, au singulier');
  assert.equal(card(mine(6, 0.5)), '0,5 page sur 6 | Il vous reste 5,5 pages, pour le 10 janvier. [+1 page]', 'au dixième');
  assert.equal(card(mine(0, 0)), '0 page | Donnez-lui un nombre de pages dans le plan : vous verrez ce qu\'il en reste. [+1 page]', 'rien n\'est prévu');
  assert.equal(card({ ...mine(6, 2), deadline: null }), '2 pages sur 6 | Il vous reste 4 pages. [+1 page]', 'sans date, on n\'en invente pas');
  assert.equal(card({ ...mine(6, 2), deadline: '2027-01-31', deadlineMonth: true }), '2 pages sur 6 | Il vous reste 4 pages, pour le 18 janvier. [+1 page]', 'on ne connaît que le mois : le jour où tout doit être écrit se calcule quand même');
  assert.equal(card(plus(mine(6, 2), 'a', 1.5)), '3,5 pages sur 6 | 1,5 page aujourd\'hui. Il vous reste 2,5 pages, pour le 10 janvier. [+1 page]');
  const both = mine(6, 2, by('lea', 'hugo'), part('b', 'Enquête', 9, 0, by('hugo')));
  assert.equal(card(plus(plus(both, 'a', 1), 'b', 4)), '3 pages sur 6 | 1 page aujourd\'hui. Avec Hugo, il vous reste 3 pages, pour le 10 janvier. [+1 page]', 'une page notée à deux reste une page, pas une demie ; celles des autres parties ne s\'y ajoutent pas');
  assert.equal(card(plus(mine(6, 2), 'a', 1, addDays(T, 1))), '3 pages sur 6 | Il vous reste 3 pages, pour le 10 janvier. [+1 page]', 'une page notée à un jour à venir n\'est pas d\'aujourd\'hui');
  // Aux trois quarts, on peut déjà la dire écrite
  assert.equal(card(mine(6, 4.5)), '4,5 pages sur 6 | Il vous reste 1,5 page, pour le 10 janvier. [+1 page] (C\'est écrit)');
  const rest = part('z', 'Bilan', 3, 0, by('hugo'));
  assert.equal(card(mine(6, 6, {}, rest)), '6 pages sur 6 | « Contexte » a toutes ses pages. [C\'est écrit]', 'toutes ses pages y sont : il ne reste qu\'à le dire');
  assert.equal(card(mine(6, 7, {}, rest)), '7 pages sur 6 | « Contexte » a toutes ses pages. [C\'est écrit]', 'et même une de plus');
  assert.deepEqual([mine(6, 7, {}, rest), mine(6, 3), mine(0, 3)].map(s => G.dayOf(s, T).pct), [100, 50, 0], 'la barre ne dépasse pas');
  // Sa date à elle
  assert.equal(card(mine(6, 2, { due: '2026-12-29' })), '2 pages sur 6 | Il vous reste 4 pages, pour le 29 décembre. [+1 page]');
  assert.equal(card(mine(6, 2, { due: T })), '2 pages sur 6 | Il vous reste 4 pages, pour le 28 décembre. [+1 page]', 'le jour même, rien n\'est passé');
  assert.equal(card(mine(6, 2, { due: '2026-12-27' })), '2 pages sur 6 | La date de « Contexte » est passée. Il y reste 4 pages à écrire. [+1 page] (Choisir une autre date)', 'aucun reproche : on propose une autre date');
  assert.equal(card(mine(0, 0, { due: '2026-12-27' })), '0 page | La date de « Contexte » est passée. [+1 page] (Choisir une autre date)', 'sans pages prévues non plus');
  assert.deepEqual(['2026-12-20', '2026-12-27', T].map(deadline => card({ ...mine(6, 2), deadline })), ['2 pages sur 6 | Il vous reste 4 pages. [+1 page]', '2 pages sur 6 | Il vous reste 4 pages. [+1 page]', '2 pages sur 6 | Il vous reste 4 pages, pour le 28 décembre. [+1 page]'],
    'la date commune, une fois passée, ne se dit plus comme si elle venait');
  // À plusieurs dessus
  assert.equal(card(mine(6, 2, by('lea', 'hugo'))), '2 pages sur 6 | Avec Hugo, il vous reste 4 pages, pour le 10 janvier. [+1 page]');
  assert.equal(card(mine(6, 2, by('lea', 'hugo', 'ines'))), '2 pages sur 6 | À 3, il vous reste 4 pages, pour le 10 janvier. [+1 page]');
  // Plusieurs parties : la première à finir, ou celle que j'ai touchée en dernier
  const two = mine(6, 2, {}, part('b', 'Enquête', 3, 0, by('lea')), part('c', 'Introduction', 2, 0, by('lea')));
  assert.equal(card(two), '2 pages sur 6 | Avec vos 2 autres parties, il vous reste 9 pages, pour le 10 janvier. [+1 page]', 'le nombre en grand est celui d\'une partie : ce qui s\'y ajoute se nomme');
  // À deux sur l'une d'elles : ses pages sont comptées entières, et cela se dit
  assert.equal(card(mine(6, 2, {}, part('b', 'Enquête', 3, 0, by('lea', 'hugo')))), '2 pages sur 6 | Avec « Enquête », il vous reste 7 pages, dont 3 avec Hugo, pour le 10 janvier. [+1 page]');
  assert.equal(card(mine(6, 2, {}, part('b', 'Enquête', 3, 0, by('lea', 'hugo')), part('c', 'Bilan', 2, 0, by('lea', 'ines')))), '2 pages sur 6 | Avec vos 2 autres parties, il vous reste 9 pages, dont 5 à plusieurs, pour le 10 janvier. [+1 page]');
  assert.deepEqual([G.dayOf(two, T).go.id, G.dayOf(two, T, 'b').go.id, G.dayOf(two, T, 'partie').go.id], ['a', 'b', 'a']);
  // Quand elles n'ont pas toutes la même date, on dit ce qui presse
  const dates = (a, b, more = {}) => card({ ...mine(6, 2, { due: a }, part('b', 'Enquête', 3, 0, { ...by('lea'), due: b })), ...more });
  assert.equal(dates('2027-01-05', ''), '2 pages sur 6 | Avec « Enquête », il vous reste 7 pages, dont 4 pour le 5 janvier. [+1 page]');
  assert.equal(dates('2027-01-14', ''), '0 page sur 3 | Avec « Contexte », il vous reste 7 pages, dont 3 pour le 10 janvier. [+1 page]', 'une date après celle du groupe');
  assert.equal(dates('2027-01-05', '2027-01-05'), '2 pages sur 6 | Avec « Enquête », il vous reste 7 pages, pour le 5 janvier. [+1 page]');
  assert.equal(dates('2027-01-05', '', { deadline: null }), '2 pages sur 6 | Avec « Enquête », il vous reste 7 pages, dont 4 pour le 5 janvier. [+1 page]', 'l\'autre n\'a pas de date');
  assert.equal(dates('', '', { deadline: '2026-12-20' }), '2 pages sur 6 | Avec « Enquête », il vous reste 7 pages. [+1 page]');
  G.mark(two, 'b', 'sent', T);
  assert.equal(G.dayOf(two, T, 'b').go.id, 'a', 'la dernière touchée est écrite : on passe à la suivante');
}
// Quand ma part est finie, ou que rien n'est à mon nom : ce qu'il y a de mieux à faire
{
  const done = { ...by('lea'), review: 'sent' };
  assert.equal(card(screen([part('a', 'Contexte', 5, 5, done), part('b', 'Enquête', 8, 2, by('hugo'))])), 'Votre part est écrite | Le reste avance : encore 6 pages, pour le 10 janvier.');
  assert.equal(card(screen([part('a', 'Contexte', 5, 5, done), part('b', 'Enquête', 8), part('c', 'Bilan', 0)])), 'Votre part est écrite | À prendre : Enquête (8 pages) et Bilan. [Choisir une partie]');
  assert.equal(card(screen([part('a', 'Contexte', 5, 5, done), part('b', 'Enquête', 8, 8, { ...by('hugo'), review: 'sent' }), part('c', 'Bilan', 3)])), 'Votre part est écrite | « Enquête », par Hugo, attend une relecture. [Relire « Enquête »]', 'relire avant de prendre autre chose');
  assert.equal(card(screen([part('a', 'Contexte', 5, 5, done), part('b', 'Enquête', 8, 8, { review: 'sent' }), part('c', 'Bilan', 3, 0, by('hugo'))])), 'Votre part est écrite | « Enquête » attend une relecture. [Relire « Enquête »]', 'écrite par on ne sait qui');
  assert.equal(card(screen([part('a', 'Contexte', 5, 5, done), part('b', 'Le travail saisonnier dans les vignes du Languedoc', 8, 8, { ...by('ines'), review: 'sent' }), part('c', 'Bilan', 3)])),
    'Votre part est écrite | « Le travail saisonnier dans les vignes du Languedoc », par Inès, attend une relecture. [Relire « Le travail saisonnier dans les vignes d… »]', 'le bouton est court, et montre qu\'il a coupé le titre');
  assert.equal(card(screen([part('a', 'Contexte', 5, 5, done), part('b', 'Enquête', 0, 0, by('hugo'))])), 'Votre part est écrite | Le reste avance.', 'le reste n\'a pas de pages prévues');
  assert.equal(card(screen([part('a', 'Contexte', 5, 5, done), part('b', 'Enquête', 8, 2, by('hugo'))], { deadline: '2026-12-20' })), 'Votre part est écrite | Le reste avance : encore 6 pages.', 'la date commune est passée');
  assert.equal(card(screen([part('a', 'Contexte', 5)])), 'Rien à votre nom | À prendre : Contexte (5 pages). [La prendre]');
  assert.equal(card(screen(['a', 'b', 'c', 'd'].map(id => part(id, id.toUpperCase(), 1)))), 'Rien à votre nom | À prendre : A (1 page), B (1 page) et C (1 page)… [Choisir une partie]');
  assert.equal(card(screen([part('a', 'Contexte', 5, 0, by('hugo'))])), 'Rien à votre nom | Chaque partie à écrire a déjà quelqu\'un. Pour vous y mettre à deux, touchez un prénom dans le plan.');
  // Sans partie, et rien à prendre : relire celle de quelqu'un d'autre
  const rest = more => screen([part('a', 'Contexte', 5, 5, { ...by('hugo'), review: 'sent' }), part('b', 'Enquête', 8, 2, by('ines')), ...more]);
  assert.equal(card(rest([])), 'Rien à votre nom | Chaque partie à écrire a déjà quelqu\'un. « Contexte », par Hugo, attend une relecture. [Relire « Contexte »]');
  assert.equal(card(rest([part('c', 'Bilan', 3)])), 'Rien à votre nom | À prendre : Bilan (3 pages). [La prendre]', 'une partie à prendre passe d\'abord');
  assert.equal(card(screen([part('a', 'Contexte', 5, 5, { ...by('hugo'), review: 'ok' }), part('b', 'Enquête', 8, 2, by('ines'))])), 'Rien à votre nom | Chaque partie à écrire a déjà quelqu\'un. Pour vous y mettre à deux, touchez un prénom dans le plan.', 'déjà relue');
}
// Tout est écrit
{
  const all = (a, b, more = {}) => screen([part('a', 'Contexte', 5, 5, { ...by('lea'), ...a }), part('b', 'Enquête', 3, 3, { ...by('hugo'), ...b })], more);
  const [sent, ok] = [{ review: 'sent' }, { review: 'ok' }];
  assert.equal(card(all({}, {})), 'Tout est écrit | Il reste à relire l\'ensemble, d\'une traite. À rendre le 18 janvier.');
  assert.equal(card(all(sent, sent)), 'Tout est écrit | Il reste à relire l\'ensemble, d\'une traite. À rendre le 18 janvier. [Relire « Enquête »]', 'quelqu\'un d\'autre relit mieux que soi');
  assert.equal(card(all(ok, sent)), 'Tout est écrit | Il reste à relire « Enquête ». À rendre le 18 janvier. [Relire « Enquête »]');
  assert.equal(card(all(sent, ok)), 'Tout est écrit | Il reste à relire « Contexte ». À rendre le 18 janvier. [Relire « Contexte »]', 'il ne reste que la mienne');
  assert.equal(card(all(ok, ok)), 'Tout est écrit | Tout est relu. À rendre le 18 janvier.');
  const left = t => { const s = all(ok, ok); s.group.t = t; return card(s); };
  assert.equal(left({ t1: { n: 'Bibliographie', o: 1 }, t2: { n: 'Sommaire', o: 2, ok: T }, t3: { n: 'Dépôt du fichier', o: 3 } }), 'Tout est écrit | Tout est relu. Reste à faire : Bibliographie, Dépôt du fichier. À rendre le 18 janvier.', 'ce qui ne se compte pas en pages ne s\'oublie pas');
  const six = n => card(screen([1, 2, 3, 4, 5, 6].map(i => part(`p${i}`, `Partie ${i}`, 1, 1, { ...by('hugo'), review: i <= n ? 'ok' : 'sent' }))));
  assert.equal(six(3), 'Tout est écrit | Il reste à relire « Partie 4 », « Partie 5 » et « Partie 6 ». À rendre le 18 janvier. [Relire « Partie 4 »]');
  assert.equal(six(1), 'Tout est écrit | Il reste à relire « Partie 2 », « Partie 3 » et 3 autres. À rendre le 18 janvier. [Relire « Partie 2 »]', 'la liste est courte, sans oublier personne');
  assert.equal(card(all(ok, ok, { deadline: '2027-01-31', deadlineMonth: true })), 'Tout est écrit | Tout est relu. À rendre en janvier 2027.', 'un mois sans jour');
  assert.deepEqual([null, '2026-12-27', T].map(deadline => card(all(ok, ok, { deadline }))), ['Tout est écrit | Tout est relu.', 'Tout est écrit | Tout est relu.', 'Tout est écrit | Tout est relu. À rendre le 28 décembre.'], 'sans date, ou une fois passée, on n\'en parle plus');
}

// ── Une tâche à mon nom, sans pages ──
{
  const job = (t, who = 'lea') => { const x = G.jobOf(screen([part('a', 'Contexte', 5, 0, by(who))], {}, { t }), T); return x && [x.id, flat(x.text)]; };
  const at = (n, o, more = {}) => ({ n, o, who: { lea: true }, ...more });
  assert.equal(job({}), null);
  assert.equal(job({ t1: { n: 'Bibliographie', o: 1 }, t2: { n: 'Dépôt', o: 2, who: { hugo: true } }, t3: at('Sommaire', 3, { ok: T }) }), null, 'ni à prendre, ni aux autres, ni déjà faite');
  assert.deepEqual(job({ t1: at('Bibliographie', 1) }), ['t1', 'Aussi à vous : Bibliographie']);
  assert.deepEqual(job({ t1: at('Bibliographie', 1, { d: '2027-01-15' }) }), ['t1', 'Aussi à vous : Bibliographie, pour le 15 janvier']);
  assert.deepEqual(job({ t1: at('Bibliographie', 1), t2: at('Dépôt', 2, { d: '2027-01-15' }) }), ['t2', 'Aussi à vous : Dépôt et Bibliographie'], 'la plus proche d\'abord ; à deux, plus de date');
  assert.deepEqual(job({ t1: at('Un', 1), t2: at('Deux', 2), t3: at('Trois', 3) }), ['t1', 'Aussi à vous : Un et Deux…']);
  assert.deepEqual([T, '2026-12-27'].map(d => job({ t1: at('Bibliographie', 1, { d }) })[1]), ['Aussi à vous : Bibliographie, pour le 28 décembre', 'Aussi à vous : Bibliographie'], 'une date passée ne se dit plus comme si elle venait');
  // Seulement une tâche, et pas de partie : la carte ne dit pas « rien », ni la ligne « aussi »
  const t = { t1: at('Bibliographie', 1) };
  assert.deepEqual(job(t, 'hugo'), ['t1', 'À vous : Bibliographie']);
  assert.equal(card(screen([part('a', 'Contexte', 5, 0, by('hugo'))], {}, { t })), 'Pas encore de partie | Chaque partie à écrire a déjà quelqu\'un. Pour vous y mettre à deux, touchez un prénom dans le plan.');
}

// ── Le rythme de tout le groupe ──
{
  const s = () => screen([part('a', 'Contexte', 12, 2, by('lea')), part('b', 'Enquête', 10, 0, by('hugo'))]);
  assert.equal(pace(s()), 'Rythme à tenir | 10 pages par semaine | à vous trois', 'rien de noté : ce qu\'il faudrait');
  assert.equal(pace({ ...s(), group: { ...s().group, m: people('Léa') } }), 'Rythme à tenir | 10 pages par semaine', 'seule, « à vous trois » ne se dit pas');
  assert.equal(pace({ ...s(), group: { ...s().group, m: people(...TWELVE) } }), 'Rythme à tenir | 10 pages par semaine | à vous douze');
  assert.equal(pace(plus(s(), 'b', 3)), 'Notre rythme | 3 pages cette semaine | il en faut 10 par semaine pour finir à temps');
  assert.equal(pace(plus(s(), 'b', 1, addDays(T, -1))), 'Notre rythme | 1 page la semaine dernière | il en faut 9,5 par semaine pour finir à temps', 'le lundi, la semaine d\'avant compte encore');
  assert.equal(pace(plus(s(), 'b', 3, addDays(T, 1))), pace(plus(s(), 'b', 0, T)).replace('10 pages', '8,5 pages'), 'une page notée à un jour à venir n\'est pas de la semaine écoulée');
  // Quand il reste moins d'une semaine, on dit ce qui reste
  const near = n => ({ ...s(), deadline: addDays(T, n) });
  assert.equal(pace(near(2)), 'Rythme à tenir | 20 pages | d\'ici le 30 décembre');
  assert.equal(pace(near(0)), 'Rythme à tenir | 20 pages | aujourd\'hui');
  assert.equal(pace(near(-3)), 'Rythme à tenir | 20 pages | à écrire', 'la date passée, il reste seulement à écrire');
  assert.equal(pace(plus(near(0), 'b', 3)), 'Notre rythme | 3 pages cette semaine | il en reste 17 à écrire aujourd\'hui');
  assert.equal(pace(plus(near(-3), 'b', 3)), 'Notre rythme | 3 pages cette semaine | il en reste 17');
  // Rien à tenir : la ligne n'a pas de nombre, et l'écran la cache
  for (const x of [{ ...s(), deadline: null }, screen([]), screen([part('a', 'Contexte', 0)]), screen([part('a', 'Contexte', 5, 5)])]) assert.deepEqual([G.paceLine(x, forecast(x), T).fact, G.paceLine(x, forecast(x), T).sub], ['', '']);
  assert.equal(pace(plus({ ...s(), deadline: null }, 'b', 1.5)), 'Notre rythme | 1,5 page cette semaine');

  // Derrière « Détail »
  const detail = x => G.sayPace(x, forecast(x), T).map(flat);
  const keep = ' Le groupe garde ensuite 8 jours pour relire : cela se règle avec « Modifier », à côté de la date.';
  assert.deepEqual(detail(s()), [`10 pages par semaine : le rythme pour tout écrire d'ici le 10 janvier. Il se refait chaque lundi, d'après ce qui reste.${keep}`]);
  assert.deepEqual(detail(plus(s(), 'b', 3)), detail(s()), 'des pages écrites dans la semaine : le nombre à tenir ne bouge pas, et rien ne le contredit');
  assert.deepEqual(detail(near(2)), ['Il reste 20 pages d\'ici le 30 décembre.'], 'moins d\'une semaine, et plus de temps pour relire');
  assert.deepEqual(detail(near(0)), ['Il reste 20 pages à écrire aujourd\'hui.'], 'le dernier jour');
  assert.deepEqual(detail(screen([part('a', 'Contexte', 6, 5.9)])), [`Il reste 0,1 page d'ici le 10 janvier.${keep}`], 'presque rien : on ne dit pas « 0 par semaine »');
  assert.deepEqual([{ ...s(), deadline: null }, screen([]), near(-3)].map(x => detail(x).length), [0, 0, 0], 'sans rien à tenir, la phrase s\'en va');

  // Un travail court : la date « à ce rythme » est derrière « Détail »
  const short = (dueFrom, deadline, trackedSince = null) => G.isShort({ dueFrom, deadline, trackedSince }, T);
  assert.deepEqual([short('2026-12-01', '2027-02-01'), short('2026-12-01', '2027-02-02'), short('', '2027-02-28'), short('', '2027-02-02', '2026-12-01'), short('', null)], [true, false, true, false, false], 'deux mois, comptés du jour où la date a été donnée');
  const guess = day => flat(G.sayGuess({ projectedEnd: day }, T));
  assert.equal(guess('2027-01-20'), 'À ce rythme, la dernière page serait écrite vers le 20 janvier, à 8 jours près. C\'est un pronostic, pas une promesse.');
  assert.match(guess('2026-12-29'), /vers le 29 décembre, à 2 jours près\./, 'jamais à un jour près');
  assert.match(guess('2028-03-01'), /vers le 1er mars 2028, à 5 mois près\./);
  assert.equal(G.sayGuess({ projectedEnd: null }, T), '', 'pas encore de rythme');
  assert.deepEqual([10, 20, 21].map(tracked => !!G.sayGuess({ projectedEnd: '2027-02-01', pace: { tracked } }, T)), [false, false, true], 'moins de trois semaines : la date dirait le contraire de la semaine en cours');
  assert.deepEqual([0, 25, 50, 75, 100].map(G.sayStep), ['', 'Un quart du travail est écrit.', 'La moitié du travail est écrite.', 'Les trois quarts sont écrits.', 'Tout est écrit. Reste à relire l\'ensemble, d\'une traite.']);
}

// ── Où en est le travail, en parties ──
{
  const say = (...parts) => flat(G.sayDoneParts(screen(parts)));
  const [yes, no] = [part('a', 'Contexte', 5, 5), part('b', 'Enquête', 5, 4)];
  assert.deepEqual([say(), say(no), say(no, no), say(yes, no), say(yes, yes, no), say(yes)], ['', '1 partie à écrire', '2 parties à écrire', '1 partie écrite sur 2', '2 parties écrites sur 3', 'Tout est écrit']);
  assert.equal(say(divided('c', 'Bilan', [['c1', 'Un', 2, 0, { review: 'ok' }], ['c2', 'Deux', 2]]), no), '1 partie écrite sur 3', 'les sous-parties comptent, pas leur chapitre');
  assert.equal(say(part('a', 'Contexte', 0)), '1 partie à écrire', 'sans pages prévues, elle n\'est pas écrite pour autant');
}

// ── Un jour de la semaine : ce que le groupe y a écrit ──
{
  const s = screen([part('a', 'Contexte', 12, 0, { ex: ['z'] }), divided('b', 'Enquête', [['b1', 'Terrain', 4], ['b2', 'Analyse', 4]])]);
  s.group.days = { [T]: { a: 1, z: 0.5, b1: 2.5, b: 0.2, _: 0.3, partie: 1, b2: 0.04 } };
  s.activity = { [T]: 5.54 };
  assert.deepEqual(G.dayParts(s, T), { n: 5.5, parts: [{ id: 'b1', title: 'Terrain', n: 2.5 }, { id: 'a', title: 'Contexte', n: 1.5 }, { id: '', title: '', n: 1.3 }, { id: 'b', title: 'Enquête', n: 0.2 }] },
    'une partie réunie à une autre la suit ; retirée, ou jamais dite, ses pages restent dans la journée ; moins d\'un dixième ne se montre pas');
  assert.deepEqual(G.dayParts(s, addDays(T, -1)), { n: 0, parts: [] }, 'un jour sans rien');
}

// ── Le document commun : son adresse, et chacun son tour pour le relire ──
{
  const url = 'https://exemple.fr/doc/1';
  assert.deepEqual([url, `Voici : ${url}.`, `(${url})`, `<a href="${url}">`].map(G.pageLink), [url, url, url, url], 'l\'adresse se retrouve dans ce qui a été collé');
  assert.deepEqual(['http://exemple.fr/doc', 'https://localhost/doc', 'https://moi:secret@exemple.fr/doc', 'javascript:alert(1)', 'mon document', '', null, `https://exemple.fr/${'a'.repeat(600)}`].map(G.pageLink), Array(8).fill(''), 'seulement une page que tout le monde peut ouvrir');
  assert.equal(G.cleanShared({ link: `${url} ` }).link, url);
  assert.equal(G.cleanShared({ link: 'javascript:alert(1)' }).link, '', 'une adresse abîmée dans la base ne s\'ouvre pas');
  // Collé d'un côté pendant que l'autre change la date : les deux restent ; collé des deux côtés, le dernier envoyé
  const base = G.toShared(screen([part('a', 'Contexte', 5)]), 'lea');
  const [mine, theirs] = [{ ...clone(base), link: url }, { ...clone(base), deadline: '2027-02-01' }];
  assert.deepEqual([G.merge(base, mine, theirs).link, G.merge(base, mine, theirs).deadline], [url, '2027-02-01']);
  assert.equal(G.merge(base, mine, { ...clone(base), link: 'https://exemple.fr/doc/2' }).link, url);
  assert.equal(G.merge(mine, clone(mine), clone(base)).link, '', 'l\'autre l\'a retiré');
  assert.deepEqual(G.changes(base, mine), [{ path: ['link'], op: 'set', v: url }], 'rien d\'autre ne part');
  assert.equal(G.fromShared(mine, screen([]), 'lea').link, url, 'et tout le monde l\'a à l\'écran');

  const f = { by: 'hugo', t: 1000 };
  assert.deepEqual([999, 1000, 180999, 181000].map(at => G.justRead(f, 'lea', at)), [false, true, true, false], 'relu à l\'instant par quelqu\'un : on lui laisse trois minutes');
  assert.deepEqual([G.justRead(f, 'hugo', 1000), G.justRead(null, 'lea', 1000), G.justRead({ t: 1000 }, 'lea', 1000)], [false, false, false], 'pas soi-même, ni un document jamais relu');
  const turn = (me, here) => G.turnOf({ me, here, m: people('Léa', 'Hugo', 'Inès') });
  assert.deepEqual([turn('lea', { lea: true, ines: true }), turn('ines', { lea: true, ines: true }), turn('ines', { lea: true, hugo: true, ines: true })], [0, 1, 2], 'son rang parmi celles qui ont un compte');
  assert.deepEqual([turn('hugo', { lea: true }), turn('lea', undefined)], [0, 0], 'pas encore de compte : on n\'attend personne');
}

// ── Quoi de neuf ──
{
  const plan = () => screen([part('a', 'Contexte', 5, 0, by('lea')), part('b', 'Enquête', 8, 2, by('hugo')), part('c', 'Bilan', 8, 2)]);
  /** Ce qui se lit à l'ouverture, quand on a fait cela depuis samedi. */
  const seen = (change, { from = plan(), since = '2026-12-26', seats } = {}) => {
    const s = clone(from);
    change(s);
    return flat(G.sayNews(G.newsOf(G.toShared(from, 'lea'), G.toShared(s, 'lea'), 'lea', T, seats), since, s, T));
  };
  assert.equal(seen(() => {}), '', 'rien de neuf, rien à dire');
  assert.equal(seen(s => { s.deadline = '2027-02-01'; }), 'Depuis samedi : on rend le 1er février.');
  assert.equal(seen(s => { s.deadline = '2027-02-28'; s.deadlineMonth = true; }), 'Depuis samedi : on rend en février 2027.', 'un mois sans jour');
  assert.equal(seen(s => { s.deadline = null; }), 'Depuis samedi : il n\'y a plus de date de rendu.');
  assert.equal(seen(s => { s.docFiles = { g_doc: { name: 'Notre texte' } }; s.link = 'https://exemple.fr/doc'; }), 'Depuis samedi : votre document commun est relié, les pages s\'y comptent toutes seules.', 'relié, il vaut mieux qu\'un lien');
  assert.equal(seen(s => { s.link = 'https://exemple.fr/doc'; }), 'Depuis samedi : votre document commun s\'ouvre maintenant d\'un geste.');
  assert.equal(seen(s => { s.link = ''; }, { from: { ...plan(), link: 'https://exemple.fr/doc' } }), '', 'un lien retiré ne s\'annonce pas');
  assert.equal(seen(s => { G.give(s.chapters, 'b', 'who', ['lea']); }), 'Depuis samedi : « Enquête » est à votre nom.');
  assert.equal(seen(s => { G.give(s.chapters, 'a', 'due', '2027-01-05'); }), 'Depuis samedi : « Contexte » est à finir pour le 5 janvier.');
  assert.equal(seen(s => { G.mark(s, 'b', 'sent', T); }), 'Depuis samedi : « Enquête », c\'est écrit.');
  assert.equal(seen(s => { plus(s, 'b', 6); }), 'Depuis samedi : « Enquête », c\'est écrit.', 'ses six pages ne se disent pas en plus');
  assert.equal(seen(s => { plus(s, 'b', 6); plus(s, 'c', 2); }), 'Depuis samedi : « Enquête », c\'est écrit. 2 pages de plus sur « Bilan ».', 'celles des autres, si');
  assert.equal(seen(s => { G.give(s.chapters, 'c', 'who', ['hugo', 'ines']); }), 'Depuis samedi : Hugo et Inès prennent « Bilan ».');
  assert.equal(seen(() => {}, { seats: [{ lea: true }, { lea: true, hugo: true }] }), 'Depuis samedi : Hugo est dans le groupe.');
  assert.equal(seen(s => { plus(s, 'b', 3); }), 'Depuis samedi : 3 pages de plus sur « Enquête ».');
  assert.equal(seen(s => { plus(s, 'b', 3); plus(s, 'c', 1.5); }), 'Depuis samedi : 4,5 pages de plus.', 'sur deux parties, leur total');
  assert.equal(seen(s => { plus(s, 'a', 3); plus(s, 'b', -1); plus(s, 'c', 2, addDays(T, 1)); }), '', 'ni mes pages, ni ce qui a été retiré, ni un jour à venir');
  assert.equal(seen(s => { s.chapters.push(part('d', 'Annexes', 2)); }), 'Depuis samedi : 1 partie de plus dans le plan.');
  assert.equal(seen(s => { s.chapters.pop(); }), 'Depuis samedi : le plan a changé.');
  assert.equal(seen(s => { s.deadline = '2027-02-01'; s.link = 'https://exemple.fr/doc'; G.give(s.chapters, 'b', 'who', ['lea']); plus(s, 'c', 2); }),
    'Depuis samedi : on rend le 1er février. « Enquête » est à votre nom. Votre document commun s\'ouvre maintenant d\'un geste.', 'trois choses au plus, ce qui me concerne d\'abord');
  assert.equal(seen(s => { s.deadlineMonth = false; }, { from: { ...plan(), deadline: '2027-02-28', deadlineMonth: true } }), 'Depuis samedi : on rend le 28 février.', 'on ne connaissait que le mois, voici le jour');
  assert.equal(seen(s => { for (const id of ['d', 'e', 'f', 'g']) s.chapters.push(part(id, `Partie ${id}`, 1, 0, by('lea'))); }), 'Depuis samedi : 4 parties sont à votre nom. 4 parties de plus dans le plan.', 'au-delà de trois titres, un nombre : cela tient en une ligne');
  // La ligne reste là toute la journée, et l'écran change sous elle
  const news = [{ k: 'deadline', d: '2027-02-01' }, { k: 'taken', id: 'b', title: 'Enquête', who: ['parti'] }, { k: 'taken', id: 'c', title: 'Bilan', who: ['parti', 'ines'] }, { k: 'in', who: ['parti'] }];
  const later = more => flat(G.sayNews(news, '2026-12-26', { ...plan(), ...more }, T));
  assert.equal(later({}), 'Depuis samedi : on rend le 18 janvier. Inès prend « Bilan ».', 'la date est celle de l\'écran ; un prénom effacé depuis ne se dit plus');
  assert.equal(later({ deadline: null }), 'Depuis samedi : il n\'y a plus de date de rendu. Inès prend « Bilan ».', 'la date a été retirée depuis');
  assert.equal(later({ deadline: '2026-12-27' }), 'Depuis samedi : Inès prend « Bilan ».', 'une date passée ne s\'annonce pas');
  assert.equal(seen(s => { G.give(s.chapters, 'a', 'due', '2026-12-27'); }), '', 'ni celle d\'une partie');
  assert.equal(flat(G.sayNews(news.slice(3), '2026-12-26', plan(), T)), '', 'plus rien à dire : la ligne s\'en va');
  assert.deepEqual(['', T, '2026-12-27', '2026-12-22', '2026-12-21', '2025-11-30'].map(since => seen(s => { s.chapters.pop(); }, { since }).split(' :')[0]),
    ['Du nouveau', 'Du nouveau', 'Depuis hier', 'Depuis mardi', 'Depuis le 21 décembre', 'Depuis le 30 novembre 2025']);
}

// ── Ce qu'on envoie au groupe ──
{
  const link = 'https://lejournaldebord.org/groupe/?c=K7MP4XQT';
  const s = screen([part('a', 'Contexte', 5, 4, by('lea')), part('b', 'Enquête', 8, 2, by('hugo'))]);
  G.mark(s, 'a', 'sent', T);
  assert.equal(flat(G.sayDone(s, 'a', link)), `« Contexte », c'est écrit : 4 pages. Il nous en reste 6. Quelqu'un peut relire ? ${link}`);
  G.mark(s, 'b', 'sent', T);
  assert.equal(flat(G.sayDone(s, 'b', link)), `« Enquête », c'est écrit : 2 pages. Tout est écrit ! Quelqu'un peut relire ? ${link}`);
  const cut = screen([divided('b', 'Enquête', [['b1', 'Terrain', 4, 3], ['b2', 'Analyse', 4, 1.5]], { review: 'sent' }), part('c', 'Bilan', 1)]);
  assert.equal(flat(G.sayDone(cut, 'b', link)), `« Enquête », c'est écrit : 4,5 pages. Il nous en reste 1. Quelqu'un peut relire ? ${link}`, 'un chapitre dit écrit d\'un bloc');
  const after = (n, ...others) => flat(G.sayDone(screen([part('a', 'Contexte', 5, n, { review: 'sent' }), ...others]), 'a', link)).replace(` Quelqu'un peut relire ? ${link}`, '');
  assert.equal(after(5, part('b', 'Enquête', 0)), '« Contexte », c\'est écrit : 5 pages. Il nous reste 1 partie à écrire.', 'tout n\'est pas écrit : l\'autre n\'a pas encore de pages prévues');
  assert.equal(after(0, part('b', 'Enquête', 8), part('c', 'Bilan', 3)), '« Contexte », c\'est écrit. Il nous reste 11 pages.', 'dite écrite sans y avoir compté de pages');

  // Qui fait quoi, puis où en est le travail
  const w = screen([part('a', 'Contexte', 5, 5, by('lea')), part('b', 'Enquête', 8, 2, by('hugo')), part('c', 'Bilan', 3, 0, by('ines')), part('d', 'Annexes', 0)], {}, { t: { t1: { n: 'Bibliographie', o: 1 } } });
  const where = s => flat(G.sayWhere(s, G.sums(s.chapters), T)).split('\n');
  assert.deepEqual(where(w), ['Dossier, à rendre le 18 janvier : 7 pages sur 16.', 'Écrit : Contexte', 'En cours : Enquête', 'Pas commencé : Bilan', 'À prendre : Annexes', 'À finir pour le 10 janvier.'], 'sans pages prévues, une partie à prendre n\'a pas de « 0 page »');
  assert.deepEqual([where({ ...w, deadline: '2026-12-20' })[0], where({ ...w, deadline: '2026-12-20' }).pop()], ['Dossier : 7 pages sur 16.', 'À prendre : Annexes'], 'une date passée ne s\'annonce plus');
  assert.equal(where({ ...w, deadline: '2027-01-31', deadlineMonth: true, documentTitle: '' })[0], 'Notre travail, à rendre en janvier 2027 : 7 pages sur 16.');
  const blank = n => where(screen([part('a', 'Contexte', 0, n), part('b', 'Bilan', 0)]))[0];
  assert.deepEqual([blank(0), blank(1), blank(3)], ['Dossier, à rendre le 18 janvier.', 'Dossier, à rendre le 18 janvier : déjà 1 page.', 'Dossier, à rendre le 18 janvier : déjà 3 pages.'], 'jamais « 0 page sur 0 »');
  assert.deepEqual(where(screen([part('a', 'Contexte', 5, 5)])), ['Dossier, à rendre le 18 janvier : 5 pages sur 5.', 'Écrit : Contexte'], 'tout est écrit : plus rien à finir');
  const plan = s => flat(G.sayPlan(s, T)).split('\n');
  assert.deepEqual(plan(w), ['Qui fait quoi dans « Dossier » :', 'Hugo : Enquête', 'Inès : Bilan', 'À prendre : Annexes, Bibliographie', 'Tout est à finir pour le 10 janvier. Rien n\'est figé, on peut encore changer.'], 'ce qui est écrit n\'est plus à répartir');
  assert.deepEqual([null, '2026-12-20'].map(deadline => plan({ ...w, deadline }).pop()), Array(2).fill('Rien n\'est figé, on peut encore changer.'), 'sans date, ou une fois passée');
  // Une partie, ou une tâche, qui a sa date à elle la dit ; rendre se fait le jour du rendu
  const own = screen([part('a', 'Contexte', 5, 5, by('lea')), part('b', 'Enquête', 8, 2, by('hugo')), part('d', 'Conclusion', 2, 0, { due: '2026-12-31' })], {},
    { t: { t1: { n: 'Bibliographie', o: 1 }, t2: { n: 'Mise en page', o: 2, who: { hugo: true }, d: '2027-01-15' }, t3: { n: 'Dépôt du fichier', o: 3, who: { lea: true } } } });
  assert.deepEqual(plan(own).slice(1), ['Léa : Dépôt du fichier (18 janvier)', 'Hugo : Enquête, Mise en page (15 janvier)', 'À prendre : Conclusion (31 décembre), Bibliographie', 'Le reste est à finir pour le 10 janvier. Rien n\'est figé, on peut encore changer.']);
  assert.deepEqual(where(own).slice(2), ['En cours : Enquête', 'À prendre : Conclusion (2 pages, 31 décembre)', 'Le reste est à finir pour le 10 janvier.']);
  G.give(own.chapters, 'b', 'due', '2027-01-05');
  assert.deepEqual([where(own).slice(2), plan(own).pop()], [['En cours : Enquête (5 janvier)', 'À prendre : Conclusion (2 pages, 31 décembre)'], 'Rien n\'est figé, on peut encore changer.'], 'chaque partie a sa date : plus de « reste »');
  for (const id of ['a', 'b', 'd']) G.mark(own, id, 'ok', T);
  assert.deepEqual(where(own).slice(1), ['Écrit : Contexte, Enquête, Conclusion', 'Reste à faire : Bibliographie, Mise en page, Dépôt du fichier.'], 'tout est écrit : ce qui ne se compte pas en pages reste à faire');
  const loads = s => flat(G.sayLoads(G.loadsOf(s)));
  assert.equal(loads(w), 'Vous avez fini, Hugo 6 pages, Inès 3', 'le mot « pages » va à la première personne qui en a');
  assert.equal(loads(screen([part('a', 'Contexte', 1, 0, by('lea', 'hugo'))], {}, { t: { t1: { n: 'Dépôt', o: 1, who: { ines: true } } } })), 'Vous 0,5 page, Hugo 0,5, Inès 1 tâche');
  assert.equal(loads(screen([])), 'Vous rien, Hugo rien, Inès rien');
  // La réponse à une invitation dont la date est passée
  assert.deepEqual(['2027-01-05', T, '2026-12-27'].map(day => flat(G.sayYes({ rows: [{ title: 'Bilan' }], tasks: [], pages: 3, by: day }, T))), ['Ça me va pour « Bilan », 3 pages, pour le 5 janvier.', 'Ça me va pour « Bilan », 3 pages, pour le 28 décembre.', 'Ça me va pour « Bilan », 3 pages.']);

  // L'invitation : le plan, les prénoms, les dates. Rien de ce qui a été écrit, ni l'adresse du document
  const x = screen([part('a', 'Contexte', 6, 2.5, by('lea')), part('b', 'Enquête', 8, 7.5, { ...by('hugo'), docFile: 'g_secret', docPages: 7.5, docKey: 'enquete' }), part('c', 'Bilan', 3)],
    { deadline: '2027-01-31', deadlineMonth: true, link: 'https://exemple.fr/doc', docFiles: { g_secret: { name: 'Brouillon de Hugo', gdoc: 'secret' } }, docIgnore: ['notes'], activity: { [T]: 10 }, journal: { [T]: [{ p: 1, n: 'une note' }] } }, { days: { [T]: { b: 7.5, a: 2.5 } } });
  const inv = G.inviteOf(G.toShared(x, 'lea'), { id: 'gabcdef', here: { lea: true }, code: 'K7MP4XQT', course: '' }, T);
  assert.deepEqual([inv.d, inv.e], ['', '2027-01-18'], 'on ne connaît que le mois : pas de jour de rendu inventé, mais le jour où tout doit être écrit');
  assert.deepEqual(inv.p.map(r => [r.t, r.n, r.k]), [['Contexte', 6, undefined], ['Enquête', 8, undefined], ['Bilan', 3, undefined]]);
  assert.ok(!/2\.5|7\.5|exemple|secret|Brouillon|note/.test(JSON.stringify(inv)), 'ni les pages faites, ni le lien du document, ni sa fiche, ni un journal');
  assert.deepEqual(G.readInvite(clone(inv)).people.map(p => [p.name, p.here]), [['Léa', true], ['Hugo', false], ['Inès', false]]);
  assert.equal(flat(G.sayInvite(x, T, 'rapport', link, 'K7MP4XQT')), `Voici le plan de notre rapport « Dossier » : 17 pages, à rendre en janvier 2027. Il reste une partie à prendre. Pour voir, sans compte : ${link} (code K7MP 4XQT)`);
  const call = (chapters, more) => flat(G.sayInvite(screen(chapters, more), T, 'rapport', link, 'K7MP4XQT')).split(' Pour voir')[0];
  assert.equal(call([part('a', 'Un', 4), part('b', 'Deux', 0)]), 'Voici le plan de notre rapport « Dossier » : 4 pages, à rendre le 18 janvier. Il reste des parties à prendre.');
  assert.equal(call([part('a', 'Un', 4, 0, by('lea'))], { deadline: '2026-12-20' }), 'Voici le plan de notre rapport « Dossier » : 4 pages. Chaque partie a un prénom, et tout peut encore changer.', 'la date est passée');
  assert.equal(call([part('a', 'Un', 4, 4)]), 'Voici le plan de notre rapport « Dossier » : 4 pages, à rendre le 18 janvier. Tout est écrit.', 'plus rien n\'est à prendre');
  assert.equal(call([]), 'Voici le groupe de notre rapport « Dossier » : à rendre le 18 janvier. Le plan reste à faire.', 'le plan est vide');
  // Juste après l'avoir créé, on sait qui a posé le plan
  assert.deepEqual([[part('a', 'Un', 4)], []].map(l => flat(G.sayInvite(screen(l), T, 'rapport', link, 'K7MP4XQT', true)).split(' « ')[0]), ['J\'ai posé le plan de notre rapport', 'J\'ai ouvert un groupe pour notre rapport']);
  G.give(x.chapters, 'c', 'who', ['ines']);
  assert.equal(flat(G.sayInvite({ ...x, documentTitle: '', deadline: null, deadlineMonth: false }, T, 'livre', link, 'K7MP4XQT')), `Voici le plan de notre livre : 17 pages. Chaque partie a un prénom, et tout peut encore changer. Pour voir, sans compte : ${link} (code K7MP 4XQT)`, 'sans titre ni date');
}

// ── La copie que je garde en quittant le groupe ──
{
  const s = screen([part('a', 'Contexte', 6, 2, { ...by('lea'), due: '2027-01-05', docFile: 'g_doc', docPages: 2, docWords: 500, docKey: 'contexte' }), divided('b', 'Enquête', [['b1', 'Terrain', 4, 3, by('hugo')], ['b2', 'Analyse', 4, 1, by('lea', 'hugo')]], { review: 'sent', reviewDate: T, reviewBy: 'hugo' })],
    { link: 'https://exemple.fr/doc', docFiles: { g_doc: { name: 'Notre texte' } }, docIgnore: ['notes'], syncLog: [{ d: T }], journal: { [T]: [{ p: 1, n: 'à moi' }] }, writer: { on: true, own: { a: true }, off: { b1: 2 }, moves: ['x'], layout: { size: 12 } } },
    { days: { [T]: { a: 2, b1: 3, b2: 1 } } });
  s.activity[T] = 6;
  const solo = G.soloOf(s);
  assert.deepEqual([solo.group, solo.link, solo.docFiles, solo.docIgnore, solo.syncLog], [undefined, '', {}, [], []], 'ni le lien du document, ni sa fiche ne suivent');
  assert.ok(!/who|due"|review|doc(File|Pages|Words|Key)"/.test(JSON.stringify(solo.chapters)), 'ni prénoms, ni dates de chacun, ni document');
  assert.deepEqual(G.sums(solo.chapters), { total: 14, written: 6 }, 'le plan et ses pages, tels quels');
  assert.deepEqual([solo.activity, solo.journal], [{ [T]: 2.5 }, s.journal], 'le calendrier ne garde que mes pages : une partie à deux se partage');
  assert.deepEqual([solo.writer.on, solo.writer.own, solo.writer.off, solo.writer.moves, solo.writer.layout], [null, {}, {}, [], { size: 12 }]);
  assert.deepEqual([s.link, s.chapters[0].who, s.group.me], ['https://exemple.fr/doc', ['lea'], 'lea'], 'le projet du groupe n\'en est pas changé');
}

// ── Une partie retirée, puis remise ; des pages sans partie ──
{
  const s = plus(plus(screen([part('a', 'Contexte', 6, 0, by('lea')), part('b', 'Enquête', 8, 0, by('hugo'))]), 'a', 1), 'b', 2);
  const base = G.toShared(s, 'lea');
  s.chapters.pop();
  const gone = G.toShared(s, 'lea', base, T);
  assert.deepEqual(G.goneOf(gone).map(x => [x.title, x.pages, x.by, x.d]), [['Enquête', 2, 'lea', T]], 'retirée, elle garde ses pages, et l\'on sait qui et quand');
  const without = { ...s, ...G.fromShared(gone, s, 'lea') };
  assert.deepEqual([G.sums(without.chapters), G.sheetOf(without, 'b', T), end(without, 'b')], [{ total: 6, written: 1 }, null, '']);
  assert.deepEqual(G.dayParts(without, T), { n: 3, parts: [{ id: '', title: '', n: 2 }, { id: 'a', title: 'Contexte', n: 1 }] }, 'ses pages restent dans la journée');
  assert.equal(card(without), '1 page sur 6 | 1 page aujourd\'hui. Il vous reste 5 pages, pour le 10 janvier. [+1 page]');
  const back = clone(gone);
  delete back.p.b.gone;
  const again = { ...s, ...G.fromShared(G.cleanShared(back), s, 'lea') };
  assert.deepEqual([end(again, 'b'), G.sums(again.chapters), G.dayParts(again, T).parts[0]], ['Hugo', { total: 14, written: 3 }, { id: 'b', title: 'Enquête', n: 2 }], 'remise, elle retrouve son prénom et ses pages');

  // Des pages dont on ne sait pas la partie comptent pour le groupe, pas pour ma carte
  const loose = screen([part('a', 'Contexte', 6, 0, by('lea'))], { activity: { [T]: 2 } });
  const shown = { ...loose, ...G.fromShared(G.toShared(loose, 'lea'), loose, 'lea') };
  assert.deepEqual([G.dayParts(shown, T).parts, card(shown)], [[{ id: '', title: '', n: 2 }], '0 page sur 6 | Il vous reste 6 pages, pour le 10 janvier. [+1 page]']);
}

// ── Le plan change de forme : chaque partie garde qui s'en charge, sa date, et où elle en est ──
{
  let n = 0;
  const id = () => `n${++n}`;
  const bare = () => ({ off: {}, own: {}, moves: [] });
  const more = (at, s) => Plan.add(s, { id: 'z', title: 'Neuve', target: 5 }, at);
  /** Ce que dit chaque partie, d'elle-même ou par son chapitre : « Hugo, 01-05, écrit ». Puis les pages écrites, et le total. */
  const told = s => ({
    ...Object.fromEntries(G.leaves(s.chapters).map(l => [l.title, [l.who.map(u => G.nameOf(s.group.m, u)).join(' et ') || 'personne', l.due.slice(5), { sent: 'écrit', ok: 'relu' }[l.review]].filter(Boolean).join(', ')])),
    pages: Object.values(G.sums(s.chapters)).reverse().join(' sur '),
  });
  /** « Enquête » est à Hugo pour le 5 janvier : ses deux sous-parties ne le disent pas, elles la suivent. « Bilan » est à Inès, « Annexes » à personne. */
  const plan = (review = '', own = {}) => {
    const s = screen([divided('e', 'Enquête', [['t', 'Terrain', 4, 4], ['a', 'Analyse', 6, 3, own]], { who: ['hugo'], due: '2027-01-05' }), part('b', 'Bilan', 3, 1, by('ines')), part('c', 'Annexes', 2)]);
    if (review) G.mark(s, 'e', review, T);
    return s;
  };
  /** Le geste, ce que disent les parties après, et les champs qui partent vers le groupe (« -e.due » : effacé). « Annuler » les remet tous. */
  const after = (s, fn) => {
    const seen = shared => clone(G.fromShared(shared, s, 'lea').chapters).map(c => ({ ...c, ex: 0 }));      // ex : une partie créée puis défaite, dont les pages iraient à son chapitre
    const before = G.toShared(s, 'lea', null, T);
    assert.ok(fn(s.chapters).ok);
    const now = G.toShared(s, 'lea', before, T);
    assert.deepEqual(seen(G.revert(before, now, now, 'lea', T).shared), seen(before));
    return [told(s), G.changes(before, now).map(o => (o.op === 'del' ? '-' : '') + o.path.slice(1).join('.')).sort().join(' ')];
  };
  const all = { Terrain: 'Hugo, 01-05', Analyse: 'Hugo, 01-05', Bilan: 'Inès', Annexes: 'personne', pages: '8 sur 15' };
  const wrote = { ...all, Terrain: 'Hugo, 01-05, écrit', Analyse: 'Hugo, 01-05, écrit', pages: '8 sur 12' };
  assert.deepEqual([told(plan()), told(plan('sent'))], [all, wrote]);

  // Une sous-partie devient un chapitre : elle emporte ce que le sien disait d'elle. Lui le dit encore pour l'autre, et rien d'autre ne part
  assert.deepEqual(after(plan(), c => Plan.toChapter(c, 't')), [all, 't.due t.o t.up t.who.hugo']);
  assert.deepEqual(after(plan('sent'), c => Plan.toChapter(c, 'a'))[0], wrote);
  // Rangée dans un autre chapitre, elle ne prend rien à lui, et lui rien à elle ; ce qu'il était reste à Inès
  const { Bilan, ...rest } = wrote;
  assert.deepEqual(after(plan('sent'), c => Plan.placeSub(c, 't', 'b', Infinity, () => 'b0')), [{ ...rest, 'Bilan, début': 'Inès' }, 'b.targetPages b0 t.due t.o t.review t.reviewBy t.reviewDate t.up t.who.hugo']);
  // Un chapitre entier qui rejoint « Enquête », dite écrite : il n'est ni à Hugo, ni pour le 5, ni écrit ; les deux qui y étaient le restent
  assert.deepEqual(after(plan(), c => Plan.toSub(c, 'c', 'e', id)), [all, '-e.due -e.who.hugo a.due a.who.hugo c.up t.due t.who.hugo']);
  for (const x of ['b', 'c']) assert.deepEqual(after(plan('sent'), c => Plan.toSub(c, x, 'e', id))[0], wrote);
  // Et « Enquête », découpée, qui rejoint « Bilan »
  assert.deepEqual(after(plan('sent'), c => Plan.toSub(c, 'e', 'b', id))[0], { ...rest, 'Bilan, début': 'Inès' });
  // Une partie de plus revient à la personne du chapitre, pour sa date, si c'est la même pour toutes. Elle est à écrire, et ses pages comptent
  assert.deepEqual(after(plan(), c => more({ in: 'e' }, c)), [{ ...all, Neuve: 'Hugo, 01-05', pages: '8 sur 20' }, 'z']);
  assert.deepEqual(after(plan('sent'), c => more({ after: 't' }, c))[0], { ...wrote, Neuve: 'Hugo, 01-05', pages: '8 sur 17' });
  assert.deepEqual(after(plan('', by('ines')), c => more({ in: 'e' }, c)), [{ ...all, Analyse: 'Inès, 01-05', Neuve: 'personne, 01-05', pages: '8 sur 20' }, '-e.who.hugo t.who.hugo z']);
  // Les deux moitiés d'une partie découpée disent ce qu'elle disait
  assert.deepEqual(after(plan(), c => Plan.split(c, 'b', ['Un', 'Deux'], id))[0], { Terrain: all.Terrain, Analyse: all.Analyse, Un: 'Inès', Deux: 'Inès', Annexes: 'personne', pages: '8 sur 15' });
  let s = plan(); G.mark(s, 'b', 'ok', T); Plan.split(s.chapters, 'b', ['Un', 'Deux'], id);
  assert.deepEqual([told(s).Un, told(s).Deux, told(s).pages], ['Inès, relu', 'Inès, relu', '8 sur 13']);
  // Un chapitre dont tout est parti n'est plus à personne : ce qu'on y range ensuite ne devient ni à Hugo, ni écrit
  s = plan('sent'); for (const x of ['t', 'a']) Plan.toChapter(s.chapters, x); Plan.toSub(s.chapters, 'c', 'e', id);
  assert.deepEqual(told(s), { ...wrote });
  // Fusionnées : les deux personnes s'en chargent, pour la plus proche des deux dates
  assert.deepEqual(after(plan('', { who: ['ines'], due: '2027-01-03' }), c => Plan.merge(c, bare(), 'a')), [{ Terrain: 'Hugo et Inès, 01-03', Bilan: 'Inès', Annexes: 'personne', pages: '8 sur 15' }, 'a.gone a.into t.due t.targetPages t.who.hugo t.who.ines']);
  // écrite si les deux l'étaient, relue de même ; sinon il ne reste à écrire que ce qui restait à l'autre
  for (const [t, a, said, pages] of [['sent', 'sent', ', écrit', '8 sur 12'], ['ok', 'sent', ', écrit', '8 sur 12'], ['sent', 'ok', ', écrit', '8 sur 12'], ['ok', 'ok', ', relu', '8 sur 12'], ['sent', '', '', '8 sur 15'], ['', 'sent', '', '8 sur 12']]) {
    s = plan(); G.mark(s, 't', t, T); G.mark(s, 'a', a, T);
    const x = after(s, c => Plan.merge(c, bare(), 'a'))[0];
    assert.deepEqual([x.Terrain, x.pages], [`Hugo, 01-05${said}`, pages], `${t} et ${a}`);
  }
  // La dernière sous-partie rend tout à son chapitre, même ce qu'il ne disait plus lui-même
  s = plan('sent'); Plan.toSub(s.chapters, 'c', 'e', id); for (const x of ['c', 'a', 't']) Plan.remove(s.chapters, bare(), x);
  assert.deepEqual(told(s), { Enquête: 'Hugo, 01-05, écrit', Bilan: 'Inès', pages: '5 sur 7' });
  // Seule·e, la relecture d'un chapitre ne regarde que lui : elle y reste
  s = [divided('e', 'Enquête', [['t', 'Terrain', 4, 4], ['a', 'Analyse', 6, 3]], { review: 'sent', reviewDate: T })];
  Plan.toChapter(s, 't'); more({ in: 'e' }, s);
  assert.deepEqual([s[0].review, s[0].subsections.map(x => x.review), s[1].review], ['sent', [undefined, undefined], undefined]);
}

// ── La nuit où l'heure change, un jour reste un jour ──
{
  const tz = process.env.TZ;
  process.env.TZ = 'Europe/Paris';
  assert.equal(new Date(2027, 2, 29).getTimezoneOffset() - new Date(2027, 2, 28).getTimezoneOffset(), -60, 'cet essai se fait à l\'heure de Paris');
  for (const [sunday, due] of [['2027-03-28', '2027-05-30'], ['2026-10-25', '2026-12-27']]) {
    const monday = addDays(sunday, 1);
    const s = plus(screen([part('a', 'Contexte', 12, 0, { ...by('lea'), due: sunday })], { deadline: due, dueFrom: sunday, trackedSince: addDays(sunday, -20) }), 'a', 1, sunday);
    assert.match(pace(s, sunday), /^Notre rythme \| 1 page cette semaine/);
    assert.match(pace(s, monday), /^Notre rythme \| 1 page la semaine dernière/, 'écrite le dimanche, elle est de la semaine d\'avant dès le lundi');
    assert.deepEqual([end(s, 'a', sunday).includes('passée'), end(s, 'a', monday).includes('passée')], [false, true]);
    assert.match(card(s, sunday), /1 page aujourd'hui\./);
    assert.match(card(s, monday), /La date de « Contexte » est passée/);
    assert.match(G.sayNews([{ k: 'plan', added: 0, gone: 1 }], sunday, s, monday), /^Depuis hier/);
    assert.deepEqual([G.isShort(s, monday), G.isShort({ ...s, dueFrom: addDays(sunday, 1) }, monday)], [false, true], 'soixante-trois jours, puis soixante-deux');
  }
  if (tz === undefined) delete process.env.TZ; else process.env.TZ = tz;
}

// ── Les mots d'un groupe, et les pages d'un jour (work.js, core.js) ──
{
  const lines = (o, k = '') => Object.entries(o).flatMap(([x, v]) => (typeof v === 'string' ? [[k + x, v]] : v && typeof v === 'object' ? lines(v, `${k}${x}.`) : []));
  for (const t of WORK_TYPES) {
    const w = teamWords(t);
    assert.ok(w.team && w.type === t, 'on sait que ce sont les mots d\'un groupe');
    for (const k of ['my', 'myl', 'plan', 'bilan', 'tell', 'follow', 'change', 'shelf', 'advance']) assert.match(w[k], /\b(notre|nos)\b/i, `${t}, ${k} : « ${w[k]} »`);
    assert.ok(!/\bm(a|on|es)\b/i.test([w.my, w.myl, w.plan, w.pace, w.bilan, w.tell, w.follow, w.change, w.shelf, w.advance, w.dl.myDate, w.dl.aimedFor].join(' ')), `${t} : « notre » partout où l'écran parle du travail`);
    assert.deepEqual(lines(w).map(([k]) => k).filter(k => k !== 'team').sort(), [...new Set([...lines(wordsFor(t)).map(([k]) => k), ...lines(w).map(([k]) => k)])].filter(k => k !== 'team').sort(), `${t} : aucun mot ne manque`);
    assert.ok(!lines(w).some(([, v]) => /[–—]|undefined/.test(v)), t);
  }
  assert.deepEqual(['these', 'memoire', 'livre', 'rapport', 'autre'].map(t => teamWords(t).my), ['Notre thèse', 'Notre mémoire', 'Notre livre', 'Notre travail', 'Notre travail'], 'un rapport à plusieurs se dit « notre travail »');
  assert.equal(wordsFor('these').my, 'Ma thèse', 'seul, rien ne change');

  // Ce que chaque partie a reçu ce jour-là : la plus servie d'abord ; ni ce qu'on ne sait pas, ni ce qui a été retiré
  const s = screen([part('a', 'Contexte', 12, 4, { ex: ['z'] }), part('b', 'Enquête', 8, 3)], { activity: { [T]: 5.5 } }, { days: { [T]: { b: 1, a: 1, z: 1.5, c: -1, _: 3 } } });
  assert.deepEqual([partsOn(s, T), partsOn(s, addDays(T, 1)), partNow(s, 'z')], [[{ s: 'a', p: 2.5 }, { s: 'b', p: 1 }], [], 'a'], 'une partie réunie à une autre la suit');
  assert.equal(looseOn({ ...s, group: { ...s.group, days: { [T]: { a: 2.5, _: 3 } } } }, T), 3);
  // On ne reprend à un jour que ce qu'il a : le reste date d'un autre
  assert.deepEqual([notePart(s, T, 'b', 2), s.group.days[T].b], [2, 3]);
  assert.deepEqual([notePart(s, T, 'b', -5), s.group.days[T].b], [-3, 0], 'trois pages reprises, pas cinq');
  assert.deepEqual([notePart(s, T, 'b', -1), notePart(s, addDays(T, 1), 'b', -1), s.group.days[addDays(T, 1)]], [0, 0, undefined], 'plus rien à reprendre');
  assert.deepEqual([notePart(s, T, '', 1), notePart(s, T, 'b', 0), s.journal], [0, 0, {}], 'le journal de chacun n\'en garde rien');
  // Un jour corrigé à la baisse : ses parties n'en disent pas plus que lui
  const day = (activity, parts) => { const x = screen([part('a', 'Contexte', 12), part('b', 'Enquête', 8)], { activity: { [T]: activity } }, { days: { [T]: parts } }); fitParts(x, T); return G.toShared(x, 'lea').days[T]; };
  assert.deepEqual(day(2, { a: 3, b: 1 }), { a: 1, b: 1 }, 'la plus servie cède d\'abord');
  assert.deepEqual(day(0.5, { a: 3, b: 1 }), { b: 0.5 });
  assert.deepEqual(day(0, { a: 3, b: 1 }), undefined);
  assert.deepEqual(day(5, { a: 3, b: 1 }), { a: 3, b: 1, _: 1 }, 'corrigé à la hausse, le reste est sans partie');
  assert.deepEqual([day(2, { a: 3, b: -1 }), day(-1, { a: 1, b: -2 })], [{ a: 3, b: -1 }, { a: 1, b: -2 }], 'un document relu a pris à l\'une ce qu\'il donne à l\'autre : le compte est juste, rien ne bouge');
  assert.deepEqual(day(1, { a: 3, b: -1 }), { a: 2, b: -1 }, 'corrigé d\'une page, il en rend une, pas deux');
}

// ── La fenêtre du groupe (equipe.js), sans navigateur : on y ouvre un écran, on y touche un bouton, et on lit ce qu'il montre ──
const win = { s: null, today: T, said: [], nodes: {}, n: 0 };          // ce qui est à l'écran, le jour, les messages brefs, et la page réduite à ses boîtes
const node = () => {
  const cls = new Set(['hidden']), on = {};
  return { on, dataset: {}, style: {}, textContent: '', innerHTML: '', value: '', scrollHeight: 0, querySelectorAll: () => [], querySelector: node, closest: () => null, contains: () => false,
    classList: { contains: c => cls.has(c), add: c => cls.add(c), remove: c => cls.delete(c), toggle: (c, v) => { if (v) cls.add(c); else cls.delete(c); } },
    addEventListener: (k, f) => { on[k] = f; }, focus() {}, setAttribute() {}, removeAttribute() {}, scrollIntoView() {} };
};
globalThis.document = { getElementById: id => win.nodes[id] || (win.nodes[id] = node()), activeElement: null, baseURI: 'https://exemple.fr/' };
const team = createEquipe({ commun: { free: async () => true, create: async shared => { win.sent = clone(shared); return { id: 'g', code: 'K7MP4XQT' }; } }, partage: { arrival: async () => 'g', tell: async () => {} }, today: () => win.today, words: wordsFor, current: () => 'g', stateOf: () => win.s, doc: () => null, room: () => true, wrote: () => win.wrote, copy: async s => s, store: async () => 'copie', forget() {}, settle() {},
  account: () => 'moi', firstName: () => '', type: () => 'rapport', mine: id => (win.own && (!id || id === win.own.id) ? win.own : null), texts: async (...x) => { win.asked = x.slice(1); return win.kept || null; }, give: async (...x) => { win.given = x; }, newId: () => `n${++win.n}`, isText: t => t.length > 200, linkHost: () => 'Google Docs', linkDoc: link => { win.linked = link; }, readPlan: t => t.split('\n').filter(Boolean).map(title => ({ id: `r${++win.n}`, title, targetPages: 0, writtenPages: 0, subsections: [] })), get: () => null, set() {}, open: async () => {},
  change(fn, said = '') { fn(win.s); if (said) win.said.push(flat(said)); }, remind: () => ({ url: 'https://exemple.fr' }),
  ui: { esc: t => t.replace(/&/g, '&amp;').replace(/</g, '&lt;'), fmt1: n => String(tenth(n)).replace('.', ','), typo, icon: () => '', toast: t => win.said.push(flat(t)),
    openModal: id => win.nodes[id].classList.remove('hidden'), closeModal: id => { win.nodes[id].classList.add('hidden'); win.nodes[id].on['modal-close'](); } } });
const isOpen = () => !win.nodes.eqModal.classList.contains('hidden');
const touch = (eq, v = '') => win.nodes.eqModal.on.click({ target: { closest: () => ({ dataset: { eq, v }, classList: node().classList, closest: () => null }) } });
/** Tout ce qui se lit dans la fenêtre, morceau par morceau : le titre, puis le reste. */
const read = () => [win.nodes.eqTitle.textContent, ...win.nodes.eqBody.innerHTML.split(/<[^>]*>/)].map(t => flat(t.replace(/&lt;/g, '<').replace(/&amp;/g, '&')).trim()).filter(Boolean);
{
  const show = (s, open) => { win.s = clone(s); win.s.group.code = 'K7MP4XQT'; win.said = []; open(); return read(); };
  const s = screen([part('a', 'Contexte', 8, 3, by('lea')), part('b', 'Bilan', 0, 3, by('hugo')), part('c', 'Sources', 0, 0, by('ines')), divided('d', 'Enquête', [['d1', 'Terrain', 4], ['d2', 'Analyse', 5]])]);
  const line = id => show(s, () => team.part(id))[1];
  // Des pages sans nombre prévu, et rien du tout : ni « sur 0 », ni « 0 page »
  assert.deepEqual(show(s, team.team).slice(1, 9), ['Léa', '(vous)', 'Contexte, 3 pages sur 8', 'Hugo', 'pas encore de compte', 'Bilan, 3 pages', 'Inès', 'pas encore de compte']);
  assert.equal(read()[9], 'Sources');
  assert.deepEqual(['a', 'b', 'c', 'd', 'd1'].map(line), ['3 pages sur 8', '3 pages', 'Pas encore de pages prévues', '9 pages, en 2 sous-parties, à prendre', '4 pages, à prendre']);
  // C'est écrit : le total suit, et une partie sans page notée le dit au lieu d'annoncer zéro
  assert.deepEqual(show(s, () => team.said('a')).slice(0, 2), ['« Contexte » est écrit', '3 pages : le travail en fera 15. Dites-le au groupe, pour que quelqu\'un d\'autre relise.']);
  assert.equal(show(s, () => team.said('c'))[1], 'Aucune page n\'y est notée : si elle en a, ajoutez-les dans le plan. Dites-le au groupe, pour que quelqu\'un d\'autre relise.');
  G.mark(s, 'a', 'sent', T); G.mark(s, 'c', 'ok', T);
  assert.deepEqual(['a', 'c'].map(line), ['3 pages', 'Aucune page notée']);
  assert.deepEqual(show(s, team.team).filter(t => /^(Contexte|Sources)/.test(t)), ['Contexte, écrit', 'Sources, relu']);
  const solo = screen([part('a', 'Contexte', 8, 3), part('c', 'Sources', 2)], {}, { m: people('Léa') });
  show(solo, () => { team.said('a'); team.said('c'); });
  assert.deepEqual([win.said, isOpen()], [['« Contexte » est écrit : 3 pages.', '« Sources » est écrit.'], false], 'personne à qui le dire');
  // Une journée corrigée : ce qui a été retiré se dit, sans signe moins ; et « Rien de noté » n'est jamais au-dessus d'une liste
  const on = days => { const x = clone(s); x.group.days = { [T]: days }; x.activity = { [T]: tenth(Object.values(days).reduce((n, v) => n + v, 0)) }; return show(x, () => team.day(T)).slice(1, -1); };
  assert.deepEqual([on({ a: 2, b: -1 }), on({ b: -2.5 }), on({ a: 1, b: -1 }), on({})], [['1 page ensemble', 'Contexte', '2 pages', 'Bilan', '1 page de moins'], ['2,5 pages de moins, en tout', 'Bilan', '2,5 pages de moins'],
    ['Autant de pages ajoutées que retirées.', 'Contexte', '1 page', 'Bilan', '1 page de moins'], ['Rien de noté ce jour-là.']]);
  // La place d'Inès, la place de Hugo
  const out = async (u, how, here = true) => { show(s, () => { if (here) win.s.group.here[u] = true; team.team(); touch('person', u); touch('out'); }); const all = read(); touch(how); await new Promise(setImmediate); return [all[0], all.some(t => /Libérer seulement/.test(t)), ...win.said]; };
  assert.deepEqual([await out('ines', 'free'), await out('hugo', 'free')], [['Retirer Inès du groupe ?', true, 'La place d\'Inès est libre.'], ['Retirer Hugo du groupe ?', true, 'La place de Hugo est libre.']]);
  assert.deepEqual([await out('hugo', 'go', false), read()[0]], [['Retirer Hugo du groupe ?', false, 'Hugo n\'est plus dans le groupe.'], 'Le groupe'], 'un prénom sans compte n\'a pas de place à libérer');
  assert.deepEqual([await out('hugo', 'go'), read()], [['Retirer Hugo du groupe ?', true], ['Hugo n\'est plus dans le groupe', 'Avec le lien déjà envoyé, on peut encore entrer. Pour que ce ne soit plus possible, changez le code : les personnes qui ont leur compte dans le groupe y restent.', 'Garder ce code', 'Changer le code']],
    'retirer un compte ne ferme pas la porte : on le dit, et on propose de la fermer');
  // Mon prénom : se tromper se répare, sauf quand il n'y a que mon compte
  const mine = here => { show(s, () => { Object.assign(win.s.group.here, here); team.team(); touch('person', 'lea'); }); return read().filter(t => /^(Corriger|Ce n'est pas moi|Quitter)/.test(t)); };
  assert.deepEqual([mine({ hugo: true }), mine({})], [['Corriger le prénom', 'Ce n\'est pas moi', 'Quitter le groupe'], ['Corriger le prénom', 'Quitter le groupe']]);
  // Un autre code : le lien déjà envoyé meurt, on le demande d'abord
  show(s, () => { team.team(); touch('renew'); });
  assert.deepEqual([read()[0], read().slice(-2)], ['Changer le code ?', ['Garder ce code', 'Changer le code']]);
  // Je crée le groupe : « J'ai posé le plan ». Le lien renvoyé plus tard, par n'importe qui : « Voici le plan »
  const type = (id, value) => win.nodes.eqModal.on.input({ target: { id, value, tagName: 'INPUT', removeAttribute() {} } });
  const next = async () => { win.nodes.eqModal.on.submit({ preventDefault() {} }); await new Promise(setImmediate); return read(); };
  win.s = null;
  team.create(); type('eqAbout', 'Les vignes'); type('eqMe', 'Léa'); type('eqWith', 'Hugo, Inès');
  await next(); await next();
  assert.equal((await next()).find(t => /Pour voir/.test(t)).split(' : ')[0], 'J\'ai posé le plan de notre travail « Les vignes »');
  assert.deepEqual(Object.values(win.sent.m).map(x => x.n), ['Léa', 'Hugo', 'Inès']);
  assert.equal(show(s, () => team.invite('g')).find(t => /Pour voir/.test(t)).split(' : ')[0], 'Voici le plan de notre travail « Dossier »');
  // Partir d'un projet à soi : son plan, ses pages, et ses textes s'il en a d'écrits ici ; ils ne partent qu'une fois le groupe créé
  {
    const from = async kept => {
      Object.assign(win, { s: null, given: null, sent: null, kept, own: { id: 'main', s: { ...screen([part('a', 'Contexte', 8, 3), part('b', 'Bilan', 5, 1)]), documentTitle: 'Mon rapport', group: null } } });
      team.create(); await new Promise(setImmediate);
      win.nodes.eqModal.on.input({ target: { id: 'eqFrom', checked: true, tagName: 'INPUT', removeAttribute() {} } });
      type('eqMe', 'Léa'); type('eqWith', 'Hugo');
      await next(); await next(); await next();
      return [win.nodes.eqFromAll ? win.nodes.eqFromAll.textContent : '', Object.values(win.sent.p).map(x => [x.title, x.writtenPages]), (win.sent.w || {}).on || false, win.asked, win.given && [win.given[0], win.sent.m[win.given[1]].n, win.given[2]]];
    };
    const kept = { texts: { a: { title: 'Contexte', doc: {} } }, images: {}, writer: { on: true, asked: true, own: { a: true }, off: { a: 1 } } };
    assert.deepEqual(await from(null), ['', [['Contexte', 3], ['Bilan', 1]], false, [['a', 'b'], true], null]);
    assert.deepEqual(await from(kept), [', des pages et des textes', [['Contexte', 3], ['Bilan', 1]], true, [['a', 'b'], true], ['g', 'Léa', kept]]);
    Object.assign(win, { own: null, kept: null });
  }
  // Le lien du document, collé avec le plan : ce n'est pas une partie. Il attend la fin, et se lit une fois l'invitation fermée
  {
    const link = 'https://docs.google.com/document/d/abc/edit', note = () => read().join(' ').includes('Votre document ( Google Docs ) se reliera une fois le groupe créé.');
    const paste = async text => { touch('paste'); win.nodes.eqPlan.value = text; return next(); };
    Object.assign(win, { s: null, linked: '', sent: null });
    team.create(); touch('reset'); type('eqMe', 'Léa'); type('eqWith', 'Hugo');
    await next();
    assert.ok(!note());
    await paste(`${link}\nContexte\nBilan`);
    assert.deepEqual([note(), read()[0]], [true, 'Votre plan, même provisoire']);
    touch('unlink');
    assert.ok(!note(), 'on peut y renoncer');
    await paste(link);
    assert.ok(note(), 'un lien seul ne change pas le plan');
    assert.ok((await paste('mot '.repeat(80))).includes('Collez votre plan'), 'tout le texte n\'est pas un plan : on reste là');
    assert.match(flat(win.nodes.eqErr.textContent), /^C'est tout le texte\. Collez seulement les titres/);
    touch('cancel');
    await next(); await next();
    assert.deepEqual([Object.values(win.sent.p).map(x => x.title), win.sent.link || '', win.linked, read().some(t => /le Journal lira votre document/.test(t))], [['Contexte', 'Bilan'], '', '', true]);
    touch('close'); await new Promise(ok => setTimeout(ok, 5));
    assert.equal(win.linked, link);
  }
  // Se répartir, quand il n'y a rien à se répartir ; et quand quelqu'un retire à cet instant la partie qu'on allait confier
  const jobs = { t1: { n: 'Bibliographie', o: 1 } }, all = clone(s);
  all.chapters.forEach(c => G.mark(all, c.id, 'sent', T));
  const share = (x, t = {}) => show({ ...x, group: { ...x.group, t } }, team.split)[1];
  assert.deepEqual([share(all, jobs), share(all), share(screen([]))], ['Tout est écrit : il ne reste que des tâches sans pages.', 'Tout est écrit : il n\'y a plus rien à se répartir.', 'Il n\'y a pas encore de partie dans le plan.']);
  assert.ok(!read().some(t => /rien/.test(t)), 'ni « Vous rien, Hugo rien »');
  show(s, team.split); touch('open', 'b'); win.s.chapters.splice(1, 1); touch('who', 'lea');
  assert.ok(!read().includes('Bilan'));
}

// app.js ne se charge pas hors d'une page : on y prend le texte des fonctions à essayer
const text = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
/** Ces fonctions d'app.js, telles qu'elles y sont écrites. around : ce qu'elles trouvent autour d'elles. */
const fromApp = (around, ...names) => {
  const taken = names.map(name => {
    const at = text.search(new RegExp(`^(function|const) ${name}\\b`, 'm')), line = text.slice(at, text.indexOf('\n', at));
    assert.ok(at >= 0, `app.js, ${name}`);
    return /[;}]( *\/\/.*)?$/.test(line) ? line : text.slice(at, text.indexOf('\n}', at) + 2);
  });
  return new Function(...Object.keys(around), `${taken.join('\n')}\nreturn { ${names.join(', ')} };`)(...Object.values(around));
};

// ── Les messages du plan : après « +1 page », la même journée que sur la carte « Aujourd'hui » ──
{
  const state = screen([part('a', 'Contexte', 8, 3, by('lea', 'hugo')), part('b', 'Bilan', 4, 0, by('lea'))], { writingDays: [1, 2, 3, 4, 5] });
  const said = [], leaf = id => G.leaves(state.chapters).find(l => l.id === id);
  const move = (l, d, count, k = T) => { plus(state, l.id, d, k); return { d, took: d }; };
  const app = fromApp({ ...Core, Groupe: G, state, todayKey: () => T, _less: null, NF1: new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 1 }), toast: t => said.push(flat(t)), takeCheer: () => '', writerOn: () => false, inSetup: () => false, applyDelta: move, pageBack: () => null },
    'myView', 'mine', 'dayPages', 'planDay', 'ownPart', 'capFirst', 'plural', 'fmt1', 'pageWord', 'leafTitle', 'trunc', 'saidOther', 'saidLess', 'saidMore', 'addPage', 'daySaid');
  app.addPage(leaf('a'), 1);
  assert.match(card(state, T, 'a'), /\| 1 page aujourd'hui\. /);
  app.addPage(leaf('b'), 1); app.addPage(leaf('a'), 0.5);
  move(leaf('a'), -1); app.saidLess(leaf('a'), 1, 0);
  assert.match(card(state, T, 'a'), /\| 1,5 page aujourd'hui\. /);
  assert.deepEqual(said, ['+1 page · Contexte (aujourd\'hui : 1 p.)', '+1 page · Bilan (aujourd\'hui : 2 p.)', '+0,5 page · Contexte (aujourd\'hui : 2,5 p.)', '−1 page · Contexte (aujourd\'hui : 1,5 p.)'], 'à deux sur une partie, une page en reste une');
  const k = addDays(T, -1);
  move(leaf('a'), 2, true, k);
  const was = app.planDay(k);
  move(leaf('a'), -1, true, k);
  assert.equal(flat(app.daySaid(k, was)), 'Hier passe de 2 à 1 page', '« 2 pages notées ce jour-là », et l\'on en retire une');
}

// ── La longueur : on tape le nombre que l'écran montre, et on l'y retrouve. Une partie dite écrite y compte ses pages, et ne bouge plus ──
{
  const state = screen([]), said = [], field = { value: '', select() {} };
  const app = fromApp({ ...Core, Groupe: G, Plan, loneLink, state, tenth, typo, totalPages: () => Plan.totalOf(state.chapters), _totalFor: '', _totalWas: {}, document: { getElementById: id => (id === 'totalInput' ? field : { value: 'pages' }), querySelector: () => null }, unitPages: n => Math.round(n),
    uid: () => 'neuf', planMoved() {}, planGrew: t => said.push(t), _addOpen: new Set(), removePart: id => { state.chapters = state.chapters.filter(c => c.id !== id); }, plural: (n, one, many) => (Math.abs(n) >= 2 ? many : one),
    requireReady: () => true, unitOptions: () => '', setText() {}, totalSays() {}, openModal() {}, closeModal() {}, snapshotState() {}, saveNow() {}, render() {}, toast: t => said.push(flat(t)), NF0: new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 }) },
    'totalIn', 'toPlan', 'leastIn', 'totals', 'chapterStats', 'findCh', 'leafSections', 'leavesOf', 'trunc', 'fmtInt', 'pageWord', 'noLength', 'askTotal', 'saveTotal', 'aimTotal', 'stretch', 'rescaleTargets', 'avgTarget', 'addSsInline', 'holdTotal', 'docxDrop');
  const total = () => G.sums(state.chapters).total, goals = () => G.leaves(state.chapters).map(l => (l.ss || l.ch).targetPages);
  /** Toucher la longueur (celle d'un chapitre découpé : son identifiant), taper n : ce que la fenêtre proposait, ce que l'écran montre, ce qui est prévu partie par partie, le message. */
  const type = (n, id) => { app.askTotal(id); const was = field.value; field.value = String(n); app.saveTotal(); return [was, total(), goals(), said.pop() || '']; };
  const start = () => { state.chapters = [part('a', 'Introduction', 10, 6), divided('b', 'Enquête', [['b1', 'Terrain', 6, 2], ['b2', 'Analyse', 4]]), part('c', 'Bilan', 10)]; G.mark(state, 'a', 'sent', T); };
  start();
  assert.deepEqual(type(26), ['26', 26, [10, 6, 4, 10], ''], 'le tableau de bord dit 26 : la fenêtre aussi, et la valider ne change rien');
  assert.deepEqual(type(20), ['26', 20, [10, 4, 3, 7], 'Objectif : 20 pages. Ce qui reste à écrire se partage la différence.']);
  assert.deepEqual(type(30), ['20', 30, [10, 6, 5, 13], 'Objectif : 30 pages. Ce qui reste à écrire se partage la différence.']);
  assert.deepEqual(type(5), ['30', 10, [10, 1, 1, 1], 'Objectif : 10 pages. Les parties suivent en proportion.'], 'moins que ce qui est écrit : le message dit où l\'on en est vraiment');
  start(); G.mark(state, 'b1', 'ok', T);
  assert.deepEqual(type(9, 'b'), ['6', 25, [10, 6, 7, 10], '« Enquête » : 9 pages visées, partagées entre ses sous-parties.'], 'un chapitre dont une sous-partie est relue, à deux pages');
  // Une sous-partie de plus prend ses pages dans son chapitre, à égalité avec les autres ; une partie que le document n'a plus les laisse : la longueur reste la même
  start(); G.mark(state, 'b1', 'ok', T);
  const was = total();
  app.addSsInline('b', { value: 'Limites' });
  assert.deepEqual([was, total(), goals(), said.splice(0)], [22, 22, [10, 6, 2, 2, 10], []]);
  app.docxDrop({ id: 'c', title: 'Bilan' });
  assert.deepEqual([total(), goals(), said.splice(0)], [22, [10, 6, 7, 7], ['« Bilan » n\'est plus dans votre plan.']]);
  start();
  for (const id of ['a', 'b', 'c']) G.mark(state, id, 'sent', T);
  assert.deepEqual([type(12), type(12, 'b')], [['8', 8, [10, 6, 4, 10], 'Tout est écrit : la longueur est celle de ces pages.'], ['2', 8, [10, 6, 4, 10], 'Tout est écrit : la longueur est celle de ces pages.']]);
  // Chaque partie a déjà ses pages, ou rien n'est encore prévu : le nombre demandé est celui qu'on lit
  state.chapters = [part('a', 'Introduction', 4, 6), part('b', 'Enquête', 8, 9.5)];
  assert.deepEqual(type(20), ['16', 20, [8, 12], 'Objectif : 20 pages. Les parties suivent en proportion.']);
  state.chapters = [part('a', 'Introduction', 0, 3), part('b', 'Enquête', 0)];
  assert.deepEqual(type(10), ['', 10, [5, 5], 'Objectif : 10 pages. Les parties suivent en proportion.'], 'à parts égales, les 3 pages écrites comprises');
  // Des plans et des longueurs au hasard : jamais plus d'une demi-page entre ce qu'on a tapé et ce qu'on lit, et ce qu'on prévoyait dans une partie écrite y reste
  let seed = 3;
  const rnd = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
  let near = 0;
  for (let run = 0; run < 600; run++) {
    const leaf = i => [`Partie ${i}`, 1 + rnd(12), rnd(3) ? tenth(rnd(80) / 10) : 0];
    state.chapters = Array.from({ length: 1 + rnd(4) }, (_, i) => (rnd(3) ? part(`p${i}`, ...leaf(i)) : divided(`p${i}`, `Chapitre ${i}`, Array.from({ length: 1 + rnd(3) }, (_, j) => [`p${i}s${j}`, ...leaf(j)]))));
    for (const l of G.leaves(state.chapters)) if (!rnd(3)) G.mark(state, l.id, rnd(2) ? 'sent' : 'ok', T);
    const told = () => JSON.stringify(G.leaves(state.chapters).map(l => [l.id, l.written, l.review, l.review && (l.ss || l.ch).targetPages]));
    const was = told(), least = app.leastIn(state.chapters), n = Math.max(1, least - 2 + rnd(40)), shared = app.aimTotal(n);
    assert.equal(told(), was, `plan ${run}`);
    assert.ok(!shared || n >= least, `plan ${run} : ${n} pages, sous les ${least} qu'il lui faut`);
    if (n < least || G.leaves(state.chapters).every(l => l.review)) continue;
    assert.ok(Math.abs(total() - n) <= 0.5, `plan ${run} : ${n} pages demandées, ${total()} à l'écran`);
    near++;
  }
  assert.ok(near > 400, `${near} longueurs retrouvées`);
}

// ── Une tâche, de la ligne où on la tape au document commun : elle y entre en entier, et n'en fait disparaître aucune autre ──
{
  const room = Number(/id="addJobInput" maxlength="(\d+)"/.exec(readFileSync(new URL('../index.html', import.meta.url), 'utf8'))[1]);
  const state = screen([]), said = [], input = { value: '', focus() {} };
  let n = 100;
  const { addJob } = fromApp({ Groupe: G, state, uid: () => `t${++n}`, document: { getElementById: () => input }, requireReady: () => true, saveNow() {}, updateDashboard() {}, toast: t => said.push(flat(t)) }, 'addJob');
  const typed = 'Relire la bibliographie, vérifier chaque adresse, les dates de consultation, les titres en italique et les deux annexes'.slice(0, room);
  input.value = `  ${typed}`; addJob();
  const kept = () => Object.values(G.toShared(state, 'lea', null, T).t).map(x => x.n);
  assert.deepEqual([kept(), input.value], [[typed.trim()], '']);
  for (let i = 2; i <= 42; i++) { input.value = `Tâche ${i}`; addJob(); }
  assert.deepEqual([kept().length, kept()[0], kept()[39], input.value], [40, typed.trim(), 'Tâche 40', 'Tâche 42']);
  assert.deepEqual(said, Array(2).fill('Un groupe garde 40 tâches au plus. Retirez-en une pour ajouter celle-ci.'));
}

// ── L'application relit un écrit de groupe avant de le montrer (normalizeState) : ce qu'elle oublierait s'effacerait pour tout le monde au
//    premier enregistrement ──
{
  const cut = (from, to) => text.slice(text.indexOf(from), text.indexOf(to));
  const env = { ...Core, ...Chrono, Groupe: G, isGroupId, WORK_TYPES, tenth, uid: () => 'neuf', timeAdd: () => [], REVIEW_LABELS: { sent: '', ok: '' }, SYNC_PARTS: 6, SYNC_KEEP: 20 };
  const read = new Function(...Object.keys(env), `${cut('function defaultState()', 'let state ')}${cut('const isObj =', 'function serializeState(')}return normalizeState;`)(...Object.values(env));
  const doc = `g_${'d'.repeat(44)}`, file = { name: 'Notre texte', at: T, inclWords: 5000, wpp: 350, scope: '', level: 1, mtime: 5, size: 6, pv: 2, src: 'density', pages: 12, k: 1.1, cal: 0.9, gdoc: 'd'.repeat(44), url: null, sig: 's1', fp: 'f1', bare: 1, seen: 1, t: 7, by: 'hugo' };
  const full = G.cleanShared({
    documentTitle: 'Dossier', workType: 'rapport', deadline: '2027-01-31', deadlineMonth: true, marginDays: 21, marginSet: true, dueFrom: T, startDate: T, trackedSince: T, introLast: false, help: T, link: 'https://exemple.fr/doc',
    meet: { on: true, days: [1, 3], time: '18:00', len: 45, zone: 'Europe/Paris' }, m: { lea: { n: 'Léa', at: '1' }, hugo: { n: 'Hugo', at: '2' } },
    p: {
      a: { title: 'Contexte', o: 1, targetPages: 4, writtenPages: 1.5, who: { lea: true, hugo: true }, due: '2027-01-10', review: 'sent', reviewDate: T, reviewBy: 'hugo', docKey: 'contexte', docFile: doc, docWords: 500, docPages: 1.2 },
      b: { title: 'Terrain', o: 2, moved: true }, b1: { title: 'Un', up: 'b', o: 1, targetPages: 3, writtenPages: 2, autoT: true, was: 'Premier', who: { lea: true }, review: 'ok', reviewDate: T, reviewBy: 'lea' }, b2: { title: 'Deux', up: 'b', o: 2, targetPages: 3 },
      c: { title: 'Bilan', o: 3, targetPages: 2, auto: true }, z: { title: 'Ancienne', o: 4, targetPages: 2, gone: { by: 'lea', d: T }, into: 'a' },
    },
    t: { t1: { n: 'Dépôt', o: 1, who: { lea: true }, d: '2027-01-30' }, t2: { n: 'Bibliographie', o: 2, ok: T } }, days: { [T]: { a: 1.5 } }, docFiles: { [doc]: file }, docIgnore: ['Annexe'],
    w: { on: true, asked: true, layout: { font: 'serif', size: 12 }, cite: { style: 'apa' }, cover: { on: true, line: 'M2' }, own: { b: true }, off: { b1: 1.5 }, moves: { b1: { id: 'b1', from: 'a', o: 0 } } },
  });
  const seen = { chapters: [], writer: {}, ...G.fromShared(clone(full), { chapters: [], writer: {}, group: { id: 'gabcdefghij012345678' } }, 'lea') };
  const held = x => G.toShared(x, 'lea', full, T), none = G.cleanShared({});
  assert.deepEqual([held(seen), held(seen).w].map((x, i) => Object.keys(x).filter(k => G.same(x[k], [none, none.w][i][k]))), [[], []], 'tous les champs communs sont remplis : un nouveau se met ici aussi');
  assert.deepEqual(G.changes(held(seen), held(read(clone(seen)))), []);
  assert.deepEqual([read({ ...clone(seen), group: null }).help, read({ ...clone(seen), help: 'demain' }).help], ['', ''], 'seul, on ne demande rien à personne');
}

// ── Des histoires au hasard : quoi qu'on ait fait avant, l'écran a toujours quelque chose de juste et de lisible à dire, et chaque partie
//    garde qui s'en charge, sa date et où elle en est, sauf si le geste portait là-dessus ──
{
  let seed = 20261228;
  const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
  const pick = l => l[Math.floor(rnd() * l.length)];
  const NAMES = ['Léa', 'Hugo', 'Inès', 'Ines', 'Émile', 'Yann', 'Marie-Antoinette-Joséphine', 'Jean-Baptiste de la Tour Vert', ...TWELVE.slice(3)];
  const TITLES = ['Introduction', 'Contexte', 'L\'école', 'Bilan', 'Conclusion', 'Œuvres', '2026', 'Le travail saisonnier dans les vignes du Languedoc au dix-neuvième siècle'];
  const PAGES = [0, 0, 0.1, 0.5, 1, 1.9, 2, 3, 7.5, 12, 40];
  const bare = { off: {}, own: {}, moves: [] };
  /** Ce qui cloche dans une phrase ; '' si elle se lit bien. */
  const wrong = t => (typeof t !== 'string' ? 'pas une phrase' : /undefined|NaN|null|Infinity|\[object/.test(t) ? 'un mot de machine' : /[–—]/.test(t) ? 'un tiret'
    : /(^|[^\d,])0,0(\D|$)| sur 0(?![\d,])|\(0 page|(encore|reste|soit) 0 /.test(t) ? 'un zéro pour rien' : /(^|[^\d,])[01](,\d)? (sous-parties|parties|pages|tâches|personnes)/.test(t) ? 'un pluriel de trop'
    : /(^|[^\d,])([2-9]|\d\d+)(,\d)? (sous-partie|partie|page|tâche|personne)(?![\p{L}-])/u.test(t) ? 'un pluriel qui manque' : / {2}|^ | $| [.,]|\.\.|,,|: ?\.|« »|\(\)/.test(t) ? 'un trou'
    : /-\d/.test(t) ? 'un nombre négatif' : /\b(de|que) (Inès|Ines|Émile|Ana|Eva|Ida)/.test(t) ? 'une élision' : /en retard|manqué|devriez/.test(t) ? 'un reproche' : '');
  /** Toutes les fenêtres du groupe, telles qu'elles s'ouvriraient à ce moment-là. at : la partie que l'on dit écrite. */
  const look = (s, today, at, say) => {
    Object.assign(win, { s: clone(s), today, said: [] });
    win.s.group.code = 'K7MP4XQT';
    const all = from => read().forEach(t => { say(`la fenêtre, ${from}`, t, true); assert.ok(!/(^|[^\d,])0 page(?! sur)/.test(t), `la fenêtre, ${from}, un zéro pour rien : ${t}`); });
    for (const id of [...s.chapters.flatMap(c => [c, ...c.subsections]).map(x => x.id), ...Object.keys(s.group.t)]) { team.part(id); all('une partie'); }
    team.split(); all('se répartir');
    assert.equal(read().some(t => /que des tâches/.test(t)), read().includes('Et aussi') && !G.leaves(s.chapters).some(l => !l.done) && !!s.chapters.length, 'des tâches, s\'il y en a');
    team.tell(); all('le message');
    for (const k of [today, ...Object.keys(s.group.days)]) { team.day(k); all('un jour'); assert.ok(!read().includes('Rien de noté ce jour-là.') || !G.dayParts(s, k).parts.length, 'rien, au-dessus d\'une liste'); }
    for (const u of G.placesOf(s.group.m)) { team.team(); touch('person', u); all('les personnes'); if (u !== s.group.me) { touch('out'); all('une place'); } }
    for (win.wrote of [false, true]) { team.quit('g'); all('partir'); assert.equal(read().some(t => /textes/.test(t)), win.wrote, 'on ne parle des textes que s\'il y en a'); }
    if (at) { team.said(at); all('c\'est écrit'); }
    win.said.forEach(t => say('un message bref', t));
  };
  const PLAN = ['ajouter', 'découper', 'fusionner', 'ranger', 'glisser', 'sortir', 'monter', 'retirer'];
  /** Ce que chaque partie dit, d'elle-même ou par son chapitre : qui, pour quand, où elle en est. */
  const told = chapters => new Map(G.leaves(chapters).map(y => { const o = y.ss && y.ss.review ? y.ss : y.ch; return [y.id, { who: y.who, due: y.due, state: y.review && `${y.review} ${o.reviewDate} ${o.reviewBy}` }]; }));
  let states = 0;
  for (let run = 0; run < 170; run++) {
    const often = run < 110 ? ['page', 'page', 'finir', 'confier', 'prendre', 'dater', 'écrit', 'attendre'] : [...PLAN, ...PLAN, ...PLAN, 'confier', 'dater', 'écrit'];      // les dernières ne font presque que changer le plan
    const did = [];
    let today = addDays('2026-10-20', int(0, 200));          // l'heure change le 25 octobre et le 28 mars
    let n = 0;
    const id = () => `x${++n}`;
    const m = {};
    const join = name => G.addPeople(m, [name], `${today}T10:00:00.000Z`, () => `p${id()}`)[0];
    const me = join('Léa');
    for (let i = pick([1, 2, 3, 3, 4, 12]) - 1; i > 0; i--) join(NAMES[i]);
    let s = screen(Array.from({ length: int(1, 6) }, () => part(id(), pick(TITLES), pick(PAGES))), { documentTitle: pick(['Dossier', 'L\'eau', '']), deadline: null, introLast: rnd() < 0.5, trackedSince: today }, { me, m, here: { [me]: true } });
    // Comme dans l'application : ce que l'écran a changé passe par le document commun, et en revient
    let last = null;
    const settle = (shared = G.toShared(s, me, last, today)) => { last = clone(shared); s = { ...s, ...G.fromShared(clone(shared), s, me) }; };
    settle();
    let was = { copy: clone(last), day: today }, stale = [];
    for (let step = 0; step < 25; step++) {
      const l = s.chapters.length ? pick(G.leaves(s.chapters)) : null;
      const x = l && pick([l, l, l.ch]);                      // une partie, ou son chapitre
      const seats = G.placesOf(s.group.m);
      const day = () => pick(['', today, addDays(today, 1), addDays(today, -1), addDays(today, int(-60, 150)), addDays(today, int(420, 800))]);
      const note = (v, k = today) => { const o = l.ss || l.ch; const d = Math.max(v, -tenth(o.writtenPages)); if (d) plus(s, l.id, d, k); };
      const acts = {
        page: () => note(pick([0.1, 0.5, 1, 1, 2, 3.7, -1]), pick([today, today, addDays(today, -1), addDays(today, -7), addDays(today, 1)])),
        finir: () => note(Math.max(0, l.target - l.written)),
        'sans partie': () => { s.activity[today] = tenth((s.activity[today] || 0) + 0.3); },
        'jour corrigé': () => { for (const k of Object.keys(s.activity).slice(0, 1)) { s.activity[k] = tenth(s.activity[k] / 2); fitParts(s, k); } },
        prévoir: () => { (l.ss || l.ch).targetPages = pick(PAGES); },
        confier: () => G.give(s.chapters, x.id, 'who', seats.filter(() => rnd() < 0.4)),
        prendre: () => G.give(s.chapters, x.id, 'who', [me]),
        dater: () => G.give(s.chapters, x.id, 'due', day()),
        écrit: () => G.mark(s, x.id, pick(['sent', 'sent', 'ok', '']), today),
        'tout écrit': () => s.chapters.forEach(c => G.mark(s, c.id, pick(['sent', 'ok']), today)),
        ajouter: () => Plan.add(s.chapters, { id: id(), title: pick(TITLES), target: pick(PAGES) }, l && rnd() < 0.5 ? { in: l.ch.id } : {}),
        découper: () => Plan.split(s.chapters, l.ch.id, [pick(TITLES), pick(TITLES)], id),
        fusionner: () => Plan.merge(s.chapters, bare, x.id),
        ranger: () => Plan.toSub(s.chapters, l.ch.id, pick(['', pick(s.chapters).id]), id),
        glisser: () => Plan.placeSub(s.chapters, l.id, pick(s.chapters).id, pick([0, 1, Infinity]), id),
        monter: () => Plan.nudge(s.chapters, x.id, pick([-1, 1])),
        sortir: () => Plan.toChapter(s.chapters, l.id),
        retirer: () => Plan.remove(s.chapters, bare, x.id),
        vider: () => { if (rnd() < 0.2) s.chapters.length = 0; },
        remettre: () => { settle(); const gone = G.goneOf(last); if (gone.length) { delete last.p[pick(gone).id].gone; settle(G.cleanShared(last)); } },
        arriver: () => { if (seats.length < 12) { const [u] = G.addPeople(s.group.m, [pick(NAMES)], `${today}T1${int(0, 9)}:00:00.000Z`, () => `p${id()}`); if (rnd() < 0.5) s.group.here[u] = true; } },
        partir: () => { const u = pick(seats); if (u !== me) { delete s.group.m[u]; delete s.group.here[u]; } },
        tâche: () => { s.group.t[id()] = { n: pick(['Bibliographie', 'Dépôt', 'Page de garde']), o: n, ...(rnd() < 0.6 ? { who: { [pick(seats)]: true } } : {}), ...(rnd() < 0.5 ? { d: day() } : {}) }; },
        faite: () => { for (const k of Object.keys(s.group.t).slice(0, 1)) s.group.t[k].ok = today; },
        rendre: () => { s.deadline = day() || null; s.deadlineMonth = !!s.deadline && rnd() < 0.3; s.dueFrom = pick(['', today]); s.marginDays = pick([null, null, 0, 14]); },
        bientôt: () => { s.deadline = addDays(today, int(0, 25)); s.deadlineMonth = false; },
        document: () => { s.link = pick(['', 'https://exemple.fr/doc']); if (l) { s.docFiles = { g_doc: { name: 'Notre texte' } }; Object.assign(l.ss || l.ch, { docFile: 'g_doc', docPages: Math.min(l.written, pick([0, 1, 2.2])) }); } },
        attendre: () => { today = addDays(today, pick([1, 1, 2, 7, 30])); },
      };
      const act = pick([...Object.keys(acts), ...often]);
      const before = told(s.chapters), first = clone(last);
      const r = l || ['ajouter', 'remettre', 'arriver', 'partir', 'tâche', 'faite', 'rendre', 'bientôt', 'document', 'attendre'].includes(act) ? acts[act]() : null;
      settle();
      did.push(act);
      states++;

      const here = why => `histoire ${run}, le ${today}, ${why} ; juste avant : ${did.slice(-6).join(', ')}`;
      const list = G.leaves(s.chapters);
      const jobs = Object.values(s.group.t);
      const over = [...new Set([s.deadline, G.endOf(s, today), ...list.map(y => y.due), ...jobs.map(y => y.d)])].filter(d => d && d < today).map(d => new RegExp(`le ${G.nearly(d, today)}(?! \\d{4})`));
      const say = (from, t, late = false) => {
        const f = typeof t === 'string' ? flat(t) : t;
        if (wrong(f)) assert.fail(here(`${from}, ${wrong(f)} : ${JSON.stringify(f)}`));
        if (!late && over.some(d => d.test(f.replace(/^Depuis[^:]*/, '')))) assert.fail(here(`${from}, une date passée se dit comme si elle venait : ${JSON.stringify(f)}`));
      };
      const sure = (ok, why) => { if (!ok) assert.fail(here(why)); };
      const nums = (from, ...values) => sure(values.every(v => Number.isFinite(v) && v >= 0), `${from}, pas des nombres : ${values}`);
      const all = list.length > 0 && list.every(y => y.done);

      // Un morceau neuf dit ce que disait son chapitre. Une partie de plus, jamais qu'elle est écrite ; celle qui en reçoit une autre peut changer
      const now = told(s.chapters);
      const on = { confier: 'who', prendre: 'who', dater: 'due', écrit: 'state', 'tout écrit': 'state' }[act];
      for (const y of list) {
        const b = before.get(y.id) || (PLAN.includes(act) && before.get(y.ch.id));
        if (!b || (r && r.into && r.into.id === y.id)) continue;
        const a = now.get(y.id), aimed = act === 'tout écrit' || [y.id, y.ch.id].includes(x && x.id);
        const kept = { who: b.who.filter(u => s.group.m[u]), due: b.due, state: act === 'ajouter' && !before.has(y.id) ? '' : b.state };
        for (const k of ['who', 'due', 'state']) sure((k === on && aimed) || G.same(a[k], kept[k]), `« ${y.title} » (${y.id}) ne dit plus la même chose, ${k} : ${JSON.stringify([kept[k], a[k]])}`);
      }
      // « Annuler » : le plan est celui d'avant
      const plan = shared => clone(G.fromShared(shared, s, me).chapters).map(c => ({ ...c, ex: 0, subsections: c.subsections.map(z => ({ ...z, ex: 0 })) }));
      if (PLAN.includes(act)) sure(G.same(plan(G.revert(first, last, last, me, today).shared), plan(first)), `« Annuler » : ${JSON.stringify([plan(first), plan(G.revert(first, last, last, me, today).shared)])}`);

      const totals = G.sums(s.chapters);
      nums('sums', totals.total, totals.written);
      const d = G.dayOf(s, today, l ? l.id : '');
      say('dayOf', d.head); say('dayOf', d.text);
      if (d.val) { nums('dayOf', d.val[0]); say('dayOf', `${String(d.val[0]).replace('.', ',')} ${d.val[1]}`); }
      for (const b of [d.go, d.also]) if (b) { say('dayOf, un bouton', b.label); sure(!b.id || list.some(y => y.id === b.id), 'dayOf, un bouton qui mène à une partie disparue'); }
      sure(!!d.val !== !!d.head && d.pct >= 0 && d.pct <= 100, 'dayOf, un nombre ou une phrase, et une barre entre 0 et 100');
      sure((d.is === 'all') === all && (G.sayDoneParts(s) === 'Tout est écrit') === all, '« Tout est écrit » se dit partout, ou nulle part');
      sure(all || (d.is === 'none') === !list.some(y => y.who.includes(me)), 'dayOf, rien à mon nom');
      sure(d.is !== 'none' || (d.go ? d.go.do : '') === (list.some(y => !y.done && !y.who.length) ? 'take' : list.some(y => y.review === 'sent') ? 'read' : ''), 'dayOf, sans partie : en prendre une, sinon relire');
      say('jobOf', (G.jobOf(s, today) || { text: '' }).text);
      say('sayDoneParts', G.sayDoneParts(s));
      G.headOf(s).forEach(y => say('headOf', y.text));
      let free = 0;
      for (const ch of s.chapters) for (const y of [ch, ...ch.subsections]) {
        const w = G.whoOf(s, y.id, today), f = G.sheetOf(s, y.id, today);
        say('whoOf', w.text, true); say('sayCharge', G.sayCharge(s, y.id, today), true); say('namesOn', G.namesOn(s, y.id)); say('sayDone', G.sayDone(s, y.id, 'https://exemple.fr'));
        sure(!!w.text, 'whoOf, une ligne vide');
        nums('sheetOf', f.hand, f.target, f.written, f.left);
        sure(f.title === y.title && f.who.every(u => s.group.m[u]) && !(f.done && f.left), 'sheetOf');
        if (y === ch) free += w.is === 'free' ? G.leaves([ch]).filter(z => !z.done).length : Number((/(\d+) à prendre$/.exec(flat(w.text)) || [0, 0])[1]);
        for (const v of [0.5, 1, 3]) say('sayMore', (G.sayMore(s, y.id, v) || { text: '' }).text);
      }
      sure(free === G.freeParts(s).length, 'autant de parties à prendre sur les lignes qu\'en tête du plan');
      for (const y of G.mineToDo(s, today)) sure(y.title && /^\d{4}-\d\d-\d\d$/.test(y.by), 'mineToDo');
      const fc = G.teamForecast(s, totals, today);
      const p = G.paceLine(s, fc, today);
      for (const t of [p.label, p.fact, p.sub, G.sayGuess(fc, today), ...G.sayPace(s, fc, today)]) say('le rythme', t);
      for (const k of [today, ...Object.keys(s.group.days)]) {
        const y = G.dayParts(s, k);
        sure(y.parts.every(z => Number.isFinite(z.n) && !z.id === !z.title) && Math.abs(y.parts.reduce((a, z) => a + z.n, 0) - y.n) < 0.05 * (y.parts.length + 2), 'dayParts, la journée est la somme de ses parties');
        sure(partsOn(s, k).every(z => z.s && z.p > 0), 'partsOn');
      }
      for (const t of [G.sayLoads(G.loadsOf(s)), G.sayInvite(s, today, 'rapport', 'https://exemple.fr', 'K7MP4XQT'), ...G.sayPlan(s, today).split('\n'), ...G.sayWhere(s, totals, today).split('\n')]) say('un message', t);
      const news = G.newsOf(was.copy, last, me, today, [{ [me]: true }, s.group.here]);
      sure(!news.some(y => y.k === 'pages' && y.parts.some(z => news.some(w => w.k === 'done' && w.id === z.id))), 'newsOf, « c\'est écrit », puis ses pages');
      say('sayNews', G.sayNews(news, was.day, s, today)); say('sayNews, calculées plus tôt', G.sayNews(stale, was.day, s, today));
      const inv = G.readInvite(clone(G.inviteOf(last, { id: 'gabcdef', here: s.group.here, code: 'K7MP4XQT', course: '' }, today)));
      for (const y of inv.people) { const share = G.shareIn(inv, y.id); if (share.rows.length || share.tasks.length) { say('sayYes', G.sayYes(share, today)); say('sayRather', G.sayRather(share, 'Bilan', 'https://exemple.fr')); } }
      nums('needsEye', G.needsEye(G.readCard({ s: clone(G.cardOf(s, today)) }), today).days);
      const solo = G.soloOf(s);
      sure(!/"(who|due|review|docFile)":/.test(JSON.stringify(solo.chapters)) && !solo.link && !Object.keys(solo.docFiles).length && !solo.group, 'soloOf');
      look(s, today, list.length ? list[step % list.length].id : '', say);
      if (rnd() < 0.15) stale = news;
      if (rnd() < 0.15) was = { copy: clone(last), day: today };
    }
  }
  assert.equal(states, 4250);
}
delete globalThis.document;                 // les essais qui suivent n'ont pas de page

console.log('groupes.js : ce que montre l\'écran d\'un groupe OK');
