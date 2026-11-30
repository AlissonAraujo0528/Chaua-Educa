// Minimal PixiJS v8 Node WebGL mock harness for deterministic scene-graph and emitter tests.
export function installNodeWebGLStub(t) {
 const prevDoc = globalThis.document;
 const gl = { getParameter: () => 16, isContextLost: () => false };
 globalThis.document = {
  createElement: () => ({ width: 960, height: 640, getContext: () => gl, addEventListener() {}, removeEventListener() {} })
 };
 if (t?.after) {
  t.after(() => {
   if (prevDoc === undefined) delete globalThis.document;
   else globalThis.document = prevDoc;
  });
 }
 return gl;
}

export function createMockGpu() {
 return {
  gl: { isContextLost: () => false },
  screen: { width: 960, height: 640 },
  renders: [],
  resize(width, height) { this.screen.width = width; this.screen.height = height; },
  render(opts) { this.renders.push(opts); },
  extract: { pixels: () => ({ pixels: new Uint8Array(4) }) },
  destroy() {}
 };
}

export async function createNodePixiStage(t) {
 installNodeWebGLStub(t);
 const { PixiStage } = await import('../../Chaua-Educa-main/js/pixi-stage.mjs');
 const gpu = createMockGpu();
 const stage = new PixiStage(gpu);
 if (t?.after) t.after(() => stage.dispose());
 return { stage, gpu };
}

export function createPixiSink(matrix = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }) {
 const sink = {
  isPixiSink: true,
  matrix,
  globalAlpha: 1,
  snowFlakes: [],
  rainDrops: [],
  vfx: [],
  seasonSprites: [],
  waters: [],
  surfaceSnow: [],
  getTransform() { return this.matrix; },
  save() { this._savedAlpha = this.globalAlpha; },
  restore() { if (this._savedAlpha !== undefined) this.globalAlpha = this._savedAlpha; },
  emitSnowFlake(cell, x, y, size, alpha, fg, rotation = 0) { sink.snowFlakes.push({ cell, x, y, size, alpha, fg, rotation }); },
  emitRainDrop(tiltStep, variant, row, x, y, alpha, fg) { sink.rainDrops.push({ tiltStep, variant, row, x, y, alpha, fg }); },
  emitVfx(sheet, sx, sy, sw, sh, dx, dy, dw, dh, alpha) { sink.vfx.push({ sheet, sx, sy, sw, sh, dx, dy, dw, dh, alpha }); },
  emitSeasonSprite(atlas, sx, sy, sw, sh, x, y, scaleX, scaleY, rot, alpha) { sink.seasonSprites.push({ atlas, sx, sy, sw, sh, x, y, scaleX, scaleY, rot, alpha }); },
  emitWater(im, sx, sy, sw, sh, dx, dy, dw, dh, alpha) { sink.waters.push({ im, sx, sy, sw, sh, dx, dy, dw, dh, alpha }); },
  emitSurfaceSnow(kind, x, y, param, alpha) { sink.surfaceSnow.push({ kind, x, y, param, alpha }); }
 };
 return sink;
}
