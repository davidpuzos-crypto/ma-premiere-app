/* ============================================================
   LES FEUILLES A4 À L'ÉCRAN — la partie « pages » de l'éditeur (write.js)

   Le texte s'écrit sur de vraies feuilles : 21 × 29,7 cm, leurs marges, leur numéro, un blanc entre deux. Où s'ouvre
   chaque page, paper.measure le dit (c'est le calcul du compteur) ; ici, on l'applique sans rien ajouter au texte :
   - devant lui, deux flotteurs par page. Le premier, sans largeur, a la hauteur de ce qui tient sur la page ; le
     second, de toute la largeur, va de là jusqu'en haut de la page suivante. Une ligne ne peut pas se poser sur lui :
     elle passe dessous. C'est donc le navigateur qui tourne les pages, jusque pendant la frappe ;
   - un tableau fait bloc et ne se coupe pas ainsi : la première rangée de la page suivante descend grâce à sa marge
     intérieure, et un cache redessine par-dessus le bas d'une feuille et le haut de l'autre.

   Sur un écran étroit, la feuille est réduite d'un bloc : les lignes restent exactement les mêmes. Trop petite pour
   qu'on y écrive (un téléphone), elle se regarde, et l'on écrit au fil de l'écran, avec un repère à chaque page.

   Tout se compte ici en pixels de la feuille à sa taille réelle.
============================================================ */

import { fontStack } from './paper.js';

const PX = 4 / 3;          // pixels dans un point
const GAP = 24;            // blanc entre deux feuilles
const FOOT = 44;           // bas de feuille gardé pour le numéro quand le contenu mord sur la marge
const CUT = 3;             // une ligne change de page un peu sous son bord : un arrondi ne la retient pas
const NO_AT = 35.4;        // le numéro, à 1,25 cm du bas (en points), comme dans le fichier exporté
const SMALL = 0.7;         // à une échelle plus petite, on n'écrit plus sur la feuille elle-même

