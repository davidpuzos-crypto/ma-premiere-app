/* ============================================================
   FUSION — deux textes partis du même n'en font plus qu'un

   Un texte a changé de deux côtés à la fois : écrit sans réseau pendant que quelqu'un d'autre y travaillait, ou tapé au même
   instant. Les deux partent d'un même texte, base. On les rapproche phrase par phrase :
     ce qu'un seul côté a changé, ajouté, retiré ou déplacé se retrouve tel quel ;
     deux ajouts au même endroit se suivent, celui du groupe puis le mien ;
     une même phrase changée des deux côtés reste comme le groupe l'a, et compte dans clash : la mienne est à garder ailleurs.
   Couper un paragraphe en deux, en joindre deux, l'aligner autrement : ses phrases n'ont pas changé, seulement l'endroit où il commence.

   Puis on relit le résultat (sound) : rien de ce que le groupe a écrit n'y manque, ni de ce que les deux avaient gardé, et aucun passage
   n'y est deux fois. S'il ne tient pas, le texte du groupe reste en entier, et le mien est à garder ailleurs. Rien ne se perd donc sans
   qu'on le sache (clash), et rien ne se double.

   Aucun accès à la page ni à la base : des listes de blocs entrent (la forme de paper.js), une liste de blocs sort.
============================================================ */

const json = x => JSON.stringify(x);
const isText = b => b.type === 'paragraph' || b.type === 'heading';
/** Ces blocs-là en contiennent d'autres : changés des deux côtés, on regarde dedans. */
const HOLDS = ['bullet_list', 'ordered_list', 'list_item', 'blockquote', 'table_cell', 'table_header'];

