/* ============================================================
   DÉTECTEUR, L'ÉCRAN — les passages qui ressemblent à un texte d'IA, dans la barre « Relecture » (relire.js)
   Chargé quand on s'en sert. Le calcul est celui de detecteur.js, sur l'appareil : aucun texte ne part. Ici : le télécharger une
   fois, lui donner ce qu'il n'a pas encore lu (ce texte, tout le travail, ou un document Word ou PDF), et le dire.

   Trois choses ne changent pas :
     • il ne dit jamais qui a écrit, ni « humain à 80 % » : seulement quels passages ressemblent à un texte d'IA, un peu ou fort ;
     • ce qu'il vaut se dit avec lui (« Ce qu'il vaut », les nombres de detecteur/chiffres.json) ;
     • ce qu'il voit reste ici : ni dans le compte, ni dans les versions, ni dans le bilan, ni montré à un groupe ou à la promo.

   Se retient sur cet appareil :
     jdb_read_ai_{uid}      « Regarder pendant que j'écris » : '1' ; '2' ou '3' pendant qu'il s'ouvre, pour ne pas recommencer sans fin
                            sur un appareil qui n'y arrive pas
     jdb_read_notes_{uid}   ses notes, chacune avec l'empreinte du passage ; jamais le texte
============================================================ */
import { DETECTOR_SIZE, detectorFits, detectorKept, forgetDetector, levelOf, openDetector } from './detecteur.js';
import { passagesOf, SHORTEST, wordsIn } from './decoupe.js';
import { CUTTING, MODEL } from './detecteur-modele.js';
import { countOf, cutLines, plain, remarksOf, sentencesOf } from './relecture.js';

const PAUSE = 3500;              // pendant que l'on écrit : on relit ce qui a changé après cette pause
const IDLE = 3 * 60000;          // sans rien à lire, il rend sa mémoire
const MOST = 2500;               // notes gardées : un livre et ses reprises
const EVEN = 0.3;                // l'écart des longueurs de phrase, rapporté à leur moyenne : en dessous, elles se ressemblent toutes (3 passages d'IA sur 10 ou plus, 1 à 2 sur 10 chez les personnes)
/** Pour 100 passages d'IA, et pour 1 000 passages écrits par des personnes, hors résumés : signalés « fort », puis « un peu ». */
export const WORTH = { ai: [60, 15], people: [2, 11] };

const mo = n => Math.round(n / 1e6);
const plural = (n, one, more = `${one}s`) => `${n.toLocaleString('fr-FR')} ${n > 1 ? more : one}`;
/** L'empreinte d'un passage : 53 bits. */
function printOf(s) {
  let a = 0x811c9dc5;
  let b = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15; }
  return (b >>> 11) * 4294967296 + (a >>> 0);
}
const TROUBLE = {
  offline: ['Il n\'a pas pu se télécharger.', 'Vérifiez votre connexion, puis réessayez. Une fois sur l\'appareil, il marche aussi sans réseau.'],
  space: ['Il n\'y a plus assez de place sur cet appareil.', `Il lui faut ${mo(DETECTOR_SIZE)} Mo.`],
  memory: ['Cet appareil n\'a pas assez de mémoire pour lui.', 'Fermez d\'autres onglets et réessayez, ou servez-vous-en sur un ordinateur.'],
  old: ['Ce navigateur est trop ancien pour lui.', 'Mettez-le à jour, ou ouvrez le Journal sur un ordinateur.'],
  broken: ['Le détecteur n\'a pas pu s\'ouvrir.', 'Réessayez dans un instant.'],
};

/**
 * env, ce que relire.js lui prête : uid, esc, say (un texte sûr à afficher), button(geste, texte, principal), get(clé), set(clé, valeur ou null),
 *   blocks() → le texte ouvert ; rest() → les autres textes du travail, [{ id, title, blocks }] ; mine() → les empreintes des passages
 *   que l'on garde ; tale() → un roman ; free() → on peut écrire dans ce texte ; shown() → la barre le montre ; changed(fini) : il y a du nouveau.
 */
