/* ============================================================
   CITER UNE SOURCE — la fenêtre de l'éditeur (write.js l'ouvre, sources.js et zotero.js font le travail)
   Chargé à la première ouverture. Un seul cadre, #wrCiteModal (write.js), et ses écrans :
     link     relier Zotero, une fois : à quoi cela sert, deux gestes sur zotero.org, la clé
     style    « Comment voulez-vous vos citations ? », une fois aussi
     find     chercher ; sans rien taper, les sources déjà citées, puis les derniers ajouts
     place    la source choisie : sa page, une autre avec elle, puis « Insérer » ou « Enregistrer »
     more     « Citations et bibliographie » : le style, la bibliographie, oublier Zotero ; le menu « … » y mène aussi
     bib      la bibliographie, telle que l'export l'ajoutera
   Le champ de recherche est dans le cadre dès le départ : un téléphone n'ouvre son clavier que pendant le toucher, et ce
   fichier peut arriver un instant après.
============================================================ */
import { STYLES, heldAt } from './bib.js';
import { KEYS_URL, KEY_URL, LOGIN_URL, MESSAGES, keyIn, say } from './zotero.js';

const CITED = 6;            // sources déjà citées montrées d'emblée ; en tapant, on les retrouve toutes
const FOUND = 30;           // résultats, au plus
const LOOK = 12000;         // rien trouvé : la source vient peut-être d'être ajoutée, on redemande à Zotero de temps en temps
const WAIT = '<p class="wr-cite-none">Un instant…</p>';
const HTML = { em: 'em', strong: 'strong', sup: 'sup', sub: 'sub', underline: 'u' };

