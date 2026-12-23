// Persistent native PixiJS v8 WebGL layers, texture baking and pools.
// After initial pool warmup, steady frames update transforms, frames, tints,
// uniforms and visibility in-place without mutating the scene graph hierarchy.
import {Container, Graphics, GraphicsPath, ImageSource, Matrix, Particle, ParticleContainer, Rectangle, RenderTexture, Sprite, Texture, TextureSource, TilingSprite} from './vendor/pixi/pixi-8.6.6.mjs';
import {createLinearGradientTexture, createRadialGradientTexture, dashPath} from './pixi-paint.mjs';
import { images } from './assets.mjs';
import { rainDropSheetSpec } from './weather.mjs';
import { RUNTIME_ART } from './runtime-art-data.mjs';

const TAU = Math.PI * 2;
const RUNTIME_IMAGE_KEYS = Object.freeze({
 wet: ['runtime-wet-0', 'runtime-wet-1'],
 fx: ['runtime-fx-0', 'runtime-fx-1']
});

export class PixiTextureBank {
 constructor(gpu) {
  this.gpu = gpu;
  this.entries = new WeakMap();
  this.sources = new Set();
  this.gradients = new Map();
  this.baked = new Map();
  this.repeatTiles = new Map();
  this.tempMatrix = new Matrix();
 }

 entry(image) {
  let item = this.entries.get(image);
  if (!item) {
   const options = { resource: image, resolution: 1, autoGenerateMipmaps: false };
   const isHtmlImg = typeof HTMLImageElement !== 'undefined' && image instanceof HTMLImageElement;
   const source = image instanceof Texture
    ? image.source
    : isHtmlImg
     ? new TextureSource({ ...options, width: image.naturalWidth, height: image.naturalHeight })
     : new ImageSource(options);
   if (isHtmlImg) source.uploadMethodId = 'image';
   const full = image instanceof Texture ? image : new Texture({ source });
   item = { image, source, full, frames: new Map() };
   this.entries.set(image, item);
   this.sources.add(item);
  }
  return item;
 }

 repeatX(image) {
  const item = this.entry(image);
  if (!item._repeatX) {
   item.source.style.addressModeU = 'repeat';
   item.source.style.addressModeV = 'clamp-to-edge';
   item.source.style.update();
   item._repeatX = true;
  }
  return item.full;
 }

 frame(image, x, y, w, h) {
  if (!image || w <= 0 || h <= 0) return Texture.EMPTY;
  const item = this.entry(image);
  const intKey = Number.isInteger(x) && Number.isInteger(y) && Number.isInteger(w) && Number.isInteger(h) &&
   x >= 0 && y >= 0 && x < 8192 && y < 8192 && w < 8192 && h < 8192;
  const key = intKey ? (((x * 8192 + y) * 8192 + w) * 8192 + h) : `${x},${y},${w},${h}`;
  let tex = item.frames.get(key);
  if (!tex) {
   tex = new Texture({ source: item.source, frame: new Rectangle(x, y, w, h) });
   item.frames.set(key, tex);
  }
  return tex;
 }

 release(image) {
  if (!image) return;
  const item = this.entries.get(image);
  if (!item) return;
  this.entries.delete(image);
  this.sources.delete(item);
  for (const tex of item.frames.values()) tex.destroy(false);
  item.frames.clear();
  if (!(image instanceof Texture)) {
   item.full?.destroy?.(false);
   item.source?.destroy?.();
  }
 }

 linearGradient(key, stops, length = 128, vertical = true) {
  let tex = this.gradients.get(key);
  if (!tex) {
   tex = createLinearGradientTexture(stops, length, vertical);
   this.gradients.set(key, tex);
  }
  return tex;
 }

 radialGradient(key, stops, size = 128, innerRatio = 0) {
  let tex = this.gradients.get(key);
  if (!tex) {
   tex = createRadialGradientTexture(stops, size, innerRatio);
   this.gradients.set(key, tex);
  }
  return tex;
 }

 bakeRenderTexture(key, width, height, paint, repeat = false) {
  const existing = this.baked.get(key);
  if (existing && existing.width === width && existing.height === height) return existing;
  if (existing) { this.release(existing); existing.destroy(true); }
  const w = Math.max(1, Math.ceil(width));
  const h = Math.max(1, Math.ceil(height));
  const target = RenderTexture.create({ width: w, height: h, resolution: 1, autoGenerateMipmaps: false });
  if (repeat) {
   target.source.style.addressMode = 'repeat';
   target.source.style.update();
  }
  const container = new Container();
  paint(container);
  this.gpu.render({ container, target, clear: true, clearColor: [0, 0, 0, 0] });
  container.destroy({ children: true });
  this.baked.set(key, target);
  return target;
 }

