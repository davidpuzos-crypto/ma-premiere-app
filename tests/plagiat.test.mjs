// La recherche de ce qui est déjà publié (plagiat.js), avec de faux services (faux-services.mjs) et des textes inventés.
// Rien ne sort de la machine. Les mesures sur les vrais services sont dans le README, « Le plagiat ».
import assert from 'node:assert/strict';
import * as R from '../relecture.js';
import * as P from '../plagiat.js';
import { countWords } from '../outline.js';
import { schema } from '../schema.js';
import { dice, fakeServices, invent, retouch } from './faux-services.mjs';

const text = s => schema.text(s);
const p = (...kids) => schema.nodes.paragraph.create(null, kids.map(k => (typeof k === 'string' ? text(k) : k)));
const h = s => schema.nodes.heading.create({ level: 1 }, text(s));
const note = s => schema.nodes.footnote.create(null, text(s));
const doc = (...kids) => schema.nodes.doc.create(null, kids);
const blocks = (...kids) => R.blocksOf(doc(...kids.map(k => (typeof k === 'string' ? p(k) : k))));
const read = b => P.readAll([{ blocks: b }]);
const words = s => s.split(/\s+/).length;
const LINE = /^\p{Ll}+(?: \p{Ll}+){5}$/u;

/** Un réseau joué : docs → les réponses des trois services ; before(n, adresse) : une autre réponse, ou une erreur. Tout ce qui part est noté. */
const network = (docs = {}, before = () => null) => {
  const answer = fakeServices(docs);
  const net = { sent: [], waits: [], busy: {}, wait: async ms => { net.waits.push(ms); } };
  net.fetch = async (url, o) => {
    const host = new URL(url).host;
    net.busy[host] = (net.busy[host] || 0) + 1;
    assert.equal(net.busy[host], 1, 'une demande à la fois par service');
    await new Promise(ok => { setTimeout(ok, 0); });
    net.busy[host]--;
    if (o.signal && o.signal.aborted) throw new DOMException('stop', 'AbortError');
    const service = /archives/.test(host) ? 'HAL' : /wikipedia/.test(host) ? 'Wikipédia' : 'OpenAlex';
    net.sent.push({ service, url, o, says: o.body ? [...o.body].map(x => x.join('=')).join('\n') : decodeURIComponent(url.replace(/\+/g, ' ')) });
    const other = before(net.sent.filter(x => x.service === service).length, service);
    if (other instanceof Error) throw other;
    const { status = 200, head = {}, body } = other || { body: answer(url, o.body) };
    return { ok: status < 400, status, headers: { get: k => head[k] || null }, json: async () => body };
  };
  return net;
};
const run = async (b, net, memory = P.nothingYet(), more = {}) => {
  const steps = [];
  const got = await P.search(read(b), memory, net, { step: s => steps.push(JSON.parse(JSON.stringify(s))), ...more });
  return { got, memory, steps, said: P.published(b, memory) };
};
const hal = (id, title, by, year, body) => ({ id, title, by, year, text: body, url: `https://theses.hal.science/tel-${id}` });
const { warn } = console;

