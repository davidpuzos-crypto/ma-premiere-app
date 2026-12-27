/* ============================================================
   MODIFIER MON PLAN — un seul endroit pour tout changer

   La liste des chapitres et des sous-parties. On touche une partie : son titre, ses pages prévues, sa place et le reste
   s'ouvrent sous elle. La poignée la déplace au doigt ; « Monter » et « Descendre » font la même chose sans glisser.
   Chaque geste s'enregistre tout de suite, et « Annuler » les reprend un par un. Au bas de la fenêtre, le total : dès qu'il
   change, une phrase dit de combien, et ce que cela fait au rythme.
   Les opérations sont dans plan.js, et testées ; ici, l'écran.
============================================================ */
import * as P from './plan.js';
import { onScreen, screenNow } from './ecran.js';

const NB = '\u00A0';

/**
 * ctx, donné par app.js :
 *   chapters()            la liste des chapitres (elle se change sur place) ; uid() ; likely() : les pages d'un chapitre courant
 *   team()                c'est un écrit de groupe : on y parle de parties, comme sur son tableau de bord
 *   total(chapters)       les pages prévues d'un plan ; size(id) : dans un groupe, ce qu'une partie y compte, { n, done : elle est écrite }, ou null
 *   snapshot(), restore(s)   l'état d'avant, pour « Annuler »
 *   changed({ moves, pass }) le plan vient de changer : les passages qui changent de chapitre, les pages qui changent de partie
 *   rename(id, title)     donne un titre (le texte et le document lié suivent) ; remove(id) : retire une partie ;
 *                         merge(id) : la fusionne avec celle qui la précède
 *   stake(id)             ce qu'une suppression emporte : '' si rien n'est écrit, sinon la phrase à lire avant
 *   keeps(id)             l'éditeur a un texte pour cette partie : il reste quand elle quitte le plan
 *   counted(id)           ses pages sont-elles comptées dans son texte (éditeur) ?
 *   load(total)           ce que demande un plan de tant de pages : { dated, perDay, perWeek } ; pace(avant, après) : la phrase
 *   who(id), openWho(id)  dans un écrit de groupe, qui s'en charge et pour quand, en une phrase ; sinon '' ; et de quoi le changer
 *   due(id)               pour quand finir ce chapitre, en une phrase, ou '' ; openText(id) : son texte, dans l'éditeur
 *   review(id), setReview(id, v), remind(id)    le statut de relecture d'un chapitre
 *   readPlan(text)        un plan collé, en chapitres prêts à ajouter ; isDocument(text), readDocument(html, text) : c'était le document, ou son lien
 *   templates()           les modèles de plan ; notice() : une phrase à lire avant de commencer (document suivi), ou ''
 *   closed(changed, { said, seen, snap })   la fenêtre se ferme ; said : le dernier geste, à annuler d'ici ; seen : la partie à montrer
 *   ui                    esc, fmtInt, fmt1, typo, icon, toast, openModal, closeModal, calm()
 */