 mirroredTile(image, key, sx, sy, width, height, reverse) {
  let tex = this.repeatTiles.get(key);
  if (tex) return tex;
  const w = Math.ceil(width);
  const frameTex = this.frame(image, sx, sy, width, height);
  tex = this.bakeRenderTexture(`tile:${key}`, w, height * 2, (container) => {
   for (let row = 0; row < 2; row++) {
    const reflected = reverse ? row === 0 : row === 1;
    const sp = new Sprite(frameTex);
    sp.width = w;
    sp.height = height;
    sp.x = 0;
    sp.y = row * height + (reflected ? height : 0);
    if (reflected) sp.scale.y = -Math.abs(sp.scale.y);
    container.addChild(sp);
   }
  }, true);
  this.repeatTiles.set(key, tex);
  return tex;
 }

 wetVariant0Cap(image) {
  const key = 'wet-variant-0-cap';
  const existing = this.baked.get(key);
  if (existing) return existing;
  const f = RUNTIME_ART.wet.frames['variants-0'];
  const wetImg = images.get(RUNTIME_IMAGE_KEYS.wet[f.page]);
  if (!wetImg || !image) return null;
  const wetTex = this.frame(wetImg, f.rect[0], f.rect[1], f.rect[2], f.rect[3]);
  const maskTex = this.frame(image, 0, 0, 256, 256);
  return this.bakeRenderTexture(key, 256, 256, (container) => {
   const wetSp = new Sprite(wetTex);
   wetSp.position.set(f.offset[0], f.offset[1]);
   const maskSp = new Sprite(maskTex);
   maskSp.blendMode = 'destination-in';
   container.addChild(wetSp, maskSp);
  });
 }

 woodFractureSheet() {
  // Each transparent frame is aligned to the 256px cell of the original trunk.
  // Rows follow the rotten/hollow variants in the authored atlas.
  return this.bakeRenderTexture('wood-fracture', 768, 512, (container) => {
   for(let row=0;row<2;row++)for(let frame=0;frame<3;frame++){
    const g=new Graphics();
    g.position.set(frame*256,row*256);
    const x=row===0?126:104, y=row===0?24:55;
    g.moveTo(x,y).lineTo(x-7,y+12).lineTo(x-3,y+24);
    if(frame>0)g.lineTo(x-12,y+42).lineTo(x-7,y+59).lineTo(x-14,y+73);
    g.stroke({color:'#462314',width:1.5+frame*.75,cap:'round',join:'round'});
    if(frame>1){
     g.moveTo(x-3,y+24).lineTo(x+6,y+35).lineTo(x+12,y+51)
      .moveTo(x-7,y+59).lineTo(x+3,y+66).lineTo(x+1,y+82)
      .stroke({color:'#5d3020',width:1.65,cap:'round',join:'round'});
     g.moveTo(x-1,y+24).lineTo(x-10,y+42).lineTo(x-5,y+59)
      .stroke({color:'#df9b5c',width:1,alpha:.65});
    }
    container.addChild(g);
   }
  });
 }

 pepperTrailTexture() {
  return this.bakeRenderTexture('pepper-tail', 72, 20, (container) => {
   const g=new Graphics();
   g.moveTo(1,10).quadraticCurveTo(43,0,71,8).lineTo(71,12)
    .quadraticCurveTo(41,20,1,10).fill({color:'#e84e26',alpha:.56});
   g.moveTo(20,10).quadraticCurveTo(49,5,71,8).lineTo(71,12)
    .quadraticCurveTo(49,15,20,10).fill({color:'#ffae52',alpha:.88});
   container.addChild(g);
  });
 }

