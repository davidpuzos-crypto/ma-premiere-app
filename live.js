/* ============================================================
   EN DIRECT — un document en ligne suivi pendant qu'on écrit
   Un Google Doc partagé par lien se relit en texte brut en moins
   d'une seconde, sans compte ni serveur intermédiaire. Relu toutes
   les dix secondes pendant qu'on y écrit, il donne un suivi en
   direct : chaque relecture est comparée à la précédente, phrase
   par phrase (prints.js).

   Un « guet » (watch) accompagne chaque document lié. Il retient :
     • le texte de la dernière relecture, sous forme d'empreintes ;
     • la séance en cours : ce qui a été écrit, retravaillé et
       coupé depuis qu'on s'y est mis, et les moments d'écriture ;
     • ce qui n'est pas encore au journal (depuis la dernière
       relecture complète du document, celle qui compte les pages).
   Il décide aussi du rythme des relectures, et du moment où le
   document mérite d'être relu en entier.

   Logique pure : aucune requête ici (voir app.js, « Suivi en
   direct »). Testée dans tests/core.test.mjs.
============================================================ */
import { printer, comparePrints, printWords, restoredWords } from './prints.js';

export const LIVE = {
  FAST: 10000,            // on écrit, le Journal est à l'écran : une relecture toutes les dix secondes
  FAST_MAX: 30000,        // … toutes les trente secondes au plus pour un très long document (100 000 mots)
  WORDS_PER_SECOND: 3000, // un document de 60 000 mots est relu toutes les vingt secondes : le débit reste modeste
  HIDDEN: 20000,          // onglet en arrière-plan : toutes les vingt secondes au mieux
  CALM: 30000,            // plus rien depuis deux minutes
  SLOW: 60000,            // plus rien depuis dix minutes
  REST: 180000,           // pas de séance depuis un moment : un coup d'œil toutes les trois minutes
  FRESH: 30 * 60000,      // … et toutes les minutes pendant la demi-heure qui suit l'ouverture du Journal ou une séance
  HOT: 2 * 60000,
  WARM: 10 * 60000,
  END: 20 * 60000,        // vingt minutes sans changement : la séance est terminée
  ARMED: 10 * 60000,      // « je m'y mets » : dix minutes de relectures rapprochées en attendant les premiers mots
  SETTLE: 45000,          // texte stable depuis quarante-cinq secondes : on relit le document en entier (pages exactes)
  SYNC_MIN: 90000,        // jamais deux relectures complètes à moins d'une minute et demie l'une de l'autre
  SYNC_GAP: 5 * 60000,    // en écriture continue : une relecture complète toutes les cinq minutes
  SYNC_GAP_MAX: 30 * 60000,
  SYNC_MS_PER_BYTE: 0.072, // en arrière-plan, les relectures complètes ne dépassent pas 50 Mo par heure
  LEAD: 90000,            // un changement compte pour au plus une minute et demie d'écriture avant lui
  JOIN: 5 * 60000,        // deux moments d'écriture à moins de cinq minutes l'un de l'autre n'en font qu'un
  BACKOFF_MAX: 5 * 60000, // le service ne répond pas : on espace, jusqu'à cinq minutes
  DEEP: 5,                // hors suivi : à cinq phrases au moins, de chaque côté, de tout texte suivi
  SCOPE_MIN: 0.9,         // … et seulement si l'on retrouve dans le texte neuf dixièmes des mots suivis
};

const ZERO = () => ({ written: 0, reworked: 0, cut: 0 });
const pick = d => ({ written: d.written, reworked: d.reworked, cut: d.cut });
const dayNum = at => { const d = new Date(at); return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate(); };
/** Les mots qui attendent la prochaine relecture complète. */
const waiting = w => w.pending.written + w.pending.reworked + w.pending.cut;

/**
 * Ce que le texte est devenu entre deux lectures. Du texte coupé plus tôt dans la journée et remis en place
 * (« back ») n'est pas compté comme écrit. commit : la lecture d'arrivée devient un point d'étape (voir fold).
 */
