// Tests de la logique pure (dates, série, rythme, échéance, rétroplanning, titres)
// Lancer : node tests/core.test.mjs
import assert from 'node:assert/strict';
import * as C from '../core.js';
import * as A from '../agenda.js';

// Dates
assert.equal(C.addDays('2026-03-28', 2), '2026-03-30'); // passage heure d'été
assert.equal(C.diffDays('2026-03-28', '2026-03-30'), 2);
assert.equal(C.diffDays('2026-10-24', '2026-10-26'), 2); // heure d'hiver
assert.equal(C.weekday('2026-11-25'), 3); // mercredi
assert.equal(C.mondayOf('2026-11-29'), '2026-11-23');
assert.equal(C.isDayKey('2026-02-30'), false);
assert.equal(C.isDayKey('2026-02-28'), true);
// Jours d'écriture
assert.equal(C.countWritingDays('2026-11-23', '2026-11-29', [1,2,3,4,5]), 5);
assert.equal(C.countWritingDays('2026-11-23', '2026-12-06', [1,2,3,4,5]), 10);
assert.equal(C.countWritingDays('2026-11-25', '2026-11-24', [1,2,3,4,5]), 0);
assert.equal(C.nthWritingDay('2026-11-27', 2, [1,2,3,4,5]), '2026-11-30'); // ven -> lun
assert.equal(C.nthWritingDay('2026-11-27', 1, []), '2026-11-27');

// Série : jours d'écriture lun-ven, week-end ignoré
const st = { writingDays: [1,2,3,4,5], trackedSince: '2026-11-01', activity: { '2026-11-19': 2, '2026-11-20': 1, '2026-11-23': 3, '2026-11-24': 1 }, journal: {} };
assert.deepEqual(C.streak(st, '2026-11-25'), { count: 4, includesToday: false });
st.activity['2026-11-25'] = 1;
assert.deepEqual(C.streak(st, '2026-11-25'), { count: 5, includesToday: true });
// note seule = jour actif
st.journal['2026-11-18'] = [{ n: 'lecture' }];
assert.equal(C.streak(st, '2026-11-25').count, 6);
// Ajouter le samedi ne rejuge pas les samedis passés : la série ne retombe pas (state.daysFrom)
{
  const day = k => [k, 1];
  const weeks = { writingDays: [1, 2, 3, 4, 5], trackedSince: '2026-12-07', pauses: [], rework: {}, cuts: {}, journal: {}, time: {},
    activity: Object.fromEntries(['07', '08', '09', '10', '11', '14', '15', '16', '17', '18'].map(d => day(`2026-12-${d}`))) };
  const before = C.streak(weeks, '2026-12-21').count;                                   // lundi 21, rien encore aujourd'hui
  const added = { ...weeks, writingDays: [1, 2, 3, 4, 5, 6], daysFrom: ['', '', '', '', '', '', '2026-12-21'] };
  assert.deepEqual([before, C.streak(added, '2026-12-21').count], [10, 10]);
  assert.equal(C.streak({ ...added, daysFrom: [] }, '2026-12-21').count, 0, 'sans ce repère, le samedi 19 coupait la série');
  assert.equal(C.streak({ ...added, activity: { ...weeks.activity, '2026-12-21': 1 } }, '2026-12-28').count, 0, 'le samedi 26 compte, lui');
}
// Décocher un jour puis le recocher aussitôt ne pardonne pas les jours manqués
{
  const s = { writingDays: [1, 2, 3, 4, 5], daysFrom: [], slots: [], sessionTime: '09:00', sessionMinutes: 60 };
  A.setWritingDays(s, [2, 3, 4, 5]);
  A.setWritingDays(s, [1, 2, 3, 4, 5]);
  assert.deepEqual(s.daysFrom, [], 'le lundi retrouve son passé');
  A.setWritingDays(s, [1, 2, 3, 4, 5, 6]);
  A.setWritingDays(s, [1, 2, 3, 4, 5]);
  A.setWritingDays(s, [1, 2, 3, 4, 5, 6]);
  assert.equal(s.daysFrom[6], C.todayKey(), 'un jour jamais coché avant ne compte que d\'aujourd\'hui');
}
// Un jour ajouté ne s'attend qu'à partir du moment où on l'a coché
{
  const s = { writingDays: [1, 2, 3, 4, 5, 6], daysFrom: ['', '', '', '', '', '', '2026-12-27'] };
  assert.deepEqual(['2026-12-25', '2026-12-26', '2027-01-02'].map(k => C.dayExpected(s, k)), [true, false, true], 'le samedi coché le dimanche ne reproche pas la veille');
}

// Rythme : la moyenne des dernières semaines finies, qu'on peut refaire soi-même sur les barres
const weekly = (monday, list, day = 2) => Object.fromEntries(list.map((n, i) => [C.addDays(monday, 7 * i + day), n]).filter(x => x[1]));
const upTo = (s, k) => ({ ...s, activity: Object.fromEntries(Object.entries(s.activity).filter(([d]) => d <= k)) });
const perWeek = (s, k, written = 0) => Math.round(C.pace(upTo(s, k), k, written).forecast * 7000) / 1000;
{
  const all = [1, 2, 3, 4, 5];
  // Mercredi 25 novembre 2026 : neuf pages par semaine tout l'été, puis trois pendant les douze dernières semaines finies
  const st = { trackedSince: '2026-06-01', writingDays: all, activity: weekly('2026-06-01', [...Array(13).fill(9), ...Array(12).fill(3)]) };
  const p = C.pace(st, '2026-11-25', 0);
  assert.deepEqual([p.basis, p.forecast * 7, p.weeks, p.pages, p.live, p.now, p.ready], ['recent', 3, 12, 36, false, 0, ''], 'trente-six pages en douze semaines : trois par semaine');
  // Le même toute la semaine, qu'on ait écrit ou non : il ne baisse pas parce qu'on est mardi
  const days = Array.from({ length: 7 }, (_, i) => C.addDays('2026-11-23', i));
  assert.deepEqual(days.map(k => perWeek(st, k)), Array(7).fill(3));
  assert.deepEqual(days.map(k => perWeek({ ...st, activity: { ...st.activity, '2026-11-24': 2 } }, k)), Array(7).fill(3), 'une semaine en dessous de la moyenne attend lundi pour compter');
  // Une bonne semaine le relève aussitôt, et rien ne saute le lundi suivant
  const good = { ...st, activity: { ...st.activity, '2026-11-24': 5 } };
  assert.deepEqual([perWeek(good, '2026-11-23'), perWeek(good, '2026-11-24'), perWeek(good, '2026-11-29'), perWeek(good, '2026-11-30')], [3, 3.167, 3.167, 3.167]);
  assert.equal(C.pace(good, '2026-11-25', 0).live, true, 'celle-ci comprise');
  // Une semaine sans une page : trois pages de moins sur les douze semaines, à partir de lundi
  assert.equal(perWeek(st, '2026-11-30'), 2.75);

  // Peu de pages : on remonte plus loin que douze semaines, et de moins en moins à mesure qu'on écrit
  const few = n => { const x = C.pace({ trackedSince: '2026-01-05', writingDays: all, activity: weekly('2026-01-05', Array.from({ length: 46 }, (_, i) => (i % 2 ? n : 0))) }, '2026-11-25', 0); return [x.weeks, Math.round(x.forecast * 70) / 10]; };
  assert.deepEqual([few(4), few(1.5), few(1), few(0.5)], [[12, 2], [15, 0.8], [23, 0.5], [26, 0.3]]);
  // Une page de plus ne fait jamais tout basculer : au plus un dixième
  for (let extra = 0.5; extra <= 6; extra += 0.5) {
    const at = x => C.pace({ trackedSince: '2026-06-01', writingDays: all, activity: { ...weekly('2026-06-01', Array.from({ length: 25 }, (_, i) => (i % 2 ? 2 : 0))), '2026-11-20': x } }, '2026-11-25', 0).forecast;
    assert.ok(at(extra) > at(extra - 0.5) && at(extra) / at(extra - 0.5) < 1.1, `de ${extra - 0.5} à ${extra} page : ${at(extra - 0.5) * 7} puis ${at(extra) * 7}`);
  }

  // Six semaines de terrain déclarées : ni pages ni jours, le rythme d'avant reste le rythme ; sans les déclarer, il baisse
  const away = { ...st, pauses: [{ from: '2026-11-23', to: '2027-01-03', kind: 'terrain' }] };
  assert.deepEqual(['2026-11-25', '2026-12-16', '2027-01-04'].map(k => perWeek(away, k)), [3, 3, 3]);
  assert.equal(perWeek(st, '2027-01-04'), 1.5);
  assert.equal(C.pace(away, '2026-12-16', 0).share, 0, 'rien n\'est attendu de cette semaine-là');

  // Deux pages le samedi seulement, une page du lundi au vendredi : le même rythme tous les jours, dès qu'on a le recul
  const sat = { trackedSince: '2026-11-02', writingDays: [6], activity: weekly('2026-11-02', [2, 2, 2, 2, 2], 5) };
  assert.deepEqual(['2026-11-16', '2026-11-20', '2026-11-21', '2026-11-22', '2026-11-25', '2026-11-28', '2026-12-04', '2026-12-13'].map(k => perWeek(sat, k)), Array(8).fill(2));
  assert.ok(perWeek(sat, '2026-12-14') < 1.75, 'un samedi sauté se voit le lundi, pas avant');
  assert.equal(perWeek({ ...sat, pauses: [{ from: '2026-11-23', to: '2026-11-27', kind: 'conges' }] }, '2026-12-04'), 2, 'absent du lundi au vendredi, présent le samedi : la semaine compte entière');
  assert.equal(perWeek({ ...sat, activity: { ...sat.activity, '2026-11-28': 0 }, pauses: [{ from: '2026-11-28', to: '2026-11-29', kind: 'conges' }] }, '2026-12-04'), 2, 'absent ce samedi-là : elle ne compte pas');
  const daily = { trackedSince: '2026-11-02', writingDays: all, activity: {} };
  for (let k = '2026-11-02'; k < '2026-11-28'; k = C.addDays(k, 1)) if (![0, 6].includes(C.weekday(k))) daily.activity[k] = 1;
  assert.deepEqual(['2026-11-17', '2026-11-18', '2026-11-21', '2026-11-23', '2026-11-27', '2026-11-29'].map(k => perWeek(daily, k)), Array(6).fill(5));

  // Les premiers jours : ni rythme, ni date ; et l'on sait quel lundi ils arriveront, entre onze et dix-sept jours plus tard
  const first = days.map(d => C.pace({ trackedSince: d, writingDays: all, activity: { [d]: 1 } }, d, 1));
  assert.deepEqual([...new Set(first.map(x => x.basis))], ['early']);
  assert.deepEqual(first.map(x => x.ready), ['2026-12-07', '2026-12-07', '2026-12-07', '2026-12-07', '2026-12-14', '2026-12-14', '2026-12-14']);
  days.forEach((d, i) => {
    const s = { trackedSince: d, writingDays: all, activity: { [d]: 1 } };
    const on = k => C.pace(s, k, 1);
    assert.deepEqual([on(C.addDays(first[i].ready, -1)).basis, on(C.addDays(first[i].ready, -1)).ready, on(first[i].ready).basis, on(first[i].ready).ready], ['early', first[i].ready, 'recent', ''], 'le jour dit, ni avant ni après : ' + d);
  });
  assert.equal(C.pace({ trackedSince: '2026-11-23', writingDays: all, pauses: [{ from: '2026-11-30', to: '2026-12-13', kind: 'conges' }], activity: { '2026-11-23': 1 } }, '2026-11-25', 1).ready, '2026-12-21', 'deux semaines de congés le repoussent d\'autant');

  // Rien noté depuis le début du suivi : rien à dire, même après trois semaines
  const none = C.pace({ trackedSince: '2026-11-02', writingDays: all, activity: {} }, '2026-11-25', 100);
  assert.deepEqual([none.basis, none.forecast, none.ready], ['none', 0, '']);
  // Nouvel inscrit avec 100 pages déjà écrites : elles ne gonflent pas le rythme
  const p0 = C.pace({ trackedSince: '2026-11-25', startDate: null, activity: {} }, '2026-11-25', 100);
  assert.deepEqual([p0.basis, p0.forecast], ['none', 0]);
  // Date de début = jour de l'inscription : pas de moyenne absurde (100 pages en 1 jour)
  assert.equal(C.pace({ trackedSince: '2026-11-25', startDate: '2026-11-25', activity: {} }, '2026-11-25', 100).forecast, 0);
  // On écrivait déjà avant : la moyenne depuis la date de début sert en attendant, comptée jusqu'à dimanche, puis s'efface
  const prior = { trackedSince: '2026-11-20', startDate: '2026-01-01', writingDays: all, activity: { '2026-11-20': 5 } };
  const p1 = C.pace(prior, '2026-11-25', 100);
  assert.equal(p1.basis, 'average');
  assert.ok(Math.abs(p1.forecast - 100 / C.diffDays('2026-01-01', '2026-11-23')) < 1e-9);
  assert.equal(new Set(days.map(k => C.pace(prior, k, 100).forecast)).size, 1, 'la même toute la semaine');
  assert.ok(C.pace({ ...prior, activity: { ...prior.activity, '2026-11-24': 6 } }, '2026-11-25', 106).forecast > p1.forecast, 'une bonne semaine la relève');
  assert.deepEqual(['2026-12-06', '2026-12-07'].map(k => C.pace(prior, k, 100).basis), ['average', 'recent']);
  // Plus rien d'écrit depuis : la moyenne des débuts, faute de mieux
  assert.equal(C.pace({ ...prior, activity: {} }, '2027-02-01', 100).basis, 'average');

  // Les quatre dernières semaines, jour pour jour, sans les jours de pause
  assert.deepEqual([p.month.pages, p.month.rate, p.month.days], [9, 2.25, 28], 'trois mercredis à trois pages : celui d\'aujourd\'hui n\'est pas écrit');
  assert.deepEqual([C.pace(away, '2026-11-29', 0).month.days, C.pace(away, '2026-12-25', 0).month], [21, null]);
}

// 100 % veut dire « tout est écrit »
assert.deepEqual([[0, 0], [0, 80], [40, 80], [79.6, 80], [79.96, 80], [80, 80], [90, 80]].map(a => C.percent(...a)), [0, 0, 50, 99, 100, 100, 100]);

// Prévision avec échéance
const fc = C.forecast({ trackedSince: '2026-10-01', startDate: '2026-01-01', activity: { '2026-11-21': 14, '2026-11-01': 14 }, deadline: '2027-01-15', dueFrom: '2026-11-25', marginDays: 14, writingDays: [1,2,3,4,5] }, { total: 150, written: 100 }, '2026-11-25');
assert.equal(fc.writingEnd, '2027-01-01');
assert.equal(fc.daysLeft, 38);
// 28 pages en sept semaines, plus les quatre premiers jours : 3,7 par semaine. Celle-ci en donnera autant, et il faudra ensuite douze semaines et demie
assert.ok(Math.abs(fc.velocity - 28 / (7 + 4 / 7)) < 1e-9);
assert.equal(fc.projectedEnd, C.addDays('2026-11-29', Math.ceil((50 - fc.velocity) / fc.velocity * 7)));
assert.equal(fc.projectedEnd, '2027-02-25');
assert.deepEqual([fc.status, fc.margin, fc.slack, fc.late], ['behind', -55, -41, true]);
assert.ok(Math.abs(fc.perWeek - 50 / 28 * 5) < 0.01, 'à tenir : 50 pages en 28 jours d\'écriture, cinq par semaine');
assert.ok(Math.abs(fc.missing - Math.max(0, fc.need - fc.velocity)) < 0.06 && fc.missing > 3, 'ce qu\'il manque par semaine pour arriver à l\'heure : ' + fc.missing);
assert.equal(fc.gainToday, 0, 'rien écrit aujourd\'hui');
assert.deepEqual([Math.round(fc.toKeep * 10) / 10, fc.gainPerPage], [3.7, 0], 'il faut d\'abord que la semaine vaille les autres : une page de plus ne déplace pas encore la date');
assert.equal(fc.writingDaysLeft, C.countWritingDays('2026-11-25', '2027-01-01', [1,2,3,4,5]));
assert.equal(fc.dailyGoal, Math.round(50 / fc.writingDaysLeft * 10) / 10, 'l\'objectif du jour est le rythme à tenir, au dixième');
{
  // La part du jour se compte sur ce qui restait ce matin : elle ne fond pas à mesure qu'on écrit
  const base = { trackedSince: '2026-11-20', activity: {}, deadline: '2026-12-31', dueFrom: '2026-11-25', marginDays: 0, writingDays: [1, 2, 3, 4, 5] };
  const goal = (written, day) => C.forecast({ ...base, activity: { '2026-11-25': day } }, { total: 60, written: 20 + written }, '2026-11-25').dailyGoal;
  assert.deepEqual([goal(0, 0), goal(1, 1), goal(2.4, 2.4)], [1.5, 1.5, 1.5], '40 pages, 27 jours');
  // Les pages d'un jour où l'on n'attendait rien allègent aussitôt les suivants
  const off = (day, on) => C.forecast({ ...base, activity: { '2026-11-28': day } }, { total: 60, written: 20 + day }, on).perWritingDay;
  assert.deepEqual([off(0, '2026-11-28'), off(5, '2026-11-28'), off(0, '2026-11-30'), off(5, '2026-11-30')], [40 / 24, 35 / 24, 40 / 24, 35 / 24], 'dès le samedi, et le lundi pareil');
  // Très peu par jour : une demi-page, moins souvent
  assert.equal(C.forecast({ ...base, deadline: '2027-12-31' }, { total: 60, written: 20 }, '2026-11-25').dailyGoal, 0.5);
}
{
  // Les jours où l'on écrit, un par un : la semaine type, moins les pauses, plus les jours cochés
  const s = { writingDays: [1, 2, 3, 4, 5], pauses: [{ from: '2026-12-21', to: '2026-12-31', kind: 'conges' }], extraDays: [], sessions: [] };
  const n = () => C.countWritingDays('2026-11-25', '2026-12-31', s.writingDays, s.pauses, C.plusDays(s));
  assert.equal(n(), 18);
  assert.deepEqual([C.worksOn(s, '2026-11-25'), C.worksOn(s, '2026-11-28'), C.worksOn(s, '2026-12-22')], [true, false, false]);
  assert.equal(C.toggleDay(s, '2026-11-28'), true, 'un samedi en plus');
  assert.equal(C.toggleDay(s, '2026-12-22'), true, 'un jour au milieu des congés');
  assert.deepEqual([n(), s.extraDays, s.pauses.length], [20, ['2026-11-28', '2026-12-22'], 1], 'les congés restent');
  assert.equal(C.toggleDay(s, '2026-11-26'), false, 'un jeudi en moins');
  assert.deepEqual([n(), s.pauses[0]], [19, { from: '2026-11-26', to: '2026-11-26', kind: 'autre' }]);
  assert.equal(C.nthWritingDay('2026-11-26', 2, s.writingDays, s.pauses, C.plusDays(s)), '2026-11-28', 'vendredi, puis ce samedi-là');
  C.toggleDay(s, '2026-11-26'); C.toggleDay(s, '2026-11-28'); C.toggleDay(s, '2026-12-22');
  assert.deepEqual([n(), s.extraDays, s.pauses.length], [18, [], 1], 'tout revient');
  // Une séance posée à une date compte aussi, une seule fois, et s'en va avec le jour
  s.sessions = [{ d: '2026-11-29', t: '10:00', m: 60 }, { d: '2026-11-27', t: '18:00', m: 60 }];
  s.extraDays = ['2026-11-29'];
  assert.deepEqual([n(), C.plusDays(s)], [19, ['2026-11-29']], 'le vendredi compte déjà');
  C.toggleDay(s, '2026-11-29');
  assert.deepEqual([n(), s.sessions.map(x => x.d)], [18, ['2026-11-27']]);
  C.toggleDay(s, '2026-11-27');
  assert.deepEqual([n(), s.sessions.length, C.worksOn(s, '2026-11-27')], [17, 0, false], 'un vendredi à son heure à soi, décoché');
  // Un jour en plus ne se retourne jamais contre la série
  const st = { writingDays: [1, 2, 3, 4, 5], pauses: [], journal: {}, trackedSince: '2026-11-02', activity: { '2026-11-19': 1, '2026-11-20': 1, '2026-11-23': 1 }, extraDays: ['2026-11-21'] };
  assert.equal(C.streak(st, '2026-11-23').count, 3);
  assert.deepEqual(C.cleanDays(['2026-12-02', 'x', '2026-12-02', '2020-01-01', null, '2026-12-01'], '2026-11-25'), ['2026-12-01', '2026-12-02']);
}
// Le temps pour relire : il ne fond pas de jour en jour, et il cède quand il ne laisse plus un seul jour pour écrire
{
  const s = { workType: 'these', writingDays: [1, 2, 3, 4, 5], pauses: [], extraDays: [], sessions: [], deadline: '2027-10-30', dueFrom: '2027-01-04', marginDays: null };      // un samedi
  const on = (day, more = {}) => C.proofDays({ ...s, ...more }, day);
  assert.deepEqual([on('2027-03-01'), on('2027-09-01'), on('2027-10-08'), on('2027-10-09'), on('2027-10-20')], [21, 21, 21, 4, 4], 'trois semaines, puis quatre jours dès qu\'il ne reste qu\'un samedi');
  assert.deepEqual([on('2027-10-25'), on('2027-10-26'), on('2027-10-28'), on('2027-10-29'), on('2027-10-30')], [4, 1, 1, 0, 0]);
  assert.deepEqual([on('2027-10-08', { marginDays: 7 }), on('2027-10-25', { marginDays: 7 }), on('2027-10-09', { marginDays: 0 })], [7, 4, 0], 'celui qu\'on a réglé tient tant qu\'il peut');
  // Un dépôt donné à trois semaines : quatre jours, comptés du jour où la date est donnée
  assert.deepEqual([on('2027-10-09', { dueFrom: '2027-10-09' }), on('2027-10-12', { dueFrom: '2027-10-09' })], [4, 4]);
  // Jamais « aucun jour d'écriture » tant qu'il en reste un avant le rendu
  for (let day = '2027-09-01'; day < '2027-10-30'; day = C.addDays(day, 1)) {
    const fc = C.forecast({ ...s, activity: {}, trackedSince: '2027-01-04' }, { total: 200, written: 180 }, day);
    if (C.countWritingDays(day, '2027-10-30', s.writingDays, [])) assert.ok(fc.writingDaysLeft > 0, day);
  }
}

{
  // Finir à temps : une date, un temps pour relire, des jours, et les pages par jour
  const s = { workType: 'memoire', trackedSince: '2026-11-20', activity: {}, deadline: '2027-01-29', dueFrom: '2026-11-25', marginDays: 7, writingDays: [1, 2, 3, 4, 5], pauses: [], extraDays: [], sessions: [], dailyGoal: 4 };
  const t = { total: 80, written: 30 };
  let p = C.duePlan(s, t, '2026-11-25');
  assert.deepEqual([p.is, p.end, p.proof, p.pages, p.days, p.tip], ['ok', '2027-01-22', 7, 50, 43, null]);
  assert.ok(Math.abs(p.perDay - 50 / 43) < 1e-9);
  // Peu de jours : la journée est lourde, et le samedi l'allège
  p = C.duePlan({ ...s, writingDays: [3] }, t, '2026-11-25');
  assert.deepEqual([p.days, p.tip.day], [9, 6]);
  assert.ok(p.perDay > 5 && p.tip.perDay < 3);
  // Tous les jours sont pris : il reste le temps de relecture
  p = C.duePlan({ ...s, deadline: '2026-12-09', writingDays: [0, 1, 2, 3, 4, 5, 6] }, t, '2026-11-25');
  assert.deepEqual([p.days, p.tip.margin], [8, 3]);
  assert.equal(C.duePlan({ ...s, deadline: '2026-12-09', marginDays: 3, writingDays: [0, 1, 2, 3, 4, 5, 6] }, t, '2026-11-25').tip.margin, 1, 'puis la veille');
  const is = extra => C.duePlan({ ...s, ...extra }, t, '2026-11-25').is;
  assert.deepEqual([is({ deadline: null }), is({ deadline: '2026-11-01' }), is({ deadline: '2026-11-29', marginDays: 0, writingDays: [1] })], ['none', 'past', 'nodays']);
  assert.deepEqual([C.duePlan(s, { total: 0, written: 0 }, '2026-11-25').is, C.duePlan(s, { total: 80, written: 80 }, '2026-11-25').is], ['empty', 'done']);
}
{
  // Ce que la journée fait gagner : rien tant que la semaine ne vaut pas les autres, puis autant de jours que le dit « gainToday »
  const base = { trackedSince: '2026-10-01', activity: { '2026-11-21': 14, '2026-11-01': 14 } };
  const today = pages => C.forecast({ ...base, activity: { ...base.activity, '2026-11-25': pages } }, { total: 150, written: 100 + pages }, '2026-11-25');
  const f0 = today(0);
  for (const n of [1, 3, 3.6, 4, 6, 14]) assert.equal(today(n).gainToday, C.diffDays(today(n).projectedEnd, f0.projectedEnd), n + ' pages');
  assert.deepEqual([1, 3, 3.6].map(n => [today(n).gainToday, Math.round(today(n).toKeep * 10) / 10]), [[0, 2.7], [0, 0.7], [0, 0.1]]);
  assert.ok(today(6).gainToday > 5 && today(14).gainToday > 30 && today(14).toKeep === 0, `six pages : ${today(6).gainToday} jours, quatorze : ${today(14).gainToday}`);
  // Sans échéance : un pronostic quand même, sans verdict
  assert.deepEqual([f0.status, f0.perWeek, f0.missing, !!f0.projectedEnd], ['none', null, 0, true]);
  // Rythme infime : pas de date dans un siècle
  assert.equal(C.forecast({ trackedSince: '2026-01-01', activity: { '2026-01-02': 0.01 } }, { total: 5000, written: 0 }, '2026-11-25').projectedEnd, null);
  // Semaines et record
  const wk = C.weeklyPages(base, '2026-11-25', 5);
  assert.deepEqual(wk.map(w => [w.monday, w.pages]), [['2026-10-26', 14], ['2026-11-02', 0], ['2026-11-09', 0], ['2026-11-16', 14], ['2026-11-23', 0]]);
  assert.deepEqual(C.bestWeek({ activity: { '2026-11-02': 3, '2026-11-04': 2.5, '2026-11-10': 4, '2026-11-12': -1 } }), { monday: '2026-11-02', pages: 5.5 });
  assert.equal(C.bestWeek({ activity: {} }), null);
}
{
  // Durées en mots
  const w = d => C.spanWords(d);
  assert.deepEqual([w(0), w(1), w(5), w(13)], ['moins d\'un jour', '1 jour', '5 jours', '13 jours']);
  assert.deepEqual([w(14), w(20), w(59)], ['2 semaines', '3 semaines', '8 semaines']);
  assert.deepEqual([w(60), w(423), w(700)], ['2 mois', '14 mois', '23 mois']);
  assert.deepEqual([w(731), w(820), w(900), w(1100), w(1300), w(1500)], ['2 ans', '27 mois', '30 mois', '3 ans', '3 ans et demi', '4 ans']);
  // La période sans rédaction en cours est signalée
  const st = { trackedSince: '2026-06-01', activity: { '2026-11-10': 7 }, pauses: [{ from: '2026-11-20', to: '2026-12-05', kind: 'terrain' }] };
  assert.equal(C.forecast(st, { total: 100, written: 20 }, '2026-11-25').pause.kind, 'terrain');
  assert.equal(C.forecast(st, { total: 100, written: 20 }, '2026-12-06').pause, null);
  // Pendant la période, la date de fin ne bouge pas : ni le rythme ni le reste ne changent, et un jour de pause est passé
  assert.equal(C.forecast(st, { total: 100, written: 20 }, '2026-11-25').projectedEnd, C.forecast(st, { total: 100, written: 20 }, '2026-11-30').projectedEnd);
}
const fcDone = C.forecast({}, { total: 10, written: 12 }, '2026-11-25');
assert.equal(fcDone.status, 'done');
const fcOver = C.forecast({ deadline: '2026-11-01', marginDays: 0 }, { total: 10, written: 2 }, '2026-11-25');
assert.equal(fcOver.status, 'overdue');

// Pas de verdict sans recul : ni date de fin, ni rythme annoncé, seulement ce qu'il faut tenir
{
  const today = '2026-11-25';
  const T = { total: 150, written: 10 };
  const st = (days, pages, more = {}) => ({ trackedSince: C.addDays(today, -(days - 1)), activity: { [C.addDays(today, -1)]: pages }, deadline: '2027-11-30', dueFrom: today, writingDays: [1, 2, 3, 4, 5], ...more });
  const early = C.forecast(st(4, 10), T, today);
  assert.deepEqual([early.pace.basis, early.status, early.projectedEnd, early.velocity, early.margin], ['early', 'nopace', null, 0, null], 'dix pages le quatrième jour ne font pas une prévision');
  assert.ok(Math.abs(early.perWeek - 2.8) < 0.01, 'mais on dit ce qu\'il faut tenir, 140 pages en cinquante semaines : ' + early.perWeek);
  assert.equal(C.forecast({ ...st(4, 10), deadline: null }, T, today).status, 'none');
  // Le recul ne dépend que du temps écoulé : la réponse arrive le lundi annoncé, même à qui écrit peu
  assert.deepEqual([13, 14].map(days => [10, 2].map(n => C.forecast(st(days, n), T, today).pace.basis)), [['early', 'early'], ['recent', 'recent']]);
  // Qui a donné sa date de début a déjà un rythme moyen
  assert.equal(C.forecast(st(4, 10, { startDate: '2026-03-01' }), { total: 150, written: 60 }, today).pace.basis, 'average');
  assert.equal(C.forecast(st(4, 10, { startDate: '2026-11-15' }), { total: 150, written: 60 }, today).pace.basis, 'early', 'commencé il y a dix jours : trop court pour une moyenne');
}
// Un rythme encore jeune : le nombre se lit, la date attend de tenir. Une thèse reprise après des coupes annonçait août 2034, puis décembre 2029 deux jours plus tard
{
  const st = { trackedSince: '2026-12-21', writingDays: [1, 2, 3, 4, 5], pauses: [{ from: '2027-01-02', to: '2027-01-11' }], activity: { '2026-12-22': 4, '2026-12-23': 3, '2026-12-28': 3, '2026-12-30': -10, '2027-01-19': 1, '2027-01-20': 1.5, '2027-01-22': 4 } };
  const at = (day, total, more = {}, written = 118) => C.forecast({ ...st, activity: Object.fromEntries(Object.entries(st.activity).filter(([k]) => k <= day)), ...more }, { total, written }, day);
  for (const day of ['2027-01-20', '2027-01-22', '2027-01-25']) {
    const f = at(day, 380);
    assert.ok(f.velocity > 0 && f.roughEnd > '2029', `${day} : ${f.roughEnd}`);
    assert.deepEqual([f.projectedEnd, f.gainToday, f.gainPerPage], [null, 0, null], day);
    // Avec une date de rendu, le rythme et ce qu'il en faut se comparent encore ; l'avance ou le retard, qui se liraient sur cette date, non
    const d = at(day, 380, { deadline: '2028-02-28', dueFrom: '2026-12-21' });
    assert.deepEqual([d.status, d.projectedEnd, d.margin, d.slack, d.need > 4], ['behind', null, null, null, true], day);
  }
  // Cinq pages et une fin à moins d'un an : elle tient. Deux pages et demie, non
  assert.deepEqual([at('2027-01-22', 160).projectedEnd, at('2027-01-20', 125).projectedEnd], [at('2027-01-22', 160).roughEnd, null]);
  assert.ok(C.diffDays('2027-01-22', at('2027-01-22', 160).projectedEnd) < 365);
  // Quatre semaines et douze pages, ou douze semaines à petites touches : aussi loin qu'elle soit
  const even = (weeks, pages, today = '2027-01-25') => C.forecast({ trackedSince: C.addDays(today, -7 * weeks), writingDays: [1, 2, 3, 4, 5], activity: Object.fromEntries(Array.from({ length: weeks }, (_, i) => [C.addDays(today, -7 * i - 3), pages])) }, { total: 400, written: 50 }, today);
  assert.deepEqual([even(4, 3), even(12, 0.8), even(3, 3), even(8, 1)].map(f => [!!f.roughEnd, !!f.projectedEnd]), [[true, true], [true, true], [true, false], [true, false]]);
  // Une moyenne depuis la date de début : douze semaines de rédaction la font tenir, trois semaines et quatre pages non
  const since = (startDate, written) => C.forecast({ trackedSince: '2027-01-25', startDate, activity: {}, writingDays: [1, 2, 3, 4, 5] }, { total: 380, written }, '2027-01-25');
  assert.deepEqual([since('2026-03-01', 60), since('2027-01-04', 4)].map(f => [f.pace.basis, !!f.roughEnd, !!f.projectedEnd]), [['average', true, true], ['average', true, false]]);
}
// Le temps gardé pour relire suit le temps qui reste, sans dépasser l'usage du type d'écrit
{
  const today = '2026-11-25';
  const proof = (left, more = {}) => C.proofDays({ deadline: C.addDays(today, left), ...more }, today);
  assert.deepEqual([proof(400), proof(105), proof(50), proof(20), proof(4), proof(0), proof(-9)], [21, 21, 10, 4, 0, 0, 0]);
  assert.deepEqual(['these', 'memoire', 'rapport', 'livre', 'autre'].map(workType => proof(400, { workType })), [21, 14, 7, 21, 7]);
  assert.equal(proof(400, { marginDays: 42 }), 42, 'réglé à la main : respecté');
  assert.equal(proof(400, { marginDays: 0 }), 0);
  assert.equal(proof(20, { marginDays: 42 }), 4, 'réglé à la main, mais plus long que ce qui reste : on garde ce qui est possible');
  assert.equal(C.proofDays({}, today), 0, 'sans échéance');
  // Un rapport de 25 pages à rendre dans vingt jours : un rythme tenable, pas « 54 pages par jour »
  const court = C.forecast({ workType: 'rapport', deadline: C.addDays(today, 20), writingDays: [1, 2, 3, 4, 5] }, { total: 25, written: 0 }, today);
  assert.deepEqual([court.proof, court.writingEnd, court.status], [4, '2026-12-11', 'nopace']);
  assert.ok(court.dailyGoal <= 2.5, 'objectif du jour : ' + court.dailyGoal);
}
// Le retard se dit par rapport à la date affichée ; mordre sur la relecture n'est pas être en retard
{
  const today = '2026-11-25';
  const base = { trackedSince: '2026-10-01', activity: { '2026-11-21': 14, '2026-11-01': 14 }, writingDays: [1, 2, 3, 4, 5] };   // fin estimée : 25 février 2027
  const at = deadline => { const f = C.forecast({ ...base, deadline, marginDays: 14 }, { total: 150, written: 100 }, today); return [f.status, f.margin, f.slack, f.late]; };
  assert.deepEqual(at('2027-04-05'), ['ontrack', 25, 39, false]);
  assert.deepEqual(at('2027-03-07'), ['behind', -4, 10, false], 'à temps, avec dix jours pour relire au lieu de deux semaines');
  assert.deepEqual(at('2027-01-29'), ['behind', -41, -27, true], 'près de quatre semaines après le dépôt, pas six');
}
// Au jour le jour : la date ne se refait que le lundi, et n'avance entre-temps que si l'on écrit plus que d'habitude
{
  const all = [1, 2, 3, 4, 5];
  const T = 200;
  const st = { trackedSince: '2026-06-01', writingDays: all, deadline: '2027-06-30', dueFrom: '2026-06-01', marginDays: 14, activity: weekly('2026-06-01', Array(25).fill(3)) };
  const at = (k, more = {}, pauses = []) => { const s = upTo({ ...st, pauses, activity: { ...st.activity, ...more } }, k); return C.forecast(s, { total: T, written: 100 + sum(s) }, k); };
  const sum = s => Object.values(s.activity).reduce((a, b) => a + b, 0) - 75;
  const days = Array.from({ length: 8 }, (_, i) => C.addDays('2026-11-23', i));
  const ends = (more, pauses) => days.map(k => at(k, more, pauses).projectedEnd);
  // Rien cette semaine : cent pages à trois par semaine, dont celle-ci ; le lundi suivant, une semaine de plus et un rythme un peu plus bas
  const idle = ends({});
  assert.deepEqual(new Set(idle.slice(0, 7)), new Set([C.addDays('2026-11-29', Math.ceil(97 / 3 * 7))]));
  assert.ok(C.diffDays(idle[6], idle[7]) > 7, 'le lundi : ' + idle[7]);
  // Trois pages, comme d'habitude : la même date, lundi compris
  assert.equal(new Set(ends({ '2026-11-24': 2, '2026-11-27': 1 })).size, 1);
  // Cinq pages : la date avance le jour où la semaine dépasse les autres, et ne recule plus
  const good = ends({ '2026-11-24': 2, '2026-11-25': 3 });
  assert.ok(good[0] === good[1] && good[2] < good[1] && good.slice(2).every(k => k === good[2]), good.join(' '));
  assert.deepEqual([at(days[1], { '2026-11-24': 2 }).toKeep, at(days[2], { '2026-11-24': 2, '2026-11-25': 3 }).toKeep].map(n => Math.round(n * 10) / 10), [1, 0]);
  // Dix jours de congés annoncés : la date recule d'autant, le rythme ne bouge pas, et rien ne change au retour
  const off = [{ from: '2026-12-21', to: '2026-12-30', kind: 'conges' }];
  assert.equal(C.diffDays(at('2026-11-25').projectedEnd, at('2026-11-25', {}, off).projectedEnd), 10);
  assert.equal(at('2026-11-25', {}, off).velocity, at('2026-11-25').velocity);
  // Le rythme d'il y a quatre semaines sert de point de comparaison, quand il voulait déjà dire quelque chose
  const up = { ...st, activity: weekly('2026-06-01', [...Array(13).fill(2), ...Array(12).fill(3)]) };
  assert.ok(Math.abs(C.forecast(up, { total: T, written: 100 }, '2026-11-25').trend - 0.25) < 1e-9, 'trois pages par semaine aujourd\'hui, 2,75 il y a quatre semaines');
  assert.equal(C.forecast({ ...up, trackedSince: '2026-11-02' }, { total: T, written: 100 }, '2026-11-25').trend, null);
}
// Des histoires tirées au hasard : ce qui se lit côte à côte dit toujours la même chose
{
  let r = 11;
  const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  const pick = list => list[Math.floor(rnd() * list.length)];
  for (let n = 0; n < 260; n++) {
    const since = C.addDays('2026-03-02', Math.floor(rnd() * 200));
    const s = { trackedSince: since, writingDays: pick([[1, 2, 3, 4, 5], [6], [2, 6], [1, 3, 5], [0, 1, 2, 3, 4, 5, 6]]), activity: {}, pauses: [], extraDays: [], sessions: [], marginDays: null, workType: 'memoire', dueFrom: since };
    const monday = '2026-11-23';
    const chance = rnd();
    for (let k = since; k <= '2026-12-06'; k = C.addDays(k, 1)) if (rnd() < chance * 0.7) s.activity[k] = Math.round(rnd() * 8) / 2;
    if (rnd() < 0.4) { const from = C.addDays('2026-10-01', Math.floor(rnd() * 90)); s.pauses.push({ from, to: C.addDays(from, Math.floor(rnd() * 20)), kind: 'conges' }); }
    if (rnd() < 0.8) s.deadline = C.addDays('2026-12-20', Math.floor(rnd() * 400));
    const total = 60 + Math.floor(rnd() * 250);
    const already = Math.floor(rnd() * 50);
    let prev = null;
    for (let i = 0; i < 14; i++) {
      const k = C.addDays(monday, i);
      const now = upTo(s, k);
      const written = Math.min(total, already + Object.values(now.activity).reduce((a, b) => a + b, 0));
      const f = C.forecast(now, { total, written }, k);
      const say = `histoire ${n}, ${k}`;
      if (f.perWritingDay !== null) assert.ok(Math.abs(f.perWritingDay * Math.max(1, f.writingDaysLeft) - f.morning) < 1e-9, say);
      if (f.status === 'ontrack') assert.ok(f.need > 0 && f.missing <= f.need * 0.12 + 0.06, `${say} : à l'heure, il manquerait ${f.missing} sur ${f.need}`);
      if (f.late) assert.ok(f.need > f.velocity, `${say} : en retard à ${f.velocity}, il en faudrait ${f.need}`);
      // D'un jour au lendemain de la même semaine, tant que le plan, les pauses et la date ne changent pas
      if (prev && C.weekday(k) !== 1 && prev.f.pace.basis === f.pace.basis) {
        assert.ok(f.velocity >= prev.f.velocity - 1e-9, `${say} : le rythme baisse en semaine`);
        // (la toute dernière semaine, « demain » reste demain tant qu'on n'a pas écrit)
        const far = prev.f.projectedEnd > C.addDays(C.mondayOf(k), 6);
        if (f.projectedEnd && far) assert.ok(f.projectedEnd <= prev.f.projectedEnd, `${say} : la fin recule en semaine, de ${prev.f.projectedEnd} à ${f.projectedEnd}`);
        if (far && !s.activity[k] && f.pace.basis === 'recent') assert.equal(f.projectedEnd, prev.f.projectedEnd, `${say} : rien écrit, la date bouge`);
      }
      prev = { f };
    }
  }
}

// Rétroplanning : intro & conclusion à la fin
const chs = [
  { id: 'a', title: 'Introduction générale', remaining: 10 },
  { id: 'b', title: 'Chapitre 1 : État de l\'art', remaining: 20 },
  { id: 'c', title: 'Méthodologie', remaining: 0 },
  { id: 'd', title: 'Conclusion générale', remaining: 10 },
];
const sch = C.schedule(chs, { writingDays: [1,2,3,4,5], introLast: true }, '2026-11-25', { writingEnd: '2026-12-31', daysLeft: 37, writingDaysLeft: C.countWritingDays('2026-11-25','2026-12-31',[1,2,3,4,5]) });
assert.ok(sch.b < sch.d && sch.d < sch.a, JSON.stringify(sch));
assert.equal(sch.c, undefined);
assert.ok(sch.a <= '2026-12-31');

// Titres
assert.equal(C.normalizeTitle('Chapitre 2 : État de l’art'), 'etat de l art');
assert.equal(C.normalizeTitle('1.2 Contexte général'), 'contexte general');
assert.equal(C.normalizeTitle('III. Résultats'), 'resultats');
assert.equal(C.normalizeTitle('Introduction'), 'introduction');
assert.equal(C.normalizeTitle('Civil rights movement'), 'civil rights movement');
assert.equal(C.normalizeTitle('Article 1'), 'article 1');
assert.equal(C.normalizeTitle('Partie II – Analyse'), 'analyse');
assert.ok(C.titleScore('Introduction', 'Introduction générale') >= 0.8);
assert.ok(C.titleScore('Article 1', 'Article 12') < 0.55);
assert.ok(C.titleScore('Article 1', 'Article 1 : Les effets du sommeil') >= 0.8);
assert.ok(C.titleScore('Chapitre 3 - Méthodologie et terrain', 'Méthodologie et terrain') >= 0.95);
assert.ok(C.titleScore('Revue de la littérature', 'Cadre théorique') < 0.3);
assert.equal(C.titleScore('Chapitre 2 : Méthodologie', 'Méthodologie et terrain'), 0.75, 'la numérotation d\'un côté, un titre plus long de l\'autre');
assert.ok(C.titleScore('Chapitre 2 : Méthodologie', 'Chapitre 2 : Résultats') < 0.55);
for (const t of ['Bibliographie', 'VI. Bibliographie générale', 'Remerciements', 'Table des matières', 'Annexe A : guide d\'entretien', 'Annexe 2 : grille', 'Annexes', 'Résumé', 'Abstract',
  'Références', 'Références bibliographiques', 'Sources et bibliographie', 'Notes', 'Notes de fin', 'Liste des figures', 'Index des noms', 'Glossaire', 'Avant-propos',
  'Page de garde', 'Avertissement', 'Avertissement au lecteur', 'Mots-clés', 'Summary', 'Lexique', 'Tables des figures', 'List of Figures', 'Contents', 'Publications de l\'auteur',
  'Déclaration sur l\'honneur', 'Attestation de non-plagiat', 'Permis d\'imprimer']) assert.equal(C.isSidePart(t), true, t);
// Un chapitre qui commence par le même mot n'est pas une annexe : ses pages comptent
for (const t of ['Introduction', 'Les sources du droit', 'Notes de terrain : une méthode', 'Notes de terrain', 'Sources et méthodes', 'Résumé des entretiens', 'Références théoriques',
  'Liste des enquêtés', 'Abstraction et figuration', 'Résultats', 'La couverture médiatique', 'Les publications scientifiques en Afrique', 'Lexique et syntaxe', 'La déclaration de 1789',
  'Attestations épigraphiques', 'Mots clés du discours patronal']) assert.equal(C.isSidePart(t), false, t);
// Dans un chapitre : la bibliographie et les annexes qui le ferment, le sommaire qui l'ouvre ; au milieu, ce sont des sections comme les autres
assert.deepEqual(C.sideSections(['Sommaire du chapitre', 'Remerciements', 'Le terrain', 'Annexe méthodologique', 'Les entretiens', 'Références', 'Annexe 1', 'Annexe 2']), [true, true, false, false, false, true, true, true]);
assert.deepEqual(C.sideSections(['Notes de terrain', 'Index et indices', 'Références théoriques']), [false, false, false]);
assert.deepEqual(C.sideSections([]), []);
// Après la bibliographie, c'est en annexe, même sans le dire ; sauf un chapitre, une conclusion, ou un gros morceau
{
  const at = (...l) => { let from = 0; const all = l.reduce((s, x) => s + x[1], 0); return l.map(([title, pages]) => { const x = { title, pages, at: from / all }; from += pages; return x; }); };
  const far = (...l) => [...C.afterSources(at(...l))];
  assert.deepEqual(far(['Introduction', 5], ['Terrain', 40], ['Conclusion', 4], ['Bibliographie', 6], ['Annexes', 2], ['Grille d\'entretien', 3], ['Tableaux', 4]), [5, 6]);
  assert.deepEqual(far(['Introduction', 5], ['Bibliographie', 6], ['Terrain', 40], ['Conclusion', 4]), [], 'une bibliographie en tête ne dit rien de la suite');
  assert.deepEqual(far(['Introduction', 5], ['Terrain', 40], ['Bibliographie', 6], ['Chapitre 2 : Résultats', 9]), [], 'un chapitre');
  assert.deepEqual(far(['Introduction', 5], ['Terrain', 20], ['Bibliographie', 6], ['Grille', 30]), [], 'un gros morceau');
  assert.deepEqual(far(['Introduction', 5], ['Terrain', 20]), []);
}

// Répartition
assert.deepEqual(C.distribute(10, [1, 1, 1]), [4, 3, 3]);
assert.equal(C.distribute(300, [5, 0, 12, 3]).reduce((a, b) => a + b, 0), 300);
// Arrondir sans faire bouger les parties auxquelles on n'a pas touché
assert.deepEqual(C.settle(10, [3.4, 3.3, 3.3]), C.distribute(10, [3.4, 3.3, 3.3]), 'sans rien avant, la répartition ordinaire');
assert.deepEqual(C.settle(11, [3.4, 3.3, 4.3], [4, 3, 3], [true, true, false]), [4, 3, 4], 'la page de plus va à la partie qui a grandi');
assert.deepEqual(C.settle(11, [3.6, 3.5, 3.9], [4, 3, 3], [true, true, false]), [4, 3, 4]);
assert.deepEqual(C.settle(9, [2.3, 3.3, 3.4], [4, 3, 3], [false, true, true]), [3, 3, 3], 'la page en moins, à celle qui a raccourci');
{
  // 1,58 page de plus dans le troisième chapitre : lui seul bouge, et il en garde le compte quand un autre grandit ensuite
  const still = [true, true, false, true, true];
  assert.deepEqual(C.settle(15, [1.63, 5.52, 4.001, 3.09, 0.85], [2, 6, 2, 3, 1], still), [2, 6, 3, 3, 1]);
  assert.deepEqual(C.settle(16, [1.63, 5.52, 4.001, 4.09, 0.85], [2, 6, 3, 3, 1], [true, true, true, false, true]), [2, 6, 3, 4, 1]);
  // Du texte passé de l'un à l'autre se voit, même si le total ne change pas
  assert.deepEqual(C.settle(8, [4.4, 3.6], [3, 5], [false, false]), [4, 4]);
  // « Procédure » comptait deux pages pour 1,1, « Analyses » arrive avec 2,8 : la page se reprend à la première, pas à celle qui vient de s'écrire
  assert.deepEqual(C.settle(4, [1.1, 2.8], [2, 0], [true, false]), [1, 3]);
}
{
  let r = 5;
  const rnd = () => (r = (r * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 4000; i++) {
    const n = 1 + Math.floor(rnd() * 7);
    const parts = Array.from({ length: n }, () => rnd() * 12);
    const total = Math.round(parts.reduce((a, b) => a + b, 0));
    const before = parts.map(p => (rnd() < 0.15 ? undefined : Math.max(0, Math.round(p + (rnd() - 0.5) * 3))));
    const out = C.settle(total, parts, before, parts.map(() => rnd() < 0.6));
    assert.equal(out.reduce((a, b) => a + b, 0), total);
    out.forEach((v, j) => assert.ok(Number.isInteger(v) && v >= 0 && Math.abs(v - parts[j]) <= (parts[j] >= 3 ? 1.5 : 1.0001), `${v} pour ${parts[j]}`));
  }
}
console.log('core.js : tous les tests passent');

// Plan saisi ou collé
const plan = C.parsePlanText(`Introduction (15)
1. État de l'art
1.1 Contexte historique 20 p
1.2 Travaux récents
1.2.1 Détail ignoré
2. Méthodologie
   Terrain
   - Entretiens (12 pages)
Conclusion ........ 245
`);
assert.deepEqual(plan.map(c => c.title), ['Introduction', "1. État de l'art", '2. Méthodologie', 'Conclusion']);
assert.equal(plan[0].target, 15);
assert.deepEqual(plan[1].subs, [{ title: '1.1 Contexte historique', target: 20 }, { title: '1.2 Travaux récents', target: 0 }]);
assert.deepEqual(plan[2].subs.map(s => [s.title, s.target]), [['Terrain', 0], ['Entretiens', 12]]);
assert.equal(plan[3].subs.length, 0);
// Liste à puces uniforme : ce sont des chapitres, pas des sous-parties
assert.deepEqual(C.parsePlanText('- Introduction\n- Chapitre 1\n- Conclusion').map(c => [c.title, c.subs.length]), [['Introduction', 0], ['Chapitre 1', 0], ['Conclusion', 0]]);
// Puces mélangées : les puces sont des sous-parties
assert.deepEqual(C.parsePlanText('Partie 1\n• A\n• B\nPartie 2').map(c => c.subs.length), [2, 0]);
assert.deepEqual(C.parsePlanText('Article 1\nArticle 2').map(c => [c.title, c.target]), [['Article 1', 0], ['Article 2', 0]]);
assert.deepEqual(C.parsePlanText('Méthode, 12 p.\nRésultats : 30 pages\nDiscussion - 8 p').map(c => [c.title, c.target]), [['Méthode', 12], ['Résultats', 30], ['Discussion', 8]]);
// La table des matières de Word, ou deux colonnes d'un tableur : le nombre qui suit une tabulation
assert.deepEqual(C.parsePlanText('1.\tIntroduction\t3\n2.\tCadre\t9\n2.1\tNotions\t9\n3.\tMéthode\t41').map(c => [c.title, c.target, c.subs.map(s => [s.title, s.target])]),
  [['1. Introduction', 0, []], ['2. Cadre', 0, [['2.1 Notions', 0]]], ['3. Méthode', 0, []]]);
assert.deepEqual(C.parsePlanText('Introduction\t10\nCadre\t40\nMéthode\t25').map(c => [c.title, c.target]), [['Introduction', 10], ['Cadre', 40], ['Méthode', 25]]);
assert.deepEqual(C.parsePlanText('   \n'), []);
// Un plan numéroté, tout au même bord : ce qui repart de 1 (ou de A) sous des titres qui se suivent, ce sont leurs sous-parties
{
  const read = t => C.parsePlanText(t).map(c => c.title + (c.subs.length ? ` [${c.subs.map(s => s.title).join(', ')}]` : '')).join(' | ');
  const stage = 'Intro\nI Présentation de l\'entreprise\n1 historique\n2 services\nII Mes missions\n1 accueil\n2 stocks\n3 site web\nIII Analyse\nConclusion\nAnnexes';
  assert.equal(read(stage), 'Intro | I Présentation de l\'entreprise [1 historique, 2 services] | II Mes missions [1 accueil, 2 stocks, 3 site web] | III Analyse | Conclusion | Annexes');
  for (const sign of ['.', ')', ' -', '/', '°']) assert.deepEqual(C.parsePlanText(stage.replace(/^([IVX]+|\d)(?= )/gm, `$1${sign}`)).map(c => c.subs.length), [0, 2, 3, 0, 0, 0], `« I${sign} »`);
  assert.equal(read('A. Cadre\n1. Lois\n2. Usages\nB. Terrain (30 p.)\n1. Lieux'), 'A. Cadre [1. Lois, 2. Usages] | B. Terrain [1. Lieux]');
  assert.equal(read('Introduction\n1. Contexte\nI. Droit\n1. Lois\nII. Pratique'), 'Introduction [1. Contexte] | I. Droit [1. Lois] | II. Pratique');
  // Trois étages : le troisième est trop fin pour le suivi, comme 1.2.1
  assert.equal(read('I. Droit\nA. Lois\n1. Code\n2. Décret\nB. Usages\nII. Pratique\nA. Lieux\nB. Temps\nC. Gestes\nConclusion'), 'I. Droit [A. Lois, B. Usages] | II. Pratique [A. Lieux, B. Temps, C. Gestes] | Conclusion');
  // Rien de cela : tout reste au même étage
  for (const flat of ['1 Intro\n2 Méthode\n3 Résultats', 'La guerre de 14 18\nLes 3 mousquetaires', 'I. Droit\n1. Lois\n2. Usages\nII. Pratique\n3. Lieux', 'I. Droit\nII. Pratique\nA. Questionnaire\nB. Grille',
    '1. Droit\n2. Pratique\nA. Questionnaire\nB. Grille', 'I. Droit\n1. Lois\n2. Usages', 'A la campagne\n1 an plus tard\nL\'hiver', '1. Avant\nI. Droit\n1. Lois\nII. Pratique']) {
    assert.equal(read(flat), flat.replace(/\n/g, ' | '));
  }
  // Un retrait dit déjà les étages : il fait foi
  assert.equal(read('I. Droit\n  A. Lois\n  B. Usages\nII. Pratique\n  1. Lieux'), 'I. Droit [A. Lois, B. Usages] | II. Pratique [1. Lieux]');
}
console.log('core.js : plan saisi OK');

/* ============================================================
   PLAN D'UN DOCUMENT (outline.js) : où sont les chapitres ?
============================================================ */
const O = await import('../outline.js');
const seg = (level, title, words = 100) => ({ level, title, words });
const titles = o => o.chapters.map(c => c.title);
const sumWords = o => o.front + o.chapters.reduce((s, c) => s + c.words, 0);

// A. Plan « à plat » : Titre 1 = chapitres, Titre 2 = sections
{
  const s = [seg(1, 'Introduction', 500), seg(1, 'Chapitre 1 : Cadre', 50), seg(2, '1.1 Notions', 900), seg(2, '1.2 Débats', 800), seg(1, 'Conclusion', 300)];
  const o = O.buildOutline(s, 120);
  assert.deepEqual(titles(o), ['Introduction', 'Chapitre 1 : Cadre', 'Conclusion']);
  assert.equal(o.chapterLevel, 1);
  assert.equal(o.subLevel, 2);
  assert.deepEqual(o.chapters[1].children.map(c => c.title), ['1.1 Notions', '1.2 Débats']);
  assert.equal(o.chapters[1].words, 1750);
  assert.equal(o.chapters[1].ownWords, 50);
  assert.equal(o.front, 120);
  assert.equal(sumWords(o), 120 + 2550);
}

// B. Le cas signalé : un seul Titre 1 (le titre de la thèse), les chapitres en Titre 2
{
  const s = [seg(1, 'Les ponts suspendus au XIXe siècle', 40), seg(2, 'Introduction', 600), seg(2, 'État de l\'art', 80), seg(3, 'Histoire des techniques', 1500), seg(3, 'Débats', 1200),
    seg(2, 'Méthodologie', 70), seg(3, 'Archives', 900), seg(4, 'Fonds privés', 300), seg(2, 'Conclusion', 400)];
  const o = O.buildOutline(s, 0);
  assert.deepEqual(titles(o), ['Introduction', 'État de l\'art', 'Méthodologie', 'Conclusion'], 'les Titre 2 deviennent les chapitres');
  assert.equal(o.chapterLevel, 2);
  assert.equal(o.subLevel, 3);
  assert.deepEqual(o.chapters[1].children.map(c => c.title), ['Histoire des techniques', 'Débats']);
  assert.equal(o.chapters[2].children[0].words, 1200, 'les sous-sous-titres comptent dans leur section');
  assert.equal(o.front, 40, 'le texte sous le titre de la thèse rejoint les pages liminaires');
  assert.equal(sumWords(o), s.reduce((a, x) => a + x.words, 0));
  // Ancien découpage (fichiers déjà synchronisés avant la 3.1) : un seul chapitre, tout en sous-parties
  const old = O.buildOutline(s, 0, 'legacy');
  assert.deepEqual(titles(old), ['Les ponts suspendus au XIXe siècle']);
  assert.equal(old.chapters[0].children.length, 4);
  assert.equal(sumWords(old), sumWords(o));
  // Remerciements et bibliographie au même niveau que le titre : il reste le titre du document
  const o2 = O.buildOutline([seg(1, 'Remerciements', 200), ...s, seg(1, 'Bibliographie', 900)], 0);
  assert.deepEqual(titles(o2), ['Remerciements', 'Introduction', 'État de l\'art', 'Méthodologie', 'Conclusion', 'Bibliographie']);
}

// C. Thèse en parties : Titre 1 = parties, Titre 2 = chapitres, Titre 3 = sections
{
  const s = [seg(1, 'Introduction générale', 800), seg(1, 'Première partie : Les fondations', 60), seg(2, 'Chapitre 1 : Le sol', 100), seg(3, 'Géologie', 700), seg(3, 'Sondages', 600),
    seg(2, 'Chapitre 2 : Les piles', 900), seg(1, 'PARTIE II. Le tablier', 450), seg(2, 'Chapitre 3 : Les câbles', 1000), seg(1, 'Conclusion générale', 500), seg(1, 'Bibliographie', 700)];
  const o = O.buildOutline(s, 0);
  assert.deepEqual(titles(o), ['Introduction générale', 'Chapitre 1 : Le sol', 'Chapitre 2 : Les piles', 'PARTIE II. Le tablier', 'Chapitre 3 : Les câbles', 'Conclusion générale', 'Bibliographie']);
  assert.equal(o.chapters[1].ownWords, 160, 'courte ouverture de partie comptée avec son premier chapitre');
  assert.equal(o.chapters[3].words, 450, 'longue ouverture de partie : une ligne à elle');
  assert.deepEqual(o.chapters.map(c => c.label).filter(Boolean), ['PARTIE II. Le tablier, introduction'], 'elle ne porte pas au plan le nom de la partie entière');
  assert.equal(o.chapters[3].children.length, 0);
  assert.deepEqual(o.chapters[1].children.map(c => c.title), ['Géologie', 'Sondages']);
  assert.equal(sumWords(o), s.reduce((a, x) => a + x.words, 0));
  // On peut préférer les parties comme premier étage : niveau 1 demandé explicitement
  const byParts = O.buildOutline(s, 0, 1);
  assert.deepEqual(titles(byParts), ['Introduction générale', 'Première partie : Les fondations', 'PARTIE II. Le tablier', 'Conclusion générale', 'Bibliographie']);
  assert.deepEqual(byParts.chapters[1].children.map(c => c.title), ['Chapitre 1 : Le sol', 'Chapitre 2 : Les piles']);
  assert.equal(sumWords(byParts), sumWords(o));
}

// D. Un seul chapitre rédigé pour l'instant : ce n'est pas le titre du document
{
  const s = [seg(1, 'Chapitre 2 : Méthodes', 50), seg(2, 'Terrain', 800), seg(2, 'Entretiens', 700)];
  assert.deepEqual(titles(O.buildOutline(s, 0)), ['Chapitre 2 : Méthodes']);
  // … mais si l'on sait que le fichier est un chapitre, ce sont ses sections qui nous intéressent
  const single = O.buildOutline(s, 30, 'auto', { single: true });
  assert.deepEqual(titles(single), ['Terrain', 'Entretiens']);
  assert.equal(single.front, 80);
  // Fichier de chapitre sans titre de tête : ses titres de premier niveau sont déjà les sections
  assert.deepEqual(titles(O.buildOutline([seg(1, 'Terrain'), seg(1, 'Entretiens')], 0, 'auto', { single: true })), ['Terrain', 'Entretiens']);
}

// E. Un gros chapitre et des chapitres encore vides : pas de confusion avec un titre de document
{
  const s = [seg(1, 'Problématique', 300), seg(1, 'Corpus', 50), seg(2, 'Sources', 9000), seg(2, 'Sélection', 8000), seg(1, 'Analyse', 3), seg(1, 'Discussion', 2)];
  assert.deepEqual(titles(O.buildOutline(s, 0)), ['Problématique', 'Corpus', 'Analyse', 'Discussion']);
}

// E'. « Sommaire » enveloppe tout le texte (un accident de signets) : les chapitres sont dedans. Une vraie première partie, elle, reste une partie
{
  const inside = [seg(2, 'Introduction', 900), seg(2, 'Le fer', 6000), seg(2, 'La pierre', 7000), seg(2, 'Conclusion', 800)];
  assert.deepEqual(titles(O.buildOutline([seg(1, 'Remerciements', 80), seg(1, 'À imprimer', 5), ...inside, seg(1, 'Bibliographie', 900)], 0)), ['Remerciements', 'Introduction', 'Le fer', 'La pierre', 'Conclusion', 'Bibliographie']);
  assert.deepEqual(titles(O.buildOutline([seg(1, 'Terrain', 5), seg(2, 'Le fer', 6000), seg(2, 'La pierre', 7000), seg(2, 'Le bois', 800), seg(1, 'Conclusion', 900)], 0)), ['Terrain', 'Conclusion'], 'sans introduction ni conclusion dedans, c\'est un chapitre');
}

// F. Niveau choisi à la main sur un plan à plat : les sections deviennent le premier étage
{
  const s = [seg(1, 'Introduction', 500), seg(1, 'Cadre', 50), seg(2, 'Notions', 900), seg(2, 'Débats', 800), seg(1, 'Conclusion', 300)];
  const o = O.buildOutline(s, 0, 2);
  assert.deepEqual(titles(o), ['Introduction', 'Notions', 'Débats', 'Conclusion']);
  assert.equal(o.chapters[1].ownWords, 950, 'le court texte d\'ouverture suit le premier titre');
  assert.equal(sumWords(o), 2550);
  assert.deepEqual(o.levels, [{ level: 1, count: 3 }, { level: 2, count: 2 }]);
}

// G. Aucun mot ne se perd, quel que soit le découpage (documents tirés au hasard)
{
  let seed = 42;
  const rnd = n => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed % n; };
  const names = ['Introduction', 'Chapitre 1', 'Partie I', 'Titre', 'Méthode', 'Résultats', 'Bibliographie', 'Annexes', 'Deuxième partie', 'Chapitre 2', 'Discussion'];
  for (let i = 0; i < 300; i++) {
    const s = Array.from({ length: 1 + rnd(14) }, () => seg(1 + rnd(4), names[rnd(names.length)], rnd(1500)));
    const front = rnd(400);
    const all = front + s.reduce((a, x) => a + x.words, 0);
    for (const mode of ['auto', 1, 2, 3, 4, 'legacy']) {
      assert.equal(sumWords(O.buildOutline(s, front, mode)), all, `mots conservés (${mode})`);
      const o = O.buildOutline(s, front, mode);
      for (const c of o.chapters) assert.equal(c.words, c.ownWords + c.children.reduce((a, k) => a + k.words, 0));
    }
    assert.equal(sumWords(O.buildOutline(s, front, 'auto', { single: true })), all);
  }
  assert.deepEqual(O.buildOutline([], 50).chapters, []);
  assert.equal(O.buildOutline([], 50).front, 50);
}

// G bis. Parties encore vides : un titre seul en haut de sa page n'est pas une page écrite
{
  const b = (level, body, fig) => ({ level, body, fig });
  const bare = list => O.bareParts(list).map(Number).join('');
  assert.equal(bare([b(1, 600), b(1, 0), b(2, 1400), b(1, 0), b(2, 0), b(2, 3), b(1, 0)]), '0001111', 'un chapitre vide avec ses sous-titres, et une conclusion vide');
  assert.equal(bare([b(1, 0), b(2, 0), b(3, 200), b(2, 0)]), '0001', 'le titre d\'un chapitre commencé garde sa place, la sous-partie vide non');
  assert.equal(bare([b(1, O.BARE_WORDS), b(1, O.BARE_WORDS + 1)]), '10', '« à rédiger » ne remplit pas une page');
  assert.equal(bare([b(1, 0, true), b(1, 0)]), '01', 'une figure ou un tableau remplit sa partie');
  assert.equal(bare([b(2, 0), b(1, 300)]), '10', 'un titre plus haut ne remplit pas celui d\'avant');
  // Deux titres qui se suivent au-dessus du même texte : leurs lignes font partie de la page écrite
  const at = (level, body, pages) => ({ level, body, pages });
  assert.equal(bare([at(3, 0, 0.04), at(3, 0, 0.05), at(3, 200, 0.6), at(3, 0, 0.04), at(3, 0, 0.9)]), '00011');
  assert.deepEqual(O.bareParts([]), []);
}

// H. Texte collé ou fichier texte : LaTeX
{
  const tex = `\\documentclass{book}
\\usepackage{hyperref}
\\begin{document}
Un résumé de dix mots environ pour ouvrir le document ici.
\\chapter{Introduction}
Le pont \\emph{suspendu} est étudié depuis \\cite{navier1823}. % ce commentaire ne compte pas
\\section{Contexte historique}
On note $E = mc^2$ et la formule
\\begin{equation} a^2 + b^2 = c^2 \\end{equation}
puis deux mots.\\footnote{Une note de quatre mots.}
\\chapter*{Méthode \\textit{mixte}}
Trois mots seulement.
\\end{document}
Ceci est ignoré.`;
  const r = O.parseTextDocument(tex);
  assert.equal(r.kind, 'latex');
  assert.deepEqual(r.segments.map(s => [s.level, s.title]), [[2, 'Introduction'], [3, 'Contexte historique'], [2, 'Méthode mixte']]);
  assert.equal(r.frontWords, 11);
  assert.equal(r.segments[0].words, 1 + 6, 'titre + texte, sans la citation ni le commentaire');
  assert.equal(r.segments[1].words, 2 + 6 + 2 + 5, 'les formules ne comptent pas, la note oui');
  assert.equal(r.segments[2].words, 2 + 3);
  assert.deepEqual(titles(O.buildOutline(r.segments, r.frontWords)), ['Introduction', 'Méthode mixte']);
}

// I. Markdown et texte simple
{
  const md = '# Ma thèse\n\nRésumé en quatre mots.\n\n## Introduction\n\nUn **premier** paragraphe de six mots.\n\n```\ncode # pas un titre\n```\n\n### Contexte\n\nEncore [un lien](http://exemple.fr) ici.\n\n## Méthode\n\nDeux mots.\n';
  const r = O.parseTextDocument(md);
  assert.equal(r.kind, 'markdown');
  assert.deepEqual(r.segments.map(s => [s.level, s.title]), [[1, 'Ma thèse'], [2, 'Introduction'], [3, 'Contexte'], [2, 'Méthode']]);
  assert.deepEqual(titles(O.buildOutline(r.segments, r.frontWords)), ['Introduction', 'Méthode'], 'le titre unique du document est reconnu');
  const txt = 'Quelques mots avant.\n\nChapitre 1 : Le sol\n\nDu texte, avec une phrase. Chapitre 2 est cité ici, en pleine phrase.\n\nCHAPITRE 2 - Les piles\nEncore du texte.\n\nConclusion générale\nFin.';
  const t = O.parseTextDocument(txt);
  assert.equal(t.kind, 'text');
  assert.deepEqual(t.segments.map(s => s.title), ['Chapitre 1 : Le sol', 'CHAPITRE 2 - Les piles', 'Conclusion générale']);
  assert.equal(t.frontWords, 3);
  assert.equal(t.totalWords, O.countWords(txt));
  assert.deepEqual(O.parseTextDocument('Un simple paragraphe sans titre.').segments, []);
}
console.log('outline.js : plan de document OK');

/* ============================================================
   visuals.js : les dessins (étagère, plante, semaine, niveau)
============================================================ */
{
  const V = await import('../visuals.js');
  // La plante pousse par paliers, et ne rétrécit jamais quand la série s'allonge
  let last = -1;
  for (const n of [0, 1, 2, 3, 4, 7, 10, 14, 21, 30, 100]) {
    const s = V.plantStage(n);
    assert.ok(s.height >= last, 'la plante ne rétrécit pas : ' + n);
    last = s.height;
  }
  assert.equal(V.plantStage(0).height, 0);
  assert.equal(V.plantStage(30).top, 'flower');
  assert.match(V.plantSVG(0), /^<svg class="plant-svg"/);
  assert.match(V.plantSVG(5, { width: 130 }), /class="sc-plant"[^>]* width="130" height="173"/, 'taille écrite en clair pour les images');
  assert.match(V.plantImgHTML(5, 130), /^<img class="sc-plant" alt="" width="130" height="173" src="data:image\/svg\+xml,/);
  assert.match(V.plantCaption(0, true), /soif/);
  assert.equal(V.plantCaption(1, false), 'Un premier jour d\'écriture : elle pousse.');
  assert.match(V.plantCaption(2, false), /^2 jours de suite : elle pousse/);
  assert.match(V.plantCaption(30, false), /en fleur/);
  // Les livres : épaisseur bornée, proportionnelle à l'objectif
  assert.equal(V.bookWidth(0), 30);
  assert.equal(V.bookWidth(1000), 88);
  assert.ok(V.bookWidth(60) > V.bookWidth(20));
  const books = [
    { id: 'a', title: 'Intro <b>"gras"</b>', pct: 100, written: 15, target: 15, status: 'ok', current: false },
    { id: 'b', title: 'Analyse', pct: 24.4, written: 1, target: 90, status: '', current: true, due: '24 févr. 2027' },
    { id: 'c', title: 'Conclusion', pct: 0, written: 0, target: 10, status: 'sent', current: false },
  ];
  const html = V.shelfBooksHTML(books);
  assert.equal((html.match(/class="book-slot"/g) || []).length, 3);
  assert.ok(!/<b>"gras"<\/b>/.test(html), 'les titres sont neutralisés');
  assert.match(html, /class="book is-done has-tag"/);
  assert.match(html, /class="book is-current"/);
  assert.match(html, /class="book is-empty has-tag"/);
  assert.match(html, /--p:24"/, 'pourcentage arrondi');
  assert.match(V.shelfBooksHTML(books, { intro: true }), /--p:0" data-book="b"/, 'à l\'ouverture, les livres arrivent vides');
  assert.equal(V.bookLabel(books[1]), 'Analyse : 1 page sur 90, 24 %, à finir pour le 24 févr. 2027 (partie en cours)');
  assert.equal(V.bookLabel(books[2]), 'Conclusion : 0 page sur 10, 0 %, chez la direction');
  // Image à partager : jamais de titre, et tout tient dans la largeur, même avec beaucoup de chapitres
  const many = Array.from({ length: 40 }, (_, i) => ({ id: 'x' + i, title: 'Secret ' + i, pct: i * 2, target: 30 + i }));
  const share = V.shareShelfHTML(many, { width: 900, height: 190, plant: '<img class="sc-plant">' });
  assert.ok(!/Secret/.test(share), 'le sujet reste privé');
  const widths = [...share.matchAll(/width:(\d+)px/g)].map(m => +m[1]);
  assert.equal(widths.length, 18, 'dix-huit livres au plus');
  assert.ok(widths.reduce((a, w) => a + w + 8, 0) <= 900 - 170 + 18, 'les livres laissent la place de la plante');
  // La semaine : une case par jour, comme dans l'agenda. Chacune mène à son jour.
  const wk = V.weekDaysHTML([
    { k: '2026-12-21', letter: 'L', pages: 1.5, level: 3, label: 'lundi : 1,5 p. écrites', plan: true },
    { k: '2026-12-22', letter: 'M', pages: 0, level: 1, icon: 'cup', label: 'mardi : lectures' },
    { k: '2026-12-23', letter: 'M', pages: 0, level: 0, today: true, plan: true, label: 'mercredi : aujourd\'hui' },
    { k: '2026-12-24', letter: 'J', pages: 0, level: 0, label: 'jeudi <"rien">' },
    { k: '2026-12-25', letter: 'V', pages: 0, level: 0, label: 'vendredi' },
  ]);
  assert.equal((wk.match(/class="wk-day/g) || []).length, 5);
  assert.match(wk, /class="wk-day" onclick="openAgenda\('2026-12-21'\)" title="lundi : 1,5 p\. écrites" aria-label="lundi : 1,5 p\. écrites"><span class="wk-l">L<\/span><span class="wk-c l3">1,5<\/span>/, 'ce qui est écrit passe devant ce qui était prévu');
  assert.match(wk, /<span class="wk-c l1"><svg class="ic" aria-hidden="true"><use href="#i-cup"\/>/, 'une journée de travail sans page se voit quand même');
  assert.match(wk, /class="wk-day today"[^>]*>.*?<span class="wk-c plan today"><\/span>/);
  assert.equal((wk.match(/<span class="wk-c"><\/span>/g) || []).length, 2, 'un jour sans rien reste vide, sans reproche, même un jour d\'écriture');
  assert.ok(!wk.includes('<"rien">'), 'les libellés sont échappés');
  // La vélocité : une barre par semaine, la semaine en cours en avant, le rythme à tenir en repère
  const weeks = [0, 3, 0, 6, 1.5].map((pages, i) => ({ label: 'semaine ' + i, pages, now: i === 4, off: i === 0 }));
  const pc = V.paceBarsHTML(weeks, 4);
  assert.equal((pc.match(/class="pc-col/g) || []).length, 5);
  assert.equal((pc.match(/pc-col is-off/g) || []).length, 1, 'avant le suivi : rien à montrer');
  assert.match(pc, /pc-col is-now" data-tip="semaine 4 : 1,5 p\."/);
  assert.match(pc, /pc-col is-zero" data-tip="semaine 2 : 0 p\."/);
  assert.match(pc, /--h:0\.500/, '3 pages sur un maximum de 6');
  assert.match(pc, /pc-need" style="--g:0\.667"/, 'repère aux deux tiers');
  assert.match(pc, /aria-label="Pages par semaine : semaine 1 3, semaine 2 0, semaine 3 6, semaine 4 1,5 ; à tenir : 4 par semaine"/);
  assert.ok(!/pc-need/.test(V.paceBarsHTML(weeks, 0)), 'pas de repère sans échéance');
  assert.match(V.paceBarsHTML(weeks.map(w => ({ ...w, pages: 0 })), 12), /--g:1\.000/, 'le repère fixe l\'échelle quand il dépasse toutes les semaines');
  // Initiales
  assert.equal(V.initials('Hypothèse Fragile'), 'HF');
  assert.equal(V.initials('Et al.'), 'EA');
  assert.equal(V.initials('prenom.nom'), 'PN');
  assert.equal(V.initials('Sic'), 'SI');
  assert.equal(V.initials('Élodie'), 'ÉL');
  assert.equal(V.initials(''), '?');
  assert.match(V.initials('<img src=x onerror=alert(1)>'), /^[\p{L}\p{N}]{1,2}$/u, 'jamais de balise dans une pastille');
}
console.log('visuals.js : dessins OK');

/* ------------------------------------------------------------
   humour.js : la petite phrase du pronostic
------------------------------------------------------------ */
{
  const H = await import('../humour.js');
  const { PROGNOSIS } = await import('../phrases.js');
  const base = { hasEnd: true, basis: 'recent', daysToEnd: 300, velocity: 4, trend: 0, gainToday: 0 };
  const moods = c => H.prognosisMoods({ ...base, ...c }).join('+');
  assert.equal(moods({ status: 'done' }), 'done');
  assert.equal(moods({ status: 'behind', margin: -40, paused: true }), 'paused', 'en pause, on ne parle pas de retard');
  assert.equal(moods({ status: 'nopace', hasEnd: false, velocity: 0 }), 'none');
  assert.equal(moods({ status: 'behind', hasEnd: false }) + moods({ status: 'none', hasEnd: false }), '', 'un rythme, mais une date qui ne tient pas encore : « vos premières pages » serait faux');
  assert.equal(moods({ status: 'nopace', hasEnd: false, basis: 'early' }), 'early', 'les premiers jours, le Journal observe');
  assert.equal(moods({ status: 'behind', margin: -9, tight: true }), 'tight', 'à temps, mais juste');
  assert.equal(moods({ status: 'ontrack', margin: 90 }), 'ahead_big');
  assert.equal(moods({ status: 'ontrack', margin: 12 }), 'ahead');
  assert.equal(moods({ status: 'ontrack', margin: 0 }), 'exact');
  assert.equal(moods({ status: 'behind', margin: -20 }), 'behind_small');
  assert.equal(moods({ status: 'behind', margin: -62 }), 'behind');
  assert.equal(moods({ status: 'behind', margin: -400 }), 'behind_far');
  assert.equal(moods({ status: 'none' }), 'free');
  assert.equal(moods({ status: 'none', daysToEnd: 2000 }), 'far');
  assert.equal(moods({ status: 'overdue' }), 'overdue');
  assert.equal(moods({ status: 'ontrack', margin: 5, daysToEnd: 12 }), 'soon+ahead');
  assert.equal(moods({ status: 'behind', margin: -62, trend: 1.2 }), 'behind+faster');
  assert.equal(moods({ status: 'behind', margin: -62, trend: -1.2 }), 'behind+slower');
  assert.equal(moods({ status: 'behind', margin: -62, trend: -0.1 }), 'behind', 'une variation infime n\'est pas une tendance');
  assert.equal(moods({ status: 'behind', margin: -62, trend: null }), 'behind');
  // Le jour où l'on a écrit, on fête : ni retard, ni baisse de rythme
  assert.equal(moods({ status: 'behind', margin: -62, trend: -1.2, gainToday: 9 }), 'gain');
  assert.equal(moods({ status: 'ontrack', margin: 12, trend: 1.2, gainToday: 9 }), 'gain+ahead+faster');
  // Une phrase pour chaque registre, la même toute la journée, typographiée, sans tiret d'incise
  for (const [mood, lines] of Object.values(PROGNOSIS).flatMap(Object.entries)) {
    assert.ok(lines.length >= 1, mood);
    for (const l of lines) {
      assert.ok(l.length > 20 && l.length <= 110, `${mood} : « ${l} » (${l.length} signes)`);
      assert.ok(!/[—–]| - /.test(l), `pas de tiret : ${l}`);
    }
  }
  const c = { ...base, status: 'behind', margin: -62 };
  const line = H.prognosisLine(c, '2026-11-26');
  assert.equal(line, H.prognosisLine(c, '2026-11-26'));
  assert.ok(H.prognosisPool(['behind']).includes(line));
  const week = new Set(Array.from({ length: 14 }, (_, i) => H.prognosisLine(c, C.addDays('2026-11-26', i))));
  assert.ok(week.size >= 2, 'la phrase change d\'un jour à l\'autre');
  assert.match(H.prognosisLine({ ...base, status: 'none' }, '2026-11-27'), /\u00A0[:?»]|^[^:?»]*$/, 'espaces insécables à la française');
  assert.equal(H.prognosisLine({ status: 'weird', hasEnd: true, basis: 'recent', daysToEnd: 10 }, '2026-11-26').length > 0, true);
  // Un prénom après « de »
  assert.equal(['Inès', 'Émile', 'eva', 'Œdipe', 'Yves', 'Yasmine', 'Hugo', 'Léa', 'Иван', ''].map(H.sayOf).join(', '), 'd\'Inès, d\'Émile, d\'eva, d\'Œdipe, d\'Yves, de Yasmine, de Hugo, de Léa, de Иван, de ');
}
console.log('humour.js : pronostic OK');

/* ------------------------------------------------------------
   Périodes hors rédaction, activités de thèse, joker, défi de la semaine
------------------------------------------------------------ */
{
  const WD = [1, 2, 3, 4, 5];
  // Deux semaines de terrain : dix jours d'écriture de moins, et le rythme à tenir s'ajuste
  const pauses = [{ from: '2026-12-07', to: '2026-12-18', kind: 'terrain' }];
  assert.equal(C.countWritingDays('2026-11-30', '2026-12-25', WD), 20);
  assert.equal(C.countWritingDays('2026-11-30', '2026-12-25', WD, pauses), 10);
  assert.equal(C.countWritingDays('2026-12-10', '2026-12-25', WD, pauses), 5, 'période entamée');
  assert.equal(C.countWritingDays('2026-12-08', '2026-12-10', WD, pauses), 0);
  // Périodes qui se chevauchent ou se touchent : comptées une fois
  const two = [...pauses, { from: '2026-12-14', to: '2026-12-22', kind: 'conges' }, { from: '2026-12-23', to: '2026-12-23', kind: 'autre' }, { from: 'x', to: 'y' }, null];
  assert.deepEqual(C.pauseRanges(two), [['2026-12-07', '2026-12-23']]);
  assert.equal(C.countWritingDays('2026-11-30', '2026-12-25', WD, two), 7);
  assert.equal(C.pausedDays('2026-12-01', '2026-12-31', two), 17);
  assert.equal(C.pauseOn(pauses, '2026-12-10').kind, 'terrain');
  assert.equal(C.pauseOn(pauses, '2026-12-19'), null);
  assert.equal(C.nthWritingDay('2026-12-04', 2, WD, pauses), '2026-12-21', 'le deuxième jour d\'écriture tombe après le terrain');
  assert.equal(C.nthWritingDay('2026-12-04', 2, WD), '2026-12-07');
  // Prévision : mêmes pages, moins de jours pour les écrire
  const base = { writingDays: WD, deadline: '2027-01-15', marginDays: 0, trackedSince: '2026-11-01', activity: {}, journal: {} };
  for (let i = 1; i <= 27; i++) base.activity[C.addDays('2026-11-30', -i)] = 1;
  const f0 = C.forecast(base, { total: 100, written: 60 }, '2026-11-30');
  const f1 = C.forecast({ ...base, pauses }, { total: 100, written: 60 }, '2026-11-30');
  assert.equal(f0.writingDaysLeft, 35);
  assert.equal(f1.writingDaysLeft, 25);
  assert.ok(f1.perWritingDay > f0.perWritingDay && f1.perWeek > f0.perWeek, 'il faut écrire un peu plus les autres jours');
  assert.equal(C.diffDays(f0.projectedEnd, f1.projectedEnd), 12, 'la fin estimée recule de la durée du terrain');
  // Série : le terrain ne la casse pas, une journée de terrain notée la prolonge
  const st = { writingDays: WD, trackedSince: '2026-11-01', pauses, activity: { '2026-12-03': 2, '2026-12-04': 1, '2026-12-21': 1 }, journal: {} };
  assert.deepEqual(C.streak(st, '2026-12-21'), { count: 3, includesToday: true });
  assert.deepEqual(C.streak({ ...st, pauses: [] }, '2026-12-21'), { count: 1, includesToday: true });
  st.journal['2026-12-09'] = [{ p: 0, n: '', k: 'terrain' }];
  assert.equal(C.streak(st, '2026-12-21').count, 4, 'une journée de terrain est une journée de thèse');
  // Joker : il ne prolonge pas la série, il l'empêche de tomber
  const jk = { writingDays: WD, trackedSince: '2026-11-01', activity: { '2026-11-24': 1, '2026-11-26': 1 }, journal: { '2026-11-25': [{ p: 0, n: '', k: 'joker' }] } };
  assert.equal(C.isActiveDay(jk, '2026-11-25'), false);
  assert.equal(C.isExcusedDay(jk, '2026-11-25'), true);
  assert.deepEqual(C.streak(jk, '2026-11-26'), { count: 2, includesToday: true });
  assert.equal(C.jokersInWeek(jk, '2026-11-27'), 1);
  assert.equal(C.jokersInWeek(jk, '2026-11-30'), 0, 'un joker par semaine : le compteur repart le lundi');
  // Le genre voyage aussi dans « s » : une ancienne version, qui efface « k », ne le fait pas perdre
  assert.equal(C.kindTag('joker'), '~joker');
  assert.equal(C.entryKind({ p: 0, k: 'terrain' }), 'terrain');
  assert.equal(C.entryKind({ p: 0, s: '~terrain' }), 'terrain', 'entrée repassée par une ancienne version');
  assert.equal(C.entryKind({ p: 0, k: 'inconnu', s: '~lecture' }), 'lecture');
  assert.equal(C.entryKind({ p: 2, s: 'c1_s2', n: 'Bonne séance' }), '', 'une entrée ordinaire, rattachée à une partie');
  assert.equal(C.entryKind({ p: 0, s: '~inconnu' }), '');
  assert.equal(C.entryKind({ p: 0, k: 'constructor' }), '', 'pas de genre hérité par accident');
  assert.equal(C.entryKind({ p: 0, s: '~toString' }), '');
  assert.equal(C.entryKind(null), '');
  assert.equal(C.isPauseKind('colloque'), true);
  assert.equal(C.isPauseKind('constructor'), false);
  const old = { ...jk, journal: { '2026-11-25': [{ p: 0, s: '~joker', n: '', m: 0, t: '09:00' }] } };
  assert.equal(C.hasJoker(old.journal, '2026-11-25'), true);
  assert.equal(C.isActiveDay(old, '2026-11-25'), false);
  assert.deepEqual(C.streak(old, '2026-11-26'), { count: 2, includesToday: true });
  // Numéro de semaine (ISO)
  assert.equal(C.weekId('2026-11-25'), '2026-S48');
  assert.equal(C.weekId('2027-01-01'), '2026-S53');
  assert.equal(C.weekId('2027-01-04'), '2027-S01');
  assert.equal(C.weekId('2024-12-30'), '2025-S01');
  // Un seul jour a coupé la série : le joker qui la rendrait se propose, trois jours durant
  const five = Object.fromEntries(['23', '24', '25', '26', '27'].map(d => [`2026-11-${d}`, 1]));       // du lundi au vendredi
  const cutOne = more => ({ writingDays: WD, trackedSince: '2026-11-01', pauses: [], activity: { ...five, ...more }, journal: {} });
  assert.deepEqual(C.rescue(cutOne(), '2026-12-01'), { day: '2026-11-30', count: 5 }, 'le lundi manqué, dès le mardi');
  assert.deepEqual(C.rescue(cutOne({ '2026-12-01': 1 }), '2026-12-01'), { day: '2026-11-30', count: 6 }, 'même après avoir écrit le jour même');
  assert.deepEqual(C.rescue(cutOne({ '2026-12-01': 1, '2026-12-02': 1 }), '2026-12-03'), { day: '2026-11-30', count: 7 });
  assert.equal(C.rescue(cutOne({ '2026-12-01': 1, '2026-12-02': 1, '2026-12-03': 1 }), '2026-12-04'), null, 'après trois jours, on n\'en parle plus');
  assert.equal(C.rescue(cutOne(), '2026-11-30'), null, 'la journée n\'est pas finie : rien n\'est coupé');
  assert.equal(C.rescue(cutOne(), '2026-12-02'), null, 'deux jours manqués : un joker ne suffit plus');
  const friday = { ...cutOne(), activity: { ...five, '2026-11-27': 0 } };
  assert.deepEqual(C.rescue(friday, '2026-11-30'), { day: '2026-11-27', count: 4 }, 'le vendredi manqué se rattrape encore le lundi');
  assert.equal(C.rescue({ ...friday, journal: { '2026-11-25': [{ p: 0, n: '', k: 'joker' }] } }, '2026-11-30'), null, 'le joker de cette semaine-là est déjà posé');
  assert.equal(C.rescue({ ...cutOne(), activity: { '2026-11-26': 1, '2026-11-27': 1 } }, '2026-12-01'), null, 'deux jours ne font pas une série à sauver');
  assert.equal(C.rescue({ ...cutOne(), pauses: [{ from: '2026-11-30', to: '2026-11-30', kind: 'autre' }] }, '2026-12-01'), null, 'une pause ne coupe rien');
  assert.equal(C.rescue({ writingDays: WD, journal: {} }, '2026-12-01'), null);
}
console.log('core.js : périodes, joker OK');

/* ------------------------------------------------------------
   pages.js — pagination : polices, lignes, pages, PDF
------------------------------------------------------------ */
{
  const P = await import('../pages.js');
  const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} attendu ${b}, obtenu ${a}`);

  // Chasses : Times, Arial, Courier ; lettre accentuée = lettre nue ; police inconnue = une police voisine
  near(P.textWidth('e'.repeat(100), 'Times New Roman', 12), 532.8, 0.1, 'cent « e » en Times 12');
  near(P.textWidth('éèêë', 'Times New Roman', 10), P.textWidth('eeee', 'Times New Roman', 10), 0.001);
  near(P.textWidth('abc', 'Courier New', 10), 18, 0.001, 'chasse fixe');
  assert.ok(P.textWidth('Bonjour', 'Arial', 11, true) > P.textWidth('Bonjour', 'Arial', 11), 'le gras est plus large');
  near(P.textWidth('Bonjour', 'Helvetica', 11), P.textWidth('Bonjour', 'Arial', 11), 0.001, 'Helvetica = Arial');
  near(P.textWidth('Bonjour', 'Calibri Light', 11), P.textWidth('Bonjour', 'Calibri', 11), 0.5, 'variante ramenée à sa famille');
  assert.ok(P.textWidth('Bonjour', 'Une Police Inconnue', 11) > 20, 'une police inconnue reste mesurable');
  assert.ok(P.textWidth('Bonjour', 'Arial Narrow', 11) < P.textWidth('Bonjour', 'Arial', 11));
  assert.ok(P.fontOf('Verdana').avg > P.fontOf('Times New Roman').avg, 'Verdana chasse plus que Times');
  // OpenDyslexic, telle que la donnent les fichiers livrés avec le site : cette phrase fait 125,4 cadratins (134,1 en gras), et une ligne 1,82 corps
  const DYS = 'La recherche avance par petites touches, et chaque journée de travail ajoute quelques lignes à un texte qui finit par prendre forme sous les yeux de celle ou celui qui l’écrit.';
  near(P.textWidth(DYS, 'OpenDyslexic', 1), 125.4, 2.5, 'OpenDyslexic, chasse');
  near(P.textWidth(DYS, 'OpenDyslexic', 1, true), 134.1, 2.7, 'OpenDyslexic, chasse du gras');
  near(P.fontOf('OpenDyslexic').lh, 1.82, 0.005, 'OpenDyslexic, hauteur de ligne');

  // Lignes : un paragraphe de Times 12 à interligne 1,5 sur une colonne de 453,5 pt (A4, marges 2,5 cm)
  const SENT = 'La construction des ponts suspendus en France au dix-neuvième siècle s’inscrit dans un mouvement plus large de transformation des techniques et des territoires. ';
  const run = (x, o = {}) => ({ x, f: 'Times New Roman', z: 12, b: 0, ...o });
  const w = 453.5;
  const para = P.breakLines([run(SENT.repeat(4))], w, w, { rule: 0, v: 1.5, markH: 13.8 });
  assert.equal(para.h.length, 8);
  near(para.h[0], 12 * 1.15 * 1.5, 0.01, 'interligne 1,5');
  const total = P.textWidth(SENT.repeat(4).trim(), 'Times New Roman', 12);
  assert.ok(para.h.length >= Math.ceil(total / w) && para.h.length <= Math.ceil(total / w) + 1, 'découpe gloutonne');
  near(P.breakLines([run(SENT)], w, w, { rule: 1, v: 14 }).h[0], 14, 0.001, 'interligne exact');
  near(P.breakLines([run(SENT)], w, w, { rule: 2, v: 30 }).h[0], 30, 0.001, 'interligne « au moins »');
  near(P.breakLines([run(SENT, { z: 20 })], w, w, { rule: 2, v: 12 }).h[0], 23, 0.01, '« au moins » ne rétrécit pas');
  // Paragraphe vide : une ligne, à la hauteur de sa marque
  assert.deepEqual(P.breakLines([], w, w, { rule: 0, v: 1, markH: 13.8 }).h, [13.8]);
  // Retrait de première ligne : moins de place, donc parfois une ligne de plus
  assert.ok(P.breakLines([run(SENT.repeat(4))], w - 200, w, { v: 1 }).h.length >= para.h.length);
  // Retour à la ligne, mot plus long que la ligne
  assert.equal(P.breakLines([run('un'), { k: 'br' }, run('deux')], w, w, { v: 1 }).h.length, 2);
  assert.ok(P.breakLines([run('x'.repeat(400))], w, w, { v: 1 }).h.length >= 4, 'un mot interminable est coupé');
  // Saut de page : avant le paragraphe (Google Docs), en plein milieu, ou seul dans son paragraphe (Word)
  assert.deepEqual(P.breakLines([{ k: 'pb' }, run('Suite')], w, w, { v: 1 }).ev, [[0, 'pb', 0]]);
  const mid = P.breakLines([run('Avant'), { k: 'pb' }, run('Après')], w, w, { v: 1 });
  assert.equal(mid.h.length, 2);
  assert.deepEqual(mid.ev, [[1, 'pb', 0]]);
  const alone = P.breakLines([{ k: 'pb' }], w, w, { v: 1, markH: 13.8 });
  assert.deepEqual([alone.h.length, alone.ev], [1, [[1, 'pb', 0]]], 'la ligne du saut reste sur la page qu\'il termine');
  // Repère de Word : il marque la ligne où tombe le mot suivant, pas celle du mot précédent
  const mk = P.breakLines([run(SENT.repeat(2).trim()), { k: 'mk' }, run(' ' + SENT)], w, w, { v: 1 });
  const at = mk.ev.find(e => e[1] === 'mk')[0];
  assert.ok(at >= 3 && at < mk.h.length, 'repère placé sur une ligne du second passage : ' + at);
  // Appel de note : rattaché à la ligne du mot qu'il suit
  const fn = P.breakLines([run('Un mot'), { k: 'fn', n: 0 }, run(' puis la suite.')], w, w, { v: 1 });
  assert.deepEqual(fn.ev, [[0, 'fn', 0]]);
  // Image dans le texte : Word lui applique l'interligne, Google Docs la pose sur la ligne de base
  const img = [{ k: 'img', w: 200, h: 100, z: 11, f: 'Arial' }];
  near(P.breakLines(img, w, w, { rule: 0, v: 1.5 }).h[0], 151.5, 0.01, 'Word');
  near(P.breakLines(img, w, w, { rule: 0, v: 1.15, imgAdd: true }).h[0], 100 + 11 * 1.15 * 1.15 - 0.82 * 11, 0.01, 'Google Docs');
  // Image plus large que la première ligne (retrait de première ligne) : elle ne se coupe pas, et le repère reste devant elle
  const wide = P.breakLines([{ k: 'mk' }, { k: 'img', w: 600, h: 300, z: 11, f: 'Arial' }], w - 40, w, { rule: 0, v: 1 });
  assert.deepEqual([wide.h.length, wide.ev], [1, [[0, 'mk', 0]]]);
  // Repère suivi d'un saut de page dans le même paragraphe : l'ordre du texte est gardé
  assert.deepEqual(P.breakLines([run('Fin'), { k: 'mk' }, { k: 'pb' }, run('Suite')], w, w, { v: 1 }).ev.map(e => e[1]), ['mk', 'pb']);
  // Anciens Google Docs : 1,2 fois le corps, au pixel près, quelle que soit la police
  near(P.breakLines([run('Texte', { f: 'Open Sans', z: 11 })], w, w, { v: 1.15, legacy: true }).h[0], 15, 0.001);
  near(P.breakLines([run('Texte', { f: 'Open Sans', z: 11 })], w, w, { v: 1.15 }).h[0], 11 * 1.364 * 1.15, 0.01, 'depuis 2020 : selon la police');

  // Pagination simulée
  const A4 = { w: 595.3, h: 841.9, mt: 70.9, mb: 70.9, ml: 70.9, mr: 70.9 };
  const p = (text, o = {}) => ({ t: 'p', s: 0, r: text ? [run(text)] : [], sb: 0, sa: 0, lr: 0, lv: 1.5, mf: 'Times New Roman', mz: 12, ...o });
  const lay = (blocks, o = {}) => ({ sections: [A4], blocks, gen: 'other', ...o });
  // Trois titres qui commencent chacun sur une nouvelle page
  let r = P.paginate(lay([p('Un', { hd: 0 }), p(SENT), p('Deux', { hd: 1, pb: 1 }), p(SENT), p('Trois', { hd: 2, pb: 1 }), p(SENT)]), 3);
  assert.equal(r.source, 'layout');
  assert.equal(r.total, 3);
  assert.deepEqual(r.starts.map(v => Math.round(v * 100) / 100), [0, 1, 2]);
  assert.deepEqual(P.spans(r.starts, r.total), { front: 0, pages: [1, 1, 1] });
  // Un long texte : 33 lignes de 20,7 pt par page A4
  const long = Array.from({ length: 60 }, () => p(SENT.repeat(4)));   // 60 paragraphes de 8 lignes
  r = P.paginate(lay(long), 0);
  near(r.total, Math.ceil((60 * 8) / 33), 1, 'pages d\'un texte courant');
  // Le même en Times 12 interligne simple tient en moins de pages ; en double, plus
  const single = P.paginate(lay(long.map(b => ({ ...b, lv: 1 }))), 0).total;
  const double = P.paginate(lay(long.map(b => ({ ...b, lv: 2 }))), 0).total;
  assert.ok(single < r.total && r.total < double, `${single} < ${r.total} < ${double}`);
  // Espace après les paragraphes : compte dans la hauteur
  assert.ok(P.paginate(lay(long.map(b => ({ ...b, sa: 40 }))), 0).total >= r.total + 2);
  // Titre solidaire du paragraphe suivant : en bas de page, il passe à la suivante
  const fill = Array.from({ length: 4 }, () => p(SENT.repeat(4)));        // 32 lignes : il reste une ligne
  r = P.paginate(lay([...fill, p('Titre', { hd: 0, kn: 1 }), p(SENT.repeat(4))]), 1);
  near(r.starts[0], 1, 0.001, 'le titre ne reste pas seul en bas de page');
  r = P.paginate(lay([...fill, p('Titre', { hd: 0 }), p(SENT.repeat(4))]), 1);
  assert.ok(r.starts[0] < 1, 'sans « paragraphes solidaires », il reste en bas de page');
  // …mais la chaîne s'arrête au paragraphe qui ouvre de toute façon une page : le titre et sa légende restent en bas de page
  const three = Array.from({ length: 3 }, () => p(SENT.repeat(4)));       // 24 lignes : il en reste neuf
  r = P.paginate(lay([...three, p('Figure', { hd: 0, kn: 1 }), p('Légende', { kn: 1 }), p('Chapitre suivant', { hd: 1, pb: 1, kn: 1 }), p(SENT.repeat(40))]), 2);
  assert.ok(r.starts[0] < 1, 'la figure reste sur la première page : ' + r.starts[0]);
  near(r.starts[1], 1, 0.001, 'le chapitre suivant ouvre la deuxième');
  // Notes de bas de page : elles prennent la place du texte
  const note = [p('Archives départementales de l’Ardèche, rapport de l’ingénieur ordinaire. '.repeat(6), { lv: 1 })];
  const noted = long.map(b => ({ ...b, r: [...b.r, { k: 'fn', n: 0 }], notes: [note] }));
  assert.ok(P.paginate(lay(noted), 0).total > P.paginate(lay(long), 0).total + 3, 'les notes ajoutent des pages');
  // Tableau : la hauteur de ses rangs
  const cell = text => ({ w: 226, pt: 0, pb: 0, pl: 5, pr: 5, blocks: [p(text, { lv: 1 })] });
  const table = { t: 'tbl', s: 0, w: 453, rows: Array.from({ length: 120 }, () => ({ cells: [cell('Une cellule'), cell(SENT)] })) };
  const tp = P.paginate(lay([table]), 0).total;
  assert.ok(tp >= 9 && tp <= 11, 'un tableau de 120 rangs de quatre lignes (55 pt), soit 6 700 pt sur des pages de 700 : ' + tp);
  // Deux colonnes : deux fois plus de lignes par page, mais deux fois plus étroites
  const cols = P.paginate({ sections: [{ ...A4, cols: 2, gap: 36 }], blocks: long, gen: 'other' }, 0).total;
  near(cols, r.total >= 1 ? P.paginate(lay(long), 0).total : 0, 3, 'deux colonnes : à peu près autant de pages');
  // En-tête plus haut que la marge : il réduit la hauteur utile
  const tall = { ...A4, hd: 20, hdr: Array.from({ length: 8 }, () => p('En-tête', { lv: 1 })) };
  assert.ok(P.paginate({ sections: [tall], blocks: long, gen: 'other' }, 0).total > P.paginate(lay(long), 0).total);
  // Section suivante sur une nouvelle page ; section « en continu » : non
  r = P.paginate({ sections: [A4, { ...A4, type: '' }], blocks: [p('Un', { hd: 0 }), p('Deux', { hd: 1, s: 1 })], gen: 'other' }, 2);
  assert.equal(r.total, 2);
  r = P.paginate({ sections: [A4, { ...A4, type: 'continuous' }], blocks: [p('Un', { hd: 0 }), p('Deux', { hd: 1, s: 1 })], gen: 'other' }, 2);
  assert.equal(r.total, 1);

  // Saut de page, puis paragraphe vide qui porte la fin de section, puis nouvelle section : Word n'en fait pas une page blanche
  const brk = (text = SENT) => p(text, { r: [...(text ? [run(text)] : []), { k: 'pb' }] });
  r = P.paginate({ sections: [A4, { ...A4, type: '' }], gen: 'other', blocks: [p('Un', { hd: 0 }), brk(), p(''), p('Deux', { hd: 1, s: 1 })] }, 2);
  assert.equal(r.total, 2);
  near(r.starts[1], 1, 0.001);
  // …alors qu'une ligne de texte sur cette page en fait une vraie page, et que deux sauts de page à la suite laissent une page blanche
  r = P.paginate({ sections: [A4, { ...A4, type: '' }], gen: 'other', blocks: [p('Un', { hd: 0 }), brk(), p('Une ligne.'), p('Deux', { hd: 1, s: 1 })] }, 2);
  assert.equal(r.total, 3);
  r = P.paginate(lay([p('Un', { hd: 0 }), brk(), brk(''), p('Deux', { hd: 1 })]), 2);
  assert.equal(r.total, 3);
  // Quelques lignes qui débordent juste avant un saut de page : comptées (une page de plus), sauf réglage du banc de mesure
  const spill = [...Array.from({ length: 4 }, () => p(SENT.repeat(4))), brk(SENT.repeat(2)), p('Deux', { hd: 0 })];
  assert.equal(P.paginate(lay(spill), 1).total, 3);
  assert.equal(P.paginate(lay(spill), 1, { tune: { tiny: 0.12 } }).total, 2);

  // Pagination réelle : les repères de Word l'emportent sur la simulation
  const marked = [p('Un', { hd: 0 }), p(SENT), p('Deux', { hd: 1, r: [{ k: 'mk' }, run('Deux')] }), p(SENT),
    p(SENT + SENT, { r: [run(SENT), { k: 'mk' }, run(SENT)] }), p('Trois', { hd: 2 }), p(SENT)];
  r = P.paginate(lay(marked, { gen: 'word', pagesMeta: 3 }), 3);
  assert.equal(r.source, 'word');
  assert.equal(r.total, 3, 'deux repères : trois pages');
  near(r.starts[0], 0, 0.001);
  near(r.starts[1], 1, 0.001, 'le titre qui porte le repère ouvre la page 2');
  assert.ok(r.starts[2] > 2 && r.starts[2] < 3, 'le troisième titre est en cours de page 3');
  /* Une table des matières de deux pages : Word n'y laisse pas de repère. Trois repères (quatre pages), mais Word a
     enregistré cinq pages : la page manquante est rendue à la table, et tout ce qui suit est décalé d'autant. */
  const toc = Array.from({ length: 50 }, (_, i) => p(`Chapitre ${i + 1} ........ ${i + 3}`, { nm: 1 }));     // 50 lignes : une page et demie
  const withToc = [p('Sommaire', { hd: 0 }), ...toc,
    p('Introduction', { hd: 1, r: [{ k: 'mk' }, run('Introduction')] }), p(SENT.repeat(30)),
    p(SENT.repeat(4), { r: [run(SENT), { k: 'mk' }, run(SENT.repeat(3))] }), p('Chapitre 1', { hd: 2, r: [{ k: 'mk' }, run('Chapitre 1')] }), p(SENT)];
  r = P.paginate(lay(withToc, { gen: 'word', pagesMeta: 5 }), 3);
  assert.equal(r.source, 'word');
  assert.equal(r.total, 5, 'le total de Word, repères plus la page sans repère');
  near(r.starts[1], 2, 0.001, 'l\'introduction commence page 3, après les deux pages de la table');
  near(r.starts[2], 4, 0.001);
  // Sans indication du fichier, ou avec un total inférieur aux repères : les repères seuls
  assert.equal(P.paginate(lay(withToc, { gen: 'word' }), 3).total, 4);
  assert.equal(P.paginate(lay(withToc, { gen: 'word', pagesMeta: 4 }), 3).total, 4);
  /* Du texte courant qui déborde un peu entre deux repères : un saut de page y aurait laissé le sien, c'est donc la
     mesure qui est large. La page manquante va en fin de document et les titres restent où les repères les placent. */
  const slight = [p('Sommaire', { hd: 0 }), ...Array.from({ length: 36 }, (_, i) => p(`Ligne ${i + 1} du texte`)),
    p('Introduction', { hd: 1, r: [{ k: 'mk' }, run('Introduction')] }), p(SENT.repeat(10)),
    p(SENT.repeat(4), { r: [run(SENT), { k: 'mk' }, run(SENT.repeat(3))] }), p('Chapitre 1', { hd: 2, r: [{ k: 'mk' }, run('Chapitre 1')] }), p(SENT)];
  r = P.paginate(lay(slight, { gen: 'word', pagesMeta: 5 }), 3);
  assert.equal(r.total, 5);
  assert.deepEqual(r.starts.map(v => Math.round(v * 100) / 100), [0, 1, 3]);
  /* Un débordement net (plus d'une demi-page) sans repère : du texte produit par un champ (bibliographie d'un
     gestionnaire de références, liste des figures). La page manquante est rendue à cet endroit. */
  const plain = withToc.map(b => (b.nm ? { ...b, nm: 0 } : b));
  r = P.paginate(lay(plain, { gen: 'word', pagesMeta: 5 }), 3);
  assert.equal(r.total, 5);
  near(r.starts[1], 1, 0.001, 'la table, mesurée à une page et demie mais sans rien qui empêche un repère, garde une page');
  near(r.starts[2], 4, 0.001, 'l\'introduction, mesurée à 1,7 page entre deux repères, en reçoit deux');
  // Une page de figures sans texte n'a pas de repère : la page manquante est rendue là où les figures débordent
  const pic = (h, o = {}) => p('', { r: [{ k: 'img', w: 400, h, z: 12, f: 'Times New Roman' }], ...o });
  const figs = [p('Un', { hd: 0 }), p(SENT.repeat(6)), pic(420), pic(420), pic(420),
    p('Deux', { hd: 1, r: [{ k: 'mk' }, run('Deux')] }), p(SENT.repeat(50)), p('Trois', { hd: 2, r: [{ k: 'mk' }, run('Trois')] }), p(SENT)];
  r = P.paginate(lay(figs, { gen: 'word', pagesMeta: 4 }), 3);
  assert.deepEqual([r.source, r.total], ['word', 4]);
  assert.deepEqual(r.starts.map(v => Math.round(v * 100) / 100), [0, 2, 3], 'les figures gardent la page, pas le texte courant qui suit');
  // Un écart trop grand pour être celui de pages sans repère : on ne suit pas le fichier
  assert.equal(P.paginate(lay(withToc, { gen: 'word', pagesMeta: 9 }), 3).total, 4);

  /* Sauts de page et de section que Word n'a pas marqués (relevés sur de vrais mémoires : jusqu'à 18 % des pages). */
  const pbOnly = (o = {}) => p('', { r: [{ k: 'pb' }], nm: 1, ...o });
  const empty = (o = {}) => p('', { nm: 1, ...o });
  const head = (t, hd, o = {}) => p(t, { hd, r: [{ k: 'mk' }, run(t)], ...o });
  // Le repère qui suit un saut de page dit la même chose que lui : une seule page tournée
  r = P.paginate(lay([p('Un', { hd: 0 }), p(SENT), pbOnly(), head('Deux', 1), p(SENT)], { gen: 'word', pagesMeta: 2 }), 2);
  assert.deepEqual([r.source, r.total, r.starts[1]], ['word', 2, 1]);
  // Une page qui ne porte que des paragraphes vides, entre deux sauts : aucun repère, mais une page de plus
  const hollow = [p('Un', { hd: 0 }), p(SENT), pbOnly(), empty(), empty(), empty(), pbOnly(), head('Deux', 1), p(SENT)];
  r = P.paginate(lay(hollow, { gen: 'word', pagesMeta: 3 }), 2);
  assert.deepEqual([r.source, r.total, r.starts[1]], ['word', 3, 2]);
  assert.equal(P.paginate(lay(hollow, { gen: 'word' }), 2).total, 3, 'même sans total enregistré');
  // … sauf si Word a lui-même enregistré moins de pages : on s'en tient alors à ses repères
  assert.equal(P.paginate(lay(hollow, { gen: 'word', pagesMeta: 2 }), 2).total, 2);
  // Saut de page, puis paragraphe vide qui porte le saut de section : Word ne tourne la page qu'une fois
  const two = [A4, { ...A4 }];
  r = P.paginate(lay([p('Un', { hd: 0 }), p(SENT, { r: [run(SENT), { k: 'pb' }] }), empty(), head('Deux', 1, { s: 1 }), p(SENT, { s: 1 })],
    { sections: two, gen: 'word', pagesMeta: 2 }), 2);
  assert.equal(r.total, 2);
  near(r.starts[1], 1, 0.05, 'le titre suit le paragraphe vide, en haut de la page 2');
  /* Section qui commence « en page impaire » : Word glisse une page blanche quand la précédente finit sur une page
     impaire. Elle n'a pas de repère, mais elle compte, et tout ce qui suit est décalé d'autant. */
  const oddSec = [A4, { ...A4, type: 'oddPage' }];
  r = P.paginate(lay([p('Un', { hd: 0 }), p(SENT), head('Deux', 1, { s: 1 }), p(SENT, { s: 1 })], { sections: oddSec, gen: 'word', pagesMeta: 3 }), 2);
  assert.deepEqual([r.source, r.total, r.starts[1]], ['word', 3, 2], 'page 2 blanche, le chapitre ouvre la page 3');
  // Pas de page blanche quand le chapitre tombe déjà sur une page impaire
  r = P.paginate(lay([p('Un', { hd: 0 }), p(SENT), p(SENT + SENT, { r: [run(SENT), { k: 'mk' }, run(SENT)] }), head('Deux', 1, { s: 1 }), p(SENT, { s: 1 })],
    { sections: oddSec, gen: 'word', pagesMeta: 3 }), 2);
  assert.deepEqual([r.total, r.starts[1]], [3, 2]);
  // « Page paire » : l'inverse
  r = P.paginate(lay([p('Un', { hd: 0 }), p(SENT), head('Deux', 1, { s: 1 }), p(SENT, { s: 1 })],
    { sections: [A4, { ...A4, type: 'evenPage' }], gen: 'word', pagesMeta: 2 }), 2);
  assert.deepEqual([r.total, r.starts[1]], [2, 1]);
  /* Les pages blanches dépendent des pages qui précèdent, pages sans repère comprises. Un sommaire de deux pages
     (un seul intervalle), puis une introduction « en page impaire », puis une table finale de trois pages : Word a
     compté six pages. Le sommaire reçoit sa seconde page, l'introduction tombe donc déjà en page 3 : pas de page
     blanche. (Mesuré sur un vrai mémoire : sans ce recalcul, tous les titres étaient décalés d'une page.) */
  const tocN = n => Array.from({ length: n }, (_, i) => p(`Chapitre ${i + 1} ........ ${i + 3}`, { nm: 1 }));
  const parityDoc = [p('Sommaire', { hd: 0 }), ...tocN(50),
    head('Introduction', 1, { s: 1 }), p(SENT.repeat(6), { s: 1 }),
    head('Table des matières', 2, { s: 1 }), ...tocN(80).map(b => ({ ...b, s: 1 }))];
  r = P.paginate(lay(parityDoc, { sections: oddSec, gen: 'word', pagesMeta: 6 }), 3);
  assert.deepEqual([r.source, r.total], ['word', 6]);
  assert.deepEqual(r.starts.map(v => Math.round(v * 100) / 100), [0, 2, 3]);
  // Sans total enregistré : un intervalle = une page, et la page blanche que demande la parité
  r = P.paginate(lay(parityDoc, { sections: oddSec, gen: 'word' }), 3);
  assert.deepEqual(r.starts.map(v => Math.round(v * 100) / 100), [0, 2, 3]);

  // Repères incohérents avec le fichier et avec la simulation : on ne s'y fie pas
  r = P.paginate(lay([p('Un', { hd: 0, r: [{ k: 'mk' }, run('Un')] }), ...long], { gen: 'word', pagesMeta: 15 }), 1);
  assert.equal(r.source, 'meta');
  assert.equal(r.total, 15);
  // Total donné par le fichier (LibreOffice) : la simulation répartit, le fichier fixe le total
  r = P.paginate(lay([p('Un', { hd: 0 }), ...long.slice(0, 30), p('Deux', { hd: 1 }), ...long.slice(30)], { pagesMeta: 17 }), 2);
  assert.equal(r.source, 'meta');
  assert.equal(r.total, 17);
  near(r.starts[1], 8.5, 0.7, 'le second titre est à mi-document');
  // Total invraisemblable (« 1 page » pour un long texte) : ignoré
  assert.equal(P.paginate(lay(long, { pagesMeta: 1 }), 0).source, 'layout');

  // PDF : pages et signets
  const pdfBytes = (broken = false) => {
    const objs = [
      '<< /Type /Catalog /Pages 2 0 R /Outlines 6 0 R >>',
      '<< /Type /Pages /Kids [3 0 R 9 0 R] /Count 3 /MediaBox [0 0 612 792] >>',
      '<< /Type /Page /Parent 2 0 R >>',
      '<< /Type /Page /Parent 9 0 R >>',
      '<< /Type /Page /Parent 9 0 R /MediaBox [0 0 595 842] >>',
      '<< /Type /Outlines /First 7 0 R /Last 8 0 R /Count 2 >>',
      '<< /Title (Chapitre 1 \\(introduction\\)) /Parent 6 0 R /Next 8 0 R /Dest [3 0 R /XYZ 72 700 0] /First 10 0 R /Last 10 0 R >>',
      '<< /Title <FEFF004300680061007000690074007200650020003200A0003A002000E90074006100740020006400650020006C2019006100720074> /Parent 6 0 R /Prev 7 0 R /A << /S /GoTo /D [5 0 R /XYZ 72 400 0] >> >>',
      '<< /Type /Pages /Parent 2 0 R /Kids [4 0 R 5 0 R] /Count 2 >>',
      '<< /Title (1.1 Contexte) /Parent 7 0 R /Dest [4 0 R /XYZ 72 792 0] >>',
    ];
    let s = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
    const offs = [];
    objs.forEach((o, i) => { offs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = s.length;
    s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    s += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${broken ? 999999 : xref}\n%%EOF\n`;
    return Uint8Array.from(s, c => c.charCodeAt(0) & 255);
  };
  for (const broken of [false, true]) {
    const pdf = P.readPdf(pdfBytes(broken));
    assert.equal(pdf.pages, 3, broken ? 'table des objets illisible : on balaie le fichier' : 'trois pages');
    assert.deepEqual(pdf.sizes[2], [595, 842]);
    assert.deepEqual(pdf.outline.map(o => [o.title, o.level, o.page, o.y]), [
      ['Chapitre 1 (introduction)', 1, 0, 92],
      ['1.1 Contexte', 2, 1, 0],
      ['Chapitre 2 : état de l’art', 1, 2, 442],   // les blancs (ici une espace insécable) sont ramenés à une espace
    ]);
  }
  assert.equal(P.readPdf(new Uint8Array([1, 2, 3])), null);
  assert.equal(P.readPdf(Uint8Array.from('<html>pas un PDF</html>'.padEnd(200, ' '), c => c.charCodeAt(0))), null);

  // Rapprochement des titres du document et des signets du PDF, dans l'ordre
  const marks = [{ title: 'Ma thèse' }, { title: 'CHAPITRE 1' }, { title: 'Introduction' }, { title: 'Chapitre 2 : État de l’art' }, { title: 'Introduction' }];
  assert.deepEqual(P.alignTitles(['Chapitre 1 : Introduction', 'chapitre 2 état de l\'art', 'Introduction', 'Absent du PDF'], marks), [1, 3, 4, -1]);

  // Pagination d'après le PDF : positions exactes, titre sans signet placé entre ses voisins
  const pdf = { pages: 10, sizes: [], outline: [{ title: 'Un', page: 0, y: 70.9 }, { title: 'Trois', page: 6, y: 420.9 }] };
  r = P.paginate(lay([p('Un', { hd: 0 }), ...long.slice(0, 20), p('Deux', { hd: 1 }), ...long.slice(20, 40), p('Trois', { hd: 2 }), ...long.slice(40)]), 3, { pdf, titles: ['Un', 'Deux', 'Trois'] });
  assert.equal(r.source, 'pdf');
  assert.equal(r.total, 10);
  near(r.starts[0], 0, 0.001);
  near(r.starts[2], 6.5, 0.01, 'à mi-hauteur de la page 7');
  assert.ok(r.starts[1] > 2 && r.starts[1] < 4.5, 'le titre sans signet est placé au prorata : ' + r.starts[1]);
  const sp = P.spans(r.starts, r.total);
  near(sp.front + sp.pages.reduce((a, b) => a + b, 0), 10, 1e-9, 'la somme des parties est le nombre de pages');

  // Sauts de page enregistrés par LibreOffice : nombre de pages, page de chaque titre, place dans la page
  const A = [{ w: 300, hd: 0 }, { w: 2700 }, { brk: 'soft' }, { w: 1500 }, { w: 100, hd: 1 }, { w: 1400 }, { brk: 'soft' }, { w: 3000 }, { brk: 'hard' }, { w: 60, hd: 2 }, { w: 900 }];
  const br = P.byBreaks(A);
  assert.deepEqual([br.total, br.soft, br.hard], [4, 2, 1]);
  assert.equal(br.starts.get(0), 0);
  near(br.starts.get(1), 1.5, 1e-9, 'au milieu de la page 2');
  near(br.starts.get(2), 3, 1e-9, 'en haut de la page 4');
  assert.deepEqual([br.median, br.last, br.max], [3000, 960, 3000]);
  // Titre sur la dernière page, à moitié pleine : rapporté à une page courante, pas à ce qui s'y trouve
  near(P.byBreaks([{ w: 3000 }, { brk: 'soft' }, { w: 3000 }, { brk: 'soft' }, { w: 600 }, { w: 60, hd: 0 }, { w: 300 }]).starts.get(0), 2.2, 1e-9);
  assert.deepEqual([P.byBreaks([]).total, P.byBreaks([{ w: 10, hd: 0 }]).starts.get(0)], [1, 0]);
}
console.log('pages.js : pagination OK');

// -----------------------------------------------------------
// zip.js : lecture des archives (docx, odt) sans bibliothèque
// -----------------------------------------------------------
{
  const Z = await import('../zip.js');
  const fs = await import('node:fs');
  const { execFileSync } = await import('node:child_process');
  const fix = n => new URL('./fixtures/' + n, import.meta.url).pathname;
  assert.equal(Z.canInflate(), true);
  for (const [file, entry] of [['these.docx', 'word/document.xml'], ['these-titre-unique.odt', 'content.xml'], ['natif.odt', 'styles.xml']]) {
    const buf = fs.readFileSync(fix(file));
    const zip = Z.openZip(buf);
    assert.ok(zip.has(entry), `${file} contient ${entry}`);
    assert.equal(zip.has('absent.xml'), false);
    assert.equal(await zip.bytes('absent.xml'), null);
    const ref = execFileSync('unzip', ['-p', fix(file), entry], { maxBuffer: 1 << 28 });
    const got = await zip.bytes(entry);
    assert.equal(got.length, ref.length, `${file} : même taille que l'outil unzip`);
    assert.equal(zip.size(entry), ref.length);
    assert.ok(Buffer.from(got).equals(ref), `${file} : mêmes octets que l'outil unzip`);
    assert.equal(await zip.text(entry), ref.toString('utf8').replace(/^﻿/, ''));
    // Toutes les entrées se lisent (compressées ou simplement rangées)
    for (const n of zip.names) assert.equal((await zip.bytes(n)).length, zip.size(n), `${file} : ${n}`);
  }
  // Un ArrayBuffer convient aussi ; un fichier qui n'est pas une archive est refusé proprement
  const ab = fs.readFileSync(fix('these.docx'));
  assert.ok(Z.openZip(ab.buffer.slice(ab.byteOffset, ab.byteOffset + ab.byteLength)).names.length > 3);
  assert.throws(() => Z.openZip(new Uint8Array(10)), e => e.code === 'not-zip');
  assert.throws(() => Z.openZip(new TextEncoder().encode('%PDF-1.7 ' + 'x'.repeat(400))), e => e.code === 'not-zip');
  // Archive tronquée : pas de répertoire central
  assert.throws(() => Z.openZip(ab.subarray(0, ab.length - 200)), e => e.code === 'not-zip');
  // Noms accentués (UTF-8 sans drapeau, comme l'archiveur de macOS) et texte UTF-16
  assert.equal(Z.decodeBytes(new Uint8Array([0xFF, 0xFE, 0xE9, 0x00, 0x74, 0x00, 0xE9, 0x00])), 'été');
  assert.equal(Z.decodeBytes(new Uint8Array([0xEF, 0xBB, 0xBF, 0x61])), 'a');
  assert.equal(Z.decodeBytes(null), null);
}
console.log('zip.js : archives OK');
{
  const Z = await import('../zip.js');
  const fs = await import('node:fs');
  // Projet LaTeX zippé : une entrée au format Zip64, un fichier rangé sans compression, des noms accentués
  const zip = Z.openZip(fs.readFileSync(new URL('./fixtures/projet-latex.zip', import.meta.url)));
  assert.deepEqual(zip.names, ['main.tex', 'chapitres/intro.tex', 'chapitres/methode.tex', 'chapitres/resultats.tex', 'données/été.txt', 'refs.bib', 'figures/pont.png']);
  assert.match(await zip.text('main.tex'), /\\input\{chapitres\/intro\}/);
  assert.equal(await zip.text('données/été.txt'), 'Notes de travail, hors manuscrit.\n');
  assert.equal((await zip.bytes('figures/pont.png')).length, 72);
}
console.log('zip.js : projet zippé OK');

// -----------------------------------------------------------
// outline.js : titres repérés sans styles, niveaux d'après la numérotation
// -----------------------------------------------------------
{
  const O = await import('../outline.js');
  assert.equal(O.titleKey('  Chapitre 2 : État de l’art  '), 'chapitre 2 etat de l art');
  const nb = t => { const x = O.titleNumbering(t); return x.kind + (x.kind === 'num' ? x.depth : ''); };
  assert.deepEqual(['1 Introduction', '2.3.1 Bandes', 'II.3 Les algues', 'I.1.1 Définition', 'A. Preuves', 'IV - Résultats'].map(nb), ['num1', 'num3', 'num2', 'num3', 'num1', 'num1']);
  assert.deepEqual(['Chapitre 3 : Méthode', 'Deuxième partie', 'Conclusion générale', 'Références bibliographiques', 'List of figures', 'Acknowledgements'].map(nb), ['chap', 'part', 'matter', 'matter', 'matter', 'matter']);
  assert.deepEqual(['A Scrooge McDuck Theory', '2025 en chiffres', 'Le fer', '3D printing'].map(nb), ['', '', '', ''], 'un article, une année, un mot ne sont pas des numéros');

  const body = 'Les ingénieurs hésitent longtemps entre le fer et la pierre, et les archives gardent la trace de chacune de leurs hésitations.';
  const P = (text, o = {}) => ({ text, size: 12, ...o });
  // Mise en forme à la main : page de garde, sommaire, « CHAPITRE 1 » puis son intitulé, sections numérotées en gras
  const doc = [
    P('UNIVERSITÉ DE LYON', { size: 16, center: true }), P('Les ponts suspendus', { size: 24, bold: true, center: true }), P('Thèse présentée par Camille Durand', { center: true }),
    P('Sommaire', { size: 16, bold: true }), P('Introduction'), P('Chapitre 1 : Le fer'), P('Chapitre 2 : La pierre'), P('Conclusion'),
    P('Introduction', { size: 16, bold: true }), P(body), P(body),
    P('CHAPITRE 1', { size: 16, bold: true }), P('Le fer', { size: 16, bold: true }), P(body),
    P('1.1 Les forges', { bold: true }), P(body), P('Figure 1 : une forge', { bold: true }), P(body),
    P('1.2 Les ingénieurs', { bold: true }), P(body), P('Une phrase en gras qui se termine par un point.', { bold: true }), P(body),
    P('CHAPITRE 2', { size: 16, bold: true }), P('La pierre', { size: 16, bold: true }), P(body), P('2.1 Les carrières', { bold: true }), P(body),
    P('Conclusion', { size: 16, bold: true }), P(body),
  ];
  const found = lv => doc.map((it, i) => (lv[i] ? `${lv[i]} ${it.text}` : null)).filter(Boolean);
  assert.deepEqual(found(O.guessHeadings(doc)), ['1 Introduction', '1 CHAPITRE 1', '1 Le fer', '2 1.1 Les forges', '2 1.2 Les ingénieurs', '1 CHAPITRE 2', '1 La pierre', '2 2.1 Les carrières', '1 Conclusion'],
    'ni la page de garde, ni le sommaire, ni la légende, ni la phrase en gras');
  // Rien de mis en valeur : on ne devine pas
  assert.deepEqual(O.guessHeadings([P(body), P(body), P('Une ligne courte'), P(body)]).filter(Boolean), []);
  const bare = doc.map(it => ({ text: it.text, size: 12 }));
  assert.deepEqual(O.guessHeadings(bare).map((l, i) => (l ? `${l} ${bare[i].text}` : null)).filter(Boolean), ['1 Introduction', '1 CHAPITRE 1', '1 CHAPITRE 2', '1 Conclusion'],
    'sans gras ni taille, restent les mots qui ne trompent pas : introduction, chapitre, conclusion (mais pas ceux du sommaire)');
  assert.deepEqual(O.guessHeadings([]), []);
  // Un titre du plan déjà saisi est reconnu même sans mise en forme marquée
  const plain = [P('Méthode'), P(body), P('Terrain'), P(body), P('Résultats'), P(body)];
  assert.deepEqual(O.guessHeadings(plain).filter(Boolean), []);
  assert.deepEqual(O.guessHeadings(plain, { planTitles: ['Méthode', 'Terrain', 'Résultats'] }), [1, 0, 1, 0, 1, 0]);
  // Sans gras (PDF) : mêmes tailles pour 2.1 et 2.1.1, la numérotation départage ; « Chapitre N » puis sections « 1. », « 2. »
  const pdfLike = [
    P('Thèse de doctorat', { size: 20 }), P('Résumé', { size: 14 }), P(body),
    P('Chapter 1 Introduction', { size: 18 }), P(body), P('1.1 Energy', { size: 14 }), P(body), P('1.1.1 Sun', { size: 14 }), P(body), P('References', { size: 14 }), P(body),
    P('Chapter 2 Cells', { size: 17.6 }), P(body), P('2.1 Principle', { size: 14 }), P(body), P('General conclusions', { size: 18 }), P(body),
  ];
  const lvPdf = O.guessHeadings(pdfLike);
  assert.deepEqual(pdfLike.map((it, i) => (lvPdf[i] ? `${lvPdf[i]} ${it.text}` : null)).filter(Boolean),
    ['2 Résumé', '1 Chapter 1 Introduction', '2 1.1 Energy', '3 1.1.1 Sun', '2 References', '1 Chapter 2 Cells', '2 2.1 Principle', '1 General conclusions'],
    'la couverture est écartée ; 18 et 17,6 points sont le même palier ; « References » se range avec les sections');
  const restart = [P('Chapitre I Problème', { size: 16 }), P(body), P('1. Contexte', { size: 16 }), P(body), P('2. Enjeux', { size: 16 }), P(body), P('Conclusion', { size: 16 }), P(body),
    P('Chapitre II Étude', { size: 16 }), P(body), P('1. Généralités', { size: 16 }), P(body), P('Conclusion générale', { size: 16 }), P(body)];
  // Un titre qui finit par une année n'est pas une ligne de sommaire ; « À écrire » sous un titre dit que la partie est vide, pas que le titre n'en est pas un
  const years = [P('Sommaire', { size: 18 }), P('La grève de 1905 12'), P('La guerre 30'), P('Introduction', { size: 18 }), P(body), P('La grève de 1905', { size: 18 }), P(body), P('La guerre', { size: 18 }), P('À écrire'), P('Conclusion', { size: 18 }), P('(à compléter)')];
  assert.deepEqual(O.guessHeadings(years).map((l, i) => (l ? years[i].text : null)).filter(Boolean), ['Introduction', 'La grève de 1905', 'La guerre', 'Conclusion']);
  assert.deepEqual(O.guessHeadings(restart).filter(Boolean), [1, 2, 2, 2, 1, 2, 1],
    'la numérotation qui repart à 1 dans chaque chapitre désigne ses sections ; une conclusion entre deux chapitres appartient au premier, la dernière est générale');

  // Styles posés au hasard (« Titre 1 » sur les sous-parties) : la numérotation rétablit la hiérarchie
  const messy = [{ level: 2, title: 'I. Bibliographie' }, { level: 3, title: 'I.1 Les microalgues' }, { level: 1, title: 'I.1.1 Définition' }, { level: 1, title: 'I.1.2 Classification' },
    { level: 4, title: 'Transfert cyclique' }, { level: 3, title: 'I.2 Réactions' }, { level: 2, title: 'II. Matériel et méthodes' }, { level: 3, title: 'II.1 Souche' }];
  assert.deepEqual(O.relevelByNumbering(messy), [1, 2, 3, 3, 4, 2, 1, 2]);
  // Niveaux déjà cohérents : on n'y touche pas
  assert.equal(O.relevelByNumbering([{ level: 1, title: '1 Un' }, { level: 2, title: '1.1 Deux' }, { level: 2, title: '1.2 Trois' }, { level: 1, title: '2 Quatre' }]), null);
  assert.equal(O.relevelByNumbering([{ level: 1, title: 'Un' }, { level: 2, title: 'Deux' }, { level: 1, title: 'Trois' }]), null, 'pas de numérotation : rien à dire');
  // « Partie » au-dessus des chapitres
  assert.deepEqual(O.relevelByNumbering([{ level: 1, title: 'Première partie' }, { level: 1, title: 'Chapitre 1 : Le fer' }, { level: 1, title: '1.1 Les forges' }, { level: 1, title: 'Chapitre 2 : La pierre' }], { force: true }), [1, 2, 3, 2]);
}
console.log('outline.js : titres sans styles OK');

// -----------------------------------------------------------
// pdfdoc.js : du texte d'un PDF au plan (signets, balises, mise en forme, titres du plan)
// -----------------------------------------------------------
{
  const D = await import('../pdfdoc.js');
  const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} (${a} au lieu de ${b})`);
  // Fragments → lignes : appel de note en exposant, blanc entre deux fragments écartés, gras majoritaire
  const L = D.linesFromItems([
    { str: 'Les ponts', x: 70, y: 100, size: 12, w: 50 }, { str: 'suspendus', x: 124, y: 100, size: 12, w: 52 }, { str: '3', x: 176, y: 96, size: 7, w: 4 },
    { str: ' tiennent.', x: 180, y: 100, size: 12, w: 50, eol: true },
    { str: 'Chapitre 2', x: 70, y: 140, size: 18, w: 90, bold: true }, { str: '', x: 0, y: 0, size: 0, w: 0, eol: true },
    { str: 'Texte', x: 70, y: 170, size: 12, w: 30 }, { str: 'en retour', x: 70, y: 185, size: 12, w: 50 },
  ]);
  assert.deepEqual(L.map(l => [l.text, l.size, l.bold]), [['Les ponts suspendus3 tiennent.', 12, false], ['Chapitre 2', 18, true], ['Texte', 12, false], ['en retour', 12, false]]);
  assert.equal(L[0].y, 100, 'la ligne garde la hauteur de son texte, pas celle de l\'appel de note');

  // Un PDF de six pages : en-tête répété, numéros de page, signets
  const SENT = 'Les ingénieurs des Ponts et Chaussées hésitent longtemps entre le fer et la pierre';
  const body = (n, from = 150) => Array.from({ length: n }, (_, i) => ({ x: 70, y: from + i * 20, size: 12, text: SENT }));
  const page = (lines, n) => ({ w: 595, h: 842, lines: [{ x: 200, y: 40, size: 9, text: 'Les ponts suspendus en France' }, ...lines, { x: 290, y: 800, size: 9, text: String(n) }] });
  const head = (text, y = 110, size = 18) => ({ x: 70, y, size, text });
  const pages = [
    page([head('Les ponts suspendus', 300, 24)], 1),
    page([head('Introduction'), ...body(30)], 2),
    page([...body(15, 90), head('Chapitre 1 : Le fer', 410), ...body(15, 440)], 3),
    page([...body(32, 90)], 4),
    page([head('Chapitre 2 : La pierre'), ...body(10), head('2.1 Les carrières', 370, 14), ...body(18, 400)], 5),
    page([head('Conclusion'), ...body(8), { x: 70, y: 400, size: 12, text: 'Une coupure de mot en fin de ligne : sus-' }, { x: 70, y: 420, size: 12, text: 'pendus, et la suite.' }], 6),
  ];
  const clone = o => JSON.parse(JSON.stringify(o));
  const outline = [{ title: 'Introduction', level: 1, page: 1, y: 92 }, { title: 'Chapitre 1 : Le fer', level: 1, page: 2, y: 392 }, { title: 'Chapitre 2 : La pierre', level: 1, page: 4, y: null },
    { title: 'Les carrières', level: 2, page: 4, y: 356 }, { title: 'Conclusion', level: 1, page: 5, y: 92 }];
  let r = D.analyzePdfModel({ pages: clone(pages), outline });
  assert.equal(r.kind, 'pdf');
  assert.equal(r.totalPages, 6);
  assert.equal(r.headingSource, 'outline');
  assert.equal(r.bodySize, 12);
  assert.deepEqual(r.segments.map(s => [s.level, s.title]), [[1, 'Introduction'], [1, 'Chapitre 1 : Le fer'], [1, 'Chapitre 2 : La pierre'], [2, 'Les carrières'], [1, 'Conclusion']]);
  const W = 14;   // mots d'une ligne de texte
  assert.deepEqual(r.segments.map(s => s.words), [1 + 45 * W, 4 + 47 * W, 4 + 10 * W, 3 + 18 * W, 1 + 8 * W + 12], 'en-têtes et numéros de page non comptés ; « sus-pendus » recollé');
  assert.equal(r.frontWords, 3, 'la page de titre');
  near(r.frontPages + r.segments.reduce((s, x) => s + x.pages, 0), 6, 1e-9, 'la somme des parties est le nombre de pages');
  near(r.segments[0].pages, 1.4, 0.08, 'du haut de la page 2 au milieu de la page 3');
  near(r.segments[1].pages, 1.6, 0.08);
  assert.ok(r.segments[2].pages > 0.3 && r.segments[2].pages < 0.5, 'le signet sans hauteur est situé par le texte du titre');
  near(r.frontPages, 1, 0.03);

  // Sans signets : titres balisés (niveaux fantaisistes, rétablis par la numérotation), puis mise en forme, puis titres du plan
  const tags = [{ title: 'Introduction', level: 2, page: 1, y: 92 }, { title: 'Chapitre1:Lefer', level: 2, page: 2, y: 392 }, { title: 'Chapitre 2 : La pierre', level: 2, page: 4, y: 92 },
    { title: '2.1Lescarrières', level: 1, page: 4, y: 356 }, { title: 'Conclusion', level: 2, page: 5, y: 92 }];
  r = D.analyzePdfModel({ pages: clone(pages), outline: [], tags });
  assert.equal(r.headingSource, 'tags');
  assert.deepEqual(r.segments.map(s => [s.level, s.title]), [[1, 'Introduction'], [1, 'Chapitre 1 : Le fer'], [1, 'Chapitre 2 : La pierre'], [2, '2.1 Les carrières'], [1, 'Conclusion']],
    'le titre est repris tel qu\'il est composé (avec ses espaces), la section numérotée repasse sous son chapitre');
  r = D.analyzePdfModel({ pages: clone(pages), outline: [], tags: [] });
  assert.equal(r.headingSource, 'layout');
  assert.deepEqual(r.segments.map(s => [s.level, s.title]), [[1, 'Introduction'], [1, 'Chapitre 1 : Le fer'], [1, 'Chapitre 2 : La pierre'], [2, '2.1 Les carrières'], [1, 'Conclusion']], 'le grand titre de couverture est écarté');
  const flat = clone(pages).map(pg => ({ ...pg, lines: pg.lines.map(l => ({ ...l, size: l.size > 12 ? 12 : l.size })) }));
  flat[1].lines[1].text = 'Présentation';
  flat[5].lines[1].text = 'Bilan';
  // Aucune mise en valeur : les mots « chapitre » et les titres du plan déjà saisi suffisent à s'y retrouver
  const plan = [{ title: 'Présentation', level: 1 }, { title: 'Chapitre 2 : La pierre', level: 1 }, { title: 'Les carrières', level: 2 }, { title: 'Absent', level: 1 }, { title: 'Bilan', level: 1 }];
  r = D.analyzePdfModel({ pages: clone(flat) }, { planTitles: plan });
  assert.equal(r.headingSource, 'layout');
  assert.deepEqual(r.segments.map(s => [s.level, s.title]), [[1, 'Présentation'], [1, 'Chapitre 1 : Le fer'], [1, 'Chapitre 2 : La pierre'], [2, '2.1 Les carrières'], [1, 'Bilan']]);
  assert.equal(D.analyzePdfModel({ pages: clone(flat) }).segments.length, 2, 'sans le plan : seulement les deux lignes « Chapitre N »');
  // Titres collés au texte qui les suit (même corps, même interligne) : rien ne les distingue à l'œil,
  // on les retrouve par leur texte, dans l'ordre du plan
  const glued = clone(flat).map(pg => ({ ...pg, lines: pg.lines.map(l => (l.y === 110 ? { ...l, y: 130 } : l.y === 410 ? { ...l, y: 420 } : l.y === 370 ? { ...l, y: 380 } : l)) }));
  glued[2].lines = glued[2].lines.filter(l => l.text !== 'Chapitre 1 : Le fer');
  r = D.analyzePdfModel({ pages: glued }, { planTitles: plan });
  assert.equal(r.headingSource, 'plan');
  assert.deepEqual(r.segments.map(s => [s.level, s.title]), [[1, 'Présentation'], [1, 'Chapitre 2 : La pierre'], [2, 'Les carrières'], [1, 'Bilan']]);
  // Deux lignes de couverture en signets pour trois cents pages : la mise en forme prend le relais
  r = D.analyzePdfModel({ pages: clone(pages), outline: [{ title: 'Couverture', level: 1, page: 0, y: 0 }] });
  assert.equal(r.headingSource, 'layout');
  // « Chapter 2 » en signet, son intitulé juste en dessous : un seul titre, les sections remontent d'un cran
  r = D.analyzePdfModel({ pages: clone(pages), outline: [{ title: 'Introduction', level: 1, page: 1, y: 92 }, { title: 'Chapitre 1 : Le fer', level: 1, page: 2, y: 392 }, { title: 'Chapitre 2', level: 1, page: 4, y: 92 },
    { title: 'La pierre', level: 2, page: 4, y: 93 }, { title: 'Les carrières', level: 3, page: 4, y: 356 }, { title: 'Conclusion', level: 1, page: 5, y: 92 }] });
  assert.deepEqual(r.segments.map(s => [s.level, s.title]).slice(2, 4), [[1, 'Chapitre 2 : La pierre'], [2, 'Les carrières']]);
  // LaTeX sans police à accents : l'accent est une lettre à part, posée avant la sienne. Une apostrophe mal tapée, ailleurs, le reste
  const acc = t => { const pg = [{ lines: t.map(text => ({ text })) }]; D.mendAccents(pg); return pg[0].lines.map(l => l.text); };
  assert.deepEqual(acc(['des textes coh´erents', 'le probl`eme fran¸cais', 'une ´etude tr`es na¨ıve', '`a la fˆete']), ['des textes cohérents', 'le problème français', 'une étude très naïve', 'à la fête']);
  assert.deepEqual(acc(['l´eau, qu´il', 'un seul coh´erent']), ['l´eau, qu´il', 'un seul coh´erent']);
  // Un en-tête propre à chaque chapitre, un peu plus bas que d'ordinaire, revient d'une page à l'autre ; « Chapitre 1 », « Chapitre 2 » en haut de leur page, non ;
  // et des notes de bas de page qui citent le même livre ne sont pas un pied de page
  const long = Array.from({ length: 24 }, (_, i) => {
    const c = Math.floor(i / 6) + 1;
    const top = i % 6 ? { x: 70, y: 112, size: 9, text: `Chapitre ${c}. ${['Le fer', 'La pierre', 'Le bois', 'Le verre'][c - 1]}` } : { x: 70, y: 112, size: 18, text: `Chapitre ${c}` };
    const notes = [0, 1].map(k => ({ x: 70, y: 742 + k * 11, size: 10, text: `${3 * i + k + 1}Voir Navier, Rapport et mémoire sur les ponts suspendus, 1823.` }));
    return { w: 595, h: 842, lines: [top, ...body(28, 150), ...notes, { x: 290, y: 800, size: 9, text: String(i + 1) }] };
  });
  D.markRunning(long);
  assert.deepEqual(long.map(pg => [!!pg.lines[0].hf, pg.lines.filter(l => l.hf && /Navier/.test(l.text)).length, !!pg.lines[pg.lines.length - 1].hf]), long.map((_, i) => [i % 6 > 0, 0, true]));
  // Des balises qui rangent déjà « I. », « A. » et « 1. » sur trois rangs : on les suit
  const three = [{ title: 'I. Le fer', level: 1 }, { title: 'A. Les mines', level: 2 }, { title: '1. Le charbon', level: 3 }, { title: '2. Le minerai', level: 3 }, { title: 'II. La pierre', level: 1 }, { title: 'A. Les carrières', level: 2 }, { title: '1. Le granit', level: 3 }];
  const three6 = clone(pages).map((pg, i) => ({ ...pg, lines: [...(three[i] ? [head(three[i].title)] : []), ...(i === 5 ? [head(three[6].title, 700)] : []), ...body(20)] }));
  r = D.analyzePdfModel({ pages: three6, outline: [], tags: three.map((x, i) => ({ ...x, page: Math.min(i, 5), y: i === 6 ? 685 : 92 })) });
  assert.deepEqual(r.segments.map(s => s.level), [1, 2, 3, 3, 1, 2, 3]);

  // « 1. » balisé tantôt comme un chapitre, tantôt comme une section : là, c'est la numérotation qui décide
  const mixed = [{ title: 'Chapitre I : Le fer', level: 1 }, { title: '1. Les mines', level: 1 }, { title: '2. Le charbon', level: 1 }, { title: 'Chapitre II : La pierre', level: 1 }, { title: '1. Les carrières', level: 2 }, { title: '2. Le granit', level: 1 }];
  r = D.analyzePdfModel({ pages: clone(pages).map((pg, i) => ({ ...pg, lines: [head(mixed[i].title), ...body(20)] })), outline: [], tags: mixed.map((x, i) => ({ ...x, page: i, y: 92 })) });
  assert.deepEqual(r.segments.map(s => s.level), [1, 2, 2, 1, 2, 2]);
  // L'intitulé d'un chapitre sans numéro reste au-dessus de « 1.1 », « 1.2 »
  assert.deepEqual(O.relevelByNumbering([{ level: 1, title: 'Le fer' }, { level: 2, title: '1.1 Les mines' }, { level: 3, title: '1.2 Le charbon' }, { level: 1, title: 'La pierre' }, { level: 2, title: '2.1 Les carrières' }]), [1, 2, 2, 1, 2]);

  // Pages scannées : on connaît le nombre de pages, pas le texte
  r = D.analyzePdfModel({ pages: Array.from({ length: 40 }, () => ({ w: 595, h: 842, lines: [] })) });
  assert.deepEqual([r.totalPages, r.totalWords, r.segments.length, r.scanned, r.frontPages], [40, 0, 0, true, 40]);
  r = D.analyzePdfModel({ pages: [] });
  assert.deepEqual([r.totalPages, r.segments.length], [0, 0]);
}
console.log('pdfdoc.js : PDF OK');

// -----------------------------------------------------------
// links.js : les liens de partage que le navigateur peut lire
// -----------------------------------------------------------
{
  const K = await import('../links.js');
  // Google Docs : lien de la page, lien « partager », identifiant nu
  const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd';
  for (const l of [`https://docs.google.com/document/d/${ID}/edit?usp=sharing`, `docs.google.com/document/u/0/d/${ID}/edit#heading=h.x`, ID, `Voici le lien : https://docs.google.com/document/d/${ID}/edit.`]) {
    assert.deepEqual(K.parseLink(l), { kind: 'gdoc', id: ID, key: 'g_1abcdefghijklmnopqrstuvwxyz0123456789__abcd' }, l);
  }
  assert.equal(K.gdocKey(ID), 'g_1abcdefghijklmnopqrstuvwxyz0123456789__abcd');
  // Dropbox : le même fichier, servi par l'hôte de téléchargement ; la clé du lien est gardée, le reste écarté
  let r = K.parseLink('https://www.dropbox.com/scl/fi/m9glhahs4vqurgqr3tp7o/Ma%20th%C3%A8se.docx?rlkey=jeiam6bpfmw4ky2g5ndwbc6js&st=abcd1234&dl=0');
  assert.deepEqual([r.kind, r.url, r.host, r.name], ['file', 'https://dl.dropboxusercontent.com/scl/fi/m9glhahs4vqurgqr3tp7o/Ma%20th%C3%A8se.docx?rlkey=jeiam6bpfmw4ky2g5ndwbc6js&dl=1', 'Dropbox', 'Ma thèse.docx']);
  assert.match(r.key, /^u_[a-z0-9]+$/);
  const again = K.parseLink('https://www.dropbox.com/scl/fi/m9glhahs4vqurgqr3tp7o/Ma%20th%C3%A8se.docx?rlkey=jeiam6bpfmw4ky2g5ndwbc6js&st=zzzz9999&dl=1');
  assert.equal(again.key, r.key, 'le même fichier garde la même clé, quel que soit le lien copié');
  assert.equal(K.parseLink(r.url).key, r.key, 'relire l\'adresse enregistrée redonne la même clé');
  r = K.parseLink('https://www.dropbox.com/s/09ctqeg1hd9soi2/these.pdf?dl=0');
  assert.deepEqual([r.url, r.name], ['https://dl.dropboxusercontent.com/s/09ctqeg1hd9soi2/these.pdf?dl=1', 'these.pdf']);
  // GitHub : l'adresse « raw » du fichier
  r = K.parseLink('https://github.com/camille/these/blob/main/chapitres/intro.tex');
  assert.deepEqual([r.kind, r.url, r.host, r.name], ['file', 'https://raw.githubusercontent.com/camille/these/main/chapitres/intro.tex', 'GitHub', 'intro.tex']);
  // Un lien direct quelconque
  r = K.parseLink('https://exemple.fr/docs/memoire.odt#page=2');
  assert.deepEqual([r.kind, r.url, r.name], ['file', 'https://exemple.fr/docs/memoire.odt', 'memoire.odt']);
  // Ce qui ne peut pas être lu depuis un navigateur est reconnu, pour l'expliquer
  const err = l => K.parseLink(l).error;
  assert.equal(err('https://www.dropbox.com/scl/fo/6y7hlsyisit2rb0bjepzh/AKOfmeyr?rlkey=x&dl=0'), 'link-folder');
  assert.equal(err('https://www.dropbox.com/sh/gw3itlpyonzkbau/AAA1-8vaAN?dl=0'), 'link-folder');
  assert.equal(err('https://www.dropbox.com/home/These'), 'link-dropbox');
  assert.equal(err('https://1drv.ms/w/s!AbCdEf'), 'link-onedrive');
  assert.equal(err('https://univ-my.sharepoint.com/:w:/g/personal/x/EabC'), 'link-onedrive');
  assert.equal(err('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing'), 'link-drive');
  assert.equal(err('https://drive.google.com/drive/folders/1AbCdEf'), 'link-folder');
  assert.equal(err('https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit'), 'link-gother');
  assert.equal(err('https://www.overleaf.com/read/abcdefgh'), 'link-overleaf');
  assert.equal(err('http://exemple.fr/these.docx'), 'link-http');
  assert.equal(err('ceci n\'est pas un lien'), 'link-bad');
  assert.equal(err(''), 'link-bad');
  assert.equal(err('javascript:alert(1)'), 'link-bad');
  // Un lien seul, à la place d'un titre : c'est le document. Un titre, une phrase, une date, un lien au milieu d'un texte n'en sont pas
  assert.deepEqual([` https://docs.google.com/document/d/${ID}/edit?tab=t.0 `, `docs.google.com/document/d/${ID}`, 'http://exemple.fr/these.docx', 'https://annuel.framapad.org/p/notre-dossier'].map(K.loneLink),
    [`https://docs.google.com/document/d/${ID}/edit?tab=t.0`, `https://docs.google.com/document/d/${ID}`, 'https://exemple.fr/these.docx', 'https://annuel.framapad.org/p/notre-dossier']);
  for (const t of ['Méthode/terrain', '2.1/Terrain', '1.2.3', 'Et/ou', 'exemple.fr', 'Introduction', `Voici : https://docs.google.com/document/d/${ID}`, 'https://', 'javascript:alert(1)/x', '', null]) assert.equal(K.loneLink(t), '', String(t));
  // Nom du fichier donné par le serveur
  assert.equal(K.dispositionName('attachment; filename="these.docx"; filename*=UTF-8\'\'Ma%20th%C3%A8se.docx'), 'Ma thèse.docx');
  assert.equal(K.dispositionName('attachment; filename=these.pdf'), 'these.pdf');
  assert.equal(K.dispositionName(null), '');
  assert.equal(K.shortHash('abc'), K.shortHash('abc'));
  assert.notEqual(K.shortHash('abc'), K.shortHash('abd'));
}
console.log('links.js : liens de partage OK');

// -----------------------------------------------------------
// formats.js : RTF, Typst, Org, AsciiDoc, reStructuredText, projets en plusieurs fichiers ; Markdown enrichi
// -----------------------------------------------------------
{
  const F = await import('../formats.js');
  const O = await import('../outline.js');
  const plan = r => r.segments.map(s => `${s.level} ${s.title}`);
  // Typst : titres « = », réglages (#set, #let, #show) et commentaires ignorés
  let r = F.parseTypst(`#set page(paper: "a4")
#let note(body) = {
  text(size: 9pt)[#body]
}
#show: doc => conf(
  title: [Ma thèse],
  doc,
)
/* un commentaire
   sur deux lignes */
= Introduction générale <intro>
Les ponts suspendus apparaissent en France. // remarque
Voir @navier et $x^2$ pour #emph[le détail].
== Contexte
Un paragraphe *important* de six mots.
\`\`\`python
print("ce code ne compte pas")
\`\`\`
= Conclusion
Fin.`);
  assert.deepEqual(plan(r), ['1 Introduction générale', '2 Contexte', '1 Conclusion']);
  assert.equal(r.frontWords, 0, 'le préambule n\'est pas du texte');
  assert.deepEqual(r.segments.map(s => s.words), [2 + 6 + 5, 1 + 6, 1 + 1]);
  // Org : tiroirs, blocs de code, mots-clés TODO et étiquettes
  r = F.parseOrg(`#+title: Ma thèse
* TODO Introduction générale :brouillon:
:PROPERTIES:
:CUSTOM_ID: intro
:END:
Les ponts [[https://exemple.fr][suspendus]] apparaissent[fn:1].
#+begin_src python
print("non compté")
#+end_src
** Contexte
Trois mots ici.
* Conclusion
[fn:1] Une note de quatre mots.`);
  assert.deepEqual(plan(r), ['1 Introduction générale', '2 Contexte', '1 Conclusion']);
  assert.deepEqual(r.segments.map(s => s.words), [2 + 4, 1 + 3, 1 + 5]);
  // AsciiDoc : titre du document, sections, blocs de code, attributs, notes
  r = F.parseAsciidoc(`= Ma thèse
:toc:

== Introduction générale

Les ponts suspendusfootnote:[Voir Navier.] apparaissent.

[source,python]
----
print("non compté")
----

=== Contexte

Trois mots ici.`);
  assert.deepEqual(plan(r), ['1 Ma thèse', '2 Introduction générale', '3 Contexte']);
  assert.deepEqual(r.segments.map(s => s.words), [2, 2 + 6, 1 + 3]);
  // reStructuredText : le rang d'un soulignement est son ordre d'apparition
  r = F.parseRst(`=========
Ma thèse
=========

Introduction
============

Les ponts suspendus apparaissent [1]_.

.. code-block:: python

   print("non compté")

Contexte
--------

Trois mots ici.

Conclusion
==========

Fin.`);
  assert.deepEqual(plan(r), ['1 Ma thèse', '2 Introduction', '3 Contexte', '2 Conclusion']);
  assert.deepEqual(r.segments.map(s => s.words), [2, 1 + 4, 1 + 3, 1 + 1]);

  // Markdown : en-tête YAML, titres soulignés, blocs Quarto, commentaires, identifiants de titre
  r = O.parseTextDocument(`---
title: "Ma thèse"
author: Camille
---

Introduction générale
=====================

Les ponts suspendus apparaissent.

<!-- à revoir
plus tard -->

Contexte {#sec-contexte}
--------

::: {.callout-note}
Trois mots ici.
:::

\`\`\`{r}
summary(cars)
\`\`\`

# Conclusion {.unnumbered}

Fin.
`);
  assert.equal(r.kind, 'markdown');
  assert.deepEqual(plan(r), ['1 Introduction générale', '2 Contexte', '1 Conclusion']);
  assert.equal(r.frontWords, 0, 'l\'en-tête YAML n\'est pas du texte');
  assert.deepEqual(r.segments.map(s => s.words), [2 + 4, 1 + 3, 1 + 1]);
  // Une ligne de tirets après une liste ou un tableau n'est pas un titre
  r = O.parseTextDocument('# Un\n\n- élément\n---\n\nTexte\n\n| a | b |\n|---|---|\n');
  assert.deepEqual(plan(r), ['1 Un']);

  // RTF : styles de titre, niveaux de plan, caractères accentués, notes, tableaux, nombre de pages
  const rtf = String.raw`{\rtf1\ansi\ansicpg1252\deff0{\fonttbl{\f0 Times New Roman;}}
{\stylesheet{\s0 Normal;}{\s1\b\fs32 heading 1;}{\s2\b\fs28 Titre 2;}}
{\info{\title Ma th\'e8se}{\nofpages12}{\nofwords3400}}
{\header\pard Ent\'eate \par}
\pard\qc\b\fs44 Ma th\'e8se\b0\par
\pard\s1\b\fs32 Introduction g\u233 ?n\u233 ?rale\par
\pard\plain\fs24 Les ponts suspendus\~apparaissent{\super\chftn}{\footnote\pard Voir Navier, 1823.\par} en France \'e0 l\rquote \'e9poque.\par
\pard\s2\b\fs28 Contexte\par
\pard\plain Trois mots ici.\par
\trowd\pard\intbl Ouvrage\cell Ann\'e9e\cell\row
\pard\outlinelevel0\b Conclusion\par
\pard\plain Fin.{\pict\pngblip 89504e470d0a}\par}`;
  const R = F.parseRtf(rtf);
  assert.equal(R.pagesMeta, 12);
  assert.deepEqual(R.paras.map(p => [p.text, p.style, p.outline, p.words, p.notes]), [
    ['Ma thèse', 'normal', 0, 2, 0],
    ['Introduction générale', 'heading 1', 0, 2, 0],
    ['Les ponts suspendus apparaissent en France à l’époque.', 'normal', 0, 8, 3],
    ['Contexte', 'titre 2', 0, 1, 0],
    ['Trois mots ici.', 'normal', 0, 3, 0],
    ['Ouvrage Année', 'normal', 0, 2, 0],
    ['Conclusion', 'normal', 1, 1, 0],
    ['Fin.', 'normal', 0, 1, 0],
  ], 'en-tête de page, image et tables de polices ignorés ; note comptée à part');
  assert.deepEqual([R.paras[0].center, R.paras[0].bold, R.paras[0].size, R.paras[5].table, R.paras[2].bold, R.paras[2].size], [true, true, 22, true, false, 12]);
  assert.deepEqual(F.parseRtf('').paras, []);
  assert.deepEqual(F.parseRtf('{\\rtf1 Bonjour').paras.map(p => p.text), ['Bonjour'], 'fichier tronqué : on garde ce qui est lisible');

  // Projet LaTeX : fichier principal et chapitres (\input, \include, \subfile, \import)
  const files = new Map([
    ['main.tex', '\\documentclass{book}\n% \\input{brouillon}\n\\begin{document}\n\\input{chapitres/intro}\n\\include{chapitres/methode}\n\\subfile{chapitres/resultats.tex}\n\\import{annexes/}{a}\n\\input{absent}\n\\end{document}'],
    ['chapitres/intro.tex', '\\chapter{Introduction}\nUn deux trois.\n\\input{chapitres/detail}'],
    ['chapitres/detail.tex', '\\section{Détail}\nQuatre cinq.'],
    ['chapitres/methode.tex', '\\chapter{Méthode}\nSix sept huit neuf.'],
    ['chapitres/resultats.tex', '\\documentclass[../main.tex]{subfiles}\n\\begin{document}\n\\chapter{Résultats}\nDix.\n\\end{document}'],
    ['annexes/a.tex', '\\chapter{Annexe}\nOnze douze.'],
    ['brouillon.tex', '\\chapter{Brouillon}\nNe doit pas apparaître.'],
    ['notes/autre.tex', '\\documentclass{article}\n\\begin{document}\nUn autre document.\n\\end{document}'],
  ]);
  assert.equal(F.texMain(files), 'main.tex', 'le fichier principal : à la racine, pas un sous-fichier');
  const whole = F.resolveTex('main.tex', files);
  r = O.parseTextDocument(whole);
  assert.equal(r.kind, 'latex');
  assert.deepEqual(plan(r), ['2 Introduction', '3 Détail', '2 Méthode', '2 Résultats', '2 Annexe'], 'les fichiers sont assemblés dans l\'ordre, l\'appel en commentaire est ignoré');
  assert.deepEqual(r.segments.map(s => s.words), [1 + 3, 1 + 2, 1 + 4, 1 + 1, 1 + 2]);
  // Les mêmes fichiers déposés en vrac, sans leurs dossiers : retrouvés par leur nom
  const flat = new Map([...files].map(([k, v]) => [k.split('/').pop(), v]));
  assert.deepEqual(plan(O.parseTextDocument(F.resolveTex('main.tex', flat))), ['2 Introduction', '3 Détail', '2 Méthode', '2 Résultats', '2 Annexe']);
  // Un fichier qui s'inclut lui-même ne fait pas tourner en rond
  assert.ok(F.resolveTex('a.tex', new Map([['a.tex', 'x \\input{b}'], ['b.tex', 'y \\input{a}']])).includes('y'));
  assert.equal(F.texMain(new Map([['notes.md', '# x']])), '');
  // Projet Typst
  assert.match(F.resolveTypst('main.typ', new Map([['main.typ', '#include "chap/un.typ"\n= Fin'], ['chap/un.typ', '= Un\nTexte.']])), /= Un\nTexte\.[\s\S]*= Fin/);
}
console.log('formats.js : autres formats OK');

// ── L'agenda : séances, dates, fichier (core.js, agenda.js, ics.js) ────────
{
  const C = await import('../core.js');
  const A = await import('../agenda.js');
  const { buildICS } = await import('../ics.js');
  const NB = '\u00A0';
  // Lundi, mercredi et vendredi à 9 h ; le vendredi, plus tôt et plus court. Une pause du 25 au 29 décembre.
  const st = {
    writingDays: [1, 3, 5], sessionTime: '09:00', sessionMinutes: 90, slots: [[5, '07:30', 45]],
    pauses: [{ from: '2026-12-25', to: '2026-12-29', kind: 'conges' }],
    sessions: [{ d: '2026-12-26', t: '10:00', m: 60 }, { d: '2026-12-30', t: '14:00', m: 120 }],
  };
  assert.deepEqual(C.slotOf(st, 1), ['09:00', 90]);
  assert.deepEqual(C.slotOf(st, 5), ['07:30', 45]);
  assert.deepEqual(C.sessionOn(st, '2026-12-21'), { time: '09:00', minutes: 90, own: false }, 'un lundi ordinaire');
  assert.equal(C.sessionOn(st, '2026-12-22'), null, 'pas de séance le mardi');
  assert.equal(C.sessionOn(st, '2026-12-28'), null, 'pas de séance pendant une pause');
  assert.deepEqual(C.sessionOn(st, '2026-12-26'), { time: '10:00', minutes: 60, own: true }, 'posée exprès un samedi, même en pause');
  assert.deepEqual(C.sessionOn(st, '2026-12-30'), { time: '14:00', minutes: 120, own: true }, 'un autre horaire ce mercredi-là');
  assert.equal(C.datedSession(st, '2026-12-21'), null);
  // La prochaine séance : celle du jour tant qu'elle n'est pas finie, puis la suivante
  const at = (d, h, m = 0) => { const [y, mo, j] = d.split('-').map(Number); return new Date(y, mo - 1, j, h, m); };
  assert.deepEqual(C.nextSession(st, at('2026-12-23', 8)), { day: '2026-12-23', time: '09:00', minutes: 90 });
  assert.equal(C.nextSession(st, at('2026-12-23', 10, 30)).day, '2026-12-23', 'pas encore finie');
  assert.equal(C.nextSession(st, at('2026-12-23', 10, 31)).day, '2026-12-26', 'finie : la suivante, par-dessus la pause');
  assert.equal(C.nextSession({ ...st, sessions: [], pauses: [{ from: '2026-12-20', to: '2027-06-30', kind: 'autre' }] }, at('2026-12-23', 8)), null, 'une longue pause : rien à annoncer');
  assert.equal(C.nextSession(st, at('2026-12-23', 8), true).day, '2026-12-26', 'déjà faite ce matin : on annonce la suivante');
  // Tant que personne n'a demandé de séances, aucune n'est annoncée à 9 h ; celles posées à une date restent
  const none = { ...st, sessionsOn: false };
  assert.deepEqual([C.sessionOn(none, '2026-12-21'), C.sessionOn(none, '2026-12-26').time], [null, '10:00']);
  assert.equal(C.nextSession(none, at('2026-12-21', 8)).day, '2026-12-26');
  assert.equal(C.nextSession({ ...none, sessions: [] }, at('2026-12-21', 8)), null);
  // L'heure proposée avec un défi : la sienne, sinon celle où l'on commence d'habitude, sinon maintenant
  assert.equal(C.likelyHour({ ...st, sessionsOn: true }, at('2026-12-21', 20, 12)), '09:00');
  assert.equal(C.likelyHour(none, at('2026-12-21', 20, 12)), '20:30');
  assert.equal(C.likelyHour(none, at('2026-12-21', 20, 0)), '20:00');
  assert.deepEqual([C.likelyHour(none, at('2026-12-21', 3, 40)), C.likelyHour(none, at('2026-12-21', 23, 50))], ['07:00', '22:00'], 'jamais au milieu de la nuit');
  const night = { ...none, time: { '2026-12-01': [77000, 79000], '2026-12-02': [75900, 78000], '2026-12-03': [36000, 37000], '2026-12-04': [77400, 80000] } };
  assert.equal(C.likelyHour(night, at('2026-12-21', 14, 5)), '21:30', 'on écrit le soir : on propose le soir');
  assert.equal(C.likelyHour({ ...none, time: { '2026-12-01': [77000, 79000] } }, at('2026-12-21', 14, 5)), '14:30', 'une seule fois ne fait pas une habitude');
  // Ce qui est lu dans la base est remis d'aplomb : une séance par jour, dans l'ordre, des durées raisonnables
  assert.deepEqual(C.cleanSessions([
    { d: '2026-12-30', t: '14:00', m: 120 }, { d: '2026-12-26', t: '10:00', m: 5 }, { d: '2026-12-30', t: '15:00', m: 9999 },
    { d: '2026-02-30', t: '10:00', m: 60 }, { d: '2026-12-27', t: '25:00', m: 60 }, { d: '2026-01-05', t: '09:00', m: 60 }, null, 'x', { d: '2026-12-28', t: '08:00' },
  ], '2026-12-23'), [{ d: '2026-12-26', t: '10:00', m: 10 }, { d: '2026-12-28', t: '08:00', m: 90 }, { d: '2026-12-30', t: '15:00', m: 480 }]);
  assert.deepEqual(C.cleanSessions(undefined), []);
  assert.deepEqual(C.cleanDates([
    { d: '2027-01-14', t: '14:00', n: '  Comité   de suivi ' }, { d: '2027-01-14', t: '', n: 'Rendu du chapitre 2' }, { d: '2026-12-30', t: 'midi', n: 'Appel' },
    { d: 'demain', t: '', n: 'x' }, { d: '2027-01-02', t: '', n: '   ' }, { d: '2027-01-02' }, 3,
  ]), [{ d: '2026-12-30', t: '', n: 'Appel' }, { d: '2027-01-14', t: '', n: 'Rendu du chapitre 2' }, { d: '2027-01-14', t: '14:00', n: 'Comité de suivi' }]);
  assert.deepEqual(C.cleanDates('x'), []);
  // Ce qui est déjà dans l'agenda de la personne : des empreintes, un jour, un chemin ; le reste est écarté
  const none2 = { d: '', v: '', s: [], k: [], w: null };
  assert.deepEqual([C.cleanSent(null), C.cleanSent('x'), C.cleanSent([1])], [none2, none2, none2]);
  assert.deepEqual(C.cleanSent({ d: '2026-12-24', v: 'google', s: ['abc12', 'PAS BON', 4], k: ['-z9', '<b>'], w: { d: '2026-12-24', v: 'fichier', k: ['q1'], n: 'x'.repeat(300) }, autre: 1 }),
    { d: '2026-12-24', v: 'google', s: ['abc12'], k: ['-z9'], w: { d: '2026-12-24', v: 'fichier', k: ['q1'], n: 'x'.repeat(200) } });
  assert.equal(C.cleanSent({ d: '2026-12-24', v: 'google', w: { d: '2026-12-24', v: 'google', k: [] } }).w, null, 'rien d\'ouvert : rien à attendre');
  assert.equal(C.cleanSent({ d: 'hier', v: 'pigeon' }).d + C.cleanSent({ d: 'hier', v: 'pigeon' }).v, '');
  // En toutes lettres
  assert.equal(A.sayDays([1, 2, 3, 4, 5]), 'du lundi au vendredi');
  assert.equal(A.sayDays([0, 1, 2, 3, 4, 5, 6]), 'tous les jours');
  assert.equal(A.sayDays([5, 1, 3]), 'le lundi, le mercredi et le vendredi');
  assert.equal(A.sayDays([6, 0]), 'le samedi et le dimanche');
  assert.equal(A.sayDays([2]), 'le mardi');
  assert.equal(A.sayDays([]), '');
  assert.deepEqual(A.sessionGroups(st), [{ days: [1, 3], time: '09:00', minutes: 90 }, { days: [5], time: '07:30', minutes: 45 }]);
  assert.deepEqual([A.fmtDuration(45), A.fmtDuration(60), A.fmtDuration(90)], [`45${NB}min`, `1${NB}h`, `1${NB}h${NB}30`]);
  assert.deepEqual([A.fmtHour('09:00'), A.fmtHour('14:05')], [`9${NB}h`, `14${NB}h${NB}05`]);
  assert.deepEqual(['2026-12-23', '2026-12-24', '2026-12-26', '2026-12-29', '2027-01-14'].map(k => A.sayWhen(k, '2026-12-23')).slice(0, 4), ['aujourd\'hui', 'demain', 'samedi', 'mardi']);
  assert.match(A.sayWhen('2027-01-14', '2026-12-23'), /^le 14 janv\./);
  // Le fichier saute les jours de pause : une ligne par jour retiré, à l'heure de la série
  const ev = { uid: 'a@b', title: 'Séance', start: '2026-12-21', time: '09:00', minutes: 90, rrule: 'FREQ=WEEKLY;BYDAY=MO,WE', exdates: ['2026-12-28', '2026-12-30'] };
  const ics = buildICS('Essai', [ev]);
  assert.ok(ics.includes('RRULE:FREQ=WEEKLY;BYDAY=MO,WE\r\nEXDATE:20261228T090000\r\nEXDATE:20261230T090000\r\n'), ics);
  assert.ok(!buildICS('Essai', [{ ...ev, rrule: '' }]).includes('EXDATE'), 'un événement seul n\'a pas de jour à retirer');
  assert.ok(!buildICS('Essai', [{ uid: 'c@d', title: 'Dépôt', date: '2027-09-14', rrule: '', exdates: ['2027-09-14'] }]).includes('EXDATE'));
}
console.log('agenda.js : séances, dates et fichier OK');

// ── Écrit, retravaillé, coupé : ce que le journal en retient (core.js, visuals.js) ──
{
  const C = await import('../core.js');
  const V = await import('../visuals.js');
  // Lundi 21 : 2 pages. Mardi 22 : 1 page écrite et 3,4 coupées (le texte a perdu 2,4 pages), 0,5 retravaillée.
  // Mercredi 23 : rien d'écrit, 4 pages retravaillées. Jeudi 24 : une coupe seule.
  const st = { activity: { '2026-12-21': 2, '2026-12-22': -2.4, '2026-12-24': -1 }, cuts: { '2026-12-22': 3.4, '2026-12-24': 1 },
    rework: { '2026-12-22': 0.5, '2026-12-23': 4 }, journal: {}, writingDays: [1, 2, 3, 4, 5], pauses: [], trackedSince: '2026-12-01' };
  assert.equal(C.writtenOn(st, '2026-12-22'), 1);
  assert.equal(C.cutOn(st, '2026-12-22'), 3.4);
  assert.equal(C.reworkedOn(st, '2026-12-23'), 4);
  assert.equal(C.workedOn(st, '2026-12-22'), 1.5);
  assert.equal(C.workedOn(st, '2026-12-24'), 0);
  // La semaine : ce qui a été écrit, jamais négatif ; une coupe n'efface pas les pages des autres jours
  assert.equal(C.writtenRange(st, '2026-12-21', '2026-12-27'), 3);
  assert.equal(C.reworkedRange(st, '2026-12-21', '2026-12-27'), 4.5);
  assert.equal(C.sumRange(st.activity, '2026-12-21', '2026-12-27'), -1.4);
  // Avant la mesure (journal ancien, ou correction à la main) : un jour négatif reste négatif
  assert.equal(C.writtenOn({ activity: { '2026-11-02': -1 } }, '2026-11-02'), -1);
  assert.equal(C.writtenRange({ activity: { '2026-11-02': -1 } }, '2026-11-02', '2026-11-08'), 0);
  // Réécrire ou couper, c'est travailler : la journée compte pour la série
  for (const k of ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24']) assert.equal(C.isActiveDay(st, k), true, k);
  assert.equal(C.isActiveDay(st, '2026-12-25'), false);
  assert.equal(C.streak(st, '2026-12-24').count, 4);
  // La vélocité, elle, reste sur ce dont le texte a grandi
  const wk = C.weeklyPages(st, '2026-12-24', 1)[0];
  assert.deepEqual([wk.pages, wk.written, wk.reworked], [-1.4, 3, 4.5]);
  // Le rythme : la précision d'une semaine où l'on a coupé va dans l'infobulle
  assert.ok(V.paceBarsHTML([{ label: 'cette semaine', pages: 2.6, now: true, note: '6 écrites, 3,4 coupées' }], 0).includes('cette semaine : 2,6 p. (6 écrites, 3,4 coupées)'));
}
console.log('core.js : écrit, retravaillé, coupé OK');

// ── Empreintes : écrit, retravaillé, coupé (prints.js) ─────────────────────
{
  const P = await import('../prints.js');
  const O2 = await import('../outline.js');
  // Une empreinte ne dépend ni de la casse, ni des accents, ni de la ponctuation, ni des chiffres
  assert.equal(P.sentencePrint('Le pont suspendu, en 1823, fut « achevé ».'), P.sentencePrint('le pont suspendu en 1824 fut "acheve"'));
  assert.equal(P.sentencePrint('une conti-\nnuité'), P.sentencePrint('une continuité'), 'césure de fin de ligne');
  assert.notEqual(P.sentencePrint('Le pont suspendu'), P.sentencePrint('Le pont suspendus'));
  assert.equal(P.sentencePrint('( ; ) …'), 0, 'ni lettre ni chiffre : pas d\'empreinte');
  assert.notEqual(P.sentencePrint('12 (3) ; 4.'), P.sentencePrint('12 (3) ; 5.'), 'une ligne de chiffres se reconnaît à ses chiffres');
  // Les mots des phrases sont les mots du texte
  const sample = 'Première phrase, assez courte. Deuxième phrase : elle continue ; puis s\'arrête ! Et la troisième ?\nUne ligne de tableau\n12 345';
  const ss = P.sentences(sample);
  assert.equal(ss.reduce((a, x) => a + x[1], 0), O2.countWords(sample));
  assert.equal(ss.length, 7);
  // Longue suite sans ponctuation : redécoupée, et l'insertion d'un mot ne change que le morceau touché
  const words = Array.from({ length: 400 }, (_, i) => 'mot' + (i * 7919 % 1000).toString(36));
  const longA = P.sentences(words.join(' '));
  const longB = P.sentences([...words.slice(0, 200), 'intrus', ...words.slice(200)].join(' '));
  assert.ok(longA.length >= 6 && longA.every(x => x[1] <= 60));
  assert.equal(longA.reduce((a, x) => a + x[1], 0), 400);
  const setA = new Set(longA.map(x => x[0]));
  assert.ok(longB.filter(x => !setA.has(x[0])).length <= 2, 'un mot inséré ne décale pas tout le découpage');

  const doc = paras => { const p = P.printer(); paras.forEach((t, i) => p.add(t, Array.isArray(t) ? 0 : i)); return p.done(); };
  // Un rang écrit en lettres (les chiffres ne comptent pas dans une empreinte) : chaque phrase est unique
  const rank = i => { let t = ''; do { t = String.fromCharCode(97 + (i % 26)) + t; i = Math.floor(i / 26); } while (i > 0); return t; };
  const mk = (n, tag) => Array.from({ length: n }, (_, i) => `Phrase ${tag} numéro ${rank(i)} qui compte dix mots tout rond.`);
  const base = mk(40, 'socle');       // 40 phrases de 10 mots
  const a = doc(base);
  assert.equal(P.printWords(a), 400);
  // Rien n'a changé
  let d = P.comparePrints(a, doc(base));
  assert.deepEqual([d.written, d.reworked, d.cut, d.moved, d.kept], [0, 0, 0, 0, 400]);
  assert.equal(d.similar, 1);
  // Ajout pur
  d = P.comparePrints(a, doc([...base.slice(0, 20), ...mk(6, 'neuve'), ...base.slice(20)]));
  assert.deepEqual([d.written, d.reworked, d.cut, d.moved], [60, 0, 0, 0]);
  // Coupe pure
  d = P.comparePrints(a, doc([...base.slice(0, 10), ...base.slice(15)]));
  assert.deepEqual([d.written, d.reworked, d.cut, d.moved], [0, 0, 50, 0]);
  // Réécriture à longueur égale : rien d'écrit en plus, rien de coupé
  d = P.comparePrints(a, doc([...base.slice(0, 10), ...mk(5, 'refaite'), ...base.slice(15)]));
  assert.deepEqual([d.written, d.reworked, d.cut], [0, 50, 0]);
  // Réécriture qui allonge : la différence est écrite
  d = P.comparePrints(a, doc([...base.slice(0, 10), ...mk(8, 'refaite'), ...base.slice(15)]));
  assert.deepEqual([d.written, d.reworked, d.cut], [30, 50, 0]);
  // Réécriture qui raccourcit : la différence est coupée
  d = P.comparePrints(a, doc([...base.slice(0, 10), ...mk(2, 'refaite'), ...base.slice(15)]));
  assert.deepEqual([d.written, d.reworked, d.cut], [0, 20, 30]);
  // Un passage déplacé n'est ni écrit ni coupé
  d = P.comparePrints(a, doc([...base.slice(5, 30), ...base.slice(0, 5), ...base.slice(30)]));
  assert.deepEqual([d.written, d.reworked, d.cut, d.moved], [0, 0, 0, 50]);
  // Écrire à un endroit et couper à un autre ne se compensent pas
  d = P.comparePrints(a, doc([...base.slice(0, 5), ...mk(4, 'neuve'), ...base.slice(5, 30), ...base.slice(34)]));
  assert.deepEqual([d.written, d.reworked, d.cut], [40, 0, 40]);
  // written - cut = écart du nombre de mots, toujours
  for (const b of [doc([...mk(3, 'x'), ...base.slice(7, 22), ...mk(9, 'y'), ...base.slice(30)]), doc(mk(12, 'tout autre')), doc([])]) {
    d = P.comparePrints(a, b);
    assert.equal(d.written - d.cut, P.printWords(b) - 400);
    assert.equal(d.kept + d.moved + d.written + d.reworked, P.printWords(b));
  }
  // Document sans rapport : presque rien en commun
  assert.ok(P.comparePrints(a, doc(mk(40, 'ailleurs'))).similar < 0.05);
  // Deux passages, sans regarder l'ordre : ce qu'ils ont en commun, vu de chacun
  const like = (x, y) => { const l = P.likeness(P.tally(x), P.tally(y)); return [l.kept, l.from].map(v => Math.round(v * 100) / 100); };
  assert.deepEqual(like(a, doc([...base].reverse())), [1, 1]);
  assert.deepEqual(like(doc(base.slice(0, 20)), a), [1, Math.round((P.printWords(doc(base.slice(0, 20))) / P.printWords(a)) * 100) / 100], 'un chapitre, dans le document entier');
  assert.deepEqual(like(a, doc(mk(40, 'ailleurs'))).map(v => v < 0.05), [true, true]);
  assert.deepEqual(like(doc([]), a), [0, 0]);
  // Phrases identiques répétées (« Voir plus haut. ») : appariées une à une
  d = P.comparePrints(doc(['Voir plus haut.', ...base.slice(0, 3), 'Voir plus haut.']), doc(['Voir plus haut.', ...base.slice(0, 3), 'Voir plus haut.', 'Voir plus haut.']));
  assert.deepEqual([d.written, d.cut, d.moved], [3, 0, 0]);
  // Texte très répétitif (les mêmes phrases d'un paragraphe à l'autre) : réécrire un paragraphe sur trois, sur place,
  // reste « retravaillé », et couper un paragraphe sur quatre reste « coupé »
  const filler = ['Les ponts suspendus sont anciens.', 'Leur histoire reste mal connue.', 'Cette thèse la reprend en détail.', 'Le corpus réunit trois fonds.'];
  const para = k => [filler[k % 4], filler[(k + 1) % 4], filler[(k * 3 + 2) % 4]];
  const rep = Array.from({ length: 60 }, (_, k) => para(k));
  const repA = doc(rep.flat());
  d = P.comparePrints(repA, doc(rep.map((x, k) => (k % 3 ? x : x.map(t => t.split(' ').reverse().join(' ').replace(/[a-zà-ÿ]{3,}/g, w => [...w].reverse().join(''))))).flat()));
  assert.equal(d.written, 0);
  assert.equal(d.cut, 0);
  assert.equal(d.reworked, P.printWords(doc(rep.filter((x, k) => k % 3 === 0).flat())));
  d = P.comparePrints(repA, doc(rep.filter((x, k) => k % 4).flat()));
  assert.deepEqual([d.written, d.reworked, d.cut], [0, 0, P.printWords(doc(rep.filter((x, k) => k % 4 === 0).flat()))]);
  // Un passage déplacé au milieu d'un texte par ailleurs modifié : toujours ni écrit ni coupé
  d = P.comparePrints(a, doc([...base.slice(0, 8), ...mk(2, 'neuve'), ...base.slice(12, 30), ...base.slice(8, 12), ...base.slice(30, 38)]));
  assert.deepEqual([d.written, d.reworked, d.cut, d.moved], [20, 0, 20, 40]);
  // Par partie : ce qui est écrit va à la partie où se trouve le texte ; ce qui est coupé, à celle où il était
  const parted = (list) => { const p = P.printer(); list.forEach(([t, s]) => p.add(t, s)); return p.done(); };
  const pa = parted([...base.slice(0, 10).map(t => [t, 0]), ...base.slice(10, 20).map(t => [t, 1]), ...base.slice(20, 30).map(t => [t, 2])]);
  const pb = parted([...base.slice(0, 10).map(t => [t, 0]), ...mk(3, 'neuve').map(t => [t, 0]), ...base.slice(10, 14).map(t => [t, 1]), ...base.slice(18, 20).map(t => [t, 1]), ...base.slice(20, 30).map(t => [t, 2])]);
  d = P.comparePrints(pa, pb);
  assert.deepEqual(d.parts.get(0), { written: 30, reworked: 0, cut: 0 });
  assert.deepEqual(d.parts.get(1), { written: 0, reworked: 0, cut: 40 });
  assert.equal(d.parts.has(2), false);
  // Mêmes lettres, un mot de moins (« aujourd hui » corrigé en « aujourd'hui ») : un mot coupé, rien de retravaillé
  d = P.comparePrints(doc(['Il pleut aujourd hui sur le pont.', base[0]]), doc(['Il pleut aujourd\'hui sur le pont.', base[0]]));
  assert.deepEqual([d.written, d.reworked, d.cut, d.kept], [0, 0, 1, 16]);
  // On finit d'écrire un paragraphe : à la lecture d'avant, sa dernière phrase n'avait pas de point, et un mot à moitié tapé. Elle a gardé
  // ses mots, la suite est écrite : rien de retravaillé. Il suffit des empreintes de la lecture d'avant, telles qu'elles reviennent de l'appareil
  const begun = parted([[base[0], 0], ['Les ponts suspendus apparaiss', 0], [base[1], 0]]);
  const ended = [[base[0], 0], ['Les ponts suspendus apparaissent en France vers 1820. Marc Seguin en construit un.', 0], [base[1], 0]];
  for (const b of [parted(ended), P.pickPrints(parted(ended), [-1, 0]), P.joinPrints(P.pickPrints(parted(ended), [-1, 0]), parted([]))]) {
    d = P.comparePrints(structuredClone(begun), b);
    assert.deepEqual([d.written, d.reworked, d.cut, d.kept], [9, 0, 0, 24]);
    assert.deepEqual(d.parts.get(0), { written: 9, reworked: 0, cut: 0 });
  }
  // Reprise en son milieu, elle est bien retravaillée ; et ses lettres ne se gardent pas avec les empreintes
  d = P.comparePrints(begun, parted([ended[0], ['Les grands ponts suspendus apparaissent en France.', 0], ended[2]]));
  assert.deepEqual([d.written, d.reworked, d.cut], [3, 4, 0]);
  assert.deepEqual(Object.keys(structuredClone(begun)), ['h', 'w', 'seg']);
  assert.equal(P.comparePrints(begun, parted(ended)).mended, 0);
  // Des fautes corrigées un peu partout : chaque phrase reprise a autant de mots qu'avant, à un près. Le compte est le même, on sait le dire
  d = P.comparePrints(a, doc(base.map((t, i) => (i % 3 ? t : i % 2 ? t.replace('compte', 'comte') : t.replace('dix ', '')))));
  assert.deepEqual([d.written, d.reworked, d.cut, d.mended], [0, 133, 7, 133]);
  // Un passage récrit, plus long ou en plus de phrases, n'en est pas
  d = P.comparePrints(a, doc([...base.slice(0, 10), 'Un tout autre passage, bien plus long que celui qu\'il remplace dans ce chapitre.', ...base.slice(11)]));
  assert.deepEqual([d.written, d.reworked, d.mended], [4, 10, 0]);
  d = P.comparePrints(a, doc([...base.slice(0, 10), ...mk(8, 'refaite'), ...base.slice(15)]));
  assert.deepEqual([d.written, d.reworked, d.mended], [30, 50, 0]);
  // Identifiant d'un jeu d'empreintes : stable, sensible au contenu
  assert.equal(P.printsId(a), P.printsId(doc(base)));
  assert.notEqual(P.printsId(a), P.printsId(doc(base.slice(1))));
  // Une signature par partie : elle ne change que si le texte de cette partie change, où qu'elle soit dans le document
  const ids = (list) => P.partIds(parted(list));
  const three = [...base.slice(0, 5).map(t => [t, 0]), ...base.slice(5, 9).map(t => [t, 1]), ...base.slice(9, 12).map(t => [t, 2])];
  const one = ids(three);
  assert.deepEqual([...one.keys()], [0, 1, 2]);
  assert.deepEqual([...ids([...three.slice(5, 9), ...three.slice(0, 5), ...three.slice(9)])].sort((x, y) => x[0] - y[0]), [...one], 'deux parties échangées');
  const two = ids(three.map(([t, s], i) => [i === 6 ? 'Une phrase tout à fait neuve ici.' : t, s]));
  assert.deepEqual([0, 1, 2].map(s => two.get(s) === one.get(s)), [true, false, true]);
  // Ce qui est suivi et ce qui est laissé de côté, mis bout à bout : le document entier, chaque phrase avec sa partie
  const kept = P.pickPrints(parted(three), [-1, 0, -1, 2]), rest = P.pickPrints(parted(three), [-1, -1, 1, -1]);
  const all = P.joinPrints(kept, rest);
  assert.deepEqual([P.printWords(kept) + P.printWords(rest), all.h.length], [P.printWords(parted(three)), 12]);
  assert.deepEqual([...P.partIds(all)].sort((x, y) => x[0] - y[0]), [...one]);
  assert.deepEqual([P.joinPrints(kept, P.pickPrints(kept, [-1, -1, -1, -1])).h, [...P.partIds(P.printer().done())]], [kept.h, []]);
  // Deux titres fusionnés : leurs phrases changent de partie
  const mv = P.printer(); mv.add(base[0], 0); mv.add(base[1], 1); mv.add(base[2], 1); mv.move(1, 0);
  assert.deepEqual([...mv.done().seg], [0, 0, 0]);
  // Vitesse : une thèse de 400 pages (180 000 mots)
  const big = mk(18000, 'longue');
  const t0 = Date.now();
  const A = doc(big);
  const B = doc([...big.slice(0, 9000), ...mk(300, 'ajout'), ...big.slice(9000, 17000)]);
  d = P.comparePrints(A, B);
  assert.deepEqual([d.written, d.reworked, d.cut], [3000, 0, 10000]);
  assert.ok(Date.now() - t0 < 3000, 'comparaison rapide');
}
console.log('prints.js : empreintes OK');

// ── Suivi en direct d'un document en ligne (live.js) ───────────────────────
{
  const L = await import('../live.js');
  const { LIVE } = L;
  const S = ['Les ponts suspendus apparaissent en France vers 1820.', 'Marc Seguin en construit un à Tournon.', 'La rupture d\'Angers marque les esprits.',
    'Les ingénieurs hésitent entre le fer et la pierre.', 'Cette thèse reprend le dossier.'];
  const words = t => (t.match(/\S+/g) || []).length;
  const sig = t => `${t.length}.${t.split('').reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7)}`;
  const doc = list => list.join('\n');
  const T0 = Date.UTC(2026, 11, 23, 9, 0, 0);
  const read = (w, at, list) => L.feed(w, { at, text: doc(list), sig: sig(doc(list)) });

  // Le document n'a pas changé depuis la dernière relecture complète : rien à faire, une lecture toutes les trois minutes
  let text = doc(S.slice(0, 3));
  let w = L.createWatch({ at: T0, text, sig: sig(text), syncedSig: sig(text), wpp: 300 });
  assert.equal(w.words, words(text));
  assert.equal(L.needsSync(w, T0), false);
  assert.equal(L.isLive(w, T0), false);
  // Sans séance : une lecture par minute pendant la demi-heure qui suit l'ouverture, puis toutes les trois minutes
  assert.equal(L.delayFor(w, { at: T0 }), LIVE.SLOW);
  assert.equal(L.isDue(w, { at: T0 + LIVE.SLOW - 1 }), false);
  assert.equal(L.isDue(w, { at: T0 + LIVE.SLOW }), true);
  assert.equal(L.delayFor(w, { at: T0 + LIVE.FRESH + 1 }), LIVE.REST);
  L.touch(w, T0 + LIVE.FRESH + 2);                                 // on revient sur le Journal
  assert.equal(L.delayFor(w, { at: T0 + LIVE.FRESH + 3 }), LIVE.SLOW);
  L.touch(w, T0);
  // Il a changé pendant que le Journal était fermé : à relire en entier tout de suite
  assert.equal(L.needsSync(L.createWatch({ at: T0, text, sig: sig(text), syncedSig: 'autre' }), T0), true);
  // Une relecture complète tentée sans succès (plan à vérifier, lecture en échec) n'est pas retentée avant trois minutes
  {
    const x = L.createWatch({ at: T0, text, sig: sig(text), syncedSig: 'autre' });
    L.markTried(x, T0);
    assert.equal(L.needsSync(x, T0 + 60000), false);
    assert.equal(L.needsSync(x, T0 + LIVE.REST), true);
    L.feed(x, { at: T0 + 70000, text: text + '\nUne phrase de plus arrive.', sig: 'neuf' });
    assert.equal(L.needsSync(x, T0 + 70000 + LIVE.SETTLE), true, 'le texte a changé : on peut relire');
  }
  // « Je m'y mets » : relectures rapprochées en attendant les premiers mots, ralenties si l'onglet est caché
  L.arm(w, T0);
  assert.equal(L.delayFor(w, { at: T0 + 1000 }), LIVE.FAST);
  assert.equal(L.delayFor(w, { at: T0 + 1000, visible: false }), LIVE.HIDDEN);
  assert.equal(L.delayFor(w, { at: T0 + 1000, saver: true }), LIVE.SLOW);
  assert.equal(L.delayFor(w, { at: T0 + LIVE.ARMED + 1 }), LIVE.SLOW);
  assert.equal(L.delayFor(w, { at: T0 + LIVE.ARMED + LIVE.FRESH + 1 }), LIVE.REST);

  // Même texte : rien
  assert.deepEqual(read(w, T0 + 10000, S.slice(0, 3)), { changed: false, closed: null });
  assert.equal(L.sessionStats(w, T0 + 10000), null);
  // Une phrase de plus : la séance commence (à la lecture précédente), le moment d'écriture aussi
  assert.equal(read(w, T0 + 20000, S.slice(0, 4)).changed, true);
  let st = L.sessionStats(w, T0 + 20000);
  assert.deepEqual([st.written, st.reworked, st.cut, st.seconds], [words(S[3]), 0, 0, 10]);
  assert.equal(st.startedAt, T0 + 10000);
  assert.equal(L.isLive(w, T0 + 20000), true);
  assert.equal(L.pendingPages(w), Math.round((words(S[3]) / 300) * 100) / 100);
  assert.equal(L.delayFor(w, { at: T0 + 21000 }), LIVE.FAST);
  // On continue : le même moment d'écriture s'allonge
  read(w, T0 + 30000, S);
  st = L.sessionStats(w, T0 + 30000);
  assert.deepEqual([st.written, st.seconds, st.spans.length], [words(S[3]) + words(S[4]), 20, 1]);
  // Relecture complète : pas tout de suite (on écrit encore), mais dès qu'on a posé le stylo
  assert.equal(L.needsSync(w, T0 + 31000), false);
  assert.equal(L.needsSync(w, T0 + 30000 + LIVE.SETTLE), true);
  L.markSynced(w, w.sig, T0 + 30000 + LIVE.SETTLE);
  assert.equal(L.needsSync(w, T0 + 30000 + LIVE.SETTLE + 1), false);
  assert.equal(L.pendingPages(w), 0);
  assert.equal(L.sessionStats(w, T0 + 80000).written, words(S[3]) + words(S[4]), 'la séance, elle, garde son total');
  // Réécrire une phrase, en couper une autre. La relecture complète a fait un point d'étape : ce qu'on avait écrit
  // avant elle reste écrit, et ce qu'on en retire ensuite est coupé (comme au journal).
  const S2 = [S[0], 'Marc Seguin en lance un premier à Tournon.', S[2], S[3]];
  read(w, T0 + 90000, S2);
  st = L.sessionStats(w, T0 + 90000);
  assert.equal(st.reworked, Math.min(words(S[1]), words(S2[1])));
  assert.equal(st.written, words(S[3]) + words(S[4]) + Math.max(0, words(S2[1]) - words(S[1])));
  assert.equal(st.cut, words(S[4]));
  // Ce qui n'est pas encore au journal : la phrase retirée depuis la dernière relecture complète
  assert.deepEqual([w.pending.written, w.pending.cut], [Math.max(0, words(S2[1]) - words(S[1])), words(S[4])]);
  // Entre deux points d'étape, ce qu'on écrit puis efface aussitôt ne laisse pas de trace
  read(w, T0 + 100000, [...S2, 'Une phrase de trop que je vais effacer tout de suite.']);
  read(w, T0 + 110000, S2);
  assert.equal(L.sessionStats(w, T0 + 110000).written, st.written);

  // Couper un passage, puis le remettre ailleurs après une relecture complète : ni écrit, ni coupé
  {
    const P = ['Premier paragraphe de la thèse sur les ponts.', 'Deuxième paragraphe, que je vais déplacer plus loin.', 'Troisième paragraphe du même chapitre.', 'Quatrième paragraphe, pour finir.'];
    const t0 = doc(P);
    const x = L.createWatch({ at: T0, text: t0, sig: sig(t0), syncedSig: sig(t0) });
    read(x, T0 + 10000, [P[0], P[2], P[3]]);                         // coupé
    assert.deepEqual([L.sessionStats(x, T0 + 10000).written, L.sessionStats(x, T0 + 10000).cut], [0, words(P[1])]);
    L.markSynced(x, x.sig, T0 + 60000);                              // relecture complète entre les deux gestes
    read(x, T0 + 200000, [P[0], P[2], P[3], P[1]]);                  // collé plus loin
    const m = L.sessionStats(x, T0 + 200000);
    assert.deepEqual([m.written, m.reworked, m.cut], [0, 0, 0], 'un déplacement en deux temps ne laisse rien');
    assert.equal(L.pendingPages(x), 0, 'rien de neuf pour l\'objectif du jour');
    L.markSynced(x, x.sig, T0 + 260000);
    read(x, T0 + 400000, [P[0], P[2], P[3], P[1], 'Et une phrase réellement nouvelle.']);
    assert.equal(L.sessionStats(x, T0 + 400000).written, 5);
    // Le lendemain, le registre des coupes repart de zéro : un texte coupé la veille et recollé est écrit ce jour-là
    const y = L.createWatch({ at: T0, text: t0, sig: sig(t0), syncedSig: sig(t0) });
    read(y, T0 + 10000, [P[0], P[2], P[3]]);
    L.markSynced(y, y.sig, T0 + 60000);
    read(y, T0 + 86400000 + 10000, [P[0], P[2], P[3], P[1]]);
    assert.equal(y.pending.written, words(P[1]));
  }

  // Écriture continue, sans jamais s'arrêter quarante secondes : relecture complète de temps en temps
  text = doc(S.slice(0, 1));
  w = L.createWatch({ at: T0, text, sig: sig(text), syncedSig: sig(text) });
  let list = S.slice(0, 1);
  let t = T0;
  for (let i = 0; t - T0 < LIVE.SYNC_GAP + 20000; i++) {
    t += 10000;
    list = [...list, `Phrase ajoutée numéro ${'abcdefghijklmnopqrstuvwxyz'[i % 26]}${'abcdefghijklmnopqrstuvwxyz'[Math.floor(i / 26)]} dans la séance.`];
    read(w, t, list);
    if (t - T0 < LIVE.SYNC_GAP) assert.equal(L.needsSync(w, t), false, `pas avant ${LIVE.SYNC_GAP / 60000} min`);
  }
  assert.equal(L.needsSync(w, t), true);
  st = L.sessionStats(w, t);
  assert.equal(st.seconds, Math.round((t - T0) / 1000));
  assert.ok(st.wpm > 0);

  // Le rythme des relectures retombe quand on s'arrête ; la séance se clôt au bout de vingt minutes
  const last = w.session.lastChangeAt;
  assert.equal(L.delayFor(w, { at: last + LIVE.HOT + 1 }), LIVE.CALM);
  assert.equal(L.delayFor(w, { at: last + LIVE.WARM + 1 }), LIVE.SLOW);
  assert.equal(L.delayFor(w, { at: last + LIVE.END + 1 }), LIVE.SLOW, 'séance finie : on guette encore une demi-heure');
  const total = st.written;
  const end = read(w, last + LIVE.END + 5000, list);
  assert.equal(end.changed, false);
  assert.equal(end.closed.written, total);
  assert.equal(end.closed.endedAt, last);
  assert.equal(w.session, null);
  assert.equal(w.ended.written, total);
  // Deux moments d'écriture séparés par plus de cinq minutes ne se rejoignent pas
  text = doc(S.slice(0, 1));
  w = L.createWatch({ at: T0, text, sig: sig(text), syncedSig: sig(text) });
  read(w, T0 + 10000, S.slice(0, 2));
  for (let k = 2; k <= 13; k++) read(w, T0 + k * 30000, S.slice(0, 2));       // six minutes de relectures sans changement
  read(w, T0 + 14 * 30000, S.slice(0, 3));
  st = L.sessionStats(w, T0 + 14 * 30000);
  assert.deepEqual(st.spans, [[T0, T0 + 10000], [T0 + 13 * 30000, T0 + 14 * 30000]]);
  assert.equal(st.seconds, 40);
  // Une lecture en échec : on espace (20 s, 40 s… jusqu'à cinq minutes), puis tout repart à la première réussite
  L.failed(w, T0 + 500000);
  assert.equal(L.delayFor(w, { at: T0 + 500000 }), 20000);
  L.failed(w, T0 + 520000);
  assert.equal(L.delayFor(w, { at: T0 + 520000 }), 40000);
  for (let k = 0; k < 10; k++) L.failed(w, T0 + 600000);
  assert.equal(L.delayFor(w, { at: T0 + 600000 }), LIVE.BACKOFF_MAX);
  read(w, T0 + 900000, S.slice(0, 3));
  assert.equal(w.fails, 0);

  // Un long document est relu moins souvent (le débit reste modeste), un service lent aussi
  {
    const x = L.createWatch({ at: T0, text, sig: sig(text), syncedSig: sig(text) });
    assert.equal(L.fastDelay(x), LIVE.FAST);
    x.words = 60000;
    assert.equal(L.fastDelay(x), 20000);
    x.words = 400000;
    assert.equal(L.fastDelay(x), LIVE.FAST_MAX);
    x.words = 2000;
    L.feed(x, { at: T0 + 10000, text, sig: sig(text), ms: 6000 });      // une lecture qui a pris six secondes
    assert.equal(L.fastDelay(x), 24000);
    x.cost = 0;
    // En arrière-plan, un document lourd (20 Mo à chaque relecture complète) n'est pas relu toutes les deux minutes
    L.feed(x, { at: T0 + 20000, text: text + '\nUne phrase de plus arrive ici.', sig: 'a' });
    L.noteSyncCost(x, { ms: 4000, bytes: 20e6 });
    assert.equal(x.syncGap, 20e6 * LIVE.SYNC_MS_PER_BYTE);
    x.triedAt = T0 + 20000;                                             // relecture complète tentée à l'instant
    const later = T0 + 20000 + LIVE.SYNC_MIN + LIVE.SETTLE;
    assert.equal(L.needsSync(x, later, { visible: false }), false, 'en arrière-plan : on attend');
    assert.equal(L.needsSync(x, later, { visible: true }), true, 'au retour sur le Journal : tout de suite');
    assert.equal(L.needsSync(x, T0 + 20000 + x.syncGap, { visible: false }), true);
    L.noteSyncCost(x, { ms: 10 * 60000, bytes: 0 });
    assert.equal(x.syncGap, LIVE.SYNC_GAP_MAX, 'jamais plus de trente minutes');
    // Jamais deux relectures complètes coup sur coup
    const y = L.createWatch({ at: T0, text, sig: sig(text), syncedSig: sig(text) });
    L.feed(y, { at: T0 + 10000, text: text + '\nUne première phrase en plus.', sig: 'b' });
    L.markSynced(y, 'b', T0 + 60000);
    L.feed(y, { at: T0 + 70000, text: text + '\nUne première phrase en plus.\nPuis une seconde.', sig: 'c' });
    assert.equal(L.needsSync(y, T0 + 70000 + LIVE.SETTLE), false, 'moins d\'une minute et demie après la précédente');
    assert.equal(L.needsSync(y, T0 + 60000 + LIVE.SYNC_MIN), true);
    assert.equal(y.pending.written, 3, 'ce qui n\'est pas encore au journal : la seconde phrase');
    // Un autre appareil a porté au journal un texte que celui-ci n'a pas vu passer : on repart du texte actuel
    L.accountSynced(y, 'z', T0 + 200000);
    assert.deepEqual([y.syncedSig, y.pending.written, y.syncedAt], ['z', 0, T0 + 200000]);
    assert.equal(L.needsSync(y, T0 + 200000 + LIVE.SYNC_MIN), true, 'le texte d\'ici diffère encore : à relire');
    L.accountSynced(y, 'c', T0 + 300000);                               // … puis exactement le texte d'ici
    assert.equal(L.needsSync(y, T0 + 900000), false);
    L.accountSynced(y, 'c', T0 + 400000);
    assert.equal(y.syncedAt, T0 + 300000, 'rien de neuf : rien ne bouge');
    // De quand date le texte : le dernier changement vu, y compris avant de fermer le Journal
    assert.equal(y.changedAt, T0 + 70000);
    const seen = { sig: sig(text), at: T0 - 3600000 };
    assert.equal(L.createWatch({ at: T0, text, sig: sig(text), syncedSig: 'x', seen }).changedAt, T0 - 3600000);
    assert.equal(L.createWatch({ at: T0, text, sig: sig(text), syncedSig: 'x', seen: { sig: 'autre', at: T0 - 5 } }).changedAt, 0, 'le texte a changé depuis : on ne sait plus');
    assert.equal(L.createWatch({ at: T0, text, sig: sig(text), syncedSig: 'x', seen: { sig: sig(text), at: T0 + 5 } }).changedAt, 0, 'une date à venir ne compte pas');
  }
  // Le soir, et autour de minuit : ce qui attend encore d'être compté va au jour qui en a vu la plus grande part
  {
    const on = (d, h, m, sec = 0) => new Date(2026, 11, d, h, m, sec).getTime();
    const day = x => new Date(L.pendingDate(x)).getDate();
    const az = 'abcdefghijklmnopqrstuvwxyz';
    let list;
    const open = at => { list = [S[0]]; return L.createWatch({ at, text: S[0], sig: sig(S[0]), syncedSig: sig(S[0]) }); };
    const type = (n = 1) => { for (let k = 0; k < n; k++) list.push(`Phrase du soir numéro ${az[list.length % 26]}${az[Math.floor(list.length / 26)]} écrite sans lever la plume.`); };
    const write = (x, at) => { type(); return read(x, at, list); };
    // On écrit sans s'arrêter, Journal ouvert : dès la première lecture du 16, le document se relit et ce qui attendait va au 15
    let x = open(on(15, 23, 57));
    let at = on(15, 23, 57, 10);
    for (; at < on(16, 0, 0); at += 10000) { write(x, at); assert.equal(L.needsSync(x, at), false, 'écriture continue : pas avant cinq minutes'); }
    const eve = x.pending.written;
    write(x, at = on(16, 0, 0, 5));
    assert.equal(L.needsSync(x, at), true, 'un autre jour commence : sans attendre');
    assert.equal(day(x), 15);
    // La lecture échoue : on n'insiste pas toutes les dix secondes, et le jour suit la plus grande part
    L.markTried(x, at);
    write(x, at += 10000);
    assert.deepEqual([L.needsSync(x, at), day(x)], [false, 15]);
    while (x.pending.written <= 2 * eve) write(x, at += 10000);
    assert.equal(day(x), 16, 'le nouveau jour en a écrit davantage');
    L.markSynced(x, x.sig, at);
    write(x, at += 10000);
    assert.deepEqual([L.needsSync(x, at), day(x)], [false, 16], 'ce qui suit est du 16');

    // Le dernier mot à 22 h 30, et l'ordinateur refermé avant la lecture suivante. Le lendemain à 8 h, rien ne dit qu'on écrive
    x = open(on(15, 22, 29));
    for (const s of [30, 40, 50]) write(x, on(15, 22, 29, s));
    const seen = L.seenOf(x), evening = list.slice();
    const wake = (w, d, n) => { list = evening.slice(); type(n); return read(w, on(d, 8, 0), list); };
    let r = wake(x, 16, 1);
    assert.deepEqual([r.changed, r.closed.written, x.session], [true, 3 * words(list[1]), null], 'la séance du soir se clôt, aucune ne commence');
    assert.equal(L.needsSync(x, on(16, 8, 0)), false, 'un autre appareil les a peut-être comptées : le temps que le compte arrive');
    assert.deepEqual([L.needsSync(x, on(16, 8, 0) + LIVE.SETTLE, { visible: false }), day(x)], [true, 15]);
    L.accountSynced(x, x.sig, on(16, 8, 0, 3));
    assert.deepEqual([L.needsSync(x, on(16, 8, 5)), L.pendingPages(x)], [false, 0], 'c\'était le cas : rien à compter');
    x = open(on(15, 22, 29));
    for (const s of [30, 40, 50]) write(x, on(15, 22, 29, s));
    r = wake(x, 16, 4);
    assert.equal(day(x), 16, 'le plus gros est venu après : on ne sait pas quand, ce sera aujourd\'hui');
    // La page, elle, a été fermée : ce que l'appareil a retenu du soir dit la même chose, même trois jours après
    const again = (d, n, more) => { list = evening.slice(); type(n); const t = doc(list); return L.createWatch({ at: on(d, 8, 0), text: t, sig: sig(t), syncedSig: sig(S[0]), seen, ...more }); };
    assert.equal(day(again(16, 1)), 15);
    assert.equal(day(again(18, 1)), 15);
    assert.equal(L.pendingDate(again(16, 4)), 0, 'le plus gros est venu après');
    assert.equal(L.pendingDate(again(16, 1, { syncedSig: 'autre' })), 0, 'comptées depuis par un autre appareil');
    assert.equal(L.pendingDate(again(16, 1, { seen: { sig: seen.sig, at: seen.at } })), 0, 'retenu par une version d\'avant');
  }

  // Le temps d'écriture d'une journée : des moments qui se fondent, sans jamais compter double
  let day = L.timeAdd([], 32400, 33000);                       // 9 h 00 à 9 h 10
  day = L.timeAdd(day, 32900, 33600);                          // chevauche : 9 h 00 à 9 h 20
  assert.deepEqual(day, [32400, 33600]);
  day = L.timeAdd(day, 50400, 51000);                          // l'après-midi
  assert.deepEqual(day, [32400, 33600, 50400, 51000]);
  assert.deepEqual(L.timeAdd(day, 32500, 33000), day, 'le même moment, vu par un autre appareil');
  assert.equal(L.timeTotal(day), 1800);
  assert.deepEqual(L.timeAdd([50400, 51000, 32400, 'x', 10, 5, 3600, 7200], 110000, 119999), [3600, 7200, 50400, 51000], 'liste abîmée : ce qui est lisible, remis en ordre');
  assert.deepEqual(L.timeAdd([84600, 86400], 86400, 119999), [84600, 108000], 'une soirée peut déborder après minuit, jusqu\'à six heures');
  assert.deepEqual(L.timeAdd(null, 10, 10), []);
  // ── Parties hors suivi : la bibliographie ne compte pas, la fin du dernier chapitre si
  {
    const P = await import('../prints.js');
    const body = Array.from({ length: 24 }, (_, i) => `Phrase numéro ${i} du chapitre, avec assez de lettres pour être unique ${'abcdefghijklmnopqrstuvwxyz'[i]}xq.`);
    const bib = Array.from({ length: 14 }, (_, i) => `Auteur${'abcdefghijklmnopqrstuvwxyz'[i]}zz, Un titre de livre ${'abcdefghijklmnopqrstuvwxyz'[i]}kk, Paris, 19${10 + i}`);
    const front = ['Université de Quelque Part', 'Thèse de doctorat en histoire', 'Remerciements à toutes et à tous', 'Résumé en quelques lignes du travail', 'Mots clés ponts fer pierre', 'Table des illustrations',
      ...Array.from({ length: 8 }, (_, i) => `Figure ${i} légende de l'illustration ${'abcdefgh'[i]}ff`)];
    const page = (b, bb, f = front) => [...f, 'Chapitre un', ...b, 'Bibliographie', ...bb];
    // Ce que la relecture complète a lu des parties suivies (le chapitre et son titre), comme le fait app.js
    const trackedOf = b => { const pr = P.printer(); pr.add(['Chapitre un', ...b].join('\n'), 0); const d = pr.done(); return { id: P.printsId(d), h: d.h, words: P.printWords(d) }; };
    const open = (b, bb) => { const t = doc(page(b, bb)); return L.createWatch({ at: T0, text: t, sig: sig(t), syncedSig: sig(t), wpp: 300, tracked: trackedOf(b) }); };

    // Une référence ajoutée au milieu de la bibliographie : rien d'écrit, rien pour l'objectif du jour
    let x = open(body, bib);
    assert.equal(x.scoped, true);
    const ref = 'Nouveauteur, Un ouvrage ajouté ce soir, Lyon, 1987';
    read(x, T0 + 10000, page(body, [...bib.slice(0, 7), ref, ...bib.slice(7)]));
    assert.deepEqual([L.sessionStats(x, T0 + 10000).written, L.pendingPages(x)], [0, 0], 'la bibliographie est hors suivi');
    // … et une référence retirée n'est pas « coupée »
    read(x, T0 + 20000, page(body, [...bib.slice(0, 9), ...bib.slice(10)]));
    assert.equal(L.sessionStats(x, T0 + 20000).cut, 0);
    // Tout près du texte suivi (les premières références, juste après le titre), le doute profite au compteur
    read(x, T0 + 30000, page(body, [bib[0], ref, ...bib.slice(1)]));
    assert.equal(L.sessionStats(x, T0 + 30000).written, words(ref));
    // Dans le chapitre, tout compte : au milieu, comme à la toute fin (juste avant la bibliographie)
    const mid = 'Une phrase écrite au beau milieu du chapitre ce soir.';
    const end = 'Et une dernière phrase pour conclure le chapitre.';
    x = open(body, bib);
    read(x, T0 + 10000, page([...body.slice(0, 12), mid, ...body.slice(12), end], bib));
    assert.equal(L.sessionStats(x, T0 + 10000).written, words(mid) + words(end));
    // Une longue séance à la fin du chapitre : la trentième phrase compte comme la première
    const run = Array.from({ length: 30 }, (_, i) => `Phrase toute neuve numéro ${i} écrite pendant la séance ${'abcdefghijklmnopqrstuvwxyzabcd'[i]}w.`);
    x = open(body, bib);
    read(x, T0 + 10000, page([...body, ...run], bib));
    assert.equal(L.sessionStats(x, T0 + 10000).written, run.reduce((a, t) => a + words(t), 0));
    // Les pages liminaires : hors suivi elles aussi (rien de suivi avant elles)
    x = open(body, bib);
    read(x, T0 + 10000, page(body, bib, [...front.slice(0, 3), 'Un grand merci de plus à ma directrice de thèse.', ...front.slice(3)]));
    assert.equal(L.sessionStats(x, T0 + 10000).written, 0);
    // Après un tableau que l'export restitue autrement (phrases inconnues, mais entourées de texte suivi) : ça compte
    const table = Array.from({ length: 9 }, (_, i) => `Cellule ${i} du tableau rendue autrement ${'abcdefghi'[i]}tt`);
    const withTable = [...body.slice(0, 10), ...table, ...body.slice(10)];
    {
      const t = doc(page(withTable, bib));
      x = L.createWatch({ at: T0, text: t, sig: sig(t), syncedSig: sig(t), wpp: 300, tracked: trackedOf(body) });
      assert.equal(x.scoped, true, 'neuf dixièmes des mots suivis retrouvés');
      read(x, T0 + 10000, page([...body.slice(0, 10), ...table, mid, ...body.slice(10)], bib));
      assert.equal(L.sessionStats(x, T0 + 10000).written, words(mid));
    }
    // On ne retrouve pas les parties suivies dans le texte (autre appareil, export très différent) : tout compte, comme avant
    {
      const t = doc(page(body, bib));
      x = L.createWatch({ at: T0, text: t, sig: sig(t), syncedSig: sig(t), wpp: 300, tracked: trackedOf(run) });
      assert.equal(x.scoped, false);
      read(x, T0 + 10000, page(body, [...bib.slice(0, 7), ref, ...bib.slice(7)]));
      assert.equal(L.sessionStats(x, T0 + 10000).written, words(ref));
      x = L.createWatch({ at: T0, text: t, sig: sig(t), syncedSig: sig(t), wpp: 300 });
      assert.equal(x.scoped, false);
    }
    // À la relecture complète, la séance prend les chiffres du journal (les mots des parties suivies), et le repérage suit
    x = open(body, bib);
    read(x, T0 + 10000, page([...body, mid], [...bib, ref]));
    assert.equal(L.sessionStats(x, T0 + 10000).written, words(mid), 'la référence ajoutée en fin de bibliographie ne compte pas');
    // (le journal compte les mots à sa façon : un de plus ici, pour l'exemple)
    L.markSynced(x, x.sig, T0 + 60000, { written: words(mid) + 1, reworked: 0, cut: 0, back: 0 });
    assert.equal(x.scoped, false, 'à confirmer pour le nouveau texte');
    L.setTracked(x, trackedOf([...body, mid]));
    assert.equal(x.scoped, true);
    assert.deepEqual([L.sessionStats(x, T0 + 60000).written, L.pendingPages(x)], [words(mid) + 1, 0]);
    read(x, T0 + 70000, page([...body, mid, end], [...bib, ref]));
    assert.equal(L.sessionStats(x, T0 + 70000).written, words(mid) + 1 + words(end));
  }

  // ── L'export de Google : commentaires et appels de note ne sont pas du texte
  {
    const plain = 'Les ponts suspendus apparaissent vers 1820. Marc Seguin en construit un à Tournon.\nLa suite du chapitre.';
    const noted = 'Les ponts suspendus[a] apparaissent vers 1820.[1] Marc Seguin en construit un à Tournon.[b]\nLa suite du chapitre.\n[a]Vérifier la date avec les archives.\n[b]Très bien.';
    const a = L.textPrints(plain);
    const b = L.textPrints(noted);
    assert.deepEqual([...b.h], [...a.h], 'un commentaire posé sur une phrase ne la change pas');
    assert.deepEqual([...b.w], [...a.w]);
    assert.equal(L.textPrints('[12] Voir Dupont, 2010.').h.length, 1, 'le texte d\'une note de bas de page reste du texte');
  }
  // Ce qu'il reste pour l'objectif du jour, en mots : arrondi à la dizaine, jamais négatif
  assert.equal(L.wordsToGoal(2, 0.5, 300), 450);
  assert.equal(L.wordsToGoal(2, 1.99, 300), 10, 'tout près du but : au moins dix mots');
  assert.equal(L.wordsToGoal(2, 2, 300), 0, 'objectif atteint');
  assert.equal(L.wordsToGoal(2, 3.4, 300), 0);
  assert.equal(L.wordsToGoal(0, 0, 300), 0, 'pas d\'objectif');
  assert.equal(L.wordsToGoal(1.5, 0, 0), 0, 'mots par page inconnus');
  assert.equal(L.wordsToGoal(1.2, undefined, 287), 340);
}
console.log('live.js : suivi en direct OK');

// ── Le type d'écrit : mots, activités, modèles (work.js) ──────────────────────────────────────────
{
  const Wk = await import('../work.js');
  const C = await import('../core.js');

  assert.deepEqual(Wk.WORK_TYPES, ['these', 'memoire', 'rapport', 'livre', 'autre']);
  // Sans choix (compte d'avant la 6.0) : les mots de la thèse, exactement ceux d'avant
  for (const t of ['', undefined, null, 'roman', 42]) assert.equal(Wk.workOf(t), 'these');
  const th = Wk.wordsFor('');
  assert.equal(th.my, 'Ma thèse');
  assert.equal(th.dl.date, 'date de dépôt');
  assert.equal(th.reader.sentLabel, 'Chez la direction');
  assert.equal(th.reader.sendPages, 'Envoyer mes pages à ma direction');
  // Chaque type a tous les mots, et aucun mot de thèse là où il n'a rien à faire
  const keys = Object.keys(th);
  for (const t of Wk.WORK_TYPES) {
    const w = Wk.wordsFor(t);
    assert.deepEqual(Object.keys(w), keys, `mêmes clés pour ${t}`);
    for (const k of keys) assert.ok(w[k] && (typeof w[k] === 'string' || typeof w[k] === 'object'), `${t}.${k} renseigné`);
    for (const part of [w.dl, w.reader]) for (const [k, v] of Object.entries(part)) assert.ok(typeof v === 'string' && v.length > 2, `${t} ${k}`);
    if (t !== 'these') {
      const all = JSON.stringify(w);
      assert.ok(!/th[èe]se|doctora|soutenance de thèse|CSI/i.test(all.replace(/"type":"\w+"/, '')), `pas de mot de thèse pour ${t} : ${all.match(/.{0,30}(th[èe]se|doctora|CSI).{0,20}/i)}`);
    }
  }
  assert.equal(Wk.wordsFor('memoire').dl.n, 'rendu');
  assert.equal(Wk.wordsFor('rapport').reader.my, 'mon tuteur ou ma tutrice');
  assert.equal(Wk.wordsFor('livre').dl.the, 'l\'échéance');
  assert.equal(Wk.wordsFor('livre').report, 'Pour qui vous relit');

  // Activités : la thèse garde sa liste, à l'identique ; les autres ont la leur, sans genre inconnu de core.js
  assert.deepEqual(Wk.kindChoices('these', C.ENTRY_KINDS).map(x => x[1]),
    ['Terrain', 'Lectures', 'Analyse, données', 'Colloque, séminaire', 'Formation', 'Article, publication', 'Enseignement', 'Point avec ma direction', 'Administratif']);
  for (const t of Wk.WORK_TYPES) {
    const list = Wk.kindChoices(t, C.ENTRY_KINDS);
    assert.ok(list.length >= 6, `${t} : au moins six activités`);
    for (const [k, label] of list) {
      assert.ok(Object.prototype.hasOwnProperty.call(C.ENTRY_KINDS, k) && k !== 'joker', `${t} : genre ${k} connu`);
      assert.equal(C.entryKind({ k }), k, 'le genre survit à la lecture du journal');
      assert.ok(label, 'un nom');
    }
    const pauses = Wk.pauseChoices(t, C.PAUSE_KINDS);
    assert.ok(pauses.length >= 4 && pauses.every(([k]) => C.isPauseKind(k)), `${t} : périodes connues`);
    assert.deepEqual([pauses[0][0], pauses[pauses.length - 1][0]], ['conges', 'autre'], 'les congés sont choisis d\'avance');
  }
  assert.equal(Wk.kindLabel('rapport', 'direction', C.ENTRY_KINDS), 'Point avec mon tuteur ou ma tutrice');
  assert.equal(Wk.kindLabel('livre', 'direction', C.ENTRY_KINDS), 'Retours de lecture');
  assert.equal(Wk.kindLabel('livre', 'colloque', C.ENTRY_KINDS), 'Colloque, séminaire', 'une activité notée avant de changer de type garde un nom');
  assert.deepEqual(Wk.kindChoices('livre', C.ENTRY_KINDS).map(x => x[0]).slice(0, 2), ['recherche', 'lecture']);

  // Modèles : les quatre premiers gardent leur rang (des boutons les désignent par leur numéro)
  assert.deepEqual(Wk.PLAN_TEMPLATES.slice(0, 4).map(t => t.name), ['Thèse Classique SHS', 'Thèse IMRAD', 'Thèse par articles', 'Mémoire de Master']);
  assert.equal(Wk.PLAN_TEMPLATES[0].chapters.reduce((n, c) => n + c.targetPages, 0), 300);
  for (const t of Wk.WORK_TYPES) {
    const list = Wk.templatesFor(t);
    assert.ok(list.length >= 2, `${t} : au moins deux modèles`);
    for (const tpl of list) {
      assert.equal(Wk.PLAN_TEMPLATES[tpl.index].name, tpl.name, 'le rang désigne bien le modèle');
      assert.ok(tpl.chapters.length >= 3 && tpl.chapters.every(c => c.title && c.targetPages > 0));
      assert.ok(tpl.short.length <= 26, `nom court : ${tpl.short}`);
    }
  }
  assert.deepEqual(Wk.templatesFor('').map(t => t.index), [0, 1, 2]);

  // Une longueur telle qu'on la tape. Un nombre seul est un nombre de pages ; des mots et des signes font les pages de son document
  const typed = (raw, words) => { const x = Wk.lengthTyped(raw, words); return x && [x.n, x.unit, x.pages]; };
  for (const [raw, said] of [
    ['12', [12, '', 12]], ['12,5', [12.5, '', 12.5]], ['12.54', [12.54, '', 12.5]], [',5', [0.5, '', 0.5]], [' 3 ', [3, '', 3]], ['0', [0, '', 0]],
    ['1,5 p', [1.5, 'pages', 1.5]], ['3p.', [3, 'pages', 3]], ['400 pages', [400, 'pages', 400]], ['1 page et demie', [1.5, 'pages', 1.5]], ['une demi-page', [0.5, '', 0.5]], ['1/2 page', [0.5, '', 0.5]], ['une page et demie', [1.5, '', 1.5]],
    ['400', [400, '', 400]], ['1\u202F500', [1500, '', 1500]],
    ['400 mots', [400, 'mots', 0.9]], ['400mots', [400, 'mots', 0.9]], ['environ 1 200 mots', [1200, 'mots', 2.8]], ['2\u00A0000 signes', [2000, 'signes', 0.7]], ['2.000 signes', [2000, 'signes', 0.7]], ['13 500 caractères', [13500, 'signes', 5]], ['15 mots', [15, 'mots', 0.1]],
  ]) assert.deepEqual(typed(raw), said, raw);
  for (const raw of ['', '   ', 'beaucoup', '-3', '−3']) assert.equal(typed(raw), null, `« ${raw} » n'est pas une longueur`);
  assert.deepEqual(typed('400 mots', 250), [400, 'mots', 1.6], 'à 250 mots par page dans son document');
}
console.log('work.js : types d\'écrit OK');

// ── Les phrases (phrases.js) et leur choix (humour.js) : selon ce que l'on écrit, et où l'on en est ─────
{
  const H = await import('../humour.js');
  const T = await import('../phrases.js');
  const { WORK_TYPES: TYPES, wordsFor } = await import('../work.js');
  const C = await import('../core.js');
  // Les mots qui ne parlent qu'aux thèses, puis qu'à l'université
  const DOCT = /(?:^|[^a-zà-ÿ])th[èe]se|doctora|docteur|thésard|pot de thèse/i;
  const UNIV = /direct(?:eur|rice|ion)|soutenance|(?:^|[^a-zà-ÿ])labo(?![a-z])|colloque|séminaire|jury|Zotero|(?:^|[^A-Za-zÀ-ÿ])BU(?![A-Za-z])|partiel/i;
  const every = (x, at = '') => (typeof x === 'string' ? [[at, x]] : Object.entries(x).flatMap(([k, v]) => every(v, `${at}.${k}`)));

  // Chaque phrase est rangée pour des gens qui la comprendront
  const byWho = { NOTES: 150, CAPTIONS: 75, PROGNOSIS: 110, GHOSTS: 150, BINGO: 50, MILESTONES: 110, STREAKS: 110, GRADES: 60, PSEUDONYMS: 30, RANKS: 40 };
  for (const [name, most] of Object.entries(byWho)) {
    for (const [who, book] of Object.entries(T[name])) {
      assert.ok(['tous', 'fac', '', ...TYPES].includes(who), `${name}.${who} : quelqu'un que l'on connaît`);
      for (const [at, t] of every(book, `${name}.${who}`)) {
        assert.ok(t.length > 1 && t.length <= most, `${at} : ${t.length} signes, « ${t} »`);
        assert.ok(!/[—–]| - |[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(t), `ni tiret ni émoji : « ${t} »`);
        if (who !== 'these' && who !== 'fac') assert.ok(!DOCT.test(t), `${at}, rien qui ne parle que de thèse : « ${t} »`);
        if (!['these', 'fac', 'memoire'].includes(who)) assert.ok(!UNIV.test(t), `${at}, rien qui ne parle que d'université : « ${t} »`);
      }
    }
  }
  for (const [at, t] of every(T.DAY_LINES, 'DAY_LINES')) assert.ok(!DOCT.test(t) && !UNIV.test(t) && t.length <= 110, `${at} : « ${t} »`);
  for (const [at, t] of every(T.IDEAS, 'IDEAS')) assert.ok(!DOCT.test(t) && !UNIV.test(t) && t.length <= 22, `${at} : « ${t} »`);

  // L'étape se lit comme à l'écran : « 80 pages sur 80 », tout est écrit
  for (const [w, t, stage] of [[0, 100, 'depart'], [0, 0, 'depart'], [5, 0, 'debut'], [0.5, 100, 'debut'], [24.9, 100, 'debut'], [25, 100, 'milieu'], [74.9, 100, 'milieu'], [75, 100, 'fin'],
    [99.9, 100, 'fin'], [99.96, 100, 'relecture'], [100, 100, 'relecture'], [120, 100, 'relecture'], [NaN, 100, 'depart']]) assert.equal(H.stageOf(w, t), stage, `${w} sur ${t}`);
  H.setMoment({ stage: 'ailleurs' });
  assert.equal(H.stageNow(), 'depart');

  const days = n => Array.from({ length: n }, (_, i) => C.addDays('2026-12-16', i));
  const weeks = ['2026-S51', '2026-S52', '2026-S53', '2027-S01', '2027-S02', '2027-S03'];
  const grids = {};
  for (const t of TYPES) {
    H.setWorkType(t);
    const nows = [];
    for (const stage of H.STAGES) {
      H.setMoment({ stage });
      const on = `${t}, ${stage}`;
      // La note du jour : assez de choix, jamais deux fois la même en un mois, une phrase de l'étape un jour sur deux
      const { now, always } = H.notesFor();
      assert.ok(now.length >= 15 && always.length >= 28, `${on} : ${now.length} notes de l'étape, ${always.length} autres`);
      assert.equal(new Set([...now, ...always]).size, now.length + always.length, `${on} : pas de note en double`);
      const month = days(30).map(H.footnoteOfDay);
      assert.equal(new Set(month).size, 30, `${on} : trente jours, trente notes`);
      assert.deepEqual(days(30).map(H.footnoteOfDay), month, 'la même pour tout le monde');
      assert.equal(month.filter(x => now.map(H.typo).includes(x)).length, 15);
      nows.push(...now);
      const other = H.otherFootnote(month[0]);
      assert.ok(other !== month[0] && now.concat(always).map(H.typo).includes(other));
      // Le bingo : deux cases pour tout le monde, quatre du type d'écrit, trois de l'étape. D'une semaine à l'autre, aucune ne revient.
      const { all, mine, now: here } = H.bingoCases();
      const cells = [...all, ...mine, ...here];
      assert.equal(new Set(cells).size, cells.length, `${on} : pas de case en double (${cells.filter((x, i) => cells.indexOf(x) !== i)})`);
      const six = weeks.map(w => H.bingoGrid(w));
      grids[on] = six[0];
      six.forEach((g, i) => {
        assert.equal(new Set(g).size, 9, `${on} : neuf cases différentes`);
        assert.deepEqual([all, mine, here].map(l => g.filter(x => l.map(H.typo).includes(x)).length), [2, 4, 3], on);
        assert.deepEqual(H.bingoGrid(weeks[i], t, stage), g, 'même grille pour qui écrit la même chose, au même point');
        if (i) assert.deepEqual(g.filter(x => six[i - 1].includes(x)), [], `${on} : ${weeks[i]} ne répète pas ${weeks[i - 1]}`);
      });
      // L'image à partager : une autre phrase à chaque fois, et qui va avec l'avancée
      const share = { depart: 0, debut: 10, milieu: 40, fin: 80, relecture: 100 }[stage];
      const said = Array.from({ length: 6 }, () => H.captionFor(share, 100));
      assert.equal(new Set(said).size, 6, `${on} : six légendes de suite, six phrases`);
      assert.ok(H.postIdea('2026-12-16').length > 5);
    }
    assert.equal(new Set(nows).size, nows.length, `${t} : une étape ne reprend pas les notes d'une autre`);
    // Après une absence, un mot de retour ; à trois semaines de l'échéance, elle s'invite
    H.setMoment({ stage: 'milieu', back: true });
    const back = H.notesFor().now;
    assert.ok(back.length >= 8 && !back.some(x => nows.includes(x)) && days(8).every(d => back.map(H.typo).includes(H.footnoteOfDay(d))), `${t} : de retour`);
    const keyBack = H.noteKey();
    H.setMoment({ stage: 'milieu', soon: true });
    assert.ok(H.notesFor().now.length >= 25 && H.noteKey() !== keyBack);

    // Du retard, une date passée, un retour : on encourage ou l'on se tait. Ni trait d'esprit, ni la phrase d'un jour ordinaire
    const usual = [25, 50, 75].map(H.milestoneLine);
    H.setMoment({ stage: 'milieu', hard: true, soon: true });
    const brave = H.notesFor();
    assert.ok(brave.now.length >= 10 && !brave.always.length && !brave.now.some(x => nows.includes(x) || /retard/.test(x)), `${t} : de quoi reprendre courage`);
    assert.ok(days(20).every(d => brave.now.map(H.typo).includes(H.footnoteOfDay(d))) && ![keyBack, H.noteKey()].includes('') && H.noteKey() !== keyBack);
    assert.ok(brave.now.map(H.typo).includes(H.otherFootnote('')));
    for (const over of [{ hard: true }, { back: true }]) {
      H.setMoment({ stage: 'milieu', ...over });
      assert.deepEqual([H.streakLine(7), H.ghostLines(), [25, 50, 75].map(H.milestoneLine)],
        ['7 jours de suite.', [], ['Un quart est écrit.', 'La moitié est écrite.', 'Les trois quarts sont écrits.']]);
      assert.match(H.milestoneLine(100), /bravo/i, 'la dernière page se fête quoi qu\'il arrive');
    }
    assert.ok(usual.every(x => !/^(Un quart est|La moitié est écrite\.$)/.test(x)));

    // La ligne du jour
    H.setMoment({ stage: 'milieu' });
    const day = { done: 0, goal: 2, restDay: false, idleDays: 0, missed: 0, streak: 0, hasDeadline: false, day: '2026-12-16' };
    const gone = n => ({ ...day, idleDays: n, missed: Math.max(0, n - 2) });
    assert.equal(H.todayLine(day), '', 'rien à dire : la jauge suffit');
    assert.equal(H.todayLine({ ...day, hasDeadline: true }), `Objectif calculé pour ${wordsFor(t).dl.keep}.`);
    assert.match(H.todayLine({ ...day, done: 2 }), /^Objectif du jour atteint\. .{10,}/);
    assert.match(H.todayLine(gone(5)), /5 jours/);
    assert.match(H.todayLine(gone(20)), /20 jours/);
    assert.equal(H.todayLine({ ...day, idleDays: 6, missed: 1 }), '', 'qui écrit le mardi et le samedi n\'a manqué qu\'une fois');
    assert.match(H.todayLine({ ...day, restDay: true, back: 'On reprend lundi.' }), /^On reprend lundi\. .{10,}/);
    for (const d of days(6)) for (const n of [5, 20]) assert.ok(!/juge|pense|dommage|retard/i.test(H.todayLine({ ...gone(n), day: d })), 'ni reproche ni plaisanterie sur l\'absence');
    assert.match(H.todayLine({ ...day, streak: 6 }), /6 jours/);
    for (const x of [day, { ...day, restDay: true }, { ...day, done: 2 }, gone(20), { ...day, streak: 9 }]) for (const d of days(6)) assert.ok(!/[{}]|undefined/.test(H.todayLine({ ...x, day: d })), 'aucun trou dans la phrase');
    H.setMoment({ stage: 'depart' });
    assert.ok(H.todayLine(day).length > 15, 'un mot pour commencer');
    H.setMoment({ stage: 'relecture' });
    for (const x of [day, { ...day, done: 3 }, gone(20), { ...day, restDay: true, hasDeadline: true }]) assert.match(H.todayLine(x), /relecture/, 'tout est écrit : on ne demande plus de pages');

    // Grades, paliers, séries, pseudonymes, promo
    assert.equal(new Set(T.GRADES[t]).size, T.GRADE_STEPS.length);
    for (const ms of [25, 50, 75, 100]) assert.ok(H.milestoneLine(ms).length > 20);
    for (const n of [3, 7, 14, 30, 45]) assert.match(H.streakLine(n), new RegExp(`^${n} jours de suite\\.`));
    assert.ok(H.ghostLines().length >= 3);
    const names = H.pseudonymsFor();
    assert.ok(names.length >= 18 && new Set(names).size === names.length && names.every(x => x.length >= 2 && x.length <= 30), `${t} : pseudonymes admis par les règles`);
    assert.deepEqual([H.rankTitle(1, 5, t), H.rankTitle(4, 5, t), H.rankTitle(1, 0, t)], ['major de promo cette semaine', '', '']);
    assert.ok(H.rankTitle(2, 5, t));
    if (t !== 'these') {
      const loose = [H.bingoTitle(), H.bingoScore([0, 1, 2, 3, 4, 5, 6, 7, 8]).text, H.promoLead(3, 12, t), H.promoLead(0, 0, t)];
      assert.ok(loose.every(x => !DOCT.test(x) && !/doctor/i.test(x)), loose.join(' | '));
    }

    // Le pronostic a une phrase pour chaque situation, qui change d'un jour à l'autre
    for (const c of [
      { status: 'done' }, { paused: true }, { hasEnd: false }, { status: 'ontrack', hasEnd: true, basis: 'early' },
      { status: 'ontrack', hasEnd: true, margin: 5, daysToEnd: 200 }, { status: 'ontrack', hasEnd: true, margin: 90, daysToEnd: 200 },
      { status: 'ontrack', hasEnd: true, margin: 0, daysToEnd: 200 }, { status: 'behind', hasEnd: true, margin: -10, daysToEnd: 200 },
      { status: 'behind', hasEnd: true, margin: -100, daysToEnd: 200 }, { status: 'behind', hasEnd: true, margin: -400, daysToEnd: 900 },
      { status: 'overdue', hasEnd: true, margin: -10, daysToEnd: 100 }, { status: 'nopace', hasEnd: true, daysToEnd: 300 },
      { status: 'nopace', hasEnd: true, daysToEnd: 2000 }, { status: 'behind', hasEnd: true, margin: -10, daysToEnd: 20, gainToday: 2 },
      { status: 'ontrack', hasEnd: true, margin: 5, daysToEnd: 200, velocity: 5, trend: 2 }, { status: 'behind', hasEnd: true, margin: -50, daysToEnd: 200, velocity: 2, trend: -2 },
    ]) {
      const said = days(14).map(d => H.prognosisLine({ gainToday: 0, ...c }, d));
      const pool = H.prognosisPool(H.prognosisMoods({ gainToday: 0, ...c }));
      assert.ok(said.every(x => pool.includes(x)), `${t} : une phrase pour ${JSON.stringify(c)}`);
      assert.equal(new Set(said).size, Math.min(14, new Set(pool).size), 'toutes passent avant qu\'une revienne');
    }
  }
  // Rien n'est écrit : pas de sommaire, pas de chapitre supprimé, pas de faute à corriger
  for (const t of TYPES) {
    const { all, mine, now } = H.bingoCases(t, 'depart');
    for (const x of [...all, ...mine, ...now]) assert.ok(!/sommaire|supprimé|chapitre|coquille|annexes|relu trois/.test(x), `${t}, au départ : « ${x} »`);
    for (const x of [...H.bingoCases(t, 'relecture').all, ...H.bingoCases(t, 'relecture').mine]) assert.ok(!/au lieu d'écrire|page de garde|plan détaillé/.test(x), `${t}, en relecture : « ${x} »`);
  }
  assert.equal(new Set(Object.values(grids).map(g => g.slice().sort().join('|'))).size, 25, 'une grille par type d\'écrit et par étape');

  // Les mots de la thèse n'ont pas bougé
  H.setWorkType('');
  H.setMoment({ stage: 'milieu' });
  assert.equal(H.gradeFor(0), "Titulaire d'une page blanche");
  assert.equal(H.gradeFor(100), 'Docteur·e en puissance (restent les corrections)');
  assert.equal(H.gradeFor(100, 'livre'), 'Premier jet terminé (restent les réécritures)', 'le grade d\'une autre personne se lit avec son type d\'écrit à elle');
  assert.deepEqual([H.nextGrade(12).min, H.nextGrade(100)], [25, null]);
  assert.equal(H.bingoTitle(), 'Le bingo de la thèse');
  assert.equal(H.milestoneLine(75), 'Trois quarts. On commence à entendre le pot de thèse.');
  assert.equal(H.bingoScore([0, 1, 2, 3, 4, 5, 6, 7, 8]).text, 'Grille complète. Semaine de doctorat parfaitement normale.');
  assert.match(H.promoLead(12, 96), /^12 personnes sont inscrites dans la promo\. Cette semaine, 96 pages ont été noircies\. Soit 0,3 roman, à peu près\.$/);
  assert.match(H.promoLead(12, 96, 'these'), /^12 doctorant·es sont inscrit·es dans la promo\. Cette semaine, 96 pages ont été noircies\. Soit 0,4 thèse, à peu près\.$/);
  assert.equal(H.promoLead(0, 0, 'these'), 'La salle des thèses est encore vide. Il faut bien que quelqu\'un allume la lumière.');
  assert.match(H.promoLead(12, 96, 'rapport'), /Soit 3,2 rapports de stage/);
  assert.match(H.promoLead(5, 40, ''), /^5 personnes sont inscrites dans la promo\./);
}
console.log('phrases.js, humour.js : une phrase pour chacun, à chaque étape OK');

// ── La feuille : un texte de l'éditeur (paper.js) ──────────────────────────
{
  const P = await import('../paper.js');
  const { breakLines } = await import('../pages.js');
  const { openZip } = await import('../zip.js');
  const t = (text, ...marks) => (marks.length ? { type: 'text', text, marks: marks.map(m => (typeof m === 'string' ? { type: m } : m)) } : { type: 'text', text });
  const p = (...content) => ({ type: 'paragraph', attrs: { align: null }, content });
  const h = (level, text, id = null) => ({ type: 'heading', attrs: { level, id, align: null }, content: [t(text)] });
  const note = text => ({ type: 'footnote', content: [t(text)] });
  const li = (...content) => ({ type: 'list_item', content });
  const lorem = n => Array.from({ length: n }, (_, i) => ['la', 'recherche', 'montre', 'que', 'les', 'données', 'confirment', 'une', 'hypothèse', 'solide'][i % 10]).join(' ') + '.';

  // Nettoyage : ce qui est enregistré redevient toujours un texte que l'éditeur accepte
  assert.deepEqual(P.cleanDoc(null), P.emptyDoc());
  assert.deepEqual(P.cleanDoc({ type: 'doc', content: [{ type: 'image', attrs: { src: 'x' } }] }), P.emptyDoc(), 'un nœud inconnu disparaît');
  const dirty = P.cleanDoc({ type: 'doc', content: [
    { type: 'paragraph', content: [t('a'), t('b'), t('c', 'strong'), t('d', 'strong', 'blink'), { type: 'text', text: 'lien', marks: [{ type: 'link', attrs: { href: 'javascript:alert(1)' } }] }] },
    { type: 'heading', attrs: { level: 9, id: 's1<script>', align: 'middle' }, content: [t('Titre'), { type: 'hard_break' }] },
    { type: 'bullet_list', content: [{ type: 'list_item', content: [{ type: 'bullet_list', content: [li(p(t('dedans')))] }] }, 'bruit'] },
    { type: 'blockquote', content: [h(2, 'cité'), { type: 'scene_break' }] },
    { type: 'paragraph', attrs: { align: 'center' }, content: [{ type: 'footnote', content: [t('note\nsur deux lignes'), { type: 'footnote' }] }] },
  ] });
  assert.deepEqual(dirty.content[0].content, [t('ab'), t('cd', 'strong'), t('lien')], 'textes voisins réunis, marque inconnue et lien dangereux retirés');
  assert.deepEqual(dirty.content[1].attrs, { level: 3, id: 's1script', align: null });
  assert.equal(dirty.content[1].content.length, 1, 'pas de retour à la ligne dans un titre');
  assert.equal(dirty.content[2].content[0].content[0].type, 'paragraph', 'un élément de liste commence par un paragraphe');
  assert.deepEqual(dirty.content[3], { type: 'blockquote', content: [p(t('cité'))] }, 'une citation ne garde que des paragraphes');
  assert.equal(dirty.content[4].attrs.align, 'center');
  assert.deepEqual(dirty.content[4].content[0], { type: 'footnote', content: [t('note sur deux lignes')] }, 'une note tient en une ligne, sans note dedans');
  assert.deepEqual(P.cleanDoc(dirty), dirty, 'nettoyer deux fois ne change rien');
  assert.equal(P.safeHref('https://exemple.org/a?b=1'), 'https://exemple.org/a?b=1');
  assert.equal(P.safeHref('mailto:a@exemple.org'), 'mailto:a@exemple.org');
  for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'https://a b', 'https://a"onmouseover="x', '//exemple.org', '']) assert.equal(P.safeHref(bad), '', bad);

  // Mise en page : valeurs sûres, alinéas pour un livre
  assert.deepEqual(P.cleanLayout({ font: 'Comic Sans', size: 17, line: 3, margin: 9, para: 'x', align: 'y' }), P.LAYOUT);
  assert.equal(P.cleanLayout(null, 'livre').para, 'indent');
  assert.equal(P.cleanLayout({ para: 'space' }, 'livre').para, 'space', 'un choix enregistré l\'emporte');
  assert.equal(P.sheetOf({ margin: 2 }).page.ml, 56.7);

  // Mesure : mots, signes (notes comprises), pages
  const empty = P.measure(P.emptyDoc(), P.LAYOUT, { title: 'Chapitre 1' });
  assert.deepEqual([empty.words, empty.pages, empty.total, empty.empty], [0, 0, 0, true], 'un texte vide ne compte aucune page, même avec un titre');
  const small = P.cleanDoc({ type: 'doc', content: [p(t('Deux mots'), note('et trois autres'))] });
  const ms = P.measure(small, P.LAYOUT);
  assert.deepEqual([ms.words, ms.chars, ms.notes, ms.total], [5, 24, 1, 1]);
  assert.deepEqual(P.count(small), { words: 5, chars: 24 });
  assert.ok(ms.pages > 0 && ms.pages < 0.2, `quelques lignes : ${ms.pages}`);
  const long = P.cleanDoc({ type: 'doc', content: Array.from({ length: 40 }, () => p(t(lorem(90)))) });
  const ml = P.measure(long, P.LAYOUT, { title: 'Chapitre' });
  assert.equal(ml.words, 3600);
  assert.ok(ml.pages > 8 && ml.pages < 12, `3 600 mots en Times 12, interligne 1,5 : ${ml.pages} pages`);
  assert.equal(ml.total, Math.ceil(ml.pages));
  assert.equal(ml.breaks.length, ml.total - 1, 'un repère par page ouverte');
  for (const [b, l, n] of ml.breaks) assert.ok(b >= 0 && b < 40 && l >= 0 && l < n, 'repère de page dans le texte');
  assert.deepEqual(P.measure(long, P.LAYOUT, { title: 'Chapitre' }), ml, 'la mesure est déterministe');
  assert.ok(P.measure(long, { ...P.LAYOUT, line: 2 }, { title: 'Chapitre' }).pages > ml.pages * 1.2, 'interligne double : plus de pages');
  assert.ok(P.measure(long, { ...P.LAYOUT, size: 10 }, { title: 'Chapitre' }).pages < ml.pages * 0.85, 'corps 10 : moins de pages');
  assert.ok(P.measure(long, { ...P.LAYOUT, margin: 3 }, { title: 'Chapitre' }).pages > ml.pages, 'marges de 3 cm : plus de pages');
  assert.ok(P.measure(long, { ...P.LAYOUT, align: 'left' }, { title: 'Chapitre' }).pages >= ml.pages, 'non justifié : jamais moins de lignes');
  const cut = P.cleanDoc({ type: 'doc', content: [p(t('Avant.')), { type: 'page_break' }, p(t('Après.'))] });
  assert.equal(P.measure(cut, P.LAYOUT).total, 2, 'un saut de page ouvre une page');
  // …mais le blanc qu'il laisse n'est pas une page écrite : le poser ne change rien, et ce que l'on écrit juste avant lui compte
  {
    const pagesOf = (...content) => P.measure(P.cleanDoc({ type: 'doc', content }), P.LAYOUT).pages;
    const near = (a, b, what) => assert.ok(Math.abs(a - b) <= 0.045, `${what} : ${a} et ${b}`);
    near(pagesOf(p(t('Avant.')), { type: 'page_break' }, p(t('Après.'))), pagesOf(p(t('Avant.')), p(t('Après.'))), 'avec et sans saut');
    near(pagesOf(p(t(lorem(150))), { type: 'page_break' }), pagesOf(p(t(lorem(150)))), 'un saut à la fin');
    near(pagesOf(p(t(lorem(150))), { type: 'page_break' }, p(t('Après.'))) - pagesOf(p(t('Avant.')), { type: 'page_break' }, p(t('Après.'))), pagesOf(p(t(lorem(150)))) - pagesOf(p(t('Avant.'))), 'écrire avant le saut');
    const subs = [{ id: 'a', title: 'Contexte', target: 5 }, { id: 'b', title: 'Méthode', target: 5 }];
    const h = (title, id) => ({ type: 'heading', attrs: { level: 1, id }, content: [t(title)] });
    const text = brk => P.measure(P.cleanDoc({ type: 'doc', content: [p(t(lorem(60))), ...brk, h('Contexte', 'a'), p(t(lorem(200))), ...brk, h('Méthode', 'b'), p(t(lorem(100))), ...brk] }), P.LAYOUT);
    const [one, two] = [text([]), text([{ type: 'page_break' }])];
    assert.equal(two.total, 4, 'chaque partie sur sa page, et la dernière ouverte');
    near(two.pages, one.pages, 'la même longueur');
    const [x, y] = [one, two].map(m => P.shareOut(m, subs).parts);
    for (const id of ['a', 'b']) assert.ok(Math.abs(x.get(id) - y.get(id)) <= 0.06, `partie ${id} : ${x.get(id)} et ${y.get(id)}`);
    assert.ok(Math.abs([...y.values()].reduce((sum, v) => sum + v, 0) - two.pages) < 0.005, 'la somme des parties est la longueur du texte');
    assert.equal(P.measure(P.cleanDoc({ type: 'doc', content: [h('Contexte', 'a'), { type: 'page_break' }, h('Méthode', 'b')] }), P.LAYOUT).pages, 0, 'des titres et des sauts : rien d\'écrit');
  }

  // Texte justifié : les espaces se resserrent d'un quart au plus, jamais sur la dernière ligne
  {
    const items = [{ x: lorem(400), f: 'Times New Roman', z: 12 }];
    const plainL = breakLines(items, 453.5, 453.5, { v: 1.5 }).h.length;
    const tight = breakLines(items, 453.5, 453.5, { v: 1.5, squeeze: 0.25 }).h.length;
    assert.ok(tight <= plainL && tight >= plainL * 0.93, `resserré ${tight} lignes, sinon ${plainL}`);
    // Un mot qui ne tient que resserré, en fin de paragraphe : il passe à la ligne
    const w = n => ({ x: Array.from({ length: n }, () => 'mmmm').join(' '), f: 'Times New Roman', z: 12 });
    const one = breakLines([w(12)], 453.5, 453.5, {}).h.length;
    let k = 12;
    while (breakLines([w(k + 1)], 453.5, 453.5, {}).h.length === one) k++;
    assert.equal(breakLines([w(k + 1)], 453.5, 453.5, { squeeze: 0.25 }).h.length, one + 1, 'la dernière ligne ne se resserre pas');
  }

  // Titres : position en pages, reliés aux sous-parties du plan
  const subs = [{ id: 's1', title: 'Contexte', target: 3 }, { id: 's2', title: 'Méthode', target: 4 }, { id: 's3', title: 'Résultats', target: 5 }];
  assert.deepEqual(P.skeleton(subs).content.map(b => [b.type, b.attrs.id || null]), [['heading', 's1'], ['paragraph', null], ['heading', 's2'], ['paragraph', null], ['heading', 's3'], ['paragraph', null]]);
  const body = n => Array.from({ length: n }, () => p(t(lorem(90))));
  const linked = P.cleanDoc({ type: 'doc', content: [h(1, 'Contexte', 's1'), ...body(8), h(1, 'La méthode retenue', 's2'), ...body(16), h(2, 'Un détail'), ...body(4), h(1, 'Résultats', 's3'), ...body(4)] });
  const mk = P.measure(linked, P.LAYOUT, { title: 'Chapitre 2' });
  assert.deepEqual(mk.heads.map(x => [x.level, x.id]), [[1, 's1'], [1, 's2'], [2, ''], [1, 's3']]);
  for (let i = 1; i < mk.heads.length; i++) assert.ok(mk.heads[i].at >= mk.heads[i - 1].at, 'les titres se suivent');
  const sh = P.shareOut(mk, subs);
  const sumOf = m => Math.round([...m.values()].reduce((a, b) => a + b, 0) * 100) / 100;
  assert.equal(sumOf(sh.parts), mk.pages, 'la somme des sous-parties est la longueur du texte');
  assert.ok(sh.parts.get('s2') > sh.parts.get('s1') * 2 && sh.parts.get('s1') > sh.parts.get('s3'), JSON.stringify([...sh.parts]));
  assert.ok(Math.abs(sh.parts.get('s1') - mk.heads[1].at) < 0.02, 'la première sous-partie va du début au titre suivant');
  // Sans identifiant : le titre suffit ; un titre inconnu reste avec la sous-partie qui précède
  const byTitle = P.cleanDoc({ type: 'doc', content: [...body(2), h(1, 'Méthode'), ...body(6), h(1, 'Digression'), ...body(6), h(1, 'Résultats'), ...body(3)] });
  const mt = P.measure(byTitle, P.LAYOUT);
  const st = P.shareOut(mt, subs);
  assert.deepEqual(st.links, [[0, 's2'], [2, 's3']]);
  assert.equal(st.parts.get('s1'), 0);
  assert.ok(st.parts.get('s2') > st.parts.get('s3') * 3, 'le texte d\'avant et la digression vont à « Méthode »');
  assert.equal(sumOf(st.parts), mt.pages);
  // Une sous-partie renommée au plan : le texte la reconnaît à son ancien nom, et porte le nouveau
  {
    const now = [{ id: 's1', title: 'Contexte', target: 3 }, { id: 's2', title: 'Enquête', was: 'Méthode', target: 4 }, { id: 's3', title: 'Résultats', target: 5 }];
    assert.deepEqual(P.shareOut(mt, now).links, [[0, 's2'], [2, 's3']], 'ses pages restent les siennes, même sans identifiant dans le texte');
    assert.deepEqual(P.shareOut(mt, now.map(s => ({ ...s, was: '' }))).links, [[2, 's3']], 'sans mémoire de l\'ancien nom, elles seraient perdues');
    const names = d => d.content.filter(b => b.type === 'heading').map(b => P.plain(b)[0]);
    assert.deepEqual(names(P.withPlanTitles(byTitle, now)), ['Enquête', 'Digression', 'Résultats'], 'un texte exporté sans être ouvert porte les titres du plan');
    assert.equal(P.withPlanTitles(byTitle, subs), byTitle, 'rien à changer : le même objet');
    assert.deepEqual(names(byTitle), ['Méthode', 'Digression', 'Résultats'], 'le texte gardé n\'est pas touché');
    // Un titre déjà changé dans le texte est laissé tranquille ; un titre ne sert qu'une fois
    assert.deepEqual(P.meetHeads([{ title: 'Mon enquête à moi', id: 's2' }, { title: 'Méthode', id: '' }], now), [{ id: 's2', title: null }, { id: '', title: null }]);
    assert.deepEqual(P.meetHeads([{ title: 'Méthode', id: 's2' }], now), [{ id: 's2', title: 'Enquête' }]);
    // Une note posée dans le titre y reste
    const noted = { type: 'doc', content: [{ type: 'heading', attrs: { level: 1, id: 's2' }, content: [t('Méthode'), { type: 'footnote', content: [t('Une source.')] }] }] };
    assert.deepEqual(P.withPlanTitles(noted, now).content[0].content.map(c => c.type), ['text', 'footnote']);
  }
  // Un titre sans une ligne dessous (ceux du plan sont posés d'office) est sur la feuille, mais ce n'est pas une page écrite
  {
    const opt = { title: 'Chapitre 2' };
    const only = P.measure(P.skeleton(subs), P.LAYOUT, opt);
    assert.deepEqual([only.pages, only.total, only.empty, only.heads.length], [0, 1, false, 3], 'des titres seuls : 0 page');
    assert.equal(sumOf(P.shareOut(only, subs).parts), 0);
    const doc = (...content) => P.measure(P.cleanDoc({ type: 'doc', content }), P.LAYOUT, opt);
    const second = doc(h(1, 'Contexte', 's1'), p(), h(1, 'Méthode', 's2'), ...body(3), h(1, 'Résultats', 's3'), p());
    const parts = P.shareOut(second, subs).parts;
    assert.deepEqual([parts.get('s1'), parts.get('s3')], [0, 0], 'rien d\'écrit : 0');
    assert.equal(parts.get('s2'), second.pages);
    assert.ok(Math.abs(second.pages - doc(h(1, 'Méthode', 's2'), ...body(3)).pages) <= 0.04, `les titres vides ne changent pas le compte : ${second.pages}`);
    // Un titre qui n'ouvre que sur un sous-titre rempli compte ; un sous-titre vide, non
    const deep = doc(h(1, 'Contexte', 's1'), h(2, 'Lieux'), ...body(2), h(2, 'Dates'), p(), h(1, 'Méthode', 's2'), p());
    assert.deepEqual(deep.heads.map(x => x.off > 0), [false, false, true, true]);
    assert.equal(P.shareOut(deep, subs).parts.get('s1'), deep.pages);
    // Le texte écrit avant le premier titre reste à la première sous-partie, même si elle n'a que son titre
    const before = doc(...body(2), h(1, 'Contexte', 's1'), p(), h(1, 'Méthode', 's2'), ...body(1));
    assert.ok(P.shareOut(before, subs).parts.get('s1') > P.shareOut(before, subs).parts.get('s2'));
    assert.equal(sumOf(P.shareOut(before, subs).parts), before.pages);
  }
  // Sans aucun titre : les sous-parties se remplissent dans l'ordre, chacune jusqu'à son objectif
  const loose = P.measure(P.cleanDoc({ type: 'doc', content: body(20) }), P.LAYOUT);
  const sl = P.shareOut(loose, subs);
  assert.deepEqual([sl.parts.get('s1'), sl.parts.get('s2') > 0, sumOf(sl.parts)], [3, true, loose.pages]);
  assert.equal(sumOf(P.shareOut(empty, subs).parts), 0);

  // Empreintes : ce qui est écrit, retravaillé, coupé se lit sur le texte de l'éditeur
  {
    const { comparePrints } = await import('../prints.js');
    const a = P.printsOf(P.cleanDoc({ type: 'doc', content: [p(t('Une première phrase qui reste telle quelle dans le texte. Une deuxième phrase que l\'on va couper bientôt.'))] }));
    const b = P.printsOf(P.cleanDoc({ type: 'doc', content: [p(t('Une première phrase qui reste telle quelle dans le texte. Et une phrase toute neuve, écrite ce matin même.'))] }));
    const d = comparePrints(a, b);
    assert.ok(d.kept >= 9 && d.written + d.reworked >= 8, `une phrase gardée, une phrase remplacée : ${JSON.stringify(d)}`);
  }

  // Exports
  const rich = P.cleanDoc({ type: 'doc', content: [
    h(1, 'Un <titre> & son plan'),
    p(t('Du '), t('gras', 'strong'), t(' et de l\''), t('italique', 'em'), t(', un '), t('lien', { type: 'link', attrs: { href: 'https://exemple.org/a(b)' } }), t('.'), note('La *note* dit <b>ceci</b>.')),
    { type: 'blockquote', content: [p(t('Citation.'))] },
    { type: 'bullet_list', content: [li(p(t('un'))), li(p(t('deux')), { type: 'ordered_list', attrs: { order: 3 }, content: [li(p(t('trois')))] })] },
    { type: 'scene_break' }, { type: 'page_break' },
    p(t('Fin, avec H'), t('2', 'sub'), t('O et un retour'), { type: 'hard_break' }, t('à la ligne.')),
  ] });
  const book = { title: '', chapters: [{ title: 'Chapitre 1', doc: rich }] };
  const txt = P.toText(book);
  assert.match(txt, /^Chapitre 1\n\nUn <titre> & son plan\n\nDu gras et de l'italique, un lien\.\[1\]\n\nCitation\.\n\n- un\n\n- deux\n\n {2}3\. trois\n\n\* \* \*\n\nFin, avec H2O et un retour\nà la ligne\.\n\nNotes\n\n\[1\] La \*note\* dit <b>ceci<\/b>\.\n$/);
  const md = P.toMarkdown(book);
  assert.match(md, /^# Chapitre 1\n\n## Un \\<titre\\> & son plan\n\nDu \*\*gras\*\* et de l'\*italique\*, un \[lien\]\(https:\/\/exemple\.org\/a%28b%29\)\.\[\^1\]\n\n> Citation\.\n\n- un\n- deux\n {4}3\. trois\n\n\* \* \*\n\nFin, avec H<sub>2<\/sub>O et un retour {2}\nà la ligne\.\n\n\[\^1\]: La \\\*note\\\* dit \\<b\\>ceci\\<\/b\\>\.\n$/);
  const html = P.toHtmlBody(book);
  assert.ok(!/<titre>|<b>ceci/.test(html), 'le texte n\'est jamais interprété comme du HTML');
  assert.match(html, /<h2>Un &lt;titre&gt; &amp; son plan<\/h2>/);
  assert.match(html, /<ul><li>\n<p>un<\/p>\n<\/li><li>\n<p>deux<\/p>\n<ol start="3"><li>\n<p>trois<\/p>\n<\/li><\/ol>\n<\/li><\/ul>/);
  assert.match(html, /<sup class="appel"><a id="appel-1" href="#note-1">1<\/a><\/sup>/);
  assert.match(html, /<ol class="notes">\n<li id="note-1">La \*note\* dit &lt;b&gt;ceci&lt;\/b&gt;\./);
  assert.match(P.toHtml(book, P.LAYOUT), /^<!DOCTYPE html>\n<html lang="fr">[\s\S]*font-family:"Times New Roman"[\s\S]*line-height:1\.725[\s\S]*<\/html>\n$/);
  // L'impression a autant de feuilles que le fichier Word : la moitié du blanc de l'interligne rendue à chaque marge, des espaces un peu plus étroites
  const css = o => P.sheetCss({ ...P.LAYOUT, ...o }, '#x');
  assert.match(css({}), /@page\{size:A4;margin:67\.42pt 2\.5cm\}/);
  assert.match(css({ line: 1 }), /@page\{size:A4;margin:70\.87pt 2\.5cm\}/);          // interligne simple : rien à rendre
  assert.match(css({}), /@media print\{#x p\{word-spacing:-0\.0357em\}/);
  assert.ok(!css({ align: 'left' }).includes('word-spacing'));                          // un texte à gauche ne se resserre pas

  // Imports : Markdown (aller-retour), texte brut
  const back = P.asChapter(P.fromMarkdown(md).content);
  assert.equal(back.title, 'Chapitre 1');
  assert.equal(P.toMarkdown({ title: '', chapters: [{ title: back.title, doc: back.doc }] }), md, 'Markdown : l\'aller-retour rend le même texte');
  assert.deepEqual(P.count(back.doc), P.count(rich));
  const mdIn = P.fromMarkdown('---\ntitle: x\n---\nTitre\n=====\n\nUn *mot* et ~~un autre~~, ==surligné==.\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\n![image](x.png)\n\n1. un\n2. deux\n   - dedans\n\nSuite[^n].\n\n[^n]: La note.\n');
  assert.deepEqual(mdIn.lost, { images: 1 });
  assert.deepEqual(mdIn.content.map(b => b.type), ['heading', 'paragraph', 'table', 'ordered_list', 'paragraph']);
  assert.deepEqual(mdIn.content[2].content.map(r => r.content.map(c => [c.type, c.content[0].content[0].text])),
    [[['table_header', 'a'], ['table_header', 'b']], [['table_cell', '1'], ['table_cell', '2']]]);
  assert.equal(mdIn.content[3].content[1].content[1].type, 'bullet_list', 'liste imbriquée');
  assert.deepEqual(mdIn.content[4].content[1], { type: 'footnote', content: [t('La note.')] });
  const pl = P.fromPlain('Premier paragraphe.\nDeuxième.\r\n\r\n***\n\nTroisième.');
  assert.deepEqual(pl.content.map(b => b.type), ['paragraph', 'paragraph', 'scene_break', 'paragraph']);
  const wrapped = Array.from({ length: 4 }, () => Array.from({ length: 5 }, () => 'Une ligne coupée à la marge, comme dans un vieux fichier texte.').join('\n')).join('\n\n');
  assert.equal(P.fromPlain(wrapped).content.length, 4, 'texte coupé à la marge : un paragraphe par bloc');

  // Des blocs importés aux chapitres
  const imp = [h(1, 'Mon mémoire'), p(t('Avant-propos.')), h(2, 'Introduction'), p(t('a')), h(3, 'Contexte'), p(t('b')), h(2, 'Méthode'), p(t('c'))];
  const chs = P.asChapters(imp);
  assert.deepEqual(chs.map(c => c.title), ['', 'Introduction', 'Méthode'], 'le titre de l\'ouvrage n\'est pas un chapitre');
  assert.deepEqual(chs[1].doc.content.map(b => [b.type, b.attrs.level || 0]), [['paragraph', 0], ['heading', 1], ['paragraph', 0]]);
  assert.equal(P.asChapters([p(t('seul'))]).length, 1);
  // « À écrire », mis par l'export du Journal, n'est pas un texte, même quand son style s'est perdu en route
  assert.deepEqual(P.asChapters([h(1, 'Un'), p(t('Le pont tient.')), h(1, 'Deux'), p(t('À écrire')), h(1, 'Trois'), p(t('À écrire en marchant.'))]).map(c => P.count(c.doc).words), [3, 0, 4]);
  // Le titre de l'ouvrage (style « Titre » de Word, niveau 0) n'est pas un chapitre, même suivi d'un long texte ou écrit sur deux lignes
  const H = (level, s) => ({ type: 'heading', attrs: { level, id: null, align: null }, content: [t(s)] });
  const whole = [H(0, 'Les ponts'), H(0, 'suspendus'), p(t('Mémoire de Camille')), H(1, 'Introduction'), p(t('un')), H(1, 'Terrain'), p(t('deux'))];
  const underTitle = P.asChapters(P.bookTitle(whole));
  assert.deepEqual(underTitle.map(c => c.title), ['', 'Introduction', 'Terrain']);
  assert.equal(P.asChapter(P.bookTitle([...whole.slice(0, 3), H(1, 'Seul'), p(t('x'))])).title, 'Les ponts suspendus');
  // Employé pour chaque chapitre, c'est un titre comme les autres
  assert.deepEqual(P.asChapters(P.bookTitle([H(0, 'Un'), p(t('a')), H(0, 'Deux'), p(t('b')), H(0, 'Trois'), p(t('c'))])).map(c => c.title), ['Un', 'Deux', 'Trois']);
  assert.deepEqual(P.bookTitle([H(1, 'Un')]), [H(1, 'Un')]);
  const single = P.asChapter([h(2, 'Titre du chapitre'), p(t('a')), h(3, 'Partie'), p(t('b'))]);
  assert.equal(single.title, 'Titre du chapitre');
  assert.deepEqual(single.doc.content.map(b => b.type + (b.attrs.level || '')), ['paragraph', 'heading1', 'paragraph']);

  // Word : une archive complète, que le Journal sait relire
  const bytes = await P.toDocx({ title: 'Mon mémoire', chapters: [{ title: 'Chapitre 1', doc: rich }, { title: 'Chapitre 2', doc: long }] }, P.LAYOUT, new Date('2026-12-23T10:00:00Z'));
  const zip = openZip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const main = await zip.text('word/document.xml');
  assert.match(main, /<w:pStyle w:val="Title"\/>.*Mon mémoire/);
  assert.match(main, /<w:pStyle w:val="Heading1"\/><w:pageBreakBefore\/><\/w:pPr><w:r><w:t xml:space="preserve">Chapitre 1</);
  assert.match(main, /<w:pStyle w:val="Heading2"\/><\/w:pPr><w:r><w:t xml:space="preserve">Un &lt;titre&gt; &amp; son plan</);
  assert.match(main, /<w:hyperlink r:id="rIdL1">/);
  assert.match(main, /<w:numPr><w:ilvl w:val="1"\/><w:numId w:val="2"\/><\/w:numPr>/, 'liste numérotée imbriquée');
  assert.match(main, /<w:footnoteReference w:id="1"\/>/);
  assert.match(main, /<w:pgSz w:w="11906" w:h="16838"\/><w:pgMar w:top="1418"/);
  assert.match(await zip.text('word/footnotes.xml'), /<w:footnote w:id="1">.*La \*note\* dit &lt;b&gt;ceci&lt;\/b&gt;\./);
  assert.match(await zip.text('word/numbering.xml'), /<w:num w:numId="2"><w:abstractNumId w:val="1"\/><w:lvlOverride w:ilvl="0"><w:startOverride w:val="3"\/>/);
  assert.match(await zip.text('word/_rels/document.xml.rels'), /Id="rIdL1"[^>]*Target="https:\/\/exemple\.org\/a\(b\)" TargetMode="External"/);
  assert.match(await zip.text('docProps/app.xml'), /<Pages>1[0-9]<\/Pages><Words>36[0-9]{2}<\/Words>/);
  for (const name of ['[Content_Types].xml', '_rels/.rels', 'word/styles.xml', 'word/settings.xml', 'word/footer1.xml', 'docProps/core.xml']) assert.ok(await zip.text(name), name);

  // Page de titre et sommaire : un vrai champ de Word, déjà rempli, chaque ligne liée à son titre et portant sa page
  {
    const todo = { type: 'doc', content: [p(t(P.TODO))] };
    const parts = P.cleanDoc({ type: 'doc', content: [h(1, 'Contexte'), ...body(9), h(2, 'Un détour & co'), ...body(9), h(3, 'Trop fin pour le sommaire'), ...body(3), h(1, 'Débats'), ...body(5)] });
    const chapters = [{ title: 'Introduction', doc: long }, { title: 'Terrain', doc: parts }, { title: 'Conclusion', doc: todo, todo: true }];
    const cover = { line: 'Université, 2026', date: '31 décembre 2026' };
    const unzip = async b => { const out = await P.toDocx(b, P.LAYOUT, new Date('2026-12-31T10:00:00Z')); return openZip(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength)); };
    const z = await unzip({ title: 'Les ponts', author: 'Camille Roux', cover, chapters });
    const x = await z.text('word/document.xml');
    const line = s => [...s.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map(m => m[1]).join('');
    const paras = [...x.matchAll(/<w:p>(.*?)<\/w:p>/g)].map(([, s]) => [(/<w:pStyle w:val="(\w+)"/.exec(s) || [])[1] || '', line(s), s]);
    assert.deepEqual(paras.slice(0, 5).map(([st, s]) => [st, s]), [['Title', 'Les ponts'], ['PageDeTitre', 'Camille Roux'], ['PageDeTitre', 'Université, 2026'], ['PageDeTitre', '31 décembre 2026'], ['TOCHeading', 'Sommaire']]);
    const sized = chapters.map(c => P.measure(c.doc, P.LAYOUT, { title: c.title }));
    const [one, two] = [3, 3 + sized[0].total];                       // la page de titre, le sommaire, puis chaque chapitre sur une nouvelle page
    const on = i => two + Math.floor(sized[1].heads[i].at);
    const rows = paras.filter(([st]) => /^TOC\d$/.test(st));
    assert.deepEqual(rows.map(([st, s]) => [st, s]), [['TOC1', `Introduction${one}`], ['TOC1', `Terrain${two}`], ['TOC2', `Contexte${on(0)}`], ['TOC3', `Un détour &amp; co${on(1)}`], ['TOC2', `Débats${on(3)}`], ['TOC1', `Conclusion (à écrire)${two + sized[1].total}`]]);
    assert.ok(on(1) > two && on(3) > on(1), 'des pages différentes');
    for (const [, s, row] of rows) {
      const name = /<w:hyperlink w:anchor="(\w+)"/.exec(row)[1];
      assert.ok(row.includes(`PAGEREF ${name} \\h`), name);
      const [, title, at] = paras.find(([st, , q]) => /^Heading/.test(st) && q.includes(`w:name="${name}"`));
      assert.ok(s.startsWith(title) && at.includes(`<w:bookmarkEnd w:id="${/<w:bookmarkStart w:id="(\d+)"/.exec(at)[1]}"/>`), `${s} mène à « ${title} »`);
    }
    // Le champ se ferme dans la dernière ligne : rien après elle qui puisse passer seul à la page suivante
    assert.ok(rows[rows.length - 1][2].endsWith('</w:hyperlink><w:r><w:fldChar w:fldCharType="end"/></w:r>'), rows[rows.length - 1][2].slice(-120));
    assert.equal(paras[paras.indexOf(rows[rows.length - 1]) + 1][0], 'Heading1');
    assert.ok(/<w:sdt>.*<w:docPartGallery w:val="Table of Contents"\/>.* TOC \\o &quot;1-3&quot; \\h \\z \\u <.*<\/w:sdt>/.test(x), 'le bloc « Table des matières » de Word');
    assert.equal((x.match(/fldCharType="begin"/g) || []).length, (x.match(/fldCharType="end"/g) || []).length);
    assert.ok(!/updateFields/.test(await z.text('word/settings.xml')), 'Word n\'a rien à demander à l\'ouverture');
    assert.match(x, /<w:titlePg\/><\/w:sectPr>/, 'la page de titre ne porte pas de numéro');
    assert.deepEqual(paras.slice(-2).map(([st, s]) => [st, s]), [['Heading1', 'Conclusion'], ['AEcrire', 'À écrire']]);
    assert.match(await z.text('docProps/core.xml'), /<dc:title>Les ponts<\/dc:title><dc:creator>Camille Roux<\/dc:creator>/);
    assert.match(await z.text('docProps/app.xml'), new RegExp(`<Pages>${2 + sized.reduce((n, m) => n + m.total, 0)}</Pages>`));
    // Sans page de titre : rien de tout cela, et le titre reste dans les propriétés
    const bare = await unzip({ title: '', name: 'Les ponts', author: 'Camille Roux', chapters });
    const plain = await bare.text('word/document.xml');
    assert.ok(!/bookmarkStart|titlePg|TOC|PageDeTitre|Les ponts/.test(plain) && /<w:body><w:p><w:pPr><w:pStyle w:val="Heading1"\/><\/w:pPr>/.test(plain));
    assert.match(await bare.text('docProps/core.xml'), /<dc:title>Les ponts<\/dc:title><dc:creator>Camille Roux</);
    assert.ok(!/creator/.test(await (await unzip({ title: '', chapters })).text('docProps/core.xml')));
    // La page web et l'impression : les mêmes lignes, sans numéros (le navigateur coupe ses pages à sa façon), et des liens qui mènent quelque part
    const web = P.toHtmlBody({ title: 'Les ponts', author: 'Camille Roux', cover, chapters }, P.LAYOUT);
    assert.match(web, /^<header class="page-de-titre"><h1 class="titre-ouvrage">Les ponts<\/h1><p>Camille Roux<\/p><p>Université, 2026<\/p><p>31 décembre 2026<\/p><\/header>\n<nav class="sommaire">\n<h1>Sommaire<\/h1>/);
    const links = [...web.matchAll(/<p class="niveau-(\d)"><a href="#([\w-]+)">([^<]*)<\/a><\/p>/g)].map(m => [m[1], m[3], new RegExp(`<h\\d id="${m[2]}">([^<]*)<`).exec(web)[1]]);
    assert.deepEqual(links, [['1', 'Introduction', 'Introduction'], ['1', 'Terrain', 'Terrain'], ['2', 'Contexte', 'Contexte'], ['3', 'Un détour &amp; co', 'Un détour &amp; co'], ['2', 'Débats', 'Débats'], ['1', 'Conclusion (à écrire)', 'Conclusion']]);
  }

  assert.equal(P.fileName('Mémoire : l\'été / "final" ?', 'docx'), 'Memoire l ete final.docx');
  assert.equal(P.fileName('', 'md'), 'texte.md');

  // ── Tableaux ──
  const cell = (content, attrs = {}, type = 'table_cell') => ({ type, attrs: { colspan: 1, rowspan: 1, colwidth: null, ...attrs }, content: [].concat(content).map(c => (typeof c === 'string' ? p(...(c ? [t(c)] : [])) : c)) });
  const head = (content, attrs) => cell(content, attrs, 'table_header');
  const row = (...cells) => ({ type: 'table_row', content: cells });
  const table = (...rows) => ({ type: 'table', content: rows });
  const inDoc = (...content) => P.cleanDoc({ type: 'doc', content });
  const blank = { type: 'paragraph', attrs: { align: null } };

  // Nettoyage : un quadrillage toujours complet
  {
    const lame = inDoc(p(t('Avant.')), table(row(cell('a'), cell('b'), cell('c')), row(cell('d')), 'bruit', row(cell('e', { colspan: 9 }), cell('f'))), p(t('Après.')));
    const g = P.gridOf(lame.content[1]);
    assert.equal(g.cols, 10, 'la rangée la plus large fait la largeur');
    assert.deepEqual(g.rows.map(r => r.cells.reduce((n, c) => n + c.span, 0)), [10, 10, 10], 'les cases manquantes sont ajoutées');
    assert.deepEqual(P.cleanDoc(lame), lame, 'nettoyer deux fois ne change rien');
    assert.deepEqual(inDoc(table()), P.emptyDoc(), 'un tableau sans rangée disparaît');
    // Une cellule fusionnée ne descend pas sous la dernière rangée, ni ne passe sur sa voisine
    const low = inDoc(table(row(cell('a', { rowspan: 7 }), cell('b')), row(cell('c')))).content[0];
    assert.equal(low.content[0].content[0].attrs.rowspan, 2);
    assert.deepEqual(P.gridOf(low).rows[1].cells.map(c => [c.col, !!c.cont]), [[0, true], [1, false]]);
    const over = inDoc(table(row(cell('a'), cell('b', { rowspan: 2 }), cell('c')), row(cell('d', { colspan: 3 }), cell('e')))).content[0];
    assert.equal(over.content[1].content[0].attrs.colspan, 1, 'une fusion s\'arrête au bord de la cellule venue du dessus');
    assert.deepEqual(P.gridOf(over).rows.map(r => r.cells.map(c => c.span).reduce((a, b) => a + b)), [3, 3]);
    // Largeurs : toutes les colonnes, ou aucune
    const wide = inDoc(table(row(cell('a', { colwidth: [300] }), cell('b'), cell('c', { colwidth: [100] })))).content[0];
    assert.deepEqual(wide.content[0].content.map(c => c.attrs.colwidth), [[300], [200], [100]]);
    assert.deepEqual(P.gridOf(wide).widths.map(x => Math.round(x * 100)), [50, 33, 17]);
    assert.deepEqual(inDoc(table(row(cell('a', { colwidth: [0, 'x'] })))).content[0].content[0].content[0].attrs.colwidth, null);
    // Dans une cellule : des paragraphes et des listes, jamais un titre ni un autre tableau
    const deep = inDoc(table(row(cell([h(2, 'Titre'), { type: 'blockquote', content: [p(t('cité'))] }, { type: 'bullet_list', content: [li(p(t('un')))] }, { type: 'page_break' }, table(row(cell('dedans'), cell('aussi')))])))).content[0].content[0].content[0];
    assert.deepEqual(deep.content.map(b => b.type), ['paragraph', 'paragraph', 'bullet_list', 'paragraph', 'paragraph']);
    assert.deepEqual(inDoc({ type: 'blockquote', content: [table(row(cell('a'), cell('b')))] }).content[0], { type: 'blockquote', content: [p(t('a')), p(t('b'))] }, 'dans une citation, un tableau devient des paragraphes');
    // Une feuille de tableur entière reste du texte
    const huge = inDoc(table(...Array.from({ length: 5 }, () => row(...Array.from({ length: 60 }, (_, i) => cell(`c${i}`))))));
    assert.deepEqual([huge.content.length, huge.content[0].type], [5, 'paragraph']);
    assert.match(huge.content[0].content[0].text, /^c0\tc1\tc2/);
  }

  const grid = inDoc(
    p(t('Un paragraphe avant le tableau.')),
    table(
      row(head('Enquête', { colwidth: [200] }), head('Effectif', { colwidth: [100] }), head('Remarque', { colwidth: [100] })),
      row(cell([p(t('Lycée '), t('Zola', 'strong'), note('Terrain de 2025.'))], { rowspan: 2 }), cell([{ type: 'paragraph', attrs: { align: 'right' }, content: [t('128')] }]), cell([{ type: 'bullet_list', content: [li(p(t('dense'))), li(p(t('a | b')))] }])),
      row(cell('Deux colonnes réunies', { colspan: 2 })),
      row(cell('Total'), cell([{ type: 'paragraph', attrs: { align: 'right' }, content: [t('256')] }]), cell('')),
    ),
    p(t('Un paragraphe après.')),
  );
  const tb = { title: '', chapters: [{ title: 'Résultats', doc: grid }] };

  // Mots, plan et empreintes comptent les cellules
  assert.deepEqual(P.count(grid), { words: 25, chars: [...'Un paragraphe avant le tableau.EnquêteEffectifRemarqueLycée ZolaTerrain de 2025.128densea | bDeux colonnes réuniesTotal256Un paragraphe après.'].length });
  assert.equal(P.measure(grid, P.LAYOUT).words, 25);
  assert.equal(P.measure(grid, P.LAYOUT).notes, 1);
  assert.deepEqual(P.flat(grid).map(x => x.kind), ['body', 'table', 'body'], 'un tableau compte pour un bloc');
  assert.equal(P.paras(grid).length, 13);
  {
    const { comparePrints } = await import('../prints.js');
    const phrase = 'une cellule qui contient une vraie phrase de dix mots ou plus encore';
    const d = comparePrints(P.printsOf(inDoc(table(row(cell('a'), cell('b'))))), P.printsOf(inDoc(table(row(cell('a'), cell(phrase))))));
    assert.ok(d.written >= 11, `ce qui s'écrit dans une cellule est compté : ${JSON.stringify(d)}`);
  }

  // Pages : un tableau prend de la place, coupe entre deux rangées et répète sa ligne de titre
  {
    const rows = n => Array.from({ length: n }, (_, i) => row(cell(`Ligne ${i}`), cell(lorem(12)), cell(String(i))));
    const titled = (n, top) => inDoc(...top, table(row(head('Rang'), head('Phrase'), head('N')), ...rows(n)));
    const one = P.measure(titled(5, []), P.LAYOUT);
    assert.ok(one.pages > 0.15 && one.pages < 0.5, `six rangées : ${one.pages}`);
    const three = P.measure(titled(100, [p(t('Avant.'))]), P.LAYOUT);
    assert.equal(three.breaks.length, three.total - 1);
    for (const [b, r, n] of three.breaks) { assert.deepEqual([b, n], [1, 101], 'le repère dit la rangée'); assert.ok(r > 0 && r < 101); }
    // Rangées d'une ligne : la ligne de titre répétée prend la place d'une rangée sur chaque page suivante
    const thin = Array.from({ length: 150 }, (_, i) => row(cell('mot'), cell(String(i))));
    const perPage = m => m.breaks.slice(1).map(([, r], i) => r - m.breaks[i][1]);
    const plainTop = perPage(P.measure(inDoc(p(t('Avant.')), table(row(cell('Mot'), cell('N')), ...thin)), P.LAYOUT));
    const headTop = perPage(P.measure(inDoc(p(t('Avant.')), table(row(head('Mot'), head('N')), ...thin)), P.LAYOUT));
    assert.ok(plainTop.length >= 2 && plainTop.every(k => k === plainTop[0]), JSON.stringify(plainTop));
    assert.deepEqual(headTop.slice(0, 2), plainTop.slice(0, 2).map(k => k - 1), 'la ligne de titre revient en haut de chaque page');
    // Une cellule fusionnée plus haute que ses rangées : elles s'agrandissent
    const talls = up => P.measure(inDoc(table(row(cell(lorem(80), { rowspan: up }), cell('a')), ...Array.from({ length: up - 1 }, () => row(cell('b'))), row(cell('fin'), cell('fin')))), P.LAYOUT).pages;
    assert.ok(Math.abs(talls(2) - talls(4)) < 0.012, `${talls(2)} ${talls(4)}`);
    // Un titre reste avec la première rangée de son tableau, et la ligne de titre avec la première rangée de données
    const opens = Array.from({ length: 14 }, (_, i) => i + 15).map(n => [n, P.measure(inDoc(...Array.from({ length: n }, () => p(t('Une ligne.'))), h(1, 'Résultats'), table(row(head('A'), head('B')), row(cell(lorem(60)), cell(lorem(60))))), P.LAYOUT).breaks[0]]);
    assert.ok(opens.every(([n, b]) => !b || b[0] <= n || (b[0] === n + 1 && b[1] >= 1 + (b[1] === 1))), JSON.stringify(opens));
    assert.ok(opens.some(([n, b]) => b && b[0] === n && b[1] === 0), 'le titre suit son tableau à la page suivante');
  }

  // Exports
  assert.match(P.toText(tb), /\n\nEnquête\tEffectif\tRemarque\nLycée Zola\[1\]\t128\tdense a \| b\n\tDeux colonnes réunies\nTotal\t256\n\nUn paragraphe après\./);
  const tmd = P.toMarkdown(tb);
  assert.match(tmd, /\n\n\| Enquête \| Effectif \| Remarque \|\n\| --- \| ---: \| --- \|\n\| Lycée \*\*Zola\*\*\[\^1\] \| 128 \| - dense<br>- a \\\| b \|\n\| {2}\| Deux colonnes réunies \| {2}\|\n\| Total \| 256 \| {2}\|\n\nUn paragraphe après\.\n/);
  const thtml = P.toHtmlBody(tb);
  assert.match(thtml, /<table>\n<colgroup><col style="width:50\.00%"><col style="width:25\.00%"><col style="width:25\.00%"><\/colgroup>\n<thead><tr><th scope="col"><p>Enquête<\/p><\/th>/);
  assert.match(thtml, /<td rowspan="2"><p>Lycée <strong>Zola<\/strong><sup class="appel">/);
  assert.match(thtml, /<td><p style="text-align:right">128<\/p><\/td><td><ul><li><p>dense<\/p><\/li><li><p>a \| b<\/p><\/li><\/ul><\/td><\/tr>/);
  assert.match(thtml, /<tr><td colspan="2"><p>Deux colonnes réunies<\/p><\/td><\/tr>/);
  assert.match(P.toHtml(tb, P.LAYOUT), /table\{width:100%[^}]*table-layout:fixed/);

  // Markdown : l'aller-retour garde les colonnes, le titre, les listes, l'alignement commun à une colonne
  {
    const plainGrid = inDoc(table(row(head('Mot'), head('Nombre')), row(cell([{ type: 'paragraph', attrs: { align: null }, content: [t('un | deux', 'em')] }, p(t('suite'))]), cell([{ type: 'paragraph', attrs: { align: 'right' }, content: [t('1')] }])), row(cell([{ type: 'ordered_list', attrs: { order: 1 }, content: [li(p(t('a'))), li(p(t('b')))] }]), cell([{ type: 'paragraph', attrs: { align: 'right' }, content: [t('22')] }]))));
    const md1 = P.toMarkdown({ title: '', chapters: [{ title: '', doc: plainGrid }] });
    assert.match(md1, /\| --- \| ---: \|/);
    const again = inDoc(...P.fromMarkdown(md1).content);
    assert.equal(P.toMarkdown({ title: '', chapters: [{ title: '', doc: again }] }), md1);
    assert.deepEqual(P.count(again), P.count(plainGrid));
    assert.equal(again.content[0].content[1].content[0].content.length, 2, 'deux paragraphes dans la cellule');
    // Sans ligne de titre : celle du format reste vide, et disparaît à la relecture
    const noHead = P.toMarkdown({ title: '', chapters: [{ title: '', doc: inDoc(table(row(cell('a'), cell('b')))) }] });
    assert.match(noHead, /^\| {2}\| {2}\|\n\| --- \| --- \|\n\| a \| b \|/);
    assert.deepEqual(inDoc(...P.fromMarkdown(noHead).content).content[0].content.map(r => r.content.map(c => c.type)), [['table_cell', 'table_cell']]);
    // Un tableau sans barres au bord ; des barres dans un texte ordinaire ne font pas un tableau
    assert.equal(P.fromMarkdown('a | b\n--- | ---\n1 | 2\n').content[0].type, 'table');
    assert.deepEqual(P.fromMarkdown('Entre a | b, il faut choisir.\nEt voilà.\n').content.map(b => b.type), ['paragraph']);
    assert.deepEqual(P.fromMarkdown('Un titre\n---\n\nTexte.\n').content.map(b => b.type), ['heading', 'paragraph']);
  }

  // Word : un vrai tableau, avec sa grille
  {
    const out = await P.toDocx({ title: '', chapters: [{ title: 'Résultats', doc: grid }, { title: 'Suite', doc: inDoc(table(row(cell('a'))), table(row(cell('b')))) }] }, P.LAYOUT);
    const z = openZip(out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength));
    const x = await z.text('word/document.xml');
    assert.match(x, /<w:tblGrid><w:gridCol w:w="4535"\/><w:gridCol w:w="2268"\/><w:gridCol w:w="2267"\/><\/w:tblGrid>/);
    assert.match(x, /<w:tr><w:trPr><w:cantSplit\/><w:tblHeader\/><\/w:trPr><w:tc><w:tcPr><w:tcW w:w="4535" w:type="dxa"\/><w:shd [^>]*\/><\/w:tcPr><w:p><w:pPr><w:pStyle w:val="TableauTitre"\/>/);
    assert.match(x, /<w:vMerge w:val="restart"\/>/);
    assert.match(x, /<w:vMerge\/><\/w:tcPr><w:p>/);
    assert.match(x, /<w:gridSpan w:val="2"\/>/);
    assert.equal((x.match(/<w:tbl>/g) || []).length, 3);
    assert.ok(!/<\/w:tbl><w:tbl>/.test(x), 'deux tableaux voisins restent deux tableaux');
    assert.match(x, /<\/w:tbl><w:p>(?:(?!<w:tbl>).)*<w:sectPr/, 'le document ne finit pas sur un tableau');
    assert.equal((x.match(/<w:tc>/g) || []).length, (x.match(/<\/w:tc>/g) || []).length);
    assert.match(await z.text('word/styles.xml'), /w:styleId="Grille"/);
  }
}
console.log('paper.js : la feuille de l\'éditeur OK');

/** paper.js et texts.js de la version 6.4.0, la dernière sans citations, tirés de l'historique du dépôt (null s'il n'y est pas : copie partielle). */
const version640 = await (async () => {
  const { execFileSync } = await import('node:child_process');
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { fileURLToPath, pathToFileURL } = await import('node:url');
  const dir = mkdtempSync(join(tmpdir(), 'jdb-6.4.0-'));
  const seen = new Set();
  const take = file => {
    if (seen.has(file)) return;
    seen.add(file);
    const src = execFileSync('git', ['show', `283cc4d:${file}`], { cwd: fileURLToPath(new URL('..', import.meta.url)), encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] });
    writeFileSync(join(dir, file), src);
    for (const [, next] of src.matchAll(/from '\.\/([\w.-]+\.js)'/g)) take(next);
  };
  try {
    writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
    take('texts.js');
    return { paper: await import(pathToFileURL(join(dir, 'paper.js'))), texts: await import(pathToFileURL(join(dir, 'texts.js'))) };
  } catch (e) { console.log(`(sans la version 6.4.0 : ${String(e.message).split('\n')[0]})`); return null; }
})();

// ── Les textes : appareil, compte, versions, deux appareils (texts.js) ─────
{
  const T = await import('../texts.js');
  const HOUR = 3600000, DAY = 24 * HOUR;

  // L'historique s'éclaircit avec l'âge, sans jamais perdre une version nommée
  const now = Date.UTC(2026, 11, 20, 12, 0);
  const list = [];
  let n = 0;
  const add = (age, k = 'auto') => list.push({ id: 'v' + String(++n).padStart(8, '0'), t: now - age, w: 100, n: k === 'named' ? 'Rendu' : '', k });
  for (let m = 0; m < 24 * 6; m++) add(m * 10 * 60000);               // une toutes les dix minutes depuis hier
  for (let d = 1; d < 14; d++) { add(d * DAY + HOUR); add(d * DAY + 2 * HOUR); }
  for (let w = 2; w < 40; w++) { add(w * 7 * DAY + HOUR); add(w * 7 * DAY + 5 * HOUR); }
  add(300 * DAY, 'named'); add(200 * DAY, 'named');
  const drop = new Set(T.thinVersions(list, now, 1000));
  const kept = list.filter(v => !drop.has(v.id));
  const within = (a, b) => kept.filter(v => now - v.t >= a && now - v.t < b && v.k !== 'named').length;
  assert.equal(within(0, 2 * HOUR), 12, 'tout sur deux heures');
  assert.ok(within(2 * HOUR, DAY) >= 21 && within(2 * HOUR, DAY) <= 23, `une par heure : ${within(2 * HOUR, DAY)}`);
  assert.ok(within(DAY, 14 * DAY) >= 13 && within(DAY, 14 * DAY) <= 14, `une par jour : ${within(DAY, 14 * DAY)}`);
  assert.ok(within(14 * DAY, 400 * DAY) >= 37 && within(14 * DAY, 400 * DAY) <= 40, `une par semaine : ${within(14 * DAY, 400 * DAY)}`);
  const capped = new Set(T.thinVersions(list, now));
  const left = list.filter(v => !capped.has(v.id));
  assert.equal(left.length, T.MAX_VERSIONS);
  assert.equal(left.filter(v => v.k === 'named').length, 2, 'les versions nommées restent');
  assert.ok(left.some(v => v.t === now), 'la plus récente aussi');
  assert.deepEqual(T.thinVersions([], now), []);
  // Un texte mis de côté parce qu'un autre appareil (ou quelqu'un d'autre) avait changé la même phrase n'existe plus que là : deux semaines sans y toucher
  const aside = [30 * 60000, 3 * HOUR, 3 * HOUR + 60000, 5 * DAY, 13 * DAY].map((age, i) => ({ id: `mis${i}`.padEnd(9, '0'), t: now - age, w: 100, n: 'Autre appareil', k: 'other' }));
  const crowd = [...list, ...aside];
  assert.deepEqual(T.thinVersions(crowd, now).filter(id => id.startsWith('mis')), [], 'ni l\'âge, ni le nombre des autres versions');
  const past = aside.map(v => ({ ...v, t: v.t - 14 * DAY }));
  assert.equal(past.length - T.thinVersions([...list, ...past], now).filter(id => id.startsWith('mis')).length <= 3, true, 'ensuite, une par semaine, comme les autres');
  assert.equal(T.thinVersions(Array.from({ length: 80 }, (_, i) => ({ id: `mis${i}`.padEnd(9, '0'), t: now - i * 60000, w: 9, n: '', k: 'other' })), now).length, 80 - T.MAX_VERSIONS, 'sans que l\'historique grossisse sans fin');

  // Une base de compte de poche : mêmes appels que Firestore, réponses dans le désordre
  class Bytes { constructor(u) { this.u = u; } static fromUint8Array(u) { return new Bytes(u.slice()); } toUint8Array() { return this.u; } }
  const cloud = new Map();
  const calls = [];
  const snapOf = p => ({ id: p.split('/').pop(), exists: () => cloud.has(p), data: () => cloud.get(p) });
  const fs = {
    Bytes,
    doc: (db, ...segs) => ({ path: segs.join('/') }),
    collection: (db, ...segs) => ({ path: segs.join('/') }),
    setDoc: (ref, data, opts) => {
      calls.push([ref.path, data.rev]);
      cloud.set(ref.path, opts && opts.merge ? { ...cloud.get(ref.path), ...data } : { ...data });
      return new Promise(r => setTimeout(r, Math.random() * 12));
    },
    deleteDoc: async ref => { cloud.delete(ref.path); },
    getDoc: async ref => snapOf(ref.path),
    getDocs: async c => ({ docs: [...cloud.keys()].filter(p => p.startsWith(c.path + '/') && p.split('/').length === c.path.split('/').length + 1).map(snapOf) }),
  };
  let clock = 1000;
  const device = (dev, uid = 'moi') => T.createTexts({ fs, db: {}, uid, dev, now: () => ++clock });
  const docOf = text => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { align: null }, content: [{ type: 'text', text }] }] });
  const words = d => d.content.map(b => (b.content || []).map(x => x.text).join('')).join(' ').trim().split(/\s+/).length;
  const save = (t, ch, text) => t.save(ch, { doc: docOf(text), w: words(docOf(text)), c: text.length, title: 'Chapitre' });
  const textIn = rec => rec.doc.content[0].content[0].text;
  const long = 'La recherche avance par petites touches, et chaque journée ajoute quelques lignes. '.repeat(400);

  // Sur l'appareil seulement : rien ne part
  const a = device('appareila');
  await a.open();
  assert.equal(a.volatile, true, 'ici, pas de base : les textes tiennent en mémoire');
  await a.setMode('device');
  await save(a, 'c1', long);
  assert.equal(await a.push('c1'), 'device');
  assert.equal(cloud.size, 0);

  // Dans le compte : compressé, relu à l'identique sur un autre appareil
  await a.setMode('account', { all: true });
  assert.equal(await a.push('c1'), 'saved');
  assert.equal(await a.push('c1'), 'clean');
  assert.equal(await a.push('nulle-part'), 'none');
  const stored = cloud.get('users/moi/texts/c1');
  assert.ok(stored.z instanceof Bytes && stored.body === undefined, 'compressé');
  assert.ok(stored.z.u.length < long.length / 4, `${stored.z.u.length} octets pour ${long.length} caractères`);
  const b = device('appareilb');
  await b.open();
  await b.setMode('account');
  const first = await b.refresh('c1');
  assert.deepEqual([first.kind, textIn(first.rec)], ['first', long]);
  assert.equal((await b.refresh('c1')).kind, 'none', 'rien de neuf la seconde fois');

  // Des envois rapprochés partent dans l'ordre : le dernier texte est celui qui reste
  calls.length = 0;
  const sends = [];
  for (let i = 1; i <= 6; i++) { await save(a, 'c1', `${long} version ${i}`); sends.push(a.push('c1')); }
  await Promise.all(sends);
  const revs = calls.filter(c => c[0] === 'users/moi/texts/c1').map(c => c[1]);
  assert.deepEqual(revs, revs.slice().sort((x, y) => x - y), 'numéros croissants');
  const upd = await b.refresh('c1');
  assert.equal(upd.kind, 'remote');
  assert.match(textIn(upd.rec), /version 6$/);

  // Les deux ont écrit : le plus récent reste, l'autre entre dans l'historique, ici et dans le compte
  await save(b, 'c1', 'Écrit sur B, plus tôt.');
  await save(a, 'c1', 'Écrit sur A, plus tard.');
  await a.push('c1');
  const clash = await b.refresh('c1');
  assert.deepEqual([clash.kind, textIn(clash.rec)], ['took', 'Écrit sur A, plus tard.']);
  const [lost] = await b.versions('c1');
  assert.equal(lost.n, 'Cet appareil, avant la mise à jour');
  assert.equal((await b.version('c1', lost.id)).content[0].content[0].text, 'Écrit sur B, plus tôt.');
  await b.push('c1');
  const seen = await a.refresh('c1');
  assert.equal(textIn(seen.rec), 'Écrit sur A, plus tard.');
  assert.ok((await a.versions('c1')).some(v => v.id === lost.id), 'l\'autre appareil voit la copie');
  assert.equal((await a.version('c1', lost.id)).content[0].content[0].text, 'Écrit sur B, plus tôt.', 'et peut la relire');

  // Une réponse tardive du compte (un état déjà repris) ne passe pas pour l'écriture d'un autre appareil
  const bold = text => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { align: null }, content: [{ type: 'text', marks: [{ type: 'strong' }], text }] }] });   // la forme de l'éditeur
  const saveBold = (t, text) => t.save('c5', { doc: bold(text), w: words(bold(text)), c: text.length, title: 'Gras' });
  await saveBold(a, 'En gras.');
  await a.push('c5');
  const stale = cloud.get('users/moi/texts/c5');
  assert.equal((await b.refresh('c5')).kind, 'first');
  await a.snapshot('c5', 'named', 'Première phrase');
  await a.push('c5');
  assert.equal((await b.refresh('c5')).kind, 'none', 'même texte, seules les versions changent : rien ne bouge à l\'écran');
  assert.deepEqual((await b.versions('c5')).map(v => v.n), ['Première phrase']);
  const base = cloud.get('users/moi/texts/c5');
  await saveBold(b, 'En gras, puis davantage.');
  await b.push('c5');
  for (const old of [stale, base]) assert.equal((await b.merge('c5', old)).kind, 'none', 'un état d\'avant n\'est pas un conflit');
  assert.equal((await b.versions('c5')).length, 1, 'et n\'encombre pas l\'historique');
  // Un texte supprimé puis recommencé sur le premier appareil repart au numéro 1 : il est plus récent, il arrive quand même
  const again = device('appareila');
  await again.open();
  await again.setMode('account');
  const before = cloud.get('users/moi/texts/c5');
  await saveBold(again, 'Recommencé depuis zéro.');
  await again.push('c5');
  assert.equal(cloud.get('users/moi/texts/c5').rev, 1);
  const b2 = device('appareilb2');
  await b2.open();
  await b2.setMode('account');
  await b2.merge('c5', base);
  assert.equal((await b2.refresh('c5')).kind, 'took');
  assert.equal(textIn(await b2.load('c5')), 'Recommencé depuis zéro.');
  cloud.set('users/moi/texts/c5', before);
  // Un troisième appareil resté hors ligne écrit par-dessus : là, c'est un vrai conflit, et rien ne se perd
  const c = device('appareilc');
  await c.open();
  await c.setMode('account');
  await saveBold(c, 'Écrit hors ligne sur C.');
  await c.push('c5');
  assert.equal(textIn(await b.load('c5')), 'En gras, puis davantage.');
  assert.equal((await b.refresh('c5')).kind, 'took');
  assert.equal(textIn(await b.load('c5')), 'Écrit hors ligne sur C.');
  const [mineB] = await b.versions('c5');
  assert.equal((await b.version('c5', mineB.id)).content[0].content[0].text, 'En gras, puis davantage.');

  // Nommer, retirer une version : le compte suit
  const kept1 = await a.snapshot('c1', 'named', 'Envoyé');
  await a.push('c1');
  assert.ok(cloud.has(`users/moi/texts/c1/v/${kept1.id}`));
  await a.renameVersion('c1', kept1.id, 'Envoyé le 20');
  await a.push('c1');
  assert.equal(cloud.get(`users/moi/texts/c1/v/${kept1.id}`).n, 'Envoyé le 20');
  assert.ok(cloud.get(`users/moi/texts/c1/v/${kept1.id}`).z, 'renommer ne touche pas au texte');
  await a.removeVersion('c1', kept1.id);
  await a.push('c1');
  assert.equal(cloud.has(`users/moi/texts/c1/v/${kept1.id}`), false);
  assert.equal(cloud.get('users/moi/texts/c1').vers.some(v => v.id === kept1.id), false);

  // Un texte avec un tableau change de forme : une version du site qui ne sait pas les afficher n'y touchera pas
  {
    const withTable = { type: 'doc', content: [{ type: 'table', content: [{ type: 'table_row', content: ['a', 'b'].map(x => ({ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph', attrs: { align: null }, content: [{ type: 'text', text: x }] }] })) }] }, { type: 'paragraph', attrs: { align: null } }] };
    await a.save('ct', { doc: docOf('Un mot sur "type":"table", écrit dans le texte.'), w: 8, c: 40, title: 'T' });
    await a.push('ct');
    assert.equal(cloud.get('users/moi/texts/ct').v, 1, 'un texte qui en parle seulement garde la première forme');
    await a.save('ct', { doc: withTable, w: 2, c: 2, title: 'T' });
    const ver = await a.keep('ct', withTable, 2, 'Avec tableau');
    await a.push('ct');
    assert.equal(cloud.get('users/moi/texts/ct').v, 2);
    assert.equal(cloud.get(`users/moi/texts/ct/v/${ver.id}`).v, 2);
    const other = device('appareilt');
    await other.open();
    await other.setMode('account');
    assert.equal((await other.refresh('ct')).kind, 'first');
    assert.deepEqual((await other.load('ct')).doc, withTable, 'relu à l\'identique sur un autre appareil');
    await a.save('ct', { doc: docOf('Sans tableau.'), w: 2, c: 13, title: 'T' });
    await a.push('ct');
    assert.equal(cloud.get('users/moi/texts/ct').v, 1, 'le tableau retiré, toutes les versions le lisent');
  }

  // Un texte qui cite, qui porte une bibliographie ou des petites capitales prend la forme 4. Les autres gardent la leur :
  // un appareil resté sur la version 6.4.0 les ouvre comme avant
  {
    const csl = JSON.stringify({ citationID: 'aaaaaaaa', properties: {}, citationItems: [{ id: 1, uris: ['http://zotero.org/users/1/items/A'], itemData: { id: 1, type: 'book', title: 'Les ponts' } }] });
    const cited = { type: 'text', text: '(Dupont, 2020)', marks: [{ type: 'cite', attrs: { csl } }] };
    const inPara = (content, attrs = {}) => ({ type: 'doc', content: [{ type: 'paragraph', attrs: { align: null, ...attrs }, content }] });
    const word = (text, ...marks) => ({ type: 'text', text, ...(marks.length ? { marks } : {}) });
    const shapes = [
      ['une citation', inPara([word('Un fait '), cited]), 4],
      ['une citation dans une note', inPara([word('Un fait'), { type: 'footnote', content: [cited] }]), 4],
      ['des petites capitales', inPara([word('Dupont', { type: 'smallcaps' })]), 4],
      ['une bibliographie', inPara([word('Dupont, A. (2020). Les ponts.')], { bib: true }), 4],
      ['un texte qui en parle', inPara([word('"type":"cite", "type":"smallcaps" et "bib":true')]), 1],
      ['du gras et une note', inPara([word('Un mot', { type: 'strong' }), { type: 'footnote', content: [word('Une note.')] }]), 1],
      ['un tableau', { type: 'doc', content: [{ type: 'table', content: [{ type: 'table_row', content: ['a', 'b'].map(x => ({ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [{ type: 'paragraph', attrs: { align: null }, content: [word(x)] }] })) }] }, { type: 'paragraph', attrs: { align: null } }] }, 2],
      ['une police', inPara([word('Un mot', { type: 'font', attrs: { name: 'Garamond' } })]), 3],
      ['un retrait', inPara([word('Un mot')], { ind: 2 }), 3],
    ];
    const late = version640 && version640.texts.createTexts({ fs, db: {}, uid: 'moi', dev: 'appareil640', now: () => ++clock });
    if (late) { await late.open(); await late.setMode('account'); }
    for (const [name, doc, v] of shapes) {
      await a.save('cf', { doc, w: 3, c: 20, title: 'T' });
      await a.push('cf');
      assert.equal(cloud.get('users/moi/texts/cf').v, v, `${name} : forme ${v}`);
      if (!late) continue;
      const r = await late.refresh('cf');
      if (v === 4) assert.equal(r.kind, 'blocked', `${name} : la 6.4.0 n'y touche pas`);
      else assert.deepEqual((await late.load('cf')).doc, (await a.load('cf')).doc, `${name} : la 6.4.0 le lit à l'identique`);
    }

    // La version 6.4.0 face à un texte qui cite : rien n'est écrit par-dessus, aucune image n'est effacée
    await a.save('cc', { doc: inPara([word('Un fait '), cited, word('.')]), w: 4, c: 23, title: 'T' });
    await a.push('cc');
    const mine = cloud.get('users/moi/texts/cc');
    assert.equal(mine.v, 4);
    if (late) {
      await save(late, 'cc', 'Une vieille copie de ce texte.');
      assert.equal((await late.refresh('cc')).kind, 'blocked');
      assert.equal(await late.push('cc'), 'blocked');
      await late.sync();
      assert.equal(cloud.get('users/moi/texts/cc'), mine, 'le texte du compte n\'a pas bougé');
      assert.equal(await late.imagesUsed(), null, 'elle ne sait pas quelles images il montre : elle n\'en efface aucune');
      // Hors connexion, elle ne peut rien vérifier : sa vieille copie finit par arriver dans le compte. Ici, rien ne se perd
      const blind = version640.texts.createTexts({ fs, db: {}, uid: 'moi', dev: 'horsligne640', now: () => ++clock });
      await blind.open();
      await blind.setMode('account');
      for (let i = 1; i <= mine.rev + 2; i++) { await save(blind, 'cc', `Une vieille copie, reprise ${i} fois.`); await blind.push('cc'); }
      assert.ok(cloud.get('users/moi/texts/cc').rev > mine.rev);
      assert.equal((await a.refresh('cc')).kind, 'took');
      const [copy] = await a.versions('cc');
      assert.equal(copy.n, 'Cet appareil, avant la mise à jour');
      assert.deepEqual((await a.version('cc', copy.id)).content[0].content[1], cited, 'le texte et ses références sont dans l\'historique');
      await a.push('cc');
      assert.ok(cloud.has(`users/moi/texts/cc/v/${copy.id}`), 'et dans celui du compte');
    }

    // Des citations remises en forme changent la longueur du texte, pas ce qui a été écrit : le repère du jour suit, dans le même geste
    await a.save('cb', { doc: docOf('Un texte.'), w: 2, c: 9, title: 'T' });
    await a.patch('cb', { base: { d: '2026-12-24', pg: 2, w: 500, a: 1, r: 0, c: 0 } });
    await a.save('cb', { doc: docOf('Un texte plus long.'), w: 4, c: 19, title: 'T', by: { pg: 0.5, w: -20 } });
    assert.deepEqual((await a.load('cb')).base, { d: '2026-12-24', pg: 2.5, w: 480, a: 1, r: 0, c: 0 });
    await a.save('cb', { doc: docOf('Un texte encore plus long.'), w: 5, c: 26, title: 'T' });
    assert.equal((await a.load('cb')).base.pg, 2.5, 'écrire, ensuite, ne le touche plus');
    for (const ch of ['cf', 'cc', 'cb']) await a.remove(ch);
  }

  // Un passage va d'un texte à l'autre : les deux s'enregistrent ensemble, ou aucun
  {
    const rec = async (t, ch) => (await t.load(ch)) || null;
    const put = (ch, was, text, title) => ({ ch, was, doc: docOf(text), w: words(docOf(text)), c: text.length, title, base: { d: '2026-12-20', w: 1 } });
    await save(a, 'm1', 'Ce qui part et ce qui reste.');
    await a.push('m1');
    const from = await rec(a, 'm1');
    assert.equal(await a.together([put('m2', null, 'Ce qui part.', 'Arrivée'), put('m1', from, 'Ce qui reste.', 'Départ')]), true);
    assert.deepEqual([textIn(await rec(a, 'm1')), textIn(await rec(a, 'm2')), (await rec(a, 'm2')).title], ['Ce qui reste.', 'Ce qui part.', 'Arrivée']);
    const moved = await rec(a, 'm2');
    assert.deepEqual([moved.dirty, moved.tr === moved.at, moved.base.w], [true, true, 1], 'à envoyer, et déjà suivi : ce n\'est pas de l\'écriture');
    // L'un des deux a changé depuis qu'on l'a lu : rien ne s'écrit
    await save(a, 'm1', 'Ce qui reste, retouché.');
    assert.equal(await a.together([put('m2', moved, 'Autre chose.', 'Arrivée'), put('m1', from, 'Écrasé.', 'Départ')]), false);
    assert.equal(await a.together([put('m2', null, 'Autre chose.', 'Arrivée')]), false, 'un texte que l\'on croyait absent');
    assert.deepEqual([textIn(await rec(a, 'm1')), textIn(await rec(a, 'm2'))], ['Ce qui reste, retouché.', 'Ce qui part.']);
    // Vidé exprès : il part vers le compte, et le compte ne le remplit pas de nouveau
    const sent = await a.post('m1');
    assert.deepEqual([Object.keys(sent), await sent.sent], [['sent'], 'saved'], 'l\'envoi est lancé, puis fait');
    const full = cloud.get('users/moi/texts/m1');
    const last = await rec(a, 'm1');
    assert.equal(await a.together([put('m2', await rec(a, 'm2'), 'Ce qui part. Ce qui reste, retouché.', 'Arrivée'), { ...put('m1', last, '', 'Départ'), doc: { type: 'doc', content: [{ type: 'paragraph', attrs: { align: null } }] }, w: 0, c: 0 }]), true);
    assert.equal((await rec(a, 'm1')).out, true);
    assert.equal((await a.merge('m1', full)).kind, 'none', 'le texte d\'avant ne revient pas');
    await a.sync();
    await a.push('m1');
    await a.push('m2');
    assert.deepEqual([cloud.get('users/moi/texts/m1').w, cloud.get('users/moi/texts/m2').w > 0], [0, true]);
    // Un texte écrit sans savoir qu'un passage l'avait quitté, ou rejoint : la reprise le dit, une fois, et rien ne se perd
    {
      const near = device('appareilm');
      const farther = device('appareiln');
      const said = [];
      near.onMerge(mv => said.push(mv));
      for (const t of [near, farther]) { await t.open(); await t.setMode('account'); }
      await save(near, 'n1', 'Contexte et suite.');
      await near.push('n1');
      await farther.refresh('n1');
      const old = await near.load('n1');
      assert.equal(await near.together([put('n2', null, 'Contexte.', 'Arrivée'), put('n1', old, 'Suite.', 'Départ')], { ids: ['s1'], froms: ['n1'] }), true);
      await near.push('n2');
      await near.push('n1');
      const { mv } = cloud.get('users/moi/texts/n1');
      assert.deepEqual([mv.s1[1], T.movedAt(mv, 's1') > 0, T.movedAt(mv, 's2'), cloud.get('users/moi/texts/n2').mv], ['n1', true, 0, mv], 'le même moment dans les deux textes');
      // L'autre appareil a écrit hors ligne, et ses envois passent par-dessus
      for (const text of ['Contexte et suite, encore.', 'Contexte et suite, encore un peu.']) { await save(farther, 'n1', text); await farther.push('n1'); }
      assert.equal(cloud.get('users/moi/texts/n1').mv, undefined);
      assert.equal((await near.refresh('n1')).kind, 'took');
      assert.deepEqual([(await near.load('n1')).mv, said], [{}, [mv]], 'une version dit ce qu\'elle sait, pas plus');
      assert.deepEqual((await near.versions('n1')).map(v => v.n), ['Cet appareil, avant la mise à jour'], 'ce que ce texte-là ignorait se garde');
      await near.refresh('n1');
      assert.equal(said.length, 1, 'une seule fois');
      const heard = [];
      farther.onMerge(x => heard.push(x));
      assert.equal((await farther.refresh('n2')).kind, 'first');
      assert.deepEqual(heard, [mv]);
      // Un texte retouché par un appareil qui le savait : rien à en dire
      await save(farther, 'n2', 'Tout autre chose.');
      await farther.push('n2');
      assert.equal((await near.refresh('n2')).kind, 'remote');
      assert.deepEqual([said.length, T.latest({ a: [2, 'x'] }, { a: [1, 'y'], b: [3, 'z'], c: 4 })], [1, { a: [2, 'x'], b: [3, 'z'] }]);
      // Entre les reprises et les envois, ce qui reste à remettre en place
      await save(near, 'n1', 'Suite, ici.');
      await save(near, 'n9', 'Un autre.');
      let seen = null;
      await near.sync(async () => { seen = cloud.has('users/moi/texts/n9'); });
      assert.deepEqual([seen, cloud.has('users/moi/texts/n9')], [false, true]);
      // Avant un changement du plan : la version gardée à l'ouverture le devient, sans copie de plus
      await near.snapshot('n9', 'open');
      await near.snapshot('n9', 'plan');
      assert.deepEqual((await near.versions('n9')).map(v => v.k), ['plan']);
      for (const x of ['n1', 'n2', 'n9']) await near.remove(x);
    }
    // Sur l'autre appareil, il se vide aussi ; et dès qu'on y écrit, il redevient un texte comme un autre
    const far = device('appareilz');
    await far.open();
    await far.setMode('account');
    await far.refresh('m2');
    assert.equal(textIn(await rec(far, 'm2')), 'Ce qui part. Ce qui reste, retouché.');
    await save(a, 'm1', 'On recommence ici.');
    assert.equal((await rec(a, 'm1')).out, undefined);
    // La version prise avant a sa place dans l'historique ; un texte trop long pour le compte se voit avant d'y toucher
    const before = await a.snapshot('m2', 'plan');
    assert.equal((await a.versions('m2')).find(v => v.id === before.id).k, 'plan');
    const at = Date.UTC(2026, 11, 20, 12, 0);
    const old = [['va', 'auto', 0], ['vp', 'plan', 4 * 60000], ['vb', 'auto', 8 * 60000]].map(([id, k, m]) => ({ id: id.padEnd(9, '0'), t: at - 5 * HOUR - 10 * 60000 - m, w: 5, n: '', k }));
    assert.deepEqual(T.thinVersions(old, at).map(id => id.slice(0, 2)), ['vb'], 'elle ne laisse pas sa place à une version automatique');
    assert.equal(await a.fits(docOf(long)), true);
  }

  // Un texte du compte illisible ici (site plus récent ailleurs, contenu abîmé) n'est jamais remplacé
  for (const bad of [{ v: 99, body: '{}' }, { v: 1, z: Bytes.fromUint8Array(new Uint8Array([1, 2, 3])) }, { v: 1, body: 'pas du JSON' }]) {
    const doc = { ...bad, rev: 50, at: 1, w: 9, c: 9, dev: 'x', title: 'T', vers: [] };
    cloud.set('users/moi/texts/c2', doc);
    await save(a, 'c2', 'Texte d\'ici.');
    assert.equal((await a.refresh('c2')).kind, 'blocked');
    assert.equal(await a.push('c2'), 'blocked');
    assert.equal(cloud.get('users/moi/texts/c2'), doc, 'le texte du compte n\'a pas bougé');
    assert.equal(textIn(await a.load('c2')), 'Texte d\'ici.', 'celui de l\'appareil non plus');
  }

  // Chacun ses textes, et tout s'efface quand on le demande
  const other = device('appareila', 'toi');
  await other.open();
  await other.setMode('account');
  assert.equal(await other.load('c1'), null);
  await save(other, 'c1', 'À moi seul.');
  await other.push('c1');
  await a.wipeCloud();
  await a.wipeLocal();
  assert.deepEqual([...cloud.keys()], ['users/toi/texts/c1'], 'versions comprises, et rien de l\'autre compte');
  assert.equal((await a.all()).size, 0);
}
// ── Un appareil resté sans réseau écrit par-dessus les autres : rien ne disparaît (texts.js) ──
{
  const T = await import('../texts.js');
  class Bytes { constructor(u) { this.u = u; } static fromUint8Array(u) { return new Bytes(u.slice()); } toUint8Array() { return this.u; } }
  const KEY = 'users/moi/texts/c1';
  /** Un compte et ses appareils. Sans réseau, les envois d'un appareil attendent ; ils partent à la file à son retour, sans qu'il ait relu le compte, comme le fait Firestore. */
  const world = () => {
    const cloud = new Map();
    let clock = 1e6;
    const snapOf = p => ({ id: p.split('/').pop(), exists: () => cloud.has(p), data: () => cloud.get(p) });
    const device = async (dev, make = T.createTexts) => {
      const net = { off: false, queue: [] };
      const send = fn => (net.off ? new Promise(r => net.queue.push(() => { fn(); r(); })) : Promise.resolve(fn()));
      const fs = {
        Bytes,
        doc: (db, ...segs) => ({ path: segs.join('/') }),
        collection: (db, ...segs) => ({ path: segs.join('/') }),
        setDoc: (ref, data, opts) => send(() => { cloud.set(ref.path, opts && opts.merge ? { ...cloud.get(ref.path), ...data } : { ...data }); }),
        deleteDoc: ref => send(() => { cloud.delete(ref.path); }),
        getDoc: async ref => { if (net.off) throw new Error('sans réseau'); return snapOf(ref.path); },
        getDocs: async c => ({ docs: [...cloud.keys()].filter(p => p.startsWith(c.path + '/') && p.split('/').length === c.path.split('/').length + 1).map(snapOf) }),
      };
      const t = make({ fs, db: {}, uid: 'moi', dev, now: () => ++clock });
      await t.open();
      await t.setMode('account');
      const text = async () => { const r = await t.load('c1'); return r ? r.doc.content.map(b => (b.content || []).map(x => x.text).join('')).join(' ') : ''; };
      const me = {
        t, net, text,
        /** Écrire un paragraphe de plus, et l'envoyer. */
        async write(line) {
          const r = await t.load('c1');
          const doc = { type: 'doc', content: [...(r ? r.doc.content : []), { type: 'paragraph', attrs: { align: null }, content: [{ type: 'text', text: line }] }] };
          await t.save('c1', { doc, w: 5 * doc.content.length, c: 30, title: 'T' });
          const had = net.queue.length;
          const done = t.push('c1');
          if (!net.off) await done;
          // Sans réseau, l'envoi prend sa place dans la file une fois le texte comprimé : un moment, sur une machine chargée
          for (let i = 0; net.off && net.queue.length === had && i < 2000; i++) await new Promise(r => setTimeout(r, 2));
          await t.snapshot('ailleurs').catch(() => {});             // laisse partir la file d'attente
        },
        /** Retrouver le réseau ou rouvrir l'éditeur : les envois en attente partent, puis l'appareil lit le compte et lui rend ce qu'il doit. */
        async back() {
          await new Promise(r => setTimeout(r, 0));
          net.off = false;
          for (const go of net.queue.splice(0)) go();
          const r = await t.refresh('c1');
          await t.push('c1');
          return r ? r.kind : null;
        },
      };
      return me;
    };
    /** Tout ce que le compte sait rendre : le texte, et les versions de sa liste. */
    const kept = async () => {
      const reader = await device('lecteur');
      await reader.t.refresh('c1');
      const all = [await reader.text()];
      for (const v of await reader.t.versions('c1')) { const d = await reader.t.version('c1', v.id); if (d) all.push(d.content.map(b => (b.content || []).map(x => x.text).join('')).join(' ')); }
      return all;
    };
    return { cloud, device, kept };
  };

  // Le matin à l'ordinateur, qu'on ferme ; le téléphone, sans réseau, écrit aussi ; son envoi arrive ensuite avec un numéro plus grand
  for (const [name, make] of [['à jour', T.createTexts], ...(version640 ? [['resté en 6.4.0', version640.texts.createTexts]] : [])]) {
    const { cloud, device, kept } = world();
    const pc = await device('ordinateur');
    await pc.write('Le début du chapitre.');
    const tel = await device('telephone', make);
    await tel.back();
    tel.net.off = true;
    await pc.write('Toute la page du matin.');
    await tel.write('Dans le train, un passage.');
    await tel.write('Dans le train, un second passage.');
    await tel.back();
    assert.ok(cloud.get(KEY).rev > 2 && cloud.get(KEY).dev === 'telephone', 'le compte n\'a plus que le texte du téléphone');
    assert.equal(await pc.back(), 'took', `un téléphone ${name} : la page du matin est gardée`);
    assert.match(await pc.text(), /second passage/);
    const [copy] = await pc.t.versions('c1');
    assert.equal(copy.n, 'Cet appareil, avant la mise à jour');
    assert.ok((await kept()).some(x => /Toute la page du matin/.test(x)), 'dans le compte aussi, et dans sa liste');
    // Le téléphone reçoit la suite sans autre message, et rien ne tourne en rond
    assert.equal(await tel.back(), 'none');
    assert.equal(await pc.back(), 'none');
  }
  // L'inverse : l'ordinateur a écrit après le téléphone. Son texte reste, celui du téléphone est dans l'historique
  {
    const { device, kept } = world();
    const pc = await device('ordinateur');
    await pc.write('Le début du chapitre.');
    const tel = await device('telephone');
    await tel.back();
    tel.net.off = true;
    await tel.write('Dans le train.');
    await tel.write('Encore dans le train.');
    await pc.write('Le soir, au bureau.');
    await tel.back();
    assert.equal(await pc.back(), 'kept');
    assert.match(await pc.text(), /Le soir, au bureau/);
    assert.ok((await kept()).some(x => /Encore dans le train/.test(x)));
    assert.equal(await tel.back(), 'remote', 'le téléphone reprend le texte sans faux conflit : ce qu\'il a écrit est déjà dans l\'historique');
  }
  // Un relais ordinaire entre trois appareils, chacun ouvert après l'autre : jamais de conflit, même en coupant ou en corrigeant une phrase
  {
    const { device } = world();
    const [a, b, c] = [await device('appareila'), await device('appareilb'), await device('appareilc')];
    const edit = async (d, from, to) => {
      const r = await d.t.load('c1');
      await d.t.save('c1', { doc: JSON.parse(JSON.stringify(r.doc).replace(from, to)), w: 9, c: 9, title: 'T' });
      await d.t.push('c1');
    };
    await a.write('Une phrase du bureau.');
    const kinds = [];
    for (let i = 0; i < 4; i++) {
      kinds.push(await b.back()); await edit(b, 'phrase', 'ligne'); await b.write(`Au téléphone ${'x'.repeat(i + 1)}.`);
      kinds.push(await c.back()); await edit(c, 'ligne', 'phrase'); await c.write(`À la maison ${'y'.repeat(i + 1)}.`);
      kinds.push(await a.back()); await a.write(`Au bureau ${'z'.repeat(i + 1)}.`);
    }
    assert.deepEqual([...new Set(kinds)].sort(), ['first', 'remote'], kinds.join(' '));
    for (const d of [a, b, c]) assert.equal((await d.t.versions('c1')).length, 0, 'rien n\'encombre l\'historique');
    // Un envoi qui ne porte que sur la liste des versions ne fait pas passer le texte pour neuf
    await b.back(); await c.back();
    c.net.off = true;
    await a.t.snapshot('c1', 'named', 'Rendu'); await a.t.push('c1');
    await b.back();
    await c.write('Sans avoir vu cette liste.');
    await c.back();
    assert.deepEqual([await a.back(), await b.back()], ['remote', 'remote']);
  }
  // Un texte reçu d'un appareil qu'on n'a plus (effacé, perdu) : celui qui l'a encore le met à l'abri quand un autre écrit par-dessus
  {
    const { device, kept } = world();
    const [a, b, c] = [await device('appareila'), await device('appareilb'), await device('appareilc')];
    await a.write('Le début.');
    await b.back(); await c.back();
    c.net.off = true;
    await b.write('Écrit à la bibliothèque, puis l\'ordinateur est rendu.');
    assert.equal(await a.back(), 'remote');
    await c.write('Hors ligne.'); await c.write('Toujours hors ligne.');
    await c.back();
    assert.equal(await a.back(), 'took');
    assert.ok((await kept()).some(x => /bibliothèque/.test(x)));
  }
  // La fiche vient d'une page restée ouverte dans une version d'avant : sa lignée date, ce sont les phrases qui font foi
  {
    const { device } = world();
    const [a, b] = [await device('appareila'), await device('appareilb')];
    await a.write('Le début.');
    const { line } = await a.t.load('c1');
    await b.back();
    b.net.off = true;
    await a.write('Une page écrite dans l\'ancienne version.');
    await a.t.patch('c1', { line });
    await b.write('Hors ligne.'); await b.write('Encore.');
    await b.back();
    assert.equal(await a.back(), 'took');
  }
  // Au hasard : trois appareils, chacun avec ou sans réseau. Quand tous ont retrouvé le réseau, chaque ligne écrite se lit encore depuis le compte
  let seed = 7;
  const rnd = n => { seed = (Math.imul(seed, 1103515245) + 12345) >>> 0; return (seed >>> 8) % n; };
  let clashes = 0;
  for (let run = 0; run < 60; run++) {
    const { device, kept } = world();
    const all = [await device('appareila'), await device('appareilb'), await device('appareilc')];
    const lines = [];
    const add = async d => { const l = `Ligne ${'abcdefghij'[rnd(10)]}${'klmnopqrst'[rnd(10)]}${'uvwxyzabcd'[rnd(10)]}${String.fromCharCode(97 + (lines.length % 26))}${String.fromCharCode(97 + Math.floor(lines.length / 26))} écrite.`; lines.push(l); await d.write(l); };
    await add(all[0]);
    for (const d of all) await d.back();
    for (let i = 0; i < 16; i++) {
      const d = all[rnd(3)];
      const what = rnd(10);
      if (what < 5) await add(d);
      else if (what < 7) d.net.off = true;
      else if (/took|kept/.test(await d.back())) clashes++;
    }
    for (let i = 0; i < 3; i++) for (const d of all) if (/took|kept/.test(await d.back())) clashes++;
    const texts = await kept();
    for (const l of lines) assert.ok(texts.some(x => x.includes(l)), `tirage ${run} : « ${l} » a disparu`);
    assert.equal(new Set(await Promise.all(all.map(d => d.text()))).size, 1, `tirage ${run} : les trois appareils montrent le même texte`);
  }
  assert.ok(clashes > 20, `des conflits ont bien eu lieu : ${clashes}`);
}
console.log('texts.js : textes, versions et deux appareils OK');

// ── La feuille : polices, tailles, couleurs, retraits, images (paper.js) ───
{
  const P = await import('../paper.js');
  const { openZip } = await import('../zip.js');
  const m = (type, attrs) => (attrs ? { type, attrs } : { type });
  const t = (text, ...marks) => (marks.length ? { type: 'text', text, marks } : { type: 'text', text });
  const p = (attrs, ...content) => ({ type: 'paragraph', attrs, content });
  const doc = (...content) => P.cleanDoc({ type: 'doc', content });
  const ID = 'abcdefgh12345678';
  const fig = (attrs = {}, ...caption) => ({ type: 'figure', attrs: { id: ID, w: 60, align: null, nw: 800, nh: 400, alt: '', ...attrs }, ...(caption.length ? { content: caption } : {}) });
  const lorem = n => Array.from({ length: n }, (_, i) => ['la', 'recherche', 'montre', 'que', 'les', 'données'][i % 6]).join(' ') + '.';

  // Marques : seules les valeurs proposées passent, dans un ordre fixe
  const marked = doc(p({ align: 'justify', ind: 2 },
    t('a', m('strong'), m('font', { name: 'Garamond' }), m('size', { z: 14.2 }), m('color', { c: 'b3261e' }), m('highlight', { color: 'green' })),
    t('b', m('font', { name: 'Comic Sans' }), m('size', { z: 900 }), m('color', { c: 'red' }), m('highlight', { color: 'x"y' })),
    t('c', m('color', { c: '000000' }))));
  assert.deepEqual(marked.content[0], { type: 'paragraph', attrs: { align: 'justify', ind: 2 }, content: [
    t('a', m('font', { name: 'Garamond' }), m('size', { z: 14 }), m('color', { c: 'B3261E' }), m('strong'), m('highlight', { color: 'green' })),
    t('b', m('highlight', { color: null })), t('c')] });
  assert.deepEqual(P.cleanDoc(marked), marked, 'nettoyer deux fois ne change rien');
  assert.deepEqual(doc(p({ align: null, ind: 99 }, t('x'))).content[0].attrs, { align: null, ind: P.MAX_IND });
  assert.deepEqual(doc(p({ align: null, ind: 0 }, t('x'))).content[0].attrs, { align: null }, 'sans retrait, rien n\'est écrit');
  assert.deepEqual(doc({ type: 'blockquote', content: [p({ align: null, ind: 3 }, t('x'))] }).content[0].content[0].attrs, { align: null }, 'le retrait se règle au niveau du texte');

  // Images : un bloc à part, une légende d'une ligne ; ailleurs qu'au niveau du texte, il en reste la légende
  const withFig = doc(p({ align: null }, t('Avant.')), fig({ align: 'middle', w: 300, alt: 'Une carte' }, t('Figure 1 : '), t('la ville', m('em')), { type: 'footnote', content: [t('non')] }), p({ align: null }, t('Après.')));
  assert.deepEqual(withFig.content[1], { type: 'figure', attrs: { id: ID, w: 100, align: null, nw: 800, nh: 400, alt: 'Une carte' }, content: [t('Figure 1 : '), t('la ville', m('em'))] });
  assert.deepEqual(P.imagesOf(withFig), [ID]);
  assert.deepEqual(doc(fig({ id: '../x' }, t('Légende'))).content, [{ type: 'paragraph', attrs: { align: null }, content: [t('Légende')] }], 'image sans identifiant sûr');
  assert.deepEqual(doc({ type: 'blockquote', content: [fig({}, t('Légende'))] }).content[0].content[0].content, [t('Légende')]);
  assert.deepEqual(P.flat(withFig).map(x => x.kind), ['body', 'figure', 'body']);
  assert.equal(P.count(withFig).words, 6, 'la légende compte (Figure, 1, la, ville)');

  // Pages : la police, la taille et les images prennent leur vraie place
  const base = P.measure(doc(...Array.from({ length: 30 }, () => p({ align: null }, t(lorem(80))))), P.LAYOUT).pages;
  const big = P.measure(doc(...Array.from({ length: 30 }, () => p({ align: null }, t(lorem(80), m('size', { z: 18 }))))), P.LAYOUT).pages;
  const small = P.measure(doc(...Array.from({ length: 30 }, () => p({ align: null }, t(lorem(80), m('font', { name: 'Garamond' }))))), P.LAYOUT).pages;
  const inset = P.measure(doc(...Array.from({ length: 30 }, () => p({ align: null, ind: 4 }, t(lorem(80))))), P.LAYOUT).pages;
  assert.ok(big > base * 1.9 && small < base && inset > base * 1.3, `${base} · corps 18 : ${big} · Garamond : ${small} · retrait : ${inset}`);
  const only = P.measure(doc(fig({ w: 100, nw: 1000, nh: 1000 })), P.LAYOUT);
  assert.ok(!only.empty && only.pages > 0.6 && only.pages < 0.75, `une image carrée de 16 cm : ${only.pages}`);
  const said = [p({ align: null }, t(lorem(120))), fig({ w: 50, nw: 1000, nh: 1000 }, t('Légende')), p({ align: null }, t(lorem(120)))];
  const bare = P.measure(doc(said[0], said[2]), P.LAYOUT);
  const lit = P.measure(doc(...said), P.LAYOUT);
  assert.ok(lit.pages - bare.pages > 0.3 && lit.pages - bare.pages < 0.5, `avec une image : ${lit.pages} pages ; sans : ${bare.pages}`);
  const capped = P.figSize(P.sheetOf(P.LAYOUT), { w: 100, nw: 100, nh: 1000 });
  assert.ok(capped.h <= 700 * 0.86 + 1 && Math.abs(capped.h / capped.w - 10) < 0.01, 'une image très haute tient sur une page');
  const two = P.measure(doc(fig({ w: 100, nw: 1000, nh: 1000 }), fig({ w: 100, nw: 1000, nh: 1000 }, t('Légende'))), P.LAYOUT);
  assert.equal(two.total, 2, 'une image ne se coupe pas');

  // Exports
  const png = Uint8Array.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0, 1, 2, 3]);
  const book = { title: '', chapters: [{ title: 'Carte', doc: doc(...marked.content, ...withFig.content, fig({ align: 'right' })) }], images: new Map([[ID, { bytes: png, type: 'image/png' }]]) };
  assert.match(P.toText(book), /Avant\.\n\n\[Image : Figure 1 : la ville\]\n\nAprès\.\n\n\[Image\]/);
  assert.match(P.toMarkdown(book), /!\[Figure 1 : \*la ville\*\]\(image-1\)\n\nAprès\.\n\n!\[\]\(image-2\)/);
  const html = P.toHtmlBody(book, P.LAYOUT);
  assert.match(html, /<p style="text-align:justify;margin-left:70\.8pt">/);
  assert.match(html, /<span style="font-family:'Garamond', 'EB Garamond'[^"]*;font-size:14pt;color:#B3261E"><strong><mark style="background:#CFEFC7">a<\/mark><\/strong><\/span>|<span style="font-family:Garamond/, html);
  assert.match(html, /<figure><img src="data:image\/png;base64,iVBORw0KGgo[^"]*" alt="Une carte" style="width:100%"><figcaption>Figure 1 : <em>la ville<\/em><\/figcaption><\/figure>/);
  assert.match(html, /<figure style="text-align:right">/);
  assert.match(P.toHtmlBody({ ...book, images: null }, P.LAYOUT), /<p class="image-manquante">\[Image\]<\/p>/);
  // Chaque police proposée a son équivalent livré avec le site, ses métriques et ses fichiers
  const { readFileSync, existsSync } = await import('node:fs');
  const { fontOf } = await import('../pages.js');
  const css = readFileSync(new URL('../polices.css', import.meta.url), 'utf8');
  for (const f of P.FACES) {
    assert.ok(P.fontStack(f.name).startsWith(`"${f.name}", `), f.name);
    assert.ok(css.includes(`font-family: '${f.name}'`), `${f.name} : déclarée dans polices.css`);
    assert.ok(fontOf(f.name).avg > 0 && fontOf(f.name).lh > 1, `${f.name} : métriques`);
  }
  for (const [, file] of css.matchAll(/url\('([^']+)'\)/g)) assert.ok(existsSync(new URL(`../${file}`, import.meta.url)), file);

  const bytes = await P.toDocx(book, P.LAYOUT, new Date('2026-12-23T10:00:00Z'));
  const zip = openZip(bytes);
  const main = await zip.text('word/document.xml');
  assert.match(main, /<w:ind w:left="1416"\/><w:jc w:val="both"\/>/);
  assert.match(main, /<w:rFonts w:ascii="Garamond" w:hAnsi="Garamond" w:cs="Garamond"\/><w:b\/><w:color w:val="B3261E"\/><w:sz w:val="28"\/><w:szCs w:val="28"\/><w:shd w:val="clear" w:color="auto" w:fill="CFEFC7"\/>/);
  assert.match(main, /<wp:extent cx="5\d{6}" cy="2\d{6}"\/><wp:docPr id="1" name="Image 1" descr="Une carte"\/>/);
  assert.match(main, /<w:pStyle w:val="Caption"\/><\/w:pPr><w:r><w:t xml:space="preserve">Figure 1 : /);
  assert.equal((main.match(/r:embed="rIdI1"/g) || []).length, 2, 'la même image, deux fois dans le texte, un seul fichier');
  assert.match(await zip.text('word/_rels/document.xml.rels'), /Id="rIdI1"[^>]*relationships\/image" Target="media\/image1\.png"/);
  assert.match(await zip.text('[Content_Types].xml'), /<Default Extension="png" ContentType="image\/png"\/>/);
  assert.deepEqual(await zip.bytes('word/media/image1.png'), png);
  assert.match(await zip.text('word/styles.xml'), /w:styleId="Figure".*w:styleId="Caption"/);

  assert.equal(P.imageType(png), 'image/png');
  assert.equal(P.imageType(Uint8Array.from({ length: 20 }, () => 1)), '', 'un format inconnu (EMF, TIFF) n\'est pas une image pour le navigateur');
  assert.match(P.newImageId(), P.IMG_ID);
  assert.deepEqual(['FFFF00', 'fff3a3', '00FF00', '#CFEFC7', 'CBE6FA', 'FBD5E5', 'FF0000', 'FFFFFF', 'D9D9D9', 'auto', null].map(v => { const h = P.hiliteNear(v); return h && (h[0] || 'yellow'); }),
    ['yellow', 'yellow', 'green', 'green', 'blue', 'pink', 'pink', null, null, null, null], 'le surligneur de Google Docs et les trames de Word retrouvent la couleur la plus proche');
  assert.deepEqual([P.inkOf6('#b3261e'), P.inkOf6('auto'), P.inkOf6('1A1A1A'), P.inkOf6('FFFFFF')], ['B3261E', '', '', ''], 'le noir et le blanc ne sont pas des couleurs de texte');
}
console.log('paper.js : polices, couleurs, images OK');

// ── Les images des textes (images.js), et ce que texts.js en sait ──────────
{
  const P = await import('../paper.js');
  const T = await import('../texts.js');
  const I = await import('../images.js');
  class Bytes { constructor(u) { this.u = u; } static fromUint8Array(u) { return new Bytes(u.slice()); } toUint8Array() { return this.u; } }
  const cloud = new Map();
  const deep = (a, b) => { const o = { ...a }; for (const [k, v] of Object.entries(b)) o[k] = v && typeof v === 'object' && !(v instanceof Bytes) && !Array.isArray(v) ? deep(o[k] || {}, v) : v; return o; };
  const snapOf = p => ({ id: p.split('/').pop(), exists: () => cloud.has(p), data: () => cloud.get(p) });
  let writes = 0;
  const fs = {
    Bytes,
    doc: (db, ...segs) => ({ path: segs.join('/') }), collection: (db, ...segs) => ({ path: segs.join('/') }),
    setDoc: async (ref, data, o) => { writes++; cloud.set(ref.path, o && o.merge ? deep(cloud.get(ref.path) || {}, data) : { ...data }); },
    deleteDoc: async ref => { cloud.delete(ref.path); },
    getDoc: async ref => snapOf(ref.path),
    getDocs: async c => ({ docs: [...cloud.keys()].filter(p => p.startsWith(c.path + '/') && p.split('/').length === c.path.split('/').length + 1).map(snapOf) }),
  };
  let clock = 1e9;
  const now = () => ++clock;
  // Une « image » de n octets : une vraie en-tête PNG, puis du remplissage
  const png = n => { const b = new Uint8Array(n); b.set([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]); b[n - 1] = n % 251; return b; };
  const reduce = async blob => ({ bytes: png(blob.n), type: 'image/png', w: 800, h: 400 });
  const make = (uid, more = {}) => { const im = I.createImages({ fs, db: {}, uid, now, reduce, ...more }); im.setMode('device'); return im; };

  // Ce qu'un fichier dit de lui-même (lieu, date, appareil) est retiré : un PNG sans qu'un point change, un JPEG en le redessinant
  const seg = (m, ...body) => [0xFF, m, 0, body.length + 2, ...body];
  const jpg = (...segs) => new Uint8Array([0xFF, 0xD8, ...segs.flat(), 0xFF, 0xDA, 0, 4, 1, 2, 0xFF, 0xE1, 0, 2, 0xFF, 0xD9]);
  const chunk = (name, n) => [0, 0, 0, n, ...[...name].map(x => x.charCodeAt(0)), ...Array(n).fill(7), 1, 2, 3, 4];
  const pngOf = (...names) => new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A, ...names.flatMap(n => chunk(n, 6))]);
  const plain = jpg(seg(0xE0, 1, 2), seg(0xDB, 3));
  assert.deepEqual(I.bare(plain, 'image/jpeg'), plain, 'rien à retirer : le fichier reste tel quel');
  assert.equal(I.bare(jpg(seg(0xE0, 1, 2), seg(0xE1, 0x45, 0x78, 0x69, 0x66)), 'image/jpeg'), null, 'Exif : à redessiner');
  assert.equal(I.bare(jpg(seg(0xED, 0x50)), 'image/jpeg'), null, 'IPTC : à redessiner');
  const bareOf = (...names) => I.bare(pngOf(...names), 'image/png');
  assert.deepEqual(bareOf('IHDR', 'PLTE', 'IDAT', 'IEND'), pngOf('IHDR', 'PLTE', 'IDAT', 'IEND'));
  assert.deepEqual(bareOf('IHDR', 'tEXt', 'IDAT', 'eXIf', 'tIME', 'IEND'), pngOf('IHDR', 'IDAT', 'IEND'));
  assert.deepEqual(bareOf('IHDR', 'iTXt', 'IDAT', 'IDAT', 'IEND', 'tEXt'), pngOf('IHDR', 'IDAT', 'IDAT', 'IEND'), 'rien après la fin de l\'image');
  assert.equal(bareOf('IHDR', 'IDAT'), null, 'fichier incomplet');
  assert.equal(I.bare(pngOf('IHDR', 'IDAT', 'IEND').subarray(0, 40), 'image/png'), null, 'fichier coupé');

  // Sur l'appareil seulement
  const a = make('moi');
  const one = await a.add({ n: 1000 });
  assert.match(one.id, P.IMG_ID);
  assert.deepEqual([one.w, one.h, await one.state, cloud.size], [800, 400, 'device', 0]);
  assert.match(await a.url(one.id), /^blob:/);
  assert.equal(await a.url(one.id), await a.url(one.id), 'une seule adresse par image');
  assert.equal(await a.url('inconnue12'), '');
  assert.equal(await a.url('../x'), '');

  // Dans le compte : ce qui était sur l'appareil part, une seule fois
  a.setMode('account');
  assert.equal(await a.sync(), 'saved');
  assert.deepEqual(cloud.get('users/moi/images/_index').s, { [one.id]: 1000 });
  assert.deepEqual([cloud.get(`users/moi/images/${one.id}`).t, cloud.get(`users/moi/images/${one.id}`).n], ['image/png', 1000]);
  const before = writes;
  await a.sync();
  assert.equal(writes, before, 'déjà dans le compte : rien ne repart');
  const two = await a.add({ n: 2000 });
  assert.equal(await two.state, 'saved');
  // Un autre appareil la retrouve
  const b = make('moi');
  assert.equal((await b.many([one.id])).size, 0, 'sans compte, elle n\'est pas là');
  b.setMode('account');
  const got = await b.many([one.id, two.id, one.id, 'absente123']);
  assert.deepEqual([[...got.keys()], got.get(one.id).bytes.length, got.get(two.id).type], [[one.id, two.id], 1000, 'image/png']);

  // La place du compte est comptée ; ce qui ne sert plus à aucun texte est retiré d'abord, jamais dans le doute
  let used = null;
  const c = make('plein', { budget: 5000, used: async () => used });
  c.setMode('account');
  const olds = [await c.add({ n: 2000 }), await c.add({ n: 2500 })];
  for (const o of olds) assert.equal(await o.state, 'saved');
  assert.equal(await (await c.add({ n: 1500 })).state, 'full', 'plus de place : elle reste sur l\'appareil');
  assert.equal(cloud.has(`users/plein/images/${olds[0].id}`), true, 'une version illisible : on ne retire rien');
  const c2 = make('plein', { budget: 5000, used: async () => new Set([olds[1].id]) });
  c2.setMode('account');
  clock += 25 * 3600000;
  assert.equal(await (await c2.add({ n: 1500 })).state, 'saved');
  assert.deepEqual([cloud.has(`users/plein/images/${olds[0].id}`), cloud.has(`users/plein/images/${olds[1].id}`)], [false, true]);
  assert.equal(cloud.get('users/plein/images/_index').s[olds[0].id], 0);

  // Le ménage : ce dont plus rien ne se sert part, ici et dans le compte ; ce qui peut encore servir attend
  {
    const HOUR = 3600000;
    const keep = new Set();
    let reads = 0;
    const inCloud = (...l) => l.map(r => cloud.has(`users/net/images/${r.id}`));
    const p = make('net', { used: async () => { reads++; return keep; } });
    p.setMode('account');
    assert.deepEqual([await p.tidy(), reads], [0, 0], 'aucune image : les textes ne sont même pas relus');
    const put = async n => { const r = await p.add({ n }); assert.equal(await r.state, 'saved'); return r; };
    const [kept, cut, seen] = [await put(100), await put(200), await put(300)];
    keep.add(kept.id);
    assert.equal(await p.tidy(), 0, 'insérées à l\'instant : leur texte n\'est peut-être pas encore enregistré');
    clock += 2 * HOUR;
    await p.url(seen.id);
    assert.equal(await p.tidy(), 1, 'une image affichée dans cette séance peut encore être recollée');
    assert.deepEqual(inCloud(kept, cut, seen), [true, true, true], 'le compte attend un jour : un autre appareil l\'a peut-être envoyée avant son texte');
    clock += 24 * HOUR;
    assert.equal(await p.tidy(), 1);
    assert.deepEqual(inCloud(kept, cut, seen), [true, false, true]);
    // Un texte ou une version viennent d'être supprimés : leurs images partent aussitôt, sauf celles qui servent ailleurs
    const last = await put(400);
    assert.equal(await p.tidy([last.id, seen.id, kept.id]), 2);
    assert.deepEqual(inCloud(kept, seen, last), [true, false, false]);
    assert.deepEqual([...(await p.many([kept.id, seen.id, last.id])).keys()], [kept.id]);
    // Dans le doute (hors ligne, texte illisible), rien ne part
    const doubt = make('net', { used: async () => { throw new Error('hors ligne'); } });
    doubt.setMode('account');
    const { warn } = console;
    console.warn = () => {};
    assert.equal(await doubt.tidy([kept.id]), -1);
    console.warn = warn;
    assert.deepEqual(inCloud(kept), [true]);
    // Un appareil qui n'a pas encore reçu le texte où elle sert l'efface du compte : elle y retourne
    const far = make('net', { used: async () => new Set() });
    far.setMode('account');
    assert.equal(await far.tidy(), 1);
    assert.deepEqual(inCloud(kept), [false]);
    p.setMode('device'); p.setMode('account');
    assert.equal(await p.sync(), 'saved');
    assert.deepEqual(inCloud(kept), [true]);
  }

  // Sauvegarde et restauration
  const file = JSON.parse(JSON.stringify(await a.dump([one.id, 'absente123'])));
  assert.deepEqual(Object.keys(file), [one.id]);
  const d = make('neuf');
  assert.equal(await d.restore({ ...file, 'mauvaise1': { t: 'image/png', b: btoa('<svg onload=alert(1)>') }, '../x': file[one.id] }), 1, 'une fausse image n\'entre pas');
  assert.deepEqual((await d.many([one.id])).get(one.id).bytes, png(1000));

  // Tout s'efface quand on le demande
  await a.wipeCloud();
  assert.deepEqual([...cloud.keys()].filter(k => k.startsWith('users/moi/')), []);
  await a.wipeLocal();
  a.setMode('device');
  assert.equal((await a.many([one.id])).size, 0);

  // Les textes : une image seule compte comme un texte ; les versions gardent leurs images ; « Enregistrer »
  const tx = T.createTexts({ fs, db: {}, uid: 'moi', dev: 'appareila', now });
  await tx.open();
  await tx.setMode('account');
  const fig = id => ({ type: 'figure', attrs: { id, w: 100, align: null, nw: 800, nh: 400, alt: '' } });
  const para = text => ({ type: 'paragraph', attrs: { align: null }, content: [{ type: 'text', text }] });
  const put = (content, w) => tx.save('c1', { doc: { type: 'doc', content }, w, c: w, title: 'Images' });
  await put([fig('imageaaaaa')], 0);
  assert.ok(await tx.snapshot('c1', 'auto'), 'un texte fait d\'une seule image a une version');
  await tx.push('c1');
  assert.equal(cloud.get('users/moi/texts/c1').v, 3, 'une version du site qui ne connaît pas les images n\'y touchera pas');
  await put([para('Texte.')], 1);
  await tx.push('c1');
  assert.equal(cloud.get('users/moi/texts/c1').v, 1);
  assert.deepEqual([...await tx.imagesUsed()], ['imageaaaaa'], 'retirée du texte, elle sert encore à une version');
  assert.equal(await tx.snapshot('c1', 'save') === null, false);
  assert.equal(await tx.snapshot('c1', 'save'), null, 'enregistrer deux fois le même texte ne fait pas deux versions');
  assert.deepEqual((await tx.versions('c1')).map(v => v.k), ['save', 'auto']);
  await put([para('Texte, encore.')], 2);
  await tx.snapshot('c1', 'auto');
  await tx.snapshot('c1', 'save');
  assert.deepEqual((await tx.versions('c1')).map(v => v.k), ['save', 'save', 'auto'], 'une version automatique enregistrée à la main devient un enregistrement');
  await tx.push('c1');
  const other = T.createTexts({ fs, db: {}, uid: 'moi', dev: 'appareilb', now });
  await other.open();
  await other.setMode('account');
  await other.refresh('c1');
  assert.deepEqual((await other.versions('c1')).map(v => v.k), ['save', 'save', 'auto']);
  assert.deepEqual([...await other.imagesUsed()], ['imageaaaaa'], 'les versions restées dans le compte comptent aussi');
  // Un texte supprimé rend les images qu'il montrait, versions comprises ; une version supprimée, les siennes
  const away = T.createTexts({ fs, db: {}, uid: 'parti', dev: 'appareila', now });
  await away.open();
  await away.setMode('account');
  const put2 = (content, w) => away.save('c9', { doc: { type: 'doc', content }, w, c: w, title: 'Parti' });
  await put2([para('Un.'), fig('imagebbbbb')], 1);
  const v1 = await away.snapshot('c9', 'save');
  await put2([para('Un, deux.'), fig('imageccccc')], 2);
  await away.snapshot('c9', 'save');
  await put2([para('Un, deux, trois.'), fig('imageddddd')], 3);
  await away.push('c9');
  assert.deepEqual(await away.removeVersion('c9', v1.id), ['imagebbbbb']);
  assert.deepEqual((await away.remove('c9')).sort(), ['imageccccc', 'imageddddd']);
  assert.deepEqual([...cloud.keys()].filter(k => k.startsWith('users/parti/')), []);
  for (const [k, v] of cloud) if (/\/v\//.test(k)) cloud.set(k, { ...v, v: 99 });
  const third = T.createTexts({ fs, db: {}, uid: 'moi', dev: 'appareilc', now });
  await third.open();
  await third.setMode('account');
  assert.equal(await third.imagesUsed(), null, 'une version illisible : on ne sait pas, on ne retire rien');

  // Dans chaque tranche de l'historique, un enregistrement passe avant une version automatique
  const HOUR = 3600000;
  const t0 = 1e12;
  const list = [['auto', 5 * HOUR], ['save', 5 * HOUR + 60000], ['auto', 5 * HOUR + 120000]].map(([k, age], i) => ({ id: 'v' + String(i).padStart(8, '0'), t: t0 - age, w: 1, n: '', k }));
  const gone = T.thinVersions(list, t0);
  assert.ok(gone.length >= 1 && !gone.includes(list[1].id), 'l\'enregistrement reste');
  const many = Array.from({ length: 60 }, (_, i) => ({ id: 'w' + String(i).padStart(8, '0'), t: t0 - i * 60000, w: 1, n: '', k: i % 3 ? 'auto' : 'save' }));
  const left = many.filter(v => !T.thinVersions(many, t0).includes(v.id));
  assert.equal(left.length, T.MAX_VERSIONS);
  assert.equal(left.filter(v => v.k === 'save').length, 20, 'les enregistrements partent en dernier');
  // Une version prise avant un passage retiré garde sa place à côté de celle de la même heure, puis du même jour : elle seule contient ce passage
  const twice = [['cut', 5 * HOUR], ['save', 5 * HOUR + 60000], ['cut', 60 * HOUR], ['auto', 60 * HOUR + 60000], ['auto', 60 * HOUR + 120000]].map(([k, age], i) => ({ id: 'x' + String(i).padStart(8, '0'), t: t0 - age, w: 1, n: '', k }));
  assert.deepEqual(T.thinVersions(twice, t0), [twice[4].id]);
}
console.log('images.js : images des textes OK');

// ── Le chrono du défi quotidien (chrono.js) ────────────────────────────────
{
  const H = await import('../chrono.js');
  const C = await import('../core.js');
  const L = await import('../live.js');
  const at = (d, t) => new Date(`${d}T${t}:00`).getTime();
  const D = '2026-12-22';                                        // un mardi
  const base = more => ({ writingDays: [1, 2, 3, 4, 5], sessionTime: '09:00', sessionMinutes: 60, slots: [], sessions: [], pauses: [], journal: {},
    activity: {}, rework: {}, cuts: {}, time: {}, trackedSince: '2026-12-01', daily: H.cleanDaily({ on: true, since: '2026-12-01' }), chrono: null, ...more });
  const run = more => H.cleanChrono({ day: D, at: at(D, '09:00'), off: 0, goal: 3600, where: 'ici', work: 0, rest: 0, dev: 'a', ...more });
  const min = n => n * 60;

  // Sans chrono : ce que le journal connaît, et la durée de la séance du jour (à défaut, l'habituelle)
  assert.deepEqual(H.clockOf(base({ time: { [D]: [100, 700] } }), at(D, '12:00')), { phase: 'off', day: D, secs: 600, goal: 3600, from: 0, since: 0, until: 0 });
  assert.equal(H.goalOf(base({ slots: [[2, '14:00', 120]] }), D), 120);
  assert.equal(H.goalOf(base(), '2026-12-26'), 60, 'un samedi, sans séance');

  // Il tourne : le temps est celui des repères, pas d'un compteur
  let s = base({ chrono: run() });
  let k = H.clockOf(s, at(D, '09:20'));
  assert.deepEqual([k.phase, k.secs, k.goal, k.until], ['work', min(20), 3600, at(D, '10:00')]);
  assert.equal(H.secondsOn(s, D, at(D, '09:20')), min(20));
  // L'éditeur a déjà noté une partie du même moment, et dix minutes plus tôt dans la matinée : rien ne compte deux fois
  s = base({ chrono: run(), time: { [D]: [...L.timeAdd([], 8.5 * 3600, 8.5 * 3600 + 600), 9 * 3600, 9 * 3600 + min(15)] } });
  k = H.clockOf(s, at(D, '09:20'));
  assert.deepEqual([k.secs, k.until], [min(30), at(D, '09:50')], 'dix minutes de moins à faire');
  assert.deepEqual(H.settled(s, s.chrono, at(D, '09:20')), [30600, 31200, 32400, 33600]);

  // Le temps visé atteint, il s'arrête là, même si la page était fermée
  k = H.clockOf(base({ chrono: run() }), at(D, '18:00'));
  assert.deepEqual([k.phase, k.secs, k.since], ['done', 3600, at(D, '10:00')]);
  assert.equal(H.clockOf(base({ chrono: run(), time: { [D]: [0, 4000] } }), at(D, '09:01')).phase, 'done', 'déjà fait avant de commencer');

  // Une durée à soi, lancée quand une demi-heure est déjà écrite : le compte montré part de zéro, celui de la journée continue
  s = base({ chrono: run({ goal: min(45), from: min(30) }), time: { [D]: [28800, 30600] } });
  k = H.clockOf(s, at(D, '09:10'));
  assert.deepEqual([k.phase, k.secs, k.from, k.secs - k.from, k.goal - k.from, k.until], ['work', min(40), min(30), min(10), min(15), at(D, '09:15')]);
  k = H.clockOf(s, at(D, '11:00'));
  assert.deepEqual([k.phase, k.secs - k.from, k.since], ['done', min(15), at(D, '09:15')], 'quinze minutes, et il s\'arrête');
  assert.deepEqual([run({ from: min(30) }).from, run({ from: 3600 }).from, run({ from: -5 }).from, run({ from: 'x' }).from, run().from], [min(30), 0, 0, 0, 0], 'un départ qui dépasse le but ne vaut rien');

  // En pause : rien ne court
  k = H.clockOf(base({ chrono: run({ at: 0, off: at(D, '09:30') }), time: { [D]: [32400, 34200] } }), at(D, '11:00'));
  assert.deepEqual([k.phase, k.secs, k.since, k.until], ['pause', 1800, at(D, '09:30'), 0]);

  // Des pauses prévues : cinq minutes toutes les vingt-cinq, retirées du compte
  s = base({ chrono: run({ work: 25, rest: 5 }) });
  k = H.clockOf(s, at(D, '09:27'));
  assert.deepEqual([k.phase, k.secs, k.since, k.until], ['rest', min(25), at(D, '09:25'), at(D, '09:30')]);
  k = H.clockOf(s, at(D, '09:31'));
  assert.deepEqual([k.phase, k.secs, k.since, k.until], ['work', min(26), at(D, '09:30'), at(D, '09:55')]);
  assert.equal(H.reachedAt(s, s.chrono), at(D, '10:10'), 'une heure écrite, deux pauses');
  assert.equal(H.clockOf(s, at(D, '10:05')).until, at(D, '10:10'), 'la fin du défi vient avant la pause suivante');

  // Lancé tard : passé minuit, la soirée compte d'un seul tenant pour la veille
  const N = '2026-12-23';
  s = base({ chrono: run({ at: at(D, '23:30') }) });
  k = H.clockOf(s, at(N, '00:10'));
  assert.deepEqual([k.day, k.phase, k.secs, k.until], [D, 'work', min(40), at(N, '00:30')]);
  assert.deepEqual(H.daysOf(at(N, '00:05'), at(N, '00:10'), s.chrono), [[D, 86700, 87000]]);
  assert.deepEqual(H.daysOf(at(D, '23:50'), at(N, '00:10'), s.chrono), [[D, 85800, 86400], [D, 86400, 87000]]);
  assert.deepEqual(H.daysOf(at(D, '23:50'), at(N, '00:10'), null), [[D, 85800, 86400], [N, 0, 600]], 'sans chrono, chaque jour a sa part');
  assert.deepEqual(H.daysOf(at(N, '09:00'), at(N, '09:10'), s.chrono), [[N, 32400, 33000]], 'le lendemain matin est un autre jour');
  k = H.clockOf(base({ chrono: run({ at: at(D, '23:30'), goal: 10 * 3600 }) }), at(N, '09:00'));
  assert.deepEqual([k.phase, k.secs, k.since], ['over', 6.5 * 3600, at(N, '06:00')], 'à six heures, la nuit est finie');
  assert.deepEqual([H.dayOver(run(), at(N, '05:59')), H.dayOver(run(), at(N, '06:00'))], [false, true], 'la journée d\'un chrono finit à six heures');

  // Page fermée, chrono oublié
  const c = run();
  assert.deepEqual(H.wakeUp(c, at(D, '09:40'), at(D, '09:12'), 'a'), { act: 'pause', at: at(D, '09:12') }, 'écrire ici, page fermée : en pause depuis');
  assert.equal(H.wakeUp(c, at(D, '09:18'), at(D, '09:12'), 'a').act, 'keep', 'une absence courte');
  assert.equal(H.wakeUp(c, at(D, '09:40'), at(D, '09:12'), 'b').act, 'keep', 'un autre appareil ne sait rien de cette page');
  assert.equal(H.wakeUp({ ...c, where: 'ailleurs' }, at(D, '09:40'), at(D, '09:12'), 'a').act, 'keep', 'dans son logiciel, la page peut être fermée');
  assert.equal(H.wakeUp(run({ at: 0, off: at(D, '09:30') }), at(D, '14:00'), 0, 'a').act, 'close');
  assert.equal(H.wakeUp(run({ at: 0, off: at(D, '09:30') }), at(D, '10:00'), 0, 'a').act, 'keep');

  // La semaine, le palier, les écritures
  s = base({ time: { '2026-12-22': [32400, 32400 + min(15)], '2026-12-23': [0, 30] }, pauses: [{ from: '2026-12-25', to: '2026-12-25', kind: 'conges' }] });
  s.daily.won = ['2026-12-21'];
  assert.deepEqual(H.weekOf(s, '2026-12-23', at('2026-12-23', '10:00')).map(x => x.state), ['won', 'part', 'plan', 'plan', 'off', 'free', 'free']);
  assert.equal(H.weekOf(s, '2026-12-23', at('2026-12-23', '10:00'))[1].ratio, 0.25);
  assert.equal(H.weekOf(base(), '2026-12-23', at('2026-12-23', '10:00'))[0].state, 'none', 'un jour prévu, passé sans écrire');
  // Écrire sans chrono remplit aussi sa case : la série compte ces jours-là
  s = base({ activity: { '2026-12-21': 2, '2026-12-22': 1, '2026-12-23': 1 }, time: { '2026-12-22': [32400, 32400 + min(15)], '2026-12-23': [32400, 32400 + min(15)] },
    journal: { '2026-12-26': [{ p: 0, s: null, n: 'Relu', m: 0, t: '' }] } });
  assert.deepEqual(H.weekOf(s, '2026-12-27', at('2026-12-27', '10:00')).map(x => x.state), ['did', 'did', 'did', 'none', 'none', 'did', 'free']);
  assert.equal(H.weekOf(s, '2026-12-23', at('2026-12-23', '10:00'))[2].state, 'part', 'aujourd\'hui, le défi peut encore se finir');
  assert.deepEqual([H.nextMilestone(0), H.nextMilestone(7), H.nextMilestone(365)], [{ at: 3, left: 3 }, { at: 14, left: 7 }, { at: 730, left: 365 }]);
  assert.deepEqual([0, 59.9, 2112, 3912].map(H.fmtClock), ['0:00', '0:59', '35:12', '1:05:12']);

  // Des données abîmées ne cassent rien
  assert.deepEqual([null, {}, { day: 'x' }, { day: D }, { day: D, at: 1, goal: 'a' }].map(H.cleanChrono), [null, null, null, null, null]);
  assert.deepEqual(H.cleanDaily('?'), { on: false, since: '', where: '', work: 0, rest: 0, sound: true, won: [] });
  assert.deepEqual(H.cleanDaily({ on: true, since: D, where: 'ailleurs', work: 25, rest: 7, sound: false, won: [D, 'x', D, '2026-12-01'] }),
    { on: true, since: D, where: 'ailleurs', work: 25, rest: 5, sound: false, won: ['2026-12-01', D] });

  // La série : cinq minutes d'écriture font vivre la journée, quatre non
  s = base({ time: { '2026-12-21': [0, 300], '2026-12-22': [0, 240] } });
  assert.deepEqual([C.isActiveDay(s, '2026-12-21'), C.isActiveDay(s, '2026-12-22')], [true, false]);
  assert.deepEqual(C.streak(base({ time: { '2026-12-21': [0, 300], '2026-12-22': [0, 900] } }), '2026-12-22'), { count: 2, includesToday: true });

  // Trop de moments pour une journée : les plus proches se rejoignent, rien n'est oublié ni mis dans le désordre
  const many = Array.from({ length: 60 }, (_, i) => [i * 1000, i * 1000 + (i === 30 ? 990 : 500)]).flat();
  const fit = L.timeFit(many, 96);
  assert.equal(fit.length, 96);
  assert.ok(L.timeTotal(fit) >= L.timeTotal(many), 'aucune seconde perdue');
  assert.deepEqual([fit[0], fit[95]], [0, 59500]);
  assert.ok(fit.every((x, i) => !i || x >= fit[i - 1]));
  assert.ok(!fit.includes(30990) && !fit.includes(31000), 'dix secondes d\'écart : c\'était le même moment');
  assert.deepEqual([L.timeFit([10, 20]), L.timeFit(null)], [[10, 20], []]);
}
console.log('chrono.js : défi quotidien OK');

// ── Écrire à plusieurs : l'horloge commune (chrono.js), les salons et les rendez-vous (salons.js) ──
{
  const H = await import('../chrono.js');
  const S = await import('../salons.js');
  const { cleanPost, postIdAt, sittingId, cleanMine } = await import('../social.js');
  const D = '2026-12-22';
  const at = (d, t) => new Date(`${d}T${t}:00`).getTime();
  const min = n => n * 60;
  const hm = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const spans = len => H.roomSpans({ start: at(D, '14:00'), len }).map(s => s.map(hm).join('-'));

  // D'une traite jusqu'à quarante minutes ; au-delà, cinq minutes de pause toutes les vingt-cinq
  assert.deepEqual(spans(25), ['14:00-14:25']);
  assert.deepEqual(spans(30), ['14:00-14:30']);
  assert.deepEqual(spans(40), ['14:00-14:40']);
  assert.deepEqual(spans(60), ['14:00-14:25', '14:30-15:00']);
  assert.deepEqual(spans(120), ['14:00-14:25', '14:30-14:55', '15:00-15:25', '15:30-16:00']);
  const room = { id: postIdAt(at(D, '14:00'), 'abcdefgh'), name: 'Marge Patiente', start: at(D, '14:00'), len: 60 };
  const phase = t => { const k = H.roomClock(room, at(D, t)); return [k.phase, k.until ? hm(k.until) : '']; };
  assert.deepEqual(['13:55', '14:00', '14:24', '14:25', '14:30', '14:59', '15:00', '18:00'].map(phase),
    [['wait', '14:00'], ['work', '14:25'], ['work', '14:25'], ['rest', '14:30'], ['work', '15:00'], ['work', '15:00'], ['done', ''], ['done', '']]);

  // Arrivée en cours de route, et en avance : seul le temps d'écriture passé dans le salon compte, pauses retirées
  const base = more => ({ writingDays: [1, 2, 3, 4, 5], sessionTime: '09:00', sessionMinutes: 60, slots: [], sessions: [], pauses: [], journal: {},
    activity: {}, rework: {}, cuts: {}, time: {}, trackedSince: '2026-12-01', daily: H.cleanDaily({ on: true, since: '2026-12-01' }), chrono: null, ...more });
  const run = (t, more) => H.cleanChrono({ day: D, at: at(D, t), off: 0, goal: 3600, where: 'ici', work: 25, rest: 5, dev: 'a', room, ...more });
  assert.equal(run('14:10').work, 0, 'les pauses sont celles du salon');
  // Trente minutes s'enregistrent en vingt-cinq, qu'un appareil resté en 6.4 sait lire, et se relisent trente
  const short = H.packChrono(run('14:10', { room: { ...room, len: 30 } }));
  assert.deepEqual([short.room.len, short.room.half, H.cleanChrono(short).room.len], [25, room.id, 30]);
  assert.equal(H.cleanChrono({ ...short, room: { ...short.room, id: room.id.replace(/.$/, 'z'), len: 40 } }).room.len, 40, 'le repère d\'un salon fini ne vaut pas pour le suivant');
  assert.deepEqual([H.packChrono(run('14:10')).room.half, H.packChrono(null)], ['', null]);
  let s = base({ chrono: run('14:10') });
  let k = H.clockOf(s, at(D, '14:20'));
  assert.deepEqual([k.phase, k.secs, hm(k.until), k.room.name], ['work', min(10), '14:25', 'Marge Patiente']);
  k = H.clockOf(s, at(D, '14:28'));
  assert.deepEqual([k.phase, k.secs, hm(k.until)], ['rest', min(15), '14:30']);
  k = H.clockOf(s, at(D, '15:40'));
  assert.deepEqual([k.phase, k.secs, hm(k.since)], ['done', min(45), '15:00']);
  k = H.clockOf(base({ chrono: run('13:52') }), at(D, '13:55'));
  assert.deepEqual([k.phase, k.secs, hm(k.until)], ['wait', 0, '14:00']);
  assert.equal(H.clockOf(base({ chrono: run('13:52') }), at(D, '16:00')).secs, min(55), 'en avance : le salon entier, sans sa pause');
  // Le temps passé dans ce salon, et lui seul : ce que l'on dit en partant
  assert.deepEqual(['14:05', '14:10', '14:20', '14:28', '14:40', '16:00'].map(t => H.roomSecs(run('14:10', { goal: 60 }), at(D, t)) / 60), [0, 0, 10, 15, 25, 45]);
  // Le temps visé est déjà atteint : le salon va quand même à son terme
  k = H.clockOf(base({ chrono: run('14:00'), time: { [D]: [0, 7200] } }), at(D, '14:10'));
  assert.deepEqual([k.phase, k.secs], ['work', min(130)]);
  // La page fermée ne l'arrête pas ; un salon illisible n'est pas pris pour un chrono ordinaire
  assert.deepEqual(H.wakeUp(run('14:00'), at(D, '14:50'), at(D, '14:05'), 'a'), { act: 'keep', at: 0 });
  assert.deepEqual([{ ...room, id: 'x' }, { ...room, len: 33 }, { ...room, start: 'a' }, 'salon'].map(r => run('14:00', { room: r })), [null, null, null, null]);

  // Ce que l'on publie se relit : l'instant, la séance d'un rendez-vous, le rendez-vous
  const post = (text, more = {}) => cleanPost(more.id || postIdAt(at(D, '14:00'), 'abcdefgh'), { uid: 'a1', name: 'Marge Patiente', kind: 'these', tag: 'seance', t: text, r: {}, nc: 0, ...more }, 'moi');
  assert.equal(S.callText(60), "Salon d'écriture : 1 h, c'est parti. Qui vient écrire ?");
  for (const len of H.ROOM_LENGTHS) {
    assert.deepEqual(post(S.callText(len)).room, { type: 'now', start: at(D, '14:00'), end: at(D, '14:00') + len * 60000, len, of: '' });
    assert.equal(post(S.sittingText(len, 'Et al.')).room.of, 'Et al.');
  }
  const zone = 'Europe/Paris';
  const rdv = { days: [1, 2, 3, 4, 5], time: 540, len: 60, zone };
  assert.equal(S.rdvText(rdv), "Rendez-vous d'écriture : du lundi au vendredi à 9 h (Europe/Paris), pendant 1 h. Qui vient ?");
  assert.equal(S.sayRoom(post(S.rdvText(rdv))), "Rendez-vous d'écriture : du lundi au vendredi à 9 h, pendant 1 h. Qui vient ?");
  for (let mask = 1; mask < 128; mask++) {
    const r = { days: [0, 1, 2, 3, 4, 5, 6].filter(d => mask & (1 << d)), time: (mask * 11) % 1440, len: H.ROOM_LENGTHS[mask % 4], zone: ['America/Montreal', 'Etc/GMT+5', 'UTC', 'America/Argentina/Buenos_Aires'][mask % 4] };
    assert.deepEqual(post(S.rdvText(r)).room, { type: 'rdv', ...r }, S.rdvText(r));
  }
  // La durée proposée d'office suffit au défi du jour, et l'on ne propose que des durées qui se relisent
  assert.deepEqual([0, 10, 30, 45, 60, 120, 180].map(H.roomFor), [30, 30, 30, 60, 60, 120, 120]);
  assert.ok(H.ROOM_CHOICES.every(m => H.ROOM_LENGTHS.includes(m)));

  // D'un seul jour : la date se lit et se range toute seule, avant les rendez-vous de chaque semaine
  const once = { on: '2026-12-25', days: [], time: 1290, len: 30, zone };
  assert.equal(S.rdvText(once), "Rendez-vous d'écriture : 2026-12-25 à 21 h 30 (Europe/Paris), pendant 30 min. Qui vient ?");
  assert.deepEqual(post(S.rdvText(once)).room, { type: 'rdv', ...once });
  assert.equal(S.sayRoom(post(S.rdvText(once))).replace(/\u00A0/g, ' '), "Rendez-vous d'écriture : le vendredi 25 décembre à 21 h 30, pendant 30 min. Qui vient ?");
  assert.equal(post(S.rdvText({ ...once, on: '2026-02-30' })).room, undefined, 'un jour qui n\'existe pas');
  assert.ok([1, 2, 5].every(d => S.rdvText({ ...once, on: '2099-12-31' }) < S.rdvText({ ...rdv, days: [d] })) && S.rdvText(once) < S.rdvText({ ...once, on: '2026-12-26' }));
  {
    const start = Date.UTC(2026, 11, 25, 20, 30);
    const at = m => S.rdvNow(once, start + m * 60000);
    assert.deepEqual([-60 * 24 * 40, -11, -9, 0, 15, 29, 30, 60 * 24].map(m => at(m).state), ['far', 'far', 'soon', 'open', 'late', 'late', 'past', 'past']);
    assert.ok([-60 * 24 * 40, 0, 60 * 24].every(m => at(m).start === start), 'son heure ne change pas, avant comme après');
    assert.deepEqual([S.sittings(once, start - 60000, 3), S.sittings(once, start + 30 * 60000)], [[start], []]);
    const d = new Date(start);
    assert.deepEqual(S.atMyTime(once, start + 864e5), { on: C.dayKey(d), days: [], time: hm(start) });
    // Passé, il quitte le fil, sauf si l'on s'y est parlé
    const p = more => post(S.rdvText(once), more);
    assert.deepEqual([S.forgotten(p(), start), S.forgotten(p(), start + 31 * 60000), S.forgotten(p({ nc: 2 }), start + 31 * 60000)], [false, true, false]);
    assert.equal(S.forgotten(post(S.rdvText(rdv)), start), false, 'celui de chaque semaine reste');
  }

  // Une phrase ordinaire, une autre étiquette, une durée ou un fuseau inventés : une publication comme les autres
  for (const t of ["Salon d'écriture : 3 h, c'est parti.", "Salon d'écriture demain ?", "Rendez-vous d'écriture : le lundi à 25 h (UTC), pendant 1 h.",
    "Rendez-vous d'écriture : le lundi à 9 h (Lune/Tycho), pendant 1 h.", "Rendez-vous d'écriture : le jeudi et le lundi à 9 h (UTC), pendant 1 h."]) assert.equal(post(t).room, undefined, t);
  assert.equal(post(S.callText(25), { tag: '' }).room, undefined);

  // Neuf heures chez l'hôte, même quand l'heure change là-bas : le 28 mars 2027 à Paris
  const utc = (y, m, d, h, mi = 0) => Date.UTC(y, m - 1, d, h, mi);
  const iso = list => list.map(t => new Date(t).toISOString().slice(0, 16));
  const daily = { days: [0, 1, 2, 3, 4, 5, 6], time: 540, len: 60, zone };
  assert.deepEqual(iso(S.sittings(daily, utc(2027, 3, 26, 12), 4)), ['2027-03-27T08:00', '2027-03-28T07:00', '2027-03-29T07:00', '2027-03-30T07:00']);
  assert.deepEqual(iso(S.sittings({ ...daily, zone: 'America/Montreal' }, utc(2027, 3, 12, 20), 3)), ['2027-03-13T14:00', '2027-03-14T13:00', '2027-03-15T13:00']);
  assert.deepEqual(iso(S.sittings({ ...daily, zone: 'Asia/Kolkata', time: 1410 }, utc(2026, 12, 22, 18, 30), 2)), ['2026-12-22T18:00', '2026-12-23T18:00'], 'celle qui est en cours est la première');
  assert.deepEqual(iso(S.sittings({ ...daily, days: [1] }, utc(2026, 12, 22, 9), 2)), ['2026-12-28T08:00', '2027-01-04T08:00']);
  // Le même rendez-vous, à l'heure de cet appareil
  const mine = S.atMyTime(rdv, utc(2026, 12, 22, 12));
  const first = new Date(S.sittings(rdv, utc(2026, 12, 22, 12))[0]);
  assert.deepEqual([mine.time, mine.days.length, mine.days.includes(first.getDay())], [hm(first.getTime()), 5, true]);

  // Où il en est, et l'identifiant de sa séance : calculé de la même façon par tout le monde
  const nine = utc(2026, 12, 23, 8);
  const state = m => S.rdvNow(rdv, nine + m * 60000);
  assert.deepEqual([-11, -9, 0, 13, 15, 59].map(m => state(m).state), ['far', 'soon', 'open', 'open', 'late', 'late']);
  assert.ok([-11, 0, 59].every(m => state(m).start === nine));
  assert.equal(state(60).start, nine + 86400000);
  const rid = postIdAt(utc(2026, 11, 2, 10), 'k3k3k3k3');
  assert.equal(sittingId(rid, nine), postIdAt(nine, 'k3k3k3k3'));

  // Qui est là : l'hôte tant qu'il ou elle n'est pas parti·e, puis les autres ; un salon resté vide s'oublie
  const now = post(S.callText(25), { r: { b2: 'c', c3: 'm', d4: 'b', 'x y': 'c' }, nc: 0 });
  assert.deepEqual([S.present(now), S.wroteIn(now)], [['a1', 'b2'], 3]);
  assert.deepEqual(S.present(post(S.callText(25), { r: { a1: 'm', b2: 'c' } })), ['b2']);
  const alone = post(S.callText(25), { r: { a1: 'c' } });
  assert.deepEqual([S.forgotten(alone, at(D, '14:20')), S.forgotten(alone, at(D, '14:25')), S.forgotten({ ...alone, replies: 1 }, at(D, '15:00')), S.forgotten(now, at(D, '15:00'))], [false, true, false, false]);
  assert.equal(S.forgotten(post('Trois pages.'), at(D, '20:00')), false);

  // Page fermée : au bout de douze minutes sans signe, on ne l'affiche plus. Un signe d'avant la séance ne dit rien, une personne sans signe reste
  const lines = { a1: { at: at(D, '14:04') }, b2: { at: at(D, '14:10') }, e5: { at: at(D, '09:00') } };
  const four = post(S.callText(60), { r: { b2: 'c', d4: 'c', e5: 'c' } });
  assert.deepEqual(['14:15', '14:16', '14:21', '14:22'].map(t => S.present(four, lines, at(D, t)).join(' ')), ['a1 b2 d4 e5', 'b2 d4 e5', 'b2 d4 e5', 'd4 e5']);
  assert.deepEqual(S.present(four, null, at(D, '14:59')), ['a1', 'b2', 'd4', 'e5'], 'signes pas encore lus : les réactions suffisent');
  assert.deepEqual([1, 5, 7, 20].map(n => S.signEvery(n) / 60000), [5, 5, 7, 10]);
  assert.ok([1, 7, 20, 100].every(n => S.signEvery(n) < S.GONE), 'le signe suivant arrive avant que l\'on disparaisse');

  // En retard : la durée proposée finit à l'heure prévue, trente minutes au moins ; et les suivants retrouvent ce salon
  {
    const start = at(D, '20:30');
    const late = (len, t) => S.lateLen({ len }, start, at(D, t));
    assert.deepEqual([late(60, '20:50'), late(60, '21:20'), late(120, '20:50'), late(120, '21:30'), late(120, '21:31'), late(30, '20:45')], [30, 30, 60, 60, 30, 30]);
    const r = post(S.rdvText({ on: D, days: [], time: 1230, len: 60, zone }), { id: postIdAt(at(D, '12:00'), 'k3k3k3k3') });
    const open = (t, of, id = 'zzzzzzzz') => post(of ? S.sittingText(30, of) : S.callText(30), { id: postIdAt(at(D, t), id), uid: 'b2', name: 'Note de Bas' });
    const list = [open('20:10', 'Marge Patiente'), open('20:52', ''), open('20:51', 'Ibid'), open('20:50', 'Marge Patiente', 'llllllll')];
    assert.equal(S.lateFor(list, r, start).id, postIdAt(at(D, '20:50'), 'llllllll'));
    assert.deepEqual([S.lateFor(list.slice(0, 3), r, start), S.lateFor([open('21:31', 'Marge Patiente')], r, start)], [null, null], 'ni d\'avant, ni d\'un autre rendez-vous, ni d\'après');
  }

  // Les rendez-vous d'un jour, ceux de chaque semaine compris : de quoi dire celui de ce soir, et ne pas en proposer un second sans le savoir
  {
    const one = (r, id) => post(S.rdvText({ days: [], len: 60, zone: Intl.DateTimeFormat().resolvedOptions().timeZone, ...r }), { id: postIdAt(at(D, '08:00'), id) });
    const all = [one({ on: '2026-12-25', time: 1230 }, 'aaaaaaaa'), one({ days: [5], time: 540 }, 'bbbbbbbb'), one({ on: '2026-12-26', time: 540 }, 'cccccccc'), one({ days: [4], time: 1410, len: 120 }, 'dddddddd')];
    const said = day => S.rdvsOn(all, day).map(x => `${x.p.id.slice(-1)} ${hm(x.start)}`);
    assert.deepEqual(['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2027-01-08'].map(said), [[], ['d 23:30'], ['b 09:00', 'a 20:30'], ['c 09:00'], ['b 09:00']], 'celui de la veille au soir n\'est pas de ce jour');
  }

  // L'objectif, et ce que l'on en dit à la fin ; le total ne se dit que si deux personnes ont donné leurs nombres
  assert.deepEqual([...S.GOALS, 'Finir l\'introduction', 'Quoi ?'].map(S.sayGoal),
    ['Vous vouliez écrire une page.', 'Vous vouliez écrire un paragraphe.', 'Vous vouliez relire.', '« Finir l\'introduction » : où en êtes-vous ?', '« Quoi ? » : où en êtes-vous ?']);
  const say = t => t.replace(/\u00A0/g, ' ');
  assert.deepEqual([[{ mn: 55, p: 1.5 }, { mn: 25, p: 2.5 }, { mn: 55 }], [{ mn: 55, p: 0.4 }, { mn: 5, p: 0.6 }], [{ mn: 55, p: 3 }], [{ mn: 55, p: 3 }, { p: 2 }], [{ mn: 55 }, { mn: 55 }], []].map(l => say(S.sayTally(l))),
    ['À trois, 4 pages notées.', 'À deux, 1 page notée.', '', '', '', '']);
  assert.equal(say(S.sayTally(Array(14).fill({ mn: 30, p: 1.5 }))), 'À 14, 21 pages notées.');
  assert.deepEqual([say(S.inviteText(S.sayMoment('ce soir à 20 h 30', 60))), say(S.inviteText(S.sayMoment('jeudi à 9 h', 40)))],
    ['J\'écris ce soir à 20 h 30, pendant une heure, chaque personne sur son texte, sans micro. Qui vient ?', 'J\'écris jeudi à 9 h, pendant 40 min, chaque personne sur son texte, sans micro. Qui vient ?']);

  // Une seule suite : quelqu'un qui continue, puis le rendez-vous de la semaine, puis demain si l'on était plusieurs, sinon encore un peu
  {
    const now = at(D, '15:00');
    const on = (t, len, uid) => post(S.callText(len), { id: postIdAt(at(D, t), 'eeeeeeee'), uid, name: 'Note de Bas' });
    const thu = post(S.rdvText({ on: '2026-12-24', days: [], time: 1230, len: 60, zone }), { id: postIdAt(at(D, '08:00'), 'ffffffff'), uid: 'z9' });
    const far = post(S.rdvText({ on: '2027-01-10', days: [], time: 1230, len: 60, zone }), { id: postIdAt(at(D, '08:00'), 'gggggggg'), uid: 'z9' });
    const next = x => S.whatNext({ met: ['b2'], open: [], rdvs: [], me: 'moi', now, ...x });
    assert.deepEqual([next({ open: [on('14:58', 30, 'b2')], rdvs: [thu] }).what, next({ open: [on('14:58', 30, 'x7')], rdvs: [thu] }).what, next({ open: [on('14:40', 30, 'b2')] }).what], ['join', 'come', 'plan'], 'un salon d\'inconnus, ou presque fini, ne passe pas devant');
    assert.deepEqual([next({ rdvs: [far, thu] }).p, next({ rdvs: [far] }).what], [thu, 'plan']);
    const mine = { ...thu, here: ['moi'] };
    assert.deepEqual(next({ rdvs: [mine] }), { what: 'more', start: S.rdvNow(thu.room, now).start }, 'on y va déjà : on le rappelle, sans le redemander');
    assert.deepEqual(next({ met: [] }), { what: 'more', start: 0 });
  }

  // Mes rendez-vous retenus : ce qui est abîmé est laissé de côté
  const kept = { name: 'Marge  Patiente', days: [5, 1, 1, 9], time: 540, len: 60, zone };
  assert.deepEqual(cleanMine({ rdv: { [rid]: kept, x: kept, [postIdAt(1, 'zzzzzzzz')]: { ...kept, zone: 'Lune/Tycho' }, [postIdAt(2, 'zzzzzzzz')]: { ...kept, len: 33 } } }).rdv,
    { [rid]: { name: 'Marge Patiente', days: [1, 5], time: 540, len: 60, zone } });
  assert.deepEqual(cleanMine({ rdv: { [rid]: { name: 'Ibid', on: '2026-12-25', days: [], time: 1290, len: 30, zone }, [postIdAt(1, 'zzzzzzzz')]: { name: 'Ibid', on: 'demain', days: [], time: 1290, len: 30, zone } } }).rdv,
    { [rid]: { name: 'Ibid', on: '2026-12-25', days: [], time: 1290, len: 30, zone } });
  // Le calendrier demande un mois d'avance ; à l'heure près, même quand elle change
  assert.equal(S.sittings(rdv, utc(2026, 12, 1, 0), 99, 31).length, 23);
}
console.log('salons.js : écrire à plusieurs OK');

// ── Plusieurs projets dans le même compte (projets.js) ─────────────────────
{
  const J = await import('../projets.js');
  const flat = (x = {}) => ({
    version: 2, workType: '', chapters: [], startDate: null, milestones: {}, documentTitle: '', deadline: null, deadlineMonth: false, marginDays: 21,
    dailyGoal: null, introLast: true, meetWeeks: 0, activity: {}, rework: {}, cuts: {}, journal: {}, trackedSince: null, docFiles: {}, docIgnore: [], syncLog: [],
    writingDays: [1, 2, 3], daily: { on: true }, time: { '2026-12-01': [10, 20] }, pauses: [],
    writer: { store: 'account', dev: 'abcdef', typo: true, on: null, layout: {}, own: {}, off: {} }, ...x,
  });
  const thesis = flat({ workType: 'these', documentTitle: 'Habiter la frontière', chapters: [{ id: 'c1', subsections: [], targetPages: 40, writtenPages: 12.5 }], activity: { '2026-12-01': 2 }, writer: { store: 'account', dev: 'abcdef', typo: true, on: true, layout: { size: 12 }, own: { c1: true }, off: {} } });

  // Un compte à un seul projet se lit et s'écrit comme avant : rien n'y est ajouté
  assert.deepEqual(J.projectIds(null), ['main']);
  assert.deepEqual(J.projectIds(thesis), ['main']);
  assert.equal(J.lastOpen(thesis), 'main');
  assert.deepEqual(J.openRaw(thesis, 'main'), thesis);
  assert.deepEqual(J.closeRaw(thesis, 'main'), thesis);
  assert.deepEqual(J.joinRaw([{ id: 'main', flat: thesis }], 'main', flat()), thesis);

  // Un deuxième projet : son plan et son journal à part, les réglages de la personne en commun
  const novel = flat({ workType: 'livre', documentTitle: 'La dune', chapters: [{ id: 'n1', subsections: [], targetPages: 200, writtenPages: 3 }], activity: { '2026-12-02': 3 }, writingDays: [1, 2, 3, 4], writer: { store: 'account', dev: 'abcdef', typo: false, on: true, layout: { size: 14 }, own: { n1: true }, off: {} } });
  const id = 'mj2k3l4abcde';
  const put = J.closeRaw(novel, id);
  assert.deepEqual(Object.keys(put.projects), [id]);
  assert.equal(put.chapters, undefined, 'le plan du roman ne va jamais à la place de celui de la thèse');
  assert.deepEqual(put.writer, { store: 'account', dev: 'abcdef', typo: false });
  assert.deepEqual(put.projects[id].writer, { on: true, layout: { size: 14 }, own: { n1: true }, off: {} });
  const account = J.overlay(thesis, put);
  assert.deepEqual(J.projectIds(account), ['main', id]);
  assert.deepEqual(account.chapters, thesis.chapters);
  assert.deepEqual(account.writer, { store: 'account', dev: 'abcdef', typo: false, on: true, layout: { size: 12 }, own: { c1: true }, off: {} }, 'la mise en page de la thèse reste');
  assert.deepEqual(J.openRaw(account, id), novel);
  const back = J.openRaw(account, 'main');
  assert.equal(back.projects, undefined);
  assert.deepEqual([back.documentTitle, back.writingDays, back.writer.layout], ['Habiter la frontière', [1, 2, 3, 4], { size: 12 }], 'les jours changés depuis le roman valent pour tout');
  assert.equal(J.lastOpen({ ...account, proj: id }), id);
  assert.equal(J.lastOpen({ ...account, proj: 'inconnu1' }), 'main');

  // « Annuler » et la sauvegarde relue remplacent en entier ce projet et les réglages communs, jamais les autres projets
  assert.deepEqual(J.fieldPaths(put).filter(p => /projects|writer|chapters/.test(p)).sort(), [`projects.${id}`, 'writer.dev', 'writer.store', 'writer.typo']);
  assert.ok(J.fieldPaths({ ...thesis, news: undefined }).includes('chapters') && !J.fieldPaths({ ...thesis, news: undefined }).includes('news'));

  // La sauvegarde complète se relit telle quelle, y compris quand le premier projet a été supprimé
  const all = J.joinRaw([{ id: 'main', flat: thesis }, { id, flat: novel }], id, flat());
  assert.deepEqual(J.openRaw(all, id), novel);
  assert.deepEqual(J.openRaw(all, 'main').chapters, thesis.chapters);
  const alone = J.joinRaw([{ id, flat: novel }], id, flat());
  assert.deepEqual([alone.gone, J.projectIds(alone), J.lastOpen(alone), alone.chapters], [true, [id], id, []]);
  assert.deepEqual(J.projectIds({ gone: true }), ['main'], 'il reste toujours un projet');
  assert.deepEqual(J.projectIds({ projects: { 'pas/bon': {}, main: {}, [id]: 3, mj2k3l4abcdz: {} } }), ['main', 'mj2k3l4abcdz']);

  // Les noms : le titre avant les deux-points, sinon « Ma thèse », « Mon livre 2 »
  assert.deepEqual(J.projectNames([{ id: 'a', title: 'Habiter la frontière : mobilités et appartenance' }, { id: 'b', type: 'livre' }, { id: 'c', type: 'livre' }, { id: 'd', type: '', blank: true }, { id: 'e', type: '' }]),
    { a: 'Habiter la frontière', b: 'Mon livre', c: 'Mon livre 2', d: 'Nouveau projet', e: 'Ma thèse' });

  // Ce qui se fait ailleurs compte dans la série de la personne ; un joker aussi
  const else1 = J.elsewhereOf([{ id, name: 'La dune', s: { ...novel, trackedSince: '2026-12-01', activity: { '2026-12-02': 3, '2026-12-03': -1 }, rework: { '2026-12-02': 1 }, journal: { '2026-12-04': [{ k: 'joker', s: '~joker' }] } } }]);
  assert.equal(else1.since, '2026-12-01');
  assert.deepEqual(else1.days['2026-12-02'], { w: 3, x: 4, on: true, j: false, by: [{ name: 'La dune', w: 3 }] });
  assert.equal(else1.days['2026-12-03'], undefined, 'une page retirée ne fait pas une journée');
  assert.deepEqual([else1.days['2026-12-04'].on, else1.days['2026-12-04'].j], [false, true]);
  assert.equal(J.elsewhereOf([]), null);
  const mine = { writingDays: [1, 2, 3, 4, 5], trackedSince: '2026-12-04', activity: { '2026-12-01': 0, '2026-12-07': 1 }, rework: {}, cuts: {}, journal: {}, pauses: [], time: {} };
  assert.equal(C.streak(mine, '2026-12-07').count, 1);
  // mardi : temps sur la thèse, mercredi : trois pages du roman, jeudi : rien, donc la série repart du joker de vendredi
  assert.equal(C.streak({ ...mine, elsewhere: else1 }, '2026-12-07').count, 1);
  assert.equal(C.streak({ ...mine, elsewhere: { ...else1, days: { ...else1.days, '2026-12-03': { w: 1, x: 1, on: true, j: false, by: [] } } } }, '2026-12-07').count, 3, 'trois journées travaillées, un joker entre les deux');
  assert.equal(C.jokersInWeek({ ...mine, elsewhere: else1 }, '2026-12-03'), 1);
  assert.equal(C.isActiveDay({ ...mine, elsewhere: else1 }, '2026-12-02'), true);

  assert.equal(J.isBlank(flat()), true);
  assert.equal(J.isBlank(flat({ workType: 'livre' })), true, 'avoir choisi le genre ne suffit pas');
  assert.equal(J.isBlank(thesis), false);
  assert.equal(J.isBlank(flat({ deadline: '2026-06-30' })), false, 'une date de rendu notée : le projet n\'est pas vide, on ne l\'efface pas en partant');
  assert.deepEqual(J.totalsOf([{ subsections: [{ targetPages: 10, writtenPages: 1.1 }, { targetPages: 5, writtenPages: 0.2 }], targetPages: 99 }, { subsections: [], targetPages: 3, writtenPages: 1 }]), { total: 18, written: 2.3 });
}
console.log('projets.js : plusieurs projets OK');

// ── Les méthodes d'écriture : des données propres, dites pour tout le monde (methodes.js) ──
{
  const M = await import('../methodes.js');
  const ids = M.METHODS.map(m => m.id);
  assert.equal(new Set(ids).size, ids.length, 'pas deux fois la même');
  for (const [need, tab] of M.NEEDS) {
    assert.equal(M.METHODS.filter(m => m.need === need).length, 3, `${need} : trois méthodes, pas plus`);
    assert.ok(tab.length <= 10, 'quatre onglets tiennent sur un téléphone');
  }
  const TIRET = /[\u2013\u2014]|\s-\s/;
  for (const m of M.METHODS) {
    assert.ok(M.NEEDS.some(([id]) => id === m.need), m.id);
    assert.ok(m.name.length <= 40 && m.line.length <= 70, `${m.id} : le nom et la ligne restent courts`);
    assert.ok(M.PROOF[m.proof], `${m.id} : on dit ce que ça vaut`);
    assert.ok(m.know.length <= 260, `${m.id} : ce qu'on en sait, en peu de mots`);
    for (const work of ['', 'these', 'memoire', 'rapport', 'livre', 'autre']) {
      const steps = M.stepsFor(m, work);
      assert.equal(steps.length, 3, `${m.id} : trois gestes`);
      for (const x of steps) assert.ok(x.length <= 100 && /[.»]$/.test(x), `${m.id} : ${x}`);
      // Personne n'est oublié : rien qui ne parle qu'aux thèses (les études, elles, disent qui elles ont suivi)
      assert.doesNotMatch([m.name, m.line, m.go[1], ...steps].join(' '), /thèse|doctor|soutenance|jury|directeur|directrice|mémoire(?!,)|chercheu/i, m.id);
      assert.doesNotMatch([m.name, m.line, m.know, ...steps].join(' '), TIRET, m.id);
    }
    const links = M.linksOf(m);
    assert.ok(links.length >= 1 && links.length <= 3, m.id);
    assert.equal(new Set(links.map(l => l.url)).size, links.length);
    for (const l of links) assert.ok(/^https:\/\/[^\s"<>]+$/.test(l.url) && l.title && l.by, `${m.id} : ${l.url}`);
    const foreign = links.map(l => /anglais/.test(l.note));
    assert.deepEqual(foreign, [...foreign].sort(), `${m.id} : les pages en français d'abord`);
  }
  assert.equal(M.stepsFor(M.METHODS.find(m => m.id === 'milieu'), 'livre')[0], 'Choisissez la scène que vous avez le plus envie d\'écrire.');
  assert.equal(M.linksOf(M.METHODS.find(m => m.id === 'moment'))[1].note, 'en anglais, PDF');
  // Le premier onglet suit l'avancée
  assert.equal(M.needFor({}), 'commencer');
  assert.equal(M.needFor({ written: 0.4, target: 80, idle: 9 }), 'commencer');
  assert.equal(M.needFor({ written: 20, target: 80, idle: 1 }), 'tenir');
  assert.equal(M.needFor({ written: 20, target: 80, idle: 4 }), 'avancer');
  assert.equal(M.needFor({ written: 74, target: 80, idle: 9 }), 'relire');
  assert.equal(M.needFor({ written: 20, target: 0, idle: 0 }), 'tenir', 'sans objectif de pages');
}
console.log('methodes.js : méthodes d\'écriture OK');

// ── Pages notées à la main : chacune a son jour et sa partie ───────────────
{
  const fresh = () => ({ writingDays: [1, 2, 3, 4, 5, 6, 0], activity: {}, rework: {}, cuts: {}, journal: {}, syncLog: [] });
  const add = (s, k, id, p, t = '10:00') => { s.activity[k] = Math.round(((s.activity[k] || 0) + p) * 100) / 100; return C.notePart(s, k, id, p, t); };
  const [MO, TU, WE, TH] = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'];

  // « +1 page » trois fois sur la même partie : une seule entrée ; une autre partie, une autre entrée
  const s = fresh();
  for (const id of ['a', 'a', 'b', 'a']) add(s, MO, id, 1);
  assert.deepEqual(s.journal[MO].map(e => [e.s, e.p, e.n]), [['b', 1, ''], ['a', 3, '']]);
  assert.deepEqual(C.partsOn(s, MO), [{ s: 'a', p: 3 }, { s: 'b', p: 1 }], 'la dernière touchée d\'abord');
  assert.equal(C.looseOn(s, MO), 0);

  // Qui note à la main, qui écrit dans l'éditeur : la plupart des trois derniers jours écrits, sans compter aujourd'hui
  {
    const h = fresh();
    const typed = (k, p) => { h.activity[k] = p; (h.time = h.time || {})[k] = [{ a: '09:00', b: '09:40' }]; };
    assert.equal(C.notesByHand(h, TH), false, 'rien d\'écrit encore');
    typed(TH, 1);
    assert.equal(C.notesByHand(h, TH), false, 'aujourd\'hui ne dit rien des habitudes');
    add(h, MO, 'a', 2);
    assert.equal(C.notesByHand(h, TH), true);
    typed(TU, 1.2);
    assert.equal(C.notesByHand(h, TH), false, 'autant de l\'un que de l\'autre');
    add(h, WE, 'a', 1);
    h.time[WE] = [{ a: '09:00', b: '10:00' }];                 // une séance au chrono, puis des pages notées : c'est noté à la main
    assert.equal(C.notesByHand(h, TH), true);
    typed(TH, 0.6);
    assert.equal(C.notesByHand(h, '2026-12-25'), false, 'mardi et jeudi dans l\'éditeur, mercredi à la main');
    const old = { ...fresh(), activity: { [MO]: 1, [TU]: 2 } };   // des jours d'avant la 6.5 : ni partie, ni temps
    assert.equal(C.notesByHand(old, TH), true);
  }
  // Où sont allées les pages d'un jour : à la main, dans l'éditeur, dans un document ; la somme est le total affiché
  {
    const w = { ...fresh(), wrote: {}, syncLog: [] };
    const where = k => C.whereOn(w, k).map(x => [x.s || x.n || '?', x.p]);
    assert.deepEqual(where(MO), []);
    add(w, MO, 'a', 1);
    assert.deepEqual(where(MO), [['a', 1]]);
    w.activity[MO] = 3.17;
    C.wrotePart(w, MO, 'b', 2.17);
    assert.deepEqual(where(MO), [['b', 2.2], ['a', 1]]);
    w.activity[MO] = 4.4;
    assert.deepEqual(where(MO), [['b', 2.2], ['a', 1], ['?', 1.2]], 'ce dont on ne sait rien vient en dernier');
    w.syncLog = [{ d: MO, a: 1.23, c: [{ n: 'Terrain', d: 0.9 }, { n: 'Analyse', d: 0.4 }, { n: 'Annexes', d: -2 }] }, { d: TU, a: 9, c: [{ n: 'Autre jour', d: 9 }] }];
    assert.deepEqual(where(MO), [['b', 2.1], ['a', 1], ['Terrain', 0.9], ['Analyse', 0.4]], 'un écart d\'arrondi va à la première');
    w.syncLog[0].c = [{ n: 'Terrain', d: 3 }];
    assert.deepEqual(where(MO), [['b', 2.2], ['Terrain', 1.2], ['a', 1]], 'une seule partie a grandi : le reste est à elle');
    w.activity[MO] = 2;
    assert.deepEqual(where(MO).map(x => x[1]), [0, 0], 'jour corrigé depuis : les noms, sans nombres qui se contredisent');
    // Un jour déplacé emporte ce que l'on sait de ses parties
    w.activity = { [TU]: 1.5 }; w.wrote = { [TU]: { b: 1.5 } }; w.journal = {}; w.syncLog = [];
    assert.equal(C.movePages(w, TU, MO), true);
    assert.deepEqual([where(MO), where(TU), w.wrote[TU]], [[['b', 1.5]], [], { b: 0 }]);
    C.wrotePart(w, MO, 'b', -9);
    assert.equal(w.wrote[MO].b, 0);
  }
  // Des pages notées à la main puis recopiées dans le texte : les jours en rendent autant, et le premier garde les siennes
  {
    const w = { ...fresh(), wrote: {}, syncLog: [] };
    add(w, MO, 'b', 0.9); add(w, TU, 'a', 1);                  // lundi, dans le cahier ; mardi, une autre partie
    w.activity[WE] = 0.8;
    C.wrotePart(w, WE, 'b', 0.8);                              // mercredi, les mêmes pages tapées dans l'éditeur
    C.giveBack(w, 'b', 0.9, WE);
    assert.deepEqual([w.activity, C.partsOn(w, MO), C.partsOn(w, TU), w.wrote[WE]], [{ [MO]: 0.8, [TU]: 1, [WE]: 0 }, [{ s: 'b', p: 0.8 }], [{ s: 'a', p: 1 }], { b: 0 }]);
    // Notées et tapées le même jour : la note s'en va, ce que le texte a compté reste. Un jour ne rend jamais plus qu'il n'a
    const o = { ...fresh(), wrote: {}, syncLog: [] };
    add(o, MO, 'b', 1);
    o.activity[MO] = 1.7;
    C.wrotePart(o, MO, 'b', 0.7);
    C.giveBack(o, 'b', 1, MO);
    assert.deepEqual([o.activity[MO], C.partsOn(o, MO), o.wrote[MO].b], [0.7, [], 0.7]);
    C.giveBack(o, 'b', 5, TU);
    assert.deepEqual([o.activity, o.wrote[MO].b], [{ [MO]: 0 }, 0]);
  }
  // On ne retire pas plus que ce qui a été noté pour cette partie, et une saisie vidée s'en va
  assert.equal(C.notePart(s, MO, 'b', -2.5), -1);
  assert.deepEqual(s.journal[MO].map(e => [e.s, e.p]), [['a', 3]]);
  assert.equal(C.notePart(s, MO, 'b', -1), 0, 'plus rien à reprendre');
  assert.equal(C.notePart(s, MO, 'a', 0), 0);
  assert.equal(C.notePart(s, MO, '', 1), 0, 'sans partie, rien à noter');
  // Une note garde ses pages : la saisie suivante ne s'y mêle pas, et ses mots restent quand on les retire
  s.journal[TU] = [{ p: 2, s: 'a', n: 'Bonne séance', m: 0, t: '09:00' }, { p: 0, s: '#lecture', n: '', m: 0, t: '11:00', k: 'lecture' }];
  s.activity[TU] = 2;
  add(s, TU, 'a', 1);
  assert.deepEqual(C.partsOn(s, TU), [{ s: 'a', p: 3 }], 'lectures et joker n\'ont pas de pages');
  assert.equal(C.notePart(s, TU, 'a', -3), -3);
  assert.deepEqual(s.journal[TU].map(e => [e.p, e.n, e.k || '']), [[0, 'Bonne séance', ''], [0, '', 'lecture']]);

  // Une journée corrigée jusqu'à zéro n'est plus une journée d'écriture
  const z = fresh();
  add(z, MO, 'a', 2);
  assert.equal(C.isActiveDay(z, MO), true);
  z.activity[MO] = 0; C.fitParts(z, MO);
  assert.deepEqual([z.journal[MO], C.isActiveDay(z, MO), C.hasNotes(z.journal, MO)], [[], false, false]);
  // Corrigée de moitié : les dernières saisies cèdent d'abord
  add(z, TU, 'a', 2); add(z, TU, 'b', 2);
  z.activity[TU] = 1.5; C.fitParts(z, TU);
  assert.deepEqual(C.partsOn(z, TU), [{ s: 'a', p: 1.5 }]);

  // Les jours où une partie a reçu des pages, du plus récent au plus ancien
  const d = fresh();
  add(d, MO, 'a', 3); add(d, TU, 'b', 1); add(d, WE, 'a', 1); add(d, TH, 'a', 5);
  assert.deepEqual(C.notedDays(d, 'a', TH), [{ day: WE, p: 1 }, { day: MO, p: 3 }], 'aujourd\'hui n\'y est pas');
  assert.deepEqual(C.notedDays(d, 'c', TH), []);

  // La semaine affichée est la somme de ses cases, même quand un jour d'avant la 6.5 est resté sous zéro
  const w = { ...fresh(), activity: { [MO]: 1, [TU]: 2, [WE]: 1, [TH]: -2 }, cuts: {} };
  assert.deepEqual([C.writtenWeek(w, TH), C.writtenRange(w, MO, TH)], [4, 2]);
  assert.equal(C.writtenWeek({ ...w, cuts: { [TH]: 2.5 } }, TH), 4.5, 'ce qu\'on coupe n\'efface pas ce qu\'on écrit');

  // Un jour entier passe à un autre : pages, reprises, coupes et parties ; les notes restent
  const m = { ...fresh(), rework: { [TH]: 0.5 }, cuts: { [TH]: 0.3 } };
  add(m, TH, 'a', 2); add(m, WE, 'a', 1);
  m.journal[TH].push({ p: 0, s: null, n: 'Relu', m: 0, t: '12:00' });
  assert.equal(C.movePages(m, TH, WE), true);
  assert.deepEqual([m.activity, m.rework, m.cuts], [{ [TH]: 0, [WE]: 3 }, { [TH]: 0, [WE]: 0.5 }, { [TH]: 0, [WE]: 0.3 }]);
  assert.deepEqual([C.partsOn(m, WE), C.partsOn(m, TH), m.journal[TH].map(e => e.n)], [[{ s: 'a', p: 3 }], [], ['Relu']]);
  assert.equal(C.movePages(m, TH, WE), false, 'rien à déplacer');
  // Ce qu'un document a déjà vu, ou ce qui n'a pas de partie, le reste à son nouveau jour
  const v = fresh();
  add(v, TH, 'a', 2);
  v.journal[TH] = [{ ...v.journal[TH][0], c: 2 }, { p: 1, s: null, n: '', m: 0, t: '12:00' }];
  v.activity[TH] = 3;
  assert.equal(C.movePages(v, TH, WE), true);
  assert.deepEqual([v.journal[WE].map(e => [e.p, e.s, e.c || 0]), v.journal[TH], v.activity], [[[2, 'a', 2], [1, '', 0]], [], { [TH]: 0, [WE]: 3 }]);
  assert.equal(C.notedMeanwhile(v, () => true), 1, 'les deux pages déjà vues ne redeviennent pas nouvelles');
  assert.equal(C.movePages(m, WE, WE), false);

  // Notées au téléphone, puis relues dans le fichier : comptées une fois. Les parties d'un autre document ne sont pas concernées
  const n = fresh();
  add(n, TU, 'a', 1); add(n, TU, 'z', 4);
  n.journal[WE] = [{ p: 0.5, s: null, n: '', m: 0, t: '20:00' }];
  const covers = id => !id || id === 'a';
  assert.equal(C.notedMeanwhile(n, covers), 1.5);
  assert.equal(C.notedMeanwhile(n, covers, WE), 0.5, 'à partir d\'un jour');
  // Le document n'en montre encore qu'une partie : le reste attend la lecture qui l'aura
  C.markFound(n, covers, 1.2);
  assert.deepEqual([n.journal[TU].find(e => e.s === 'a').c, n.journal[WE][0].c], [1, 0.2], 'les plus anciennes d\'abord');
  assert.equal(C.notedMeanwhile(n, covers), 0.3);
  C.markFound(n, covers, 0);
  assert.equal(C.notedMeanwhile(n, covers), 0.3, 'une lecture qui ne trouve rien ne les efface pas');
  C.markFound(n, covers);
  assert.equal(C.notedMeanwhile(n, covers), 0, 'une fois vues, elles ne servent plus');
  assert.equal(C.notedMeanwhile(n, () => true), 4, 'l\'autre partie attend son document');
  add(n, TU, 'a', 1);
  assert.deepEqual(n.journal[TU].filter(e => e.s === 'a').map(e => [e.p, e.c || 0]), [[2, 1]], 'une page de plus sur la même ligne : une seule est nouvelle');
  assert.equal(C.notedMeanwhile(n, covers), 1);
  C.notePart(n, TU, 'a', -1.5);
  assert.deepEqual(n.journal[TU].filter(e => e.s === 'a').map(e => [e.p, e.c || 0]), [[0.5, 0.5]], 'retirées : celles que le document n\'avait pas d\'abord');
  // Tout ce qui date d'avant ce jour est tenu pour vu ; ensuite, seulement ce qui vient d'être trouvé
  const old = fresh();
  add(old, MO, 'a', 2); add(old, WE, 'a', 1);
  C.markFound(old, covers, 0.4, TU);
  assert.deepEqual([old.journal[MO][0].c, old.journal[WE][0].c, C.notedMeanwhile(old, covers)], [2, 0.4, 0.6]);
  // Un jour déplacé sur un autre garde le compte de ce qui a été vu
  assert.equal(C.movePages(old, MO, WE), true);
  assert.deepEqual([old.journal[WE].map(e => [e.p, e.c]), old.journal[MO], C.notedMeanwhile(old, covers)], [[[3, 2.4]], [], 0.6]);
  // Une version d'avant a repris la journée sans toucher à ses saisies : elles ne valent pas plus que la journée
  const low = fresh();
  add(low, TU, 'a', 2);
  low.activity[TU] = 0.5;
  assert.equal(C.notedMeanwhile(low, covers), 0.5);
  low.activity[TU] = 0;
  C.markFound(low, covers, 0);
  assert.equal(low.journal[TU][0].c, 2, 'et ce que la journée ne compte plus n\'attend rien');
  assert.equal(C.notedMeanwhile(low, covers), 0);

  // Où chercher dans un document relu ce qu'on a noté à la main. a et b y sont suivies ; from dit d'où viennent leurs pages
  const reads = (s, grown, written, more = {}) => C.matchNotes(s, { covers: id => !id || 'ab'.includes(id), from: id => id, grown: new Map(Object.entries(grown)), written, day: TH, ...more });
  // Notées sur « a », qu'il n'a pas : elles ne prennent rien à ce qui s'écrit dans « b » les jours suivants
  let r = fresh();
  add(r, MO, 'a', 2);
  assert.deepEqual(reads(r, { a: 0, b: 1 }, 1), { found: 0, left: [{ s: 'a', day: MO, p: 2 }] });
  assert.equal(C.notedMeanwhile(r, () => true), 0, 'un document enregistré trois jours plus tard les aurait');
  // Le jour même, une page notée sur « a » et écrite dans « b » ne compte pas deux fois ; ce qui manque attend encore
  r = fresh();
  add(r, TH, 'a', 2);
  assert.deepEqual(reads(r, { a: 0, b: 0.5 }, 0.5), { found: 0.5, left: [{ s: 'a', day: TH, p: 1.5 }] });
  assert.deepEqual(reads(r, { a: 1, b: 0 }, 1), { found: 1, left: [{ s: 'a', day: TH, p: 0.5 }] });
  assert.deepEqual(reads(r, { a: 3, b: 0 }, 3), { found: 0.5, left: [] }, 'le reste, et pas deux fois ce qui l\'était déjà');
  // Chez elle d'abord : la page d'avant-hier se retrouve dans « a », celle d'aujourd'hui dans « b », et chacune une fois
  r = fresh();
  add(r, TU, 'a', 1); add(r, TH, 'a', 1);
  assert.deepEqual(reads(r, { a: 1, b: 1 }, 2), { found: 2, left: [] });
  r = fresh();
  add(r, TU, 'a', 1); add(r, TH, 'a', 1);
  assert.deepEqual(reads(r, { a: 0, b: 3 }, 3), { found: 1, left: [{ s: 'a', day: TU, p: 1 }] }, 'celle d\'avant-hier n\'est cherchée que chez elle');
  // Une page coupée dans la même partie en cache une écrite : elle se trouve quand même, jamais au-delà de ce qui est écrit
  r = fresh();
  add(r, TH, 'a', 2);
  assert.deepEqual(reads(r, { a: -1, b: 0 }, 1).found, 1);
  // « +1 page » se note sur la partie en cours : elle a pu être écrite n'importe où, comme une page sans partie
  r = fresh();
  r.activity[TH] = 2; C.notePart(r, TH, 'a', 1, '10:00', true); r.journal[TH].push({ p: 1, s: null, n: '', m: 0, t: '11:00' });
  assert.deepEqual(reads(r, { a: 0, b: 1.5 }, 1.5), { found: 1.5, left: [{ s: '', day: TH, p: 0.5 }] });
  // Un geste et un nombre tapé restent deux lignes, et se déplacent sans se mélanger
  r = fresh();
  r.activity[TU] = 3; C.notePart(r, TU, 'a', 1, '10:00', true); C.notePart(r, TU, 'a', 1, '10:05'); C.notePart(r, TU, 'a', 1, '10:10', true);
  assert.deepEqual(r.journal[TU].map(e => [e.p, e.q || 0]), [[1, 0], [2, 1]]);
  C.movePages(r, TU, WE);
  assert.deepEqual(r.journal[WE].map(e => [e.p, e.q || 0]), [[1, 0], [2, 1]]);
  assert.deepEqual(C.partsOn(r, WE), [{ s: 'a', p: 3 }], 'une seule partie à l\'écran');
  // D'où viennent les pages de « a » ? Inconnu : on cherche partout, comme avant la 6.6
  r = fresh();
  add(r, TH, 'a', 2);
  assert.equal(reads(r, { b: 1 }, 1, { from: id => (id === 'b' ? 'b' : '') }).found, 1);
  // Un autre document est suivi : une page sans partie peut être chez lui, elle l'attend
  r = fresh();
  r.activity[MO] = 1; r.journal[MO] = [{ p: 1, s: null, n: '', m: 0, t: '' }];
  reads(r, { a: 0, b: 0 }, 0, { sole: false });
  assert.equal(C.notedMeanwhile(r, () => true), 1);
  reads(r, { a: 0, b: 0 }, 0);
  assert.equal(C.notedMeanwhile(r, () => true), 0);

  // Écrites mardi, lues mercredi : compléter mardi les reprend à mercredi
  const l = { ...fresh(), activity: { [WE]: 2.5 }, syncLog: [
    { t: `${MO}T21:00`, k: 'doc', d: MO, a: 1 }, { t: `${WE}T19:00`, k: 'doc', d: WE, a: 2.5 }] };
  assert.deepEqual(C.creditedLater(l, TU), { day: WE, p: 2.5 });
  assert.equal(C.creditedLater(l, WE), null, 'pas de lecture plus tard');
  assert.equal(C.creditedLater(l, '2026-12-20'), null, 'avant la première lecture connue, on n\'en sait rien');
  assert.equal(C.creditedLater({ ...l, activity: { [WE]: 0 } }, TU), null, 'déjà reprises');
  // « C'était hier » : ce que la synchro avait porté, et rien d'autre
  const y = { ...fresh(), activity: { [TH]: 3 }, rework: { [TH]: 1 }, cuts: { [TH]: 0.4 } };
  const e = { t: `${TH}T09:00`, k: 'doc', d: TH, a: 1.8, r: 0.6, u: 0.4, b: 0 };
  C.moveSync(y, e, WE);
  assert.deepEqual([y.activity, y.rework, y.cuts, e.d], [{ [TH]: 1.2, [WE]: 1.8 }, { [TH]: 0.4, [WE]: 0.6 }, { [TH]: 0, [WE]: 0.4 }, WE]);
  C.moveSync(y, e, WE);
  assert.equal(y.activity[WE], 1.8, 'deux fois le même geste ne compte qu\'une');
}
console.log('core.js : corriger juste, compter une fois OK');

// ── Citations : ne rien perdre (paper.js, cites.js, schema.js) ─────────────
{
  const { readFileSync } = await import('node:fs');
  const P = await import('../paper.js');
  const S = await import('../schema.js');
  const K = await import('../cites.js');
  const { openZip } = await import('../zip.js');
  const { comparePrints } = await import('../prints.js');
  const { EditorState, TextSelection, NodeSelection, Fragment, Slice, inputRules, history, undo } = await import('../vendor/prosemirror/pm.js');
  const m = (type, attrs) => (attrs ? { type, attrs } : { type });
  const t = (text, ...marks) => (marks.length ? { type: 'text', text, marks } : { type: 'text', text });
  const p = (...content) => ({ type: 'paragraph', attrs: { align: null }, ...(content.length ? { content } : {}) });
  const note = (...content) => ({ type: 'footnote', content });
  const doc = (...content) => P.cleanDoc({ type: 'doc', content });
  const item = (key = 'ABCD1234', more = {}) => ({ id: `u1-${key}`, uris: [`http://zotero.org/users/1/items/${key}`], itemData: { id: `u1-${key}`, type: 'book', title: 'Les ponts', author: [{ family: 'Dupont', given: 'A.' }], issued: { 'date-parts': [[2020]] } }, ...more });
  const csl = (citationID, properties = {}, ...items) => JSON.stringify({ citationID, properties, citationItems: items.length ? items : [item('ABCD1234', { locator: '45', label: 'page' })] });
  const cite = c => m('cite', { csl: c });
  const [A, B, C1] = ['aaaaaaaa', 'bbbbbbbb', 'cccccccc'].map(id => csl(id));
  const cell = (...content) => ({ type: 'table_cell', attrs: { colspan: 1, rowspan: 1, colwidth: null }, content: [p(...content)] });
  // Des citations partout où il peut y en avoir : titre, paragraphe, note, côte à côte, légende, cellule, bloc cité, passage en italique
  const everywhere = doc(
    { type: 'heading', attrs: { level: 1, id: 's1', align: null }, content: [t('Contexte '), t('(Dupont, 2020)', cite(A))] },
    p(t('Un fait '), t('(Dupont, ', cite(A)), t('Les ponts', m('em'), cite(A)), t(', p. 45)', cite(A)), t(', puis un autre'), note(t('Voir '), t('Dupont', m('smallcaps'), cite(B)), t(', p. 45.', cite(B)), t(' Et la suite.')), t('.')),
    p(t('Côte à côte '), t('(a)', cite(A)), t('(b)', cite(B))),
    { type: 'figure', attrs: { id: 'abcdefgh12345678', w: 60, align: null, nw: 800, nh: 400, alt: '' }, content: [t('Figure 1, d\'après '), t('Dupont', cite(C1))] },
    { type: 'table', content: [{ type: 'table_row', content: [cell(t('Un pont '), t('(Dupont, 2020)', cite(A))), cell(t('1920'))] }] },
    { type: 'blockquote', content: [p(t('Cité. '), t('(Dupont, 2020)', cite(B)))] },
    p(t('En italique ', m('em')), t('(Dupont, 2020)', m('em'), cite(A)), t(' jusqu\'au bout.', m('em'))),
    p(t('En gras et surligné : '), t('(Dupont, ', m('strong'), m('highlight', { color: 'green' }), cite(B)), t('2020)', m('strong'), m('em'), m('highlight', { color: 'green' }), cite(B))),
    { type: 'paragraph', attrs: { align: null, bib: true }, content: [t('Dupont, A. (2020). '), t('Les ponts', m('em')), t('.')] },
    p(t('Fin.')),
  );
  const citesIn = root => { const out = []; root.descendants((n, pos) => { if (n.type.name === 'citation') out.push({ n, pos }); }); return out; };
  const saved = node => P.cleanDoc(K.citesToMarks(node.toJSON()));

  // Nettoyage : la référence, les petites capitales et la bibliographie restent ; nettoyer deux fois ne change rien
  assert.deepEqual(P.cleanDoc(everywhere), everywhere);
  assert.deepEqual(everywhere.content[1].content[2], t('Les ponts', m('em'), cite(A)));
  assert.equal(everywhere.content[8].attrs.bib, true);
  // Une référence illisible : la marque part, les mots restent
  for (const bad of ['pas du JSON', '{"citationItems":[]}', '{"citationItems":[null]}', '[]', '', undefined, 12]) assert.deepEqual(doc(p(t('Vu '), t('(Dupont, 2020)', m('em'), cite(bad)))).content[0].content, [t('Vu '), t('(Dupont, 2020)', m('em'))], String(bad));
  assert.deepEqual(doc({ type: 'bullet_list', content: [{ type: 'list_item', content: [{ ...p(t('a')), attrs: { bib: true } }] }] }, { type: 'blockquote', content: [{ ...p(t('b')), attrs: { bib: true } }] }), doc({ type: 'bullet_list', content: [{ type: 'list_item', content: [p(t('a'))] }] }, { type: 'blockquote', content: [p(t('b'))] }), 'une entrée de bibliographie est un paragraphe du texte');
  // Un bloc citation arrivé tel quel dans un texte à enregistrer (lecture oubliée quelque part) : ses mots, sa référence et sa mise en forme restent
  assert.deepEqual(doc(p(t('Vu '), { type: 'citation', attrs: { csl: A }, marks: [m('strong')], content: [t('(Dupont, '), t('Les ponts', m('em')), t(')')] })).content[0].content,
    [t('Vu '), t('(Dupont, ', m('strong'), cite(A)), t('Les ponts', m('strong'), m('em'), cite(A)), t(')', m('strong'), cite(A))]);
  assert.equal(P.plain(doc(p({ type: 'citation', attrs: { csl: A } })).content[0])[0], '(…)', 'jamais une citation sans texte : elle disparaîtrait');

  // Du texte enregistré à l'éditeur, et retour : le même texte, une citation par bloc, jamais une page blanche
  const opened = S.toNode(everywhere);
  opened.check();
  // Titre, paragraphe, note, deux côte à côte, légende, cellule, bloc cité, passage en italique, gras et surligné
  assert.equal(citesIn(opened).length, 10);
  assert.deepEqual(saved(opened), everywhere, 'l\'aller-retour ne change rien');
  assert.equal(opened.textContent, everywhere.content.map(b => P.paras({ type: 'doc', content: [b] }).map(x => (x.node.content || []).map(c => (c.content || [c]).map(y => y.text).join('')).join('')).join('')).join(''));
  const wears = citesIn(opened).map(x => x.n.marks.map(y => y.type.name).join());
  assert.deepEqual(wears.slice(0, 8), Array(8).fill(''), 'l\'italique ou les petites capitales d\'un bout de citation viennent de son style');
  assert.equal(wears[8], 'em', 'au milieu d\'un passage en italique, l\'italique est celui du passage');
  assert.equal(wears[9], 'strong,highlight', 'ce que l\'on a donné à la citation entière est aussi sur le bloc');
  const bare = doc(p(t('Un texte '), t('sans', m('strong')), t(' citation'), note(t('ni dans ses notes'))));
  assert.equal(K.citesToNodes(bare), bare, 'rien à changer : le même objet');
  const plainJson = S.toNode(bare).toJSON();
  assert.equal(K.citesToMarks(plainJson), plainJson);

  // Mots et pages : une citation compte comme dans Word. Ce qui a été écrit, retravaillé ou coupé ne la regarde pas
  const lorem = 'La recherche avance par petites touches, et chaque journée ajoute quelques lignes au texte ';
  const styled = (text, ...marks) => doc(...Array.from({ length: 30 }, (_, i) => p(t(lorem.repeat(3)), t(text, ...marks, cite(csl(`id${i}`))), t('.'))));
  const bareText = doc(...Array.from({ length: 30 }, () => p(t(`${lorem.repeat(3)}(Dupont, 2020, p. 45).`))));
  assert.deepEqual(P.count(styled('(Dupont, 2020, p. 45)')), P.count(bareText));
  assert.equal(P.measure(styled('(Dupont, 2020, p. 45)'), P.LAYOUT).pages, P.measure(bareText, P.LAYOUT).pages);
  const longer = styled('(Dupont, Martin et Durand, Les ponts suspendus, 2020, p. 45, cité par Roux, 2022, p. 12)');
  assert.ok(P.measure(longer, P.LAYOUT).words > P.count(bareText).words + 300);
  const restyled = comparePrints(P.printsOf(styled('(Dupont, 2020, p. 45)')), P.printsOf(longer));
  assert.deepEqual([restyled.written, restyled.reworked, restyled.cut], [0, 0, 0], 'changer de style n\'est pas écrire');
  const noted = n => doc(p(t(lorem), note(t(n, cite(A)))));
  assert.deepEqual(P.printsOf(noted('Dupont, Les ponts, p. 45.')), P.printsOf(noted('Ibid.')), 'dans une note non plus');
  const listed = doc(p(t(lorem)), ...Array.from({ length: 20 }, () => ({ ...p(t('Dupont, A. (2020). Les ponts. Éditions du Quai.')), attrs: { align: null, bib: true } })));
  assert.deepEqual(P.printsOf(listed), P.printsOf(doc(p(t(lorem)))), 'ni la bibliographie');
  assert.ok(P.count(listed).words > 150 && P.measure(listed, P.LAYOUT).pages > 0.6, 'elle a ses mots et ses pages');
  const caps = f => P.measure(doc(...Array.from({ length: 40 }, () => p(f(lorem.repeat(4))))), P.LAYOUT).pages;
  const [low, small, up] = [caps(x => t(x)), caps(x => t(x, m('smallcaps'))), caps(x => t(x.toUpperCase()))];
  assert.ok(low < small && small < up, `minuscules ${low}, petites capitales ${small}, majuscules ${up}`);

  // Le nom d'une partie est celui de son titre sans la citation ; renommée au plan, elle garde sa citation
  assert.equal(P.titleOf(everywhere.content[0]), 'Contexte');
  assert.equal(P.measure(everywhere, P.LAYOUT).heads[0].title, 'Contexte');
  assert.deepEqual(P.withPlanTitles(everywhere, [{ id: 's1', title: 'Cadre', was: 'Contexte', target: 2 }]).content[0].content, [t('Cadre '), t('(Dupont, 2020)', cite(A))]);

  // Export : la page web et l'impression ont les petites capitales et le retrait suspendu de la bibliographie
  const book = { title: '', chapters: [{ title: 'Chapitre 1', doc: everywhere }] };
  const html = P.toHtml(book, P.LAYOUT);
  assert.match(html, /<span style="font-variant:small-caps">Dupont<\/span>/);
  assert.match(html, /<p class="bib">Dupont, A\. \(2020\)\. <em>Les ponts<\/em>\.<\/p>/);
  assert.match(html, /body \.bib\{margin:0pt 0 8pt 36pt;text-indent:-36pt;text-align:left\}/);
  assert.ok(!html.includes('citationID') && !P.toMarkdown(book).includes('citationID') && !P.toText(book).includes('citationID'), 'la référence n\'est que pour Word');
  assert.match(P.toText(book), /Un fait \(Dupont, Les ponts, p\. 45\), puis un autre/);

  // Export Word : chaque citation est un champ de Zotero, avec sa référence et le texte affiché
  const zotero = { style: 'http://www.zotero.org/styles/chicago-fullnote-bibliography', locale: 'fr-FR', noteType: 1, bibl: '{"uncited":[["http://zotero.org/users/1/items/ZZZZ9999"]],"omitted":[],"custom":[]}' };
  const read = async bytes => openZip(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const un = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');
  const fields = xml => [...xml.matchAll(/<w:fldChar w:fldCharType="begin"\/><\/w:r><w:r><w:instrText xml:space="preserve"> (.*?) <\/w:instrText><\/w:r><w:r><w:fldChar w:fldCharType="separate"\/><\/w:r>(.*?)<w:r><w:fldChar w:fldCharType="end"\/><\/w:r>/gs)].map(([, code, shown]) => ({ code: un(code), text: un([...shown.matchAll(/<w:t [^>]*>(.*?)<\/w:t>/g)].map(x => x[1]).join('')) }));
  const zip = await read(await P.toDocx({ ...book, zotero }, P.LAYOUT));
  const main = await zip.text('word/document.xml');
  const all = fields(main);
  assert.deepEqual(all.map(f => f.code.slice(0, 31)), [...Array(9).fill('ADDIN ZOTERO_ITEM CSL_CITATION '), 'ADDIN ZOTERO_BIBL {"uncited":[['], 'neuf dans le texte, la dixième est dans la note');
  assert.deepEqual(all.slice(0, 4).map(f => f.text), ['(Dupont, 2020)', '(Dupont, Les ponts, p. 45)', '(a)', '(b)']);
  const code = JSON.parse(all[1].code.slice(31));
  assert.deepEqual([code.citationID, code.citationItems, code.properties], ['aaaaaaaa', JSON.parse(A).citationItems, { noteIndex: 0 }], 'sans « plainCitation », Zotero remet en forme sans rien demander');
  assert.match(all[9].code, / CSL_BIBLIOGRAPHY$/);
  assert.match(main, /<w:pStyle w:val="Bibliography"\/>/);
  assert.match(await zip.text('word/styles.xml'), /w:styleId="Bibliography".*?<w:ind w:left="720" w:hanging="720"\/>/);
  const [inNote] = fields(await zip.text('word/footnotes.xml'));
  assert.deepEqual([inNote.text, JSON.parse(inNote.code.slice(31)).properties.noteIndex], ['Dupont, p. 45.', 1], 'dans une note : son numéro');
  assert.match(await zip.text('word/footnotes.xml'), /<w:smallCaps\/>/);
  // Le style de citation du document : en morceaux de 255 signes au plus, là où Zotero le lit
  const custom = await zip.text('docProps/custom.xml');
  const parts = [...custom.matchAll(/name="ZOTERO_PREF_(\d+)"><vt:lpwstr>(.*?)<\/vt:lpwstr>/gs)].map(x => [Number(x[1]), un(x[2])]);
  assert.ok(parts.length > 1 && parts.every(([n, x], i) => n === i + 1 && x.length <= 255), `${parts.length} morceaux`);
  assert.match(parts.map(x => x[1]).join(''), /^<data data-version="3".*<style id="http:\/\/www\.zotero\.org\/styles\/chicago-fullnote-bibliography" locale="fr-FR".*<pref name="noteType" value="1"\/>.*<\/data>$/);
  assert.match(await zip.text('[Content_Types].xml'), /PartName="\/docProps\/custom\.xml"/);
  assert.match(await zip.text('_rels/.rels'), /custom-properties" Target="docProps\/custom\.xml"/);
  // Sans style connu, on n'en invente pas un : Zotero le demandera
  assert.equal(await (await read(await P.toDocx(book, P.LAYOUT))).text('docProps/custom.xml'), null);
  // Une source sans adresse en reçoit une, toujours la même ; sans adresse ni fiche, la citation sort en texte ordinaire
  const uriOf = async c => { const [f] = fields(await (await read(await P.toDocx({ chapters: [{ title: '', doc: doc(p(t('(x)', cite(c)))) }] }, P.LAYOUT))).text('word/document.xml')); return f ? JSON.parse(f.code.slice(31)).citationItems[0].uris[0] : null; };
  const noUri = csl('dddddddd', {}, { id: 7, itemData: item().itemData });
  assert.match(await uriOf(noUri), /^urn:ref:\w+$/);
  assert.equal(await uriOf(noUri), await uriOf(csl('eeeeeeee', {}, { id: 8, itemData: item().itemData })));
  assert.equal(await uriOf(csl('ffffffff', {}, { id: 9 })), null);
  // Un texte retouché à la main dans Word : ce que Zotero avait écrit part avec, il demandera avant de le remettre
  const [kept] = fields(await (await read(await P.toDocx({ chapters: [{ title: '', doc: doc(p(t('(retouché)', cite(csl('gggggggg', { plainCitation: '(Dupont, 2020)' }))))) }] }, P.LAYOUT))).text('word/document.xml'));
  assert.equal(JSON.parse(kept.code.slice(31)).properties.plainCitation, '(Dupont, 2020)');

  // Les textes d'aujourd'hui : même nettoyage, mêmes mesures, mêmes fichiers qu'en 6.4.0, à l'octet près
  if (version640) {
    const O = version640.paper;
    const today = { type: 'doc', content: [
      { type: 'heading', attrs: { level: 1, id: 's1', align: null }, content: [t('Contexte'), note(t('Une source.'))] },
      p(t('Du '), t('gras', m('strong')), t(' et une '), t('police', m('font', { name: 'Garamond' }), m('size', { z: 14 })), note(t('Voir '), t('Dupont', m('em')), t('.')), t(', H'), t('2', m('sub')), t('O.')),
      { type: 'paragraph', attrs: { align: 'center', ind: 2 }, content: [t('En retrait.')] },
      { type: 'bullet_list', content: [{ type: 'list_item', content: [p(t('un'))] }, { type: 'list_item', content: [p(t('deux'))] }] },
      { type: 'table', content: [{ type: 'table_row', content: [cell(t('a')), cell(t('b'))] }] },
      { type: 'blockquote', content: [p(t('Cité.'))] }, { type: 'scene_break' }, ...bareText.content, { type: 'page_break' }, p(t('Fin.')),
    ] };
    const now = P.cleanDoc(today);
    const at = new Date('2026-12-24T10:00:00Z');
    assert.deepEqual(now, O.cleanDoc(today));
    assert.deepEqual(P.cleanDoc(K.citesToMarks(S.toNode(today).toJSON())), now, 'et passé par l\'éditeur aussi');
    for (const f of ['count', 'printsOf', 'plain', 'imagesOf']) assert.deepEqual(P[f](now), O[f](now), f);
    // La mesure n'a changé que d'une chose : le blanc laissé par un saut de page n'est plus compté, ni au texte ni à la partie qu'il termine
    const same = ({ words, chars, notes, total, breaks, empty, heads }) => ({ words, chars, notes, total, breaks, empty, heads: heads.map(({ off, ...h }) => h) });
    const [mine, theirs] = [P.measure(now, P.LAYOUT), O.measure(now, O.LAYOUT)];
    assert.deepEqual(same(mine), same(theirs));
    assert.deepEqual([mine.pages, theirs.pages > mine.pages], [theirs.solid, true]);
    const b = { title: 'Mémoire', chapters: [{ title: 'Chapitre 1', doc: now }] };
    for (const f of ['toText', 'toMarkdown', 'toHtmlBody']) assert.equal(P[f](b, P.LAYOUT), O[f](b, O.LAYOUT), f);
    assert.ok(Buffer.from(await P.toDocx(b, P.LAYOUT, at)).equals(Buffer.from(await O.toDocx(b, O.LAYOUT, at))), 'le fichier Word');
    // Et la 6.4.0 devant un texte qui cite (gardé sur l'appareil, vieil onglet) : elle perd les références, jamais les mots
    assert.equal(O.toText({ title: '', chapters: [{ title: '', doc: O.cleanDoc(everywhere) }] }), P.toText({ title: '', chapters: [{ title: '', doc: everywhere }] }));
  }

  // ── Dans l'éditeur ──
  const stateOf = (json, ...plugins) => EditorState.create({ doc: S.toNode({ type: 'doc', content: [].concat(json) }), plugins: [K.wholeCites(), ...plugins] });
  const recite = (state, texts) => { const tr = K.reciteOn(state.tr, texts); return tr.docChanged ? tr : null; };
  const at = (state, pos) => state.apply(state.tr.setSelection(TextSelection.create(state.doc, pos)));
  const run = (state, cmd) => { let next = null; cmd(state, tr => { next = state.apply(tr); }); return next; };
  const pick = state => state.apply(state.tr.setSelection(NodeSelection.create(state.doc, citesIn(state.doc)[0].pos)));
  /** Une frappe : les corrections d'abord, sinon la lettre telle quelle. */
  const type = (state, text) => {
    let next = null;
    const view = { state, composing: false, dispatch: tr => { next = state.apply(tr); } };
    for (const pl of state.plugins) if (!next && pl.props.handleTextInput) pl.props.handleTextInput.call(pl, view, state.selection.from, state.selection.to, text);
    return next || state.apply(state.tr.insertText(text));
  };
  const shown = state => state.doc.firstChild.content.content.map(n => (n.isText ? n.text : `[${n.textContent}]`)).join('');

  // Collée deux fois, une citation a chaque fois un numéro à elle : côte à côte, elles restent deux
  {
    const c = S.toNode(doc(p(t('(Dupont, 2020)', cite(A))))).firstChild.firstChild;
    const twice = K.renewCites(new Slice(Fragment.from([c, c]), 0, 0)).content.content;
    const ids = twice.map(n => JSON.parse(n.attrs.csl).citationID);
    assert.ok(ids.every(id => /^\w{8}$/.test(id) && id !== 'aaaaaaaa') && ids[0] !== ids[1], ids.join());
    assert.deepEqual(JSON.parse(twice[0].attrs.csl).citationItems, JSON.parse(A).citationItems);
    const back = saved(S.toNode({ type: 'doc', content: [{ type: 'paragraph', content: K.citesToMarks({ content: twice.map(n => n.toJSON()) }).content }] }));
    assert.equal(back.content[0].content.length, 2);
    const inside = K.renewCites(new Slice(S.toNode(doc(p(t('a'), note(t('Ibid.', cite(A)))))).content, 1, 1));
    assert.notEqual(JSON.parse(citesIn(inside.content)[0].n.attrs.csl).citationID, 'aaaaaaaa', 'dans une note aussi');
    const none = new Slice(S.toNode(bare).content, 0, 0);
    assert.equal(K.renewCites(none), none);
    // Venue de Google Docs, elle n'est que du texte : le lien vers zotero.org s'en va, dans le texte comme dans une note, les autres restent
    const link = href => ({ type: 'link', attrs: { href } });
    const docs = p(t('Vu '), t('(Koh, ', link('https://www.zotero.org/google-docs/?aB3')), t('2015', link('https://www.google.com/url?q=https://www.zotero.org/google-docs/?aB3&sa=D'), { type: 'em' }), t(' ici', link('https://www.zotero.org/support/')));
    for (const inNote of [false, true]) assert.deepEqual(JSON.parse(JSON.stringify(K.renewCites(new Slice(S.toNode(doc(docs)).content, 0, 0), inNote).content))[0].content, [t('Vu (Koh, '), t('2015', { type: 'em' }), t(' ici', link('https://www.zotero.org/support/'))]);
  }

  // Les corrections de la frappe ne franchissent pas le bord d'une citation ou d'une note
  {
    const rules = () => inputRules({ rules: S.typoRules(true) });
    const end = json => { const s = stateOf(json, rules()); return at(s, s.doc.content.size - 1); };
    assert.equal(shown(type(end(p(t('Il dit'), note(t('Ibid.')), t('.'))), '.')), 'Il dit[Ibid.]..', 'le point de la note n\'est pas celui de la phrase');
    assert.equal(shown(type(end(p(t('Il dit '), t('Dupont, op. cit.', cite(A)), t('.'))), '.')), 'Il dit [Dupont, op. cit.]..');
    assert.equal(shown(type(end(p(t('Vu '), t('a-', cite(A)))), '-')), 'Vu [a-]-');
    assert.equal(shown(type(end(p(t('« Oui » '), t('(Dupont, 2020)', cite(A)))), '"')), '« Oui » [(Dupont, 2020)]\u00A0»', 'après une citation, le guillemet se ferme');
    assert.equal(shown(type(end(p(t('Il dit..'))), '.')), 'Il dit…');
    assert.equal(shown(type(end(p(t('Il dit '))), '"')), 'Il dit «\u00A0');
    assert.equal(shown(type(end(p(t('('), t('Dupont', cite(A)), t(' et fin '))), ';')), '([Dupont] et fin\u00A0;');
    // Une frappe qui remplace une sélection : une note entière, ou la fin d'un paragraphe et le début du suivant, n'empêchent rien
    const pickOut = (json, from, to) => { const s = stateOf(json, rules()); return s.apply(s.tr.setSelection(TextSelection.create(s.doc, from, to(s.doc)))); };
    const over = k => shown(type(pickOut(p(t('Avant '), note(t('Une note.')), t(' après.')), 7, d => 7 + d.firstChild.child(1).nodeSize + 1), k));
    assert.deepEqual(['"', '\''].map(over), ['Avant «\u00A0après.', 'Avant ’après.'], 'par-dessus un appel de note');
    const across = k => shown(type(pickOut([p(t('Premier paragraphe.')), p(t('Second paragraphe.'))], 9, d => d.firstChild.nodeSize + 8), k));
    assert.deepEqual(['"', '\''].map(across), ['Premier «\u00A0paragraphe.', 'Premier ’paragraphe.'], 'sur deux paragraphes');
    // Mais ce qui est corrigé avant la sélection ne franchit toujours aucun bord, et ses deux bouts restent dehors
    assert.equal(shown(type(pickOut(p(t('12'), note(t('3')), t(') suite')), 7, () => 9), ' ')), '12[3]) uite', 'ni la note ni le chiffre ne partent');
    // *** devant un paragraphe écrit : il passe sous la ligne, il ne disparaît pas
    const stars = (json, from, to = () => from) => type(pickOut(json, from, to), '*').doc.content.content.map(n => (n.type.name === 'scene_break' ? '***' : n.textContent));
    assert.deepEqual(stars(p(t('**Le deuxième paragraphe, écrit hier.')), 3), ['***', 'Le deuxième paragraphe, écrit hier.']);
    assert.deepEqual(stars(p(t('**')), 3), ['***', '']);
    assert.deepEqual(stars(p(t('**un deux')), 3, () => 6), ['***', 'deux'], 'seul ce qui était sélectionné est remplacé');
    assert.deepEqual(stars([p(t('**un')), p(t('deux trois'))], 3, () => 11), ['*** trois']);
  }

  // La bibliographie est refaite d'un bloc (par Zotero dans Word, ou ici) : rien de ce que l'on écrit soi-même ne s'y trouve
  {
    const { splitBlock, joinBackward, joinForward, deleteSelection } = await import('../vendor/prosemirror/pm.js');
    const entry = (...content) => ({ ...p(...content), attrs: { align: null, bib: true } });
    const LIST = [p(t('Avant.')), entry(t('Dupont, J. (2020). '), t('Les ponts', m('em')), t('.')), entry(t('Martin, J. (2019). Les câbles.')), p(t('Une annexe.'))];
    const list = state => state.doc.content.content.map(n => (n.attrs.bib ? '§ ' : '') + n.textContent);
    const start = () => stateOf(LIST, K.ownBib('jdb-quiet'), history());
    const find = (state, s, after = false) => { let at = -1; state.doc.descendants((n, pos) => { if (at < 0 && n.isText && n.text.includes(s)) at = pos + n.text.indexOf(s) + (after ? s.length : 0); }); return at; };
    const caret = (state, s, after) => at(state, find(state, s, after));
    const write = (state, text) => state.apply(state.tr.insertText(text));
    const paste = (state, slice) => state.apply(state.tr.replaceSelection(K.renewCites(slice)));
    const s = start();
    const [D, M2] = ['§ Dupont, J. (2020). Les ponts.', '§ Martin, J. (2019). Les câbles.'];
    assert.deepEqual(list(s), ['Avant.', D, M2, 'Une annexe.']);
    // Entrée au début de la première entrée, puis écrire sur la ligne du dessus
    const above = run(caret(s, 'Dupont, J.'), splitBlock);
    assert.deepEqual(list(above), ['Avant.', '', D, M2, 'Une annexe.'], 'la ligne vide est ordinaire, l\'entrée reste une entrée');
    assert.deepEqual(list(write(at(above, above.doc.firstChild.nodeSize + 1), 'Mes sources.')), ['Avant.', 'Mes sources.', D, M2, 'Une annexe.']);
    // Écrire par-dessus la bibliographie, ou l'effacer puis écrire
    const all = s.apply(s.tr.setSelection(TextSelection.create(s.doc, find(s, 'Dupont'), find(s, 'Les câbles.', true))));
    assert.deepEqual(list(write(all, 'De ma main.')), ['Avant.', 'De ma main.', 'Une annexe.']);
    const wiped = run(all, deleteSelection);
    assert.deepEqual(list(wiped), ['Avant.', '', 'Une annexe.']);
    assert.deepEqual(list(write(wiped, 'De ma main.')), ['Avant.', 'De ma main.', 'Une annexe.']);
    // Réunie au paragraphe qui suit, de l'un ou de l'autre côté
    const joined = ['Avant.', D, 'Martin, J. (2019). Les câbles.Une annexe.'];
    assert.deepEqual(list(run(caret(s, 'Une annexe'), joinBackward)), joined);
    assert.deepEqual(list(run(caret(s, 'Les câbles.', true), joinForward)), joined);
    // Coupée, complétée ; un mot mis en gras n'y change rien
    const cut = run(caret(s, ' Les câbles.'), splitBlock);
    assert.deepEqual(list(cut), ['Avant.', D, 'Martin, J. (2019).', ' Les câbles.', 'Une annexe.']);
    assert.deepEqual(list(write(caret(s, 'câbles', true), ' tendus')), ['Avant.', D, 'Martin, J. (2019). Les câbles tendus.', 'Une annexe.']);
    assert.deepEqual(list(s.apply(s.tr.addMark(find(s, 'Martin'), find(s, 'Les câbles.', true), S.M.strong.create()))), list(s));
    // Coller à la fin d'une entrée ; recopier une entrée ailleurs, où elle est un paragraphe comme un autre
    const pasted = paste(caret(s, 'Les câbles.', true), new Slice(S.toNode(doc(p(t(' Lu deux fois.')), p(t('Et relu.')))).content, 1, 1));
    assert.deepEqual(list(pasted), ['Avant.', D, 'Martin, J. (2019). Les câbles. Lu deux fois.', 'Et relu.', 'Une annexe.']);
    assert.deepEqual(list(paste(caret(s, 'Avant.', true), s.doc.slice(find(s, 'Avant.', true), find(s, 'Les ponts', true) + 1))).slice(0, 4), ['Avant.', 'Dupont, J. (2020). Les ponts.', D, M2]);
    // « Annuler » rend la bibliographie telle qu'elle était ; ce qui est refait par le Journal reste à elle
    for (const x of [above, wiped, cut, pasted]) assert.deepEqual(saved(run(x, undo).doc), saved(s.doc));
    const redone = s.apply(s.tr.insertText('Dupond', find(s, 'Dupont'), find(s, 'Dupont', true)).setMeta('jdb-quiet', true));
    assert.deepEqual(list(redone), ['Avant.', '§ Dupond, J. (2020). Les ponts.', M2, 'Une annexe.']);
    assert.deepEqual(list(write(caret(redone, 'Avant.', true), ' Oui.')), ['Avant. Oui.', '§ Dupond, J. (2020). Les ponts.', M2, 'Une annexe.']);
    // Pendant un mot composé (accent, clavier d'un téléphone), le paragraphe ne change pas sous les doigts : la règle attend
    const composing = caret(s, 'câbles', true);
    assert.deepEqual(list(composing.apply(composing.tr.insertText('é').setMeta('composition', 3))), ['Avant.', D, '§ Martin, J. (2019). Les câblesé.', 'Une annexe.']);
    // Une entrée où l'on a mis une note n'est plus une entrée ; une ligne vide non plus
    assert.deepEqual(doc(entry(t('Dupont'), note(t('Lu.'))), entry(), entry(t('Martin'))).content.map(b => !!b.attrs.bib), [false, false, true]);

    // Export Word : une ligne écrite au milieu ne fait pas deux bibliographies, que Zotero remettrait chacune en entier
    const parts = [entry(t('Dupont.')), entry(t('Martin.')), p(t('Une ligne à moi.')), entry(t('Roux.')), { type: 'page_break' }, entry(t('Zola.'))];
    const xml = await (await openZip((await P.toDocx({ title: '', chapters: [{ title: 'Un', doc: doc(...parts) }, { title: 'Deux', doc: doc(entry(t('Zweig.'))) }] }, P.LAYOUT)).buffer)).text('word/document.xml');
    assert.equal(xml.split('ZOTERO_BIBL').length - 1, 1);
    for (const type of ['begin', 'separate', 'end']) assert.equal(xml.split(`fldCharType="${type}"`).length - 1, 1, type);
    const inside = xml.slice(xml.indexOf('"separate"'), xml.indexOf('"end"'));
    assert.deepEqual(['Dupont.', 'Martin.', 'Une ligne à moi.', 'Roux.', 'Zola.', 'Zweig.'].map(x => [xml.includes(x), inside.includes(x)]), [[true, true], [true, true], [true, false], [true, false], [true, false], [true, false]]);
  }

  // Une sélection prend une citation entière, ou pas du tout ; « Retour arrière » l'enlève d'un bloc, « Annuler » la rend
  {
    const s = stateOf(p(t('Un fait '), t('(Dupont, 2020)', cite(A)), t(' et la suite.')), history());
    const { pos, n } = citesIn(s.doc)[0];
    const inner = s.apply(s.tr.setSelection(TextSelection.create(s.doc, pos + 3, pos + 6)));
    assert.ok(inner.selection instanceof NodeSelection && inner.selection.from === pos);
    const across = s.apply(s.tr.setSelection(TextSelection.create(s.doc, 3, pos + 6)));
    assert.deepEqual([across.selection.from, across.selection.to], [3, pos + n.nodeSize]);
    const back = s.apply(s.tr.setSelection(TextSelection.create(s.doc, pos + n.nodeSize + 4, pos + 6)));
    assert.deepEqual([back.selection.anchor, back.selection.head], [pos + n.nodeSize + 4, pos], 'dans l\'autre sens aussi');
    const gone = run(at(s, pos + n.nodeSize), K.dropBlock);
    assert.equal(shown(gone), 'Un fait  et la suite.');
    assert.equal(shown(run(gone, undo)), 'Un fait [(Dupont, 2020)] et la suite.');
    assert.deepEqual(saved(run(gone, undo).doc), saved(s.doc));
    assert.equal(K.dropBlock(at(s, 4)), false);
  }

  // Mise en forme : la citation entière la prend, et la garde quand son texte est refait ; « Effacer la mise en forme » laisse sa référence et l'italique de son style
  {
    const text = p(t('Un fait '), t('(Dupont, ', cite(A)), t('Les ponts', m('em'), cite(A)), t(')', cite(A)), t('.'));
    const s = stateOf(text);
    const whole = s.apply(s.tr.setSelection(TextSelection.create(s.doc, 1, s.doc.content.size - 1)));
    const bold = run(pick(s), S.toggle(S.M.strong));
    assert.deepEqual(saved(bold.doc).content[0].content.slice(1, 4), [t('(Dupont, ', m('strong'), cite(A)), t('Les ponts', m('strong'), m('em'), cite(A)), t(')', m('strong'), cite(A))]);
    assert.deepEqual(saved(run(pick(bold), S.toggle(S.M.strong)).doc), saved(s.doc), 'et retour');
    const faced = run(whole, S.setFace('font', 'Garamond', P.sheetOf(P.LAYOUT)));
    assert.ok(saved(faced.doc).content[0].content.every(c => c.marks.some(x => x.type === 'font')));
    const reopened = S.toNode(saved(bold.doc));
    assert.deepEqual(citesIn(reopened)[0].n.marks.map(x => x.type.name), ['strong'], 'rouvert, le bloc est toujours en gras');
    // Recalculée : le nouveau texte garde le gras, et l'italique que donne le style
    const again = EditorState.create({ doc: reopened });
    const tr = recite(again, new Map([['aaaaaaaa', [t('Dupont, '), t('Les ponts', m('em')), t(', 2020')]]]));
    assert.deepEqual(saved(tr.doc).content[0].content.slice(1, 4), [t('Dupont, ', m('strong'), cite(A)), t('Les ponts', m('strong'), m('em'), cite(A)), t(', 2020', m('strong'), cite(A))]);
    assert.equal(tr.doc.lastChild.lastChild.text, '.', 'rien d\'autre n\'a bougé');
    assert.equal(recite(again.apply(tr), new Map([['aaaaaaaa', [t('Dupont, '), t('Les ponts', m('em')), t(', 2020')]]])), null, 'le même texte : rien à faire');
    const messy = run(whole, (st, d) => d(st.tr.addMark(1, st.doc.content.size - 1, S.M.strong.create()).addMark(1, st.doc.content.size - 1, S.M.highlight.create()).addMark(1, st.doc.content.size - 1, S.M.color.create({ c: 'B3261E' }))));
    assert.deepEqual(saved(run(messy, S.clearFormat).doc), saved(s.doc), 'tout est effacé, sauf la référence et l\'italique du titre');
  }

  // Ce qui a été retouché à la main ne se recalcule pas, ni une source venue sans fiche ; une citation ne devient jamais vide
  {
    const texts = new Map(['aaaaaaaa', 'bbbbbbbb', 'cccccccc'].map(id => [id, [t('[1]')]]));
    const fixed = [csl('aaaaaaaa', { custom: '(à ma façon)' }), csl('aaaaaaaa', { dontUpdate: true }), csl('aaaaaaaa', { plainCitation: '(Dupont, 2020)' }), csl('aaaaaaaa', {}, { id: 1, uris: ['http://zotero.org/users/1/items/A'] })];
    for (const c of fixed) { assert.ok(K.isFixed(c)); assert.equal(recite(stateOf(p(t('(vu)', cite(c)))), texts), null, c.slice(0, 80)); }
    const s = stateOf(everywhere.content);
    const tr = recite(s, texts);
    assert.ok(citesIn(tr.doc).every(({ n }) => n.textContent === '[1]'));
    assert.deepEqual(citesIn(tr.doc).map(({ n }) => n.attrs.csl), citesIn(s.doc).map(({ n }) => n.attrs.csl));
    const strip = root => saved(root).content.map(b => JSON.stringify(b, (k, v) => (Array.isArray(v) ? v.filter(x => !(x && x.marks && x.marks.some(y => y.type === 'cite'))) : v)));
    assert.deepEqual(strip(tr.doc), strip(s.doc), 'le texte autour est intact');
    assert.equal(recite(s, new Map([['aaaaaaaa', []], ['bbbbbbbb', [t('')]]])), null);
  }

  // Une note placée dans un titre : gardée à l'import, et, quand ce titre devient celui d'un chapitre, en tête de son texte
  {
    const md = 'Texte avec appel[^1].\n\n## Un titre[^2] annoté\n\nSuite.\n\nSouligné[^3]\n---\n\n[^1]: Du paragraphe.\n[^2]: Du titre.\n[^3]: Du titre souligné.\n';
    const { content } = P.fromMarkdown(md);
    const calls = list => list.flatMap(b => (b.content || []).filter(x => x.type === 'footnote').map(x => [b.type, x.content.map(y => y.text).join('')]));
    assert.deepEqual(calls(content), [['paragraph', 'Du paragraphe.'], ['heading', 'Du titre.'], ['heading', 'Du titre souligné.']]);
    assert.deepEqual(calls(P.asChapter(content).doc.content), calls(content), 'dans un seul chapitre, les titres gardent les leurs');
    const back = P.fromMarkdown(P.toMarkdown({ title: '', chapters: [{ title: '', doc: P.asChapter(content).doc }] })).content;
    assert.deepEqual(calls(back), calls(content), 'et l\'aller-retour aussi');
    const h = (level, ...c) => ({ type: 'heading', attrs: { level, id: null, align: null }, content: c });
    const book = [h(1, t('Ma thèse'), note(t('Financée.'))), h(2, t('Introduction'), note(t('Parue en 2024.')), note(t('Revue.'))), p(t('Début.')), h(2, t('Méthode')), p(t('Suite.')), h(2, t('Annexes'), note(t('En ligne.')))];
    const parts = P.asChapters(book);
    assert.deepEqual(parts.map(c => [c.title, calls(c.doc.content).map(x => x[1])]), [['Introduction', ['Financée.', 'Parue en 2024.', 'Revue.']], ['Méthode', []], ['Annexes', ['En ligne.']]]);
    assert.deepEqual(parts[0].doc.content.map(b => P.paras({ content: [b] }).map(x => (x.node.content || []).map(c => c.text || '¹').join('')).join()), ['¹ ¹ ¹', 'Début.']);
    const one = P.asChapter([h(1, t('Introduction'), note(t('Parue en 2024.'))), p(t('Début.'))]);
    assert.deepEqual([one.title, calls(one.doc.content), one.doc.content.length], ['Introduction', [['paragraph', 'Parue en 2024.']], 2]);
    assert.deepEqual(P.asChapters([h(1, t('Un')), p(t('a')), h(1, t('Deux')), p(t('b'))]).map(c => [c.title, c.doc.content.length]), [['Un', 1], ['Deux', 1]], 'sans note, rien ne s\'ajoute');
  }

  // write.js ne lit ce que contient l'éditeur que par docJSON() : lu autrement, un export ou une mesure oublierait les citations
  const reads = readFileSync(new URL('../write.js', import.meta.url), 'utf8').split('\n').filter(l => /toJSON\(/.test(l)).map(l => l.trim());
  assert.deepEqual(reads, ['const docJSON = (node = view.state.doc) => citesToMarks(node.toJSON());']);
}
console.log('cites.js : citations, sans rien perdre OK');

// ── Changer son plan : rien ne se perd (plan.js) ─────────────────────────
const planOf = () => [
  { id: 'c1', title: 'Introduction', targetPages: 10, writtenPages: 4, subsections: [] },
  { id: 'c2', title: 'Cadre', targetPages: 30, writtenPages: 0, subsections: [
    { id: 's1', title: 'Contexte', targetPages: 10, writtenPages: 3 }, { id: 's2', title: 'Débats', targetPages: 20, writtenPages: 5.5 }] },
  { id: 'c3', title: 'Méthode', targetPages: 20, writtenPages: 0, subsections: [] },
  { id: 'c4', title: 'Conclusion', targetPages: 8, writtenPages: 0, subsections: [] },
];
{
  const P = await import('../plan.js');
  const { totalsOf } = await import('../projets.js');
  let n = 0;
  const uid = () => `n${++n}`;
  const names = l => l.map(c => (c.subsections.length ? `${c.title}(${c.subsections.map(x => x.title).join(',')})` : c.title)).join(' ');
  const written = l => totalsOf(l).written;

  // Lire le plan, trouver une partie
  let l = planOf();
  assert.deepEqual(P.rows(l).map(r => [r.n, r.title, r.target, r.written]).slice(0, 4), [['1', 'Introduction', 10, 4], ['2', 'Cadre', 30, 8.5], ['2.1', 'Contexte', 10, 3], ['2.2', 'Débats', 20, 5.5]]);
  assert.equal(P.find(l, 's2').ch.id, 'c2');
  assert.equal(P.find(l, 'rien'), null);

  // Ajouter : après une partie, dans un chapitre, à la fin ; le nombre de pages est celui qu'on a dit
  assert.ok(P.add(l, { id: 'a1', title: '  État de  l\'art ', target: 12 }, { after: 'c1' }).ok);
  assert.equal(names(l), 'Introduction État de l\'art Cadre(Contexte,Débats) Méthode Conclusion');
  assert.equal(P.find(l, 'a1').ch.targetPages, 12);
  assert.deepEqual(P.add(l, { id: 'a2', title: 'Limites', target: 4 }, { after: 's1' }).moves, [{ id: 'a2', from: '' }], 'son titre entrera dans le texte du chapitre');
  assert.equal(names(l), 'Introduction État de l\'art Cadre(Contexte,Limites,Débats) Méthode Conclusion');
  // Le premier morceau d'un chapitre reprend ses pages, et ce qui y est déjà écrit
  const first = P.add(l, { id: 'a3', title: 'Accroche' }, { in: 'c1' });
  assert.deepEqual([first.moves, first.pass], [[{ id: 'a3', from: 'c1', was: 'Accroche', lead: true }], [['c1', 'a3']]]);
  assert.deepEqual([P.find(l, 'a3').ss.writtenPages, P.find(l, 'a3').ss.targetPages, written(l)], [4, 10, 12.5]);
  assert.ok(!P.add(l, { id: 'x', title: '   ', target: 3 }).ok, 'sans titre, rien');

  // Déplacer : un chapitre, une sous-partie dans son chapitre, vers un autre, un cran à la fois
  l = planOf();
  P.placeChapter(l, 'c4', 0);
  assert.equal(names(l), 'Conclusion Introduction Cadre(Contexte,Débats) Méthode');
  l = planOf();
  assert.deepEqual(P.placeSub(l, 's2', 'c2', 0, uid).moves, [{ id: 's2', from: 'c2', was: 'Débats' }]);
  assert.equal(names(l), 'Introduction Cadre(Débats,Contexte) Méthode Conclusion');
  // Vers un chapitre déjà écrit et pas encore découpé : ce qu'il contient devient sa première sous-partie
  const born = P.placeSub(l, 's2', 'c1', Infinity, uid);
  const b1 = P.find(l, 'c1').ch.subsections[0].id;
  assert.equal(names(l), 'Introduction(Introduction, début,Débats) Cadre(Contexte) Méthode Conclusion');
  assert.deepEqual([born.moves, born.pass], [[{ id: b1, from: 'c1', was: 'Introduction, début', lead: true }, { id: 's2', from: 'c2', was: 'Débats' }], [['c1', b1]]]);
  assert.equal(written(l), 12.5, 'pas une page de plus, pas une de moins');
  // Pas encore écrit, mais prévu : ses vingt pages prévues restent chez lui. La dernière sous-partie s'en va : le chapitre est vide
  P.placeSub(l, 's1', 'c3', Infinity, uid);
  assert.deepEqual([names(l), P.find(l, 'c2').ch.writtenPages, P.find(l, 'c2').ch.targetPages], ['Introduction(Introduction, début,Débats) Cadre Méthode(Méthode, début,Contexte) Conclusion', 0, 0]);
  assert.deepEqual(P.find(l, 'c3').ch.subsections.map(x => [x.targetPages, x.writtenPages]), [[20, 0], [10, 3]]);
  assert.deepEqual([P.totalOf(l), written(l)], [68, 12.5], 'déplacer ne change aucun total');
  P.placeSub(l, 's1', 'c2', Infinity, uid);      // un chapitre vide reçoit une sous-partie : rien d'autre à y ranger
  assert.equal(names(l), 'Introduction(Introduction, début,Débats) Cadre(Contexte) Méthode(Méthode, début) Conclusion');
  // Rien d'écrit, et aucun texte dans l'éditeur (keeps) : pas de « début » à découvrir, ses pages prévues vont à celles qui arrivent
  l = planOf();
  const bare = P.placeSub(l, 's1', 'c3', Infinity, uid, () => false);
  assert.deepEqual([names(l), bare.pass, P.find(l, 'c3').ch.subsections.map(x => [x.targetPages, x.writtenPages])], ['Introduction Cadre(Débats) Méthode(Contexte) Conclusion', [], [[30, 3]]]);
  assert.deepEqual([P.totalOf(l), written(l)], [68, 12.5]);
  l = planOf();
  P.toSub(l, 'c2', 'c3', uid, () => false);
  assert.equal(names(l), 'Introduction Méthode(Contexte,Débats) Conclusion');
  assert.deepEqual([P.totalOf(l), written(l), P.find(l, 'c3').ch.subsections.every(x => x.targetPages > 0)], [68, 12.5, true], 'partagées à la mesure de chacune');
  l = planOf();
  assert.equal(P.placeSub(l, 's2', 'c1', Infinity, uid, () => false).pass.length, 1, 'des pages déjà écrites gardent leur propre ligne');
  // Un cran à la fois, dans son chapitre
  l = planOf();
  assert.ok(P.nudge(l, 's1', 1).ok);
  assert.equal(names(l), 'Introduction Cadre(Débats,Contexte) Méthode Conclusion');
  assert.ok(!P.nudge(l, 's1', 1).ok, 'au bout du chapitre, elle n\'en sort pas sans qu\'on le demande');
  assert.ok(P.nudge(l, 'c4', -1).ok);
  assert.equal(names(l), 'Introduction Cadre(Débats,Contexte) Conclusion Méthode');
  assert.deepEqual([P.canNudge(l, 'c1', -1), P.canNudge(l, 'c1', 1), P.canNudge(l, 'c3', 1), P.canNudge(l, 's1', -1), P.canNudge(l, 's1', 1), P.canNudge(l, 'rien', 1)], [false, true, false, true, false, false]);

  // Une sous-partie devient un chapitre, un chapitre devient une sous-partie (ses morceaux le suivent)
  l = planOf();
  assert.deepEqual(P.toChapter(l, 's1').moves, [{ id: 's1', from: 'c2', was: 'Contexte' }]);
  assert.equal(names(l), 'Introduction Cadre(Débats) Contexte Méthode Conclusion');
  assert.deepEqual([P.find(l, 's1').ch.writtenPages, P.find(l, 's1').ch.targetPages], [3, 10]);
  assert.deepEqual(P.toSub(l, 's1', 'c2', uid).moves, [{ id: 's1', from: 's1', was: 'Contexte' }]);
  assert.equal(names(l), 'Introduction Cadre(Débats,Contexte) Méthode Conclusion');
  const under = P.toSub(l, 'c2', 'c3', uid);
  const b3 = P.find(l, 'c3').ch.subsections[0].id;
  assert.deepEqual([under.moves, under.pass], [[{ id: b3, from: 'c3', was: 'Méthode, début', lead: true }, { id: 's2', from: 'c2', was: 'Débats', lead: true }, { id: 's1', from: 'c2', was: 'Contexte' }], [['c3', b3]]]);
  assert.deepEqual([names(l), written(l), P.totalOf(l)], ['Introduction Méthode(Méthode, début,Débats,Contexte) Conclusion', 12.5, 68]);
  // Au hasard, deux cents déplacements de suite, ceux que la fenêtre propose : ni les pages écrites ni les pages prévues ne changent de total
  {
    let seed = 11;
    const rnd = k => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % k; };
    l = planOf();
    for (let step = 0; step < 200; step++) {
      const x = P.rows(l)[rnd(P.rows(l).length)];
      const c = l[rnd(l.length)];
      [() => P.nudge(l, x.id, rnd(2) ? 1 : -1), () => (x.level ? P.placeSub(l, x.id, c.id, rnd(4), uid) : P.placeChapter(l, x.id, rnd(l.length))),
        () => (x.level ? P.toChapter(l, x.id) : !x.subs && P.toSub(l, x.id, c.id, uid))][rnd(3)]();
      assert.deepEqual([P.totalOf(l), written(l)], [68, 12.5], `déplacement ${step}`);
      assert.ok(['c1', 'c4', 's1', 's2'].every(id => P.find(l, id)), `déplacement ${step} : personne ne manque`);
    }
  }

  // Découper : les pages prévues se partagent, les pages écrites vont où on le dit, et leur somme ne change pas
  l = planOf();
  const cut = P.split(l, 'c1', ['Un', '', 'Deux', 'Trois'], uid);
  assert.deepEqual(P.find(l, 'c1').ch.subsections.map(x => [x.title, x.targetPages, x.writtenPages]), [['Un', 4, 4], ['Deux', 3, 0], ['Trois', 3, 0]]);
  assert.deepEqual(cut.moves.map(m => [m.from, !!m.lead]), [['c1', true], ['', false], ['', false]]);
  l = planOf();
  P.split(l, 'c1', ['Un', 'Deux', 'Trois'], uid, [1.5, 9]);
  assert.deepEqual(P.find(l, 'c1').ch.subsections.map(x => x.writtenPages), [0, 1.5, 2.5], 'jamais plus qu\'il n\'y en a');
  assert.equal(written(l), 12.5);
  assert.ok(!P.split(l, 'c3', ['Une seule'], uid).ok);

  // Renommer, changer les pages prévues d'un chapitre découpé : les proportions restent
  P.rename(l, 's1', 'Contexte historique');
  assert.equal(P.find(l, 's1').ss.title, 'Contexte historique');
  assert.ok(!P.rename(l, 's1', '').ok);
  P.setTarget(l, 'c2', 60);
  assert.deepEqual(P.find(l, 'c2').ch.subsections.map(x => x.targetPages), [20, 40]);
  assert.equal(P.find(l, 'c2').ch.targetPages, 60, 'le nombre choisi pour le chapitre, s\'il perd un jour ses morceaux');

  // Un plan collé s'ajoute : ce qui existe déjà n'est ni remplacé ni doublé
  l = planOf();
  const more = [
    { id: 'p1', title: 'Résultats', targetPages: 15, writtenPages: 0, subsections: [] },
    { id: 'p2', title: 'cadre', targetPages: 9, writtenPages: 0, subsections: [{ id: 'p3', title: 'Contexte', targetPages: 4, writtenPages: 0 }, { id: 'p4', title: 'Hypothèses', targetPages: 5, writtenPages: 0 }] },
    { id: 'p5', title: 'Conclusion', targetPages: 9, writtenPages: 0, subsections: [] }];
  const got = P.graft(l, more);
  assert.deepEqual([names(l), got.fresh, written(l)], ['Introduction Cadre(Contexte,Débats,Hypothèses) Méthode Résultats Conclusion', ['p1', 'p4'], 12.5]);
  assert.ok(!P.graft(l, [{ id: 'q', title: 'Conclusion', targetPages: 9, writtenPages: 0, subsections: [] }]).ok, 'tout y était déjà');
  // Ses premières sous-parties se partagent l'objectif d'un chapitre qui n'était pas découpé, et reprennent ses pages
  l = planOf();
  const all = P.totalOf(l);
  P.graft(l, [{ id: 'p6', title: 'Introduction', targetPages: 0, writtenPages: 0, subsections: ['p7', 'p8', 'p9'].map((id, i) => ({ id, title: `Morceau ${i}`, targetPages: 12, writtenPages: 0, autoT: true })) }]);
  assert.deepEqual(P.find(l, 'c1').ch.subsections.map(x => [x.targetPages, x.writtenPages]), [[4, 4], [3, 0], [3, 0]]);
  assert.deepEqual([P.totalOf(l), written(l)], [all, 12.5]);

  // Coller de nouveau son plan : tant que rien n'est écrit, le total choisi ne bouge pas ; et si tous ses titres s'y retrouvent, il prend la place de l'autre
  {
    let n = 0;
    /** « Méthode 20* [Terrain, Entretiens] » : un plan prêt à coller. * : ses pages sont tapées. */
    const part = (t, each) => { const [, title, p, star] = /^(.*?)(?: (\d+)(\*)?)?$/.exec(t); return { id: `q${++n}`, title, targetPages: Number(p) || each, writtenPages: 0, ...(star ? { typed: true } : {}) }; };
    const read = (text, each = 10) => text.split(' | ').map(c => { const [, head, subs] = /^(.*?)(?: \[(.*)\])?$/.exec(c); return { ...part(head, each), expanded: true, subsections: subs ? subs.split(', ').map(s => part(s, 5)) : [] }; });
    const show = list => list.map(c => `${c.title}${c.subsections.length ? ` [${c.subsections.map(s => `${s.title} ${s.targetPages}`).join(', ')}]` : ` ${c.targetPages}`}`).join(' | ');
    const alone = { team: () => false, keeps: () => false };
    const put = (list, text, on = alone, each = 10) => { const r = P.paste(list, read(text, each), on); return [show(list), P.totalOf(list), !!r.whole, r.ok]; };
    // Bilel : son premier collage a mis tout le plan sur une ligne, 25 pages ; le second donne six parties, et toujours 25 pages (143 avant)
    let b = read("Intro / I Présentation de l'entreprise / II Mes missions / III Analyse / Conclusion / Annexes 25");
    const six = put(b, "Intro 25 | I Présentation de l'entreprise 25 | II Mes missions 25 | III Analyse 25 | Conclusion 9 | Annexes 9");
    assert.deepEqual([six[1], six[2], b.map(c => c.title)], [25, true, ['Intro', "I Présentation de l'entreprise", 'II Mes missions', 'III Analyse', 'Conclusion', 'Annexes']]);
    assert.ok(b.every(c => c.targetPages >= 2), show(b));
    // Tout était au même étage : les sous-parties descendent d'un étage, sans rester aussi en chapitres
    b = read('Intro 5 | Cadre 5 | Lois 5 | Usages 5 | Conclusion 5');
    assert.deepEqual([put(b, 'Intro | Cadre [Lois, Usages] | Conclusion').slice(1), b.map(c => c.title + c.subsections.length)], [[25, true, true], ['Intro0', 'Cadre2', 'Conclusion0']]);
    // Il en manque un : il s'ajoute, comme avant ; le total reste, partagé entre tous
    b = read('Intro 30 | Cadre 30 | Conclusion 30');
    assert.deepEqual([put(b, 'Cadre | Discussion 30').slice(1), b.map(c => c.title)], [[90, false, true], ['Intro', 'Cadre', 'Discussion', 'Conclusion']]);
    // Des pages tapées dans le collage sont tenues, les autres cèdent ; s'il les donne toutes, c'est lui qui dit le total
    b = read('Intro 30 | Cadre 30 | Conclusion 30');
    assert.deepEqual(put(b, 'Discussion 40*'), ['Intro 16 | Cadre 17 | Discussion 40 | Conclusion 17', 90, false, true]);
    b = read('Intro 30 | Cadre 30 | Conclusion 30');
    assert.deepEqual(put(b, 'Intro 5* | Conclusion 5* | Cadre 40*'), ['Intro 5 | Conclusion 5 | Cadre 40', 50, true, true]);
    b = read('Intro 5 | Conclusion 5');
    assert.deepEqual(put(b, 'Intro | Cadre 20* | Conclusion'), ['Intro 1 | Cadre 20 | Conclusion 1', 22, true, true], 'plus que le total choisi : c\'est écrit');
    b = read('Intro 5 | Méthode [Terrain 4, Entretiens 8]');
    assert.deepEqual(put(b, 'Intro | Méthode 24* [Terrain 12, Entretiens 12]'), ['Intro 1 | Méthode [Terrain 8, Entretiens 16]', 25, true, true], 'des pages pour tout le chapitre : ses morceaux gardent leurs proportions');
    // Des pages écrites : l'ordre collé, les parties de plus, et rien d'autre ne bouge. Le total grandit, comme avant
    b = read('Intro 10 | Cadre 10 [Lois 4, Usages 6] | Résultats 10 | Conclusion 5');
    b[1].subsections[0].writtenPages = 3;
    const ids = b.map(c => c.id).concat(b[1].subsections.map(s => s.id));
    const r = P.paste(b, read('1. Intro | Résultats | 3. Cadre [Usages, Débats 7, Lois] | Discussion 12 | Conclusion'), alone);
    assert.deepEqual([show(b), r.whole, r.fresh.length], ['Intro 10 | Résultats 10 | Cadre [Usages 6, Débats 7, Lois 4] | Discussion 12 | Conclusion 5', true, 2]);
    assert.deepEqual([ids.every(id => P.find(b, id)), b[2].subsections[2].writtenPages], [true, 3], 'chacune garde son identifiant et ses pages');
    // … un titre mis bout à bout ou à un autre étage n'y suffit plus : on ajoute, rien ne s'en va. Un texte dans l'éditeur, ou un document suivi, compte pareil
    for (const [set, on] of [[l => { l[2].writtenPages = 1; }, alone], [l => { l[2].docKey = 'lois'; }, alone], [() => {}, { team: () => false, keeps: () => true }]]) {
      b = read('Intro 5 | Cadre 5 | Lois 5');
      set(b);
      assert.deepEqual([put(b, 'Intro | Cadre [Lois]', on)[2], b.map(c => c.title)], [false, ['Intro', 'Cadre', 'Lois']]);
    }
    // Dans un groupe, il s'ajoute, et les pages des autres ne bougent pas
    b = read('Intro 5 | Cadre 5');
    assert.deepEqual(put(b, 'Cadre | Suite 8* | Intro', { team: () => true, keeps: () => false }), ['Intro 5 | Cadre 5 | Suite 8', 18, false, true]);
    // Le même, sans rien de changé : il n'y a rien à faire
    b = read('Intro 5 | Cadre [Lois 4, Usages 6]');
    assert.deepEqual(put(b, 'Intro | Cadre [Lois, Usages]'), ['Intro 5 | Cadre [Lois 4, Usages 6]', 15, false, false]);
    assert.ok(!JSON.stringify(b).includes('typed'), 'la marque du collage ne reste pas au plan');
  }

  // La place habituelle d'un chapitre de plus : avant ce qui ferme l'écrit, sauf s'il en fait partie
  const plan = (...t) => t.map((title, i) => ({ id: `k${i}`, title, targetPages: 10, writtenPages: 0, subsections: [] }));
  assert.equal(P.usualPlace(plan('Introduction', 'Cadre', '5. Conclusion générale', 'Bibliographie', 'Annexe 1 : Questionnaire'), 'Discussion'), 2);
  assert.equal(P.usualPlace(plan('Introduction', 'Cadre', 'Conclusion', 'Références'), 'Annexes'), 4);
  assert.equal(P.usualPlace(plan('Remerciements', 'Introduction', 'Cadre'), 'Discussion'), 3, 'ce qui ouvre l\'écrit ne compte pas');
  assert.deepEqual([P.usualPlace(plan('Conclusion'), 'Cadre'), P.usualPlace([], 'Cadre')], [0, 0]);
  l = planOf();
  assert.ok(P.add(l, { id: 'z1', title: 'Avant-propos', target: 3 }, { index: 0 }).ok);
  assert.ok(P.add(l, { id: 'z2', title: 'Discussion', target: 9 }, { index: P.usualPlace(l, 'Discussion') }).ok);
  assert.equal(names(l), 'Avant-propos Introduction Cadre(Contexte,Débats) Méthode Discussion Conclusion');

  // Garder le total : ce qui reste à écrire se partage la différence, jamais sous ce qui est écrit
  const goals = x => P.rows(x).filter(r => !r.subs).map(r => r.target);
  l = planOf();                                                                     // 10, 10 + 20, 20, 8 : 68 pages, dont 12,5 écrites
  assert.equal(P.totalOf(l), 68);
  P.add(l, { id: 'n', title: 'Discussion', target: 14 }, { after: 'c3' });
  const kept = P.fitTotal(l, 68, ['n']);
  assert.ok(kept.ok);
  assert.deepEqual([P.totalOf(l), written(l), P.find(l, 'n').ch.targetPages], [68, 12.5, 14], 'le chapitre ajouté garde les pages qu\'on lui a données');
  for (const r of P.rows(l).filter(x => !x.subs)) assert.ok(r.target >= Math.max(1, Math.ceil(r.written)), `${r.title} : ${r.target} pour ${r.written} écrites`);
  assert.ok(kept.changed.includes('c3') && !kept.changed.includes('n'));
  // Le plan a rétréci : ce qui est fini ne grandit pas, le reste reprend les pages
  l = planOf();
  Object.assign(P.find(l, 'c1').ch, { writtenPages: 10 });
  Object.assign(P.find(l, 'c4').ch, { review: 'ok', writtenPages: 7 });
  l.splice(2, 1);                                                                   // la méthode s'en va : 20 pages de moins
  assert.ok(P.fitTotal(l, 68).ok);
  assert.deepEqual([goals(l), P.totalOf(l)], [[10, 17, 33, 8], 68]);
  // Trop peu à prendre ailleurs : ce qu'on vient de choisir cède le reste ; et si le total est hors d'atteinte, rien ne bouge
  l = plan('Un', 'Deux');
  Object.assign(l[0], { targetPages: 12, writtenPages: 9.5 });
  l[1].targetPages = 30;
  assert.ok(P.fitTotal(l, 22, ['k1']).ok);
  assert.deepEqual(goals(l), [10, 12]);
  assert.deepEqual([P.fitTotal(l, 10).ok, goals(l)], [false, [10, 12]], 'moins que ce qui est écrit : refusé');
  assert.ok(!P.fitTotal(l, 22).ok, 'il y est déjà');
  Object.assign(l[0], { writtenPages: 10 });
  Object.assign(l[1], { writtenPages: 12 });
  assert.ok(!P.fitTotal(l, 40).ok, 'tout est écrit : personne pour prendre ces pages');
  // Le plus petit objectif possible est bien celui auquel le plan peut se ramener, et rien en dessous
  for (const [parts, least] of [[[[10, 0], [12, 0]], 2], [[[10, 4.2], [12, 12]], 17], [[[10, 14], [12, 3.05]], 14], [[[0, 0], [8, 8.4]], 8]]) {
    const plan = () => parts.map(([targetPages, writtenPages], i) => ({ id: `p${i}`, title: '', targetPages, writtenPages, subsections: [] }));
    const sum = parts.reduce((n, [t]) => n + t, 0);
    assert.equal(P.leastTotal(plan()), least, JSON.stringify(parts));
    if (least < sum) assert.ok(P.fitTotal(plan(), least).ok, `${least} est possible`);
    assert.ok(!P.fitTotal(plan(), least - 1).ok, `${least - 1} ne l'est pas`);
  }
  // Un nombre plus petit que ce qui est déjà écrit dans une partie n'est pas relevé
  l = plan('Un', 'Deux');
  Object.assign(l[0], { targetPages: 5, writtenPages: 9 });
  assert.ok(P.fitTotal(l, 11).ok);
  assert.deepEqual(goals(l), [5, 6]);
  // Dans un groupe, une partie dite écrite (reviewBy : qui l'a dit) ne prend ni ne cède de pages. Pour qui écrit seul, « envoyé pour relecture » n'y change rien
  for (const [by, least, less, more] of [[{ reviewBy: 'lea' }, 13, [10, 5, 5], [10, 14, 16]], [{}, 9, [8, 6, 6], [12, 14, 14]]]) {
    const team = () => { const x = plan('Un', 'Deux', 'Trois'); Object.assign(x[0], { writtenPages: 6, review: 'sent', ...by }); x[1].writtenPages = 2; return x; };
    const to = n => { const x = team(); return [P.fitTotal(x, n).ok, ...goals(x)]; };
    assert.deepEqual([P.leastTotal(team()), to(least)[0], to(least - 1), to(20), to(40)], [least, true, [false, 10, 10, 10], [true, ...less], [true, ...more]]);
  }
  l = plan('Un', 'Deux');
  Object.assign(l[0], { review: 'ok', reviewBy: 'lea', subsections: [{ id: 's', title: 'Ici', targetPages: 9, writtenPages: 2 }] });
  assert.ok(P.fitTotal(l, 15).ok);
  assert.deepEqual(goals(l), [9, 6], 'dit du chapitre, cela vaut pour ses sous-parties');

  // Les passages en attente : de A vers B puis de B vers C, le passage est toujours dans A
  l = planOf();
  for (const c of l.slice(2)) c.targetPages = 0;                                   // deux chapitres encore vides
  let moves = P.follow([], P.placeSub(l, 's1', 'c3', Infinity, uid).moves);
  moves = P.follow(moves, P.placeSub(l, 's1', 'c4', Infinity, uid).moves);
  assert.deepEqual(moves, [{ id: 's1', from: 'c2', was: 'Contexte' }, { id: 'c3', from: 'c3' }], 'c3, où elle n\'a fait que passer, est à recompter');
  assert.deepEqual(P.follow([{ id: 'z', from: '' }], [{ id: 'z', from: 'c2', was: 'Limites' }]), [{ id: 'z', from: 'c2', was: 'Limites' }], 'à peine créée, déjà déplacée');
  assert.deepEqual([P.homeOf(l, moves, 's1'), P.homeOf(l, moves, 's2'), P.homeOf(l, moves, 'c1')], ['c2', 'c2', 'c1']);
  assert.deepEqual(P.partsIn(l, moves, 'c2').map(x => x.id), ['s2', 's1']);
  assert.deepEqual(P.partsIn(l, moves, 'c4'), [], 'il n\'y est pas encore');

  // D'où viennent ses pages : d'un texte compté vers un chapitre noté à la main, et l'inverse
  const w = { own: { c2: true }, off: {}, moves };
  P.find(l, 's1').ch.subsections.push({ id: 'h', title: 'Bilan', targetPages: 3, writtenPages: 2 });
  assert.ok(P.beforeMove(l, w, moves[0], true));
  assert.deepEqual(w, { own: { c2: true, c4: true }, off: { h: 2 }, moves });
  P.afterMove(l, w, moves[0], 3.1);
  assert.deepEqual(w.off, { h: 2 }, 'ses pages venaient déjà de son texte');
  const w2 = { own: { c4: true }, off: {}, moves };
  P.beforeMove(l, w2, moves[0], false);
  assert.equal(w2.off.s1, 3, 'tant que son passage n\'est pas là, rien ne bouge');
  P.afterMove(l, w2, moves[0], 2.2);
  assert.equal(w2.off.s1, 0.8, 'trois pages notées, 2,2 dans le texte : 0,8 écrite ailleurs');
  const w3 = { own: { c2: true, c4: false }, off: { s1: 0.5 }, moves };
  assert.ok(!P.beforeMove(l, w3, moves[0], true), 'un texte que l\'on a dit de ne pas compter le reste');
  P.afterMove(l, w3, moves[0], 2.5);
  assert.equal(w3.off.s1, 0, 'arrivée dans un texte non compté : toutes ses pages sont notées à la main');

  // Le texte qui compte ses pages : celui où est son passage, même deux déplacements plus loin
  const on = (own, list = [], off = {}) => ({ on: true, own, off, moves: list });
  l = planOf();
  assert.ok(P.counted(l, on({ c2: true }), 's1') && !P.counted(l, on({ c2: true }), 'c1') && !P.counted(l, { ...on({ c2: true }), on: false }, 's1'));
  let far = P.follow([], P.toChapter(l, 's1').moves);
  far = P.follow(far, P.split(l, 's1', ['Un', 'Deux'], uid).moves);
  assert.ok(P.counted(l, on({ c2: true }, far), P.find(l, 's1').ch.subsections[0].id), 's1 est devenue un chapitre, puis a été découpée : son texte est toujours dans celui de c2');

  // Retirer : notées à la main, les pages partent avec la partie ; écrites dans l'éditeur, elles restent avec le texte
  l = planOf();
  let r = P.remove(l, on({}), 's1');
  assert.deepEqual([names(l), r.lost, r.heir, written(l)], ['Introduction Cadre(Débats) Méthode Conclusion', 3, null, 9.5]);
  l = planOf();
  let k = on({ c2: true }, [{ id: 's2', from: 'c2', was: 'Débats' }], { s2: 1.5 });
  r = P.remove(l, k, 's2');
  assert.deepEqual([r.lost, r.heir.id, P.find(l, 's1').ss.writtenPages, k.off.s1, k.off.s2, k.moves], [0, 's1', 8.5, 1.5, 0, []], 'la partie d\'avant garde son texte, et les pages écrites ailleurs');
  l = planOf();
  assert.equal(P.remove(l, on({ c2: true }), 's1').heir.id, 's2', 'sinon celle d\'après');
  // La dernière rend tout à son chapitre
  k = on({ c2: true }, [], { s2: 2 });
  P.remove(l, k, 's1');
  r = P.remove(l, k, 's2');
  assert.deepEqual([names(l), r.lost, r.heir.id, P.find(l, 'c2').ch.writtenPages, k.off.c2, written(l)], ['Introduction Cadre Méthode Conclusion', 0, 'c2', 8.5, 2, 12.5]);
  // Déplacée au plan, son passage encore dans l'autre texte : il y reste, et ses pages aussi
  l = planOf();
  l[2].targetPages = 0;
  k = on({ c2: true }, P.follow([], P.placeSub(l, 's2', 'c3', Infinity, uid).moves));
  r = P.remove(l, k, 's2');
  assert.deepEqual([r.lost, r.heir.id, P.find(l, 'c3').ch.writtenPages, P.find(l, 's1').ss.writtenPages, written(l), k.moves.some(m => m.id === 's2')], [0, 's1', 0, 8.5, 12.5, false]);
  l = planOf();
  k = on({ c2: true, c3: true }, P.follow([], P.placeSub(l, 's2', 'c3', Infinity, uid).moves));
  P.add(l, { id: 'm1', title: 'Terrain', target: 3 }, { in: 'c3' });
  P.find(l, 'm1').ss.writtenPages = 2;
  r = P.remove(l, k, 'c3');
  assert.deepEqual([r.lost, P.find(l, 's1').ss.writtenPages, written(l)], [2, 8.5, 12.5], 'le chapitre part avec son texte, pas avec celui qui est encore ailleurs');
  l = planOf();
  k = on({ c2: true }, P.follow([], P.toChapter(l, 's2').moves));
  assert.deepEqual([P.remove(l, k, 's2').heir.id, written(l)], ['s1', 12.5], 'devenue un chapitre, même chose');
  // Seule dans ce texte, les autres étant encore en route : il reviendra à la première d'entre elles, rien n'est perdu
  l = planOf();
  k = on({ c1: true, c2: true, c3: true }, P.follow([], P.toSub(l, 'c3', 'c1', uid).moves));
  const [start, next] = P.find(l, 'c1').ch.subsections;
  assert.deepEqual([start.title, start.writtenPages, next.id], ['Introduction, début', 4, 'c3']);
  r = P.remove(l, k, start.id);
  assert.deepEqual([r.lost, r.heir.id, P.find(l, 'c3').ss.writtenPages, written(l)], [0, 'c3', 4, 12.5]);

  // Fusionner avec celle d'avant : pages prévues et pages écrites s'ajoutent, le premier titre reste
  l = planOf();
  assert.deepEqual(['c1', 'c2', 'c3', 'c4', 's1', 's2', 'rien'].map(id => (P.mate(l, id) || {}).id || ''), ['', '', '', 'c3', '', 's1', ''], 'ni la première, ni avec un chapitre découpé');
  Object.assign(P.find(l, 'c4').ch, { docFile: 'these.docx' });
  assert.equal(P.mate(l, 'c4'), null, 'lue dans un document : c\'est là-bas que cela se fait');
  k = on({ c2: true }, [], { s2: 2 });
  r = P.merge(l, k, 's2');
  assert.deepEqual([r.ok, r.into.id, names(l)], [true, 's1', 'Introduction Cadre(Contexte) Méthode Conclusion']);
  assert.deepEqual([P.find(l, 's1').ss.targetPages, P.find(l, 's1').ss.writtenPages, written(l), P.totalOf(l)], [30, 8.5, 12.5, 68]);
  assert.deepEqual([k.off, r.moves], [{ s1: 2, s2: 0 }, [{ id: 's2', from: 'c2', was: 'Débats', into: 's1', p: 0 }]], 'dans le même texte : il les mesure déjà ensemble');
  // Les journées passées savent où sont allées ces pages, même quand celle qui les a reprises change de place, ou fusionne à son tour
  assert.deepEqual(P.find(l, 's1').ss.ex, ['s2']);
  P.toChapter(l, 's1');
  P.toSub(l, 's1', 'c3', uid);
  assert.deepEqual(P.find(l, 's1').ss.ex, ['s2']);
  const near = (l[2].subsections.find(s => s.id !== 's1') || {}).id;
  P.merge(l, k, 's1');
  assert.deepEqual(P.find(l, near).ss.ex, ['s2', 's1']);
  const days = { chapters: l, activity: { '2026-12-01': 5 }, journal: { '2026-12-01': [{ p: 2, s: 's2' }, { p: 1, s: near }] }, wrote: { '2026-12-01': { s1: 2 } } };
  assert.deepEqual([C.partNow(days, 's2'), C.partNow(days, 'c4'), C.partNow(days, 'rien')], [near, 'c4', 'rien']);
  assert.deepEqual([C.partsOn(days, '2026-12-01'), C.whereOn(days, '2026-12-01')], [[{ s: near, p: 3 }], [{ s: near, n: '', p: 5 }]]);
  assert.equal(C.notePart(days, '2026-12-01', near, -3), -3, 'corriger la journée les retrouve aussi');
  assert.deepEqual(days.journal['2026-12-01'], []);
  l = planOf();
  P.remove(l, on({ c2: true }), 's2');
  assert.deepEqual(P.find(l, 's1').ss.ex, ['s2'], 'retirée, ses pages chez la voisine : pareil');

  // Deux textes : les pages de l'un comptent « ailleurs » jusqu'à ce que son passage ait rejoint l'autre
  const pair = (own, off) => {
    l = planOf();
    Object.assign(P.find(l, 'c3').ch, { writtenPages: 4, review: 'ok', reviewDate: '2026-12-01' });
    P.find(l, 'c4').ch.writtenPages = 3;
    k = on(own, [], off);
    r = P.merge(l, k, 'c4');
    k.moves = P.follow(k.moves, r.moves, r.pass);
    return k.moves[0];
  };
  let go = pair({ c3: true, c4: true }, { c4: 1 });
  assert.deepEqual([go, k.off, P.find(l, 'c3').ch.writtenPages, P.find(l, 'c3').ch.targetPages], [{ id: 'c4', from: 'c4', was: 'Conclusion', into: 'c3', p: 2 }, { c3: 3, c4: 0 }, 7, 28]);
  assert.ok(!('review' in P.find(l, 'c3').ch), 'validé, puis suivi d\'un texte qui ne l\'est pas');
  assert.equal(P.beforeMove(l, k, go, false), false);
  P.afterMove(l, k, go, 2.2, 'c3');
  assert.deepEqual(k.off, { c3: 1, c4: 0 }, 'restent celles qui ont été écrites ailleurs');
  go = pair({ c3: true, c4: true }, {});
  P.afterMove(l, k, go, 1.8, 'c3');
  assert.equal(k.off.c3, 1.2, 'le texte arrivé en dit moins : le reste est gardé');
  go = pair({ c4: true }, {});
  assert.equal(P.beforeMove(l, k, go, true), true);
  assert.deepEqual([k.own.c3, k.off.c3], [true, 7], 'rien d\'écrit là où il arrive : ce texte est compté, et les pages notées à la main le restent');
  P.afterMove(l, k, go, 3, 'c3');
  assert.equal(k.off.c3, 4);
  go = pair({ c3: true }, {});
  assert.deepEqual([k.off.c3, go.p], [3, 3], 'noté à la main : son texte, s\'il en a un, prend la place de ces pages');
  P.afterMove(l, k, go, 0, 'c3');
  assert.equal(k.off.c3, 3, 'il n\'en a pas');
  go = pair({ c3: false, c4: true }, {});
  P.beforeMove(l, k, go, false);
  P.afterMove(l, k, go, 3, 'c3');
  assert.deepEqual([k.own.c3, k.off.c3 || 0, P.find(l, 'c3').ch.writtenPages], [false, 0, 7], 'là où l\'on compte à la main, rien d\'autre ne compte');
  // Trois à la suite ; puis celle qui reçoit est découpée, ou retirée : le passage suit ses pages
  const flat = () => ['a', 'b', 'c', 'd'].map((id, i) => ({ id, title: id.toUpperCase(), targetPages: 10, writtenPages: i + 1, subsections: [] }));
  const glue = (...ids) => { l = flat(); k = on({ a: true, b: true, c: true, d: true }); for (const id of ids) { r = P.merge(l, k, id); k.moves = P.follow(k.moves, r.moves, r.pass); } return k.moves.map(m => `${m.id}>${m.into} ${m.p}`); };
  assert.deepEqual([glue('c', 'b'), k.off.a, k.off.b, names(l)], [['b>a 2', 'c>a 3'], 5, 0, 'A D'], 'dans l\'ordre du plan');
  assert.deepEqual([glue('b', 'c'), k.off], [['b>a 2', 'c>a 3'], { a: 5 }]);
  glue('b');
  r = P.split(l, 'a', ['Un', 'Deux'], uid);
  k.moves = P.follow(k.moves, r.moves, r.pass);
  assert.deepEqual([k.moves.find(m => m.id === 'b').into, l[0].subsections[0].writtenPages], [l[0].subsections[0].id, 3]);
  glue('b');
  r = P.remove(l, k, 'a');
  assert.deepEqual([r.lost, k.moves], [3, []], 'chaque texte reste où il est');
  l = planOf();
  P.add(l, { id: 's3', title: 'Limites', target: 5 }, { in: 'c2' });
  P.find(l, 's3').ss.writtenPages = 1;
  k = on({ c2: true });
  r = P.merge(l, k, 's3');
  k.moves = P.follow(k.moves, r.moves, r.pass);
  r = P.remove(l, k, 's2');
  assert.deepEqual([r.heir.id, k.moves.map(m => m.into), P.find(l, 's1').ss.writtenPages], ['s1', ['s1'], 9.5]);

  // Mille gestes au hasard : le total ne change que de ce que la suppression annonce
  let seed = 7;
  const rnd = m => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % m; };
  for (let run = 0; run < 60; run++) {
    l = planOf();
    k = on({ c1: rnd(2) === 1, c2: rnd(2) === 1, c3: rnd(3) === 1 }, [], { s1: rnd(3), c1: rnd(4) });
    for (let step = 0; step < 25 && l.length; step++) {
      const all = P.rows(l).map(x => x.id);
      const any = () => all[rnd(all.length)];
      const before = written(l);
      const id = any();
      let out = 0;
      let done = { moves: [], pass: [] };
      if (rnd(4) === 0) { const gone = P.remove(l, k, id); out = gone.lost; assert.ok(!P.find(l, id) && k.moves.every(m => P.find(l, m.into || m.id))); }
      else if (rnd(5) === 0) {
        const aim = P.totalOf(l);
        const gone = P.merge(l, k, id);
        k.moves = P.follow(k.moves, gone.moves, gone.pass);
        assert.deepEqual([P.totalOf(l), !!P.find(l, id)], [aim, !gone.ok], `course ${run}, geste ${step} : fusionner garde les pages prévues`);
      } else {
        done = [() => P.placeSub(l, id, any(), rnd(3), uid), () => P.toChapter(l, id), () => P.toSub(l, id, any(), uid), () => P.split(l, id, ['A', 'B'], uid), () => P.add(l, { id: uid(), title: 'Z', target: 3 }, { in: id })][rnd(5)]();
        k.moves = P.follow(k.moves, done.moves, done.pass);
        for (const [a, b] of done.pass) if (k.off[a]) { k.off[b] = k.off[a]; k.off[a] = 0; }
      }
      assert.ok(k.moves.every(m => !m.into || P.find(l, m.into)), `course ${run}, geste ${step} : un passage sait toujours qui le reçoit`);
      assert.ok(Math.abs(written(l) + out - before) < 0.06, `course ${run}, geste ${step} : ${before} pages, puis ${written(l)} et ${out} retirées`);
    }
  }
}
console.log('plan.js : changer son plan sans rien perdre OK');

// ── Un plan plus long ou plus court : ce que cela change au rythme (rendu.js) ─────────────────────────
{
  const { paceShift } = await import('../rendu.js');
  const fmt1 = v => String(Math.round(v * 10) / 10).replace('.', ',');
  const flat = t => t.replace(/\u00A0/g, ' ');
  const say = (was, now, days = 5) => flat(paceShift(was, now, days, fmt1, { short: true }));
  const full = (was, now, how) => flat(paceShift(was, now, 5, fmt1, how));
  const p = (perDay, perWeek = perDay * 5) => ({ perDay, perWeek });
  assert.equal(say(p(3.2), p(3.8)), 'Il en faut 3,8 par jour au lieu de 3,2.');
  assert.equal(say(p(3.2), p(3.22)), '', 'le même chiffre à l\'écran : rien à dire');
  assert.equal(say(p(null), p(null)), '', 'sans date, pas de rythme');
  assert.equal(say(p(0), p(1.2)), 'Il faut 1,2 page par jour d\'écriture.', 'tout était écrit');
  assert.equal(say(p(1.2), p(0)), '', 'plus rien à écrire');
  // Moins d'une demi-page par jour : on compte en demi-pages, comme au tableau de bord
  assert.equal(say(p(0.2), p(0.3)), 'Il faut une demi-page 3 jours sur 5 au lieu de 2.');
  assert.equal(say(p(0.1), p(0.3)), 'Il faut une demi-page 3 jours sur 5 au lieu d\'une par semaine.');
  assert.equal(say(p(0.3), p(0.6)), 'Il en faut 0,6 par jour au lieu d\'une demi-page 3 jours sur 5.');
  assert.equal(say(p(0.6), p(0.3)), 'Il faut une demi-page 3 jours sur 5 au lieu de 0,6 page par jour.');
  // Une demi-page et 0,5 page, c'est la même chose : jamais l'une au lieu de l'autre
  assert.deepEqual([say(p(0.52), p(0.48)), say(p(0.5), p(0.6)), say(p(0.6), p(0.5))], ['', 'Il en faut 0,6 par jour au lieu de 0,5.', 'Il en faut 0,5 par jour au lieu de 0,6.']);
  assert.equal(say(p(0.3), p(0.5)), 'Il faut une demi-page par jour d\'écriture au lieu de 3 jours sur 5.');
  assert.equal(say(p(0.5), p(0.3)), 'Il faut une demi-page 3 jours sur 5 au lieu d\'une par jour d\'écriture.');
  // La phrase entière, là où l'on n'a pas encore parlé de pages
  assert.deepEqual([full(p(1.6), p(1.9)), full(p(2.4), p(1.9)), full(p(0.6), p(0.5)), full(p(0.5), p(0.6)), full(p(0.3), p(0.6)), full(p(0.2), p(0.3)), full(p(1.2), p(1.21))], [
    'Il faut 1,9 page par jour d\'écriture au lieu de 1,6.', 'Il faut 1,9 page par jour d\'écriture au lieu de 2,4.', 'Il faut une demi-page par jour d\'écriture au lieu de 0,6 page.',
    'Il faut 0,6 page par jour d\'écriture au lieu d\'une demi-page.', 'Il faut 0,6 page par jour d\'écriture au lieu d\'une demi-page 3 jours sur 5.', 'Il faut une demi-page 3 jours sur 5 au lieu de 2.', '']);
  // Un jour d'écriture de plus par semaine : il allège les autres, sauf quand on compte déjà en demi-pages par semaine
  assert.deepEqual([full({ ...p(1.6), days: 5 }, { ...p(1.6 * 5 / 6), days: 6 }), full({ ...p(0.28), days: 5 }, { perDay: 0.28 * 5 / 6, perWeek: 1.4, days: 6 })], ['Il faut 1,3 page par jour d\'écriture au lieu de 1,6.', '']);
  assert.equal(full(p(1.6), p(1.9), { must: 'Le reste du temps, il faudra' }), 'Le reste du temps, il faudra 1,9 page par jour d\'écriture au lieu de 1,6.');
  // « Une demi-page par jour » avant comme après, alors que la semaine en demande bien plus : l'écart se dit en semaines
  const seven = (perDay, more) => flat(paceShift({ perDay: 0.383, perWeek: 2.68 }, { perDay, perWeek: perDay * 7 }, 7, fmt1, more));
  assert.deepEqual([seven(0.546, { must: 'Le reste du temps, il faudra' }), seven(0.546, { short: true }), seven(0.39)],
    ['Le reste du temps, il faudra 3,8 pages par semaine au lieu de 2,7.', 'Il en faut 3,8 par semaine au lieu de 2,7.', '']);
  // Un écrit de groupe : toujours en semaines, chacun y a ses jours
  const team = (was, now) => flat(paceShift(was, now, 5, fmt1, { short: true, week: true }));
  assert.deepEqual([team(p(1.1, 7.6), p(1.3, 9.1)), team(p(1.1, 7.6), p(1.1, 7.62)), team(p(0), p(1.3, 9.1)), team(p(1.1, 7.6), p(0))],
    ['Il en faut 9,1 par semaine au lieu de 7,6.', '', 'Il en faut 9,1 par semaine.', '']);
}
console.log('rendu.js : ce que le plan change au rythme OK');

// ── Le texte suit la partie (passages.js) ─────────────────────────
const wholePlan = planOf;
{
  // Les deux derniers chapitres sont encore vides, sans pages prévues : rien à y ranger quand une partie y arrive
  const planOf = () => wholePlan().map(c => (c.subsections.length || c.writtenPages ? c : { ...c, targetPages: 0 }));
  const P = await import('../plan.js');
  const S = await import('../passages.js');
  const paper = await import('../paper.js');
  const pg = d => paper.count(d).words / 5;                             // pour ces essais : cinq mots par page
  const para = t => ({ type: 'paragraph', attrs: { align: null }, content: t ? [{ type: 'text', text: t }] : undefined });
  const p = t => (t ? para(t) : { type: 'paragraph', attrs: { align: null } });
  const h = (title, id = null, level = 1, notes = []) => ({ type: 'heading', attrs: { level, id, align: null }, content: [{ type: 'text', text: title }, ...notes] });
  const doc = (...content) => ({ type: 'doc', content });
  const show = d => (d ? d.content.map(n => (n.type === 'heading' ? `${'#'.repeat(n.attrs.level)}${n.content.map(c => c.text || '*').join('')}${n.attrs.id ? `[${n.attrs.id}]` : ''}` : (n.content || []).map(c => c.text || '*').join(''))).join('|') : null);
  let n = 0;
  const uid = () => `n${++n}`;
  /** Applique un geste du plan, puis fait suivre les textes. */
  const run = (l, texts, ...gestes) => {
    const w = { on: true, own: { c1: true, c2: true, c3: true }, off: {}, moves: [] };
    for (const g of gestes) { const { moves, pass } = g(l, w); w.moves = P.follow(w.moves, moves, pass); }
    const out = { ...texts };
    for (const [id, d] of S.settleAll(l, w.moves, id => texts[id] || null)) out[id] = d;
    return Object.fromEntries(Object.entries(out).map(([k, d]) => [k, show(d)]));
  };
  const T = () => ({ c1: doc(p('Intro.')), c2: doc(p('Avant.'), h('Contexte', 's1'), p('Un.'), h('Détail', null, 2), p('Deux.'), h('Débats', 's2'), p('Trois.')), c3: doc(h('Libre'), p('Quatre.')) });

  // Une sous-partie change de chapitre : son titre et tout ce qui le suit y vont, le reste ne bouge pas
  assert.deepEqual(run(planOf(), T(), l => P.placeSub(l, 's1', 'c4', Infinity, uid)),
    { ...T(), c1: 'Intro.', c2: 'Avant.|#Débats[s2]|Trois.', c3: '#Libre|Quatre.', c4: '#Contexte[s1]|Un.|##Détail|Deux.' });
  // Vers un chapitre qui a un texte sans titres : ce qui y était prend le sien, et rien ne se mélange
  let l = planOf();
  l[2].writtenPages = 2;
  let r = run(l, T(), x => P.placeSub(x, 's1', 'c3', 0, uid));
  const start = P.find(l, 'c3').ch.subsections.find(s => /début/.test(s.title)).id;
  assert.equal(r.c3, `#Contexte[s1]|Un.|##Détail|Deux.|#Méthode, début[${start}]|##Libre|Quatre.`);
  // Dans son chapitre, seul l'ordre change
  assert.equal(run(planOf(), T(), x => P.placeSub(x, 's2', 'c2', 0, uid)).c2, 'Avant.|#Débats[s2]|Trois.|#Contexte[s1]|Un.|##Détail|Deux.');

  // Elle devient un chapitre : son titre est celui du chapitre, les titres du dessous remontent ; et l'inverse
  assert.equal(run(planOf(), T(), x => P.toChapter(x, 's1')).s1, 'Un.|#Détail|Deux.');
  assert.deepEqual(run(planOf(), T(), x => P.toSub(x, 'c1', 'c2', uid)), { c1: '', c2: 'Avant.|#Contexte[s1]|Un.|##Détail|Deux.|#Débats[s2]|Trois.|#Introduction[c1]|Intro.', c3: '#Libre|Quatre.' });
  // Un chapitre découpé qui en rejoint un autre emporte tout, même ce qu'il disait avant son premier titre
  assert.deepEqual(run(planOf(), T(), x => P.toSub(x, 'c2', 'c3', uid)), { c1: 'Intro.', c2: '', c3: '#Libre|Quatre.|#Contexte[s1]|Avant.|Un.|##Détail|Deux.|#Débats[s2]|Trois.' });
  // Aller et retour : le texte est comme avant
  assert.deepEqual(run(planOf(), T(), x => P.placeSub(x, 's1', 'c4', 0, uid), x => P.placeSub(x, 's1', 'c2', 0, uid)), { c1: show(T().c1), c2: show(T().c2), c3: show(T().c3) });
  assert.equal(run(planOf(), T(), x => P.toSub(x, 'c1', 'c2', uid), x => P.toChapter(x, 'c1')).c1, 'Intro.');

  // Une partie retirée du plan pendant qu'une autre attend de quitter le même texte : ce qui est écrit sous son titre y reste
  const goes = x => P.placeSub(x, 's1', 'c4', Infinity, uid);
  const apart = { c1: 'Intro.', c2: 'Avant.|#Débats[s2]|Trois.', c3: '#Libre|Quatre.', c4: '#Contexte[s1]|Un.|##Détail|Deux.' };
  assert.deepEqual(run(planOf(), T(), goes, (x, w) => P.remove(x, w, 's2')), apart, 'la dernière d\'un chapitre lui rend tout, son texte aussi');
  assert.deepEqual(run(planOf(), T(), goes, (x, w) => P.remove(x, w, 'c2')), apart, 'le chapitre supprimé garde le reste, hors du plan');
  assert.deepEqual(run(planOf(), { c2: doc(h('Contexte'), p('Un.'), h('Débats'), p('Trois.')) }, goes, (x, w) => P.remove(x, w, 'c2')), { c2: '#Débats|Trois.', c4: '#Contexte[s1]|Un.' }, 'reconnue à son titre seulement');
  // … sauf si elle revient à celle qui part : ses pages sont à elle, son texte la suit
  assert.deepEqual(run(planOf(), T(), (x, w) => P.remove(x, w, 's2'), goes), { ...apart, c2: 'Avant.', c4: `${apart.c4}|#Débats[s2]|Trois.` });
  assert.deepEqual(run(planOf(), T(), goes, x => P.placeSub(x, 's2', 'c3', Infinity, uid), (x, w) => P.remove(x, w, 's2')), { ...apart, c2: 'Avant.', c4: `${apart.c4}|#Débats[s2]|Trois.` });

  // Fusionnée avec celle d'avant : son passage finit l'autre, sans son titre ; le reste ne bouge pas
  const glue = id => (x, w) => P.merge(x, w, id);
  const E = () => ({ ...T(), c4: doc(p(''), p('Cinq.'), h('Au fond'), p('Six.'), p('')) });
  assert.equal(run(planOf(), T(), glue('s2')).c2, 'Avant.|#Contexte[s1]|Un.|##Détail|Deux.|Trois.');
  assert.deepEqual(run(planOf(), E(), glue('c4')), { c1: 'Intro.', c2: show(T().c2), c3: '#Libre|Quatre.|Cinq.|#Au fond|Six.', c4: '' });
  // L'ordre du texte n'est pas celui du plan, une ligne vide attendait la suite, ou celle qui reçoit n'a rien
  assert.equal(run(planOf(), { c2: doc(h('Débats', 's2'), p('Trois.'), h('Contexte', 's1'), p('Un.'), p('')) }, glue('s2')).c2, '#Contexte[s1]|Un.|Trois.');
  assert.equal(run(planOf(), { c2: doc(h('Contexte', 's1'), p(''), h('Débats', 's2'), p('Trois.')) }, glue('s2')).c2, '#Contexte[s1]|Trois.');
  assert.deepEqual(run(planOf(), { c4: E().c4 }, glue('c4')), { c3: 'Cinq.|#Au fond|Six.', c4: '' });
  assert.equal(run(planOf(), { c2: doc(h('Contexte', 's1'), p('Un.'), h('Débats', 's2'), p('')) }, glue('s2')).c2, '#Contexte[s1]|Un.', 'rien d\'écrit : seul son titre s\'en va');
  assert.deepEqual(run(planOf(), { c3: T().c3 }, glue('c4')), { c3: '#Libre|Quatre.' }, 'pas de texte : rien à faire suivre');
  // Reconnue à son seul titre, avec une note posée dessus ; deux scènes qui se ressemblent restent toutes les deux
  assert.equal(run(planOf(), { c2: doc(h('Contexte'), p('Un.'), h('Débats', null, 1, [{ type: 'footnote', content: [{ type: 'text', text: 'Une note.' }] }]), p('Trois.')) }, glue('s2')).c2, '#Contexte|Un.|*|Trois.');
  assert.equal(run(planOf(), { c3: doc(p('Un. Deux. Trois.')), c4: doc(p('Un. Deux. Quatre.')) }, glue('c4')).c3, 'Un. Deux. Trois.|Un. Deux. Quatre.');
  // Celle qui la reçoit est en route, ou n'a pas encore son titre dans ce texte : elle y entre d'abord
  const away = [x => P.placeSub(x, 's1', 'c4', Infinity, uid), x => P.placeSub(x, 's2', 'c4', Infinity, uid)];
  assert.deepEqual(run(planOf(), T(), ...away, glue('s2')), { c1: 'Intro.', c2: 'Avant.', c3: '#Libre|Quatre.', c4: '#Contexte[s1]|Un.|##Détail|Deux.|Trois.' });
  assert.deepEqual(run(planOf(), T(), away[1], x => P.add(x, { id: 'z', title: 'Limites', target: 3 }, { in: 'c4' }), x => P.placeSub(x, 's2', 'c4', 1, uid), glue('s2')), { c1: 'Intro.', c2: 'Avant.|#Contexte[s1]|Un.|##Détail|Deux.', c3: '#Libre|Quatre.', c4: '#Limites[z]|Trois.' });
  // Un chapitre qui rejoint une sous-partie redescend ses intertitres d'un cran ; et l'inverse
  assert.equal(run(planOf(), E(), glue('c4'), x => P.toSub(x, 'c3', 'c2', uid)).c2, `${show(T().c2)}|#Méthode[c3]|##Libre|Quatre.|Cinq.|##Au fond|Six.`);
  assert.equal(run(planOf(), T(), x => P.toChapter(x, 's2'), x => P.toChapter(x, 's1'), glue('s2')).s1, 'Un.|#Détail|Deux.|Trois.');
  // Trois à la suite gardent leur ordre, quel que soit celui des gestes
  const flat = () => ['a', 'b', 'c'].map(id => ({ id, title: id.toUpperCase(), targetPages: 5, writtenPages: 1, subsections: [] }));
  const abc = () => ({ a: doc(p('Un.')), b: doc(p('Deux.')), c: doc(p('Trois.')) });
  for (const ids of [['b', 'c'], ['c', 'b']]) assert.deepEqual(run(flat(), abc(), ...ids.map(glue)), { a: 'Un.|Deux.|Trois.', b: '', c: '' });
  // Découpée ou retirée juste après : le passage va à la première, ou chacun reste où il est
  assert.match(run(flat(), abc(), glue('b'), x => P.split(x, 'a', ['Début', 'Fin'], uid)).a, /^#Début\[n\d+\]\|Un\.\|Deux\.\|#Fin\[n\d+\]\|$/);
  assert.deepEqual(run(flat(), abc(), glue('b'), (x, w) => P.remove(x, w, 'a')), { a: 'Un.', b: 'Deux.', c: 'Trois.' });
  // La page s'est fermée avant de vider l'autre texte : recommencer ne double rien
  l = flat();
  const w = { on: true, own: { a: true, b: true }, off: {}, moves: [] };
  const join = P.follow([], P.merge(l, w, 'b').moves);
  const first = S.settle(l, join, join[0], id => abc()[id]);
  assert.deepEqual([first.texts.map(t => [t.id, show(t.doc)]), first.said, show(doc(...first.blocks))], [[['a', 'Un.|Deux.'], ['b', '']], true, 'Deux.']);
  assert.deepEqual(S.settle(l, join, join[0], id => ({ ...abc(), a: first.texts[0].doc })[id]).texts.map(t => [t.id, show(t.doc)]), [['a', 'Un.|Deux.'], ['b', '']]);
  assert.deepEqual(S.settle(l, join, join[0], id => ({ ...abc(), a: first.texts[0].doc, b: first.texts[1].doc })[id]), { texts: [], found: false });

  // Découper un chapitre : ce qui est écrit va sous le premier titre, les autres titres arrivent vides
  r = run(planOf(), T(), x => P.split(x, 'c1', ['Un', 'Deux'], uid));
  assert.match(r.c1, /^#Un\[n\d+\]\|Intro\.\|#Deux\[n\d+\]\|$/);
  // Les titres sont déjà dans le texte : ils sont reconnus, rien ne s'ajoute
  l = planOf();
  P.split(l, 'c3', ['Libre', 'Suite'], uid);
  assert.deepEqual(S.settle(l, [{ id: l[2].subsections[0].id, from: 'c3', lead: true }], { id: l[2].subsections[0].id, from: 'c3', lead: true }, id => T()[id]), { texts: [], found: true, said: true });
  // Une partie de plus : son titre se pose à sa place, si le texte porte les titres du plan ; sinon le texte est laissé tel quel
  assert.equal(run(planOf(), T(), x => P.add(x, { id: 'z', title: 'Limites', target: 3 }, { after: 's1' })).c2, 'Avant.|#Contexte[s1]|Un.|##Détail|Deux.|#Limites[z]||#Débats[s2]|Trois.');
  assert.equal(run(planOf(), { c2: doc(p('Sans titres.')) }, x => P.add(x, { id: 'z', title: 'Limites', target: 3 }, { after: 's1' })).c2, 'Sans titres.');

  // Renommée au plan avant d'y aller : elle arrive avec son nouveau titre, sans perdre la note posée dans l'ancien
  const note = { type: 'footnote', content: [{ type: 'text', text: 'Une note.' }] };
  r = run(planOf(), { c2: doc(h('Contexte', null, 1, [note]), p('Un.'), h('Débats'), p('Trois.')) }, x => { P.rename(x, 's1', 'Contexte historique'); P.find(x, 's1').ss.was = 'Contexte'; return P.placeSub(x, 's1', 'c4', 0, uid); });
  assert.deepEqual(r, { c2: '#Débats|Trois.', c4: '#Contexte historique*[s1]|Un.' });
  r = run(planOf(), { c2: doc(h('Contexte', 's1', 1, [note]), p('Un.')) }, x => P.toChapter(x, 's1'));
  assert.equal(r.s1, '*|Un.', 'la note du titre devient le premier paragraphe du chapitre');

  // Refaire un déplacement déjà fait ne change rien ; fait à moitié, il se termine sans rien doubler
  l = planOf();
  const moves = P.follow([], P.placeSub(l, 's1', 'c3', Infinity, uid).moves);
  const texts = T();
  const one = S.settle(l, moves, moves[0], id => texts[id]);
  assert.deepEqual(one.texts.map(t => t.id), ['c3', 'c2'], 'celui qui reçoit s\'écrit d\'abord');
  const after = { ...texts, c3: one.texts[0].doc, c2: one.texts[1].doc };
  assert.deepEqual(S.settle(l, moves, moves[0], id => after[id]), { texts: [], found: false });
  const half = S.settle(l, moves, moves[0], id => ({ ...texts, c3: after.c3 })[id]);         // la page s'est fermée avant de vider l'autre
  assert.deepEqual(half.texts.map(t => [t.id, show(t.doc)]), [['c3', show(after.c3)], ['c2', show(after.c2)]], 'celui qui reçoit est là même s\'il disait déjà tout : il retient que ce passage y est arrivé');
  // Il est revenu vide, ou un autre passage porte déjà ce titre : ce qui arrive le rejoint, rien ne s'écrase
  assert.equal(show(S.settle(l, moves, moves[0], id => ({ ...texts, c3: doc(h('Contexte', 's1'), p('')) })[id]).texts[0].doc), '#Contexte[s1]|Un.|##Détail|Deux.');
  assert.equal(show(S.settle(l, moves, moves[0], id => ({ ...texts, c3: doc(h('Contexte', 's1'), p('Tout autre chose.')) })[id]).texts[0].doc), '#Contexte[s1]|Tout autre chose.|Un.|##Détail|Deux.');
  // Le même passage, continué entre-temps sur un autre appareil : c'est le plus complet qui reste, d'où qu'il vienne
  const longer = [h('Contexte', 's1'), p('Un.'), h('Détail', null, 2), p('Deux.'), p('Deux et demi.')];
  assert.equal(show(S.settle(l, moves, moves[0], id => ({ ...texts, c2: doc(p('Avant.'), ...longer), c3: after.c3 })[id]).texts[0].doc), show(after.c3) + '|Deux et demi.');
  assert.deepEqual(S.settle(l, moves, moves[0], id => ({ ...texts, c3: doc(...longer) })[id]).texts.map(t => [t.id, show(t.doc)]), [['c3', show(doc(...longer))], ['c2', 'Avant.|#Débats[s2]|Trois.']]);
  // Écrit des deux côtés : le plus long reste, l'autre est rendu à part. Une phrase finie entre-temps, elle, n'est pas « autre chose »
  const both = (here, comes) => S.settle(l, moves, moves[0], id => ({ ...texts, c2: doc(p('Avant.'), h('Contexte', 's1'), ...comes), c3: doc(h('Contexte', 's1'), ...here) })[id]);
  let two = both([p('Un. Deux. Trois.')], [p('Un. Deux. Quatre. Cinq.')]);
  assert.deepEqual([show(two.texts[0].doc), show(two.spare)], ['#Contexte[s1]|Un. Deux. Quatre. Cinq.', '#Contexte[s1]|Un. Deux. Trois.']);
  two = both([p('Un. Deux. Trois. Quatre.')], [p('Un. Deux. Cinq.')]);
  assert.deepEqual([show(two.texts[0].doc), show(two.spare)], ['#Contexte[s1]|Un. Deux. Trois. Quatre.', '#Contexte[s1]|Un. Deux. Cinq.']);
  two = both([p('Sur 40 personnes, douze. Deux.')], [p('Sur 38 personnes, douze. Deux.')]);
  assert.deepEqual([show(two.texts[0].doc), show(two.spare)], ['#Contexte[s1]|Sur 40 personnes, douze. Deux.', '#Contexte[s1]|Sur 38 personnes, douze. Deux.'], 'un nombre corrigé est une différence');
  two = both([p('Un. Deux'), p('Trois.')], [p('Un. Deux et demi. Trois. Quatre.')]);
  assert.deepEqual([show(two.texts[0].doc), two.spare], ['#Contexte[s1]|Un. Deux et demi. Trois. Quatre.', undefined]);
  two = both([p('Un. Un. Un.')], [p('Un. Un. Un. Un. Un.')]);
  assert.deepEqual([show(two.texts[0].doc), two.spare], ['#Contexte[s1]|Un. Un. Un. Un. Un.', undefined]);
  // Un texte pas encore là : on n'invente rien
  assert.deepEqual(S.settle(l, moves, moves[0], id => (id === 'c3' ? T().c3 : null)).found, false);

  // Les passages d'un texte, d'après leurs identifiants ; et ce qu'un autre appareil avait effacé en écrivant par-dessus
  assert.deepEqual([S.idsIn(T().c2), S.idsIn(T().c2, 'c2'), S.idsIn(doc(p('')), 'c2'), S.idsIn(null, 'x')], [['s1', 's2'], ['c2', 's1', 's2'], [], []]);
  l = planOf();
  P.placeSub(l, 's1', 'c4', Infinity, uid);
  P.add(l, { id: 'z', title: 'Bilan', target: 2 }, { in: 'c4' });
  const without = { ...T(), c2: doc(p('Avant.'), h('Débats', 's2'), p('Trois.')), c4: doc(h('Bilan', 'z'), p('Cinq.')) };
  const back = S.regain(l, { id: 's1' }, { from: 'c2', doc: T().c2 }, id => without[id] || null);
  assert.deepEqual([back.id, show(back.doc)], ['c4', '#Contexte[s1]|Un.|##Détail|Deux.|#Bilan[z]|Cinq.'], 'il revient là où le plan le range');
  P.placeSub(l, 's1', 'c2', 0, uid);
  assert.equal(show(S.regain(l, { id: 's1' }, { from: 'c4', doc: after.c3 }, id => without[id] || null).doc), 'Avant.|#Contexte[s1]|Un.|##Détail|Deux.|#Débats[s2]|Trois.');
  P.toChapter(l, 's1');
  assert.deepEqual([S.regain(l, { id: 's1' }, { from: 'c2', doc: T().c2 }, () => null).id, show(S.regain(l, { id: 's1' }, { from: 'c2', doc: T().c2 }, () => null).doc)], ['s1', 'Un.|#Détail|Deux.']);
  P.toSub(l, 'c1', 'c2', uid);
  assert.equal(show(S.regain(l, { id: 'c1' }, { from: 'c1', doc: T().c1 }, id => without[id] || null).doc), 'Avant.|#Débats[s2]|Trois.|#Introduction[c1]|Intro.', 'un chapitre entier, devenu une sous-partie');
  assert.equal(S.regain(l, { id: 's2' }, { from: 'c1', doc: T().c1 }, () => null), null);
  assert.equal(S.regain(l, { id: 'parti' }, { from: 'c2', doc: T().c2 }, () => null), null);

  // Un passage à part : pour restaurer une version d'avant sans remettre en double ce que le plan a mis ailleurs
  const cut = S.apart(T().c2, 's1');
  assert.deepEqual([show(cut.rest), show(doc(...cut.all)), cut.said], ['Avant.|#Débats[s2]|Trois.', '#Contexte[s1]|Un.|##Détail|Deux.', true]);
  assert.deepEqual([S.apart(doc(h('Bilan', 'z'), p('')), 'z').said, show(S.apart(doc(h('Bilan', 'z'), p('')), 'z').rest)], [false, '']);
  assert.equal(S.apart(T().c2, 'z'), null);
  assert.equal(show(S.apart(doc(h('Contexte', 's1'), p('Un.'), h('Retirée du plan', 'vieux'), p('Vieux.')), 's1').rest), '#Retirée du plan[vieux]|Vieux.', 'ce qui suit n\'est pas emporté, même hors du plan');

  // L'ordre des départs : un passage attend que le texte d'où il part soit arrivé
  l = planOf();
  let m = P.follow([], P.toChapter(l, 's1').moves);
  m = P.follow(m, P.split(l, 's1', ['Un', 'Deux'], uid).moves);
  assert.deepEqual(m.map(x => S.waits(l, m, x)), [false, true, true]);
  l = planOf();
  m = P.follow([], P.placeSub(l, 's1', 'c4', 0, uid).moves);
  P.placeSub(l, 's2', 'c4', 1, uid).moves.forEach(x => { m = P.follow(m, [x]); });
  m = P.follow(m, P.toSub(l, 'c2', 'c3', uid).moves);
  assert.deepEqual(m.map(x => [x.id, S.waits(l, m, x)]), [['s1', false], ['s2', false], ['c2', true]]);
  // … et une partie fusionnée, que celle qui la reçoit soit à sa place, et celles d'avant arrivées
  l = ['a', 'b', 'c', 'd'].map(id => ({ id, title: id, targetPages: 5, writtenPages: 1, subsections: [] }));
  const k = { on: true, own: {}, off: {}, moves: [] };
  for (const id of ['d', 'c']) k.moves = P.follow(k.moves, P.merge(l, k, id).moves);
  k.moves = P.follow(k.moves, P.toSub(l, 'b', 'a', uid).moves);
  assert.deepEqual(k.moves.filter(x => !x.lead).map(x => [x.id, x.into || '', S.waits(l, k.moves, x)]), [['c', 'b', true], ['d', 'b', true], ['b', '', false]]);
  k.moves = k.moves.filter(x => x.into);
  assert.deepEqual(k.moves.map(x => S.waits(l, k.moves, x)), [false, true]);

  // Au hasard : quarante gestes de suite sur des plans et des textes tirés au sort. Pas une phrase ne se perd ni ne se
  // double, chaque passage finit dans le texte de son chapitre, à sa place, et le total des pages ne bouge que de ce
  // qu'une suppression annonce (un tour sur trois) ; ce qui était dans le texte d'un chapitre supprimé y est toujours.
  let seed = 7;
  const rnd = k => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed % k; };
  const { totalsOf } = await import('../projets.js');
  for (let turn = 0; turn < 300; turn++) {
    const chapters = [];
    let docs = {};
    let k = 0;
    const said = new Map();                  // phrase → la partie à laquelle elle appartient
    const phrase = id => { const t = `Phrase ${String.fromCharCode(97 + (k % 26), 97 + (Math.floor(k / 26) % 26), 97 + Math.floor(k / 676))} écrite ici.`; k++; said.set(t, id); return p(t); };
    for (let i = 0; i < 2 + rnd(4); i++) {
      const c = { id: `c${i}`, title: `Chapitre ${'ABCDEF'[i]}`, targetPages: 10, writtenPages: 0, subsections: [] };
      const body = [];
      const subs = rnd(4);
      if (!subs) { c.writtenPages = rnd(5); for (let j = 0; j < rnd(3); j++) body.push(phrase(c.id)); }
      for (let j = 0; j < subs; j++) {
        const s = { id: `s${i}${j}`, title: `Partie ${'ABCDEF'[i]}${'xyz'[j]}`, targetPages: 5, writtenPages: rnd(6) };
        c.subsections.push(s);
        body.push(h(s.title, rnd(3) ? s.id : null));
        for (let q = 0; q < rnd(3); q++) body.push(phrase(s.id));
      }
      chapters.push(c);
      if (rnd(5)) docs[c.id] = doc(...(body.length ? body : [p('')]));
      else for (const [t, id] of said) if (id === c.id || c.subsections.some(s => s.id === id)) said.delete(t);
    }
    let total = totalsOf(chapters).written;
    let left = [];
    const loose = new Map();                 // phrase d'une partie supprimée → le texte où elle doit rester, ou '' si elle revient à une autre
    const read = id => docs[id] || null;
    for (let step = 0; step < 40; step++) {
      const rows = P.rows(chapters);
      const x = rows[rnd(rows.length)];
      const c = chapters[rnd(chapters.length)];
      const g = [
        () => P.nudge(chapters, x.id, rnd(2) ? 1 : -1, uid),
        () => (x.level ? P.placeSub(chapters, x.id, c.id, rnd(4), uid) : P.placeChapter(chapters, x.id, rnd(chapters.length))),
        () => (x.level ? P.toChapter(chapters, x.id) : chapters.length > 1 ? P.toSub(chapters, x.id, '', uid) : { ok: false, moves: [] }),
        () => (rows.length < 14 ? P.split(chapters, x.id, ['Un', 'Deux'].map(t => `${t} ${uid()}`), uid) : { ok: false, moves: [] }),
        () => (rows.length < 14 ? P.add(chapters, { id: uid(), title: `Neuve ${uid()}`, target: 3 }, rnd(2) ? { after: x.id } : { in: c.id }) : { ok: false, moves: [] }),
      ][rnd(5)]();
      left = P.follow(left, g.moves);
      // Un chapitre où rien n'était noté reçoit les parties d'un autre : ce qu'il disait est à la première d'entre elles, qui peut repartir avec
      for (const [t, id] of said) { const at = P.find(chapters, id); if (at && !at.ss && at.ch.subsections.length) { said.delete(t); loose.set(t, ''); } }
      if (turn % 3 === 0 && step % 6 === 5) {
        const y = P.rows(chapters)[rnd(P.rows(chapters).length)];
        if (y.level || chapters.length > 2) {
          const home = new Map(P.rows(chapters).map(z => [z.id, P.homeOf(chapters, left, z.id)]));
          const w = { on: true, own: new Proxy({}, { get: () => true }), off: {}, moves: left };
          total -= P.remove(chapters, w, y.id).lost;
          left = w.moves;
          for (const [t, id] of said) if (!P.find(chapters, id)) { said.delete(t); loose.set(t, !y.level && home.get(id) === y.id ? y.id : ''); }
        }
      }
      for (const y of g.moves) if (y.lead) for (const [t, id] of said) if (id === y.from) said.set(t, y.id);      // ce que le chapitre disait avant son premier titre
      // De temps en temps, un ou deux passages seulement ont le temps de suivre
      for (let q = rnd(3); q > 0 && left.length; q--) {
        const free = left.filter(y => !S.waits(chapters, left, y));
        assert.ok(free.length, 'il y en a toujours un qui peut partir');
        const y = free[rnd(free.length)];
        const all = S.settle(chapters, left, y, read).texts;
        for (const t of rnd(3) ? all : all.slice(0, 1)) docs = { ...docs, [t.id]: t.doc };                       // parfois la page se ferme entre les deux
        for (const t of S.settle(chapters, left, y, read).texts) docs = { ...docs, [t.id]: t.doc };              // … et tout recommence au retour
        left = left.filter(z => z !== y);
      }
    }
    assert.equal(totalsOf(chapters).written, total, `tour ${turn} : le total des pages`);
    for (const [id, d] of S.settleAll(chapters, left, read)) docs[id] = d;
    const seen = new Map();
    for (const [id, d] of Object.entries(docs)) {
      let under = id;
      const order = [];
      for (const b of d.content) {
        const t = b.content ? b.content.map(z => z.text).join('') : '';
        if (b.type === 'heading' && b.attrs.id && P.find(chapters, b.attrs.id)) { under = b.attrs.id; order.push(under); }
        else if (said.has(t) || loose.has(t)) { assert.ok(!seen.has(t), `tour ${turn} : « ${t} » deux fois`); seen.set(t, [id, under]); }
      }
      const c = chapters.find(z => z.id === id);
      const want = c ? c.subsections.map(z => z.id).filter(z => order.includes(z)) : [];
      if (c) assert.deepEqual(order, want, `tour ${turn} : l'ordre du plan dans ${id}`);
    }
    assert.equal(seen.size, said.size + loose.size, `tour ${turn} : toutes les phrases sont là`);
    for (const [t, id] of loose) if (id) assert.equal(seen.get(t)[0], id, `tour ${turn} : « ${t} » est restée dans le texte de son chapitre supprimé`);
    for (const [t, part] of said) {
      const at = P.find(chapters, part);
      assert.ok(at, part);
      assert.equal(seen.get(t)[0], at.ch.id, `tour ${turn} : « ${t} » est dans le texte de son chapitre`);
      if (at.ss) assert.equal(seen.get(t)[1], part, `tour ${turn} : « ${t} » est sous son titre`);
    }
  }

  {
    // Un appareil resté hors ligne renvoie son texte, ou son plan : quel passage remettre en place, et d'où. « Contexte » (s1) est
    // allé du chapitre c2 au chapitre c4, au moment 50 ; c2 et c4 le savent
    const at4 = () => { const x = planOf(); P.placeSub(x, 's1', 'c4', 0, uid); return x; };
    const mv = { s1: [50, 'c2'] };
    const has = (known = mv) => ({ doc: doc(h('Contexte', 's1'), p('Un.')), mv: known });
    const not = (known = mv) => ({ doc: doc(h('Débats', 's2'), p('Trois.')), mv: known });
    const stray = (plan, texts, known, moves = []) => S.strays(plan, { moves }, new Map(Object.entries(texts)), known, pg).map(x => `${x.id} ${x.from || '?'} > ${x.to}`);
    assert.deepEqual(stray(at4(), { c2: not(), c4: has() }), [], 'chacun à sa place');
    assert.deepEqual(stray(at4(), { c2: has({}), c4: has() }), ['s1 c2 > c4'], 'son ancien texte : il l\'a gardé');
    assert.deepEqual(stray(at4(), { c2: not(), c4: not({}) }), ['s1 ? > c4'], 'ou ne l\'a pas reçu : il n\'est plus nulle part');
    assert.deepEqual(stray(planOf(), { c2: not(), c4: has() }), ['s1 c4 > c2'], 'son ancien plan seul : il y revient');
    assert.deepEqual(stray(planOf(), { c2: has({}), c4: has() }), ['s1 c4 > c2'], 'avec le texte qu\'il a quitté : une seule copie reste');
    assert.deepEqual(stray(planOf(), { c2: not(), c4: not({}) }), ['s1 ? > c2'], 'avec celui où il était arrivé : perdu, même si le texte où il va sait qu\'il en est parti');
    assert.deepEqual(stray(planOf(), { c4: not({}) }, mv), ['s1 ? > c2'], 'ce qu\'on sait par ailleurs compte aussi');
    // Nulle part, et le texte où il est arrivé le sait : effacé exprès, ou donné à une autre partie. Il ne revient pas
    assert.deepEqual(stray(at4(), { c2: not(), c4: not() }), []);
    const on3 = at4(); P.placeSub(on3, 's1', 'c3', 0, uid);
    assert.deepEqual(stray(on3, { c2: not(), c4: not(), c3: not({}) }), [], 'même quand la partie change encore de chapitre');
    // Déplacé deux fois : c'est le dernier endroit qui compte
    const twice = { s1: [80, 'c4', 'c2'] };
    assert.deepEqual(stray(on3, { c2: not(), c4: has(), c3: has(twice) }), ['s1 c4 > c3']);
    assert.deepEqual(stray(on3, { c2: not(), c4: not(twice), c3: not({}) }), ['s1 ? > c3']);
    // Il revient parce qu'un autre plan le range ailleurs : une partie que ce plan ignore (créée depuis, « Méthode, début ») reste là, avec
    // ce qu'il y a dessous. Venue du même texte que lui, elle repart avec lui
    const mixed = { doc: doc(h('Contexte', 's1'), p('Un.'), h('Méthode, début', 'z'), p('Quatre.')), mv };
    const back = texts => S.strays(planOf(), {}, new Map(Object.entries(texts)), {}, pg)[0];
    assert.deepEqual(back({ c2: not(), c4: mixed }).but, [{ id: 'z', title: 'Méthode, début' }]);
    assert.equal(back({ c2: not(), c4: { ...mixed, mv: { ...mv, z: [50, 'c2'] } } }).but, undefined);
    assert.equal(back({ c2: not(), c4: { ...mixed, doc: doc(h('Contexte', 's1'), p('Un.'), h('Débats', 's2'), p('Trois.')) } }).but, undefined, 'connue du plan : elle revient avec lui');
    const go = { id: 's1', from: 'c4', but: [{ id: 'z', title: 'Méthode, début' }] };
    const ways = S.settle(planOf(), [go], go, id => ({ c2: not().doc, c4: mixed.doc })[id] || null).texts;
    assert.deepEqual(ways.map(x => [x.id, show(x.doc)]), [['c2', '#Contexte[s1]|Un.|#Débats[s2]|Trois.'], ['c4', '#Méthode, début[z]|Quatre.']]);
    // Retrouvé dans une version : ce que le texte d'où elle vient dit encore aujourd'hui ne revient pas avec lui, le reste si
    const regained = now => show(S.regain(planOf(), { id: 's1' }, { from: 'c4', doc: mixed.doc }, id => ({ c2: not().doc, c4: now })[id] || null, [now]).doc);
    assert.equal(regained(doc(p('Quatre. Cinq.'))), '#Contexte[s1]|Un.|#Débats[s2]|Trois.');
    assert.equal(regained(doc(p('Cinq.'))), '#Contexte[s1]|Un.|#Méthode, début[z]|Quatre.|#Débats[s2]|Trois.');
    // Une partie créée après coup (« Introduction, début ») avait reçu le texte de c1, et l'avait emmené dans c3. Le plan d'avant, qui
    // l'ignore, est revenu : c1 retrouve son texte, s'il le dit encore ou si ce plan y compte toujours des pages
    const taken = { z: [50, 'c1'] };
    const away = { doc: doc(p('Quatre.'), h('Introduction, début', 'z'), p('Il était une fois un texte.'), h('Suite', null, 2), p('Fin.')), mv: taken };
    const alien = (c1, { own = { c1: true }, off = {}, pages = 4 } = {}) => {
      const plan = planOf(); plan[0].writtenPages = pages;
      return S.strays(plan, { own, off }, new Map(Object.entries({ c1, c3: away })), {}, pg).map(x => [x.as, x.from, x.id]);
    };
    const emptied = { doc: doc(p('')), mv: taken };
    assert.deepEqual(alien(emptied), [['z', 'c3', 'c1']], 'vidé par le départ, et le plan y compte encore quatre pages');
    assert.deepEqual([alien(emptied, { pages: 0 }), alien(emptied, { own: {} }), alien(emptied, { off: { c1: 4 } })], [[], [], []], 'retirée du plan exprès, ou des pages notées à la main : rien ne bouge');
    assert.deepEqual(alien({ doc: doc(p('Il était une fois un texte. Et la suite.'), h('Suite'), p('Fin.')) }), [['z', 'c3', 'c1']], 'son ancienne copie est revenue');
    assert.deepEqual(alien({ doc: doc(p('Tout autre chose, écrit depuis.')) }), [], 'autre chose y est écrit : rien ne bouge');
    const home = { id: 'c1', as: 'z', from: 'c3' };
    const settled = c1 => S.settle(planOf(), [home], home, id => ({ c1, c3: away.doc })[id] || null).texts.map(x => [x.id, show(x.doc)]);
    assert.deepEqual(settled(emptied.doc), [['c1', 'Il était une fois un texte.|#Suite|Fin.'], ['c3', 'Quatre.']], 'il redevient le texte du chapitre');
    assert.deepEqual(settled(doc(p('Il était une fois un texte. Et la suite.'), h('Suite'), p('Fin.'))), [['c1', 'Il était une fois un texte. Et la suite.|#Suite|Fin.'], ['c3', 'Quatre.']], 'il y est déjà : la copie s\'en va');
    // Elle était devenue un chapitre, retiré depuis ou ignoré de ce plan : son passage est tout ce texte-là, sans titre pour le désigner
    const whole = { doc: doc(p('Il était une fois un texte.'), h('Suite'), p('Fin.')), mv: taken };
    const asChapter = (c1, pages) => { const plan = planOf(); plan[0].writtenPages = pages; return S.strays(plan, { own: { c1: true } }, new Map([['c1', c1], ['z', whole]]), {}, pg).map(x => [x.from, x.to]); };
    assert.deepEqual([asChapter(emptied, 4), asChapter(emptied, 0)], [[['z', 'c1']], []]);
    const again = { id: 'c1', as: 'z', from: 'z' };
    assert.deepEqual(S.settle(planOf(), [again], again, id => ({ c1: emptied.doc, z: whole.doc })[id] || null).texts.map(x => [x.id, show(x.doc)]), [['c1', 'Il était une fois un texte.|#Suite|Fin.'], ['z', '']]);
    assert.ok(!S.waits(planOf(), [home], home) && S.waits(planOf(), [home, { id: 'c1', from: 'c2' }], home));
    // Le même, quand la partie d'où il vient était devenue un chapitre et que ce plan d'avant la range encore dans un autre
    const third = () => { const x = planOf(); P.find(x, 's1').ss.writtenPages = 2; return x; };
    const sub = c2 => { const all = { c2: { doc: c2, mv: {} }, z: { doc: doc(p('Il était une fois.')), mv: { z: [50, 's1'] } } };
      const [m] = S.strays(third(), { own: { c2: true } }, new Map(Object.entries(all)), {}, pg);
      return S.settle(third(), [m], m, id => (all[id] || {}).doc || null).texts.map(x => [x.id, show(x.doc)]); };
    assert.deepEqual(sub(doc(h('Contexte', 's1'), p('Il était une fois. Encore.'), h('Débats', 's2'), p('Trois.'))), [['c2', '#Contexte[s1]|Il était une fois. Encore.|#Débats[s2]|Trois.'], ['z', '']], 'une seule copie, la plus longue');
    assert.deepEqual(sub(doc(h('Débats', 's2'), p('Trois.'))), [['c2', '#Contexte[s1]|Il était une fois.|#Débats[s2]|Trois.'], ['z', '']]);
    // Une ancienne copie du texte revient, et une autre partie en avait reçu ce passage depuis : elle la rejoint, sous le nouveau titre
    const heir = planOf(); P.toChapter(heir, 's1'); P.split(heir, 's1', ['Début', 'Suite'], uid);
    const [first] = P.find(heir, 's1').ch.subsections;
    P.toChapter(heir, first.id);
    const old = { c2: { doc: doc(h('Contexte', 's1'), p('Il était une fois un texte. Encore.'), h('Débats', 's2'), p('Trois.')), mv: {} }, s1: { doc: doc(p('')), mv: { s1: [40, 'c2'] } }, [first.id]: { doc: doc(p('Il était une fois un texte.')), mv: { [first.id]: [50, 's1'] } } };
    const [late, ...rest] = S.strays(heir, { own: {} }, new Map(Object.entries(old)), {}, pg);
    assert.deepEqual([late.id, late.as, late.from, rest], [first.id, 's1', 'c2', []]);
    assert.deepEqual(S.settle(heir, [late], late, id => (old[id] || {}).doc || null).texts.map(x => [x.id, show(x.doc)]), [[first.id, 'Il était une fois un texte. Encore.'], ['c2', '#Débats[s2]|Trois.']]);
    // Dans le même texte, sous l'ancien titre et sous le nouveau
    const both = planOf(); P.find(both, 's1').ss.title = 'Nouveau';
    const same = { id: 's1', as: 'x', from: 'c2' };
    assert.deepEqual(S.settle(both, [same], same, () => doc(h('Nouveau', 's1'), p('Il était une fois un texte.'), h('Débats', 's2'), p('Trois.'), h('Ancien', 'x'), p('Il était une fois un texte. Encore.'))).texts.map(x => [x.id, show(x.doc)]), [['c2', '#Nouveau[s1]|Il était une fois un texte. Encore.|#Débats[s2]|Trois.']]);
    // Dit ailleurs, sous un autre titre : le remettre le doublerait
    const echo = (...d) => S.echoed(planOf(), doc(h('Contexte', 's1'), p('Un. Deux.')), 'c2', 's1', d);
    assert.deepEqual([echo(doc(h('Autre'), p('Un. Deux. Trois.'))), echo(doc(p('Un.')), doc(p('Deux.'))), echo(null)], [true, false, false]);
    // Le plan change encore pendant ce temps : la partie elle-même part de son propre texte
    const again2 = P.follow([same], [{ id: 's1', from: 'c2' }]);
    assert.deepEqual([again2, P.homeOf(both, [same], 's1'), P.partsIn(both, [{ ...same, from: 'c4' }], 'c4').map(x => x.id)], [[{ id: 's1', from: 'c2' }], 'c2', []]);

    // En attente : rien à remettre
    assert.deepEqual(stray(at4(), { c2: has({}), c4: has() }, {}, [{ id: 's1', from: 'c2' }]), []);
    // Retirée du plan, une partie vit dans le texte où elle est arrivée en dernier : une ancienne copie l'y rejoint, sous son titre
    const out4 = at4(); P.remove(out4, { own: {}, off: {}, moves: [] }, 's1');
    assert.deepEqual(stray(out4, { c2: not(), c4: has() }), []);
    assert.deepEqual(stray(out4, { c2: has({}), c4: has() }), ['s1 c2 > c4']);
    const gone = { id: 's1', from: 'c2', to: 'c4' };
    const joined = c4 => S.settle(out4, [gone], gone, id => ({ c2: doc(h('Contexte', 's1'), p('Un. Deux.'), h('Débats', 's2'), p('Trois.')), c4 })[id] || null).texts.map(x => [x.id, show(x.doc)]);
    assert.deepEqual(joined(doc(p('Avant.'), h('Contexte', 's1'), p('Un.'))), [['c4', 'Avant.|#Contexte[s1]|Un. Deux.'], ['c2', '#Débats[s2]|Trois.']]);
    assert.deepEqual(joined(doc(p('Avant.'))), [['c4', 'Avant.|#Contexte[s1]|Un. Deux.'], ['c2', '#Débats[s2]|Trois.']]);
    assert.deepEqual(stray(out4, { c2: not(), c4: not({}) }), ['s1 ? > '], 'perdue : le texte de la version où on la retrouve la reprendra');
    assert.equal(show(S.regain(out4, { id: 's1', to: 'c4' }, { from: 'c4', doc: has().doc }, () => doc(p('Avant.'))).doc), 'Avant.|#Contexte[s1]|Un.');
  }
}
console.log('passages.js : le texte suit la partie OK');

// ── Les boutons appellent ces actions par leur nom ─────────────────────────
{
  const { readFileSync } = await import('node:fs');
  for (const [file, open] of [['write.js', '  const ACTIONS = {'], ['promo.js', '  const ACTIONS = {'], ['ensemble.js', '  const DO = {'], ['defis.js', '  const DO = {'], ['agenda.js', '  const DO = {'], ['rendu.js', '  const DO = {'], ['planedit.js', '  const DO = {']]) {
    const src = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
    const at = src.indexOf(open);
    assert.ok(at > 0, `${file} : ses actions`);
    const names = [...src.slice(at, src.indexOf('\n  };', at)).matchAll(/^ {4}(?:async )?([\w$]+)(?=[:,(])/gm)].map(m => m[1]);
    assert.ok(names.length > 5, `${file} : ${names.length} actions lues`);
    // Deux fois le même nom : la seconde efface la première, sans un mot, et un bouton ne répond plus
    assert.deepEqual(names.filter((n, i) => names.indexOf(n) !== i), [], `${file} : une action définie deux fois`);
  }
}
console.log('actions : chacune son nom OK');

// ── Rechercher et remplacer (remplacer.js) ───────────────────────
{
  const R = await import('../remplacer.js');
  const { schema } = await import('../schema.js');
  const { Transform } = await import('../vendor/prosemirror/pm.js');
  const t = (text, ...marks) => schema.text(text, marks.map(m => schema.marks[m].create()));
  const p = (...kids) => schema.nodes.paragraph.create(null, kids);
  const h = (...kids) => schema.nodes.heading.create({ level: 1 }, kids);
  const note = (...kids) => schema.nodes.footnote.create(null, kids);
  const doc = (...kids) => schema.nodes.doc.create(null, kids);
  const says = d => d.content.content.map(n => { let s = ''; n.forEach(c => { s += c.type.name === 'footnote' ? `<${c.textContent}>` : c.textContent; }); return s; });
  const words = (d, q) => R.passages(d, q).map(x => (x.exact ? x.word : `(${x.word})`));
  const swap = (d, q, by, keep = x => x.exact && !x.fixed) => says(R.swapIn(new Transform(d), R.passages(d, q).filter(keep), q, by).doc);

  // Un nom : le mot entier, avec sa majuscule, ou tout en capitales
  const story = doc(h(t('Marchand ferme')), p(t('Chez Marchand, le marchand de vin range la marchandise.')), p(t('MARCHAND ! Jean-Marchand et Marchand-t-il, « Marchand » et l’Marchand.')));
  assert.deepEqual(words(story, 'Marchand'), ['Marchand', 'Marchand', '(marchand)', '(marchandise)', 'MARCHAND', '(Jean-Marchand)', 'Marchand-t-il', 'Marchand', 'Marchand']);
  assert.deepEqual(swap(story, 'Marchand', 'Simonhand'), ['Simonhand ferme', 'Chez Simonhand, le marchand de vin range la marchandise.', 'SIMONHAND ! Jean-Marchand et Simonhand-t-il, « Simonhand » et l’Simonhand.']);
  // Tout ce que la recherche trouve, chacun avec la majuscule qu'il avait
  assert.equal(swap(story, 'Marchand', 'Vendeur', () => true)[1], 'Chez Vendeur, le vendeur de vin range la vendeurise.');
  // Sans majuscule, les deux conviennent, et le début d'une phrase garde la sienne
  const calm = doc(p(t('Vendeur ? Un vendeur, des vendeurs. Vendeur-né.')));
  assert.deepEqual(words(calm, 'vendeur'), ['Vendeur', 'vendeur', '(vendeurs)', '(Vendeur-né)']);
  assert.deepEqual(swap(calm, 'vendeur', 'libraire'), ['Libraire ? Un libraire, des vendeurs. Vendeur-né.']);
  assert.deepEqual(swap(doc(p(t('paris, Paris'))), 'paris', 'Lyon'), ['Lyon, Lyon'], 'la majuscule qu\'on donne reste');
  // « dit-il » contient le mot « dit »
  assert.deepEqual(words(doc(p(t('Il dit. Dit-il, dit-on, a-t-il dit ? Un dit-lettre ; redit ; midit.'))), 'dit'), ['dit', 'Dit-il', 'dit-on', 'dit', '(dit-lettre)', '(redit)', '(midit)']);
  // Les signes du clavier trouvent ceux de l'éditeur
  const signs = doc(p(t('L’auteur d’Artagnan\u00A0? Oui\u202F: (a+b)*c.')));
  assert.deepEqual(words(signs, 'd\'Artagnan ?'), ['d’Artagnan\u00A0?']);
  assert.deepEqual(words(signs, 'Oui :'), ['Oui\u202F:']);
  assert.deepEqual(swap(signs, '(a+b)*c', '$1 & $$'), ['L’auteur d’Artagnan\u00A0? Oui\u202F: $1 & $$.'], 'ce qu\'on tape reste ce qu\'on a tapé');
  // Une note se lit et se remplace, sans que son texte se mêle à la phrase ; une mise en forme reste
  const rich = doc(p(t('Voir '), t('Marchand', 'strong'), note(t('Marchand père.')), t(' et Marchand fils.')));
  assert.deepEqual(R.passages(rich, 'Marchand').map(x => [x.at, x.before, x.after]), [['', 'Voir ', ' et Marchand fils.'], ['note', '', ' père.'], ['', 'Voir Marchand et ', ' fils.']]);
  const after = R.swapIn(new Transform(rich), R.passages(rich, 'Marchand'), 'Marchand', 'Simonhand').doc;
  assert.deepEqual(says(after), ['Voir Simonhand<Simonhand père.> et Simonhand fils.']);
  assert.deepEqual(after.firstChild.child(1).marks.map(m => m.type.name), ['strong']);
  // Le texte d'une citation et une entrée de la bibliographie viennent de leur source : ils ne changent pas
  const bib = doc(p(t('Dupont le dit.')), schema.nodes.paragraph.create({ bib: true }, [t('Dupont, J. (2020).')]));
  assert.deepEqual(R.passages(bib, 'Dupont').map(x => x.fixed), [false, true]);
  // Supprimer un mot emporte une des deux espaces
  const drop = doc(p(t('Il est vraiment tard, vraiment. Vraiment ?')), p(t('Vraiment tard')));
  assert.deepEqual(swap(drop, 'vraiment', ''), ['Il est tard,. ?', 'tard']);
  // Les titres du plan
  const title = 'Le retour de Marchand, marchand';
  assert.equal(R.retitled(title, R.inTitle(title, 'Marchand').filter(x => x.exact), 'Marchand', 'Simonhand'), 'Le retour de Simonhand, marchand');
  assert.equal(R.retitled(title, R.inTitle(title, 'de Marchand'), 'de Marchand', ''), 'Le retour , marchand');
  // Ce que montre la liste
  const long = { before: 'Il avait descendu le rideau de fer de la petite boutique de ', is: 'Marchand', after: ', qui grinçait depuis des années sans que personne ne s\'en plaigne.' };
  assert.deepEqual(R.around(long), ['…fer de la petite boutique de ', 'Marchand', ', qui grinçait depuis des années sans que…']);
  assert.deepEqual(R.around({ before: 'Chez ', is: 'Marchand', after: '.' }), ['Chez ', 'Marchand', '.']);
}
console.log('remplacer.js : rechercher, remplacer OK');

// ── Les vieux iPhone : avant iOS 16.4, Safari refuse de lire un fichier qui contient un regard en arrière, et le site ne démarre pas ──
{
  const { readdirSync, readFileSync } = await import('node:fs');
  const root = new URL('../', import.meta.url);
  const all = dir => readdirSync(new URL(dir, root), { withFileTypes: true })
    .flatMap(f => (f.isDirectory() ? all(`${dir}${f.name}/`) : [`${dir}${f.name}`]));
  const files = [...readdirSync(root).filter(f => /\.(js|html)$/.test(f)), ...all('vendor/').filter(f => /\.m?js$/.test(f))];
  assert.ok(files.length > 50, 'tous les fichiers du site sont lus');
  assert.deepEqual(files.filter(f => /\(\?<[=!]/.test(readFileSync(new URL(f, root), 'utf8'))), []);
  const { sentences } = await import('../prints.js');
  assert.equal(sentences('Un premier point. Un deuxième\u00A0! Un troisième ; un quatrième : un cinquième… Un sixième').length, 6);
}
console.log('Vieux iPhone : rien que Safari ne sache lire OK');

// ── Le site démarre ; les parties d'un document relié, la mise en forme des citations et la liaison avec Zotero ont leurs fichiers ──
await import('./demarre.test.mjs');
await import('./parties.test.mjs');
await import('./revient.test.mjs');
await import('./bib.test.mjs');
await import('./zotero.test.mjs');
await import('./sources.test.mjs');
await import('./relecture.test.mjs');
await import('./plagiat.test.mjs');
await import('./detecteur.test.mjs');
await import('./groupes.test.mjs');
await import('./groupes-ecran.test.mjs');
await import('./partage.test.mjs');
await import('./stylo.test.mjs');
await import('./fusion.test.mjs');
await import('./trace.test.mjs');