 snowSheet() {
  return this.bakeRenderTexture('snow-sheet', 48, 16, (container) => {
   const g = new Graphics();
   // Three six-sided crystals share one baked atlas and the same particle batch.
   for(let cell=0;cell<3;cell++){
    g.beginPath();
    const cx=8+cell*16,cy=8,radius=cell===2?6.9:6.1;
    for(let arm=0;arm<6;arm++){
     const angle=arm*TAU/6+cell*.22;
     const dx=Math.cos(angle),dy=Math.sin(angle);
     const tipX=cx+dx*radius,tipY=cy+dy*radius;
     const branchX=cx+dx*radius*.55,branchY=cy+dy*radius*.55;
     g.moveTo(cx,cy).lineTo(tipX,tipY);
     for(const side of [-1,1]){
      const branch=angle+side*Math.PI/3;
      g.moveTo(branchX,branchY).lineTo(branchX+Math.cos(branch)*2.15,branchY+Math.sin(branch)*2.15);
     }
     if(cell===1)g.moveTo(tipX-dy*.85,tipY+dx*.85).lineTo(tipX+dy*.85,tipY-dx*.85);
     if(cell===2){
      const next=angle+TAU/6;
      g.moveTo(cx+dx*2.45,cy+dy*2.45).lineTo(cx+Math.cos(next)*2.45,cy+Math.sin(next)*2.45);
     }
    }
    g.stroke({color:cell===0?'#e4f5ff':'#f5fbff',width:cell===0?1.2:.95,cap:'round',join:'round'});
   }
   container.addChild(g);
  });
 }

 snowCellFrame(cellIndex) {
  const sheet = this.snowSheet();
  return this.frame(sheet, cellIndex * 16, 0, 16, 16);
 }

 rainDropSheet(tiltStep) {
  const spec = rainDropSheetSpec(tiltStep);
  const { tilt, cellW, cellH, ox, oy, scale, bands } = spec;
  const width = cellW * 3 * scale;
  const height = cellH * 3 * scale;
  const texture = this.bakeRenderTexture(`rain-drop:${tiltStep}`, width, height, (container) => {
   const g = new Graphics();
   g.scaleTransform(scale, scale);
   for (let row = 0; row < bands.length; row++) {
    const { foreground, depth } = bands[row];
    const color = foreground ? '#f4fbff' : '#c7e9f8';
    const baseLen = (foreground ? 10 : 6) + depth * 8;
    const halfWidth = foreground ? .86 : .38 + depth * .34;
    for (let variant = 0; variant < 3; variant++) {
     const length = baseLen + variant * 1.5;
     const radius = halfWidth + variant * .06;
     const sway = tilt * length;
     const end = sway * .42;
     const x = variant * cellW + ox;
     const y = row * cellH + oy;
     // A single tapered streak, with the head formed by the end of the same path.
     g.beginPath()
      .moveTo(x, y)
      .quadraticCurveTo(x + sway * .22 + radius, y + length * .57, x + end + radius, y + length - 1)
      .quadraticCurveTo(x + end + radius * .55, y + length, x + end, y + length)
      .quadraticCurveTo(x + end - radius * .6, y + length, x + end - radius, y + length - 1)
      .quadraticCurveTo(x + sway * .20 - radius, y + length * .57, x, y)
      .closePath()
      .fill({ color, alpha: foreground ? .96 : .82 });
    }
   }
   container.addChild(g);
  });
  return { texture, ...spec };
 }

 vfxRipplesSheet() {
  return this.bakeRenderTexture('vfx-ripples', 96, 16, (container) => {
   const g = new Graphics();
   for (let q = 0; q < 4; q++) {
    const phase = (q + .5) / 4;
    g.ellipse(q * 24 + 12, 8, (1.7 + phase * 6) * 1.2, (.6 + phase * 2.3) * 1.2)
     .stroke({ color: '#a4d6df', width: 1.8 });
   }
   container.addChild(g);
  });
 }

 vfxImpactsSheet() {
  return this.bakeRenderTexture('vfx-impacts', 64, 12, (container) => {
   const g = new Graphics();
   for (let q = 0; q < 4; q++) {
    const phase = (q + .5) / 4;
    g.ellipse(q * 16 + 8, 6, (1.15 + phase * 2) * 1.5, (.55 + phase * 1.1) * 1.5)
     .fill('#b8dce5');
   }
   container.addChild(g);
  });
 }

 vfxGustsSheet() {
  return this.bakeRenderTexture('vfx-gusts', 320, 160, (container) => {
   const g = new Graphics();
   g.moveTo(300, 40).bezierCurveTo(210, 14, 90, 70, 20, 46)
    .stroke({ color: '#315965', width: 6.6, cap: 'round' });
   g.moveTo(300, 120).bezierCurveTo(210, 94, 90, 150, 20, 126)
    .stroke({ color: '#eaf5e4', width: 2.9, cap: 'round' });
   container.addChild(g);
  });
 }