// ── Un nom, un nombre, une adresse ne partent jamais ─────────────
// Ni dans un extrait, ni parmi les mots d'alentour d'un emprunt retrouvé, ni dans ce que Wikipédia se voit demander de nouveau.
{
  const r = dice(41);
  // Un document qui a un nom, un nombre ou une adresse tous les huit mots ; deux de ses passages sont recopiés
  const SECRETS = ['Naël', 'Martineau', '1743', 'Saint-Aubin', 'camille.lemoine@exemple.fr', 'Oyonnax', '0612345678', 'www.exemple.org/ines', 'McKinley', '@pistou', 'd\'Artagnan'];
  const SOURCE = invent(r, 700).split(' ').map((w, k) => (k % 8 === 5 ? `${w} ${SECRETS[(k >> 3) % SECRETS.length]}` : w)).join(' ');
  const taken = (from, n) => SOURCE.split(' ').slice(from, from + n).join(' ');
  const LOAN = taken(120, 150);
  const TEXT = [
    'Je soussignée Camille Martineau, étudiante en histoire, habite à Oyonnax depuis trois ans avec un vieux chien.',
    `${invent(r, 60)} Naël a écrit en haut de la page que les marchands sont partis avant la nuit.`,
    LOAN,
    `${invent(r, 50)} Plus tard, martineau a relu ces lignes avec son frère Pistou, et Martineau les a gardées.`,
    taken(500, 90),
  ];
  const ESSAY = { title: 'Un essai', by: 'A. Exemple', year: 2010, url: 'https://exemple.org/7', text: SOURCE };
  for (const docs of [{ hal: [{ id: 7, ...ESSAY }] }, { alex: [{ id: 'W7', ...ESSAY }] }, { wiki: [{ title: 'Un article', text: `${LOAN} ${invent(r, 80)} ${TEXT[4]}` }] }]) {
    const net = network(docs);
    const { said } = await run(blocks(...TEXT), net);
    assert.ok(said.length >= 2, `les deux emprunts sont retrouvés (${said.map(x => x.title)})`);
    const all = net.sent.flatMap(x => [...x.says.matchAll(/"([^"]+)"/g)].map(m => m[1])).filter(q => /\p{L}/u.test(q));
    assert.ok(all.length > 40, `${all.length} suites de mots`);
    const HERE = /^(?:.*artagnan|naël|martineau|camille|lemoine|saint|aubin|oyonnax|pistou|mckinley|exemple|ines|www|.*\d.*)$/;
    for (const q of all) assert.ok(!q.split(' ').some(w => HERE.test(w)), `parti vers un service : ${q}`);
    // Un paragraphe recopié mot pour mot se dit tel quel, noms compris : on ne les a pas demandés, mais tout s'y retrouve autour d'eux
    assert.match(said[0].why, /^Ces \d+ mots sont aussi dans/);
  }
}

// ── Ce qui peut partir ───────────────────────────────────────────
const rnd = dice(7);
{
  const [A, B, C, Q] = [invent(rnd, 300), invent(rnd, 180), invent(rnd, 90), invent(rnd, 40)];
  const b = blocks(h('Le marché de Vasseur en 1743'), A, B, `Elle écrit : « ${Q} » (Vasseur, 2019).`, C, 'Trop court.');
  const book = read(b);
  const probes = book.pieces.flatMap(x => x.probes);
  assert.equal(book.count, countWords(book.words.map(x => (x.first ? ' ' : x.gap) + x.w).join('')));
  for (const { k, text: t } of probes) {
    assert.match(t, LINE, 'six mots, sans nom propre, ni chiffre, ni ponctuation');
    const own = book.words.slice(k, k + 6);
    assert.equal(own.map(x => x.w).join(' ').toLowerCase(), t);
    assert.ok(own.every((x, j) => !j || !x.stop), 'dans une même phrase');
    assert.ok(![0, 3].includes(own[0].i), 'ni dans un titre, ni dans une citation dont la source est donnée');
  }
  assert.equal(new Set(probes.map(x => x.k)).size, probes.length);
  assert.ok(probes.length * 16 > book.count && probes.length * 12 < book.count, `${probes.length} extraits pour ${book.count} mots`);
  // Aucun coin de texte n'est oublié
  const places = [0, ...probes.map(x => x.k)];
  assert.ok(Math.max(...places.slice(1).map((x, j) => x - places[j])) <= 34);
  for (const x of book.pieces) assert.ok(x.to - x.from <= 170, 'un morceau ne grandit pas sans fin');
  // Les formules de tout le monde ne partent pas
  const COMMON = 'Dans le cadre de ce travail, il convient de souligner que nous avons mis en place une méthode simple.';
  assert.deepEqual(read(blocks(COMMON)).pieces.flatMap(x => x.probes).filter(x => /cadre|convient|mis en place/.test(x.text)), []);
  assert.deepEqual(read(blocks('Une phrase.')).pieces, []);
  assert.deepEqual(read(blocks(p())).pieces, []);
  // Plusieurs textes : aucun extrait à cheval ; un très long texte : des extraits plus espacés
  const two = P.readAll([{ blocks: blocks(A) }, { blocks: blocks(B) }]);
  for (const { k } of two.pieces.flatMap(x => x.probes)) assert.equal(two.words[k].t, two.words[k + 5].t);
  const long = read(blocks(...Array.from({ length: 100 }, () => invent(rnd, 200))));
  const all = long.pieces.reduce((n, x) => n + x.probes.length, 0);
  assert.ok(all * 24 > long.count && all * 18 < long.count, `${all} extraits pour ${long.count} mots`);
}

// ── Retrouver ────────────────────────────────────────────────────
const OLD = invent(rnd, 900);
const [TITLE, BY] = ['Les foires du plateau', 'Marie Vasseur'];
const THESIS = hal(1, TITLE, BY, 2011, OLD);
const COPY = hal(2, 'La copie de cette thèse', 'Quelqu\'un', 2020, `Un autre début. ${OLD}`);
const pickFrom = (s, from, n) => s.split(/\s+/).slice(from, from + n).join(' ');
const passage = (r, b) => r.marks.map(([i, x, y]) => b[i].text.slice(x, y)).join(' ¶ ');
{
  const LOAN = pickFrom(OLD, 300, 90);                          // six phrases entières de quinze mots
  const b = blocks(h('Les foires, vues d\'ici'), invent(rnd, 260), `${LOAN}`, invent(rnd, 260));
  const net = network({ hal: [COPY, THESIS] });
  const { got, said, steps } = await run(b, net, P.nothingYet(), { services: ['HAL'] });
  assert.deepEqual([got.found, got.stopped, got.offline, got.services.HAL.how], [1, false, false, 'done']);
  assert.equal(said.length, 1);
  assert.equal(passage(said[0], b), LOAN.replace(/\.$/, ''), 'du premier mot au dernier');
  assert.deepEqual([said[0].kind, said[0].title, said[0].why, said[0].url, said[0].found], ['web', 'Passage retrouvé', 'Ces 90 mots sont aussi dans « Les foires du plateau », Marie Vasseur, 2011 (HAL).', 'https://theses.hal.science/tel-1', 90], 'le plus ancien des deux documents : sans doute l\'original');
  assert.equal(said[0].note, 'Marie Vasseur, « Les foires du plateau », 2011, https://theses.hal.science/tel-1.');
  assert.deepEqual(said[0].mute, ['doc:https://theses.hal.science/tel-1']);
  // Ce qui part : des suites de six mots ; puis, autour de ce qui répond, des suites de cinq. Rien d'autre
  for (const { url, o, says } of net.sent) {
    assert.equal(url, 'https://api.archives-ouvertes.fr/search/', 'aucun mot dans l\'adresse');
    assert.deepEqual([o.method, o.credentials, o.referrerPolicy], ['POST', 'omit', 'no-referrer']);
    for (const [, q] of says.matchAll(/"([^"]+)"/g)) assert.ok([5, 6].includes(words(q)), q);
    assert.ok(!/vues d.ici/.test(says) && says.length < 8000);
  }
  assert.ok(net.sent.length <= 4, `${net.sent.length} demandes pour 600 mots`);
  const last = steps[steps.length - 1].services.HAL;
  assert.deepEqual([last.done, last.all], [last.all, read(b).pieces.length]);
}
// Un mot sur dix changé, puis un sur cinq : retrouvé quand même, et l'on dit combien de mots
for (const [share, least] of [[0.1, 0.6], [0.2, 0.25]]) {
  const LOAN = retouch(pickFrom(OLD, 150, 150), share, rnd);
  const b = blocks(invent(rnd, 400), LOAN, invent(rnd, 400));
  const { said } = await run(b, network({ hal: [THESIS] }), P.nothingYet(), { services: ['HAL'] });
  assert.equal(said.length, 1, `${share * 100} mots sur cent changés`);
  assert.match(said[0].why, /^\d+ de ces \d+ mots sont aussi dans « Les foires du plateau »/);
  assert.ok(said[0].found >= 150 * least && said[0].marks.every(([i]) => i === 1), `${said[0].found} mots, ${JSON.stringify(said[0].marks)} ${passage(said[0], b).slice(0, 200)} …`);
}
// Trois mots sur dix changés, deux cents mots : il ne reste que des bribes, et la seconde lecture les rassemble (sans elle, quinze sur vingt)
{
  const mine = dice(90);
  let found = 0;
  for (let k = 0; k < 20; k++) {
    const doc = hal(1, 'Un document', 'A. Exemple', 2000, invent(mine, 900));
    found += (await run(blocks(invent(mine, 90), retouch(pickFrom(doc.text, 300, 200), 0.3, mine), invent(mine, 90)), network({ hal: [doc] }), P.nothingYet(), { services: ['HAL'] })).said.length > 0 ? 1 : 0;
  }
  assert.ok(found >= 18, `${found} sur 20`);
}
// De 80 à 300 mots, dans dix puis soixante-dix pages
for (const pages of [10, 70]) {
  const books = Array.from({ length: 6 }, (_, k) => hal(10 + k, `Document ${k}`, 'A. Exemple', 2001 + k, invent(rnd, 1200)));
  const loans = books.map((x, k) => { const s = pickFrom(x.text, 105 + 45 * k, [80, 150, 300][k % 3]); return k < 3 ? s : retouch(s, 0.1, rnd); });
  const own = Array.from({ length: Math.round((pages * 300 - 1060) / 180) }, () => invent(rnd, 170));
  const at = loans.map((s, k) => Math.floor((k + 0.5) * own.length / loans.length) + k);
  at.forEach((i, k) => own.splice(i, 0, loans[k]));
  const b = blocks(...own);
  const { said, got } = await run(b, network({ hal: books }), P.nothingYet(), { services: ['HAL'] });
  const seen = at.map((i, k) => said.filter(r => r.from[0] <= i && r.to[0] >= i && r.url.endsWith(`-${10 + k}`)).length);
  assert.deepEqual(seen.slice(0, 3), [1, 1, 1], `${pages} pages : recopiés tels quels, tous retrouvés`);
  assert.ok(seen.slice(3).filter(Boolean).length > 1, `${pages} pages : un mot sur dix changé, presque tous`);
  assert.equal(said.length, seen.filter(Boolean).length, 'et rien d\'autre');
  assert.equal(got.services.HAL.how, 'done');
}

// ── Wikipédia : l'article est comparé ici ────────────────────────
{
  const ARTICLE = `${invent(rnd, 200)}\n\n${invent(rnd, 200)}`;
  const LOAN = retouch(pickFrom(ARTICLE, 60, 120), 0.2, rnd);
  const b = blocks(invent(rnd, 200), LOAN, invent(rnd, 200), pickFrom(ARTICLE, 250, 60));
  const net = network({ wiki: [{ title: 'Foire du plateau', text: ARTICLE }, { title: 'Autre chose', text: invent(rnd, 300) }] });
  const { said } = await run(b, net, P.nothingYet(), { services: ['Wikipédia'] });
  assert.deepEqual(said.map(r => [r.url, r.marks[0][0]]), [['https://fr.wikipedia.org/wiki/Foire_du_plateau', 1], ['https://fr.wikipedia.org/wiki/Foire_du_plateau', 3]]);
  assert.match(said[0].why, /^\d+ de ces \d+ mots sont aussi dans « Foire du plateau » \(Wikipédia\)\.$/);
  assert.equal(said[1].note, '« Foire du plateau », Wikipédia, https://fr.wikipedia.org/wiki/Foire_du_plateau.');
  assert.equal(net.sent.filter(x => /prop=extracts/.test(x.says)).length, 1, 'un article ne se télécharge qu\'une fois');
  assert.ok(net.sent.every(x => x.url === 'https://fr.wikipedia.org/w/api.php?origin=*' && x.o.method === 'POST'));
  for (const { says } of net.sent) for (const [, q] of says.matchAll(/"([^"]+)"/g)) assert.ok(words(q) === 5 || (/srlimit=1$|srlimit=1\D/.test(says) && words(q) <= 12), q);      // un petit passage, cherché une fois encore : est-ce une formule ?
  assert.ok((await run(b, network(), P.nothingYet(), { services: ['Wikipédia'] })).said.length === 0);
  const en = network({}, () => null);
  en.lang = 'en';
  await run(b, en, P.nothingYet(), { services: ['Wikipédia'] });
  assert.ok(en.sent.every(x => x.url.startsWith('https://en.wikipedia.org/')), 'un texte en anglais se cherche dans la Wikipédia en anglais');
}

// ── OpenAlex : il dit qui, on trouve où ──────────────────────────
{
  const [ONE, TWO] = [invent(rnd, 700), invent(rnd, 700)];
  const alex = [{ id: 'W11', title: 'Un article d\'ailleurs', by: 'B. Exemple', year: 2018, text: ONE, url: 'https://doi.org/10.1/11' }, { id: 'W22', title: 'Une thèse d\'ailleurs', by: 'C. Exemple', year: 2009, text: TWO, url: 'https://doi.org/10.1/22' }];
  const own = Array.from({ length: 24 }, () => invent(rnd, 120));
  own.splice(6, 0, pickFrom(ONE, 150, 150));
  own.splice(17, 0, pickFrom(TWO, 210, 210));
  const b = blocks(...own);
  const net = network({ alex });
  const { said } = await run(b, net, P.nothingYet(), { services: ['OpenAlex'] });
  assert.deepEqual(said.map(r => [r.url, r.marks[0][0], r.marks.length]), [['https://doi.org/10.1/11', 6, 1], ['https://doi.org/10.1/22', 17, 1]]);
  assert.ok(said[0].found >= 90 && said[1].found >= 150, `${said.map(r => r.found)} mots`);
  assert.ok(net.sent.length <= 60, `${net.sent.length} recherches`);
  assert.ok(net.sent.every(x => x.url.startsWith('https://api.openalex.org/works?') && x.o.method === 'GET' && x.o.credentials === 'omit'));
  // Retouché, il ne dit que ce dont il est sûr
  const mine = dice(79);
  const near = await run(blocks(invent(mine, 100), retouch(pickFrom(ONE, 300, 210), 0.12, mine), invent(mine, 100)), network({ alex }), P.nothingYet(), { services: ['OpenAlex'] });
  assert.equal(near.said.length, 1);
  assert.match(near.said[0].why, /^Au moins \d+ de ces \d+ mots sont aussi dans « Un article d'ailleurs », B\. Exemple, 2018 \(OpenAlex\)\.$/);
  // Mot pour mot, apostrophes comprises : il le dit. Qu'une phrase ait changé entre deux extraits, et il ne dit plus « ces mots » : des guillemets seraient faux
  const LINED = pickFrom(ONE, 430, 90).split(' ').map((w, k) => (k % 9 === 4 ? `l'atelier d'${w === 'Les' ? 'hiver' : 'été'}` : w)).join(' ');
  const lined = [{ id: 'W33', title: 'Un article d\'ailleurs', by: 'B. Exemple', year: 2018, url: 'https://doi.org/10.1/33', text: `${invent(mine, 200)} ${LINED.replace(/'/g, '’')} ${invent(mine, 200)}` }];
  const whole = await run(blocks(invent(mine, 100), LINED, invent(mine, 100)), network({ alex: lined }), P.nothingYet(), { services: ['OpenAlex'] });
  assert.match(whole.said[0].why, /^Ces \d+ mots sont aussi dans/);
  assert.equal(whole.said[0].does, 'quote');
  const probes = read(blocks(LINED)).pieces[0].probes.filter(x => !x.el);
  const at = read(blocks(LINED)).words[probes[1].k - 3];
  const other = `${LINED.slice(0, at.a)}parapluies${LINED.slice(at.b)}`;
  const some = await run(blocks(invent(mine, 100), other, invent(mine, 100)), network({ alex: lined }), P.nothingYet(), { services: ['OpenAlex'] });
  assert.match(some.said[0].why, /^(?:Au moins )?\d+ de ces \d+ mots sont aussi dans/);
  assert.equal(some.said[0].does, 'source');
  // Ce que HAL a déjà retrouvé ne lui est pas redemandé
  const both = network({ hal: [hal(11, 'Un article d\'ailleurs', 'B. Exemple', 2018, ONE)], alex: [alex[0]] });
  const all = await run(b, both);
  assert.deepEqual(all.said.map(r => r.url), ['https://theses.hal.science/tel-11']);
  assert.ok(!both.sent.some(x => /openalex_id/.test(x.says)));
}

// ── Aucune fausse alerte ─────────────────────────────────────────
{
  const FORMULA = 'qui surveillaient ensemble plusieurs barriques humides devant une grange paisible avant les longues moissons';
  const crowd = Array.from({ length: 20 }, (_, k) => hal(100 + k, `Document ${k}`, 'A. Exemple', 1990 + k, `${invent(rnd, 200)} Les marchands, ${FORMULA}, sont nombreux. ${invent(rnd, 100)}`));
  const LAW = 'loi du 11 février 2005 pour l\'égalité des droits et des chances, la participation et la citoyenneté des personnes handicapées';
  const NAME = 'Centre national de la recherche scientifique, Institut national des langues et civilisations orientales, École des hautes études en sciences sociales';
  const others = [...crowd, hal(200, 'Droit', 'B. Exemple', 2010, `${invent(rnd, 100)} La ${LAW} change tout. ${invent(rnd, 60)}`), hal(201, 'Lieux', 'C. Exemple', 2012, `${invent(rnd, 100)} Le ${NAME}. ${invent(rnd, 60)}`), THESIS];
  const QUOTED = pickFrom(OLD, 45, 45);
  const b = blocks(`${invent(rnd, 60)} Les voisins, ${FORMULA}, ne disent rien. ${invent(rnd, 60)}`, `${invent(rnd, 60)} La ${LAW} s'applique ici. ${invent(rnd, 60)}`, `${invent(rnd, 40)} Le ${NAME} travaillent ensemble. ${invent(rnd, 40)}`,
    `Elle écrit : « ${QUOTED} » (Vasseur, 2011). ${invent(rnd, 60)}`, p(`Puis : « ${pickFrom(OLD, 105, 30)}`, note('Vasseur, p. 12.'), ' ». Voilà.'));
  const { said } = await run(b, network({ hal: others }));
  assert.deepEqual(said.map(r => r.why), [], 'une formule courante, le titre d\'une loi, des noms d\'institutions, des citations avec leur source');
  // Le long titre d'une loi, des remerciements que tout le monde recopie : quelques dizaines de mots, mais dans plusieurs documents
  const mine = dice(77);
  const STOCK = pickFrom(OLD, 600, 36);
  const page = blocks(invent(mine, 90), STOCK, invent(mine, 90));
  const wiki = n => Array.from({ length: n }, (_, k) => ({ title: `Article ${k}`, text: `${invent(mine, 90)} ${STOCK} ${invent(mine, 60)}` }));
  const alex = n => Array.from({ length: n }, (_, k) => ({ id: `W${k + 1}`, title: `Thèse ${k}`, by: 'D. Exemple', year: 2001 + k, text: `${invent(mine, 90)} ${STOCK} ${invent(mine, 60)}`, url: `https://doi.org/10.1/${k}` }));
  const thesis = n => Array.from({ length: n }, (_, k) => hal(300 + k, `Mémoire ${k}`, 'E. Exemple', 2001 + k, `${invent(mine, 90)} ${STOCK} ${invent(mine, 60)}`));
  for (const [service, docs, count] of [['HAL', { hal: thesis(6) }, 0], ['HAL', { hal: thesis(1) }, 1], ['Wikipédia', { wiki: wiki(4) }, 0], ['Wikipédia', { wiki: wiki(1) }, 1], ['OpenAlex', { alex: alex(6) }, 0], ['OpenAlex', { alex: alex(1) }, 1]]) {
    assert.equal((await run(page, network(docs), P.nothingYet(), { services: [service] })).said.length, count, `${service}, ${Object.values(docs)[0].length} document(s)`);
  }
  // L'article d'une loi, puis des noms d'institutions, dans plusieurs rapports : ces noms ne font pas nombre
  const RULE = pickFrom(OLD, 600, 46);
  const reports = Array.from({ length: 6 }, (_, k) => hal(500 + k, `Rapport ${k}`, 'G. Exemple', 2001 + k, `${invent(mine, 90)} ${RULE} Le ${NAME}. ${invent(mine, 60)}`));
  assert.deepEqual((await run(blocks(invent(mine, 90), RULE, `Le ${NAME} travaillent ensemble. ${invent(mine, 60)}`), network({ hal: reports }), P.nothingYet(), { services: ['HAL'] })).said.map(r => r.why), []);
  // Ses expressions courent partout, une à une ; mais un seul document les a toutes, et le reste avec : c'en est un
  const book = read(page);
  const bits = book.pieces.flatMap(x => x.probes).filter(q => book.words[q.k].i === 1).flatMap((q, k) => Array.from({ length: 5 }, (_, j) => hal(400 + 10 * k + j, 'Des bribes', 'F. Exemple', 1980, `${invent(mine, 40)} ${q.text}. ${invent(mine, 40)}`)));
  assert.ok(bits.length >= 10);
  assert.deepEqual((await run(page, network({ hal: [...bits, ...thesis(1)] }), P.nothingYet(), { services: ['HAL'] })).said.map(r => r.url), ['https://theses.hal.science/tel-300']);
}

// ── Deux textes sur le même sujet : les mêmes expressions, et rien de copié ──
{
  const mine = dice(91);
  const lines = n => invent(mine, n).replace(/Les |\./g, '').split(' ').slice(0, n).join(' ');
  const [RARE, USUAL] = [[lines(14), lines(14)], [lines(10), lines(10), lines(10), lines(10)]];
  const mix = [USUAL[0], RARE[0], USUAL[1], USUAL[2], RARE[1], USUAL[3]];
  const page = blocks(invent(mine, 60), `On sait ${mix.join(', à Oyonnax en 1743 chez Martineau avec Naël Lemoine et ')}.`, invent(mine, 60));
  const topic = hal(700, 'Le même sujet', 'H. Exemple', 2015, `${invent(mine, 60)} ${mix.join(' tandis que tout cela dure encore longtemps ici ')}. ${invent(mine, 60)}`);
  const fives = s => { const w = s.split(' '); return w.slice(4).map((_, k) => w.slice(k, k + 5).join(' ')).join('. '); };
  const crowd = (...common) => Array.from({ length: 25 }, (_, k) => hal(710 + k, `Document ${k}`, 'A. Exemple', 1990 + k, `${invent(mine, 40)} ${common.join('. ')}. ${invent(mine, 40)}`));
  // Deux expressions que peu de documents ont, dans un passage plein de trous dont chaque suite de cinq mots est partout : rien
  const quiet = await run(page, network({ hal: [topic, ...crowd(...USUAL, ...RARE.map(fives))] }), P.nothingYet(), { services: ['HAL'] });
  assert.deepEqual(quiet.said.map(r => r.why), []);
  // Deux morceaux rares ne suffisent pas à en faire un emprunt : la moitié des mots retrouvés au moins
  const still = await run(page, network({ hal: [topic, ...crowd(...USUAL)] }), P.nothingYet(), { services: ['HAL'] });
  assert.deepEqual(still.said.map(r => r.why), []);
  // Les mêmes trous, mais presque toutes ces suites ne sont que là : c'est un emprunt retouché
  const told = await run(page, network({ hal: [topic, ...crowd(USUAL[0])] }), P.nothingYet(), { services: ['HAL'] });
  assert.deepEqual(told.said.map(r => r.url), ['https://theses.hal.science/tel-700']);
}

// ── Ce que tout le monde recopie : un engagement, un serment, une définition ──
{
  // Trente mémoires ont la même page ; l'un d'eux a aussi, par hasard, la phrase d'avant. Rien à signaler
  const mine = dice(83);
  const OATH = invent(mine, 105);
  const BEFORE = invent(mine, 45);
  const page = blocks(invent(mine, 90), BEFORE, OATH, invent(mine, 90));
  const holds = (k, more = '') => `${invent(mine, 60)} ${more} ${OATH} ${invent(mine, 60)}`;
  const many = (n, make) => Array.from({ length: n }, (_, k) => make(k));
  const only = async (docs, services) => (await run(page, network(docs), P.nothingYet(), { services })).said;
  assert.deepEqual((await only({ hal: many(30, k => hal(600 + k, `Mémoire ${k}`, 'H. Exemple', 1995 + k, holds(k))) }, ['HAL'])).map(r => r.why), [], 'trente mémoires dans HAL');
  const one = await only({ hal: many(30, k => hal(600 + k, `Mémoire ${k}`, 'H. Exemple', 1995 + k, holds(k, k === 12 ? BEFORE : ''))) }, ['HAL']);
  assert.ok(one.every(r => r.found <= 60), `au plus la phrase que lui seul a aussi : ${one.map(r => r.why)}`);
  // Un article de Wikipédia qui la cite ne la rend pas suspecte ; seul à l'avoir, si
  const article = [{ title: 'Un engagement', text: `${invent(mine, 80)}\n\n${OATH}\n\n${invent(mine, 80)}` }];
  assert.deepEqual((await only({ hal: many(30, k => hal(600 + k, `Mémoire ${k}`, 'H. Exemple', 1995 + k, holds(k))), wiki: article }, ['HAL', 'Wikipédia'])).map(r => r.why), []);
  assert.equal((await only({ wiki: article }, ['HAL', 'Wikipédia'])).length, 1);
}

// ── Sa source est déjà là ────────────────────────────────────────
{
  const LOAN = pickFrom(OLD, 420, 105).replace(/\.$/, '');
  const near = retouch(LOAN, 0.2, dice(5));
  const memory = P.nothingYet();
  for (const s of [LOAN, near]) await run(blocks(invent(rnd, 60), s), network({ hal: [THESIS] }), memory, { services: ['HAL'] });
  const said = (...kids) => P.published(blocks(...kids), memory).map(r => [r.does, r.tip]);
  const [TIP_ALL, TIP_SOME] = ['Repris ? Vérifiez dans le document, puis mettez-les entre guillemets, avec la source.', 'Repris ? Ajoutez la source, et des guillemets si c\'est mot pour mot.'];
  assert.deepEqual(said(`${LOAN}.`), [['quote', TIP_ALL]]);
  assert.deepEqual(said(`${near}.`), [['source', TIP_SOME]]);
  assert.deepEqual(said(`${LOAN} (Vasseur, 2011).`), [['quote', 'La source y est ; il manque les guillemets.']]);
  assert.deepEqual(said(`${near} (Vasseur, 2011).`), [], 'repris avec ses mots, et la source : rien à dire');
  assert.deepEqual(said(p(near, note('Vasseur, 2011, p. 40.'), '.')), []);
  // Un nom commun entre parenthèses, une année seule, une autre source : ce n'est pas la sienne
  for (const other of ['(les vasseurs, donc)', '(en 2011)', '(Martin, 2019)', '(voir plus haut)']) assert.equal(said(`${near} ${other}.`).length, 1, other);
}

// ── La connexion tombe : on attend qu'elle revienne, sans rien perdre ──
{
  console.warn = () => {};
  const b = blocks(invent(rnd, 200), pickFrom(OLD, 15, 105), invent(rnd, 900));
  let [down, looks] = [false, 0];
  const net = Object.assign(network({ hal: [THESIS] }, (n, service) => { if (service === 'HAL' && n === 2 && !looks) down = true; return down ? new TypeError('Failed to fetch') : null; }), { online: () => { if (down && ++looks > 90) down = false; return !down; } });
  const { got, said, steps } = await run(b, net);
  assert.deepEqual([got.services.HAL.how, got.services['Wikipédia'].how, got.services.OpenAlex.how, got.offline, said.length], ['done', 'done', 'done', false, 1], 'cinq minutes de tunnel ne coûtent rien');
  assert.ok(steps.some(x => x.services.HAL.wait === 3 && x.services.HAL.cut) && net.waits.filter(ms => ms === 3000).length > 40, 'elle regarde toutes les trois secondes');
  // On l'arrête pendant ce temps : elle s'arrête
  const job = new AbortController();
  const lost = Object.assign(network({}, () => new TypeError('Failed to fetch')), { online: () => false, signal: job.signal });
  lost.wait = async ms => { lost.waits.push(ms); if (lost.waits.length === 9) job.abort(); if (job.signal.aborted) throw new DOMException('stop', 'AbortError'); };
  const cut = await run(b, lost);
  assert.deepEqual([cut.got.stopped, cut.got.offline, cut.said], [true, false, []]);
  const { memory } = cut;
  // Un service muet n'a rien lu : tout reste à chercher chez lui, rien chez les autres
  const half = await run(b, network({ hal: [THESIS] }, (n, service) => (service === 'HAL' ? { status: 500 } : null)), memory);
  const left = P.leftIn(read(b), half.memory);
  assert.deepEqual([left.by.HAL, left.by['Wikipédia'], left.by.OpenAlex], [read(b).count, 0, 0]);
  assert.equal(left.words, read(b).count);
  assert.ok(Array.isArray(left.asks) && left.asks.length > 0 && typeof left.probes === 'number', 'une page restée sur la version d\'avant lit encore ce nombre');
  console.warn = warn;
}

// ── Ce qui est déjà cherché, et n'a pas changé, ne l'est pas deux fois ──
{
  const LOAN = pickFrom(OLD, 420, 105);
  const parts = [invent(rnd, 150), LOAN, invent(rnd, 150), invent(rnd, 150)];
  const first = blocks(...parts);
  const { memory } = await run(first, network({ hal: [THESIS] }));
  const kept = JSON.stringify(memory);
  for (const w of [...parts.join(' ').matchAll(/\p{Ll}{5,}/gu)].map(x => x[0])) assert.ok(!kept.includes(w) || TITLE.includes(w), `« ${w} » : ce qui se retient n'a pas un mot du texte`);
  const same = network({ hal: [THESIS] });
  const again = await run(first, same, memory);
  assert.deepEqual([same.sent.length, again.said.length, P.leftIn(read(first), memory)], [0, 1, { pieces: 0, words: 0, probes: 0, asks: [], by: { HAL: 0, 'Wikipédia': 0, OpenAlex: 0 }, days: 0 }]);
  // Un paragraphe changé : lui seul repart, et les quelques phrases qui le touchent
  parts[2] = invent(rnd, 150);
  const next = blocks(...parts);
  const left = P.leftIn(read(next), memory);
  assert.ok(left.words >= 150 && left.words <= 250, `${left.words} mots sur ${read(next).count}`);
  const some = network({ hal: [THESIS] });
  await run(next, some, memory);
  const far = pickFrom(parts[0], 0, 80).toLowerCase();
  for (const { says } of some.sent) for (const [, q] of says.matchAll(/"([^"]+)"/g)) assert.ok(!far.includes(q), q);
  assert.equal(P.leftIn(read(next), memory).words, 0);
  // Un mois plus tard, tout est à revoir : de nouveaux documents ont paru
  const later = Date.now() + 31 * 864e5;
  assert.deepEqual(P.remember(JSON.parse(kept), later), P.nothingYet());
  assert.deepEqual(P.remember(JSON.parse(kept)), JSON.parse(kept));
  assert.deepEqual(P.remember('abîmé'), P.nothingYet());
  assert.deepEqual(P.leftIn(read(first), P.nothingYet()).days, null);
}

// ── Pause, reprise ; un service muet ; trop de demandes ──────────
{
  const b = blocks(...Array.from({ length: 30 }, () => invent(rnd, 150)), pickFrom(OLD, 15, 105));
  const book = read(b);
  const memory = P.nothingYet();
  const job = new AbortController();
  const net = network({ hal: [THESIS] }, (n, service) => { if (service === 'HAL' && n === 4) job.abort(); return null; });
  net.signal = job.signal;
  let kept = 0;
  const cut = await P.search(book, memory, net, { services: ['HAL'], keep: () => { kept++; } });
  assert.deepEqual([cut.stopped, cut.services.HAL.done > 0, cut.services.HAL.done < book.pieces.length, kept > 0], [true, true, true, true]);
  const was = net.sent.flatMap(x => [...x.says.matchAll(/a\d+=\{!dismax\}"([^"]+)"/g)].map(m => m[1])).filter(q => words(q) === 6);
  const rest = network({ hal: [THESIS] });
  const end = await P.search(book, memory, rest, { services: ['HAL'] });
  const now = rest.sent.flatMap(x => [...x.says.matchAll(/a\d+=\{!dismax\}"([^"]+)"/g)].map(m => m[1])).filter(q => words(q) === 6);
  assert.deepEqual([end.stopped, end.services.HAL.done, P.published(b, memory).length], [false, book.pieces.length, 1]);
  assert.ok(now.length + was.length <= book.pieces.reduce((n, x) => n + x.probes.length, 0) + 45, 'elle reprend où elle en était');

  console.warn = () => {};
  const small = blocks(invent(rnd, 200), pickFrom(OLD, 15, 105));
  // Un service qui ne répond pas n'arrête pas les autres
  const deaf = await run(small, network({ hal: [THESIS] }, (n, service) => (service === 'Wikipédia' ? new TypeError('Failed to fetch') : null)));
  assert.deepEqual([deaf.got.services.HAL.how, deaf.got.services['Wikipédia'].how, deaf.got.services.OpenAlex.how, deaf.got.offline, deaf.said.length], ['done', 'mute', 'done', false, 1]);
  const broken = await run(small, network({ hal: [THESIS] }, (n, service) => (service === 'HAL' ? { status: 500 } : null)));
  assert.deepEqual([broken.got.services.HAL.how, broken.got.services['Wikipédia'].how], ['mute', 'done']);
  const shaky = await run(small, network({ hal: [THESIS] }, (n, service) => (service === 'HAL' && n === 2 ? { status: 502 } : null)), P.nothingYet(), { services: ['HAL'] });
  assert.deepEqual([shaky.got.services.HAL.how, shaky.said.length], ['done', 1], 'une panne d\'un instant ne l\'arrête pas');
  // Tous muets : pas de connexion
  const off = await run(small, network({}, () => new TypeError('Failed to fetch')));
  assert.deepEqual([off.got.offline, off.said], [true, []]);
  // Trop de demandes : on attend ce que le service demande, puis on ralentit
  const slow = network({ hal: [THESIS] }, (n, service) => (service === 'HAL' && n === 1 ? { status: 429, head: { 'retry-after': '12' } } : null));
  const late = await run(small, slow, P.nothingYet(), { services: ['HAL'] });
  assert.deepEqual([late.got.services.HAL.how, slow.waits.includes(13000), late.got.services.HAL.pace > 300, late.steps.some(s => s.services.HAL.wait === 13 && !s.services.HAL.cut), late.said.length], ['done', true, true, true, 1]);
  // Il refuse toujours : on n'insiste pas. Il demande d'attendre des heures : sa limite du jour est atteinte
  const shut = network({}, () => ({ status: 429, head: { 'retry-after': '5' } }));
  assert.deepEqual([(await run(small, shut, P.nothingYet(), { services: ['Wikipédia'] })).got.services['Wikipédia'].how, shut.sent.length], ['part', 4]);
  // Une réponse perdue en route : un nouvel essai suffit
  const lost = network({ hal: [THESIS] }, (n, service) => (service === 'HAL' && n === 2 ? new TypeError('Failed to fetch') : null));
  const found = await run(small, lost, P.nothingYet(), { services: ['HAL'] });
  assert.deepEqual([found.got.services.HAL.how, found.steps.some(s => s.services.HAL.wait === 4 && s.services.HAL.cut), found.said.length], ['done', true, 1]);
  const spent = network({}, () => ({ status: 429, head: { 'retry-after': '40000' } }));
  assert.deepEqual([(await run(small, spent, P.nothingYet(), { services: ['OpenAlex'] })).got.services.OpenAlex.how, spent.sent.length], ['spent', 1]);

  // Wikipédia n'accorde que dix demandes par minute à qui ne se présente pas : tout le texte est d'abord vu de loin, puis de près, jusqu'à ce que l'on se lasse
  {
    const ARTICLE = invent(rnd, 900);
    const parts = Array.from({ length: 160 }, () => invent(rnd, 95));
    [20, 90, 155].forEach((k, i) => { parts[k] = pickFrom(ARTICLE, 60 + i * 270, 90); });
    const long = blocks(...parts);
    let left = 10;
    const strict = network({ wiki: [{ title: 'Le bac', text: ARTICLE }] }, () => (left-- > 0 ? null : { status: 429, head: { 'retry-after': '55' } }));
    strict.wait = async ms => { strict.waits.push(ms); if (ms > 50000) left = 10; };
    const memory = P.nothingYet();
    const far = await run(long, strict, memory, { services: ['Wikipédia'] });
    const { how, done, all } = far.got.services['Wikipédia'];
    assert.deepEqual([how, done > 0 && done < all], ['part', true]);
    assert.deepEqual(far.said.map(x => x.from[0]), [20, 90, 155], 'les trois passages sont vus, même celui de la fin');
    assert.ok(strict.waits.reduce((n, ms) => n + (ms > 3000 ? ms : 0), 0) <= 240000, 'jamais plus de quatre minutes d\'attente');
    // La suite, un autre jour : seulement ce qui manque
    const again = network({ wiki: [{ title: 'Le bac', text: ARTICLE }] });
    const rest = await run(long, again, memory, { services: ['Wikipédia'] });
    const asked = net => net.sent.flatMap(x => [...x.says.matchAll(/"([^"]+)"/g)].map(m => m[1]));
    const once = new Set(asked(strict));
    assert.deepEqual([rest.got.services['Wikipédia'].how, rest.got.services['Wikipédia'].done, rest.said.length], ['done', all, 3]);
    assert.ok(asked(again).filter(q => once.has(q)).length < 60, 'rien, ou presque, n\'est redemandé');
  }
  console.warn = warn;
}

// ── Le texte a changé depuis ─────────────────────────────────────
{
  const LOAN = pickFrom(OLD, 555, 90);
  const { memory } = await run(blocks(invent(rnd, 90), LOAN), network({ hal: [THESIS] }), P.nothingYet(), { services: ['HAL'] });
  const said = (...kids) => { const b = blocks(...kids); return P.published(b, memory).map(r => [r.title, r.found, r.marks.map(m => m[0]), r.put]); };
  const bare = LOAN.replace(/\.$/, '');
  assert.deepEqual(said('Une phrase de plus.', p(`Avant, ${bare}, après.`)), [['Passage retrouvé', 90, [1], null]], 'à sa nouvelle place');
  assert.equal(said(LOAN.split(' ').map((w, k) => (k === 30 ? 'autrement' : w)).join(' ')).length, 1, 'un mot changé ne le cache pas');
  assert.deepEqual(said(invent(rnd, 120)), [], 'récrit : plus rien à dire');
  assert.deepEqual(said(`Elle écrit : « ${bare} » (Vasseur, 2011).`), [], 'entre guillemets, avec sa source');
  assert.deepEqual(said(`Elle écrit : « ${bare} ».`), [['Citation sans source', 90, [0], [0, 17 + bare.length]]]);
  assert.deepEqual(said(LOAN, invent(rnd, 60), LOAN).map(x => x[2]), [[0], [2]], 'écrit deux fois, montré deux fois');
  // Sur deux paragraphes : chacun ses guillemets et sa source
  const [ONE, TWO] = [pickFrom(LOAN, 0, 45), pickFrom(LOAN, 45, 45)];
  assert.deepEqual(said(ONE, TWO), [['Passage retrouvé', 90, [0, 1], null]]);
  assert.deepEqual(said(p(`« ${ONE} »`, note('Vasseur, 2011.')), TWO), [['Passage retrouvé', 45, [1], null]]);
  assert.deepEqual(said(p(`« ${ONE} »`, note('Vasseur, 2011.')), p(`« ${TWO} »`, note('Ibid.'))), []);
  const b = blocks(LOAN);
  const [r] = P.published(b, memory);
  assert.deepEqual(P.published(b, memory, { kept: new Set(r.keep) }), [], '« Je garde »');
  assert.deepEqual(P.published(b, memory, { muted: new Set(r.mute) }), [], '« Ignorer ce document »');
  assert.deepEqual(P.published(b, P.nothingYet()), []);
}
console.log('plagiat : la recherche en ligne OK');
