/* ============================================================
   PARTAGE — un projet de groupe, vu d'un appareil : ce que l'écran montre, ce que le groupe sait, et le chemin de l'un à l'autre

   Pour chaque groupe dont la personne fait partie, on suit deux documents (commun.js) :
     • celui du groupe, commun à tous (la forme est dans groupes.js) ;
     • le sien, privé : sa place, et ce qui dans ce projet n'est qu'à elle (son journal, son objectif du jour…).
   Ouvert, le groupe se lit et se modifie comme un projet ordinaire : app.js travaille sur « state ». Ici, on tient trois choses :
       base   le dernier document reçu, avec ce qu'on vient d'envoyer
       last   ce que l'écran a de commun, tel qu'on l'a montré ou envoyé la dernière fois
       held   un document arrivé pendant une saisie : il attend que la main se lève
   À l'arrivée d'un document, ses changements se fondent avec ceux d'ici (merge) ; à l'enregistrement, seul ce qui a changé ici part
   (changes). Rien n'est jamais remplacé en bloc : deux personnes peuvent travailler au même moment, et l'une d'elles hors connexion.

   Aucun accès à la page : ctx, donné par app.js, dit quel état est à l'écran et prévient quand il faut redessiner.
============================================================ */
import { VERSION, cleanShared, teamFrom, toShared, fromShared, changes, applied, fold, merge, revert, same, inviteOf, cardOf, newsOf, ownSteps, cutsOf, sameName, placesOf, hasPlan } from './groupes.js';

/** Ce qui, dans un projet de groupe, n'est qu'à la personne : rangé dans son document privé. */
const OWN = ['dailyGoal', 'meetWeeks', 'rework', 'cuts', 'journal', 'syncLog', 'report', 'milestones'];
const TABLES = ['rework', 'cuts', 'journal', 'shut'];       // une ligne par jour : deux appareils de la même personne n'écrasent pas leurs journées
const SOON = 20000, REST = 600000;                          // la copie de ma dernière visite s'écrit seule vingt secondes après un geste, au plus une fois toutes les dix minutes
const SILENT = 10000;                                       // sans réponse d'ici là, le groupe ne répond pas
const PLAN = ['p', 'days', 'docFiles', 'docIgnore', 'w', 'x'];   // ce qui ne vaut que pour un plan : posé en même temps qu'un autre, tout cela tombe avec lui
const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
const plain = v => JSON.parse(JSON.stringify(v === undefined ? null : v));

/** Un identifiant de groupe : « g » et dix-neuf signes. Ceux des projets commencent par une date et sont plus courts. */
export const isGroupId = id => typeof id === 'string' && /^g[a-z0-9]{19}$/.test(id);

function ownOf(state) {
  const out = {};
  for (const k of OWN) if (state[k] !== undefined) out[k] = plain(state[k]);
  out.shut = Object.fromEntries(state.chapters.filter(c => c.expanded === false).map(c => [c.id, true]));
  return out;
}
/** Les pages que ces envois ajoutent, partie par partie, en plus de celles de to. */
function pagesIn(ops, to = {}) {
  const out = { ...to };
  for (const { path: [at, id, k], op, v } of ops) if (op === 'inc' && at === 'p' && k === 'writtenPages') out[id] = Math.round(((out[id] || 0) + v) * 10) / 10;
  return out;
}
/** Ce qui a changé dans le document privé, champ par champ. */
function ownChanges(was, now) {
  const ops = [];
  for (const k of Object.keys(now)) {
    if (same(was[k], now[k])) continue;
    if (!TABLES.includes(k) || !isObj(was[k])) { ops.push({ path: [k], op: 'set', v: now[k] }); continue; }
    for (const d of new Set([...Object.keys(was[k]), ...Object.keys(now[k])])) {
      if (now[k][d] === undefined) ops.push({ path: [k, d], op: 'del' });
      else if (!same(was[k][d], now[k][d])) ops.push({ path: [k, d], op: 'set', v: now[k][d] });
    }
  }
  return ops;
}

/**
 * ctx : open(id) l'état à l'écran si ce groupe est ouvert, sinon null ; busy() une saisie est en cours ; today() ;
 *       changed(id, first, own) à redessiner (first : première lecture ; own : mon document privé, s'il a changé ailleurs) ;
 *       list() les écrits de groupe sont ouverts ; hushed(id) le groupe se tait, ou répond de nouveau (partage.hushed) ;
 *       lost(id, why, flat) on ne lit plus ce groupe : flat, la dernière copie, ou null ('gone', 'removed' : à la personne de dire si elle
 *       la garde, puis partage.end) ; refused(id, why) la base n'a pas voulu d'un changement ('plan' : quelqu'un d'autre a posé le premier
 *       plan, le mien s'est effacé) ; both(id, partie ou tâche, places) quelqu'un d'autre a pris en même temps ce que je viens de prendre ;
 *       get(clé), set(clé, texte) ce que garde l'appareil.
 */
