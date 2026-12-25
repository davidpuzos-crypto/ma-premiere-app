// Tests de bout en bout du Journal de Bord, dans un vrai navigateur (Chromium, via Playwright).
// Firebase est remplacé par des bouchons (tests/stubs) : aucun compte créé, aucune donnée réelle touchée.
//
//   node tests/e2e.cjs                      toute la suite (un petit serveur local est lancé tout seul)
//   ONLY="Promo ouverte" node tests/e2e.cjs  un seul scénario (extrait du titre)
//   PART=2/4 node tests/e2e.cjs             un scénario sur quatre, à partir du deuxième (parts à lancer en parallèle)
//   BASE=http://localhost:8123/ node tests/e2e.cjs   contre un serveur déjà lancé
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert/strict');

/** Playwright installé dans le projet, ou à défaut celui de la machine (npm root -g). */
function loadPlaywright() {
  try { return require('playwright'); } catch { /* pas installé ici */ }
  const root = require('child_process').execSync('npm root -g').toString().trim();
  return require(path.join(root, 'playwright'));
}
const { chromium } = loadPlaywright();

let BASE = process.env.BASE || '';
const DIR = __dirname;
const TMP = path.join(DIR, '.tmp');
const SHOTS = path.join(TMP, 'shots');
fs.mkdirSync(SHOTS, { recursive: true });

/** Sert le dossier du site sur un port libre, le temps des tests. */
function startServer() {
  const ROOT = path.join(DIR, '..');
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    let p = path.normalize(path.join(ROOT, decodeURIComponent(u.pathname)));
    if (!p.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
    if (u.pathname.endsWith('/')) p = path.join(p, 'index.html');
    fs.readFile(p, (err, data) => {
      if (err) { res.writeHead(404); res.end('404'); return; }
      res.writeHead(200, { 'Content-Type': types[path.extname(p)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(data);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => { server.unref(); resolve(`http://localhost:${server.address().port}/`); }));
}
const STUB = n => fs.readFileSync(path.join(DIR, 'stubs', n), 'utf8');
const FIX = n => path.join(DIR, 'fixtures', n);
const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
/** Une image d'une seule teinte, en PNG : { name, mimeType, buffer }, comme l'attend un champ de fichier. */
function picture(name, w, h, [r, g, b] = [35, 90, 92]) {
  const zlib = require('zlib');
  const table = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = buf => { let c = 0xffffffff; for (const x of buf) c = table[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const u32 = n => { const x = Buffer.alloc(4); x.writeUInt32BE(n); return x; };
  const chunk = (type, data) => { const d = Buffer.concat([Buffer.from(type), data]); return Buffer.concat([u32(data.length), d, u32(crc(d))]); };
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 3, Buffer.from([r, g, b]))]);
  const buffer = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', Buffer.concat([u32(w), u32(h), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', zlib.deflateSync(Buffer.alloc(row.length * h, row))), chunk('IEND', Buffer.alloc(0))]);
  return { name, mimeType: 'image/png', buffer };
}

function dayKey(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function addDays(k, n) { const [y, m, d] = k.split('-').map(Number); return dayKey(new Date(y, m - 1, d + n)); }
const TODAY = dayKey();
/** L'annonce de mise à jour en cours : « déjà vue » pour tous les scénarios qui ne parlent pas d'elle. */
const NEWS = /WHATSNEW_VER = '(\d+)'/.exec(fs.readFileSync(path.join(DIR, '..', 'app.js'), 'utf8'))[1];
const ONLY = process.env.ONLY || '';

let failures = 0;
const results = [];
// PART=2/4 : le deuxième quart des scénarios (pour en lancer plusieurs parts en même temps, chacune avec son serveur)
const PART = /^(\d+)\/(\d+)$/.exec(process.env.PART || '');
let _rank = 0;
async function test(name, fn) {
  if (ONLY && !name.toLowerCase().includes(ONLY.toLowerCase())) return;
  if (PART && _rank++ % Number(PART[2]) !== Number(PART[1]) - 1) return;
  const t0 = Date.now();
  try { await fn(); results.push(`✅ ${name} (${Date.now() - t0} ms)`); }
  catch (e) { failures++; results.push(`❌ ${name}\n   ${e && e.stack ? e.stack.split('\n').slice(0, 24).join('\n   ') : e}`); }
}

async function newPage(browser, { viewport = { width: 1280, height: 900 }, touch = false, user = null, store = null, config = null, seenNews = true, ua = null } = {}) {
  const ctx = await browser.newContext({ viewport, ...(touch ? { hasTouch: true, isMobile: true } : {}), ...(ua ? { userAgent: ua } : {}), serviceWorkers: 'block', acceptDownloads: true, locale: 'fr-FR', timezoneId: 'Europe/Paris' });
  for (const n of ['app', 'auth', 'firestore']) {
    await ctx.route(`https://www.gstatic.com/firebasejs/10.8.1/firebase-${n}.js`, r => r.fulfill({ contentType: 'application/javascript', body: STUB(`firebase-${n}.js`) }));
  }
  await ctx.addInitScript(({ user, store, config, seenNews, news }) => {
    if (config) window.__fbConfig = config;
    if (sessionStorage.getItem('__init')) return;   // une seule fois par onglet (rechargements conservés)
    sessionStorage.setItem('__init', '1');
    localStorage.clear();
    if (user) localStorage.setItem('__fbuser', JSON.stringify(user));
    if (store) localStorage.setItem('__fbstore', JSON.stringify(store));
    if (seenNews) localStorage.setItem('jdb_whatsnew', news);
  }, { user, store, config, seenNews, news: NEWS });
  const page = await ctx.newPage();
  if (process.env.ATTENTE) page.setDefaultTimeout(Number(process.env.ATTENTE));   // mise au point : échouer plus vite
  page._errors = [];
  page.on('pageerror', e => page._errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) page._errors.push('console: ' + m.text()); });
  page._dialogs = [];
  page.on('dialog', d => { page._dialogs.push(d.message()); if (d.type() === 'prompt') d.accept(page._promptAnswer || ''); else d.accept(); });
  page._requests = [];
  page.on('request', r => page._requests.push(r.url()));
  return { ctx, page };
}

const docOf = (page, uid) => page.evaluate(u => window.__fbStore.get(`users/${u}/thesis/main`), uid);
const flush = page => page.waitForTimeout(1150); // temporisation de sauvegarde (900 ms)
// Les messages utilisent des espaces insécables (« : », « ? ») : on les ramène à des espaces ordinaires pour comparer
const toasts = page => page.$$eval('.toast', els => els.map(e => e.textContent.replace(/\u00A0/g, ' ')));
/** Le texte d'un élément du tableau de bord, '' s'il est caché. */
const said = (page, id) => page.$eval('#' + id, e => (e.closest('.hidden') ? '' : e.textContent.replace(/[\u00A0\u202F]/g, ' ').replace(/\s+/g, ' ').trim()));
/** La réponse du tableau de bord : la phrase, ce qui la précise, le bouton qu'elle propose. */
const heroSays = async page => [await said(page, 'heroSay'), await said(page, 'heroSub'), await said(page, 'heroGo')];
/** Donner sa date, ou la changer : toujours par la même fenêtre. */
const openDue = async page => { await page.click('.hero-acts button:is(#heroGo, #heroDue):not(.hidden)'); await page.waitForSelector('#dueModal:not(.hidden)'); };
const written = d => d.chapters.reduce((s, c) => s + (c.subsections.length ? c.subsections.reduce((a, x) => a + x.writtenPages, 0) : c.writtenPages), 0);
const target = d => d.chapters.reduce((s, c) => s + (c.subsections.length ? c.subsections.reduce((a, x) => a + x.targetPages, 0) : c.targetPages), 0);
const sendDocx = (page, fixture, name) => page.setInputFiles('#docxInput', { name: name || fixture, mimeType: DOCX, buffer: fs.readFileSync(FIX(fixture)) });

const V1_DOC = {
  chapters: [
    { id: 'c1', title: 'Introduction Générale', expanded: false, targetPages: 15, writtenPages: 6, subsections: [] },
    { id: 'c2', title: 'Revue de la littérature', expanded: true, subsections: [
      { id: 's1', title: '2.1 Contexte', targetPages: 20, writtenPages: 20 },
      { id: 's2', title: '2.2 Débats', targetPages: 30, writtenPages: 12 },
    ] },
    { id: 'c3', title: 'Méthodologie', expanded: true, targetPages: 40, writtenPages: 0, subsections: [] },
    { id: 'c4', title: 'Conclusion Générale', expanded: false, targetPages: 10, writtenPages: 0, subsections: [] },
  ],
  startDate: '2026-03-03',
  milestones: { 25: true, 50: false, 75: false, 100: false },
  documentTitle: 'Thèse sur les ponts',
  updatedAt: '2026-10-01T10:00:00.000Z',
};
const clone = o => JSON.parse(JSON.stringify(o));
/** L'agenda, sur un jour donné (aujourd'hui par défaut) ; et le retour au plan. */
const openAgenda = async (page, day = TODAY) => { await page.evaluate(k => window.openAgenda(k), day); await page.waitForSelector('#agGrid .ag-cell'); };
/** Une image de l'écran posé : fenêtre arrivée, message parti. */
const still = async (page, name) => { await page.waitForTimeout(450); await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove())); await page.screenshot({ path: path.join(SHOTS, name) }); };
const backHome = async page => { await page.evaluate(() => window.setView('these')); await page.waitForSelector('#viewThese:not(.hidden)'); };
const cell = day => `#agGrid .ag-cell[data-v="${day}"]`;

/** L'arrivée : ce qu'on écrit (« Une thèse », « Un mémoire »…), puis d'où l'on part (drop : un document, plan, model, here : l'éditeur). */
async function begin(page, type, way) {
  await page.click(`.ob-work-btn:has-text("${type}")`);
  if (way) await page.click(`.onboarding .ob-${way}`);
}

(async () => {
  if (!BASE) BASE = await startServer();
  const browser = await chromium.launch();

  /* ------------------------------------------------------------ */
  await test('Nouvel inscrit : aucune fenêtre, modèle en un clic, mise à jour initiale, +1 page, dépôt', async () => {
    const { ctx, page } = await newPage(browser, { seenNews: false });
    await page.goto(BASE);
    await page.waitForSelector('#authScreen:not(.hidden)');
    await page.fill('#authEmail', 'nouvelle@example.com');
    // Un seul mot de passe à taper, que l'on peut relire ; trop court, il est refusé avant d'être envoyé
    await page.fill('#authPassword', 'secr');
    await page.click('#authSubmitBtn');
    assert.match(await page.textContent('#authError'), /minimum 6 caractères/);
    await page.fill('#authPassword', 'secret123');
    await page.click('#authPwEye');
    assert.deepEqual(await page.$eval('#authPassword', i => [i.type, i.value]), ['text', 'secret123']);
    assert.equal(await page.getAttribute('#authPwEye', 'aria-label'), 'Masquer le mot de passe');
    await page.click('#authSubmitBtn');
    assert.equal(await page.getAttribute('#authPassword', 'type'), 'password', 'masqué au moment de l\'envoi');
    await page.waitForSelector('.onboarding');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.modal-overlay:not(.hidden)').count(), 0, 'aucune fenêtre imposée à l\'arrivée');
    assert.equal(await page.isVisible('.dashboard-banner'), false, 'pas de tableau de bord vide');
    await page.screenshot({ path: path.join(SHOTS, '21-01-demarrage.png') });
    const uid = 'u_nouvelleexamplecom';

    // Modèle : un clic, pas de confirmation
    await begin(page, 'Une thèse', 'model');
    await page.click('.ob-choices >> text=Thèse SHS');
    await page.waitForSelector('.chapter-card');
    assert.equal(page._dialogs.length, 0, 'pas de confirmation sur un plan vide');
    assert.equal(await page.locator('.chapter-card').count(), 7);
    assert.ok(await page.isVisible('.dashboard-banner'));
    assert.equal(await page.textContent('#sTotal'), '300');
    assert.ok(await page.isVisible('#setupBanner'), 'bandeau de mise à jour initiale');

    // Pages déjà écrites : saisies le premier jour, elles ne comptent pas pour aujourd'hui
    const firstCh = (await docOf(page, uid)).chapters;
    const [c1, c2, c3] = firstCh.map(c => c.id);
    await page.fill(`#win-${c2}`, '40');
    await page.click(`#ch-${c3} .pg-btn.plus`);
    await page.click(`#ch-${c3} .pg-btn.plus`);
    await flush(page);
    let d = await docOf(page, uid);
    assert.equal(d.news, NEWS, 'un nouvel inscrit ne verra pas l\'annonce d\'une mise à jour, même sur son deuxième appareil');
    assert.equal(written(d), 42);
    assert.ok(!d.activity || !d.activity[TODAY], 'mise à jour initiale non comptée : ' + JSON.stringify(d.activity));
    // Pas de date, pas de rythme : une invitation, jamais un pronostic tiré des pages saisies le premier jour
    const invite = ['C\'est parti.', 'Donnez votre date de dépôt, et le Journal vous dira chaque jour si vous êtes à l\'heure.', 'Donner ma date'];
    assert.deepEqual(await heroSays(page), invite);
    assert.equal(await page.isVisible('#heroWhy'), false, 'rien n\'est affirmé, il n\'y a rien à expliquer');
    assert.deepEqual([await page.textContent('#sWritten'), await said(page, 'sWrittenLbl'), await said(page, 'sLeft')], ['42', 'pages écrites', 'encore 258'], 'écrites et à écrire font toujours le total');
    assert.equal(await said(page, 'tdSay'), 'Quelques lignes suffisent.', 'sans date ni objectif, rien n\'est exigé');
    await page.click('#setupBanner >> text=C\'est à jour');
    assert.equal(await page.isVisible('#setupBanner'), false);
    assert.equal(await page.locator('.toast[data-undo]').count(), 0, 'l\'annulation du modèle disparaît dès qu\'on a modifié autre chose');

    // « +1 page » : la partie en cours est la dernière touchée
    assert.match(await page.textContent('#tdCap'), /Cadre théorique/);
    await page.click('#tdPrimary');
    await page.click('#tdPrimary');
    assert.equal(await page.inputValue(`#win-${c3}`), '4');
    assert.match((await toasts(page)).join('|'), /\+1 page · Cadre théorique.*aujourd'hui : 2 p\./);
    assert.equal(await said(page, 'tdSay'), 'C\'est fait : 2 pages.');
    assert.equal(await page.isVisible('#tdStreakBox'), false, 'un jour ne fait pas une série');
    assert.equal(await page.locator('.toast .toast-act').count(), 1, 'un seul « Annuler » à la fois : celui de la dernière action');
    // Annuler la dernière page
    await page.click('.toast[data-key="quick"] .toast-act');
    assert.equal(await page.inputValue(`#win-${c3}`), '3');
    assert.equal(await said(page, 'tdSay'), 'C\'est fait : 1 page.');
    // Boutons − / + d'une autre partie : elle devient la partie en cours
    await page.click(`#ch-${c1} .pg-btn.plus`);
    assert.match(await page.textContent('#tdCap'), /Introduction/);
    assert.equal(await said(page, 'tdSay'), 'C\'est fait : 2 pages.');
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.activity[TODAY], 2);
    assert.equal(written(d), 44);
    // Deux pages le premier jour ne font pas un rythme : toujours l'invitation, aucune date de fin
    assert.deepEqual(await heroSays(page), invite);

    // Date de dépôt : une fenêtre qui répond aussitôt, les jours où l'on écrit et combien de pages chaque jour
    await page.click('#heroGo');
    await page.waitForSelector('#dueModal:not(.hidden)');
    await page.fill('#dueDate', addDays(TODAY, 300));
    assert.match(await page.textContent('#dueOut'), /^\s*\d+(,\d)?\spages? par jour d'écriture\s+\d+\spages à écrire, \d+\sjours d'écriture d'ici là\.\s*$/);
    await page.click('#dueModal [data-du="save"]');
    await page.waitForSelector('#dueModal.hidden', { state: 'attached' });
    // Le premier jour, personne n'est en retard : la date, le temps gardé pour relire, et pas de verdict à expliquer
    const [go, when, ask] = await heroSays(page);
    assert.deepEqual([go, ask], ['C\'est parti.', '']);
    assert.match(when, /^Dépôt le \d{1,2}(er)? \S+( \d{4})?, avec 3 semaines pour relire\.$/);
    assert.deepEqual([await page.isVisible('#heroDue'), await page.isVisible('#heroWhy')], [true, false]);
    // L'étagère : un livre par chapitre, celui de la partie en cours porte le marque-page
    assert.equal(await page.locator('#shelfBooks .book').count(), 7);
    assert.match(await page.getAttribute('#shelfBooks .book.is-current', 'aria-label'), /Introduction/);
    assert.equal(await said(page, 'sLeft'), 'encore 256', 'ce qui reste, en clair');
    assert.ok(await page.locator('.due-chip:not(:empty)').count() >= 6, 'échéances par chapitre');
    d = await docOf(page, uid);
    assert.equal(d.deadline, addDays(TODAY, 300));
    assert.equal(d.startDate, null, 'aucune date de début demandée');
    await page.screenshot({ path: path.join(SHOTS, '21-02-apres-demarrage.png') });
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('La réponse : suis-je à l\'heure, que faire aujourd\'hui, pourquoi ; « +1 page » ne déplace ni la phrase ni le bouton', async () => {
    const C = await import(path.join(DIR, '..', 'core.js'));
    const R = await import(path.join(DIR, '..', 'reponse.js'));
    const W = await import(path.join(DIR, '..', 'work.js'));
    const flat = s => s.replace(/[\u00A0\u202F]/g, ' ');
    const one = n => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
    const uid = 'u_fin';
    const key = `users/${uid}/thesis/main`;
    // Trois mois de suivi, des semaines inégales : 115 pages visées, 38 écrites. On écrit tous les jours : le test vaut quel que soit le jour où il tourne
    const mk = (extra = {}) => {
      const d = Object.assign(clone(V1_DOC), { version: 2, workType: 'these', writingDays: [0, 1, 2, 3, 4, 5, 6], trackedSince: addDays(TODAY, -90), deadline: addDays(TODAY, 300), marginDays: 21, marginSet: true,
        activity: {}, journal: {}, docFiles: {}, docIgnore: [], startDate: null });
      for (let i = 1; i <= 90; i++) if (i % 2 && Math.floor(i / 7) % 3 !== 1) d.activity[addDays(TODAY, -i)] = 1 + (i % 3) * 0.5;
      return Object.assign(d, extra);
    };
    const open = async (doc, opts = {}) => {
      const o = await newPage(browser, { user: { uid, email: 'fin@example.com' }, store: { [key]: doc }, ...opts });
      await o.page.goto(BASE);
      await o.page.waitForSelector('.chapter-card');
      return o;
    };
    const fcOf = doc => C.forecast(doc, { total: target(doc), written: written(doc) }, TODAY);
    // La même personne, dont le calendrier est parti il y a deux semaines : il est tracé par le calcul de l'application, ce matin-là
    const since = (d, n = 14) => {
      const then = addDays(TODAY, -n);
      delete d.activity[addDays(TODAY, -1)];               // rien d'écrit hier : une page de plus ne fait pas passer en avance
      const wrote = Object.entries(d.activity).reduce((s, [k, v]) => s + (k >= then ? v : 0), 0);
      d.dueFrom = then;
      d.route = C.forecast(clone(d), { total: target(d), written: written(d) - wrote }, then).course.route;
      return d;
    };
    // À la première ouverture, l'application note le jour d'où part le calendrier
    const seen = doc => (doc.deadline && !doc.dueFrom ? { ...doc, dueFrom: TODAY } : doc);
    const wanted = doc => { const d = seen(doc); const a = R.answer(d, fcOf(d), TODAY, W.wordsFor('these')); return [a.main, a.sub, a.go].map(flat); };
    const top = (page, sel = '#tdPrimary') => page.$eval(sel, e => Math.round(e.getBoundingClientRect().top + scrollY));
    const why = async page => {
      await page.click('#heroWhy');
      await page.waitForSelector('#whyModal:not(.hidden)');
      return page.evaluate(() => {
        const t = e => e.textContent.replace(/[\u00A0\u202F]/g, ' ').replace(/\s+/g, ' ').trim();
        return { title: t(document.getElementById('whySay')), rows: [...document.querySelectorAll('#whyRows > div')].map(d => [t(d.querySelector('dt')), t(d.querySelector('dd'))]), notes: [...document.querySelectorAll('#whyNotes p')].map(t), go: t(document.getElementById('whyDue')) };
      });
    };
    const due = addDays(TODAY, 300);
    let { ctx, page } = await open(since(mk()));
    const fc = fcOf(since(mk()));

    // 1. Une réponse, avec la date de la personne ; ce qui est écrit et ce qui reste font le total
    const onTime = ['Vous êtes dans les temps.', `Dépôt le ${C.sayDate(due, TODAY)}, avec 3 semaines pour relire.`, ''];
    assert.deepEqual(await heroSays(page), onTime);
    assert.deepEqual(wanted(since(mk())), onTime);
    await page.waitForFunction(() => /^33\s%$/.test(document.getElementById('gaugePct').textContent));
    assert.deepEqual([await said(page, 'sWritten'), await said(page, 'sWrittenLbl'), await said(page, 'sTotal'), await said(page, 'sLeft')], ['38', 'pages écrites', '115', 'encore 77']);
    const sizes = await page.$$eval('#hero *', els => els.filter(e => e.offsetParent && [...e.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())).map(e => [e.id, parseFloat(getComputedStyle(e).fontSize)]));
    sizes.sort((a, b) => b[1] - a[1]);
    assert.deepEqual(sizes.slice(0, 2).map(x => x[0]), ['heroSay', 'sWritten'], 'la réponse d\'abord, puis ce qui est écrit');
    assert.ok(sizes[1][1] < sizes[0][1] && sizes.slice(2).every(x => x[1] <= sizes[0][1] / 2), 'le reste se fait discret : ' + JSON.stringify(sizes));
    // L'unique action en couleur de l'écran est celle du jour
    assert.deepEqual(await page.$$eval('#viewThese .btn-primary', els => els.filter(e => e.offsetParent).map(e => e.id)), ['tdPrimary']);

    // 2. « Pourquoi ? » : ce qu'il faut, ce qu'on écrit, ses semaines
    let w = await why(page);
    assert.equal(w.title, onTime[0]);
    assert.deepEqual(w.rows.map(r => r[0]), ['Ce qu\'il faut', 'Ce que vous écrivez', `Depuis le ${C.sayDate(addDays(TODAY, -14), TODAY)}`]);
    assert.match(w.rows[2][1], /^14 jours d'écriture passés : \d(,\d)? pages? attendues?, \d(,\d)? écrites?\.$/);
    assert.ok(w.rows[0][1].startsWith(`${one(fc.perWeek)} page${fc.perWeek >= 1.95 ? 's' : ''} par semaine, soit `), w.rows[0][1]);
    assert.ok(w.rows[0][1].endsWith(`, pour écrire la dernière page le ${C.sayDate(fc.writingEnd, TODAY)} et garder 3 semaines pour relire.`), w.rows[0][1]);
    assert.equal(w.rows[1][1], `${one(fc.velocity)} pages par semaine en ce moment. Les semaines récentes comptent le plus.`);
    assert.deepEqual(w.notes, ['Une semaine sautée se rattrape : le Journal ne parle de retard qu\'au-delà. Quand la fin approche, il est moins patient.',
      `À ce rythme, la dernière page tomberait ${C.roughDate(fc.projectedEnd, TODAY)}. C'est un pronostic, pas une promesse.`]);
    assert.equal(await page.locator('#whyPlot .pc-col').count(), 12);
    assert.equal(await page.locator('#whyPlot .pc-col.is-now').count(), 1);
    assert.equal(await page.locator('#whyPlot .pc-need').count(), 1, 'le rythme à tenir, en repère');
    assert.match(await page.getAttribute('#whyPlot .pc-plot', 'aria-label'), /^Pages par semaine : .+cette semaine .+ ; à tenir : /);
    await page.hover('#whyPlot .pc-col:nth-child(5)');
    assert.match(await page.$eval('#whyPlot .pc-col:nth-child(5)', e => getComputedStyle(e, '::after').content), /semaine du .+ p\./, 'le détail d\'une semaine au survol');
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOTS, '50-01-pourquoi.png') });
    // De l'explication à ce qu'on peut changer
    assert.equal(w.go, 'Modifier ma date ou mes jours');
    await page.click('#whyDue');
    await page.waitForSelector('#dueModal:not(.hidden)');
    assert.equal(await page.isVisible('#whyModal'), false, 'une seule fenêtre à la fois');
    assert.equal(await page.inputValue('#dueDate'), due);
    await page.keyboard.press('Escape');

    // 3. « +1 page » : la réponse reste, les comptes suivent, et rien ne bouge sous le doigt
    const at = await top(page);
    await page.click('#tdPrimary');
    await flush(page);
    assert.equal((await docOf(page, uid)).activity[TODAY], 1);
    assert.deepEqual(await heroSays(page), onTime, 'une page ne fait pas changer d\'avis');
    assert.deepEqual([await said(page, 'tdSay'), await said(page, 'sWritten'), await said(page, 'sLeft')], ['C\'est fait : 1 page.', '39', 'encore 76']);
    assert.equal(await top(page), at);
    await page.click('.toast[data-key="quick"] .toast-act');
    assert.deepEqual([await said(page, 'sWritten'), await said(page, 'sLeft')], ['38', 'encore 77']);
    assert.notEqual(await said(page, 'tdSay'), 'C\'est fait : 1 page.');

    // 4. L'objectif change : c'est dit le jour même, avec l'avant, l'après et ce que cela demande
    await page.fill('.pages-ctl:has(#win-c1) .target-input', '35');
    await page.keyboard.press('Enter');
    await flush(page);
    const total = target(await docOf(page, uid));
    assert.ok(total > 115, String(total));
    assert.equal(await said(page, 'sTotal'), String(total));
    assert.match(await said(page, 'heroWas'), new RegExp(`^Votre objectif est passé de 115 à ${total} pages(\\s: .+ par jour au lieu de \\d+(,\\d)?)?\\.$`));
    assert.equal((await heroSays(page))[1], '', 'une précision à la fois');
    w = await why(page);
    assert.ok(w.rows.some(r => r[0] === 'Ce qui a changé' && r[1].startsWith('Votre objectif est passé de 115 à ')), JSON.stringify(w.rows));
    await page.keyboard.press('Escape');
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // 5. Les autres réponses : tout est écrit, un début, peu de pages sans date, trop court, en retard, une date passée
    const full = mk();
    full.chapters.forEach(c => { if (c.subsections.length) c.subsections.forEach(s => { s.writtenPages = s.targetPages; }); else c.writtenPages = c.targetPages; });
    const young = { trackedSince: addDays(TODAY, -5), startDate: addDays(TODAY, -365), activity: { [addDays(TODAY, -2)]: 1 } };
    const sparse = mk({ trackedSince: addDays(TODAY, -400), deadline: null, activity: {} });
    for (let i = 3; i <= 400; i += 14) sparse.activity[addDays(TODAY, -i)] = 1;
    const behind = mk({ deadline: addDays(TODAY, 120), route: { from: addDays(TODAY, -40), gap: 0, total: 115, days: 140, end: addDays(TODAY, 99), was: null } });
    const cases = [
      ['fini', full, [/^Tout est écrit\.$/, /^Il reste 10 mois pour relire\.$/, /^$/], { why: false, day: 'Place à la relecture.', btn: 'J\'ai relu aujourd\'hui', left: '' }],
      ['début', mk(young), [/^C'est parti\.$/, /^Dépôt le .+, avec 3 semaines pour relire\.$/, /^$/], { why: false }],
      ['début, sans date', mk({ ...young, deadline: null }), [/^À ce rythme, dernière page .+\.$/, /^Jusqu'ici, 0,\d page par semaine en moyenne\./, /^Donner ma date$/], { why: true }],
      ['peu, sans date', sparse, [/^À ce rythme, dernière page en \d{4}\.$/, /^Vous écrivez 0,\d page par semaine\. À 1 page, ce serait .+\.$/, /^Donner ma date$/], { why: true, day: 'Quelques lignes suffisent.' }],
      ['trop court', mk({ deadline: addDays(TODAY, 60) }), [/^À ce rythme, le .+ ne suffira pas\.$/, /^Il faut \d+(,\d)? pages par semaine, vous en écrivez \d+(,\d)?\.$/, /^Voir mes options$/], { why: true }],
      ['en retard', behind, [/^\d+ pages de retard, et c'est rattrapable\.$/, /^Il faut \d+(,\d)? pages par semaine, vous en écrivez \d+(,\d)?\.$/, /^$/], { why: true }],
      ['date passée', mk({ deadline: addDays(TODAY, -3) }), [/^La date du .+ est passée\.$/, /^Une autre date, et on repart\.$/, /^Choisir une autre date$/], { why: false }],
      ['à l\'heure', since(mk()), [/^(Vous êtes dans les temps|\d+ pages d'avance)\.$/, /./, /^$/], { why: true }],
      // Un compte d'avant la 6.5 : rien ne dit encore s'il est à l'heure, le compte part de ce jour-là
      ['premier jour', mk(), [/^Votre rythme suffit pour le .+\.$/, /^Il faut \d+(,\d)? pages? par semaine, vous en écrivez \d+(,\d)? : continuez ainsi\.$/, /^$/], { why: true }],
    ];
    // Ce que « Mon bilan » en dit : les bonnes nouvelles seulement ; un retard n'y est jamais écrit
    const stands = { fini: 'Rédaction terminée', 'premier jour': 'Dans les temps', 'à l\'heure': wanted(since(mk()))[0].replace(/^Vous êtes dans/, 'Dans').replace(/\.$/, '') };
    await Promise.all(cases.map(async ([name, doc, patterns, is]) => {
      const o = await open(doc);
      const says = await heroSays(o.page);
      assert.deepEqual(says, wanted(doc), name);
      patterns.forEach((re, i) => assert.match(says[i], re, `${name} : ${says[i]}`));
      assert.equal(await o.page.isVisible('#heroWhy'), is.why, name);
      if (is.day) assert.equal(await said(o.page, 'tdSay'), is.day, name);
      if (is.btn) assert.equal(await said(o.page, 'tdPrimary'), is.btn, name);
      if ('left' in is) assert.equal(await said(o.page, 'sLeft'), is.left, name);
      if (name === 'début, sans date') {
        const x = await why(o.page);
        assert.match(x.rows[0][1], /^0,\d page par semaine en moyenne depuis le .+\. Votre suivi est encore jeune : ce nombre va s'affiner\.$/);
        assert.equal(await o.page.locator('#whyPlot .pc-col').count(), 0, 'pas de graphique avant trois semaines');
        assert.equal(x.go, 'Donner ma date');
        await o.page.keyboard.press('Escape');
      }
      if (name === 'en retard') {
        const x = await why(o.page);
        assert.ok(x.rows.some(r => /^Depuis le /.test(r[0]) && /^40 jours d'écriture passés : \d+(,\d)? pages attendues, \d+(,\d)? écrites\.$/.test(r[1])), JSON.stringify(x.rows));
        await o.page.keyboard.press('Escape');
      }
      await o.page.evaluate(() => window.openReport());
      assert.equal((await o.page.$$eval('#bilanBody .rp-rows > div', els => els.map(e => [...e.children].map(x => x.textContent.replace(/[\u00A0\u202F]/g, ' '))))).filter(r => r[0] === 'Situation').map(r => r[1]).join(), stands[name] || '', name);
      await o.page.keyboard.press('Escape');
      await o.page.waitForSelector('#bilanModal', { state: 'hidden' });
      if (says[2]) { await o.page.click('#heroGo'); await o.page.waitForSelector(name === 'trop court' ? '#waysModal:not(.hidden)' : '#dueModal:not(.hidden)'); }
      assert.deepEqual(o.page._errors, []);
      await o.ctx.close();
    }));

    // 5 bis. « Voir mes options » : la même mesure partout, chaque choix s'annule, et la date proposée reste à confirmer
    {
      const tight = mk({ deadline: addDays(TODAY, 60) });
      const tot = { total: target(tight), written: written(tight) };
      const ways = C.waysOut(seen(tight), tot, TODAY);
      const week = n => `${one(n)} page${n >= 1.95 ? 's' : ''} par semaine`;
      const o = await open(tight, { viewport: { width: 390, height: 844 }, touch: true });
      const options = async () => { await o.page.click('#heroGo'); await o.page.waitForSelector('#waysModal:not(.hidden)'); };
      const undo = async () => { await o.page.click('.toast .toast-act'); await o.page.waitForFunction(() => document.getElementById('heroGo').textContent === 'Voir mes options'); };
      const before = await heroSays(o.page);
      assert.equal(before[2], 'Voir mes options');
      await options();
      assert.equal(await said(o.page, 'waysSub'), `Vous écrivez ${week(ways.real)} en ce moment.`);
      assert.deepEqual(await o.page.$$eval('#waysList .ob-path', els => els.map(e => [...e.children].map(x => x.textContent.replace(/[\u00A0\u202F]/g, ' ')))), [
        [`Garder le ${C.sayDate(tight.deadline, TODAY)}`, week(ways.keep.perWeek)],
        [`Finir en ${C.sayDate(ways.later.deadline, TODAY, true)}`, week(ways.later.perWeek)],
        [`Viser ${ways.fewer.total} pages au lieu de ${tot.total}`, week(ways.fewer.perWeek)],
      ]);
      await o.page.waitForTimeout(350);
      await o.page.screenshot({ path: path.join(SHOTS, '50-04-options-mobile.png') });
      assert.equal(await said(o.page, 'waysTitle'), 'Comment y arriver');
      await o.page.click('#waysModal .modal-actions button');
      assert.deepEqual(await heroSays(o.page), before, 'ne rien changer ne change rien');
      // Garder sa date : le compte repart d'aujourd'hui, et ne répète pas aussitôt que la date ne suffira pas
      await options();
      await o.page.click('[data-way="keep"]');
      assert.deepEqual([(await heroSays(o.page))[0], (await heroSays(o.page))[2]], ['C\'est reparti.', '']);
      assert.match((await toasts(o.page)).join(' '), /On garde le .+\. Le compte repart d'aujourd'hui\./);
      await undo();
      assert.deepEqual(await heroSays(o.page), before);
      // Viser moins : le total annoncé, aucune partie sous ce qui y est écrit
      await options();
      await o.page.click('[data-way="fewer"]');
      assert.equal(await said(o.page, 'sTotal'), String(ways.fewer.total));
      assert.equal((await heroSays(o.page))[0], 'C\'est reparti.');
      await undo();
      assert.equal(await said(o.page, 'sTotal'), String(tot.total));
      // Rendre plus tard : la date est proposée dans « Finir à temps », et rien n'est pris avant « Enregistrer »
      await options();
      await o.page.click('[data-way="later"]');
      await o.page.waitForSelector('#dueModal:not(.hidden)');
      const [y, m] = ways.later.deadline.split('-').map(Number);
      assert.deepEqual([await o.page.inputValue('#dueMonth'), await o.page.inputValue('#dueYear')], [String(m - 1), String(y)]);
      await flush(o.page);
      assert.equal((await docOf(o.page, uid)).deadline, tight.deadline);
      await o.page.click('#dueModal [data-du="save"]');
      const said1 = await heroSays(o.page);
      assert.equal(said1[0], 'C\'est reparti.');
      assert.ok(said1[1].startsWith(`Dépôt en ${C.sayDate(ways.later.deadline, TODAY, true)}`), said1[1]);
      await flush(o.page);
      const d = await docOf(o.page, uid);
      assert.deepEqual([d.deadline, d.deadlineMonth, d.route.kept], [ways.later.deadline, true, true]);
      await o.page.reload();
      await o.page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
      assert.deepEqual(await heroSays(o.page), said1, 'le choix reste');
      assert.deepEqual(o.page._errors, []);
      await o.ctx.close();
    }

    // 6. Au téléphone : la réponse, puis le geste du jour, visible sans défiler ; peu de nombres ; le bouton ne bouge pas
    ({ ctx, page } = await open(since(mk()), { viewport: { width: 390, height: 844 }, touch: true }));
    const pos = await page.evaluate(() => {
      const top = sel => document.querySelector(sel).getBoundingClientRect().top + scrollY;
      const bar = document.querySelector('.tabbar').getBoundingClientRect().top;
      let text = '';
      // Ce qui se lit dans la réponse et la journée : une date vaut un nombre, le titre d'une partie n'en est pas un
      for (const card of [document.getElementById('hero'), document.querySelector('.today-strip')]) {
        const walk = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
        while (walk.nextNode()) {
          const e = walk.currentNode.parentElement;
          if (!e || e.closest('#weekDays, .sr-only') || !e.offsetParent) continue;
          const r = e.getBoundingClientRect();
          if (r.width && r.top >= 0 && r.bottom <= bar) text += ' ' + walk.currentNode.textContent;
        }
      }
      text = text.replace(/\s+/g, ' ').replace(/«.*?»/g, '«»').replace(/\d{1,2}(er)? \p{L}{3,}( \d{4})?/u, m => (/^\d+ (pages?|semaines?|jours?)/.test(m) ? m : '1 date'));
      const btn = document.getElementById('tdPrimary').getBoundingClientRect();
      return { say: top('#heroSay'), today: top('.today-strip'), plan: top('.workspace'), btn: btn.bottom, bar, over: document.documentElement.scrollWidth - innerWidth, text, nums: text.match(/\d+(?:[.,]\d+)?/g) || [] };
    });
    assert.ok(pos.say < pos.today && pos.today < pos.plan, JSON.stringify(pos));
    assert.ok(pos.btn <= pos.bar, 'le bouton du jour est visible sans défiler : ' + JSON.stringify(pos));
    assert.ok(pos.over <= 0, 'rien ne déborde');
    assert.ok(pos.nums.length <= 9, `pas plus de neuf nombres sur le premier écran : ${pos.nums.join(' ')} dans « ${pos.text} »`);
    const was = await top(page);
    await page.tap('#tdPrimary');
    await page.waitForTimeout(400);
    const once = await top(page);
    await page.tap('#tdPrimary');
    await page.waitForTimeout(400);
    assert.deepEqual([once, await top(page)], [was, was], 'on peut toucher deux fois de suite sans viser à nouveau');
    assert.equal(await said(page, 'tdSay'), 'C\'est fait : 2 pages.');
    await page.waitForFunction(() => !document.querySelector('.toast'), null, { timeout: 12000 });
    await page.tap('#heroWhy');
    await page.waitForSelector('#whyModal:not(.hidden)');
    await page.waitForTimeout(450);
    const sheet = await page.evaluate(() => { const r = document.querySelector('#whyModal .modal').getBoundingClientRect(); return [r.top >= 0, r.bottom <= innerHeight + 0.5, document.documentElement.scrollWidth <= innerWidth]; });
    assert.deepEqual(sheet, [true, true, true], 'la fenêtre tient à l\'écran');
    await page.screenshot({ path: path.join(SHOTS, '50-03-pourquoi-mobile.png') });
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Plan saisi ou collé, ajout en ligne, objectif total', async () => {
    const uid = 'u_plan';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'plan@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await begin(page, 'Une thèse', 'plan');
    await page.fill('#planText', 'Introduction\nÉtat de l\'art\n   Contexte historique\n   Travaux récents\nMéthodologie (40)\nConclusion');
    await page.fill('#obTotal', '200');
    await page.click('text=Créer mon plan');
    await page.waitForSelector('.chapter-card');
    let d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => [c.title, c.subsections.length]), [['Introduction', 0], ["État de l'art", 2], ['Méthodologie', 0], ['Conclusion', 0]]);
    assert.equal(d.chapters[2].targetPages, 40, 'objectif donné respecté');
    assert.equal(target(d), 200, 'objectif total réparti');
    // Ajout en ligne
    await page.fill('#addChapterInput', 'Annexes méthodologiques');
    await page.press('#addChapterInput', 'Enter');
    await page.waitForFunction(() => document.querySelectorAll('.chapter-card').length === 5);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'addChapterInput', 'prêt pour le chapitre suivant');
    // Ce que l'ajout change se dit : où il est, et combien de pages de plus
    d = await docOf(page, uid);
    assert.match((await toasts(page)).join('|'), new RegExp(`« Annexes méthodologiques » ajouté[^|]*\\. ${target(d) - 200} pages de plus au plan, ${target(d)} en tout\\.`));
    // Coller plusieurs lignes d'un coup
    await page.evaluate(() => {
      const input = document.getElementById('addChapterInput');
      const dt = new DataTransfer();
      dt.setData('text/plain', 'Discussion\nPerspectives\n  Limites\n  Pistes');
      input.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForFunction(() => document.querySelectorAll('.chapter-card').length === 7);
    d = await docOf(page, uid);
    // Avant la conclusion, dans l'ordre collé
    assert.deepEqual(d.chapters.map(c => c.title), ['Introduction', "État de l'art", 'Méthodologie', 'Discussion', 'Perspectives', 'Conclusion', 'Annexes méthodologiques']);
    assert.equal(d.chapters[4].subsections.length, 2);
    await page.click('.toast .toast-act'); // Annuler
    await page.waitForFunction(() => document.querySelectorAll('.chapter-card').length === 5);
    // Découper un chapitre : l'objectif est partagé, les pages déjà notées suivent
    d = await docOf(page, uid);
    const meth = d.chapters[2].id;
    await page.fill(`#win-${meth}`, '9');
    await page.click(`#ch-${meth} .btn-more`);
    await page.click('#planModal [data-pe="split"]');
    assert.match(await page.textContent('#planModal .pe-first'), /^9\spages déjà écrites\s: elles iront à la première/, 'ce qui est écrit, et où cela va');
    await page.fill('#planModal .pe-cut >> nth=0', 'Terrain');
    await page.fill('#planModal .pe-cut >> nth=1', 'Entretiens');
    await page.click('#planModal [data-pe="cut"]');
    await page.click('#peDone');
    await page.waitForFunction(id => document.querySelectorAll(`#ch-${id} .subsection`).length === 2, meth);
    d = await docOf(page, uid);
    const subs = d.chapters[2].subsections;
    assert.deepEqual(subs.map(s => [s.title, s.targetPages, s.writtenPages]), [['Terrain', 20, 9], ['Entretiens', 20, 0]]);
    // Une sous-partie de plus au tableau de bord : tant qu'aucun nombre n'a été choisi, l'objectif du chapitre se partage
    await page.fill(`#ch-${meth} .add-row.sub .add-input`, 'Journal de terrain');
    await page.press(`#ch-${meth} .add-row.sub .add-input`, 'Enter');
    await page.waitForFunction(id => document.querySelectorAll(`#ch-${id} .subsection`).length === 3, meth);
    d = await docOf(page, uid);
    assert.deepEqual(d.chapters[2].subsections.map(s => [s.title, s.targetPages, s.writtenPages]), [['Terrain', 14, 9], ['Entretiens', 13, 0], ['Journal de terrain', 13, 0]]);
    // Objectif total : un seul chiffre à changer
    await page.evaluate(() => window.openProjectModal());
    await page.waitForSelector('#projectModal:not(.hidden)');
    assert.equal(await page.isVisible('#pmStart'), false, 'réglages avancés repliés');
    const before = target(d);
    assert.equal(await page.inputValue('#pmTotal'), String(before));
    await page.fill('#pmTotal', String(before * 2));
    await page.click('#projectModal >> text=Enregistrer');
    await page.waitForSelector('#projectModal.hidden', { state: 'attached' });
    d = await docOf(page, uid);
    assert.equal(target(d), before * 2);
    assert.deepEqual(d.chapters[2].subsections.map(s => s.targetPages), [19, 27, 26], 'ce qui reste à écrire se partage la différence');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Utilisateur existant : mêmes chiffres, menu ⋯, suppression annulable, note, synchro distante', async () => {
    const uid = 'u_v1';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'v1@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC }, seenNews: false });
    await page.goto(BASE);
    await page.waitForSelector('#whatsNewModal:not(.hidden)');
    await page.screenshot({ path: path.join(SHOTS, '21-03-nouveautes.png') });
    await page.click('#whatsNewModal >> text=C\'est parti');
    assert.equal(await page.textContent('#sTotal'), '115');
    assert.equal(await page.textContent('#sWritten'), '38');
    await page.waitForFunction(() => /^33\s%$/.test(document.getElementById('gaugePct').textContent)); // le grand chiffre monte jusqu'à sa valeur
    // Rien de noté jour par jour : la semaine est vide, l'agenda aussi, sans carte de notes à vide
    assert.equal(await page.locator('#weekDays .wk-day').count(), 7);
    assert.equal(await page.locator('#weekDays .wk-c:is(.l1, .l2, .l3, .l4)').count(), 0);
    await openAgenda(page);
    assert.deepEqual([await page.isVisible('#agNotes'), await page.locator('#agGrid .ag-val:not(.ag-hour)').count()], [false, 0]);
    await backHome(page);
    const w0 = await page.evaluate(() => window.__fbStore.writes);
    assert.ok(w0.every(w => w.merge && !w.data.chapters), 'aucune réécriture complète au chargement');
    // Chapitre sans sous-partie : pages visibles sans rien déplier
    assert.ok(await page.isVisible('#win-c1'));
    await page.click('#ch-c3 .pg-btn.plus');
    await flush(page);
    let d = await docOf(page, uid);
    assert.equal(d.activity[TODAY], 1);
    assert.equal(d.startDate, '2026-03-03');
    assert.match(await page.textContent('#weekDays .wk-day.today'), /1$/, 'la case du jour se remplit');
    // « … » : la fenêtre du plan s'ouvre sur ce chapitre, avec son statut de relecture et sa date
    await page.click('#ch-c2 .btn-more');
    await page.waitForSelector('#planModal:not(.hidden)');
    assert.equal(await page.inputValue('#peName'), 'Revue de la littérature');
    assert.equal(await page.locator('#planModal .pe-row.on').count(), 1, 'une seule partie ouverte');
    await page.screenshot({ path: path.join(SHOTS, '21-04-menu-chapitre.png') });
    await page.click('#planModal .pe-chip[data-v="sent"]');
    assert.equal(await page.getAttribute('#planModal .pe-chip[data-v="sent"]', 'aria-pressed'), 'true');
    assert.ok(await page.isVisible('#planModal [data-pe="remind"]'), 'la relance se propose aussitôt');
    await page.click('#peDone');
    assert.match(await page.textContent('#bd-c2'), /chez la direction/);
    assert.match(await page.textContent('#reviewStrip'), /chez la direction depuis aujourd'hui/);
    // Suppression sans confirmation, mais annulable
    await page.click('#ch-c4 .btn-more');
    await page.click('#planModal [data-pe="delete"]');
    await page.waitForFunction(() => !document.querySelector('#planModal [data-id="c4"]'));
    assert.equal(page._dialogs.length, 0);
    await page.click('#peDone');
    await page.waitForFunction(() => !document.getElementById('ch-c4'));
    await toastSeen(page, /«\sConclusion Générale\s» supprimé/);    // la fenêtre refermée, on peut encore se raviser
    await page.click('.toast .toast-act');
    await page.waitForSelector('#ch-c4');
    d = await docOf(page, uid);
    assert.equal(d.chapters.length, 4);
    assert.equal(d.chapters.find(c => c.id === 'c2').review, 'sent');
    // Version détaillée : hier, 2 pages, une note
    await page.click('#tdCap');
    await page.waitForSelector('#logModal:not(.hidden)');
    assert.deepEqual(await page.$$eval('#logSection optgroup', els => els.map(g => [g.label, [...g.children].map(o => o.textContent)])), [['Revue de la littérature', ['2.1 Contexte', '2.2 Débats']]]);
    await page.selectOption('#logSection', 's2');
    await page.click('#logModal .stepper button >> nth=1');
    assert.equal(await page.inputValue('#logPages'), '1,5', 'par demi-pages');
    await page.click('#logModal .stepper button >> nth=1');
    assert.match(await page.textContent('#logHintTxt'), /^«\s2\.2 Débats\s» passera de \d+ à \d+ pages\.$/, 'ce que l\'enregistrement va changer');
    await page.click('#logDaySeg >> text=Hier');
    await page.fill('#logNote', 'Bonne séance à la BU');
    await page.screenshot({ path: path.join(SHOTS, '21-05-jai-ecrit.png') });
    await page.click('#logModal >> text=Enregistrer');
    await page.waitForSelector('#logModal.hidden', { state: 'attached' });
    d = await docOf(page, uid);
    assert.equal(d.activity[addDays(TODAY, -1)], 2);
    assert.equal(d.journal[addDays(TODAY, -1)][0].n, 'Bonne séance à la BU');
    assert.match(await page.textContent('#tdCap'), /2\.2 Débats/, 'partie en cours mise à jour');
    assert.equal(await page.textContent('#tdStreak'), '2');
    // Dans l'agenda : la page et la note, au bon jour
    await openAgenda(page, addDays(TODAY, -1));
    assert.match((await page.textContent(cell(addDays(TODAY, -1)))).replace(/\s/g, ' '), /2 p\./);
    assert.match((await page.textContent('#agDay')).replace(/\s+/g, ' '), /^ ?Hier.*2 p\. ?écrites ?Corriger ?Bonne séance à la BU ?\+2 p\. · .*2\.2 Débats/);
    await backHome(page);
    // Clic sur un livre de l'étagère : on arrive sur son chapitre
    await page.click('#shelfBooks .book[data-book="c3"]');
    await page.waitForSelector('#ch-c3.flash');
    assert.match(await page.textContent('#shelfReadout'), /Méthodologie\s: 1 page sur 40, 3\s%/, 'le détail du livre s\'affiche au-dessus de l\'étagère');
    // Modification venant d'un autre appareil
    await page.waitForTimeout(1600);
    await page.evaluate(u => window.__fbStore.remoteSet(`users/${u}/thesis/main`, {
      chapters: window.__fbStore.get(`users/${u}/thesis/main`).chapters.map(c => c.id === 'c4' ? { ...c, title: 'Conclusion (depuis le téléphone)' } : c),
      updatedAt: new Date().toISOString(), clientId: 'autre-appareil',
    }), uid);
    await page.waitForTimeout(300);
    assert.equal(await page.inputValue('#ch-c4 .chapter-header .editable'), 'Conclusion (depuis le téléphone)');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Word : 1re synchro avec aperçu, puis un seul geste, annulation, nouveauté, relecture', async () => {
    const uid = 'u_docx';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'docx@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; }); // comme Firefox / Safari
    await sendDocx(page, 'these.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await page.textContent('#docxSummary'), /5\s270 mots, ≈ 12 pages\. 5 parties détectées, 4 sous-parties/, 'douze pages, comme dans le traitement de texte');
    assert.equal(await page.inputValue('#docxPages'), '12');
    assert.match(await page.textContent('#docxPagesHint'), /mise en page \(Times New Roman 12, interligne 1,5, A4\)/, 'le nombre de pages vient de la mise en page du fichier');
    assert.deepEqual(page._requests.filter(u => /cdnjs|jszip/i.test(u)), [], 'le fichier Word est ouvert sans bibliothèque extérieure (donc aussi hors ligne)');
    assert.equal(await page.isVisible('#docxScopeRow'), false, 'plan vide : pas de question superflue');
    assert.deepEqual(await page.$$eval('#docxModes input', os => os.map(o => [o.value, o.checked])), [['match', true], ['add', false]], 'tout le manuscrit, ou un seul chapitre');
    assert.equal(await page.isVisible('#docxRecount'), false);
    await page.fill('#docxTotal', '120');
    await page.screenshot({ path: path.join(SHOTS, '21-06-word-apercu.png') });
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    let d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => c.title), ['Introduction générale', 'Chapitre 1 : État de l’art', 'Chapitre 2 : Méthodologie', 'Conclusion générale']);
    // Dix pages suivies sur douze : les pages liminaires et la bibliographie ne comptent pas
    assert.equal(written(d), 10);
    assert.deepEqual(d.chapters.map(c => (c.subsections.length ? c.subsections.map(s => s.writtenPages) : c.writtenPages)), [2, [2, 3], [1, 1], 1],
      'chaque partie reçoit l\'entier le plus proche de sa longueur, et le total est respecté');
    assert.ok(!d.activity || !d.activity[TODAY], 'première synchro non comptée');
    assert.equal(d.docFiles.these.inclWords, 4645);
    assert.ok(d.docFiles.these.wpp >= 450 && d.docFiles.these.wpp <= 475, 'mots par page de CE document : ' + d.docFiles.these.wpp);
    assert.deepEqual([d.docFiles.these.pv, d.docFiles.these.src, d.docFiles.these.pages, d.docFiles.these.k], [2, 'layout', 12, null]);
    assert.equal(d.chapters[1].docFile, 'these');
    assert.equal(await page.textContent('#wordBtn'), 'Mettre à jour mes pages');
    // L'historique des synchros : la première y est, avec ce qu'elle a changé
    const logText = async () => (await page.textContent('#syncLogLast')).split(String.fromCharCode(160)).join(' ');
    assert.equal(d.syncLog.length, 1);
    assert.deepEqual([d.syncLog[0].k, d.syncLog[0].n, d.syncLog[0].x, d.syncLog[0].a, d.syncLog[0].p, d.syncLog[0].d], ['these', 'these.docx', 'new', 0, 10, TODAY]);
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#docxModal:not(.hidden)');
    assert.match(await logText(), /^these\.docx, aujourd'hui à \d{1,2} h \d{2} : première synchro, \+10 p\. sans toucher au journal\./);
    assert.match(await logText(), /Chapitre 1 : État de l’art : \+5 p\./, 'le détail par partie');
    assert.equal(await page.isVisible('#syncLogMore'), false, 'une seule synchro : pas de liste à déplier');
    await page.click('#docxModal >> text=Fermer');

    // Le lendemain : le même fichier, enrichi. Un geste, pas d'aperçu.
    await page.waitForTimeout(400);
    await sendDocx(page, 'these_v2.docx', 'these.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /synchronisé/.test(t.textContent)), null, { timeout: 15000 });
    assert.equal(await page.isVisible('#docxModal'), false, 'pas d\'aperçu pour un fichier connu');
    assert.match((await toasts(page)).join('|'), /these\.docx synchronisé : \+1,3 p\. aujourd'hui/);
    d = await docOf(page, uid);
    assert.equal(d.activity[TODAY], 1.3, 'activité au mot près : 600 mots, à 460 mots par page dans ce document');
    assert.equal(written(d), 11);
    assert.equal(d.docFiles.these.inclWords, 5245);
    assert.equal(d.docFiles.these.pages, 13);
    assert.equal(await said(page, 'tdSay'), 'C\'est fait : 1,3 page.');
    assert.match((await toasts(page)).join('|'), /synchronisé : \+1,3 p\. aujourd'hui · Chapitre 2 : Méthodologie/, 'le message dit où');
    assert.equal(d.syncLog.length, 2);
    assert.deepEqual([d.syncLog[1].x, d.syncLog[1].a, d.syncLog[1].p, d.syncLog[1].w, d.syncLog[1].c], ['', 1.3, 1, 600, [{ n: 'Chapitre 2 : Méthodologie', d: 1 }]]);
    // Annuler
    await page.click('.toast .toast-act');
    await page.waitForTimeout(200);
    d = await docOf(page, uid);
    assert.equal(written(d), 10);
    assert.ok(!d.activity || !d.activity[TODAY], 'activité annulée : ' + JSON.stringify(d.activity));
    assert.equal(d.docFiles.these.inclWords, 4645);
    assert.equal(d.syncLog.length, 1, 'la synchro annulée quitte l\'historique');
    // La même, annulée cette fois depuis la fenêtre « Mon document » (le message a disparu depuis longtemps)
    await sendDocx(page, 'these_v2.docx', 'these.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /synchronisé/.test(t.textContent)));
    await page.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove()));
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#docxModal:not(.hidden)');
    assert.match(await logText(), /^these\.docx, aujourd'hui à \d{1,2} h \d{2} : \+1,3 p\. au journal d'aujourd'hui, \+600 mots\.Chapitre 2 : Méthodologie : \+1 p\./);
    assert.equal(await page.isVisible('#syncLogMore'), true);
    assert.equal(await page.textContent('#syncLogCount'), 'Synchros précédentes (1)');
    await page.click('#syncLogCount');
    assert.match(await page.textContent('#syncLogList'), /première synchro/);
    await page.click('#syncLogLast >> text=Annuler cette synchro');
    await page.waitForTimeout(200);
    d = await docOf(page, uid);
    assert.deepEqual([written(d), d.docFiles.these.inclWords, d.syncLog.length, !!(d.activity && d.activity[TODAY])], [10, 4645, 1, false], 'synchro annulée depuis l\'historique');
    assert.equal(await page.locator('#syncLogLast button').count(), 0);
    await page.click('#docxModal >> text=Fermer');
    // Dès qu'on a modifié autre chose, l'annulation n'est plus proposée (elle effacerait ce qui a suivi)
    await sendDocx(page, 'these_v2.docx', 'these.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /synchronisé/.test(t.textContent)));
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#docxModal:not(.hidden)');
    assert.equal(await page.locator('#syncLogLast button').count(), 1);
    await page.click('#docxModal >> text=Fermer');
    await page.fill('#document-title', 'Ma thèse, titre provisoire');
    await page.locator('#document-title').blur();
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#docxModal:not(.hidden)');
    assert.match(await logText(), /\+1,3 p\. au journal d'aujourd'hui/);
    assert.equal(await page.locator('#syncLogLast button').count(), 0, 'plus d\'annulation après une autre modification');
    await page.click('#docxModal >> text=Fermer');
    d = await docOf(page, uid);
    assert.equal(written(d), 11);
    // Le même fichier une 2e fois : « déjà à jour », et rien de plus dans l'historique
    await page.waitForTimeout(300);
    await sendDocx(page, 'these_v2.docx', 'these.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Déjà à jour/.test(t.textContent)));
    d = await docOf(page, uid);
    assert.equal(d.activity[TODAY], 1.3, 'pas de double comptage');
    assert.equal(d.syncLog.length, 2);

    // Une nouvelle sous-partie apparaît dans le document : là, on demande
    await sendDocx(page, 'these_v3.docx', 'these.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    const rows = await page.$$eval('.dx-row', rs => rs.map(r => [r.querySelector('.dx-title').textContent, r.querySelector('select') ? r.querySelector('select').selectedOptions[0].textContent : '']));
    const nouveau = rows.filter(r => /Nouve/.test(r[1])).map(r => r[0]);
    assert.deepEqual(nouveau, ['2.3 Analyse des données'], 'seule la nouveauté est à valider : ' + JSON.stringify(rows));
    assert.equal(await page.isChecked('#docxCount'), true);
    await page.click('#docxApply');
    await page.waitForSelector('#docxModal.hidden', { state: 'attached' });
    d = await docOf(page, uid);
    assert.equal(d.chapters[2].subsections.length, 3);
    assert.equal(d.activity[TODAY], 2.39, '+504 mots (titre compris) de la nouvelle partie : ' + d.activity[TODAY]);

    // Décocher une partie : mémorisé, la synchro suivante reste en un geste
    await sendDocx(page, 'these_v3.docx', 'these.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Déjà à jour/.test(t.textContent)));
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Word : journée de relecture (moins de mots) = jour de travail, série maintenue', async () => {
    const uid = 'u_rev';
    const doc = {
      version: 2, documentTitle: 'T', startDate: null, trackedSince: addDays(TODAY, -3), milestones: {},
      activity: { [addDays(TODAY, -1)]: 1 }, journal: {},
      chapters: [
        { id: 'a', title: 'Introduction générale', targetPages: 20, writtenPages: 3, subsections: [], docKey: 'introduction generale', docFile: 'these' },
        { id: 'b', title: 'Chapitre 1 : État de l’art', targetPages: 0, writtenPages: 0, docKey: 'etat de l art', docFile: 'these', subsections: [
          { id: 'b1', title: '1.1 Contexte général', targetPages: 20, writtenPages: 3, docKey: 'contexte general', docFile: 'these' },
          { id: 'b2', title: '1.2 Travaux existants', targetPages: 20, writtenPages: 3, docKey: 'travaux existants', docFile: 'these' }] },
        { id: 'c', title: 'Chapitre 2 : Méthodologie', targetPages: 0, writtenPages: 0, docKey: 'methodologie', docFile: 'these', subsections: [
          { id: 'c1', title: '2.1 Terrain', targetPages: 20, writtenPages: 2, docKey: 'terrain', docFile: 'these' },
          { id: 'c2', title: '2.2 Entretiens', targetPages: 20, writtenPages: 2, docKey: 'entretiens', docFile: 'these' }] },
        { id: 'd', title: 'Conclusion générale', targetPages: 10, writtenPages: 1, subsections: [], docKey: 'conclusion generale', docFile: 'these' },
      ],
      docFiles: { these: { name: 'these.docx', at: addDays(TODAY, -1), inclWords: 5245, wpp: 380, scope: '', mtime: 1, size: 1 } },
      docIgnore: [],
    };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'rev@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    assert.equal(await page.textContent('#tdStreak'), '1');
    await sendDocx(page, 'these_v4.docx', 'these.docx'); // 50 mots de moins
    // Ce document était suivi avec l'ancien calcul (380 mots par page) : l'aperçu revient une fois, pour expliquer le nouveau
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.ok(await page.isVisible('#docxRecount'), 'le nouveau comptage des pages est expliqué');
    assert.match(await page.textContent('#docxSummary'), /≈ 13 pages/);
    assert.equal(await page.isChecked('#docxCount'), true);
    assert.match(await page.textContent('#docxCountLbl'), /Noter 0,1\sp\. de moins dans mon journal/, 'le journal suit les mots, pas le recomptage');
    assert.match(await page.textContent('#docxRows'), /3 → 2 p\./, 'chaque partie montre son ancien et son nouveau nombre de pages');
    await page.click('#docxApply');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /synchronisé/.test(t.textContent)), null, { timeout: 15000 });
    assert.match((await toasts(page)).join('|'), /these\.docx synchronisé : pages recomptées \(14 → 11\), −0,1\sp\. aujourd'hui/);
    let d = await docOf(page, uid);
    assert.equal(written(d), 11, 'treize pages dans le document, onze hors pages liminaires et bibliographie');
    assert.equal(d.activity[TODAY], -0.11, '50 mots de moins, à 463 mots par page');
    assert.equal(d.journal[TODAY][0].n, 'Relecture et corrections (synchro Word)');
    assert.equal(await page.textContent('#tdStreak'), '2', 'la série continue');
    assert.deepEqual([d.docFiles.these.pv, d.docFiles.these.src, d.docFiles.these.pages], [2, 'layout', 13]);
    // Ensuite, tout redevient un geste
    await page.waitForTimeout(400);
    await sendDocx(page, 'these_v4.docx', 'these.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Déjà à jour/.test(t.textContent)), null, { timeout: 15000 });
    assert.equal(await page.isVisible('#docxModal'), false);
    d = await docOf(page, uid);
    assert.equal(d.activity[TODAY], -0.11);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Word : un fichier par chapitre (avec titres, puis sans aucun style)', async () => {
    const uid = 'u_chap';
    const doc = clone(V1_DOC);
    doc.chapters.push({ id: 'c5', title: 'Discussion', expanded: true, targetPages: 25, writtenPages: 0, subsections: [] });
    doc.chapters[2] = { id: 'c3', title: 'Méthodologie', expanded: true, targetPages: 40, writtenPages: 0, subsections: [
      { id: 'm1', title: 'Terrain', targetPages: 20, writtenPages: 0 }, { id: 'm2', title: 'Entretiens', targetPages: 20, writtenPages: 0 }] };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'chap@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    // Fichier « chapitre » : ses titres correspondent aux sous-parties d'un chapitre du plan
    await sendDocx(page, 'chapitre-methodo.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.equal(await page.inputValue('#docxScope'), 'c3', 'chapitre reconnu automatiquement');
    const rows = await page.$$eval('.dx-row', rs => rs.map(r => [r.querySelector('.dx-title').textContent, r.querySelector('input[type=checkbox]').checked, r.querySelector('.dx-map').textContent.trim().slice(0, 40)]));
    assert.equal(rows[0][0], 'Méthodologie');
    assert.match(rows[0][2], /ce fichier = ce chapitre/);
    assert.deepEqual(rows.slice(1).map(r => [r[0], r[1]]), [['Terrain', true], ['Entretiens', true], ['Bibliographie', false]]);
    await page.screenshot({ path: path.join(SHOTS, '21-07-word-chapitre.png') });
    await page.click('#docxApply');
    await page.waitForSelector('#docxModal.hidden', { state: 'attached' });
    let d = await docOf(page, uid);
    const meth = d.chapters.find(c => c.id === 'c3');
    assert.deepEqual(meth.subsections.map(s => s.writtenPages), [2, 1], 'trois pages suivies (la quatrième est la bibliographie) : Terrain 2, Entretiens 1,2');
    assert.equal(meth.subsections.length, 2, 'bibliographie du chapitre ignorée');
    assert.equal(d.docFiles.chapitre_methodo.scope, 'c3');
    assert.equal(d.chapters.find(c => c.id === 'c1').writtenPages, 6, 'les autres chapitres ne bougent pas');
    // Fichier sans aucun titre, reconnu par son nom
    await sendDocx(page, 'discussion.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.equal(await page.inputValue('#docxScope'), 'c5');
    assert.match(await page.textContent('#docxSummary'), /tout le texte est compté/);
    await page.click('#docxApply');
    await page.waitForSelector('#docxModal.hidden', { state: 'attached' });
    d = await docOf(page, uid);
    assert.equal(d.chapters.find(c => c.id === 'c5').writtenPages, 3, '1 140 mots = 3 pages');
    // Deuxième passage du fichier chapitre : un geste
    await sendDocx(page, 'chapitre-methodo.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Déjà à jour/.test(t.textContent)), null, { timeout: 15000 });
    assert.equal(await page.isVisible('#docxModal'), false);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Word sans styles de titre : titres repérés à leur mise en forme (gras, taille, numérotation), plan à vérifier', async () => {
    const uid = 'u_manuel';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'manuel@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(page, 'manuel.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await page.textContent('#docxSummary'), /manuel\.docx : 2\s554 mots, ≈ 12 pages\. 4 parties détectées, 4 sous-parties/);
    assert.ok(await page.isVisible('#docxHeadNote'), 'on dit d\'où vient le plan');
    assert.match(await page.textContent('#docxHeadNote'), /repéré vos titres à leur mise en forme/);
    assert.deepEqual(await page.$$eval('#docxRows .dx-row .dx-title', els => els.map(e => e.textContent)),
      ['INTRODUCTION', 'CHAPITRE 1 : Le fer', '1.1 Les forges', '1.2 Les ingénieurs', 'CHAPITRE 2 : La pierre', '2.1 Les carrières', '2.2 Les maçons', 'CONCLUSION'],
      'ni la page de garde, ni le sommaire, ni la légende de figure, ni la phrase en gras ne sont pris pour des titres');
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => [c.title, c.subsections.map(s => s.title)]),
      [['INTRODUCTION', []], ['CHAPITRE 1 : Le fer', ['1.1 Les forges', '1.2 Les ingénieurs']], ['CHAPITRE 2 : La pierre', ['2.1 Les carrières', '2.2 Les maçons']], ['CONCLUSION', []]]);
    const before = written(d);
    // La suite : quatre paragraphes de plus dans « 2.1 ». Le plan est reconnu, un seul geste.
    await sendDocx(page, 'manuel_v2.docx', 'manuel.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /manuel\.docx synchronisé/.test(t.textContent)), null, { timeout: 15000 });
    assert.equal(await page.isVisible('#docxModal'), false, 'pas d\'aperçu : rien de nouveau dans le plan');
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(written(d), before + 1, 'une page de plus');
    assert.ok(d.activity[TODAY] > 0.5 && d.activity[TODAY] < 1.5, 'journal du jour : ' + d.activity[TODAY]);
    // Un document qui a ses styles de titre n'affiche pas cet avertissement
    await sendDocx(page, 'these.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.equal(await page.isVisible('#docxHeadNote'), false);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Fichier lié (Chrome / Edge) : relu tout seul au retour sur l\'onglet, conservé après rechargement', async () => {
    const uid = 'u_link';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'link@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    const b64 = n => fs.readFileSync(FIX(n)).toString('base64');
    // Un vrai FileSystemFileHandle (stockage privé du navigateur) remplace la fenêtre de choix de fichier
    const installWriter = () => page.evaluate(() => {
      window.__writeDocx = async base64 => {
        const root = await navigator.storage.getDirectory();
        const fh = await root.getFileHandle('these.docx', { create: true });
        const w = await fh.createWritable();
        await w.write(Uint8Array.from(atob(base64), c => c.charCodeAt(0)));
        await w.close();
        return fh;
      };
    });
    await installWriter();
    await page.evaluate(async b => {
      const fh = await window.__writeDocx(b);
      window.showOpenFilePicker = async () => [fh];
    }, b64('these.docx'));
    await begin(page, 'Une thèse', 'drop');
    await page.click('#docxDrop');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await page.waitForFunction(() => document.getElementById('tdPrimary').textContent.includes('Mettre à jour mes pages'));
    assert.match(await page.textContent('#tdCap'), /these\.docx/);
    await page.screenshot({ path: path.join(SHOTS, '21-08-fichier-lie.png') });
    let d = await docOf(page, uid);
    assert.equal(written(d), 10);

    // On écrit dans Word, on enregistre, on revient sur l'onglet : rien à faire
    await page.waitForTimeout(1100);
    await page.evaluate(async b => { await window.__writeDocx(b); }, b64('these_v2.docx'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /synchronisé\s:\s\+1,3\sp\./.test(t.textContent)), null, { timeout: 15000 });
    d = await docOf(page, uid);
    assert.equal(written(d), 11);
    assert.equal(d.activity[TODAY], 1.3);

    // Rechargement : le lien est toujours là, sans rien redemander
    await page.reload();
    await page.waitForSelector('.chapter-card');
    await page.waitForFunction(() => document.getElementById('tdPrimary').textContent.includes('Mettre à jour mes pages'), null, { timeout: 8000 });
    await page.click('#tdPrimary');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Déjà à jour/.test(t.textContent)), null, { timeout: 15000 });
    // Nouveauté dans le document : signalée, jamais appliquée d'office
    await page.waitForTimeout(16000); // délai entre deux passages automatiques
    await installWriter();
    await page.evaluate(async b => { await window.__writeDocx(b); }, b64('these_v3.docx'));
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForFunction(() => /Du nouveau/.test(document.getElementById('tdCap').textContent), null, { timeout: 15000 });
    d = await docOf(page, uid);
    assert.equal(d.chapters[2].subsections.length, 2, 'rien d\'appliqué sans validation');
    await page.click('#tdCap');
    await page.waitForSelector('#docxStep2:not(.hidden)');
    await page.click('#docxApply');
    await page.waitForSelector('#docxModal.hidden', { state: 'attached' });
    d = await docOf(page, uid);
    assert.equal(d.chapters[2].subsections.length, 3);
    // Délier
    await page.evaluate(() => window.openDocxModal());
    await page.click('#linkedList >> text=Délier');
    assert.equal(await page.textContent('#tdPrimary'), '+1 page');
    await page.waitForTimeout(400);
    await page.reload();
    await page.waitForSelector('.chapter-card');
    await page.waitForTimeout(500);
    assert.equal(await page.textContent('#tdPrimary'), '+1 page', 'lien bien supprimé');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Synchro en continu et datée juste : fichier relu sans changer de fenêtre, pages portées au jour de son enregistrement', async () => {
    const C2 = await import(path.join(DIR, '..', 'core.js'));
    const uid = 'u_watch';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'watch@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    const b64 = n => fs.readFileSync(FIX(n)).toString('base64');
    await page.evaluate(() => {
      window.__writeDocx = async base64 => {
        const root = await navigator.storage.getDirectory();
        const fh = await root.getFileHandle('these.docx', { create: true });
        const w = await fh.createWritable();
        await w.write(Uint8Array.from(atob(base64), c => c.charCodeAt(0)));
        await w.close();
        return fh;
      };
    });
    await page.evaluate(async b => { const fh = await window.__writeDocx(b); window.showOpenFilePicker = async () => [fh]; }, b64('these.docx'));
    await begin(page, 'Une thèse', 'drop');
    await page.click('#docxDrop');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    // L'état de la synchro se lit sous le bouton
    await page.waitForFunction(() => /^these\.docx, à jour à \d{1,2} h \d\d$/.test(document.getElementById('tdCap').textContent.replace(/\u00A0/g, ' ')), null, { timeout: 8000 });
    let d = await docOf(page, uid);
    assert.equal(written(d), 10);
    // On écrit dans Word et on enregistre, SANS revenir sur le Journal (il est resté à l'écran, dans une autre fenêtre) :
    // il revérifie le fichier de lui-même
    await page.waitForTimeout(1100);
    await page.evaluate(async b => { await window.__writeDocx(b); }, b64('these_v2.docx'));
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /synchronisé\s:\s\+1,3\sp\./.test(t.textContent)), null, { timeout: 35000 });
    assert.match((await toasts(page)).join('|'), /these\.docx synchronisé : \+1,3 p\. aujourd'hui/);
    d = await docOf(page, uid);
    assert.equal(written(d), 11);
    assert.equal(d.activity[TODAY], 1.3);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Sans fichier lié (Firefox, Safari) : dernière synchro il y a trois jours ; le fichier a été enregistré hier soir,
    // on ne le dépose que ce matin. Les pages sont portées à hier, pas à aujourd'hui.
    const second = await newPage(browser, { user: { uid: 'u_watch2', email: 'watch2@example.com' } });
    const p2 = second.page;
    await p2.goto(BASE);
    await p2.waitForSelector('.onboarding');
    await p2.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(p2, 'these.docx');
    await p2.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await p2.click('#docxApply');
    await p2.waitForSelector('.chapter-card');
    await flush(p2);
    await p2.waitForTimeout(700);
    await p2.evaluate(({ u, day }) => window.__fbStore.remoteSet(`users/${u}/thesis/main`, { docFiles: { these: { at: day } }, updatedAt: new Date().toISOString(), clientId: 'autre-appareil' }), { u: 'u_watch2', day: addDays(TODAY, -3) });
    await p2.waitForTimeout(1900);
    const yesterdayEvening = (() => { const [y, m, dd] = addDays(TODAY, -1).split('-').map(Number); return new Date(y, m - 1, dd, 22, 30).getTime(); })();
    const dropAt = (fixture, ts) => p2.evaluate(async ({ b, ts }) => {
      await window.handleDocxFile(new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], 'these.docx', { lastModified: ts }));
    }, { b: b64(fixture), ts });
    await dropAt('these_v2.docx', yesterdayEvening);
    await p2.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /jour où le fichier/.test(t.textContent)), null, { timeout: 15000 });
    assert.match((await toasts(p2)).join('|'), /these\.docx synchronisé : \+1,3 p\. hier, jour où le fichier a été enregistré/);
    await flush(p2);
    d = await docOf(p2, 'u_watch2');
    assert.equal(d.activity[addDays(TODAY, -1)], 1.3, 'ce qui a été écrit hier est porté à hier');
    assert.ok(!d.activity[TODAY], 'rien aujourd\'hui');
    assert.equal(d.docFiles.these.at, TODAY, 'la synchro, elle, date d\'aujourd\'hui');
    assert.deepEqual(C2.streak(d, TODAY), { count: 1, includesToday: false }, 'la série tient compte du jour réel d\'écriture');
    // Un fichier enregistré aujourd'hui : aujourd'hui, comme toujours
    await dropAt('these_v3.docx', Date.now());
    await p2.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await p2.textContent('#docxCountLbl'), /à mon journal d'aujourd'hui/);
    assert.deepEqual(p2._errors, []);
    await second.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Application installée : « Ouvrir avec » (ordinateur) et « Partager » (téléphone) amènent le document au Journal', async () => {
    // --- « Ouvrir avec » : le système remet le fichier à l'application (launchQueue) ; il reste lié, comme s'il avait été choisi
    const uid = 'u_open';
    let { ctx, page } = await newPage(browser, { user: { uid, email: 'open@example.com' } });
    await ctx.addInitScript(() => { Object.defineProperty(window, 'launchQueue', { configurable: true, value: { setConsumer(fn) { window.__launch = fn; } } }); });
    await page.goto(BASE + '?open=1');
    await page.waitForSelector('.onboarding');
    assert.equal(new URL(page.url()).search, '', 'l\'adresse est nettoyée');
    assert.equal(await page.evaluate(() => typeof window.__launch), 'function', 'l\'application écoute les fichiers remis par le système');
    await page.evaluate(async b64 => {
      const root = await navigator.storage.getDirectory();
      const fh = await root.getFileHandle('these.docx', { create: true });
      const w = await fh.createWritable();
      await w.write(Uint8Array.from(atob(b64), c => c.charCodeAt(0)));
      await w.close();
      window.__launch({ files: [fh] });
    }, fs.readFileSync(FIX('these.docx')).toString('base64'));
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await page.textContent('#docxSummary'), /these\.docx/);
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await page.waitForFunction(() => document.getElementById('tdPrimary').textContent.includes('Mettre à jour mes pages'), null, { timeout: 15000 });
    assert.match(await page.textContent('#tdCap'), /these\.docx/, 'le fichier ouvert reste lié à l\'application');
    assert.equal(written(await docOf(page, uid)), 10);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // --- « Partager » : le service worker reçoit le fichier, le met de côté, et la page le reprend
    const user = { uid: 'u_share', email: 'share@example.com' };
    ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'allow', locale: 'fr-FR', timezoneId: 'Europe/Paris' });
    for (const n of ['app', 'auth', 'firestore']) {
      await ctx.route(`https://www.gstatic.com/firebasejs/10.8.1/firebase-${n}.js`, r => r.fulfill({ contentType: 'application/javascript', body: STUB(`firebase-${n}.js`) }));
    }
    await ctx.addInitScript(({ user, news }) => {
      if (sessionStorage.getItem('__init')) return;
      sessionStorage.setItem('__init', '1');
      localStorage.clear();
      localStorage.setItem('__fbuser', JSON.stringify(user));
      localStorage.setItem('jdb_whatsnew', news);
    }, { user, news: NEWS });
    page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    // (un prédicat asynchrone n'est pas attendu par waitForFunction : on interroge la page nous-mêmes)
    const until = async (fn, timeout = 40000) => { for (const t0 = Date.now(); !(await page.evaluate(fn)); await page.waitForTimeout(200)) if (Date.now() - t0 > timeout) throw new Error('attente dépassée'); };
    await until(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.active && r.active.state === 'activated'); });
    await page.reload();
    await page.waitForSelector('.onboarding');
    assert.equal(await page.evaluate(() => !!navigator.serviceWorker.controller), true, 'la page est servie par le service worker');
    // Une photo demandée est gardée à part des versions, et resservie sans réseau ; rien d'autre n'est téléchargé d'avance
    assert.deepEqual(await page.evaluate(async () => {
      const get = async () => { const r = await fetch('photos/jour.webp'); return [r.ok, (await r.arrayBuffer()).byteLength > 1000]; };
      const first = await get();
      const box = await caches.open('journal-de-bord-photos');
      for (let i = 0; i < 40 && !(await box.match('photos/jour.webp')); i++) await new Promise(r => setTimeout(r, 50));
      const names = (await caches.keys()).filter(n => /^journal-de-bord-\d/.test(n));
      const versioned = (await Promise.all(names.map(async n => (await (await caches.open(n)).keys()).filter(r => /photos\//.test(r.url)).length))).reduce((a, b) => a + b, 0);
      return [first, (await box.keys()).some(r => /jour\.webp$/.test(r.url)), (await box.keys()).some(r => /accueil/.test(r.url)), names.length, versioned];
    }), [[true, true], true, false, 1, 0]);
    await ctx.setOffline(true);
    assert.deepEqual(await page.evaluate(async () => { const r = await fetch('photos/jour.webp', { cache: 'no-store' }); return [r.ok, r.headers.get('content-type')]; }), [true, 'image/webp'], 'hors ligne aussi');
    await ctx.setOffline(false);
    const manifest = JSON.parse(fs.readFileSync(path.join(DIR, '..', 'manifest.json'), 'utf8'));
    assert.deepEqual([manifest.share_target.action, manifest.share_target.method, manifest.share_target.enctype, manifest.share_target.params.files[0].name], ['./?share=1', 'POST', 'multipart/form-data', 'doc']);
    assert.ok(manifest.file_handlers[0].accept['application/pdf'].includes('.pdf'));
    // Le système envoie le fichier, comme le décrit le manifeste : un formulaire en POST vers ./?share=1
    const share = async fill => {
      await page.evaluate(({ action }) => {
        const f = document.createElement('form');
        f.method = 'post'; f.enctype = 'multipart/form-data'; f.action = action; f.id = '__share';
        f.innerHTML = '<input type="file" name="doc" id="__shareFile"><input name="title"><input name="text"><input name="url">';
        document.body.appendChild(f);
      }, { action: manifest.share_target.action });
      await fill();
      await Promise.all([page.waitForNavigation(), page.evaluate(() => document.getElementById('__share').submit())]);
    };
    await share(() => page.setInputFiles('#__shareFile', { name: 'these.docx', mimeType: DOCX, buffer: fs.readFileSync(FIX('these.docx')) }));
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 20000 });
    assert.match(await page.textContent('#docxSummary'), /these\.docx.+12 pages/);
    assert.equal(new URL(page.url()).search, '', 'l\'adresse est nettoyée : un rechargement ne rejoue rien');
    assert.equal(await page.evaluate(() => caches.has('journal-de-bord-partage')), false, 'le fichier mis de côté est effacé dès qu\'il est repris');
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    assert.equal(written(await docOf(page, user.uid)), 10);
    // Le même fichier partagé de nouveau, enrichi : un geste, pas d'aperçu
    await page.waitForTimeout(400);
    await share(() => page.setInputFiles('#__shareFile', { name: 'these.docx', mimeType: DOCX, buffer: fs.readFileSync(FIX('these_v2.docx')) }));
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /these\.docx synchronisé/.test(t.textContent)), null, { timeout: 20000 });
    assert.equal(written(await docOf(page, user.uid)), 11);
    // Un lien partagé (depuis Google Drive, Dropbox…) : il est reconnu ; ici un dossier, refusé avec son explication
    await share(() => page.fill('#__share input[name="text"]', 'Ma thèse https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWxYz012345'));
    await page.waitForSelector('#docxModal:not(.hidden)', { timeout: 20000 });
    await page.waitForFunction(() => { const e = document.getElementById('docxError'); return e && !e.classList.contains('hidden') && e.textContent.length > 10; });
    assert.match(await page.textContent('#docxError'), /dossier/i);
    assert.deepEqual(errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Déposer le fichier n\'importe où dans la page', async () => {
    const uid = 'u_drop';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'drop@example.com' }, store: { [`users/${uid}/thesis/main`]: clone(V1_DOC) } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const drop = async (fixture, name, type) => page.evaluate(async ({ b, name, type }) => {
      const file = new File([Uint8Array.from(atob(b), c => c.charCodeAt(0))], name, { type });
      const dt = new DataTransfer();
      dt.items.add(file);
      window.dispatchEvent(new DragEvent('dragenter', { dataTransfer: dt, bubbles: true }));
      const shown = document.getElementById('dropOverlay').classList.contains('show');
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      return shown;
    }, { b: fs.readFileSync(FIX(fixture)).toString('base64'), name, type });
    assert.equal(await drop('these.docx', 'these.docx', DOCX), true, 'zone de dépôt affichée');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.equal(await page.evaluate(() => document.getElementById('dropOverlay').classList.contains('show')), false);
    // Plan déjà là, document inconnu : on choisit ce qu'on en fait, et l'on peut changer de document
    assert.deepEqual(await page.$$eval('#docxModes input', os => os.map(o => o.value)), ['match', 'replace', 'add', 'chapter']);
    await page.click('#docxModal >> text=Changer de document');
    await page.waitForSelector('#docxStep1:not(.hidden)');
    await page.click('#docxModal >> text=Fermer');
    // Un PDF : message clair, pas d'erreur
    await drop('faux.pdf', 'these.pdf', 'application/pdf');
    await page.waitForSelector('#docxError:not(.hidden)');
    assert.match(await page.textContent('#docxError'), /PDF/);
    assert.deepEqual(page._errors.filter(e => !/document :/.test(e)), []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('PDF (LaTeX, Overleaf, Pages…) : pages exactes, plan par les signets, les balises ou la mise en forme, mise à jour en un geste', async () => {
    const uid = 'u_pdf';
    const sendPdf = (page, fixture, name) => page.setInputFiles('#docxInput', { name: name || fixture, mimeType: 'application/pdf', buffer: fs.readFileSync(FIX(fixture)) });
    let { ctx, page } = await newPage(browser, { user: { uid, email: 'pdf@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    assert.deepEqual(page._requests.filter(u => /vendor\/pdfjs/.test(u)), [], 'le lecteur de PDF n\'est chargé que si l\'on ouvre un PDF');
    await sendPdf(page, 'memoire.pdf');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 30000 });
    assert.match(await page.textContent('#docxSummary'), /memoire\.pdf : 3\s517 mots, 13 pages\. 6 parties détectées, 4 sous-parties\. Comptées dans votre plan : \d+ pages, sans la page de titre, le sommaire ni la bibliographie\./, 'treize pages, sans « environ »');
    assert.equal(await page.inputValue('#docxPages'), '13');
    assert.match(await page.textContent('#docxPagesHint'), /pagination du PDF, exacte · plan lu dans ses signets/);
    const rows = () => page.$$eval('#docxRows .dx-row', rs => rs.map(r => [r.querySelector('.dx-title').textContent, r.querySelector('input').checked, r.querySelector('.dx-meta b').textContent]));
    assert.deepEqual(await rows(), [
      ['Remerciements', false, '1 p.'],
      ['Introduction générale', true, '2 p.'],
      ['Chapitre 1 : État de l’art', true, '4 p.'], ['1.1 Contexte général', true, '2 p.'], ['1.2 Travaux existants', true, '2 p.'],
      ['Chapitre 2 : Méthodologie', true, '3 p.'], ['2.1 Terrain', true, '2 p.'], ['2.2 Entretiens', true, '1 p.'],
      ['Conclusion générale', true, '1 p.'],
      ['Bibliographie', false, '1 p.'],
    ], 'remerciements et bibliographie laissés de côté, comme pour un fichier Word');
    assert.ok(page._requests.some(u => /vendor\/pdfjs\/pdf\.min\.js/.test(u)) && page._requests.some(u => /vendor\/pdfjs\/pdf\.worker\.min\.js/.test(u)), 'lecteur servi par le site lui-même');
    assert.deepEqual(page._requests.filter(u => /pdf/i.test(u) && !u.startsWith(BASE)), [], 'le PDF est lu sans aucun service extérieur');
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => [c.title, c.subsections.length ? c.subsections.map(s => s.writtenPages) : c.writtenPages]),
      [['Introduction générale', 2], ['Chapitre 1 : État de l’art', [2, 2]], ['Chapitre 2 : Méthodologie', [2, 1]], ['Conclusion générale', 1]]);
    let f = d.docFiles.memoire_pdf;
    assert.deepEqual([f.name, f.src, f.pages, f.pv], ['memoire.pdf', 'pdf', 13, 2], 'un PDF est un document à part entière (clé distincte de memoire.docx)');
    assert.ok(f.inclWords > 2900 && f.inclWords < 3400, 'mots des parties suivies : ' + f.inclWords);
    // La suite du travail : le même fichier, cinq paragraphes de plus. Un seul geste, pas d'aperçu.
    await sendPdf(page, 'memoire_v2.pdf', 'memoire.pdf');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /memoire\.pdf synchronisé/.test(t.textContent)), null, { timeout: 30000 });
    assert.match((await toasts(page)).join('|'), /memoire\.pdf synchronisé : \+1,\d p\. aujourd'hui/);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.docFiles.memoire_pdf.pages, 14);
    assert.deepEqual(d.chapters[2].subsections.map(s => s.writtenPages), [2, 2], 'le chapitre 2 passe de trois à quatre pages (2,5 + 1,6 arrondis ensemble)');
    assert.equal(written(d), 11, 'une page de plus au total');
    assert.ok(d.activity[TODAY] > 1 && d.activity[TODAY] < 2, 'journal du jour : au mot près, ' + d.activity[TODAY]);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Sans signets : les titres balisés (export Word « accessible »), sinon la mise en forme. Le même plan.
    for (const [fixture, hint] of [['memoire-balise.pdf', /plan lu dans ses titres balisés/], ['memoire-sans-signets.pdf', /titres repérés d'après la mise en forme, à vérifier/]]) {
      ({ ctx, page } = await newPage(browser, { user: { uid: 'u_pdf2', email: 'pdf2@example.com' } }));
      await page.goto(BASE);
      await page.waitForSelector('.onboarding');
      await page.evaluate(() => { window.showOpenFilePicker = undefined; });
      await sendPdf(page, fixture);
      await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 30000 });
      assert.match(await page.textContent('#docxSummary'), /13 pages\. 6 parties détectées, 4 sous-parties/, fixture);
      assert.match(await page.textContent('#docxPagesHint'), hint);
      assert.deepEqual((await page.$$eval('#docxRows .dx-row .dx-title', els => els.map(e => e.textContent))).slice(1, 5), ['Introduction générale', 'Chapitre 1 : État de l’art', '1.1 Contexte général', '1.2 Travaux existants'], fixture);
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  /* ------------------------------------------------------------ */
  await test('LibreOffice (.odt) : la pagination enregistrée dans le fichier, exacte, comme pour Word', async () => {
    const uid = 'u_odt';
    const ODT = 'application/vnd.oasis.opendocument.text';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'odt@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    // Enregistré par LibreOffice, mise en page terminée : ses sauts de page sont dans le fichier
    await page.setInputFiles('#docxInput', { name: 'memoire.odt', mimeType: ODT, buffer: fs.readFileSync(FIX('memoire.odt')) });
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await page.textContent('#docxSummary'), /memoire\.odt : 3\s610 mots, 13 pages\. 6 parties détectées, 4 sous-parties\. Comptées dans votre plan : \d+ pages, sans la page de titre/, 'treize pages, comme dans LibreOffice, sans « environ »');
    assert.match(await page.textContent('#docxPagesHint'), /pagination enregistrée par LibreOffice, exacte/);
    assert.deepEqual(await page.$$eval('#docxRows .dx-row', rs => rs.map(r => [r.querySelector('.dx-title').textContent, r.querySelector('.dx-meta b').textContent])), [
      ['Remerciements', '1 p.'], ['Introduction générale', '2 p.'],
      ['Chapitre 1 : État de l’art', '4 p.'], ['1.1 Contexte général', '2 p.'], ['1.2 Travaux existants', '2 p.'],
      ['Chapitre 2 : Méthodologie', '3 p.'], ['2.1 Terrain', '2 p.'], ['2.2 Entretiens', '1 p.'],
      ['Conclusion générale', '1 p.'], ['Bibliographie', '1 p.'],
    ], 'les mêmes pages que le PDF du même document');
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    const d = await docOf(page, uid);
    assert.deepEqual([d.docFiles.memoire.src, d.docFiles.memoire.pages], ['word', 13]);
    // Le même document « à plat » (.fodt), sans mise en page enregistrée : une estimation, annoncée comme telle
    await page.setInputFiles('#docxInput', { name: 'brouillon.fodt', mimeType: 'application/vnd.oasis.opendocument.text-flat-xml', buffer: fs.readFileSync(FIX('memoire.fodt')) });
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await page.textContent('#docxSummary'), /brouillon\.fodt : 3\s610 mots, ≈ 9 pages/);
    assert.match(await page.textContent('#docxPagesHint'), /estimation sans mise en page/);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  // Un PDF minimal, comme celui de Google Docs : des pages A4 et un signet par titre (page, hauteur depuis le haut)
  const fakePdf = (pages, marks) => {
    const hex = t => 'FEFF' + [...t].map(c => c.charCodeAt(0).toString(16).padStart(4, '0')).join('').toUpperCase();
    const objs = ['', ''];
    const first = 3;                                 // objets 3 … : les pages
    const out0 = first + pages;                      // racine des signets
    objs[0] = `<< /Type /Catalog /Pages 2 0 R /Outlines ${out0} 0 R >>`;
    objs[1] = `<< /Type /Pages /Count ${pages} /MediaBox [0 0 595.3 841.9] /Kids [${Array.from({ length: pages }, (_, i) => `${first + i} 0 R`).join(' ')}] >>`;
    for (let i = 0; i < pages; i++) objs.push('<< /Type /Page /Parent 2 0 R >>');
    objs.push(`<< /Type /Outlines /First ${out0 + 1} 0 R /Last ${out0 + marks.length} 0 R /Count ${marks.length} >>`);
    marks.forEach((m, i) => objs.push(`<< /Title <${hex(m[0])}> /Parent ${out0} 0 R${i + 1 < marks.length ? ` /Next ${out0 + i + 2} 0 R` : ''} /Dest [${first + m[1]} 0 R /XYZ 72 ${(841.9 - m[2]).toFixed(2)} 0] >>`));
    let s = '%PDF-1.4\n';
    const offs = [];
    objs.forEach((o, i) => { offs.push(s.length); s += `${i + 1} 0 obj\n${o}\nendobj\n`; });
    const xref = s.length;
    s += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n` + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('');
    s += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
    return Buffer.from(s, 'latin1');
  };

  /** Un faux Google Docs : les trois exports (texte, Word, PDF) du document ID, dans l'état que décrit « remote ». */
  const gdocRemote = ID => {
    const TOP = 72;
    const MID = 72 + 697.9 / 2;
    // Position de chaque titre dans le « vrai » document : quinze pages, puis seize après une séance d'écriture
    // (extra : une section de plus avant la conclusion ; tail : la conclusion commence plus loin ; bib : la bibliographie aussi)
    const marksOf = ({ shift, extra = '', tail = 0, bib = 0 }) => [['Ma thèse de test', 0, TOP], ['Introduction générale', 1, TOP], ['Chapitre 1 : État de l’art', 3 + shift, TOP], ['1.1 Contexte général', 3 + shift, MID],
      ['1.2 Travaux existants', 6 + shift, TOP], ['1.2.1 Un sous-sous-titre', 8 + shift, TOP], ['Chapitre 2 : Méthodologie', 9 + shift, TOP], ['2.1 Terrain', 9 + shift, TOP + 69.79],
      ['2.2 Entretiens', 11 + shift, TOP], ...(extra ? [[extra, 12 + shift, TOP]] : []), ['Conclusion générale', 12 + shift + tail, TOP], ['Bibliographie', 13 + shift + tail + bib, TOP]];
    const remote = { file: 'these.docx', pages: 15, shift: 0, extra: '', tail: 0, bib: 0, shared: true, pdf: true, text: null, busy: false };
    const hits = { docx: 0, pdf: 0, txt: 0 };
    const serve = async ctx => ctx.route(u => u.hostname === 'docs.google.com', route => {
      const u = new URL(route.request().url());
      const fmt = u.searchParams.get('format');
      if (!remote.shared || !u.pathname.includes(`/document/d/${ID}/export`)) return route.abort('failed'); // non partagé : Google renvoie vers sa page de connexion
      hits[fmt]++;
      const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Disposition',
        'content-disposition': `attachment; filename="Ma these.${fmt}"; filename*=UTF-8''Ma%20th%C3%A8se.${fmt}` };
      if (remote.busy) return route.fulfill({ status: 429, headers, body: 'trop de demandes' });
      if (fmt === 'docx') return route.fulfill({ status: 200, headers, contentType: DOCX, body: fs.readFileSync(FIX(remote.file)) });
      if (fmt === 'pdf') return remote.pdf ? route.fulfill({ status: 200, headers, contentType: 'application/pdf', body: fakePdf(remote.pages, marksOf(remote)) }) : route.fulfill({ status: 500, headers, body: 'erreur' });
      return route.fulfill({ status: 200, headers, contentType: 'text/plain; charset=utf-8', body: remote.text === null ? 'Texte de ' + remote.file : remote.text });
    });
    return { remote, hits, serve };
  };
  /** Le texte d'un fichier Word de test, tel que Google l'exporterait : un paragraphe par ligne. */
  const docxText = async file => {
    const Z = await import(path.join(DIR, '..', 'zip.js'));
    const xml = await Z.openZip(fs.readFileSync(FIX(file))).text('word/document.xml');
    const plain = t => t.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, '\'').replace(/&amp;/g, '&');
    return '\uFEFF' + [...xml.matchAll(/<w:p[ >][\s\S]*?<\/w:p>/g)]
      .map(m => plain([...m[0].matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map(t => t[1]).join(''))).filter(Boolean).join('\r\n') + '\r\n';
  };

  await test('Google Docs : document lié par son lien, pages exactes, mise à jour en un geste, sur tous les appareils', async () => {
    const uid = 'u_gdoc';
    const ID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd';
    const KEY = 'g_' + ID.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const { remote, hits, serve } = gdocRemote(ID);
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'gdoc@example.com' } });
    await serve(ctx);
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; }); // téléphone, Safari, Firefox : pas de fichier lié possible
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#gdocUrl');
    assert.equal(await page.textContent('#docxAddTitle'), 'Où est votre document\u00A0?');
    assert.match(await page.textContent('#docxDropHow'), /Avec Chrome ou Edge, il resterait lié .* vous le choisirez à nouveau/, 'ici, un fichier ne peut pas rester lié : c\'est dit avant');
    // Le document est resté sur un autre appareil : quoi faire, avec quelle adresse. Tout se replie en refermant
    assert.equal(await page.isVisible('#docxElsewhere p'), false);
    await page.click('#docxElsewhere summary');
    assert.match((await page.textContent('#docxElsewhere')).replace(/\s+/g, ' '), /connectez-vous avec la même adresse, gdoc@example\.com, et choisissez-y votre document/);
    await page.click('#docxElsewhere >> text=commencer sans lui');
    await page.waitForSelector('#docxModal', { state: 'hidden' });
    await page.evaluate(() => window.openDocxModal());
    assert.equal(await page.isVisible('#docxElsewhere p'), false, 'la fenêtre se rouvre repliée');
    // Ce qui n'est pas un lien, ou pas un document texte : on dit quoi coller
    await page.fill('#gdocUrl', 'mon document');
    await page.click('#gdocBox button');
    assert.match(await page.textContent('#docxError'), /Ce n'est pas un lien que le Journal sait lire/);
    await page.fill('#gdocUrl', 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz012345/edit');
    await page.click('#gdocBox button');
    assert.match(await page.textContent('#docxError'), /n'est pas celui d'un document texte \(Google Docs\)/);
    // Document pas encore partagé : on explique le réglage à changer
    remote.shared = false;
    await page.fill('#gdocUrl', `https://docs.google.com/document/d/${ID}/edit`);
    await page.click('#gdocBox button');
    await page.waitForFunction(() => /Tous les utilisateurs disposant du lien/.test(document.getElementById('docxError').textContent), null, { timeout: 15000 });
    assert.equal(await page.inputValue('#gdocUrl'), `https://docs.google.com/document/d/${ID}/edit`, 'le lien reste dans le champ pour réessayer');
    remote.shared = true;
    // Le lien copié depuis la barre d'adresse, avec ses paramètres
    await page.fill('#gdocUrl', `https://docs.google.com/document/d/${ID}/edit?tab=t.0#heading=h.abc123`);
    await page.press('#gdocUrl', 'Enter');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 20000 });
    assert.match(await page.textContent('#docxSummary'), /^Ma thèse : 5\s270 mots, 15 pages\. 5 parties détectées, 4 sous-parties\. Comptées dans votre plan : \d+ pages, sans la page de titre, le sommaire ni la bibliographie\.$/, 'le titre du document et sa vraie pagination');
    assert.equal(await page.inputValue('#docxPages'), '15');
    assert.match(await page.textContent('#docxPagesHint'), /pagination de Google Docs, exacte/);
    await page.screenshot({ path: path.join(SHOTS, '41-01-google-docs.png') });
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Google Doc lié/.test(t.textContent)), null, { timeout: 8000 });
    await flush(page);
    let d = await docOf(page, uid);
    // Les pages de chaque partie viennent des signets du PDF : 2 ; 0,5 + 2,5 ; 3 ; 0,1 + 1,9 ; 1 ; 1
    assert.deepEqual(d.chapters.map(c => (c.subsections.length ? c.subsections.map(s => s.writtenPages) : c.writtenPages)), [2, [3, 3], [2, 1], 1]);
    const f = d.docFiles[KEY];
    assert.deepEqual([f.name, f.gdoc, f.src, f.pages, f.pv, f.k], ['Ma thèse', ID, 'pdf', 15, 2, null]);
    assert.match(f.sig, /^[a-z0-9]+\.[a-z0-9]+$/, 'signature du texte gardée pour savoir s\'il change');
    assert.ok(!JSON.stringify(d).includes('recherche doctorale'), 'le texte du document n\'est jamais enregistré');
    // Le bouton du jour ouvre le document ; à côté de son nom, de quoi le relire tout de suite
    assert.deepEqual([await said(page, 'tdWrite'), await page.isVisible('#tdPrimary'), await said(page, 'tdSync')], ['Ouvrir mon document', false, 'Vérifier']);
    assert.match(await page.textContent('#tdCap'), /Ma thèse/);
    assert.deepEqual([hits.docx, hits.pdf], [1, 1]);
    assert.ok(hits.txt >= 1);
    // Rien n'a changé dans le document : on ne relit que son texte (léger), pas le fichier ni le PDF.
    // (Le texte, lui, est relu régulièrement par le suivi en direct : on ne compte pas ses lectures.)
    await page.click('#tdSync');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Déjà à jour/.test(t.textContent)), null, { timeout: 15000 });
    assert.deepEqual([hits.docx, hits.pdf], [1, 1]);
    assert.ok(hits.txt >= 2);
    // On a écrit dans Google Docs : un geste, pas d'aperçu
    Object.assign(remote, { file: 'these_v2.docx', pages: 16, shift: 1 });
    await page.waitForTimeout(400);
    await page.click('#tdSync');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Ma thèse synchronisé\s:\s\+1,5\sp\./.test(t.textContent)), null, { timeout: 20000 });
    assert.equal(await page.isVisible('#docxModal'), false);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.docFiles[KEY].pages, 16);
    assert.equal(written(d), 13, 'une page de plus, lue dans le PDF');
    assert.equal(d.activity[TODAY], 1.49, '600 mots de plus, à 403 mots par page dans ce document');
    assert.deepEqual([hits.docx, hits.pdf], [2, 2]);
    // PDF indisponible (document très lourd, Google qui peine) : la mise en page du fichier prend le relais
    Object.assign(remote, { file: 'these_v3.docx', pdf: false });
    await page.waitForTimeout(400);
    await page.click('#tdSync');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 20000 });
    assert.match(await page.textContent('#docxPagesHint'), /calculé d'après la mise en page/);
    assert.match(await page.textContent('#docxSummary'), /≈ 14 pages/);
    await page.click('#docxModal >> text=Changer de document');
    assert.equal(await page.textContent('#docxAddTitle'), 'Ajouter un document, ou en changer');
    assert.match(await page.textContent('#linkedList'), /Ma thèse.*Google Docs · synchro : aujourd'hui · 16 p\./s);
    assert.equal(await page.getAttribute('#linkedList a.lk-btn', 'href'), `https://docs.google.com/document/d/${ID}/edit`);
    await page.click('#docxModal >> text=Fermer');
    // Le partage a été retiré : message clair, rien n'est perdu
    remote.shared = false;
    await page.click('#tdSync');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Tous les utilisateurs disposant du lien/.test(t.textContent)), null, { timeout: 15000 });
    assert.equal(written(await docOf(page, uid)), 13);
    assert.deepEqual(page._errors.filter(e => !/Google Docs|Failed to load resource|net::ERR/.test(e)), []);
    await ctx.close();

    // Un autre appareil (un téléphone) : le lien est dans le compte, il n'y a rien à refaire
    Object.assign(remote, { shared: true, pdf: true, file: 'these_v2.docx' });
    const other = await newPage(browser, { user: { uid, email: 'gdoc@example.com' }, store: { [`users/${uid}/thesis/main`]: d }, viewport: { width: 390, height: 844 } });
    await serve(other.ctx);
    await other.page.goto(BASE);
    await other.page.waitForSelector('.chapter-card');
    await other.page.waitForSelector('#tdWrite:not(.hidden)', { timeout: 8000 });
    assert.match(await other.page.textContent('#tdCap'), /Ma thèse/);
    // Délier : le plan et les pages restent, le document n'est plus relu
    await other.page.evaluate(() => window.openDocxModal());
    await other.page.click('#linkedList >> text=Délier');
    await other.page.waitForFunction(() => document.getElementById('tdPrimary').textContent.trim() === '+1 page');
    await flush(other.page);
    const d2 = await docOf(other.page, uid);
    assert.deepEqual(d2.docFiles, {});
    assert.equal(written(d2), 13);
    assert.ok(d2.chapters.every(c => !c.docFile && c.subsections.every(s => !s.docFile)), 'les parties ne sont plus rattachées au document');
    await other.page.click('.toast .toast-act'); // Annuler
    await other.page.waitForSelector('#tdWrite:not(.hidden)');
    await other.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Google Docs en direct : les mots s\'affichent pendant qu\'on écrit, les pages entrent au journal quand on pose le stylo', async () => {
    const uid = 'u_direct';
    const ID = '1DiReCtAbCdEfGhIjKlMnOpQrStUvWxYz012345-_dIr';
    const KEY = 'g_' + ID.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const { remote, hits, serve } = gdocRemote(ID);
    const texts = {};
    for (const f of ['these.docx', 'these_v2.docx', 'these_v4.docx', 'these_v5.docx', 'these_v6.docx']) texts[f] = await docxText(f);
    const put = (file, pages, shift, more = {}) => Object.assign(remote, { file, pages, shift, extra: '', tail: 0, bib: 0, ...more, text: texts[file] });
    put('these.docx', 15, 0);
    // SHOTS=dossier [SHOTS_VIEW=390x844] : garde une image de la carte « Aujourd'hui » à chaque étape, pour relire le rendu
    const view = (process.env.SHOTS_VIEW || '1280x900').split('x').map(Number);
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'direct@example.com' }, viewport: { width: view[0], height: view[1] } });
    const shot = async name => {
      if (!process.env.SHOTS) return;
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => { t.style.visibility = 'hidden'; }));
      await page.locator('section.today').screenshot({ path: path.join(process.env.SHOTS, `direct-${view[0]}-${name}.png`) });
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => { t.style.visibility = ''; }));
    };
    await serve(ctx);
    // On compte les métronomes d'arrière-plan (un Worker) que l'appli lance et arrête
    await ctx.addInitScript(() => {
      const W = window.Worker;
      window.__workers = 0;
      window.Worker = function (...a) { window.__workers++; const w = new W(...a); const stop = w.terminate.bind(w); w.terminate = () => { window.__workers--; stop(); }; return w; };
    });
    // Un mardi soir, 21 h, à l'horloge du navigateur : elle avance toute seule, et on la fait sauter au besoin
    await page.clock.install({ time: new Date('2026-12-15T21:00:00+01:00') });
    const DAY = '2026-12-15';
    const NEXT = '2026-12-16';
    const jump = async ms => { await page.clock.fastForward(ms); await page.waitForTimeout(250); };
    const until = async (fn, what) => {
      for (let i = 0; i < 100; i++) { if (await fn()) return; await page.waitForTimeout(100); }
      assert.fail('délai dépassé : ' + what);
    };
    const clean = t => t.replace(/[\u00A0\u202F]/g, ' ').replace(/\s+/g, ' ').trim();
    const live = () => page.evaluate(() => {
      const b = document.getElementById('tdLive');
      if (b.classList.contains('hidden')) return null;
      const t = sel => { const e = b.querySelector(sel); return e ? e.textContent.replace(/[\u00A0\u202F]/g, ' ').replace(/\s+/g, ' ').trim() : ''; };
      return { state: t('.live-head b'), doc: t('.live-doc'), num: t('.live-num'), more: t('.live-more'), goal: t('.live-goal'), ask: t('.live-ask span'), on: b.classList.contains('is-live') };
    });
    const ring = () => said(page, 'tdSay');
    const fr1 = n => String(Math.round(n * 10) / 10).replace('.', ',');
    const start = () => page.evaluate(k => window.liveStart(k), KEY);   // le clic sur « Ouvrir mon document », sans ouvrir Google Docs

    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#gdocUrl');
    await page.fill('#gdocUrl', `https://docs.google.com/document/d/${ID}/edit`);
    await page.press('#gdocUrl', 'Enter');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 20000 });
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    // Une page par jour : c'est l'objectif que la personne s'est donné, et que le bandeau rappellera
    await page.evaluate(u => window.__fbStore.remoteSet(`users/${u}/thesis/main`, { dailyGoal: 1, updatedAt: new Date(Date.now() + 1000).toISOString(), clientId: 'autre-appareil' }), uid);
    await until(async () => (await said(page, 'tdSay')) === 'Une page à écrire.', 'objectif du jour');
    // Le geste pour s'y mettre : le document s'ouvre dans un autre onglet, le Journal se met à l'écoute
    assert.equal(await page.isVisible('#tdWrite'), true);
    assert.equal(clean(await page.textContent('#tdWrite')), 'Ouvrir mon document');
    assert.deepEqual([await page.getAttribute('#tdWrite', 'href'), await page.getAttribute('#tdWrite', 'target')], [`https://docs.google.com/document/d/${ID}/edit`, '_blank']);
    assert.equal(await live(), null, 'pas de bandeau tant qu\'on n\'écrit pas');
    await jump(5000);
    await until(async () => hits.txt >= 2, 'première lecture du suivi');
    await start();
    let L = await live();
    assert.deepEqual([L.state, L.doc, L.on], ['À l\'écoute', 'Ma thèse', false]);
    assert.match(L.more, /^Écrivez dans votre document : vos mots s'affichent ici/);
    await shot('1-ecoute');

    // Les 120 premiers mots, dans la conclusion : le bandeau dit ce qu'il reste pour l'objectif du jour, en mots
    const lines = texts['these.docx'].split('\n');
    const concl = lines.findIndex(l => /^Conclusion/.test(l.trim()));
    assert.ok(concl > 0, 'la conclusion du document d\'essai');
    lines.splice(concl + 1, 0, `${Array.from({ length: 120 }, (_, i) => `ajout${i}`).join(' ')}.`);
    Object.assign(remote, { text: lines.join('\n') });
    await jump(10000);
    await until(async () => { const x = await live(); return x && x.state === 'En direct'; }, 'premiers mots');
    L = await live();
    assert.match(L.num, /^\+120 mots depuis 21 h 0\d$/);
    const left = Math.round(((1 - 120 / (await docOf(page, uid)).docFiles[KEY].wpp) * (await docOf(page, uid)).docFiles[KEY].wpp) / 10) * 10;
    assert.equal(L.goal, `Encore ${left} mots environ pour l'objectif du jour.`);

    // On en est à 600 mots : dix secondes plus tard, le Journal les montre (les mots passés entre deux lectures ne laissent pas de trace)
    put('these_v2.docx', 16, 1);
    await jump(10000);
    await until(async () => { const x = await live(); return x && x.state === 'En direct'; }, 'séance détectée');
    L = await live();
    assert.deepEqual([L.doc, L.on, L.ask], ['Ma thèse', true, '']);
    assert.match(L.num, /^\+600 mots depuis 21 h 0\d$/);
    assert.match(await page.title(), /\+600 mots · Le Journal de Bord$/);
    // Les pages pas encore au journal comptent déjà dans l'objectif du jour : une estimation, d'après les mots par page du document
    const est = fr1(600 / (await docOf(page, uid)).docFiles[KEY].wpp);
    assert.ok(['1,5', '1,6'].includes(est), est);
    assert.equal(await ring(), `C'est fait : ${est} page.`);
    assert.match(await page.textContent('#weekDays .wk-day.today'), new RegExp(`${est}$`), 'la case du jour aussi');
    assert.equal(((await docOf(page, uid)).activity || {})[DAY], undefined, 'pas encore au journal');
    assert.equal(L.goal, '', 'objectif atteint : la carte le dit déjà, le bandeau ne le répète pas');
    assert.deepEqual([hits.docx, hits.pdf], [1, 1], 'le document entier n\'est pas relu à chaque mot');
    await shot('2-direct');
    // Le Journal passe en arrière-plan (on écrit dans l'autre onglet) : un métronome garde le rythme des relectures
    assert.equal(await page.evaluate(() => window.__workers), 0);
    await page.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange')); });
    assert.equal(await page.evaluate(() => window.__workers), 1);
    await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange')); });
    await until(async () => (await page.evaluate(() => window.__workers)) === 0, 'métronome arrêté au retour');

    // On pose le stylo : quarante-cinq secondes plus tard, le document est relu en entier, sans bruit
    await jump(20000);
    await jump(30000);
    await until(async () => hits.docx === 2 && hits.pdf === 2, 'relecture complète');
    await until(async () => ((await docOf(page, uid)).activity || {})[DAY] > 0, 'pages au journal');
    let d = await docOf(page, uid);
    assert.equal(d.activity[DAY], 1.49);
    assert.equal(written(d), 13, 'une page de plus, lue dans le PDF');
    assert.ok(!(await toasts(page)).some(t => /synchronisé/.test(t)), 'pendant une séance, pas de message à chaque relecture');
    L = await live();
    assert.match(L.num, /^\+600 mots depuis/, 'la séance garde son total');
    assert.equal(await ring(), 'C\'est fait : 1,5 page.', 'l\'estimation a laissé la place au chiffre exact');
    assert.match(clean(await page.textContent('#tdCap')), /^Ma thèse, à jour à 21 h 0\d$/);
    assert.ok(!JSON.stringify(d).includes('recherche doctorale'), 'le texte du document n\'est jamais enregistré');

    // On reprend : une phrase retravaillée, un passage coupé. Le bandeau le dit, le journal aussi
    put('these_v4.docx', 16, 1);
    await jump(10000);
    await until(async () => / coupés/.test((await live()).more), 'coupe vue en direct');
    L = await live();
    assert.match(L.num, /^\+600 mots depuis/);
    assert.match(L.more, /^10 retravaillés · 50 coupés · 1 min d'écriture$/);
    await shot('3-coupes');
    await jump(60000);
    await jump(60000);
    await until(async () => hits.docx === 3, 'deuxième relecture complète');
    await until(async () => ((await docOf(page, uid)).cuts || {})[DAY] > 0, 'coupes au journal');
    d = await docOf(page, uid);
    assert.deepEqual([d.activity[DAY], d.cuts[DAY]], [1.36, 0.13], '50 mots de moins : le total baisse, les pages écrites restent');
    // Une séance, une ligne dans l'historique des synchros : ses relectures s'y additionnent
    assert.deepEqual(d.syncLog.map(e => e.x), ['new', ''], JSON.stringify(d.syncLog));
    assert.match(d.syncLog[1].s, /^21:0\d$/);
    assert.ok(d.syncLog[1].t.slice(11) > d.syncLog[1].s, JSON.stringify(d.syncLog[1]));
    assert.deepEqual([d.syncLog[1].a, d.syncLog[1].u, d.syncLog[1].ww, d.syncLog[1].rw, d.syncLog[1].cw, d.syncLog[1].f], [1.36, 0.13, 600, 10, 50, d.docFiles[KEY].fp]);
    assert.equal(await ring(), 'C\'est fait : 1,5 page.', 'couper ne retire rien à ce qu\'on a écrit');
    assert.match((await live()).more, /^10 retravaillés · 50 coupés/, 'les chiffres de la séance sont ceux du journal');

    // Vingt minutes sans rien écrire : la séance est terminée, son temps d'écriture est au journal
    await jump(20 * 60000 + 30000);
    await until(async () => (await live()).state === 'Séance terminée', 'fin de séance');
    L = await live();
    assert.match(L.more, /^\+600 mots, 10 retravaillés, 50 coupés en \d min\.$/);
    assert.doesNotMatch(await page.title(), /mots ·/);
    await shot('4-terminee');
    await flush(page);
    await jump(1500);
    d = await docOf(page, uid);
    assert.equal(d.time[DAY].length, 2, 'un moment d\'écriture : son début et sa fin, en secondes depuis minuit');
    assert.ok(d.time[DAY][0] >= 21 * 3600 && d.time[DAY][1] - d.time[DAY][0] >= 60 && d.time[DAY][1] - d.time[DAY][0] < 180, JSON.stringify(d.time));
    await page.evaluate(() => window.openAgenda());
    assert.match(clean(await page.textContent('#agDay .ag-done')), /^1,5 p\. ?écrite ?0,1 p\. coupée ?Corriger$/);
    assert.match(clean(await page.textContent('#agDay')), /1 min d'écriture/);
    await backHome(page);
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#syncLogLast');
    assert.match(clean(await page.textContent('#syncLogLast')), /^Ma thèse, aujourd'hui de 21 h 0\d à 21 h 0\d, en direct : \+1,5 p\. écrite, 0,1 p\. coupée au journal d'aujourd'hui, \+550 mots\..*Annuler la dernière relecture$/);
    await page.evaluate(() => window.closeModal('docxModal'));
    const seen = await page.evaluate(u => JSON.parse(localStorage.getItem('jdb_live_' + u) || '{}'), uid);
    assert.deepEqual(Object.keys(seen), [KEY]);
    assert.deepEqual(Object.keys(seen[KEY]).sort(), ['at', 'sig'], 'sur l\'appareil : une signature et une heure, jamais le texte');

    // Écrit à 23 h 58, ordinateur refermé aussitôt, rouvert le lendemain matin : les pages vont au jour où on les a écrites
    await jump(new Date('2026-12-15T23:57:50+01:00').getTime() - await page.evaluate(() => Date.now()));
    await page.waitForTimeout(600);
    await start();
    await jump(3000);
    put('these_v5.docx', 17, 1, { bib: 1 });
    await jump(10000);
    await until(async () => { const x = await live(); return x && x.state === 'En direct'; }, 'séance du soir');
    assert.match((await live()).num, /^\+300 mots depuis 23 h 5\d$/);
    const docxBefore = hits.docx;
    await jump(8 * 3600000 + 2 * 60000);
    await until(async () => hits.docx === docxBefore + 1, 'relecture du lendemain');
    await until(async () => (await toasts(page)).some(t => /synchronisé/.test(t)), 'message du lendemain');
    assert.ok((await toasts(page)).some(t => /^Ma thèse synchronisé : \+0,8 p\. hier, jour où vous l'avez écrit · Conclusion générale/.test(clean(t))), JSON.stringify(await toasts(page)));
    d = await docOf(page, uid);
    assert.deepEqual([d.activity[DAY], d.activity[NEXT]], [2.12, undefined], '300 mots de plus, portés à la veille');
    assert.equal(await live(), null, 'la séance d\'hier ne s\'affiche plus');

    // Un nouveau titre pendant la séance : les mots s'affichent, les pages attendent qu'on valide le plan
    await start();
    await jump(3000);
    put('these_v6.docx', 18, 1, { extra: '2.3 Analyse des données', tail: 1, bib: 1 });
    await jump(10000);
    await until(async () => { const x = await live(); return x && x.state === 'En direct'; }, 'séance du matin');
    await jump(60000);
    await jump(45000);
    await until(async () => /vérifier/.test(await page.textContent('#tdCap')), 'plan à vérifier');
    L = await live();
    assert.match(L.num, /^\+504 mots depuis 8 h 0\d$/);
    assert.match(L.ask, /^Du nouveau dans le plan de votre document/);
    assert.match(await page.title(), /^Plan à vérifier · \+504 mots · Le Journal de Bord$/);
    assert.equal(await ring(), 'C\'est fait : 1,3 page.', 'en attendant, les pages comptent déjà pour l\'objectif du jour');
    assert.equal(((await docOf(page, uid)).activity || {})[NEXT], undefined);
    await shot('5-plan');
    await page.click('#tdLive .live-ask button');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 20000 });
    assert.match(clean(await page.textContent('#docxSummary')), /^Ma thèse : 6 624 mots, 18 pages\./);
    await page.click('#docxApply');
    await until(async () => ((await docOf(page, uid)).activity || {})[NEXT] > 0, 'pages du matin au journal');
    await page.waitForTimeout(400);
    d = await docOf(page, uid);
    L = await live();
    assert.deepEqual([d.activity[NEXT], L.ask, L.state], [1.26, '', 'En direct']);
    assert.match(L.num, /^\+504 mots depuis/);
    assert.match(await page.title(), /^✓ Objectif du jour · \+504 mots · Le Journal de Bord$/);
    assert.equal(await ring(), 'C\'est fait : 1,3 page.');
    assert.match(clean(await page.textContent('#tdCap')), /^Ma thèse, à jour à 8 h 0\d$/);
    assert.ok(d.chapters.some(c => c.subsections.some(x => x.title === '2.3 Analyse des données')), 'la nouvelle section est au plan');

    // Google ne répond plus : on espace les lectures, et on ne s'en inquiète qu'au bout de trois échecs de suite
    remote.busy = true;
    await jump(61000);
    await jump(21000);
    assert.match(clean(await page.textContent('#tdCap')), /à jour à/, 'deux lectures ratées ne disent rien');
    await jump(41000);
    await until(async () => /lien illisible/.test(await page.textContent('#tdCap')), 'panne signalée');
    remote.busy = false;
    await jump(81000);
    await until(async () => /à jour à/.test(await page.textContent('#tdCap')), 'lecture rétablie');
    assert.deepEqual(page._errors.filter(e => !/Google Docs|Failed to load resource|net::ERR/.test(e)), []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Dropbox : fichier lié par son lien de partage, relu tout seul, sur tous les appareils ; liens refusés avec une explication', async () => {
    const uid = 'u_dbx';
    const SHARE = 'https://www.dropbox.com/scl/fi/m9glhahs4vqurgqr3tp7o/Ma%20th%C3%A8se.docx?rlkey=jeiam6bpfmw4ky2g5ndwbc6js&st=abcd1234&dl=0';
    const DL = 'https://dl.dropboxusercontent.com/scl/fi/m9glhahs4vqurgqr3tp7o/Ma%20th%C3%A8se.docx?rlkey=jeiam6bpfmw4ky2g5ndwbc6js&dl=1';
    const PDF_DL = 'https://dl.dropboxusercontent.com/s/09ctqeg1hd9soi2/memoire.pdf?dl=1';
    const remote = { file: 'these.docx', up: true };
    const hits = { HEAD: 0, GET: 0 };
    const serve = ctx => ctx.route(u => u.hostname === 'dl.dropboxusercontent.com' || u.hostname === 'www.dropbox.com', route => {
      const req = route.request();
      const url = req.url();
      // www.dropbox.com redirige sans autoriser la lecture : le Journal ne doit jamais s'y adresser
      if (!remote.up || (url !== DL && url !== PDF_DL)) return route.abort('failed');
      const pdf = url === PDF_DL;
      if (!pdf) hits[req.method()]++;
      const body = fs.readFileSync(FIX(pdf ? 'memoire.pdf' : remote.file));
      const name = pdf ? 'memoire.pdf' : 'Ma%20th%C3%A8se.docx';
      const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Accept-Ranges, Content-Disposition, Content-Encoding, Content-Length, Content-Range',
        'content-disposition': `attachment; filename="document"; filename*=UTF-8''${name}`, 'cache-control': 'max-age=60' };
      if (req.method() === 'HEAD') return route.fulfill({ status: 200, headers: { ...headers, 'content-length': String(body.length) }, contentType: pdf ? 'application/pdf' : 'application/binary', body: '' });
      return route.fulfill({ status: 200, headers, contentType: pdf ? 'application/pdf' : 'application/binary', body });
    });
    let { ctx, page } = await newPage(browser, { user: { uid, email: 'dbx@example.com' } });
    await serve(ctx);
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#gdocUrl');
    // Ce qu'un navigateur ne peut pas lire est refusé avec la marche à suivre
    for (const [link, msg] of [
      ['https://www.dropbox.com/scl/fo/6y7hlsyisit2rb0bjepzh/AKOfmeyr?rlkey=x&dl=0', /mène à un dossier/],
      ['https://1drv.ms/w/s!AbCdEfGh', /OneDrive et SharePoint ne laissent pas un site lire/],
      ['https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/view?usp=sharing', /fichier stocké dans Google Drive, pas à un document Google Docs/],
      ['https://www.overleaf.com/read/abcdefgh', /téléchargez le PDF/],
    ]) {
      await page.fill('#gdocUrl', link);
      await page.click('#gdocBox button');
      assert.match(await page.textContent('#docxError'), msg, link);
    }
    // Le lien de partage Dropbox, tel qu'on le copie
    await page.fill('#gdocUrl', SHARE);
    await page.press('#gdocUrl', 'Enter');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 20000 });
    assert.match(await page.textContent('#docxSummary'), /^Ma thèse\.docx : 5\s270 mots, ≈ 12 pages\. 5 parties détectées, 4 sous-parties/, 'le nom du fichier vient de Dropbox');
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Fichier lié/.test(t.textContent)), null, { timeout: 8000 });
    assert.match((await toasts(page)).join('|'), /Fichier lié : vos pages se mettront à jour toutes seules, sur tous vos appareils/);
    await flush(page);
    let d = await docOf(page, uid);
    const key = Object.keys(d.docFiles)[0];
    assert.match(key, /^u_[a-z0-9]+$/);
    let f = d.docFiles[key];
    assert.deepEqual([f.name, f.url, f.src, f.pv, f.gdoc], ['Ma thèse.docx', DL, 'layout', 2, null], 'on garde l\'adresse lisible du fichier, pas le lien d\'origine');
    assert.match(f.sig, /^\d+\.[a-z0-9]+$/, 'signature légère : la taille du fichier');
    assert.deepEqual(hits, { HEAD: 1, GET: 1 });
    const pages1 = written(d);
    assert.equal(await page.textContent('#wordBtn'), 'Mettre à jour mes pages');
    await page.evaluate(() => window.openDocxModal());
    assert.match(await page.textContent('#linkedList .lk-meta'), /lié par son lien \(Dropbox\) · synchro : aujourd'hui · 12 p\./);
    assert.equal(await page.getAttribute('#linkedList a.lk-btn', 'href'), 'https://www.dropbox.com/scl/fi/m9glhahs4vqurgqr3tp7o/Ma%20th%C3%A8se.docx?rlkey=jeiam6bpfmw4ky2g5ndwbc6js&dl=0', '« Ouvrir » mène à la page Dropbox du fichier');
    await page.click('#docxModal >> text=Fermer');
    // À la demande, le fichier est relu en entier : rien n'a changé
    await page.click('#wordBtn');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Déjà à jour/.test(t.textContent)), null, { timeout: 15000 });
    assert.deepEqual(hits, { HEAD: 2, GET: 2 });
    // On a écrit (le fichier a grossi) : au retour dans le Journal, une vérification légère puis la mise à jour, sans rien demander
    remote.file = 'these_v2.docx';
    await page.reload();
    await page.waitForSelector('.chapter-card');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Ma thèse\.docx synchronisé/.test(t.textContent)), null, { timeout: 20000 });
    assert.match((await toasts(page)).join('|'), /Ma thèse\.docx synchronisé : \+1,\d p\. aujourd'hui/);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(written(d), pages1 + 1, 'une page de plus');
    assert.notEqual(d.docFiles[key].sig, f.sig);
    assert.deepEqual(hits, { HEAD: 3, GET: 3 });
    await ctx.close();

    // Un autre appareil (téléphone) : le document est déjà lié, rien n'a changé, une seule requête légère
    ({ ctx, page } = await newPage(browser, { user: { uid, email: 'dbx@example.com' }, store: { [`users/${uid}/thesis/main`]: d }, viewport: { width: 390, height: 844 } }));
    await serve(ctx);
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    await page.waitForTimeout(1500);
    assert.deepEqual(hits, { HEAD: 4, GET: 3 }, 'fichier inchangé : pas de nouveau téléchargement');
    // Lien coupé (partage désactivé) : on le dit, les pages ne bougent pas
    remote.up = false;
    await page.evaluate(() => window.wordAction());
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Le Journal n'a pas pu lire ce lien/.test(t.textContent)), null, { timeout: 15000 });
    assert.equal(written(await docOf(page, uid)), pages1 + 1);
    remote.up = true;
    // Un PDF sur Dropbox : pages exactes, lu directement depuis son lien
    await page.evaluate(() => window.openDocxModal());
    await page.fill('#gdocUrl', 'https://www.dropbox.com/s/09ctqeg1hd9soi2/memoire.pdf?dl=0');
    await page.click('#gdocBox button');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 30000 });
    assert.match(await page.textContent('#docxSummary'), /^memoire\.pdf : 3\s517 mots, 13 pages/);
    assert.match(await page.textContent('#docxPagesHint'), /pagination du PDF, exacte · plan lu dans ses signets/);
    assert.deepEqual(page._errors.filter(e => !/Lien :|Failed to fetch|net::ERR/.test(e)), []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Un fichier par chapitre : « Ajouter un chapitre », nombre de pages corrigé et retenu, document oublié', async () => {
    const uid = 'u_ajout';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'ajout@example.com' }, store: { [`users/${uid}/thesis/main`]: clone(V1_DOC) } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    assert.equal(await page.isVisible('#wordChange'), false, 'pas encore de document : rien à changer');
    // Un fichier dont rien ne correspond au plan, et dont le nom dit « chapitre »
    await sendDocx(page, 'chapitre-methodo.docx', 'chapitre-5-resultats.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.equal(await page.isChecked('#docxModes input[value="add"]'), true, 'proposé comme un chapitre de plus');
    assert.equal(await page.inputValue('#docxNewTitle'), 'Chapitre 5 resultats');
    await page.fill('#docxNewTitle', 'Chapitre 5 : Résultats');
    assert.deepEqual(await page.$$eval('#docxRows .dx-row', rs => rs.map(r => [r.querySelector('.dx-title').textContent, r.querySelector('input[type=checkbox]').checked])),
      [['Chapitre 5 : Résultats', true], ['Terrain', true], ['Entretiens', true], ['Bibliographie', false]]);
    assert.match(await page.textContent('#docxRows .dx-ch .dx-map'), /nouveau chapitre/);
    assert.equal(await page.textContent('#docxApply'), 'Ajouter ce chapitre');
    // Les autres choix restent à portée de main
    await page.check('#docxModes input[value="chapter"]');
    assert.ok(await page.isVisible('#docxScope'));
    assert.match(await page.textContent('#docxRows .dx-ch .dx-map'), /ce fichier = ce chapitre/);
    await page.check('#docxModes input[value="match"]');
    assert.deepEqual(await page.$$eval('#docxRows .dx-ch .dx-title', els => els.map(e => e.textContent)), ['Terrain', 'Entretiens', 'Bibliographie']);
    await page.check('#docxModes input[value="add"]');
    assert.equal(await page.inputValue('#docxNewTitle'), 'Chapitre 5 : Résultats', 'le titre saisi est gardé');
    // « Ce document fait N pages » : mon fichier en fait 8 dans ma mise en page à moi
    assert.equal(await page.inputValue('#docxPages'), '4');
    await page.fill('#docxPages', '8');
    assert.match(await page.textContent('#docxPagesHint'), /corrigé par vous, retenu pour ce document/);
    assert.match(await page.textContent('#docxSummary'), /1\s823 mots, 8 pages\./, 'plus de « ≈ » : c\'est moi qui le dis');
    assert.deepEqual(await page.$$eval('#docxRows .dx-meta b', els => els.map(e => e.textContent)), ['6 p.', '4 p.', '2 p.', '2 p.']);
    await page.screenshot({ path: path.join(SHOTS, '41-02-ajouter-chapitre.png') });
    await page.click('#docxApply');
    await page.waitForFunction(() => document.querySelectorAll('.chapter-card').length === 5);
    await flush(page);
    let d = await docOf(page, uid);
    const ch = d.chapters[4];
    assert.deepEqual([ch.title, ch.subsections.map(s => [s.title, s.writtenPages])], ['Chapitre 5 : Résultats', [['Terrain', 4], ['Entretiens', 2]]]);
    assert.equal(written(d), 6 + 20 + 12 + 6, 'les autres chapitres n\'ont pas bougé');
    let f = d.docFiles.chapitre_5_resultats;
    assert.deepEqual([f.scope, f.k, f.pages, f.src], [ch.id, 2, 8, 'layout'], 'ce fichier est désormais ce chapitre, et sa correction est retenue');
    assert.equal(await page.isVisible('#wordChange'), true, '« Changer de document » est proposé près du bouton de synchro');
    // Même fichier, un peu plus tard : reconnu, déjà à jour
    await page.waitForTimeout(400);
    await sendDocx(page, 'chapitre-methodo.docx', 'chapitre-5-resultats.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Déjà à jour/.test(t.textContent)), null, { timeout: 15000 });
    // « Changer de document » : la liste, avec de quoi revoir ou oublier
    await page.click('#wordChange');
    await page.waitForSelector('#linkedBox:not(.hidden)');
    assert.match(await page.textContent('#linkedList'), /chapitre-5-resultats\.docx.*fichier · synchro : aujourd'hui · 8 p\./s);
    await page.click('#linkedList >> text=Oublier');
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual(d.docFiles, {});
    assert.equal(d.chapters[4].subsections[0].writtenPages, 4, 'le plan et les pages restent');
    assert.ok(!d.chapters[4].docFile && !d.chapters[4].subsections[0].docFile);
    assert.equal(await page.isVisible('#linkedBox'), false);
    // Annuler : le document revient, avec sa correction
    await page.click('.toast .toast-act');
    await flush(page);
    d = await docOf(page, uid);
    f = d.docFiles.chapitre_5_resultats;
    assert.deepEqual([f.scope, f.k], [d.chapters[4].id, 2]);
    assert.equal(d.chapters[4].docFile, 'chapitre_5_resultats');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Journal : journée de terrain, joker, période hors rédaction (le tout facultatif)', async () => {
    const C = await import(path.join(DIR, '..', 'core.js'));
    const uid = 'u_vie';
    const ALL = [0, 1, 2, 3, 4, 5, 6];
    const base = () => Object.assign(clone(V1_DOC), { version: 2, writingDays: ALL, trackedSince: addDays(TODAY, -20), deadline: addDays(TODAY, 200), marginDays: 0,
      activity: { [addDays(TODAY, -1)]: 1, [addDays(TODAY, -2)]: 1 }, journal: {}, docFiles: {}, docIgnore: [] });
    let { ctx, page } = await newPage(browser, { user: { uid, email: 'vie@example.com' }, store: { [`users/${uid}/thesis/main`]: base() } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    assert.equal(await page.textContent('#tdStreak'), '2');
    // Une journée de terrain : pas de pages, mais une journée de thèse. « détailler », puis « Autre chose que des pages ? »
    const other = async () => {
      await page.click('#tdCap');
      await page.waitForSelector('#logModal:not(.hidden)');
      await page.click('#logAltBtn');
    };
    await other();
    assert.equal(await page.textContent('#logTitle'), 'Ma journée de thèse');
    assert.equal(await page.isVisible('#logWrite'), false);
    assert.deepEqual(await page.$$eval('#logKinds .kind-chip', els => els.map(e => e.textContent)),
      ['Terrain', 'Lectures', 'Analyse, données', 'Colloque, séminaire', 'Formation', 'Article, publication', 'Enseignement', 'Point avec ma direction', 'Administratif']);
    await page.click('#logModal >> text=Enregistrer');
    assert.match((await toasts(page)).join('|'), /Choisissez ce que vous avez fait/);
    await page.click('#logKinds >> text=Terrain');
    assert.equal(await page.getAttribute('#logKinds [data-kind="terrain"]', 'aria-checked'), 'true');
    assert.equal(await page.isDisabled('#logJokerBtn'), false);
    await page.fill('#logNote', 'Entretiens à Tournon');
    await page.click('#logModal >> text=Enregistrer');
    await page.waitForSelector('#logModal.hidden', { state: 'attached' });
    assert.match((await toasts(page)).join('|'), /Terrain : noté dans votre journal · 3 jours de suite/);
    assert.equal(await page.textContent('#tdStreak'), '3', 'la journée de terrain prolonge la série');
    assert.deepEqual([await said(page, 'tdSay'), await said(page, 'tdSub')], ['C\'est noté.', 'Terrain : une journée de travail, même sans une ligne écrite.']);
    assert.match(await page.getAttribute('#weekDays .wk-day.today', 'aria-label'), /terrain/i, 'la semaine le montre');
    await openAgenda(page);
    assert.match(await page.textContent('#agDay'), /Terrain\s*Entretiens à Tournon/);
    assert.match(await page.textContent('#agNotes .je'), /Terrain\s*Entretiens à Tournon/);
    assert.match(await page.getAttribute(cell(TODAY), 'aria-label'), /aujourd'hui, Terrain/);
    assert.match(await page.getAttribute(cell(TODAY), 'class'), /\bl1\b/, 'une journée de travail sans pages se voit dans le mois');
    await backHome(page);
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([d.journal[TODAY][0].k, d.journal[TODAY][0].p, d.journal[TODAY][0].n], ['terrain', 0, 'Entretiens à Tournon']);
    assert.ok(!d.activity[TODAY], 'aucune page inventée');
    assert.equal(written(d), 6 + 20 + 12, 'le plan ne bouge pas');
    // On a travaillé aujourd'hui : pas besoin de joker
    await other();
    assert.equal(await page.isDisabled('#logJokerBtn'), true);
    assert.match(await page.textContent('#logJokerHint'), /pas besoin de joker/);
    // « Des pages » reste là, comme avant
    await page.click('#logAlt >> text=Revenir aux pages écrites');
    assert.equal(await page.textContent('#logTitle'), 'J\'ai écrit');
    assert.ok(await page.isVisible('#logSection'));
    assert.equal(await page.isVisible('#logJokerRow'), false);
    await page.keyboard.press('Escape');
    // Retirer la journée : la série retombe à 2
    await openAgenda(page);
    await page.click('#agDay [data-ag="note-off"]');
    await page.waitForFunction(() => document.getElementById('tdStreak').textContent === '2');
    assert.doesNotMatch(await page.textContent('#agDay'), /Terrain/);
    await backHome(page);
    assert.match((await toasts(page)).join('|'), /Journée retirée du journal/);

    // Le joker : une journée off, la série ne casse pas (un par semaine)
    await other();
    assert.match(await page.textContent('#logJokerHint'), /sans casser votre série\. Un par semaine/);
    await page.click('#logJokerBtn');
    await page.waitForSelector('#logModal.hidden', { state: 'attached' });
    assert.match((await toasts(page)).join('|'), /Joker posé/);
    assert.equal(await said(page, 'tdSay'), 'Joker posé.');
    assert.equal(await page.textContent('#tdStreak'), '2', 'le joker ne prolonge pas la série, il la garde');
    await openAgenda(page);
    assert.match(await page.textContent('#agDay'), /Joker/);
    assert.match(await page.getAttribute(cell(TODAY), 'aria-label'), /joker/);
    await backHome(page);
    await other();
    assert.equal(await page.isDisabled('#logJokerBtn'), true);
    assert.match(await page.textContent('#logJokerHint'), /Joker déjà posé ce jour-là/);
    await page.keyboard.press('Escape');
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.journal[TODAY].filter(e => e.k === 'joker').length, 1);
    assert.equal(d.journal[TODAY].find(e => e.k === 'joker').s, '~joker', 'le genre est aussi écrit là où les anciennes versions le gardent');
    assert.deepEqual(C.streak(d, addDays(TODAY, 1)), { count: 2, includesToday: false }, 'demain, la série sera toujours là');
    await ctx.close();

    // Un appareil resté ouvert en ancienne version a réenregistré le journal : il a effacé « k », pas « s ». Rien n'est perdu.
    ({ ctx, page } = await newPage(browser, { user: { uid: 'u_vie3', email: 'vie3@example.com' }, store: { 'users/u_vie3/thesis/main': Object.assign(base(), {
      journal: { [addDays(TODAY, -3)]: [{ p: 0, s: '~terrain', n: 'Archives', m: 0, t: '10:00' }], [TODAY]: [{ p: 0, s: '~joker', n: '', m: 0, t: '09:00' }] } }) } }));
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    assert.equal(await said(page, 'tdSay'), 'Joker posé.');
    await openAgenda(page, addDays(TODAY, -3));
    assert.match(await page.textContent('#agNotes'), /Terrain\s*Archives/);
    assert.match(await page.textContent('#agDay'), /Terrain\s*Archives/);
    await openAgenda(page);
    assert.match(await page.textContent('#agDay'), /Joker/);
    assert.equal(await page.locator(`${cell(TODAY)} use[href="#i-coffee"]`).count(), 1, 'la tasse du joker, dans sa case');
    await backHome(page);
    assert.equal(await page.textContent('#tdStreak'), '3', 'terrain il y a trois jours, pages ensuite, joker aujourd\'hui');
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Une période hors rédaction (colloque) : le rythme à tenir se recalcule, le jour est « off »
    ({ ctx, page } = await newPage(browser, { user: { uid: 'u_vie2', email: 'vie2@example.com' }, store: { 'users/u_vie2/thesis/main': { ...base(), startDate: null, sessionsOn: true, defis: { won: ['2026-S40'], off: false }, activity: Object.fromEntries(Array.from({ length: 18 }, (_, i) => [addDays(TODAY, -i - 8), 0.8])) } } }));
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    // Le compte derrière la réponse : ce qu'il faut écrire par semaine
    const need = async () => {
      await page.click('#heroWhy');
      const t = (await page.textContent('#whyRows > div:first-child dd')).replace(/\u00A0/g, ' ');
      await page.click('#whyModal >> text=Fermer');
      return t;
    };
    const before = await need();
    assert.match(before, /^\d+(,\d)? pages? par semaine, soit environ (?:\d+(,\d)? pages?|une demi-page) par jour d'écriture/);
    const plannedToday = '#weekDays .wk-day.today .wk-c.plan';
    assert.equal(await page.locator(plannedToday).count(), 1, 'aujourd\'hui est un jour d\'écriture');
    await openAgenda(page);
    await page.click('#agTools [data-ag="add"][data-v="pause"]');
    await page.selectOption('#agPauseKind', 'colloque');
    await page.fill('#agPauseFrom', TODAY);
    // Une fin avant le début est refusée, la saisie reste en place
    await page.fill('#agPauseTo', addDays(TODAY, -1));
    await page.click('#agTools .ag-form button[type="submit"]');
    assert.match((await toasts(page)).join('|'), /La fin de la pause vient avant son début/);
    assert.equal(await said(page, 'agPauseSaid'), 'Rien n\'est attendu ces jours-là, et votre série est gardée.', 'des dates à l\'envers n\'annoncent aucun effet');
    // Ce que la pause demande aux autres jours se lit avant de l'ajouter, et se redit une fois ajoutée : les mêmes nombres
    await page.fill('#agPauseTo', addDays(TODAY, 59));
    const cost = /il faudra (.+) au lieu de (\d+(?:,\d)?)\.$/.exec(await said(page, 'agPauseSaid'));
    assert.ok(cost, await said(page, 'agPauseSaid'));
    await page.click('#agTools .ag-form button[type="submit"]');
    assert.ok((await toasts(page)).some(x => x.replace(/[\u00A0\u202F]/g, ' ').includes(`Pause ajoutée. Il faut désormais ${cost[1]} par jour d'écriture au lieu de ${cost[2]}.`)), (await toasts(page)).join('|'));
    assert.match(await page.textContent('#agDay'), /Colloque\s*du .+ au .+/);
    assert.match(await page.getAttribute(cell(TODAY), 'class'), /\bpause\b/, 'la pause se voit dans le mois');
    await backHome(page);
    // Pendant la pause, rien n'est attendu, et cela se lit d'un coup d'œil
    const [paused, , ] = await heroSays(page);
    assert.match(paused, /^En pause jusqu'au \d{1,2}(er)? \S+( \d{4})?\.$/);
    assert.equal((await heroSays(page))[1], 'Colloque : rien n\'est attendu d\'ici là, et votre série est gardée.');
    assert.equal(await said(page, 'tdSay'), 'Rien à écrire aujourd\'hui.');
    assert.equal(await page.isVisible('#heroWhy'), false);
    assert.equal(await page.locator(plannedToday).count(), 0, 'jour marqué comme un jour sans écriture');
    await flush(page);
    d = await docOf(page, 'u_vie2');
    assert.deepEqual(d.pauses, [{ from: TODAY, to: addDays(TODAY, 59), kind: 'colloque' }]);
    assert.equal(C.forecast(d, { total: 115, written: 38 }, TODAY).writingDaysLeft, 201 - 60);
    // On la retire : tout revient
    await openAgenda(page);
    await page.click('#agDay [data-ag="pause-off"]');
    assert.match((await toasts(page)).join('|'), /Pause retirée/);
    await backHome(page);
    assert.equal(await need(), before, 'le même compte qu\'avant');
    await flush(page);
    assert.deepEqual((await docOf(page, 'u_vie2')).pauses, []);

    // Le défi de la semaine ne se propose plus ; ceux que l'on avait relevés restent dans le compte
    await openAgenda(page);
    assert.equal(await page.isVisible('#dfWeek'), false);
    assert.deepEqual((await docOf(page, 'u_vie2')).defis, { won: ['2026-S40'], off: false });
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  // L'agenda : un seul calendrier, et les mêmes gestes sur les deux écrans
  const agFlat = x => x.replace(/[\s\u00A0\u202F]+/g, ' ').trim();
  // Un mercredi, en fin de matinée : la séance du jour est passée
  const AG_DAY = '2026-12-16';
  const agPlan = () => Object.assign(clone(V1_DOC), { version: 2, trackedSince: '2026-11-20', deadline: '2027-09-30', writingDays: [1, 2, 3, 4, 5], sessionsOn: true,
    activity: { '2026-12-14': 2, '2026-12-15': 1.5 }, journal: { '2026-12-14': [{ p: 2, s: 's2', n: 'Bonne séance à la BU', m: 0, t: '10:00' }] } });
  for (const tel of [false, true]) await test(`Agenda sur ${tel ? 'téléphone' : 'ordinateur'} : un seul calendrier, séances d'un geste, dates, pauses, notes, clavier, Google Agenda et fichier`, async () => {
    const uid = tel ? 'u_agtel' : 'u_agenda';
    const { ctx, page } = await newPage(browser, { ...(tel ? { viewport: { width: 390, height: 844 }, touch: true } : { viewport: { width: 1440, height: 900 } }),
      user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: agPlan() } });
    await page.clock.install({ time: new Date(`${AG_DAY}T11:20:00+01:00`) });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const text = async sel => agFlat(await page.innerText(sel));      // comme à l'écran : un bloc par ligne
    const saved = async () => { await page.clock.runFor(1200); return docOf(page, uid); };      // le temps que l'enregistrement parte
    const hash = () => page.evaluate(() => location.hash);

    // 1. L'accueil y mène : une ligne sous la semaine, et chaque jour de la semaine
    assert.equal(await text('#tdNextTxt'), 'Prochaine séance demain à 9 h');
    await page.click('#weekDays .wk-day >> nth=0');
    await page.waitForSelector(cell('2026-12-14'));
    assert.equal(await text('#agDay'), 'Lundi 14 décembre 2 p. écrites Corriger Bonne séance à la BU +2 p. · Revue de la littérature › 2.2 Débats Compléter ce jour');
    await page.goBack();
    await page.waitForSelector('#viewThese:not(.hidden)');
    await page.click('#tdNext');
    await page.waitForSelector('#viewAgenda:not(.hidden)');
    assert.deepEqual([await hash(), await text('#agHead .ag-month'), await page.locator('#agGrid .ag-cell').count()], ['#agenda', 'Décembre 2026', 35]);
    assert.equal(await page.getAttribute('[data-view="agenda"]:visible', 'aria-current'), 'page');
    assert.equal(await text('#agLead'), 'Prochaine séance demain à 9 h. Dépôt dans 288 jours.');

    // 2. Le mois : les pages écrites, les séances prévues, et ce qui s'annonce à voix haute
    const says = k => page.getAttribute(cell(k), 'aria-label').then(agFlat);
    const val = k => page.$eval(cell(k), el => { const v = el.querySelector('.ag-val'); return v ? v.textContent.replace(/[\s\u00A0\u202F]+/g, ' ').trim() : ''; });
    assert.deepEqual(await Promise.all(['2026-12-14', '2026-12-15', '2026-12-17', '2026-12-19'].map(val)), ['2 p.', '1,5 p.', '', ''], 'l\'heure habituelle ne se répète pas dans chaque case');
    const cls = async k => (await page.getAttribute(cell(k), 'class')).replace(/ (sel|today)\b/g, '');
    assert.deepEqual([await cls('2026-12-14'), await cls('2026-12-15'), await cls('2026-12-17')], ['ag-cell l4', 'ag-cell l3', 'ag-cell plan'], 'deux pages, une page et demie : la couleur suit le nombre');
    // Les totaux : la semaine au bout de sa ligne, le mois à côté de son nom
    const sums = () => page.$$eval('#agGrid .ag-row7 .ag-sum:not(.ag-wd)', els => els.map(e => e.textContent));
    assert.deepEqual([await sums(), await text('#agHead .card-sub')], [['', '', '3,5', '', ''], '3,5 pages'], 'une semaine sans rien ne montre pas de zéro');
    assert.equal(await says('2026-12-14'), 'Lundi 14 décembre, +2 p. écrites, une note');
    assert.equal(await says('2026-12-17'), 'Jeudi 17 décembre, séance à 9 h');
    assert.equal(await cls('2026-12-11'), 'ag-cell', 'un jour d\'écriture resté vide n\'a rien à se reprocher');
    const fits = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(await fits() <= 0, 'pas de défilement horizontal');
    await page.screenshot({ path: path.join(SHOTS, `62-01-agenda${tel ? '-tel' : ''}.png`), fullPage: true });

    // 3. Un jour : déplacer sa séance, la retirer, changer d'avis
    await page.click(cell('2026-12-17'));
    assert.match(await text('#agDay'), /^Demain ?jeudi 17 décembre ?9 h ?Séance d'écriture ?1 h 30 ?Modifier/);
    await page.click('#agDay >> text=Modifier');
    assert.equal(await page.inputValue('#agSesTime'), '09:00');
    await page.fill('#agSesTime', '14:30');
    await page.selectOption('#agSesDur', '60');
    let d = await saved();
    assert.deepEqual(d.sessions, [{ d: '2026-12-17', t: '14:30', m: 60 }]);
    assert.equal(await val('2026-12-17'), '14 h 30');
    await page.click('#agDay >> text=Retirer la séance');
    assert.match(await text('#agDay'), /Pas de séance ce jour-là/);
    assert.equal(await val('2026-12-17'), '');
    d = await saved();
    assert.deepEqual([d.sessions, d.pauses], [[], [{ from: '2026-12-17', to: '2026-12-17', kind: 'autre' }]], 'un jour sans séance ne casse pas la série');
    await page.click('.toast >> text=Annuler');
    d = await saved();
    assert.deepEqual([d.sessions, d.pauses], [[{ d: '2026-12-17', t: '14:30', m: 60 }], []]);

    // 4. Une séance un samedi, une date à soi
    await page.click(cell('2026-12-19'));
    assert.match(await text('#agDay'), /^Samedi 19 décembre ?Rien de prévu\./);
    await page.click('#agDay >> text=Séance');
    d = await saved();
    assert.deepEqual(d.sessions, [{ d: '2026-12-17', t: '14:30', m: 60 }, { d: '2026-12-19', t: '09:00', m: 90 }]);
    await page.click('#agHead [aria-label="Mois suivant"]');
    assert.deepEqual([await text('#agHead .ag-month'), await text('#agHead .link-btn')], ['Janvier 2027', 'Aujourd\'hui']);
    await page.click(cell('2027-01-12'));
    // Un rendez-vous s'ajoute sous le mois, sur le jour choisi ou un autre ; puis on s'y retrouve
    await page.click('#agTools [data-ag="add"][data-v="date"]');
    assert.equal(await page.inputValue('#agDateDay'), '2027-01-12', 'le jour choisi est déjà rempli');
    await page.fill('#agDateDay', '2026-12-30');
    await page.fill('#agDateDay', '2027-01-12');
    await page.fill('#agDateName', 'Rendre le chapitre 2');
    await page.fill('#agDateTime', '10:00');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('.toast', { hasText: 'Rendre le chapitre 2' }).locator('text=Me le rappeler').count(), 1, 'le rappel se propose au bon moment');
    assert.match(await text('#agDay'), /10 h ?Rendre le chapitre 2/);
    // En toutes lettres dans la case sur ordinateur ; un repère sur téléphone, et le détail sous le mois
    assert.equal(await text(`${cell('2027-01-12')} .ag-tag`), tel ? '' : 'Rendre le chapitre 2');
    assert.equal(await says('2027-01-12'), 'Mardi 12 janvier, séance à 9 h, Rendre le chapitre 2');
    d = await saved();
    assert.deepEqual(d.dates, [{ d: '2027-01-12', t: '10:00', n: 'Rendre le chapitre 2' }]);
    await page.click('#agHead >> text=Aujourd\'hui');
    assert.equal(await text('#agHead .ag-month'), 'Décembre 2026');

    // 5. « Choisir mes jours » : les jours, l'heure, la durée, et un horaire par jour. Tout s'enregistre au fil des gestes
    const settle = async fn => { await page.click('#dfHero [data-df="settings"]'); await page.waitForSelector('#defiModal:not(.hidden)'); await fn(); await page.click('#defiModal .modal-actions .btn'); await page.waitForSelector('#defiModal.hidden', { state: 'attached' }); };
    await settle(() => page.click('#dfSet .day-chip[title="samedi"]'));
    assert.deepEqual([await cls('2026-12-12'), await cls('2026-12-26')], ['ag-cell', 'ag-cell plan'], 'le samedi compte à partir de maintenant');
    // Une séance retirée un mercredi, puis tous les mercredis, puis une séance remise ce jour-là : une seule réponse à l'écran
    await page.click(cell('2026-12-23'));
    await page.click('#agDay >> text=Modifier');
    await page.click('#agDay >> text=Retirer la séance');
    await settle(() => page.click('#dfSet .day-chip[title="mercredi"]'));
    await page.click('#agDay [data-ag="session-on"]');
    assert.doesNotMatch(await text('#agDay'), /Pas de séance/);
    d = await saved();
    assert.deepEqual([d.sessions.map(x => x.d), d.pauses], [['2026-12-17', '2026-12-19', '2026-12-23'], []]);
    await page.click('#agDay >> text=Retirer la séance');
    d = await saved();
    assert.deepEqual([d.sessions.map(x => x.d), d.pauses], [['2026-12-17', '2026-12-19'], []]);
    await settle(async () => {
      await page.fill('#dfTime', '08:30');
      await page.click('#dfSet [data-df="dur"][data-v="120"]');
      d = await saved();
      assert.deepEqual([d.writingDays, d.sessionTime, d.sessionMinutes, d.slots], [[1, 2, 4, 5, 6], '08:30', 120, []]);
      assert.deepEqual(d.daysFrom.map(Boolean), [false, false, false, false, false, false, true], 'le samedi ajouté ne compte qu\'à partir d\'aujourd\'hui');
      await page.click('#dfSet >> text=Un horaire différent selon les jours');
      assert.deepEqual(await page.$$eval('#dfSet .ag-slot-day', els => els.map(e => e.textContent)), ['Lundi', 'Mardi', 'Jeudi', 'Vendredi', 'Samedi']);
      await page.fill('#dfSet [data-set="time"][data-v="5"]', '14:00');
      await page.selectOption('#dfSet [data-set="dur"][data-v="5"]', '45');
      await page.screenshot({ path: path.join(SHOTS, `62-03-regler${tel ? '-tel' : ''}.png`) });
    });
    assert.deepEqual([await says('2026-12-21'), await says('2026-12-18')], ['Lundi 21 décembre, séance à 8 h 30', 'Vendredi 18 décembre, séance à 14 h']);
    assert.equal(await cls('2026-12-23'), 'ag-cell', 'le mercredi n\'est plus un jour d\'écriture');
    d = await saved();
    assert.deepEqual([d.sessionTime, d.sessionMinutes, d.slots], ['08:30', 120, [{ d: 5, t: '14:00', m: 45 }]],
      'l\'horaire propre à un jour est enregistré en objets : la base refuse un tableau dans un tableau');
    assert.equal(d.daily.on, false, 'choisir ses jours n\'engage à aucun défi');
    // Une pause : les séances s'effacent du mois, la période se retient
    await page.click('#agTools [data-ag="add"][data-v="pause"]');
    await page.fill('#agPauseFrom', '2026-12-24');
    await page.fill('#agPauseTo', '2027-01-03');
    await page.click('#agTools .ag-form button[type="submit"]');
    assert.deepEqual([await says('2026-12-22'), /séance/.test(await says('2026-12-24'))], ['Mardi 22 décembre, séance à 8 h 30', false]);
    assert.match(await cls('2026-12-24'), /\bpause\b/);
    assert.match(await text('#agDay'), /^Jeudi 24 décembre/, 'le premier jour de la pause est sous les yeux');
    d = await saved();
    assert.equal(d.pauses.length, 1);
    assert.deepEqual([d.pauses[0].from, d.pauses[0].to], ['2026-12-24', '2027-01-03']);

    // 6. Un jour passé se complète : le jour s'écrit en toutes lettres, la case et la série suivent
    await page.click(cell('2026-12-11'));
    await page.click('#agDay >> text=Compléter ce jour');
    await page.waitForSelector('#logModal:not(.hidden)');
    assert.deepEqual([await text('#logDayOther'), await page.inputValue('#logPages'), await page.isVisible('#logDaySeg')], ['Vendredi 11 décembre', '0', false]);
    await page.fill('#logPages', '2');
    await page.fill('#logNote', 'Oublié de noter.');
    await page.click('#logModal .btn-primary');
    await page.waitForSelector('#logModal.hidden', { state: 'attached' });
    d = await saved();
    assert.deepEqual([d.activity['2026-12-11'], d.journal['2026-12-11'][0].n, d.activity[AG_DAY]], [2, 'Oublié de noter.', undefined]);
    assert.equal(await val('2026-12-11'), '2 p.');
    assert.deepEqual([await sums(), await text('#agHead .card-sub')], [['', '2', '3,5', '', ''], '5,5 pages'], 'les totaux suivent');
    assert.deepEqual(await page.$$eval('#agNotes .je-text', els => els.map(e => e.textContent)), ['Bonne séance à la BU', 'Oublié de noter.'], 'mes notes du mois, la plus récente d\'abord');

    // 7. Au clavier : d'un jour à l'autre, d'une semaine à l'autre, d'un mois à l'autre
    await page.focus(cell('2026-12-11'));
    const at = async key => { await page.keyboard.press(key); return page.evaluate(() => document.activeElement.dataset.v); };
    assert.deepEqual([await at('ArrowRight'), await at('ArrowDown'), await at('Home'), await at('End'), await at('PageDown'), await at('ArrowUp'), await at('PageUp')],
      ['2026-12-12', '2026-12-19', '2026-12-14', '2026-12-20', '2027-01-20', '2027-01-13', '2026-12-13']);
    assert.equal(await page.locator('#agGrid .ag-cell[tabindex="0"]').count(), 1, 'une seule case dans l\'ordre de tabulation');
    assert.match(await text('#agDay'), /^Dimanche 13 décembre/);

    // 8. Vers l'agenda du téléphone ou de l'ordinateur (les messages de passage s'effacent d'abord)
    await page.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove()));
    await page.click('#agTools [data-ag="export"]');
    await page.waitForSelector('#calendarModal:not(.hidden)');
    assert.equal(await text('#calSummary'), 'Vos séances reviennent chaque semaine : le lundi, le mardi, le jeudi et le samedi à 8 h 30 ; le vendredi à 14 h.');
    assert.deepEqual([await page.isVisible('#calMore'), await page.isVisible('#calStep'), await page.isVisible('#calState')], [false, false, false], 'la suite ne s\'affiche qu\'après le premier événement');
    // Le rappel n'est promis que là où il est sûr : dans le fichier
    assert.equal(await text('#calHint'), 'Google Agenda ouvre un événement déjà rempli, et vous prévient comme pour vos autres événements. Le fichier contient tout, avec un rappel dix minutes avant.');
    await page.click('#calOpts summary');
    await page.selectOption('#calAlarm', '30');
    assert.match(await text('#calHint'), /Le fichier contient tout, avec un rappel une demi-heure avant\.$/);
    await page.check('#calIncSync');
    await page.selectOption('#calMeetWeeks', '6');
    assert.equal(await page.isChecked('#calIncMeet'), true, 'choisir un intervalle coche le rappel');
    assert.match(await text('#calSyncLbl'), /^Bilan de la semaine/, 'sans document à déposer : un bilan plutôt qu\'un point d\'étape');
    // Google ouvre un événement par lien : les séances d'abord, le reste proposé ensuite
    const go = new URL(await page.getAttribute('#calGoogle', 'href'));
    assert.equal(go.origin + go.pathname + go.searchParams.get('action'), 'https://calendar.google.com/calendar/renderTEMPLATE');
    assert.match(go.searchParams.get('recur'), /^RRULE:FREQ=WEEKLY;BYDAY=MO,TU,TH,SA;UNTIL=\d{8}T235959Z$/);
    assert.equal(go.searchParams.get('dates'), '20261217T083000/20261217T103000');
    await page.$eval('#calGoogle', a => { a.addEventListener('click', e => e.preventDefault()); a.click(); });
    await page.waitForSelector('#calMore:not(.hidden)');
    const more = await page.$$eval('#calGoogleList li:not(.cal-gnote)', ls => ls.map(l => [l.querySelector('span').textContent.replace(/[\u00A0\u202F]/g, ' '), l.querySelector('a').href]));
    assert.deepEqual(more.map(x => x[0]), ['Séances le lundi, le mardi, le jeudi et le samedi à 8 h 30', 'Séances le vendredi à 14 h', 'Séance du 17 déc.', 'Séance du 19 déc.', 'Rendre le chapitre 2, 12 janv. 2027', 'Dépôt, 30 sept. 2027', 'Bilan de la semaine', 'Mes pages à ma direction, toutes les 6 semaines']);
    assert.match(await text('#calMore'), /Google garde les séances pendant vos pauses ; le fichier, lui, les saute\./);
    const q = i => new URL(more[i + 1][1]).searchParams;
    assert.match(q(0).get('recur'), /^RRULE:FREQ=WEEKLY;BYDAY=FR;UNTIL=\d{8}T235959Z$/);
    assert.equal(q(1).get('dates'), '20261217T143000/20261217T153000');
    assert.match(q(5).get('recur'), /;BYDAY=SA;/, 'le bilan suit la dernière séance de la semaine');
    assert.match(q(6).get('recur'), /^RRULE:FREQ=WEEKLY;INTERVAL=6;BYDAY=SA;UNTIL=\d{8}T235959Z$/);
    await page.screenshot({ path: path.join(SHOTS, `62-02-vers-mon-agenda${tel ? '-tel' : ''}.png`) });
    // Le fichier contient tout, et saute les jours de pause comme ceux qui ont leur propre séance
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#calFile')]);
    const ics = fs.readFileSync(await dl.path(), 'utf8').replace(/\r\n /g, '');
    const events = ics.split('BEGIN:VEVENT').slice(1);
    assert.equal(events.length, 2 + 2 + 1 + 1 + 1 + 1, 'deux séries, deux séances posées, une date, bilan, direction, dépôt');
    const serie = events.find(e => /BYDAY=MO,TU,TH,SA/.test(e));
    const skipped = [...serie.matchAll(/(\d{8})T083000/g)].map(m => m[1]).filter(x => x !== '20261217').concat(/EXDATE[^\r]*20261217/.test(serie) ? ['20261217'] : []);
    assert.ok(['20261217', '20261219', '20261224', '20261226', '20261228', '20261229', '20261231', '20270102'].every(x => skipped.includes(x)), `jours sautés : ${skipped}`);
    assert.ok(!skipped.includes('20261222') && !skipped.includes('20270104'));
    assert.equal((ics.match(/TRIGGER:-PT30M/g) || []).length, 4);
    assert.match(ics, /RRULE:FREQ=WEEKLY;INTERVAL=6;BYDAY=SA;UNTIL=/);
    assert.match(ics, /SUMMARY:Rendre le chapitre 2/);
    await page.click('#calendarModal >> text=Fermer');
    d = await saved();
    assert.deepEqual([d.alarmMin, d.meetWeeks], [30, 6], 'le rappel et l\'envoi sont retenus pour la prochaine fois');

    // 9. Rechargée, la page rouvre sur l'agenda, avec tout ce qu'on y a mis
    await page.reload();
    await page.waitForSelector(cell('2026-12-17'));
    assert.deepEqual([await hash(), await val('2026-12-17'), await val('2026-12-19'), await val('2026-12-18')], ['#agenda', '14 h 30', '9 h', '']);
    assert.equal(await says('2026-12-18'), 'Vendredi 18 décembre, séance à 14 h');
    await page.click(tel ? '.tabbar [data-view="these"]' : '.sidebar [data-view="these"]');
    assert.equal(await text('#tdNextTxt'), 'Prochaine séance demain à 14 h 30');
    assert.deepEqual(page._dialogs, []);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Données : horaires refusés par la base en 4.1.0 repris depuis l\'appareil, sans fausse réparation', async () => {
    let d;
    // Réparation : en 4.1.0, l'horaire propre à un jour faisait refuser tous les enregistrements suivants. Le serveur n'a
    // donc ni cet horaire ni les journées notées depuis ; la copie tenue sur l'appareil, si. À l'ouverture, on les reprend.
    const lost = { uid: 'u_lost', email: 'lost@example.com' };
    const server = Object.assign(clone(V1_DOC), { version: 2, trackedSince: addDays(TODAY, -30), sessionTime: '09:00', sessionMinutes: 90, writingDays: [1, 2, 3, 4, 5],
      activity: { [addDays(TODAY, -6)]: 2 }, journal: { [addDays(TODAY, -6)]: [{ p: 2, s: 'c1', n: 'Avant', m: 0, t: '10:00' }] }, docFiles: {}, docIgnore: [] });
    const local = { slots: [[5, '14:00', 120]], sessionTime: '09:00', writingDays: [1, 2, 3, 4, 5],
      activity: { [addDays(TODAY, -6)]: 5, [addDays(TODAY, -2)]: 3 },
      journal: { [addDays(TODAY, -2)]: [{ p: 3, s: 'c1', n: 'Jamais arrivé au serveur', m: 0, t: '18:00' }] } };
    const rec = await newPage(browser, { user: lost, store: { [`users/${lost.uid}/thesis/main`]: server } });
    await rec.ctx.addInitScript(({ k, v }) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, { k: `jdb_v2_${lost.uid}`, v: JSON.stringify(local) });
    await rec.page.goto(BASE);
    await rec.page.waitForSelector('.chapter-card');
    await rec.page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(x => /retrouvés sur cet appareil/.test(x.textContent)), null, { timeout: 8000 });
    await flush(rec.page);
    d = await docOf(rec.page, lost.uid);
    assert.deepEqual(d.slots, [{ d: 5, t: '14:00', m: 120 }], 'l\'horaire retrouvé est enregistré, sous une forme que la base accepte');
    assert.equal(d.activity[addDays(TODAY, -2)], 3, 'la journée que le serveur n\'avait jamais reçue');
    assert.equal(d.activity[addDays(TODAY, -6)], 2, 'ce que le serveur connaît n\'est pas écrasé');
    assert.equal(d.journal[addDays(TODAY, -2)][0].n, 'Jamais arrivé au serveur');
    assert.equal(d.journal[addDays(TODAY, -6)][0].n, 'Avant');
    assert.deepEqual(JSON.parse(await rec.page.evaluate(k => localStorage.getItem(k), `jdb_v2_${lost.uid}`)).slots, [{ d: 5, t: '14:00', m: 120 }], 'la copie locale est réécrite sous la nouvelle forme');
    // Rechargement : plus rien à réparer, pas de message
    await rec.page.reload();
    await rec.page.waitForSelector('.chapter-card');
    await rec.page.waitForTimeout(2200);
    assert.equal((await toasts(rec.page)).filter(x => /retrouvés/.test(x)).length, 0);
    assert.deepEqual(rec.page._errors, []);
    await rec.ctx.close();
    // Pas de fausse réparation : depuis la 5.0, la copie locale garde l'horaire en objets. Un horaire effacé depuis un autre
    // appareil (le serveur n'en a plus) ne revient donc pas, et aucune journée supprimée ailleurs ne ressuscite.
    const calm = { uid: 'u_calm', email: 'calm@example.com' };
    const local5 = { slots: [{ d: 5, t: '14:00', m: 120 }], activity: { [addDays(TODAY, -2)]: 3 }, journal: {} };
    const sane = await newPage(browser, { user: calm, store: { [`users/${calm.uid}/thesis/main`]: server } });
    await sane.ctx.addInitScript(({ k, v }) => { if (!localStorage.getItem(k)) localStorage.setItem(k, v); }, { k: `jdb_v2_${calm.uid}`, v: JSON.stringify(local5) });
    await sane.page.goto(BASE);
    await sane.page.waitForSelector('.chapter-card');
    await sane.page.waitForTimeout(2500);
    d = await docOf(sane.page, calm.uid);
    assert.deepEqual([d.slots || [], d.activity[addDays(TODAY, -2)]], [[], undefined], 'rien n\'est repris d\'une copie locale saine');
    assert.equal((await toasts(sane.page)).filter(x => /retrouvés/.test(x)).length, 0);
    await sane.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Partage (chargé à la demande), agenda, bilan imprimable', async () => {
    const uid = 'u_share';
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, deadline: addDays(TODAY, 150), marginDays: 21, trackedSince: addDays(TODAY, -20),
      activity: { [addDays(TODAY, -1)]: 2, [addDays(TODAY, -2)]: 3, [TODAY]: 1 },
      journal: { [addDays(TODAY, -2)]: [{ p: 3, s: 's2', n: 'Bonne séance à la BU', m: 0, t: '10:00' }] } });
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'share@example.com', displayName: 'Alex Martin' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    assert.equal(await page.evaluate(() => typeof window.html2canvas), 'undefined', 'bibliothèque d\'image non chargée au démarrage');
    await page.click('#mobileMenu >> text=Partager mon avancée');
    await page.waitForSelector('#sharePreview img', { timeout: 25000 });
    const size = () => page.evaluate(async () => { const r = await fetch(document.querySelector('#sharePreview img').src); const bmp = await createImageBitmap(await r.blob()); return [bmp.width, bmp.height]; });
    assert.deepEqual(await size(), [1080, 1080]);
    await page.click('#shareSeg >> text=Story');
    await page.waitForSelector('#sharePreview img.story', { timeout: 25000 });
    assert.deepEqual(await size(), [1080, 1920]);
    await page.click('#shareModal', { position: { x: 5, y: 5 } });
    await openAgenda(page);
    await page.click('#agTools [data-ag="export"]');
    await page.waitForSelector('#calendarModal:not(.hidden)');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#calFile')]);
    const ics = fs.readFileSync(await dl.path(), 'utf8');
    assert.equal((ics.match(/BEGIN:VEVENT/g) || []).length, 1, 'le dépôt seul : aucune séance n\'a été demandée, et le reste se coche');
    // Les échéances des chapitres seules : le fichier les contient, Google non
    await page.click('#calDlRow input');
    assert.equal(await page.isVisible('#calPick'), false);
    await page.click('#calOpts summary');
    await page.check('#calIncChapters');
    assert.ok(await page.isVisible('#calFile'));
    assert.equal(await page.isVisible('#calGoogle'), false);
    const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('#calFile')]);
    assert.match(fs.readFileSync(await dl2.path(), 'utf8'), /BEGIN:VEVENT/);
    await page.click('#calendarModal >> text=Fermer');
    await backHome(page);
    // Mon bilan : au menu, lisible à l'écran ; se copie (sans les notes) ou s'imprime
    await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
    await page.click('#mobileMenu >> text=Mon bilan');
    await page.waitForSelector('#bilanModal:not(.hidden)');
    const lit = s => page.$$eval(s, els => els.map(e => e.innerText.replace(/\s+/g, ' ').trim()));
    const all = target(doc), done = written(doc);
    assert.deepEqual(await lit('#bilanBody .rp-title, #bilanBody .rp-nums p'), ['Thèse sur les ponts', `${done} pages écrites sur ${all}, soit ${Math.round(done / all * 100)} %`, '6 pages ces quatre dernières semaines']);
    const facts = await lit('#bilanBody .rp-rows > div');
    assert.match(facts.join(' | '), /^Début de la rédaction [^|]+ \| Date de dépôt [^|]+ \| Dernière page visée [^|]+ \| Rythme nécessaire [^|]+ par semaine$/, 'un rythme qui ne suffit pas ne s\'écrit pas dans le bilan');
    assert.equal((await lit('#bilanBody .rp-parts li')).length, doc.chapters.length);
    assert.match((await lit('#bilanBody .rp-notes li')).join(' '), /Bonne séance à la BU/);
    assert.equal((await lit('#blSend'))[0], 'Copier', 'sur ordinateur, le bouton dit ce qu\'il fait');
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOTS, '50-05-bilan-ordinateur.png') });
    await page.click('#blSend');
    const sent = (await page.evaluate(() => navigator.clipboard.readText())).replace(/[\u00A0\u202F]/g, ' ');
    assert.match(sent, new RegExp(`^Thèse sur les ponts\\nBilan au .+\\n\\n${done} pages écrites sur ${all}, soit `));
    for (const ch of doc.chapters) assert.ok(sent.includes(`\n${ch.title} : `), ch.title);
    assert.doesNotMatch(sent, /Bonne séance|undefined|NaN|share@example/, 'ni les notes, ni l\'adresse');
    await page.evaluate(() => { window.print = () => { window.__printed = true; }; });
    await page.click('#bilanModal >> text=Imprimer');
    await page.waitForFunction(() => window.__printed === true);
    const rep = await page.textContent('#printReport');
    assert.match(rep, /Thèse sur les ponts/);
    assert.match(rep, /Bonne séance à la BU/);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Mobile : tout tient à l\'écran, rien ne flotte sur le plan, « + » sur la partie en cours', async () => {
    const uid = 'u_mob';
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, deadline: addDays(TODAY, 90), trackedSince: addDays(TODAY, -30), activity: {} });
    for (let i = 1; i < 30; i++) if (i % 3) doc.activity[addDays(TODAY, -i)] = (i % 4) + 1;
    doc.chapters[1].review = 'sent'; doc.chapters[1].reviewDate = addDays(TODAY, -34);
    const { ctx, page } = await newPage(browser, { viewport: { width: 360, height: 740 }, user: { uid, email: 'mob@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const reach = () => page.evaluate(() => Math.round(document.getElementById('tdPrimary').getBoundingClientRect().bottom + scrollY) - window.innerHeight);
    assert.ok(await reach() <= -60, 'l\'action du jour est sur le premier écran, au-dessus de la barre d\'onglets : ' + await reach());
    await page.screenshot({ path: path.join(SHOTS, '21-09-mobile.png') });
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert.ok(await overflow() <= 0, 'pas de défilement horizontal : ' + await overflow());
    await page.evaluate(() => document.querySelector('.workspace').scrollIntoView());
    await page.waitForTimeout(400);
    // Rien ne cache le plan : « +1 page » s'y trouve sur la ligne de la partie en cours
    assert.equal(await page.$('.fab'), null);
    await page.screenshot({ path: path.join(SHOTS, '21-10-mobile-plan.png') });
    const touch = await page.$$eval('.pg-btn', bs => Math.min(...bs.filter(b => b.offsetParent).map(b => b.getBoundingClientRect().width)));
    assert.ok(touch >= 36, 'boutons − / + assez grands pour le doigt : ' + touch);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#tdPrimary');
    assert.match((await toasts(page)).join('|'), /\+1 page/);
    await flush(page);
    const d = await docOf(page, uid);
    assert.equal(d.activity[TODAY], 1);
    await page.click('#ch-c2 .btn-more');
    await page.waitForSelector('#planModal:not(.hidden)');
    assert.ok(await page.isVisible('#planModal [data-pe="remind"]'), 'relance proposée');
    assert.ok(await overflow() <= 0);
    // Menu : sur téléphone, un panneau ouvert par l'onglet du bas ; il se referme, le focus revient sur l'onglet
    await page.keyboard.press('Escape');
    assert.ok(await page.isVisible('.tabbar'), 'onglets en bas de l\'écran');
    assert.equal(await page.isVisible('#mobileMenu'), false, 'barre latérale repliée');
    await page.click('.hamburger-btn');
    await page.waitForSelector('#mobileMenu.open');
    assert.equal(await page.getAttribute('.hamburger-btn', 'aria-expanded'), 'true');
    await page.screenshot({ path: path.join(SHOTS, '4-01-menu-mobile.png') });
    await page.click('#mobileMenu >> text=Réglages');
    await page.waitForSelector('#projectModal:not(.hidden)');
    assert.equal(await page.evaluate(() => document.getElementById('mobileMenu').classList.contains('open')), false, 'le panneau se referme');
    await page.keyboard.press('Escape');
    assert.ok(await page.evaluate(() => document.activeElement.classList.contains('hamburger-btn')), 'retour à l\'onglet Menu');
    assert.ok(await overflow() <= 0);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Sécurité des données : chargement en échec, hors ligne, cache puis serveur, ancienne version', async () => {
    const uid = 'u_err';
    const a = await newPage(browser, { user: { uid, email: 'err@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC }, config: { failListen: 'unavailable' } });
    await a.page.goto(BASE);
    await a.page.waitForSelector('text=Chargement impossible');
    await a.page.evaluate(() => { window.primaryAction(); window.openProjectModal(); window.applyTemplate(0); window.addChapterInline(); });
    assert.equal(await a.page.evaluate(() => window.__fbStore.writes.length), 0, 'aucune écriture');
    assert.equal((await docOf(a.page, uid)).chapters.length, 4);
    await a.ctx.close();

    const o = await newPage(browser, { user: { uid: 'u_off', email: 'off@example.com' }, config: { offline: true } });
    await o.page.goto(BASE);
    await o.page.waitForSelector('text=Chargement de votre journal');
    await o.page.waitForTimeout(500);
    assert.equal(await o.page.evaluate(() => window.__fbStore.writes.length), 0);
    assert.equal(await o.page.locator('.onboarding').count(), 0, 'pas d\'écran « nouveau compte » sans réponse du serveur');
    await o.ctx.close();

    const docC = clone(V1_DOC); docC.milestones = { 25: false, 50: false, 75: false, 100: false };
    const c = await newPage(browser, { user: { uid: 'u_cache', email: 'cache@example.com' }, store: { 'users/u_cache/thesis/main': docC }, config: { cacheFirst: true, serverDelay: 900 } });
    await c.page.goto(BASE);
    await c.page.waitForSelector('.chapter-card');
    assert.equal(await c.page.evaluate(() => window.__fbStore.writes.length), 0, 'aucune écriture sur données du cache');
    await c.page.waitForTimeout(1200);
    const writes = await c.page.evaluate(() => window.__fbStore.writes);
    assert.ok(writes.some(w => w.data.lastSeenAt));
    assert.ok(writes.some(w => w.data.milestones && w.data.milestones[25] === true));
    await c.ctx.close();

    // Une ancienne version (v1) réécrit le document : journal et fichiers Word restaurés
    const docT = clone(V1_DOC);
    Object.assign(docT, { version: 2, deadline: addDays(TODAY, 120), trackedSince: addDays(TODAY, -10), activity: { [addDays(TODAY, -1)]: 3 },
      journal: { [addDays(TODAY, -1)]: [{ p: 3, s: 's2', n: 'Note précieuse', m: 0, t: '09:00' }] },
      docFiles: { these: { name: 'these.docx', at: addDays(TODAY, -1), inclWords: 4643, wpp: 380, scope: '' } } });
    const t = await newPage(browser, { user: { uid: 'u_trans', email: 'trans@example.com' }, store: { 'users/u_trans/thesis/main': docT } });
    await t.page.goto(BASE);
    await t.page.waitForSelector('.chapter-card');
    await t.page.waitForTimeout(1700);
    await t.page.evaluate(() => {
      const cur = window.__fbStore.get('users/u_trans/thesis/main');
      window.__fbStore.remoteSet('users/u_trans/thesis/main', { chapters: cur.chapters.map(ch => ch.id === 'c3' ? { ...ch, writtenPages: 9 } : ch),
        startDate: cur.startDate, milestones: cur.milestones, documentTitle: cur.documentTitle, updatedAt: new Date().toISOString() }, false);
    });
    await t.page.waitForTimeout(600);
    const after = await docOf(t.page, 'u_trans');
    assert.equal(after.version, 2);
    assert.equal(after.deadline, addDays(TODAY, 120));
    assert.equal(after.journal[addDays(TODAY, -1)][0].n, 'Note précieuse');
    assert.equal(after.docFiles.these.inclWords, 4643, 'fichiers Word restaurés');
    assert.equal(after.chapters.find(ch => ch.id === 'c3').writtenPages, 9);
    assert.deepEqual(t.page._errors, []);
    await t.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Raccourci ?action=log et données de la v2.0 (ancien import Word)', async () => {
    const uid = 'u_act';
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, lastDocImport: { at: addDays(TODAY, -2), name: 'Ma Thèse v3.docx', words: 10000, pages: 26 } });
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'act@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE + '?action=log');
    await page.waitForSelector('#logModal:not(.hidden)');
    assert.equal(new URL(page.url()).search, '');
    assert.equal(await page.textContent('#wordBtn'), 'Mettre à jour mes pages', 'ancien import reconnu');
    await page.click('#logModal >> text=Enregistrer');
    await page.waitForTimeout(200);
    const d = await docOf(page, uid);
    assert.equal(d.docFiles.ma_these_v3.name, 'Ma Thèse v3.docx');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });


  /* ============================================================
     V3 : annonce de mise à jour, promo, humour
  ============================================================ */
  const isoWeekId = (date = new Date()) => {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    const day = d.getUTCDay() || 7;
    d.setUTCDate(d.getUTCDate() + 4 - day);
    const year = d.getUTCFullYear();
    const week = Math.ceil(((d - Date.UTC(year, 0, 1)) / 86400000 + 1) / 7);
    return `${year}-S${String(week).padStart(2, '0')}`;
  };
  const WEEK = isoWeekId();
  const PROFILE_KEYS = ['v', 'name', 'field', 'year', 'pct', 'week', 'weekPages', 'streak', 'heat', 'notes', 'joinedAt', 'updatedAt'];
  const fellow = (name, extra = {}) => ({
    v: 1, name, field: '', year: 0, pct: 50, week: WEEK, weekPages: 0, streak: 0, heat: {}, notes: [],
    joinedAt: '2026-10-01T10:00:00.000Z', updatedAt: new Date().toISOString(), ...extra,
  });
  const PROMO_STORE = {
    'profiles/a1': fellow('Hypothèse Fragile', { field: 'Sociologie', year: 3, pct: 62, weekPages: 11.5, streak: 9, heat: { [TODAY]: 3 }, notes: [{ d: TODAY, t: 'Chapitre 3 envoyé à ma direction.', p: 4 }] }),
    'profiles/a2': fellow('Note de bas de page', { field: 'Histoire', year: 4, pct: 81, weekPages: 7, streak: 21 }),
    'profiles/a3': fellow('Et al.', { pct: 8, updatedAt: new Date(Date.now() - 3 * 864e5).toISOString() }),
  };
  const modalsOpen = page => page.locator('.modal-overlay:not(.hidden)').count();

  /* ------------------------------------------------------------ */
  await test('Mise à jour : annoncée une seule fois à la connexion, reportée si on arrive par un raccourci', async () => {
    const uid = 'u_maj';
    const a = await newPage(browser, { user: { uid, email: 'maj@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC }, seenNews: false });
    await a.page.goto(BASE);
    await a.page.waitForSelector('#whatsNewModal:not(.hidden)');
    assert.match(await a.page.textContent('#wnTitle'), /Suis-je dans les temps\s\?/);
    // Quatre nouveautés, toutes écrites (pas de ligne vide ni de gabarit oublié)
    const news = await a.page.$$eval('#whatsNewModal .wn-list li:not(.hidden)', els => els.map(e => e.textContent.trim()));
    assert.equal(news.length, 4);
    assert.ok(news.every(t => t.length > 60 && !/undefined|\$\{|\{indent\}/.test(t)), news.join(' | '));
    assert.match(news[0], /^La réponse d'abord\./, 'le suivi avant tout le reste');
    assert.match(news[1], /^«\s*Modifier mon plan\s*»\./);
    assert.ok(!news.some(t => /salon|promo|ensemble/.test(t)), 'la promo est fermée : pas un mot de ce qui s\'y passe');
    assert.equal(await a.page.textContent('#sWritten'), '38', 'les données sont intactes derrière l\'annonce');
    await a.page.click('#whatsNewModal >> text=C\'est parti');
    await a.page.goto(BASE);
    await a.page.waitForSelector('.chapter-card');
    await a.page.waitForTimeout(3000);
    assert.equal(await modalsOpen(a.page), 0, 'pas de seconde annonce');
    // Elle reste consultable dans le menu (barre latérale)
    assert.equal(await a.page.isVisible('#mobileMenu >> text=Quoi de neuf ?'), false, 'replié avec le compte');
    await a.page.click('#sideAccount summary');
    await a.page.click('#mobileMenu >> text=Quoi de neuf ?');
    await a.page.waitForSelector('#whatsNewModal:not(.hidden)');
    assert.deepEqual(a.page._errors, []);
    await flush(a.page);
    const read = await docOf(a.page, uid);
    assert.equal(read.news, NEWS, 'lue une fois, lue pour ce compte');
    await a.ctx.close();
    // Sur un autre appareil du même compte : déjà lue, elle ne revient pas
    const c = await newPage(browser, { user: { uid, email: 'maj@example.com' }, store: { [`users/${uid}/thesis/main`]: read }, seenNews: false });
    await c.page.goto(BASE);
    await c.page.waitForSelector('.chapter-card');
    await c.page.waitForTimeout(3000);
    assert.equal(await modalsOpen(c.page), 0, 'pas de seconde annonce sur un autre appareil');
    assert.deepEqual(c.page._errors, []);
    await c.ctx.close();

    // Arrivée par le rappel d'agenda : la saisie d'abord, l'annonce à la prochaine ouverture
    const b = await newPage(browser, { user: { uid, email: 'maj@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC }, seenNews: false });
    await b.page.goto(BASE + '?action=log');
    await b.page.waitForSelector('#logModal:not(.hidden)');
    await b.page.waitForTimeout(3000);
    assert.equal(await b.page.isVisible('#whatsNewModal'), false);
    assert.equal(await b.page.evaluate(() => localStorage.getItem('jdb_whatsnew')), null, 'annonce non consommée');
    await b.page.goto(BASE);
    await b.page.waitForSelector('#whatsNewModal:not(.hidden)');
    assert.deepEqual(b.page._errors, []);
    await b.ctx.close();

    // La promo est ouverte : ce qui y change est annoncé aussi
    const o = await newPage(browser, { user: { uid, email: 'maj@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC }, config: { promo: true, social: true }, seenNews: false });
    await o.page.goto(BASE);
    await o.page.waitForSelector('#whatsNewModal:not(.hidden)');
    assert.match((await o.page.$$eval('#whatsNewModal .wn-list li:not(.hidden)', els => els.map(e => e.textContent.trim()))).join('|'), /\|Un agenda plus simple\. .+\|Dans la promo\. .+/);
    assert.deepEqual(o.page._errors, []);
    await o.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Promo fermée (règles absentes) : invisible, silencieuse, aucune écriture hors du journal', async () => {
    const uid = 'u_ferme';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'ferme@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC, ...PROMO_STORE } });
    await page.goto(BASE + '?p=a1');
    await page.waitForSelector('.chapter-card');
    await page.waitForTimeout(900);
    assert.equal(await page.isVisible('#viewTabs'), false);
    assert.equal(await page.evaluate(() => document.getElementById('logShareRow').classList.contains('hidden')), true);
    await page.evaluate(() => window.setView('promo'));
    assert.equal(await page.isVisible('#viewPromo'), false, 'l\'espace promo ne s\'ouvre pas');
    assert.equal(await page.isVisible('#viewThese'), true);
    await page.evaluate(() => { window.openPromoProfile(); window.cheerFellow('a1'); });
    await page.waitForTimeout(300);
    assert.equal(await modalsOpen(page), 0, 'ni fiche, ni formulaire');
    await page.click('#tdPrimary');
    await flush(page);
    await page.waitForTimeout(4500); // délai de publication de la promo
    const writes = await page.evaluate(() => window.__fbStore.writes);
    assert.ok(writes.length > 0 && writes.every(w => w.path.startsWith(`users/`)), 'écritures limitées au journal privé');
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Visiteur non connecté avec un lien de fiche : l'accueil normal, sans erreur
    const g = await newPage(browser, { store: { ...PROMO_STORE } });
    await g.page.goto(BASE + '?p=a1');
    await g.page.waitForSelector('#authScreen:not(.hidden)');
    await g.page.waitForTimeout(400);
    assert.equal(await g.page.isVisible('#guestProfile'), false);
    assert.deepEqual(g.page._errors, []);
    await g.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Promo ouverte : rejoindre sous pseudonyme, classement, fil, encouragement, signalement, quitter', async () => {
    const uid = 'u_promo';
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, trackedSince: addDays(TODAY, -20), activity: { [TODAY]: 2, [addDays(TODAY, -1)]: 1 }, journal: { [TODAY]: [{ p: 2, s: 's2', n: 'Note strictement privée', m: 0, t: '10:00' }] } });
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'promo@example.com', displayName: 'Vrai Nom' }, store: { [`users/${uid}/thesis/main`]: doc, ...PROMO_STORE }, config: { promo: true } });
    await page.goto(BASE);
    await page.waitForSelector('#viewTabs:not(.hidden)');
    assert.equal(await page.isVisible('#viewThese'), true, 'on arrive toujours sur sa thèse');
    assert.equal(await page.evaluate(() => window.__fbStore.get('profiles/u_promo')), undefined, 'rien n\'est publié sans inscription');
    await page.click('.view-tab[data-view="promo"]');
    await page.waitForSelector('.rank-item');
    assert.ok(await page.isVisible('#promoJoin'));
    assert.equal(await page.isVisible('#promoCompose'), false);
    assert.deepEqual(await page.$$eval('.rank-item .rk-name', els => els.map(e => e.textContent)), ['Hypothèse Fragile', 'Note de bas de page']);
    assert.match(await page.textContent('#promoIdle'), /En réflexion cette semaine : Et al\./);
    assert.match(await page.textContent('#promoLead'), /3 doctorant·es sont inscrit·es/);
    assert.match(await page.textContent('.rank-item >> nth=0'), /major de promo/);

    // Rejoindre : pseudonyme proposé, modifiable
    await page.click('#promoJoin >> text=Rejoindre la promo');
    await page.waitForSelector('#promoModal:not(.hidden)');
    const proposed = await page.inputValue('#ppName');
    assert.ok(proposed.length >= 2, 'un pseudonyme est proposé');
    assert.ok(!/promo@|Vrai Nom/.test(proposed));
    await page.click('#promoModal >> text=Au hasard');
    assert.notEqual(await page.inputValue('#ppName'), proposed);
    await page.fill('#ppName', '  Plan   B  ');
    // Un pseudonyme suffit pour entrer : le reste est facultatif, et replié
    assert.equal(await page.isVisible('#ppField'), false);
    await page.click('#ppMore summary');
    await page.fill('#ppField', 'Histoire');
    await page.selectOption('#ppYear', '3');
    await page.click('#ppShow [data-show="1"]');
    await page.screenshot({ path: path.join(SHOTS, '3-01-rejoindre.png') });
    await page.click('#ppSave');
    await page.waitForSelector('#promoModal.hidden', { state: 'attached' });
    let prof = await page.evaluate(() => window.__fbStore.get('profiles/u_promo'));
    assert.deepEqual(Object.keys(prof).filter(k => !PROFILE_KEYS.includes(k)), [], 'seuls les champs autorisés par les règles');
    assert.equal(prof.name, 'Plan B');
    assert.equal(prof.field, 'Histoire');
    assert.equal(prof.year, 3);
    assert.equal(prof.pct, 33);
    assert.equal(prof.weekPages, TODAY === addDays(TODAY, 0) && new Date().getDay() === 1 ? 2 : 3);
    assert.equal(prof.week, WEEK);
    assert.deepEqual(prof.notes, []);
    const raw = JSON.stringify(prof);
    assert.ok(!/ponts|promo@example|Vrai Nom|privée|Introduction|Méthodologie/.test(raw), 'ni titre, ni adresse, ni nom, ni plan, ni note privée');
    assert.match(await page.textContent('#promoMe'), /Plan B/);
    assert.match(await page.textContent('#promoLead'), /4 doctorant·es/);
    assert.match(await page.textContent('.rank-item.me'), /Plan B \(vous\)/);
    assert.ok(await page.isVisible('#promoCompose'));

    // Écrire dans le fil
    await page.fill('#promoText', 'Courage à toutes et tous <b>!</b>');
    await page.click('#promoCompose >> text=Publier');
    await page.waitForFunction(() => /Courage à toutes et tous/.test(document.getElementById('promoFeed').textContent));
    prof = await page.evaluate(() => window.__fbStore.get('profiles/u_promo'));
    assert.equal(prof.notes[0].t, 'Courage à toutes et tous <b>!</b>');
    assert.equal(await page.locator('#promoFeed b').count(), 0, 'le texte est affiché tel quel, jamais interprété');
    assert.equal(await page.inputValue('#promoText'), '');

    // Encourager, signaler
    await page.click('#promoFeed [data-cheer="a1"]');
    await page.waitForFunction(() => !!window.__fbStore.get('profiles/a1/cheers/u_promo'));
    const cheer = await page.evaluate(() => window.__fbStore.get('profiles/a1/cheers/u_promo'));
    assert.equal(cheer.w, WEEK);
    assert.equal(cheer.name, 'Plan B');
    assert.equal(await page.isDisabled('#promoFeed [data-cheer="a1"]'), true);
    await page.click('#promoFeed >> text=Signaler');
    await page.waitForFunction(() => Object.keys(window.__fbStore.all()).some(k => k.startsWith('reports/u_promo_a1_')));
    assert.equal(page._dialogs.length, 1, 'le signalement demande confirmation');

    // Fiche d'un·e autre doctorant·e
    await page.click('.rank-item >> nth=0');
    await page.waitForSelector('#fellowModal:not(.hidden)');
    assert.match(await page.textContent('#fellowSheet'), /Hypothèse Fragile/);
    assert.match(await page.textContent('#fellowSheet'), /62\s%/);
    await page.waitForFunction(() => /1 encouragement/.test(document.getElementById('fwCheers').textContent));
    assert.equal(await page.isDisabled('#fellowSheet [data-cheer]'), true, 'déjà encouragé·e cette semaine');
    assert.ok(await page.locator('#fellowSheet svg.hm-grid rect').count() > 60, 'calendrier de régularité');
    await page.screenshot({ path: path.join(SHOTS, '3-02-fiche.png') });
    await page.click('#fellowSheet .modal-x');

    // Retirer ma note
    await page.click('#promoFeed >> text=Retirer');
    await page.waitForFunction(() => window.__fbStore.get('profiles/u_promo').notes.length === 0);

    // Mes chiffres suivent mon journal, sans rien faire
    await page.click('.view-tab[data-view="these"]');
    await page.click('#tdPrimary');
    await page.waitForFunction(w => window.__fbStore.get('profiles/u_promo').weekPages === w, prof.weekPages + 1, { timeout: 9000 });

    // « J'ai écrit » : partager la note avec la promo, si on le souhaite
    await page.click('#tdCap');
    await page.waitForSelector('#logModal:not(.hidden)');
    assert.ok(await page.isVisible('#logShareRow'));
    assert.equal(await page.isChecked('#logShare'), false, 'jamais partagé par défaut');
    await page.fill('#logNote', 'Enfin la bonne cote aux Archives');
    await page.check('#logShare');
    await page.click('#logModal >> text=Enregistrer');
    await page.waitForFunction(() => (window.__fbStore.get('profiles/u_promo').notes[0] || {}).t === 'Enfin la bonne cote aux Archives');
    assert.equal((await page.evaluate(() => window.__fbStore.get('profiles/u_promo'))).notes[0].p, 1);

    // Lien de ma fiche, puis départ : tout est supprimé
    await page.click('.sidebar [data-view="promo"]');
    await page.click('#promoMe >> text=/^Ma fiche$/');
    await page.waitForSelector('#promoModal:not(.hidden)');
    assert.equal(await page.inputValue('#ppLink'), BASE + '?p=u_promo');
    assert.equal(await page.inputValue('#ppName'), 'Plan B');
    assert.ok(await page.evaluate(() => window.__fbStore.get('profiles/a1/cheers/u_promo')), 'l\'encouragement est là');
    await page.click('#ppLeave');
    await page.waitForFunction(() => window.__fbStore.get('profiles/u_promo') === undefined);
    assert.equal(page._dialogs.length, 2, 'quitter demande confirmation');
    assert.equal(await page.evaluate(() => window.__fbStore.get('profiles/a1/cheers/u_promo')), undefined, 'l\'encouragement envoyé part avec la fiche');
    await page.click('.view-tab[data-view="promo"]');
    await page.waitForSelector('#promoJoin:not(.hidden)');
    assert.equal(await page.locator('.rank-item.me').count(), 0);
    const paths = await page.evaluate(() => window.__fbStore.writes.map(w => w.path));
    assert.ok(paths.every(p => /^(users\/u_promo\/|profiles\/u_promo$|profiles\/a1\/cheers\/u_promo$|reports\/u_promo_)/.test(p)), 'écritures attendues seulement : ' + [...new Set(paths)].join(', '));
    // Les écritures réelles de l'app sont rejouées ensuite face aux vraies règles (émulateur Firestore)
    fs.writeFileSync(path.join(TMP, 'promo-writes.json'), JSON.stringify(await page.evaluate(() => window.__fbStore.writes.filter(w => !w.path.startsWith('users/'))), null, 1));

    // Déconnexion depuis la promo : retour à l'accueil, puis à « Ma thèse »
    await page.evaluate(() => window.signOutUser());
    await page.waitForSelector('#authScreen:not(.hidden)');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Lien de fiche : lisible sans compte, ouvert directement une fois connecté·e, contenu neutralisé', async () => {
    const evil = fellow('<img src=x onerror="window.__xss=1">', { pct: 250, weekPages: -4, notes: [{ d: TODAY, t: '<script>window.__xss=2</script> bonjour', p: 1 }], heat: { 'pas-une-date': 9, [TODAY]: 2 } });
    const g = await newPage(browser, { store: { ...PROMO_STORE, 'profiles/x1': evil }, config: { promo: true } });
    await g.page.goto(BASE + '?p=a1');
    await g.page.waitForSelector('#guestProfile:not(.hidden)');
    const card = await g.page.textContent('#guestProfile');
    assert.match(card, /Hypothèse Fragile/);
    assert.match(card, /62\s%/);
    assert.match(card, /Chapitre 3 envoyé à ma direction/);
    assert.match(card, /Ouvrez votre journal/);
    assert.equal(await g.page.locator('#guestProfile button').count(), 0, 'lecture seule');
    assert.ok(await g.page.evaluate(() => document.getElementById('tabSignup').classList.contains('active')), 'invitation à créer un compte');
    await g.page.screenshot({ path: path.join(SHOTS, '3-03-fiche-partagee.png'), fullPage: true });
    await g.page.goto(BASE + '?p=inconnu');
    await g.page.waitForSelector('#authScreen:not(.hidden)');
    await g.page.waitForTimeout(300);
    assert.equal(await g.page.isVisible('#guestProfile'), false);
    await g.page.goto(BASE + '?p=x1');
    await g.page.waitForSelector('#guestProfile:not(.hidden)');
    assert.equal(await g.page.evaluate(() => window.__xss), undefined, 'aucun code injecté n\'est exécuté');
    // La seule image de la fiche est la photo du Journal ; ce que la personne a écrit reste du texte
    assert.equal(await g.page.locator('#guestProfile img:not([src^="photos/"]), #guestProfile script, #guestProfile [onerror]').count(), 0);
    assert.match(await g.page.textContent('#guestProfile'), /<img src=x/);
    assert.match(await g.page.textContent('#guestProfile .fw-pct'), /^100\s%$/, 'valeurs bornées');
    assert.deepEqual(g.page._errors, []);
    await g.ctx.close();

    const uid = 'u_lien';
    const s = await newPage(browser, { user: { uid, email: 'lien@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC, ...PROMO_STORE }, config: { promo: true }, seenNews: false });
    await s.page.goto(BASE + '?p=a2');
    await s.page.waitForSelector('#fellowModal:not(.hidden)');
    assert.match(await s.page.textContent('#fellowSheet'), /Note de bas de page/);
    assert.equal(new URL(s.page.url()).search, '');
    await s.page.waitForTimeout(2800);
    assert.equal(await s.page.isVisible('#whatsNewModal'), false);
    // Encourager sans être inscrit·e : on propose de rejoindre, rien n'est écrit
    await s.page.click('#fellowSheet [data-cheer]');
    await s.page.waitForSelector('#promoModal:not(.hidden)');
    assert.equal(await s.page.evaluate(() => window.__fbStore.get('profiles/a2/cheers/u_lien')), undefined);
    // L'annonce de mise à jour attend la prochaine ouverture
    await s.page.goto(BASE);
    await s.page.waitForSelector('#whatsNewModal:not(.hidden)');
    await s.page.waitForSelector('#viewTabs:not(.hidden)', { state: 'visible' });
    assert.deepEqual(s.page._errors, []);
    await s.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Humour : note du jour commune, grade, bingo de la semaine (cases gardées, image à partager)', async () => {
    const mk = async uid => {
      const r = await newPage(browser, { user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: V1_DOC } });
      await r.page.goto(BASE);
      await r.page.waitForSelector('.chapter-card');
      return r;
    };
    const a = await mk('u_h1');
    const b = await mk('u_h2');
    const noteA = await a.page.textContent('#crystalQuote');
    assert.ok(noteA.length > 20);
    assert.equal(await b.page.textContent('#crystalQuote'), noteA, 'la même note pour qui écrit la même chose et en est au même point');
    assert.ok(!/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u.test(noteA), 'sans émoji');
    await a.page.click('.footnote >> text=Une autre');
    assert.notEqual(await a.page.textContent('#crystalQuote'), noteA);

    await a.page.click('#mobileMenu >> text=Bingo de la semaine');
    await a.page.waitForSelector('#bingoModal:not(.hidden)');
    assert.equal(await a.page.locator('.bingo-cell').count(), 9);
    assert.match(await a.page.textContent('#bgKicker'), /^Semaine \d+$/);
    assert.match(await a.page.textContent('#bingoScore'), /Aucune case/);
    const gridA = await a.page.$$eval('.bingo-cell', els => els.map(e => e.textContent));
    assert.equal(new Set(gridA).size, 9, 'neuf cases différentes');
    for (const i of [0, 1, 2]) await a.page.click(`.bingo-cell >> nth=${i}`);
    assert.match(await a.page.textContent('#bingoScore'), /^Bingo\./);
    await a.page.click('.bingo-cell >> nth=2');
    assert.match(await a.page.textContent('#bingoScore'), /2 cases sur 9/);
    await a.page.click('.bingo-cell >> nth=2');
    await b.page.evaluate(() => window.openBingo());
    assert.deepEqual(await b.page.$$eval('.bingo-cell', els => els.map(e => e.textContent)), gridA, 'la même grille, pour la même raison');
    assert.equal(await b.page.locator('.bingo-cell.on').count(), 0, 'les cases cochées sont personnelles');
    await a.page.goto(BASE);
    await a.page.waitForSelector('.chapter-card');
    await a.page.evaluate(() => window.openBingo());
    assert.deepEqual(await a.page.$$eval('.bingo-cell', els => els.map(e => e.getAttribute('aria-pressed'))), ['true', 'true', 'true', 'false', 'false', 'false', 'false', 'false', 'false']);
    assert.equal(await a.page.evaluate(() => window.__fbStore.writes.some(w => JSON.stringify(w.data || {}).includes('bingo'))), false, 'le bingo reste sur l\'appareil');
    await a.page.click('#bingoModal >> text=Partager ma grille');
    await a.page.waitForSelector('#sharePreview img', { timeout: 20000 });
    assert.match(await a.page.textContent('#shareTitle'), /grille/);
    assert.match(await a.page.textContent('#bcScore'), /3 cases sur 9 · bingo/);
    const [dl] = await Promise.all([a.page.waitForEvent('download'), a.page.click('#shareActions [data-share="download"]')]);
    assert.equal(dl.suggestedFilename(), 'bingo-du-doctorant.png');
    assert.ok(fs.statSync(await dl.path()).size > 20000);
    assert.deepEqual(a.page._errors, []);
    assert.deepEqual(b.page._errors, []);
    await a.ctx.close();
    await b.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Accessibilité de base : fenêtres nommées, champs étiquetés, images décrites, Échap', async () => {
    const uid = 'u_a11y';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'a11y@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC, ...PROMO_STORE }, config: { promo: true } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const issues = await page.evaluate(() => {
      const out = [];
      document.querySelectorAll('[aria-labelledby]').forEach(e => { if (!document.getElementById(e.getAttribute('aria-labelledby'))) out.push('aria-labelledby orphelin : ' + (e.id || e.className)); });
      document.querySelectorAll('[role="dialog"]').forEach(e => { if (!e.getAttribute('aria-labelledby') && !e.getAttribute('aria-label')) out.push('fenêtre sans nom : ' + e.id); });
      document.querySelectorAll('input:not([type=hidden]), select, textarea').forEach(e => {
        const named = e.getAttribute('aria-label') || e.getAttribute('aria-labelledby') || (e.id && document.querySelector(`label[for="${e.id}"]`)) || e.closest('label') || e.getAttribute('aria-hidden') === 'true';
        if (!named) out.push('champ sans étiquette : ' + (e.id || e.className));
      });
      document.querySelectorAll('img').forEach(e => { if (!e.hasAttribute('alt')) out.push('image sans alt : ' + e.src); });
      document.querySelectorAll('button').forEach(e => { if (!(e.textContent.trim() || e.getAttribute('aria-label') || e.title)) out.push('bouton sans nom : ' + (e.id || e.className)); });
      const ids = {};
      document.querySelectorAll('[id]').forEach(e => { ids[e.id] = (ids[e.id] || 0) + 1; });
      Object.entries(ids).forEach(([k, n]) => { if (n > 1) out.push('identifiant en double : ' + k); });
      return out;
    });
    assert.deepEqual(issues, []);
    // Échap ferme la fenêtre ouverte
    await page.evaluate(() => window.openProjectModal());
    await page.waitForSelector('#projectModal:not(.hidden)');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#projectModal.hidden', { state: 'attached' });
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });


  /* ------------------------------------------------------------ */
  await test('Promo : encouragements reçus annoncés une fois, ouverture signalée une fois', async () => {
    const uid = 'u_membre';
    const store = { [`users/${uid}/thesis/main`]: V1_DOC, ...PROMO_STORE,
      [`profiles/${uid}`]: fellow('Plan B', { pct: 33 }),
      [`profiles/${uid}/cheers/a1`]: { w: WEEK, at: new Date(Date.now() - 3600e3).toISOString(), name: 'Hypothèse Fragile' },
      [`profiles/${uid}/cheers/a2`]: { w: WEEK, at: new Date(Date.now() - 1800e3).toISOString(), name: '<i>Note</i> de bas de page' } };
    const m = await newPage(browser, { user: { uid, email: 'membre@example.com' }, store, config: { promo: true } });
    await m.page.goto(BASE);
    await m.page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /vous encouragent/.test(t.textContent)));
    const txt = (await toasts(m.page)).join('|');
    assert.match(txt, /Hypothèse Fragile et <i>Note<\/i> de bas de page vous encouragent/, 'les pseudonymes sont affichés tels quels');
    assert.equal(await m.page.locator('.toast i').count(), 0);
    assert.ok(!/Voyez où en sont/.test(txt), 'pas de présentation pour quelqu\'un qui y est déjà');
    await m.page.click('.view-tab[data-view="promo"]');
    await m.page.waitForFunction(() => /2 encouragements cette semaine/.test(document.getElementById('promoMe').textContent));
    await m.page.goto(BASE);
    await m.page.waitForSelector('#viewTabs:not(.hidden)');
    await m.page.waitForTimeout(900);
    assert.ok(!/encourag/.test((await toasts(m.page)).join('|')), 'annoncés une seule fois');
    // Un nouvel encouragement : annoncé à son tour
    await m.page.evaluate(u => window.__fbStore.set(`profiles/${u}/cheers/a3`, { w: 'ancienne-semaine', at: new Date().toISOString(), name: 'Et al.' }), uid);
    await m.page.goto(BASE);
    await m.page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Et al\. vous encourage\./.test(t.textContent)));
    assert.deepEqual(m.page._errors, []);
    await m.ctx.close();

    // Pas encore dans la promo : son ouverture est signalée, une seule fois
    const n = await newPage(browser, { user: { uid: 'u_curieux', email: 'curieux@example.com' }, store: { 'users/u_curieux/thesis/main': V1_DOC, ...PROMO_STORE }, config: { promo: true } });
    await n.page.goto(BASE);
    await n.page.waitForSelector('.toast >> text=Personne ne vous voit tant que');
    await n.page.click('.toast >> text=Aller voir');
    await n.page.waitForSelector('#viewPromo:not(.hidden)');
    await n.page.waitForSelector('.rank-item');
    await n.page.goto(BASE);
    await n.page.waitForSelector('#viewTabs:not(.hidden)');
    await n.page.waitForTimeout(700);
    assert.ok(!/Personne ne vous voit/.test((await toasts(n.page)).join('|')));
    assert.deepEqual(n.page._errors, []);
    await n.ctx.close();
  });

  /* ------------------------------------------------------------ */
  // Le fil : des publications, une réponse, des fiches de plusieurs types d'écrit
  const pid = (msAgo, r) => String(9999999999999 - (Date.now() - msAgo)).padStart(13, '0') + '-' + r;
  const rid = (msAgo, r) => String(Date.now() - msAgo).padStart(13, '0') + '-' + r;
  const ts = msAgo => ({ __ts: Date.now() - msAgo });
  const feedStore = () => {
    const P1 = pid(3600e3, 'aaaaaaaa'), P2 = pid(7200e3, 'bbbbbbbb'), P3 = pid(3 * 864e5, 'cccccccc'), R1 = rid(1800e3, 'rrrrrrrr');
    return {
      ids: { P1, P2, P3, R1 },
      store: {
        'profiles/a1': fellow('Hypothèse Fragile', { v: 2, kind: 'these', cg: 1, field: 'Sociologie', year: 3, pct: 62, weekPages: 11.5, streak: 9, heat: { [TODAY]: 3 }, notes: [{ d: addDays(TODAY, -40), t: 'Une note du temps d\'avant.', p: 2 }] }),
        'profiles/b1': fellow('Marge à gauche', { v: 2, kind: 'memoire', cg: 1, bio: 'Mémoire de master en droit, rendu en juin.', pct: 40, weekPages: 4, streak: 2 }),
        'profiles/c1': fellow('Chapitre Un', { v: 2, kind: 'livre', cg: 1, pct: 20 }),
        [`posts/${P1}`]: { v: 1, uid: 'a1', name: 'Hypothèse Fragile', kind: 'these', tag: 'victoire', t: 'Chapitre 3 envoyé à ma direction.\nOn respire.', at: ts(3600e3), st: { pct: 62, p: 4, streak: 9 }, r: { b1: 'b' }, nc: 1, lc: R1 },
        [`posts/${P1}/comments/${R1}`]: { uid: 'b1', name: 'Marge à gauche', t: 'Bravo, bien joué !', at: ts(1800e3) },
        [`posts/${P2}`]: { v: 1, uid: 'b1', name: 'Marge à gauche', kind: 'memoire', tag: 'question', t: 'Vous numérotez vos annexes comment ?', at: ts(7200e3), r: {}, nc: 0 },
        [`posts/${P3}`]: { v: 1, uid: 'c1', name: 'Chapitre Un', kind: 'livre', tag: '', t: 'Mille mots avant le café <b>!</b>', at: ts(3 * 864e5), r: {}, nc: 0 },
      },
    };
  };
  const plain = async (page, sel) => (await page.textContent(sel)).replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();
  const stored = (page, key) => page.evaluate(k => window.__fbStore.get(k), key);
  const labelOf = async (page, sel) => (await page.getAttribute(sel, 'aria-label')).replace(/\u00A0/g, ' ');
  const heart = id => `#promoFeed [data-like="${id}"]`;
  const bubble = id => `#promoFeed [data-talk="${id}"]`;
  const rooms = page => page.$$eval('#promoRooms .room', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim()));
  const postsOf = (page, uid) => page.evaluate(u => Object.entries(window.__fbStore.all()).filter(([k, v]) => /^posts\/[^/]+$/.test(k) && v.uid === u).map(([k, v]) => ({ id: k.slice(6), ...v })), uid);

  await test('Le fil : salles par type d\'écrit, rejoindre avec la charte, publier, réagir, répondre, suivre, masquer, signaler, quitter', async () => {
    const uid = 'u_fil';
    const { ids, store } = feedStore();
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, workType: 'memoire', trackedSince: addDays(TODAY, -20), activity: { [TODAY]: 2 } });
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'fil@example.com', displayName: 'Vrai Nom' }, store: { [`users/${uid}/thesis/main`]: doc, ...store }, config: { promo: true, social: true } });
    await page.goto(BASE);
    await page.waitForSelector('#viewTabs:not(.hidden)');
    await page.click('.view-tab[data-view="promo"]');
    await page.waitForSelector('#promoFeed .post');

    // La question restée sans réponse d'abord, puis la plus récente ; le texte n'est jamais interprété ; les notes d'avant restent lisibles
    assert.deepEqual(await page.$$eval('#promoFeed .post .post-name', els => els.map(e => e.textContent)), ['Marge à gauche', 'Hypothèse Fragile', 'Chapitre Un']);
    assert.equal(await page.locator('#promoFeed .post-text b').count(), 0, 'le texte est affiché tel quel');
    assert.match(await plain(page, `[data-post="${ids.P1}"] .post-head`), /Hypothèse Fragile dans Thèses Victoire · 1 h$/);
    assert.match(await plain(page, `[data-post="${ids.P1}"] .post-stats`), /62 % de la thèse\s*\+4 pages\s*9 jours de suite/);
    assert.equal(await plain(page, heart(ids.P1)), '1');
    assert.equal(await labelOf(page, heart(ids.P1)), 'Mettre un cœur (1)');
    assert.equal(await plain(page, bubble(ids.P1)), '1');
    assert.equal(await labelOf(page, bubble(ids.P1)), 'Ouvrir la discussion : 1 réponse');
    // La dernière réponse se lit sous la publication, sans rien ouvrir ; elle ne coûte qu'une lecture
    await page.waitForFunction(id => /Bravo, bien joué\s!/.test((document.querySelector(`[data-post="${id}"] .post-last`) || {}).textContent), ids.P1);
    assert.match(await plain(page, `[data-post="${ids.P1}"] .post-last`), /Marge à gauche ?Bravo, bien joué !$/);
    assert.equal(await plain(page, `[data-post="${ids.P2}"] .post-last.ask`), 'Une piste, même courte ?', 'personne n\'a répondu : on est invité à le faire');
    assert.equal(await page.locator(`[data-post="${ids.P3}"] .post-last`).count(), 0, 'ce n\'est pas une question : rien à réclamer');
    const readReplies = () => page.evaluate(() => window.__fbStore.reads.filter(p => /\/comments\//.test(p)).length);
    assert.equal(await readReplies(), 1);
    assert.match(await plain(page, '#promoFeed'), /Avant le fil.*Une note du temps d'avant/);
    assert.deepEqual(await rooms(page), ['Tout le monde 3 membres', 'Mémoires 1 membre', 'Thèses 1 membre', 'Livres 1 membre'], 'la sienne d\'abord');
    // Même au complet, les salles tiennent sur une ligne, noms entiers, à toutes les largeurs
    const size = page.viewportSize();
    await page.evaluate(() => { const row = document.getElementById('promoRooms'), last = row.lastElementChild; for (const t of ['Rapports', 'Autres écrits', 'Abonnements']) { const c = last.cloneNode(true); c.dataset.plus = ''; c.querySelector('.room-name').textContent = t; row.append(c); } });
    for (const width of [900, 1024, 1180, 1280, 1920]) {
      await page.setViewportSize({ width, height: 800 });
      assert.deepEqual(await page.$$eval('#promoRooms .room', l => [l.length, new Set(l.map(e => Math.round(e.getBoundingClientRect().top))).size, l.filter(e => { const n = e.querySelector('.room-name'); return n.scrollWidth > n.clientWidth + 1; }).length, document.documentElement.scrollWidth > innerWidth]), [7, 1, 0, false], `les salles à ${width} px`);
    }
    await page.setViewportSize(size);
    await page.evaluate(() => document.querySelectorAll('[data-plus]').forEach(e => e.remove()));
    assert.match(await plain(page, '#promoJoin'), /pseudonyme : ni votre nom, ni votre sujet/);
    assert.equal(await page.isVisible('#promoCompose'), false, 'on ne publie pas sans fiche');
    assert.equal(await page.isVisible('#promoBell'), false);
    assert.equal(await page.isVisible('#paneRank'), false, 'on ne classe personne');
    assert.equal(await page.locator('#viewPromo >> text=Classement').filter({ visible: true }).count(), 0);

    // Une salle par type d'écrit
    await page.click('#promoRooms >> text=Mémoires');
    await page.waitForFunction(() => document.querySelectorAll('#promoFeed .post').length === 1);
    assert.match(await plain(page, '#promoFeed .post'), /Marge à gauche.*annexes/);
    assert.equal(await plain(page, '#promoTitle'), 'Mémoires');
    assert.equal(await plain(page, '#promoFacts'), '1 membre 4 pages cette semaine');
    assert.equal(await page.getAttribute('#promoPhoto', 'src'), 'photos/memoire.webp');
    await page.click('#promoRooms >> text=Tout le monde');
    await page.waitForFunction(() => document.querySelectorAll('#promoFeed .post').length === 3);
    assert.equal(await plain(page, '#promoTitle'), 'La promo');
    assert.equal(await page.getAttribute('#promoPhoto', 'src'), 'photos/promo.webp');
    assert.match(await plain(page, `[data-post="${ids.P1}"] .post-last`), /Bravo, bien joué !/);
    assert.equal(await readReplies(), 1, 'de retour dans la salle : l\'aperçu n\'est pas relu');

    // Réagir sans fiche : on propose de rejoindre, rien n'est écrit
    await page.click(heart(ids.P1));
    await page.waitForSelector('#promoModal:not(.hidden)');
    assert.deepEqual((await stored(page, `posts/${ids.P1}`)).r, { b1: 'b' });
    assert.ok(await page.isVisible('#ppCharterRow'));
    assert.equal(await page.isVisible('#ppBioGroup'), false, 'la présentation est facultative : repliée');
    await page.click('#ppMore summary');
    assert.ok(await page.isVisible('#ppBioGroup'));
    assert.equal(await page.isVisible('#ppYearGroup'), false, 'pas d\'année de thèse pour un mémoire');
    assert.equal(await page.textContent('#ppKind'), 'Mémoires');
    await page.fill('#ppName', 'Plan B');
    await page.fill('#ppBio', 'Mémoire de M2, rendu en juin.');
    // Montrer son avancement est une question, sans réponse déjà cochée ; ce qui manque est dit juste à côté
    assert.deepEqual(await page.$$eval('#ppShow .seg-btn', els => els.map(e => e.getAttribute('aria-checked'))), ['false', 'false']);
    await page.click('#ppSave');
    assert.match(await plain(page, '#ppShow + #ppNeed'), /^Montrer votre avancement, ou le garder pour vous \?/);
    await page.click('#ppShow [data-show="1"]');
    assert.equal(await page.isVisible('#ppNeed'), false);
    // Sans la case de la charte (15 ans ou plus), on ne rejoint pas
    await page.click('#ppSave');
    assert.equal(await plain(page, '#ppCharterRow.need + #ppNeed'), 'Cochez cette case pour rejoindre la promo.');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'ppCharter');
    assert.equal(await stored(page, `profiles/${uid}`), undefined);
    await page.check('#ppCharter');
    await page.screenshot({ path: path.join(SHOTS, '6-01-rejoindre-le-fil.png') });
    await page.click('#ppSave');
    await page.waitForSelector('#promoModal.hidden', { state: 'attached' });
    let prof = await stored(page, `profiles/${uid}`);
    assert.equal(prof.v, 2);
    assert.equal(prof.kind, 'memoire');
    assert.equal(prof.cg, 1);
    assert.equal(prof.bio, 'Mémoire de M2, rendu en juin.');
    assert.equal(prof.year, 0);
    assert.ok(!/fil@example|Vrai Nom|ponts|Introduction|Méthodologie/.test(JSON.stringify(prof)), 'ni adresse, ni nom, ni titre, ni plan');
    assert.match((await stored(page, `users/${uid}/social/main`)).cg, /^\d{4}-\d\d-\d\dT/, 'l\'accord est daté, en privé');
    await page.waitForSelector('#promoCompose:not(.hidden)');
    assert.deepEqual(await rooms(page), ['Tout le monde 4 membres', 'Mémoires 2 membres', 'Thèses 1 membre', 'Livres 1 membre'], 'pas de salle « Abonnements » tant que l\'on ne suit personne');
    // Le champ pour publier : une ligne au repos, ses outils quand on y entre ; il se replie si l'on n'a rien écrit
    assert.equal(await page.isVisible('#promoTools'), false);
    assert.equal(await page.isVisible('#promoSend'), false);
    await page.click('#promoText');
    assert.ok(await page.isVisible('#promoTools'));
    assert.ok(await page.isVisible('#promoSend'));
    await page.click('#promoTitle');
    assert.equal(await page.isVisible('#promoTools'), false);

    // Publier : un texte sur deux lignes, une étiquette, mon avancée jointe
    await page.fill('#promoText', 'Première question :\nvous relisez à voix haute <i>?</i>');
    assert.equal(await plain(page, '#promoAs'), 'Publié sous le nom Plan B', 'on voit sous quel nom on parle');
    assert.equal(await page.isVisible('#promoCount'), false, 'le compteur n\'apparaît que près de la limite');
    await page.fill('#promoText', 'x'.repeat(480));
    assert.match(await plain(page, '#promoCount'), /^480 \/ 600$/);
    assert.ok(await page.isVisible('#promoCount'));
    await page.fill('#promoText', 'Première question :\nvous relisez à voix haute <i>?</i>');
    await page.click('#promoTags >> text=Question');
    assert.equal(await page.getAttribute('#promoTags [data-tag="question"]', 'aria-pressed'), 'true');
    // Ce qui part se lit avant de partir, et se retire ; le dernier retiré, il n'y a plus rien à joindre
    const figs = () => page.$$eval('#promoFigures:not(.hidden) .fig', els => els.map(e => e.textContent.replace(/\u00A0/g, ' ')));
    assert.deepEqual(await figs(), []);
    await page.check('#promoStats');
    assert.deepEqual(await figs(), ['33 % du mémoire', '+2 pages aujourd\'hui'], 'une série d\'un jour ne se montre pas');
    await page.click('#promoFigures >> text=33');
    assert.deepEqual(await figs(), ['+2 pages aujourd\'hui']);
    await page.click('#promoFigures .fig');
    assert.deepEqual([await figs(), await page.isChecked('#promoStats'), await page.isVisible('#promoTools')], [[], false, true]);
    await page.check('#promoStats');
    assert.equal((await figs()).length, 2, 'recochée : tout est de retour');
    await page.click('#promoSend');
    await page.waitForFunction(() => /vous relisez à voix haute/.test(document.querySelector('#promoFeed .post').textContent));
    let mine = await postsOf(page, uid);
    assert.equal(mine.length, 1);
    assert.equal(mine[0].t, 'Première question :\nvous relisez à voix haute <i>?</i>');
    assert.equal(mine[0].tag, 'question');
    assert.equal(mine[0].kind, 'memoire');
    assert.equal(mine[0].name, 'Plan B');
    assert.deepEqual(mine[0].st, { pct: 33, p: 2 }, 'exactement ce qui était affiché');
    assert.deepEqual(mine[0].r, {});
    assert.equal(mine[0].nc, 0);
    assert.deepEqual(Object.keys(mine[0]).filter(k => !['id', 'v', 'uid', 'name', 'kind', 'tag', 't', 'at', 'st', 'r', 'nc'].includes(k)), []);
    const MINE = mine[0].id;
    assert.equal(await page.locator('#promoFeed .post-text i').count(), 0);
    assert.match(await plain(page, `[data-post="${MINE}"]`), /Plan B \(vous\) dans Mémoires Question · à l'instant.*33 % du mémoire.*\+2 pages/);
    assert.equal(await page.inputValue('#promoText'), '');
    assert.equal(await page.isVisible('#promoTools'), false, 'le champ se replie une fois la publication partie');
    assert.equal(await page.isChecked('#promoStats'), false);
    assert.equal(await page.getAttribute('#promoTags [data-tag="question"]', 'aria-pressed'), 'false');
    assert.equal((await stored(page, `profiles/${uid}/meta/rate`)).pn, 1);
    // Tout de suite après : le rythme est tenu, le texte reste dans le champ
    await page.fill('#promoText', 'Et une deuxième aussitôt');
    await page.click('#promoSend');
    await page.waitForSelector('.toast >> text=Une publication toutes les 30 secondes');
    assert.equal((await postsOf(page, uid)).length, 1);
    assert.equal(await page.inputValue('#promoText'), 'Et une deuxième aussitôt');
    await page.fill('#promoText', '');

    // Le cœur donné avant de s'inscrire a été posé aussitôt après ; on le retire et on le remet du même geste
    await page.waitForSelector(heart(ids.P1) + '.on');
    assert.equal(await plain(page, heart(ids.P1)), '2');
    assert.equal(await page.getAttribute(heart(ids.P1), 'aria-pressed'), 'true');
    await page.waitForFunction(([k, u]) => window.__fbStore.get(k).r[u] === 'b', [`posts/${ids.P1}`, uid]);
    await page.click(heart(ids.P1));
    await page.waitForFunction(([k, u]) => !(u in window.__fbStore.get(k).r), [`posts/${ids.P1}`, uid]);
    assert.equal(await plain(page, heart(ids.P1)), '1');
    assert.equal(await page.getAttribute(heart(ids.P1), 'aria-pressed'), 'false');
    await page.click(heart(ids.P1));
    await page.waitForFunction(([k, u]) => window.__fbStore.get(k).r[u] === 'b', [`posts/${ids.P1}`, uid]);

    // La discussion : la publication, ses réponses en bulles, le champ en bas
    const quiet = await page.evaluate(() => window.__fbStore.listening());
    const talkList = () => page.$$eval('#tkReplies .tk-r:not(.sending) .bubble-t', els => els.map(e => e.textContent.replace(/\u00A0/g, ' ')));
    await page.click(bubble(ids.P1));
    await page.waitForSelector('#talkModal:not(.hidden) .tk-r');
    assert.equal(await plain(page, '#tkTitle'), 'Thèses');
    assert.match(await plain(page, '#tkPost'), /Hypothèse Fragile dans Thèses.*Chapitre 3 envoyé à ma direction\. On respire\./);
    assert.match(await plain(page, '#tkReplies .tk-r'), /Marge à gauche ?Bravo, bien joué ! ?30 min · Répondre/);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tkText', 'par la bulle, on écrit tout de suite');
    await page.fill('#tkText', 'Merci pour l\'exemple <u>!</u>');
    await page.click('.tk-send');
    await page.waitForFunction(() => document.querySelectorAll('#tkReplies .tk-r:not(.sending)').length === 2 && !document.querySelector('#tkReplies .sending'));
    assert.equal(await page.inputValue('#tkText'), '');
    assert.equal(await page.locator('#tkReplies .bubble-t u').count(), 0);
    assert.equal(await plain(page, `#tkPost [data-talk="${ids.P1}"]`), '2');
    assert.equal((await stored(page, `posts/${ids.P1}`)).nc, 2);
    const repliesOf = () => page.evaluate(([id, u]) => Object.entries(window.__fbStore.all()).filter(([k, v]) => k.startsWith(`posts/${id}/comments/`) && v.uid === u).map(([k, v]) => ({ id: k.split('/')[3], ...v })), [ids.P1, uid]);
    const myReply = await repliesOf();
    assert.equal(myReply.length, 1);
    assert.equal(myReply[0].t, 'Merci pour l\'exemple <u>!</u>');
    assert.equal(myReply[0].name, 'Plan B');
    // Une réponse aussitôt après : elle s'affiche, et part toute seule quelques secondes plus tard
    await page.fill('#tkText', 'Et encore une chose.');
    await page.press('#tkText', 'Enter');
    await page.waitForSelector('#tkReplies .sending');
    assert.match(await plain(page, '#tkReplies .sending'), /Et encore une chose\. ?Envoi…/);
    assert.equal((await repliesOf()).length, 1);
    await page.waitForFunction(() => document.querySelectorAll('#tkReplies .tk-r:not(.sending)').length === 3 && !document.querySelector('#tkReplies .sending'));
    assert.deepEqual(await talkList(), ['Bravo, bien joué !', 'Merci pour l\'exemple <u>!</u>', 'Et encore une chose.']);
    assert.equal((await repliesOf()).length, 2);
    // Quelqu'un répond pendant que je lis : sa bulle arrive toute seule
    const R9 = rid(0, 'zzzzzzzz');
    await page.evaluate(([id, r]) => window.__fbStore.remoteAll({
      [`posts/${id}/comments/${r}`]: { uid: 'c1', name: 'Chapitre Un', t: '@Plan B on fête ça ce soir ?', at: { __ts: Date.now() } },
      [`posts/${id}`]: { ...window.__fbStore.get(`posts/${id}`), nc: 4, lc: r },
    }), [ids.P1, R9]);
    await page.waitForFunction(() => /on fête ça ce soir/.test(document.getElementById('tkReplies').textContent));
    assert.equal(await plain(page, `#tkPost [data-talk="${ids.P1}"]`), '4');
    assert.equal(await plain(page, `[data-reply="${R9}"] .at`), '@Plan B', 'le nom de la personne à qui l\'on parle ressort');
    await page.screenshot({ path: path.join(SHOTS, '6-02-la-discussion.png') });
    // « Répondre » sous une bulle : le nom est déjà écrit
    await page.click(`[data-reply="${R9}"] >> text=Répondre`);
    assert.equal(await page.inputValue('#tkText'), '@Chapitre Un ');
    await page.fill('#tkText', '');
    // Supprimer ma réponse, depuis son menu
    await page.click(`[data-reply="${myReply[0].id}"] .tk-more`);
    await page.waitForSelector('#postMenuModal:not(.hidden)');
    assert.deepEqual(await page.$$eval('#poList .cm-item', els => els.map(e => e.textContent.trim())), ['Supprimer ma réponse']);
    await page.click('#poList >> text=Supprimer ma réponse');
    await page.waitForFunction(() => document.querySelectorAll('#tkReplies .tk-r').length === 3);
    assert.equal((await stored(page, `posts/${ids.P1}`)).nc, 3);
    assert.equal(await stored(page, `posts/${ids.P1}/comments/${myReply[0].id}`), undefined);
    // Celle de quelqu'un d'autre : voir la fiche, signaler, masquer
    await page.click(`[data-reply="${ids.R1}"] .tk-more`);
    await page.waitForSelector('#postMenuModal:not(.hidden)');
    assert.deepEqual(await page.$$eval('#poList .cm-item', els => els.map(e => e.textContent.trim())), ['Voir la fiche de Marge à gauche', 'Signaler cette réponse', 'Masquer Marge à gauche']);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#postMenuModal.hidden', { state: 'attached' });
    // Un brouillon attend dans la discussion que l'on ferme ; plus rien n'est écouté
    await page.fill('#tkText', 'À finir plus tard');
    assert.ok(await page.evaluate(() => window.__fbStore.listening()) > quiet);
    await page.click('#talkModal .modal-x');
    await page.waitForSelector('#talkModal.hidden', { state: 'attached' });
    assert.equal(await page.evaluate(() => window.__fbStore.listening()), quiet, 'fenêtre fermée : plus d\'écoute');
    assert.match(await plain(page, `[data-post="${ids.P1}"] .post-last`), /Chapitre Un ?@Plan B on fête ça ce soir \? ?Voir les 3 réponses/);
    assert.equal(await plain(page, bubble(ids.P1)), '3');
    await page.click(`[data-post="${ids.P1}"] .post-last`);
    await page.waitForSelector('#talkModal:not(.hidden) .tk-r');
    assert.equal(await page.inputValue('#tkText'), 'À finir plus tard');
    await page.fill('#tkText', '');
    await page.click('#talkModal .modal-x');
    // Un toucher sur le texte ouvre aussi la discussion ; sans réponse, une phrase invite à écrire
    await page.click(`[data-post="${ids.P2}"] .post-text`);
    await page.waitForFunction(() => /Personne n'a encore répondu\. Un mot suffit\./.test(document.getElementById('tkReplies').textContent));
    await page.click('#talkModal .modal-x');
    // Par la bulle vide, le champ est prêt ; ma réponse prend la place de l'invitation
    await page.click(`[data-post="${ids.P2}"] .post-last.ask`);
    await page.waitForFunction(() => document.activeElement.id === 'tkText');
    await page.evaluate(u => window.__fbStore.later(u), uid);
    await page.fill('#tkText', 'En chiffres romains.');
    await page.click('.tk-send');
    await page.waitForFunction(() => document.querySelectorAll('#tkReplies .tk-r:not(.sending)').length === 1 && !document.querySelector('#tkReplies .sending'));
    await page.click('#talkModal .modal-x');
    assert.match(await plain(page, `[data-post="${ids.P2}"] .post-last`), /Plan B ?En chiffres romains\./);
    assert.equal(await page.locator('.post-last.ask').count(), 0);
    assert.deepEqual(await page.$$eval('#promoFeed .post .post-name', els => els.map(e => e.textContent)), ['Plan B (vous)', 'Marge à gauche', 'Hypothèse Fragile', 'Chapitre Un'], 'rien ne saute sous le doigt : l\'ordre tient jusqu\'à la prochaine lecture');
    await page.screenshot({ path: path.join(SHOTS, '6-02-le-fil.png') });
    await page.evaluate(u => window.__fbStore.later(u), uid);

    // Suivre : depuis le menu d'une publication ; la salle « Abonnements » se remplit
    await page.click(`[data-post="${ids.P1}"] .post-more`);
    await page.waitForSelector('#postMenuModal:not(.hidden)');
    assert.deepEqual(await page.$$eval('#poList .cm-item', els => els.map(e => e.textContent.trim())), ['Suivre Hypothèse Fragile', 'Voir la fiche de Hypothèse Fragile', 'Signaler cette publication', 'Masquer Hypothèse Fragile']);
    await page.click('#poList >> text=Suivre Hypothèse Fragile');
    await page.waitForSelector('.toast >> text=Vous suivez Hypothèse Fragile');
    assert.equal((await stored(page, `profiles/a1/followers/${uid}`)).name, 'Plan B');
    assert.ok((await stored(page, `users/${uid}/social/main`)).following.a1);
    await page.click('#promoRooms >> text=Abonnements');
    await page.waitForFunction(() => document.querySelectorAll('#promoFeed .post').length === 2);
    assert.deepEqual(await page.$$eval('#promoFeed .post .post-name', els => els.map(e => e.textContent)), ['Plan B (vous)', 'Hypothèse Fragile']);
    assert.match(await plain(page, '#promoRooms .room.active'), /Abonnements 1 suivi/);
    assert.deepEqual((await rooms(page)).map(t => t.replace(/ \d.*/, '')), ['Tout le monde', 'Mémoires', 'Abonnements', 'Thèses', 'Livres']);

    // Les membres : derrière leur nombre, dans la photo ; on les garde en changeant de salle
    assert.equal(await plain(page, '#promoFacts .cover-link'), '1 membre suivi');
    await page.click('#promoFacts .cover-link');
    await page.waitForSelector('#paneMembers:not(.hidden)');
    assert.equal(await page.isVisible('#paneFil'), false);
    assert.equal(await page.getAttribute('#promoFacts .cover-link', 'aria-pressed'), 'true');
    await page.click('#promoRooms >> text=Thèses');
    await page.waitForFunction(() => document.querySelectorAll('#promoMembers .member').length === 1);
    assert.ok(await page.isVisible('#paneMembers'));
    await page.click('#promoRooms >> text=Tout le monde');
    await page.waitForFunction(() => document.querySelectorAll('#promoMembers .member').length === 4);
    assert.equal(await page.locator('#promoMembers .member').count(), 4);
    assert.match(await plain(page, '#promoMembers'), /Marge à gauche Mémoire\s*Mémoire de master en droit, rendu en juin\. 40 %/);
    assert.equal(await page.getAttribute('#promoMembers [data-follow="a1"]', 'aria-pressed'), 'true');
    assert.equal(await page.locator('#promoMembers [data-follow]').count(), 3, 'on ne se suit pas soi-même');
    assert.match(await plain(page, '#promoCrew'), /^[34] membres ont écrit cette semaine\.$/, 'ce que l\'on fait ensemble, sans classer personne');
    await page.click('#paneMembers >> text=Retour au fil');
    await page.waitForSelector('#paneFil:not(.hidden) .post');
    assert.equal(await page.isVisible('#paneMembers'), false);

    // La fiche d'un membre : type d'écrit, présentation, dernières publications, suivre
    await page.click(`[data-post="${ids.P2}"] .post-name`);
    await page.waitForSelector('#fellowModal:not(.hidden) #fwPosts:not(.hidden)');
    assert.match(await plain(page, '#fellowSheet'), /Étudiant·e de la promo Marge à gauche Mémoire.*Mémoire de master en droit.*Dernières publications.*annexes/);
    assert.equal(await page.getAttribute('#fellowSheet .fw-cover img', 'src'), 'photos/memoire.webp');
    await page.screenshot({ path: path.join(SHOTS, '6-03-fiche.png') });
    // De la fiche, une publication s'ouvre dans sa discussion
    await page.click('#fwPosts .fw-post');
    await page.waitForSelector('#talkModal:not(.hidden)');
    assert.match(await plain(page, '#tkPost'), /annexes/);
    await page.click('#talkModal .modal-x');

    // Signaler une publication, avec un motif
    await page.click(`[data-post="${ids.P2}"] .post-more`);
    await page.click('#poList >> text=Signaler cette publication');
    await page.waitForSelector('#reportModal:not(.hidden)');
    assert.match(await plain(page, '#rpWhat'), /annexes/);
    await page.check('#rpWhy input[value="1"]');
    await page.fill('#rpDetail', 'lien commercial');
    await page.click('#reportModal >> text=Envoyer');
    await page.waitForSelector('.toast >> text=Signalement envoyé');
    const reports = await page.evaluate(() => Object.entries(window.__fbStore.all()).filter(([k]) => k.startsWith('reports/')).map(([, v]) => v));
    assert.equal(reports.length, 1);
    assert.equal(reports[0].by, uid);
    assert.equal(reports[0].target, 'b1');
    assert.equal(reports[0].post, ids.P2);
    assert.equal(reports[0].why, 'Publicité ou démarchage : lien commercial');

    // Masquer un membre : ses publications disparaissent pour moi seul·e ; on le réaffiche depuis « Ma fiche »
    const dialogs = page._dialogs.length;
    await page.click(`[data-post="${ids.P3}"] .post-more`);
    await page.click('#poList >> text=Masquer Chapitre Un');
    await page.waitForFunction(id => !document.querySelector(`[data-post="${id}"]`), ids.P3);
    assert.equal(page._dialogs.length, dialogs + 1, 'masquer demande confirmation');
    assert.equal((await stored(page, `users/${uid}/social/main`)).muted.c1, 'Chapitre Un');
    assert.ok(await stored(page, `posts/${ids.P3}`), 'la publication, elle, n\'a pas bougé');
    await page.click('#promoMe >> text=Ma fiche');
    await page.waitForSelector('#ppMutedRow:not(.hidden)');
    assert.equal(await page.isVisible('#ppCharterRow'), false, 'la charte est déjà acceptée');
    await page.click('#ppMuted >> text=Réafficher');
    await page.waitForSelector('#ppMutedRow.hidden', { state: 'attached' });
    await page.click('#promoModal >> text=Annuler');
    await page.waitForSelector(`[data-post="${ids.P3}"]`);

    // Supprimer ma publication
    await page.click(`[data-post="${MINE}"] .post-more`);
    assert.deepEqual(await page.$$eval('#poList .cm-item', els => els.map(e => e.textContent.trim())), ['Supprimer ma publication']);
    await page.click('#poList >> text=Supprimer ma publication');
    await page.waitForFunction(id => !document.querySelector(`[data-post="${id}"]`), MINE);
    assert.equal((await postsOf(page, uid)).length, 0);

    // Quitter la promo : la fiche, les réactions, les abonnements et les réglages privés du fil partent
    await page.fill('#promoText', 'Une dernière pour la route');
    await page.click('#promoSend');
    await page.waitForFunction(() => /Une dernière pour la route/.test(document.querySelector('#promoFeed .post').textContent));
    await page.click('#promoMe >> text=Ma fiche');
    await page.click('#ppLeave');
    await page.waitForSelector('.toast >> text=Vous avez quitté la promo');
    const left = await page.evaluate(u => Object.keys(window.__fbStore.all()).filter(k => k.includes(u) && !k.startsWith(`users/${u}/thesis/`)), uid);
    // (le signalement envoyé reste jusqu'à son traitement ; le compteur de rythme ne s'efface que le lendemain)
    assert.deepEqual(left.filter(k => k !== `profiles/${uid}/meta/rate` && !k.startsWith('reports/')), [], 'plus rien de moi dans la promo');
    assert.equal(await page.evaluate(u => JSON.stringify(Object.entries(window.__fbStore.all()).filter(([k]) => k.startsWith('posts/'))).includes(u), uid), false, 'ni publication, ni réponse, ni réaction');
    assert.ok(await docOf(page, uid), 'le journal, lui, ne bouge pas');
    await page.waitForSelector('#promoJoin:not(.hidden)');
    assert.equal(await page.isVisible('#promoCompose'), false);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Promo, premiers pas : une ligne sur le tableau de bord s\'il y a du nouveau, et le geste reprend une fois inscrit', async () => {
    const day = 864e5;
    const visit = async (uid, extra = {}, seen = 0) => {
      const { ids, store } = feedStore();
      const s = { [`users/${uid}/thesis/main`]: clone(V1_DOC), ...store };
      for (const [k, v] of Object.entries(extra)) { const key = k.replace(/P(\d)/, (_, n) => ids['P' + n]); if (v === null) delete s[key]; else s[key] = { ...(s[key] || {}), ...v }; }
      const o = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: `${uid}@example.com` }, store: s, config: { promo: true, social: true } });
      if (seen) await o.ctx.addInitScript(([k, t]) => { if (!localStorage.getItem(k)) localStorage.setItem(k, String(t)); }, [`jdb_fil_vu_${uid}`, Date.now() - seen]);
      await o.page.goto(BASE);
      await o.page.waitForSelector('.chapter-card');
      return { ...o, ids };
    };
    const lineOf = async (uid, extra, seen) => {
      const { ctx, page } = await visit(uid, extra, seen);
      await page.waitForTimeout(700);
      const text = (await page.isVisible('#tdPromo')) ? await plain(page, '#tdPromoTxt') : null;
      assert.deepEqual(page._errors, []);
      await ctx.close();
      return text;
    };
    // Ce qui s'est dit depuis ma visite : une question qui attend d'abord, et chez ceux qui écrivent la même chose que moi ; sinon, rien
    const lines = await Promise.all([
      lineOf('l_these'),
      lineOf('l_repondue', { 'posts/P2': { nc: 1 } }),
      lineOf('l_memoire', { 'users/l_memoire/thesis/main': { version: 2, workType: 'memoire' } }),
      lineOf('l_vu', {}, 60e3),
      lineOf('l_masque', { 'users/l_masque/social/main': { muted: { a1: 'Hypothèse Fragile' } } }),
      lineOf('l_moi', { 'posts/P1': { uid: 'l_moi' }, 'posts/P2': null, 'posts/P3': null }),
      lineOf('l_vieux', { 'posts/P1': null, 'posts/P2': null, 'posts/P3': null, [`posts/${pid(20 * day, 'dddddddd')}`]: { v: 1, uid: 'a1', name: 'Hypothèse Fragile', kind: 'these', tag: '', t: 'Une nouvelle du mois dernier.', at: ts(20 * day), r: {}, nc: 0 } }),
    ]);
    assert.deepEqual(lines, [
      'Marge à gauche demande : Vous numérotez vos annexes comment ?',
      'Hypothèse Fragile, dans la promo : Chapitre 3 envoyé à ma direction. On respire.',
      'Marge à gauche demande : Vous numérotez vos annexes comment ?',
      null,
      'Marge à gauche demande : Vous numérotez vos annexes comment ?',
      null,
      null,
    ]);

    // On m'a répondu : la ligne le dit, avec les mots, jusqu'à ce que je les aie lus ; une réponse de quelqu'un que je masque, non
    const member = (uid, more = {}) => ({ [`profiles/${uid}`]: fellow('Plan B', { v: 2, cg: 1 }), [`users/${uid}/social/main`]: { cg: new Date().toISOString(), seen: {}, ...more }, 'posts/P1': { uid, name: 'Plan B' } });
    const quiet = await lineOf('l_masquee', { ...member('l_masquee', { muted: { b1: 'Marge à gauche' } }), 'posts/P2': null });
    assert.doesNotMatch(String(quiet), /répondu/);
    const a = await visit('l_reponse', member('l_reponse'));
    await a.page.waitForSelector('#tdPromo:not(.hidden)');
    assert.equal(await plain(a.page, '#tdPromoTxt'), 'Marge à gauche vous a répondu : Bravo, bien joué !');
    await a.page.tap('#tdPromo');
    await a.page.waitForSelector('#talkModal:not(.hidden) .tk-r');
    assert.match(await plain(a.page, '#tkReplies'), /Bravo, bien joué !/);
    await a.page.evaluate(() => { closeModal('talkModal'); setView('these'); });
    await a.page.waitForTimeout(400);
    assert.equal((await a.page.isVisible('#tdPromo')) ? await plain(a.page, '#tdPromoTxt') : null, null, 'lue : la ligne s\'en va');
    assert.deepEqual(a.page._errors, []);
    await a.ctx.close();

    // De la ligne à la discussion, de la discussion à l'inscription, et la réponse s'écrit aussitôt
    const { ctx, page, ids } = await visit('u_pas');
    const signUp = async name => {
      await page.waitForSelector('#promoModal:not(.hidden)');
      assert.equal(await page.isVisible('#ppField'), false, 'un pseudonyme suffit : le reste est replié');
      if (name) await page.fill('#ppName', name);
      await page.tap('#ppShow [data-show="1"]');
      await page.check('#ppCharter');
      await page.tap('#ppSave');
      await page.waitForSelector('#promoModal.hidden', { state: 'attached' });
    };
    await page.waitForSelector('#tdPromo:not(.hidden)');
    assert.ok(!/Personne ne vous voit/.test((await toasts(page)).join('|')), 'le fil se présente tout seul : pas de message en plus');
    await page.tap('#tdPromo');
    await page.waitForSelector('#talkModal:not(.hidden)');
    assert.equal(await plain(page, '#tkJoin'), 'Rejoignez la promo pour répondre.');
    assert.equal(await page.isVisible('#tkForm'), false);
    // Refermer sans rejoindre n'engage à rien
    await page.tap('#tkJoin button');
    await page.waitForSelector('#promoModal:not(.hidden)');
    await page.tap('#promoModal >> text=Annuler');
    assert.equal(await stored(page, 'profiles/u_pas'), undefined);
    assert.ok(await page.isVisible('#tkJoin'));
    await page.tap('#tkJoin button');
    await signUp('Plan B');
    assert.ok(await page.isVisible('#tkForm'), 'la discussion est restée ouverte, le champ est là');
    assert.equal(await page.isVisible('#tkJoin'), false);
    await page.fill('#tkText', 'Ça donne du courage.');
    await page.tap('.tk-send');
    await page.waitForFunction(() => /Ça donne du courage/.test(document.getElementById('tkReplies').textContent));
    // La ligne a fait son office : elle s'en va
    await page.evaluate(() => { closeModal('talkModal'); setView('these'); });
    await page.waitForTimeout(500);
    assert.equal(await page.isVisible('#tdPromo'), false);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Un cœur, un abonnement : posés après l'inscription, oubliés si l'on renonce
    const b = await visit('u_coeur');
    await b.page.evaluate(() => setView('promo'));
    await b.page.waitForSelector(heart(b.ids.P1));
    await b.page.tap(heart(b.ids.P1));
    await b.page.waitForSelector('#promoModal:not(.hidden)');
    await b.page.waitForSelector('.toast >> text=votre cœur sera posé ensuite');
    await b.page.tap('#promoModal >> text=Annuler');
    await b.page.evaluate(() => openPromoProfile());
    await b.page.waitForSelector('#promoModal:not(.hidden)');
    await b.page.tap('#ppShow [data-show="1"]');
    await b.page.check('#ppCharter');
    await b.page.tap('#ppSave');
    await b.page.waitForSelector('#promoModal.hidden', { state: 'attached' });
    await b.page.waitForTimeout(400);
    assert.deepEqual((await stored(b.page, `posts/${b.ids.P1}`)).r, { b1: 'b' }, 'le geste abandonné ne revient pas plus tard');
    assert.deepEqual(b.page._errors, []);
    await b.ctx.close();
    const c = await visit('u_garde');
    await c.page.evaluate(() => setView('promo'));
    await c.page.waitForSelector(heart(c.ids.P1));
    await c.page.tap(heart(c.ids.P1));
    await c.page.waitForSelector('#promoModal:not(.hidden)');
    await c.page.tap('#ppShow [data-show="0"]');
    await c.page.check('#ppCharter');
    await c.page.tap('#ppSave');
    await c.page.waitForSelector(heart(c.ids.P1) + '.on');
    await c.page.waitForFunction(k => window.__fbStore.get(k).r.u_garde === 'b', `posts/${c.ids.P1}`);
    assert.deepEqual(c.page._errors, []);
    await c.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Promo : « pour moi » et « quitter » choisis sur un autre appareil ne sont pas défaits par cet onglet', async () => {
    const uid = 'u_deux', key = `profiles/${uid}`;
    const { store } = feedStore();
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, trackedSince: addDays(TODAY, -20), activity: { [addDays(TODAY, -1)]: 1 } });
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'deux@example.com' }, store: { [`users/${uid}/thesis/main`]: doc, ...store }, config: { promo: true, social: true } });
    await page.goto(BASE);
    await page.waitForSelector('#viewTabs:not(.hidden)');
    await page.click('.sidebar [data-view="promo"]');
    await page.click('#promoJoin >> text=Rejoindre la promo');
    await page.waitForSelector('#promoModal:not(.hidden)');
    await page.fill('#ppName', 'Deux Écrans');
    await page.click('#ppShow [data-show="1"]');
    await page.check('#ppCharter');
    await page.click('#ppSave');
    await page.waitForSelector('#promoModal.hidden', { state: 'attached' });
    assert.notEqual((await stored(page, key)).week, '', 'la fiche montre l\'avancée');
    // « Je le garde pour moi », choisi depuis le téléphone ; puis une page notée dans cet onglet resté ouvert
    await page.evaluate(([k, u]) => {
      const p = window.__fbStore.get(k);
      window.__fbStore.remoteSet(k, { ...p, week: '', pct: 0, weekPages: 0, streak: 0, heat: {} }, false);
      window.__fbStore.remoteSet(`users/${u}/social/main`, { quiet: true });
    }, [key, uid]);
    await page.click('.sidebar [data-view="these"]');
    await page.click('#tdPrimary');
    await page.waitForTimeout(5200);
    let p = await stored(page, key);
    assert.deepEqual([p.week, p.pct, p.weekPages, p.streak, p.heat], ['', 0, 0, 0, {}], 'les chiffres restent pour soi');
    // La promo quittée sur l'autre appareil : la fiche n'est pas recréée
    await page.evaluate(k => window.__fbStore.del(k), key);
    await page.click('#tdPrimary');
    await page.waitForTimeout(5200);
    assert.equal(await stored(page, key), undefined, 'aucune fiche recréée');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Promo : « pour moi » choisi ailleurs tient aussi depuis « Ma fiche », une note partagée et le texte proposé', async () => {
    // Chaque geste sur son propre compte : le précédent ne doit pas avoir fait relire le choix à l'onglet
    for (const path of ['fiche', 'note', 'texte', 'quittee']) {
      const uid = `u_vieux_${path}`, key = `profiles/${uid}`;
      const { store } = feedStore();
      const doc = clone(V1_DOC);
      Object.assign(doc, { version: 2, trackedSince: addDays(TODAY, -20), activity: { [TODAY]: 1, [addDays(TODAY, -1)]: 1 } });
      const { ctx, page } = await newPage(browser, { user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: doc, ...store }, config: { promo: true, social: true } });
      await page.goto(BASE);
      await page.waitForSelector('#viewTabs:not(.hidden)');
      await page.click('.sidebar [data-view="promo"]');
      await page.click('#promoJoin >> text=Rejoindre la promo');
      await page.waitForSelector('#promoModal:not(.hidden)');
      await page.fill('#ppName', 'Vieil Onglet');
      await page.click('#ppShow [data-show="1"]');
      await page.check('#ppCharter');
      await page.click('#ppSave');
      await page.waitForSelector('#promoModal.hidden', { state: 'attached' });
      // Le téléphone choisit « Je le garde pour moi » (ou quitte la promo) ; cet onglet, resté ouvert, ne le sait pas
      await page.evaluate(([k, u]) => {
        const p = window.__fbStore.get(k);
        window.__fbStore.remoteSet(k, { ...p, week: '', pct: 0, weekPages: 0, streak: 0, heat: {} }, false);
        window.__fbStore.remoteSet(`users/${u}/social/main`, { quiet: true });
      }, [key, uid]);
      const hidden = async () => { const p = await stored(page, key); assert.deepEqual([p.week, p.pct, p.weekPages, p.streak, p.heat], ['', 0, 0, 0, {}], path); };
      const openMine = async () => { await page.click('#promoMe >> text=/^Ma fiche$/'); await page.waitForSelector('#promoModal:not(.hidden)'); };
      const save = async () => { await page.click('#ppSave'); await page.waitForSelector('#promoModal.hidden', { state: 'attached' }); };
      if (path === 'fiche') {
        await openMine();
        await page.waitForFunction(() => document.querySelector('#ppShow [data-show="0"]').getAttribute('aria-checked') === 'true');
        await page.fill('#ppBio', 'Histoire des ponts.');
        await save();
        await hidden();
        assert.equal((await stored(page, key)).bio, 'Histoire des ponts.');
        assert.equal(await page.evaluate(u => window.__fbStore.get(`users/${u}/social/main`).quiet, uid), true);
      } else if (path === 'note') {
        // Une note sans page, partagée depuis le journal : rien ne change aux chiffres, le choix se relit quand même
        await page.click('.sidebar [data-view="these"]');
        await page.evaluate(() => window.openLogModal());
        await page.waitForSelector('#logModal:not(.hidden)');
        await page.fill('#logPages', '');                     // une note seule : les chiffres ne bougent pas
        await page.fill('#logNote', 'Relu le chapitre deux.');
        await page.check('#logShare');
        await page.click('#logModal .btn-primary');
        await page.waitForFunction(u => Object.entries(window.__fbStore.all()).some(([k, v]) => /^posts\/[^/]+$/.test(k) && v.uid === u), uid);
        assert.equal((await postsOf(page, uid))[0].st, undefined, 'la note part sans chiffres');
        await hidden();
      } else if (path === 'texte') {
        // « Le dire à la promo » ne coche pas l'avancement d'avance
        await page.evaluate(() => { promoDo('pane', 'fil'); tellPromo(); });
        await page.waitForSelector('#promoCompose.open');
        await page.waitForFunction(() => !document.getElementById('promoStats').checked);
      } else {
        await openMine();
        await page.evaluate(k => window.__fbStore.del(k), key);
        await save();
        assert.equal(await stored(page, key), undefined, 'aucune fiche recréée');
        assert.match((await toasts(page)).join('|'), /retirée sur un autre appareil/);
      }
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Promo : garder son avancement pour soi (aucun chiffre), puis le montrer', async () => {
    const uid = 'u_discret', key = `profiles/${uid}`;
    const { store } = feedStore();
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, trackedSince: addDays(TODAY, -20), activity: { [TODAY]: 3, [addDays(TODAY, -1)]: 1 } });
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'discret@example.com' },
      store: { [`users/${uid}/thesis/main`]: doc, ...store }, config: { promo: true, social: true } });
    await page.goto(BASE);
    await page.waitForSelector('#tabPromo:not(.hidden)');
    await page.tap('#tabPromo');
    await page.waitForSelector('#promoFeed .post');
    await page.tap('#promoJoin >> text=Rejoindre la promo');
    await page.waitForSelector('#promoModal:not(.hidden)');
    await page.fill('#ppName', 'Plan B');
    await page.tap('#ppShow [data-show="0"]');
    assert.match(await plain(page, '#ppShowHint'), /^Personne ne voit vos chiffres\./);
    await page.check('#ppCharter');
    await page.tap('#ppSave');
    await page.waitForSelector('#promoModal.hidden', { state: 'attached' });
    const hidden = async () => {
      const p = await stored(page, key);
      assert.deepEqual([p.week, p.pct, p.weekPages, p.streak, p.heat], ['', 0, 0, 0, {}], 'aucun chiffre ne quitte le journal');
    };
    await hidden();
    assert.match(await plain(page, '#promoMe .pm-stats'), /^Avancement gardé pour vous/);
    // Dans la liste des membres, sans pourcentage, et pas compté parmi ceux qui ont écrit
    const crew = () => plain(page, '#promoCrew');
    await page.evaluate(() => promoDo('pane', 'members'));
    const before = await crew();
    const row = () => page.$$eval('#paneMembers .member', els => els.map(e => e.textContent.replace(/\s+/g, ' ')).find(t => /Plan B/.test(t)));
    assert.doesNotMatch(await row(), /%/);
    await page.evaluate(() => { promoDo('pane', 'fil'); tellPromo(); });
    await page.waitForSelector('#promoCompose.open');
    assert.equal(await page.isChecked('#promoStats'), false, '« Joindre mon avancée » reste à cocher soi-même');
    await page.fill('#promoText', '');
    // Noter des pages ne le trahit pas, ni une note partagée depuis le journal
    await page.evaluate(() => { setView('these'); window.openLogModal(); });
    await page.waitForSelector('#logModal:not(.hidden)');
    await page.fill('#logPages', '2');
    await page.fill('#logNote', 'Deux pages ce matin.');
    await page.check('#logShare');
    await page.tap('#logModal .btn-primary');
    await page.waitForFunction(u => Object.entries(window.__fbStore.all()).some(([k, v]) => /^posts\/[^/]+$/.test(k) && v.uid === u), uid);
    assert.equal((await postsOf(page, uid))[0].st, undefined, 'une note partagée part sans chiffres');
    await page.waitForTimeout(300);
    await hidden();

    // Vu par quelqu'un d'autre : le pseudonyme, la présentation, et rien de l'avancement
    const mine = await stored(page, key);
    const other = await newPage(browser, { user: { uid: 'u_voisine', email: 'voisine@example.com' }, store: { 'users/u_voisine/thesis/main': clone(V1_DOC), ...store, [key]: mine }, config: { promo: true, social: true } });
    await other.page.goto(BASE);
    await other.page.waitForSelector('#viewTabs:not(.hidden)');
    await other.page.click('.view-tab[data-view="promo"]');
    await other.page.waitForSelector('#promoFeed .post');
    await other.page.evaluate(id => openFellow(id), uid);
    await other.page.waitForSelector('#fellowModal:not(.hidden)');
    assert.match(await plain(other.page, '#fellowSheet'), /Plan B/);
    assert.doesNotMatch(await plain(other.page, '#fellowSheet'), /%|cette semaine|de suite|garde/);
    assert.equal(await other.page.locator('#fellowSheet .heatmap').count(), 0);
    assert.deepEqual(other.page._errors, []);
    await other.ctx.close();

    // On change d'avis dans « Ma fiche »
    await page.evaluate(() => { setView('promo'); openPromoProfile(); });
    await page.waitForSelector('#promoModal:not(.hidden)');
    assert.equal(await page.getAttribute('#ppShow [data-show="0"]', 'aria-checked'), 'true');
    assert.equal(await page.isVisible('#ppLinkRow'), false, 'une fiche sans chiffres n\'a rien à montrer par son lien');
    await page.tap('#ppShow [data-show="1"]');
    assert.ok(await page.isVisible('#ppLinkRow'));
    await page.tap('#ppSave');
    await page.waitForSelector('#promoModal.hidden', { state: 'attached' });
    const open = await stored(page, key);
    assert.ok(/^\d{4}-S\d\d$/.test(open.week) && open.pct > 0 && open.weekPages > 0 && open.streak > 0, JSON.stringify(open));
    await page.evaluate(() => promoDo('pane', 'members'));
    assert.match(await row(), /Plan B \(vous\).*%/);
    assert.equal(parseInt(await crew(), 10), parseInt(before, 10) + 1, 'une personne de plus a écrit cette semaine');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Partager : l\'image ou le message, à l\'ordinateur et au téléphone, une panne rattrapée, « Le dire à la promo »', async () => {
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, trackedSince: addDays(TODAY, -20), activity: { [addDays(TODAY, -1)]: 2 }, milestones: { 25: true } });
    doc.chapters[1].subsections[1].writtenPages = 30; doc.chapters[2].writtenPages = 1;         // 57 pages sur 115 : la suivante passe la moitié
    const TEXT = 'J\'en suis à 50 % de ma thèse : 58 pages sur 115.';
    const PUB = ' Je suis mon avancée avec Le Journal de Bord : https://lejournaldebord.org/';
    const flat = t => t.replace(/[\u00A0\u202F]/g, ' ');
    const ways = page => page.$$eval('#shareActions button', els => els.map(e => e.textContent));
    const image = page => page.waitForSelector('#sharePreview img', { timeout: 25000 });
    const member = uid => ({ [`users/${uid}/thesis/main`]: clone(doc), [`profiles/${uid}`]: fellow('Plan B', { v: 2, kind: 'these', cg: 1 }), ...feedStore().store });

    const ordi = async () => {
      const uid = 'u_part_o';
      const { ctx, page } = await newPage(browser, { user: { uid, email: 'o@example.com' }, store: member(uid), config: { promo: true, social: true } });
      await ctx.grantPermissions(['clipboard-read', 'clipboard-write']);
      await page.goto(BASE);
      await page.waitForSelector('.chapter-card');
      // La moitié passée : le message propose de partager, et s'efface devant la fenêtre
      await page.click('#tdPrimary');
      const said = page.locator('.toast', { has: page.locator('text=Partager') });
      await said.waitFor();
      await said.locator('text=Partager').click();
      await page.waitForSelector('#shareModal:not(.hidden)');
      assert.equal(await said.count(), 0);
      await image(page);
      assert.deepEqual(await ways(page), ['Copier l\'image', 'Télécharger']);
      await page.click('[data-share="copy"]');
      await page.waitForSelector('.toast >> text=Image copiée');
      assert.deepEqual(await page.evaluate(async () => (await navigator.clipboard.read()).flatMap(x => x.types)), ['image/png']);
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-share="download"]')]);
      assert.equal(dl.suggestedFilename(), 'mon-avancement-these.png');
      assert.ok(!page._requests.some(u => /cdnjs|jsdelivr/.test(u)), 'tout vient du site lui-même');
      // La phrase de l'image : une autre, ou aucune ; elle ne change pas quand on change de format
      const words = () => page.evaluate(() => document.getElementById('igpFooter').textContent);
      const first = await words();
      assert.ok(first.length > 5);
      await page.click('#shareSeg >> text=Story');
      await page.waitForSelector('#sharePreview img.story', { timeout: 25000 });
      assert.equal(await words(), first);
      await page.click('#shareWords >> text=Une autre phrase');
      await image(page);
      assert.notEqual(await words(), first);
      await page.click('#shareNoWords');
      await image(page);
      assert.equal(await words(), '');
      assert.equal(await page.isVisible('#shareNoWords'), false);
      // Sans la bibliothèque de dessin : on le dit, et le même message part en mots
      await page.evaluate(() => { closeModal('shareModal'); window.html2canvas = undefined; });
      await page.route('**/vendor/html2canvas/*', r => r.abort());
      await page.click('#mobileMenu >> text=Partager mon avancée');
      await page.waitForSelector('.share-err');
      assert.deepEqual(await ways(page), ['Envoyer un message', 'Réessayer']);
      await page.click('[data-share="text"]');
      await page.waitForSelector('.toast >> text=Message copié');
      assert.equal(flat(await page.evaluate(() => navigator.clipboard.readText())), TEXT + PUB);
      await page.unroute('**/vendor/html2canvas/*');
      await page.click('[data-share="retry"]');
      await image(page);
      // La promo : le message est posé dans le champ, avec l'avancée ; rien n'est publié sans relecture
      const before = (await postsOf(page, uid)).length;
      await page.click('#sharePromo button');
      await page.waitForSelector('#promoCompose.open');
      assert.equal(flat(await page.inputValue('#promoText')), 'J\'en suis à 58 pages sur 115.', 'le pourcentage est joint à côté');
      assert.ok(await page.isChecked('#promoStats'));
      assert.equal(await page.getAttribute('#promoTags [data-tag="victoire"]', 'aria-pressed'), 'true');
      assert.equal((await postsOf(page, uid)).length, before);
      assert.deepEqual(page._errors.filter(e => !/Image à partager/.test(e)), []);
      await ctx.close();
    };
    const tel = async () => {
      const uid = 'u_part_t';
      const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 't@example.com' }, store: { [`users/${uid}/thesis/main`]: clone(doc) } });
      await ctx.addInitScript(() => { navigator.canShare = () => true; navigator.share = async d => { window.__sent = { text: d.text, files: (d.files || []).map(f => f.name) }; }; });
      await page.goto(BASE);
      await page.waitForSelector('.chapter-card');
      await page.evaluate(() => openShareModal());
      await image(page);
      assert.deepEqual(await ways(page), ['Télécharger', 'Partager…']);
      assert.equal(await page.isVisible('#sharePromo'), false, 'la promo est fermée : on n\'en parle pas');
      await page.tap('[data-share="native"]');
      await page.waitForFunction(() => window.__sent);
      const sent = await page.evaluate(() => window.__sent);
      assert.deepEqual(sent.files, ['mon-avancement-these.png']);
      assert.equal(flat(sent.text), 'J\'en suis à 50 % de ma thèse : 57 pages sur 115.' + PUB);
      assert.deepEqual(page._errors, []);
      await ctx.close();
    };
    await Promise.all([ordi(), tel()]);
  });

  /* ------------------------------------------------------------ */
  await test('Le fil : encore vide, la phrase d\'accueil dit la bonne chose à faire', async () => {
    const cases = {
      visiteur: [null, /Rejoignez la promo pour écrire/],
      avant: [{}, /Acceptez la charte pour écrire/],
      membre: [{ v: 2, kind: 'these', cg: 1 }, /lancez-vous/],
    };
    await Promise.all(Object.entries(cases).map(async ([uid, [fiche, phrase]]) => {
      const store = { [`users/${uid}/thesis/main`]: V1_DOC };
      if (fiche) store[`profiles/${uid}`] = fellow('Plan B', fiche);
      const { ctx, page } = await newPage(browser, { user: { uid, email: uid + '@example.com' }, store, config: { promo: true, social: true } });
      await page.goto(BASE);
      await page.waitForSelector('#viewTabs:not(.hidden)');
      await page.click('.view-tab[data-view="promo"]');
      await page.waitForFunction(() => /encore vide ici/.test(document.getElementById('promoFeed').textContent));
      assert.match(await plain(page, '#promoFeed'), phrase, uid);
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }));
  });

  await test('Le fil : charte pour les membres d\'avant, « Pour vous », note du journal partagée, modération, suppression du compte', async () => {
    const uid = 'u_ancien';
    const { ids, store } = feedStore();
    const M1 = pid(5 * 3600e3, 'mmmmmmmm');
    const R2 = rid(4 * 3600e3, 'ssssssss');
    const followedAt = new Date(Date.now() - 3600e3).toISOString();
    const EVIL = 'x\'"><img src=x onerror=window.__pwned=1>';
    Object.assign(store, {
      [`users/${uid}/thesis/main`]: V1_DOC,
      // Une fiche d'avant le fil : ni type d'écrit, ni charte
      [`profiles/${uid}`]: fellow('Plan B', { field: 'Histoire', year: 2, pct: 33, notes: [{ d: addDays(TODAY, -3), t: 'Une note partagée avant le fil.', p: 1 }] }),
      [`posts/${M1}`]: { v: 1, uid, name: 'Plan B', kind: 'these', tag: '', t: 'Qui relit son introduction en dernier ?', at: ts(5 * 3600e3), r: { a1: 'b', b1: 'c' }, nc: 1, lc: R2 },
      [`posts/${M1}/comments/${R2}`]: { uid: 'a1', name: 'Hypothèse Fragile', t: 'Toujours en dernier.', at: ts(4 * 3600e3) },
      [`profiles/${uid}/followers/b1`]: { at: followedAt, name: 'Marge à gauche' },
      [`admins/${uid}`]: { since: '2026-12-01' },
      'reports/b1_c1_1': { by: 'b1', target: 'c1', name: 'Chapitre Un', text: 'Mille mots avant le café', at: new Date().toISOString(), post: ids.P3, why: 'Publicité ou démarchage' },
      [`reports/${EVIL}`]: { by: 'zz', target: 'a1', name: '<i>Pirate</i>', text: '<img src=x onerror=window.__pwned=1>', at: new Date(Date.now() - 1000).toISOString() },
    });
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'ancien@example.com' }, store, config: { promo: true, social: true } });
    await page.goto(BASE);
    await page.waitForSelector('#viewTabs:not(.hidden)');
    // Du nouveau pour moi : un point sur l'onglet, avant même d'ouvrir la promo
    await page.waitForSelector('.view-tab[data-view="promo"].has-news');
    assert.equal(await page.isVisible('#logShareRow'), false);
    await page.click('.view-tab[data-view="promo"]');
    await page.waitForSelector('#promoFeed .post');
    assert.equal(await page.locator('#promoFeed .post').count(), 4);

    // Membre d'avant : on lit, mais on n'écrit qu'après avoir accepté la charte
    assert.ok(await page.isVisible('#promoCharter'));
    assert.equal(await page.isVisible('#promoCompose'), false);
    assert.match(await plain(page, '#promoFeed'), /Avant le fil.*Une note partagée avant le fil/);
    await page.click(heart(ids.P1));
    await page.waitForSelector('#charterModal:not(.hidden)');
    assert.deepEqual((await stored(page, `posts/${ids.P1}`)).r, { b1: 'b' }, 'pas de réaction avant la charte');
    assert.match(await plain(page, '#charterModal'), /On s'encourage.*On reste sous pseudonyme.*On ne vend rien.*On respecte la loi.*On signale.*15 ans ou plus/);
    await page.click('#chAccept');
    await page.waitForSelector('.toast >> text=Cochez la case');
    assert.equal((await stored(page, `profiles/${uid}`)).cg, undefined);
    await page.check('#chAge');
    await page.screenshot({ path: path.join(SHOTS, '6-04-charte.png') });
    await page.click('#chAccept');
    await page.waitForSelector('#charterModal.hidden', { state: 'attached' });
    const prof = await stored(page, `profiles/${uid}`);
    assert.equal(prof.cg, 1);
    assert.equal(prof.v, 2);
    assert.equal(prof.kind, 'these');
    assert.equal(prof.notes.length, 1, 'les notes d\'avant sont gardées');
    await page.waitForSelector('#promoCompose:not(.hidden)');
    assert.equal(await page.isVisible('#promoCharter'), false);

    // « Pour vous » : réactions et réponses reçues, nouvel abonnement ; lu une fois, le compteur retombe
    assert.equal(await plain(page, '#promoBellN'), '2');
    await page.click('#promoBell');
    await page.waitForSelector('#newsModal:not(.hidden)');
    assert.match(await plain(page, '#nwList'), /Marge à gauche suit maintenant vos publications/);
    assert.match(await plain(page, '#nwList'), /2 cœurs et 1 réponse sur « Qui relit son introduction en dernier \? »/);
    assert.match(await plain(page, '#nwFoot'), /1 abonné·e/);
    await page.waitForFunction(() => document.getElementById('promoBellN').classList.contains('hidden'));
    assert.equal(await page.locator('.view-tab[data-view="promo"].has-news').count(), 0);
    const seen = (await stored(page, `users/${uid}/social/main`)).seen;
    assert.deepEqual(seen.p[M1], { r: 2, n: 1 });
    assert.equal(seen.f, followedAt);
    // De là, on va droit à la discussion
    await page.click('#nwList .news-item >> nth=1');
    await page.waitForSelector('#talkModal:not(.hidden) .tk-r');
    assert.equal(await page.isVisible('#newsModal'), false);
    assert.match(await plain(page, '#tkReplies .tk-r'), /Hypothèse Fragile ?Toujours en dernier\./);
    // Je réponds sous ma propre publication : ce n'est pas une nouveauté pour moi
    await page.fill('#tkText', 'Noté, merci.');
    await page.click('.tk-send');
    await page.waitForFunction(() => document.querySelectorAll('#tkReplies .tk-r:not(.sending)').length === 2 && !document.querySelector('#tkReplies .sending'));
    // Sous ma publication, je peux retirer la réponse d'un autre
    await page.click(`[data-reply="${R2}"] .tk-more`);
    await page.waitForSelector('#postMenuModal:not(.hidden)');
    assert.ok((await page.$$eval('#poList .cm-item', els => els.map(e => e.textContent.trim()))).includes('Supprimer cette réponse'));
    await page.keyboard.press('Escape');
    await page.click('#talkModal .modal-x');
    await page.waitForSelector('#talkModal.hidden', { state: 'attached' });
    await page.click('#promoBell');
    await page.waitForSelector('#newsModal:not(.hidden)');
    assert.match(await plain(page, '#nwList'), /Rien de nouveau/);
    await page.click('#newsModal >> text=Fermer');
    // Je réponds chez quelqu'un d'autre ; la discussion continue sans moi : je l'apprends, et la lire suffit
    await page.evaluate(u => window.__fbStore.later(u), uid);
    await page.click(bubble(ids.P2));
    await page.waitForSelector('#talkModal:not(.hidden)');
    await page.fill('#tkText', 'Annexe 1, annexe 2, tout simplement.');
    await page.click('.tk-send');
    await page.waitForFunction(() => document.querySelectorAll('#tkReplies .tk-r:not(.sending)').length === 1 && !document.querySelector('#tkReplies .sending'));
    await page.waitForFunction(([u, id]) => ((window.__fbStore.get(`users/${u}/social/main`).seen.t || {})[id] || {}).n === 1, [uid, ids.P2]);
    await page.click('#talkModal .modal-x');
    await page.evaluate(([id, r]) => window.__fbStore.remoteAll({
      [`posts/${id}/comments/${r}`]: { uid: 'b1', name: 'Marge à gauche', t: 'Adopté, merci !', at: { __ts: Date.now() } },
      [`posts/${id}`]: { ...window.__fbStore.get(`posts/${id}`), nc: 2, lc: r },
    }), [ids.P2, rid(0, 'yyyyyyyy')]);
    await page.click('#promoBell');
    await page.waitForSelector('#newsModal:not(.hidden)');
    assert.match(await plain(page, '#nwList'), /^1 réponse de plus dans la discussion « Vous numérotez vos annexes comment \? »/);
    await page.click('#nwList .news-item');
    await page.waitForFunction(() => /Adopté, merci\s!/.test(document.getElementById('tkReplies').textContent));
    await page.click('#talkModal .modal-x');
    await page.click('#promoBell');
    await page.waitForSelector('#newsModal:not(.hidden)');
    assert.match(await plain(page, '#nwList'), /Rien de nouveau/);
    await page.click('#newsModal >> text=Fermer');

    // Une note du journal partagée : une publication « Séance », avec les pages du jour
    await page.click('.view-tab[data-view="these"]');
    await page.click('#tdCap');
    await page.waitForSelector('#logModal:not(.hidden)');
    assert.ok(await page.isVisible('#logShareRow'));
    await page.selectOption('#logSection', 's2');
    await page.fill('#logPages', '2');
    await page.fill('#logNote', 'Deux heures à la BU, le plan tient.');
    await page.check('#logShare');
    await page.click('#logModal >> text=Enregistrer');
    await page.waitForSelector('#logModal.hidden', { state: 'attached' });
    await page.waitForFunction(u => Object.values(window.__fbStore.all()).some(v => v && v.uid === u && v.tag === 'seance'), uid);
    const seance = (await postsOf(page, uid)).find(p => p.tag === 'seance');
    assert.equal(seance.t, 'Deux heures à la BU, le plan tient.');
    assert.equal(seance.st.p, 2);
    await page.click('.view-tab[data-view="promo"]');
    await page.waitForSelector(`[data-post="${seance.id}"]`);
    assert.match(await plain(page, `[data-post="${seance.id}"]`), /Séance.*Deux heures à la BU.*\+2 pages/);

    // Modération : réservée à qui en a la charge ; un identifiant de signalement piégé reste du texte
    assert.ok(await page.isVisible('#promoMod'));
    await page.click('#promoMod >> text=Ouvrir');
    await page.waitForSelector('#modModal:not(.hidden) .mod-item');
    assert.equal(await page.locator('#mdList .mod-item').count(), 2);
    assert.equal(await page.locator('#mdList img, #mdList i:not(:empty)').count(), 0, 'rien n\'est interprété');
    assert.match(await plain(page, '#mdList'), /Chapitre Un · une publication.*Motif : Publicité ou démarchage/);
    await page.screenshot({ path: path.join(SHOTS, '6-05-moderation.png') });
    await page.click('#mdList .mod-item >> nth=0 >> text=Supprimer la publication');
    await page.waitForFunction(() => document.querySelectorAll('#mdList .mod-item').length === 1);
    assert.equal(await stored(page, `posts/${ids.P3}`), undefined);
    assert.equal(await stored(page, 'reports/b1_c1_1'), undefined);
    await page.click('#mdList .mod-item >> text=Classer');
    await page.waitForSelector('#mdList >> text=Aucun signalement en attente');
    assert.equal(await stored(page, `reports/${EVIL}`), undefined);
    assert.equal(await page.evaluate(() => window.__pwned), undefined);
    await page.click('#modModal >> text=Fermer');
    await page.waitForFunction(id => !document.querySelector(`[data-post="${id}"]`), ids.P3);
    // Exclure un membre, et retirer ses publications
    page._promptAnswer = 'Démarchage répété';
    await page.click(`[data-post="${ids.P2}"] .post-more`);
    assert.deepEqual(await page.$$eval('#poList .cm-item', els => els.map(e => e.textContent.trim())).then(l => l.slice(-2)), ['Supprimer (modération)', 'Exclure Marge à gauche']);
    await page.click('#poList >> text=Exclure Marge à gauche');
    await page.waitForSelector('.toast >> text=Membre exclu');
    assert.equal((await stored(page, 'banned/b1')).why, 'Démarchage répété');
    assert.equal(await stored(page, 'profiles/b1'), undefined);
    assert.equal(await stored(page, `posts/${ids.P2}`), undefined);
    assert.equal(await page.locator(`[data-post="${ids.P2}"]`).count(), 0);

    // Supprimer le compte : la fiche, les publications, les réponses et les réglages du fil partent avec le journal
    page._promptAnswer = 'SUPPRIMER';
    await page.evaluate(() => window.deleteAccount());
    await page.waitForSelector('#authScreen:not(.hidden)');
    const left = await page.evaluate(u => Object.entries(window.__fbStore.all()).filter(([k, v]) => k.includes(u) || (v && v.uid === u)).map(([k]) => k), uid);
    assert.deepEqual(left.filter(k => k !== `profiles/${uid}/meta/rate` && k !== `admins/${uid}`), [], 'plus rien de ce compte');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Mentions légales : qui publie, qui héberge, comment écrire ; à un toucher de chaque page, avec ou sans compte', async () => {
    const g = await newPage(browser, { viewport: { width: 320, height: 640 } });
    await g.page.goto(BASE);
    await g.page.waitForSelector('#authScreen:not(.hidden)');
    await g.page.click('.auth-free >> text=Mentions légales');
    await g.page.waitForSelector('#legalModal:not(.hidden)');
    const lines = await g.page.$$eval('#legalModal .pv-list > div', l => l.map(d => [d.querySelector('dt').textContent.trim(), d.querySelector('dd').textContent.trim()]));
    const said = title => (lines.find(([t]) => t.startsWith(title)) || ['', ''])[1];
    assert.ok(said('Édition').length > 10 && !/\[|\bnom\b/i.test(said('Édition')), 'une personne est nommée, pas un blanc à remplir');
    assert.match(said('Hébergement du site'), /GitHub[\s\S]*San Francisco[\s\S]*\+1 415 735 4488/, 'nom, adresse et téléphone de l\'hébergeur');
    assert.match(said('Hébergement des comptes'), /Google Cloud France[\s\S]*75009 Paris/);
    assert.ok(!/@(?!journal\.dune)|gmail|\+33|\b0[67]\b/.test(lines.join(' ')), 'aucune coordonnée personnelle');
    assert.ok(await g.page.$eval('#legalModal .modal', m => m.scrollWidth <= m.clientWidth), 'rien ne dépasse à 320 points');
    await g.page.keyboard.press('Escape');
    await g.page.waitForSelector('#legalModal.hidden', { state: 'attached' });
    // Depuis la page Confidentialité, qui dit de qui vient la responsabilité des données, et les droits
    await g.page.click('.auth-free >> text=Confidentialité');
    await g.page.waitForSelector('#privacyModal:not(.hidden)');
    const pv = await g.page.textContent('#privacyModal');
    for (const re of [/Qui répond de vos données/, /États-Unis/, /180 jours/, /CNIL/, /facultatif/]) assert.match(pv, re);
    assert.ok(await g.page.$eval('#privacyModal .modal', m => m.scrollWidth <= m.clientWidth), 'rien ne dépasse à 320 points');
    await g.page.click('#privacyModal >> text=Mentions légales');
    await g.page.waitForSelector('#legalModal:not(.hidden)');
    assert.equal(await g.page.isVisible('#privacyModal'), false, 'une seule fenêtre à la fois');
    assert.deepEqual(g.page._errors, []);
    await g.ctx.close();

    const { ctx, page } = await newPage(browser, { user: { uid: 'u_legal', email: 'l@example.com' }, store: { 'users/u_legal/thesis/main': V1_DOC } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    await page.click('.colophon >> text=Mentions légales');
    await page.waitForSelector('#legalModal:not(.hidden)');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Confidentialité et compte : lisible sans compte, suppression complète (journal, fiche, appareil)', async () => {
    const g = await newPage(browser, {});
    await g.page.goto(BASE);
    await g.page.waitForSelector('#authScreen:not(.hidden)');
    await g.page.click('.auth-free >> text=Confidentialité');
    await g.page.waitForSelector('#privacyModal:not(.hidden)');
    assert.match(await g.page.textContent('#privacyModal'), /n'est envoyé nulle part/);
    assert.equal(await g.page.isVisible('#pvRights'), false, 'pas d\'action sur un compte sans être connecté·e');
    await g.page.keyboard.press('Escape');
    await g.page.waitForSelector('#privacyModal.hidden', { state: 'attached' });
    assert.deepEqual(g.page._errors, []);
    await g.ctx.close();

    const uid = 'u_adieu';
    const store = { [`users/${uid}/thesis/main`]: V1_DOC, ...PROMO_STORE, [`profiles/${uid}`]: fellow('Plan B'),
      [`profiles/${uid}/cheers/a1`]: { w: WEEK, at: new Date().toISOString(), name: 'Hypothèse Fragile' } };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'adieu@example.com' }, store, config: { promo: true } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    await page.waitForSelector('#viewTabs:not(.hidden)');
    await page.click('#tdPrimary');
    await flush(page);
    assert.ok(await page.evaluate(u => Object.keys(localStorage).some(k => k.startsWith('jdb_') && k.includes(u)), uid), 'des réglages existent sur l\'appareil');
    await page.click('#sideAccount summary');
    await page.click('#mobileMenu >> text=Confidentialité et compte');
    await page.waitForSelector('#privacyModal:not(.hidden)');
    assert.ok(await page.isVisible('#pvRights'));
    await page.screenshot({ path: path.join(SHOTS, '3-04-confidentialite.png') });
    // Mauvaise saisie de confirmation : rien ne se passe
    page._promptAnswer = 'oui';
    await page.click('#pvRights >> text=Supprimer mon compte');
    await page.waitForSelector('.toast >> text=Suppression annulée');
    assert.ok(await docOf(page, uid), 'journal intact');
    assert.ok(await page.evaluate(u => window.__fbStore.get(`profiles/${u}`), uid), 'fiche intacte');
    assert.equal(page._dialogs.length, 2, 'deux confirmations successives');
    // Confirmation exacte : tout part, dans l'ordre
    page._promptAnswer = ' supprimer ';
    await page.evaluate(() => window.deleteAccount());
    await page.waitForSelector('#authScreen:not(.hidden)');
    const left = await page.evaluate(u => ({
      keys: Object.keys(window.__fbStore.all()).filter(k => k.includes(u)),
      deleted: window.__fbDeleted,
      local: Object.keys(localStorage).filter(k => k.startsWith('jdb_') && k.includes(u)),
      order: window.__fbStore.writes.filter(w => w.deleted).map(w => w.path),
    }), uid);
    assert.deepEqual(left.keys, [], 'plus aucune donnée en base');
    assert.deepEqual(left.deleted, [uid], 'compte supprimé');
    assert.deepEqual(left.local, [], 'plus rien sur l\'appareil');
    assert.deepEqual(left.order, [`profiles/${uid}`, `profiles/${uid}/cheers/a1`, `users/${uid}/thesis/main`]);
    assert.match((await toasts(page)).join('|'), /Compte supprimé/);
    assert.ok(Object.keys(await page.evaluate(() => window.__fbStore.all())).includes('profiles/a1'), 'les autres fiches ne sont pas touchées');
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Connexion trop ancienne pour Firebase : les données partent, le compte demande une reconnexion
    const r = await newPage(browser, { user: { uid: 'u_vieux', email: 'vieux@example.com' }, store: { 'users/u_vieux/thesis/main': V1_DOC } });
    await r.page.goto(BASE);
    await r.page.waitForSelector('.chapter-card');
    r.page._promptAnswer = 'SUPPRIMER';
    await r.page.evaluate(() => { window.__fbDeleteFail = 'auth/requires-recent-login'; window.deleteAccount(); });
    await r.page.waitForSelector('#authScreen:not(.hidden)');
    assert.equal(await docOf(r.page, 'u_vieux'), undefined);
    assert.match(r.page._dialogs[r.page._dialogs.length - 1], /reconnectez-vous/);
    assert.deepEqual(r.page._errors.filter(e => !/Suppression du compte/.test(e)), []);
    await r.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Finitions : polices locales, aucune requête de police externe, focus des fenêtres, marqueurs nettoyés', async () => {
    const uid = 'u_fin';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'fin@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC }, seenNews: false });
    await ctx.addInitScript(() => {
      if (sessionStorage.getItem('__marks')) return;
      sessionStorage.setItem('__marks', '1');
      localStorage.setItem('jdb_goal_u_fin_2026-01-05', '1');
      localStorage.setItem('jdb_streak_u_fin_2026-01-05', '1');
      localStorage.setItem('jdb_bingo_u_fin_2026-S02', '[1,2]');
      localStorage.setItem('jdb_lastSection_u_fin', 's2');
    });
    await page.goto(BASE);
    await page.waitForSelector('#whatsNewModal:not(.hidden)');
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.fonts.check('600 20px "Fraunces"') && document.fonts.check('700 16px "DM Sans"')), 'polices chargées');
    assert.ok(await page.evaluate(async () => (await document.fonts.load('italic 20px "Fraunces"')).length > 0), 'l\'italique aussi, quand un texte en a besoin');
    assert.deepEqual(page._requests.filter(u => /fonts\.(googleapis|gstatic)\.com/.test(u)), [], 'aucune police demandée à un tiers');
    assert.ok(page._requests.some(u => u.endsWith('/fonts/fraunces-latin.woff2')) && page._requests.some(u => u.endsWith('/fonts/dm-sans-latin.woff2')));
    assert.equal(await page.evaluate(() => typeof window.Sortable), 'function', 'glisser-déposer chargé (contenu vérifié)');
    // L'annonce fermée avec Échap est considérée comme lue
    assert.ok(await page.evaluate(() => document.querySelector('#whatsNewModal .modal').contains(document.activeElement)), 'le focus est dans la fenêtre');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#whatsNewModal.hidden', { state: 'attached' });
    assert.equal(await page.evaluate(() => localStorage.getItem('jdb_whatsnew')), NEWS);
    // Anciens marqueurs supprimés, réglages conservés
    assert.deepEqual(await page.evaluate(() => Object.keys(localStorage).filter(k => /^jdb_(goal|streak|bingo)_/.test(k))), []);
    assert.equal(await page.evaluate(() => localStorage.getItem('jdb_lastSection_u_fin')), 's2');
    // Focus : il entre dans la fenêtre, y reste avec Tab, revient d'où l'on vient à la fermeture
    await page.focus('#tdCap');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#logModal:not(.hidden)');
    for (let i = 0; i < 14; i++) {
      await page.keyboard.press('Tab');
      assert.ok(await page.evaluate(() => document.getElementById('logModal').contains(document.activeElement)), 'Tab reste dans la fenêtre');
    }
    await page.keyboard.press('Shift+Tab');
    assert.ok(await page.evaluate(() => document.getElementById('logModal').contains(document.activeElement)));
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'tdCap', 'le focus revient sur le bouton d\'origine');
    await page.click('#mobileMenu >> text=Réglages');
    await page.waitForSelector('#projectModal:not(.hidden)');
    assert.equal(await page.locator('#projectModal .modal-x').count(), 1, 'une croix pour fermer');
    await page.keyboard.press('Escape');
    assert.match(await page.evaluate(() => document.activeElement.textContent), /Réglages/, 'retour au bouton de la barre latérale');
    // Contraste de tous les textes visibles (norme AA : 4,5, ou 3 pour les grands), chacun sur son vrai fond :
    // papier, cartes, bandeau sombre, barre latérale, papillon de la note du jour
    const contrasts = await page.evaluate(() => {
      const rgb = c => (c.match(/[\d.]+/g) || []).map(Number);
      const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const over = (top, under) => { const a = top[3] === undefined ? 1 : top[3]; return [0, 1, 2].map(i => top[i] * a + under[i] * (1 - a)); };
      const bgOf = el => { // le fond réellement visible derrière un élément (couches translucides comprises)
        const layers = [];
        for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.length >= 3 && (c[3] === undefined || c[3] > 0)) { layers.push(c); if (c[3] === undefined || c[3] === 1) break; } }
        let col = [245, 239, 227];
        for (const l of layers.reverse()) col = over(l, col);
        return col;
      };
      const bad = [];
      let checked = 0;
      document.querySelectorAll('#appScreen *').forEach(el => {
        if (!el.offsetParent || el.closest('svg')) return;
        if (![...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim())) return; // seulement ce qui porte du texte
        const cs = getComputedStyle(el);
        const bg = bgOf(el);
        const fg = over(rgb(cs.color), bg);
        const r = (Math.max(lum(fg), lum(bg)) + 0.05) / (Math.min(lum(fg), lum(bg)) + 0.05);
        const size = parseFloat(cs.fontSize);
        const need = size >= 24 || (size >= 18.66 && parseInt(cs.fontWeight, 10) >= 700) ? 3 : 4.5;
        checked++;
        if (r < need) bad.push(`${el.className || el.tagName} « ${el.textContent.trim().slice(0, 24)} » : ${r.toFixed(2)}`);
      });
      return { checked, bad: [...new Set(bad)] };
    });
    assert.ok(contrasts.checked > 60, 'textes contrôlés : ' + contrasts.checked);
    assert.deepEqual(contrasts.bad, [], 'contrastes insuffisants');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });


  /* ------------------------------------------------------------ */
  await test('Mise à jour à cheval sur deux versions : versions concordantes, rechargement automatique, jamais en boucle', async () => {
    const uid = 'u_maj2';
    const base = { user: { uid, email: 'maj2@example.com' }, store: { [`users/${uid}/thesis/main`]: V1_DOC } };
    const isDoc = u => u.origin + u.pathname === BASE;
    const navs = page => { const list = []; page.on('request', r => { if (r.isNavigationRequest()) list.push(r.url()); }); return list; };

    // Les trois numéros de version concordent (sw.js, app.js, index.html)
    const v = await newPage(browser, base);
    await v.page.goto(BASE);
    await v.page.waitForSelector('.chapter-card');
    const versions = await v.page.evaluate(async () => ({
      page: document.documentElement.getAttribute('data-app-version'),
      app: window.__jdbVersion,
      sw: ((await (await fetch('sw.js')).text()).match(/const VERSION = '([^']+)'/) || [])[1],
    }));
    assert.match(versions.app, /^\d+\.\d+\.\d+$/);
    assert.equal(versions.page, versions.app, 'index.html et app.js');
    assert.equal(versions.sw, versions.app, 'sw.js et app.js');
    assert.equal(await v.page.evaluate(() => sessionStorage.getItem('jdb_heal')), null);
    await v.ctx.close();

    // Ancienne page (venue du cache) + nouveau script : un rechargement, puis tout fonctionne
    const a = await newPage(browser, base);
    const navA = navs(a.page);
    let first = true;
    await a.page.route(isDoc, async route => {
      const response = await route.fetch();
      let body = await response.text();
      if (first && route.request().isNavigationRequest()) { first = false; body = body.replace(/data-app-version="[^"]+"/, 'data-app-version="2.9.9"'); }
      await route.fulfill({ response, body });
    });
    await a.page.goto(BASE);
    await a.page.waitForSelector('.chapter-card', { timeout: 20000 });
    await a.page.waitForTimeout(800);
    assert.equal(navA.length, 2, 'un seul rechargement');
    assert.equal(await a.page.textContent('#sWritten'), '38');
    assert.equal(await a.page.evaluate(() => sessionStorage.getItem('jdb_heal')), null, 'compteur remis à zéro');
    assert.equal(await a.page.evaluate(() => window.__fbStore.writes.filter(w => w.data && w.data.chapters).length), 0, 'aucune écriture pendant le flottement');
    await a.ctx.close();

    // Nouvelle page + ancien script (venu du cache) : même remède
    const b = await newPage(browser, base);
    const navB = navs(b.page);
    let old = true;
    await b.page.route(u => u.origin + u.pathname === BASE + 'app.js', async route => {
      if (old) { old = false; await route.fulfill({ contentType: 'application/javascript', body: '/* ancienne version, sans numéro */' }); return; }
      await route.continue();
    });
    await b.page.goto(BASE);
    await b.page.waitForSelector('.chapter-card', { timeout: 20000 });
    await b.page.waitForTimeout(800);
    assert.equal(navB.length, 2, 'un seul rechargement');
    assert.equal(await b.page.evaluate(() => window.__jdbVersion), versions.app);
    await b.ctx.close();

    // Désaccord qui persiste : deux tentatives, puis on n'insiste pas (pas de boucle de rechargement)
    const c = await newPage(browser, base);
    const navC = navs(c.page);
    await c.page.route(isDoc, async route => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(/data-app-version="[^"]+"/, 'data-app-version="2.9.9"') });
    });
    await c.page.goto(BASE);
    await c.page.waitForSelector('.chapter-card', { timeout: 30000 });
    await c.page.waitForTimeout(2500);
    assert.equal(navC.length, 3, 'deux rechargements au plus : ' + navC.length);
    assert.equal(await c.page.textContent('#sWritten'), '38', 'l\'application finit par démarrer quand même');
    await c.ctx.close();
  });


  /* ============================================================
     V3.1 : niveaux de titre, plan refait, autres formats, copier-coller
  ============================================================ */
  const rowTitles = page => page.$$eval('#docxRows .dx-ch .dx-title', els => els.map(e => e.textContent));
  const planOf = d => d.chapters.map(c => c.title + (c.subsections.length ? ` [${c.subsections.map(x => x.title).join(' | ')}]` : ''));
  const pasteInto = (page, selector, html, text) => page.evaluate(({ selector, html, text }) => {
    const dt = new DataTransfer();
    if (html) dt.setData('text/html', html);
    dt.setData('text/plain', text || '');
    (selector ? document.querySelector(selector) : document.body).dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
  }, { selector, html, text });
  const words = n => Array.from({ length: n }, (_, i) => ['la', 'recherche', 'doctorale', 'exige', 'une', 'patience', 'infinie', 'et', 'du', 'café'][i % 10]).join(' ');

  /* ------------------------------------------------------------ */
  await test('Import : un seul « Titre 1 » (titre de la thèse), chapitres en « Titre 2 » : bon plan, niveau modifiable et retenu', async () => {
    const uid = 'u_niv';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'niv@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(page, 'these-titre-unique.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await page.textContent('#docxSummary'), /6 parties détectées, 4 sous-parties/);
    assert.deepEqual(await rowTitles(page), ['Introduction générale', 'Chapitre 1 : État de l’art', 'Chapitre 2 : Méthodologie', 'Chapitre 3 : Résultats', 'Conclusion générale', 'Bibliographie'],
      'les chapitres sont les « Titre 2 », pas le titre de la thèse');
    assert.ok(await page.isVisible('#docxLevelRow'));
    assert.equal(await page.inputValue('#docxLevel'), 'auto');
    assert.match(await page.textContent('#docxLevel option[value="auto"]'), /repérés automatiquement \(niveau 2\)/);
    assert.deepEqual(await page.$$eval('#docxLevel option', os => os.map(o => o.value)), ['auto', '1', '2', '3', '4']);
    assert.deepEqual(await page.$$eval('#docxModes input', os => os.map(o => o.value)), ['match', 'add'], 'plan vide : rien à remplacer');
    assert.match(await page.textContent('#docxSummary'), /≈ 16 pages/);
    await page.screenshot({ path: path.join(SHOTS, '31-01-plan-propose.png') });
    // On peut choisir un autre niveau : l'aperçu se refait aussitôt
    await page.selectOption('#docxLevel', '1');
    assert.deepEqual(await rowTitles(page), ['Les ponts suspendus en France au XIXe siècle']);
    assert.match(await page.textContent('#docxSummary'), /1 partie détectée, 6 sous-parties/);
    await page.selectOption('#docxLevel', '3');
    assert.deepEqual(await rowTitles(page), ['Introduction générale', '1.1 Histoire des techniques', '1.2 Débats historiographiques', '2.1 Archives', '2.2 Corpus', 'Chapitre 3 : Résultats', 'Conclusion générale', 'Bibliographie']);
    await page.selectOption('#docxLevel', 'auto');
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual(planOf(d), ['Introduction générale', 'Chapitre 1 : État de l’art [1.1 Histoire des techniques | 1.2 Débats historiographiques]',
      'Chapitre 2 : Méthodologie [2.1 Archives | 2.2 Corpus]', 'Chapitre 3 : Résultats', 'Conclusion générale']);
    assert.equal(d.docFiles['these-titre-unique'] === undefined, true);
    assert.equal(d.docFiles.these_titre_unique.level, 'auto', 'niveau retenu pour ce document');
    const w0 = written(d);
    assert.equal(w0, 14, 'seize pages, dont le titre et la bibliographie, non suivis');
    assert.equal(d.chapters[3].writtenPages, 3);
    assert.equal(d.chapters[2].subsections[0].writtenPages, 1, 'notes de bas de page comprises : une page et demie, arrondie avec les autres');
    // Synchro suivante : un geste, sans aperçu, même découpage
    await page.waitForTimeout(1100);
    await sendDocx(page, 'these-titre-unique_v2.docx', 'these-titre-unique.docx');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /synchronisé\s:\s\+1,6\sp\./.test(t.textContent)), null, { timeout: 15000 });
    assert.equal(await page.isVisible('#docxModal'), false, 'pas d\'aperçu la deuxième fois');
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(written(d), w0 + 1, 'quinze pages suivies sur dix-huit');
    assert.equal(d.chapters[2].subsections[1].writtenPages, 2);
    assert.equal(d.activity[TODAY], 1.58, '760 mots de plus, à 480 mots par page');
    // « Revoir le plan » : l'aperçu se rouvre, on peut changer de niveau, le choix est retenu
    await page.evaluate(() => window.openDocxModal());
    await page.waitForSelector('#linkedBox:not(.hidden)');
    await page.evaluate(() => { document.getElementById('docxInput').click = () => {}; });
    await page.click('#linkedList >> text=Revoir');
    await sendDocx(page, 'these-titre-unique_v2.docx', 'these-titre-unique.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.equal(await page.inputValue('#docxLevel'), 'auto');
    assert.equal(await page.isChecked('#docxModes input[value="match"]'), true);
    await page.selectOption('#docxLevel', '1');
    await page.check('#docxModes input[value="replace"]');
    assert.equal(await page.textContent('#docxApply'), 'Refaire mon plan');
    assert.equal(await page.isVisible('#docxCountRow'), false, 'changer de découpage n\'est pas écrire');
    await page.click('#docxApply');
    await page.waitForFunction(() => document.querySelectorAll('.chapter-card').length === 1);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.docFiles.these_titre_unique.level, 1);
    assert.equal(d.activity[TODAY], 1.58, 'journal inchangé');
    assert.equal(d.chapters[0].subsections.length, 6);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Import : ancien découpage raté (tout en un chapitre) : le nouveau plan est proposé, objectifs repris, annulable', async () => {
    const uid = 'u_rate';
    // Ce que l'ancienne version avait produit : le titre de la thèse comme seul chapitre
    const doc = { version: 2, documentTitle: 'Ma thèse', trackedSince: addDays(TODAY, -10), activity: { [addDays(TODAY, -1)]: 3 }, journal: {}, milestones: {},
      chapters: [{ id: 'c1', title: 'Les ponts suspendus en France au XIXe siècle', expanded: true, review: 'sent', reviewDate: addDays(TODAY, -5), docKey: 'les ponts suspendus en france au xixe siecle', docFile: 'these_titre_unique',
        subsections: [
          { id: 's1', title: 'Introduction générale', targetPages: 12, writtenPages: 2, docKey: 'introduction generale', docFile: 'these_titre_unique' },
          { id: 's2', title: 'Chapitre 1 : État de l’art', targetPages: 30, writtenPages: 7, docKey: 'etat de l art', docFile: 'these_titre_unique' },
          { id: 's3', title: 'Chapitre 2 : Méthodologie', targetPages: 25, writtenPages: 3, docKey: 'methodologie', docFile: 'these_titre_unique' },
          { id: 's4', title: 'Chapitre 3 : Résultats', targetPages: 40, writtenPages: 4, docKey: 'resultats', docFile: 'these_titre_unique' },
          { id: 's5', title: 'Conclusion générale', targetPages: 8, writtenPages: 1, docKey: 'conclusion generale', docFile: 'these_titre_unique' },
          { id: 's6', title: 'Bibliographie', targetPages: 10, writtenPages: 2, docKey: 'bibliographie', docFile: 'these_titre_unique' },
        ] }],
      docFiles: { these_titre_unique: { name: 'these-titre-unique.docx', at: addDays(TODAY, -1), inclWords: 7549, wpp: 380, scope: '' } } };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'rate@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    assert.equal(await page.locator('.chapter-card').count(), 1);
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(page, 'these-titre-unique.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.ok(await page.isVisible('#docxSuggest'), 'le nouveau découpage est expliqué');
    assert.equal(await page.isChecked('#docxModes input[value="replace"]'), true);
    assert.equal(await page.inputValue('#docxLevel'), 'auto');
    assert.match(await page.textContent('#docxLevel option[value="legacy"]'), /comme à la dernière synchro/);
    assert.deepEqual((await rowTitles(page)).slice(0, 3), ['Introduction générale', 'Chapitre 1 : État de l’art', 'Chapitre 2 : Méthodologie']);
    assert.match(await page.textContent('#docxMissing'), /Retirés du plan/);
    assert.equal(await page.isVisible('#docxCountRow'), false);
    await page.screenshot({ path: path.join(SHOTS, '31-02-plan-refait.png') });
    await page.click('#docxApply');
    await page.waitForFunction(() => document.querySelectorAll('.chapter-card').length === 5);
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => c.title), ['Introduction générale', 'Chapitre 1 : État de l’art', 'Chapitre 2 : Méthodologie', 'Chapitre 3 : Résultats', 'Conclusion générale']);
    assert.equal(d.chapters[0].targetPages, 12, 'objectif repris de l\'ancienne sous-partie');
    assert.equal(d.chapters[3].targetPages, 40);
    assert.equal(d.chapters[4].targetPages, 8);
    assert.equal(d.chapters[1].subsections.reduce((a, x) => a + x.targetPages, 0), 30, 'objectif du chapitre partagé entre ses sous-parties');
    assert.equal(d.docFiles.these_titre_unique.level, 'auto');
    assert.deepEqual(d.activity, { [addDays(TODAY, -1)]: 3 }, 'le journal n\'a pas bougé');
    assert.equal((d.journal[TODAY] || []).length, 0, 'pas de « jour de relecture » inventé');
    // Annuler : l'ancien plan revient tel quel
    await page.click('.toast[data-key="docx"] .toast-act');
    await page.waitForFunction(() => document.querySelectorAll('.chapter-card').length === 1);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.chapters[0].subsections.length, 6);
    assert.equal(d.chapters[0].review, 'sent');
    // Si l'on préfère garder l'ancien découpage : « comme à la dernière synchro », et plus de question ensuite
    await page.waitForTimeout(1100);
    await sendDocx(page, 'these-titre-unique.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await page.selectOption('#docxLevel', 'legacy');
    await page.check('#docxModes input[value="match"]');
    assert.deepEqual(await rowTitles(page), ['Les ponts suspendus en France au XIXe siècle']);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Import : thèse en parties, LibreOffice (.odt), LaTeX (.tex), formats refusés avec une explication', async () => {
    const uid = 'u_fmt';
    const open = async () => {
      const r = await newPage(browser, { user: { uid, email: 'fmt@example.com' } });
      await r.page.goto(BASE);
      await r.page.waitForSelector('.onboarding');
      await r.page.evaluate(() => { window.showOpenFilePicker = undefined; });
      return r;
    };
    // Parties en Titre 1, chapitres en Titre 2
    let { ctx, page } = await open();
    await sendDocx(page, 'these-parties.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.deepEqual(await rowTitles(page), ['Introduction générale', 'Chapitre 1 : Le sol', 'Chapitre 2 : Les piles', 'Deuxième partie : Le tablier',
      'Chapitre 3 : Les câbles', 'Chapitre 4 : Les haubans', 'Conclusion générale', 'Bibliographie'], 'chapitres sortis de leurs parties ; longue ouverture de partie gardée à part');
    assert.match(await page.textContent('#docxLevel option[value="auto"]'), /niveau 2/);
    await page.selectOption('#docxLevel', '1');
    assert.deepEqual(await rowTitles(page), ['Introduction générale', 'Première partie : Les fondations', 'Deuxième partie : Le tablier', 'Conclusion générale', 'Bibliographie']);
    await ctx.close();

    // LibreOffice : même plan que le .docx dont il est tiré
    ({ ctx, page } = await open());
    await sendDocx(page, 'these-titre-unique.odt');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await page.textContent('#docxSummary'), /these-titre-unique\.odt/);
    assert.match(await page.textContent('#docxSummary'), /6 parties détectées, 4 sous-parties/);
    assert.deepEqual((await rowTitles(page)).slice(0, 2), ['Introduction générale', 'Chapitre 1 : État de l’art']);
    const odtWords = parseInt((await page.textContent('#docxSummary')).replace(/\s/g, '').match(/:(\d+)mots/)[1], 10);
    assert.ok(Math.abs(odtWords - 7549) <= 15, 'même décompte que le .docx, à quelques mots près : ' + odtWords);
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    assert.equal((await docOf(page, uid)).chapters.length, 5);
    await ctx.close();

    // Document né dans LibreOffice : titres marqués, titre dans une liste, note, tableau, suivi des modifications
    ({ ctx, page } = await open());
    await sendDocx(page, 'natif.odt');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.match(await page.textContent('#docxSummary'), /2\s103 mots, 6 pages\. 3 parties détectées, 2 sous-parties/, 'ni la table des matières, ni le texte supprimé, ni les commentaires ne comptent');
    assert.deepEqual(await rowTitles(page), ['Introduction', 'Chapitre 1 : Le sol', 'Conclusion']);
    assert.deepEqual(await page.$$eval('#docxRows .dx-ss .dx-title', els => els.map(e => e.textContent)), ['Géologie', 'Sondages']);
    assert.equal(await page.inputValue('#docxPages'), '6');
    assert.match(await page.textContent('#docxPagesHint'), /nombre de pages indiqué par LibreOffice/, 'le total est celui que le fichier enregistre');
    await ctx.close();

    // LaTeX
    ({ ctx, page } = await open());
    await sendDocx(page, 'these.tex');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.deepEqual(await rowTitles(page), ['Introduction générale', 'État de l\'art', 'Conclusion générale']);
    assert.deepEqual(await page.$$eval('#docxRows .dx-ss .dx-title', els => els.map(e => e.textContent)), ['Histoire des techniques', 'Débats historiographiques']);
    assert.match(await page.textContent('#docxPagesHint'), /estimation sans mise en page/, 'LaTeX : pas de mise en page à lire, on le dit');
    assert.match(await page.textContent('#docxSummary'), /≈ \d+ pages?\./);
    // Formats non lus : un message qui dit quoi faire
    await page.click('#docxModal >> text=Changer de document');
    await page.setInputFiles('#docxInput', { name: 'these.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\n%âãÏÓ\n1 0 obj\n') });
    await page.waitForSelector('#docxError:not(.hidden)');
    assert.match(await page.textContent('#docxError'), /PDF est illisible/);
    await page.setInputFiles('#docxInput', { name: 'these.doc', mimeType: 'application/msword', buffer: Buffer.from([0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1]) });
    await page.waitForFunction(() => /ancien Word/.test(document.getElementById('docxError').textContent));
    await page.setInputFiles('#docxInput', { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from([0x89, 0x50, 0x4E, 0x47, 1, 2, 3]) });
    await page.waitForFunction(() => /Une image ne contient pas de texte lisible/.test(document.getElementById('docxError').textContent));
    await page.setInputFiles('#docxInput', { name: 'donnees.bin', mimeType: 'application/octet-stream', buffer: Buffer.from([1, 2, 3, 4, 5, 6, 7, 8, 9]) });
    await page.waitForFunction(() => /Format non reconnu/.test(document.getElementById('docxError').textContent));
    assert.equal(await page.evaluate(() => window.__fbStore.writes.filter(w => w.data && w.data.chapters).length), 0, 'rien n\'a été écrit');
    assert.deepEqual(page._errors.filter(e => !/document :/.test(e)), []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Import : un plan préparé dans Word, un titre seul sur sa page n\'est pas une page écrite', async () => {
    const uid = 'u_nu';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'nu@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(page, 'plan-a-remplir.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    const summary = async () => (await page.textContent('#docxSummary')).replace(/\u00A0/g, ' ');
    assert.match(await summary(), /9 pages/, 'le document fait toujours neuf pages');
    assert.match(await summary(), /Comptées dans votre plan : 4 pages/);
    assert.match(await summary(), /3 pages n'ont encore qu'un titre : elles compteront quand vous y écrirez/);
    const rows = await page.$$eval('#docxRows .dx-row', els => els.map(e => `${e.querySelector('.dx-title').textContent} : ${e.querySelector('.dx-meta').textContent}`.replace(/\s/g, ' ')));
    assert.deepEqual(rows.slice(1), [
      'Manger local : 1 023 mots · 2 p.', 'Une notion floue : 1 013 mots · 2 p.', 'Ce que dit la loi : Titre seul · 0 p.',
      'Deux cantines : Titre seul · 0 p.', 'Le terrain : Titre seul · 0 p.', 'Les entretiens : Titre seul · 0 p.',
      'Conclusion : Titre seul · 0 p.', 'Bibliographie : Titre seul · 0 p.',
    ]);
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    let d = await docOf(page, uid);
    assert.equal(written(d), 4);
    assert.equal(d.chapters.find(c => c.title === 'Conclusion').writtenPages, 0);
    assert.equal(d.docFiles.plan_a_remplir.bare, 1);
    assert.ok(!(await toasts(page)).some(t => /encore qu'un titre/.test(t)), 'premier import : rien à expliquer après coup');
    // La conclusion s'écrit : sa page compte, et la journée reçoit ce qui a été écrit
    await sendDocx(page, 'plan-a-remplir_v2.docx', 'plan-a-remplir.docx');
    await page.waitForFunction(() => /synchronisé/.test(document.getElementById('toastBox').textContent));
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.chapters.find(c => c.title === 'Conclusion').writtenPages, 1);
    assert.equal(written(d), 5);
    assert.ok(d.activity[TODAY] > 0.7 && d.activity[TODAY] < 1.05, 'presque une page dans la journée : ' + d.activity[TODAY]);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Import : un document déjà suivi perd ses pages de titre seul, et on dit pourquoi, une fois', async () => {
    const uid = 'u_nu2';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'nu2@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(page, 'plan-a-remplir.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    // Comme une synchro d'avant : ces pages-là étaient comptées
    await page.evaluate(u => {
      const p = `users/${u}/thesis/main`;
      const d = window.__fbStore.get(p);
      d.chapters.find(c => c.title === 'Conclusion').writtenPages = 1;
      d.chapters.find(c => c.title === 'Deux cantines').subsections[1].writtenPages = 1;
      delete d.docFiles.plan_a_remplir.bare;
      window.__fbStore.set(p, d);
    }, uid);
    await page.reload();
    await page.waitForSelector('.chapter-card');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(page, 'plan-a-remplir_v2.docx', 'plan-a-remplir.docx');
    await page.waitForFunction(() => /synchronisé/.test(document.getElementById('toastBox').textContent));
    await page.waitForFunction(() => /2 pages de « plan-a-remplir\.docx » n'ont encore qu'un titre : elles ne comptent plus comme écrites/.test(document.getElementById('toastBox').textContent.replace(/\u00A0/g, ' ')), null, { timeout: 15000 });
    await flush(page);
    const d = await docOf(page, uid);
    assert.equal(written(d), 5, 'la conclusion est écrite, les entretiens non');
    assert.equal(d.docFiles.plan_a_remplir.bare, 1, 'on ne le redira pas');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Autres formats : projet LaTeX en .zip ou en plusieurs fichiers, RTF, Typst, plusieurs documents à la suite, raccourci Google Drive', async () => {
    const uid = 'u_formats';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'formats@example.com' } });
    // Un raccourci .gdoc mène au document Google : on sert ce document
    const GID = '1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_AbCd';
    await ctx.route(u => u.hostname === 'docs.google.com', route => {
      const fmt = new URL(route.request().url()).searchParams.get('format');
      const headers = { 'access-control-allow-origin': '*', 'access-control-expose-headers': 'Content-Disposition', 'content-disposition': `attachment; filename="Ma these.${fmt}"` };
      if (fmt === 'docx') return route.fulfill({ status: 200, headers, contentType: DOCX, body: fs.readFileSync(FIX('these.docx')) });
      if (fmt === 'txt') return route.fulfill({ status: 200, headers, contentType: 'text/plain', body: 'texte' });
      return route.fulfill({ status: 500, headers, body: '' });
    });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    const send = files => page.setInputFiles('#docxInput', files.map(([name, mimeType, buffer]) => ({ name, mimeType, buffer })));
    const preview = async () => {
      try { await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 20000 }); }
      catch (e) { throw new Error(`pas d'aperçu · erreur affichée : « ${await page.textContent('#docxError')} » · messages : ${(await toasts(page)).join(' | ')} · erreurs : ${page._errors.join(' | ')}`); }
      return [await page.textContent('#docxSummary'), await page.$$eval('#docxRows .dx-row .dx-title', els => els.map(e => e.textContent))];
    };
    const back = async () => { await page.click('#docxModal >> text=Changer de document'); await page.waitForSelector('#docxStep1:not(.hidden)'); };

    // Projet LaTeX téléchargé depuis Overleaf (Menu, Télécharger, Source) : le fichier principal et ses chapitres sont assemblés
    await send([['projet-latex.zip', 'application/zip', fs.readFileSync(FIX('projet-latex.zip'))]]);
    let [sum, titles] = await preview();
    assert.match(sum, /^projet-latex\.zip : [\d\s]+ mots, ≈ \d+ pages\. 3 parties détectées, 2 sous-parties/);
    assert.deepEqual(titles, ['Introduction', 'Problématique', 'Méthode', 'Corpus', 'Résultats']);
    await back();
    // Les mêmes fichiers déposés ensemble, sans archive
    const zipDir = { 'main.tex': null, 'chapitres/intro.tex': null, 'chapitres/methode.tex': null, 'chapitres/resultats.tex': null };
    const Z = await import(path.join(DIR, '..', 'zip.js'));
    const zip = Z.openZip(fs.readFileSync(FIX('projet-latex.zip')));
    for (const n of Object.keys(zipDir)) zipDir[n] = Buffer.from(await zip.bytes(n));
    await send(Object.entries(zipDir).map(([n, b]) => [n.split('/').pop(), 'text/x-tex', b]));
    [sum, titles] = await preview();
    assert.match(sum, /^main\.tex \(projet de 4 fichiers\) : /);
    assert.deepEqual(titles, ['Introduction', 'Problématique', 'Méthode', 'Corpus', 'Résultats']);
    await back();
    // RTF (Scrivener, Nisus, TextEdit) et Typst
    for (const [file, type] of [['notes.rtf', 'application/rtf'], ['notes.typ', 'text/plain']]) {
      await send([[file, type, fs.readFileSync(FIX(file))]]);
      [sum, titles] = await preview();
      assert.match(sum, /4 parties détectées, 3 sous-parties/, file);
      assert.deepEqual(titles, ['Introduction générale', 'Chapitre 1 : État de l’art', '1.1 Contexte général', '1.2 Travaux existants', 'Chapitre 2 : Méthodologie', 'Un détail de méthode', 'Conclusion générale'], file);
      await back();
    }
    // Ce qui ne se lit pas est refusé avec la marche à suivre
    for (const [name, type, msg] of [['these.scriv', 'application/octet-stream', /Scrivener : Fichier, Compiler/], ['page.png', 'image/png', /Une image ne contient pas de texte/]]) {
      await send([[name, type, Buffer.from('xxxxxxxx')]]);
      await page.waitForFunction(m => new RegExp(m).test(document.getElementById('docxError').textContent), msg.source, { timeout: 8000 });
    }
    await page.click('#docxModal >> text=Fermer');

    // Deux documents déposés ensemble (un fichier par chapitre) : lus l'un après l'autre. Le premier est long à lire
    // (gros fichier, réseau lent) et la fenêtre vient d'être fermée : le second attend quand même son tour.
    await page.evaluate(({ a, b }) => {
      const bin = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
      const first = new File([bin(a)], 'these.docx');
      const read = first.arrayBuffer.bind(first);
      first.arrayBuffer = () => new Promise(done => setTimeout(() => done(read()), 1300));
      window.handleDocxFiles([first, new File([bin(b)], 'discussion.docx')]);
    }, { a: fs.readFileSync(FIX('these.docx')).toString('base64'), b: fs.readFileSync(FIX('discussion.docx')).toString('base64') });
    await page.waitForFunction(() => /1\s+sur\s+2\s*: lecture de these\.docx/.test(document.getElementById('toastBox').textContent));
    [sum] = await preview();
    assert.equal(await page.textContent('#docxError'), '', 'le second fichier n\'a pas été lu avant la fin du premier');
    assert.match(sum, /^these\.docx : /);
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await page.waitForFunction(() => /^discussion\.docx/.test(document.getElementById('docxSummary').textContent) && !document.getElementById('docxStep2').classList.contains('hidden') && !document.getElementById('docxModal').classList.contains('hidden'), null, { timeout: 15000 });
    assert.equal(await page.isChecked('#docxModes input[value="add"]'), true, 'le second fichier, sans titres, est proposé comme un chapitre de plus');
    await page.click('#docxApply');
    await page.waitForSelector('#docxModal.hidden', { state: 'attached' });
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual(Object.keys(d.docFiles).sort(), ['discussion', 'these']);
    assert.equal(d.chapters[d.chapters.length - 1].title, 'Discussion');

    // Raccourci créé par Google Drive pour ordinateur (.gdoc) : le Journal lie le document qu'il désigne
    await send([['Ma thèse.gdoc', 'application/json', Buffer.from(JSON.stringify({ url: `https://docs.google.com/open?id=${GID}`, doc_id: GID, email: 'quelquun@example.com' }))]]);
    [sum] = await preview();
    assert.match(sum, /^Ma these : 5\s270 mots/);
    assert.deepEqual(page._errors.filter(e => !/document :|PDF Google Docs|status of 500/.test(e)), []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Copier-coller : texte collé depuis Google Docs (titres conservés), puis mise à jour en un geste', async () => {
    const uid = 'u_colle';
    const gdoc = extra => `<meta charset="utf-8"><b style="font-weight:normal" id="docs-internal-guid-1"><p dir="ltr"><span style="font-size:26pt">Ma thèse</span></p>
      <h1 dir="ltr"><span>Les ponts suspendus</span></h1><p><span>${words(40)}</span></p>
      <h2 dir="ltr"><span>Introduction</span></h2><p><span>${words(380)}</span></p><p><span>${words(380)}</span></p>
      <h2><span>Chapitre 1 : </span><span>Les câbles</span></h2><p>${words(100)}</p>
      <h3>1.1 Acier</h3><p>${words(760)}</p><ul><li>${words(10)}</li><li>${words(10)}</li></ul>
      <h3>1.2 Fonte</h3><table><tr><td>${words(190)}</td><td>${words(190)}</td></tr></table>
      <h2>Conclusion</h2><p>${words(380 + extra)}</p><style>p { color: red }</style><script>window.__xss = 1</script></b>`;
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'colle@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    // Un petit texte collé ailleurs que dans un champ : ignoré
    await pasteInto(page, null, '<h1>Titre</h1><p>trois petits mots</p>', 'Titre trois petits mots');
    await page.waitForTimeout(200);
    assert.equal(await modalsOpen(page), 0);
    // Coller dans la fenêtre de synchro
    await page.evaluate(() => window.openDocxModal());
    await page.click('#docxPasteBox summary');
    await page.waitForSelector('#docxPaste');
    await pasteInto(page, '#docxPaste', gdoc(0), 'texte brut');
    await page.waitForSelector('#docxStep2:not(.hidden)');
    assert.match(await page.textContent('#docxSummary'), /Texte collé/);
    assert.deepEqual(await rowTitles(page), ['Introduction', 'Chapitre 1 : Les câbles', 'Conclusion']);
    assert.deepEqual(await page.$$eval('#docxRows .dx-ss .dx-title', els => els.map(e => e.textContent)), ['1.1 Acier', '1.2 Fonte']);
    assert.equal(await page.evaluate(() => window.__xss), undefined, 'le contenu collé n\'est jamais exécuté');
    assert.equal(await page.inputValue('#docxPaste'), '', 'rien ne reste dans la zone de collage');
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual(planOf(d), ['Introduction', 'Chapitre 1 : Les câbles [1.1 Acier | 1.2 Fonte]', 'Conclusion']);
    // 5,4 pages de texte suivi (à 2 700 signes la page) : cinq pages, réparties au plus près (1,7 ; 2,0 ; 0,9 ; 0,9)
    assert.equal(d.chapters[0].writtenPages, 1);
    assert.equal(d.chapters[1].subsections[0].writtenPages, 2, 'listes comprises, ouverture du chapitre avec sa première section');
    assert.equal(d.chapters[1].subsections[1].writtenPages, 1, 'tableaux compris');
    assert.equal(d.docFiles.texte_colle.name, 'Texte collé');
    assert.equal(d.docFiles.texte_colle.src, 'density', 'texte collé : pas de mise en page, on compte en signes');
    const w0 = written(d);
    assert.equal(w0, 5);
    // La fois suivante : coller n'importe où dans la page suffit
    await page.waitForTimeout(1100);
    await pasteInto(page, null, gdoc(760), words(3000));
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Texte collé synchronisé\s:\s\+1,7\sp\./.test(t.textContent)));
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(written(d), w0 + 2);
    assert.equal(d.activity[TODAY], 1.72, '760 mots, soit 4 640 signes, à 2 700 signes la page');
    // Coller dans un champ de saisie reste un collage ordinaire
    await page.evaluate(() => window.openLogModal());
    await page.waitForSelector('#logModal:not(.hidden)');
    await pasteInto(page, '#logNote', gdoc(0), words(3000));
    await page.waitForTimeout(300);
    assert.equal(await page.isVisible('#docxModal'), false);
    await page.keyboard.press('Escape');
    // Texte brut collé (LaTeX) : les \chapter sont reconnus ; nouveau contenu, donc aperçu
    await pasteInto(page, null, '', `\\chapter{Introduction}\n${words(400)}\n\\chapter{Annexe technique}\n${words(400)}\n`);
    await page.waitForSelector('#docxStep2:not(.hidden)');
    assert.deepEqual(await rowTitles(page), ['Introduction', 'Annexe technique']);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Nouveau compte : le document collé là où l'on attendait un plan est lu comme un document
    const n = await newPage(browser, { user: { uid: 'u_colle2', email: 'colle2@example.com' } });
    await n.page.goto(BASE);
    await n.page.waitForSelector('.onboarding');
    await begin(n.page, 'Une thèse', 'plan');
    await pasteInto(n.page, '#planText', gdoc(0), words(1500));
    await n.page.waitForSelector('#docxStep2:not(.hidden)');
    assert.deepEqual(await rowTitles(n.page), ['Introduction', 'Chapitre 1 : Les câbles', 'Conclusion']);
    await n.page.click('#docxModal >> text=Changer de document');
    await n.page.click('#docxModal >> text=Fermer');
    // … et un plan collé au même endroit reste un plan
    await pasteInto(n.page, '#planText', '', 'Introduction\nMéthode\nConclusion');
    await n.page.waitForTimeout(200);
    assert.equal(await modalsOpen(n.page), 0);
    assert.deepEqual(n.page._errors, []);
    await n.ctx.close();
  });


  /* ------------------------------------------------------------ */
  await test('Dépôt en « période visée » (un mois), agenda : séances récurrentes, point d\'étape, période dans l\'agenda', async () => {
    const uid = 'u_periode';
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, trackedSince: addDays(TODAY, -30), activity: {}, sessionsOn: true, docFiles: { these: { name: 'these.docx', at: addDays(TODAY, -2), inclWords: 4000, wpp: 380, scope: '' } } });
    for (let i = 1; i < 28; i++) doc.activity[addDays(TODAY, -i)] = 1;
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'periode@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    assert.equal((await heroSays(page))[2], 'Donner ma date');
    // Pas de date officielle : on indique un mois, et l'on peut revenir à la date
    await openDue(page);
    assert.match(await page.textContent('#dueWhen .form-label'), /Quand déposez-vous\s\?/);
    await page.click('#dueModal >> text=Je ne connais que le mois');
    await page.click('#dueModal >> text=Je connais la date');
    assert.ok(await page.isVisible('#dueDate'));
    await page.click('#dueModal >> text=Je ne connais que le mois');
    const now = new Date();
    const year = now.getFullYear() + 1;
    await page.selectOption('#dueMonth', '8'); // septembre
    await page.selectOption('#dueYear', String(year));
    await page.screenshot({ path: path.join(SHOTS, '31-03-periode-visee.png') });
    // Le calcul va jusqu'au dernier jour de ce mois
    assert.match(await page.textContent('#dueOut'), /par jour d'écriture/);
    await page.click('#dueModal [data-du="save"]');
    await page.waitForSelector('#dueModal.hidden', { state: 'attached' });
    await flush(page);
    let d = await docOf(page, uid);
    assert.equal(d.deadline, `${year}-09-30`, 'le calcul va jusqu\'à la fin du mois visé');
    assert.equal(d.deadlineMonth, true);
    const [verdict, when] = await heroSays(page);
    assert.equal(verdict, `Votre rythme suffit pour septembre ${year}.`, 'le mois, pas un jour');
    assert.match(when, /^Il faut .+ par semaine, vous en écrivez .+ : continuez ainsi\.$/);
    assert.ok(await page.locator('.due-chip:not(:empty)').count() >= 3, 'les échéances des chapitres suivent');
    // La fenêtre se rouvre sur le mois ; l'agenda parle de période
    await openDue(page);
    assert.deepEqual([await page.inputValue('#dueMonth'), await page.inputValue('#dueYear')], ['8', String(year)]);
    await page.keyboard.press('Escape');
    const toCalendar = async () => {
      await openAgenda(page);
      await page.click('#agTools [data-ag="export"]');
      await page.waitForSelector('#calendarModal:not(.hidden)');
    };
    await toCalendar();
    assert.match(await page.textContent('#calSummary'), /^Vos séances reviennent chaque semaine, du lundi au vendredi à 9\sh\.$/);
    assert.match(await page.textContent('#calDlLbl'), new RegExp(`^Dépôt\\s: septembre ${year}$`));
    assert.equal(await page.isChecked('#calIncSync'), true, 'proposé à qui synchronise son document');
    const g = new URL(await page.getAttribute('#calGoogle', 'href'));
    assert.match(g.searchParams.get('recur'), /^RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=\d{8}T235959Z$/, 'lien Google : événement récurrent');
    assert.match(g.searchParams.get('dates'), /^\d{8}T090000\/\d{8}T103000$/);
    const gs = new URL(await page.getAttribute('#calGoogleSync', 'href'));
    assert.match(gs.searchParams.get('recur'), /^RRULE:FREQ=WEEKLY;BYDAY=FR;UNTIL=\d{8}T235959Z$/);
    assert.match(gs.searchParams.get('details'), /\?action=sync/);
    const gd = new URL(await page.getAttribute('#calGoogleDeadline', 'href'));
    assert.equal(gd.searchParams.get('dates'), `${year}0901/${year}1001`, 'la période couvre tout le mois');
    // Le fichier : les séances, le point d'étape et le dépôt ; les échéances des chapitres, si on les coche
    const file = async () => {
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#calFile')]);
      return fs.readFileSync(await dl.path(), 'utf8').replace(/\r\n /g, '');
    };
    const count = x => (x.match(/BEGIN:VEVENT/g) || []).length;
    let ics = await file();
    assert.equal(count(ics), 1 + 1 + 1, 'séances, point d\'étape, dépôt');
    assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR;UNTIL=\d{8}T235959\r\n/);
    assert.match(ics, /SUMMARY:Point d'étape : mettre mon Journal de Bord à jour/);
    assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=FR;UNTIL=/);
    assert.match(ics, new RegExp(`DTSTART;VALUE=DATE:${year}0901\\r\\nDTEND;VALUE=DATE:${year}1001`), 'période visée : un événement sur tout le mois');
    assert.match(ics, new RegExp(`SUMMARY:Dépôt visé \\(septembre ${year}\\)`));
    await page.click('#calOpts summary');
    await page.check('#calIncChapters');
    ics = await file();
    assert.equal(count(ics), 1 + 1 + 1 + 1 + 4, 'et la fin de rédaction, et les 4 chapitres');
    assert.match(ics, /SUMMARY:Fin visée : Revue de la littérature/);
    // Sans point d'étape : un événement de moins, plus de lien
    await page.uncheck('#calIncSync');
    assert.equal(await page.locator('#calGoogleSync').count(), 0);
    assert.equal(count(await file()), 7);
    await page.click('#calendarModal >> text=Fermer');
    // Dans le mois du calendrier : le dépôt visé, le dernier jour du mois
    await openAgenda(page, `${year}-09-30`);
    assert.match(await page.textContent('#agDay'), /Dépôt visé/);
    assert.match((await page.textContent('#agLead')).replace(/\s/g, ' '), new RegExp(`Dépôt visé en septembre ${year}\\.$`));
    await backHome(page);
    // Le lien du point d'étape ouvre la synchro du document
    await page.goto(BASE + '?action=sync');
    await page.waitForSelector('#docxModal:not(.hidden)');
    assert.equal(new URL(page.url()).search, '');
    await page.keyboard.press('Escape');
    // Bilan imprimable
    await page.evaluate(() => { window.print = () => {}; window.printReport(); });
    assert.match(await page.textContent('#printReport'), new RegExp(`Dépôt visé\\s*septembre ${year}`));
    // Une date précise remplace la période, depuis les réglages : la fenêtre s'ouvre par-dessus, et la ligne suit
    await page.evaluate(() => window.openProjectModal());
    assert.equal((await page.textContent('#pmDue')).replace(/\s/g, ' '), `septembre ${year}`);
    await page.click('#pmDueBtn');
    await page.click('#dueModal >> text=Je connais la date');
    await page.fill('#dueDate', `${year}-10-15`);
    await page.click('#dueModal >> text=Enregistrer');
    assert.match(await page.textContent('#pmDue'), /^15\soct\.\s\d{4}$/);
    await page.keyboard.press('Escape');
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.deadline, `${year}-10-15`);
    assert.equal(d.deadlineMonth, false);
    assert.equal((await heroSays(page))[0], `Votre rythme suffit pour le 15 octobre ${year}.`);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Finir à temps : la date de rendu, le temps pour relire, les jours cochés, et les pages de chaque jour d\'écriture', async () => {
    const R = await import(path.join(DIR, '..', 'reponse.js'));
    // Le compte à la main : les jours où l'on écrit, du jour même au dernier jour d'écriture
    const daysTo = (end, days, plus = [], minus = []) => { let n = 0; for (let k = TODAY; k <= end; k = addDays(k, 1)) if ((days.includes(new Date(k + 'T12:00:00').getDay()) || plus.includes(k)) && !minus.includes(k)) n++; return n; };
    const f1 = x => (Math.round(x * 10) / 10).toLocaleString('fr-FR');
    const week = [1, 2, 3, 4, 5];
    const memo = (extra = {}) => ({ version: 2, workType: 'memoire', documentTitle: 'Les haies du bocage', writingDays: week, sessionsOn: false, journal: {}, activity: {}, trackedSince: addDays(TODAY, -3), updatedAt: new Date().toISOString(),
      chapters: [['c1', 'Introduction', 8, 0], ['c2', 'Contexte', 22, 9], ['c3', 'Méthode', 14, 3], ['c4', 'Résultats', 26, 0], ['c5', 'Conclusion', 6, 0]].map(([id, title, targetPages, writtenPages]) => ({ id, title, targetPages, writtenPages, subsections: [], expanded: false })), ...extra });
    const out = page => plain(page, '#dueOut');
    const says = (left, n) => `${f1(left / n)} page${Math.round(left / n * 10) / 10 >= 2 ? 's' : ''} par jour d'écriture ${left} pages à écrire, ${n} jours d'écriture d'ici là.`;

    // ── Au téléphone : la question du tableau de bord ouvre la fenêtre, qui répond aussitôt
    const uid = 'u_rendu';
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'rendu@example.com' }, store: { [`users/${uid}/thesis/main`]: memo() } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const due = addDays(TODAY, 62);
    assert.deepEqual(await heroSays(page), ['C\'est parti.', 'Donnez votre date de rendu, et le Journal vous dira chaque jour si vous êtes à l\'heure.', 'Donner ma date']);
    await openDue(page);
    await page.fill('#dueDate', due);
    assert.equal(await page.textContent('#dueWhen .form-label'), 'Quand rendez-vous votre travail\u00A0?');
    // Une semaine avant le rendu, comme on le dit
    await page.selectOption('#dueMargin', '7');
    const end = addDays(due, -7);
    assert.equal(await out(page), says(64, daysTo(end, week)));
    assert.match(await plain(page, '#dueEnd'), /, puis 7 jours pour relire\.$/);
    // Les jours de la semaine
    await page.click('#dueDays [data-du="wd"][data-v="6"]');
    assert.equal(await out(page), says(64, daysTo(end, [...week, 6])));
    await page.click('#dueDays [data-du="wd"][data-v="6"]');
    // … et les jours un par un : un en moins, un en plus. Le calendrier commence à cette semaine et tient au-dessus du résultat
    await page.click('#dueModal >> text=Cocher les jours un par un');
    await page.waitForTimeout(350);
    const [cal, foot] = await page.evaluate(() => [document.querySelector('.due-cal').getBoundingClientRect(), document.getElementById('dueOut').getBoundingClientRect()].map(r => [r.top, r.bottom]));
    assert.ok(cal[1] <= foot[0] + 1, `le calendrier n'est pas couvert par le résultat (${cal[1]} ≤ ${foot[0]})`);
    if (await page.locator('.due-grid button').count() < 7) await page.click('#dueModal [data-du="month"][data-v="1"]');
    const picks = await page.$$eval('.due-grid button', l => l.map(b => [b.dataset.v, b.getAttribute('aria-pressed') === 'true']));
    const minus = picks.filter(x => x[1]).pop()[0];
    const plus = picks.filter(x => !x[1]).pop()[0];
    await page.click(`.due-grid [data-v="${minus}"]`);
    await page.click(`.due-grid [data-v="${plus}"]`);
    assert.deepEqual([await page.getAttribute(`.due-grid [data-v="${minus}"]`, 'aria-pressed'), await page.getAttribute(`.due-grid [data-v="${plus}"]`, 'aria-pressed')], ['false', 'true']);
    const n = daysTo(end, week, [plus], [minus]);
    assert.equal(await out(page), says(64, n));
    await page.screenshot({ path: path.join(SHOTS, '64-01-finir-a-temps.png') });
    // Rien n'est enregistré avant le bouton
    await flush(page);
    assert.equal((await docOf(page, uid)).deadline, undefined);
    await page.click('#dueModal >> text=Enregistrer');
    await toastSeen(page, new RegExp(`^C'est noté\\s: ${f1(64 / n)}\\spages? par jour d'écriture\\.`));
    // Le même chiffre sur la carte du jour, et la date dans la réponse
    const part = R.sayPart(Math.max(0.5, Math.round(64 / n * 10) / 10));
    if (daysTo(TODAY, week, [plus], [minus])) assert.equal(await said(page, 'tdSay'), `${part.charAt(0).toUpperCase()}${part.slice(1).replace(/\u00A0/g, ' ')} à écrire.`);
    else assert.equal(await said(page, 'tdSay'), 'Jour de repos.');
    const [go, sub] = await heroSays(page);
    assert.equal(go, 'C\'est parti.', 'le premier jour, personne n\'est en retard');
    assert.match(sub, /^Rendu le \d{1,2}(er)? \S+( \d{4})?, avec (7 jours|1 semaine) pour relire\.$/);
    await flush(page);
    const d = await docOf(page, uid);
    assert.deepEqual([d.deadline, d.marginDays, d.marginSet, d.dailyGoal, d.extraDays], [due, 7, true, null, [plus]]);
    assert.deepEqual(d.pauses, [{ from: minus, to: minus, kind: 'autre' }], 'le jour enlevé se voit dans l\'agenda');
    // « Annuler » rend tout ce qu'il y avait
    await page.click('.toast >> text=Annuler');
    await flush(page);
    assert.deepEqual([(await docOf(page, uid)).marginSet, (await docOf(page, uid)).pauses, (await docOf(page, uid)).extraDays], [false, [], []]);
    // Enregistrer sans toucher au temps de relecture : il reste calculé sur l'échéance, il ne se fige pas
    await page.waitForTimeout(300);
    assert.equal((await heroSays(page))[2], 'Donner ma date', 'la date aussi est retirée par « Annuler »');
    await openDue(page);
    await page.fill('#dueDate', due);
    const auto = Math.min(14, Math.floor(62 / 5));
    assert.equal(await page.inputValue('#dueMargin'), String(auto), 'la valeur calculée, pas le choix le plus proche de la liste');
    await page.click('#dueModal >> text=Enregistrer');
    await flush(page);
    const e = await docOf(page, uid);
    assert.deepEqual([e.deadline, e.marginSet, e.marginDays], [due, false, null]);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // ── Sur ordinateur : une date trop proche propose un jour de plus, puis moins de relecture ; on peut retirer la date
    const uid2 = 'u_rendu2';
    const soon = addDays(TODAY, 24);
    const o = await newPage(browser, { user: { uid: uid2, email: 'rendu2@example.com' }, store: { [`users/${uid2}/thesis/main`]: memo({ deadline: soon, marginDays: 7, marginSet: true, sessionsOn: true, sessionTime: '09:00', sessionMinutes: 60 }) } });
    await o.page.goto(BASE);
    await o.page.waitForSelector('.chapter-card');
    await openDue(o.page);
    const near = addDays(soon, -7);
    const heavy = 64 / daysTo(near, week);
    assert.ok(heavy > 3);
    assert.equal(await plain(o.page, '#dueOut .due-tip'), `Ajouter le samedi : ${f1(64 / daysTo(near, [...week, 6]))} par jour`);
    await o.page.click('#dueOut [data-du="tip"]');
    assert.equal(await o.page.getAttribute('#dueDays [data-v="6"]', 'aria-pressed'), 'true');
    await o.page.click('#dueOut [data-du="tip"]');
    assert.equal(await o.page.getAttribute('#dueDays [data-v="0"]', 'aria-pressed'), 'true', 'le dimanche en dernier');
    assert.match(await plain(o.page, '#dueOut .due-tip'), /^Avoir tout écrit 3 jours avant : /);
    // Tous les jours enlevés sauf un : il en faut au moins un
    for (const x of [1, 2, 3, 4, 5, 6]) await o.page.click(`#dueDays [data-du="wd"][data-v="${x}"]`);
    await o.page.click('#dueDays [data-du="wd"][data-v="0"]');
    await toastSeen(o.page, /^Gardez au moins un jour par semaine\.$/);
    for (const x of week) await o.page.click(`#dueDays [data-du="wd"][data-v="${x}"]`);
    // Un samedi de plus : comme des séances sont prévues, il en reçoit une, à l'heure habituelle
    await o.page.click('#dueModal >> text=Cocher les jours un par un');
    if (await o.page.locator('.due-grid button').count() < 7) await o.page.click('#dueModal [data-du="month"][data-v="1"]');
    const sat = await o.page.$$eval('.due-grid button', l => l.filter(b => b.getAttribute('aria-pressed') === 'false').map(b => b.dataset.v)[0]);
    await o.page.click(`.due-grid [data-v="${sat}"]`);
    await o.page.click('#dueModal >> text=Enregistrer');
    await flush(o.page);
    let d2 = await docOf(o.page, uid2);
    assert.deepEqual([d2.writingDays, d2.extraDays, d2.sessions], [[0, ...week], [], [{ d: sat, t: '09:00', m: 60 }]]);
    // Fermer sans enregistrer ne change rien
    await openDue(o.page);
    await o.page.selectOption('#dueMargin', '0');
    await o.page.keyboard.press('Escape');
    await flush(o.page);
    assert.equal((await docOf(o.page, uid2)).marginDays, 7);
    // Retirer la date : le plan et les pages restent
    await openDue(o.page);
    await o.page.click('#dueModal >> text=Retirer la date');
    await o.page.waitForFunction(() => document.getElementById('heroGo').textContent === 'Donner ma date');
    await flush(o.page);
    d2 = await docOf(o.page, uid2);
    assert.deepEqual([d2.deadline, d2.chapters.length], [null, 5]);
    assert.deepEqual(o.page._errors, []);
    await o.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Rappel de synchro : discret, au bout d\'une semaine, seulement pour qui dépose son document', async () => {
    const mk = async (uid, days, extra = {}) => {
      const doc = clone(V1_DOC);
      Object.assign(doc, { version: 2, trackedSince: addDays(TODAY, -40), activity: { [addDays(TODAY, -days)]: 2 },
        docFiles: days === null ? {} : { these: { name: 'these.docx', at: addDays(TODAY, -days), inclWords: 4000, wpp: 380, scope: '' } } }, extra);
      const r = await newPage(browser, { user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: doc } });
      await r.page.goto(BASE);
      await r.page.waitForSelector('.chapter-card');
      return r;
    };
    const a = await mk('u_s9', 9);
    assert.equal(await said(a.page, 'tdSub'), 'Le Journal a lu votre document il y a 9 jours. Donnez-lui la version d\'aujourd\'hui : il compte ce que vous avez écrit depuis.');
    // Le bouton du jour le propose, et y mène ; noter à la main reste possible
    assert.deepEqual([await said(a.page, 'tdPrimary'), await said(a.page, 'tdCap')], ['Mettre à jour mes pages', 'Noter mes pages à la main']);
    await a.page.click('#tdPrimary');
    await a.page.waitForSelector('#docxModal:not(.hidden)');
    await a.page.keyboard.press('Escape');
    await a.page.click('#tdCap');
    await a.page.waitForSelector('#logModal:not(.hidden)');
    await a.page.keyboard.press('Escape');
    assert.equal(await a.page.textContent('#wordBtn'), 'Mettre à jour mes pages');
    // Une synchro, et le rappel disparaît
    await a.page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(a.page, 'these.docx');
    await a.page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await a.page.click('#docxApply');
    await a.page.waitForSelector('#docxModal.hidden', { state: 'attached' });
    assert.ok(!/a lu votre document/.test(await said(a.page, 'tdSub')));
    assert.equal(await said(a.page, 'tdPrimary'), '+1 page');
    assert.deepEqual(a.page._errors, []);
    await a.ctx.close();
    const b = await mk('u_s3', 3);
    assert.ok(!/a lu votre document/.test(await said(b.page, 'tdSub')), 'pas avant une semaine');
    assert.equal(await said(b.page, 'tdPrimary'), '+1 page');
    await b.ctx.close();
    const c = await mk('u_s0', null);
    assert.ok(!/a lu votre document/.test(await said(c.page, 'tdSub')), 'jamais pour qui note ses pages à la main');
    // … ni quand des pages ont été notées à la main depuis : elles suivent déjà
    const e = await mk('u_s12', 12, { activity: { [addDays(TODAY, -12)]: 2, [addDays(TODAY, -2)]: 1 } });
    assert.ok(!/a lu votre document/.test(await said(e.page, 'tdSub')));
    assert.equal(await said(e.page, 'tdPrimary'), '+1 page');
    await e.ctx.close();
    await c.ctx.close();
  });

  /* ------------------------------------------------------------ */
  await test('Référencement : robots.txt, plan du site, balises de l\'accueil, aperçu de partage', async () => {
    const get = async p => { const r = await fetch(new URL(p.replace(/^\//, ''), BASE)); return { status: r.status, body: Buffer.from(await r.arrayBuffer()) }; };
    const robots = await get('/robots.txt');
    assert.equal(robots.status, 200);
    const rt = robots.body.toString();
    assert.match(rt, /^User-agent: \*$/m);
    assert.match(rt, /^Disallow: \/tests\/$/m);
    assert.match(rt, /^Sitemap: https:\/\/lejournaldebord\.org\/sitemap\.xml$/m);
    const sitemap = (await get('/sitemap.xml')).body.toString();
    assert.deepEqual([...sitemap.matchAll(/<loc>([^<]*)<\/loc>/g)].map(m => m[1]), ['https://lejournaldebord.org/']);
    // L'accueil : adresse canonique, description, aperçu de partage, données structurées
    const home = (await get('/')).body.toString();
    const meta = name => (new RegExp(`<meta (?:name|property)="${name}"\\s+content="([^"]*)"`).exec(home) || [])[1] || '';
    assert.match(home, /<link rel="canonical"\s+href="https:\/\/lejournaldebord\.org\/" \/>/);
    assert.ok(meta('description').length >= 100 && meta('description').length <= 170, `description de ${meta('description').length} signes`);
    assert.equal(meta('og:image'), 'https://lejournaldebord.org/image-partage.png');
    assert.equal(meta('twitter:card'), 'summary_large_image');
    const png = (await get('/image-partage.png')).body;
    assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1200, 630], 'image d\'aperçu en 1200 × 630');
    const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(home)[1]);
    assert.deepEqual(ld['@graph'].map(g => g['@type']), ['WebSite', 'WebApplication']);
    assert.equal(ld['@graph'][1].offers.price, '0');
  });

  /* ------------------------------------------------------------ */
  // L'éditeur de texte (onglet « Écrire »)
  const ED_PLAN = () => ({
    chapters: [
      { id: 'c1', title: 'Introduction', expanded: true, targetPages: 15, writtenPages: 0, subsections: [] },
      { id: 'c2', title: 'Revue de la littérature', expanded: true, subsections: [
        { id: 's1', title: 'Contexte', targetPages: 20, writtenPages: 0 },
        { id: 's2', title: 'Débats', targetPages: 30, writtenPages: 0 },
      ] },
      { id: 'c3', title: 'Méthodologie', expanded: true, targetPages: 40, writtenPages: 12, subsections: [] },
    ],
    startDate: '2026-03-03', documentTitle: 'Thèse sur les ponts', workType: 'these', trackedSince: addDays(TODAY, -30),
    updatedAt: '2026-10-01T10:00:00.000Z',
  });
  const SENT = 'La construction des ponts suspendus demande une connaissance fine des matériaux et des charges, que les ingénieurs du dix-neuvième siècle ont acquise par essais successifs. ';
  /** Ouvre un texte de la page « Mes textes » (le premier, sans titre donné). */
  const edOpen = async (page, title = '') => {
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row');
    await page.click(title ? `#wrLib .lib-row:has(.lib-t:text-is("${title}")) .lib-open` : '#wrLib .lib-open >> nth=0');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
  };
  /** L'onglet « Écrire » : « Mes textes », ou le texte qu'on avait laissé ouvert. L'appli doit être prête : avant, un clic ne ferait rien. */
  const goWrite = async page => {
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
    await page.click('.sidebar [data-view="write"]');
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row, #wr:not(.hidden) .wr-text');
  };
  const openEditor = async page => {
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
    // Rechargée pendant qu'un texte était ouvert, la page le rouvre d'elle-même
    if (await page.evaluate(() => location.hash) === '#texte') { await page.waitForSelector('#wr:not(.hidden) .wr-text'); return; }
    await goWrite(page);
    if (await page.isVisible('#wrLib')) await edOpen(page);
  };
  const edReady = page => page.waitForSelector('#viewWrite .wr-text[contenteditable="true"]');
  const edSave = async page => { await page.keyboard.press('Control+s'); await page.waitForTimeout(450); };
  const edText = page => page.$eval('#viewWrite .wr-text', el => el.innerText);
  /** Les feuilles A4 affichées : leurs mesures, le nombre de lignes de chacune, et le texte qui tomberait à côté (entre deux feuilles, dans une marge). */
  const edSheets = page => page.evaluate(() => {
    const s = document.getElementById('wrSheet');
    const box = s.getBoundingClientRect();
    const k = box.width / s.offsetWidth;
    const mt = parseFloat(s.style.getPropertyValue('--wr-mt'));
    const leaves = [...document.querySelectorAll('.wr-leaf')].map(l => ({ top: l.offsetTop, end: l.offsetTop + l.offsetHeight, w: l.offsetWidth, h: l.offsetHeight, lines: new Set() }));
    const out = [];
    const r = document.createRange();
    const w = document.createTreeWalker(document.getElementById('wrEditor'), NodeFilter.SHOW_TEXT);
    while (w.nextNode()) {
      r.selectNodeContents(w.currentNode);
      for (const c of r.getClientRects()) {
        const [a, b] = [(c.top - box.top) / k, (c.bottom - box.top) / k];
        const leaf = leaves.find(l => a >= l.top + mt - 6 && b <= l.end - 40);
        if (leaf) leaf.lines.add(Math.round(a / 4)); else out.push(`${Math.round(a)} : ${w.currentNode.data.slice(0, 30)}`);
      }
    }
    return { k: Math.round(k * 1000) / 1000, sizes: [...new Set(leaves.map(l => `${l.w} × ${l.h}`))], pages: leaves.length, lines: leaves.map(l => l.lines.size), out, nos: [...document.querySelectorAll('.wr-no')].map(n => n.textContent).join(' ') };
  });
  // Le texte tel qu'il est gardé dans le compte (compressé)
  const cloudBody = (page, uid, ch) => page.evaluate(async ([u, c]) => {
    const d = window.__fbStore.get(`users/${u}/texts/${c}`);
    if (!d) return '';
    if (typeof d.body === 'string') return d.body;
    const bin = Uint8Array.from(atob(d.z.__bytes), x => x.charCodeAt(0));
    return new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  }, [uid, ch]);
  /** Attend qu'une condition asynchrone soit vraie. */
  const until = async (fn, what, ms = 6000) => {
    for (const t0 = Date.now(); Date.now() - t0 < ms;) { if (await fn()) return; await new Promise(r => setTimeout(r, 120)); }
    assert.fail(`attente dépassée : ${what}`);
  };
  /** Le menu « … » du texte ouvert. */
  const edMenu = async (page, label) => {
    await page.click('#wrTop [data-tool="page"]');
    await page.click(`#wrPop:not(.hidden) .wr-item:has-text("${label}")`);
  };
  const edList = async page => {
    if (!(await page.isVisible('#wrLib'))) await page.click('#wrTop .wr-back');
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row');
  };
  const edChapter = async (page, title) => {
    await edList(page);
    await edOpen(page, title);
    await page.waitForFunction(t => document.getElementById('wrTitle').textContent === t, title);
    await edReady(page);
  };
  /** La liste des versions du texte ouvert. */
  const edVersions = async page => {
    await edMenu(page, 'Versions enregistrées');
    await page.waitForSelector('#wrVerModal:not(.hidden) #wrVerAll:not(.hidden) .wr-ver');
  };
  const edCount = page => page.$eval('#wrCount', el => el.textContent.replace(/[\u00A0\u202F]/g, ' '));
  /** Répond à la petite fenêtre qui demande un nom (chapitre, version). */
  const edAsk = async (page, answer) => {
    await page.waitForSelector('#wrAskModal:not(.hidden)');
    await page.fill('#wrAskV', answer);
    await page.click('#wrAskOk');
    await page.waitForSelector('#wrAskModal', { state: 'hidden' });
  };
  /** Colle ce HTML à l'endroit du curseur, comme le ferait le presse-papiers. */
  const edPaste = async (page, html, text = '') => {
    await page.waitForTimeout(560);           // deux gestes trop rapprochés s'annulent ensemble
    await page.evaluate(([h, t]) => {
      const el = document.querySelector('#viewWrite .wr-text');
      el.focus();
      const dt = new DataTransfer();
      dt.setData('text/html', h);
      dt.setData('text/plain', t);
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, [html, text]);
    await page.waitForTimeout(60);
  };
  /** Les tableaux du texte en clair : une ligne par rangée, # pour une cellule de titre, <2,1> pour une fusion. */
  const edTables = page => page.$$eval('#viewWrite .wr-text .wr-table', ts => ts.map(t => [...t.querySelectorAll('tr')].map(r => [...r.cells].map(c =>
    (c.localName === 'th' ? '#' : '') + (c.colSpan > 1 || c.rowSpan > 1 ? `<${c.colSpan},${c.rowSpan}>` : '') + [...c.querySelectorAll('p')].map(x => x.textContent).join('/')).join(' | ')).join('\n')));

  await test('Éditeur : venir voir ne change rien au suivi, et qui note ses pages à la main est d\'abord consulté', async () => {
    const uid = 'u_voir', key = `users/${uid}/thesis/main`;
    const manual = Object.assign(ED_PLAN(), { version: 2, activity: { [addDays(TODAY, -1)]: 2 } });
    const plainCap = async page => (await page.textContent('#tdCap')).replace(/\u00A0/g, ' ').trim();
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'voir@example.com' }, store: { [key]: clone(manual) } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    assert.match(await page.textContent('#tdPrimary'), /1\s*page/);
    await openEditor(page);
    await edReady(page);
    await flush(page);
    let d = await docOf(page, uid);
    assert.equal(d.writer.on ?? null, null, 'un simple passage ne confie pas le suivi à l\'éditeur');
    assert.equal(d.writer.store, 'account');
    await page.click('#wrTop .wr-back');
    await page.click('.side-views [data-view="these"]');
    assert.match(await page.textContent('#tdPrimary'), /1\s*page/, '« +1 page » est toujours là');
    // Un chapitre vide : avant de compter, on demande
    await openEditor(page);
    await edReady(page);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.insertText(SENT.repeat(3));
    await edSave(page);
    await page.waitForSelector('#wrBanner:not(.hidden)');
    assert.match((await page.textContent('#wrBanner')).replace(/\u00A0/g, ' '), /Vous notez vos pages à la main\. Compter aussi ce que vous écrivez ici \?/);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([d.writer.on ?? null, d.activity[TODAY] ?? 0, d.writer.own.c1], [null, 0, undefined]);
    await page.click('#wrBanner button:has-text("Oui, compter")');
    await toastSeen(page, /suit maintenant ce que vous écrivez ici/);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.writer.on, true);
    assert.equal(d.writer.own.c1, true);
    assert.ok(d.activity[TODAY] > 0.15, `ce qui vient d'être écrit compte : ${d.activity[TODAY]}`);
    await page.click('#wrTop .wr-back');
    await page.click('.side-views [data-view="these"]');
    assert.equal(await plainCap(page), 'Noter mes pages à la main');
    // La réponse reste, même si plus aucun chapitre n'est compté d'après son texte (celui-là est supprimé, par exemple)
    assert.equal(d.writer.asked, true);
    await page.evaluate(k => { const x = window.__fbStore.get(k); window.__fbStore.set(k, { ...x, writer: { ...x.writer, own: {} } }); }, key);
    await page.reload();
    await page.waitForSelector('#tdPrimary');
    assert.equal(await plainCap(page), 'Noter mes pages à la main', 'le choix n\'est pas défait');
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Qui n'avait rien noté n'a aucune question à lire
    const neuf = 'u_voir_neuf';
    const b = await newPage(browser, { user: { uid: neuf, email: 'neuf@example.com' }, store: { [`users/${neuf}/thesis/main`]: Object.assign(ED_PLAN(), { version: 2 }) } });
    await b.page.goto(BASE);
    await b.page.waitForSelector('#tdPrimary');
    await openEditor(b.page);
    await edReady(b.page);
    await b.page.click('#viewWrite .wr-text');
    await b.page.keyboard.insertText(SENT.repeat(3));
    await edSave(b.page);
    await flush(b.page);
    d = await docOf(b.page, neuf);
    assert.deepEqual([d.writer.on, d.writer.own.c1], [true, true]);
    await b.ctx.close();

    // En 6.3, un simple passage avait suffi : sans rien de compté, le suivi à la main revient
    const old = 'u_voir_63';
    const c = await newPage(browser, { user: { uid: old, email: 'ancien@example.com' }, store: { [`users/${old}/thesis/main`]: Object.assign(clone(manual), { writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: {} } }) } });
    await c.page.goto(BASE);
    await c.page.waitForSelector('#tdPrimary');
    assert.match(await c.page.textContent('#tdPrimary'), /1\s*page/);
    await c.ctx.close();
  });

  // Premier chargement seulement : des fichiers d'avant, sans ce que le nouvel éditeur leur demande
  for (const [name, before] of [
    ['6.3.0', { 'core.js': s => s.replace('export const isSidePart', 'export const isSidePartPlusTard'), 'app.js': s => s.replace('normalizeFull, isSidePart,', 'normalizeFull, isSidePartPlusTard as isSidePart,') }],
    ['6.4.0', { 'app.js': s => s.replace('fresh() { if', 'freshPlusTard() { if') }],
    ['6.4.0, ses textes déjà lus,', { 'texts.js': s => s.replace('export const movedAt', 'const movedAt').replace('export const latest', 'const latest') }],
  ]) await test(`Mise à jour : une page restée en ${name} se recharge d'elle-même pour ouvrir le nouvel éditeur`, async () => {
    const uid = 'u_maj63';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'maj@example.com' }, store: { [`users/${uid}/thesis/main`]: Object.assign(ED_PLAN(), { version: 2 }) } });
    const left = new Map(Object.entries(before));
    await ctx.route(/\/(core|app|texts)\.js$/, route => {
      const file = new URL(route.request().url()).pathname.split('/').pop();
      if (!left.has(file)) return route.continue();
      const s = fs.readFileSync(path.join(DIR, '..', file), 'utf8');
      const body = left.get(file)(s);
      assert.notEqual(body, s, file);
      left.delete(file);
      return route.fulfill({ contentType: 'application/javascript', body });
    });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    if (left.has('texts.js')) await page.evaluate(() => import('./texts.js').then(() => {}));
    assert.equal(left.size, 0);
    await page.evaluate(() => { window.avantRechargement = true; });
    await page.click('.sidebar [data-view="write"]');
    await page.waitForFunction(() => !window.avantRechargement, null, { timeout: 9000 });
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row, #wr:not(.hidden) .wr-text');
    await ctx.close();
  });

  await test('Éditeur : sur Android, Entrée dans la légende d\'une image continue dessous', async () => {
    const uid = 'u_android';
    const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Avant.' }] }, { type: 'figure', attrs: { id: 'imgabcdef12', w: 60, nw: 800, nh: 500, align: null, alt: '' }, content: [{ type: 'text', text: 'Le magasin' }] }, { type: 'paragraph', content: [{ type: 'text', text: 'Après.' }] }] };
    const store = {
      [`users/${uid}/thesis/main`]: Object.assign(ED_PLAN(), { version: 2, writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }),
      [`users/${uid}/texts/c1`]: { v: 1, body: JSON.stringify(doc), w: 4, c: 24, at: Date.now() - 100000, rev: 1, dev: 'x', title: 'Introduction', vers: [] },
    };
    const ua = 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36';
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, ua, user: { uid, email: 'android@example.com' }, store });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
    await page.tap('.tabbar [data-view="write"]');
    await edOpen(page);
    await page.tap('#viewWrite .wr-text figcaption');   // au téléphone, un toucher sur la feuille ouvre l'écriture
    await edReady(page);
    // Le curseur au bout de la légende, puis la touche Entrée du clavier du téléphone
    await page.evaluate(() => {
      const c = document.querySelector('#viewWrite .wr-text figcaption');
      c.closest('.wr-text').focus();
      const r = document.createRange();
      r.selectNodeContents(c);
      r.collapse(false);
      const sel = getSelection();
      sel.removeAllRanges();
      sel.addRange(r);
    });
    await page.waitForTimeout(150);
    await page.keyboard.press('Enter');
    await page.waitForTimeout(150);
    await page.keyboard.type('Suite');
    await page.waitForTimeout(150);
    assert.equal(await page.$eval('#viewWrite .wr-text figcaption', el => el.textContent), 'Le magasin');
    assert.deepEqual(await page.$$eval('#viewWrite .wr-text > p', els => els.map(e => e.textContent).filter(Boolean)), ['Avant.', 'Suite', 'Après.']);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : premier passage sans question, écrire, compter, retrouver son texte', async () => {
    const uid = 'u_ed1';
    const key = `users/${uid}/thesis/main`;
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'ecrit@example.com' }, store: { [key]: ED_PLAN() } });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden)');
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    // Premier passage : aucune fenêtre, on peut écrire ; un bandeau dit où va le texte, et comment le garder ailleurs
    await edReady(page);
    assert.equal(await page.isVisible('#wrStoreModal'), false);
    assert.match(await page.textContent('#wrBanner'), /s'enregistre tout seul, dans votre compte\. Personne d'autre n'y a accès\. Un passage effacé se retrouve dans «\s*Versions enregistrées/);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-vide.png') });
    await page.click('#wrBanner button:has-text("D\'accord")');
    assert.equal(await page.isVisible('#wrBanner'), false);
    assert.equal(await page.$eval('#wrTitle', el => el.textContent), 'Introduction');
    await page.click('#viewWrite .wr-text');
    await page.keyboard.type('Bonjour le monde.');
    await page.waitForTimeout(400);
    assert.match(await edCount(page), /^3 mots/);
    // Un vrai morceau de texte : environ deux pages
    await page.keyboard.press('Enter');
    for (let i = 0; i < 8; i++) { await page.keyboard.insertText(SENT.repeat(4)); await page.keyboard.press('Enter'); }
    await page.waitForTimeout(900);
    const count = await edCount(page);
    assert.match(count, /mots · .* pages? · /, count);
    await edSave(page);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-texte.png') });
    assert.equal(await page.$eval('#wrSaved', el => el.textContent), 'Enregistré dans votre compte');
    // Le plan et le journal suivent le texte : ce chapitre n'avait aucune page, l'éditeur prend la main sans rien demander
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([d.writer.store, d.writer.on, d.writer.own.c1], ['account', true, true]);
    const pagesNow = d.chapters.find(c => c.id === 'c1').writtenPages;
    assert.ok(pagesNow >= 1.9 && pagesNow <= 2.3, `pages du plan : ${pagesNow}`);
    assert.ok(Math.abs(d.activity[TODAY] - pagesNow) < 0.15, `journal du jour : ${d.activity[TODAY]} pour ${pagesNow} p.`);
    assert.ok(d.time[TODAY] && d.time[TODAY].length >= 2, 'le moment d\'écriture est au journal');
    assert.match(await page.$eval('#wrToday', el => el.textContent), /Aujourd'hui : 2,\d p\./);
    // Le texte est dans le compte, sous le compte de la personne et nulle part ailleurs
    const cloud = await page.evaluate(u => Object.keys(window.__fbStore.all()).filter(k => k.includes('/texts/')), uid);
    assert.ok(cloud.includes(`users/${uid}/texts/c1`) && cloud.every(k => k.startsWith(`users/${uid}/texts/c1`)), cloud.join(' '));
    const t = await page.evaluate(u => window.__fbStore.get(`users/${u}/texts/c1`), uid);
    assert.equal(t.w, 803);
    assert.equal(JSON.parse(await cloudBody(page, uid, 'c1')).type, 'doc');
    assert.ok(t.z.__bytes.length < (await cloudBody(page, uid, 'c1')).length / 2, 'compressé dans le compte');
    assert.equal(t.title, 'Introduction');
    // Sur « Ma thèse », le bouton principal mène à l'éditeur ; les pages du chapitre y sont
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#viewThese:not(.hidden)');
    assert.match(await said(page, 'tdPrimary'), /^Continuer « .+ »$/);
    assert.equal(await said(page, 'tdCap'), 'Noter mes pages à la main');
    await page.click('#tdPrimary');
    await page.waitForSelector('#viewWrite:not(.hidden) .wr-text[contenteditable="true"]');
    assert.match(await edText(page), /^Bonjour le monde\./);
    // Page rechargée : le texte revient tel quel, sans redemander où le garder
    await page.reload();
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await edReady(page);
    assert.equal(await page.$eval('#wrStoreModal', el => el.classList.contains('hidden')), true);
    assert.match(await edText(page), /^Bonjour le monde\./);
    assert.equal((await edCount(page)).replace(/ · page \d+ sur \d+$/, ''), count.replace(/ · page \d+ sur \d+$/, ''));
    // Rien n'est compté deux fois au retour
    await flush(page);
    d = await docOf(page, uid);
    assert.ok(Math.abs(d.activity[TODAY] - pagesNow) < 0.15, `journal après rechargement : ${d.activity[TODAY]}`);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : mise en forme, typographie française, notes de bas de page, annuler, rechercher et remplacer', async () => {
    const uid = 'u_ed2';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'device', dev: '', on: true, typo: true, layout: {}, own: {} };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'forme@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    assert.equal(await page.$eval('#wrStoreModal', el => el.classList.contains('hidden')), true, 'le stockage est déjà choisi');
    const json = () => page.evaluate(async u => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('jdb-texts'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const rec = await new Promise(res => { const r = db.transaction('docs').objectStore('docs').get(`${u}:c1`); r.onsuccess = () => res(r.result); });
      db.close();
      return rec ? rec.doc : null;
    }, uid);
    await page.click('#viewWrite .wr-text');
    // Raccourcis de frappe : titre, liste, citation
    await page.keyboard.type('# Un titre');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Elle a dit "bonjour" : vraiment ? Oui... et l\'histoire -- la vraie -- commence.');
    await page.keyboard.press('Enter');
    await page.keyboard.type('- premier');
    await page.keyboard.press('Enter');
    await page.keyboard.type('second');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('> Une citation.');
    await edSave(page);
    let doc = await json();
    const types = doc.content.map(n => n.type);
    assert.deepEqual(types.slice(0, 4), ['heading', 'paragraph', 'bullet_list', 'blockquote'], types.join(' '));
    assert.equal(doc.content[0].attrs.level, 1);
    const para = doc.content[1].content.map(n => n.text).join('');
    assert.equal(para, 'Elle a dit «\u00A0bonjour\u00A0»\u00A0: vraiment\u00A0? Oui… et l’histoire — la vraie — commence.');
    assert.equal(doc.content[2].content.length, 2, 'deux éléments de liste');
    // Gras et italique depuis la barre, sur une sélection
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Mot');
    await page.keyboard.press('Shift+Home');
    await page.click('[data-tool="strong"]');
    await page.click('[data-tool="em"]');
    assert.equal(await page.getAttribute('[data-tool="strong"]', 'aria-pressed'), 'true');
    await edSave(page);
    doc = await json();
    const last = doc.content[doc.content.length - 1];
    assert.deepEqual(last.content[0].marks.map(m => m.type).sort(), ['em', 'strong']);
    // Annuler puis rétablir
    await page.click('[data-tool="undo"]');
    await page.click('[data-tool="undo"]');
    await edSave(page);
    doc = await json();
    assert.equal(doc.content[doc.content.length - 1].content[0].marks, undefined);
    await page.click('[data-tool="redo"]');
    // Style depuis la liste déroulante
    await page.selectOption('#wrStyle', 'h2');
    await edSave(page);
    doc = await json();
    const mot = () => doc.content.find(n => (n.content || []).some(c => c.text === 'Mot'));
    assert.deepEqual([mot().type, mot().attrs.level], ['heading', 2]);
    await page.selectOption('#wrStyle', 'p');
    // Note de bas de page : l'appel dans le texte, la note qui s'ouvre dessous, le rappel sous la feuille
    await page.keyboard.press('End');
    await page.click('[data-tool="note"]');
    await page.waitForSelector('.wr-fnbox .wr-fnedit');
    await page.keyboard.type('Voir Dupont, 2019, p. 12.');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => /Voir Dupont, 2019, p\. 12\./.test(document.getElementById('wrNotes').textContent));
    await page.screenshot({ path: path.join(SHOTS, 'editeur-forme.png') });
    await edSave(page);
    doc = await json();
    assert.equal(mot().type, 'paragraph');
    const fn = mot().content.find(n => n.type === 'footnote');
    assert.equal(fn.content[0].text, 'Voir Dupont, 2019, p. 12.');
    assert.match(await edCount(page), /mots/);
    // Ordinateur à la peine, écran pas encore redessiné : ce qu'on tape va dans la note, jamais à sa place
    await page.evaluate(() => { window.__raf = window.requestAnimationFrame; window.requestAnimationFrame = () => 0; });
    await page.keyboard.press('End');
    await page.keyboard.press('Control+Alt+f');
    await page.keyboard.type('Tapée aussitôt.');
    await page.keyboard.press('Escape');
    await page.click('#viewWrite .wr-fnref >> nth=0');
    await page.keyboard.type('Cf. ');
    await page.keyboard.press('Escape');
    await page.evaluate(() => { window.requestAnimationFrame = window.__raf; });
    await edSave(page);
    doc = await json();
    assert.deepEqual(mot().content.filter(n => n.type === 'footnote').map(n => n.content.map(c => c.text).join('')), ['Cf. Voir Dupont, 2019, p. 12.', 'Tapée aussitôt.']);
    assert.equal(mot().content.filter(n => n.type === 'text').map(n => n.text).join('').trim(), 'Mot');
    // Rechercher et remplacer
    await page.keyboard.press('Control+f');
    await page.waitForSelector('#wrFind:not(.hidden)');
    await page.fill('#wrFindQ', 'second');
    assert.equal(await page.textContent('#wrFindN'), '1 résultat');
    await page.fill('#wrFindR', 'deuxième');
    await page.click('#wrFind button:has-text("Tout remplacer")');
    assert.equal(await page.textContent('#wrFindN'), '1 remplacé');
    await page.keyboard.press('Escape');
    assert.match(await edText(page), /deuxième/);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : historique des versions, nommer, restaurer, exporter et réimporter (Word, Markdown, texte)', async () => {
    const uid = 'u_ed3';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'device', dev: '', on: true, typo: true, layout: {}, own: {} };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'versions@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.type('## Premier point');
    await page.keyboard.press('Enter');
    await page.keyboard.insertText(SENT.repeat(3).trim());
    await edSave(page);
    const first = await edText(page);
    // « Enregistrer » : le bouton le dit, et ce qu'il a gardé se retrouve dans les versions, à nommer si l'on veut
    assert.equal((await page.textContent('#wrSave')).trim(), 'Enregistré');
    await page.click('.toast .toast-act:has-text("Voir les versions")');
    await page.waitForSelector('#wrVerModal:not(.hidden) .wr-ver');
    assert.equal(await page.isVisible('.toast'), false, 'le message ne reste pas devant la liste');
    assert.match(await page.textContent('#wrVerList .wr-ver'), /Enregistré par vous/);
    await page.click('#wrVerList .wr-ver >> nth=0');
    await page.click('#wrVerView button:has-text("Nommer")');
    await edAsk(page, 'Avant relecture');
    await page.waitForSelector('#wrVerAll:not(.hidden) .wr-ver strong:text-is("Avant relecture")');
    await page.click('#wrVerAll .modal-actions .btn');
    // On continue d'écrire, puis on revient en arrière
    await page.click('#viewWrite .wr-text');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Un paragraphe de trop.');
    assert.equal((await page.textContent('#wrSave')).trim(), 'Enregistrer', 'il y a du nouveau');
    await page.click('#wrSave');
    await page.waitForFunction(() => document.getElementById('wrSave').classList.contains('done'));
    await page.click('#viewWrite .wr-text');
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Voilà.');
    assert.match(await edText(page), /Un paragraphe de trop\. Voilà\./);
    await edVersions(page);
    const names = await page.$$eval('#wrVerList .wr-ver strong', els => els.map(e => e.textContent));
    assert.ok(names.includes('Avant relecture'), names.join(' | '));
    await page.screenshot({ path: path.join(SHOTS, 'editeur-historique.png') });
    await page.click('#wrVerList .wr-ver:has-text("Avant relecture")');
    await page.waitForSelector('#wrVerView:not(.hidden)');
    assert.match(await page.textContent('#wrVerMeta'), /Avant relecture · .* · \d+ mots \(5 de moins que le texte actuel\)/);
    assert.doesNotMatch(await page.textContent('#wrVerBody'), /Un paragraphe de trop/);
    assert.equal(await page.isVisible('#wrVerLost'), false, 'tout ce que contient cette version est encore dans le texte');
    await page.click('#wrVerView button:has-text("Restaurer cette version")');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Version restaurée/.test(t.textContent)));
    assert.equal(await edText(page), first);
    // Le texte d'avant la restauration reste dans l'historique ; ce que le texte actuel n'a plus y est en couleur, et sous les yeux
    await edVersions(page);
    assert.match(await page.textContent('#wrVerList'), /Avant une restauration/);
    await page.click('#wrVerList .wr-ver:has-text("Avant une restauration")');
    await page.waitForSelector('#wrVerLost:not(.hidden)');
    assert.deepEqual(await page.$$eval('#wrVerBody .is-lost', els => els.map(e => e.textContent.trim())), ['Un paragraphe de trop. Voilà.']);
    const seen = await page.evaluate(() => { const b = document.getElementById('wrVerBody').getBoundingClientRect(); const l = document.querySelector('#wrVerBody .is-lost').getBoundingClientRect(); return l.top >= b.top && l.bottom <= b.bottom; });
    assert.ok(seen, 'la version s\'ouvre à cet endroit');
    await page.screenshot({ path: path.join(SHOTS, 'editeur-version-couleur.png') });
    await page.click('#wrVerView .modal-actions .btn-neutral');
    // Export Word, puis le même fichier réimporté : le texte revient à l'identique
    const dl = async label => {
      await edMenu(page, 'Exporter');
      await page.waitForSelector('#wrExpModal:not(.hidden)');
      if (!/^Word|^PDF/.test(label)) await page.click('#wrExpMore summary');
      const [download] = await Promise.all([page.waitForEvent('download'), page.click(`#wrExpModal .wr-menu button:has-text("${label}")`)]);
      const file = path.join(TMP, 'ed-' + download.suggestedFilename());
      await download.saveAs(file);
      return { file, name: download.suggestedFilename() };
    };
    const docx = await dl('Word (.docx)');
    assert.equal(docx.name, 'Introduction.docx');
    const bytes = fs.readFileSync(docx.file);
    assert.equal(bytes.slice(0, 2).toString(), 'PK');
    const md = await dl('Markdown (.md)');
    const mdText = fs.readFileSync(md.file, 'utf8');
    // Le titre du chapitre est le niveau 1 : un « Titre 2 » de l'éditeur sort donc au niveau 3
    assert.match(mdText, /^# Introduction\n\n### Premier point\n\nLa construction des ponts/);
    const txt = await dl('Texte brut (.txt)');
    assert.match(fs.readFileSync(txt.file, 'utf8'), /Premier point\n\nLa construction/);
    const html = await dl('Page web (.html)');
    assert.match(fs.readFileSync(html.file, 'utf8'), /<h3[^>]*>Premier point<\/h3>/);
    // Réimport du .docx dans un autre chapitre
    await edList(page);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-textes.png') });
    await edOpen(page, 'Méthodologie');
    await edReady(page);
    await edMenu(page, 'Importer un fichier');
    await page.setInputFiles('#wrImpFile', docx.file);
    await page.waitForSelector('#wrImpStep2:not(.hidden)');
    assert.match(await page.textContent('#wrImpInfo'), /Introduction\.docx : \d+ mots\./);
    await page.click('#wrImpModal .btn-primary');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Texte importé/.test(t.textContent)));
    const back = await edText(page);
    assert.match(back, /Premier point/);
    assert.ok(back.includes(SENT.repeat(3).trim()), 'le texte revient à l\'identique');
    // Un import n'est pas de l'écriture : rien au journal pour ce chapitre, qui garde ses 12 pages tant qu'on n'a rien décidé
    await flush(page);
    const d = await docOf(page, uid);
    assert.equal(d.chapters.find(c => c.id === 'c3').writtenPages, 12);
    assert.ok((d.activity[TODAY] || 0) < 0.6, `journal : ${d.activity[TODAY]}`);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  function toastSeen(page, re, timeout) { return page.waitForFunction(src => [...document.querySelectorAll('.toast')].some(t => new RegExp(src).test(t.textContent)), re.source, timeout ? { timeout } : {}); }
  const edRec = (page, uid, ch) => page.evaluate(async ([u, c]) => {
    const db = await new Promise((res, rej) => { const r = indexedDB.open('jdb-texts'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const rec = await new Promise(res => { const r = db.transaction('docs').objectStore('docs').get(`${u}:${c}`); r.onsuccess = () => res(r.result); });
    db.close();
    return rec || null;
  }, [uid, ch]);
  const cloudTexts = (page, uid) => page.evaluate(u => Object.keys(window.__fbStore.all()).filter(k => k.startsWith(`users/${u}/texts/`)), uid);
  const pagesIn = (d, id) => {
    for (const c of d.chapters) {
      if (c.id === id) return c.subsections.length ? Math.round(c.subsections.reduce((s, x) => s + (x.writtenPages || 0), 0) * 10) / 10 : c.writtenPages || 0;
      for (const x of c.subsections) if (x.id === id) return x.writtenPages || 0;
    }
    return undefined;
  };
  const dayOf = d => (d.activity && d.activity[TODAY]) || 0;
  const near = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol + 1e-9, `${what} : ${a} au lieu de ${b} (± ${tol})`);
  const typeAtEnd = async (page, text) => {
    await page.click('#viewWrite .wr-text');
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(text);
  };

  /** Le document ouvert, tel que l'éditeur le tient : ses paragraphes, ses titres, ses images… */
  const edDoc = page => page.evaluate(() => document.querySelector('#wrEditor .ProseMirror').pmViewDesc.node.toJSON().content);
  /** Sélectionne un mot du n-ième bloc du texte (collapse : pose seulement le curseur dedans). */
  const edSelect = async (page, i, word, collapse = false) => {
    await page.evaluate(([i, word, collapse]) => {
      const walk = document.createTreeWalker(document.querySelectorAll('#wrEditor .wr-text > *')[i], NodeFilter.SHOW_TEXT);
      let n;
      let at = -1;
      while (at < 0 && (n = walk.nextNode())) at = n.data.indexOf(word);
      document.querySelector('#wrEditor .ProseMirror').focus();
      getSelection().setBaseAndExtent(n, collapse ? at + 1 : at, n, collapse ? at + 1 : at + word.length);
    }, [i, word, collapse]);
    await page.waitForTimeout(90);
  };
  /** Les marques d'un mot : « color:B3261E strong » */
  const edMarks = (block, word) => { const t = (block.content || []).find(x => x.text && x.text.includes(word)); return t ? (t.marks || []).map(m => m.type + (m.attrs ? `:${Object.values(m.attrs).join(',')}` : '')).sort().join(' ') : 'mot absent'; };

  await test('Éditeur : le bouton « Enregistrer », les versions, et « Mes textes » (ouvrir, renommer, en commencer un autre)', async () => {
    const uid = 'u_ed20';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'enregistrer@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await openEditor(page);
    await edReady(page);

    // 1. Le bouton se voit, et dit où l'on en est
    assert.equal((await page.textContent('#wrSave')).trim(), 'Enregistrer');
    await page.click('#viewWrite .wr-text');
    await page.keyboard.type('Une première phrase à garder.');
    await page.click('#wrSave');
    await page.waitForSelector('#wrSave.done');
    assert.match(await page.textContent('#wrSave'), /Enregistré/);
    await toastSeen(page, /Enregistré dans votre compte/);
    // Le message mène aux versions ; rien de nouveau, rien de plus dans la liste
    await page.click('.toast .toast-act');
    await page.waitForSelector('#wrVerModal:not(.hidden) .wr-ver');
    assert.equal(await page.locator('#wrVerList .wr-ver').count(), 1);
    assert.match(await page.textContent('#wrVerList .wr-ver'), /Enregistré par vous.*5 mots/s);
    await page.keyboard.press('Escape');
    // La frappe suivante le rend de nouveau disponible
    await page.click('#viewWrite .wr-text');
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' Une deuxième.');
    assert.equal(await page.$eval('#wrSave', b => b.classList.contains('done')), false);
    await page.keyboard.press('Control+s');
    await page.waitForSelector('#wrSave.done');

    // 2. « Mes textes » : tout ce qui est enregistré, avec les versions de chacun
    await edList(page);
    assert.match((await page.textContent('#wrLib .lib-go')).replace(/\s+/g, ' '), /Reprendre ?Introduction/);
    await page.click('#wrLib .lib-go');
    await page.waitForFunction(() => document.getElementById('wrTitle') && document.getElementById('wrTitle').textContent === 'Introduction');
    await edReady(page);
    assert.match(await edText(page), /Une deuxième\./, '« Reprendre » rouvre le dernier texte');
    await edList(page);
    const row = t => `#wrLib .lib-row:has(.lib-t:text-is("${t}"))`;
    assert.match((await page.textContent(row('Introduction'))).replace(/\s+/g, ' '), /7 mots.*2 versions/);
    assert.match(await page.textContent(row('Revue de la littérature')), /Pas encore de texte/);
    // Les versions s'ouvrent de là aussi
    await page.click(`${row('Introduction')} .lib-v`);
    await page.waitForSelector('#wrVerModal:not(.hidden) .wr-ver');
    assert.equal(await page.locator('#wrVerList .wr-ver').count(), 2);
    await page.keyboard.press('Escape');
    // Renommer : le plan suit
    await page.click(`${row('Introduction')} button[onclick*="textMenu"]`);
    await page.click('#wrTextModal button:has-text("Renommer")');
    await page.fill('#wrAskV', 'Avant-propos');
    await page.keyboard.press('Enter');
    await page.waitForSelector(row('Avant-propos'));
    await flush(page);
    assert.equal((await docOf(page, uid)).chapters[0].title, 'Avant-propos');
    // Un nouveau texte : il s'ouvre, prêt à écrire, et prend place dans le plan
    await page.click('#wrLib button:has-text("Nouveau texte")');
    await page.fill('#wrAskV', 'Épilogue');
    assert.ok(Number(await page.inputValue('#wrAskP')) > 0, 'une longueur plausible est proposée');
    await page.fill('#wrAskP', '7');
    await page.press('#wrAskV', 'Enter');
    await page.waitForFunction(() => document.getElementById('wrTitle') && document.getElementById('wrTitle').textContent === 'Épilogue');
    await edReady(page);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.type('La fin.');
    await flush(page);
    assert.equal((await docOf(page, uid)).chapters.at(-1).title, 'Épilogue');
    // L'onglet « Écrire », touché une deuxième fois, revient à la liste
    await page.click('.sidebar [data-view="write"]');
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row');
    assert.match((await page.textContent('#wrLib .lib-go')).replace(/\s+/g, ' '), /Épilogue/);
    // 3. Sur un appareil neuf : les mêmes textes, les mêmes versions. L'ouvrir n'en ajoute pas une de plus ; écrire, puis enregistrer, si
    const cloud = await page.evaluate(() => window.__fbStore.all());
    assert.equal(cloud[`users/${uid}/texts/c1`].vers.length, 2);
    assert.deepEqual(page._errors, []);
    await ctx.close();
    const b = await newPage(browser, { user: { uid, email: 'enregistrer@example.com' }, store: cloud });
    await b.page.goto(BASE);
    await openEditor(b.page);
    await edReady(b.page);
    await edChapter(b.page, 'Avant-propos');
    await b.page.waitForFunction(() => /Une deuxième\./.test(document.querySelector('#viewWrite .wr-text').textContent));
    await b.page.waitForTimeout(400);
    const count = async () => { await edVersions(b.page); const n = await b.page.locator('#wrVerList .wr-ver').count(); await b.page.keyboard.press('Escape'); return n; };
    assert.equal(await count(), 2);
    await b.page.click('#viewWrite .wr-text');
    await b.page.keyboard.press('Control+End');
    await b.page.keyboard.type(' Une troisième.');
    await b.page.click('#wrSave');
    await b.page.waitForSelector('#wrSave.done');
    assert.equal(await count(), 3);
    assert.deepEqual(b.page._errors, []);
    await b.ctx.close();
  });

  for (const [where, viewport] of [['ordinateur', { width: 1280, height: 900 }], ['téléphone', { width: 390, height: 844 }]]) {
    await test(`Éditeur : la mise en forme ne touche que les mots sélectionnés, ou la suite de la frappe (${where})`, async () => {
      const uid = viewport.width > 900 ? 'u_ed31' : 'u_ed32';
      const big = viewport.width > 900;
      const plan = ED_PLAN();
      plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } };
      const { ctx, page } = await newPage(browser, { viewport, touch: !big, user: { uid, email: 'selection@example.com' }, store: { [`users/${uid}/thesis/main`]: plan } });
      await page.goto(BASE);
      await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
      await page.click(`${big ? '.sidebar' : '.tabbar'} [data-view="write"]`);
      await edOpen(page);
      await edReady(page);
      await page.click('#viewWrite .wr-text');
      await page.keyboard.type('Un mot en gras et rien autour.');
      await page.keyboard.press('Enter');
      await page.keyboard.type('La suite reste comme avant.');
      const hit = sel => (big ? page.click(sel) : page.tap(sel));
      const tool = name => hit(`#wrTools [data-tool="${name}"]`);
      const pop = sel => hit(`#wrPop ${sel}`);
      const fonts = async () => { if (big) await tool('font'); else { await tool('text'); await pop('[data-tool="font"]'); } };
      const doc = async () => JSON.stringify(await edDoc(page));
      const on = name => page.getAttribute(`#wrTools [data-tool="${name}"]`, 'aria-pressed');
      const look = () => page.$eval('#wrEditor .wr-text', p => `${getComputedStyle(p).fontFamily} ${getComputedStyle(p).fontSize}`);
      const plain = await look();

      // Un mot sélectionné : lui seul passe en gras, l'espace pris avec lui n'en est pas
      await edSelect(page, 0, 'mot ');
      await tool('strong');
      let d = await edDoc(page);
      assert.deepEqual(d[0].content.map(n => [n.text, (n.marks || []).map(m => m.type).join()]), [['Un ', ''], ['mot', 'strong'], [' en gras et rien autour.', '']]);
      assert.equal(await on('strong'), 'true');
      // Une sélection en partie en gras : toute la sélection le devient ; une seconde fois, elle ne l'est plus
      await edSelect(page, 0, 'mot');
      await page.evaluate(() => { const w = document.createTreeWalker(document.querySelector('#wrEditor .wr-text > p'), NodeFilter.SHOW_TEXT); const a = w.nextNode(); w.nextNode(); const c = w.nextNode(); getSelection().setBaseAndExtent(a, 0, c, 8); });
      await page.waitForTimeout(90);
      assert.equal(await on('strong'), 'false', 'une partie seulement est en gras');
      await tool('strong');
      d = await edDoc(page);
      assert.deepEqual(d[0].content.map(n => [n.text, (n.marks || []).length]), [['Un mot en gras', 1], [' et rien autour.', 0]]);
      await tool('strong');
      assert.equal(edMarks((await edDoc(page))[0], 'Un mot'), '');

      // Rien de sélectionné : ni le gras ni la police ne changent ce qui est écrit…
      const before = await doc();
      await edSelect(page, 0, 'rien', true);
      await tool('strong');
      assert.equal(await doc(), before);
      await tool('strong');
      await edSelect(page, 1, 'avant', true);
      await page.keyboard.press('End');
      await fonts();
      assert.match(await page.textContent('#wrPop .wr-pop-h'), /ce que vous allez écrire/);
      await pop('[data-font="Georgia"]');
      assert.equal(await doc(), before, 'aucun mot écrit ne change');
      assert.equal(await look(), plain, 'la page non plus');
      // … ils valent pour ce qu'on tape ensuite, paragraphe suivant compris
      await page.keyboard.type(' Ceci est neuf.');
      await page.keyboard.press('Enter');
      await page.keyboard.type('Et ceci aussi.');
      d = await edDoc(page);
      assert.equal(edMarks(d[1], 'comme avant'), '');
      assert.equal(edMarks(d[1], 'Ceci est neuf'), 'font:Georgia');
      assert.equal(edMarks(d[2], 'Et ceci aussi'), 'font:Georgia');

      // Tout sélectionner : tout ce texte change, et lui seul ; la mise en page des autres textes ne bouge pas
      await page.keyboard.press('Control+a');
      await fonts();
      assert.match(await page.textContent('#wrPop .wr-pop-h'), /les mots sélectionnés/);
      await pop('[data-font="Arial"]');
      d = await edDoc(page);
      assert.ok(d.every(b => (b.content || []).every(n => (n.marks || []).some(m => m.type === 'font' && m.attrs.name === 'Arial'))));
      assert.equal(await look(), plain);
      await page.click('#wrHist [data-tool="undo"]');
      assert.equal(edMarks((await edDoc(page))[0], 'Un mot'), '');

      // Un téléphone qui défait la sélection quand on touche la barre : la commande porte quand même sur le mot
      await edSelect(page, 0, 'autour');
      await page.evaluate(() => document.querySelector('#wrTools [data-tool="em"]').addEventListener('pointerup', () => {
        const v = document.querySelector('#wrEditor .ProseMirror').pmViewDesc;
        const s = getSelection();
        if (v) s.collapse(s.anchorNode, s.anchorOffset);
      }, { once: true }));
      await tool('em');
      assert.equal(edMarks((await edDoc(page))[0], 'autour'), 'em');
      assert.equal(edMarks((await edDoc(page))[0], 'Un mot'), '');

      // Dans une note de bas de page, la barre met en forme les mots de la note
      await edSelect(page, 0, 'autour', true);
      await tool('note');
      await page.waitForSelector('.wr-fnbox');
      await page.waitForTimeout(120);
      await page.keyboard.type('Dupont, Les ponts, 2021');
      await page.evaluate(() => { const t = document.querySelector('.wr-fnedit').firstChild; getSelection().setBaseAndExtent(t, 8, t, 17); });
      await page.waitForTimeout(90);
      await tool('em');
      const note = (await edDoc(page))[0].content.find(n => n.type === 'footnote');
      assert.deepEqual(note.content.map(n => [n.text, (n.marks || []).map(m => m.type).join()]), [['Dupont, ', ''], ['Les ponts', 'em'], [', 2021', '']]);
      assert.equal(await on('em'), 'true');
      assert.deepEqual(page._errors, []);
      await ctx.close();
    });

    await test(`Éditeur : polices, tailles, couleurs, alignement, retrait, listes, caractères spéciaux, notes (${where})`, async () => {
      const uid = viewport.width > 900 ? 'u_ed21' : 'u_ed22';
      const big = viewport.width > 900;
      const plan = ED_PLAN();
      plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } };
      const { ctx, page } = await newPage(browser, { viewport, touch: !big, user: { uid, email: 'forme@example.com' }, store: { [`users/${uid}/thesis/main`]: plan } });
      await page.goto(BASE);
      await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
      await page.click(`${big ? '.sidebar' : '.tabbar'} [data-view="write"]`);
      await edOpen(page);
      await edReady(page);
      await page.click('#viewWrite .wr-text');
      for (const t of ['Le premier paragraphe du texte.', 'Le deuxième paragraphe du texte.', 'Le troisième paragraphe du texte.']) { await page.keyboard.type(t); if (!t.startsWith('Le trois')) await page.keyboard.press('Enter'); }
      const tool = name => page.click(`#wrTools [data-tool="${name}"]`);
      const pop = sel => page.click(`#wrPop ${sel}`);
      const block = async i => (await edDoc(page))[i];
      const look = () => page.$eval('#wrEditor .wr-text p', p => `${getComputedStyle(p).fontFamily} ${getComputedStyle(p).fontSize}`);

      // Une police et une taille pour les mots sélectionnés
      await edSelect(page, 1, 'deuxième');
      if (big) await tool('font'); else { await tool('text'); await pop('[data-tool="font"]'); }
      assert.match(await page.textContent('#wrPop .wr-pop-h'), /Pour les mots sélectionnés/);
      assert.ok(await page.locator('#wrPop [data-font]').count() >= 10, 'une dizaine de polices au choix');
      await pop('[data-font="Garamond"]');
      await edSelect(page, 1, 'deuxième');
      if (big) { await tool('size'); await pop('[data-z="14"]'); } else { await tool('text'); await pop('[data-by="1"]'); await pop('[data-by="1"]'); await tool('text'); }
      assert.equal(edMarks(await block(1), 'deuxième'), 'font:Garamond size:14');
      await page.waitForFunction(() => document.fonts.check('16px Garamond'));      // la police du site, téléchargée à la demande

      // Tout le texte se change dans « Mise en page », que propose le même panneau
      const before = await look();
      if (big) await tool('font'); else { await tool('text'); await pop('[data-tool="font"]'); }
      assert.ok(await page.$eval('#wrPop', el => el.querySelector('.wr-whole').getBoundingClientRect().bottom <= el.querySelector('[data-font]').getBoundingClientRect().top), 'en tête du panneau, pas sous la liste des polices');
      await pop('[data-tool="layout"]');
      await page.waitForSelector('#wrLayModal:not(.hidden)');
      await page.selectOption('#wrLayFont', 'Arial');
      await page.click('#wrLayModal .btn-primary');
      await toastSeen(page, /Mise en page appliquée/);
      assert.match(await look(), /Arial/);
      assert.notEqual(await look(), before);
      assert.equal(edMarks(await block(1), 'deuxième'), 'font:Garamond size:14', 'un mot réglé à la main garde sa police');
      if (big) await tool('font'); else { await tool('text'); await pop('[data-tool="font"]'); }
      await pop('[data-tool="layout"]');
      await page.selectOption('#wrLayFont', 'Times New Roman');
      await page.check('#wrLayAll');                     // … sauf si on demande qu'il suive
      await page.click('#wrLayModal .btn-primary');
      await page.waitForTimeout(250);
      assert.equal(await look(), before);
      assert.equal(edMarks(await block(1), 'deuxième'), '');

      // Couleur, surligneur
      await edSelect(page, 2, 'troisième');
      await tool(big ? 'ink' : 'text');
      await pop('[data-ink="B3261E"]');
      await pop('[data-hi="green"]');
      assert.equal(edMarks(await block(2), 'troisième'), 'color:B3261E highlight:green');
      await tool(big ? 'ink' : 'text');

      // Alignement, retrait, listes
      await edSelect(page, 0, 'texte', true);
      const lines = big ? 'align' : 'para';
      await tool(lines); await pop('[data-tool="center"]');
      assert.equal((await block(0)).attrs.align, 'center');
      await tool(lines); await pop('[data-tool="indent"]');
      assert.equal((await block(0)).attrs.ind, 1);
      if (big) await tool('ol'); else { await tool('para'); await pop('[data-tool="ol"]'); }
      assert.equal((await block(0)).type, 'ordered_list');
      if (big) await tool('ol'); else { await tool('para'); await pop('[data-tool="ol"]'); }
      assert.equal((await block(0)).type, 'paragraph');

      // Un caractère que le clavier n'a pas
      await edSelect(page, 0, 'Le', true);
      await tool('insert'); await pop('[data-tool="signs"]'); await pop('[data-sign="É"]');
      assert.match(JSON.stringify(await block(0)), /É/);

      // Une note de bas de page : la touche se voit, on écrit, on termine ; elle s'ouvre et se supprime depuis le bas du texte
      assert.match(await page.textContent('#wrTools [data-tool="note"]'), /Note/);
      await edSelect(page, 2, 'paragraphe', true);
      await tool('note');
      await page.waitForSelector('.wr-fnbox');
      await page.waitForTimeout(120);
      await page.keyboard.type('Voir Dupont, 2021.');
      await page.click('.wr-fnact button:has-text("Terminer")');
      assert.match(JSON.stringify((await block(2)).content.find(x => x.type === 'footnote')), /Dupont/);
      await page.waitForFunction(() => /Dupont/.test(document.getElementById('wrNotes').textContent));
      await page.click('#wrNotes button');
      await page.click('.wr-fnact button:has-text("Supprimer la note")');
      assert.equal((await block(2)).content.some(x => x.type === 'footnote'), false);

      // Tout redevient ordinaire
      await edSelect(page, 2, 'troisième');
      await tool(big ? 'more' : 'text'); await pop('[data-tool="clear"]');
      assert.equal(edMarks(await block(2), 'troisième'), '');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rien ne déborde');
      assert.deepEqual(page._errors, []);
      await ctx.close();
    });
  }

  await test('Éditeur : images (ajouter, légende, taille, coller, remplacer, supprimer, retrouver, versions, Word aller et retour)', async () => {
    const uid = 'u_ed23';
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'images@example.com' }, store: { [`users/${uid}/thesis/main`]: plan } });
    await page.goto(BASE);
    await openEditor(page);
    await edReady(page);
    const figs = async () => (await edDoc(page)).filter(x => x.type === 'figure').map(x => ({ ...x.attrs, cap: (x.content || []).map(t => t.text).join('') }));
    const shown = n => page.waitForFunction(n => [...document.querySelectorAll('#wrEditor .wr-fig img')].filter(i => i.naturalWidth > 0).length === n, n);
    const bar = name => page.click(`#wrTop [data-tool="${name}"]`);
    const add = async (tool, ...files) => { const [fc] = await Promise.all([page.waitForEvent('filechooser'), bar(tool)]); await fc.setFiles(files); };

    // 1. Le bouton, une image, sa légende tapée aussitôt : elle compte dans les mots
    await page.click('#viewWrite .wr-text');
    await page.keyboard.type('Avant.');
    await add('image', picture('carte.png', 1200, 600));
    await shown(1);
    assert.equal(await page.isVisible('#wrIbar'), true, 'la barre de l\'image');
    await page.keyboard.type('Figure 1. Une carte');
    assert.deepEqual((await figs()).map(f => [f.w, f.align, f.nw, f.nh, f.cap]), [[100, null, 1200, 600, 'Figure 1. Une carte']]);
    await page.waitForTimeout(260);
    assert.match(await edCount(page), /^5 mots · /);
    // Sans passer par une touche non plus (émoji, dictée), l'image choisie ne se dédouble pas : c'est sa légende qui s'écrit
    await page.click('.wr-fig-i');
    await page.waitForTimeout(90);
    await page.keyboard.insertText(' à l\'échelle');
    assert.deepEqual((await figs()).map(f => f.cap), ['Figure 1. Une carte à l\'échelle']);
    // Un fichier qui n'est pas une image est refusé, sans rien changer
    await page.setInputFiles('#wrImgFile', { name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('bonjour') });
    await toastSeen(page, /n'est pas une image/);

    // 2. Taille et place
    await page.click('.wr-fig-i');
    await bar('figSize'); await bar('figM');
    await bar('figLeft');
    assert.deepEqual((await figs()).map(f => [f.w, f.align]), [[60, 'left']]);
    const grip = await page.locator('.wr-fig-g').boundingBox();
    await page.mouse.move(grip.x + 9, grip.y + 9);
    await page.mouse.down();
    await page.mouse.move(grip.x + 90, grip.y + 40, { steps: 4 });
    await page.mouse.up();
    assert.ok((await figs())[0].w > 65, 'tirer le coin l\'agrandit');

    // 3. Coller une capture d'écran, la remplacer, la supprimer, annuler
    await page.keyboard.press('Control+End');
    await page.waitForTimeout(90);
    await page.keyboard.type('Après.');
    assert.deepEqual((await edDoc(page)).map(x => x.type), ['paragraph', 'figure', 'paragraph']);
    await page.evaluate(b64 => {
      const dt = new DataTransfer();
      dt.items.add(new File([Uint8Array.from(atob(b64), c => c.charCodeAt(0))], 'image.png', { type: 'image/png' }));
      document.querySelector('#wrEditor .ProseMirror').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    }, picture('x', 300, 300, [180, 38, 30]).buffer.toString('base64'));
    await shown(2);
    assert.equal((await figs())[1].w < 60, true, 'une petite image garde sa taille');
    await add('figSwap', picture('autre.png', 500, 250));
    await page.waitForFunction(() => document.querySelector('#wrEditor .ProseMirror').pmViewDesc.node.toJSON().content.filter(x => x.type === 'figure')[1].attrs.nw === 500);
    await page.waitForTimeout(560);
    await bar('figDrop');
    assert.equal((await figs()).length, 1);
    await bar('undo');
    assert.equal((await figs()).length, 2);
    await bar('redo');

    // 4. Enregistrée dans le compte : retrouvée après un rechargement, et dans la version
    await page.click('#wrSave');
    await page.waitForSelector('#wrSave.done');
    await page.waitForFunction(u => Object.keys(window.__fbStore.all()).some(k => k.startsWith(`users/${u}/images/`)), uid);
    await page.waitForTimeout(400);
    await page.reload();
    await openEditor(page);
    await shown(1);
    assert.equal((await figs())[0].cap, 'Figure 1. Une carte à l\'échelle');
    await edVersions(page);
    await page.click('#wrVerList .wr-ver >> nth=0');
    await page.waitForFunction(() => { const i = document.querySelector('#wrVerBody figure img'); return i && i.naturalWidth === 1200; });
    await page.click('#wrVerModal .modal-x');

    // 5. Exportée en Word, puis relue : l'image, sa taille et sa légende reviennent
    await edMenu(page, 'Exporter');
    await page.waitForSelector('#wrExpModal:not(.hidden)');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#wrExpModal button:has-text("Word") >> nth=0')]);
    const file = path.join(TMP, 'avec-image.docx');
    await dl.saveAs(file);
    await page.waitForTimeout(200);
    if (await page.isVisible('#wrExpModal')) await page.keyboard.press('Escape');
    const was = (await figs())[0];
    await edMenu(page, 'Importer un fichier');
    await page.setInputFiles('#wrImpFile', file);
    await page.click('#wrImpModal .btn-primary:visible');
    await toastSeen(page, /Texte importé/);
    await shown(1);
    const now = (await figs())[0];
    assert.notEqual(now.id, was.id);
    assert.deepEqual([now.cap, now.align, Math.abs(now.w - was.w) <= 1], [was.cap, was.align, true]);

    // 6. Le texte supprimé pour de bon : ses images quittent l'appareil et le compte avec lui, versions comprises
    await edSave(page);
    const inCloud = () => page.evaluate(([u, ids]) => ids.filter(i => window.__fbStore.get(`users/${u}/images/${i}`)).length, [uid, [was.id, now.id]]);
    await until(async () => (await inCloud()) === 2, 'les images dans le compte');
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#ch-c1');
    await page.click('#ch-c1 .chapter-header .btn-more:last-child');
    await page.click('#planModal [data-pe="delete"]');
    assert.match(await page.textContent('#planModal [role="alertdialog"] .pe-d'), /Son texte n'est pas effacé/, 'la question dit ce que devient le texte');
    await page.click('#planModal [data-pe="gone"]');
    await page.click('#peDone');
    await flush(page);
    await goWrite(page);
    await page.waitForSelector('#wrLib:not(.hidden) .lib-out');
    assert.equal(await inCloud(), 2, 'retiré du plan, le texte garde ses images');
    await page.click('#wrLib .lib-out [aria-label="Supprimer ce texte"]');
    await until(async () => (await inCloud()) === 0, 'les images retirées du compte');
    assert.equal(await page.evaluate(u => Object.keys(window.__fbStore.all()).some(k => k.startsWith(`users/${u}/texts/c1`)), uid), false);
    const here = await page.evaluate(() => new Promise(r => {
      const q = indexedDB.open('jdb-images');
      q.onsuccess = () => { const s = q.result.objectStoreNames[0]; const g = q.result.transaction(s).objectStore(s).getAll(); g.onsuccess = () => r(g.result.map(x => x.id)); };
    }));
    assert.equal(here.includes(was.id) || here.includes(now.id), false);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ---------- éditeur : tableaux, collage, reprise ---------- */
  await test('Éditeur : tableaux (insérer, remplir, lignes, colonnes, fusion, largeurs, collage, pages, Word aller et retour)', async () => {
    const uid = 'u_ed13';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'tableaux@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await openEditor(page);
    await edReady(page);
    const tool = name => page.click(`#wrTop [data-tool="${name}"]`);
    const pick = async (menu, name) => { await tool(menu); await tool(name); };

    // 1. Insérer : la barre du tableau n'apparaît que lorsqu'on y est
    await page.click('#viewWrite .wr-text');
    await page.keyboard.type('Les terrains :');
    assert.equal(await page.isVisible('#wrTbar'), false);
    await pick('insert', 'table');
    await page.hover('.wr-size-g button:nth-child(11)');           // deuxième rangée, troisième colonne
    assert.match(await page.textContent('.wr-size-n'), /2 lignes × 3 colonnes/);
    await page.click('.wr-size-g button:nth-child(11)');
    assert.equal(await page.isVisible('#wrTbar'), true);
    assert.equal(await page.isDisabled('#wrStyle'), true, 'pas de titre dans une cellule');

    // 2. Remplir au clavier : Tab passe à la cellule suivante, et ajoute une ligne à la fin
    for (const t of ['Commune', 'Habitants', 'Durée', 'Longwy', '14700', '1 h 20', 'Villerupt', '10100', '55 min']) { await page.keyboard.type(t); await page.keyboard.press('Tab'); }
    assert.deepEqual(await edTables(page), ['#Commune | #Habitants | #Durée\nLongwy | 14700 | 1 h 20\nVillerupt | 10100 | 55 min\n |  | ']);
    await pick('row', 'rowDrop');
    assert.match(await edTables(page).then(t => t[0]), /55 min$/);
    // Chaque mot des cellules est compté, et le titre au-dessus
    await page.waitForTimeout(260);
    assert.match(await edCount(page), /^14 mots · /);

    // 3. Lignes, colonnes, ligne de titre, et tout s'annule
    await page.click('#viewWrite .wr-table tr:nth-child(2) td:nth-child(2)');
    await pick('col', 'colAfter');
    await pick('row', 'rowAbove');
    assert.equal((await edTables(page))[0], '#Commune | #Habitants | # | #Durée\n |  |  | \nLongwy | 14700 |  | 1 h 20\nVillerupt | 10100 |  | 55 min');
    await tool('undo');
    await tool('undo');
    assert.equal((await edTables(page))[0], '#Commune | #Habitants | #Durée\nLongwy | 14700 | 1 h 20\nVillerupt | 10100 | 55 min');
    await page.click('#viewWrite .wr-table th');
    await tool('row');
    assert.equal(await page.isDisabled('.wr-pop [data-tool="rowAbove"]'), true, 'rien au-dessus de la ligne de titre');
    await page.keyboard.press('Escape');
    await tool('head');
    assert.match((await edTables(page))[0], /^Commune \| Habitants/);
    await tool('head');

    // 4. Plusieurs cellules à la souris : fusionner, scinder, mettre en gras
    const at = (r, c) => page.locator('#viewWrite .wr-table tr').nth(r).locator('td, th').nth(c).boundingBox();
    const drag = async (a, b) => {
      const [p, q] = [await at(...a), await at(...b)];
      await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
      await page.mouse.down();
      await page.mouse.move((p.x + q.x + q.width) / 2, q.y + q.height / 2, { steps: 4 });
      await page.mouse.move(q.x + q.width / 2, q.y + q.height / 2, { steps: 4 });
      await page.mouse.up();
    };
    assert.equal(await page.isVisible('[data-tool="merge"]'), false);
    await drag([1, 1], [1, 2]);
    assert.equal(await page.locator('.wr-table .selectedCell').count(), 2);
    await page.waitForTimeout(200);
    assert.match(await edCount(page), /^Sélection : 4 mots/);
    await tool('merge');
    assert.match((await edTables(page))[0], /Longwy \| <2,1>14700\/1 h 20/);
    await tool('split');
    await tool('undo');
    await tool('undo');
    await drag([1, 1], [2, 1]);
    await tool('strong');
    assert.deepEqual(await page.$$eval('#viewWrite .wr-table strong', els => els.map(e => e.textContent)), ['14700', '10100']);

    // 5. La largeur des colonnes à la souris, gardée après l'enregistrement
    const first = await at(1, 0);
    await page.mouse.move(first.x + first.width, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width + 90, first.y + first.height / 2, { steps: 5 });
    await page.mouse.up();
    const wide = await page.$$eval('#viewWrite .wr-table col', cs => cs.map(c => parseFloat(c.style.width)));
    assert.ok(wide[0] > 45 && wide[1] < 20 && Math.abs(wide.reduce((a, b) => a + b) - 100) < 0.5, `largeurs : ${wide}`);
    await edSave(page);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-tableau.png') });

    // 6. Coller : la légende au-dessus, les titres et les tableaux imbriqués ne cassent rien, les cellules collées remplissent les cellules
    await page.keyboard.press('Control+End');
    await edPaste(page, `<html xmlns:o="urn:schemas-microsoft-com:office:office"><body><table class=MsoTableGrid><caption>Tableau 2</caption><tr><td width=300><p class=MsoNormal>A</p></td><td width=100><p class=MsoNormal align=right style='text-align:right'>12</p></td></tr><tr><td width=300><h2>B</h2><table><tr><td>dedans</td></tr></table></td><td width=100>7</td></tr></table></body></html>`);
    let tables = await edTables(page);
    assert.deepEqual(tables.slice(1), ['A | 12\nB/dedans | 7']);
    assert.match(await edText(page), /Tableau 2/);
    await page.click('#viewWrite .wr-table >> nth=1 >> td >> nth=0');
    await edPaste(page, '<table><tr><td>un</td><td>deux</td></tr></table>');
    tables = await edTables(page);
    assert.equal(tables[1], 'un | deux\nB/dedans | 7');

    // 7. Un long tableau passe d'une page à l'autre entre deux lignes
    await page.keyboard.press('Control+End');
    await edPaste(page, `<table>${Array.from({ length: 60 }, (_, i) => `<tr><td>${i + 1}</td><td>une ligne</td></tr>`).join('')}</table>`);
    await page.waitForTimeout(300);
    const sheets = await edSheets(page);
    assert.ok(sheets.pages >= 2 && !sheets.out.length, `à côté des feuilles : ${sheets.out}`);
    assert.ok(await page.$$eval('.wr-cov.gap', c => c.length) >= 1, 'le tableau est coupé entre deux rangées');

    // 8. Tout revient du compte après un rechargement, puis d'un fichier Word exporté et relu
    await edSave(page);
    const before = await edTables(page);
    await page.reload();
    await openEditor(page);
    await edReady(page);
    assert.deepEqual(await edTables(page), before);
    assert.deepEqual((await page.$$eval('#viewWrite .wr-table:first-of-type col', cs => cs.map(c => parseFloat(c.style.width)))), wide);
    await edMenu(page, 'Exporter');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#wrExpModal .wr-menu button:has-text("Word (.docx)")')]);
    const file = path.join(TMP, 'ed-tableaux.docx');
    await dl.saveAs(file);
    await edChapter(page, 'Méthodologie');
    await edMenu(page, 'Importer un fichier');
    await page.setInputFiles('#wrImpFile', file);
    await page.waitForSelector('#wrImpStep2:not(.hidden)');
    assert.doesNotMatch(await page.textContent('#wrImpInfo'), /non repris/);
    await page.click('#wrImpModal .btn-primary');
    await toastSeen(page, /Texte importé/);
    assert.deepEqual(await edTables(page), before);

    // 9. Supprimer : la dernière ligne ou le bouton de la barre, et rien ne reste
    for (let n = before.length; n; n--) { await page.locator('#viewWrite .wr-table').first().locator('td, th').first().click(); await tool('tableDrop'); }
    assert.deepEqual(await edTables(page), []);
    assert.equal(await page.isVisible('#wrTbar'), false);
    assert.deepEqual(page._dialogs, []);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : reprendre où l\'on en était, sélection comptée, titres, liens, collage de Word, Tab, concentration', async () => {
    const uid = 'u_ed14';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } };
    const p = t => ({ type: 'paragraph', attrs: { align: null }, content: [{ type: 'text', text: t }] });
    const h = (level, t) => ({ type: 'heading', attrs: { level, id: null, align: null }, content: [{ type: 'text', text: t }] });
    const long = [];
    for (let i = 1; i <= 6; i++) long.push(h(1, `Partie ${i}`), p(SENT.repeat(4).trim()), h(2, `Point ${i}.1`), p(SENT.repeat(4).trim()));
    const text = { v: 1, body: JSON.stringify({ type: 'doc', content: long }), w: 1000, c: 7000, at: Date.now() - 864e5, rev: 3, dev: 'autre', title: 'Introduction', vers: [] };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'reprise@example.com' }, store: { [key]: plan, [`users/${uid}/texts/c1`]: text } });
    await page.goto(BASE);
    await openEditor(page);
    await edReady(page);
    const caret = () => page.evaluate(() => {
      const r = getSelection().getRangeAt(0).cloneRange();
      let q = r.getBoundingClientRect();
      if (!q.height) q = (r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement).getBoundingClientRect();
      return { top: q.top, bottom: q.bottom, bar: document.getElementById('wrTop').getBoundingClientRect().bottom, status: document.getElementById('wrStatus').getBoundingClientRect().top, y: scrollY };
    });
    const line = () => page.evaluate(() => getSelection().anchorNode.textContent);

    // 1. Sur ordinateur, on tape tout de suite ; le curseur ne passe jamais sous les barres
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('wr-text')), true);
    await page.keyboard.press('Control+End');
    for (let i = 0; i < 4; i++) { await page.keyboard.press('Enter'); await page.keyboard.type('Une ligne de plus.'); }
    await page.waitForTimeout(250);           // une ligne passée à la page suivante : l'écran la suit
    let c = await caret();
    assert.ok(c.y > 500 && c.bottom <= c.status, `sous les compteurs : ${JSON.stringify(c)}`);
    for (let i = 0; i < 45; i++) await page.keyboard.press('ArrowUp');
    await page.waitForTimeout(80);
    c = await caret();
    assert.ok(c.top >= c.bar, `sous la barre d'outils : ${JSON.stringify(c)}`);

    // 2. Les compteurs suivent la sélection, puis la page du curseur
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Shift+End');
    await page.waitForFunction(() => /^Sélection : 2 mots/.test(document.getElementById('wrCount').textContent.replace(/\u00A0/g, ' ')));
    await page.keyboard.press('Control+End');
    await page.waitForFunction(() => { const m = /page (\d+) sur (\d+)/.exec(document.getElementById('wrCount').textContent); return m && m[1] === m[2] && Number(m[1]) > 1; });

    // 3. Les titres du texte, sous son nom : on y va d'un clic, et on y revient plus tard
    await page.click('#wrChap');
    assert.equal(await page.locator('#wrPop').locator('.wr-head.l1, .wr-head.l2, .wr-head.l3').count(), 12);
    await page.click('.wr-head:has-text("Point 4.1")');
    assert.equal(await line(), 'Point 4.1');
    c = await caret();
    assert.ok(c.top >= c.bar && c.top < c.bar + 60, `le titre se place sous la barre : ${JSON.stringify(c)}`);
    await edChapter(page, 'Méthodologie');
    assert.equal(await page.evaluate(() => scrollY), 0);
    await edChapter(page, 'Introduction');
    assert.equal(await line(), 'Point 4.1');
    assert.ok((await caret()).y > 500);
    await page.click('.sidebar [data-view="these"]');
    await page.reload();
    await openEditor(page);
    await edReady(page);
    await page.waitForFunction(() => scrollY > 500 && document.activeElement.classList.contains('wr-text'));
    assert.equal(await line(), 'Point 4.1');
    // Dans les 200 ms qui suivent, ProseMirror prend un saut en tête du texte pour un caprice du navigateur et l'annule
    await page.waitForTimeout(260);

    // 4. Un lien, dans une petite fenêtre du site
    await page.keyboard.press('Control+Home');
    await page.keyboard.press('Shift+End');
    await page.keyboard.press('Control+k');
    await page.keyboard.type('exemple.fr/article');
    await page.keyboard.press('Enter');
    const links = () => page.$$eval('#viewWrite .wr-text a', els => els.map(a => [a.textContent, a.getAttribute('href')]));
    assert.deepEqual(await links(), [['Partie 1', 'https://exemple.fr/article']]);
    await page.click('#viewWrite .wr-text a');
    await page.click('#wrTop [data-tool="insert"]');
    await page.click('.wr-pop [data-tool="link"]');
    assert.equal(await page.inputValue('#wrLinkQ'), 'https://exemple.fr/article');
    await page.fill('#wrLinkQ', 'javascript:alert(1)');
    await page.keyboard.press('Enter');
    assert.match(await page.textContent('.wr-link-e'), /n'est pas un lien web/);
    await page.click('.wr-link button:has-text("Retirer")');
    assert.deepEqual(await links(), []);
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('wr-text')), true);

    // 5. Coller depuis Word : listes, numéros et notes de bas de page restent ce qu'ils étaient ; les commentaires restent dehors
    await edChapter(page, 'Méthodologie');
    const item = (level, mark, t, list) => `<p class=MsoListParagraph style='mso-list:l${list} level${level} lfo1'><![if !supportLists]><span><span style='mso-list:Ignore'>${mark}<span>&nbsp;&nbsp; </span></span></span><![endif]>${t}<o:p></o:p></p>`;
    await edPaste(page, `<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word"><body>
<p class=MsoNormal>Une phrase<a style='mso-footnote-id:ftn1' href="#_ftn1" name="_ftnref1"><span class=MsoFootnoteReference>[1]</span></a> commentée<span class=MsoCommentReference><a href="#_msocom_1">[DP1]</a></span>.</p>
${item(1, '·', 'premier', 0)}${item(2, 'o', 'dedans', 0)}${item(1, '·', 'second', 0)}${item(1, '3.', 'trois', 1)}${item(1, '4.', 'quatre', 1)}
<div style='mso-element:footnote-list'><div style='mso-element:footnote' id=ftn1><p class=MsoFootnoteText><a href="#_ftnref1" name="_ftn1"><span class=MsoFootnoteReference>[1]</span></a> Voir <i>L'Enquête</i>, p. 12.</p></div></div>
<div style='mso-element:comment-list'><p class=MsoCommentText>À revoir</p></div></body></html>`);
    const shape = await page.evaluate(() => { const f = n => (n.type === 'text' ? n.text : `${({ paragraph: 'p', bullet_list: 'ul', ordered_list: 'ol' + ((n.attrs || {}).order || ''), list_item: 'li', footnote: 'note' })[n.type] || n.type}(${(n.content || []).map(f).join('')})`); return document.querySelector('#viewWrite .wr-text').pmViewDesc.node.toJSON().content.map(f); });
    assert.deepEqual(shape.slice(0, 3), ['p(Une phrasenote(Voir L\'Enquête, p. 12.) commentée.)', 'ul(li(p(premier)ul(li(p(dedans))))li(p(second)))', 'ol3(li(p(trois))li(p(quatre)))']);

    // 6. Tab met le paragraphe en retrait, sans quitter le texte ; Échap puis Tab, si
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('En retrait.');
    await page.keyboard.press('Home');
    const ind = () => page.evaluate(() => { const n = document.querySelector('#wrEditor .ProseMirror').pmViewDesc.node; let last = 0; n.forEach(b => { if (b.textContent === 'En retrait.') last = b.attrs.ind; }); return last; });
    await page.keyboard.press('Tab');
    assert.equal(await ind(), 1);
    await page.keyboard.press('Backspace');
    assert.equal(await ind(), 0, 'retour arrière au début du paragraphe enlève le retrait');
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('wr-text')), true);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('wr-text')), false);

    // 7. Mode concentration : la ligne qu'on écrit reste vers le milieu de l'écran
    await edChapter(page, 'Introduction');
    await edMenu(page, 'Mode concentration');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Au calme.');
    c = await caret();
    const tall = page.viewportSize().height;
    assert.ok(c.bottom < tall * 0.62, `la ligne est à ${Math.round(c.bottom)} px sur ${tall}`);
    await page.keyboard.press('Escape');
    assert.equal(await page.isVisible('#wrTop'), true);
    assert.deepEqual(page._dialogs, []);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ---------- éditeur : le suivi dans tous ses cas ---------- */
  await test('Éditeur : chapitre qui a déjà des pages (ajouter, remplacer, ne pas compter), sous-parties, pages notées à la main', async () => {
    const uid = 'u_ed4';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.chapters[1].subsections[0].writtenPages = 5;       // « Contexte » : cinq pages déjà notées
    plan.chapters.push({ id: 'c4', title: 'Conclusion', expanded: true, targetPages: 10, writtenPages: 3, subsections: [] });
    plan.writer = { store: 'device', dev: '', on: true, typo: true, layout: {}, own: {} };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'pages@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);

    // 1. « Méthodologie » a 12 pages au plan : rien n'est compté tant qu'on n'a pas répondu
    await edChapter(page, 'Méthodologie');
    await page.click('#viewWrite .wr-text');
    for (let i = 0; i < 4; i++) { await page.keyboard.insertText(SENT.repeat(4)); await page.keyboard.press('Enter'); }
    await edSave(page);
    await page.waitForSelector('#wrBanner:not(.hidden)');
    // Chaque réponse dit ce qu'elle donne, la plus probable en premier : une page écrite face à douze déjà comptées, elle s'ajoute
    assert.match((await page.textContent('#wrBanner')).replace(/\u00A0/g, ' '), /Ce chapitre compte déjà 12 p\. dans votre plan\. Le texte écrit ici \(1,\d p\.\) s'y ajoute-t-il \?/);
    assert.deepEqual(await page.$$eval('#wrBanner button', els => els.map(e => [e.textContent.replace(/\u00A0/g, ' ').replace(/1[13]?,\d/g, 'N'), e.classList.contains('btn-primary')])),
      [['Oui, l\'ajouter : N p. en tout', true], ['Non, ce texte est tout le chapitre : N p.', false], ['Ne pas le compter', false]]);
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([pagesIn(d, 'c3'), dayOf(d), d.writer.own.c3], [12, 0, undefined]);
    assert.equal((await page.textContent('#wrToday')).replace(/\u00A0/g, ' ').trim().startsWith('Aujourd\'hui : 0 '), true, 'rien ne s\'affiche comme compté');
    // « L'ajouter » : les 12 pages restent, le texte s'y ajoute, et ce qui vient d'être écrit ici entre au journal
    await page.click('#wrBanner button:has-text("ajouter")');
    await toastSeen(page, /s'ajoute maintenant à vos pages/);
    await flush(page);
    d = await docOf(page, uid);
    const t3 = Math.round((pagesIn(d, 'c3') - 12) * 10) / 10;
    assert.ok(t3 >= 1 && t3 <= 1.4, `texte de Méthodologie : ${t3} p.`);
    assert.deepEqual([d.writer.own.c3, d.writer.off.c3], [true, 12]);
    near(dayOf(d), t3, 0.06, 'journal après « ajouter »');
    assert.equal(await page.isVisible('#wrBanner'), false);
    // On continue : le plan et le journal avancent du même pas
    await typeAtEnd(page, SENT.repeat(6));
    await edSave(page);
    await flush(page);
    let d2 = await docOf(page, uid);
    const more = pagesIn(d2, 'c3') - pagesIn(d, 'c3');
    assert.ok(more >= 0.3, `le chapitre a grandi de ${more} p.`);
    near(dayOf(d2) - dayOf(d), more, 0.11, 'journal et plan avancent ensemble');
    // Sur « Ma thèse », une page ajoutée à la main sur ce chapitre s'ajoute au texte : le passage suivant du suivi ne l'efface pas
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#viewThese:not(.hidden)');
    await page.click('#ch-c3 .pg-btn.plus');
    await flush(page);
    let d3 = await docOf(page, uid);
    assert.equal(d3.writer.off.c3, 13);
    near(pagesIn(d3, 'c3'), pagesIn(d2, 'c3') + 1, 0.01, 'une page de plus au plan');
    near(dayOf(d3), dayOf(d2) + 1, 0.01, 'une page de plus au journal');
    await openEditor(page);
    await edReady(page);
    await typeAtEnd(page, ' ' + SENT.repeat(6));
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.writer.off.c3, 13, 'la page notée à la main est toujours là');
    assert.ok(pagesIn(d, 'c3') > pagesIn(d3, 'c3') + 0.2, `le texte continue de s'ajouter : ${pagesIn(d, 'c3')} p.`);

    // 2. « Revue de la littérature » : deux sous-parties, 5 pages déjà notées sur la première. Le texte s'ouvre sur leurs titres
    await edChapter(page, 'Revue de la littérature');
    assert.deepEqual(await page.$$eval('#viewWrite .wr-text h2', els => els.map(e => e.textContent)), ['Contexte', 'Débats']);
    const before = dayOf(await docOf(page, uid));
    await page.click('#viewWrite .wr-text h2:has-text("Contexte")');
    await page.keyboard.press('End');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.insertText(SENT.repeat(8));
    await page.keyboard.press('Control+End');
    await page.keyboard.insertText(SENT.repeat(16));
    await edSave(page);
    await page.waitForSelector('#wrBanner:not(.hidden)');
    assert.match((await page.textContent('#wrBanner')).replace(/\u00A0/g, ' '), /Ce chapitre compte déjà 5 p\. dans votre plan/);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-bandeau-pages.png') });
    // « Ce texte est tout le chapitre » : les pages du plan viennent du texte, partagées entre les sous-parties d'après leurs titres
    await page.click('#wrBanner button:has-text("tout le chapitre")');
    await toastSeen(page, /compté d'après le texte écrit ici/);
    await flush(page);
    d = await docOf(page, uid);
    const [s1, s2] = [pagesIn(d, 's1'), pagesIn(d, 's2')];
    assert.ok(s1 >= 0.5 && s1 <= 1 && s2 >= 1 && s2 <= 1.5, `Contexte ${s1} p., Débats ${s2} p.`);
    assert.deepEqual([d.writer.own.c2, d.writer.off.s1 || 0, d.writer.off.s2 || 0], [true, 0, 0]);
    near(dayOf(d), before, 0.001, 'un texte qui remplace des pages déjà comptées n\'entre pas au journal');
    // Ce qui s'écrit ensuite sous « Débats » va à « Débats », et au journal
    await typeAtEnd(page, ' ' + SENT.repeat(8));
    await edSave(page);
    await flush(page);
    d2 = await docOf(page, uid);
    assert.equal(pagesIn(d2, 's1'), s1);
    assert.ok(pagesIn(d2, 's2') > s2 + 0.3, `Débats : ${pagesIn(d2, 's2')} p.`);
    near(dayOf(d2) - before, pagesIn(d2, 's2') - s2, 0.11, 'journal du jour pour « Débats »');
    // Une page ajoutée à la main puis retirée ne laisse aucune trace, même après un rechargement
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#viewThese:not(.hidden)');
    await page.evaluate(() => { window.stepPages('s2', 1); window.stepPages('s2', -1); });
    await flush(page);
    await page.reload();
    await openEditor(page);
    await edReady(page);
    await edChapter(page, 'Revue de la littérature');
    await typeAtEnd(page, ' Fin.');
    await edSave(page);
    await flush(page);
    d2 = await docOf(page, uid);
    near(pagesIn(d2, 's2') + pagesIn(d2, 's1'), (await edRec(page, uid, 'c2')).w / 330, 0.35, 'le plan ne garde pas la page retirée');

    // 3. « Conclusion » (3 pages) : « Ne pas le compter », et plus rien ne bouge pour ce chapitre
    await edChapter(page, 'Conclusion');
    await typeAtEnd(page, SENT.repeat(8));
    await edSave(page);
    await page.waitForSelector('#wrBanner:not(.hidden)');
    await page.click('#wrBanner button:has-text("Ne pas le compter")');
    await toastSeen(page, /Ce texte n'est pas compté/);
    await typeAtEnd(page, ' ' + SENT.repeat(8));
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([pagesIn(d, 'c4'), d.writer.own.c4], [3, false]);
    near(dayOf(d), dayOf(d2), 0.001, 'un texte non compté ne touche pas au journal');
    assert.equal(await page.isVisible('#wrBanner'), false);

    // 4. Un chapitre compté d'après son seul texte ne descend pas sous ce texte quand on retire une page à la main
    await edChapter(page, 'Introduction');
    await typeAtEnd(page, SENT.repeat(8));
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    const intro = pagesIn(d, 'c1');
    assert.ok(intro >= 0.5 && d.writer.own.c1 === true, `Introduction : ${intro} p.`);
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#viewThese:not(.hidden)');
    assert.equal(await page.inputValue('#win-c1'), String(intro).replace('.', ','));
    await page.click('#ch-c1 .pg-btn:not(.plus)');
    await toastSeen(page, /p\. (vient|viennent) de votre texte\s: pour en retirer, coupez dans l'éditeur\. Pour changer l'objectif, touchez le nombre souligné/);
    await flush(page);
    d2 = await docOf(page, uid);
    assert.equal(pagesIn(d2, 'c1'), intro);
    near(dayOf(d2), dayOf(d), 0.001, 'rien n\'est retiré du journal');
    // La page de titre et le plan parlent en dixièmes de page, à la française
    assert.match(await page.textContent('#sWritten'), /^\d+,\d$/);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : textes sur l\'appareil seulement, puis dans le compte, puis retirés du compte', async () => {
    const uid = 'u_ed5';
    const key = `users/${uid}/thesis/main`;
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'appareil@example.com' }, store: { [key]: ED_PLAN() } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    await page.click('#wrBanner button:has-text("Le garder ailleurs")');
    await page.waitForSelector('#wrStoreModal:not(.hidden)');
    await page.check('input[name="wrStore"][value="device"]');
    await page.screenshot({ path: path.join(SHOTS, 'editeur-stockage.png') });
    await page.click('#wrStoreModal .btn-primary');
    await edReady(page);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.insertText('Un secret de fabrication. ' + SENT.repeat(6));
    await edSave(page);
    assert.equal(await page.$eval('#wrSaved', el => el.textContent), 'Enregistré sur cet appareil');
    await flush(page);
    let d = await docOf(page, uid);
    assert.equal(d.writer.store, 'device');
    assert.match(d.writer.dev, /^[a-z0-9]{6,24}$/);
    assert.ok(pagesIn(d, 'c1') >= 0.4, 'le suivi fonctionne aussi sans rien envoyer');
    // Rien du texte n'a quitté l'appareil : ni fiche de texte dans le compte, ni un seul mot dans ce qui y a été écrit
    assert.deepEqual(await cloudTexts(page, uid), []);
    assert.equal(/secret de fabrication|ponts suspendus/.test(await page.evaluate(() => JSON.stringify([window.__fbStore.writes, window.__fbStore.all()]))), false, 'aucun mot du texte dans le compte');
    assert.equal((await edRec(page, uid, 'c1')).w, 4 + 25 * 6);

    // Passage au compte : tout ce qui est sur l'appareil y est envoyé
    await edList(page);
    await page.click('#wrLib .lib-info li:has-text("Mes textes sont gardés") button');
    await page.waitForSelector('#wrStoreModal:not(.hidden)');
    assert.equal(await page.$eval('input[name="wrStore"]:checked', el => el.value), 'device');
    await page.check('input[name="wrStore"][value="account"]');
    await page.click('#wrStoreModal .btn-primary');
    await toastSeen(page, /maintenant gardés dans votre compte/);
    await page.waitForFunction(u => !!window.__fbStore.get(`users/${u}/texts/c1`), uid);
    const t = await page.evaluate(u => window.__fbStore.get(`users/${u}/texts/c1`), uid);
    assert.equal(t.w, 4 + 25 * 6);
    assert.match(await cloudBody(page, uid, 'c1'), /secret de fabrication/);
    await flush(page);
    assert.equal((await docOf(page, uid)).writer.store, 'account');
    assert.match(await page.textContent('#wrLib .lib-info'), /gardés dans mon compte/);

    // Retour à l'appareil seul : on propose de retirer les textes du compte (accepté ici)
    const asked = page._dialogs.length;
    await edList(page);
    await page.click('#wrLib .lib-info li:has-text("Mes textes sont gardés") button');
    await page.waitForSelector('#wrStoreModal:not(.hidden)');
    await page.check('input[name="wrStore"][value="device"]');
    await page.click('#wrStoreModal .btn-primary');
    await toastSeen(page, /retirés de votre compte/);
    assert.match(page._dialogs.slice(asked).join(' '), /Retirer aussi vos textes de votre compte/);
    assert.deepEqual(await cloudTexts(page, uid), []);
    // Le texte, lui, est toujours là, et revient après rechargement
    assert.match(await page.textContent('#wrLib .lib-info'), /gardés sur cet appareil seulement/);
    await edOpen(page);
    assert.match(await edText(page), /Un secret de fabrication\./);
    await flush(page);
    await page.reload();
    await openEditor(page);
    await edReady(page);
    assert.match(await edText(page), /Un secret de fabrication\./);
    assert.equal(await page.$eval('#wrStoreModal', el => el.classList.contains('hidden')), true);
    assert.deepEqual(await cloudTexts(page, uid), []);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : un autre appareil écrit dans le même chapitre (mise à jour reçue, conflit gardé dans l\'historique)', async () => {
    const uid = 'u_ed6';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: {} };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'deux@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.insertText('Écrit sur l\'ordinateur. ' + SENT.repeat(4));
    await edSave(page);
    await page.waitForFunction(u => !!window.__fbStore.get(`users/${u}/texts/c1`), uid);
    await page.waitForFunction(() => document.getElementById('wrSaved').textContent === 'Enregistré dans votre compte');
    await flush(page);
    const d0 = await docOf(page, uid);
    const cloud = () => page.evaluate(u => window.__fbStore.get(`users/${u}/texts/c1`), uid);
    const para = text => ({ type: 'paragraph', attrs: { align: null }, content: [{ type: 'text', text }] });
    const fromOther = async (extra, { rev, at }) => {
      const mine = await cloud();
      const doc = JSON.parse(await cloudBody(page, uid, 'c1'));
      doc.content.push(para(extra));
      const body = JSON.stringify(doc);
      await page.evaluate(([u, body, w, rev, at]) => window.__fbStore.remoteSet(`users/${u}/texts/c1`, { v: 1, body, w, c: body.length, at, rev, dev: 'autreappareil', title: 'Introduction', vers: [] }, false),
        [uid, body, mine.w + extra.trim().split(/\s+/).length, rev === undefined ? mine.rev + 1 : rev, at === undefined ? Date.now() : at]);
    };

    // 1. L'autre appareil envoie une suite : elle arrive ici sans rien demander
    await fromOther('Écrit sur le téléphone. ' + SENT.repeat(8), {});
    await toastSeen(page, /Texte mis à jour depuis un autre appareil\./);
    assert.match(await edText(page), /Écrit sur l'ordinateur\.[\s\S]*Écrit sur le téléphone\./);
    assert.equal((await page.textContent('.toast-container, body')).includes('gardé dans l\'historique'), false, 'pas de faux conflit : cet appareil n\'avait rien de non envoyé');
    await flush(page);
    const d1 = await docOf(page, uid);
    // Ce que l'autre appareil a écrit n'est pas compté ici : son propre journal s'en charge. Les pages du plan suivent le texte.
    near(dayOf(d1), dayOf(d0), 0.001, 'journal inchangé par le texte venu d\'ailleurs');
    assert.ok(pagesIn(d1, 'c1') > pagesIn(d0, 'c1') + 0.4, `plan : ${pagesIn(d1, 'c1')} p.`);
    // Ce qui s'écrit ensuite ici est compté à partir de là
    await typeAtEnd(page, ' ' + SENT.repeat(6));
    await edSave(page);
    await page.waitForFunction(() => document.getElementById('wrSaved').textContent === 'Enregistré dans votre compte');
    await flush(page);
    const d2 = await docOf(page, uid);
    near(dayOf(d2) - dayOf(d1), pagesIn(d2, 'c1') - pagesIn(d1, 'c1'), 0.11, 'seule la suite écrite ici entre au journal');
    assert.ok(dayOf(d2) - dayOf(d1) >= 0.3);

    // 2. Conflit : quelques mots tapés ici, pas encore envoyés, quand l'autre appareil envoie une version plus récente
    await typeAtEnd(page, ' Phrase tapée ici juste avant.');
    await page.waitForTimeout(900);                      // enregistrée sur l'appareil, pas encore partie vers le compte
    await fromOther('Suite écrite sur le téléphone.', { at: Date.now() + 60000 });
    await toastSeen(page, /Ce que vous aviez écrit ici est gardé dans l'historique/);
    const after = await edText(page);
    assert.match(after, /Suite écrite sur le téléphone\./);
    assert.doesNotMatch(after, /Phrase tapée ici juste avant/);
    // La version de cet appareil n'est pas perdue : elle est dans l'historique, et se restaure
    await edVersions(page);
    assert.match(await page.textContent('#wrVerList'), /Cet appareil, avant la mise à jour/);
    await page.click('#wrVerList .wr-ver:has-text("Cet appareil, avant la mise à jour")');
    await page.waitForSelector('#wrVerView:not(.hidden)');
    assert.match(await page.textContent('#wrVerBody'), /Phrase tapée ici juste avant\./);
    await page.click('#wrVerView .modal-actions .btn-neutral');
    // … et la copie est aussi partie dans le compte, pour l'autre appareil
    await page.waitForFunction(u => Object.keys(window.__fbStore.all()).some(k => k.startsWith(`users/${u}/texts/c1/v/`)), uid);
    const versCloud = await page.evaluate(u => Object.entries(window.__fbStore.all()).filter(([k]) => k.startsWith(`users/${u}/texts/c1/v/`)).map(([, v]) => v.n), uid);
    assert.ok(versCloud.includes('Cet appareil, avant la mise à jour'), versCloud.join(' | '));

    // 3. L'inverse : la version de l'autre appareil est plus ancienne que ce qui vient d'être tapé ici. Le texte d'ici reste.
    await typeAtEnd(page, ' Dernière phrase d\'ici.');
    await page.waitForTimeout(900);
    await fromOther('Vieille phrase du téléphone.', { at: Date.now() - 3600000 });
    await toastSeen(page, /sa version est gardée dans l'historique/);
    const kept = await edText(page);
    assert.match(kept, /Dernière phrase d'ici\./);
    assert.doesNotMatch(kept, /Vieille phrase du téléphone/);
    await edVersions(page);
    assert.match(await page.textContent('#wrVerList'), /Autre appareil/);
    await page.click('#wrVerAll .modal-actions .btn');
    // Le texte d'ici repart vers le compte, par-dessus
    await until(async () => /Dernière phrase d'ici\./.test(await cloudBody(page, uid, 'c1')), 'texte d\'ici renvoyé au compte');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : une seule source pour le suivi, le document synchronisé ou les textes écrits ici', async () => {
    const uid = 'u_ed7';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'source@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(page, 'these.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    const plan0 = written(await docOf(page, uid));
    // Le défi se fait là où l'on écrit : dans son logiciel tant que les pages viennent du document
    const place = async () => { await openAgenda(page); return page.textContent('#dfHero .df-where [aria-checked="true"]'); };
    await openAgenda(page);
    await page.click('#dfHero [data-df="ask"]');
    await page.click('#dfHero [data-df="accept"]');
    assert.equal(await place(), 'Dans mon logiciel');
    await page.click('#dfHero [data-df="where"][data-v="ailleurs"]');
    // L'éditeur s'ouvre sans rien changer au suivi : il pose la question
    await openEditor(page);
    await edReady(page);
    assert.match((await page.textContent('#wrBanner')).replace(/\u00A0/g, ' '), /Vos pages sont comptées dans votre document « these\.docx »\. Compter plutôt ce que vous écrivez ici \?/);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-source.png') });
    await page.click('#viewWrite .wr-text');
    await page.keyboard.insertText(SENT.repeat(10));
    await edSave(page);
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([d.writer.on, written(d), dayOf(d)], [null, plan0, 0], 'rien n\'est compté tant qu\'on n\'a pas choisi');
    assert.equal(await page.textContent('#wrToday'), '');
    // « Non, garder mon document »
    await page.click('#wrBanner button:has-text("garder mon document")');
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([d.writer.on, written(d), dayOf(d)], [false, plan0, 0]);
    // La question réglée, le bandeau dit une fois où va le texte
    assert.match(await page.textContent('#wrBanner'), /s'enregistre tout seul, dans votre compte/);
    await page.click('#wrBanner button:has-text("D\'accord")');
    assert.equal(await page.isVisible('#wrBanner'), false);

    // Plus tard, depuis « Mes textes » : le suivi passe aux textes écrits ici
    await edList(page);
    assert.match((await page.textContent('#wrLib .lib-info')).replace(/\s+/g, ' '), /Mes pages viennent de mon document « these\.docx »/);
    await page.click('#wrLib .lib-info li:has-text("Mes pages viennent de") button');
    assert.equal(await page.$eval('input[name="wrSrc"]:checked', el => el.value), 'doc');
    assert.match(await page.textContent('#wrSrcOpts'), /Votre document ne sera plus relu/);
    await page.check('input[name="wrSrc"][value="here"]');
    await page.click('#wrSrcModal .btn-primary');
    await toastSeen(page, /suit maintenant ce que vous écrivez ici/);
    assert.equal(await place(), 'Ici', 'le défi suit, même si l\'on avait choisi son logiciel');
    await goWrite(page);
    await edList(page);
    await edOpen(page);
    await edReady(page);
    // Ce chapitre avait déjà des pages venues du document : la question est posée, ici le texte s'y ajoute
    await page.waitForSelector('#wrBanner:not(.hidden) button:has-text("ajouter")');
    await page.click('#wrBanner button:has-text("ajouter")');
    await typeAtEnd(page, ' ' + SENT.repeat(20));
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.writer.on, true);
    const wrote = dayOf(d);
    assert.ok(wrote >= 0.9 && written(d) > plan0 + 0.9, `journal ${wrote} p., plan ${written(d)} p.`);
    // Le tableau de bord le dit, et ne propose plus la relecture du document
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#viewThese:not(.hidden)');
    assert.match(await said(page, 'tdPrimary'), /^Continuer « .+ »$/);

    // Un document synchronisé à la main redevient la source : une seule à la fois, jamais les deux
    await sendDocx(page, 'these_v2.docx', 'these.docx');
    await toastSeen(page, /Vos pages viennent de nouveau de votre document/);      // après le bilan de la synchro
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.writer.on, false);
    assert.equal(await place(), 'Dans mon logiciel');
    const after = [written(d), dayOf(d)];
    await openEditor(page);
    await edReady(page);
    await typeAtEnd(page, ' ' + SENT.repeat(20));
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([written(d), dayOf(d)], after, 'ce qui s\'écrit ici n\'est plus compté');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : mise en page et sauts de page (le plan suit, le journal non), fermeture brutale, nuit, hors ligne', async () => {
    const uid = 'u_ed8';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: {} };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'page@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    await page.click('#viewWrite .wr-text');
    for (let i = 0; i < 10; i++) { await page.keyboard.insertText(SENT.repeat(4)); await page.keyboard.press('Enter'); }
    await edSave(page);
    await flush(page);
    const d0 = await docOf(page, uid);
    const p0 = pagesIn(d0, 'c1');
    assert.ok(p0 >= 2.2 && p0 <= 3, `départ : ${p0} p.`);
    near(dayOf(d0), p0, 0.06, 'tout vient d\'être écrit');

    // 1. Mise en page resserrée : moins de pages au plan, rien ne bouge au journal
    await edMenu(page, 'Mise en page');
    await page.waitForSelector('#wrLayModal:not(.hidden)');
    await page.selectOption('#wrLayLine', '1');
    await page.selectOption('#wrLaySize', '11');
    await page.screenshot({ path: path.join(SHOTS, 'editeur-mise-en-page.png') });
    await page.click('#wrLayModal .btn-primary');
    await toastSeen(page, /Mise en page appliquée/);
    await flush(page);
    const d1 = await docOf(page, uid);
    assert.ok(pagesIn(d1, 'c1') < p0 * 0.75, `après : ${pagesIn(d1, 'c1')} p.`);
    near(dayOf(d1), dayOf(d0), 0.001, 'pas un mot n\'a été écrit');
    // La suite se compte dans la nouvelle mise en page
    await typeAtEnd(page, SENT.repeat(20));
    await edSave(page);
    await flush(page);
    const d2 = await docOf(page, uid);
    near(dayOf(d2) - dayOf(d1), pagesIn(d2, 'c1') - pagesIn(d1, 'c1'), 0.11, 'journal et plan avancent ensemble');

    // 2. Un saut de page prend de la place au plan, comme dans Word, mais ce n'est pas de l'écriture
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Control+Enter');
    await page.keyboard.insertText('Après le saut.');
    await edSave(page);
    await flush(page);
    const d3 = await docOf(page, uid);
    assert.ok(pagesIn(d3, 'c1') > Math.ceil(pagesIn(d2, 'c1')) - 0.01, `plan après le saut : ${pagesIn(d3, 'c1')} p. (avant ${pagesIn(d2, 'c1')})`);
    assert.ok(dayOf(d3) - dayOf(d2) < 0.12, `journal après le saut : +${dayOf(d3) - dayOf(d2)}`);

    // 3. Onglet fermé d'un coup : ce qui était enregistré sur l'appareil mais pas encore au journal y entre à la réouverture
    const crash = async (home = false) => {
      await page.evaluate(() => {
        window.addEventListener('pagehide', e => e.stopImmediatePropagation(), true);
        document.addEventListener('visibilitychange', e => e.stopImmediatePropagation(), true);
      });
      if (!home) { await page.reload(); return; }
      await page.goto(BASE);                              // la fois suivante, on arrive par l'accueil
      await page.waitForSelector('#tdPrimary');
    };
    await typeAtEnd(page, ' ' + SENT.repeat(20));
    await page.waitForTimeout(950);                       // enregistré sur l'appareil ; le suivi attend une pause plus longue
    assert.equal(dayOf(await docOf(page, uid)), dayOf(d3), 'le journal n\'a pas encore ces lignes');
    const words = (await edRec(page, uid, 'c1')).w;
    await crash();
    await openEditor(page);
    await edReady(page);
    assert.equal((await edRec(page, uid, 'c1')).w, words);
    await page.waitForTimeout(400);
    await flush(page);
    const d4 = await docOf(page, uid);
    near(dayOf(d4) - dayOf(d3), pagesIn(d4, 'c1') - pagesIn(d3, 'c1'), 0.11, 'repris à la réouverture');
    assert.ok(dayOf(d4) - dayOf(d3) >= 0.6, `repris : ${dayOf(d4) - dayOf(d3)} p.`);
    // Les toutes dernières frappes, quand la base de l'appareil n'a même pas eu le temps de répondre
    await typeAtEnd(page, ' Tout dernier mot avant de fermer.');
    await page.evaluate(() => { IDBObjectStore.prototype.put = () => { throw new Error('trop tard'); }; });
    await page.reload();
    await openEditor(page);
    await edReady(page);
    assert.match(await edText(page), /Tout dernier mot avant de fermer\./);
    assert.equal(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('jdb_wr_rescue_')).length), 0, 'le filet est vidé une fois repris');
    // Un chapitre laissé en plan n'attend pas qu'on le rouvre : ouvrir l'éditeur sur un autre suffit
    await edChapter(page, 'Revue de la littérature');
    await edChapter(page, 'Introduction');
    await flush(page);
    const before = await docOf(page, uid);
    await typeAtEnd(page, ' ' + SENT.repeat(12));
    await page.waitForTimeout(950);
    await crash(true);
    await goWrite(page);
    await edOpen(page, 'Revue de la littérature');
    await edReady(page);
    await page.waitForTimeout(400);
    await flush(page);
    const left = await docOf(page, uid);
    assert.ok(dayOf(left) - dayOf(before) >= 0.3, `chapitre laissé en plan : +${dayOf(left) - dayOf(before)} p.`);
    near(dayOf(left) - dayOf(before), pagesIn(left, 'c1') - pagesIn(before, 'c1'), 0.11, 'le plan aussi');
    await edChapter(page, 'Introduction');
    await flush(page);
    const d4b = await docOf(page, uid);
    near(dayOf(d4b), dayOf(left), 0.001, 'compté une seule fois');

    // 4. La nuit passe : ce qui restait dû à la veille va au journal de la veille, la suite à celui d'aujourd'hui
    const YESTERDAY = addDays(TODAY, -1);
    await typeAtEnd(page, ' ' + SENT.repeat(20));
    await page.waitForTimeout(950);
    await page.evaluate(async ([u, y]) => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('jdb-texts'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      await new Promise(res => {
        const t = db.transaction('docs', 'readwrite');
        const st = t.objectStore('docs');
        const g = st.get(`${u}:c1`);
        g.onsuccess = () => { const rec = g.result; rec.base = { ...rec.base, d: y }; st.put(rec); };
        t.oncomplete = res;
      });
      db.close();
    }, [uid, YESTERDAY]);
    await typeAtEnd(page, ' ' + SENT.repeat(10));
    await edSave(page);
    await flush(page);
    const d5 = await docOf(page, uid);
    const eve = d5.activity[YESTERDAY] || 0;
    assert.ok(eve >= 0.6 && eve <= 1, `veille : ${eve} p.`);
    const now = dayOf(d5) - dayOf(d4b);
    assert.ok(now >= 0.25 && now <= 0.55, `aujourd'hui : +${now} p.`);

    // 5. Sans réseau : tout s'écrit et se compte ici, et part au retour
    await ctx.setOffline(true);
    await typeAtEnd(page, ' Écrit dans le train.');
    await edSave(page);
    await page.waitForFunction(() => /Enregistré ici, envoi au retour du réseau/.test(document.getElementById('wrSaved').textContent));
    assert.match(JSON.stringify((await edRec(page, uid, 'c1')).doc), /Écrit dans le train\./);
    await ctx.setOffline(false);
    await page.waitForFunction(() => document.getElementById('wrSaved').textContent === 'Enregistré dans votre compte');
    assert.match(await cloudBody(page, uid, 'c1'), /Écrit dans le train\./);

    // 6. Un réseau qui se croit là mais ne répond pas (gare, café) : l'enregistrement sur l'appareil n'attend pas après lui
    await page.evaluate(() => { window.__fbHang = true; });
    await typeAtEnd(page, ' Première phrase sans réponse.');
    await page.keyboard.press('Control+s');
    await toastSeen(page, /Enregistré ici, envoi en cours/);
    await typeAtEnd(page, ' Seconde phrase sans réponse.');
    await page.waitForTimeout(950);
    assert.match(JSON.stringify((await edRec(page, uid, 'c1')).doc), /Première phrase sans réponse\..*Seconde phrase sans réponse\./);
    assert.equal((await page.textContent('#wrSaved')).trim(), 'Enregistré');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : importer un manuscrit entier, chapitres créés, renommés, retirés puis remis, deux onglets', async () => {
    const uid = 'u_ed9';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: {} };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'manuscrit@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    const titles = d => d.chapters.map(c => c.title);

    // 1. Un fichier qui contient tout : chaque chapitre trouve le sien, le début du fichier a le sien, rien ne se mélange
    const md = ['Mémoire présenté par Camille', '', 'Sous la direction de X', '', '# Introduction', '', SENT.repeat(8), '', '## Pourquoi les ponts', '', SENT.repeat(4), '',
      '# Méthodologie', '', SENT.repeat(6), '', '# Terrain et résultats', '', SENT.repeat(20), ''].join('\n');
    await edMenu(page, 'Importer un fichier');
    await page.setInputFiles('#wrImpFile', { name: 'manuscrit.md', mimeType: 'text/markdown', buffer: Buffer.from(md) });
    await page.waitForSelector('#wrImpStep2:not(.hidden)');
    const parts = () => page.$$eval('#wrImpParts li', els => els.map(e => [e.querySelector('input').checked, e.textContent.replace(/\s+/g, ' ').trim()]));
    assert.deepEqual(await parts(), [[false, 'Pages de début pas dans votre plan'], [true, 'Introduction'], [true, 'Méthodologie'], [true, 'Terrain et résultats nouveau chapitre']]);
    assert.equal(await page.isVisible('#wrImpSrcRow'), false, 'aucun document suivi : rien à changer');
    // Rien de coché : on le dit, au lieu de ne rien faire
    for (const box of await page.$$('#wrImpParts input')) await box.uncheck();
    await page.click('#wrImpModal .btn-primary');
    await toastSeen(page, /Cochez au moins un chapitre à importer/);
    for (const box of await page.$$('#wrImpParts input')) await box.check();
    await page.screenshot({ path: path.join(SHOTS, 'editeur-import.png') });
    await page.click('#wrImpModal .btn-primary');
    await toastSeen(page, /4 textes importés\. 2 chapitres ajoutés à votre plan\. Rien n'est compté comme écrit aujourd'hui\./);
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual(titles(d), ['Pages de début', 'Introduction', 'Revue de la littérature', 'Méthodologie', 'Terrain et résultats']);
    assert.equal(dayOf(d), 0, 'un import n\'est pas de l\'écriture');
    const last = d.chapters[4];
    assert.ok(last.writtenPages >= 1.2, `le chapitre créé compte ses pages : ${last.writtenPages}`);
    assert.ok(pagesIn(d, 'c1') >= 0.6, `introduction : ${pagesIn(d, 'c1')}`);
    assert.equal(pagesIn(d, 'c3'), 12, 'un chapitre déjà compté attend qu\'on décide');
    assert.equal(await page.textContent('#wrTitle'), 'Introduction', 'on revient là où on était');
    assert.match(await edText(page), /Pourquoi les ponts/);
    assert.doesNotMatch(await edText(page), /présenté par Camille/);
    await edChapter(page, 'Pages de début');
    assert.match(await edText(page), /Mémoire présenté par Camille/);

    // 2. Renommer depuis « Mes textes », en commencer un nouveau, écrire dedans
    await edList(page);
    const renameTerrain = async () => {
      await page.click('#wrLib .lib-row:has-text("Terrain et résultats") .wr-btn');
      await page.click('#wrTextModal:not(.hidden) button:has-text("Renommer")');
      await page.waitForSelector('#wrAskModal:not(.hidden)');
    };
    await renameTerrain();
    assert.equal(await page.inputValue('#wrAskV'), 'Terrain et résultats');
    await page.keyboard.press('Escape');
    assert.deepEqual([await page.isVisible('#wrAskModal'), await page.isVisible('#wrLib')], [false, true]);
    await renameTerrain();
    await edAsk(page, 'Terrain');
    await page.waitForFunction(() => [...document.querySelectorAll('#wrLib .lib-t')].some(t => t.textContent === 'Terrain'));
    await page.click('#wrLib button:has-text("Nouveau texte")');
    await edAsk(page, 'Conclusion');
    await page.waitForFunction(() => document.getElementById('wrTitle').textContent === 'Conclusion');
    await edReady(page);
    await typeAtEnd(page, SENT.repeat(10));
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual(titles(d), ['Pages de début', 'Introduction', 'Revue de la littérature', 'Méthodologie', 'Terrain', 'Conclusion']);
    const concl = d.chapters[5];
    near(dayOf(d), concl.writtenPages, 0.11, 'seul ce qui vient d\'être écrit est au journal');

    // 3. Un chapitre retiré du plan ne perd pas son texte : il se retrouve dans la liste, et revient avec lui
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector(`#ch-${concl.id}`);
    await page.click(`#ch-${concl.id} .chapter-header .btn-more:last-child`);
    await page.click('#planModal [data-pe="delete"]');
    await page.click('#planModal [data-pe="gone"]');
    await page.click('#peDone');
    await flush(page);
    assert.equal((await docOf(page, uid)).chapters.length, 5);
    await goWrite(page);
    await page.waitForSelector('#wrLib:not(.hidden) .lib-s');
    assert.match(await page.textContent('#wrLib .lib-s + .lib-list'), /Conclusion.*2\d\d mots/);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-orphelin.png') });
    await page.click('#wrLib button:has-text("Remettre au plan")');
    await toastSeen(page, /de nouveau dans votre plan/);
    assert.equal(await page.textContent('#wrTitle'), 'Conclusion');
    assert.match(await edText(page), /La construction des ponts suspendus/);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal(d.chapters[5].id, concl.id);
    near(d.chapters[5].writtenPages, concl.writtenPages, 0.06, 'ses pages reviennent avec lui');

    // 4. Deux onglets sur le même chapitre : un seul écrit, l'autre le dit et prend la suite quand on veut
    await edReady(page);
    const [tab] = await Promise.all([ctx.waitForEvent('page'), page.evaluate(() => { window.open(location.href.split('#')[0]); })]);
    tab._errors = [];
    tab.on('pageerror', e => tab._errors.push(String(e)));
    tab.on('dialog', x => x.accept());
    await goWrite(tab);
    await edOpen(tab, 'Conclusion');
    await tab.waitForSelector('#wrBanner:not(.hidden)');
    assert.match(await tab.textContent('#wrBanner'), /ouvert dans un autre onglet/);
    assert.equal(await tab.$eval('#wrTools', el => el.inert), true, 'la barre d\'outils ne répond pas non plus au clavier');
    assert.equal(await tab.getAttribute('#viewWrite .wr-text', 'contenteditable'), 'false');
    await typeAtEnd(page, ' Écrit dans le premier onglet.');
    await edSave(page);
    await page.close();
    await tab.click('#wrBanner button:has-text("Réessayer")');
    await edReady(tab);
    assert.match(await edText(tab), /Écrit dans le premier onglet\./);
    assert.equal(await tab.isVisible('#wrBanner'), false);
    assert.deepEqual([page._errors, tab._errors], [[], []]);
    await ctx.close();
  });

  await test('Éditeur : importer ici le document déjà suivi, sans question, sans pages en double, sans objectif gonflé', async () => {
    const uid = 'u_ed14';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'double@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(page, 'these.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await page.click('#docxApply');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    const plan0 = await docOf(page, uid);
    const pages0 = written(plan0);
    const titles = d => d.chapters.map(c => c.title);

    // « Mes textes » ne dit pas que rien n'existe : ces chapitres sont dans le document
    await goWrite(page);
    await edList(page);
    assert.match(await page.textContent('#wrLib .lib-list'), /pages dans votre document/);
    await page.click('#wrLib button:has-text("Importer")');
    await page.setInputFiles('#wrImpFile', { name: 'these.docx', mimeType: DOCX, buffer: fs.readFileSync(FIX('these.docx')) });
    await page.waitForSelector('#wrImpStep2:not(.hidden)');
    // La page de titre et la bibliographie ne sont pas au plan : laissées de côté, sauf si on les coche
    const parts = await page.$$eval('#wrImpParts li', els => els.map(e => [e.querySelector('input').checked, e.textContent.replace(/\s+/g, ' ').trim()]));
    assert.deepEqual(parts.filter(p => p[0]).length, plan0.chapters.length, JSON.stringify(parts));
    assert.ok(parts.filter(p => !p[0]).every(p => /(Pages de début|Bibliographie|Ma thèse de test) pas dans votre plan/.test(p[1])), JSON.stringify(parts));
    assert.equal(await page.isChecked('#wrImpSrc'), true);
    assert.match(await page.textContent('#wrImpSrcRow'), /Compter mes pages d'après ces textes.*Votre document « these\.docx » ne sera plus relu/s);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-import-suivi.png') });
    await page.click('#wrImpModal .btn-primary');
    await toastSeen(page, new RegExp(`${plan0.chapters.length} textes importés\\. Rien n'est compté`));
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([titles(d), target(d), dayOf(d)], [titles(plan0), target(plan0), 0], 'même plan, même objectif, rien au journal');
    assert.equal(d.writer.on, true, 'le suivi vient maintenant des textes');
    assert.ok(Math.abs(written(d) - pages0) <= pages0 * 0.25, `${written(d)} p. au lieu de ${pages0} : les pages ne s'additionnent pas`);
    // Aucune question à l'ouverture d'un chapitre importé : on écrit, et cela compte
    await edOpen(page, plan0.chapters[2].title);
    await edReady(page);
    assert.equal(await page.isVisible('#wrBanner button:has-text("tout le chapitre")'), false);
    const before = written(d);
    await typeAtEnd(page, ' ' + SENT.repeat(12));
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    assert.ok(dayOf(d) >= 0.5 && dayOf(d) <= 1.2, `écrit aujourd'hui : ${dayOf(d)}`);
    near(written(d) - before, dayOf(d), 0.15, 'le plan et le journal avancent du même pas');
    // Le même fichier donné une seconde fois retrouve chaque chapitre : ni chapitre ni page en plus
    const again = written(d);
    await edList(page);
    await page.click('#wrLib button:has-text("Importer")');
    await page.setInputFiles('#wrImpFile', { name: 'these.docx', mimeType: DOCX, buffer: fs.readFileSync(FIX('these.docx')) });
    await page.waitForSelector('#wrImpStep2:not(.hidden)');
    assert.equal(await page.isVisible('#wrImpSrcRow'), false);
    await page.click('#wrImpModal .btn-primary');
    await toastSeen(page, /textes importés\. Rien n'est compté/);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([titles(d), target(d)], [titles(plan0), target(plan0)]);
    assert.ok(written(d) <= again + 0.05, `${written(d)} p. après un second import, ${again} avant`);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : un passage effacé se retrouve, « Écrire » rouvre le dernier texte écrit, la question du plan est en vue', async () => {
    const uid = 'u_ed15';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    plan.writer = { store: 'device', dev: '', on: true, typo: true, layout: {}, own: {} };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'efface@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    const versions = async () => { await edVersions(page); const out = await page.$$eval('#wrVerList .wr-ver', els => els.map(e => e.textContent.replace(/\s+/g, ' ').trim())); return out; };

    // 1. Trois paragraphes, puis celui du milieu disparaît d'un coup, sans « Enregistrer » ni attendre dix minutes
    await page.click('#viewWrite .wr-text');
    await page.keyboard.insertText(`Premier paragraphe. ${SENT.repeat(2)}`);
    await page.keyboard.press('Enter');
    await page.keyboard.insertText(`Le paragraphe du milieu, celui qu'on regrettera. ${SENT.repeat(3)}`);
    await page.keyboard.press('Enter');
    await page.keyboard.insertText('Dernier paragraphe.');
    await flush(page);
    await page.waitForTimeout(1200);                     // l'enregistrement automatique
    await page.evaluate(() => {
      const p = document.querySelectorAll('#viewWrite .wr-text p')[1];
      const r = document.createRange(); r.selectNodeContents(p);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await page.waitForTimeout(150);
    await page.keyboard.press('Delete');
    await flush(page);
    await page.waitForTimeout(1200);
    assert.doesNotMatch(await edText(page), /qu'on regrettera/);
    let list = await versions();
    assert.ok(list.some(t => /Avant un passage retiré/.test(t)), JSON.stringify(list));
    await page.click('#wrVerList .wr-ver:has-text("Avant un passage retiré")');
    await page.waitForSelector('#wrVerView:not(.hidden)');
    assert.match(await page.textContent('#wrVerBody'), /qu'on regrettera/);
    await page.click('#wrVerView button:has-text("Restaurer cette version")');
    await page.waitForFunction(() => /qu'on regrettera/.test(document.querySelector('#viewWrite .wr-text').textContent));
    if (await page.isVisible('#wrVerModal')) await page.keyboard.press('Escape');
    const kept = (await versions()).filter(t => /Avant un passage retiré/.test(t)).length;
    await page.keyboard.press('Escape');

    // 2. Effacé mot à mot : c'est l'écart entre deux enregistrements qui le dit
    await typeAtEnd(page, '');
    await page.keyboard.press('Control+End');
    for (let i = 0; i < 40; i++) await page.keyboard.press('Control+Backspace');
    await flush(page);
    await page.waitForTimeout(1200);
    list = await versions();
    assert.ok(list.filter(t => /Avant un passage retiré/.test(t)).length >= kept, JSON.stringify(list));
    await page.click('#wrVerList .wr-ver >> nth=0');
    await page.waitForSelector('#wrVerView:not(.hidden)');
    await page.keyboard.press('Escape');
    if (await page.isVisible('#wrVerModal')) await page.keyboard.press('Escape');
    // Un mot retiré ne remplit pas l'historique
    const n = (await versions()).length;
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+End');
    await page.keyboard.press('Control+Backspace');
    await flush(page);
    await page.waitForTimeout(1200);
    assert.equal((await versions()).length, n);
    await page.keyboard.press('Escape');

    // 3. Un chapitre vide ouvert par curiosité ne prend pas la place du texte où l'on a écrit
    await edChapter(page, 'Méthodologie');
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#viewThese:not(.hidden)');
    await page.reload();
    await page.waitForSelector('#tdPrimary');
    assert.equal(await said(page, 'tdPrimary'), 'Continuer « Introduction »', 'le texte que l\'on écrit, par son nom');
    await page.click('#tdPrimary');
    await page.waitForFunction(() => document.getElementById('wrTitle') && document.getElementById('wrTitle').textContent === 'Introduction');

    // 4. L'ordre du plan a changé avec la version d'avant, sans que le texte suive : on revient sur la question, pas dessous
    await edReady(page);
    await edChapter(page, 'Revue de la littérature');
    await typeAtEnd(page, SENT.repeat(90));
    await edSave(page);
    await page.click('#wrBanner button:has-text("tout le chapitre")').catch(() => {});
    await flush(page);
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#ss-s2');
    await page.evaluate(k => {
      const d = window.__fbStore.get(k);
      const chapters = d.chapters.map(c => (c.subsections.length > 1 ? { ...c, moved: true, subsections: [...c.subsections].reverse() } : c));
      window.__fbStore.remoteSet(k, { ...d, chapters, updatedAt: new Date(Date.now() + 1000).toISOString(), clientId: 'autre-appareil' }, false);
    }, key);
    await page.reload();
    await page.waitForSelector('#tdPrimary');
    await page.click('#tdPrimary');
    await page.waitForSelector('#wrBanner:not(.hidden) >> text=Vous avez changé l\'ordre de votre plan');
    await edReady(page);
    const asked = await page.$eval('#wrBanner', el => { const b = el.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom), innerHeight]; });
    assert.ok(asked[0] >= 0 && asked[1] <= asked[2], `la question est à l'écran : ${asked}`);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : sauvegarde et restauration, deux comptes sur le même navigateur, suppression du compte', async () => {
    const uid = 'u_ed10';
    const other = 'u_ed11';
    const plan = () => { const p = ED_PLAN(); p.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: {} }; return p; };
    const { ctx, page } = await newPage(browser, {
      user: { uid, email: 'garde@example.com' },
      store: { [`users/${uid}/thesis/main`]: plan(), [`users/${other}/thesis/main`]: plan() },
    });
    await page.goto(BASE);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    await typeAtEnd(page, 'Texte de la première personne. ' + SENT.repeat(10));
    await edSave(page);
    await flush(page);

    // 1. La sauvegarde contient les textes ; la restaurer les remet, et ce qu'elle remplace reste dans l'historique
    const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.exportData())]);
    const file = path.join(TMP, 'sauvegarde-textes.json');
    await dl.saveAs(file);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    assert.match(JSON.stringify(saved.texts.c1.doc), /Texte de la première personne\./);
    assert.match(dl.suggestedFilename(), /^sauvegarde-journal-de-bord-\d{4}-\d\d-\d\d\.json$/);
    await toastSeen(page, /Elle ne se lit qu'ici/);
    await page.click('.toast >> text=Mes textes en Word');
    await page.waitForSelector('#wrExpModal:not(.hidden)');
    assert.equal(await page.isChecked('input[name="wrExpScope"][value="all"]'), true);
    await page.waitForFunction(() => /^Sans texte ici, « .+ » (et « .+ »|et \d+ autres parties) n'y seront pas\.$/.test(document.getElementById('wrExpMiss').textContent));
    await page.screenshot({ path: path.join(SHOTS, 'editeur-exporter.png') });
    await page.keyboard.press('Escape');
    await typeAtEnd(page, ' Phrase écrite après la sauvegarde.');
    await flush(page);                // enregistrée toute seule, sans passer par le bouton
    const beforeRestore = dayOf(await docOf(page, uid));
    await page.setInputFiles('#importInputMobile', file);
    await toastSeen(page, /1 texte de l'éditeur restauré avec la sauvegarde/);
    await edReady(page);
    assert.doesNotMatch(await edText(page), /Phrase écrite après la sauvegarde/);
    assert.match(await edText(page), /Texte de la première personne\./);
    await flush(page);
    const restored = await docOf(page, uid);
    assert.ok(dayOf(restored) <= beforeRestore + 0.001, 'restaurer n\'est pas écrire');
    await edVersions(page);
    await page.click('#wrVerList .wr-ver:has-text("Avant un import")');
    await page.waitForSelector('#wrVerView:not(.hidden)');
    assert.match(await page.textContent('#wrVerBody'), /Phrase écrite après la sauvegarde/);
    await page.click('#wrVerView .modal-actions .btn-neutral');

    // 2. Une autre personne se connecte sur le même navigateur : même plan, même numéro de chapitre, mais aucun texte en vue
    // (la copie de cet appareil reste, sauf demande)
    await page.evaluate(() => window.signOutUser());
    await page.waitForSelector('#outModal:not(.hidden)');
    await page.click('#outModal >> text=Me déconnecter');
    await page.waitForSelector('#authScreen:not(.hidden)');
    assert.equal(await page.evaluate(() => localStorage.getItem('__fbcleared')), null);
    await page.evaluate(u => window.__fbAuth.signIn({ uid: u, email: 'autre@example.com', displayName: '' }), other);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    assert.equal(await page.textContent('#wrTitle'), 'Introduction');
    assert.doesNotMatch(await edText(page), /première personne/);
    await typeAtEnd(page, 'Texte de la seconde personne.');
    await edSave(page);
    await flush(page);
    assert.deepEqual([(await cloudTexts(page, uid)).includes(`users/${uid}/texts/c1`), (await cloudTexts(page, other)).includes(`users/${other}/texts/c1`)], [true, true]);

    // 3. Supprimer ce compte efface ses textes partout, et rien d'autre
    page._promptAnswer = 'SUPPRIMER';
    await page.evaluate(() => window.deleteAccount());
    await page.waitForSelector('#authScreen:not(.hidden)');
    assert.deepEqual(await cloudTexts(page, other), [], 'plus rien dans le compte');
    assert.equal(await page.evaluate(() => location.hash), '', 'l\'adresse ne garde pas l\'endroit où l\'on était');
    assert.equal(await edRec(page, other, 'c1'), null, 'ni sur l\'appareil');
    assert.ok((await cloudTexts(page, uid)).length >= 1, 'les textes de l\'autre personne restent');
    assert.match(JSON.stringify((await edRec(page, uid, 'c1')).doc), /première personne/);

    // 4. La première personne revient : tout est là
    await page.evaluate(u => window.__fbAuth.signIn({ uid: u, email: 'garde@example.com', displayName: '' }), uid);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    assert.match(await edText(page), /Texte de la première personne\./);

    // 5. Ordinateur partagé : partir en effaçant la copie. Sans réponse du serveur, rien n'est effacé
    const leave = async () => {
      await page.evaluate(() => window.signOutUser());
      await page.waitForSelector('#outModal:not(.hidden)');
      await page.check('#outClean');
      await page.click('#outModal >> text=Me déconnecter');
    };
    await typeAtEnd(page, 'Écrit à la bibliothèque.');
    await page.evaluate(() => { window.__fbHang = true; });
    await leave();
    await toastSeen(page, /Rien n'est effacé et vous restez connecté·e/, 15000);
    assert.equal(await page.isVisible('#appScreen'), true);
    assert.match(JSON.stringify((await edRec(page, uid, 'c1')).doc), /Écrit à la bibliothèque/);
    await page.evaluate(() => { window.__fbHang = false; });
    await typeAtEnd(page, 'Puis le réseau revient.');
    await leave();
    await page.waitForSelector('#authScreen:not(.hidden)');
    await page.waitForFunction(() => localStorage.getItem('__fbcleared') === '1' && !window.__fbClosed);
    assert.equal(await edRec(page, uid, 'c1'), null, 'plus de copie du texte sur l\'appareil');
    assert.deepEqual(await page.evaluate(u => Object.keys(localStorage).filter(k => k.startsWith('jdb_') && k.includes(u)), uid), []);
    assert.match(await cloudBody(page, uid, 'c1'), /Écrit à la bibliothèque\.[\s\S]*Puis le réseau revient\./);
    // De retour ailleurs : le texte revient du compte
    await page.evaluate(u => window.__fbAuth.signIn({ uid: u, email: 'garde@example.com', displayName: '' }), uid);
    await page.waitForSelector('#tdPrimary');
    await openEditor(page);
    await edReady(page);
    assert.match(await edText(page), /Puis le réseau revient\./);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : de vraies feuilles A4 (grand écran, fenêtre étroite, téléphone), aucune ligne entre deux pages', async () => {
    const uid = 'u_ed13';
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: 'ordinateur1', on: true, typo: true, layout: {}, own: { c1: true } };
    const para = (...content) => ({ type: 'paragraph', content: content.map(c => (typeof c === 'string' ? { type: 'text', text: c } : c)) });
    const row = (type, ...cells) => ({ type: 'table_row', content: cells.map(c => ({ type, content: [para(c)] })) });
    const body = { type: 'doc', content: [
      { type: 'heading', attrs: { level: 1 }, content: [{ type: 'text', text: 'Le terrain' }] },
      para(SENT.repeat(6), { type: 'footnote', content: [{ type: 'text', text: 'Carnet n° 2.' }] }),
      ...Array.from({ length: 6 }, () => para(SENT.repeat(5))),
      { type: 'table', content: [row('table_header', 'Commune', 'Entretiens'), ...Array.from({ length: 60 }, (_, i) => row('table_cell', `Commune ${i + 1}`, String(i)))] },
      para('Après le tableau. ' + SENT.repeat(3)), { type: 'page_break' }, { type: 'page_break' },
      para('Après deux sauts.'), ...Array.from({ length: 45 }, () => ({ type: 'paragraph' })), para('La toute fin.'),
    ] };
    const store = { [`users/${uid}/thesis/main`]: plan, [`users/${uid}/texts/c1`]: { v: 1, body: JSON.stringify(body), w: 900, c: 5000, at: Date.now() - 864e5, rev: 2, dev: 'autre', title: 'Introduction', vers: [] } };
    const { ctx, page } = await newPage(browser, { viewport: { width: 1440, height: 900 }, user: { uid, email: 'feuilles@example.com' }, store });
    await page.goto(BASE);
    await goWrite(page);
    await edOpen(page, 'Introduction');
    await edReady(page);
    await page.waitForSelector('.wr-leaf');
    const shown = async () => { await page.waitForTimeout(250); return edSheets(page); };
    // 1. À sa taille réelle sur un ordinateur : autant de feuilles que de pages, numérotées, et chaque ligne sur l'une d'elles
    const wide = await shown();
    assert.deepEqual([wide.k, wide.sizes, wide.out], [1, ['794 × 1123'], []]);
    assert.equal(wide.nos, Array.from({ length: wide.pages }, (_, i) => i + 1).join(' '));
    assert.match(await edCount(page), new RegExp(`page \\d+ sur ${wide.pages}$`));
    // La note est au bas de la page où elle est appelée ; le tableau reprend sa ligne de titre en haut de la suivante
    const spot = await page.evaluate(() => { const n = document.querySelector('.wr-pn').getBoundingClientRect(); const l = document.querySelector('.wr-leaf').getBoundingClientRect(); return [n.bottom - l.top, l.height]; });
    assert.ok(spot[0] > spot[1] * 0.86 && spot[0] < spot[1] * 0.93, `note : ${spot}`);
    assert.match(await page.textContent('.wr-again'), /CommuneEntretiens/);
    const gapOf = () => page.evaluate(() => { const h = document.querySelector('.wr-again table').getBoundingClientRect(); const n = [...document.querySelectorAll('#wrEditor tr p')].map(p => p.getBoundingClientRect()).filter(r => r.top > h.top + 4)[0]; return n.top - h.bottom; });
    assert.ok(Math.abs(await gapOf() - 4) < 3, `première rangée à ${await gapOf()} px de la ligne de titre répétée`);
    // 2. On écrit en bas de la première page : la suite passe à la page suivante, le curseur reste sous les yeux
    await page.evaluate(() => { const v = document.querySelector('#wrEditor .ProseMirror'); const p = v.querySelectorAll('p')[1]; p.scrollIntoView({ block: 'center' }); });
    await page.click('#viewWrite .wr-text p >> nth=1');
    await page.keyboard.press('End');
    for (let i = 0; i < 14; i++) { await page.keyboard.press('Enter'); await page.keyboard.type(`Ligne ajoutée ${i + 1}.`); }
    const typed = await shown();
    assert.deepEqual(typed.out, []);
    const caret = await page.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return [r.top, innerHeight]; });
    assert.ok(caret[0] > 100 && caret[0] < caret[1] - 40, `curseur à ${caret}`);
    // Qui fait défiler juste après avoir tapé n'est pas ramené au curseur
    const kept = await page.evaluate(async () => {
      document.querySelector('#wrEditor .ProseMirror').dispatchEvent(new KeyboardEvent('keydown', { key: 'z', code: 'KeyZ', keyCode: 90, ctrlKey: true, bubbles: true, cancelable: true }));
      window.scrollTo(0, document.documentElement.scrollHeight);
      await new Promise(r => setTimeout(r, 700));
      return [scrollY, document.documentElement.scrollHeight - innerHeight];
    });
    assert.ok(kept[0] > 3000 && kept[1] - kept[0] < 60, `défilement gardé : ${kept}`);
    // 3. Un clic dans la marge, entre deux feuilles ou sous la fin : au plus près dans le texte
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const low = await page.evaluate(() => { const l = [...document.querySelectorAll('.wr-leaf')].pop().getBoundingClientRect(); return [l.left + 30, Math.min(l.bottom - 20, innerHeight - 70)]; });
    await page.mouse.click(...low);
    await page.keyboard.type(' Voilà.');
    assert.match(await edText(page), /La toute fin\. Voilà\.\s*$/);
    await edSave(page);
    // 4. Fenêtre étroite : la même page, réduite d'un bloc, où l'on écrit toujours ; les lignes ne bougent pas
    const full = await shown();
    await page.setViewportSize({ width: 900, height: 700 });
    const small = await shown();
    assert.ok(small.k > 0.7 && small.k < 1, `échelle ${small.k}`);
    assert.deepEqual([small.lines, small.out], [full.lines, []]);
    assert.equal(await page.getAttribute('#viewWrite .wr-text', 'contenteditable'), 'true');
    // 5. Téléphone : le texte coule à la largeur de l'écran, prêt à écrire, avec un repère à chaque page
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => !document.querySelector('.wr-leaf') && document.querySelectorAll('.wr-mark').length >= 3);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.ok(await page.isVisible('#wrTop .wr-tools'));
    assert.ok(await page.$eval('#viewWrite .wr-text p', p => parseFloat(getComputedStyle(p).fontSize)) >= 16, 'lisible sans agrandir');
    // Les vraies feuilles sont à un geste : la page entière tient dans la largeur, avec les mêmes lignes ; on la touche pour écrire là
    await edMenu(page, 'Voir les pages A4');
    await page.waitForSelector('#wr.paged .wr-leaf');
    const phone = await shown();
    assert.ok(phone.k > 0.4 && phone.k < 0.5, `échelle ${phone.k}`);
    assert.deepEqual([phone.lines, phone.out], [full.lines, []]);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
    assert.equal(await page.isVisible('#wrTop .wr-tools'), false);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.click('#viewWrite .wr-text h2');
    await edReady(page);
    await page.keyboard.type('ici ');
    assert.match(await page.textContent('#viewWrite .wr-text h2'), /ici /, 'on écrit là où l\'on a touché');
    assert.ok(await page.isVisible('#wrTop .wr-tools'));
    assert.equal(await page.$$eval('.wr-leaf', l => l.length), 0);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : au téléphone, texte resté sur un autre appareil, texte illisible ici', async () => {
    const uid = 'u_ed12';
    const key = `users/${uid}/thesis/main`;
    const plan = ED_PLAN();
    // Les textes sont gardés sur l'ordinateur seulement ; l'introduction y compte 9,4 pages
    plan.chapters[0].writtenPages = 9.4;
    plan.writer = { store: 'device', dev: 'ordinateur1', on: true, typo: true, layout: {}, own: { c1: true } };
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, user: { uid, email: 'tel@example.com' }, store: { [key]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
    await page.click('.tabbar [data-view="write"], nav [data-view="write"]:visible');
    await edOpen(page);
    await edReady(page);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.ok(await overflow() <= 0, `débordement : ${await overflow()} px`);
    // Ce texte n'est pas ici : ses pages ne sont pas remises à zéro à la première frappe, la question est posée
    assert.match((await page.textContent('#wrBanner')).replace(/\s+/g, ' '), /Vos textes sont gardés sur un autre appareil/);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.insertText(SENT.repeat(6));
    await edSave(page);
    await page.waitForSelector('#wrBanner button:has-text("ajouter")');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([pagesIn(d, 'c1'), dayOf(d)], [9.4, 0]);
    await page.screenshot({ path: path.join(SHOTS, 'editeur-telephone.png') });
    await page.click('#wrBanner button:has-text("ajouter")');
    await flush(page);
    d = await docOf(page, uid);
    assert.ok(pagesIn(d, 'c1') >= 9.7 && pagesIn(d, 'c1') <= 10.1, `plan : ${pagesIn(d, 'c1')} p.`);
    near(dayOf(d), pagesIn(d, 'c1') - 9.4, 0.11, 'ce qui vient d\'être écrit entre au journal');
    assert.ok(await overflow() <= 0, `débordement : ${await overflow()} px`);
    // Un tableau au téléphone : il défile sur le côté plutôt que de couper les mots, et aucune ligne ne commence par une espace
    const kept = await edText(page);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.press('Control+End');
    await edPaste(page, '<table><tr><th>Commune</th><th>Personnes rencontrées</th><th>Entretiens</th><th>Jours sur place</th></tr><tr><td>Longwy</td><td>Navetteurs, familles installées</td><td>18</td><td>12</td></tr><tr><td>Villerupt</td><td>Navetteurs, commerçants</td><td>14</td><td>9</td></tr></table>', '');
    await page.waitForSelector('#viewWrite .wr-text .wr-table');
    const cut = await page.evaluate(() => {
      const out = [], r = document.createRange();
      const w = document.createTreeWalker(document.querySelector('#viewWrite .wr-table'), NodeFilter.SHOW_TEXT);
      while (w.nextNode()) for (const m of w.currentNode.data.matchAll(/\S+/g)) {
        r.setStart(w.currentNode, m.index); r.setEnd(w.currentNode, m.index + m[0].length);
        const box = r.getClientRects()[0], line = r.startContainer.parentElement.closest('p').getBoundingClientRect();
        if (new Set([...r.getClientRects()].map(x => Math.round(x.top))).size > 1) out.push('coupé : ' + m[0]);
        else if (box.left - line.left > 1 && box.left - line.left < 7) out.push('décalé : ' + m[0]);
      }
      return out;
    });
    assert.deepEqual(cut, []);
    assert.ok(await overflow() <= 0, `débordement : ${await overflow()} px`);
    await page.waitForTimeout(560);
    await page.click('#wrTop [data-tool="undo"]');
    assert.equal(await edText(page), kept);

    // Les fenêtres tiennent dans l'écran
    for (const [label, id] of [['Mise en page', '#wrLayModal'], ['Exporter', '#wrExpModal'], ['Importer un fichier', '#wrImpModal'], ['Versions enregistrées', '#wrVerModal']]) {
      await edMenu(page, label);
      await page.waitForSelector(`${id}:not(.hidden)`);
      const box = await page.$eval(`${id} .modal`, el => { const r = el.getBoundingClientRect(); return [r.left, r.right, r.height]; });
      assert.ok(box[0] >= 0 && box[1] <= 390 && box[2] <= 844, `${label} : ${box}`);
      await page.evaluate(sel => document.querySelector(sel).classList.add('hidden'), id);
    }

    // Un texte du compte que cette version du site ne sait pas lire : on ne l'ouvre pas, et surtout on n'écrit pas par-dessus
    await page.evaluate(([u, k]) => {
      const cur = window.__fbStore.get(k);
      window.__fbStore.set(k, { ...cur, writer: { ...cur.writer, store: 'account' } });
      window.__fbStore.set(`users/${u}/texts/c3`, { v: 99, body: '{"nouveau":"format"}', w: 5000, c: 30000, at: 1, rev: 7, dev: 'autre', title: 'Méthodologie', vers: [] });
    }, [uid, key]);
    await page.reload();
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
    // Rechargée, la page rouvre le texte où l'on était, prêt à écrire ; la page A4, tout entière à l'écran, est à un geste
    await edReady(page);
    await edMenu(page, 'Voir les pages A4');
    await page.waitForSelector('#wr.small.paged .wr-leaf');
    assert.equal(await page.getAttribute('#viewWrite .wr-text', 'contenteditable'), 'false');
    assert.ok(await overflow() <= 0, `débordement : ${await overflow()} px`);
    await page.click('#wrFlip');
    await edReady(page);
    await edList(page);
    await edOpen(page, 'Méthodologie');
    await page.waitForSelector('#wrBanner:not(.hidden) >> text=ne peut pas être lu ici');
    assert.equal(await page.getAttribute('#viewWrite .wr-text', 'contenteditable'), 'false');
    await page.waitForTimeout(600);
    assert.equal((await page.evaluate(u => window.__fbStore.get(`users/${u}/texts/c3`), uid)).rev, 7, 'le texte du compte n\'a pas bougé');
    // « Réessayer » : sans changement, rien ne bouge ; dès que le texte se lit, il s'ouvre et l'on peut écrire
    await page.click('#wrBanner >> text=Réessayer');
    await page.waitForTimeout(500);
    assert.match(await page.textContent('#wrBanner'), /ne peut pas être lu ici/);
    await page.evaluate(u => window.__fbStore.set(`users/${u}/texts/c3`, { v: 1, body: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Le texte se lit de nouveau.' }] }] }), w: 6, c: 27, at: Date.now(), rev: 8, dev: 'autre', title: 'Méthodologie', vers: [] }), uid);
    if (await page.isVisible('#wrBanner >> text=Réessayer')) await page.click('#wrBanner >> text=Réessayer').catch(() => {});
    await page.waitForFunction(() => /se lit de nouveau/.test(document.querySelector('#viewWrite .wr-text').textContent));
    await edReady(page);
    assert.equal(await page.isVisible('#wrBanner >> text=ne peut pas être lu ici'), false);
    await edList(page);
    await edOpen(page, 'Introduction');
    await page.waitForFunction(() => document.getElementById('wrTitle').textContent === 'Introduction');
    assert.match(await edText(page), /La construction des ponts suspendus/);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  for (const tel of [false, true]) await test(`Quatre endroits (${tel ? 'téléphone' : 'ordinateur'}) : du plan aux textes, « Retour », « Suivant », page rechargée`, async () => {
    const uid = tel ? 'u_lieux2' : 'u_lieux';
    const plan = Object.assign(ED_PLAN(), { writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true, c3: true } } });
    const line = x => JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: x }] }] });
    const store = { [`users/${uid}/thesis/main`]: plan };
    for (const [id, title, said, ago] of [['c1', 'Introduction', 'Le terrain commence en gare de Metz.', 1], ['c3', 'Méthodologie', 'La méthode reprend trois hypothèses.', 2]]) {
      store[`users/${uid}/texts/${id}`] = { v: 1, body: line(said), w: 7, c: said.length, at: Date.now() - ago * 864e5, rev: 2, dev: 'autre', title, vers: [] };
    }
    const { ctx, page } = await newPage(browser, { ...(tel ? { viewport: { width: 390, height: 844 }, touch: true } : { viewport: { width: 1440, height: 900 } }), user: { uid, email: `${uid}@example.com` }, store });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const hash = () => page.evaluate(() => location.hash);
    const reads = re => page.waitForFunction(([src]) => { const t = document.querySelector('#wr:not(.hidden) .wr-text'); return !!t && t.offsetParent !== null && new RegExp(src).test(t.textContent); }, [re.source]);
    const tab = v => page.click(tel ? `.tabbar [data-view="${v}"]` : `.side-views [data-view="${v}"]`);
    const active = () => page.$$eval(tel ? '.tabbar [aria-current="page"]' : '.side-views [aria-current="page"]', els => els.map(e => e.dataset.view));
    // Les mêmes endroits, dans le même ordre, sur les deux écrans (la promo n'est pas ouverte ici)
    assert.deepEqual(await page.$$eval(tel ? '.tabbar > *' : '.side-views > *', els => els.filter(e => e.offsetParent).map(e => e.textContent.trim())), tel ? ['Ma thèse', 'Écrire', 'Agenda', 'Menu'] : ['Ma thèse', 'Écrire', 'Agenda']);
    assert.deepEqual([await hash(), await active()], ['', ['these']]);

    // 1. Le crayon d'un chapitre ouvre son texte ; « Retour » ramène au plan, « Suivant » au texte
    await page.waitForSelector('#ch-c3 .btn-text');
    await page.click('#ch-c3 .btn-text');
    await reads(/trois hypothèses/);
    assert.deepEqual([await hash(), await active()], ['#texte', ['write']]);
    await page.goBack();
    await page.waitForSelector('#viewThese:not(.hidden) .chapter-card');
    assert.equal(await hash(), '');
    await page.goForward();
    await reads(/trois hypothèses/);
    await page.goBack();
    await page.waitForSelector('#viewThese:not(.hidden) .chapter-card');

    // 2. Depuis le menu d'un chapitre, puis l'onglet : « Mes textes », et retour au texte
    await page.click('#ch-c1 .btn-more:not(.btn-text)');
    await page.waitForSelector('#planModal:not(.hidden)');
    await page.click('#planModal [data-pe="text"]');
    await reads(/gare de Metz/);
    assert.equal(await page.isVisible('#planModal'), false);
    // Au téléphone, le texte prend tout l'écran : la flèche du haut ramène à « Mes textes », où les onglets sont de nouveau là
    if (tel) assert.equal(await page.isVisible('.tabbar'), false);
    const toList = () => (tel ? page.click('#wrTop .wr-back') : tab('write'));
    await toList();
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row');
    assert.deepEqual([await hash(), await page.textContent('#wrLib h1')], ['#ecrire', 'Mes textes']);
    await page.goBack();
    await reads(/gare de Metz/);

    // 3. Une fenêtre ouverte : « Retour » la ferme, et l'on reste où l'on était
    if (tel) { await toList(); await page.waitForSelector('#wrLib:not(.hidden) .lib-row'); }
    await tab('agenda');
    await page.waitForSelector('#viewAgenda:not(.hidden) .ag-cell');
    assert.deepEqual([await hash(), await active()], ['#agenda', ['agenda']]);
    if (tel) assert.ok(await page.isVisible('.topbar'), 'un texte ouvert masque l\'en-tête du site ; les autres pages le retrouvent');
    await page.click('#agTools [data-ag="export"]');
    await page.waitForSelector('#calendarModal:not(.hidden)');
    await page.goBack();
    await page.waitForSelector('#calendarModal', { state: 'hidden' });
    assert.deepEqual([await hash(), await page.isVisible('#viewAgenda')], ['#agenda', true]);
    await page.goBack();
    if (tel) { await page.waitForSelector('#wrLib:not(.hidden) .lib-row'); await page.goBack(); }
    await reads(/gare de Metz/);

    // 4. Rechargée, la page rouvre le texte où l'on était ; une adresse inconnue ouvre l'accueil
    await page.reload();
    await reads(/gare de Metz/);
    assert.equal(await hash(), '#texte');
    await page.goto(BASE + '#nulle-part');
    await page.reload();
    await page.waitForSelector('#viewThese:not(.hidden) .chapter-card');
    assert.deepEqual(await active(), ['these']);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  // Le défi du jour : une durée, un chrono, et la journée est réussie. Un mercredi matin.
  const DF_DAY = '2026-12-16';
  const dfPlan = (more = {}) => Object.assign(ED_PLAN(), { version: 2, trackedSince: '2026-11-20', deadline: '2027-09-30', writingDays: [1, 2, 3, 4, 5], sessionTime: '09:00', sessionMinutes: 60 }, more);
  const dfText = { v: 1, body: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Le terrain commence en gare de Metz.' }] }] }), w: 7, c: 36, at: Date.parse('2026-12-15T18:00:00+01:00'), rev: 1, dev: 'autre', title: 'Introduction', vers: [] };
  const dfOpen = async (browser, uid, { plan = dfPlan(), tel = false, at = `${DF_DAY}T09:00:00+01:00`, store = {}, config = null } = {}) => {
    const o = await newPage(browser, { ...(tel ? { viewport: { width: 390, height: 844 }, touch: true } : { viewport: { width: 1440, height: 900 } }), user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: plan, ...store }, config });
    const { page } = o;
    await page.clock.install({ time: new Date(at) });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const flat = t => t.replace(/[\s\u00A0\u202F]+/g, ' ').trim();
    return { ...o,
      text: async sel => flat(await page.innerText(sel)),
      wait: t => page.clock.fastForward(t),                                        // le temps passe d'un coup, comme quand on ne regarde pas
      saved: async () => { await page.clock.runFor(1200); return docOf(page, uid); },
      says: async () => (await toasts(page)).join('|'),
      clear: () => page.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove())),
    };
  };
  const flatLabel = t => t.replace(/[\s\u00A0\u202F]+/g, ' ').trim();
  // « La page est fermée » : une adresse du site où l'application ne tourne pas
  const dfTotal = l => { let n = 0; for (let i = 0; i < l.length; i += 2) n += l[i + 1] - l[i]; return n; };
  const dfNear = (n, want, what, slack = 20) => assert.ok(Math.abs(n - want) <= slack, `${what} : ${n} au lieu de ${want}`);

  await test('Sauvegarde d\'avant la 6.4 reprise : marge, jours et séances se déduisent du fichier, pas des réglages du jour', async () => {
    const uid = 'u_reprise';
    const { ctx, page } = await dfOpen(browser, uid, { plan: dfPlan({ marginDays: 10, marginSet: true, daysFrom: ['', '', '2026-12-14'], sessionsOn: false }) });
    // Le fichier de la 6.3 : trois semaines de marge par défaut, ses jours, une séance à 14 h, aucun des nouveaux repères
    const old = dfPlan({ marginDays: 21, writingDays: [2, 4], sessionTime: '14:00' });
    await page.setInputFiles('#importInputMobile', { name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) });
    await page.clock.runFor(2000);
    const d = await docOf(page, uid);
    assert.deepEqual([d.writingDays, d.marginDays, d.marginSet, d.daysFrom, d.sessionsOn], [[2, 4], null, false, [], true], 'marge automatique, jours et séance du fichier');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Un autre jour commence, page restée ouverte : le tableau de bord et le calendrier passent à la bonne date', async () => {
    const o = await dfOpen(browser, 'u_minuit', { at: `${DF_DAY}T21:30:00+01:00`, tel: true });
    const { page } = o;
    const seen = async () => [await o.text('#tdDate'), await o.text('#tdSay')];
    await page.click('#tdPrimary');
    await o.wait('00:03');
    assert.deepEqual(await seen(), ['mercredi 16 décembre', 'C\'est fait : 1 page.']);
    // Une saisie en cours à minuit n'est pas effacée ; la date change dès qu'elle est finie
    await page.click('#tdCap');
    await page.fill('#logPages', '3');
    await o.wait('10:00:00');
    assert.equal(await page.inputValue('#logPages'), '3');
    assert.equal(await o.text('#tdDate'), 'mercredi 16 décembre');
    await page.evaluate(() => closeModal('logModal'));
    await o.wait('00:03');
    assert.deepEqual(await seen(), ['jeudi 17 décembre', 'Une demi-page à écrire.']);
    // L'agenda, laissé sur « aujourd'hui », suit aussi
    await page.click('.tabbar [data-view="agenda"]');
    await page.click('.ag-cell[data-v="2026-12-17"]');
    assert.match(await o.text('#agDay'), /^Aujourd'hui/);
    await o.wait('24:00:00');
    await o.wait('00:03');
    assert.match(await o.text('#agDay'), /^Aujourd'hui/);
    assert.equal(await page.getAttribute('.ag-cell.sel', 'data-v'), '2026-12-18');
    const d = await o.saved();
    assert.deepEqual(d.activity, { '2026-12-16': 1 }, 'la page reste au jour où elle a été écrite');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('« Quoi de neuf » lu sur un autre appareil : l\'onglet resté ouvert ne l\'efface pas en enregistrant', async () => {
    const uid = 'u_annonce', key = `users/${uid}/thesis/main`;
    const { ctx, page } = await dfOpen(browser, uid, { plan: dfPlan({ news: '11' }) });
    await page.evaluate(([k, n]) => window.__fbStore.remoteSet(k, { news: n }), [key, NEWS]);
    await page.clock.runFor(500);
    await page.click('#tdPrimary');
    await page.clock.runFor(2000);
    const d = await docOf(page, uid);
    assert.equal(d.news, NEWS);
    assert.ok(Object.values(d.activity || {}).some(v => v > 0), 'la page a bien été enregistrée');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Chrono rangé après coup : ce qui a été fait ailleurs reste, et la veille n\'est pas comptée', async () => {
    const nine = Date.parse(`${DF_DAY}T09:00:00+01:00`);
    const daily = { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: true, won: [] };
    const chrono = { day: DF_DAY, at: nine, off: 0, goal: 3600, where: 'ailleurs', work: 0, rest: 0, dev: 'autre' };
    // Ce qu'un autre appareil a changé depuis : un titre, des pages, un rendez-vous
    const later = p => Object.assign(p, { updatedAt: '2026-12-16T09:40:00.000Z', clientId: 'telephone',
      chapters: p.chapters.map((c, i) => (i ? c : { ...c, title: 'Introduction revue au téléphone' })), dates: [{ d: '2026-12-18', t: '', n: 'Point avec la directrice' }] });
    const before = () => dfPlan({ daily: clone(daily), chrono: { ...chrono }, updatedAt: '2026-12-16T08:00:00.000Z', clientId: 'ordinateur' });
    const after = later(before());
    const kept = (d, what) => assert.deepEqual([d.chapters[0].title, (d.dates || []).map(x => x.n)], ['Introduction revue au téléphone', ['Point avec la directrice']], what);
    const chapterWrites = page => page.evaluate(() => window.__fbStore.writes.filter(w => w.data && w.data.chapters).length);

    // 1. Page rouverte à 11 h : l'appareil montre d'abord sa copie du matin, le serveur répond après
    let uid = 'u_dfrange';
    let o = await dfOpen(browser, uid, { plan: after, at: `${DF_DAY}T11:00:00+01:00`, config: { cacheFirst: true, serverDelay: 1500, stale: { [`users/${uid}/thesis/main`]: before() } } });
    let { page } = o;
    assert.equal(await chapterWrites(page), 0, 'rien n\'est écrit d\'après la copie de l\'appareil');
    await page.waitForFunction(u => (window.__fbStore.get(`users/${u}/thesis/main`).daily.won || []).length === 1, uid);
    let d = await o.saved();
    kept(d, 'rouvert : le travail fait ailleurs reste');
    assert.equal(d.chrono || null, null);
    dfNear(dfTotal(d.time[DF_DAY]), 3600, 'le temps noté');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // 2. Page restée ouverte pendant une veille : le serveur a avancé sans qu'on le sache
    uid = 'u_dfveille';
    o = await dfOpen(browser, uid, { plan: before(), at: `${DF_DAY}T09:10:00+01:00` });
    ({ page } = o);
    await page.evaluate(([k, doc]) => { const s = JSON.parse(localStorage.getItem('__fbstore')); s[k] = doc; localStorage.setItem('__fbstore', JSON.stringify(s)); }, [`users/${uid}/thesis/main`, after]);
    await o.wait('02:00:00');
    await page.waitForFunction(u => (window.__fbStore.get(`users/${u}/thesis/main`).daily.won || []).length === 1, uid);
    d = await o.saved();
    kept(d, 'sorti de veille : le travail fait ailleurs reste');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // 3. Lancé sur le téléphone, repris ici dans l'éditeur, puis l'ordinateur s'endort : dix minutes, pas une heure
    uid = 'u_dfdort';
    const here = { ...daily, where: 'ici' };
    o = await dfOpen(browser, uid, { plan: dfPlan({ daily: here, chrono: { ...chrono, at: 0, off: nine, where: 'ici', dev: 'telephone' }, writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }), store: { [`users/${uid}/texts/c1`]: dfText } });
    ({ page } = o);
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=Reprendre');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await page.clock.runFor('10:00');                 // le temps passe seconde après seconde : la page est bien là
    d = await o.saved();
    assert.notEqual(d.chrono.dev, 'telephone', 'le chrono repris appartient à cet appareil');
    await o.wait('02:00:00');
    await page.waitForFunction(u => (window.__fbStore.get(`users/${u}/thesis/main`).chrono || {}).at === 0, uid);
    assert.match(await o.says(), /Chrono en pause depuis 9 h 1[01]/);
    d = await o.saved();
    dfNear(dfTotal(d.time[DF_DAY]), 600, 'la veille n\'est pas comptée', 90);
    assert.deepEqual(d.daily.won, []);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Données : « Quoi de neuf » refermé avant la réponse du serveur ne réécrit pas le journal', async () => {
    const uid = 'u_neuf_lent', key = `users/${uid}/thesis/main`;
    const before = Object.assign(ED_PLAN(), { version: 2, updatedAt: '2026-12-01T08:00:00.000Z', clientId: 'ordinateur' });
    const after = Object.assign(ED_PLAN(), { version: 2, updatedAt: '2026-12-02T08:00:00.000Z', clientId: 'telephone', documentTitle: 'Titre définitif' });
    after.chapters[0] = { ...after.chapters[0], writtenPages: 14 };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'lent@example.com' }, store: { [key]: after }, seenNews: false,
      config: { cacheFirst: true, serverDelay: 3000, stale: { [key]: before } } });
    await page.goto(BASE);
    await page.waitForSelector('#whatsNewModal:not(.hidden)');
    await page.keyboard.press('Escape');
    await page.waitForFunction(k => window.__fbStore.get(k).news, key);
    // Rien de la copie qui date ne part. Une fois la réponse arrivée (machine chargée), un palier peut s'enregistrer : avec les bons chiffres.
    assert.equal(await page.evaluate(() => window.__fbStore.writes.filter(w => w.data && w.data.chapters && w.data.chapters[0].writtenPages !== 14).length), 0, 'seul le repère de l\'annonce est parti');
    await page.waitForFunction(() => document.getElementById('document-title').value === 'Titre définitif');
    const d = await docOf(page, uid);
    assert.deepEqual([d.documentTitle, d.chapters[0].writtenPages, d.news], ['Titre définitif', 14, NEWS]);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Agenda : sans séances annoncées, une séance posée à 9 h reste, et s\'enlève sans rien changer d\'autre', async () => {
    const uid = 'u_seance9';
    const day = '2026-12-16';                                        // un mercredi, jour d'écriture
    const plan = Object.assign(ED_PLAN(), { version: 2, workType: 'these', writingDays: [1, 2, 3, 4, 5], trackedSince: '2026-12-01' });
    const { ctx, page } = await newPage(browser, { user: { uid, email: 's9@example.com' }, store: { [`users/${uid}/thesis/main`]: plan } });
    await page.clock.install({ time: new Date('2026-12-14T09:00:00+01:00') });      // à 9 h, l'heure proposée est celle par défaut
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    await openAgenda(page, day);
    await page.click('#agDay [data-ag="session-on"]');
    await page.clock.runFor(1500);
    let d = await docOf(page, uid);
    assert.deepEqual([d.sessions, d.sessionsOn], [[{ d: day, t: '09:00', m: 90 }], false]);
    assert.doesNotMatch(await page.textContent('#agDay'), /Pas de séance/);
    await page.click('#agDay >> text=Retirer la séance');              // ses réglages sont déjà ouverts
    await page.clock.runFor(1500);
    d = await docOf(page, uid);
    assert.deepEqual([d.sessions, d.pauses || []], [[], []], 'ce jour reste un jour d\'écriture');
    assert.ok((await toasts(page)).some(t => /^Séance retirée\.(\s*Annuler)?$/.test(t.trim())), 'le message ne parle pas de la série');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Tableau de bord : une heure au chrono sans page de plus se voit dans la semaine', async () => {
    const uid = 'u_chronosem';
    const nine = 9 * 3600;                                          // le temps est rangé en secondes depuis minuit
    const plan = Object.assign(ED_PLAN(), { version: 2, workType: 'these', writingDays: [1, 2, 3, 4, 5], trackedSince: '2026-12-01',
      time: { '2026-12-15': [nine, nine + 3600] }, activity: { '2026-12-11': 2 } });
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'cs@example.com' }, store: { [`users/${uid}/thesis/main`]: plan } });
    await page.clock.install({ time: new Date('2026-12-16T10:00:00+01:00') });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    const day = await page.$eval('#weekDays .wk-day:nth-child(2)', b => [b.getAttribute('aria-label'), b.querySelector('.wk-c').className, !!b.querySelector('use[href="#i-pencil"]')]);
    assert.match(day[0], /mardi 15\sdécembre.*1\s*h d'écriture/i);
    assert.deepEqual([/\bl1\b/.test(day[1]), /miss/.test(day[1]), day[2]], [true, false, true], day[1]);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Chrono rangé à l\'ouverture : ce qui attendait encore d\'être envoyé n\'est pas perdu, ni ce qu\'on note pendant la relecture', async () => {
    const nine = Date.parse(`${DF_DAY}T09:00:00+01:00`);
    const daily = { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: false, won: [] };
    const chrono = { day: DF_DAY, at: nine - 3 * 3600 * 1000, off: 0, goal: 3600, where: 'ailleurs', work: 0, rest: 0, dev: 'autre' };
    const sent = dfPlan({ daily, chrono, updatedAt: '2026-12-16T05:00:00.000Z', clientId: 'hier' });
    // Hors ligne, quatre pages ont été notées puis la page fermée : l'appareil les a, le serveur pas encore
    const here = JSON.parse(JSON.stringify(sent));
    here.chapters[0].writtenPages += 4;
    here.activity = { [DF_DAY]: 4 };
    Object.assign(here, { updatedAt: '2026-12-16T06:30:00.000Z', clientId: 'hors-ligne' });
    for (const [uid, config] of [['u_dfattente', { held: { 'users/u_dfattente/thesis/main': sent } }], ['u_dfvol', { txDelay: 3000 }]]) {
      const held = uid === 'u_dfattente';
      const { ctx, page, saved } = await dfOpen(browser, uid, { plan: held ? here : sent, config });
      const pagesOf = d => d.chapters.reduce((n, c) => n + (c.subsections && c.subsections.length ? c.subsections.reduce((m, x) => m + x.writtenPages, 0) : c.writtenPages), 0);
      const before = pagesOf(await docOf(page, uid));
      if (held) {
        await page.clock.runFor('00:12');                                   // la relecture attend l'envoi
        assert.equal((await docOf(page, uid)).chrono.at, chrono.at, 'rien n\'est rangé tant que le serveur n\'a pas tout reçu');
        await page.evaluate(() => { window.__fbConfig.held = null; });
      } else {
        // « +1 page » pendant que la relecture est en route : le serveur n'avait pas encore la page quand on l'a interrogé
        await page.evaluate(([u, d]) => { window.__fbConfig.held = { [`users/${u}/thesis/main`]: d }; }, [uid, sent]);
        await page.click('#tdPrimary');
        await page.clock.runFor('00:04');
        await page.evaluate(() => { window.__fbConfig.held = null; });
      }
      await page.clock.runFor('00:20');
      const d = await saved();
      assert.equal(d.chrono || null, null, 'le chrono est rangé');
      assert.ok(d.daily.won.includes(DF_DAY));
      assert.equal(pagesOf(d), held ? before : before + 1, held ? 'les quatre pages restent' : 'la page notée pendant la relecture reste');
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Chrono dans l\'éditeur : mise en veille sans réseau, il se met en pause, et la suite compte', async () => {
    const uid = 'u_dfveille';
    const daily = { on: true, since: '2026-12-10', where: 'ici', work: 0, rest: 0, sound: false, won: [] };
    const { ctx, page, text, saved, says } = await dfOpen(browser, uid, { plan: dfPlan({ daily, writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }), store: { [`users/${uid}/texts/c1`]: dfText } });
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=Lancer le chrono');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await page.clock.runFor('10:00');
    await saved();
    await page.evaluate(() => { (window.__fbConfig ||= {}).offline = true; window.__fbStore.writes.length = 0; });
    await page.clock.fastForward('30:00');            // l'ordinateur s'est endormi
    await page.waitForSelector('.toast >> text=Compter ce temps');
    assert.match(await says(), /Chrono en pause depuis 9 h 1[01]/);
    await saved();
    assert.equal(await page.evaluate(u => window.__fbStore.writes.filter(w => w.path === `users/${u}/thesis/main`).length, uid), 0, 'sans avoir relu le compte, rien ne s\'écrit');
    // Le réseau revient : le compte est relu, rien n'y a bougé, la pause s'écrit
    await page.evaluate(() => { window.__fbConfig.offline = false; window.dispatchEvent(new Event('online')); });
    await page.clock.runFor('00:06');
    const d = await saved();
    assert.equal(d.chrono.at, 0);
    dfNear(dfTotal(d.time[DF_DAY]), 600, 'la veille n\'est pas comptée', 60);
    // On reprend : la suite compte
    await page.click('#wrChrono');
    await page.clock.runFor('05:00');
    assert.equal((await text('#wrChrono')).replace(/ ·$/, ''), '15 min');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Chrono : après des heures d\'absence, « Compter ce temps » compte encore', async () => {
    const uid = 'u_dfloin';
    const daily = { on: true, since: '2026-12-10', where: 'ici', work: 0, rest: 0, sound: false, won: [] };
    const { ctx, page, saved, wait, says } = await dfOpen(browser, uid, { plan: dfPlan({ daily, sessionMinutes: 120, writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }), store: { [`users/${uid}/texts/c1`]: { rev: 1, doc: JSON.stringify({ type: 'doc', content: [{ type: 'paragraph' }] }), words: 0, chars: 0, pages: 0, updatedAt: '2026-12-15T08:00:00.000Z' } } });
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=Lancer le chrono');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await page.clock.runFor('10:00');
    await wait('05:00:00');                           // cinq heures sans être là
    await page.click('.toast >> text=Compter ce temps');
    await page.clock.runFor('00:05');
    const d = await saved();
    dfNear(dfTotal(d.time[DF_DAY]), 7200, 'le temps visé est compté à la demande', 60);
    assert.ok(d.daily.won.includes(DF_DAY), 'et le défi est réussi');
    assert.equal(d.chrono || null, null);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Chrono fini mais pas encore rangé : la carte le dit, et un geste s\'arrête à l\'heure où il s\'est terminé', async () => {
    const nine = Date.parse(`${DF_DAY}T09:00:00+01:00`);
    const daily = { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: false, won: [] };
    const chrono = { day: DF_DAY, at: nine, off: 0, goal: 3600, where: 'ailleurs', work: 0, rest: 0, dev: 'autre' };
    for (const by of ['carte', 'editeur']) {
      const uid = `u_dffini${by}`;
      const { ctx, page, saved, text } = await dfOpen(browser, uid, { at: `${DF_DAY}T15:00:00+01:00`, config: { offline: true, cacheFirst: true },
        plan: dfPlan({ daily, chrono: { ...chrono }, writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }) });
      await openAgenda(page, DF_DAY);
      assert.match(await text('#dfHero'), /Temps atteint/);
      assert.equal(await page.locator('#dfHero [data-df="pause"]').count(), 0, 'plus rien à mettre en pause');
      assert.equal((await docOf(page, uid)).chrono.at, nine, 'sans réseau, rien n\'est rangé tout seul');
      if (by === 'carte') await page.click('#dfHero >> text=Noter ce temps');
      else {
        await page.click('.sidebar [data-view="write"]');
        await page.waitForSelector('#wrLib .lib-open, #wr:not(.hidden) .wr-text');
        if (await page.locator('#wrLib .lib-open').count()) await page.click('#wrLib .lib-open >> nth=0');
        await page.waitForSelector('#wr:not(.hidden) .wr-text');
        await page.click('#wrChrono');
      }
      const d = await saved();
      assert.equal(d.chrono || null, null, by);
      dfNear(dfTotal(d.time[DF_DAY]), 3600, `${by} : une heure, pas six`);
      assert.ok(d.daily.won.includes(DF_DAY), by);
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Défi du jour : raccourcir la durée pendant que le chrono tourne garde les minutes écrites', async () => {
    const daily = { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: false, won: [] };
    const { ctx, page, saved } = await dfOpen(browser, 'u_dfcourt', { plan: dfPlan({ daily }) });
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero [data-df="start"]');
    await page.clock.runFor('20:00');                 // seconde après seconde : la page est bien là
    // En plein chrono, les réglages s'ouvrent depuis « Méthodes d'écriture » → « Choisir mon heure »
    await page.evaluate(() => window.openMethods('commencer', 'moment'));
    await page.click('[data-mt="go"][data-v="moment"]');
    await page.waitForSelector('#defiModal:not(.hidden)');
    await page.click('#dfSet [data-df="dur"][data-v="15"]');
    await page.click('#defiModal .modal-actions .btn');
    await page.clock.runFor('00:02');
    const d = await saved();
    dfNear(dfTotal(d.time[DF_DAY]), 1200, 'les vingt minutes écrites restent', 40);
    assert.ok(d.daily.won.includes(DF_DAY), 'quinze minutes visées, vingt écrites : la journée est réussie');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Écrire maintenant, sans aucun défi : une durée, un compte qui part de zéro, puis « Recommencer demain »', async () => {
    const uid = 'u_dfmaintenant';
    const o = await dfOpen(browser, uid, { tel: true, plan: dfPlan({ sessionsOn: false, sessionMinutes: 90, time: { [DF_DAY]: [28800, 29400] }, activity: { '2026-12-14': 1, '2026-12-15': 1 } }) });
    const { page, text, wait, saved, says } = o;
    // 1. Le tableau de bord propose de s'y mettre ; la page est prête, un seul geste suffit
    assert.equal(await text('#tdNextTxt'), 'Écrire 30 min avec le chrono');
    await page.tap('#tdNext');
    await page.waitForSelector('#viewAgenda:not(.hidden) .df-invite');
    assert.deepEqual([await text('#dfHero .df-t'), await text('#dfHero .df-s')], ['Écrire maintenant', 'Déjà 10 min aujourd\'hui.']);
    assert.equal(await text('#dfHero .df-dur[aria-checked="true"]'), '30 min');
    const inView = await page.evaluate(() => document.querySelector('#dfHero .btn-primary').getBoundingClientRect().bottom <= document.querySelector('.tabbar').getBoundingClientRect().top);
    assert.ok(inView, '« Commencer » se voit sans faire défiler');
    await page.tap('#dfHero >> text=15 min');
    await page.tap('#dfHero >> text=Dans mon logiciel');
    await page.tap('#dfHero >> text=Commencer');
    // 2. Le compte montré part de zéro, même s'il y a déjà dix minutes au journal
    const fresh = async () => (await text('#dfHero .df-num')).replace(/^0:0[0-9]/, '0:00');       // quelques secondes ont pu passer avant qu'on lise
    assert.deepEqual([await text('#dfHero .df-t'), await fresh()], ['C\'est parti', '0:00 sur 15 min']);
    let d = await saved();
    assert.deepEqual([d.chrono.goal, d.chrono.from, d.chrono.where, d.daily.on, d.sessionsOn], [1500, 600, 'ailleurs', false, false], 'aucun engagement pris en passant');
    await wait('10:00');
    await page.tap('.tabbar [data-view="these"]');
    assert.deepEqual([await text('#chronoPill'), await text('#tdNextTxt')], ['10 min', 'Chrono en cours : 10 min sur 15 min']);
    await page.tap('#chronoPill');
    // 3. Quinze minutes, et il s'arrête : c'est noté, et l'idée de recommencer vient à ce moment-là
    await wait('06:00');
    await page.waitForSelector('#dfHero.is-won');
    assert.deepEqual([await text('#dfHero .df-t'), await text('#dfHero .df-s')], ['15 min d\'écriture', 'C\'est noté pour aujourd\'hui. Et demain ?']);
    assert.deepEqual(await page.$$eval('#dfHero .df-acts .btn', els => els.map(e => e.textContent.trim())), ['Noter mes pages', 'Recommencer demain'], 'les pages écrites ailleurs restent à noter');
    d = await saved();
    dfNear(dfTotal(d.time[DF_DAY]), 1500, 'dix minutes ce matin, quinze maintenant');
    assert.deepEqual([d.daily.on, d.daily.won, d.chrono || null], [false, [], null]);
    // 4. Encore un peu : on repart de zéro, et l'on peut s'arrêter avant la fin
    await page.tap('#dfHero >> text=Encore 15 min');
    assert.equal(await fresh(), '0:00 sur 15 min');
    await wait('05:00');
    await page.tap('#dfHero >> text=Pause');
    await page.tap('#dfHero >> text=Terminer');
    assert.equal(await text('#dfHero .df-t'), '5 min d\'écriture');
    d = await saved();
    dfNear(dfTotal(d.time[DF_DAY]), 1800, 'une demi-heure en tout', 10);
    // 5. Recommencer demain : une durée, des jours, une heure. La série part de ce qui est déjà écrit
    await page.tap('#dfHero >> text=Recommencer demain');
    assert.equal(await text('#dfHero .df-t'), 'Un temps d\'écriture par jour');
    await page.tap('#dfHero >> text=30 min');
    await page.fill('#dfHour', '08:30');
    await page.tap('#dfHero >> text=Je relève le défi');
    d = await saved();
    assert.deepEqual([d.daily.on, d.sessionsOn, d.sessionTime, d.sessionMinutes, d.daily.won], [true, true, '08:30', 30, [DF_DAY]], 'une demi-heure est déjà écrite aujourd\'hui : le premier jour est gagné');
    assert.equal(await text('#dfHero .df-t'), 'Défi réussi');
    assert.equal(await text('#dfWeek .card-sub'), '3 jours de suite');
    assert.equal((await says()).includes('undefined'), false);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Un soir manqué : le joker se propose le lendemain, d\'un geste, et rend la série', async () => {
    const uid = 'u_dfjoker';
    const five = { '2026-12-08': 1, '2026-12-09': 1, '2026-12-10': 1, '2026-12-11': 1, '2026-12-14': 1 };       // rien le mardi 15
    const o = await dfOpen(browser, uid, { tel: true, plan: dfPlan({ activity: five, daily: { on: true, since: '2026-12-08', where: 'ici', work: 0, rest: 0, sound: false, won: [] } }) });
    const { page, text, saved, says } = o;
    // 1. Sur le tableau de bord : une ligne, pas de « 0 jour »
    assert.equal(await text('#tdNextTxt'), 'Poser un joker pour hier et garder vos 5 jours de suite');
    assert.equal(await page.isVisible('#tdStreak'), false);
    await page.tap('#tdNext');
    assert.match(await says(), /Joker posé : vos 5 jours de suite sont gardés\./);
    assert.equal(await text('#tdStreak'), '5');
    assert.doesNotMatch(await text('#tdNextTxt'), /joker/i);
    let d = await saved();
    assert.deepEqual(d.journal['2026-12-15'].map(e => [e.k, e.p]), [['joker', 0]]);
    // 2. Cela s'annule, et la page « Agenda » le propose aussi
    await page.tap('.toast >> text=Annuler');
    d = await saved();
    assert.equal((d.journal['2026-12-15'] || []).length, 0);
    await openAgenda(page, DF_DAY);
    assert.equal(await text('#dfWeek .df-up'), 'Un joker pour hier, et votre série de 5 jours revient. Poser mon joker');
    await page.tap('#dfWeek >> text=Poser mon joker');
    assert.equal(await text('#dfWeek .card-sub'), '5 jours de suite');
    assert.match(await page.getAttribute('#dfWeek .df-day[data-v="2026-12-15"]', 'aria-label'), /joker|repos|off/i);
    d = await saved();
    assert.equal(d.journal['2026-12-15'].length, 1);
    // 3. Un joker par semaine : celui-là est pris, rien d'autre ne se propose
    assert.equal(await page.locator('#dfWeek [data-df="save"]').count(), 0);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Défi du jour : « Changer les jours » avant d\'avoir dit oui garde la durée touchée', async () => {
    const { ctx, page, text } = await dfOpen(browser, 'u_dfjours', { plan: dfPlan({ sessionsOn: false }) });
    await page.click('.side-views [data-view="agenda"]');
    await page.waitForSelector('#viewAgenda:not(.hidden) .df-invite');
    await page.click('#dfHero >> text=10 min');
    await page.click('#dfHero >> text=En faire un défi quotidien');
    assert.equal(await text('#dfHero .df-dur[aria-checked="true"]'), '10 min', 'la durée touchée suit');
    await page.click('#dfHero [data-df="settings"]');
    await page.waitForSelector('#defiModal:not(.hidden)');
    assert.equal(await text('#dfSet [data-df="dur"][aria-checked="true"]'), '10 min', 'les réglages s\'ouvrent sur la durée touchée');
    // Un jour de plus allège les autres : c'est dit sous les jours, et cela s'efface quand on y revient
    assert.equal(await page.locator('#dfSet .form-hint[role="status"]').count(), 0);
    await page.click('#dfSet .day-chip[title="samedi"]');
    assert.match(await text('#dfSet .form-hint[role="status"]'), /^Pour finir à temps : (une demi-page|\d+(,\d)? pages?) par jour d'écriture au lieu de \d+(,\d)?\.$/);
    await page.click('#dfSet .day-chip[title="samedi"]');
    assert.equal(await page.locator('#dfSet .form-hint[role="status"]').count(), 0);
    await page.click('#dfSet .day-chip[title="samedi"]');
    await page.click('#defiModal .modal-actions .btn');
    await page.waitForSelector('#defiModal', { state: 'hidden' });
    await page.click('#dfHero >> text=Je relève le défi');
    assert.equal(await text('#dfHero .df-t'), 'Écrire 10 min');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  for (const tel of [false, true]) await test(`Défi du jour (${tel ? 'téléphone' : 'ordinateur'}) : relevé, chrono dans l'éditeur, pause, réussi, encore un peu, la semaine et la série`, async () => {
    const uid = tel ? 'u_dftel' : 'u_df';
    const { ctx, page, text, wait, saved, says, clear } = await dfOpen(browser, uid, { tel,
      plan: dfPlan({ writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }), store: { [`users/${uid}/texts/c1`]: dfText } });
    // Au téléphone, le texte prend tout l'écran : on en sort par la flèche ; le chrono est sous le titre, et se met en pause dans son panneau
    const tab = async v => { if (tel && await page.isVisible('#wrTop .wr-back')) await page.click('#wrTop .wr-back'); await page.click(tel ? `.tabbar [data-view="${v}"]` : `.side-views [data-view="${v}"]`); };
    const clock = async () => (await text(tel ? '#wrChapC' : '#wrChrono')).replace(/^· /, '').replace(/^e(?=n pause)/, 'E');
    const hold = async () => { if (!tel) return page.click('#wrChrono'); await page.click('#wrChap'); return page.click('#wrPop .wr-item[onclick*="clock"]'); };

    // 1. Rien n'est imposé : une ligne sur le tableau de bord, une durée à choisir sur la page, et le rendez-vous quotidien pour qui le demande
    assert.equal(await text('#tdNextTxt'), 'Prochaine séance aujourd\'hui à 9 h', 'ses séances sont réglées : on les rappelle, sans pousser');
    await page.click('#tdNext');
    await page.waitForSelector('#viewAgenda:not(.hidden) .df-invite');
    assert.deepEqual([await text('#dfHero .df-t'), await text('#dfHero .btn-primary')], ['Écrire maintenant', 'Commencer']);
    assert.deepEqual(await page.$$eval('#dfHero .df-dur', els => els.map(e => e.textContent.replace(/\u00A0/g, ' '))), ['10 min', '15 min', '30 min', '45 min', '1 h', '2 h']);
    assert.equal(await text('#dfHero .df-dur[aria-checked="true"]'), '1 h', 'la durée de ses séances, si elle fait partie du choix');
    assert.equal(await page.isVisible('#dfWeek .df-days'), false, 'pas de semaine à remplir avant d\'avoir dit oui');
    // Un seul bouton en couleur à l'écran
    assert.equal(await page.locator('#viewAgenda .btn-primary:visible').count(), 1);
    await page.click('#dfHero >> text=45 min');
    await page.click('#dfHero >> text=En faire un défi quotidien');
    assert.deepEqual([await text('#dfHero .df-t'), await page.evaluate(() => document.activeElement.textContent)], ['Votre défi quotidien', 'Je relève le défi']);
    // On peut encore changer d'avis : rien n'est enregistré avant d'avoir dit oui
    await page.click('#dfHero >> text=Plus tard');
    assert.equal(await text('#dfHero .df-t'), 'Écrire maintenant');
    assert.ok(!((await saved()).daily || {}).on);
    await page.click('#dfHero >> text=En faire un défi quotidien');
    await page.click('#dfHero >> text=Je relève le défi');
    assert.equal(await text('#dfHero .df-t'), 'Écrire 45 min');
    assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Lancer le chrono', 'au clavier, on continue');
    let d = await saved();
    assert.deepEqual([d.daily.on, d.daily.since, d.sessionMinutes, d.daily.won, d.chrono || null], [true, DF_DAY, 45, [], null]);
    await tab('these');
    assert.equal(await text('#tdNextTxt'), 'Défi du jour : écrire 45 min');
    await page.click('#tdNext');

    // 2. Le chrono ouvre l'éditeur, et l'y suit ; il se met en pause et repart d'un geste
    await page.click('#dfHero >> text=Lancer le chrono');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await page.waitForFunction(() => /Metz/.test(document.querySelector('.wr-text').textContent));
    assert.ok(await page.isVisible(tel ? '#wrChapC' : '#wrChrono'));
    assert.equal(await page.isVisible('#chronoPill'), false, 'dans l\'éditeur, le chrono est avec le nombre de mots');
    await page.clock.runFor('20:01');                 // on écrit là, seconde après seconde : un saut de temps serait une mise en veille
    assert.equal(await clock(), '20 min');
    if (tel) assert.match(await text('.wr-chap-n'), /^\d+ mots · 20 min$/, 'les mots d\'abord : s\'il manque de la place, c\'est le temps qui est coupé');
    assert.match((await page.title()).replace(/\u00A0/g, ' '), /^20 min sur 45 min · /);
    await hold();
    assert.equal(await clock(), 'En pause, 20 min');
    await page.screenshot({ path: path.join(SHOTS, `63-01-editeur${tel ? '-tel' : ''}.png`) });
    await wait('05:00');
    assert.equal(await clock(), 'En pause, 20 min', 'une pause ne compte pas');
    await hold();
    await wait('01:00');
    assert.equal(await clock(), '21 min');

    // 3. Ailleurs sur le site : une pastille, et la ligne du tableau de bord
    await tab('these');
    assert.equal(await text('#chronoPill'), '21 min');
    assert.equal(await text('#tdNextTxt'), 'Chrono en cours : 21 min sur 45 min');
    const over = await page.evaluate(() => { const a = document.getElementById('chronoPill').getBoundingClientRect(); return [...document.querySelectorAll('.tabbar')].filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed').filter(e => { const b = e.getBoundingClientRect(); return b.width && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; }).map(e => e.className); });
    assert.deepEqual(over, [], 'la pastille ne couvre ni le bouton + ni la barre du bas');
    await page.click('#chronoPill');
    await page.waitForSelector('#viewAgenda:not(.hidden) .df-dial');
    assert.equal(await page.isVisible('#chronoPill'), false);
    assert.match(await text('#dfNum'), /^21:\d\d$/);
    assert.deepEqual([await text('#dfHero .df-t'), await text('#dfHero .df-acts')], ['C\'est parti', 'Pause Ouvrir mon texte']);
    await tab('these');

    // 4. Le temps y est : le chrono s'arrête tout seul, la journée est réussie
    await clear();
    await page.clock.runFor('23:00');
    await wait('02:00');                              // la fin, sans que le message ait le temps de s'effacer
    assert.match(await says(), /Défi réussi : 45 min d'écriture aujourd'hui\./);
    assert.equal(await page.isVisible('#chronoPill'), false);
    assert.equal(await text('#tdNextTxt'), 'Défi du jour réussi : 45 min d\'écriture');
    assert.equal(await page.textContent('#tdStreak'), '1', 'écrire trois quarts d\'heure, c\'est avoir travaillé');
    await page.click('.toast >> text=Voir');
    await page.waitForSelector('#dfHero.is-won');
    assert.deepEqual([await text('#dfHero .df-t'), await text('#dfHero .df-num')], ['Défi réussi', '45 min']);
    assert.equal(await page.locator('#dfWeek .card-sub').count(), 0, 'une série commence à deux jours');
    assert.match(await page.getAttribute(`#dfWeek .df-day[data-v="${DF_DAY}"]`, 'aria-label'), /^Mercredi : défi réussi$/);
    assert.equal(await text('#dfWeek .df-up'), 'Encore 2 jours pour atteindre 3 jours de suite.');
    assert.match(flatLabel(await page.getAttribute(cell(DF_DAY), 'aria-label')), /défi réussi/);
    assert.match(await text('#agDay'), /45 min d'écriture ?défi réussi/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'pas de défilement horizontal');
    await page.screenshot({ path: path.join(SHOTS, `63-02-reussi${tel ? '-tel' : ''}.png`), fullPage: true });
    d = await saved();
    assert.deepEqual([d.daily.won, d.chrono || null, d.time[DF_DAY].length], [[DF_DAY], null, 4], 'deux moments : avant et après la pause');
    dfNear(dfTotal(d.time[DF_DAY]), 2700, 'le temps noté');

    // 5. Encore un peu : quinze minutes de plus, sans refaire le défi
    await clear();
    await page.click('#dfHero >> text=Encore 15 min');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await page.clock.runFor('13:00');
    await wait('03:00');
    assert.match(await says(), /15 min d'écriture : c'est noté\./, 'ce qui vient d\'être écrit, comme le chrono l\'a compté');
    assert.equal(await clock(), tel ? '' : 'Défi réussi');
    d = await saved();
    assert.deepEqual(d.daily.won, [DF_DAY]);
    dfNear(dfTotal(d.time[DF_DAY]), 3600, 'le temps noté');

    // 6. Déconnexion : plus rien ne tourne, plus rien ne s'affiche
    assert.deepEqual(page._dialogs, []);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Défi du jour dans son logiciel : pauses régulières, page fermée, autre appareil, passé minuit, absence', async () => {
    // 1. Le chrono tourne sans la page ; une pause de 5 minutes toutes les 25
    let uid = 'u_dfail';
    let o = await dfOpen(browser, uid, { plan: dfPlan({ activity: { '2026-12-14': 2 }, daily: { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: true, won: ['2026-12-14', '2026-12-15'] }, time: { '2026-12-14': [32400, 36000], '2026-12-15': [32400, 36000] } }) });
    let { page } = o;
    await openAgenda(page, DF_DAY);
    assert.equal(await o.text('#dfHero .df-where [aria-checked="true"]'), 'Dans mon logiciel');
    assert.equal(await o.text('#dfWeek .card-sub'), '2 jours de suite');
    await page.click('#dfHero [data-df="settings"]');
    await page.waitForSelector('#defiModal:not(.hidden)');
    await page.click('#dfSet >> text=Régulières');
    assert.deepEqual([await page.inputValue('#dfSet [data-df-set="rest"]'), await page.inputValue('#dfSet [data-df-set="work"]')], ['5', '25']);
    await page.click('#defiModal .modal-actions .btn');
    await page.waitForSelector('#defiModal.hidden', { state: 'attached' });
    await page.click('#dfHero >> text=Lancer le chrono');
    assert.equal(await o.text('#dfHero .df-t'), 'C\'est parti', 'on reste sur la page : le texte est ailleurs');
    assert.match(await o.text('#dfHero .df-s'), /Cette page peut se fermer/);
    await o.wait('26:00');
    assert.equal(await o.text('#dfHero .df-t'), 'On souffle');
    assert.match(await o.text('#dfNum'), /^(4:00|3:\d\d)$/);
    assert.match(await o.text('#dfHero .df-s'), /25 min d'écriture sur 1 h/);
    await o.wait('05:00');
    assert.equal(await o.text('#dfHero .df-t'), 'C\'est parti');
    let d = await o.saved();
    assert.deepEqual([d.chrono.where, d.chrono.work, d.chrono.rest, d.chrono.goal], ['ailleurs', 25, 5, 3600]);
    // La page se ferme ; deux heures plus tard, le chrono s'est arrêté au bout du compte, pauses non comprises
    await page.goto(BASE + 'icon-192.png');
    await page.clock.fastForward('02:00:00');
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    await toastSeen(page, /Défi réussi\s: 1\sh d'écriture aujourd'hui\./);       // une fois le compte relu
    d = await o.saved();
    assert.deepEqual([d.daily.won.slice(-1), d.chrono || null, d.time[DF_DAY].length], [[DF_DAY], null, 6], 'trois moments, séparés par deux pauses');
    dfNear(dfTotal(d.time[DF_DAY]), 3600, 'le temps noté');
    dfNear(d.time[DF_DAY][5] - d.time[DF_DAY][0], 4200, 'fini une heure dix après le début', 40);
    assert.equal(await page.textContent('#tdStreak'), '3');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // 2. Lancé sur un autre appareil : on le voit ici, et on peut l'arrêter
    uid = 'u_dfdeux';
    const nine = Date.parse(`${DF_DAY}T09:00:00+01:00`);
    const daily = { on: true, since: '2026-12-10', where: 'ici', work: 0, rest: 0, sound: true, won: [] };
    o = await dfOpen(browser, uid, { at: `${DF_DAY}T09:30:00+01:00`, plan: dfPlan({ daily, chrono: { day: DF_DAY, at: nine, off: 0, goal: 3600, where: 'ici', work: 0, rest: 0, dev: 'autre' } }) });
    ({ page } = o);
    assert.equal(await o.text('#chronoPill'), '30 min');
    await page.click('#chronoPill');
    await page.click('#dfHero >> text=Pause');
    assert.equal(await o.text('#dfHero .df-t'), 'En pause');
    await page.click('#dfHero >> text=Terminer');
    assert.deepEqual([await o.text('#dfHero .df-t'), await o.text('#dfHero .df-s')], ['Encore 30 min', 'Déjà 30 min d\'écriture aujourd\'hui.'], 'la carte le dit : pas de message en plus');
    d = await o.saved();
    assert.deepEqual([d.daily.won, d.chrono || null], [[], null]);
    dfNear(dfTotal(d.time[DF_DAY]), 1800, 'le temps noté');
    assert.match(await page.getAttribute(`#dfWeek .df-day[data-v="${DF_DAY}"]`, 'aria-label').then(flatLabel), /^Mercredi : 30 min d'écriture$/);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // 3. Commencé tard : la soirée compte pour la veille, d'un seul tenant
    uid = 'u_dfnuit';
    o = await dfOpen(browser, uid, { at: `${DF_DAY}T23:40:00+01:00`, plan: dfPlan({ daily: { ...daily, where: 'ailleurs' } }) });
    ({ page } = o);
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=Lancer le chrono');
    await o.wait('30:00');
    await page.evaluate(() => window.setView('these'));
    await page.click('#chronoPill');
    assert.match(await o.text('#dfHero .df-s'), /^Cette soirée compte pour hier\./);
    await o.wait('31:00');
    d = await o.saved();
    assert.deepEqual([d.daily.won, Object.keys(d.time)], [[DF_DAY], [DF_DAY]]);
    dfNear(dfTotal(d.time[DF_DAY]), 3600, 'le temps noté');
    assert.ok(d.time[DF_DAY][1] > 86400, 'la fin est après minuit');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // 4. L'éditeur fermé sans prévenir : l'absence n'est pas comptée, sauf si on le demande
    uid = 'u_dfabs';
    o = await dfOpen(browser, uid, { plan: dfPlan({ daily, writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }), store: { [`users/${uid}/texts/c1`]: dfText } });
    ({ page } = o);
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=Lancer le chrono');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await page.clock.runFor('10:00');                 // on écrit là, seconde après seconde
    await o.saved();
    await page.goto(BASE + 'icon-192.png');
    await page.clock.fastForward('40:00');
    await page.goto(BASE + '#agenda');
    await page.waitForSelector('#dfHero .df-dial');
    await page.waitForSelector('.toast >> text=Compter ce temps');        // le compte est relu sur le serveur avant de ranger
    assert.match(await o.says(), /Chrono en pause depuis 9 h 10 : la page était fermée\./);
    assert.deepEqual([await o.text('#dfHero .df-t'), await o.text('#dfHero .df-s')], ['En pause', '10 min d\'écriture, c\'est gardé.']);
    await page.click('.toast >> text=Compter ce temps');
    assert.equal(await o.text('#dfHero .df-t'), 'C\'est parti');
    assert.match(await o.text('#dfNum'), /^50:\d\d$/);
    // Oublié en pause toute la nuit : rangé, le temps reste
    await page.click('#dfHero >> text=Pause');
    await o.saved();
    await page.goto(BASE + 'icon-192.png');
    await page.clock.fastForward('10:00:00');
    await page.goto(BASE + '#agenda');
    await page.waitForSelector('#dfHero .df-dial');
    d = await o.saved();
    assert.equal(d.chrono || null, null);
    dfNear(dfTotal(d.time[DF_DAY]), 3000, 'le temps noté', 40);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Défi du jour : écrire suffit (sans chrono), jour de repos, joker, partage à la promo, arrêter et reprendre', async () => {
    const daily = { on: true, since: '2026-12-10', where: 'ici', work: 0, rest: 0, sound: false, won: [] };
    // 1. L'éditeur ou le Google Doc suivi en direct ont déjà noté le temps : le défi est réussi sans toucher au chrono
    let uid = 'u_dfsans';
    const { store } = feedStore();
    let o = await dfOpen(browser, uid, { plan: dfPlan({ daily, sessionMinutes: 30, time: { [DF_DAY]: [28800, 30700] } }), config: { promo: true, social: true },
      store: { ...store, [`profiles/${uid}`]: { v: 2, name: 'Plume de Test', field: '', year: 0, pct: 4, week: '2026-S51', weekPages: 0, streak: 1, heat: {}, notes: [], joinedAt: '2026-12-01', updatedAt: '2026-12-16T07:00:00.000Z', kind: 'these', cg: 1 }, [`users/${uid}/social/main`]: { v: 1, cg: '2026-12-01T10:00:00.000Z', following: {}, muted: {}, seen: { t: {} } } } });
    let { page } = o;
    assert.match(await o.says(), /Défi réussi : 30 min d'écriture aujourd'hui\./);
    let d = await o.saved();
    assert.deepEqual(d.daily.won, [DF_DAY]);
    await openAgenda(page, DF_DAY);
    assert.equal(await o.text('#dfHero .df-t'), 'Défi réussi');
    assert.match(await o.text('#agLead'), /^Prochaine séance demain à 9 h\./, 'celle d\'aujourd\'hui est faite, même avant 9 h');
    // Le dire à la promo : le message est prêt, rien n'est publié sans elle
    await page.click('#dfHero >> text=Le dire à la promo');
    await page.waitForSelector('#viewPromo:not(.hidden) #promoCompose');
    assert.match(flatLabel(await page.inputValue('#promoCompose textarea')), /^Défi réussi : 31 min d'écriture aujourd'hui\.$/);
    assert.equal((await postsOf(page, uid)).length, 0);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // 2. Un samedi : repos, mais on peut écrire quand même ; et le joker, un jour prévu
    uid = 'u_dfrepos';
    o = await dfOpen(browser, uid, { at: '2026-12-19T10:00:00+01:00', plan: dfPlan({ daily }) });
    ({ page } = o);
    assert.equal(await o.text('#tdNextTxt'), 'Pas de défi aujourd\'hui');
    await openAgenda(page, '2026-12-19');
    assert.deepEqual([await o.text('#dfHero .df-t'), await page.isVisible('#dfHero >> text=Écrire quand même')], ['Jour de repos', true]);
    assert.equal(await page.locator('#dfHero .btn-primary').count(), 0, 'rien ne presse');
    await o.ctx.close();
    uid = 'u_dfjoker';
    o = await dfOpen(browser, uid, { plan: dfPlan({ daily, activity: { '2026-12-15': 1 } }) });
    ({ page } = o);
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=Sauter aujourd\'hui');
    assert.deepEqual([await o.text('#dfHero .df-t'), await o.text('#dfHero .df-s')], ['Joker posé', 'Votre série est à l\'abri.']);
    assert.equal(await page.textContent('#tdStreak'), '1');

    // 3. Arrêter le défi : tout revient comme avant, et « Annuler » le reprend
    await page.click('#dfHero [data-df="settings"]');
    await page.waitForSelector('#defiModal:not(.hidden)');
    await page.click('#dfSet >> text=Arrêter ce défi');
    await page.waitForSelector('#dfHero .df-invite');
    assert.doesNotMatch(await o.text('#agLead'), /séance/, 'ses rendez-vous partent avec lui');
    await page.click('.toast >> text=Annuler');
    await page.waitForSelector('#dfHero .df-dial');
    d = await o.saved();
    assert.deepEqual([d.daily.on, d.sessionsOn], [true, true]);
    assert.deepEqual(page._dialogs, []);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  /* ------------------------------------------------------------ */
  // Écrire ensemble : un salon est une publication du fil ; tout le monde suit le même chrono.
  const slAt = (hm, day = DF_DAY) => Date.parse(`${day}T${hm}:00+01:00`);
  const slId = (ms, r) => String(9999999999999 - ms).padStart(13, '0') + '-' + r;
  const SL = { a1: 'Marge Patiente', a2: 'Note de Bas', a3: 'Encre Sèche' };
  const slPost = (who, ms, r8, t, r = {}, extra = {}) => ({ [`posts/${slId(ms, r8)}`]: { v: 1, uid: who, name: SL[who], kind: 'these', tag: 'seance', t, at: { __ts: ms }, r, nc: 0, ...extra } });
  const slCall = len => `Salon d'écriture : ${len}, c'est parti. Qui vient écrire ?`;
  const slWorld = (uid, more = {}) => ({
    ...Object.fromEntries(Object.entries(SL).map(([k, name]) => [`profiles/${k}`, fellow(name, { v: 2, kind: 'these', cg: 1, updatedAt: '2026-12-16T07:00:00.000Z' })])),
    [`profiles/${uid}`]: fellow('Virgule Tenace', { v: 2, kind: 'these', cg: 1 }),
    [`users/${uid}/social/main`]: { cg: '2026-12-01T10:00:00.000Z', following: {}, muted: {}, seen: { p: {}, f: '' } }, ...more,
  });
  const slOpen = async (uid, { tel = false, plan = {}, world = {}, at, fresh = false } = {}) => {
    const o = await dfOpen(browser, uid, { tel, at, plan: dfPlan(plan), store: fresh ? world : slWorld(uid, world), config: { promo: true, social: true } });
    const { page, text } = o;
    return { ...o,
      tab: async v => { if (tel && await page.isVisible('#wrTop .wr-back')) await page.click('#wrTop .wr-back'); await page.click(tel ? `.tabbar [data-view="${v}"]` : `.side-views [data-view="${v}"]`); },
      tick: ms => page.clock.runFor(ms),
      hall: async () => { await page.click('#promoTogether'); await page.waitForSelector('#hallModal:not(.hidden)'); },
      inRoom: () => page.waitForSelector('#talkModal.is-salon:not(.hidden) [data-sl="leave"]'),
      head: async () => [await text('.sl-title'), await text('.sl-sub'), await text('.sl-dial')],
      other: (path, data) => page.evaluate(([p, d]) => window.__fbStore.remoteSet(p, d), [path, data]),
      ago: () => page.evaluate(u => window.__fbStore.later(u), uid),
    };
  };
  const SL_WRITER = { writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } };

  for (const tel of [false, true]) await test(`Écrire ensemble (${tel ? 'téléphone' : 'ordinateur'}) : ouvrir un salon, écrire à plusieurs, la pause, la fin, le dire aux autres`, async () => {
    const uid = tel ? 'u_sltel' : 'u_sl';
    const daily = { on: true, since: '2026-12-10', where: '', work: 0, rest: 0, sound: true, won: [] };
    const o = await slOpen(uid, { tel, plan: { ...SL_WRITER, daily, sessionMinutes: 45 }, world: { [`users/${uid}/texts/c1`]: dfText } });
    const { ctx, page, text, tab, tick, head, saved, says, clear, wait } = o;
    await tab('promo');

    // 1. Un seul bouton sur la page ; derrière, une durée et « C'est parti »
    await page.waitForSelector('#promoTogether:not(.hidden)');
    assert.equal(await text('#promoTogether'), 'Écrire ensemble');
    await o.hall();
    assert.deepEqual(await page.$$eval('#hallModal .hl-t', els => els.map(e => e.textContent)), ['Ouvrir un salon', 'Les rendez-vous'], 'personne n\'écrit en ce moment : rien de plus à lire');
    assert.deepEqual(await page.$$eval('#hallModal .df-chip', els => els.map(e => [e.textContent.replace(/\u00A0/g, ' '), e.getAttribute('aria-checked')].join(' '))), ['30 min false', '40 min false', '1 h true', '2 h false']);
    assert.equal(await page.locator('#hallModal .btn-primary').count(), 1, 'un seul bouton en couleur');
    assert.match(await text('#hallModal .hl-open'), /Avec cinq minutes de pause au milieu\./);
    await page.click('#hallModal >> text=C\'est parti');
    await o.inRoom();
    const [p] = await postsOf(page, uid);
    assert.deepEqual([p.tag, p.t, p.nc, p.st || null, p.r], ['seance', slCall('1 h'), 0, null, {}]);
    await tick(1000);
    let h = await head();
    assert.deepEqual([h[0], h[1]], ['On écrit', 'Vous y êtes. Les autres peuvent arriver jusqu\'à la fin.']);
    assert.match(h[2], /^pause dans (25:00|24:\d\d)$/);
    assert.equal(await text('#tkRoom .df-acts'), 'Ouvrir mon texte Inviter');
    assert.equal(await page.isVisible('#hallModal'), false);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'pas de défilement horizontal');
    let d = await saved();
    assert.deepEqual([d.chrono.room.id, d.chrono.room.len, d.chrono.where], [p.id, 60, 'ici']);

    // 2. Quelqu'un arrive, et le dit ; on lui répond
    await o.other(`posts/${p.id}`, { r: { a1: 'c' } });
    await page.waitForFunction(() => /Avec Marge\sPatiente\./.test(document.querySelector('.sl-sub').textContent));
    await page.fill('#tkText', 'Je finis la page 4.');
    await page.click('.tk-send');
    await page.waitForSelector('.tk-r.own');
    if (tel) {
      // Le clavier est ouvert : le salon se réduit à une ligne, on voit ce qui se dit
      await page.evaluate(() => { document.documentElement.classList.add('kb'); });
      assert.ok(await page.evaluate(() => document.getElementById('tkRoom').getBoundingClientRect().height < 50), 'une ligne');
      await page.evaluate(() => { document.documentElement.classList.remove('kb'); });
    }
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `64-salon-01${tel ? '-tel' : ''}.png`) });

    // 3. Son texte, avec le chrono de tous ; ailleurs, une pastille qui ramène au salon
    await page.click('#tkRoom >> text=Ouvrir mon texte');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await wait('10:00');
    await tick(1500);
    assert.match(await text(tel ? '#wrChapC' : '#wrChrono'), tel ? /^· encore 1[45] min/ : /^Encore 1[45] min/);
    await tab('these');
    assert.match(await text('#chronoPill'), /^Encore 1[45] min$/);
    assert.match(await text('#tdNextTxt'), /^Salon d'écriture : encore 1[45] min$/);
    assert.equal(await page.isVisible('#tdPromo'), false, 'on y est déjà : pas une deuxième ligne pour le dire');
    await tab(tel ? 'agenda' : 'agenda');
    assert.deepEqual([await text('#dfHero .df-t'), await text('#dfHero .df-acts')], ['Salon d\'écriture', 'Revenir au salon Ouvrir mon texte']);
    await page.click('#dfHero >> text=Revenir au salon');
    await o.inRoom();

    // 4. La pause est la même pour tous ; le temps de pause ne compte pas
    await wait('15:00');
    await tick(1500);
    h = await head();
    assert.equal(h[0], 'On souffle');
    assert.match(h[2], /^reprise dans (5:00|4:\d\d)$/);
    assert.equal(await page.getAttribute('#tkText', 'placeholder'), 'Alors, ça avance\u00A0?');
    await wait('05:30');
    await tick(1500);
    assert.equal((await head())[0], 'On écrit');
    assert.match((await head())[2], /^fin dans 29:\d\d$/);

    // 5. La fin : le temps écrit compte pour le défi du jour, et l'on dit ce que l'on a fait
    await clear();
    await wait('29:40');
    await tick(1500);
    await page.waitForFunction(() => /C'est fini/.test(document.querySelector('.sl-title').textContent));
    assert.match(await text('.sl-sub'), /^5[45] min d'écriture, avec Marge Patiente\. Défi du jour réussi\.$/);
    assert.equal(await page.isVisible('#chronoPill'), false);
    d = await saved();
    assert.deepEqual([d.chrono || null, d.daily.won], [null, [DF_DAY]]);
    dfNear(dfTotal(d.time[DF_DAY]), 3300, 'cinquante-cinq minutes, pause retirée', 30);
    await o.ago();
    await page.click('#tkRoom >> text=Dire ce que j\'ai fait');
    assert.match(await page.inputValue('#tkText'), /^Fini : 5[45]\u00A0min d'écriture\. $/);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, `64-salon-02-fini${tel ? '-tel' : ''}.png`) });
    await page.click('.tk-send');
    await page.waitForFunction(() => document.querySelectorAll('.tk-r.own').length === 2);
    await page.click('#talkModal .modal-x');
    await tab('promo');
    await page.waitForSelector('#promoFeed .sl-card.done');
    assert.match(await text('#promoFeed .post'), /Virgule Tenace.*Salon.*2 personnes ont écrit ensemble pendant 1 h/);
    assert.equal(await page.locator('#promoFeed .post').first().locator('.post-like').count(), 0, 'un salon ne se note pas d\'un cœur');
    assert.equal(await text('#promoTogether'), 'Écrire ensemble');
    assert.deepEqual(page._dialogs, []);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Écrire ensemble : rejoindre depuis le fil (même sans fiche), partir tôt ou tard, personne n\'est venu, page fermée', async () => {
    // 1. Pas encore membre : on rejoint la promo, et l'on se retrouve dans le salon
    let uid = 'u_slnew';
    const live = slPost('a1', slAt('08:50'), 'salona1a', slCall('1 h'), { a2: 'c' });
    const id = Object.keys(live)[0].slice(6);
    const world = slWorld(uid, { ...live,
      ...slPost('a3', slAt('07:00'), 'seula3aa', slCall('40 min')),                                       // seule, fini : rien à en dire
      ...slPost('a2', slAt('06:00'), 'finia2aa', slCall('25 min'), { a1: 'm', a3: 'm' }) });
    delete world[`profiles/${uid}`]; delete world[`users/${uid}/social/main`];
    let o = await slOpen(uid, { fresh: true, world, plan: { activity: { '2026-12-14': 2 } } });
    let { page } = o;
    await o.tab('promo');
    await page.waitForSelector('#promoFeed .sl-card.live');
    const cards = await page.$$eval('#promoFeed .post .post-body', els => els.map(e => e.textContent.replace(/[\s\u00A0]+/g, ' ').trim()));
    assert.equal(cards.length, 2, 'le salon où personne n\'est venu ne se montre pas');
    assert.match(cards[0], /^On écrit ensemble.*Encore 50 min ?2 personnes.*Rejoindre$/, 'le salon ouvert d\'abord');
    assert.equal(cards[1], '3 personnes ont écrit ensemble pendant 25 min');
    await page.click('#promoFeed .sl-card.live >> text=Rejoindre');
    await page.waitForSelector('#promoModal:not(.hidden)');
    await page.fill('#ppName', 'Plan B');
    await page.click('#ppShow [data-show="0"]');
    await page.check('#ppCharter');
    await page.click('#ppSave');
    await o.inRoom();
    assert.equal((await stored(page, `posts/${id}`)).r[uid], 'c');
    await o.tick(1500);
    assert.deepEqual((await o.head()).slice(0, 2), ['On écrit', 'Avec Marge Patiente et Note de Bas.']);
    assert.match((await o.head())[2], /^pause dans 1[45]:\d\d$/, 'on arrive en cours de route : le chrono est celui de tous');
    assert.equal(await o.text('#tkRoom .df-acts'), 'Inviter', 'ses pages sont ailleurs : rien à ouvrir ici');

    // 2. Partir au bout de deux minutes : on n'y a pas vraiment écrit ; au bout de vingt, si
    await o.wait('02:00');
    await page.click('#tkRoom >> text=Quitter le salon');
    await page.waitForFunction(([k, u]) => !(u in window.__fbStore.get(k).r), [`posts/${id}`, uid]);
    assert.match(await o.says(), /Vous avez quitté le salon\. 2 min d'écriture : c'est noté\./);
    assert.equal(await page.isVisible('#talkModal'), false);
    await o.clear();
    await page.click('#promoFeed .sl-card.live >> text=Rejoindre');
    await o.inRoom();
    await o.wait('11:00');
    await page.click('#tkRoom >> text=Quitter le salon');
    await page.waitForFunction(([k, u]) => window.__fbStore.get(k).r[u] === 'm', [`posts/${id}`, uid]);
    const d = await o.saved();
    assert.equal(d.chrono || null, null);
    dfNear(dfTotal(d.time[DF_DAY]), 780, 'treize minutes en deux fois', 40);

    // 3. Son propre salon, où personne ne vient : l'annonce disparaît avec lui
    await o.clear();
    await o.hall();
    assert.match(await o.text('#hallModal .hl-now'), /Marge Patiente et Note de Bas encore 3[5-7] min Rejoindre/);
    assert.equal(await o.text('#hallModal .hl-open .hl-t'), 'Ou en ouvrir un');
    await page.click('#hallModal [data-sl="len"][data-v="30"]');
    assert.match(await o.text('#hallModal .hl-open'), /D'une traite, sans pause\./);
    await page.click('#hallModal >> text=C\'est parti');
    await o.inRoom();
    assert.equal((await postsOf(page, uid)).length, 1);
    await o.wait('07:00');
    await page.click('#tkRoom >> text=Quitter le salon');
    await page.waitForFunction(u => !Object.values(window.__fbStore.all()).some(v => v.tag === 'seance' && v.uid === u), uid);
    assert.equal(await page.locator('#promoFeed .sl-card.live').count(), 1, 'il ne reste que celui des autres');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // 4. La page a été fermée avant la fin : au retour, le temps est compté, et l'on peut dire non
    uid = 'u_slclos';
    o = await slOpen(uid, { world: live, plan: SL_WRITER });
    ({ page } = o);
    await o.tab('promo');
    await page.click('#promoFeed .sl-card.live >> text=Rejoindre');
    await o.inRoom();
    await o.saved();
    await page.goto(BASE + 'icon-192.png');
    await page.clock.fastForward('02:00:00');
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    await toastSeen(page, /Votre salon est terminé\s: 4[45]\smin d'écriture, avec Marge\sPatiente et Note\sde\sBas\./);
    dfNear(dfTotal((await o.saved()).time[DF_DAY]), 2700, 'quarante-cinq minutes : il en restait cinquante, dont cinq de pause', 40);
    await page.click('.toast >> text=Ne pas compter');
    await toastSeen(page, /Ce temps n'est pas compté\./);
    assert.deepEqual(((await o.saved()).time || {})[DF_DAY] || [], []);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Écrire ensemble : rendez-vous réguliers (proposer, s\'inscrire, l\'agenda, dix minutes avant), prévenir sans déranger, qui est en ligne', async () => {
    const uid = 'u_slrdv';
    const rdv = slPost('a1', slAt('10:00', '2026-12-10'), 'rdva1aaa', 'Rendez-vous d\'écriture : du lundi au vendredi à 10 h 30 (Europe/Paris), pendant 1 h. Qui vient ?', { a2: 'c' });
    const id = Object.keys(rdv)[0].slice(6);
    const o = await slOpen(uid, { world: rdv, plan: SL_WRITER });
    const { ctx, page, text, tab, tick, wait, clear } = o;
    // 1. S'inscrire à celui de quelqu'un : c'est noté, et cela va dans son agenda
    await tab('promo');
    await page.waitForSelector('#promoFeed .sl-card');
    assert.match(await text('#promoFeed .post'), /Marge Patiente.*Rendez-vous.*Du lundi au vendredi à 10 h 30, pendant 1 h.*2 personnes y viennent.*Je viens/);
    await o.hall();
    assert.match(await text('#hallModal .hl-rdv'), /Du lundi au vendredi à 10 h 30 1 h, avec Marge Patiente et Note de Bas Je viens/);
    await page.click('#hallModal .hl-rdv >> text=Je viens');
    await page.waitForFunction(() => document.getElementById('hlTitle').textContent === 'C\'est noté');
    assert.match(await text('#hlBody'), /^Du lundi au vendredi à 10 h 30, pendant 1 h\. Il est dans votre Agenda, et votre tableau de bord le rappelle une heure avant\. Le salon ouvre dix minutes avant/);
    assert.equal((await stored(page, `posts/${id}`)).r[uid], 'c');
    assert.deepEqual((await stored(page, `users/${uid}/social/main`)).rdv[id], { name: 'Marge Patiente', days: [1, 2, 3, 4, 5], time: 630, len: 60, zone: 'Europe/Paris' });
    const google = new URL(await page.getAttribute('#hallModal a[href*="google"]', 'href')).searchParams;
    assert.match(google.get('dates'), /^20261216T103000\/20261216T113000$/);
    assert.match(google.get('recur'), /RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR/);
    assert.ok(google.get('details').includes(`?salon=${id}`));
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#hallModal >> text=iPhone, Mac ou Outlook')]);
    const ics = fs.readFileSync(await file.path(), 'utf8');
    assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR/);
    assert.match(ics, /TRIGGER:-PT10M/);
    await page.click('#hallModal >> text=Fermer');

    // 2. En proposer un, chaque semaine : ses jours, choisis un à un, l'heure, la durée
    await o.hall();
    assert.match(await text('#hallModal .hl-rdv [aria-pressed="true"]'), /J'y serai/);
    await page.click('#hallModal >> text=Proposer un rendez-vous');
    assert.equal(await page.locator('#hallModal .day-chip').count(), 0, 'pour un seul jour, pas de jours à cocher');
    await page.click('#hallModal [data-sl="when"][data-v="weekly"]');
    assert.equal(await page.inputValue('#hlTime'), '09:00', 'son heure d\'écriture');
    assert.equal(await page.locator('#hallModal .day-chip.on').count(), 0, 'aucun jour coché d\'avance : on ne s\'engage pas par mégarde');
    assert.equal(await text('#hlSay'), 'Choisissez au moins un jour.');
    await page.click('#hallModal .day-chip[aria-label="lundi"]');
    await page.click('#hallModal .day-chip[aria-label="dimanche"]');
    await page.fill('#hlTime', '20:15');
    assert.equal(await text('#hlSay'), 'Le lundi et le dimanche à 20 h 15, pendant 30 min.', 'sans défi du jour, une demi-heure');
    await page.click('#hallModal [data-sl="planlen"][data-v="40"]');
    assert.equal(await page.inputValue('#hlTime'), '20:15', 'choisir la durée ne perd pas l\'heure');
    await page.click('#hallModal .modal-actions >> text=Proposer');
    await page.waitForFunction(() => document.getElementById('hlTitle').textContent === 'Rendez-vous proposé');
    const [mine] = await postsOf(page, uid);
    assert.equal(mine.t, 'Rendez-vous d\'écriture : le lundi et le dimanche à 20 h 15 (Europe/Paris), pendant 40 min. Qui vient ?');
    await page.click('#hallModal >> text=Fermer');

    // 3. Une heure avant, une ligne sur le tableau de bord ; dix minutes avant, un message ; la première personne ouvre la séance
    await tab('these');
    await wait('00:40:00');
    await tick(21000);
    assert.match(await text('#tdPromoTxt'), /^On écrit ensemble dans (49|50) min, au rendez-vous de Marge Patiente$/);
    await clear();
    await wait('00:40:00');          // le message reste quinze secondes à l'écran
    await toastSeen(page, /On écrit ensemble dans (9|10)\smin, au rendez-vous de Marge\sPatiente\./);
    await o.ago();
    await page.click('.toast >> text=Rejoindre');
    await o.inRoom();
    const sitting = `posts/${slId(slAt('10:30'), id.slice(14))}`;
    assert.equal((await stored(page, sitting)).t, 'Salon d\'écriture : 1 h, au rendez-vous de Marge Patiente.');
    let h = await o.head();
    assert.equal(h[0], 'On commence bientôt');
    assert.match(h[2], /^début dans (9|10):\d\d$/);
    await o.other(sitting, { r: { a2: 'c' } });
    await wait('10:00');
    await tick(1500);
    h = await o.head();
    assert.deepEqual([h[0], h[1]], ['On écrit', 'Avec Note de Bas.']);
    await page.click('#tkRoom >> text=Quitter le salon');
    await page.waitForSelector('#talkModal.hidden', { state: 'attached' });

    // 4. Retirer le sien ; celui de quelqu'un d'autre retiré : on le dit une fois
    await tab('promo');
    await o.hall();
    await page.click('#hallModal .hl-rdv >> text=Retirer');
    await page.waitForFunction(k => !window.__fbStore.get(k), `posts/${mine.id}`);
    assert.match(page._dialogs.pop() || '', /Retirer ce rendez-vous \?/);
    await page.click('#hallModal .modal-x');

    // 5. Un salon s'ouvre pendant que l'on est sur le tableau de bord : un message, un seul ; jamais pendant qu'on écrit
    await tab('these');
    await clear();
    await wait('05:00');
    const born = await page.evaluate(() => Date.now());
    await o.other(`posts/${slId(born - 60000, 'salona3a')}`, { v: 1, uid: 'a3', name: SL.a3, kind: 'these', tag: 'seance', t: slCall('40 min'), at: { __ts: born - 60000 }, r: {}, nc: 0 });
    await wait('04:05');             // hors de la promo, une question toutes les quatre minutes suffit
    await toastSeen(page, /Encre\sSèche ouvre un salon d'écriture, pour 40\smin\./);
    assert.match(await text('#tdPromoTxt'), /^Encre Sèche, dans un salon d'écriture, encore 3[3-9] min$/);
    await clear();
    await tick(60000);
    assert.equal(await o.says(), '', 'dit une fois, pas deux');
    await page.click('#tdPromo');
    await page.waitForSelector('#talkModal.is-salon:not(.hidden)');
    assert.equal(await text('#tkRoom .df-acts'), 'Rejoindre', 'on regarde avant d\'entrer');
    await page.click('#talkModal .modal-x');

    // 6. Qui est en ligne : seulement si l'on accepte d'y être aussi
    await tab('promo');
    await page.evaluate(() => { const at = new Date(Date.now() - 120000).toISOString(); window.__fbStore.remoteAll({ 'profiles/a1': { ...window.__fbStore.get('profiles/a1'), v: 3, updatedAt: at }, 'profiles/a2': { ...window.__fbStore.get('profiles/a2'), updatedAt: at } }); });
    await o.hall();
    assert.equal((await stored(page, `profiles/${uid}`)).v, 2);
    await page.click('#hallModal >> text=Voir qui est en ligne, et y apparaître');
    await page.waitForFunction(() => /Marge\sPatiente en ligne/.test(document.querySelector('.hl-on').textContent));
    assert.equal((await stored(page, `profiles/${uid}`)).v, 3);
    assert.equal((await stored(page, `users/${uid}/social/main`)).online, true);
    await page.click('#hallModal >> text=Ne plus me montrer');
    await page.waitForFunction(k => window.__fbStore.get(k).v === 2, `profiles/${uid}`);
    assert.equal(await text('.hl-on'), 'Voir qui est en ligne, et y apparaître');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('La promo, ensemble : l\'objectif du jour se dit en un geste, seul ce que publient les autres s\'annonce, l\'objectif commun à partir de dix', async () => {
    const uid = 'u_slcommun';
    const C = await import(path.join(DIR, '..', 'core.js'));
    const world = { [`users/${uid}/social/main`]: { cg: '2026-12-01T10:00:00.000Z', following: {}, muted: { a2: SL.a2 }, seen: { p: {}, f: '' } } };
    // Dix membres : trois pages chacun la semaine d'avant, deux cette semaine
    for (let i = 1; i <= 10; i++) world[`profiles/m${i}`] = fellow(`Page ${i}`, { v: 2, kind: 'these', cg: 1, week: C.weekId(DF_DAY), weekPages: 2, heat: { '2026-12-09': 3, '2026-12-14': 2 }, updatedAt: '2026-12-16T07:00:00.000Z' });
    const o = await slOpen(uid, { world, plan: { activity: { '2026-12-14': 2 } } });
    const { ctx, page, text, tick } = o;

    // 1. L'objectif du jour atteint : le message mène à une phrase prête, et rien ne part sans relecture
    await page.click('#tdPrimary');
    await toastSeen(page, /Objectif du jour atteint\./);
    await page.click('.toast >> text=Le dire à la promo');
    await page.waitForSelector('#promoCompose.open');
    assert.equal(await page.inputValue('#promoText'), 'Objectif du jour atteint.');
    const figs = () => page.$$eval('#promoFigures:not(.hidden) .fig', els => els.map(e => e.textContent.replace(/\u00A0/g, ' ')));
    assert.deepEqual(await figs(), ['12 % de la thèse', '+1 page aujourd\'hui']);
    assert.equal((await postsOf(page, uid)).length, 0, 'rien n\'est encore publié');
    await page.click('#promoSend');
    await page.waitForSelector('#promoFeed .post');
    assert.deepEqual((await postsOf(page, uid))[0].st, { pct: 12, p: 1 });

    // 2. « Nouvelles publications » : ni pour la mienne, ni pour celle de quelqu'un que je masque
    const news = async () => { await page.evaluate(() => promoDo('peek')); await tick(300); return page.isVisible('#promoNew'); };
    const post = async (who, r8, t) => { const now = await page.evaluate(() => Date.now()); await o.other(`posts/${slId(now, r8)}`, { v: 1, uid: who, name: SL[who], kind: 'these', tag: '', t, at: { __ts: now }, r: {}, nc: 0 }); await tick(1000); };
    assert.equal(await news(), false, 'la mienne');
    await post('a2', 'masquea2', 'Un mot que je ne veux pas lire.');
    assert.equal(await news(), false, 'une personne masquée');
    await post('a3', 'nouvela3', 'Trois pages ce matin.');
    assert.equal(await news(), true, 'quelqu\'un d\'autre');
    await page.click('#promoNew');
    await page.waitForFunction(() => /Trois pages ce matin/.test(document.querySelector('#promoFeed .post').textContent));
    assert.doesNotMatch(await text('#promoFeed'), /ne veux pas lire/);
    assert.equal(await page.isVisible('#promoNew'), false);

    // 3. À partir de dix, un objectif pour tous ; personne n'est classé
    await page.click('#promoFacts .cover-link');
    assert.equal(await text('#promoCrew'), '11 membres ont écrit cette semaine. Objectif commun : 40 pages écrites ou relues d\'ici dimanche. Encore 17 pages, à nous tous.');
    await o.other('profiles/m1', { weekPages: 19, heat: { '2026-12-09': 3, '2026-12-14': 19 } });
    await o.wait('30:00');           // la liste des membres se relit de temps en temps
    await o.tab('these');
    await o.tab('promo');
    await page.click('#promoFacts .cover-link');
    await page.waitForFunction(() => /atteint/.test(document.getElementById('promoCrew').textContent));
    assert.equal(await text('#promoCrew'), '11 membres ont écrit cette semaine. Objectif commun atteint : 40 pages écrites ou relues, à nous tous.');
    await page.screenshot({ path: path.join(SHOTS, '65-promo-objectif-commun.png') });
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Séance finie après minuit : elle reste à la veille, et ses pages aussi ; après une deuxième séance, « Noter mes pages » revient', async () => {
    const away = { on: false, since: '', where: 'ailleurs', work: 0, rest: 0, sound: false, won: [] };
    // 1. Lancée à 23 h 45, finie à 0 h 15 : la carte parle d'hier, le bouton ouvre hier
    let o = await dfOpen(browser, 'u_dfveille', { at: `${DF_DAY}T23:45:00+01:00`, plan: dfPlan({ sessionsOn: false, daily: away }) });
    let { page } = o;
    const NEXT = '2026-12-17';
    const card = async () => [await o.text('#dfHero .df-t'), await o.text('#dfHero .df-s')];
    const acts = () => page.$$eval('#dfHero .df-acts button', els => els.map(e => e.textContent.replace(/[\s\u00A0]+/g, ' ').trim()));
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=30 min');
    await page.click('#dfHero >> text=Commencer');
    await o.wait('30:05');
    await page.waitForSelector('#dfHero .is-won, #dfHero.is-won, .df.is-won');
    assert.deepEqual([await card(), await acts()], [['30 min d\'écriture', 'C\'est noté pour hier.'], ['Noter mes pages', 'En faire un défi quotidien']]);
    await page.click('#dfHero >> text=Noter mes pages');
    await page.waitForSelector('#logModal:not(.hidden)');
    assert.equal(await page.getAttribute('#logModal [aria-pressed="true"], #logModal [aria-checked="true"]', 'data-day'), '-1', 'la fenêtre s\'ouvre sur « Hier »');
    await page.fill('#logPages', '2');
    await page.click('#logModal .modal-actions .btn-primary');
    let d = await o.saved();
    assert.deepEqual([d.activity[DF_DAY], d.activity[NEXT] || 0, Object.keys(d.time)], [2, 0, [DF_DAY]], 'le temps et les pages vont à la veille');
    assert.deepEqual(await acts(), ['En faire un défi quotidien'], 'ses pages sont notées : le bouton s\'efface');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // 2. Une page notée après la première séance, puis une deuxième : le geste revient
    o = await dfOpen(browser, 'u_dfdeux', { at: `${DF_DAY}T14:00:00+01:00`, plan: dfPlan({ sessionsOn: false, daily: away }) });
    ({ page } = o);
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=30 min');
    await page.click('#dfHero >> text=Commencer');
    await o.wait('30:05');
    assert.deepEqual(await acts(), ['Noter mes pages', 'Recommencer demain']);
    await page.click('#dfHero >> text=Noter mes pages');
    await page.waitForSelector('#logModal:not(.hidden)');
    await page.fill('#logPages', '1');
    await page.click('#logModal .modal-actions .btn-primary');
    await o.saved();
    assert.deepEqual(await acts(), ['Recommencer demain']);
    await page.click('#dfHero >> text=Encore 15 min');
    await o.wait('15:05');
    assert.deepEqual(await acts(), ['Noter mes pages', 'Recommencer demain']);

    // 3. Un chrono laissé en pause ne prend pas la place des dix minutes que l'on demande
    await page.click('#dfHero >> text=Encore 15 min');
    await o.wait('02:00');
    await page.click('#dfHero >> text=Pause');
    assert.equal(await o.text('#dfHero .df-t'), 'En pause');
    await page.click('.side-item:has-text("Méthodes d\'écriture")');
    await page.waitForSelector('#methodsModal:not(.hidden) .mt');
    await page.click('#mtNeeds >> text=Avancer');
    if (!(await page.isVisible('#mtList [data-m="pardon"] .help-go'))) await page.click('#mtList [data-m="pardon"] summary');
    await page.click('#mtList [data-m="pardon"] >> text=Reprendre dix minutes');
    await page.waitForSelector('#methodsModal', { state: 'hidden' });
    assert.equal(await o.text('#dfHero .df-t'), 'C\'est parti');
    assert.match(await o.text('#dfHero .df-num'), /^(0:0\d|10:00|9:5\d) ?sur 10 min$/);
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Agenda : ce que l\'on tape reste, chrono en marche ou jour touché dans le calendrier ; Échap rend la main au bouton d\'où l\'on vient', async () => {
    const o = await dfOpen(browser, 'u_agtape', { at: `${DF_DAY}T14:00:00+01:00`, plan: dfPlan({ activity: { '2026-12-15': 1, [DF_DAY]: 2 }, daily: { on: false, since: '', where: 'ailleurs', work: 0, rest: 0, sound: false, won: [] } }) });
    const { page } = o;
    const vals = ids => page.evaluate(l => l.map(i => { const e = document.getElementById(i); return e ? e.value : null; }), ids);
    const here = () => page.evaluate(() => { const a = document.activeElement; return [a.dataset.ag || '', a.dataset.v || '']; });
    await openAgenda(page, DF_DAY);
    // 1. « Corriger » les pages du jour pendant que le chrono tourne : la minute change, la saisie reste, le bouton répond
    await page.click('#dfHero >> text=30 min');
    await page.click('#dfHero >> text=Commencer');
    await page.click('#agDay [data-ag="form"][data-v="pages"]');
    await page.fill('#agPages', '3');
    await page.evaluate(() => { document.getElementById('agPages').dataset.meme = '1'; });
    await page.clock.runFor('02:30');
    assert.equal(await page.evaluate(() => (document.getElementById('agPages') || { dataset: {} }).dataset.meme), '1', 'le formulaire ouvert n\'est pas redessiné');
    await page.click('#agDay form [type="submit"]');
    assert.equal((await o.saved()).activity[DF_DAY], 3);
    // 2. Un rendez-vous : le nom et l'heure d'abord, puis le jour touché dans le calendrier
    await page.click('#agTools [data-ag="add"][data-v="date"]');
    await page.fill('#agDateName', 'Point avec ma directrice');
    await page.fill('#agDateTime', '14:30');
    await page.click(cell('2026-12-23'));
    assert.deepEqual(await vals(['agDateName', 'agDateDay', 'agDateTime']), ['Point avec ma directrice', '2026-12-23', '14:30']);
    await page.click('#agTools form [type="submit"]');
    assert.deepEqual((await o.saved()).dates, [{ d: '2026-12-23', t: '14:30', n: 'Point avec ma directrice' }]);
    // 3. Une pause : le jour touché devient son début, la fin déjà donnée reste tant qu'elle vient après
    await page.click('#agTools [data-ag="add"][data-v="pause"]');
    await page.selectOption('#agPauseKind', { index: 1 });
    const kind = await page.inputValue('#agPauseKind');
    await page.fill('#agPauseTo', '2026-12-30');
    await page.click(cell('2026-12-24'));
    assert.deepEqual(await vals(['agPauseKind', 'agPauseFrom', 'agPauseTo']), [kind, '2026-12-24', '2026-12-30']);
    await page.click(cell('2026-12-31'));
    assert.deepEqual(await vals(['agPauseKind', 'agPauseFrom', 'agPauseTo']), [kind, '2026-12-31', ''], 'une fin d\'avant le début n\'a plus de sens');
    // 4. Au clavier : Échap ferme le formulaire et rend la main au bouton qui l'avait ouvert
    for (const v of ['pause', 'date']) {
      if (v === 'date') { await page.focus('#agTools [data-ag="add"][data-v="date"]'); await page.keyboard.press('Enter'); await page.waitForSelector('#agDateName'); } else await page.focus('#agPauseFrom');
      await page.keyboard.press('Escape');
      assert.deepEqual([await here(), await page.locator('#agTools form').count()], [['add', v], 0]);
    }
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Une personne masquée ne se voit nulle part : salon, rendez-vous, membres, objectif commun, « Pour vous »', async () => {
    const uid = 'u_slmasque';
    const C = await import(path.join(DIR, '..', 'core.js'));
    const own = (who, name, heat) => ({ [`profiles/${who}`]: fellow(name, { v: 2, kind: 'these', cg: 1, week: C.weekId(DF_DAY), weekPages: 2, heat, updatedAt: '2026-12-16T07:00:00.000Z' }) });
    const world = {
      [`users/${uid}/social/main`]: { cg: '2026-12-01T10:00:00.000Z', following: {}, muted: { a2: { name: SL.a2 } }, seen: { p: {}, f: '2026-12-10T00:00:00.000Z' } },
      ...own('a1', SL.a1, { '2026-12-14': 2 }), ...own('a2', SL.a2, { '2026-12-14': 2 }), ...own('a3', SL.a3, { '2026-12-14': 2 }),
      // Un salon ouvert par quelqu'un d'autre, où elle est ; un autre, quitté par qui l'a ouvert, où il ne reste qu'elle ; un rendez-vous où elle vient
      ...slPost('a1', slAt('08:52'), 'salonun1', slCall('1 h'), { a2: 'c' }),
      ...slPost('a3', slAt('08:48'), 'salondx1', slCall('1 h'), { a3: 'm', a2: 'c' }),
      ...slPost('a3', slAt('10:00', '2026-12-13'), 'rdvun111', 'Rendez-vous d\'écriture : du lundi au vendredi à 18 h (Europe/Paris), pendant 1 h. Qui vient ?', { a2: 'c' }),
      [`profiles/${uid}/followers/a2`]: { at: '2026-12-16T07:30:00.000Z', name: SL.a2 },
    };
    const o = await slOpen(uid, { world });
    const { page, text, tab, tick } = o;
    await tick(1500);
    const seen = async what => { const t = flatLabel(await page.evaluate(() => document.body.innerText)); assert.doesNotMatch(t, /Note de Bas/, what); return t; };
    await seen('tableau de bord');
    await tab('promo');
    await page.waitForSelector('#promoFeed .sl-card');
    await tick(1000);
    await seen('le fil');
    await o.hall();
    const hall = await seen('« Écrire ensemble »');
    assert.match(hall, /Marge Patiente/);
    assert.doesNotMatch(await text('#hallModal'), /2 personnes|\+ ?1|3 personnes/, 'elle n\'est pas comptée non plus');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#hallModal', { state: 'hidden' });
    assert.equal(await page.evaluate(() => { const n = document.getElementById('promoBellN'); return !n || n.classList.contains('hidden'); }), true, 'la cloche ne sonne pas pour elle');
    // Les membres : « 3 membres » pour elle et pour moi ; au clavier, « 3 membres » garde la main
    await page.focus('#promoFacts .cover-link');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#paneMembers:not(.hidden) .member');
    await seen('les membres');
    assert.deepEqual([await page.locator('#promoMembers .member').count(), await text('#promoCrew')], [3, '2 membres ont écrit cette semaine.']);
    await page.waitForTimeout(500);
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('cover-link')), true, 'au clavier, on reste où l\'on était');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Plan sans pages prévues : l\'objectif se donne d\'un geste, et rien ne dit « sur 0 », ni à l\'écran ni dans « Mon bilan »', async () => {
    const uid = 'u_sanspages';
    const plan = dfPlan({ deadline: '2027-06-30', sessionsOn: false, activity: { '2026-12-10': 2 } });
    plan.chapters.forEach((c, i) => { c.targetPages = 0; c.writtenPages = i ? 0 : 2; c.subsections = []; });
    const o = await dfOpen(browser, uid, { tel: true, plan });
    const { page, text } = o;
    const zero = async (sel, what) => assert.doesNotMatch(await text(sel), /sur 0\b|\b0 %|0 sur/, what);
    assert.deepEqual([await text('#heroSay'), await text('#heroGo')], ['Votre plan est posé.', 'Donner mon objectif']);
    assert.match(await text('.hero-count'), /^2 pages écrites$/);
    await zero('#hero', 'tableau de bord');
    // « Mon bilan », à lire, à copier et sur papier
    await page.evaluate(() => window.openReport());
    await page.waitForSelector('#bilanModal:not(.hidden) .rp-parts');
    await zero('#bilanBody', 'bilan');
    assert.match(await text('#bilanBody .rp-parts li'), /2 pages En cours$/);
    assert.doesNotMatch(await page.evaluate(() => { window.print = () => {}; window.printReport(); return document.getElementById('printReport').textContent; }), /sur 0\b|\b0 %/, 'sur papier');
    await page.click('#bilanModal .modal-actions >> text=Fermer').catch(() => page.keyboard.press('Escape'));
    await page.waitForSelector('#bilanModal', { state: 'hidden' });
    // Le bouton demande le total, le partage entre les parties, et la réponse vient
    await page.tap('#heroGo');
    await page.waitForSelector('#totalModal:not(.hidden)');
    assert.equal(await page.inputValue('#totalInput'), '', 'le champ est vide, pas à zéro');
    await page.fill('#totalInput', '60');
    await page.keyboard.press('Enter');
    await page.waitForSelector('#totalModal', { state: 'hidden' });
    const d = await o.saved();
    assert.equal(d.chapters.reduce((n, c) => n + c.targetPages, 0), 60);
    assert.match(await text('.hero-count'), /^2 pages écrites sur 60 ?encore 58$/);
    assert.notEqual(await text('#heroSay'), 'Votre plan est posé.');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  await test('Petits téléphones : le bouton du jour se voit sans défiler, ne bouge pas quand on le touche ; l\'aide et le raccourci mènent au défi', async () => {
    for (const [width, height] of [[375, 553], [320, 568]]) {
      const uid = `u_petit${width}`;
      const { ctx, page } = await newPage(browser, { viewport: { width, height }, touch: true, user: { uid, email: `${uid}@example.com` },
        store: { [`users/${uid}/thesis/main`]: dfPlan({ deadline: '2027-03-31', route: { from: '2026-11-20' }, activity: { '2026-12-10': 1 }, sessionsOn: false }) } });
      await page.clock.install({ time: new Date(`${DF_DAY}T09:00:00+01:00`) });
      await page.goto(BASE);
      await page.waitForSelector('.chapter-card');
      const place = () => page.evaluate(() => { const r = document.getElementById('tdPrimary').getBoundingClientRect(); const bar = document.querySelector('.tabbar').getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), bar: Math.round(bar.top) }; });
      const was = await place();
      assert.ok(was.bottom <= was.bar, `${width} × ${height} : le bas du bouton à ${was.bottom}, la barre à ${was.bar}`);
      await page.tap('#tdPrimary');
      await page.clock.runFor(1500);
      assert.equal((await place()).top, was.top, 'il ne bouge pas');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'pas de défilement horizontal');
      if (width === 375) {
        // Le raccourci de l'application installée : sans défi, la proposition ; l'aide mène au même endroit
        await page.goto(`${BASE}?action=defi`);
        await page.waitForSelector('#viewAgenda:not(.hidden) #dfHero .df-t');
        await page.waitForFunction(() => /Votre défi quotidien/.test(document.getElementById('dfHero').textContent.replace(/\u00A0/g, ' ')));
        await page.tap('#dfHero >> text=Plus tard');
        await page.waitForFunction(() => /Écrire maintenant/.test(document.getElementById('dfHero').textContent.replace(/\u00A0/g, ' ')));
        await page.evaluate(() => window.helpGo('defi'));
        await page.waitForFunction(() => /Votre défi quotidien/.test(document.getElementById('dfHero').textContent.replace(/\u00A0/g, ' ')));
      }
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Écrire ensemble : un rendez-vous pour ce soir (le proposer, le retrouver, y écrire, noter ses pages), puis il s\'efface', async () => {
    const uid = 'u_slsoir', priv = `users/${uid}/social/main`;
    const o = await slOpen(uid, { tel: true, at: `${DF_DAY}T18:05:00+01:00` });
    const { ctx, page, text, tab, tick, wait, clear } = o;
    const say = () => text('#hlSay');
    const when = v => page.click(`#hallModal [data-sl="when"][data-v="${v}"]`);
    const chips = () => page.$$eval('#hallModal .hl-when .df-chip', els => els.map(e => `${e.textContent}${e.getAttribute('aria-checked') === 'true' ? ' ✓' : ''}`));

    // 1. Aujourd'hui d'abord, à une heure où l'on a encore le temps de le voir ; la phrase dit ce qui partira
    await tab('promo');
    await o.hall();
    await page.click('#hallModal >> text=Proposer un rendez-vous');
    assert.deepEqual(await chips(), ['Aujourd\'hui ✓', 'Demain', 'Un autre jour', 'Chaque semaine']);
    assert.deepEqual([await page.inputValue('#hlTime'), await say()], ['20:00', 'Ce soir à 20 h, pendant 30 min.']);
    await page.click('#hallModal [data-sl="planlen"][data-v="60"]');
    assert.equal(await say(), 'Ce soir à 20 h, pendant 1 h.');
    await when('tomorrow');
    assert.deepEqual([await page.inputValue('#hlTime'), await say()], ['09:00', 'Demain à 9 h, pendant 1 h.'], 'demain : à son heure d\'écriture');
    await when('date');
    assert.equal(await say(), 'Choisissez un jour, dans les trois mois.');
    await page.click('#hallModal .modal-actions >> text=Proposer');
    assert.match(await o.says(), /Choisissez un jour, dans les trois mois\./);
    assert.equal(await page.evaluate(() => document.activeElement.id), 'hlDate', 'on est mené à ce qui manque');
    await page.fill('#hlDate', '2026-12-20');
    assert.equal(await say(), 'Dimanche à 9 h, pendant 1 h.');
    await page.fill('#hlDate', '2027-01-03');
    assert.equal(await say(), 'Le 3 janvier à 9 h, pendant 1 h.');
    await page.fill('#hlTime', '17:00');
    await when('today');
    assert.deepEqual([await page.inputValue('#hlTime'), await say()], ['17:00', 'Cette heure est déjà passée.'], 'une heure choisie reste choisie');
    await clear();
    await page.click('#hallModal .modal-actions >> text=Proposer');
    assert.match(await o.says(), /Cette heure est déjà passée\./);
    assert.equal((await postsOf(page, uid)).length, 0, 'rien n\'est parti');
    await page.fill('#hlTime', '21:00');
    assert.equal(await say(), 'Ce soir à 21 h, pendant 1 h.');
    assert.ok(await page.evaluate(() => { const m = document.querySelector('#hallModal .modal'); return m.scrollWidth <= m.clientWidth; }), 'rien ne déborde');
    await page.screenshot({ path: path.join(SHOTS, '64-salon-03-ce-soir-tel.png') });
    await page.click('#hallModal .modal-actions >> text=Proposer');
    await page.waitForFunction(() => document.getElementById('hlTitle').textContent === 'Rendez-vous proposé');
    assert.match(await text('#hlBody'), /^Ce soir à 21 h, pendant 1 h\. Il est dans votre Agenda, et votre tableau de bord le rappelle une heure avant\./);
    const google = new URL(await page.getAttribute('#hallModal a[href*="google"]', 'href')).searchParams;
    assert.deepEqual([google.get('dates'), google.get('recur')], ['20261216T210000/20261216T220000', null]);
    const [mine] = await postsOf(page, uid);
    assert.equal(mine.t, 'Rendez-vous d\'écriture : 2026-12-16 à 21 h (Europe/Paris), pendant 1 h. Qui vient ?', 'la date dans un ordre qui se trie');
    assert.deepEqual((await stored(page, priv)).rdv[mine.id], { name: 'Virgule Tenace', on: DF_DAY, days: [], time: 1260, len: 60, zone: 'Europe/Paris' });
    await page.click('#hallModal >> text=Fermer');
    assert.match(await text('#promoFeed .post'), /Virgule Tenace.*Rendez-vous.*Ce soir à 21 h, pendant 1 h.*Vous y serez\./);

    // 2. On le retrouve sans le chercher : une ligne sur le tableau de bord, qui dit qui vient, et sa place dans l'Agenda
    await tab('these');
    assert.equal(await text('#tdPromoTxt'), 'Ce soir à 21 h, votre rendez-vous d\'écriture', 'personne encore : on ne prétend rien');
    await o.other(`posts/${mine.id}`, { r: { a1: 'c' } });
    await wait('06:00');             // qui vient se relit de temps en temps, pas à chaque instant
    await tick(21000);
    await page.waitForFunction(() => /Marge/.test(document.getElementById('tdPromoTxt').textContent));
    assert.equal(await text('#tdPromoTxt'), 'Ce soir à 21 h, vous écrivez avec Marge Patiente');
    await tab('agenda');
    const row = page.locator('#agDay .ag-row', { hasText: 'Écrire ensemble' });
    assert.match(flatLabel(await row.innerText()), /^21 h Écrire ensemble 1 h, avec Marge Patiente Voir$/);
    assert.match(flatLabel(await page.locator('.ag-day.sel, .ag-cell.sel').first().getAttribute('aria-label')), /écrire ensemble à 21 h/);
    await row.locator('text=Voir').click();
    await page.waitForSelector('#talkModal:not(.hidden)');
    assert.match(await text('#tkPost'), /Ce soir à 21 h, pendant 1 h/);
    await page.click('#talkModal .modal-x');

    // 3. Dix minutes avant : « votre » rendez-vous ; on y entre depuis le message
    await tab('these');
    await wait('02:40:00');          // le message reste quinze secondes à l'écran
    await toastSeen(page, /On écrit ensemble dans (9|10)\smin, à votre rendez-vous\./);
    await o.ago();
    await page.click('.toast >> text=Rejoindre');
    await o.inRoom();
    const sitting = `posts/${slId(slAt('21:00'), mine.id.slice(14))}`;
    await o.other(sitting, { r: { a1: 'c' } });
    await wait('01:10:00');
    await tick(1500);
    await page.waitForFunction(() => /C'est fini/.test(document.querySelector('.sl-title').textContent));

    // 4. Ses pages sont ailleurs : on les note d'abord, puis on le raconte, avec le compte déjà écrit
    assert.equal(await text('#tkRoom .df-acts'), 'Noter mes pages Dire ce que j\'ai fait');
    await page.click('#tkRoom >> text=Noter mes pages');
    await page.waitForSelector('#logModal:not(.hidden)');
    await page.fill('#logPages', '1,5');
    await page.click('#logModal >> text=Enregistrer');
    await page.waitForSelector('#talkModal.is-salon:not(.hidden)');
    await page.waitForFunction(() => /^Dire ce que/.test(document.querySelector('#tkRoom .df-acts').textContent.trim()));
    assert.equal((await o.saved()).activity[DF_DAY], 1.5);
    await o.ago();
    await page.click('#tkRoom >> text=Dire ce que j\'ai fait');
    assert.match(flatLabel(await page.inputValue('#tkText')), /^Fini : 5[45] min d'écriture, 1,5 page\.$/);
    await page.click('.tk-send');
    await page.waitForSelector('.tk-r.own:not(.sending)');
    await page.click('#talkModal .modal-x');

    // 5. Il est passé : il quitte ma liste, le fil et le tableau de bord tout seul ; le salon où l'on a écrit reste
    await tab('promo');
    await tick(500);
    await page.evaluate(() => promoDo('salon', 'hall'));
    await wait('06:00');
    await page.evaluate(() => { closeModal('hallModal'); promoDo('salon', 'hall'); });
    await page.waitForFunction(k => !Object.keys((window.__fbStore.get(k) || {}).rdv || {}).length, priv);
    await page.waitForFunction(k => !window.__fbStore.get(k), `posts/${mine.id}`);
    assert.doesNotMatch(await text('#hallModal .hl-rdv'), /21 h/);
    await page.evaluate(() => closeModal('hallModal'));
    assert.match(await text('#promoFeed'), /2 personnes ont écrit ensemble pendant 1 h/);
    assert.deepEqual(page._dialogs, []);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Écrire ensemble : le lien d\'un salon, avec un compte, sans compte, ou trop tard', async () => {
    const live = slPost('a1', slAt('08:50'), 'salona1a', slCall('1 h'), { a2: 'c' });
    const id = Object.keys(live)[0].slice(6);
    const others = slWorld('personne', live);
    delete others['profiles/personne']; delete others['users/personne/social/main'];
    // 1. Sans compte : on sait pourquoi l'on est là ; une question, une fiche, et l'on y est
    const n = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, store: others, config: { promo: true, social: true } });
    await n.page.clock.install({ time: new Date(slAt('09:00')) });
    await n.page.goto(`${BASE}?salon=${id}`);
    await n.page.waitForSelector('#guestSalon:not(.hidden)');
    assert.match(await n.page.textContent('#guestSalon'), /^\s*On vous attend pour écrire\./);
    await n.page.screenshot({ path: path.join(SHOTS, '64-salon-03-invitation.png') });
    if (!await n.page.evaluate(() => document.getElementById('tabSignup').classList.contains('active'))) await n.page.click('#tabSignup');
    await n.page.fill('#authEmail', 'invite@example.com');
    await n.page.fill('#authPassword', 'secret-long');
    await n.page.click('#authSubmitBtn');
    await n.page.waitForSelector('.ob-work-btn');
    assert.equal(await n.page.textContent('.ob-lead'), 'Une question, et le salon d\'écriture s\'ouvre.');
    await n.page.click('.ob-work-btn >> text=Un mémoire');
    await n.page.waitForSelector('#talkModal.is-salon:not(.hidden)');
    await n.page.click('#tkRoom >> text=Rejoindre');
    await n.page.waitForSelector('#promoModal:not(.hidden)');
    await n.page.fill('#ppName', 'Plan B');
    await n.page.click('#ppShow [data-show="0"]');
    await n.page.check('#ppCharter');
    await n.page.click('#ppSave');
    await n.page.waitForSelector('#talkModal.is-salon:not(.hidden) [data-sl="leave"]');
    await n.page.click('#tkRoom >> text=Ouvrir mon texte');
    await n.page.waitForSelector('#wr:not(.hidden) .wr-text');
    assert.deepEqual(n.page._errors, []);
    await n.ctx.close();
    // 2. Avec un compte : droit au salon, et l'adresse est nettoyée ; le lendemain, il est trop tard et on le dit
    for (const [at, late] of [['09:00', false], ['12:30', true]]) {
      const uid = late ? 'u_sllate' : 'u_sllink';
      const m = await newPage(browser, { user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: dfPlan(), ...slWorld(uid, live) }, config: { promo: true, social: true } });
      await m.page.clock.install({ time: new Date(slAt(at)) });
      await m.page.goto(`${BASE}?salon=${id}`);
      if (late) { await m.page.waitForSelector('#hallModal:not(.hidden)'); await toastSeen(m.page, /Ce salon est terminé\. Le prochain peut être le vôtre\./); } else await m.page.waitForSelector('#talkModal.is-salon:not(.hidden)');
      assert.equal(new URL(m.page.url()).search, '');
      assert.deepEqual(m.page._errors, []);
      await m.ctx.close();
    }
  });

  await test('Écrire ensemble : un lien ne publie rien avant un geste, un salon déserté s\'efface, et masquer retire de ses rendez-vous', async () => {
    const uid = 'u_slgeste';
    const rdv = slPost('a1', slAt('10:00', '2026-12-10'), 'rdva1lie', 'Rendez-vous d\'écriture : du lundi au vendredi à 10 h 30 (Europe/Paris), pendant 1 h. Qui vient ?', { a2: 'c' });
    const later = slPost('a1', slAt('10:00', '2026-12-11'), 'rdva1soi', 'Rendez-vous d\'écriture : du lundi au vendredi à 18 h (Europe/Paris), pendant 1 h. Qui vient ?', { a2: 'c' });
    const laterId = Object.keys(later)[0].slice(6);
    const empty = slPost('a2', slAt('10:00'), 'vide2222', slCall('1 h'), { a2: 'm' });
    const talked = slPost('a3', slAt('10:05'), 'cause333', slCall('1 h'), { a3: 'm' }, { nc: 1 });
    const [id, emptyId, talkedId] = [rdv, empty, talked].map(o => Object.keys(o)[0].slice(6));
    const o = await newPage(browser, { user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: dfPlan(), ...slWorld(uid, { ...rdv, ...later, ...empty, ...talked }) }, config: { promo: true, social: true, quietAck: true } });
    const { ctx, page } = o;
    await page.clock.install({ time: new Date(slAt('10:25')) });
    await page.goto(`${BASE}?salon=${id}`);
    // 1. Le lien montre le rendez-vous : aucune publication, aucune inscription
    await page.waitForSelector('#hallModal:not(.hidden)');
    assert.match(await plain(page, '#hlBody'), /Marge Patiente/);
    assert.equal((await postsOf(page, uid)).length, 0, 'rien n\'est publié sous mon nom');
    assert.equal((await stored(page, `posts/${id}`)).r[uid], undefined);
    await page.evaluate(() => closeModal('hallModal'));
    // 2. Dans le fil : le salon que tout le monde a quitté sans rien dire n'y est plus ; l'autre le dit
    await page.click('.sidebar [data-view="promo"]');
    await page.waitForSelector(`[data-post="${talkedId}"] .sl-card`);
    assert.equal(await page.locator(`[data-post="${emptyId}"]`).count(), 0);
    assert.match(await plain(page, `[data-post="${talkedId}"] .sl-card`), /Encore 40 min ?Personne pour le moment/);
    await page.clock.runFor(5 * 60000);
    assert.match(await plain(page, `[data-post="${talkedId}"] .sl-card`), /Encore 3[45] min/, 'le temps restant suit');
    // 3. Je viens au rendez-vous du soir, puis je masque la personne : je ne suis plus inscrit·e
    // La liste des rendez-vous vient d'être relue : rien d'autre ne redessinera le fil après le geste
    await page.click('.sidebar [data-view="these"]');
    await page.click('.sidebar [data-view="promo"]');
    await page.waitForTimeout(500);
    await page.click(`[data-post="${laterId}"] .sl-card >> text=Je viens`);
    await page.waitForFunction(([u, k]) => !!((window.__fbStore.get(`users/${u}/social/main`) || {}).rdv || {})[k], [uid, laterId]);
    await page.evaluate(() => closeModal('hallModal'));
    // La carte du fil suit le geste, et les autres boutons répondent toujours
    await page.waitForSelector(`[data-post="${laterId}"] .sl-card [data-sl="come"][aria-pressed="true"]`);
    assert.equal(await page.locator('#promoFeed .sl-card button:disabled').count(), 0);
    await page.click(`[data-post="${laterId}"] .post-more`);
    await page.click('#poList >> text=Masquer Marge Patiente');
    await page.waitForFunction(([u, k]) => !((window.__fbStore.get(`users/${u}/social/main`) || {}).rdv || {})[k], [uid, laterId]);
    await page.waitForFunction(([u, k]) => !(window.__fbStore.get(`posts/${k}`).r || {})[u], [uid, laterId]);
    // 4. L'annonce de mon salon s'efface pendant que j'y écris : le chrono continue, et on le dit
    await page.click(`[data-post="${talkedId}"] .sl-card >> text=Rejoindre`);
    await page.waitForSelector('#talkModal.is-salon:not(.hidden) [data-sl="leave"]');
    await page.evaluate(k => window.__fbStore.remoteAll({ [`posts/${k}`]: null }), talkedId);
    await toastSeen(page, /L'annonce de ce salon n'est plus là\. Votre chrono, lui, continue\./);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Photos : servies par le Journal, légères, décoratives, et le texte se lit sans elles', async () => {
    // Les fichiers : tous crédités, tous utilisés, aucun de lourd ; tous ceux que l'appli demande existent
    const dir = path.join(DIR, '..', 'photos');
    const files = fs.readdirSync(dir).filter(f => f.endsWith('.webp'));
    const credits = fs.readFileSync(path.join(dir, 'CREDITS.md'), 'utf8');
    for (const f of files) {
      assert.ok(credits.includes('`' + f + '`'), `${f} a son crédit`);
      assert.ok(fs.statSync(path.join(dir, f)).size < 60 * 1024, `${f} reste légère`);
    }
    const seen = new Set();
    const look = async (opts, go) => {
      const r = await newPage(browser, opts);
      await r.page.goto(BASE);
      await go(r.page);
      await r.page.waitForFunction(() => [...document.querySelectorAll('img')].filter(i => i.getClientRects().length).every(i => i.complete));
      const bad = await r.page.$$eval('img', l => l.filter(i => /photos\//.test(i.currentSrc || i.src)).filter(i => i.getAttribute('alt') !== '' || (i.getClientRects().length && !i.naturalWidth)).map(i => i.src));
      assert.deepEqual(bad, [], 'chaque photo se charge, et ne dit rien aux lecteurs d\'écran');
      const urls = r.page._requests.map(u => new URL(u));
      assert.deepEqual(urls.filter(u => /^http/.test(u.protocol) && u.host !== new URL(BASE).host && /\.(webp|jpe?g|png|gif|avif|svg)$/i.test(u.pathname)).map(String), [], 'aucune image n\'est demandée ailleurs');
      const got = urls.filter(u => /\/photos\//.test(u.pathname)).map(u => u.pathname.split('/').pop());
      got.forEach(f => seen.add(f));
      assert.deepEqual(r.page._errors, []);
      await r.ctx.close();
      return got;
    };
    // L'accueil : la photo de l'écran où l'on est, et elle seule
    assert.deepEqual(await look({}, p => p.waitForSelector('#authScreen:not(.hidden)')), ['accueil.webp']);
    assert.deepEqual(await look({ viewport: { width: 390, height: 844 }, touch: true }, p => p.waitForSelector('#authScreen:not(.hidden)')), ['accueil-m.webp']);
    // Le premier écran d'une personne connectée : les cinq tuiles, pas la photo de l'accueil
    const start = await look({ user: { uid: 'u_ph1', email: 'ph1@example.com' } }, async p => {
      await p.waitForSelector('.onboarding');
      assert.deepEqual(await p.$$eval('.ob-work-btn', b => b.map(x => x.textContent.trim())), ['Une thèse', 'Un mémoire', 'Un rapport ou un dossier', 'Un livre', 'Autre chose']);
      await begin(p, 'Un livre');
      await p.click('.onboarding .ob-lead >> text=Changer');
      assert.equal(await p.getAttribute('.ob-work-btn:has-text("Un livre")', 'aria-pressed'), 'true');
    });
    // (celle de la note du jour peut partir pendant le chargement, avant que l'on sache que le plan est vide)
    assert.deepEqual([...new Set(start)].filter(f => f !== 'jour.webp').sort(), ['autre-t.webp', 'livre-t.webp', 'memoire-t.webp', 'rapport-t.webp', 'these-t.webp']);
    // Le tableau de bord, « Mes textes », puis les défis : la note du jour, le premier texte à commencer, l'horloge
    const store = { 'users/u_ph2/thesis/main': V1_DOC };
    const board = await look({ user: { uid: 'u_ph2', email: 'ph2@example.com' }, store }, async p => {
      await p.waitForSelector('.chapter-card');
      // L'éditeur propose le chapitre où en est le travail, celui de la partie que vise « +1 page »
      assert.match(await plain(p, '#tdCap'), /^sur « 2\.2 Débats »/);
      const say = await plain(p, '#tdSay');
      await p.evaluate(() => document.querySelector('.footnote').scrollIntoView());
      await p.waitForFunction(() => document.querySelector('.footnote img').naturalWidth > 0);
      await p.click('.sidebar [data-view="write"]');
      await p.waitForSelector('.lib-go');
      assert.match(await plain(p, '.lib-go'), /^Écrire ?Revue de la littérature/);
      assert.match(await plain(p, '.lib-row:has-text("Revue de la littérature") .lib-m'), /^\d+(,\d)? pages écrites ailleurs$/);
      await p.click('.sidebar [data-view="agenda"]');
      await p.waitForFunction(() => document.querySelector('#dfHero img').naturalWidth > 0);
      assert.equal(await plain(p, '#agDay .ag-empty'), say, 'rien d\'autre de prévu : l\'agenda dit la même chose que le tableau de bord');
    });
    assert.deepEqual([...new Set(board)].sort(), ['defi.webp', 'ecrire.webp', 'jour.webp']);
    // Sans les photos (réseau coupé, blocage) : les blocs gardent leur fond, le texte et les gestes restent
    const off = await newPage(browser, { user: { uid: 'u_ph3', email: 'ph3@example.com' }, store: { 'users/u_ph3/thesis/main': V1_DOC } });
    await off.ctx.route('**/photos/**', r => r.abort());
    await off.page.goto(BASE);
    await off.page.waitForSelector('.chapter-card');
    const bg = await off.page.$eval('.footnote', e => [getComputedStyle(e).backgroundColor, getComputedStyle(e.querySelector('.fn-text')).color]);
    assert.deepEqual(bg, ['rgb(18, 36, 35)', 'rgb(251, 243, 226)'], 'clair sur foncé, avec ou sans photo');
    await off.page.click('.footnote >> text=Une autre');
    await off.page.click('.sidebar [data-view="write"]');
    await off.page.click('.lib-go');
    await off.page.waitForSelector('#wr:not(.hidden) .ProseMirror');
    assert.deepEqual(off.page._errors, []);
    await off.ctx.close();
    // Celles de la promo se voient dans ses propres scénarios
    const promo = fs.readFileSync(path.join(DIR, '..', 'promo.js'), 'utf8');
    assert.deepEqual(files.filter(f => !seen.has(f) && !(/^(promo|these|memoire|rapport|livre|autre)(-[st])?\.webp$/.test(f) && /photos\//.test(promo))), [], 'aucun fichier oublié');
  });

  await test('Ouverture : un mémoire et un livre, du premier écran au tableau de bord, sans un mot de doctorat', async () => {
    // Tout ce qui se voit dans l'application (le menu « Je rédige » et le pied de page citent la thèse à juste titre)
    const doctoral = page => page.evaluate(() => {
      const re = /th[èe]ses?\b|doctor|\bCSI\b|colloque/i;
      const out = [];
      const walk = document.createTreeWalker(document.getElementById('appScreen'), NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) {
        const el = walk.currentNode.parentElement;
        if (!re.test(walk.currentNode.textContent) || el.closest('.ob-tiles, .colophon, script, style, option') || !el.getClientRects().length) continue;
        out.push(walk.currentNode.textContent.trim().slice(0, 120));
      }
      return out;
    });

    // Un mémoire : le lien « ?type=memoire » choisit d'office
    const m = await newPage(browser, { user: { uid: 'u_ouv1', email: 'master@example.com' } });
    await m.page.goto(BASE + '?type=memoire');
    await m.page.waitForSelector('.onboarding');
    assert.match(await m.page.textContent('.onboarding'), /Où en êtes-vous\s\?\s+Vous écrivez un mémoire\. Changer/, 'la première question a sa réponse : on passe à la suivante');
    assert.equal(new URL(m.page.url()).search, '', 'le paramètre ne reste pas dans l\'adresse');
    assert.deepEqual(await m.page.$$eval('.ob-path b', b => b.map(x => x.textContent.trim())), ['J\'ai déjà un document', 'J\'ai déjà un plan', 'Il me faut un plan', 'Je veux écrire ici']);
    await m.page.click('.onboarding .ob-model');
    assert.deepEqual(await m.page.$$eval('.ob-choices b', b => b.map(x => x.textContent.trim())), ['Mémoire de recherche', 'Mémoire professionnel', 'Mémoire IMRAD']);
    await m.page.click('.ob-choices >> text=Mémoire de recherche');
    await m.page.waitForSelector('.chapter-card');
    await m.page.click('.chapter-card .pg-btn.plus');
    const spaceName = async p => (await p.textContent('.sidebar [data-view="these"]')).trim();
    assert.equal(await spaceName(m.page), 'Mon mémoire');
    assert.match((await heroSays(m.page))[1], /^Donnez votre date de rendu, /, 'un mémoire se rend');
    assert.equal((await m.page.textContent('#logAltBtn')).trim(), 'Autre chose que des pages ?');
    assert.deepEqual(await doctoral(m.page), []);
    await flush(m.page);
    assert.equal((await docOf(m.page, 'u_ouv1')).workType, 'memoire');
    // Rouvert : rien n'a changé
    await m.page.reload();
    await m.page.waitForSelector('.chapter-card');
    assert.equal(await spaceName(m.page), 'Mon mémoire');
    assert.deepEqual(await doctoral(m.page), []);
    assert.deepEqual(m.page._errors, []);
    await m.ctx.close();

    // Un livre : choisi à la main, puis « Écrire ici »
    const l = await newPage(browser, { user: { uid: 'u_ouv2', email: 'autrice@example.com' } });
    await l.page.goto(BASE);
    await l.page.waitForSelector('.onboarding');
    assert.equal(await l.page.$$eval('.ob-work-btn[aria-pressed="true"]', b => b.length), 0, 'rien n\'est choisi à la place de la personne');
    assert.equal(await spaceName(l.page), 'Accueil', 'pas de « Ma thèse » avant d\'avoir répondu');
    await begin(l.page, 'Un livre');
    assert.match(await l.page.textContent('.ob-model'), /Roman en trois actes/);
    assert.equal(await spaceName(l.page), 'Mon livre');
    await l.page.click('.ob-here');
    await edReady(l.page);
    assert.match(await l.page.textContent('#wrChap'), /Chapitre 1/);
    await l.page.click('#viewWrite .wr-text');
    await l.page.keyboard.insertText(SENT.repeat(16));
    await edSave(l.page);
    await l.page.click('.sidebar [data-view="these"]');
    await l.page.waitForSelector('#viewThese:not(.hidden) .chapter-card');
    await flush(l.page);
    const d = await docOf(l.page, 'u_ouv2');
    assert.equal(d.workType, 'livre');
    assert.ok(dayOf(d) >= 0.9 && dayOf(d) <= 1.4, `une page dans la journée : ${dayOf(d)}`);
    assert.match((await heroSays(l.page))[1], /^Donnez votre échéance, /);
    assert.deepEqual(await doctoral(l.page), []);
    // Le grade suivant parle le langage du livre
    assert.doesNotMatch(await l.page.textContent('#hero'), /problématique|dépôt|soutenance/);
    // Autre chose finalement : tout suit
    await l.page.click('.sidebar >> text=Réglages');
    await l.page.waitForSelector('#projectModal:not(.hidden)');
    await l.page.selectOption('#pmWork', 'rapport');
    await l.page.click('#projectModal .btn-primary');
    await l.page.waitForFunction(() => /Mon rapport/.test(document.querySelector('.sidebar [data-view="these"]').textContent));
    assert.match((await heroSays(l.page))[1], /^Donnez votre date de rendu, /);
    assert.deepEqual(await doctoral(l.page), []);
    assert.deepEqual(l.page._errors, []);
    await l.ctx.close();
  });

  // ── Plusieurs projets dans le même compte ──────────────────────────────────
  const NOVEL = 'mj2k3l4abcde';
  /** Le bloc d'un deuxième projet, tel qu'il est rangé dans le compte. */
  const novelBlock = (more = {}) => ({
    workType: 'livre', documentTitle: 'La dune : roman', startDate: addDays(TODAY, -60), trackedSince: addDays(TODAY, -60), deadline: null, deadlineMonth: false, marginDays: 21,
    dailyGoal: null, introLast: false, meetWeeks: 0, milestones: { 25: false, 50: false, 75: false, 100: false },
    chapters: [{ id: 'n1', title: 'Le départ', targetPages: 40, writtenPages: 10, subsections: [], expanded: false }, { id: 'n2', title: 'La route', targetPages: 60, writtenPages: 0, subsections: [], expanded: false }],
    activity: { [addDays(TODAY, -1)]: 2 }, rework: {}, cuts: {}, journal: {}, docFiles: {}, docIgnore: [], syncLog: [], writer: { on: null, layout: {}, own: {}, off: {} }, ...more,
  });
  const twoProjects = (more = {}, novel = {}) => ({ ...clone(V1_DOC), version: 2, workType: 'these', trackedSince: addDays(TODAY, -30), writingDays: [0, 1, 2, 3, 4, 5, 6], activity: { [addDays(TODAY, -2)]: 1.5 }, ...more, projects: { [NOVEL]: novelBlock(novel) } });
  const pjTabs = page => page.$$eval('#pjTabs:not(.hidden) .pj-tab', els => els.map(e => (e.classList.contains('on') ? '* ' : '') + e.textContent.trim()));
  const pjOpen = async (page, name) => { await page.click(`#pjTabs .pj-tab:has-text("${name}")`); await page.waitForFunction(n => (document.querySelector('.pj-tab.on') || {}).textContent === n, name); };
  const pjWindow = async page => { await page.evaluate(() => window.openProjects()); await page.waitForSelector('#pjModal:not(.hidden) .pj-row'); };

  await test('Projets : en ajouter un depuis le menu, passer de l\'un à l\'autre, chacun son plan et ses pages', async () => {
    for (const tel of [false, true]) {
      const uid = tel ? 'u_pjtel' : 'u_pjordi';
      const first = { ...clone(V1_DOC), version: 2, workType: 'these', trackedSince: addDays(TODAY, -30), writingDays: [0, 1, 2, 3, 4, 5, 6], activity: { [addDays(TODAY, -1)]: 1.5 } };
      const { ctx, page } = await newPage(browser, { ...(tel ? { viewport: { width: 390, height: 844 }, touch: true } : {}), user: { uid, email: 'pj@example.com' }, store: { [`users/${uid}/thesis/main`]: first } });
      await page.goto(BASE);
      await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');

      // 1. Un seul projet : ni onglets, ni rien de plus dans les données
      assert.deepEqual(await pjTabs(page), []);
      await page.click('.is-current .pg-btn.plus');
      await flush(page);
      let d = await docOf(page, uid);
      assert.deepEqual(['projects', 'proj', 'shown', 'gone'].filter(k => k in d), []);
      assert.equal(d.activity[TODAY], 1);

      // 2. Le menu, « Mes projets », « Nouveau projet » : le tableau de bord repart sur « Je rédige »
      if (tel) await page.click('.tabbar [onclick*="toggleMobileMenu"]');
      await page.click('.side-item:has-text("Mes projets")');
      await page.waitForSelector('#pjModal:not(.hidden) .pj-row');
      assert.deepEqual(await page.$$eval('#pjModal .pj-row', r => r.map(x => x.innerText.replace(/\s+/g, ' ').trim())), ['Thèse sur les ponts Thèse · 39 p. sur 115 ouvert']);
      assert.equal(await page.locator('#pjModal .pj-del').count(), 0, 'le seul projet ne se supprime pas d\'ici');
      await page.click('#pjModal >> text=Nouveau projet');
      await page.waitForSelector('.onboarding .ob-work-btn');
      assert.deepEqual(await pjTabs(page), ['Thèse sur les ponts', '* Nouveau projet']);

      // 3. Quitté sans rien y faire : il ne laisse pas de trace
      await page.click('#pjTabs .pj-tab:has-text("Thèse")');
      await page.waitForSelector('.chapter-card');
      assert.deepEqual(await pjTabs(page), []);
      await flush(page);
      d = await docOf(page, uid);
      assert.deepEqual([d.projects, d.proj, d.chapters.length, d.documentTitle], [{}, 'main', 4, 'Thèse sur les ponts']);

      // 4. Un livre, pour de bon
      await pjWindow(page);
      await page.click('#pjModal >> text=Nouveau projet');
      await begin(page, 'Un livre', 'model');
      await page.click('.ob-choices >> text=Roman en trois actes');
      await page.waitForSelector('.chapter-card');
      await page.evaluate(() => window.endSetup());        // rien n'était encore écrit
      await page.click('.chapter-card .pg-btn.plus');
      await page.click('.chapter-card .pg-btn.plus');
      assert.deepEqual(await pjTabs(page), ['Thèse sur les ponts', '* Mon livre']);
      assert.equal((await page.textContent(tel ? '.tabbar [data-view="these"]' : '.sidebar [data-view="these"]')).trim(), 'Mon livre');
      await flush(page);
      d = await docOf(page, uid);
      const id = Object.keys(d.projects)[0];
      assert.deepEqual([d.proj, d.projects[id].workType, d.projects[id].activity[TODAY], written(d.projects[id])], [id, 'livre', 2, 2]);
      assert.deepEqual([d.workType, d.activity[TODAY], written(d), d.documentTitle], ['these', 1, 39, 'Thèse sur les ponts'], 'la thèse n\'a pas bougé');

      // 5. Retour à la thèse : ses pages à elle ; la série et l'agenda comptent les deux
      await pjOpen(page, 'Thèse sur les ponts');
      assert.equal(await said(page, 'tdSay'), 'C\'est fait : 1 page.');
      assert.equal(await page.textContent('#tdStreak'), '2');
      assert.match(flatLabel(await page.textContent('#tdWork')), /Aussi aujourd'hui : 2 pages dans « Mon livre »\./);
      await page.screenshot({ path: path.join(SHOTS, `projets-autre-${tel ? 'tel' : 'ordi'}.png`) });
      // « Mes textes » : ceux du projet ouvert, nommé en tête
      await page.click(tel ? '.tabbar [data-view="write"]' : '.sidebar [data-view="write"]');
      await page.waitForSelector('#wrLib:not(.hidden) .lib-row');
      assert.equal((await page.textContent('#wrLib .pj-tab.on')).trim(), 'Thèse sur les ponts');
      await page.screenshot({ path: path.join(SHOTS, `projets-textes-${tel ? 'tel' : 'ordi'}.png`) });
      await backHome(page);
      await openAgenda(page);
      assert.match(flatLabel(await page.getAttribute(cell(TODAY), 'aria-label')), /\+1 p\. écrite, 2 p\. dans Mon livre/);
      assert.match(flatLabel(await page.textContent(`${cell(TODAY)} .ag-val`)), /^3/);
      assert.match(flatLabel(await page.textContent('#agDay')), /2 p\. ?écrites ?Mon livre/);

      // 6. On retrouve le dernier projet ouvert, et « Annuler » ne touche que le sien
      await backHome(page);
      await pjOpen(page, 'Mon livre');
      await page.waitForTimeout(150);
      await page.reload();
      await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
      assert.deepEqual(await pjTabs(page), ['Thèse sur les ponts', '* Mon livre']);
      await page.click('#tdPrimary');
      await page.click('.toast >> text=Annuler');
      await page.waitForTimeout(200);
      d = await docOf(page, uid);
      assert.deepEqual([d.projects[id].activity[TODAY], d.activity[TODAY], written(d), d.chapters.length], [2, 1, 39, 4]);

      // 7. Supprimer le livre : deux confirmations, il ne reste que la thèse
      await pjWindow(page);
      await page.click('#pjModal .pj-row:has-text("Mon livre") .pj-del');
      await page.waitForFunction(() => document.getElementById('pjTabs').classList.contains('hidden'));
      assert.equal(page._dialogs.length, 2);
      assert.match(page._dialogs[0], /^Supprimer « Mon livre » \?[\s\S]*ses 2 pages notées/);
      await page.waitForTimeout(200);
      d = await docOf(page, uid);
      assert.deepEqual([d.projects, d.proj, written(d), d.documentTitle], [{}, 'main', 39, 'Thèse sur les ponts']);
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Compte de la 6.4 : le départ du calendrier s\'enregistre seul, une fois, dans chaque projet ; un appareil ancien ne l\'efface pas ; un document lu alors ne masque rien ; minuit passé, « Annuler » rend la page à son jour', async () => {
    // 1. À l'ouverture, rien d'autre que ce départ n'est écrit ; le deuxième projet attend qu'on l'ouvre
    const uid = 'u_depuis64';
    const key = `users/${uid}/thesis/main`;
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'depuis64@example.com' }, store: { [key]: twoProjects({ deadline: addDays(TODAY, 300) }, { deadline: addDays(TODAY, 200) }) } });
    const ready = () => page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    const wrote = () => page.evaluate(k => window.__fbStore.writes.filter(w => w.path === k).map(w => Object.keys(w.data).sort().join()), key);
    await page.goto(BASE);
    await ready();
    await page.waitForTimeout(300);
    assert.deepEqual(await wrote(), ['appVersion,dueFrom,lastSeenAt,route']);
    let d = await docOf(page, uid);
    assert.deepEqual([d.dueFrom, d.route.from, d.projects[NOVEL].dueFrom], [TODAY, TODAY, undefined]);
    await page.reload();
    await ready();
    await page.waitForTimeout(300);
    assert.deepEqual((await wrote()).filter(k => /route/.test(k)), [], 'une seule fois');
    await pjOpen(page, 'La dune');
    await page.waitForTimeout(300);
    d = await docOf(page, uid);
    assert.deepEqual([d.projects[NOVEL].dueFrom, d.projects[NOVEL].route.from, d.projects[NOVEL].chapters.length], [TODAY, TODAY, 2]);
    await pjOpen(page, 'Thèse sur les ponts');

    // 2. Le calendrier court depuis dix jours ; un appareil resté en 6.4 réécrit tout, sans ce qu'il ne connaît pas
    const remote = (x, merge = true) => page.evaluate(([k, v, m]) => window.__fbStore.remoteSet(k, v, m), [key, { ...x, updatedAt: new Date(Date.now() + Math.random() * 1000).toISOString(), clientId: 'autre-appareil' }, merge]);
    const then = addDays(TODAY, -10);
    await remote({ dueFrom: then, route: { ...d.route, from: then }, projects: { [NOVEL]: { dueFrom: then, route: { ...d.projects[NOVEL].route, from: then } } } });
    await page.waitForTimeout(150);
    const older = ({ dueFrom, route, ...x }) => x;         // eslint-disable-line no-unused-vars
    d = await docOf(page, uid);
    const old = { ...older(d), projects: { [NOVEL]: older(d.projects[NOVEL]) } };
    await remote(old, false);
    await page.waitForTimeout(300);
    d = await docOf(page, uid);
    assert.deepEqual([d.dueFrom, d.route.from, d.projects[NOVEL].dueFrom, d.projects[NOVEL].route.from], [then, then, then, then], 'remis en place, dans chaque projet');
    // Il a changé la date de rendu : l'ancien départ ne vaut plus pour elle
    await remote({ ...old, deadline: addDays(TODAY, 250) }, false);
    await page.waitForTimeout(300);
    d = await docOf(page, uid);
    assert.deepEqual([d.deadline, d.dueFrom === then, d.projects[NOVEL].dueFrom], [addDays(TODAY, 250), false, then]);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // 3. Une page notée avant-hier, un document lu hier en 6.4 (il l'avait vue, sans le dire), une autre notée ce matin
    const who = { uid: 'u_lu64', email: 'lu64@example.com' };
    const a = await newPage(browser, { user: who });
    await a.page.goto(BASE);
    await a.page.waitForSelector('.onboarding');
    await a.page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(a.page, 'these.docx');
    await a.page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await a.page.click('#docxApply');
    await a.page.waitForSelector('.chapter-card');
    await flush(a.page);
    const seen = await docOf(a.page, who.uid);
    await a.ctx.close();
    const [Y, Z] = [addDays(TODAY, -1), addDays(TODAY, -2)];
    const field = seen.chapters[2].subsections[0].id;
    seen.trackedSince = addDays(TODAY, -9);
    seen.docFiles.these.at = Y;
    delete seen.docFiles.these.bare;
    delete seen.docFiles.these.seen;
    for (const e of seen.syncLog) { e.t = `${Y}T18:00`; e.d = Y; }
    seen.activity = { [Z]: 1, [TODAY]: 1 };
    seen.journal = { [Z]: [{ p: 1, s: field, n: '', m: 0, t: '20:00' }], [TODAY]: [{ p: 1, s: field, n: '', m: 0, t: '08:00' }] };
    const b = await newPage(browser, { user: who, store: { [`users/${who.uid}/thesis/main`]: seen } });
    await b.page.goto(BASE);
    await b.page.waitForSelector('.chapter-card');
    await b.page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await sendDocx(b.page, 'these_v2.docx', 'these.docx');
    await toastSeen(b.page, /these\.docx synchronisé\s: \+0,3\sp\. aujourd'hui \(et 1\sp\. déjà notée à la main\)/, 15000);
    await flush(b.page);
    d = await docOf(b.page, who.uid);
    assert.equal(d.activity[TODAY], 1.3, 'seule la page de ce matin était déjà notée');
    assert.deepEqual([d.journal[Z][0].c, d.journal[TODAY][0].c, d.docFiles.these.seen], [1, 1, 1], 'tout est vu, une fois pour toutes');
    assert.deepEqual(b.page._errors, []);
    await b.ctx.close();

    // 4. Une page notée juste avant minuit, annulée juste après
    const c = await dfOpen(browser, 'u_minuit64', { at: `${DF_DAY}T23:59:30+01:00` });
    assert.equal(await c.text('#tdPrimary'), '+1 page');
    await c.page.click('#tdPrimary');
    assert.equal((await c.saved()).activity[DF_DAY], 1);
    await c.wait(40000);
    await c.page.click('.toast[data-key="quick"] .toast-act');
    const n = await c.saved();
    assert.deepEqual([n.activity[DF_DAY], n.activity[addDays(DF_DAY, 1)] || 0, written(n)], [0, 0, 12]);
    assert.deepEqual(c.page._errors, []);
    await c.ctx.close();
  });

  await test('Projets : deux appareils, une ancienne version, sauvegarde relue, premier projet supprimé, tout effacer', async () => {
    const uid = 'u_pjdeux';
    const key = `users/${uid}/thesis/main`;
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'pj2@example.com' }, store: { [key]: twoProjects() } });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    const remote = (d, merge = true) => page.evaluate(([k, x, m]) => window.__fbStore.remoteSet(k, x, m), [key, { ...d, updatedAt: new Date(Date.now() + Math.random() * 1000).toISOString(), clientId: 'autre-appareil' }, merge]);

    // 1. Le livre avance sur le téléphone pendant que la thèse est ouverte ici
    assert.deepEqual(await pjTabs(page), ['* Thèse sur les ponts', 'La dune']);
    await remote({ projects: { [NOVEL]: { activity: { [TODAY]: 3 }, chapters: novelBlock().chapters.map(c => (c.id === 'n1' ? { ...c, writtenPages: 13 } : c)) } }, proj: NOVEL });
    await page.waitForTimeout(150);
    assert.deepEqual(await pjTabs(page), ['* Thèse sur les ponts', 'La dune'], 'on reste sur le projet ouvert ici');
    assert.equal(await page.textContent('#tdStreak'), '3', 'les pages du livre font aussi la série');
    await page.click('.chapter-card .pg-btn.plus');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([d.activity[TODAY], d.projects[NOVEL].activity[TODAY], written(d.projects[NOVEL])], [1, 3, 13], 'chacun garde les siennes');

    // 2. Un onglet resté sur une ancienne version annule une modification : il réécrit tout le document, sans les projets
    const { projects, proj, shown, gone, ...old } = d;      // eslint-disable-line no-unused-vars
    await remote(old, false);
    await page.waitForTimeout(200);
    d = await docOf(page, uid);
    assert.equal(written(d.projects[NOVEL]), 13, 'le livre est remis en place');
    assert.deepEqual(await pjTabs(page), ['* Thèse sur les ponts', 'La dune']);

    // 3. Le projet ouvert ici est supprimé ailleurs : on revient à celui qui reste, une fois refermé le plan qu'on avait sous les yeux
    await pjOpen(page, 'La dune');
    await page.click('#planEditBtn');
    const inWindow = () => page.$$eval('#planModal .pe-ch > .pe-box .pe-t', els => els.map(e => e.textContent));
    const novel = await inWindow();
    assert.deepEqual(novel, d.projects[NOVEL].chapters.map(c => c.title));
    await remote({ ...d, projects: {}, proj: 'main' }, false);
    await page.waitForTimeout(1800);
    assert.deepEqual(await inWindow(), novel, 'la fenêtre ne passe pas d\'un projet à l\'autre');
    await page.click('#peDone');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /supprimé sur un autre appareil/.test(t.textContent)));
    assert.equal(await page.inputValue('#document-title'), 'Thèse sur les ponts');
    assert.deepEqual(await pjTabs(page), []);

    // 4. La sauvegarde complète : les deux projets y sont, et elle les remet
    await remote({ projects: { [NOVEL]: novelBlock() } });
    await page.waitForTimeout(150);
    assert.deepEqual(await pjTabs(page), ['* Thèse sur les ponts', 'La dune']);
    const save = async () => { const [dl] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => window.exportData())]); return fs.readFileSync(await dl.path()); };
    const both = await save();
    const kept = JSON.parse(both);
    assert.deepEqual([kept.documentTitle, kept.chapters.length, Object.keys(kept.projects), kept.projects[NOVEL].documentTitle, kept.projects[NOVEL].chapters.length], ['Thèse sur les ponts', 4, [NOVEL], 'La dune : roman', 2]);
    // Le premier projet supprimé, le livre reste seul ; puis un nouveau prend la place libre
    await pjWindow(page);
    await page.click('#pjModal .pj-row:has-text("Thèse") .pj-del');
    await page.waitForFunction(() => document.getElementById('pjTabs').classList.contains('hidden'));
    await page.click('#pjModal .modal-actions button');
    await page.waitForTimeout(200);
    d = await docOf(page, uid);
    assert.deepEqual([d.gone, d.chapters, d.activity, d.documentTitle, d.proj, Object.keys(d.projects)], [true, [], {}, '', NOVEL, [NOVEL]]);
    await page.reload();
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    assert.equal((await page.textContent('.sidebar [data-view="these"]')).trim(), 'Mon livre');
    assert.deepEqual(await pjTabs(page), []);
    await pjWindow(page);
    await page.click('#pjModal >> text=Nouveau projet');
    await begin(page, 'Un mémoire', 'model');
    await page.click('.ob-choices >> text=Mémoire de recherche');
    await page.waitForSelector('.chapter-card');
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([d.gone, d.workType, d.chapters.length > 3, d.projects[NOVEL].documentTitle], [false, 'memoire', true, 'La dune : roman']);
    assert.deepEqual(await pjTabs(page), ['* Mon mémoire', 'La dune']);
    // Relue : les deux projets de la sauvegarde remplacent tout, après confirmation
    page._dialogs.length = 0;
    const read = buffer => page.setInputFiles('#importInputMobile', { name: 'sauvegarde.json', mimeType: 'application/json', buffer });
    await read(both);
    await page.waitForFunction(() => /Thèse sur les ponts/.test(document.getElementById('pjTabs').textContent));
    assert.deepEqual(page._dialogs, ['Remplacer tous vos projets par ceux de ce fichier ?']);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([d.workType, written(d), d.projects[NOVEL].documentTitle, written(d.projects[NOVEL]), d.gone], ['these', written(kept), 'La dune : roman', 10, undefined]);
    // Une sauvegarde d'un seul projet ne remplace que celui qui est ouvert
    await pjOpen(page, 'La dune');
    page._dialogs.length = 0;
    await read(Buffer.from(JSON.stringify({ ...clone(V1_DOC), documentTitle: 'Le rivage', activity: { [TODAY]: 5 } })));
    await page.waitForFunction(() => /Le rivage/.test(document.getElementById('pjTabs').textContent));
    assert.match(page._dialogs[0], /^Remplacer « La dune » par le contenu de ce fichier \? Vos autres projets ne changent pas\.$/);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([d.documentTitle, written(d), d.projects[NOVEL].documentTitle, d.projects[NOVEL].activity[TODAY]], ['Thèse sur les ponts', written(kept), 'Le rivage', 5]);

    // 5. Tout effacer : les deux, et la fenêtre le dit
    page._dialogs.length = 0;
    page._promptAnswer = 'EFFACER';
    await page.evaluate(() => window.confirmReset());
    await page.waitForSelector('.onboarding');
    assert.match(page._dialogs[0], /Vos 2 projets/);
    await page.waitForTimeout(200);
    d = await docOf(page, uid);
    assert.deepEqual([d.projects, d.chapters, d.documentTitle], [{}, [], '']);
    assert.deepEqual(await pjTabs(page), []);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Projets : une sauvegarde reprise ne partage aucun texte, un projet supprimé n\'emporte que les siens, un ancien onglet n\'efface rien', async () => {
    const uid = 'u_pjdonnees';
    const key = `users/${uid}/thesis/main`;
    const texts = `users/${uid}/texts/`;
    const say = words => ({ type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: words }] }] });
    const daily = { on: true, since: addDays(TODAY, -5), where: 'ailleurs', work: 0, rest: 0, sound: true, won: [] };
    const account = twoProjects({ daily, news: NEWS, writer: { store: 'account', dev: '', on: true, asked: true, typo: true, layout: {}, own: { c1: true }, off: {} } });
    const store = { [key]: account, [`${texts}c1`]: { v: 1, body: JSON.stringify(say('Le texte de la thèse.')), w: 5, c: 21, at: Date.now() - 60000, rev: 1, dev: 'autre', title: 'Introduction', vers: [] } };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'pj3@example.com' }, store });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    const paths = () => page.evaluate(p => Object.keys(JSON.parse(localStorage.getItem('__fbstore'))).filter(k => k.startsWith(p)).sort(), texts);
    const bodyOf = path => page.evaluate(async k => {
      const d = window.__fbStore.get(k);
      if (!d || !d.z) return (d && d.body) || '';
      const u8 = Uint8Array.from(atob(d.z.__bytes), c => c.charCodeAt(0));
      return new Response(new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    }, path);

    // 1. La thèse, telle qu'elle est sauvegardée, reprise dans le second projet : ses chapitres y sont des nouveaux
    const { projects, daily: _d, news: _n, ...copy } = clone(account);      // eslint-disable-line no-unused-vars — comme une sauvegarde d'avant la 6.4
    const backup = { ...copy, documentTitle: 'La copie', writer: { on: true, asked: true, typo: true, layout: {}, own: { c1: true }, off: {} }, texts: { c1: { title: 'Introduction', doc: say('Le texte de la sauvegarde.') } } };
    await pjOpen(page, 'La dune');
    await page.setInputFiles('#importInputMobile', { name: 'sauvegarde.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /texte de l'éditeur restauré/.test(t.textContent)));
    await flush(page);
    let d = await docOf(page, uid);
    const ids = d.projects[NOVEL].chapters.map(c => c.id);
    assert.ok(ids.length === 4 && !ids.some(id => d.chapters.some(c => c.id === id)), 'aucun identifiant commun : ' + ids);
    assert.deepEqual(Object.keys(d.projects[NOVEL].writer.own), [ids[0]]);
    await page.waitForFunction(([k]) => !!window.__fbStore.get(k), [`${texts}${ids[0]}`]);
    assert.match(await bodyOf(`${texts}${ids[0]}`), /de la sauvegarde/);
    assert.match(await bodyOf(`${texts}c1`), /de la thèse/, 'le texte de la thèse ne change pas');
    assert.deepEqual([d.daily && d.daily.since, d.news, d.writer.store], [daily.since, NEWS, 'account'], 'ce que la sauvegarde ignore reste : défi, nouveautés lues, choix du rangement');

    // 2. Sans réseau, rien n'est supprimé ; avec, le projet part avec ses textes, versions jamais vues ici comprises
    await page.evaluate(([k]) => { const s = JSON.parse(localStorage.getItem('__fbstore')); s[k] = { body: '{}', t: 1, w: 1 }; localStorage.setItem('__fbstore', JSON.stringify(s)); }, [`${texts}${ids[0]}/v/venue-d-ailleurs`]);
    await page.evaluate(() => { window.__fbConfig = { ...window.__fbConfig, offline: true }; });
    await pjWindow(page);
    await page.click('#pjModal .pj-row:has-text("La copie") .pj-del');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /il faut une connexion/.test(t.textContent)));
    assert.ok((await docOf(page, uid)).projects[NOVEL], 'hors ligne : le projet reste');
    await page.evaluate(() => { window.__fbConfig = { ...window.__fbConfig, offline: false }; });
    const before = (await docOf(page, uid)).updatedAt;
    await page.click('#pjModal .pj-row:has-text("La copie") .pj-del');
    await page.waitForFunction(() => document.getElementById('pjTabs').classList.contains('hidden'));
    await page.click('#pjModal .modal-actions button');
    await page.waitForFunction(p => !Object.keys(JSON.parse(localStorage.getItem('__fbstore'))).some(k => k.startsWith(p)), `${texts}${ids[0]}`);
    assert.deepEqual(await paths(), [`${texts}c1`], 'il ne reste que le texte de la thèse, sans version orpheline');
    d = await docOf(page, uid);
    assert.ok(!d.projects[NOVEL] && d.updatedAt > before && !!d.clientId, 'la suppression porte sa date : les autres appareils la reprennent');

    // 3. Le premier projet supprimé à son tour, puis un onglet resté sur une ancienne version réécrit tout sans rien connaître
    await ctx.close();
    const own = { store: 'device', dev: '', on: true, asked: true, typo: true, layout: {}, own: {}, off: {} };
    const left = { ...clone(twoProjects({ daily, news: NEWS, writer: own })), gone: true, chapters: [], activity: {}, documentTitle: '', proj: NOVEL };
    const two = await newPage(browser, { user: { uid, email: 'pj3@example.com' }, store: { [key]: left } });
    await two.page.goto(BASE);
    await two.page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    const now = await docOf(two.page, uid);
    const { projects: p, proj, gone, daily: dd, news, ...old } = now;      // eslint-disable-line no-unused-vars
    delete old.writer.asked;
    await two.page.evaluate(([k, x]) => window.__fbStore.remoteSet(k, x, false), [key, { ...old, updatedAt: new Date(Date.now() + 1000).toISOString(), clientId: 'vieil-onglet' }]);
    await two.page.waitForFunction(([k, id]) => { const x = window.__fbStore.get(k); return !!(x.projects && x.projects[id] && x.daily); }, [key, NOVEL]);
    d = await docOf(two.page, uid);
    assert.deepEqual([d.gone, d.projects[NOVEL].documentTitle, d.daily.since, d.news, d.writer.asked], [true, 'La dune : roman', daily.since, NEWS, true], 'le livre, le défi, les nouveautés lues et le choix des pages sont remis');
    assert.equal(await two.page.inputValue('#document-title'), 'La dune : roman');
    assert.deepEqual(two.page._errors, []);
    await two.ctx.close();
  });

  await test('Projets : les textes de l\'éditeur suivent leur projet, la promo voit celui qu\'on choisit', async () => {
    const uid = 'u_pjtextes';
    const key = `users/${uid}/thesis/main`;
    const writer = { store: 'account', dev: 'appareil1', typo: true, on: true, asked: true, layout: {}, own: {}, off: {} };
    const { store } = feedStore();
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'pj3@example.com' }, config: { promo: true, social: true },
      store: { [key]: { ...twoProjects({ writer }, { writer: { on: true, asked: true, layout: { size: 14 }, own: {}, off: {} }, chapters: [{ ...novelBlock().chapters[0], writtenPages: 0 }, { ...novelBlock().chapters[1], writtenPages: 30 }] }), chapters: ED_PLAN().chapters }, ...store, [`profiles/${uid}`]: fellow('Plume de Test', { v: 2, kind: 'these', cg: 1, pct: 11 }) } });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    // Un texte dans chaque projet
    await goWrite(page);
    await edOpen(page, 'Introduction');
    await edReady(page);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.type('Les ponts relient deux rives.');
    await edSave(page);
    await backHome(page);
    await pjOpen(page, 'La dune');
    await goWrite(page);
    assert.deepEqual(await page.$$eval('#wrLib .lib-t', els => els.map(e => e.textContent)), ['Le départ', 'La route'], 'chaque projet a ses textes, sans ceux de l\'autre');
    // Les mêmes onglets que sur le tableau de bord : on change de projet sans quitter ses textes
    await page.click('#wrLib .pj-tab:has-text("Thèse")');
    await page.waitForFunction(() => /Thèse/.test((document.querySelector('#wrLib .pj-tab.on') || {}).textContent) && (document.querySelector('#wrLib .lib-t') || {}).textContent === 'Introduction');
    assert.ok(await page.isVisible('#viewWrite'));
    await page.click('#wrLib .pj-tab:has-text("La dune")');
    await page.waitForFunction(() => (document.querySelector('#wrLib .lib-t') || {}).textContent === 'Le départ');
    await edOpen(page, 'Le départ');
    await edReady(page);
    await page.click('#viewWrite .wr-text');
    await page.keyboard.type('Le sable avait tout recouvert, même le nom du village.');
    await edSave(page);
    await until(async () => /Le sable/.test(await cloudBody(page, uid, 'n1')) && /Les ponts/.test(await cloudBody(page, uid, 'c1')), 'les deux textes dans le compte');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([Object.keys(d.projects[NOVEL].writer.own), Object.keys(d.writer.own), d.projects[NOVEL].writer.layout.size, d.writer.store], [['n1'], ['c1'], 14, 'account']);
    // Retour à la thèse sans enregistrer : la dernière phrase n'est pas perdue
    await page.keyboard.type(' On creusa.');
    await backHome(page);
    await pjOpen(page, 'Thèse sur les ponts');
    await goWrite(page);
    assert.deepEqual(await page.$$eval('#wrLib .lib-t', els => els.map(e => e.textContent)), ['Introduction', 'Revue de la littérature', 'Méthodologie']);
    await until(async () => /On creusa/.test(await cloudBody(page, uid, 'n1')), 'la phrase tapée juste avant de changer de projet');

    // La promo montre le premier projet, sauf choix contraire ; les pages de la semaine sont celles de la personne
    const mine = () => page.evaluate(u => window.__fbStore.get(`profiles/${u}`), uid);
    await pjWindow(page);
    assert.deepEqual(await page.$$eval('#pjShown option', o => o.map(x => x.textContent + (x.selected ? ' *' : ''))), ['Thèse sur les ponts *', 'La dune']);
    await page.selectOption('#pjShown', { label: 'La dune' });
    await until(async () => (await mine()).kind === 'livre', 'la fiche suit le projet choisi', 9000);
    assert.equal((await mine()).pct, Math.round(written((await docOf(page, uid)).projects[NOVEL])));
    assert.equal((await docOf(page, uid)).shown, NOVEL);

    // Supprimer le livre supprime aussi ses textes, pas ceux de la thèse
    await page.click('#pjModal .pj-row:has-text("La dune") .pj-del');
    await page.waitForFunction(() => document.getElementById('pjTabs').classList.contains('hidden'));
    await until(async () => !(await page.evaluate(u => window.__fbStore.get(`users/${u}/texts/n1`), uid)), 'le texte du livre retiré du compte');
    assert.match(await cloudBody(page, uid, 'c1'), /Les ponts/);
    d = await docOf(page, uid);
    assert.deepEqual([d.projects, d.shown], [{}, '']);
    await until(async () => (await mine()).kind === 'these', 'la fiche revient à la thèse', 9000);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Projets : le document lié reste à son projet, même relu pendant qu\'on en change', async () => {
    const uid = 'u_pjlien';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'pj4@example.com' } });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    const b64 = n => fs.readFileSync(FIX(n)).toString('base64');
    const write = n => page.evaluate(async b => {
      const root = await navigator.storage.getDirectory();
      const fh = await root.getFileHandle('these.docx', { create: true });
      const w = await fh.createWritable();
      await w.write(Uint8Array.from(atob(b), c => c.charCodeAt(0)));
      await w.close();
      window.showOpenFilePicker = async () => [fh];
    }, b64(n));
    const primary = re => page.waitForFunction(src => new RegExp(src).test(document.getElementById('tdPrimary').textContent), re.source, { timeout: 9000 });
    await write('these.docx');
    await begin(page, 'Une thèse', 'drop');
    await page.click('#docxDrop');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    await page.click('#docxApply');
    await primary(/Mettre à jour mes pages/);
    // Un livre à côté : pas de document lié chez lui
    await pjWindow(page);
    await page.click('#pjModal >> text=Nouveau projet');
    await begin(page, 'Un livre', 'model');
    await page.click('.ob-choices >> text=Roman en trois actes');
    await page.waitForSelector('.chapter-card');
    await primary(/\+1 page/);
    const id = Object.keys((await docOf(page, uid)).projects)[0];
    const [first] = (await pjTabs(page)).map(t => t.replace('* ', ''));
    // Le document change pendant qu'on est sur le livre : rien ne s'y applique
    await page.waitForTimeout(1100);
    await write('these_v2.docx');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await page.waitForTimeout(900);
    let d = await docOf(page, uid);
    assert.deepEqual([d.projects[id].docFiles, written(d.projects[id]), written(d)], [{}, 0, 10]);
    // De retour sur la thèse : la lecture part, et on change de projet avant qu'elle n'aboutisse
    await pjOpen(page, first);
    await primary(/Mettre à jour mes pages/);
    await page.evaluate(() => { document.getElementById('tdPrimary').click(); document.querySelector('.pj-tab:not(.on)').click(); });
    await page.waitForFunction(() => document.querySelector('.pj-tab.on').textContent === 'Mon livre');
    await page.waitForTimeout(1500);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual([d.projects[id].docFiles, written(d.projects[id]), d.projects[id].activity], [{}, 0, {}], 'rien n\'arrive dans le livre');
    // Rechargé sur le livre, puis retour : le lien n'est pas perdu, et les pages du jour vont à la thèse
    await page.reload();
    await page.waitForSelector('.chapter-card');
    await primary(/\+1 page/);
    await pjOpen(page, first);
    await primary(/Mettre à jour mes pages/);
    if (written(await docOf(page, uid)) === 10) {
      await page.click('#tdPrimary');
      await until(async () => written(await docOf(page, uid)) === 11, 'la thèse synchronisée', 12000);
    }
    d = await docOf(page, uid);
    assert.deepEqual([d.activity[TODAY], d.projects[id].activity, d.projects[id].docFiles], [1.3, {}, {}]);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Téléphone : aucun écran ne déborde (tableau de bord, éditeur, fil, membres), de 320 à 414 pixels', async () => {
    const { store } = feedStore();
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, workType: 'memoire', trackedSince: addDays(TODAY, -20), activity: { [TODAY]: 2 }, writer: { store: 'account', dev: 'telephone1', on: true, typo: true, layout: {}, own: {} } });
    for (const width of [320, 390, 414]) {
      const uid = `u_tel${width}`;
      const { ctx, page } = await newPage(browser, { viewport: { width, height: 800 }, user: { uid, email: 'tel@example.com' },
        store: { [`users/${uid}/thesis/main`]: doc, ...store, [`profiles/${uid}`]: fellow('Virgule Tenace', { v: 2, kind: 'memoire', cg: 1, pct: 37, weekPages: 4, streak: 5 }) }, config: { promo: true, social: true } });
      await page.goto(BASE);
      await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
      const check = async what => {
        await page.waitForTimeout(150);
        const px = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        assert.ok(px <= 0, `${what} à ${width} px : ${px} px de trop`);
      };
      await check('tableau de bord');
      // La barre du bas : un mot par onglet, sur une seule ligne
      const tabs = await page.$$eval('.tabbar .tab:not(.hidden)', els => els.map(e => Math.round(e.getBoundingClientRect().height)));
      assert.ok(Math.max(...tabs) <= 52, `onglets sur deux lignes : ${tabs}`);
      await page.click('.tabbar [data-view="write"]');
      await page.waitForSelector('#wrLib:not(.hidden) .lib-row');
      await check('mes textes');
      await edOpen(page);
      await edReady(page);
      await check('éditeur');
      await edList(page);
      await page.click('#tabPromo');
      await page.waitForSelector('#viewPromo:not(.hidden) .post');
      await check('fil');
      // La première publication est là sans faire défiler, et le titre tient sur une ligne à côté du bouton
      const top = await page.evaluate(() => [document.querySelector('#promoFeed .post').getBoundingClientRect().top, document.getElementById('promoTitle').getBoundingClientRect().height, document.getElementById('promoTogether').getBoundingClientRect().height].map(Math.round));
      assert.ok(top[0] < 400 && top[1] < 48 && top[2] < 52, `${width} px : première publication à ${top[0]} px, titre ${top[1]}, bouton ${top[2]}`);
      await page.click('#promoFacts .cover-link');
      await page.waitForSelector('#paneMembers:not(.hidden)');
      await check('membres');
      await page.click('#paneMembers >> text=Retour au fil');
      await page.click('#promoText');
      await page.check('#promoStats');
      await check('publier');
      assert.ok(await page.evaluate(() => { const b = document.getElementById('promoSend').getBoundingClientRect(); return [...document.querySelectorAll('#promoFigures .fig')].every(f => { const r = f.getBoundingClientRect(); return r.right <= b.left || r.bottom <= b.top; }); }), '« Publier » ne recouvre aucun chiffre');
      await page.click('#promoTitle');
      // La discussion prend tout l'écran, le champ pour répondre reste en bas
      await page.click('#promoFeed .post-last:not(.ask)');
      await page.waitForSelector('#talkModal:not(.hidden) .tk-r');
      await check('discussion');
      const box = await page.evaluate(() => ['#talkModal .modal', '#tkForm'].map(sel => { const r = document.querySelector(sel).getBoundingClientRect(); return [r.left, r.right, r.top, r.bottom].map(Math.round); }));
      assert.deepEqual(box[0], [0, width, 0, 800], 'la discussion en plein écran');
      assert.equal(box[1][3], 800, 'le champ au bas de l\'écran');
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  /* ------------------------------------------------------------ */
  // Méthodes d'écriture : ce qui coince, trois méthodes, un bouton qui met en route.
  const mtOpen = async (page, need, id) => {
    await page.waitForSelector('#methodsModal:not(.hidden) .mt');
    if (need) await page.click(`#mtNeeds button:text-is("${need}")`);
    if (id && !(await page.getAttribute(`#mtList [data-m="${id}"]`, 'open') !== null)) await page.click(`#mtList [data-m="${id}"] summary`);
  };
  const mtGo = async (page, id, label) => {
    await page.click(`#mtList [data-m="${id}"] button:text-is("${label}")`);
    await page.waitForSelector('#methodsModal', { state: 'hidden' });
  };

  await test('Méthodes d\'écriture (téléphone) : dans le menu, on dit ce qui coince ; depuis un texte, « Je bloque »', async () => {
    const uid = 'u_mttel';
    const { ctx, page, text, saved } = await dfOpen(browser, uid, { tel: true,
      plan: dfPlan({ writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }), store: { [`users/${uid}/texts/c1`]: dfText } });
    const before = JSON.stringify(await saved());
    await page.click('.hamburger-btn');
    await page.click('#mobileMenu .side-item:has-text("Méthodes d\'écriture")');
    await mtOpen(page);
    assert.deepEqual(await page.$$eval('#mtNeeds button', els => els.map(e => e.textContent)), ['Commencer', 'Tenir', 'Avancer', 'Relire']);
    assert.equal(await page.isVisible('#mtList .mt-steps'), false, 'tout est replié : trois lignes à lire, pas plus');
    for (const need of ['Commencer', 'Tenir', 'Avancer', 'Relire']) {
      await page.click(`#mtNeeds button:text-is("${need}")`);
      assert.equal(await page.getAttribute(`#mtNeeds button:text-is("${need}")`, 'aria-pressed'), 'true');
      assert.equal(await page.locator('#mtList .mt').count(), 3, need);
      assert.equal(await page.evaluate(() => document.activeElement.textContent), need, 'au clavier, on reste sur l\'onglet');
    }
    // Une méthode à la fois ; ses gestes, puis le bouton, puis ce qu'on en sait et les liens
    await mtOpen(page, 'Commencer', 'moment');
    await mtOpen(page, '', 'tranches');
    assert.equal(await page.locator('#mtList .mt[open]').count(), 1);
    assert.equal(await page.locator('#mtList .mt[open] .mt-steps li').count(), 3);
    assert.match(await text('#mtList .mt[open] .mt-know'), /^Résultats partagés\. Deux études/);
    const links = await page.$$eval('#mtList .mt[open] .mt-more a', els => els.map(a => [a.target, a.rel, a.protocol]));
    assert.equal(links.length, 3);
    for (const l of links) assert.deepEqual(l, ['_blank', 'noopener noreferrer', 'https:']);
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, 'methodes-telephone.png') });
    assert.ok(await page.evaluate(() => { const m = document.querySelector('#methodsModal .modal'); return m.scrollWidth <= m.clientWidth; }), 'rien ne dépasse en largeur');
    assert.equal(JSON.stringify(await saved()), before, 'lire des méthodes n\'enregistre rien');

    // Le bouton lance le chrono et ouvre le texte
    await mtGo(page, 'tranches', 'Lancer 25 minutes');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await page.waitForFunction(() => /Metz/.test(document.querySelector('.wr-text').textContent));
    let d = await saved();
    assert.equal(d.chrono.goal, 25 * 60);
    assert.equal(d.daily.on, false, 'un chrono ne vaut pas inscription au défi');

    // « Je bloque », dans le menu du texte : trois façons d'avancer, et l'on revient au texte
    await edMenu(page, 'Je bloque');
    await mtOpen(page);
    assert.equal(await text('#mtNeeds .active'), 'Avancer');
    await mtOpen(page, 'Relire', 'envers');
    await mtGo(page, 'envers', 'Revenir à mon texte');
    assert.ok(await page.isVisible('.wr-text'));
    assert.equal(await page.evaluate(() => document.activeElement.classList.contains('wr-text')), true, 'le curseur est dans le texte');
    // Choisir une autre partie ramène à « Mes textes »
    await edMenu(page, 'Je bloque');
    await mtOpen(page, '', 'milieu');
    await mtGo(page, 'milieu', 'Choisir une partie');
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Méthodes d\'écriture : presque tout est écrit, on ouvre sur « Relire »', async () => {
    const uid = 'u_relire';
    const plan = Object.assign(ED_PLAN(), { version: 2, workType: 'these', trackedSince: addDays(TODAY, -10), activity: { [addDays(TODAY, -1)]: 1 } });
    plan.chapters = [{ id: 'c1', title: 'Tout', targetPages: 20, writtenPages: 19, subsections: [], expanded: false }];
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'rel@example.com' }, store: { [`users/${uid}/thesis/main`]: plan } });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    await page.evaluate(() => window.openMethods());
    await page.waitForSelector('#mtNeeds button');
    assert.equal(await page.getAttribute('#mtNeeds button:text-is("Relire")', 'aria-pressed'), 'true');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Méthodes d\'écriture (ordinateur) : reprendre après une absence, et chaque bouton mène quelque part', async () => {
    const uid = 'u_mt';
    const plan = dfPlan({ activity: { '2026-12-07': 2, '2026-12-08': 1.5 }, sessionsOn: false, sessionTime: '' });
    const { ctx, page, text, saved } = await dfOpen(browser, uid, { plan, config: { promo: true, social: true },
      store: { [`profiles/${uid}`]: fellow('Virgule Tenace', { v: 2, kind: 'these', cg: 1 }), [`users/${uid}/social/main`]: { cg: '2026-12-01T10:00:00.000Z', following: {}, muted: {}, seen: { p: {}, f: '' } } } });
    // Huit jours sans écrire : la ligne sous la semaine propose de reprendre, sans reproche
    assert.equal(await text('#tdNextTxt'), 'Reprendre en douceur');
    await page.click('#tdNext');
    await mtOpen(page);
    assert.equal(await text('#mtNeeds .active'), 'Avancer');
    assert.equal(await page.getAttribute('#mtList .mt[open]', 'data-m'), 'pardon');
    await page.screenshot({ path: path.join(SHOTS, 'methodes.png') });
    // Le suivi vient de pages notées à la main : le chrono part, et l'on se retrouve devant lui
    await mtGo(page, 'pardon', 'Reprendre dix minutes');
    await page.waitForSelector('#viewAgenda:not(.hidden) #dfHero');
    assert.match(await text('#dfHero'), /sur 10 min/);
    assert.equal((await saved()).chrono.goal, 600);

    const open = async (need, id) => { await page.click('.side-item:has-text("Méthodes d\'écriture")'); await mtOpen(page, need, id); };
    // Noter la suite : la note du jour est prête à être écrite
    await open('Commencer', 'suite');
    await mtGo(page, 'suite', 'Ajouter une note');
    await page.waitForSelector('#logModal:not(.hidden)');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'logNote');
    await page.click('#logModal .modal-actions .btn-neutral');
    // Une heure à soi : la page « Défis »
    await open('Commencer', 'moment');
    await mtGo(page, 'moment', 'Choisir mon heure');
    await page.waitForSelector('#viewAgenda:not(.hidden)');
    await open('Tenir', 'noter');
    await mtGo(page, 'noter', 'Voir mon avancée');
    await page.waitForSelector('#viewThese:not(.hidden)');
    // La promo : les salons, et un message déjà commencé
    await open('Tenir', 'ensemble');
    await mtGo(page, 'ensemble', 'Voir les salons');
    await page.waitForSelector('#hallModal:not(.hidden)');
    await page.keyboard.press('Escape');
    await open('Relire', 'raconter');
    await mtGo(page, 'raconter', 'Le raconter à la promo');
    assert.equal(await page.inputValue('#promoText'), 'Mon texte en trois phrases : ');
    // Rien à ouvrir ici (le texte est ailleurs) : pas de bouton qui ne mènerait à rien
    await open('Relire', 'envers');
    assert.equal(await page.locator('#mtList [data-m="envers"] .help-go').count(), 0);
    await page.keyboard.press('Escape');
    await page.waitForSelector('#methodsModal', { state: 'hidden' });
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Aide : dans le menu, une question à la fois, chacune mène au bon endroit', async () => {
    const uid = 'u_aide';
    const { store } = feedStore();
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'aide@example.com' },
      store: { [`users/${uid}/thesis/main`]: clone(V1_DOC), ...store }, config: { promo: true, social: true } });
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    // L'aide
    const help = async () => {
      await page.click('.hamburger-btn');
      await page.click('#mobileMenu .side-item:has-text("Aide")');
      await page.waitForSelector('#helpModal:not(.hidden)');
      await page.waitForTimeout(400);
    };
    await help();
    assert.equal(await page.isVisible('#helpModal .help-q p'), false, 'les réponses sont repliées');
    assert.equal(await page.getAttribute('#helpModal .help-end a', 'href'), 'https://www.instagram.com/journal.dune.pdh.entrepreneuse/');
    await page.screenshot({ path: path.join(SHOTS, 'aide.png') });
    const ask = async (question, button) => {
      await page.click(`#helpModal summary:has-text("${question}")`);
      await page.click(`#helpModal .help-go button:has-text("${button}")`);
      await page.waitForSelector('#helpModal', { state: 'hidden' });
    };
    await ask('Où sont mes textes', 'Voir mes textes');
    await page.waitForSelector('#viewWrite:not(.hidden) .lib-row');
    await help();
    await ask('À quoi servent les défis', 'Voir les défis');
    await page.waitForSelector('#viewAgenda:not(.hidden)');
    await help();
    await ask('Comment m\'y mettre', 'Voir les méthodes');
    await page.waitForSelector('#methodsModal:not(.hidden) .mt');
    await page.click('#methodsModal .modal-actions button');
    await help();
    await ask('Comment recevoir un rappel', 'Envoyer vers Google Agenda ou mon téléphone');
    await page.waitForSelector('#calendarModal:not(.hidden)');
    await page.keyboard.press('Escape');
    await help();
    await ask('Qui peut lire', 'Confidentialité');
    await page.waitForSelector('#privacyModal:not(.hidden)');
    await page.click('#privacyModal .modal-actions .btn-primary');
    await help();
    await ask('Comment mes pages', 'Suivre mon document');
    await page.waitForSelector('#docxModal:not(.hidden)');
    await page.keyboard.press('Escape');
    await help();
    await page.click('#helpPromo button');
    await page.waitForSelector('#viewPromo:not(.hidden)');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /** Un clavier de téléphone, façon iPhone : il recouvre le bas de l'écran sans redimensionner la page. À poser avant d'ouvrir le site ; board(page, true) l'ouvre. */
  const withBoard = (page, height) => page.addInitScript(h => {
    const real = window.visualViewport;
    const fake = new EventTarget();
    let up = false;
    for (const k of ['width', 'offsetTop', 'offsetLeft', 'pageTop', 'pageLeft', 'scale']) Object.defineProperty(fake, k, { get: () => real[k] });
    Object.defineProperty(fake, 'height', { get: () => real.height - (up ? h : 0) });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
    window.__board = on => { up = on; fake.dispatchEvent(new Event('resize')); };
  }, height);
  const board = async (page, on = true) => { await page.evaluate(v => window.__board(v), on); await page.waitForTimeout(200); };
  const boxOf = (page, sel) => page.$eval(sel, el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right }; });

  for (const [width, height, kb] of [[390, 844, 335], [360, 640, 260]]) await test(`Éditeur au téléphone, clavier ouvert (${width} × ${height}) : la ligne, les outils, une note, une photo et sa légende restent visibles`, async () => {
    const uid = `u_kb${width}`;
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } };
    const { ctx, page } = await newPage(browser, { viewport: { width, height }, touch: true, user: { uid, email: 'clavier@example.com' }, store: { [`users/${uid}/thesis/main`]: plan } });
    await withBoard(page, kb);
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
    await page.tap('.tabbar [data-view="write"]');
    await edOpen(page);
    await edReady(page);
    const free = height - kb;                                                   // ce que le clavier laisse voir
    assert.equal(await page.isVisible('.tabbar'), false, 'le texte prend tout l\'écran');
    await page.tap('#viewWrite .wr-text');
    await board(page);
    assert.ok((await boxOf(page, '#wrTools')).bottom <= free + 1, 'les outils sont posés sur le clavier');
    for (const h of await page.$$eval('#wrTools [data-tool]', els => els.filter(e => e.offsetParent).map(e => Math.round(e.getBoundingClientRect().height)))) assert.ok(h >= 40, `une touche de ${h} px`);

    // 1. On tape longtemps : la ligne en cours reste entre le titre et les outils
    for (let i = 0; i < 14; i++) { await page.keyboard.type('Une ligne de plus.'); await page.keyboard.press('Enter'); }
    await page.keyboard.type('Dernière ligne.');
    await page.waitForTimeout(150);
    const caret = await page.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return [r.top, r.bottom]; });
    const [head, tools] = [await boxOf(page, '#wrTop .wr-line'), await boxOf(page, '#wrTools')];
    assert.ok(caret[0] >= head.bottom - 1 && caret[1] <= tools.top + 1, `ligne ${caret} entre ${head.bottom} et ${tools.top}`);
    // Un message ne cache ni la ligne en cours, ni les outils
    const said = async how => {
      await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
      await how();
      await page.waitForSelector('#toastBox .toast');
      await page.waitForTimeout(300);
      return boxOf(page, '#toastBox .toast');
    };
    const high = await said(() => page.tap('#wrSave'));
    assert.ok(high.top >= head.bottom - 1 && high.bottom <= caret[0] + 1, `message ${JSON.stringify(high)}, ligne à ${caret[0]}`);
    await page.evaluate(() => document.querySelectorAll('.toast').forEach(t => t.remove()));

    // 2. Un panneau s'ouvre dans la place qui reste, sans rien cacher de lui-même
    await page.tap('#wrTools [data-tool="insert"]');
    await page.waitForSelector('#wrPop:not(.hidden)');
    const panel = await boxOf(page, '#wrPop');
    assert.ok(panel.top >= 0 && panel.bottom <= free + 1 && panel.left >= 0 && panel.right <= width, `panneau ${JSON.stringify(panel)}`);
    await page.keyboard.press('Escape');

    // 3. Une note de bas de page s'écrit au-dessus du clavier, et l'appel reste en vue
    await page.tap('#wrTools [data-tool="note"]');
    await page.waitForSelector('#wrFnTray .wr-fnbox');
    await page.keyboard.type('Voir Dupont, 2021.');
    const note = await boxOf(page, '#wrFnTray .wr-fnbox');
    assert.ok(note.top >= head.bottom && note.bottom <= free + 1, `note ${JSON.stringify(note)}`);
    assert.ok((await boxOf(page, '.wr-fnact button:has-text("Terminer")')).bottom <= free + 1);
    await page.tap('.wr-fnact button:has-text("Terminer")');
    await page.waitForSelector('#wrFnTray .wr-fnbox', { state: 'detached' });
    assert.match(JSON.stringify(await edDoc(page)), /Voir Dupont, 2021/);

    // 4. Une photo entre deux paragraphes : toucher sa légende et taper n'avale pas le paragraphe suivant ; elle allonge le chapitre, pas la journée
    await edSave(page);
    await flush(page);
    const before = await docOf(page, uid);
    await edSelect(page, 6, 'Une ligne', true);
    await page.keyboard.press('End');
    const [fc] = await Promise.all([page.waitForEvent('filechooser'), page.tap('#wrTools [data-tool="image"]')]);
    await fc.setFiles([picture('photo.png', 1200, 900)]);
    await page.waitForFunction(() => [...document.querySelectorAll('#wrEditor .wr-fig img')].some(i => i.naturalWidth > 0));
    await page.waitForTimeout(150);
    await page.tap('.wr-fig figcaption');
    await page.keyboard.type('Vue du pont');
    const doc = await edDoc(page);
    const at = doc.findIndex(b => b.type === 'figure');
    assert.deepEqual([doc[at].content.map(t => t.text).join(''), doc[at + 1].content[0].text], ['Vue du pont', 'Une ligne de plus.']);
    await edSave(page);
    await flush(page);
    const after = await docOf(page, uid);
    assert.ok(pagesIn(after, 'c1') >= pagesIn(before, 'c1') + 0.2, `chapitre : ${pagesIn(before, 'c1')} puis ${pagesIn(after, 'c1')} p.`);
    near(dayOf(after), dayOf(before), 0.1, 'la photo n\'est pas une page écrite');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'rien ne déborde');

    // 5. Une question est posée en haut du texte : tant qu'on la voit, le message passe sous elle, au-dessus des outils
    await board(page, false);
    await edChapter(page, 'Méthodologie');
    await page.tap('#viewWrite .wr-text');
    await page.keyboard.insertText(SENT.repeat(2));
    await page.tap('#wrSave');
    await page.waitForSelector('#wrBanner.ask');
    await page.evaluate(() => { document.getElementById('wrScroll').scrollTop = 0; });
    await page.waitForTimeout(150);
    const [asks, bar] = [await boxOf(page, '#wrBanner'), await boxOf(page, '#wrTools')];
    const low = await said(() => page.tap('#wrSave'));
    assert.ok(asks.bottom > head.bottom && low.top >= asks.bottom - 1 && low.bottom <= bar.top + 1, `message ${JSON.stringify(low)}, question ${JSON.stringify(asks)}`);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Éditeur : dialogue d\'un livre, puce refusée, annuler à part, une ligne après un tableau', async () => {
    const open = async (uid, workType) => {
      const plan = Object.assign(ED_PLAN(), { version: 2, workType, writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } });
      const o = await newPage(browser, { user: { uid, email: 'tirets@example.com' }, store: { [`users/${uid}/thesis/main`]: plan } });
      await o.page.goto(BASE);
      await openEditor(o.page);
      await edReady(o.page);
      await o.page.click('#viewWrite .wr-text');
      return o;
    };
    const kinds = async page => (await edDoc(page)).map(b => b.type);
    // Un livre : « - » en début de ligne ouvre une réplique, et la suivante aussi
    const l = await open('u_tir1', 'livre');
    await l.page.keyboard.type('- Tu viens ?');
    await l.page.keyboard.press('Enter');
    await l.page.keyboard.type('- Non.');
    assert.deepEqual(await kinds(l.page), ['paragraph', 'paragraph']);
    assert.match(await edText(l.page), /^—\s?Tu viens\s\?\s+—\s?Non\.\s*$/);
    assert.deepEqual(l.page._errors, []);
    await l.ctx.close();
    // Ailleurs : une puce ; annulée, elle rend le tiret, et la suite de la phrase n'est pas perdue
    const t = await open('u_tir2', 'these');
    await t.page.keyboard.type('- ');
    assert.equal((await kinds(t.page))[0], 'bullet_list');
    await t.page.keyboard.press('Control+z');
    assert.deepEqual([await kinds(t.page), (await edText(t.page)).trimEnd()], [['paragraph'], '-']);
    await t.page.keyboard.type('Oui, disait-il.');
    assert.match(await edText(t.page), /^-\s?Oui, disait-il\./);
    // Un tableau collé au titre suivant : il reste une ligne pour écrire entre les deux
    await t.page.keyboard.press('Enter');
    await t.page.keyboard.type('## La suite');
    await edSelect(t.page, 0, 'il.', true);
    await t.page.keyboard.press('End');
    await t.page.click('#wrTools [data-tool="insert"]');
    await t.page.click('#wrPop [data-tool="table"]');
    await t.page.click('.wr-size-g button:nth-child(11)');
    await t.page.waitForSelector('#viewWrite .wr-table');
    assert.deepEqual((await kinds(t.page)).slice(0, 4), ['paragraph', 'table', 'paragraph', 'heading']);
    assert.deepEqual(t.page._errors, []);
    await t.ctx.close();
  });

  await test('Éditeur au téléphone : la page grossie par l\'iPhone garde ses outils, et couché le texte reste lisible', async () => {
    const uid = 'u_kbz';
    const plan = ED_PLAN();
    plan.writer = { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } };
    for (const [width, height, kb, zoom] of [[390, 844, 335, 1.16], [915, 412, 195, 1]]) {
      const { ctx, page } = await newPage(browser, { viewport: { width, height }, touch: true, user: { uid, email: 'zoom@example.com' }, store: { [`users/${uid}/thesis/main`]: clone(plan) } });
      await page.addInitScript(([h, z]) => {
        const real = window.visualViewport;
        const fake = new EventTarget();
        let up = false;
        for (const k of ['width', 'offsetTop', 'offsetLeft', 'pageTop', 'pageLeft']) Object.defineProperty(fake, k, { get: () => real[k] });
        Object.defineProperty(fake, 'scale', { get: () => (up ? z : 1) });
        Object.defineProperty(fake, 'height', { get: () => (up ? (real.height - h) / z : real.height) });
        Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
        window.__board = on => { up = on; fake.dispatchEvent(new Event('resize')); };
      }, [kb, zoom]);
      await page.goto(BASE);
      await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
      await page.click(width > 899 ? '.sidebar [data-view="write"]' : '.tabbar [data-view="write"]');
      await edOpen(page);
      await edReady(page);
      // Aucun champ sous 16 px : l'iPhone n'a pas de raison de grossir la page
      if (width < 900) {
        await page.evaluate(() => writeDo('find', true));
        for (const sel of ['#wrEditor', '.wr-find .form-control']) assert.ok(await page.$eval(sel, el => parseFloat(getComputedStyle(el).fontSize)) >= 16, `${sel} : 16 px au moins`);
        await page.evaluate(() => writeDo('find', false));
      }
      await page.tap('#viewWrite .wr-text');
      await board(page);
      await page.keyboard.type('Une ligne.');
      await page.waitForTimeout(150);
      const free = Math.round((height - kb) / zoom);
      const caret = await page.evaluate(() => { const r = getSelection().getRangeAt(0).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; });
      const head = await boxOf(page, '#wrTop .wr-line');
      assert.ok((await boxOf(page, '#wrTools')).bottom <= free + 1, `les outils restent au-dessus du clavier (${width} × ${height})`);
      assert.ok(caret[0] >= head.bottom - 1 && caret[1] <= free + 1, `la ligne en cours se voit : ${caret} entre ${head.bottom} et ${free}`);
      if (height <= 480) assert.equal(await page.isVisible('.wr-status'), false, 'couché, les compteurs laissent leur place au texte');
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  for (const [width, height, kb] of [[390, 844, 335], [360, 640, 260]]) await test(`Fenêtres au téléphone, clavier ouvert (${width} × ${height}) : le champ que l'on touche reste en vue`, async () => {
    const uid = 'u_kbf';
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, workType: 'memoire', trackedSince: addDays(TODAY, -20), activity: { [TODAY]: 2 } });
    const { ctx, page } = await newPage(browser, { viewport: { width, height }, touch: true, user: { uid, email: 'champ@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await withBoard(page, kb);
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    for (const [open, fields] of [['openDocxModal', ['#gdocUrl']], ['openLogModal', ['#logPages', '#logNote']], ['openProjectModal', ['#pmName', '#pmTotal', '#pmGoal']]]) {
      await page.evaluate(f => { window[f](); }, open);
      for (const sel of fields) {
        await page.$eval(sel, el => { for (let d = el.closest('details'); d; d = d.parentElement.closest('details')) d.open = true; el.scrollIntoView({ block: 'end' }); el.focus(); });
        await board(page);
        await page.waitForTimeout(450);
        const b = await page.$eval(sel, el => {
          const r = el.getBoundingClientRect();
          const at = y => document.elementFromPoint(r.left + r.width / 2, y);
          return { top: r.top, bottom: r.bottom, clear: [r.top + 3, (r.top + r.bottom) / 2, r.bottom - 3].every(y => at(y) === el || el.contains(at(y))) };
        });
        assert.ok(b.top >= 0 && b.bottom <= height - kb + 0.5 && b.clear, `${sel} : ${JSON.stringify(b)}`);
        await board(page, false);
      }
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('.modal-overlay:not(.hidden)'));
    }
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Promo au téléphone, clavier ouvert : « Publier » et la réponse restent visibles, un seul message à la fois', async () => {
    const { store } = feedStore();
    const uid = 'u_kbp';
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, workType: 'memoire', trackedSince: addDays(TODAY, -20), activity: { [TODAY]: 2 } });
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'tel@example.com' },
      store: { [`users/${uid}/thesis/main`]: doc, ...store, [`profiles/${uid}`]: fellow('Virgule Tenace', { v: 2, kind: 'memoire', cg: 1, pct: 37, weekPages: 4, streak: 5 }) }, config: { promo: true, social: true } });
    await withBoard(page, 335);
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    await page.tap('#tabPromo');
    await page.waitForSelector('#viewPromo:not(.hidden) .post');
    await page.tap('#promoText');
    await board(page);
    const seen = async sel => { const b = await boxOf(page, sel); assert.ok(b.top >= 0 && b.bottom <= 844 - 335 + 0.5, `${sel} : ${JSON.stringify(b)}`); };
    await seen('#promoText'); await seen('#promoSend');
    // Le message s'allonge : le bouton ne repasse pas sous le clavier
    await page.keyboard.type('Première semaine ici. '.repeat(9));
    await seen('#promoSend');
    await page.tap('#promoSend');
    await toastSeen(page, /Publié dans le fil/);
    // Une autre aussitôt : refusée ; un seul message à la fois, et il ne couvre pas le champ où l'on écrit
    await page.tap('#promoText');
    await page.keyboard.type('Et encore une.');
    await page.tap('#promoSend');
    await toastSeen(page, /secondes/);
    assert.equal((await toasts(page)).length, 1);
    const [msg, form] = [await boxOf(page, '.toast'), await boxOf(page, '#promoCompose')];
    assert.ok(msg.bottom <= form.top || msg.top >= form.bottom, `message ${JSON.stringify(msg)}, champ ${JSON.stringify(form)}`);
    await board(page, false);
    await page.tap('#promoFeed .post >> nth=1 >> .post-talk');
    await page.waitForSelector('#talkModal:not(.hidden) #tkForm');
    await page.tap('#tkForm textarea');
    await board(page);
    await seen('#tkForm');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  // Le tableau de bord : des chiffres justes, que l'on corrige là où on les lit
  const shelfPlan = (written, extra = {}) => ({ version: 2, workType: 'memoire', documentTitle: 'Les haies du bocage', writingDays: [0, 1, 2, 3, 4, 5, 6], journal: {}, activity: {}, ...extra,
    chapters: [['c1', 'Introduction', 20], ['c2', 'État de l\'art', 60], ['c3', 'Méthode', 40]].map(([id, title, targetPages], i) => ({ id, title, expanded: true, targetPages, writtenPages: written[i], subsections: [] })) });

  await test('Premiers jours sans reproche ; ensuite, un verdict tiré du calendrier, qui ne change pas pour une page', async () => {
    const C = await import(path.join(DIR, '..', 'core.js'));
    const open = async (doc, opts = {}) => {
      const m = await newPage(browser, { user: { uid: 'u_debuts', email: 'debuts@example.com' }, store: { 'users/u_debuts/thesis/main': doc }, ...opts });
      await m.page.goto(BASE);
      await m.page.waitForSelector('.chapter-card');
      return m;
    };
    const every = (from, to, pages) => Object.fromEntries(Array.from({ length: from - to + 1 }, (_, i) => [addDays(TODAY, -from + i), pages]));
    // Quatre jours de suivi, une date proche : personne n'est « en retard », on dit la date et ce que la journée demande
    let m = await open(shelfPlan([2, 0, 0], { trackedSince: addDays(TODAY, -4), deadline: addDays(TODAY, 100), activity: every(4, 1, 0.5) }));
    const [first, when] = await heroSays(m.page);
    assert.equal(first, 'C\'est parti.');
    assert.match(when, /^Rendu le .+, avec 2 semaines pour relire\.$/);
    assert.doesNotMatch(await m.page.textContent('#hero'), /retard|avance/);
    assert.match(await said(m.page, 'tdSay'), /à écrire\.$/);
    // Le bouton du jour ne bouge pas sous le doigt quand la phrase change
    const top = () => m.page.$eval('#tdPrimary', e => Math.round(e.getBoundingClientRect().top + scrollY));
    const [before, at] = [await said(m.page, 'tdSay'), await top()];
    await m.page.click('#tdPrimary');
    assert.notEqual(await said(m.page, 'tdSay'), before);
    assert.equal(await top(), at);
    await m.ctx.close();
    // Ce qui se lit fait foi : 0,46 page s'affiche « 0,5 », et une demi-page demandée est faite
    const small = shelfPlan([10, 0, 0], { trackedSince: addDays(TODAY, -3), deadline: addDays(TODAY, 100), dailyGoal: 0.5, activity: { [TODAY]: 0.46 } });
    small.chapters.length = 1;
    m = await open(small);
    assert.equal(await said(m.page, 'tdSay'), 'C\'est fait : 0,5 page.');
    assert.equal(await m.page.locator('.due-chip:not(:empty)').count(), 0, 'un seul chapitre : sa date est celle du travail, déjà en haut');
    await m.ctx.close();
    // Un rapport court : le temps de relire se réduit avec la durée qui reste
    m = await open({ ...shelfPlan([0, 0, 0], { trackedSince: TODAY, deadline: addDays(TODAY, 20) }), workType: 'rapport' });
    assert.match((await heroSays(m.page))[1], /^Rendu le .+, dans 20 jours\.$/);
    await openDue(m.page);
    assert.match((await m.page.textContent('#dueEnd')).replace(/\s+/g, ' '), /, puis 4 jours pour relire\.$/);
    await m.ctx.close();

    // Un calendrier commencé il y a trente jours : cent jours pour finir, soixante pages écrites à ce jour sur cent vingt
    const line = { from: addDays(TODAY, -30), gap: 0, total: 120, days: 100, end: addDays(TODAY, 69), was: null };
    const since = pages => shelfPlan([20, 40, 0], { trackedSince: addDays(TODAY, -60), deadline: addDays(TODAY, 83), marginDays: 14, marginSet: true, route: line, activity: every(60, 1, pages) });
    const cases = [
      // Une page par jour : trente écrites, vingt-sept attendues
      [since(1), /^\d+(,\d)? pages d'avance\.$/],
      // À peu près ce qu'il fallait : ni avance ni retard, même s'il manque une ou deux pages
      [since(0.85), /^Vous êtes dans les temps\.$/],
      // Une demi-page par jour : le retard se dit en pages, et ce qu'il faut désormais
      [since(0.5), /^\d+ pages de retard, et c'est rattrapable\.$/],
      // Presque rien : ce rythme n'y suffira pas, et l'on propose de regarder ses options
      [since(0.1), /^À ce rythme, le .+ ne suffira pas\.$/],
    ];
    for (const [doc, says] of cases) {
      m = await open(doc);
      const [now] = await heroSays(m.page);
      assert.match(now, says);
      const st = C.standing(doc, C.forecast(doc, { total: 120, written: written(doc) }, TODAY), TODAY);
      assert.equal(await m.page.getAttribute('#hero', 'data-is'), st.is);
      await m.page.click('#tdPrimary');
      const [then] = await heroSays(m.page);
      if (st.is === 'ahead' || st.is === 'late') assert.match(then, says, 'une page ne renverse pas la réponse');
      else assert.equal(then, now, 'une page ne renverse pas la réponse');
      assert.deepEqual(m.page._errors, []);
      await m.ctx.close();
    }
  });

  await test('Tableau de bord au téléphone : total d\'un toucher, demi-pages, « Annuler », beaucoup de pages d\'un coup, journée corrigée', async () => {
    const uid = 'u_gestes';
    const Y = addDays(TODAY, -1);
    const doc = shelfPlan([6, 28, 12], { trackedSince: addDays(TODAY, -60), activity: Object.fromEntries(Array.from({ length: 60 }, (_, i) => [addDays(TODAY, -i - 1), 0.5])) });
    doc.activity[Y] = 12;
    doc.journal[Y] = [{ p: 12, s: 'c3', n: 'Grande journée', m: 0, t: '18:00' }];
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'gestes@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const last = async () => { await flush(page); return docOf(page, uid); };
    const plain = async sel => (await page.textContent(sel)).replace(/\s+/g, ' ').trim();
    const type = async (id, value) => { await page.tap(`#win-${id}`); await page.keyboard.type(value); await page.keyboard.press('Tab'); };
    // La fenêtre glisse depuis le bas : on la mesure une fois posée
    const seen = async sel => { await page.waitForTimeout(400); const b = await boxOf(page, sel); assert.ok(b.top >= 0 && b.bottom <= 844.5, `${sel} : ${JSON.stringify(b)}`); };
    assert.match(await page.textContent('#tdCap'), /Méthode/, 'rien de touché sur cet appareil : la dernière partie commencée et pas finie');

    // 1. Le nombre total, là où on le lit. Ce qui reste à écrire se partage la différence, et cela s'annule
    await page.tap('#sTotalBtn');
    await page.waitForSelector('#totalModal:not(.hidden)');        // le clic du doigt peut arriver un instant plus tard
    assert.equal(await page.inputValue('#totalInput'), '120');
    await page.fill('#totalInput', '90');
    await page.tap('#totalModal >> text=Enregistrer');
    await toastSeen(page, /^Objectif\s: 90 pages\. Ce qui reste à écrire se partage la différence\./);
    assert.deepEqual((await last()).chapters.map(c => c.targetPages), [14, 47, 29], 'chacun selon ce qu\'il lui reste à écrire');
    await page.tap('.toast .toast-act >> text=Annuler');
    assert.deepEqual((await last()).chapters.map(c => c.targetPages), [20, 60, 40]);

    // 2. « J'ai écrit » : par demi-pages, on voit d'avance ce que cela change ; l'enregistrement s'annule
    await page.tap('#tdCap');
    await page.waitForSelector('#logModal:not(.hidden)');
    await page.tap('#logModal .stepper button >> nth=1');
    assert.equal(await page.inputValue('#logPages'), '1,5');
    assert.equal(await plain('#logHintTxt'), '« Méthode » passera de 12 à 13,5 pages.');
    await page.tap('#logModal >> text=Enregistrer');
    await toastSeen(page, /^\+1,5\spage notée/);
    let d = await last();
    assert.deepEqual([d.chapters[2].writtenPages, d.activity[TODAY]], [13.5, 1.5]);
    assert.equal(await page.inputValue('#win-c3'), '13,5', 'une virgule, comme on l\'écrit');
    await page.tap('.toast .toast-act');
    d = await last();
    assert.deepEqual([d.chapters[2].writtenPages, d.activity[TODAY] || 0, (d.journal[TODAY] || []).length], [12, 0, 0]);

    // 3. Beaucoup de pages en moins : d'où viennent-elles ? La personne le dit, le Journal ne devine pas
    const answers = () => page.$$eval('#whenActs button', bs => bs.map(b => b.textContent.replace(/\s+/g, ' ').trim()));
    const answer = text => page.tap(`#whenActs button:has-text("${text}")`);
    await type('c3', '1,2');
    await page.waitForSelector('#whenModal:not(.hidden)');
    assert.equal(await plain('#whenTitle'), '10,8 pages de moins : que s\'est-il passé ?');
    assert.deepEqual(await answers(), ['C\'était une erreur d\'hier12 pages notées ce jour-là', 'Je les ai coupées aujourd\'hui', 'Une erreur plus ancienneVos journées ne changent pas'],
      'les jours d\'une demi-page ne peuvent pas être l\'erreur : ils ne sont pas proposés');
    await seen('#whenActs button >> nth=2');
    await answer('C\'était une erreur d\'hier');
    await toastSeen(page, /^Hier passe de 12 à 1,2\spage\./);
    d = await last();
    assert.deepEqual([d.chapters[2].writtenPages, d.activity[Y], d.journal[Y][0].p, d.journal[Y][0].n, d.activity[TODAY] || 0], [1.2, 1.2, 1.2, 'Grande journée', 0]);
    assert.ok(!(d.cuts || {})[TODAY], 'rien n\'a été coupé');

    // 4. Une saisie ordinaire ne demande rien ; dix pages d'un coup, si : écrites aujourd'hui, ou avant ?
    await type('c1', '7,5');
    assert.equal(await page.isVisible('#whenModal'), false);
    d = await last();
    assert.deepEqual([d.chapters[0].writtenPages, d.activity[TODAY]], [7.5, 1.5]);
    await type('c1', '17,5');
    await page.waitForSelector('#whenModal:not(.hidden)');
    assert.deepEqual([await plain('#whenTitle'), await answers()], ['Quand avez-vous écrit ces 10 pages ?', ['Aujourd\'hui', 'Avant']]);
    await answer('Avant');
    await toastSeen(page, /^10\spages dans votre plan, sans compter pour aujourd'hui\.$/);
    d = await last();
    assert.deepEqual([d.chapters[0].writtenPages, d.activity[TODAY]], [17.5, 1.5], 'le plan suit, pas la journée');
    // Fenêtre fermée sans répondre : rien de plus, les pages restent à aujourd'hui
    await type('c2', '40');
    await page.waitForSelector('#whenModal:not(.hidden)');
    await page.keyboard.press('Escape');
    d = await last();
    assert.deepEqual([d.chapters[1].writtenPages, d.activity[TODAY]], [40, 13.5]);
    // Vingt en moins : la journée rend les douze qu'elle venait de recevoir ; les huit autres, coupées, se disent à part
    await type('c2', '20');
    await page.waitForSelector('#whenModal:not(.hidden)');
    assert.deepEqual([await plain('#whenTitle'), await answers()], ['8 pages de moins : que s\'est-il passé ?', ['Je les ai coupées aujourd\'hui', 'Une erreur plus ancienneVos journées ne changent pas']]);
    await answer('Je les ai coupées');
    d = await last();
    assert.deepEqual([d.chapters[1].writtenPages, d.activity[TODAY], d.cuts[TODAY]], [20, -6.5, 8]);
    assert.match(await said(page, 'tdSay'), /1,5 page/, 'ce qu\'on coupe n\'efface pas ce qu\'on a écrit');

    // 5. Un jour passé se corrige depuis « Défis » : la partie notée ce jour-là est proposée, l'effet se lit avant, et cela s'annule
    await openAgenda(page, Y);
    await page.tap('#agDay [data-ag="form"][data-v="pages"]');
    assert.equal(await page.inputValue('#agPages'), '1,2');
    assert.deepEqual(await page.$eval('#agPart', s => [s.selectedOptions[0].textContent, s.options.length]), ['Méthode', 4], 'les trois parties, et « ne pas toucher au plan »');
    await page.fill('#agPages', '3');
    assert.equal(await plain('#agFixSaid'), '« Méthode » passera de 1,2 à 3 pages, et le total de 38,7 à 40,5.');
    await page.keyboard.press('Enter');
    await toastSeen(page, /^Hier passe de 1,2 à 3\spages, «\sMéthode\s» de 1,2 à 3\./);
    d = await last();
    assert.deepEqual([d.activity[Y], d.journal[Y].reduce((n, e) => n + e.p, 0), d.chapters[2].writtenPages], [3, 3, 3]);
    assert.match(await plain('#agDay'), /3 p\. ?écrites/);
    await page.tap('.toast .toast-act');
    d = await last();
    assert.deepEqual([d.activity[Y], d.journal[Y][0].p, d.chapters[2].writtenPages], [1.2, 1.2, 1.2]);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Corriger : un seul endroit pour la journée et le plan, des pages à retirer, un document plus court prévient', async () => {
    const uid = 'u_corr';
    const part = (id, title, targetPages, writtenPages) => ({ id, title, expanded: false, targetPages, writtenPages, subsections: [] });
    const doc = { chapters: [part('c1', 'Introduction', 40, 20), part('c2', 'État de l\'art', 60, 55), part('c3', 'Méthodologie et terrain', 60, 48), part('c4', 'Discussion', 60, 5)],
      activity: {}, journal: {}, trackedSince: addDays(TODAY, -40), deadline: addDays(TODAY, 200), daysPerWeek: 7 };
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'corrige@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const last = async () => { await flush(page); return docOf(page, uid); };
    const plain = async sel => (await page.textContent(sel)).replace(/\s+/g, ' ').trim();
    const now = async () => { const d = await last(); return [d.chapters[3].writtenPages, d.activity[TODAY] || 0]; };

    // 1. Deux pages ajoutées d'un geste, une de trop : « Corriger » la retire de la journée et de sa partie, en une fois
    await page.tap('#tdPrimary');
    await page.tap('#tdPrimary');
    assert.deepEqual(await now(), [7, 2]);
    await openAgenda(page, TODAY);
    await page.tap('#agDay [data-ag="form"][data-v="pages"]');
    assert.equal(await page.$eval('#agPart', s => s.selectedOptions[0].textContent), 'Discussion');
    await page.fill('#agPages', '1');
    await page.keyboard.press('Enter');
    await toastSeen(page, /^Aujourd'hui passe de 2 à 1\spage, «\sDiscussion\s» de 7 à 6\./);
    assert.deepEqual(await now(), [6, 1]);
    // La journée seule, si on le demande
    await page.tap('#agDay [data-ag="form"][data-v="pages"]');
    await page.selectOption('#agPart', '');
    await page.fill('#agPages', '2');
    assert.equal(await plain('#agFixSaid'), 'Votre plan ne change pas.');
    await page.keyboard.press('Enter');
    await toastSeen(page, /^Aujourd'hui passe de 1 à 2\spages\. Votre plan ne change pas\./);
    assert.deepEqual(await now(), [6, 2]);

    // 2. Là où l'on ajoute, on retire aussi : « − » passe sous zéro, dit ce que cela change, et s'arrête aux pages qui existent
    await backHome(page);
    await page.tap('#tdCap');
    await page.waitForSelector('#logModal:not(.hidden)');
    for (let i = 0; i < 4; i++) await page.tap('#logModal .stepper button >> nth=0');
    assert.equal(await page.inputValue('#logPages'), '−1');
    assert.deepEqual([await plain('#logTitle'), await plain('#logPagesLbl')], ['Retirer des pages', 'Pages à retirer']);
    assert.equal(await plain('#logHintTxt'), '« Discussion » passera de 6 à 5 pages, et aujourd\'hui de 2 à 1.');
    await page.screenshot({ path: path.join(SHOTS, 'corriger-retirer.png') });
    await page.tap('#logModal >> text=Enregistrer');
    await toastSeen(page, /^1\spage en moins sur «\sDiscussion\s», et dans votre journée\./);
    assert.deepEqual(await now(), [5, 1]);
    await page.tap('.toast .toast-act');
    assert.deepEqual(await now(), [6, 2]);
    await page.tap('#tdCap');
    await page.waitForSelector('#logModal:not(.hidden)');
    assert.deepEqual([await plain('#logTitle'), await page.inputValue('#logPages')], ['J\'ai écrit', '1']);
    await page.fill('#logPages', '-50');
    assert.equal(await plain('#logHintTxt'), '« Discussion » passera de 6 à 0 page, et aujourd\'hui de 2 à 0.');
    await page.fill('#logPages', '0');
    for (let i = 0; i < 16; i++) await page.tap('#logModal .stepper button >> nth=0');
    assert.equal(await page.inputValue('#logPages'), '−6');
    await page.keyboard.press('Escape');

    // 3. « − » dans le plan dit qu'il change aussi la journée : personne ne va la corriger une seconde fois
    await page.tap('#ch-c4 .pg-btn >> nth=0');
    await toastSeen(page, /^−1\spage · Discussion \(aujourd'hui\s:\s1\sp\.\)/);
    assert.deepEqual(await now(), [5, 1]);

    // 4. Un document de dix pages face à un plan qui en compte cent vingt-huit : on l'annonce avant de le faire
    await sendDocx(page, 'these.docx');
    await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    const note = await plain('#docxTotalNote');
    const m = /^Votre plan passera de 128 à (\d+) pages\. Si ce document ne contient qu'une partie de votre texte, choisissez « Un chapitre de mon plan »\.$/.exec(note);
    assert.ok(m && Number(m[1]) < 30, note);
    assert.equal(await page.isVisible('#docxCountRow'), false, 'rien n\'a été retiré aujourd\'hui');
    const pairs = await page.$$eval('#docxRows .dx-ch', rs => rs.map(r => [r.querySelector('.dx-title').textContent, r.querySelector('select') ? r.querySelector('select').selectedOptions[0].textContent : '']));
    assert.equal(pairs.find(p => /Méthodologie/.test(p[0]))[1], '→ Méthodologie et terrain', JSON.stringify(pairs));
    // Sur un téléphone, une seule chose défile : la feuille
    assert.ok(await page.$eval('#docxRows', el => el.scrollHeight - el.clientHeight) <= 1);
    await page.screenshot({ path: path.join(SHOTS, 'corriger-document.png') });
    await page.click('#docxApply');
    await page.waitForSelector('#docxModal.hidden', { state: 'attached' });
    const d = await last();
    assert.equal(written(d), Number(m[1]), 'le total annoncé est bien celui du plan');
    assert.equal(d.activity[TODAY], 1, 'la journée n\'y perd rien');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  // Trois profils simulés sur sept ont faussé leur semaine en corrigeant une page : le plan reprenait la page à aujourd'hui
  await test('Corriger une page d\'un autre jour : la semaine, le jour, la partie et le total restent d\'accord', async () => {
    const uid = 'u_juste';
    const [MO, TU, WE, TH] = ['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17'];
    const part = (id, title, targetPages, writtenPages) => ({ id, title, expanded: false, targetPages, writtenPages, subsections: [] });
    const doc = { chapters: [part('c1', 'Introduction', 8, 5), part('c2', 'Cadre théorique', 25, 12), part('c3', 'Terrain', 20, 4)],
      activity: { [MO]: 1, [TU]: 3, [WE]: 1 }, trackedSince: '2026-12-01', daysPerWeek: 7,
      journal: { [MO]: [{ p: 1, s: 'c2', n: '', m: 0, t: '18:00' }], [TU]: [{ p: 3, s: 'c2', n: '', m: 0, t: '18:00' }], [WE]: [{ p: 1, s: 'c3', n: '', m: 0, t: '18:00' }] } };
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'juste@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.clock.install({ time: new Date(`${TH}T10:00:00+01:00`) });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    const last = async () => { await page.clock.runFor(1200); await flush(page); return docOf(page, uid); };
    const plain = async sel => (await page.textContent(sel)).replace(/\s+/g, ' ').trim();
    const facts = async () => { const d = await last(); return [d.chapters.map(c => c.writtenPages), [MO, TU, WE, TH].map(k => d.activity[k] || 0), ((await plain('#tdWeek')).match(/^\d+(,\d)?/) || ['0'])[0]]; };
    const cells = () => page.$$eval('#weekDays .wk-day', ds => ds.map(x => parseFloat(((x.textContent.match(/\d+(,\d)?/g) || ['0'])[0]).replace(',', '.'))));
    assert.deepEqual(await facts(), [[5, 12, 4], [1, 3, 1, 0], '5']);
    const aim = await plain('#tdCap');

    const answers = () => page.$$eval('#whenActs button', bs => bs.map(b => b.textContent.replace(/\s+/g, ' ').trim()));
    const type = async (id, value) => { await page.tap(`#win-${id}`); await page.keyboard.type(value); await page.keyboard.press('Tab'); };

    // 1. « − » dans le plan : le total baisse, aucune journée ne bouge sans qu'on le demande
    await page.tap('#ch-c3 .pg-btn >> nth=0');
    await toastSeen(page, /^«\sTerrain\s»\s: 3\spages\. Vos journées ne changent pas\./);
    assert.deepEqual(await facts(), [[5, 12, 3], [1, 3, 1, 0], '5'], 'rien n\'est repris à aujourd\'hui');
    // Le jour de l'erreur, en deux touchers
    await page.tap('.toast >> text=Corriger un jour');
    await page.waitForSelector('#whenModal:not(.hidden)');
    assert.equal(await plain('#whenTitle'), '1 page de moins : que s\'est-il passé ?');
    assert.deepEqual(await answers(), ['C\'était une erreur d\'hier1 page notée ce jour-là', 'Je l\'ai coupée aujourd\'hui', 'Une erreur plus ancienneVos journées ne changent pas']);
    await page.tap('#whenActs button >> nth=0');
    await toastSeen(page, /^Hier passe de 1 à 0\spage\./);
    assert.deepEqual(await facts(), [[5, 12, 3], [1, 3, 0, 0], '4']);
    // Un nombre tapé dans une autre partie : seul mardi avait reçu au moins deux pages pour elle
    await type('c2', '10');
    await page.waitForSelector('#whenModal:not(.hidden)');
    assert.equal(await plain('#whenTitle'), '2 pages de moins : que s\'est-il passé ?');
    assert.equal((await answers())[0], 'C\'était une erreur du mardi 15 décembre3 pages notées ce jour-là');
    assert.equal((await answers()).length, 3, 'lundi n\'en avait reçu qu\'une');
    await still(page, 'corriger-quel-jour.png');
    await page.tap('#whenActs button >> nth=0');
    await toastSeen(page, /^Mardi 15\sdécembre passe de 3 à 1\spage\./);
    assert.deepEqual(await facts(), [[5, 10, 3], [1, 1, 0, 0], '2']);
    const shown = await cells();
    assert.equal(shown.reduce((a, b) => a + b, 0), 2, `la semaine est la somme de ses cases : ${shown}`);
    assert.equal(await plain('#tdCap'), aim, '« +1 page » vise toujours la partie que l\'on écrit, pas celle que l\'on corrige');

    // 2. Depuis le calendrier : un seul geste, et l'on sait avant ce qu'il fait
    await openAgenda(page, TU);
    assert.match(await plain('#agDay .ag-done'), /^1 p\. ?écrite ?Cadre théorique/, 'le jour dit où l\'on a écrit');
    await page.tap('#agDay [data-ag="form"][data-v="pages"]');
    assert.equal(await page.$eval('#agPart', s => s.selectedOptions[0].textContent), 'Cadre théorique');
    await page.fill('#agPages', '2');
    assert.equal(await plain('#agFixSaid'), '« Cadre théorique » passera de 10 à 11 pages, et le total de 18 à 19.');
    await page.selectOption('#agPart', 'c1');
    assert.equal(await plain('#agFixSaid'), '« Introduction » passera de 5 à 6 pages, et le total de 18 à 19.');
    await page.selectOption('#agPart', 'c2');
    await still(page, 'corriger-un-jour.png');
    const nav = await boxOf(page, '.tabbar');
    assert.ok((await boxOf(page, '#agDay form .btn-dark')).bottom <= nav.top, '« Corriger » est à l\'écran, au-dessus de la barre du bas');
    await page.tap('#agDay >> text=Corriger >> nth=-1');
    await toastSeen(page, /^Mardi 15\sdécembre passe de 1 à 2\spages, «\sCadre théorique\s» de 10 à 11\./);
    assert.deepEqual(await facts(), [[5, 11, 3], [1, 2, 0, 0], '3']);

    // 3. Le bon nombre, le mauvais jour : les pages déménagent, le plan ne bouge pas
    await page.tap('#agDay [data-ag="form"][data-v="pages"]');
    await page.tap('#agDay >> text=Ces pages sont d\'un autre jour');
    await still(page, 'changer-de-jour.png');
    assert.equal(await page.inputValue('#agMoveTo'), MO, 'la veille est proposée');
    await page.tap('#agDay >> text=Déplacer');
    await toastSeen(page, /^Lun\. 14\sdéc\.\s: 3\spages\. Votre plan ne change pas\./);
    assert.deepEqual(await facts(), [[5, 11, 3], [3, 0, 0, 0], '3']);
    await page.tap('.toast >> text=Annuler');
    assert.deepEqual(await facts(), [[5, 11, 3], [1, 2, 0, 0], '3']);

    // 4. « 1 », puis « 12 » : la journée reçoit l'écart, pas les étapes de la frappe
    await backHome(page);
    await type('c2', '12');
    assert.deepEqual(await facts(), [[5, 12, 3], [1, 2, 0, 1], '4']);
    // Trois de moins : aujourd'hui rend la page qu'il venait de recevoir, le reste se demande. Fermer sans répondre ne change aucun jour
    await type('c2', '9');
    await page.waitForSelector('#whenModal:not(.hidden)');
    assert.equal(await plain('#whenTitle'), '2 pages de moins : que s\'est-il passé ?');
    await page.keyboard.press('Escape');
    assert.deepEqual(await facts(), [[5, 9, 3], [1, 2, 0, 0], '3']);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Compter une fois : noté au téléphone puis relu dans le fichier, trouvé à l\'ouverture d\'un Google Doc (« C\'était hier »), un jour complété après coup', async () => {
    // 1. Une page notée à la main dans une partie que le fichier contient, deux dans une autre qu'il ne contient pas
    const uid = 'u_unefois';
    const Y = addDays(TODAY, -1);
    const a = await newPage(browser, { user: { uid, email: 'unefois@example.com' } });
    {
      const { ctx, page } = a;
      await page.goto(BASE);
      await page.waitForSelector('.onboarding');
      await page.evaluate(() => { window.showOpenFilePicker = undefined; });
      await sendDocx(page, 'these.docx');
      await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
      await page.click('#docxApply');
      await page.waitForSelector('.chapter-card');
      await page.fill('#addChapterInput', 'Annexes');
      await page.press('#addChapterInput', 'Enter');
      await flush(page);
      let d = await docOf(page, uid);
      const terrain = d.chapters[2].subsections[0].id;
      const annexes = d.chapters[4].id;
      await page.evaluate(([t, x]) => { window.stepPages(t, 1); window.stepPages(x, 1); window.stepPages(x, 1); }, [terrain, annexes]);
      await flush(page);
      d = await docOf(page, uid);
      assert.equal(d.activity[TODAY], 3);
      await sendDocx(page, 'these_v2.docx', 'these.docx');
      await toastSeen(page, /these\.docx synchronisé\s: \+0,3\sp\. aujourd'hui \(et 1\sp\. déjà notée à la main\)/, 15000);
      await flush(page);
      d = await docOf(page, uid);
      assert.equal(d.activity[TODAY], 3.3, 'les 600 mots font 1,3 page, dont une déjà notée ; les annexes ne sont pas dans ce fichier');
      assert.equal(written(d), 13, 'le plan suit le fichier (11), et garde les annexes (2)');
      // Une fois vues, ces pages ne servent plus : la suite compte entière
      await sendDocx(page, 'these_v3.docx', 'these.docx');
      await page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
      await page.click('#docxApply');
      await page.waitForSelector('#docxModal.hidden', { state: 'attached' });
      await flush(page);
      d = await docOf(page, uid);
      assert.equal(d.activity[TODAY], 4.39);
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }

    // 2. Un Google Doc, écrit hier soir pendant que le Journal était fermé
    const ID = '1ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210-_ZyXw';
    const KEY = 'g_' + ID.toLowerCase().replace(/[^a-z0-9]/g, '_');
    const who = { uid: 'u_hier', email: 'hier@example.com' };
    const { remote, serve } = gdocRemote(ID);
    const b = await newPage(browser, { user: who });
    await serve(b.ctx);
    await b.page.goto(BASE);
    await b.page.waitForSelector('.onboarding');
    await b.page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await b.page.evaluate(() => window.openDocxModal());
    await b.page.fill('#gdocUrl', `https://docs.google.com/document/d/${ID}/edit`);
    await b.page.click('#gdocBox button');
    await b.page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 20000 });
    await b.page.click('#docxApply');
    await b.page.waitForSelector('.chapter-card');
    await flush(b.page);
    const before = await docOf(b.page, who.uid);
    await b.ctx.close();
    before.docFiles[KEY].at = Y;
    for (const e of before.syncLog) { e.t = `${Y}T18:00`; e.d = Y; }
    before.trackedSince = addDays(TODAY, -9);
    before.activity = { [Y]: 0.5 };
    Object.assign(remote, { file: 'these_v2.docx', pages: 16, shift: 1 });
    const c = await newPage(browser, { user: who, store: { [`users/${who.uid}/thesis/main`]: before }, viewport: { width: 390, height: 844 }, touch: true });
    await serve(c.ctx);
    await c.page.goto(BASE);
    await c.page.waitForSelector('#tdFound:not(.hidden)', { timeout: 25000 });
    const plain = async sel => (await c.page.textContent(sel)).replace(/\s+/g, ' ').trim();
    assert.equal(await plain('#tdFoundTxt'), '1,5 page de plus depuis votre dernier passage, comptée aujourd\'hui.');
    await flush(c.page);
    let d = await docOf(c.page, who.uid);
    assert.deepEqual([d.activity[Y], d.activity[TODAY]], [0.5, 1.49]);
    await still(c.page, 'trouve-a-l-ouverture.png');
    await c.page.tap('#tdFound button');
    await toastSeen(c.page, /^Hier\s: 2\spages\./);
    await flush(c.page);
    d = await docOf(c.page, who.uid);
    assert.deepEqual([d.activity[Y], d.activity[TODAY], d.syncLog[d.syncLog.length - 1].d], [1.99, 0, Y]);
    assert.equal(await c.page.isVisible('#tdFound'), false);
    // Compléter un jour passé : ces pages étaient déjà comptées plus tard, elles en reviennent. Rien n'entre deux fois au journal
    const D2 = addDays(TODAY, -2);
    d.docFiles[KEY].at = Y; d.syncLog[0].t = `${addDays(TODAY, -3)}T18:00`; d.syncLog[0].d = addDays(TODAY, -3);
    await c.ctx.close();
    const e = await newPage(browser, { user: who, store: { [`users/${who.uid}/thesis/main`]: d }, viewport: { width: 390, height: 844 }, touch: true });
    await serve(e.ctx);
    await e.page.goto(BASE);
    await e.page.waitForSelector('.chapter-card');
    const total = written(d);
    await openAgenda(e.page, D2);
    await e.page.tap('#agDay >> text=Compléter ce jour');
    await e.page.waitForSelector('#logModal:not(.hidden)');
    const said = async () => (await e.page.textContent('#logHintTxt')).replace(/\s+/g, ' ').trim();
    assert.equal(await e.page.isChecked('#logInText'), true);
    assert.equal(await e.page.isVisible('#logSection'), false, 'le document dit déjà dans quelle partie');
    await e.page.fill('#logPages', '1');
    assert.match(await said(), / passera de 0 à 1 page, hier de 2 à 1\. Votre plan ne change pas\.$/);
    await still(e.page, 'completer-un-jour.png');
    await e.page.tap('#logModal >> text=Enregistrer');
    await flush(e.page);
    d = await docOf(e.page, who.uid);
    assert.deepEqual([d.activity[D2], d.activity[Y], written(d)], [1, 0.99, total]);
    assert.deepEqual(e.page._errors.filter(x => !/Failed to load resource|net::ERR/.test(x)), []);
    await e.ctx.close();
  });

  // ── L'arrivée : une question par écran, et rien à défaire ensuite ────────
  await test('Arrivée : deux questions, une par écran, « Retour », un plan tapé au pouce ou au clavier, puis la date', async () => {
    // 1. Au téléphone : chaque question tient sur l'écran, au-dessus des onglets
    const uid = 'u_arr1';
    const t = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'arrivee@example.com' }, store: {} });
    const { page } = t;
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    const asked = () => page.textContent('.onboarding h3').then(x => x.replace(/\s/g, ' '));
    const fits = () => page.evaluate(() => Math.round(document.querySelector('.tabbar').getBoundingClientRect().top - document.querySelector('.onboarding').getBoundingClientRect().bottom));
    assert.equal(await asked(), 'Qu\'écrivez-vous ?');
    assert.ok(await fits() >= 0, `la première question tient sur l'écran : ${await fits()} px`);
    await begin(page, 'Un mémoire');
    assert.equal(await asked(), 'Où en êtes-vous ?');
    assert.ok(await fits() >= 0, `la seconde aussi : ${await fits()} px`);
    assert.equal(await page.evaluate(() => document.activeElement.tagName), 'H3', 'un lecteur d\'écran reprend à la question');
    // « Retour », celui du téléphone puis celui de la page, ramène à la question d'avant
    await page.tap('.onboarding .ob-plan');
    assert.deepEqual([await asked(), await page.evaluate(() => [location.hash, scrollY])], ['Votre plan', ['#debut', 0]]);
    await page.goBack();
    await page.waitForSelector('.onboarding .ob-plan');
    await page.tap('.onboarding .ob-model');
    assert.equal(await asked(), 'Choisissez un modèle');
    await page.tap('.ob-back');
    await page.waitForSelector('.onboarding .ob-plan');
    assert.equal(await page.evaluate(() => location.hash), '');
    // Une étape ne survit pas à un rechargement, la réponse si
    await page.tap('.onboarding .ob-plan');
    await flush(page);
    await page.reload();
    await page.waitForSelector('.onboarding');
    assert.deepEqual([await asked(), await page.evaluate(() => location.hash)], ['Où en êtes-vous ?', '']);
    // Le plan au pouce : le bouton décale la ligne, la suivante reste au même niveau, une ligne vide ramène aux chapitres
    await page.tap('.onboarding .ob-plan');
    await page.tap('#planText');
    await page.keyboard.type('Introduction');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Revue de la littérature');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Les auteurs');
    await page.tap('#obType >> text=Sous-partie');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'planText', 'le clavier reste ouvert');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Les débats');
    await page.keyboard.press('Enter');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Enquête');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Conclusion');
    assert.deepEqual((await page.inputValue('#planText')).split('\n').filter(l => l.trim()), ['Introduction', 'Revue de la littérature', '   Les auteurs', '   Les débats', 'Enquête', 'Conclusion']);
    await page.tap('#obType >> text=Créer mon plan');
    await page.waitForSelector('.chapter-card');
    await toastSeen(page, /Votre plan est prêt\s: 4\schapitres et 2\ssous-parties, 100\spages/);
    // Sans total annoncé : la longueur courante d'un mémoire ; l'introduction et la conclusion pèsent moins qu'un chapitre
    await flush(page);
    const d = await docOf(page, uid);
    const aim = c => (c.subsections.length ? c.subsections.reduce((n, x) => n + x.targetPages, 0) : c.targetPages);
    assert.deepEqual([target(d), d.chapters.map(c => c.subsections.length)], [100, [0, 2, 0, 0]]);
    const [intro, review, field, end] = d.chapters.map(aim);
    assert.ok(intro === end && intro < field / 2 && Math.abs(review - field) <= 2, `répartition : ${[intro, review, field, end]}`);
    // On arrive en haut du tableau de bord, et la date se demande à l'écran
    const due = await page.evaluate(() => { const r = document.getElementById('heroGo').getBoundingClientRect(); return [scrollY, location.hash, r.top > 0, r.bottom < document.querySelector('.tabbar').getBoundingClientRect().top]; });
    assert.deepEqual(due, [0, '', true, true]);
    assert.deepEqual((await heroSays(page)).slice(1), ['Donnez votre date de rendu, et le Journal vous dira chaque jour si vous êtes à l\'heure.', 'Donner ma date']);
    assert.deepEqual(page._errors, []);
    await t.ctx.close();

    // 2. Au clavier : Tab décale, Maj Tab ramène, Échap rend la touche Tab à la page
    const c = await newPage(browser, { user: { uid: 'u_arr2', email: 'clavier@example.com' }, store: {} });
    await c.page.goto(BASE);
    await c.page.waitForSelector('.onboarding');
    await begin(c.page, 'Une thèse', 'plan');
    const box = () => c.page.inputValue('#planText');
    await c.page.click('#planText');
    await c.page.keyboard.type('Terrain');
    await c.page.keyboard.press('Enter');
    await c.page.keyboard.type('Entretiens');
    await c.page.keyboard.press('Tab');
    assert.equal(await box(), 'Terrain\n   Entretiens');
    await c.page.keyboard.press('Shift+Tab');
    assert.equal(await box(), 'Terrain\nEntretiens');
    await c.page.keyboard.press('Control+z');
    assert.equal(await box(), 'Terrain\n   Entretiens', '« Annuler » défait le décalage');
    await c.page.keyboard.press('Home');
    for (let i = 0; i < 3; i++) await c.page.keyboard.press('ArrowRight');
    await c.page.keyboard.press('Backspace');
    assert.equal(await box(), 'Terrain\nEntretiens', 'effacer devant une sous-partie enlève tout le retrait');
    await c.page.keyboard.press('Escape');
    await c.page.keyboard.press('Tab');
    assert.notEqual(await c.page.evaluate(() => document.activeElement.id), 'planText', 'on sort du champ au clavier');
    // Ce qu'on a tapé reste là : quand l'écran se redessine (un autre appareil), et après « Retour »
    await c.page.fill('#planText', 'Terrain\nEntretiens\nRésultats');
    await c.page.evaluate(() => { document.activeElement.blur(); window.__fbStore.remoteSet('users/u_arr2/thesis/main', { workType: 'these', updatedAt: new Date().toISOString(), clientId: 'un-autre-appareil' }); });
    await c.page.waitForTimeout(300);
    assert.equal(await box(), 'Terrain\nEntretiens\nRésultats', 'un écran redessiné garde le plan tapé');
    await c.page.click('.ob-back');
    await c.page.click('.onboarding .ob-plan');
    assert.equal(await box(), 'Terrain\nEntretiens\nRésultats', '« Retour » ne l\'efface pas');
    assert.deepEqual(c.page._errors, []);
    await c.ctx.close();
  });

  await test('Arrivée : écrire d\'abord, importer ensuite : le texte ouvert d\'office ne laisse rien derrière lui', async () => {
    const uid = 'u_arr3';
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'stage@example.com' }, store: {} });
    await page.goto(BASE);
    await page.waitForSelector('.onboarding');
    await begin(page, 'Un rapport ou un dossier', 'here');
    await edReady(page);
    assert.equal(await page.textContent('#wrTitle'), 'Introduction');
    // Rien d'écrit : le tableau de bord pose toujours sa question, au lieu d'un plan vide de vingt pages
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#viewThese:not(.hidden) .onboarding .ob-drop');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => [c.title, c.auto]), [['Introduction', true]]);
    // Un manuscrit importé dans l'éditeur : ses chapitres, et eux seuls, avec des objectifs à leur mesure
    await goWrite(page);
    await edReady(page);
    const md = ['# Introduction', '', SENT.repeat(20), '', '# Les missions', '', SENT.repeat(60), '', '# Bilan', '', SENT.repeat(20), ''].join('\n');
    await edMenu(page, 'Importer un fichier');
    await page.setInputFiles('#wrImpFile', { name: 'rapport.md', mimeType: 'text/markdown', buffer: Buffer.from(md) });
    await page.waitForSelector('#wrImpStep2:not(.hidden)');
    assert.deepEqual(await page.$$eval('#wrImpParts li', els => els.map(e => [e.querySelector('input').checked, e.textContent.trim()])), [[true, 'Introduction'], [true, 'Les missions'], [true, 'Bilan']]);
    await page.click('#wrImpModal .btn-primary');
    await toastSeen(page, /3 textes importés/);
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => [c.title, c.auto]), [['Introduction', undefined], ['Les missions', undefined], ['Bilan', undefined]]);
    assert.equal(target(d), 30, 'la longueur courante d\'un rapport, répartie');
    assert.ok(d.chapters.every(c => c.targetPages >= c.writtenPages && c.writtenPages > 0), JSON.stringify(d.chapters.map(c => [c.targetPages, c.writtenPages])));
    assert.ok(d.chapters[1].targetPages > d.chapters[2].targetPages, 'à la mesure de chacun');
    await page.click('.sidebar [data-view="these"]');
    await page.waitForSelector('#viewThese:not(.hidden) .chapter-card');
    assert.equal(await page.locator('.chapter-card').count(), 3);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Même départ, puis le document suivi depuis le tableau de bord : pas de chapitre vide non plus
    const w = await newPage(browser, { user: { uid: 'u_arr4', email: 'word@example.com' }, store: {} });
    await w.page.goto(BASE);
    await w.page.waitForSelector('.onboarding');
    await w.page.evaluate(() => { window.showOpenFilePicker = undefined; });
    await begin(w.page, 'Un mémoire', 'here');
    await edReady(w.page);
    await w.page.click('.sidebar [data-view="these"]');
    await w.page.waitForSelector('#viewThese:not(.hidden) .onboarding .ob-drop');
    await w.page.click('.onboarding .ob-drop');
    await sendDocx(w.page, 'these.docx');
    await w.page.waitForSelector('#docxStep2:not(.hidden)', { timeout: 15000 });
    assert.equal(await w.page.inputValue('#docxTotal'), '100', 'douze pages écrites, un mémoire de cent pages : le total le plus plausible');
    await w.page.click('#docxApply');
    await w.page.waitForSelector('.chapter-card');
    await flush(w.page);
    const dw = await docOf(w.page, 'u_arr4');
    assert.deepEqual([dw.chapters.length, dw.chapters.filter(c => c.auto).length, dw.chapters.filter(c => /^Introduction/.test(c.title)).length], [4, 0, 1], dw.chapters.map(c => c.title).join(', '));
    assert.equal(target(dw), 100);
    assert.deepEqual(w.page._errors, []);
    await w.ctx.close();
  });

  await test('Départ : le nombre de pages demandé au début vaut pour le modèle comme pour un plan collé', async () => {
    for (const paste of [false, true]) {
      const uid = paste ? 'u_total2' : 'u_total1';
      const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'total@example.com' }, store: {} });
      await page.goto(BASE);
      await page.waitForSelector('.onboarding');
      await begin(page, 'Un mémoire', 'model');
      await page.fill('#obTotal', '80');
      assert.match(await page.textContent('.ob-choices small >> nth=0'), /^6 chapitres, 80\sp/, 'les modèles suivent la réponse');
      if (paste) {
        await page.tap('.ob-back');
        await page.tap('.onboarding .ob-plan');
        assert.equal(await page.inputValue('#obTotal'), '80', 'la réponse vaut d\'un écran à l\'autre');
        await page.fill('#planText', 'Introduction\nÉtat de l\'art\nMéthode\nConclusion');
        await page.tap('#obType >> text=Créer mon plan');
      } else await page.tap('.ob-choices .ob-path >> nth=0');
      await page.waitForSelector('.chapter-card');
      assert.equal(await page.evaluate(() => scrollY), 0, 'le tableau de bord s\'ouvre par le haut');
      assert.equal(await page.textContent('#sTotal'), '80');
      await flush(page);
      assert.equal(target(await docOf(page, uid)), 80);
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  // ── Les séances : jamais annoncées sans avoir été demandées ────────
  await test('Agenda, premiers pas : rien de prévu sans qu\'on le demande, l\'heure se choisit avec le défi, l\'envoi dit ce qui part', async () => {
    const uid = 'u_df_heure';
    const at = '2026-12-17T20:12:00+01:00';             // un jeudi soir ; elle est arrivée ce matin
    const plan = Object.assign(ED_PLAN(), { version: 2, trackedSince: '2026-12-17', deadline: '2027-06-03', writingDays: [1, 2, 3, 4, 5], activity: { '2026-12-17': 1 }, dates: [{ d: '2027-01-14', t: '10:00', n: 'Rendez-vous avec ma directrice' }] });
    const o = await dfOpen(browser, uid, { tel: true, at, plan });
    const { page, text, saved } = o;
    const cellOf = k => page.locator(`.ag-cell[data-v="${k}"]`);
    assert.equal(await text('#tdNextTxt'), 'Écrire 30 min avec le chrono', 'aucune séance de 9 h inventée');

    // 1. Un jour touché dans la semaine arrive à l'écran avec son calendrier
    await page.tap('#weekDays .wk-day >> nth=3');
    await page.waitForSelector('#agDay .ag-list');
    const seen = await page.evaluate(() => { const r = document.getElementById('agDay').getBoundingClientRect(); return [r.top, r.bottom, document.querySelector('.tabbar').getBoundingClientRect().top]; });
    assert.ok(seen[0] >= 0 && seen[1] <= seen[2] + 1, `le jour demandé est visible en entier : ${seen}`);
    assert.match(await text('#agDay'), /^Aujourd'hui/);
    assert.match(await text('#agLead'), /^\S+ dans 168 jours\.$/, 'pas de séance annoncée');
    assert.doesNotMatch(await cellOf('2026-12-18').getAttribute('aria-label'), /séance/);
    assert.doesNotMatch(await text('#agGrid'), /9 h/);
    assert.equal(await page.isVisible('#dfWeek'), false, 'pas de semaine à remplir avant d\'avoir dit oui');

    // 2. Sans séance ni défi, l'envoi ne propose que ses dates, par leur nom
    await page.tap('#agTools [data-ag="export"]');
    await page.waitForSelector('#calendarModal:not(.hidden)');
    assert.deepEqual([await page.isVisible('#calSesRow'), await page.isVisible('#calDatesRow'), await page.isVisible('#calDlRow')], [false, true, true]);
    assert.equal(await text('#calDatesLbl'), 'Rendez-vous avec ma directrice, le 14 janv. 2027 à 10 h');
    assert.match(new URL(await page.getAttribute('#calGoogle', 'href')).searchParams.get('text'), /^Rendez-vous avec ma directrice$/);
    await page.uncheck('#calIncDates');
    await page.uncheck('#calIncDeadline');
    assert.deepEqual([await page.isVisible('#calPick'), await text('#calNone')], [false, 'Cochez ce que vous voulez envoyer.']);
    await page.tap('#calendarModal >> text=Fermer');

    // 3. Le défi : une durée, une heure, déjà proposée puisqu'elle est là, et modifiable
    await page.tap('#dfHero >> text=En faire un défi quotidien');
    assert.equal(await page.inputValue('#dfHour'), '20:30');
    await page.fill('#dfHour', '21:00');
    await page.tap('#dfHero >> text=45 min');
    assert.equal(await page.inputValue('#dfHour'), '21:00', 'l\'heure choisie reste quand on change de durée');
    await page.tap('#dfHero >> text=Je relève le défi');
    assert.equal(await text('#dfHero .df-s'), 'Prévu à 21 h, ou maintenant.');
    assert.match(await text('#agLead'), /^Prochaine séance aujourd'hui à 21 h\./);
    assert.match(await cellOf('2026-12-18').getAttribute('aria-label'), /séance à 21/);
    assert.doesNotMatch(await text('#agGrid'), /21 h/, 'la même heure ne se répète pas dans chaque case');
    // Le rappel se propose là où l'on vient de s'engager, tant que rien n'est parti
    assert.equal(await text('#dfWeek .df-bell'), 'Recevoir un rappel à l\'heure prévue');
    let d = await saved();
    assert.deepEqual([d.sessionsOn, d.sessionTime, d.sessionMinutes, d.daily.on], [true, '21:00', 45, true]);

    // 4. Les séances partent alors aussi, et la fenêtre ne prétend pas qu'elles sont enregistrées chez Google
    await page.tap('#agTools [data-ag="export"]');
    await page.waitForSelector('#calSesRow:not(.hidden)');
    assert.equal(await text('#calSummary'), 'Vos séances reviennent chaque semaine, du lundi au vendredi à 21 h.');
    await page.evaluate(() => document.getElementById('calendarModal').addEventListener('click', e => { if (e.target.closest('a')) e.preventDefault(); }, true));
    await page.tap('#calGoogle');
    await page.waitForSelector('#calStep:not(.hidden)');
    assert.match(await text('#calStep'), /^Séances du lundi au vendredi à 21 h ?Dernière étape, dans Google Agenda : touchez « Enregistrer »\. Sans cela, rien n'y est ajouté\./);
    const rows = () => page.$$eval('#calGoogleList li:not(.cal-gnote)', l => l.map(e => (e.querySelector('a') || { textContent: 'fait' }).textContent));
    assert.deepEqual(await rows(), ['Rouvrir', 'Ouvrir', 'Ouvrir'], 'ouvrir n\'est pas enregistrer : rien n\'est coché tant qu\'elle ne l\'a pas dit');
    // Elle revient de Google, et touche « C'est fait »
    await page.tap('#calStep >> text=C\'est fait');
    await until(async () => (await rows()).join() === 'fait,Ouvrir,Ouvrir', 'la ligne se souvient');
    assert.match(await text('#calStep'), /^Vos séances y sont\. Google Agenda vous préviendra comme pour vos autres événements\. Il reste 2 événements à ouvrir\.$/);
    assert.match(new URL(await page.getAttribute('#calGoogle', 'href')).searchParams.get('text'), /^Rendez-vous/, 'le bouton passe au suivant');
    await page.screenshot({ path: path.join(SHOTS, '64-07-vers-mon-agenda.png') });
    await page.tap('#calGoogle');
    await until(async () => /^Rendez-vous avec ma directrice, 14 janv\. 2027/.test(await text('#calStep')), 'l\'étape suivante');
    await page.tap('#calendarModal >> text=Fermer');

    // 5. Plus tard : la page dit où l'on en est, et la fenêtre ne recoche pas ce qui est parti
    assert.equal(await text('.ag-sent'), 'Vos séances sont dans Google Agenda depuis aujourd\'hui.');
    assert.equal(await page.locator('#dfWeek .df-bell').count(), 0, 'c\'est fait : on n\'en parle plus');
    d = await saved();
    assert.deepEqual([d.calSent.d, d.calSent.v, d.calSent.s.length, d.calSent.k.length, d.calSent.w.n.replace(/\s/g, ' ')], ['2026-12-17', 'google', 1, 0, 'Rendez-vous avec ma directrice, 14 janv. 2027']);
    await page.tap('#agTools [data-ag="export"]');
    await page.waitForSelector('#calState:not(.hidden)');
    assert.match(await text('#calState'), /^Vos séances sont dans Google Agenda depuis aujourd'hui\. L'ouvrir$/);
    assert.deepEqual([await page.isChecked('#calIncSessions'), await page.isChecked('#calIncDates'), await page.isChecked('#calIncDeadline')], [false, true, true]);
    assert.match(await text('#calStep'), /^Rendez-vous avec ma directrice/, 'la question restée sans réponse');
    await page.tap('#calStep >> text=C\'est fait');
    assert.match(new URL(await page.getAttribute('#calGoogle', 'href')).searchParams.get('text'), /^\S+ : /, 'il ne reste que l\'échéance');
    // Le fichier : lui aussi dit ce qui manque ; puis il n'y a plus rien à envoyer, sauf à recocher
    const [dl] = await Promise.all([page.waitForEvent('download'), page.tap('#calFile')]);
    assert.equal((fs.readFileSync(await dl.path(), 'utf8').match(/BEGIN:VEVENT/g) || []).length, 1, 'ce qui y est déjà n\'est pas envoyé deux fois');
    assert.match(await text('#calStep'), /^Dernière étape : ouvrez le fichier téléchargé\. Votre agenda propose alors de tout ajouter\./);
    await page.tap('#calStep >> text=C\'est fait');
    await page.tap('#calendarModal >> text=Fermer');
    await page.tap('#agTools [data-ag="export"]');
    await page.waitForSelector('#calNone:not(.hidden)');
    assert.deepEqual([await page.isVisible('#calPick'), await text('#calNone')], [false, 'Rien de nouveau à envoyer. Cochez une ligne pour l\'envoyer encore.']);
    await page.check('#calIncSessions');
    assert.match(new URL(await page.getAttribute('#calGoogle', 'href')).searchParams.get('recur'), /BYDAY=MO,TU,WE,TH,FR/, 'recochées : elles repartent');
    await page.uncheck('#calIncSessions');
    await page.tap('#calendarModal >> text=Fermer');

    // 6. Une pause, puis une autre heure : l'agenda d'ailleurs ne le sait pas, on le lui dit
    await page.evaluate(() => document.querySelectorAll('.toast').forEach(x => x.remove()));
    await page.tap('#agTools [data-ag="add"][data-v="pause"]');
    await page.fill('#agPauseFrom', '2026-12-24');
    await page.fill('#agPauseTo', '2027-01-03');
    await page.tap('#agTools .ag-form button[type="submit"]');
    await page.tap('#agTools [data-ag="export"]');
    await page.waitForSelector('#calState:not(.hidden)');
    assert.match(await text('#calState'), /Il vous préviendra quand même pendant votre pause, du 24 déc\. au 3 janv\. 2027 : supprimez-y les séances de ces jours-là\.$/);
    await page.tap('#calendarModal >> text=Fermer');
    await page.tap('#dfHero [data-df="settings"]');
    await page.waitForSelector('#defiModal:not(.hidden)');
    assert.match(await text('#dfSet'), /Elles y sont depuis aujourd'hui\./);
    await page.fill('#dfTime', '08:00');
    await page.dispatchEvent('#dfTime', 'change');
    await page.focus('#dfSet .df-chip');                  // en quittant le champ : rien ne bouge pendant qu'elle le règle
    await until(async () => /Elles ont changé depuis l'envoi d'aujourd'hui : renvoyez-les\./.test(await text('#dfSet')), 'les séances ont changé');
    await page.keyboard.press('Escape');
    assert.equal(await text('.ag-sent'), 'Vos séances ont changé depuis l\'envoi d\'aujourd\'hui.');

    // 7. Le tableau de bord annonce le rendez-vous du mois, et y mène ; l'onglet, lui, revient à aujourd'hui
    await backHome(page);
    assert.equal(await text('#tdSoonTxt'), 'Rendez-vous avec ma directrice, le 14 janvier à 10 h');
    await page.tap('#tdSoon');
    await page.waitForSelector('#agDay .ag-list');
    assert.match(await text('#agDay'), /^Jeudi 14 janvier/);
    await backHome(page);
    await page.tap('.tabbar >> text=Agenda');
    await page.waitForFunction(() => /^Aujourd/.test(document.getElementById('agDay').textContent.trim()));
    assert.equal(await text('#agHead .ag-month'), 'Décembre 2026');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();
  });

  // ── Le plan : l'ordre, la suppression, les objectifs ───────────────
  await test('Plan au téléphone : monter, descendre, supprimer en deux temps, objectif d\'un chapitre découpé', async () => {
    const uid = 'u_plan_tel';
    const doc = shelfPlan([6, 28, 12], { trackedSince: addDays(TODAY, -30), deadline: addDays(TODAY, 200) });
    doc.chapters[1].expanded = true;
    doc.chapters[1].subsections = [
      { id: 's1', title: 'Auteurs', targetPages: 30, writtenPages: 20 }, { id: 's2', title: 'Débats', targetPages: 20, writtenPages: 8 }, { id: 's3', title: 'Angles morts', targetPages: 10, writtenPages: 0 }];
    const { ctx, page } = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'plan@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('#ss-s2');
    const last = async () => { await flush(page); return docOf(page, uid); };
    const subs = d => d.chapters[1].subsections.map(s => s.id);
    // « … » ouvre la fenêtre du plan sur la partie touchée, et sur elle seule
    const more = async id => {
      await page.tap(id.startsWith('s') ? `#ss-${id} .btn-more` : `#ch-${id} .chapter-header .btn-more:last-child`);
      await page.waitForSelector(`#planModal:not(.hidden) [data-id="${id}"] > .pe-box > .pe-row.on`);
      assert.equal(await page.locator('#planModal .pe-row.on').count(), 1);
    };
    const pe = name => page.tap(`#planModal [data-pe="${name}"]`);
    const rank = () => page.textContent('#planModal .pe-rank > span');
    const hidden = sel => page.waitForSelector(`${sel}.hidden`, { state: 'attached' });
    const done = async () => { await page.tap('#peDone'); await hidden('#planModal'); };

    // 1. Seul le chapitre en cours dit sa date
    await page.tap('#ss-s2 .pages-input');
    await page.keyboard.type('9');
    await page.keyboard.press('Tab');
    assert.deepEqual(await page.$$eval('.due-chip', l => l.filter(e => e.getClientRects().length).map(e => e.id)), ['due-c2']);
    assert.match(await page.textContent('#due-c2'), /^à finir pour le \d/);
    assert.match(await page.textContent('#due-c1'), /^à finir en dernier, pour le \d/, 'l\'introduction s\'écrit en dernier, et cela se dit');
    assert.match(await page.textContent('#shelfReadout'), /^3\schapitres, 3\ssous-parties$/);

    // 2. Un cran à la fois, sans fermer la fenêtre ; la ligne se signale ensuite
    await more('s3');
    assert.equal(await page.inputValue('#peName'), 'Angles morts');
    assert.equal(await page.isVisible('#planModal .pe-review'), false, 'une sous-partie n\'a pas de statut de relecture');
    assert.equal(await rank(), '3e sur 3');
    assert.equal(await page.isDisabled('#planModal [data-pe="down"]'), true);
    await pe('up');
    await pe('up');
    assert.equal(await rank(), '1re sur 3');
    assert.equal(await page.isDisabled('#planModal [data-pe="up"]'), true);
    await done();
    await page.waitForSelector('#ss-s3.flash');
    let d = await last();
    assert.deepEqual(subs(d), ['s3', 's1', 's2']);
    assert.equal(d.chapters[1].moved, undefined, 'sans texte dans l\'éditeur, rien d\'autre à déplacer');
    await more('c1');
    assert.equal(await rank(), '1er sur 3');
    assert.equal(await page.isDisabled('#planModal [data-pe="up"]'), true, 'rien au-dessus du premier chapitre');
    await pe('down');
    await page.keyboard.press('Escape');
    assert.deepEqual((await last()).chapters.map(c => c.id), ['c2', 'c1', 'c3']);
    await more('c3');
    assert.equal(await page.isDisabled('#planModal [data-pe="down"]'), true, 'ni sous le dernier');
    await done();
    await more('c1');
    await pe('up');
    await page.keyboard.press('Escape');

    // 3. Rien à perdre : supprimée tout de suite. Des pages : une question d'abord
    await more('s3');
    await pe('delete');
    await toastSeen(page, /«\sAngles morts\s» supprimé/);
    assert.equal(await page.locator('#planModal [data-id="s3"]').count(), 0);
    await done();
    assert.deepEqual(subs(await last()), ['s1', 's2']);
    await more('s1');
    await pe('delete');
    assert.match(await page.textContent('#peSureQ'), /Supprimer «\sAuteurs\s»\s\?/);
    assert.match(await page.textContent('#planModal [role="alertdialog"] .pe-d'), /^20\spages ne compteront plus dans votre total\. Vos journées, elles, ne changent pas\.$/);
    await pe('back');
    await done();
    assert.deepEqual(subs(await last()), ['s1', 's2'], '« Garder » n\'a rien retiré');
    await more('s1');
    await pe('delete');
    await pe('gone');
    await done();
    assert.deepEqual(subs(await last()), ['s2']);
    await page.waitForTimeout(8000);
    await page.tap('.toast .toast-act');                       // fenêtre refermée, et encore là après huit secondes : le temps de lire et de se raviser
    d = await last();
    assert.deepEqual([subs(d), d.chapters[1].subsections[0].writtenPages], [['s1', 's2'], 20]);
    await more('s1');                                           // la question ne reste pas d'une fois sur l'autre
    assert.equal(await page.isVisible('#planModal .pe-acts'), true);
    assert.equal(await page.isVisible('#planModal [role="alertdialog"]'), false);
    await page.keyboard.press('Escape');

    // 4. L'objectif d'un chapitre découpé se touche, et se partage entre ses sous-parties
    await page.tap('#ch-c2 .ch-total');
    assert.match(await page.textContent('#totalTitle'), /Combien de pages pour «\sÉtat de l'art\s»\s\?/);
    assert.equal(await page.inputValue('#totalInput'), '50');
    await page.fill('#totalInput', '100');
    await page.tap('#totalModal >> text=Enregistrer');
    await toastSeen(page, /État de l'art.*100 pages visées/);
    d = await last();
    assert.deepEqual(d.chapters[1].subsections.map(s => s.targetPages), [54, 46], 'chacune selon ce qu\'il lui reste à écrire');
    assert.deepEqual([d.chapters[0].targetPages, d.chapters[2].targetPages], [20, 40], 'les autres chapitres ne bougent pas');
    assert.equal(await page.$eval('#ch-c2', e => e.classList.contains('expanded')), true, 'toucher le nombre ne replie pas le chapitre');
    await page.tap('#sTotalBtn');
    assert.match(await page.textContent('#totalTitle'), /en tout/, 'le total du projet garde sa question');
    await page.keyboard.press('Escape');

    // 5. Ses pages se notent dans ses sous-parties : toucher le chiffre les ouvre, prêt à écrire
    const open = () => page.$eval('#ch-c2', e => e.classList.contains('expanded'));
    await page.tap('#ch-c2 .ch-pct');
    assert.equal(await open(), false);
    await page.tap('#ch-c2 .ch-written');
    assert.equal(await open(), true);
    assert.match(await page.evaluate(() => document.activeElement.id), /^win-s\d$/);

    // 6. Renommer : le titre se change en haut de ses réglages ; un titre vidé par erreur revient
    await more('c3');
    await page.fill('#peName', 'Enquête');
    await page.keyboard.press('Enter');
    assert.equal((await last()).chapters[2].title, 'Enquête');
    await page.fill('#peName', '  ');
    await page.keyboard.press('Enter');
    assert.equal(await page.inputValue('#peName'), 'Enquête');
    await done();
    await more('s1');
    await page.fill('#peName', 'Les auteurs');
    await done();                                               // refermé sans valider : ce qui est tapé compte
    assert.equal((await last()).chapters[1].subsections[0].title, 'Les auteurs');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  // ── « Modifier mon plan » au téléphone : un seul endroit, un total qui prévient, tout s'annule ─────────
  /** 90 pages prévues, 13 écrites et notées à la main, une date de rendu dans cinq semaines. */
  const peDoc = (more = {}) => ({ version: 2, workType: 'memoire', documentTitle: 'Les haies du bocage', writingDays: [0, 1, 2, 3, 4, 5, 6], trackedSince: addDays(TODAY, -5), deadline: addDays(TODAY, 35), journal: {}, activity: { [addDays(TODAY, -2)]: 3 },
    chapters: [
      { id: 'c1', title: 'Introduction', expanded: true, targetPages: 10, writtenPages: 4, subsections: [] },
      { id: 'c2', title: 'Présentation du terrain et de ses habitants', expanded: true, targetPages: 0, writtenPages: 0, subsections: [
        { id: 's1', title: 'Le village', targetPages: 12, writtenPages: 3 }, { id: 's2', title: 'Les entretiens', targetPages: 8, writtenPages: 0 }] },
      { id: 'c3', title: 'Cadre théorique', expanded: true, targetPages: 30, writtenPages: 6, subsections: [] },
      { id: 'c4', title: 'Résultats', expanded: true, targetPages: 22, writtenPages: 0, subsections: [] },
      { id: 'c5', title: 'Conclusion', expanded: true, targetPages: 8, writtenPages: 0, subsections: [] }], ...more });
  /** Le plan tel qu'on le lit : titre, pages prévues, pages écrites, et les sous-parties. */
  const peShape = d => d.chapters.map(c => (c.subsections.length ? [c.title, c.subsections.map(s => [s.title, s.targetPages, s.writtenPages])] : [c.title, c.targetPages, c.writtenPages]));
  const peOpen = async (uid, { width = 390, height = 844, kb = 335, doc = peDoc() } = {}) => {
    const { ctx, page } = await newPage(browser, { viewport: { width, height }, touch: true, user: { uid, email: 'plan@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await withBoard(page, kb);
    await page.goto(BASE);
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading) .chapter-card');
    const plain = async sel => ((await page.isVisible(sel)) ? (await page.textContent(sel)).replace(/\s+/g, ' ').trim() : '');
    return {
      ctx, page, plain,
      last: async () => { await flush(page); return docOf(page, uid); },
      open: async () => { await page.tap('#planEditBtn'); await page.waitForSelector('#planModal:not(.hidden)'); },
      part: async id => { await page.tap(`#planModal [data-id="${id}"] > .pe-box .pe-open`); await page.waitForSelector(`#planModal [data-id="${id}"] > .pe-box > .pe-row.on`); },
      pe: name => page.tap(`#planModal [data-pe="${name}"]`),
      add: () => page.tap('#peForm button[type="submit"]'),
      done: async () => { await page.tap('#peDone'); await page.waitForSelector('#planModal.hidden', { state: 'attached' }); },
      foot: async () => [await plain('#peSum'), await plain('#pePace'), await plain('#peKeep')],
      // Le rythme annoncé en bas de la fenêtre, et celui du tableau de bord : le même calcul
      pace: async () => { const m = /^Il en faut ([\d,]+) par jour au lieu de ([\d,]+)\.$/.exec(await plain('#pePace')); assert.ok(m, `le rythme : ${await plain('#pePace')}`); return [m[1], m[2]]; },
      told: async () => (await plain('#tdSay')).replace(/ pages? à écrire\.$/, ''),
    };
  };

  await test('Modifier mon plan au téléphone : un chapitre au milieu avec ses pages, le total qui prévient, « Garder 90 pages »', async () => {
    const { ctx, page, plain, last, open, part, pe, add, done, foot, pace, told } = await peOpen('u_pe_milieu');
    const start = await docOf(page, 'u_pe_milieu');
    const before = await told();
    assert.match(before, /^\d,\d$/);
    await open();
    assert.deepEqual(await foot(), ['90 pages prévues en tout', '', '']);
    // 1. Là où on le cherche : dans les réglages de la partie. Le titre se tape aussitôt, le nombre proposé se change avant d'ajouter
    await part('c3');
    await pe('after');
    assert.equal(await plain('#peForm .pe-q'), 'Un chapitre après « Cadre théorique »');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'peNew');
    assert.equal(await page.isVisible('#pePlace'), false, 'la place est déjà dite');
    await page.keyboard.type('Méthode');
    await page.fill('#peNewN', '14');
    assert.equal(await plain('#peSum'), 'Avec cette partie : 104 pages, 14 de plus', 'le total prévient avant, pas après');
    const [now, was] = await pace();
    assert.equal(was, before);
    assert.ok(parseFloat(now.replace(',', '.')) > parseFloat(was.replace(',', '.')), `${now} au lieu de ${was}`);
    assert.equal((await last()).chapters.length, 5, 'rien n\'est encore ajouté');
    await add();
    assert.equal((await foot())[0], '104 pages, 14 de plus');
    assert.equal((await foot())[2], 'Garder 90 pages');
    let d = await last();
    assert.deepEqual(peShape(d).map(c => c[0]), ['Introduction', 'Présentation du terrain et de ses habitants', 'Cadre théorique', 'Méthode', 'Résultats', 'Conclusion']);
    assert.deepEqual([target(d), written(d), d.activity], [104, 13, start.activity], 'des pages prévues en plus, rien d\'autre');

    // 2. Garder le total : ce qui reste à écrire se partage la différence, jamais sous ce qui est écrit, et le nombre choisi reste
    await pe('hold');
    assert.deepEqual(await foot(), ['90 pages prévues en tout', '', '']);
    await toastSeen(page, /90\spages, comme avant\s: ce qui reste à écrire se partage la différence/);
    d = await last();
    assert.deepEqual([target(d), written(d), d.chapters[3].targetPages], [90, 13, 14]);
    for (const x of d.chapters.flatMap(c => (c.subsections.length ? c.subsections : [c]))) assert.ok(x.targetPages >= Math.max(1, x.writtenPages), `${x.title} : ${x.targetPages} pour ${x.writtenPages}`);
    // … et tout s'annule, un geste à la fois
    await pe('undo');
    assert.equal((await foot())[0], '104 pages, 14 de plus');
    await pe('undo');
    assert.deepEqual(await foot(), ['90 pages prévues en tout', '', '']);
    assert.equal(await page.isDisabled('#peUndo'), true);
    assert.deepEqual(peShape(await last()), peShape(start));

    // 3. Une sous-partie, pareil : après celle qu'on touche, avec les pages de ses voisines
    await part('s1');
    await pe('after');
    assert.equal(await plain('#peForm .pe-q'), 'Une sous-partie après « Le village »');
    assert.equal(await page.inputValue('#peNewN'), '10');
    await page.keyboard.type('Les archives');
    await page.keyboard.press('Enter');
    assert.deepEqual(peShape(await last())[1][1], [['Le village', 12, 3], ['Les archives', 10, 0], ['Les entretiens', 8, 0]]);

    // 4. Le bouton du bas : sans rien choisir, un chapitre va avant la conclusion, et des annexes après
    await pe('add');
    assert.equal(await page.inputValue('#pePlace'), 'after:c4');
    await page.keyboard.type('Annexes');
    assert.equal(await page.inputValue('#pePlace'), 'after:c5');
    await page.fill('#peNew', 'Discussion');
    assert.equal(await page.inputValue('#pePlace'), 'after:c4');
    await page.fill('#peNew', '');
    await add();
    await toastSeen(page, /Donnez-lui un titre/);
    await page.fill('#peNew', 'Discussion');
    await add();
    assert.deepEqual(peShape(await last()).map(c => c[0]).slice(-3), ['Résultats', 'Discussion', 'Conclusion']);
    const [end] = await pace();
    await done();
    assert.equal(await told(), end, 'ce que la fenêtre annonçait, le tableau de bord le dit');
    d = await last();
    await page.waitForSelector(`#ch-${d.chapters[4].id}.flash`, { state: 'attached' });
    assert.equal(await page.textContent('#sTotal'), String(target(d)));
    assert.equal(written(d), 13);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Modifier mon plan au téléphone : renommer, mettre en premier, changer les pages et lire l\'effet, annuler geste par geste', async () => {
    const { ctx, page, plain, last, open, part, pe, done, foot, pace } = await peOpen('u_pe_gestes');
    // 1. « … » d'un chapitre : la fenêtre s'ouvre sur lui, avec tout ce qui le concerne
    await page.tap('#ch-c4 .chapter-header .btn-more:last-child');
    await page.waitForSelector('#planModal [data-id="c4"] > .pe-box > .pe-row.on');
    assert.equal(await page.inputValue('#peName'), 'Résultats');
    assert.match(await plain('#peAbout'), /^À finir d'ici le .+ pour tenir votre date de rendu\.$/);
    for (const name of ['after', 'split', 'into', 'text', 'delete', 'up', 'down']) assert.ok(await page.isVisible(`#planModal [data-pe="${name}"]`), name);
    assert.deepEqual(await page.$$eval('#planModal .pe-chip', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()).slice(1)), ['À corriger', 'Validé']);
    // 2. Renommer
    await page.fill('#peName', 'Résultats et discussion');
    await page.keyboard.press('Enter');
    assert.equal((await last()).chapters[3].title, 'Résultats et discussion');
    // 3. Droit à une place, sans dix touchers
    assert.equal(await plain('#planModal .pe-rank > span'), '4e sur 5');
    await page.selectOption('#peRank', { label: 'En premier' });
    assert.equal(await plain('#planModal .pe-rank > span'), '1er sur 5');
    assert.deepEqual((await last()).chapters.map(c => c.id), ['c4', 'c1', 'c2', 'c3', 'c5']);
    await pe('undo');
    let d = await last();
    assert.deepEqual([d.chapters.map(c => c.id), d.chapters[3].title], [['c1', 'c2', 'c3', 'c4', 'c5'], 'Résultats et discussion'], 'la place seulement : le nom reste');
    // 4. Ses pages : trois touchers de suite n'en font qu'un à annuler, et le total suit
    if (!(await page.isVisible('#peTarget'))) await part('c4');
    for (let i = 0; i < 3; i++) await page.tap('#planModal [data-pe="more"]');
    assert.equal(await page.inputValue('#peTarget'), '35');
    assert.deepEqual([(await foot())[0], (await foot())[2]], ['103 pages, 13 de plus', 'Garder 90 pages']);
    await pace();
    await pe('undo');
    assert.deepEqual([await foot(), await page.inputValue('#peTarget')], [['90 pages prévues en tout', '', ''], '22']);
    await page.tap('#planModal [data-pe="less"]');
    assert.equal((await foot())[0], '88 pages, 2 de moins');
    // Tapé au clavier : l'effet se lit avant même de valider
    await page.fill('#peTarget', '40');
    assert.equal((await foot())[0], '108 pages, 18 de plus');
    assert.equal((await last()).chapters[3].targetPages, 20, 'pas encore validé');
    await page.keyboard.press('Enter');
    assert.equal((await last()).chapters[3].targetPages, 40);
    // 5. Un chapitre découpé : ses pages se partagent entre ses sous-parties, dans les mêmes proportions
    await part('c2');
    assert.equal(await page.inputValue('#peTarget'), '20');
    await page.fill('#peTarget', '40');
    await page.keyboard.press('Enter');
    d = await last();
    assert.deepEqual([d.chapters[1].subsections.map(s => s.targetPages), target(d), written(d)], [[24, 16], 128, 13]);
    // 6. Le statut de relecture, et la relance dès qu'on attend un retour
    await page.tap('#planModal .pe-chip[data-v="sent"]');
    assert.equal(await page.getAttribute('#planModal .pe-chip[data-v="sent"]', 'aria-pressed'), 'true');
    assert.ok(await page.isVisible('#planModal [data-pe="remind"]'));
    d = await last();
    assert.deepEqual([d.chapters[1].review, d.chapters[1].reviewDate], ['sent', TODAY]);
    await done();
    assert.match(await page.textContent('#bd-c2'), /chez la direction/);
    // 7. La poignée se touche sans ouvrir le clavier : elle mène à la partie
    await page.tap('#ch-c3 .ch-drag-handle');
    await page.waitForSelector('#planModal [data-id="c3"] > .pe-box > .pe-row.on');
    assert.equal(await page.evaluate(() => /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName)), false);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Modifier mon plan au téléphone : découper en trois un chapitre déjà écrit, dire où vont ses pages et les répartir', async () => {
    const { ctx, page, plain, last, open, part, pe, foot } = await peOpen('u_pe_decoupe');
    const start = await docOf(page, 'u_pe_decoupe');
    const cut = async (...names) => { for (const [i, t] of names.entries()) await page.fill(`#planModal .pe-cut >> nth=${i}`, t); };
    const have = () => page.$$eval('#planModal .pe-have', l => l.map(x => x.value));
    await open();
    // 1. Rien d'écrit : ni phrase ni nombre de plus à l'écran
    await part('c4');
    await pe('split');
    assert.equal(await page.locator('#planModal .pe-first').count(), 0);
    assert.equal(await page.isVisible('#planModal .pe-have >> nth=0'), false);
    await cut('Ce que disent les cartes');
    await pe('cut');
    await toastSeen(page, /Donnez au moins deux titres/);
    await cut('Ce que disent les cartes', 'Ce que disent les gens');
    await pe('cut');
    assert.deepEqual(peShape(await last())[3], ['Résultats', [['Ce que disent les cartes', 11, 0], ['Ce que disent les gens', 11, 0]]]);
    await pe('undo');
    assert.deepEqual(peShape(await last()), peShape(start));
    // 2. Six pages écrites : où elles vont se dit, et se change ; la somme reste la même
    await part('c3');
    await pe('split');
    assert.equal(await plain('#planModal .pe-first'), '6 pages déjà écrites : elles iront à la première. Répartir');
    await cut('Les notions', 'Les auteurs', 'Les débats');
    await pe('share');
    assert.deepEqual(await have(), ['6', '0', '0', '']);
    const give = async (i, v) => { await page.tap(`#planModal .pe-have >> nth=${i}`); await page.keyboard.type(v); await page.keyboard.press('Enter'); };
    await give(1, '2,5');
    assert.deepEqual((await have()).slice(0, 3), ['3,5', '2,5', '0']);
    await give(2, '1');
    assert.deepEqual((await have()).slice(0, 3), ['2,5', '2,5', '1']);
    await give(2, '40');
    assert.deepEqual((await have()).slice(0, 3), ['0', '0', '6'], 'jamais plus qu\'il n\'y en a');
    await give(0, '2,5'); await give(1, '2,5');
    assert.deepEqual((await have()).slice(0, 3), ['2,5', '2,5', '1']);
    await pe('cut');
    let d = await last();
    assert.deepEqual(peShape(d)[2], ['Cadre théorique', [['Les notions', 10, 2.5], ['Les auteurs', 10, 2.5], ['Les débats', 10, 1]]]);
    assert.deepEqual([target(d), written(d), d.activity], [90, 13, start.activity], 'découper n\'écrit rien et n\'efface rien');
    assert.deepEqual(await foot(), ['90 pages prévues en tout', '', '']);
    for (const s of d.chapters[2].subsections) assert.ok(await page.isVisible(`#planModal [data-id="${s.id}"] .pe-open`));
    await pe('undo');
    assert.deepEqual(peShape(await last()), peShape(start));
    // 3. Sans rien répartir : tout va à la première, comme annoncé
    await part('c3');
    await pe('split');
    await cut('Les notions', 'Les auteurs', 'Les débats');
    await pe('cut');
    assert.deepEqual(peShape(await last())[2][1].map(s => s[2]), [6, 0, 0]);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Modifier mon plan au téléphone : supprimer puis annuler, dans la fenêtre, une fois refermée, ou en la rouvrant', async () => {
    const { ctx, page, plain, last, open, part, pe, done, foot } = await peOpen('u_pe_retire');
    const start = await docOf(page, 'u_pe_retire');
    await open();
    // 1. Des pages écrites : la question dit ce qui part ; « Garder » ne change rien
    await part('c3');
    await pe('delete');
    assert.equal(await plain('#peSureQ'), 'Supprimer « Cadre théorique » ?');
    assert.equal(await plain('#planModal [role="alertdialog"] .pe-d'), '6 pages ne compteront plus dans votre total. Vos journées, elles, ne changent pas.');
    await pe('back');
    assert.deepEqual(peShape(await last()), peShape(start));
    // 2. Supprimé, puis remis d'un toucher, sans quitter la fenêtre
    await pe('delete');
    await pe('gone');
    assert.equal((await foot())[0], '60 pages, 30 de moins');
    let d = await last();
    assert.deepEqual([d.chapters.length, written(d), d.activity], [4, 7, start.activity]);
    await page.tap('.toast .toast-act');
    assert.deepEqual(await foot(), ['90 pages prévues en tout', '', '']);
    assert.deepEqual(peShape(await last()), peShape(start));
    // 3. Supprimé, le total gardé, la fenêtre refermée : on peut encore se raviser depuis le tableau de bord
    await part('c3');
    await pe('delete');
    await pe('gone');
    await pe('hold');
    await done();
    d = await last();
    assert.deepEqual([target(d), written(d)], [90, 7]);
    await toastSeen(page, /«\sCadre théorique\s» supprimé/);
    await page.tap('.toast .toast-act');
    await page.waitForSelector('#ch-c3');
    assert.deepEqual(peShape(await last()), peShape(start), 'le plan, au chiffre près');
    // 4. Rien d'écrit dessous : supprimée sans question ; rouverte aussitôt, la fenêtre sait encore l'annuler
    await page.tap('#ss-s2 .btn-more');
    await pe('delete');
    assert.equal(await page.locator('#planModal [data-id="s2"]').count(), 0);
    await done();
    await open();
    assert.equal(await page.isDisabled('#peUndo'), false);
    await pe('undo');
    assert.equal(await page.locator('#planModal [data-id="s2"]').count(), 1);
    await done();
    assert.deepEqual(peShape(await last()), peShape(start));
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Modifier mon plan au téléphone : une sous-partie change de chapitre, puis en devient un ; aucun total ne bouge', async () => {
    const doc = peDoc();
    doc.chapters[1].subsections[1].writtenPages = 5;
    const { ctx, page, plain, last, open, part, pe, done, foot } = await peOpen('u_pe_range', { doc });
    const start = await docOf(page, 'u_pe_range');
    const same = d => assert.deepEqual([target(d), written(d), d.activity], [90, 18, start.activity]);
    await open();
    // 1. Vers un chapitre qui avait déjà ses pages : elles restent chez lui, sous un nom que l'on dit
    await part('s2');
    await pe('into');
    assert.deepEqual(await page.$$eval('#planModal .pe-into button', l => l.map(b => b.textContent.trim())), ['Introduction', 'Cadre théorique', 'Résultats', 'Conclusion'], 'tous, sauf le sien');
    await page.tap('#planModal [data-pe="goto"][data-v="c3"]');
    await toastSeen(page, /Ce que «\sCadre théorique\s» contenait déjà s'appelle maintenant «\sCadre théorique, début\s»/);
    let d = await last();
    assert.deepEqual(peShape(d)[2], ['Cadre théorique', [['Cadre théorique, début', 30, 6], ['Les entretiens', 8, 5]]]);
    same(d);
    assert.deepEqual(await foot(), ['90 pages prévues en tout', '', '']);
    // 2. Puis un chapitre à elle seule, juste après
    await pe('up1');
    d = await last();
    assert.deepEqual(peShape(d).map(c => c[0]), ['Introduction', 'Présentation du terrain et de ses habitants', 'Cadre théorique', 'Les entretiens', 'Résultats', 'Conclusion']);
    assert.deepEqual(peShape(d)[3], ['Les entretiens', 8, 5]);
    same(d);
    // 3. Et l'inverse : un chapitre range ses pages dans un autre
    await pe('into');
    await page.tap('#planModal [data-pe="goto"][data-v="c2"]');
    d = await last();
    assert.deepEqual(peShape(d)[1], ['Présentation du terrain et de ses habitants', [['Le village', 12, 3], ['Les entretiens', 8, 5]]]);
    same(d);
    // 4. « Monter » et « Descendre » restent dans le chapitre : on n'en sort pas par mégarde
    assert.equal(await plain('#planModal .pe-rank > span'), '2e sur 2');
    assert.equal(await page.isDisabled('#planModal [data-pe="down"]'), true);
    await pe('up');
    assert.equal(await page.isDisabled('#planModal [data-pe="up"]'), true);
    // 5. Un chapitre ajouté pour y ranger des parties : son nombre n'était qu'une proposition, celui des parties le remplace
    await pe('add');
    await page.fill('#peNew', 'Méthode');
    await page.selectOption('#pePlace', 'after:c3');
    await page.tap('#peForm button[type="submit"]');
    assert.notEqual((await foot())[0], '90 pages prévues en tout');
    const id = (await last()).chapters[3].id;
    await part('s2');
    await pe('into');
    await page.tap(`#planModal [data-pe="goto"][data-v="${id}"]`);
    d = await last();
    assert.deepEqual(peShape(d)[3], ['Méthode', [['Les entretiens', 8, 5]]]);
    same(d);
    assert.deepEqual(await foot(), ['90 pages prévues en tout', '', '']);
    // 6. Tout se défait, geste par geste, jusqu'au plan de départ
    for (let i = 0; i < 6; i++) await pe('undo');
    assert.equal(await page.isDisabled('#peUndo'), true);
    await done();
    assert.deepEqual(peShape(await last()), peShape(start));
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Modifier mon plan au téléphone : coller un plan, lire l\'aperçu, l\'ajouter au sien sans rien remplacer', async () => {
    const { ctx, page, plain, last, open, part, pe, add, done, foot } = await peOpen('u_pe_colle');
    const start = await docOf(page, 'u_pe_colle');
    const peek = () => page.$$eval('#pePeek li', l => l.map(x => [x.classList.contains('sub'), x.classList.contains('had'), x.querySelector('span').textContent]));
    await open();
    await pe('paste');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'pePaste');
    assert.match(await plain('#peForm .pe-d'), /^Il s'ajoute au vôtre\./);
    // 1. Un tiret, un retrait ou « 4.1 » : une sous-partie. Ce qui est déjà au plan est reconnu
    await page.fill('#pePaste', 'Introduction\nCadre théorique\n- Les notions\n4. Méthode, 12 p.\n4.1 Le terrain\n4.2 Les entretiens\nDiscussion\n   Limites\nAnnexes');
    assert.deepEqual(await peek(), [[false, true, 'Introduction'], [false, true, 'Cadre théorique'], [true, false, 'Les notions'], [false, false, '4. Méthode'], [true, false, '4.1 Le terrain'], [true, false, '4.2 Les entretiens'],
      [false, false, 'Discussion'], [true, false, 'Limites'], [false, false, 'Annexes']]);
    assert.equal(await plain('#peCount'), '3 chapitres et 4 sous-parties à ajouter.');
    assert.match(await plain('#peSum'), /^Avec ce plan : \d+ pages, \d+ de plus$/);
    assert.deepEqual(peShape(await last()), peShape(start), 'un aperçu : rien n\'est encore ajouté');
    await add();
    let d = await last();
    assert.deepEqual(d.chapters.map(c => c.title), ['Introduction', 'Présentation du terrain et de ses habitants', 'Cadre théorique', 'Résultats', '4. Méthode', 'Discussion', 'Conclusion', 'Annexes']);
    assert.deepEqual(d.chapters[2].subsections.map(s => [s.title, s.targetPages, s.writtenPages]), [['Les notions', 30, 6]], 'le chapitre garde ses pages, prévues et écrites');
    assert.deepEqual(d.chapters[4].subsections.map(s => [s.title, s.targetPages]), [['4.1 Le terrain', 6], ['4.2 Les entretiens', 6]]);
    assert.deepEqual([written(d), d.activity], [13, start.activity]);
    assert.equal(await page.isVisible('#peForm'), false);
    // 2. Collé une deuxième fois : tout y est, rien ne se double
    await pe('paste');
    await page.fill('#pePaste', 'Introduction\nAnnexes');
    assert.equal(await plain('#peCount'), 'Tout est déjà dans votre plan.');
    assert.equal(await page.isDisabled('#pePut'), true);
    await pe('back');
    // 3. Un seul geste à annuler
    await pe('undo');
    assert.deepEqual(peShape(await last()), peShape(start));
    // 4. C'était le document entier : on le lit comme tel, au lieu d'en faire des titres
    await pe('paste');
    await page.evaluate(() => {
      const dt = new DataTransfer();
      dt.setData('text/plain', `Introduction\n${'Les haies du bocage disparaissent, et avec elles une manière de se tenir au vent. '.repeat(40)}`);
      document.getElementById('pePaste').dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    });
    await page.waitForSelector('#docxModal:not(.hidden)');
    assert.equal(await page.isVisible('#planModal'), false);
    assert.deepEqual(peShape(await last()), peShape(start));
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Modifier mon plan au téléphone : ce qu\'un autre appareil ou le chrono enregistre pendant ce temps n\'est ni effacé ni annulé', async () => {
    const uid = 'u_pe_deux';
    const { ctx, page, plain, last, open, part, pe, done, foot } = await peOpen(uid);
    // L'ordinateur note des pages, ou change un titre, sur le plan tel que le compte le connaît
    const other = (id, more) => page.evaluate(([u, id, more]) => window.__fbStore.remoteSet(`users/${u}/thesis/main`, {
      chapters: window.__fbStore.get(`users/${u}/thesis/main`).chapters.map(c => (c.id === id ? { ...c, ...more } : c)),
      updatedAt: new Date().toISOString(), clientId: 'autre-appareil',
    }), [uid, id, more]);
    const by = async id => (await last()).chapters.find(c => c.id === id);
    await open();
    await part('c4');
    await page.tap('#planModal [data-pe="more"]');
    assert.equal((await foot())[0], '93 pages, 3 de plus');
    await last();
    await other('c1', { writtenPages: 7 });
    await page.waitForFunction(() => document.getElementById('peUndo').disabled);
    // La partie ouverte le reste, l'effet sur le total aussi ; le geste d'avant ne s'annule plus : il effacerait les pages notées ailleurs
    assert.equal(await page.inputValue('#peTarget'), '25');
    assert.deepEqual([(await foot())[0], (await foot())[2], await page.isDisabled('#peUndo')], ['93 pages, 3 de plus', 'Garder 90 pages', true]);
    await page.tap('#planModal [data-pe="more"]');
    assert.deepEqual([(await by('c1')).writtenPages, (await by('c4')).targetPages], [7, 30], 'ses pages, et mon geste');
    await pe('undo');
    assert.deepEqual([(await by('c1')).writtenPages, (await by('c4')).targetPages], [7, 25]);
    // Pendant qu'on remplit un formulaire, rien ne bouge sous les doigts ; dès qu'il est refermé, le plan se met à jour
    await pe('after');
    await page.keyboard.type('Méthode');
    await other('c5', { title: 'Conclusion générale' });
    await page.waitForTimeout(1800);
    assert.equal(await page.inputValue('#peNew'), 'Méthode');
    assert.equal(await page.isVisible('#planModal [data-id="c5"] .pe-t'), true);
    await pe('back');
    await page.waitForFunction(() => /Conclusion générale/.test(document.querySelector('#planModal [data-id="c5"] .pe-t').textContent));
    // Une suppression, puis des pages notées ailleurs avant d'avoir annulé : le bouton du message s'en va, plutôt que de les effacer
    await part('c5');
    await pe('delete');
    await done();
    await toastSeen(page, /«\sConclusion générale\s» supprimé/);
    await last();
    await other('c1', { writtenPages: 8 });
    await page.waitForFunction(() => !document.querySelector('.toast .toast-act'));
    assert.equal((await by('c1')).writtenPages, 8);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Le chrono arrive au bout pendant que l'on change son plan : « Annuler » remet le plan, pas les minutes
    const o = await dfOpen(browser, 'u_pe_chrono', { tel: true, at: `${DF_DAY}T09:50:00+01:00`, plan: dfPlan({ daily: { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: false, won: [] },
      chrono: { day: DF_DAY, at: Date.parse(`${DF_DAY}T09:00:00+01:00`), off: 0, goal: 3600, where: 'ailleurs', work: 0, rest: 0, dev: 'autre' } }) });
    const was = (await o.saved()).chapters[0];
    await o.page.tap('#planEditBtn');
    await o.page.tap(`#planModal [data-id="${was.id}"] > .pe-box .pe-open`);
    await o.page.tap('#planModal [data-pe="more"]');
    await o.wait('10:30');
    let d = await o.saved();
    assert.ok(d.chapters[0].targetPages > was.targetPages);
    assert.equal(d.chrono, null);
    const minutes = d.time[DF_DAY];
    assert.ok(minutes && minutes.length, 'une heure d\'écriture');
    await toastSeen(o.page, /Défi réussi/);
    await o.page.clock.runFor(10000);
    assert.deepEqual(await toasts(o.page), []);
    await o.page.tap('#peUndo');
    d = await o.saved();
    assert.equal(d.chapters[0].targetPages, was.targetPages);
    assert.deepEqual([d.chrono, d.time[DF_DAY], await toasts(o.page)], [null, minutes, []], 'l\'heure reste au journal, et le défi n\'est pas fêté deux fois');
    assert.deepEqual(o.page._errors, []);
    await o.ctx.close();
  });

  await test('Modifier mon plan au téléphone : glisser une partie du doigt, dans la fenêtre ou au tableau de bord, puis annuler', async () => {
    const { ctx, page, last, open, pe, done } = await peOpen('u_pe_doigt');
    const start = peShape(await last());
    const finger = await ctx.newCDPSession(page);
    const touch = (type, x, y) => finger.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    const at = async (sel, part = 0.5) => { const r = await page.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height * part]; };
    /** Appuyer sur la poignée, glisser jusqu'à cet endroit, lâcher. */
    const drag = async (from, to, part) => {
      const [x, y] = await at(from);
      const [, z] = await at(to, part);
      await touch('touchStart', x, y);
      for (let i = 1; i <= 12; i++) { await touch('touchMove', x, y + ((z - y) * i) / 12); await page.waitForTimeout(25); }
      await page.waitForTimeout(250);
      await touch('touchEnd');
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => document.activeElement.matches('input, textarea')), false, 'la poignée n\'ouvre pas le clavier');
    };
    const order = d => d.chapters.map(c => c.id).join(' ');
    // Dans la fenêtre : un chapitre en premier
    await open();
    await page.waitForTimeout(400);                                        // la fenêtre a fini d'arriver : la poignée ne bouge plus
    await drag('#planModal [data-id="c4"] > .pe-box .pe-grip', '#planModal [data-id="c1"] > .pe-box', 0.2);
    assert.equal(order(await last()), 'c4 c1 c2 c3 c5');
    await pe('undo');
    assert.deepEqual(peShape(await last()), start);
    // … puis une sous-partie dans un autre chapitre : ce qu'il avait déjà prévu garde sa place, et le total ne bouge pas
    await drag('#planModal [data-id="s2"] > .pe-box .pe-grip', '#planModal [data-id="c4"] > .pe-box', 1.15);
    let d = await last();
    assert.deepEqual(peShape(d).filter((_, i) => i === 1 || i === 3), [
      ['Présentation du terrain et de ses habitants', [['Le village', 12, 3]]], ['Résultats', [['Résultats, début', 22, 0], ['Les entretiens', 8, 0]]]]);
    assert.deepEqual([target(d), written(d)], [90, 13]);
    await pe('undo');
    assert.deepEqual(peShape(await last()), start);
    await done();
    // Au tableau de bord, par la même poignée : le message permet de revenir en arrière
    const back = async what => {
      await toastSeen(page, new RegExp(`«\\s${what}\\s» déplacé`));
      await page.tap('.toast .toast-act');
      await toastSeen(page, /Votre plan est revenu comme avant/);
      assert.deepEqual(peShape(await last()), start);
    };
    await page.evaluate(() => document.getElementById('ch-c4').scrollIntoView({ block: 'center' }));
    await drag('#ch-c5 .ch-drag-handle', '#ch-c4 .chapter-header', 0.2);
    assert.equal(order(await last()), 'c1 c2 c3 c5 c4');
    await back('Conclusion');
    await page.evaluate(() => document.getElementById('ss-s1').scrollIntoView({ block: 'center' }));
    await drag('#ss-s2 .ss-drag-handle', '#ss-s1', 0.2);
    d = await last();
    assert.deepEqual(d.chapters[1].subsections.map(s => s.id), ['s2', 's1']);
    await back('Les entretiens');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  for (const [width, height, kb] of [[390, 844, 335], [320, 693, 290]]) await test(`Modifier mon plan (${width} × ${height}) : rien de coupé, tout se touche, chaque champ reste au-dessus du clavier`, async () => {
    const { ctx, page, open, part, pe, done } = await peOpen(`u_pe_${width}`, { width, height, kb });
    const free = height - kb;
    // Ce qui se touche fait 44 pixels au moins ; un titre va à la ligne, il ne se coupe pas ; rien ne dépasse sur le côté
    const fits = async where => {
      const bad = await page.evaluate(() => {
        const box = document.querySelector('#planModal .modal').getBoundingClientRect();
        const seen = [...document.querySelectorAll('#planModal button, #planModal input, #planModal textarea, #planModal select')].filter(e => e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
        return [
          ...seen.map(e => [e, e.closest('.pe-rank') ? e.closest('.pe-rank').getBoundingClientRect() : e.getBoundingClientRect()]).filter(([e, r]) => r.height < 43.5 || r.width < 43.5).map(([e, r]) => `${e.id || e.dataset.pe || e.className} : ${Math.round(r.width)} × ${Math.round(r.height)}`),
          ...seen.filter(e => { const r = e.getBoundingClientRect(); return r.left < box.left - 1 || r.right > box.right + 1; }).map(e => `${e.id || e.dataset.pe || e.className} dépasse`),
          ...[...document.querySelectorAll('#planModal .pe-t, #planModal .pe-act span, #planModal .pe-q, #planModal .btn, #planModal .pe-chip')].filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline').map(e => `« ${e.textContent.trim()} » coupé`),
          ...(document.documentElement.scrollWidth > innerWidth ? ['la page défile de côté'] : []),
        ];
      });
      assert.deepEqual(bad, [], where);
    };
    // Le champ touché, et les boutons du formulaire, restent au-dessus du clavier ; 16 px au moins, ou l'iPhone grossit la page
    const above = async (sel, ...more) => {
      await page.waitForTimeout(350);                                  // la partie ouverte finit de se placer
      await page.tap(sel);
      await board(page);
      await page.waitForTimeout(400);
      assert.ok(await page.$eval(sel, e => parseFloat(getComputedStyle(e).fontSize)) >= 16, `${sel} : 16 px`);
      for (const s of [sel, ...more]) {
        const r = await page.$eval(s, el => {
          const b = el.getBoundingClientRect();
          const on = y => { const x = document.elementFromPoint(b.left + b.width / 2, y); return !!x && (x === el || el.contains(x)); };
          return { top: b.top, bottom: b.bottom, clear: on(b.top + 4) && on((b.top + b.bottom) / 2) && on(b.bottom - 4) };
        });
        assert.ok(r.top >= 0 && r.bottom <= free + .5 && r.clear, `${s} : ${JSON.stringify(r)} pour ${free}`);
      }
      await board(page, false);
    };
    // L'accès : à côté du titre de « Mon plan »
    const [btn, h] = [await boxOf(page, '#planEditBtn'), await boxOf(page, '.toc-head h2')];
    assert.ok(btn.bottom - btn.top >= 44 && btn.right <= width && btn.top < h.bottom && btn.bottom > h.top, `Modifier ${JSON.stringify(btn)}, titre ${JSON.stringify(h)}`);
    // … et le « … » de chaque partie ; les titres s'y lisent en entier
    const small = await page.$$eval('#planCard .btn-more', l => l.map(e => e.getBoundingClientRect()).filter(r => r.width < 44 || r.height < 44 || r.right > innerWidth).length);
    const cut = await page.$$eval('#planCard .title-box > *', l => l.filter(e => e.scrollWidth > e.clientWidth + 1 || e.scrollHeight > e.clientHeight + 1).map(e => e.value));
    assert.deepEqual([small, cut], [0, []]);
    await open();
    await fits('la liste');
    await part('c2');
    await fits('un chapitre découpé');
    await above('#peName'); await above('#peTarget');
    await part('c4');
    await page.tap('#planModal .pe-chip[data-v="sent"]');
    await fits('un chapitre envoyé en relecture');
    await pe('split');
    await fits('découper');
    await above('#planModal .pe-cut >> nth=0', '#planModal [data-pe="cut"]');
    await pe('back');
    await pe('after');
    await fits('ajouter après');
    await above('#peNew', '#peForm button[type="submit"]'); await above('#peNewN', '#peForm button[type="submit"]');
    await pe('back');
    await part('s1');
    await fits('une sous-partie');
    await pe('into');
    await fits('changer de chapitre');
    await pe('back');
    await part('c3');
    await pe('split');
    for (const [i, t] of ['Les notions', 'Les auteurs', 'Les débats'].entries()) await page.fill(`#planModal .pe-cut >> nth=${i}`, t);
    await pe('share');
    await fits('répartir');
    await above('#planModal .pe-have >> nth=0');
    for (const i of [1, 2]) await above(`#planModal .pe-have >> nth=${i}`, '#planModal [data-pe="cut"]');
    await pe('back');
    await pe('delete');
    await fits('la question');
    await pe('back');
    await pe('paste');
    await fits('coller un plan');
    await above('#pePaste', '#pePut');
    // Collé, clavier ouvert : ce qui en est compris se lit aussitôt sous le cadre
    const seen = sel => page.$eval(sel, (el, h) => { const b = el.getBoundingClientRect(); const x = document.elementFromPoint(b.left + 20, (b.top + b.bottom) / 2); return b.top >= 0 && b.bottom <= h && !!x && el.contains(x); }, free);
    await page.tap('#pePaste');
    await board(page);
    await page.fill('#pePaste', 'Méthode\n- Le terrain\nDiscussion');
    for (const sel of ['#pePaste', '#peCount', '#pePeek li']) assert.ok(await seen(sel), `${sel} se lit au-dessus du clavier`);
    await board(page, false);
    await fits('l\'aperçu');
    await pe('back');
    // Le total a changé : la phrase, « Garder », « Annuler » et « Terminé » tiennent ensemble
    await part('c5');
    for (let i = 0; i < 4; i++) await page.tap('#planModal [data-pe="more"]');
    assert.ok(await page.isVisible('#peKeep') && await page.isVisible('#pePace'));
    await fits('le total qui prévient');
    await done();
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Plan et texte : un titre changé dans l\'un l\'est dans l\'autre, l\'ordre suit, un passage retiré du plan reste écrit', async () => {
    const uid = 'u_plan_texte';
    const doc = shelfPlan([0, 0, 0], { trackedSince: addDays(TODAY, -30) });
    doc.chapters[1].expanded = true;
    doc.chapters[1].subsections = [['s1', 'Terrain'], ['s2', 'Entretiens'], ['s3', 'Limites']].map(([id, title]) => ({ id, title, targetPages: 20, writtenPages: 0 }));
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'texte@example.com' }, store: { [`users/${uid}/thesis/main`]: doc } });
    await page.goto(BASE);
    await page.waitForSelector('#ss-s2');
    const last = async () => { await flush(page); return docOf(page, uid); };
    const sub = (d, id) => d.chapters[1].subsections.find(s => s.id === id);
    const heads = () => page.$$eval('.ProseMirror h1, .ProseMirror h2', l => l.map(e => e.textContent));
    const plan = async () => { await page.click('.sidebar [data-view="these"]'); await page.waitForSelector('#ss-s3'); };
    const text = async () => { await page.evaluate(() => window.openText('c2')); await edReady(page); };
    const under = async (title, words) => {
      await page.evaluate(x => {
        const h = [...document.querySelectorAll('.ProseMirror h1, .ProseMirror h2')].find(e => e.textContent === x);
        const r = document.createRange();
        r.setStart(h.nextElementSibling, 0);
        r.collapse(true);
        const s = getSelection(); s.removeAllRanges(); s.addRange(r);
      }, title);
      await page.waitForTimeout(80);
      await page.keyboard.insertText(words);
    };
    await text();
    assert.deepEqual(await heads(), ['Terrain', 'Entretiens', 'Limites']);
    await under('Terrain', `Le passage du terrain. ${SENT.repeat(8)}`);
    await under('Entretiens', `Le passage des entretiens. ${SENT.repeat(16)}`);
    await under('Limites', `Le passage des limites. ${SENT.repeat(4)}`);
    await edSave(page);
    await plan();
    let d = await last();
    const wrote = ['s1', 's2', 's3'].map(id => sub(d, id).writtenPages);
    assert.ok(wrote[1] > wrote[0] && wrote[0] > wrote[2] && wrote[2] > 0, JSON.stringify(wrote));
    const today = dayOf(d);

    // 1. Renommée au plan : son titre suit dans le texte, sans que la journée y gagne ou y perde
    await page.fill('#ss-s1 .editable', 'Enquête par questionnaire');
    await page.keyboard.press('Enter');
    assert.equal(sub(await last(), 's1').was, 'Terrain');
    await page.click('#ss-s2 .btn-more');
    await page.click('#planModal [data-pe="text"]');
    await edReady(page);
    await until(async () => (await heads())[0] === 'Enquête par questionnaire', 'le titre du texte');
    assert.match(await page.evaluate(() => getSelection().anchorNode.textContent), /^Le passage des entretiens/, 'on arrive au passage demandé');
    await until(async () => sub(await last(), 's1').was === undefined, 'l\'ancien nom oublié une fois le texte à jour');
    assert.equal(dayOf(await last()), today);
    await until(async () => /Enquête par questionnaire/.test(await cloudBody(page, uid, 'c2')), 'le texte du compte');

    // 2. Changé dans le texte : le plan suit, et les pages restent à la même sous-partie
    await page.click('.ProseMirror h2:text-is("Entretiens"), .ProseMirror h1:text-is("Entretiens")', { clickCount: 3 });
    await page.keyboard.insertText('Paroles d\'enquêtés');
    await edSave(page);
    d = await last();
    assert.deepEqual(d.chapters[1].subsections.map(s => s.title), ['Enquête par questionnaire', 'Paroles d\'enquêtés', 'Limites']);
    near(sub(d, 's2').writtenPages, wrote[1], 0.11, 'ses pages');

    // 3. L'ordre changé au plan : le texte suit, sans question ; remis au plan, il revient
    await plan();
    await page.click('#ss-s3 .btn-more');
    await page.click('#planModal [data-pe="up"]');
    await page.click('#planModal [data-pe="up"]');
    await page.keyboard.press('Escape');
    const before = ['Enquête par questionnaire', 'Paroles d\'enquêtés', 'Limites'];
    const after = ['Limites', 'Enquête par questionnaire', 'Paroles d\'enquêtés'];
    const follows = async want => {
      await text();
      await until(async () => JSON.stringify(await heads()) === JSON.stringify(want), `le texte dans l'ordre ${want.join(', ')}`);
      assert.equal(await page.isVisible('#wrBanner >> text=Vous avez changé'), false, 'aucune question');
      await until(async () => !(await last()).writer.moves.length, 'plus rien n\'attend');
    };
    await follows(after);
    assert.match(await edText(page), /Limites\s*Le passage des limites[\s\S]*Enquête par questionnaire\s*Le passage du terrain[\s\S]*Paroles d'enquêtés\s*Le passage des entretiens/);
    await plan();
    await page.click('#ss-s3 .btn-more');
    await page.click('#planModal [data-pe="down"]');
    await page.click('#planModal [data-pe="down"]');
    await page.keyboard.press('Escape');
    await follows(before);
    await plan();
    await page.click('#ss-s3 .btn-more');
    await page.click('#planModal [data-pe="up"]');
    await page.click('#planModal [data-pe="up"]');
    await page.keyboard.press('Escape');
    await follows(after);
    d = await last();
    assert.equal(d.chapters[1].moved, undefined);
    near(sub(d, 's2').writtenPages, wrote[1], 0.11, 'chaque passage garde ses pages');
    near(dayOf(d), today, 0.11, 'déplacer n\'est pas écrire');

    // 4. Retirée du plan : la question dit où vont ses pages, et le texte reste entier
    await plan();
    await page.click('#ss-s2 .btn-more');
    await page.click('#planModal [data-pe="delete"]');
    assert.match(await page.textContent('#planModal [role="alertdialog"] .pe-d'), /reste dans l'éditeur\s: ses pages iront à «\sEnquête par questionnaire\s»/);
    await page.click('#planModal [data-pe="gone"]');
    await page.click('#peDone');
    d = await last();
    near(sub(d, 's1').writtenPages, wrote[0] + wrote[1], 0.21, 'ses pages chez la voisine');
    await text();
    assert.match(await edText(page), /Le passage des entretiens/);
    await edSave(page);
    near(sub(await last(), 's1').writtenPages, wrote[0] + wrote[1], 0.21, 'et l\'éditeur dit la même chose');

    // 5. Exporté sans être rouvert : le fichier porte les titres du plan
    await edList(page);
    await plan();
    await page.fill('#ss-s3 .editable', 'Ce que l\'enquête ne dit pas');
    await page.keyboard.press('Enter');
    await flush(page);
    await goWrite(page);
    await page.click('#wrLib .lib-row:has-text("État de l\'art") [aria-label^="Autres actions"]');
    await page.click('#wrTextModal >> text=Exporter');
    await page.click('#wrExpMore summary');
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#wrExpModal >> text=Texte brut')]);
    assert.match(fs.readFileSync(await file.path(), 'utf8'), /Ce que l'enquête ne dit pas/);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  // Le texte suit la partie (write.js, passages.js) : ce que le plan change de place, les textes de l'éditeur le suivent. Au téléphone.
  const mvPlan = (more = {}) => {
    const d = shelfPlan([0, 0, 0], { trackedSince: addDays(TODAY, -30), writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: {} }, ...more });
    d.chapters[1].subsections = [['s1', 'Terrain'], ['s2', 'Entretiens']].map(([id, title]) => ({ id, title, targetPages: 20, writtenPages: 0 }));
    return d;
  };
  const mvOpen = async (uid, { plan = mvPlan(), store = {}, config = null, init = null, at = null } = {}) => {
    const o = await newPage(browser, { viewport: { width: 390, height: 844 }, touch: true, user: { uid, email: 'suit@example.com' }, store: { [`users/${uid}/thesis/main`]: plan, ...store }, config });
    if (init) await o.ctx.addInitScript(init);
    if (at) await o.page.clock.install({ time: at });
    await o.page.goto(BASE);
    await o.page.waitForSelector('.chapter-card');
    return o;
  };
  const MV_WORDS = 'aube bocage canal digue estran friche gravier halage iode jonc kayak lande marais noroît orme phare quai rive sable talus usure vase wagon xylème yole zostère'.split(' ');
  /** Un passage que l'on reconnaît partout : tant de phrases, numérotées, qui portent son nom. */
  const mvSay = (name, n, from = 1) => Array.from({ length: n }, (_, i) => `${name}, phrase ${i + from} : ${MV_WORDS[(i + from) % MV_WORDS.length]}, l'enquête avance au rythme des saisons et des rencontres, sans rien laisser de côté.`).join(' ');
  /** Un texte en raccourci : « # Terrain » pour un titre, « Le terrain 1-12 » pour les phrases qui le suivent (une phrase perdue ou en double se voit). */
  const mvBrief = doc => {
    const plain = n => (n.text || '') + (n.content || []).map(plain).join('');
    return ((doc && doc.content) || []).map(n => {
      const t = plain(n);
      if (n.type === 'heading') return `${'#'.repeat(n.attrs.level)} ${t}`;
      const runs = [];
      for (const [, name, k] of t.matchAll(/([^.,:]+), phrase (\d+) :/g)) {
        const last = runs[runs.length - 1];
        if (last && last.name === name.trim() && last.b + 1 === Number(k)) last.b = Number(k); else runs.push({ name: name.trim(), a: Number(k), b: Number(k) });
      }
      return runs.length ? runs.map(r => `${r.name} ${r.a}-${r.b}`).join(' + ') : t;
    }).filter(Boolean);
  };
  /** Les textes du compte, en raccourci : { c2: ['# Terrain', 'Le terrain 1-12'], … } ; celui d'un chapitre sur cet appareil. */
  const mvCloud = async (page, uid, only = '') => {
    const out = {};
    for (const p of await cloudTexts(page, uid)) {
      const ch = p.split('/').pop();
      if (/^[cs]\d$/.test(ch) && (!only || only === ch)) out[ch] = mvBrief(JSON.parse(await cloudBody(page, uid, ch) || 'null'));
    }
    return only ? out[only] : out;
  };
  const mvHere = async (page, uid, ch) => mvBrief((await edRec(page, uid, ch) || {}).doc);
  /** Ouvre le texte d'un chapitre, prêt à écrire ; le curseur au bout du passage de ce titre ('' : du premier paragraphe). */
  const mvText = async (page, uid, ch) => {
    const title = (await docOf(page, uid)).chapters.find(c => c.id === ch).title;
    await page.evaluate(id => window.openText(id), ch);
    await page.waitForFunction(t => (document.getElementById('wrTitle') || {}).textContent === t && document.querySelector('#wr:not(.hidden) .wr-text[contenteditable="true"]'), title);
  };
  const mvAt = async (page, title) => {
    await page.evaluate(t => {
      const at = t ? [...document.querySelectorAll('.ProseMirror h1, .ProseMirror h2')].find(h => h.textContent === t).nextElementSibling : document.querySelector('.ProseMirror p');
      const r = document.createRange();
      r.selectNodeContents(at);
      r.collapse(false);
      document.querySelector('.ProseMirror').focus();
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    }, title);
    await page.waitForTimeout(80);
  };
  /** Écrit ces passages dans le texte d'un chapitre : { 'Terrain': '…' } sous ce titre, { '': '…' } au début ; puis attend que le compte les ait. */
  const mvWrite = async (page, uid, ch, passages) => {
    await mvText(page, uid, ch);
    for (const [title, text] of Object.entries(passages)) { await mvAt(page, title); await page.keyboard.insertText(text); }
    await edSave(page);
    const names = Object.values(passages).map(t => t.slice(0, t.indexOf(' :')));
    await until(async () => { const b = await cloudBody(page, uid, ch); return names.every(n => b.includes(n)); }, `le texte de ${ch} dans le compte`);
  };
  /** Un geste dans « Modifier mon plan », ouvert sur cette partie : mvDo(page, 's1', 'into', 'goto:c3'). */
  const mvDo = async (page, id, ...acts) => {
    await page.evaluate(x => { window.setView('these'); window.openPlanEdit(x); }, id);
    for (const a of acts) { const [act, v] = a.split(':'); await page.tap(`#planModal [data-pe="${act}"]${v ? `[data-v="${v}"]` : ''}`); }
    await page.tap('#planModal [data-pe="done"]');
    await page.waitForSelector('#planModal.hidden', { state: 'attached' });
    await flush(page);
  };
  /** La page rouverte, sur l'éditeur. */
  const mvReload = async page => {
    await page.reload();
    await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)');
    await page.evaluate(() => window.setView('write'));
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row, #wr:not(.hidden) .wr-text');
  };
  const mvMoves = async (page, uid) => ((await docOf(page, uid)).writer.moves || []).map(m => `${m.id}<${m.from}`);
  /** L'éditeur s'ouvre (ou y est déjà) : plus aucun passage n'attend. */
  const mvSettled = async (page, uid, ms = 9000) => {
    await page.evaluate(() => { if (document.getElementById('viewWrite').classList.contains('hidden')) window.setView('write'); });
    await until(async () => (await mvMoves(page, uid)).length === 0, 'plus aucun passage en attente', ms);
    await flush(page);
  };
  const mvPages = d => d.chapters.map(c => [c.title, ...(c.subsections.length ? c.subsections.map(s => `${s.title} ${s.writtenPages}`) : [`${c.writtenPages}`])].join(' / '));

  await test('Le texte suit la partie, au téléphone : une sous-partie change de chapitre avec son passage, sans rien compter ni perdre', async () => {
    const uid = 'u_suit1';
    const { ctx, page } = await mvOpen(uid);
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await flush(page);
    const before = await docOf(page, uid);
    const [p1, p2, p3] = ['s1', 's2', 'c3'].map(id => pagesIn(before, id));
    assert.ok(p1 > p3 && p3 > p2 && p2 > 0, JSON.stringify([p1, p2, p3]));
    const day = dayOf(before);
    const words = { c2: (await edRec(page, uid, 'c2')).w, c3: (await edRec(page, uid, 'c3')).w };

    // 1. Au plan, « Terrain » passe dans « Méthode » : ses pages le suivent tout de suite, son passage dès que l'éditeur s'ouvre
    await mvDo(page, 's1', 'into', 'goto:c3');
    let d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => [c.id, c.subsections.map(s => s.title)]), [['c1', []], ['c2', ['Entretiens']], ['c3', ['Méthode, début', 'Terrain']]]);
    const lead = d.chapters[2].subsections[0].id;
    assert.deepEqual([pagesIn(d, 's1'), pagesIn(d, 's2'), pagesIn(d, lead), dayOf(d)], [p1, p2, p3, day]);
    assert.deepEqual(await mvMoves(page, uid), [`${lead}<c3`, 's1<c2']);
    assert.deepEqual(await mvCloud(page, uid), { c2: ['# Terrain', 'Le terrain 1-14', '# Entretiens', 'Les entretiens 1-6'], c3: ['La méthode 1-9'] });
    await page.tap('.tabbar [data-view="write"]');
    await toastSeen(page, /«\sTerrain\s» est maintenant dans «\sMéthode\s», comme dans votre plan\./);
    await mvSettled(page, uid);
    const texts = { c2: ['# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-9', '# Terrain', 'Le terrain 1-14'] };
    assert.deepEqual(await mvCloud(page, uid), texts);
    assert.deepEqual([await mvHere(page, uid, 'c2'), await mvHere(page, uid, 'c3')], [texts.c2, texts.c3]);
    d = await docOf(page, uid);
    near(pagesIn(d, 's1'), p1, 0.11, 'ses pages');
    near(pagesIn(d, 's2'), p2, 0.11, 'celles de sa voisine');
    near(pagesIn(d, lead), p3, 0.11, 'celles du chapitre où elle arrive');
    assert.equal(dayOf(d), day, 'personne n\'a rien écrit');
    assert.deepEqual([d.rework || {}, d.cuts || {}], [before.rework || {}, before.cuts || {}]);
    const there = pagesIn(d, 's1');

    // 2. À l'écran : dans l'ordre du plan, prêt à écrire, et ce qu'on y ajoute compte, rien d'autre
    await edChapter(page, 'Méthode');
    assert.equal(await page.isVisible('#wrBanner'), false);
    assert.deepEqual(await page.$$eval('.ProseMirror h1, .ProseMirror h2', l => l.map(e => e.textContent)), ['Méthode, début', 'Terrain']);
    await mvAt(page, 'Terrain');
    await page.keyboard.insertText(` ${mvSay('Le terrain', 10, 15)}`);
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    near(dayOf(d), day + 0.38, 0.06, 'dix phrases de plus');
    near(pagesIn(d, 's1'), there + 0.38, 0.11, 'dans la partie');
    const day2 = dayOf(d);

    // 3. Le texte d'avant se retrouve dans les versions des deux chapitres
    const versions = async () => { await edVersions(page); const t = (await page.textContent('#wrVerAll')).replace(/\s+/g, ' '); await page.keyboard.press('Escape'); return t; };
    assert.match(await versions(), new RegExp(`(?:Avant un changement du plan|Enregistré par vous) ?${words.c3} mots`));
    await edChapter(page, 'État de l\'art');
    assert.match(await versions(), new RegExp(`(?:Avant un changement du plan|Enregistré par vous) ?${words.c2} mots`));

    // 4. Rouverte, la page ne refait rien
    await mvReload(page);
    await page.waitForTimeout(1500);
    assert.deepEqual(await mvCloud(page, uid), { ...texts, c3: ['# Méthode, début', 'La méthode 1-9', '# Terrain', 'Le terrain 1-24'] });
    d = await docOf(page, uid);
    assert.deepEqual([dayOf(d), await mvMoves(page, uid)], [day2, []]);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : une sous-partie devient un chapitre, puis redevient une sous-partie, avec son texte à chaque fois', async () => {
    const uid = 'u_suit2';
    const { ctx, page } = await mvOpen(uid);
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await flush(page);
    let d = await docOf(page, uid);
    const [p1, p2, day] = [pagesIn(d, 's1'), pagesIn(d, 's2'), dayOf(d)];

    // 1. Elle devient un chapitre : son passage en est le texte, sans son titre, qui est désormais celui du chapitre
    await mvDo(page, 's1', 'up1');
    assert.deepEqual(await mvMoves(page, uid), ['s1<c2']);
    await mvSettled(page, uid);
    assert.deepEqual(await mvCloud(page, uid), { c2: ['# Entretiens', 'Les entretiens 1-6'], s1: ['Le terrain 1-14'] });
    d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => c.id), ['c1', 'c2', 's1', 'c3']);
    near(pagesIn(d, 's1'), p1, 0.11, 'ses pages');
    near(pagesIn(d, 's2'), p2, 0.11, 'celles de sa voisine');
    assert.equal(dayOf(d), day, 'personne n\'a rien écrit');
    await mvText(page, uid, 's1');
    await typeAtEnd(page, ` ${mvSay('Le terrain', 10, 15)}`);
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    const [p1b, dayB] = [pagesIn(d, 's1'), dayOf(d)];
    near(dayB, day + 0.38, 0.06, 'dix phrases de plus');

    // 2. Elle redevient une sous-partie : son texte retrouve un titre, et le chapitre qu'elle était ne reste pas dans la liste
    await mvDo(page, 's1', 'into', 'goto:c2');
    assert.deepEqual(await mvMoves(page, uid), ['s1<s1']);
    await mvSettled(page, uid);
    const back = ['# Entretiens', 'Les entretiens 1-6', '# Terrain', 'Le terrain 1-24'];
    assert.deepEqual(await mvCloud(page, uid), { c2: back, s1: [] });
    assert.deepEqual([await mvHere(page, uid, 'c2'), await mvHere(page, uid, 's1')], [back, []]);
    d = await docOf(page, uid);
    near(pagesIn(d, 's1'), p1b, 0.11, 'ses pages');
    near(pagesIn(d, 's2'), p2, 0.11, 'celles de sa voisine');
    assert.equal(dayOf(d), dayB);
    await edList(page);
    assert.deepEqual(await page.$$eval('#wrLib .lib-t', l => l.map(e => e.textContent.trim())), ['Introduction', 'État de l\'art', 'Méthode']);

    // 3. Et encore une fois : rien ne se perd à force d'aller et venir
    await mvDo(page, 's1', 'up1');
    await mvSettled(page, uid);
    assert.deepEqual(await mvCloud(page, uid), { c2: ['# Entretiens', 'Les entretiens 1-6'], s1: ['Le terrain 1-24'] });
    d = await docOf(page, uid);
    near(pagesIn(d, 's1'), p1b, 0.11, 'ses pages');
    assert.equal(dayOf(d), dayB);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /** Le réseau s'en va, ou revient. Au retour, le compte répond déjà quand le navigateur l'annonce. */
  const mvNet = async (ctx, page, on) => {
    const account = () => page.evaluate(x => { window.__fbConfig = { ...(window.__fbConfig || {}), offline: !x }; }, on);
    if (on) await account();
    await ctx.setOffline(!on);
    if (!on) await account();
  };

  await test('Le texte suit la partie, au téléphone : sans réseau le passage attend et cela se dit, il arrive au retour, avec ce qu\'on y a écrit entre-temps', async () => {
    const uid = 'u_suit3';
    const { ctx, page } = await mvOpen(uid);
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await flush(page);
    let d = await docOf(page, uid);
    const [p1, p2, p3, day] = [pagesIn(d, 's1'), pagesIn(d, 's2'), pagesIn(d, 'c3'), dayOf(d)];

    // 1. Sans réseau, le plan change quand même ; les textes restent où ils sont, et l'écran dit où est le passage
    await mvNet(ctx, page, false);
    await mvDo(page, 's1', 'into', 'goto:c3');
    await page.tap('.tabbar [data-view="write"]');
    await page.waitForSelector('#wrBanner:not(.hidden)');
    assert.match((await page.textContent('#wrBanner')).replace(/\s+/g, ' ').trim(), /^« Terrain » est encore dans « État de l'art »\. Il arrivera dès que la connexion reviendra\. Ouvrir « État de l'art »$/);
    await mvAt(page, '');
    await page.keyboard.insertText(` ${mvSay('La méthode', 5, 10)}`);
    await edSave(page);
    assert.deepEqual(await mvHere(page, uid, 'c3'), ['La méthode 1-14']);

    // 2. Un geste mène au passage, encore à son ancienne place : on peut y écrire
    await page.tap('#wrBanner >> text=Ouvrir');
    await page.waitForFunction(() => document.getElementById('wrTitle').textContent === 'État de l\'art' && document.querySelector('.wr-text[contenteditable="true"]'));
    await mvAt(page, 'Terrain');
    await page.keyboard.insertText(` ${mvSay('Le terrain', 5, 15)}`);
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    assert.equal((await mvMoves(page, uid)).length, 2);
    near(pagesIn(d, 's1'), p1 + 0.19, 0.11, 'ce qu\'on y écrit compte pour elle, là où le plan la range');
    near(dayOf(d), day + 0.38, 0.06, 'dix phrases de plus');

    // 3. Un fichier demandé maintenant suit déjà le plan
    await edList(page);
    await page.tap('#wrLib .lib-row:has(.lib-t:text-is("Méthode")) [aria-label^="Autres actions"]');
    await page.tap('#wrTextModal >> text=Exporter');
    await page.tap('#wrExpMore summary');
    const [file] = await Promise.all([page.waitForEvent('download'), page.tap('#wrExpModal >> text=Texte brut')]);
    const out = fs.readFileSync(await file.path(), 'utf8').replace(/\s+/g, ' ');
    assert.match(out, /Méthode, début.*La méthode, phrase 14 .*Terrain.*Le terrain, phrase 19 /);
    assert.doesNotMatch(out, /Les entretiens/);

    // 4. Le réseau revient : le passage rejoint sa place, une seule fois, entier
    await mvNet(ctx, page, true);
    await mvSettled(page, uid, 20000);
    const texts = { c2: ['# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-14', '# Terrain', 'Le terrain 1-19'] };
    assert.deepEqual(await mvCloud(page, uid), texts);
    assert.deepEqual([await mvHere(page, uid, 'c2'), await mvHere(page, uid, 'c3')], [texts.c2, texts.c3]);
    const after = await docOf(page, uid);
    assert.equal(dayOf(after), dayOf(d), 'le journal n\'a pas bougé');
    near(pagesIn(after, 's1'), pagesIn(d, 's1'), 0.21, 'ses pages, sans le haut de page du chapitre qu\'elle ouvrait');
    near(pagesIn(after, 's2'), p2, 0.11, 'celles de sa voisine');
    near(pagesIn(after, 'c3') - pagesIn(after, 's1'), p3 + 0.19, 0.16, 'celles du chapitre où elle arrive');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /** Tout ce qu'un appareil a envoyé au compte arrive sur l'autre. */
  const mvSend = async (from, to, uid) => {
    const all = await from.evaluate(u => Object.fromEntries(Object.entries(window.__fbStore.all()).filter(([k]) => k.startsWith(`users/${u}/`))), uid);
    await to.evaluate(docs => window.__fbStore.remoteAll(docs), all);
    await to.waitForTimeout(400);
  };

  await test('Le texte suit la partie : le plan changé sur un appareil, les passages rangés par l\'autre, puis par les deux à la fois', async () => {
    const uid = 'u_suit4';
    const a = await mvOpen(uid);
    await mvWrite(a.page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(a.page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await mvDo(a.page, 's1', 'into', 'goto:c3');
    const before = await docOf(a.page, uid);
    assert.equal(before.writer.moves.length, 2);

    // 1. L'autre appareil n'a encore aucun de ces textes : il les reçoit du compte, puis range le passage
    const b = await newPage(browser, { user: { uid, email: 'suit@example.com' }, store: await a.page.evaluate(() => window.__fbStore.all()) });
    await b.page.goto(BASE);
    await b.page.waitForSelector('.chapter-card');
    await mvSettled(b.page, uid);
    const texts = { c2: ['# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-9', '# Terrain', 'Le terrain 1-14'] };
    assert.deepEqual(await mvCloud(b.page, uid), texts);
    const same = async (d, what) => {
      for (const id of ['s1', 's2', 'c3']) near(pagesIn(d, id), pagesIn(before, id), id === 'c3' ? 0.21 : 0.11, `${what}, ${id}`);
      assert.equal(dayOf(d), dayOf(before), what);
    };
    await same(await docOf(b.page, uid), 'l\'autre appareil');

    // 2. Le premier s'y met aussi, avant d'avoir reçu ce que l'autre a fait : le même résultat, et rien en double quand ils se retrouvent
    await mvSettled(a.page, uid);
    assert.deepEqual(await mvCloud(a.page, uid), texts);
    await mvSend(b.page, a.page, uid);
    await mvSend(a.page, b.page, uid);
    for (const { page } of [a, b]) {
      await page.waitForTimeout(1200);
      assert.deepEqual(await mvCloud(page, uid), texts);
      assert.deepEqual([await mvHere(page, uid, 'c2'), await mvHere(page, uid, 'c3')], [texts.c2, texts.c3]);
      await same(await docOf(page, uid), 'les deux');
    }

    // 3. L'un écrit dans le passage et le remet où il était : l'autre reçoit tout, une seule fois
    await mvText(a.page, uid, 'c3');
    await mvAt(a.page, 'Terrain');
    await a.page.keyboard.insertText(` ${mvSay('Le terrain', 5, 15)}`);
    await edSave(a.page);
    await mvDo(a.page, 's1', 'into', 'goto:c2');
    await mvSettled(a.page, uid);
    const back = { c2: ['# Entretiens', 'Les entretiens 1-6', '# Terrain', 'Le terrain 1-19'], c3: ['# Méthode, début', 'La méthode 1-9'] };
    assert.deepEqual(await mvCloud(a.page, uid), back);
    await mvSend(a.page, b.page, uid);
    await mvText(b.page, uid, 'c2');
    await b.page.waitForTimeout(1200);
    assert.deepEqual(await mvCloud(b.page, uid), back);
    assert.deepEqual(await mvHere(b.page, uid, 'c2'), back.c2);
    assert.match(await edText(b.page), /Le terrain, phrase 19/);
    assert.equal(dayOf(await docOf(b.page, uid)), dayOf(await docOf(a.page, uid)));
    assert.deepEqual([a.page._errors, b.page._errors], [[], []]);
    await a.ctx.close();
    await b.ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : un appareil resté sans réseau renvoie son ancien texte, ou son ancien plan, rien ne se perd ni ne se double', async () => {
    const uid = 'u_suit5';
    const key = `users/${uid}/thesis/main`;
    const { ctx, page } = await mvOpen(uid);
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await flush(page);
    const old = { main: await docOf(page, uid), c2: JSON.parse(await cloudBody(page, uid, 'c2')), c3: JSON.parse(await cloudBody(page, uid, 'c3')) };
    await mvDo(page, 's1', 'into', 'goto:c3');
    await mvSettled(page, uid);
    const day = dayOf(await docOf(page, uid));
    // L'ancien texte, avec ce qu'on y a encore écrit là-bas : il arrive par-dessus le nôtre, sans rien savoir du passage déplacé
    const late = async (ch, doc, name, more) => {
      const add = n => (n.type === 'text' && n.text.startsWith(name) ? { ...n, text: `${n.text} ${more}` } : { ...n, ...(n.content ? { content: n.content.map(add) } : {}) });
      await page.evaluate(([u, c, body]) => {
        const was = window.__fbStore.get(`users/${u}/texts/${c}`);
        window.__fbStore.remoteSet(`users/${u}/texts/${c}`, { v: 1, body, w: 500, c: body.length, at: Date.now(), rev: was.rev + 3, dev: 'vieuxtelephone', title: was.title, vers: [] }, false);
      }, [uid, ch, JSON.stringify(add(doc))]);
    };
    const texts = () => mvCloud(page, uid);
    const settled = (want, what) => until(async () => JSON.stringify(await texts()) === JSON.stringify(want), what, 15000).catch(async () => assert.deepEqual(await texts(), want, what));

    // 1. Le texte d'où le passage est parti revient avec lui, et cinq phrases de plus : elles rejoignent le passage, une seule fois
    await late('c2', old.c2, 'Le terrain', mvSay('Le terrain', 5, 15));
    await mvReload(page);
    await settled({ c2: ['# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-9', '# Terrain', 'Le terrain 1-19'] }, 'la copie restée en arrière');

    // 2. Celui où il est arrivé revient sans lui : le passage se retrouve dans les versions, et reprend sa place
    await mvText(page, uid, 'c3');
    await late('c3', old.c3, 'La méthode', mvSay('La méthode', 3, 10));
    await settled({ c2: ['# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-12', '# Terrain', 'Le terrain 1-19'] }, 'le passage effacé de là-bas');
    await until(async () => /Le terrain, phrase 19/.test(await edText(page)), 'à l\'écran aussi');
    await flush(page);
    let d = await docOf(page, uid);
    assert.deepEqual([d.writer.moves, dayOf(d)], [[], day], 'rien de tout cela n\'a été écrit ici');

    // 3. Son ancien plan arrive aussi : le passage suit le plan, là où il le range, sans rester en double
    await late('c2', old.c2, 'Les entretiens', mvSay('Les entretiens', 2, 7));
    await page.evaluate(([k, x]) => window.__fbStore.remoteSet(k, x), [key, { chapters: old.main.chapters, writer: { moves: [] }, updatedAt: new Date(Date.now() + 1000).toISOString(), clientId: 'vieux-telephone' }]);
    await settled({ c2: ['# Terrain', 'Le terrain 1-19', '# Entretiens', 'Les entretiens 1-8'], c3: ['# Méthode, début', 'La méthode 1-12'] }, 'le plan d\'avant');
    await flush(page);
    d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => c.subsections.map(s => s.id)), [[], ['s1', 's2'], []]);
    assert.deepEqual([d.writer.moves, dayOf(d)], [[], day]);
    near(pagesIn(d, 's1'), pagesIn(old.main, 's1') + 0.22, 0.13, 'ses pages, avec les cinq phrases');
    near(pagesIn(d, 'c3'), pagesIn(old.main, 'c3') + 0.13, 0.16, 'celles du chapitre qu\'elle quitte');

    // 4. Le plus courant : il a écrit dans le chapitre où le passage était arrivé, et renvoie donc ce texte et son plan. Le passage
    //    n'est plus dans aucun texte : il se retrouve dans les versions, et revient là où ce plan le range
    await mvDo(page, 's1', 'into', 'goto:c3');
    await mvSettled(page, uid);
    await flush(page);
    await late('c3', old.c3, 'La méthode', mvSay('La méthode', 4, 10));
    await page.evaluate(([k, x]) => window.__fbStore.remoteSet(k, x), [key, { chapters: d.chapters, writer: { moves: [] }, updatedAt: new Date(Date.now() + 2000).toISOString(), clientId: 'vieux-telephone' }]);
    await settled({ c2: ['# Terrain', 'Le terrain 1-19', '# Entretiens', 'Les entretiens 1-8'], c3: ['La méthode 1-13'] }, 'le texte et le plan d\'avant');
    await flush(page);
    const end = await docOf(page, uid);
    assert.deepEqual([end.writer.moves, dayOf(end)], [[], day]);
    near(pagesIn(end, 's1'), pagesIn(d, 's1'), 0.11, 'ses pages');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /** Le plan change sur un autre appareil, qui n'a pas touché aux textes. */
  let mvIds = 0;
  const mvElse = async (page, uid, gesture) => {
    const P = await import(path.join(DIR, '..', 'plan.js'));
    const d = await docOf(page, uid);
    const { moves } = gesture(P, d.chapters, () => `ailleurs${++mvIds}`);
    await page.evaluate(([k, x]) => window.__fbStore.remoteSet(k, x), [`users/${uid}/thesis/main`,
      { chapters: d.chapters, writer: { moves: P.follow(d.writer.moves, moves) }, updatedAt: new Date(Date.now() + 1000).toISOString(), clientId: 'autre-appareil' }]);
  };
  const mvHeads = page => page.$$eval('.ProseMirror h1, .ProseMirror h2', l => l.map(e => e.textContent));
  const mvCaret = page => page.evaluate(() => { const s = getSelection(); return s.anchorNode.textContent.slice(Math.max(0, s.anchorOffset - 24), s.anchorOffset); });

  await test('Le texte suit la partie, au téléphone : le chapitre est ouvert et l\'on y écrit quand le plan change ailleurs, ni une frappe ni le curseur ne se perdent', async () => {
    const uid = 'u_suit6';
    const { ctx, page } = await mvOpen(uid);
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await flush(page);
    const day = dayOf(await docOf(page, uid));

    // 1. Pendant qu'on écrit, rien ne bouge ; à la première pause, le passage arrive plus bas, et le curseur reste dans sa phrase
    await mvAt(page, '');
    await mvElse(page, uid, (P, l, id) => P.placeSub(l, 's1', 'c3', Infinity, id));
    for (let n = 10; n < 18; n++) { await page.keyboard.insertText(` ${mvSay('La méthode', 1, n)}`); await page.waitForTimeout(280); }
    assert.equal((await mvMoves(page, uid)).length, 2, 'on écrit encore : le passage attend');
    await mvSettled(page, uid);
    assert.deepEqual(await mvHeads(page), ['Méthode, début', 'Terrain']);
    assert.equal(await mvCaret(page), 'sans rien laisser de côté.'.slice(-24));
    assert.match(await page.evaluate(() => getSelection().anchorNode.textContent), /^La méthode, phrase 1 /);
    await page.keyboard.insertText(` ${mvSay('La méthode', 1, 18)}`);
    await edSave(page);
    await flush(page);
    let texts = { c2: ['# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-18', '# Terrain', 'Le terrain 1-14'] };
    assert.deepEqual(await mvCloud(page, uid), texts);
    near(dayOf(await docOf(page, uid)), day + 0.32, 0.06, 'neuf phrases écrites, et rien d\'autre');

    // 2. « Annuler » défait ce qu'on a tapé, jamais le passage arrivé
    await page.keyboard.press('Control+z');
    assert.deepEqual(await mvHeads(page), ['Méthode, début', 'Terrain']);
    assert.match(await edText(page), /Le terrain, phrase 14/);
    assert.doesNotMatch(await edText(page), /La méthode, phrase 18/);
    await page.keyboard.press('Control+y');
    await edSave(page);

    // 3. Il repart, alors que le curseur est dedans : ce qui reste est entier, et l'on peut continuer
    await mvAt(page, 'Terrain');
    await mvElse(page, uid, (P, l, id) => P.placeSub(l, 's1', 'c2', 0, id));
    await mvSettled(page, uid);
    assert.deepEqual(await mvHeads(page), ['Méthode, début']);
    texts = { c2: ['# Terrain', 'Le terrain 1-14', '# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-18'] };
    assert.deepEqual(await mvCloud(page, uid), texts);
    await mvAt(page, 'Méthode, début');
    await page.keyboard.insertText(` ${mvSay('La méthode', 1, 19)}`);
    await edSave(page);
    assert.deepEqual(await mvHere(page, uid, 'c3'), ['# Méthode, début', 'La méthode 1-19']);

    // 4. Le chapitre ouvert devient une sous-partie d'un autre : on revient à ses textes, et le sien y est entier
    await flush(page);
    const day2 = dayOf(await docOf(page, uid));
    await mvElse(page, uid, (P, l, id) => P.toSub(l, 'c3', 'c1', id));
    await page.waitForSelector('#wrLib:not(.hidden) .lib-row');
    await mvSettled(page, uid);
    const all = await mvCloud(page, uid);
    assert.deepEqual([all.c1.filter(x => x !== '# Introduction, début'), all.c2, all.c3], [['# Méthode, début', 'La méthode 1-19'], texts.c2, []]);
    assert.equal(dayOf(await docOf(page, uid)), day2);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : la page se ferme d\'un coup au milieu, à n\'importe quel moment, le passage finit entier et à sa place', async () => {
    const uid = 'u_suit7';
    const key = `users/${uid}/thesis/main`;
    // Une page tuée par le téléphone : à partir d'un certain enregistrement (dans l'appareil ou vers le compte), plus rien ne s'écrit
    const { ctx, page } = await mvOpen(uid, { init: () => {
      window.__cut = { at: Infinity, n: 0, dead: false };
      const step = () => { const c = window.__cut; if (!c.dead && ++c.n >= c.at) c.dead = true; return c.dead; };
      const { setItem } = Storage.prototype;
      Storage.prototype.setItem = function (k, v) { if (k === '__fbstore' && step()) return; setItem.call(this, k, v); };
      const { transaction } = IDBDatabase.prototype;
      IDBDatabase.prototype.transaction = function (stores, mode, ...more) { const tx = transaction.call(this, stores, mode, ...more); if (mode === 'readwrite' && step()) tx.abort(); return tx; };
    } });
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await mvDo(page, 's1', 'into', 'goto:c3');
    await page.waitForTimeout(400);
    const start = await page.evaluate(async () => {
      const db = await new Promise((res, rej) => { const r = indexedDB.open('jdb-texts'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
      const docs = await new Promise(res => { const r = db.transaction('docs').objectStore('docs').getAll(); r.onsuccess = () => res(r.result); });
      db.close();
      return { cloud: window.__fbStore.all(), docs };
    });
    const day = dayOf(start.cloud[key]);
    assert.equal(start.cloud[key].writer.moves.length, 2);
    const home = async () => { await page.goto(BASE); await page.waitForSelector('#appScreen:not(.hidden):not(.app-loading)'); };
    /** Tout revient au point de départ, puis la page s'arrête d'écrire au n-ième enregistrement. Rend ce que l'appareil et le compte en ont gardé. */
    const cutAt = async n => {
      await page.evaluate(async ({ cloud, docs }) => {
        window.__cut.at = Infinity; window.__cut.dead = false;
        localStorage.setItem('__fbstore', JSON.stringify(cloud));
        const db = await new Promise((res, rej) => { const r = indexedDB.open('jdb-texts'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
        await new Promise((res, rej) => { const tx = db.transaction('docs', 'readwrite'); const s = tx.objectStore('docs'); s.clear(); for (const d of docs) s.put(d); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
        db.close();
        window.__cut.dead = true;
      }, start);
      await home();
      await page.evaluate(k => { window.__cut.n = 0; window.__cut.at = k; window.setView('write'); }, n).catch(() => {});
      await page.waitForFunction(() => window.__cut.dead || window.__idle, null, { timeout: 1200 }).catch(() => {});
      const { dead, n: steps } = await page.evaluate(() => window.__cut);
      await home();
      return { dead, steps, at: `${(await mvMoves(page, uid)).length} en attente, ${JSON.stringify([await mvHere(page, uid, 'c3'), await mvHere(page, uid, 'c2'), await mvCloud(page, uid, 'c3'), await mvCloud(page, uid, 'c2')].map(x => x.length))}` };
    };
    const texts = { c2: ['# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-9', '# Terrain', 'Le terrain 1-14'] };
    const seen = new Set();
    let pages = '';
    const [from, to, by] = (process.env.COUPES || '4,40,5').split(',').map(Number);
    for (let n = from; n <= to; n += by) {
      const { dead, at } = await cutAt(n);
      if (process.env.COUPES) console.log(n, dead, at);
      seen.add(at);
      await mvSettled(page, uid);
      assert.deepEqual(await mvCloud(page, uid), texts, `coupée au ${n}e enregistrement (${at})`);
      assert.deepEqual([await mvHere(page, uid, 'c2'), await mvHere(page, uid, 'c3')], [texts.c2, texts.c3], `ici, coupée au ${n}e`);
      const d = await docOf(page, uid);
      assert.equal(dayOf(d), day, `le journal, coupée au ${n}e`);
      pages = pages || mvPages(d).join(' | ');
      assert.equal(mvPages(d).join(' | '), pages, `les pages, coupée au ${n}e`);
      if (!dead) break;
    }
    assert.ok(seen.size >= 3, `des coupures à plusieurs moments : ${[...seen].join(' ; ')}`);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : pages notées à la main et pages de l\'éditeur ne se perdent ni ne se comptent deux fois', async () => {
    const uid = 'u_suit8';
    const plan = mvPlan();
    plan.chapters[0].writtenPages = 5;                       // écrites ailleurs, notées à la main
    plan.chapters[2].writtenPages = 12;
    plan.chapters.push({ id: 'c4', title: 'Discussion', expanded: true, targetPages: 20, writtenPages: 3, subsections: [] });
    const { ctx, page } = await mvOpen(uid, { plan });
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await flush(page);
    let d = await docOf(page, uid);
    const [p1, p2, day, all] = [pagesIn(d, 's1'), pagesIn(d, 's2'), dayOf(d), written(d)];

    // 1. Vers un chapitre sans texte, dont les pages sont notées à la main : elles restent à lui, sans question
    await mvDo(page, 's1', 'into', 'goto:c3');
    await mvSettled(page, uid);
    d = await docOf(page, uid);
    const lead = d.chapters[2].subsections[0];
    assert.deepEqual([lead.title, lead.writtenPages], ['Méthode, début', 12]);
    near(pagesIn(d, 's1'), p1, 0.11, 'son passage');
    assert.deepEqual((await mvCloud(page, uid)).c3, ['# Méthode, début', '# Terrain', 'Le terrain 1-14']);
    await edChapter(page, 'Méthode');
    assert.equal(await page.isVisible('#wrBanner'), false, 'rien à demander');
    await mvAt(page, 'Méthode, début');
    await page.keyboard.insertText(mvSay('La méthode', 10));
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    near(pagesIn(d, lead.id), 12 + 0.4, 0.16, 'ce qu\'on y écrit s\'ajoute aux douze pages');
    near(dayOf(d), day + 0.38, 0.06, 'et au journal, sans les douze');

    // 2. Vers un chapitre qui a des pages notées et un texte dont on n'a encore rien dit : la question d'abord, le passage ensuite
    await mvText(page, uid, 'c4');
    await page.click('#viewWrite .wr-text');
    await page.keyboard.insertText(mvSay('La discussion', 12));
    await edSave(page);
    await page.waitForSelector('#wrBanner button:has-text("ajouter")');
    const day2 = dayOf(await docOf(page, uid));
    await mvDo(page, 's2', 'into', 'goto:c4');
    await page.evaluate(() => { window.setView('write'); });
    await page.waitForSelector('#wrBanner button:has-text("ajouter")');
    await page.waitForTimeout(2500);
    assert.deepEqual(await mvMoves(page, uid), ['s2<c2'], 'le passage attend la réponse');
    assert.deepEqual((await mvCloud(page, uid)).c4, ['# Discussion, début', 'La discussion 1-12']);
    await page.tap('#wrBanner button:has-text("ajouter")');
    await mvSettled(page, uid);
    d = await docOf(page, uid);
    assert.deepEqual((await mvCloud(page, uid)).c4, ['# Discussion, début', 'La discussion 1-12', '# Entretiens', 'Les entretiens 1-6']);
    assert.deepEqual((await mvCloud(page, uid)).c2, []);
    near(pagesIn(d, d.chapters[3].subsections[0].id), 3 + 0.5, 0.16, 'les trois pages, et celles du texte');
    near(pagesIn(d, 's2'), p2, 0.11, 'son passage');
    near(dayOf(d), day2 + 0.46, 0.08, 'ce qui vient d\'être écrit, une seule fois');
    near(written(d), all + 0.4 + 0.5, 0.31, 'en tout');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : restaurer une version d\'avant ne met pas en double un passage parti, et ne retire pas celui qui est arrivé', async () => {
    const uid = 'u_suit9';
    const { ctx, page } = await mvOpen(uid);
    /** Restaure la plus ancienne version de ce texte : celle d'avant le changement du plan. */
    const restore = async ch => {
      await mvText(page, uid, ch);
      await edVersions(page);
      await page.tap('#wrVerList .wr-ver >> nth=-1');
      await page.waitForSelector('#wrVerView:not(.hidden)');
      await page.tap('#wrVerView button:has-text("Restaurer cette version")');
      await page.waitForSelector('#wrVerModal.hidden', { state: 'attached' });
    };
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await mvDo(page, 's1', 'into', 'goto:c3');
    await mvSettled(page, uid);
    let d = await docOf(page, uid);
    const day = dayOf(d);
    const pages = mvPages(d);
    const c2 = ['# Entretiens', 'Les entretiens 1-6'];
    const c3 = ['# Méthode, début', 'La méthode 1-9', '# Terrain', 'Le terrain 1-14'];

    // 1. Le chapitre d'où il est parti, tel qu'avant : tout y est, sauf ce passage, qui est ailleurs, et on le dit
    await page.waitForTimeout(300);
    await restore('c2');
    await toastSeen(page, /Version restaurée\. «\sTerrain\s» reste dans «\sMéthode\s», comme dans votre plan\./);
    await mvSettled(page, uid);
    assert.deepEqual([await mvCloud(page, uid, 'c2'), await mvCloud(page, uid, 'c3')], [c2, c3]);

    // 2. Celui où il est arrivé, tel qu'avant : il reprend son ancien texte, et garde ce passage
    await mvAt(page, 'Entretiens');
    await mvText(page, uid, 'c3');
    await mvAt(page, 'Méthode, début');
    await page.keyboard.insertText(` ${mvSay('La méthode', 6, 10)}`);
    await edSave(page);
    await flush(page);
    near(dayOf(await docOf(page, uid)), day + 0.22, 0.06);
    await restore('c3');
    await toastSeen(page, /Version restaurée\. Le texte d'avant est gardé/);
    await mvSettled(page, uid);
    assert.deepEqual([await mvCloud(page, uid, 'c2'), await mvCloud(page, uid, 'c3')], [c2, c3]);
    d = await docOf(page, uid);
    assert.deepEqual(mvPages(d), pages);

    // 3. Effacé là où il était arrivé, il n'est plus que dans une version de l'autre : la restaurer le fait revenir, à sa place au plan
    await page.evaluate(() => {
      const el = [...document.querySelectorAll('.ProseMirror h1, .ProseMirror h2')].find(h => h.textContent === 'Terrain').nextElementSibling;
      const r = document.createRange(); r.selectNodeContents(el);
      document.querySelector('.ProseMirror').focus();
      const s = getSelection(); s.removeAllRanges(); s.addRange(r);
    });
    await page.waitForTimeout(80);
    await page.keyboard.press('Backspace');
    await edSave(page);
    await flush(page);
    assert.deepEqual(await mvHere(page, uid, 'c3'), ['# Méthode, début', 'La méthode 1-9', '# Terrain']);
    assert.equal(pagesIn(await docOf(page, uid), 's1'), 0);
    await restore('c2');
    await toastSeen(page, /«\sTerrain\s» est maintenant dans «\sMéthode\s», comme dans votre plan/);
    await mvSettled(page, uid);
    assert.deepEqual([await mvCloud(page, uid, 'c2'), await mvCloud(page, uid, 'c3')], [c2, c3]);
    d = await docOf(page, uid);
    assert.deepEqual(mvPages(d), pages);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : un texte écrit la veille, gardé sur l\'appareil seulement, change de place et d\'ordre sans que la journée y gagne une page', async () => {
    const uid = 'u_suit10';
    const eve = addDays(TODAY, -1);
    const plan = mvPlan({ updatedAt: `${addDays(TODAY, -3)}T10:00:00.000Z` });
    plan.writer.store = 'device';
    const { ctx, page } = await mvOpen(uid, { plan, at: new Date(`${eve}T18:00:00Z`) });
    const write = async (ch, passages) => {
      await mvText(page, uid, ch);
      for (const [title, text] of Object.entries(passages)) { await mvAt(page, title); await page.keyboard.insertText(text); }
      await edSave(page);
      await flush(page);
    };
    await write('c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await write('c3', { '': mvSay('La méthode', 9) });
    let d = await docOf(page, uid);
    const wrote = d.activity[eve];
    assert.ok(wrote > 1, `la veille : ${wrote}`);
    const days = x => [x.activity[eve], dayOf(x), Object.keys(x.activity).length];

    // 1. Le lendemain matin, une sous-partie passe dans un autre chapitre
    await page.clock.fastForward('14:00:00');
    await mvDo(page, 's1', 'into', 'goto:c3');
    await mvSettled(page, uid);
    d = await docOf(page, uid);
    assert.deepEqual([await mvHere(page, uid, 'c2'), await mvHere(page, uid, 'c3')],
      [['# Entretiens', 'Les entretiens 1-6'], ['# Méthode, début', 'La méthode 1-9', '# Terrain', 'Le terrain 1-14']]);
    assert.deepEqual(days(d), [wrote, 0, Object.keys(d.activity).length], 'la veille garde ses pages, la journée n\'en gagne pas');
    const all = written(d);

    // 2. Elle monte en tête du chapitre ouvert : le texte se range, sans question
    await mvText(page, uid, 'c3');
    await mvDo(page, 's1', 'up');
    await mvSettled(page, uid);
    await toastSeen(page, /Vos passages suivent l'ordre de votre plan/);
    assert.deepEqual(await mvHeads(page), ['Terrain', 'Méthode, début']);
    assert.equal(await page.isVisible('#wrBanner'), false);
    d = await docOf(page, uid);
    assert.deepEqual([dayOf(d), d.activity[eve]], [0, wrote]);
    near(written(d), all, 0.11, 'les pages écrites');

    // 3. Ce qu'on écrit ensuite compte, et rien d'autre ; aucun mot n'a quitté l'appareil
    await mvAt(page, 'Terrain');
    await page.keyboard.insertText(` ${mvSay('Le terrain', 10, 15)}`);
    await edSave(page);
    await flush(page);
    d = await docOf(page, uid);
    near(dayOf(d), 0.34, 0.05, 'dix phrases');
    near(dayOf(d), written(d) - all, 0.06, 'autant au journal qu\'au plan');
    assert.deepEqual(await mvHere(page, uid, 'c3'), ['# Terrain', 'Le terrain 1-24', '# Méthode, début', 'La méthode 1-9']);
    assert.deepEqual(await cloudTexts(page, uid), []);
    assert.equal(/L'enquête avance|l'enquête avance/.test(await page.evaluate(() => JSON.stringify([window.__fbStore.writes, window.__fbStore.all()]))), false);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : des pages notées à la main, un chapitre écrit que l\'on découpe, et le texte se range sans toucher aux chiffres', async () => {
    const uid = 'u_suit11';
    const plan = mvPlan();
    Object.assign(plan.writer, { on: false, asked: true });                 // « vos pages restent notées à la main »
    plan.chapters[0].writtenPages = 7;
    Object.assign(plan.chapters[1].subsections[0], { writtenPages: 4 });
    Object.assign(plan.chapters[1].subsections[1], { writtenPages: 6 });
    plan.chapters[2].writtenPages = 9;
    const { ctx, page } = await mvOpen(uid, { plan });
    await mvWrite(page, uid, 'c1', { '': mvSay('Le début', 8) });
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });

    // 1. Une sous-partie change de chapitre : son passage la suit, ses quatre pages aussi
    await mvDo(page, 's1', 'into', 'goto:c3');
    await mvSettled(page, uid);
    let d = await docOf(page, uid);
    assert.deepEqual([written(d), dayOf(d), pagesIn(d, 's1'), pagesIn(d, 's2')], [26, 0, 4, 6]);
    let texts = await mvCloud(page, uid);
    assert.deepEqual([texts.c2, texts.c3.slice(-2)], [['# Entretiens', 'Les entretiens 1-6'], ['# Terrain', 'Le terrain 1-14']]);

    // 2. Un chapitre écrit d'un seul tenant est découpé : son texte va sous le premier titre, et les autres l'attendent en dessous
    await page.evaluate(() => { window.setView('these'); window.openPlanEdit('c1'); });
    await page.tap('#planModal [data-pe="split"]');
    await page.fill('#planModal .pe-cut >> nth=0', 'Le sujet');
    await page.fill('#planModal .pe-cut >> nth=1', 'La question');
    await page.tap('#planModal [data-pe="cut"]');
    await page.tap('#planModal [data-pe="done"]');
    await flush(page);
    await mvSettled(page, uid);
    d = await docOf(page, uid);
    assert.deepEqual(d.chapters[0].subsections.map(s => [s.title, s.writtenPages]), [['Le sujet', 7], ['La question', 0]]);
    assert.deepEqual([written(d), dayOf(d)], [26, 0]);
    texts = await mvCloud(page, uid);
    assert.deepEqual(texts.c1.slice(0, 2), ['# Le sujet', 'Le début 1-8']);
    await mvText(page, uid, 'c1');
    assert.deepEqual(await mvHeads(page), ['Le sujet', 'La question']);

    // 3. Et une sous-partie devient un chapitre : rien ne se compte tant qu'on n'a rien demandé
    await mvDo(page, 's2', 'up1');
    await mvSettled(page, uid);
    d = await docOf(page, uid);
    assert.deepEqual([written(d), dayOf(d), pagesIn(d, 's2')], [26, 0, 6]);
    texts = await mvCloud(page, uid);
    assert.deepEqual([texts.s2, texts.c2], [['Les entretiens 1-6'], []]);
    assert.deepEqual(d.writer.own, {});
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : l\'autre texte est ouvert dans un autre onglet, on le dit, et le passage arrive dès qu\'il se ferme', async () => {
    const uid = 'u_suit12';
    const { ctx, page } = await mvOpen(uid);
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await flush(page);
    const day = dayOf(await docOf(page, uid));
    await mvText(page, uid, 'c2');

    // Un second onglet ouvre le chapitre où le passage doit aller, puis le plan change
    const [tab] = await Promise.all([ctx.waitForEvent('page'), page.evaluate(() => { window.open(location.href.split('#')[0]); })]);
    tab._errors = [];
    tab.on('pageerror', e => tab._errors.push(String(e)));
    await tab.waitForSelector('.chapter-card');
    await mvText(tab, uid, 'c3');
    await mvElse(page, uid, (P, l, id) => P.placeSub(l, 's1', 'c3', Infinity, id));
    const heard = p => p.evaluate(k => window.__fbStore.remoteSet(k, {}), `users/${uid}/thesis/main`);        // le compte prévient aussi l'autre onglet
    await heard(tab);
    await tab.waitForSelector('#wrBanner:not(.hidden) >> text=Il arrivera quand');
    const said = (await tab.textContent('#wrBanner')).replace(/\s+/g, ' ');
    assert.match(said, /« Terrain » est encore dans « État de l'art »\. Il arrivera quand « État de l'art » ne sera plus ouvert dans un autre onglet\./);
    assert.equal(await tab.isVisible('#wrBanner button'), false, 'l\'ouvrir ici ne servirait à rien');
    await tab.screenshot({ path: path.join(SHOTS, 'suit-onglets.png') });
    // On continue d'écrire dans les deux : rien ne bouge sous les doigts
    await mvAt(page, 'Terrain');
    await page.keyboard.insertText(` ${mvSay('Le terrain', 3, 15)}`);
    await edSave(page);
    await flush(page);
    await heard(tab);
    await mvAt(tab, 'Méthode, début');
    await tab.keyboard.insertText(` ${mvSay('La méthode', 3, 10)}`);
    await edSave(tab);
    await flush(tab);
    await heard(page);
    assert.deepEqual(await mvCloud(tab, uid), { c2: ['# Terrain', 'Le terrain 1-17', '# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-12'] });

    // L'onglet se ferme : le passage arrive, avec ce qu'on y a écrit entre-temps
    await page.close();
    await mvSettled(tab, uid, 16000);
    assert.deepEqual(await mvHeads(tab), ['Méthode, début', 'Terrain']);
    assert.deepEqual(await mvCloud(tab, uid), { c2: ['# Entretiens', 'Les entretiens 1-6'], c3: ['# Méthode, début', 'La méthode 1-12', '# Terrain', 'Le terrain 1-17'] });
    assert.equal(await tab.isVisible('#wrBanner'), false);
    near(dayOf(await docOf(tab, uid)), day + 0.22, 0.08, 'six phrases de plus au journal');
    assert.deepEqual([page._errors, tab._errors], [[], []]);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : le chapitre qu\'il quitte est retiré du plan entre-temps, le passage arrive quand même, et le reste se supprime sans l\'emporter', async () => {
    const uid = 'u_suit13';
    const { ctx, page } = await mvOpen(uid);
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await mvWrite(page, uid, 'c3', { '': mvSay('La méthode', 9) });
    await flush(page);
    let d = await docOf(page, uid);
    const [p1, day] = [pagesIn(d, 's1'), dayOf(d)];

    // 1. Sans réseau, « Terrain » change de chapitre, puis celui d'où il vient est supprimé : son texte ne se propose pas à l'effacement
    await mvNet(ctx, page, false);
    await mvDo(page, 's1', 'into', 'goto:c3');
    await mvDo(page, 'c2', 'delete', 'gone');
    d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => [c.id, c.subsections.map(s => s.title)]), [['c1', []], ['c3', ['Méthode, début', 'Terrain']]]);
    assert.equal(pagesIn(d, 's1'), p1, 'ses pages comptent toujours');
    await page.tap('.tabbar [data-view="write"]');
    await edList(page);
    assert.equal(await page.$('#wrLib .lib-out'), null, 'un passage y attend encore');
    await edChapter(page, 'Méthode');
    assert.match((await page.textContent('#wrBanner')).replace(/\s+/g, ' ').trim(), /^« Terrain » est encore dans « État de l'art »\. Il arrivera dès que la connexion reviendra\.$/);

    // 2. Le réseau revient : le passage arrive ; ce qui reste de l'ancien chapitre est hors du plan, et son texte entier dans les versions d'ici
    await mvNet(ctx, page, true);
    await mvSettled(page, uid, 20000);
    const c3 = ['# Méthode, début', 'La méthode 1-9', '# Terrain', 'Le terrain 1-14'];
    assert.deepEqual(await mvCloud(page, uid), { c2: ['# Entretiens', 'Les entretiens 1-6'], c3 });
    d = await docOf(page, uid);
    assert.equal(dayOf(d), day, 'ni écrit, ni coupé');
    near(pagesIn(d, 's1'), p1, 0.21, 'ses pages');
    await edVersions(page);
    assert.match((await page.textContent('#wrVerAll')).replace(/\s+/g, ' '), /État de l'art/);
    await page.keyboard.press('Escape');

    // 3. L'ancien chapitre supprimé pour de bon : le passage reste où il est, et rien ne revient
    await edList(page);
    await page.waitForSelector('#wrLib .lib-out .lib-row:has-text("État de l\'art")');
    await page.tap('#wrLib .lib-out [aria-label="Supprimer ce texte"]');
    await page.waitForFunction(() => !document.querySelector('#wrLib .lib-out'));
    await until(async () => !('c2' in await mvCloud(page, uid)), 'l\'ancien texte effacé du compte');
    await mvReload(page);
    await page.waitForTimeout(1500);
    assert.deepEqual([await mvCloud(page, uid), await mvHere(page, uid, 'c3'), await mvMoves(page, uid)], [{ c3 }, c3, []]);
    const after = await docOf(page, uid);
    assert.deepEqual([dayOf(after), mvPages(after)], [day, mvPages(d)]);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Le texte suit la partie, au téléphone : la sous-partie qui restait seule est retirée avant le départ de l\'autre, son texte reste dans son chapitre et rien n\'est compté deux fois', async () => {
    const uid = 'u_suit14';
    const { ctx, page } = await mvOpen(uid);
    await mvWrite(page, uid, 'c2', { Terrain: mvSay('Le terrain', 14), Entretiens: mvSay('Les entretiens', 6) });
    await flush(page);
    let d = await docOf(page, uid);
    const total = x => x.chapters.reduce((sum, c) => sum + (c.subsections.length ? c.subsections.reduce((n, s) => n + s.writtenPages, 0) : c.writtenPages), 0);
    const own = l => l.filter(t => !/, début$/.test(t));         // un chapitre qui avait des pages prévues peut garder les siennes à part
    const [p1, p2, day, all] = [pagesIn(d, 's1'), pagesIn(d, 's2'), dayOf(d), total(d)];

    // Sans réseau : « Terrain » part vers « Méthode », puis « Entretiens », restée seule, est retirée ; le chapitre redevient une seule partie
    await mvNet(ctx, page, false);
    await mvDo(page, 's1', 'into', 'goto:c3');
    await mvDo(page, 's2', 'delete');
    d = await docOf(page, uid);
    assert.deepEqual(d.chapters.map(c => [c.id, own(c.subsections.map(s => s.title))]), [['c1', []], ['c2', []], ['c3', ['Terrain']]]);
    assert.deepEqual([pagesIn(d, 's1'), pagesIn(d, 'c2')], [p1, p2]);
    // On ouvre l'ancien chapitre, où les deux passages sont encore : le total ne bouge pas
    await mvText(page, uid, 'c2');
    await page.waitForTimeout(1200);
    await flush(page);
    near(total(await docOf(page, uid)), all, 0.11, 'le total, le texte ouvert');

    // Le réseau revient : chacun chez soi
    await mvNet(ctx, page, true);
    await mvSettled(page, uid, 20000);
    const texts = await mvCloud(page, uid);
    assert.deepEqual([texts.c2, own(texts.c3)], [['# Entretiens', 'Les entretiens 1-6'], ['# Terrain', 'Le terrain 1-14']]);
    d = await docOf(page, uid);
    near(pagesIn(d, 's1'), p1, 0.21, 'les pages de celle qui est partie');
    near(pagesIn(d, 'c2'), p2, 0.21, 'celles du chapitre');
    assert.equal(dayOf(d), day);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  // Les phrases suivent ce que l'on écrit et où l'on en est (phrases.js, humour.js). Un vendredi matin.
  const PH_DAY = '2026-12-18';
  const phPlan = (type, written, more = {}) => {
    const p = shelfPlan(written, { workType: type, documentTitle: 'Les marées hautes', trackedSince: '2026-11-20', writingDays: [1, 2, 3, 4, 5], dailyGoal: 1, activity: { '2026-12-16': 1, '2026-12-17': 2 }, ...more });
    ['Premier acte', 'Deuxième acte', 'Troisième acte'].forEach((t, i) => { p.chapters[i].title = t; });
    return p;
  };
  const phOpen = (uid, plan, more = {}) => dfOpen(browser, uid, { plan, at: `${PH_DAY}T10:00:00+01:00`, ...more });
  // Ce qui ne parle qu'à l'université, et n'a rien à faire devant un livre ou un rapport de stage
  const CAMPUS = /.{0,40}(?:th[èe]se|doctor|docteur|soutenance|colloque|jury|Zotero|direction|(?:^|[^A-Za-zÀ-ÿ])(?:BU|labo)(?![A-Za-zÀ-ÿ])).{0,40}/i;
  // (le pied de page, lui, dit à qui s'adresse le site : « vos mémoires, thèses, rapports et livres »)
  const campusWords = async (page, sel = 'body') => ((await page.innerText(sel)).replace(/Pour écrire et voir avancer.*/, '').match(CAMPUS) || [''])[0];

  await test('Phrases et bingo selon l\'écrit et l\'avancée : un livre sans un mot de fac, une autre étape, une grille gardée la semaine, un retour', async () => {
    const H = await import(path.join(DIR, '..', 'humour.js'));
    H.setWorkType('livre');
    const flat = l => l.map(flatLabel);
    const cellsOf = page => page.$$eval('.bingo-cell', els => els.map(e => e.textContent)).then(flat);
    const { ctx, page, text, wait } = await phOpen('u_phlivre', phPlan('livre', [20, 60, 0]));
    // Au milieu : la note du jour est celle de cette étape, et rien à l'écran ne vient de l'université
    H.setMoment({ stage: 'milieu' });
    assert.equal(await text('#crystalQuote'), flatLabel(H.footnoteOfDay(PH_DAY)));
    // Le grade reste dans la fenêtre du partage : il n'est plus sur le tableau de bord
    assert.equal(await page.locator('#gradeLine').count(), 0);
    assert.equal(await campusWords(page), '');
    // Le bingo : la grille du livre, à cette étape
    await page.evaluate(() => window.openBingo());
    const grid = await cellsOf(page);
    assert.deepEqual(grid, flat(H.bingoGrid('2026-S51', 'livre', 'milieu')));
    assert.equal(await text('#bgTitle'), 'Le bingo de l\'écrivain·e');
    assert.equal(await campusWords(page, '#bingoModal'), '');
    await page.click('.bingo-cell >> nth=4');
    await page.click('#bingoModal .modal-x');
    // Quinze pages plus loin : dernière ligne droite. La note change, la grille commencée reste
    await page.fill('#win-c3', '15');
    await page.keyboard.press('Enter');
    H.setMoment({ stage: 'fin' });
    await page.waitForFunction(want => document.getElementById('crystalQuote').textContent.replace(/\s+/g, ' ').trim() === want, flatLabel(H.footnoteOfDay(PH_DAY)));
    await page.evaluate(() => window.openBingo());
    assert.deepEqual(await cellsOf(page), grid, 'une grille ouverte ne change plus de la semaine');
    assert.deepEqual(await page.$$eval('.bingo-cell', els => els.map(e => e.getAttribute('aria-pressed') === 'true')), [0, 1, 2, 3, 4, 5, 6, 7, 8].map(i => i === 4));
    await page.click('#bingoModal .modal-x');
    // Le lundi suivant : une grille neuve, celle de la dernière ligne droite
    await wait(3 * 864e5);
    await page.evaluate(() => window.openBingo());
    const next = await cellsOf(page);
    assert.deepEqual(next, flat(H.bingoGrid('2026-S52', 'livre', 'fin')));
    assert.ok(next.filter(x => grid.includes(x)).length <= 2, 'une autre grille');
    assert.equal(await page.locator('.bingo-cell.on').count(), 0);
    assert.deepEqual(page._errors, []);
    await ctx.close();

    // Douze jours sans une page : un mot de retour, sans reproche
    H.setMoment({ stage: 'milieu', back: true });
    const o = await phOpen('u_phretour', phPlan('livre', [20, 60, 0], { activity: { '2026-12-06': 2 } }));
    assert.equal(await o.text('#crystalQuote'), flatLabel(H.footnoteOfDay(PH_DAY)));
    assert.ok(flat(H.notesFor().now).includes(await o.text('#crystalQuote')));
    assert.deepEqual([await said(o.page, 'tdSay'), await said(o.page, 'tdSub')], ['Vous revoilà.', 'Dix minutes suffisent pour reprendre.']);
    assert.doesNotMatch(await o.text('#viewThese'), /12 jours/, 'on ne compte pas l\'absence');
    assert.deepEqual(o.page._errors, []);
    await o.ctx.close();
  });

  await test('Tout est écrit : plus de pages demandées, « J\'ai relu aujourd\'hui » compte dans la série, et s\'annule', async () => {
    const T = await import(path.join(DIR, '..', 'phrases.js'));
    const uid = 'u_phfini';
    const daily = { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: true, won: [] };
    const { ctx, page, text, saved, says, clear } = await phOpen(uid, phPlan('rapport', [20, 60, 40], { daily, dailyMinutes: 30 }));
    assert.deepEqual([(await heroSays(page))[0], await said(page, 'tdSay'), await said(page, 'gaugePct'), await said(page, 'sLeft')], ['Tout est écrit.', 'Place à la relecture.', '100 %', '']);
    assert.deepEqual([await text('#tdPrimary'), await text('#tdCap')], ['J\'ai relu aujourd\'hui', 'Noter autre chose']);
    assert.ok(T.DAY_LINES.tous.relecture.concat((T.DAY_LINES.rapport || {}).relecture || []).includes(await said(page, 'tdSub')), 'un mot pour la relecture');
    assert.match(await text('#tdNextTxt'), /relire/, 'le défi du jour devient un temps de relecture');
    assert.equal(await campusWords(page), '');
    await clear();
    await page.click('#tdPrimary');
    assert.match(await says(), /Relecture notée · 3 jours de suite/);
    assert.deepEqual([await text('#tdPrimary'), await page.isDisabled('#tdPrimary'), await text('#tdStreak')], ['Relecture notée', true, '3']);
    let d = await saved();
    assert.deepEqual(d.journal[PH_DAY].map(e => [e.k, e.p]), [['relecture', 0]]);
    assert.ok(!(d.activity || {})[PH_DAY], 'aucune page inventée');
    // « Annuler », puis de nouveau
    await page.click('.toast .toast-act');
    assert.deepEqual([await text('#tdPrimary'), await page.isDisabled('#tdPrimary')], ['J\'ai relu aujourd\'hui', false]);
    d = await saved();
    assert.deepEqual(d.journal[PH_DAY] || [], []);
    await page.click('#tdPrimary');
    await saved();
    await page.reload();
    await page.waitForSelector('.chapter-card');
    assert.equal(await text('#tdPrimary'), 'Relecture notée', 'gardé au rechargement');
    await page.click('#tdCap');
    await page.waitForSelector('#logModal:not(.hidden)');
    await page.click('#logModal .modal-x');
    // Une page de plus était nécessaire : le plan s'allonge, le Journal recompte les pages
    await page.fill('.pages-ctl:has(#win-c3) .target-input', '50');
    assert.equal(await text('#tdPrimary'), '+1 page');
    assert.equal(await said(page, 'tdSay'), 'C\'est noté.', 'la relecture d\'aujourd\'hui reste notée');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Premiers mots : la première page saluée, les bons mots dès l\'ouverture, l\'image et le bingo d\'un rapport', async () => {
    const T = await import(path.join(DIR, '..', 'phrases.js'));
    const uid = 'u_phneuf';
    const { ctx, page } = await newPage(browser, { user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: phPlan('rapport', [0, 0, 0], { trackedSince: null, activity: {} }) } });
    // Ce que dit l'onglet, image par image, du premier affichage à la fin du chargement
    await ctx.addInitScript(() => {
      window.__said = [];
      const look = () => { const e = document.querySelector('.view-tab[data-view="these"] [data-w="my"]'); if (e && e.textContent !== window.__said[window.__said.length - 1]) window.__said.push(e.textContent); requestAnimationFrame(look); };
      requestAnimationFrame(look);
    });
    await page.goto(BASE);
    await page.waitForSelector('.chapter-card');
    assert.deepEqual((await page.evaluate(() => window.__said)).filter(x => !['Accueil', 'Mon rapport'].includes(x)), [], 'jamais « Ma thèse », même un instant');
    assert.equal(await page.textContent('.view-tab[data-view="these"] [data-w="my"]'), 'Mon rapport');
    assert.equal(await said(page, 'tdSay'), 'Une demi-page, pour voir.');
    assert.ok(T.DAY_LINES.tous.depart.concat((T.DAY_LINES.rapport || {}).depart || []).includes(await said(page, 'tdSub')), 'un mot pour commencer');
    await page.click('#tdPrimary');
    assert.deepEqual(await toasts(page), ['+1 page · Premier acte. Première page écrite. C\'était la plus dure.Annuler'], 'un seul message, et il s\'annule');
    await flush(page);
    await page.reload();
    await page.waitForSelector('.chapter-card');
    assert.ok((await page.evaluate(() => window.__said)).slice(-1)[0] === 'Mon rapport');
    // L'image à partager : une légende de rapport, pour les premières pages
    await page.evaluate(() => window.openShareModal());
    await page.waitForSelector('#sharePreview img', { timeout: 20000 });
    const debut = [...T.CAPTIONS.tous.debut, ...T.CAPTIONS.rapport.debut].map(flatLabel);
    const lines = new Set();
    for (let i = 0; i < 4; i++) {
      const w = flatLabel(await page.textContent('#igpFooter'));
      assert.ok(debut.includes(w), `« ${w} » va avec les premières pages d'un rapport`);
      lines.add(w);
      await page.click('#shareWords >> text=Une autre phrase');
      await page.waitForFunction(old => document.getElementById('igpFooter').textContent.replace(/\s+/g, ' ').trim() !== old, w);
    }
    assert.equal(lines.size, 4, 'une autre à chaque fois');
    await page.click('#shareModal .modal-x');
    await page.evaluate(() => { window.openBingo(); });
    await page.click('#bingoModal >> text=Partager ma grille');
    await page.waitForSelector('#sharePreview img', { timeout: 20000 });
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#shareActions [data-share="download"]')]);
    assert.equal(dl.suggestedFilename(), 'bingo-du-rapport.png');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /* ------------------------------------------------------------ */
  // Relecture de la 6.4.0 : le chrono hors ligne ou d'un autre jour, la date de rendu, le choix « pour moi »
  const dfIci = (more = {}) => dfPlan(Object.assign({ daily: { on: true, since: '2026-12-10', where: 'ici', work: 0, rest: 0, sound: false, won: [] },
    writer: { store: 'account', dev: '', on: true, typo: true, layout: {}, own: { c1: true } } }, more));
  /** Lance le chrono dans l'éditeur, écrit dix minutes, et attend l'enregistrement. */
  const dfRun = async (page, day, saved, run = '10:00') => {
    await openAgenda(page, day);
    await page.click('#dfHero >> text=Lancer le chrono');
    await page.waitForSelector('#wr:not(.hidden) .wr-text');
    await page.clock.runFor(run);
    await saved();
  };
  const dfWrites = (page, uid) => page.evaluate(u => window.__fbStore.writes.filter(w => w.path === `users/${u}/thesis/main`).length, uid);
  const goOffline = page => page.evaluate(() => { window.__fbConfig = { ...window.__fbConfig, offline: true }; window.__fbStore.writes.length = 0; });
  const goOnline = page => page.evaluate(() => { window.__fbConfig = { ...window.__fbConfig, offline: false }; window.dispatchEvent(new Event('online')); });

  await test('Chrono hors ligne : ce que le téléphone a noté entre-temps reste, rien n\'est écrit d\'après une copie qui date', async () => {
    for (const phone of ['ecrit', 'arrete']) {
      const uid = `u_dfdeux${phone}`, key = `users/${uid}/thesis/main`;
      const { ctx, page, saved } = await dfOpen(browser, uid, { plan: dfIci(), store: { [`users/${uid}/texts/c1`]: dfText } });
      await dfRun(page, DF_DAY, saved);
      // L'ordinateur perd le réseau et s'endort ; le téléphone écrit vingt minutes (ou arrête aussi le chrono)
      await goOffline(page);
      await page.evaluate(([k, how, day]) => {
        const d = window.__fbStore.get(k);
        const theirs = { ...d, clientId: 'telephone', updatedAt: new Date(Date.now() + 1000).toISOString(), time: { ...d.time, [day]: [25200, 26400] } };
        if (how === 'arrete') theirs.chrono = null;
        window.__fbStore.set(k, theirs);
      }, [key, phone, DF_DAY]);
      await page.clock.fastForward('30:00');
      await page.waitForSelector('.toast >> text=Compter ce temps');
      await saved();
      assert.equal(await dfWrites(page, uid), 0, phone + ' : rien ne s\'écrit sans réseau');
      await goOnline(page);
      await page.clock.runFor('00:06');
      const d = await saved();
      if (phone === 'ecrit') {
        assert.equal(d.chrono.at, 0, 'le chrono, resté en route, se met en pause');
        dfNear(dfTotal(d.time[DF_DAY]), 1800, 'les vingt minutes du téléphone et les dix de l\'ordinateur', 60);
      } else {
        assert.equal(d.chrono || null, null, 'arrêté au téléphone : il le reste');
        assert.deepEqual(d.time[DF_DAY], [25200, 26400], 'et son temps aussi');
      }
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Chrono : celui d\'hier, laissé en route ou en pause, ne barre pas le défi du jour', async () => {
    const YEST = '2026-12-15';
    // Laissé en route hier soir, page fermée ; ce matin une heure est écrite au téléphone
    const uid = 'u_dfhier', key = `users/${uid}/thesis/main`;
    const o = await dfOpen(browser, uid, { at: `${YEST}T20:00:00+01:00`, plan: dfIci(), store: { [`users/${uid}/texts/c1`]: dfText } });
    const { page, saved } = o;
    await dfRun(page, YEST, saved);
    await page.goto(BASE + 'icon-192.png');
    await page.clock.fastForward('13:00:00');
    await page.evaluate(([k, day]) => {
      const s = JSON.parse(localStorage.getItem('__fbstore'));
      s[k] = { ...s[k], clientId: 'telephone', updatedAt: new Date(Date.now()).toISOString(), time: { ...s[k].time, [day]: [25200, 28800] } };
      localStorage.setItem('__fbstore', JSON.stringify(s));
    }, [key, DF_DAY]);
    await page.goto(BASE + '#agenda');
    await page.waitForSelector('#dfHero .df-dial');
    await page.waitForSelector('.toast >> text=Compter ce temps');
    assert.match(await o.says(), /Chrono arrêté à 20 h 10 : la page était fermée\./);
    let d = await saved();
    assert.equal(d.chrono || null, null, 'la journée d\'hier est finie : le chrono ne reste pas en pause');
    dfNear(dfTotal(d.time[YEST]), 600, 'hier, dix minutes', 40);
    assert.ok(d.daily.won.includes(DF_DAY), 'l\'heure de ce matin réussit le défi');
    assert.deepEqual(page._errors, []);
    await o.ctx.close();

    // Mis en pause à la main ce matin, et le reste de l'heure écrit ailleurs : le défi est réussi quand même
    const chrono = { day: DF_DAY, at: 0, off: Date.parse(`${DF_DAY}T08:50:00+01:00`), goal: 3600, where: 'ailleurs', work: 0, rest: 0, dev: 'autre' };
    const p = await dfOpen(browser, 'u_dfpause', { plan: dfIci({ chrono, time: { [DF_DAY]: [25200, 28800] } }) });
    await openAgenda(p.page, DF_DAY);
    d = await p.saved();
    assert.ok(d.daily.won.includes(DF_DAY), 'le chrono en pause ne l\'empêche pas');
    assert.equal(d.chrono || null, null, 'et il n\'a plus rien à faire');
    assert.deepEqual(p.page._errors, []);
    await p.ctx.close();
  });

  await test('Chrono : « Reprendre » celui d\'une journée finie en lance un neuf, sans erreur', async () => {
    const YEST = '2026-12-15';
    const chrono = { day: YEST, at: 0, off: Date.parse(`${DF_DAY}T05:00:00+01:00`), goal: 3600, where: 'ailleurs', work: 0, rest: 0, dev: 'autre' };
    const daily = { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: false, won: [] };
    const { ctx, page, saved } = await dfOpen(browser, 'u_dfvieux', { at: `${DF_DAY}T07:00:00+01:00`, plan: dfPlan({ daily, chrono, time: { [YEST]: [72000, 72600] } }) });
    await openAgenda(page, DF_DAY);
    await page.click('#dfHero >> text=Reprendre');
    const d = await saved();
    assert.deepEqual(page._errors, []);
    assert.equal(d.chrono.day, DF_DAY);
    assert.ok(d.chrono.at > 0, 'un chrono d\'aujourd\'hui tourne');
    dfNear(dfTotal(d.time[YEST]), 600, 'hier ne change pas');
    await ctx.close();
  });

  await test('Chrono hors ligne : le temps visé passé pendant une courte veille, la page ouverte n\'est pas prise pour fermée et rien ne dépasse', async () => {
    for (const how of ['ouverte', 'fermee']) {
      const uid = `u_dfcourte${how}`;
      const { ctx, page, saved } = await dfOpen(browser, uid, { plan: dfIci({ sessionMinutes: 20 }), store: { [`users/${uid}/texts/c1`]: dfText } });
      await dfRun(page, DF_DAY, saved);
      await goOffline(page);
      await page.clock.runFor('08:00');            // 9 h 18
      await page.clock.fastForward('05:00');       // une courte veille enjambe le temps visé (9 h 20)
      await page.clock.runFor('12:00');            // la page reste ouverte, sans réseau
      if (how === 'ouverte') {
        await goOnline(page);
        await page.clock.runFor('00:06');
      } else {
        await page.goto(BASE + 'icon-192.png');
        await page.clock.fastForward('01:00:00');
        await page.goto(BASE + '#agenda');
        await page.waitForSelector('#dfHero .df-dial');
      }
      const d = await saved();
      dfNear(dfTotal(d.time[DF_DAY]), 1200, how + ' : vingt minutes, pas plus', 20);
      assert.equal(d.chrono || null, null, how);
      assert.ok(d.daily.won.includes(DF_DAY), how);
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Finir à temps : décocher puis recocher un jour ne pardonne pas les jours manqués', async () => {
    const { ctx, page, saved } = await dfOpen(browser, 'u_dfrecoche', { plan: dfPlan({ deadline: '2027-03-01', daysFrom: [] }) });
    const toggle = async () => {
      await page.evaluate(() => window.openDue());
      await page.click('#dueDays [data-du="wd"][data-v="1"]');
      await page.click('#dueModal [data-du="save"]');
      await page.waitForSelector('#dueModal.hidden', { state: 'attached' });
      return saved();
    };
    let d = await toggle();
    assert.deepEqual(d.writingDays, [2, 3, 4, 5]);
    d = await toggle();
    assert.deepEqual([d.writingDays, d.daysFrom], [[1, 2, 3, 4, 5], []], 'le lundi retrouve son passé');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  /** Un membre de la promo qui montre son avancement, inscrit par la fenêtre. */
  const promoMember = async (browser, uid, name) => {
    const { store } = feedStore();
    const doc = clone(V1_DOC);
    Object.assign(doc, { version: 2, trackedSince: addDays(TODAY, -20), activity: { [TODAY]: 1, [addDays(TODAY, -1)]: 1 } });
    const o = await newPage(browser, { user: { uid, email: `${uid}@example.com` }, store: { [`users/${uid}/thesis/main`]: doc, ...store }, config: { promo: true, social: true } });
    await o.page.goto(BASE);
    await o.page.waitForSelector('#viewTabs:not(.hidden)');
    await o.page.click('.sidebar [data-view="promo"]');
    await o.page.click('#promoJoin >> text=Rejoindre la promo');
    await o.page.waitForSelector('#promoModal:not(.hidden)');
    await o.page.fill('#ppName', name);
    await o.page.click('#ppShow [data-show="1"]');
    await o.page.check('#ppCharter');
    await o.page.click('#ppSave');
    await o.page.waitForSelector('#promoModal.hidden', { state: 'attached' });
    return o;
  };
  const openMine = async page => { await page.click('#promoMe >> text=/^Ma fiche$/'); await page.waitForSelector('#promoModal:not(.hidden)'); };

  await test('Promo : « Joindre mon avancée » cochée d\'avance suit le choix « pour moi », fait ici ou ailleurs', async () => {
    for (const where of ['ici', 'ailleurs']) {
      const uid = `u_coche${where}`, key = `profiles/${uid}`;
      const { ctx, page } = await promoMember(browser, uid, 'Case Cochée');
      await page.evaluate(() => window.tellPromo());
      await page.waitForSelector('#promoCompose.open');
      assert.ok(await page.isChecked('#promoStats'), where + ' : cochée d\'avance');
      if (where === 'ici') {
        await openMine(page);
        await page.click('#ppShow [data-show="0"]');
        await page.click('#ppSave');
        await page.waitForSelector('#promoModal.hidden', { state: 'attached' });
        assert.equal(await page.isChecked('#promoStats'), false, 'ne reste pas cochée');
      } else {
        await page.waitForTimeout(300);
        await page.evaluate(([k, u]) => {
          window.__fbStore.set(k, { ...window.__fbStore.get(k), week: '', pct: 0, weekPages: 0, streak: 0, heat: {} });
          window.__fbStore.set(`users/${u}/social/main`, { ...window.__fbStore.get(`users/${u}/social/main`), quiet: true });
        }, [key, uid]);
      }
      await page.click('#promoSend');
      await page.waitForFunction(u => Object.entries(window.__fbStore.all()).some(([k, v]) => /^posts\/[^/]+$/.test(k) && v.uid === u), uid);
      assert.equal((await postsOf(page, uid))[0].st, undefined, where + ' : le message part sans chiffres');
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Promo hors ligne : une copie qui date ne republie rien et ne recrée rien', async () => {
    for (const path of ['cachee', 'quittee', 'fiche']) {
      const uid = `u_horsligne${path}`, key = `profiles/${uid}`;
      const { ctx, page } = await promoMember(browser, uid, 'Copie Ancienne');
      const stale = await stored(page, key);
      // Ailleurs, la fiche est cachée (ou retirée) ; cet appareil garde l'ancienne copie et perd le réseau
      await page.evaluate(([k, u, how, stale]) => {
        const mine = window.__fbStore.get(`users/${u}/social/main`);
        if (how === 'quittee') window.__fbStore.del(k);
        else {
          window.__fbStore.set(k, { ...stale, week: '', pct: 0, weekPages: 0, streak: 0, heat: {} });
          window.__fbStore.set(`users/${u}/social/main`, { ...mine, quiet: true });
        }
        window.__fbConfig = { ...window.__fbConfig, offline: true, kept: { [k]: stale, [`users/${u}/social/main`]: { ...mine, quiet: false } } };
      }, [key, uid, path, stale]);
      const after = await stored(page, key);
      if (path === 'fiche') {
        await openMine(page);
        await page.fill('#ppBio', 'Histoire des ponts.');
        await page.click('#ppSave');
        await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Impossible d’enregistrer|Impossible d'enregistrer/.test(t.textContent)));
      } else {
        await page.click('.sidebar [data-view="these"]');
        await page.click('#tdPrimary');
        await page.waitForTimeout(5500);             // la publication automatique, quatre secondes après
      }
      assert.deepEqual(await stored(page, key), after, path + ' : la fiche du serveur ne change pas');
      assert.deepEqual(page._errors.filter(e => !/offline|unavailable|server/i.test(e)), []);
      await ctx.close();
    }
  });

  await test('Promo hors ligne : une note qu\'on ne peut pas retirer reste, et le Journal le dit', async () => {
    const uid = 'u_noteloin', key = `profiles/${uid}`;
    const note = { d: TODAY, t: 'Plan refait, enfin.', p: 0 };
    const profile = { v: 1, name: 'Note Gardée', field: '', year: 1, pct: 10, week: '', weekPages: 0, streak: 0, heat: {}, notes: [note], updatedAt: '2026-10-01T00:00:00.000Z' };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'note@example.com' }, store: { [`users/${uid}/thesis/main`]: clone(V1_DOC), [key]: profile }, config: { promo: true } });
    await page.goto(BASE);
    await page.waitForSelector('#viewTabs:not(.hidden)');
    await page.click('.sidebar [data-view="promo"]');
    await page.waitForSelector('#promoFeed >> text=Plan refait, enfin.');
    await page.evaluate(() => { window.__fbConfig = { ...window.__fbConfig, offline: true }; });
    await page.click('#promoFeed >> text=Retirer');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Impossible de retirer la note/.test(t.textContent)));
    assert.ok(await page.isVisible('#promoFeed >> text=Plan refait, enfin.'), 'elle reste affichée');
    assert.deepEqual((await stored(page, key)).notes, [note]);
    await ctx.close();
  });

  await test('Promo : « Je le garde pour moi » est noté aussitôt, même si le serveur tarde à répondre', async () => {
    const uid = 'u_tarde';
    const { ctx, page } = await promoMember(browser, uid, 'Réseau Lent');
    await openMine(page);
    await page.waitForFunction(() => document.querySelector('#ppShow [data-show="1"]').getAttribute('aria-checked') === 'true');
    await ctx.setOffline(true);             // les envois partent, les réponses n'arrivent pas
    await page.click('#ppShow [data-show="0"]');
    await page.click('#ppSave');
    await page.waitForFunction(u => (window.__fbStore.get(`users/${u}/social/main`) || {}).quiet === true, uid);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Promo : « Je le garde pour moi » cache les chiffres même sans réseau, et ne recrée pas une fiche retirée', async () => {
    for (const [how, uid] of [['hors ligne', 'u_cachecoupe'], ['réseau muet', 'u_cachemuet'], ['retirée ailleurs', 'u_cacheparti']]) {
      const key = `profiles/${uid}`;
      const { ctx, page } = await promoMember(browser, uid, 'Sous Tunnel');
      assert.ok((await stored(page, key)).week, how + ' : la fiche montre la semaine');
      await openMine(page);
      await page.waitForFunction(() => document.querySelector('#ppShow [data-show="1"]').getAttribute('aria-checked') === 'true');
      if (how === 'réseau muet') await page.evaluate(() => { window.__fbHang = true; });
      else await ctx.setOffline(true);
      if (how === 'retirée ailleurs') await page.evaluate(k => window.__fbStore.del(k), key);
      await page.click('#ppShow [data-show="0"]');
      await page.click('#ppSave');
      await page.waitForFunction(u => (window.__fbStore.get(`users/${u}/social/main`) || {}).quiet === true, uid);
      if (how === 'retirée ailleurs') {
        await page.waitForTimeout(300);
        assert.equal(await stored(page, key), undefined, 'la fiche retirée ne revient pas');
      } else {
        await page.waitForFunction(k => window.__fbStore.get(k).week === '', key);
        const p = await stored(page, key);
        assert.deepEqual([p.name, p.pct, p.weekPages, p.streak, p.heat], ['Sous Tunnel', 0, 0, 0, {}], how);
      }
      if (how === 'hors ligne') {
        await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /C'est noté/.test(t.textContent)));
        assert.ok(await page.isVisible('#promoModal'), 'la fenêtre reste ouverte : le reste de la fiche n\'est pas enregistré');
      }
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Promo : sans réponse du serveur, la case cochée d\'avance ne laisse pas partir les chiffres', async () => {
    const uid = 'u_coupeenvol', key = `profiles/${uid}`;
    const { ctx, page } = await promoMember(browser, uid, 'Connexion Coupée');
    await page.evaluate(() => window.tellPromo());
    await page.waitForSelector('#promoCompose.open');
    assert.ok(await page.isChecked('#promoStats'), 'cochée d\'avance');
    await page.waitForTimeout(300);
    // « Pour moi » a été choisi sur un autre appareil ; celui-ci l'ignore et ne peut plus lire le serveur
    await page.evaluate(([k, u]) => {
      window.__fbStore.set(k, { ...window.__fbStore.get(k), week: '', pct: 0, weekPages: 0, streak: 0, heat: {} });
      window.__fbStore.set(`users/${u}/social/main`, { ...window.__fbStore.get(`users/${u}/social/main`), quiet: true });
      window.__fbConfig = { ...window.__fbConfig, noServer: true };
    }, [key, uid]);
    await page.click('#promoSend');
    await page.waitForFunction(u => Object.entries(window.__fbStore.all()).some(([k, v]) => /^posts\/[^/]+$/.test(k) && v.uid === u), uid);
    assert.equal((await postsOf(page, uid))[0].st, undefined, 'le message part sans chiffres');
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Promo d\'origine hors ligne : une note annoncée comme refusée ne part pas plus tard, ni en double', async () => {
    const uid = 'u_notev1', key = `profiles/${uid}`;
    const profile = { v: 1, name: 'Une Seule Fois', field: '', year: 1, pct: 10, week: '', weekPages: 0, streak: 0, heat: {}, notes: [], updatedAt: '2026-10-01T00:00:00.000Z' };
    const { ctx, page } = await newPage(browser, { user: { uid, email: 'v1@example.com' }, store: { [`users/${uid}/thesis/main`]: clone(V1_DOC), [key]: profile }, config: { promo: true } });
    await page.goto(BASE);
    await page.waitForSelector('#viewTabs:not(.hidden)');
    await page.click('.sidebar [data-view="promo"]');
    await page.waitForSelector('#promoCompose');
    await ctx.setOffline(true);
    await page.fill('#promoText', 'Ma note du soir.');
    await page.click('#promoCompose >> text=Publier');
    await page.waitForFunction(() => [...document.querySelectorAll('.toast')].some(t => /Publication impossible/.test(t.textContent)));
    assert.equal(await page.inputValue('#promoText'), 'Ma note du soir.', 'le texte reste dans le champ');
    await ctx.setOffline(false);
    await page.click('#promoCompose >> text=Publier');
    await page.waitForFunction(k => window.__fbStore.get(k).notes.length > 0, key);
    await page.waitForTimeout(300);
    assert.deepEqual((await stored(page, key)).notes.map(n => n.t), ['Ma note du soir.']);
    // Une note partagée depuis le journal, elle, attend le réseau et part avec l'envoi suivant
    await ctx.setOffline(true);
    await page.click('.sidebar [data-view="these"]');
    await page.evaluate(() => window.openLogModal());
    await page.waitForSelector('#logModal:not(.hidden)');
    await page.fill('#logNote', 'Note prise sans réseau.');
    await page.check('#logShare');
    await page.click('#logModal >> text=Enregistrer');
    await page.waitForTimeout(300);
    await ctx.setOffline(false);
    await page.click('.sidebar [data-view="promo"]');
    await page.fill('#promoText', 'De retour.');
    await page.click('#promoCompose >> text=Publier');
    await page.waitForFunction(k => window.__fbStore.get(k).notes.some(n => n.t === 'De retour.'), key);
    assert.deepEqual((await stored(page, key)).notes.map(n => n.t), ['De retour.', 'Note prise sans réseau.', 'Ma note du soir.']);
    assert.deepEqual(page._errors, []);
    await ctx.close();
  });

  await test('Chrono : ce qu\'on a écrit ensuite, ailleurs, ne rogne pas le temps d\'avant la fermeture', async () => {
    // Une heure au téléphone à 9 h 30, puis (autre cas) trente minutes à 14 h
    for (const [mins, phone, total] of [[20, [34200, 37800], 4800], [40, [50400, 52200], 4200]]) {
      const uid = `u_dfapres${mins}`, key = `users/${uid}/thesis/main`;
      const { ctx, page, saved } = await dfOpen(browser, uid, { plan: dfIci(), store: { [`users/${uid}/texts/c1`]: dfText } });
      await dfRun(page, DF_DAY, saved, `${mins}:00`);
      await page.goto(BASE + 'icon-192.png');           // la page est fermée
      await page.evaluate(([k, day, span]) => {
        const s = JSON.parse(localStorage.getItem('__fbstore'));
        s[k] = { ...s[k], clientId: 'telephone', updatedAt: new Date().toISOString(), time: { ...s[k].time, [day]: [...((s[k].time || {})[day] || []), ...span] } };
        localStorage.setItem('__fbstore', JSON.stringify(s));
      }, [key, DF_DAY, phone]);
      await page.clock.fastForward('06:00:00');
      await page.goto(BASE);
      await page.waitForSelector('.chapter-card');
      await page.clock.runFor('00:06');
      const d = await saved();
      dfNear(dfTotal(d.time[DF_DAY]), total, mins + ' min avant la fermeture, et ce qui a été fait au téléphone', 30);
      assert.equal(d.chrono || null, null, 'le temps visé est dépassé : plus rien à reprendre');
      assert.equal(await page.locator('.toast >> text=Compter ce temps').count(), 0, 'et rien n\'est proposé à recompter');
      assert.ok(d.daily.won.includes(DF_DAY));
      assert.deepEqual(page._errors, []);
      await ctx.close();
    }
  });

  await test('Chrono : un sprint de dix minutes reste à reprendre, même une fois le défi du jour atteint', async () => {
    const daily = { on: true, since: '2026-12-10', where: 'ailleurs', work: 0, rest: 0, sound: false, won: [] };
    // 25 minutes écrites sur 30 visées : le sprint passe le défi en route. Ici : mis en pause
    const a = await dfOpen(browser, 'u_dfsprint', { plan: dfPlan({ sessionMinutes: 30, daily, time: { [DF_DAY]: [25200, 26700] } }) });
    await a.page.evaluate(() => window.openMethods('avancer', 'libre'));
    await a.page.click('[data-mt="go"][data-v="libre"]');
    await a.page.clock.runFor('06:00');
    await a.page.click('#dfHero >> text=Pause');
    await a.page.clock.runFor('00:02');
    let d = await a.saved();
    assert.ok(d.daily.won.includes(DF_DAY), 'plus de trente minutes : la journée est réussie');
    assert.deepEqual([d.chrono && d.chrono.at, d.chrono && d.chrono.goal], [0, 2100], 'le sprint attend ses quatre dernières minutes');
    await a.page.click('#dfHero >> text=Reprendre');
    await a.page.clock.runFor('06:00');
    d = await a.saved();
    dfNear(dfTotal(d.time[DF_DAY]), 2100, 'vingt-cinq minutes, puis les dix du sprint');
    assert.equal(d.chrono || null, null);
    assert.deepEqual(a.page._errors, []);
    await a.ctx.close();

    // Ici : page fermée après sept minutes dans l'éditeur, puis « Compter ce temps »
    const uid = 'u_dfsprintferme';
    const b = await dfOpen(browser, uid, { plan: dfIci({ sessionMinutes: 30, time: { [DF_DAY]: [25200, 26700] } }), store: { [`users/${uid}/texts/c1`]: dfText } });
    await b.page.evaluate(() => window.openMethods('avancer', 'libre'));
    await b.page.click('[data-mt="go"][data-v="libre"]');
    await b.page.waitForSelector('#wr:not(.hidden) .wr-text');
    await b.page.clock.runFor('07:00');
    await b.page.goto(BASE + 'icon-192.png');
    await b.page.clock.fastForward('20:00');
    await b.page.goto(BASE);
    await b.page.waitForSelector('.chapter-card');
    await b.page.click('.toast >> text=Compter ce temps');
    await b.page.clock.runFor('00:06');
    d = await b.saved();
    dfNear(dfTotal(d.time[DF_DAY]), 2100, 'les dix minutes du sprint, comptées jusqu\'au bout', 30);
    assert.equal(d.chrono || null, null);
    assert.deepEqual(b.page._errors, []);
    await b.ctx.close();
  });

  await browser.close();
  console.log(results.join('\n'));
  console.log(failures ? `\n${failures} échec(s)` : '\nTous les tests passent');
  process.exit(failures ? 1 : 0);
})();