 lightningBolt(strikeIndex, width, height) {
  const minX = Math.floor(Math.min(width * 0.46, width * 0.62) - 38);
  const maxX = Math.ceil(Math.max(width * 0.46, width * 0.62) + 78);
  const maxY = Math.ceil(height * 0.78 + 16);
  const bw = Math.max(32, maxX - minX);
  const bh = Math.max(32, maxY);
  const variant = ((Math.trunc(strikeIndex) % 4) + 4) % 4;
  const sizeKey = `${bw}:${bh}`;
  if (this._boltSizeKey && this._boltSizeKey !== sizeKey) {
   for (const [k, oldTex] of this.baked.entries()) {
    if (k.startsWith('bolt:') && !k.endsWith(`:${sizeKey}`)) {
     this.release(oldTex);
     oldTex.destroy(true);
     this.baked.delete(k);
    }
   }
  }
  this._boltSizeKey = sizeKey;
  const key = `bolt:${variant}:${sizeKey}`;
  const tex = this.bakeRenderTexture(key, bw, bh, (container) => {
   const g = new Graphics();
   g.translateTransform(-minX, 0);
   const startX = width * .62, targetX = width * .46, targetY = height * .48, steps = 10;
   const pts = [[startX, 0]];
   for (let s = 1; s <= steps; s++) {
    const progress = s / steps;
    const seed = variant * 17 + s * 11;
    const currX = startX + (targetX - startX) * progress + Math.sin(seed * 0.8) * 26;
    const currY = targetY * progress;
    pts.push([currX, currY]);
   }
   const drawMainPath = () => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let s = 1; s < pts.length; s++) g.lineTo(pts[s][0], pts[s][1]);
   };
   drawMainPath();
   g.stroke({ color: '#93c5fd', alpha: 0.25, width: 12, join: 'round', cap: 'round' });
   drawMainPath();
   g.stroke({ color: '#ffffff', width: 2.6, join: 'round', cap: 'round' });
   const branchPt = pts[Math.min(pts.length - 1, 4)];
   g.beginPath()
    .moveTo(branchPt[0], branchPt[1])
    .lineTo(branchPt[0] + (variant % 2 === 0 ? 45 : -42), branchPt[1] + 55)
    .stroke({ color: '#93c5fd', alpha: 0.35, width: 5, cap: 'round' });
   g.beginPath()
    .moveTo(branchPt[0], branchPt[1])
    .lineTo(branchPt[0] + (variant % 2 === 0 ? 45 : -42), branchPt[1] + 55)
    .stroke({ color: '#ffffff', width: 1.4, cap: 'round' });
   container.addChild(g);
  });
  return { texture: tex, x: minX, bw, bh };
 }

 dustTexture() {
  return this.bakeRenderTexture('dust-dot', 12, 12, (container) => {
   const g = new Graphics();
   g.circle(6, 6, 3.2).fill('#ffedb275');
   container.addChild(g);
  });
 }

 circleDiscTexture() {
  return this.bakeRenderTexture('white-disc', 16, 16, (container) => {
   const sp = new Sprite(createRadialGradientTexture([[0, '#ffffffff'], [0.45, '#ffffffcc'], [1, '#ffffff00']], 32, 0));
   sp.setSize(16, 16);
   container.addChild(sp);
  });
 }

 squareChipTexture() {
  return this.bakeRenderTexture('white-chip', 16, 8, (container) => {
   const g = new Graphics();
   g.rect(0, 0, 16, 8).fill('#ffffff');
   container.addChild(g);
  });
 }

 splinterTexture() {
  return this.bakeRenderTexture('white-splinter', 16, 32, (container) => {
   const g = new Graphics();
   g.poly([2, 16, 8, 0, 14, 16, 8, 32]).fill('#ffffff');
   container.addChild(g);
  });
 }

 miniSparkleTexture() {
  return this.bakeRenderTexture('mini-sparkle', 48, 48, (container) => {
   const g = new Graphics();
   g.translateTransform(24, 24);
   const r = 16;
   g.poly([0, -r, r * .28, -r * .28, r, 0, r * .28, r * .28, 0, r, -r * .28, r * .28, -r, 0, -r * .28, -r * .28])
    .fill('#fff4a8')
    .stroke({ color: '#8c6600', width: 2.4 });
   container.addChild(g);
  });
 }

 shieldRingTexture() {
  return this.bakeRenderTexture('shield-ring', 288, 288, (container) => {
   const g = new Graphics();
   g.scaleTransform(2, 2);
   g.circle(72, 72, 68).stroke({ color: '#2ef5c3aa', width: 2 });
   container.addChild(g);
  });
 }

 shieldDashedRingTexture() {
  return this.bakeRenderTexture('shield-dashed-ring', 216, 216, (container) => {
   const ringPath = new GraphicsPath().arc(54, 54, 48, 0, TAU);
   const dashed = dashPath(ringPath, [5, 7]);
   const g = new Graphics();
   g.scaleTransform(2, 2);
   g.path(dashed).stroke({ color: '#d0e9ff', width: 2 });
   container.addChild(g);
  });
 }

 pepperTexture() {
  const glow = this.radialGradient('pepper-inner', [[0, '#ff785e'], [0.6, '#e62419'], [1, '#940f09']], 64, 0.11);
  return this.bakeRenderTexture('pepper-icon', 48, 56, (container) => {
   const g = new Graphics();
   g.translateTransform(24, 28);
   g.beginPath()
    .moveTo(0, -14)
    .bezierCurveTo(14, -10, 16, 6, 4, 16)
    .bezierCurveTo(0, 20, -4, 18, -3, 15)
    .bezierCurveTo(-10, 6, -10, -8, 0, -14)
    .fill({
     texture: glow,
     matrix: new Matrix(36 / glow.width, 0, 0, 36 / glow.height, -18, -18)
    });
   g.save();
   g.translateTransform(-3, -2);
   g.rotateTransform(-0.2);
   g.ellipse(0, 0, 3, 7).fill('#ffb3a6aa');
   g.restore();
   g.beginPath()
    .moveTo(0, -14)
    .quadraticCurveTo(4, -20, 8, -22)
    .stroke({ color: '#5a963b', width: 3, cap: 'round' });
   container.addChild(g);
  });
 }

 featherTexture(color) {
  return this.bakeRenderTexture(`feather:${color}`, 24, 30, (container) => {
   const g = new Graphics();
   const cx = 12, cy = 14, size = 10;
   g.beginPath()
    .moveTo(cx, cy - size)
    .bezierCurveTo(cx + size * .8, cy - size * .4, cx + size * .55, cy + size * .5, cx, cy + size)
    .bezierCurveTo(cx - size * .55, cy + size * .4, cx - size * .6, cy - size * .5, cx, cy - size)
    .fill(color);
   g.beginPath()
    .moveTo(cx, cy + size * 1.2)
    .lineTo(cx, cy - size * .8)
    .stroke({ color: '#eff6cbb0', width: 1, cap: 'round' });
   container.addChild(g);
  });
 }

 seedTexture(color = '#a0582c') {
  return this.bakeRenderTexture(`seed:${color}`, 36, 48, (container) => {
   const g = new Graphics();
   const cx = 18, cy = 24, sw = 7, sh = sw * 1.65;
   g.ellipse(cx + 1.5, cy + 2.5, sw * 0.9, sh * 0.9).fill('rgba(0,0,0,0.28)');
   g.beginPath()
    .moveTo(cx, cy - sh)
    .bezierCurveTo(cx + sw * 0.95, cy - sh * 0.15, cx + sw * 0.85, cy + sh * 0.85, cx, cy + sh)
    .bezierCurveTo(cx - sw * 0.85, cy + sh * 0.85, cx - sw * 0.95, cy - sh * 0.15, cx, cy - sh)
    .fill(color);
   g.save();
   g.translateTransform(cx - sw * 0.22, cy - sh * 0.15);
   g.rotateTransform(-0.15);
   g.ellipse(0, 0, sw * 0.42, sh * 0.5).fill('rgba(255, 224, 178, 0.25)');
   g.restore();
   g.save();
   g.translateTransform(cx - sw * 0.32, cy - sh * 0.35);
   g.rotateTransform(-0.2);
   g.ellipse(0, 0, sw * 0.25, sh * 0.28).fill('rgba(255, 255, 255, 0.35)');
   g.restore();
   g.circle(cx, cy - sh + 1.8, sw * 0.22).fill('#2e1a0f');
   container.addChild(g);
  });
 }

 leafTexture(light = '#87b36a', dark = '#3d7349', size = 24) {
  const key = `leaf:${light}:${dark}:${size}`;
  const pad = 4;
  const w = Math.ceil(size * 2 + pad * 2);
  const h = Math.ceil(size * 1.4 + pad * 2);
  const grad = light === dark
   ? null
   : this.linearGradient(`leaf-grad:${light}:${dark}`, [[0, light], [1, dark]], 64, true);
  return this.bakeRenderTexture(key, w, h, (container) => {
   const g = new Graphics();
   const cx = w * 0.5, cy = h * 0.5;
   g.translateTransform(cx, cy);
   g.beginPath()
    .moveTo(-size, 0)
    .bezierCurveTo(-size * .4, -size * .65, size * .55, -size * .45, size, 0)
    .bezierCurveTo(size * .35, size * .45, -size * .5, size * .5, -size, 0);
   if (grad) {
    const gh = size * 0.9;
    g.fill({ texture: grad, matrix: new Matrix(1, 0, 0, gh, 0, -size * .45) });
   } else {
    g.fill(light);
   }
   g.beginPath()
    .moveTo(-size * .9, 0)
    .bezierCurveTo(-size * .3, -size * .5, size * .5, -size * .35, size * .9, 0)
    .quadraticCurveTo(0, -size * .07, -size * .9, 0)
    .fill({ color: light, alpha: 0.35 });
   g.beginPath()
    .moveTo(-size * .88, 0)
    .quadraticCurveTo(0, -size * .1, size * .85, 0)
    .stroke({ color: '#d9e6a64a', width: Math.max(.7, size * .025), cap: 'round' });
   container.addChild(g);
  });
 }

 invalidateBaked() {
  for (const tex of this.baked.values()) { this.release(tex); tex.destroy(true); }
  this.baked.clear();
  this.repeatTiles.clear();
  this._boltSizeKey = null;
 }

 destroy() {
  this.invalidateBaked();
  for (const entry of this.sources) this.release(entry.image);
  for (const tex of this.gradients.values()) tex.destroy(true);
  this.gradients.clear();
 }
}