export function createPartage({ commun, ctx, later = (fn, ms) => setTimeout(fn, ms), clock = () => Date.now() }) {
  const all = new Map();
  let stopMine = null;
  let listed = false;                  // la liste de mes groupes est connue du serveur
  let ready = null;                    // true, false (règles pas posées), null : on ne sait pas encore
  let marks = [];
  let waiting = [];
  const over = new Map();              // les groupes qui n'existent plus pour moi, et depuis quand j'y étais : on ne les rouvre pas
  const get = k => (ctx.get ? ctx.get(k) : null);
  const put = (k, v) => { if (ctx.set) ctx.set(k, v); };
  const kept = (k, none) => { try { return JSON.parse(get(k)) || none; } catch { return none; } };

  /** Ce que l'écran a de commun, en copie : l'application modifie son état sur place, ce qu'on garde ici ne doit pas bouger avec lui. */
  const sharedOf = (s, st) => plain(toShared(st, s.me, s.last, ctx.today()));

  const has = id => all.has(id) && !!all.get(id).last;
  const ids = () => [...all.values()].filter(s => s.last).sort((a, b) => ((a.own.at || '') < (b.own.at || '') ? -1 : 1)).map(s => s.id);
  const team = id => (all.has(id) ? all.get(id).team : null);

  /* ---- Suivre ---- */
  function start() {
    stop();
    commun.probe().then(ok => { ready = ok; if (ok) ctx.list(); }, () => {});
    try {
      stopMine = commun.watchMine((list, meta) => {
        const here = new Set(list.map(x => x.id));
        for (const { id, own } of list) {
          if (over.has(id) && over.get(id) === own.at) continue;       // revenir par le lien, c'est y entrer de nouveau : la date change
          const s = all.get(id);
          if (!s || s.me !== own.p) { if (s) s.stop(); listen(id, own); } else mineCame(s, own);
        }
        for (const s of [...all.values()]) if (!here.has(s.id) && !meta.cache) drop(s.id);
        if (!meta.cache) { listed = true; for (const s of all.values()) if (visit(s)) ctx.changed(s.id, false); }
        settle();
      }, why => { listed = true; settle(); if (why !== 'denied') console.warn('Groupes :', why); });
    } catch (e) { listed = true; settle(); }
  }
  function stop() {
    if (stopMine) stopMine();
    stopMine = null;
    for (const s of all.values()) s.stop();
    all.clear();
    over.clear();
    marks = [];
    listed = false;
    settle(true);
  }
  function listen(id, own) {
    const s = { id, me: own.p, own, team: null, base: null, last: null, held: null, news: [], due: [], whole: false, from: 0, kept: 0, inv: '', stop: () => {}, why: '', mute: '', heard: false, turn: 0, aside: asideOf(id), wrote: wroteOf(id), took: new Set() };
    all.set(id, s);
    hear(s);
  }
  /**
   * Demande le groupe à la base, et le suit. Ce que l'écran montre déjà reste là (la copie que garde l'appareil, le plus souvent). Sans réponse
   * au bout de dix secondes, ou refusé plusieurs fois de suite, on le dit (hush). n : combien de fois la base vient de refuser.
   */
  function hear(s, n = 0) {
    s.stop();
    const turn = ++s.turn;
    const still = () => all.get(s.id) === s && s.turn === turn;
    later(() => { if (still() && !s.heard) hush(s, 'offline'); }, SILENT);
    s.stop = commun.watch(s.id, s.me, {
      data: (raw, meta) => {
        s.cache = meta.cache;
        if (!meta.cache) { n = 0; s.why = ''; spoke(s); }
        took(s, meta.wait ? raw : once(s, raw));
      },
      lost: why => {
        s.why = why;
        if (why === 'gone' || why === 'removed') { ended(s, why); return; }
        s.heard = false;
        if (why === 'denied' && n < 4) later(() => { if (still()) hear(s, n + 1); }, 1500 * 3 ** n);
        if (why !== 'denied' || n >= 2) hush(s, why);           // un refus passager ne se dit pas
      },
    });
  }
  const heardKey = id => `jdb_groupe_lu_${id}`;
  /** Le groupe répond. L'appareil note quand : c'est la date de la copie qu'il montrera le jour où il ne répondra pas. */
  function spoke(s) {
    s.heard = true;
    put(heardKey(s.id), String(Date.now()));
    if (s.mute) { s.mute = ''; ctx.hushed(s.id); }
  }
  /** Il ne répond pas. L'écran garde sa copie et le dit ; sans copie, il n'y a rien à montrer. Dit une fois, puis à chaque « Réessayer ». */
  function hush(s, why) {
    const told = s.mute && s.mute !== 'again';
    s.mute = why;
    if (told) return;
    if (s.last) ctx.hushed(s.id); else ctx.lost(s.id, why, null);
  }
  /** « Réessayer » : on redemande, sans rien lâcher de ce qui est à l'écran. */
  function retry(id) {
    const s = all.get(id);
    if (!s) return;
    s.heard = false;
    if (s.mute) { s.mute = 'again'; if (s.last) ctx.hushed(id); }
    hear(s);
  }
  /** Ce que l'appareil gardait de ce groupe. */
  const forget = id => { for (const k of [logKey(id), heardKey(id), asideKey(id), wroteKey(id)]) put(k, ''); };
  /**
   * Le groupe s'est effacé, ou ma place a été libérée. La dernière copie est mise à l'abri dans mon compte, et rien n'est clos tant que la
   * personne n'a pas dit si elle la garde (end) : page fermée avant, la question reviendra. Jamais ouvert sur cet appareil, il en reste la
   * copie de ma dernière visite.
   */
  function ended(s, why) {
    const c = isObj(s.own.copy) ? s.own.copy : null;
    if (s.last) commun.sendOwn(s.id, [{ path: ['copy'], op: 'set', v: { d: ctx.today(), s: plain(s.last), k: { ...s.team.here } } }]).catch(() => {});
    else if (c) { s.last = cleanShared(c.s); s.team = teamFrom({ k: c.k }, s.id); }
    const flat = s.last ? raw(s.id, {}) : null;
    all.delete(s.id);
    over.set(s.id, s.own.at);
    settle();
    ctx.lost(s.id, why, flat);
  }
  function end(id, why) {
    forget(id);
    commun.sendOwn(id, [{ path: ['off'], op: 'set', v: why }]).catch(() => {});
  }
  function drop(id) {
    const s = all.get(id);
    if (!s) return;
    s.stop();
    all.delete(id);
    forget(id);
    ctx.lost(id, 'left', null);
  }

  /** Un document arrive. À l'écran et en pleine saisie, il attend (flush). */
  function took(s, doc) {
    const st = ctx.open(s.id);
    if (s.counting || (st && s.base && ctx.busy())) { s.held = doc; return; }
    s.held = null;
    const raw = late(s, doc);
    const first = !s.base;
    const mine = st && !first ? sharedOf(s, st) : s.last;
    if (st && !first) for (const m of marks) if (!m.after && m.group === s.id) { if (m.hot) m.after = mine; else m.before = merge(s.base, m.before, raw); }   // ce qui arrive n'est pas mon geste
    const next = first ? cleanShared(raw) : merge(s.base, mine, raw);
    const crew = teamFrom(raw, s.id);
    const still = !first && same(next, mine) && same(crew, s.team);
    const wait = asked(s);
    s.base = raw;
    s.last = next;
    s.team = crew;
    const twice = first ? [] : doubled(s, mine, next);
    const news = visit(s);
    if (!first) ask(s, cutsOf(mine, next, s.me, s.wrote), wait);
    if (!still || news) ctx.changed(s.id, first);
    for (const [x, who] of twice) ctx.both(s.id, x, who);
    settle();
  }
  /** Ce que je viens de prendre (s.took), et que quelqu'un d'autre a pris aussi : [[partie ou tâche, places]]. Dit une fois. */
  function doubled(s, was, now) {
    const on = (x, id) => Object.keys((x.p[id] || x.t[id] || {}).who || {});
    const out = [...s.took].filter(id => on(now, id).includes(s.me)).map(id => [id, on(now, id).filter(u => u !== s.me && !on(was, id).includes(u))]).filter(x => x[1].length);
    for (const [id] of out) s.took.delete(id);
    return out;
  }
  function flush() {
    for (const s of [...all.values()]) {
      if (s.from && clock() - s.from >= SOON && clock() - s.kept >= REST) { s.kept = clock(); keepMine(s); }
      if (!(s.held || s.mine) || ctx.busy()) continue;
      if (s.mine) { const own = s.mine; s.mine = null; mineCame(s, own); }
      if (s.held && !s.counting) took(s, s.held);
    }
  }

  /** Mon document privé, changé ailleurs (mon autre appareil). Il attend, lui aussi, la fin d'une saisie. */
  function mineCame(s, own) {
    if (same(own, s.own)) return;
    if (ctx.open(s.id) && ctx.busy()) { s.mine = own; return; }
    const [was, had] = [s.own, asked(s)];
    s.own = own;
    // La copie de ma dernière visite : mes gestes d'ici qui n'y sont pas encore écrits s'y ajoutent, sauf si l'autre appareil vient d'en prendre une plus récente
    if (s.whole) s.own = { ...own, copy: was.copy };
    else if (s.from && isObj(own.copy) && (own.copy.t || 0) <= s.from) s.own = applied(own, s.due);
    else { s.due = []; s.from = 0; }
    const keys = [...OWN, 'shut'];
    if (s.last && (keys.some(k => !same(was[k], own[k])) || !same(had, asked(s)))) ctx.changed(s.id, false, own);
  }

  /** Attendre qu'un groupe soit lisible : celui-là ou, sans le nommer, n'importe lequel. Rend son identifiant, '' s'il n'y en a pas ou s'il ne vient pas. */
  const found = id => (id ? (has(id) ? id : '') : ids()[0] || '');
  function settled(id = '', ms = 7000, coming = false) {
    if (found(id)) return Promise.resolve(found(id));
    return new Promise(done => {
      const w = { id, coming, done: v => { waiting = waiting.filter(x => x !== w); done(v); } };
      waiting.push(w);
      later(() => w.done(found(id)), ms);
      settle();
    });
  }
  function settle(over = false) {
    for (const w of [...waiting]) if (over || found(w.id) || (!w.coming && listed && (w.id ? !all.has(w.id) : !all.size))) w.done(found(w.id));
  }
  /** Le même, pour un groupe que je viens de créer ou de rejoindre : qu'il ne soit pas encore dans ma liste ne veut pas dire qu'il n'existe pas. */
  const arrival = id => settled(id, 60000, true);

  /**
   * Le groupe tel que le serveur l'a en ce moment, à l'écran aussitôt : avant de compter sur ses pages (l'éditeur). Vrai ; 'busy', une saisie est en
   * cours et il attend ; faux, pas de réponse.
   */
  async function sure(id) {
    const s = all.get(id);
    if (!s || !s.base) return false;
    let got;
    try { got = await commun.sure(id); } catch { return false; }
    if (!got || all.get(id) !== s) return false;
    s.cache = false;
    spoke(s);
    took(s, got.wait ? got.raw : once(s, got.raw));
    if (s.why) { s.why = ''; hear(s); }       // un refus avait arrêté l'écoute : elle reprend
    return s.held ? 'busy' : true;
  }

  /* ---- Lire ---- */
  /** Les données d'un groupe, réunies avec celles de la personne : ce que normalizeState lit comme un projet ordinaire. */
  function raw(id, common) {
    const s = all.get(id);
    const { shut } = s.own;
    const own = Object.fromEntries(OWN.filter(k => s.own[k] !== undefined).map(k => [k, s.own[k]]));
    const st = { chapters: Object.keys(shut || {}).map(c => ({ id: c, expanded: false })), writer: common.writer };
    return { ...common, ...own, ...shown(s, st) };
  }
  const shown = (s, st) => { const x = fromShared(plain(s.last), st, s.me); return { ...x, group: { ...x.group, ...s.team } }; };
  /** Le même, quand il est à l'écran : ce qui n'est qu'à la personne ne bouge pas. own : son document privé, s'il vient de changer ailleurs. */
  const live = (id, state, flat, own = null) => ({ ...flat, ...(own ? Object.fromEntries(OWN.filter(k => own[k] !== undefined).map(k => [k, own[k]])) : {}), ...shown(all.get(id), state) });

  /* ---- Enregistrer ---- */
  /** Envoie ce qui a changé ici. Renvoie faux si rien n'est parti. */
  function save(id) {
    const s = all.get(id);
    const st = ctx.open(id);
    if (!s || !st || !s.base) return false;
    const own = ownOf(st);
    const mineOps = ownChanges(s.own, own);
    if (mineOps.length) s.own = { ...s.own, ...own };
    s.last = sharedOf(s, st);
    if (s.counting) s.again = true;
    const sent = s.counting || sendOut(s);
    if (mineOps.length) keepMine(s, mineOps);
    return sent || mineOps.length > 0;
  }
  /** Ce qui change dans mon document, et avec lui ce que la copie de ma dernière visite n'a pas encore. */
  function keepMine(s, ops = []) {
    const list = [...ops, ...(s.whole ? [{ path: ['copy'], op: 'set', v: s.own.copy }] : s.due)];
    s.whole = false;
    s.due = [];
    s.from = 0;
    if (list.length) commun.sendOwn(s.id, list).catch(e => { if (e.why !== 'offline' && e.why !== 'gone') console.error('Groupe, partie privée :', e); });       // gone : je viens de quitter le groupe
  }
  /** La page passe à l'arrière-plan, ou se ferme : ce que j'ai fait n'attend plus, et le lien montre le plan de maintenant. */
  const away = () => { for (const s of all.values()) { if (s.from) keepMine(s); if (s.timer) sayOut(s); } };
  /** Ce que l'écran a de plus que le groupe s'en va, ou attend sur l'appareil (aside). */
  function sendOut(s) {
    const list = changes(s.base, s.last);
    if (!list.length) return false;
    const first = !hasPlan(s.base) && hasPlan(s.last);
    noteHere(s, list);
    for (const { path: [at, id, k, u], op } of list) if ((at === 'p' || at === 't') && k === 'who' && u === s.me) { if (op === 'set') s.took.add(id); else s.took.delete(id); }
    const ops = marked(s.id, list);
    s.base = applied(s.base, ops);
    knew(s, ops);
    if (newer(s)) { aside(s, [...s.aside, { ops }]); ctx.refused(s.id, 'newer'); return false; }
    if (first) { aside(s, [...s.aside, { ops, first }]); pose(s); }
    else if (s.aside.some(x => x.first)) aside(s, [...s.aside, { ops }]);
    else commun.send(s.id, ops).catch(e => failed(s, ops, e));
    keepOut(s);
    return true;
  }
  /**
   * Le premier plan d'un groupe. Deux personnes en posent parfois un au même moment : ils ne s'additionnent pas, le premier arrivé reste. Le
   * mien attend sur l'appareil, avec ce qui se note dessus, que le document du groupe revienne avec un plan : le mien ou l'autre (late). Sans
   * réseau, on recommence quand le groupe répond.
   */
  async function pose(s) {
    const mine = s.aside.find(x => x.first);
    if (!mine || s.posing) return;
    s.posing = true;
    let why = '';
    try { await commun.pose(s.id, mine.ops); } catch (e) {
      why = e.why || 'error';
      if (!['offline', 'gone'].includes(why)) { aside(s, s.aside.filter(x => x !== mine)); failed(s, mine.ops, e, false); }
    }
    s.posing = false;
    if (why === 'offline' && !s.cache) later(() => { if (all.get(s.id) === s) pose(s); }, 3000);        // le réseau est là, la base a tardé
  }
  /*
   * Un envoi dont la réponse s'est perdue (le réseau coupé à cet instant, le téléphone que l'on range) repart au retour du réseau, et la
   * base ajoute alors une seconde fois ce qu'il ajoutait : des pages que personne n'a écrites. Chaque envoi qui ajoute quelque chose met
   * donc du même coup un 1 à une case à lui (x, dans le document du groupe). Une case qui dit 2 : cet envoi a compté deux fois ; on
   * l'en retire, avant de rien montrer. L'appareil se souvient des envois qu'il n'a pas encore vérifiés : [la case, ce qui s'ajoutait].
   */
  const logKey = id => `jdb_envois_${id}`;
  const logOf = id => { const l = kept(logKey(id), []); return Array.isArray(l) ? l.filter(e => Array.isArray(e) && Array.isArray(e[1])) : []; };
  /** Les changements à envoyer, avec leur case s'ils ajoutent quelque chose. Les cases vérifiées (ou trop vieilles) s'effacent au passage. */
  function marked(id, ops) {
    const adds = ops.filter(o => o.op === 'inc');
    if (!adds.length) return ops;
    const box = Math.random().toString(36).slice(2, 10);
    const log = logOf(id);
    const left = log.filter(([, list]) => list.length).slice(-60);
    const text = JSON.stringify([...left, [box, adds]]);
    put(logKey(id), text);
    if (get(logKey(id)) !== text) return ops;           // rien ne se garde sur cet appareil : une case que personne ne relirait ne sert à rien
    return [...ops, ...log.filter(e => !left.includes(e)).map(([k]) => ({ path: ['x', k], op: 'del' })), { path: ['x', box], op: 'inc', v: 1 }];
  }
  /** Le document reçu, une fois que plus rien d'ici n'attend sa réponse : sans ce que la base a compté deux fois. */
  function once(s, raw) {
    const x = isObj(raw.x) ? raw.x : {};
    const log = logOf(s.id);
    const here = log.filter(([k, adds]) => x[k] > 0 && adds.length);
    if (!here.length) return raw;
    const back = {};
    for (const [k, adds] of here) for (const { path, v } of adds) { const at = JSON.stringify(path); back[at] = (back[at] || 0) - v * (x[k] - 1); }
    put(logKey(s.id), JSON.stringify(log.map(e => (here.includes(e) ? [e[0], []] : e))));        // vérifiés : on n'y reviendra pas
    const ops = marked(s.id, Object.keys(back).map(at => ({ path: JSON.parse(at), op: 'inc', v: Math.round(back[at] * 100) / 100 })).filter(o => o.v));
    if (!ops.length) return raw;
    commun.send(s.id, ops).catch(e => failed(s, ops, e));
    return applied(raw, ops);
  }
  /*
   * Ce qui ne peut pas entrer pour l'instant (le groupe refuse aussi d'être lu, il a une forme que ce site ne connaît pas encore, ou c'est
   * son premier plan) ne se perd pas : l'appareil le garde, l'écran le montre, et cela part à la première réponse du groupe.
   * s.aside : [{ ops, first }], first : le premier plan.
   */
  const asideKey = id => `jdb_groupe_attente_${id}`;
  const asideOf = id => { const l = kept(asideKey(id), []); return Array.isArray(l) ? l.filter(x => isObj(x) && Array.isArray(x.ops)) : []; };
  const aside = (s, list) => { s.aside = list; put(asideKey(s.id), list.length ? JSON.stringify(list) : ''); };
  const newer = s => !!s.team && s.team.v > VERSION;
  function late(s, raw) {
    let list = s.aside;
    const show = () => applied(raw, list.flatMap(x => x.ops));
    if (!list.length || s.cache || teamFrom(raw, s.id).v > VERSION) return show();
    const mine = list.find(x => x.first);
    if (mine) {
      const here = mine.ops.some(o => o.path[0] === 'p' && isObj(raw.p) && raw.p[o.path[1]]);
      if (!here && !hasPlan(raw)) { pose(s); return show(); }
      // Le mien y est : la suite part. Quelqu'un d'autre en a posé un : le mien s'efface, et l'on garde ce qui ne tenait pas à lui
      list = here ? list.filter(x => x !== mine) : list.map(x => ({ ops: x.ops.filter(o => !PLAN.includes(o.path[0])) })).filter(x => x.ops.length);
      if (!here) { ctx.refused(s.id, 'plan'); retake(s, 0); }
    }
    aside(s, []);
    for (const { ops } of list) commun.send(s.id, ops).catch(e => failed(s, ops, e));
    return show();
  }
  /** La base n'a pas voulu d'un changement. Un refus passager ne doit rien faire perdre : on le renvoie une fois, un peu plus tard ; ensuite, on le dit. */
  function failed(s, ops, e, again = true) {
    if (e.why === 'denied' && s.why === 'denied' && all.get(s.id) === s) { aside(s, [...s.aside, { ops }]); return; }
    if (e.why === 'denied' && again) {
      later(() => { if (all.get(s.id) === s) commun.send(s.id, ops).catch(x => failed(s, ops, x, false)); }, 2500);
      return;
    }
    if (all.get(s.id) !== s) return;          // on a quitté ce groupe entre-temps : c'est la raison du refus
    console.error('Groupe :', e);
    if (e.why === 'offline') return;
    ctx.refused(s.id, e.why);
    retake(s, 5000);
  }
  /** Ce que le groupe n'a pas pris ne reste pas dans la copie de ma dernière visite : elle se refait d'après lui. */
  const retake = (s, ms) => later(() => { if (all.get(s.id) === s && s.own.copy) remember(s, 0); }, ms);
  /** D'autres changements que ceux de l'écran (ce que fait equipe.js sur un groupe qui n'est pas ouvert). */
  function push(id, ops) {
    const s = all.get(id);
    s.base = applied(s.base, ops);
    knew(s, ops);
    return commun.send(id, ops);
  }

  /**
   * Une relecture du document commun, déjà à l'écran : elle ne compte que si personne d'autre ne l'a relu depuis qu'elle a commencé. was : ce
   * que le groupe savait de ce document au départ (seen) ; mk : la marque prise juste avant (mark). Appelé à la place de save. Rend 'ok',
   * ou bien 'other', 'offline'… : la lecture est alors déjà défaite, à l'écran aussi, sans toucher à ce qui s'est noté pendant qu'elle partait.
   * 'plan' : elle aurait donné son premier plan au groupe, et quelqu'un vient d'en poser un.
   */
  const seen = (id, key) => { const s = all.get(id); return s && s.base && s.base.docFiles ? plain(s.base.docFiles[key]) : null; };
  async function count(id, key, was, mk) {
    const s = all.get(id);
    const mine = sharedOf(s, ctx.open(id));
    const ops = changes(s.base, mine);
    if (!ops.length) return 'ok';
    for (const x of marks) if (!x.after && x.group === id) x.after = mine;      // « Annuler » ne défera que cette lecture, pas ce qui se note ensuite
    s.last = mine;                     // on peut changer de projet et revenir avant la réponse : l'écran repartira d'ici
    s.counting = true;                 // ce qui arrive ou part pendant ce temps attend : on ne sait pas encore si cette lecture en fait partie
    let out = 'newer';
    if (!newer(s)) try { out = await commun.count(id, key, was, ops, !hasPlan(s.base)); } catch (e) { out = e.why || 'error'; }
    if (all.get(id) !== s) return out;
    s.counting = false;
    if (out === 'ok') {
      s.base = applied(s.base, ops);
      knew(s, ops);
      if (s.held && same((s.held.docFiles || {})[key] || null, was || null)) s.held = null;        // arrivé juste avant elle : le document qui la contient suit
    } else {
      const st = ctx.open(id);
      marks = marks.filter(x => x !== mk);
      s.last = revert(mk.before, mine, st ? sharedOf(s, st) : s.last, s.me, ctx.today()).shared;
      ctx.changed(id, false);
    }
    if (s.again) { s.again = false; if (ctx.open(id)) save(id); else sendOut(s); }
    flush();
    return out;
  }

  /* ---- « Annuler » : mon geste, et lui seul ---- */
  /** À prendre juste avant un geste. L'état d'après se note tout seul, au premier enregistrement qui suit (touched). */
  function mark(id, flat) {
    const s = all.get(id);
    const m = { group: id, before: sharedOf(s, ctx.open(id)), flat, after: null };
    marks = [...marks.filter(x => !x.after), m].slice(-6);
    return m;
  }
  function touched(id) {
    const open = marks.filter(m => !m.after && m.group === id);
    if (!open.length) return;
    for (const m of open) m.hot = true;
    Promise.resolve().then(() => {
      const st = ctx.open(id);
      const s = all.get(id);
      if (!st || !s) return;
      const now = sharedOf(s, st);
      for (const m of open) if (!m.after) m.after = now;
    });
  }
  /** Défait le geste. Rend { flat, kept } : l'état à relire, et le nombre de choses que quelqu'un d'autre a changées depuis. */
  function undo(m) {
    const s = all.get(m.group);
    const st = ctx.open(m.group);
    if (!s || !st) return null;
    const now = sharedOf(s, st);
    const { shared, kept } = revert(m.before, m.after || now, now, s.me, ctx.today());
    s.last = shared;
    ask(s, cutsOf(now, shared, s.me, s.wrote), []);      // « La remettre », défait : on est de nouveau devant la question
    return { flat: live(m.group, st, JSON.parse(m.flat)), kept: kept.length };
  }

  /* ---- Ce qui se fait de temps en temps, sans qu'on le demande ---- */
  /**
   * Première réponse du serveur, pour le groupe et pour mon document (la copie gardée par l'appareil date peut-être d'hier) : ce que les autres
   * ont fait depuis ma dernière visite. Une copie par jour, dans mon document, dit d'où l'on part : { d: le jour, s: ce qui est commun, k: les
   * places reliées à un compte, t: l'instant, q: les questions qui attendent (ask) }. Rend vrai s'il y a du neuf.
   */
  function visit(s) {
    if (s.seen || s.cache || s.held || !listed || !s.base) return false;
    s.seen = true;
    const c = isObj(s.own.copy) ? s.own.copy : null;
    const today = ctx.today();
    let cuts = [];
    if (c) {
      const [was, now] = [c.s, s.base].map(cleanShared);
      for (const id of asked(s).flatMap(x => x.ids)) if (was.p[id] && now.p[id]) was.p[id].gone = now.p[id].gone;     // déjà demandé : ni question, ni nouvelle
      cuts = cutsOf(was, now, s.me, s.wrote);
      s.news = newsOf(was, now, s.me, today, [c.k || {}, s.team.here], cuts.flatMap(x => x.ids));
    }
    s.since = c ? c.d : '';
    if (!c || c.d !== today) remember(s, 4000);
    ask(s, cuts, Object.values(questions(s)));
    return s.news.length > 0 || asked(s).length > 0;
  }
  /** Là où j'en suis de ce que font les autres. */
  function remember(s, ms) {
    const now = s.held ? applied(s.held, s.aside.flatMap(x => x.ops)) : s.base;
    const q = asked(s);
    s.own = { ...s.own, copy: { d: ctx.today(), s: plain(cleanShared(now)), k: { ...s.team.here }, t: clock(), ...(q.length ? { q: Object.fromEntries(q.map(x => [x.id, x])) } : {}) } };
    s.whole = true;
    later(() => { if (all.get(s.id) === s && s.whole) keepMine(s); }, ms);
  }
  /**
   * Des changements d'ici viennent de partir vers le groupe : ils n'ont rien de nouveau pour moi, et ma copie les prend. Elle ne s'écrit pas à
   * chaque geste, mais avec mes autres changements s'il y en a, sinon un peu plus tard (flush), ou quand la page passe à l'arrière-plan
   * (away). Champ par champ : ce que j'ai fait sur un autre de mes appareils y reste.
   */
  function knew(s, ops) {
    if (isObj(s.own.copy)) learn(s, plain(ownSteps(s.own.copy, ops, s.base)));
  }
  function learn(s, steps) {
    s.own = applied(s.own, steps);
    if (!s.from) s.from = clock();
    if (!s.whole) fold(s.due, steps);
  }
  /**
   * Quelqu'un a retiré du plan une partie qui me concerne (cutsOf) : la remettre, ou la laisser partir ? La question tient jusqu'à la réponse,
   * même page fermée, et sur mes autres appareils : elle est dans la copie de ma dernière visite (q : partie → cutsOf). Elle s'efface seule si
   * quelqu'un remet la partie : la copie l'a de nouveau, il n'y a rien à annoncer non plus. wait : celles qui attendaient jusqu'ici.
   */
  function ask(s, cuts, wait) {
    if (!isObj(s.own.copy)) return;
    const q = questions(s);
    const back = wait.filter(x => !(s.last.p[x.id] || {}).gone);
    const more = cuts.map(x => ({ ...x, noted: Math.max(x.noted, (q[x.id] || {}).noted || 0) })).filter(x => !same(x, q[x.id]));
    if (!back.length && !more.length) return;
    knew(s, back.flatMap(x => x.ids).filter(id => s.last.p[id] && !s.last.p[id].gone).map(id => ({ path: ['p', id, 'gone'], op: 'del' })));
    learn(s, [...back.map(x => ({ path: ['copy', 'q', x.id], op: 'del' })), ...more.map(x => ({ path: ['copy', 'q', x.id], op: 'set', v: x }))]);
    keepMine(s);
  }
  const questions = s => (isObj(s.own.copy) && isObj(s.own.copy.q) ? s.own.copy.q : {});
  /** Celles qui attendent une réponse : la partie manque au plan, et ce n'est pas de mon fait. */
  const asked = s => Object.values(questions(s)).filter(x => { const { gone } = (s.last && s.last.p[x.id]) || {}; return gone && gone.by !== s.me; });
  /** La réponse est donnée. Ce qui n'est pas remis, ma copie sait maintenant que le plan ne l'a plus. */
  function answered(s) {
    const left = asked(s).flatMap(x => x.ids).filter(id => (s.last.p[id] || {}).gone);
    knew(s, left.map(id => ({ path: ['p', id, 'gone'], op: 'set', v: s.last.p[id].gone })));
    learn(s, [{ path: ['copy', 'q'], op: 'del' }]);
    keepMine(s);
  }
  /** Les pages notées d'ici, partie par partie. L'appareil seul s'en souvient : on ne compte personne, on sait seulement ce qui mérite d'être redemandé. */
  const wroteKey = id => `jdb_groupe_pages_${id}`;
  const wroteOf = id => { const w = kept(wroteKey(id), {}); return isObj(w) ? w : {}; };
  function noteHere(s, ops) {
    const now = pagesIn(ops, s.wrote);
    if (same(now, s.wrote)) return;
    s.wrote = now;
    put(wroteKey(s.id), JSON.stringify(now));
  }
  /** L'invitation montre toujours le plan d'aujourd'hui : refaite vingt secondes après un changement, s'il reste une place à prendre. */
  function keepOut(s) {
    if (s.timer) return;
    s.timer = later(() => { s.timer = null; if (all.get(s.id) === s) sayOut(s); }, 20000);
  }
  function sayOut(s, sure = false) {
    if (!s.last || !s.team) return Promise.resolve();
    const jobs = [];
    if (s.team.code && (sure || placesOf(s.last.m).some(u => !s.team.here[u]))) {
      const inv = inviteOf(s.last, s.team, ctx.today());
      const key = JSON.stringify(inv);
      if (key !== s.inv) { s.inv = key; jobs.push(commun.keepInvite(s.team.code, inv)); }
    }
    if (s.team.course) {
      const card = cardOf(asState(s), ctx.today());
      const key = JSON.stringify(card);
      if (key !== s.card && (sure || !s.cardAt || Date.now() - s.cardAt > 3600e3)) { s.card = key; s.cardAt = Date.now(); jobs.push(commun.keepCard(s.id, s.team.course, card)); }
    }
    return Promise.all(jobs);
  }
  const asState = s => { const x = shown(s, { chapters: [], writer: {} }); return { ...x, journal: {}, writingDays: [1, 2, 3, 4, 5], pauses: [] }; };

  return {
    start, stop, retry, end, flush, away, has, ids, team, knows: id => all.has(id), awaited: () => all.size > 0, raw, live, sure, save, push, seen, count, mark, touched, undo, settled, arrival,
    ready: () => ready, listed: () => listed,
    probe: () => commun.probe().then(ok => { if (ok !== null) ready = ok; return ok; }),
    me: id => (all.has(id) ? all.get(id).me : ''),
    /** Le groupe où je suis entré par ce code, même s'il en a changé depuis. */
    byCode: code => ids().find(id => all.get(id).own.c === code) || '',
    /** Ce groupe a une forme que ce site ne connaît pas encore : il se lit, il ne s'écrit pas. */
    newer: id => all.has(id) && newer(all.get(id)),
    /** Le groupe ne répond pas : { at, again }. at : quand il a répondu pour la dernière fois à cet appareil (0 : on ne sait pas) ; again : on vient de redemander. null s'il répond. */
    hushed: id => { const s = all.get(id); return s && s.mute ? { at: Number(get(heardKey(id))) || 0, again: s.mute === 'again' } : null; },
    news: id => (all.has(id) ? all.get(id).news : []),
    since: id => (all.has(id) ? all.get(id).since : ''),
    /** « Vu » : ces nouvelles ne reviendront pas, ici ni ailleurs. */
    quiet: id => { const s = all.get(id); if (s && s.last && s.team) { s.news = []; remember(s, 0); } },
    /** Les parties qui me concernent et que quelqu'un d'autre a retirées, tant que je n'ai pas répondu (cutsOf, dans groupes.js). */
    cuts: id => (all.has(id) ? asked(all.get(id)) : []),
    /** La réponse est donnée : la question ne reviendra pas. */
    answered: id => { const s = all.get(id); if (s && isObj(s.own.copy)) answered(s); },
    shared: id => (all.has(id) ? all.get(id).last : null),
    copy: id => (all.has(id) ? all.get(id).own.copy || null : null),
    tell: id => (all.has(id) ? sayOut(all.get(id), true) : Promise.resolve()),
    sameName,
  };
}
