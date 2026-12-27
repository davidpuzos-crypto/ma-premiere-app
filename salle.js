/* ============================================================
   SALLE — un salon d'écriture, une fois dedans
   La fenêtre de discussion (promo.js) est aussi celle d'un salon. Ce module y dessine tout ce qui n'est pas la discussion :
     • l'en-tête (#tkRoom) : le chrono de tout le monde, où l'on en est, et le bouton qui mène à son texte ;
     • la table (#tkDesk) : l'objectif que l'on se donne, si l'on veut, puis les personnes présentes et le leur. À la fin,
       ce que l'on en dit, une question à la fois, et une seule suite ;
     • la discussion, repliée pendant que l'on écrit (#tkHush) : elle s'ouvre avant l'heure, à la pause et à la fin.
   La fin d'un salon reste affichée là où l'on écrit et sur le tableau de bord jusqu'à ce que l'on y réponde (voir « over »).

   Il tient à jour ma ligne dans la base : un signe de vie de temps en temps, mon objectif, ce que j'ai écrit. Tant que les
   règles de la base ne connaissent pas ces lignes, l'objectif reste sur l'appareil, et l'écran ne promet rien d'autre.

   Il ne sait pas ce qu'est une publication : ensemble.js lui décrit la salle, avec son chemin dans la base (voir « room »).
   Une salle qui vivrait ailleurs que dans posts/{salon} n'a qu'à se décrire pareil.
============================================================ */
import { todayKey } from './core.js';
import { fillBlock, fmtDuration, fmtHour } from './agenda.js';
import { roomClock, fmtClock } from './chrono.js';
import { EARLY, GOALS, GONE, sayGoal, sayTally, signEvery } from './salons.js';
import { cleanLine, LIMITS } from './social.js';
import { typo } from './humour.js';

const MIN = 60000;
const SETTLE = 20000;               // le temps de s'installer : l'objectif choisi aussitôt part avec le premier signe, en une écriture
const END_KEPT = 18 * 60 * MIN;     // une fin à laquelle on n'a pas répondu s'affiche encore le lendemain matin, pas au-delà
const LINE_KEPT = 6 * 60 * MIN;     // ma ligne reste quelques heures après la séance, pour le total ; ensuite je l'efface
const TOGETHER = 300;               // cinq minutes d'écriture : on a vraiment écrit avec les autres
const OFTEN = 3;                    // à partir de trois fois, on me le dit
const DEEDS = [['fait', 'C\'est fait'], ['partie', 'Ça avance'], ['non', 'Pas cette fois']];

/** « 55 min », « 1 h 05 », « moins d'une minute ». */
export const said = secs => (secs < 60 ? 'moins d\'une minute' : fmtDuration(Math.floor(secs / 60)));
/** Une heure du jour : « 20 h 30 ». */
export const hour = ms => { const d = new Date(ms); return fmtHour(`${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`); };
const cap = t => (t ? t[0].toUpperCase() + t.slice(1) : '');

/**
 * ctx, donné par ensemble.js :
 *   room()      la salle que montre la fenêtre, ou null :
 *                 { id, base (son chemin dans la base), start, end, len, mine (j'y écris), said (messages échangés), of (« au rendez-vous de… », ou ''),
 *                   here(lignes) les personnes présentes, moi compris, wrote (toutes celles qui y ont écrit) }
 *   mine()      celle où j'écris, que sa fenêtre soit ouverte ou non, ou null ;  baseOf(id)  le chemin d'une salle que je n'ai plus sous la main
 *   next(fin)   la suite à proposer : { say, act (un bouton) } ;  openEnd()  montrer la fin du dernier salon
 *   changed()   ce qui s'affiche ailleurs est à redessiner ;  busy()  un geste est en cours : ses boutons sont grisés
 *   act(geste, valeur, texte, classe, icône)     un bouton ; ses gestes sont dans ensemble.js, et dans « acts » pour ceux d'ici
 *   name()      mon pseudonyme, tel que publié ;  quiet()  mon avancement est-il pour moi ?
 *   talk        la discussion : { toEnd(), quiet()  son mot, quand elle est vide, a changé }
 *   clock       le chrono : { text(), log(fin), pages(jour) }     social, ui, me, canWrite, who, need, names, face, isMuted, get, set : voir ensemble.js
 */
