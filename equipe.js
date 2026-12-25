/* ============================================================
   ÉQUIPE — les écrans d'un écrit de groupe

   Un écrit de groupe s'ouvre sur le même tableau de bord qu'un projet à soi : le plan, les pages, la date. Ce module n'ajoute que ce
   qui n'existe qu'à plusieurs : créer le groupe, l'inviter, se répartir les parties, voir qui en est, partir.
   Les calculs sont dans groupes.js, la base dans commun.js, le chemin de l'une à l'écran dans partage.js.
============================================================ */
import * as G from './groupes.js';

/** Ce qu'on dit quand un geste qui a besoin du réseau n'a pas pu se faire. */
const TROUBLE = {
  offline: 'Il faut une connexion. Vérifiez le réseau et réessayez.',
  signin: 'Reconnectez-vous, puis réessayez.',
  closed: 'Ce lien ne marche plus. Demandez le nouveau à la personne qui vous l\'a envoyé.',
  full: `Ce groupe est complet\u00A0: ${G.MAX_MEMBERS} personnes.`,
  gone: 'Ce groupe n\'existe plus.',
};
const sayTrouble = e => TROUBLE[e && e.why] || 'Cela n\'a pas marché. Réessayez dans un instant.';

/**
 * ctx, donné par app.js :
 *   commun, partage             la base, et ce que chaque appareil en sait
 *   today()                     aujourd'hui
 *   stateOf(id)                 l'état d'un groupe, qu'il soit ouvert ou non
 *   current()                   l'identifiant du groupe ouvert, ou ''
 *   store(état)                 en fait un projet à soi, rangé dans le compte ; renvoie son identifiant, ou '' si le compte est plein
 *   open(id), settle()          ouvrir un projet ; enregistrer ce qui attend
 *   ui                          esc, fmt1, typo, icon, toast, openModal, closeModal
 */
