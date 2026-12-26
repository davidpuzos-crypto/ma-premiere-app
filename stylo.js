/* ============================================================
   STYLO — écrire à plusieurs dans un texte : une personne à la fois

   Dans un écrit de groupe, chaque partie a son texte. Tout le groupe le lit ; une seule personne y écrit à la fois. Personne ne
   demande la place ni ne la rend : la première frappe la prend, deux minutes sans taper la libèrent (write.js). Un appareil qui
   disparaît (page fermée d'un coup, téléphone en veille) ne la garde pas : sans signe de lui depuis six minutes, elle est libre.

   Le registre, une ligne par texte (groups/{groupe}/pens/{partie}) :
     by        la place de qui écrit en ce moment ; '' quand personne n'écrit
     dev, at   son appareil, et son dernier signe (millisecondes)
     rev, w    le texte tel qu'il a été laissé : son numéro, ses mots ; last : la place de qui l'a laissé ainsi
   Il dit donc aussi, sans charger un seul texte, lesquels ont changé.

   Sans connexion, on peut écrire quand même : au retour, ce qui s'est écrit de part et d'autre se fond (fusion.js).

   Aucun accès à la page ni à la base : net vient de commun.js (writers).
============================================================ */

export const LIFE = 6 * 60000;       // sans signe depuis ce temps, la place est libre
export const SIGN = 3 * 60000;       // au-delà, un envoi redit que l'on est toujours là
export const PAUSE = 2 * 60000;      // sans taper pendant ce temps, on rend la place

/* ---------- la place ---------- */
/**
 * net : writers, dans commun.js ; me : ma place ; dev : cet appareil ; changed() : le registre a bougé, ou quelqu'un n'a plus donné signe de vie.
 */
export function createPens({ net, me, dev, now = () => Date.now(), changed = () => {}, later = (fn, ms) => setTimeout(fn, ms), cancel = t => clearTimeout(t) }) {
  let list = new Map();                // partie → sa ligne, et got : quand on l'a vue bouger, à l'heure d'ici
  let known = false;                   // le registre a été lu
  let stop = null;
  let timer = 0;
  let waiting = [];
  // Prendre et rendre la même place se suivent : la rendre après l'avoir reprise la laisserait à tout le monde sans qu'on le sache
  const turns = new Map();
  const inTurn = (ch, fn) => { const p = (turns.get(ch) || Promise.resolve()).then(fn, fn); turns.set(ch, p.catch(() => {})); return p; };

  /** Depuis quand la ligne est ainsi. L'horloge de l'autre appareil peut être fausse : dès qu'on l'a vue bouger, c'est celle d'ici qui compte. */
  function since(ch, pen) {
    const p = list.get(ch);
    if (p && p.dev === pen.dev && p.at === pen.at) return p.got;
    return known ? now() : Math.min(Number(pen.at) || 0, now());
  }
  const held = (ch, pen) => !!pen && !!pen.by && now() - since(ch, pen) < LIFE;
  const isMe = p => p.by === me && p.dev === dev;
  /** Je tiens la place ici, et les autres le savent. Après une longue absence, il faut la redemander : quelqu'un l'a peut-être prise. */
  const mine = ch => { const p = list.get(ch); return !!p && isMe(p) && now() - p.got < LIFE - 60000; };
  /** Qui d'autre écrit là en ce moment : { place, me : c'est moi, sur un autre appareil }, ou null. */
  function holder(ch) {
    const p = list.get(ch);
    return p && !isMe(p) && held(ch, p) ? { place: p.by, me: p.by === me } : null;
  }

  function start() {
    halt();
    stop = net.watch(rows => {
      const next = new Map();
      for (const { ch, ...pen } of rows) {
        const old = list.get(ch);
        const same = old && old.dev === pen.dev && old.at === pen.at;
        next.set(ch, { ...pen, got: same ? old.got : known ? now() : Math.min(Number(pen.at) || 0, now()) });
      }
      list = next;
      known = true;
      for (const done of waiting.splice(0)) done();
      tick();
      changed();
    }, () => { for (const done of waiting.splice(0)) done(); });
  }
  /** Une place tenue par quelqu'un qui ne donne plus signe de vie se libère : on le dit au moment où cela arrive. */
  function tick() {
    cancel(timer);
    const left = [...list.values()].filter(p => p.by && !isMe(p)).map(p => p.got + LIFE - now()).filter(ms => ms > 0);
    if (left.length) timer = later(() => { tick(); changed(); }, Math.min(...left) + 50);
  }
  function halt() { if (stop) stop(); stop = null; cancel(timer); }

  /** Prendre la place : 'mine', 'offline' (on ne sait pas : pas de réponse), ou la place de qui écrit déjà là. */
  const take = ch => inTurn(ch, async () => {
    let pen;
    try { pen = await net.take(ch, p => held(ch, p)); } catch (e) { return 'offline'; }       // eslint-disable-line no-unused-vars
    const old = list.get(ch);
    list.set(ch, { ...pen, got: !isMe(pen) && old && old.dev === pen.dev && old.at === pen.at ? old.got : now() });
    if (isMe(pen)) return 'mine';
    tick();
    return pen.by;                       // on sait tout de suite qui y est, sans attendre le registre
  });
  /** La rendre. said : { rev, w } le texte tel qu'on le laisse. Sans réponse du réseau, elle se libérera toute seule. */
  const drop = (ch, said = {}) => inTurn(ch, async () => {
    const p = list.get(ch);
    if (!p || !isMe(p)) return;
    list.set(ch, { ...p, ...said, by: '' });
    try { await net.drop(ch, said); } catch { /* sans réseau : personne ne la verra tenue au-delà de six minutes */ }
  });

  /** Envoyer un texte d'un seul tenant (make : voir writers). Sans la place, il ne part que si personne d'autre n'y écrit. */
  async function send(ch, make) {
    const [p, sure] = [list.get(ch), mine(ch)];
    const row = sure ? { by: me, dev, at: p.at, rev: p.rev, w: p.w, last: p.last } : null;
    const sign = sure && now() - p.got > SIGN;
    const out = await net.send(ch, { sure, row, sign, held: x => !isMe(x) && held(ch, x) }, make);
    if (sign && out && out.rev) list.set(ch, { ...p, at: now(), got: now(), rev: out.rev, w: out.w });
    return out;
  }

  return {
    me, dev, start, stop: halt, take, drop, mine, holder, held, send,
    /** La ligne d'un texte, ou null. */
    row: ch => list.get(ch) || null,
    rows: () => [...list].map(([ch, p]) => ({ ch, ...p, until: p.got + LIFE })),      // until : au-delà, sa place est libre
    /** Le registre a été lu, ou il ne répond pas (attente bornée). */
    ready: (ms = 4000) => (known ? Promise.resolve(true) : new Promise(done => { waiting.push(() => done(known)); later(() => done(known), ms); })),
    forget: ch => { list.delete(ch); return net.forget(ch).catch(() => {}); },
  };
}