/** env : $ (identifiant → élément), view() → l'éditeur, sheet() → les mesures de la feuille (paper.sheetOf). */
export function createLeaves({ $, view, sheet }) {
  let k = 1;               // échelle de la feuille à l'écran
  let small = false;
  let paged = true;        // les feuilles A4 ; sinon, le texte au fil de l'écran
  let drawn = '';          // ce qui est dessiné : rien à refaire tant que rien n'a bougé

  /** Les blocs du texte à l'écran, dans l'ordre de paper.flat() : un tableau ou une image compte pour un, avec ce qu'il contient. */
  const blocks = () => [...view().dom.querySelectorAll('p, h2, h3, h4, hr.wr-scene, div.wr-pb, div.wr-table, figure.wr-fig')].filter(el => !el.parentElement.closest('.wr-table'));
  const isTable = el => el.classList.contains('wr-table');

  /** Le haut de chaque ligne d'un paragraphe, à l'écran. */
  function lineTops(el) {
    const r = document.createRange();
    r.selectNodeContents(el);
    const tops = [];
    for (const rect of r.getClientRects()) {
      if (rect.height < 4) continue;
      if (!tops.length || Math.abs(rect.top - tops[tops.length - 1]) > rect.height * 0.5) tops.push(rect.top);
    }
    return tops.sort((a, b) => a - b);
  }

  /**
   * Là où une page s'ouvre : { y }, ou dans un tableau { y, el, row, again, head } (la rangée ; sa ligne de titre à
   * répéter, et sa hauteur). y(px) ramène une hauteur d'écran à celle de la feuille.
   */
  function cutAt(els, [bi, li, n], y) {
    let el = els[bi];
    if (!el) return null;
    if (li > 0 && li < n && isTable(el)) {
      const rows = el.querySelectorAll('tr');
      if (rows[li]) {
        const again = [...rows[0].cells].every(c => c.tagName === 'TH') ? rows[0] : null;
        return { y: y(rows[li].getBoundingClientRect().top), el, row: li, again, head: again ? again.getBoundingClientRect().height / k : 0 };
      }
    } else if (li > 0 && li < n && el.tagName !== 'FIGURE') {
      const tops = lineTops(el);
      // Autant de lignes que prévu : c'est la bonne. Sinon (vue étroite, police de remplacement), la même proportion
      const j = tops.length === n ? li : Math.max(1, Math.min(tops.length - 1, Math.round((li / n) * tops.length)));
      if (tops.length > 1) return { y: y(el.getBoundingClientRect().top + tops[j] - tops[0]) };
    }
    if (n > 0 && li >= n) el = els[bi + 1];            // après ce bloc (un saut de page) : au bloc suivant
    return el ? { y: y((isTable(el) ? el.firstElementChild : el).getBoundingClientRect().top) } : null;
  }

  /** La feuille prend la place qu'elle a. flow : sur un petit écran, le texte au fil de l'écran plutôt que la page. */
  function fit(flow = false) {
    const room = $('wrStage').clientWidth;
    if (!room) return;
    const S = sheet();
    const { w, mt, mr, mb, ml } = S.page;
    let z = Math.min(1, room / (w * PX));
    if (z > 0.985) z = 1;                                  // pour quelques pixels, elle déborde un peu de chaque côté plutôt que de se réduire
    small = z < SMALL;
    paged = !(small && flow);
    k = paged ? z : 1;
    $('wr').classList.toggle('small', small);
    $('wr').classList.toggle('paged', paged);
    const st = $('wrSheet').style;
    st.transform = k < 1 ? `scale(${k})` : '';
    st.marginLeft = paged && k === 1 && room < w * PX ? `${(room - w * PX) / 2}px` : '';
    for (const [name, v] of Object.entries({ w, mt, mr, mb, ml, note: S.note.z })) st.setProperty(`--wr-${name}`, `${(v * PX).toFixed(2)}px`);
    st.setProperty('--wr-font', fontStack(S.font));          // les notes et les numéros de page suivent la police du texte
    drawn = '';
  }

  /** Dessine les pages d'après la mesure m (paper.measure). notes : le texte de chaque note, prêt à afficher. again : même si rien ne semble avoir bougé. */
  function draw(m, notes, again = false) {
    if (again) drawn = '';
    if (!m || !view() || !$('wrStage').clientWidth) return;
    const key = () => [paged, k, m.breaks.join(), notes.join('\n'), view().dom.offsetWidth, view().dom.offsetHeight].join('|');
    if (key() === drawn) return;
    if (paged) drawSheets(m, notes); else drawMarks(m, notes);
    drawn = key();
  }

  /* ---------- au fil de l'écran ---------- */
  function drawMarks(m, notes) {
    for (const id of ['wrLeaves', 'wrTurns']) put(id, '');
    rowCss('');
    $('wrSheet').style.height = $('wrStage').style.height = '';
    put('wrNotes', notes.length ? `<p class="wr-notes-h">Notes de bas de page</p><ol>${notes.map(noteItem).join('')}</ol>` : '');
    const els = blocks();
    const zero = $('wrSheet').getBoundingClientRect().top;
    put('wrTops', m.breaks.map((b, i) => {
      const c = cutAt(els, b, px => px - zero);
      return c ? `<div class="wr-mark" style="top:${Math.round(c.y - 1)}px"><span>page ${i + 2}</span></div>` : '';
    }).join(''));
  }

  /* ---------- sur les feuilles ---------- */
  function drawSheets(m, notes) {
    const S = sheet();
    const [H, mt, mr, mb, ml] = [S.page.h, S.page.mt, S.page.mr, S.page.mb, S.page.ml].map(v => v * PX);
    const text = view().dom;

    // 1. Le texte d'un seul tenant, sans ses pages : où tombe chacune ? (La feuille garde sa hauteur : l'écran ne bouge pas.)
    $('wr').classList.add('laying');
    const zero = $('wrDoc').getBoundingClientRect().top;
    const y = px => (px - zero) / k;
    const els = blocks();
    const cuts = [];
    m.breaks.forEach((b, i) => {
      const c = cutAt(els, b, y);
      // Une rangée plus haute qu'une page y revient deux fois : elle garde une seule feuille, plus longue
      if (c && c.y > (cuts.length ? cuts[cuts.length - 1].y : 0) + 1) cuts.push({ ...c, no: i + 2 });
    });
    const end = y(els[els.length - 1].getBoundingClientRect().bottom);
    const calls = notes.length ? [...text.querySelectorAll('.wr-fnref')].map(el => { const r = el.getBoundingClientRect(); return y((r.top + r.bottom) / 2); }) : [];
    $('wr').classList.remove('laying');

    // 2. Chaque note au bas de la page où elle est appelée
    const byPage = [];
    calls.forEach((at, i) => { const p = cuts.filter(c => c.y < at).length; (byPage[p] = byPage[p] || []).push(i); });
    put('wrNotes', byPage.map((list, p) => `<ol class="wr-pn" data-p="${p}">${list.map(i => noteItem(notes[i], i)).join('')}</ol>`).join(''));
    const boxes = [];
    for (const el of $('wrNotes').children) boxes[el.dataset.p] = { el, h: el.offsetHeight };

    // 3. Les feuilles, de haut en bas
    const leaves = [];
    const turns = [];
    const over = [];                     // par-dessus le texte : les caches des tableaux, puis les numéros de page
    const nos = [];
    const rows = [];
    const room = H - mt - mb;
    const slack = S.body.z * PX * S.body.lv * 0.6;       // la dernière ligne peut mordre un peu sur la marge, comme dans Word
    for (const t of text.querySelectorAll('.wr-table[data-t]')) t.removeAttribute('data-t');
    let top = 0;                         // haut de la feuille
    let from = 0;                        // où commence son contenu, dans le texte d'un seul tenant
    let head = 0;                        // la ligne de titre d'un tableau, répétée en haut de la feuille
    let run = 0;                         // hauteur libre depuis le dernier flotteur (le tableau qui la traverse n'en veut pas)
    for (let i = 0; i <= cuts.length; i++) {
      const c = cuts[i];
      const note = boxes[i] ? boxes[i].h : 0;
      const fill = head + (c ? c.y : end) - from;
      // Plus de contenu que prévu : la feuille s'allonge, rien ne se chevauche
      const h = Math.max(H, mt + fill + note + Math.min(mb, FOOT));
      const next = top + h + GAP;
      leaves.push(`<div class="wr-leaf" style="top:${top.toFixed(1)}px;height:${h.toFixed(1)}px"></div>`);
      nos.push(`<span class="wr-no" style="top:${(top + h - NO_AT * PX - 9).toFixed(1)}px">${i ? cuts[i - 1].no : 1}</span>`);
      if (note) boxes[i].el.style.top = `${(top + h - mb - note).toFixed(1)}px`;
      if (c && c.row) {
        const a = top + mt + fill;             // la rangée est ici…
        const b = next + mt + c.head;          // … et doit être là
        const t = els.indexOf(c.el);
        c.el.dataset.t = t;
        rows.push(`#wr.paged:not(.laying) #wrEditor .wr-table[data-t="${t}"] tr:nth-child(${c.row + 1}) > *{padding-top:${(b - a + S.table.py * PX).toFixed(1)}px}`);
        const side = `left:${ml - 3}px;right:${mr - 3}px`;
        over.push(`<i class="wr-cov" style="${side};top:${a + 1}px;height:${top + h - a - 2}px"></i>`,
          `<i class="wr-cov gap" style="${side};top:${top + h - 1}px;height:${GAP + 2}px"></i>`,
          `<i class="wr-cov" style="${side};top:${next + 1}px;height:${b - next - 1}px"></i>`,
          c.again ? `<div class="wr-doc wr-again" style="left:${ml}px;right:${mr}px;top:${next + mt}px"><table>${c.el.querySelector('colgroup').outerHTML}<tbody>${c.again.outerHTML}</tbody></table></div>`
            : `<i class="wr-cov-l" style="left:${ml}px;right:${mr}px;top:${b - 0.5}px"></i>`);
        run += next - top;
        head = c.head;
      } else {
        const keep = c ? fill + CUT : Math.max(room + slack - note, fill + CUT);
        turns.push(`<i style="height:${(run + keep).toFixed(1)}px"></i><b style="height:${(next - top - keep).toFixed(1)}px"></b>`);
        run = 0;
        head = 0;
      }
      if (c) { from = c.y; top = next; } else top += h;
    }
    rowCss(rows.join('\n'));
    put('wrTurns', turns.join(''));
    put('wrLeaves', leaves.join(''));
    put('wrTops', over.join('') + nos.join(''));
    $('wrSheet').style.height = `${top.toFixed(1)}px`;
    $('wrStage').style.height = `${(top * k).toFixed(1)}px`;
  }

  /* ---------- écrire à l'écran, seulement ce qui change ---------- */
  const was = {};
  function put(id, html) {
    const el = $(id);
    if (was[id] === html && el.innerHTML) return;
    was[id] = html;
    el.innerHTML = html;
    if (id === 'wrNotes') el.classList.toggle('hidden', !html);
  }
  function rowCss(css) {
    let st = $('wrRowCss');
    if (!st) { st = document.createElement('style'); st.id = 'wrRowCss'; document.head.appendChild(st); }
    if (st.textContent !== css) st.textContent = css;
  }
  const noteItem = (html, i) => `<li value="${i + 1}"><button type="button" class="link-btn" data-n="${i + 1}" onclick="writeDo('note', ${i})">${html || '<em>Note vide</em>'}</button></li>`;

  /** La position du texte la plus proche de ce point de l'écran : dans une marge, entre deux feuilles, sous la fin du texte. */
  function posNear(px, py) {
    const v = view();
    const box = v.dom.getBoundingClientRect();
    if (py >= box.bottom) return v.state.doc.content.size;
    const at = v.posAtCoords({ left: Math.max(box.left + 2, Math.min(box.right - 2, px)), top: Math.max(box.top + 2, py) });
    return at ? at.pos : v.state.doc.content.size;
  }

  return {
    fit, draw, posNear,
    /** L'écran est trop étroit pour qu'on écrive sur la feuille. */
    get small() { return small; },
    get paged() { return paged; },
    destroy() { const st = $('wrRowCss'); if (st) st.remove(); },
  };
}