export function createDetector(env) {
  const { say, button, get, set } = env;
  const liveStore = `jdb_read_ai_${env.uid}`;
  const noteStore = `jdb_read_notes_${env.uid}`;
  const model = `${MODEL} ${CUTTING}`;

  /* ---------- ce qui est déjà lu ---------- */
  let notes = new Map();
  try { const had = JSON.parse(get(noteStore) || 'null'); if (had && had.m === model) notes = new Map(had.n); } catch { /* illisible : on relira */ }
  const save = () => { if (notes.size > MOST) notes = new Map([...notes].slice(-MOST)); set(noteStore, JSON.stringify({ m: model, n: [...notes] })); };
  const [cut, loose] = [new WeakMap(), new WeakMap()];
  const size = some => some.reduce((n, b) => n + wordsIn(b.text), 0);
  /** Les mots des lignes à recoller (un texte copié d'un PDF). */
  function split(blocks) {
    if (!loose.has(blocks)) loose.set(blocks, size(cutLines(blocks).flatMap(([a, b]) => blocks.slice(a, b + 1))));
    return loose.get(blocks);
  }
  /**
   * Les passages d'un texte : [{ from, to, words, text, print }]. Aucun si presque tout y est coupé à chaque ligne : ce qui s'y lirait, quelques
   * lignes finies par un point, ferait dire « rien de repéré » d'un texte que personne n'a lu.
   */
  function passages(blocks) {
    if (!cut.has(blocks)) {
      const all = passagesOf(blocks);
      const lines = split(blocks);
      cut.set(blocks, lines >= SHORTEST && lines > size(all) ? [] : all.map(p => ({ ...p, print: printOf(p.text) })));
    }
    return cut.get(blocks);
  }
  /** null : pas encore lu. '' : rien à dire, ou un passage que l'on garde. */
  const level = p => (!notes.has(p.print) ? null : env.mine().has(p.print) ? '' : levelOf(notes.get(p.print), p.words));
  function tally(blocks) {
    const all = passages(blocks);
    const t = { all: all.length, read: 0, fort: 0, relire: 0 };
    for (const p of all) { const l = level(p); if (l !== null) t.read++; if (l) t[l]++; }
    return t;
  }

  /* ---------- l'ouvrir, lire ---------- */
  const tried = Number(get(liveStore) || 0);
  let live = tried === 1 || tried === 2;
  let trouble = tried > 2 ? 'memory' : '';       // deux fois de suite, la page s'est arrêtée pendant qu'il s'ouvrait
  if (tried > 2) set(liveStore, null);
  let kept = false;           // ses fichiers sont sur l'appareil
  let lasting = true;         // … et ils y restent : dans une fenêtre privée de Safari, non
  let engine = null;          // il est ouvert
  let coming = null;          // il arrive : { done, total, fetched }
  let job = null;             // ce qui est en cours
  let whole = false;          // tous les textes du travail
  let doc = null;             // un document choisi : { name, blocks }
  let asked = false;          // on a demandé cette lecture : à la fin, on le dit même si la barre est fermée
  let still = false;          // on l'a arrêté : il ne reprend pas de lui-même
  let idle = 0;
  let wait = 0;

  /** Le prochain passage à lire : dans le document choisi, dans ce texte, puis dans les autres. */
  function next() {
    for (const blocks of [...(doc ? [doc.blocks] : []), env.blocks(), ...(whole ? env.rest().map(x => x.blocks) : [])]) { const p = passages(blocks).find(x => !notes.has(x.print)); if (p) return p; }
    return null;
  }
  async function run() {
    if (job) return;
    clearTimeout(idle);
    const me = job = new AbortController();
    let sure = Number(get(liveStore) || 1) < 2;                  // il s'est déjà ouvert, et a lu, sur cet appareil
    trouble = '';
    try {
      if (!engine) {
        coming = { done: 0, total: DETECTOR_SIZE, fetched: !kept };
        if (live) { set(liveStore, String(Math.min(3, Number(get(liveStore) || 1) + 1))); sure = false; }
        env.changed();
        const it = await openDetector({ signal: me.signal, step: s => { if (job === me) { coming = s; env.changed(); } } });
        const stays = await detectorKept();
        if (job !== me) { it.close(); return; }
        engine = it;
        kept = true;
        lasting = stays;
        coming = null;
      }
      for (let p = next(); p && job === me; p = next()) {
        env.changed();
        const [note] = await engine.score([p.text], { signal: me.signal });
        notes.set(p.print, Math.round(note * 1000) / 1000);
        if (live && !sure) { set(liveStore, '1'); sure = true; }
      }
      if (live && !sure) set(liveStore, '1');
    } catch (e) {
      if (job !== me) return;                                    // arrêté : stop() a tout remis en place
      console.warn('Détecteur :', e);
      trouble = TROUBLE[e.code] ? e.code : 'broken';
      if (engine) engine.close();
      engine = null;
      if (live) set(liveStore, '1');
    }
    if (job !== me) return;
    settle(true);
  }
  function settle(done) {
    job = coming = null;
    save();
    clearTimeout(idle);
    idle = setTimeout(sleep, IDLE);
    const told = done && asked;
    asked = false;
    env.changed(told);
  }
  function sleep() { if (engine && !job) { engine.close(); engine = null; if (!lasting) kept = false; } }
  function stop() {
    clearTimeout(wait);
    if (!job) return;
    const me = job;
    if (live) set(liveStore, '1');
    settle(false);
    me.abort();
  }
  /** Le texte a changé : après une pause, on relit ce qui a changé. */
  function follow(ms = PAUSE) {
    if (!kept || trouble || still || !(live || env.shown())) return;
    clearTimeout(wait);
    wait = setTimeout(() => { if (env.free() && (live || env.shown()) && next()) run(); }, ms);
  }

  /* ---------- ce qu'il montre ---------- */
  /** De quoi repartir, dans ce passage : ce qui se voit et se vérifie. Le détecteur, lui, n'explique pas ses notes. */
  function hints(blocks, { from, to }, marks) {
    const sizes = [];
    let named = false;
    for (let b = from[0]; b <= to[0]; b++) {
      if (blocks[b].kind !== 'p') continue;
      const s = plain(blocks[b].text).slice(b === from[0] ? from[1] : 0, b === to[0] ? to[1] : undefined);
      for (const [x, y] of sentencesOf(s)) { const n = countOf(s.slice(x, y)); if (n > 2) sizes.push(n); }
      named = named || /\d/.test(s) || /[\p{Ll},;:]\s+(?:[dl]['’])?\p{Lu}\p{L}{2,}/u.test(s);
    }
    const mean = sizes.reduce((x, y) => x + y, 0) / Math.max(1, sizes.length);
    const spread = Math.sqrt(sizes.reduce((x, y) => x + (y - mean) ** 2, 0) / Math.max(1, sizes.length)) / Math.max(1, mean);
    return [
      marks.length && (marks.length > 1 ? 'les formules soulignées se lisent partout' : 'la formule soulignée se lit partout'),
      sizes.length > 4 && spread < EVEN && `ses phrases ont presque toutes la même longueur, autour de ${Math.round(mean)} mots`,
      !named && !env.tale() && 'ni nom, ni chiffre',
    ].filter(Boolean);
  }
  /** Les remarques, dans la forme de relecture.js. held(passage) : c'est celui qu'on a sous les yeux ; s'il vient de changer, il attend sa note. */
  function look(blocks, held = () => false) {
    let style = null;
    return passages(blocks).map(p => [p, level(p)]).filter(([p, l]) => l || (l === null && held(p))).map(([p, l]) => {
      const one = { kind: 'ai', level: l || '', from: p.from, to: p.to, whole: true, marks: [], keep: [p.print], mute: [] };
      if (!l) return { ...one, wait: true, title: 'Un instant, ce passage se relit…', why: '', tip: '' };
      style = style || remarksOf(blocks, { tale: env.tale() });
      const inside = ([b, x, y]) => (b > p.from[0] || (b === p.from[0] && x >= p.from[1])) && (b < p.to[0] || (b === p.to[0] && y <= p.to[1]));
      const marks = [...new Map(style.flatMap(r => r.marks).filter(inside).map(m => [m.join(), m])).values()].sort((x, y) => x[0] - y[0] || x[1] - y[1]);
      const leads = hints(blocks, p, marks);
      return {
        ...one, marks, title: `Ce passage ressemble ${l === 'fort' ? 'fort' : 'un peu'} à un texte d'IA`,
        why: leads.length ? `Pistes : ${leads.join(' ; ')}.` : 'C\'est l\'ensemble qui lui ressemble : rien de précis à montrer.',
        tip: env.tale() ? 'Un détail que l\'on n\'attend pas, une phrase qui casse le rythme : votre voix.' : 'Un exemple précis, une source, votre avis : ce que personne d\'autre n\'aurait écrit.',
      };
    });
  }
  /** Le texte d'un seul regard : un trait par passage, aussi long que lui. */
  function ribbon(blocks) {
    const all = passages(blocks);
    const t = tally(blocks);
    const label = `${plural(t.all, 'passage')} : ${t.fort} qui ressemblent fort à un texte d'IA, ${t.relire} un peu${t.read < t.all ? `, ${t.all - t.read} à lire` : ''}`;
    const key = (is, name) => `<span><i class="${is}"></i>${say(name)}</span>`;
    return `<div class="wr-ai-r" role="img" aria-label="${say(label)}">${all.map(p => { const l = level(p); return `<i style="flex-grow:${p.words}" class="${l === null ? 'is-new' : l === 'fort' ? 'is-fort' : l ? 'is-some' : 'is-fine'}"></i>`; }).join('')}</div>
      <p class="wr-ai-k">${key('is-fine', 'rien à signaler')}${key('is-some', 'un peu')}${key('is-fort', 'fort')}</p>`;
  }
  const watch = () => (!lasting ? '' : `<label class="wr-check"><input type="checkbox" id="wrAiOn"${live ? ' checked' : ''} /> <span>${say('Regarder pendant que j\'écris')}</span></label>`);
  const WORDS = { fort: 'fort', relire: 'un peu' };
  const PROOF = 'Ce n\'est jamais une preuve : il se trompe parfois, dans les deux sens.';
  function verdict(t) {
    const some = t.read < t.all;                                // arrêté en route : on ne parle que de ce qui est lu
    const say1 = (n, l) => `${plural(n, 'passage')} sur ${t.read.toLocaleString('fr-FR')}${some ? ` lu${t.read > 1 ? 's' : ''}` : ''} ${n > 1 ? 'ressemblent' : 'ressemble'} ${WORDS[l]} à un texte d'IA`;
    if (t.fort) return `${say1(t.fort, 'fort')}${t.relire ? `, et ${t.relire} un peu` : ''}`;
    if (t.relire) return say1(t.relire, 'relire');
    return some ? `Rien de repéré pour l'instant : ${plural(t.read, 'passage lu', 'passages lus')} sur ${t.all.toLocaleString('fr-FR')}` : 'Rien de repéré ici';
  }
  /** Ce qu'il n'a pas lu, et pourquoi, dès que cela compte. name : le document. */
  function skipped(blocks, name = '') {
    const words = size(blocks.filter(b => /[pq]/.test(b.kind)));
    const seen = passages(blocks).reduce((n, p) => n + p.words, 0);
    const brief = blocks.some(b => b.brief && b.kind === 'p' && wordsIn(b.text));
    if (seen >= words * 0.9 && !brief) return name;
    const what = split(blocks) >= SHORTEST ? `les citations, les lignes coupées, et ce qui fait` : `les citations, et ce qui fait`;
    return `${name ? `${name} : ` : ''}${seen.toLocaleString('fr-FR')} mots lus sur ${words.toLocaleString('fr-FR')}${name ? '. Il' : ' : il'} passe ${brief ? 'les résumés, ' : ''}${what} moins de ${SHORTEST} mots.`;
  }
  /** Ce qui l'empêche encore de lire : il arrive, il n'a pas pu s'ouvrir, ou il n'est pas là. */
  function before(back) {
      if (coming) {
        const { done, total, fetched } = coming;
        return {
          back, title: fetched ? `Téléchargement : ${mo(done)} Mo sur ${mo(total)}` : 'Il s\'ouvre…',
          html: `<div class="meter wr-ai-m"><div class="meter-fill" style="width:${Math.round(done / total * 100)}%"></div></div>`,
          acts: button('aistop', 'Arrêter'), foot: fetched ? 'Une seule fois. Vous pouvez écrire, ou fermer cette barre : cela continue.' : '',
        };
      }
      if (trouble) { const [title, body] = TROUBLE[trouble]; return { back, title, body: say(body), acts: trouble === 'old' ? '' : button('airun', 'Réessayer', true) }; }
      if (!kept) return {
        back, title: 'Détecteur d\'IA',
        body: `<p>${say('Il signale, dans votre texte, les passages qui ressemblent à ce qu\'écrit une IA. Tout se passe sur cet appareil : rien n\'est envoyé.')}</p>
          <p>${say(`Il repère ${WORTH.ai[0] + WORTH.ai[1]} passages d'IA sur 100. Il se trompe aussi sur ${WORTH.people[0] + WORTH.people[1]} passages sur 1 000 écrits par une personne : un long travail sur quatre en a au moins un. Ce n'est jamais une preuve.`)}</p>`,
        acts: button('airun', `Télécharger (${mo(DETECTOR_SIZE)} Mo)`, true) + button('aiworth', 'Ce qu\'il vaut'), foot: 'Une seule fois, de préférence en Wi-Fi. Il marche ensuite sans réseau.',
      };
      return null;
  }
  const SHORT = 'Un texte plus court ne se juge pas. Il ne lit que le français, et passe les titres, les résumés, les citations et la bibliographie.';
  /** Pourquoi rien ne s'y lit : [titre, corps, geste, en trois mots]. */
  function nothing(blocks) {
    const own = blocks.filter(b => b.kind === 'p');
    if (own.some(b => b.brief) && size(own.filter(b => !b.brief)) < SHORTEST) return ['Il ne lit pas les résumés.', 'Il s\'y trompe bien plus souvent qu\'ailleurs.', '', 'résumé non lu'];
    if (split(blocks) >= SHORTEST) return ['Ce texte est coupé à chaque ligne.', 'Il vient sans doute d\'un PDF : chaque ligne y fait un paragraphe. Une fois recollées, elles se liront.', env.free() ? button('aijoin', 'Recoller les lignes', true) : '', 'lignes coupées'];
    return [`Il lui faut ${SHORTEST} mots qui se suivent.`, SHORT, '', `dès ${SHORTEST} mots`];
  }
  const views = {
    ai() {
      const back = 'Relecture';
      const blocks = env.blocks();
      const first = before(back);
      if (first) return first;
      const t = tally(blocks);
      const other = button('aifile', 'Lire un document');
      if (!t.all) { const [title, body, act] = nothing(blocks); return { back, title, html: `<p>${say(body)}</p>${watch()}`, acts: act + other + button('aiworth', 'Ce qu\'il vaut') }; }
      const others = whole ? env.rest().map(x => ({ ...x, t: tally(x.blocks) })) : [];
      const left = t.all - t.read + others.reduce((n, x) => n + x.t.all - x.t.read, 0);
      if (job) {
        const all = t.all + others.reduce((n, x) => n + x.t.all, 0);
        return { back, title: `Lecture : ${plural(all - left, 'passage')} sur ${all}`, html: ribbon(blocks), acts: button('aistop', 'Arrêter'), foot: 'Vous pouvez écrire, ou fermer cette barre : la lecture continue.' };
      }
      const n = t.fort + t.relire;
      const there = others.filter(x => x.t.fort + x.t.relire);
      return {
        back, title: t.read ? verdict(t) : 'Ce texte n\'est pas encore lu',
        html: `${ribbon(blocks)}<p>${say(!t.read ? '' : !n ? 'Ce n\'est pas une preuve : un texte d\'IA retouché lui échappe souvent.' : n === 1 && t.all > 7 ? 'Un seul passage : ce peut être une erreur. Relisez-le.' : 'Ce n\'est pas une preuve. Si ces passages sont de vous, vos versions montrent comment ils se sont écrits.')}</p>
          ${there.length ? `<p class="wr-rd-j">${there.map(x => `<button type="button" class="linklike" data-rd="aiother" data-id="${env.esc(x.id)}">${say(`« ${x.title.length > 40 ? `${x.title.slice(0, 39).trimEnd()}…` : x.title} » : ${plural(x.t.fort + x.t.relire, 'passage')}`)}</button>`).join('')}</p>` : whole && !left ? `<p>${say('Rien à signaler dans vos autres textes.')}</p>` : ''}${watch()}`,
        acts: (n ? button('aisee', n > 1 ? 'Les voir un par un' : 'Le voir', true) : '') + (left ? button('airun', t.read ? 'Continuer' : 'Lire', !n) : !whole && env.rest().length ? button('aiall', 'Lire tout le travail') : '') + (split(blocks) >= SHORTEST && env.free() ? button('aijoin', 'Recoller les lignes') : '') + other + button('aiworth', 'Ce qu\'il vaut'),
        foot: [
          skipped(blocks),
          !lasting && 'Dans cette fenêtre, il faudra le télécharger à chaque fois.',
        ].filter(Boolean).join(' '),
      };
    },
    /** Un document Word ou PDF : ses passages, par leurs premiers mots. */
    aidoc() {
      const back = 'Détecteur d\'IA';
      const first = before(back);
      if (first) return first;
      const t = tally(doc.blocks);
      const again = button('aifile', 'Un autre document');
      if (!t.all) { const [title, body] = nothing(doc.blocks); return { back, title, body: say(body), acts: again, foot: doc.name }; }
      const seen = passages(doc.blocks).map(p => [p, level(p)]).filter(([, l]) => l);
      const quote = ({ text }) => { const w = text.replace(/\s+/g, ' ').trim().split(' '); return w.length > 14 ? `${w.slice(0, 14).join(' ')}…` : w.join(' '); };
      return {
        back, title: job ? `Lecture : ${plural(t.read, 'passage')} sur ${t.all}` : t.read ? verdict(t) : 'Ce document n\'est pas encore lu',
        html: `${ribbon(doc.blocks)}${seen.length ? `<ul class="wr-ai-l">${seen.map(([p, l]) => `<li class="${l === 'fort' ? 'is-fort' : 'is-some'}">${say(`« ${quote(p)} »`)} <small>${say(`${WORDS[l]}, ${plural(p.words, 'mot')}`)}</small></li>`).join('')}</ul>` : ''}${job ? '' : `<p>${say(PROOF)}</p>`}`,
        acts: job ? button('aistop', 'Arrêter') : (t.read < t.all ? button('airun', 'Continuer', true) : '') + again, foot: job ? doc.name : skipped(doc.blocks, doc.name),
      };
    },
    aiworth: () => ({
      back: 'Détecteur d\'IA', title: 'Ce qu\'il vaut',
      html: `<dl class="wr-rd-w">
        <div><dt>${say('Écrit par une IA')}</dt><dd>${say(`Sur 100 passages de 2024 à 2026, il en signale ${WORTH.ai[0]} comme « fort », et ${WORTH.ai[1]} comme « un peu ». Les autres lui échappent.`)}</dd></div>
        <div><dt>${say('Écrit par une personne')}</dt><dd>${say(`Sur 1 000 passages de mémoires, de thèses et d'articles, il en signale ${WORTH.people[0]} comme « fort » à tort, et ${WORTH.people[1]} comme « un peu ». Dans un livre ou un roman, environ un sur vingt, presque toujours « un peu ».`)}</dd></div>
        <div><dt>${say('Si le français n\'est pas votre première langue')}</dt><dd>${say('Sur 167 rédactions courtes, aucune comme « fort », et 3 comme « un peu ». Il n\'a pas été essayé sur un mémoire entier.')}</dd></div>
        <div><dt>${say('Comment il lit')}</dt><dd>${say('Par passages de 150 à 400 mots, des paragraphes entiers : l\'un d\'eux peut être de vous. Il ne lit pas les résumés, où il se trompait trop.')}</dd></div>
        <div><dt>${say('Ce qui lui échappe')}</dt><dd>${say('Un texte d\'IA un peu retouché, parfois ; bien retravaillé, presque toujours. Et, le plus souvent, votre texte quand une IA l\'a seulement corrigé ou reformulé.')}</dd></div>
        <div><dt>${say('Les autres détecteurs')}</dt><dd>${say('Celui de votre établissement peut dire autre chose. Aucun ne prouve qui a écrit.')}</dd></div></dl>`,
      acts: button('versions', 'Mes versions, comme preuve') + (kept && !job ? button('aidrop', `Le retirer de cet appareil (${mo(DETECTOR_SIZE)} Mo)`) : ''),
    }),
  };

  return {
    views, look, run, stop, follow, tally: () => tally(env.blocks()),
    live: () => live, busy: () => !!job, trouble: () => trouble, kept: () => kept,
    /** Sait-on s'en servir ici, et est-il déjà là ? À demander avant de le montrer. */
    async ready() { if (!detectorFits()) trouble = 'old'; else if (!kept) kept = await detectorKept(); },
    setLive(on) { live = on; still = false; set(liveStore, on ? '1' : null); if (on) follow(0); },
    /** Une lecture que l'on demande : de ce texte, de tout le travail, ou d'un document ({ name, blocks }). */
    ask(all = whole, file = doc) { whole = all; doc = file; asked = true; still = false; trouble = ''; if (!job) run(); else env.changed(); },
    all: on => { whole = on; doc = null; },
    halt() { still = true; stop(); },
    /** En une phrase, ce qu'il a trouvé, ou ce qui l'a arrêté. */
    said() { const t = tally((doc && doc.blocks) || env.blocks()); return trouble ? TROUBLE[trouble][0] : t.all ? `${verdict(t)}.` : nothing((doc && doc.blocks) || env.blocks())[0]; },
    async drop() { stop(); sleep(); kept = false; live = false; set(liveStore, null); await forgetDetector(); },
    /** Près du compteur, la barre fermée : ce qui se passe, ou ce qui est vu pendant que l'on écrit. */
    murmur() {
      if (coming) return coming.fetched ? `IA : ${mo(coming.done)} Mo sur ${mo(coming.total)}` : '';
      const t = tally(env.blocks());
      if (job && asked) return `IA : ${t.read} sur ${t.all}`;
      if (!live || trouble) return '';
      const n = t.fort + t.relire;
      return n ? `IA : ${plural(n, 'passage')}` : t.read ? 'IA : rien à signaler' : t.all ? 'IA : lecture…' : `IA : ${nothing(env.blocks())[3]}`;
    },
    destroy() { live = false; stop(); clearTimeout(idle); sleep(); },
  };
}
