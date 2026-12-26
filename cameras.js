/* ============================================================
   CAMÉRAS — « Se voir travailler » : dans un salon d'écriture, qui le veut allume sa caméra et voit les autres
   Chargé par ensemble.js quand on entre dans un salon, si l'appareil sait le faire. Les liaisons sont dans visages.js,
   les cartes et le courrier dans social.js ; ici, ce que l'on voit et ce que l'on touche :
     • sous l'en-tête du salon (#tkCams) : une ligne qui dit qui se voit, avec « Allumer ma caméra » ; allumée, les images ;
     • une fenêtre (#camModal) : la première fois, ce que l'on montre et à qui ; puis, toujours, mon image seule avant
       d'apparaître ; et ce que l'on peut faire de l'image de quelqu'un ;
     • un témoin (#camDock), quand la fenêtre du salon est fermée et que ma caméra reste allumée.

   Ce qui ne change jamais : elle ne s'allume que d'un geste, et pour voir, on se montre. Elle se coupe à la fin du chrono,
   en quittant le salon, en changeant de compte, en fermant la page. Et tant que les règles de la base ne connaissent pas
   les caméras, rien ne s'affiche.
============================================================ */
import { PLACES, createVisages, openCamera, closeCamera } from './visages.js';
import { fillBlock } from './agenda.js';
import * as Words from './humour.js';

const KEPT = 'jdb_cam';            // ma carte dans un salon, et à qui j'ai écrit : de quoi tout retirer si la page s'est fermée d'un coup
const AGREED = 'jdb_cam_ok_';      // suivi de mon identifiant : j'ai lu ce que je montre, et à qui
const FOLD = 'jdb_cam_fold';       // la bande d'images, repliée
const SLEPT = 90000;               // l'appareil a dormi : au réveil, la caméra reste coupée
const PATIENCE = 15000;            // la base ne répond pas
const STILL = 60000;               // le salon est-il encore annoncé ? On le vérifie chaque minute, caméra allumée

/** Le Journal est-il installé comme une application ? L'autorisation de la caméra ne se donne pas au même endroit. */
const app = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
/** Ce que l'on dit quand la caméra ne s'ouvre pas : voir « why » dans visages.js ; 'base', la promo n'a pas répondu. */
const WHY = {
  denied: () => (app() ? 'La caméra est refusée pour le Journal. Vous pouvez l\'autoriser dans les réglages de votre appareil, puis réessayer.'
    : 'La caméra est refusée pour ce site. Vous pouvez l\'autoriser dans les réglages du site, à côté de l\'adresse, puis réessayer.'),
  none: () => 'Aucune caméra trouvée sur cet appareil.',
  busy: () => 'La caméra ne répond pas. Si une autre application s\'en sert, fermez-la, puis réessayez.',
  base: () => (navigator.onLine ? 'La promo n\'a pas répondu : votre caméra est restée éteinte. Réessayez dans un instant.' : 'Vous êtes hors ligne : la caméra attend le réseau.'),
};

const cap = t => (t ? t[0].toUpperCase() + t.slice(1) : '');
const soon = p => { let t; return Promise.race([p, new Promise((ok, no) => { t = setTimeout(() => no(new Error('pas de réponse')), PATIENCE); })]).finally(() => clearTimeout(t)); };
/** Une image dans son cadre. « muted » se pose ici : sur un élément créé par un script, l'attribut seul ne suffit pas partout. */
function play(video, stream) {
  video.muted = true;
  if (video.srcObject !== (stream || null)) video.srcObject = stream || null;
  if (stream && video.paused) video.play().catch(() => {});
}
/** Une seule caméra à la fois sur cet appareil. Rend de quoi libérer la place, ou null : un autre onglet l'a prise. */
const claim = () => (!navigator.locks ? Promise.resolve(() => {}) : new Promise(ok => {
  navigator.locks.request('jdb-cam', { ifAvailable: true }, lock => (lock ? new Promise(free => { ok(free); }) : ok(null))).catch(() => ok(() => {}));
}));