/* ---------- d'un texte à ses phrases ---------- */
const textOf = n => (n.type === 'text' ? n.text : n.type === 'hard_break' ? '\n' : (n.content || []).map(textOf).join(n.type === 'footnote' ? '' : ' '));
const wordsIn = text => text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean);
/** Un point, ce qui le ferme (guillemet, parenthèse), et le blanc qui suit : la phrase d'après commence là. */
const STOP = /[.!?…]+(?:[\u00A0\u202F ]?[»”")\]])*(?:[ \t\n]+|$)/g;

/** Le contenu d'un paragraphe, phrase par phrase. Mises bout à bout, elles le redonnent exactement. */
function sentences(content) {
  const out = [];
  let cur = [];
  let end = false;                    // la phrase est finie : il ne lui manque que le blanc, après un appel de note ou un changement de caractères
  const add = (n, text) => { if (text) cur.push({ ...n, text }); };
  const close = () => { if (cur.length) out.push(cur); cur = []; end = false; };
  for (const n of content || []) {
    if (n.type !== 'text') { cur.push(n); if (n.type === 'hard_break') close(); else if (n.type !== 'footnote') end = false; continue; }
    let rest = n.text;
    const gap = end && /^[ \t\n]+/.exec(rest);
    if (gap) { add(n, gap[0]); rest = rest.slice(gap[0].length); close(); }
    end = false;
    STOP.lastIndex = 0;
    let from = 0;
    for (let m; (m = STOP.exec(rest));) {
      const to = m.index + m[0].length;
      if (/[ \t\n]$/.test(m[0])) { add(n, rest.slice(from, to)); close(); from = to; } else end = true;
      if (to >= rest.length) break;
    }
    add(n, rest.slice(from));
  }
  close();
  return out;
}

/** Sans le blanc qui suit : une phrase reste la même quand une autre vient après elle. */
function bare(nodes) {
  const out = nodes.slice();
  while (out.length) {
    const n = out[out.length - 1];
    if (n.type !== 'text') break;
    const text = n.text.replace(/[ \t\n]+$/, '');
    out.pop();
    if (text) { out.push({ ...n, text }); break; }
  }
  return out;
}

/**
 * Un texte à plat : ses phrases, et ce qui n'en a pas (liste, tableau, image…), dans l'ordre.
 *   start  le paragraphe ou le titre qui commence avec cette phrase, sans son contenu ; null si elle suit une autre
 *   in     ce même paragraphe, pour chacune de ses phrases ; last : c'est la dernière
 *   key    ses mots : deux phrases qui ont les mêmes sont la même ; raw : la même chose, mise en forme comprise
 */
function lay(blocks) {
  const out = [];
  for (const b of blocks || []) {
    if (!isText(b)) {
      const text = textOf(b).trim();
      out.push({ start: null, in: null, atom: b, last: true, type: b.type, key: `${b.type} ${b.type === 'figure' ? b.attrs.id : text}`, text, raw: json(b) });
      continue;
    }
    const { content, ...start } = b;
    const list = sentences(content);
    (list.length ? list : [[]]).forEach((nodes, i, all) => {
      const own = bare(nodes);
      const text = own.map(textOf).join('').trim();
      out.push({ start: i ? null : start, in: start, nodes, atom: null, last: i === all.length - 1, type: 'text', key: text.replace(/\s+/g, ' '), text, raw: json(own) });
    });
  }
  return out;
}

/** Et retour : les phrases reprennent leur paragraphe. */
function build(items) {
  const out = [];
  let cur = null;
  let homes = null;                   // les paragraphes d'où viennent les phrases de celui-ci
  let prev = null;
  const end = () => {
    if (!cur) return;
    if (prev && !prev.last) { const own = bare(prev.nodes); cur.content.splice(cur.content.length - prev.nodes.length, prev.nodes.length, ...own); }        // une phrase qui n'était pas la dernière l'est devenue
    const content = [];
    for (const n of cur.content) {
      const p = content[content.length - 1];
      if (p && p.type === 'text' && n.type === 'text' && json(p.marks || []) === json(n.marks || [])) p.text += n.text; else content.push({ ...n });
    }
    const { content: _, ...block } = cur;      // eslint-disable-line no-unused-vars
    out.push(content.length ? { ...block, content } : block);
    cur = null;
  };
  for (const x of items) {
    if (x.atom) { end(); out.push(x.atom); prev = null; continue; }
    // Une phrase qui en suivait une autre reste derrière elle ; si tout son paragraphe est parti, elle en rouvre un pareil
    if (!cur || x.start || !x.homes.some(h => homes.has(h))) {
      end();
      cur = { ...(x.start || x.in || { type: 'paragraph', attrs: { align: null } }), content: [] };
      homes = new Set();
    } else if (prev && prev.nodes.length) {
      const n = prev.nodes[prev.nodes.length - 1];
      if (n.type !== 'hard_break' && !(n.type === 'text' && /[ \t\n]$/.test(n.text))) cur.content.push({ type: 'text', text: ' ' });
    }
    for (const h of x.homes) homes.add(h);
    cur.content.push(...x.nodes);
    prev = x;
  }
  end();
  return out;
}

/* ---------- ce que chacun a fait du texte de départ ---------- */
/** Pour chaque élément de a, sa place dans b, ou -1 : la plus longue suite qu'ils ont en commun, dans l'ordre. */
function pairs(a, b) {
  const out = new Array(a.length).fill(-1);
  let s = 0;
  while (s < a.length && s < b.length && a[s] === b[s]) { out[s] = s; s++; }
  let [x, y] = [a.length, b.length];
  while (x > s && y > s && a[x - 1] === b[y - 1]) { x--; y--; out[x] = y; }
  const [n, m] = [x - s, y - s];
  if (!n || !m || n * m > 1.6e7) return out;          // au-delà, tout le milieu passe pour changé
  const row = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) row[i][j] = a[s + i] === b[s + j] ? row[i + 1][j + 1] + 1 : Math.max(row[i + 1][j], row[i][j + 1]);
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[s + i] === b[s + j]) { out[s + i] = s + j; i++; j++; } else if (row[i + 1][j] >= row[i][j + 1]) i++; else j++;
  }
  return out;
}

