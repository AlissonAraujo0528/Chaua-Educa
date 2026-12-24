const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { launchChromium, installWebglHarness } = require('./helpers/pixi-webgl.cjs');

const BASE_URL = process.env.CHAUA_URL || 'http://127.0.0.1:5501/';
const OUT_DIR = path.resolve(__dirname, '../test-results/clearings');

(async () => {
 fs.mkdirSync(OUT_DIR, { recursive: true });
 const browser = await launchChromium();
 const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
 const page = await context.newPage();
 const errors = [];
 page.on('pageerror', err => errors.push(`pageerror: ${err.message}`));
 page.on('console', msg => {
  if (msg.type() === 'error') {
   const text = msg.text();
   if (!text.includes('favicon.png') && !text.includes('thunder-real.mp3')) {
    errors.push(`console.error: ${text}`);
   }
  }
 });

 await installWebglHarness(page);
 await page.goto(BASE_URL, { waitUntil: 'domcontentloaded' });
 await page.waitForSelector('#btnStart', { state: 'visible' });

 const report = await page.evaluate(async () => {
  const { loadAssets, images } = await import('/js/assets.mjs');
  const { Game, HEIGHT } = await import('/js/engine.mjs');
  await loadAssets();

  const hasSoil = images.has('clearing-soil');
  const hasSapling = images.has('sapling-growth');

  const canvas = document.createElement('canvas');
  canvas.width = 1280;
  canvas.height = 720;
  canvas.style.position = 'fixed';
  canvas.style.inset = '0';
  canvas.style.zIndex = '9999';
  document.body.appendChild(canvas);

  const harness = await window.createTestWebglRenderer(canvas, { width: 1280, height: 720, background: true, quality: 'high' });
  const g = new Game({ seed: 42 });
  g.start('tranquilo', [], 42);
  g.state = 'playing';
  g.stage = 2; // Mata fragmentada
  g.y = 280;
  g.vy = 0;
  g.invincible = 99;
  g.nextSpawn = 999;

  // Render 4 clearings side-by-side in one showcase frame:
  // 1) unseeded dry, 2) seeded sapling F1, 3) seeded sapling F2, 4) seeded full sapling F3
  g.entities = [
   { id: 1, kind: 'clearing', x: 70, y: HEIGHT - 54, width: 190, seeded: false, dropTimer: 0, sproutProgress: 0 },
   { id: 2, kind: 'clearing', x: 300, y: HEIGHT - 54, width: 190, seeded: true, dropTimer: 0, sproutProgress: 0.30 },
   { id: 3, kind: 'clearing', x: 530, y: HEIGHT - 54, width: 190, seeded: true, dropTimer: 0, sproutProgress: 0.65 },
   { id: 4, kind: 'clearing', x: 760, y: HEIGHT - 54, width: 190, seeded: true, dropTimer: 0, sproutProgress: 1.0 }
  ];

  // Normal dry scene render through PixiStage
  window.__clearingsHarness = harness;
  harness.pixi.stage.renderGame(g, 1280, 720, 1, false, 1.2, {});
  const dryOk = harness.pixi.stage.clearingSoilPool.count === 4 && harness.pixi.stage.clearingSaplingPool.count === 3;
  const soilNodes = harness.pixi.stage.clearingsContainer.children.slice(0, 4).map(n => ({ v: n.visible, x: n.x, y: n.y, w: n.width, h: n.height, a: n.alpha, tx: n.texture?.frame?.x, ty: n.texture?.frame?.y, tw: n.texture?.frame?.width, th: n.texture?.frame?.height }));
  const sapNodes = harness.pixi.stage.clearingsContainer.children.slice(4, 8).map(n => ({ v: n.visible, x: n.x, y: n.y, w: n.width, h: n.height, a: n.alpha, tx: n.texture?.frame?.x, ty: n.texture?.frame?.y, tw: n.texture?.frame?.width, th: n.texture?.frame?.height }));

  return {
   hasSoil,
   hasSapling,
   soilSize: [images.get('clearing-soil')?.width, images.get('clearing-soil')?.height],
   sapSize: [images.get('sapling-growth')?.width, images.get('sapling-growth')?.height],
   dryOk,
   soilCount: harness.pixi.stage.clearingSoilPool.count,
   sapCount: harness.pixi.stage.clearingSaplingPool.count,
   soilNodes,
   sapNodes
  };
 });

 await page.screenshot({ path: path.join(OUT_DIR, 'clearings-dry-webgl.png') });
 await browser.close();

 console.log('CLEARINGS_REPORT', JSON.stringify(report, null, 2));
 assert.equal(report.hasSoil, true, 'clearing-soil atlas must load');
 assert.equal(report.hasSapling, true, 'sapling-growth atlas must load');
 assert.equal(report.dryOk, true, 'drawFlight must acquire 4 soil sprites and 3 sapling sprites');
 assert.deepEqual(errors, [], `Unexpected errors: ${errors.join('; ')}`);
 console.log('PASS browser-clearings');
})().catch(err => {
 console.error(err);
 process.exit(1);
});
