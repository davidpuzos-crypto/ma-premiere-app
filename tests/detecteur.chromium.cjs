// Le détecteur dans un vrai navigateur (Chromium, par Playwright) : node tests/detecteur.chromium.cjs
// Ouverture, notes égales à celles de la mesure, seconde ouverture sans réseau, arrêts, erreurs, mémoire, vitesse. Aucun texte de corpus.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const EXPECTED = path.join(__dirname, 'detecteur.notes.json');            // les notes des mêmes passages, avec le programme de la mesure

/** Mémoire des processus du navigateur, en Mo : ceux qui ont ce dossier de profil dans leur commande, et leurs enfants. */
function memory(profile) {
  const all = fs.readdirSync('/proc').filter(x => /^\d+$/.test(x)).map(pid => {
    try {
      const cmd = fs.readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      const st = fs.readFileSync(`/proc/${pid}/status`, 'utf8');
      return { pid, cmd, up: /PPid:\s+(\d+)/.exec(st)[1], mb: Number((/RssAnon:\s+(\d+)/.exec(st) || [0, 0])[1]) / 1024 };
    } catch (e) { return null; }
  }).filter(Boolean);
  const mine = new Set(all.filter(x => x.cmd.includes(profile)).map(x => x.pid));
  for (let k = 0; k < 4; k++) all.forEach(x => { if (mine.has(x.up)) mine.add(x.pid); });
  return Math.round(Math.max(0, ...all.filter(x => mine.has(x.pid) && /type=renderer/.test(x.cmd)).map(x => x.mb)));
}