/** Ce que deux phrases (ou deux blocs) ont en commun, de 0 à 1. */
function near(a, b) {
  if (a.type !== b.type || a.type === 'figure') return 0;           // une image se reconnaît à elle-même (key), pas à sa légende
  // Une phrase laissée en route, puis continuée
  const [short, long] = a.text.length < b.text.length ? [a.text, b.text] : [b.text, a.text];
  if (short && long.startsWith(short.replace(/[.!?…\s]+$/, ''))) return 0.9;
  if (!a.w) a.w = wordsIn(a.text);
  if (!b.w) b.w = wordsIn(b.text);
  if (!a.w.length || !b.w.length) return 0;
  const left = new Map();
  for (const w of a.w) left.set(w, (left.get(w) || 0) + 1);
  let n = 0;
  for (const w of b.w) { const c = left.get(w); if (c) { n++; left.set(w, c - 1); } }
  return 2 * n / (a.w.length + b.w.length);
}
/** Pour chaque phrase de a, celle de b qui en est une nouvelle forme, ou -1. L'ordre se garde. */
function heirs(a, b) {
  const out = new Array(a.length).fill(-1);
  if (!a.length || !b.length || a.length * b.length > 40000) return out;
  const like = a.map(p => b.map(q => { const v = near(p, q); return v >= 0.4 ? v : 0; }));
  const best = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = Math.max(best[i + 1][j], best[i][j + 1], like[i][j] ? like[i][j] + best[i + 1][j + 1] : 0);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (like[i][j] && best[i][j] === like[i][j] + best[i + 1][j + 1]) { out[i] = j; i++; j++; } else if (best[i][j] === best[i + 1][j]) i++; else j++;
  }
  return out;
}

/** Assez longue pour qu'on la reconnaisse où qu'elle soit : plus courte, ce serait un hasard. */
const tells = x => (x.atom ? !!x.text || x.type === 'figure' : x.key.length > 14);
/** Deux phrases dont l'une continue l'autre. */
const goesOn = (p, q) => {
  const [short, long] = (p.key.length < q.key.length ? [p, q] : [q, p]).map(x => x.key);
  const start = short.replace(/[.!?…\s]+$/, '');
  return !p.atom && !q.atom && start.length > 14 && long.startsWith(start) && !/^[\p{L}\p{N}]/u.test(long.slice(start.length));
};

/**
 * Ce qu'un texte a fait de celui d'avant.
 *   to[i]   ce qu'est devenue la phrase i, sur place ; null : elle n'y est plus
 *   ins[i]  ce qu'il a mis avant elle ; de : la phrase d'avant qu'il a déplacée là, sinon -1
 *   gone    les phrases déplacées
 */
function follow(base, next) {
  const kept = pairs(base.map(x => x.key), next.map(x => x.key));
  const at = kept.slice();
  let [i0, x0] = [0, 0];
  const between = (k, y) => heirs(base.slice(i0, k), next.slice(x0, y)).forEach((j, n) => { if (j >= 0) at[i0 + n] = x0 + j; });
  kept.forEach((y, k) => { if (y >= 0) { between(k, y); [i0, x0] = [k + 1, y + 1]; } });       // entre deux phrases restées les mêmes, celles qui se ressemblent
  between(base.length, next.length);
  const back = new Array(next.length).fill(-1);
  at.forEach((j, i) => { if (j >= 0) back[j] = i; });
  // Partie d'ici, reparue ailleurs avec les mêmes mots : déplacée
  const gone = new Set();
  const free = new Map();
  next.forEach((x, j) => { if (back[j] < 0 && tells(x)) free.set(x.key, [...(free.get(x.key) || []), j]); });
  const from = new Map();
  base.forEach((x, i) => { const list = at[i] < 0 && free.get(x.key); if (list && list.length) { from.set(list.shift(), i); gone.add(i); } });
  const ins = Array.from({ length: base.length + 1 }, () => []);
  let g = 0;
  next.forEach((x, j) => { if (back[j] >= 0) g = back[j] + 1; else ins[g].push({ x, de: from.has(j) ? from.get(j) : -1 }); });
  // ins[g] : après la phrase g - 1, donc avant la phrase g
  return { to: at.map(j => (j < 0 ? null : next[j])), ins, gone };
}

/* ---------- les deux ensemble ---------- */
/** Changé d'un seul côté : ce côté-là. Des deux : celui du groupe. */
const pick = (b, m, t) => (json(m) === json(b) ? t : json(t) === json(b) ? m : t);
function pickAttrs(b, m, t) {
  const attrs = {};
  for (const k of new Set([b, m, t].flatMap(x => Object.keys(x || {})))) { const v = pick(...[b, m, t].map(x => (x || {})[k])); if (v !== undefined) attrs[k] = v; }
  return attrs;
}
const pickStart = (b, m, t) => (b && m && t && m.type === t.type && b.type === t.type ? { ...t, attrs: pickAttrs(b.attrs, m.attrs, t.attrs) } : pick(b, m, t));