// Batched ParticleContainer wrapper using pre-allocated pooled Particle instances.
export class ParticlePoolLayer {
 constructor(parent, blendMode = 'normal') {
  this.container = new ParticleContainer({
   dynamicProperties: { vertex: true, position: true, rotation: true, uvs: true, color: true }
  });
  this.container.blendMode = blendMode;
  this.container.visible = false;
  this.pool = [];
  this.count = 0;
  this.lastCount = 0;
  parent.addChild(this.container);
 }

 begin(texture = null) {
  this.count = 0;
  if (texture) this.container.texture = texture;
 }

 emit(texture, x, y, scaleX = 1, scaleY = 1, rotation = 0, alpha = 1, tint = 0xffffff, anchorX = 0, anchorY = 0) {
  const i = this.count++;
  let p = this.pool[i];
  if (!p) {
   p = new Particle({ texture, x, y, scaleX, scaleY, rotation, alpha, tint, anchorX, anchorY });
   this.pool[i] = p;
  } else {
   if (p.texture !== texture) p.texture = texture;
   p.x = x; p.y = y;
   p.scaleX = scaleX; p.scaleY = scaleY;
   p.rotation = rotation;
   p.alpha = alpha;
   p.tint = tint;
   p.anchorX = anchorX; p.anchorY = anchorY;
  }
  if (i === 0 && this.container.texture?.source !== texture?.source) this.container.texture = texture;
 }

