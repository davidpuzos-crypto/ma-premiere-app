/* ============================================================
   LA PHOTO D'UN MEMBRE — dans la promo, si la personne en met une

   Un visage, un dessin, un chat : au choix, et jamais obligatoire. Sans photo, ses initiales.

     portraits/{uid}                { v, b, at }   un petit JPEG carré, en base 64 ; lu par les seules personnes connectées
     profiles/{uid}.ph              le numéro de la photo : il dit qu'il y en a une, et quand la relire
     users/{uid}/social/main.ph     le même, gardé pour moi : une ancienne version du site réécrit la fiche sans lui

   La photo est recadrée et redessinée sur l'appareil : elle part sans ce que le fichier disait d'elle (lieu, date, téléphone).
   Celles des autres se lisent une fois, puis viennent de la copie de l'appareil tant que leur numéro ne change pas.
   Tant que ses règles ne sont pas posées (firestore.rules), rien de tout cela ne s'affiche.
============================================================ */

export const SIDE = 256;                // en pixels : la fiche l'affiche à 96, sur un écran qui en montre trois pour un
export const MAX_TEXT = 40000;          // la même limite que dans firestore.rules
const DRAWN = 1024;                     // un fichier qui annonce plus grand que cela ne vient pas d'ici : on ne l'ouvre pas
const ZOOM = 4;

const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

/** La taille qu'annonce un JPEG : { w, h }, ou null. */
export function jpegSize(b) {
  if (!b || b[0] !== 0xFF || b[1] !== 0xD8) return null;
  for (let i = 2; i + 9 < b.length && b[i] === 0xFF;) {
    const m = b[i + 1];
    if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) return { h: (b[i + 5] << 8) | b[i + 6], w: (b[i + 7] << 8) | b[i + 8] };
    if (m === 0xD9 || m === 0xDA) return null;
    i += 2 + ((b[i + 2] << 8) | b[i + 3]);
  }
  return null;
}

/** Une photo lue dans la base est une donnée extérieure : ses octets s'il s'agit bien d'un petit JPEG, sinon null. */
export function readPortrait(d) {
  const t = d && typeof d.b === 'string' ? d.b : '';
  if (!t || t.length > MAX_TEXT || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(t)) return null;
  let bytes;
  try { bytes = unb64(t); } catch { return null; }
  const s = jpegSize(bytes);
  return s && s.w > 0 && s.h > 0 && s.w <= DRAWN && s.h <= DRAWN ? bytes : null;
}

/**
 * fs : les fonctions de Firestore ; uid() : mon compte ; shown(id) : une photo vient d'arriver, à placer dans la page.
 * stampOf(id) : le numéro de la photo que dit la fiche de ce membre (0 : pas de photo).
 */