/**
 * ctx, donné par ensemble.js :
 *   social, ui               le moteur du fil, les aides de la page
 *   me()                     mon identifiant ; admin()  ai-je la modération ?
 *   room()                   le salon où je suis : { id, phase }, ou null
 *   showing()                sa fenêtre est-elle à l'écran ? back()  l'ouvrir ; together()  y a-t-il quelqu'un d'autre ?
 *   who(uid), need(uids), names(uids), face(uid, nom)   le nom d'un membre, ses initiales
 *   isMuted(uid), mute(uid, nom), unmute(uid)           masquer quelqu'un : la promesse d'un oui, ou d'un non
 *   report({ target, name, post })                      signaler sa caméra
 *   token()                  la promesse du jeton de mon compte, pour ranger en partant
 *   get(clé), set(clé, valeur)
 */
// Ce fichier se charge quand on en a besoin : la page, elle, peut être restée ouverte sur la version d'avant, qui n'a pas encore sayOf
const { typo, sayOf = name => `de ${name}` } = Words;

export function createCameras(ctx) {
  const { social, ui } = ctx;
  const { esc, icon } = ui;
  const $ = id => document.getElementById(id);
  const root = document.documentElement;
  const wide = matchMedia('(min-width: 900px)');
  const warn = e => console.warn('Caméras :', e);

  let room = '';                       // le salon où je suis
  let at = '';                         // celui dont je lis les cartes
  let unwatch = () => {};
  let list = null;                     // ses cartes ; null : pas encore lues
  let shut = false;                    // refusé : ces règles ne connaissent pas les caméras, ou elles sont fermées pour tout le monde
  /* Ma caméra, du premier geste à la coupure : { post, step, free (rendre la place), stream, why (ce qui ne va pas), eyes (le moteur) }.
     step : 'wait' on vérifie, 'first' ce qu'il faut savoir, 'look' je me vois, 'join' la carte se pose, 'on' on me voit. */
  let cam = null;
  let word = null;                     // un ancien message à moi, une fois trouvé : la preuve que demandent les règles
  let checked = '', known = '';        // le salon où on l'a cherché, puis où l'on sait : le bouton ne se montre qu'à qui peut s'en servir
  let note = '';                       // ce que dit la ligne : 'young' il est trop tôt, 'cut' ma caméra s'est coupée, 'mod' la modération l'a coupée
  let whom = '';                       // la personne dont j'ai touché l'image
  let hideMe = false;                  // mon image, cachée à mes propres yeux
  const hidden = new Set();            // je ne veux plus les voir : cela vaut sans attendre la réponse de la base
  let turn = Promise.resolve();        // ce qui reste à ranger dans un salon avant d'y reposer une carte
  let phase = '', last = 0, beat = 0, awake = null, asked = 0;

  const on = () => !!cam && cam.step === 'on';
  const allowed = u => !hidden.has(u) && !ctx.isMuted(u);
  const nameOf = u => ctx.who(u) || 'Membre';
  const act = (name, text, cls, more = '') => `<button type="button" class="${cls}" data-cam="${name}"${more}>${text}</button>`;

  /* ---------- Le salon ---------- */

  /** Les cartes du salon, en direct : tant que sa fenêtre est à l'écran, ou que ma caméra est allumée. */
  function follow(id) {
    if (id === at) return;
    unwatch(); unwatch = () => {};
    at = id; list = null;
    if (!id) return;
    unwatch = social.watchCams(id, {
      cams(all) {
        list = all;
        if (cam && cam.eyes) cam.eyes.cards(all);
        ctx.need(all.map(c => c.uid).filter(u => u !== ctx.me()));
        paint();
      },
      error(e) {
        warn(e);
        shut = true; list = null;
        if (cam) off('shut'); else paint();
      },
    });
  }

  /** Ai-je de quoi allumer la mienne ? Cherché une fois par salon, avant d'en montrer le bouton. */
  async function check(id) {
    checked = id;
    try { word = await soon(social.oldWord()); if (!word && !cam && room === id) note = 'young'; } catch (e) { warn(e); }       // sans réponse, le bouton le dira
    if (room === id) { known = id; paint(); }
  }

  /** Chaque seconde, fenêtre ouverte ou caméra allumée. */
  function tick() {
    const r = ctx.room();
    const t = Date.now();
    if (room !== (r ? r.id : '')) { room = r ? r.id : ''; note = ''; phase = ''; }
    if (cam && room !== cam.post) off('end');                       // le salon est fini, ou je l'ai quitté sur un autre appareil
    else if (on() && t - last > SLEPT) off(r.phase === 'done' ? 'end' : 'camera');
    last = t;
    if (on() && t - asked > STILL) {                                // son annonce est supprimée, par son hôte ou la modération : on ne se filme plus
      const c = cam;
      asked = t;
      pass(c);
      social.getPost(c.post).then(p => { if (!p && cam === c) off('end'); }, () => { /* hors ligne : au tour suivant */ });
    }
    follow(!shut && (cam || ctx.showing()) ? room : '');
    const was = phase;
    phase = r ? r.phase : '';
    if (on() && phase === 'rest' && was && was !== 'rest' && !ctx.showing() && !document.hidden) {
      ui.toast('C\'est la pause. Votre caméra est toujours allumée.', '', { key: 'cam', duration: 9000, action: { label: 'Couper', fn: () => off() } });
    }
    paint();
  }

  /* ---------- Allumer ---------- */

  const agreed = () => ctx.get(AGREED + ctx.me()) === '1' || !!social.state().cam;
  /** « Allumer ma caméra » : ce qu'il faut savoir la première fois, puis mon image. */
  async function light() {
    const r = ctx.room();
    if (!r || cam) return;
    if (!navigator.onLine) { ui.toast(WHY.base(), 'warn'); return; }
    const c = cam = { post: r.id, step: 'wait', free: () => {}, stream: null, why: '', eyes: null };
    note = '';
    paint();
    try {
      await soon(turn);                                             // ma carte d'avant se retire d'abord : effacée après coup, elle emporterait la nouvelle
      const free = cam === c && await claim();
      if (cam !== c) { if (free) free(); return; }
      if (!free) { off(); ui.toast('Votre caméra est déjà allumée dans un autre onglet.', ''); return; }
      c.free = free;
      await soon(social.loadMine(true));                            // qui j'ai masqué, peut-être sur mon autre appareil
      if (await soon(social.camBarred(c.post))) { if (cam === c) { off(); note = 'mod'; paint(); } return; }
      word = word || await soon(social.oldWord());
    } catch (e) {
      warn(e);
      if (cam === c) { off(); ui.toast(navigator.onLine ? 'Impossible pour le moment. Réessayez dans un instant.' : WHY.base(), 'warn'); }
      return;
    }
    if (cam !== c) return;
    if (!word) { off(); note = 'young'; paint(); return; }
    if (agreed()) preview(); else { c.step = 'first'; show(); }
  }
  function agree() {
    if (!$('camOk').checked) { ui.toast('Cochez la case pour confirmer que vous avez 18\u00A0ans ou plus.', 'warn'); $('camOk').focus(); return; }
    ctx.set(AGREED + ctx.me(), '1');
    social.acceptCam().catch(warn);
    preview();
  }
  /** Mon image, que personne d'autre ne voit encore. */
  async function preview() {
    const c = cam;
    c.step = 'look'; c.why = '';
    show();
    try {
      const s = await openCamera();
      if (cam !== c) { closeCamera(s); return; }
      c.stream = s;
      s.getVideoTracks().forEach(t => { t.onended = () => { if (cam === c && c.step === 'look') { c.stream = null; c.why = 'busy'; show(); } }; });
    } catch (e) { warn(e); if (cam !== c) return; c.why = e.why || 'busy'; }
    show();
  }
  /** « Apparaître dans le salon ». */
  async function appear() {
    const c = cam;
    if (!c || c.step !== 'look' || !c.stream) return;
    c.step = 'join';
    $('camBody').querySelectorAll('[data-cam="appear"]').forEach(b => { b.disabled = true; });
    const uid = ctx.me();
    const box = social.camBox(c.post, word);
    const kept = c.kept = { uid, post: c.post, n: '', to: [] };
    const keep = () => ctx.set(KEPT, JSON.stringify(kept));
    pass(c);
    c.eyes = createVisages({
      me: uid, allowed, changed: () => { if (on()) paint(); }, cut: why => { if (cam === c) off(why); },
      box: { ...box,
        enter(n) { kept.n = n; keep(); return box.enter(n); },
        send(to, ...m) { if (!kept.to.includes(to)) { kept.to.push(to); keep(); } return box.send(to, ...m); },
        leave: () => box.leave().then(() => { ctx.set(KEPT, ''); }) },
    });
    try { await soon(c.eyes.start(c.stream)); }
    catch (e) {
      warn(e);
      if (cam !== c) return;
      turn = c.eyes.stop();
      c.eyes = null; c.stream = null; c.step = 'look'; c.why = 'base';
      show();
      return;
    }
    if (cam !== c) return;
    c.step = 'on';
    ui.closeModal('camModal');
    last = asked = Date.now();
    beat = setInterval(tick, 1000);
    hold();
    if (list) c.eyes.cards(list);
    paint();
  }

  /** Le jeton de mon compte, pris d'avance : une page qui se ferme n'a pas le temps de le demander (voir farewellCam). */
  function pass(c) { Promise.resolve(ctx.token()).then(t => { c.pass = t || ''; }, () => { /* sans lui, rangé à la prochaine visite */ }); }

  /* ---------- Couper ---------- */

  /** Tout s'éteint, l'aperçu comme la caméra que l'on voit. why : elle s'est coupée sans moi. Rend la promesse du rangement dans le salon. */
  function off(why = '') {
    const c = cam;
    if (!c) return turn;
    const lit = c.step === 'on' || c.step === 'join';
    cam = null; hideMe = false;
    clearInterval(beat);
    hold();
    if (c.eyes) turn = c.eyes.stop(); else closeCamera(c.stream);
    c.free();
    if (!$('camModal').classList.contains('hidden')) ui.closeModal('camModal');
    note = lit && (why === 'camera' || why === 'gone') ? 'cut' : '';
    paint();
    if (why === 'gone' && lit) gone(c); else if (why && lit) tell(why);
    return turn;
  }
  /** Ma carte n'y est plus : la modération l'a retirée, ou l'on ne me joignait plus, ou je l'ai rallumée sur un autre appareil. */
  async function gone(c) {
    let mod = false;
    try { mod = await soon(social.camBarred(c.post)); } catch { /* exclu·e, ou hors ligne */ }
    if (cam) return;
    if (mod && room === c.post) { note = 'mod'; paint(); }
    tell(mod ? 'mod' : 'gone');
    tidy();                                                         // mon courrier, lui, est peut-être encore là
  }
  /** Dit ce qui s'est passé ; si l'écran était éteint ou l'appli derrière une autre, au retour. */
  function tell(why) {
    if (document.hidden) { document.addEventListener('visibilitychange', () => tell(why), { once: true }); return; }
    if (cam || (why !== 'shut' && ctx.showing())) return;           // la ligne du salon le dit déjà
    const again = { action: { label: 'Rallumer', fn: () => { ctx.back(); light(); } } };
    ui.toast({ full: 'Les six places sont prises. Vous restez dans la discussion.', mod: 'La modération a coupé votre caméra.', shut: 'Les caméras sont fermées pour le moment. La vôtre est coupée.', end: 'Votre caméra est coupée.' }[why] || 'Votre caméra s\'est coupée.', '',
      { key: 'cam', duration: 9000, ...(why === 'camera' || why === 'gone' ? again : {}) });
  }
  /** L'écran reste allumé tant que ma caméra l'est. */
  async function hold() {
    if (!on() || document.hidden) { if (awake) { const a = awake; awake = null; a.release().catch(() => {}); } return; }
    if (awake || !navigator.wakeLock) return;
    try {
      const a = await navigator.wakeLock.request('screen');
      if (!on() || awake) { a.release().catch(() => {}); return; }
      awake = a;
      a.addEventListener('release', () => { if (awake === a) awake = null; });
    } catch { /* batterie faible : l'écran s'éteindra, et la caméra avec */ }
  }
  /** Au retour, après une page fermée d'un coup : ma carte d'alors se retire, sauf si un autre onglet s'en sert. */
  function tidy() {
    let k = null;
    try { k = JSON.parse(ctx.get(KEPT) || 'null'); } catch { /* illisible : rien à ranger */ }
    if (!k || k.uid !== ctx.me() || cam) return;
    turn = claim().then(async free => {
      if (!free) return;
      try { await soon(social.tidyCam(k.post, k.n, Array.isArray(k.to) ? k.to : [])); ctx.set(KEPT, ''); }
      catch (e) { warn(e); if (e && e.code === 'permission-denied') ctx.set(KEPT, ''); }
      free();
    });
  }

  /* ---------- Ne plus voir quelqu'un ---------- */

  function refresh() { if (cam && cam.eyes) cam.eyes.refresh(); paint(); }
  function seeAgain(uid) {
    hidden.delete(uid);
    (ctx.isMuted(uid) ? Promise.resolve(ctx.unmute(uid)) : Promise.resolve()).then(refresh, warn);
  }
  /** L'image se cache d'abord, chez l'un comme chez l'autre ; le reste suit. */
  async function unsee(report) {
    const uid = whom, name = nameOf(uid), post = at;
    if (!uid) return;
    hidden.add(uid);
    refresh();
    ui.closeModal('camModal');
    if (report) {
      ui.toast(`L'image ${sayOf(name)} est cachée.`, '', { key: 'cam', duration: 12000, action: { label: 'Revoir', fn: () => seeAgain(uid) } });
      ctx.report({ target: uid, name, post });
    } else if (await ctx.mute(uid, name)) ui.toast(`Vous ne voyez plus ${name}.`, '', { key: 'cam', action: { label: 'Annuler', fn: () => seeAgain(uid) } });
  }
  async function cutTheirs(u) {
    const uid = u || whom;
    ui.closeModal('camModal');
    const post = at;
    try {
      await social.cutCam(post, uid);
      ui.toast(`La caméra ${sayOf(nameOf(uid))} est coupée.`, '', { key: 'cam', duration: 9000, action: { label: 'Annuler', fn: () => social.uncutCam(post, uid).catch(warn) } });
    } catch (e) { warn(e); ui.toast('Impossible pour le moment.', 'warn'); }
  }

  /* ---------- La fenêtre ---------- */

  const actions = (no, yes) => `<div class="modal-actions">${act('close', no, 'btn btn-neutral')}${yes}</div>`;
  const firstHTML = () => `<p class="cam-p">Votre bureau, vos mains ou vous : cadrez ce que vous voulez.</p>
      <p class="cam-p">Votre image va directement aux personnes du salon. Le Journal ne la voit pas et n'enregistre rien, mais personne ne peut empêcher une capture d'écran. Comme dans tout appel direct, leurs appareils reçoivent votre adresse IP.</p>
      <p class="cam-p">Comptez environ 80\u00A0Mo par heure et par personne vue.</p>
      <label class="check-row"><input type="checkbox" id="camOk" /> J'ai 18\u00A0ans ou plus, et je montre seulement mon travail.</label>
      ${actions('Annuler', act('agree', 'Voir mon image', 'btn btn-primary'))}`;
  function lookHTML(c) {
    if (c.why) return `<p class="cam-p" role="alert">${esc(WHY[c.why]())}</p>${actions('Fermer', act('preview', 'Réessayer', 'btn btn-primary'))}`;
    return `<div class="cam-look">${c.stream ? '<video muted playsinline autoplay disablepictureinpicture aria-label="Mon image"></video>' : '<p>Autorisez la caméra quand votre appareil le demande.</p>'}</div>
      <p class="modal-sub">Personne ne vous voit encore. Ensuite, seules les personnes du salon qui se montrent aussi vous verront.</p>
      ${actions('Annuler', act('appear', 'Apparaître dans le salon', 'btn btn-primary', c.stream ? '' : ' disabled'))}`;
  }
  function whoHTML(name) {
    const row = (what, ic, text, cls = '') => act(what, `${icon(ic)}<span>${text}</span>`, `cm-item ${cls}`);
    return `<div class="cm-list">${row('unsee', 'x', `Ne plus voir ${esc(name)}`)}${row('report', 'flag', 'Signaler')}${ctx.admin() ? row('cut', 'alert', 'Couper sa caméra', 'cm-danger') : ''}</div>
      <p class="form-hint">« Ne plus voir » cache vos deux images l'une à l'autre, et ses publications aussi. ${esc(name)} n'en saura rien.</p>
      <div class="modal-actions">${act('close', 'Fermer', 'btn btn-neutral btn-block')}</div>`;
  }
  /** La modération n'a pas à se montrer pour couper une caméra. */
  const modHTML = seen => `<div class="cm-list">${seen.map(u => act('cut', `${icon('alert')}<span>Couper la caméra ${esc(sayOf(nameOf(u)))}</span>`, 'cm-item cm-danger', ` data-v="${esc(u)}"`)).join('')}</div>
      <p class="form-hint">La personne ne pourra pas la rallumer dans ce salon. Pour l'écarter de la promo, ouvrez sa fiche.</p>
      <div class="modal-actions">${act('close', 'Fermer', 'btn btn-neutral btn-block')}</div>`;
  const seenNow = () => (list || []).map(c => c.uid).filter(u => u !== ctx.me() && allowed(u));
  function fill(title, html) {
    $('camTitle').textContent = title;
    fillBlock($('camBody'), typo(html), true);
    ui.openModal('camModal');
  }
  function show() {
    fill(cam.step === 'first' ? 'Se voir travailler' : 'Votre image', cam.step === 'first' ? firstHTML() : lookHTML(cam));
    const v = $('camBody').querySelector('video');
    if (v) play(v, cam.stream);
  }

  /* ---------- Les images ---------- */

  /** Moi d'abord, puis les autres dans l'ordre d'arrivée. */
  const people = () => [{ uid: ctx.me(), me: true, stream: hideMe ? null : cam.eyes.own() }, ...cam.eyes.faces()];
  /** Une image déjà à l'écran n'est ni recréée ni déplacée : elle clignoterait. */
  function tiles(box, all) {
    const keep = new Set(all.map(p => p.uid));
    for (const el of [...box.children]) if (!keep.has(el.dataset.v)) { play(el.querySelector('video'), null); el.remove(); }
    box.dataset.n = all.length;
    for (const p of all) {
      let el = [...box.children].find(x => x.dataset.v === p.uid);
      if (!el) {
        el = document.createElement(p.me ? 'div' : 'button');
        el.className = `cam-tile${p.me ? ' is-me' : ''}`;
        el.dataset.v = p.uid;
        if (!p.me) { el.type = 'button'; el.dataset.cam = 'who'; el.setAttribute('aria-haspopup', 'dialog'); }
        el.innerHTML = '<span class="cam-im"><span class="cam-face"></span><video muted playsinline autoplay disablepictureinpicture tabindex="-1" aria-hidden="true"></video></span><span class="cam-name"></span>';
        box.append(el);
      }
      const name = p.me ? 'Vous' : nameOf(p.uid);
      const label = el.querySelector('.cam-name');
      if (label.textContent !== name) { label.textContent = name; el.title = name; el.querySelector('.cam-face').innerHTML = ctx.face(p.uid, p.me ? ctx.who(p.uid) || name : name); }
      el.classList.toggle('is-live', !!p.stream);
      el.classList.toggle('is-wait', p.state === 'wait');
      play(el.querySelector('video'), p.stream);
    }
  }

  /** La ligne : ce qu'elle dit, puis ce que l'on peut faire. */
  function offLine() {
    const others = list.filter(c => c.uid !== ctx.me());
    const seen = others.map(c => c.uid).filter(allowed);
    const full = others.length >= PLACES;
    const title = !seen.length ? '<b>Se voir travailler</b>' : `${esc(cap(ctx.names(seen)))} ${seen.length > 1 ? 'se voient travailler.' : 'a allumé sa caméra.'}`;
    const small = note === 'mod' ? 'La modération a coupé votre caméra dans ce salon.' : full ? 'Les six places sont prises. Vous restez dans la discussion.' : note === 'cut' ? 'Votre caméra s\'est coupée.'
      : note === 'young' ? 'La caméra s\'ouvre vingt-quatre heures après votre premier message dans la promo.' : `Facultatif, sans micro.${seen.length ? '' : ' Rien n\'est enregistré.'}`;
    return [`<p>${title}</p><p class="cam-hint">${small}</p>`,
      (ctx.admin() && seen.length ? act('mod', 'Modérer', 'df-link') : '')
        + (full || note === 'young' ? '' : act('light', { cut: 'Rallumer', mod: 'Réessayer' }[note] || 'Allumer ma caméra', 'btn btn-sm df-ghost', cam ? ' disabled' : ''))];
  }
  function onLine() {
    const faces = cam.eyes.faces();
    const lost = faces.filter(f => f.state === 'fail').map(f => f.uid);
    const say = phase === 'rest' ? 'C\'est la pause. Votre caméra est toujours allumée.' : faces.length ? '' : 'Les autres vous voient. Qui le veut allume la sienne.';
    return [`${say ? `<p>${say}</p>` : ''}${lost.length ? `<p>${faces.length > 1 ? `Avec ${esc(ctx.names(lost))} : v` : 'V'}os ${lost.length > 1 ? '' : 'deux '}réseaux ne se laissent pas relier. Vous restez ensemble dans la discussion.</p>` : ''}`,
      `<span class="cam-lit">Caméra allumée</span>${act('off', 'Couper', 'btn btn-sm df-ghost', ' aria-label="Couper ma caméra"')}${lost.length ? act('retry', 'Réessayer', 'df-link') : ''}${act('self', hideMe ? 'Voir mon image' : 'Cacher mon image', 'df-link', ' id="camSelf"')}`];
  }

  /** Une fiche, un signalement ouverts par-dessus le salon cachent « Couper » : le témoin prend le relais. */
  const covered = () => [...document.querySelectorAll('.modal-overlay:not(.hidden)')].some(m => m.id !== 'talkModal' && m.id !== 'camModal');
  /** Dans la fenêtre du salon si on la voit ; sinon, le témoin. */
  function paint() {
    const here = ctx.showing();
    const lit = on();
    const may = here && !!list && !shut && (lit || ctx.together());       // à une seule personne, se montrer n'a pas de sens
    if (may && !word && checked !== room) check(room);
    const line = may && (lit || !!cam || !!word || known === room);
    $('tkCams').classList.toggle('hidden', !line);
    $('tkCams').classList.toggle('is-on', line && lit);
    tiles($('camGrid'), line && lit ? people() : []);
    if (line) { const [say, acts] = lit ? onLine() : offLine(); fillBlock($('camSay'), typo(say)); fillBlock($('camActs'), typo(acts)); }
    const away = lit && (!here || covered());
    const fold = ctx.get(FOLD) === '1';
    const strip = away && !here && !fold && wide.matches && !root.classList.contains('wr-full') && !document.body.classList.contains('wr-focus');
    $('camDock').classList.toggle('hidden', !away);
    root.classList.toggle('cam-on', away);
    $('camFold').setAttribute('aria-expanded', String(!fold));
    tiles($('camStrip'), strip ? people().filter(p => !p.me || p.stream) : []);
  }

  /* ---------- Les gestes ---------- */

  const DO = {
    light, agree, preview, appear, back: () => ctx.back(), close: () => ui.closeModal('camModal'),
    off: () => { off(); if (!ctx.showing()) ui.toast('Votre caméra est coupée.', '', { key: 'cam' }); },
    retry: () => { if (cam && cam.eyes) cam.eyes.retry(); },
    self: () => { hideMe = !hideMe; paint(); },
    fold: () => { ctx.set(FOLD, ctx.get(FOLD) === '1' ? '' : '1'); paint(); },
    who: uid => { whom = uid; fill(nameOf(uid), whoHTML(nameOf(uid))); },
    unsee: () => unsee(false), report: () => unsee(true), cut: cutTheirs, mod: () => fill('Modérer', modHTML(seenNow())),
  };
  for (const id of ['tkCams', 'camModal', 'camDock']) {
    $(id).addEventListener('click', e => { const b = e.target.closest('[data-cam]'); if (b && !b.disabled) DO[b.dataset.cam](b.dataset.v); });
  }
  // Refermer la fenêtre avant d'apparaître, c'est renoncer : la caméra s'éteint
  $('camModal').addEventListener('modal-close', () => { whom = ''; if (cam && cam.step !== 'on') off(); });
  document.addEventListener('visibilitychange', () => { hold(); if (cam) tick(); });
  document.addEventListener('focusin', () => { if (on()) paint(); });      // une fenêtre s'ouvre ou se ferme : le témoin suit aussitôt
  window.addEventListener('pagehide', () => {
    if (cam && cam.kept) social.farewellCam(cam.post, cam.kept.to, cam.pass);
    off();
  });
  // La place que prend le témoin : ce qu'il recouvre se décale d'autant (style.css, write.css)
  new ResizeObserver(() => root.style.setProperty('--cam-h', `${$('camDock').offsetHeight}px`)).observe($('camDock'));

  return {
    tick, off, on, tidy, refresh, named: paint,
    reset() { off(); follow(''); room = checked = known = ''; word = null; note = ''; phase = ''; shut = false; hidden.clear(); paint(); },
  };
}
