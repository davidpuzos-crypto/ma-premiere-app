/* ============================================================
   L'ÉCRAN QUI RESTE — la partie visible de la page quand le clavier du téléphone est ouvert

   Sur un téléphone, le clavier recouvre le bas de la page sans la redimensionner, et iOS la fait glisser pour montrer
   l'endroit où l'on écrit. Ce qui est posé en bas (barre d'outils, boutons d'une fenêtre) disparaît alors dessous.
   Ici, on lit la partie vraiment visible (visualViewport) et on la donne aux feuilles de style :
     --vv-h    sa hauteur
     --vv-top  de combien elle a glissé
     --kb      ce que le clavier recouvre
   et la classe « kb » sur <html> tant que le clavier est ouvert.

   Dans une fenêtre, le champ que l'on vient de toucher est ramené en vue : elle rétrécit quand le clavier s'ouvre.
   Dans la page, un petit formulaire (form, ou data-form) se montre jusqu'à son bouton (submit, ou data-go) : on valide
   sans avoir à refermer le clavier. La page s'allonge d'autant (--kb-room), pour que ce soit possible même tout en bas.

   L'éditeur s'en sert pour tenir tout entier dans cette place (write.css) : seul le texte y défile, ses barres ne
   bougent pas. Une barre que l'on replacerait à chaque défilement tremblerait sur iPhone.
============================================================ */

const root = document.documentElement;
const BOARD = 150;            // moins que cela, c'est la barre d'adresse qui va et vient, pas un clavier
const watchers = new Set();
let tall = 0;                 // la plus grande hauteur vue pour cette largeur : l'écran sans clavier
let wide = 0;
let last = '';
let state = { h: 0, top: 0, kb: 0 };

const typing = () => {
  const a = document.activeElement;
  return !!a && (a.isContentEditable || a.localName === 'textarea' || (a.localName === 'input' && !/^(button|checkbox|radio|file|submit|range|color)$/.test(a.type)));
};

function read() {
  const vv = window.visualViewport;
  const all = Math.max(window.innerHeight, root.clientHeight);
  if (window.innerWidth !== wide) { wide = window.innerWidth; tall = 0; }
  tall = Math.max(tall, all);
  // Page agrandie aux doigts : on n'y touche pas. En dessous, c'est l'iPhone qui a grossi la page de lui-même sur un
  // petit champ, et la barre d'outils doit continuer de suivre le clavier.
  if (!vv || vv.scale > 1.3) return { h: all, top: 0, kb: 0 };
  const h = Math.round(vv.height);
  const kb = tall - h > BOARD && typing() && window.matchMedia('(pointer: coarse)').matches ? Math.round(tall - h) : 0;
  // Clavier fermé, rien n'a glissé : certaines versions d'iOS oublient de le dire
  return { h, top: kb ? Math.max(0, Math.round(vv.offsetTop)) : 0, kb };
}

/** Dans la page : le champ et le bouton qui le valide se voient ensemble ; s'il manque de la place, le champ d'abord, avec son intitulé. */
function keepForm(a) {
  const box = a.closest('form, [data-form]');
  const go = box && box.querySelector('[type="submit"], [data-go]');
  if (!go) return;
  const [field, button] = [a, go].map(e => e.getBoundingClientRect());
  const by = Math.min(button.bottom + 14 - state.top - state.h, field.top - 40 - state.top);
  if (by > 0) window.scrollBy(0, by);
}

/** Le clavier est là, la fenêtre a rétréci : le champ où l'on écrit a pu passer sous ses boutons, ou plus bas qu'elle.
    À rappeler quand une ligne vient de s'ajouter au formulaire (une erreur). */
export function keepField() {
  const a = document.activeElement;
  if (!state.kb || !typing()) return;
  if (!a.closest('.modal')) { keepForm(a); return; }
  const r = a.getBoundingClientRect();
  if (r.height > state.h / 2) return;                                   // un grand champ se défile lui-même
  const seen = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (seen !== a && !a.contains(seen)) a.scrollIntoView({ block: 'center' });
}

function sync() {
  const s = read();
  const key = [s.h, s.top, s.kb].join();
  if (key === last) return;
  last = key;
  const was = state;
  state = s;
  root.style.setProperty('--vv-h', `${s.h}px`);
  root.style.setProperty('--vv-top', `${s.top}px`);
  root.style.setProperty('--kb', `${Math.max(0, Math.max(window.innerHeight, root.clientHeight) - s.h - s.top)}px`);
  root.style.setProperty('--kb-room', `${s.kb}px`);
  root.classList.toggle('kb', s.kb > 0);
  for (const fn of watchers) fn(s, was);
  if (s.kb && (!was.kb || s.h < was.h - 40)) requestAnimationFrame(() => requestAnimationFrame(keepField));
}

/** À lancer une fois, au démarrage. */
export function watchScreen() {
  if (last) return;
  sync();
  let due = 0;
  const soon = () => { cancelAnimationFrame(due); due = requestAnimationFrame(sync); };
  if (window.visualViewport) for (const type of ['resize', 'scroll']) window.visualViewport.addEventListener(type, soon);
  window.addEventListener('resize', soon);
  // Le clavier s'ouvre et se ferme un peu après le champ
  for (const type of ['focusin', 'focusout']) document.addEventListener(type, () => { soon(); setTimeout(() => { soon(); if (type === 'focusin') keepField(); }, 350); });
}

/** fn(maintenant, avant) à chaque changement ; renvoie de quoi ne plus être prévenu. */
export function onScreen(fn) {
  watchers.add(fn);
  return () => watchers.delete(fn);
}

export const screenNow = () => state;