 end() {
  const count = this.count;
  this.container.visible = count > 0;
  if (count !== this.lastCount) {
   this.container.particleChildren.length = count;
   for (let i = Math.min(this.lastCount, count); i < count; i++) {
    this.container.particleChildren[i] = this.pool[i];
   }
   this.lastCount = count;
   this.container.update();
  }
 }

 resetTextures() {
  this.count = 0;
  this.lastCount = 0;
  this.container.texture = null;
  this.container.particleChildren.length = 0;
  this.container.visible = false;
  for(const particle of this.pool)particle.texture = Texture.EMPTY;
  this.container.update();
 }

 destroy() {
  this.resetTextures();
  this.pool.length = 0;
  this.container.destroy();
 }
}

// Pre-warmed persistent child pool: active items toggle visible=true, unused items visible=false.
// Steady frames experience zero child additions or removals.
export class FixedNodePool {
 constructor(parent, createNode, initialCount = 0) {
  this.parent = parent;
  this.createNode = createNode;
  this.items = [];
  this.count = 0;
  this.frameEdits = 0;
  for (let i = 0; i < initialCount; i++) {
   const node = createNode(i);
   node.visible = false;
   parent.addChild(node);
   this.items.push(node);
  }
 }

 begin() {
  this.count = 0;
  this.frameEdits = 0;
 }