export function createPortraits({ fs, db, uid, stampOf, shown, now = () => Date.now() }) {
  let open = null;                      // ses règles sont-elles posées ? null : on ne sait pas encore
  let gen = 0;                          // un autre compte s'est ouvert : ce qui arrive pour le précédent est ignoré
  const kept = new Map();               // membre → { v, url }, url vide : pas de photo lisible
  const asked = new Map();              // membre → numéro demandé

  const ref = id => fs.doc(db, 'portraits', id);
  const card = id => fs.doc(db, 'profiles', id);
  const priv = id => fs.doc(db, 'users', id, 'social', 'main');
  const put = (id, v, bytes) => {
    const old = kept.get(id);
    if (old && old.url) URL.revokeObjectURL(old.url);
    kept.set(id, { v, url: bytes ? URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' })) : '' });
  };

  /** L'adresse de la photo de ce membre, si elle est là ; sinon '', et on va la chercher : shown(id) quand elle arrive. */
  function url(id) {
    const v = stampOf(id);
    const k = kept.get(id);
    if (!v) return '';
    if ((!k || k.v !== v) && asked.get(id) !== v) { asked.set(id, v); fetchOne(id, v, gen); }
    return k ? k.url : '';
  }

  async function fetchOne(id, v, g) {
    let data = null;
    // La copie de l'appareil d'abord : une photo déjà vue ne se relit pas
    try { const s = await fs.getDocFromCache(ref(id)); if (s.exists() && s.data().v === v) data = s.data(); } catch { /* jamais lue ici */ }
    try {
      if (!data) { const s = await fs.getDoc(ref(id)); data = s.exists() ? s.data() : null; }
    } catch { if (g === gen) asked.delete(id); return; }       // réseau, ou règles pas posées : on redemandera
    if (g !== gen) return;
    put(id, v, readPortrait(data));
    shown(id);
  }

  /** Puis-je en mettre une ? Une lecture, au moment d'ouvrir ma fiche. */
  async function probe() {
    if (open !== null || !uid()) return open;
    const g = gen;
    try { await fs.getDoc(ref(uid())); if (g === gen) open = true; }
    catch (e) { if (g === gen && e && e.code === 'permission-denied') open = false; }
    return open;
  }

  /** Ma photo et son numéro partent ensemble, ou pas du tout. Rend le numéro. */
  async function save(bytes) {
    const id = uid();
    const b = b64(bytes);
    if (b.length > MAX_TEXT) throw new Error('portrait-big');
    const v = Math.max(now(), stampOf(id) + 1);
    const all = fs.writeBatch(db);
    all.set(ref(id), { v, b, at: fs.serverTimestamp() });
    all.update(card(id), { ph: v });
    all.set(priv(id), { ph: v }, { merge: true });
    await all.commit();
    asked.set(id, v);
    put(id, v, bytes);
    return v;
  }
  const forget = id => { put(id, 0, null); asked.delete(id); };
  /** Retire la mienne ; ou celle d'un autre membre, pour qui modère (son document privé reste le sien : voir settle). */
  async function remove(id = uid()) {
    const all = fs.writeBatch(db);
    all.delete(ref(id));
    all.update(card(id), { ph: fs.deleteField() });
    if (id === uid()) all.set(priv(id), { ph: 0 }, { merge: true });
    await all.commit();
    forget(id);
  }
  /** Quand la fiche entière s'en va. Rien à retirer tant que ses règles manquent. */
  async function wipe(id = uid()) {
    try { await fs.deleteDoc(ref(id)); } catch (e) { if (!e || e.code !== 'permission-denied') throw e; }
    forget(id);
  }
  /**
   * Mon numéro, quand ma fiche ne dit pas la même chose que ma copie : une ancienne version a réécrit la fiche,
   * ou la modération a retiré la photo. La base tranche ; sans réponse, ma copie fait foi.
   */
  async function settle(said, kept) {
    if (!kept) return 0;
    open = true;                                    // une photo gardée : ses règles sont posées
    if (said === kept) return kept;
    const id = uid();
    try {
      const s = await fs.getDocFromServer(ref(id));
      const v = s.exists() ? Number(s.data().v) || 0 : 0;
      if (v !== kept && uid() === id) fs.setDoc(priv(id), { ph: v }, { merge: true }).catch(() => {});
      return v;
    } catch { return kept; }
  }

  function reset() {
    gen++; open = null;
    for (const k of kept.values()) if (k.url) URL.revokeObjectURL(k.url);
    kept.clear(); asked.clear();
  }
  return { url, probe, save, remove, wipe, settle, reset, open: () => open === true, shut: () => { open = false; } };
}

/* ---------- Choisir et cadrer ---------- */

/** Le fichier choisi, en image ; lève Error('img-type') si le navigateur ne sait pas le lire. */
export async function openPhoto(file) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const { imageType } = await import('./paper.js');      // le gros module des textes : seulement quand on choisit une photo
  const type = imageType(bytes);
  const at = URL.createObjectURL(type ? new Blob([bytes], { type }) : file);
  const img = new Image();
  try {
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error('img-type')); img.src = at; });
    if (!img.naturalWidth || !img.naturalHeight) throw new Error('img-type');
  } catch (e) { URL.revokeObjectURL(at); throw e; }
  return { img, close: () => URL.revokeObjectURL(at) };
}

/**
 * Le cadre rond où la photo se place : au doigt (glisser, pincer), à la molette, aux flèches, ou avec la réglette.
 * box : le cadre ; range : la réglette (1 à 4). La photo remplit toujours le cadre.
 */
