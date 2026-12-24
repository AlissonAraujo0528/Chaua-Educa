const fs = require('node:fs');
const playwright = require('playwright');
const { chromium } = playwright;

function resolveChromiumPath() {
 if (process.env.CHROMIUM_PATH) return process.env.CHROMIUM_PATH;
 const winChrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
 if (process.platform === 'win32' && fs.existsSync(winChrome)) return winChrome;
 return undefined;
}

function launchChromium(options = {}) {
 const { args = [], executablePath, ...rest } = options;
 return chromium.launch({
  executablePath: executablePath ?? resolveChromiumPath(),
  args: ['--no-sandbox', ...args],
  ...rest
 });
}

function launchBrowser(name = 'chromium', options = {}) {
 if (name === 'chromium') return launchChromium(options);
 if (name === 'firefox') {
  const { firefoxUserPrefs = {}, executablePath, ...rest } = options;
  return playwright.firefox.launch({
   executablePath: executablePath ?? (process.env.FIREFOX_PATH || undefined),
   firefoxUserPrefs: {
    'webgl.force-enabled': true,
    'webgl.enable-webgl2': true,
    'webgl.disabled': false,
    ...firefoxUserPrefs
   },
   ...rest
  });
 }
 return playwright[name].launch(options);
}

async function installWebglHarness(page) {
 await page.addInitScript(() => {
  window.createTestWebglRenderer = async (canvas, { width, height, background = true, quality = 'high' } = {}) => {
   const origin = location.origin;
   const [{ createPixiRenderer }, { Renderer }, { RenderTexture, unpremultiplyAlpha }] = await Promise.all([
    import(`${origin}/js/pixi-renderer.mjs`),
    import(`${origin}/js/render.mjs`),
    import(`${origin}/js/vendor/pixi/pixi-8.6.6.mjs`)
   ]);
   if (width) canvas.width = width;
   if (height) canvas.height = height;
   if (!canvas.width) canvas.width = canvas.clientWidth || innerWidth || 960;
   if (!canvas.height) canvas.height = canvas.clientHeight || innerHeight || 640;
   const pixi = await createPixiRenderer(canvas, { background, quality });
   const renderer = new Renderer(canvas, null);
   renderer.pixiScene = pixi;
   await renderer.ready;
   pixi.warmup();
   let readbackTex = null;
   const extractRGBA = (w = canvas.width, h = canvas.height) => {
    const fresh = !readbackTex || readbackTex.width !== w || readbackTex.height !== h;
    if (fresh) {
     readbackTex?.destroy(true);
     readbackTex = RenderTexture.create({ width: w, height: h, resolution: 1, antialias: false });
    }
    pixi.gpu.render({
     container: pixi.stage.root,
     target: readbackTex,
     clear: true,
     clearColor: background ? [0, 0, 0, 1] : [0, 0, 0, 0]
    });
    if (fresh) {
     pixi.gpu.render({
      container: pixi.stage.root,
      target: readbackTex,
      clear: true,
      clearColor: background ? [0, 0, 0, 1] : [0, 0, 0, 0]
     });
    }
    const { pixels } = pixi.gpu.extract.pixels(readbackTex);
    unpremultiplyAlpha(pixels);
    return pixels;
   };
   const hashRGBA = async () => {
    const data = extractRGBA();
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest)).map(x => x.toString(16).padStart(2, '0')).join('');
   };
   const fnvHashRGBA = () => {
    const d = extractRGBA();
    let h = 2166136261;
    for (let i = 0; i < d.length; i++) h = Math.imul(h ^ d[i], 16777619) >>> 0;
    return h;
   };
   const dispose = () => {
    readbackTex?.destroy(true);
    readbackTex = null;
    pixi.dispose();
   };
   return { renderer, pixi, stage: pixi.stage, gpu: pixi.gpu, extractRGBA, hashRGBA, fnvHashRGBA, dispose };
  };
 });
}

module.exports = { resolveChromiumPath, launchChromium, launchBrowser, installWebglHarness };