export function createEquipe(ctx) {
  const { commun, partage } = ctx;
  const { esc, typo, toast, openModal, closeModal } = ctx.ui;
  const $ = id => document.getElementById(id);
  const box = $('eqModal');
  let page = null;               // la fenêtre affichée : { html(), act(nom, élément) }
  let leaving = '';              // le groupe que l'on quitte d'ici : on ne s'annonce pas son propre départ

  const isOpen = () => !box.classList.contains('hidden');
  function draw() {
    const { title, html } = page.html();
    $('eqTitle').textContent = typo(title);
    $('eqBody').innerHTML = typo(html);
  }
  function show(p) { page = p; draw(); if (!isOpen()) openModal('eqModal'); }
  function close() { closeModal('eqModal'); }
  box.addEventListener('modal-close', () => { page = null; $('eqBody').innerHTML = ''; });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-eq]');
    if (!b || !page || b.disabled) return;
    if (b.dataset.eq === 'close') close(); else page.act(b.dataset.eq, b);
  });
  /** Un geste qui attend une réponse : le bouton se grise ; ce qui n'a pas marché se dit, et rien n'est changé. */
  async function wait(b, fn) {
    const all = [...box.querySelectorAll('button')];
    all.forEach(x => { x.disabled = true; });
    if (b) b.classList.add('loading');
    try { return await fn(); } catch (e) {
      if (!e.why || e.why === 'error') console.error('Groupe :', e);
      toast(sayTrouble(e), 'warn', { duration: 7000 });
      return null;
    } finally {
      all.forEach(x => { x.disabled = false; });
      if (b) b.classList.remove('loading');
    }
  }
  const nameOf = s => s.documentTitle || 'Notre travail';
  const quoted = s => `«\u00A0${nameOf(s)}\u00A0»`;

  /* ---- Partir ---- */
  function quit(id) {
    const s = ctx.stateOf(id);
    if (!s) return;
    const last = Object.keys(s.group.here).length <= 1;
    show({
      html: () => ({
        title: `Quitter ${quoted(s)} ?`,
        html: `<p>${last
          ? 'Vous avez le dernier compte de ce groupe. En partant, vous effacez son plan pour tout le monde, y compris pour les personnes qui le lisent par le lien.'
          : 'Vos parties redeviennent à prendre et votre prénom s\'efface. Les pages déjà comptées restent au groupe.'}</p>
          <label class="check-row"><input type="checkbox" id="eqKeep" checked /> <span>Garder une copie du plan dans mes projets</span></label>
          <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="close">Rester</button>
            <button type="button" class="btn btn-danger" data-eq="go">${last ? 'Tout effacer' : 'Quitter'}</button></div>`,
      }),
      async act(what, b) {
        if (what !== 'go') return;
        const keep = $('eqKeep').checked;
        const open = ctx.current() === id;
        if (open) ctx.settle();
        const mine = keep ? G.soloOf(ctx.stateOf(id)) : null;
        leaving = id;
        const done = await wait(b, () => commun.leave(id, partage.me(id)));
        if (!done) { leaving = ''; return; }
        close();
        const at = mine ? ctx.store(mine) : '';
        if (at && open) ctx.open(at);
        const said = done === 'erased' ? `${quoted(s)} est effacé.` : `Vous avez quitté ${quoted(s)}.`;
        toast(at ? `${said} Une copie du plan est dans vos projets.` : said, '', at && !open ? { action: { label: 'L\'ouvrir', fn: () => ctx.open(at) }, duration: 9000 } : { duration: 7000 });
        setTimeout(() => { leaving = ''; }, 4000);
      },
    });
  }

  /** On ne lit plus un groupe. flat : la dernière copie qu'on en ait, ou null. */
  function lost(id, why, flat) {
    if (why === 'left') { if (leaving !== id) toast('Vous avez quitté ce groupe sur un autre appareil.', ''); return; }
    if (why === 'denied' || why === 'offline' || !flat) {
      if (id === ctx.current()) toast('Le groupe ne répond pas pour le moment. Voici votre dernière copie.', 'warn', { duration: 9000, action: { label: 'Réessayer', fn: () => partage.start() } });
      return;
    }
    if (leaving === id) return;
    const s = ctx.read(flat);
    show({
      html: () => ({
        title: why === 'removed' ? 'Votre place a été libérée' : `${quoted(s)} n'existe plus`,
        html: `<p>${why === 'removed' ? `Vous n'êtes plus dans ${quoted(s)}. Pour y revenir, rouvrez le lien du groupe.` : 'Le dernier compte de ce groupe est parti, et son plan s\'est effacé avec lui.'} Cet appareil en a gardé une copie.</p>
          <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="close">Ne pas la garder</button>
            <button type="button" class="btn btn-primary" data-eq="keep">La garder dans mes projets</button></div>`,
      }),
      act(what) {
        if (what !== 'keep') return;
        const at = ctx.store(G.soloOf(s));
        close();
        if (at) toast('La copie est dans vos projets.', 'success', { action: { label: 'L\'ouvrir', fn: () => ctx.open(at) }, duration: 9000 });
      },
    });
  }

  /** La base n'a pas voulu d'un changement. */
  function refused(why) {
    if (why === 'newer') toast('Ce groupe utilise une version plus récente du Journal. Rechargez la page pour continuer.', 'warn', { hold: true, key: 'eq', action: { label: 'Recharger', fn: () => location.reload() } });
    else if (why === 'gone') return;                            // partage.js l'apprend aussi, et le dit (lost)
    else toast('Votre dernier changement n\'a pas pu entrer dans le groupe. Vérifiez vos pages, et notez-les à nouveau s\'il en manque.', 'warn', { key: 'eq', duration: 10000 });
  }

  /** Une fenêtre du groupe est ouverte, et l'on n'y tape rien : ce que font les autres peut s'y afficher. */
  const idle = () => isOpen() && !!page && !!page.live && !box.querySelector('input:focus, textarea:focus, select:focus');
  function render() { if (idle()) draw(); }

  return { quit, lost, refused, idle, render, esc };
}
