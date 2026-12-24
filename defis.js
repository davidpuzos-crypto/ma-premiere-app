/* ============================================================
   DÉFIS — écrire un peu chaque jour
   La page « Défis et agenda » s'ouvre là-dessus ; le calendrier vient en dessous (agenda.js).
     • le défi du jour : une durée choisie, un chrono qu'on lance, « Défi réussi » quand le temps y est ;
     • on écrit ici, dans l'éditeur, ou dans son propre logiciel : le chrono tourne alors tout seul, et s'arrête
       une fois le temps atteint ;
     • des pauses quand on veut, ou régulières ;
     • la semaine, la série, et le défi de la semaine.
     • à plusieurs, dans un salon de la promo : le chrono est alors celui de tout le monde (voir ensemble.js).
   Le chrono suit partout : dans l'éditeur, sur les autres pages, dans le titre de l'onglet.

   Les calculs sont dans chrono.js. Ce module ne connaît ni la base ni le reste de l'application : app.js lui donne
   l'état, l'enregistre et redessine ce qui en dépend (voir « ctx »).
============================================================ */
import { todayKey, parseDay, slotOf, sessionOn, pauseOn, jokerOn, likelyHour, clamp, SESSION_MIN, SESSION_MAX } from './core.js';
import { WEEK, WD_NAMES, WD_LETTERS, fillBlock, fmtDuration, fmtHour, sayDays, sayWhen, sessionGroups, setSlots, setWritingDays, placeExtras, slotInputs } from './agenda.js';
import { timeFit, timeTotal } from './live.js';
import {
  DAILY_CHOICES, WORK_CHOICES, REST_CHOICES, MILESTONES, cleanChrono, clockOf, secondsOn, settled, goalOf, wakeUp, weekOf,
  nextMilestone, fmtClock, roomSecs, reachedAt, dayOver,
} from './chrono.js';

const NB = '\u00A0';
const PAUSE_NOTE = 'Votre série est à l\'abri.';

/** « 1 h 05 », « 35 min », « moins d'une minute ». */
const said = secs => (secs < 60 ? (secs > 0 ? 'moins d\'une minute' : `0${NB}min`) : fmtDuration(Math.floor(secs / 60)));

/**
 * ctx, donné par app.js :
 *   state(), changed(soon), undo()   comme pour l'agenda
 *   dev(), uid()                     cet appareil ; ce compte
 *   where()                          où la personne écrit d'habitude : 'ici' ou 'ailleurs'
 *   write()                          ouvre l'éditeur sur le texte en cours
 *   doc()                            le Google Doc suivi : { url, go() } ; null s'il n'y en a pas
 *   open()                           ouvre la page « Défis et agenda »
 *   showing()                        cette page est-elle à l'écran ?   writing() : et l'éditeur ?
 *   log()                            le geste pour noter ses pages quand on écrit ailleurs : { label, go }
 *   rereading()                      tout est écrit : le temps du défi est un temps de relecture
 *   streak()                         { count, includesToday }          weekly() : le défi de la semaine, ou null
 *   joker()                          pose un joker aujourd'hui ; canJoker()
 *   share                            { can(), go(texte) }
 *   room                             le salon où l'on écrit à plusieurs : { open(), leave(), showing(), ended({ room, secs, won, undo }) }
 *   exportDays()                     « Envoyer vers mon agenda » ; sent() : ses séances y sont-elles déjà ? (une phrase, ou '')
 *   title(texte)                     le titre de l'onglet ('' : celui d'origine)
 *   line()                           la ligne du tableau de bord est à redessiner
 *   confetti(n), get(clé), set(clé, valeur)
 *   ui                               esc, typo, fmt1, icon, toast, openModal, closeModal
 */
