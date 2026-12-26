/* ============================================================
   RELIRE — l'écran de la « Relecture » (ce qu'elle voit : relecture.js pour le style, emprunts.js pour le reste)
   Une petite barre, ouverte par le menu « … » de l'éditeur, qui reste là pendant que l'on corrige : sous la barre d'outils
   sur un ordinateur, en bas sur un téléphone, à la place des outils. Une remarque à la fois ; le texte défile jusqu'à elle.

   Chargée quand on s'en sert (write.js), ou à l'ouverture d'un texte si l'on a coché « Signaler pendant que j'écris » : elle
   relit alors le style quand on quitte un paragraphe, ou après deux secondes sans frappe, et ne montre qu'un filet dans la
   marge et un nombre près du compteur.

   Ce qu'elle trouve n'est ni enregistré, ni montré à d'autres. Ce que l'on a gardé ou écarté se retient sur cet appareil :
     jdb_read_{uid}        { kept, lent : des empreintes de phrases (style, emprunts) ; mute : les formules à ne plus signaler }
     jdb_read_live_{uid}   « Signaler pendant que j'écris »
============================================================ */
import { closeHistory, Decoration, DecorationSet, Plugin, PluginKey, TextSelection } from './vendor/prosemirror/pm.js';
import { blocksOf, countOf, isFrench, mutedKeys, remarksOf } from './relecture.js';
import { typo } from './humour.js';

const AGAIN = 700;               // la barre est ouverte : on relit un instant après la dernière frappe
const QUIET = 2000;              // elle est fermée : après deux secondes sans frappe…
const LEFT = 400;                // … ou à la première pause, quand on a quitté le paragraphe
const MOST_KEPT = 3000;
const KEY = new PluginKey('relire');

const cap = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const plural = (n, one, more = `${one}s`) => `${n} ${n > 1 ? more : one}`;

/** Un fichier de texte ; un vieux « Bloc-notes » n'écrit pas ses accents comme les autres. */
async function lettersOf(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
/** Le texte d'un document, lu sur l'appareil, paragraphe par paragraphe. */
async function textsOf(file, step) {
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 4).arrayBuffer()));
  if (head === '%PDF') {
    const { readPdfDocument } = await import('./pdfread.js');
    const { frontT = [], segments, scanned } = await readPdfDocument(file, { onProgress: step });
    if (scanned) throw Object.assign(new Error('images'), { code: 'pdf-scan' });
    return [...frontT, ...segments.flatMap(s => s.t || [])];
  }
  const P = await import('./paper.js');
  const { content } = head.startsWith('PK') ? await P.fromDocx(await file.arrayBuffer()) : P.fromPlain(await lettersOf(file));
  return P.paras({ type: 'doc', content }).flatMap(({ node }) => { const [text, notes] = P.plain(node); return [text, ...notes]; });
}
const NO_TEXT = ['Il n\'y a pas de texte à lire dans ce fichier.'];
const UNREAD = {
  empty: NO_TEXT,
  'pdf-scan': NO_TEXT,                                                    // un livre photographié
  'pdf-password': ['Ce PDF est protégé par un mot de passe.'],
  'pdf-lib': ['Le lecteur de PDF n\'a pas pu se charger.', 'Vérifiez votre connexion, puis réessayez.'],
};

const BAR = `
<div class="wr-rd hidden" id="wrRd" role="region" aria-label="Relecture" tabindex="-1">
  <button type="button" class="wr-back wr-rd-k" data-rd="back"></button>
  <p class="wr-rd-t" id="wrRdT" aria-live="polite"></p>
  <span class="wr-rd-n"><span id="wrRdN"></span>
    <button type="button" class="btn btn-neutral btn-sm" data-rd="prev" aria-label="Remarque précédente">↑</button>
    <button type="button" class="btn btn-neutral btn-sm" data-rd="next" aria-label="Remarque suivante">↓</button></span>
  <button type="button" class="wr-btn wr-rd-x" data-rd="close" aria-label="Fermer la relecture"></button>
  <div class="wr-rd-m" id="wrRdM"><div class="wr-rd-b" id="wrRdB" aria-live="polite"></div><div class="wr-rd-a" id="wrRdA"></div></div>
  <p class="wr-rd-f" id="wrRdF"></p>
  <input type="file" class="hidden" id="wrRdFile" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" aria-label="Choisir un document à comparer" />
</div>`;

