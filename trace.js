/* ============================================================
   TRACE — comment un texte s'est écrit, sur une feuille à montrer
   « Ce texte est-il de vous ? » Aucun outil ne sait le dire à coup sûr. Les versions gardées pendant que l'on écrit montrent
   autre chose, qui se vérifie : des dates, et un texte qui se construit. La feuille les donne telles quelles : un fichier
   importé, un long passage arrivé d'un coup s'y voient aussi. Elle ne conclut rien.

   Module pur : il reçoit des versions et rend du HTML. write.js le charge quand on demande la feuille.
============================================================ */
import { typo } from './humour.js';

const DAY = 86400000;
/** Au-delà, une version de plus n'apprend rien : celles d'un même jour se réunissent. */
const ROWS = 40;

const longDay = (t, year) => new Date(t).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', ...(year ? { year: 'numeric' } : {}) }).replace(/ 1 /, ' 1er ');
const plainDay = (t, opts = { month: 'long', year: 'numeric' }) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', ...opts }).replace(/^1(?= |$)/, '1er');
/** « le 3 novembre 2026 », « du 3 au 12 novembre 2026 », « du 3 novembre au 4 décembre 2026 ». */
function between(from, to) {
  if (dayStart(from) === dayStart(to)) return `le ${plainDay(to)}`;
  const [a, b] = [new Date(from), new Date(to)], year = a.getFullYear() === b.getFullYear();
  return `du ${plainDay(from, !year ? undefined : a.getMonth() === b.getMonth() ? {} : { month: 'long' })} au ${plainDay(to)}`;
}
const hour = t => new Date(t).toLocaleTimeString('fr-FR', { hour: 'numeric', minute: '2-digit' }).replace(':', '\u00A0h\u00A0');
const dayStart = t => new Date(t).setHours(0, 0, 0, 0);
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : '');
const int = n => new Intl.NumberFormat('fr-FR').format(n);

/**
 * Les lignes de la feuille, de la plus ancienne à la plus récente : [{ t, w, d, note }]. d : les mots de plus ou de moins depuis la
 * ligne d'avant. versions : celles que garde texts.js ({ t, w, k, n, u }) ; now : le texte actuel ({ t, w }), ou null ;
 * say(version) : ce qu'il y a à en dire (son nom, ce qui l'a fait garder, qui l'a écrite), ou ''.
 */
export function rowsOf(versions, now, say = () => '') {
  const all = [...versions].sort((a, b) => a.t - b.t).map(v => ({ t: v.t, w: v.w, note: say(v) || '' }));
  const last = all[all.length - 1];
  if (now && now.w > 0 && (!last || now.w !== last.w)) all.push({ t: Math.max(now.t, last ? last.t : 0), w: now.w, note: '' });
  // Une version de plus, sans un mot de changé ni rien à en dire, allonge la liste sans rien montrer
  let rows = all.filter((v, i) => !i || v.note || v.w !== all[i - 1].w);
  if (rows.length > ROWS) rows = rows.filter((v, i) => v.note || !rows[i + 1] || dayStart(rows[i + 1].t) !== dayStart(v.t));
  return rows.map((v, i) => ({ ...v, d: v.w - (i ? rows[i - 1].w : 0) }));
}

/** La courbe des mots au fil des jours : une ligne, ses points, le premier jour, le dernier, et le nombre de mots à la fin. */
export function curveOf(rows) {
  if (rows.length < 3) return '';
  const W = 700, H = 150, left = 4, right = 78, top = 14, foot = 24;
  const from = rows[0].t, to = rows[rows.length - 1].t, most = Math.max(...rows.map(r => r.w), 1);
  const x = t => Math.round((left + (to > from ? (t - from) / (to - from) : 0) * (W - left - right)) * 10) / 10;
  const y = w => Math.round((top + (1 - w / most) * (H - top - foot)) * 10) / 10;
  const end = rows[rows.length - 1], base = y(0);
  const line = rows.map((r, i) => `${i ? 'L' : 'M'}${x(r.t)} ${y(r.w)}`).join('');
  const shown = t => (to - from < 2 * DAY ? hour(t) : new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }));
  return `<svg class="pr-curve" viewBox="0 0 ${W} ${H}" role="img" aria-label="Le nombre de mots, de ${int(rows[0].w)} à ${int(end.w)}">
    <path d="${line}L${x(to)} ${base}L${x(from)} ${base}Z" fill="#eee"/><path d="M${left} ${base}H${W - right}" stroke="#999" stroke-width="1"/>
    <path d="${line}" fill="none" stroke="#111" stroke-width="2" stroke-linejoin="round"/>
    ${rows.map(r => `<circle cx="${x(r.t)}" cy="${y(r.w)}" r="3" fill="#111" stroke="#fff" stroke-width="1"/>`).join('')}
    <text x="${x(to) + 9}" y="${y(end.w) + 4}">${int(end.w)} mots</text>
    <text x="${left}" y="${H - 6}">${shown(from)}</text><text x="${x(to)}" y="${H - 6}" text-anchor="end">${shown(to)}</text>
  </svg>`;
}

/**
 * La feuille. d : { title (la partie), work (l'écrit entier), name (qui signe), rows (voir rowsOf), kept (versions gardées), days
 * (journées où le suivi a compté des pages de ce texte, 0 si on ne sait pas), team, today } ; esc : ce qui protège un texte dans la page.
 */
export function sheetOf(d, esc) {
  const text = s => esc(typo(s));
  const { rows } = d;
  const from = rows[0], end = rows[rows.length - 1];
  const sign = n => (n > 0 ? `+\u00A0${int(n)}` : n < 0 ? `\u2212\u00A0${int(-n)}` : '=');
  const years = new Date(from.t).getFullYear() !== new Date(end.t).getFullYear();       // l'année est déjà en tête : on ne la redit que s'il y en a deux
  let day = 0;
  const row = r => {
    const first = dayStart(r.t) !== day;
    day = dayStart(r.t);
    return `<tr${first ? '' : ' class="is-same"'}><th scope="row">${first ? cap(longDay(r.t, years)) : ''}</th><td>${hour(r.t)}</td><td>${int(r.w)} mots</td><td>${sign(r.d)}</td><td class="pr-note">${text(r.note)}</td></tr>`;
  };
  return `
  ${d.name ? `<p class="pr-who">${text(d.name)}</p>` : ''}
  <h1>Comment ce texte s'est écrit</h1>
  <p class="pr-at">${text(`« ${d.title} »${d.work ? `, dans « ${d.work} »` : ''}. Page faite le ${plainDay(d.today)}.`)}</p>
  <p class="pr-count">${text(`${int(end.w)} mots, ${d.kept} versions gardées ${between(from.t, end.t)}`)}</p>
  ${d.days > 1 ? `<p>${text(`${d.team ? 'Le' : 'Mon'} suivi compte ${d.days} journées d'écriture sur ce texte.`)}</p>` : ''}
  ${curveOf(rows)}
  <table class="pr-table pr-trace"><thead><tr><th scope="col">Jour</th><td>Heure</td><td>Longueur</td><td>Depuis la ligne d'avant</td><td></td></tr></thead><tbody>${rows.map(row).join('')}</tbody></table>
  <p class="pr-foot">${text(`Le Journal de Bord garde une version à chaque enregistrement et toutes les dix minutes d'écriture, puis une par jour pendant deux semaines, et une par semaine ensuite : un jour absent d'ici n'est pas un jour sans écrire. Chaque version se rouvre dans l'éditeur, avec son texte entier. lejournaldebord.org`)}</p>`;
}