function measure(w, base, cur, at, commit) {
  if (w.ledgerDay !== dayNum(at)) { w.ledger = new Map(); w.ledgerDay = dayNum(at); }
  const all = comparePrints(base, cur);
  const d = cur.scoped ? all.parts.get(1) || ZERO() : all;      // les parties suivies seulement, quand on sait les repérer
  const back = Math.min(d.written, restoredWords(w.ledger, base, cur, { commit }));
  return { written: d.written - back, reworked: d.reworked, cut: d.cut, back };
}

/**
 * Repère, dans une lecture du texte, ce qui est hors suivi (bibliographie, annexes, pages liminaires : les parties
 * décochées). Le texte brut ne dit pas où sont les chapitres ; on le sait par les phrases : celles des parties
 * suivies sont connues depuis la dernière relecture complète (w.tracked). Une phrase est tenue pour hors suivi
 * quand elle n'en fait pas partie et que, des deux côtés, les cinq phrases déjà là à cette relecture n'en font pas
 * partie non plus. Dans le doute, elle compte : mieux vaut un mot de trop pendant une minute qu'un compteur muet.
 */
function scopeReading(w, p) {
  if (!w.scoped) return p;
  const T = w.tracked.set;
  const old = w.syncedSet;
  const n = p.h.length;
  const K = LIVE.DEEP;
  const before = new Uint8Array(n);
  let run = K;                                  // avant le début du document : rien de suivi
  for (let j = 0; j < n; j++) {
    before[j] = run;
    if (T.has(p.h[j])) run = 0;
    else if (old.has(p.h[j]) && run < K) run++;
  }
  run = K;
  for (let j = n - 1; j >= 0; j--) {
    const tracked = T.has(p.h[j]);
    if (!tracked && before[j] >= K && run >= K) p.seg[j] = 0;
    if (tracked) run = 0;
    else if (old.has(p.h[j]) && run < K) run++;
  }
  p.scoped = true;
  return p;
}

/** Le repérage des parties suivies vaut-il pour le texte de la dernière relecture complète ? */
function rescope(w) {
  w.scoped = false;
  w.syncedSet = null;
  if (!w.tracked || !w.synced) return;
  const T = w.tracked.set;
  let found = 0;
  for (let i = 0; i < w.synced.h.length; i++) if (T.has(w.synced.h[i])) found += w.synced.w[i];
  if (found < LIVE.SCOPE_MIN * w.tracked.words) return;
  w.scoped = true;
  w.syncedSet = new Set(w.synced.h);
  w.scopedFor = w.synced;
}

/**
 * Les phrases des parties suivies, telles que la dernière relecture complète les a lues sur cet appareil :
 * { id, h, words } (empreintes et nombre de mots), ou null quand on ne les a pas.
 */
export function setTracked(w, tracked) {
  const id = tracked && tracked.h && tracked.words > 0 ? String(tracked.id || '') : null;
  if (id === (w.tracked ? w.tracked.id : null) && w.scopedFor === w.synced) return;
  w.tracked = id === null ? null : { id, set: new Set(tracked.h), words: tracked.words };
  w.scopedFor = w.synced;
  rescope(w);
}
/** Ajoute une mesure à un total (ce qui revient efface d'autant ce qui avait été compté comme coupé). */
const plus = (done, d) => ({ written: done.written + d.written, reworked: done.reworked + d.reworked, cut: Math.max(0, done.cut - d.back) + d.cut });

/**
 * Point d'étape : le texte actuel devient la référence de la séance. Les totaux de la séance sont ceux du journal,
 * relecture complète après relecture complète : ce qu'on écrit puis qu'on coupe plus tard reste écrit, et coupé.
 */
function fold(w, at, exact = null) {
  const s = w.session;
  if (!s || s.base === w.cur) return;
  const mine = measure(w, s.base, w.cur, at, true);           // dans tous les cas, le registre des coupes avance
  // Les chiffres du journal quand on les a (les mots des parties suivies, comptés à la relecture complète) :
  // le bandeau et le journal disent alors exactement la même chose
  s.done = plus(s.done, exact && s.base === w.synced ? { written: exact.written, reworked: exact.reworked, cut: exact.cut, back: exact.back || 0 } : mine);
  s.base = w.cur;
  s.total = pick(s.done);
}