/**
 * env, ce que l'éditeur lui prête : uid, $, esc, icon, toast, view(), act(nom, …), locked(), kind() (le type d'écrit), hand() (téléphone),
 *   here() → { id, title } du texte ouvert, ou null ; others() → [{ title, doc }], les autres textes du travail ;
 *   frame() (la partie de l'écran où se voit le texte), slideBy(pixels), putCursor(place), ready() (on peut se remettre à écrire).
 */
export function createReader(env) {
  const { uid, $, esc, icon, toast } = env;
  const say = s => esc(typo(s));
  const tale = () => env.kind() === 'livre';

  /* ---------- ce qui se retient sur l'appareil ---------- */
  const store = `jdb_read_${uid}`;
  const liveStore = `jdb_read_live_${uid}`;
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* stockage bloqué : le temps de la séance */ } };
  let memory = { kept: [], lent: [], mute: [] };
  function recall() {
    let had = null;
    try { had = JSON.parse(get(store) || 'null'); } catch { /* illisible : on repart de rien */ }
    if (had) for (const k of Object.keys(memory)) if (Array.isArray(had[k])) memory[k] = had[k];
  }
  /** Retient ce que l'on garde ou écarte, dans kept, lent ou mute ; back : l'oublie. Un autre onglet a pu y toucher. */
  function remember(k, some, back = false) {
    recall();
    memory[k] = (back ? memory[k].filter(x => !some.includes(x)) : [...new Set([...memory[k], ...some])]).slice(-MOST_KEPT);
    set(store, JSON.stringify(memory));
  }
  recall();
  let live = get(liveStore) === '1';

  /* ---------- où l'on en est ---------- */
  let at = '';                // ce que montre la barre : '' (fermée), 'menu', 'loans' (les emprunts), 'list' (les remarques), 'send', 'busy', 'say'
  let of = 'style';           // ces remarques : 'style', 'here' (les emprunts de ce texte), 'file', 'web'
  let list = [];
  let i = 0;                  // celle qu'on lit ; list.length : la fin
  let gone = false;           // celle qu'on lisait vient d'être corrigée ; i est la suivante
  let had = false;            // il y avait quelque chose à dire
  let told = false;           // ce que ces remarques ne disent pas : dit une fois par relecture
  let words = [''];           // un message, ou une attente : ce qui est dit, puis ce qu'on peut faire
  let open1 = false;          // « Voir les extraits »
  let L = null;               // emprunts.js
  let others = null;          // les phrases des autres textes du travail
  let book = null;            // le document que l'on compare : le temps de cette relecture
  let web = null;             // la recherche en ligne : { list, found, asked, stopped, offline }
  let asking = null;          // … en cours : ce qui l'arrête
  let blocks = [];            // le texte, tel qu'il a été lu
  let seen = null;            // … et le document d'où il vient
  let heard = [];             // en direct : les passages à relire
  let openId = (env.here() || {}).id;
  let timer = 0;
  let soon = false;           // on vient de quitter un paragraphe

  $('wrFind').insertAdjacentHTML('afterend', BAR);
  $('wrCount').insertAdjacentHTML('afterend', '<button type="button" class="wr-rd-live hidden" id="wrRdLive"></button>');
  const el = $('wrRd');
  el.querySelector('.wr-rd-x').innerHTML = icon('x');

  /* ---------- lire ---------- */
  const doc = () => env.view().state.doc;
  function read() {
    if (seen !== doc()) { seen = doc(); blocks = blocksOf(seen, (env.here() || {}).title); }
    return blocks;
  }
  const lent = () => ({ kept: new Set(memory.lent), cited: L.citedIn(blocks) });
  const byPlace = (x, y) => x.from[0] - y.from[0] || x.from[1] - y.from[1];
  const LOOK = {
    style: () => remarksOf(read(), { kept: new Set(memory.kept), muted: mutedKeys(memory.mute), tale: tale() }),
    here() {
      const o = lent(read());
      // Dans un roman, ce qui est entre guillemets se dit : personne n'en attend la source
      return [...(tale() ? [] : L.unsourced(blocks, o)), ...L.twice(blocks, others, o)].filter(r => !r.mute.some(m => memory.mute.includes(m))).sort(byPlace);
    },
    file: () => L.shared(read(), book, lent()),
    web: () => L.published(read(), web.list, web.found, lent()),
  };
  const start = ([b, p]) => blocks[b].pos + 1 + p;
  /** Du premier mot en cause au dernier ; sans mot en cause, le passage entier. */
  const ends = ({ marks, from, to }) => { const last = marks[marks.length - 1]; return last ? [marks[0], [last[0], last[2]]] : [from, to]; };

  /* ---------- montrer dans le texte ---------- */
  /** ruled : les paragraphes qui ont un filet ; words : les mots soulignés ; from, to : le passage qu'on lit. Des places dans doc. */
  function shownIn(doc, { ruled = [], words: under = [], from = -1, to = -1 }) {
    const marks = [];
    for (const p of ruled) { const n = doc.nodeAt(p); if (n && n.isTextblock) marks.push(Decoration.node(p, p + n.nodeSize, { class: 'wr-rd-p' })); }
    for (const [a, b] of under) if (a < b) marks.push(Decoration.inline(a, b, { class: 'wr-rd-u' }));
    return { ruled, words: under, from, to, set: marks.length ? DecorationSet.create(doc, marks) : DecorationSet.empty };
  }
  const plugin = new Plugin({
    key: KEY,
    state: {
      init: (_, { doc: d }) => shownIn(d, {}),
      // Le texte change : ce qui est montré le suit, jusqu'à la prochaine lecture
      apply(tr, was) {
        const now = tr.getMeta(KEY);
        if (now) return shownIn(tr.doc, now);
        if (!tr.docChanged) return was;
        const to = (p, side) => tr.mapping.map(p, side);
        return shownIn(tr.doc, { ruled: was.ruled.map(p => to(p, 1)), words: was.words.map(([a, b]) => [to(a, 1), to(b, -1)]), from: to(was.from, -1), to: to(was.to, 1) });
      },
    },
    props: { decorations: state => KEY.getState(state).set },
    view: () => {
      setTimeout(arrived, 0);
      return { update: (v, was) => moved(v.state, was) };
    },
  });
  /** Le filet dans la marge de ces passages ; pour celui qu'on lit, ses mots en cause aussi. cursor : le curseur s'y met. */
  function draw(cursor = false) {
    const view = env.view();
    if (!view || !KEY.getState(view.state)) return;
    const one = at === 'list' && !gone ? list[i] : null;
    const { set, from, to } = KEY.getState(view.state);
    const ruled = new Set();
    for (const r of one ? [one] : at ? [] : heard) {
      const [[first], [last]] = ends(r);
      for (let b = first; b <= last; b++) if (/[pq]/.test(blocks[b].kind)) ruled.add(blocks[b].pos);
    }
    if (!one && !ruled.size && set === DecorationSet.empty) return;
    const tr = view.state.tr.setMeta(KEY, { ruled: [...ruled], words: one ? one.marks.map(([b, x, y]) => [start([b, x]), start([b, y])]) : [], ...(one ? { from: start(one.from), to: start(one.to) } : { from, to }) });
    if (one && cursor) tr.setSelection(TextSelection.near(tr.doc.resolve(start(ends(one)[0]))));
    view.dispatch(tr);
  }
  /** Le passage se voit en entier s'il tient ; sinon, le premier mot en cause, vers le haut de l'écran. */
  function bringUp() {
    const r = list[i];
    const view = env.view();
    const place = pos => view.coordsAtPos(Math.min(pos, view.state.doc.content.size));
    const [first, last] = ends(r);
    const top = place(start(first)).top;
    const bottom = Math.max(top, place(start(last)).bottom);
    const f = env.frame();
    const tall = f.bottom - f.top;
    if (top >= f.top + 16 && bottom <= f.bottom - 16) return;
    env.slideBy(top - f.top - Math.max(28, Math.min((tall - (bottom - top)) / 2, tall * 0.3)));
  }

  /* ---------- la barre ---------- */
  const line = (does, name, what, off = false) => `<button type="button" data-rd="${does}"${off ? ' disabled' : ''}>${say(name)}<span>${say(what)}</span></button>`;
  const button = (does, label, main = false) => `<button type="button" class="btn ${main ? 'btn-primary' : 'btn-neutral'} btn-sm" data-rd="${does}">${say(label)}</button>`;
  const NOT_WHO = 'Ces remarques portent sur le style. Elles ne disent pas qui a écrit.';
  const beyond = () => `Cela ne remplace pas l'analyse ${/^(these|memoire)$/.test(env.kind()) ? 'de votre université' : 'd\'un outil spécialisé'}.`;
  const putAside = () => memory.kept.length + memory.lent.length + memory.mute.length > 0;

  /** La recherche en ligne est finie, il n'y a rien à montrer, ou plus rien : où l'on a cherché, et jusqu'où. */
  function outcome() {
    const { list: all, asked, stopped, offline } = web;
    const [full, half] = [true, false].map(yes => Object.keys(asked).filter(s => (asked[s] >= all.length) === yes));
    const short = half.map(s => (asked[s] ? `${s} n'a répondu que pour ${plural(asked[s], 'extrait')} sur ${all.length}. ` : `${s} n'a pas répondu. `)).join('');
    if (had) return { title: 'Tout est relu.', body: `${stopped ? 'Vous avez arrêté la recherche avant la fin. ' : short}${beyond()}` };
    if (offline) return { title: 'La recherche n\'a pas pu se faire.', body: 'Vérifiez votre connexion, puis réessayez.' };
    if (stopped) return { title: 'Recherche arrêtée.', body: 'Rien n\'avait été trouvé jusque-là.' };
    if (!full.length) return { title: 'La recherche n\'est pas allée au bout.', body: `${short}Réessayez plus tard.` };
    return { title: `Rien trouvé dans ${full.join(' et ')}.`, body: short + beyond() };
  }
  /** Il n'y a rien à montrer, ou plus rien : ce que l'on en dit. */
  function done() {
    if (of === 'web') return outcome();
    if (had) return { title: 'Tout est relu.' };
    if (of === 'file') return { title: `Rien en commun avec « ${cap(book.title, 40)} ».`, body: 'Aucune suite de neuf mots, à part les citations dont vous donnez la source.' };
    if (!blocks.some(b => countOf(b.text))) return { title: 'Ce texte est encore vide.' };
    if (of === 'style' && !isFrench(blocks)) return { title: 'La relecture du style ne sait lire que le français.' };
    return { title: 'Rien à signaler dans ce texte.' };
  }
  const VIEWS = {
    menu: () => ({
      title: 'Relire ce texte',
      // Une autre source de remarques (en tête de relecture.js) aurait ici sa ligne, et sa place dans LOOK
      html: `<div class="wr-menu">${line('style', 'Le style', 'Formules toutes faites, passages qui pourraient être de n\'importe qui.')}${line('loans', 'Les emprunts', 'Citations sans source, passages repris de vos documents, phrases déjà publiées.')}</div>
        <label class="wr-check"><input type="checkbox" id="wrRdOn"${live ? ' checked' : ''} /> <span>${say('Signaler pendant que j\'écris')} <small>${say('(le style seulement)')}</small></span></label>${putAside() ? `<button type="button" class="linklike" data-rd="forget">${say('Signaler de nouveau ce que j\'ai écarté')}</button>` : ''}`,
    }),
    loans: () => ({
      back: 'Relecture', title: 'Les emprunts',
      html: `<div class="wr-menu">${line('here', 'Dans ce texte', summary() || 'Rien à signaler.', !list.length)}${line('compare', 'Comparer à un document', 'Un PDF, un Word ou un texte. Il reste sur votre appareil.')}${line('search', 'Chercher si c\'est déjà publié', 'Dans HAL (thèses, articles) et Wikipédia. Vous voyez d\'abord ce qui part.')}</div>`,
    }),
    list() {
      const back = of === 'style' ? 'Relecture' : 'Les emprunts';
      const r = list[i];
      const nav = list.length > 0;
      if (gone && r) return { back, nav, title: 'Plus rien à signaler ici.', acts: button('next', 'Suivant', true) };
      const foot = of === 'style' && !told ? NOT_WHO : '';
      if (!r) { const { title, body } = done(); return { back, nav, foot, title, body: body && say(body) }; }
      const acts = [
        r.put && button('source', 'Ajouter une source', true),
        r.kind === 'file' && button('quote', 'En faire une citation', true),
        r.url && `<a class="btn btn-neutral btn-sm" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${say('Voir le document')}</a>`,
        button('keep', 'Je garde'),
        r.mute.length && button('mute', 'Ne plus signaler'),
      ];
      return { back, nav, foot, count: `${i + 1} sur ${list.length}`, title: r.title, body: `<span class="wr-rd-why">${say(r.why)}</span> ${say(r.tip)}`, acts: acts.filter(Boolean).join('') };
    },
    send() {
      const n = web.list.length;
      return {
        back: 'Les emprunts', title: 'Chercher si c\'est déjà publié',
        body: `<p>${say(`${n > 1 ? `${n} extraits de neuf mots de ce texte seront envoyés` : 'Un extrait de neuf mots de ce texte sera envoyé'} à HAL et à Wikipédia. Si l'on en retrouve un, les mots qui l'entourent partent aussi, pour vérifier. Rien d'autre ne part : ni votre nom, ni votre texte entier.`)}</p>
          ${open1 ? `<ol class="wr-rd-l">${web.list.map(x => { const [a, b] = [esc(x.text), `<small>${esc(x.next)}</small>`]; return `<li>${x.ahead ? `${b} ${a}` : `${a} ${b}`}</li>`; }).join('')}</ol>` : ''}`,
        acts: button('send', 'Chercher', true) + button('extracts', open1 ? 'Cacher les extraits' : 'Voir les extraits') + button('back', 'Annuler'),
      };
    },
    busy: () => ({ title: words[0], acts: asking ? button('stop', 'Arrêter') : '' }),
    say: () => ({ back: 'Les emprunts', title: words[0], body: words[1] && say(words[1]) }),
  };
  function summary() {
    const [quotes, twins] = ['quote', 'twice'].map(k => list.filter(r => r.kind === k).reduce((n, r) => n + (k === 'twice' ? r.keep.length : 1), 0));
    return [quotes && plural(quotes, 'citation sans source', 'citations sans source'), twins && plural(twins, 'phrase écrite deux fois', 'phrases écrites deux fois')].filter(Boolean).join(', ');
  }
  function paint() {
    const was = el.contains(document.activeElement) ? document.activeElement.dataset.rd || 'back' : '';
    const v = VIEWS[at]();
    el.dataset.at = at;
    const k = el.querySelector('.wr-rd-k');
    k.classList.toggle('hidden', !v.back);
    k.innerHTML = v.back ? `${icon('chevron-left')}<span>${say(v.back)}</span>` : '';
    $('wrRdT').textContent = typo(v.title);
    el.querySelector('.wr-rd-n').classList.toggle('hidden', !v.nav);
    $('wrRdN').textContent = v.count || '';
    el.querySelector('[data-rd="prev"]').disabled = i < 1;
    el.querySelector('[data-rd="next"]').disabled = i >= list.length;
    $('wrRdB').innerHTML = v.html || v.body || '';
    $('wrRdA').innerHTML = v.acts || '';
    $('wrRdM').classList.toggle('hidden', !v.html && !v.body && !v.acts);
    $('wrRdF').textContent = v.foot || '';
    if (was) (el.querySelector(`[data-rd="${was}"]:not(:disabled)`) || el).focus({ preventScroll: true });
  }
  /** Montre ce qu'il y a à montrer : la barre d'abord, elle prend sa place ; puis le passage, à côté d'elle. */
  function show() {
    paint();
    draw(true);
    if (at === 'list' && !gone && list[i]) {
      if (env.hand() && env.view().hasFocus()) env.view().dom.blur();      // le clavier fermé, le passage se voit
      bringUp();
    }
  }
  function go(where) {
    at = where;
    gone = false;
    if (where === 'loans') { of = 'here'; list = LOOK.here(); }
    show();
  }
  /** Les remarques, depuis la première ; near : depuis celle qui est sous le curseur, ou qui le suit. */
  function begin(kind, near = false) {
    of = kind;
    list = LOOK[kind]();
    const cursor = env.view().state.selection.head;
    i = near ? Math.max(0, list.findIndex(r => start(r.to) >= cursor)) : 0;
    at = 'list';
    gone = false;
    had = list.length > 0;
    told = false;
    show();
  }
  /** Le texte a changé, ou ce que l'on veut voir : la remarque en cours se retrouve à sa place, ou elle n'a plus lieu d'être. */
  function again() {
    const view = env.view();
    if (at === 'loans') { list = LOOK.here(); paint(); return; }
    if (at !== 'list') return;
    if (view.composing) { later(AGAIN); return; }                         // un accent, un mot du clavier : rien ne bouge avant la fin
    const { from, to } = KEY.getState(view.state);                        // from < 0 : le texte vient d'être remplacé
    const { head } = view.state.selection;
    const ended = !gone && i >= list.length;                              // « Tout est relu. » : on y reste, sauf si une remarque naît sous le curseur
    const stay = ended && had ? Infinity : i;
    list = LOOK[of]();
    had = had || list.length > 0;
    const around = (a, b) => list.findIndex(r => start(r.from) < b && start(r.to) > a);
    const same = ended ? around(head - 1, head + 1) : from < to ? around(from, to) : -1;
    const next = list.findIndex(r => start(r.from) >= from);
    gone = same < 0 && !ended && from >= 0;
    i = same >= 0 ? same : Math.min(list.length, !gone ? stay : next < 0 ? Infinity : next);
    paint();
    draw();
  }
  const later = ms => { clearTimeout(timer); timer = setTimeout(at ? again : listen, ms); };

  /* ---------- pendant que l'on écrit ---------- */
  function listen() {
    const view = env.view();
    if (at || !view || !env.here()) return;
    if (live && view.composing) { later(LEFT); return; }
    soon = false;
    heard = live ? LOOK.style() : [];
    draw();
    const n = heard.length;
    $('wrRdLive').textContent = typo(`Relecture : ${plural(n, 'passage')}`);
    $('wrRdLive').classList.toggle('hidden', !n);
    $('wrStatus').classList.toggle('heard', n > 0);
  }
  function hush() {
    $('wrRdLive').classList.add('hidden');
    $('wrStatus').classList.remove('heard');
  }
  const para = s => s.selection.$head.start();
  /** Le texte, ou le curseur, vient de bouger. */
  function moved(now, was) {
    if (now.doc === was.doc && now.selection.eq(was.selection)) return;
    if (at) { if (now.doc !== was.doc) later(AGAIN); return; }
    if (!live || now.doc === seen) return;
    soon = soon || para(now) !== para(was);
    later(soon ? LEFT : QUIET);
  }
  /** Un autre texte s'est ouvert, ou celui-ci vient d'être remplacé. */
  function arrived() {
    const now = env.here();
    if (!now) return;
    if (now.id !== openId) { openId = now.id; close(true); heard = []; hush(); }
    if (at) later(0); else if (live) later(LEFT);
  }

  /* ---------- ce que font les boutons ---------- */
  const stop = () => { if (asking) asking.abort(); asking = null; };
  function tell(...said) { words = said; at = 'say'; show(); }
  async function loans() {
    try {
      L = L || await import('./emprunts.js');
      if (!others) others = L.linesElsewhere((await env.others()).map(({ title, doc: d }) => ({ title, blocks: blocksOf(d, title) })));
    } catch (e) {
      console.warn('Relecture :', e);
      if (at) toast('Les emprunts n\'ont pas pu s\'ouvrir. Vérifiez votre connexion, puis réessayez.', 'warn');
      return;
    }
    if (at) go('loans');
  }
  /** Un document choisi : ce que ce texte en a repris, mot pour mot. */
  async function compare(file) {
    const name = cap(file.name.replace(/\.[a-z0-9]+$/i, '') || 'ce document', 60);
    const job = {};
    book = job;
    const wait = more => { if (book !== job) return; words = [`Lecture de « ${cap(name, 40)} »…${more}`]; at = 'busy'; paint(); };
    wait('');
    draw();
    try {
      const texts = await textsOf(file, (n, all) => { if (all > 20) wait(` page ${n} sur ${all}`); });
      if (book !== job) return;                                          // la barre s'est fermée entre-temps
      const got = L.bookOf(name, texts);
      if (!got.words) throw Object.assign(new Error('vide'), { code: 'empty' });
      book = got;
    } catch (e) {
      if (book !== job) return;
      book = null;
      console.warn('Relecture : document', e);
      tell(...(UNREAD[e.code] || ['Ce fichier n\'a pas pu être lu.', 'Enregistrez-le en PDF ou en .docx, puis réessayez.']));
      return;
    }
    const same = LOOK.file().reduce((n, { marks: [[b, x, y]] }) => n + countOf(blocks[b].text.slice(x, y)), 0);
    const mine = blocks.reduce((n, b) => n + (/[pq]/.test(b.kind) ? countOf(b.text) : 0), 0);
    if (mine > 300 && same > mine * 0.6) tell(`« ${cap(name, 40)} » contient déjà presque tout ce texte.`, 'C\'en est sans doute une autre version.'); else begin('file');
  }
  async function searchOnline() {
    const job = new AbortController();
    asking = job;
    const state = web;
    at = 'busy';
    draw();
    const got = await L.search(state.list, { fetch: (...a) => fetch(...a), signal: job.signal }, ({ service, done: n, all, wait }) => {
      if (asking !== job) return;
      words = [wait ? `${service} demande d'attendre ${plural(wait, 'seconde')}…` : `Recherche dans ${service} : ${Math.min(n + 1, all)} sur ${all}…`];
      paint();
    });
    if (web !== state) return;                                           // la barre s'est fermée entre-temps
    asking = null;
    Object.assign(web, got);
    begin('web');
  }
  /** Un geste qui change le texte : pas quand il est verrouillé. */
  function edit(run) {
    if (env.locked()) { toast('Ce texte ne peut pas être modifié ici pour l\'instant.', 'warn'); return; }
    if (seen !== doc()) { again(); if (gone || !list[i]) return; }
    run(list[i], env.view());
  }
  const DO = {
    close: () => close(),
    back() { stop(); go(at === 'loans' || (at === 'list' && of === 'style') ? 'menu' : 'loans'); },
    style: () => begin('style'),
    loans,
    here: () => begin('here'),
    compare: () => { $('wrRdFile').value = ''; $('wrRdFile').click(); },
    search() {
      if (navigator.onLine === false) { tell('Vous êtes hors connexion.', 'Cette recherche a besoin d\'internet.'); return; }
      open1 = false;
      web = { list: L.extracts(read()), found: [] };
      if (web.list.length) { at = 'send'; show(); } else tell('Ce texte est trop court pour en tirer des extraits.');
    },
    extracts() { open1 = !open1; paint(); },
    send: searchOnline,
    stop: () => asking.abort(),
    prev() { told = true; if (seen !== doc()) again(); i = Math.max(0, i - 1); gone = false; show(); },
    next() { told = true; if (seen !== doc()) again(); if (!gone) i = Math.min(list.length, i + 1); gone = false; show(); },
    keep: () => aside(of === 'style' ? 'kept' : 'lent', list[i].keep),
    mute() {
      const { mute } = list[i];
      aside('mute', mute);
      const back = () => {
        remember('mute', mute, true);
        if (at !== 'list') { later(0); return; }
        list = LOOK[of]();
        i = Math.max(0, list.findIndex(r => r.mute.some(m => mute.includes(m))));
        gone = false;
        show();
      };
      toast('Ce ne sera plus signalé, dans aucun de vos textes.', '', { key: 'wr-rd', duration: 7000, action: { label: 'Annuler', fn: back } });
    },
    forget() { for (const k of Object.keys(memory)) remember(k, memory[k], true); paint(); toast('Tout sera de nouveau signalé.', 'success'); },
    source: () => edit(({ put }) => { env.putCursor(start(put)); env.act('cite'); }),
    quote: () => edit(({ from, to }, view) => {
      const [a, b] = [start(from), start(to)];
      const tr = view.state.tr.insertText('\u00A0»', b).insertText('«\u00A0', a);
      view.dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, b + 4))));
      again();
    }),
  };
  /** Une remarque gardée ou écartée : on passe à la suivante. */
  function aside(k, some) {
    const from = start(list[i].from);
    remember(k, some);
    told = true;
    list = LOOK[of]();
    const next = list.findIndex(r => start(r.from) >= from);
    i = next < 0 ? list.length : next;
    show();
  }

  el.addEventListener('click', e => { const b = e.target.closest('[data-rd]'); if (b) DO[b.dataset.rd](); });
  el.addEventListener('change', e => {
    if (e.target.id === 'wrRdOn') { live = e.target.checked; set(liveStore, live ? '1' : null); }
    if (e.target.id === 'wrRdFile' && e.target.files[0]) compare(e.target.files[0]);
  });
  el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
  $('wrRdLive').addEventListener('click', () => env.act('relire', 'style'));

  /** Ouvre la barre : le premier écran, ou les remarques sur le style (le compteur touché pendant que l'on écrit). */
  function open(kind) {
    clearTimeout(timer);
    el.classList.remove('hidden');
    $('wr').classList.add('reading');
    hush();
    if (env.view().hasFocus()) env.view().dom.blur();
    if (kind) begin(kind, true); else go('menu');
    el.focus({ preventScroll: true });
  }
  /** quiet : on ne se remet pas à écrire (on change d'écran). */
  function close(quiet = false) {
    if (!at) return;
    clearTimeout(timer);
    at = '';
    stop();
    list = []; heard = []; others = book = web = null;
    el.classList.add('hidden');
    $('wr').classList.remove('reading');
    listen();
    if (!quiet) env.ready();
  }
  /** Le compte se ferme : ce que l'on attendait encore (un document, une réponse) n'a plus où se montrer. */
  function destroy() { clearTimeout(timer); stop(); at = ''; live = false; book = web = null; }

  return { plugin, open, close, destroy };
}