/** env : $(id), on(cible, type, fn) → une écoute qui s'en va avec l'éditeur, sources() → sources.js, ui { esc, toast, closeModal, note : une note, là où l'on allait citer } */
export function createCiter({ $, on, sources, ui }) {
  const { esc, toast, closeModal, note } = ui;
  const modal = $('wrCiteModal');
  const box = modal.querySelector('.modal');
  const body = $('wrCiteBody');
  const q = $('wrCiteQ');

  let s = null;             // sources.js
  let z = null;             // la bibliothèque (zotero.js)
  let lib;                  // ce qui est relié : { username, count, … } ; null, rien ; undefined, on ne sait pas encore
  let denied = false;       // … mais Zotero n'accepte plus la clé
  let cited = [];           // les sources déjà citées, la dernière en tête
  let rows = [];            // celles que montre la liste
  let list = [];            // celles de la citation que l'on fait : [{ who, year, title, item, page, alone }]
  let edit = false;         // on modifie la citation choisie dans le texte
  let menu = false;         // ouverte par « Citations et bibliographie », dans le menu « … »
  let fixed = false;        // … dont le texte a été retouché à la main dans Word
  let plus = false;         // on cherche une source de plus pour la même citation
  let at = '';              // l'écran affiché
  let backTo = '';          // celui de « Retour »
  let news = '';            // ce qu'il y a à dire de la bibliothèque : lecture en cours, pas de réseau…
  let good = false;         // … une bonne nouvelle : elle laisse sa place dès que l'on tape
  let tried = '';           // la dernière clé essayée
  let turn = 0;             // une ouverture à la fois : ce qui arrive après la fermeture ne s'affiche pas
  let seeT = 0;
  let seen = 0;
  let looked = 0;           // quand on a demandé à Zotero ce qui a changé
  let lookT = 0;

  /** Du texte à afficher : protégé, et sans « : » ni « » » rejeté seul au début d'une ligne. */
  const txt = t => esc(String(t).replace(/ ([:;!?»])/g, '\u00A0$1').replace(/« /g, '«\u00A0'));
  const act = (what, label, cls) => `<button type="button" class="${cls}" data-do="${what}">${txt(label)}</button>`;
  const actions = html => `<div class="modal-actions">${html}</div>`;
  const nameOf = x => [x.who || 'Sans auteur', x.year].filter(Boolean).join(' · ');
  const same = (a, b) => a.item.uris.some(u => b.item.uris.includes(u));

  /* ---------- les écrans ---------- */
  const SCREENS = {
    link: () => ({
      title: 'Citer depuis Zotero', back: cited.length ? 'find' : '',
      html: `<p class="modal-sub">${txt('Zotero est un logiciel gratuit qui garde la liste de vos livres et articles. Reliez-le une fois : ensuite, vous citez en quelques gestes et la bibliographie se fait toute seule.')}</p>
        <p class="form-hint">${txt('Vous n\'avez pas Zotero ? Choisissez')} ${act('note', '« Note »', 'link-btn')} ${txt('dans la barre et écrivez la référence vous-même.')}</p>
        <ol class="wr-steps">
          <li><a class="btn btn-neutral" href="${LOGIN_URL}" target="_blank" rel="noopener noreferrer">Me connecter à zotero.org</a>
            <p class="form-hint">${txt('Vos sources doivent y être : sur votre ordinateur, dans les Paramètres de Zotero, ouvrez « Compte » (ou « Synchronisation ») et connectez-vous.')}</p></li>
          <li><a class="btn btn-neutral" href="${esc(KEY_URL)}" target="_blank" rel="noopener noreferrer">Créer ma clé</a>
            <p class="form-hint">${txt('Une sorte de mot de passe, réservé au Journal. Choisissez « Save Key » en bas de la page, puis copiez ce qui s\'affiche.')}</p></li>
          <li><label class="form-label" for="wrCiteKey">Collez la clé ici</label>
            <div class="input-row"><input type="text" class="form-control" id="wrCiteKey" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" aria-describedby="wrCiteErr" />
            ${navigator.clipboard && navigator.clipboard.readText ? act('paste', 'Coller', 'btn btn-neutral') : ''}</div>
            <p class="wr-link-e" id="wrCiteErr" role="alert"></p></li>
        </ol>
        <p class="form-hint">${txt('Cette clé permet seulement de lire : rien ne change dans votre bibliothèque.')} ${act('privacy', 'Confidentialité', 'link-btn')}</p>
        ${actions(act('close', 'Plus tard', 'btn btn-neutral') + act('link', 'Relier Zotero', 'btn btn-primary'))}`,
    }),

    style: () => {
      const is = s.style();
      const word = s.wordStyle();             // celui du fichier Word importé : à confirmer, le nôtre peut en différer un peu
      const mine = word || STYLES[0];
      return {
        title: 'Comment voulez-\u2060vous vos citations ?', back: is ? 'more' : '',
        html: `<p class="modal-sub">${txt(`${is || !lib ? '' : 'Zotero est relié. '}Votre école, votre directeur ou votre éditeur l'impose souvent. Vous pourrez changer.${cited.length ? ' Les citations de tous vos textes prendront ce style.' : ''}`)}</p>
        <div class="wr-looks">${STYLES.map(x => `<button type="button" data-style="${x.id}"${is ? ` aria-pressed="${x === is}"` : ''}><strong>${esc(x.name)}</strong> <em>${txt(x.like)}</em>${x === word ? '<b>Celui de votre fichier Word</b>' : ''}${x.who ? `<span>${esc(x.who)}</span>` : ''}</button>`).join('')}</div>
        ${is ? '' : actions(`<button type="button" class="btn btn-neutral" data-style="${mine.id}">${txt(`Je ne sais pas : prendre ${mine.name} ${/^Num/.test(mine.name) ? mine.like : ''}`.trim())}</button>`)}`,
      };
    },

    find: () => ({
      title: plus ? 'Ajouter une autre source' : 'Citer une source', back: plus ? 'place' : '',
      html: `<div class="wr-cite-top"><p id="wrCiteSay" role="status"></p>${plus ? '' : act('more', 'Réglages', 'linklike')}</div><div id="wrCiteList"></div>`,
    }),

    place: () => {
      const is = s.style();
      const bare = list.some(x => !x.item.itemData);
      const one = list.length === 1;
      // Le style des notes laisse de côté le dépôt et la cote d'une archive : on le dit, la première fois que l'on cite la pièce
      const held = is.notes && !edit ? list.filter(x => !cited.some(y => same(x, y))).map(x => heldAt(x.item.itemData)).filter(Boolean).join(' ; ') : '';
      const source = (x, i) => `<div class="wr-src-on">
          <p class="wr-src-n"><strong>${esc(nameOf(x))}</strong><span>${esc(x.title)}</span></p>
          ${one ? '' : `<button type="button" class="linklike" data-drop="${i}" aria-label="${esc(`Enlever ${x.who || x.title}`)}">Enlever</button>`}
          ${is.noPage ? '' : `<label class="form-label" for="wrCiteP${i}">Page <span class="opt">(facultatif)</span></label>
          <input type="text" class="form-control" id="wrCiteP${i}" data-page="${i}" value="${esc(x.page)}" placeholder="45 ou 45-47" maxlength="60" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="done" />`}
          ${is.named && (one || x.alone) ? `<label class="wr-check"><input type="checkbox" data-alone="${i}"${x.alone ? ' checked' : ''} /> <span>Le nom de l'auteur est déjà dans ma phrase</span></label>` : ''}
        </div>`;
      const drop = edit ? `${act('remove', 'Retirer', 'btn btn-ghost danger')}<span class="spacer"></span>` : '';
      return {
        title: edit ? 'Modifier la citation' : 'Citer une source', back: edit ? '' : 'find',
        html: bare
          // Venue de Word sans la fiche de sa source : la refaire perdrait ses mots
          ? `<p class="modal-sub">${txt('Cette citation vient d\'un document où sa source manque : ses mots restent tels quels. Pour la refaire, retirez-la, puis citez la source depuis Zotero.')}</p>${actions(drop + act('close', 'Fermer', 'btn btn-neutral'))}`
          : `<form id="wrCiteForm" novalidate>${list.map(source).join('')}
            ${is.numbers ? '' : '<p class="wr-cite-see" id="wrCiteSee" role="status"></p>'}
            ${held ? `<p class="form-hint">${txt(`Ce style n'écrit ni le dépôt ni la cote : dans la note, mettez-les devant la citation (${held}).`)}</p>` : ''}
            ${fixed ? `<p class="form-hint">${txt('Son texte a été retouché à la main dans Word. Enregistrée ici, elle reprendra la forme de votre style.')}</p>` : ''}
            ${act('plus', 'Ajouter une autre source', 'linklike wr-cite-plus')}
            ${actions(`${drop}<button type="submit" class="btn btn-primary">${edit ? 'Enregistrer' : 'Insérer'}</button>`)}</form>`,
      };
    },

    more: () => {
      const is = s.style();
      const line = (what, label, hint) => `<button type="button" data-do="${what}">${txt(label)}<span>${txt(hint)}</span></button>`;
      return {
        title: 'Citations et bibliographie', back: menu ? '' : 'find',
        html: `<div class="wr-menu">
          ${is ? line('style', 'Changer de style', `${is.name} : ${is.like}`) + line('bib', 'Voir la bibliographie', 'Elle est ajoutée quand vous exportez') : ''}
          ${lib && !denied ? '' : line('relink', 'Relier Zotero', denied ? MESSAGES.refused : 'Pour chercher dans votre bibliothèque')}
          ${lib ? line('forget', 'Oublier Zotero', `Relié au compte ${lib.username || 'zotero.org'} : ${lib.count.toLocaleString('fr-FR')} source${lib.count > 1 ? 's' : ''}`) : ''}
        </div>
        <p class="wr-cite-legal">${act('privacy', 'Confidentialité et crédits', 'link-btn')}</p>`,
      };
    },

    bib: () => ({
      title: 'Bibliographie', back: 'more',
      html: `<p class="modal-sub">Faite d'après les citations de tout votre texte. Elle est ajoutée quand vous exportez.</p><div class="wr-bib" id="wrCiteBib" role="status">Un instant…</div>`,
    }),
  };

  /** Passe à un écran. Le clavier va tout de suite où l'on écrit ; nth : la source dont on attend la page. */
  function go(to, nth = 0) {
    const { title, back, html } = SCREENS[to]();
    at = modal.dataset.at = to;
    backTo = back;
    $('wrCiteH').textContent = title.replace(' ?', '\u00A0?');
    $('wrCiteBack').classList.toggle('hidden', !back);
    body.innerHTML = html;
    box.scrollTop = 0;
    const field = to === 'find' ? q : to === 'place' ? $(`wrCiteP${nth}`) || body.querySelector('[type="submit"]') : null;
    (field || box).focus({ preventScroll: true });
    if (to === 'place' && field && field.value) field.setSelectionRange(0, field.value.length);        // la page que l'on tape prend la place de l'ancienne
    if (to === 'find') fill();
    if (to === 'place') { reveal(); see(0); }
    if (to === 'bib') showBib();
  }
  /** Clavier ouvert, la fenêtre est basse : ce qui se dit du champ (l'aperçu, ce qui manque), et d'abord ce champ, restent au-dessus des boutons. */
  function reveal() {
    const foot = body.querySelector('.modal-actions');
    if (!foot || at === 'find') return;
    for (const el of [$('wrCiteErr') || $('wrCiteSee'), document.activeElement]) {
      if (!el || !el.offsetHeight || !body.contains(el) || foot.contains(el)) continue;
      box.scrollTop += Math.max(0, el.getBoundingClientRect().bottom + 6 - foot.getBoundingClientRect().top);
      box.scrollTop += Math.min(0, el.getBoundingClientRect().top - 40 - box.getBoundingClientRect().top);          // avec son nom, au-dessus
    }
  }
  /** Zotero est relié, mais il n'y a encore rien à citer. */
  const nothing = () => !!lib && lib.whole && !lib.count && !cited.length;
  /** Le premier écran utile : relier, sinon choisir un style, sinon chercher. S'il n'y a rien à citer, on le dit avant de parler de style. */
  const first = () => (!lib && !cited.length ? 'link' : !s.style() && !nothing() ? 'style' : 'find');

  /** change : « Modifier » la citation choisie dans le texte, ou la seule de la note ouverte ; more : « Citations et bibliographie » ; sinon citer. */
  async function open(change = false, more = false) {
    if (modal.classList.contains('hidden')) return;          // déjà refermée
    const mine = ++turn;
    [edit, menu, plus, list, news] = [change, more, false, [], ''];
    s = await sources();
    if (mine !== turn) return;
    if (edit && !take()) return;
    const sure = await s.cited();
    if (mine !== turn) return;
    cited = sure;
    if (edit) go(s.style() ? 'place' : 'style');
    else if (menu) go(s.style() ? 'more' : 'style');
    else if (cited.length) go(first());
    z = await s.library();
    const was = await z.open();
    if (mine !== turn) return;
    lib = was;
    if (!at) go(first()); else if (at === 'more') go('more'); else fill();
    update();
  }
  /** Ce que dit la citation choisie. Faux, et la fenêtre se ferme, s'il n'y en a plus. */
  function take() {
    const now = s.current();
    if (!now) { closeModal('wrCiteModal'); return false; }
    ({ list, fixed } = now);
    return true;
  }

  /* ---------- la bibliothèque ---------- */
  /** Elle se met à jour d'elle-même : à l'ouverture, au retour sur cette page, quand le réseau revient. En attendant, ce qui est gardé ici sert. */
  function update() {
    if (!lib || modal.classList.contains('hidden')) return;
    looked = Date.now();
    const known = lib.whole && lib.count > 0;       // déjà lue en entier : pas un mot si tout va bien
    z.refresh(reading).then(r => { denied = false; ready(r, known); }, failed);
  }
  const tell = (text, ok = false) => { [news, good] = [text, ok]; fill(); };
  const reading = (n, all) => { if (lib && all) { lib = { ...lib, whole: false }; tell(say.reading(n, all)); } };
  function ready(r, quiet) {
    lib = r;
    looked = Date.now();
    if (at === 'find' && !s.style() && !nothing()) go('style');         // la bibliothèque était vide, elle ne l'est plus
    tell(quiet || !r.count ? '' : say.ready(r.count), true);
  }
  function failed(e) {
    if (e.code === 'gone') return;
    denied = e.code === 'refused';
    looked = Date.now();
    if (e.code === 'cut') lib = { ...lib, whole: false };
    tell(e.message);
    if (denied && at === 'more') go('more');           // « Relier Zotero » y revient
  }

  const touch = () => window.matchMedia('(pointer: coarse)').matches;
  /** Ce qui manque pour relier, sous le champ de la clé, et le curseur y va. */
  const ask = message => { $('wrCiteErr').innerHTML = txt(message); $('wrCiteKey').focus({ preventScroll: true }); reveal(); };
  /** Relier, avec le texte collé. Dès que la clé est acceptée, on continue : la lecture se finit derrière. */
  async function connect(text) {
    const mine = turn;
    tried = keyIn(text);
    const button = body.querySelector('[data-do="link"]');
    const wait = on => { button.disabled = on; button.textContent = on ? 'Un instant…' : 'Relier Zotero'; };
    const accepted = () => { denied = false; if (mine === turn && at === 'link') go(first()); };
    $('wrCiteErr').textContent = '';
    wait(true);
    try {
      const r = await z.connect(text, (n, all) => { if (!all) return; lib = lib || { username: '', count: n }; accepted(); reading(n, all); });
      lib = r;
      accepted();
      ready(r);
    } catch (e) {
      if (e.code === 'gone' || mine !== turn) return;
      if (at !== 'link') { failed(e); return; }
      if (e.code === 'cut' || e.code === 'old') { lib = await z.open(); accepted(); failed(e); return; }        // la clé est bonne, le réseau est parti
      wait(false);
      ask(e.message);
    }
  }
  async function paste() {
    const text = await navigator.clipboard.readText().catch(() => null);
    const el = $('wrCiteKey');
    if (!el) return;
    if (!text || !text.trim()) {
      ask(text === null ? `${touch() ? 'Appuyez longuement dans le champ' : 'Cliquez dans le champ avec le bouton droit'}, puis choisissez « Coller ».` : 'Rien n\'a été copié. Copiez d\'abord votre clé : étape 2.');
      return;
    }
    el.value = text.trim().slice(0, 60);
    connect(text);
  }
  async function forget() {
    if (!window.confirm('Oublier Zotero ?\n\nLa clé et la copie de votre bibliothèque sont effacées. Vos citations restent dans vos textes.')) return;
    lib = null;
    await z.forget();
    closeModal('wrCiteModal');
    toast('Zotero est oublié. Pour couper tout à fait le lien, supprimez aussi la clé sur zotero.org.', 'success', { duration: 12000, action: { label: 'Y aller', fn: () => window.open(KEYS_URL, '_blank', 'noopener') } });
  }

  /* ---------- chercher ---------- */
  const row = (x, i) => `<button type="button" class="wr-src" data-pick="${i}"><strong>${esc(nameOf(x))}</strong><span>${esc(x.title)}</span><small>${esc(x.what)}</small></button>`;
  /** Ce que montre la liste, selon ce qui est tapé et ce que l'on a de la bibliothèque. */
  function fill() {
    if (at !== 'find') return;
    const asked = q.value.trim();
    const known = asked ? [] : cited.slice(0, CITED);
    const more = asked ? (z ? z.search(asked, cited, FOUND + 1) : []) : z ? z.recent(20, cited) : [];
    rows = [...known, ...more.slice(0, FOUND)];
    const label = asked ? (more.length > FOUND ? `Plus de ${FOUND} sources` : more.length ? `${more.length} source${more.length > 1 ? 's' : ''}` : '') : known.length ? 'Déjà citées' : more.length ? 'Derniers ajouts' : '';
    const none = rows.length ? '' : nothing() ? MESSAGES.empty : asked && lib !== undefined ? (!lib ? 'Rien trouvé parmi les sources déjà citées.' : !lib.whole ? 'Rien trouvé dans ce qui est lu pour l\'instant.' : 'Rien trouvé. Une source ajoutée à l\'instant arrive ici dès que Zotero s\'est synchronisé.') : '';
    const told = asked && good ? '' : news;           // ce qu'il y a à dire prend la place du nom du groupe, qui descend dans la liste
    const link = lib === null || denied ? `<div class="wr-cite-link">${lib ? '' : `<p class="form-hint">${txt('Pour chercher dans votre bibliothèque :')}</p>`}${act('relink', 'Relier Zotero', 'btn btn-neutral')}</div>` : '';
    const html = `${denied ? link : ''}${told && label && !asked ? `<p class="wr-pop-g">${label}</p>` : ''}${known.map(row).join('')}${known.length && more.length ? '<p class="wr-pop-g">Derniers ajouts</p>' : ''}${more.slice(0, FOUND).map((x, i) => row(x, known.length + i)).join('')}
      ${none ? `<p class="wr-cite-none">${txt(none)}</p>` : ''}
      ${denied ? '' : link}`;
    const top = $('wrCiteSay');
    if (top.textContent !== (told || label)) top.textContent = told || label;
    top.classList.toggle('wr-pop-g', !told);
    const el = $('wrCiteList');
    if (el._html !== html) { el.innerHTML = html; el._html = html; }           // rien ne bouge sous le doigt si rien n'a changé
    clearTimeout(lookT);
    if (!rows.length && lib && lib.whole && !denied) lookT = setTimeout(() => { if (!document.hidden) update(); }, Math.max(0, looked + LOOK - Date.now()));
  }
  function pick(i) {
    const x = rows[i];
    if (!x) return;
    if (!s.style()) { go('style'); return; }           // la bibliothèque se lit encore
    if (!plus) list = [];
    if (!list.some(y => same(x, y))) list = [...list, { ...x, page: '', alone: false }];
    plus = false;
    go('place', list.findIndex(y => same(x, y)));
  }

  /* ---------- placer ---------- */
  /** Un morceau de texte mis en forme par le style, avec son italique et ses petites capitales. */
  const run = t => (t.marks || []).reduce((html, m) => (HTML[m.type] ? `<${HTML[m.type]}>${html}</${HTML[m.type]}>` : m.type === 'smallcaps' ? `<span class="caps">${html}</span>` : html), esc(t.text.replace(/\t/g, ' ')));
  /** Sous les champs, ce que cela donnera à cet endroit du texte. */
  function see(delay = 200) {
    clearTimeout(seeT);
    if (!$('wrCiteSee')) return;
    const mine = ++seen;
    seeT = setTimeout(async () => {
      const html = (await s.preview(list, edit)).map(run).join('');
      const el = $('wrCiteSee');
      if (mine !== seen || !el) return;
      el.hidden = !html;                   // le moteur n'est pas là : pas d'aperçu, on cite quand même
      if (html) el.innerHTML = `${s.style().notes ? 'En note' : 'Aperçu'}\u00A0: ${html}`;
      reveal();
    }, delay);
  }
  async function done() {
    const what = list.map(({ item, page, alone }) => ({ item, page, alone }));
    const change = edit;
    closeModal('wrCiteModal');             // le curseur revient dans le texte ; dans le même geste, le clavier du téléphone reste ouvert
    if (!await (change ? s.change(what) : s.insert(what))) toast(change ? 'Choisissez de nouveau la citation, puis « Modifier ».' : 'Placez le curseur dans votre texte, puis recommencez.', 'warn');
  }

  /* ---------- le style, la bibliographie ---------- */
  async function choose(id) {
    const mine = turn;
    const had = !!s.style();
    const set = s.setStyle(id);            // dit lui-même ce qui a changé dans le texte
    if (!edit) { go(had || menu ? 'more' : first()); return; }
    body.innerHTML = WAIT;
    await set;                             // la citation que l'on modifie a pu passer dans une note
    if (mine === turn && take()) go('place');
  }
  async function showBib() {
    const mine = turn;
    const made = await s.bibliography().catch(e => { console.warn('Bibliographie :', e.message); return null; });
    const el = $('wrCiteBib');
    if (mine !== turn || !el) return;
    const { list: entries = [], missing = 0 } = made || {};
    el.innerHTML = `${entries.map(e => `<p>${e.map(run).join('')}</p>`).join('')}${made ? '' : `<p class="wr-cite-none">${txt('Elle n\'a pas pu être préparée. Vérifiez votre connexion, puis réessayez.')}</p>`}
      ${made && !entries.length && !missing ? '<p class="wr-cite-none">Rien n\'est encore cité.</p>' : ''}
      ${missing ? `<p class="wr-cite-none">${txt(missing > 1 ? `${missing} sources citées n'ont pas de fiche : elles manquent ici.` : 'Une source citée n\'a pas de fiche : elle manque ici.')}</p>` : ''}`;
  }

  /* ---------- les gestes ---------- */
  const ACTS = {
    back: () => { plus = false; go(backTo); },
    close: () => closeModal('wrCiteModal'),
    more: () => go('more'),
    style: () => go('style'),
    bib: () => go('bib'),
    relink: () => go('link'),
    link: () => { if ($('wrCiteKey').value.trim()) connect($('wrCiteKey').value); else ask('Collez d\'abord votre clé : étapes 1 et 2.'); },
    paste, forget,
    plus: () => { plus = true; q.value = ''; go('find'); },
    remove: () => { closeModal('wrCiteModal'); s.remove(); },
    note: () => { closeModal('wrCiteModal'); note(); },
    privacy: () => { window.openPrivacy(); $('pvZotero').scrollIntoView(); },         // par-dessus : on revient ici en la fermant
  };
  on(modal, 'click', e => {
    const b = e.target.closest('[data-do], [data-pick], [data-style], [data-drop]');
    if (!b) return;
    const { do: what, pick: i, style: id, drop } = b.dataset;
    if (what) ACTS[what]();
    else if (i) pick(Number(i));
    else if (id) choose(id);
    else { list = list.filter((x, k) => k !== Number(drop)); go('place'); }
  });
  // Un résultat touché ne ferme pas le clavier : il sert aussitôt à la page
  on(modal, 'mousedown', e => { if (e.target.closest('[data-pick], [data-drop], [data-do="plus"]')) e.preventDefault(); });
  on(modal, 'input', e => {
    const { page } = e.target.dataset;
    if (e.target === q) fill();
    else if (page) { list[page].page = e.target.value; see(); }
    else if (e.target.id === 'wrCiteKey') { const key = keyIn(e.target.value); if (key && key !== tried) connect(e.target.value); }        // collée : rien d'autre à toucher
  });
  on(modal, 'change', e => { const { alone } = e.target.dataset; if (alone) { list[alone].alone = e.target.checked; see(0); } });
  on(modal, 'submit', e => { e.preventDefault(); done(); });
  on(modal, 'keydown', e => {
    if (e.isComposing) return;
    if (e.key === 'Enter' && e.target.id === 'wrCiteKey') { e.preventDefault(); ACTS.link(); return; }
    if (at !== 'find') return;
    const all = [...body.querySelectorAll('.wr-src')];
    const i = all.indexOf(document.activeElement);
    if (e.key === 'Enter' && e.target === q) {
      e.preventDefault();
      if (touch()) q.blur(); else pick(0);         // au doigt, le clavier se ferme et la liste se voit en entier
    } else if (e.key === 'ArrowDown' && (e.target === q || i >= 0) && all.length) { e.preventDefault(); (all[Math.max(i, 0) + 1] || all[all.length - 1]).focus(); }        // du champ, à la deuxième : Entrée y prend déjà la première
    else if (e.key === 'ArrowUp' && i >= 0) { e.preventDefault(); (all[i - 1] || q).focus(); }
  });
  on(modal, 'modal-close', () => {
    turn++;
    clearTimeout(seeT);
    clearTimeout(lookT);
    [at, list, plus, fixed, tried, q.value] = ['', [], false, false, '', ''];
    modal.dataset.at = '';
    $('wrCiteH').textContent = 'Citer une source';        // le titre de la prochaine ouverture, le temps qu'elle se prépare
    $('wrCiteBack').classList.add('hidden');
    body.innerHTML = WAIT;
  });
  on(document, 'visibilitychange', () => {
    if (document.hidden) return;
    if (at === 'link' && !$('wrCiteKey').value.trim()) $('wrCiteErr').textContent = '';           // de retour de zotero.org, la clé copiée
    update();
  });
  on(window, 'online', update);
  if (window.visualViewport) on(window.visualViewport, 'resize', () => setTimeout(reveal, 80));          // le clavier vient de s'ouvrir (ecran.js)

  return { open };
}