export function createPlanEdit(ctx) {
  const { esc, fmtInt, fmt1, typo, icon, toast, openModal, closeModal } = ctx.ui;
  const box = document.getElementById('planModal');
  const sumOf = ctx.total;                 // les pages prévues d'un plan : dans un groupe, une partie écrite compte ses pages à elle
  const $ = id => document.getElementById(id);
  const word = (solo, team) => (ctx.team() ? team : solo);
  let on = '';              // la partie ouverte
  let part = '';            // ce qu'on lui fait : '' (réglages), 'split', 'into', 'sure'
  let fresh = null;         // la partie qu'on ajoute : { place, fixed, from, title, target, own }
  let paste = false;        // on colle un plan
  let pasted = '';          // ce qu'on a collé, gardé si l'on referme trop tôt
  let have = null;          // les pages déjà écrites du chapitre qu'on découpe, titre par titre
  let past = [];            // les gestes, du plus ancien au plus récent : { snap, mine, gone, seen, said, key }
  let touched = false;      // quelque chose a changé depuis l'ouverture
  let shut = '';            // l'état laissé en fermant : s'il n'a pas bougé, « Annuler » marche encore à la réouverture
  let last = '';            // le dernier geste, pour ne garder qu'un état quand on touche plusieurs fois « + »
  let first = { total: 0, load: {} };       // le total et le rythme à l'ouverture
  let known = 0;            // le total d'après notre dernier geste : s'il est autre, c'est un autre appareil qui l'a changé
  let mine = new Set();     // les parties dont on vient de choisir les pages : garder le total ne les change qu'en dernier
  let offered = new Set();  // les chapitres tout juste ajoutés avec le nombre de pages proposé, sans y toucher
  let shown = new Set();    // les chapitres repliés au tableau de bord que l'on a dépliés ici
  let sorts = [];

  const list = () => ctx.chapters();
  const isOpen = () => !box.classList.contains('hidden');
  const busy = () => !!(part || fresh || paste);
  const pg = n => `${fmtInt(n)}${NB}p.`;
  /** Les pages d'une ligne. Une partie dite écrite ne compte plus que ce qu'elle a : son total et le tableau de bord disent la même chose. */
  const pgOf = r => { const s = ctx.size(r.id); return s ? `${fmt1(s.n)}${NB}p.${s.done ? ', écrite' : ''}` : pg(r.target); };
  const say = s => { $('peSay').textContent = s; };
  const short = (t, n = 30) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);
  const rowOf = id => P.rows(list()).find(r => r.id === id) || null;
  const leavesOf = id => { const f = P.find(list(), id); return !f ? [] : f.ss || !f.ch.subsections.length ? [id] : f.ch.subsections.map(s => s.id); };

  /* ---------- changer ---------- */
  /**
   * Un geste : on garde l'état d'avant, on change, on enregistre. key : plusieurs touchers de suite n'en font qu'un à annuler.
   * more : ce qu'il faudra en dire si l'on ferme juste après ({ gone, seen, said }).
   */
  function act(key, fn, more = {}) {
    const before = key && key === last ? null : { snap: ctx.snapshot(), mine: [...mine] };
    const r = fn();
    if (!r || !r.ok) return null;
    if (before) { past.push({ ...before, key, ...more }); if (past.length > 40) past.shift(); }
    last = key;
    touched = true;
    ctx.changed({ moves: r.moves || [], pass: r.pass || [] });
    return r;
  }
  function undo() {
    const s = past.pop();
    if (!s) return;
    last = '';
    touched = true;
    ctx.restore(s.snap);
    mine = new Set(s.mine);
    leave();
    if (!P.find(list(), on)) on = '';
    render();
    say('Dernier changement annulé.');
  }
  /** Referme ce qu'on était en train de faire, sans rien changer au plan. */
  function leave() { part = ''; fresh = null; paste = false; have = null; }

  /* ---------- le total ---------- */
  const where = place => (/^in:/.test(place) ? { in: place.slice(3) } : /^after:/.test(place) ? { after: place.slice(6) } : place === 'first' ? { index: 0 } : {});
  /** Le plan tel qu'il serait si l'on validait ce qui est à l'écran, ou null : le total prévient avant, pas après. */
  function ahead() {
    const copy = () => JSON.parse(JSON.stringify(list()));
    if (fresh) { const c = copy(); P.add(c, { id: 'x', title: fresh.title.trim() || 'x', target: fresh.target }, where(fresh.place)); return c; }
    if (paste) { const c = copy(); return P.paste(c, ctx.readPlan(pasted), ctx).ok ? c : null; }
    const f = $('peTarget');
    if (on && !part && f && num('peTarget') > 0) { const c = copy(); P.setTarget(c, on, num('peTarget')); return c; }
    return null;
  }
  /** « Garder N pages » : le plan rend ce qu'il a pris, ou reprend ce qu'il a perdu, compté comme à l'écran. */
  const back = l => P.fitTotal(l, P.totalOf(l) - (sumOf(l) - first.total), [...mine]);
  function sum() {
    const next = ahead();
    known = sumOf(list());
    const total = next ? sumOf(next) : known;
    const d = total - first.total;
    const now = ctx.load(total);
    const lead = fresh ? `Avec cette partie${NB}: ` : paste && next ? `Avec ce plan${NB}: ` : '';
    put('peSum', !total ? '' : d ? `${lead}<b>${pages(total)}</b>, ${fmtInt(Math.abs(d))}${NB}de${NB}${d > 0 ? 'plus' : 'moins'}` : `${pages(total)} prévue${total > 1 ? 's' : ''} en tout`);
    put('pePace', d ? esc(ctx.pace(first.load, now)) : '');
    // Des pages déjà écrites, ou une date : le total compte pour quelqu'un, et se remet d'un geste
    const can = d && !busy() && (now.dated || P.rows(list()).some(r => r.written > 0))
      && back(JSON.parse(JSON.stringify(next || list()))).ok;
    $('peKeep').textContent = `Garder ${pages(first.total)}`;
    $('peKeep').classList.toggle('hidden', !can);
    $('peUndo').disabled = !past.length;
    // Ce que les boutons du bas recouvrent, même quand la phrase s'allonge : une partie ouverte se montre au-dessus
    box.style.setProperty('--pe-foot', `${Math.max($('peFoot').offsetHeight, busy() ? 0 : 160)}px`);
  }
  /** N'écrit que ce qui change : un lecteur d'écran ne relit pas la même phrase à chaque toucher. */
  function put(id, html) { const el = $(id); const v = typo(html); if (el.dataset.is !== v) { el.dataset.is = v; el.innerHTML = v; } el.classList.toggle('hidden', !v); }

  /* ---------- dessiner ---------- */
  function step(n, by) {
    if (by > 0) return n < 20 ? n + 1 : (Math.floor(n / 5) + 1) * 5;
    return n <= 20 ? Math.max(1, n - 1) : (Math.ceil(n / 5) - 1) * 5;
  }
  const stepper = (id, n, label) => `<div class="pe-num"><span id="${id}L">${label}</span><span class="pe-step">
      <button type="button" data-pe="less" data-for="${id}" aria-label="Moins de pages">−</button>
      <input type="text" inputmode="numeric" pattern="[0-9]*" autocomplete="off" id="${id}" value="${n}" maxlength="4" aria-labelledby="${id}L">
      <button type="button" data-pe="more" data-for="${id}" aria-label="Plus de pages">+</button></span></div>`;
  const field = (id, value, hint, label) => `<textarea id="${id}" class="pe-field" rows="1" maxlength="300" enterkeyhint="done" autocomplete="off" placeholder="${esc(hint)}" aria-label="${esc(label)}">${esc(value)}</textarea>`;
  const item = (name, ic, text, cls = '') => `<button type="button" class="pe-act${cls}" data-pe="${name}">${icon(ic)}<span>${text}</span></button>`;
  const two = (no, yes) => `<div class="pe-two"><button type="button" class="btn btn-neutral" data-pe="back">${no}</button>${yes || ''}</div>`;
  const q = t => typo(`«${NB}${esc(t)}${NB}»`);
  const pages = n => `${fmtInt(n)} page${n > 1 ? 's' : ''}`;
  const written = n => `${fmt1(n)}${NB}page${n >= 2 ? 's' : ''} déjà écrite${n >= 2 ? 's' : ''}`;

  /** Découper : un titre par ligne, et une ligne de plus dès que la dernière sert. */
  const cutLine = i => `<div class="pe-line"><input type="text" class="pe-field pe-cut" maxlength="300" autocomplete="off" enterkeyhint="next" placeholder="${['Première sous-partie', 'Deuxième'][i] || 'Une autre, si besoin'}" aria-label="Sous-partie ${i + 1}">
      <input type="text" inputmode="decimal" class="pe-field pe-have" autocomplete="off" maxlength="6" aria-label="Pages écrites de la sous-partie ${i + 1}"></div>`;
  /** Rien d'écrit dans ce chapitre : rien de plus à l'écran. Sinon, où vont ses pages, et de quoi les répartir. */
  function splitPanel(r) {
    const n = r.written;
    const many = n >= 2;
    const told = !(n > 0) ? ''
      : ctx.counted(r.id) ? `<p class="pe-d">${typo(`Son texte, ${fmt1(n)}${NB}page${many ? 's' : ''}, restera sous le premier titre.`)}</p>`
        : `<p class="pe-d pe-first">${typo(`${written(n)} : elle${many ? 's iront' : ' ira'} à la première.`)} <button type="button" class="link-btn" data-pe="share">Répartir</button></p>
          <p class="pe-d pe-shared">${typo(`${written(n)} en tout : ce que vous donnez à l'une se retire d'une autre.`)}</p>`;
    return `<div class="pe-panel"><p class="pe-q">${typo(`Découper ${q(r.title)} en :`)}</p>
      <p class="pe-col" aria-hidden="true">Pages écrites</p>
      <div id="peCuts">${[0, 1, 2].map(cutLine).join('')}</div>
      ${told}
      ${two('Retour', '<button type="button" class="btn btn-primary" data-pe="cut">Découper</button>')}</div>`;
  }

  function panel(r) {
    const at = P.find(list(), r.id);
    const isCh = r.level === 0;
    if (part === 'split') return splitPanel(r);
    if (part === 'into') {
      const others = list().filter(c => c.id !== (isCh ? r.id : at.ch.id));
      return `<div class="pe-panel"><p class="pe-q">${typo(`Mettre ${q(r.title)} dans :`)}</p>
        <div class="pe-into">${others.map(c => `<button type="button" class="pe-act" data-pe="goto" data-v="${c.id}"><span>${esc(c.title)}</span></button>`).join('')}</div>
        ${two('Retour')}</div>`;
    }
    if (part === 'sure') {
      return `<div class="pe-panel" role="alertdialog" aria-labelledby="peSureQ"><p class="pe-q" id="peSureQ">${typo(`Supprimer ${q(r.title)} ?`)}</p><p class="pe-d">${typo(esc(ctx.stake(r.id)))}</p>
        ${two('Garder', '<button type="button" class="btn btn-neutral danger" data-pe="gone">Supprimer</button>')}</div>`;
    }
    const acts = [item('after', 'plus', isCh ? word('Ajouter un chapitre après', 'Ajouter une partie après') : 'Ajouter une sous-partie après')];
    if (isCh) acts.push(r.subs ? item('inside', 'indent', 'Ajouter une sous-partie') : item('split', 'indent', 'Découper en sous-parties'));
    else acts.push(item('up1', 'outdent', word('En faire un chapitre', 'En faire une partie')));
    if (!r.subs && list().length > 1) acts.push(item('into', 'arrow-right', word('Mettre dans un autre chapitre', 'Mettre dans une autre partie')));
    const near = P.mate(list(), r.id);
    if (near) acts.push(item('join', 'stack', `Fusionner avec ${q(short(near.title))}`));
    acts.push(item('text', 'pencil', 'Ouvrir son texte'), item('delete', 'trash', 'Supprimer', ' danger'));
    const rv = isCh ? ctx.review(r.id) : null;
    const who = ctx.who(r.id);
    const size = ctx.size(r.id);
    const [up, down] = [-1, 1].map(by => P.canNudge(list(), r.id, by));
    return `<div class="pe-panel">
      ${size && size.done ? `<p class="pe-d">${typo(`C'est écrit : elle compte ses ${fmt1(size.n)}${NB}page${size.n >= 2 ? 's' : ''}.`)}</p>` : `${stepper('peTarget', r.target, 'Pages prévues')}
      <p class="pe-d" id="peAbout"></p>`}
      ${up || down ? `<div class="pe-order"><button type="button" data-pe="up"${up ? '' : ' disabled'}>${icon('chevron-down')}Monter</button>
        ${rank(at, isCh)}
        <button type="button" data-pe="down"${down ? '' : ' disabled'}>Descendre${icon('chevron-down')}</button></div>` : ''}
      <div class="pe-acts">${acts.join('')}</div>
      ${who ? `<p class="pe-who">${esc(typo(who))} <button type="button" class="link-btn" data-pe="who">Changer</button></p>` : ''}
      ${rv ? `<div class="pe-review"><span class="pe-l">${esc(rv.label)}</span>
        <div class="pe-chips">${rv.all.map(([v, t]) => `<button type="button" class="pe-chip${rv.now === v ? ' on' : ''}" data-pe="review" data-v="${v}" aria-pressed="${rv.now === v}">${t}</button>`).join('')}</div>
        ${rv.now === 'sent' ? `<button type="button" class="link-btn" data-pe="remind">Préparer un mail de relance</button>` : ''}</div>` : ''}
    </div>`;
  }
  /** « 3e sur 5 » : sa place, qui se touche pour aller droit à une autre. */
  function rank(at, isCh) {
    const l = isCh ? list() : at.ch.subsections;
    const i = isCh ? at.i : at.j;
    const nth = k => `${k + 1}${k ? 'e' : isCh ? 'er' : 're'}`;
    if (l.length < 2) return '';
    const rest = l.filter((_, k) => k !== i);
    const label = k => (k === i ? `${nth(k)} sur ${l.length}` : k === 0 ? 'En premier' : k === l.length - 1 ? 'En dernier' : `${nth(k)}, après «${NB}${short(rest[k - 1].title, 34)}${NB}»`);
    return `<span class="pe-rank"><span aria-hidden="true">${label(i)}</span>${icon('chevron-down')}<select id="peRank" aria-label="Sa place">${l.map((_, k) => `<option value="${k}"${k === i ? ' selected' : ''}>${esc(label(k))}</option>`).join('')}</select></span>`;
  }
  /** Sous les pages prévues : ce qui est déjà écrit, et pour quand finir. */
  function about() {
    const el = $('peAbout');
    if (!el) return;
    const r = rowOf(on);
    el.innerHTML = typo([r.written > 0 ? `${written(r.written)}.` : '', esc(ctx.due(on))].filter(Boolean).join(' '));
    el.classList.toggle('hidden', !el.innerHTML);
  }

  /* ---------- ajouter ---------- */
  const inside = place => /^in:/.test(place) || (/^after:/.test(place) && !!(P.find(list(), place.slice(6)) || {}).ss);
  const target = place => P.find(list(), place.replace(/^\w+:/, ''));
  /** Où va d'habitude un chapitre de plus : avant la conclusion, la bibliographie et les annexes du bout du plan. */
  function usual(title = '') {
    const i = P.usualPlace(list(), title);
    return !list().length ? 'end' : i ? `after:${list()[i - 1].id}` : 'first';
  }
  /** Après la dernière sous-partie ou à la fin du chapitre, c'est le même endroit : un seul nom dans la liste des places. */
  function plain(place) {
    const f = /^after:/.test(place) ? target(place) : null;
    return f && f.ss && f.j === f.ch.subsections.length - 1 ? `in:${f.ch.id}` : place;
  }
  /** Le nombre de pages qu'on propose : celui de ses voisines ; pour la première sous-partie d'un chapitre, tout son objectif. */
  function proposal(place) {
    if (!inside(place)) return ctx.likely();
    const { ch } = target(place);
    const n = ch.subsections.length;
    return Math.max(1, Math.round(n ? ch.subsections.reduce((s, x) => s + (x.targetPages || 0), 0) / n : ch.targetPages || ctx.likely()));
  }
  /** Les endroits où peut aller une nouvelle partie, dans l'ordre du plan. */
  function places() {
    const cut = t => esc(short(t, 44));
    const opt = (v, t) => `<option value="${v}"${v === fresh.place ? ' selected' : ''}>${t}</option>`;
    const own = [opt('first', 'Au début')];
    const subs = [];
    for (const c of list()) {
      own.push(opt(`after:${c.id}`, `Après « ${cut(c.title)} »`));
      subs.push(opt(`in:${c.id}`, `Dans « ${cut(c.title)} »${c.subsections.length ? ', à la fin' : ''}`));
      for (const s of c.subsections.slice(0, -1)) subs.push(opt(`after:${s.id}`, `Après « ${cut(s.title)} »`));
    }
    return `<optgroup label="${word('Un chapitre', 'Une partie')}">${own.join('')}</optgroup><optgroup label="Une sous-partie">${subs.join('')}</optgroup>`;
  }
  function freshForm() {
    const sub = inside(fresh.place);
    const at = target(fresh.place);
    // Première sous-partie d'un chapitre déjà commencé : ce qui y est écrit lui revient
    const takes = /^in:/.test(fresh.place) && at && !at.ch.subsections.length ? rowOf(at.ch.id).written : 0;
    const name = !fresh.fixed ? 'Ajouter une partie' : `${sub ? 'Une sous-partie' : word('Un chapitre', 'Une partie')} ${/^in:/.test(fresh.place) ? 'dans' : 'après'} ${q((at.ss || at.ch).title)}`;
    return `<li class="pe-new${sub ? ' sub' : ''}"><form class="pe-panel" id="peForm">
      <p class="pe-q">${name}</p>
      ${field('peNew', fresh.title, sub ? 'Titre de la sous-partie' : word('Titre du chapitre', 'Titre de la partie'), 'Titre')}
      ${stepper('peNewN', fresh.target, 'Pages prévues')}
      ${takes > 0 ? `<p class="pe-d">${typo(`${written(takes)} dans ${word('ce chapitre', 'cette partie')} : elle${takes >= 2 ? 's iront' : ' ira'} à cette sous-partie.`)}</p>` : ''}
      ${list().length && !fresh.fixed ? `<label class="pe-num" for="pePlace"><span>Place</span><select id="pePlace">${places()}</select></label>` : ''}
      ${two('Retour', '<button type="submit" class="btn btn-primary">Ajouter</button>')}
    </form></li>`;
  }

  /* ---------- coller un plan ---------- */
  const pasteForm = () => `<li class="pe-new"><form class="pe-panel" id="peForm">
      <p class="pe-q">Coller un plan</p>
      <p class="pe-d">${list().length ? '<span id="peHow"></span> ' : ''}${typo(`Une ligne par ${word('chapitre', 'partie')} ; les sous-parties en retrait, avec un tiret ou numérotées 2.1.`)}</p>
      <textarea id="pePaste" class="pe-field" rows="4" autocomplete="off" aria-label="Le plan à ajouter" placeholder="${esc('Introduction\nMéthode, 20 p.\n- Le terrain\n- Les entretiens')}">${esc(pasted)}</textarea>
      <p class="pe-d" id="peCount" role="status"></p>
      <ol class="pe-peek" id="pePeek"></ol>
      ${two('Retour', '<button type="submit" class="btn btn-primary" id="pePut">Ajouter</button>')}
    </form></li>`;
  /** Ce qui va s'ajouter, tel qu'on l'a compris, avant de toucher au plan ; ou le plan entier, s'il va prendre la place de l'autre (P.paste). */
  function peek() {
    const more = ctx.readPlan(pasted);
    const copy = JSON.parse(JSON.stringify(list()));
    const got = P.paste(copy, JSON.parse(JSON.stringify(more)), ctx);
    const isNew = x => got.fresh.includes(x.id);
    const chs = got.whole ? copy : copy.filter(isNew);
    const subs = got.whole ? copy.flatMap(c => c.subsections).length : more.flatMap(c => c.subsections).filter(isNew).length;
    const count = [[chs.length, word('chapitre', 'partie')], [subs, 'sous-partie']].filter(([n]) => n).map(([n, w]) => `${n}${NB}${w}${n > 1 ? 's' : ''}`).join(' et ');
    // Ce qui les suivra dans le plan, si c'est la même partie pour tous : la conclusion, d'ordinaire
    const next = new Set(chs.map(c => copy.slice(copy.indexOf(c) + 1).find(x => !isNew(x))));
    const then = next.size === 1 ? [...next][0] : null;
    put('peCount', !more.length ? '' : got.whole ? `${count} en tout.` : got.ok ? `${count} à ajouter${then ? `, avant ${q(then.title)}` : ''}.` : 'Tout est déjà dans votre plan.');
    if ($('peHow')) {
      $('peHow').textContent = typo(!got.whole ? word('Il s\'ajoute au vôtre.', 'Il s\'ajoute à celui du groupe.')
        : `Il prend la place du vôtre : tous vos titres y sont${P.rows(copy).some(r => r.written > 0) ? ', vos pages restent' : ''}.`);
    }
    $('pePut').textContent = got.whole ? 'Remplacer' : 'Ajouter';
    $('pePut').disabled = more.length > 0 && !got.ok;
    const size = new Map(P.rows(copy).map(r => [r.id, r.target]));
    const line = (x, cls) => `<li class="${cls}${isNew(x) ? '' : ' had'}"><span>${esc(x.title)}</span><small>${isNew(x) ? pg(size.get(x.id)) : 'déjà là'}</small></li>`;
    $('pePeek').innerHTML = more.map(c => line(c, '') + c.subsections.map(s => line(s, 'sub')).join('')).join('');
  }

  const row = r => {
    const open = r.id === on;
    const grip = `<span class="pe-grip" data-pe="open" title="Glisser pour déplacer" aria-hidden="true">${icon('grip')}</span>`;
    return `<div class="pe-box">${open ? `<div class="pe-row on">${grip}${part ? `<span class="pe-t">${esc(r.title)}</span>` : field('peName', r.title, 'Titre', r.level ? 'Titre de la sous-partie' : word('Titre du chapitre', 'Titre de la partie'))}
        <button type="button" class="pe-shut" data-pe="open" aria-expanded="true" aria-label="Refermer">${icon('chevron-down')}</button></div>${panel(r)}`
      : `<div class="pe-row">${grip}<button type="button" class="pe-open" data-pe="open" aria-expanded="false"><span class="pe-t">${esc(r.title)}</span><span class="pe-p">${pgOf(r)}</span>${icon('chevron-down')}</button></div>`}</div>`;
  };

  /** Replié au tableau de bord, un chapitre l'est ici aussi, jusqu'à ce qu'on le déplie ou qu'on touche à ce qu'il contient. */
  const folded = c => c.expanded === false && c.subsections.length > 0 && !shown.has(c.id);
  const inUse = c => c.subsections.some(s => s.id === on || (fresh && fresh.place === `after:${s.id}`)) || (!!fresh && fresh.place === `in:${c.id}`);

  function render() {
    for (const c of list()) if (inUse(c)) shown.add(c.id);
    const rows = P.rows(list());
    const note = ctx.notice();
    $('peNote').innerHTML = note ? typo(esc(note)) : '';
    $('peNote').classList.toggle('hidden', !note);
    const slot = v => (fresh && fresh.place === v ? freshForm() : '');
    // Coller un plan prend toute la place : le cadre, et sous lui ce qui va s'ajouter
    $('peList').innerHTML = paste ? pasteForm() : slot('first') + list().map(c => {
      const r = rows.find(x => x.id === c.id);
      const subs = c.subsections.map(s => `<li class="pe-sub" data-id="${s.id}">${row(rows.find(x => x.id === s.id))}</li>${slot(`after:${s.id}`)}`).join('') + slot(`in:${c.id}`);
      const n = c.subsections.length;
      const fold = `<li class="pe-fold"><button type="button" data-pe="unfold" aria-expanded="false">${n} sous-partie${n > 1 ? 's' : ''}${icon('chevron-down')}</button></li>`;
      return `<li class="pe-ch" data-id="${c.id}">${row(r)}<ol class="pe-subs" data-ch="${c.id}">${folded(c) ? fold : subs}</ol></li>${slot(`after:${c.id}`)}`;
    }).join('') + slot('end');
    // Un formulaire est ouvert : ses boutons, et eux seuls
    for (const id of ['peUndo', 'peDone']) $(id).classList.toggle('hidden', busy());
    for (const id of ['peAdd', 'peMore']) $(id).classList.toggle('hidden', !!fresh || paste);
    $('peHint').classList.toggle('hidden', paste);
    box.querySelectorAll('textarea.pe-field').forEach(grow);
    about();
    if (paste) peek();
    sum();
    sort();
  }
  const grow = t => { if (t.id === 'pePaste') return; t.style.height = 'auto'; t.style.height = `${t.scrollHeight + 2}px`; };
  /** Une partie ouverte, un formulaire : on le voit en entier, sans rien faire défiler. */
  function show(sel, smooth = true) {
    const el = $('peList').querySelector(sel);
    if (el) el.scrollIntoView({ block: 'nearest', behavior: smooth && !ctx.ui.calm() ? 'smooth' : 'auto' });
  }
  /** La place manque (clavier ouvert, longue liste) : le formulaire remonte jusqu'à montrer sa fin et ses boutons, sans que le champ où l'on écrit sorte de l'écran. */
  function fit() {
    const form = busy() && $('peList').querySelector('.pe-panel');
    const field = document.activeElement;
    if (!form || !form.contains(field)) return;
    const modal = box.querySelector('.modal');
    const over = form.getBoundingClientRect().bottom + 8 - $('peFoot').getBoundingClientRect().top;
    const room = field.getBoundingClientRect().top - modal.getBoundingClientRect().top - 14;
    if (over > 0 && room > 0) modal.scrollTop += Math.min(over, room);
  }
  const at = id => `[data-id="${id}"] > .pe-box`;
  /** Plusieurs parties d'affilée : autant qu'il en tient, en partant de la première. */
  function showAll(ids) { show(at(ids[ids.length - 1]), false); show(at(ids[0]), false); }
  function flash(ids) {
    for (const id of [ids].flat()) {
      const el = $('peList').querySelector(`${at(id)} > .pe-row`);
      if (el) el.classList.add('flash');
    }
  }
  /** Redessiner enlève l'endroit où l'on était : au clavier, on le retrouve. */
  function refocus(...sels) {
    const x = sels.map(s => box.querySelector(s)).find(Boolean);
    if (x) x.focus({ preventScroll: true });
  }

  /* ---------- glisser ---------- */
  /** Le temps du geste, les boutons du bas laissent passer le doigt : la liste défile dessous, et la ligne descend jusqu'à la dernière place. */
  const held = on => box.classList.toggle('pe-held', on);
  function sort() {
    sorts.forEach(s => s.destroy());
    sorts = [];
    held(false);
    if (!window.Sortable || fresh || paste) return;
    const opts = { onStart: () => held(true), handle: '.pe-grip', animation: 150, ghostClass: 'pe-ghost', dragClass: 'pe-drag', scroll: true, scrollSensitivity: 60, scrollSpeed: 14, fallbackTolerance: 3, emptyInsertThreshold: 27 };
    sorts.push(new window.Sortable($('peList'), {
      ...opts, draggable: '.pe-ch',
      onEnd(e) { held(false); if (e.oldDraggableIndex !== e.newDraggableIndex) move(e.item.dataset.id, () => P.placeChapter(list(), e.item.dataset.id, e.newDraggableIndex)); },
    }));
    $('peList').querySelectorAll('.pe-subs').forEach(ol => sorts.push(new window.Sortable(ol, {
      ...opts, group: 'pe-subs', draggable: '.pe-sub',
      onEnd(e) {
        held(false);
        if (e.from === e.to && e.oldDraggableIndex === e.newDraggableIndex) return;
        carry(e.item.dataset.id, e.to.dataset.ch, e.newDraggableIndex);
      },
    })));
  }
  function move(id, fn) {
    const r = act('', fn, { seen: id });
    render();
    if (!r) return;
    flash(id);
    const f = P.find(list(), id);
    say(f.ss ? `Dans « ${f.ch.title} », place ${f.j + 1} sur ${f.ch.subsections.length}` : `Place ${f.i + 1} sur ${list().length}`);
    // Le chapitre où elle arrive avait déjà ses pages : elles ont maintenant leur propre sous-partie, qu'on ne découvre pas par hasard
    const [from, to] = (r.pass || []).find(([a, b]) => a === f.ch.id && b !== id) || [];
    if (from) toast(`Ce que « ${short(f.ch.title)} » contenait déjà s'appelle maintenant « ${short(P.find(list(), to).ss.title, 40)} ».`, '', { key: 'pe', duration: 7000 });
  }
  /** Range une partie dans un chapitre. S'il vient d'être ajouté pour cela, le nombre qu'on lui proposait laisse la place aux pages qui arrivent. */
  function carry(id, chId, index = Infinity) {
    const to = P.find(list(), chId).ch;
    const last = !to.subsections.length || folded(to);                  // rien à l'écran pour choisir sa place : elle arrive à la fin
    const whole = !to.subsections.length;
    shown.add(chId);                                                   // on voit où elle est arrivée
    move(id, () => {
      if (whole && offered.has(chId) && !(to.writtenPages > 0)) to.targetPages = 0;
      return P.find(list(), id).ss ? P.placeSub(list(), id, chId, last ? Infinity : index, ctx.uid, ctx.keeps) : P.toSub(list(), id, chId, ctx.uid, ctx.keeps);
    });
  }

  /* ---------- les gestes ---------- */
  const num = id => Math.min(9999, Math.max(0, parseInt(String($(id).value).replace(/\D/g, ''), 10) || 0));
  const setPages = (id, n, key = `n:${id}`) => {
    const done = act(key, () => (rowOf(id).target === n ? null : P.setTarget(list(), id, n)));
    if (!done) return;
    offered.delete(id);
    for (const x of leavesOf(id)) mine.add(x);
  };
  /** Un 0 ne prévoit rien : le nombre d'avant revient dans sa case, et un mot le dit. n : ce nombre ; une partie sans pages prévues reste telle quelle. */
  function noZero(id, n) {
    const f = $(id);
    if (!f || num(id) > 0 || !(n > 0)) return;
    if (/\d/.test(f.value)) toast(`Une partie prévoit au moins une page : on garde ${fmtInt(n)}.`, 'warn', { key: 'pe' });
    f.value = n;
  }
  /** Le titre et les pages en cours de frappe comptent : on les prend avant de faire autre chose. */
  function keep() {
    if (!on || part) return;
    const name = $('peName');
    if (name) act(`name:${on}`, () => ctx.rename(on, name.value));
    if (!$('peTarget')) return;
    if (num('peTarget') > 0) setPages(on, num('peTarget'));
    else noZero('peTarget', rowOf(on).target);
  }
  const DO = {
    open: (b, id) => {
      keep();
      const to = on === id ? '' : id;
      leave();
      last = '';
      on = to;
      render();
      if (on) show(at(on));
      refocus(`${at(id)} .pe-shut`, `${at(id)} .pe-open`);
    },
    unfold: (b, id) => { keep(); shown.add(id); render(); refocus(`[data-ch="${id}"] .pe-open`); },
    less: b => stepBy(b.dataset.for, -1),
    more: b => stepBy(b.dataset.for, 1),
    up: () => { const id = on; keep(); move(id, () => P.nudge(list(), id, -1)); refocus('[data-pe="up"]:not(:disabled)', '[data-pe="down"]:not(:disabled)'); show(at(id)); },
    down: () => { const id = on; keep(); move(id, () => P.nudge(list(), id, 1)); refocus('[data-pe="down"]:not(:disabled)', '[data-pe="up"]:not(:disabled)'); show(at(id)); },
    after: () => { keep(); start(`after:${on}`, true); },
    inside: () => { keep(); start(`in:${on}`, true); },
    split: () => { keep(); part = 'split'; render(); show(at(on)); refocus('.pe-cut'); },
    share: () => { given = []; have = [...box.querySelectorAll('.pe-cut')].map((_, i) => (i ? 0 : rowOf(on).written)); box.querySelector('.pe-panel').classList.add('share'); shares(); },
    cut: () => {
      const names = [...box.querySelectorAll('.pe-cut')].map(f => f.value.replace(/\s+/g, ' ').trim());
      const used = names.map((_, i) => i).filter(i => names[i]);
      if (used.length < 2) { toast('Donnez au moins deux titres.', 'warn', { key: 'pe' }); return; }
      const id = on;
      const parts = have ? used.slice(1).map(i => have[i]) : [];
      if (!act('', () => P.split(list(), id, used.map(i => names[i]), ctx.uid, parts), { seen: id })) return;
      const subs = P.find(list(), id).ch.subsections.map(s => s.id);
      leave();
      on = '';                                                         // refermé : le chapitre et ses sous-parties se lisent ensemble
      render();
      showAll([id, ...subs]);
      flash(subs);
      refocus(`${at(id)} .pe-open`);
      say(`${used.length} sous-parties ajoutées`);
    },
    into: () => { keep(); part = 'into'; render(); show(at(on)); refocus('.pe-into button'); },
    goto: b => {
      const id = on;
      part = '';
      carry(id, b.dataset.v);
      show(at(id));
      refocus(`${at(id)} .pe-shut`);
    },
    join: () => {
      keep();
      const id = on;
      const to = P.mate(list(), id);
      const said = `« ${short(rowOf(id).title)} » a rejoint « ${short(to.title)} »${ctx.keeps(id) ? ', son texte aussi' : ''}.`;
      if (!act('', () => ctx.merge(id), { seen: to.id, said })) return;
      on = '';
      leave();
      render();
      show(at(to.id));
      flash(to.id);
      refocus(`${at(to.id)} .pe-open`);
      told(said, 'les sépare');
    },
    up1: () => { const id = on; keep(); move(id, () => P.toChapter(list(), id)); show(at(id)); refocus(`${at(id)} .pe-shut`); },
    text: () => { const id = on; close(); ctx.openText(id); },
    who: () => { const id = on; close(); ctx.openWho(id); },
    delete: () => { keep(); if (ctx.stake(on)) { part = 'sure'; render(); show(at(on)); refocus('[data-pe="back"]'); } else gone(); },
    gone: () => gone(),
    back: () => {
      if (fresh && !on) on = P.find(list(), fresh.from) ? fresh.from : '';
      leave();
      render();
      if (on) { show(at(on)); refocus(`${at(on)} .pe-shut`); } else refocus('#peAdd');
    },
    review: b => {
      const id = on;
      const v = b.dataset.v;
      keep();
      act('', () => { ctx.setReview(id, ctx.review(id).now === v ? '' : v); return { ok: true }; });
      render();
      refocus(`.pe-chip[data-v="${v}"]`);
    },
    remind: () => ctx.remind(on),
    add: () => { keep(); start(on ? `after:${on}` : ''); },
    paste: () => { keep(); on = ''; leave(); paste = true; render(); box.querySelector('.modal').scrollTop = 0; refocus('#pePaste'); },
    template: () => { close(); ctx.templates(); },
    hold: () => {
      keep();
      const r = act('', () => back(list()), { key: 'hold' });
      render();
      if (!r) return;
      flash(r.changed);
      refocus('#peUndo');
      toast(`${pages(first.total)}, comme avant : ce qui reste à écrire se partage la différence.`, '', { key: 'pe', duration: 5000 });
    },
    undo: () => { keep(); undo(); refocus('#peUndo:not(:disabled)', '#peDone'); },
    done: () => close(),
  };
  function gone() {
    const id = on;
    const { title } = rowOf(id);
    const kept = ctx.keeps(id) ? ', son texte est gardé' : '';
    if (!act('', () => ctx.remove(id), { gone: true, said: `« ${short(title)} » supprimé${kept}.` })) return;
    on = '';
    leave();
    render();
    refocus('#peUndo');
    told(`« ${short(title)} » supprimé${kept}.`, 'le remet');
  }
  /** Ce qui vient de se faire, avec de quoi revenir en arrière. undoes : ce que fait alors « Annuler ». */
  function told(said, undoes) {
    say(`${said} Le bouton « Annuler » ${undoes}.`);
    toast(said, '', { key: 'pe', undo: true, duration: 9000, action: { label: 'Annuler', fn: () => { if (isOpen()) undo(); } } });
  }
  function stepBy(id, by) {
    const n = num(id) ? step(num(id), by) : 1;
    $(id).value = n;
    if (id === 'peNewN') { fresh.target = n; fresh.own = true; sum(); return; }
    setPages(on, n);
    numbers();
  }
  /** Les nombres seulement : redessiner la liste ôterait le bouton de sous le doigt. */
  function numbers() {
    const rows = P.rows(list());
    box.querySelectorAll('[data-id]').forEach(li => { const r = rows.find(x => x.id === li.dataset.id); const p = li.querySelector(':scope > .pe-box .pe-p'); if (r && p) p.textContent = pgOf(r); });
    if ($('peTarget')) $('peTarget').value = rowOf(on).target;
    about();
    sum();
  }
  /** Commence une partie de plus. place : où ; fixed : on l'a demandé depuis une partie, l'endroit est déjà dit. */
  function start(place, fixed = false) {
    const to = !list().length ? 'end' : fixed ? place : plain(place || usual());
    fresh = { place: to, fixed, chosen: !!place, from: on, title: '', target: proposal(to), own: false };
    on = '';
    part = '';
    render();
    show('.pe-new');
    refocus('#peNew');
  }
  /** late : la fenêtre se ferme avec un titre déjà tapé ; il s'ajoute, et le message d'après permet de revenir en arrière. */
  function submit(late = false) {
    if (paste) { graft(); return; }
    const title = $('peNew').value.replace(/\s+/g, ' ').trim();
    if (!title) { if (!late) { toast('Donnez-lui un titre.', 'warn', { key: 'pe' }); refocus('#peNew'); } return; }
    if (ctx.isDocument(title)) { if (!late) { leave(); on = ''; close(); ctx.readDocument('', title); } return; }        // le lien du document, collé là
    const id = ctx.uid();
    const { place } = fresh;
    if (num('peNewN')) fresh.target = num('peNewN');
    else noZero('peNewN', fresh.target);
    if (!act('', () => P.add(list(), { id, title, target: fresh.target }, where(place)), { seen: id, ...(late ? { said: word(`« ${short(title)} » ajouté à votre plan.`, `« ${short(title)} » ajoutée au plan.`) } : {}) })) return;
    mine.add(id);
    if (!fresh.own) offered.add(id);
    leave();
    on = '';
    if (late) return;
    render();
    show(at(id));
    flash(id);
    refocus(`${at(id)} .pe-open`);
    say(`« ${title} » ajouté${word('', 'e')}`);
  }
  function graft() {
    if (!pasted.trim()) { toast(`Collez votre plan dans le cadre, une ligne par ${word('chapitre', 'partie')}.`, 'warn', { key: 'pe' }); refocus('#pePaste'); return; }
    if (ctx.isDocument(pasted)) { const t = pasted; pasted = ''; close(); ctx.readDocument('', t); return; }
    const r = act('', () => P.paste(list(), ctx.readPlan(pasted), ctx));
    if (!r) return;
    const ids = r.fresh;
    const said = r.whole ? 'Le plan collé a pris la place du vôtre.' : '';
    Object.assign(past[past.length - 1], said ? { said } : { seen: ids[0] });
    for (const x of ids) mine.add(x);
    pasted = '';
    leave();
    render();
    if (ids.length) { showAll(ids); flash(ids); }
    refocus(ids.length ? `${at(ids[0])} .pe-open` : '#peUndo');
    if (said) told(said, 'le remet');
    else say(`${ids.length} parties ajoutées`);
  }

  /* ---------- découper : répartir les pages écrites ---------- */
  const cents = v => Math.round(v * 10) / 10;
  let base = null;          // la répartition au moment où l'on touche un nombre : on s'en sert tant qu'on le tape
  let given = [];           // les nombres choisis, du plus ancien au plus récent : ce qu'on vient de donner change en dernier
  /** Un titre effacé n'a plus de pages ; un nombre changé prend aux autres, ou leur rend : la somme est celle des pages écrites. */
  function shares(i = -1) {
    if (!have) return;
    const all = rowOf(on).written;
    const names = [...box.querySelectorAll('.pe-cut')].map(f => !!f.value.trim());
    const boxes = [...box.querySelectorAll('.pe-have')];
    while (have.length < boxes.length) have.push(0);
    if (i >= 0) {
      const v = Math.min(all, Math.max(0, cents(parseFloat(boxes[i].value.replace(',', '.').replace(/[^\d.]/g, '')) || 0)));
      const next = base.slice();
      next[i] = v;
      let off = cents(all - next.reduce((a, b) => a + b, 0));         // ce qu'il faut rendre aux autres (+) ou leur prendre (−)
      given = [...given.filter(x => x !== i), i];
      const others = next.map((_, x) => x).filter(x => x !== i && (names[x] || next[x] > 0)).sort((a, b) => given.indexOf(a) - given.indexOf(b));
      for (const k of others) { const t = off > 0 ? off : Math.max(off, -next[k]); next[k] = cents(next[k] + t); off = cents(off - t); }
      next[i] = cents(next[i] + off);                                  // personne d'autre pour les prendre : elles restent là
      have = next;
    }
    const head = Math.max(0, names.indexOf(true));
    names.forEach((ok, k) => { if (!ok && k !== head && have[k]) { have[head] = cents(have[head] + have[k]); have[k] = 0; } });
    boxes.forEach((b, k) => { if (k !== i) b.value = names[k] || have[k] ? fmt1(have[k]) : ''; b.disabled = !names[k] && !have[k]; });
  }

  /* ---------- ouvrir, fermer ---------- */
  /** id : la partie à montrer ouverte ; add : commencer par en ajouter une. */
  function open({ id = '', add = false } = {}) {
    on = P.find(list(), id) ? id : '';
    leave();
    last = '';
    touched = false;
    mine = new Set();
    offered = new Set();
    shown = new Set();
    past = shut === ctx.snapshot() ? past.map(({ snap, mine: m }) => ({ snap, mine: m })) : [];
    first = { total: sumOf(list()), load: ctx.load(sumOf(list())) };
    openModal('planModal');
    render();
    if (add) start('');
    else if (on) show(at(on), false);
  }
  function close() { closeModal('planModal'); }
  /** Entre deux gestes : ni formulaire, ni champ, ni partie sous le doigt, ni autre fenêtre par-dessus. Ce qu'un autre appareil a changé peut s'afficher. */
  const idle = () => isOpen() && !busy() && !box.querySelector('input:focus, textarea:focus, .pe-ghost')
    && !document.querySelector('.modal-overlay:not(.hidden):not(#planModal)');
  /**
   * Le plan vient d'un autre appareil : on continue sur celui-là. Nos gestes d'avant ne s'annulent plus, ils effaceraient les siens ;
   * sauf dans un écrit de groupe (safe), où chacun ne défait que les siens.
   */
  function reload(safe = false) {
    if (!isOpen()) return;
    const total = sumOf(list());
    if (total !== known) first.total = total;
    first.load = ctx.load(first.total);
    if (!safe) past = [];
    last = '';
    if (!P.find(list(), on)) on = '';
    const here = box.contains(document.activeElement);
    render();
    if (here) refocus(on ? `${at(on)} .pe-shut` : '.pe-open', '#peDone');
  }
  box.addEventListener('modal-close', () => {
    keep();
    if (fresh) submit(true);
    leave();
    sorts.forEach(s => s.destroy());
    sorts = [];
    // Une suppression se rattrape encore d'ici, même si l'on a ensuite gardé le total
    const n = past.length;
    const e = n && (past[n - 1].key === 'hold' && n > 1 && past[n - 2].gone ? past[n - 2] : past[n - 1]);
    ctx.closed(touched, { said: (e && e.said) || '', seen: (e && !e.gone && e.seen) || '', snap: e ? e.snap : '' });
    shut = ctx.snapshot();
  });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-pe]');
    if (!b || !DO[b.dataset.pe]) return;
    const li = b.closest('[data-id]');
    DO[b.dataset.pe](b, li ? li.dataset.id : '');
  });
  box.addEventListener('submit', e => { e.preventDefault(); submit(); });
  box.addEventListener('input', e => {
    const t = e.target;
    if (t.matches('textarea')) grow(t);
    if (t.id === 'peNew') {
      fresh.title = t.value;
      // « Annexes » ne se range pas avant la conclusion : la place proposée suit le titre, tant qu'on ne l'a pas choisie
      const to = !fresh.chosen && $('pePlace') ? usual(fresh.title) : fresh.place;
      if (to !== fresh.place) { fresh.place = to; $('pePlace').value = to; }
    } else if (t.id === 'peNewN') { if (num('peNewN')) { fresh.target = num('peNewN'); fresh.own = true; } sum(); }
    else if (t.id === 'peTarget') sum();
    else if (t.id === 'pePaste') { pasted = t.value; peek(); sum(); fit(); }
    else if (t.classList.contains('pe-cut')) {
      const f = [...box.querySelectorAll('.pe-cut')];
      if (t === f[f.length - 1] && t.value.trim() && f.length < 20) { $('peCuts').insertAdjacentHTML('beforeend', cutLine(f.length)); fit(); }
      shares();
    } else if (t.classList.contains('pe-have')) shares([...box.querySelectorAll('.pe-have')].indexOf(t));
  });
  box.addEventListener('focusin', e => {
    if (e.target.classList.contains('pe-have')) base = have.slice();
    if (screenNow().kb) requestAnimationFrame(fit);
  });
  box.addEventListener('change', e => {
    const t = e.target;
    if (t.id === 'pePlace') {
      Object.assign(fresh, { title: $('peNew').value, place: t.value, chosen: true });
      if (!fresh.own) fresh.target = proposal(fresh.place);
      render();
      show('.pe-new');
      refocus('#pePlace');
    } else if (t.id === 'peRank') {
      const id = on;
      const k = Number(t.value);
      keep();
      const f = P.find(list(), id);
      move(id, () => (f.ss ? P.placeSub(list(), id, f.ch.id, k) : P.placeChapter(list(), id, k)));
      show(at(id));
      refocus('#peRank');
    } else if (t.id === 'peName' || t.id === 'peTarget') {
      keep();
      if (t.id === 'peName' && !t.value.trim()) { t.value = rowOf(on).title; grow(t); }       // un titre ne se vide pas
      numbers();
    } else if (t.id === 'peNewN') noZero('peNewN', fresh.target);
    else if (t.classList.contains('pe-have')) { t.value = fmt1(have[[...box.querySelectorAll('.pe-have')].indexOf(t)]); base = have.slice(); }
  });
  // Un document entier, collé à la place d'un plan : on le lit comme tel, avec ses titres et ses pages
  box.addEventListener('paste', e => {
    if (e.target.id !== 'pePaste' || !e.clipboardData) return;
    const text = e.clipboardData.getData('text');
    if (!text || !ctx.isDocument(text)) return;
    e.preventDefault();
    const html = e.clipboardData.getData('text/html');
    close();
    ctx.readDocument(html, text);
  });
  box.addEventListener('keydown', e => {
    // Échap quitte d'abord le formulaire ouvert, puis la fenêtre
    if (e.key === 'Escape' && busy()) { e.stopPropagation(); DO.back(); return; }
    if (e.key !== 'Enter') return;
    const t = e.target;
    if (t.id === 'peNew') { e.preventDefault(); submit(); }
    else if (t.id === 'peName' || t.id === 'peTarget') { e.preventDefault(); t.blur(); }
    else if (t.classList.contains('pe-have')) { e.preventDefault(); t.blur(); }
    else if (t.classList.contains('pe-cut')) {
      e.preventDefault();
      const f = [...box.querySelectorAll('.pe-cut')];
      const next = f[f.indexOf(t) + 1];
      if (next && !next.value) next.focus(); else DO.cut();
    }
  });

  // Le clavier du téléphone vient de s'ouvrir : le formulaire se montre jusqu'à ses boutons
  onScreen((now, was) => {
    if (!now.kb || was.kb || !isOpen() || !busy()) return;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!paste) show(fresh ? '.pe-new' : at(on), false);
      fit();
    }));
  });

  return { open, close, isOpen, idle, reload };
}
