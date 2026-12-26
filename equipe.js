/* ============================================================
   ÉQUIPE — les écrans d'un écrit de groupe

   Un écrit de groupe s'ouvre sur le même tableau de bord qu'un projet à soi : le plan, les pages, la date. Ce module n'ajoute que ce
   qui n'existe qu'à plusieurs : créer le groupe, l'inviter, se répartir les parties, voir qui en est, partir.
   Les calculs sont dans groupes.js, la base dans commun.js, le chemin de l'une à l'écran dans partage.js.

   Tout se passe dans une seule fenêtre, #eqModal. Un écran y est un objet :
     html()            { title, html, step } : ce qu'il montre
     fill()            remplit les champs, une fois dessinés (ce qu'on a tapé ne passe pas par les espaces insécables)
     act(quoi, bouton) un bouton data-eq a été touché ; 'go' : le formulaire est validé
     typed(champ)      un champ a changé
     back()            l'écran d'avant, pour « Retour »
     closed()          la fenêtre vient de se fermer sur cet écran
============================================================ */
import * as G from './groupes.js';
import { diffDays, isDayKey, frDate } from './core.js';
import { loneLink } from './links.js';
import { sayOf } from './humour.js';

/** Ce qu'on dit quand un geste qui a besoin du réseau n'a pas pu se faire. */
const TROUBLE = {
  offline: 'Il faut une connexion. Vérifiez le réseau et réessayez.',
  signin: 'Reconnectez-vous, puis réessayez.',
  closed: 'Ce lien ne marche plus. Demandez le nouveau à la personne qui vous l\'a envoyé.',
  full: `Ce groupe est complet\u00A0: ${G.MAX_MEMBERS} personnes.`,
  gone: 'Ce groupe n\'existe plus.',
  alone: 'Vous avez le seul compte de ce groupe.',
  taken: 'Ce prénom vient d\'être pris par un autre compte. Choisissez-en un autre, ou demandez au groupe de libérer la place.',
  name: 'Votre prénom est ce que le groupe verra.',
  twin: 'Ce prénom est déjà dans le groupe. Si vous êtes une autre personne, ajoutez une lettre\u00A0: Hugo M.',
  unsent: 'Ce que vous avez écrit n\'est pas encore arrivé dans le groupe. Attendez un instant, puis réessayez.',
};
const unsent = () => Object.assign(new Error('Des textes attendent'), { why: 'unsent' });
const OLD = 30;                  // un brouillon, une invitation reçue : gardés trente jours sur l'appareil
const sayTrouble = e => TROUBLE[e && e.why] || 'Cela n\'a pas marché. Réessayez dans un instant.';

/**
 * ctx, donné par app.js :
 *   commun, partage             la base, et ce que chaque appareil en sait
 *   today()                     aujourd'hui
 *   account()                   l'identifiant du compte, '' sans compte
 *   firstName()                 le prénom, si le compte le donne
 *   newId()                     un identifiant pour une partie, une tâche
 *   type()                      ce que la personne a dit écrire, ou ''
 *   words(type)                 les mots de ce type d'écrit
 *   mine(id)                    le projet à soi qui est ouvert, s'il a un plan, ou celui-là : { id, s }, ou null
 *   readPlan(texte, type)       un plan collé, ligne par ligne : des chapitres, avec leurs pages ; isText(texte) : c'est le document, pas son plan
 *   linkHost(lien)              le site où il est : « Google Docs », « Overleaf »…
 *   get(clé), set(clé, texte)   ce que garde l'appareil
 *   stateOf(id)                 l'état d'un groupe, qu'il soit ouvert ou non
 *   current()                   l'identifiant du groupe ouvert, ou ''
 *   room(état)                  le compte a-t-il la place d'en garder une copie ?
 *   wrote(état)                 ce groupe a-t-il écrit ses textes dans le Journal ? copy(état, sûr) : la copie pour moi, avec eux (sûr : les tout derniers mots, ou une erreur)
 *   texts(état, parties, sûr)   l'inverse : les textes d'un projet à soi pour un groupe qui en naît, ou null s'il n'y en a pas ; give(id, place, textes) les lui donne
 *   sent(id)                    ce que j'y ai écrit est-il arrivé dans le groupe ? (promesse) : ce qui attendait part d'abord
 *   store(état)                 en fait un projet à soi, rangé dans le compte avec ses textes ; renvoie son identifiant, ou '' si le compte est plein
 *   forget(id)                  retire de cet appareil la copie des textes de ce groupe
 *   open(id), settle()          ouvrir un projet (promesse) ; enregistrer ce qui attend
 *   change(fn, dit, options)    un changement du groupe ouvert : enregistré, dessiné, avec « Annuler » si l'on en dit quelque chose
 *   edit(id)                    « Modifier mon plan », sur cette partie
 *   seePlan()                   le plan, d'où que l'on soit
 *   log(jour)                   « Noter mes pages », ce jour-là
 *   remind(événement)           { url, save() } : pour Google Agenda, et le fichier d'un autre agenda
 *   ui                          esc, fmt1, typo, icon, toast, openModal, closeModal
 */