/** Un bloc changé des deux côtés, qui en contient d'autres : { atom, clash } (atom : null s'il n'en reste rien), ou null si l'on ne peut pas regarder dedans. */
function inside(b, m, t) {
  if (b.type !== t.type || m.type !== t.type) return null;
  const kids = [b, m, t].map(x => x.content || []);
  const attrs = t.attrs ? { attrs: pickAttrs(b.attrs, m.attrs, t.attrs) } : {};
  if (t.type === 'figure') {
    const [x, y, z] = kids.map(json);
    const { content: _, ...own } = t;        // eslint-disable-line no-unused-vars
    const legend = pick(...kids);
    return { atom: { ...own, ...attrs, ...(legend.length ? { content: legend } : {}) }, clash: x !== y && x !== z && y !== z ? 1 : 0 };
  }
  // Un tableau de même forme de part et d'autre se remplit case par case
  if (t.type === 'table' || t.type === 'table_row') {
    if (kids.some(k => k.length !== kids[2].length)) return null;
    let clash = 0;
    const content = [];
    for (let i = 0; i < kids[2].length; i++) {
      const [x, y, z] = kids.map(k => k[i]);
      const r = json(y) === json(x) || json(y) === json(z) ? { atom: z, clash: 0 } : json(z) === json(x) ? { atom: y, clash: 0 } : inside(x, y, z);
      if (!r || !r.atom) return null;
      clash += r.clash;
      content.push(r.atom);
    }
    return { atom: { ...t, content }, clash };
  }
  if (!HOLDS.includes(t.type)) return null;
  const r = weave(...kids);
  return { atom: r.blocks.length ? { ...t, ...attrs, content: r.blocks } : null, clash: r.clash };
}

function mix(base, mine, theirs) {
  const [B, M, T] = [base, mine, theirs].map(lay);
  const [a, b] = [follow(B, M), follow(B, T)];
  const out = [];
  let clash = 0;
  const homes = (...list) => list.filter(x => x && x.in).map(x => x.in);
  const put = (x, start, ...from) => out.push({ ...x, start, homes: homes(x, ...from) });
  /** La même des deux côtés : celle qui a gardé le blanc d'après. */
  const full = (t, m, start, x) => { if (t.last && !m.last) put(m, start, x, t); else put(t, start, x, m); };
  /** La phrase i, que l'un ou l'autre a changée, ou les deux. */
  const both = (i, m, t, start) => {
    const x = B[i];
    if (m.raw === t.raw) { full(t, m, start, x); return; }
    if (m.raw === x.raw) { put(t, start, x, m); return; }
    if (t.raw === x.raw) { put(m, start, x, t); return; }
    const r = x.atom && m.atom && t.atom && inside(x.atom, m.atom, t.atom);
    clash += r ? r.clash : 1;
    if (!r) put(t, start, x, m); else if (r.atom) put({ ...t, atom: r.atom }, null);
  };
  /** Ce qu'un côté a mis là. Une phrase qu'il a déplacée y vient telle que l'autre l'a laissée. */
  const place = (list, his, other) => list.flatMap(({ x, de }) => {
    if (de < 0) return [{ x }];
    if (other.gone.has(de)) return his === b ? [{ x }] : [];         // déplacée des deux côtés : là où le groupe l'a mise
    const o = other.to[de];
    return [o && o.raw !== B[de].raw ? { x: { ...x, ...(o.atom ? { atom: o.atom } : { nodes: o.nodes, last: o.last }), raw: o.raw }, o } : { x }];
  });
  const [ours, his] = [a.ins.map(list => place(list, a, b)), b.ins.map(list => place(list, b, a))];
  // Le même ajout des deux côtés n'y est qu'une fois, là où le groupe l'a mis : au même endroit, ou plus loin (une phrase retirée à côté suffit)
  const same = ours.map((m, i) => pairs(m.map(({ x }) => x.key), his[i].map(({ x }) => x.key)));
  const meet = (m, t) => { m.met = t; t.met = m; };
  same.forEach((list, i) => list.forEach((k, j) => { if (k >= 0) meet(ours[i][j], his[i][k]); }));
  const free = new Map();
  for (const t of his.flat()) if (!t.met && tells(t.x)) free.set(t.x.key, [...(free.get(t.x.key) || []), t]);
  for (const m of ours.flat()) { const list = !m.met && free.get(m.x.key); if (list && list.length) meet(m, list.shift()); }
  // Et si l'un l'a continué : le plus long des deux
  ours.forEach((list, i) => list.forEach(m => {
    const t = !m.met && his[i].find(y => !y.met && goesOn(m.x, y.x));
    if (!t) return;
    meet(m, t);
    if (m.x.key.length > t.x.key.length) t.x = { ...m.x, start: t.x.start, in: t.x.in };
  }));
  for (let i = 0; i <= B.length; i++) {
    const [m, t] = [ours[i], his[i]];
    // La suite du paragraphe en cours, de part et d'autre, avant les paragraphes que chacun a ajoutés après lui
    const cut = list => { const k = list.findIndex(({ x }) => x.start || x.atom); return k < 0 ? [list, []] : [list.slice(0, k), list.slice(k)]; };
    const add = y => { if (y.met) full(y.x, y.met.x, y.x.start); else put(y.x, y.x.start, y.o); };
    let [m0, t0] = [0, 0];
    const upTo = (m1, t1) => {
      const [[p, q], [r, s]] = [cut(t.slice(t0, t1)), cut(m.slice(m0, m1).filter(y => !y.met))];
      [...p, ...r, ...q, ...s].forEach(add);
      if (t[t1]) add(t[t1]);
      [m0, t0] = [m1 + 1, t1 + 1];
    };
    same[i].forEach((k, j) => { if (k >= 0) upTo(j, k); });
    upTo(m.length, t.length);
    if (i === B.length) break;
    if (a.gone.has(i) || b.gone.has(i)) continue;                      // elle est ailleurs
    const [x, y] = [a.to[i], b.to[i]];
    if (x && y) both(i, x, y, pickStart(B[i].start, x.start, y.start));
    else if (y && y.raw !== B[i].raw) { clash++; put(y, y.start, B[i]); }        // retirée ici, changée par le groupe
    else if (x && x.raw !== B[i].raw) clash++;                                    // changée ici, retirée par le groupe
  }
  return { blocks: build(out), clash };
}