/* L'export « texte » de Google Docs ajoute au texte ce qui n'en fait pas partie : les appels de commentaire
   ([a], [b]… collés au mot) et, en fin de document, le fil de chaque commentaire. On les retire : une remarque
   de la direction n'est pas une phrase retravaillée. Un appel de note placé après la ponctuation
   (« siècle.[12] La suite ») ne doit pas non plus souder deux phrases. */
const COMMENT_CALL = /(\S)(?:\[[a-z]{1,2}\])+/g;
const COMMENT_LINE = /^\[[a-z]{1,2}\].*$/gm;
const NOTE_AFTER_STOP = /([.!?…;:»”"])\[\d{1,3}\](?=\s|$)/gm;

/** Empreintes d'un texte brut. seg : 1 = compte pour le suivi (tout, tant que scopeReading n'a rien écarté). */
export function textPrints(text) {
  const p = printer();
  p.add(String(text || '').replace(/^\uFEFF/, '').replace(COMMENT_LINE, '').replace(COMMENT_CALL, '$1').replace(NOTE_AFTER_STOP, '$1'), 1);
  return p.done();
}

/**
 * Ouvre le guet d'un document à partir d'une première lecture de son texte.
 *   sig        signature du texte lu (voir app.js, textSignature)
 *   syncedSig  signature du texte à la dernière relecture complète, connue du compte : si elle diffère,
 *              le document a changé pendant que le Journal était fermé, et il faut le relire en entier
 *   wpp        mots par page du document (pour convertir en pages)
 *   seen       le dernier changement que cet appareil a vu avant de fermer le Journal (voir seenOf). Si le texte
 *              est toujours celui-là, on sait de quand il date (et donc à quel jour vont ses pages). S'il a changé
 *              depuis de moins de mots qu'il n'en attendait alors, le plus gros est encore de ce moment-là.
 */
export function createWatch({ at, text, sig, syncedSig = null, wpp = 300, seen = null, tracked = null }) {
  const cur = textPrints(text);
  const same = !!syncedSig && syncedSig === sig;
  const words = printWords(cur);
  const kept = seen && seen.at > 0 && seen.at <= at;
  const near = !!kept && seen.sig !== sig && seen.of === syncedSig && seen.n > Math.abs(words - seen.words);
  const mine = kept && (seen.sig === sig || near);
  const w = {
    cur, sig, words, wpp: wpp > 0 ? wpp : 300,
    lastPollAt: at, fails: 0, armedUntil: 0, cost: 0, freshAt: at,
    changedAt: mine ? seen.at : 0,   // dernier changement vu de ce texte
    // Le texte a encore changé depuis, sans qu'on l'ait vu : ce jour-là ne tient que si la relecture n'y trouve pas plus de travail (en mots)
    most: near ? 2 * seen.n : 0,
    // Ce qui attendait quand un autre jour a commencé : { at (dernier changement vu la veille), n (mots) } ; due : quand relire le document pour cela
    eve: null, due: 0,
    // Le texte de la dernière relecture complète (inconnu tant qu'elle n'a pas eu lieu sur cet appareil)
    synced: same ? cur : null, syncedSig: same ? sig : syncedSig, syncedAt: 0,
    triedSig: null, triedAt: 0, syncGap: 0,
    pending: ZERO(),
    ledger: new Map(), ledgerDay: dayNum(at),   // phrases coupées aujourd'hui (pour reconnaître celles qui reviennent)
    // { startedAt, base (texte du dernier point d'étape), done (totaux jusqu'à lui), total, spans: [[début, fin]…], lastChangeAt, changes }
    session: null,
    ended: null,            // la dernière séance terminée, pour la rappeler
    // Les parties suivies (voir setTracked) : { id, set, words } ; scoped = on sait les repérer dans le texte
    tracked: null, scoped: false, syncedSet: null, scopedFor: null,
  };
  setTracked(w, tracked);
  return w;
}

/** Ce que l'appareil garde du dernier changement vu, pour le jour où le Journal sera rouvert : jamais le texte. */
export function seenOf(w) {
  return { sig: w.sig, at: w.changedAt, n: waiting(w), words: w.words, of: w.syncedSig };
}

/** De quand date ce qui attend d'être porté au journal : du dernier changement vu, ou de la veille si elle en a vu la plus grande part. */
export function pendingDate(w) {
  return w.eve && w.eve.n * 2 >= waiting(w) ? w.eve.at : w.changedAt;
}

/** La séance est-elle en cours (un changement vu il y a moins de vingt minutes) ? */
export function isLive(w, at) {
  return !!(w && w.session && at - w.session.lastChangeAt <= LIVE.END);
}

/** Clôt la séance si elle est finie ; renvoie son bilan, ou null. */
export function closeIfOver(w, at) {
  if (!w.session || isLive(w, at)) return null;
  w.ended = { ...sessionStats(w, at), endedAt: w.session.lastChangeAt };
  w.session = null;
  w.freshAt = Math.max(w.freshAt, at);
  return w.ended;
}

/**
 * Une nouvelle lecture du texte (ms : le temps qu'elle a pris). Renvoie { changed, closed } :
 * closed = bilan d'une séance qui vient de finir.
 */
export function feed(w, { at, text, sig, ms = 0 }) {
  w.fails = 0;
  if (ms > 0) w.cost = ms;
  const closed = closeIfOver(w, at);
  if (sig === w.sig) { w.lastPollAt = at; return { changed: false, closed }; }
  const cur = scopeReading(w, textPrints(text));
  // Un autre jour a commencé, et des mots attendaient encore : le document se relit sans attendre, pour les porter à la veille
  const night = dayNum(w.lastPollAt) !== dayNum(at) && at - w.lastPollAt > LIVE.END;
  const left = w.changedAt && dayNum(w.changedAt) !== dayNum(at) ? waiting(w) : 0;
  if (left) w.eve = { at: w.changedAt, n: left };
  if (left || night) w.due = night ? at + LIVE.SETTLE : at;
  if (night) {
    // L'ordinateur a passé la nuit refermé : rien ne dit qu'on écrive à cet instant, aucune séance ne commence. Et un autre
    // appareil a peut-être déjà compté ces mots : on laisse au compte le temps d'arriver
    Object.assign(w, {
      pending: w.synced ? pick(measure(w, w.synced, cur, at, false)) : ZERO(),
      changedAt: at, most: 0, cur, sig, words: printWords(cur), lastPollAt: at,
    });
    return { changed: true, closed };
  }
  if (!w.session) {
    // La séance commence au plus tôt à la lecture précédente (là, rien n'avait encore bougé)
    w.session = { startedAt: Math.max(w.lastPollAt, at - LIVE.LEAD), base: w.cur, done: ZERO(), total: ZERO(), spans: [], lastChangeAt: 0, changes: 0 };
    w.ended = null;
  }
  const s = w.session;
  const open = measure(w, s.base, cur, at, false);         // depuis le dernier point d'étape
  s.total = pick(plus(s.done, open));
  w.pending = !w.synced ? ZERO() : w.synced === s.base ? pick(open) : pick(measure(w, w.synced, cur, at, false));
  // Le moment d'écriture : de la lecture précédente (au plus une minute et demie plus tôt) à celle-ci
  const from = Math.max(w.lastPollAt, at - LIVE.LEAD);
  const last = s.spans[s.spans.length - 1];
  if (last && from - last[1] <= LIVE.JOIN) last[1] = at;
  else s.spans.push([from, at]);
  s.lastChangeAt = at;
  s.changes++;
  w.changedAt = at;
  w.most = 0;
  w.cur = cur;
  w.sig = sig;
  w.words = printWords(cur);
  w.lastPollAt = at;
  return { changed: true, closed };
}

/** Une lecture a échoué (réseau, service saturé) : les suivantes s'espacent. */
export function failed(w, at) {
  w.fails = Math.min(8, w.fails + 1);
  w.lastPollAt = at;
}

/** Le document vient d'être relu en entier, dans l'état que décrit la signature sig. */
export function markSynced(w, sig, at, exact = null) {
  w.syncedSig = sig;
  w.syncedAt = at;
  if (sig !== w.sig) return;
  fold(w, at, exact);
  if (w.synced !== w.cur) w.scoped = false;      // à confirmer pour ce texte (setTracked)
  w.synced = w.cur;
  w.pending = ZERO();
  w.eve = null;
  w.due = 0;
}

/**
 * Le compte dit quel texte est au journal (synchro faite ici, ou sur un autre appareil).
 * Si c'est un texte que cet appareil n'a pas vu passer, on repart du texte actuel : rien n'est compté deux fois.
 */
export function accountSynced(w, sig, at) {
  if (!sig) return;
  if (sig === w.sig) {
    if (w.syncedSig !== sig || !w.synced) markSynced(w, sig, at);
    return;
  }
  if (sig === w.syncedSig) return;
  w.syncedSig = sig;
  w.syncedAt = at;
  fold(w, at);
  if (w.synced !== w.cur) w.scoped = false;
  w.synced = w.cur;
  w.pending = ZERO();
  w.eve = null;
  w.due = 0;
}

/** Une relecture complète vient d'être tentée pour le texte actuel (réussie ou non). */
export function markTried(w, at) {
  w.triedSig = w.sig;
  w.triedAt = at;
}

/**
 * Ce qu'a coûté la dernière relecture complète (durée, octets téléchargés) : un document lourd est relu moins
 * souvent tant qu'on ne regarde pas le Journal.
 */
export function noteSyncCost(w, { ms = 0, bytes = 0 }) {
  w.syncGap = Math.min(LIVE.SYNC_GAP_MAX, Math.max(15 * ms, bytes * LIVE.SYNC_MS_PER_BYTE));
}

/**
 * Faut-il relire le document en entier maintenant (pages exactes, journal à jour) ?
 * visible : le Journal est à l'écran. On y relit dès qu'on a posé le stylo ; en arrière-plan, un document lourd attend.
 */
export function needsSync(w, at, { visible = true } = {}) {
  if (w.sig === w.syncedSig) return false;
  // Déjà tenté pour ce texte (lecture en échec, plan à vérifier, synchro annulée) : on n'insiste pas avant trois minutes
  if (w.triedSig === w.sig && at - w.triedAt < LIVE.REST) return false;
  if (w.triedAt < w.due) return at >= w.due;               // un autre jour a commencé (voir feed)
  const s = w.session;
  if (!s) return true;                                     // changé pendant que le Journal était fermé
  const tried = Math.max(w.syncedAt, w.triedAt);
  if (at - tried < LIVE.SYNC_MIN) return false;
  const settled = at - s.lastChangeAt >= LIVE.SETTLE;
  if (settled && visible) return true;                     // on a posé le stylo, et on regarde le Journal
  const gap = Math.max(LIVE.SYNC_MIN, w.syncGap || 0);
  if (settled) return at - tried >= gap;
  return at - Math.max(tried, s.startedAt) >= Math.max(LIVE.SYNC_GAP, gap);   // écriture continue : de temps en temps
}

/** « Je m'y mets » : relectures rapprochées en attendant les premiers mots. */
export function arm(w, at, ms = LIVE.ARMED) {
  w.armedUntil = Math.max(w.armedUntil, at + ms);
  w.freshAt = at;
}

/** On revient sur le Journal : les relectures reprennent leur rythme d'une par minute. */
export function touch(w, at) {
  w.freshAt = at;
}

/** Rythme des relectures pendant qu'on écrit : dix secondes, davantage pour un long document ou un service lent. */
export function fastDelay(w) {
  const bySize = Math.min(LIVE.FAST_MAX, Math.round(w.words / LIVE.WORDS_PER_SECOND) * 1000);
  return Math.max(LIVE.FAST, bySize, Math.min(LIVE.SLOW, 4 * (w.cost || 0)));
}

/** Délai avant la prochaine lecture, en millisecondes. */
export function delayFor(w, { at, visible = true, saver = false }) {
  const fast = fastDelay(w);
  if (w.fails) return Math.min(LIVE.BACKOFF_MAX, fast * 2 ** w.fails);
  const idle = w.session ? at - w.session.lastChangeAt : Infinity;
  let d = idle <= LIVE.HOT ? fast
    : idle <= LIVE.WARM ? Math.max(fast, LIVE.CALM)
    : idle <= LIVE.END ? Math.max(fast, LIVE.SLOW)
    : Math.max(6 * fast, at - w.freshAt <= LIVE.FRESH ? LIVE.SLOW : LIVE.REST);   // pas de séance : on guette le premier mot
  if (d > fast && at < w.armedUntil) d = fast;
  if (!visible) d = Math.max(d, LIVE.HIDDEN);
  if (saver) d = Math.max(d, LIVE.SLOW);      // économiseur de données : une lecture par minute
  return d;
}

/** La lecture suivante est-elle due ? */
export function isDue(w, opts) {
  return opts.at - w.lastPollAt >= delayFor(w, opts);
}

/**
 * Bilan de la séance en cours (ou null) : mots écrits, retravaillés, coupés depuis son début ; secondes
 * d'écriture ; mots par minute ; pages qui ne sont pas encore au journal.
 */
export function sessionStats(w) {
  const s = w && w.session;
  if (!s) return null;
  const seconds = Math.round(s.spans.reduce((n, [a, b]) => n + (b - a), 0) / 1000);
  const minutes = seconds / 60;
  return {
    ...s.total, seconds,
    wpm: minutes >= 1 ? Math.round(s.total.written / minutes) : 0,
    startedAt: s.startedAt, lastChangeAt: s.lastChangeAt, spans: s.spans.map(x => x.slice()),
    pendingPages: pendingPages(w),
  };
}

/** Pages écrites que le journal ne connaît pas encore (estimation, d'après les mots). */
export function pendingPages(w) {
  return w ? Math.round((w.pending.written / w.wpp) * 100) / 100 : 0;
}

/**
 * Mots qu'il reste à écrire pour atteindre l'objectif du jour, arrondis à la dizaine (une estimation : on ne
 * promet pas le mot près). 0 quand l'objectif est atteint, ou quand il n'y en a pas.
 * @param {number} goal  objectif du jour, en pages
 * @param {number} done  pages écrites aujourd'hui, celles de la séance en cours comprises
 * @param {number} wpp   mots par page de ce document
 */
export function wordsToGoal(goal, done, wpp) {
  if (!(goal > 0) || !(wpp > 0)) return 0;
  const left = (goal - Math.max(0, done || 0)) * wpp;
  if (!(left > 0)) return 0;
  return Math.max(10, Math.round(left / 10) * 10);
}

/* ---------- Le temps d'écriture d'une journée ----------
   Une liste plate de secondes depuis minuit : [début, fin, début, fin, …], triée, sans chevauchement.
   Ajouter deux fois le même moment (deux appareils qui suivent la même séance) ne le compte qu'une fois.
   Une soirée lancée au chrono peut déborder après minuit : la journée va donc jusqu'à six heures du matin. */
export const DAY_MAX = 108000;

/** Ajoute le moment [from, to] (secondes depuis minuit) à la liste ; renvoie une nouvelle liste. */
export function timeAdd(list, from, to) {
  const sec = v => Math.max(0, Math.min(DAY_MAX, Math.round(v)));
  const a = sec(from);
  const b = sec(to);
  const spans = [];
  for (let i = 0; i + 1 < (list || []).length; i += 2) {
    const s = Number(list[i]);
    const e = Number(list[i + 1]);
    if (Number.isFinite(s) && Number.isFinite(e) && e > s) spans.push([sec(s), sec(e)]);
  }
  if (b > a) spans.push([a, b]);
  spans.sort((x, y) => x[0] - y[0]);
  const out = [];
  for (const [s, e] of spans) {
    const n = out.length;
    if (n && s <= out[n - 1]) out[n - 1] = Math.max(out[n - 1], e);
    else out.push(s, e);
  }
  return out;
}

/** Une journée très hachée tient dans la place prévue : les moments les plus proches se rejoignent, aucun ne se perd. */
export function timeFit(list, max = 96) {
  const out = [...(list || [])];
  while (out.length > max) {
    let at = 1;
    for (let i = 1; i + 1 < out.length; i += 2) if (out[i + 1] - out[i] < out[at + 1] - out[at]) at = i;
    out.splice(at, 2);
  }
  return out;
}

/** Secondes d'écriture d'une liste. */
export function timeTotal(list) {
  let n = 0;
  for (let i = 0; i + 1 < (list || []).length; i += 2) n += Math.max(0, list[i + 1] - list[i]);
  return n;
}