export function createEquipe(ctx) {
  const { commun, partage } = ctx;
  const { esc, fmt1, typo, icon, toast, openModal, closeModal } = ctx.ui;
  const $ = id => document.getElementById(id);
  const box = $('eqModal');
  let page = null;               // l'écran affiché
  let leaving = '';              // le groupe que l'on quitte d'ici : on ne s'annonce pas son propre départ
  const asking = new Set();      // des groupes qu'on ne lit plus, et dont on demande quoi faire de la copie : leurs textes restent sur l'appareil

  const isOpen = () => !box.classList.contains('hidden');
  function draw() {
    const { title, html, step = '' } = page.html();
    $('eqStep').textContent = step;
    $('eqStep').classList.toggle('hidden', !step);
    $('eqTitle').textContent = typo(title);
    $('eqBody').innerHTML = typo(html);
    if (page.fill) page.fill();
    $('eqBody').querySelectorAll('textarea').forEach(grow);
  }
  /** L'écran change dans la même fenêtre : il se lit depuis le haut. */
  function show(p) {
    page = p;
    draw();
    if (!isOpen()) { openModal('eqModal'); return; }
    const w = box.querySelector('.modal');
    w.scrollTop = 0;
    w.focus({ preventScroll: true });
  }
  function close() { closeModal('eqModal'); }
  /** On redessine sans perdre le bouton qu'on vient de toucher. */
  function redraw() {
    const a = document.activeElement;
    const { eq, v } = (box.contains(a) && a.dataset) || {};
    draw();
    const to = eq && box.querySelector(`[data-eq="${eq}"]${v ? `[data-v="${v}"]` : ''}`);
    if (to) to.focus({ preventScroll: true });
  }
  /** « Retour », sur un téléphone : l'écran d'avant plutôt que tout fermer. Renvoie faux s'il n'y en a pas. */
  function back() {
    if (!isOpen() || !page || !page.back) return false;
    page.back();
    return true;
  }
  /** Une ligne de texte prend la hauteur de ce qu'on y écrit. */
  const grow = el => { el.style.height = 'auto'; el.style.height = `${el.scrollHeight + 2}px`; };
  const err = (text, field) => {
    const el = $('eqErr');
    if (!el) return;
    el.textContent = typo(text);
    if (field) { const f = $(field); f.setAttribute('aria-invalid', 'true'); f.focus(); }
    el.scrollIntoView({ block: 'nearest' });
  };
  box.addEventListener('modal-close', () => { const was = page; page = null; $('eqBody').innerHTML = ''; if (was && was.closed) was.closed(); });
  box.addEventListener('click', e => {
    const b = e.target.closest('[data-eq]');
    if (!b || !page || b.disabled) return;
    if (b.dataset.eq === 'close') close(); else page.act(b.dataset.eq, b);
  });
  box.addEventListener('submit', e => { e.preventDefault(); if (page) page.act('go', box.querySelector('[type="submit"]')); });
  box.addEventListener('input', e => {
    if (e.target.tagName === 'TEXTAREA') grow(e.target);
    e.target.removeAttribute('aria-invalid');
    if ($('eqErr')) $('eqErr').textContent = '';
    if (page && page.typed) page.typed(e.target, e);
  });
  box.addEventListener('keydown', e => { if (page && page.key) page.key(e); });
  box.addEventListener('paste', e => { if (page && page.paste) page.paste(e); });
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
  const pages = n => G.sayPages(n);
  /** Les pages d'une partie : « 3 pages sur 8 », ou « 8 pages » tant que rien n'est noté. '' si rien n'est noté ni prévu. */
  const amount = x => (x.written > 0 ? `${pages(x.written)}${x.target > 0 && !x.done ? ` sur ${fmt1(x.target)}` : ''}` : x.target > 0 && !x.done ? pages(x.target) : '');
  /** « notre mémoire », et « notre travail » pour tout ce qui s'appelle dossier, rapport, exposé… */
  const wordOf = type => (['these', 'memoire', 'livre'].includes(type) ? ctx.words(type).short : 'travail');
  const linkOf = code => new URL(`groupe/?c=${code}`, document.baseURI.split(/[?#]/)[0]).href;
  const errLine = '<p class="eq-err" id="eqErr" role="alert"></p>';
  const chip = (what, v, on, label) => `<button type="button" class="pe-chip${on ? ' on' : ''}" data-eq="${what}" data-v="${v}" aria-pressed="${on}">${esc(label)}</button>`;

  /** Un message, envoyé comme on veut : le menu du téléphone ou, ailleurs, le presse-papiers. Renvoie faux si l'on y a renoncé. */
  const byHand = () => !!navigator.share && matchMedia('(pointer: coarse)').matches;
  async function send(text) {
    if (byHand()) { try { await navigator.share({ text }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; } }
    return copy(text);
  }
  async function copy(text, said = 'Message copié. Collez-le dans la discussion du groupe.') {
    try { await navigator.clipboard.writeText(text); toast(said, 'success'); return true; } catch { prompt('À copier :', text); return true; }
  }
  /** Le message, et de quoi l'envoyer : le menu du téléphone, ou les trois chemins d'un ordinateur. */
  const sendHTML = (t, title) => `<blockquote class="eq-msg">${esc(t)}</blockquote>
      <div class="eq-send">${byHand()
        ? `<button type="button" class="btn btn-primary btn-lg btn-block" data-eq="send">${icon('send')}Envoyer au groupe</button><button type="button" class="btn btn-neutral btn-block" data-eq="copy">${icon('copy')}Copier le message</button>`
        : `<button type="button" class="btn btn-primary" data-eq="copy">${icon('copy')}Copier le message</button><a class="btn btn-neutral" href="https://wa.me/?text=${encodeURIComponent(t)}" target="_blank" rel="noopener">WhatsApp</a><a class="btn btn-neutral" href="mailto:?subject=${encodeURIComponent(title)}&amp;body=${encodeURIComponent(t)}">E-mail</a>`}</div>`;
  /** Un message part avec le lien : ce qui attend est enregistré, et l'invitation montre le plan de maintenant. */
  function upToDate(id) {
    if (ctx.current() === id) ctx.settle();
    partage.tell(id).catch(() => {});
  }
  const recall = key => { try { const x = JSON.parse(ctx.get(key) || 'null'); return x && diffDays(String(x.at).slice(0, 10), ctx.today()) <= OLD ? x : null; } catch { return null; } };

  /* ============================================================
     CRÉER — trois écrans. Rien n'existe pour personne d'autre avant la fin : le brouillon reste sur l'appareil.
  ============================================================ */
  const KEY = () => `jdb_groupe_${ctx.account()}`;
  let draft = null;
  const keep = () => { draft.at = new Date().toISOString(); ctx.set(KEY(), JSON.stringify(draft)); };
  const blank = () => G.readDraft({ step: 1, type: ctx.type() || 'rapport', name: ctx.firstName(), rows: [],
    t: Object.fromEntries(G.USUAL_TASKS.map((n, i) => [ctx.newId(), { n, o: i + 1 }])) });
  function create() {
    draft = G.readDraft(recall(KEY())) || blank();
    show([about, plan, share][draft.step - 1]());
  }
  function step(n) { draft.step = n; keep(); show([about, plan, share][n - 1]()); }
  const stateOf = () => G.draftState(draft, ctx.today());

  /** 1. Le travail, la date, les prénoms. */
  function about() {
    const own = (draft.from && ctx.mine(draft.from)) || ctx.mine();
    return {
      html: () => ({
        step: '1 sur 3', title: 'Votre travail de groupe',
        html: `<form novalidate>
          <div class="form-group"><label class="form-label" for="eqAbout">Sur quoi porte-t-il ?</label>
            <input class="form-control" id="eqAbout" maxlength="200" autocomplete="off" placeholder="Le travail saisonnier en France" /></div>
          <div class="form-group"><label class="form-label" for="eqDue">À rendre le <span class="opt">(si vous le savez)</span></label>
            <input class="form-control" type="date" id="eqDue" min="${ctx.today()}" /></div>
          <div class="form-group"><label class="form-label" for="eqMe">Votre prénom</label>
            <input class="form-control" id="eqMe" maxlength="30" autocomplete="given-name" autocapitalize="words" /></div>
          <div class="form-group"><label class="form-label" for="eqWith">Avec qui ?</label>
            <input class="form-control" id="eqWith" maxlength="400" autocomplete="off" autocapitalize="words" placeholder="Hugo, Inès, Sami" aria-describedby="eqWithHint" />
            <p class="form-hint" id="eqWithHint">Les prénoms suffisent. Rien ne leur est envoyé pour l'instant.</p></div>
          ${own ? `<label class="check-row"><input type="checkbox" id="eqFrom"${draft.from === own.id ? ' checked' : ''} /> <span>Partir du plan<span id="eqFromAll"> et des pages</span> de ${quoted(own.s)}. Ce projet reste à part.</span></label>` : ''}
          ${errLine}
          <div class="modal-actions"><button type="submit" class="btn btn-primary">Continuer</button></div>
        </form>
        <p class="eq-foot">On vous a déjà envoyé un lien ou un code ? <button type="button" class="link-btn" data-eq="code">Rejoindre ce groupe</button>${draft.title || draft.others ? '<br><button type="button" class="link-btn" data-eq="reset">Effacer ce brouillon</button>' : ''}</p>`,
      }),
      fill() {
        $('eqAbout').value = draft.title; $('eqDue').value = draft.deadline; $('eqMe').value = draft.name; $('eqWith').value = draft.others;
        if (own) ctx.texts(own.s, own.s.chapters.map(c => c.id)).then(kept => { if (kept && $('eqFromAll')) $('eqFromAll').textContent = ', des pages et des textes'; }, () => {});
      },
      typed(el) {
        if (el.id === 'eqAbout') draft.title = el.value;
        else if (el.id === 'eqMe') draft.name = el.value;
        else if (el.id === 'eqWith') draft.others = el.value;
        else if (el.id === 'eqDue') { draft.deadline = isDayKey(el.value) && el.value >= ctx.today() ? el.value : ''; draft.margin = null; }
        else if (el.id === 'eqFrom') startFrom(el.checked ? own : null);
        keep();
      },
      act(what) {
        if (what === 'code') { show(askCode()); return; }
        if (what === 'reset') { draft = blank(); ctx.set(KEY(), ''); show(about()); return; }
        const late = $('eqDue').value;
        if (late && !draft.deadline) { err('Cette date est déjà passée, ou incomplète.', 'eqDue'); return; }
        const wrong = seat();
        if (wrong) err(...wrong); else step(2);
      },
    };
  }
  /** Repartir d'un projet à soi : son titre et sa date s'il n'y en a pas encore, son plan, ses pages. */
  function startFrom(own) {
    draft.from = own ? own.id : '';
    draft.who = {};
    draft.hand = false;
    draft.rows = own ? G.rowsFrom(own.s.chapters) : [];
    if (!own) return;
    draft.type = own.s.workType || draft.type;
    if (!draft.title.trim()) $('eqAbout').value = draft.title = own.s.documentTitle || '';
    if (!draft.deadline && own.s.deadline >= ctx.today() && !own.s.deadlineMonth) { $('eqDue').value = draft.deadline = own.s.deadline; draft.margin = own.s.marginSet ? own.s.marginDays : null; }
  }
  /** Les prénoms donnés prennent chacun leur place ; ceux qu'on a retirés la rendent. Renvoie ce qui ne va pas : [phrase, champ]. */
  function seat() {
    const [first] = G.namesIn(draft.name);
    if (!first) return ['Votre prénom est ce que le groupe verra.', 'eqMe'];
    const names = [draft.name.replace(/\s+/g, ' ').trim(), ...G.namesIn(draft.others)];
    const twice = names.find((n, i) => names.slice(0, i).some(x => G.sameName(x, n)));
    if (twice) return [`Deux fois « ${twice} ». Si ce sont deux personnes, ajoutez une lettre : ${twice} M.`, 'eqWith'];
    if (names.length > G.MAX_MEMBERS) return [`Un groupe compte ${G.MAX_MEMBERS} personnes au plus.`, 'eqWith'];
    const m = {};
    for (const n of names) {
      const u = Object.keys(draft.m).find(k => G.sameName(draft.m[k].n, n));
      if (u) m[u] = { ...draft.m[u], n };
    }
    const before = Object.keys(draft.m).length;
    [draft.me] = G.addPeople(m, names);
    if (before && !G.same(Object.keys(m).sort(), Object.keys(draft.m).sort()) && !draft.hand) draft.who = {};      // une personne de plus ou de moins : on propose de nouveau
    draft.m = m;
    for (const id of Object.keys(draft.who)) draft.who[id] = draft.who[id].filter(u => m[u]);
    return null;
  }

  /** 2. Le plan : des titres et des pages, ligne par ligne. */
  function plan() {
    if (!draft.rows.length) draft.rows = G.FIRST_PLAN.map(([title, target]) => ({ id: ctx.newId(), up: '', title, target, written: 0 }));
    let pasting = false;
    const at = id => draft.rows.findIndex(r => r.id === id);
    const subsOf = id => draft.rows.filter(r => r.up === id);
    const sumOf = r => subsOf(r.id).reduce((n, x) => n + x.target, 0);
    const says = () => `${pages(draft.rows.reduce((n, r) => n + (subsOf(r.id).length ? 0 : r.target), 0))} en tout`;
    const line = (r, i) => `<li class="eq-row${r.up ? ' sub' : ''}" data-id="${r.id}">
        <textarea class="pe-field" rows="1" maxlength="300" aria-label="Titre de la partie ${i + 1}" placeholder="Titre de la partie"></textarea>
        ${subsOf(r.id).length ? `<span class="eq-sum">${fmt1(sumOf(r))} p.</span>` : `<span class="pe-step"><button type="button" data-eq="less" aria-label="Une page de moins">−</button><input type="number" inputmode="numeric" min="0" max="9999" aria-label="Pages prévues" /><button type="button" data-eq="more" aria-label="Une page de plus">+</button></span>`}
        <button type="button" class="eq-cut" data-eq="cut" aria-label="Retirer cette partie" title="Retirer">${icon('x')}</button></li>`;
    const say = () => {
      $('eqTotal').textContent = typo(says());
      for (const r of draft.rows) if (subsOf(r.id).length) box.querySelector(`[data-id="${r.id}"] .eq-sum`).textContent = typo(`${fmt1(sumOf(r))} p.`);
      keep();
    };
    const TOO_LONG = 'C\'est tout le texte. Collez seulement les titres, une ligne par partie, ou le lien de votre document.';
    /** Le lien du document commun, collé parmi les titres : on le garde de côté. */
    function tie(link) {
      draft.link = loneLink(link);
      keep();
      draw();
      $('eqLink').scrollIntoView({ block: 'nearest' });
    }
    const focusRow = id => { const el = box.querySelector(`[data-id="${id}"] textarea`); if (el) { el.focus(); el.scrollIntoView({ block: 'nearest' }); } };
    function addRow(after) {
      if (draft.rows.length >= G.MAX_PARTS) return;
      const r = { id: ctx.newId(), up: after === undefined ? '' : draft.rows[after].up, title: '', target: 0, written: 0 };
      draft.rows.splice(after === undefined ? G.placeIn(draft.rows) : after + 1, 0, r);
      keep();
      draw();
      focusRow(r.id);
    }
    /** Un plan collé : il remplace celui qu'on avait proposé, ou s'ajoute à la place de la ligne vide où l'on est. Un lien n'est pas une partie : c'est le document commun, relié après. */
    function pour(text, i = -1) {
      const lines = text.split(/\r?\n/);
      const link = lines.map(loneLink).find(Boolean);
      const rows = G.rowsFrom(ctx.readPlan(lines.filter(l => !loneLink(l)).join('\n'), draft.type));
      if (link) { draft.link = link; keep(); }
      if (!rows.length) return !!link;
      if (i < 0 || G.untouched(draft.rows) || !draft.rows.some(r => r.title.trim())) draft.rows = rows;
      else draft.rows.splice(draft.rows[i].title.trim() ? i + 1 : i, draft.rows[i].title.trim() ? 0 : 1, ...rows);
      draft.rows = draft.rows.slice(0, G.MAX_PARTS);
      draft.who = {};
      draft.hand = false;
      keep();
      return true;
    }
    return {
      back: () => { if (pasting) { pasting = false; draw(); } else step(1); },
      html: () => (pasting ? {
        step: '2 sur 3', title: 'Collez votre plan',
        html: `<form novalidate><p class="modal-sub">Une ligne par partie. Une ligne décalée devient une sous-partie, et « 12 p. » à la fin d'une ligne donne ses pages.</p>
          <textarea class="form-control eq-paste" id="eqPlan" rows="7" aria-label="Votre plan, une ligne par partie" placeholder="Introduction 2 p.&#10;Contexte 7 p.&#10;Enquête 14 p."></textarea>
          ${errLine}
          <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="cancel">Annuler</button><button type="submit" class="btn btn-primary">Prendre ce plan</button></div></form>`,
      } : {
        step: '2 sur 3', title: 'Votre plan, même provisoire',
        html: `<form novalidate><p class="modal-sub">Une ligne par partie, avec ses pages. Tout le monde pourra le changer.</p>
          <ul class="eq-rows">${draft.rows.map(line).join('')}</ul>
          <button type="button" class="pe-add" data-eq="add">${icon('plus')}Ajouter une partie</button>
          <p class="eq-count"><span><b id="eqTotal">${says()}</b><span class="eq-dim">, en Times 12, interligne 1,5</span></span>
            <button type="button" class="link-btn" data-eq="paste">Coller un plan déjà fait</button></p>
          ${draft.link ? `<p class="eq-by" id="eqLink">Votre document (<b>${esc(ctx.linkHost(draft.link))}</b>) se reliera une fois le groupe créé. <button type="button" class="link-btn" data-eq="unlink">Retirer</button></p>` : ''}
          ${errLine}
          <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="back">Retour</button><button type="submit" class="btn btn-primary">Continuer</button></div></form>`,
      }),
      fill() {
        if (pasting) return;
        for (const li of box.querySelectorAll('.eq-row')) {
          const r = draft.rows[at(li.dataset.id)];
          li.querySelector('textarea').value = r.title;
          const n = li.querySelector('input');
          if (n) n.value = r.target || '';
        }
      },
      typed(el) {
        const li = el.closest('.eq-row');
        if (!li) return;
        const r = draft.rows[at(li.dataset.id)];
        const t = el.value.replace(/\n/g, ' ');
        if (el.tagName === 'TEXTAREA' && t.length - r.title.length > 8 && loneLink(t)) { tie(t); return; }           // collé depuis le clavier du téléphone
        if (el.tagName === 'TEXTAREA') r.title = t;
        else r.target = Math.max(0, Math.min(9999, Math.round(Number(el.value)) || 0));
        say();
      },
      key(e) {
        const li = e.target.closest('.eq-row');
        if (!li || e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        addRow(at(li.dataset.id));
      },
      paste(e) {
        const li = e.target.closest('.eq-row');
        const text = e.clipboardData ? e.clipboardData.getData('text/plain') : '';
        if (!li || e.target.tagName !== 'TEXTAREA') return;
        if (loneLink(text)) { e.preventDefault(); tie(text); return; }
        if (text.trim().split(/\n/).filter(x => x.trim()).length < 2) return;
        if (ctx.isText(text)) { e.preventDefault(); err(TOO_LONG); return; }
        if (pour(text, at(li.dataset.id))) { e.preventDefault(); draw(); }
      },
      act(what, b) {
        const li = b && b.closest('.eq-row');
        const i = li ? at(li.dataset.id) : -1;
        if (what === 'less' || what === 'more') {
          const r = draft.rows[i];
          r.target = Math.max(0, Math.min(9999, r.target + (what === 'more' ? 1 : -1)));
          li.querySelector('input').value = r.target || '';
          say();
        } else if (what === 'cut') {
          const { id } = draft.rows[i];
          draft.rows = draft.rows.filter(r => r.id !== id && r.up !== id);
          keep();
          draw();
        } else if (what === 'add') addRow();
        else if (what === 'paste') { pasting = true; draw(); $('eqPlan').focus(); }
        else if (what === 'cancel') { pasting = false; draw(); }
        else if (what === 'unlink') { draft.link = ''; keep(); draw(); }
        else if (what === 'back') step(1);
        else if (what === 'go' && pasting) {
          const text = $('eqPlan').value;
          if (ctx.isText(text)) err(TOO_LONG, 'eqPlan'); else if (pour(text)) { pasting = false; draw(); } else err('Il faut au moins une ligne.', 'eqPlan');
        } else if (what === 'go') {
          const r = draft.rows.find(x => loneLink(x.title));
          if (r) { const { title } = r; r.title = ''; tie(title); return; } if (stateOf().chapters.length) step(3); else err('Il faut au moins une partie, avec un titre.'); }
      },
    };
  }

  /** Une partie ou une tâche et qui s'en charge ; ouverte, elle montre les prénoms à toucher. */
  function jobLine({ id, title, n, sub, open, who, m, me, drop }) {
    const list = G.placesOf(m);
    const say = u => (u === me ? 'Vous' : m[u].n);
    const names = list.filter(u => who.includes(u)).map(say);
    return `<li class="eq-job${sub ? ' sub' : ''}${open ? ' on' : ''}">
        <button type="button" class="eq-line" data-eq="open" data-v="${id}" aria-expanded="${open}"><span class="eq-t">${esc(title)}</span>${n ? `<span class="eq-p">${n}</span>` : ''}
          <span class="eq-n${names.length ? '' : ' free'}">${names.length ? esc(G.sayNames(names)) : 'À prendre'}${icon('chevron-down')}</span></button>
        ${open ? `<div class="pe-chips">${list.map(u => chip('who', u, who.includes(u), say(u))).join('')}
          ${drop ? `<button type="button" class="link-btn eq-drop" data-eq="drop" data-v="${id}">Retirer cette tâche</button>` : ''}</div>` : ''}</li>`;
  }

  /** 3. Qui fait quoi : une proposition, que l'on corrige d'un toucher. */
  function share() {
    let open = '';
    let dating = false;
    const names = () => G.placesOf(draft.m);
    /** Ce qui n'a encore été confié ni laissé à personne reçoit une proposition ; ce qu'on a choisi ne bouge plus. */
    function propose() {
      if (!draft.hand) draft.who = {};
      const x = G.split(stateOf());
      for (const l of G.leaves(stateOf().chapters)) if (!draft.who[l.id]) draft.who[l.id] = x.p[l.id] || [];
      for (const id of Object.keys(draft.t)) if (!draft.who[id]) draft.who[id] = x.t[id] || [];
      keep();
    }
    propose();
    const line = (id, title, n, sub) => jobLine({ id, title, n, sub, open: open === id, who: draft.who[id], m: draft.m, me: draft.me, drop: !!draft.t[id] });
    /** Le jour où tout doit être écrit, et ce qu'il laisse pour relire. */
    const byHTML = () => {
      const end = G.endOf(stateOf(), ctx.today());
      const gap = diffDays(end, draft.deadline);
      return `À finir pour le <b>${G.nearly(end, ctx.today())}</b>${gap > 0 ? `, puis ${gap} jour${gap > 1 ? 's' : ''} pour relire` : ', le jour du rendu'}.`;
    };
    return {
      back: () => step(2),
      html() {
        const st = stateOf();
        const today = ctx.today();
        const alone = names().length < 2;
        const rows = draft.rows.filter(r => r.title.trim());
        const tasks = G.tasksOf(draft.t);
        const part = r => (rows.some(x => x.up === r.id) ? `<li class="eq-head">${esc(r.title)}</li>` : line(r.id, r.title, r.target ? `${fmt1(r.target)} p.` : '', !!r.up));
        return {
          step: '3 sur 3', title: 'Qui fait quoi ?',
          html: `<form novalidate><p class="modal-sub">${alone ? 'Vous êtes la seule personne inscrite : le reste est à prendre. Le lien servira à inviter les autres.' : 'Une proposition, à discuter. Touchez une ligne pour changer.'}</p>
            <ul class="eq-jobs">${rows.map(part).join('')}${tasks.length ? `<li class="eq-also">Et aussi</li>${tasks.map(x => line(x.id, x.n, '', false)).join('')}` : ''}</ul>
            <p class="eq-loads">${esc(G.sayLoads(G.loadsOf(st)))}.${draft.hand && !alone ? ' <button type="button" class="link-btn" data-eq="again">Refaire la proposition</button>' : ''}</p>
            ${draft.deadline ? `<p class="eq-by"><span id="eqBy">${byHTML()}</span>${dating ? '' : ' <button type="button" class="link-btn" data-eq="date">Changer</button>'}</p>
              ${dating ? `<div class="form-group"><label class="form-label" for="eqEnd">Tout est écrit pour le</label><input class="form-control" type="date" id="eqEnd" min="${today}" max="${draft.deadline}" /></div>` : ''}`
              : '<p class="eq-by">Pas encore de date de rendu. <button type="button" class="link-btn" data-eq="first">En choisir une</button></p>'}
            <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="back">Retour</button><button type="submit" class="btn btn-primary">Créer le groupe</button></div></form>`,
        };
      },
      fill() { if (dating) $('eqEnd').value = G.endOf(stateOf(), ctx.today()); },
      typed(el, e) {
        if (el.id !== 'eqEnd' || !isDayKey(el.value) || el.value < ctx.today() || el.value > draft.deadline) return;
        draft.margin = diffDays(el.value, draft.deadline);
        keep();
        $('eqBy').innerHTML = typo(byHTML());
      },
      act(what, b) {
        const v = b && b.dataset.v;
        if (what === 'open') { open = open === v ? '' : v; redraw(); }
        else if (what === 'who') {
          draft.who[open] = draft.who[open].includes(v) ? draft.who[open].filter(u => u !== v) : [...draft.who[open], v];
          draft.hand = true;
          keep();
          redraw();
        } else if (what === 'drop') { delete draft.t[v]; delete draft.who[v]; open = ''; keep(); draw(); }
        else if (what === 'again') { draft.hand = false; open = ''; propose(); draw(); }
        else if (what === 'date') { dating = true; draw(); $('eqEnd').focus(); }
        else if (what === 'first') { step(1); $('eqDue').focus(); }
        else if (what === 'back') step(2);
        else if (what === 'go') found(b);
      },
    };
  }
  /** Tout est décidé : le groupe existe, et s'ouvre. */
  async function found(b) {
    const { me, link } = draft;
    const st = stateOf();
    const own = draft.from ? ctx.mine(draft.from) : null;
    const done = await wait(b, async () => {
      const kept = own ? await ctx.texts(own.s, st.chapters.map(c => c.id), true) : null;
      if (kept) st.writer = kept.writer;
      const x = await commun.create(G.toShared(st, me), me);
      ctx.set(KEY(), '');
      draft = null;
      await enter(x.id);
      if (kept) await ctx.give(x.id, me, kept);
      return x;
    });
    if (done) show(invite(done.id, { ...st, group: { ...st.group, code: done.code } }, '', link));
  }
  /** Le groupe est dans la base : on l'attend sur cet appareil, puis on l'ouvre. S'il tarde, on n'interrompt plus rien : on propose de l'ouvrir. */
  async function enter(id) {
    const here = partage.arrival(id);
    if (await Promise.race([here, new Promise(ok => setTimeout(ok, 8000))])) { await ctx.open(id); return; }
    here.then(at => { if (at) toast('Votre groupe est prêt.', 'success', { duration: 9000, action: { label: 'Ouvrir', fn: () => ctx.open(id) } }); });
  }

  /* ============================================================
     INVITER — un message qui se suffit, et un code pour qui n'a pas le lien
  ============================================================ */
  function invite(id, fresh = null, code = '', link = '') {
    if (!fresh) upToDate(id);
    const s = () => { const x = ctx.stateOf(id) || fresh; return x && code ? { ...x, group: { ...x.group, code } } : x; };      // code : il vient de changer, la base ne l'a pas encore rendu
    const text = () => G.sayInvite(s(), ctx.today(), wordOf(s().workType), linkOf(s().group.code), s().group.code, !!fresh);
    return {
      html() {
        if (!s()) return { title: 'Inviter le groupe', html: '' };
        const t = text();
        return {
          title: fresh ? 'Votre groupe est prêt' : 'Envoyer le lien au groupe',
          html: `<p class="modal-sub">${fresh ? 'Il ne reste qu\'à lui envoyer ce message. ' : ''}Qui ouvre le lien voit le plan, les prénoms et les dates, sans créer de compte.</p>
            ${sendHTML(t, nameOf(s()))}
            <p class="eq-code">Code du groupe : <b>${G.sayCode(s().group.code)}</b><span class="eq-dim">, à dicter ou à écrire au tableau</span></p>
            ${link ? `<p class="eq-by">Ensuite, le Journal lira votre document (${esc(ctx.linkHost(link))}).</p>` : ''}`,
        };
      },
      closed() { if (link) setTimeout(() => { if (ctx.current() === id) ctx.linkDoc(link); }, 0); },           // le lien donné avec le plan
      async act(what) {
        if (what === 'copy') copy(text());
        else if (what === 'send' && await send(text())) close();
      },
    };
  }

  /* ============================================================
     REJOINDRE — un lien ou un code reçu
  ============================================================ */
  const askCode = () => ({
    html: () => ({
      title: 'Rejoindre un groupe',
      html: `<form novalidate><div class="form-group"><label class="form-label" for="eqCode">Le lien ou le code reçu</label>
          <input class="form-control" id="eqCode" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="K7MP 4XQT" /></div>
        ${errLine}
        <div class="modal-actions"><button type="submit" class="btn btn-primary">Voir le plan</button></div></form>`,
    }),
    async act(what, b) {
      const code = G.cleanCode($('eqCode').value);
      if (!code) { err('Un code compte huit lettres ou chiffres, comme K7MP 4XQT.', 'eqCode'); return; }
      const r = await wait(b, async () => ({ inv: await commun.invitation(code) }));
      if (r && !r.inv) err('Aucun groupe n\'a ce code. Relisez-le, ou redemandez-le à la personne qui vous l\'a envoyé.', 'eqCode');
      else if (r && ctx.account()) receive(code, r.inv);
      else if (r) { arrive(code); close(); showGuest().then(() => card.scrollIntoView({ block: 'start' })); }
    },
  });
  /** L'invitation est lue : on l'ouvre, ou le groupe lui-même si l'on y est déjà. */
  function receive(code, inv, pick = null) {
    forget();
    if (partage.has(inv.id)) { close(); ctx.open(inv.id); return; }
    show(received(code, inv, pick));
  }

  /** Le plan reçu, ligne par ligne. me : la place dont on montre les parties. */
  function planHTML(inv, me = '') {
    const names = Object.fromEntries(inv.people.map(p => [p.id, p.name]));
    const who = x => (x.done ? `<span class="eq-n ok">${icon('check')}${x.read ? 'Relu' : 'Écrit'}</span>` : x.who.length ? `<span class="eq-n">${esc(G.sayNames(x.who.map(u => names[u] || '?')))}</span>` : '<span class="eq-n free">À prendre</span>');
    const li = (x, n) => `<li class="${x.sub ? 'sub' : ''}${me && x.who.includes(me) ? ' mine' : ''}"><span class="eq-t">${esc(x.title)}</span>${n ? `<span class="eq-p">${n}</span>` : ''}${who(x)}</li>`;
    const head = (x, i) => !x.sub && inv.rows[i + 1] && inv.rows[i + 1].sub;
    return `<ul class="eq-plan">${inv.rows.map((x, i) => (head(x, i) ? `<li class="eq-head">${esc(x.title)}</li>` : li(x, x.pages ? `${fmt1(x.pages)} p.` : ''))).join('')}
      ${inv.tasks.length ? `<li class="eq-also">Et aussi</li>${inv.tasks.map(x => li(x, '')).join('')}` : ''}</ul>`;
  }
  const factsOf = inv => {
    const total = inv.rows.reduce((n, x) => n + x.pages, 0);
    const list = [inv.title ? `<b>${esc(inv.title)}</b>` : '', total ? pages(total) : '', inv.deadline ? `à rendre le ${frDate(inv.deadline, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''].filter(Boolean);
    return list.length ? `<p class="eq-facts">${list.join(', ')}.</p>` : '';
  };
  const titleOf = inv => (inv.by ? `${inv.by} vous propose un plan` : 'Un travail de groupe vous attend');
  /** Ce qui revient à un prénom : « Contexte », 7 pages, pour le lundi 18 janvier. */
  function partOf(inv, place) {
    const s = G.shareIn(inv, place);
    const what = [...s.rows, ...s.tasks];
    if (!what.length) return '<p class="eq-mine">Rien à votre nom pour l\'instant.</p>';
    return `<p class="eq-mine"><b>${esc(G.sayMine(s))}</b>${s.pages ? `, ${pages(s.pages)}` : ''}${s.by ? `, pour le ${frDate(s.by, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}.</p>`;
  }
  const isFull = inv => inv.people.filter(p => p.here).length >= G.MAX_MEMBERS;
  /** « Qui êtes-vous ? » : les prénoms encore libres, et celui qui manque ; complet, le groupe n'a plus de place à proposer. out : la personne n'est pas connectée. */
  const whoHTML = (inv, pick, out = false) => {
    const free = inv.people.filter(p => !p.here);
    const here = inv.people.filter(p => p.here).map(p => p.name);
    const inside = here.length ? `<p class="form-hint">Déjà dans le groupe : ${esc(G.sayNames(here))}.${out ? ' Si c\'est vous, connectez-vous ci-dessous.' : ''}</p>` : '';
    if (isFull(inv)) return `<p>${TROUBLE.full} Pour entrer, demandez-lui de libérer une place.</p>${inside}`;
    return `<p class="form-label" id="eqWho">Qui êtes-vous ?</p>
      <div class="pe-chips" role="group" aria-labelledby="eqWho">${free.map(p => chip('me', p.id, pick.place === p.id, p.name)).join('')}${chip('me', 'new', pick.place === 'new', free.length ? 'Quelqu\'un d\'autre' : 'Une personne de plus')}</div>
      ${pick.place === 'new' ? '<div class="form-group eq-new"><label class="form-label" for="eqNew">Votre prénom</label><input class="form-control" id="eqNew" maxlength="30" autocomplete="given-name" autocapitalize="words" /></div>' : ''}
      ${inside}`;
  };

  /** L'invitation, pour qui a un compte. pick : le prénom déjà choisi avant de se connecter. */
  function received(code, inv, pick) {
    const me = pick && !isFull(inv) && (pick.place === 'new' || inv.people.some(p => p.id === pick.place && !p.here)) ? { place: pick.place, name: pick.name || '' } : { place: '', name: '' };
    const name = () => (me.place === 'new' ? me.name.trim() : (inv.people.find(p => p.id === me.place) || {}).name || '');
    return {
      html: () => ({
        title: titleOf(inv),
        html: `${factsOf(inv)}<form novalidate>${whoHTML(inv, me)}
          ${me.place && me.place !== 'new' ? partOf(inv, me.place) : ''}
          ${errLine}
          ${me.place ? `<button type="submit" class="btn btn-primary btn-lg btn-block">Entrer dans le groupe</button>
            <p class="form-hint eq-see">Le groupe voit votre prénom, vos parties et leurs pages. Ni votre journal, ni votre pseudonyme dans la promo.</p>` : ''}</form>
          <h3 class="box-title">Le plan</h3>${planHTML(inv, me.place)}`,
      }),
      fill() { if ($('eqNew')) $('eqNew').value = me.name; },
      typed(el) { if (el.id === 'eqNew') me.name = el.value; },
      async act(what, b) {
        if (what === 'me') { me.place = b.dataset.v; redraw(); if (me.place === 'new') $('eqNew').focus(); return; }
        if (what !== 'go') return;
        if (!G.namesIn(name()).length) { err('Votre prénom est ce que le groupe verra.', 'eqNew'); return; }
        const done = await wait(b, async () => {
          const x = await commun.join(code, me.place === 'new' ? { name: name() } : { place: me.place });
          await enter(x.id);
          return x;
        });
        if (done) {
          close();
          const s = ctx.stateOf(done.id);
          const me = s && G.nameOf(s.group.m, s.group.me);
          toast(`Vous êtes ${me ? `${me} ` : ''}dans ${s && s.documentTitle ? quoted(s) : 'le groupe'}.`, 'success',
            s && Object.keys(s.group.here).length > 1 ? { duration: 12000, action: { label: 'Ce n\'est pas moi', fn: () => notMe(done.id) } } : {});
          return;
        }
        // Une place prise entre-temps : on relit l'invitation
        const now = await commun.invitation(code).catch(() => null);
        if (now && page && isOpen()) { inv = now; if (isFull(inv) || (!inv.people.some(p => p.id === me.place && !p.here) && me.place !== 'new')) me.place = ''; draw(); }
      },
    };
  }

  /** Entré·e sous le prénom de quelqu'un d'autre : sa place se libère, son prénom et ses parties l'attendent, et l'on choisit le sien. */
  async function notMe(id, b = null) {
    const s = ctx.stateOf(id);
    if (!s) return;
    const { code, me } = s.group;
    if (ctx.current() === id) ctx.settle();
    const inv = await wait(b, async () => {
      if (!(await ctx.sent(id))) throw unsent();
      leaving = id;
      await commun.leave(id, me, true);
      ctx.forget(id);
      remember({ code });                       // le réseau peut tomber entre les deux : le lien se rouvrira
      return commun.invitation(code);
    });
    setTimeout(() => { leaving = ''; }, 4000);
    if (inv) { forget(); show(received(code, inv, null)); }
  }

  /* ---- Un lien ouvert : on s'en souvient jusqu'à ce que la personne ait un compte ---- */
  const LINK = 'jdb_groupe_lien';
  const pending = () => { const x = recall(LINK); return x && G.cleanCode(x.code) ? { code: G.cleanCode(x.code), place: String(x.place || ''), name: String(x.name || ''), none: x.none === true } : null; };
  const remember = x => ctx.set(LINK, JSON.stringify({ ...x, at: new Date().toISOString() }));
  const forget = () => ctx.set(LINK, '');
  /** Le lien d'un groupe vient d'être ouvert. */
  function arrive(text) {
    const code = G.cleanCode(text);
    const was = pending();
    if (code) remember(was && was.code === code ? { ...was, none: false } : { code });
  }
  /** Le compte est prêt : l'invitation qui attendait s'ouvre. Renvoie faux s'il n'y en a pas. */
  function openPending() {
    const x = pending();
    if (!x) return false;
    commun.invitation(x.code).then(async inv => {
      if (inv) { receive(x.code, inv, x); return; }
      forget();
      await partage.settled();
      const id = partage.byCode(x.code);         // le lien a changé depuis, mais c'est par celui-là que j'y suis entré
      if (id) ctx.open(id); else toast(TROUBLE.closed, 'warn', { duration: 9000 });
    }, e => toast(sayTrouble(e), 'warn', { duration: 9000, action: { label: 'Réessayer', fn: openPending } }));
    return true;
  }

  /** Le même lien, sans compte : le plan, son prénom, sa partie, et de quoi répondre au groupe. */
  const card = $('guestGroup');
  let guest = null;              // { code, inv, place, name, other }
  function guestHTML() {
    const { inv, place, other } = guest;
    if (!inv) return `<p>${guest.none ? 'Ce lien ne marche plus. Demandez le nouveau à la personne qui vous l\'a envoyé.' : guest.off ? 'Le plan ne s\'ouvre pas pour l\'instant. <button type="button" class="link-btn" data-eq="retry">Réessayer</button>' : 'Ouverture du plan…'}</p>`;
    const person = inv.people.find(p => p.id === place && !p.here);
    if (!person) {
      return `<h2>${esc(titleOf(inv))}</h2>${factsOf(inv)}${whoHTML(inv, { place }, true)}
        <h3 class="box-title">Le plan</h3>${planHTML(inv)}
        <p class="eq-foot">Qui a ce lien voit ce plan, les prénoms et les dates. Jamais vos textes ni vos autres écrits.</p>`;
    }
    const s = G.shareIn(inv, place);
    const others = inv.rows.filter((x, i) => !x.done && !x.who.includes(place) && !(!x.sub && inv.rows[i + 1] && inv.rows[i + 1].sub));
    return `<h2>${esc(person.name)}, ${s.rows.length + s.tasks.length > 1 ? 'vos parties' : 'votre partie'}</h2>${partOf(inv, place)}
      ${other ? `<p class="form-label">Laquelle préférez-vous ?</p><div class="pe-chips">${others.map(x => chip('swap', x.id, false, `${x.title}, ${x.who.length ? G.sayNames(x.who.map(u => (inv.people.find(p => p.id === u) || { name: '?' }).name)) : 'à prendre'}`)).join('')}</div><button type="button" class="link-btn" data-eq="stay">Finalement, garder la mienne</button>`
        : `${s.rows.length + s.tasks.length ? `<button type="button" class="btn btn-primary btn-lg btn-block" data-eq="yes">${icon(byHand() ? 'send' : 'copy')}Ça me va, je le dis au groupe</button>` : ''}
          ${others.length ? `<button type="button" class="link-btn" data-eq="other">${s.rows.length ? 'Je préfère une autre partie' : 'J\'en prends une'}</button>` : ''}`}
      <p class="eq-after">Pour noter vos pages, créez votre compte ci-dessous, c'est gratuit : le groupe s'ouvre juste après. Vous pouvez aussi les dire au groupe, quelqu'un les notera pour vous.</p>
      <details><summary>Voir tout le plan</summary>${factsOf(inv)}${planHTML(inv, place)}</details>
      <p class="eq-foot"><button type="button" class="link-btn" data-eq="notme">Ce n'est pas moi</button></p>`;
  }
  function drawGuest() {
    card.innerHTML = typo(guestHTML());
    if ($('eqNew') && card.contains($('eqNew'))) $('eqNew').value = guest.name || '';
  }
  /** Sans compte : la carte de l'invitation passe devant tout le reste. */
  async function showGuest() {
    let x = pending();
    if (x && x.none && !guest) { forget(); x = null; }         // déjà dit la fois d'avant : un lien mort ne reste pas sur l'accueil
    card.classList.toggle('hidden', !x);
    $('authScreen').classList.toggle('invited', !!x);
    if (!x) { guest = null; return; }
    if (guest && guest.code === x.code && guest.inv) return;
    guest = { ...x, inv: null };
    drawGuest();
    const mine = guest;
    try { mine.inv = await commun.invitation(x.code); mine.none = !mine.inv; } catch { mine.off = true; }
    if (mine.none && pending()) remember({ ...pending(), none: true });
    if (guest === mine) drawGuest();
  }
  card.addEventListener('click', async e => {
    const b = e.target.closest('[data-eq]');
    if (!b || !guest) return;
    const { eq, v } = b.dataset;
    const { inv, code } = guest;
    const today = ctx.today();
    if (eq === 'retry') { guest = null; showGuest(); return; }
    if (eq === 'yes') { send(G.sayYes(G.shareIn(inv, guest.place), today)); return; }
    if (eq === 'swap') {
      const x = inv.rows.find(r => r.id === v);
      if (await send(G.sayRather(G.shareIn(inv, guest.place), x.title, linkOf(code), !x.who.length))) { guest.other = false; drawGuest(); }
      return;
    }
    if (eq === 'me') guest.place = v;
    else if (eq === 'notme') guest.place = '';
    else if (eq === 'other' || eq === 'stay') guest.other = eq === 'other';
    remember({ code, place: guest.place, name: guest.name });
    drawGuest();
    if (eq === 'me' && v === 'new') $('eqNew').focus();
    else if (card.getBoundingClientRect().top < 0) card.scrollIntoView({ block: 'start' });
  });
  card.addEventListener('input', e => { if (e.target.id === 'eqNew') { guest.name = e.target.value; remember({ code: guest.code, place: 'new', name: guest.name }); } });

  /* ============================================================
     LE GROUPE OUVERT — la fiche d'une partie, qui fait quoi, les personnes, un jour, et le message prêt
  ============================================================ */
  const now = () => { const id = ctx.current(); return id ? ctx.stateOf(id) : null; };
  const long = d => frDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
  const gone = what => ({ title: what, html: '<p class="modal-sub">Quelqu\'un du groupe vient de la retirer.</p><div class="modal-actions"><button type="button" class="btn btn-primary" data-eq="close">Fermer</button></div>' });
  /** Un prénom de plus, tapé là où l'on en a besoin. Renvoie sa place, ou '' en disant pourquoi. */
  function newcomer(s, text, field) {
    const [n] = G.namesIn(text);
    const { m } = s.group;
    if (!n) { err('Écrivez un prénom.', field); return ''; }
    if (Object.values(m).some(x => G.sameName(x.n, n))) { err(`${n} est déjà dans le groupe. Si c'est une autre personne, ajoutez une lettre : ${n} M.`, field); return ''; }
    if (Object.keys(m).length >= G.MAX_MEMBERS) { err(`Ce groupe est complet : ${G.MAX_MEMBERS} personnes.`, field); return ''; }
    return n;
  }
  const addForm = `<form class="eq-add" novalidate><input class="form-control" id="eqName" maxlength="30" autocomplete="off" autocapitalize="words" placeholder="Prénom" aria-label="Prénom à ajouter" />
      <button type="submit" class="btn btn-neutral">Ajouter</button></form>${errLine}`;

  /** Une partie, ou une tâche : qui s'en charge, pour quand, où elle en est. */
  function part(id) {
    let naming = false;
    const sheet = () => { const s = now(); return s ? G.sheetOf(s, id, ctx.today()) : null; };
    /** who, pour une partie comme pour une tâche. */
    const put = (s, list) => {
      if (!s.group.t[id]) { G.give(s.chapters, id, 'who', list); return; }
      const t = s.group.t[id];
      if (list.length) t.who = Object.fromEntries(list.map(u => [u, true])); else delete t.who;
    };
    const named = () => `«\u00A0${sheet().title}\u00A0»`;
    function facts(x) {
      if (x.job) return x.done ? 'C\'est fait.' : x.who.length ? 'Une tâche, sans pages' : 'Une tâche, à prendre';
      return [amount(x) || (x.done ? 'Aucune page notée' : 'Pas encore de pages prévues'), x.subs ? `en ${x.subs} sous-partie${x.subs > 1 ? 's' : ''}` : '', !x.who.length && !x.mixed && !x.done ? 'à prendre' : ''].filter(Boolean).join(', ');
    }
    /** Où elle en est : un geste pour la dire écrite, un autre pour la dire relue. */
    const stage = x => {
      if (x.job) return `<div class="eq-stage"><button type="button" class="btn btn-neutral" data-eq="${x.done ? 'undo' : 'done'}">${x.done ? 'Ce n\'est pas fini' : `${icon('check')}C'est fait`}</button></div>`;
      if (!x.review) {
        return `<div class="eq-stage"><button type="button" class="btn btn-neutral" data-eq="said">${icon('check')}C'est écrit</button>
          ${x.left > 0 ? `<p class="form-hint">Même s'il reste ${pages(x.left)} de prévues : le total du travail suivra.</p>` : ''}</div>`;
      }
      return `<div class="eq-stage"><p class="eq-state">${icon('check')}${x.review === 'ok' ? 'C\'est relu.' : 'C\'est écrit, à relire.'}</p>
          ${x.review === 'sent' ? '<button type="button" class="btn btn-neutral" data-eq="read">C\'est relu</button>' : ''}<button type="button" class="link-btn" data-eq="undo">Remettre en cours</button></div>`;
    };
    /** La date, dans l'agenda de la personne : seulement pour ce qui est à elle. */
    const bell = x => {
      const day = x.due || (x.job ? '' : x.end);
      if (x.done || !x.who.includes(now().group.me) || !day || day < ctx.today()) return '';
      return `<p class="eq-bell">${icon('calendar')}<span>Me le rappeler : <a class="link-btn" href="${esc(event(x, day).url)}" target="_blank" rel="noopener">Google Agenda</a>, <button type="button" class="link-btn" data-eq="ics">un autre agenda</button></span></p>`;
    };
    const event = (x, day) => ctx.remind({ id, title: `Finir « ${x.title} »`, date: day, details: `${nameOf(now())}, à plusieurs dans Le Journal de Bord.` });
    return {
      live: true,
      html() {
        const s = now();
        const x = s && sheet();
        if (!x) return gone('Elle n\'est plus dans le plan');
        const { m, me } = s.group;
        const list = G.placesOf(m).sort((a, b) => (b === me) - (a === me));
        const say = u => (u === me ? 'Vous' : m[u].n);
        const more = naming ? '' : `<button type="button" class="pe-chip eq-plus" data-eq="name">${icon('plus')}Un prénom</button>`;
        const chips = l => `<div class="pe-chips" role="group" aria-label="Qui s'en charge">${l.map(u => chip('who', u, x.who.includes(u), say(u))).join('')}${more}</div>${naming ? addForm : ''}`;
        const free = !x.who.length && !x.mixed && !x.done;
        const who = free ? `<button type="button" class="btn btn-primary btn-lg btn-block" data-eq="mine">Je la prends</button>
            <p class="form-label">ou la confier à</p>${chips(list.filter(u => u !== me))}`
          : x.mixed ? `<p class="form-label">Qui s'en charge ?</p><ul class="eq-jobs">${G.leaves(s.chapters.filter(c => c.id === id)).map(l => `<li class="eq-job"><button type="button" class="eq-line" data-eq="sub" data-v="${l.id}"><span class="eq-t">${esc(l.title)}</span>
              <span class="eq-n${l.who.length || l.done ? '' : ' free'}">${l.who.length ? esc(G.sayWho(s, l.who)) : l.done ? 'Écrit' : 'À prendre'}${icon('chevron-right')}</span></button></li>`).join('')}</ul>`
          : `<p class="form-label">Qui s'en charge ?</p>${chips(list)}`;
        return {
          title: x.title,
          html: `<p class="modal-sub">${facts(x)}</p>${who}
            ${x.done || x.mixed || free ? '' : `<div class="form-group eq-when"><label class="form-label" for="eqBy">Pour quand ?</label>
              <input class="form-control" type="date" id="eqBy" min="${ctx.today()}"${s.deadline && !s.deadlineMonth ? ` max="${s.deadline}"` : ''} />
              ${x.due && x.due < ctx.today() ? `<p class="eq-err">La date du ${G.nearly(x.due, ctx.today())} est passée. Choisissez-en une autre, ou confiez cette partie à quelqu'un.</p>`
                : !x.due && x.end && !x.job ? `<p class="form-hint">Sans date à elle, c'est celle du groupe : le ${G.nearly(x.end, ctx.today())}.</p>` : ''}</div>`}
            ${x.hand > 0 ? `<p class="form-hint">${pages(x.hand)} ${x.hand >= 2 ? 'notées' : 'notée'} à la main, pas encore dans le document.</p>` : ''}
            ${free ? '' : stage(x)}${bell(x)}
            <p class="eq-foot">${x.job ? '<button type="button" class="link-btn" data-eq="drop">Retirer cette tâche</button>'
              : '<button type="button" class="link-btn" data-eq="edit">Changer son titre, ses pages ou sa place</button>'}</p>`,
        };
      },
      fill() {
        const x = now() && sheet();
        const by = $('eqBy');
        if (x && by) by.value = x.due;
      },
      typed(el) {
        if (el.id !== 'eqBy') return;
        const s = now();
        const day = el.value;
        if (day && (!isDayKey(day) || day < ctx.today())) return;            // au clavier, l'année s'écrit chiffre après chiffre
        ctx.change(st => { if (st.group.t[id]) { if (day) st.group.t[id].d = day; else delete st.group.t[id].d; } else G.give(st.chapters, id, 'due', day); });
        if (s.deadline && !s.deadlineMonth && day > s.deadline) toast(`C'est après le rendu, le ${G.nearly(s.deadline, ctx.today())}.`, 'warn', { key: 'eq' });
      },
      act(what, b) {
        const s = now();
        const x = s && sheet();
        const v = b && b.dataset.v;
        if (!x) return;
        const { me } = s.group;
        if (what === 'mine') { take(id); close(); }
        else if (what === 'who') { ctx.change(st => put(st, x.who.includes(v) ? x.who.filter(u => u !== v) : [...x.who, v])); redraw(); }
        else if (what === 'name') { naming = true; draw(); $('eqName').focus(); }
        else if (what === 'go') {
          const n = newcomer(s, $('eqName').value, 'eqName');
          if (!n) return;
          naming = false;
          ctx.change(st => { const [u] = G.addPeople(st.group.m, [n]); put(st, [...x.who, u]); });
          draw();
        }
        else if (what === 'sub') show(part(v));
        else if (what === 'said') said(id);
        else if (what === 'read') { ctx.change(st => G.mark(st, id, 'ok', ctx.today()), `${named()} est relu.`); close(); }
        else if (what === 'done') { ctx.change(st => { st.group.t[id].ok = ctx.today(); }, `${named()}, c'est fait.`); close(); }
        else if (what === 'undo') { ctx.change(st => { if (st.group.t[id]) delete st.group.t[id].ok; else G.mark(st, id, '', ctx.today()); }); redraw(); }
        else if (what === 'ics') event(x, x.due || x.end).save();
        else if (what === 'edit') { close(); ctx.edit(id); }
        else if (what === 'drop') { const t = named(); close(); ctx.change(st => { delete st.group.t[id]; }, `${t} n'est plus dans la liste.`); }
      },
    };
  }
  /** Je m'en charge. */
  function take(id) {
    const x = G.sheetOf(now(), id, ctx.today());
    if (!x) return;
    ctx.change(st => {
      const { me, t } = st.group;
      if (t[id]) t[id].who = { ...(t[id].who || {}), [me]: true };
      else G.give(st.chapters, id, 'who', [...new Set([...x.who, me])]);
    }, `«\u00A0${x.title}\u00A0» est à votre nom.`);
  }
  /** C'est écrit : le total suit, et l'on propose de le dire au groupe, qui saura quoi relire. */
  function said(id) {
    const x = G.sheetOf(now(), id, ctx.today());
    if (!x) return;
    const alone = Object.keys(now().group.m).length < 2;
    ctx.change(st => G.mark(st, id, 'sent', ctx.today()), alone ? `«\u00A0${x.title}\u00A0» est écrit${x.written > 0 ? ` : ${pages(x.written)}` : ''}.` : '');
    if (alone) close(); else show(written(id));
  }
  const written = id => (upToDate(ctx.current()), {
    html() {
      const s = now();
      const x = s && G.sheetOf(s, id, ctx.today());
      if (!x) return gone('Elle n\'est plus dans le plan');
      const all = G.sums(s.chapters);
      return {
        title: `«\u00A0${x.title}\u00A0» est écrit`,
        html: `<p class="modal-sub">${x.written > 0 ? `${pages(x.written)} : le travail en fera ${fmt1(all.total)}` : 'Aucune page n\'y est notée : si elle en a, ajoutez-les dans le plan'}. Dites-le au groupe, pour que quelqu'un d'autre relise.</p>
          ${sendHTML(G.sayDone(s, id, linkOf(s.group.code)), nameOf(s))}
          <p class="eq-foot">Pas tout à fait fini ? <button type="button" class="link-btn" data-eq="undo">Remettre en cours</button></p>`,
      };
    },
    async act(what) {
      const s = now();
      if (what === 'undo') { ctx.change(st => G.mark(st, id, '', ctx.today()), 'Remis en cours.'); close(); return; }
      const text = G.sayDone(s, id, linkOf(s.group.code));
      if (what === 'copy') copy(text); else if (what === 'send' && await send(text)) close();
    },
  });

  /** « Se répartir » : ce qui reste à écrire et à faire, avec un prénom à toucher par ligne. Rien ne change avant « Enregistrer ». */
  function dividing() {
    let open = '';
    const mine = {};             // ce que j'ai changé ici : { partie ou tâche: [places] }
    /** Le plan tel qu'il est maintenant, avec mes changements. */
    const view = () => {
      const s = JSON.parse(JSON.stringify({ chapters: now().chapters, group: now().group, introLast: now().introLast, deadline: now().deadline }));
      for (const [id, l] of Object.entries(mine)) {
        if (s.group.t[id]) s.group.t[id].who = Object.fromEntries(l.map(u => [u, true]));
        else G.give(s.chapters, id, 'who', l);
      }
      return s;
    };
    return {
      html() {
        const s = view();
        const { m, me } = s.group;
        const list = G.leaves(s.chapters);
        const todo = list.filter(l => !l.done);
        const tasks = G.tasksOf(s.group.t).filter(x => !x.ok);
        const heads = new Set();
        const line = l => {
          const head = l.ss && !heads.has(l.ch.id) ? `<li class="eq-head">${esc(l.ch.title)}</li>` : '';
          heads.add(l.ch.id);
          return head + jobLine({ id: l.id, title: l.title, n: l.left > 0 ? `${fmt1(l.left)} p.` : '', sub: !!l.ss, open: open === l.id, who: l.who, m, me });
        };
        const some = todo.some(l => !l.who.length) || tasks.some(x => !x.who.length);
        return {
          title: 'Se répartir',
          html: `<p class="modal-sub">${todo.length ? `Ce qu'il reste à écrire${list.length > todo.length ? `, ${list.length - todo.length} partie${list.length - todo.length > 1 ? 's' : ''} déjà écrite${list.length - todo.length > 1 ? 's' : ''} mise${list.length - todo.length > 1 ? 's' : ''} à part` : ''}. Touchez une ligne pour choisir qui s'en charge.`
            : !list.length ? 'Il n\'y a pas encore de partie dans le plan.' : tasks.length ? 'Tout est écrit : il ne reste que des tâches sans pages.' : 'Tout est écrit : il n\'y a plus rien à se répartir.'}</p>
            <ul class="eq-jobs">${todo.map(line).join('')}${tasks.length ? `<li class="eq-also">Et aussi</li>${tasks.map(x => jobLine({ id: x.id, title: x.n, n: '', sub: false, open: open === x.id, who: x.who, m, me })).join('')}` : ''}</ul>
            ${todo.length || tasks.length ? `<p class="eq-loads">${esc(G.sayLoads(G.loadsOf(s)))}.${some && G.placesOf(m).length > 1 ? ' <button type="button" class="link-btn" data-eq="guess">Proposer pour ce qui est à prendre</button>' : ''}</p>` : ''}
            <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="close">Annuler</button><button type="button" class="btn btn-primary" data-eq="go"${Object.keys(mine).length ? '' : ' disabled'}>Enregistrer</button></div>`,
        };
      },
      act(what, b) {
        const v = b && b.dataset.v;
        const s = view();
        const of = id => (s.group.t[id] ? Object.keys(s.group.t[id].who || {}) : (G.leaves(s.chapters).find(l => l.id === id) || { who: [] }).who);      // quelqu'un vient peut-être de la retirer
        if (what === 'open') { open = open === v ? '' : v; redraw(); }
        else if (what === 'who') { mine[open] = of(open).includes(v) ? of(open).filter(u => u !== v) : [...of(open), v]; redraw(); }
        else if (what === 'guess') { const x = G.split(s); Object.assign(mine, x.p, x.t); open = ''; redraw(); }
        else if (what === 'go') {
          ctx.change(st => {
            for (const [id, l] of Object.entries(mine)) {
              if (st.group.t[id]) { if (l.length) st.group.t[id].who = Object.fromEntries(l.map(u => [u, true])); else delete st.group.t[id].who; }
              else G.give(st.chapters, id, 'who', l);
            }
          });
          if (Object.keys(now().group.m).length > 1) show(tell(true)); else { ctx.settle(); close(); }
        }
      },
    };
  }

  /** Le message prêt : qui fait quoi (shared, juste après s'être réparti), ou où l'on en est. */
  function tell(shared = false) {
    upToDate(ctx.current());
    const text = () => { const s = now(); return `${shared ? G.sayPlan(s, ctx.today()) : G.sayWhere(s, G.sums(s.chapters), ctx.today())}\n${linkOf(s.group.code)}`; };
    return {
      html: () => ({
        title: shared ? 'C\'est réparti' : 'Dire au groupe où on en est',
        html: `<p class="modal-sub">${shared ? 'Il ne reste qu\'à le dire au groupe.' : 'Un message prêt, à envoyer là où vous vous parlez déjà.'}</p>${sendHTML(text(), nameOf(now()))}`,
      }),
      async act(what) { if (what === 'copy') copy(text()); else if (what === 'send' && await send(text())) close(); },
    };
  }

  /** « Le groupe » : les personnes et ce dont chacune s'occupe, le lien, le code. who : la personne dont on touche la place. */
  function team() {
    let on = '';
    let naming = false;
    let renaming = false;
    const said = l => (l.done ? (l.review === 'ok' ? 'relu' : 'écrit') : amount(l));
    const about = (s, p) => {
      const jobs = G.tasksOf(s.group.t).filter(x => x.who.includes(p.id));
      const list = [...p.parts.map(l => `${esc(l.title)}${said(l) ? `, ${said(l)}` : ''}`), ...jobs.map(x => `${esc(x.n)}${x.ok ? ', fait' : ''}`)];
      return list.length ? list.map(t => `<span class="eq-one">${t}</span>`).join('') : `<span class="eq-one eq-dim">Rien à ${p.me ? 'votre' : 'son'} nom pour l'instant</span>`;
    };
    const tools = p => (renaming ? `<form class="eq-add" novalidate><input class="form-control" id="eqRename" maxlength="30" autocomplete="off" autocapitalize="words" aria-label="Prénom" /><button type="submit" class="btn btn-neutral">Enregistrer</button></form>${errLine}`
      : `<div class="eq-tools"><button type="button" class="link-btn" data-eq="rename">Corriger le prénom</button>
          ${p.me ? `${Object.keys(now().group.here).length > 1 ? '<button type="button" class="link-btn" data-eq="notme">Ce n\'est pas moi</button>' : ''}<button type="button" class="link-btn" data-eq="quit">Quitter le groupe</button>`
            : '<button type="button" class="link-btn" data-eq="out">Retirer du groupe</button>'}</div>`);
    return {
      live: true,
      html() {
        const s = now();
        if (!s) return gone('Ce groupe n\'est plus ouvert');
        const list = G.peopleOf(s);
        const doc = ctx.doc();
        return {
          title: 'Le groupe',
          html: `<ul class="eq-people">${list.map(p => `<li${on === p.id ? ' class="on"' : ''}><button type="button" class="eq-who" data-eq="person" data-v="${p.id}" aria-expanded="${on === p.id}">
                <span class="eq-name">${esc(p.name)}${p.me ? ' <span class="eq-dim">(vous)</span>' : p.here ? '' : ' <span class="eq-dim">pas encore de compte</span>'}</span>${icon('chevron-down')}
                <span class="eq-does">${about(s, p)}</span></button>${on === p.id ? tools(p) : ''}</li>`).join('')}</ul>
            ${naming ? addForm : list.length < G.MAX_MEMBERS ? `<button type="button" class="pe-add" data-eq="name">${icon('plus')}Ajouter un prénom</button>` : ''}
            <div class="eq-send eq-invite"><button type="button" class="btn btn-primary" data-eq="invite">${icon('send')}Envoyer le lien</button><button type="button" class="btn btn-neutral" data-eq="split">Se répartir</button></div>
            <p class="eq-code">Code du groupe : <b>${G.sayCode(s.group.code)}</b> <button type="button" class="link-btn" data-eq="renew">Le changer</button></p>
            <p class="eq-code">Notre document : ${doc ? `<a class="link-btn" href="${esc(doc.url)}" target="_blank" rel="noopener noreferrer">${esc(doc.name.length > 40 ? `${doc.name.slice(0, 39)}…` : doc.name)}</a> <button type="button" class="link-btn" data-eq="doc">En changer</button>`
              : '<button type="button" class="link-btn" data-eq="doc">Coller son lien</button>'}</p>`,
        };
      },
      fill() { const s = now(); if ($('eqRename') && s) $('eqRename').value = G.nameOf(s.group.m, on); },
      async act(what, b) {
        const s = now();
        const v = b && b.dataset.v;
        if (!s) return;
        const { m, id, me } = s.group;
        if (what === 'person') { on = on === v ? '' : v; naming = renaming = false; redraw(); }
        else if (what === 'name') { naming = true; on = ''; draw(); $('eqName').focus(); }
        else if (what === 'rename') { renaming = true; draw(); $('eqRename').focus(); }
        else if (what === 'go' && renaming) {
          const [n] = G.namesIn($('eqRename').value);
          if (!n) { err('Écrivez un prénom.', 'eqRename'); return; }
          if (G.placesOf(m).some(u => u !== on && G.sameName(m[u].n, n))) { err(`${n} est déjà dans le groupe. Ajoutez une lettre : ${n} M.`, 'eqRename'); return; }
          const at = on;
          renaming = false;
          ctx.change(st => { st.group.m[at] = { ...st.group.m[at], n: n.slice(0, 30) }; });
          draw();
        } else if (what === 'go') {
          const n = newcomer(s, $('eqName').value, 'eqName');
          if (!n) return;
          naming = false;
          ctx.change(st => { G.addPeople(st.group.m, [n]); });
          draw();
        }
        else if (what === 'invite') show(invite(id));
        else if (what === 'split') show(dividing());
        else if (what === 'doc') { close(); ctx.linkDoc(); }
        else if (what === 'quit') quit(id);
        else if (what === 'notme') notMe(id, b);
        else if (what === 'out') show(sure(on));
        else if (what === 'renew') show(renewing(id, me));
      },
    };
  }
  /** Un autre code : le lien déjà envoyé meurt aussitôt, on le dit avant. */
  /** gone : le prénom que l'on vient de retirer, avec son compte. Le lien qu'il a encore le ferait rentrer, sous n'importe quel prénom libre. */
  const renewing = (id, me, gone = '') => ({
    back: () => show(team()),
    html: () => ({
      title: gone ? `${gone} n'est plus dans le groupe` : 'Changer le code ?',
      html: `<p class="modal-sub">${gone ? 'Avec le lien déjà envoyé, on peut encore entrer. Pour que ce ne soit plus possible, changez le code : les personnes qui ont leur compte dans le groupe y restent.' : 'Le lien et le code déjà envoyés ne marcheront plus. Les personnes qui ont leur compte dans le groupe y restent.'}</p>
        <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="keep">Garder ce code</button><button type="button" class="btn btn-primary" data-eq="go">Changer le code</button></div>`,
    }),
    async act(what, b) {
      if (what === 'keep') { show(team()); return; }
      const code = what === 'go' && await wait(b, () => commun.renew(id, me));
      if (code) show(renewed(id, code));
    },
  });
  /** L'ancien lien ne marche plus : le nouveau, à envoyer tout de suite. */
  const renewed = (id, code) => {
    const page = invite(id, null, code);
    return { ...page, html: () => ({ title: 'Le code a changé', html: page.html().html.replace(/<p class="modal-sub">[\s\S]*?<\/p>/, '<p class="modal-sub">L\'ancien lien ne marche plus. Envoyez le nouveau aux personnes qui doivent encore entrer ; celles qui ont déjà leur compte n\'ont rien à faire.</p>') }) };
  };
  /** Retirer quelqu'un ; ou seulement libérer sa place, pour un prénom pris par erreur ou un nouveau compte : le prénom et ses parties attendent. */
  function sure(place) {
    const name = G.nameOf(now().group.m, place);
    const linked = !!now().group.here[place];
    return {
      back: () => show(team()),
      html: () => ({
        title: `Retirer ${name} du groupe ?`,
        html: `<p class="modal-sub">Ses parties redeviennent à prendre. Les pages déjà comptées restent.</p>
          <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="keep">Garder</button><button type="button" class="btn btn-danger" data-eq="go">Retirer</button></div>
          ${linked ? '<p class="eq-foot">Un prénom pris par erreur, un nouveau compte ? <button type="button" class="link-btn" data-eq="free">Libérer seulement la place</button> : le prénom et ses parties attendent la bonne personne, qui entre avec le lien.</p>' : ''}`,
      }),
      async act(what, b) {
        if (what === 'keep') { show(team()); return; }
        if (what !== 'go' && what !== 'free') return;
        const keep = what === 'free';
        const s = now();
        if (!s) { close(); return; }
        const { id, me, here } = s.group;
        // Un prénom sans compte n'est qu'une ligne du plan : le retirer se défait. Un compte, lui, est détaché dans la base
        if (!here[place]) {
          ctx.change(st => {
            delete st.group.m[place];
            for (const ch of st.chapters) for (const x of [ch, ...ch.subsections]) if (x.who) { x.who = x.who.filter(u => u !== place); if (!x.who.length) delete x.who; }
            for (const t of Object.values(st.group.t)) if (t.who) { delete t.who[place]; if (!Object.keys(t.who).length) delete t.who; }
          }, `${name} n'est plus dans le groupe.`);
          show(team());
          return;
        }
        const done = await wait(b, async () => { await commun.free(id, me, place, { keep }); return true; });
        if (!done) return;
        if (!keep) { show(renewing(id, me, name)); return; }
        show(team());
        toast(`La place ${sayOf(name)} est libre.`, 'success');
      },
    };
  }

  /** Un jour de la semaine : ce que le groupe y a écrit, partie par partie. Un jour corrigé peut en avoir de moins. */
  function day(k) {
    const less = n => `${pages(-n)} de moins`;
    return {
      live: true,
      html() {
        const s = now();
        if (!s) return gone('Ce groupe n\'est plus ouvert');
        const x = G.dayParts(s, k);
        return {
          title: long(k)[0].toUpperCase() + long(k).slice(1),
          html: `<p class="modal-sub">${x.n >= 0.05 ? `${pages(x.n)} ensemble` : x.n <= -0.05 ? `${less(x.n)}, en tout` : x.parts.length ? 'Autant de pages ajoutées que retirées.' : 'Rien de noté ce jour-là.'}</p>
            ${x.parts.length ? `<ul class="eq-plan">${x.parts.map(p => `<li><span class="eq-t">${p.title ? esc(p.title) : 'Dans une partie que l\'on ne connaît pas'}</span><span class="eq-n">${p.n < 0 ? less(p.n) : pages(p.n)}</span></li>`).join('')}</ul>` : ''}
            <p class="eq-foot"><button type="button" class="link-btn" data-eq="log">Noter des pages ce jour-là</button></p>`,
        };
      },
      act(what) { if (what === 'log') { close(); ctx.log(k); } },
    };
  }

  /* ---- Partir ---- */
  function quit(id) {
    const s = ctx.stateOf(id);
    if (!s) return;
    const last = Object.keys(s.group.here).length <= 1;
    const room = ctx.room(G.soloOf(s));
    const wrote = ctx.wrote(s);
    let at = '';                 // la copie, déjà rangée si le départ n'a pas pu se faire ensuite
    show({
      html: () => ({
        title: `Quitter ${quoted(s)} ?`,
        html: `<p>${last
          ? `Vous avez le dernier compte de ce groupe. En partant, vous effacez son plan${wrote ? ' et ses textes' : ''} pour tout le monde, y compris pour les personnes qui le lisent par le lien.`
          : `Vos parties redeviennent à prendre et votre prénom s'efface. Les pages déjà comptées${wrote ? ' et les textes restent' : ' restent'} au groupe.`}</p>
          ${room ? `<label class="check-row"><input type="checkbox" id="eqKeep" checked /> <span>Garder une copie du plan${wrote ? ' et des textes' : ''} dans mes projets</span></label>`
            : `<p>Votre compte est plein. Pour garder une copie du plan${wrote ? ' et des textes' : ''}, supprimez d'abord un projet terminé (après l'avoir exporté).</p>`}
          <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="close">Rester</button>
            <button type="button" class="btn btn-danger" data-eq="go">${last ? 'Tout effacer' : 'Quitter'}</button></div>`,
      }),
      async act(what, b) {
        if (what !== 'go') return;
        const keep = room && $('eqKeep').checked;
        const open = ctx.current() === id;
        if (open) ctx.settle();
        // La copie d'abord : une fois parti·e, les textes du groupe ne se lisent plus
        const done = await wait(b, async () => {
          // Et avant elle, ce que j'ai écrit et qui attend encore : ensuite, le groupe n'en voudrait plus. S'il ne part pas, il faut au moins la copie
          if (!last && !(await ctx.sent(id)) && !keep) throw unsent();
          if (keep && !at) at = await ctx.store(await ctx.copy(ctx.stateOf(id), true));
          leaving = id;
          return commun.leave(id, partage.me(id));
        });
        if (!done) { leaving = ''; return; }
        close();
        ctx.forget(id);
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
    if (leaving === id) return;
    if (why === 'denied' || why === 'offline') { toast('Votre groupe ne répond pas pour le moment.', 'warn', { key: 'eq', duration: 9000, action: { label: 'Réessayer', fn: () => ask(id) } }); return; }
    const free = 'Pour y revenir, rouvrez le lien du groupe.';
    if (!flat) { partage.end(id, why); toast(why === 'removed' ? `Votre place dans un groupe a été libérée. ${free}` : TROUBLE.gone, 'warn', { duration: 9000 }); return; }
    const s = ctx.read(flat);
    asking.add(id);
    const removed = why === 'removed';
    let kept = false;
    /** La copie va dans mes projets, et s'ouvre quand il n'y a rien d'autre à l'écran. Le compte est plein : le message reste là, le temps de faire de la place. */
    const keep = async () => {
      kept = true;
      let at = '';
      try { at = await ctx.store(await ctx.copy(s)); }
      catch (e) { console.error('Copie d\'un groupe :', e); toast('Ses textes n\'ont pas pu être copiés.', 'warn', { key: 'copie', hold: true, duration: 600000, action: { label: 'Réessayer', fn: keep } }); return; }
      if (at) { partage.end(id, why); ctx.forget(id); }
      if (at && !ctx.current() && !ctx.mine()) { ctx.open(at); toast('La copie est dans vos projets.', 'success', { key: 'copie' }); return; }
      toast(at ? 'La copie est dans vos projets.' : 'Votre compte est plein. Supprimez un projet terminé (après l\'avoir exporté), puis gardez la copie.', at ? 'success' : 'warn',
        at ? { key: 'copie', duration: 9000, action: { label: 'L\'ouvrir', fn: () => ctx.open(at) } } : { key: 'copie', hold: true, duration: 600000, action: { label: 'La garder', fn: keep } });
    };
    // Refermée d'un geste à côté, ce n'est pas encore un choix
    const closed = () => {
      if (kept || partage.has(id)) return;
      partage.end(id, why);
      toast('La copie n\'est pas gardée.', '', { key: 'copie', duration: 9000, action: { label: 'La garder', fn: keep } });
    };
    show({
      html: () => ({
        title: removed ? 'Votre place a été libérée' : `${quoted(s)} n'existe plus`,
        html: removed ? `<p>Vous n'êtes plus dans ${quoted(s)}. Vous pouvez y revenir, ou garder seulement votre dernière copie dans vos projets.</p>
          <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="keep">Garder seulement une copie</button>
            <button type="button" class="btn btn-primary" data-eq="again">Revenir dans le groupe</button></div>`
          : `<p>Le dernier compte de ce groupe est parti, et son plan s'est effacé avec lui. Votre dernière copie est encore là.</p>
          <div class="modal-actions"><button type="button" class="btn btn-neutral" data-eq="close">Ne pas la garder</button>
            <button type="button" class="btn btn-primary" data-eq="keep">La garder dans mes projets</button></div>`,
      }),
      async act(what, b) {
        if (what === 'keep') { keep(); close(); return; }
        if (what !== 'again') return;
        const { code, me } = s.group;
        const r = await wait(b, async () => ({ inv: code ? await commun.invitation(code) : null }));
        if (r && r.inv) { forget(); show({ ...received(code, r.inv, { place: me }), closed }); } else if (r) toast(TROUBLE.closed, 'warn', { duration: 9000 });
      },
      closed,
    });
  }
  /** Un groupe dont cet appareil n'a aucune copie : on le redemande et, s'il vient, on propose de l'ouvrir. */
  async function ask(id) {
    partage.retry(id);
    if (await partage.settled(id, 9000, true)) toast('Votre groupe répond de nouveau.', 'success', { key: 'eq', duration: 9000, action: { label: 'L\'ouvrir', fn: () => ctx.open(id) } });
  }

  /** La base n'a pas voulu d'un changement. */
  function refused(why) {
    if (why === 'newer') toast('Ce groupe utilise une version plus récente du Journal. Rechargez la page : ce que vous venez de noter partira juste après.', 'warn', { hold: true, key: 'eq', action: { label: 'Recharger', fn: () => location.reload() } });
    else if (why === 'plan') toast('Un plan vient d\'être posé par quelqu\'un d\'autre.', '', { key: 'eq', duration: 9000, action: { label: 'Le voir', fn: ctx.seePlan } });
    else if (why === 'gone') return;                            // partage.js l'apprend aussi, et le dit (lost)
    else toast('Votre dernier changement n\'a pas pu entrer dans le groupe. Vérifiez vos pages, et notez-les à nouveau s\'il en manque.', 'warn', { key: 'eq', duration: 10000 });
  }

  /** Une fenêtre du groupe est ouverte, et l'on n'y tape rien : ce que font les autres peut s'y afficher. */
  const idle = () => isOpen() && !!page && !!page.live && !box.querySelector('input:focus, textarea:focus, select:focus');
  function render() { if (idle()) redraw(); }

  return {
    part: id => show(part(id)), said, take, split: () => show(dividing()), tell: () => show(tell()), team: () => show(team()), day: k => show(day(k)),
    quit, lost, refused, idle, render, back, create, code: () => show(askCode()), invite: id => show(invite(id)), arrive, openPending, pending: () => !!pending(), showGuest, ready: () => partage.ready(), asking: id => asking.has(id),
  };
}
