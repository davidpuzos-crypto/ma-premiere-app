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

   Sans connexion, on peut écrire quand même : au retour, ce qui s'est écrit de part et d'autre se fond (weave).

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
    rows: () => [...list].map(([ch, p]) => ({ ch, ...p })),
    /** Le registre a été lu, ou il ne répond pas (attente bornée). */
    ready: (ms = 4000) => (known ? Promise.resolve(true) : new Promise(done => { waiting.push(() => done(known)); later(() => done(known), ms); })),
    forget: ch => { list.delete(ch); return net.forget(ch).catch(() => {}); },
  };
}

/* ---------- fondre deux textes partis du même ---------- */
/** Pour chaque élément de a, sa place dans b, ou -1 : la plus longue suite qu'ils ont en commun, dans l'ordre. */
function pairs(a, b) {
  const out = new Array(a.length).fill(-1);
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) { out[s] = s; s++; }
  let [x, y] = [a.length, b.length];
  while (x > s && y > s && a[x - 1] === b[y - 1]) { x--; y--; out[x] = y; }
  const [n, m] = [x - s, y - s];
  if (!n || !m || n * m > 4e6) return out;          // au-delà, tout le milieu passe pour changé
  const row = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) row[i][j] = a[s + i] === b[s + j] ? row[i + 1][j + 1] + 1 : Math.max(row[i + 1][j], row[i][j + 1]);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[s + i] === b[s + j]) { out[s + i] = s + j; i++; j++; } else if (row[i + 1][j] >= row[i][j + 1]) i++; else j++;
  }
  return out;
}

/** Les mots d'un bloc, d'où qu'ils viennent dans sa structure. */
const wordsOf = b => { const out = []; (function walk(n) { if (n.text) out.push(n.text); (n.content || []).forEach(walk); })(b || {}); return out.join(' ').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean); };
/** Ce que deux blocs ont en commun, de 0 à 1. */
function near(a, b) {
  if (a.type !== b.type) return 0;
  if (!a.w.length && !b.w.length) return 1;
  const left = new Map();
  for (const w of a.w) left.set(w, (left.get(w) || 0) + 1);
  let n = 0;
  for (const w of b.w) { const c = left.get(w); if (c) { n++; left.set(w, c - 1); } }
  return 2 * n / (a.w.length + b.w.length);
}
/** Pour chaque bloc de a, celui de b qui en est une nouvelle forme, ou -1. L'ordre se garde. */
function heirs(a, b) {
  const out = new Array(a.length).fill(-1);
  if (!a.length || !b.length || a.length * b.length > 2500) return out;
  const [x, y] = [a, b].map(l => l.map(n => ({ type: n.type, w: wordsOf(n) })));
  const like = x.map(p => y.map(q => { const v = near(p, q); return v >= 0.4 ? v : 0; }));
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], like[i][j] ? like[i][j] + best[i + 1][j + 1] : 0);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (like[i][j] && best[i][j] === like[i][j] + best[i + 1][j + 1]) { out[i] = j; i++; j++; } else if (best[i][j] === best[i + 1][j]) i++; else j++;
  }
  return out;
}
/** Ce qu'un texte a fait de celui d'avant. ins[i] : ce qu'il a ajouté avant le bloc i ; did : bloc → ce qu'il est devenu (null : retiré), pour ceux qui ont changé. */
function edits(base, next) {
  const kept = pairs(...[base, next].map(l => l.map(x => JSON.stringify(x))));
  const ins = Array.from({ length: base.length + 1 }, () => []);
  const did = new Map();
  let [i, x] = [0, 0];
  const between = (k, y) => {                  // les blocs [i, k[ d'avant sont devenus [x, y[
    const to = heirs(base.slice(i, k), next.slice(x, y));
    let at = x;
    for (let j = i; j < k; j++) {
      const t = to[j - i];
      did.set(j, t < 0 ? null : next[x + t]);
      if (t >= 0) { ins[j].push(...next.slice(at, x + t)); at = x + t + 1; }
    }
    ins[k].push(...next.slice(at, y));
  };
  kept.forEach((y, k) => { if (y >= 0) { between(k, y); [i, x] = [k + 1, y + 1]; } });
  between(base.length, next.length);
  return { ins, did };
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/**
 * base : le texte d'où l'on est parti ; mine : le mien ; theirs : celui du groupe aujourd'hui (des listes de blocs). Ce que chacun a changé
 * se retrouve dans blocks. Deux ajouts au même endroit se suivent, le leur puis le mien. Un même paragraphe changé des deux côtés reste comme
 * le groupe l'a, et compte dans clash : le mien est alors à garder ailleurs.
 */
export function weave(base, mine, theirs) {
  const [a, b] = [edits(base, mine), edits(base, theirs)];
  const blocks = [];
  let clash = 0;
  for (let i = 0; i <= base.length; i++) {
    const [m, t] = [a.ins[i], b.ins[i]];
    let s = 0;
    while (s < m.length && s < t.length && same(m[s], t[s])) s++;
    let z = 0;
    while (z < m.length - s && z < t.length - s && same(m[m.length - 1 - z], t[t.length - 1 - z])) z++;
    blocks.push(...t.slice(0, t.length - z), ...m.slice(s, m.length - z), ...t.slice(t.length - z));
    if (i === base.length) break;
    const [x, y] = [a.did.has(i) ? a.did.get(i) : base[i], b.did.has(i) ? b.did.get(i) : base[i]];
    if (a.did.has(i) && b.did.has(i) && !same(x, y)) clash++;
    const one = b.did.has(i) ? y : x;
    if (one) blocks.push(one);
  }
  return { blocks, clash };
}