export function createSalle(ctx) {
  const { social, clock, ui, act } = ctx;
  const { esc, icon } = ui;
  const $ = id => document.getElementById(id);
  const warn = e => console.warn('Salle :', e);
  const now = () => social.now();

  let owner = '', kept = null;      // ce que cet appareil retient de mes salons (voir mem)
  const known = new Map();          // les lignes des salles : { identifiant: { lines, at (quand on les a lues) } }
  let shut = false;                 // la base ne connaît pas ces lignes : on n'en demande plus, et l'on n'en promet pas
  let heard = '';                   // la salle dont je suis les lignes en direct
  let unhear = () => {};
  let was = '';                     // la salle et le moment affichés au passage d'avant
  let asking = true;                // la question de l'objectif est à l'écran
  let own = null;                   // « Autre chose » : ce qui est écrit dans son champ ; null : il n'est pas ouvert
  let open = false;                 // la discussion, ouverte à la main pendant que l'on écrit
  let read = 0;                     // combien de messages y avaient été dits, la dernière fois qu'elle était dépliée
  let head = '';                    // ce que montre l'en-tête, pour ne redessiner que ce qui change

  /* ---------- Ce que l'appareil retient ---------- */

  const KEY = () => `jdb_salle_${ctx.me()}`;
  /**
   * place : ma place { id, base, day, from (pages de ce jour en arrivant), b (objectif), due (prochain signe) } ;
   * fin : le dernier salon fini, tant qu'il reste quelque chose à en dire (voir ended) ;
   * left : mes lignes à effacer plus tard [{ base, at }] ; met : { identifiant: combien de fois nous avons écrit ensemble }.
   */
  function mem() {
    if (!kept || owner !== ctx.me()) {
      owner = ctx.me();
      let x = null;
      try { x = JSON.parse(ctx.get(KEY()) || 'null'); } catch { /* illisible : on repart de rien */ }
      x = x && typeof x === 'object' ? x : {};
      kept = { place: x.place || null, fin: x.fin || null, left: Array.isArray(x.left) ? x.left : [], met: x.met || {} };
    }
    if (kept.fin && now() - kept.fin.start - kept.fin.len * MIN > END_KEPT) kept.fin = null;
    return kept;
  }
  const save = () => ctx.set(KEY(), JSON.stringify(kept));
  // Répondu dans un autre onglet : ici aussi, il n'y a plus rien à demander
  window.addEventListener('storage', e => { if (kept && e.key === KEY()) { kept = null; ctx.changed(); } });

  /** Ma place dans le salon où j'écris, ou null. Elle se crée en y entrant, ou en rouvrant le Journal sur un autre appareil. */
  function place() {
    const r = ctx.mine();
    if (!r) return null;
    const m = mem();
    if (!m.place || m.place.id !== r.id) {
      const day = todayKey();
      m.place = { id: r.id, base: r.base, day, from: clock.pages(day), b: '', due: Date.now() + SETTLE };
      m.fin = null;
      save();
    }
    return m.place;
  }

  /* ---------- Les lignes de la salle ---------- */

  const linesOf = id => (known.get(id) || {}).lines || null;
  const learn = (id, lines) => known.set(id, { lines, at: Date.now() });
  /** Les règles de la base ne connaissent pas ces lignes (ou elle ne répond plus) : l'objectif reste ici, et on ne redemande pas. */
  function refuse(e) {
    shut = true;
    known.clear();
    if (e && e.code === 'permission-denied') { mem().left = []; save(); } else warn(e);
    paint();
  }
  /** On ne suit en direct que la salle que l'on regarde : fenêtre fermée ou onglet caché, plus rien n'est lu. */
  function follow(r) {
    const id = r && !shut && !document.hidden && ctx.canWrite() && (now() < r.end || isEnd(r)) ? r.id : '';
    if (id === heard) return;
    unhear(); unhear = () => {};
    heard = id;
    if (!id) return;
    unhear = social.watchHere(r.base, {
      lines(all) {
        learn(id, all);
        const p = mem().place, l = all[ctx.me()];
        if (p && p.id === id && !p.b && l && l.b) { p.b = l.b; asking = false; save(); }      // choisi sur mon autre appareil
        paint();
      },
      error(e) { heard = ''; unhear = () => {}; refuse(e); },
    });
  }
  /**
   * Qui est vraiment dans ce salon, que l'on voit sans l'avoir ouvert ? Ses lignes sont lues une fois, puis au plus toutes les
   * douze minutes ; pas au début, où personne n'a encore pu se taire aussi longtemps.
   */
  async function look(r) {
    const got = known.get(r.id);
    if (shut || heard === r.id || !ctx.canWrite() || now() < r.start + GONE - (r.of ? EARLY : 0) || (got && Date.now() - got.at < GONE)) return;
    learn(r.id, got ? got.lines : null);
    try { learn(r.id, await social.readHere(r.base)); ctx.changed(); }
    catch (e) { if (e && e.code === 'permission-denied') refuse(e); else warn(e); }
  }
  /** Les personnes que l'on montre : moi d'abord, puis celles qui ont donné signe de vie. */
  function people(r) {
    const others = r.here(linesOf(r.id)).filter(u => u !== ctx.me());
    return r.mine ? [ctx.me(), ...others] : others;
  }

  /** Écrit ma ligne ; le prochain signe attendra d'autant. n : combien nous sommes, à peu près. */
  function say(p, more, n = 1) {
    if (shut) return;
    const m = mem();
    p.due = Date.now() + signEvery(n);
    if (!m.left.some(x => x.base.join() === p.base.join())) m.left.push({ base: p.base, at: Date.now() });
    save();
    // Refusée alors que la lecture ne l'est pas : l'annonce du salon n'est plus là, il n'y a plus personne à prévenir
    social.sayHere(p.base, ctx.name(), more).catch(e => { if (e && e.code === 'permission-denied') p.due = Infinity; else warn(e); });
  }
  /** Je suis toujours là : au plus une fois toutes les cinq minutes, et seulement si la page est sous mes yeux. */
  function sign() {
    const p = ctx.me() && ctx.canWrite() ? place() : null;
    if (p && Date.now() >= p.due && !document.hidden && navigator.onLine) say(p, p.b ? { b: p.b } : {}, ctx.mine().here(null).length);
  }
  /** Je m'en vais avant la fin : ma ligne aussi. */
  function leave() {
    const p = mem().place;
    if (!p) return;
    kept.place = null;
    erase(p.base).catch(warn);
  }
  /** Efface une de mes lignes, si j'en ai écrit une là. */
  async function erase(base) {
    const m = mem(), key = base.join();
    save();
    if (!m.left.some(x => x.base.join() === key)) return;
    // Refusé : cette ligne n'a jamais pu s'écrire, il n'y a rien à effacer
    try { await social.leaveHere(base); } catch (e) { if (!e || e.code !== 'permission-denied') throw e; }
    m.left = m.left.filter(x => x.base.join() !== key);
    save();
  }
  /** Au retour, quelques heures plus tard : le total n'intéresse plus personne, mes lignes s'effacent. */
  async function tidy() {
    const p = mem().place;
    for (const x of mem().left.filter(l => Date.now() - l.at > LINE_KEPT && !(p && p.base.join() === l.base.join()))) await erase(x.base);
  }

  /* ---------- La fin ---------- */

  const isEnd = r => { const f = ctx.me() && mem().fin; return !!f && f.id === r.id; };
  /**
   * Le chrono est au bout. On garde ce qu'il reste à en dire : { id, base, start, len, secs, won, day, had, b (mon objectif), f (ce que
   * j'en ai dit), p (mes pages), met (avec qui) }. Mes nombres partent avec ma ligne, sauf si mon avancement est pour moi.
   */
  function ended({ room, secs, won, day, had }) {
    const m = mem(), p = m.place && m.place.id === room.id ? m.place : null;
    m.fin = {
      id: room.id, base: p ? p.base : ctx.baseOf(room.id), start: room.start, len: room.len, secs, won, day, had, b: p ? p.b : '', f: '',
      p: p && p.day === day ? Math.max(0, Math.round((had - p.from) * 10) / 10) : 0, met: [],
    };
    m.place = null;
    save();
    tell();
  }
  function tell() {
    const f = mem().fin;
    if (!f || ctx.quiet() || f.secs < 60 || now() - f.start > (f.len + 30) * MIN) return;
    say(f, { mn: Math.min(240, Math.floor(f.secs / 60)), ...(f.p > 0 ? { p: Math.min(99, f.p) } : {}) });
  }
  /** Avec qui j'ai écrit, une fois la liste du salon relue : une fois de plus ensemble. */
  function company(uids) {
    const m = mem(), f = m.fin;
    if (!f || f.met.length) return;
    f.met = uids;
    if (f.secs >= TOGETHER) for (const u of uids) m.met[u] = (m.met[u] || 0) + 1;
    m.met = Object.fromEntries(Object.entries(m.met).sort((a, b) => b[1] - a[1]).slice(0, 60));
    save();
  }
  /** Ce qui reste à dire du dernier salon, là où l'on écrit et sur le tableau de bord : { text, short, act, go, close }, ou null. */
  function over() {
    const f = ctx.me() ? mem().fin : null;
    if (!f || f.shut || (f.b ? f.f : f.seen)) return null;
    const short = `Salon terminé${f.secs >= 60 ? ` : ${said(f.secs)}` : ''}`;
    return { text: `${short}${f.secs >= 60 ? ' d\'écriture' : ''}.`, short, act: 'Dire où j\'en suis', go: ctx.openEnd, close() { f.shut = true; save(); ctx.changed(); } };
  }
  /** Une question à la fois : l'objectif, les pages s'il y en a à noter, puis la suite. */
  function endHTML() {
    const m = mem(), f = m.fin;
    if (!f.seen) { f.seen = true; save(); }
    if (f.b && !f.f) return `<p class="sl-ask">${esc(sayGoal(f.b))}</p><div class="sl-three">${DEEDS.map(([v, t]) => act('deed', v, t, 'btn btn-neutral')).join('')}</div>`;
    const count = f.secs < 120 ? '' : f.secs < 3600 ? ` Vos ${said(f.secs)} comptent.` : ' Votre temps compte.';
    const word = { fait: 'Bravo, c\'est fait.', partie: `C'est déjà ça.${count}`, non: `Cela arrive.${count}` }[f.f] || '';
    const log = f.skip ? null : clock.log(f);
    if (log) return `<p class="sl-ask">${esc(word || 'Et vos pages ?')}</p><div class="sl-go">${act('log', '', log.label, 'btn btn-primary', 'pencil')}${act('skip', '', 'Plus tard', 'link-btn')}</div>`;
    // Le total ne s'écrit que si les nombres existent : ceux des autres, dans leurs lignes, et les miens
    const theirs = Object.entries(linesOf(f.id) || {}).filter(([u]) => u !== ctx.me() && !ctx.isMuted(u)).map(x => x[1]);
    const often = f.met.filter(u => m.met[u] >= OFTEN && ctx.who(u) && !ctx.isMuted(u)).sort((a, b) => m.met[b] - m.met[a])[0];
    const facts = [sayTally([...theirs, { mn: f.secs / 60, p: f.p }]), often ? `Vous avez déjà écrit ${m.met[often]} fois avec ${ctx.who(often)}.` : ''].filter(Boolean).join(' ');
    const next = ctx.next(f);
    return `${word ? `<p class="sl-ask">${esc(word)}</p>` : ''}${facts ? `<p class="sl-facts">${esc(facts)}</p>` : ''}
      <div class="sl-next">${next.say ? `<p>${esc(next.say)}</p>` : ''}${next.act}</div>`;
  }

  /* ---------- L'en-tête ---------- */

  function headHTML(r, k, there) {
    const others = there.filter(u => u !== ctx.me());
    const { phase } = k;
    let title, sub, acts = '';
    if (phase === 'done') {
      const f = isEnd(r) ? mem().fin : null;
      title = 'Salon terminé';
      sub = f ? `${said(f.secs)} d'écriture${f.met.length ? `, avec ${ctx.names(f.met)}` : ''}.${f.won ? ' Défi du jour réussi.' : ''}`
        : r.wrote.length > 1 ? `${r.wrote.length} personnes y ont écrit.` : r.wrote[0] === ctx.me() ? 'Vous y avez écrit.' : `${ctx.names(r.wrote)} y a écrit.`;
      if (!f) acts = act('hall', '', 'Ouvrir un salon', 'btn btn-primary', 'users');
    } else if (r.mine) {
      const first = r.wrote.length < 2;                       // jamais « personne » : j'ouvre la salle, et l'on peut venir
      const t = clock.text();
      const goal = asking ? '' : cap((place() || {}).b || '');           // ce que j'écris : c'est le titre de ma séance
      title = phase === 'rest' ? 'C\'est la pause' : goal || (first ? 'Vous ouvrez la salle' : phase === 'wait' ? `On commence à ${hour(r.start)}` : 'On écrit');
      sub = [phase === 'rest' ? `On reprend à ${hour(k.until)}.` : phase === 'wait' && (goal || first) ? `On commence à ${hour(r.start)}.` : '',
        !others.length ? `On peut vous rejoindre jusqu'à ${hour(r.end)}.` : phase === 'work' ? `Jusqu'à ${hour(r.end)}.` : ''].filter(Boolean).join(' ');
      // À la pause, plus rien n'appelle ici : c'est le moment de se parler
      acts = (t ? act('text', '', t.label, `btn ${phase === 'rest' ? 'df-ghost' : 'btn-primary'}`, t.icon) : '') + (others.length ? '' : act('invite', r.id, 'Inviter', 'btn df-ghost', 'share'));
    } else {
      title = phase === 'wait' ? `On commence à ${hour(r.start)}` : phase === 'rest' ? 'C\'est la pause' : 'On écrit';
      sub = `${[others.length ? ctx.names(others) : '', r.of].filter(Boolean).join(', ') || 'La salle est ouverte'}, jusqu'à ${hour(r.end)}.`;
      acts = act('enter', r.id, 'Rejoindre', 'btn btn-primary', 'play');
    }
    const unit = phase === 'wait' ? 'début dans' : phase === 'rest' ? 'reprise dans' : k.until < r.end ? 'pause dans' : 'fin dans';
    return `<div class="sl-dial df-dial">
        <svg class="df-ring" viewBox="0 0 120 120" aria-hidden="true"><circle class="df-tr" cx="60" cy="60" r="54"/><circle class="df-fi" id="slFill" cx="60" cy="60" r="54" pathLength="100"/></svg>
        <p class="df-num" role="timer" aria-live="off">${phase === 'done' ? `<b id="slNum">${icon('check', 'ic-lg')}</b>` : `<span>${unit}</span><b id="slNum"></b>`}</p>
      </div>
      <div class="sl-say"><p class="sl-title${title.length > 24 ? ' long' : ''}" tabindex="-1">${esc(title)}</p>${sub ? `<p class="sl-sub">${esc(cap(sub))}</p>` : ''}${acts ? `<div class="df-acts">${acts}</div>` : ''}</div>`;
  }

  /* ---------- La table : mon objectif, les personnes présentes et le leur ---------- */

  function askHTML(r, p) {
    const chip = (name, v, text, on) => act(name, v, text, `df-chip${on ? ' on' : ''}`);
    const chips = `<div class="df-chips sl-goals">${GOALS.map(g => chip('goal', g, g, own === null && g === p.b)).join('')}${chip('other', '', 'Autre chose', own !== null)}</div>`;
    const field = own === null ? '' : `<div class="sl-own"><input type="text" class="form-control" id="slOwn" maxlength="${LIMITS.goal}" value="${esc(own)}" autocomplete="off" enterkeyhint="done" placeholder="En quelques mots" aria-label="Qu'allez-vous écrire ?" />${act('mine', '', 'Valider', 'btn btn-neutral')}</div>`;
    // Rien n'est promis avant que la base ait répondu
    const who = shut ? ', pour vous' : linesOf(r.id) ? ', la promo peut le voir' : '';
    return `<section class="sl-aim"><p class="sl-ask">Qu'allez-vous écrire ?</p>${chips}${field}<p class="form-hint">Facultatif${who}.</p></section>`;
  }
  const whoHTML = (name, b) => `<span class="sl-who"><b>${esc(name)}</b>${b ? ` <span>${esc(b)}</span>` : ''}</span>`;
  /** Une personne : son visage, son nom, ce qu'elle écrit. Un toucher ouvre sa fiche, d'où l'on peut la masquer ou la signaler. */
  function rowHTML(u, line) {
    const name = ctx.who(u) || 'Membre';
    return `<li><button type="button" class="sl-row" onclick="openFellow('${esc(u)}')">${ctx.face(u, name)}${whoHTML(name, line && cap(line.b))}</button></li>`;
  }
  function deskHTML(r, k, there) {
    if (k.phase === 'done') return isEnd(r) ? endHTML() : '';
    const all = linesOf(r.id) || {}, others = there.filter(u => u !== ctx.me());
    ctx.need(others);
    const rows = others.map(u => rowHTML(u, all[u])).join('');
    if (!r.mine) return rows && `<ul class="sl-list sl-people">${rows}</ul>`;
    // Mon objectif se lit en tête : la table montre les autres
    const p = place();
    return `${asking ? askHTML(r, p) : ''}${rows ? `<ul class="sl-list sl-people">${rows}</ul>` : ''}
      <p class="sl-links">${asking ? '' : act('aim', '', p.b ? 'Changer d\'objectif' : 'Me donner un objectif', 'link-btn')}${others.length ? act('invite', r.id, 'Inviter', 'link-btn') : ''}${act('leave', '', 'Quitter le salon', 'link-btn')}</p>`;
  }

  /* ---------- Ce qui s'affiche ---------- */

  const typing = () => document.activeElement === $('tkText') || !!$('tkText').value.trim();
  /** Le chrono commun, chaque seconde ; le reste seulement quand quelque chose change. */
  function paint() {
    const r = ctx.room();
    const box = $('tkRoom'), desk = $('tkDesk'), hush = $('tkHush'), win = $('talkModal');
    box.classList.toggle('hidden', !r);
    win.classList.toggle('is-salon', !!r);
    follow(r);
    if (!r) {
      desk.classList.add('hidden');
      hush.classList.add('hidden');
      $('tkPublic').classList.add('hidden');
      win.classList.remove('is-hush');
      head = was = '';
      return;
    }
    const k = roomClock(r, now());
    const done = k.phase === 'done';
    const there = people(r);
    const p = r.mine ? place() : null;

    // Un autre moment commence : la discussion se replie quand on se met à écrire, sauf si l'on y écrit ; à la pause, on ne parle plus d'objectif
    const at = `${r.id}|${r.mine}|`, moved = was !== at + k.phase;
    if (moved) {
      if (!was.startsWith(at)) { asking = !!p && !p.b; own = null; open = false; read = 0; }
      else open = k.phase === 'work' && typing();
      if (k.phase === 'rest') { asking = false; own = null; }
      was = at + k.phase;
    }
    // Rien ne s'est dit, et personne à qui parler (ou je n'y suis pas) : pas de discussion du tout. Repliée aussi tant que l'on choisit son objectif
    const mute = !r.said && (done ? r.wrote.length < 2 : !r.mine || there.length < 2);
    const folded = mute || (r.mine && !done && !open && (k.phase === 'work' || asking));
    win.classList.toggle('is-hush', folded);
    hush.classList.toggle('hidden', mute || !(folded || open));
    hush.setAttribute('aria-expanded', String(!folded));
    $('tkPublic').classList.toggle('hidden', folded);
    if (!folded) read = r.said;
    if (p && read > (p.read || 0)) { p.read = read; save(); }          // les miens, et ceux que j'ai lus avant de refermer la fenêtre
    const fresh = r.said - Math.max(read, (p && p.read) || 0);
    const word = !folded ? 'Replier la discussion' : fresh > 0 ? `${fresh} message${fresh > 1 ? 's' : ''}${k.phase !== 'work' ? '' : k.until < r.end ? ' pour la pause' : ' pour la fin'}` : there.length < 2 ? 'Revoir la discussion' : 'Dire un mot aux autres';
    fillBlock(hush, `${icon('bubble', 'ic-sm')}<span>${word}</span>${icon('chevron-down', 'ic-sm')}`);

    const key = [r.id, k.phase, r.mine, !asking && p && p.b, there.join(), r.wrote.length, done && JSON.stringify(mem().fin), [...there, ...r.wrote].map(ctx.who).join(), ctx.busy()].join('|');
    if (key !== head) {
      head = key;
      box.classList.toggle('is-off', k.phase === 'rest' || k.phase === 'wait');
      fillBlock(box, typo(headHTML(r, k, there)), true);
      const hint = typo(done ? 'Un mot sur ce salon ?' : k.phase === 'rest' ? 'Alors, ça avance ?' : 'Un mot aux autres');
      $('tkText').placeholder = hint;
      $('tkText').setAttribute('aria-label', hint);
      ctx.talk.quiet();
    }
    const html = deskHTML(r, k, there);
    desk.classList.toggle('hidden', !html);
    fillBlock(desk, typo(html));
    if (moved && !folded) { if (done) $('tkBody').scrollTop = 0; else if (r.said) ctx.talk.toEnd(); }

    const left = k.until ? (k.until - now()) / 1000 + 0.99 : 0;
    const num = $('slNum');
    if (!done && num.textContent !== fmtClock(left)) num.textContent = fmtClock(left);
    const part = done ? 1 : k.since ? 1 - left * 1000 / (k.until - k.since) : 0;
    const fill = $('slFill');
    if (!fill.dataset.v) { fill.style.transition = 'none'; fill.dataset.v = '1'; requestAnimationFrame(() => { fill.style.transition = ''; }); }
    fill.style.strokeDashoffset = String(100 - Math.max(0, Math.min(1, part)) * 100);
    fill.style.opacity = part > 0.002 ? '1' : '0';
    if (p) sign();
  }

  /* ---------- Les gestes ---------- */

  /** Le doigt, ou le lecteur d'écran, va sur ce qui vient d'apparaître. */
  const focusOn = sel => { const el = document.querySelector(sel); if (el) el.focus({ preventScroll: true }); };
  function setGoal(text) {
    const p = place();
    if (!p) return;
    const b = cap(cleanLine(text, LIMITS.goal));
    if (document.activeElement) document.activeElement.blur();        // le champ s'en va : la table peut se redessiner, le clavier se referme
    asking = false;
    own = null;
    if (b !== p.b) { p.b = b; save(); say(p, { b }, ctx.mine().here(null).length); }
    paint();
    focusOn('#tkRoom .sl-title');
  }
  /** Une réponse donnée, la question d'après prend sa place. */
  function answer(what) {
    Object.assign(mem().fin, what);
    save();
    ctx.changed();
    focusOn('#talkModal:not(.hidden) #tkDesk button, #hallModal:not(.hidden) #hlBody button');
  }
  const acts = {
    goal: setGoal,
    other: () => { own = own || ''; paint(); focusOn('#slOwn'); },
    mine: () => setGoal($('slOwn').value),
    aim: () => { const { b } = place(); asking = true; own = b && !GOALS.includes(b) ? b : null; paint(); focusOn(own !== null ? '#slOwn' : '#tkDesk .df-chip'); },
    hush: () => { open = !open; paint(); if (open) ctx.talk.toEnd(); },
    deed: f => answer({ f }),
    skip: () => answer({ skip: true }),
  };
  $('tkDesk').addEventListener('input', e => { if (e.target.id === 'slOwn') own = e.target.value; });
  $('tkDesk').addEventListener('keydown', e => { if (e.target.id === 'slOwn' && e.key === 'Enter' && !e.isComposing) { e.preventDefault(); acts.mine(); } });

  return {
    paint, sign, look, leave, erase, tidy, ended, company, over, endHTML, acts, linesOf,
    /** La fin du dernier salon, ou null. */
    fin: () => mem().fin,
    /** Des pages notées après coup : elles s'ajoutent à la séance. */
    addPages(n) { const f = mem().fin; if (f && n > 0) { f.p = Math.round((f.p + n) * 10) / 10; save(); tell(); } },
    /** Ce salon ne compte pas : il n'y a rien à en dire. */
    drop() { mem().fin = null; save(); },
    /** On part écrire : la question ne nous attend pas au retour. */
    calm() { asking = false; own = null; },
    /** Suis-je avec quelqu'un, dans la salle que l'on regarde ? */
    together() { const r = ctx.room(); return !!r && people(r).some(u => u !== ctx.me()); },
    /** Un nom que l'on cherchait est arrivé. */
    named() { head = ''; },
    reset() { unhear(); unhear = () => {}; heard = was = head = owner = ''; known.clear(); kept = own = null; shut = open = false; asking = true; },
  };
}
