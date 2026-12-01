// L'image d'aperçu des partages (lien envoyé sur WhatsApp, LinkedIn, Facebook…) : /image-partage.png, 1200 × 630.
//   node tests/referencement/image-partage.cjs
const path = require('path');
const { serve, chromium } = require('../videos/commun.cjs');

(async () => {
  const srv = await serve();
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await p.goto(`http://localhost:${srv.address().port}/tests/referencement/image-partage.html`);
  await p.evaluate(() => document.fonts.ready);
  await p.waitForTimeout(200);
  const out = path.join(__dirname, '..', '..', 'image-partage.png');
  await p.screenshot({ path: out });
  await b.close();
  srv.close();
  console.log('image-partage.png (1200 × 630)');
})().catch(e => { console.error('ÉCHEC', e.message); process.exit(1); });