 acquire() {
  const i = this.count++;
  let node = this.items[i];
  if (!node) {
   node = this.createNode(i);
   this.parent.addChild(node);
   this.items.push(node);
   this.frameEdits++;
  }
  node.visible = true;
  node.reset?.();
  return node;
 }

 end() {
  for (let i = this.count; i < this.items.length; i++) {
   this.items[i].visible = false;
  }
 }

 destroy() {
  for (const node of this.items) node.destroy({ children: true });
  this.items.length = 0;
 }
}

// Keeps the same two sprites and four sub-frame textures for the seasonal backdrop atlas.
const PARALLAX_SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);

export class SeasonalParallaxLayer {
 constructor(parent, textures) {
  this.textures = textures;
  this.container = new Container();
  this.container.visible = false;
  this.farA = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 });
  this.farB = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 });
  this.midA = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 });
  this.midB = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 });
  this.floorA = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 });
  this.floorB = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 });
  this.container.addChild(this.farA, this.farB, this.midA, this.midB, this.floorA, this.floorB);
  parent.addChild(this.container);
 }

 hideAll() {
  this.farA.visible = false;
  this.farB.visible = false;
  this.midA.visible = false;
  this.midB.visible = false;
  this.floorA.visible = false;
  this.floorB.visible = false;
 }

 _setupPlane(sp, img, y, width, h, tileScaleX, tileScaleY, tileX, tileY, alpha, tint) {
  sp.visible = true;
  sp.texture = this.textures.repeatX(img);
  sp.position.set(0, y);
  sp.setSize(width, h);
  sp.tileScale.set(tileScaleX, tileScaleY);
  sp.tilePosition.set(tileX, tileY);
  sp.alpha = alpha;
  sp.tint = tint;
 }

 drawParallax(state, distance, width, height, mood = {}) {
  if (width <= 0 || height <= 0) {
   this.container.visible = false;
   return false;
  }
  const fromSeason = PARALLAX_SEASONS[state.from] || 'spring';
  const toSeason = PARALLAX_SEASONS[state.to] || 'spring';
  const farFromImg = images.get(`parallax-${fromSeason}-far`);
  const midFromImg = images.get(`parallax-${fromSeason}-mid`);
  const floorFromImg = images.get(`parallax-${fromSeason}-floor`);
  if (!farFromImg || !midFromImg || !floorFromImg) {
   this.container.visible = false;
   return false;
  }

  const mix = Math.max(0, Math.min(1, state.mix ?? 1));
  const useTo = mix >= .998;
  const crossfade = fromSeason !== toSeason && mix > .002 && mix < .998;
  const activeKey = useTo ? toSeason : fromSeason;
  const farToImg = images.get(`parallax-${toSeason}-far`);
  const midToImg = images.get(`parallax-${toSeason}-mid`);
  const floorToImg = images.get(`parallax-${toSeason}-floor`);
  const farMain = useTo && farToImg ? farToImg : farFromImg;
  const midMain = useTo && midToImg ? midToImg : midFromImg;
  const floorMain = useTo && floorToImg ? floorToImg : floorFromImg;

  this.hideAll();
  this.container.visible = true;

  const farTint = mood.farTint ?? 0xffffff;
  const midTint = mood.midTint ?? 0xffffff;
  const floorTint = mood.floorTint ?? 0xffffff;
  const scroll = Number.isFinite(distance) ? distance : 0;

  // Plane 0: distant sky & Serra mountains (cover-scaled symmetrically across portrait/desktop)
  const farScale = Math.max(width / farMain.naturalWidth, height / farMain.naturalHeight);
  const farOffY = (height - farMain.naturalHeight * farScale) * 0.35;
  this._setupPlane(this.farA, farMain, 0, width, height, farScale, farScale, -scroll * 0.08 * farScale, farOffY, 1, farTint);
  if (crossfade && farToImg) {
   this._setupPlane(this.farB, farToImg, 0, width, height, farScale, farScale, -scroll * 0.08 * farScale, farOffY, mix, farTint);
  }

  // Plane 1: undulating seasonal canopy hill ridge anchored at bottom without distortion
  const midScale = Math.max((height * 0.56) / midMain.naturalHeight, width >= height ? width / 1280 : (height * 0.48) / midMain.naturalHeight);
  const midH = Math.ceil(midMain.naturalHeight * midScale);
  const midY = Math.round(height - midH);
  this._setupPlane(this.midA, midMain, midY, width, midH, midScale, midScale, -scroll * 0.28 * midScale, 0, 1, midTint);
  if (crossfade && midToImg) {
   this._setupPlane(this.midB, midToImg, midY, width, midH, midScale, midScale, -scroll * 0.28 * midScale, 0, mix, midTint);
  }

  // Plane 2: foreground corridor-safe forest floor foliage strip
  const floorScale = Math.max((height * 0.19) / floorMain.naturalHeight, width >= height ? width / 1380 : (height * 0.16) / floorMain.naturalHeight);
  const floorH = Math.ceil(floorMain.naturalHeight * floorScale);
  const floorY = Math.round(height - floorH);
  this._setupPlane(this.floorA, floorMain, floorY, width, floorH, floorScale, floorScale, -scroll * 0.78 * floorScale, 0, 1, floorTint);
  if (crossfade && floorToImg) {
   this._setupPlane(this.floorB, floorToImg, floorY, width, floorH, floorScale, floorScale, -scroll * 0.78 * floorScale, 0, mix, floorTint);
  }
  return activeKey;
 }
}

