/* ============================================================
   RELIRE — l'écran de la « Relecture » (ce qu'elle voit : relecture.js pour le style ; pour le plagiat, emprunts.js sur
   l'appareil et plagiat.js en ligne)
   Une petite barre, ouverte par le menu « … » de l'éditeur, qui reste là pendant que l'on corrige : sous la barre d'outils
   sur un ordinateur, en bas sur un téléphone, à la place des outils. Une remarque à la fois ; le texte défile jusqu'à elle.

   Chargée quand on s'en sert (write.js), ou à l'ouverture d'un texte si l'on a coché « Signaler pendant que j'écris » : elle
   relit alors le style quand on quitte un paragraphe, ou après deux secondes sans frappe, et ne montre qu'un filet dans la
   marge et un nombre près du compteur.

   Le détecteur d'IA a son écran à part (detecteur-ecran.js), chargé quand on l'ouvre : il montre ses passages ici.

   La recherche en ligne ne part qu'après un oui. Elle avance pendant que l'on écrit, même la barre fermée ; en pause ou arrêtée,
   elle reprend où elle en était.

   Ce qu'elle trouve n'est ni enregistré dans le compte, ni montré à d'autres. Se retient sur cet appareil :
     jdb_read_{uid}        { kept, lent, own : des empreintes de phrases (style, plagiat) et de passages (IA) ; mute : les formules et les documents à ne plus signaler }
     jdb_read_live_{uid}   « Signaler pendant que j'écris »
     jdb_read_net_{uid}    ce qui a déjà été cherché, et la référence de ce qui a été retrouvé (plagiat.js) ; jamais le texte
============================================================ */
import { closeHistory, Decoration, DecorationSet, Plugin, PluginKey, TextSelection, undo } from './vendor/prosemirror/pm.js';
import { blocksFrom, blocksOf, countOf, cutLines, isFrench, lexicon, mutedKeys, remarksOf, seam, sentencesOf } from './relecture.js';
import { typo } from './humour.js';
import { countWords } from './outline.js';

const AGAIN = 700;               // la barre est ouverte : on relit un instant après la dernière frappe
const QUIET = 2000;              // elle est fermée : après deux secondes sans frappe…
const LEFT = 400;                // … ou à la première pause, quand on a quitté le paragraphe
const MOST_KEPT = 3000;
const KEY = new PluginKey('relire');

/** Ce que chaque service lit, et ce qu'aucun ne voit (« Où j'ai cherché »). */
const PLACES = {
  HAL: 'Les thèses, les mémoires et les articles que les universités françaises y déposent, en entier.',
  'Wikipédia': 'Tous les articles de l\'encyclopédie.',
  OpenAlex: 'Des articles et des thèses du monde entier. Souvent, il n\'en lit qu\'une partie.',
};
const UNSEEN = 'Les livres récents, les sites web, les articles payants et les travaux d\'étudiants jamais publiés.';

const fmtInt = n => n.toLocaleString('fr-FR');
const cap = (s, n) => (s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s);
const plural = (n, one, more = `${one}s`) => `${fmtInt(n)} ${n > 1 ? more : one}`;
const among = some => some.join(', ').replace(/, ([^,]+)$/, ' et $1');