export function createFrame(box, range) {
  let photo = null;
  let k = 1, x = 0.5, y = 0.5;          // l'agrandissement, et le point de la photo placé au centre du cadre (de 0 à 1)
  const fingers = new Map();
  let pinch = 0;

  const sizes = () => { const w = photo.img.naturalWidth, h = photo.img.naturalHeight, s = Math.min(w, h) / k; return { w, h, s }; };   // s : le côté du carré gardé
  function hold() {
    const { w, h, s } = sizes();
    x = Math.min(1 - s / w / 2, Math.max(s / w / 2, x));
    y = Math.min(1 - s / h / 2, Math.max(s / h / 2, y));
  }
  function draw() {
    if (!photo) return;
    hold();
    const { w, h, s } = sizes();
    const st = photo.img.style;
    st.width = `${w / s * 100}%`; st.height = `${h / s * 100}%`;
    st.left = `${50 - x * w / s * 100}%`; st.top = `${50 - y * h / s * 100}%`;
    range.value = String(k);
  }
  const zoom = n => { k = Math.min(ZOOM, Math.max(1, n)); draw(); };
  const slide = (dx, dy) => { const { w, h, s } = sizes(); const side = box.clientWidth || 1; x -= dx / side * s / w; y -= dy / side * s / h; draw(); };
  const apart = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };

  box.addEventListener('pointerdown', e => {
    if (!photo) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try { box.setPointerCapture(e.pointerId); } catch { /* le doigt est déjà parti */ }
    if (fingers.size === 2) pinch = apart();
  });
  box.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId);
    if (!f || !photo) return;
    slide((e.clientX - f.x) / fingers.size, (e.clientY - f.y) / fingers.size);
    f.x = e.clientX; f.y = e.clientY;
    if (fingers.size === 2 && pinch) { const d = apart(); zoom(k * d / pinch); pinch = d; }
  });
  // Le doigt cadre, il ne fait rien défiler : sinon le navigateur croit à un élan, et l'appui qui suit (« Enregistrer ») se perd
  box.addEventListener('touchstart', e => { if (photo) e.preventDefault(); }, { passive: false });
  const lift = e => { fingers.delete(e.pointerId); pinch = 0; };
  for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(n, lift);
  box.addEventListener('wheel', e => { if (photo) { e.preventDefault(); zoom(k * (e.deltaY < 0 ? 1.08 : 1 / 1.08)); } }, { passive: false });
  box.addEventListener('keydown', e => {
    const move = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 8], ArrowDown: [0, -8] }[e.key];
    if (!photo || !move) return;
    e.preventDefault(); slide(...move);
  });
  range.addEventListener('input', () => { if (photo) zoom(Number(range.value) || 1); });

  function clear() { if (photo) { photo.img.remove(); photo.close(); } photo = null; fingers.clear(); pinch = 0; }
  /** Une photo en hauteur montre surtout quelqu'un : on part du haut du cadre, un peu. */
  function set(p) {
    clear();
    photo = p; k = 1; x = 0.5; y = p.img.naturalHeight > p.img.naturalWidth ? 0.4 : 0.5;
    p.img.alt = ''; p.img.draggable = false;
    box.append(p.img);
    draw();
  }
  /** Ce qui est dans le cadre : un JPEG carré, assez léger pour la base. */
  async function cut() {
    const { w, h, s } = sizes();
    const side = Math.min(SIDE, Math.max(1, Math.round(s)));
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = side;
    const g = canvas.getContext('2d');
    if (!g) throw new Error('img-type');
    g.imageSmoothingQuality = 'high';
    g.fillStyle = '#fff'; g.fillRect(0, 0, side, side);
    g.drawImage(photo.img, x * w - s / 2, y * h - s / 2, s, s, 0, 0, side, side);
    for (let q = 0.86; q > 0.2; q -= 0.12) {
      const blob = await new Promise(r => { canvas.toBlob(r, 'image/jpeg', q); });
      if (blob && blob.type === 'image/jpeg' && Math.ceil(blob.size / 3) * 4 <= MAX_TEXT) return new Uint8Array(await blob.arrayBuffer());
    }
    throw new Error('img-type');
  }
  return { set, clear, cut, on: () => !!photo };
}