(async () => {
  const { serve } = await import('./detecteur.serveur.mjs');
  const texts = await import('./detecteur.textes.mjs');
  const { passagesOf } = await import('../decoupe.js');
  const passages = [texts.SMOOTH, texts.ROUGH, texts.REFERENCED, texts.LONG].flatMap(b => passagesOf(b));
  const site = await serve();
  const profile = fs.mkdtempSync(path.join(process.env.TMPDIR || '/tmp', 'detecteur-'));
  const ctx = await chromium.launchPersistentContext(profile, { headless: true });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(site.url);
  const before = memory(profile);
  const seen = {};
  const call = (what, arg) => page.evaluate(async ([w, a]) => {
    const D = await import('./detecteur.js');
    const told = [];
    const timed = async f => { const t = performance.now(); const r = await f(); return [r, Math.round(performance.now() - t)]; };
    const code = async f => { try { await f(); return 'rien'; } catch (e) { return e.code && typeof e.code === 'string' ? e.code : e.name; } };
    if (w === 'open') { const [d, ms] = await timed(() => D.openDetector({ light: a, step: s => told.push(s) })); window.d = d; return { ms, first: told[0], last: told[told.length - 1], n: told.length, size: d.size }; }
    if (w === 'score') { const t = []; const [notes, ms] = await timed(() => window.d.score(a, { step: (n, all) => t.push([n, all]) })); return { notes, ms, last: t[t.length - 1] }; }
    if (w === 'one') { const out = []; for (const x of a) { const [, ms] = await timed(() => window.d.score([x])); out.push(ms); } return out; }
    if (w === 'stop') { const c = new AbortController(); const p = code(() => window.d.score(a, { signal: c.signal })); setTimeout(() => c.abort(), 300); const name = await p; return { name, after: (await window.d.score([a[0]]))[0] }; }
    if (w === 'close') { window.d.close(); return code(() => window.d.score(['x'])); }
    if (w === 'kept') return D.detectorKept();
    if (w === 'forget') return D.forgetDetector();
    if (w === 'code') return code(() => D.openDetector());
    if (w === 'cut') { const c = new AbortController(); return code(() => D.openDetector({ signal: c.signal, step: s => { if (s.done > 5e6) c.abort(); } })); }
    if (w === 'old') { const v = WebAssembly.validate; WebAssembly.validate = () => false; const r = await code(() => D.openDetector()); WebAssembly.validate = v; return r; }
    return null;
  }, [what, arg]);

  // sans réseau et sans rien sur l'appareil ; arrêté au milieu du téléchargement ; navigateur trop ancien
  assert.equal(await call('kept'), false);
  await ctx.setOffline(true);
  assert.equal(await call('code'), 'offline');
  await ctx.setOffline(false);
  await ctx.route('**/modele*.onnx*', r => r.abort());
  assert.equal(await call('code'), 'offline', 'le modèle ne vient pas');
  await ctx.unroute('**/modele*.onnx*');
  assert.equal(await call('cut'), 'AbortError');
  assert.equal(await call('kept'), false);
  assert.equal(await call('old'), 'old');
  // plus de place
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: site.url.slice(0, -1), quotaSize: 20e6 });
  assert.equal(await call('code'), 'space');
  await cdp.send('Storage.overrideQuotaForOrigin', { origin: site.url.slice(0, -1) });
  // la première ouverture, puis les notes
  const o = await call('open', false);
  assert.equal(o.last.done, o.size);
  assert.equal(o.last.fetched, true);
  assert.ok(o.n > 20, 'l\'avancement se suit');
  assert.equal(await call('kept'), true);
  const s = await call('score', passages.map(x => x.text));
  assert.deepEqual(s.last, [passages.length, passages.length]);
  if (fs.existsSync(EXPECTED)) {
    const want = JSON.parse(fs.readFileSync(EXPECTED, 'utf8'));
    seen.gap = Math.max(...s.notes.map((n, i) => Math.abs(n - want[i])));
    assert.ok(seen.gap < 0.02, `écart avec la mesure : ${seen.gap}`);
  } else fs.writeFileSync(path.join(__dirname, 'detecteur.notes-navigateur.json'), JSON.stringify(s.notes));
  seen.notes = s.notes.map(n => Number(n.toFixed(2)));
  seen.words = passages.map(x => x.words);
  seen.ms = await call('one', passages.map(x => x.text));
  seen.memory = memory(profile) - before;
  // arrêter une lecture, puis reprendre
  const cut = await call('stop', Array.from({ length: 12 }, (_, i) => passages[i % passages.length].text));
  assert.equal(cut.name, 'AbortError');
  assert.ok(Math.abs(cut.after - s.notes[0]) < 1e-4);
  assert.equal(await call('close'), 'closed');
  await page.waitForTimeout(1500);
  seen.closed = memory(profile) - before;
  // la seconde fois : sans réseau, sans rien demander au site. Le programme, lui, vient du service worker du site : ici, du disque
  await ctx.route(/\/(detecteur[^/]*|decoupe)\.js$/, r => r.fulfill({ path: path.join(__dirname, '..', new URL(r.request().url()).pathname), contentType: 'text/javascript' }));
  await ctx.setOffline(true);
  const asked = site.asked.length;
  const again = await call('open', false);
  assert.equal(again.last.fetched, false);
  assert.ok(Math.abs((await call('score', [passages[1].text])).notes[0] - s.notes[1]) < 1e-4);
  assert.equal(site.asked.length, asked);
  await call('close');
  await page.waitForTimeout(1500);
  // le réglage des petits appareils : mêmes notes, plus lent, moins de mémoire
  const light = await call('open', true);
  const l = await call('score', passages.map(x => x.text));
  seen.lightGap = Math.max(...l.notes.map((n, i) => Math.abs(n - s.notes[i])));
  assert.ok(seen.lightGap < 0.05, `écart du réglage léger : ${seen.lightGap}`);
  seen.lightMs = await call('one', passages.map(x => x.text));
  seen.lightMemory = memory(profile) - before;
  await call('close');
  await ctx.setOffline(false);
  // la page d'essai elle-même
  await page.fill('#texte', texts.SMOOTH.map(b => (b.kind === 'h' ? '# ' : '') + b.text).join('\n'));
  await page.click('#lire');
  await page.waitForSelector('.passage', { timeout: 60000 });
  assert.match(await page.textContent('#etat'), /1 passages lus/);
  await call('forget');
  assert.equal(await call('kept'), false);
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ size: o.size, open: o.ms, reopen: again.ms, openLight: light.ms, ...seen }));
  await ctx.close();
  site.close();
  console.log('détecteur dans Chromium : tout va bien');
})().catch(e => { console.error(e); process.exit(1); });