export function createDefis(ctx) {
  const { esc, typo, fmt1, icon, toast, openModal, closeModal } = ctx.ui;
  const $ = id => document.getElementById(id);
  const st = () => ctx.state();
  let timer = 0;
  let worker = null;         // le réveil des onglets en arrière-plan
  let audio = null;
  let lock = null;           // l'écran reste allumé tant que le chrono est affiché
  let phase = '';            // celle du dernier passage : sonner au changement
  let shown = '';            // ce que montre la pastille, pour ne redessiner que ce qui change
  let wish = 0;              // la durée touchée avant d'accepter le défi
  let hour = '';             // l'heure choisie avant de l'accepter
  let perDay = null;         // un horaire par jour (null : d'après ce qui est enregistré)
  let fresh = false;         // le défi vient d'être réussi : la carte le fête une fois

  const minutesOf = k => goalOf(st(), k);
  const isWon = k => st().daily.won.includes(k);
  const seenKey = () => `jdb_chrono_${ctx.uid()}`;
  const seen = () => Number(ctx.get(seenKey())) || 0;

  /* ---------- Le chrono ---------- */

  /** Le temps écoulé entre au journal, jusqu'à « until ». */
  function keep(until) {
    const s = st();
    const list = timeFit(settled(s, s.chrono, until));
    if (list.length) s.time[s.chrono.day] = list;
  }

  /** Le compte tel qu'à l'heure « at » pour ce jour-là : ce qu'on a écrit ensuite, ailleurs, n'y est pas. */
  function asOf(s, day, at) {
    const end = (at - parseDay(day).getTime()) / 1000, list = s.time[day] || [], cut = [];
    for (let i = 0; i + 1 < list.length; i += 2) if (list[i] < end) cut.push(list[i], Math.min(list[i + 1], end));
    return { ...s, time: { ...s.time, [day]: cut } };
  }

  /* Un chrono rangé après coup (page rouverte, ordinateur sorti de veille) se range sur le compte tel qu'il est
     maintenant : ce que cet appareil gardait en mémoire peut dater, et l'écrire effacerait ce qu'on a fait ailleurs. */
  let readAt = 0;
  let reading = null;
  let again = 0;
  let pending = null;        // une pause décidée sans avoir pu relire le compte : gardée ici, écrite après relecture
  const upToDate = () => Date.now() - readAt < 60000;
  const mark = day => JSON.stringify([st().chrono, st().time[day] || null, isWon(day)]);

  /** Ce chrono attend d'être rangé sans que personne n'ait rien demandé. */
  function overdue(now) {
    const c = st().chrono;
    if (!c) return false;
    if (wakeUp(c, now, seen(), ctx.dev()).act !== 'keep') return true;
    if (!c.at) return false;
    const k = clockOf(st(), now);
    return (k.phase === 'done' || k.phase === 'over') && now - k.since > 90000;
  }

  /** Relit le compte sur le serveur, puis range. Sans réseau on attend ; seule l'absence dans l'éditeur se décompte tout
      de suite, en mémoire : sinon ce qu'on écrit au retour ne serait pas compté. Rien ne s'écrit avant la relecture. */
  function readBack() {
    clearTimeout(again);
    if (reading) return;
    const who = ctx.uid();
    reading = ctx.fresh().then(ok => {
      reading = null;
      if (ctx.uid() !== who) return;
      if (ok === true) {
        readAt = Date.now();
        const p = pending;
        pending = null;
        // Rien n'a changé ailleurs : la pause s'écrit. Sinon le compte relu a pris sa place, et il fait foi (un chrono
        // qui y tourne encore est décompté par wake()).
        if (p && mark(p.day) === p.mark) ctx.changed();
        wake(); render(); return;
      }
      if (ok === false) {
        const w = wakeUp(st().chrono, Date.now(), seen(), ctx.dev());
        if (w.act === 'pause') { pauseAway(w.at, true); render(); }
      }
      again = setTimeout(() => { if (pending || overdue(Date.now())) readBack(); }, 5000);
    });
  }

  /** Plus personne n'écrivait ici depuis « at » : le temps jusque-là est noté et le chrono attend ; le délai au bout duquel
      il s'oublie ne part que du retour. Journée finie ou temps visé atteint : il s'arrête.
      alone : le compte n'a pas pu être relu, rien ne s'écrit encore. */
  function pauseAway(at, alone) {
    const s = st();
    const was = { ...s.chrono };
    const full = reachedAt(asOf(s, was.day, at), s.chrono);     // ce qui est écrit depuis ne raccourcit pas ce chrono
    keep(Math.min(at, full));
    const save = () => {
      if (alone && !upToDate()) { pending = { day: was.day, mark: mark(was.day) }; render(); } else ctx.changed();
    };
    const secs = timeTotal(s.time[was.day]);
    if (full <= at || secs >= was.goal) {      // le temps visé est atteint, ici ou depuis ailleurs : il s'arrête
      s.chrono = null;
      const won = !isWon(was.day) && secs >= minutesOf(was.day) * 60;
      if (won) win(was.day);
      save();
      if (won) cheer(was.day); else toast(typo(`${said(secs)} d'écriture : c'est noté.`), 'success', { key: 'chrono' });
      return;
    }
    const past = dayOver(was, Date.now());
    if (past) s.chrono = null;
    else { s.chrono.at = 0; s.chrono.off = Date.now(); }
    save();
    const d = new Date(at);
    const hm = fmtHour(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
    toast(typo(`${past ? `Chrono arrêté à ${hm}` : `Chrono en pause depuis ${hm}`} : la page était fermée.`), '', {
      key: 'chrono', duration: 12000,
      action: { label: 'Compter ce temps', fn: () => {
        const c = st().chrono;
        if (past && !c) st().chrono = cleanChrono({ ...was, at, off: 0 });
        else if (c && !c.at && c.day === was.day) { c.at = at; c.off = 0; }
        else return;
        ctx.set(seenKey(), String(Date.now()));
        save();
      } },
    });
  }

  /** Le chrono est arrivé au bout sans avoir pu être rangé (page rouverte, veille) : un geste le range à l'heure où il
      s'est arrêté, jamais à maintenant. Rend true s'il vient de l'être. */
  function settle() {
    const c = st().chrono;
    if (!c || !c.at || c.room) return false;
    const k = clockOf(st(), Date.now());
    if (k.phase !== 'done' && k.phase !== 'over') return false;
    finish(k);
    return true;
  }

  /** Lance le chrono, ou le reprend. more : minutes en plus, une fois le défi réussi. */
  function start(more = 0) {
    const s = st();
    const now = Date.now();
    if (inRoom()) { ctx.room.open(); return; }
    wake(true);
    settle();
    // En pause, mais sa journée est finie ou son temps visé déjà fait : on en repart d'un neuf
    if (s.chrono && !s.chrono.at && (dayOver(s.chrono, now) || secondsOn(s, s.chrono.day, now) >= s.chrono.goal)) s.chrono = null;
    if (s.chrono && !s.chrono.at) { s.chrono.at = now; s.chrono.off = 0; s.chrono.dev = ctx.dev(); }
    else if (!s.chrono) {
      const today = todayKey();
      const secs = secondsOn(s, today, now);
      const goal = minutesOf(today) * 60;
      s.chrono = cleanChrono({
        day: today, at: now, off: 0, where: s.daily.where || ctx.where(), work: s.daily.work, rest: s.daily.rest, dev: ctx.dev(),
        goal: more || secs >= goal ? Math.floor(secs) + (more || 15) * 60 : goal,
      });
    }
    fresh = false;
    phase = 'work';
    beat(now);
    tune();
    ctx.changed();
    say('Chrono lancé.');
    const c = st().chrono;
    if (!c) return;
    if (c.where === 'ici') { if (!ctx.writing()) ctx.write(); }
    else if (ctx.doc()) ctx.doc().go();
  }

  function pause() {
    wake(true);
    if (settle()) return;
    const s = st();
    if (!s.chrono || !s.chrono.at) return;
    const now = Date.now();
    keep(now);
    s.chrono.at = 0;
    s.chrono.off = now;
    ctx.changed();
    say('Chrono en pause.');
  }

  /** On s'arrête là pour aujourd'hui : le temps écrit reste. */
  function stop() {
    wake(true);
    if (settle()) return;
    const s = st();
    if (!s.chrono) return;
    if (s.chrono.at) keep(Date.now());
    const day = s.chrono.day;
    s.chrono = null;
    ctx.changed();
    const secs = secondsOn(s, day, Date.now());
    if (secs >= 60) toast(typo(`${said(secs)} d'écriture : c'est noté.`), 'success', { key: 'chrono' });
  }

  /* ---------- À plusieurs : le chrono du salon est celui de tout le monde, on le suit sans le régler ---------- */

  const inRoom = () => { const c = st().chrono; return !!(c && c.room); };

  /** J'entre dans un salon { id, name, start, len } : son chrono prend la place du mien, dont le temps reste noté. */
  function enter(room) {
    wake(true);
    const s = st();
    const now = Date.now();
    if (!settle() && s.chrono && s.chrono.at) keep(now);
    const today = todayKey();
    s.chrono = cleanChrono({ day: today, at: now, off: 0, goal: minutesOf(today) * 60, where: s.daily.where || ctx.where(), dev: ctx.dev(), room });
    fresh = false;
    phase = '';
    tune();
    ctx.changed();
  }

  /** Je le quitte avant la fin : le temps écrit reste. Rend ce que j'y ai écrit, en secondes. */
  function exit() {
    if (!inRoom()) return 0;
    const now = Date.now();
    const c = st().chrono;
    const secs = roomSecs(c, now);
    keep(now);
    st().chrono = null;
    ctx.changed();
    return secs;
  }

  /** Le salon est terminé. Le défi du jour l'est peut-être aussi ; une seule annonce pour les deux. */
  function roomOver(k) {
    const s = st();
    const c = s.chrono;
    const late = Date.now() - k.since > 90000;             // la page était fermée à la fin
    const before = s.time[c.day] ? [...s.time[c.day]] : null;
    const secs = roomSecs(c, k.since);
    keep(k.since);
    s.chrono = null;
    const won = s.daily.on && !isWon(c.day) && secondsOn(s, c.day, k.since) >= minutesOf(c.day) * 60;
    if (won) { win(c.day); fresh = true; }
    ctx.changed();
    if (!late && (c.dev === ctx.dev() || !document.hidden)) ring('end');
    const text = `Salon terminé : ${said(secs)} d'écriture.${won ? ' Défi du jour réussi.' : ''}`;
    say(text);
    if (!late) notify(text, 'salon', ctx.room.open);
    // Resté ouvert sans qu'on y écrive : ce temps peut se retirer
    const undo = !late ? null : () => {
      const x = st();
      x.time[c.day] = before || [];          // une journée retirée resterait dans le compte : on l'envoie vide
      if (won) x.daily.won = x.daily.won.filter(d => d !== c.day);
      ctx.changed();
    };
    ctx.room.ended({ room: c.room, secs, won, undo });
  }

  /** Le temps visé est atteint (ou la nuit est finie) : le chrono s'arrête tout seul. */
  function finish(k) {
    const s = st();
    const late = Date.now() - k.since > 90000;             // la page était fermée quand il s'est arrêté
    const mine = s.chrono.dev === ctx.dev();
    keep(k.since);
    s.chrono = null;
    const was = isWon(k.day);
    const ok = k.phase === 'done' && s.time[k.day] && secondsOn(s, k.day, k.since) >= minutesOf(k.day) * 60;
    if (ok) win(k.day);
    ctx.changed();
    if (k.phase === 'done' && !late && (mine || !document.hidden)) ring('end');
    if (ok && !was) cheer(k.day);
    else if (k.phase === 'done') toast(typo(`${said(k.secs)} d'écriture : c'est noté.`), 'success', { key: 'chrono' });
  }

  function win(k) {
    const d = st().daily;
    if (!d.won.includes(k)) d.won = [...d.won, k].sort().slice(-800);
  }

  /** Le défi réussi : la carte le fête si on la voit, sinon un message y mène. */
  function cheer(k) {
    const text = `Défi réussi : ${fmtDuration(minutesOf(k))} d'écriture${k === todayKey() ? ' aujourd\'hui' : ''}.`;
    fresh = true;
    say(text);
    const run = ctx.streak();
    if (run.includesToday && run.count >= 7 && MILESTONES.includes(run.count)) ctx.confetti(70);
    if (ctx.showing()) render();
    else toast(typo(text), 'success', { key: 'defi-jour', duration: 9000, action: { label: 'Voir', fn: () => { fresh = true; ctx.open(); } } });
    notify(text);
  }

  /** L'éditeur ou le Google Doc suivi en direct ont noté du temps : le défi peut être réussi sans chrono. */
  function check() {
    const s = st();
    const today = todayKey();
    // En pause, le chrono n'empêche rien ; tant que le compte n'a pas été relu, rien ne s'écrit
    if (!s.daily.on || pending || (s.chrono && s.chrono.at) || isWon(today) || secondsOn(s, today, Date.now()) < minutesOf(today) * 60) return;
    if (!ctx.current()) return;          // une copie qui date ne décide de rien
    win(today);
    // Un chrono en pause qui a fait son temps n'a plus rien à faire ; un sprint en cours de route reste à reprendre
    if (s.chrono && s.chrono.day === today && secondsOn(s, today, Date.now()) >= s.chrono.goal) s.chrono = null;
    ctx.changed(true);
    cheer(today);
  }

  /** Signe de vie : si la page se ferme pendant qu'on écrit ici, on saura jusqu'à quand compter. */
  function beat(now) {
    const c = st().chrono;
    // Pas de signe de vie tant qu'une absence reste à décompter : elle passerait pour du temps écrit
    if (c && c.at && c.dev === ctx.dev() && wakeUp(c, now, seen(), ctx.dev()).act === 'keep') ctx.set(seenKey(), String(now));
  }

  /** Au retour sur la page : un chrono oublié est rangé, une absence n'est pas comptée (sauf si on le demande).
      asked : un geste de la personne, qui n'attend pas la relecture du compte. */
  function wake(asked) {
    if (!ctx.uid()) return;
    const s = st();
    const w = wakeUp(s.chrono, Date.now(), seen(), ctx.dev());
    if (w.act === 'keep') return;
    if (!asked && !upToDate()) { readBack(); return; }
    if (w.act === 'close') { s.chrono = null; ctx.changed(true); }
    if (w.act === 'pause') pauseAway(w.at);
  }

  /** Un passage : chaque seconde quand on regarde, à l'heure des changements sinon. */
  function tick() {
    clearTimeout(timer);
    if (worker) worker.postMessage(-1);
    const c = st().chrono;
    if (!c) { phase = ''; paint(null); hold(false); return; }
    const now = Date.now();
    // Page rouverte, ou minuterie en retard après une veille : avant de compter quoi que ce soit, on relit le compte
    if (overdue(now)) {
      if (!upToDate()) {
        readBack();
        beat(now);      // la page est ouverte : sans ce signe de vie, elle passerait bientôt pour fermée
        const end = clockOf(st(), now);
        if (wakeUp(c, now, seen(), ctx.dev()).act === 'keep' && (end.phase === 'done' || end.phase === 'over')) paint(end);
        timer = setTimeout(tick, 5000);
        return;
      }
      if (wakeUp(c, now, seen(), ctx.dev()).act !== 'keep') { wake(); return; }
    }
    const k = clockOf(st(), now);
    if (k.phase === 'done' || k.phase === 'over') { if (c.room) roomOver(k); else finish(k); return; }
    beat(now);
    if (phase && k.phase !== phase && (k.phase === 'rest' || ((phase === 'rest' || phase === 'wait') && k.phase === 'work'))) {
      if (c.dev === ctx.dev() || !document.hidden) ring(k.phase);
      say(k.phase === 'rest' ? `Pause de ${Math.round((k.until - k.since) / 60000)} minutes.` : phase === 'wait' ? 'C\'est parti.' : 'On reprend.');
      phase = k.phase;
      render();
      return;
    }
    phase = k.phase;
    paint(k);
    hold(k.phase === 'work' && (ctx.showing() || ctx.room.showing()));
    const next = k.until ? Math.max(200, k.until - now) : 60000;
    if (!document.hidden) timer = setTimeout(tick, k.phase === 'pause' ? 20000 : 1000 - (now % 1000) + 5);
    else if (k.phase !== 'pause') { alarm(Math.min(next, 30000)); timer = setTimeout(tick, Math.min(next, 60000)); }
  }

  /** Le navigateur ralentit les minuteries d'un onglet qu'on ne voit pas : un petit réveil à part reste à l'heure. */
  function alarm(ms) {
    try {
      if (!worker) {
        worker = new Worker(URL.createObjectURL(new Blob(['let t=0;onmessage=e=>{clearTimeout(t);if(e.data>=0)t=setTimeout(()=>postMessage(0),e.data)}'], { type: 'text/javascript' })));
        worker.onmessage = () => { if (document.hidden) tick(); };
      }
      worker.postMessage(ms);
    } catch { /* sans réveil, la sonnerie peut avoir une minute de retard */ }
  }

  /* ---------- Sonnerie, notification, écran ---------- */

  /** Les navigateurs n'autorisent un son qu'après un geste : on le prépare quand le chrono est lancé. */
  function tune() {
    if (!st().daily.sound) return;
    try {
      const A = window.AudioContext || window.webkitAudioContext;
      if (!audio && A) audio = new A();
      if (audio && audio.state === 'suspended') audio.resume().catch(() => {});
    } catch { audio = null; }
  }

  /** Deux ou trois notes douces : la fin du défi monte, une pause descend, la reprise remonte. */
  function ring(kind) {
    if (!audio || !st().daily.sound) return;
    const notes = { end: [523.25, 659.25, 783.99], rest: [659.25, 523.25], work: [523.25, 659.25] }[kind];
    try {
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      notes.forEach((f, i) => {
        const t = audio.currentTime + 0.04 + i * 0.2;
        const o = audio.createOscillator();
        const g = audio.createGain();
        o.type = 'sine';
        o.frequency.value = f;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(0.16, t + 0.03);
        g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9);
        o.connect(g).connect(audio.destination);
        o.start(t);
        o.stop(t + 1);
      });
    } catch { /* pas de son sur cet appareil */ }
  }

  const NOTIF = 'jdb_notif';
  const canNotify = () => 'Notification' in window && !!(window.matchMedia && window.matchMedia('(pointer: fine)').matches);
  const notifies = () => canNotify() && Notification.permission === 'granted' && ctx.get(NOTIF) === '1';
  function notify(text, tag = 'defi', go = ctx.open, on = notifies()) {
    if (!document.hidden || !on) return;
    try {
      const n = new Notification('Le Journal de Bord', { body: typo(text), icon: 'icon-192.png', tag });
      n.onclick = () => { window.focus(); go(); n.close(); };
    } catch { /* refusée par le système */ }
  }
  /** Le navigateur accepte-t-il que le site envoie des notifications ? On le lui demande, et on dit pourquoi si c'est non. */
  async function askNotify() {
    const p = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission().catch(() => 'denied');
    if (p !== 'granted') toast('Votre navigateur bloque les notifications de ce site. Elles s\'autorisent dans ses réglages.', 'warn');
    return p === 'granted';
  }

  /** Le téléphone posé à côté sert de minuteur : son écran reste allumé tant que le chrono est affiché. */
  async function hold(on) {
    if (!on || document.hidden) { if (lock) { const l = lock; lock = null; l.release().catch(() => {}); } return; }
    if (lock || !navigator.wakeLock) return;
    lock = { release: async () => {} };
    try {
      lock = await navigator.wakeLock.request('screen');
      lock.addEventListener('release', () => { lock = null; });
    } catch { lock = null; }
  }

  /** Dit à voix haute, pour les lecteurs d'écran. */
  function say(text) { const el = $('dfSay'); if (el) el.textContent = text; }

  /* ---------- Ce qui bouge chaque seconde ---------- */

  /** Dans un salon, on compte à rebours jusqu'au prochain changement : le même nombre chez tout le monde. */
  const roomSays = (k, left) => (k.phase === 'work' ? `Encore ${said(Math.ceil(left / 60) * 60)}` : `${k.phase === 'rest' ? 'Pause' : 'Début dans'}${k.phase === 'rest' ? ', ' : ' '}${fmtClock(left)}`);
  function paint(k) {
    const on = !!k && k.phase !== 'off';
    const room = on && k.room;
    const left = on && k.until ? (k.until - Date.now()) / 1000 + 0.99 : 0;
    const part = !on ? 0 : !room ? k.secs / k.goal : k.since ? 1 - left * 1000 / (k.until - k.since) : 0;
    const text = !on ? '' : room ? roomSays(k, left) : k.phase === 'rest' ? `Pause, ${fmtClock(left)}` : k.phase === 'pause' ? `En pause, ${said(k.secs)}` : said(k.secs);
    // La carte du défi
    const num = $('dfNum');
    if (num && ctx.showing() && on) {
      const v = fmtClock(room || k.phase === 'rest' ? left : k.secs);
      if (num.textContent !== v) num.textContent = v;
      turn(part);
    }
    // La pastille, sur les autres pages ; dans l'éditeur, le chrono est avec le nombre de mots
    const key = [on, on && k.phase, text, ctx.showing(), ctx.writing(), st().daily.on, isWon(todayKey())].join('|');
    if (key === shown) return;
    shown = key;
    const pill = $('chronoPill');
    if (pill) {
      pill.classList.toggle('hidden', !on || ctx.showing() || ctx.writing());
      pill.classList.toggle('is-off', on && k.phase !== 'work');
      pill.innerHTML = `${icon(room ? 'users' : on && k.phase === 'pause' ? 'pause' : 'clock', 'ic-sm')}<span>${esc(typo(text))}</span>`;
      pill.setAttribute('aria-label', typo(room ? `Salon d'écriture : ${text}. Revenir au salon` : `Chrono : ${text}. Ouvrir le défi du jour`));
    }
    const wr = $('wrChrono');
    if (wr) {
      const d = st().daily;
      const today = todayKey();
      wr.classList.toggle('hidden', !on && !d.on);
      wr.classList.toggle('is-on', on && k.phase === 'work');
      wr.innerHTML = on ? `${icon(room ? 'users' : k.phase === 'work' ? 'pause' : k.phase === 'done' || k.phase === 'over' ? 'check' : 'play', 'ic-sm')}<span>${esc(typo(text))}</span>`
        : isWon(today) ? `${icon('check', 'ic-sm')}<span>Défi réussi</span>` : `${icon('play', 'ic-sm')}<span>Chrono</span>`;
      const act = !on ? (isWon(today) ? 'Voir le défi du jour' : 'Lancer le chrono du défi') : room ? 'Revenir au salon'
        : k.phase === 'work' ? 'Mettre le chrono en pause' : k.phase === 'done' || k.phase === 'over' ? 'Noter ce temps' : 'Reprendre le chrono';
      wr.setAttribute('aria-label', typo(on ? `${act}. ${text}` : act));
      wr.title = act;
      // En plein écran (téléphone), le temps est sous le titre du texte et un filet avance sous la barre
      $('wrChapC').textContent = on ? `${typo(text.replace('moins d\'une minute', `<${NB}1${NB}min`))} · ` : '';      // la place y est comptée
      $('wrGoal').style.setProperty('--part', clamp(part, 0, 1).toFixed(3));
    }
    ctx.title(!on ? '' : k.phase === 'work' ? (room ? text : `${said(k.secs)} sur ${said(k.goal)}`) : k.phase === 'rest' ? 'Pause' : room ? 'Salon d\'écriture'
      : k.phase === 'done' || k.phase === 'over' ? 'Chrono terminé' : 'Chrono en pause');
    ctx.line();
  }

  /** L'anneau : la part du temps visé déjà écrite. */
  function turn(ratio) {
    const el = $('dfFill');
    const v = (clamp(ratio, 0, 1) * 100).toFixed(2);
    if (!el || el.dataset.v === v) return;
    // La carte vient d'être redessinée : l'anneau est d'emblée à sa place, au lieu de se remplir depuis zéro
    const first = el.dataset.v === undefined && !fresh;
    if (first) el.style.transition = 'none';
    el.dataset.v = v;
    el.style.strokeDashoffset = String(100 - v);
    el.style.opacity = ratio > 0.002 ? '1' : '0';
    if (first) { el.getBoundingClientRect(); el.style.transition = ''; }
  }

  /* ---------- Le défi du jour ---------- */

  const btn = (act, text, cls = 'btn-primary', ic = '') => `<button type="button" class="btn ${cls}" data-df="${act}">${ic ? icon(ic, 'ic-sm') : ''}${esc(text)}</button>`;
  const link = (act, text) => `<button type="button" class="df-link" data-df="${act}">${esc(text)}</button>`;

  /** Pas encore de défi : une durée, un engagement. */
  function inviteHTML() {
    const s = st();
    const mine = DAILY_CHOICES.includes(wish) ? wish : DAILY_CHOICES.includes(s.sessionMinutes) && s.sessionMinutes !== 90 ? s.sessionMinutes : 30;
    const days = esc(cap(sayDays(s.writingDays)));
    const when = s.sessionsOn && sessionGroups(s).length > 1 ? `<span>${days}, à vos horaires</span>`
      : `<label for="dfHour">${days}, à</label><input type="time" class="form-control" id="dfHour" value="${hour || likelyHour(s)}" required />`;
    return `<div class="df-in df-invite">
      <h2 class="df-t">Un temps d'écriture par jour</h2>
      <p class="df-s">Choisissez une durée, lancez le chrono et écrivez, ici ou dans votre logiciel. Le Journal compte pour vous.</p>
      <div class="df-durs" role="radiogroup" aria-label="Combien de temps par jour">${DAILY_CHOICES.map(m => `<button type="button" role="radio" aria-checked="${m === mine}" class="df-dur${m === mine ? ' on' : ''}" data-df="wish" data-v="${m}">${fmtDuration(m)}</button>`).join('')}</div>
      <p class="df-when">${when}${link('settings', 'Changer les jours')}</p>
      ${btn('accept', 'Je relève le défi', 'btn-primary btn-lg')}
    </div>`;
  }
  const cap = t => (t ? t[0].toUpperCase() + t.slice(1) : '');

  /** Ce que montre la carte selon le moment : { num, unit, title, sub, acts, links, where, look }. */
  function scene() {
    const s = st();
    const now = Date.now();
    const today = todayKey();
    const k = clockOf(s, now);
    const c = s.chrono;
    const goal = said(k.goal);
    if (c && c.room) {
      return {
        num: '', unit: k.phase === 'rest' ? 'de pause' : k.phase === 'wait' ? 'avant le début' : 'à écrire', title: 'Salon d\'écriture', look: k.phase === 'work' ? 'is-on' : 'is-off',
        sub: k.phase === 'rest' ? 'On souffle, tout le monde en même temps.' : `Vous écrivez avec d'autres, sur le même chrono. ${k.secs >= 60 ? `${said(k.secs)} aujourd'hui.` : ''}`.trim(),
        acts: btn('room', 'Revenir au salon', 'btn-primary btn-lg', 'users') + (c.where === 'ici' ? btn('write', 'Ouvrir mon texte', 'btn-lg df-ghost', 'pencil') : ctx.doc() ? btn('doc', 'Ouvrir mon document', 'btn-lg df-ghost', 'external') : ''),
        links: link('roomLeave', 'Quitter le salon'),
      };
    }
    if (c) {
      const eve = c.day !== today ? 'Cette soirée compte pour hier. ' : '';
      if (k.phase === 'done' || k.phase === 'over') {
        // Arrivé au bout pendant que la page était fermée ou en veille : il attend que le compte soit relu
        const when = c.day === today ? "aujourd'hui" : `pour le ${new Date(c.day + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`;
        return { num: fmtClock(k.secs), unit: `sur ${goal}`, title: k.phase === 'done' ? 'Temps atteint' : 'Journée terminée', sub: `${said(k.secs)} d'écriture ${when}.`, acts: btn('stop', 'Noter ce temps', 'btn-primary btn-lg', 'check'), look: 'is-off' };
      }
      if (k.phase === 'pause') {
        return { num: fmtClock(k.secs), unit: `sur ${goal}`, title: 'En pause', sub: `${eve}${said(k.secs)} d'écriture, c'est gardé.`, acts: btn('start', 'Reprendre', 'btn-primary btn-lg', 'play') + btn('stop', 'Terminer', 'btn-lg df-ghost'), look: 'is-off' };
      }
      if (k.phase === 'rest') {
        return { num: '', unit: 'de pause', title: 'On souffle', sub: `Le chrono repart tout seul. ${said(k.secs)} d'écriture sur ${goal}.`, acts: btn('skip', 'Reprendre maintenant', 'btn-lg df-ghost', 'play'), look: 'is-off' };
      }
      return {
        num: fmtClock(k.secs), unit: `sur ${goal}`, title: 'C\'est parti', look: 'is-on',
        sub: eve + (c.where === 'ici' ? 'Le chrono vous suit dans l\'éditeur.' : `Écrivez dans votre logiciel. Cette page peut se fermer : le chrono s'arrêtera au bout du compte.`),
        acts: btn('pause', 'Pause', 'btn-primary btn-lg', 'pause') + (c.where === 'ici' ? btn('write', 'Ouvrir mon texte', 'btn-lg df-ghost', 'pencil') : ctx.doc() ? btn('doc', 'Ouvrir mon document', 'btn-lg df-ghost', 'external') : ''),
      };
    }
    const joker = ctx.canJoker() ? link('joker', 'Sauter aujourd\'hui') : '';
    if (isWon(today)) {
      const run = ctx.streak().count;
      const log = (s.daily.where || ctx.where()) === 'ailleurs' ? ctx.log() : null;
      const share = ctx.share.can() ? btn('share', 'Le dire à la promo', log ? 'btn-lg df-ghost' : 'btn-primary btn-lg', 'users') : '';
      return {
        num: icon('check', 'ic-lg'), html: true, unit: said(k.secs), title: 'Défi réussi', look: fresh ? 'is-won is-fresh' : 'is-won',
        sub: run > 1 ? `${run} jours d'écriture de suite.` : 'Le premier d\'une série.',
        acts: (log ? btn('log', log.label, 'btn-primary btn-lg') : '') + share, links: link('more', `Encore 15${NB}min`) + link('settings', 'Régler'),
      };
    }
    const where = `<div class="df-where" role="radiogroup" aria-label="Où j'écris">${[['ici', 'Ici'], ['ailleurs', ctx.doc() ? 'Dans mon Google Doc' : 'Dans mon logiciel']].map(([v, t]) => {
      const on = (s.daily.where || ctx.where()) === v;
      return `<button type="button" role="radio" aria-checked="${on}" class="${on ? 'on' : ''}" data-df="where" data-v="${v}">${t}</button>`;
    }).join('')}</div>`;
    const begun = k.secs >= 60;
    const free = !sessionOn(s, today);
    const off = pauseOn(s.pauses, today);
    if (free && !begun) {
      return { num: goal, unit: 'si ça vous dit', title: jokerOn(s, today) || off ? 'Journée off' : 'Jour de repos', sub: off && off.to > today ? `Jusqu'au ${fmtEnd(off.to)}. ${PAUSE_NOTE}` : `Rien de prévu aujourd'hui. ${PAUSE_NOTE}`,
        acts: btn('start', 'Écrire quand même', 'btn-lg df-ghost', 'play'), where, links: link('settings', 'Régler'), look: 'is-free' };
    }
    if (jokerOn(s, today) && !begun) {
      return { num: goal, unit: 'si ça vous dit', title: 'Joker posé', sub: PAUSE_NOTE, acts: btn('start', 'Écrire quand même', 'btn-lg df-ghost', 'play'), where, links: link('settings', 'Régler'), look: 'is-free' };
    }
    const slot = sessionOn(s, today);
    const d = new Date(now);
    const later = slot && `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` < slot.time;
    return begun
      ? { num: said(k.secs), unit: `sur ${goal}`, title: `Encore ${said(Math.ceil((k.goal - k.secs) / 60) * 60)}`, sub: `${said(k.secs)} déjà écrites aujourd'hui.`.replace('minute déjà écrites', 'minute déjà écrite'), acts: btn('start', 'Reprendre le chrono', 'btn-primary btn-lg', 'play'), where, links: link('settings', 'Régler') }
      : { num: goal, unit: 'aujourd\'hui', title: `${ctx.rereading() ? 'Relire' : 'Écrire'} ${goal}`, sub: later ? `Prévu à ${fmtHour(slot.time)}, ou maintenant.` : 'Quand vous êtes prêt·e.', acts: btn('start', 'Lancer le chrono', 'btn-primary btn-lg', 'play'), where, links: link('settings', 'Régler') + joker };
  }
  const fmtEnd = k => new Date(k + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });

  function heroHTML(v) {
    // Le nombre qui bouge est posé par paint : la carte ne se redessine que quand le moment change
    const num = v.html ? v.num : /:/.test(v.num) || v.num === '' ? '' : esc(v.num);
    return `<div class="df-in">
      <div class="df-dial">
        <svg class="df-ring" viewBox="0 0 120 120" aria-hidden="true"><circle class="df-tr" cx="60" cy="60" r="54"/><circle class="df-fi" id="dfFill" cx="60" cy="60" r="54" pathLength="100"/></svg>
        <p class="df-num" role="timer" aria-live="off"><b id="dfNum">${num}</b><span>${esc(typo(v.unit))}</span></p>
      </div>
      <div class="df-say"><h2 class="df-t">${esc(typo(v.title))}</h2><p class="df-s">${esc(typo(v.sub))}</p></div>
      <div class="df-go"><div class="df-acts">${v.acts}</div>${v.where || ''}${v.links ? `<div class="df-links">${v.links}</div>` : ''}</div>
    </div>`;
  }

  /* ---------- Ma semaine ---------- */

  const DAY_SAYS = { won: 'défi réussi', plan: 'prévu', free: 'jour de repos', off: 'journée off', none: 'pas de défi ce jour-là' };
  function weekHTML() {
    const s = st();
    const wk = ctx.weekly();
    if (!s.daily.on && !wk) return '';
    const run = ctx.streak();
    const up = nextMilestone(run.count);
    const days = !s.daily.on ? '' : `<div class="df-days" role="group" aria-label="Mes sept jours">${weekOf(s, todayKey(), Date.now()).map(d => {
      const what = d.state === 'part' ? `${said(d.secs)} d'écriture` : DAY_SAYS[d.state];
      const label = `${cap(WD_NAMES[d.wd])} : ${what}`;
      const mark = d.state === 'won' ? icon('check', 'ic-sm') : d.state === 'off' ? icon('coffee', 'ic-sm') : '';
      return `<button type="button" class="df-day ${d.state}${d.today ? ' today' : ''}" data-ag="goto" data-v="${d.k}" title="${esc(label)}" aria-label="${esc(label)}"><span class="df-l">${WD_LETTERS[d.wd]}</span><span class="df-o"${d.state === 'part' ? ` style="--p:${Math.round(d.ratio * 100)}%"` : ''}>${mark}</span></button>`;
    }).join('')}</div>
      <p class="df-up">${run.count ? `Encore <b>${up.left}${NB}jour${up.left > 1 ? 's' : ''}</b> pour atteindre ${up.at} jours de suite.` : 'Le premier jour lance votre série.'}</p>`;
    const won = wk && wk.done;
    const week = !wk ? '' : `<div class="df-wk${won ? ' won' : ''}">
        <p class="df-wk-t"><span>${won ? icon('check', 'ic-sm') : ''}${s.daily.on ? `<b>${won ? 'Défi de la semaine relevé' : 'Le défi de la semaine'}</b> ` : ''}${esc(typo(wk.text))}</span><span class="df-wk-n">${fmt1(wk.value)}${NB}/${NB}${fmt1(wk.target)}</span></p>
        <div class="meter" aria-hidden="true"><div class="meter-fill" style="width:${clamp(wk.value / (wk.target || 1), 0, 1) * 100}%"></div></div>
      </div>`;
    return `<div class="card-head"><h2 class="card-title">${s.daily.on ? 'Ma semaine' : won ? 'Défi de la semaine relevé' : 'Le défi de la semaine'}</h2>${run.count ? `<span class="card-sub">${icon('flame', 'ic-sm')} ${run.count}${NB}jour${run.count > 1 ? 's' : ''} de suite</span>` : ''}</div>${days}${week}`;
  }

  /* ---------- La ligne du tableau de bord ---------- */

  /** Une ligne, pas plus : { icon, text } ; null si aucun défi n'a été accepté. */
  function line() {
    const s = st();
    const today = todayKey();
    const k = clockOf(s, Date.now());
    if (k.room) return { icon: 'users', text: `Salon d'écriture : ${roomSays(k, (k.until - Date.now()) / 1000 + 0.99).replace(/^./, c => c.toLowerCase())}` };
    if (!s.daily.on) return null;
    if (k.phase === 'work') return { icon: 'clock', text: `Chrono en cours : ${said(k.secs)} sur ${said(k.goal)}` };
    if (k.phase === 'rest' || k.phase === 'pause') return { icon: 'pause', text: `Chrono en pause : ${said(k.secs)} sur ${said(k.goal)}` };
    if (k.phase === 'done' || k.phase === 'over') return { icon: 'check', text: `Chrono terminé : ${said(k.secs)} d'écriture` };
    if (isWon(today)) return { icon: 'check', text: `Défi du jour réussi : ${said(k.secs)} d'écriture` };
    const slot = sessionOn(s, today);
    if (k.secs >= 60) return { icon: 'clock', text: `Défi du jour : ${said(k.secs)} sur ${said(k.goal)}` };
    if (!slot || jokerOn(s, today)) return { icon: 'coffee', text: 'Pas de défi aujourd\'hui' };
    return { icon: 'clock', text: `Défi du jour : ${ctx.rereading() ? 'relire' : 'écrire'} ${said(k.goal)}` };
  }

  /* ---------- Régler mon défi ---------- */

  function settingsHTML() {
    const s = st();
    const d = s.daily;
    const groups = sessionGroups(s);
    const one = groups.length && groups.every(g => g.minutes === groups[0].minutes) ? groups[0].minutes : 0;
    const each = perDay === null ? groups.length > 1 : perDay;
    const days = WEEK.filter(x => s.writingDays.includes(x));
    const durs = [...new Set([...DAILY_CHOICES, 90, ...(one ? [one] : [])])].sort((a, b) => a - b);
    const opt = (list, sel) => list.map(m => `<option value="${m}"${m === sel ? ' selected' : ''}>${fmtDuration(m)}</option>`).join('');
    const hours = each
      ? days.map(x => { const [t, m] = slotOf(s, x); return `<div class="ag-slot ag-slot-row"><span class="ag-slot-day">${cap(WD_NAMES[x])}</span>${slotInputs(t, m, x, null, WD_NAMES[x])}</div>`; }).join('')
      : `<label class="df-hour"><span class="visually-hidden">Heure</span><input type="time" class="form-control" id="dfTime" data-df-set="time" value="${!s.sessionsOn ? hour || likelyHour(s) : groups[0] ? groups[0].time : s.sessionTime}" required /></label>`;
    return `
      <fieldset class="df-set"><legend>Combien de temps par jour</legend>
        <div class="df-chips" role="radiogroup" aria-label="Combien de temps par jour">${durs.map(m => `<button type="button" role="radio" aria-checked="${m === one}" class="df-chip${m === one ? ' on' : ''}" data-df="dur" data-v="${m}">${fmtDuration(m)}</button>`).join('')}</div></fieldset>
      <fieldset class="df-set"><legend>Quels jours</legend>
        <div class="day-chips ag-days" role="group" aria-label="Les jours où j'écris">${WEEK.map(x => {
          const on = s.writingDays.includes(x);
          return `<button type="button" class="day-chip${on ? ' on' : ''}" data-df="wd" data-v="${x}" aria-pressed="${on}" title="${WD_NAMES[x]}" aria-label="${WD_NAMES[x]}">${WD_LETTERS[x]}</button>`;
        }).join('')}</div></fieldset>
      <fieldset class="df-set"><legend>À quelle heure</legend><div class="ag-slots">${hours}</div>
        ${days.length > 1 ? `<p class="ag-perday"><button type="button" class="link-btn" data-df="perday">${each ? 'Le même horaire tous les jours' : 'Un horaire différent selon les jours'}</button></p>` : ''}</fieldset>
      <fieldset class="df-set"><legend>Les pauses</legend>
        <div class="seg" role="radiogroup" aria-label="Les pauses">${[['0', 'Quand je veux'], ['1', 'Régulières']].map(([v, t]) => `<button type="button" role="radio" aria-checked="${!!d.work === (v === '1')}" class="seg-btn${!!d.work === (v === '1') ? ' active' : ''}" data-df="breaks" data-v="${v}">${t}</button>`).join('')}</div>
        ${d.work ? `<p class="df-breaks"><select class="form-control" data-df-set="rest" aria-label="Durée de la pause">${opt(REST_CHOICES, d.rest)}</select> toutes les <select class="form-control" data-df-set="work" aria-label="Temps d'écriture entre deux pauses">${opt(WORK_CHOICES, d.work)}</select></p>` : ''}</fieldset>
      <fieldset class="df-set"><legend>Quand c'est fini</legend>
        <label class="check-row"><input type="checkbox" data-df-set="sound"${d.sound ? ' checked' : ''} /> Jouer trois notes</label>
        ${canNotify() ? `<label class="check-row"><input type="checkbox" data-df-set="notif"${notifies() ? ' checked' : ''} /> M'envoyer une notification si je suis dans un autre logiciel</label>` : ''}</fieldset>
      <button type="button" class="btn btn-neutral btn-block" data-df="export">${icon('calendar', 'ic-sm')}Mettre ces séances dans mon agenda</button>
      <p class="form-hint">${esc(typo(ctx.sent() || 'Google Agenda, iPhone, Mac ou Outlook : elles y reviennent chaque semaine, et votre agenda vous prévient.'))}</p>
      ${d.on || s.sessionsOn ? `<p class="df-quit"><button type="button" class="link-btn" data-df="quit">${d.on ? 'Arrêter ce défi' : 'Ne plus prévoir ces séances'}</button></p>` : ''}`;
  }

  function renderSettings(force) {
    const box = $('dfSet');
    if (box && !$('defiModal').classList.contains('hidden')) fillBlock(box, settingsHTML(), force);
  }

  /** Des séances à cette heure-là : à partir de maintenant, le calendrier les annonce. L'horaire propre à un jour est gardé si l'heure commune ne change pas. */
  function plan(time) {
    const s = st();
    const g = sessionGroups(s)[0];
    if (!s.sessionsOn || !g || g.time !== time) setSlots(s, 'all', time, g ? g.minutes : s.sessionMinutes, true);
    s.sessionsOn = true;
    placeExtras(s);
  }

  function setMinutes(m) {
    const s = st();
    const v = clamp(Math.round(m), SESSION_MIN, SESSION_MAX);
    s.sessionMinutes = v;
    s.slots = s.slots.map(x => [x[0], x[1], v]).filter(x => x[1] !== s.sessionTime);
    // Le chrono en route suit le nouveau temps visé, sans reprendre les minutes déjà écrites
    if (s.chrono && s.chrono.day === todayKey()) {
      if (s.chrono.at && !s.chrono.room) { wake(true); if (!settle() && s.chrono && s.chrono.at) { keep(Date.now()); s.chrono.at = Date.now(); } }
      if (s.chrono) s.chrono.goal = minutesOf(s.chrono.day) * 60;
    }
  }

  /* ---------- Les gestes ---------- */

  const DO = {
    wish: v => { wish = Number(v); render(); const b = $('dfHero').querySelector('.df-dur.on'); if (b) b.focus({ preventScroll: true }); },
    accept: () => {
      const s = st();
      setMinutes(wish || Number($('dfHero').querySelector('.df-dur.on').dataset.v));
      const at = $('dfHour');
      if (at) plan(/^\d{2}:\d{2}$/.test(at.value) ? at.value : likelyHour(s));
      s.daily.on = true;
      s.daily.since = todayKey();
      wish = 0;
      hour = '';
      ctx.changed();
      check();
      const b = $('dfHero').querySelector('.btn');
      if (b) b.focus({ preventScroll: true });
    },
    start: () => start(),
    more: () => start(15),
    room: () => ctx.room.open(),
    roomLeave: () => ctx.room.leave(),
    skip: () => { wake(true); if (settle()) return; const s = st(); if (s.chrono && s.chrono.at && !inRoom()) { keep(Date.now()); s.chrono.at = Date.now(); phase = 'work'; ctx.changed(); } },
    pause: () => pause(),
    stop: () => stop(),
    write: () => ctx.write(),
    doc: () => ctx.doc().go(),
    where: v => { st().daily.where = v; ctx.changed(true); const b = $('dfHero').querySelector(`[data-df="where"][data-v="${v}"]`); if (b) b.focus({ preventScroll: true }); },
    joker: () => ctx.joker(),
    log: () => ctx.log().go(),
    share: () => { const k = clockOf(st(), Date.now()); const n = ctx.streak().count; ctx.share.go(typo(`Défi réussi : ${said(k.secs)} d'écriture aujourd'hui${n > 1 ? `, ${n} jours de suite` : ''}.`)); },
    settings: () => {
      // Pas encore de défi ni de séance : la durée choisie sur la carte suit dans les réglages
      const s = st();
      const on = !s.daily.on && !s.sessionsOn && $('dfHero') && $('dfHero').querySelector('.df-dur.on');
      if (on) { setMinutes(wish || Number(on.dataset.v)); ctx.changed(true); }
      openSettings();
    },
    export: () => { if (!st().sessionsOn) { plan(hour || likelyHour(st())); ctx.changed(true); } closeModal('defiModal'); ctx.exportDays(); },
    dur: v => { setMinutes(Number(v)); if (!st().daily.on) wish = Number(v); ctx.changed(true); renderSettings(); },
    wd: v => {
      const s = st();
      const x = Number(v);
      const on = s.writingDays.includes(x);
      if (on && s.writingDays.length === 1) { toast('Gardez au moins un jour d\'écriture.', 'warn'); return; }
      setWritingDays(s, on ? s.writingDays.filter(y => y !== x) : [...s.writingDays, x]);
      ctx.changed(true);
      renderSettings();
    },
    perday: () => {
      const s = st();
      const each = perDay === null ? sessionGroups(s).length > 1 : perDay;
      perDay = !each;
      if (!each && !s.sessionsOn) setSlots(s, 'all', hour || likelyHour(s), s.sessionMinutes);     // chaque jour part de l'heure affichée
      if (each && s.slots.length) { const g = sessionGroups(s)[0]; setSlots(s, 'all', g.time, g.minutes); ctx.changed(true); }
      renderSettings(true);
    },
    breaks: v => { const d = st().daily; d.work = v === '1' ? d.work || 25 : 0; d.rest = d.work ? d.rest || 5 : 0; pace(); renderSettings(true); },
    quit: () => {
      const s = st();
      const restore = ctx.undo();
      if (!inRoom()) {
        settle();
        if (s.chrono && s.chrono.at) keep(Date.now());
        s.chrono = null;
      }
      const was = s.daily.on;
      s.daily.on = false;
      s.sessionsOn = false;                               // ses rendez-vous s'en vont avec lui : plus rien n'est attendu à cette heure-là
      closeModal('defiModal');
      ctx.changed();
      toast(was ? 'Défi arrêté : plus de séance prévue. Votre série reste.' : 'Plus de séance prévue. Vos jours d\'écriture restent.', '', { undo: true, action: { label: 'Annuler', fn: () => restore(was ? 'Défi repris.' : 'Séances remises.') } });
    },
  };

  /** Les pauses changent pendant que le chrono tourne : ce qui est écrit est noté, et on repart de maintenant. */
  function pace() {
    const s = st();
    settle();
    if (s.chrono && !s.chrono.room) {
      if (s.chrono.at) { keep(Date.now()); s.chrono.at = Date.now(); }
      s.chrono.work = s.daily.work;
      s.chrono.rest = s.daily.rest;
    }
    ctx.changed(true);
  }

  function onClick(e) {
    const b = e.target.closest('[data-df]');
    if (b && DO[b.dataset.df]) DO[b.dataset.df](b.dataset.v);
  }

  async function onSet(e) {
    const el = e.target;
    const s = st();
    if (el.dataset.set) {
      const box = el.closest('.ag-slot');
      const time = box.querySelector('[data-set="time"]').value;
      if (!/^\d{2}:\d{2}$/.test(time)) return;           // heure effacée : on garde la précédente
      setSlots(s, el.dataset.v, time, clamp(parseInt(box.querySelector('[data-set="dur"]').value, 10) || 60, SESSION_MIN, SESSION_MAX), true);
      s.sessionsOn = true;
      placeExtras(s);
      ctx.changed(true);
      return;
    }
    const what = el.dataset.dfSet;
    if (what === 'time') {
      if (!/^\d{2}:\d{2}$/.test(el.value)) return;
      if (!s.daily.on && !s.sessionsOn) { hour = el.value; ctx.changed(true); return; }       // retenue pour le défi que l'on s'apprête à relever
      plan(el.value);
      ctx.changed(true);
    } else if (what === 'work' || what === 'rest') {
      s.daily[what] = Number(el.value);
      pace();
    } else if (what === 'sound') {
      s.daily.sound = el.checked;
      ctx.changed(true);
      if (el.checked) { tune(); ring('end'); }
    } else if (what === 'notif') {
      if (el.checked && !await askNotify()) el.checked = false;
      ctx.set(NOTIF, el.checked ? '1' : '');
    }
  }

  function openSettings() {
    perDay = null;
    openModal('defiModal');
    renderSettings(true);
  }

  /* ---------- Affichage ---------- */

  let root = null;
  function mount(el) {
    if (root === el) return;
    root = el;
    root.addEventListener('click', onClick);
    root.addEventListener('change', e => { if (e.target.id === 'dfHour' && /^\d{2}:\d{2}$/.test(e.target.value)) hour = e.target.value; });
  }

  /** Redessine ce qui est à l'écran, et remet le chrono en marche s'il tourne. */
  function render() {
    if (!ctx.uid()) return;
    const s = st();
    check();
    if (root && ctx.showing()) {
      const hero = $('dfHero');
      if (!s.daily.on && !s.chrono) {
        hero.className = 'df';
        fillBlock($('dfBody'), inviteHTML());
      } else {
        const v = scene();
        hero.className = `df ${v.look || ''}`;
        fillBlock($('dfBody'), heroHTML(v));
        const k = clockOf(s, Date.now());
        turn(isWon(k.day) && !s.chrono ? 1 : k.secs / k.goal);
      }
      const week = weekHTML();
      $('dfWeek').classList.toggle('hidden', !week);
      fillBlock($('dfWeek'), week);
    }
    renderSettings();
    shown = '';
    tick();
  }

  /** Le bouton du chrono dans la barre de l'éditeur : lancer, mettre en pause, reprendre. */
  function toggle() {
    const c = st().chrono;
    if (inRoom()) { ctx.room.open(); return; }
    if (!c && isWon(todayKey())) { ctx.open(); return; }
    if (c && c.at) { if (clockOf(st(), Date.now()).phase === 'rest') DO.skip(); else pause(); } else start();
  }

  const box = $('defiModal');
  box.addEventListener('click', onClick);
  box.addEventListener('change', onSet);
  // Un champ que l'on règle n'est pas redessiné sous les doigts : la fenêtre se met à jour quand on en sort
  box.addEventListener('focusout', () => setTimeout(() => { if ($('dfSet')._late) renderSettings(); }, 0));
  window.addEventListener('online', () => { if (ctx.uid() && (pending || overdue(Date.now()))) readBack(); });
  document.addEventListener('visibilitychange', () => {
    if (!ctx.uid()) return;
    if (!document.hidden) { wake(); render(); if (pending) readBack(); } else { beat(Date.now()); tick(); }
  });
  window.addEventListener('pagehide', () => { if (ctx.uid()) beat(Date.now()); });

  return {
    mount, render, line, toggle, openSettings, wake, enter, exit, inRoom, canNotify, askNotify, notify,
    /** Lance le chrono pour tant de minutes, avec ou sans défi du jour. */
    launch: minutes => start(minutes),
    /** La pastille du chrono, la ligne du tableau de bord : là où se passe ce que l'on a en cours. */
    go() { if (inRoom()) ctx.room.open(); else ctx.open(); },
    /** Le compte se ferme : plus rien ne tourne ici. */
    reset() {
      clearTimeout(timer);
      clearTimeout(again);
      readAt = 0;
      reading = null;
      pending = null;
      if (worker) worker.postMessage(-1);
      hold(false);
      phase = '';
      shown = '';
      wish = 0;
      hour = '';
      perDay = null;
      fresh = false;
      $('chronoPill').classList.add('hidden');
    },
    /** On quitte la page : la fête est finie. */
    leave() { fresh = false; },
    say: sayWhen,
  };
}