/* ---------- relire le résultat ---------- */
/** Les mots par trois, phrase par phrase, et combien de fois chaque suite y est. Une phrase plus courte compte en entier. */
function grams(blocks) {
  const out = new Map();
  const add = w => { if (w.length) out.set(w.join(' '), (out.get(w.join(' ')) || 0) + 1); };
  (function walk(list) {
    for (const b of list || []) {
      if (!isText(b) && b.type !== 'figure') { walk(b.content); continue; }
      for (const s of sentences(b.content)) { const w = wordsIn(s.map(textOf).join('')); if (w.length < 3) add(w); else for (let i = 0; i + 3 <= w.length; i++) add(w.slice(i, i + 3)); }
    }
  })(blocks);
  return out;
}
/** Le résultat tient-il ? */
function sound(base, mine, theirs, { blocks, clash }) {
  const [b, m, t, r] = [base, mine, theirs, blocks].map(grams);
  const n = (x, g) => x.get(g) || 0;
  for (const g of t.keys()) if (!r.has(g) && n(m, g) + n(t, g) > n(b, g)) return false;                 // du groupe, ou gardé par les deux
  if (!clash) for (const g of m.keys()) if (!b.has(g) && !r.has(g)) return false;                       // de moi, et rien ne l'aurait dit
  for (const [g, k] of r) if (k > Math.max(n(m, g), n(t, g), n(m, g) + n(t, g) - n(b, g))) return false;     // deux fois
  return true;
}

/**
 * base : le texte d'où l'on est parti ; mine : le mien ; theirs : celui du groupe aujourd'hui (des listes de blocs). Rend { blocks, clash } :
 * le texte des deux, et combien de phrases ont changé de part et d'autre (celle du groupe est restée : la mienne est à garder ailleurs).
 */
export function weave(base, mine, theirs) {
  const [b, m, t] = [base, mine, theirs].map(json);
  if (m === b || m === t) return { blocks: theirs, clash: 0 };
  if (t === b) return { blocks: mine, clash: 0 };
  const out = mix(base, mine, theirs);
  return sound(base, mine, theirs, out) ? out : { blocks: theirs, clash: Math.max(1, out.clash), whole: true };
}