/** Un fichier de texte ; un vieux « Bloc-notes » n'écrit pas ses accents comme les autres. */
async function lettersOf(file) {
  const bytes = await file.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); }
}
/** Le texte d'un document, lu sur l'appareil, paragraphe par paragraphe : [{ text, kind, level }], comme blocksOf() de relecture.js. */
async function textsOf(file, step) {
  const head = String.fromCharCode(...new Uint8Array(await file.slice(0, 4).arrayBuffer()));
  if (head === '%PDF') {
    const { readPdfDocument } = await import('./pdfread.js');
    const { frontT = [], segments, scanned } = await readPdfDocument(file, { onProgress: step });
    if (scanned) throw Object.assign(new Error('images'), { code: 'pdf-scan' });
    const all = (texts = []) => texts.map(text => ({ text, kind: 'p' }));
    return [...all(frontT), ...segments.flatMap(s => [{ text: s.title || '', kind: 'h', level: s.level || 1, twice: true }, ...all(s.t)])];      // le titre est aussi dans son texte
  }
  const P = await import('./paper.js');
  const { content } = head.startsWith('PK') ? await P.fromDocx(await file.arrayBuffer()) : P.fromPlain(await lettersOf(file));
  const one = (node, kind, level) => { const [text, notes] = P.plain(node); return [{ text, kind, level }, ...notes.map(t => ({ text: t, kind: '' }))]; };
  return P.flat({ type: 'doc', content }).flatMap(({ kind, node, bib }) => {
    if (kind === 'table') return P.paras({ type: 'doc', content: [node] }).flatMap(x => one(x.node, ''));
    if (kind === 'scene' || kind === 'page') return [];
    return /^h\d/.test(kind) ? one(node, 'h', Number(kind[1])) : one(node, kind === 'quote' ? 'q' : kind === 'figure' || bib ? '' : 'p');
  });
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
  <input type="file" class="hidden" id="wrRdFile" accept=".pdf,.docx,.txt,.md,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain" aria-label="Choisir un document" />
</div>`;

/**
 * env, ce que l'éditeur lui prête : uid, $, esc, icon, toast, view(), act(nom, …), locked(), kind() (le type d'écrit), hand() (téléphone),
 *   here() → { id, title } du texte ouvert, ou null ; others() → [{ id, title, doc }], les autres textes du travail ; go(id) : en ouvre un ;
 *   frame() (la partie de l'écran où se voit le texte), slideBy(pixels), putCursor(place), ready() (on peut se remettre à écrire).
 */
export function createReader(env) {
  const { uid, $, esc, icon, toast } = env;
  const say = s => esc(typo(s));
  const tale = () => env.kind() === 'livre';

  /* ---------- ce qui se retient sur l'appareil ---------- */
  const store = `jdb_read_${uid}`;
  const liveStore = `jdb_read_live_${uid}`;
  const netStore = `jdb_read_net_${uid}`;
  const get = k => { try { return localStorage.getItem(k); } catch { return null; } };
  const set = (k, v) => { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* stockage bloqué : le temps de la séance */ } };
  let memory = { kept: [], lent: [], own: [], mute: [] };
  function recall() {
    let had = null;
    try { had = JSON.parse(get(store) || 'null'); } catch { /* illisible : on repart de rien */ }
    if (had) for (const k of Object.keys(memory)) if (Array.isArray(had[k])) memory[k] = had[k];
  }
  /** Retient ce que l'on garde ou écarte, dans kept, lent, own ou mute ; back : l'oublie. Un autre onglet a pu y toucher. */
  function remember(k, some, back = false) {
    recall();
    memory[k] = (back ? memory[k].filter(x => !some.includes(x)) : [...new Set([...memory[k], ...some])]).slice(-MOST_KEPT);
    set(store, JSON.stringify(memory));
  }
  recall();
  let live = get(liveStore) === '1';

  /* ---------- où l'on en est ---------- */
  let at = '';                // ce que montre la barre : '' (fermée), 'menu', 'ai' et 'aiworth' (detecteur-ecran.js), 'loans' (« Plagiat »), 'list' (les remarques), 'busy' (un document se lit), 'say' ;
                              // la recherche en ligne : 'send' (ce qui part), 'hunt' (elle avance), 'sum' (ce qu'elle a donné), 'where' (où l'on a cherché)
  let of = 'style';           // ces remarques : 'style', 'ai', 'here' (citations et phrases en double), 'file', 'web'
  let list = [];
  let i = 0;                  // celle qu'on lit ; list.length : la fin
  let gone = false;           // celle qu'on lisait vient d'être corrigée ; i est la suivante
  let did = '';               // … par ce bouton : ce qu'il a fait
  let had = false;            // il y avait quelque chose à dire
  let told = false;           // ce que ces remarques ne disent pas : dit une fois par relecture
  let words = [''];           // un message, ou une attente : ce qui est dit, puis ce qu'on peut faire
  let open1 = false;          // « Voir les extraits »
  let L = null;               // emprunts.js
  let N = null;               // plagiat.js
  let A = null;               // detecteur-ecran.js
  let rest = null;            // les autres textes du travail : [{ id, title, blocks }]
  let others = null;          // … leurs phrases
  let wide = null;            // … et leurs mots, prêts à être cherchés
  let book = null;            // le document que l'on compare : le temps de cette relecture
  let net = null;             // ce que la recherche en ligne a déjà vu et trouvé, lu sur l'appareil (plagiat.js, memory)
  let whole = false;          // elle porte sur tout le travail
  let plan = null;            // ce qui partirait : { book, left, all }
  let hunt = null;            // la recherche en cours, ou en pause : { book, whole, id, texts, job, now, paused, stopped } ; id : le seul texte où l'on cherche
  let last = null;            // la dernière finie : ce que plagiat.js en dit, et son id
  let blocks = [];            // le texte, tel qu'il a été lu
  let seen = null;            // … et le document d'où il vient
  let heard = [];             // en direct : les passages à relire
  let alike = [];             // … et ceux qui ressemblent à un texte d'IA
  let openId = (env.here() || {}).id;
  let timer = 0;
  let soon = false;           // on vient de quitter un paragraphe

  $('wrFind').insertAdjacentHTML('afterend', BAR);
  $('wrCount').insertAdjacentHTML('afterend', '<button type="button" class="wr-rd-live hidden" id="wrRdLive"></button><button type="button" class="wr-rd-live hidden" id="wrRdAi"></button><button type="button" class="wr-rd-live hidden" id="wrRdNet"></button>');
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
    /** Celui que l'on a sous les yeux reste là pendant que sa correction se relit. */
    ai() {
      const { from, to } = KEY.getState(env.view().state);
      return A.look(read(), p => at === 'list' && of === 'ai' && start(p.from) < to && start(p.to) > from);
    },
    file: () => L.shared(read(), book, lent()),
    web: () => N.published(read(), net, { ...lent(), muted: new Set(memory.mute) }),
  };
  const start = ([b, p]) => blocks[b].pos + 1 + p;
  /** Du premier mot en cause au dernier ; sans mot en cause, ou s'il est en cause tout entier, le passage. */
  const ends = ({ marks, from, to, whole: all }) => { const last = !all && marks[marks.length - 1]; return last ? [marks[0], [last[0], last[2]]] : [from, to]; };

  /* ---------- montrer dans le texte ---------- */
  /** ruled : les paragraphes qui ont un filet, [[place, sa couleur]] ; words : les mots soulignés ; from, to : le passage qu'on lit. Des places dans doc. */
  function shownIn(doc, { ruled = [], words: under = [], from = -1, to = -1 }) {
    const marks = [];
    for (const [p, tint] of ruled) { const n = doc.nodeAt(p); if (n && n.isTextblock) marks.push(Decoration.node(p, p + n.nodeSize, { class: `wr-rd-p${tint}` })); }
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
        return shownIn(tr.doc, { ruled: was.ruled.map(([p, tint]) => [to(p, 1), tint]), words: was.words.map(([a, b]) => [to(a, 1), to(b, -1)]), from: to(was.from, -1), to: to(was.to, 1) });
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
    const ruled = new Map();
    for (const r of one ? [one] : at ? [] : [...heard, ...alike]) {
      const [[first], [last]] = ends(r);
      for (let b = first; b <= last; b++) if (/[pq]/.test(blocks[b].kind)) ruled.set(blocks[b].pos, r.level ? ` is-${r.level}` : '');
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
  const NOT_WHO = { style: 'Ces remarques portent sur le style. Elles ne disent pas qui a écrit.', ai: 'Ce n\'est pas une preuve : il se trompe parfois, dans les deux sens.' };
  const HOME = { style: 'Relecture', ai: 'Détecteur d\'IA' };
  const beyond = () => `Cela ne remplace pas l'analyse ${/^(these|memoire)$/.test(env.kind()) ? 'de votre université' : 'd\'un outil spécialisé'}.`;
  const putAside = () => Object.values(memory).some(x => x.length);

  /* La recherche en ligne : ce texte seul, ou tous. Lu une fois, tant que rien ne change. */
  let mine = null;
  const own = () => { const now = read(); if (!mine || mine.blocks !== now) mine = { blocks: now, book: N.readAll([{ blocks: now }]) }; return mine.book; };
  const ago = days => (days < 1 ? 'aujourd\'hui' : days < 2 ? 'hier' : `il y a ${days} jours`);
  const passages = n => plural(n, 'passage retrouvé', 'passages retrouvés');
  /** Ce qu'elle a trouvé, compté : un texte que tout le monde recopie se dit à part. */
  function tallied(all) {
    const n = all.filter(r => !r.crowd).length;
    const usual = all.length - n;
    return { n, usual, said: [n && passages(n), usual && plural(usual, 'texte très répandu', 'textes très répandus')].filter(Boolean).join(', ') };
  }
  /** Ce qu'elle a donné jusqu'ici, partout : dans ce texte, et dans les autres. */
  function results() {
    const here = LOOK.web();
    const there = net.found.length ? (rest || []).map(x => ({ ...x, all: N.published(x.blocks, net, { kept: new Set(memory.lent), muted: new Set(memory.mute) }) })).filter(x => x.all.length) : [];
    const all = [here, ...there.map(x => x.all)].flat();
    return { here, there, ...tallied(all), words: all.reduce((n, r) => n + (r.crowd ? 0 : r.found), 0) };
  }
  /** Plus rien à voir dans ces textes : quelque chose y a pourtant été retrouvé, qui a reçu sa source ou que l'on garde. */
  const settled = all => all.some(b => N.published(b, net, { bare: true }).length > 0);
  /** Sa ligne, dans « Plagiat ». */
  function state() {
    if (hunt) return `${hunt.paused ? 'En pause' : 'Recherche en cours'} : ${far()}.`;
    const left = N.leftIn(own(), net);
    if (left.days === null) return 'Dans HAL, Wikipédia et OpenAlex. Vous voyez d\'abord ce qui part.';
    const { said } = tallied(LOOK.web());
    return `${said || (settled([read()]) ? 'Tout est relu' : left.by.HAL ? 'Recherche pas finie' : 'Rien de retrouvé')}. ${left.by.HAL ? undone(left) : `Cherché ${ago(left.days)}.`}`;
  }
  /** Ce qui n'est pas encore cherché : des mots, ou, si HAL a tout lu, les services qui n'ont pas fini. */
  function undone({ by }) {
    if (by.HAL) return `Il reste ${plural(by.HAL, 'mot')} à chercher.`;
    const late = N.SERVICES.filter(s => by[s]);
    return late.length ? `${among(late)} n'${late.length > 1 ? 'ont' : 'a'} pas tout lu.` : '';
  }
  /** Où elle en est, en mots : les trois services ensemble. */
  function far() {
    const all = Object.values((hunt.now || {}).services || {});
    const share = all.reduce((n, x) => n + (x.all ? x.done / x.all : 0), 0) / Math.max(1, all.length);
    return `${fmtInt(Math.floor(share * hunt.book.count))} mots sur ${fmtInt(hunt.book.count)}`;
  }
  /** Ce qu'elle a trouvé jusqu'ici, dans les textes qu'elle lit : { n, said, here } ; here : ce que ce texte a déjà à montrer. Recompté seulement quand elle trouve. */
  let tally = {};
  function soFar(h) {
    const k = (h.now || {}).found || 0;
    if (tally.h !== h || tally.k !== k || (at && tally.blocks !== read())) {
      const o = { kept: new Set(memory.lent), muted: new Set(memory.mute) };
      tally = { h, k, blocks, ...tallied(h.texts.flatMap(b => N.published(b, net, o))), here: at ? LOOK.web().length : 0 };
    }
    return tally;
  }
  /** La dernière recherche, si elle portait sur ce texte. */
  const lately = () => (last && (!last.id || last.id === (env.here() || {}).id) ? last : null);
  /** Les services qui n'ont pas tout cherché, et pourquoi. */
  function short() {
    const now = lately();
    if (!now) return '';
    if (now.stopped) return 'Vous avez arrêté la recherche avant la fin.';
    return Object.entries(now.services).filter(([, x]) => x.how !== 'done').map(([name, x]) => (x.how === 'spent' ? `${name} a atteint sa limite du jour.` : !x.done ? `${name} n'a pas répondu.` : `${name} n'a pas tout lu.`)).join(' ');
  }
  /** Mesuré : dix pages en une minute, cinquante en trois ou quatre, cent en cinq ou six ; davantage quand un service fait attendre. */
  const minutes = n => { const s = n * 0.2 + 40; return s < 50 ? 'moins d\'une minute' : `environ ${plural(Math.max(1, Math.round(s / 60)), 'minute')}`; };
  /** Il n'y a rien à montrer, ou plus rien : ce que l'on en dit. */
  function done() {
    if (of === 'web') return { title: 'Tout est relu.', body: beyond() };
    if (had) return { title: 'Tout est relu.' };
    if (of === 'file') return { title: `Rien en commun avec « ${cap(book.title, 40)} ».`, body: 'Aucune suite de neuf mots, à part les citations dont vous donnez la source.' };
    if (!blocks.some(b => countOf(b.text))) return { title: 'Ce texte est encore vide.' };
    if (of === 'style' && !isFrench(blocks)) return { title: 'La relecture du style ne sait lire que le français.' };
    return { title: 'Rien à signaler dans ce texte.' };
  }
  const VIEWS = {
    menu: () => ({
      title: 'Relire ce texte',
      // Une autre source de remarques (en tête de relecture.js) aurait ici sa ligne, et sa place dans LOOK, comme le détecteur
      html: `<div class="wr-menu">${line('style', 'Le style', 'Formules toutes faites, passages qui pourraient être de n\'importe qui.')}${line('ai', 'Détecteur d\'IA', 'Les passages qui ressemblent à un texte d\'IA. Rien ne quitte votre appareil.')}${line('loans', 'Plagiat', 'Ce qui est déjà publié, un document à comparer, les citations sans source, les phrases écrites deux fois.')}</div>
        <label class="wr-check"><input type="checkbox" id="wrRdOn"${live ? ' checked' : ''} /> <span>${say('Signaler pendant que j\'écris')} <small>${say('(le style seulement)')}</small></span></label>${putAside() ? `<button type="button" class="linklike" data-rd="forget">${say('Signaler de nouveau ce que j\'ai écarté')}</button>` : ''}`,
    }),
    loans: () => ({
      back: 'Relecture', title: 'Plagiat',
      html: `<div class="wr-menu">${line('search', 'Chercher ce qui est déjà publié', state())}${line('compare', 'Comparer à un document', 'Un PDF, un Word ou un texte. Il reste sur votre appareil.')}${line('here', 'Citations et phrases en double', summary() || 'Aucune citation sans source, aucune phrase écrite deux fois.', !list.length)}</div>`,
    }),
    list() {
      const back = HOME[of] || (of !== 'web' ? 'Plagiat' : hunt ? 'Recherche' : 'Résultat');
      const r = list[i];
      const nav = list.length > 0;
      const over = did || (of === 'ai' ? 'Ce passage ne ressemble plus à un texte d\'IA.' : 'Plus rien à signaler ici.');
      if (gone && (r || of === 'ai')) return { back, nav, title: over, acts: button('next', 'Suivant', true) };
      const foot = told ? '' : NOT_WHO[of] || '';
      if (r && r.wait) return { back, nav, title: r.title };
      if (!r) { const { title, body } = done(); return { back, nav, foot, title, body: body && say(body) }; }
      // Le geste qui convient, puis « Je garde » ; ce qui vaut pour tout un document, en petit
      const acts = [
        r.does === 'quote' ? button('quote', r.note ? 'En faire une citation' : 'Mettre entre guillemets', true) : (r.put || r.does) && button('source', r.note ? 'Ajouter la source' : 'Ajouter une source', true),
        button('keep', 'Je garde'),
        r.mute.length && !r.url && button('mute', 'Ne plus signaler'),
      ];
      const spot = r.url ? r.why.indexOf(r.name) : -1;
      const why = spot < 0 ? say(r.why) : `${say(r.why.slice(0, spot))}<a class="linklike" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${say(r.name)}</a>${say(r.why.slice(spot + r.name.length))}`;
      return {
        back, nav, foot, count: `${i + 1} sur ${list.length}`, title: r.title, acts: acts.filter(Boolean).join(''),
        body: `<p><span class="wr-rd-why">${why}</span> ${say(r.tip)}</p>${r.url && !r.crowd ? `<p class="wr-rd-j"><button type="button" class="linklike" data-rd="mute">${say('Ignorer ce document')}</button></p>` : ''}`,
      };
    },
    send() {
      const { book: b, left } = plan;
      const n = left.probes;
      const late = N.SERVICES.filter(s => left.by[s]);
      const size = c => `<small>${say(`(${fmtInt(c)} mots)`)}</small>`;
      const pick = rest.length ? `<div class="wr-rd-o">${[['', 'Ce texte', own().count], ['1', `Tout le travail, ${rest.length + 1} textes`, plan.all]].map(([v, name, c]) => `<label class="wr-check"><input type="radio" name="wrRdAll" value="${v}"${!!v === whole ? ' checked' : ''} /> <span>${say(name)} ${size(c)}</span></label>`).join('')}</div>` : '';
      const part = left.days !== null && left.words < b.count * 0.95 ? ' Le reste a déjà été cherché, et n\'a pas changé.' : '';
      return {
        back: 'Plagiat', title: 'Chercher ce qui est déjà publié',
        body: `${pick}<p>${n ? say(`${n > 1 ? `${fmtInt(n)} extraits de six mots partiront` : 'Un extrait de six mots partira'} vers ${among(late)}.${left.by.HAL ? `${part} Quand l'un d'eux est retrouvé, les mots d'alentour partent aussi : HAL peut recevoir, par petits bouts, la plus grande partie du texte.` : ' HAL a déjà tout lu, et ne reçoit rien de nouveau.'}`) : say(`${whole ? 'Tout votre travail' : 'Tout ce texte'} a été cherché ${ago(left.days || 0)}, et n'a pas changé depuis.`)}</p>
          ${n ? `<p>${say('Ne partent jamais : vos titres, les nombres, et les mots à majuscule, donc les noms. Un entretien ou un dossier de patient partirait sans les noms : cherchez plutôt les autres chapitres.')}</p>
          <p>${say(`Comptez ${minutes(n)}, parfois plus : ces services font attendre. Vous pouvez écrire pendant ce temps.`)}</p>` : ''}
          ${open1 ? `<ol class="wr-rd-l">${left.asks.map(q => `<li>${esc(q.text)}</li>`).join('')}</ol>` : ''}`,
        acts: n ? button('send', 'Chercher', true) + button('extracts', open1 ? 'Cacher les extraits' : 'Voir les extraits') + button('back', 'Annuler') : button('afresh', 'Tout chercher de nouveau') + button('back', 'Annuler'),
      };
    },
    hunt() {
      const { paused, now } = hunt;
      const late = Object.entries((now || {}).services || {}).filter(([, x]) => x.wait);
      const waits = late.some(([, x]) => x.cut) && navigator.onLine === false ? 'Plus de connexion : la recherche reprendra d\'elle-même.'
        : late.map(([name, x]) => (x.cut ? `${name} n'a pas répondu : nouvel essai dans un instant.` : `${name} demande d'attendre ${plural(Math.ceil(x.wait), 'seconde')}.`)).join(' ');
      const { said, here } = soFar(hunt);
      return {
        back: 'Plagiat', title: `${paused ? 'En pause' : 'Recherche en cours'} : ${far()}`,
        body: say([said ? `Déjà ${said}.` : '', paused ? 'Ce qui est cherché ne le sera pas deux fois.' : waits].filter(Boolean).join(' ')),
        acts: (here ? button('see', here > 1 ? 'Les voir' : 'Le voir', !paused) : '') + (paused ? button('resume', 'Reprendre', true) : button('pause', 'Pause')) + button('stop', 'Arrêter'),
        foot: paused ? '' : 'Vous pouvez écrire, ou fermer cette barre : la recherche continue.',
      };
    },
    sum() {
      const { here, there, n, usual, said, words: w } = results();
      const { days, pieces, by } = plan.left;
      const all = whole ? plan.all : own().count;
      const calm = !n && !usual && settled([read(), ...rest.map(x => x.blocks)]);
      const { offline = false } = lately() || {};
      const why = short();
      const more = !pieces && !whole && rest.length > 0 && N.leftIn(wide = wide || N.readAll(rest), net).pieces > 0;
      const list1 = there.map(x => `<button type="button" class="linklike" data-rd="other" data-id="${esc(x.id)}">${say(`« ${cap(x.title, 40)} » : ${tallied(x.all).said}`)}</button>`).join('');
      return {
        back: 'Plagiat', title: n ? `${passages(n)}, ${fmtInt(w)} mots sur ${fmtInt(Math.max(all, w))}` : usual ? `${said}.` : offline ? 'La recherche n\'a pas pu se faire.' : calm ? 'Tout est relu.' : by.HAL ? 'La recherche n\'est pas finie.' : 'Rien de retrouvé.',
        body: `<p>${say((offline ? ['Vérifiez votre connexion, puis réessayez.'] : [why, !why || by.HAL ? undone(plan.left) : '',
          n && usual ? `À part, sans compter : ${plural(usual, 'texte très répandu', 'textes très répandus')}, que beaucoup de documents ont aussi.` : usual ? `Beaucoup de documents ${usual > 1 ? 'les ' : 'l\''}ont aussi : une loi, un serment, une définition ?` : '',
          n ? 'Retrouvé ne veut pas dire copié : ce peut être une formule, une définition ou un texte de vous.' : calm ? 'Ce qui a été retrouvé a sa source, ou vous le gardez.' : by.HAL ? '' : `${usual ? 'Rien d\'autre n\'a été retrouvé, ce qui' : 'Cela'} ne prouve rien : beaucoup de textes ne sont dans aucun de ces trois services. ${beyond()}`]).filter(Boolean).join(' '))}</p>${list1 ? `<p class="wr-rd-j">${list1}</p>` : ''}`,
        acts: (here.length ? button('see', here.length > 1 ? (there.length ? 'Voir ceux de ce texte' : 'Les voir un par un') : there.length ? 'Voir celui de ce texte' : 'Le voir', true) : '') + (pieces ? button('ask', offline ? 'Réessayer' : whole && !N.leftIn(own(), net).pieces ? 'Chercher dans tout le travail' : 'Chercher le reste', !here.length) : more ? button('wide', 'Chercher dans tout le travail') : '') + button('where', 'Où j\'ai cherché'),
        foot: days === null ? '' : `Cherché ${ago(days)}.`,
      };
    },
    where: () => ({
      back: 'Résultat', title: 'Où j\'ai cherché',
      html: `<dl class="wr-rd-w">${N.SERVICES.map(name => { const now = lately(); const x = now && now.services[name]; const left = plan.left.by[name]; return `<div><dt>${say(name)}</dt><dd>${say(PLACES[name])}${left ? ` <b>${say(`${x && x.how === 'spent' ? 'Sa limite du jour est atteinte : il' : x && x.how === 'mute' ? 'Il n\'a pas répondu : il' : 'Il'} lui reste ${plural(left, 'mot')} à lire.`)}</b>` : ''}</dd></div>`; }).join('')}
        <div><dt>${say('Ce qui n\'y est pas')}</dt><dd>${say(`${UNSEEN} Les noms et les nombres ne partent pas : ils ne sont donc pas comparés. Ne rien trouver ne prouve donc rien. ${beyond()}`)}</dd></div></dl>`,
    }),
    ai: () => A.views.ai(), aidoc: () => A.views.aidoc(), aiworth: () => A.views.aiworth(),
    busy: () => ({ title: words[0] }),
    say: () => ({ back: 'Plagiat', title: words[0], body: words[1] && say(words[1]) }),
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
    for (const id of ['wrRdT', 'wrRdB']) $(id).setAttribute('aria-live', at === 'hunt' ? 'off' : 'polite');     // l'avancée change sans arrêt : personne ne veut l'entendre à chaque fois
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
    did = '';
    paint();
    draw(true);
    if (at === 'list' && !gone && list[i]) {
      if (env.hand() && env.view().hasFocus()) env.view().dom.blur();      // le clavier fermé, le passage se voit
      bringUp();
    }
  }
  function go(where) {
    at = where;
    if (A) A.follow(0);
    gone = false;
    if (where === 'loans') { of = 'here'; list = LOOK.here(); }
    if (where === 'sum') ready();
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
    if (/^ai/.test(at)) { paint(); return; }
    if (at === 'sum') { ready(); paint(); return; }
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
    alike = A && A.live() ? LOOK.ai() : [];
    draw();
    const n = heard.length;
    $('wrRdLive').textContent = typo(`Relecture : ${plural(n, 'passage')}`);
    $('wrRdLive').classList.toggle('hidden', !n);
    murmur();
  }
  function hush() {
    $('wrRdLive').classList.add('hidden');
    $('wrStatus').classList.remove('heard');
    murmur();
  }
  const para = s => s.selection.$head.start();
  /** Le texte, ou le curseur, vient de bouger. */
  function moved(now, was) {
    if (now.doc === was.doc && now.selection.eq(was.selection)) return;
    if (A && now.doc !== was.doc) A.follow();
    if (at) { if (now.doc !== was.doc) later(AGAIN); return; }
    if (!(live || (A && A.live())) || now.doc === seen) return;
    soon = soon || para(now) !== para(was);
    later(soon ? LEFT : QUIET);
  }
  /** Un autre texte s'est ouvert, ou celui-ci vient d'être remplacé. */
  function arrived() {
    const now = env.here();
    if (!now) return;
    if (now.id !== openId) {
      openId = now.id;
      const busy = !!A && A.busy();                                        // il lit encore tout le travail : ses autres textes sont ceux d'ici, à présent
      close(true);
      heard = alike = [];
      hush();
      if (busy) env.others().then(texts => { if (rest) rest = texts.map(({ id, title, doc: d }) => ({ id, title, blocks: blocksOf(d, title) })); }).catch(() => {});
    }
    if (at) later(0); else if (live || (A && A.live())) later(LEFT);
    if (A) A.follow(LEFT);
  }

  /* ---------- ce que font les boutons ---------- */
  function tell(...said) { words = said; at = 'say'; show(); }
  /** Une partie de la relecture qui se charge quand on la demande. Vrai : elle est là. */
  async function part(load) {
    try {
      await load();
    } catch (e) {
      console.warn('Relecture :', e);
      if (at) toast('Cette partie de la relecture n\'a pas pu s\'ouvrir. Vérifiez votre connexion, puis réessayez.', 'warn');
      return false;
    }
    return true;
  }
  const loans = (where = 'loans') => part(tools).then(ok => { if (ok && at && where) go(where); return ok; });
  /** Ce qu'il faut pour chercher : les calculs, les autres textes du travail, et ce que l'on a déjà vu. */
  async function tools() {
    [L, N] = await Promise.all([L || import('./emprunts.js'), N || import('./plagiat.js')]);
    if (!net) { let raw = null; try { raw = JSON.parse(get(netStore) || 'null'); } catch { /* illisible : on repart de rien */ } net = N.remember(raw); }
    if (!others) others = L.linesElsewhere(await theRest());
  }
  let inDoc = false;          // le détecteur lit un document, pas ce texte
  const theRest = async () => { if (!rest) rest = (await env.others()).map(({ id, title, doc: d }) => ({ id, title, blocks: blocksOf(d, title) })); return rest; };
  /** Le détecteur d'IA : son écran arrive quand on s'en sert, lui quand on le télécharge. */
  async function detector() {
    if (!A) {
      const { createDetector } = await import('./detecteur-ecran.js');
      A = A || createDetector({
        uid, esc, say, button, get, set, tale, blocks: read, rest: () => rest || [], mine: () => new Set(memory.own),
        free: () => !env.locked(), shown: () => at === 'ai' || (at === 'list' && of === 'ai'),
        changed(told) {
          if (at === 'ai' || at === 'aidoc') paint(); else if (at === 'list' && of === 'ai') again(); else if (!at) listen();
          if (told && !at && env.here()) toast(typo(A.said()), A.trouble() ? 'warn' : '', { key: 'wr-rd', duration: 9000, action: { label: 'Voir', fn: () => env.act('relire', inDoc ? 'aidoc' : 'ai') } });
        },
      });
    }
    await A.ready();
    return A;
  }
  let picked = '';
  const pick = what => { picked = what; $('wrRdFile').value = ''; $('wrRdFile').click(); };
  const nameOf = file => cap(file.name.replace(/\.[a-z0-9]+$/i, '') || 'ce document', 60);
  const unread = e => { console.warn('Relecture : document', e); tell(...(UNREAD[e.code] || ['Ce fichier n\'a pas pu être lu.', 'Enregistrez-le en PDF ou en .docx, puis réessayez.'])); };
  /** Un document choisi, pour le détecteur d'IA. */
  async function scan(file) {
    const name = nameOf(file);
    const wait = more => { words = [`Lecture de « ${cap(name, 40)} »…${more}`]; at = 'busy'; paint(); };
    const job = book = {};
    wait('');
    draw();
    try {
      const got = await textsOf(file, (n, all) => { if (all > 20 && book === job) wait(` page ${n} sur ${all}`); });
      if (book !== job) return;                                            // la barre s'est fermée entre-temps
      if (!got.some(x => x.text.trim())) throw Object.assign(new Error('vide'), { code: 'empty' });
      inDoc = true;
      A.ask(false, { name, blocks: blocksFrom(got) });
      go('aidoc');
    } catch (e) {
      if (book === job) unread(e);
    }
    if (book === job) book = null;
  }
  /** Un document choisi : ce que ce texte en a repris, mot pour mot. */
  async function compare(file) {
    const name = nameOf(file);
    const job = {};
    book = job;
    const wait = more => { if (book !== job) return; words = [`Lecture de « ${cap(name, 40)} »…${more}`]; at = 'busy'; paint(); };
    wait('');
    draw();
    try {
      const texts = await textsOf(file, (n, all) => { if (all > 20) wait(` page ${n} sur ${all}`); });
      if (book !== job) return;                                          // la barre s'est fermée entre-temps
      const got = L.bookOf(name, texts.filter(x => x.text && !x.twice).map(x => x.text));
      if (!got.words) throw Object.assign(new Error('vide'), { code: 'empty' });
      book = got;
    } catch (e) {
      if (book !== job) return;
      book = null;
      unread(e);
      return;
    }
    const same = LOOK.file().reduce((n, { marks: [[b, x, y]] }) => n + countOf(blocks[b].text.slice(x, y)), 0);
    const mine = blocks.reduce((n, b) => n + (/[pq]/.test(b.kind) ? countOf(b.text) : 0), 0);
    if (mine > 300 && same > mine * 0.6) tell(`« ${cap(name, 40)} » contient déjà presque tout ce texte.`, 'C\'en est sans doute une autre version.'); else begin('file');
  }
  /** Ce qui partirait maintenant : ce texte ou tout le travail, moins ce qui a déjà été cherché. */
  function ready() {
    const b = whole ? N.readAll([{ blocks: read() }, ...rest]) : own();
    plan = { book: b, left: N.leftIn(b, net), all: whole ? b.count : own().count + (rest || []).reduce((n, x) => n + x.blocks.reduce((m, y) => m + (/[pq]/.test(y.kind) ? countWords(y.text) : 0), 0), 0) };
  }
  /** Chercher ; was : reprendre celle-là. La barre peut se fermer : la recherche avance, et le dit près du compteur. */
  async function searchOnline(was) {
    const me = { ...(was || { book: plan.book, whole, id: whole ? '' : env.here().id, here: env.here().id, texts: [blocks, ...(whole ? rest.map(x => x.blocks) : [])] }), job: new AbortController(), now: null, paused: false, stopped: false };
    hunt = me;
    at = 'hunt';
    show();
    const keep = () => set(netStore, JSON.stringify(net));
    const got = await N.search(me.book, net, { fetch: (...a) => fetch(...a), signal: me.job.signal, lang: isFrench(me.texts[0]) ? 'fr' : 'en', online: () => navigator.onLine !== false }, {
      keep, step: now => { if (hunt !== me) return; me.now = now; if (at === 'hunt') paint(); else murmur(); },
    }).catch(e => { console.warn('Recherche en ligne :', e); return { services: {}, found: 0, stopped: false, offline: true }; });
    if (hunt !== me || me.paused) return;
    hunt = null;
    last = { ...got, id: me.id };
    const away = !lately();                                              // on lit maintenant un autre texte
    if (at === 'hunt') { go(away ? 'loans' : 'sum'); if (!away) return; }
    if ((env.here() || {}).id === me.here) { me.texts[0] = read(); tally = {}; }     // on y a écrit depuis : ce qui est dit est vrai maintenant
    const { n, said } = soFar(me);
    murmur(n);
    if (at === 'loans' && !away) { paint(); return; }
    if (at === 'list' && of === 'web' && !away) again();                 // on lisait déjà les premiers : les autres suivent
    if (env.here()) toast(got.offline ? 'La recherche n\'a pas pu se faire. Vérifiez votre connexion.' : `Recherche finie : ${said || 'rien de retrouvé'}.`, '', { key: 'wr-rd', duration: 7000, action: { label: 'Voir', fn: seeWeb } });
  }
  /** Près du compteur, ou à la fin : où en est la recherche ; ce qu'elle a donné, dans le texte où l'on a cherché. */
  const seeWeb = () => (hunt || lately() || !last ? Promise.resolve() : env.go(last.id)).then(() => env.act('relire', 'web'));
  /** La barre est fermée : une ligne près du compteur dit où en est la recherche, puis ce qu'elle a trouvé. */
  function murmur(found = 0) {
    const ai = A && !at ? A.murmur() : '';
    $('wrRdAi').textContent = typo(ai);
    $('wrRdAi').classList.toggle('hidden', !ai);
    const b = $('wrRdNet');
    b.textContent = hunt ? typo(`Plagiat : ${hunt.paused ? 'en pause' : far()}`) : found ? typo(`Plagiat : ${plural(found, 'passage')}`) : '';
    b.classList.toggle('hidden', !!at || !b.textContent);
    $('wrStatus').classList.toggle('heard', !at && (!!b.textContent || !!ai || heard.length > 0));
  }
  /** Un geste qui change le texte : pas quand il est verrouillé. */
  function edit(run) {
    if (env.locked()) { toast(LOCKED, 'warn'); return; }
    if (seen !== doc()) { again(); if (gone || !list[i]) return; }
    run(list[i], env.view());
  }
  const LOCKED = 'Ce texte ne peut pas être modifié ici pour l\'instant.';
  const KEEPS = { style: 'kept', ai: 'own' };
  const DO = {
    close: () => close(),
    back() { go(at === 'loans' || at === 'ai' || (at === 'list' && of === 'style') ? 'menu' : /^ai/.test(at) || (at === 'list' && of === 'ai') ? 'ai' : at === 'where' || (at === 'list' && of === 'web') ? (hunt ? 'hunt' : 'sum') : 'loans'); },
    style: () => begin('style'),
    /** Déjà sur l'appareil : il lit tout de suite. */
    ai: () => part(async () => { await Promise.all([detector(), theRest()]); inDoc = false; if (!A.busy()) A.all(false); go('ai'); if (A.kept() && !A.busy()) A.ask(); }),
    airun: () => A.ask(),
    aiall: () => A.ask(true),
    aistop: () => A.halt(),
    aifile: () => pick('ai'),
    /** Un texte copié d'un PDF : ses lignes redeviennent des paragraphes, puis il se lit. */
    aijoin() {
      if (env.locked()) { toast(LOCKED, 'warn'); return; }
      const view = env.view();
      const all = read();
      const words = lexicon(all);
      const tr = closeHistory(view.state.tr);
      for (const [a, b] of cutLines(all).reverse()) for (let k = b; k > a; k--) {
        const [end, head, glue] = seam(all[k - 1].text, all[k].text, words);
        const at = all[k].pos - 1;
        tr.join(all[k].pos);
        if (glue) tr.insertText(glue, at - end, at + head); else tr.delete(at - end, at + head);
      }
      view.dispatch(tr);
      const { doc } = view.state;
      A.ask();
      toast('Les lignes sont recollées.', 'success', { key: 'wr-rd', action: { label: 'Annuler', fn: () => {
        const v = env.view();
        if (v !== view || v.state.doc !== doc) toast('Le texte a changé depuis. Annulez avec la flèche.', 'warn', { key: 'wr-rd' }); else if (undo(v.state, v.dispatch)) again();
      } } });
    },
    aisee: () => begin('ai'),
    aiworth: () => go('aiworth'),
    aiother(b) { env.go(b.dataset.id).then(() => env.act('relire', 'ai')); },
    aidrop: () => A.drop().then(() => { go('ai'); toast('Le détecteur n\'est plus sur cet appareil.', 'success'); }),
    versions: () => env.act('versions'),
    loans: () => loans(),
    here: () => begin('here'),
    compare: () => pick('compare'),
    /** Déjà cherché : ce que cela a donné. Sinon, ce qui partirait. */
    search() {
      if (hunt) { go('hunt'); return; }
      if (N.leftIn(own(), net).days === null) DO.ask(); else go('sum');
    },
    ask() {
      if (navigator.onLine === false) { tell('Vous êtes hors connexion.', 'Cette recherche a besoin d\'internet.'); return; }
      open1 = false;
      ready();
      if (plan.book.pieces.some(p => p.probes.length)) { at = 'send'; show(); } else tell('Ce texte est trop court pour en tirer des extraits.');
    },
    wide() { whole = true; DO.ask(); },
    extracts() { open1 = !open1; paint(); },
    afresh() { for (const p of plan.book.pieces) delete net.seen[p.print.toString(36)]; ready(); paint(); },
    send: () => searchOnline(),
    pause() { hunt.paused = true; hunt.job.abort(); paint(); },
    /** Le texte a pu changer pendant la pause : il est relu, s'il est toujours ouvert. */
    resume() {
      if (hunt.id && hunt.id !== env.here().id) { searchOnline(hunt); return; }
      ({ whole } = hunt);
      ready();
      searchOnline();
    },
    stop() { const { paused, now } = hunt; hunt.stopped = true; if (!paused) { hunt.job.abort(); return; } last = { ...now, stopped: true, id: hunt.id }; hunt = null; go(lately() ? 'sum' : 'loans'); },
    see: () => begin('web'),
    where: () => go('where'),
    other(b) { env.go(b.dataset.id).then(() => env.act('relire', 'web')); },
    prev() { told = true; if (seen !== doc()) again(); i = Math.max(0, i - 1); gone = false; show(); },
    next() { told = true; if (seen !== doc()) again(); if (!gone) i = Math.min(list.length, i + 1); gone = false; show(); },
    keep: () => aside(KEEPS[of] || 'lent', list[i].keep),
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
      toast(/^doc:/.test(mute[0]) ? 'Ce document ne sera plus signalé, dans aucun de vos textes.' : 'Ce ne sera plus signalé, dans aucun de vos textes.', '', { key: 'wr-rd', duration: 7000, action: { label: 'Annuler', fn: back } });
    },
    forget() { for (const k of Object.keys(memory)) remember(k, memory[k], true); paint(); toast('Tout sera de nouveau signalé.', 'success'); },
    /** On sait d'où vient le passage : sa source se met en note, dans chaque paragraphe qui ne la donne pas. Sinon, la fenêtre « Citer ». */
    source: () => edit((r, view) => {
      const { put, to, marks, note } = r;
      const last = start(put || closing(to));
      if (!note) { env.putCursor(last); env.act('cite'); return; }
      const { tr } = view.state;
      const signs = signed(r);
      if (put || !signs.some(Boolean)) tr.insert(last, noteOf(view, note)); else for (let k = marks.length - 1; k >= 0; k--) if (signs[k]) tr.insert(start(closing([marks[k][0], marks[k][2]])), noteOf(view, signs[k]));
      view.dispatch(closeHistory(tr));
      did = 'La source est en note.';
      again();
    }),
    /** Des guillemets, paragraphe par paragraphe, et la source en note quand on la connaît et qu'elle manque. */
    quote: () => edit((r, view) => {
      const { marks, note } = r;
      const { tr } = view.state;
      const signs = signed(r);
      for (let k = marks.length - 1; k >= 0; k--) {
        const [b, x, y] = marks[k];
        if (signs[k]) tr.insert(start([b, y]), noteOf(view, signs[k]));
        tr.insertText('\u00A0»', start([b, y])).insertText('«\u00A0', start([b, x]));
      }
      const [b, , y] = marks[marks.length - 1];
      view.dispatch(closeHistory(tr.setSelection(TextSelection.create(tr.doc, tr.mapping.map(start([b, y]), -1)))));
      did = note ? 'Les guillemets et la source y sont.' : 'Les guillemets y sont.';
      again();
    }),
  };
  /** La note de chacun de ses paragraphes : la source entière la première fois, puis « Ibid. », tant qu'aucune autre note ne s'est glissée entre les deux. */
  function signed({ marks, notes = [] }) {
    let last = null;
    return marks.map((m, k) => {
      if (!notes[k]) return '';
      const other = last && blocks.slice(last[0], m[0] + 1).some((b, j) => (b.notes || []).some(([at]) => (j > 0 || at >= last[2]) && (last[0] + j < m[0] || at < m[2])));
      const says = last && !other ? 'Ibid.' : notes[k];
      last = m;
      return says;
    });
  }
  /** La fin de la phrase où s'arrête un passage, avant son point : c'est là que se met un appel de note. */
  function closing([b, y]) {
    const { text } = blocks[b];
    const line = sentencesOf(text).find(([x, z]) => x < y && y <= z);
    return [b, line ? y + text.slice(y, line[1]).replace(/[\s.!?…]+$/, '').length : y];
  }
  const noteOf = (view, text) => { const { schema } = view.state; return schema.nodes.footnote.create(null, schema.text(typo(text))); };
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

  el.addEventListener('click', e => { const b = e.target.closest('[data-rd]'); if (b) DO[b.dataset.rd](b); });
  el.addEventListener('change', e => {
    if (e.target.id === 'wrRdOn') { live = e.target.checked; set(liveStore, live ? '1' : null); }
    if (e.target.id === 'wrAiOn') A.setLive(e.target.checked);
    if (e.target.id === 'wrRdFile' && e.target.files[0]) (picked === 'ai' ? scan : compare)(e.target.files[0]);
    if (e.target.name === 'wrRdAll') { whole = !!e.target.value; ready(); paint(); }
  });
  el.addEventListener('keydown', e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } });
  $('wrRdLive').addEventListener('click', () => env.act('relire', 'style'));
  $('wrRdAi').addEventListener('click', () => env.act('relire', 'ai'));
  $('wrRdNet').addEventListener('click', seeWeb);

  /** Ouvre la barre : le premier écran ; les remarques sur le style (« style », près du compteur) ; le détecteur (« ai », ou « aidoc » : le document qu'il lit) ; la recherche en ligne (« web »). */
  function open(kind) {
    clearTimeout(timer);
    el.classList.remove('hidden');
    $('wr').classList.add('reading');
    hush();
    if (env.view().hasFocus()) env.view().dom.blur();
    if (kind === 'web') { words = ['Un instant…']; go('busy'); loans('').then(ok => { if (at === 'busy') if (ok) DO.search(); else go('menu'); }); }
    else if (kind === 'ai') { words = ['Un instant…']; go('busy'); DO.ai().then(ok => { if (at === 'busy' && !ok) go('menu'); }); }
    else if (kind === 'aidoc') go(kind);                                   // le document que l'on faisait lire, la barre fermée
    else if (kind) begin(kind, true); else go('menu');
    el.focus({ preventScroll: true });
  }
  /** quiet : on ne se remet pas à écrire (on change d'écran). */
  function close(quiet = false) {
    if (!at) return;
    clearTimeout(timer);
    at = '';
    list = []; heard = []; others = wide = book = plan = mine = null;             // la recherche en ligne, elle, continue ; le détecteur aussi
    if (!(A && A.busy())) rest = null;
    el.classList.add('hidden');
    $('wr').classList.remove('reading');
    listen();
    if (!quiet) env.ready();
  }
  /** Le compte se ferme : ce que l'on attendait encore (un document, une réponse) n'a plus où se montrer. */
  function destroy() { clearTimeout(timer); if (A) A.destroy(); if (hunt) hunt.job.abort(); hunt = null; at = ''; live = false; book = null; }

  /** On a coché « Regarder pendant que j'écris » sur cet appareil : le détecteur s'ouvre avec le texte. */
  if (get(`jdb_read_ai_${uid}`)) detector().then(() => { if (A.live()) { listen(); A.follow(LEFT); } }).catch(e => console.warn('Détecteur :', e));

  return { plugin, open, close, destroy };
}