export class SeasonalAtlasLayer {
 constructor(parent, textures) {
  this.textures = textures;
  this.container = new Container();
  this.container.visible = false;
  this.layers = [new Sprite(), new Sprite()];
  this.container.addChild(...this.layers);
  parent.addChild(this.container);
  this.frames = null;
  this.sourceAtlas = null;
 }

 draw(atlas, state, x, y, width, height) {
  if (!atlas || width <= 0 || height <= 0) {
   this.container.visible = false;
   return;
  }
  if (atlas !== this.sourceAtlas) {
   const cellWidth = atlas.naturalWidth / 2;
   const cellHeight = Math.floor(atlas.naturalHeight / 2);
   this.frames = Array.from({ length: 4 }, (_, index) =>
    this.textures.frame(atlas, (index % 2) * cellWidth, index < 2 ? 0 : atlas.naturalHeight - cellHeight, cellWidth, cellHeight)
   );
   this.sourceAtlas = atlas;
  }
  const { from, to, mix } = state;
  const crossfade = from !== to && mix > .002 && mix < .998;
  const [base, overlay] = this.layers;
  base.visible = true;
  base.texture = this.frames[mix >= .998 ? to : from];
  base.position.set(x, y);
  base.setSize(width, height);
  overlay.visible = crossfade;
  if (crossfade) {
   overlay.texture = this.frames[to];
   overlay.position.set(x, y);
   overlay.setSize(width, height);
   overlay.alpha = mix;
  }
  this.container.visible = true;
 }
}

// Persistent tree side container (trunk tiling + cap + winter cap + snow reveal + wet overlay + break FX).
export class TreeSideView extends Container {
 constructor() {
  super();
  this.bark = new TilingSprite({ texture: Texture.EMPTY, width: 1, height: 1 });
  this.cap = new Sprite();
  this.snowRevealGroup = new Container();
  this.snowOverlay = new Sprite();
  this.snowMask = new Graphics();
  this.snowRevealGroup.addChild(this.snowOverlay);
  this.snowRevealGroup.mask = this.snowMask;
  this.wet = new Sprite();
  this.crack = new Sprite();
  this.fracture = new Graphics();
  this.shardsGroup = new Container();
  this.shards = Array.from({ length: 3 }, () => {
   const holder = new Container();
   const sp = new Sprite();
   const mask = new Graphics();
   holder.addChild(sp, mask);
   holder.mask = mask;
   return { holder, sp, mask };
  });
  for (const s of this.shards) this.shardsGroup.addChild(s.holder);
  this.addChild(
   this.bark,
   this.cap,
   this.snowRevealGroup,
   this.snowMask,
   this.wet,
   this.crack,
   this.fracture,
   this.shardsGroup
  );
  this.hideAllParts();
  this._snowMaskKey = '';
  this._shardClipKey = '';
 }

 hideAllParts() {
  this.alpha = 1;
  this.scale.set(1, 1);
  this.position.set(0, 0);
  this.skew.set(0, 0);
  this.bark.visible = false;
  this.cap.visible = false;
  this.snowRevealGroup.visible = false;
  this.snowMask.visible = false;
  this.wet.visible = false;
  this.crack.visible = false;
  this.fracture.visible = false;
  this.shardsGroup.visible = false;
 }
}

export class TreePairView extends Container {
 constructor() {
  super();
  this.upper = new TreeSideView();
  this.lower = new TreeSideView();
  this.addChild(this.upper, this.lower);
 }

 reset() {
  this.upper.visible = false;
  this.lower.visible = false;
 }
}
